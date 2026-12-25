import { describe, expect, it } from 'vitest';
import { makeSplats, rub } from './splats';

describe('wiping the screen', () => {
  it('takes rubbing: a touch in one corner leaves the lump where it is', () => {
    const [p] = makeSplats(320, 180, 5, 1);
    const edge = { x: p!.x - p!.r, y: p!.y };
    expect(rub([p!], edge, edge, p!.r * 0.4, 1)).toBe(0);
    expect(p!.gone).toBeUndefined();
  });

  it('lets a lump go once most of it is rubbed, and only once', () => {
    const [p] = makeSplats(320, 180, 5, 1);
    let off = 0;
    for (let y = p!.y - p!.r; y < p!.y + p!.r * 2.6; y += 6)
      off += rub([p!], { x: p!.x - p!.r, y }, { x: p!.x + p!.r, y }, 5, 9);
    expect(off).toBe(1);
    expect(p!.gone).toBe(9);
  });

  it('can always be finished with the pointer inside the screen', () => {
    for (let seed = 1; seed < 60; seed++) {
      const [w, h] = seed % 2 ? [320, 180] : [98, 211];
      const splats = makeSplats(w, h, seed * 7919);
      for (let y = 0; y <= h; y += 8) rub(splats, { x: 0, y }, { x: w, y }, 6, 1);
      expect(splats.every((p) => p.grime.length > 0 && p.gone === 1)).toBe(true);
    }
  });
});
