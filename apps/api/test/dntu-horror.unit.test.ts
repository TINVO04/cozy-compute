import { describe, expect, it } from 'vitest';
import { createInitialDntuSaveState, type DntuSaveState } from '@cozy/game-data';
import type { Db } from '../src/db.js';
import {
  completeDntuHorrorSlot,
  deleteDntuHorrorSlot,
  getDntuHorrorOverview,
  saveDntuHorrorSlot,
  startDntuHorrorSlot,
} from '../src/services/dntu-horror.js';

function createFakeDb() {
  const saves = new Map<string, { state: DntuSaveState; updatedAt: Date }>();
  const completions: Array<{
    id: string;
    userId: string;
    endingId: string;
    playTimeSec: number;
    caughtCount: number;
    evidenceCount: number;
    coinAwarded: number;
    fameAwarded: number;
    completedAt: Date;
  }> = [];
  const ledger: Array<{ currency: string; amount: number; reason: string }> = [];
  let coin = 100;
  let fame = 50;

  const query = async (sql: string, params: unknown[] = []) => {
    const s = sql.trim().replace(/\s+/g, ' ');
    if (s === 'BEGIN' || s === 'COMMIT' || s === 'ROLLBACK') {
      return { rows: [], rowCount: 0 };
    }
    if (s.startsWith('INSERT INTO dntu_horror_saves')) {
      const [userId, slot] = params as [string, number];
      const stateJson = JSON.parse(String(params[11])) as DntuSaveState;
      const now = new Date();
      saves.set(`${userId}:${slot}`, { state: stateJson, updatedAt: now });
      return { rows: [{ updated_at: now }], rowCount: 1 };
    }
    if (s.startsWith('SELECT state_json FROM dntu_horror_saves')) {
      const [userId, slot] = params as [string, number];
      const hit = saves.get(`${userId}:${slot}`);
      return { rows: hit ? [{ state_json: hit.state }] : [], rowCount: hit ? 1 : 0 };
    }
    if (s.startsWith('SELECT user_id, slot')) {
      const [userId] = params as [string];
      const rows = [];
      for (const [k, v] of saves.entries()) {
        if (!k.startsWith(`${userId}:`)) continue;
        const slot = Number(k.split(':')[1]);
        rows.push({
          user_id: userId,
          slot,
          difficulty: v.state.difficulty,
          act: v.state.act,
          quest_id: v.state.questId,
          floor_id: v.state.floorId,
          room_id: v.state.roomId,
          play_time_sec: v.state.playTimeSec,
          caught_count: v.state.caughtCount,
          evidence_count: v.state.evidenceIds.length,
          visited_room_count: v.state.visitedRooms.length,
          state_json: v.state,
          updated_at: v.updatedAt,
        });
      }
      return { rows, rowCount: rows.length };
    }
    if (s.startsWith('SELECT ending_id, play_time_sec')) {
      const [userId] = params as [string];
      const rows = completions
        .filter((c) => c.userId === userId)
        .map((c) => ({
          ending_id: c.endingId,
          play_time_sec: c.playTimeSec,
          caught_count: c.caughtCount,
          evidence_count: c.evidenceCount,
          coin_awarded: c.coinAwarded,
          fame_awarded: c.fameAwarded,
          completed_at: c.completedAt,
        }));
      return { rows, rowCount: rows.length };
    }
    if (s.startsWith('DELETE FROM dntu_horror_saves')) {
      const [userId, slot] = params as [string, number];
      const deleted = saves.delete(`${userId}:${slot}`);
      return { rows: [], rowCount: deleted ? 1 : 0 };
    }
    if (s.startsWith('SELECT COUNT(*)::text AS count FROM dntu_horror_completions')) {
      const [userId, endingId] = params as [string, string];
      const count = completions.filter((c) => c.userId === userId && c.endingId === endingId).length;
      return { rows: [{ count: String(count) }], rowCount: 1 };
    }
    if (s.startsWith('INSERT INTO dntu_horror_completions')) {
      const id = `comp-${completions.length + 1}`;
      completions.push({
        id,
        userId: String(params[0]),
        endingId: String(params[2]),
        playTimeSec: Number(params[4]),
        caughtCount: Number(params[5]),
        evidenceCount: Number(params[6]),
        coinAwarded: Number(params[8]),
        fameAwarded: Number(params[9]),
        completedAt: new Date(),
      });
      return { rows: [{ id }], rowCount: 1 };
    }
    if (s.startsWith('SELECT coin AS value FROM balances')) {
      return { rows: [{ value: coin }], rowCount: 1 };
    }
    if (s.startsWith('SELECT fame AS value FROM profiles')) {
      return { rows: [{ value: fame }], rowCount: 1 };
    }
    if (s.startsWith('UPDATE balances SET coin')) {
      coin = Number(params[1]);
      return { rows: [], rowCount: 1 };
    }
    if (s.startsWith('UPDATE profiles SET fame')) {
      fame = Number(params[1]);
      return { rows: [], rowCount: 1 };
    }
    if (s.startsWith('INSERT INTO ledger_entries')) {
      ledger.push({
        currency: String(params[1]),
        amount: Number(params[2]),
        reason: String(params[4]),
      });
      return { rows: [{ id: ledger.length }], rowCount: 1 };
    }
    if (s.startsWith('UPDATE dntu_horror_saves SET state_json')) {
      const [userId, slot, raw] = params as [string, number, string];
      saves.set(`${userId}:${slot}`, { state: JSON.parse(raw) as DntuSaveState, updatedAt: new Date() });
      return { rows: [], rowCount: 1 };
    }
    throw new Error(`Unexpected SQL in test: ${s}`);
  };

  const client = { query, release: () => undefined };
  const db = {
    query,
    connect: async () => client,
  } as unknown as Db;

  return { db, saves, ledger, getCoin: () => coin, getFame: () => fame };
}

