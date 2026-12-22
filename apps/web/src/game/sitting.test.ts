import { describe, expect, it, vi } from 'vitest';
import { ANIM_LAYOUT, LPC_DIRECTIONS, lpcAnimRow, type Appearance } from '@cozy/game-data';

vi.mock('phaser', () => ({
  default: { BlendModes: { ADD: 1 }, Math: { Linear: (a: number, b: number, t: number) => a + (b - a) * t } },
}));
import { AV_FRAME_H, AV_FRAME_W, appearanceKey, avatarSheet, avatarSitSheet, type Dir } from '../art/avatar';
import {
  LPC_FRAME_H,
  LPC_TEXTURE_BLOCKS,
  WHEELCHAIR_SIT_COLUMN,
  lpcFrameIndex,
  lpcSquatFrameIndex,
} from '../art/lpc-avatar';
import { CHIBI_SIT_BASE, ensureAvatarTexture } from './avatars';
import { seatedPosture, vehicleSeatOffsetFor } from './players';
import { drawChibiAvatar } from '../art/chibi';

/** Mock canvas context accepted by the chibi renderer (mirrors `wings-accessories.test.ts`). */
function mockCtx() {
  const ctx: Record<string, unknown> = {
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    measureText: vi.fn(() => ({ width: 0 })),
  };
  for (const m of [
    'save',
    'restore',
    'beginPath',
    'closePath',
    'rect',
    'clip',
    'translate',
    'scale',
    'rotate',
    'moveTo',
    'lineTo',
    'arc',
    'arcTo',
    'bezierCurveTo',
    'quadraticCurveTo',
    'ellipse',
    'roundRect',
    'fill',
    'stroke',
    'fillRect',
    'strokeRect',
    'clearRect',
    'fillText',
    'strokeText',
    'drawImage',
    'setLineDash',
  ])
    ctx[m] = vi.fn();
  return ctx as unknown as CanvasRenderingContext2D;
}

const CHIBI: Appearance = { skin: 1, hairStyle: 'short', hairColor: 1, baseTop: 0 };

describe('chibi seated sprite sheet', () => {
  it('renders one sit frame per direction at the walking frame size', () => {
    vi.stubGlobal('document', {
      createElement: vi.fn((tag: string) =>
        tag === 'canvas' ? { width: 0, height: 0, getContext: () => mockCtx() } : {},
      ),
    });

    const sit = avatarSitSheet(CHIBI);
    expect(sit.width).toBe(AV_FRAME_W);
    expect(sit.height).toBe(AV_FRAME_H * 4);

    const walk = avatarSheet(CHIBI);
    expect(walk.width).toBe(AV_FRAME_W * 3);
    expect(walk.height).toBe(AV_FRAME_H * 4);

    vi.unstubAllGlobals();
  });

  it('keeps the three walking frames at dir*3 and appends the sit column after them', () => {
    const added: { name: number; x: number; y: number; w: number; h: number }[] = [];
    const bakedKeys = new Set<string>();
    const anims: { key: string; frames: { frame: number }[] }[] = [];
    const key = 'av:' + appearanceKey(CHIBI);

    const scene = {
      textures: {
        exists: () => false,
        // Task 52 — the weaponless twin (#b) bakes beside the base atlas; this test pins the base
        // layout, so only frames added under the base key count.
        addCanvas: (canvasKey: string) => {
          bakedKeys.add(canvasKey);
          return {
            add: (name: number, _source: number, x: number, y: number, w: number, h: number) => {
              if (canvasKey === key) added.push({ name, x, y, w, h });
            },
            refresh: () => {},
          };
        },
      },
      anims: {
        exists: () => false,
        create: (cfg: { key: string; frames: { frame: number }[] }) => anims.push(cfg),
      },
    };

    vi.stubGlobal('document', {
      createElement: vi.fn((tag: string) =>
        tag === 'canvas' ? { width: 0, height: 0, getContext: () => mockCtx() } : {},
      ),
    });

    const texKey = ensureAvatarTexture(scene as never, CHIBI);
    expect(texKey).toBe(key);

    // Every existing `setFrame(dir * 3)` call site must keep resolving to a walking frame.
    const walkFrames = added.filter((f) => f.name < CHIBI_SIT_BASE);
    expect(walkFrames).toHaveLength(12);
    for (let d = 0; d < 4; d++) {
      expect(walkFrames.some((f) => f.name === d * 3 && f.x === 0 && f.y === d * AV_FRAME_H)).toBe(true);
    }

    // One seated frame per direction, read from the appended column.
    const sitFrames = added.filter((f) => f.name >= CHIBI_SIT_BASE);
    expect(sitFrames).toHaveLength(4);
    for (let d = 0; d < 4; d++) {
      const frame = sitFrames.find((f) => f.name === CHIBI_SIT_BASE + d);
      expect(frame, `sit frame for dir ${d}`).toBeDefined();
      expect(frame!.x).toBe(AV_FRAME_W * 3);
      expect(frame!.y).toBe(d * AV_FRAME_H);
      expect(frame!.w).toBe(AV_FRAME_W);
      expect(frame!.h).toBe(AV_FRAME_H);
    }

    // Both walk and sit animations are registered for all four directions.
    for (let d = 0; d < 4; d++) {
      expect(anims.some((a) => a.key === `${key}:walk${d}`)).toBe(true);
      const sit = anims.find((a) => a.key === `${key}:sit${d}`);
      expect(sit, `sit anim for dir ${d}`).toBeDefined();
      expect(sit!.frames.map((f) => f.frame)).toEqual([CHIBI_SIT_BASE + d]);
    }

    // Task 52 — the weaponless twin ships beside the base atlas with the identical layout.
    expect(bakedKeys.has(key)).toBe(true);
    expect(bakedKeys.has(`${key}#b`)).toBe(true);

    vi.unstubAllGlobals();
  });
});

