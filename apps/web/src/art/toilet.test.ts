import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TOILET_ART,
  TOILET_BACK_KEY,
  TOILET_DISPLAY,
  TOILET_FLOOR_KEY,
  TOILET_FRONT_KEY,
  TOILET_SCALE,
  TOILET_SIGN_KEY,
  ensureRestroomTextures,
  ensureToiletTexture,
  paintToiletFloor,
  paintToiletLayer,
  paintToiletSign,
  toiletGrid,
  toiletLayerGrid,
} from './toilet';

/** Records every 2-D call so the painters can be asserted without a real canvas. */
function canvasStub(calls: [string, unknown[]][]) {
  const ctx = new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
          return () => ({ addColorStop: vi.fn() });
        }
        if (prop === 'measureText') return () => ({ width: 0 });
        return (...args: unknown[]) => {
          calls.push([String(prop), args]);
        };
      },
      set: () => true,
    },
  );
  return {
    width: 0,
    height: 0,
    getContext: () => ctx,
    toDataURL: () => '',
  };
}

let calls: [string, unknown[]][] = [];

beforeEach(() => {
  calls = [];
  vi.stubGlobal('document', {
    createElement: () => canvasStub(calls),
    activeElement: null,
    querySelector: () => null,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('porcelain toilet pixel art (Task 35)', () => {
  it('draws a 24×32 porcelain toilet with a cistern, a raised lid and bowl water', () => {
    const grid = toiletGrid();
    expect([grid.w, grid.h]).toEqual([TOILET_ART.w, TOILET_ART.h]);
    const filled = grid.px.filter(Boolean) as string[];
    expect(filled.length).toBeGreaterThan(300);
    // Porcelain body, chrome flush lever, bowl water and the ink silhouette.
    const palette = new Set(filled);
    expect(palette.has('#f4f8fc')).toBe(true);
    expect(palette.has('#ffffff')).toBe(true);
    expect(palette.has('#d3dee8')).toBe(true);
    expect(palette.has('#a8cbdd')).toBe(true);
    expect(palette.has('#c3cbd4')).toBe(true);
    expect(palette.has('#2a2438')).toBe(true);
  });

  it('keeps the cistern and raised lid above the seat and the bowl below it', () => {
    const grid = toiletGrid();
    // The flush lever sits on the tank's right shoulder: a chrome highlight and body on row 6,
    // with the darker chrome cap wrapping the tank's right edge just below it.
    expect([grid.get(14, 6), grid.get(15, 6)]).toContain('#e8edf2');
    expect(grid.get(16, 6)).toBe('#c3cbd4');
    expect(grid.get(18, 7)).toBe('#98a2ad');
    expect(grid.get(18, 12)).not.toBe('#c3cbd4');
    // Bowl water is inked around the opening near the seat line (rows 17–23).
    expect(grid.get(8, 20)).toBe('#a8cbdd');
    expect(grid.get(3, 20)).toBe('#2a2438');
    // The pedestal reaches the ground row, and the floor shadow base row is outlined.
    expect(grid.get(10, 29)).toBe('#f4f8fc');
    expect(grid.px.filter(Boolean).length).toBeLessThan(grid.w * grid.h);
  });

  it('splits the toilet into two non-overlapping layers that recombine losslessly', () => {
    const full = toiletGrid();
    const back = toiletLayerGrid('back');
    const front = toiletLayerGrid('front');
    expect([back.w, back.h]).toEqual([front.w, front.h]);
    for (let y = 0; y < full.h; y++) {
      for (let x = 0; x < full.w; x++) {
        const expected = full.get(x, y);
        if (y < TOILET_ART.split) {
          expect(back.get(x, y)).toBe(expected);
          expect(front.get(x, y)).toBeNull();
        } else {
          expect(back.get(x, y)).toBeNull();
          expect(front.get(x, y)).toBe(expected);
        }
      }
    }
  });

  it('bakes the floor shadow into the front half only', () => {
    paintToiletLayer('back');
    expect(calls.some(([method]) => method === 'ellipse')).toBe(false);
    calls = [];
    paintToiletLayer('front');
    const shadow = calls.find(([method]) => method === 'ellipse');
    expect(shadow).toBeDefined();
    expect(shadow?.[1][0]).toBeCloseTo(12 * TOILET_SCALE);
    expect(shadow?.[1][1]).toBeCloseTo(30.6 * TOILET_SCALE);
    expect(shadow?.[1][2]).toBeCloseTo(10 * TOILET_SCALE);
    expect(shadow?.[1][3]).toBeCloseTo(3 * TOILET_SCALE);
  });

  it('exposes a 48×64 world footprint for the two layers', () => {
    expect(TOILET_DISPLAY).toEqual({ w: 48, h: 64 });
  });

  it('renders a "WC" signboard with lettered glyphs and a pictogram', () => {
    const canvas = paintToiletSign();
    expect(canvas.width).toBe(40);
    expect(canvas.height).toBe(28);
    expect(calls.filter(([method]) => method === 'fillRect').length).toBeGreaterThan(60);
  });

  it('renders a checkerboard porcelain floor tile', () => {
    const canvas = paintToiletFloor();
    expect(canvas.width).toBe(32);
    expect(canvas.height).toBe(32);
    expect(calls.filter(([method]) => method === 'fillRect').length).toBeGreaterThan(200);
  });
});

describe('restroom texture registration (Task 35)', () => {
  const fakeScene = () => {
    const keys = new Set<string>();
    const added: string[] = [];
    return {
      keys,
      added,
      scene: {
        textures: {
          exists: (key: string) => keys.has(key),
          addCanvas: (key: string) => {
            keys.add(key);
            added.push(key);
          },
        },
      } as unknown as Parameters<typeof ensureToiletTexture>[0],
    };
  };

  it('registers the back and front toilets once, and returns the back key', () => {
    const { scene, added } = fakeScene();
    expect(ensureToiletTexture(scene)).toBe(TOILET_BACK_KEY);
    expect(added).toEqual([TOILET_BACK_KEY, TOILET_FRONT_KEY]);
    ensureToiletTexture(scene);
    expect(added).toEqual([TOILET_BACK_KEY, TOILET_FRONT_KEY]);
  });

  it('adds the WC sign and the tiled floor on top of the two toilet halves', () => {
    const { scene, added } = fakeScene();
    ensureRestroomTextures(scene);
    expect(new Set(added)).toEqual(
      new Set([TOILET_BACK_KEY, TOILET_FRONT_KEY, TOILET_SIGN_KEY, TOILET_FLOOR_KEY]),
    );
    expect(added).toHaveLength(4);
  });
});
