import type { Client } from '@colyseus/core';
import {
  CAVE_GATE,
  DEFAULT_APPEARANCE,
  emptyCaveResources,
  TRIP_ROOMS,
  type CaveAccount,
  type CaveDoor,
  type CaveEnemy,
  type CaveSnapshotSent,
} from '@cozy/game-data';
import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../api.js';
import { PlayerState, RoomState } from '../schema.js';
import { BaseRoom, setDeps } from './base.js';
import { CaveRoom, type CaveSession } from './cave.js';
import type { Explorer } from './cave-explorer.js';

interface Internals {
  explorers: Map<string, Explorer>;
  floor: number;
  open: boolean;
  enemies: CaveEnemy[];
  chest: { x: number; y: number; opened: boolean; unlocked: boolean } | null;
  doors: (CaveDoor & { x: number; y: number })[];
  layout: { shrinePos?: { x: number; y: number } };
  rng: () => number;
  tricks: { things: unknown[] };
  tick(dt: number): void;
}

type Traveller = { id: string; client: Client; sent: ReturnType<typeof vi.fn> };
const account = (over: Partial<CaveAccount> = {}): CaveAccount => ({
  weapon: 'training',
  resources: emptyCaveResources(),
  coin: 0,
  potions: 2,
  highestFloor: 3,
  ...over,
});

