import type { Client } from '@colyseus/core';
import {
  caveArts,
  DEFAULT_APPEARANCE,
  emptyCaveResources,
  RAID,
  WORLD_BOSS,
  WORLD_BOSS_DOOR,
  worldBossComes,
  type CaveAccount,
  type CaveEnemy,
  type CaveSnapshotSent,
} from '@cozy/game-data';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlayerState, RoomState } from '../schema.js';
import { BaseRoom, setDeps, type AuthenticatedSession, type Deps } from './base.js';
import type { Explorer } from './cave-explorer.js';
import { CaveRoom, type CaveSession } from './cave.js';
import { GuardianRoom } from './guardian.js';
import type { Raid } from './raid.js';

const evening = worldBossComes(Date.parse('2026-12-26T05:00:00Z'));
interface Inside {
  tick(dt: number): void;
  raid: Raid;
  enemies: CaveEnemy[];
  explorers: Map<string, Explorer>;
  dodgeInvulnUntil: number;
  damageEnemy(foe: CaveEnemy, much: number, opts?: object): void;
  as<T>(who: Explorer, what: () => T): T;
  removePlayer(sid: string): void;
}

describe('the hall of the guardian', () => {
  let kept: Map<string, string>;
  let handlers: Map<string, (c: Client, msg: unknown) => void>;
  let rooms: GuardianRoom[];
  const cave = vi.fn();
  const account = (weapon = 'flame'): CaveAccount => ({
    weapon,
    resources: emptyCaveResources(),
    coin: 0,
    potions: 1,
    highestFloor: 2,
    temper: {},
    essence: 0,
    arts: caveArts({ known: { spin: 1 } }),
  });
  const open = async (at: number, ...ids: string[]) => {
    vi.setSystemTime(at);
    const room = new GuardianRoom();
    rooms.push(room);
    room.setState(new RoomState());
    vi.spyOn(room, 'onMessage').mockImplementation((type, handler) => {
      handlers.set(String(type), handler);
      return room;
    });
    vi.spyOn(room, 'broadcast').mockImplementation(() => {});
    room.onCreate();
    await vi.advanceTimersByTimeAsync(1);
    const inside = room as unknown as Inside;
    const people = ids.map((id, i) => {
      const client = { sessionId: `s-${id}`, send: vi.fn() } as unknown as Client;
      room.clients.push(client);
      const p = new PlayerState();
      Object.assign(p, { userId: id, name: id, x: 300, y: 380 + i * 30 });
      p.appearance = JSON.stringify(DEFAULT_APPEARANCE);
      room.state.players.set(client.sessionId, p);
      const caveInit = { account: account(), dailyDateKey: '2026-12-26', taken: {}, trip: null, banks: {} };
      room.onJoin(client, {}, { userId: id, caveInit } as unknown as CaveSession);
      return { client, p, who: () => inside.explorers.get(client.sessionId)! };
    });
    const tick = (ms = 50) => {
      for (const end = Date.now() + ms; Date.now() < end;) {
        vi.setSystemTime(Date.now() + 50);
        inside.tick(50);
      }
    };
    return { room, inside, people, tick };
  };
  /** What was last told; to somebody who is alone it is told aloud. */
  const seen = (client: Client): CaveSnapshotSent => {
    const told = [
      ...(vi.mocked(rooms.at(-1)!.broadcast).mock.calls as unknown[][]),
      ...(vi.mocked(client.send).mock.calls as unknown[][]),
    ]
      .filter(([type]) => type === 'cave:state')
      .map(([, state]) => state as CaveSnapshotSent);
    return told.reduce((last, s) => (s.combat!.now >= last.combat!.now ? s : last));
  };
  const send = (client: Client, action: string, more = {}) =>
    handlers.get('cave:action')!(client, { action, ...more });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv('WORLD_BOSS_EVERY_MIN', '');
    kept = new Map();
    handlers = new Map();
    rooms = [];
    cave.mockReset().mockResolvedValue({ ...account(), honours: [] });
    const redis = {
      get: async (key: string) => kept.get(key) ?? null,
      getdel: async (key: string) => {
        const value = kept.get(key) ?? null;
        kept.delete(key);
        return value;
      },
      set: async (key: string, value: string) => void kept.set(key, value),
      multi: () => {
        throw new Error('nothing of this may be written down as an expedition');
      },
    };
    setDeps({ redis, api: { cave } } as unknown as Deps);
    const base = BaseRoom.prototype as unknown as Record<'setup' | 'tick' | 'onJoin', () => void>;
    for (const name of ['setup', 'tick', 'onJoin'] as const)
      vi.spyOn(base, name).mockImplementation(() => {});
  });
  afterEach(() => {
    for (const room of rooms) room.clock.clear();
    (CaveRoom as unknown as { whereabouts: Map<string, unknown> }).whereabouts.clear();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('lets in only whoever comes from the gate, with their weapon of the cave in hand', async () => {
    const join = (
      GuardianRoom as unknown as {
        authorizeJoin(s: AuthenticatedSession, o: object): Promise<CaveSession>;
      }
    ).authorizeJoin.bind(GuardianRoom);
    const session = {
      userId: 'an',
      appearance: { ...DEFAULT_APPEARANCE, sword: null },
    } as unknown as AuthenticatedSession;
    await expect(join(session, {})).rejects.toThrow('Cổng Hang');
    kept.set('guardian:entry:an', '1');
    const inside = await join(session, {});
    expect(inside.appearance.sword).toBe('sword_flame');
    // An expedition that waits at the camp has no business here.
    expect(inside.caveInit).toMatchObject({ trip: null, banks: {} });
    // One word opens the door once.
    await expect(join(session, {})).rejects.toThrow();
  });

  it('gives everybody gems and potions while they wait, and wakes the guardian at its hour', async () => {
    const { people, tick, inside } = await open(evening - 60_000, 'an');
    const [an] = people;
    tick(400);
    const before = seen(an!.client);
    expect(before.raid).toMatchObject({ phase: 'soon', until: evening });
    expect(before.trip!.gems).toHaveLength(3);
    expect(before.trip!.resonant).toEqual(['fire']);
    expect(before.account.potions).toBe(WORLD_BOSS.flasks);
    expect(before.enemies).toEqual([]);
    for (let i = 0; i < WORLD_BOSS.picks; i++) {
      const offer = an!.who().journey!.offer!;
      send(an!.client, 'pick', { offer: offer.id, option: offer.options[0]!.id });
      tick(100);
    }
    expect(an!.who().journey!.offer).toBeNull();
    // Another gem, or a better one of those they had.
    const worth = (gems: readonly { level: number }[]) => gems.reduce((sum, g) => sum + g.level, 0);
    expect(worth(an!.who().journey!.state.gems)).toBeGreaterThan(worth(before.trip!.gems));
    vi.setSystemTime(evening);
    tick(200);
    expect(seen(an!.client).raid!.phase).toBe('fight');
    expect(inside.enemies.filter((e) => e.isBoss)).toHaveLength(1);
  });

  it('is fought with all that one fights with below, and drinks from what was handed out', async () => {
    const { people, tick, inside } = await open(evening, 'an');
    const [an] = people;
    tick(6000);
    const boss = inside.enemies.find((e) => e.isBoss)!;
    Object.assign(an!.p, { x: boss.x - 60, y: boss.y });
    const before = boss.hp;
    send(an!.client, 'attack', { act: 'fla1', dir: 2 });
    tick(500);
    expect(boss.hp).toBeLessThan(before);
    expect(inside.raid.fighters).toBe(1);
    send(an!.client, 'cast', { skill: 'spin' });
    tick(100);
    expect(an!.who().combat.cooldowns.spin).toBeGreaterThan(Date.now());
    an!.who().hp = 20;
    send(an!.client, 'potion', { requestId: 'mot-binh' });
    expect(an!.who().hp).toBeGreaterThan(20);
    tick(400);
    expect(seen(an!.client).account.potions).toBe(WORLD_BOSS.flasks - 1);
    // One's own stay in the bag.
    expect(cave).not.toHaveBeenCalledWith(expect.objectContaining({ action: 'use_potion' }));
  });

  it('lets hardly anything through its ward', async () => {
    const { people, tick, inside } = await open(evening, 'an');
    tick(4000);
    const boss = inside.enemies.find((e) => e.isBoss)!;
    const strike = () => {
      const before = boss.hp;
      inside.as(people[0]!.who(), () => inside.damageEnemy(boss, 1000, { isSplash: true }));
      return before - boss.hp;
    };
    expect(strike()).toBe(1000);
    inside.raid.ward = { from: 0, until: Date.now() + 9999, of: 2 };
    expect(strike()).toBe(1000 * RAID.ward.takes);
  });

  it('lets whoever has fallen get up again, a few times', async () => {
    const { people, tick } = await open(evening, 'an', 'binh');
    const [an, binh] = people;
    const safe = () => (binh!.who().dodgeInvulnUntil = Date.now() + 1e6);
    tick(100);
    Object.assign(an!.p, { x: 200, y: 200 });
    for (let i = 0; i < RAID.upTimes; i++) {
      safe();
      an!.who().hp = 0;
      tick(100);
      expect(seen(an!.client).raid!.upAt).toBeGreaterThan(Date.now());
      tick(RAID.upMs + RAID.upLongerMs * i);
      expect(an!.who().hp).toBeGreaterThan(0);
    }
    safe();
    an!.who().hp = 0;
    tick(60_000);
    expect(an!.who().hp).toBe(0);
    expect(seen(an!.client).raid!.upAt).toBeNull();
    // Then somebody has to come.
    Object.assign(binh!.p, { x: 210, y: 200 });
    for (let i = 0; i < 40; i++) {
      safe();
      binh!.who().hp = 100;
      tick(100);
    }
    expect(an!.who().hp).toBeGreaterThan(0);
  });

  it('gives the guardian its breath back when all of them lie there, and goes on', async () => {
    const { people, tick, inside } = await open(evening, 'an', 'binh');
    tick(4000);
    const boss = inside.enemies.find((e) => e.isBoss)!;
    boss.hp = Math.round(boss.maxHp * 0.7);
    for (const { who } of people) who().hp = 0;
    tick(100);
    expect(boss.hp / boss.maxHp).toBeCloseTo(0.7 + RAID.allDownHeals, 2);
    expect(people.every(({ who }) => who().hp === 0)).toBe(true);
    tick(RAID.allDownMs + 100);
    expect(people.every(({ who }) => who().hp > 0)).toBe(true);
    expect(inside.raid.phase).toBe('fight');
  });

  it('leads back to the camp from the stairs or by the button, and keeps nothing of it', async () => {
    const { people, tick } = await open(evening - 60_000, 'an');
    const [{ client, p }] = people as [(typeof people)[0]];
    tick(100);
    send(client, 'interact');
    await vi.advanceTimersByTimeAsync(1);
    expect(client.send).not.toHaveBeenCalledWith('guardian:home', {});
    Object.assign(p, { x: WORLD_BOSS_DOOR.x, y: WORLD_BOSS_DOOR.y });
    send(client, 'interact');
    await vi.advanceTimersByTimeAsync(1);
    expect(client.send).toHaveBeenCalledWith('guardian:home', {});
    expect(kept.get('cave:entry:an')).toBe('1');
    vi.mocked(client.send).mockClear();
    send(client, 'retreat');
    await vi.advanceTimersByTimeAsync(1);
    expect(client.send).toHaveBeenCalledWith('guardian:home', {});
    expect(cave).not.toHaveBeenCalled();
  });

  it('thanks those who brought it down, and closes', async () => {
    const { people, tick, inside } = await open(evening, 'an', 'binh');
    tick(4000);
    const boss = inside.enemies.find((e) => e.isBoss)!;
    const [an, binh] = people;
    inside.as(binh!.who(), () => inside.damageEnemy(boss, 10, { isSplash: true }));
    inside.as(an!.who(), () => inside.damageEnemy(boss, boss.maxHp, { isSplash: true }));
    tick(4000);
    await vi.advanceTimersByTimeAsync(1);
    expect(inside.raid.phase).toBe('fallen');
    expect(kept.get('world:boss:over')).toBe('2026-12-26');
    const world = cave.mock.calls.filter(([r]) => r.action === 'world');
    expect(world).toEqual([[{ userId: 'an', action: 'world', requestId: 'world:2026-12-26' }]]);
    tick(20_000);
    await vi.advanceTimersByTimeAsync(1);
    expect(an!.client.send).toHaveBeenCalledWith('guardian:home', {});
    // Neither ore nor pages of the book come of it.
    expect(cave.mock.calls.every(([r]) => r.action === 'world')).toBe(true);
  });

  it('has all its strength again for whoever comes after everybody has gone', async () => {
    const { people, tick, inside } = await open(evening, 'an');
    tick(4000);
    const boss = inside.enemies.find((e) => e.isBoss)!;
    inside.as(people[0]!.who(), () => inside.damageEnemy(boss, 5000, { isSplash: true }));
    inside.removePlayer('s-an');
    const next = inside.enemies.find((e) => e.isBoss)!;
    expect(next.hp).toBe(next.maxHp);
    expect(inside.raid.fighters).toBe(0);
  });

  it('does not wake it a second time on the same evening', async () => {
    kept.set('world:boss:over', '2026-12-26');
    const { people, tick, inside } = await open(evening + 1000, 'an');
    tick();
    await vi.advanceTimersByTimeAsync(1);
    expect(inside.enemies).toEqual([]);
    expect(people[0]!.client.send).toHaveBeenCalledWith('guardian:home', {});
  });
});
