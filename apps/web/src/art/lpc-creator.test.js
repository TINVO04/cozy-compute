import { describe, expect, it } from 'vitest';
import {
  colorFor,
  hexToRgb,
  resolvePath,
  sheetUrl,
  supportsAction,
  PACK,
} from '../../public/lpc/creator.mjs';

const item = (over = {}) => ({
  id: 'x',
  group: 'torso',
  material: 'cloth',
  variants: [],
  animations: ['walk', 'idle', 'sit'],
  paths: { male: 'torso/foo/male/' },
  matchBodyColor: false,
  ...over,
});

describe('LPC creator compositor', () => {
  it('parses hex colours and resolves fallback sheet paths', () => {
    expect(hexToRgb('#3e9b7a')).toEqual([62, 155, 122]);
    expect(hexToRgb('e0735b')).toEqual([224, 115, 91]);
    expect(resolvePath(item(), 'male')).toBe('torso/foo/male/');
    expect(resolvePath(item(), 'child')).toBe('torso/foo/male/');
    expect(resolvePath({ paths: {} }, 'male')).toBeNull();
  });

  it('builds pack URLs for single-colour and pre-rendered variant sheets', () => {
    expect(sheetUrl(item(), 'male', 'walk')).toBe(`${PACK}torso/foo/male/walk.png`);
    expect(sheetUrl(item(), 'male', 'walk', 'red')).toBe(`${PACK}torso/foo/male/walk/red.png`);
    expect(sheetUrl({ paths: {} }, 'male', 'walk')).toBeNull();
  });

  it('respects action availability', () => {
    expect(supportsAction(item(), 'walk')).toBe(true);
    expect(supportsAction(item({ animations: ['idle'] }), 'walk')).toBe(false);
    expect(supportsAction(item({ animations: [] }), 'anything')).toBe(true);
  });

  it('chooses pre-rendered variants before runtime tints', () => {
    const state = { skin: '#111111', hair: '#222222', cloth: '#333333' };
    expect(colorFor({ item: item({ variants: ['blue', 'red'] }) }, state)).toEqual({ variant: 'blue' });
    expect(colorFor({ item: item({ variants: ['blue', 'red'] }), variant: 'red' }, state)).toEqual({
      variant: 'red',
    });
    // body/head follow the skin tone
    expect(colorFor({ item: item({ material: 'body' }) }, state)).toEqual({ tint: state.skin });
    expect(colorFor({ item: item({ material: 'body', matchBodyColor: true }) }, state)).toEqual({
      tint: state.skin,
    });
    // hair follows the hair colour, clothes the cloth colour
    expect(colorFor({ item: item({ group: 'hair', material: 'hair' }) }, state)).toEqual({
      tint: state.hair,
    });
    expect(colorFor({ item: item() }, state)).toEqual({ tint: state.cloth });
    // explicit entry tint wins over material defaults
    expect(colorFor({ item: item(), tint: '#abcdef' }, state)).toEqual({ tint: '#abcdef' });
    expect(colorFor({ item: item({ material: null, group: 'headwear' }) }, state)).toEqual({});
  });
});
