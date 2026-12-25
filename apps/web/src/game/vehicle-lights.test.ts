import { expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1 } } }));
import { lampsOf } from './vehicle-lights';

it('shows only the lamps that can be seen from that side', () => {
  for (const kind of ['car', 'motorcycle', 'bicycle'] as const) {
    // Coming towards us there is no tail light to see, driving away no headlight.
    expect(lampsOf(kind, 0).tail).toEqual([]);
    expect(lampsOf(kind, 0).head.length).toBeGreaterThan(0);
    expect(lampsOf(kind, 3).head).toEqual([]);
    expect(lampsOf(kind, 3).tail.length).toBeGreaterThan(0);
  }
});

it('keeps every lamp on the vehicle and below the face of whoever drives it', () => {
  for (const kind of ['car', 'motorcycle'] as const)
    for (const dir of [0, 1, 2, 3]) {
      const { head, tail } = lampsOf(kind, dir);
      for (const [x, y] of [...head, ...tail]) {
        expect(Math.abs(x)).toBeLessThanOrEqual(24);
        expect(y).toBeGreaterThan(-26);
        expect(y).toBeLessThan(0);
      }
    }
});
