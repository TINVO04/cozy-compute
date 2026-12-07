import type { Client } from '@colyseus/core';
import {
  DEFAULT_APPEARANCE,
  FARM_SPAWN,
  FARM_VALLEY_COLS,
  FARM_VALLEY_HEIGHT,
  FARM_VALLEY_PLOT_START,
  FARM_VALLEY_RETURN_SPAWN,
  FARM_VALLEY_ROWS,
  FARM_VALLEY_SPAWN,
  FARM_VALLEY_WIDTH,
  PLAYER_SPEED,
  TRACTOR_SPEED_PX,
  getFarmValleyPlotRect,
  type WeatherTelemetry,
} from '@cozy/game-data';
import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../api.js';
import { RoomState, type PlayerState } from '../schema.js';
import { WS_CLOSE } from '../security/config.js';
import { BaseRoom, setDeps, type WorldSpec } from './base.js';
import { portalTicketRedisKey, type FarmSession } from './farm-base.js';
import { FarmValleyRoom } from './farm-valley.js';
import { FarmRoom } from './farm.js';

type Handler = (client: Client, payload: unknown) => void | Promise<void>;

interface ValleyRoomInternal {
  world(): WorldSpec;
  presenceKey(): string;
  sessionPermissions: Map<string, { userId: string; isOwner: boolean }>;
  playerSpeedFor(d: unknown, p: PlayerState): number;
}

