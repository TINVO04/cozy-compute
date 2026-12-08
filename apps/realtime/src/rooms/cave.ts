import { randomUUID } from 'node:crypto';
import type { AuthContext, Client } from '@colyseus/core';
import {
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
  type CaveOre,
  type CaveResource,
  type CaveSnapshot,
  type MartialSkillId,
} from '@cozy/game-data';
import type { PlayerState } from '../schema.js';
import { BaseRoom, getDeps, type AuthenticatedSession, type ClientData, type WorldSpec } from './base.js';
import { CaveCombat } from './cave-combat.js';
import { isSafeId } from '../security/guard.js';
import { consumeEntryTicket, reportRealtimeSecurityEvent } from '../security/redis-security.js';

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
  private dodgeCooldownUntil = 0;
  private dodgeInvulnUntil = 0;
  private dodge: ActiveDodge | null = null;
  private potionCooldownUntil = 0;
  private usedPotionRequestIds = new Set<string>();
  private hazardNextTick = new Map<string, number>();
  private enemyDots = new Map<string, EnemyDotState>();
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
    for (const h of this.layout.hazards) {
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
      dodgeCooldownUntil: this.dodgeCooldownUntil,
      dodgeInvulnUntil: this.dodgeInvulnUntil,
      potionCooldownUntil: this.potionCooldownUntil,
      hazards: this.layout.hazards,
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
    this.hazardNextTick.clear();
    this.enemyDots.clear();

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
      // Basic sword attack
      const weapon = getCaveWeapon(this.account.weapon);
      const target = this.enemies
        .filter((e) => e.hp > 0 && caveNear(p, e, 88))
        .sort((a, b) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(p.x - b.x, p.y - b.y))[0];
      const angle = target
        ? Math.atan2(target.y - p.y, target.x - p.x)
        : ([Math.PI / 2, Math.PI, 0, -Math.PI / 2][p.dir] ?? 0);
      this.effect({
        kind: 'slash',
        x: p.x,
        y: p.y,
        angle,
        color: weapon.color,
      });
      if (target) {
        this.damageEnemy(target, weapon.damage);
      }
    }
    this.snapshot();
  }

  private advanceBossPhase(enemy: CaveEnemy): boolean {
    if (!enemy.isBoss || enemy.hp <= 0) return false;
    const maxPhases = enemy.maxPhases ?? (this.floor === 18 ? 3 : 2);
    const currentPhase = enemy.phase ?? 1;
    let changed = false;

    const resetWindupForPhaseShift = () => {
      // Never mutate attackKind mid-windup and fire an untelegraphed meteor/laser.
      enemy.windup = 0;
      enemy.windupDuration = undefined;
      enemy.aimAngle = undefined;
      enemy.targetX = undefined;
      enemy.targetY = undefined;
      enemy.nextAttack = Math.max(enemy.nextAttack, Date.now() + 900);
      changed = true;
    };

    if (maxPhases >= 3) {
      if (currentPhase < 2 && enemy.hp <= enemy.maxHp * 0.65) {
        enemy.phase = 2;
        enemy.speed = Math.round((enemy.speed ?? 40) * 1.18);
        enemy.attackKind = 'laser';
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
      if ((enemy.phase ?? 1) < 3 && enemy.hp <= enemy.maxHp * 0.35) {
        enemy.phase = 3;
        enemy.enraged = true;
        enemy.speed = Math.round((enemy.speed ?? 47) * 1.22);
        enemy.damage = Math.round((enemy.damage ?? 42) * 1.15);
        enemy.attackKind = 'meteor';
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
      enemy.attackKind = this.floor === 10 ? 'laser' : 'meteor';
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

  private nextEnemyAttackKind(enemy: CaveEnemy): CaveAttackKind {
    const cur = enemy.attackKind ?? 'melee';
    if (enemy.isBoss) {
      const phase = enemy.phase ?? 1;
      if (this.floor === 18) {
        if (phase >= 3) return cur === 'meteor' ? 'laser' : cur === 'laser' ? 'radial_burst' : 'meteor';
        if (phase === 2) {
          return cur === 'meteor'
            ? 'laser'
            : cur === 'laser'
              ? 'radial_burst'
              : cur === 'radial_burst'
                ? 'cone_slam'
                : 'meteor';
        }
        return cur === 'meteor' ? 'laser' : cur === 'laser' ? 'cone_slam' : 'meteor';
      }
      if (this.floor === 15) {
        if (phase >= 2)
          return cur === 'meteor' ? 'radial_burst' : cur === 'radial_burst' ? 'laser' : 'meteor';
        return cur === 'meteor' ? 'cone_slam' : 'meteor';
      }
      if (this.floor === 10) {
        if (phase >= 2) return cur === 'cone_slam' ? 'laser' : cur === 'laser' ? 'radial_burst' : 'cone_slam';
        return cur === 'cone_slam' ? 'laser' : 'cone_slam';
      }
      // Floor 5 Mini-Boss
      if (phase >= 2)
        return cur === 'cone_slam' ? 'radial_burst' : cur === 'radial_burst' ? 'meteor' : 'cone_slam';
      return cur === 'cone_slam' ? 'radial_burst' : 'cone_slam';
    }
    if (enemy.kind === 'colossus') {
      return cur === 'laser' ? 'cone_slam' : cur === 'cone_slam' ? 'meteor' : 'laser';
    }
    return cur;
  }

  private damageEnemy(target: CaveEnemy, rawDamage: number, opts?: { isDoT?: boolean; isSplash?: boolean }) {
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
        this.combat.energy = Math.min(100, this.combat.energy + 6);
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
      }
    } else {
      target.hp = Math.max(0, target.hp - finalDamage);
      this.effect({
        kind: 'hit',
        x: target.x,
        y: target.y,
        amount: finalDamage,
        color: opts?.isSplash ? 0xf97316 : undefined,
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
    this.enemyDots.delete(target.id);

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

  private moveEnemy(enemy: CaveEnemy, targetX: number, targetY: number, step: number) {
    const blockers = this.layout.blockers;
    let dx = targetX - enemy.x;
    let dy = targetY - enemy.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-3 || step <= 0) return;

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

    if (tryMove(enemy.x + ux * step, enemy.y + uy * step)) return;

    if (Math.abs(ux) >= Math.abs(uy)) {
      if (tryMove(enemy.x + Math.sign(ux) * step, enemy.y)) return;
      if (Math.abs(uy) > 0.05 && tryMove(enemy.x, enemy.y + Math.sign(uy) * step)) return;
    } else {
      if (tryMove(enemy.x, enemy.y + Math.sign(uy) * step)) return;
      if (Math.abs(ux) > 0.05 && tryMove(enemy.x + Math.sign(ux) * step, enemy.y)) return;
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
      if (tryMove(enemy.x + Math.cos(a) * step, enemy.y + Math.sin(a) * step)) return;
    }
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
    const guardMult = now < this.combat.guardUntil ? 0.25 : 1;
    const armorMult = this.hasBlessing('quartz_armor')
      ? 1 - (getCaveBlessing('quartz_armor')?.stats.damageReduction ?? 0.2)
      : 1;
    const damage = Math.max(1, Math.ceil(rawDamage * guardMult * armorMult));
    this.hp = Math.max(0, this.hp - damage);
    this.effect({
      kind: effectKind,
      x: p.x,
      y: p.y,
      amount: effectKind === 'hazard_tick' ? -damage : damage,
      ...(label ? { label } : {}),
      ...(color !== undefined ? { color } : {}),
    });
  }

  private updateHazards(p: PlayerState, now: number) {
    for (const h of this.layout.hazards) {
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
        { blockers: this.layout.blockers, energyRegenMult },
      );

      let activeMobWindups = 0;
      for (const e of this.enemies) {
        if (e.hp > 0 && !e.isBoss && e.windup > 0) activeMobWindups++;
      }

      for (const enemy of this.enemies) {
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

        const distance = Math.hypot(p.x - enemy.x, p.y - enemy.y);
        const geom = caveAttackGeometry(enemy);
        const attackKind = geom.kind;

        if (enemy.windup > 0) {
          if (now >= enemy.windup) {
            const lockedAngle = enemy.aimAngle ?? Math.atan2(p.y - enemy.y, p.x - enemy.x);
            const lockedTargetX = enemy.targetX;
            const lockedTargetY = enemy.targetY;
            enemy.windup = 0;
            enemy.windupDuration = undefined;
            enemy.aimAngle = undefined;
            enemy.targetX = undefined;
            enemy.targetY = undefined;
            if (!enemy.isBoss) activeMobWindups = Math.max(0, activeMobWindups - 1);
            urgentSnapshot = true;

            const cooldown = enemy.isBoss
              ? (enemy.phase ?? 1) >= 3
                ? 1200
                : (enemy.phase ?? 1) >= 2 || enemy.enraged
                  ? 1350
                  : 1550
              : enemy.isElite ||
                  enemy.kind === 'wraith' ||
                  enemy.kind === 'golem' ||
                  enemy.kind === 'colossus'
                ? 1850
                : enemy.kind === 'bat' || enemy.kind === 'hound' || enemy.kind === 'serpent'
                  ? 1450
                  : 1650;
            enemy.nextAttack = now + cooldown;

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
              });
              if (distance < geom.radius) hit = true;
            }

            // Rotate boss / colossus attack pattern
            enemy.attackKind = this.nextEnemyAttackKind(enemy);

            if (hit) {
              this.applyPlayerDamage(p, baseDamage, now, 'hurt');
            }
          }
        } else {
          const triggerRange =
            attackKind === 'meteor'
              ? 280
              : attackKind === 'laser'
                ? enemy.isBoss || enemy.kind === 'colossus'
                  ? 280
                  : 240
                : attackKind === 'poison_spray'
                  ? 135
                  : attackKind === 'cone_slam'
                    ? enemy.isBoss
                      ? 130
                      : 100
                    : attackKind === 'radial_burst'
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
          const stopDist = attackKind === 'laser' || attackKind === 'meteor' ? 96 : 38;

          if (distance < triggerRange && now >= enemy.nextAttack) {
            // Pack attack staggering: at most 2 non-boss mobs wind up simultaneously (boss always acts independently).
            if (enemy.isBoss || activeMobWindups < 2) {
              const windupDuration = enemy.isBoss
                ? (enemy.phase ?? 1) >= 3
                  ? 900
                  : (enemy.phase ?? 1) >= 2
                    ? 1000
                    : 1150
                : enemy.kind === 'golem' || enemy.kind === 'colossus'
                  ? 1100
                  : enemy.kind === 'wraith' || enemy.isElite
                    ? 1000
                    : enemy.kind === 'bat' || enemy.kind === 'hound' || enemy.kind === 'serpent'
                      ? 800
                      : 850;

              enemy.windupDuration = windupDuration;
              enemy.windup = now + windupDuration;
              enemy.aimAngle = Math.atan2(p.y - enemy.y, p.x - enemy.x);
              if (geom.kind === 'meteor') {
                enemy.targetX = p.x;
                enemy.targetY = p.y;
              } else if (geom.kind === 'laser') {
                enemy.targetX = enemy.x + Math.cos(enemy.aimAngle) * geom.length;
                enemy.targetY = enemy.y + Math.sin(enemy.aimAngle) * geom.length;
              }
              if (!enemy.isBoss) activeMobWindups++;
              // Push telegraph snapshot immediately (0ms delay instead of waiting up to 100ms).
              urgentSnapshot = true;
            } else {
              // Stagger queued mob slightly so packs chain fair readable attacks instead of overlapping carpets.
              enemy.nextAttack = now + 260;
              if (distance > stopDist && distance < aggroRange) {
                let speed = enemy.speed ?? (enemy.kind === 'bat' ? 72 : enemy.kind === 'golem' ? 34 : 48);
                if (enemy.statusSlowUntil && now < enemy.statusSlowUntil) {
                  speed *= 0.65;
                }
                const step = Math.min(distance - stopDist, (speed * clampedDt) / 1000);
                this.moveEnemy(enemy, p.x, p.y, step);
              }
            }
          } else if (distance > stopDist && distance < aggroRange) {
            let speed = enemy.speed ?? (enemy.kind === 'bat' ? 72 : enemy.kind === 'golem' ? 34 : 48);
            if (enemy.statusSlowUntil && now < enemy.statusSlowUntil) {
              speed *= 0.65;
            }
            const step = Math.min(distance - stopDist, (speed * clampedDt) / 1000);
            this.moveEnemy(enemy, p.x, p.y, step);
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
