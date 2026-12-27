import { BLOCKERS, isWalkable, MAP_HEIGHT, MAP_WIDTH, TILE, type Rect } from '@cozy/game-data';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./name-tag', () => import('./fake-name-tag'));
vi.mock('phaser', () => ({
  default: {
    Scenes: { Events: { UPDATE: 'update', SHUTDOWN: 'shutdown' } },
    Geom: {
      Rectangle: class Rectangle {
        constructor(
          public x: number,
          public y: number,
          public width: number,
          public height: number,
        ) {}
        static Contains() {
          return true;
        }
      },
    },
  },
}));

import { stallX } from '../art/toilet';
import { useUi } from '../lib/store';
import {
  TOILET_DRAIN_MS,
  TOILET_RELIEF_MESSAGE,
  TOILET_SEAT_GLIDE_MS,
  TOILET_SIT_FACING,
  toiletSitPoint,
  TOWN_RESTROOM,
  ToiletSystem,
  nearestToilet,
  resetRestroomBusy,
  restroomBusy,
  toiletDrain,
} from './toilet';

/** Minimal Phaser scene double: every `add.*` returns a chainable stub. */
function sceneStub() {
  const chainable = () => {
    const node: Record<string, unknown> = {};
    const self = () =>
      new Proxy(node, {
        get: (target, prop) => {
          if (prop === 'destroy' || prop === 'remove') return () => undefined;
          if (!(prop in target)) target[prop as string] = vi.fn(() => self());
          return target[prop as string];
        },
      });
    return self();
  };
  const shutdownHandlers: (() => void)[] = [];
  const updateHandlers: ((time: number, delta: number) => void)[] = [];
  const scene = {
    add: {
      image: vi.fn(chainable),
      sprite: vi.fn(chainable),
      text: vi.fn(chainable),
      graphics: vi.fn(chainable),
      tileSprite: vi.fn(chainable),
      ellipse: vi.fn(chainable),
      circle: vi.fn(chainable),
      rectangle: vi.fn(chainable),
    },
    tweens: { add: vi.fn() },
    anims: { exists: () => true },
    textures: {
      keys: new Set<string>(['restroom:toilet', 'pixelfx:splash']),
      exists(this: { keys: Set<string> }, key: string) {
        return this.keys.has(key);
      },
      addCanvas(this: { keys: Set<string> }, key: string) {
        this.keys.add(key);
        return { add: vi.fn() };
      },
    },
    events: {
      on: vi.fn((event: string, handler: (time: number, delta: number) => void, context?: unknown) => {
        if (event === 'update') updateHandlers.push(context ? handler.bind(context) : handler);
      }),
      once: vi.fn((event: string, handler: () => void) => {
        if (event === 'shutdown') shutdownHandlers.push(handler);
      }),
      off: vi.fn(),
    },
    updateHandlers,
    shutdownHandlers,
  };
  return scene;
}

const listeners: Record<string, ((event: unknown) => void)[]> = {};

function pressE() {
  for (const handler of listeners.keydown ?? []) handler({ key: 'e', repeat: false });
}

/** Canvas mock so `art/toilet` can bake its textures without a DOM. */
function canvasStub() {
  const ctx = new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
          return () => ({ addColorStop: vi.fn() });
        }
        return () => undefined;
      },
      set: () => true,
    },
  );
  return { width: 0, height: 0, getContext: () => ctx, toDataURL: () => '' };
}

beforeEach(() => {
  for (const key of Object.keys(listeners)) delete listeners[key];
  vi.stubGlobal('window', {
    addEventListener: (type: string, handler: (event: unknown) => void) => {
      (listeners[type] ??= []).push(handler);
    },
    removeEventListener: (type: string, handler: (event: unknown) => void) => {
      listeners[type] = (listeners[type] ?? []).filter((fn) => fn !== handler);
    },
    matchMedia: () => ({ matches: false }),
  });
  vi.stubGlobal('document', {
    createElement: () => canvasStub(),
    activeElement: null,
    querySelector: () => null,
  });
  useUi.setState({ poopUrge: 0, poopState: 'normal', poopDistancePx: 0, toasts: [] });
  resetRestroomBusy();
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetRestroomBusy();
});

describe('toilet urge drain maths (Task 35)', () => {
  it('drains the meter linearly to zero over the visit', () => {
    expect(toiletDrain(80, 0)).toBe(80);
    expect(toiletDrain(80, TOILET_DRAIN_MS / 2)).toBe(40);
    expect(toiletDrain(80, TOILET_DRAIN_MS)).toBe(0);
    expect(toiletDrain(80, TOILET_DRAIN_MS * 3)).toBe(0);
    expect(toiletDrain(37, 1250)).toBe(19);
  });

  it('stays at zero for an empty or invalid meter', () => {
    expect(toiletDrain(0, 0)).toBe(0);
    expect(toiletDrain(0, 2000)).toBe(0);
    expect(toiletDrain(-20, 1000)).toBe(0);
    expect(toiletDrain(Number.NaN, 1000)).toBe(0);
    expect(toiletDrain(50, Number.NaN)).toBe(50);
  });
});

