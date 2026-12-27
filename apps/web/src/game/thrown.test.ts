import { SWORDS, weaponFamily } from '@cozy/game-data';
import type Phaser from 'phaser';
import { describe, expect, it } from 'vitest';
import { drawThrown } from './thrown';

/** The colours something is painted in, and the shapes in each. */
const painted = (weapon: string) => {
  const shapes: { color: number; points: { x: number; y: number }[] }[] = [];
  let color = 0;
  const g = {
    fillStyle: (c: number) => ((color = c), g),
    fillPoints: (points: { x: number; y: number }[]) => (shapes.push({ color, points }), g),
    fillEllipse: () => g,
  };
  drawThrown(g as unknown as Phaser.GameObjects.Graphics, weapon, { x: 0, y: 0 }, { r: 16, turn: 0 });
  return shapes;
};
const hex = (c?: string) => parseInt(c!.slice(1), 16);

describe('something thrown that comes back', () => {
  it('flies in the colours it has in the hand', () => {
    const all = Object.values(SWORDS).filter((s) => weaponFamily(s.id) === 'boomerang');
    expect(all.length).toBeGreaterThan(1);
    for (const s of all) {
      const colors = painted(s.id).map((p) => p.color);
      expect(colors).toContain(hex(s.bladeColor));
      expect(colors).toContain(hex(s.glowColor));
    }
  });

  it('has as many arms as the thing itself: three for the wheel, two for the bent wood', () => {
    for (const [id, arms] of [
      ['boomerang_storm', 3],
      ['boomerang_wind', 2],
    ] as const)
      expect(painted(id).filter((p) => p.color === hex(SWORDS[id]!.bladeColor))).toHaveLength(arms);
  });

  it('reaches as far as it is told', () => {
    for (const id of ['boomerang_storm', 'boomerang_wind']) {
      const far = Math.max(...painted(id).flatMap((s) => s.points.map((p) => Math.abs(p.x))));
      expect(far).toBeGreaterThan(14);
      expect(far).toBeLessThan(20);
    }
  });
});
