import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: {} }));

import { sampanOarPose, SAMPAN_OARLOCK_X } from './boat-rowing';

/** The oar's +x end is the blade; the handle trails behind it. */
const blade = (rotation: number) => ({ x: Math.cos(rotation), y: Math.sin(rotation) });

describe('sampan oars', () => {
  it('reach out over the water on each side, handles inboard', () => {
    const { port, starboard } = sampanOarPose({ side: false, isLeft: false, lapY: 24, angle: 0.25 });
    expect([port.x, starboard.x]).toEqual([-SAMPAN_OARLOCK_X, SAMPAN_OARLOCK_X]);
    expect(blade(port.rotation).x).toBeLessThan(-0.9);
    expect(blade(starboard.rotation).x).toBeGreaterThan(0.9);
  });

  it('trail aft from the side and mirror with the facing', () => {
    for (const isLeft of [true, false]) {
      const pose = sampanOarPose({ side: true, isLeft, lapY: 24, angle: 0.25 });
      const bow = isLeft ? -1 : 1;
      for (const oar of [pose.port, pose.starboard]) {
        expect(Math.sign(blade(oar.rotation).x)).toBe(-bow);
        // The blade bites down into the water, never up into the boat.
        expect(blade(oar.rotation).y).toBeGreaterThan(0);
      }
    }
  });

  it('rock about a fixed oarlock during the stroke', () => {
    const at = (angle: number) => sampanOarPose({ side: false, isLeft: false, lapY: 24, angle }).starboard;
    expect(Math.abs(at(0.45).rotation - at(0.25).rotation)).toBeGreaterThan(0.1);
    expect([at(0.45).x, at(0.45).y]).toEqual([at(0.25).x, at(0.25).y]);
  });
});
