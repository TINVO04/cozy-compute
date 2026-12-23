import type Phaser from 'phaser';
import { ensurePoopPileTexture } from '../art/poop';

export interface Lump {
  /** Where it comes down, from the middle of the bang. */
  x: number;
  y: number;
  pile: boolean;
  /** How high it flies, and for how long. */
  high: number;
  ms: number;
  turn: number;
}

/** What flies where, the same for everybody who is given the same seed. */
export function blastPattern(seed: number, count = 18): Lump[] {
  let s = seed >>> 0 || 1;
  const roll = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2 + roll() * 0.6;
    const far = 34 + 132 * Math.sqrt(roll());
    return {
      x: Math.cos(a) * far,
      y: Math.sin(a) * far * 0.62,
      pile: i % 5 < 2,
      high: 46 + roll() * 78,
      ms: 520 + far * 2.4,
      turn: (roll() - 0.5) * 14,
    };
  });
}

/** The bang itself: a ring, a brown cloud, and lumps that fly off and report where they land. */
export function playBlast(
  scene: Phaser.Scene,
  x: number,
  y: number,
  seed: number,
  calm: boolean,
  land: (x: number, y: number, pile: boolean) => void,
): void {
  const lumps = blastPattern(seed);
  if (calm) {
    for (const l of lumps) land(x + l.x, y + l.y, l.pile);
    return;
  }
  const ring = scene.add.graphics().setDepth(y - 2);
  const cloud = scene.add.graphics().setDepth(y + 60);
  scene.tweens.addCounter({
    from: 0,
    to: 1,
    duration: 620,
    ease: 'Quad.easeOut',
    onUpdate: (tween) => {
      const t = tween.getValue() ?? 0;
      ring.clear();
      for (const [late, tone, width] of [
        [0, 0xfff1b8, 7],
        [0.12, 0x9d6533, 10],
        [0.24, 0x5a3419, 6],
      ] as const) {
        const u = Math.max(0, t - late);
        if (!u) continue;
        ring.lineStyle(width * (1 - t), tone, 1 - t);
        ring.strokeEllipse(x, y, 330 * u, 190 * u);
      }
      cloud.clear();
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2 + (seed % 7);
        const r = 54 * t ** 0.6;
        const size = (17 - (i % 4) * 3) * (1 - t);
        cloud.fillStyle(i % 3 ? 0x7c4a22 : 0x9d6533, 0.95 * (1 - t * 0.5));
        cloud.fillCircle(x + Math.cos(a) * r, y - 26 - 34 * t + Math.sin(a) * r * 0.7, size);
      }
      cloud.fillStyle(0xfff1b8, Math.max(0, 1 - t * 3));
      cloud.fillCircle(x, y - 28, 30 + 40 * t);
    },
    onComplete: () => {
      ring.destroy();
      cloud.destroy();
    },
  });
  const key = ensurePoopPileTexture(scene);
  for (const l of lumps) {
    const lump = scene.add
      .image(x, y - 24, key)
      .setScale(l.pile ? 0.9 : 0.45)
      .setDepth(y + 61);
    scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: l.ms,
      onUpdate: (tween) => {
        const t = tween.getValue() ?? 0;
        lump.setPosition(x + l.x * t, y - 24 * (1 - t) + l.y * t - Math.sin(t * Math.PI) * l.high);
        lump.setRotation(l.turn * t * (1 - t));
      },
      onComplete: () => {
        lump.destroy();
        land(x + l.x, y + l.y, l.pile);
      },
    });
  }
}
