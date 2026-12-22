import type { Rarity, SwingFxKind } from '@cozy/game-data';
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

export interface SwingFxOptions {
  x: number;
  y: number;
  /** In-game facing: 0 down, 1 left, 2 right, 3 up. */
  dir: number;
  kind: SwingFxKind;
  /** `0xRRGGBB` arc colour (see {@link weaponFxColor}). */
  color: number;
  /** Heavy finisher/skill: bigger radius, brighter flash. */
  heavy?: boolean;
  /** Explicit radius override, e.g. a two-handed weapon sweeping wider. */
  radius?: number;
}

const DIR_ANGLE: Record<number, number> = {
  0: Math.PI / 2, // facing the camera → swing toward the viewer
  1: Math.PI, // left
  2: 0, // right
  3: -Math.PI / 2, // away from the camera
};

/** Ring-segment (crescent band) helper shared by the arc/crescent/spin flavours. */
function strokeBand(
  g: Phaser.GameObjects.Graphics,
  radius: number,
  thickness: number,
  from: number,
  to: number,
): void {
  g.beginPath();
  g.arc(0, 0, radius, from, to, false);
  g.arc(0, 0, Math.max(1, radius - thickness), to, from, true);
  g.closePath();
  g.fillPath();
}

/**
 * Spawns one self-destructing swing effect: a short (~240ms) tween that redraws a slash arc,
 * crescent, impact shockwave, spell burst or spin ring at (x, y) and then destroys itself. The
 * graphics is added to the scene display list and removed on completion, so repeated combos never
 * accumulate objects.
 */
export function emitSwingFx(scene: Phaser.Scene, o: SwingFxOptions): void {
  const heavy = o.heavy ?? false;
  const maxRadius = o.radius ?? (heavy ? 54 : 40);
  const base = DIR_ANGLE[o.dir] ?? Math.PI / 2;
  const duration = o.kind === 'impact' || o.kind === 'burst' ? (heavy ? 360 : 280) : 240;
  const g = scene.add
    .graphics()
    .setDepth(o.y + 42)
    .setPosition(o.x, o.y);

  const paint = (p: number) => {
    const ease = 1 - (1 - p) * (1 - p);
    const alpha = 1 - p;
    const radius = maxRadius * (0.35 + 0.65 * ease);
    g.clear();
    g.fillStyle(o.color, alpha * 0.9);
    g.lineStyle(Math.max(1, 4 * (1 - p)), 0xffffff, alpha * 0.85);

    switch (o.kind) {
      case 'arc': {
        strokeBand(g, radius, 7, base - 1.15, base + 1.15);
        // Bright leading edge plus a short trailing spine.
        g.fillStyle(0xffffff, alpha);
        g.fillCircle(Math.cos(base + 1.15) * radius, Math.sin(base + 1.15) * radius, 2.4);
        g.fillStyle(o.color, alpha * 0.5);
        strokeBand(g, radius - 8, 3, base - 0.8, base + 0.8);
        break;
      }
      case 'crescent': {
        // Upward crescent: the band sits perpendicular to the facing, curving over the head.
        const up = base - Math.PI / 2;
        strokeBand(g, radius, 9, up - 1.25, up + 1.25);
        g.fillStyle(0xffffff, alpha * 0.9);
        g.fillCircle(Math.cos(up) * (radius - 4), Math.sin(up) * (radius - 4), 2.2);
        break;
      }
      case 'impact': {
        g.lineStyle(3, o.color, alpha);
        g.strokeCircle(0, 0, radius);
        if (heavy) g.strokeCircle(0, 0, radius * 0.62);
        g.fillStyle(0xffffff, alpha * 0.9);
        g.fillCircle(0, 0, heavy ? 7 : 5);
        // Radial shock spikes.
        g.lineStyle(2, 0xffffff, alpha * 0.8);
        for (let i = 0; i < (heavy ? 8 : 6); i++) {
          const a = (Math.PI * 2 * i) / (heavy ? 8 : 6) + base * 0.3;
          g.lineBetween(
            Math.cos(a) * radius * 0.55,
            Math.sin(a) * radius * 0.55,
            Math.cos(a) * radius * 1.25,
            Math.sin(a) * radius * 1.25,
          );
        }
        break;
      }
      case 'burst': {
        g.lineStyle(2, o.color, alpha);
        g.strokeCircle(0, 0, radius);
        g.lineStyle(1.5, 0xffffff, alpha * 0.9);
        g.strokeCircle(0, 0, radius * 0.7);
        g.fillStyle(0xffffff, alpha * 0.85);
        g.fillCircle(0, 0, 4 + 4 * (1 - p));
        // Magic sparks orbiting the burst.
        g.fillStyle(o.color, alpha);
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI * 2 * i) / 6 + p * 3;
          g.fillCircle(Math.cos(a) * radius * 0.85, Math.sin(a) * radius * 0.85, 2);
        }
        break;
      }
      case 'spin': {
        g.lineStyle(4, o.color, alpha);
        g.beginPath();
        g.arc(0, 0, radius, base + p * Math.PI * 2, base + p * Math.PI * 2 + Math.PI * 1.4);
        g.strokePath();
        g.fillStyle(0xffffff, alpha * 0.8);
        g.fillCircle(0, 0, 3);
        g.fillStyle(o.color, alpha * 0.45);
        g.fillCircle(0, 0, radius * 0.4);
        break;
      }
    }
  };

  paint(0);
  scene.tweens.addCounter({
    from: 0,
    to: 1,
    duration,
    ease: 'Quad.easeOut',
    onUpdate: (tween) => paint(tween.getValue() ?? 0),
    onComplete: () => g.destroy(),
  });
}
