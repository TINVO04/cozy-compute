import { describe, expect, it, vi } from 'vitest';
import {
  POOP_PALETTE,
  POOP_PILE_H,
  POOP_PILE_KEY,
  POOP_PILE_W,
  POOP_SKID_H,
  POOP_SKID_KEY,
  POOP_SKID_W,
  SOILED_STAIN_H,
  SOILED_STAIN_KEY,
  SOILED_STAIN_W,
  ensurePoopPileTexture,
  ensurePoopSkidTexture,
  ensureSoiledStainTexture,
  paintPoopPile,
  paintPoopSkid,
  paintSoiledStain,
} from './poop';

/** Records every 2D call so the pixel layout can be asserted without a real canvas. */
function recorder() {
  const ops: { op: string; args: unknown[] }[] = [];
  let fillStyle = '';
  const ctx = new Proxy(
    {},
    {
      get(_t, prop: string) {
        if (prop === 'canvas') return { width: 0, height: 0 };
        if (prop === 'fillStyle') return fillStyle;
        return (...args: unknown[]) => {
          if (prop === 'fillRect') ops.push({ op: 'fillRect', args: [fillStyle, ...args] });
          else ops.push({ op: prop, args });
        };
      },
      set(_t, prop: string, value: unknown) {
        if (prop === 'fillStyle') fillStyle = String(value);
        return true;
      },
    },
  ) as unknown as CanvasRenderingContext2D;
  const fills = () => ops.filter((o) => o.op === 'fillRect');
  return {
    ctx,
    ops,
    get fills() {
      return fills();
    },
  };
}

function colorOf(rec: ReturnType<typeof recorder>, color: string) {
  return rec.fills.filter((o) => o.args[0] === color);
}

describe('poop pixel art (Task 36)', () => {
  it('paints a tall, outlined pile with the documented dimensions', () => {
    expect(POOP_PILE_W).toBe(26);
    expect(POOP_PILE_H).toBeGreaterThan(24);
    const rec = recorder();
    paintPoopPile(rec.ctx);

    // Outline, body, warm highlight and the darker cracks all land on the canvas.
    expect(colorOf(rec, POOP_PALETTE.outline).length).toBeGreaterThan(0);
    expect(colorOf(rec, POOP_PALETTE.body).length).toBeGreaterThan(0);
    expect(colorOf(rec, POOP_PALETTE.light).length).toBeGreaterThan(0);
    expect(colorOf(rec, POOP_PALETTE.dark).length).toBeGreaterThan(0);
    // Green stink wisps.
    expect(colorOf(rec, POOP_PALETTE.green).length).toBeGreaterThan(0);
    expect(colorOf(rec, POOP_PALETTE.greenDark).length).toBeGreaterThan(0);
    // Everything painted stays inside the declared sprite box.
    for (const fill of rec.fills) {
      const [color, x, y, w, h] = fill.args as [string, number, number, number, number];
      expect(color).toMatch(/^#|^rgba/);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + w).toBeLessThanOrEqual(POOP_PILE_W);
      expect(y + h).toBeLessThanOrEqual(POOP_PILE_H);
    }
    // A ground shadow ellipse is drawn first.
    expect(rec.ops.some((o) => o.op === 'ellipse')).toBe(true);
  });

  it('paints a wide brown skid smear with drag streaks and droplets', () => {
    expect(POOP_SKID_W).toBeGreaterThan(POOP_SKID_H);
    const rec = recorder();
    paintPoopSkid(rec.ctx);
    expect(colorOf(rec, POOP_PALETTE.body).length).toBeGreaterThan(2);
    expect(colorOf(rec, POOP_PALETTE.outline).length).toBeGreaterThan(0);
    for (const fill of rec.fills) {
      const [, x, y, w, h] = fill.args as [string, number, number, number, number];
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + w).toBeLessThanOrEqual(POOP_SKID_W);
      expect(y + h).toBeLessThanOrEqual(POOP_SKID_H);
    }
  });

  it('paints the soiled-pants stain with drips running down the leg', () => {
    const rec = recorder();
    paintSoiledStain(rec.ctx);
    expect(colorOf(rec, POOP_PALETTE.body).length).toBeGreaterThan(0);
    expect(colorOf(rec, POOP_PALETTE.outline).length).toBeGreaterThan(0);
    for (const fill of rec.fills) {
      const [, x, y, w, h] = fill.args as [string, number, number, number, number];
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + w).toBeLessThanOrEqual(SOILED_STAIN_W);
      expect(y + h).toBeLessThanOrEqual(SOILED_STAIN_H);
    }
  });
});

function fakeScene() {
  const keys = new Set<string>();
  const added: string[] = [];
  return {
    added,
    scene: {
      textures: {
        exists: (key: string) => keys.has(key),
        addCanvas: (key: string) => {
          added.push(key);
          keys.add(key);
          return {};
        },
      },
    },
  };
}

describe('poop texture registration (Task 36)', () => {
  it('registers each texture once and reuses the key afterwards', () => {
    vi.stubGlobal('document', {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => recorder().ctx,
      }),
    });
    const { scene, added } = fakeScene();

    expect(ensurePoopPileTexture(scene as never)).toBe(POOP_PILE_KEY);
    expect(ensurePoopSkidTexture(scene as never)).toBe(POOP_SKID_KEY);
    expect(ensureSoiledStainTexture(scene as never)).toBe(SOILED_STAIN_KEY);
    expect(added).toHaveLength(3);
    // Second calls are no-ops (idempotent), so a scene switch never rebuilds the art.
    expect(ensurePoopPileTexture(scene as never)).toBe(POOP_PILE_KEY);
    expect(ensurePoopSkidTexture(scene as never)).toBe(POOP_SKID_KEY);
    expect(ensureSoiledStainTexture(scene as never)).toBe(SOILED_STAIN_KEY);
    expect(added).toHaveLength(3);

    vi.unstubAllGlobals();
  });
});
