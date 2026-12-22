/**
 * Universal LPC animation layout — the single source of truth for how many frames every
 * animation ships, in which order they play, and which sheet row belongs to which direction.
 *
 * Transcribed from the pinned upstream pack
 * (Universal-LPC-Spritesheet-Character-Generator @ 58ce1aa4):
 *   - `tools/layout/universal-expanded.json`  (13 × 54 grid of named frames, 64×64 cells)
 *   - `sources/state/constants.ts`            (ANIMATION_OFFSETS / ANIMATIONS names)
 *   - `sources/custom-animations.ts`          (the 128×128 `tool_rod` custom animation)
 *
 * Every standard sheet is a grid of 64×64 cells, at most 13 columns wide, with rows ordered
 * north → west → south → east (the pack's own row order; the in-game direction index uses
 * down/left/right/up, so renderers translate once — see `lpcAnimRow`).
 *
 * Frame counts were verified against the shipped PNG dimensions
 * (`apps/web/public/lpc-pack/body/bodies/male/*.png`), which are exactly
 * `frameCount * 64` wide and `rows.length * 64` tall.
 */

/** Cell size of every standard LPC sheet. */
export const LPC_FRAME_SIZE = 64;

/** Compass directions in the pack's sheet row order. */
export const LPC_DIRECTIONS = ['north', 'west', 'south', 'east'] as const;
export type LpcDirection = (typeof LPC_DIRECTIONS)[number];

/** One-letter codes the upstream layout uses in frame specs, e.g. `"thrust-n,3"`. */
export const LPC_DIRECTION_CODES: Record<LpcDirection, string> = {
  north: 'n',
  west: 'w',
  south: 's',
  east: 'e',
};

export type LpcAnimName =
  | 'spellcast'
  | 'thrust'
  | 'walk'
  | 'slash'
  | 'shoot'
  | 'hurt'
  | 'climb'
  | 'idle'
  | 'jump'
  | 'sit'
  | 'emote'
  | 'run'
  | 'combat_idle'
  | 'backslash'
  | 'halfslash'
  // Custom (non-universal) pack animations. `wheelchair` ships a 2-frame sheet directly under the
  // item's `background/` and `foreground/` folders, so it has no `<sheet>/` sub-directory.
  | 'wheelchair'
  // Task 54 — oversized weapon sheets. Big weapons (greatswords, war axes, halberds, dragon
  // spears) ship their swings in larger cells with the 64px body centred inside each frame
  // (verified against upstream `sources/chargen.js`: every 64px layer is blitted at
  // `offset = (frameSize - 64) / 2`). `_128` variants use 128px cells, `oversize` 192px cells.
  | 'walk_128'
  | 'slash_128'
  | 'backslash_128'
  | 'halfslash_128'
  | 'thrust_128'
  | 'slash_oversize'
  | 'slash_reverse_oversize'
  | 'thrust_oversize';

export interface LpcAnimSpec {
  /** Sheet file stem under an item path (`walk` → `<path>/walk.png`). */
  sheet: string;
  /** Name used inside pack item definitions' `animations` arrays. */
  defName: string;
  /** Cell size on the sheet (always 64 for standard animations). */
  frameSize: number;
  /** Frames per direction actually present in the sheet (≤ 13). */
  frameCount: number;
  /** Play order as sheet column indexes (length may repeat or skip frames). */
  order: readonly number[];
  /**
   * Sheet row per direction index (north, west, south, east).
   * A single entry means the animation ships one front-facing row reused for every direction.
   */
  rows: readonly number[];
  /** Suggested world playback rate (frames per second). */
  frameRate: number;
  /** -1 loops forever, 0 plays once (Phaser semantics). */
  repeat: number;
}

/** `0..n-1` as a play order. */
const seq = (count: number): number[] => Array.from({ length: count }, (_, i) => i);
const FOUR_ROWS = [0, 1, 2, 3] as const;
/** `hurt` and `climb` ship a single front-facing row on the universal sheet. */
const ONE_ROW = [0] as const;

