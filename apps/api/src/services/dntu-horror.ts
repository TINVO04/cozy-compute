import {
  DNTU_ENDINGS,
  DNTU_ROOM_NAMES_VI,
  canClaimDntuEnding,
  computeDntuEndingReward,
  createInitialDntuSaveState,
  getDntuQuest,
  validateDntuSaveTransition,
  type DntuCampaignOverview,
  type DntuCompleteResponse,
  type DntuCompletionRecord,
  type DntuDifficulty,
  type DntuEndingId,
  type DntuSaveSlotRecord,
  type DntuSaveSlotSummary,
  type DntuSaveState,
} from '@cozy/game-data';
import type { AppContext } from '../context.js';
import { withTx } from '../db.js';
import { badRequest, conflict, notFound } from '../errors.js';
import { postLedger } from '../ledger.js';

interface SaveRow {
  user_id: string;
  slot: number;
  difficulty: DntuDifficulty;
  act: number;
  quest_id: string;
  floor_id: string;
  room_id: string;
  play_time_sec: number;
  caught_count: number;
  evidence_count: number;
  visited_room_count: number;
  state_json: DntuSaveState;
  updated_at: Date | string;
}

interface CompletionRow {
  ending_id: DntuEndingId;
  play_time_sec: number;
  caught_count: number;
  evidence_count: number;
  coin_awarded: number;
  fame_awarded: number;
  completed_at: Date | string;
}

function toIso(d: Date | string): string {
  return d instanceof Date ? d.toISOString() : String(d);
}

function toSlotSummary(slot: 1 | 2 | 3, row?: SaveRow): DntuSaveSlotSummary {
  if (!row) {
    const fallback = createInitialDntuSaveState('standard');
    const q = getDntuQuest(fallback.questId);
    return {
      slot,
      exists: false,
      act: fallback.act,
      questId: fallback.questId,
      questTitle: q.title,
      floorId: fallback.floorId,
      roomId: fallback.roomId,
      roomDisplayName: DNTU_ROOM_NAMES_VI[fallback.roomId],
      difficulty: 'standard',
      evidenceCount: 0,
      visitedRoomCount: 0,
      playTimeSec: 0,
      caughtCount: 0,
      updatedAt: '',
    };
  }
  const st = row.state_json;
  const q = getDntuQuest(st.questId);
  return {
    slot,
    exists: true,
    act: st.act,
    questId: st.questId,
    questTitle: q.title,
    floorId: st.floorId,
    roomId: st.roomId,
    roomDisplayName: DNTU_ROOM_NAMES_VI[st.roomId] ?? st.roomId,
    difficulty: st.difficulty,
    evidenceCount: st.evidenceIds.length,
    visitedRoomCount: st.visitedRooms.length,
    playTimeSec: row.play_time_sec,
    caughtCount: row.caught_count,
    updatedAt: toIso(row.updated_at),
  };
}

export async function getDntuHorrorOverview(
  ctx: Pick<AppContext, 'db'>,
  userId: string,
): Promise<DntuCampaignOverview> {
  const [savesRes, compRes] = await Promise.all([
    ctx.db.query<SaveRow>(
      `SELECT user_id, slot, difficulty, act, quest_id, floor_id, room_id,
              play_time_sec, caught_count, evidence_count, visited_room_count,
              state_json, updated_at
       FROM dntu_horror_saves
       WHERE user_id = $1
       ORDER BY slot ASC`,
      [userId],
    ),
    ctx.db.query<CompletionRow>(
      `SELECT ending_id, play_time_sec, caught_count, evidence_count,
              coin_awarded, fame_awarded, completed_at
       FROM dntu_horror_completions
       WHERE user_id = $1
       ORDER BY completed_at DESC
       LIMIT 30`,
      [userId],
    ),
  ]);

  const bySlot = new Map<number, SaveRow>();
  for (const row of savesRes.rows) bySlot.set(row.slot, row);

  const saves: DntuSaveSlotSummary[] = ([1, 2, 3] as const).map((s) => toSlotSummary(s, bySlot.get(s)));

  const completions: DntuCompletionRecord[] = compRes.rows.map((r) => ({
    endingId: r.ending_id,
    playTimeSec: r.play_time_sec,
    caughtCount: r.caught_count,
    evidenceCount: r.evidence_count,
    coinAwarded: r.coin_awarded,
    fameAwarded: r.fame_awarded,
    completedAt: toIso(r.completed_at),
  }));

  const unlockedEndings = Array.from(new Set(completions.map((c) => c.endingId)));
  const bestPlayTimeSec =
    completions.length > 0
      ? completions.reduce(
          (min, c) => (c.playTimeSec < min ? c.playTimeSec : min),
          completions[0]!.playTimeSec,
        )
      : null;

  return {
    saves,
    unlockedEndings,
    completions,
    bestPlayTimeSec,
  };
}

