import { describe, expect, it } from 'vitest';
import { blastPattern } from './poop-blast';

describe('what a bang throws about', () => {
  it('is the same for everybody who is given the same seed', () => {
    expect(blastPattern(123)).toEqual(blastPattern(123));
    expect(blastPattern(123)).not.toEqual(blastPattern(124));
  });
  it('goes to every side and stays within reach', () => {
    const lumps = blastPattern(9);
    for (const [x, y] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      expect(lumps.some((l) => l.x * x! + l.y * y! > 15)).toBe(true);
    for (const l of lumps) expect(Math.hypot(l.x, l.y)).toBeLessThan(170);
    expect(lumps.some((l) => l.pile) && lumps.some((l) => !l.pile)).toBe(true);
  });
});
