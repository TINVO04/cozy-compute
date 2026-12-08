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
  type CaveAccount,
  type CaveBlessingId,
  type CaveChest,
  type CaveEffect,
  type CaveEnemy,
  type CaveFloorLayout,
  type CaveOre,
} from '@cozy/game-data';
import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../api.js';
import { PlayerState, RoomState } from '../schema.js';
import { BaseRoom, setDeps, type WorldSpec } from './base.js';
import { CaveRoom, type CaveSession } from './cave.js';
import type { CaveCombat } from './cave-combat.js';

interface Internals {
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
  dodgeCooldownUntil: number;
  dodgeInvulnUntil: number;
  potionCooldownUntil: number;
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

    // 3) Ancient sword bleed (DoT over 3s) + Combo hit #3 (1.1x multiplier)
    internal.account.weapon = 'ancient'; // base 55
    const hpBeforeBleed = target.hp;
    vi.advanceTimersByTime(500);
    send('attack');
    expect(internal.comboCount).toBe(3);
    const bleedHitDmg = Math.round(55 * 1.1);
    expect(target.hp).toBe(hpBeforeBleed - bleedHitDmg);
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
});