describe('nearestToilet (Task 35)', () => {
  const toilets = [
    { x: 100, y: 100 },
    { x: 160, y: 100 },
  ];

  it('picks the closest toilet inside the radius', () => {
    expect(nearestToilet(toilets, { x: 120, y: 100 })).toBe(toilets[0]);
    expect(nearestToilet(toilets, { x: 150, y: 100 })).toBe(toilets[1]);
  });

  it('returns null when the citizen is out of reach', () => {
    expect(nearestToilet(toilets, { x: 100, y: 400 })).toBeNull();
    expect(nearestToilet(toilets, { x: 100, y: 400 }, 500)).toBe(toilets[0]);
  });
});

describe('town restroom placement (Task 35)', () => {
  const touches = (a: Rect, b: Rect) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const house = TOWN_RESTROOM.house!;

  it('stands on free town ground, off the roads, and nobody walks through its walls', () => {
    expect(house.x).toBeGreaterThanOrEqual(TILE);
    expect(house.x + house.w).toBeLessThanOrEqual(MAP_WIDTH - TILE);
    expect(house.y + house.h).toBeLessThanOrEqual(MAP_HEIGHT - TILE);
    expect(BLOCKERS).toContain(house);
    for (const blocker of BLOCKERS) if (blocker !== house) expect(touches(blocker, house)).toBe(false);
  });

  it('has one toilet in the middle of each stall, within reach of the free ground before the doors', () => {
    expect(TOWN_RESTROOM.toilets).toHaveLength(2);
    for (const [i, seat] of TOWN_RESTROOM.toilets.entries()) {
      expect(seat.x).toBe(house.x + stallX(i));
      expect(seat.y).toBeLessThan(house.y + house.h);
      const before = { x: seat.x, y: house.y + house.h + 14 };
      expect(isWalkable(before.x, before.y)).toBe(true);
      expect(nearestToilet(TOWN_RESTROOM.toilets, before)).toBe(seat);
    }
  });
});

