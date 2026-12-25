import { describe, expect, it } from 'vitest';
import { dotsFor } from './person-sheet';
import { pick } from './sheet-press';

describe('person sheets', () => {
  it('takes every facing of every moment from its own place, the right way up and cut to what was drawn', () => {
    const [w, h] = [4, 3];
    // Three moments across and two down, each of four facings, bottom row first.
    const wide = 3 * 2 * w;
    const back = new Uint32Array(wide * 2 * 2 * h);
    // Moment 4 is the middle of the upper row; facing 0 is the upper left quarter of it. Its top row is row 11.
    back[11 * wide + 8 + 1] = 7;
    back[10 * wide + 8 + 2] = 8;
    // A neighbour's dots must not come along.
    back[11 * wide + 8 + 4] = 9;
    back[8 * wide + 8] = 9;
    expect(pick(back, 4, 0, w, h)).toEqual({ x: 1, y: 0, w: 2, h: 2, dots: new Uint32Array([7, 0, 0, 8]) });
    expect(pick(back, 4, 1, w, h)).toEqual({ x: 0, y: 0, w: 1, h: 1, dots: new Uint32Array([9]) });
    expect(pick(back, 0, 3, w, h)).toBeNull();
    // And with every place filled with a number of its own, each comes back from where it belongs.
    for (let m = 0; m < 6; m++)
      for (let dir = 0; dir < 4; dir++) {
        const left = (m % 3) * 2 * w + (dir % 2) * w;
        const bottom = Math.floor(m / 3) * 2 * h + (dir < 2 ? h : 0);
        for (let y = 0; y < h; y++)
          back.fill(m * 4 + dir + 1, (bottom + y) * wide + left, (bottom + y) * wide + left + w);
      }
    for (let m = 0; m < 6; m++)
      for (let dir = 0; dir < 4; dir++)
        expect(pick(back, m, dir, w, h)?.dots, `${m}/${dir}`).toEqual(
          new Uint32Array(w * h).fill(m * 4 + dir + 1),
        );
  });

  it('draws a figure as fine as whole dots of the screen allow', () => {
    // Three screen dots per world pixel: two dots would come out uneven.
    expect(dotsFor('idle', 3)).toBe(3);
    expect(dotsFor('idle', 6)).toBe(3);
    for (const zoom of [0.5, 1, 1.5, 2, 4, NaN]) expect(dotsFor('idle', zoom)).toBe(2);
    // Blows stay small.
    expect(dotsFor('fla1', 3)).toBe(2);
  });
});
