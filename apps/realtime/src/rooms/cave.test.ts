import type { Client } from '@colyseus/core';
import {
  CAVE_DODGE,
  CAVE_EXIT,
  CAVE_GATE,
  CAVE_POTION,
  CAVE_SPAWN,
  DEFAULT_APPEARANCE,
  caveArts,
  caveAttackGeometry,
  weaponPace,
  caveFloor,
  caveFloorLayout,
  DRAWN_PACE,
  emptyCaveResources,
  isWalkable,
  PLAYER_SPEED,
  swordHit,
  swordStyle,
  getCaveWeapon,
  type CaveAccount,
  type CaveArts,
  type CaveGem,
  type CaveGoal,
  type CaveTwist,
  type CaveRoomKind,
  type PuzzleKind,
  bagValue,
  caveWeekKey,
  weeklyDamage,
  regionHaul,
  caveMods,
  getBienHoaDateKey,
  omenOf,
  roomFoes,
  TRIP_ROOMS,
  type CaveChest,
  type CaveEffect,
  type CaveEnemy,
  type CaveFloorLayout,
  type CaveWrathView,
  type CaveHazard,
  type CaveOre,
  type CaveProjectile,
  DREAM,
  PLUMES,
  SOUL_TIME,
  SOULS,
  WORLD_BOSS,
  worldBossComes,
} from '@cozy/game-data';
import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../api.js';
import { PlayerState, RoomState } from '../schema.js';
import { CavePuzzle } from './cave-puzzle.js';
import { BaseRoom, getDeps, setDeps, type WorldSpec } from './base.js';
import { CaveRoom, type CaveSession } from './cave.js';
import type { CaveCombat } from './cave-combat.js';
import { Journey } from './cave-journey.js';

interface Internals {
  tricks: { things: unknown[] };
  enemyDots: Map<string, unknown>;
  combat: CaveCombat;
  floor: number;
  layout: CaveFloorLayout;
  hp: number;
  maxHp: number;
  nextAction: number;
  busy: boolean;
  account: CaveAccount;
  enemies: CaveEnemy[];
  ores: CaveOre[];
  chest: CaveChest | null;
  journey: Journey | null;
  task: {
    waves: CaveEnemy[][];
    total: number;
    killed: number;
    uses: number;
    until: number;
    core: { x: number; y: number; hp: number; maxHp: number } | null;
    altar?: { x: number; y: number; ms: number } | null;
  } | null;
  surgeReadyAt: number;
  readonly brimming: boolean;
  brim(p: object, struck: object[], now: number): void;
  open: boolean;
  doors: { id: string; kind: CaveRoomKind; goal?: CaveGoal; twist?: CaveTwist; x: number; y: number }[];
  shield: number;
  comboCount: number;
  basicComboStep: 1 | 2 | 3;
  dodgeCooldownUntil: number;
  dodgeInvulnUntil: number;
  potionCooldownUntil: number;
  projectiles: CaveProjectile[];
  tempHazards: CaveHazard[];
  rng: () => number;
  tick(dt: number): void;
  world(): WorldSpec;
  drawing: unknown;
  playerSpeedFor(d: unknown, p: PlayerState): number;
  speedWithSoiled(base: number, p: PlayerState): number;
  flushLoot(): Promise<void>;
  arts: CaveArts;
  damageEnemy(foe: CaveEnemy, damage: number): void;
  applyPlayerDamage(p: PlayerState, damage: number, now: number, kind: 'hurt'): void;
  pendingLoot: { requestId: string; quantity: number; bonusPotion?: boolean }[];
}

const dice = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

