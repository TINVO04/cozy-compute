import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Client, type Room } from 'colyseus.js';
import { DEFAULT_APPEARANCE } from '@cozy/game-data';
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

it('broadcasts the seated posture to every peer and stands the player up on movement', async () => {
  await withRoom(async ([sitter, watcher]) => {
    const sittingOf = (room: Room<RoomState>, sid: string) => room.state.players.get(sid)?.sitting;

    expect(sittingOf(sitter!, sitter!.sessionId)).toBe(false);

    sitter!.send('sit', { sitting: true });
    await expect.poll(() => sittingOf(watcher!, sitter!.sessionId)).toBe(true);
    // The posture is shared state, so a third party sees the same boolean the sitter does.
    expect(sittingOf(sitter!, sitter!.sessionId)).toBe(true);

    // Any movement input stands the player back up server-side, without a second `sit` message.
    sitter!.send('input', { x: 1, y: 0, seq: 1 });
    await expect.poll(() => sittingOf(watcher!, sitter!.sessionId)).toBe(false);

    // Sitting again is allowed, and an explicit Ctrl-again toggle clears it too.
    sitter!.send('sit', { sitting: true });
    await expect.poll(() => sittingOf(watcher!, sitter!.sessionId)).toBe(true);
    sitter!.send('sit', { sitting: false });
    await expect.poll(() => sittingOf(watcher!, sitter!.sessionId)).toBe(false);

    // Garbage payloads are coerced to a boolean instead of corrupting the shared state.
    sitter!.send('sit', { sitting: 'yes' });
    await wait(150);
    expect(typeof sittingOf(watcher!, sitter!.sessionId)).toBe('boolean');
  });
});

it('tells everyone whether a player sits on a chair or on the ground', async () => {
  await withRoom(async ([sitter, watcher]) => {
    const seen = () => watcher!.state.players.get(sitter!.sessionId);
    sitter!.send('sit', { sitting: true, chair: true });
    await expect.poll(() => seen()?.chair).toBe(true);
    sitter!.send('sit', { sitting: true, chair: false });
    await expect.poll(() => seen()?.chair).toBe(false);
    expect(seen()?.sitting).toBe(true);
    sitter!.send('sit', { sitting: true, chair: true });
    await expect.poll(() => seen()?.chair).toBe(true);
    sitter!.send('input', { x: 1, y: 0, seq: 1 });
    await expect.poll(() => seen()?.sitting).toBe(false);
    expect(seen()?.chair).toBe(false);
  });
});

it('shows a blow to everyone, but only from a raised stance and only known ones', async () => {
  await withRoom(async ([fighter, watcher]) => {
    const seen = () => watcher!.state.players.get(fighter!.sessionId);
    fighter!.send('act', { act: 'slash1' });
    await wait(150);
    expect(seen()?.actSeq).toBe(0);

    fighter!.send('stance', { on: true });
    await expect.poll(() => seen()?.stance).toBe(true);
    fighter!.send('act', { act: 'slash1' });
    await expect.poll(() => seen()?.actSeq).toBe(1);
    expect(seen()?.act).toBe('slash1');
    // The same blow twice is still two blows.
    fighter!.send('act', { act: 'slash1' });
    await expect.poll(() => seen()?.actSeq).toBe(2);
    fighter!.send('act', { act: 'fly' });
    fighter!.send('act', { act: { toString: 'slash1' } });
    await wait(150);
    expect(seen()?.actSeq).toBe(2);

    // Sitting down lowers the stance, and nobody raises it from a seat.
    fighter!.send('sit', { sitting: true });
    await expect.poll(() => seen()?.stance).toBe(false);
    fighter!.send('stance', { on: true });
    await wait(150);
    expect(seen()?.stance).toBe(false);
  });
});
