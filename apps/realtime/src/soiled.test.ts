import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Client, type Room } from 'colyseus.js';
import {
  BELLY,
  DEFAULT_APPEARANCE,
  PLAYER_SPEED,
  SOILED_SPEED_MULTIPLIER,
  STINK_MS,
  STINK_SPEED_MULTIPLIER,
  TOWN_RESTROOM_HOUSE,
} from '@cozy/game-data';
import type { Redis } from 'ioredis';
import { expect, it, vi } from 'vitest';
import type { ApiClient } from './api.js';
import { setDeps } from './rooms/base.js';
import { CompanyRoom } from './rooms/company.js';
import { TownRoom } from './rooms/town.js';
import { PlayerState, type RoomState } from './schema.js';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Has water everywhere. */
class WetRoom extends CompanyRoom {
  protected override canWash() {
    return true;
  }
}

async function withRoom(
  run: (rooms: Room<RoomState>[], again: () => Promise<Room<RoomState>>) => Promise<void>,
  kind: typeof CompanyRoom = CompanyRoom,
) {
  setDeps({
    api: {
      session: async (token: string) => ({
        userId: token,
        displayName: token,
        role: 'player',
        statusText: '',
        fame: 0,
        appearance: { ...DEFAULT_APPEARANCE },
        muted: [],
      }),
    } as unknown as ApiClient,
    redis: { hset: vi.fn().mockResolvedValue(1), hdel: vi.fn().mockResolvedValue(1) } as unknown as Redis,
  });
  const http = createServer();
  const server = new Server({
    transport: new WebSocketTransport({ server: http }),
    greet: false,
    gracefullyShutdown: false,
  });
  server.define('company', kind);
  const rooms: Room<RoomState>[] = [];
  try {
    await server.listen(0, '127.0.0.1');
    const ws = `ws://127.0.0.1:${(http.address() as AddressInfo).port}`;
    const first = await new Client(ws).joinOrCreate<RoomState>('company', { token: 'sitter' });
    rooms.push(first);
    const peer = await new Client(ws).joinById<RoomState>(first.roomId, { token: 'watcher' });
    rooms.push(peer);
    await expect.poll(() => rooms.every((room) => room.state?.players.size === 2)).toBe(true);
    await run(rooms, async () => {
      await rooms.shift()!.leave();
      const back = await new Client(ws).joinById<RoomState>(first.roomId, { token: 'sitter' });
      rooms.unshift(back);
      return back;
    });
  } finally {
    await Promise.all(rooms.map((room) => room.leave()));
    await server.gracefullyShutdown(false);
  }
}

it('broadcasts soiled pants and applies the 30% speed debuff server-side (Task 36)', async () => {
  await withRoom(async ([sitter, watcher]) => {
    const stateOf = (room: Room<RoomState>, sid: string) => room.state.players.get(sid)!;

    expect(stateOf(sitter!, sitter!.sessionId).soiled).toBe(false);
    await expect.poll(() => stateOf(watcher!, sitter!.sessionId).speed).toBe(PLAYER_SPEED);

    sitter!.send('soiled', { soiled: true });
    // Every client sees the shared flag (so remote clients can draw the stain + skid trail).
    await expect.poll(() => stateOf(watcher!, sitter!.sessionId).soiled).toBe(true);
    // The authoritative speed drops to exactly 70% of the base speed.
    await expect
      .poll(() => stateOf(sitter!, sitter!.sessionId).speed)
      .toBe(PLAYER_SPEED * SOILED_SPEED_MULTIPLIER);

    // Unlike sitting, a movement input must NOT clear it: the accident lasts until a bath.
    sitter!.send('input', { x: 1, y: 0, seq: 1 });
    await wait(150);
    expect(stateOf(sitter!, sitter!.sessionId).soiled).toBe(true);
    expect(stateOf(sitter!, sitter!.sessionId).speed).toBe(PLAYER_SPEED * SOILED_SPEED_MULTIPLIER);

    // Saying so does not make anybody clean, and there is no water in the office.
    sitter!.send('soiled', { soiled: false });
    sitter!.send('wash', {});
    await wait(120);
    expect(stateOf(watcher!, sitter!.sessionId).soiled).toBe(true);

    // Garbage payloads are coerced to a boolean instead of corrupting the shared state.
    sitter!.send('soiled', { soiled: 'yes' });
    await wait(120);
    expect(typeof stateOf(watcher!, sitter!.sessionId).soiled).toBe('boolean');
  });
});

it('halves the speed of whoever went off, through a door too, until they wash', async () => {
  await withRoom(async ([sitter, watcher], again) => {
    const seen = (sid: string) => watcher!.state.players.get(sid);
    sitter!.send('soiled', { soiled: true });
    sitter!.send('belly', { urgent: true });
    await expect.poll(() => seen(sitter!.sessionId)?.belly).toBe(BELLY.urgent);
    sitter!.send('poop:boom', {});
    await expect.poll(() => seen(sitter!.sessionId)?.belly).toBe(BELLY.stinky);
    // The worse of the two counts; they do not add up.
    await expect.poll(() => seen(sitter!.sessionId)?.speed).toBe(PLAYER_SPEED * STINK_SPEED_MULTIPLIER);
    const back = await again();
    await expect.poll(() => seen(back.sessionId)?.belly).toBe(BELLY.stinky);
    expect(seen(back.sessionId)?.speed).toBe(PLAYER_SPEED * STINK_SPEED_MULTIPLIER);
    back.send('soiled', { soiled: true });
    await expect.poll(() => seen(back.sessionId)?.soiled).toBe(true);
    back.send('wash', {});
    await expect.poll(() => seen(back.sessionId)?.speed).toBe(PLAYER_SPEED);
    expect(seen(back.sessionId)).toMatchObject({ belly: BELLY.calm, soiled: false });
  }, WetRoom);
});

it('lets the smell go by itself in the end', async () => {
  await withRoom(async ([sitter, watcher]) => {
    const seen = () => watcher!.state.players.get(sitter!.sessionId);
    sitter!.send('belly', { urgent: true });
    await expect.poll(() => seen()?.belly).toBe(BELLY.urgent);
    sitter!.send('poop:boom', {});
    await expect.poll(() => seen()?.belly).toBe(BELLY.stinky);
    const later = Date.now() + STINK_MS + 100;
    const clock = vi.spyOn(Date, 'now').mockReturnValue(later);
    await expect.poll(() => seen()?.belly).toBe(BELLY.calm);
    clock.mockRestore();
  });
});

it('has water only for who sits in the restroom of the town', () => {
  const canWash = (x: number, y: number, chair: boolean) =>
    (TownRoom.prototype as unknown as { canWash(p: PlayerState): boolean }).canWash(
      Object.assign(new PlayerState(), { x, y, chair }),
    );
  const { x, y, h } = TOWN_RESTROOM_HOUSE;
  expect(canWash(x + 40, y + h + 30, true)).toBe(true);
  expect(canWash(x + 40, y + h + 30, false)).toBe(false);
  expect(canWash(x - 200, y, true)).toBe(false);
});