export const ANIM_LAYOUT: Readonly<Record<LpcAnimName, LpcAnimSpec>> = {
  spellcast: {
    sheet: 'spellcast',
    defName: 'spellcast',
    frameSize: LPC_FRAME_SIZE,
    frameCount: 7,
    order: seq(7),
    rows: FOUR_ROWS,
    frameRate: 10,
    repeat: 0,
  },
  thrust: {
    sheet: 'thrust',
    defName: 'thrust',
    frameSize: LPC_FRAME_SIZE,
    frameCount: 8,
    order: seq(8),
    rows: FOUR_ROWS,
    frameRate: 10,
    repeat: 0,
  },
  walk: {
    sheet: 'walk',
    defName: 'walk',
    frameSize: LPC_FRAME_SIZE,
    frameCount: 9,
    order: seq(9),
    rows: FOUR_ROWS,
    frameRate: 8,
    repeat: -1,
  },
  slash: {
    sheet: 'slash',
    defName: 'slash',
    frameSize: LPC_FRAME_SIZE,
    frameCount: 6,
    order: seq(6),
    rows: FOUR_ROWS,
    frameRate: 10,
    repeat: 0,
  },
  shoot: {
    sheet: 'shoot',
    defName: 'shoot',
    frameSize: LPC_FRAME_SIZE,
    frameCount: 13,
    order: seq(13),
    rows: FOUR_ROWS,
    frameRate: 14,
    repeat: 0,
  },
  hurt: {
    sheet: 'hurt',
    defName: 'hurt',
    frameSize: LPC_FRAME_SIZE,
    frameCount: 6,
    order: seq(6),
    rows: ONE_ROW,
    frameRate: 10,
    repeat: 0,
  },
  climb: {
    sheet: 'climb',
    defName: 'climb',
    frameSize: LPC_FRAME_SIZE,
    frameCount: 6,
    order: seq(6),
    rows: ONE_ROW,
    frameRate: 8,
    repeat: 0,
  },
  idle: {
    sheet: 'idle',
    defName: 'idle',
    frameSize: LPC_FRAME_SIZE,
    frameCount: 2,
    order: seq(2),
    rows: FOUR_ROWS,
    frameRate: 4,
    repeat: -1,
  },
  jump: {
    sheet: 'jump',
    defName: 'jump',
    frameSize: LPC_FRAME_SIZE,
    frameCount: 5,
    order: seq(5),
    rows: FOUR_ROWS,
    frameRate: 10,
    repeat: 0,
  },
  sit: {
    sheet: 'sit',
    defName: 'sit',
    frameSize: LPC_FRAME_SIZE,
    frameCount: 3,
    order: seq(3),
    rows: FOUR_ROWS,
    frameRate: 4,
    repeat: -1,
  },
  emote: {
    sheet: 'emote',
    defName: 'emote',
    frameSize: LPC_FRAME_SIZE,
    frameCount: 3,
    order: seq(3),
    rows: FOUR_ROWS,
    frameRate: 4,
    repeat: -1,
  },
  run: {
    sheet: 'run',
    defName: 'run',
    frameSize: LPC_FRAME_SIZE,
    frameCount: 8,
    order: seq(8),
    rows: FOUR_ROWS,
    frameRate: 12,
    repeat: -1,
  },
  combat_idle: {
    // The sheet file is `combat_idle.png`; pack definitions call the animation `combat`.
    sheet: 'combat_idle',
    defName: 'combat',
    frameSize: LPC_FRAME_SIZE,
    frameCount: 2,
    order: seq(2),
    rows: FOUR_ROWS,
    frameRate: 4,
    repeat: -1,
  },
  backslash: {
    sheet: 'backslash',
    defName: '1h_backslash',
    frameSize: LPC_FRAME_SIZE,
    frameCount: 13,
    order: seq(13),
    rows: FOUR_ROWS,
    frameRate: 14,
    repeat: 0,
  },
  halfslash: {
    sheet: 'halfslash',
    defName: '1h_halfslash',
    frameSize: LPC_FRAME_SIZE,
    frameCount: 6,
    order: seq(6),
    rows: FOUR_ROWS,
    frameRate: 10,
    repeat: 0,
  },
  // Custom wheelchair art: the pack ships `background/<variant>.png` and `foreground/<variant>.png`
  // straight under the item path (no `wheelchair/` sub-folder), hence the empty `sheet` stem, and
  // two frames (seat + a spun wheel) reused for every direction. Upstream drives the seated
  // character with the `sit` sheet's frame 2 while this sheet animates; see `lpc-avatar.ts`.
  wheelchair: {
    sheet: '',
    defName: 'wheelchair',
    frameSize: LPC_FRAME_SIZE,
    frameCount: 2,
    order: seq(2),
    rows: FOUR_ROWS,
    frameRate: 4,
    repeat: -1,
  },
  // Task 54 — oversized weapon animations. Frame counts and play orders were transcribed from
  // upstream `sources/custom-animations.js`; `walk_128` reuses the standard 9-frame walk cycle.
  // The on-disk sheets measure: `walk_128`/`slash_128` = 13×128 × 4 rows (1664×512),
  // `slash_oversize` = 6×192 × 4 rows (1152×768), `thrust_oversize` = 8×192 × 4 rows (1536×768).
  walk_128: {
    // The walk-cycle art lives in the item's `walk/` folder (direct file, no sub-sheet).
    sheet: 'walk',
    defName: 'walk_128',
    frameSize: 128,
    frameCount: 13,
    order: seq(9),
    rows: FOUR_ROWS,
    frameRate: 8,
    repeat: -1,
  },
  slash_128: {
    sheet: 'slash',
    defName: 'slash_128',
    frameSize: 128,
    frameCount: 6,
    order: seq(6),
    rows: FOUR_ROWS,
    frameRate: 10,
    repeat: 0,
  },
  backslash_128: {
    sheet: 'backslash',
    defName: 'backslash_128',
    frameSize: 128,
    frameCount: 13,
    order: seq(13),
    rows: FOUR_ROWS,
    frameRate: 14,
    repeat: 0,
  },
  halfslash_128: {
    sheet: 'halfslash',
    defName: 'halfslash_128',
    frameSize: 128,
    frameCount: 6,
    order: seq(6),
    rows: FOUR_ROWS,
    frameRate: 10,
    repeat: 0,
  },
  thrust_128: {
    sheet: 'thrust',
    defName: 'thrust_128',
    frameSize: 128,
    frameCount: 8,
    order: seq(8),
    rows: FOUR_ROWS,
    frameRate: 10,
    repeat: 0,
  },
  slash_oversize: {
    // On-disk folders: `attack_slash/` (and `attack_slash/behind/` for the second plane).
    sheet: 'attack_slash',
    defName: 'slash_oversize',
    frameSize: 192,
    frameCount: 6,
    order: seq(6),
    rows: FOUR_ROWS,
    frameRate: 10,
    repeat: 0,
  },
  slash_reverse_oversize: {
    sheet: 'attack_slash_reverse',
    defName: 'slash_reverse_oversize',
    frameSize: 192,
    frameCount: 6,
    order: seq(6),
    rows: FOUR_ROWS,
    frameRate: 10,
    repeat: 0,
  },
  thrust_oversize: {
    // On-disk folders: `attack_thrust/` (8 frames — a thrust is two frames longer than a slash).
    sheet: 'attack_thrust',
    defName: 'thrust_oversize',
    frameSize: 192,
    frameCount: 8,
    order: seq(8),
    rows: FOUR_ROWS,
    frameRate: 10,
    repeat: 0,
  },
};

