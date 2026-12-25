import { DEFAULT_APPEARANCE, TOP_COLORS, type Appearance } from '@cozy/game-data';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chibiAvatarFull, chibiAvatarPortrait, drawChibiAvatar, drawChibiFaceAccessory } from './chibi';

describe('Chibi Preview - Held Fish & Rod Slung Rules', () => {
  let mockCtx: CanvasRenderingContext2D;
  let mockCanvas: {
    width: number;
    height: number;
    getContext: () => CanvasRenderingContext2D;
    toDataURL: () => string;
  };

  beforeEach(() => {
    mockCtx = new Proxy({} as unknown as CanvasRenderingContext2D, {
      get: (_target, prop) => {
        if (prop === 'createRadialGradient' || prop === 'createLinearGradient') {
          return vi.fn(() => ({ addColorStop: vi.fn() }));
        }
        return vi.fn();
      },
      set: () => true,
    });
    mockCanvas = {
      width: 160,
      height: 160,
      getContext: vi.fn(() => mockCtx),
      toDataURL: vi.fn(() => `data:image/png;base64,mock_${Math.random()}`),
    };
    vi.stubGlobal(
      'Path2D',
      class Path2D {
        constructor(_d?: string) {}
      },
    );
    vi.stubGlobal('document', {
      createElement: vi.fn((tag: string) => (tag === 'canvas' ? { ...mockCanvas } : {})),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders without error for giant (>120cm), small (<40cm), and medium (40..120cm) held fish', () => {
    const giant: Appearance = {
      ...DEFAULT_APPEARANCE,
      rod: 'rod_carbon',
      heldFish: { speciesId: 'blue_fin_tuna', sizeCm: 180 },
    };
    const small: Appearance = {
      ...DEFAULT_APPEARANCE,
      rod: 'rod_bamboo',
      heldFish: { speciesId: 'minnow', sizeCm: 15 },
    };
    const medium: Appearance = {
      ...DEFAULT_APPEARANCE,
      rod: 'rod_carbon',
      heldFish: { speciesId: 'bass', sizeCm: 65 },
    };

    expect(() => drawChibiAvatar(mockCtx, giant)).not.toThrow();
    expect(() => drawChibiAvatar(mockCtx, small)).not.toThrow();
    expect(() => drawChibiAvatar(mockCtx, medium)).not.toThrow();
  });

  it('renders all directions (front, left, right, back) when holding fish and equipped rod', () => {
    const app: Appearance = {
      ...DEFAULT_APPEARANCE,
      rod: 'rod_carbon',
      heldFish: { speciesId: 'salmon', sizeCm: 70 },
    };

    for (const dir of [0, 1, 2, 3] as const) {
      expect(() => drawChibiAvatar(mockCtx, app, { dir })).not.toThrow();
    }
  });

  it('generates distinct cache keys for chibiAvatarPortrait on isFishing and heldFish changes', () => {
    const base: Appearance = {
      ...DEFAULT_APPEARANCE,
      rod: 'rod_carbon',
    };
    const fishing: Appearance = {
      ...base,
      isFishing: true,
    };
    const held: Appearance = {
      ...base,
      heldFish: { speciesId: 'bass', sizeCm: 50 },
    };

    const made = vi.spyOn(document, 'createElement');
    const urlBase = chibiAvatarPortrait(base);
    const urlFishing = chibiAvatarPortrait(fishing);
    const urlHeld = chibiAvatarPortrait(held);

    expect(urlBase).toBeDefined();
    expect(urlFishing).toBeDefined();
    expect(urlHeld).toBeDefined();
    // Three looks, three pictures; asking for them again draws nothing.
    expect(made).toHaveBeenCalledTimes(3);
    for (const a of [base, fishing, held]) chibiAvatarPortrait(a);
    expect(made).toHaveBeenCalledTimes(3);
    made.mockRestore();
  });

  it('renders hands after fish drawImage so hands are layered on top of the fish', () => {
    const callOrder: string[] = [];
    const trackingCtx = new Proxy({} as unknown as CanvasRenderingContext2D, {
      get: (_target, prop: string) => {
        if (prop === 'drawImage') {
          return vi.fn(() => callOrder.push('drawImage'));
        }
        if (prop === 'arc') {
          return vi.fn((_x, _y, _r) => {
            callOrder.push('arc');
          });
        }
        if (prop === 'createRadialGradient' || prop === 'createLinearGradient') {
          return vi.fn(() => ({ addColorStop: vi.fn() }));
        }
        return vi.fn();
      },
      set: () => true,
    });

    const medium: Appearance = {
      ...DEFAULT_APPEARANCE,
      heldFish: { speciesId: 'bass', sizeCm: 65 },
    };

    drawChibiAvatar(trackingCtx, medium);

    const firstDrawImage = callOrder.indexOf('drawImage');
    expect(firstDrawImage).toBeGreaterThan(-1);

    // There must be arc calls AFTER drawImage (the hands gripping the fish)
    const arcCallsAfterFish = callOrder.slice(firstDrawImage + 1).filter((c) => c === 'arc');
    expect(arcCallsAfterFish.length).toBeGreaterThanOrEqual(2);
  });

  it('renders slung rod behind torso when heldFish is present', () => {
    const lineSegments: [number, number, number, number][] = [];
    /** In the order they are drawn: the rod's shaft, and every colour that is laid on. */
    const order: string[] = [];
    let currentX = 0;
    let currentY = 0;

    const trackingCtx = new Proxy({} as unknown as CanvasRenderingContext2D, {
      get: (_target, prop: string) => {
        if (prop === 'moveTo') {
          return vi.fn((x: number, y: number) => {
            currentX = x;
            currentY = y;
          });
        }
        if (prop === 'lineTo') {
          return vi.fn((x: number, y: number) => {
            lineSegments.push([currentX, currentY, x, y]);
            if (currentX === 8 && x === 24 && y === -70) order.push('rod');
          });
        }
        if (prop === 'createRadialGradient' || prop === 'createLinearGradient') {
          return vi.fn(() => ({ addColorStop: vi.fn() }));
        }
        return vi.fn();
      },
      set: (_target, prop, value) => {
        if (prop === 'fillStyle') order.push(String(value));
        return true;
      },
    });

    const withRodAndFish: Appearance = {
      ...DEFAULT_APPEARANCE,
      rod: 'rod_carbon',
      heldFish: { speciesId: 'bass', sizeCm: 65 },
    };

    drawChibiAvatar(trackingCtx, withRodAndFish, { dir: 0 });

    // When slung on back in front view (dir 0), startX=8, endX=24, endY=headY-26=-70
    const slungRodShaft = lineSegments.find(([sx, _sy, ex, ey]) => sx === 8 && ex === 24 && ey === -70);
    expect(slungRodShaft).toBeDefined();
    // The shirt goes on over it.
    const shirt = TOP_COLORS[DEFAULT_APPEARANCE.baseTop]!;
    expect(order).toContain(shirt);
    expect(order.lastIndexOf('rod')).toBeLessThan(order.indexOf(shirt));
  });

  it('renders full-body chibiAvatarFull with giant fish without error', () => {
    const giant: Appearance = {
      ...DEFAULT_APPEARANCE,
      rod: 'rod_carbon',
      heldFish: { speciesId: 'blue_fin_tuna', sizeCm: 180 },
    };
    const url = chibiAvatarFull(giant);
    expect(url).toBeDefined();
    expect(typeof url).toBe('string');
  });
});

describe('drawChibiFaceAccessory', () => {
  /** Recording 2D context: returns the names of every method the routine calls. */
  const record = () => {
    const calls: string[] = [];
    const sets: Record<string, unknown[]> = {};
    const ctx = new Proxy({} as unknown as CanvasRenderingContext2D, {
      get: (_target, prop: string) => {
        if (prop === 'createRadialGradient' || prop === 'createLinearGradient')
          return () => ({ addColorStop: () => {} });
        return () => {
          calls.push(prop);
        };
      },
      set: (_target, prop: string, value: unknown) => {
        (sets[prop] ??= []).push(value);
        return true;
      },
    });
    return { ctx, calls, sets };
  };

  const BESPOKE = [
    'blush_anime',
    'bandage',
    'mask_kawaii',
    'starlight_pin',
    'shades',
    'mustache',
    'eyepatch',
  ];

  it('draws bespoke art for every hand-drawn face item', () => {
    for (const kind of BESPOKE) {
      const { ctx, calls } = record();
      drawChibiFaceAccessory(ctx, `${kind}:#fbbf24`, false, false, 0);
      expect(calls.length, kind).toBeGreaterThan(2);
      expect(
        calls.some((c) => c === 'fill' || c === 'fillRect'),
        kind,
      ).toBe(true);
    }
  });

  it('draws a profile variant for the side view', () => {
    const { ctx: front, calls: frontCalls } = record();
    const { ctx: side, calls: sideCalls } = record();
    drawChibiFaceAccessory(front, 'mask_kawaii:#38bdf8', false, false, 0);
    drawChibiFaceAccessory(side, 'mask_kawaii:#38bdf8', false, true, 0);
    // The profile muzzle is offset and adds the ear strap, so the two passes differ.
    expect(sideCalls.length).toBeGreaterThan(frontCalls.length);
  });

  it('paints two pink heart blushes on the cheeks, with white sparkles', () => {
    // The sparkle passes set `fillStyle` to white; the heart colour must be re-applied per cheek,
    // otherwise the chibi avatar showed one pink and one white heart.
    const { ctx, calls, sets } = record();
    drawChibiFaceAccessory(ctx, 'blush_anime:#f472b6', false, false, 0);
    expect((sets.fillStyle ?? []).filter((c) => c === '#f472b6')).toHaveLength(2);
    // Two lobes per cheek plus the glossy highlight on each upper-left lobe.
    expect(calls.filter((c) => c === 'arc')).toHaveLength(6);
    // Three sparkle pixels around each heart.
    expect(calls.filter((c) => c === 'fillRect')).toHaveLength(6);
  });

  it('draws the hearts ~7.6 px wide, centred on the airbrushed cheek anchor', () => {
    const arcs: [number, number, number][] = [];
    const ctx = new Proxy({} as unknown as CanvasRenderingContext2D, {
      get: (_target, prop: string) => {
        if (prop === 'arc') return (x: number, y: number, r: number) => arcs.push([x, y, r]);
        if (prop === 'createRadialGradient' || prop === 'createLinearGradient')
          return () => ({ addColorStop: () => {} });
        return () => {};
      },
      set: () => true,
    });
    drawChibiFaceAccessory(ctx, 'blush_anime:#f472b6', false, false, 0);
    const lobes = arcs.filter(([, , r]) => r === 1.9);
    expect(lobes.map(([x]) => x)).toEqual([-15.9, -12.1, 12.1, 15.9]);
    // The avatar's own airbrushed blush sits at (±14, headY + 24) → lobes at headY + 22.5.
    expect(lobes.map(([, y]) => y)).toEqual([22.5, 22.5, 22.5, 22.5]);
    // Each heart spans two lobes: 7.6 px, inside the 6-8 px the item art calls for.
    expect(2 * (1.9 + 1.9)).toBeCloseTo(7.6, 5);
  });

  it('draws nothing on the back view or for a missing/unknown face', () => {
    const { ctx, calls } = record();
    drawChibiFaceAccessory(ctx, 'blush_anime:#f472b6', true, false, 0);
    drawChibiFaceAccessory(ctx, null, false, false, 0);
    drawChibiFaceAccessory(ctx, '', false, false, 0);
    drawChibiFaceAccessory(ctx, 'hoodie:#ffffff', false, false, 0);
    expect(calls).toEqual([]);
  });
});