export async function getDntuHorrorSaveSlot(
  ctx: Pick<AppContext, 'db'>,
  userId: string,
  slot: 1 | 2 | 3,
): Promise<DntuSaveSlotRecord | null> {
  const res = await ctx.db.query<SaveRow>(
    `SELECT slot, state_json, updated_at
     FROM dntu_horror_saves
     WHERE user_id = $1 AND slot = $2`,
    [userId, slot],
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    slot,
    state: row.state_json,
    updatedAt: toIso(row.updated_at),
  };
}

export async function startDntuHorrorSlot(
  ctx: Pick<AppContext, 'db'>,
  userId: string,
  slot: 1 | 2 | 3,
  difficulty: DntuDifficulty,
): Promise<DntuSaveSlotRecord> {
  const fresh = createInitialDntuSaveState(difficulty);
  const res = await ctx.db.query<{ updated_at: Date | string }>(
    `INSERT INTO dntu_horror_saves (
       user_id, slot, difficulty, act, quest_id, floor_id, room_id,
       play_time_sec, caught_count, evidence_count, visited_room_count, state_json, updated_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,now())
     ON CONFLICT (user_id, slot) DO UPDATE SET
       difficulty = EXCLUDED.difficulty,
       act = EXCLUDED.act,
       quest_id = EXCLUDED.quest_id,
       floor_id = EXCLUDED.floor_id,
       room_id = EXCLUDED.room_id,
       play_time_sec = EXCLUDED.play_time_sec,
       caught_count = EXCLUDED.caught_count,
       evidence_count = EXCLUDED.evidence_count,
       visited_room_count = EXCLUDED.visited_room_count,
       state_json = EXCLUDED.state_json,
       updated_at = now()
     RETURNING updated_at`,
    [
      userId,
      slot,
      fresh.difficulty,
      fresh.act,
      fresh.questId,
      fresh.floorId,
      fresh.roomId,
      fresh.playTimeSec,
      fresh.caughtCount,
      fresh.evidenceIds.length,
      fresh.visitedRooms.length,
      JSON.stringify(fresh),
    ],
  );

  return {
    slot,
    state: fresh,
    updatedAt: toIso(res.rows[0]!.updated_at),
  };
}

export async function saveDntuHorrorSlot(
  ctx: Pick<AppContext, 'db'>,
  userId: string,
  slot: 1 | 2 | 3,
  incoming: DntuSaveState,
): Promise<DntuSaveSlotRecord> {
  const prevRes = await ctx.db.query<{ state_json: DntuSaveState }>(
    `SELECT state_json FROM dntu_horror_saves WHERE user_id = $1 AND slot = $2`,
    [userId, slot],
  );
  const prev = prevRes.rows[0]?.state_json ?? null;

  const check = validateDntuSaveTransition(prev, incoming);
  if (!check.ok) {
    throw badRequest('invalid_save_transition', `Không thể lưu tiến trình không hợp lệ (${check.reason}).`, {
      reason: check.reason,
    });
  }
  const s = check.sanitized;

  const res = await ctx.db.query<{ updated_at: Date | string }>(
    `INSERT INTO dntu_horror_saves (
       user_id, slot, difficulty, act, quest_id, floor_id, room_id,
       play_time_sec, caught_count, evidence_count, visited_room_count, state_json, updated_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,now())
     ON CONFLICT (user_id, slot) DO UPDATE SET
       difficulty = EXCLUDED.difficulty,
       act = EXCLUDED.act,
       quest_id = EXCLUDED.quest_id,
       floor_id = EXCLUDED.floor_id,
       room_id = EXCLUDED.room_id,
       play_time_sec = EXCLUDED.play_time_sec,
       caught_count = EXCLUDED.caught_count,
       evidence_count = EXCLUDED.evidence_count,
       visited_room_count = EXCLUDED.visited_room_count,
       state_json = EXCLUDED.state_json,
       updated_at = now()
     RETURNING updated_at`,
    [
      userId,
      slot,
      s.difficulty,
      s.act,
      s.questId,
      s.floorId,
      s.roomId,
      s.playTimeSec,
      s.caughtCount,
      s.evidenceIds.length,
      s.visitedRooms.length,
      JSON.stringify(s),
    ],
  );

  return {
    slot,
    state: s,
    updatedAt: toIso(res.rows[0]!.updated_at),
  };
}

