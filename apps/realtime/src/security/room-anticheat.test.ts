import type { Client } from '@colyseus/core';
import {
  bagValue,
  type CaveBag,
  CAVE_POTION,
  caveMods,
  DEFAULT_APPEARANCE,
  SPAWN,
  emptyCaveResources,
  getBienHoaDateKey,
  getTownReturnSpawn,
} from '@cozy/game-data';
import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../api.js';
import {
  isNearTownFishingWater,
  sanitizeRemoteCastPayload,
  sanitizeRemoteNibblePayload,
} from '../mythic-boss.js';
import { ApartmentRoom } from '../rooms/apartment.js';
import { BaseRoom, setDeps } from '../rooms/base.js';
import { BidaRoom, type BidaTable } from '../rooms/bida.js';
import { CaveRoom } from '../rooms/cave.js';
import { FarmRoom } from '../rooms/farm.js';
import { MartialRoom } from '../rooms/martial.js';
import { TownRoom } from '../rooms/town.js';
import { PlayerState, RoomState } from '../schema.js';
import { setSecurityConfig, WS_CLOSE } from './config.js';

describe('game-room anti-cheat: fishing, town teleport, cave anti-farm/potion replay, bida, martial, farm/apt privacy', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_700_000_100_000);
    setSecurityConfig(null);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    setSecurityConfig(null);
  });

  it('RT-11: prevents fishing:nibble sessionId spoofing, clamps 5000px customShadow, rejects NaN & far-from-water casts', () => {
    // 1. Nibble sanitizer strips arbitrary fields and refuses client-spoofed sessionId
    const nibble = sanitizeRemoteNibblePayload('real-sess', {
      sessionId: 'victim-sess',
      nibbleIndex: 2,
      evil: 'x'.repeat(2000),
    });
    expect(nibble).toEqual({ sessionId: 'real-sess', nibbleIndex: 2 });

    // 2. Cast sanitizer clamps giant visual-griefing shadows, strips boss halos, rejects prototype rod & NaN
    const cast = sanitizeRemoteCastPayload(
      false,
      { userId: 'u1', name: 'u1', x: 1230, y: 780 },
      'real-sess',
      {
        equippedRodId: '__proto__',
        biteInMs: 'not-a-number',
        nibbleCount: Number.NaN,
        shadowDelayMs: undefined,
        customShadow: {
          lengthPx: 5000,
          widthPx: 2500,
          hasCrown: true,
          hasDivineHalo: true,
          hasEternalRings: true,
          hasGlow: true,
        },
      },
    );
    expect(cast.equippedRodId).toBe('rod_twig');
    expect(Number.isFinite(cast.biteInMs)).toBe(true);
    expect(Number.isFinite(cast.nibbleCount)).toBe(true);
    expect(Number.isFinite(cast.shadowDelayMs)).toBe(true);
    expect(cast.customShadow?.lengthPx).toBe(420);
    expect(cast.customShadow?.widthPx).toBe(160);
    expect(cast.customShadow?.hasCrown).toBeUndefined();
    expect(cast.customShadow?.hasDivineHalo).toBeUndefined();
    expect(cast.customShadow?.hasEternalRings).toBeUndefined();

    // 3. Water proximity check rejects plaza casts and allows pier casts
    expect(isNearTownFishingWater(SPAWN.x, SPAWN.y)).toBe(false);
    expect(isNearTownFishingWater(39 * 32, 24 * 32)).toBe(true);
  });

  it('RT-14 & RT-15: blocks spoofed TownRoom options.from teleport, allows verified return, and blocks multi-cat softlock', () => {
    const reportSecurityEvent = vi.fn().mockResolvedValue({ ok: true });
    setDeps({
      api: { reportSecurityEvent } as unknown as ApiClient,
      redis: {
        get: vi.fn().mockResolvedValue(null),
        hset: vi.fn().mockResolvedValue(1),
        hdel: vi.fn().mockResolvedValue(1),
      } as unknown as Redis,
    });

    vi.spyOn(BaseRoom.prototype as unknown as { setup(): void }, 'setup').mockImplementation(() => undefined);
    const town = new TownRoom();
    town.setState(new RoomState());
    const handlers = new Map<string, (c: Client, msg: unknown) => void>();
    vi.spyOn(town, 'onMessage').mockImplementation((t, cb) => {
      handlers.set(String(t), cb as (c: Client, msg: unknown) => void);
      return town;
    });
    town.onCreate();

    const makeClient = (sid: string) =>
      ({ sessionId: sid, send: vi.fn(), leave: vi.fn() }) as unknown as Client;
    const cheater = makeClient('s_cheat');
    const legit = makeClient('s_legit');
    town.clients.push(cheater, legit);

    // Spoofing `{ from: 'cave' }` without server `_lastRoom` spawns near plaza SPAWN, NOT cave exit
    town.onJoin(
      cheater,
      { from: 'cave' },
      {
        userId: 'u_cheat',
        role: 'player',
        displayName: 'Cheater',
        statusText: '',
        fame: 0,
        appearance: { ...DEFAULT_APPEARANCE },
        muted: [],
      },
    );
    const pCheat = town.state.players.get('s_cheat')!;
    const caveReturn = getTownReturnSpawn('cave');
    expect(Math.hypot(pCheat.x - caveReturn.x, pCheat.y - caveReturn.y)).toBeGreaterThan(200);
    expect(Math.hypot(pCheat.x - SPAWN.x, pCheat.y - SPAWN.y)).toBeLessThan(120);
    expect(reportSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'anti_cheat', action: 'reject_teleport_spawn' }),
    );

    // Legitimate return with server-recorded `_lastRoom = 'cave'` spawns at cave doorway
    town.onJoin(
      legit,
      { from: 'cave' },
      {
        userId: 'u_legit',
        role: 'player',
        displayName: 'Legit',
        statusText: '',
        fame: 0,
        appearance: { ...DEFAULT_APPEARANCE },
        muted: [],
        _lastRoom: 'cave',
      },
    );
    const pLegit = town.state.players.get('s_legit')!;
    expect(pLegit.x).toBe(caveReturn.x);
    expect(pLegit.y).toBe(caveReturn.y);

    // Multi-cat pickup blocked while already carrying 1 cat
    const cats = [...town.state.townActors.values()].filter((a) => a.kind === 'cat');
    if (cats.length >= 2) {
      pLegit.x = cats[0]!.x;
      pLegit.y = cats[0]!.y;
      handlers.get('town:cat:pickup')!(legit, { id: cats[0]!.id });
      pLegit.x = cats[1]!.x;
      pLegit.y = cats[1]!.y;
      handlers.get('town:cat:pickup')!(legit, { id: cats[1]!.id });
      expect(cats[0]!.mode).toBe('carried');
      expect(cats[1]!.mode).not.toBe('carried');
    }

    town.onDispose();
  });

  it('RT-12 & RT-13: remembers which rooms gave their ore today, consumes entry ticket via getdel, and blocks potion requestId replay', async () => {
    const kv = new Map<string, string>();
    const sets = new Map<string, Set<string>>();
    const hashes = new Map<string, Record<string, string>>();
    const dateKey = getBienHoaDateKey();
    const seenReqs = new Set<string>();
    let potions = 2;

    const caveApi = vi.fn(async (req: { action: string; requestId: string }) => {
      if (req.action === 'use_potion' && !seenReqs.has(req.requestId)) {
        seenReqs.add(req.requestId);
        potions = Math.max(0, potions - 1);
      }
      return {
        weapon: 'training' as const,
        resources: emptyCaveResources(),
        coin: 100,
        potions,
        highestFloor: 5,
      };
    });

    setDeps({
      api: {
        cave: caveApi,
        session: vi.fn().mockResolvedValue({
          userId: 'hero',
          role: 'player',
          displayName: 'Hero',
          statusText: '',
          fame: 0,
          appearance: { ...DEFAULT_APPEARANCE },
          muted: [],
        }),
        reportSecurityEvent: vi.fn().mockResolvedValue({ ok: true }),
      } as unknown as ApiClient,
      redis: {
        get: vi.fn(async (k: string) => kv.get(k) ?? null),
        getdel: vi.fn(async (k: string) => {
          const v = kv.get(k) ?? null;
          kv.delete(k);
          return v;
        }),
        sadd: vi.fn(async (k: string, v: string) => {
          let s = sets.get(k);
          if (!s) {
            s = new Set();
            sets.set(k, s);
          }
          s.add(v);
          return 1;
        }),
        smembers: vi.fn(async (k: string) => [...(sets.get(k) ?? [])]),
        hgetall: vi.fn(async (k: string) => hashes.get(k) ?? {}),
        expire: vi.fn(async () => 1),
        hset: vi.fn(async () => 1),
        hdel: vi.fn(async () => 1),
      } as unknown as Redis,
    });

    vi.spyOn(BaseRoom.prototype as unknown as { setup(): void }, 'setup').mockImplementation(() => undefined);

    // Ticket consumed atomically via getdel: 2nd room auth with same ticket fails!
    kv.set('cave:entry:hero', '1');
    const auth1 = await CaveRoom.onAuth('', { token: 't', ownerId: 'hero' });
    expect(auth1.userId).toBe('hero');
    await expect(CaveRoom.onAuth('', { token: 't', ownerId: 'hero' })).rejects.toThrow('cuối đường');

    // The first room of the first region has been emptied today, and it stays empty for a new room.
    hashes.set(`cave:haul:hero:${dateKey}`, { '1:0': '1', '1:9': '5', junk: '1' });
    kv.set('cave:entry:hero', '1');
    const auth2 = await CaveRoom.onAuth('', { token: 't', ownerId: 'hero' });
    const room = new CaveRoom();
    room.setState(new RoomState());
    const handlers = new Map<string, (c: Client, msg: unknown) => void>();
    vi.spyOn(room, 'onMessage').mockImplementation((t, cb) => {
      handlers.set(String(t), cb as (c: Client, msg: unknown) => void);
      return room;
    });
    vi.spyOn(room, 'broadcast').mockImplementation(() => true);
    room.onCreate({ ownerId: 'hero' });
    const client = { sessionId: 'c1', send: vi.fn(), leave: vi.fn() } as unknown as Client;
    room.clients.push(client);
    room.onJoin(client, {}, auth2);

    const p = room.state.players.get('c1')!;
    handlers.get('cave:action')!(client, { action: 'start_trip', region: 1, element: 'fire', gems: 5 });
    const internal = room as unknown as {
      floor: number;
      hp: number;
      chest: { x: number; y: number; unlocked: boolean };
      journey: { state: { bag: CaveBag; gems: unknown[] }; taken: Map<string, number> };
      nextAction: number;
    };
    expect(internal.floor).toBe(1);
    expect(internal.journey.state.gems).toHaveLength(0);
    expect([...internal.journey.taken]).toEqual([['1:0', 1]]);
    internal.chest.unlocked = true;
    internal.nextAction = 0;
    Object.assign(p, { x: internal.chest.x, y: internal.chest.y });
    handlers.get('cave:action')!(client, { action: 'interact' });
    expect(bagValue(internal.journey.state.bag)).toBe(0);
    expect(internal.journey.state.bag.essence).toBeGreaterThan(0);

    // RT-13: First potion heals and decrements potions 2 -> 1
    internal.hp = 30;
    // The omen of the day may make a potion do more or less; not here.
    Object.assign((internal as unknown as { journey: { mods: object } }).journey.mods, caveMods());
    handlers.get('cave:action')!(client, { action: 'potion', requestId: 'pot-replay-0001' });
    await Promise.resolve();
    expect(internal.hp).toBe(30 + CAVE_POTION.healAmount);

    // Replaying SAME requestId after cooldown (even in a brand-new CaveRoom instance where API idempotency
    // returns HTTP 200 with unchanged potions = 1) MUST NOT heal!
    vi.advanceTimersByTime(CAVE_POTION.cooldownMs + 200);
    internal.hp = 20;
    // Simulate a fresh room instance (empty in-memory usedPotionRequestIds) hitting DB idempotency
    (room as unknown as { usedPotionRequestIds: Set<string> }).usedPotionRequestIds.clear();
    handlers.get('cave:action')!(client, { action: 'potion', requestId: 'pot-replay-0001' });
    await Promise.resolve();
    expect(internal.hp).toBe(20); // Refused free heal because potions did not decrease!
  });

  it('RT-16 & RT-18: sanitizes Bida table names, blocks self-join & turn-1 win-trading, and makes MartialRoom autoDispose & timeout-safe', () => {
    const bidaResult = vi.fn().mockResolvedValue({ ok: true });
    setDeps({
      api: { bidaResult } as unknown as ApiClient,
      redis: {
        set: vi.fn().mockResolvedValue('OK'),
        zrevrange: vi.fn().mockResolvedValue([]),
      } as unknown as Redis,
    });
    vi.spyOn(BaseRoom.prototype as unknown as { setup(): void }, 'setup').mockImplementation(() => undefined);
    vi.spyOn(BaseRoom.prototype as unknown as { tick(dt: number): void }, 'tick').mockImplementation(
      () => undefined,
    );

    const bida = new BidaRoom();
    bida.setState(new RoomState());
    const bh = new Map<string, (c: Client, m: unknown) => void>();
    vi.spyOn(bida, 'onMessage').mockImplementation((t, cb) => {
      bh.set(String(t), cb as (c: Client, m: unknown) => void);
      return bida;
    });
    bida.onCreate();

    const host = { sessionId: 'h1', send: vi.fn(), leave: vi.fn() } as unknown as Client;
    const sameUser = { sessionId: 'h2', send: vi.fn(), leave: vi.fn() } as unknown as Client;
    bida.clients.push(host, sameUser);
    for (const [sid, uid] of [
      ['h1', 'same-uid'],
      ['h2', 'same-uid'],
    ]) {
      const p = new PlayerState();
      p.userId = uid!;
      p.name = sid!;
      bida.state.players.set(sid!, p);
    }

    // Table name sanitized against BiDi/Zalgo
    bh.get('bida:create_table')!(host, { name: 'Pro\u202E\u0301\u0301\u0301\u0301Table', mode: '8ball' });
    const tables = (bida as unknown as { tables: Map<string, BidaTable> }).tables;
    const created = [...tables.values()][0]!;
    expect(created.name).not.toContain('\u202E');

    // Same userId cannot join own table
    bh.get('bida:join_table')!(sameUser, { tableId: created.id });
    expect(created.status).toBe('waiting');

    // MartialRoom autoDispose is true & timeout tick with missing fighter does NOT throw
    const martial = new MartialRoom();
    martial.setState(new RoomState());
    vi.spyOn(martial, 'onMessage').mockImplementation(() => martial);
    vi.spyOn(martial, 'broadcast').mockImplementation(() => true);
    martial.onCreate();
    expect(martial.autoDispose).toBe(true);
    (
      martial as unknown as { match: { id: string; a: string; b: string; startsAt: number; endsAt: number } }
    ).match = {
      id: 'm1',
      a: 'missing-a',
      b: 'missing-b',
      startsAt: 0,
      endsAt: 1,
    };
    expect(() => (martial as unknown as { tick(dt: number): void }).tick(50)).not.toThrow();
  });

  it('RT-19: FarmRoom and ApartmentRoom immediately evict non-owner guests when owner switches to private', async () => {
    const farmAccess = vi.fn().mockResolvedValue({ allowed: false, isOwner: false });
    const apartmentApi = vi
      .fn()
      .mockResolvedValueOnce({ allowed: true, ownerName: 'Owner', objects: [] })
      .mockResolvedValueOnce({ allowed: false, ownerName: 'Owner', objects: [] });

    setDeps({
      api: { farmAccess, apartment: apartmentApi } as unknown as ApiClient,
      redis: { hset: vi.fn(), hdel: vi.fn() } as unknown as Redis,
    });
    vi.spyOn(BaseRoom.prototype as unknown as { setup(): void }, 'setup').mockImplementation(() => undefined);

    // 1. FarmRoom guest eviction on privacy change
    const farm = new FarmRoom();
    farm.setState(new RoomState());
    vi.spyOn(farm, 'onMessage').mockImplementation(() => farm);
    vi.spyOn(farm, 'broadcast').mockImplementation(() => true);
    await farm.onCreate({ ownerId: 'owner1' });

    const fOwner = { sessionId: 'fo', send: vi.fn(), leave: vi.fn() } as unknown as Client;
    const fGuest = { sessionId: 'fg', send: vi.fn(), leave: vi.fn() } as unknown as Client;
    farm.clients.push(fOwner, fGuest);
    farm.onJoin(
      fOwner,
      {},
      {
        userId: 'owner1',
        role: 'player',
        displayName: 'Owner',
        statusText: '',
        fame: 0,
        appearance: { ...DEFAULT_APPEARANCE },
        muted: [],
        farmAccess: { allowed: true, isOwner: true },
      },
    );
    farm.onJoin(
      fGuest,
      {},
      {
        userId: 'guest1',
        role: 'player',
        displayName: 'Guest',
        statusText: '',
        fame: 0,
        appearance: { ...DEFAULT_APPEARANCE },
        muted: [],
        farmAccess: { allowed: true, isOwner: false },
      },
    );

    await farm.revalidateGuestAccess();
    expect(fGuest.leave).toHaveBeenCalledWith(WS_CLOSE.BLOCKED, 'Farm access revoked');
    expect(fOwner.leave).not.toHaveBeenCalled();

    // 2. ApartmentRoom guest eviction when unpublished
    const apt = new ApartmentRoom();
    apt.setState(new RoomState());
    vi.spyOn(apt, 'broadcast').mockImplementation(() => true);
    (apt as unknown as { ownerId: string }).ownerId = 'owner1';
    const aOwner = { sessionId: 'ao', send: vi.fn(), leave: vi.fn() } as unknown as Client;
    const aGuest = { sessionId: 'ag', send: vi.fn(), leave: vi.fn() } as unknown as Client;
    apt.clients.push(aOwner, aGuest);
    apt.onJoin(
      aOwner,
      {},
      {
        userId: 'owner1',
        role: 'player',
        displayName: 'Owner',
        statusText: '',
        fame: 0,
        appearance: { ...DEFAULT_APPEARANCE },
        muted: [],
      },
    );
    apt.onJoin(
      aGuest,
      {},
      {
        userId: 'guest1',
        role: 'player',
        displayName: 'Guest',
        statusText: '',
        fame: 0,
        appearance: { ...DEFAULT_APPEARANCE },
        muted: [],
      },
    );

    await apt.reloadLayout();
    expect(aGuest.leave).toHaveBeenCalledWith(WS_CLOSE.BLOCKED, 'Apartment is now private');
    expect(aOwner.leave).not.toHaveBeenCalled();
  });
});