describe('a party in the cave', () => {
  let room: CaveRoom, inside: Internals;
  let handlers: Map<string, (client: Client, data: unknown) => void>;
  let api: ReturnType<typeof vi.fn>, kept: Map<string, string>, party: string[];

  const redis = () =>
    ({
      get: vi.fn(async (key: string) => kept.get(key) ?? null),
      getdel: vi.fn(async (key: string) => kept.get(key) ?? null),
      set: vi.fn(async (key: string, value: string) => void kept.set(key, value)),
      del: vi.fn(async (key: string) => void kept.delete(key)),
      hgetall: vi.fn().mockResolvedValue({}),
      hset: vi.fn(),
      hdel: vi.fn(),
    }) as unknown as Redis;

  const newRoom = (ownerId: string) => {
    const made = new CaveRoom();
    made.setState(new RoomState());
    vi.spyOn(made, 'onMessage').mockImplementation((type, callback) => {
      if (made === room || !room) handlers.set(String(type), callback);
      return made;
    });
    vi.spyOn(made, 'broadcast').mockImplementation(() => true);
    vi.spyOn(made, 'lock').mockResolvedValue(undefined);
    vi.spyOn(made, 'unlock').mockResolvedValue(undefined);
    return { made, open: () => made.onCreate({ ownerId }) };
  };
  const join = (id: string, into = room, over: Partial<CaveAccount> = {}, day = '2026-12-26'): Traveller => {
    const sent = vi.fn();
    const client = { sessionId: `s-${id}`, send: sent } as unknown as Client;
    into.clients.push(client);
    into.onJoin(client, {}, {
      userId: id,
      displayName: `Bạn ${id}`,
      caveInit: {
        account: account(over),
        learned: ['slash'],
        dailyDateKey: day,
        taken: {},
        trip: null,
        banks: {},
      },
    } as unknown as CaveSession);
    return { id, client, sent };
  };
  const send = (t: Traveller, action: string, extra = {}) =>
    handlers.get('cave:action')!(t.client, { action, ...extra });
  const of = (t: Traveller) => inside.explorers.get(t.client.sessionId)!;
  const player = (t: Traveller) => room.state.players.get(t.client.sessionId)!;
  const last = <T = never>(t: Traveller, name: string) =>
    t.sent.mock.calls.filter(([n]) => n === name).at(-1)?.[1] as T | undefined;
  const pass = (ms: number) => {
    for (let t = 0; t < ms; t += 50) {
      vi.advanceTimersByTime(50);
      inside.tick(50);
    }
  };
  const quiet = () => {
    inside.tricks.things = [];
    for (const e of inside.enemies) e.nextAttack = Date.now() + 1e9;
  };
  const finish = () => {
    for (let i = 0; i < 12 && !inside.open; i++) {
      const { altar } = (inside as unknown as { task: { altar: { ms: number } | null } }).task;
      if (altar) altar.ms = 1e6;
      for (const e of inside.enemies) e.hp = 0;
      pass(100);
    }
    expect(inside.open).toBe(true);
  };
  const go = (t: Traveller, at: { x: number; y: number }) => {
    Object.assign(player(t), { x: at.x, y: at.y });
    vi.advanceTimersByTime(700);
    send(t, 'interact');
  };
  const settle = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T03:00:00Z'));
    const base = BaseRoom.prototype as unknown as Record<string, (...args: never[]) => unknown>;
    vi.spyOn(base, 'setup').mockImplementation(() => undefined);
    vi.spyOn(base, 'tick').mockImplementation(() => undefined);
    vi.spyOn(base, 'onJoin').mockImplementation(function (this: CaveRoom, ...args: unknown[]) {
      const [client, , session] = args as [Client, unknown, CaveSession];
      const p = new PlayerState();
      Object.assign(p, { userId: session.userId, name: session.displayName, x: 200, y: 400 });
      this.state.players.set(client.sessionId, p);
    } as never);
    kept = new Map();
    party = ['an', 'binh', 'chi'];
    api = vi.fn(async (req: { action: string; userId: string; floor?: number }) =>
      account({ highestFloor: Math.max(3, req.floor ?? 0) }),
    );
    setDeps({
      api: {
        cave: api,
        party: vi.fn(async () => ({ members: party.map((id) => ({ id, name: `Bạn ${id}` })) })),
        session: vi.fn(async (token: string) => ({
          userId: token,
          role: 'player',
          displayName: token,
          statusText: '',
          fame: 0,
          appearance: DEFAULT_APPEARANCE,
          muted: [],
        })),
      } as unknown as ApiClient,
      redis: redis(),
    });
    handlers = new Map();
    const { made, open } = newRoom('an');
    room = made;
    open();
    inside = room as unknown as Internals;
    inside.rng = () => 0.99;
  });
  afterEach(() => {
    (CaveRoom as unknown as { whereabouts: Map<string, CaveRoom> }).whereabouts.clear();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const start = (region = 1) => {
    const [an, binh] = [join('an'), join('binh')];
    send(an, 'start_trip', { region, element: 'ice' });
    quiet();
    vi.advanceTimersByTime(700);
    return [an, binh] as const;
  };

  it('goes over only to whoever is of the same party and has the camp open', async () => {
    const chi = join('chi', room);
    const word = () => last<{ host: string }>(chi, 'cave:visit');
    send(chi, 'visit', { host: 'binh' });
    await settle();
    expect(word()).toBeUndefined();
    kept.set('cave:camp:binh', '1');
    kept.set('cave:camp:la', '1');
    send(chi, 'visit', { host: 'la' });
    await settle();
    expect(word()).toBeUndefined();
    send(chi, 'visit', { host: 'binh' });
    await settle();
    expect(word()).toEqual({ host: 'binh' });
    expect(kept.get('cave:visit:chi')).toBe('binh');
  });

  it('says who of the party is about, and whose camp is open', async () => {
    const [an] = [join('an'), join('binh')];
    kept.set('cave:camp:chi', '1');
    send(an, 'party');
    await settle();
    expect(last(an, 'cave:party')).toEqual({
      host: 'an',
      mates: [
        { id: 'binh', name: 'Bạn binh', here: true, camp: false },
        { id: 'chi', name: 'Bạn chi', here: false, camp: true },
      ],
    });
  });

  it('lets only the host choose, and only where everybody may go', () => {
    const an = join('an', room, { highestFloor: 9 });
    const binh = join('binh', room, { highestFloor: 3 });
    send(binh, 'start_trip', { region: 1 });
    expect(inside.floor).toBe(0);
    send(an, 'start_trip', { region: 3 });
    expect(inside.floor).toBe(0);
    expect(last<{ text: string }>(an, 'notice')!.text).toContain('Bạn binh chưa mở vùng này');
    send(an, 'start_trip', { region: 2 });
    expect(inside.floor).toBe(4);
    expect(of(an).journey).not.toBe(of(binh).journey);
    expect(room.lock).toHaveBeenCalled();
    // They stand side by side.
    expect(player(an).y).not.toBe(player(binh).y);
  });

  it('meets foes that live longer, but hurt no more', () => {
    const an = join('an');
    send(an, 'start_trip', { region: 1 });
    const alone = inside.enemies[0]!;
    of(an).journey = null;
    (room as unknown as { enterCamp(): void }).enterCamp();
    join('binh');
    vi.advanceTimersByTime(700);
    send(an, 'start_trip', { region: 1 });
    const together = inside.enemies[0]!;
    expect(together.maxHp).toBe(Math.round(alone.maxHp * 1.7));
    expect(together.damage).toBe(alone.damage);
  });

  it('gives each their own haul, gems and offers', () => {
    const [an, binh] = start();
    finish();
    go(an, inside.chest!);
    for (const t of [an, binh]) {
      expect(of(t).journey!.state.bag.essence).toBeGreaterThan(0);
      expect(of(t).journey!.offer!.kind).toBe('gem');
    }
    expect(of(an).journey!.state.bag).toEqual(of(binh).journey!.state.bag);
    const offer = of(an).journey!.offer!;
    send(an, 'pick', { offer: offer.id, option: offer.options[0]!.id });
    expect(of(an).journey!.offer).toBeNull();
    expect(of(binh).journey!.offer).not.toBeNull();
  });

  it('shows each what is theirs, and the others as mates', () => {
    const [an, binh] = start();
    of(binh).hp = 40;
    pass(200);
    const seen = last<CaveSnapshotSent>(an, 'cave:state')!;
    expect(seen).toMatchObject({ hp: 100, host: true });
    expect(seen.mates).toMatchObject([{ sid: 's-binh', name: 'Bạn binh', hp: 40, away: false }]);
    expect(last<CaveSnapshotSent>(binh, 'cave:state')).toMatchObject({ hp: 40, host: false });
  });

  it('strikes everybody whom a blow reaches, and nobody else', () => {
    const [an, binh] = start();
    const foe = inside.enemies[0]!;
    inside.enemies = [foe];
    Object.assign(foe, { x: 600, y: 400, attackKind: 'radial_burst', nextAttack: 0 });
    Object.assign(player(an), { x: 630, y: 400 });
    Object.assign(player(binh), { x: 570, y: 400 });
    pass(1400);
    expect(of(an).hp).toBeLessThan(100);
    expect(of(binh).hp).toBe(of(an).hp);
    const hp = of(an).hp;
    Object.assign(foe, { x: 600, y: 400, nextAttack: 0 });
    Object.assign(player(binh), { x: 1000, y: 400 });
    pass(1400);
    expect(of(an).hp).toBeLessThan(hp);
    expect(of(binh).hp).toBe(hp);
  });

  it('gets a fallen friend up again when somebody kneels beside them', () => {
    const [an, binh] = start();
    of(binh).hp = 0;
    Object.assign(player(an), { x: 900, y: 400 });
    Object.assign(player(binh), { x: 300, y: 400 });
    pass(4000);
    expect(of(binh).hp).toBe(0);
    expect(inside.floor).toBe(1);
    Object.assign(player(an), { x: 340, y: 400 });
    pass(1500);
    expect(last<CaveSnapshotSent>(an, 'cave:state')!.mates![0]!.helped).toBeGreaterThan(0.3);
    pass(1700);
    expect(of(binh).hp).toBe(40);
    // Not struck down again in the same breath.
    expect(of(binh).dodgeInvulnUntil).toBeGreaterThan(Date.now());
  });

  it('is up again when the others have won the room', () => {
    const [an, binh] = start();
    of(binh).hp = 0;
    Object.assign(player(an), { x: 900, y: 400 });
    Object.assign(player(binh), { x: 300, y: 400 });
    finish();
    expect(of(binh).hp).toBe(30);
  });

  it('ends for all when nobody stands any more, and they are back at one camp', async () => {
    const [an, binh] = start();
    of(an).hp = 0;
    of(binh).hp = 0;
    pass(50);
    await settle();
    expect(inside.floor).toBe(0);
    for (const t of [an, binh]) {
      expect(last(t, 'cave:summary')).toMatchObject({ end: 'fall', region: 1 });
      expect(last(t, 'cave:camp')).toBeUndefined();
      expect(of(t).hp).toBe(100);
    }
  });

  it('takes the door most of them want, and does not wait for ever', () => {
    const [an, binh] = [join('an'), join('binh')];
    const chi = join('chi');
    send(an, 'start_trip', { region: 1 });
    vi.advanceTimersByTime(700);
    finish();
    inside.chest!.opened = true;
    inside.doors = [
      { id: 'door-0', kind: 'rest', x: 900, y: 300 },
      { id: 'door-1', kind: 'mine', x: 900, y: 560 },
    ];
    go(an, inside.doors[0]!);
    expect(inside.open).toBe(true);
    expect(last<CaveSnapshotSent>(chi, 'cave:state')!.trip!.votes).toEqual({ 's-an': 'door-0' });
    go(binh, inside.doors[1]!);
    go(chi, inside.doors[1]!);
    for (const t of [an, binh, chi])
      expect(of(t).journey!.state).toMatchObject({ room: 1, door: { kind: 'mine' } });

    // Two of them say nothing.
    finish();
    inside.chest!.opened = true;
    inside.doors = [{ id: 'door-0', kind: 'rest', x: 900, y: 300 }];
    go(binh, inside.doors[0]!);
    pass(9000);
    expect(of(an).journey!.state.room).toBe(1);
    pass(1500);
    expect(of(an).journey!.state).toMatchObject({ room: 2, door: { kind: 'rest' } });
  });

  it('gives everybody a new day, though somebody came after midnight', () => {
    const an = join('an');
    of(an).taken.set('1:0', 1);
    vi.setSystemTime(new Date('2026-12-26T17:30:00Z'));
    join('binh', room, {}, '2026-12-27');
    expect(of(an).taken.size).toBe(1);
    Object.assign(player(an), CAVE_GATE);
    vi.advanceTimersByTime(700);
    send(an, 'start_trip', { region: 1, element: 'fire' });
    expect(of(an).journey).not.toBeNull();
    expect(of(an).journey!.repeated).toBe(false);
  });

  it('lets each say at the lift where to; who goes up has a camp of their own', async () => {
    const [an, binh] = start();
    for (const t of [an, binh]) of(t).journey!.state.room = TRIP_ROOMS - 1;
    for (const t of [an, binh]) of(t).journey!.state.door = { id: 'door-0', kind: 'boss' };
    (room as unknown as { enterRoom(): void }).enterRoom();
    finish();
    inside.chest!.opened = true;
    for (const t of [an, binh]) of(t).journey!.offer = null;
    const lift = inside.doors[0]!;
    go(an, lift);
    go(binh, lift);
    const choose = (t: Traveller, option: string) =>
      send(t, 'pick', { offer: of(t).journey!.offer!.id, option });
    choose(an, 'home');
    expect(inside.open).toBe(true);
    choose(binh, 'carry');
    await settle();
    // The host has gone up, the guest goes on.
    expect(of(an).journey).toBeNull();
    expect(last(an, 'cave:camp')).toMatchObject({ end: 'home', region: 1 });
    expect(kept.get('cave:entry:an')).toBe('1');
    expect(of(binh).journey!.state).toMatchObject({ region: 2, room: 0 });
    expect(inside.floor).toBe(4);
    // Whoever is left alone meets what one alone would meet.
    room.onLeave(an.client, true);
    expect(inside.explorers.size).toBe(1);
    expect(of(binh).journey).not.toBeNull();
  });

  it('goes on without somebody who gives up', async () => {
    const [an, binh] = start();
    vi.advanceTimersByTime(700);
    send(binh, 'retreat');
    await settle();
    expect(of(binh).journey).toBeNull();
    expect(last(binh, 'cave:camp')).toMatchObject({ end: 'fall' });
    expect(of(an).journey).not.toBeNull();
    expect(inside.floor).toBe(1);
    await room.onLeave(binh.client, true);
    pass(200);
    // Alone again: what is told is told to everybody who is there.
    expect(vi.mocked(room.broadcast).mock.calls.at(-1)).toMatchObject(['cave:state', { hp: 100 }]);
    expect(vi.mocked(room.broadcast).mock.calls.at(-1)![1]).not.toHaveProperty('mates');
  });

  it('goes the whole way with four, though the line of one drops on the way', async () => {
    party = ['an', 'binh', 'chi', 'dung'];
    const all = party.map((id) => join(id));
    const [an, binh] = all as [Traveller, Traveller];
    send(an, 'start_trip', { region: 1 });
    const health = inside.enemies.reduce((sum, e) => sum + e.maxHp, 0);
    expect(health).toBeGreaterThan(0);
    for (let room = 0; room < TRIP_ROOMS; room++) {
      if (room === 2) {
        // Gone in the middle of a fight: nobody goes for them, and nobody waits for them.
        player(binh).connected = false;
        for (const e of inside.enemies) e.nextAttack = 0;
        pass(300);
        expect(of(binh).hp).toBeGreaterThan(0);
      }
      if (room === 4) {
        player(binh).connected = true;
        pass(100);
        expect(last<CaveSnapshotSent>(an, 'cave:state')!.mates!.every((m) => !m.away)).toBe(true);
      }
      finish();
      if (inside.chest!.unlocked) go(an, inside.chest!);
      for (const t of all) of(t).journey!.offer = null;
      if (room === TRIP_ROOMS - 1) break;
      const door = { ...inside.doors[0]! };
      for (const t of all) if (player(t).connected && !inside.enemies.some((e) => e.hp > 0)) go(t, door);
      expect(of(binh).journey!.state.room).toBe(room + 1);
      vi.advanceTimersByTime(700);
    }
    for (const t of all) {
      go(t, inside.doors[0]!);
      send(t, 'pick', { offer: of(t).journey!.offer!.id, option: 'home' });
    }
    await settle();
    // Home together, to one and the same camp, each with their own bag.
    expect(inside.floor).toBe(0);
    expect(inside.explorers.size).toBe(4);
    for (const t of all) expect(last(t, 'cave:summary')).toMatchObject({ end: 'home', region: 1, rooms: 6 });
    const banks = api.mock.calls
      .map(([b]) => b as { action: string; userId: string })
      .filter((b) => b.action === 'bank');
    expect(banks.map((b) => b.userId).sort()).toEqual([...party].sort());
  });

  it('settles nobody else when somebody has already gone on to another room', async () => {
    const [an, binh] = start();
    const other = newRoom('binh');
    other.open();
    const again = join('binh', other.made);
    expect(inside.explorers.size).toBe(1);
    await room.onLeave(binh.client, true);
    expect(of(an).journey).not.toBeNull();
    expect(again.sent).toBeDefined();
  });

  it('lets whoever lies there give up instead of waiting', async () => {
    const [an, binh] = start();
    of(binh).hp = 0;
    pass(100);
    send(binh, 'retreat');
    await settle();
    expect(of(binh).journey).toBeNull();
    expect(last(binh, 'cave:camp')).toMatchObject({ end: 'fall' });
    expect(last(binh, 'cave:camp')).not.toHaveProperty('gaveUp');
    expect(of(an).journey).not.toBeNull();
  });

  it('sends somebody home who comes back to the line after the others have gone down', async () => {
    const [an, binh] = [join('an'), join('binh')];
    player(binh).connected = false;
    send(an, 'start_trip', { region: 1 });
    quiet();
    pass(200);
    expect(of(binh).journey).toBeNull();
    expect(last(binh, 'cave:visit')).toBeUndefined();
    player(binh).connected = true;
    pass(200);
    await settle();
    expect(last(binh, 'cave:visit')).toEqual({ host: 'binh' });
    expect(kept.get('cave:entry:binh')).toBe('1');
    // Said once, not with every beat.
    pass(500);
    await settle();
    expect(binh.sent.mock.calls.filter(([n]) => n === 'cave:visit')).toHaveLength(1);
  });

  it('leaves nobody without the gem they had not chosen yet when the others go on', () => {
    const [an, binh] = start();
    finish();
    go(an, inside.chest!);
    const gems = of(binh).journey!.state.gems.length;
    of(an).journey!.offer = null;
    expect(of(binh).journey!.offer!.kind).toBe('gem');
    go(an, inside.doors[0]!);
    pass(10_500);
    expect(of(binh).journey!.state).toMatchObject({ room: 1 });
    expect(of(binh).journey!.state.gems).toHaveLength(gems + 1);
  });

  it('uses what stands in a quiet room once each', () => {
    const [an, binh] = start();
    finish();
    inside.chest!.opened = true;
    inside.doors = [{ id: 'door-0', kind: 'rest', ...CAVE_GATE }];
    go(an, CAVE_GATE);
    go(binh, CAVE_GATE);
    expect(of(an).journey!.state.door.kind).toBe('rest');
    inside.chest!.opened = true;
    const spring = inside.layout.shrinePos!;
    of(an).hp = 20;
    of(binh).hp = 20;
    for (const t of [an, binh]) {
      go(t, spring);
      send(t, 'pick', { offer: of(t).journey!.offer!.id, option: 'drink' });
      expect(of(t).hp).toBe(60);
      go(t, spring);
      expect(of(t).journey!.offer).toBeNull();
    }
  });
});
