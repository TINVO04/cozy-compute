import type { Rarity, SwingFxKind } from '@cozy/game-data';
import { playPixelFx } from './pixel-fx';
import type Phaser from 'phaser';

/**
 * World-combat presentation layer (Task 28). `weapon-stance.ts` in `@cozy/game-data` owns the data
 * (family → carry posture, combo anim and FX flavour); this module turns that data into the actual
 * Phaser swing FX and provides the rarity→colour bridge so a glowing greatsword throws a violet
 * arc and a plain iron dagger a slate one.
 */

/** Numeric accent per rarity, matching the CSS rarity palette used by cards and pills. */
export const RARITY_FX_COLOR: Record<Rarity, number> = {
  common: 0xcbd5e1,
  rare: 0x38bdf8,
  epic: 0xa855f7,
  legendary: 0xf59e0b,
  defiant: 0xfb7185,
  sovereign: 0x67e8f9,
  divine: 0xfacc15,
  eternal: 0xe879f9,
};

/** Arc colour for a weapon rarity, defaulting to steel blue when the tier is unknown. */
export function weaponFxColor(rarity: Rarity | string | null | undefined): number {
  return RARITY_FX_COLOR[rarity as Rarity] ?? 0x93c5fd;
}

/** The coloured arcs and dust of the street stance are switched off for now; the blows speak for themselves. */
export const SWING_FX: boolean = false;

export interface SwingFxOptions {
  /** Middle of the attacker's body. */
  x: number;
  y: number;
  /** In-game facing: 0 down, 1 left, 2 right, 3 up. */
  dir: number;
  kind: SwingFxKind;
  /** `0xRRGGBB` arc colour (see {@link weaponFxColor}). */
  color: number;
  /** Heavy finisher/skill: the blow also lands with a burst of dust. */
  heavy?: boolean;
}

/** The sheets are drawn facing right. */
const TURN: Record<number, number> = { 0: Math.PI / 2, 1: 0, 2: 0, 3: -Math.PI / 2 };
/** How far in front of the attacker a blow lands, per facing. */
const REACH: Record<number, [number, number]> = { 0: [0, 26], 1: [-30, 4], 2: [30, 4], 3: [0, -26] };

/** Plays the baked effect that goes with one combo hit; it removes itself when it ends. */
export function emitSwingFx(scene: Phaser.Scene, o: SwingFxOptions): void {
  // Facing away, the blade passes behind the attacker.
  const depth = o.y + (o.dir === 3 ? -4 : 42);
  const flipX = o.dir === 1;
  const [dx, dy] = REACH[o.dir] ?? [0, 26];
  const land = () => playPixelFx(scene, 'smash', { x: o.x + dx, y: o.y + dy, depth: depth + 1, flipX });
  switch (o.kind) {
    case 'arc':
    case 'crescent': {
      // A crescent is the same cut, thrown upwards.
      const lift = o.kind === 'crescent' ? (flipX ? 0.7 : -0.7) : 0;
      const angle = (TURN[o.dir] ?? Math.PI / 2) + lift;
      playPixelFx(scene, 'slash', { x: o.x, y: o.y, depth, flipX, angle, tint: o.color });
      if (o.heavy) land();
      break;
    }
    case 'spin':
      playPixelFx(scene, 'spin', { x: o.x, y: o.y, depth: o.y + 42, flipX, tint: o.color });
      if (o.heavy) land();
      break;
    case 'burst':
      playPixelFx(scene, 'magic', { x: o.x, y: o.y, depth, tint: o.color });
      break;
    case 'impact':
      land();
      break;
  }
}