describe('authoritative cave expedition', () => {
  let room: CaveRoom, internal: Internals, player: PlayerState, client: Client;
  let handlers: Map<string, (client: Client, data: unknown) => void>;
  let api: ReturnType<typeof vi.fn>, ticket: ReturnType<typeof vi.fn<() => Promise<string | null>>>;
  let broadcastSpy: ReturnType<typeof vi.fn>;

  const makeAccount = (overrides: Partial<CaveAccount> = {}): CaveAccount => ({
    weapon: 'training',
    resources: emptyCaveResources(),
    coin: 1000,
    potions: 2,
    highestFloor: 0,
    // Somebody who has found the seals the dojo begins with.
    arts: caveArts({ known: { wave: 1, spin: 1, bolt: 1, guard: 1 } }),
    ...overrides,
  });

  const send = (action: string, extra = {}) => handlers.get('cave:action')!(client, { action, ...extra });

  const emittedEffects = (): CaveEffect[] =>
    broadcastSpy.mock.calls
      .filter(([ev]) => ev === 'cave:effect')
      .map(([, payload]) => payload as CaveEffect);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(10000);
    vi.spyOn(BaseRoom.prototype as unknown as { setup(): void }, 'setup').mockImplementation(() => undefined);
    vi.spyOn(BaseRoom.prototype as unknown as { tick(dt: number): void }, 'tick').mockImplementation(
      () => undefined,
    );
    const sessionApi = vi.fn().mockResolvedValue({
      userId: 'owner',
      role: 'player',
      displayName: 'Explorer',
      statusText: '',
      fame: 0,
      appearance: DEFAULT_APPEARANCE,
      muted: [],
    });
    api = vi.fn().mockImplementation(async (req: { action: string; floor?: number; quantity?: number }) => {
      const cur = structuredClone(internal?.account ?? makeAccount());
      if (req.action === 'use_potion') cur.potions = Math.max(0, cur.potions - 1);
      if (req.action === 'buy_potion')
        cur.potions = Math.min(CAVE_POTION.maxStack, cur.potions + (req.quantity ?? 1));
      if (req.action === 'progress' && req.floor) cur.highestFloor = Math.max(cur.highestFloor, req.floor);
      return cur;
    });
    ticket = vi.fn<() => Promise<string | null>>().mockResolvedValue('1');
    setDeps({
      api: { cave: api, session: sessionApi } as unknown as ApiClient,
      redis: {
        get: vi.fn(async (key: string) => (key.startsWith('cave:entry:') ? ticket() : null)),
        getdel: vi.fn(async (key: string) => (key.startsWith('cave:entry:') ? ticket() : null)),
        hset: vi.fn(),
        hdel: vi.fn(),
      } as unknown as Redis,
    });
    room = new CaveRoom();
    room.setState(new RoomState());
    handlers = new Map();
    vi.spyOn(room, 'onMessage').mockImplementation((type, callback) => {
      handlers.set(String(type), callback);
      return room;
    });
    broadcastSpy = vi.spyOn(room, 'broadcast').mockImplementation(() => true);
    client = { sessionId: 'session', send: vi.fn() } as unknown as Client;
    room.clients.push(client);
    player = new PlayerState();
    player.userId = 'owner';
    player.x = CAVE_SPAWN.x;
    player.y = CAVE_SPAWN.y;
    room.state.players.set(client.sessionId, player);
    room.onCreate({ ownerId: 'owner' });
    internal = room as unknown as Internals;
    internal.account = makeAccount();
    // Deterministic non-crit RNG by default so exact damage tests never flake.
    internal.rng = () => 0.99;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  /** A day like any other: no omen, no weather, nothing eaten. */
  const calm = () => void Object.assign(internal.journey!.mods, caveMods());
  /** Into an expedition, and there before all who used to stand on this floor at once. */
  const enter = (floor = 1) => {
    if (!internal.journey) send('start_trip', { region: 1, element: 'fire' });
    // Nothing stands about that a blow could set off; that has tests of its own.
    internal.tricks.things = [];
    calm();
    const { enemies } = caveFloor(floor);
    for (const e of enemies) e.nextAttack = Date.now() + 1500;
    Object.assign(internal, { floor, layout: caveFloorLayout(floor), enemies });
    Object.assign(internal.task!, { waves: [], total: enemies.length, killed: 0 });
    vi.advanceTimersByTime(700);
  };

  /** Into a quiet or a hunting room of one's choice, through the door before it. */
  const into = (kind: CaveRoomKind, goal?: CaveGoal, region = 1) => {
    internal.account.highestFloor = 18;
    if (!internal.journey) send('start_trip', { region, element: 'fire' });
    // Nothing stands about that a blow could set off; that has tests of its own.
    internal.tricks.things = [];
    calm();
    internal.open = true;
    internal.chest!.opened = true;
    internal.doors = [{ id: 'door-0', kind, ...(goal ? { goal } : {}), ...CAVE_GATE }];
    Object.assign(player, CAVE_GATE);
    vi.advanceTimersByTime(700);
    send('interact');
    expect(internal.journey!.state.door.kind).toBe(kind);
    vi.advanceTimersByTime(700);
  };
  /** Sets just these gems into the weapon. */
  const wear = (...gems: CaveGem[]) => void (internal.journey!.state.gems = gems);
  const pass = (ms: number) => {
    for (let t = 0; t < ms; t += 50) {
      vi.advanceTimersByTime(50);
      internal.tick(50);
    }
  };
  const fell = () => {
    for (const e of internal.enemies) e.hp = 0;
    internal.tick(50);
  };

  it('requires the town server entry ticket', async () => {
    ticket.mockResolvedValue(null);
    await expect(CaveRoom.onAuth('', { token: 'tok', ownerId: 'owner' })).rejects.toThrow('cuối đường');
    ticket.mockResolvedValue('1');
    await expect(CaveRoom.onAuth('', { token: 'tok', ownerId: 'owner' })).resolves.toMatchObject({
      userId: 'owner',
    });
  });

  it('does not enter remotely or accept client floor/damage/loot claims', () => {
    send('interact', { floor: 5 });
    expect(internal.floor).toBe(0);
    vi.advanceTimersByTime(500);
    enter();
    expect(internal.floor).toBe(1);
    const enemy = internal.enemies[0]!;
    const hp = enemy.hp;
    send('attack', { damage: 999999, quantity: 999999 });
    expect(enemy.hp).toBe(hp);
    expect(api).not.toHaveBeenCalled();
  });

  it('loads dojo ownership and applies skill kills through the durable loot path', async () => {
    const session = (await CaveRoom.onAuth('', { token: 'tok', ownerId: 'owner' })) as CaveSession;
    room.onJoin(client, { ownerId: 'owner' }, session);
    player = room.state.players.get(client.sessionId)!;
    // As the account has it, and nothing the account cannot have.
    api.mockClear();
    enter();
    const enemy = internal.enemies[0]!;
    Object.assign(player, { x: enemy.x - 30, y: enemy.y, dir: 2 });
    enemy.hp = 1;
    send('cast', { skill: 'rain', set: ['rain'], damage: 99999 });
    expect(internal.combat.busy).toBe(false);
    send('cast', { skill: 'spin' });
    send('attack');
    expect(enemy.hp).toBe(1);
    vi.advanceTimersByTime(150);
    internal.tick(50);
    await Promise.resolve();
    expect(enemy.hp).toBe(0);
    expect(internal.task!.killed).toBe(1);
    internal.tick(50);
    expect(internal.task!.killed).toBe(1);
    // It is in the bag, and nowhere else before the lift has gone up.
    expect(api).not.toHaveBeenCalled();
  });

  it('reduces monster damage with guard and caps healing at full health', async () => {
    const session = (await CaveRoom.onAuth('', { token: 'tok', ownerId: 'owner' })) as CaveSession;
    room.onJoin(client, { ownerId: 'owner' }, session);
    player = room.state.players.get(client.sessionId)!;
    enter();
    const enemy = internal.enemies[0]!;
    Object.assign(player, { x: enemy.x, y: enemy.y });
    internal.hp = 90;
    enemy.windup = Date.now();
    send('cast', { skill: 'guard' });
    internal.tick(50);
    expect(internal.hp).toBe(88);
    player.x = 136;
    vi.advanceTimersByTime(500);
    internal.account.arts = caveArts({ known: { heal: 1 }, set: ['heal'] });
    send('cast', { skill: 'heal' });
    vi.advanceTimersByTime(300);
    internal.tick(50);
    expect(internal.hp).toBe(100);
  });

  it('limits attack cadence and grants each kill once with a server id', async () => {
    enter();
    const enemy = internal.enemies[0]!;
    Object.assign(player, { x: enemy.x - 50, y: enemy.y });
    send('attack');
    expect(enemy.hp).toBe(enemy.maxHp - 12);
    send('attack');
    expect(enemy.hp).toBe(enemy.maxHp - 12);
    vi.advanceTimersByTime(500);
    send('attack');
    vi.advanceTimersByTime(500);
    send('attack');
    await Promise.resolve();
    expect(enemy.hp).toBe(0);
    expect(internal.task!.killed).toBe(1);
    vi.advanceTimersByTime(500);
    send('attack');
    expect(internal.task!.killed).toBe(1);
    expect(api).not.toHaveBeenCalled();
  });

  it('hurts with each blow of the sword when its edge comes down', () => {
    enter();
    internal.account.weapon = 'flame';
    const enemy = internal.enemies[0]!;
    Object.assign(enemy, { hp: 5000, maxHp: 5000 });
    Object.assign(player, { x: enemy.x - 50, y: enemy.y });
    const lost = (act: string, ms: number) => {
      // What still burns from the blow before does not count.
      internal.enemyDots.clear();
      const before = enemy.hp;
      send('attack', { act });
      expect(enemy.hp).toBe(before);
      for (let t = 0; t < ms; t += 50) {
        vi.advanceTimersByTime(50);
        Object.assign(player, { x: enemy.x - 50, y: enemy.y });
        internal.hp = 100;
        internal.tick(50);
      }
      return before - enemy.hp;
    };
    const light = lost('fla1', 1000);
    const heavy = lost('fla6', 1500);
    // It takes all the energy there is, and all of it.
    internal.combat.energy = 99;
    expect(lost('fla7', 1000)).toBe(0);
    internal.combat.energy = 100;
    const secret = lost('fla7', 4000);
    expect(light).toBeGreaterThan(0);
    expect(heavy).toBeGreaterThan(light);
    expect(secret).toBeGreaterThan(heavy);
    // Without energy there is no second one, and a blow of another sword is no blow at all.
    expect(lost('fla7', 4000)).toBe(0);
    expect(lost('fro1', 1000)).toBe(0);
  });

  it('lets nobody strike the last blow of a chain over and over', () => {
    enter();
    internal.account.weapon = 'flame';
    const enemy = internal.enemies[0]!;
    Object.assign(enemy, { hp: 90_000, maxHp: 90_000 });
    Object.assign(player, { x: enemy.x - 50, y: enemy.y });
    vi.spyOn(internal, 'rng').mockReturnValue(0.99);
    const strike = (act: string) => {
      internal.enemyDots.clear();
      internal.comboCount = 0;
      const before = enemy.hp;
      send('attack', { act });
      for (let t = 0; t < 400; t += 50) {
        vi.advanceTimersByTime(50);
        Object.assign(player, { x: enemy.x - 50, y: enemy.y });
        internal.hp = 100;
        internal.tick(50);
      }
      return before - enemy.hp;
    };
    const inTurn = ['fla1', 'fla2', 'fla3', 'fla4', 'fla5'].map(strike);
    expect(inTurn[4]).toBeGreaterThan(inTurn[0]!);
    expect(strike('fla5')).toBe(inTurn[0]);
    expect(strike('fla5')).toBe(inTurn[0]);
  });

  /** Holds everybody in place while a blow runs its course, and says when whom it hurt. */
  const watch = (foes: CaveEnemy[], at: { x: number; y: number }[], act: string, dir: number, ms: number) => {
    const full = foes.map((e) => e.hp);
    const when: (number | null)[] = foes.map(() => null);
    const [x, y] = [player.x, player.y];
    internal.nextAction = 0;
    send('attack', { act, dir });
    for (let t = 25; t <= ms; t += 25) {
      vi.advanceTimersByTime(25);
      foes.forEach((e, i) => Object.assign(e, at[i], { windup: 0, nextAttack: Infinity }));
      Object.assign(player, { x, y });
      internal.hp = 100;
      internal.tick(25);
      foes.forEach((e, i) => {
        if (when[i] === null && e.hp < full[i]!) when[i] = t;
      });
    }
    return when;
  };
  /** Two foes in one line to the right of the player, on open ground. */
  const row = (near: number, far: number) => {
    enter();
    internal.layout = { ...internal.layout, blockers: [] };
    const foes = internal.enemies.slice(0, 2);
    internal.enemies = foes;
    Object.assign(player, { x: 400, y: 400 });
    const at = [
      { x: 400 + near, y: 400 },
      { x: 400 + far, y: 404 },
    ];
    foes.forEach((e, i) => Object.assign(e, at[i], { hp: 5000, maxHp: 5000 }));
    return { foes, at };
  };

  it('lets an arrow fly before it hurts, and rock stop it', () => {
    const { foes, at } = row(120, 280);
    internal.account.weapon = 'bow_hunter';
    const [near, far] = watch(foes, at, 'cun1', 2, 1500);
    // Let go at the end of the draw, then as long as the way takes; it stays in the first.
    expect(near).toBeGreaterThan(368 + 120);
    expect(near).toBeLessThan(700);
    expect(far).toBeNull();
    // The heavy shot goes through both, the further one later.
    const [first, second] = watch(foes, at, 'cun4', 2, 2500);
    expect(second!).toBeGreaterThan(first! + 100);
    const shot = emittedEffects().filter((e) => e.shot);
    expect(shot.length).toBe(2);
    expect(shot[0]!.shot!.far).toBeCloseTo(120, 0);
    // A pillar in between.
    internal.layout = { ...internal.layout, blockers: [{ x: 440, y: 340, w: 30, h: 120 }] };
    expect(watch(foes, at, 'cun1', 2, 1500)).toEqual([null, null]);
    // Somebody further off in the open is a better target than the one behind the pillar.
    at[1] = { x: 440, y: 580 };
    Object.assign(foes[1]!, at[1]);
    const [behind, open] = watch(foes, at, 'cun1', 2, 1500);
    expect(behind).toBeNull();
    expect(open).not.toBeNull();
  });

  it('makes a shot stronger the longer the string is held, by its own clock', () => {
    const { foes, at } = row(120, 280);
    internal.account.weapon = 'bow_hunter';
    internal.rng = () => 0.99;
    const pass = (ms: number) => {
      for (let t = 0; t < ms; t += 25) {
        vi.advanceTimersByTime(25);
        foes.forEach((e, i) => Object.assign(e, at[i], { windup: 0, nextAttack: Infinity }));
        internal.hp = 100;
        internal.comboCount = 0;
        internal.tick(25);
      }
    };
    /** What a shot takes from the first in line when the string is held for so long. */
    const shoot = (held: number | null, extra = {}) => {
      internal.nextAction = 0;
      pass(1200);
      foes[0]!.hp = 5000;
      send('attack', { act: 'cun1', dir: 2, ...(held === null ? {} : { draw: true }), ...extra });
      if (held !== null) {
        pass(held);
        expect(foes[0]!.hp).toBe(5000);
        send('loose', { dir: 2, ...extra });
      }
      pass(1000);
      return 5000 - foes[0]!.hp;
    };
    const tap = shoot(100);
    const full = shoot(1100);
    expect(shoot(null)).toBe(tap);
    expect(tap).toBeGreaterThan(0);
    expect(full / tap).toBeGreaterThan(3.1);
    expect(full / tap).toBeLessThan(3.8);
    const half = shoot(650);
    expect(half).toBeGreaterThan(tap);
    expect(half).toBeLessThan(full);
    // Held for ever is no stronger than full, and what the client says of it counts for nothing.
    expect(shoot(5000)).toBe(full);
    expect(shoot(100, { charge: 1, held: 5000, at: 0 })).toBe(tap);
    // Let go without a string in the hand, or twice: nothing flies.
    foes[0]!.hp = 5000;
    send('loose', { dir: 2 });
    pass(800);
    expect(foes[0]!.hp).toBe(5000);
    // Further off only a strong shot gets there.
    at[0] = { x: 400 + 260, y: 400 };
    expect(shoot(100)).toBe(0);
    expect(shoot(1100)).toBeGreaterThan(0);
  });

  it('eases the string back when the archer leaps or thinks better of it', () => {
    const { foes, at } = row(120, 280);
    internal.account.weapon = 'bow_hunter';
    const pass = (ms: number) => {
      for (let t = 0; t < ms; t += 25) {
        vi.advanceTimersByTime(25);
        foes.forEach((e, i) => Object.assign(e, at[i], { windup: 0, nextAttack: Infinity }));
        internal.tick(25);
      }
    };
    for (const stop of [() => send('dodge', { dx: 0, dy: 1 }), () => send('loose', { off: true })]) {
      internal.nextAction = 0;
      internal.dodgeCooldownUntil = 0;
      Object.assign(player, { x: 400, y: 400, moving: false });
      send('attack', { act: 'cun1', dir: 2, draw: true });
      pass(600);
      stop();
      pass(400);
      send('loose', { dir: 2 });
      pass(1000);
      expect(foes[0]!.hp).toBe(5000);
    }
    expect(emittedEffects().filter((e) => e.shot)).toHaveLength(0);
  });

  it('lets the archer walk with the string held, slowly, and shoot from where that led', () => {
    const { foes, at } = row(120, 280);
    internal.account.weapon = 'bow_hunter';
    internal.nextAction = 0;
    const pass = (ms: number) => {
      for (let t = 0; t < ms; t += 25) {
        vi.advanceTimersByTime(25);
        foes.forEach((e, i) => Object.assign(e, at[i], { windup: 0, nextAttack: Infinity }));
        internal.tick(25);
      }
    };
    pass(50);
    const pace = () => internal.speedWithSoiled(internal.playerSpeedFor({}, player), player);
    expect(pace()).toBe(PLAYER_SPEED);
    send('attack', { act: 'cun1', dir: 2, draw: true });
    pass(300);
    expect(pace()).toBe(PLAYER_SPEED * DRAWN_PACE);
    player.moving = true;
    pass(800);
    player.moving = false;
    send('loose', { dir: 2 });
    pass(1000);
    expect(foes[0]!.hp).toBeLessThan(5000);
    expect(pace()).toBe(PLAYER_SPEED);
    // The third shot is taken in a leap: it flies at once, whatever the page says about the string.
    internal.account.weapon = 'bow_light';
    internal.nextAction = 0;
    send('attack', { act: 'cun3', dir: 2, draw: true });
    expect(internal.drawing).toBeNull();
    expect(pace()).toBe(PLAYER_SPEED);
    const before = foes[0]!.hp;
    pass(1000);
    expect(foes[0]!.hp).toBeLessThan(before);
  });

  it('lets an arrow in the air reach its mark when the archer leaps away', () => {
    const { foes } = row(180, 240);
    internal.account.weapon = 'bow_hunter';
    internal.nextAction = 0;
    const hp = foes[0]!.hp;
    const pass = (ms: number) => {
      for (let t = 0; t < ms; t += 25) {
        vi.advanceTimersByTime(25);
        foes.forEach((e) => Object.assign(e, { y: 400, windup: 0, nextAttack: Infinity }));
        internal.tick(25);
      }
    };
    send('attack', { act: 'cun1', dir: 2 });
    const { lands } = swordHit('bow_hunter', 'cun1')!;
    pass(lands[0]! + 50);
    expect(foes[0]!.hp).toBe(hp);
    send('dodge', { dx: 0, dy: 1 });
    pass(700);
    expect(foes[0]!.hp).toBeLessThan(hp);
    // Not let go yet: leaping away breaks the shot off.
    const left = foes[0]!.hp;
    internal.nextAction = 0;
    internal.dodgeCooldownUntil = 0;
    send('attack', { act: 'cun1', dir: 2 });
    pass(50);
    send('dodge', { dx: 0, dy: -1 });
    pass(1200);
    expect(foes[0]!.hp).toBe(left);
  });

  it('runs a spear through a row, but not through whoever stands beside it', () => {
    const { foes, at } = row(60, 120);
    internal.account.weapon = 'spear_iron';
    expect(watch(foes, at, 'thu1', 2, 800).every(Boolean)).toBe(true);
    at[1] = { x: 420, y: 480 };
    expect(watch(foes, at, 'thu1', 2, 800)[1]).toBeNull();
  });

  describe('weapons with ways of their own', () => {
    /** Lets time go by with everybody rooted to the spot, and counts how often each of them is hurt. */
    const watched = (foes: CaveEnemy[], act: string, ms: number, rooted = true) => {
      const at = foes.map((e) => ({ x: e.x, y: e.y }));
      const hurt = foes.map(() => [] as number[]);
      internal.nextAction = 0;
      send('attack', { act, dir: 2 });
      for (let t = 25; t <= ms; t += 25) {
        const before = foes.map((e) => e.hp);
        vi.advanceTimersByTime(25);
        foes.forEach((e, i) => {
          Object.assign(e, { nextAttack: Infinity, windup: 0 });
          if (rooted) Object.assign(e, at[i]);
        });
        internal.hp = 100;
        internal.tick(25);
        foes.forEach((e, i) => e.hp < before[i]! && hurt[i]!.push(t));
      }
      return hurt;
    };

    it('hurts with a boomerang on its way out and again on its way back', () => {
      const { foes } = row(80, 170);
      internal.account.weapon = 'boomerang_wind';
      const [near, far] = watched(foes, 'boo1', 1500);
      expect(near).toHaveLength(2);
      expect(far).toHaveLength(2);
      // First past the near one, and home past them the other way round.
      expect(near![0]).toBeLessThan(far![0]!);
      expect(near![1]).toBeGreaterThan(far![1]!);
      // Back in the hand by the time the next one can be thrown.
      expect(near![1]).toBeLessThan(swordHit('boomerang_wind', 'boo1')!.pace + 50);
      expect(emittedEffects().findLast((e) => e.shot)?.shot?.back).toBeGreaterThan(500);
    });

    it('sends the light of a wand to three at once, each its own way', () => {
      const { foes } = row(120, 150);
      Object.assign(foes[1]!, { x: 500, y: 460 });
      internal.account.weapon = 'wand_dawn';
      const [one, other] = watched(foes, 'dua4', 1500);
      expect([one!.length, other!.length]).toEqual([1, 1]);
      const fan = emittedEffects().findLast((e) => e.shot)!.shot!.fan!;
      expect(fan).toHaveLength(3);
      expect(new Set(fan.map((s) => s.angle.toFixed(2))).size).toBe(3);
    });

    it('finishes with a dagger where it always hurts most, and cuts all around from the dark', () => {
      const { foes } = row(70, 150);
      internal.account.weapon = 'dagger_night';
      const [near] = watched(foes, 'gam4', 1200);
      expect(near).toHaveLength(2);
      const struck = emittedEffects().filter((e) => e.kind === 'hit' || e.kind === 'crit');
      expect(struck.at(-1)!.kind).toBe('crit');
      internal.combat.energy = 100;
      const [one, other] = watched(foes, 'gam5', 2200);
      // The near one still bleeds from before; the other begins to under the blows.
      expect(one!.length).toBeGreaterThanOrEqual(6);
      expect(other).toHaveLength(7);
    });

    it("draws people near with a whip, but not the great ones, and not into one's arms", () => {
      const { foes } = row(120, 130);
      foes[1]!.isBoss = true;
      internal.account.weapon = 'whip_serpent';
      const slid = new Set<string>();
      const tick = internal.tick.bind(internal);
      vi.spyOn(internal, 'tick').mockImplementation((ms: number) => {
        tick(ms);
        for (const id of (internal as unknown as { thrown: Map<string, unknown> }).thrown.keys())
          slid.add(id);
      });
      const [hurt] = watched(foes, 'roi3', 1200, false);
      expect(hurt!.length).toBeGreaterThan(0);
      expect(foes[0]!.x).toBeLessThan(480);
      expect(foes[0]!.x).toBeGreaterThan(430);
      expect(foes[1]!.hp).toBeLessThan(5000);
      expect([...slid]).toEqual([foes[0]!.id]);
    });
  });

  it('steps into a blow with the shield and throws back whoever it hits, but not the great ones', () => {
    const { foes } = row(90, 100);
    internal.account.weapon = 'shield_bronze';
    internal.layout = { ...internal.layout, blockers: [] };
    const pass = (ms: number) => {
      for (let t = 0; t < ms; t += 25) {
        vi.advanceTimersByTime(25);
        for (const e of foes) e.nextAttack = Infinity;
        internal.hp = 100;
        internal.tick(25);
      }
    };
    foes[1]!.isBoss = true;
    Object.assign(foes[0]!, { windup: Date.now() + 5000 });
    internal.nextAction = 0;
    send('attack', { act: 'khi4', dir: 2 });
    pass(300);
    // The feet stay where they are until the step.
    expect(player.x).toBe(400);
    pass(500);
    expect(player.x).toBeGreaterThan(430);
    expect(player.x).toBeLessThan(foes[1]!.x);
    expect(foes[0]!.hp).toBeLessThan(5000);
    expect(foes[0]!.x).toBeGreaterThan(560);
    expect(foes[0]!.windup).toBe(0);
    expect(foes[1]!.hp).toBeLessThan(5000);
    expect(foes[1]!.x).toBeLessThan(540);
    expect(emittedEffects().filter((e) => e.kind === 'rush')).toHaveLength(1);
    // Rock right behind somebody stops them.
    Object.assign(player, { x: 400, y: 400 });
    Object.assign(foes[0]!, { x: 470, y: 400, hp: 5000 });
    foes[1]!.hp = 0;
    internal.layout = { ...internal.layout, blockers: [{ x: 510, y: 340, w: 30, h: 120 }] };
    internal.nextAction = 0;
    send('attack', { act: 'khi4', dir: 2 });
    pass(900);
    expect(foes[0]!.hp).toBeLessThan(5000);
    expect(foes[0]!.x).toBeLessThan(510);
  });

  it('hurts less behind a shield, and least of all under the golden shell', () => {
    enter();
    const hurt = (weapon: string) => {
      internal.account.weapon = weapon;
      internal.dodgeInvulnUntil = 0;
      internal.hp = 100;
      (
        internal as unknown as {
          applyPlayerDamage(p: PlayerState, n: number, now: number, kind: string): void;
        }
      ).applyPlayerDamage(player, 40, Date.now(), 'hurt');
      return 100 - internal.hp;
    };
    expect(hurt('sword_iron')).toBe(40);
    expect(hurt('shield_bronze')).toBe(34);
    expect(hurt('shield_turtle')).toBe(30);
    internal.nextAction = 0;
    internal.combat.energy = 100;
    send('attack', { act: 'khi5', dir: 2 });
    vi.advanceTimersByTime(3000);
    expect(hurt('shield_turtle')).toBe(15);
    vi.advanceTimersByTime(6000);
    expect(hurt('shield_turtle')).toBe(30);
  });

  it('digs essence out of a mine in three blows, more with the right gem, and brings the roof down on whoever stays', () => {
    into('mine');
    expect(internal.open).toBe(true);
    const [ore, second] = internal.ores;
    Object.assign(player, { x: 500, y: 400 });
    send('interact');
    expect(ore!.hp).toBe(3);
    const dig = (o: CaveOre) => {
      Object.assign(player, { x: o.x, y: o.y + 40 });
      const before = internal.journey!.state.bag.essence;
      for (let i = 0; i < 4; i++) {
        vi.advanceTimersByTime(500);
        send('interact');
      }
      expect(o.hp).toBe(0);
      return internal.journey!.state.bag.essence - before;
    };
    expect(dig(ore!)).toBe(2);
    wear({ id: 'vein', level: 3 });
    expect(dig(second!)).toBe(3);
    vi.advanceTimersByTime(7000);
    internal.tick(50);
    expect(emittedEffects().some((e) => e.label === 'ĐÁ RƠI!')).toBe(true);
    const hp = internal.hp;
    vi.advanceTimersByTime(950);
    internal.tick(50);
    expect(internal.hp).toBeLessThan(hp);
  });

  it('loads dynamic floor blockers per floor and steers enemies cleanly around obstacles', () => {
    expect(internal.world().blockers).toEqual(caveFloorLayout(0).blockers);
    enter();
    expect(internal.world().blockers).toEqual(caveFloorLayout(1).blockers);

    // Floor 1 has pillar p1 at x: 396..460, y: 236..276. Place enemy on left, player on right.
    const enemy = internal.enemies[0]!;
    enemy.x = 376;
    enemy.y = 256;
    player.x = 500;
    player.y = 256;
    for (let i = 0; i < 20; i++) {
      vi.advanceTimersByTime(50);
      internal.tick(50);
      expect(isWalkable(enemy.x, enemy.y, internal.layout.blockers)).toBe(true);
    }
    // Enemy moved around the pillar instead of standing frozen or clipping through
    expect(Math.hypot(enemy.x - 376, enemy.y - 256)).toBeGreaterThan(10);
  });

  it('supports dodge roll with obstacle clamping, i-frames, cooldown and swift_dodge blessing', () => {
    enter();
    const enemy = internal.enemies[0]!;
    // Position player right next to enemy and facing into Floor 1 pillar p1 (x: 396..460, y: 236..276)
    player.x = 340;
    player.y = 256;
    player.dir = 2;
    enemy.x = 340;
    enemy.y = 256;
    enemy.windup = Date.now() + 50;

    send('dodge', { dx: 1, dy: 0 });
    expect(internal.dodgeCooldownUntil).toBe(Date.now() + CAVE_DODGE.cooldownMs);
    expect(internal.dodgeInvulnUntil).toBe(Date.now() + CAVE_DODGE.invulnMs);
    expect(emittedEffects().some((e) => e.kind === 'dodge')).toBe(true);

    // Advance through enemy hit while in i-frames -> zero damage taken!
    vi.advanceTimersByTime(100);
    internal.tick(100);
    expect(internal.hp).toBe(100);

    // Finish dodge -> clamped cleanly outside pillar p1
    vi.advanceTimersByTime(120);
    internal.tick(100);
    expect(player.x).toBeLessThan(396);
    expect(isWalkable(player.x, player.y, internal.layout.blockers)).toBe(true);

    // The gem of the wind brings it back sooner
    wear({ id: 'wind', level: 3 });
    vi.advanceTimersByTime(CAVE_DODGE.cooldownMs);
    const t0 = Date.now();
    send('dodge', { dx: -1, dy: 0 });
    expect(internal.dodgeCooldownUntil).toBe(t0 + Math.round(CAVE_DODGE.cooldownMs * 0.7));
  });

  it('consumes potions authoritatively with cooldown and heals up to maxHp', async () => {
    enter();
    internal.hp = 40;
    send('potion', { requestId: 'potion-use-1' });
    await Promise.resolve();
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'use_potion', requestId: 'potion-use-1' }),
    );
    expect(internal.hp).toBe(40 + CAVE_POTION.healAmount);
    expect(internal.account.potions).toBe(1);
    expect(emittedEffects().some((e) => e.kind === 'potion' && e.amount === CAVE_POTION.healAmount)).toBe(
      true,
    );

    // Blocked while on cooldown
    send('potion', { requestId: 'potion-use-2' });
    await Promise.resolve();
    expect(api).toHaveBeenCalledTimes(1);

    // After cooldown heals capped at maxHp (100)
    vi.advanceTimersByTime(CAVE_POTION.cooldownMs + 100);
    send('potion', { requestId: 'potion-use-2' });
    await Promise.resolve();
    expect(internal.hp).toBe(100);
    expect(internal.account.potions).toBe(0);

    // Cannot drink when empty
    internal.hp = 50;
    vi.advanceTimersByTime(CAVE_POTION.cooldownMs + 100);
    send('potion', { requestId: 'potion-use-3' });
    await Promise.resolve();
    expect(api).toHaveBeenCalledTimes(2);
  });

  it('applies combo multiplier, crits, weapon passives (bleed/burn/frost/mana_siphon/armor_break) and lifesteal', () => {
    enter();
    const target = internal.enemies[0]!;
    const neighbor = internal.enemies[1]!;
    target.hp = 500;
    target.maxHp = 500;
    target.isElite = true;
    neighbor.hp = 200;
    neighbor.maxHp = 200;
    neighbor.x = target.x + 50;
    neighbor.y = target.y;
    Object.assign(player, { x: target.x - 40, y: target.y });

    // 1) Iron sword armor_break (+15% vs Elite/Boss)
    internal.account.weapon = 'iron'; // base 22
    send('attack');
    expect(target.hp).toBe(500 - Math.round(22 * 1.15)); // 25

    // 2) Every blow that strikes brings energy, and the crystal sword two fifths more of it
    const gained = (weapon: string) => {
      internal.account.weapon = weapon;
      internal.combat.energy = 50;
      internal.basicComboStep = 1;
      vi.advanceTimersByTime(2000);
      send('attack');
      return internal.combat.energy - 50;
    };
    const plain = gained('iron');
    expect(plain).toBeGreaterThan(2);
    expect(gained('crystal') / plain).toBeCloseTo(1.4, 5);
    vi.advanceTimersByTime(500);
    send('attack');

    // 3) Ancient sword bleed (DoT over 3s) + 3-Hit Combo Finisher (1.25x & cleaves neighbor within 104px!)
    internal.account.weapon = 'ancient'; // base 55
    const hpBeforeBleed = target.hp;
    const neighborBeforeCleave = neighbor.hp;
    vi.advanceTimersByTime(500);
    send('attack');
    // Hit 3 Finisher strikes both
    const bleedHitDmg = Math.round(55 * 1.25 * 1.1);
    expect(target.hp).toBe(hpBeforeBleed - bleedHitDmg);
    expect(neighbor.hp).toBeLessThan(neighborBeforeCleave);
    expect(target.statusBleedUntil).toBeGreaterThan(Date.now());
    const hpAfterDirect = target.hp;
    vi.advanceTimersByTime(1050);
    internal.tick(50);
    expect(target.hp).toBeLessThan(hpAfterDirect);

    // 4) Flame sword burn splash (25% splash to neighbor within 104px)
    internal.account.weapon = 'flame';
    const neighborBefore = neighbor.hp;
    vi.advanceTimersByTime(500);
    send('attack');
    expect(neighbor.hp).toBeLessThan(neighborBefore);

    // 5) Frost sword crit + slow, and a gem that drinks
    target.hp = 500;
    internal.account.weapon = 'frost';
    wear({ id: 'thirst', level: 3 });
    internal.hp = 50;
    internal.rng = () => 0.01; // force crit
    vi.advanceTimersByTime(500);
    send('attack');
    expect(emittedEffects().some((e) => e.kind === 'crit')).toBe(true);
    expect(target.statusSlowUntil).toBeGreaterThan(Date.now());
    expect(internal.hp).toBeGreaterThan(50);
  });

  it('triggers environmental hazards (healing spring, frost slow & lava damage) softened by a skin of stone', () => {
    internal.account.highestFloor = 13;
    enter(13);
    vi.advanceTimersByTime(700);
    internal.enemies = []; // isolate environmental hazards from monster aggro
    const lava = internal.layout.hazards.find((h) => h.kind === 'lava_pool')!;
    Object.assign(player, { x: lava.x, y: lava.y });
    internal.tick(50);
    expect(internal.hp).toBe(100 - lava.damagePerTick);
    expect(emittedEffects().some((e) => e.kind === 'hazard_tick')).toBe(true);

    wear({ id: 'skin', level: 3 }, { id: 'heart', level: 3 });
    expect(internal.maxHp).toBe(135);
    const hpBefore = internal.hp;
    vi.advanceTimersByTime(lava.tickMs + 100);
    internal.tick(50);
    expect(internal.hp).toBe(hpBefore - Math.ceil(lava.damagePerTick * 0.84));

    // Frost patch on Floor 11 slows movement speed
    vi.advanceTimersByTime(700);
    send('retreat');
    vi.advanceTimersByTime(700);
    enter(11);
    vi.advanceTimersByTime(700);
    internal.enemies = [];
    const frost = internal.layout.hazards.find((h) => h.kind === 'frost_patch')!;
    Object.assign(player, { x: frost.x, y: frost.y });
    expect(internal.playerSpeedFor({}, player)).toBeCloseTo(150 * (frost.slowFactor ?? 0.72), 1);

    // Healing spring on Floor 2 restores HP
    vi.advanceTimersByTime(700);
    send('retreat');
    vi.advanceTimersByTime(700);
    enter(2);
    vi.advanceTimersByTime(700);
    internal.enemies = [];
    const spring = internal.layout.hazards.find((h) => h.kind === 'healing_spring')!;
    internal.hp = 60;
    Object.assign(player, { x: spring.x, y: spring.y });
    internal.tick(50);
    expect(internal.hp).toBe(60 + spring.healPerTick);
  });

  it('drives multi-phase transitions for Mini-Boss (Floor 5) and 3-phase Final Boss (Floor 18)', () => {
    internal.account.highestFloor = 18;
    // Floor 5 Mini-Boss (2 phases)
    enter(5);
    vi.advanceTimersByTime(700);
    const miniBoss = internal.enemies.find((e) => e.isBoss)!;
    expect(miniBoss.phase).toBe(1);
    miniBoss.hp = Math.floor(miniBoss.maxHp * 0.48);
    Object.assign(player, { x: miniBoss.x - 40, y: miniBoss.y });
    send('attack');
    expect(miniBoss.phase).toBe(2);
    expect(miniBoss.enraged).toBe(true);
    expect(emittedEffects().some((e) => e.kind === 'boss_phase')).toBe(true);

    // Floor 18 Final Boss (3 phases)
    vi.advanceTimersByTime(700);
    send('retreat');
    vi.advanceTimersByTime(700);
    enter(18);
    vi.advanceTimersByTime(700);
    const finalBoss = internal.enemies.find((e) => e.isBoss)!;
    expect(finalBoss.phase).toBe(1);
    expect(finalBoss.maxPhases).toBe(3);

    finalBoss.hp = Math.floor(finalBoss.maxHp * 0.6);
    internal.tick(50);
    expect(finalBoss.phase).toBe(2);
    expect(finalBoss.enraged).toBeFalsy();

    finalBoss.hp = Math.floor(finalBoss.maxHp * 0.3);
    internal.tick(50);
    expect(finalBoss.phase).toBe(3);
    expect(finalBoss.enraged).toBe(true);

    // Telegraph locks meteor target so moving out dodges it cleanly
    finalBoss.attackKind = 'meteor';
    finalBoss.windup = 0;
    finalBoss.nextAttack = 0;
    Object.assign(player, { x: finalBoss.x - 100, y: finalBoss.y });
    internal.tick(50);
    expect(finalBoss.windup).toBeGreaterThan(0);
    expect(finalBoss.targetX).toBe(player.x);
    expect(finalBoss.targetY).toBe(player.y);
    // Walk away from locked meteor spot
    player.x = finalBoss.x - 280;
    vi.advanceTimersByTime(800);
    internal.tick(50);
    expect(internal.hp).toBe(100);
  });

  it('telegraphs attacks with floor-entry spawn grace, permits dodging and rescues defeated players', () => {
    enter();
    const enemy = internal.enemies[0]!;
    Object.assign(player, { x: enemy.x, y: enemy.y });
    // Floor-entry 1500ms spawn grace prevents instant swing during camera fade-in (enter() only advanced 700ms)
    internal.tick(50);
    expect(internal.hp).toBe(100);
    expect(enemy.windup).toBe(0);

    // After spawn grace expires, enemy starts a fair 850ms windup telegraph
    vi.advanceTimersByTime(900);
    internal.tick(50);
    expect(internal.hp).toBe(100);
    expect(enemy.windup).toBeGreaterThan(0);
    expect(enemy.windupDuration).toBe(850);

    // Move out of range before windup completes -> dodged cleanly
    player.x = 136;
    vi.advanceTimersByTime(900);
    internal.tick(50);
    expect(internal.hp).toBe(100);

    // Wait for fair 1650ms cooldown, stand inside hit zone at 1 HP -> defeated & rescued to Floor 0
    Object.assign(player, { x: enemy.x, y: enemy.y });
    internal.hp = 1;
    vi.advanceTimersByTime(1700);
    internal.tick(50);
    expect(enemy.windup).toBeGreaterThan(0);
    vi.advanceTimersByTime(900);
    internal.tick(50);
    expect(internal.floor).toBe(0);
    expect(internal.hp).toBe(100);
  });

  it('rejects combat-floor trades, allows camp trades with pending loot flush, and serializes concurrent purchases', async () => {
    // Combat floor trades must always be rejected (anti-cheat)
    enter();
    send('buy', { requestId: 'purchase-combat-1', item: 'iron' });
    send('buy_potion', { requestId: 'potion-combat-1', quantity: 2 });
    expect(api).not.toHaveBeenCalled();

    // Return to Floor 0 Camp -> trading works cleanly from anywhere in Camp (even at spawn)
    vi.advanceTimersByTime(700);
    send('retreat');
    expect(internal.floor).toBe(0);
    Object.assign(player, CAVE_SPAWN);
    send('buy', { requestId: 'purchase-123', item: 'iron' });
    send('buy', { requestId: 'purchase-456', item: 'crystal' });
    expect(api).toHaveBeenCalledTimes(1);
    expect(client.send).toHaveBeenCalledWith('cave:trade', expect.objectContaining({ ok: false }));
    await Promise.resolve();

    send('buy_potion', { requestId: 'potion-buy-2', quantity: 2 });
    await Promise.resolve();
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'buy_potion', requestId: 'potion-buy-2', quantity: 2 }),
    );
    send('sell', { requestId: 'sell-ores-1' });
    await Promise.resolve();
    expect(api).toHaveBeenCalledWith(expect.objectContaining({ action: 'sell', requestId: 'sell-ores-1' }));
  });

  it('cancels active boss windup on phase shift and prevents accidental exit at CAVE_SPAWN', () => {
    // Pressing E at CAVE_SPAWN on Floor 0 must NOT trigger cave:exit!
    Object.assign(player, CAVE_SPAWN);
    send('interact');
    expect(client.send).not.toHaveBeenCalledWith('cave:exit', expect.anything());

    // Enter Floor 18 Final Boss, start a cone_slam windup, then cross Phase 2 threshold mid-windup
    internal.account.highestFloor = 18;
    vi.advanceTimersByTime(700);
    enter(18);
    vi.advanceTimersByTime(700);
    // Pressing E at CAVE_SPAWN on Floor 18 must NOT accidentally retreat to Floor 0!
    Object.assign(player, CAVE_SPAWN);
    send('interact');
    expect(internal.floor).toBe(18);

    const boss = internal.enemies.find((e) => e.isBoss)!;
    boss.attackKind = 'cone_slam';
    boss.windup = Date.now() + 500;
    boss.windupDuration = 1000;
    boss.aimAngle = 0;
    boss.hp = Math.floor(boss.maxHp * 0.62);
    internal.tick(50);
    expect(boss.phase).toBe(2);
    // Windup MUST be cancelled so phase shift never fires an untelegraphed laser!
    expect(boss.windup).toBe(0);
    expect(boss.nextAttack).toBeGreaterThan(Date.now());
  });

  it('drains multi-item pendingLoot completely before trade(sell), reloads on trade error, and supports action=refresh', async () => {
    // Queue 3 pending loots while on Floor 0 and immediately issue sell -> all 3 loots MUST finish before sell!
    const callOrder: string[] = [];
    api.mockImplementation(async (req: { action: string; item?: string; quantity?: number }) => {
      callOrder.push(req.action === 'loot' ? `loot:${req.item}:${req.quantity}` : req.action);
      const cur = structuredClone(internal.account);
      if (req.action === 'loot' && req.item && req.quantity) {
        cur.resources[req.item as keyof typeof cur.resources] += req.quantity;
      } else if (req.action === 'sell') {
        cur.coin += 500;
        cur.resources = emptyCaveResources();
      } else if (req.action === 'load') {
        cur.coin = 777;
        cur.resources = emptyCaveResources();
      }
      return cur;
    });

    internal.pendingLoot.push(
      { requestId: 'loot-a', action: 'loot', item: 'stone', quantity: 2, x: 100, y: 100 } as never,
      { requestId: 'loot-b', action: 'loot', item: 'iron', quantity: 3, x: 120, y: 100 } as never,
      { requestId: 'loot-c', action: 'loot', item: 'crystal', quantity: 1, x: 140, y: 100 } as never,
    );

    send('sell', { requestId: 'sell-after-drain-1' });
    // Wait for microtasks to finish draining all 3 loots + sell
    for (let i = 0; i < 10; i++) await Promise.resolve();

    expect(callOrder).toEqual(['loot:stone:2', 'loot:iron:3', 'loot:crystal:1', 'sell']);
    expect(internal.pendingLoot).toHaveLength(0);
    expect(internal.account.coin).toBe(1500);
    expect(internal.account.resources.crystal).toBe(0);

    // Trade failure MUST reload authoritative account via action='load' so phantom ores never stick in HUD!
    internal.account.resources.iron = 99;
    api.mockRejectedValueOnce(new Error('Không còn khoáng sản để bán.'));
    send('sell', { requestId: 'sell-phantom-1' });
    for (let i = 0; i < 6; i++) await Promise.resolve();
    expect(internal.account.resources.iron).toBe(0);
    expect(internal.account.coin).toBe(777);
    expect(client.send).toHaveBeenCalledWith(
      'cave:trade',
      expect.objectContaining({ ok: false, message: 'Không còn khoáng sản để bán.' }),
    );

    // Explicit refresh action reloads Postgres state and pushes updated snapshot
    api.mockResolvedValueOnce(makeAccount({ coin: 2026, resources: { ...emptyCaveResources(), stone: 5 } }));
    send('refresh');
    for (let i = 0; i < 4; i++) await Promise.resolve();
    expect(internal.account.coin).toBe(2026);
    expect(internal.account.resources.stone).toBe(5);
  });

  it('opens the way to the guardian of the world only while its hall is open, and only from the camp', async () => {
    vi.stubEnv('WORLD_BOSS_EVERY_MIN', '');
    const settle = async () => {
      for (let i = 0; i < 12; i++) await Promise.resolve();
    };
    const kept = new Map<string, string>();
    const { redis } = getDeps();
    Object.assign(redis, {
      get: vi.fn(async (key: string) => kept.get(key) ?? null),
      set: vi.fn(async (key: string, value: string) => void kept.set(key, value)),
    });
    const evening = worldBossComes(Date.parse('2026-12-26T05:00:00Z'));
    vi.setSystemTime(evening - WORLD_BOSS.warnMs - 60_000);
    send('guardian');
    await settle();
    expect(client.send).not.toHaveBeenCalledWith('cave:guardian', {});
    internal.tick(50);
    expect(broadcastSpy).not.toHaveBeenCalledWith('notice', expect.objectContaining({ kind: 'info' }));

    vi.setSystemTime(evening - 60_000);
    internal.tick(50);
    internal.tick(50);
    const told = broadcastSpy.mock.calls.filter(([, m]) =>
      String((m as { text?: string })?.text).includes('Điện'),
    );
    expect(told).toHaveLength(1);
    send('guardian');
    await settle();
    expect(client.send).toHaveBeenCalledWith('cave:guardian', {});
    expect(kept.get('guardian:entry:owner')).toBe('1');

    // Fallen for tonight.
    (client.send as ReturnType<typeof vi.fn>).mockClear();
    kept.set('world:boss:over', '2026-12-26');
    vi.advanceTimersByTime(3000);
    send('guardian');
    await settle();
    expect(client.send).not.toHaveBeenCalledWith('cave:guardian', {});

    // Nobody slips away from a fight below by this door.
    kept.clear();
    enter();
    send('guardian');
    await settle();
    expect(client.send).not.toHaveBeenCalledWith('cave:guardian', {});
    vi.unstubAllEnvs();
  });

  it('never auto-warps on CAVE_EXIT interact: emits cave:confirm_exit on Floor 0/cleared floors and ignores during active combat', async () => {
    // 1. Floor 0 near CAVE_EXIT -> emits cave:confirm_exit (NEVER instant cave:exit!)
    Object.assign(player, CAVE_EXIT);
    send('interact');
    expect(client.send).not.toHaveBeenCalledWith('cave:exit', expect.anything());
    expect(client.send).toHaveBeenCalledWith('cave:confirm_exit', { mode: 'exit_town' });

    // Explicit exit_town flushes and emits cave:exit
    send('exit_town');
    for (let i = 0; i < 4; i++) await Promise.resolve();
    expect(client.send).toHaveBeenCalledWith('cave:exit', {});
    (client.send as ReturnType<typeof vi.fn>).mockClear();

    // 2. Active combat floor near CAVE_EXIT (monsters alive!) -> IGNORED, never retreats or opens confirm dialog
    vi.advanceTimersByTime(700);
    enter();
    expect(internal.floor).toBe(1);
    Object.assign(player, CAVE_EXIT);
    vi.advanceTimersByTime(700);
    send('interact');
    expect(internal.floor).toBe(1);
    expect(client.send).not.toHaveBeenCalledWith('cave:confirm_exit', expect.anything());
    expect(client.send).not.toHaveBeenCalledWith('cave:exit', expect.anything());

    // 3. Cleared combat floor near CAVE_EXIT -> emits cave:confirm_exit { mode: 'retreat' }, stays on floor until confirmed
    internal.enemies.forEach((e) => {
      e.hp = 0;
    });
    internal.tick(50);
    expect(internal.open).toBe(true);
    vi.advanceTimersByTime(700);
    send('interact');
    expect(internal.floor).toBe(1);
    expect(client.send).toHaveBeenCalledWith('cave:confirm_exit', { mode: 'retreat' });
  });

  it('rejects laser hits behind the caster (rawDot < 0) and enforces tightened halfWidth = 26', () => {
    internal.account.highestFloor = 10;
    enter(10);
    vi.advanceTimersByTime(700);
    const wraith = internal.enemies.find((e) => e.attackKind === 'laser')!;
    // Isolate wraith
    internal.enemies = [wraith];
    wraith.x = 600;
    wraith.y = 400;
    const geom = caveAttackGeometry(wraith);
    expect(geom).toEqual({ kind: 'laser', length: 300, halfWidth: 26 });
    if (geom.kind !== 'laser') throw new Error('expected laser geometry');

    // Case 1: Player standing 18px BEHIND caster along negative beam direction -> MUST NOT HIT!
    wraith.aimAngle = 0; // firing East (+x)
    wraith.targetX = wraith.x + geom.length;
    wraith.targetY = wraith.y;
    wraith.windup = Date.now();
    player.x = wraith.x - 18;
    player.y = wraith.y;
    internal.tick(50);
    expect(internal.hp).toBe(100);

    // Case 2: Player standing forward (x + 120) but 34px perpendicular (outside halfWidth = 26) -> MUST NOT HIT!
    wraith.attackKind = 'laser';
    wraith.aimAngle = 0;
    wraith.targetX = wraith.x + geom.length;
    wraith.targetY = wraith.y;
    wraith.windup = Date.now();
    player.x = wraith.x + 120;
    player.y = wraith.y + 34;
    internal.tick(50);
    expect(internal.hp).toBe(100);

    // Case 3: Player standing forward (x + 120) and 20px off centerline (<= 26) -> HITS!
    wraith.attackKind = 'laser';
    wraith.aimAngle = 0;
    wraith.targetX = wraith.x + geom.length;
    wraith.targetY = wraith.y;
    wraith.windup = Date.now();
    player.x = wraith.x + 120;
    player.y = wraith.y + 20;
    internal.tick(50);
    expect(internal.hp).toBeLessThan(100);
  });

  it('caps simultaneous non-boss mob windups at 2 (pack stagger) and allows Shift Dodge to cancel skill windup', () => {
    enter();
    // Place all 4 Floor 1 enemies right next to the player and expire spawn grace
    for (const enemy of internal.enemies) {
      enemy.x = 500;
      enemy.y = 400;
      enemy.nextAttack = 0;
      enemy.windup = 0;
    }
    player.x = 500;
    player.y = 400;
    internal.tick(50);
    const windingMobs = internal.enemies.filter((e) => !e.isBoss && e.windup > 0);
    expect(windingMobs.length).toBe(2);

    // Start a long-windup martial skill (rain), then press Shift Dodge -> cancels windup cleanly!
    internal.account.arts = caveArts({ known: { rain: 1 }, set: ['rain'] });
    vi.advanceTimersByTime(600);
    send('cast', { skill: 'rain' });
    expect(internal.combat.busy).toBe(true);
    expect(internal.combat.casting).toBe('rain');

    send('dodge', { dx: -1, dy: 0 });
    expect(internal.combat.busy).toBe(false);
    expect(internal.combat.casting).toBeNull();
    expect(internal.dodgeInvulnUntil).toBeGreaterThan(Date.now());
  });

  it('executes Basic 3-Hit Sword Combo (1.0x -> 1.05x -> 1.25x 2-target cleave) with weaponId & comboStep effects', () => {
    enter();
    internal.account.weapon = 'iron'; // base 22
    const e1 = internal.enemies[0]!;
    const e2 = internal.enemies[1]!;
    const e3 = internal.enemies[2]!;
    e1.hp = 300;
    e1.maxHp = 300;
    e2.hp = 300;
    e2.maxHp = 300;
    e3.hp = 300;
    e3.maxHp = 300;
    // Place e1 at 50px east, e2 at 96px east-south-east (outside 88/92px, inside Hit 3 104px ±1.15 rad!), e3 behind
    player.x = 500;
    player.y = 400;
    e1.x = 550;
    e1.y = 400;
    e2.x = 590;
    e2.y = 430;
    e3.x = 450;
    e3.y = 400;

    // Hit 1: 1.0x (22), hits only e1
    send('attack');
    expect(e1.hp).toBe(300 - 22);
    expect(e2.hp).toBe(300);
    expect(e3.hp).toBe(300);
    expect(emittedEffects().at(-2)).toMatchObject({ kind: 'slash', comboStep: 1, weaponId: 'iron' });

    // Hit 2: 1.05x (round(22 * 1.05) = 23), hits only e1
    vi.advanceTimersByTime(500);
    send('attack');
    expect(e1.hp).toBe(300 - 22 - Math.round(22 * 1.05));
    expect(e2.hp).toBe(300);

    // Hit 3 Finisher: 1.25x + combo tier 3 (1.1x) -> cleaves e1 AND e2, misses e3 behind!
    const e1Before3 = e1.hp;
    vi.advanceTimersByTime(500);
    send('attack');
    expect(e1.hp).toBe(e1Before3 - Math.round(22 * 1.25 * 1.1));
    expect(e2.hp).toBe(300 - Math.round(22 * 1.25 * 1.1));
    expect(e3.hp).toBe(300);
    expect(
      emittedEffects().some((fx) => fx.kind === 'slash' && fx.comboStep === 3 && fx.weaponId === 'iron'),
    ).toBe(true);

    // Waiting > 1150ms resets basic combo step back to Hit 1
    vi.advanceTimersByTime(1300);
    internal.tick(50);
    expect(internal.basicComboStep).toBe(1);
  });

  it('triggers Kim chung tráo Phản Chấn counter burst and Ảnh bộ i-frames + Shadow Decoy detonation', () => {
    enter();
    internal.account.weapon = 'crystal'; // base 36
    internal.account.arts = caveArts({ known: { guard: 1, step: 1 }, set: ['guard', 'step'] });
    const e1 = internal.enemies[0]!;
    e1.hp = 200;
    e1.maxHp = 200;
    e1.damage = 20;
    player.x = 500;
    player.y = 400;
    e1.x = 540;
    e1.y = 400;
    internal.enemies = [e1];

    // 1. Cast guard, let enemy strike hit while guarding -> Phản Chấn triggers!
    internal.combat.energy = 70;
    send('cast', { skill: 'guard' });
    expect(internal.combat.energy).toBe(55);
    e1.windup = Date.now();
    internal.tick(50);

    // Guard reduced damage to ceil(20 * 0.25) = 5; Phản Chấn struck back & gave +15 energy!
    expect(internal.hp).toBe(95);
    expect(e1.hp).toBe(200 - Math.round(36 * weaponPace('crystal') * 0.8));
    expect(internal.combat.energy).toBeGreaterThanOrEqual(70);
    expect(emittedEffects().some((fx) => fx.kind === 'counter' && fx.radius === 110)).toBe(true);

    // 2. Cast step (Ảnh bộ) -> grants 280ms i-frames + drops Shadow Decoy at start spot that explodes 400ms later!
    vi.advanceTimersByTime(1100);
    player.x = 500;
    player.y = 400;
    player.dir = 1; // dash West away from e1 at 540
    e1.x = 540;
    e1.y = 400;
    e1.hp = 200;
    e1.nextAttack = Date.now() + 99999;
    const hpBeforeStep = internal.hp;

    send('cast', { skill: 'step' });
    expect(internal.dodgeInvulnUntil).toBeGreaterThanOrEqual(Date.now() + 280);
    // The dash begins with the next tick -> decoy registered at (500, 400), i-frames refreshed!
    vi.advanceTimersByTime(50);
    internal.tick(50);
    expect(internal.dodgeInvulnUntil).toBeGreaterThanOrEqual(Date.now() + 280);

    // Incoming hit during step i-frames deals 0 damage!
    e1.windup = Date.now();
    e1.attackKind = 'radial_burst';
    internal.tick(50);
    expect(internal.hp).toBe(hpBeforeStep);

    // Advance 420ms -> Shadow Decoy detonates at (500, 400) to e1, who stands beside it!
    const e1BeforeDecoy = e1.hp;
    vi.advanceTimersByTime(420);
    internal.tick(50);
    expect(emittedEffects().some((fx) => fx.kind === 'decoy_burst' && fx.radius === 96)).toBe(true);
    expect(e1.hp).toBeLessThan(e1BeforeDecoy);
  });

  it('enforces ring_nova donut safety (inner eye < 68px & outer > radius safe, ring hits)', () => {
    internal.account.highestFloor = 10;
    enter(10);
    vi.advanceTimersByTime(700);
    const boss = internal.enemies.find((e) => e.isBoss)!;
    internal.enemies = [boss];
    boss.x = 600;
    boss.y = 400;
    boss.phase = 2;

    // 1. Inside safe inner eye (dist = 40 < 68) -> 0 damage!
    boss.attackKind = 'ring_nova';
    boss.windup = Date.now();
    player.x = 640;
    player.y = 400;
    internal.tick(50);
    expect(internal.hp).toBe(100);
    expect(
      emittedEffects().some(
        (fx) => fx.kind === 'ring_nova' && fx.innerRadius === 68 && fx.outerRadius === 188,
      ),
    ).toBe(true);

    // 2. Outside outerRadius (dist = 220 > 188) -> 0 damage!
    boss.attackKind = 'ring_nova';
    boss.windup = Date.now();
    player.x = 820;
    player.y = 400;
    internal.tick(50);
    expect(internal.hp).toBe(100);

    // 3. Inside danger ring (dist = 120, between 68 and 188) -> HITS!
    boss.attackKind = 'ring_nova';
    boss.windup = Date.now();
    player.x = 720;
    player.y = 400;
    internal.tick(50);
    expect(internal.hp).toBeLessThan(100);
  });

  it('simulates orb_fan traveling projectiles that collide with pillars and damage un-dodged players', () => {
    internal.account.highestFloor = 4;
    enter(4);
    vi.advanceTimersByTime(700);
    const scorpion = internal.enemies.find((e) => e.kind === 'scorpion')!;
    internal.enemies = [scorpion];
    scorpion.x = 500;
    scorpion.y = 400;
    scorpion.attackKind = 'orb_fan';
    scorpion.aimAngle = 0; // firing East
    scorpion.windup = Date.now();
    player.x = 620;
    player.y = 400;

    internal.tick(50);
    expect(emittedEffects().some((fx) => fx.kind === 'orb_fan' && fx.projKind === 'venom')).toBe(true);
    expect(internal.projectiles.length).toBe(2); // T4 scorpion fires 2 venom bolts

    // Advance projectile straight into player (centerline projectile manually aimed for deterministic hit)
    internal.projectiles = [
      {
        id: 'proj-test-hit',
        x: 560,
        y: 400,
        vx: 240,
        vy: 0,
        radius: 10,
        damage: 12,
        color: 0x84cc16,
        kind: 'venom',
        expiresAt: Date.now() + 2400,
      },
    ];
    for (let i = 0; i < 6; i++) {
      vi.advanceTimersByTime(50);
      internal.tick(50);
    }
    expect(internal.hp).toBe(88);
    expect(internal.projectiles).toHaveLength(0);

    // Pillar cover blocks incoming projectile! Floor 4 pillar m1 is at x: 356..424, y: 232..274
    internal.hp = 100;
    player.x = 460;
    player.y = 252;
    internal.projectiles = [
      {
        id: 'proj-test-cover',
        x: 330,
        y: 252,
        vx: 240,
        vy: 0,
        radius: 10,
        damage: 15,
        color: 0x84cc16,
        kind: 'venom',
        expiresAt: Date.now() + 2400,
      },
    ];
    for (let i = 0; i < 6; i++) {
      vi.advanceTimersByTime(50);
      internal.tick(50);
    }
    expect(internal.hp).toBe(100);
    expect(internal.projectiles).toHaveLength(0);
  });

  it('executes dash_strike corridor lunge with obstacle clamping and 480ms recover punish window', () => {
    internal.account.highestFloor = 5;
    enter(5);
    vi.advanceTimersByTime(700);
    const boss = internal.enemies.find((e) => e.isBoss)!;
    internal.enemies = [boss];
    boss.x = 500;
    boss.y = 400;
    boss.attackKind = 'dash_strike';
    boss.aimAngle = 0; // lunging East up to 250px
    boss.windup = Date.now();
    player.x = 620;
    player.y = 405; // inside halfWidth = 30 corridor!

    const t0 = Date.now();
    internal.tick(50);
    expect(boss.x).toBeGreaterThan(700);
    expect(boss.recoverUntil).toBe(t0 + 480);
    expect(boss.aiState).toBe('recover');
    expect(internal.hp).toBeLessThan(100);
    expect(emittedEffects().some((fx) => fx.kind === 'dash_strike' && fx.fromX === 500)).toBe(true);

    // During recover window, boss stays rooted and cannot move or start windup
    const posAfterDash = boss.x;
    boss.nextAttack = 0;
    vi.advanceTimersByTime(200);
    internal.tick(50);
    expect(boss.x).toBe(posAfterDash);
    expect(boss.windup).toBe(0);
    expect(boss.aiState).toBe('recover');
  });

  it('resolves cross_laser along both perpendicular axes while keeping diagonal quadrants safe', () => {
    internal.account.highestFloor = 18;
    enter(18);
    vi.advanceTimersByTime(700);
    const boss = internal.enemies.find((e) => e.isBoss)!;
    internal.enemies = [boss];
    boss.x = 600;
    boss.y = 400;
    boss.phase = 2;

    // 1. Diagonal 45° safe quadrant (dx=90, dy=90) -> MISS!
    boss.attackKind = 'cross_laser';
    boss.aimAngle = 0;
    boss.windup = Date.now();
    player.x = 690;
    player.y = 490;
    internal.tick(50);
    expect(internal.hp).toBe(100);
    expect(
      emittedEffects().some((fx) => fx.kind === 'cross_laser' && fx.length === 360 && fx.halfWidth === 24),
    ).toBe(true);

    // 2. Horizontal beam (negative side dx=-120, dy=10) -> HIT!
    boss.attackKind = 'cross_laser';
    boss.aimAngle = 0;
    boss.windup = Date.now();
    player.x = 480;
    player.y = 410;
    internal.tick(50);
    const hpAfterBeam1 = internal.hp;
    expect(hpAfterBeam1).toBeLessThan(100);

    // 3. Perpendicular vertical beam (dx=8, dy=130) -> HIT!
    boss.attackKind = 'cross_laser';
    boss.aimAngle = 0;
    boss.windup = Date.now();
    player.x = 608;
    player.y = 530;
    internal.tick(50);
    expect(internal.hp).toBeLessThan(hpAfterBeam1);
  });

  it('applies elite affixes (shielded/volatile/blink), serpent/magma temp hazards, and monster melee slash metadata', async () => {
    // 1. Shielded Elite on Floor 13 reduces non-crit basic attacks by 22%, while skills deal full damage
    internal.account.highestFloor = 18;
    enter(13);
    vi.advanceTimersByTime(700);
    internal.account.weapon = 'frost'; // base 90
    const shielded = internal.enemies.find((e) => e.affix === 'shielded')!;
    shielded.hp = 500;
    shielded.maxHp = 500;
    internal.enemies = [shielded];
    player.x = shielded.x - 40;
    player.y = shielded.y;
    send('attack');
    expect(shielded.hp).toBe(500 - Math.round(98 * 0.78));

    // 2. Volatile Elite on Floor 9 leaves a 900ms crimson death nova (92px, 18 dmg)
    vi.advanceTimersByTime(700);
    send('retreat');
    vi.advanceTimersByTime(700);
    enter(9);
    vi.advanceTimersByTime(700);
    const vol = internal.enemies.find((e) => e.affix === 'volatile')!;
    vol.hp = 1;
    internal.enemies = [vol];
    player.x = vol.x - 30;
    player.y = vol.y;
    send('attack');
    await Promise.resolve();
    await Promise.resolve();
    expect(vol.hp).toBe(0);
    expect(emittedEffects().some((fx) => fx.kind === 'volatile_burst' && fx.radius === 92)).toBe(true);
    // Player stays inside 92px after 950ms -> takes 18 damage!
    vi.advanceTimersByTime(950);
    internal.tick(50);
    expect(internal.hp).toBe(100 - 18);

    // 3. T7 Serpent poison_spray creates a temporary 3500ms venom pool that expires cleanly
    vi.advanceTimersByTime(700);
    send('retreat');
    await Promise.resolve();
    await Promise.resolve();
    vi.advanceTimersByTime(700);
    enter(7);
    vi.advanceTimersByTime(700);
    const serpent = internal.enemies.find((e) => e.kind === 'serpent')!;
    internal.enemies = [serpent];
    serpent.x = 600;
    serpent.y = 400;
    serpent.attackKind = 'poison_spray';
    serpent.aimAngle = 0;
    serpent.windup = Date.now();
    player.x = 400;
    player.y = 400;
    internal.tick(50);
    expect(internal.tempHazards).toHaveLength(1);
    expect(internal.tempHazards[0]!.kind).toBe('poison_spore');
    vi.advanceTimersByTime(3600);
    internal.tick(50);
    expect(internal.tempHazards).toHaveLength(0);

    // 4. Monster melee emits isMonster: true & enemyKind on slash effect
    serpent.attackKind = 'melee';
    serpent.windup = Date.now();
    internal.tick(50);
    expect(
      emittedEffects().some(
        (fx) => fx.kind === 'slash' && fx.isMonster === true && fx.enemyKind === 'serpent',
      ),
    ).toBe(true);

    // 5. Wraith phase-blinks safely every 5500ms emitting enemy_blink, and T18 Boss sets signature skillLabel
    vi.advanceTimersByTime(700);
    send('retreat');
    await Promise.resolve();
    await Promise.resolve();
    vi.advanceTimersByTime(700);
    enter(18);
    vi.advanceTimersByTime(700);
    const boss = internal.enemies.find((e) => e.isBoss)!;
    const wraith = internal.enemies.find((e) => e.kind === 'wraith')!;
    internal.enemies = [boss, wraith];
    wraith.x = 600;
    wraith.y = 400;
    wraith.nextAttack = Date.now() + 20000;
    player.x = 460;
    player.y = 400;
    // Initialize runtime, then advance past 5500ms blink timer
    internal.tick(50);
    vi.advanceTimersByTime(5600);
    internal.tick(50);
    expect(emittedEffects().some((fx) => fx.kind === 'enemy_blink')).toBe(true);
    expect(isWalkable(wraith.x, wraith.y, internal.layout.blockers)).toBe(true);

    // Boss windup populates Vietnamese signature skillLabel (e.g. 'Chữ Thập Hư Không' on P2 cross_laser)
    boss.phase = 2;
    boss.attackKind = 'cross_laser';
    boss.nextAttack = 0;
    boss.windup = 0;
    boss.x = 600;
    boss.y = 400;
    player.x = 500;
    player.y = 400;
    internal.tick(50);
    expect(boss.windup).toBeGreaterThan(0);
    expect(boss.skillLabel).toBe('Chữ Thập Hư Không');
  });

  describe('an expedition', () => {
    const last = (name: string) =>
      (client.send as ReturnType<typeof vi.fn>).mock.calls.filter(([n]) => n === name).at(-1)?.[1];
    /** Opens the chest and takes the first gem that is offered. */
    const loot = () => {
      Object.assign(player, { x: internal.chest!.x, y: internal.chest!.y });
      vi.advanceTimersByTime(700);
      send('interact');
      const offer = internal.journey!.offer;
      if (offer) send('pick', { offer: offer.id, option: offer.options[0]!.id });
      const swap = internal.journey!.offer;
      if (swap) send('pick', { offer: swap.id, option: 'melt' });
    };
    const finish = () => {
      for (let i = 0; i < 12 && !internal.open; i++) {
        // A seal opens for whoever has stood on it long enough.
        if (internal.task?.altar) internal.task.altar.ms = 1e6;
        fell();
        pass(100);
      }
      expect(internal.open).toBe(true);
    };
    const step = () => {
      const door = internal.doors[0]!;
      Object.assign(player, { x: door.x, y: door.y });
      vi.advanceTimersByTime(700);
      send('interact');
    };
    const down = () => {
      for (let i = 0; i < TRIP_ROOMS; i++) {
        finish();
        loot();
        if (i < TRIP_ROOMS - 1) step();
      }
      step();
      expect(internal.journey!.offer!.kind).toBe('lift');
    };
    const choose = (option: string) => send('pick', { offer: internal.journey!.offer!.id, option });

    describe('techniques, seals and the Abyss', () => {
      const deep = (arts: object, depth = 0, region = 1) => {
        internal.account.highestFloor = 18;
        internal.account.weapon = 'iron';
        internal.account.arts = caveArts(arts);
        send('start_trip', { region, element: 'fire', depth });
        const [foe] = internal.enemies;
        internal.enemies = [foe!];
        Object.assign(foe!, { hp: 9000, maxHp: 9000, x: 540, y: 400, nextAttack: 1e15, damage: 20 });
        foe!.isElite = false;
        Object.assign(player, { x: 500, y: 400, dir: 2 });
        internal.nextAction = 0;
        return foe!;
      };

      it('still carries out a technique that was called for a moment too early', () => {
        const foe = deep({ known: { spin: 1, bolt: 1 }, set: ['spin', 'bolt'] });
        send('cast', { skill: 'spin' });
        send('cast', { skill: 'bolt' });
        expect(internal.combat.casting).toBe('spin');
        pass(600);
        expect(internal.combat.wait('bolt', Date.now())).toBeGreaterThan(0);
        expect(foe.hp).toBeLessThan(9000 - 1.7 * 22);
        // But not one that was called for long before.
        internal.nextAction = Date.now() + 2000;
        internal.combat.cooldowns = {};
        send('cast', { skill: 'spin' });
        pass(2500);
        expect(internal.combat.wait('spin', Date.now())).toBe(0);
      });

      it('tells whoever it fell for what a guardian had with it, and only once', async () => {
        const drops = [{ kind: 'art', id: 'rain', level: 1 }];
        const arts = caveArts({ known: { rain: 1 } });
        api.mockResolvedValue({ ...makeAccount({ arts }), drops });
        internal.pendingLoot.push({ requestId: 'lore:x:1', action: 'lore', lore: {} } as never);
        await internal.flushLoot();
        const told = () =>
          (vi.mocked(client.send).mock.calls as unknown[][]).filter(([type]) => type === 'cave:drop');
        expect(told()).toEqual([['cave:drop', drops[0]]]);
        expect(internal.account.arts!.set).toEqual(['rain']);
        expect(internal.account).not.toHaveProperty('drops');
      });

      it('lends everybody the same in the challenge of the week', () => {
        internal.account.arts = caveArts({
          known: { heal: 5 },
          mastery: { training: 5 },
          kinds: { training: 'ice' },
        });
        internal.account.highestFloor = 18;
        send('start_week');
        expect(internal.arts).toMatchObject({
          set: ['wave', 'spin', 'bolt', 'guard'],
          mastery: {},
          kinds: {},
        });
        expect(internal.arts.known).toEqual({ wave: 1, spin: 1, bolt: 1, guard: 1 });
      });

      it('goes down one step at a time, and says so', () => {
        internal.account.highestFloor = 18;
        send('start_trip', { region: 1, element: 'fire', depth: 2 });
        expect(internal.journey).toBeNull();
        expect(client.send).toHaveBeenCalledWith(
          'notice',
          expect.objectContaining({ text: expect.stringContaining('Vực') }),
        );
        send('start_trip', { region: 1, element: 'fire', depth: 1 });
        expect(internal.journey!.state.depth).toBe(1);
        const strong = internal.enemies[0]!.maxHp;
        send('retreat');
        vi.advanceTimersByTime(700);
        send('start_trip', { region: 1, element: 'fire' });
        expect(strong).toBeGreaterThan(internal.enemies[0]!.maxHp * 4);
      });

      it('writes down how deep the guardian fell', async () => {
        deep({}, 1);
        internal.enemies = [];
        internal.journey!.state.room = TRIP_ROOMS - 1;
        internal.journey!.state.door = { id: 'door-0', kind: 'boss' };
        (internal as unknown as { enterRoom(): void }).enterRoom();
        api.mockClear();
        for (let i = 0; i < 40 && !internal.open; i++) {
          fell();
          pass(300);
        }
        await vi.advanceTimersByTimeAsync(0);
        expect(api).toHaveBeenCalledWith(
          expect.objectContaining({
            action: 'lore',
            lore: expect.objectContaining({ cleared: 1, depth: 1 }),
          }),
        );
      });

      it('seals: health for a kill, a harder blow after a leap, a blow held off', () => {
        const depth = { 1: 5, 2: 5, 4: 5 };
        const foe = deep({ depth, seals: [1, 2] });
        internal.hp = 50;
        foe.hp = 1;
        internal.damageEnemy(foe, 5);
        expect(internal.hp).toBe(54);

        const other = { ...foe, id: 'enemy-x', hp: 9000 };
        internal.enemies = [other];
        const lost = () => {
          const before = other.hp;
          internal.comboCount = 0;
          internal.rng = () => 0.999;
          internal.damageEnemy(other, 100);
          return before - other.hp;
        };
        const plain = lost();
        send('dodge', { dx: -1, dy: 0 });
        expect(lost()).toBeCloseTo(plain * 1.6, -1);
        expect(lost()).toBe(plain);

        internal.account.arts = caveArts({ depth, seals: [4] });
        internal.hp = 80;
        vi.advanceTimersByTime(3000);
        const strike = () => internal.applyPlayerDamage(player, 20, Date.now(), 'hurt');
        strike();
        expect(internal.hp).toBe(80);
        strike();
        expect(internal.hp).toBeLessThan(80);
      });

      it('seals: venom, haste, and everything back after pouring out; none of it in the challenge', () => {
        const depth = { 3: 5, 5: 5, 6: 5 };
        const foe = deep({ known: { bolt: 1, spin: 1 }, set: ['bolt', 'spin'], depth, seals: [3, 5] });
        send('cast', { skill: 'bolt' });
        expect(internal.combat.wait('bolt', Date.now())).toBe(Math.round(6500 * 0.75));
        pass(300);
        const after = foe.hp;
        expect(after).toBeLessThan(9000);
        pass(3500);
        expect(foe.hp).toBeLessThan(after);

        internal.account.arts = caveArts({
          known: { bolt: 1, spin: 1 },
          set: ['bolt', 'spin'],
          depth,
          seals: [6],
        });
        internal.surgeReadyAt = 0;
        internal.brim(player, [foe], Date.now());
        expect(internal.combat.wait('bolt', Date.now())).toBe(0);

        send('retreat');
        vi.advanceTimersByTime(700);
        send('start_week');
        expect(internal.arts).toMatchObject({ seals: [], form: {} });
      });

      it('goes on no deeper than the next region has been opened', () => {
        deep({ depth: { 1: 3, 2: 0 } }, 3);
        const at = () => internal.journey!.state;
        expect(at().depth).toBe(3);
        at().room = TRIP_ROOMS - 1;
        at().door = { id: 'door-0', kind: 'boss' };
        (room as unknown as { enterRoom(): void }).enterRoom();
        finish();
        loot();
        internal.journey!.offer = null;
        step();
        expect(internal.journey!.offer!.options.find((o) => o.id === 'carry')!.text).toContain('Vực 1');
        choose('carry');
        expect(at()).toMatchObject({ region: 2, room: 0, depth: 1 });
      });

      it('a fan of blades stops at a rock', () => {
        const foe = deep({ known: { bolt: 1 }, set: ['bolt'], forms: ['bolt:a'], form: { bolt: 'a' } });
        const cast = (blockers: { x: number; y: number; w: number; h: number }[]) => {
          internal.layout = { ...internal.layout, blockers };
          Object.assign(player, { x: 500, y: 400 });
          Object.assign(foe, { x: 640, y: 400, speed: 0, hp: foe.maxHp });
          internal.combat.energy = 100;
          vi.advanceTimersByTime(20_000);
          Object.assign(foe, { x: 640, y: 400 });
          send('cast', { skill: 'bolt', angle: 0 });
          pass(1500);
          return foe.maxHp - foe.hp;
        };
        expect(cast([{ x: 555, y: 340, w: 30, h: 120 }])).toBe(0);
        expect(cast([])).toBeGreaterThan(0);
      });

      it('foes run after a shadow that lures them', () => {
        const foe = deep({ known: { step: 1 }, set: ['step'], forms: ['step:a'], form: { step: 'a' } });
        Object.assign(foe, { x: 700, y: 400, speed: 60 });
        send('cast', { skill: 'step' });
        pass(400);
        const at = { x: player.x, y: player.y };
        pass(1200);
        expect(at.x).toBeGreaterThan(560);
        expect(Math.hypot(foe.x - 500, foe.y - 400)).toBeLessThan(130);
      });
    });

    it('opens the map at the gate, and lets nobody into a region that is closed', () => {
      Object.assign(player, CAVE_GATE);
      send('interact');
      expect(client.send).toHaveBeenCalledWith('cave:shop', { tab: 'map' });
      send('start_trip', { region: 3 });
      expect(internal.floor).toBe(0);
      send('start_trip', { region: 1.5 });
      expect(internal.journey).toBeNull();
      internal.account.highestFloor = 6;
      send('start_trip', { region: 3, element: 'ice' });
      expect(internal.floor).toBe(7);
      expect(internal.journey!.state.gems).toHaveLength(2);
    });

    it('keeps a bag the account would not take, and says so', async () => {
      send('start_trip', { region: 1, element: 'fire' });
      internal.journey!.state.bag.essence = 40;
      api.mockImplementation(async (req) => {
        if ((req as { action: string }).action === 'bank')
          throw Object.assign(new Error('no'), { status: 400 });
        return internal.account;
      });
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      vi.advanceTimersByTime(700);
      send('retreat');
      for (let i = 0; i < 20; i++) await Promise.resolve();
      expect(client.send).toHaveBeenCalledWith(
        'notice',
        expect.objectContaining({ kind: 'warning', text: expect.stringContaining('vẫn giữ hộ') }),
      );
    });

    it('shows the same doors again to somebody whose line dropped', () => {
      send('start_trip', { region: 1, element: 'fire' });
      const first = structuredClone(internal.journey!.doors());
      expect(first.length).toBeGreaterThan(1);
      const seen = internal.journey!.state.seen.length;
      expect(internal.journey!.doors()).toEqual(first);
      expect(internal.journey!.state.seen).toHaveLength(seen);
    });

    it('goes through six rooms and brings the whole haul home in one piece', async () => {
      send('start_trip', { region: 1, element: 'fire' });
      expect(internal.enemies.length).toBeGreaterThan(0);
      // The chest and the doors wait until the work is done.
      Object.assign(player, { x: internal.chest!.x, y: internal.chest!.y });
      vi.advanceTimersByTime(700);
      send('interact');
      expect(internal.chest!.opened).toBe(false);
      expect(internal.doors).toEqual([]);
      api.mockClear();
      down();
      expect(api).not.toHaveBeenCalledWith(expect.objectContaining({ action: 'bank' }));
      choose('home');
      expect(internal.floor).toBe(0);
      expect(internal.journey).toBeNull();
      for (let i = 0; i < 12; i++) await Promise.resolve();
      const bank = api.mock.calls.map(([b]) => b).filter((b) => b.action === 'bank');
      expect(bank).toHaveLength(1);
      expect(bank[0]!.bank.resources).toEqual(regionHaul(1));
      expect(bank[0]!.bank.essence).toBeGreaterThan(0);
      expect(internal.account.highestFloor).toBe(3);
      expect(last('cave:summary')).toMatchObject({ end: 'home', region: 1, rooms: TRIP_ROOMS });

      // The same way once more on the same day: essence, but no more ore.
      api.mockClear();
      vi.advanceTimersByTime(700);
      send('start_trip', { region: 1, element: 'fire' });
      down();
      choose('home');
      for (let i = 0; i < 12; i++) await Promise.resolve();
      const again = api.mock.calls.map(([b]) => b).find((b) => b.action === 'bank')!;
      expect(bagValue(again.bank)).toBe(0);
      expect(again.bank.essence).toBeGreaterThan(bank[0]!.bank.essence);
    });

    it('sends the bag up and goes on, then loses only half of what was found since', async () => {
      send('start_trip', { region: 1, element: 'fire' });
      down();
      choose('send');
      expect(internal.journey!.state).toMatchObject({ region: 2, room: 0, carry: 0 });
      finish();
      loot();
      const { resources } = structuredClone(internal.journey!.state.bag);
      internal.hp = 0;
      internal.tick(50);
      expect(internal.floor).toBe(0);
      expect(internal.hp).toBe(100);
      for (let i = 0; i < 20; i++) await Promise.resolve();
      const banks = api.mock.calls.map(([b]) => b).filter((b) => b.action === 'bank');
      expect(banks).toHaveLength(2);
      expect(new Set(banks.map((b) => b.requestId)).size).toBe(2);
      for (const id of Object.keys(resources) as (keyof typeof resources)[])
        expect(banks[1]!.bank.resources[id]).toBe(resources[id] - Math.floor(resources[id] / 2));
      expect(last('cave:summary').end).toBe('fall');
    });

    it('has nothing on the ground that hurts where one comes to rest', () => {
      into('hunt', 'waves', 6);
      expect(internal.layout.hazards.some((h) => h.damagePerTick > 0)).toBe(true);
      for (const kind of ['rest', 'trader', 'mystery'] as const) {
        internal.journey!.state.room = 1;
        into(kind);
        expect(internal.layout.hazards.some((h) => h.damagePerTick > 0)).toBe(false);
      }
    });

    describe('the challenge of the week', () => {
      const begin = () => {
        internal.account.highestFloor = 3;
        send('start_week');
        vi.advanceTimersByTime(700);
      };
      /** Everything about a room that chance decides. */
      const seen = () => ({
        layout: internal.journey!.state.layoutFloor,
        door: internal.journey!.state.door,
        gems: internal.journey!.state.gems,
        foes: internal.enemies.map((e) => [e.kind, e.maxHp, e.affix, e.x, e.y]),
        things: structuredClone(internal.tricks.things),
      });

      it('waits for the first guardian to be beaten', () => {
        send('start_week');
        expect(internal.floor).toBe(0);
        begin();
        expect(internal.journey!.state.week).toMatchObject({ key: caveWeekKey(Date.now()), flasks: 3 });
        expect(internal.floor).toBeGreaterThan(3);
      });

      it('is the same for everybody, whatever the dice say', () => {
        const runs = [0.1, 0.9].map((dice) => {
          internal.rng = () => dice;
          begin();
          const rooms = [seen()];
          finish();
          Object.assign(player, { x: internal.chest!.x, y: internal.chest!.y });
          vi.advanceTimersByTime(700);
          send('interact');
          const offer = internal.journey!.offer!;
          const offered = offer.options.map((o) => o.id);
          send('pick', { offer: offer.id, option: offer.options[0]!.id });
          if (internal.journey!.offer)
            send('pick', {
              offer: internal.journey!.offer.id,
              option: internal.journey!.offer.options.at(-1)!.id,
            });
          expect(internal.doors).toHaveLength(1);
          step();
          rooms.push(seen());
          expect(internal.rng()).toBe(dice);
          send('retreat');
          vi.advanceTimersByTime(700);
          send('retreat');
          return { rooms, offered };
        });
        expect(runs[0]).toEqual(runs[1]);
      });

      it('strikes with the same strength whatever has been tempered, and drinks from its own flasks', async () => {
        internal.account.temper = { training: 5 };
        begin();
        const plain = weeklyDamage('training', internal.journey!.state.region);
        expect((room as unknown as { weaponDamage: number }).weaponDamage).toBe(plain);
        api.mockClear();
        for (const left of [2, 1, 0, 0]) {
          internal.hp = 30;
          send('potion', { requestId: `flask-${left}-${Math.random()}` });
          await Promise.resolve();
          expect(internal.journey!.state.week!.flasks).toBe(left);
          vi.advanceTimersByTime(CAVE_POTION.cooldownMs + 10);
        }
        expect(internal.hp).toBe(30);
        expect(api).not.toHaveBeenCalled();
        const shown = broadcastSpy.mock.calls.filter(([n]) => n === 'cave:state').at(-1)![1];
        expect(shown.account).toMatchObject({ potions: 0, temper: {} });
        expect(shown.trip.week).toMatchObject({ damage: plain, ms: null });
      });

      it('levels the skills of the dojo as well', () => {
        const struck = ['training', 'frost'].map((weapon) => {
          internal.account.weapon = weapon;
          begin();
          const [foe] = internal.enemies;
          internal.enemies = [foe!];
          Object.assign(foe!, { hp: 5000, maxHp: 5000, x: player.x + 40, y: player.y, nextAttack: 1e15 });
          send('cast', { skill: 'bolt' });
          pass(1500);
          const share = 5000 - foe!.hp;
          expect(share).toBeGreaterThan(0);
          send('retreat');
          vi.advanceTimersByTime(700);
          return share;
        });
        expect(struck[0]! / struck[1]!).toBeCloseTo(1, 0);
      });

      it('stops the clock when the guardian falls, and brings home nothing but the time', async () => {
        begin();
        api.mockClear();
        const from = internal.journey!.state.week!.startedAt;
        for (let i = 0; i < TRIP_ROOMS - 1; i++) {
          finish();
          if (internal.chest!.unlocked) loot();
          step();
        }
        finish();
        const took = Date.now() - from;
        // What comes after does not count any more.
        pass(3000);
        for (let i = 0; i < 12; i++) await Promise.resolve();
        const sent = api.mock.calls.map(([b]) => b);
        expect(sent.filter((b) => b.action === 'weekly')).toHaveLength(1);
        const { weekly } = sent.find((b) => b.action === 'weekly')!;
        expect(weekly).toMatchObject({ week: caveWeekKey(Date.now()), weapon: 'training' });
        expect(Math.abs(weekly.ms - took)).toBeLessThan(150);
        expect(sent.some((b) => b.action === 'progress' || b.action === 'bank' || b.lore?.cleared)).toBe(
          false,
        );
        loot();
        step();
        choose('home');
        expect(internal.floor).toBe(0);
        expect(last('cave:summary')).toMatchObject({ end: 'home', week: { ms: weekly.ms } });
        for (let i = 0; i < 12; i++) await Promise.resolve();
        expect(api.mock.calls.some(([b]) => b.action === 'bank')).toBe(false);
      });
    });

    it('asks for the same bag by the same name until the account has it', async () => {
      send('start_trip', { region: 1, element: 'fire' });
      down();
      api.mockRejectedValueOnce(new Error('temporary outage'));
      choose('home');
      for (let i = 0; i < 6; i++) await Promise.resolve();
      expect(internal.pendingLoot.length).toBeGreaterThan(0);
      vi.advanceTimersByTime(2200);
      await internal.flushLoot();
      expect(internal.pendingLoot).toHaveLength(0);
      const names = api.mock.calls.map(([b]) => b.requestId as string);
      expect(names.length).toBeGreaterThan(new Set(names).size);
    });

    it('takes an expedition up again once after the line has dropped, and not twice', () => {
      send('start_trip', { region: 1, element: 'fire' });
      finish();
      loot();
      step();
      const paper = JSON.stringify({ ...internal.journey!.toJSON(), hp: 61, at: Date.now() });
      const join = (trip: string) => {
        room.state.players.clear();
        (room as unknown as { onJoin(c: Client, o: unknown, s: unknown): void }).onJoin(
          client,
          {},
          {
            userId: 'owner',
            displayName: 'Explorer',
            appearance: DEFAULT_APPEARANCE,
            muted: [],
            caveInit: {
              account: makeAccount(),
              learned: ['slash'],
              dailyDateKey: '1970-01-01',
              taken: { '1:0': '1' },
              banks: {},
              trip,
            },
          },
        );
        player = room.state.players.get(client.sessionId)!;
      };
      join(paper);
      expect(internal.floor).toBe(1);
      expect(internal.hp).toBe(61);
      expect(internal.journey!.state).toMatchObject({ room: 1, resumed: 1 });
      join(JSON.stringify({ ...internal.journey!.toJSON(), at: Date.now() }));
      expect(internal.floor).toBe(0);
      expect(internal.journey).toBeNull();
    });

    it('lets three waves in, one after the other', () => {
      send('start_trip', { region: 2 });
      internal.account.highestFloor = 6;
      send('start_trip', { region: 2, element: 'earth' });
      expect(internal.task!.waves).toHaveLength(2);
      const first = internal.enemies.map((e) => e.id);
      fell();
      expect(internal.task!.waves).toHaveLength(1);
      expect(internal.enemies.some((e) => first.includes(e.id))).toBe(false);
      for (const e of internal.enemies) expect(isWalkable(e.x, e.y, internal.layout.blockers)).toBe(true);
      expect(internal.open).toBe(false);
      fell();
      fell();
      expect(internal.open).toBe(true);
      expect(internal.doors.length).toBeGreaterThanOrEqual(2);
      for (const d of internal.doors) expect(isWalkable(d.x, d.y, internal.layout.blockers)).toBe(true);
    });

    it('has foes go for the gem that is guarded, and is done when the time is up', () => {
      into('hunt', 'guard');
      const core = internal.task!.core!;
      Object.assign(player, CAVE_SPAWN);
      const seeker = internal.enemies.find((e) => e.seeks)!;
      Object.assign(seeker, { x: core.x + 90, y: core.y, hp: 9999, maxHp: 9999 });
      const full = core.hp;
      pass(5000);
      expect(core.hp).toBeLessThan(full);
      expect(Math.hypot(seeker.x - core.x, seeker.y - core.y)).toBeLessThan(70);
      internal.hp = 100;
      core.hp = full;
      internal.task!.until = Date.now();
      internal.tick(50);
      expect(internal.open).toBe(true);
      loot();
      expect(internal.journey!.state.bag.essence).toBeGreaterThan(1);
    });

    it('goes on without the gem once it is broken', () => {
      into('hunt', 'guard');
      internal.task!.core!.hp = 0;
      internal.tick(50);
      expect(internal.open).toBe(false);
      expect(internal.enemies.every((e) => !e.seeks)).toBe(true);
      finish();
    });

    it('hatches foes from nests until the last one is gone', () => {
      into('hunt', 'nests');
      const nests = internal.enemies.filter((e) => e.kind === 'nest');
      expect(nests).toHaveLength(3);
      Object.assign(player, CAVE_SPAWN);
      const before = internal.enemies.length;
      internal.dodgeInvulnUntil = Date.now() + 60_000;
      pass(8000);
      expect(internal.enemies.length).toBeGreaterThan(before);
      const at = nests.map((n) => [n.x, n.y]);
      pass(1000);
      expect(nests.map((n) => [n.x, n.y])).toEqual(at);
      finish();
    });

    it('lets the thief run, and slip away when nobody is quick enough', () => {
      into('hunt', 'thief');
      const thief = internal.enemies.find((e) => e.thief)!;
      Object.assign(player, { x: thief.x + 40, y: thief.y });
      internal.dodgeInvulnUntil = Date.now() + 60_000;
      const from = { x: thief.x, y: thief.y };
      pass(2500);
      expect(Math.hypot(thief.x - from.x, thief.y - from.y)).toBeGreaterThan(100);
      internal.task!.until = Date.now();
      internal.tick(50);
      expect(thief.hp).toBe(0);
      finish();
      Object.assign(player, { x: internal.chest!.x, y: internal.chest!.y });
      vi.advanceTimersByTime(700);
      send('interact');
      expect(internal.journey!.offer!.options).toHaveLength(2);
    });

    it('drinks at the spring once', () => {
      into('rest');
      internal.hp = 30;
      Object.assign(player, internal.layout.shrinePos);
      send('interact');
      expect(internal.journey!.offer!.kind).toBe('rest');
      choose('drink');
      expect(internal.hp).toBe(70);
      vi.advanceTimersByTime(700);
      send('interact');
      expect(internal.journey!.offer).toBeNull();
    });

    it('makes heavy blows worth more for a weapon without a secret, for nothing, as long as all energy is there', () => {
      enter();
      const foe = internal.enemies[0]!;
      internal.enemies = [foe];
      vi.spyOn(internal, 'rng').mockReturnValue(0.99);
      const strike = (weapon: string, energy: number) => {
        Object.assign(foe, {
          hp: 50_000,
          maxHp: 50_000,
          nextAttack: Date.now() + 1e6,
          recoverUntil: Date.now() + 1e6,
        });
        internal.account.weapon = weapon;
        internal.combat.energy = energy;
        Object.assign(player, { x: foe.x - 60, y: foe.y });
        pass(4000);
        internal.combat.energy = energy;
        Object.assign(player, { x: foe.x - 60, y: foe.y });
        const before = foe.hp;
        send('attack', { act: swordStyle(getCaveWeapon(weapon as 'iron').swordItemId)!.heavy, dir: 2 });
        pass(1500);
        return before - foe.hp;
      };
      const plain = strike('iron', 0);
      const full = strike('iron', 100);
      expect(plain).toBeGreaterThan(0);
      expect(full / plain).toBeGreaterThan(1.2);
      expect(internal.combat.energy).toBe(100);
      // Asking for it as before does nothing, and costs nothing.
      send('surge');
      expect(internal.combat.energy).toBe(100);
      internal.account.weapon = 'flame';
      expect(internal.brimming).toBe(false);
      // Tempered to the top it takes less.
      internal.account.weapon = 'iron';
      internal.account.temper = { iron: 5 };
      internal.combat.energy = 80;
      expect(internal.brimming).toBe(true);
    });

    describe('a soul', () => {
      const { seraph } = SOULS;
      beforeEach(() => {
        enter();
        internal.account.arts = caveArts({ souls: ['seraph'] });
        vi.spyOn(room as unknown as { sessionFor(): { appearance: object } }, 'sessionFor').mockReturnValue({
          appearance: { ...DEFAULT_APPEARANCE, sword: 'sword_training', hat: 'hat' },
        });
        internal.enemies = internal.enemies.slice(0, 1);
        Object.assign(internal.enemies[0]!, { hp: 50_000, maxHp: 50_000, nextAttack: Date.now() + 1e6 });
        Object.assign(player, { x: internal.enemies[0]!.x - 60, y: internal.enemies[0]!.y });
        internal.combat.energy = 100;
      });
      const shown = () => (player.appearance ? JSON.parse(player.appearance) : {}) as Record<string, unknown>;

      it('has to be found, takes all inner energy, and is seen by everybody', () => {
        internal.account.arts = caveArts(null);
        send('soul');
        expect(internal.combat.energy).toBe(100);
        internal.account.arts = caveArts({ souls: ['seraph'] });
        internal.combat.energy = 99;
        send('soul');
        expect(shown().soul).toBeUndefined();
        internal.combat.energy = 100;
        send('soul');
        expect(internal.combat.energy).toBe(0);
        // Nothing of their own is left on them.
        expect(shown()).toMatchObject({ soul: 'seraph', sword: seraph.weapon, hat: null });
        expect(emittedEffects().some((e) => e.kind === 'soul' && e.soul === 'seraph')).toBe(true);
      });

      it('lasts its time, then needs a rest', () => {
        send('soul');
        pass(SOUL_TIME.rises + SOUL_TIME.lasts - 200);
        expect(shown().soul).toBe('seraph');
        pass(400);
        expect(shown()).toMatchObject({ sword: 'sword_training', hat: 'hat' });
        expect(shown().soul).toBeUndefined();
        internal.combat.energy = 100;
        send('soul');
        expect(shown().soul).toBeUndefined();
        internal.hp = internal.maxHp;
        pass(SOUL_TIME.rests);
        internal.combat.energy = 100;
        send('soul');
        expect(shown().soul).toBe('seraph');
      });

      it('fights with its own blows, never with those of the weapon it came with', () => {
        const foe = internal.enemies[0]!;
        const hurt = (act: string) => {
          const before = foe.hp;
          send('attack', { act, dir: 2 });
          pass(1000);
          return before - foe.hp;
        };
        expect(hurt('ser1')).toBe(0);
        const own = hurt('tre1');
        expect(own).toBeGreaterThan(0);
        send('soul');
        pass(SOUL_TIME.rises + 100);
        expect(hurt('tre1')).toBe(0);
        // Whoever holds a stick of bamboo is worth more as somebody with six wings.
        expect(hurt('ser1')).toBeGreaterThan(own * 3);
        expect(hurt('ser4')).toBeGreaterThan(own * 6);
      });

      it('leaves feathers in whoever it hits, and calls them all back at once', () => {
        const foe = internal.enemies[0]!;
        const { plumes } = (internal as unknown as { who: { plumes: Map<string, number> } }).who;
        send('soul');
        // Arriving already leaves some.
        pass(SOUL_TIME.rises + 100);
        expect(plumes.get(foe.id)).toBe(3);
        for (const act of ['ser1', 'ser2', 'ser3']) {
          send('attack', { act, dir: 2 });
          pass(900);
        }
        expect(plumes.get(foe.id)).toBe(PLUMES.most);
        // From across the hall as well, where the wings themselves do not reach.
        Object.assign(player, { x: foe.x - 400, y: foe.y });
        internal.hp = 50;
        const before = foe.hp;
        send('attack', { act: 'ser4', dir: 2 });
        pass(900);
        expect(before - foe.hp).toBeGreaterThan(seraph.least * PLUMES.each * PLUMES.most);
        // Its own light mends a little as well.
        expect(internal.hp).toBeGreaterThanOrEqual(50 + PLUMES.most * PLUMES.heals);
        expect(plumes.size).toBe(0);
        const back = emittedEffects().find((e) => e.kind === 'plumes');
        expect(back?.plumes).toEqual([{ x: Math.round(foe.x), y: Math.round(foe.y), n: PLUMES.most }]);
      });

      it('leaps over rock, and only onto open ground', () => {
        send('soul');
        pass(SOUL_TIME.rises + 100);
        const rock = internal.layout.blockers.find((b) => b.w < 120 && b.x > 300 && b.x < 900 && b.y > 200)!;
        Object.assign(player, { x: rock.x - 30, y: rock.y + rock.h / 2 });
        send('dodge', { dx: 1, dy: 0 });
        pass(400);
        expect(player.x).toBeGreaterThan(rock.x + rock.w);
        expect(isWalkable(player.x, player.y, internal.layout.blockers)).toBe(true);
      });

      it('stays longer with every foe that falls, but never beyond a full turn', () => {
        const { who } = internal as unknown as { who: { changed: { until: number } } };
        const mark = internal.enemies[0]!;
        internal.enemies.push(
          { ...mark, id: 'other', x: 900, y: 600 },
          { ...mark, id: 'third', x: 900, y: 600 },
        );
        send('soul');
        pass(SOUL_TIME.rises + 5000);
        const { until } = who.changed;
        internal.damageEnemy(
          internal.enemies.find((e) => e.id === 'other')!,
          1e6,
        );
        expect(who.changed.until).toBe(until + SOUL_TIME.foe);
        const third = internal.enemies.find((e) => e.id === 'third')!;
        third.isElite = true;
        internal.damageEnemy(third, 1e6);
        expect(who.changed.until).toBe(
          Math.min(until + SOUL_TIME.foe + SOUL_TIME.great, Date.now() + SOUL_TIME.lasts),
        );
      });

      it('has one ultimate that costs nothing more and heals; the next takes all inner energy', () => {
        const foe = internal.enemies[0]!;
        send('soul');
        pass(SOUL_TIME.rises + 100);
        internal.hp = 30;
        internal.combat.energy = 0;
        const before = foe.hp;
        send('attack', { act: 'ser5', dir: 2 });
        pass(3100);
        expect(before - foe.hp).toBeGreaterThan(seraph.least * 5);
        expect(internal.hp).toBeGreaterThanOrEqual(70);
        const after = foe.hp;
        internal.combat.energy = 60;
        send('attack', { act: 'ser5', dir: 2 });
        pass(3100);
        expect(foe.hp).toBe(after);
        internal.combat.energy = 100;
        send('attack', { act: 'ser5', dir: 2 });
        pass(3100);
        expect(foe.hp).toBeLessThan(after);
      });

      it('takes the blow that would have been the last, and is gone after that', () => {
        send('soul');
        pass(SOUL_TIME.rises + 300);
        internal.hp = 100;
        internal.applyPlayerDamage(player, 40, Date.now(), 'hurt');
        expect(internal.hp).toBe(100 - 40 * (1 - seraph.armour));
        internal.applyPlayerDamage(player, 4000, Date.now(), 'hurt');
        expect(internal.hp).toBe(internal.maxHp * seraph.saves!);
        expect(shown().soul).toBeUndefined();
        // Not twice.
        pass(1600);
        internal.applyPlayerDamage(player, 4000, Date.now(), 'hurt');
        expect(internal.hp).toBe(0);
      });

      it('opens the gate once for every change: everybody in the hall, and friends get up', () => {
        const foe = internal.enemies[0]!;
        internal.enemies.push({ ...foe, id: 'far', x: 1150, y: 640 });
        const far = internal.enemies[1]!;
        send('attack', { act: 'ser6', dir: 2 });
        pass(3000);
        expect(far.hp).toBe(50_000);
        send('soul');
        pass(SOUL_TIME.rises + 100);
        send('attack', { act: 'ser6', dir: 2 });
        pass(3000);
        expect(50_000 - far.hp).toBeGreaterThan(seraph.least * 9);
        const after = far.hp;
        pass(1000);
        send('attack', { act: 'ser6', dir: 2 });
        pass(3000);
        expect(far.hp).toBe(after);
      });

      describe('the bun', () => {
        const { bao } = SOULS;
        const now = () => (internal as unknown as { who: { changed: { charge: number } } }).who.changed;
        beforeEach(() => {
          internal.account.arts = caveArts({ souls: ['seraph', 'bao'], soul: 'bao' });
          internal.combat.energy = 100;
          send('soul');
          pass(SOUL_TIME.rises + 300);
        });

        it('makes steam out of what it holds off, and lets all of it out at once', () => {
          const foe = internal.enemies[0]!;
          const pressed = () => {
            Object.assign(player, { x: foe.x - 60, y: foe.y });
            const before = foe.hp;
            send('attack', { act: 'bao4', dir: 2 });
            pass(1300);
            return before - foe.hp;
          };
          now().charge = 0;
          const cold = pressed();
          for (let i = 0; i < 4; i++) {
            internal.hp = 100;
            internal.applyPlayerDamage(player, 60, Date.now(), 'hurt');
          }
          expect(internal.hp).toBe(100 - 60 * (1 - bao.armour));
          expect(now().charge).toBe(bao.gauge.most);
          expect(pressed()).toBeGreaterThan(cold * 2.5);
          expect(now().charge).toBe(0);
        });

        it('takes a bite out of itself once, even when that blow would have been the last', () => {
          internal.hp = 40;
          internal.applyPlayerDamage(player, 4000, Date.now(), 'hurt');
          expect(internal.hp).toBe(internal.maxHp * bao.eats!.heals);
          expect(internal.shield).toBe(bao.eats!.shield);
          internal.shield = 0;
          internal.applyPlayerDamage(player, 4000, Date.now(), 'hurt');
          expect(internal.hp).toBe(0);
        });

        it('rolls through whoever is on the way', () => {
          const foe = internal.enemies[0]!;
          Object.assign(player, { x: foe.x - 60, y: foe.y });
          const before = foe.hp;
          send('dodge', { dx: 1, dy: 0 });
          expect(before - foe.hp).toBeGreaterThan(bao.least);
        });
      });

      describe('the sleeper', () => {
        const { dream } = SOULS;
        beforeEach(() => {
          internal.account.arts = caveArts({ souls: ['dream'], soul: 'dream' });
          internal.combat.energy = 100;
          send('soul');
          pass(SOUL_TIME.rises + 300);
        });

        it('strikes every light blow twice', () => {
          const foe = internal.enemies[0]!;
          Object.assign(player, { x: foe.x - 60, y: foe.y });
          const before = foe.hp;
          send('attack', { act: 'dre1', dir: 2 });
          pass(250);
          const first = before - foe.hp;
          expect(first).toBeGreaterThan(0);
          pass(400);
          expect(before - foe.hp - first).toBeCloseTo(first * dream.echo!.share, -1);
          // And not for ever.
          const after = foe.hp;
          pass(1500);
          expect(foe.hp).toBe(after);
        });

        it('lets some blows go right through', () => {
          internal.hp = 100;
          internal.rng = () => 0.29;
          internal.applyPlayerDamage(player, 50, Date.now(), 'hurt');
          expect(internal.hp).toBe(100);
          internal.rng = () => 0.31;
          internal.applyPlayerDamage(player, 50, Date.now(), 'hurt');
          expect(internal.hp).toBeLessThan(100);
        });

        it('puts the hall to sleep, and does half of what was done to it once more', () => {
          const foe = internal.enemies[0]!;
          foe.isBoss = false;
          foe.keeper = false;
          Object.assign(player, { x: foe.x - 300, y: foe.y });
          send('attack', { act: 'dre6', dir: 2 });
          pass(1200);
          expect(foe.recoverUntil).toBeGreaterThan(Date.now() + DREAM.ms - 600);
          const asleep = foe.hp;
          internal.damageEnemy(foe, 4000);
          const done = asleep - foe.hp;
          const before = foe.hp;
          pass(DREAM.ms);
          const woke = before - foe.hp;
          expect(woke).toBeGreaterThanOrEqual(done * DREAM.share + dream.least * DREAM.power - 1);
          expect(woke).toBeLessThan(done * DREAM.share + dream.least * DREAM.power + 100);
          expect(emittedEffects().some((e) => e.kind === 'soul_wake')).toBe(true);
        });
      });

      it('is lent to nobody in the challenge of the week', () => {
        internal.journey!.state.week = { key: 'x' } as never;
        send('soul');
        expect(shown().soul).toBeUndefined();
      });
    });

    it('hurts more with a tempered weapon', () => {
      enter();
      const foe = internal.enemies[0]!;
      Object.assign(foe, { hp: 5000, maxHp: 5000 });
      Object.assign(player, { x: foe.x - 40, y: foe.y });
      internal.account.weapon = 'ancient';
      const blow = () => {
        const before = foe.hp;
        internal.comboCount = 0;
        internal.basicComboStep = 1;
        vi.advanceTimersByTime(2000);
        send('attack');
        return before - foe.hp;
      };
      const plain = blow();
      internal.account.temper = { ancient: 5 };
      expect(blow()).toBe(Math.round(plain * 1.2));
    });

    it('freezes, shatters, wards and slips away with the right gems', () => {
      enter();
      const [foe, near] = internal.enemies as [CaveEnemy, CaveEnemy];
      Object.assign(foe, { x: 600, y: 420, hp: 5000, maxHp: 5000, isElite: false });
      Object.assign(near, { x: 650, y: 420, hp: 5000, maxHp: 5000, isElite: false });
      Object.assign(player, { x: 560, y: 420 });
      internal.account.weapon = 'iron';
      wear({ id: 'rime', level: 3 }, { id: 'shatter', level: 1 }, { id: 'iceguard', level: 1 });
      for (let i = 0; i < 3; i++) {
        vi.advanceTimersByTime(500);
        send('attack');
      }
      expect(foe.statusFreezeUntil).toBeGreaterThan(Date.now());
      // Ice in tune: whoever breaks chills those next to them.
      foe.hp = 1;
      vi.advanceTimersByTime(500);
      send('attack');
      expect(foe.hp).toBe(0);
      expect(near.statusFreezeUntil).toBeGreaterThan(Date.now());
      const hurt = () =>
        (
          internal as unknown as {
            applyPlayerDamage(p: PlayerState, n: number, now: number, kind: string): void;
          }
        ).applyPlayerDamage(player, 10, Date.now(), 'hurt');
      const hp = internal.hp;
      hurt();
      expect(internal.hp).toBe(hp);
      hurt();
      expect(internal.hp).toBe(hp - 10);
      vi.advanceTimersByTime(3000);
      internal.combat.energy = 0;
      send('dodge', { dx: 0, dy: 1 });
      hurt();
      hurt();
      expect(internal.hp).toBe(hp - 10);
      expect(internal.combat.energy).toBe(12);
      expect(emittedEffects().filter((e) => e.kind === 'perfect')).toHaveLength(1);
    });

    it('keeps blood that is too much as a shield', () => {
      enter();
      const foe = internal.enemies[0]!;
      Object.assign(foe, { hp: 5000, maxHp: 5000 });
      Object.assign(player, { x: foe.x - 40, y: foe.y });
      internal.account.weapon = 'twin_moon';
      wear({ id: 'thirst', level: 3 }, { id: 'heart', level: 1 });
      internal.hp = internal.maxHp;
      send('attack');
      expect(internal.shield).toBeGreaterThan(0);
      expect(internal.shield).toBeLessThanOrEqual(30);
    });

    describe('what the town has to do with it', () => {
      const settled = async () => {
        for (let i = 0; i < 20; i++) await Promise.resolve();
      };
      const sent = (action: string) => api.mock.calls.map(([b]) => b).filter((b) => b.action === action);

      it('eats what was cooked, once, and is the stronger for it to the end of the way', async () => {
        internal.account.meal = 'com_nam';
        send('start_trip', { region: 1, element: 'fire' });
        expect(internal.journey!.state.dish).toBe('com_nam');
        expect(internal.maxHp).toBe(110);
        expect(internal.hp).toBe(110);
        await settled();
        expect(sent('eat')).toHaveLength(1);
        expect(internal.account.meal ?? null).toBeNull();
        internal.hp = 0;
        internal.tick(50);
        await settled();
        vi.advanceTimersByTime(700);
        send('start_trip', { region: 1, element: 'fire' });
        expect(internal.maxHp).toBe(100);
      });

      it('lets the omen of the day change foes, and keeps to it past midnight', () => {
        send('start_trip', { region: 1, element: 'fire' });
        const omen = omenOf(getBienHoaDateKey());
        expect(internal.journey!.state.omen).toBe(omen.id);
        expect(omen.id).toBe('trang_mau');
        const hurt = internal.enemies[0]!.damage!;
        expect(hurt).toBeGreaterThan(
          roomFoes(1, 0, { kind: 'hunt', goal: 'waves' }, () => 0.99)[0]![0]!.damage!,
        );
        const { mods } = Journey.restore(JSON.stringify(internal.journey!.state), new Map(), () => 0.5)!;
        expect(mods.foeDamage).toBe(1.15);
      });

      it('offers other gems once to whoever had the sweet corn', () => {
        internal.account.meal = 'che_bap';
        send('start_trip', { region: 1, element: 'fire' });
        finish();
        Object.assign(player, { x: internal.chest!.x, y: internal.chest!.y });
        vi.advanceTimersByTime(700);
        send('interact');
        const first = internal.journey!.offer!;
        expect(first.options.map((o) => o.id)).toContain('reroll');
        send('pick', { offer: first.id, option: 'reroll' });
        const second = internal.journey!.offer!;
        expect(second.id).not.toBe(first.id);
        expect(second.options.every((o) => o.gem)).toBe(true);
      });

      it('writes the fall of a guardian down at once, tells of the honour, and the rest at the end', async () => {
        api.mockImplementation(async (b: { action: string; lore?: { cleared?: number } }) => ({
          ...structuredClone(internal.account),
          ...(b.lore?.cleared
            ? { honours: [{ title: 'Người Dỗ Slime', item: 'furn_cave_moss', fame: 10 }] }
            : {}),
        }));
        send('start_trip', { region: 1, element: 'fire' });
        down();
        await settled();
        expect(sent('lore')).toHaveLength(1);
        expect(sent('lore')[0]!.lore.cleared).toBe(1);
        expect(broadcastSpy).toHaveBeenCalledWith('cave:honour', { title: 'Người Dỗ Slime', item: true });
        choose('home');
        await settled();
        const [, end] = sent('lore');
        expect(end!.lore.cleared).toBeUndefined();
        expect(end!.requestId).not.toBe(sent('lore')[0]!.requestId);
      });
    });

    describe('two kinds together', () => {
      /** One foe within reach that outlives anything. */
      const facing = () => {
        enter();
        const foe = internal.enemies[0]!;
        internal.enemies.splice(1);
        Object.assign(foe, { hp: 9000, maxHp: 9000, nextAttack: Infinity, windup: 0 });
        Object.assign(player, { x: foe.x - 40, y: foe.y });
        internal.account.weapon = 'iron';
        return foe;
      };

      it('fire and ice blind whoever burns and freezes, and only with two gems of each', () => {
        const foe = facing();
        const both = { statusBurnUntil: Date.now() + 9000, statusSlowUntil: Date.now() + 9000 };
        Object.assign(foe, both);
        wear({ id: 'melt', level: 1 }, { id: 'blast', level: 1 }, { id: 'shatter', level: 1 });
        send('attack');
        expect(foe.statusBlindUntil).toBeUndefined();
        wear(
          { id: 'melt', level: 1 },
          { id: 'blast', level: 1 },
          { id: 'shatter', level: 1 },
          { id: 'chill', level: 1 },
        );
        vi.advanceTimersByTime(700);
        send('attack');
        expect(foe.statusBlindUntil).toBeGreaterThan(Date.now());
        // It strikes, and strikes past.
        const { hp } = internal;
        Object.assign(foe, { attackKind: 'radial_burst', windup: Date.now() });
        internal.tick(50);
        expect(internal.hp).toBe(hp);
      });

      it('blood and shadow give health for a leap in the nick of time', () => {
        const foe = facing();
        wear(
          { id: 'oath', level: 1 },
          { id: 'mend', level: 1 },
          { id: 'wind', level: 1 },
          { id: 'opening', level: 1 },
        );
        internal.hp = 50;
        send('dodge', { dx: 0, dy: 1 });
        Object.assign(foe, { x: player.x, y: player.y, attackKind: 'radial_burst', windup: Date.now() });
        internal.tick(50);
        expect(internal.hp).toBe(56);
      });
    });
  });

  it('stands still while nobody is on the line, clocks and all', () => {
    into('hunt', 'guard');
    const left = internal.task!.until - Date.now();
    player.connected = false;
    pass(60_000);
    expect(internal.open).toBe(false);
    player.connected = true;
    expect(internal.task!.until - Date.now()).toBeGreaterThan(left - 200);
    // Nobody strikes in the very moment of coming back.
    const { hp } = internal;
    pass(100);
    expect(internal.hp).toBe(hp);
  });

  it('does not lose a gem at the door: it asks again', () => {
    into('hunt', 'waves');
    internal.open = true;
    internal.journey!.offerGems('training');
    internal.chest!.opened = true;
    internal.doors = [{ id: 'door-0', kind: 'mine', ...CAVE_GATE }];
    Object.assign(player, CAVE_GATE);
    vi.advanceTimersByTime(700);
    const { room: here } = internal.journey!.state;
    send('interact');
    expect(internal.journey!.state.room).toBe(here);
    expect(client.send).toHaveBeenCalledWith('cave:offer', {});
    const { id, options } = internal.journey!.offer!;
    send('pick', { offer: id, option: options[0]!.id });
    vi.advanceTimersByTime(700);
    send('interact');
    expect(internal.journey!.state.room).toBe(here + 1);
  });

  it('bleeds on while one keeps striking, a fifth of the blow in three seconds', () => {
    enter();
    internal.account.weapon = 'ancient';
    const [foe] = internal.enemies;
    Object.assign(foe!, { hp: 1e6, maxHp: 1e6, x: 600, y: 400, nextAttack: 1e12, speed: 0 });
    internal.enemies = [foe!];
    const hurt = (room as unknown as { damageEnemy(e: CaveEnemy, n: number): void }).damageEnemy.bind(room);
    let struck = 0;
    for (let i = 0; i < 20; i++) {
      const before = foe!.hp;
      hurt(foe!, 100);
      struck += before - foe!.hp;
      pass(300);
    }
    const bled = 1e6 - foe!.hp - struck;
    // Six seconds of it, near enough a fifteenth of a blow each.
    expect(bled).toBeGreaterThan(30);
    const { hp } = foe!;
    pass(5000);
    expect(hp - foe!.hp).toBeGreaterThan(15);
  });

  it('calls the lightning of a charged gem down with every tenth blow, however long the chain', () => {
    enter();
    wear({ id: 'charge', level: 1 });
    const [foe] = internal.enemies;
    Object.assign(foe!, { hp: 1e6, maxHp: 1e6, nextAttack: 1e12 });
    internal.enemies = [foe!];
    const hurt = (room as unknown as { damageEnemy(e: CaveEnemy, n: number): void }).damageEnemy.bind(room);
    broadcastSpy.mockClear();
    for (let i = 0; i < 100; i++) hurt(foe!, 1);
    expect(emittedEffects().filter((e) => e.kind === 'starburst')).toHaveLength(10);
  });

  describe('the halls of the guardians', () => {
    const view = () => (room as unknown as { wrath: { view: CaveWrathView | null } }).wrath.view;
    const boss = () => internal.enemies.find((e) => e.isBoss)!;
    /** Everything else keeps still, so that only the great blow can hurt. */
    const alone = () => {
      for (const e of internal.enemies) if (!e.isBoss) e.hp = 0;
      Object.assign(boss(), { nextAttack: 1e12, speed: 0 });
      (room as unknown as { wrath: { nextTrick: number } }).wrath.nextTrick = 1e12;
      internal.tricks.things = [];
      internal.layout.hazards = [];
    };
    const wrathOf = (region: number) => {
      into('boss', undefined, region);
      pass(3000);
      alone();
      boss().hp = boss().maxHp * 0.6;
      pass(50);
    };

    it('let the guardian show itself first: nobody strikes, nobody is struck', () => {
      into('boss', undefined, 2);
      const before = boss().hp;
      const at = { x: boss().x, y: boss().y };
      (room as unknown as { damageEnemy(e: CaveEnemy, n: number): void }).damageEnemy(boss(), 100);
      Object.assign(player, { x: at.x + 30, y: at.y });
      pass(2000);
      expect(boss().hp).toBe(before);
      expect(boss()).toMatchObject(at);
      expect(internal.hp).toBe(100);
    });

    it('shake but for a few bright places, one of them within reach', () => {
      wrathOf(2);
      const now = view()!;
      expect(now).toMatchObject({ mode: 'slabs', name: 'Địa Chấn' });
      expect(now.safe.length).toBeGreaterThanOrEqual(2);
      expect(Math.min(...now.safe.map((s) => Math.hypot(s.x - player.x, s.y - player.y)))).toBeLessThan(700);
      Object.assign(player, { x: now.safe[0]!.x, y: now.safe[0]!.y });
      pass(3800);
      expect(internal.hp).toBe(100);
      expect(view()).toBeNull();
      // Spent, and open to whoever has lived through it.
      expect(boss().openUntil).toBeGreaterThan(Date.now());
      boss().hp = boss().maxHp * 0.2;
      pass(4500);
      const again = view()!;
      const spot = { x: 480, y: 420 };
      expect(again.safe.every((s) => Math.hypot(s.x - spot.x, s.y - spot.y) > s.r)).toBe(true);
      Object.assign(player, spot);
      pass(3800);
      expect(internal.hp).toBeLessThan(75);
      expect(internal.hp).toBeGreaterThan(40);
    });

    it('send a wave out that breaks on rock, and runs under whoever leaps', () => {
      wrathOf(1);
      expect(view()!.mode).toBe('wave');
      const rock = internal.layout.obstacles.find((o) => o.rect.x > 700)!.rect;
      const [cx, cy] = [rock.x + rock.w / 2, rock.y + rock.h / 2];
      const a = Math.atan2(cy - 408, cx - 604);
      Object.assign(player, { x: cx + Math.cos(a) * 60, y: cy + Math.sin(a) * 60 });
      pass(6000);
      expect(internal.hp).toBe(100);
      boss().hp = boss().maxHp * 0.2;
      while (!view()) pass(50);
      Object.assign(player, { x: 604, y: 650 });
      while (view() && Date.now() < view()!.strikeAt + 350) pass(50);
      internal.dodgeInvulnUntil = Date.now() + 320;
      pass(3000);
      expect(internal.hp).toBe(100);
    });

    it('freeze all that the ice lord sees', () => {
      wrathOf(4);
      expect(view()!.mode).toBe('shade');
      Object.assign(player, { x: 604, y: 600 });
      pass(3800);
      expect(internal.hp).toBeLessThan(70);
      expect(internal.hp).toBeGreaterThan(30);
    });

    it('come down in three parts at the bottom', () => {
      wrathOf(6);
      const seen = new Set<string>();
      for (let i = 0; i < 260 && view(); i++) {
        seen.add(view()!.mode);
        internal.hp = 100;
        pass(50);
      }
      expect([...seen]).toEqual(['wave', 'slabs', 'shade']);
    });

    it('fall silent with their guardian, and open a moment later', () => {
      into('boss', undefined, 2);
      pass(3100);
      boss().hp = 1;
      (room as unknown as { damageEnemy(e: CaveEnemy, n: number): void }).damageEnemy(boss(), 100);
      expect(emittedEffects().some((e) => e.kind === 'boss_fall')).toBe(true);
      expect(internal.enemies.every((e) => e.hp <= 0)).toBe(true);
      pass(500);
      expect(internal.open).toBe(false);
      pass(2200);
      expect(internal.open).toBe(true);
      expect(internal.doors[0]!.id).toBe('lift');
    });
  });

  describe('hunts that are a little different', () => {
    it('a seal opens for whoever stands on it, closes behind them, and ends the fight', () => {
      into('hunt', 'altar');
      const altar = () => internal.task!.altar!;
      internal.hp = 1e6;
      Object.assign(player, { x: altar().x, y: altar().y });
      for (const e of internal.enemies) e.nextAttack = 1e15;
      pass(3000);
      const been = altar().ms;
      expect(been).toBeGreaterThan(2500);
      Object.assign(player, { x: altar().x > 600 ? 200 : 1000, y: altar().y });
      pass(1000);
      expect(altar().ms).toBeLessThan(been);
      expect(altar().ms).toBeGreaterThan(0);
      // Nobody left to fight does not open it.
      fell();
      fell();
      pass(200);
      expect(internal.open).toBe(false);
      Object.assign(player, { x: altar().x, y: altar().y });
      altar().ms = 16_950;
      pass(200);
      expect(internal.open).toBe(true);
      expect(internal.enemies.every((e) => e.hp <= 0)).toBe(true);
    });

    it('a twist goes through the door with whoever walks alone', () => {
      into('hunt', 'waves');
      internal.open = true;
      internal.chest!.opened = true;
      internal.journey!.offer = null;
      internal.doors = [{ id: 'door-1', kind: 'hunt', goal: 'nests', twist: 'rich', ...CAVE_GATE }];
      Object.assign(player, CAVE_GATE);
      vi.advanceTimersByTime(700);
      send('interact');
      expect(internal.journey!.state.door).toEqual({
        id: 'door-1',
        kind: 'hunt',
        goal: 'nests',
        twist: 'rich',
      });
    });

    it('a twist on the door is what the room has', () => {
      const speed = (twist?: 'swift' | 'charged') => {
        into('hunt', 'waves');
        internal.journey!.state.door = {
          id: 'door-0',
          kind: 'hunt',
          goal: 'waves',
          ...(twist ? { twist } : {}),
        };
        internal.rng = dice(5);
        (room as unknown as { enterRoom(): void }).enterRoom();
        const sparks = (internal.tricks.things as { kind: string }[]).filter(
          (t) => t.kind === 'spark',
        ).length;
        return { speed: internal.enemies[0]!.speed!, sparks };
      };
      const plain = speed();
      expect(speed('swift').speed).toBeGreaterThan(plain.speed * 1.15);
      expect(speed('charged').sparks).toBeGreaterThan(plain.sparks + 2);
    });
  });

  describe('the vaults', () => {
    const riddle = () => (room as unknown as { puzzle: CavePuzzle }).puzzle;
    const self = () => (room as unknown as { who: { sessionId: string } }).who.sessionId;
    const set = (kind: PuzzleKind, here = () => [{ sid: self(), x: player.x, y: player.y }]) => {
      into('puzzle', undefined, 2);
      const made = new CavePuzzle(
        { region: 2, here, rng: dice(7), effect: vi.fn(), sting: () => void (internal.hp -= 5) },
        Date.now(),
        kind,
      );
      Object.assign(room, { puzzle: made });
      internal.tricks.things = made.pieces;
    };
    const touch = (i: number) => {
      const p = riddle().pieces[i]!;
      Object.assign(player, { x: p.x + 30, y: p.y });
      vi.advanceTimersByTime(500);
      send('interact');
    };

    const lit = () => riddle().pieces.filter((p) => p.lit);

    it('open for whoever is on every plate in time, and take one back for each that is missed', () => {
      set('steps');
      const run = (there: boolean) => {
        for (let i = 0; i < 60 && !lit().length; i++) pass(50);
        const [at] = lit();
        Object.assign(player, there ? { x: at!.x, y: at!.y } : { x: 180, y: 416 });
        for (let i = 0; i < 80 && lit().includes(at!) && !riddle().solved; i++) pass(50);
      };
      const { of } = riddle().view(Date.now());
      run(true);
      run(true);
      expect(riddle().view(Date.now()).now).toBe(2);
      run(false);
      expect(riddle().view(Date.now()).now).toBe(1);
      for (let i = 1; i < of; i++) run(true);
      expect(riddle().solved).toBe(true);
      expect(internal.chest!.unlocked).toBe(true);
    });

    it('ask two plates at once of two people', () => {
      const other = { sid: 'friend', x: 0, y: 0 };
      set('steps', () => [{ sid: self(), x: player.x, y: player.y }, other]);
      for (let i = 0; i < 60 && !lit().length; i++) pass(50);
      const [a, b] = lit();
      Object.assign(player, { x: a!.x, y: a!.y });
      pass(200);
      expect(riddle().view(Date.now()).now).toBe(0);
      Object.assign(other, { x: b!.x, y: b!.y });
      pass(100);
      expect(riddle().view(Date.now()).now).toBe(1);
    });

    it('open for whoever carries the fire to every bowl before it goes out', () => {
      set('flame');
      touch(0);
      expect(riddle().view(Date.now()).torch).toMatchObject({ sid: self() });
      pass(4000);
      expect(riddle().view(Date.now()).torch).toBeUndefined();
      touch(1);
      expect(riddle().view(Date.now()).now).toBe(0);
      for (const i of [1, 2, 3]) {
        touch(0);
        touch(i);
      }
      expect(riddle().solved).toBe(true);
      expect(internal.chest!.unlocked).toBe(true);
    });

    it('a bowl that has waited too long goes out again', () => {
      set('flame');
      touch(0);
      touch(1);
      expect(lit()).toHaveLength(2);
      pass(20_000);
      expect(lit()).toHaveLength(1);
    });

    it('stay shut until the riddle is solved, but hold nobody back', () => {
      set('lamps');
      expect(internal.chest!.unlocked).toBe(false);
      expect(internal.doors.length).toBeGreaterThan(0);
      const { room: here } = internal.journey!.state;
      Object.assign(player, { x: internal.doors[0]!.x, y: internal.doors[0]!.y });
      vi.advanceTimersByTime(700);
      send('interact');
      expect(internal.journey!.state.room).toBe(here + 1);
    });

    it('open for whoever lights all the lamps, by hand or with a blow', () => {
      set('lamps');
      const bright = () => riddle().pieces.map((p) => Boolean(p.lit));
      // Which lamps to touch: tried on paper first.
      const n = bright().length;
      const answer = Array.from({ length: 2 ** n }, (_, m) => m).find((m) => {
        const all = bright();
        for (let i = 0; i < n; i++)
          if ((m >> i) & 1) for (const j of [i, (i + 1) % n, (i + n - 1) % n]) all[j] = !all[j];
        return all.every(Boolean);
      })!;
      expect(answer).toBeGreaterThan(0);
      for (let i = 0; i < n; i++) if ((answer >> i) & 1) touch(i);
      expect(riddle().solved).toBe(true);
      expect(internal.chest!.unlocked).toBe(true);
      Object.assign(player, { x: internal.chest!.x, y: internal.chest!.y });
      vi.advanceTimersByTime(700);
      send('interact');
      expect(internal.journey!.offer!.options.filter((o) => o.gem).every((o) => o.gem!.level >= 2)).toBe(
        true,
      );
    });

    it('sing, and start over when somebody gets it wrong', () => {
      set('chant');
      const song = (riddle() as unknown as { song: number[] }).song;
      // While the stones sing nobody is heard.
      pass(1600);
      touch(song[0]!);
      expect(riddle().view(Date.now()).now).toBe(0);
      pass(4000);
      touch(song[0]!);
      expect(riddle().view(Date.now()).now).toBe(1);
      const { hp } = internal;
      touch([0, 1, 2, 3, 4].find((i) => i !== song[1] && i !== song[0])!);
      expect(riddle().view(Date.now()).now).toBe(0);
      expect(internal.hp).toBeLessThan(hp);
      pass(5500);
      for (const i of song) touch(i);
      expect(riddle().solved).toBe(true);
    });

    it('turn their mirrors one at a time until the light arrives', () => {
      set('beam');
      const { pieces } = riddle();
      for (let m = 1; m < 2 ** pieces.length && !riddle().solved; m++) {
        // Every setting once, turning a single mirror from one to the next.
        const bit = Math.log2(m & -m);
        touch(bit);
      }
      expect(riddle().solved).toBe(true);
    });
  });
});