describe('authoritative FarmValleyRoom, Portal Anti-Teleport & Live Tractor Sync', () => {
  let valley: FarmValleyRoom;
  let handlers: Map<string, Handler>;
  let ownerClient: Client;
  let guestClient: Client;
  let kv: Map<string, string>;
  let mockApi: {
    farmAccess: ReturnType<typeof vi.fn>;
    session: ReturnType<typeof vi.fn>;
    reportSecurityEvent: ReturnType<typeof vi.fn>;
  };

  const send = async (type: string, client: Client, data: unknown = {}) => {
    const handler = handlers.get(type);
    if (handler) await handler(client, data);
  };

  const placeNearValleyPlot = (sessionId: string, plotIndex: number) => {
    const r = getFarmValleyPlotRect(plotIndex);
    const p = valley.state.players.get(sessionId)!;
    p.x = r.x + r.w / 2;
    p.y = r.y + r.h / 2;
  };

  beforeEach(() => {
    handlers = new Map();
    kv = new Map();
    vi.spyOn(BaseRoom.prototype as unknown as { setup(): void }, 'setup').mockImplementation(() => undefined);
    vi.spyOn(BaseRoom.prototype as unknown as { tick(dt: number): void }, 'tick').mockImplementation(
      () => undefined,
    );

    mockApi = {
      farmAccess: vi
        .fn()
        .mockResolvedValue({ allowed: true, isOwner: true, ownerName: 'Bảo', tractorTier: 2 }),
      session: vi.fn(),
      reportSecurityEvent: vi.fn().mockResolvedValue({ ok: true }),
    };
    setDeps({
      api: mockApi as unknown as ApiClient,
      redis: {
        get: vi.fn(async (k: string) => kv.get(k) ?? null),
        getdel: vi.fn(async (k: string) => {
          const val = kv.get(k) ?? null;
          kv.delete(k);
          return val;
        }),
        set: vi.fn(async (k: string, v: string) => {
          kv.set(k, v);
          return 'OK';
        }),
        hset: vi.fn(async () => 1),
        hdel: vi.fn(async () => 1),
      } as unknown as Redis,
    });

    valley = new FarmValleyRoom();
    valley.setState(new RoomState());
    vi.spyOn(valley, 'onMessage').mockImplementation((type, callback) => {
      handlers.set(String(type), callback as Handler);
      return valley;
    });
    vi.spyOn(valley, 'broadcast').mockImplementation(() => true);

    const makeClient = (sessionId: string) =>
      ({
        sessionId,
        send: vi.fn(),
        leave: vi.fn(),
        enqueueRaw: vi.fn(),
      }) as unknown as Client;

    ownerClient = makeClient('sess_owner');
    guestClient = makeClient('sess_guest');
    valley.clients.push(ownerClient, guestClient);

    valley.onCreate({ ownerId: 'user_owner' });

    valley.onJoin(
      ownerClient,
      {},
      {
        userId: 'user_owner',
        role: 'player',
        displayName: 'Chủ Trại',
        statusText: '',
        fame: 10,
        appearance: { ...DEFAULT_APPEARANCE },
        muted: [],
        farmAccess: { allowed: true, isOwner: true, ownerName: 'Bảo', tractorTier: 2 },
      },
    );
    valley.onJoin(
      guestClient,
      {},
      {
        userId: 'user_guest',
        role: 'player',
        displayName: 'Khách',
        statusText: '',
        fame: 0,
        appearance: { ...DEFAULT_APPEARANCE },
        muted: [],
        farmAccess: { allowed: true, isOwner: false, ownerName: 'Bảo', tractorTier: 2 },
      },
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('configures 56x40 Flower Valley world spec, presence key, and label', () => {
    const world = (valley as unknown as ValleyRoomInternal).world();
    expect(world.width).toBe(FARM_VALLEY_COLS * 32);
    expect(world.height).toBe(FARM_VALLEY_ROWS * 32);
    expect(world.width).toBe(FARM_VALLEY_WIDTH);
    expect(world.height).toBe(FARM_VALLEY_HEIGHT);
    expect(world.spawn).toEqual(FARM_VALLEY_SPAWN);
    expect(world.blockers.length).toBeGreaterThan(0);
    expect((valley as unknown as ValleyRoomInternal).presenceKey()).toBe('farm_valley:user_owner');
    expect(valley.state.kind).toBe('farm_valley');
    expect(valley.state.label).toBe('Thung Lũng Hoa Bảo');
  });

  it('scopes water/harvest strictly to valley plots 60..75 and blocks guest theft', async () => {
    const broadcastSpy = vi.spyOn(valley, 'broadcast');
    placeNearValleyPlot('sess_guest', FARM_VALLEY_PLOT_START);
    placeNearValleyPlot('sess_owner', FARM_VALLEY_PLOT_START);

    // Main farm plot index 0 is silently ignored inside FarmValleyRoom
    await send('farm:water', guestClient, { plotIndex: 0 });
    expect(broadcastSpy).not.toHaveBeenCalledWith('farm:plot_watered', expect.anything());

    // Valley plot 60 co-op watering succeeds
    await send('farm:water', guestClient, { plotIndex: FARM_VALLEY_PLOT_START });
    expect(broadcastSpy).toHaveBeenCalledWith(
      'farm:plot_watered',
      expect.objectContaining({ plotIndex: FARM_VALLEY_PLOT_START, userId: 'user_guest' }),
    );

    // Guest harvest on valley plot 60 is blocked (anti-theft)
    await send('farm:harvest', guestClient, { plotIndex: FARM_VALLEY_PLOT_START });
    expect(guestClient.send).toHaveBeenCalledWith('notice', expect.objectContaining({ kind: 'error' }));
    expect(broadcastSpy).not.toHaveBeenCalledWith('farm:plot_harvested', expect.anything());

    // Owner harvest on valley plot 60 succeeds
    await send('farm:harvest', ownerClient, { plotIndex: FARM_VALLEY_PLOT_START });
    expect(broadcastSpy).toHaveBeenCalledWith(
      'farm:plot_harvested',
      expect.objectContaining({ plotIndex: FARM_VALLEY_PLOT_START, harvestedBy: 'user_owner' }),
    );
  });

  it('enforces owner-only Tractor mount, clamped Tractor speed, live tier upgrade, and mode validation', async () => {
    const pOwner = valley.state.players.get('sess_owner')!;
    const pGuest = valley.state.players.get('sess_guest')!;

    // Guest cannot mount owner's tractor
    await send('tractor:toggle', guestClient, {});
    expect(pGuest.isDrivingTractor).toBe(false);
    expect(guestClient.send).toHaveBeenCalledWith('notice', expect.objectContaining({ kind: 'error' }));

    // Owner mounts Lv2 tractor -> auto-clears street vehicle, clamps speed to TRACTOR_SPEED_PX[2]
    pOwner.vehicle = 'bike';
    await send('tractor:toggle', ownerClient, {});
    expect(pOwner.isDrivingTractor).toBe(true);
    expect(pOwner.tractorTier).toBe(2);
    expect(pOwner.vehicle).toBe('');
    expect(pOwner.speed).toBe(TRACTOR_SPEED_PX[2]);
    expect(ownerClient.send).toHaveBeenCalledWith(
      'tractor:state',
      expect.objectContaining({ isDrivingTractor: true, tractorTier: 2 }),
    );

    // Valid tractor:mode updates state; invalid mode ignored
    await send('tractor:mode', ownerClient, { mode: 'harvest' });
    expect(pOwner.tractorMode).toBe('harvest');
    await send('tractor:mode', ownerClient, { mode: 'nuke_all' });
    expect(pOwner.tractorMode).toBe('harvest');

    // Live Redis tractor upgrade delta bumps active mounted tractor to Lv3 & speed 235
    valley.handleFarmDelta({ ownerId: 'user_owner', kind: 'tractor', tractorTier: 3 });
    expect(pOwner.tractorTier).toBe(3);
    expect(pOwner.speed).toBe(TRACTOR_SPEED_PX[3]);

    // Dismount resets speed to PLAYER_SPEED
    await send('tractor:toggle', ownerClient, {});
    expect(pOwner.isDrivingTractor).toBe(false);
    expect(pOwner.tractorTier).toBe(0);
    expect(pOwner.speed).toBe(PLAYER_SPEED);
  });

  it('immediately evicts unauthorized guests on privacy/settings delta and broadcasts live weather', async () => {
    mockApi.farmAccess.mockResolvedValue({ allowed: false, isOwner: false });
    valley.handleFarmDelta({ ownerId: 'user_owner', kind: 'settings' });
    await Promise.resolve();
    await Promise.resolve();

    expect(guestClient.leave).toHaveBeenCalledWith(WS_CLOSE.BLOCKED, 'Farm access revoked');
    expect(ownerClient.leave).not.toHaveBeenCalled();

    const broadcastSpy = vi.spyOn(valley, 'broadcast');
    valley.setWeather({ condition: 'rain' } as WeatherTelemetry);
    expect(broadcastSpy).toHaveBeenCalledWith(
      'farm:weather_buff',
      expect.objectContaining({ condition: 'rain', autoWatersOutdoor: true }),
    );
  });

  it('enforces server-signed anti-teleport portal handoff and preserves Tractor mount across farm <-> farm_valley', async () => {
    // Mount tractor in Valley and request return portal to Main Farm
    await send('tractor:toggle', ownerClient, {});
    await send('tractor:mode', ownerClient, { mode: 'water' });
    await send('farm:portal_main', ownerClient, {});

    expect(ownerClient.send).toHaveBeenCalledWith('farm:travel_main', {
      ownerId: 'user_owner',
      from: 'farm_valley',
    });
    expect(kv.has(portalTicketRedisKey('user_owner'))).toBe(true);

    // Join Main FarmRoom with server-verified ticket -> lands at FARM_VALLEY_RETURN_SPAWN & stays mounted!
    mockApi.farmAccess.mockResolvedValue({ allowed: true, isOwner: true, ownerName: 'Bảo', tractorTier: 2 });
    const mainFarm = new FarmRoom();
    mainFarm.setState(new RoomState());
    vi.spyOn(mainFarm, 'onMessage').mockImplementation(() => mainFarm);
    vi.spyOn(mainFarm, 'broadcast').mockImplementation(() => true);
    mainFarm.onCreate({ ownerId: 'user_owner' });

    const authed = (await (
      FarmRoom as unknown as {
        authorizeJoin(s: unknown, o: Record<string, unknown>): Promise<FarmSession>;
      }
    ).authorizeJoin(
      {
        userId: 'user_owner',
        role: 'player',
        displayName: 'Chủ Trại',
        statusText: '',
        fame: 10,
        appearance: { ...DEFAULT_APPEARANCE },
        muted: [],
      },
      { ownerId: 'user_owner' },
    )) as FarmSession;

    const mainOwnerClient = { sessionId: 'main_o1', send: vi.fn(), leave: vi.fn() } as unknown as Client;
    mainFarm.clients.push(mainOwnerClient);
    mainFarm.onJoin(mainOwnerClient, { from: 'farm_valley' }, authed);

    const pMain = mainFarm.state.players.get('main_o1')!;
    expect(pMain.x).toBe(FARM_VALLEY_RETURN_SPAWN.x);
    expect(pMain.y).toBe(FARM_VALLEY_RETURN_SPAWN.y);
    expect(pMain.isDrivingTractor).toBe(true);
    expect(pMain.tractorTier).toBe(2);
    expect(pMain.tractorMode).toBe('water');
    // Ticket was consumed via getdel
    expect(kv.has(portalTicketRedisKey('user_owner'))).toBe(false);

    // Spoofed { from: 'farm_valley' } without server ticket spawns at West Gate FARM_SPAWN & logs anti_cheat!
    const cheaterClient = { sessionId: 'main_cheat', send: vi.fn(), leave: vi.fn() } as unknown as Client;
    mainFarm.clients.push(cheaterClient);
    mainFarm.onJoin(
      cheaterClient,
      { from: 'farm_valley' },
      {
        userId: 'user_cheat',
        role: 'player',
        displayName: 'Cheater',
        statusText: '',
        fame: 0,
        appearance: { ...DEFAULT_APPEARANCE },
        muted: [],
        farmAccess: { allowed: true, isOwner: false },
      },
    );
    const pCheat = mainFarm.state.players.get('main_cheat')!;
    expect(pCheat.x).toBe(FARM_SPAWN.x);
    expect(pCheat.y).toBe(FARM_SPAWN.y);
    expect(mockApi.reportSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'anti_cheat', action: 'reject_teleport_spawn', room: 'farm' }),
    );
  });
});