describe('ToiletSystem visit sequence (Task 35)', () => {
  const seat = { x: 600, y: 700 };
  const standing = { x: 600, y: 730 };

  function makeSystem(position = standing) {
    const scene = sceneStub();
    const seated: boolean[] = [];
    const glides: { from: { x: number; y: number }; to: { x: number; y: number }; ms: number }[] = [];
    const facings: number[] = [];
    Object.assign(scene, {
      restroomSelfSeat: () => ({ sessionId: 'self', ...position }),
      restroomGlideSelf: (from: { x: number; y: number }, to: { x: number; y: number }, ms: number) => {
        glides.push({ from, to, ms });
      },
      restroomSetSeated: (value: boolean) => seated.push(value),
      restroomFaceSelf: (dir: number) => facings.push(dir),
    });
    const system = new ToiletSystem(scene as never, { toilets: [seat] });
    return { scene, system, seated, glides, facings };
  }

  it('takes nobody in who is still on a ride', () => {
    const { scene, system, seated } = makeSystem();
    let driving = true;
    Object.assign(scene, { restroomSelfSeat: () => ({ sessionId: 'self', ...standing, driving }) });
    scene.updateHandlers.forEach((fn) => fn(0, 16));
    pressE();
    expect(system.inUse).toBe(false);
    expect(seated).toEqual([]);
    driving = false;
    scene.updateHandlers.forEach((fn) => fn(16, 16));
    pressE();
    expect(system.inUse).toBe(true);
    system.destroy();
  });

  it('washes only those who have something to wash off', () => {
    const { scene } = makeSystem();
    const washed = vi.fn();
    (scene as unknown as { restroomWash: () => void }).restroomWash = washed;
    const visit = (from: number) => {
      pressE();
      for (const t of [0, 1500, 2600]) scene.updateHandlers.forEach((fn) => fn(from + t, 16));
    };
    scene.updateHandlers.forEach((fn) => fn(0, 16));
    visit(100);
    expect(washed).not.toHaveBeenCalled();
    useUi.getState().setStinky(true);
    scene.updateHandlers.forEach((fn) => fn(5000, 16));
    visit(5100);
    expect(washed).toHaveBeenCalledTimes(1);
    useUi.getState().setStinky(false);
  });

  it('seats the citizen on E, then drains, flushes and stands them back up', () => {
    useUi.getState().setPoopUrge(90);
    const { scene, system, seated, glides, facings } = makeSystem();
    const tick = (time: number) => scene.updateHandlers.forEach((fn) => fn(time, 16));

    // Idle frames advertise the prompt; nothing is seated yet.
    tick(0);
    expect(restroomBusy()).toBe(false);
    expect(seated).toEqual([]);

    pressE();
    expect(restroomBusy()).toBe(true);
    expect(system.inUse).toBe(true);
    expect(seated).toEqual([true]);
    expect(facings).toEqual([TOILET_SIT_FACING]);
    expect(glides[0]).toEqual({ from: standing, to: toiletSitPoint(seat), ms: TOILET_SEAT_GLIDE_MS });

    // The visit timer starts on the first frame after E and drains linearly.
    tick(1000);
    expect(useUi.getState().poopUrge).toBe(90);
    tick(2000);
    expect(useUi.getState().poopUrge).toBe(54);
    tick(3000);
    expect(useUi.getState().poopUrge).toBe(18);

    // 2.5 s in: the bowl flushes, the meter resets and the citizen glides back to their tile.
    tick(3500);
    expect(useUi.getState().poopUrge).toBe(0);
    expect(useUi.getState().poopState).toBe('normal');
    expect(system.inUse).toBe(false);
    expect(restroomBusy()).toBe(false);
    expect(seated).toEqual([true, false]);
    expect(glides.at(-1)).toEqual({ from: toiletSitPoint(seat), to: standing, ms: TOILET_SEAT_GLIDE_MS });
    expect(useUi.getState().toasts.some((t) => t.title === TOILET_RELIEF_MESSAGE)).toBe(true);
    // The bowl whirls and the splash plays: two sprites, the toilet and the effect.
    expect(scene.add.sprite.mock.calls.map((c) => (c as unknown[])[2])).toEqual([
      'restroom:toilet',
      'pixelfx:splash',
    ]);
    system.destroy();
  });

  it('ignores E while a panel is open, even right at the seat', () => {
    const { scene, system } = makeSystem();
    scene.updateHandlers.forEach((fn) => fn(0, 16));
    useUi.setState({ panel: 'backpack' });
    pressE();
    expect(system.inUse).toBe(false);
    useUi.setState({ panel: null });
    pressE();
    expect(system.inUse).toBe(true);
    system.destroy();
  });

  it('lets the player walk again when the scene closes in the middle of a visit', () => {
    const { scene, system } = makeSystem();
    scene.updateHandlers.forEach((fn) => fn(0, 16));
    pressE();
    expect(restroomBusy()).toBe(true);
    scene.shutdownHandlers.forEach((fn) => fn());
    expect(system.inUse).toBe(false);
    expect(restroomBusy()).toBe(false);
  });

  it('ignores E from out of reach', () => {
    const { scene, system } = makeSystem({ x: seat.x, y: seat.y + 400 });
    scene.updateHandlers.forEach((fn) => fn(0, 16));
    pressE();
    expect(system.inUse).toBe(false);
    expect(restroomBusy()).toBe(false);
    system.destroy();
  });

  it('never draws any part of the toilet over the sitter', () => {
    const { scene } = makeSystem();
    const depths = scene.add.sprite.mock.results.flatMap((r) =>
      (r.value.setOrigin.mock.results[0].value.setDepth.mock.calls as number[][]).map((c) => c[0]!),
    );
    expect(depths).toHaveLength(1);
    // An avatar's depth is its own feet, so the toilet has to sort below the sitting point.
    for (const depth of depths) expect(depth).toBeLessThan(toiletSitPoint(seat).y);
  });

  it('shows other people inside the stall they use, keeps it taken, and lets them out again', () => {
    const { scene, system, seated } = makeSystem();
    const placed: [string, { x: number; y: number } | null][] = [];
    let peers = [{ sessionId: 'peer', x: seat.x + 4, y: seat.y + 20 }];
    Object.assign(scene, {
      restroomPeers: () => peers,
      restroomPlacePeer: (id: string, to: { x: number; y: number } | null) => placed.push([id, to]),
    });
    scene.updateHandlers.forEach((fn) => fn(0, 16));
    expect(placed).toEqual([['peer', toiletSitPoint(seat)]]);
    pressE();
    expect(system.inUse).toBe(false);
    expect(seated).toEqual([]);
    peers = [];
    scene.updateHandlers.forEach((fn) => fn(16, 16));
    expect(placed.at(-1)).toEqual(['peer', null]);
    pressE();
    expect(system.inUse).toBe(true);
    system.destroy();
  });

  it('releases the movement lock if the scene dies mid-visit', () => {
    const { scene, system } = makeSystem();
    scene.updateHandlers.forEach((fn) => fn(0, 16));
    pressE();
    expect(restroomBusy()).toBe(true);
    system.destroy();
    expect(restroomBusy()).toBe(false);
  });
});
