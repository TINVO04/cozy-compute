import type { Client } from '@colyseus/core';
import { DEFAULT_APPEARANCE } from '@cozy/game-data';
import type { Redis } from 'ioredis';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ApiClient } from '../api.js';
import { RoomState } from '../schema.js';
import { BaseRoom, setDeps, getDeps } from './base.js';
import { FarmRoom } from './farm.js';
import { ShowroomRoom } from './showroom.js';
import { TownRoom } from './town.js';

let room: TownRoom;
let client: Client;
let fine: ReturnType<typeof vi.fn>;
let handlers: Map<string, (client: Client, payload: unknown) => void>;
const tick = () => (room as unknown as { tick(dt: number): void }).tick(50);
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(15000);
  fine = vi.fn().mockResolvedValue({ charged: 80, coin: 220 });
  setDeps({
    api: {
      trafficFine: fine,
      session: vi.fn().mockResolvedValue({
        userId: 'player',
        role: 'player',
        displayName: 'Driver',
        statusText: '',
        fame: 0,
        appearance: { ...DEFAULT_APPEARANCE, vehicle: 'car_mint' },
        muted: [],
      }),
    } as unknown as ApiClient,
    redis: {
      get: vi.fn().mockResolvedValue(null),
      getdel: vi.fn().mockResolvedValue(null),
      set: vi.fn().mockResolvedValue('OK'),
      hset: vi.fn(),
      hdel: vi.fn(),
    } as unknown as Redis,
  });
  vi.spyOn(BaseRoom.prototype as unknown as { setup(): void }, 'setup').mockImplementation(() => undefined);
  room = new TownRoom();
  room.setState(new RoomState());
  handlers = new Map();
  vi.spyOn(room, 'onMessage').mockImplementation((type, handler) => {
    handlers.set(String(type), handler);
    return room;
  });
  room.onCreate();
  client = { sessionId: 'driver', send: vi.fn(), enqueueRaw: vi.fn() } as unknown as Client;
  room.clients.push(client);
  room.onJoin(
    client,
    {},
    {
      userId: 'player',
      role: 'player',
      displayName: 'Driver',
      statusText: '',
      fame: 0,
      appearance: { ...DEFAULT_APPEARANCE, vehicle: 'car_mint' },
      muted: [],
    },
  );
  const p = room.state.players.get(client.sessionId)!;
  room.trafficEnforcementEnabled = true;
  p.x = 320;
  p.y = 352;
});
afterEach(() => {
  room.onDispose();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
it('mounts only server-owned cars on roads and clears driving when equipment changes', () => {
  const p = room.state.players.get('driver')!;
  handlers.get('vehicle:toggle')!(client, { vehicle: 'car_sunset', speed: 99999 });
  expect(p.vehicle).toBe('car_mint');
  room.updateAppearance('player', DEFAULT_APPEARANCE);
  expect(p.vehicle).toBe('');
  handlers.get('vehicle:toggle')!(client, { vehicle: 'car_sunset' });
  expect(p.vehicle).toBe('');
  room.updateAppearance('player', { ...DEFAULT_APPEARANCE, vehicle: 'car_sunset' });
  p.x = 700;
  p.y = 600;
  handlers.get('vehicle:toggle')!(client, {});
  expect(p.vehicle).toBe('');
});
it('gets up from the ground to drive, but never drives out of a stall', () => {
  const p = room.state.players.get('driver')!;
  Object.assign(p, { sitting: true, chair: true });
  handlers.get('vehicle:toggle')!(client, {});
  expect(p).toMatchObject({ vehicle: '', sitting: true });
  p.chair = false;
  handlers.get('vehicle:toggle')!(client, {});
  expect(p).toMatchObject({ vehicle: 'car_mint', sitting: false });
});
it('issues one red-light ticket, dismounts and retries the same ticket after API failure', async () => {
  const p = room.state.players.get('driver')!;
  handlers.get('vehicle:toggle')!(client, {});
  fine.mockRejectedValueOnce(new Error('offline'));
  p.x = 330;
  tick();
  await Promise.resolve();
  expect(p.vehicle).toBe('');
  expect(fine).toHaveBeenCalledTimes(1);
  handlers.get('vehicle:toggle')!(client, {});
  expect(p.vehicle).toBe('');
  const first = fine.mock.calls[0];
  vi.setSystemTime(18000);
  tick();
  await Promise.resolve();
  expect(fine).toHaveBeenCalledTimes(2);
  expect(fine.mock.calls[1]).toEqual(first);
  expect(client.send).toHaveBeenCalledWith(
    'traffic:fine',
    expect.objectContaining({ violation: 'red_light', charged: 80 }),
  );
  tick();
  expect(fine).toHaveBeenCalledTimes(2);
});
it('pedestrians cross red lights without a fine', () => {
  const p = room.state.players.get('driver')!;
  p.x = 330;
  tick();
  expect(fine).not.toHaveBeenCalled();
});
it('only grants showroom entry at the physical garage door and dismounts the driver', async () => {
  await handlers.get('showroom:enter')!(client, {});
  expect(getDeps().redis.set).not.toHaveBeenCalled();
  const p = room.state.players.get('driver')!;
  p.x = 624;
  p.y = 824;
  p.vehicle = 'car_mint';
  await handlers.get('showroom:enter')!(client, {});
  expect(getDeps().redis.set).toHaveBeenCalledWith('showroom:entry:player', '1', 'EX', 30);
  expect(p.vehicle).toBe('');
  expect(client.send).toHaveBeenCalledWith('showroom:travel', {});
});
it('rejects direct showroom joins without a server entry pass', async () => {
  const showroom = new ShowroomRoom();
  showroom.setState(new RoomState());
  showroom.onCreate();
  await expect(ShowroomRoom.onAuth('', { token: 'test' })).rejects.toThrow('Gara Bạc Hà');
  vi.mocked(getDeps().redis.getdel).mockResolvedValueOnce('1');
  const authed = await ShowroomRoom.onAuth('', { token: 'test' });
  expect(authed).toMatchObject({ userId: 'player' });
  const showroomClient = { sessionId: 'visitor', send: vi.fn() } as unknown as Client;
  showroom.onJoin(showroomClient, {}, authed);
  expect(showroom.state.players.get('visitor')?.userId).toBe('player');
  await expect(ShowroomRoom.onAuth('', { token: 'test' })).rejects.toThrow();
});
it.each([
  ['bicycle_sky', 195],
  ['motorcycle_coral', 270],
  ['motorcycle_ducati', 310],
  ['car_mercedes', 285],
  ['car_lamborghini', 340],
] as const)('%s mounts at its server speed and obeys traffic lights', async (id, speed) => {
  const p = room.state.players.get('driver')!;
  room.updateAppearance('player', { ...DEFAULT_APPEARANCE, vehicle: id });
  handlers.get('vehicle:toggle')!(client, { speed: 99999 });
  expect(p.vehicle).toBe(id);
  expect(
    (
      room as unknown as {
        playerSpeedFor(d: object, player: { vehicle: string; x: number; y: number }): number;
      }
    ).playerSpeedFor({}, p),
  ).toBe(speed);
  p.x = 330;
  tick();
  await Promise.resolve();
  expect(p.vehicle).toBe('');
  expect(fine).toHaveBeenCalledWith('player', expect.any(String), 'red_light');
});

it('allows driving without tickets and mounts anywhere when traffic enforcement is disabled', async () => {
  room.trafficEnforcementEnabled = false;
  const p = room.state.players.get('driver')!;
  p.x = 700; // off road
  p.y = 600;
  handlers.get('vehicle:toggle')!(client, {});
  expect(p.vehicle).toBe('car_mint');
  p.x = 330; // red light crossing
  tick();
  await Promise.resolve();
  expect(p.vehicle).toBe('car_mint');
  expect(fine).not.toHaveBeenCalled();
});

it('supports mounting and vehicle speed in FarmRoom', async () => {
  const farmRoom = new FarmRoom();
  farmRoom.setState(new RoomState());
  const farmHandlers = new Map<string, (client: Client, payload: unknown) => void>();
  vi.spyOn(farmRoom, 'onMessage').mockImplementation((type, handler) => {
    farmHandlers.set(String(type), handler);
    return farmRoom;
  });
  await farmRoom.onCreate({ ownerId: 'player' });
  const farmClient = { sessionId: 'farm-driver', send: vi.fn() } as unknown as Client;
  farmRoom.onJoin(
    farmClient,
    { vehicle: 'car_mint' },
    {
      userId: 'player',
      role: 'player',
      displayName: 'Farmer',
      statusText: '',
      fame: 0,
      appearance: { ...DEFAULT_APPEARANCE, vehicle: 'car_mint' },
      muted: [],
    },
  );
  const fp = farmRoom.state.players.get('farm-driver')!;
  expect(fp.vehicle).toBe('car_mint');
  expect(
    (
      farmRoom as unknown as {
        playerSpeedFor(d: object, player: { vehicle: string; x: number; y: number }): number;
      }
    ).playerSpeedFor({}, fp),
  ).toBe(240);
  farmHandlers.get('vehicle:toggle')!(farmClient, {});
  expect(fp.vehicle).toBe('');
});

it('preserves vehicle when joining TownRoom with vehicle options from another map', () => {
  const townClient = { sessionId: 'returning-driver', send: vi.fn() } as unknown as Client;
  room.onJoin(
    townClient,
    { vehicle: 'car_mint' },
    {
      userId: 'player2',
      role: 'player',
      displayName: 'Returning Driver',
      statusText: '',
      fame: 0,
      appearance: { ...DEFAULT_APPEARANCE, vehicle: 'car_mint' },
      muted: [],
    },
  );
  const rp = room.state.players.get('returning-driver')!;
  expect(rp.vehicle).toBe('car_mint');
});
