import type { Client } from '@colyseus/core';
import {
  CAVE_DODGE,
  CAVE_EXIT,
  CAVE_GATE,
  CAVE_POTION,
  CAVE_SPAWN,
  CAVE_STAIRS,
  DEFAULT_APPEARANCE,
  caveAttackGeometry,
  caveFloorLayout,
  emptyCaveResources,
  isWalkable,
  swordHit,
  type CaveAccount,
  type CaveBlessingId,
  type CaveChest,
  type CaveEffect,
  type CaveEnemy,
  type CaveFloorLayout,
  type CaveHazard,
  type CaveOre,
  type CaveProjectile,
} from '@cozy/game-data';
import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../api.js';
import { PlayerState, RoomState } from '../schema.js';
import { BaseRoom, setDeps, type WorldSpec } from './base.js';
import { CaveRoom, type CaveSession } from './cave.js';
import type { CaveCombat } from './cave-combat.js';

interface Internals {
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
  shrineChoices: CaveBlessingId[] | null;
  activeBlessings: CaveBlessingId[];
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
  playerSpeedFor(d: unknown, p: PlayerState): number;
  flushLoot(): Promise<void>;
  pendingLoot: { requestId: string; quantity: number; bonusPotion?: boolean }[];
  clearedToday: boolean;
  clearedFloors: Set<number>;
}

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
        smembers: vi.fn().mockResolvedValue(['spin', 'guard', 'heal', 'invalid']),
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

  const enter = () => {
    Object.assign(player, CAVE_GATE);
    send('interact');
    vi.advanceTimersByTime(700);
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
    expect(internal.combat.learned).toEqual(['slash', 'spin', 'guard', 'heal']);
    api.mockClear();
    enter();
    const enemy = internal.enemies[0]!;
    Object.assign(player, { x: enemy.x - 30, y: enemy.y, dir: 2 });
    enemy.hp = 1;
    send('cast', { skill: 'rain', learned: true, damage: 99999 });
    expect(internal.combat.busy).toBe(false);
    send('cast', { skill: 'spin' });
    send('attack');
    expect(enemy.hp).toBe(1);
    vi.advanceTimersByTime(500);
    internal.tick(50);
    await Promise.resolve();
    expect(enemy.hp).toBe(0);
    expect(api).toHaveBeenCalledTimes(1);
    expect(api).toHaveBeenCalledWith(expect.objectContaining({ action: 'loot', quantity: 2 }));
    internal.tick(50);
    expect(api).toHaveBeenCalledTimes(1);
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
    send('cast', { skill: 'heal' });
    vi.advanceTimersByTime(800);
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
    expect(api).toHaveBeenCalledTimes(1);
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'loot',
        item: 'iron',
        quantity: 2,
        requestId: expect.stringContaining('enemy-0'),
      }),
    );
    vi.advanceTimersByTime(500);
    send('attack');
    expect(api).toHaveBeenCalledTimes(1);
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
    const secret = lost('fla7', 4000);
    expect(light).toBeGreaterThan(0);
    expect(heavy).toBeGreaterThan(light);
    expect(secret).toBeGreaterThan(heavy);
    // It needs its rest, and a blow of another sword is no blow at all.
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
    at[1] = { x: 480, y: 620 };
    Object.assign(foes[1]!, at[1]);
    const [behind, open] = watch(foes, at, 'cun1', 2, 1500);
    expect(behind).toBeNull();
    expect(open).not.toBeNull();
  });

  it('lets an arrow in the air reach its mark when the archer leaps away', () => {
    const { foes } = row(280, 340);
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
    send('attack', { act: 'khi5', dir: 2 });
    vi.advanceTimersByTime(3000);
    expect(hurt('shield_turtle')).toBe(15);
    vi.advanceTimersByTime(6000);
    expect(hurt('shield_turtle')).toBe(30);
  });

  it('requires proximity and three swings to mine; double_miner doubles yield; cannot repeat depleted node', async () => {
    enter();
    const ore = internal.ores[0]!;
    Object.assign(player, { x: 500, y: 400 });
    send('interact');
    expect(ore.hp).toBe(3);
    internal.activeBlessings.push('double_miner');
    Object.assign(player, { x: ore.x, y: ore.y + 40 });
    for (let i = 0; i < 3; i++) {
      vi.advanceTimersByTime(500);
      send('interact');
    }
    await Promise.resolve();
    expect(ore.hp).toBe(0);
    expect(api).toHaveBeenCalledTimes(1);
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'loot', item: ore.resource, quantity: 4 }),
    );
    vi.advanceTimersByTime(500);
    send('interact');
    expect(api).toHaveBeenCalledTimes(1);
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

    // Swift dodge blessing cuts cooldown by 35% and boosts move speed by 15%
    internal.activeBlessings.push('swift_dodge');
    vi.advanceTimersByTime(CAVE_DODGE.cooldownMs);
    const t0 = Date.now();
    send('dodge', { dx: -1, dy: 0 });
    expect(internal.dodgeCooldownUntil).toBe(t0 + Math.round(CAVE_DODGE.cooldownMs * 0.65));
    // Two 100ms ticks finish the 200ms dodge roll
    vi.advanceTimersByTime(100);
    internal.tick(100);
    vi.advanceTimersByTime(100);
    internal.tick(100);
    expect(internal.playerSpeedFor({}, player)).toBeCloseTo(150 * 1.15, 1);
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

    // 2) Crystal sword mana_siphon (+6 energy)
    internal.account.weapon = 'crystal';
    internal.combat.energy = 50;
    vi.advanceTimersByTime(500);
    send('attack');
    expect(internal.combat.energy).toBe(56);

    // 3) Ancient sword bleed (DoT over 3s) + 3-Hit Combo Finisher (1.25x & cleaves neighbor within 104px!)
    internal.account.weapon = 'ancient'; // base 55
    const hpBeforeBleed = target.hp;
    const neighborBeforeCleave = neighbor.hp;
    vi.advanceTimersByTime(500);
    send('attack');
    // Hit 3 Finisher strikes both target (combo #3 -> 1.1x) and neighbor (combo #4)
    expect(internal.comboCount).toBe(4);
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

    // 5) Frost sword crit + slow + lifesteal + crit_fury blessing
    internal.account.weapon = 'frost';
    internal.activeBlessings.push('lifesteal', 'crit_fury');
    internal.hp = 50;
    internal.rng = () => 0.01; // force crit
    vi.advanceTimersByTime(500);
    send('attack');
    expect(emittedEffects().some((e) => e.kind === 'crit')).toBe(true);
    expect(target.statusSlowUntil).toBeGreaterThan(Date.now());
    expect(internal.hp).toBeGreaterThan(50);
  });

  it('unlocks floor chest & 3-card blessing shrine on floor clear, persists highestFloor, and supports select_floor', async () => {
    enter();
    expect(internal.chest?.unlocked).toBe(false);
    expect(internal.shrineChoices).toBeNull();

    // Defeat all enemies on floor 1
    for (let i = 0; i < internal.enemies.length - 1; i++) internal.enemies[i]!.hp = 0;
    const last = internal.enemies[internal.enemies.length - 1]!;
    last.hp = 1;
    Object.assign(player, { x: last.x - 30, y: last.y });
    send('attack');
    await Promise.resolve();
    await Promise.resolve();

    expect(internal.clearedToday).toBe(true);
    expect(internal.chest?.unlocked).toBe(true);
    expect(internal.shrineChoices).toHaveLength(3);
    expect(api).toHaveBeenCalledWith(expect.objectContaining({ action: 'progress', floor: 1 }));
    expect(internal.account.highestFloor).toBe(1);

    // Cannot pick an unoffered blessing
    const unoffered = (
      [
        'lifesteal',
        'swift_dodge',
        'crit_fury',
        'quartz_armor',
        'mana_storm',
        'double_miner',
      ] as CaveBlessingId[]
    ).find((b) => !internal.shrineChoices!.includes(b))!;
    send('choose_blessing', { blessing: unoffered });
    expect(internal.activeBlessings).toHaveLength(0);

    // Pick offered blessing -> applies immediately & persists to Floor 2!
    const picked = internal.shrineChoices![0]!;
    send('choose_blessing', { blessing: picked });
    expect(internal.activeBlessings).toEqual([picked]);
    expect(internal.shrineChoices).toBeNull();

    // Open chest once -> loot saved; cannot open twice
    Object.assign(player, { x: internal.chest!.x, y: internal.chest!.y });
    vi.advanceTimersByTime(500);
    send('interact');
    await Promise.resolve();
    expect(internal.chest!.opened).toBe(true);
    expect(emittedEffects().some((e) => e.kind === 'chest_open')).toBe(true);
    const apiCountAfterChest = api.mock.calls.length;
    vi.advanceTimersByTime(500);
    send('interact');
    expect(api.mock.calls.length).toBe(apiCountAfterChest);

    // Advance to Floor 2 via stairs -> blessings persist across floors!
    Object.assign(player, CAVE_STAIRS);
    vi.advanceTimersByTime(500);
    send('interact');
    expect(internal.floor).toBe(2);
    expect(internal.activeBlessings).toEqual([picked]);

    // Retreat to Floor 0 -> expedition resets blessings; select_floor allows unlocked floor 2, rejects locked floor 7
    vi.advanceTimersByTime(700);
    send('retreat');
    expect(internal.floor).toBe(0);
    expect(internal.activeBlessings).toEqual([]);

    vi.advanceTimersByTime(700);
    send('select_floor', { floor: 7 });
    expect(internal.floor).toBe(0);

    send('select_floor', { floor: 2 });
    expect(internal.floor).toBe(2);
  });

  it('triggers environmental hazards (healing spring, frost slow & lava damage) mitigated by quartz_armor', () => {
    internal.account.highestFloor = 13;
    send('select_floor', { floor: 13 });
    vi.advanceTimersByTime(700);
    internal.enemies = []; // isolate environmental hazards from monster aggro
    const lava = internal.layout.hazards.find((h) => h.kind === 'lava_pool')!;
    Object.assign(player, { x: lava.x, y: lava.y });
    internal.tick(50);
    expect(internal.hp).toBe(100 - lava.damagePerTick);
    expect(emittedEffects().some((e) => e.kind === 'hazard_tick')).toBe(true);

    // With quartz_armor, damage is reduced by 20% and maxHp is 130
    internal.activeBlessings.push('quartz_armor');
    expect(internal.maxHp).toBe(130);
    const hpBefore = internal.hp;
    vi.advanceTimersByTime(lava.tickMs + 100);
    internal.tick(50);
    expect(internal.hp).toBe(hpBefore - Math.ceil(lava.damagePerTick * 0.8));

    // Frost patch on Floor 11 slows movement speed
    vi.advanceTimersByTime(700);
    send('retreat');
    vi.advanceTimersByTime(700);
    send('select_floor', { floor: 11 });
    vi.advanceTimersByTime(700);
    internal.enemies = [];
    const frost = internal.layout.hazards.find((h) => h.kind === 'frost_patch')!;
    Object.assign(player, { x: frost.x, y: frost.y });
    expect(internal.playerSpeedFor({}, player)).toBeCloseTo(150 * (frost.slowFactor ?? 0.72), 1);

    // Healing spring on Floor 2 restores HP
    vi.advanceTimersByTime(700);
    send('retreat');
    vi.advanceTimersByTime(700);
    send('select_floor', { floor: 2 });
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
    send('select_floor', { floor: 5 });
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
    send('select_floor', { floor: 18 });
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
    send('select_floor', { floor: 18 });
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

  it('retries failed loot with the same id and prevents floor changes until saved', async () => {
    api.mockRejectedValueOnce(new Error('temporary outage'));
    enter();
    const enemy = internal.enemies[0]!;
    enemy.hp = 1;
    Object.assign(player, { x: enemy.x, y: enemy.y });
    send('attack');
    await Promise.resolve();
    expect(internal.pendingLoot).toHaveLength(1);
    vi.advanceTimersByTime(600);
    send('retreat');
    expect(internal.floor).toBe(1);
    vi.advanceTimersByTime(2200);
    await internal.flushLoot();
    expect(api.mock.calls[0]![0].requestId).toBe(api.mock.calls[1]![0].requestId);
    expect(internal.pendingLoot).toHaveLength(0);
  });

  it('enforces anti-farming: killed monsters remain dead when re-entering on the same day, respawn next day', async () => {
    enter();
    expect(internal.enemies.length).toBeGreaterThan(0);
    const initialCount = internal.enemies.length;
    const target = internal.enemies[0]!;
    target.hp = 1;
    Object.assign(player, { x: target.x, y: target.y });
    send('attack');
    await Promise.resolve();
    expect(target.hp).toBe(0);

    // Retreat to floor 0
    vi.advanceTimersByTime(800);
    send('retreat');
    expect(internal.floor).toBe(0);

    // Re-enter floor 1 on the same day
    vi.advanceTimersByTime(800);
    enter();
    expect(internal.floor).toBe(1);
    expect(internal.enemies.length).toBe(initialCount - 1);
    expect(internal.enemies.some((e) => e.id === target.id)).toBe(false);

    // Mark floor 1 cleared
    internal.enemies.forEach((e) => {
      e.hp = 0;
    });
    internal.clearedToday = true;
    internal.clearedFloors.add(1);

    // Retreat to floor 0
    vi.advanceTimersByTime(800);
    send('retreat');
    expect(internal.floor).toBe(0);

    // Re-entering cleared floor today has 0 monsters
    vi.advanceTimersByTime(800);
    enter();
    expect(internal.floor).toBe(1);
    expect(internal.enemies.length).toBe(0);

    // Advance system time by 24 hours (next day)
    vi.advanceTimersByTime(24 * 3600 * 1000 + 1000);
    send('retreat');
    expect(internal.floor).toBe(0);
    vi.advanceTimersByTime(800);
    enter();
    expect(internal.floor).toBe(1);
    expect(internal.enemies.length).toBe(initialCount);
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
      { requestId: 'loot-a', item: 'stone', quantity: 2, x: 100, y: 100 } as never,
      { requestId: 'loot-b', item: 'iron', quantity: 3, x: 120, y: 100 } as never,
      { requestId: 'loot-c', item: 'crystal', quantity: 1, x: 140, y: 100 } as never,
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
    internal.clearedToday = true;
    vi.advanceTimersByTime(700);
    send('interact');
    expect(internal.floor).toBe(1);
    expect(client.send).toHaveBeenCalledWith('cave:confirm_exit', { mode: 'retreat' });

    // 4. Floor 18 cleared stairs -> emits cave:confirm_exit with reason: 'floor18' instead of instantly wiping unlooted Void Chest
    (client.send as ReturnType<typeof vi.fn>).mockClear();
    vi.advanceTimersByTime(700);
    send('retreat');
    internal.account.highestFloor = 18;
    vi.advanceTimersByTime(700);
    send('select_floor', { floor: 18 });
    vi.advanceTimersByTime(700);
    internal.enemies.forEach((e) => {
      e.hp = 0;
    });
    internal.clearedToday = true;
    Object.assign(player, CAVE_STAIRS);
    vi.advanceTimersByTime(700);
    send('interact');
    expect(internal.floor).toBe(18);
    expect(client.send).toHaveBeenCalledWith('cave:confirm_exit', { mode: 'retreat', reason: 'floor18' });
  });

  it('rejects laser hits behind the caster (rawDot < 0) and enforces tightened halfWidth = 26', () => {
    internal.account.highestFloor = 10;
    send('select_floor', { floor: 10 });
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

    // Start a long-windup martial skill (rain = 950ms windup), then press Shift Dodge -> cancels windup cleanly!
    internal.combat.learned = ['slash', 'rain'];
    internal.combat.energy = 100;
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
    internal.combat.learned = ['slash', 'guard', 'step'];
    const e1 = internal.enemies[0]!;
    e1.hp = 200;
    e1.maxHp = 200;
    e1.damage = 20;
    player.x = 500;
    player.y = 400;
    e1.x = 540;
    e1.y = 400;
    internal.enemies = [e1];

    // 1. Cast guard (cost 24 -> energy 76), let enemy strike hit while guarding -> Phản Chấn triggers!
    internal.combat.energy = 100;
    send('cast', { skill: 'guard' });
    expect(internal.combat.energy).toBe(76);
    e1.windup = Date.now();
    internal.tick(50);

    // Guard reduced damage to ceil(20 * 0.25) = 5; Phản Chấn dealt round(36 * 1.1) = 40 & refunded +15 energy!
    expect(internal.hp).toBe(95);
    expect(e1.hp).toBe(200 - Math.round(36 * 1.1));
    expect(internal.combat.energy).toBeGreaterThanOrEqual(91);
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
    // Advance 120ms to launch step dash -> decoy registered at (500, 400), i-frames refreshed!
    vi.advanceTimersByTime(120);
    internal.tick(50);
    expect(internal.dodgeInvulnUntil).toBeGreaterThanOrEqual(Date.now() + 280);

    // Incoming hit during step i-frames deals 0 damage!
    e1.windup = Date.now();
    e1.attackKind = 'radial_burst';
    internal.tick(50);
    expect(internal.hp).toBe(hpBeforeStep);

    // Advance 420ms -> Shadow Decoy detonates at (500, 400) dealing round(36 * 0.75) = 27 to e1 (40px away <= 84px)!
    const e1BeforeDecoy = e1.hp;
    vi.advanceTimersByTime(420);
    internal.tick(50);
    expect(emittedEffects().some((fx) => fx.kind === 'decoy_burst' && fx.radius === 84)).toBe(true);
    expect(e1.hp).toBeLessThan(e1BeforeDecoy);
  });

  it('enforces ring_nova donut safety (inner eye < 68px & outer > radius safe, ring hits)', () => {
    internal.account.highestFloor = 10;
    send('select_floor', { floor: 10 });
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
    send('select_floor', { floor: 4 });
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
    send('select_floor', { floor: 5 });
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
    send('select_floor', { floor: 18 });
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
    send('select_floor', { floor: 13 });
    vi.advanceTimersByTime(700);
    internal.account.weapon = 'frost'; // base 90
    const shielded = internal.enemies.find((e) => e.affix === 'shielded')!;
    shielded.hp = 500;
    shielded.maxHp = 500;
    internal.enemies = [shielded];
    player.x = shielded.x - 40;
    player.y = shielded.y;
    send('attack');
    expect(shielded.hp).toBe(500 - Math.round(90 * 0.78));

    // 2. Volatile Elite on Floor 9 leaves a 900ms crimson death nova (92px, 18 dmg)
    vi.advanceTimersByTime(700);
    send('retreat');
    vi.advanceTimersByTime(700);
    send('select_floor', { floor: 9 });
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
    send('select_floor', { floor: 7 });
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
    send('select_floor', { floor: 18 });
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
});
