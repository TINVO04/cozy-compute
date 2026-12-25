/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('./name-tag', () => import('./fake-name-tag'));
vi.mock('phaser', () => ({
  default: {
    BlendModes: { ADD: 1 },
    Math: {
      Linear: (a: number, b: number, t: number) => a + (b - a) * t,
    },
    Animations: {
      Events: { ANIMATION_COMPLETE: 'animationcomplete' },
    },
  },
}));

const mockCanvasElement = () => ({
  width: 48,
  height: 40,
  // Every draw call is a no-op, gradients included.
  getContext: () =>
    new Proxy({} as Record<string, unknown>, {
      get: (target, key: string) => target[key] ?? (() => ({ addColorStop: vi.fn() })),
      set: (target, key: string, value) => {
        target[key] = value;
        return true;
      },
    }),
  toDataURL: () => 'data:image/png;base64,mock',
});

if (typeof globalThis.window === 'undefined') (globalThis as any).window = globalThis;
if (typeof globalThis.document === 'undefined') {
  (globalThis as any).document = {
    createElement: (tag: string) => (tag === 'canvas' ? mockCanvasElement() : {}),
  };
}

import { DEFAULT_APPEARANCE } from '@cozy/game-data';
import { Avatar, EMOTE_LINGER_MS } from './players';

/** Builds just enough scene stub for the Avatar constructor + the emote path. */
function mockScene() {
  const timers: Array<{ delay: number; cb: () => void; remove: ReturnType<typeof vi.fn> }> = [];
  const texts: Array<{ destroy: ReturnType<typeof vi.fn>; alpha: number; y: number }> = [];
  const tweens: Array<{ targets: unknown; duration: number }> = [];
  const scene = {
    scene: { key: 'town', isActive: () => true },
    sys: { displayList: {} },
    anims: { exists: vi.fn(() => true), create: vi.fn() },
    textures: {
      exists: vi.fn(() => false),
      addCanvas: vi.fn(() => ({ add: vi.fn() })),
      get: vi.fn(() => ({ getContext: () => ({ fillRect: vi.fn() }), refresh: vi.fn() })),
    },
    add: {
      sprite: vi.fn((_x: number, y: number) => ({
        y,
        x: 0,
        frame: 0,
        rotation: 0,
        visible: true,
        active: true,
        setTexture: vi.fn().mockReturnThis(),
        setFrame: vi.fn().mockReturnThis(),
        play: vi.fn().mockReturnThis(),
        stop: vi.fn().mockReturnThis(),
        off: vi.fn().mockReturnThis(),
        setVisible: vi.fn().mockReturnThis(),
        setInteractive: vi.fn().mockReturnThis(),
        on: vi.fn().mockReturnThis(),
        setPosition: vi.fn().mockReturnThis(),
        setY: vi.fn().mockReturnThis(),
        setOrigin: vi.fn().mockReturnThis(),
        setCrop: vi.fn().mockReturnThis(),
        clearTint: vi.fn(),
        setTint: vi.fn(),
        anims: { isPlaying: false, currentAnim: null },
        destroy: vi.fn(),
      })),
      image: vi.fn(() => ({
        setScale: vi.fn().mockReturnThis(),
        setAlpha: vi.fn().mockReturnThis(),
        setVisible: vi.fn().mockReturnThis(),
        scaleX: 1,
        scaleY: 1,
        alpha: 0.25,
      })),
      text: vi.fn((_x: number, y: number) => {
        const text = {
          y,
          alpha: 1,
          setOrigin: vi.fn().mockReturnThis(),
          setY: vi.fn().mockReturnThis(),
          setPosition: vi.fn().mockReturnThis(),
          destroy: vi.fn(function (this: any) {
            this.destroyed = true;
            texts.splice(texts.indexOf(this), 1);
          }),
          destroyed: false,
        };
        texts.push(text as never);
        return text;
      }),
      container: vi.fn((x: number, y: number) => ({
        x,
        y,
        depth: 300,
        add: vi.fn().mockReturnThis(),
        addAt: vi.fn().mockReturnThis(),
        setSize: vi.fn().mockReturnThis(),
        setDepth: vi.fn().mockReturnThis(),
        setPosition: vi.fn().mockReturnThis(),
        sendToBack: vi.fn().mockReturnThis(),
        bringToTop: vi.fn().mockReturnThis(),
        destroy: vi.fn(),
      })),
      graphics: vi.fn(() => ({
        setBlendMode: vi.fn().mockReturnThis(),
        fillStyle: vi.fn().mockReturnThis(),
        fillRect: vi.fn().mockReturnThis(),
        lineStyle: vi.fn().mockReturnThis(),
        setDepth: vi.fn().mockReturnThis(),
        setPosition: vi.fn().mockReturnThis(),
        setVisible: vi.fn().mockReturnThis(),
        clear: vi.fn(),
        destroy: vi.fn(),
      })),
    },
    tweens: {
      add: vi.fn((cfg: any) => {
        tweens.push({ targets: cfg.targets, duration: cfg.duration });
        return { remove: vi.fn(), stop: vi.fn() };
      }),
    },
    time: {
      delayedCall: vi.fn((delay: number, cb: () => void) => {
        const timer = { delay, cb, remove: vi.fn() };
        timers.push(timer);
        return timer as never;
      }),
    },
  } as any;
  return { scene, timers, texts, tweens };
}

function makeAvatar(scene: any) {
  return new Avatar(scene, 'p1', 'Tester', { ...DEFAULT_APPEARANCE }, 10, 20, true);
}

describe('Task 46 — emote auto-dismiss', () => {
  beforeEach(() => {
    (globalThis as any).useUiState = undefined;
  });

  it('schedules a dismissal after EMOTE_LINGER_MS and frees the emote', () => {
    const { scene, timers, tweens } = mockScene();
    const avatar = makeAvatar(scene);
    avatar.showEmote('shock');
    expect(avatar.emote).not.toBeNull();

    const call = timers.at(-1)!;
    expect(call.delay).toBe(EMOTE_LINGER_MS);

    const icon = avatar.emote;
    call.cb();
    expect(avatar.emote).toBeNull();
    // The icon fades out (not an instant pop): a fade tween owns the dismissed art.
    expect(tweens.some((t) => t.duration === 260 && t.targets === icon)).toBe(true);
  });

  it('cancels the previous timer and fade when a new emote starts', () => {
    const { scene, timers } = mockScene();
    const avatar = makeAvatar(scene);
    avatar.showEmote('shock');
    const first = timers.at(-1)!;
    avatar.showEmote('laugh');
    expect(first.remove).toHaveBeenCalled();
    expect(timers.filter((t) => !t.remove.mock.calls.length).length).toBe(1);
  });

  it('shows nothing for an empty emote and cleans up on destroy', () => {
    const { scene, timers } = mockScene();
    const avatar = makeAvatar(scene);
    avatar.showEmote('shock');
    avatar.showEmote('');
    expect(avatar.emote).toBeNull();
    avatar.showEmote('laugh');
    const { container } = avatar as any;
    avatar.destroy();
    expect(timers.every((t) => t.remove.mock.calls.length > 0)).toBe(true);
    // The face hangs on the container and goes with it.
    expect(container.destroy).toHaveBeenCalled();
  });
});
