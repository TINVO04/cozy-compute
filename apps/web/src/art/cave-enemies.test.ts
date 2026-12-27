import { createHash } from 'node:crypto';
import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import {
  CAVE_ENEMY_ANIM_STATES,
  CAVE_ENEMY_FRAME_COUNT,
  CAVE_ENEMY_FRAME_H,
  CAVE_ENEMY_FRAME_W,
  CAVE_ENEMY_KINDS,
  CAVE_ENEMY_LOGICAL_H,
  CAVE_ENEMY_LOGICAL_W,
  CAVE_ENEMY_SCALE,
  CAVE_ENEMY_SHADOW,
  CAVE_ENEMY_SPRITE_VARIANTS,
  caveEnemyAnimKey,
  caveEnemyFrameGrid,
  caveEnemyStateAnimConfig,
  caveEnemyStateAnimKey,
  caveEnemyTextureKey,
  drawCaveEnemySheetToCanvas,
  enemyBiomeTint,
  enemyHpOffsetY,
  enemyScaleFor,
  enemyShadowSize,
  ensureCaveEnemyTextures,
  resolveCaveEnemySpriteVariant,
  type CaveEnemySpriteVariant,
} from './cave-enemies';
import type { PixelGrid } from './pixel';

function hashGrid(grid: PixelGrid): string {
  const h = createHash('sha256');
  h.update(`${grid.w}x${grid.h}:`);
  for (let i = 0; i < grid.px.length; i++) {
    h.update(grid.px[i] ?? '.');
    h.update(',');
  }
  return h.digest('hex');
}

function countNonEmptyPixels(grid: PixelGrid): number {
  let count = 0;
  for (let i = 0; i < grid.px.length; i++) {
    if (grid.px[i] !== null) count++;
  }
  return count;
}

function countPixelDiff(a: PixelGrid, b: PixelGrid): number {
  let diff = 0;
  for (let i = 0; i < a.px.length; i++) {
    if (a.px[i] !== b.px[i]) diff++;
  }
  return diff;
}

interface MockCanvas2dRecord {
  imageSmoothingEnabled: boolean;
  fillStyle: string;
  fillRectCalls: number;
  coveredFrameSlots: Set<number>;
  clearRect: ReturnType<typeof vi.fn>;
  fillRect: (x: number, y: number, w: number, h: number) => void;
}

function createMockCanvas() {
  const ctx: MockCanvas2dRecord = {
    imageSmoothingEnabled: true,
    fillStyle: '',
    fillRectCalls: 0,
    coveredFrameSlots: new Set<number>(),
    clearRect: vi.fn(),
    fillRect(x: number, _y: number, w: number, h: number) {
      if (w > 0 && h > 0) {
        ctx.fillRectCalls++;
        const slot = Math.floor(x / CAVE_ENEMY_FRAME_W);
        ctx.coveredFrameSlots.add(slot);
      }
    },
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => ctx),
  };
  return { canvas: canvas as unknown as HTMLCanvasElement, ctx };
}

