import { describe, expect, it } from 'vitest';
import { dimensions, refine, type Details } from './portrait';
const plain: Details = {
  face: false,
  hair: false,
  skin: false,
  cloth: false,
  hands: false,
  body: false,
  denoise: false,
  sharp: false,
};
describe('portrait exports', () => {
  it('keeps aspect ratio and the full frame at each resolution', () => {
    expect(dimensions(840, 1120, 'standard')).toEqual([840, 1120]);
    expect(dimensions(840, 1120, '2K')).toEqual([1536, 2048]);
    expect(dimensions(840, 1120, '4K')).toEqual([3072, 4096]);
    expect(dimensions(840, 1120, '8K')).toEqual([6144, 8192]);
    expect(dimensions(680, 780, '4K')).toEqual([3571, 4096]);
  });
  it('isolates the chosen layer and protects the silhouette', () => {
    const source = new Uint8ClampedArray(Array.from({ length: 25 }, () => [120, 112, 104, 255]).flat());
    source[48] = 144;
    for (const part of ['face', 'hair', 'skin', 'cloth', 'hands'] as const) {
      const copy = source.slice();
      refine(copy, 5, { ...plain, [part]: true }, (x, y) => (x === 2 && y === 2 ? part : 'body'));
      expect(copy[48]).toBeGreaterThan(144);
      copy[48] = 144;
      expect(copy).toEqual(source);
    }
    source[47] = 0;
    const edge = source.slice();
    refine(edge, 5, { ...plain, sharp: true, denoise: true }, () => 'body');
    expect(edge[48]).toBe(144);
    expect(edge[47]).toBe(0);
  });
  it('reduces small deviations without tinting flat areas', () => {
    const source = new Uint8ClampedArray(Array.from({ length: 25 }, () => [120, 112, 104, 255]).flat());
    source[48] = 125;
    refine(source, 5, { ...plain, denoise: true }, () => 'skin');
    expect(source[48]).toBeLessThan(125);
    expect(source[49]).toBe(112);
  });
});
