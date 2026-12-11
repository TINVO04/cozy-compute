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
import { session } from '../lib/api';
import { resolveEndpoint } from '../lib/endpoints';

const LOCAL_SAVES_KEY = 'cozy_dntu_horror_saves_v1';
const LOCAL_COMPLETIONS_KEY = 'cozy_dntu_horror_completions_v1';

function apiBase(): string {
  const env = import.meta.env.VITE_API_URL as string | undefined;
  return resolveEndpoint(env, typeof window === 'undefined' ? undefined : window.location, 'api');
}

function hasAuthToken(): boolean {
  try {
    return Boolean(session.get());
  } catch {
    return false;
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = session.get();
  if (!token) throw new Error('unauthenticated');
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`${apiBase()}${path}`, {
      ...init,
      headers,
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${txt}`);
    }
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

type LocalSavesMap = Partial<Record<1 | 2 | 3, DntuSaveSlotRecord>>;

function readLocalSaves(): LocalSavesMap {
  try {
    const raw = window.localStorage.getItem(LOCAL_SAVES_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as LocalSavesMap;
  } catch {
    return {};
  }
}

function writeLocalSaves(map: LocalSavesMap): void {
  try {
    window.localStorage.setItem(LOCAL_SAVES_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors in private mode
  }
}

function readLocalCompletions(): DntuCompletionRecord[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_COMPLETIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DntuCompletionRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalCompletions(list: DntuCompletionRecord[]): void {
  try {
    window.localStorage.setItem(LOCAL_COMPLETIONS_KEY, JSON.stringify(list.slice(0, 30)));
  } catch {
    // Ignore
  }
}

function buildLocalOverview(): DntuCampaignOverview {
  const map = readLocalSaves();
  const saves: DntuSaveSlotSummary[] = ([1, 2, 3] as const).map((slot) => {
    const rec = map[slot];
    if (!rec) {
      const init = createInitialDntuSaveState('standard');
      return {
        slot,
        exists: false,
        act: init.act,
        questId: init.questId,
        questTitle: getDntuQuest(init.questId).title,
        floorId: init.floorId,
        roomId: init.roomId,
        roomDisplayName: DNTU_ROOM_NAMES_VI[init.roomId],
        difficulty: 'standard',
        evidenceCount: 0,
        visitedRoomCount: 0,
        playTimeSec: 0,
        caughtCount: 0,
        updatedAt: '',
      };
    }
    const st = rec.state;
    return {
      slot,
      exists: true,
      act: st.act,
      questId: st.questId,
      questTitle: getDntuQuest(st.questId).title,
      floorId: st.floorId,
      roomId: st.roomId,
      roomDisplayName: DNTU_ROOM_NAMES_VI[st.roomId] ?? st.roomId,
      difficulty: st.difficulty,
      evidenceCount: st.evidenceIds.length,
      visitedRoomCount: st.visitedRooms.length,
      playTimeSec: st.playTimeSec,
      caughtCount: st.caughtCount,
      updatedAt: rec.updatedAt,
    };
  });
  const completions = readLocalCompletions();
  const unlockedEndings = Array.from(new Set(completions.map((c) => c.endingId)));
  const bestPlayTimeSec =
    completions.length > 0
      ? completions.reduce((m, c) => (c.playTimeSec < m ? c.playTimeSec : m), completions[0]!.playTimeSec)
      : null;
  return { saves, unlockedEndings, completions, bestPlayTimeSec };
}

/**
 * Campaign persistence adapter:
 * - Uses PostgreSQL-authoritative `/api/dntu-horror/*` whenever signed in & server reachable.
 * - Falls back seamlessly to localStorage (enforcing the identical `@cozy/game-data` transition
 *   & reward rules) when launched in standalone guest preview mode (`/horror/dntu?preview=1`).
 */
export const dntuHorrorApi = {
  async getOverview(): Promise<{ overview: DntuCampaignOverview; mode: 'server' | 'local' }> {
    if (hasAuthToken()) {
      try {
        const overview = await apiFetch<DntuCampaignOverview>('/api/dntu-horror/saves');
        return { overview, mode: 'server' };
      } catch {
        // Graceful fallback when API server is offline during local 3D preview
      }
    }
    return { overview: buildLocalOverview(), mode: 'local' };
  },

  async getSlot(slot: 1 | 2 | 3): Promise<DntuSaveSlotRecord | null> {
    if (hasAuthToken()) {
      try {
        const data = await apiFetch<{ record: DntuSaveSlotRecord | null }>(`/api/dntu-horror/saves/${slot}`);
        if (data.record) {
          const map = readLocalSaves();
          map[slot] = data.record;
          writeLocalSaves(map);
        }
        return data.record;
      } catch {
        // Fallback below
      }
    }
    return readLocalSaves()[slot] ?? null;
  },

  async startSlot(slot: 1 | 2 | 3, difficulty: DntuDifficulty): Promise<DntuSaveSlotRecord> {
    if (hasAuthToken()) {
      try {
        const rec = await apiFetch<DntuSaveSlotRecord>(`/api/dntu-horror/saves/${slot}/start`, {
          method: 'POST',
          body: JSON.stringify({ difficulty }),
        });
        const map = readLocalSaves();
        map[slot] = rec;
        writeLocalSaves(map);
        return rec;
      } catch {
        // Fallback below
      }
    }
    const rec: DntuSaveSlotRecord = {
      slot,
      state: createInitialDntuSaveState(difficulty),
      updatedAt: new Date().toISOString(),
    };
    const map = readLocalSaves();
    map[slot] = rec;
    writeLocalSaves(map);
    return rec;
  },

  async saveSlot(
    slot: 1 | 2 | 3,
    state: DntuSaveState,
  ): Promise<{ record: DntuSaveSlotRecord; syncedToServer: boolean }> {
    const map = readLocalSaves();
    const prev = map[slot]?.state ?? null;
    const validated = validateDntuSaveTransition(prev, state);
    const sanitized = validated.ok ? validated.sanitized : state;

    const localRec: DntuSaveSlotRecord = {
      slot,
      state: sanitized,
      updatedAt: new Date().toISOString(),
    };
    map[slot] = localRec;
    writeLocalSaves(map);

    if (hasAuthToken()) {
      try {
        const serverRec = await apiFetch<DntuSaveSlotRecord>(`/api/dntu-horror/saves/${slot}`, {
          method: 'PUT',
          body: JSON.stringify({ state: sanitized }),
        });
        map[slot] = serverRec;
        writeLocalSaves(map);
        return { record: serverRec, syncedToServer: true };
      } catch {
        // Keep local backup safely persisted
      }
    }
    return { record: localRec, syncedToServer: false };
  },

  async deleteSlot(slot: 1 | 2 | 3): Promise<void> {
    const map = readLocalSaves();
    delete map[slot];
    writeLocalSaves(map);
    if (hasAuthToken()) {
      try {
        await apiFetch(`/api/dntu-horror/saves/${slot}`, { method: 'DELETE' });
      } catch {
        // Ignore offline delete failure
      }
    }
  },

  async completeSlot(
    slot: 1 | 2 | 3,
    endingId: DntuEndingId,
    latestState: DntuSaveState,
  ): Promise<DntuCompleteResponse> {
    if (hasAuthToken()) {
      try {
        // Ensure latest save is synced right before claiming completion
        await this.saveSlot(slot, latestState);
        return await apiFetch<DntuCompleteResponse>(`/api/dntu-horror/saves/${slot}/complete`, {
          method: 'POST',
          body: JSON.stringify({ endingId }),
        });
      } catch {
        // Fallback below
      }
    }
    const check = canClaimDntuEnding(latestState, endingId);
    if (!check.ok) {
      throw new Error(`Chưa đủ điều kiện mở kết cục (${check.reason})`);
    }
    const completions = readLocalCompletions();
    const firstTimeEnding = !completions.some((c) => c.endingId === endingId);
    const reward = computeDntuEndingReward(endingId, latestState, firstTimeEnding);
    const endingDef = DNTU_ENDINGS[endingId];
    completions.unshift({
      endingId,
      playTimeSec: latestState.playTimeSec,
      caughtCount: latestState.caughtCount,
      evidenceCount: latestState.evidenceIds.length,
      coinAwarded: reward.coinAwarded,
      fameAwarded: reward.fameAwarded,
      completedAt: new Date().toISOString(),
    });
    writeLocalCompletions(completions);
    return {
      endingId,
      endingTitle: endingDef.title,
      coinAwarded: reward.coinAwarded,
      fameAwarded: reward.fameAwarded,
      rewardTitle: reward.rewardTitle,
      firstTimeEnding,
      playTimeSec: latestState.playTimeSec,
      evidenceCount: latestState.evidenceIds.length,
      caughtCount: latestState.caughtCount,
      visitedRoomCount: latestState.visitedRooms.length,
    };
  },
};
