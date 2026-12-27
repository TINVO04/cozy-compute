/**
 * What is thrown and comes back, drawn while it is in the air: the same thing as in the hand and in the shop. The shapes and
 * their measures are those of `boomerang` and `windWheel` in `../art/arms.ts`, the colours those of the weapon itself.
 */
import { SWORDS } from '@cozy/game-data';
import type Phaser from 'phaser';

interface Spot {
  x: number;
  y: number;
}
type Outline = readonly (readonly [along: number, side: number])[];

const tone = (hex: string | undefined, or: number) => (hex ? parseInt(hex.slice(1), 16) : or);
const INK = 0x10312f;
const BARK = 0x3b2414;
const CREAM = 0xfff3d6;
/** From the middle to the end of an arm, in metres. */
const LONG = 0.33;

/** Both sides of something long, from its foot to its point and back. */
function outline(steps: number, side: (u: number) => readonly [number, number], long: number): Outline {
  const us = Array.from({ length: steps + 1 }, (_, i) => i / steps);
  return [
    ...us.map((u) => [u * long, side(u)[0]] as const),
    ...us.reverse().map((u) => [u * long, side(u)[1]] as const),
  ];
}
/** A claw: bent the way it turns, and drawn out to a point. Somewhat broader than it is, or at this size it is a thread. */
const claw = (grow: number) =>
  outline(
    9,
    (u) => {
      const w = 0.066 * (1 - u ** 2.4) + grow;
      return [0.12 * u * u - w, 0.12 * u * u + w * 0.7];
    },
    LONG - 0.02 + grow,
  );
const CLAWS = [claw(0.044), claw(0.02), claw(-0.008)] as const;
const plank = (grow: number) =>
  outline(
    10,
    (u) => {
      const w =
        0.044 * (1 - 0.25 * u) * (u > 0.86 ? Math.sqrt(Math.max(0, 1 - ((u - 0.86) / 0.14) ** 2)) : 1) + grow;
      return [-w, w];
    },
    LONG + grow,
  );
const PLANKS = [plank(0.02), plank(0)] as const;
const strip = (from: number, to: number, half: number): Outline => [
  [from, -half],
  [to, -half],
  [to, half],
  [from, half],
];

export interface Flying {
  /** From its middle to the end of an arm, in dots. */
  r: number;
  turn: number;
  alpha?: number;
  /** How round its circle looks: 1 seen from above, less the flatter it lies. */
  high?: number;
}

export function drawThrown(
  g: Phaser.GameObjects.Graphics,
  weapon: string,
  at: Spot,
  { r, turn, alpha = 1, high = 0.78 }: Flying,
): void {
  const { bladeColor, glowColor, sheathColor } = SWORDS[weapon] ?? {};
  const scale = r / LONG;
  const fill = (shape: Outline, a: number, color: number) => {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const points = shape.map(([along, side]) => ({
      x: at.x + (c * along - s * side) * scale,
      y: at.y + (s * along + c * side) * scale * high,
    }));
    g.fillStyle(color, alpha).fillPoints(points as Phaser.Math.Vector2[], true);
  };
  const disc = (radius: number, color: number) =>
    g.fillStyle(color, alpha).fillEllipse(at.x, at.y, radius * 2 * scale, radius * 2 * scale * high);

  if (weapon === 'boomerang_storm') {
    const steel = tone(bladeColor, 0x8fb8c4);
    const edge = tone(glowColor, 0x2dd4bf);
    const dark = tone(sheathColor, 0x134e4a);
    const arms = [0, 1, 2].map((i) => turn + (i * Math.PI * 2) / 3);
    CLAWS.forEach((shape, layer) => arms.forEach((a) => fill(shape, a, [INK, edge, steel][layer]!)));
    // Where the hand takes hold of it.
    fill(strip(0.17, 0.3, 0.036), turn, dark);
    disc(0.088, dark);
    disc(0.05, edge);
    return;
  }
  const wood = tone(bladeColor, 0xc98a4b);
  const paint = tone(glowColor, 0x38bdf8);
  const arms = [turn, turn + Math.PI - 0.98];
  PLANKS.forEach((shape, layer) => {
    for (const a of arms) fill(shape, a, layer ? wood : BARK);
    disc(layer ? 0.047 : 0.067, layer ? wood : BARK);
  });
  for (const a of arms) {
    fill(strip(0.185, 0.21, 0.036), a, paint);
    fill(strip(0.215, 0.23, 0.036), a, CREAM);
    fill(strip(0.235, 0.26, 0.034), a, paint);
  }
}
