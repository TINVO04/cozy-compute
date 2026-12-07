import type { Client } from '@colyseus/core';
import {
  DEFAULT_APPEARANCE,
  FARM_COLS,
  FARM_HEIGHT,
  FARM_ROWS,
  FARM_WIDTH,
  getFarmPlotRect,
  type WeatherTelemetry,
} from '@cozy/game-data';
import type { Redis } from 'ioredis';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { BaseRoom, setDeps, type WorldSpec } from './base.js';
import { FarmRoom } from './farm.js';
import { PlayerState, RoomState } from '../schema.js';
import type { ApiClient } from '../api.js';

type Handler = (client: Client, payload: unknown) => void;

interface FarmRoomInternal {
  world(): WorldSpec;
  presenceKey(): string;
  sessionPermissions: Map<string, { userId: string; isOwner: boolean }>;
}

describe('authoritative FarmRoom', () => {
  let room: FarmRoom;
  let handlers: Map<string, Handler>;
  let ownerClient: Client;
  let guestClient: Client;
  let mockApi: { farmAccess: ReturnType<typeof vi.fn>; session: ReturnType<typeof vi.fn> };

  const send = (type: string, client: Client, data: unknown = {}) => {
    const handler = handlers.get(type);
    if (handler) handler(client, data);
  };

  const placeNearPlot = (sessionId: string, plotIndex: number) => {
    const r = getFarmPlotRect(plotIndex);
    const p = room.state.players.get(sessionId)!;
    p.x = r.x + r.w / 2;
    p.y = r.y + r.h / 2;
  };

  beforeEach(() => {
    handlers = new Map();
    vi.spyOn(BaseRoom.prototype as unknown as { setup(): void }, 'setup').mockImplementation(() => undefined);
    vi.spyOn(BaseRoom.prototype as unknown as { tick(dt: number): void }, 'tick').mockImplementation(
      () => undefined,
    );

    mockApi = {
      farmAccess: vi.fn(),
      session: vi.fn(),
    };
    setDeps({
      api: mockApi as unknown as ApiClient,
      redis: { hset: vi.fn(), hdel: vi.fn() } as unknown as Redis,
    });

    room = new FarmRoom();
    room.setState(new RoomState());
    vi.spyOn(room, 'onMessage').mockImplementation((type, callback) => {
      handlers.set(String(type), callback as Handler);
      return room;
    });

    const createMockClient = (sessionId: string) =>
      ({
        sessionId,
        send: vi.fn(),
        enqueueRaw: vi.fn(),
      }) as unknown as Client;

    ownerClient = createMockClient('sess_owner');
    guestClient = createMockClient('sess_guest');
    room.clients.push(ownerClient, guestClient);

    vi.spyOn(room, 'broadcast').mockImplementation(() => true);

    const pOwner = new PlayerState();
    pOwner.userId = 'user_owner';
    pOwner.name = 'Chủ Trại';
    room.state.players.set('sess_owner', pOwner);

    const pGuest = new PlayerState();
    pGuest.userId = 'user_guest';
    pGuest.name = 'Khách Viếng Thăm';
    room.state.players.set('sess_guest', pGuest);

    room.onCreate({ ownerId: 'user_owner' });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('configures expanded 64x44 world spec matching FARM specifications', () => {
    const world = (room as unknown as FarmRoomInternal).world();
    expect(world.width).toBe(FARM_COLS * 32);
    expect(world.height).toBe(FARM_ROWS * 32);
    expect(world.width).toBe(FARM_WIDTH);
    expect(world.height).toBe(FARM_HEIGHT);
    expect(world.blockers.length).toBeGreaterThan(0);
    expect(world.spawn).toBeDefined();
    expect((room as unknown as FarmRoomInternal).presenceKey()).toBe('farm:user_owner');
    expect(room.state.kind).toBe('farm');
  });

  it('allows owner access, grants session-keyed privileges, and updates owner room label', async () => {
    vi.spyOn(BaseRoom.prototype, 'onAuth').mockResolvedValue({
      userId: 'user_owner',
      role: 'player',
      displayName: 'Chủ Trại',
      statusText: '',
      fame: 10,
      appearance: DEFAULT_APPEARANCE,
      muted: [],
    });
    mockApi.farmAccess.mockResolvedValue({ allowed: true, isOwner: true, ownerName: 'Bảo' });

    const session = await room.onAuth(ownerClient, { ownerId: 'user_owner' });
    expect(session.userId).toBe('user_owner');
    expect(room.isClientOwner('sess_owner')).toBe(true);
    expect(room.state.label).toBe('Trang Trại Bảo');
  });

  it('verifies visitor access with token and sets guest permissions', async () => {
    vi.spyOn(BaseRoom.prototype, 'onAuth').mockResolvedValue({
      userId: 'user_guest',
      role: 'player',
      displayName: 'Khách Viếng Thăm',
      statusText: '',
      fame: 0,
      appearance: DEFAULT_APPEARANCE,
      muted: [],
    });
    mockApi.farmAccess.mockResolvedValue({ allowed: true, isOwner: false });

    const session = await room.onAuth(guestClient, { ownerId: 'user_owner', farmToken: 'valid-token' });
    expect(session.userId).toBe('user_guest');
    expect(room.isClientOwner('sess_guest')).toBe(false);
  });

  it('rejects visitor if access is denied by api', async () => {
    vi.spyOn(BaseRoom.prototype, 'onAuth').mockResolvedValue({
      userId: 'user_stranger',
      role: 'player',
      displayName: 'Kẻ Lạ',
      statusText: '',
      fame: 0,
      appearance: DEFAULT_APPEARANCE,
      muted: [],
    });
    mockApi.farmAccess.mockResolvedValue({ allowed: false, isOwner: false });

    await expect(room.onAuth(guestClient, { ownerId: 'user_owner', farmToken: 'bad-token' })).rejects.toThrow(
      'Mật khẩu trang trại không chính xác hoặc trang trại đang riêng tư.',
    );
  });

  it('retains owner permission across unconsented reconnection grace window and clears on actual leave', async () => {
    (room as unknown as FarmRoomInternal).sessionPermissions.set('sess_owner', {
      userId: 'user_owner',
      isOwner: true,
    });

    // Simulate BaseRoom.onLeave reconnecting (player stays in state.players)
    const baseLeave = vi.spyOn(BaseRoom.prototype, 'onLeave').mockResolvedValue(undefined);
    await room.onLeave(ownerClient, false);
    expect(room.isClientOwner('sess_owner')).toBe(true);

    // Simulate permanent leave (player removed from state.players)
    baseLeave.mockImplementation(async (client) => {
      room.state.players.delete(client.sessionId);
    });
    await room.onLeave(ownerClient, true);
    expect(room.isClientOwner('sess_owner')).toBe(false);
  });

  it('allows both owner and guest to water nearby crops across all 60 plots (collaborative co-op)', () => {
    const broadcastSpy = vi.spyOn(room, 'broadcast');
    placeNearPlot('sess_guest', 2);
    placeNearPlot('sess_owner', 55); // Greenhouse plot!

    send('farm:water', guestClient, { plotIndex: 2 });
    expect(broadcastSpy).toHaveBeenCalledWith(
      'farm:plot_watered',
      expect.objectContaining({
        plotIndex: 2,
        wateredBy: 'sess_guest',
        userId: 'user_guest',
      }),
    );

    send('farm:water', ownerClient, { plotIndex: 55 });
    expect(broadcastSpy).toHaveBeenCalledWith(
      'farm:plot_watered',
      expect.objectContaining({
        plotIndex: 55,
        wateredBy: 'sess_owner',
        userId: 'user_owner',
      }),
    );
  });

  it('blocks cross-map spoofed water/harvest actions and rate-limits rapid spam', () => {
    const broadcastSpy = vi.spyOn(room, 'broadcast');
    (room as unknown as FarmRoomInternal).sessionPermissions.set('sess_owner', {
      userId: 'user_owner',
      isOwner: true,
    });

    // Owner stands near West Gate (far from plot 55)
    const pOwner = room.state.players.get('sess_owner')!;
    pOwner.x = 144;
    pOwner.y = 528;

    send('farm:water', ownerClient, { plotIndex: 55 });
    expect(broadcastSpy).not.toHaveBeenCalledWith('farm:plot_watered', expect.anything());
    expect(ownerClient.send).toHaveBeenCalledWith('notice', expect.objectContaining({ kind: 'warning' }));

    // Move guest next to plot 0 and send 7 rapid water packets (rate limit = 5/sec)
    placeNearPlot('sess_guest', 0);
    broadcastSpy.mockClear();
    for (let i = 0; i < 7; i++) {
      send('farm:water', guestClient, { plotIndex: 0 });
    }
    const waterCalls = broadcastSpy.mock.calls.filter(([evt]) => evt === 'farm:plot_watered');
    expect(waterCalls.length).toBe(5);
  });

  it('allows owner to harvest nearby plot but forbids guest from harvesting (anti-theft)', () => {
    const broadcastSpy = vi.spyOn(room, 'broadcast');
    (room as unknown as FarmRoomInternal).sessionPermissions.set('sess_owner', {
      userId: 'user_owner',
      isOwner: true,
    });
    (room as unknown as FarmRoomInternal).sessionPermissions.set('sess_guest', {
      userId: 'user_guest',
      isOwner: false,
    });

    placeNearPlot('sess_guest', 1);
    placeNearPlot('sess_owner', 1);

    send('farm:harvest', guestClient, { plotIndex: 1 });
    expect(guestClient.send).toHaveBeenCalledWith('notice', {
      kind: 'error',
      text: 'Khách không được phép thu hoạch nông sản của chủ trại!',
    });
    expect(broadcastSpy).not.toHaveBeenCalledWith('farm:plot_harvested', expect.anything());

    send('farm:harvest', ownerClient, { plotIndex: 1 });
    expect(broadcastSpy).toHaveBeenCalledWith(
      'farm:plot_harvested',
      expect.objectContaining({
        plotIndex: 1,
        harvestedBy: 'user_owner',
      }),
    );
  });

  it('broadcasts authoritative Redis farm deltas and live weather buffs', () => {
    const broadcastSpy = vi.spyOn(room, 'broadcast');

    room.handleFarmDelta({
      ownerId: 'user_owner',
      actorId: 'user_owner',
      kind: 'artisan',
      stationId: 'grain_mill',
      updatedAt: 123456,
    });
    expect(broadcastSpy).toHaveBeenCalledWith(
      'farm:state_delta',
      expect.objectContaining({
        ownerId: 'user_owner',
        kind: 'artisan',
        stationId: 'grain_mill',
      }),
    );
    expect(broadcastSpy).toHaveBeenCalledWith(
      'farm:updated',
      expect.objectContaining({
        ownerId: 'user_owner',
        kind: 'artisan',
      }),
    );

    room.setWeather({ condition: 'rain' } as WeatherTelemetry);
    expect(broadcastSpy).toHaveBeenCalledWith(
      'farm:weather_buff',
      expect.objectContaining({
        condition: 'rain',
        autoWatersOutdoor: true,
      }),
    );
  });
});
