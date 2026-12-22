/**
 * Pure geometry for everything that floats above an avatar: the nameplate, the status line and
 * speech bubble, and the overhead height of a held trophy fish.
 *
 * Both renderers share the container origin but hang their art differently. The chibi canvas sheet
 * reserves `feetOffset` pixels between the origin and the crown of the head, while the LPC frame is
 * 80px tall with the feet sitting on the origin — which puts the crown of the head at roughly
 * `-56px`, not at `-feetOffset` (`-80px`). Anchoring the nameplate to `feetOffset` for LPC art left
 * it floating ~30px too high in the air, so every floating element derives its Y here instead.
 *
 * Kept free of Phaser so the numbers can be unit-tested (see `nameplate-layout.test.ts`).
 */

/** Crown of an LPC head in container-local pixels (pack cell + headroom, feet on the origin). */
export const LPC_HEAD_TOP_Y = -56;
/** Gap between the top of the head (or a held trophy) and the bottom edge of the nameplate. */
export const NAMEPLATE_GAP = 6;
/** Gap between the nameplate and the status line / speech bubble stacked above it. */
export const STATUS_GAP = 20;
/**
 * Height a held fish is raised to in the overhead trophy pose. Sized so the fish clears the crown
 * of the head (LPC head top is `-56`, so `-68` lifts the trophy 12px above the skull). Task 56 —
 * the pack's authentic `emote` V-raise pose (baked in `ensureLpcTrophyTexture`) holds it there.
 */
export const HELD_FISH_OVERHEAD_Y = { lpc: -68, chibi: -56 } as const;
/** Clearance between the top of an overhead fish (its aura/sparkles included) and the nameplate. */
export const TROPHY_GAP = 8;

export interface NameplateAnchor {
  /** Container-local Y of the crown of the head. */
  headTopY: number;
  /** Container-local Y of the nameplate origin (its bottom edge). */
  restLabelY: number;
}

/**
 * Head top and resting nameplate Y for a renderer. The nameplate hangs `NAMEPLATE_GAP` pixels above
 * the crown, so the claimed gap is exactly the gap drawn.
 */
export function nameplateAnchor(isLpc: boolean, feetOffset: number): NameplateAnchor {
  const headTopY = isLpc ? LPC_HEAD_TOP_Y : -feetOffset;
  return { headTopY, restLabelY: headTopY - NAMEPLATE_GAP };
}

/** Resting nameplate Y for call sites that do not need the head top. */
export function restLabelY(isLpc: boolean, feetOffset: number): number {
  return nameplateAnchor(isLpc, feetOffset).restLabelY;
}

/** Height of a held fish in the overhead trophy pose (LPC art hangs higher than chibi art). */
export function heldFishOverheadY(isLpc: boolean): number {
  return isLpc ? HELD_FISH_OVERHEAD_Y.lpc : HELD_FISH_OVERHEAD_Y.chibi;
}

/**
 * Nameplate Y that clears an overhead trophy fish of `fishHeight` pixels, measured from the fish's
 * centre so even a colossal catch plus its aura never crops the player's name.
 */
export function trophyLabelY(fishBaseY: number, fishHeight: number): number {
  return fishBaseY - fishHeight / 2 - TROPHY_GAP;
}
