import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Client, type Room } from 'colyseus.js';
import { DEFAULT_APPEARANCE, PLAYER_SPEED, SOILED_SPEED_MULTIPLIER } from '@cozy/game-data';
import type { Redis } from 'ioredis';
import { expect, it, vi } from 'vitest';
import type { ApiClient } from './api.js';
import { setDeps } from './rooms/base.js';
import { CompanyRoom } from './rooms/company.js';
import type { RoomState } from './schema.js';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function withRoom(run: (rooms: Room<RoomState>[]) => Promise<void>) {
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
  server.define('company', CompanyRoom);
  const rooms: Room<RoomState>[] = [];
  try {
    await server.listen(0, '127.0.0.1');
    const ws = `ws://127.0.0.1:${(http.address() as AddressInfo).port}`;
    const first = await new Client(ws).joinOrCreate<RoomState>('company', { token: 'sitter' });
    rooms.push(first);
    const peer = await new Client(ws).joinById<RoomState>(first.roomId, { token: 'watcher' });
    rooms.push(peer);
    await expect.poll(() => rooms.every((room) => room.state?.players.size === 2)).toBe(true);
    await run(rooms);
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

    // A bath (future code) clears it and restores the full speed.
    sitter!.send('soiled', { soiled: false });
    await expect.poll(() => stateOf(watcher!, sitter!.sessionId).soiled).toBe(false);
    await expect.poll(() => stateOf(sitter!, sitter!.sessionId).speed).toBe(PLAYER_SPEED);

    // Garbage payloads are coerced to a boolean instead of corrupting the shared state.
    sitter!.send('soiled', { soiled: 'yes' });
    await wait(120);
    expect(typeof stateOf(watcher!, sitter!.sessionId).soiled).toBe('boolean');
  });
});
