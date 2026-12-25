import { describe, expect, it } from 'vitest';
import { projectBodyPoint, ringPoint } from './body-space';

const FRONT = 0;
const LEFT = 1;
const RIGHT = 2;
const BACK = 3;

describe('projectBodyPoint', () => {
  it('swaps the right shoulder to the other side of the screen when the character turns around', () => {
    const shoulder = { side: 19, front: 0, y: -16 };
    expect(projectBodyPoint(shoulder, FRONT).x).toBe(-19);
    expect(projectBodyPoint(shoulder, BACK).x).toBe(19);
  });

  it('hides the right shoulder behind the body facing left and shows it facing right', () => {
    const shoulder = { side: 19, front: 0, y: 0 };
    expect(projectBodyPoint(shoulder, LEFT).depth).toBeLessThan(0);
    expect(projectBodyPoint(shoulder, RIGHT).depth).toBeGreaterThan(0);
  });

  it('keeps something behind the back trailing in both profiles', () => {
    const behind = { side: 0, front: -13, y: 0 };
    // Facing left the back is on the right of the screen, and the other way round.
    expect(projectBodyPoint(behind, LEFT).x).toBe(13);
    expect(projectBodyPoint(behind, RIGHT).x).toBe(-13);
    expect(projectBodyPoint(behind, FRONT).depth).toBeLessThan(0);
    expect(projectBodyPoint(behind, BACK).depth).toBeGreaterThan(0);
  });

  it('is a rigid turn: distance from the body axis never changes, height never moves', () => {
    for (let i = 0; i < 12; i++) {
      const p = ringPoint(21, (i / 12) * Math.PI * 2, -5);
      for (const dir of [FRONT, LEFT, RIGHT, BACK]) {
        const q = projectBodyPoint(p, dir);
        expect(Math.hypot(q.x, q.depth)).toBeCloseTo(21, 6);
        expect(q.y).toBe(-5);
      }
    }
  });
});
