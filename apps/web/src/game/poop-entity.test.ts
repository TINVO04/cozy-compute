import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POOP_CLEAN_RADIUS_PX } from '@cozy/game-data';
import { createNameTag } from './name-tag';
import { PoopWorld } from './poop-entity';

vi.mock('./name-tag', () => ({
  createNameTag: vi.fn(() => {
    const tag = {
      setX: () => tag,
      setDepth: () => tag,
      setInteractive: () => tag,
      on: vi.fn(),
      destroy: vi.fn(),
    };
    return tag;
  }),
}));

/** Minimal 2D context: the painters only need block fills and ellipse paths. */
function mockCtx(): CanvasRenderingContext2D {
  return {
    fillStyle: '',
    beginPath: vi.fn(),
    ellipse: vi.fn(),
    fill: vi.fn(),
    fillRect: vi.fn(),
  } as unknown as CanvasRenderingContext2D;
}

function fakeScene() {
  const images: Array<{
    x: number;
    y: number;
    tex: string;
    depth: number;
    rotation: number;
    alpha: number;
    destroyed: boolean;
    setOrigin: () => unknown;
    setDepth: (d: number) => unknown;
    setRotation: (r: number) => unknown;
    setAlpha: (a: number) => unknown;
    setPosition: (x: number, y: number) => unknown;
  }> = [];
  const textures: string[] = [];
  const tweens: Array<{ delay: number; duration: number; onComplete: () => void }> = [];
  const scene = {
    scene: { key: 'town' },
    tweens: { add: (t: (typeof tweens)[number]) => tweens.push(t) },
    textures: {
      exists: (k: string) => textures.includes(k),
      addCanvas: (k: string) => {
        textures.push(k);
        return {};
      },
    },
    add: {
      image: (x: number, y: number, tex: string) => {
        const img = {
          x,
          y,
          tex,
          depth: 0,
          rotation: 0,
          alpha: 1,
          destroyed: false,
          setOrigin() {
            return img;
          },
          setDepth(d: number) {
            img.depth = d;
            return img;
          },
          setRotation(r: number) {
            img.rotation = r;
            return img;
          },
          setAlpha(a: number) {
            img.alpha = a;
            return img;
          },
          setPosition(nx: number, ny: number) {
            img.x = nx;
            img.y = ny;
            return img;
          },
          destroy() {
            img.destroyed = true;
            const i = images.indexOf(img);
            if (i >= 0) images.splice(i, 1);
          },
        };
        images.push(img);
        return img;
      },
    },
  };
  return { scene, images, tweens };
}

beforeEach(() => {
  vi.mocked(createNameTag).mockClear();
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => mockCtx() }),
  });
});

const pile = (x: number, y: number, userId = 'an', name = 'An') => ({ userId, name, x, y, at: Date.now() });

describe('PoopWorld', () => {
  it('draws the piles of the room under every avatar, and lets a cleaned one fade', () => {
    const { scene, images, tweens } = fakeScene();
    const world = new PoopWorld(scene as never);
    world.add('a', pile(50, 60));
    world.add('a', pile(50, 60));
    world.add('b', pile(400, 400));
    expect(images.map((i) => [i.x, i.y])).toEqual([
      [50, 60],
      [400, 400],
    ]);
    expect(images[0]!.depth).toBeLessThan(0);
    world.remove('a');
    world.remove('a');
    expect(world.nearest(50, 60)).toBeNull();
    expect(tweens).toHaveLength(1);
    tweens[0]!.onComplete();
    expect(images).toHaveLength(1);
    world.destroy();
    expect(images).toHaveLength(0);
  });

  it('offers only the nearest pile within reach', () => {
    const world = new PoopWorld(fakeScene().scene as never);
    world.add('near', pile(100, 100));
    world.add('far', pile(130, 100));
    expect(world.nearest(110, 104)?.id).toBe('near');
    expect(world.nearest(122, 104)?.id).toBe('far');
    expect(world.nearest(100 - POOP_CLEAN_RADIUS_PX - 1, 100)).toBeNull();
  });

  it('dries up a smear by itself and never offers it for cleaning', () => {
    const { scene, images, tweens } = fakeScene();
    const world = new PoopWorld(scene as never);
    world.smear(10, 10, 0.2);
    expect(images[0]!.rotation).toBeCloseTo(0.2);
    expect(world.nearest(10, 10)).toBeNull();
    expect(tweens[0]!.delay + tweens[0]!.duration).toBeLessThanOrEqual(10_000);
    tweens[0]!.onComplete();
    expect(images).toHaveLength(0);
  });

  it('asks once while the answer is on its way, however long the key is held', () => {
    const world = new PoopWorld(fakeScene().scene as never);
    expect(world.toClean('a', 1000)).toBe(true);
    expect(world.toClean('a', 1100)).toBe(false);
    expect(world.toClean('b', 1200)).toBe(true);
    expect(world.toClean('b', 2100)).toBe(true);
  });

  it('says whose pile it is to whoever comes close, once, and takes a tap within reach', () => {
    const clean = vi.fn();
    const world = new PoopWorld(fakeScene().scene as never, () => 'binh', clean);
    const said = () => vi.mocked(createNameTag).mock.calls.map((c) => c[1]);
    world.add('a', pile(100, 100));
    world.add('b', pile(400, 100, 'binh', 'Bình'));
    world.showNote(250, 100);
    expect(said()).toEqual([]);
    world.showNote(160, 100);
    world.showNote(161, 100);
    expect(said()).toEqual(['Bãi của An', 'vừa xong']);
    world.showNote(390, 100);
    expect(said().slice(2)).toEqual(['Bãi của bạn', 'vừa xong · E để dọn']);
    const tags = vi
      .mocked(createNameTag)
      .mock.results.map((r) => r.value as unknown as Record<'on' | 'destroy', ReturnType<typeof vi.fn>>);
    expect(tags.map((tag) => tag.on.mock.calls.length)).toEqual([0, 0, 0, 1]);
    expect(tags[3]!.on).toHaveBeenCalledWith('pointerdown', clean);
    world.remove('b');
    world.showNote(390, 100);
    for (const tag of tags) expect(tag.destroy).toHaveBeenCalledTimes(1);
  });
});
