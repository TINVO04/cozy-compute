/**
 * Task 34 — Poop Urge Meter (Thanh Mắc Ỉa) & distance-driven biology.
 *
 * Walking is the faucet: roughly every 350 px of real movement on the town map (≈12 m) buys one
 * urge point. The meter is split into four comic stages — bình thường → hơi mắc → mắc dữ dội →
 * sắp nổ — each with its own face, colour and one-liner so the HUD can react without any extra
 * state. This module is pure math: the zustand store (`apps/web/src/lib/store.ts`) owns the live
 * value, and `PlayerLayer` feeds it the distance the collision solver actually allowed.
 */

export const POOP_URGE_MIN = 0;
export const POOP_URGE_MAX = 100;

/** Pixels of walking distance that buy a single urge point (~12 m on the town map). */
export const POOP_PIXELS_PER_URGE = 350;
/** Metres of walking distance that buy a single urge point. */
export const POOP_METERS_PER_URGE = 12;
/** Town-map pixels per metre implied by the two constants above (≈29.17 px/m). */
export const POOP_PIXELS_PER_METER = POOP_PIXELS_PER_URGE / POOP_METERS_PER_URGE;

export type PoopState = 'normal' | 'mild' | 'urgent' | 'exploding';

export interface PoopStateDefinition {
  readonly id: PoopState;
  /** Inclusive lower bound of the state on the 0..100 meter. */
  readonly min: number;
  /** Inclusive upper bound of the state on the 0..100 meter. */
  readonly max: number;
  readonly label: string;
  readonly face: string;
  /** Main bar colour (hex) for the HUD fill. */
  readonly color: string;
  /** Soft companion colour for the HUD glow / border. */
  readonly glow: string;
  /** Short, funny status line shown under the gauge. */
  readonly quip: string;
}

export const POOP_STATES: readonly PoopStateDefinition[] = [
  {
    id: 'normal',
    min: 0,
    max: 39,
    label: 'Bình thường',
    face: '😊',
    color: '#4ade80',
    glow: 'rgba(74, 222, 128, 0.45)',
    quip: 'Nhẹ nhõm, thoải mái. Cứ đi dạo vô tư!',
  },
  {
    id: 'mild',
    min: 40,
    max: 69,
    label: 'Hơi mắc',
    face: '😟',
    color: '#f59e0b',
    glow: 'rgba(245, 158, 11, 0.5)',
    quip: 'Bụng bắt đầu gợn sóng… kiếm nhà vệ sinh dần đi nhé.',
  },
  {
    id: 'urgent',
    min: 70,
    max: 89,
    label: 'Mắc dữ dội',
    face: '😖',
    color: '#b45309',
    glow: 'rgba(180, 83, 9, 0.55)',
    quip: 'Toát mồ hôi rồi! Bồn cầu ơi, em ở đâu?',
  },
  {
    id: 'exploding',
    min: 90,
    max: 100,
    label: 'Sắp nổ',
    face: '🤯',
    color: '#ef4444',
    glow: 'rgba(239, 68, 68, 0.6)',
    quip: 'BÁO ĐỘNG ĐỎ! Nín thở mà chạy đi tìm bồn cầu!',
  },
] as const;

/** Lower bound lookup by state id, handy for HUD markers and tests. */
export const POOP_STATE_MIN: Record<PoopState, number> = {
  normal: 0,
  mild: 40,
  urgent: 70,
  exploding: 90,
};

export const POOP_STATE_BY_ID: Record<PoopState, PoopStateDefinition> = POOP_STATES.reduce(
  (acc, state) => {
    acc[state.id] = state;
    return acc;
  },
  {} as Record<PoopState, PoopStateDefinition>,
);

/** Clamps any number into the honest 0..100 range, treating `NaN` as 0 and ±∞ as the nearest end. */
export function clampPoopUrge(urge: number): number {
  if (Number.isNaN(urge)) return POOP_URGE_MIN;
  return Math.max(POOP_URGE_MIN, Math.min(POOP_URGE_MAX, urge));
}

/** Maps a 0..100 urge value to its comic stage. */
export function poopStateFor(urge: number): PoopState {
  const value = clampPoopUrge(urge);
  if (value >= POOP_STATE_MIN.exploding) return 'exploding';
  if (value >= POOP_STATE_MIN.urgent) return 'urgent';
  if (value >= POOP_STATE_MIN.mild) return 'mild';
  return 'normal';
}

/** Whole urge points earned by `pixels` of walking distance (fractions are banked by the caller). */
export function distanceToPoopUrge(pixels: number): number {
  if (!Number.isFinite(pixels) || pixels <= 0) return 0;
  return Math.floor(pixels / POOP_PIXELS_PER_URGE);
}

/** Whole urge points earned by `meters` of walking distance. */
export function metersToPoopUrge(meters: number): number {
  if (!Number.isFinite(meters) || meters <= 0) return 0;
  return Math.floor(meters / POOP_METERS_PER_URGE);
}

/** Urge level as a 0..1 fraction, for HUD bar widths. */
export function poopUrgeProgress(urge: number): number {
  return clampPoopUrge(urge) / POOP_URGE_MAX;
}

export interface PoopUrgeTick {
  /** Meter value after the tick. */
  urge: number;
  /** Sub-350px walking remainder carried into the next tick. */
  distancePx: number;
  /** Whole urge points bought by this tick (before the 100 cap). */
  gained: number;
  /** Stage after the tick. */
  state: PoopState;
  /** True when the meter is pinned at 100. */
  full: boolean;
}

/**
 * Adds a chunk of walked distance to the meter, banking the sub-350px remainder so that many
 * small steps still add up to a point (no distance is ever swallowed by frame slicing).
 */
export function accumulateWalkDistance(urge: number, distancePx: number, deltaPx: number): PoopUrgeTick {
  const base = clampPoopUrge(urge);
  const carried = Number.isFinite(distancePx) ? Math.max(0, distancePx) : 0;
  const walked = Number.isFinite(deltaPx) ? Math.max(0, deltaPx) : 0;
  const totalPx = carried + walked;
  const gained = Math.floor(totalPx / POOP_PIXELS_PER_URGE);
  const nextUrge = clampPoopUrge(base + gained);
  return {
    urge: nextUrge,
    distancePx: totalPx - gained * POOP_PIXELS_PER_URGE,
    gained,
    state: poopStateFor(nextUrge),
    full: nextUrge >= POOP_URGE_MAX,
  };
}
