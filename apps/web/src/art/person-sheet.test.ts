import { describe, expect, it } from 'vitest';
import { shrink, toPixelArt } from './person-sheet';

const blank = (width: number, height: number) =>
  ({ width, height, data: new Uint8ClampedArray(width * height * 4), colorSpace: 'srgb' }) as ImageData;
const dot = (page: ImageData, x: number, y: number) => [
  ...page.data.slice((y * page.width + x) * 4, (y * page.width + x) * 4 + 4),
];

describe('person sheets', () => {
  it('turns a drawing the right way up and takes the opacity back out of its colours', () => {
    // 4 × 4 dots, bottom row first: the top left quarter is half-covered red.
    const big = new Uint8Array(4 * 4 * 4);
    for (const at of [12, 13]) big.set([200, 0, 0, 255], at * 4);
    const page = blank(3, 2);
    shrink(big, { x: 0, y: 0, width: 4 }, page, { x: 1, y: 0 }, 2, 2, 2);
    expect(dot(page, 1, 0)).toEqual([200, 0, 0, 128]);
    for (const [x, y] of [
      [0, 0],
      [2, 0],
      [1, 1],
      [2, 1],
    ] as const)
      expect(dot(page, x, y)[3]).toBe(0);
  });

  it('draws a dark line round a figure without touching the next picture', () => {
    const page = blank(6, 3);
    // The rightmost column of the first 3 × 3 picture.
    page.data.set([120, 120, 120, 255], (1 * 6 + 2) * 4);
    page.data.set([255, 255, 255, 60], 0);
    toPixelArt(page, 3, 3);
    expect(dot(page, 2, 1)[3]).toBe(255);
    for (const [x, y] of [
      [1, 1],
      [2, 0],
      [2, 2],
    ] as const)
      expect(dot(page, x, y)).toEqual([42, 30, 48, 255]);
    expect(dot(page, 3, 1)[3]).toBe(0);
    expect(dot(page, 0, 0)[3]).toBe(0);
  });
});