describe('dntu-horror service (server-authoritative save/load & rewards)', () => {
  it('starts a slot, validates progression, blocks skips, completes ending, and posts ledger rewards', async () => {
    const fake = createFakeDb();
    const ctx = { db: fake.db };
    const userId = 'u-test-1';

    const started = await startDntuHorrorSlot(ctx, userId, 1, 'standard');
    expect(started.state.questId).toBe('q01_gate_radio');

    // Legitimate save progression
    const nextState: DntuSaveState = {
      ...started.state,
      questId: 'q02_parking_uv',
      roomId: 'khu-do-xe',
      inventory: ['item_guard_radio', 'item_uv_lens'],
      solvedMinigames: ['mg01_radio_tuner'],
      playTimeSec: 120,
    };
    const saved = await saveDntuHorrorSlot(ctx, userId, 1, nextState);
    expect(saved.state.uvUnlocked).toBe(true);

    // Anti-cheat skip rejected
    await expect(
      saveDntuHorrorSlot(ctx, userId, 1, {
        ...saved.state,
        questId: 'q18_khu_g_final_hearing',
        act: 7,
        playTimeSec: 200,
      }),
    ).rejects.toThrow();

    // Inject legitimate Act 7 state in DB to verify completion payout
    const finalState: DntuSaveState = {
      ...createInitialDntuSaveState('standard'),
      act: 7,
      questId: 'q18_khu_g_final_hearing',
      floorId: 'nt-khu-g',
      roomId: 'hoi-truong-g',
      evidenceIds: [
        'ev01_opac_deleted_roster',
        'ev02_khu_g_ai_logs',
        'ev03_vr_experiment_consent',
        'ev04_hotel_vip_ledger',
        'ev05_ngoc_vy_diary',
        'ev06_khai_disciplinary_file',
      ],
      playTimeSec: 5400,
      caughtCount: 0,
    };
    fake.saves.set(`${userId}:1`, { state: finalState, updatedAt: new Date() });

    const done = await completeDntuHorrorSlot(ctx, userId, 1, 'burn_ledger');
    expect(done.firstTimeEnding).toBe(true);
    expect(done.coinAwarded).toBeGreaterThan(0);
    expect(done.fameAwarded).toBeGreaterThan(0);
    expect(fake.getCoin()).toBe(100 + done.coinAwarded);
    expect(fake.getFame()).toBe(50 + done.fameAwarded);
    expect(fake.ledger).toHaveLength(2);

    const overview = await getDntuHorrorOverview(ctx, userId);
    expect(overview.saves).toHaveLength(3);
    expect(overview.saves[0]!.exists).toBe(true);
    expect(overview.unlockedEndings).toEqual(['burn_ledger']);

    const del = await deleteDntuHorrorSlot(ctx, userId, 1);
    expect(del.deleted).toBe(true);
  });
});