export const LPC_ANIM_NAMES = Object.keys(ANIM_LAYOUT) as LpcAnimName[];

/**
 * Animations baked into the on-demand combat texture (`ensureLpcCombatTexture`), in atlas order.
 * Kept out of the always-baked walk/idle/run/sit atlas so the ~40 extra frames are only paid for
 * once a player actually draws a weapon (Task 28). `combat_idle` is the drawn stance, `slash` the
 * first combo hit, `backslash` the second, `thrust` the finisher, and `spellcast`/`shoot` the two
 * weapon specials.
 */
export const LPC_COMBAT_ANIMS: readonly LpcAnimName[] = [
  'combat_idle',
  'slash',
  'backslash',
  'thrust',
  'spellcast',
  'shoot',
  // Task 54 — the oversized swing sheets big weapons actually ship (greatswords, war axes,
  // maces, scythes and halberds have no 64px `slash`/`thrust` at all). Both are baked into the
  // on-demand combat atlas so a combo hit plays the same art the pack authored for the swing.
  'slash_oversize',
  'thrust_oversize',
];

/**
 * Task 54 — oversized variants of each standard attack, in preference order. Pack items declare
 * the variant they ship in their `animations` array (`slash_oversize`, `walk_128`, …), so
 * renderers resolve a missing standard sheet to these before falling back to idle/walk. Variants
 * that appear in this table but not in {@link LPC_COMBAT_ANIMS} exist in the catalog only as
 * declarations — the pinned pack ships no sheet for them (e.g. `slash_128`) — so combat code must
 * intersect with the baked combat list before playing one.
 */
export const ATTACK_VARIANT_ANIMS: Partial<Record<LpcAnimName, readonly LpcAnimName[]>> = {
  slash: ['slash_oversize', 'slash_128', 'slash_reverse_oversize'],
  thrust: ['thrust_oversize', 'thrust_128'],
  backslash: ['backslash_128'],
  halfslash: ['halfslash_128'],
  walk: ['walk_128'],
};

/** Body stance held while a weapon is drawn (the `X` sheathe/unsheathe toggle). */
export const LPC_COMBAT_STANCE_ANIM: LpcAnimName = 'combat_idle';

/** Index of a compass direction in the pack's row order (north = 0 … east = 3). */
export function lpcDirectionIndex(direction: LpcDirection): number {
  const index = LPC_DIRECTIONS.indexOf(direction);
  return index < 0 ? 0 : index;
}

/**
 * Sheet row that holds `direction` for an animation. Single-row animations (`hurt`, `climb`)
 * always read row 0, because the sheet has no per-direction rows for them.
 */