export async function deleteDntuHorrorSlot(
  ctx: Pick<AppContext, 'db'>,
  userId: string,
  slot: 1 | 2 | 3,
): Promise<{ deleted: boolean }> {
  const res = await ctx.db.query(`DELETE FROM dntu_horror_saves WHERE user_id = $1 AND slot = $2`, [
    userId,
    slot,
  ]);
  return { deleted: (res.rowCount ?? 0) > 0 };
}

export async function completeDntuHorrorSlot(
  ctx: Pick<AppContext, 'db'>,
  userId: string,
  slot: 1 | 2 | 3,
  endingId: DntuEndingId,
): Promise<DntuCompleteResponse> {
  return withTx(ctx.db, async (tx) => {
    const saveRes = await tx.query<{ state_json: DntuSaveState }>(
      `SELECT state_json FROM dntu_horror_saves WHERE user_id = $1 AND slot = $2 FOR UPDATE`,
      [userId, slot],
    );
    const state = saveRes.rows[0]?.state_json;
    if (!state) {
      throw notFound('Ô lưu chiến dịch không tồn tại.');
    }

    const eligible = canClaimDntuEnding(state, endingId);
    if (!eligible.ok) {
      throw conflict(
        'ending_requirements_not_met',
        `Chưa đủ điều kiện mở kết cục này (${eligible.reason}).`,
        { reason: eligible.reason },
      );
    }

    const prevEndingRes = await tx.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM dntu_horror_completions WHERE user_id = $1 AND ending_id = $2`,
      [userId, endingId],
    );
    const firstTimeEnding = Number(prevEndingRes.rows[0]?.count ?? '0') === 0;

    const reward = computeDntuEndingReward(endingId, state, firstTimeEnding);
    const endingDef = DNTU_ENDINGS[endingId];

    const inserted = await tx.query<{ id: string }>(
      `INSERT INTO dntu_horror_completions (
         user_id, slot, ending_id, difficulty, play_time_sec, caught_count,
         evidence_count, visited_room_count, coin_awarded, fame_awarded, first_time_ending
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING id`,
      [
        userId,
        slot,
        endingId,
        state.difficulty,
        state.playTimeSec,
        state.caughtCount,
        state.evidenceIds.length,
        state.visitedRooms.length,
        reward.coinAwarded,
        reward.fameAwarded,
        firstTimeEnding,
      ],
    );
    const completionId = inserted.rows[0]!.id;

    if (reward.coinAwarded > 0) {
      await postLedger(tx, {
        userId,
        currency: 'coin',
        amount: reward.coinAwarded,
        reason: 'dntu_horror_ending',
        referenceId: completionId,
        metadata: { endingId, difficulty: state.difficulty, firstTimeEnding },
      });
    }
    if (reward.fameAwarded > 0) {
      await postLedger(tx, {
        userId,
        currency: 'fame',
        amount: reward.fameAwarded,
        reason: 'dntu_horror_ending',
        referenceId: completionId,
        metadata: { endingId, rewardTitle: reward.rewardTitle, firstTimeEnding },
      });
    }

    const updatedState: DntuSaveState = {
      ...state,
      weatherMood: endingId === 'burn_ledger' ? 'dawn_epilogue' : state.weatherMood,
      lastCheckpointLabel: `Hoàn thành · ${endingDef.title}`,
    };
    await tx.query(
      `UPDATE dntu_horror_saves SET state_json = $3, updated_at = now() WHERE user_id = $1 AND slot = $2`,
      [userId, slot, JSON.stringify(updatedState)],
    );

    return {
      endingId,
      endingTitle: endingDef.title,
      coinAwarded: reward.coinAwarded,
      fameAwarded: reward.fameAwarded,
      rewardTitle: reward.rewardTitle,
      firstTimeEnding,
      playTimeSec: state.playTimeSec,
      evidenceCount: state.evidenceIds.length,
      caughtCount: state.caughtCount,
      visitedRoomCount: state.visitedRooms.length,
    };
  });
}
