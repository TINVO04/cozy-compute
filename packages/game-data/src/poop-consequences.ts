/**
 * Task 36 — Defecation on the spot, persistent poop piles, soiled pants & skid trails.
 *
 * Task 34 owns the urge math (`poop-system.ts`); this module owns the *consequences*: how long
 * the crouched channel takes, how badly soiled pants slow you down, how often a skid smear is
 * dropped and how close you must stand to clean a pile up. Pure math only — the zustand store and
 * the Phaser world read these, and the authoritative room applies the same speed multiplier so the
 * debuff is never a client-side illusion.
 */

/** Crouched "đi vệ sinh tại chỗ" channel length. Interrupting it before this soils the pants. */
export const POOP_CHANNEL_MS = 3000;

/** How long a full belly holds before it goes off, and how long the pile it leaves stays. */
export const POOP_FUSE_MS = 6000;
export const POOP_MESS_MS = 40_000;
/** The last stretch of that, in which the pile fades. */
export const POOP_MESS_FADE_MS = 4000;

/** Soiled pants slow the player to 70% of their normal speed (a 30% debuff). */
export const SOILED_SPEED_MULTIPLIER = 0.7;

/** What everybody can see of somebody's belly. */
export const BELLY = { calm: 0, urgent: 1, stinky: 2 } as const;

/** Whoever has just gone off reeks, and drags along at half speed, for this long or until a wash. */
export const STINK_MS = 20_000;
export const STINK_SPEED_MULTIPLIER = 0.5;
/** Who stands this close to it pulls a face. */
export const STINK_REACH_PX = 105;

/**
 * Task 62 — at most 5 soiled accidents in a row without a successful toilet visit (or a bath).
 * After the cap, "đi vệ sinh tại chỗ" is refused until one of those resets the streak, so key
 * spamming can neither loop the accident nor drain/ bypass the soiled state machine.
 */
export const MAX_SOILED_ACCIDENTS = 5;

/** Walking distance between two brown skid smears while soiled. */
export const SOILED_SKID_INTERVAL_PX = 18;

/** How close the player must stand for the `[E] Dọn dẹp` prompt to appear. */
export const POOP_CLEAN_RADIUS_PX = 46;

/** Cleaning a pile also wipes the skid cluster within this radius, so one press clears a smear. */
export const POOP_CLEAN_CLUSTER_RADIUS_PX = 58;

/** Hard cap on live skid smears per scene; the oldest are recycled so a long walk cannot leak. */
export const MAX_POOP_SKIDS_PER_SCENE = 240;

/** Reasons a defecation channel can be cut short. Every one of them dirties the pants. */
export type PoopInterruptReason = 'moved' | 'stood-up' | 'cancelled';

export const POOP_INTERRUPT_LABELS: Record<PoopInterruptReason, string> = {
  moved: 'Đứng dậy đi tiếp khi chưa xong',
  'stood-up': 'Đứng lên giữa chừng',
  cancelled: 'Huỷ ngang',
};

/** Crouched channel completion as a 0..1 fraction; safe against junk and negative deltas. */
export function poopChannelProgress(elapsedMs: number, durationMs = POOP_CHANNEL_MS): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
  if (!Number.isFinite(durationMs) || durationMs <= 0) return 1;
  return Math.max(0, Math.min(1, elapsedMs / durationMs));
}

/** True once the channel has run its full length. */
export function isPoopChannelComplete(elapsedMs: number, durationMs = POOP_CHANNEL_MS): boolean {
  return poopChannelProgress(elapsedMs, durationMs) >= 1;
}

/** Remaining channel time in milliseconds, never negative. */
export function poopChannelRemainingMs(elapsedMs: number, durationMs = POOP_CHANNEL_MS): number {
  const elapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  const total = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : POOP_CHANNEL_MS;
  return Math.max(0, total - elapsed);
}

/**
 * Applies the soiled debuff to any base speed. The authoritative room and the client predictor
 * both call this with the same multiplier, so reconciliation never fights the slow-down.
 */
export function soiledSpeed(baseSpeed: number, soiled: boolean): number {
  if (!Number.isFinite(baseSpeed)) return 0;
  return soiled ? baseSpeed * SOILED_SPEED_MULTIPLIER : baseSpeed;
}

/** Walking speed with everything the belly did to it. The two do not add up: the worse one counts. */
export function bellySpeed(baseSpeed: number, soiled: boolean, stinky: boolean): number {
  if (!stinky) return soiledSpeed(baseSpeed, soiled);
  return Number.isFinite(baseSpeed) ? baseSpeed * STINK_SPEED_MULTIPLIER : 0;
}

/** True when a step of `distancePx` should leave another skid smear behind the walker. */
export function shouldDropSkid(accumulatedPx: number, movedPx: number): boolean {
  const carried = Number.isFinite(accumulatedPx) ? Math.max(0, accumulatedPx) : 0;
  const moved = Number.isFinite(movedPx) ? Math.max(0, movedPx) : 0;
  return carried + moved >= SOILED_SKID_INTERVAL_PX;
}

/** Banks walking distance until a smear is due, returning the remaining carry. */
export function advanceSkidDistance(accumulatedPx: number, movedPx: number): number {
  const carried = Number.isFinite(accumulatedPx) ? Math.max(0, accumulatedPx) : 0;
  const moved = Number.isFinite(movedPx) ? Math.max(0, movedPx) : 0;
  const total = carried + moved;
  return total >= SOILED_SKID_INTERVAL_PX ? total % SOILED_SKID_INTERVAL_PX : total;
}

/** True when `x`/`y` is close enough to clean a pile dropped at `px`/`py`. */
export function withinCleanRange(
  x: number,
  y: number,
  px: number,
  py: number,
  radius = POOP_CLEAN_RADIUS_PX,
): boolean {
  const r = Number.isFinite(radius) && radius > 0 ? radius : POOP_CLEAN_RADIUS_PX;
  return Math.hypot(px - x, py - y) <= r;
}
