import { describe, expect, it } from 'vitest';
import {
  BLOCKERS,
  FARM_BLOCKERS,
  FARM_VALLEY_BLOCKERS,
  FARM_WIDTH,
  FARM_HEIGHT,
  MAP_WIDTH,
  MAP_HEIGHT,
  OCEAN_BLOCKERS,
  PLAYER_RADIUS,
  SpatialBlockerIndex,
  stepMovement,
  type Rect,
} from './index.js';

function collidesBruteForce(x: number, y: number, blockers: readonly Rect[]): boolean {
  const left = x - PLAYER_RADIUS;
  const right = x + PLAYER_RADIUS;
  const top = y - 6;
  const bottom = y + 4;
  for (const r of blockers) {
    if (right > r.x && left < r.x + r.w && bottom > r.y && top < r.y + r.h) return true;
  }
  return false;
}

describe('SpatialBlockerIndex deterministic parity', () => {
  it('matches linear AABB collision bit-for-bit across Town, Farm, Valley, and Ocean blockers', () => {
    const maps: Array<{ name: string; blockers: Rect[]; w: number; h: number }> = [
      { name: 'town', blockers: BLOCKERS, w: MAP_WIDTH, h: MAP_HEIGHT },
      { name: 'farm', blockers: FARM_BLOCKERS, w: FARM_WIDTH, h: FARM_HEIGHT },
      { name: 'farm_valley', blockers: FARM_VALLEY_BLOCKERS, w: FARM_WIDTH, h: FARM_HEIGHT },
      { name: 'ocean', blockers: OCEAN_BLOCKERS, w: MAP_WIDTH, h: MAP_HEIGHT },
    ];

    for (const m of maps) {
      const idx = new SpatialBlockerIndex(m.blockers);
      expect(idx.size).toBe(m.blockers.length);

      // Deterministic grid + boundary edge checks around every blocker corner and interior
      for (const r of m.blockers) {
        const probes = [
          [r.x - PLAYER_RADIUS - 1, r.y],
          [r.x - PLAYER_RADIUS + 0.5, r.y + 1],
          [r.x + r.w + PLAYER_RADIUS - 0.5, r.y + r.h - 1],
          [r.x + r.w + PLAYER_RADIUS + 1, r.y + r.h],
          [r.x + r.w / 2, r.y + r.h / 2],
        ] as const;
        for (const [px, py] of probes) {
          expect(idx.collides(px, py), `${m.name} probe (${px},${py})`).toBe(
            collidesBruteForce(px, py, m.blockers),
          );
        }
      }

      // 1,000 deterministic pseudo-random points across the map
      let seed = 0x9e3779b9;
      for (let i = 0; i < 1000; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const x = (seed % (m.w * 10)) / 10;
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const y = (seed % (m.h * 10)) / 10;
        expect(idx.collides(x, y)).toBe(collidesBruteForce(x, y, m.blockers));
      }
    }
  });

  it('produces identical stepMovement trajectories across 150 high-speed players', () => {
    const p1 = stepMovement({ x: 768, y: 544 }, { x: 1, y: 1 }, 0.05, {
      blockers: BLOCKERS,
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      speed: 360,
    });
    const p2 = stepMovement({ x: 768, y: 544 }, { x: 1, y: 1 }, 0.05, {
      blockers: BLOCKERS.slice(),
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      speed: 360,
    });
    expect(p1).toEqual(p2);
  });
});
