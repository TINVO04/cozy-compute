/**
 * What the guardians do when they are hurt badly: a blow over the whole hall. Every one says beforehand where nobody is
 * hurt, and leaves its master spent.
 */
export type WrathMode =
  /** A ring runs outward from the middle. Rock breaks it, and whoever leaps at the right moment is over it. */
  | 'wave'
  /** Everything but a few bright places. */
  | 'slabs'
  /** Everything the guardian can see. */
  | 'shade'
  /** Everything but the islets; the flood has rules of its own. */
  | 'tide';

export interface GuardianWrath {
  name: string;
  /** What to do, as short as a shout. */
  hint: string;
  /** One after the other. */
  parts: readonly WrathMode[];
  /** At what share of its health it comes. */
  at: readonly number[];
  /** What it takes from whoever is caught, as a share of full health. */
  hurts: number;
  /** What it does in between, every so often. */
  trick: { name: string; everyMs: number };
}
export const GUARDIAN_WRATH: readonly GuardianWrath[] = [
  {
    name: 'Đại Hồng Thủy',
    hint: 'Nấp sau cột đá, hoặc lướt né khi sóng tới',
    parts: ['wave'],
    at: [0.65, 0.3],
    hurts: 0.3,
    trick: { name: 'Mưa Nhớt', everyMs: 12_000 },
  },
  {
    name: 'Địa Chấn',
    hint: 'Chạy vào vòng xanh',
    parts: ['slabs'],
    at: [0.65, 0.3],
    hurts: 0.35,
    trick: { name: 'Đá Lở', everyMs: 12_000 },
  },
  {
    name: 'Màn Bào Tử',
    hint: 'Chạy vào vòng xanh, hai lần liền',
    parts: ['slabs', 'slabs'],
    at: [0.65, 0.3],
    hurts: 0.32,
    trick: { name: 'Gieo Nấm', everyMs: 13_000 },
  },
  {
    name: 'Bão Tuyệt Đối',
    hint: 'Nấp sau gương băng hoặc cột tinh thể',
    parts: ['shade'],
    at: [0.65, 0.3],
    hurts: 0.42,
    trick: { name: 'Vòng Băng Nhọn', everyMs: 12_000 },
  },
  {
    name: 'Dung Nham Dâng',
    hint: 'Leo lên bệ đá',
    parts: ['tide'],
    at: [],
    hurts: 0,
    trick: { name: 'Cột Lửa', everyMs: 12_000 },
  },
  {
    name: 'Tận Diệt',
    hint: 'Ba đợt: né sóng, vào vòng xanh, nấp sau cột',
    parts: ['wave', 'slabs', 'shade'],
    at: [0.6, 0.25],
    hurts: 0.3,
    trick: { name: 'Mưa Sao', everyMs: 14_000 },
  },
];

/** What to do about each kind, where one follows that is not the guardian's own. */
const MODE_HINTS: Record<WrathMode, string> = {
  wave: 'Sóng tới, lướt né hoặc nấp sau đá',
  slabs: 'Chạy vào vòng xanh',
  shade: 'Nấp sau đá',
  tide: 'Leo lên bệ đá',
};
/** What each guardian has learnt from another one, far down in the Abyss. */
const LEARNT: readonly WrathMode[] = ['slabs', 'wave', 'wave', 'slabs', 'slabs', 'slabs'];

/** How a guardian strikes at a depth of the Abyss: more often, and from the third on with one blow more. */
export function wrathRules(region: number, depth = 0): GuardianWrath & { hints: readonly string[] } {
  const own = GUARDIAN_WRATH[region - 1]!;
  const flood = own.parts[0] === 'tide';
  const more = depth >= 3 ? [LEARNT[region - 1]!] : [];
  return {
    ...own,
    // The flood comes and goes by itself; only what was learnt is struck like this.
    parts: flood ? more : [...own.parts, ...more],
    at: flood ? (more.length ? [0.6, 0.3] : []) : depth ? [0.75, 0.5, 0.25] : own.at,
    hurts: own.hurts || 0.3,
    hints: [...(flood ? [] : own.parts.map(() => own.hint)), ...more.map((mode) => MODE_HINTS[mode])],
  };
}

/** What the travellers see of it. */
export interface CaveWrathView {
  name: string;
  hint: string;
  mode: WrathMode;
  /** Where it comes from. */
  x: number;
  y: number;
  /** When it was announced, when it strikes, and when it is over. */
  from: number;
  strikeAt: number;
  until: number;
  safe: { x: number; y: number; r: number }[];
  part: number;
  parts: number;
}
export const WRATH = {
  /** Time to get there, for the first part and for those that follow. */
  warnMs: 3400,
  nextMs: 3000,
  /** How fast the ring runs, in dots a second. */
  waveSpeed: 440,
  waveEnds: 900,
  safeRadius: 88,
  /** So long the guardian gets its breath back. */
  spentMs: 4200,
} as const;
/** How long the guardian shows itself before anybody may do anything to anybody. */
export const ENTRANCE_MS = 3000;