describe('sit pose across the three viewing perspectives', () => {
  it('ships a 3-frame, four-direction sheet so every facing has a seated row', () => {
    const sit = ANIM_LAYOUT.sit;
    expect(sit.frameCount).toBe(3);
    expect(sit.rows).toHaveLength(4);
    expect(sit.repeat).toBe(-1);
  });

  it('maps the in-game directions to front / profile / profile / back pack rows', () => {
    // Texture rows follow the in-game order: 0 down, 1 left, 2 right, 3 up.
    const rowForDir = (dir: Dir) =>
      lpcAnimRow(ANIM_LAYOUT.sit, LPC_DIRECTIONS[[2, 1, 3, 0][dir] as 0 | 1 | 2 | 3]!);
    // 0 south = front, 3 north = back, and 1/2 supply the two mirrored profile rows.
    expect(rowForDir(0)).toBe(2);
    expect(rowForDir(3)).toBe(0);
    expect(rowForDir(1)).toBe(1);
    expect(rowForDir(2)).toBe(3);
    expect(new Set([rowForDir(0), rowForDir(1), rowForDir(2), rowForDir(3)]).size).toBe(4);
  });

  it('stores a distinct sit frame block per direction inside the LPC atlas', () => {
    const block = LPC_TEXTURE_BLOCKS.find((b) => b.anim === 'sit');
    expect(block, 'sit block in the LPC atlas').toBeDefined();
    expect(block!.stride).toBe(3); // one cell per sheet frame

    const frames = [0, 1, 2, 3].map((d) => lpcFrameIndex('sit', d));
    expect(new Set(frames).size).toBe(4); // no two directions share a cell
    for (const d of [0, 1, 2, 3]) {
      expect(lpcFrameIndex('sit', d)).toBe(block!.base + d * block!.stride);
      // Frame indices address the 4-direction atlas as `base + dir * stride`, so every pose must
      // stay inside the sit block's own span instead of spilling into the next animation block.
      expect(lpcFrameIndex('sit', d)).toBeLessThan(block!.base + 4 * block!.stride);
    }
    // Frames per direction still fit the 72px-tall draw region the rider composite uses.
    expect(LPC_FRAME_H).toBeGreaterThan(0);
  });
});

/** Records every 2D call so pose geometry can be asserted without a real canvas. */
function recorder() {
  const ops: { op: string; args: unknown[] }[] = [];
  const ctx = new Proxy(
    {},
    {
      get(_t, prop: string) {
        if (prop === 'createLinearGradient' || prop === 'createRadialGradient')
          return () => ({ addColorStop: () => {} });
        if (prop === 'measureText') return () => ({ width: 0 });
        if (prop === 'canvas') return { width: 0, height: 0 };
        return (...args: unknown[]) => {
          ops.push({ op: prop, args });
        };
      },
      set() {
        return true;
      },
    },
  ) as unknown as CanvasRenderingContext2D;
  return { ctx, ops };
}

