import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { flyShot, type Shot } from './shots';

/** Lets a shot fly and lists, moment by moment, the longest line drawn: the arrow itself. */
const flight = (shot: Partial<Shot>) => {
  const lines: [number, number, number, number][] = [];
  const g: Record<string, unknown> = { active: true };
  for (const call of ['clear', 'setDepth', 'lineStyle', 'fillStyle', 'fillTriangle', 'fillCircle', 'destroy'])
    g[call] = vi.fn(() => g);
  g.lineBetween = (...line: [number, number, number, number]) => (lines.push(line), g);
  const seen: [number, number, number, number][] = [];
  const long = ([a, b, c, d]: [number, number, number, number]) => Math.hypot(c - a, d - b);
  const scene = {
    add: { graphics: () => g },
    time: { now: 0 },
    tweens: {
      addCounter: ({ from, to, onUpdate }: { from: number; to: number; onUpdate: (t: unknown) => void }) => {
        for (let i = 0; i <= 10; i++) {
          lines.length = 0;
          onUpdate({ getValue: () => from + ((to - from) * i) / 10 });
          seen.push(lines.reduce((a, b) => (long(b) > long(a) ? b : a)));
        }
      },
    },
  } as unknown as Phaser.Scene;
  flyShot(scene, {
    weapon: 'bow_hunter',
    x: 100,
    y: 200,
    angle: 0,
    speed: 700,
    far: 300,
    heavy: false,
    ...shot,
  });
  return seen;
};

describe('an arrow in the air', () => {
  it('flies level from the height of the string', () => {
    for (const line of flight({ height: 48 })) {
      expect(line[1]).toBeCloseTo(152);
      expect(line[3]).toBeCloseTo(152);
    }
  });

  it('points exactly where it flies, whichever way that is', () => {
    for (const angle of [0.35, Math.PI / 2, 2.8, -1.2]) {
      const seen = flight({ angle, charge: 1 });
      const [first, last] = [seen[0]!, seen.at(-1)!];
      const way = Math.atan2(last[1] - first[1], last[0] - first[0]);
      expect(Math.cos(way - angle)).toBeCloseTo(1);
      for (const [x0, y0, x1, y1] of seen)
        expect(Math.cos(Math.atan2(y0 - y1, x0 - x1) - angle)).toBeCloseTo(1);
    }
  });
});
