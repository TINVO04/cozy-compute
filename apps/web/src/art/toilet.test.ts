import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TOILET_DISPLAY,
  DOORS,
  DOORS_KEY,
  HOUSE,
  HOUSE_BACK_KEY,
  HOUSE_FRONT_KEY,
  TOILET_FRAMES,
  TOILET_KEY,
  YARD_KEY,
  ensureRestroomTextures,
  stallX,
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
  it('adds the house with its doors, and one flush that ends on the resting toilet', () => {
    const doors: number[] = [];
    const textures = new Set<string>([TOILET_KEY]);
    const created: { key: string; frames: { frame: number }[] }[] = [];
    const scene = {
      textures: {
        exists: (key: string) => textures.has(key),
        addCanvas: (key: string) => {
          textures.add(key);
          return { add: (name: number) => doors.push(name) };
        },
      },
      anims: {
        exists: () => created.length > 0,
        create: (config: (typeof created)[number]) => created.push(config),
        generateFrameNumbers: (_key: string, { start, end }: { start: number; end: number }) =>
          Array.from({ length: end - start + 1 }, (_, i) => ({ frame: start + i })),
      },
    };
    ensureRestroomTextures(scene as never);
    ensureRestroomTextures(scene as never);
    expect([...textures]).toEqual([TOILET_KEY, HOUSE_BACK_KEY, HOUSE_FRONT_KEY, YARD_KEY, DOORS_KEY]);
    expect(doors).toEqual([0, 1, 2, 3]);
    expect(created).toHaveLength(1);
    expect(created[0]!.frames.at(-1)!.frame).toBe(0);
  });

  it('leaves the stalls open between the walls', () => {
    expect(stallX(1) - stallX(0)).toBe(HOUSE.stall + HOUSE.wall);
    expect(stallX(1) + HOUSE.stall / 2 + HOUSE.wall).toBe(HOUSE.w);
    expect(DOORS.w).toBeLessThanOrEqual(HOUSE.stall);
  });

  it('ships a sheet with exactly the frames the flush plays', () => {
    // PNG header: width and height are big-endian at bytes 16 and 20.
    const png = readFileSync(fileURLToPath(new URL('../../public/fx/toilet.png', import.meta.url)));
    expect(png.readUInt32BE(16)).toBe(TOILET_DISPLAY.w * TOILET_FRAMES);
    expect(png.readUInt32BE(20)).toBe(TOILET_DISPLAY.h);
  });
});