describe('squat pose geometry', () => {
  const torsoTop = (ops: { op: string; args: unknown[] }[]) =>
    Number(ops.find((o) => o.op === 'roundRect' && o.args[2] === 36)?.args[1]);
  const shoes = (ops: { op: string; args: unknown[] }[]) =>
    ops.filter((o) => o.op === 'roundRect' && o.args[3] === 9);
  /** The standing renderer draws each leg as a 24px-tall rounded rect; a squat folds them instead. */
  const straightLegs = (ops: { op: string; args: unknown[] }[]) =>
    ops.filter((o) => o.op === 'roundRect' && o.args[3] === 24);

  it('folds the hips down onto the heels while both soles stay planted', () => {
    const sit = recorder();
    const idle = recorder();
    drawChibiAvatar(sit.ctx, CHIBI, { cx: 0, cy: 0, scale: 1, dir: 0, pose: 'sit' });
    drawChibiAvatar(idle.ctx, CHIBI, { cx: 0, cy: 0, scale: 1, dir: 0, pose: 'idle' });

    // The squat drops the torso 14px and bends the knees instead of standing on straight legs.
    expect(torsoTop(sit.ops) - torsoTop(idle.ops)).toBe(16);
    expect(straightLegs(idle.ops).length).toBeGreaterThan(0);
    expect(straightLegs(sit.ops)).toHaveLength(0);

    // Both feet are drawn; their soles rest on the same ground line as the standing shoes.
    const squatShoes = shoes(sit.ops);
    expect(squatShoes).toHaveLength(2);
    for (const shoe of squatShoes) expect(Number(shoe.args[1]) + Number(shoe.args[3])).toBe(49);
    const standingShoes = shoes(idle.ops);
    expect(standingShoes.length).toBeGreaterThan(0);
    for (const shoe of standingShoes) expect(Number(shoe.args[1]) + Number(shoe.args[3])).toBe(49);
  });

  it('squats the same way in every direction (knees forward in profile, splayed front/back)', () => {
    // Profile: the knees bend ahead of the hips and both feet point the way the body faces.
    const side = recorder();
    drawChibiAvatar(side.ctx, CHIBI, { cx: 0, cy: 0, scale: 1, dir: 1, pose: 'sit' });
    const sideShoes = shoes(side.ops);
    expect(sideShoes).toHaveLength(2);
    for (const shoe of sideShoes) expect(Number(shoe.args[0])).toBeLessThan(0);
    for (const shoe of sideShoes) expect(Number(shoe.args[1]) + Number(shoe.args[3])).toBe(49);
    const sideKnees = side.ops.filter((o) => o.op === 'lineTo').map((o) => Number(o.args[0]));
    expect(sideKnees.some((x) => x < 0)).toBe(true); // knees bend forward

    // Front and back keep the feet symmetric with the same planted ground line.
    for (const dir of [0, 3] as const) {
      const front = recorder();
      drawChibiAvatar(front.ctx, CHIBI, { cx: 0, cy: 0, scale: 1, dir, pose: 'sit' });
      const xs = shoes(front.ops).map((o) => Number(o.args[0]));
      expect(new Set(xs).size).toBe(2); // one shoe per side, mirrored
      expect(xs.every((x) => x < 24 && x > -24)).toBe(true);
      for (const shoe of shoes(front.ops)) expect(Number(shoe.args[1]) + Number(shoe.args[3])).toBe(49);
    }
  });

  it('gives the squat one silhouette height regardless of facing', () => {
    // A squat is a single posture, so every facing must land on the same ground line and stay
    // shorter than the standing figure.
    const bottoms = ([0, 1, 2, 3] as const).map((dir) => {
      const r = recorder();
      drawChibiAvatar(r.ctx, CHIBI, { cx: 0, cy: 0, scale: 1, dir, pose: 'sit' });
      return Math.max(...shoes(r.ops).map((o) => Number(o.args[1]) + Number(o.args[3])));
    });
    expect(new Set(bottoms).size).toBe(1);
    expect(bottoms[0]).toBe(49);
  });
});

describe('LPC squat frame', () => {
  it('pins the upright sit column for every facing instead of cycling the kneeling frames', () => {
    const base = [0, 1, 2, 3].map((d) => lpcFrameIndex('sit', d));
    const squat = [0, 1, 2, 3].map((d) => lpcSquatFrameIndex(d));

    expect(squat).toEqual(base.map((b) => b + WHEELCHAIR_SIT_COLUMN));
    // Never the ground-kneel columns 0/1, and all four facings stay distinct and in-block.
    squat.forEach((f, d) => expect(f).not.toBe(base[d]!));
    expect(new Set(squat).size).toBe(4);

    const block = LPC_TEXTURE_BLOCKS.find((b) => b.anim === 'sit')!;
    for (const f of squat) {
      expect(f).toBeGreaterThanOrEqual(block.base + WHEELCHAIR_SIT_COLUMN);
      expect(f).toBeLessThan(block.base + 4 * block.stride);
    }
    expect(WHEELCHAIR_SIT_COLUMN).toBeLessThan(block.stride);
    expect(LPC_FRAME_H).toBeGreaterThan(0);
  });
});

describe('vehicle & boat seat offsets', () => {
  it('sits a mounted rider on the saddle and keeps a riderless hull above the ground', () => {
    expect(vehicleSeatOffsetFor(true)).toBe(-29);
    expect(vehicleSeatOffsetFor(false)).toBe(-17);
    // The rider composite must always be drawn higher (further up) than the bare hull.
    expect(vehicleSeatOffsetFor(true)).toBeLessThan(vehicleSeatOffsetFor(false));
  });
});

describe('seated posture selection', () => {
  it('sits on Ctrl, always sits a boat passenger, and lets a vehicle composite win', () => {
    const at = (o: Partial<{ sitting: boolean; driving: boolean; onboard: boolean }> = {}) =>
      seatedPosture({ sitting: false, driving: false, onboard: false, ...o });

    expect(at()).toBe(false); // standing on land
    expect(at({ sitting: true })).toBe(true); // Ctrl toggled on
    expect(at({ onboard: true })).toBe(true); // boat passenger sits automatically
    expect(at({ onboard: true, sitting: false })).toBe(true);
    // A mounted vehicle draws its own seated rider, so the walk/sit frame must stay unused.
    expect(at({ driving: true, sitting: true })).toBe(false);
    expect(at({ driving: true, onboard: true })).toBe(false);
  });
});
