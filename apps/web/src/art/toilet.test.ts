import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TOILET_DISPLAY,
  TOILET_FLOOR_KEY,
  TOILET_FLUSH_ANIM,
  TOILET_FRAMES,
  TOILET_KEY,
  TOILET_SIGN_KEY,
  ensureRestroomTextures,
  paintToiletFloor,
  paintToiletSign,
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
    expect(calls.filter(([method]) => method === 'fillRect').length).toBeGreaterThan(40);
  });
});

describe('restroom textures', () => {
  it('adds the sign, the floor and one flush that ends on the resting toilet', () => {
    const textures = new Set([TOILET_KEY]);
    const anims = new Map<string, { frames: { frame: number }[] }>();
    const scene = {
      textures: { exists: (k: string) => textures.has(k), addCanvas: (k: string) => textures.add(k) },
      anims: {
        exists: (k: string) => anims.has(k),
        generateFrameNumbers: (key: string, { start, end }: { start: number; end: number }) =>
          Array.from({ length: end - start + 1 }, (_, i) => ({ key, frame: start + i })),
        create: (a: { key: string; frames: { frame: number }[] }) => anims.set(a.key, a),
      },
    } as unknown as Parameters<typeof ensureRestroomTextures>[0];
    ensureRestroomTextures(scene);
    ensureRestroomTextures(scene);
    expect([...textures]).toEqual([TOILET_KEY, TOILET_SIGN_KEY, TOILET_FLOOR_KEY]);
    expect(anims.get(TOILET_FLUSH_ANIM)!.frames.at(-1)!.frame).toBe(0);
  });

  it('ships a sheet with exactly the frames the flush plays', () => {
    // PNG header: width and height are big-endian at bytes 16 and 20.
    const png = readFileSync(fileURLToPath(new URL('../../public/fx/toilet.png', import.meta.url)));
    expect(png.readUInt32BE(16)).toBe(TOILET_DISPLAY.w * TOILET_FRAMES);
    expect(png.readUInt32BE(20)).toBe(TOILET_DISPLAY.h);
  });
});
