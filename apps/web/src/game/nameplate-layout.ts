/**
 * Pure geometry for everything that floats above an avatar: the nameplate, the status line and
 * speech bubble, and the overhead height of a held trophy fish.
 *
 * Kept free of Phaser so the numbers can be unit-tested (see `nameplate-layout.test.ts`).
 */

/** Crown of a standing person in container-local pixels (soles just above the origin). */
export const HEAD_TOP_Y = -72;
/** Gap between the top of the head (or a held trophy) and the bottom edge of the nameplate. */
export const NAMEPLATE_GAP = 6;
/** Gap between the nameplate and the status line / speech bubble stacked above it. */
export const STATUS_GAP = 13;
/** Container-local Y of the raised palms; the man reaches a little higher. */
const PALMS_UP_Y = { nu: -64, nam: -69 } as const;
/** Centre of a fish of `height` pixels lying in both raised hands, its belly in the palms and only its fins past them. */
export const heldFishY = (build: keyof typeof PALMS_UP_Y, height: number): number =>
  PALMS_UP_Y[build] + 3 - Math.max(height * 0.32, height / 2 - 4);
/** Clearance between the top of an overhead fish (its aura/sparkles included) and the nameplate. */
export const TROPHY_GAP = 8;

export interface NameplateAnchor {
  /** Container-local Y of the crown of the head. */
  headTopY: number;
  /** Container-local Y of the nameplate origin (its bottom edge). */
  restLabelY: number;
}

/** The nameplate hangs `NAMEPLATE_GAP` pixels above the crown, so the claimed gap is the gap drawn. */
export const nameplateAnchor = (): NameplateAnchor => ({
  headTopY: HEAD_TOP_Y,
  restLabelY: HEAD_TOP_Y - NAMEPLATE_GAP,
});

/**
 * Nameplate Y that clears an overhead trophy fish of `fishHeight` pixels, measured from the fish's
 * centre so even a colossal catch plus its aura never crops the player's name.
 */
export function trophyLabelY(fishBaseY: number, fishHeight: number): number {
  return fishBaseY - fishHeight / 2 - TROPHY_GAP;
}
