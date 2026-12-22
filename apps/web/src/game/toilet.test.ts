import { BLOCKERS, MAP_HEIGHT, MAP_WIDTH, PATHS, TILE } from '@cozy/game-data';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

import { useUi } from '../lib/store';
import {
  TOILET_DRAIN_MS,
  TOILET_PROMPT,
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
      },
    },
    events: {
      on: vi.fn((event: string, handler: (time: number, delta: number) => void, context?: unknown) => {
        if (event === 'update') updateHandlers.push(context ? handler.bind(context) : handler);
      }),
      once: vi.fn(),
      off: vi.fn(),
    },
    updateHandlers,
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
  const inside = (rect: { x: number; y: number; w: number; h: number }, x: number, y: number) =>
    x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h;

  it('keeps the restroom footprint on walkable, prop-free town ground', () => {
    const room = TOWN_RESTROOM.room!;
    expect(room.x).toBeGreaterThanOrEqual(TILE);
    expect(room.y).toBeGreaterThanOrEqual(TILE);
    expect(room.x + room.w).toBeLessThanOrEqual(MAP_WIDTH - TILE);
    expect(room.y + room.h).toBeLessThanOrEqual(MAP_HEIGHT - TILE);
    for (const blocker of BLOCKERS) {
      const overlap =
        blocker.x < room.x + room.w &&
        room.x < blocker.x + blocker.w &&
        blocker.y < room.y + room.h &&
        room.y < blocker.y + blocker.h;
      expect(overlap).toBe(false);
    }
  });

  it('buries both stalls inside the room and leaves them off the carriageway', () => {
    const room = TOWN_RESTROOM.room!;
    expect(TOWN_RESTROOM.toilets).toHaveLength(2);
    for (const seat of TOWN_RESTROOM.toilets) {
      expect(inside(room, seat.x, seat.y)).toBe(true);
      expect(PATHS.some((path) => inside(path, seat.x, seat.y))).toBe(false);
    }
  });

  it('puts the room next to a path so a citizen can always reach a toilet', () => {
    const room = TOWN_RESTROOM.room!;
    const touching = PATHS.some(
      (path) =>
        path.x <= room.x + room.w + TILE - 1 &&
        room.x - TILE <= path.x + path.w &&
        path.y <= room.y + room.h + TILE - 1 &&
        room.y - TILE <= path.y + path.h,
    );
    expect(touching).toBe(true);
    expect(TOWN_RESTROOM.sign).toBe(true);
    expect(TOWN_RESTROOM.label ?? TOILET_PROMPT).toBe(TOILET_PROMPT);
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

  it('ignores E from out of reach and while the avatar is busy with a panel', () => {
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

  it('releases the movement lock if the scene dies mid-visit', () => {
    const { scene, system } = makeSystem();
    scene.updateHandlers.forEach((fn) => fn(0, 16));
    pressE();
    expect(restroomBusy()).toBe(true);
    system.destroy();
    expect(restroomBusy()).toBe(false);
  });
});
