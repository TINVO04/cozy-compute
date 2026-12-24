import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Client, type Room } from 'colyseus.js';
import { BELLY, DEFAULT_APPEARANCE, MAX_PILES_PER_PLAYER, SPOT_POOP_CHANNEL_MS } from '@cozy/game-data';
import type { Redis } from 'ioredis';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ApiClient } from './api.js';
import { setDeps } from './rooms/base.js';
import { CompanyRoom } from './rooms/company.js';
import type { RoomState } from './schema.js';

/** The clock of the server runs ahead by this much. */
let ahead = 0;
let server: Server;
let ws: string;
let stored: Map<string, string>;
const joined: Room<RoomState>[] = [];
const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

beforeEach(async () => {
  ahead = 0;
  stored = new Map();
  const now = Date.now.bind(Date);
  vi.spyOn(Date, 'now').mockImplementation(() => now() + ahead);
  const key = 'piles:company:vietprodev';
  setDeps({
    api: {
      session: async (token: string) => ({
        userId: token,
        displayName: `Bạn ${token}`,
        role: 'player',
        statusText: '',
        fame: 0,
        appearance: { ...DEFAULT_APPEARANCE },
        muted: [],
      }),
    } as unknown as ApiClient,
    redis: {
      hset: async (k: string, id: string, raw: string) => k === key && stored.set(id, raw),
      hdel: async (k: string, id: string) => k === key && stored.delete(id),
      hgetall: async (k: string) => (k === key ? Object.fromEntries(stored) : {}),
    } as unknown as Redis,
  });
  const http = createServer();
  server = new Server({
    transport: new WebSocketTransport({ server: http }),
    greet: false,
    gracefullyShutdown: false,
  });
  server.define('company', CompanyRoom);
  await server.listen(0, '127.0.0.1');
  ws = `ws://127.0.0.1:${(http.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await Promise.all(joined.splice(0).map((room) => room.leave()));
  await server.gracefullyShutdown(false);
  vi.restoreAllMocks();
});

async function join(token: string) {
  const room = await new Client(ws).joinOrCreate<RoomState>('company', { token });
  room.onMessage('*', () => undefined);
  joined.push(room);
  await expect.poll(() => room.state?.players.get(room.sessionId)).toBeTruthy();
  return room;
}
const piles = (room: Room<RoomState>) => [...room.state.piles.values()];

async function squat(room: Room<RoomState>, held = SPOT_POOP_CHANNEL_MS) {
  room.send('sit', { sitting: true });
  await expect.poll(() => room.state.players.get(room.sessionId)?.sitting).toBe(true);
  ahead += held;
  room.send('poop:pile', {});
  room.send('sit', { sitting: false });
  await expect.poll(() => room.state.players.get(room.sessionId)?.sitting).toBe(false);
}

it('leaves a finished job for everybody to see, with a name on it, until anybody cleans it', async () => {
  const [an, binh] = [await join('an'), await join('binh')];
  await squat(an);
  await expect.poll(() => piles(binh).length).toBe(1);
  expect(piles(binh)[0]).toMatchObject({ userId: 'an', name: 'Bạn an' });
  // It does not go by itself.
  ahead += 24 * 3600_000;
  await settle();
  expect(piles(binh)).toHaveLength(1);

  const told = vi.fn();
  binh.onMessage('poop:cleaned', told);
  const id = [...binh.state.piles.keys()][0];
  binh.send('poop:clean', { id: 'nothing' });
  binh.send('poop:clean', { id });
  binh.send('poop:clean', { id });
  await expect.poll(() => piles(an).length).toBe(0);
  await settle();
  expect(told).toHaveBeenCalledTimes(1);
  expect(told).toHaveBeenCalledWith({ userId: 'an', name: 'Bạn an' });
  expect(stored.size).toBe(0);
});

it('believes only in a pile of somebody who squatted long enough', async () => {
  const an = await join('an');
  an.send('poop:pile', {});
  await squat(an, 0);
  await settle();
  expect(piles(an)).toHaveLength(0);
});

it('makes room for a new pile by taking away the oldest of the same player', async () => {
  const an = await join('an');
  const binh = await join('binh');
  await squat(binh);
  const seen: string[] = [];
  for (let i = 0; i <= MAX_PILES_PER_PLAYER; i++) {
    await squat(an);
    await expect.poll(() => [...an.state.piles.keys()].some((id) => !seen.includes(id))).toBe(true);
    seen.push(...[...an.state.piles.keys()].filter((id) => !seen.includes(id)));
  }
  await settle();
  // Seen in order: that of the other player, then one's own.
  const left = [...an.state.piles.keys()];
  expect(left).toHaveLength(MAX_PILES_PER_PLAYER + 1);
  expect(left).toContain(seen[0]);
  expect(left).not.toContain(seen[1]);
});

it('keeps the pile of a bang like any other, and counts it with them', async () => {
  const an = await join('an');
  await squat(an);
  an.send('belly', { urgent: true });
  await expect.poll(() => an.state.players.get(an.sessionId)?.belly).toBe(BELLY.urgent);
  an.send('poop:boom', {});
  await expect.poll(() => piles(an).length).toBe(2);
  ahead += 24 * 3600_000;
  await settle();
  expect(piles(an)).toHaveLength(2);
  expect([...an.state.piles.keys()].sort()).toEqual([...stored.keys()].sort());

  const squatted = [...an.state.piles.entries()].sort((a, b) => a[1].at - b[1].at)[0]![0];
  for (let i = 2; i <= MAX_PILES_PER_PLAYER; i++) await squat(an);
  await expect.poll(() => an.state.piles.has(squatted)).toBe(false);
  expect(piles(an)).toHaveLength(MAX_PILES_PER_PLAYER);
});

it('still has the piles after everybody has left and the room was closed', async () => {
  const an = await join('an');
  await squat(an);
  await expect.poll(() => stored.size).toBe(1);
  const before = an.roomId;
  await joined.pop()!.leave();
  await settle();
  const binh = await join('binh');
  expect(binh.roomId).not.toBe(before);
  await expect.poll(() => piles(binh).length).toBe(1);
  expect(piles(binh)[0]).toMatchObject({ userId: 'an', name: 'Bạn an' });
});
