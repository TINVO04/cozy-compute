import { afterEach, describe, expect, it, vi } from 'vitest';
import { jitteredPollInterval } from '../lib/cooldown';
import { useUi } from '../lib/store';
import { net } from './net';
import { bindSceneCleanup } from './scene-cleanup';

describe('jitteredPollInterval stability', () => {
  it('returns the same memoized function reference and fixed value across re-renders', () => {
    const fn1 = jitteredPollInterval(30_000);
    const fn2 = jitteredPollInterval(30_000);
    expect(fn1).toBe(fn2);

    const v1 = fn1({ state: { error: null } } as never);
    const v2 = fn2({ state: { error: null } } as never);
    expect(v1).toBe(v2);
    expect(typeof v1).toBe('number');
    expect(v1 as number).toBeGreaterThanOrEqual(25_500);
    expect(v1 as number).toBeLessThanOrEqual(34_500);
  });

  it('uses distinct memoized callbacks for different base intervals or buckets', () => {
    const a = jitteredPollInterval(10_000);
    const b = jitteredPollInterval(20_000);
    const c = jitteredPollInterval(10_000, 'ws:custom');
    expect(a).not.toBe(b);
    expect(a).not.toBe(c);
  });
});

describe('bindSceneCleanup idempotency across Phaser shutdown & destroy', () => {
  it('runs cleanup once on destroy even when game.destroy(true) never emits shutdown', () => {
    const handlers = new Map<string, Set<() => void>>();
    const fakeScene = {
      events: {
        once(event: string, fn: () => void) {
          if (!handlers.has(event)) handlers.set(event, new Set());
          handlers.get(event)!.add(fn);
        },
        off(event: string, fn: () => void) {
          handlers.get(event)?.delete(fn);
        },
      },
    } as unknown as Parameters<typeof bindSceneCleanup>[0];

    const cleanup = vi.fn();
    bindSceneCleanup(fakeScene, cleanup);

    expect(handlers.get('shutdown')?.size).toBe(1);
    expect(handlers.get('destroy')?.size).toBe(1);

    // Simulate Phaser game.destroy(true): only 'destroy' fires
    for (const fn of [...(handlers.get('destroy') ?? [])]) fn();
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(handlers.get('shutdown')?.size).toBe(0);

    // Late shutdown firing afterwards must be a no-op
    for (const fn of [...(handlers.get('shutdown') ?? [])]) fn();
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it('runs cleanup once when shutdown fires before destroy', () => {
    const handlers = new Map<string, Set<() => void>>();
    const fakeScene = {
      events: {
        once(event: string, fn: () => void) {
          if (!handlers.has(event)) handlers.set(event, new Set());
          handlers.get(event)!.add(fn);
        },
        off(event: string, fn: () => void) {
          handlers.get(event)?.delete(fn);
        },
      },
    } as unknown as Parameters<typeof bindSceneCleanup>[0];

    const cleanup = vi.fn();
    bindSceneCleanup(fakeScene, cleanup);

    for (const fn of [...(handlers.get('shutdown') ?? [])]) fn();
    for (const fn of [...(handlers.get('destroy') ?? [])]) fn();
    expect(cleanup).toHaveBeenCalledTimes(1);
  });
});

describe('net disconnect -> goTownFresh resilience (Admin return fix)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not deadlock queue when old room.leave() never resolves and force-closes socket', async () => {
    const wsClose = vi.fn();
    const hangingRoom = {
      leave: vi.fn(() => new Promise<void>(() => {})),
      connection: { transport: { ws: { readyState: 1, close: wsClose } } },
      removeAllListeners: vi.fn(),
    };
    const netAny = net as unknown as {
      room: unknown;
      leaveRoomSafely: (room: unknown) => Promise<void>;
    };

    vi.useFakeTimers();
    try {
      const p = netAny.leaveRoomSafely(hangingRoom);
      await vi.advanceTimersByTimeAsync(1300);
      await p;
    } finally {
      vi.useRealTimers();
    }

    expect(hangingRoom.leave).toHaveBeenCalledWith(true);
    expect(wsClose).toHaveBeenCalledTimes(1);
  });

  it('goTownFresh clears stale non-town UI state and resets closedByUs after disconnect()', async () => {
    useUi.setState({
      room: { kind: 'cave', label: 'Hang Ngọc' },
      panel: 'backpack',
      activity: 'fishing',
      zone: 'pier',
    });

    const netAny = net as unknown as {
      closedByUs: boolean;
      doConnect: (...args: unknown[]) => Promise<void>;
    };
    const doConnectSpy = vi.spyOn(netAny, 'doConnect').mockResolvedValue(undefined);

    net.disconnect();
    // Returning from /admin calls goTownFresh() immediately while disconnect queue settles
    const done = net.goTownFresh();
    await done;

    expect(netAny.closedByUs).toBe(false);
    expect(useUi.getState().room.kind).toBe('town');
    expect(useUi.getState().panel).toBeNull();
    expect(useUi.getState().activity).toBeNull();
    expect(useUi.getState().zone).toBeNull();
    expect(doConnectSpy).toHaveBeenCalledTimes(1);
  });
});
