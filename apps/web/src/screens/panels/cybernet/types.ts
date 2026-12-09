export type CyberWindowApp =
  'thispc' | 'lol' | 'valorant' | 'aimlab' | 'food' | 'specs' | 'browser' | 'music' | 'recycle';

export interface CyberPersonalBest {
  lolBestScore: number;
  lolWins: number;
  lolBestCs: number;
  lolBestKda: string;
  valBestScore: number;
  valBestHsRate: number;
  valBestRound: number;
  valTotalKills: number;
  aimBestRank: 'S' | 'A' | 'B' | 'C' | null;
  aimBestAvgMs: number | null;
  aimRunsCompleted: number;
}

const STORAGE_KEY = 'cozy:cybernet:pb:v1';

const DEFAULT_PB: CyberPersonalBest = {
  lolBestScore: 0,
  lolWins: 0,
  lolBestCs: 0,
  lolBestKda: '0/0',
  valBestScore: 0,
  valBestHsRate: 0,
  valBestRound: 0,
  valTotalKills: 0,
  aimBestRank: null,
  aimBestAvgMs: null,
  aimRunsCompleted: 0,
};

const RANK_ORDER: Record<'S' | 'A' | 'B' | 'C', number> = {
  S: 4,
  A: 3,
  B: 2,
  C: 1,
};

export function loadCyberPersonalBest(): CyberPersonalBest {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PB };
    const parsed = JSON.parse(raw) as Partial<CyberPersonalBest>;
    return { ...DEFAULT_PB, ...parsed };
  } catch {
    return { ...DEFAULT_PB };
  }
}

export function saveCyberPersonalBest(patch: Partial<CyberPersonalBest>): CyberPersonalBest {
  const prev = loadCyberPersonalBest();
  const next: CyberPersonalBest = {
    ...prev,
    lolBestScore: Math.max(prev.lolBestScore, patch.lolBestScore ?? 0),
    lolWins: patch.lolWins !== undefined ? Math.max(prev.lolWins, patch.lolWins) : prev.lolWins,
    lolBestCs: Math.max(prev.lolBestCs, patch.lolBestCs ?? 0),
    lolBestKda:
      (patch.lolBestScore ?? 0) > prev.lolBestScore && patch.lolBestKda ? patch.lolBestKda : prev.lolBestKda,
    valBestScore: Math.max(prev.valBestScore, patch.valBestScore ?? 0),
    valBestHsRate: Math.max(prev.valBestHsRate, patch.valBestHsRate ?? 0),
    valBestRound: Math.max(prev.valBestRound, patch.valBestRound ?? 0),
    valTotalKills:
      patch.valTotalKills !== undefined
        ? Math.max(prev.valTotalKills, patch.valTotalKills)
        : prev.valTotalKills,
    aimRunsCompleted:
      patch.aimRunsCompleted !== undefined
        ? Math.max(prev.aimRunsCompleted, patch.aimRunsCompleted)
        : prev.aimRunsCompleted,
    aimBestRank: (() => {
      if (!patch.aimBestRank) return prev.aimBestRank;
      if (!prev.aimBestRank) return patch.aimBestRank;
      return RANK_ORDER[patch.aimBestRank] >= RANK_ORDER[prev.aimBestRank]
        ? patch.aimBestRank
        : prev.aimBestRank;
    })(),
    aimBestAvgMs: (() => {
      if (!patch.aimBestAvgMs) return prev.aimBestAvgMs;
      if (!prev.aimBestAvgMs) return patch.aimBestAvgMs;
      return Math.min(prev.aimBestAvgMs, patch.aimBestAvgMs);
    })(),
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors in restricted browsers.
  }
  return next;
}