export function lpcAnimRow(spec: LpcAnimSpec, direction: LpcDirection): number {
  return spec.rows.length === 1 ? spec.rows[0]! : (spec.rows[lpcDirectionIndex(direction)] ?? 0);
}

/** The `tool_rod` custom animation is a 128×128, 13-frame × 4-direction animation. */
export type LpcToolAnimName = 'tool_rod';

export interface LpcToolAnimSpec {
  /** Catalog item that provides the tool planes (`paths` = back, `paths2` = front). */
  itemId: string;
  /** Cell size of the custom animation sheet (larger than the 64px character cell). */
  frameSize: number;
  /** Frames per direction on the custom sheet. */
  frameCount: number;
  directions: readonly LpcDirection[];
  /** Plane stems composited behind, then in front of, the character. */
  planes: readonly ['bg', 'fg'];
  /** Standard animation the character body plays under the tool. */
  bodyAnim: LpcAnimName;
  /** Sheet column of `bodyAnim` for each output frame (upstream frame remap). */
  bodyFrames: readonly number[];
  frameRate: number;
  /**
   * Legacy whole-anim loop count. Task 55 — the fishing rod never loops any more: gameplay
   * drives the pose through {@link LpcToolAnimSpec.phases} instead, so this stays `0`.
   */
  repeat: number;
  /**
   * Task 55 — gameplay-driven pose states over the sheet's frames (both ends inclusive). Each
   * phase becomes one Phaser animation (`<key>:<phase><dir>`):
   *
   * - `cast`:  frames 0..5 play exactly ONCE when the line is cast, then freeze on the pose.
   * - `hold`:  frame 5 pinned steady — rod extended over the water while waiting for a bite.
   * - `bite`:  frames 7..9 loop — the rod bends and tugs downward while the fish fights.
   * - `reel`:  frames 10..12 play once — the pull-back stroke of reeling the catch in.
   */
  phases: Readonly<Record<LpcFishingPhase, LpcToolAnimPhase>>;
}

/** One gameplay pose of the fishing-rod sheet. */
export interface LpcToolAnimPhase {
  /** First sheet frame of the phase (inclusive). */
  from: number;
  /** Last sheet frame of the phase (inclusive). */
  to: number;
  /** Suggested playback rate (frames per second). */
  frameRate: number;
  /** -1 loops within the phase (a tug), 0 plays once and freezes on the last frame. */
  repeat: number;
}

/** The four authentic rod poses (Task 55): cast once, hold, bite tug, reel pull-back. */
export type LpcFishingPhase = 'cast' | 'hold' | 'bite' | 'reel';

export const LPC_TOOL_ANIM_LAYOUT: Readonly<Record<LpcToolAnimName, LpcToolAnimSpec>> = {
  tool_rod: {
    itemId: 'tools/tool_rod',
    frameSize: 128,
    frameCount: 13,
    directions: LPC_DIRECTIONS,
    planes: ['bg', 'fg'],
    // The rod artwork is drawn over the character's `thrust` animation, re-ordered upstream
    // so the cast holds on frames 4-5 and snaps back on 11-12 (sources/custom-animations.ts).
    bodyAnim: 'thrust',
    bodyFrames: [0, 1, 2, 3, 4, 5, 4, 4, 4, 5, 4, 2, 3],
    frameRate: 10,
    // Task 55 — the cast must never loop (`repeat: -1` made the rod swing forever). Gameplay
    // now steps through `phases`: one cast sweep, a steady wait, a bite tug and one reel pull.
    repeat: 0,
    // Task 69 — 1:1 with the pack sheet: the `tool_rod` grid's first two columns are EMPTY (the
    // art starts at column 2), so the old `cast: 0..5` began with two rod-less frames — the
    // character visibly swung nothing. The real sweep is rest-carry (2) → raise (3) → THE WHIP
    // WITH THE CURVED LINE (4) → settle (5), exactly the frames the reference screenshot maps.
    phases: {
      cast: { from: 2, to: 5, frameRate: 8, repeat: 0 },
      // Waiting bob: the extended hold pose with the pack's gentle tip bob (columns 6..7).
      hold: { from: 6, to: 7, frameRate: 4, repeat: -1 },
      // Bite strain: the heavy bend with the taut line (columns 10-11) — the pack authors the
      // tug as an oscillation of the two strained bends, NOT the calm bobs at 7..9.
      bite: { from: 10, to: 11, frameRate: 6, repeat: -1 },
      // Reel crank: from the heavy bend through the tight coil (columns 10→12): line shortens.
      reel: { from: 10, to: 12, frameRate: 10, repeat: 0 },
    },
  },
};

export const LPC_FISHING_ROD_ANIM = LPC_TOOL_ANIM_LAYOUT.tool_rod;
