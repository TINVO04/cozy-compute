import { randomUUID } from 'node:crypto';
import type { AuthContext, Client } from '@colyseus/core';
import {
  aimAt,
  CAVE_MYSTIC,
  caveGuardShare,
  facingAngle,
  inTheWay,
  SECRET_COOLDOWN_MS,
  swordHit,
  swordStyle,
  type SwordHit,
  CAVE_BASE_MAX_HP,
  CAVE_BLESSINGS,
  CAVE_COMBO,
  CAVE_DODGE,
  CAVE_EXIT,
  CAVE_GATE,
  CAVE_HEIGHT,
  CAVE_INTERACT_RADIUS,
  CAVE_MAX_FLOOR,
  CAVE_POTION,
  CAVE_RESOURCES,
  CAVE_SHOP,
  CAVE_STAIRS,
  CAVE_WIDTH,
  MARTIAL_SKILLS,
  canSelectCaveFloor,
  caveActiveBoss,
  caveAttackGeometry,
  caveComboTier,
  caveDifficultyTierForFloor,
  caveDodgeDestination,
  caveEnemyLoot,
  caveFloor,
  caveFloorChest,
  caveFloorLayout,
  caveFloorTitle,
  caveNear,
  caveOreLoot,
  getBienHoaDateKey,
  getCaveBlessing,
  getCaveWeapon,
  isWalkable,
  rollCaveBlessingChoices,
  type CaveAccount,
  type CaveAttackKind,
  type CaveBlessingId,
  type CaveChest,
  type CaveComboState,
  type CaveEffect,
  type CaveEnemy,
  type CaveFloorLayout,
  type CaveHazard,
  type CaveOre,
  type CaveProjectile,
  type CaveResource,
  type CaveSnapshot,
  type MartialSkillId,
} from '@cozy/game-data';
import type { PlayerState } from '../schema.js';
import { BaseRoom, getDeps, type AuthenticatedSession, type ClientData, type WorldSpec } from './base.js';
import { CaveCombat } from './cave-combat.js';
import { isSafeId } from '../security/guard.js';
import { consumeEntryTicket, reportRealtimeSecurityEvent } from '../security/redis-security.js';

interface Spot {
  x: number;
  y: number;
}

interface PendingLoot {
  requestId: string;
  item: CaveResource;
  quantity: number;
  x: number;
  y: number;
  bonusPotion?: boolean;
}

interface ActiveDodge {
  from: { x: number; y: number };
  to: { x: number; y: number };
  elapsed: number;
  duration: number;
}

interface EnemyDotState {
  bleedTickAt: number;
  bleedDmg: number;
  burnTickAt: number;
  burnDmg: number;
}

interface PendingDecoy {
  x: number;
  y: number;
  detonateAt: number;
  radius: number;
  damage: number;
}

interface PendingVolatile {
  x: number;
  y: number;
  detonateAt: number;
  radius: number;
  damage: number;
}

interface EnemyAiRuntime {
  flankSign: -1 | 1;
  cycleOffsetMs: number;
  nextBlinkAt: number;
  attackIndex: number;
}

const REQUEST_ID_RE = /^[a-zA-Z0-9-]{8,80}$/;
const ENEMY_ID_RE = /^enemy-\d+$/;
const ORE_ID_RE = /^ore-\d+$/;

interface CaveInitData {
  account: CaveAccount;
  learned: MartialSkillId[];
  dailyDateKey: string;
  clearedFloors: number[];
  openedChests: number[];
  killedPerFloor: Record<number, string[]>;
  minedPerFloor: Record<number, string[]>;
}

export interface CaveSession extends AuthenticatedSession {
  caveInit?: CaveInitData;
}

/** Private expeditions share the MMO movement/chat protocol. All combat is simulated authoritatively here. */
export class CaveRoom extends BaseRoom {
  override maxClients = 1;
  private ownerId = '';
  private floor = 0;
  private layout: CaveFloorLayout = caveFloorLayout(0);
  private hp: number = CAVE_BASE_MAX_HP;
  private enemies: CaveEnemy[] = [];
  private ores: CaveOre[] = [];
  private chest: CaveChest | null = null;
  private account: CaveAccount | null = null;
  private nextAction = 0;
  private lastSnapshot = 0;
  private busy = false;
  private tradeBusy = false;
  private floorTransitionBusy = false;
  private potionBusy = false;
  private flushPromise: Promise<void> | null = null;
  private runId = randomUUID();
  private pendingLoot: PendingLoot[] = [];
  private pendingProgressFloor = 0;
  private nextLootRetry = 0;
  private clearedToday = false;
  private dailyDateKey = '';
  private clearedFloors = new Set<number>();
  private openedChests = new Set<number>();
  private killedPerFloor = new Map<number, Set<string>>();
  private minedPerFloor = new Map<number, Set<string>>();
  private activeBlessings: CaveBlessingId[] = [];
  private shrineChoices: CaveBlessingId[] | null = null;
  private shrineClaimedFloors = new Set<number>();
  private comboCount = 0;
  private comboExpiresAt = 0;
  private basicComboStep: 1 | 2 | 3 = 1;
  private basicComboUntil = 0;
  private lastCounterAt = -1000;
  private dodgeCooldownUntil = 0;
  private dodgeInvulnUntil = 0;
  private dodge: ActiveDodge | null = null;
  /** Blows on their way down. */
  private blows: {
    at: number;
    hit: SwordHit;
    foe: string | null;
    angle: number;
    from?: Spot;
    seen?: boolean;
  }[] = [];
  /** Until then the golden shell shelters the player. */
  private shelteredUntil = 0;
  private secretReadyAt = 0;
  /** Place in the chain of the light blow that may follow. */
  private chainNext = 0;
  private potionCooldownUntil = 0;
  private usedPotionRequestIds = new Set<string>();
  private hazardNextTick = new Map<string, number>();
  private enemyDots = new Map<string, EnemyDotState>();
  private decoys: PendingDecoy[] = [];
  private projectiles: CaveProjectile[] = [];
  private tempHazards: CaveHazard[] = [];
  private pendingVolatile: PendingVolatile[] = [];
  private enemyAi = new Map<string, EnemyAiRuntime>();
  private nextProjectileSeq = 1;
  private nextTempHazardSeq = 1;
  private combat = new CaveCombat((effect) => this.broadcast('cave:martial', effect));
  protected rng = () => Math.random();

  private hasBlessing(id: CaveBlessingId): boolean {
    return this.activeBlessings.includes(id);
  }

  private get maxHp(): number {
    const bonus = this.hasBlessing('quartz_armor')
      ? (getCaveBlessing('quartz_armor')?.stats.maxHpBonus ?? 30)
      : 0;
    return CAVE_BASE_MAX_HP + bonus;
  }

