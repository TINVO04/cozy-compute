import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POOP_CLEAN_RADIUS_PX } from '@cozy/game-data';
import { PoopRegistry, PoopWorld, nextPoopId, resetPoopIds } from './poop-entity';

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

function fakeScene(key = 'town') {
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
  const scene = {
    scene: { key },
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
  return { scene, images, textures };
}

beforeEach(() => {
  resetPoopIds();
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => mockCtx() }),
  });
});

describe('PoopRegistry (Task 36)', () => {
  it('mints unique ids', () => {
    expect(nextPoopId()).not.toBe(nextPoopId());
  });

  it('spawns a permanent pile at rounded world coordinates', () => {
    const registry = new PoopRegistry();
    const pile = registry.spawn({ sceneKey: 'town', x: 120.34, y: 88.96 });
    expect(pile.kind).toBe('pile');
    expect(pile.x).toBe(120.3);
    expect(pile.y).toBe(89);
    expect(registry.count('town')).toBe(1);
    expect(registry.all('town')).toEqual([pile]);
    expect(registry.all('farm')).toEqual([]);
  });

  it('finds only the nearest entity inside the clean radius', () => {
    const registry = new PoopRegistry();
    const near = registry.spawn({ sceneKey: 'town', x: 100, y: 100 });
    registry.spawn({ sceneKey: 'town', x: 400, y: 400 });
    registry.spawn({ sceneKey: 'farm', x: 100, y: 100 });

    expect(registry.nearest('town', 110, 104)).toBe(near);
    expect(registry.nearest('town', 200, 200)).toBeNull();
    expect(registry.nearest('farm', 110, 104)?.sceneKey).toBe('farm');
    // Just past the radius is out of reach; just inside is reachable.
    expect(registry.nearest('town', near.x + POOP_CLEAN_RADIUS_PX + 1, near.y)).toBeNull();
    expect(registry.nearest('town', near.x + POOP_CLEAN_RADIUS_PX - 1, near.y)).toBe(near);
  });

  it('cleans a single pile and reports what was removed', () => {
    const registry = new PoopRegistry();
    const pile = registry.spawn({ sceneKey: 'town', x: 10, y: 10 });
    expect(registry.clean(pile.id)).toBe(pile);
    expect(registry.clean(pile.id)).toBeNull();
    expect(registry.size).toBe(0);
  });

  it('cleanNear wipes a whole skid cluster without touching far-away piles', () => {
    const registry = new PoopRegistry();
    registry.spawn({ sceneKey: 'town', kind: 'skid', x: 100, y: 100 });
    registry.spawn({ sceneKey: 'town', kind: 'skid', x: 118, y: 100 });
    registry.spawn({ sceneKey: 'town', kind: 'skid', x: 100, y: 118 });
    const faraway = registry.spawn({ sceneKey: 'town', x: 400, y: 400 });

    const removed = registry.cleanNear('town', 100, 100);
    expect(removed).toHaveLength(3);
    expect(registry.all('town')).toEqual([faraway]);
  });

  it('caps skid smears per scene, recycling the oldest first', () => {
    const registry = new PoopRegistry();
    const first = registry.spawn({ sceneKey: 'town', kind: 'skid', x: 0, y: 0, now: 1 });
    for (let i = 0; i < 5; i++) {
      registry.spawn({ sceneKey: 'town', kind: 'skid', x: i, y: 0, now: 10 + i });
    }
    const dropped = registry.trimSkids('town', 3);
    expect(dropped).toBe(3);
    expect(registry.count('town', 'skid')).toBe(3);
    expect(registry.get(first.id)).toBeUndefined();
    // The freshest smears survive the trim.
    expect(registry.all('town').map((r) => r.createdAt)).toEqual([12, 13, 14]);
  });

  it('clears a whole scene or the whole session', () => {
    const registry = new PoopRegistry();
    registry.spawn({ sceneKey: 'town', x: 1, y: 1 });
    registry.spawn({ sceneKey: 'farm', x: 1, y: 1 });
    expect(registry.clearScene('town')).toBe(1);
    expect(registry.size).toBe(1);
    registry.clear();
    expect(registry.size).toBe(0);
  });
});

describe('PoopWorld sprite view (Task 36)', () => {
  it('renders registry records, drops new piles and cleans them off the map', () => {
    const registry = new PoopRegistry();
    registry.spawn({ sceneKey: 'town', x: 50, y: 60 });
    const { scene, images } = fakeScene('town');

    const world = new PoopWorld(scene as never, registry);
    expect(images).toHaveLength(1);
    expect(images[0]!.x).toBe(50);
    expect(images[0]!.y).toBe(60);
    expect(images[0]!.depth).toBeLessThan(0); // drawn under every avatar

    const pile = world.spawnPile(200, 210);
    expect(images).toHaveLength(2);

    const skid = world.dropSkid(205, 212, 0.2);
    expect(images).toHaveLength(3);
    expect(images[2]!.rotation).toBeCloseTo(0.2);

    expect(world.nearest(200, 205)?.id).toBe(pile.id);
    expect(world.clean(pile.id)).toBe(true);
    expect(images).toHaveLength(2);
    expect(world.clean('missing')).toBe(false);

    const removed = world.cleanNear(205, 212);
    expect(removed.map((r) => r.id)).toEqual([skid.id]);
    expect(images).toHaveLength(1);
  });

  it('only draws the records that belong to its own scene', () => {
    const registry = new PoopRegistry();
    registry.spawn({ sceneKey: 'town', x: 1, y: 1 });
    registry.spawn({ sceneKey: 'farm', x: 2, y: 2 });
    const { scene, images } = fakeScene('farm');
    const world = new PoopWorld(scene as never, registry);
    expect(images).toHaveLength(1);
    expect(images[0]!.x).toBe(2);
    world.destroy();
    expect(images).toHaveLength(0);
  });

  it('re-creates the piles when the player walks back into a scene', () => {
    const registry = new PoopRegistry();
    const pile = registry.spawn({ sceneKey: 'town', x: 300, y: 310 });
    const first = fakeScene('town');
    new PoopWorld(first.scene as never, registry).destroy();
    expect(first.images).toHaveLength(0);
    // A brand-new scene view syncs the same session record back onto the map.
    const second = fakeScene('town');
    void new PoopWorld(second.scene as never, registry);
    expect(second.images).toHaveLength(1);
    expect(second.images[0]!.x).toBe(pile.x);
  });

  it('keeps one pile for each player whose belly went off, and lets it fade and go', () => {
    const registry = new PoopRegistry();
    const { scene, images } = fakeScene('town');
    const world = new PoopWorld(scene as never, registry);
    world.spawnPile(1, 1);
    for (const x of [50, 60, 70]) world.leavePile('an', x, 50, 40_000);
    world.leavePile('binh', 90, 50, 40_000);
    expect(registry.all('town').map((r) => r.x)).toEqual([1, 70, 90]);
    expect(images).toHaveLength(3);
    const start = registry.all().at(-1)!.createdAt;
    world.update(start + 38_000);
    expect(images.at(-1)!.alpha).toBeCloseTo(0.5, 1);
    world.update(start + 41_000);
    expect(images).toHaveLength(1);
  });
});