describe('Cave Enemies AAA 16-Frame Pixel-Art Spritesheets', () => {
  it('exposes all distinct sprite variants (9 base species + 3 bespoke mini-bosses) and 16-frame layout', () => {
    expect(CAVE_ENEMY_KINDS).toHaveLength(10);
    expect(CAVE_ENEMY_SPRITE_VARIANTS).toHaveLength(15);
    expect(CAVE_ENEMY_ANIM_STATES).toEqual(['idle', 'move', 'windup', 'attack']);
    expect(CAVE_ENEMY_FRAME_COUNT).toBe(16);
    expect(CAVE_ENEMY_FRAME_W).toBe(96);
    expect(CAVE_ENEMY_FRAME_H).toBe(112);

    for (const variant of CAVE_ENEMY_SPRITE_VARIANTS) {
      expect(CAVE_ENEMY_SCALE[variant]).toBeGreaterThan(0.5);
      expect(CAVE_ENEMY_SHADOW[variant].w).toBeGreaterThan(20);
      expect(CAVE_ENEMY_SHADOW[variant].h).toBeGreaterThan(6);
    }
  });

  it('draws all variants cleanly across all 16 frames with valid 48x56 logical dimensions and non-empty pixels', () => {
    for (const variant of CAVE_ENEMY_SPRITE_VARIANTS) {
      for (let f = 0; f < CAVE_ENEMY_FRAME_COUNT; f++) {
        const grid = caveEnemyFrameGrid(variant, f);
        expect(grid.w).toBe(CAVE_ENEMY_LOGICAL_W);
        expect(grid.h).toBe(CAVE_ENEMY_LOGICAL_H);
        const filled = countNonEmptyPixels(grid);
        expect(filled, `${variant} frame ${f} pixel count`).toBeGreaterThan(180);
      }
    }
  });

  it('guarantees all variants have unique silhouettes & hashes (3 mini-bosses are genuinely distinct from base golem)', () => {
    const idleHashes = new Map<CaveEnemySpriteVariant, string>();
    const uniqueSet = new Set<string>();
    for (const variant of CAVE_ENEMY_SPRITE_VARIANTS) {
      const h = hashGrid(caveEnemyFrameGrid(variant, 0));
      idleHashes.set(variant, h);
      uniqueSet.add(h);
    }
    expect(uniqueSet.size).toBe(CAVE_ENEMY_SPRITE_VARIANTS.length);

    const golemGrid = caveEnemyFrameGrid('golem', 0);
    for (const boss of ['boss_amber', 'boss_frost', 'boss_magma', 'colossus'] as const) {
      const bossGrid = caveEnemyFrameGrid(boss, 0);
      expect(idleHashes.get(boss)).not.toBe(idleHashes.get('golem'));
      // Must differ by hundreds of pixels, not just a color swap!
      expect(countPixelDiff(golemGrid, bossGrid), `${boss} vs golem diff`).toBeGreaterThan(400);
    }

    // boss_amber must have ZERO green moss pixels from base golem!
    const mossGreens = new Set(['#15803d', '#16a34a', '#22c55e', '#4ade80']);
    const amberGrid = caveEnemyFrameGrid('boss_amber', 0);
    for (const px of amberGrid.px) {
      if (px) expect(mossGreens.has(px.toLowerCase())).toBe(false);
    }
  });

  it('renders visually distinct idle(0), move(5), windup(10), and attack(13) frames on every single variant', () => {
    for (const variant of CAVE_ENEMY_SPRITE_VARIANTS) {
      // A nest only breathes: it neither walks nor strikes.
      if (variant === 'nest') continue;
      const idle = caveEnemyFrameGrid(variant, 0);
      const move = caveEnemyFrameGrid(variant, 5);
      const windup = caveEnemyFrameGrid(variant, 10);
      const attack = caveEnemyFrameGrid(variant, 13);

      const hashes = new Set([hashGrid(idle), hashGrid(move), hashGrid(windup), hashGrid(attack)]);
      expect(hashes.size, `${variant} must have 4 distinct state poses`).toBe(4);

      expect(countPixelDiff(idle, move), `${variant} idle vs move`).toBeGreaterThan(40);
      expect(countPixelDiff(idle, windup), `${variant} idle vs windup`).toBeGreaterThan(60);
      expect(countPixelDiff(windup, attack), `${variant} windup vs attack`).toBeGreaterThan(80);
      expect(countPixelDiff(idle, attack), `${variant} idle vs attack`).toBeGreaterThan(80);
    }
  });

  it('resolves sprite variants cleanly for base kinds and all 4 boss variants', () => {
    for (const kind of CAVE_ENEMY_KINDS) {
      expect(resolveCaveEnemySpriteVariant(kind)).toBe(kind);
    }
    expect(resolveCaveEnemySpriteVariant('golem', 'amber')).toBe('boss_amber');
    expect(resolveCaveEnemySpriteVariant('golem', 'frost')).toBe('boss_frost');
    expect(resolveCaveEnemySpriteVariant('golem', 'magma')).toBe('boss_magma');
    expect(resolveCaveEnemySpriteVariant('colossus', 'void')).toBe('colossus');
  });

  it('draws full 16-frame 1536x112 spritesheets cleanly via drawCaveEnemySheetToCanvas', () => {
    for (const variant of CAVE_ENEMY_SPRITE_VARIANTS) {
      const { canvas, ctx } = createMockCanvas();
      const result = drawCaveEnemySheetToCanvas(variant, canvas);
      expect(result).toBe(canvas);
      expect(canvas.width).toBe(CAVE_ENEMY_FRAME_W * CAVE_ENEMY_FRAME_COUNT);
      expect(canvas.height).toBe(CAVE_ENEMY_FRAME_H);
      expect(ctx.imageSmoothingEnabled).toBe(false);
      expect(ctx.fillRectCalls).toBeGreaterThan(1000);
      expect(ctx.coveredFrameSlots.size).toBe(CAVE_ENEMY_FRAME_COUNT);
    }
  });

  it('registers all sheets (16 frames each), their state animations, legacy defaults, and 3 badges in Phaser', () => {
    const originalDocument = globalThis.document;
    const mockDocument = {
      createElement: vi.fn(() => createMockCanvas().canvas),
    };
    Object.defineProperty(globalThis, 'document', {
      value: mockDocument,
      configurable: true,
      writable: true,
    });

    try {
      const textures = new Map<
        string,
        { frames: number[]; filterMode: number | null; canvas: HTMLCanvasElement }
      >();
      const anims = new Map<
        string,
        { frames: { key: string; frame: number }[]; frameRate: number; repeat: number }
      >();

      const mockScene = {
        textures: {
          exists: (key: string) => textures.has(key),
          addCanvas: (key: string, canvas: HTMLCanvasElement) => {
            const entry = { frames: [] as number[], filterMode: null as number | null, canvas };
            textures.set(key, entry);
            return {
              setFilter: (mode: number) => {
                entry.filterMode = mode;
              },
              add: (frameIndex: number) => {
                entry.frames.push(frameIndex);
              },
            };
          },
        },
        anims: {
          exists: (key: string) => anims.has(key),
          create: (cfg: {
            key: string;
            frames: { key: string; frame: number }[];
            frameRate: number;
            repeat: number;
          }) => {
            anims.set(cfg.key, cfg);
          },
        },
      } as unknown as Phaser.Scene;

      ensureCaveEnemyTextures(mockScene);

      // A sheet for each, 2 badges and a hat for Christmas
      expect(textures.size).toBe(CAVE_ENEMY_SPRITE_VARIANTS.length + 3);
      expect(textures.has('cave:badge:santa_hat')).toBe(true);
      expect(textures.has('cave:badge:boss_crown')).toBe(true);
      expect(textures.has('cave:badge:elite_star')).toBe(true);

      // Four states and a default for each
      expect(anims.size).toBe(CAVE_ENEMY_SPRITE_VARIANTS.length * 5);

      for (const variant of CAVE_ENEMY_SPRITE_VARIANTS) {
        const texKey = caveEnemyTextureKey(variant);
        const tex = textures.get(texKey);
        expect(tex, `texture ${texKey}`).toBeDefined();
        expect(tex!.frames).toEqual(Array.from({ length: 16 }, (_, i) => i));
        expect(tex!.filterMode).toBe(1); // Phaser.Textures.FilterMode.NEAREST
        expect(tex!.canvas.width).toBe(1536);
        expect(tex!.canvas.height).toBe(112);

        const legacy = anims.get(caveEnemyAnimKey(variant));
        expect(legacy).toBeDefined();
        expect(legacy!.frames.map((f) => f.frame)).toEqual([0, 1, 2, 3]);
        expect(legacy!.repeat).toBe(-1);

        for (const state of CAVE_ENEMY_ANIM_STATES) {
          const animKey = caveEnemyStateAnimKey(variant, state);
          const anim = anims.get(animKey);
          const expectedCfg = caveEnemyStateAnimConfig(variant, state);
          expect(anim, `anim ${animKey}`).toBeDefined();
          expect(anim!.frameRate).toBe(expectedCfg.frameRate);
          expect(anim!.repeat).toBe(expectedCfg.repeat);
          expect(anim!.frames.map((f) => f.frame)).toEqual([
            expectedCfg.start,
            expectedCfg.start + 1,
            expectedCfg.start + 2,
            expectedCfg.start + 3,
          ]);
        }
      }

      // Idempotent second invocation does not recreate textures or animations
      const callsBefore = mockDocument.createElement.mock.calls.length;
      ensureCaveEnemyTextures(mockScene);
      expect(mockDocument.createElement.mock.calls.length).toBe(callsBefore);
      expect(textures.size).toBe(CAVE_ENEMY_SPRITE_VARIANTS.length + 3);
      expect(anims.size).toBe(CAVE_ENEMY_SPRITE_VARIANTS.length * 5);
    } finally {
      Object.defineProperty(globalThis, 'document', {
        value: originalDocument,
        configurable: true,
        writable: true,
      });
    }
  });

  it('computes scale, shadow, HP offset, and omits biome tint for bespoke mini-bosses', () => {
    expect(enemyBiomeTint({ kind: 'golem', isBoss: false }, 'crystal_frost')).toBe(0xbae6fd);
    expect(enemyBiomeTint({ kind: 'golem', isBoss: true }, 'crystal_frost')).toBeNull();
    expect(enemyBiomeTint({ kind: 'golem', isBoss: true, bossVariant: 'amber' }, 'amber_mine')).toBeNull();
    expect(enemyBiomeTint({ kind: 'golem', isBoss: true, bossVariant: 'magma' }, 'ancient_forge')).toBeNull();
    expect(
      enemyBiomeTint({ kind: 'colossus', isBoss: true, bossVariant: 'void' }, 'void_sanctum'),
    ).toBeNull();

    expect(enemyScaleFor({ kind: 'golem', isBoss: true, bossVariant: 'amber' })).toBe(
      CAVE_ENEMY_SCALE.boss_amber,
    );
    expect(enemyScaleFor({ kind: 'colossus', isBoss: true })).toBe(1.82);
    expect(enemyHpOffsetY({ kind: 'golem', isBoss: true, bossVariant: 'frost' })).toBeGreaterThan(120);
    expect(enemyShadowSize({ kind: 'golem', isBoss: true, bossVariant: 'magma' }).w).toBeGreaterThan(70);
  });
});