  protected override playerSpeedFor(d: ClientData, p: PlayerState) {
    if (this.combat.busy || this.dodge !== null || this.hp <= 0) return 0;
    let speed = super.playerSpeedFor(d, p);
    if (this.hasBlessing('swift_dodge')) {
      speed *= getCaveBlessing('swift_dodge')?.stats.moveSpeedMult ?? 1.15;
    }
    for (const h of [...this.layout.hazards, ...this.tempHazards]) {
      if (h.slowFactor) {
        const dx = p.x - h.x;
        const dy = p.y - h.y;
        const rx = h.radius;
        const ry = h.radius * 0.6;
        if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1) {
          speed *= h.slowFactor;
          break;
        }
      }
    }
    return Math.round(speed * 10) / 10;
  }

  protected world(): WorldSpec {
    return {
      width: this.layout.width,
      height: this.layout.height,
      blockers: this.layout.blockers,
      spawn: this.layout.spawn,
    };
  }

  protected presenceKey() {
    return `cave:${this.ownerId}`;
  }

  override onCreate(options: { ownerId?: string }) {
    if (!isSafeId(options?.ownerId)) throw new Error('Thiếu người khám phá.');
    this.ownerId = options.ownerId;
    this.setup();
    this.state.kind = 'cave';
    this.state.label = caveFloorTitle(0);
    this.onSecureMessage(
      'cave:sync',
      { bucket: 'ws.cave.sync', capacity: 3, refillPerSec: 2, maxBytes: 128 },
      (client) => {
        if (!this.state.players.get(client.sessionId)?.connected) return;
        this.snapshot(client);
      },
    );
    this.onSecureMessage(
      'cave:action',
      { bucket: 'ws.cave.action', capacity: 14, refillPerSec: 10, maxBytes: 512 },
      (client, msg: unknown) => {
        if (!msg || typeof msg !== 'object') return;
        const m = msg as Record<string, unknown>;
        const action = m.action;
        if (typeof action !== 'string') return;

        if (action === 'cast') {
          const skill = m.skill;
          const p = this.state.players.get(client.sessionId);
          const now = Date.now();
          if (
            typeof skill === 'string' &&
            p?.connected &&
            this.floor > 0 &&
            this.hp > 0 &&
            !this.dodge &&
            now >= this.nextAction
          ) {
            const cdMult = this.hasBlessing('mana_storm')
              ? (getCaveBlessing('mana_storm')?.stats.skillCooldownMult ?? 0.78)
              : 1;
            if (
              this.combat.start(skill, p, client.sessionId, now, {
                cooldownMult: cdMult,
                enemies: this.enemies,
                onStepStart: (t) => {
                  this.dodgeInvulnUntil = Math.max(this.dodgeInvulnUntil, t + 280);
                },
              })
            ) {
              this.nextAction = now + 450;
              this.snapshot();
            }
          }
          return;
        }

        if (action === 'refresh') {
          void this.refreshAccount(client);
          return;
        }

        if (action === 'exit_town') {
          void this.confirmExitTown(client);
          return;
        }

        if (action === 'dodge') {
          const dx = typeof m.dx === 'number' && Number.isFinite(m.dx) ? m.dx : undefined;
          const dy = typeof m.dy === 'number' && Number.isFinite(m.dy) ? m.dy : undefined;
          this.startDodge(client, dx, dy);
          return;
        }

        if (action === 'potion') {
          const reqId =
            typeof m.requestId === 'string' && REQUEST_ID_RE.test(m.requestId) ? m.requestId : undefined;
          void this.usePotion(client, reqId);
          return;
        }

        if (action === 'choose_blessing') {
          if (typeof m.blessing === 'string') {
            this.chooseBlessing(client, m.blessing as CaveBlessingId);
          }
          return;
        }

        if (action === 'select_floor') {
          if (typeof m.floor === 'number' && Number.isInteger(m.floor)) {
            this.selectFloor(client, m.floor);
          }
          return;
        }

        if (action === 'attack' && typeof m.act === 'string') {
          this.swing(client, m.act, m.dir);
          return;
        }

        if (action === 'attack' || action === 'interact' || action === 'retreat') {
          this.action(client, action);
          return;
        }

        if (action === 'buy' || action === 'sell' || action === 'buy_potion') {
          if (typeof m.requestId !== 'string' || !REQUEST_ID_RE.test(m.requestId)) return;
          const item = typeof m.item === 'string' && m.item.length <= 30 ? m.item : undefined;
          const quantity =
            typeof m.quantity === 'number' &&
            Number.isInteger(m.quantity) &&
            m.quantity >= 1 &&
            m.quantity <= 20
              ? m.quantity
              : undefined;
          if (m.quantity !== undefined && quantity === undefined) return;
          void this.trade(client, action, m.requestId, item, quantity);
        }
      },
    );
  }

  private applyCaveInit(init: CaveInitData) {
    this.account = init.account;
    this.combat.learned = init.learned;
    this.dailyDateKey = init.dailyDateKey;
    this.clearedFloors.clear();
    for (const f of init.clearedFloors) this.clearedFloors.add(f);
    this.openedChests.clear();
    for (const f of init.openedChests) this.openedChests.add(f);
    this.killedPerFloor.clear();
    for (const [fStr, ids] of Object.entries(init.killedPerFloor)) {
      if (ids.length) this.killedPerFloor.set(Number(fStr), new Set(ids));
    }
    this.minedPerFloor.clear();
    for (const [fStr, ids] of Object.entries(init.minedPerFloor)) {
      if (ids.length) this.minedPerFloor.set(Number(fStr), new Set(ids));
    }
  }

  protected static override async authorizeJoin(
    session: AuthenticatedSession,
    options: Record<string, unknown>,
    _context?: AuthContext,
  ): Promise<CaveSession> {
    const ownerId = options?.ownerId;
    if (!isSafeId(ownerId) || session.userId !== ownerId) {
      throw new Error('Hãy đi đến cuối đường bên phải thị trấn để vào hang.');
    }
    const redis = getDeps()?.redis;
    if (!(await consumeEntryTicket(redis, `cave:entry:${session.userId}`))) {
      throw new Error('Hãy đi đến cuối đường bên phải thị trấn để vào hang.');
    }
    const dateKey = getBienHoaDateKey();
    const floorNums = Array.from({ length: CAVE_MAX_FLOOR }, (_, i) => i + 1);
    const redisKeys = [
      `martial:skills:${session.userId}`,
      `cave:cleared:${session.userId}:${dateKey}`,
      `cave:chests:${session.userId}:${dateKey}`,
      ...floorNums.map((f) => `cave:killed:${session.userId}:${dateKey}:${f}`),
      ...floorNums.map((f) => `cave:mined:${session.userId}:${dateKey}:${f}`),
    ];

    const loadRedisSets = async (): Promise<string[][]> => {
      if (!redis || typeof redis.smembers !== 'function') return [];
      try {
        const pipeCapable = redis as typeof redis & {
          pipeline?: () => {
            smembers: (k: string) => unknown;
            exec: () => Promise<[Error | null, unknown][] | null>;
          };
        };
        if (typeof pipeCapable.pipeline === 'function') {
          const pipe = pipeCapable.pipeline();
          for (const key of redisKeys) pipe.smembers(key);
          const results = await pipe.exec();
          if (Array.isArray(results)) {
            return results.map(([err, val]) => (!err && Array.isArray(val) ? (val as string[]) : []));
          }
        }
        return await Promise.all(redisKeys.map((key) => redis.smembers(key).catch(() => [])));
      } catch {
        return [];
      }
    };

    const [account, redisSets] = await Promise.all([
      getDeps().api.cave({
        userId: session.userId,
        action: 'load',
        requestId: randomUUID(),
      }),
      loadRedisSets(),
    ]);

    const rawLearned = redisSets[0] ?? [];
    const learned = MARTIAL_SKILLS.filter((s) => s.id === 'slash' || rawLearned.includes(s.id)).map(
      (s) => s.id,
    );
    const clearedFloors: number[] = [];
    const openedChests: number[] = [];
    const killedPerFloor: Record<number, string[]> = {};
    const minedPerFloor: Record<number, string[]> = {};

    const rawCleared = redisSets[1];
    const rawChests = redisSets[2];
    if (Array.isArray(rawCleared)) {
      for (const f of rawCleared) {
        const n = Number(f);
        if (Number.isInteger(n) && n >= 1 && n <= CAVE_MAX_FLOOR) clearedFloors.push(n);
      }
    }
    if (Array.isArray(rawChests)) {
      for (const f of rawChests) {
        const n = Number(f);
        if (Number.isInteger(n) && n >= 1 && n <= CAVE_MAX_FLOOR) openedChests.push(n);
      }
    }
    for (let i = 0; i < floorNums.length; i++) {
      const f = floorNums[i]!;
      const rawKilled = redisSets[3 + i];
      const rawMined = redisSets[3 + floorNums.length + i];
      if (Array.isArray(rawKilled)) {
        const validKilled = rawKilled.filter((id) => typeof id === 'string' && ENEMY_ID_RE.test(id));
        if (validKilled.length) killedPerFloor[f] = validKilled;
      }
      if (Array.isArray(rawMined)) {
        const validMined = rawMined.filter((id) => typeof id === 'string' && ORE_ID_RE.test(id));
        if (validMined.length) minedPerFloor[f] = validMined;
      }
    }

    return {
      ...session,
      caveInit: {
        account,
        learned,
        dailyDateKey: dateKey,
        clearedFloors,
        openedChests,
        killedPerFloor,
        minedPerFloor,
      },
    };
  }

  override onJoin(client: Client, options: unknown, session: CaveSession) {
    if (session.caveInit) {
      this.applyCaveInit(session.caveInit);
    }
    super.onJoin(client, options, session);
  }

  override async onLeave(client: Client, consented: boolean) {
    if (
      this.flushPromise ||
      this.pendingLoot.length > 0 ||
      this.pendingProgressFloor > (this.account?.highestFloor ?? 0)
    ) {
      await this.flushLoot(true).catch(() => undefined);
    }
    return super.onLeave(client, consented);
  }

  override async onDispose() {
    if (
      this.flushPromise ||
      this.pendingLoot.length > 0 ||
      this.pendingProgressFloor > (this.account?.highestFloor ?? 0)
    ) {
      await this.flushLoot(true).catch(() => undefined);
    }
    return super.onDispose?.();
  }

  private getComboState(now: number): CaveComboState {
    if (this.comboCount > 0 && now > this.comboExpiresAt) {
      this.comboCount = 0;
      this.comboExpiresAt = 0;
    }
    const tier = caveComboTier(this.comboCount);
    return {
      count: this.comboCount,
      multiplier: tier.multiplier,
      label: tier.label,
      expiresAt: this.comboExpiresAt,
    };
  }

  private snapshot(client?: Client) {
    if (!this.account) return;
    const now = Date.now();
    const data: CaveSnapshot = {
      floor: this.floor,
      hp: this.hp,
      maxHp: this.maxHp,
      account: this.account,
      enemies: this.enemies,
      ores: this.ores,
      cleared: this.clearedToday || (this.floor > 0 && this.enemies.every((e) => e.hp <= 0)),
      clearedToday: this.clearedToday,
      dailyDateKey: this.dailyDateKey,
      clearedFloorsToday: Array.from(this.clearedFloors),
      biome: this.layout.biome,
      layout: this.layout,
      chest: this.chest,
      shrineChoices: this.shrineChoices,
      activeBlessings: [...this.activeBlessings],
      combo: this.getComboState(now),
      comboStep: now <= this.basicComboUntil ? this.basicComboStep : 1,
      dodgeCooldownUntil: this.dodgeCooldownUntil,
      dodgeInvulnUntil: this.dodgeInvulnUntil,
      potionCooldownUntil: this.potionCooldownUntil,
      hazards: [...this.layout.hazards, ...this.tempHazards],
      projectiles: this.projectiles.map((pr) => ({ ...pr })),
      difficultyTier: caveDifficultyTierForFloor(this.floor),
      boss: caveActiveBoss(this.floor, this.enemies),
      combat: {
        now,
        learned: this.combat.learned,
        energy: this.combat.energy,
        cooldowns: this.combat.cooldowns,
        casting: this.combat.casting,
        guardUntil: this.combat.guardUntil,
      },
    };
    if (client) client.send('cave:state', data);
    else this.broadcast('cave:state', data);
  }

  private effect(effect: CaveEffect) {
    this.broadcast('cave:effect', effect);
  }

  private notice(client: Client, text: string) {
    client.send('notice', { kind: 'info', text });
  }

  private healPlayer(amount: number): number {
    if (this.hp <= 0 || amount <= 0) return 0;
    const restored = Math.min(amount, Math.max(0, this.maxHp - this.hp));
    this.hp += restored;
    return restored;
  }

  private enterFloor(floor: number, client: Client) {
    if (
      this.pendingLoot.length === 0 &&
      !this.flushPromise &&
      !this.busy &&
      !this.tradeBusy &&
      !this.potionBusy &&
      !this.floorTransitionBusy
    ) {
      this.applyEnterFloor(floor, client);
      return;
    }

    // If a retry backoff is active (e.g., temporary API outage) or another non-flush operation is busy, block transition safely.
    if (
      this.floorTransitionBusy ||
      this.tradeBusy ||
      this.potionBusy ||
      (this.pendingLoot.length > 0 && Date.now() < this.nextLootRetry)
    ) {
      this.notice(client, 'Đang cất vật phẩm vào túi. Vui lòng đợi một chút.');
      return;
    }

    void this.enterFloorAfterFlush(floor, client);
  }

  private async enterFloorAfterFlush(floor: number, client: Client) {
    this.floorTransitionBusy = true;
    try {
      await this.flushLoot(false);
      if (this.pendingLoot.length > 0 || this.busy || this.tradeBusy || this.potionBusy) {
        this.notice(client, 'Đang cất vật phẩm vào túi. Vui lòng đợi một chút.');
        return;
      }
      const p = this.state.players.get(client.sessionId);
      if (!p?.connected) return;
      this.applyEnterFloor(floor, client);
    } finally {
      this.floorTransitionBusy = false;
    }
  }

  private applyEnterFloor(floor: number, client: Client) {
    const p = this.state.players.get(client.sessionId);
    if (!p) return;

    this.combat.cancel();
    this.dodge = null;
    this.dodgeInvulnUntil = 0;
    this.shelteredUntil = 0;
    this.blows = [];
    this.basicComboStep = 1;
    this.basicComboUntil = 0;
    this.lastCounterAt = -1000;
    this.hazardNextTick.clear();
    this.enemyDots.clear();
    this.decoys = [];
    this.projectiles = [];
    this.tempHazards = [];
    this.pendingVolatile = [];
    this.enemyAi.clear();

    this.floor = floor;
    this.layout = caveFloorLayout(floor);

    const dateKey = getBienHoaDateKey();
    if (this.dailyDateKey && this.dailyDateKey !== dateKey) {
      this.dailyDateKey = dateKey;
      this.clearedFloors.clear();
      this.openedChests.clear();
      this.killedPerFloor.clear();
      this.minedPerFloor.clear();
    } else {
      this.dailyDateKey = dateKey;
    }

    this.runId = randomUUID();

    if (floor === 0) {
      this.activeBlessings = [];
      this.shrineChoices = null;
      this.shrineClaimedFloors.clear();
      this.comboCount = 0;
      this.comboExpiresAt = 0;
      this.clearedToday = false;
      this.enemies = [];
      this.ores = [];
      this.chest = null;
      this.hp = this.maxHp;
      this.combat.energy = 100;
      this.state.label = caveFloorTitle(0);
    } else {
      const clearedToday = this.clearedFloors.has(floor);
      const killedIds = this.killedPerFloor.get(floor);
      const minedIds = this.minedPerFloor.get(floor);
      const contents = caveFloor(floor, clearedToday, killedIds, minedIds);
      this.clearedToday = clearedToday || contents.enemies.length === 0;
      const spawnGraceUntil = Date.now() + 1500;
      for (const enemy of contents.enemies) {
        enemy.nextAttack = spawnGraceUntil;
      }
      this.enemies = contents.enemies;
      this.ores = contents.ores;
      this.chest = caveFloorChest(floor, this.openedChests.has(floor), this.clearedToday);
      this.shrineChoices = null;
      this.state.label = `${caveFloorTitle(floor)}${this.clearedToday ? ' (Đã chinh phục)' : ''}`;
      if (this.clearedToday) {
        this.notice(
          client,
          `Tầng ${floor} đã chinh phục hôm nay! Quái sẽ hồi sinh sau 00:00 ngày mai. Cổng đã mở sẵn.`,
        );
      }
    }

    p.x = this.layout.spawn.x;
    p.y = this.layout.spawn.y;
    this.nextAction = Date.now() + 600;
    this.blows = [];
    this.effect({ kind: 'portal', x: p.x, y: p.y, color: this.layout.biome.palette.accentHex });
    this.snapshot();
  }

  private async refreshAccount(client: Client) {
    const p = this.state.players.get(client.sessionId);
    if (!p?.connected) return;
    if (this.flushPromise) {
      await this.flushPromise.catch(() => undefined);
    }
    if (this.busy || this.tradeBusy || this.potionBusy) return;
    try {
      this.account = await getDeps().api.cave({
        userId: this.ownerId,
        action: 'load',
        requestId: randomUUID(),
      });
      this.snapshot();
    } catch {
      // Ignore transient refresh failure; next snapshot/action will re-sync
    }
  }

  private async confirmExitTown(client: Client) {
    const p = this.state.players.get(client.sessionId);
    if (!p?.connected) return;
    if (
      this.flushPromise ||
      this.pendingLoot.length > 0 ||
      this.pendingProgressFloor > (this.account?.highestFloor ?? 0)
    ) {
      await this.flushLoot(true).catch(() => undefined);
    }
    if (this.pendingLoot.length > 0) {
      this.notice(client, 'Đang cất vật phẩm vào túi. Vui lòng thử lại sau 1 giây.');
      return;
    }
    client.send('cave:exit', {});
  }

  private selectFloor(client: Client, targetFloor: number) {
    const p = this.state.players.get(client.sessionId);
    if (!p?.connected || !this.account || this.floor !== 0 || this.hp <= 0) return;
    if (!canSelectCaveFloor(targetFloor, this.account.highestFloor)) {
      this.notice(client, 'Bạn chưa mở khóa tầng này. Hãy chinh phục tầng trước để mở mốc dịch chuyển.');
      return;
    }
    this.enterFloor(targetFloor, client);
  }

  private startDodge(client: Client, dx?: number, dy?: number) {
    const p = this.state.players.get(client.sessionId);
    const now = Date.now();
    if (!p?.connected || !this.account || this.hp <= 0 || this.dodge) return;
    if (now < this.dodgeCooldownUntil) return;
    // Allow reactive Shift dodge to cancel active martial skill windup / dash!
    if (this.combat.busy) {
      this.combat.cancelCast();
    }
    // Whoever leaps away does not finish the blow.
    this.blows = [];

    let angle: number;
    if (dx !== undefined && dy !== undefined && Math.hypot(dx, dy) > 0.01) {
      angle = Math.atan2(dy, dx);
      if (Math.abs(dx) >= Math.abs(dy)) p.dir = dx < 0 ? 1 : 2;
      else p.dir = dy < 0 ? 3 : 0;
    } else {
      const moveInput = this.data.get(client.sessionId)?.movement.input;
      if (moveInput && (moveInput.x !== 0 || moveInput.y !== 0)) {
        angle = Math.atan2(moveInput.y, moveInput.x);
      } else {
        angle = [Math.PI / 2, Math.PI, 0, -Math.PI / 2][p.dir] ?? 0;
      }
    }

    const from = { x: p.x, y: p.y };
    const to = caveDodgeDestination(from, angle, this.layout.blockers, CAVE_DODGE.distance);
    const cdMult = this.hasBlessing('swift_dodge')
      ? (getCaveBlessing('swift_dodge')?.stats.dodgeCooldownMult ?? 0.65)
      : 1;

    this.dodgeCooldownUntil = now + Math.round(CAVE_DODGE.cooldownMs * cdMult);
    this.dodgeInvulnUntil = now + CAVE_DODGE.invulnMs;
    this.dodge = { from, to, elapsed: 0, duration: CAVE_DODGE.durationMs };

    this.effect({
      kind: 'dodge',
      x: from.x,
      y: from.y,
      targetX: to.x,
      targetY: to.y,
      angle,
      color: this.layout.biome.palette.accentHex,
    });
    this.snapshot();
  }

  private async usePotion(client: Client, requestId?: string) {
    const p = this.state.players.get(client.sessionId);
    const now = Date.now();
    if (!p?.connected || !this.account || this.hp <= 0 || this.potionBusy) return;
    if (now < this.potionCooldownUntil) return;
    if (this.account.potions < 1) {
      this.notice(client, 'Bạn đã hết Bình Huyết Ngọc! Mua thêm tại Lò Rèn Tầng 0.');
      return;
    }
    if (this.hp >= this.maxHp) {
      this.notice(client, 'Máu đã đầy, chưa cần uống Bình Huyết Ngọc.');
      return;
    }

    const effectiveReqId = requestId ?? `pot-${randomUUID()}`;
    if (this.usedPotionRequestIds.has(effectiveReqId)) {
      reportRealtimeSecurityEvent(getDeps(), {
        category: 'anti_cheat',
        severity: 'high',
        action: 'reject_potion_replay',
        userId: this.ownerId,
        room: 'cave',
        bucket: 'ws.cave.action',
        detail: { requestId: effectiveReqId },
      });
      return;
    }

    const potionsBefore = this.account.potions;
    this.potionBusy = true;
    try {
      const updated = await getDeps().api.cave({
        userId: this.ownerId,
        action: 'use_potion',
        requestId: effectiveReqId,
      });
      this.account = updated;
      this.usedPotionRequestIds.add(effectiveReqId);
      if (this.usedPotionRequestIds.size > 200) {
        const oldest = this.usedPotionRequestIds.values().next().value;
        if (oldest !== undefined) this.usedPotionRequestIds.delete(oldest);
      }
      // Anti-replay: only heal if the authoritative backend actually decremented a potion.
      if (updated.potions >= potionsBefore) {
        reportRealtimeSecurityEvent(getDeps(), {
          category: 'anti_cheat',
          severity: 'high',
          action: 'reject_potion_replay_db',
          userId: this.ownerId,
          room: 'cave',
          bucket: 'ws.cave.action',
          detail: { requestId: effectiveReqId, potionsBefore, potionsAfter: updated.potions },
        });
        this.notice(client, 'Yêu cầu uống Bình Huyết Ngọc không hợp lệ hoặc đã được sử dụng.');
        this.snapshot();
        return;
      }
      if (this.hp > 0) {
        const healed = this.healPlayer(CAVE_POTION.healAmount);
        this.potionCooldownUntil = Date.now() + CAVE_POTION.cooldownMs;
        this.effect({
          kind: 'potion',
          x: p.x,
          y: p.y,
          amount: healed,
          label: `+${healed} HP`,
          color: 0x4ade80,
        });
      }
      this.snapshot();
    } catch (error) {
      this.notice(client, error instanceof Error ? error.message : 'Không thể dùng Bình Huyết Ngọc.');
    } finally {
      this.potionBusy = false;
    }
  }

  private chooseBlessing(client: Client, blessingId: CaveBlessingId) {
    const p = this.state.players.get(client.sessionId);
    if (!p?.connected || this.floor <= 0 || !this.shrineChoices) return;
    if (!this.shrineChoices.includes(blessingId) || this.activeBlessings.includes(blessingId)) return;
    const blessing = getCaveBlessing(blessingId);
    if (!blessing) return;

    this.activeBlessings.push(blessingId);
    this.shrineChoices = null;
    this.shrineClaimedFloors.add(this.floor);

    if (blessing.stats.maxHpBonus) {
      this.hp = Math.min(this.maxHp, this.hp + blessing.stats.maxHpBonus);
    }

    this.effect({
      kind: 'blessing',
      x: p.x,
      y: p.y,
      label: blessing.name,
      color: blessing.colorHex,
    });
    this.notice(client, `✨ Đã nhận Cổ Ngữ ${blessing.name}: ${blessing.description}`);
    this.snapshot();
  }

  /**
   * A blow with the sword in hand, just as the player sees it: it hurts when the edge comes down, not when the key does.
   * Its reach, its pace and its power are the room's own business.
   */
  private swing(client: Client, act: string, dir: unknown) {
    const p = this.state.players.get(client.sessionId);
    const now = Date.now();
    if (!p?.connected || !this.account || this.floor === 0 || this.hp <= 0) return;
    if (this.combat.busy || this.dodge || now < this.nextAction) return;
    const sword = getCaveWeapon(this.account.weapon).swordItemId;
    let hit = swordHit(sword, act);
    if (!hit) return;
    if (hit.kind === 'light') {
      // The last blow of a chain is the strongest, so it has to be earned: out of turn it counts as the first.
      const chain = swordStyle(sword)!.chain as readonly string[];
      const at = chain.indexOf(act);
      const inTurn = at === 0 || (at === this.chainNext && now <= this.basicComboUntil);
      this.chainNext = inTurn ? (at + 1) % chain.length : 1;
      if (!inTurn) hit = swordHit(sword, chain[0]!)!;
    } else this.chainNext = 0;
    if (hit.kind === 'secret') {
      if (now < this.secretReadyAt) return;
      // A little early is the network, not a cheat.
      this.secretReadyAt = now + SECRET_COOLDOWN_MS - 500;
      // Nobody is cut down in the middle of it.
      this.dodgeInvulnUntil = Math.max(this.dodgeInvulnUntil, now + Math.max(hit.pace, ...hit.lands) + 100);
    }
    if (hit.guards) this.shelteredUntil = now + hit.lands[0]! + hit.guards;
    this.nextAction = now + hit.pace * 0.8;
    const side = dir === 0 || dir === 1 || dir === 2 || dir === 3 ? dir : undefined;
    const foe = aimAt(p, this.enemies, hit.reach, side);
    if (side !== undefined) p.dir = side;
    this.basicComboStep = hit.step;
    this.basicComboUntil = now + 1150;
    for (const lands of hit.lands)
      this.blows.push({
        at: now + lands,
        hit,
        foe: foe?.id ?? null,
        angle: foe ? Math.atan2(foe.y - p.y, foe.x - p.x) : facingAngle(p.dir),
      });
  }

  /** How far a shot gets before rock stops it. */
  private clearWay(from: Spot, angle: number, reach: number): number {
    for (let d = 16; d < reach; d += 12)
      if (!isWalkable(from.x + Math.cos(angle) * d, from.y + Math.sin(angle) * d, this.layout.blockers))
        return d;
    return reach;
  }

  /** The blows whose edge comes down now. Returns whether there were any. */
  private landBlows(p: Spot, now: number): boolean {
    const due = this.blows.filter((b) => now >= b.at);
    if (!due.length || !this.account) return false;
    this.blows = this.blows.filter((b) => now < b.at);
    const weapon = getCaveWeapon(this.account.weapon);
    for (const { hit, foe, angle, from, seen } of due) {
      const origin = from ?? { x: p.x, y: p.y };
      const far = (e: Spot) => Math.hypot(e.x - origin.x, e.y - origin.y);
      // A shot already on its way only hurts the one it has reached.
      const flying = hit.flies !== undefined && from !== undefined;
      const aimed = this.enemies.find((e) => e.id === foe && e.hp > 0);
      const towards =
        hit.flies && !flying && aimed ? Math.atan2(aimed.y - origin.y, aimed.x - origin.x) : angle;
      const clear = hit.flies && !flying ? this.clearWay(origin, towards, hit.reach) : Infinity;
      const struck = this.enemies
        .filter(
          (e) =>
            e.hp > 0 &&
            far(e) <= clear + 20 &&
            // Rock that has come between since stops the shot.
            (!flying ||
              this.clearWay(origin, Math.atan2(e.y - origin.y, e.x - origin.x), far(e)) >= far(e) - 20) &&
            // Whoever was aimed at does not get away by a single step.
            (e.id === foe ? far(e) <= hit.reach + 24 : !flying && inTheWay(hit, origin, e, towards)),
        )
        .sort((a, b) => Number(b.id === foe) - Number(a.id === foe) || far(a) - far(b))
        .slice(0, hit.most);
      if (!seen)
        this.effect({
          kind: 'slash',
          x: origin.x,
          y: origin.y,
          angle: towards,
          color: weapon.color,
          comboStep: hit.step,
          weaponId: this.account.weapon,
          struck: hit.flies ? [] : struck.map((e) => e.id),
          ...(hit.flies
            ? {
                shot: {
                  speed: hit.flies,
                  // It goes through everybody it may hit, and stops in the last one.
                  far: struck.length === hit.most ? far(struck.at(-1)!) : Math.min(clear, hit.reach),
                  heavy: hit.kind === 'heavy',
                },
              }
            : {}),
        });
      if (hit.flies && !flying) {
        for (const e of struck)
          this.blows.push({
            at: now + (far(e) / hit.flies) * 1000,
            hit: { ...hit, most: 1 },
            foe: e.id,
            angle: towards,
            from: origin,
            seen: true,
          });
        continue;
      }
      for (const e of struck)
        this.damageEnemy(e, weapon.damage * hit.power, {
          isBasicAttack: hit.kind === 'light',
          weight: hit.power,
          far: far(e),
        });
    }
    return true;
  }

  private action(client: Client, action: 'attack' | 'interact' | 'retreat') {
    const p = this.state.players.get(client.sessionId);
    const now = Date.now();
    if (!p?.connected || !this.account || now < this.nextAction || this.hp <= 0) return;
    if ((this.combat.busy || this.dodge) && action !== 'retreat') return;
    this.nextAction = now + 450;

    if (action === 'retreat') {
      this.enterFloor(0, client);
      return;
    }

    if (this.floor === 0) {
      if (action !== 'interact') return;
      if (caveNear(p, CAVE_GATE, CAVE_INTERACT_RADIUS.gate)) this.enterFloor(1, client);
      else if (caveNear(p, CAVE_SHOP, CAVE_INTERACT_RADIUS.shop)) client.send('cave:shop', {});
      else if (caveNear(p, CAVE_MYSTIC, CAVE_INTERACT_RADIUS.mystic))
        client.send('cave:shop', { shop: 'mystic' });
      else if (caveNear(p, CAVE_EXIT, CAVE_INTERACT_RADIUS.exit)) {
        // Server-enforced confirmation: NEVER auto-warp out to town on accidental E press.
        client.send('cave:confirm_exit', { mode: 'exit_town' });
      }
      return;
    }

    if (action === 'interact') {
      // 1. Floor Treasure Chest
      if (this.chest && caveNear(p, this.chest, CAVE_INTERACT_RADIUS.chest)) {
        if (this.chest.opened) {
          this.notice(client, 'Rương Kho Báu tầng này đã được mở hôm nay.');
        } else if (!this.chest.unlocked) {
          this.notice(client, 'Hạ hết quái trên tầng để mở khóa Rương Kho Báu!');
        } else {
          this.chest.opened = true;
          this.openedChests.add(this.floor);
          const dateKey = this.dailyDateKey || getBienHoaDateKey();
          const redis = getDeps().redis;
          if (redis && typeof redis.sadd === 'function') {
            void redis.sadd(`cave:chests:${this.ownerId}:${dateKey}`, String(this.floor));
            if (typeof redis.expire === 'function') {
              void redis.expire(`cave:chests:${this.ownerId}:${dateKey}`, 86400 * 2);
            }
          }
          const qty = Math.min(
            20,
            this.hasBlessing('double_miner') ? this.chest.rewardQuantity * 2 : this.chest.rewardQuantity,
          );
          const bonusPotion = Boolean(this.chest.bonusPotion);
          this.loot(
            `chest-${this.floor}`,
            this.chest.rewardResource,
            qty,
            this.chest.x,
            this.chest.y,
            bonusPotion,
          );
          const res = CAVE_RESOURCES.find((r) => r.id === this.chest!.rewardResource)!;
          this.effect({
            kind: 'chest_open',
            x: this.chest.x,
            y: this.chest.y,
            amount: qty,
            label: bonusPotion ? `+${qty} ${res.name} & +1 Bình Máu!` : `+${qty} ${res.name}`,
            color: this.chest.tier === 'void' ? 0xc084fc : this.chest.tier === 'gold' ? 0xfbbf24 : 0x5eead4,
          });
          if (
            !this.shrineClaimedFloors.has(this.floor) &&
            !this.shrineChoices &&
            this.activeBlessings.length < CAVE_BLESSINGS.length
          ) {
            this.shrineChoices = rollCaveBlessingChoices(this.activeBlessings);
          }
        }
        this.snapshot();
        return;
      }

      // 2. Floor Blessing Shrine
      if (this.layout.shrinePos && caveNear(p, this.layout.shrinePos, CAVE_INTERACT_RADIUS.shrine)) {
        if (!this.clearedToday && this.enemies.some((e) => e.hp > 0)) {
          this.notice(client, 'Hạ hết quái trên tầng để kích hoạt Bệ Cổ Ngữ Chúc Phúc.');
        } else if (this.shrineClaimedFloors.has(this.floor)) {
          this.notice(client, 'Bạn đã nhận Cổ Ngữ Chúc Phúc của tầng này.');
        } else if (this.activeBlessings.length >= CAVE_BLESSINGS.length) {
          this.notice(client, 'Bạn đã thu thập toàn bộ 6 Cổ Ngữ Chúc Phúc trong chuyến đi này!');
        } else {
          this.shrineChoices = this.shrineChoices ?? rollCaveBlessingChoices(this.activeBlessings);
        }
        this.snapshot();
        return;
      }

      // 3. Ores
      const ore = this.ores.find((o) => o.hp > 0 && caveNear(p, o, CAVE_INTERACT_RADIUS.ore));
      if (ore) {
        ore.hp--;
        this.effect({ kind: 'mine', x: ore.x, y: ore.y });
        if (!ore.hp) {
          let mined = this.minedPerFloor.get(this.floor);
          if (!mined) {
            mined = new Set();
            this.minedPerFloor.set(this.floor, mined);
          }
          mined.add(ore.id);
          const dateKey = this.dailyDateKey || getBienHoaDateKey();
          const redis = getDeps().redis;
          if (redis && typeof redis.sadd === 'function') {
            void redis.sadd(`cave:mined:${this.ownerId}:${dateKey}:${this.floor}`, ore.id);
            if (typeof redis.expire === 'function') {
              void redis.expire(`cave:mined:${this.ownerId}:${dateKey}:${this.floor}`, 86400 * 2);
            }
          }
          const qty = caveOreLoot(this.floor, this.hasBlessing('double_miner'), ore.resource);
          this.loot(ore.id, ore.resource, qty, ore.x, ore.y);
        }
      } else if (caveNear(p, CAVE_STAIRS, CAVE_INTERACT_RADIUS.stairs)) {
        if (!this.clearedToday && this.enemies.some((e) => e.hp > 0)) {
          this.notice(client, 'Hạ hết quái để mở lối xuống tầng tiếp theo.');
        } else if (this.floor === CAVE_MAX_FLOOR) {
          // Require confirmation on Floor 18 so players don't lose an unlooted Void Chest or ores!
          client.send('cave:confirm_exit', { mode: 'retreat', reason: 'floor18' });
        } else {
          this.enterFloor(this.floor + 1, client);
        }
      } else if (caveNear(p, CAVE_EXIT, CAVE_INTERACT_RADIUS.exit)) {
        const floorCleared = this.clearedToday || this.enemies.every((e) => e.hp <= 0);
        if (!floorCleared) {
          // Ignore exit interaction during active combat so kiting near the left wall never pops up or retreats!
          this.notice(client, 'Hạ hết quái hoặc bấm nút Rút lui nếu muốn về Trạm.');
        } else {
          client.send('cave:confirm_exit', { mode: 'retreat' });
        }
      }
    } else {
      // Basic sword 3-Hit Combo (Hit 1: 1.0x 88px; Hit 2: 1.05x 92px; Hit 3 Finisher: 1.25x 104px cleave 2!)
      const weapon = getCaveWeapon(this.account.weapon);
      const step: 1 | 2 | 3 =
        now <= this.basicComboUntil ? (this.basicComboStep === 1 ? 2 : this.basicComboStep === 2 ? 3 : 1) : 1;
      this.basicComboStep = step;
      this.basicComboUntil = now + 1150;
      const swingRange = step === 3 ? 104 : step === 2 ? 92 : 88;
      const stepMult = step === 3 ? 1.25 : step === 2 ? 1.05 : 1.0;

      const inRange = this.enemies
        .filter((e) => e.hp > 0 && caveNear(p, e, swingRange))
        .sort((a, b) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(p.x - b.x, p.y - b.y));
      const primary = inRange[0];
      const angle = primary
        ? Math.atan2(primary.y - p.y, primary.x - p.x)
        : ([Math.PI / 2, Math.PI, 0, -Math.PI / 2][p.dir] ?? 0);

      let targets: CaveEnemy[] = [];
      if (primary) {
        if (step === 3) {
          targets = inRange
            .filter((e) => {
              const ea = Math.atan2(e.y - p.y, e.x - p.x);
              const diff = Math.atan2(Math.sin(ea - angle), Math.cos(ea - angle));
              return Math.abs(diff) <= 1.15;
            })
            .slice(0, 2);
        } else {
          targets = [primary];
        }
      }

      this.effect({
        kind: 'slash',
        x: p.x,
        y: p.y,
        angle,
        color: weapon.color,
        comboStep: step,
        weaponId: this.account.weapon,
        struck: targets.map((e) => e.id),
      });
      for (const target of targets) {
        this.damageEnemy(target, weapon.damage * stepMult, { isBasicAttack: true });
      }
    }
    this.snapshot();
  }

  private getEnemyAi(enemy: CaveEnemy, now: number): EnemyAiRuntime {
    let ai = this.enemyAi.get(enemy.id);
    if (!ai) {
      const idx = Number(enemy.id.split('-')[1] ?? 0) || 0;
      ai = {
        flankSign: idx % 2 === 0 ? 1 : -1,
        cycleOffsetMs: (idx * 370) % 1000,
        nextBlinkAt: now + (enemy.isBoss ? 5200 : enemy.affix === 'blink' ? 5200 : 5500),
        attackIndex: 0,
      };
      this.enemyAi.set(enemy.id, ai);
    }
    return ai;
  }

  private bossSkillLabel(enemy: CaveEnemy, attackKind: CaveAttackKind): string | undefined {
    if (!enemy.isBoss) return undefined;
    const v = enemy.bossVariant;
    if (v === 'amber') {
      if (attackKind === 'dash_strike') return 'Húc Cự Thạch';
      if (attackKind === 'radial_burst') return 'Sóng Chấn Động';
      if (attackKind === 'ring_nova') return 'Vòng Chấn Hổ Phách';
      if (attackKind === 'meteor') return 'Mưa Thiên Thạch';
      return 'Đập Nát Đá Cổ';
    }
    if (v === 'frost') {
      if (attackKind === 'orb_fan') return 'Bão Tinh Thể';
      if (attackKind === 'ring_nova') return 'Vòng Băng Giá';
      if (attackKind === 'cross_laser') return 'Chữ Thập Hàn Băng';
      if (attackKind === 'radial_burst') return 'Bùng Nổ Băng Giá';
      return 'Tia Hàn Băng';
    }
    if (v === 'magma') {
      if (attackKind === 'dash_strike') return 'Xung Kích Nham Thạch';
      if (attackKind === 'ring_nova') return 'Vòng Lửa Dung Nham';
      if (attackKind === 'cross_laser') return 'Chữ Thập Hỏa Ngục';
      if (attackKind === 'meteor') return 'Thiên Thạch Dung Nham';
      return 'Búa Dung Nham';
    }
    if (v === 'void') {
      if (attackKind === 'cross_laser') return 'Chữ Thập Hư Không';
      if (attackKind === 'ring_nova') return 'Vòng Hư Không';
      if (attackKind === 'orb_fan') return 'Bão Tinh Thể';
      if (attackKind === 'dash_strike') return 'Xé Rách Không Gian';
      if (attackKind === 'radial_burst') return 'Sóng Chấn Động';
      if (attackKind === 'meteor') return 'Hủy Diệt Tinh Tú';
      return 'Tia Hư Không';
    }
    return undefined;
  }

  private bossSequenceFor(enemy: CaveEnemy): readonly CaveAttackKind[] {
    const phase = enemy.phase ?? 1;
    if (this.floor === 18 || enemy.bossVariant === 'void') {
      if (phase >= 3) return ['dash_strike', 'cross_laser', 'orb_fan', 'ring_nova', 'meteor'];
      if (phase === 2) return ['cross_laser', 'ring_nova', 'orb_fan', 'meteor'];
      return ['laser', 'orb_fan', 'meteor', 'radial_burst'];
    }
    if (this.floor === 15 || enemy.bossVariant === 'magma') {
      if (phase >= 2) return ['ring_nova', 'cross_laser', 'meteor'];
      return ['dash_strike', 'meteor', 'cone_slam'];
    }
    if (this.floor === 10 || enemy.bossVariant === 'frost') {
      if (phase >= 2) return ['ring_nova', 'cross_laser', 'orb_fan'];
      return ['orb_fan', 'laser', 'radial_burst'];
    }
    // Floor 5 Amber Boss
    if (phase >= 2) return ['ring_nova', 'meteor', 'dash_strike'];
    return ['cone_slam', 'dash_strike', 'radial_burst'];
  }

  private advanceBossPhase(enemy: CaveEnemy): boolean {
    if (!enemy.isBoss || enemy.hp <= 0) return false;
    const maxPhases = enemy.maxPhases ?? (this.floor === 18 ? 3 : 2);
    const currentPhase = enemy.phase ?? 1;
    const now = Date.now();
    let changed = false;

    const resetWindupForPhaseShift = () => {
      // Never mutate attackKind mid-windup and fire an untelegraphed meteor/laser.
      enemy.windup = 0;
      enemy.windupDuration = undefined;
      enemy.aimAngle = undefined;
      enemy.targetX = undefined;
      enemy.targetY = undefined;
      enemy.skillLabel = undefined;
      enemy.recoverUntil = undefined;
      enemy.aiState = 'idle';
      enemy.nextAttack = Math.max(enemy.nextAttack, now + 900);
      const ai = this.getEnemyAi(enemy, now);
      ai.attackIndex = 0;
      ai.nextBlinkAt = Math.max(ai.nextBlinkAt, now + 2600);
      changed = true;
    };

    if (maxPhases >= 3) {
      if (currentPhase < 2 && enemy.hp <= enemy.maxHp * 0.65) {
        enemy.phase = 2;
        enemy.speed = Math.round((enemy.speed ?? 40) * 1.18);
        enemy.attackKind = this.bossSequenceFor(enemy)[0]!;
        resetWindupForPhaseShift();
        this.effect({
          kind: 'boss_phase',
          x: enemy.x,
          y: enemy.y,
          label: `${enemy.name ?? 'Chúa Tể Hư Không'} · GIAI ĐOẠN 2!`,
          color: this.layout.biome.palette.accentHex,
        });
        this.broadcast('notice', {
          kind: 'warning',
          text: `⚠️ ${enemy.name ?? 'Chúa Tể Hư Không'} chuyển sang Giai Đoạn 2 — Chiêu thức cường hóa!`,
        });
      }
      if ((enemy.phase ?? 1) < 3 && enemy.hp <= enemy.maxHp * 0.3) {
        enemy.phase = 3;
        enemy.enraged = true;
        enemy.speed = Math.round((enemy.speed ?? 47) * 1.22);
        enemy.damage = Math.round((enemy.damage ?? 42) * 1.15);
        enemy.attackKind = this.bossSequenceFor(enemy)[0]!;
        resetWindupForPhaseShift();
        this.effect({
          kind: 'boss_phase',
          x: enemy.x,
          y: enemy.y,
          label: `${enemy.name ?? 'Chúa Tể Hư Không'} · CUỒNG NỘ (P3)!`,
          color: 0xe879f9,
        });
        this.broadcast('notice', {
          kind: 'warning',
          text: '⚠️ Chúa Tể Hư Không đã tiến vào trạng thái CUỒNG NỘ (Giai đoạn 3)!',
        });
      }
    } else if (currentPhase < 2 && enemy.hp <= enemy.maxHp * 0.5) {
      enemy.phase = 2;
      enemy.enraged = true;
      enemy.speed = Math.round((enemy.speed ?? 36) * 1.28);
      enemy.damage = Math.round((enemy.damage ?? 30) * 1.15);
      enemy.attackKind = this.bossSequenceFor(enemy)[0]!;
      resetWindupForPhaseShift();
      this.effect({
        kind: 'boss_phase',
        x: enemy.x,
        y: enemy.y,
        label: `${enemy.name ?? 'Thủ Lĩnh'} · CUỒNG NỘ (P2)!`,
        color: this.layout.biome.palette.accentHex,
      });
      this.broadcast('notice', {
        kind: 'warning',
        text: `⚠️ ${enemy.name ?? 'Thủ Lĩnh'} đã tiến vào Giai Đoạn 2 Cuồng Nộ!`,
      });
    }
    return changed;
  }

  private nextEnemyAttackKind(enemy: CaveEnemy, now: number, distance = 120): CaveAttackKind {
    const ai = this.getEnemyAi(enemy, now);
    ai.attackIndex++;
    if (enemy.isBoss) {
      const seq = this.bossSequenceFor(enemy);
      return seq[ai.attackIndex % seq.length]!;
    }
    if (enemy.kind === 'colossus') {
      const seq: readonly CaveAttackKind[] = ['laser', 'orb_fan', 'ring_nova', 'meteor'];
      return seq[ai.attackIndex % seq.length]!;
    }
    if (enemy.kind === 'golem') {
      if (enemy.isElite && this.floor >= 9) {
        const seq: readonly CaveAttackKind[] = ['cone_slam', 'dash_strike', 'ring_nova'];
        return seq[ai.attackIndex % seq.length]!;
      }
      if (this.floor >= 5) {
        return ai.attackIndex % 2 === 1 ? 'dash_strike' : 'cone_slam';
      }
      return 'cone_slam';
    }
    if (enemy.kind === 'wraith') {
      return enemy.attackKind === 'laser' ? 'orb_fan' : 'laser';
    }
    if (enemy.kind === 'scorpion') {
      return distance < 95 ? 'cone_slam' : 'orb_fan';
    }
    if (enemy.kind === 'serpent') {
      if (this.floor >= 7) {
        return enemy.attackKind === 'poison_spray' ? 'melee' : 'poison_spray';
      }
      return 'melee';
    }
    if (enemy.kind === 'bat') {
      if (this.floor >= 2) {
        return enemy.attackKind === 'dash_strike' ? 'melee' : 'dash_strike';
      }
      return 'melee';
    }
    if (enemy.kind === 'hound') {
      if (this.floor >= 4) {
        return enemy.attackKind === 'dash_strike' ? 'melee' : 'dash_strike';
      }
      return 'melee';
    }
    if (enemy.kind === 'mimic') {
      return enemy.attackKind === 'radial_burst' ? 'melee' : 'radial_burst';
    }
    return enemy.attackKind ?? 'radial_burst';
  }

  private damageEnemy(
    target: CaveEnemy,
    rawDamage: number,
    opts?: {
      isDoT?: boolean;
      isSplash?: boolean;
      isBasicAttack?: boolean;
      weight?: number;
      far?: number;
      color?: number;
    },
  ) {
    if (target.hp <= 0) return;
    const now = Date.now();
    let finalDamage = Math.max(1, Math.round(rawDamage));
    let isCrit = false;

    if (!opts?.isDoT && !opts?.isSplash) {
      // Advance combo window
      if (now > this.comboExpiresAt) this.comboCount = 0;
      this.comboCount = Math.min(CAVE_COMBO.maxCount, this.comboCount + 1);
      this.comboExpiresAt = now + CAVE_COMBO.windowMs;

      const weapon = getCaveWeapon(this.account?.weapon ?? 'training');
      const tier = caveComboTier(this.comboCount);
      let dmg = rawDamage * tier.multiplier;

      if (weapon.passiveKind === 'armor_break' && (target.isElite || target.isBoss)) {
        dmg *= 1.15;
      }
      if (weapon.passiveKind === 'far_shot' && (opts?.far ?? 0) > 160) dmg *= 1.2;

      let critChance = weapon.critChance + tier.critBonus;
      if (this.hasBlessing('crit_fury')) {
        critChance += getCaveBlessing('crit_fury')?.stats.critChanceBonus ?? 0.2;
      }
      isCrit = this.rng() < Math.min(0.95, critChance);
      if (isCrit) {
        let critMult: number = CAVE_COMBO.critMultiplier;
        if (weapon.passiveKind === 'frost_slow') critMult += 0.2;
        if (this.hasBlessing('crit_fury')) {
          critMult += getCaveBlessing('crit_fury')?.stats.critMultBonus ?? 0.25;
        }
        dmg *= critMult;
      } else if (target.affix === 'shielded' && opts?.isBasicAttack) {
        // Shielded Elite reduces non-crit basic sword swings by 22% (skills & crits pierce full damage!)
        dmg *= 0.78;
      }

      finalDamage = Math.max(1, Math.round(dmg));
      target.hp = Math.max(0, target.hp - finalDamage);

      if (isCrit) {
        this.effect({
          kind: 'crit',
          x: target.x,
          y: target.y,
          amount: finalDamage,
          label: 'CHÍ MẠNG!',
          color: 0xfbbf24,
        });
      } else {
        this.effect({ kind: 'hit', x: target.x, y: target.y, amount: finalDamage });
      }

      // Blessing: Lifesteal
      if (this.hasBlessing('lifesteal') && this.hp > 0 && this.hp < this.maxHp) {
        const ratio = getCaveBlessing('lifesteal')?.stats.lifestealRatio ?? 0.14;
        this.healPlayer(Math.max(2, Math.round(finalDamage * ratio)));
      }

      // Weapon Passives
      if (weapon.passiveKind === 'mana_siphon') {
        this.combat.energy = Math.min(100, this.combat.energy + 6 * Math.min(1, opts?.weight ?? 1));
      } else if (weapon.passiveKind === 'bleed' && target.hp > 0) {
        target.statusBleedUntil = now + 3000;
        const prev = this.enemyDots.get(target.id);
        this.enemyDots.set(target.id, {
          bleedTickAt: now + 1000,
          bleedDmg: Math.max(2, Math.round((finalDamage * 0.2) / 3)),
          burnTickAt: prev?.burnTickAt ?? 0,
          burnDmg: prev?.burnDmg ?? 0,
        });
      } else if (weapon.passiveKind === 'burn') {
        if (target.hp > 0) {
          target.statusBurnUntil = now + 2500;
          const prev = this.enemyDots.get(target.id);
          this.enemyDots.set(target.id, {
            bleedTickAt: prev?.bleedTickAt ?? 0,
            bleedDmg: prev?.bleedDmg ?? 0,
            burnTickAt: now + 1000,
            burnDmg: Math.max(2, Math.round(finalDamage * 0.08)),
          });
        }
        const splashDmg = Math.max(2, Math.round(finalDamage * 0.25));
        for (const other of this.enemies) {
          if (
            other.id !== target.id &&
            other.hp > 0 &&
            Math.hypot(other.x - target.x, other.y - target.y) <= 104
          ) {
            other.statusBurnUntil = now + 2000;
            this.damageEnemy(other, splashDmg, { isSplash: true });
          }
        }
      } else if (weapon.passiveKind === 'frost_slow' && target.hp > 0) {
        target.statusSlowUntil = now + 2500;
      } else if (weapon.passiveKind === 'drain' && this.hp > 0 && this.hp < this.maxHp) {
        this.healPlayer(Math.max(1, Math.round(finalDamage * 0.05)));
      } else if (
        weapon.passiveKind === 'stagger' &&
        target.hp > 0 &&
        !target.isBoss &&
        (opts?.weight ?? 0) > 2
      ) {
        // Knocked out of whatever it was about to do.
        target.windup = 0;
        target.windupDuration = undefined;
        target.skillLabel = undefined;
        target.recoverUntil = now + 700;
      } else if (weapon.passiveKind === 'shock' || weapon.passiveKind === 'starburst') {
        const leaps = weapon.passiveKind === 'shock';
        const near = this.enemies
          .filter(
            (e) =>
              e.id !== target.id &&
              e.hp > 0 &&
              Math.hypot(e.x - target.x, e.y - target.y) <= (leaps ? 170 : 96),
          )
          .sort(
            (a, b) => Math.hypot(a.x - target.x, a.y - target.y) - Math.hypot(b.x - target.x, b.y - target.y),
          )
          .slice(0, leaps ? 2 : 6);
        if (near.length)
          this.effect({
            kind: leaps ? 'shock' : 'starburst',
            x: target.x,
            y: target.y,
            color: weapon.color,
            struck: near.map((e) => e.id),
          });
        for (const e of near)
          this.damageEnemy(e, Math.max(2, finalDamage * 0.3), { isSplash: true, color: weapon.color });
      }
    } else {
      target.hp = Math.max(0, target.hp - finalDamage);
      this.effect({
        kind: 'hit',
        x: target.x,
        y: target.y,
        amount: finalDamage,
        color: opts?.color ?? (opts?.isSplash ? 0xf97316 : undefined),
      });
    }

    if (target.hp > 0) {
      this.advanceBossPhase(target);
      return;
    }

    // Enemy defeated
    target.statusSlowUntil = undefined;
    target.statusBurnUntil = undefined;
    target.statusBleedUntil = undefined;
    target.skillLabel = undefined;
    target.recoverUntil = undefined;
    target.attackAnimUntil = undefined;
    target.aiState = 'idle';
    this.enemyDots.delete(target.id);

    // Volatile Elite leaves a 900ms telegraphed crimson death nova!
    if (target.affix === 'volatile') {
      this.pendingVolatile.push({
        x: target.x,
        y: target.y,
        detonateAt: now + 900,
        radius: 92,
        damage: 18,
      });
      this.effect({
        kind: 'volatile_burst',
        x: target.x,
        y: target.y,
        radius: 92,
        damage: 0,
        label: 'BỘC PHÁ!',
        color: 0xf43f5e,
      });
    }

    this.effect({ kind: 'defeat', x: target.x, y: target.y });
    let killed = this.killedPerFloor.get(this.floor);
    if (!killed) {
      killed = new Set();
      this.killedPerFloor.set(this.floor, killed);
    }
    killed.add(target.id);

    const dateKey = this.dailyDateKey || getBienHoaDateKey();
    const redis = getDeps().redis;
    if (redis && typeof redis.sadd === 'function') {
      void redis.sadd(`cave:killed:${this.ownerId}:${dateKey}:${this.floor}`, target.id);
      if (typeof redis.expire === 'function') {
        void redis.expire(`cave:killed:${this.ownerId}:${dateKey}:${this.floor}`, 86400 * 2);
      }
    }

    const drop = caveEnemyLoot(target, this.floor);
    this.loot(target.id, drop.resource, drop.quantity, target.x, target.y);

    // Check if all enemies on this floor are defeated
    if (this.floor > 0 && this.enemies.every((e) => e.hp <= 0) && !this.clearedToday) {
      this.clearedToday = true;
      this.clearedFloors.add(this.floor);
      if (this.chest && !this.chest.opened) {
        this.chest.unlocked = true;
      }
      if (
        !this.shrineClaimedFloors.has(this.floor) &&
        !this.shrineChoices &&
        this.activeBlessings.length < CAVE_BLESSINGS.length
      ) {
        this.shrineChoices = rollCaveBlessingChoices(this.activeBlessings);
      }
      if (this.floor > (this.account?.highestFloor ?? 0)) {
        this.pendingProgressFloor = Math.max(this.pendingProgressFloor, this.floor);
      }
      if (redis && typeof redis.sadd === 'function') {
        void redis.sadd(`cave:cleared:${this.ownerId}:${dateKey}`, String(this.floor));
        if (typeof redis.expire === 'function') {
          void redis.expire(`cave:cleared:${this.ownerId}:${dateKey}`, 86400 * 2);
        }
      }
      const client = this.clients[0];
      if (client) {
        if (this.floor === CAVE_MAX_FLOOR) {
          this.notice(
            client,
            '🎉 ĐÃ CHINH PHỤC TẦNG 18 HANG NGỌC! Tiêu diệt Chúa Tể Hư Không thành công! Hãy mở Rương Kho Báu!',
          );
        } else {
          this.notice(
            client,
            `Đã chinh phục Tầng ${this.floor}/${CAVE_MAX_FLOOR}! Rương Kho Báu, Cổ Ngữ Chúc Phúc & Cổng tầng tiếp đã mở.`,
          );
        }
      }
    }
  }

  private loot(
    id: string,
    item: CaveResource,
    quantity: number,
    x: number,
    y: number,
    bonusPotion?: boolean,
  ) {
    const dateKey = this.dailyDateKey || getBienHoaDateKey();
    // Deterministic daily idempotency key prevents re-looting the same enemy/ore/chest on room recreate.
    this.pendingLoot.push({
      requestId: `cave:${dateKey}:f${this.floor}:${id}`,
      item,
      quantity,
      x,
      y,
      bonusPotion,
    });
    void this.flushLoot();
  }

  private flushLoot(force = false): Promise<void> {
    if (force) this.nextLootRetry = 0;
    if (this.flushPromise) {
      if (!force) return this.flushPromise;
      return this.flushPromise.then(() => {
        if (this.pendingLoot.length > 0 || this.pendingProgressFloor > (this.account?.highestFloor ?? 0)) {
          return this.flushLoot(true);
        }
        return undefined;
      });
    }
    if (this.busy || this.potionBusy || Date.now() < this.nextLootRetry) {
      return Promise.resolve();
    }
    if (this.pendingLoot.length === 0 && this.pendingProgressFloor <= (this.account?.highestFloor ?? 0)) {
      return Promise.resolve();
    }
    const run = this.drainLootQueue();
    this.flushPromise = run;
    return run;
  }

  private async drainLootQueue(): Promise<void> {
    this.busy = true;
    try {
      while (
        Date.now() >= this.nextLootRetry &&
        (this.pendingLoot.length > 0 || this.pendingProgressFloor > (this.account?.highestFloor ?? 0))
      ) {
        if (this.pendingLoot.length > 0) {
          const loot = this.pendingLoot[0]!;
          try {
            this.account = await getDeps().api.cave({
              userId: this.ownerId,
              action: 'loot',
              requestId: loot.requestId,
              item: loot.item,
              quantity: loot.quantity,
              ...(loot.bonusPotion ? { bonusPotion: true } : {}),
            });
            this.pendingLoot.shift();
            const resource = CAVE_RESOURCES.find((r) => r.id === loot.item)!;
            this.effect({
              kind: 'loot',
              x: loot.x,
              y: loot.y,
              amount: loot.quantity,
              label: loot.bonusPotion ? `${resource.name} +1 Bình Máu` : resource.name,
              color: resource.color,
            });
            this.snapshot();
          } catch (err) {
            const status =
              err && typeof err === 'object' && 'status' in err
                ? Number((err as { status?: unknown }).status)
                : 0;
            if (status >= 400 && status < 500) {
              // Permanent client/validation error: drop malformed item so rescue/floor exit never soft-locks.
              this.pendingLoot.shift();
            } else {
              this.nextLootRetry = Date.now() + 2000;
              this.broadcast('notice', {
                kind: 'warning',
                text: 'Đang thử lưu lại chiến lợi phẩm. Hãy đợi trước khi rời hang.',
              });
              break;
            }
          }
          continue;
        }

        if (this.pendingProgressFloor > (this.account?.highestFloor ?? 0)) {
          const floorToSave = this.pendingProgressFloor;
          try {
            this.account = await getDeps().api.cave({
              userId: this.ownerId,
              action: 'progress',
              floor: floorToSave,
              requestId: `progress-${this.ownerId}-f${floorToSave}`,
            });
            if (this.pendingProgressFloor <= floorToSave) {
              this.pendingProgressFloor = 0;
            }
            this.snapshot();
          } catch {
            this.nextLootRetry = Date.now() + 2000;
            break;
          }
        }
      }
    } finally {
      this.busy = false;
      this.flushPromise = null;
    }
  }

  private async trade(
    client: Client,
    action: 'buy' | 'sell' | 'buy_potion',
    requestId: string,
    item?: string,
    quantity?: number,
  ) {
    const p = this.state.players.get(client.sessionId);
    if (!p?.connected) return;
    if (this.floor !== 0) {
      client.send('cave:trade', {
        ok: false,
        message: 'Chỉ có thể giao dịch tại Trạm Cửa Hang (Tầng 0).',
      });
      return;
    }
    if (this.tradeBusy || this.potionBusy || (this.busy && !this.flushPromise)) {
      client.send('cave:trade', {
        ok: false,
        message: 'Đang đồng bộ túi đồ, vui lòng bấm lại sau 1 giây.',
      });
      return;
    }
    this.tradeBusy = true;
    try {
      if (
        this.flushPromise ||
        this.pendingLoot.length > 0 ||
        this.pendingProgressFloor > (this.account?.highestFloor ?? 0)
      ) {
        await this.flushLoot(true);
        if (this.pendingLoot.length > 0 || this.busy || this.potionBusy) {
          client.send('cave:trade', {
            ok: false,
            message: 'Đang lưu chiến lợi phẩm, vui lòng thử lại sau 1 giây.',
          });
          return;
        }
      }

      this.busy = true;
      try {
        this.account = await getDeps().api.cave({
          userId: this.ownerId,
          action,
          requestId,
          item,
          quantity,
        });
        this.snapshot();
        const label =
          action === 'buy'
            ? 'Đã trang bị vũ khí!'
            : action === 'buy_potion'
              ? `+${quantity ?? 1} Bình Huyết Ngọc!`
              : 'Đã bán khoáng sản và nhận Xu!';
        this.effect({
          kind: 'loot',
          x: p.x,
          y: p.y,
          label,
          color: action === 'buy_potion' ? 0x4ade80 : 0xffd785,
        });
        client.send('cave:trade', { ok: true, message: label });
      } catch (error) {
        // Reload authoritative account state from Postgres so phantom unsellable ores never get stuck in HUD!
        try {
          this.account = await getDeps().api.cave({
            userId: this.ownerId,
            action: 'load',
            requestId: randomUUID(),
          });
          this.snapshot();
        } catch {
          // Ignore reload error if API is unavailable
        }
        client.send('cave:trade', {
          ok: false,
          message: error instanceof Error ? error.message : 'Giao dịch thất bại.',
        });
      } finally {
        this.busy = false;
      }
    } finally {
      this.tradeBusy = false;
    }
  }

  private moveEnemy(enemy: CaveEnemy, targetX: number, targetY: number, step: number): boolean {
    const blockers = this.layout.blockers;
    let dx = targetX - enemy.x;
    let dy = targetY - enemy.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-3 || step <= 0) return false;

    // Subtle separation keeps enemy packs readable instead of collapsing onto 1 pixel.
    let sepX = 0;
    let sepY = 0;
    for (const other of this.enemies) {
      if (other === enemy || other.hp <= 0) continue;
      const ox = enemy.x - other.x;
      const oy = enemy.y - other.y;
      const d = Math.hypot(ox, oy);
      if (d > 0.01 && d < 30) {
        const push = (30 - d) / 30;
        sepX += (ox / d) * push * 26;
        sepY += (oy / d) * push * 26;
      }
    }
    dx += sepX;
    dy += sepY;

    const tryMove = (nx: number, ny: number): boolean => {
      if (nx < 74 || nx > CAVE_WIDTH - 74 || ny < 102 || ny > CAVE_HEIGHT - 76) return false;
      if (!isWalkable(nx, ny, blockers)) return false;
      enemy.x = Math.round(nx * 10) / 10;
      enemy.y = Math.round(ny * 10) / 10;
      return true;
    };

    const baseAngle = Math.atan2(dy, dx);
    const ux = Math.cos(baseAngle);
    const uy = Math.sin(baseAngle);

    if (tryMove(enemy.x + ux * step, enemy.y + uy * step)) return true;

    if (Math.abs(ux) >= Math.abs(uy)) {
      if (tryMove(enemy.x + Math.sign(ux) * step, enemy.y)) return true;
      if (Math.abs(uy) > 0.05 && tryMove(enemy.x, enemy.y + Math.sign(uy) * step)) return true;
    } else {
      if (tryMove(enemy.x, enemy.y + Math.sign(uy) * step)) return true;
      if (Math.abs(ux) > 0.05 && tryMove(enemy.x + Math.sign(ux) * step, enemy.y)) return true;
    }

    const flip = enemy.id.charCodeAt(enemy.id.length - 1) % 2 === 0 ? 1 : -1;
    const offsets = [
      Math.PI / 4,
      -Math.PI / 4,
      (Math.PI * 5) / 12,
      -(Math.PI * 5) / 12,
      (Math.PI * 7) / 12,
      -(Math.PI * 7) / 12,
    ];
    for (const off of offsets) {
      const a = baseAngle + off * flip;
      if (tryMove(enemy.x + Math.cos(a) * step, enemy.y + Math.sin(a) * step)) return true;
    }
    return false;
  }

  private applyPlayerDamage(
    p: PlayerState,
    rawDamage: number,
    now: number,
    effectKind: 'hurt' | 'hazard_tick',
    label?: string,
    color?: number,
  ) {
    if (now < this.dodgeInvulnUntil || this.hp <= 0) return;
    const guarding = this.combat.isGuarding(now);
    const guardMult = guarding ? 0.25 : 1;
    const armorMult = this.hasBlessing('quartz_armor')
      ? 1 - (getCaveBlessing('quartz_armor')?.stats.damageReduction ?? 0.2)
      : 1;
    // A shield on the arm, and the golden shell while it stands.
    const shieldMult =
      (1 - caveGuardShare(this.account?.weapon ?? 'training')) * (now < this.shelteredUntil ? 0.5 : 1);
    const damage = Math.max(1, Math.ceil(rawDamage * guardMult * armorMult * shieldMult));
    this.hp = Math.max(0, this.hp - damage);
    this.effect({
      kind: effectKind,
      x: p.x,
      y: p.y,
      amount: effectKind === 'hazard_tick' ? -damage : damage,
      ...(label ? { label } : {}),
      ...(color !== undefined ? { color } : {}),
    });

    // Kim chung tráo — PHẢN CHẤN (Perfect Counter) when guarding reduces an incoming enemy strike!
    if (effectKind === 'hurt' && guarding && this.hp > 0 && now >= this.lastCounterAt + 600) {
      this.lastCounterAt = now;
      const weapon = getCaveWeapon(this.account?.weapon ?? 'training');
      const counterDmg = Math.round(weapon.damage * 1.1);
      this.combat.energy = Math.min(100, this.combat.energy + 15);
      this.effect({
        kind: 'counter',
        x: p.x,
        y: p.y,
        radius: 110,
        damage: counterDmg,
        amount: counterDmg,
        label: 'PHẢN CHẤN!',
        color: 0xf9d477,
      });
      for (const enemy of this.enemies) {
        if (enemy.hp > 0 && Math.hypot(enemy.x - p.x, enemy.y - p.y) <= 110) {
          this.damageEnemy(enemy, counterDmg);
        }
      }
    }
  }

  private spawnTempHazard(
    kind: 'poison_spore' | 'lava_pool',
    rawX: number,
    rawY: number,
    now: number,
    label: string,
    damagePerTick: number,
  ) {
    const x = Math.max(104, Math.min(CAVE_WIDTH - 104, Math.round(rawX)));
    const y = Math.max(132, Math.min(CAVE_HEIGHT - 104, Math.round(rawY)));
    if (!isWalkable(x, y, this.layout.blockers)) return;
    if (Math.hypot(x - this.layout.spawn.x, y - this.layout.spawn.y) < 70) return;
    if (Math.hypot(x - CAVE_STAIRS.x, y - CAVE_STAIRS.y) < 70) return;
    while (this.tempHazards.length >= 4) {
      const removed = this.tempHazards.shift();
      if (removed) this.hazardNextTick.delete(removed.id);
    }
    this.tempHazards.push({
      id: `temp-h-${this.nextTempHazardSeq++}`,
      kind,
      x,
      y,
      radius: 44,
      damagePerTick,
      healPerTick: 0,
      tickMs: 1000,
      label,
      expiresAt: now + 3500,
    });
  }

  private sweepEnemyDash(
    from: { x: number; y: number },
    angle: number,
    length: number,
  ): { x: number; y: number } {
    let end = { x: from.x, y: from.y };
    for (let d = 4; d <= length; d += 4) {
      const x = from.x + Math.cos(angle) * d;
      const y = from.y + Math.sin(angle) * d;
      if (
        x < 74 ||
        x > CAVE_WIDTH - 74 ||
        y < 102 ||
        y > CAVE_HEIGHT - 76 ||
        !isWalkable(x, y, this.layout.blockers)
      ) {
        break;
      }
      end = { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
    }
    return end;
  }

  private spawnOrbFanProjectiles(enemy: CaveEnemy, lockedAngle: number, baseDamage: number, now: number) {
    const phase = enemy.phase ?? 1;
    let count = 3;
    let projKind: CaveProjectile['kind'] = 'venom';
    let color = 0x84cc16;
    let speed = 250;
    let spread = 0.45;

    if (enemy.isBoss && enemy.bossVariant === 'void') {
      count = phase >= 3 ? 5 : phase >= 2 ? 4 : 3;
      projKind = 'void';
      color = 0xe879f9;
      speed = 285;
      spread = 0.65;
    } else if (enemy.isBoss && enemy.bossVariant === 'frost') {
      count = phase >= 2 ? 4 : 3;
      projKind = 'frost';
      color = 0x38bdf8;
      speed = 265;
      spread = 0.58;
    } else if (enemy.isBoss && enemy.bossVariant === 'magma') {
      count = phase >= 2 ? 4 : 3;
      projKind = 'magma';
      color = 0xf97316;
      speed = 260;
      spread = 0.55;
    } else if (enemy.kind === 'scorpion') {
      count = this.floor >= 7 ? 3 : 2;
      projKind = 'venom';
      color = 0x84cc16;
      speed = 240;
      spread = 0.42;
    } else if (enemy.kind === 'wraith') {
      count = 3;
      projKind = 'shadow';
      color = 0xa855f7;
      speed = 260;
      spread = 0.45;
    } else if (enemy.kind === 'colossus') {
      count = 3;
      projKind = 'void';
      color = 0xc084fc;
      speed = 268;
      spread = 0.5;
    }

    const projDamage = Math.max(4, Math.round(baseDamage * 0.85));
    for (let i = 0; i < count; i++) {
      const a = count === 1 ? lockedAngle : lockedAngle - spread + (2 * spread * i) / (count - 1);
      const sx = Math.round((enemy.x + Math.cos(a) * 18) * 10) / 10;
      const sy = Math.round((enemy.y + Math.sin(a) * 18) * 10) / 10;
      if (this.projectiles.length >= 24) this.projectiles.shift();
      this.projectiles.push({
        id: `proj-${this.nextProjectileSeq++}`,
        x: sx,
        y: sy,
        vx: Math.round(Math.cos(a) * speed * 10) / 10,
        vy: Math.round(Math.sin(a) * speed * 10) / 10,
        radius: 10,
        damage: projDamage,
        color,
        kind: projKind,
        expiresAt: now + 2400,
      });
    }

    this.effect({
      kind: 'orb_fan',
      x: enemy.x,
      y: enemy.y,
      angle: lockedAngle,
      count,
      color,
      projKind,
    });
  }

  private tryEnemyBlink(enemy: CaveEnemy, p: PlayerState, now: number): boolean {
    const canBlink = enemy.isBoss
      ? (this.floor === 18 || enemy.bossVariant === 'void') && (enemy.phase ?? 1) >= 2
      : enemy.kind === 'wraith' || enemy.affix === 'blink';
    if (!canBlink) return false;

    const ai = this.getEnemyAi(enemy, now);
    if (now < ai.nextBlinkAt) return false;

    const blinkCd = enemy.isBoss
      ? (enemy.phase ?? 1) >= 3
        ? 4800
        : 6200
      : enemy.affix === 'blink'
        ? 5200
        : 5500;
    ai.nextBlinkAt = now + blinkCd;

    const baseAngle = Math.atan2(enemy.y - p.y, enemy.x - p.x) + Math.PI + ai.flankSign * 0.75;
    const candidateAngles = [
      baseAngle,
      baseAngle + 0.65,
      baseAngle - 0.65,
      baseAngle + 1.3,
      baseAngle - 1.3,
      baseAngle + Math.PI / 2,
      baseAngle - Math.PI / 2,
    ];
    const allHazards = [...this.layout.hazards, ...this.tempHazards];
    for (const dist of [195, 172, 215]) {
      for (const a of candidateAngles) {
        const nx = Math.round((p.x + Math.cos(a) * dist) * 10) / 10;
        const ny = Math.round((p.y + Math.sin(a) * dist) * 10) / 10;
        if (nx < 90 || nx > CAVE_WIDTH - 90 || ny < 120 || ny > CAVE_HEIGHT - 96) continue;
        if (!isWalkable(nx, ny, this.layout.blockers)) continue;
        const inHazard = allHazards.some(
          (h) => h.damagePerTick > 0 && Math.hypot(nx - h.x, ny - h.y) < h.radius + 16,
        );
        if (inHazard) continue;

        const fromX = enemy.x;
        const fromY = enemy.y;
        enemy.x = nx;
        enemy.y = ny;
        enemy.aiState = 'blink';
        enemy.attackAnimUntil = now + 260;
        enemy.nextAttack = Math.max(enemy.nextAttack, now + 450);
        ai.flankSign = ai.flankSign === 1 ? -1 : 1;
        this.effect({
          kind: 'enemy_blink',
          fromX,
          fromY,
          x: nx,
          y: ny,
          color: enemy.isBoss ? 0xe879f9 : 0xa855f7,
        });
        return true;
      }
    }
    return false;
  }

  private enemyWindupMs(enemy: CaveEnemy, attackKind: CaveAttackKind): number {
    if (enemy.isBoss) {
      const phase = enemy.phase ?? 1;
      if (this.floor === 18 || enemy.bossVariant === 'void') {
        return phase >= 3 ? 820 : phase >= 2 ? 920 : 1050;
      }
      if (this.floor >= 10) {
        return phase >= 2 ? 920 : 1050;
      }
      return phase >= 2 ? 980 : 1100;
    }

    // Tier 1 (Floors 1..3): forgiving onboarding pacing (slime = 850ms invariant!)
    if (this.floor <= 3) {
      if (enemy.kind === 'slime') return 850;
      if (enemy.isElite || enemy.kind === 'mimic') return 960;
      return 840;
    }

    // Tier 2..3 (Floors 4..9)
    if (this.floor <= 9) {
      if (enemy.kind === 'golem') return 1000;
      if (enemy.kind === 'wraith' || enemy.isElite) return 960;
      if (enemy.kind === 'scorpion') return 880;
      return 820;
    }

    // Tier 4..5 (Floors 10..15)
    if (this.floor <= 15) {
      if (enemy.kind === 'golem') return 950;
      if (enemy.kind === 'wraith' || enemy.isElite) return 880;
      if (attackKind === 'ring_nova' || attackKind === 'cross_laser') return 920;
      return 760;
    }

    // Tier 6 (Floors 16..18)
    if (enemy.kind === 'golem' || enemy.kind === 'colossus') return 900;
    if (enemy.kind === 'wraith' || enemy.isElite) return 840;
    return 740;
  }

  private enemyCooldownMs(enemy: CaveEnemy): number {
    let cd: number;
    if (enemy.isBoss) {
      const phase = enemy.phase ?? 1;
      if (this.floor === 18 || enemy.bossVariant === 'void') {
        cd = phase >= 3 ? 1080 : phase >= 2 ? 1250 : 1450;
      } else if (this.floor >= 15) {
        cd = phase >= 2 ? 1280 : 1480;
      } else if (this.floor >= 10) {
        cd = phase >= 2 ? 1300 : 1500;
      } else {
        cd = phase >= 2 ? 1350 : 1550;
      }
    } else if (this.floor <= 3) {
      // Tier 1 (Floors 1..3): slime = 1650ms invariant!
      cd = enemy.kind === 'slime' ? 1650 : enemy.isElite ? 1750 : 1550;
    } else if (this.floor <= 9) {
      cd =
        enemy.kind === 'golem'
          ? 1800
          : enemy.kind === 'wraith' || enemy.isElite
            ? 1750
            : enemy.kind === 'scorpion'
              ? 1600
              : 1450;
    } else if (this.floor <= 15) {
      cd = enemy.kind === 'golem' ? 1680 : enemy.kind === 'wraith' || enemy.isElite ? 1620 : 1350;
    } else {
      cd =
        enemy.kind === 'golem' || enemy.kind === 'colossus'
          ? 1580
          : enemy.kind === 'wraith' || enemy.isElite
            ? 1520
            : 1280;
    }

    if (enemy.affix === 'swift') {
      cd = Math.round(cd * 0.88);
    }
    return cd;
  }

  private steerEnemy(
    enemy: CaveEnemy,
    p: PlayerState,
    distance: number,
    stopDist: number,
    aggroRange: number,
    now: number,
    clampedDt: number,
  ): boolean {
    if (distance >= aggroRange) return false;
    const ai = this.getEnemyAi(enemy, now);
    let speed = enemy.speed ?? (enemy.kind === 'bat' ? 72 : enemy.kind === 'golem' ? 34 : 48);
    if (enemy.affix === 'swift') speed *= 1.2;
    if (enemy.statusSlowUntil && now < enemy.statusSlowUntil) speed *= 0.65;

    const toPlayerAngle = Math.atan2(p.y - enemy.y, p.x - enemy.x);

    // 1. Slime: rhythmic hop-pause-hop (0.55s hop at 1.2x speed, 0.45s rest)
    if (enemy.kind === 'slime') {
      if (distance <= stopDist) return false;
      const cycle = (now + ai.cycleOffsetMs) % 1000;
      if (cycle >= 550) return false;
      const step = Math.min(distance - stopDist, (speed * 1.2 * clampedDt) / 1000);
      return this.moveEnemy(enemy, p.x, p.y, step);
    }

    // 2. Wraith: kites backward if player closes < 115px; otherwise approaches to mid-range
    if (enemy.kind === 'wraith' && !enemy.isBoss) {
      if (distance < 115) {
        const kiteAngle = toPlayerAngle + Math.PI + ai.flankSign * 0.35;
        const step = (speed * 0.9 * clampedDt) / 1000;
        return this.moveEnemy(
          enemy,
          enemy.x + Math.cos(kiteAngle) * 80,
          enemy.y + Math.sin(kiteAngle) * 80,
          step,
        );
      }
      if (distance <= 165) return false;
      const step = Math.min(distance - 165, (speed * clampedDt) / 1000);
      return this.moveEnemy(enemy, p.x, p.y, step);
    }

    // 3. Scorpion: lateral crab-strafe holding 145..215px optimal venom-fan band
    if (enemy.kind === 'scorpion') {
      const step = (speed * clampedDt) / 1000;
      if (distance < 135) {
        const backStrafe = toPlayerAngle + Math.PI * 0.72 * ai.flankSign;
        return this.moveEnemy(
          enemy,
          enemy.x + Math.cos(backStrafe) * 80,
          enemy.y + Math.sin(backStrafe) * 80,
          step * 0.85,
        );
      }
      if (distance <= 215) {
        const strafeAngle = toPlayerAngle + (Math.PI / 2) * ai.flankSign;
        return this.moveEnemy(
          enemy,
          enemy.x + Math.cos(strafeAngle) * 80,
          enemy.y + Math.sin(strafeAngle) * 80,
          step * 0.78,
        );
      }
      return this.moveEnemy(enemy, p.x, p.y, Math.min(distance - 180, step));
    }

    if (distance <= stopDist) return false;

    // 4. Bat: sinusoidal swoop-weave perpendicular oscillation (±35px)
    if (enemy.kind === 'bat') {
      const perpAngle = toPlayerAngle + Math.PI / 2;
      const weave = Math.sin((now + ai.cycleOffsetMs) * 0.0055) * 35;
      const tx = p.x + Math.cos(perpAngle) * weave;
      const ty = p.y + Math.sin(perpAngle) * weave;
      const step = Math.min(distance - stopDist, (speed * clampedDt) / 1000);
      return this.moveEnemy(enemy, tx, ty, step);
    }

    // 5. Hound: flanking encirclement (±42° around player in 90..260px band)
    if (enemy.kind === 'hound') {
      const step = Math.min(distance - stopDist, (speed * clampedDt) / 1000);
      if (distance >= 90 && distance <= 260) {
        const flankAngle = toPlayerAngle + ai.flankSign * 0.73;
        return this.moveEnemy(
          enemy,
          enemy.x + Math.cos(flankAngle) * 80,
          enemy.y + Math.sin(flankAngle) * 80,
          step,
        );
      }
      return this.moveEnemy(enemy, p.x, p.y, step);
    }

    // 6. Serpent: S-curve slither weaving toward flanks
    if (enemy.kind === 'serpent') {
      const slitherAngle = toPlayerAngle + Math.sin((now + ai.cycleOffsetMs) * 0.0045) * 0.58;
      const step = Math.min(distance - stopDist, (speed * clampedDt) / 1000);
      return this.moveEnemy(
        enemy,
        enemy.x + Math.cos(slitherAngle) * 80,
        enemy.y + Math.sin(slitherAngle) * 80,
        step,
      );
    }

    // 7. Mimic: aggressive surge sprint when distance < 240px
    if (enemy.kind === 'mimic') {
      const surgeMult = distance < 240 ? 1.35 : 1;
      const step = Math.min(distance - stopDist, (speed * surgeMult * clampedDt) / 1000);
      return this.moveEnemy(enemy, p.x, p.y, step);
    }

    // 8. Golem / Colossus / Bosses: heavy relentless march
    const step = Math.min(distance - stopDist, (speed * clampedDt) / 1000);
    return this.moveEnemy(enemy, p.x, p.y, step);
  }

  private updateProjectiles(p: PlayerState, now: number, clampedDt: number): boolean {
    if (this.projectiles.length === 0) return false;
    const dtSec = clampedDt / 1000;
    let changed = false;
    const surviving: CaveProjectile[] = [];

    for (const proj of this.projectiles) {
      if (now >= proj.expiresAt) {
        changed = true;
        continue;
      }
      const totalMove = Math.hypot(proj.vx * dtSec, proj.vy * dtSec);
      const substeps = Math.max(1, Math.ceil(totalMove / 8));
      let destroyed = false;

      for (let s = 0; s < substeps; s++) {
        proj.x = Math.round((proj.x + (proj.vx * dtSec) / substeps) * 10) / 10;
        proj.y = Math.round((proj.y + (proj.vy * dtSec) / substeps) * 10) / 10;
        if (
          proj.x < 68 ||
          proj.x > CAVE_WIDTH - 68 ||
          proj.y < 98 ||
          proj.y > CAVE_HEIGHT - 74 ||
          !isWalkable(proj.x, proj.y, this.layout.blockers)
        ) {
          destroyed = true;
          changed = true;
          break;
        }
        if (
          this.hp > 0 &&
          now >= this.dodgeInvulnUntil &&
          Math.hypot(p.x - proj.x, p.y - proj.y) <= proj.radius + 14
        ) {
          destroyed = true;
          changed = true;
          this.applyPlayerDamage(p, proj.damage, now, 'hurt');
          break;
        }
      }
      if (!destroyed) surviving.push(proj);
    }

    this.projectiles = surviving;
    return changed;
  }

  private updateDecoys(now: number): boolean {
    if (this.decoys.length === 0) return false;
    let exploded = false;
    const remaining: PendingDecoy[] = [];
    for (const decoy of this.decoys) {
      if (now < decoy.detonateAt) {
        remaining.push(decoy);
        continue;
      }
      exploded = true;
      this.effect({
        kind: 'decoy_burst',
        x: decoy.x,
        y: decoy.y,
        radius: decoy.radius,
        damage: decoy.damage,
        amount: decoy.damage,
        label: 'ẢNH PHÂN THÂN!',
        color: 0x9fe9eb,
      });
      for (const enemy of this.enemies) {
        if (enemy.hp > 0 && Math.hypot(enemy.x - decoy.x, enemy.y - decoy.y) <= decoy.radius) {
          this.damageEnemy(enemy, decoy.damage);
        }
      }
    }
    this.decoys = remaining;
    return exploded;
  }

  private updateVolatileBursts(p: PlayerState, now: number): boolean {
    if (this.pendingVolatile.length === 0) return false;
    let popped = false;
    const remaining: PendingVolatile[] = [];
    for (const v of this.pendingVolatile) {
      if (now < v.detonateAt) {
        remaining.push(v);
        continue;
      }
      popped = true;
      this.effect({
        kind: 'volatile_burst',
        x: v.x,
        y: v.y,
        radius: v.radius,
        damage: v.damage,
        amount: v.damage,
        color: 0xef4444,
      });
      if (this.hp > 0 && Math.hypot(p.x - v.x, p.y - v.y) <= v.radius) {
        this.applyPlayerDamage(p, v.damage, now, 'hurt');
      }
    }
    this.pendingVolatile = remaining;
    return popped;
  }

  private updateHazards(p: PlayerState, now: number) {
    if (this.tempHazards.length > 0) {
      this.tempHazards = this.tempHazards.filter((h) => {
        if (h.expiresAt !== undefined && now >= h.expiresAt) {
          this.hazardNextTick.delete(h.id);
          return false;
        }
        return true;
      });
    }
    for (const h of [...this.layout.hazards, ...this.tempHazards]) {
      const dx = p.x - h.x;
      const dy = p.y - h.y;
      const rx = h.radius;
      const ry = h.radius * 0.6;
      if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) > 1) continue;
      const nextAt = this.hazardNextTick.get(h.id) ?? 0;
      if (now < nextAt) continue;
      this.hazardNextTick.set(h.id, now + h.tickMs);

      if (h.healPerTick > 0 && this.hp < this.maxHp) {
        const healed = this.healPlayer(h.healPerTick);
        if (healed > 0) {
          this.effect({
            kind: 'hazard_tick',
            x: p.x,
            y: p.y,
            amount: healed,
            label: `+${healed}`,
            color: 0x4ade80,
          });
        }
      } else if (h.damagePerTick > 0 && this.floor > 0 && !this.shrineChoices) {
        const hazardColor =
          h.kind === 'frost_patch'
            ? 0x38bdf8
            : h.kind === 'poison_spore'
              ? 0x84cc16
              : h.kind === 'void_rift'
                ? 0xc084fc
                : 0xf97316;
        this.applyPlayerDamage(p, h.damagePerTick, now, 'hazard_tick', h.label, hazardColor);
        if (this.hp <= 0) break;
      }
    }
  }

  protected override tick(dtMs: number) {
    super.tick(dtMs);
    const now = Date.now();
    const clampedDt = Math.min(Math.max(dtMs, 0), 100);
    const p = this.state.players.values().next().value;

    if (!p?.connected || this.hp <= 0) {
      this.combat.cancel();
      this.blows = [];
      this.dodge = null;
    }

    // Advance dodge roll interpolation (authoritative, validated against floor blockers)
    if (p?.connected && this.hp > 0 && this.dodge) {
      this.dodge.elapsed += clampedDt;
      const t = Math.min(1, this.dodge.elapsed / this.dodge.duration);
      p.x = Math.round((this.dodge.from.x + (this.dodge.to.x - this.dodge.from.x) * t) * 10) / 10;
      p.y = Math.round((this.dodge.from.y + (this.dodge.to.y - this.dodge.from.y) * t) * 10) / 10;
      if (t >= 1) this.dodge = null;
    }

    // Expire combo window passively
    if (this.comboCount > 0 && now > this.comboExpiresAt) {
      this.comboCount = 0;
      this.comboExpiresAt = 0;
    }
    if (this.basicComboUntil > 0 && now > this.basicComboUntil) {
      this.basicComboStep = 1;
      this.basicComboUntil = 0;
    }

    // Update environmental hazards (healing springs work on floor 0 too; damaging hazards only on floor > 0)
    if (p?.connected && this.hp > 0) {
      this.updateHazards(p, now);
    }

    let urgentSnapshot = false;

    if (p?.connected && this.floor > 0 && this.hp > 0) {
      const energyRegenMult = this.hasBlessing('mana_storm')
        ? (getCaveBlessing('mana_storm')?.stats.energyRegenMult ?? 1.8)
        : 1;
      this.combat.update(
        p,
        this.enemies,
        this.account?.weapon ?? 'training',
        now,
        dtMs,
        (enemy, damage) => this.damageEnemy(enemy, damage),
        (amount) => this.healPlayer(amount),
        {
          blockers: this.layout.blockers,
          energyRegenMult,
          onStepDash: (from, _to, t) => {
            this.dodgeInvulnUntil = Math.max(this.dodgeInvulnUntil, t + 280);
            const weapon = getCaveWeapon(this.account?.weapon ?? 'training');
            this.decoys.push({
              x: from.x,
              y: from.y,
              detonateAt: t + 400,
              radius: 84,
              damage: Math.round(weapon.damage * 0.75),
            });
            urgentSnapshot = true;
          },
        },
      );

      if (this.landBlows(p, now)) urgentSnapshot = true;
      if (this.updateDecoys(now)) urgentSnapshot = true;
      if (this.updateVolatileBursts(p, now)) urgentSnapshot = true;
      if (this.hp > 0 && this.updateProjectiles(p, now, clampedDt)) urgentSnapshot = true;

      let activeMobWindups = 0;
      for (const e of this.enemies) {
        if (e.hp > 0 && !e.isBoss && e.windup > 0) activeMobWindups++;
      }

      for (const enemy of this.enemies) {
        if (this.hp <= 0) break;
        if (enemy.hp <= 0) continue;

        // Tick DoTs & expire statuses
        if (enemy.statusSlowUntil && now >= enemy.statusSlowUntil) enemy.statusSlowUntil = undefined;
        const dot = this.enemyDots.get(enemy.id);
        if (enemy.statusBleedUntil) {
          if (now >= enemy.statusBleedUntil) {
            enemy.statusBleedUntil = undefined;
          } else if (dot && dot.bleedDmg > 0 && now >= dot.bleedTickAt) {
            dot.bleedTickAt = now + 1000;
            this.damageEnemy(enemy, dot.bleedDmg, { isDoT: true });
            if (enemy.hp <= 0) continue;
          }
        }
        if (enemy.statusBurnUntil) {
          if (now >= enemy.statusBurnUntil) {
            enemy.statusBurnUntil = undefined;
          } else if (dot && dot.burnDmg > 0 && now >= dot.burnTickAt) {
            dot.burnTickAt = now + 1000;
            this.damageEnemy(enemy, dot.burnDmg, { isDoT: true });
            if (enemy.hp <= 0) continue;
          }
        }

        // Boss phase safety check (in case HP was mutated directly or crossed threshold)
        if (this.advanceBossPhase(enemy)) {
          urgentSnapshot = true;
        }

        // Stumble punish recovery window (e.g. after dash_strike)
        if (enemy.recoverUntil) {
          if (now < enemy.recoverUntil) {
            enemy.aiState = 'recover';
            continue;
          }
          enemy.recoverUntil = undefined;
        }
        if (enemy.attackAnimUntil && now >= enemy.attackAnimUntil) {
          enemy.attackAnimUntil = undefined;
        }

        const distance = Math.hypot(p.x - enemy.x, p.y - enemy.y);
        const geom = caveAttackGeometry(enemy);

        if (enemy.windup > 0) {
          enemy.aiState = 'windup';
          if (now >= enemy.windup) {
            const lockedAngle = enemy.aimAngle ?? Math.atan2(p.y - enemy.y, p.x - enemy.x);
            const lockedTargetX = enemy.targetX;
            const lockedTargetY = enemy.targetY;
            enemy.windup = 0;
            enemy.windupDuration = undefined;
            enemy.aimAngle = undefined;
            enemy.targetX = undefined;
            enemy.targetY = undefined;
            enemy.skillLabel = undefined;
            if (!enemy.isBoss) activeMobWindups = Math.max(0, activeMobWindups - 1);
            urgentSnapshot = true;

            enemy.nextAttack = now + this.enemyCooldownMs(enemy);
            enemy.attackAnimUntil = now + 320;
            enemy.aiState = 'attack';

            let hit = false;
            let baseDamage =
              enemy.damage ??
              (enemy.kind === 'colossus' ? 42 : enemy.kind === 'golem' ? 18 : 5 + this.floor * 2);

            if (geom.kind === 'radial_burst') {
              this.effect({
                kind: 'radial_burst',
                x: enemy.x,
                y: enemy.y,
                color: enemy.isBoss ? this.layout.biome.palette.accentHex : 0xf43f5e,
              });
              if (distance <= geom.radius) hit = true;
            } else if (geom.kind === 'poison_spray') {
              this.effect({
                kind: 'poison_spray',
                x: enemy.x,
                y: enemy.y,
                angle: lockedAngle,
                color: 0x84cc16,
              });
              const playerAngle = Math.atan2(p.y - enemy.y, p.x - enemy.x);
              const angleDiff = Math.atan2(
                Math.sin(playerAngle - lockedAngle),
                Math.cos(playerAngle - lockedAngle),
              );
              if (distance <= geom.radius && Math.abs(angleDiff) <= geom.halfAngle) hit = true;
              // T7+ Serpent leaves a bubbling temporary venom pool (3.5s, max 4 temp hazards/floor)
              if (enemy.kind === 'serpent' && this.floor >= 7) {
                this.spawnTempHazard(
                  'poison_spore',
                  enemy.x + Math.cos(lockedAngle) * 68,
                  enemy.y + Math.sin(lockedAngle) * 68,
                  now,
                  'Vũng Độc Xà',
                  5 + Math.floor(this.floor / 4),
                );
              }
            } else if (geom.kind === 'cone_slam') {
              const slamColor = enemy.isBoss
                ? this.layout.biome.palette.accentHex
                : enemy.kind === 'colossus'
                  ? 0xc084fc
                  : 0x38bdf8;
              this.effect({
                kind: 'cone_slam',
                x: enemy.x,
                y: enemy.y,
                angle: lockedAngle,
                color: slamColor,
              });
              const playerAngle = Math.atan2(p.y - enemy.y, p.x - enemy.x);
              const angleDiff = Math.atan2(
                Math.sin(playerAngle - lockedAngle),
                Math.cos(playerAngle - lockedAngle),
              );
              if (distance <= geom.radius && Math.abs(angleDiff) <= geom.halfAngle) hit = true;
            } else if (geom.kind === 'meteor') {
              const targetX = lockedTargetX ?? p.x;
              const targetY = lockedTargetY ?? p.y;
              this.effect({
                kind: 'meteor',
                x: targetX,
                y: targetY,
                color: this.floor === 15 ? 0xf97316 : 0xa855f7,
              });
              if (Math.hypot(p.x - targetX, p.y - targetY) <= geom.radius) {
                hit = true;
                baseDamage = Math.round(baseDamage * 1.2);
              }
              // T15 Magma Boss meteors leave temporary scorching lava puddles (3.5s)
              if (enemy.isBoss && enemy.bossVariant === 'magma') {
                this.spawnTempHazard('lava_pool', targetX, targetY, now, 'Dung Nham Nóng', 7);
              }
            } else if (geom.kind === 'laser') {
              const targetX = lockedTargetX ?? enemy.x + Math.cos(lockedAngle) * geom.length;
              const targetY = lockedTargetY ?? enemy.y + Math.sin(lockedAngle) * geom.length;
              this.effect({
                kind: 'laser',
                x: enemy.x,
                y: enemy.y,
                targetX,
                targetY,
                angle: lockedAngle,
                color: this.floor === 10 ? 0x38bdf8 : 0x06b6d4,
              });
              const dx = targetX - enemy.x;
              const dy = targetY - enemy.y;
              const lenSq = dx * dx + dy * dy;
              const rawDot = (p.x - enemy.x) * dx + (p.y - enemy.y) * dy;
              // Require rawDot >= 0 so targets BEHIND the caster are never hit by a forward beam!
              if (lenSq > 0 && rawDot >= 0) {
                const t = Math.min(1, rawDot / lenSq);
                const projX = enemy.x + t * dx;
                const projY = enemy.y + t * dy;
                const distToBeam = Math.hypot(p.x - projX, p.y - projY);
                if (distToBeam <= geom.halfWidth && distance <= geom.length) {
                  hit = true;
                  baseDamage = Math.round(baseDamage * 1.15);
                }
              }
            } else if (geom.kind === 'dash_strike') {
              const fromX = enemy.x;
              const fromY = enemy.y;
              const dest = this.sweepEnemyDash({ x: fromX, y: fromY }, lockedAngle, geom.length);
              enemy.x = dest.x;
              enemy.y = dest.y;
              enemy.recoverUntil = now + 480;
              enemy.aiState = 'recover';
              this.effect({
                kind: 'dash_strike',
                x: fromX,
                y: fromY,
                fromX,
                fromY,
                toX: dest.x,
                toY: dest.y,
                targetX: dest.x,
                targetY: dest.y,
                angle: lockedAngle,
                color: enemy.isBoss ? this.layout.biome.palette.accentHex : 0xf97316,
                enemyKind: enemy.kind,
              });
              const dx = dest.x - fromX;
              const dy = dest.y - fromY;
              const lenSq = dx * dx + dy * dy;
              const t =
                lenSq > 0 ? Math.max(0, Math.min(1, ((p.x - fromX) * dx + (p.y - fromY) * dy) / lenSq)) : 0;
              const distToPath = Math.hypot(p.x - (fromX + t * dx), p.y - (fromY + t * dy));
              if (distToPath <= geom.halfWidth) {
                hit = true;
                baseDamage = Math.round(baseDamage * 1.1);
              }
            } else if (geom.kind === 'orb_fan') {
              this.spawnOrbFanProjectiles(enemy, lockedAngle, baseDamage, now);
            } else if (geom.kind === 'ring_nova') {
              this.effect({
                kind: 'ring_nova',
                x: enemy.x,
                y: enemy.y,
                innerRadius: geom.innerRadius,
                outerRadius: geom.outerRadius,
                color: enemy.isBoss ? this.layout.biome.palette.accentHex : 0xc084fc,
                ...(enemy.bossVariant ? { variant: enemy.bossVariant } : {}),
              });
              // Donut hitbox: safe inside inner eye (< 68px) and outside (> outerRadius)!
              if (distance >= geom.innerRadius && distance <= geom.outerRadius) {
                hit = true;
                baseDamage = Math.round(baseDamage * 1.15);
              }
              if (enemy.isBoss && enemy.bossVariant === 'magma') {
                this.spawnTempHazard('lava_pool', enemy.x + 110, enemy.y, now, 'Dung Nham Nóng', 7);
                this.spawnTempHazard('lava_pool', enemy.x - 110, enemy.y, now, 'Dung Nham Nóng', 7);
              }
            } else if (geom.kind === 'cross_laser') {
              const halfLen = geom.length / 2;
              this.effect({
                kind: 'cross_laser',
                x: enemy.x,
                y: enemy.y,
                angle: lockedAngle,
                length: geom.length,
                halfWidth: geom.halfWidth,
                color:
                  enemy.bossVariant === 'frost'
                    ? 0x38bdf8
                    : enemy.bossVariant === 'magma'
                      ? 0xf97316
                      : 0xe879f9,
              });
              const relX = p.x - enemy.x;
              const relY = p.y - enemy.y;
              for (const beamAngle of [lockedAngle, lockedAngle + Math.PI / 2]) {
                const ux = Math.cos(beamAngle);
                const uy = Math.sin(beamAngle);
                const along = relX * ux + relY * uy;
                const perp = Math.abs(-relX * uy + relY * ux);
                if (Math.abs(along) <= halfLen && perp <= geom.halfWidth) {
                  hit = true;
                  baseDamage = Math.round(baseDamage * 1.15);
                  break;
                }
              }
            } else {
              const slashColor =
                enemy.kind === 'serpent'
                  ? 0x22c55e
                  : enemy.kind === 'hound'
                    ? 0xf97316
                    : enemy.kind === 'scorpion'
                      ? 0xf59e0b
                      : 0xff7b8d;
              this.effect({
                kind: 'slash',
                x: enemy.x,
                y: enemy.y,
                angle: lockedAngle,
                color: slashColor,
                isMonster: true,
                enemyKind: enemy.kind,
              });
              if (distance < geom.radius) hit = true;
            }

            // Rotate enemy / boss attack pattern
            enemy.attackKind = this.nextEnemyAttackKind(enemy, now, distance);

            if (hit) {
              this.applyPlayerDamage(p, baseDamage, now, 'hurt');
            }
          }
        } else {
          // Scorpion dynamically snaps cone_slam if player closes < 95px, otherwise orb_fan
          if (enemy.kind === 'scorpion' && !enemy.isBoss) {
            enemy.attackKind = distance < 95 ? 'cone_slam' : 'orb_fan';
          }
          const activeGeom = caveAttackGeometry(enemy);
          const activeAttackKind = activeGeom.kind;

          const triggerRange =
            activeAttackKind === 'meteor'
              ? 280
              : activeAttackKind === 'laser'
                ? enemy.isBoss || enemy.kind === 'colossus'
                  ? 280
                  : 240
                : activeAttackKind === 'cross_laser'
                  ? enemy.isBoss
                    ? 240
                    : 210
                  : activeAttackKind === 'orb_fan'
                    ? enemy.isBoss
                      ? 270
                      : 225
                    : activeAttackKind === 'ring_nova'
                      ? enemy.isBoss
                        ? 190
                        : 160
                      : activeAttackKind === 'dash_strike'
                        ? enemy.isBoss
                          ? 235
                          : enemy.kind === 'golem'
                            ? 195
                            : 165
                        : activeAttackKind === 'poison_spray'
                          ? 135
                          : activeAttackKind === 'cone_slam'
                            ? enemy.isBoss
                              ? 130
                              : 100
                            : activeAttackKind === 'radial_burst'
                              ? enemy.isBoss
                                ? 110
                                : 76
                              : enemy.kind === 'serpent'
                                ? 70
                                : 52;

          const aggroRange =
            enemy.isBoss || enemy.kind === 'colossus'
              ? 560
              : enemy.kind === 'hound' || enemy.kind === 'wraith'
                ? 380
                : 320;
          const stopDist =
            activeAttackKind === 'laser' ||
            activeAttackKind === 'meteor' ||
            activeAttackKind === 'orb_fan' ||
            activeAttackKind === 'cross_laser'
              ? 96
              : activeAttackKind === 'dash_strike'
                ? 88
                : activeAttackKind === 'ring_nova'
                  ? 64
                  : 38;

          if (distance < triggerRange && now >= enemy.nextAttack) {
            // Pack attack staggering: at most 2 non-boss mobs wind up simultaneously (boss always acts independently).
            if (enemy.isBoss || activeMobWindups < 2) {
              const windupDuration = this.enemyWindupMs(enemy, activeAttackKind);

              enemy.windupDuration = windupDuration;
              enemy.windup = now + windupDuration;
              enemy.aimAngle = Math.atan2(p.y - enemy.y, p.x - enemy.x);
              enemy.aiState = 'windup';
              enemy.skillLabel = this.bossSkillLabel(enemy, activeAttackKind);
              if (activeGeom.kind === 'meteor') {
                enemy.targetX = p.x;
                enemy.targetY = p.y;
              } else if (activeGeom.kind === 'laser') {
                enemy.targetX = enemy.x + Math.cos(enemy.aimAngle) * activeGeom.length;
                enemy.targetY = enemy.y + Math.sin(enemy.aimAngle) * activeGeom.length;
              } else if (activeGeom.kind === 'dash_strike') {
                const preview = this.sweepEnemyDash(
                  { x: enemy.x, y: enemy.y },
                  enemy.aimAngle,
                  activeGeom.length,
                );
                enemy.targetX = preview.x;
                enemy.targetY = preview.y;
              }
              if (!enemy.isBoss) activeMobWindups++;
              // Push telegraph snapshot immediately (0ms delay instead of waiting up to 100ms).
              urgentSnapshot = true;
            } else {
              // Stagger queued mob slightly so packs chain fair readable attacks instead of overlapping carpets.
              enemy.nextAttack = now + 260;
              const moved = this.steerEnemy(enemy, p, distance, stopDist, aggroRange, now, clampedDt);
              if (!enemy.attackAnimUntil) enemy.aiState = moved ? 'move' : 'idle';
            }
          } else if (distance < aggroRange && this.tryEnemyBlink(enemy, p, now)) {
            urgentSnapshot = true;
          } else {
            const moved = this.steerEnemy(enemy, p, distance, stopDist, aggroRange, now, clampedDt);
            if (!enemy.attackAnimUntil) enemy.aiState = moved ? 'move' : 'idle';
          }
        }

        if (this.hp <= 0) break;
      }

      if (this.hp <= 0) {
        const client = this.clients[0];
        if (client) {
          this.notice(client, 'Bạn đã kiệt sức. Được cứu về cửa hang, giữ lại tài nguyên đã nhặt.');
          this.enterFloor(0, client);
        }
      }
    }

    // A save in flight may delay rescue; retry after durable loot completes.
    if (this.hp <= 0 && !this.busy && !this.potionBusy && !this.pendingLoot.length && this.clients[0]) {
      this.enterFloor(0, this.clients[0]);
    }

    const snapshotIntervalMs = this.floor === 0 ? 1000 : 100;
    if (urgentSnapshot || now - this.lastSnapshot >= snapshotIntervalMs) {
      this.lastSnapshot = now;
      this.snapshot();
    }
    if (this.pendingLoot.length > 0 || this.pendingProgressFloor > (this.account?.highestFloor ?? 0)) {
      void this.flushLoot();
    }
  }
}
