import { describe, expect, it, vi } from 'vitest';
import { dotsFor, leaveSheet, showSheet } from './person-sheet';
import { momentsPerTray, pick } from './sheet-press';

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

  it('keeps all four views on a single large weapon tray in the right order', () => {
    const w = 996,
      h = 2;
    expect(momentsPerTray(w, h)).toBe(1);
    const back = new Uint32Array(4 * w * h);
    for (let dir = 0; dir < 4; dir++) back[(dir < 2 ? 3 : 1) * 2 * w + (dir % 2) * w + 23] = dir + 1;
    for (let dir = 0; dir < 4; dir++)
      expect(pick(back, 0, dir, w, h)).toEqual({ x: 23, y: 0, w: 1, h: 1, dots: new Uint32Array([dir + 1]) });
  });
  it('reserves extra resolution for displayed stances rather than blows', () => {
    expect(dotsFor('gdua', 4, 'auto', true)).toBe(4);
    expect(dotsFor('gdua_run', 10, 'auto', true)).toBe(6);
    expect(dotsFor('gdua_run', 10, 'performance', true)).toBe(2);
    expect(dotsFor('dua1', 10, 'high', true)).toBe(2);
  });

  it('draws a figure as fine as whole dots of the screen allow', () => {
    // Three screen dots per world pixel: two dots would come out uneven.
    expect(dotsFor('idle', 3)).toBe(3);
    expect(dotsFor('idle', 6)).toBe(3);
    for (const zoom of [0.5, 1, 1.5, 2, 4, NaN]) expect(dotsFor('idle', zoom)).toBe(2);
    // Blows stay small.
    expect(dotsFor('fla1', 3)).toBe(2);
  });

  it('keeps extra detail for close-ups without enlarging combat or fishing sheets', () => {
    for (const clip of ['idle', 'walk', 'run', 'sit'] as const) {
      expect(dotsFor(clip, 10, 'auto')).toBe(6);
      expect(dotsFor(clip, 4, 'auto')).toBe(4);
      expect(dotsFor(clip, 2, 'auto')).toBe(2);
      expect(dotsFor(clip, 2, 'high')).toBe(4);
      expect(dotsFor(clip, 10, 'performance')).toBe(2);
    }
    for (const clip of ['fla1', 'fish_cast', 'row', 'gtre_run'] as const)
      expect(dotsFor(clip, 10, 'high')).toEqual(dotsFor(clip, 10));
  });
});

describe('the pictures of somebody in the game', () => {
  it('are kept while anybody may still draw them, counted from the last goodbye', () => {
    vi.useFakeTimers();
    try {
      const textures = { exists: () => true, remove: vi.fn() };
      const scene = { textures, anims: { remove: vi.fn() } } as never;
      const sheet = { key: 'nguoi:chay' } as never;
      showSheet(scene, sheet);
      leaveSheet(scene, 'nguoi:chay');
      vi.advanceTimersByTime(14_900);
      // Taken up once more for a moment: a picture left behind by a dash is still being drawn.
      showSheet(scene, sheet);
      leaveSheet(scene, 'nguoi:chay');
      vi.advanceTimersByTime(1000);
      expect(textures.remove).not.toHaveBeenCalled();
      vi.advanceTimersByTime(14_000);
      expect(textures.remove).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
