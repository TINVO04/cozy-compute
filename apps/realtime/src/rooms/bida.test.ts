import type { Client } from '@colyseus/core';
import { createStandardPockets, DEFAULT_TABLE_BOUNDS } from '@cozy/game-data';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { BaseRoom, setDeps } from './base.js';
import type { ApiClient } from '../api.js';
import type { Redis } from 'ioredis';
import { BidaRoom, type BidaTable } from './bida.js';
import { PlayerState, RoomState } from '../schema.js';

type Handler = (client: Client, payload: unknown) => void;
type RoomInternals = { tables: Map<string, BidaTable>; tick(dt: number): void };

describe('authoritative billiards room', () => {
  let room: BidaRoom;
  let internals: RoomInternals;
  let handlers: Map<string, Handler>;
  let host: Client;
  let guest: Client;
  let outsider: Client;
  const send = (type: string, client: Client, data: unknown = {}) => handlers.get(type)!(client, data);
  const table = () => [...internals.tables.values()][0]!;
  const start = (mode = '8ball') => {
    send('bida:create_table', host, { mode });
    if (mode !== 'practice') send('bida:join_table', guest, { tableId: table().id });
    return table();
  };

  beforeEach(() => {
    setDeps({
      api: { bidaResult: vi.fn().mockResolvedValue({ ok: true }) } as unknown as ApiClient,
      redis: {} as Redis,
    });
    handlers = new Map();
    vi.spyOn(BaseRoom.prototype as unknown as { setup(): void }, 'setup').mockImplementation(() => undefined);
    vi.spyOn(BaseRoom.prototype as unknown as { tick(dt: number): void }, 'tick').mockImplementation(
      () => undefined,
    );
    room = new BidaRoom();
    room.setState(new RoomState());
    vi.spyOn(room, 'onMessage').mockImplementation((type, callback) => {
      handlers.set(String(type), callback as Handler);
      return room;
    });
    const client = (sessionId: string) => ({ sessionId, send: vi.fn() }) as unknown as Client;
    host = client('host');
    guest = client('guest');
    outsider = client('outsider');
    room.clients.push(host, guest, outsider);
    for (const client of room.clients) {
      const player = new PlayerState();
      player.name = client.sessionId;
      player.userId = client.sessionId;
      room.state.players.set(client.sessionId, player);
    }
    room.onCreate();
    internals = room as unknown as RoomInternals;
  });
  afterEach(() => vi.restoreAllMocks());

  it('lets spectators watch but rejects their shots and rematches', () => {
    const t = start();
    send('bida:watch', outsider, { tableId: t.id });
    expect(outsider.send).toHaveBeenCalledWith(
      'bida:table_start',
      expect.objectContaining({ spectating: true }),
    );
    const before = structuredClone(t);
    send('bida:shot', outsider, { tableId: t.id, angle: 0, power: 80 });
    send('bida:rematch', outsider, { tableId: t.id });
    expect(t).toEqual(before);
    send('bida:shot', host, { tableId: t.id, angle: 0, power: 80 });
    expect(outsider.send).toHaveBeenCalledWith('bida:shot_executed', expect.anything());
    send('bida:unwatch', outsider);
  });

  it('ignores fabricated settled balls and wins, including outsider practice claims', () => {
    const t = start('practice');
    const before = structuredClone(t);
    for (const c of [host, guest, outsider])
      send('bida:shot_settled', c, {
        tableId: t.id,
        balls: [],
        scratch: false,
        eightBallPocketed: true,
        pocketedBallIds: [1, 2, 3, 4, 5, 6, 7],
      });
    expect(t).toEqual(before);
    expect(host.send).not.toHaveBeenCalledWith('bida:game_over', expect.anything());
  });

  it('validates malformed payloads, one active table, membership and finite shot input', () => {
    for (const payload of [null, { name: 123 }, { mode: 'bogus' }]) send('bida:create_table', host, payload);
    expect(internals.tables.size).toBe(0);
    const t = start();
    send('bida:create_table', host, {});
    expect(internals.tables.size).toBe(1);
    for (const c of [guest, outsider]) send('bida:shot', c, { tableId: t.id, angle: 0, power: 100 });
    send('bida:shot', host, { tableId: t.id, angle: Number.NaN, power: 100 });
    send('bida:shot', host, { tableId: t.id, angle: 0, power: Number.POSITIVE_INFINITY });
    expect(t.balls.every((b) => b.vx === 0 && b.vy === 0)).toBe(true);
    send('bida:aim', outsider, { tableId: t.id, angle: 1 });
    expect(host.send).not.toHaveBeenCalledWith('bida:opponent_aim', expect.anything());
  });

  it('settles on server ticks without any client settlement and rejects duplicate shots', () => {
    const t = start();
    send('bida:shot', host, { tableId: t.id, angle: Math.PI, power: 10 });
    send('bida:shot', host, { tableId: t.id, angle: 0, power: 100 });
    expect(
      (vi.mocked(host.send).mock.calls as unknown as [string, unknown][]).filter(
        (c) => c[0] === 'bida:shot_executed',
      ),
    ).toHaveLength(1);
    for (let i = 0; i < 500; i++) internals.tick(50);
    expect(t.balls.every((b) => b.vx === 0 && b.vy === 0)).toBe(true);
    expect(t.turn).toBe('guest');
    expect(host.send).toHaveBeenCalledWith(
      'bida:turn_changed',
      expect.objectContaining({ balls: t.balls, turn: 'guest' }),
    );
    expect(t.score1).toBe(0);
  });

  it('requires membership and a finished match for rematch; waiting host cannot shoot', () => {
    send('bida:create_table', host, {});
    const t = table();
    send('bida:shot', host, { tableId: t.id, angle: 0, power: 100 });
    send('bida:rematch', host, { tableId: t.id });
    expect(t.status).toBe('waiting');
    send('bida:join_table', guest, { tableId: t.id });
    t.status = 'finished';
    t.score1 = 9;
    send('bida:rematch', outsider, { tableId: t.id });
    expect(t.score1).toBe(9);
    send('bida:rematch', guest, { tableId: t.id });
    expect(t.status).toBe('playing');
    expect(t.score1).toBe(0);
  });

  it('keeps carom targets on a pocketless table', () => {
    const t = start('carom');
    send('bida:shot', host, { tableId: t.id, angle: (-Math.PI * 3) / 4, power: 100 });
    for (let i = 0; i < 600; i++) internals.tick(50);
    expect(t.balls).toHaveLength(3);
    expect(t.balls.every((b) => !b.pocketed)).toBe(true);
    expect(t.score1).toBeLessThanOrEqual(1);
  });

  it('preserves tables after successful reconnect and removes them on final departure', async () => {
    const t = start();
    const leave = vi.spyOn(BaseRoom.prototype, 'onLeave').mockResolvedValue(undefined);
    await room.onLeave(host, false);
    expect(internals.tables.get(t.id)).toBe(t);
    leave.mockImplementation(async (client) => {
      room.state.players.delete(client.sessionId);
    });
    await room.onLeave(host, true);
    expect(internals.tables.has(t.id)).toBe(false);
  });

  it('validates and broadcasts bida:place_cue (Ball-in-Hand) while rejecting invalid placements', () => {
    const t = start('8ball');
    send('bida:watch', outsider, { tableId: t.id });

    // Host has no Ball-in-Hand initially -> rejected
    const origX = t.balls[0]!.x;
    send('bida:place_cue', host, { tableId: t.id, x: 300, y: 120 });
    expect(t.balls[0]!.x).toBe(origX);

    // Trigger a foul (host shoots straight up into top rail, misses all object balls) -> guest gets Ball-in-Hand!
    send('bida:shot', host, { tableId: t.id, angle: -Math.PI / 2, power: 15 });
    for (let i = 0; i < 400; i++) internals.tick(50);
    expect(t.turn).toBe('guest');
    expect(t.ballInHand).toBe(true);

    // Wrong turn (host) & outsider rejected
    const beforeCue = { x: t.balls[0]!.x, y: t.balls[0]!.y };
    send('bida:place_cue', host, { tableId: t.id, x: 320, y: 120 });
    send('bida:place_cue', outsider, { tableId: t.id, x: 320, y: 120 });
    expect(t.balls[0]!.x).toBe(beforeCue.x);

    // Out-of-bounds & overlapping ball rejected with warning notice
    send('bida:place_cue', guest, { tableId: t.id, x: 10, y: 120 });
    expect(t.balls[0]!.x).toBe(beforeCue.x);
    const ball1 = t.balls.find((b) => b.id === 1)!;
    send('bida:place_cue', guest, { tableId: t.id, x: ball1.x, y: ball1.y });
    expect(t.balls[0]!.x).toBe(beforeCue.x);
    expect(guest.send).toHaveBeenCalledWith('notice', expect.objectContaining({ kind: 'warning' }));

    // Valid placement succeeds and broadcasts to host, guest, and spectator!
    send('bida:place_cue', guest, { tableId: t.id, x: 320, y: 120 });
    expect(t.balls[0]!.x).toBe(320);
    expect(t.balls[0]!.y).toBe(120);
    expect(outsider.send).toHaveBeenCalledWith(
      'bida:cue_placed',
      expect.objectContaining({ x: 320, y: 120, ballInHand: true }),
    );
  });

  it('uses dual cue balls in Carom 3-Băng (host=0 White, guest=1 Yellow)', () => {
    const t = start('carom');
    expect(t.shooterCueId).toBe(0);

    // Host shoots White (id=0) gently straight left (misses targets -> turn flips to guest)
    send('bida:shot', host, { tableId: t.id, angle: Math.PI, power: 10, spinX: 0.5, spinY: -0.2 });
    expect(t.balls[0]!.vx).toBeLessThan(0);
    expect(t.balls[1]!.vx).toBe(0);
    expect(t.balls[0]!.spinX).toBe(0.5);
    expect(t.balls[0]!.spinY).toBe(-0.2);

    for (let i = 0; i < 400; i++) internals.tick(50);
    expect(t.turn).toBe('guest');
    expect(t.shooterCueId).toBe(1);

    // Guest now shoots Yellow (id=1), while White (id=0) stays untouched!
    send('bida:shot', guest, { tableId: t.id, angle: 0, power: 25, spinX: -0.8 });
    expect(t.balls[1]!.vx).toBeGreaterThan(0);
    expect(t.balls[1]!.spinX).toBe(-0.8);
    expect(t.balls[0]!.vx).toBe(0);
    expect(host.send).toHaveBeenCalledWith(
      'bida:shot_executed',
      expect.objectContaining({ shooterId: 'guest', shooterCueId: 1, spinX: -0.8 }),
    );
  });

  it('relays bida:aim with spin & calledPocket to both opponent and spectators and clamps spin', () => {
    const t = start('8ball');
    send('bida:watch', outsider, { tableId: t.id });

    // Non-finite spin rejected
    send('bida:aim', host, { tableId: t.id, angle: 0.4, spinX: Number.NaN });
    expect(guest.send).not.toHaveBeenCalledWith('bida:opponent_aim', expect.anything());

    // Valid aim relays clamped spin & calledPocket to both guest and spectator
    send('bida:aim', host, {
      tableId: t.id,
      angle: 0.75,
      power: 65,
      spinX: 3.5,
      spinY: -4.2,
      calledPocket: 2,
    });
    const expectedPayload = {
      angle: 0.75,
      power: 65,
      spinX: 1,
      spinY: -1,
      calledPocket: 2,
    };
    expect(guest.send).toHaveBeenCalledWith('bida:opponent_aim', expectedPayload);
    expect(outsider.send).toHaveBeenCalledWith('bida:opponent_aim', expectedPayload);
    expect(t.calledPocket).toBe(2);
  });

  it('broadcasts forfeit bida:game_over to spectators and persists official match after >=2 shots', () => {
    const bidaResult = vi.fn().mockResolvedValue({ ok: true });
    setDeps({
      api: { bidaResult } as unknown as ApiClient,
      redis: {} as Redis,
    });

    const t = start('8ball');
    send('bida:watch', outsider, { tableId: t.id });
    t.shotsCount = 3; // Past anti-win-trading threshold

    send('bida:leave_table', host, { tableId: t.id });

    expect(guest.send).toHaveBeenCalledWith('bida:game_over', expect.objectContaining({ winnerId: 'guest' }));
    expect(outsider.send).toHaveBeenCalledWith(
      'bida:game_over',
      expect.objectContaining({ winnerId: 'guest' }),
    );
    expect(bidaResult).toHaveBeenCalledWith(
      expect.objectContaining({
        hostId: 'host',
        guestId: 'guest',
        winnerId: 'guest',
        mode: '8ball',
      }),
    );
    expect(internals.tables.has(t.id)).toBe(false);
  });

  it('keeps 8-Ball table open on break, re-spots 8-ball on break, and scores groups accurately', () => {
    const t = start('8ball');
    const pockets = createStandardPockets(DEFAULT_TABLE_BOUNDS);
    const topRight = pockets[2]!;

    // Place 1-ball and 8-ball directly in front of top-right pocket on BREAK shot
    t.balls.forEach((b) => {
      if (b.id !== 0 && b.id !== 1 && b.id !== 8 && b.id !== 9) b.pocketed = true;
    });
    const cue = t.balls.find((b) => b.id === 0)!;
    const b1 = t.balls.find((b) => b.id === 1)!;
    const b8 = t.balls.find((b) => b.id === 8)!;
    const b9 = t.balls.find((b) => b.id === 9)!;
    cue.x = topRight.x - 110;
    cue.y = topRight.y + 110;
    b1.x = topRight.x - 50;
    b1.y = topRight.y + 50;
    b8.x = topRight.x - 24;
    b8.y = topRight.y + 24;
    b9.x = 300;
    b9.y = 300;

    const angleToPocket = Math.atan2(b1.y - cue.y, b1.x - cue.x);
    send('bida:shot', host, { tableId: t.id, angle: angleToPocket, power: 45 });
    for (let i = 0; i < 400; i++) internals.tick(50);

    // Break shot: table stays OPEN (no group assigned yet), 8-ball re-spotted (not instant loss!)
    expect(t.status).toBe('playing');
    expect(t.isBreakShot).toBe(false);
    expect(t.hostGroup).toBeUndefined();
    expect(t.guestGroup).toBeUndefined();
    expect(b8.pocketed).toBe(false);

    // Now test accurate group scoring: assign host=solid, guest=stripe, let host hit solid 2 -> knock stripe 9 into pocket!
    const b2 = t.balls.find((b) => b.id === 2)!;
    t.hostGroup = 'solid';
    t.guestGroup = 'stripe';
    t.turn = 'host';
    b2.pocketed = false;
    b9.pocketed = false;
    b1.pocketed = true; // 1 solid already pocketed -> host should have score1 = 1

    const topLeft = pockets[0]!;
    cue.x = topLeft.x + 115;
    cue.y = topLeft.y + 115;
    b2.x = topLeft.x + 65;
    b2.y = topLeft.y + 65;
    b9.x = topLeft.x + 30;
    b9.y = topLeft.y + 30;

    const angleToB2 = Math.atan2(b2.y - cue.y, b2.x - cue.x);
    send('bida:shot', host, { tableId: t.id, angle: angleToB2, power: 30 });
    for (let i = 0; i < 400; i++) internals.tick(50);

    // Host hit solid 2 first (legal), knocked stripe 9 in, did NOT pot own solid 2:
    // score1 stays 6 (only own pocketed solids: 1,3,4,5,6,7), score2 becomes 7 (stripes 9..15), turn switches to guest!
    expect(b9.pocketed).toBe(true);
    expect(b2.pocketed).toBe(false);
    expect(t.score1).toBe(6);
    expect(t.score2).toBe(7);
    expect(t.turn).toBe('guest');
  });

  it('enforces 8-Ball Call Pocket when shooting the 8-ball', () => {
    const t = start('8ball');
    const pockets = createStandardPockets(DEFAULT_TABLE_BOUNDS);
    const topRight = pockets[2]!;

    // Clear all host solids so 8-ball is legal target
    t.isBreakShot = false;
    t.hostGroup = 'solid';
    t.guestGroup = 'stripe';
    t.balls.forEach((b) => {
      if (b.type === 'solid') b.pocketed = true;
    });

    const cue = t.balls.find((b) => b.id === 0)!;
    const b8 = t.balls.find((b) => b.id === 8)!;
    cue.x = topRight.x - 100;
    cue.y = topRight.y + 100;
    b8.x = topRight.x - 36;
    b8.y = topRight.y + 36;

    // Host calls pocket 0 (top-left) but sinks 8-ball into pocket 2 (top-right) -> guest wins!
    const angle = Math.atan2(b8.y - cue.y, b8.x - cue.x);
    send('bida:shot', host, { tableId: t.id, angle, power: 35, calledPocket: 0 });
    for (let i = 0; i < 400; i++) internals.tick(50);

    expect(t.status).toBe('finished');
    expect(host.send).toHaveBeenCalledWith(
      'bida:game_over',
      expect.objectContaining({
        winnerId: 'guest',
        reason: expect.stringContaining('sai lỗ đã báo'),
      }),
    );
  });

  it('supports 9-Ball rules (win on legal 9-ball mapped to 8ball for DB, foul re-spots 9-ball)', () => {
    const bidaResult = vi.fn().mockResolvedValue({ ok: true });
    setDeps({
      api: { bidaResult } as unknown as ApiClient,
      redis: {} as Redis,
    });

    const t = start('9ball');
    expect(t.balls).toHaveLength(10);
    const pockets = createStandardPockets(DEFAULT_TABLE_BOUNDS);
    const topRight = pockets[2]!;

    // Scenario 1: Foul hitting 9-ball directly while 1-ball is still on table -> 9-ball re-spots, guest gets BIH
    t.isBreakShot = false;
    t.shotsCount = 2;
    t.balls.forEach((b) => {
      if (b.id !== 0 && b.id !== 1 && b.id !== 9) b.pocketed = true;
    });
    const cue = t.balls.find((b) => b.id === 0)!;
    const b1 = t.balls.find((b) => b.id === 1)!;
    const b9 = t.balls.find((b) => b.id === 9)!;
    b1.x = 200;
    b1.y = 350;
    cue.x = topRight.x - 95;
    cue.y = topRight.y + 95;
    b9.x = topRight.x - 36;
    b9.y = topRight.y + 36;

    const angleTo9 = Math.atan2(b9.y - cue.y, b9.x - cue.x);
    send('bida:shot', host, { tableId: t.id, angle: angleTo9, power: 35 });
    for (let i = 0; i < 400; i++) internals.tick(50);

    expect(t.status).toBe('playing');
    expect(b9.pocketed).toBe(false); // Re-spotted!
    expect(t.turn).toBe('guest');
    expect(t.ballInHand).toBe(true);

    // Scenario 2: Legal 1-9 combo by guest -> guest wins immediately, DB mode mapped to '8ball'!
    cue.x = topRight.x - 125;
    cue.y = topRight.y + 125;
    b1.x = topRight.x - 70;
    b1.y = topRight.y + 70;
    b9.x = topRight.x - 35;
    b9.y = topRight.y + 35;

    const comboAngle = Math.atan2(b1.y - cue.y, b1.x - cue.x);
    send('bida:shot', guest, { tableId: t.id, angle: comboAngle, power: 45 });
    for (let i = 0; i < 400; i++) internals.tick(50);

    expect(t.status).toBe('finished');
    expect(guest.send).toHaveBeenCalledWith('bida:game_over', expect.objectContaining({ winnerId: 'guest' }));
    expect(bidaResult).toHaveBeenCalledWith(
      expect.objectContaining({
        winnerId: 'guest',
        mode: '8ball', // Mapped safely for Postgres CHECK constraint!
      }),
    );
  });

  it('enforces the 35-second shot clock and awards Ball-in-Hand to opponent on expiry', () => {
    const t = start('8ball');
    expect(t.turn).toBe('host');
    expect(t.turnDeadline).toBeGreaterThan(Date.now());

    // Expire turnDeadline deterministically
    t.turnDeadline = Date.now() - 1;
    internals.tick(50);

    expect(t.turn).toBe('guest');
    expect(t.ballInHand).toBe(true);
    expect(guest.send).toHaveBeenCalledWith(
      'bida:turn_changed',
      expect.objectContaining({
        turn: 'guest',
        foul: true,
        ballInHand: true,
        foulReason: expect.stringContaining('35 giây'),
      }),
    );
  });
});
