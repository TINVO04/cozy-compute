import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Client, type Room } from 'colyseus.js';
import {
  BELLY,
  DEFAULT_APPEARANCE,
  DRAWN_PACE,
  guardPace,
  PLAYER_SPEED,
  type Appearance,
} from '@cozy/game-data';
import type { Redis } from 'ioredis';
import { expect, it, vi } from 'vitest';
import type { ApiClient } from './api.js';
import { setDeps } from './rooms/base.js';
import { CompanyRoom } from './rooms/company.js';
import { OceanRoom } from './rooms/ocean.js';
import type { RoomState } from './schema.js';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function withRoom(
  run: (rooms: Room<RoomState>[]) => Promise<void>,
  kind: typeof CompanyRoom | typeof OceanRoom = CompanyRoom,
  look: Partial<Appearance> = {},
) {
  setDeps({
    api: {
      session: async (token: string) => ({
        userId: token,
        displayName: token,
        role: 'player',
        statusText: '',
        fame: 0,
        appearance: { ...DEFAULT_APPEARANCE, ...look },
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

    // Only a plain `true` sits anybody down.
    sitter!.send('sit', { sitting: 'yes' });
    await wait(150);
    expect(sittingOf(watcher!, sitter!.sessionId)).toBe(false);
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
    fighter!.send('act', { act: 'jab' });
    await wait(150);
    expect(seen()?.actSeq).toBe(0);

    fighter!.send('stance', { on: true });
    await expect.poll(() => seen()?.stance).toBe(true);
    fighter!.send('act', { act: 'jab' });
    await expect.poll(() => seen()?.actSeq).toBe(1);
    expect(seen()?.act).toBe('jab');
    // The same blow twice is still two blows.
    fighter!.send('act', { act: 'jab' });
    await expect.poll(() => seen()?.actSeq).toBe(2);
    // A blow may be aimed, but only at one of the four sides.
    fighter!.send('act', { act: 'cross', dir: 3 });
    await expect.poll(() => seen()?.dir).toBe(3);
    fighter!.send('act', { act: 'hook', dir: 9 });
    await expect.poll(() => seen()?.actSeq).toBe(4);
    expect(seen()?.dir).toBe(3);
    fighter!.send('act', { act: 'fly' });
    // Bare hands know no sword blows.
    fighter!.send('act', { act: 'iro1' });
    fighter!.send('act', { act: { toString: 'jab' } });
    await wait(150);
    expect(seen()?.actSeq).toBe(4);

    // Sitting down lowers the stance, and nobody raises it from a seat.
    fighter!.send('sit', { sitting: true });
    await expect.poll(() => seen()?.stance).toBe(false);
    fighter!.send('stance', { on: true });
    await wait(150);
    expect(seen()?.stance).toBe(false);
  });
});

class RidersRoom extends CompanyRoom {
  override onJoin(...args: Parameters<CompanyRoom['onJoin']>) {
    super.onJoin(...args);
    this.state.players.get(args[0].sessionId)!.vehicle = 'car_mint';
  }
}

it('lets nobody sit down, or go to the toilet, who is still on a ride', async () => {
  await withRoom(async ([rider, watcher]) => {
    const seen = () => watcher!.state.players.get(rider!.sessionId);
    rider!.send('sit', { sitting: true, chair: true });
    rider!.send('emote', { emote: 'wave' });
    await wait(200);
    expect(seen()).toMatchObject({ vehicle: 'car_mint', sitting: false, chair: false });
  }, RidersRoom);
});

it('slows whoever has a heavy weapon at the ready, and nobody who carries it on the back', async () => {
  await withRoom(
    async ([fighter]) => {
      const pace = () => fighter!.state.players.get(fighter!.sessionId)?.speed;
      await expect.poll(pace).toBe(PLAYER_SPEED);
      fighter!.send('stance', { on: true });
      await expect.poll(pace).toBe(PLAYER_SPEED * guardPace('axe_mountain'));
      fighter!.send('stance', { on: false });
      await expect.poll(pace).toBe(PLAYER_SPEED);
    },
    CompanyRoom,
    { sword: 'axe_mountain' },
  );
});

it('shows a drawn bow to everyone, and measures the draw itself', async () => {
  await withRoom(
    async ([archer, watcher]) => {
      const seen = () => watcher!.state.players.get(archer!.sessionId);
      archer!.send('stance', { on: true });
      await expect.poll(() => seen()?.stance).toBe(true);
      archer!.send('act', { act: 'cun1', dir: 2, draw: true });
      await expect.poll(() => seen()?.draw).toBe(1);
      await wait(1100);
      archer!.send('loose', { charge: 7 });
      await expect.poll(() => seen()?.draw).toBe(2);
      expect(seen()?.charge).toBe(100);
      // Without the promise to let go later it is a tap, and a heavy shot is never held.
      archer!.send('act', { act: 'cun1' });
      await expect.poll(() => seen()?.actSeq).toBe(2);
      archer!.send('act', { act: 'cun4', draw: true });
      await expect.poll(() => seen()?.actSeq).toBe(3);
      expect(seen()).toMatchObject({ draw: 0, charge: 0 });
      // An archer may walk with the string held, at half the pace; putting the bow away eases it back.
      archer!.send('act', { act: 'cun1', draw: true });
      await expect.poll(() => seen()?.draw).toBe(1);
      await wait(300);
      const from = seen()!.x;
      archer!.send('input', { x: 1, y: 0, seq: 1 });
      await expect.poll(() => seen()?.moving).toBe(true);
      await wait(400);
      expect(seen()).toMatchObject({ draw: 1, moving: true, speed: PLAYER_SPEED * DRAWN_PACE });
      expect(seen()!.x).toBeGreaterThan(from + 10);
      archer!.send('stance', { on: false });
      await expect.poll(() => seen()?.draw).toBe(0);
      await expect.poll(() => seen()?.speed).toBe(PLAYER_SPEED);
    },
    CompanyRoom,
    { sword: 'bow_hunter' },
  );
});

it('passes on what an angler does, but only known poses, and never back to the angler', async () => {
  await withRoom(async ([angler, watcher]) => {
    const got: unknown[] = [];
    const echoed = vi.fn();
    watcher!.onMessage('fishing:remote_pose', (msg) => got.push(msg));
    angler!.onMessage('fishing:remote_pose', echoed);
    angler!.send('fishing:pose', { pose: 'ready', dir: 1 });
    angler!.send('fishing:pose', { pose: 'fly', dir: 1 });
    angler!.send('fishing:pose', { pose: 'strike', dir: 7, sessionId: 'somebody-else' });
    await expect.poll(() => got.length).toBe(2);
    expect(got).toEqual([
      { sessionId: angler!.sessionId, pose: 'ready', dir: 1 },
      { sessionId: angler!.sessionId, pose: 'strike' },
    ]);
    await expect.poll(() => watcher!.state.players.get(angler!.sessionId)?.dir).toBe(1);
    expect(echoed).not.toHaveBeenCalled();
  }, OceanRoom);
});

it('lets a secret technique out once in a while, and only by its own sword', async () => {
  await withRoom(
    async ([fighter, watcher]) => {
      const seen = () => watcher!.state.players.get(fighter!.sessionId);
      fighter!.send('stance', { on: true });
      await expect.poll(() => seen()?.stance).toBe(true);
      fighter!.send('act', { act: 'fro8' });
      fighter!.send('act', { act: 'fla7' });
      await expect.poll(() => seen()?.act).toBe('fla7');
      expect(seen()?.actSeq).toBe(1);
      fighter!.send('act', { act: 'fla7' });
      fighter!.send('act', { act: 'fla1' });
      await expect.poll(() => seen()?.act).toBe('fla1');
      expect(seen()?.actSeq).toBe(2);
    },
    CompanyRoom,
    { sword: 'sword_flame' },
  );
});

it('shows a bang to everybody else in the room, but only one that was seen coming', async () => {
  await withRoom(async ([full, near]) => {
    const [own, heard] = [vi.fn(), vi.fn()];
    full!.onMessage('poop:boom', own);
    near!.onMessage('poop:boom', heard);
    const belly = () => near!.state.players.get(full!.sessionId)?.belly;
    full!.send('poop:boom', {});
    full!.send('belly', { urgent: true });
    await expect.poll(belly).toBe(BELLY.urgent);
    expect(heard).not.toHaveBeenCalled();
    full!.send('poop:boom', {});
    full!.send('poop:boom', {});
    await expect.poll(belly).toBe(BELLY.stinky);
    await new Promise((r) => setTimeout(r, 150));
    expect(heard).toHaveBeenCalledTimes(1);
    expect(heard).toHaveBeenCalledWith({ from: full!.sessionId });
    expect(own).not.toHaveBeenCalled();
  });
});
