import { randomUUID } from 'node:crypto';
import type { AuthContext, Client } from '@colyseus/core';
import {
  armInHand,
  artPower,
  caveArts,
  FIRST_SET,
  MASTERY_BURST,
  masteryPower,
  type ArmInHand,
  aimAt,
  aimShot,
  clearWay,
  CAVE_MYSTIC,
  caveGuardShare,
  facingAngle,
  angleApart,
  inTheWay,
  passesBack,
  roundTrip,
  RUSH_MS,
  swordHit,
  drawCharge,
  drawnShot,
  isDrawnShot,
  leavesAt,
  SECRET_POWER,
  SURGE,
  swordStyle,
  type SwordHit,
  DREAM,
  PLUMES,
  SOUL_ARRIVES,
  SOUL_TIME,
  SOULS,
  type Soul,
  bagEmpty,
  burstCost,
  CAVE_ORE_SPOTS,
  CAVE_REGIONS,
  CAVE_RESOURCES,
  caveSpots,
  ENTRANCE_MS,
  type CaveThing,
  GEM_ELEMENT_IDS,
  GEM_POWER_CAP,
  gemValue,
  seededRng,
  WEEK_FROM_FLOOR,
  weeklyDamage,
  GOALS,
  GUARD_SECONDS,
  HAUL_BY_ROOM,
  nestling,
  regionOpen,
  resonances,
  ROOM_KINDS,
  roomFoes,
  temperPower,
  THIEF_SECONDS,
  FOE_REST,
  CAVE_CAMPFIRE,
  guardianName,
  caveDish,
  caveMods,
  omenOf,
  skyOf,
  type CaveMods,
  type SkyId,
  type WeatherTelemetry,
  GUARDIAN_TRICKS,
  POISE,
  reactions,
  type ReactionId,
  TRIP_ROOMS,
  type CaveBag,
  type CaveDoor,
  type CaveRoomKind,
  type CaveSummary,
  type CaveGoal,
  type CaveTripView,
  type GemElement,
  type GemId,
  type TripEnd,
  CAVE_BASE_MAX_HP,
  CAVE_COMBO,
  CAVE_DODGE,
  CAVE_EXIT,
  CAVE_GATE,
  CAVE_HEIGHT,
  CAVE_INTERACT_RADIUS,
  CAVE_POTION,
  CAVE_SHOP,
  CAVE_WIDTH,
  NO_ARTS,
  abyssEssence,
  abyssEven,
  abyssOpen,
  abyssRule,
  sealValue,
  ALTAR,
  weaponPace,
  type ArtsChoice,
  type CaveArts,
  type FormSide,
  caveActiveBoss,
  caveAttackGeometry,
  caveComboTier,
  caveDifficultyTierForFloor,
  caveDodgeDestination,
  caveFlightDestination,
  caveFloorChest,
  caveFloorLayout,
  caveNear,
  getBienHoaDateKey,
  getCaveWeapon,
  isWalkable,
  type CaveAccount,
  type CaveAttackKind,
  type CaveChest,
  type CaveComboState,
  type CaveEffect,
  type CaveEnemy,
  type CaveFloorLayout,
  type CaveHazard,
  type CaveMate,
  type CavePartyView,
  type CaveOre,
  type CaveProjectile,
  type CaveSnapshotSent,
  martialDashHits,
  type WorldBossGate,
} from '@cozy/game-data';
import type { PlayerState } from '../schema.js';
import {
  BaseRoom,
  getDeps,
  getLatestWeather,
  type AuthenticatedSession,
  type ClientData,
  type WorldSpec,
} from './base.js';
import {
  Explorer,
  type ActiveDodge,
  type CaveLorePage,
  type CaveWeekRun,
  type PendingDecoy,
} from './cave-explorer.js';
import { CavePuzzle } from './cave-puzzle.js';
import { CaveTricks, type TricksHost } from './cave-tricks.js';
import { CaveWrath, type WrathHost } from './cave-wrath.js';
import { Journey } from './cave-journey.js';
import { isSafeId } from '../security/guard.js';
import { consumeEntryTicket, reportRealtimeSecurityEvent } from '../security/redis-security.js';
import { eveningsOver, guardianTurn } from './guardian-clock.js';

interface Spot {
  x: number;
  y: number;
}

/** What there is to do in a room, and how far it has got. */
export interface RoomTask {
  kind: CaveRoomKind;
  goal?: CaveGoal;
  /** Those still to come. */
  waves: CaveEnemy[][];
  total: number;
  killed: number;
  until: number;
  /** When the next of whatever comes by itself is due. */
  nextAt: number;
  escaped: boolean;
  core: { x: number; y: number; hp: number; maxHp: number } | null;
  /** The seal to be stood upon, and how long somebody has. */
  altar: { x: number; y: number; ms: number } | null;
  /** The haul had been taken before. */
  repeated: boolean;
  /** How often what stands in a quiet room may still be used. */
  uses: number;
}

interface EnemyDotState {
  bleedTickAt: number;
  bleedDmg: number;
  burnTickAt: number;
  burnDmg: number;
}

interface PendingVolatile {
  x: number;
  y: number;
  detonateAt: number;
  radius: number;
  damage: number;
  /** What it is made of; fire when nothing is said. */
  color?: number;
}

interface EnemyAiRuntime {
  flankSign: -1 | 1;
  /** Which way it is going round a rock, and until when it keeps to it. */
  roundSide?: number;
  roundUntil?: number;
  cycleOffsetMs: number;
  nextBlinkAt: number;
  attackIndex: number;
  /** Whom it is after, and until when it does not think about anybody else. */
  after?: Explorer;
  afterUntil?: number;
}

const PLAIN_MODS = caveMods();
/** How much more the foes live through for everybody beyond the first. */
const PARTY_HEALTH = 0.7;
const REQUEST_ID_RE = /^[a-zA-Z0-9-]{8,80}$/;
/** An expedition left alone for longer than this ends as if its traveller had fallen. */
const TRIP_WAITS_MS = 30 * 60_000;
const TRIP_KEPT_SECONDS = 86_400 * 7;
/** So long somebody has to kneel beside whoever lies there. */
const REVIVE_MS = 3000;
const REVIVE_NEAR = 72;
/** The others have so long to make up their minds. */
const VOTE_MS = 10_000;
/** So long a guardian takes to fall apart. */
const FALL_MS = 2200;
/** So long a technique waits for a hand to come free. */
const CAST_WAITS_MS = 450;
const spotOf = ({ x, y }: Spot): Spot => ({ x, y });
/** A guardian before anybody else, then whoever has the most health left. */
const strongest = (foes: readonly CaveEnemy[]): CaveEnemy =>
  foes.reduce((a, b) => ((b.isBoss ? 1e9 : b.hp) > (a.isBoss ? 1e9 : a.hp) ? b : a));
/** The four of the dojo, just as it teaches them. */
const LENT_ARTS: CaveArts = caveArts({
  known: Object.fromEntries(FIRST_SET.map((id) => [id, 1])),
  set: FIRST_SET,
});
const SHIELD_MAX = 60;
/** Energy a second of steady blows brings, by the weight of the blow. */
const ENERGY_BY_WEIGHT = 3.2;

interface CaveInitData {
  account: CaveAccount;
  dailyDateKey: string;
  taken: Record<string, string>;
  trip: string | null;
  banks: Record<string, string>;
  miner?: boolean;
}

interface CaveHonourTold {
  title: string;
  item?: string;
}

export interface CaveSession extends AuthenticatedSession {
  caveInit?: CaveInitData;
}

const near = (a: Spot, b: Spot): boolean => Math.hypot(a.x - b.x, a.y - b.y) < 190;

/** Private expeditions share the MMO movement/chat protocol. All combat is simulated authoritatively here. */
export class CaveRoom extends BaseRoom {
  /** As many as a party has. */
  override maxClients = 4;
  private ownerId = '';
  /** Everybody who is here, by session. */
  protected readonly explorers = new Map<string, Explorer>();
  /**
   * Whose turn it is to be looked at. Whatever belongs to one traveller alone is read and written through them, so
   * everything below is told as if there were only one; whoever calls it says first who is meant.
   */
  protected who: Explorer = this.stranger();
  declare protected hp: Explorer['hp'];
  declare protected account: Explorer['account'];
  declare protected nextAction: Explorer['nextAction'];
  declare private busy: Explorer['busy'];
  declare private tradeBusy: Explorer['tradeBusy'];
  declare private potionBusy: Explorer['potionBusy'];
  declare private flushPromise: Explorer['flushPromise'];
  declare private pendingLoot: Explorer['pendingLoot'];
  declare private pendingProgressFloor: Explorer['pendingProgressFloor'];
  declare private nextLootRetry: Explorer['nextLootRetry'];
  declare private dailyDateKey: Explorer['dailyDateKey'];
  declare private readonly taken: Explorer['taken'];
  declare protected journey: Explorer['journey'];
  declare protected shield: Explorer['shield'];
  declare private surgeReadyAt: Explorer['surgeReadyAt'];
  declare private iceReadyAt: Explorer['iceReadyAt'];
  declare private lastDodgeAt: Explorer['lastDodgeAt'];
  declare private slipped: Explorer['slipped'];
  declare private riposte: Explorer['riposte'];
  declare private sureNext: Explorer['sureNext'];
  declare private edge: Explorer['edge'];
  declare private sealReadyAt: Explorer['sealReadyAt'];
  declare private queued: Explorer['queued'];
  declare private arcWeight: Explorer['arcWeight'];
  declare private embers: Explorer['embers'];
  declare private drunk: Explorer['drunk'];
  declare private comboCount: Explorer['comboCount'];
  declare private comboExpiresAt: Explorer['comboExpiresAt'];
  declare private chained: Explorer['chained'];
  declare private basicComboStep: Explorer['basicComboStep'];
  declare private basicComboUntil: Explorer['basicComboUntil'];
  declare private lastCounterAt: Explorer['lastCounterAt'];
  declare private dodgeCooldownUntil: Explorer['dodgeCooldownUntil'];
  declare private lastVolley: Explorer['lastVolley'];
  declare protected dodgeInvulnUntil: Explorer['dodgeInvulnUntil'];
  declare private dodge: Explorer['dodge'];
  declare private rush: Explorer['rush'];
  declare private blows: Explorer['blows'];
  declare private drawing: Explorer['drawing'];
  declare private shelteredUntil: Explorer['shelteredUntil'];
  declare private secretReadyAt: Explorer['secretReadyAt'];
  declare private chainNext: Explorer['chainNext'];
  declare private potionCooldownUntil: Explorer['potionCooldownUntil'];
  declare private usedPotionRequestIds: Explorer['usedPotionRequestIds'];
  declare private hazardNextTick: Explorer['hazardNextTick'];
  declare private decoys: Explorer['decoys'];
  declare protected combat: Explorer['combat'];
  protected floor = 0;
  protected layout: CaveFloorLayout = caveFloorLayout(0);
  protected enemies: CaveEnemy[] = [];
  private ores: CaveOre[] = [];
  protected chest: CaveChest | null = null;
  private lastSnapshot = 0;
  protected task: RoomTask | null = null;
  /** The room is done and its doors stand open. */
  protected open = false;
  private doors: CaveTripView['doors'] = [];
  /** Which door each of them would take. */
  private readonly votes = new Map<string, string>();
  private voteUntil = 0;
  protected keeperSafeUntil = 0;
  private readonly rimed = new Map<string, number>();
  /** What it is like outside, as the town last heard. */
  private sky: SkyId | null = null;
  /** The last evening on which the guardian of the world has fallen; null until it is known. */
  private lastOver: string | null = null;
  /** The evening the camp has heard of already. */
  private called = '';
  /** When two kinds last acted upon one another on somebody. */
  private readonly reactedAt = new Map<string, number>();
  private nextId = 1;
  /** Who is sliding back from a blow, and to where. */
  private readonly thrown = new Map<string, ActiveDodge>();
  private enemyDots = new Map<string, EnemyDotState>();
  /** Whom the seal of the serpent has poisoned. */
  private readonly venom = new Map<string, { each: number; left: number; at: number; by: Explorer }>();
  /** Who struck somebody last: what still burns or bleeds is their doing. */
  private readonly struckBy = new Map<string, Explorer>();
  private projectiles: CaveProjectile[] = [];
  private tempHazards: CaveHazard[] = [];
  private pendingVolatile: PendingVolatile[] = [];
  private enemyAi = new Map<string, EnemyAiRuntime>();
  private nextProjectileSeq = 1;
  private nextTempHazardSeq = 1;
  protected rng = () => Math.random();
  protected readonly tricks = new CaveTricks(this.trickHost());
  protected readonly wrath = new CaveWrath(this.wrathHost());
  private puzzle: CavePuzzle | null = null;
  /** The guardian is falling; until then the hall holds its breath. */
  protected fallsUntil = 0;

  private stranger(sessionId = '', userId = ''): Explorer {
    return new Explorer(sessionId, userId, (effect) => this.broadcast('cave:martial', effect));
  }
  /** Does something on behalf of one of them. */
  protected as<T>(who: Explorer, what: () => T): T {
    const was = this.who;
    this.who = who;
    try {
      return what();
    } finally {
      this.who = was;
    }
  }
  protected get team(): Explorer[] {
    return this.explorers.size ? [...this.explorers.values()] : [this.who];
  }
  protected forAll(what: (who: Explorer) => void) {
    for (const who of this.team) this.as(who, () => what(who));
  }
  protected playerOf(who: Explorer): PlayerState | undefined {
    return this.explorers.size
      ? this.state.players.get(who.sessionId)
      : (this.state.players.values().next().value as PlayerState | undefined);
  }
  /** Those who can act: here, on their feet, and below ground on the expedition. */
  protected get fit(): Explorer[] {
    return this.team.filter(
      (e) => e.hp > 0 && this.playerOf(e)?.connected && (this.floor === 0 || e.journey),
    );
  }
  /** Whose word counts: the host, or whoever is left of those who set out. */
  private get lead(): Explorer {
    const out = this.team.filter((e) => e.journey);
    return out.find((e) => e.userId === this.ownerId) ?? out[0] ?? this.who;
  }
  private get together(): boolean {
    return this.team.filter((e) => e.journey).length > 1;
  }
  protected clientOf(who: Explorer): Client | undefined {
    return this.explorers.size ? this.clients.find((c) => c.sessionId === who.sessionId) : this.clients[0];
  }
  protected get me(): PlayerState | undefined {
    return this.playerOf(this.who);
  }
  private explorerOf(p: PlayerState): Explorer {
    for (const e of this.explorers.values()) if (e.userId === p.userId) return e;
    return this.who;
  }
  /** Whose account it is that is asked about. */
  private get userId(): string {
    return this.who.userId || this.ownerId;
  }
  protected override graceSeconds = 120;

  private trickHost(): TricksHost {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const room = this;
    return {
      get layout() {
        return room.layout;
      },
      get enemies() {
        return room.enemies;
      },
      get region() {
        return room.journey?.state.region ?? 1;
      },
      get crowd() {
        return room.crowd;
      },
      get weaponDamage() {
        // What stands about hurts as much as the best weapon that is there could.
        const best = Math.max(...room.fit.map((e) => room.as(e, () => room.weaponDamage)), 0);
        return (best || room.weaponDamage) * room.mods.things;
      },
      get player() {
        return room.me;
      },
      get everyone() {
        return room.fit.map((e) => room.playerOf(e)!);
      },
      rng: () => room.rng(),
      topOf: (foe) => room.topOf(foe),
      effect: (effect) => room.effect(effect),
      tell: (text) => void room.broadcast('notice', { kind: 'warning', text }),
      hurtFoe: (foe, damage, color) => room.damageEnemy(foe, damage, { isSplash: true, color }),
      hurtPlayer: (p, damage, label, color) => {
        const who = room.fit.find((e) => room.playerOf(e) === p);
        if (who)
          room.as(who, () =>
            room.applyPlayerDamage(p as PlayerState, damage, Date.now(), 'hazard_tick', label, color),
          );
      },
      stun: (foe, until) => room.stun(foe, until),
      shoot: (foe, now) => {
        const p = room.me;
        if (p) room.spawnOrbFanProjectiles(foe, Math.atan2(p.y - foe.y, p.x - foe.x), foe.damage ?? 8, now);
      },
      freeNear: (x, y) => room.freeNear(x, y),
      heal: (at, reach, share) => {
        for (const who of room.fit)
          room.as(who, () => {
            const p = room.me!;
            if (Math.hypot(p.x - at.x, p.y - at.y) > reach) return;
            const healed = room.healPlayer(Math.round(room.maxHp * share * room.mods.heal));
            if (healed)
              room.effect({
                kind: 'potion',
                x: p.x,
                y: p.y,
                amount: healed,
                label: `+${healed} HP`,
                color: 0xfb7185,
              });
          });
      },
      energy: (amount) => room.gainEnergy(amount),
      essence: (amount, at) => room.forAll((who) => who.journey && room.gainEssence(amount, at.x, at.y)),
      touch: (piece, now) => room.touchPiece(piece, now),
    };
  }

  /** By the rules of which depth the guardian strikes its great blows. */
  protected get wrathDepth(): number {
    return this.depth;
  }
  /** For how many of them its smaller blows are meant at once. */
  protected get aims(): number {
    return 1;
  }
  /** How many it takes to shake it as fast as one alone does. */
  protected get crowd(): number {
    return 1;
  }

  /** As much health as somebody can get back to. */
  protected topOf(foe: CaveEnemy): number {
    return foe.maxHp;
  }

  private wrathHost(): WrathHost {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const room = this;
    return {
      get layout() {
        return room.layout;
      },
      get enemies() {
        return room.enemies;
      },
      get things() {
        return room.tricks.things;
      },
      get region() {
        return room.lead.journey?.state.region ?? 1;
      },
      get depth() {
        return room.wrathDepth;
      },
      get aims() {
        return room.aims;
      },
      get flooded() {
        return room.tricks.tide !== null;
      },
      get everyone() {
        return room.fit.map((e) => room.playerOf(e)!);
      },
      rng: () => room.rng(),
      effect: (effect) => room.effect(effect),
      strike: (at, share, label, color) => {
        const who = room.fit.find((e) => room.playerOf(e) === at);
        if (who)
          room.as(who, () =>
            room.applyPlayerDamage(at as PlayerState, room.maxHp * share, Date.now(), 'hurt', label, color),
          );
      },
      fall: ({ x, y }, radius, damage, delay, label, color) => {
        const at = { x: Math.round(x), y: Math.round(y), radius, damage };
        room.pendingVolatile.push({ ...at, detonateAt: Date.now() + delay, color });
        room.effect({ kind: 'volatile_burst', ...at, damage: 0, delay, label, color });
      },
      stun: (foe, until) => room.stun(foe, until),
      spots: (count) => caveSpots(room.layout, count, [...room.tricks.things], Math.floor(room.rng() * 18)),
    };
  }

  /** Somebody has touched a piece of the riddle. */
  private touchPiece(piece: CaveThing, now: number) {
    const { puzzle } = this;
    if (!puzzle?.touch(piece, now, this.who.sessionId)) return;
    this.riddleSolved();
  }
  private riddleSolved() {
    const at = this.chest ?? { x: 604, y: 408 };
    if (this.chest) this.chest.unlocked = true;
    this.effect({ kind: 'solved', x: at.x, y: at.y, label: 'Giải được rồi!', color: 0x818cf8 });
  }

  private reacts(id: ReactionId): boolean {
    const has = Boolean(this.journey) && this.reactionsNow.includes(id);
    if (has) this.journey!.meet('reactions', id);
    return has;
  }

  private get reactionsNow(): ReactionId[] {
    return reactions(this.journey?.state.gems ?? [], this.arm);
  }

  /** Strength of a gem in the weapon, 0 without it. */
  private gem(id: GemId): number {
    return this.journey ? gemValue(this.journey.state.gems, id) : 0;
  }

  private get resonant(): GemElement[] {
    return this.journey ? resonances(this.journey.state.gems, this.arm) : [];
  }

  /** Whom they have become, if anybody. */
  private get soul(): Soul | null {
    return this.who.soul;
  }

  private get mods(): CaveMods {
    return this.journey?.mods ?? PLAIN_MODS;
  }

  protected get maxHp(): number {
    return CAVE_BASE_MAX_HP + this.gem('heart') + this.mods.maxHp;
  }

  /** The challenge of the week, when that is what they are out on. */
  /** Potions that were handed out, where one's own stay in the bag. */
  protected get given(): { flasks: number } | null {
    return this.week;
  }
  private get week() {
    return this.journey?.state.week ?? null;
  }
  /** In the challenge chance falls alike for everybody: the week and the room decide it, and what it is about. */
  private alike<T>(about: string, what: () => T): T {
    const { journey } = this.lead;
    const week = journey?.state.week;
    if (!week) return what();
    const was = this.rng;
    this.rng = seededRng(`${week.key}:${journey.state.room}:${about}`);
    try {
      return what();
    } finally {
      this.rng = was;
    }
  }

  protected get temper(): number {
    if (this.week) return 0;
    return this.account?.temper?.[this.account.weapon] ?? 0;
  }

  /** What they have made of themselves. In the challenge everybody has what the dojo lends, and nothing else. */
  private get arts(): CaveArts {
    return this.week ? LENT_ARTS : (this.account?.arts ?? NO_ARTS);
  }
  /** The weapon in hand, with the kind it was given. */
  protected get arm(): ArmInHand {
    return armInHand(this.account?.weapon ?? 'training', this.arts);
  }
  /** How far its skill has come. */
  private get mastery(): number {
    return this.arts.mastery[this.account?.weapon ?? 'training'] ?? 0;
  }
  /** What the seal of a guardian is worth to them, 0 without it. */
  private seal(region: number): number {
    return this.journey ? sealValue(this.arts, region) : 0;
  }
  private get haste(): number {
    return 1 - this.seal(5) / 100;
  }
  /** How deep in the Abyss they are. */
  protected get depth(): number {
    return this.lead.journey?.state.depth ?? 0;
  }
  /** What the weapon in hand does in a second of plain blows. */
  private get strength(): number {
    return this.weaponDamage * weaponPace(this.account?.weapon ?? 'training');
  }

  /** What one plain blow of the weapon in hand is worth, tempering and all. */
  protected get weaponDamage(): number {
    const { journey } = this;
    if (journey?.state.week) return weeklyDamage(this.account?.weapon ?? 'training', journey.state.region);
    const own = getCaveWeapon(this.account?.weapon ?? 'training').damage * temperPower(this.temper);
    return Math.max(own, this.soul?.least ?? 0);
  }

  protected override weaponOf(p: PlayerState): string | null {
    const { account, soul } = this.explorerOf(p);
    return soul?.weapon ?? (account ? getCaveWeapon(account.weapon).swordItemId : null);
  }

  protected override holdsString(p: PlayerState): boolean {
    return this.explorerOf(p).drawing !== null;
  }

  protected override playerSpeedFor(d: ClientData, p: PlayerState) {
    const who = this.explorerOf(p);
    if (who.combat.dashing || who.dodge !== null || who.hp <= 0) return 0;
    let speed = super.playerSpeedFor(d, p);
    for (const h of who.soul?.flies ? [] : [...this.layout.hazards, ...this.tempHazards]) {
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
    this.state.label = this.layout.title;
    this.onSecureMessage(
      'cave:sync',
      { bucket: 'ws.cave.sync', capacity: 3, refillPerSec: 2, maxBytes: 128 },
      (client) => {
        if (!this.state.players.get(client.sessionId)?.connected) return;
        this.who = this.explorers.get(client.sessionId) ?? this.who;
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
        this.who = this.explorers.get(client.sessionId) ?? this.who;

        if (action === 'cast') {
          if (typeof m.skill === 'string' && this.floor > 0 && this.hp > 0) {
            // A key pressed a moment too early still counts.
            this.queued = { skill: m.skill, until: Date.now() + CAST_WAITS_MS };
            if (this.castQueued(Date.now())) this.snapshot();
          }
          return;
        }

        if (action === 'party') {
          void this.tellParty(client);
          return;
        }
        if (action === 'visit') {
          if (typeof m.host === 'string') void this.visit(client, m.host);
          return;
        }
        if (action === 'refresh') {
          void this.refreshAccount(client);
          return;
        }

        if (action === 'guardian') {
          void this.seekGuardian(client);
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

        if (action === 'start_trip') {
          if (typeof m.region === 'number') this.startTrip(client, m.region, m.element, m.depth);
          return;
        }

        if (action === 'start_week') {
          this.startWeek(client);
          return;
        }

        if (action === 'pick') {
          if (typeof m.offer === 'string' && typeof m.option === 'string')
            this.pick(client, m.offer, m.option);
          return;
        }

        if (action === 'soul') {
          this.change(client);
          return;
        }

        if (action === 'attack' && typeof m.act === 'string') {
          this.swing(client, m.act, m.dir, m.draw === true);
          return;
        }

        if (action === 'loose') {
          this.letGo(client, m.dir, m.off === true);
          return;
        }

        if (action === 'attack' || action === 'interact' || action === 'retreat') {
          this.action(client, action);
          return;
        }

        if (
          action === 'buy' ||
          action === 'sell' ||
          action === 'buy_potion' ||
          action === 'temper' ||
          action === 'cook' ||
          action === 'form' ||
          action === 'study' ||
          action === 'arts'
        ) {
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
          // The account looks through it and keeps only what may be true.
          const arts = action === 'arts' && m.arts && typeof m.arts === 'object' ? m.arts : undefined;
          void this.trade(client, action, m.requestId, item, quantity, arts);
        }
      },
    );
  }

  private applyCaveInit(init: CaveInitData) {
    this.account = init.account;
    this.dailyDateKey = init.dailyDateKey;
    this.who.miner = Boolean(init.miner);
    this.taken.clear();
    for (const [key, share] of Object.entries(init.taken)) {
      const n = Number(share);
      if (/^[1-6]:[0-5]$/.test(key) && n > 0) this.taken.set(key, Math.min(1, n));
    }
    // What had been sent up when the server went down goes through first.
    for (const [requestId, text] of Object.entries(init.banks)) {
      try {
        const kept = JSON.parse(text) as CaveBag | { lore: CaveLorePage } | { weekly: CaveWeekRun };
        this.pendingLoot.push(
          'lore' in kept
            ? { requestId, action: 'lore', lore: kept.lore }
            : 'weekly' in kept
              ? { requestId, action: 'weekly', weekly: kept.weekly }
              : { requestId, action: 'bank', bank: kept },
        );
      } catch {
        // Nothing that can be read, nothing that can be given.
      }
    }
    this.journey = Journey.restore(init.trip, this.taken, () => this.rng());
  }

  protected static override async authorizeJoin(
    session: AuthenticatedSession,
    options: Record<string, unknown>,
    _context?: AuthContext,
  ): Promise<CaveSession> {
    const ownerId = options?.ownerId;
    if (!isSafeId(ownerId)) throw new Error('Hãy đi đến cuối đường bên phải thị trấn để vào hang.');
    const redis = getDeps()?.redis;
    if (session.userId !== ownerId) {
      // Into somebody else's camp only with a word from the room one comes from.
      const key = `cave:visit:${session.userId}`;
      const host = await Promise.resolve(redis?.get?.(key)).catch(() => null);
      if (host !== ownerId) throw new Error('Hãy đi đến cuối đường bên phải thị trấn để vào hang.');
      await Promise.resolve(redis.del(key)).catch(() => undefined);
    } else if (!(await consumeEntryTicket(redis, `cave:entry:${session.userId}`))) {
      throw new Error('Hãy đi đến cuối đường bên phải thị trấn để vào hang.');
    }
    const dateKey = getBienHoaDateKey();
    const id = session.userId;
    const read = async <T>(name: 'hgetall' | 'get', key: string, none: T): Promise<T> => {
      const ask = redis?.[name] as ((key: string) => Promise<unknown>) | undefined;
      if (typeof ask !== 'function') return none;
      return ((await ask.call(redis, key).catch(() => null)) as T | null) ?? none;
    };
    const [account, taken, trip, banks, miner] = await Promise.all([
      getDeps().api.cave({ userId: id, action: 'load', requestId: randomUUID() }),
      read<Record<string, string>>('hgetall', `cave:haul:${id}:${dateKey}`, {}),
      read<string | null>('get', `cave:trip:${id}`, null),
      read<Record<string, string>>('hgetall', `cave:bank:${id}`, {}),
      read<string | null>('get', `cave:miner:${id}`, null),
    ]);

    return {
      ...session,
      caveInit: {
        account,
        dailyDateKey: dateKey,
        taken,
        trip,
        banks,
        miner: miner === dateKey,
      },
    };
  }

  override onJoin(client: Client, options: unknown, session: CaveSession) {
    // Somebody who comes back in another tab is still the same traveller.
    const known = [...this.explorers.values()].find((e) => e.userId === session.userId);
    const who = known ?? (this.explorers.size ? this.stranger() : this.who);
    if (known) this.explorers.delete(known.sessionId);
    Object.assign(who, { sessionId: client.sessionId, userId: session.userId });
    CaveRoom.leaveBehind(session.userId, this);
    this.explorers.set(client.sessionId, who);
    this.who = who;
    if (session.caveInit) {
      this.applyCaveInit(session.caveInit);
    }
    super.onJoin(client, options, session);
    this.dress(who);
    if (this.welcome(client, Boolean(known))) return;
    void this.lookOutside();
    // What the week before has brought.
    for (const { title, item } of (session.caveInit?.account as { honours?: CaveHonourTold[] })?.honours ??
      [])
      client.send('cave:honour', { title, item: Boolean(item) });
    if (this.pendingLoot.length) void this.flushLoot();
    const journey = this.journey;
    if (!journey) {
      this.hp = this.maxHp;
      // Whoever was below has gone for good.
      if (this.floor > 0 && !this.team.some((e) => e.journey)) this.enterCamp();
      if (this.floor > 0 && this.explorers.size > 1) {
        // They set out while the door was closing.
        this.notice(client, 'Cả đội vừa xuống hang mất rồi.');
        who.leaving = true;
        void this.sendHome(client, who);
        return;
      }
      this.sayWhoIsHere();
      return;
    }
    // Taken up again where it was left, but only once, or falling could always be undone by pulling the plug.
    const { state } = journey;
    const late = Date.now() - (state as { at?: number }).at! > TRIP_WAITS_MS;
    if (state.resumed > 0 || late || this.explorers.size > 1) {
      this.settle('fall', client);
      this.notice(client, 'Chuyến đi trước đã khép lại. Nửa túi đồ còn giữ được đã về kho.');
      return;
    }
    state.resumed++;
    this.hp = Math.max(1, state.hp);
    this.combat.energy = state.energy;
    this.enterRoom();
    this.notice(client, 'Đi tiếp chuyến đang dở, từ đầu phòng này.');
  }

  /** A place where nobody camps sees to whoever comes in by itself. True when that is done. */
  protected welcome(_client: Client, _known: boolean): boolean {
    return false;
  }

  override async onLeave(client: Client, consented: boolean) {
    const who = this.explorers.get(client.sessionId);
    // Already gone on to another room; there is nothing of theirs left here.
    if (!who && this.explorers.size) return super.onLeave(client, consented);
    if (who) this.who = who;
    // Whoever walks out of an expedition of their own accord gives it up.
    if (consented && this.journey) this.settle(this.quits, undefined, 'town');
    if (
      this.flushPromise ||
      this.pendingLoot.length > 0 ||
      this.pendingProgressFloor > (this.account?.highestFloor ?? 0)
    ) {
      await this.flushLoot(true).catch(() => undefined);
      if (who) this.who = who;
    }
    return super.onLeave(client, consented);
  }

  override async onDispose() {
    for (const who of new Set([this.who, ...this.explorers.values()]))
      if (
        who.flushPromise ||
        who.pendingLoot.length ||
        who.pendingProgressFloor > (who.account?.highestFloor ?? 0)
      )
        await this.as(who, () => this.flushLoot(true)).catch(() => undefined);
    return super.onDispose?.();
  }

  /** Where everybody is who went below, so that nobody is in two rooms at once. */
  private static readonly whereabouts = new Map<string, CaveRoom>();
  private static leaveBehind(userId: string, now: CaveRoom) {
    const before = CaveRoom.whereabouts.get(userId);
    CaveRoom.whereabouts.set(userId, now);
    if (!before || before === now) return;
    for (const e of [...before.explorers.values()])
      if (e.userId === userId) {
        // The expedition goes on where they are now.
        e.journey = null;
        before.removePlayer(e.sessionId);
      }
  }

  protected override removePlayer(sessionId: string) {
    const gone = this.explorers.get(sessionId);
    super.removePlayer(sessionId);
    if (!gone) return;
    this.explorers.delete(sessionId);
    this.votes.delete(sessionId);
    if (CaveRoom.whereabouts.get(gone.userId) === this) CaveRoom.whereabouts.delete(gone.userId);
    if (!this.explorers.size) {
      // The last one keeps the room's thread, in case something of theirs is still under way.
      this.who = gone;
      return;
    }
    if (this.who === gone) this.who = [...this.explorers.values()][0]!;
    if (this.floor > 0 && !this.team.some((e) => e.journey)) this.enterCamp();
    this.sayWhoIsHere();
    this.snapshot();
  }

  /** The others of one's party who are at their own camp may come over; this says that somebody is in. */
  private sayWhoIsHere() {
    const redis = getDeps()?.redis;
    this.nextWord = Date.now() + 20_000;
    if (typeof redis?.set !== 'function') return;
    const key = `cave:camp:${this.ownerId}`;
    const open = this.floor === 0 && this.hostIsHere && this.explorers.size < this.maxClients;
    // Only what was said here is taken back: the host may have a new camp by now.
    if (!open && !this.said) return;
    this.said = open;
    if (open)
      void Promise.resolve(redis.set(key, String(this.explorers.size), 'EX', 45)).catch(() => undefined);
    else if (typeof redis.del === 'function') void Promise.resolve(redis.del(key)).catch(() => undefined);
  }

  private nextWord = 0;
  private said = false;
  private get hostIsHere(): boolean {
    return this.team.some((e) => (e.userId || this.ownerId) === this.ownerId);
  }
  /** Who chooses where to go: whoever's camp it is, or the first of those who are left in it. */
  private get hostId(): string {
    return this.hostIsHere ? this.ownerId : this.team[0]!.userId;
  }

  /** Who of the party is about, for whoever stands at the gate. */
  private async tellParty(client: Client) {
    const who = this.who;
    const redis = getDeps()?.redis;
    const party = await getDeps()
      .api.party(who.userId || this.ownerId)
      .catch(() => ({ members: [] }));
    const mates = await Promise.all(
      party.members
        .filter((m) => m.id !== who.userId)
        .map(async (m) => ({
          id: m.id,
          name: m.name,
          here: [...this.explorers.values()].some((e) => e.userId === m.id),
          camp: Boolean(await Promise.resolve(redis?.get?.(`cave:camp:${m.id}`)).catch(() => null)),
        })),
    );
    client.send('cave:party', { host: this.ownerId, mates } satisfies CavePartyView);
  }

  /** To their own camp, from somebody else's. */
  private async sendHome(client: Client, who: Explorer) {
    await getDeps()?.redis?.set(`cave:entry:${who.userId}`, '1', 'EX', 30);
    client.send('cave:visit', { host: who.userId });
  }

  /** Over to the camp of somebody from the same party. */
  private async visit(client: Client, host: string) {
    const who = this.who;
    if (this.floor !== 0 || who.journey || host === this.ownerId || !isSafeId(host)) return;
    const redis = getDeps()?.redis;
    if (host === who.userId) return this.sendHome(client, who);
    const party = await getDeps()
      .api.party(who.userId)
      .catch(() => ({ members: [] }));
    const open = await Promise.resolve(redis?.get?.(`cave:camp:${host}`)).catch(() => null);
    if (!open || !party.members.some((m) => m.id === host))
      return this.notice(client, 'Trại của người đó không còn mở. Thử lại sau nhé.');
    await redis.set(`cave:visit:${who.userId}`, host, 'EX', 30);
    client.send('cave:visit', { host });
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

  protected snapshot(client?: Client) {
    if (this.team.length === 1) return this.show(client);
    this.forAll((who) => {
      const own = this.clientOf(who);
      if (own && (!client || client === own)) this.show(own);
    });
  }

  /** What one of them sees of it all. */
  private show(client?: Client) {
    if (!this.account) return;
    const now = Date.now();
    const data: CaveSnapshotSent = {
      floor: this.floor,
      hp: this.hp,
      maxHp: this.maxHp,
      account: this.accountShown(),
      enemies: this.enemies,
      ores: this.ores,
      cleared: this.open,
      dailyDateKey: this.dailyDateKey,
      chest: this.chest,
      trip: this.tripView(),
      today: {
        omen: omenOf(getBienHoaDateKey(now)).id,
        sky: this.sky,
        ...(this.floor === 0 && this.team.some((e) => e.miner) ? { miner: true } : {}),
        ...(this.floor === 0 && this.lastOver !== null ? { guardian: this.guardianGate(now) } : {}),
      },
      ...(this.explorers.size > 1
        ? { mates: this.matesView(), host: this.userId === this.hostId, helped: this.who.helped / REVIVE_MS }
        : {}),
      haul: CAVE_REGIONS.map(({ region }) => this.haulTaken(region)),
      combo: this.getComboState(now),
      comboStep: now <= this.basicComboUntil ? this.basicComboStep : 1,
      dodgeCooldownUntil: this.dodgeCooldownUntil,
      dodgeInvulnUntil: this.dodgeInvulnUntil,
      potionCooldownUntil: this.potionCooldownUntil,
      hazards: [
        ...this.layout.hazards,
        ...this.tempHazards,
        ...this.team
          .flatMap((t) => t.embers)
          .map((e) => ({
            id: e.id,
            kind: 'ember' as const,
            x: e.x,
            y: e.y,
            radius: e.radius,
            damagePerTick: 0,
            healPerTick: 0,
            tickMs: 500,
            label: '',
            expiresAt: e.until,
          })),
      ],
      projectiles: this.projectiles.map((pr) => ({ ...pr })),
      difficultyTier: caveDifficultyTierForFloor(this.floor),
      boss: caveActiveBoss(this.floor, this.enemies),
      ...this.besides(now),
      combat: {
        now,
        set: this.arts.set,
        form: this.arts.form,
        haste: this.haste,
        energy: this.combat.energy,
        cooldowns: this.combat.cooldowns,
        casting: this.combat.casting,
        guardUntil: this.combat.guardUntil,
        ...(this.arts.soul
          ? {
              soul: {
                id: this.arts.soul,
                until: this.who.changed?.until ?? 0,
                readyAt: this.who.soulReadyAt,
                spent: this.who.changed?.spent ?? false,
                plumes: Object.fromEntries(this.who.plumes),
                charge: Math.floor(this.who.changed?.charge ?? 0),
                grand: this.who.changed?.grand ?? false,
              },
            }
          : {}),
      },
    };
    if (client) client.send('cave:state', data);
    else this.broadcast('cave:state', data);
  }

  /** What else there is to be seen in a place of another kind. */
  protected besides(_now: number): Partial<CaveSnapshotSent> {
    return {};
  }

  /** In the challenge nobody has anything of their own along; and the board is only for the camp. */
  private accountShown(): CaveAccount {
    const account = this.account!;
    if (this.floor === 0) return account;
    const { weekly: _board, ...own } = account;
    return {
      ...own,
      ...(this.week ? { temper: {} } : {}),
      ...(this.given ? { potions: this.given.flasks } : {}),
    };
  }

  /** Everybody sees it; with several of them it says whose it was. */
  protected effect(effect: CaveEffect) {
    this.broadcast('cave:effect', this.explorers.size > 1 ? { ...effect, sid: this.who.sessionId } : effect);
  }
  /** What only concerns one of them: what has been put into their own bag. */
  protected ownEffect(effect: CaveEffect) {
    if (this.explorers.size > 1) this.clientOf(this.who)?.send('cave:effect', effect);
    else this.effect(effect);
  }

  protected matesView(): CaveMate[] {
    return this.team
      .filter((e) => e !== this.who)
      .map((e) =>
        this.as(e, () => ({
          sid: e.sessionId,
          name: this.me?.name ?? '',
          hp: Math.round(e.hp),
          maxHp: this.maxHp,
          helped: e.helped / REVIVE_MS,
          away: !this.me?.connected || (this.floor > 0 && !e.journey),
        })),
      );
  }

  protected notice(client: Client, text: string) {
    client.send('notice', { kind: 'info', text });
  }

  /** Heals, and with blood in tune turns what is too much into a shield. */
  protected healPlayer(amount: number): number {
    if (this.hp <= 0 || amount <= 0) return 0;
    const restored = Math.min(amount, Math.max(0, this.maxHp - this.hp));
    this.hp += restored;
    if (amount > restored && this.resonant.includes('blood'))
      this.shield = Math.min(30, Math.max(this.shield, 0) + (amount - restored));
    return restored;
  }

  // ---------------------------------------------------------------- the expedition

  private haulTaken(region: number): number {
    let sum = 0;
    for (let room = 0; room < TRIP_ROOMS; room++)
      sum += (HAUL_BY_ROOM[room + 1]! - HAUL_BY_ROOM[room]!) * (this.taken.get(`${region}:${room}`) ?? 0);
    return Math.round(sum * 100) / 100;
  }

  private tripView(): CaveTripView | null {
    const [journey, task] = [this.journey, this.task];
    if (!journey || !task) return null;
    const s = journey.state;
    return {
      region: s.region,
      room: s.room,
      ...(s.depth ? { depth: s.depth } : {}),
      kind: s.door.kind,
      ...(s.door.goal ? { goal: s.door.goal } : {}),
      ...(s.door.twist ? { twist: s.door.twist } : {}),
      layoutFloor: s.layoutFloor,
      task: this.taskView(task),
      doors: this.doors,
      gems: s.gems,
      resonant: this.resonant,
      bag: s.bag,
      carry: s.carry,
      things: this.tricks.things,
      tide: this.tricks.tide,
      wrath: this.wrath.view,
      ...(this.puzzle ? { puzzle: this.puzzle.view(Date.now()) } : {}),
      ...(this.together && this.votes.size
        ? { votes: Object.fromEntries(this.votes), voteUntil: this.voteUntil }
        : {}),
      offer: journey.offer,
      core: task.core && !this.open ? task.core : null,
      ...(task.altar && !this.open
        ? { altar: { x: task.altar.x, y: task.altar.y, done: Math.min(1, task.altar.ms / ALTAR.ms) } }
        : {}),
      shield: Math.round(this.shield),
      surging: this.brimming,
      burstCost: burstCost(this.temper),
      dish: s.dish ?? null,
      omen: s.omen ?? null,
      sky: s.sky ?? null,
      ...(s.week ? { week: { startedAt: s.week.startedAt, ms: s.week.ms, damage: this.weaponDamage } } : {}),
    };
  }

  protected taskView(task: RoomTask): CaveTripView['task'] {
    const left = this.ores.filter((o) => o.hp > 0).length;
    if (task.kind === 'mine' && left)
      return {
        text: 'Đào quặng, coi chừng đá rơi',
        done: true,
        now: this.ores.length - left,
        of: this.ores.length,
      };
    if (this.puzzle && !this.puzzle.solved) {
      const { title, now, of } = this.puzzle.view(Date.now());
      return { text: title, done: false, ...(of ? { now, of } : {}) };
    }
    if (this.open)
      return {
        text:
          this.chest && !this.chest.opened
            ? 'Mở rương'
            : task.kind === 'boss'
              ? 'Gọi thang máy'
              : task.uses > this.who.used && this.layout.shrinePos
                ? ROOM_KINDS[task.kind].name
                : 'Chọn cửa đi tiếp',
        done: true,
      };
    if (task.kind === 'boss')
      return { text: GUARDIAN_TRICKS[(this.journey?.state.region ?? 1) - 1]!, done: false };
    if (task.kind === 'elite') return { text: 'Hạ tinh anh', done: false, now: task.killed, of: task.total };
    const text = GOALS[task.goal ?? 'waves'].text;
    if (task.goal === 'nests') {
      const nests = this.enemies.filter((e) => e.kind === 'nest');
      return { text, done: false, now: nests.filter((e) => e.hp <= 0).length, of: 3 };
    }
    if (task.altar) return { text, done: false, now: Math.floor((task.altar.ms / ALTAR.ms) * 100), of: 100 };
    if (task.goal === 'guard' || task.goal === 'thief') return { text, done: false, until: task.until };
    return { text, done: false, now: task.killed, of: task.total };
  }

  /** Writes down where the expedition stands, all at once with whatever has just been sent up. */
  protected keep(bank?: { id: string; bag: CaveBag | { lore: CaveLorePage } | { weekly: CaveWeekRun } }) {
    const redis = getDeps()?.redis;
    if (typeof redis?.multi !== 'function') return;
    const id = this.userId;
    const haul = `cave:haul:${id}:${this.dailyDateKey || getBienHoaDateKey()}`;
    const all = redis.multi();
    if (this.taken.size)
      all
        .hset(haul, Object.fromEntries([...this.taken].map(([k, v]) => [k, String(v)])))
        .expire(haul, 86_400 * 2);
    if (bank) all.hset(`cave:bank:${id}`, bank.id, JSON.stringify(bank.bag));
    if (this.journey) {
      Object.assign(this.journey.state, { hp: this.hp, energy: Math.round(this.combat.energy) });
      const paper = JSON.stringify({ ...this.journey.toJSON(), at: Date.now() });
      all.set(`cave:trip:${id}`, paper, 'EX', TRIP_KEPT_SECONDS);
    } else all.del(`cave:trip:${id}`);
    void all.exec().catch(() => undefined);
  }

  /** Sends a bag up. It is remembered until the account has it. */
  protected sendUp(bag: CaveBag, tripId: string, sent: number) {
    if (bagEmpty(bag)) return this.keep();
    const requestId = `trip:${tripId}:${sent}`;
    this.pendingLoot.push({ requestId, action: 'bank', bank: bag });
    this.keep({ id: requestId, bag });
    void this.flushLoot();
  }

  /** Sends a page up for the book. Kept, like a bag, until the account has it. */
  protected writeDown(cleared?: number) {
    const journey = this.journey;
    if (!journey) return;
    const { state, found } = journey;
    for (const g of state.gems) journey.meet('gems', g.id);
    if (!cleared && !found.gems.length && !found.foes.length && !found.reactions.length) return;
    const lore: CaveLorePage = {
      ...structuredClone(found),
      ...(cleared ? { cleared } : {}),
      ...(cleared && state.depth ? { depth: state.depth } : {}),
    };
    const requestId = `lore:${state.id}:${cleared ? `${state.region}` : 'end'}`;
    this.pendingLoot.push({ requestId, action: 'lore', lore });
    this.keep({ id: requestId, bag: { lore } });
    void this.flushLoot();
  }

  private startTrip(client: Client, region: number, element: unknown, wanted: unknown = 0) {
    const p = this.state.players.get(client.sessionId);
    if (!p?.connected || !this.account || this.journey || this.floor !== 0) return;
    if (this.explorers.size > 1 && this.userId !== this.hostId)
      return this.notice(client, 'Chủ trại sẽ chọn vùng rồi cả đội cùng xuống.');
    const out = this.team.filter((e) => e.account && this.playerOf(e)?.connected);
    const closed = out.find((e) => !regionOpen(region, e.account!.highestFloor));
    if (closed) {
      this.notice(
        client,
        closed === this.who
          ? 'Vùng này chưa mở. Hãy hạ kẻ canh thang máy của vùng trước.'
          : `${this.playerOf(closed)!.name} chưa mở vùng này. Cả đội xuống theo người có tầng thấp nhất.`,
      );
      return;
    }
    const depth = typeof wanted === 'number' ? wanted : 0;
    const shallow = out.find(
      (e) => !abyssOpen(e.account!.arts ?? NO_ARTS, region, depth, e.account!.highestFloor),
    );
    if (shallow) {
      this.notice(
        client,
        shallow === this.who
          ? 'Bậc Vực này chưa mở. Hãy hạ trùm ở bậc trước.'
          : `${this.playerOf(shallow)!.name} chưa mở bậc Vực này.`,
      );
      return;
    }
    const today = getBienHoaDateKey();
    for (const e of this.team)
      if (e.dailyDateKey !== today) {
        e.dailyDateKey = today;
        e.taken.clear();
      }
    const wished = GEM_ELEMENT_IDS.includes(element as GemElement) ? (element as GemElement) : 'fire';
    const host = this.who;
    for (const who of out)
      this.as(who, () => {
        const account = who.account!;
        const kind = who === host ? wished : (this.arm.kind ?? wished);
        const id = randomUUID();
        const dish = caveDish(account.meal)?.id ?? null;
        who.journey = Journey.begin(id, region, kind, who.taken, () => this.rng(), {
          dish,
          omen: omenOf(today).id,
          sky: this.sky,
          ...(depth ? { depth } : {}),
        });
        if (dish) {
          account.meal = null;
          this.pendingLoot.push({ requestId: `eat:${id}`, action: 'eat' });
          void this.flushLoot();
        }
        this.hp = this.maxHp;
        this.combat.fresh(who.journey.state.energy);
      });
    // Nobody comes in half way.
    if (this.together) void this.lock();
    this.sayWhoIsHere();
    this.enterRoom();
  }

  /** The same way for everybody, all alone and against the clock. */
  private startWeek(client: Client) {
    const p = this.state.players.get(client.sessionId);
    if (!p?.connected || !this.account || this.journey || this.floor !== 0) return;
    if (this.explorers.size > 1)
      return this.notice(client, 'Thử thách tuần đi một mình. Hẹn bạn bè chuyến sau.');
    if (this.account.highestFloor < WEEK_FROM_FLOOR)
      return this.notice(client, 'Hạ kẻ canh thang máy của vùng 1 trước đã.');
    this.journey = Journey.challenge(randomUUID(), Date.now(), this.taken, () => this.rng());
    this.hp = this.maxHp;
    this.combat.fresh(this.journey.state.energy);
    this.sayWhoIsHere();
    this.enterRoom();
  }

  /** The guardian lies there: the clock stops, and the time goes on the board. */
  private stopTheClock(now: number) {
    const { journey } = this;
    const week = journey?.state.week;
    if (!week || week.ms !== null) return;
    week.ms = Math.max(1, now - week.startedAt);
    const weekly = { week: week.key, ms: week.ms, weapon: this.account?.weapon ?? 'training' };
    const requestId = `week:${journey!.state.id}`;
    this.pendingLoot.push({ requestId, action: 'weekly', weekly });
    this.keep({ id: requestId, bag: { weekly } });
    void this.flushLoot();
  }

  /** Everything that belongs to one room only. */
  protected forgetRoom() {
    for (const who of this.team) who.forgetRoom();
    this.thrown.clear();
    this.enemyDots.clear();
    this.venom.clear();
    this.struckBy.clear();
    this.projectiles = [];
    this.tempHazards = [];
    this.pendingVolatile = [];
    this.enemyAi.clear();
    this.rimed.clear();
    this.reactedAt.clear();
    this.votes.clear();
    this.tricks.clear();
    this.wrath.view = null;
    this.puzzle = null;
    this.fallsUntil = 0;
    this.enemies = [];
    this.ores = [];
    this.doors = [];
    this.chest = null;
    this.open = false;
    this.task = null;
  }

  private standAtSpawn() {
    this.team.forEach((who, i) =>
      this.as(who, () => {
        const p = this.me;
        if (!p) return;
        // Side by side, not in one another's shoes.
        const at = this.freeNear(this.layout.spawn.x, this.layout.spawn.y + [0, 40, -40, 80][i % 4]!);
        p.x = i ? at.x : this.layout.spawn.x;
        p.y = i ? at.y : this.layout.spawn.y;
        this.nextAction = Date.now() + 600;
        this.effect({ kind: 'portal', x: p.x, y: p.y, color: this.layout.biome.palette.accentHex });
      }),
    );
    this.snapshot();
  }

  protected enterCamp() {
    this.forgetRoom();
    this.floor = 0;
    this.layout = caveFloorLayout(0);
    this.forAll(() => {
      this.shield = 0;
      this.comboCount = 0;
      this.comboExpiresAt = 0;
      this.hp = this.maxHp;
      this.combat.energy = 100;
      if (this.me) this.me.sitting = false;
    });
    this.state.label = this.layout.title;
    if (this.locked && this.hostIsHere) void this.unlock();
    this.sayWhoIsHere();
    this.standAtSpawn();
  }

  private enterRoom() {
    this.alike('room', () => this.setUpRoom());
  }
  private setUpRoom() {
    const { lead } = this;
    const { journey } = lead;
    if (!journey || !this.playerOf(lead)) return;
    this.who = lead;
    const many = this.team.filter((e) => e.journey).length;
    const now = Date.now();
    this.forgetRoom();
    const { region, room, door, layoutFloor } = journey.state;
    this.floor = journey.floor;
    this.layout = caveFloorLayout(layoutFloor);
    // Nothing hurts where one comes to catch one's breath.
    if (door.kind === 'rest' || door.kind === 'trader' || door.kind === 'mystery')
      this.layout = { ...this.layout, hazards: this.layout.hazards.filter((h) => !h.damagePerTick) };
    this.state.label = `${this.layout.biome.name}${this.depth ? ` · Vực ${this.depth}` : ''} · Phòng ${room + 1}/${TRIP_ROOMS}`;
    const waves = roomFoes(region, room, door, () => this.rng(), this.depth);
    for (const foe of waves.flat()) this.underTheOmen(foe, many);
    const planned = waves.flat().filter((e) => e.kind !== 'nest');
    const middle = { x: 604, y: 408 };
    const core =
      door.goal === 'guard'
        ? (() => {
            const hurts = planned.reduce((a, e) => a + (e.damage ?? 8), 0) / planned.length;
            const hp = Math.round(hurts * 24);
            return { ...(caveSpots(this.layout, 1, [], 0, true)[0] ?? middle), hp, maxHp: hp };
          })()
        : null;
    this.task = {
      kind: door.kind,
      ...(door.goal ? { goal: door.goal } : {}),
      waves,
      total: planned.length,
      killed: 0,
      until: now + (door.goal === 'thief' ? THIEF_SECONDS : GUARD_SECONDS) * 1000,
      nextAt: now + 7000,
      escaped: false,
      core,
      altar:
        door.goal === 'altar' ? { ...(caveSpots(this.layout, 1, [], 0, true)[0] ?? middle), ms: 0 } : null,
      repeated: journey.repeated,
      uses: door.kind === 'trader' ? 3 : door.kind === 'rest' || door.kind === 'mystery' ? 1 : 0,
    };
    for (const e of this.team) if (e.journey) Object.assign(e, { repeated: e.journey.repeated, used: 0 });
    this.keeperSafeUntil = door.kind === 'boss' ? now + ENTRANCE_MS : 0;
    const spot = this.layout.chestPos ?? { x: 964, y: 192 };
    this.chest = { ...caveFloorChest(this.floor), ...spot, id: `chest-${region}-${room}` };
    if (door.kind === 'mine')
      this.ores = CAVE_ORE_SPOTS.map((at, i) => ({
        id: `ore-${i}`,
        resource: this.layout.biome.primaryResource,
        x: at.x,
        y: at.y,
        hp: 3,
      }));
    this.tricks.enter(
      door.kind,
      [
        this.chest,
        ...(core ? [core] : []),
        ...(this.task.altar ? [this.task.altar] : []),
        ...(this.layout.shrinePos ? [this.layout.shrinePos] : []),
      ],
      now,
      door.twist === 'charged' ? 5 : 0,
    );
    if (door.kind === 'boss') this.wrath.enter(now);
    if (door.kind === 'puzzle') {
      this.puzzle = new CavePuzzle(
        {
          region,
          here: () => this.fit.map((e) => ({ sid: e.sessionId, ...spotOf(this.playerOf(e)!) })),
          rng: () => this.rng(),
          effect: (effect) => this.effect(effect),
          sting: () => {
            const p = this.me;
            const hurts = Math.min(5 + region, this.hp - 1);
            if (p && hurts > 0)
              this.applyPlayerDamage(p, hurts, Date.now(), 'hazard_tick', 'Sai rồi', 0xf87171);
          },
        },
        now,
      );
      this.tricks.things = this.puzzle.pieces;
    }
    const first = this.task.waves.shift();
    if (first) this.sendIn(first, now + 700);
    else this.openRoom(now);
    this.standAtSpawn();
    this.forAll((who) => who.journey && this.keep());
  }

  /** What the day does to those who live here. */
  private underTheOmen(foe: CaveEnemy, many = this.team.filter((e) => e.journey).length) {
    let { foeHp, foeDamage, foeSpeed } = this.mods;
    const { twist } = this.lead.journey!.state.door;
    if (twist === 'rich') foeDamage *= 1.2;
    if (twist === 'swift') foeSpeed *= 1.25;
    const rule = abyssRule(this.depth);
    if (rule) {
      const even = abyssEven(this.lead.journey!.state.region, foe.keeper);
      foeHp *= rule.foeHp * even.hp;
      foeDamage *= rule.foeDamage * even.damage;
    }
    foe.maxHp = Math.max(1, Math.round(foe.maxHp * foeHp * (1 + PARTY_HEALTH * (Math.max(1, many) - 1))));
    foe.hp = foe.maxHp;
    if (foe.damage) foe.damage = Math.max(1, Math.round(foe.damage * foeDamage));
    if (foe.speed) foe.speed = Math.round(foe.speed * foeSpeed);
  }

  /** Lets a wave in, away from the traveller and from what stands in the room. */
  protected sendIn(foes: CaveEnemy[], now: number) {
    this.enemies = this.enemies.filter((e) => e.hp > 0 || e.kind === 'nest');
    const taken = [
      ...this.enemies,
      ...(this.chest ? [this.chest] : []),
      ...(this.layout.shrinePos ? [this.layout.shrinePos] : []),
      ...(this.task?.core ? [this.task.core] : []),
      ...(this.task?.altar ? [this.task.altar] : []),
    ];
    const great = Boolean(foes[0]?.keeper);
    const spots = caveSpots(this.layout, foes.length + 5, taken, Math.floor(this.rng() * 18), great);
    const here = this.fit.map((e) => this.playerOf(e)!);
    const close = (at: Spot) => Number(here.some((p) => near(at, p)));
    if (!great) spots.sort((a, b) => close(a) - close(b));
    foes.forEach((foe, i) => {
      Object.assign(foe, spots[i]);
      foe.nextAttack = now + 900;
      this.enemies.push(foe);
      if (this.task && this.task.killed > 0)
        this.effect({ kind: 'enemy_blink', x: foe.x, y: foe.y, fromX: foe.x, fromY: foe.y, color: 0xa855f7 });
    });
  }

  /** The seal opens while somebody stands on it, faster for two, and closes slowly behind whoever leaves. */
  private openSeal(ms: number) {
    const altar = this.task?.altar;
    if (!altar || this.open) return;
    const on = this.fit.filter((e) => {
      const p = this.playerOf(e)!;
      return Math.hypot(p.x - altar.x, (p.y - altar.y) / 0.62) <= ALTAR.radius;
    }).length;
    altar.ms = Math.max(0, altar.ms + ms * (on ? 1 + 0.35 * (on - 1) : -ALTAR.fades));
  }

  /** Looks after whatever a room does by itself, and opens it when it is done. */
  protected runTask(now: number): boolean {
    const [task, journey] = [this.task, this.journey];
    if (!task || !journey) return false;
    const { region, room } = journey.state;
    if (this.open) {
      // The roof of the mine comes down on whoever stays to dig.
      if (
        task.kind !== 'mine' ||
        this.fit.every((e) => e.journey!.offer) ||
        now < task.nextAt ||
        !this.ores.some((o) => o.hp > 0)
      )
        return false;
      task.nextAt = now + Math.max(900, 2600 - (task.killed += 1) * 90);
      const damage = 6 + region * 2;
      const { fit } = this;
      const under = this.playerOf(fit.length > 1 ? fit[Math.floor(this.rng() * fit.length)]! : this.who)!;
      for (const [dx, dy] of [
        [0, 0],
        [(this.rng() - 0.5) * 260, (this.rng() - 0.5) * 200],
      ] as const) {
        const at = { x: under.x + dx, y: under.y + dy, radius: 58, damage };
        this.pendingVolatile.push({ ...at, detonateAt: now + 900 });
        this.effect({ kind: 'volatile_burst', ...at, damage: 0, label: 'ĐÁ RƠI!', color: 0xc08a4a });
      }
      return true;
    }
    const alive = this.enemies.filter((e) => e.hp > 0);
    const foes = alive.filter((e) => e.kind !== 'nest');
    if (task.goal === 'nests') {
      const nests = alive.filter((e) => e.kind === 'nest');
      if (nests.length && now >= task.nextAt) {
        task.nextAt = now + 6500;
        for (const nest of nests.slice(0, Math.max(0, 6 - foes.length))) {
          const young = nestling(region, room, `brood-${this.nextId++}`, () => this.rng());
          this.underTheOmen(young);
          Object.assign(young, caveSpots(this.layout, 1, alive, this.nextId)[0], { nextAttack: now + 900 });
          this.enemies.push(young);
          this.effect({
            kind: 'enemy_blink',
            x: young.x,
            y: young.y,
            fromX: nest.x,
            fromY: nest.y,
            color: 0xa855f7,
          });
        }
        return true;
      }
      if (!alive.length) this.openRoom(now);
      return !alive.length;
    }
    if (task.goal === 'thief') {
      const thief = foes.find((e) => e.thief);
      if (thief && now >= task.until) {
        task.escaped = true;
        thief.hp = 0;
        this.effect({
          kind: 'enemy_blink',
          x: thief.x,
          y: thief.y,
          fromX: thief.x,
          fromY: thief.y,
          color: 0xa855f7,
        });
        this.broadcast('notice', { kind: 'info', text: 'Kẻ trộm đã chuồn mất cùng túi ngọc.' });
        return true;
      }
    }
    if (task.goal === 'guard' && task.core && (now >= task.until || task.core.hp <= 0)) {
      if (task.core.hp > 0) for (const e of foes) e.hp = 0;
      else {
        this.broadcast('notice', { kind: 'warning', text: 'Khối ngọc đã vỡ. Hạ nốt quái để qua phòng.' });
        task.goal = undefined;
        for (const e of [...foes, ...task.waves.flat()]) e.seeks = false;
        task.core = null;
        return true;
      }
      task.waves = [];
      this.openRoom(now);
      return true;
    }
    if (task.altar) {
      if (task.altar.ms >= ALTAR.ms) {
        // The seal is open, and what guarded it has no more business here.
        for (const e of foes) {
          e.hp = 0;
          this.effect({ kind: 'defeat', x: e.x, y: e.y });
        }
        this.effect({
          kind: 'solved',
          x: task.altar.x,
          y: task.altar.y,
          label: 'Ấn đã mở!',
          color: 0x5eead4,
        });
        task.waves = [];
        this.openRoom(now);
        return true;
      }
      // Fewer and fewer come; but as long as the seal is shut, somebody does.
      if (!task.waves.length && !foes.length) {
        const [more] = roomFoes(region, room, { kind: 'hunt', goal: 'waves' }, () => this.rng());
        for (const e of more!) this.underTheOmen(Object.assign(e, { id: `late-${this.nextId++}` }));
        task.waves.push(more!);
        task.nextAt = now + 2500;
        return false;
      }
    }
    const next = task.waves[0];
    if (next && (foes.length <= 1 || ((task.goal === 'guard' || task.altar) && now >= task.nextAt))) {
      task.waves.shift();
      task.nextAt = now + 10_000;
      this.sendIn(next, now);
      return true;
    }
    if (!foes.length && !next && !task.altar) {
      if (now < this.fallsUntil) return false;
      this.openRoom(now);
      return true;
    }
    return false;
  }

  /** The room is done: the chest unlocks, and the doors say what lies behind them. */
  private openRoom(now: number) {
    const [task, journey] = [this.task, this.journey];
    if (!task || !journey || this.open) return;
    this.open = true;
    this.tricks.tide = null;
    this.projectiles = [];
    this.tempHazards = [];
    task.nextAt = now + 6000;
    // A riddle may be left alone; then its chest stays shut.
    if (this.chest) this.chest.unlocked = !this.puzzle || this.puzzle.solved;
    const doors: CaveDoor[] =
      task.kind === 'boss' ? [{ id: 'lift', kind: 'boss' }] : this.lead.journey!.doors();
    const heights = [[416], [300, 532], [232, 416, 600]][doors.length - 1] ?? [416];
    this.doors = doors.map((door, i) => ({ ...door, ...this.freeNear(1132, heights[i]!) }));
    this.forAll((who) => {
      if (!who.journey) return;
      const { state } = who.journey;
      state.rooms++;
      if (state.week) {
        if (task.kind === 'boss') this.stopTheClock(this.fallsUntil ? this.fallsUntil - FALL_MS : now);
      } else if (task.kind === 'boss') this.writeDown(state.region);
      // Whoever still lies there gets up now that it is quiet.
      if (this.hp <= 0 && this.together) this.getUp(0.3);
      const at = this.me;
      const mend = this.gem('mend');
      if (mend && at && state.room > 0) {
        const healed = this.healPlayer(mend);
        if (healed)
          this.effect({
            kind: 'potion',
            x: at.x,
            y: at.y,
            amount: healed,
            label: `+${healed} HP`,
            color: 0xfb7185,
          });
      }
      // Every second room is the last one of its floor.
      if (
        !state.week &&
        (state.room % 2 === 1 || task.kind === 'boss') &&
        this.floor > (this.account?.highestFloor ?? 0)
      ) {
        this.pendingProgressFloor = Math.max(this.pendingProgressFloor, this.floor);
        void this.flushLoot();
      }
    });
    for (const d of this.doors)
      this.effect({ kind: 'portal', x: d.x, y: d.y, color: ROOM_KINDS[d.kind].color });
  }

  /** Back on their feet, with a part of their health. */
  protected getUp(share: number) {
    const p = this.me;
    this.hp = Math.max(1, Math.round(this.maxHp * share));
    this.who.helped = 0;
    this.dodgeInvulnUntil = Date.now() + 1500;
    if (!p) return;
    p.sitting = false;
    this.effect({ kind: 'ward', x: p.x, y: p.y, label: 'Đứng dậy!', color: 0x4ade80 });
  }

  /** Those who have fallen while others still stand, and those who help them. True when something changed. */
  protected lookAfterTheFallen(dt: number): boolean {
    let any = false;
    const fit = this.fit;
    for (const who of this.team) {
      const p = this.playerOf(who);
      if (!who.journey || who.hp > 0 || !p) continue;
      p.sitting = true;
      const helper = fit.some((e) => {
        const at = this.playerOf(e)!;
        return Math.hypot(at.x - p.x, at.y - p.y) <= REVIVE_NEAR;
      });
      const before = who.helped;
      who.helped = helper ? who.helped + dt : Math.max(0, who.helped - dt * 2);
      any ||= before !== who.helped;
      if (who.helped >= REVIVE_MS) this.as(who, () => this.getUp(0.4));
    }
    return any;
  }

  protected freeNear(x: number, y: number): Spot {
    for (let far = 0; far < 200; far += 14)
      for (const [dx, dy] of [
        [0, 0],
        [0, -far],
        [0, far],
        [-far, 0],
      ] as const)
        if (
          [-18, 0, 18].every(
            (a) =>
              isWalkable(x + dx + a, y + dy, this.layout.blockers) &&
              isWalkable(x + dx, y + dy + a, this.layout.blockers),
          )
        )
          return { x: x + dx, y: y + dy };
    return { x, y };
  }

  protected gainEssence(amount: number, x: number, y: number) {
    const n =
      this.journey?.addEssence(
        amount *
          this.mods.essence *
          abyssEssence(this.depth) *
          (1 + this.gem('vein') / 100) *
          (this.journey.state.door.twist === 'rich' ? 1.5 : 1),
      ) ?? 0;
    if (n > 0) this.ownEffect({ kind: 'loot', x, y, amount: n, label: 'Tinh Túy Ngọc', color: 0xe9d5ff });
  }

  /** Puts part of the room's haul into the bag, where everybody can see it. */
  protected earn(share: number, x: number, y: number) {
    const got = this.journey?.earn(share) ?? {};
    let i = 0;
    for (const r of CAVE_RESOURCES) {
      const n = got[r.id];
      if (n) this.ownEffect({ kind: 'loot', x: x + i++ * 22, y, amount: n, label: r.name, color: r.color });
    }
  }

  private openChest() {
    this.alike('chest', () => this.giveOut());
  }
  private giveOut() {
    const [task, journey, chest] = [this.task, this.journey, this.chest];
    if (!task || !journey || !chest || chest.opened) return;
    chest.opened = true;
    this.effect({
      kind: 'chest_open',
      x: chest.x,
      y: chest.y,
      label: 'Mở rương!',
      color: chest.tier === 'void' ? 0xc084fc : chest.tier === 'gold' ? 0xfbbf24 : 0x5eead4,
    });
    const { region } = journey.state;
    const guarded =
      task.core && task.goal === 'guard' ? Math.round((region * 2 * task.core.hp) / task.core.maxHp) : 0;
    const caught = task.goal === 'thief' && !task.escaped ? region * 2 : 0;
    this.forAll((who) => {
      const own = who.journey;
      if (!own) return;
      this.earn(1, chest.x, chest.y);
      this.gainEssence(own.essenceHere(who.repeated) + guarded + caught, chest.x, chest.y);
      const weapon = this.arm;
      // After its last guardian the challenge has nothing more to give.
      if (own.state.week && task.kind === 'boss') return;
      if (task.kind === 'boss') {
        this.givePotion();
        own.offerGems(weapon, 3, 2);
      } else if (task.kind === 'elite' || task.kind === 'puzzle') own.offerGems(weapon, 3, 2);
      else if (task.kind === 'hunt')
        own.offerGems(
          weapon,
          task.escaped || (!task.goal && !task.core) ? 2 : own.state.door.twist === 'swift' ? 4 : 3,
        );
    });
  }

  /** Whoever was dug out sits by the fire until tomorrow. */
  private rescued() {
    this.who.miner = true;
    const redis = getDeps()?.redis;
    if (typeof redis?.set === 'function')
      void Promise.resolve(redis.set(`cave:miner:${this.userId}`, getBienHoaDateKey(), 'EX', 86_400)).catch(
        () => undefined,
      );
  }

  private givePotion() {
    const { week } = this;
    if (week) {
      week.flasks++;
      return;
    }
    this.pendingLoot.push({
      requestId: `flask:${randomUUID()}`,
      action: 'loot',
      item: 'potion',
      quantity: 1,
    });
    void this.flushLoot();
  }

  /** Takes what is offered. */
  private pick(client: Client, offer: string, option: string) {
    const p = this.state.players.get(client.sessionId);
    const journey = this.journey;
    if (!p?.connected || !journey || !this.task || this.hp <= 0) return;
    const kind = journey.offer?.kind;
    const most = this.maxHp;
    journey.state.hp = this.hp;
    const done = journey.choose(offer, option, this.arm);
    if (!done) return;
    if (kind === 'rest' || kind === 'mystery' || (kind === 'trader' && option !== 'leave')) this.who.used++;
    // A bigger heart comes full.
    if (this.maxHp > most) this.hp += this.maxHp - most;
    this.hp = Math.min(this.hp, this.maxHp);
    if (done.heal) this.healPlayer(Math.round(this.maxHp * done.heal * this.mods.heal * this.waters));
    if (done.hurt) this.hp = Math.max(1, this.hp - done.hurt);
    if (done.potion) this.givePotion();
    if (done.saved) this.rescued();
    this.effect({ kind: 'gem', x: p.x, y: p.y, label: done.text, color: 0xe9d5ff });
    if (done.lift) {
      this.who.lift = done.lift;
      if (!this.votes.size) this.voteUntil = Date.now() + VOTE_MS * 2;
      this.votes.set(this.who.sessionId, 'lift');
      this.ride();
      return;
    }
    this.snapshot();
  }

  /** How deep the lift goes on: as deep as so far, or as deep as all of them have opened the next region. */
  private get depthBelow(): number {
    const next = (this.lead.journey?.state.region ?? 0) + 1;
    const open = this.team.flatMap((e) =>
      e.journey ? [((e.account?.arts ?? NO_ARTS).depth[next] ?? 0) + 1] : [],
    );
    return Math.min(this.depth, ...open);
  }

  /** The lift leaves when everybody has said where to, or has thought about it for too long. */
  private ride() {
    const out = this.team.filter((e) => e.journey);
    const waits = out.some((e) => !e.lift && this.playerOf(e)?.connected);
    if (waits && Date.now() < this.voteUntil) return this.snapshot();
    // Each as they like. Whoever said nothing goes safely home.
    const down = out.filter((e) => e.lift === 'send' || e.lift === 'carry');
    const up = out.filter((e) => !down.includes(e));
    this.votes.clear();
    const [first] = down;
    const depth = this.depthBelow;
    for (const who of down)
      this.as(who, () => {
        const own = who.journey!;
        const bag = own.descend(who.lift === 'carry', depth);
        if (who !== first) own.follow(first!.journey!.state);
        if (bag) this.sendUp(bag, own.state.id, own.state.sent);
        this.healPlayer(Math.round(this.maxHp * 0.3));
      });
    if (up.length) this.settleAll(up, 'home');
    if (down.length) this.enterRoom();
  }

  /** Through a door: the one most of them want; when they cannot agree, the host's. */
  private goThrough({ id, kind, goal, twist }: CaveDoor) {
    const { lead } = this;
    // What the door is, without where it stood.
    const door: CaveDoor = { id, kind, ...(goal ? { goal } : {}), ...(twist ? { twist } : {}) };
    this.forAll((who) => {
      if (!who.journey?.owed) return;
      const text = who.journey.takeFirst(this.as(who, () => this.arm));
      const client = this.clientOf(who);
      if (text && client) this.notice(client, `Cả đội đi tiếp khi bạn chưa chọn ngọc. ${text}.`);
    });
    this.alike('way', () => lead.journey!.through(door));
    for (const e of this.team) if (e !== lead) e.journey?.follow(lead.journey!.state);
    this.votes.clear();
    this.enterRoom();
  }
  private countVotes(now: number): boolean {
    if (!this.votes.size || !this.open) return false;
    if (this.doors[0]?.id === 'lift') {
      if (now < this.voteUntil) return false;
      this.ride();
      return true;
    }
    const voters = this.fit;
    if (now < this.voteUntil && voters.some((e) => !this.votes.has(e.sessionId))) return false;
    const count = new Map<string, number>();
    for (const id of this.votes.values()) count.set(id, (count.get(id) ?? 0) + 1);
    const most = Math.max(...count.values());
    const said = this.votes.get(this.lead.sessionId);
    const id = said && count.get(said) === most ? said : [...count].find(([, much]) => much === most)![0];
    const door = this.doors.find((d) => d.id === id);
    if (!door) return false;
    this.goThrough(door);
    return true;
  }

  /** How it ends for whoever has had enough: between rooms it costs less, but not whoever lies there. */
  private get quits(): TripEnd {
    return this.open && this.hp > 0 ? 'leave' : 'fall';
  }

  /** The end of an expedition, however it came. */
  private settle(
    end: TripEnd,
    client: Client | undefined = this.clientOf(this.who),
    to: 'camp' | 'town' = 'camp',
  ) {
    const { who } = this;
    const summary = this.closeBook(end);
    if (summary) this.bringBack([{ who, client, summary }], to);
  }
  /** For several at once: they stay together. */
  private settleAll(all: readonly Explorer[], end: TripEnd) {
    const back = all.flatMap((who) => {
      const summary = this.as(who, () => this.closeBook(end));
      return summary ? [{ who, client: this.clientOf(who), summary }] : [];
    });
    this.bringBack(back, 'camp');
  }

  protected closeBook(end: TripEnd): CaveSummary | null {
    const journey = this.journey;
    if (!journey) return null;
    this.writeDown();
    const { kept, lost } = journey.finish(end);
    const { state } = journey;
    const gaveUp = end === 'fall' && this.hp > 0;
    this.journey = null;
    this.sendUp(kept, state.id, state.sent + 1);
    return {
      end,
      region: state.region,
      ...(state.depth ? { depth: state.depth } : {}),
      rooms: state.rooms,
      kept,
      lost,
      gems: state.gems,
      best: state.best,
      ...(gaveUp ? { gaveUp } : {}),
      ...(state.week ? { week: { ms: state.week.ms } } : {}),
    };
  }

  private bringBack(
    back: readonly { who: Explorer; client: Client | undefined; summary: CaveSummary }[],
    to: 'camp' | 'town',
  ) {
    const others = this.team.some((e) => e.journey);
    if (!others) this.enterCamp();
    const redis = getDeps()?.redis;
    for (const { who, client, summary } of back) {
      who.leaving = others;
      // While others go on, or where the host has left, everybody has a camp of their own to go to.
      if (to === 'town' || (!others && this.hostIsHere)) client?.send('cave:summary', summary);
      else
        void Promise.resolve(redis?.set?.(`cave:entry:${who.userId}`, '1', 'EX', 30))
          .catch(() => undefined)
          .then(() => client?.send('cave:camp', summary));
    }
  }

  // ---------------------------------------------------------------- energy and gems

  private gainEnergy(amount: number) {
    const siphon = getCaveWeapon(this.account?.weapon ?? 'training').passiveKind === 'mana_siphon' ? 1.4 : 1;
    this.combat.energy = Math.min(100, this.combat.energy + amount * siphon * this.mods.energy);
  }

  /**
   * A weapon without a secret technique has nothing to pour its energy into. Its master gives their best as long as all of
   * it is there, and none of it is spent.
   */
  private get brimming(): boolean {
    return (
      Boolean(this.account) &&
      !this.soul &&
      this.combat.energy >= burstCost(this.temper) &&
      !swordStyle(getCaveWeapon(this.account!.weapon).swordItemId)?.secret
    );
  }

  /** What the gems have to add to it comes with a heavy blow, every now and then. */
  private brim(p: Spot, struck: readonly CaveEnemy[], now: number) {
    if (now < this.surgeReadyAt) return;
    this.surgeReadyAt = now + SURGE.rests;
    this.effect({
      kind: 'surge',
      x: p.x,
      y: p.y,
      label: 'KHÍ THỊNH!',
      color: getCaveWeapon(this.account!.weapon).color,
    });
    this.pour(p, struck, 2, now);
  }

  // ---------------------------------------------------------------- souls

  /** Turns into the soul that was chosen: all inner energy goes into it, and for a moment nobody can touch them. */
  private change(client: Client) {
    const p = this.state.players.get(client.sessionId);
    const now = Date.now();
    const { who } = this;
    const id = this.arts.soul;
    if (!p?.connected || !id || !this.account || this.floor === 0 || this.hp <= 0 || who.changed) return;
    if (now < who.soulReadyAt || this.combat.energy < burstCost(this.temper)) return;
    if (this.combat.busy || this.dodge || this.journey?.offer) return;
    this.combat.energy = 0;
    who.changed = {
      id,
      until: now + SOUL_TIME.rises + SOUL_TIME.lasts,
      spent: false,
      grand: false,
      ate: false,
      charge: 0,
      mendAt: now,
    };
    this.blows = this.blows.filter((b) => b.from);
    [this.rush, this.drawing, this.chainNext, this.basicComboUntil] = [null, null, 0, 0];
    this.nextAction = now + SOUL_TIME.rises;
    this.dodgeInvulnUntil = Math.max(this.dodgeInvulnUntil, now + SOUL_TIME.rises + 200);
    this.dress(who);
    this.effect({ kind: 'soul', soul: id, x: p.x, y: p.y, color: SOULS[id].color, label: SOULS[id].name });
    // The wings open, and whoever stands close feels it.
    this.blows.push({
      at: now + SOUL_ARRIVES.lands[0]!,
      // The seraph leaves feathers in them; the others have something in hand to begin with.
      hit: SOULS[id].leap.sticks
        ? SOUL_ARRIVES
        : { ...SOUL_ARRIVES, sticks: undefined, fills: SOULS[id].gauge.most / 3 },
      last: true,
      foe: null,
      angle: facingAngle(p.dir),
    });
    this.snapshot();
  }

  /** Themselves again: the time is over, or they have fallen. A blow already begun is finished first. */
  private changeBack(now: number) {
    const { who } = this;
    if (!who.changed) return;
    const { id } = who.changed;
    who.changed = null;
    who.soulReadyAt = now + SOUL_TIME.rests;
    who.plumes.clear();
    this.blows = this.blows.filter((b) => b.from);
    this.chainNext = 0;
    this.dress(who);
    const p = this.me;
    if (p) this.effect({ kind: 'soul_end', soul: id, x: p.x, y: p.y, color: SOULS[id].color });
  }

  /** Leaves feathers in somebody. */
  private stick(e: CaveEnemy, n: number) {
    if (e.hp > 0) this.who.plumes.set(e.id, Math.min(PLUMES.most, (this.who.plumes.get(e.id) ?? 0) + n));
  }
  /** Calls every feather back: it tears its way out, and brings a little health along. */
  private recall(p: Spot, now: number) {
    const from: { x: number; y: number; n: number }[] = [];
    for (const [id, n] of this.who.plumes) {
      const e = this.enemies.find((x) => x.id === id && x.hp > 0 && !x.hidden);
      if (e && Math.hypot(e.x - p.x, e.y - p.y) > PLUMES.reach) continue;
      this.who.plumes.delete(id);
      if (!e) continue;
      from.push({ x: Math.round(e.x), y: Math.round(e.y), n });
      this.damageEnemy(e, this.weaponDamage * PLUMES.each * n, { weight: n / 3, sure: n >= PLUMES.most });
      this.tricks.wear(e, n * 4, now);
      this.gainEnergy(n * 0.8);
    }
    if (!from.length) return;
    this.effect({ kind: 'plumes', x: p.x, y: p.y, plumes: from });
    this.healPlayer(Math.min(PLUMES.healsMost, PLUMES.heals * from.reduce((sum, f) => sum + f.n, 0)));
  }
  /** Something goes into the gauge. */
  private fill(amount: number) {
    const { changed, soul } = this.who;
    if (changed && soul) changed.charge = Math.min(soul.gauge.most, changed.charge + amount);
  }
  /** Knows neither where they are nor what they were about to do. The great ones only slow down. */
  private daze(e: CaveEnemy, ms: number, now: number) {
    if (e.hp <= 0 || e.kind === 'nest') return;
    if (e.isBoss || e.keeper) {
      e.statusSlowUntil = Math.max(e.statusSlowUntil ?? 0, now + ms);
      this.tricks.wear(e, Math.min(40, ms / 100), now);
    } else this.stun(e, now + ms);
  }
  /** The hall falls asleep. What is done to it until it wakes up is done once more, by half. */
  private fallAsleep(now: number) {
    this.who.dream = { until: now + DREAM.ms, hurt: new Map() };
    for (const e of this.enemies) if (!e.hidden) this.daze(e, DREAM.ms, now);
  }
  private wakeUp(p: Spot, now: number) {
    const { dream } = this.who;
    if (!dream || now < dream.until) return;
    this.who.dream = null;
    const from: { x: number; y: number; n: number }[] = [];
    for (const e of this.enemies) {
      if (e.hp <= 0 || e.hidden) continue;
      from.push({ x: Math.round(e.x), y: Math.round(e.y), n: 1 });
      this.damageEnemy(e, this.weaponDamage * DREAM.power + (dream.hurt.get(e.id) ?? 0) * DREAM.share, {
        isSplash: true,
        color: SOULS.dream.color,
      });
    }
    this.effect({ kind: 'soul_wake', soul: 'dream', x: p.x, y: p.y, plumes: from });
  }
  /** What a soul does by itself as time goes by. */
  private soulGoesOn(p: Spot, now: number) {
    this.wakeUp(p, now);
    const { changed, soul } = this.who;
    if (!changed || !soul?.mends || now < changed.mendAt) return;
    changed.mendAt = now + 1000;
    const amount = soul.mends;
    for (const mate of this.fit) {
      const at = this.playerOf(mate);
      if (at && Math.hypot(at.x - p.x, at.y - p.y) <= 220) this.as(mate, () => this.healPlayer(amount));
    }
  }
  /** Takes a bite out of themselves, once. */
  private bite(p: PlayerState) {
    const { changed, soul } = this.who;
    if (!changed || changed.ate || !soul?.eats || this.hp >= this.maxHp * soul.eats.below) return;
    changed.ate = true;
    this.hp = Math.min(this.maxHp, Math.max(0, this.hp) + Math.round(this.maxHp * soul.eats.heals));
    this.shield = Math.min(SHIELD_MAX, this.shield + soul.eats.shield);
    this.effect({
      kind: 'soul_eat',
      soul: soul.id,
      x: p.x,
      y: p.y,
      label: 'Cắn một miếng!',
      color: soul.color,
    });
  }

  /** The wings take the blow that would have been the last. */
  private saved(p: PlayerState, now: number) {
    const { soul } = this;
    if (!soul?.saves) return;
    this.changeBack(now);
    this.hp = Math.round(this.maxHp * soul.saves);
    this.dodgeInvulnUntil = Math.max(this.dodgeInvulnUntil, now + 1500);
    this.effect({
      kind: 'soul_save',
      soul: soul.id,
      x: p.x,
      y: p.y,
      label: 'Đôi cánh che chở!',
      color: soul.color,
    });
  }

  /** Has everybody see them as who they are now. */
  private dress(who: Explorer) {
    const p = this.playerOf(who);
    const looks = this.sessionFor(who.sessionId)?.appearance;
    if (!p || !looks) return;
    const { soul } = who;
    const shown = JSON.stringify(
      soul
        ? {
            ...looks,
            soul: soul.id,
            sword: soul.weapon,
            rod: null,
            hat: null,
            face: null,
            back: null,
            extras: [],
          }
        : looks,
    );
    if (p.appearance !== shown) p.appearance = shown;
  }
  override updateAppearance(userId: string, appearance: unknown, statusText?: string) {
    super.updateAppearance(userId, appearance, statusText);
    const who = this.team.find((e) => e.userId === userId);
    if (who?.changed) this.dress(who);
  }

  /** Carries out a technique as soon as there is a hand free for it. */
  private castQueued(now: number): boolean {
    const [wish, p] = [this.queued, this.me];
    if (!wish || !p) return false;
    if (now > wish.until || this.hp <= 0 || !p.connected) {
      this.queued = null;
      return false;
    }
    if (this.dodge || this.rush || now < this.nextAction) return false;
    const { set, form, known } = this.arts;
    Object.assign(this.combat, { set, form, known });
    const input = this.data.get(this.who.sessionId)?.movement.input;
    const moving = input && (input.x !== 0 || input.y !== 0);
    const begun = this.combat.start(wish.skill, p, this.who.sessionId, now, {
      haste: this.haste,
      enemies: this.enemies.filter((e) => !e.hidden),
      heading: moving ? Math.atan2(input.y, input.x) : null,
      onStepStart: (t) => {
        this.dodgeInvulnUntil = Math.max(this.dodgeInvulnUntil, t + 320);
      },
    });
    if (!begun) return false;
    this.queued = null;
    this.nextAction = now + 220;
    this.drawing = null;
    return true;
  }
  /** What a technique does to somebody beside hurting them. */
  private skillHit(enemy: CaveEnemy, damage: number, now: number) {
    this.damageEnemy(enemy, damage);
    this.gainEnergy(3);
    const venom = this.seal(3);
    if (venom && enemy.hp > 0)
      this.venom.set(enemy.id, {
        each: Math.max(1, Math.round((damage * venom) / 300)),
        left: 3,
        at: now + 1000,
        by: this.who,
      });
  }
  private tickVenom(now: number): boolean {
    let any = false;
    for (const [id, v] of this.venom) {
      if (now < v.at) continue;
      const foe = this.enemies.find((e) => e.id === id && e.hp > 0);
      if (!foe || v.left <= 0) {
        this.venom.delete(id);
        continue;
      }
      any = true;
      v.left--;
      v.at = now + 1000;
      this.as(v.by, () => this.damageEnemy(foe, v.each, { isDoT: true, color: 0xa3e635 }));
    }
    return any;
  }

  /** What the kinds in tune add to a secret technique, or to a heavy blow with all energy behind it. */
  private pour(p: Spot, struck: readonly CaveEnemy[], weight: number, now: number) {
    const rush = this.seal(6);
    if (rush) this.combat.hurry(rush / 100, now);
    const own = this.mastery >= MASTERY_BURST ? this.arm.kind : null;
    for (const kind of new Set([...this.resonant, ...(own ? [own] : [])])) {
      if (kind === 'fire') this.lightEmbers(p.x, p.y, 120, 3000, 0.4);
      else if (kind === 'ice') for (const e of struck) this.freeze(e, 1500, now);
      else if (kind === 'thunder')
        for (const e of struck.slice(0, 4)) this.leap(e, 1, this.weaponDamage * 0.6);
      else if (kind === 'blood')
        this.healPlayer(
          Math.min(40, Math.round(this.weaponDamage * weight * 0.15 * Math.max(1, struck.length))),
        );
      else if (kind === 'shadow') {
        this.dodgeCooldownUntil = now;
        this.sureNext = true;
      } else this.shield = Math.min(SHIELD_MAX, this.shield + 30);
    }
  }

  /** Health out of a blow: whatever the blow, only so much in a second. */
  private drink(amount: number, most: number, now: number) {
    if (now - this.drunk.since >= 1000) this.drunk = { since: now, much: 0 };
    const n = Math.min(Math.max(1, Math.round(amount)), most - this.drunk.much);
    if (n <= 0) return;
    this.drunk.much += n;
    this.healPlayer(n);
  }

  private lightEmbers(x: number, y: number, radius: number, ms: number, power: number) {
    if (!isWalkable(x, y, this.layout.blockers)) return;
    const now = Date.now();
    while (this.embers.length >= 8) this.embers.shift();
    this.embers.push({
      id: `ember-${this.nextId++}`,
      x: Math.round(x),
      y: Math.round(y),
      radius,
      until: now + ms,
      next: now + 200,
      damage: this.weaponDamage * power,
    });
  }

  private burnEmbers(now: number): boolean {
    if (!this.embers.length) return false;
    let burnt = false;
    for (const fire of this.embers) {
      if (now < fire.next) continue;
      fire.next = now + 500;
      if (this.tricks.flare(fire, fire.radius * 0.8, now)) burnt = true;
      for (const e of this.enemies)
        if (e.hp > 0 && Math.hypot(e.x - fire.x, e.y - fire.y) <= fire.radius) {
          burnt = true;
          e.statusBurnUntil = Math.max(e.statusBurnUntil ?? 0, now + 1500);
          this.damageEnemy(e, fire.damage, { isSplash: true, color: 0xf97316 });
        }
    }
    const left = this.embers.filter((e) => now < e.until);
    const gone = left.length !== this.embers.length;
    this.embers = left;
    return burnt || gone;
  }

  /** Holds somebody fast. The great ones only slow down. */
  private freeze(e: CaveEnemy, ms: number, now: number) {
    if (e.hp <= 0 || e.kind === 'nest') return;
    if (e.isBoss || e.keeper) {
      e.statusSlowUntil = Math.max(e.statusSlowUntil ?? 0, now + ms * 1.5);
      return;
    }
    e.statusFreezeUntil = now + ms;
    this.stun(e, now + ms);
    this.effect({ kind: 'freeze', x: e.x, y: e.y, label: 'Đông cứng', color: 0x7dd3fc });
  }

  private stun(e: CaveEnemy, until: number) {
    e.windup = 0;
    e.windupDuration = undefined;
    e.skillLabel = undefined;
    e.recoverUntil = Math.max(e.recoverUntil ?? 0, until);
  }

  /** Lightning from one foe to those next to it. */
  private leap(from: CaveEnemy, count: number, damage: number) {
    const close = this.enemies
      .filter((e) => e.id !== from.id && e.hp > 0 && Math.hypot(e.x - from.x, e.y - from.y) <= 190)
      .sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y))
      .slice(0, count);
    if (!close.length) return;
    this.effect({ kind: 'shock', x: from.x, y: from.y, color: 0xfacc15, struck: close.map((e) => e.id) });
    const now = Date.now();
    for (const e of close) {
      this.tricks.flare(e, 40, now);
      const cold = (e.statusSlowUntil ?? 0) > now || (e.statusFreezeUntil ?? 0) > now;
      const burning = (e.statusBurnUntil ?? 0) > now;
      this.damageEnemy(e, damage * (cold && this.reacts('conduct') ? 1.5 : 1), {
        isSplash: true,
        color: 0xfacc15,
      });
      if (!burning || !this.reacts('overload') || !this.reactAgain(e, 'overload', 1500)) continue;
      const blast = Math.round(this.weaponDamage * 0.6);
      this.effect({
        kind: 'decoy_burst',
        x: e.x,
        y: e.y,
        radius: 90,
        damage: blast,
        label: 'NỔ ĐIỆN!',
        color: 0xfacc15,
      });
      for (const other of this.enemies)
        if (other.hp > 0 && Math.hypot(other.x - e.x, other.y - e.y) <= 90)
          this.damageEnemy(other, blast, { isSplash: true, color: 0xfacc15 });
    }
  }

  /** Whether two kinds may act upon one another here again so soon. */
  private reactAgain(e: CaveEnemy, id: ReactionId, rest: number): boolean {
    this.journey?.meet('reactions', id);
    const [key, now] = [`${id}:${e.id}`, Date.now()];
    if (now < (this.reactedAt.get(key) ?? 0)) return false;
    this.reactedAt.set(key, now + rest);
    return true;
  }

  /** What follows from a blow as a whole, whoever it struck. */
  private afterBlow(
    p: Spot,
    hit: SwordHit,
    struck: CaveEnemy[],
    towards: number,
    last: boolean,
    now: number,
  ) {
    if (hit.kind === 'secret') {
      if (last) this.pour(p, struck, hit.power * hit.lands.length, now);
      return;
    }
    this.gainEnergy(ENERGY_BY_WEIGHT * hit.power * (struck.length > 1 ? 1.5 : 1));
    if (hit.kind === 'heavy') {
      if (last && struck[0] && this.reacts('magma'))
        this.lightEmbers(struck[0].x, struck[0].y, 70, 2500, 0.3);
      if (last && this.resonant.includes('earth'))
        for (const e of struck) if (!e.isBoss && !e.keeper && e.kind !== 'nest') this.stun(e, now + 900);
      const quake = this.gem('quake');
      if (quake && last) {
        const damage = Math.round((this.weaponDamage * quake) / 100);
        this.effect({
          kind: 'decoy_burst',
          x: p.x,
          y: p.y,
          radius: 120,
          damage,
          label: 'ĐỊA CHẤN!',
          color: 0xc08a4a,
        });
        this.tricks.flare(p, 110, now);
        for (const e of this.enemies)
          if (e.hp > 0 && Math.hypot(e.x - p.x, e.y - p.y) <= 120)
            this.damageEnemy(e, damage, { isSplash: true, color: 0xc08a4a });
      }
    } else if (hit.step === 3 && last && this.resonant.includes('fire')) {
      this.effect({ kind: 'fire_wave', x: p.x, y: p.y, angle: towards, length: 210, color: 0xf97316 });
      for (const far of [50, 120, 190])
        this.tricks.flare({ x: p.x + Math.cos(towards) * far, y: p.y + Math.sin(towards) * far }, 44, now);
      for (const e of this.enemies)
        if (
          e.hp > 0 &&
          Math.hypot(e.x - p.x, e.y - p.y) <= 210 &&
          angleApart(Math.atan2(e.y - p.y, e.x - p.x), towards) < 0.6
        ) {
          e.statusBurnUntil = Math.max(e.statusBurnUntil ?? 0, now + 2000);
          this.damageEnemy(e, this.weaponDamage * 0.6, { isSplash: true, color: 0xf97316 });
        }
    }
  }

  /** A blow that should have struck went through thin air. */
  private slipAway(p: Spot, now: number) {
    if (this.slipped || now - this.lastDodgeAt > CAVE_DODGE.invulnMs) return;
    this.slipped = true;
    this.gainEnergy(12);
    if (this.reacts('siphon')) this.healPlayer(6);
    this.riposte = this.gem('riposte') > 0;
    this.effect({ kind: 'perfect', x: p.x, y: p.y, label: 'Né đẹp!', color: 0xa78bfa });
    if (this.resonant.includes('shadow'))
      for (const e of this.enemies)
        if (e.hp > 0) e.statusSlowUntil = Math.max(e.statusSlowUntil ?? 0, now + 1500);
  }

  /** The town asks for the weather all the time; here it is enough to look when somebody comes or plans to go down. */
  private async lookOutside() {
    const text = await Promise.resolve(getDeps()?.redis?.get?.('world:weather')).catch(() => null);
    let w = getLatestWeather() as WeatherTelemetry | null;
    try {
      if (text) w = JSON.parse(text) as WeatherTelemetry;
    } catch {
      // What cannot be read changes nothing.
    }
    this.sky = skyOf(w?.condition, w?.solarHour);
    this.lastOver = await eveningsOver();
  }

  private guardianGate(now: number): WorldBossGate {
    const turn = guardianTurn(now);
    return { ...turn, now, over: turn.day === this.lastOver };
  }

  /** Whoever is at the camp hears it when the hall of the guardian opens, once. */
  private callToTheHall(now: number) {
    if (this.lastOver === null) return;
    const { day, region, opens, over } = this.guardianGate(now);
    if (over || now < opens || this.called === day) return;
    this.called = day;
    this.broadcast('notice', {
      kind: 'info',
      text: `Điện Thủ Hộ đã mở. ${guardianName(region)} đang chờ sau Cổng Hang.`,
    });
  }

  /** Over to the guardian of the world, as long as its hall is open. */
  private async seekGuardian(client: Client) {
    const { who } = this;
    if (this.floor !== 0 || who.journey) return;
    this.lastOver = await eveningsOver();
    this.who = who;
    const { opens, over } = this.guardianGate(Date.now());
    if (over || Date.now() < opens) {
      this.notice(client, 'Điện Thủ Hộ đang đóng cửa.');
      return this.snapshot(client);
    }
    if (!(await this.packed(client, who))) return;
    const p = this.state.players.get(client.sessionId);
    if (!p?.connected) return;
    try {
      await getDeps().redis.set(`guardian:entry:${p.userId}`, '1', 'EX', 30);
      client.send('cave:guardian', {});
    } catch {
      this.notice(client, 'Chưa mở được cửa điện. Hãy thử lại.');
    }
  }

  private async refreshAccount(client: Client) {
    void this.lookOutside();
    const p = this.state.players.get(client.sessionId);
    if (!p?.connected) return;
    const who = this.who;
    if (this.flushPromise) {
      await this.flushPromise.catch(() => undefined);
      this.who = who;
    }
    if (this.busy || this.tradeBusy || this.potionBusy) return;
    try {
      const account = await getDeps().api.cave({
        userId: this.userId,
        action: 'load',
        requestId: randomUUID(),
      });
      this.who = who;
      this.account = account;
      this.snapshot();
    } catch {
      // Ignore transient refresh failure; next snapshot/action will re-sync
    }
  }

  private async confirmExitTown(client: Client) {
    const who = this.who;
    const p = this.state.players.get(client.sessionId);
    if (!p?.connected) return;
    if (this.journey) this.settle(this.quits, client, 'town');
    if (await this.packed(client, who)) client.send('cave:exit', {});
  }

  /** Whether all that somebody has found is safely in their bag, so that they may leave. */
  private async packed(client: Client, who: Explorer): Promise<boolean> {
    if (
      this.flushPromise ||
      this.pendingLoot.length > 0 ||
      this.pendingProgressFloor > (this.account?.highestFloor ?? 0)
    ) {
      await this.flushLoot(true).catch(() => undefined);
      this.who = who;
    }
    if (this.pendingLoot.length > 0) {
      this.notice(client, 'Đang cất vật phẩm vào túi. Vui lòng thử lại sau 1 giây.');
      return false;
    }
    return true;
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
    // Whoever leaps away does not finish the blow; what has been let go already flies on.
    this.blows = this.blows.filter((b) => b.from);
    this.drawing = null;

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
    const leap = this.soul?.leap;
    const to = leap?.over
      ? caveFlightDestination(from, angle, this.layout.blockers, leap.far)
      : caveDodgeDestination(from, angle, this.layout.blockers, leap?.far ?? CAVE_DODGE.distance);
    this.dodgeCooldownUntil =
      now +
      Math.round(CAVE_DODGE.cooldownMs * (1 - this.gem('wind') / 100) * this.mods.dodge * (leap?.wait ?? 1));
    // Whoever is on the way feels it.
    if (leap)
      for (const e of this.enemies)
        if (e.hp > 0 && !e.hidden && martialDashHits(from, to, e)) {
          if (leap.sticks) this.stick(e, leap.sticks);
          if (leap.pushes) this.throwBack(e, angle + (this.rng() < 0.5 ? 0.6 : -0.6), leap.pushes, now);
          if (leap.hurts) this.damageEnemy(e, this.weaponDamage * leap.hurts * this.soul!.might);
        }
    if (leap?.lures)
      this.decoys.push({
        ...from,
        detonateAt: now + 1700,
        radius: 115,
        damage: Math.round(this.strength * leap.lures),
        lures: true,
      });
    this.dodgeInvulnUntil = now + CAVE_DODGE.invulnMs;
    this.lastDodgeAt = now;
    this.slipped = false;
    this.edge = Math.max(this.edge, this.seal(2) / 100);
    const trail = this.gem('trail');
    if (trail)
      for (const t of [0, 0.5, 1])
        this.lightEmbers(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t, 40, 2000, trail / 100);
    const image = this.gem('afterimage');
    if (image)
      this.decoys.push({
        x: from.x,
        y: from.y,
        detonateAt: now + 400,
        radius: 84,
        damage: Math.round((this.weaponDamage * image) / 100),
      });
    this.dodge = { from, to, elapsed: 0, duration: leap?.ms ?? CAVE_DODGE.durationMs };

    this.effect({
      kind: 'dodge',
      x: from.x,
      y: from.y,
      targetX: to.x,
      targetY: to.y,
      angle,
      color: this.layout.biome.palette.accentHex,
      ...(leap ? { ms: leap.ms, soul: this.soul!.id } : {}),
    });
    this.snapshot();
  }

  /** Deep in the Abyss water does only half of what it should. */
  private get waters(): number {
    return this.depth >= 4 ? 0.5 : 1;
  }
  private drinkUp(p: Spot) {
    const healed = this.healPlayer(Math.round(CAVE_POTION.healAmount * this.mods.heal * this.waters));
    this.potionCooldownUntil = Date.now() + CAVE_POTION.cooldownMs;
    this.effect({ kind: 'potion', x: p.x, y: p.y, amount: healed, label: `+${healed} HP`, color: 0x4ade80 });
  }

  private async usePotion(client: Client, requestId?: string) {
    const who = this.who;
    const p = this.state.players.get(client.sessionId);
    const now = Date.now();
    if (!p?.connected || !this.account || this.hp <= 0 || this.potionBusy) return;
    if (now < this.potionCooldownUntil) return;
    const { given } = this;
    if (given) {
      if (given.flasks < 1) return this.notice(client, 'Đã uống hết bình máu được phát.');
      if (this.hp >= this.maxHp) return;
      given.flasks--;
      this.drinkUp(p);
      return this.snapshot();
    }
    if (this.account.potions < 1) {
      this.notice(client, 'Bạn đã hết Bình Huyết Ngọc! Mua thêm tại lò rèn trước cửa hang.');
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
        userId: this.userId,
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
        userId: this.userId,
        action: 'use_potion',
        requestId: effectiveReqId,
      });
      this.who = who;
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
          userId: this.userId,
          room: 'cave',
          bucket: 'ws.cave.action',
          detail: { requestId: effectiveReqId, potionsBefore, potionsAfter: updated.potions },
        });
        this.notice(client, 'Yêu cầu uống Bình Huyết Ngọc không hợp lệ hoặc đã được sử dụng.');
        this.snapshot();
        return;
      }
      if (this.hp > 0) this.drinkUp(p);
      this.snapshot();
    } catch (error) {
      this.notice(client, error instanceof Error ? error.message : 'Không thể dùng Bình Huyết Ngọc.');
    } finally {
      who.potionBusy = false;
    }
  }

  /**
   * A blow with the sword in hand, just as the player sees it: it hurts when the edge comes down, not when the key does.
   * Its reach, its pace and its power are the room's own business.
   */
  private swing(client: Client, act: string, dir: unknown, draw: boolean) {
    const p = this.state.players.get(client.sessionId);
    const now = Date.now();
    if (!p?.connected || !this.account || this.floor === 0 || this.hp <= 0) return;
    if (this.combat.busy || this.dodge || now < this.nextAction) return;
    const sword = this.weaponOf(p)!;
    let hit = swordHit(sword, act);
    if (!hit) return;
    this.drawing = null;
    if (hit.kind === 'light') {
      // The last blow of a chain is the strongest, so it has to be earned: out of turn it counts as the first.
      const chain = swordStyle(sword)!.chain as readonly string[];
      const at = chain.indexOf(act);
      const inTurn = at === 0 || (at === this.chainNext && now <= this.basicComboUntil);
      this.chainNext = inTurn ? (at + 1) % chain.length : 1;
      if (!inTurn) hit = swordHit(sword, chain[0]!)!;
    } else this.chainNext = 0;
    if (hit.grand) {
      const { changed } = this.who;
      if (!changed || changed.grand) return;
      changed.grand = true;
      this.dodgeInvulnUntil = Math.max(this.dodgeInvulnUntil, now + Math.max(hit.pace, ...hit.lands) + 100);
      this.effect({ kind: 'soul_grand', soul: changed.id, x: p.x, y: p.y, color: SOULS[changed.id].color });
    } else if (hit.kind === 'secret') {
      const { changed } = this.who;
      if (changed) {
        // One of them comes with the change; any other takes all inner energy, like a secret technique.
        if (changed.spent) {
          if (this.combat.energy < burstCost(this.temper)) return;
          this.combat.energy = 0;
        }
        changed.spent = true;
      } else {
        if (now < this.secretReadyAt || this.combat.energy < burstCost(this.temper)) return;
        this.combat.energy = 0;
      }
      this.secretReadyAt = now + hit.pace;
      // Nobody is cut down in the middle of it.
      this.dodgeInvulnUntil = Math.max(this.dodgeInvulnUntil, now + Math.max(hit.pace, ...hit.lands) + 100);
    }
    if (hit.guards) this.shelteredUntil = now + hit.lands[0]! + hit.guards;
    this.basicComboStep = hit.step;
    this.basicComboUntil = now + 1150;
    const drawn = isDrawnShot(sword, act);
    if (drawn && draw) {
      // Only the string is taken; what the shot is worth is known when it is let go.
      this.drawing = { hit, at: now };
      if (dir === 0 || dir === 1 || dir === 2 || dir === 3) p.dir = dir;
      this.showBlow(p, act, 1);
      return;
    }
    this.nextAction = now + hit.pace * 0.8;
    // Without a word about the string it was only a tap.
    this.aim(p, drawn ? drawnShot(hit, 0) : hit, dir, now, drawn ? 0 : undefined);
    this.showBlow(p, act, 0);
  }

  /** So that the others see it struck as well. The string of a bow is held (1) or not. */
  private showBlow(p: PlayerState, act: string, draw: 0 | 1) {
    p.act = act;
    p.draw = draw;
    p.charge = 0;
    p.actSeq = (p.actSeq + 1) % 256;
  }

  /** The string of the bow is let go, or eased back when `off`. Only the room knows how long it was held. */
  private letGo(client: Client, dir: unknown, off: boolean) {
    const p = this.state.players.get(client.sessionId);
    const drawing = this.drawing;
    this.drawing = null;
    if (p && p.draw === 1 && (off || !drawing)) p.draw = 0;
    if (!drawing || off) return;
    if (!p?.connected || this.floor === 0 || this.hp <= 0 || this.combat.busy || this.dodge) return;
    const held = Date.now() - drawing.at;
    const charge = drawCharge(held);
    const hit = drawnShot(drawing.hit, charge);
    // As if the blow had begun just early enough for the arrow to leave now.
    const start = drawing.at + leavesAt(hit, held) - hit.lands[0]!;
    this.nextAction = start + hit.pace * 0.8;
    this.basicComboUntil = start + 1150;
    this.aim(p, hit, dir, start, charge);
    p.charge = Math.round(charge * 100);
    p.draw = 2;
  }

  /** Turns a blow begun at `start` to whom it is meant for, and has it come down in its own time. */
  private aim(p: PlayerState, hit: SwordHit, dir: unknown, start: number, charge?: number) {
    const side = dir === 0 || dir === 1 || dir === 2 || dir === 3 ? dir : undefined;
    const seen = this.enemies.filter((e) => !e.hidden);
    const foe = hit.flies
      ? aimShot(p, seen, hit.reach, side, this.layout.blockers)
      : aimAt(p, seen, hit.reach, side);
    if (side !== undefined) p.dir = side;
    // Nobody there: then whatever stands there.
    const goal = foe ?? this.tricks.within(p, hit.reach, facingAngle(p.dir));
    if (hit.rush) {
      const angle = foe ? Math.atan2(foe.y - p.y, foe.x - p.x) : facingAngle(p.dir);
      // Up to whoever is meant, not through them.
      const room = foe ? Math.hypot(foe.x - p.x, foe.y - p.y) - 34 : Infinity;
      const far = Math.max(0, Math.min(hit.rush, room));
      this.rush = { at: start + hit.lands[0]! - RUSH_MS, angle, far, hit };
    }
    for (const lands of hit.lands)
      this.blows.push({
        at: start + lands,
        hit,
        last: lands === hit.lands.at(-1),
        charge,
        foe: foe?.id ?? null,
        angle: goal ? Math.atan2(goal.y - p.y, goal.x - p.x) : facingAngle(p.dir),
      });
  }

  /** The blows whose edge comes down now. Returns whether there were any. */
  private landBlows(p: Spot, now: number): boolean {
    const due = this.blows.filter((b) => now >= b.at);
    if (!due.length || !this.account) return false;
    this.blows = this.blows.filter((b) => now < b.at);
    const weapon = getCaveWeapon(this.account.weapon);
    const surging = this.brimming;
    for (const { hit, foe, angle, from, seen, charge, last, echo } of due) {
      const origin = from ?? { x: p.x, y: p.y };
      const far = (e: Spot) => Math.hypot(e.x - origin.x, e.y - origin.y);
      // A shot already on its way only hurts the one it has reached.
      const flying = hit.flies !== undefined && from !== undefined;
      const aimed = this.enemies.find((e) => e.id === foe && e.hp > 0);
      const towards =
        hit.flies && !flying && aimed ? Math.atan2(aimed.y - origin.y, aimed.x - origin.x) : angle;
      const clear =
        hit.flies && !flying && !hit.fan
          ? clearWay(origin, towards, hit.reach, this.layout.blockers)
          : Infinity;
      /** Rock between here and somebody. */
      const hidden = (e: Spot) =>
        clearWay(origin, Math.atan2(e.y - origin.y, e.x - origin.x), far(e), this.layout.blockers) <
        far(e) - 20;
      const struck = this.enemies
        .filter(
          (e) =>
            e.hp > 0 &&
            !e.hidden &&
            far(e) <= clear + 20 &&
            // Rock that has come between since stops the shot.
            !((flying || hit.fan) && hidden(e)) &&
            // Whoever was aimed at does not get away by a single step.
            (e.id === foe ? far(e) <= hit.reach + 24 : !flying && inTheWay(hit, origin, e, towards)),
        )
        .sort((a, b) => Number(b.id === foe) - Number(a.id === foe) || far(a) - far(b))
        .slice(0, hit.most);
      // What stands about in the room feels the blow as well. A shot stops at whom it hits first.
      if (!seen) {
        const until = hit.flies && struck[0] ? far(struck[0]) : hit.reach;
        this.tricks.struck(
          origin,
          (at, size) => {
            const d = far(at);
            if (d > Math.min(clear, until) + size) return false;
            return hit.flies
              ? d < size + 20 ||
                Math.abs(Math.sin(Math.atan2(at.y - origin.y, at.x - origin.x) - towards)) * d < size
                ? Math.cos(Math.atan2(at.y - origin.y, at.x - origin.x) - towards) > 0
                : false
              : d < size + 16 || inTheWay(hit, origin, at, towards);
          },
          now,
          hit.flies,
        );
      }
      if (!seen)
        this.effect({
          kind: 'slash',
          x: origin.x,
          y: origin.y,
          angle: towards,
          color: this.soul?.color ?? weapon.color,
          comboStep: hit.step,
          weaponId: this.account.weapon,
          ...(this.soul ? { soul: this.soul.id } : {}),
          ...(hit.ends && last && struck.length ? { ends: spotOf(strongest(struck)) } : {}),
          struck: hit.flies ? [] : struck.map((e) => e.id),
          ...(hit.flies
            ? {
                shot: {
                  speed: hit.flies,
                  // It goes through everybody it may hit, and stops in the last one.
                  far:
                    !hit.returns && !hit.fan && struck.length === hit.most
                      ? far(struck.at(-1)!)
                      : Math.min(clear, hit.reach),
                  heavy: hit.kind === 'heavy',
                  charge,
                  ...(hit.returns ? { back: roundTrip(hit) } : {}),
                  ...(hit.fan ? { fan: this.fanOut(hit, origin, towards, struck) } : {}),
                },
              }
            : {}),
        });
      if (hit.flies && !flying) {
        const turns = Math.min(clear, hit.reach);
        for (const e of struck)
          for (const after of [
            (far(e) / hit.flies) * 1000,
            ...(hit.returns ? [passesBack(hit, far(e), turns)] : []),
          ])
            this.blows.push({
              at: now + after,
              hit: { ...hit, most: 1 },
              foe: e.id,
              angle: towards,
              from: origin,
              seen: true,
            });
        continue;
      }
      const { soul } = this;
      const { changed } = this.who;
      /** What has been saved up comes out with it. */
      const saved = hit.spends && changed && soul ? 1 + (hit.spends * changed.charge) / soul.gauge.most : 1;
      const worst = hit.ends && last && struck.length ? strongest(struck) : null;
      for (const e of struck) {
        const poured =
          hit.kind === 'secret'
            ? SECRET_POWER * (this.soul ? 1 : masteryPower(this.mastery))
            : hit.kind === 'heavy'
              ? this.mods.heavy *
                (surging ? 1 + SURGE.more * masteryPower(this.mastery) : 1) *
                (this.shield > 0 && this.reacts('bulwark') ? 1.35 : 1)
              : 1;
        this.damageEnemy(
          e,
          this.weaponDamage * hit.power * poured * saved * (soul?.might ?? 1) * (e === worst ? hit.ends! : 1),
          {
            isBasicAttack: hit.kind === 'light',
            weight: hit.power,
            far: far(e),
            sure: (hit.sure && last) || e === worst,
          },
        );
        if (hit.sticks) this.stick(e, hit.sticks);
        if (hit.stuns) this.daze(e, hit.stuns, now);
        this.tricks.wear(e, hit.power * hit.shake * POISE[hit.kind], now);
        if (hit.pushes)
          this.throwBack(
            e,
            // Whoever is drawn near stops an arm's length away.
            (far(e) > 1 ? Math.atan2(e.y - origin.y, e.x - origin.x) : towards) +
              (hit.pushes < 0 ? Math.PI : 0),
            hit.pushes < 0 ? Math.max(0, Math.min(-hit.pushes, far(e) - 44)) : hit.pushes,
            now,
          );
      }
      if (surging && hit.kind === 'heavy' && last && struck.length) this.brim(p, struck, now);
      if (hit.recalls && last) this.recall(p, now);
      if (struck.length && hit.fills && !echo) this.fill(hit.fills);
      if (hit.spends && last && changed) {
        this.effect({ kind: 'soul_vent', soul: changed.id, x: p.x, y: p.y, angle, amount: changed.charge });
        changed.charge = 0;
      }
      if (hit.dreams && last) this.fallAsleep(now);
      if (hit.raises && last)
        for (const mate of this.team)
          if (mate.journey && mate.hp <= 0 && this.playerOf(mate)?.connected)
            this.as(mate, () => this.getUp(hit.raises!));
      if (soul?.echo && hit.kind === 'light' && !echo)
        this.blows.push({
          at: now + soul.echo.after,
          hit: { ...hit, power: hit.power * soul.echo.share },
          foe,
          angle,
          last: true,
          echo: true,
        });
      if (hit.mends && last) this.gather(p, hit.mends, 'a');
      if (struck.length) this.afterBlow(p, hit, struck, towards, Boolean(last), now);
    }
    return true;
  }

  /** Where every shot of a fan goes: one to each of those it is meant for, the others spread out between. */
  private fanOut(hit: SwordHit, from: Spot, towards: number, struck: readonly CaveEnemy[]) {
    const shots = struck.map((e) => ({
      angle: Math.atan2(e.y - from.y, e.x - from.x),
      far: Math.hypot(e.x - from.x, e.y - from.y),
    }));
    for (const turn of [0, 0.34, -0.34, 0.68, -0.68]) {
      if (shots.length >= hit.fan!) break;
      const angle = towards + turn;
      if (shots.some((s) => angleApart(s.angle, angle) < 0.2)) continue;
      shots.push({ angle, far: clearWay(from, angle, hit.reach, this.layout.blockers) });
    }
    return shots;
  }

  /** Sends somebody sliding, out of whatever they were about to do. The great ones of the deep stand firm. */
  private throwBack(e: CaveEnemy, angle: number, far: number, now: number) {
    if (e.hp <= 0 || e.isBoss || e.keeper || e.kind === 'nest') return;
    // Rock behind them stops them.
    const to = caveDodgeDestination(e, angle, this.layout.blockers, far);
    this.thrown.set(e.id, { from: { x: e.x, y: e.y }, to, elapsed: 0, duration: 200 });
    e.windup = 0;
    e.windupDuration = undefined;
    e.skillLabel = undefined;
    e.recoverUntil = Math.max(e.recoverUntil ?? 0, now + 600);
  }

  /** The way back of everybody who was thrown, moment by moment. */
  private slideThrown(ms: number): boolean {
    if (!this.thrown.size) return false;
    for (const [id, slide] of this.thrown) {
      const e = this.enemies.find((x) => x.id === id && x.hp > 0);
      slide.elapsed += ms;
      const t = Math.min(1, slide.elapsed / slide.duration);
      // Fast at first, then their feet hold again.
      const u = t * (2 - t);
      if (e) {
        e.x = Math.round((slide.from.x + (slide.to.x - slide.from.x) * u) * 10) / 10;
        e.y = Math.round((slide.from.y + (slide.to.y - slide.from.y) * u) * 10) / 10;
      }
      if (!e || t >= 1) this.thrown.delete(id);
    }
    return true;
  }

  protected action(client: Client, action: 'attack' | 'interact' | 'retreat') {
    const p = this.state.players.get(client.sessionId);
    const now = Date.now();
    if (!p?.connected || !this.account) return;
    if (action === 'retreat') {
      // Whoever lies there need not wait for the others either.
      if (this.journey) this.settle(this.quits, client);
      else if (this.floor > 0) void this.sendHome(client, this.who);
      return;
    }
    if (now < this.nextAction || this.hp <= 0 || this.combat.busy || this.dodge) return;
    this.nextAction = now + 450;

    if (this.floor === 0) {
      if (action !== 'interact') return;
      if (caveNear(p, CAVE_GATE, CAVE_INTERACT_RADIUS.gate)) client.send('cave:shop', { tab: 'map' });
      else if (caveNear(p, CAVE_CAMPFIRE, CAVE_INTERACT_RADIUS.fire))
        client.send('cave:shop', { tab: 'kitchen' });
      else if (caveNear(p, CAVE_SHOP, CAVE_INTERACT_RADIUS.shop)) client.send('cave:shop', { tab: 'forge' });
      else if (caveNear(p, CAVE_MYSTIC, CAVE_INTERACT_RADIUS.mystic))
        client.send('cave:shop', { shop: 'mystic' });
      else if (caveNear(p, CAVE_EXIT, CAVE_INTERACT_RADIUS.exit)) {
        // Server-enforced confirmation: NEVER auto-warp out to town on accidental E press.
        client.send('cave:confirm_exit', { mode: 'exit_town' });
      }
      return;
    }

    if (action === 'interact') {
      const [journey, task] = [this.journey, this.task];
      if (!journey || !task) return;
      const altar = task.uses > this.who.used ? this.layout.shrinePos : null;
      const door = this.open
        ? this.doors.find((d) => caveNear(p, d, CAVE_INTERACT_RADIUS.stairs * 0.8))
        : undefined;
      const ore = this.ores.find((o) => o.hp > 0 && caveNear(p, o, CAVE_INTERACT_RADIUS.ore));
      if (this.chest && !this.chest.opened && caveNear(p, this.chest, CAVE_INTERACT_RADIUS.chest)) {
        if (this.chest.unlocked) this.openChest();
        else
          this.notice(
            client,
            this.puzzle
              ? 'Giải được câu đố thì rương mới mở.'
              : 'Xong việc trong phòng thì rương mới mở được.',
          );
      } else if (altar && caveNear(p, altar, CAVE_INTERACT_RADIUS.shrine)) {
        if (journey.offer) client.send('cave:offer', {});
        else journey.offerHere(this.arm);
      } else if (ore) {
        ore.hp--;
        this.effect({ kind: 'mine', x: ore.x, y: ore.y });
        if (!ore.hp)
          this.forAll(
            (who) =>
              who.journey &&
              this.gainEssence(who.journey.state.region * (who.repeated ? 1 : 2), ore.x, ore.y),
          );
      } else if (this.puzzle && !this.puzzle.solved && this.pieceNear(p)) {
        this.touchPiece(this.pieceNear(p)!, now);
      } else if (door) {
        if (this.chest?.unlocked && !this.chest.opened) this.notice(client, 'Rương trong phòng còn chưa mở.');
        else if (journey.owed) {
          this.notice(client, 'Chọn ngọc xong rồi hãy đi tiếp.');
          client.send('cave:offer', {});
        } else if (door.id === 'lift') {
          journey.offerLift(this.depthBelow);
        } else {
          if (this.together) {
            if (!this.votes.size) this.voteUntil = now + VOTE_MS;
            this.votes.set(this.who.sessionId, door.id);
            if (!this.countVotes(now)) this.snapshot();
          } else this.goThrough(door);
          return;
        }
      } else if (!this.open && this.stepThrough(p, now)) {
        // The rift has taken them.
      } else if (journey.offer && this.chest && caveNear(p, this.chest, CAVE_INTERACT_RADIUS.chest))
        client.send('cave:offer', {});
      else if (caveNear(p, CAVE_EXIT, CAVE_INTERACT_RADIUS.exit)) {
        if (!this.open)
          this.notice(client, 'Xong phòng này rồi hãy quay về, hoặc bấm nút Rút lui và chịu mất nửa túi.');
        else client.send('cave:confirm_exit', { mode: 'retreat' });
      }
    } else {
      // Basic sword 3-Hit Combo (Hit 1: 1.0x 88px; Hit 2: 1.05x 92px; Hit 3 Finisher: 1.25x 104px cleave 2!)
      const weapon = getCaveWeapon(this.account.weapon);
      // What shoots has its own blows, and none that lands at once.
      if (swordHit(weapon.swordItemId, swordStyle(weapon.swordItemId)?.chain[0] ?? '')?.flies) return;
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
        this.damageEnemy(target, this.weaponDamage * stepMult, { isBasicAttack: true });
        this.gainEnergy(ENERGY_BY_WEIGHT * stepMult);
      }
    }
    this.snapshot();
  }

  private pieceNear(p: Spot): CaveThing | undefined {
    return this.puzzle?.pieces
      .filter((t) => Math.hypot(t.x - p.x, t.y - p.y) < CAVE_INTERACT_RADIUS.piece)
      .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
  }

  private stepThrough(p: PlayerState, now: number): boolean {
    const to = this.tricks.through(p, now);
    if (!to) return false;
    p.x = to.x;
    p.y = to.y;
    this.dodgeInvulnUntil = Math.max(this.dodgeInvulnUntil, now + 500);
    return true;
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
    if (v === 'moss')
      return attackKind === 'dash_strike' ? 'Lao Mình' : attackKind === 'orb_fan' ? 'Bắn Nhớt' : 'Dậm Nhảy';
    if (v === 'spore')
      return attackKind === 'orb_fan'
        ? 'Phun Bào Tử'
        : attackKind === 'radial_burst'
          ? 'Quật Đuôi'
          : 'Phun Độc';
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
    if (enemy.bossVariant === 'moss')
      return phase >= 2 ? ['dash_strike', 'radial_burst', 'orb_fan'] : ['radial_burst', 'dash_strike'];
    if (enemy.bossVariant === 'spore')
      return phase >= 2 ? ['orb_fan', 'poison_spray', 'radial_burst'] : ['poison_spray', 'orb_fan'];
    if (enemy.bossVariant === 'void') {
      if (phase >= 3) return ['dash_strike', 'cross_laser', 'orb_fan', 'ring_nova', 'meteor'];
      if (phase === 2) return ['dash_strike', 'cross_laser', 'ring_nova', 'dash_strike', 'orb_fan'];
      return ['laser', 'orb_fan', 'meteor', 'laser', 'radial_burst'];
    }
    if (enemy.bossVariant === 'magma') {
      if (phase >= 2) return ['ring_nova', 'cross_laser', 'meteor'];
      return ['dash_strike', 'meteor', 'cone_slam'];
    }
    if (enemy.bossVariant === 'frost') {
      if (phase >= 2) return ['ring_nova', 'laser', 'cross_laser', 'orb_fan', 'laser'];
      return ['laser', 'orb_fan', 'radial_burst'];
    }
    // Floor 5 Amber Boss
    if (phase >= 2) return ['ring_nova', 'meteor', 'dash_strike'];
    return ['cone_slam', 'dash_strike', 'radial_burst'];
  }

  private advanceBossPhase(enemy: CaveEnemy): boolean {
    if (!enemy.isBoss || enemy.hp <= 0) return false;
    const maxPhases = enemy.maxPhases ?? (enemy.bossVariant === 'void' ? 3 : 2);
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

  protected damageEnemy(
    target: CaveEnemy,
    rawDamage: number,
    opts?: {
      isDoT?: boolean;
      isSplash?: boolean;
      isBasicAttack?: boolean;
      weight?: number;
      far?: number;
      /** It cannot but be a critical one. */
      sure?: boolean;
      color?: number;
    },
  ) {
    if (target.hp <= 0 || target.hidden) return;
    const now = Date.now();
    if (now < this.keeperSafeUntil) return;
    if (!opts?.isDoT) rawDamage *= this.tricks.weakness(target, now);
    const burning = Boolean(target.statusBurnUntil && now < target.statusBurnUntil);
    const frozen = Boolean(target.statusFreezeUntil && now < target.statusFreezeUntil);
    let finalDamage = Math.max(1, Math.round(rawDamage));
    let isCrit = false;

    if (!opts?.isDoT) this.struckBy.set(target.id, this.who);
    if (!opts?.isDoT && !opts?.isSplash) {
      // Advance combo window
      if (now > this.comboExpiresAt) this.comboCount = 0;
      this.comboCount = Math.min(CAVE_COMBO.maxCount, this.comboCount + 1);
      this.comboExpiresAt = now + CAVE_COMBO.windowMs;
      this.chained = this.comboCount === 1 ? 1 : this.chained + 1;

      const weapon = getCaveWeapon(this.account?.weapon ?? 'training');
      const tier = caveComboTier(this.comboCount);
      let dmg = rawDamage * tier.multiplier;

      if (weapon.passiveKind === 'armor_break' && (target.isElite || target.isBoss)) {
        dmg *= 1.15;
      }
      if (weapon.passiveKind === 'far_shot' && (opts?.far ?? 0) > 160) dmg *= 1.2;

      const more = (id: GemId) => 1 + this.gem(id) / 100;
      let boost = 1;
      if (burning) boost *= more('melt');
      if (frozen) boost *= more('shatter');
      if (this.hp < this.maxHp * 0.4) boost *= more('oath');
      if (frozen || (target.recoverUntil && now < target.recoverUntil)) boost *= more('opening');
      if (this.riposte) {
        boost *= more('riposte');
        this.riposte = false;
      }
      dmg *= Math.min(GEM_POWER_CAP, boost) * (1 + this.edge);
      this.edge = 0;

      const critChance =
        weapon.critChance + tier.critBonus + this.gem('static') / 100 + (this.soul?.crit ?? 0);
      isCrit = Boolean(opts?.sure) || this.sureNext || this.rng() < Math.min(0.95, critChance);
      this.sureNext = false;
      if (isCrit) {
        let critMult: number = CAVE_COMBO.critMultiplier;
        if (weapon.passiveKind === 'frost_slow') critMult += 0.2;
        dmg *= critMult;
      } else if (target.affix === 'shielded' && opts?.isBasicAttack) {
        // Shielded Elite reduces non-crit basic sword swings by 22% (skills & crits pierce full damage!)
        dmg *= 0.78;
      }

      finalDamage = Math.max(1, Math.round(dmg));
      this.wound(target, finalDamage);
      for (const { dream } of this.team)
        if (dream) dream.hurt.set(target.id, (dream.hurt.get(target.id) ?? 0) + finalDamage);
      if (this.journey) this.journey.state.best = Math.max(this.journey.state.best, finalDamage);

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

      const thirst = this.gem('thirst');
      if (thirst) this.drink((finalDamage * thirst) / 100, thirst, now);
      // A gem of fire and a sword of fire burn together. What burns or bleeds already goes on in its own time, or it
      // would never come to hurt while the blows keep falling.
      const ember = this.gem('ember');
      const burns = weapon.passiveKind === 'burn' ? 0.08 : 0;
      if ((ember || burns) && target.hp > 0) {
        target.statusBurnUntil = now + (ember ? 3100 : 2500);
        const prev = this.enemyDots.get(target.id);
        const burnDmg = Math.max(1, Math.round(finalDamage * (ember / 300 + burns)));
        this.enemyDots.set(target.id, {
          bleedTickAt: prev?.bleedTickAt ?? 0,
          bleedDmg: prev?.bleedDmg ?? 0,
          burnTickAt: (burning && prev?.burnTickAt) || now + 1000,
          burnDmg: burning ? Math.max(burnDmg, prev?.burnDmg ?? 0) : burnDmg,
        });
      }
      const cold = frozen || Boolean(target.statusSlowUntil && now < target.statusSlowUntil);
      if (
        burning &&
        cold &&
        target.hp > 0 &&
        this.reacts('steam') &&
        this.reactAgain(target, 'steam', 6000)
      ) {
        target.statusBlindUntil = now + 2000;
        this.effect({ kind: 'freeze', x: target.x, y: target.y, label: 'Mù hơi nước', color: 0xe2e8f0 });
      }
      const weight = Math.min(2, opts?.weight ?? 1);
      const rime = this.gem('rime');
      if (rime && target.hp > 0 && !frozen) {
        const chilled = (this.rimed.get(target.id) ?? 0) + weight;
        this.rimed.set(target.id, chilled >= rime ? 0 : chilled);
        if (chilled >= rime) this.freeze(target, 1000, now);
      }
      if (this.resonant.includes('thunder')) this.leap(target, 1, finalDamage * 0.3);
      const arc = this.gem('arc');
      if (arc && (this.arcWeight += weight) >= 4) {
        this.arcWeight = 0;
        this.leap(target, arc, finalDamage * 0.35);
      }
      const charge = this.gem('charge');
      if (charge && this.chained % 10 === 0) {
        this.effect({ kind: 'starburst', x: target.x, y: target.y, color: 0xfacc15, struck: [target.id] });
        this.damageEnemy(target, (this.weaponDamage * charge) / 100, { isSplash: true, color: 0xfacc15 });
        if (target.hp <= 0) return;
      }

      // Weapon Passives
      if (weapon.passiveKind === 'mana_siphon') {
        // It is in what every blow brings; see `gainEnergy`.
      } else if (weapon.passiveKind === 'bleed' && target.hp > 0) {
        const prev = this.enemyDots.get(target.id);
        const bleeding = Boolean(target.statusBleedUntil && now < target.statusBleedUntil);
        target.statusBleedUntil = now + 3100;
        this.enemyDots.set(target.id, {
          bleedTickAt: (bleeding && prev?.bleedTickAt) || now + 1000,
          bleedDmg: Math.max(2, Math.round((finalDamage * 0.2) / 3)),
          burnTickAt: prev?.burnTickAt ?? 0,
          burnDmg: prev?.burnDmg ?? 0,
        });
      } else if (weapon.passiveKind === 'burn') {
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
        this.drink(finalDamage * 0.05, 3, now);
      } else if (
        weapon.passiveKind === 'stagger' &&
        target.hp > 0 &&
        !target.isBoss &&
        !target.keeper &&
        target.kind !== 'nest' &&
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
      this.wound(target, finalDamage);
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
      this.tricks.wounded(target, now);
      return;
    }

    // Enemy defeated
    target.statusSlowUntil = undefined;
    target.statusBurnUntil = undefined;
    target.statusBleedUntil = undefined;
    target.statusFreezeUntil = undefined;
    target.skillLabel = undefined;
    target.recoverUntil = undefined;
    target.attackAnimUntil = undefined;
    target.aiState = 'idle';
    target.statusBlindUntil = undefined;
    target.downUntil = undefined;
    target.openUntil = undefined;
    this.enemyDots.delete(target.id);
    this.tricks.fell(target, now);
    if (target.maxHp > 1) for (const e of this.team) e.journey?.meet('foes', target.kind);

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

    if (target.keeper) this.bringDownHall(target, now);
    else this.effect({ kind: 'defeat', x: target.x, y: target.y });
    if (target.isElite) this.gainEnergy(20);
    const { changed } = this.who;
    if (changed)
      changed.until = Math.min(
        now + SOUL_TIME.lasts,
        changed.until + (target.isElite || target.isBoss ? SOUL_TIME.great : SOUL_TIME.foe),
      );
    if (target.maxHp > 1) this.healPlayer(this.seal(1));
    const blast = this.gem('blast');
    if (blast && burning) {
      const damage = Math.round((this.weaponDamage * blast) / 100);
      this.effect({
        kind: 'decoy_burst',
        x: target.x,
        y: target.y,
        radius: 100,
        damage,
        label: 'BÙNG NỔ!',
        color: 0xf97316,
      });
      this.tricks.flare(target, 100, now);
      for (const e of this.enemies)
        if (e.hp > 0 && Math.hypot(e.x - target.x, e.y - target.y) <= 100)
          this.damageEnemy(e, damage, { isSplash: true, color: 0xf97316 });
    }
    if (frozen && this.resonant.includes('ice'))
      for (const e of this.enemies)
        if (e.hp > 0 && Math.hypot(e.x - target.x, e.y - target.y) <= 130) this.freeze(e, 1000, now);

    const task = this.task;
    if (!task || this.open) return;
    if (target.kind !== 'nest' && !target.id.startsWith('brood')) {
      task.killed++;
      const share = (0.6 * task.killed) / Math.max(1, task.total);
      this.forAll(() => this.earn(share, target.x, target.y));
    }
  }

  /** Takes health from somebody, on behalf of whoever is meant. */
  protected wound(target: CaveEnemy, damage: number) {
    target.hp = Math.max(0, target.hp - damage);
  }

  /** The guardian falls, and all that served it with it. */
  protected bringDownHall(keeper: CaveEnemy, now: number) {
    this.fallsUntil = now + FALL_MS;
    this.wrath.view = null;
    this.projectiles = [];
    this.pendingVolatile = [];
    this.tempHazards = [];
    this.effect({
      kind: 'boss_fall',
      x: keeper.x,
      y: keeper.y,
      label: keeper.name,
      color: this.layout.biome.palette.accentHex,
      ...(keeper.bossVariant ? { variant: keeper.bossVariant } : {}),
    });
    for (const e of this.enemies)
      if (e !== keeper && e.hp > 0) {
        e.hp = 0;
        this.effect({ kind: 'defeat', x: e.x, y: e.y });
      }
  }

  private flushLoot(force = false): Promise<void> {
    if (force) this.nextLootRetry = 0;
    if (this.flushPromise) {
      if (!force) return this.flushPromise;
      const who = this.who;
      return this.flushPromise.then(() => {
        this.who = who;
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
    const who = this.who;
    this.busy = true;
    try {
      while (
        Date.now() >= this.nextLootRetry &&
        (this.pendingLoot.length > 0 || this.pendingProgressFloor > (this.account?.highestFloor ?? 0))
      ) {
        if (this.pendingLoot.length > 0) {
          const loot = this.pendingLoot[0]!;
          try {
            const done = await getDeps().api.cave(
              loot.action === 'bank'
                ? { userId: this.userId, ...loot, bank: { ...loot.bank, potions: 0 } }
                : { userId: this.userId, ...loot },
            );
            this.who = who;
            for (const drop of done.drops ?? []) this.clientOf(who)?.send('cave:drop', drop);
            delete done.drops;
            this.account = done;
            this.pendingLoot.shift();
            const p = this.me;
            for (const { title, item } of done.honours ?? [])
              if (this.explorers.size > 1)
                this.clientOf(who)?.send('cave:honour', { title, item: Boolean(item) });
              else this.broadcast('cave:honour', { title, item: Boolean(item) });
            if (loot.action === 'bank' || loot.action === 'lore' || loot.action === 'weekly') {
              const redis = getDeps()?.redis;
              if (typeof redis?.hdel === 'function')
                void Promise.resolve(redis.hdel(`cave:bank:${this.userId}`, loot.requestId)).catch(
                  () => undefined,
                );
            } else if (p && loot.action === 'loot')
              this.effect({
                kind: 'loot',
                x: p.x,
                y: p.y,
                amount: 1,
                label: CAVE_POTION.name,
                color: 0x4ade80,
              });
            this.snapshot();
          } catch (err) {
            this.who = who;
            const status =
              err && typeof err === 'object' && 'status' in err
                ? Number((err as { status?: unknown }).status)
                : 0;
            if (status >= 400 && status < 500) {
              // Permanent client/validation error: drop malformed item so rescue/floor exit never soft-locks.
              this.pendingLoot.shift();
              console.error(`[cave] ${loot.action} ${loot.requestId} refused:`, err);
              // The paper it is written on stays, so that it is asked for again.
              if (loot.action === 'bank')
                this.clientOf(who)?.send('notice', {
                  kind: 'warning',
                  text: 'Túi đồ chưa cất được. Trạm vẫn giữ hộ bạn và sẽ cất lại lần sau bạn tới hang.',
                });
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
            const done = await getDeps().api.cave({
              userId: this.userId,
              action: 'progress',
              floor: floorToSave,
              requestId: `progress-${this.userId}-f${floorToSave}`,
            });
            this.who = who;
            this.account = done;
            if (this.pendingProgressFloor <= floorToSave) {
              this.pendingProgressFloor = 0;
            }
            this.snapshot();
          } catch {
            this.who = who;
            this.nextLootRetry = Date.now() + 2000;
            break;
          }
        }
      }
    } finally {
      who.busy = false;
      who.flushPromise = null;
    }
  }

  private async trade(
    client: Client,
    action: 'buy' | 'sell' | 'buy_potion' | 'temper' | 'cook' | 'form' | 'study' | 'arts',
    requestId: string,
    item?: string,
    quantity?: number,
    arts?: Partial<ArtsChoice>,
  ) {
    const who = this.who;
    // With the name it was asked by, so that a late answer is not taken for the next one's.
    const answer = (told: { ok: boolean; message: string }) =>
      client.send('cave:trade', { ...told, requestId });
    const p = this.state.players.get(client.sessionId);
    if (!p?.connected) return;
    if (this.floor !== 0) {
      answer({
        ok: false,
        message: 'Chỉ có thể giao dịch tại Trạm Cửa Hang (Tầng 0).',
      });
      return;
    }
    if (this.tradeBusy || this.potionBusy || (this.busy && !this.flushPromise)) {
      answer({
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
        this.who = who;
        if (this.pendingLoot.length > 0 || this.busy || this.potionBusy) {
          answer({
            ok: false,
            message: 'Đang lưu chiến lợi phẩm, vui lòng thử lại sau 1 giây.',
          });
          return;
        }
      }

      this.busy = true;
      try {
        const account = await getDeps().api.cave({
          userId: this.userId,
          action,
          requestId,
          item,
          quantity,
          ...(arts ? { arts } : {}),
        });
        this.who = who;
        this.account = account;
        this.snapshot();
        // Nobody needs to be told of a choice they have just made.
        if (action === 'arts') {
          answer({ ok: true, message: '' });
          return;
        }
        const label =
          action === 'buy'
            ? 'Đã trang bị vũ khí!'
            : action === 'cook'
              ? `${caveDish(item)?.name ?? 'Món ăn'} đã chín!`
              : action === 'form'
                ? 'Đã luyện thành biến chiêu!'
                : action === 'study'
                  ? `Kỹ năng ${getCaveWeapon(item ?? '').name} lên bậc ${account.arts?.mastery[item ?? ''] ?? 1}!`
                  : action === 'temper'
                    ? `Đã tôi luyện lên +${account.temper?.[item ?? ''] ?? 1}!`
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
        answer({ ok: true, message: label });
      } catch (error) {
        // Reload authoritative account state from Postgres so phantom unsellable ores never get stuck in HUD!
        try {
          const account = await getDeps().api.cave({
            userId: this.userId,
            action: 'load',
            requestId: randomUUID(),
          });
          this.who = who;
          this.account = account;
          this.snapshot();
        } catch {
          // Ignore reload error if API is unavailable
        }
        answer({
          ok: false,
          message: error instanceof Error ? error.message : 'Giao dịch thất bại.',
        });
      } finally {
        who.busy = false;
      }
    } finally {
      who.tradeBusy = false;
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

    // Something stands in the way: goes round it, and keeps to the side it took until well past.
    const now = Date.now();
    const ai = this.getEnemyAi(enemy, now);
    const first = now < (ai.roundUntil ?? 0) ? ai.roundSide! : ai.flankSign;
    const kept = now < (ai.roundUntil ?? 0);
    const go = (side: number, turn: number) => {
      const a = baseAngle + side * turn;
      if (!tryMove(enemy.x + Math.cos(a) * step, enemy.y + Math.sin(a) * step)) return false;
      ai.roundSide = side;
      ai.roundUntil = now + 2500;
      return true;
    };
    for (let turn = Math.PI / 12; turn < 2.4; turn += Math.PI / 12) {
      if (go(first, turn)) return true;
      if (!kept && go(-first, turn)) return true;
    }
    // That side is a dead end.
    if (kept) ai.roundSide = -first;
    return false;
  }

  protected applyPlayerDamage(
    p: PlayerState,
    rawDamage: number,
    now: number,
    effectKind: 'hurt' | 'hazard_tick',
    label?: string,
    color?: number,
  ) {
    if (this.hp <= 0) return;
    if (now < this.dodgeInvulnUntil) return this.slipAway(p, now);
    const slips = this.soul?.slips;
    if (slips && effectKind === 'hurt' && this.rng() < slips.chance) {
      this.effect({
        kind: 'soul_slip',
        soul: this.soul!.id,
        x: p.x,
        y: p.y,
        label: 'Chỉ là mơ',
        color: this.soul!.color,
      });
      this.fill(1);
      const near = this.enemies
        .filter((e) => e.hp > 0 && !e.hidden && Math.hypot(e.x - p.x, e.y - p.y) < 150)
        .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
      if (near) this.daze(near, slips.sleep, now);
      return;
    }
    const calm = this.seal(4);
    if (calm && effectKind === 'hurt' && now >= this.sealReadyAt) {
      this.sealReadyAt = now + calm * 1000;
      this.effect({ kind: 'ward', x: p.x, y: p.y, label: 'Băng Tâm', color: 0x7dd3fc });
      return;
    }
    const ice = this.gem('iceguard');
    if (ice && effectKind === 'hurt' && now >= this.iceReadyAt) {
      this.iceReadyAt = now + ice * 1000;
      this.effect({ kind: 'ward', x: p.x, y: p.y, label: 'Giáp Băng', color: 0x7dd3fc });
      return;
    }
    const guarding = this.combat.isGuarding(now);
    const guardMult = guarding ? 0.25 : 1;
    const armorMult = 1 - this.gem('skin') / 100;
    // A shield on the arm, and the golden shell while it stands.
    const shieldMult =
      (1 - caveGuardShare(this.account?.weapon ?? 'training')) *
      (now < this.shelteredUntil ? 0.5 : 1) *
      (1 - (this.soul?.armour ?? 0));
    const damage = Math.max(1, Math.ceil(rawDamage * guardMult * armorMult * shieldMult));
    const held = Math.min(this.shield, damage);
    this.shield -= held;
    this.hp = Math.max(0, this.hp - (damage - held));
    if (this.soul?.soaks) this.fill((rawDamage * guardMult * armorMult - damage) * this.soul.soaks);
    this.bite(p);
    if (this.hp <= 0) this.saved(p, now);
    this.effect({
      kind: effectKind,
      x: p.x,
      y: p.y,
      amount: effectKind === 'hazard_tick' ? -damage : damage,
      ...(label ? { label } : {}),
      ...(color !== undefined ? { color } : {}),
    });

    if (effectKind === 'hurt' && this.hp > 0) {
      const close = this.enemies
        .filter((e) => e.hp > 0 && Math.hypot(e.x - p.x, e.y - p.y) <= 170)
        .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
      const [thorns, recoil] = [this.gem('thorns'), this.gem('recoil')];
      if (thorns && close[0])
        this.damageEnemy(close[0], (this.weaponDamage * thorns) / 100, { isSplash: true, color: 0xc08a4a });
      if (recoil && close.length) {
        this.effect({
          kind: 'shock',
          x: p.x,
          y: p.y,
          color: 0xfacc15,
          struck: close.slice(0, 3).map((e) => e.id),
        });
        for (const e of close.slice(0, 3))
          this.damageEnemy(e, (this.weaponDamage * recoil) / 100, { isSplash: true, color: 0xfacc15 });
      }
    }

    // Kim chung tráo — PHẢN CHẤN (Perfect Counter) when guarding reduces an incoming enemy strike!
    if (effectKind === 'hurt' && guarding && this.hp > 0 && now >= this.lastCounterAt + 600) {
      this.lastCounterAt = now;
      const counterDmg = Math.round(this.strength * (this.arts.form.guard === 'a' ? 2.4 : 0.8));
      this.gainEnergy(15);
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

  protected spawnTempHazard(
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

    const projDamage = Math.max(1, Math.round(baseDamage * 0.85));
    const volley = this.nextProjectileSeq;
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
        volley,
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
      ? enemy.bossVariant === 'void' && (enemy.phase ?? 1) >= 2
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
      if (enemy.bossVariant === 'void') {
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
      if (enemy.bossVariant === 'void') {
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
    if (this.depth >= 5 && enemy.isBoss && enemy.hp <= enemy.maxHp * 0.35) cd *= 0.75;
    return Math.round(cd * FOE_REST[(this.journey?.state.region ?? 1) - 1]!);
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
    const chill = this.gem('chill');
    if (chill && distance < 150) speed *= 1 - chill / 100;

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

  /** The thief keeps to whatever corner is farthest from the traveller. */
  private runOff(thief: CaveEnemy, p: Spot, dt: number) {
    const ai = this.getEnemyAi(thief, Date.now());
    const goals = [
      { x: 300, y: 200 },
      { x: 300, y: 620 },
      { x: 900, y: 420 },
      { x: 860, y: 640 },
      { x: 620, y: 180 },
    ];
    let goal = goals[ai.attackIndex % goals.length]!;
    if (Math.hypot(goal.x - thief.x, goal.y - thief.y) < 40 || Math.hypot(goal.x - p.x, goal.y - p.y) < 170) {
      const best = goals
        .map((g, i) => ({
          i,
          far: Math.hypot(g.x - p.x, g.y - p.y) - Math.hypot(g.x - thief.x, g.y - thief.y) * 0.4,
        }))
        .filter((g) => g.i !== ai.attackIndex % goals.length)
        .sort((a, b) => b.far - a.far)[0]!;
      ai.attackIndex = best.i;
      goal = goals[best.i]!;
    }
    const slow = thief.statusSlowUntil && Date.now() < thief.statusSlowUntil ? 0.65 : 1;
    const moved = this.moveEnemy(thief, goal.x, goal.y, ((thief.speed ?? 120) * slow * dt) / 1000);
    if (!moved) ai.attackIndex++;
    thief.aiState = moved ? 'move' : 'idle';
  }

  /** Walks up to the gem that is guarded and strikes at it. False when there is none. */
  private goForCore(enemy: CaveEnemy, now: number, dt: number): boolean {
    const core = this.task?.core;
    if (!core || core.hp <= 0 || this.open) return false;
    const far = Math.hypot(core.x - enemy.x, core.y - enemy.y);
    if (far > 62) {
      enemy.aiState = this.moveEnemy(enemy, core.x, core.y, ((enemy.speed ?? 50) * dt) / 1000)
        ? 'move'
        : 'idle';
      return true;
    }
    if (now >= enemy.nextAttack) {
      enemy.nextAttack = now + 1300;
      enemy.attackAnimUntil = now + 320;
      enemy.aimAngle = Math.atan2(core.y - enemy.y, core.x - enemy.x);
      enemy.aiState = 'attack';
      core.hp = Math.max(0, core.hp - (enemy.damage ?? 8));
      this.effect({ kind: 'mine', x: core.x, y: core.y });
    } else if (!enemy.attackAnimUntil) enemy.aiState = 'idle';
    return true;
  }

  private updateProjectiles(now: number, clampedDt: number): boolean {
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
          !isWalkable(proj.x, proj.y, this.layout.blockers) ||
          this.tricks.stops(proj)
        ) {
          destroyed = true;
          changed = true;
          break;
        }
        for (const who of this.fit) {
          const p = this.playerOf(who)!;
          if (Math.hypot(p.x - proj.x, p.y - proj.y) > proj.radius + 14) continue;
          if (now < who.dodgeInvulnUntil) {
            this.as(who, () => this.slipAway(p, now));
            continue;
          }
          destroyed = true;
          changed = true;
          // One fan strikes once, however many of its shots one runs into.
          if (proj.volley === undefined || proj.volley !== who.lastVolley)
            this.as(who, () => this.applyPlayerDamage(p, proj.damage, now, 'hurt'));
          who.lastVolley = proj.volley;
          break;
        }
        if (destroyed) break;
      }
      if (!destroyed) surviving.push(proj);
    }

    this.projectiles = surviving;
    return changed;
  }

  /** Hurts everybody on their feet by as much as it says for where they stand. */
  private strikeAll(damageAt: (p: PlayerState) => number, now: number) {
    for (const who of this.fit) {
      const p = this.playerOf(who)!;
      const damage = damageAt(p);
      if (damage > 0) this.as(who, () => this.applyPlayerDamage(p, damage, now, 'hurt'));
    }
  }

  /** Whom somebody goes for: whoever is near, but not somebody else every moment. The great ones take turns. */
  private targetOf(enemy: CaveEnemy, now: number): Explorer | undefined {
    const { fit } = this;
    if (fit.length < 2) return fit[0];
    const ai = this.getEnemyAi(enemy, now);
    const held = fit.find((e) => e === ai.after);
    if (held && (enemy.windup > 0 || now < (ai.afterUntil ?? 0))) return held;
    const far = (e: Explorer) => {
      const p = this.playerOf(e)!;
      return Math.hypot(p.x - enemy.x, p.y - enemy.y);
    };
    const great = Boolean(enemy.isBoss || enemy.keeper);
    ai.after =
      great && held
        ? fit[(fit.indexOf(held) + 1) % fit.length]!
        : fit.reduce((best, e) => (far(e) < far(best) ? e : best));
    ai.afterUntil = now + (great ? 7000 : 2500);
    return ai.after;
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
        label: 'ẢNH PHÂN THÂN!',
        color: 0x9fe9eb,
      });
      this.tricks.flare(decoy, decoy.radius, now);
      for (const enemy of this.enemies) {
        if (enemy.hp > 0 && Math.hypot(enemy.x - decoy.x, enemy.y - decoy.y) <= decoy.radius) {
          this.damageEnemy(enemy, decoy.damage);
        }
      }
    }
    this.decoys = remaining;
    return exploded;
  }

  private updateVolatileBursts(now: number): boolean {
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
        color: v.color ?? 0xef4444,
      });
      this.strikeAll((p) => (Math.hypot(p.x - v.x, p.y - v.y) <= v.radius ? v.damage : 0), now);
      this.tricks.flare(v, v.radius, now);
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
    const above = this.soul?.flies ?? false;
    for (const h of [...this.layout.hazards, ...this.tempHazards]) {
      // What lies on the ground is nothing to whoever flies; what a guardian calls up is.
      if (above && h.damagePerTick > 0 && h.expiresAt === undefined) continue;
      const dx = p.x - h.x;
      const dy = p.y - h.y;
      const rx = h.radius;
      const ry = h.radius * 0.6;
      if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) > 1) continue;
      const nextAt = this.hazardNextTick.get(h.id) ?? 0;
      if (now < nextAt) continue;
      this.hazardNextTick.set(h.id, now + h.tickMs);

      if (h.healPerTick > 0 && this.hp < this.maxHp) {
        const healed = this.healPlayer(Math.round(h.healPerTick * this.mods.heal));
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
      } else if (h.damagePerTick > 0 && this.floor > 0 && !this.journey?.offer) {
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
    let urgentSnapshot = false;

    this.forAll(() => this.goOn(now, clampedDt));
    if (this.floor === 0) this.callToTheHall(now);
    if (this.slideThrown(clampedDt)) urgentSnapshot = true;
    if (this.floor > 0) {
      for (const who of this.fit) if (this.as(who, () => this.fight(now, dtMs))) urgentSnapshot = true;
      if (this.fit.length) {
        // What the room does by itself it does in the name of whoever leads.
        const { lead } = this;
        this.who = lead.hp > 0 && this.playerOf(lead)?.connected ? lead : this.fit[0]!;
        if (this.tricks.update(now, clampedDt)) urgentSnapshot = true;
        if (now >= this.keeperSafeUntil && this.wrath.update(now, clampedDt)) urgentSnapshot = true;
        if (this.puzzle?.update(now)) urgentSnapshot = true;
        if (this.puzzle?.justSolved && !this.chest?.unlocked) this.riddleSolved();
        this.openSeal(clampedDt);
        if (this.runTask(now)) urgentSnapshot = true;
        if (this.updateVolatileBursts(now)) urgentSnapshot = true;
        if (this.updateProjectiles(now, clampedDt)) urgentSnapshot = true;
        if (this.moveFoes(now, clampedDt)) urgentSnapshot = true;
      }
      if (this.lookAfterTheFallen(clampedDt)) urgentSnapshot = true;
      // Whatever it was that struck last.
      if (!this.fit.length) {
        const fallen = this.team.filter((e) => e.journey && e.hp <= 0);
        if (fallen.length) this.nobodyStands(fallen, now);
      }
      if (this.countVotes(now)) urgentSnapshot = true;
      this.sendLateHome();
      if (this.floor > 0 && !this.fit.length) this.holdStill(dtMs);
    } else if (now >= this.nextWord) this.sayWhoIsHere();

    if (urgentSnapshot || now - this.lastSnapshot >= this.beat) {
      this.lastSnapshot = now;
      this.snapshot();
    }
    this.forAll(() => {
      if (this.pendingLoot.length > 0 || this.pendingProgressFloor > (this.account?.highestFloor ?? 0))
        void this.flushLoot();
    });
  }

  /** How long until everybody is told again, when nothing in particular has happened. */
  protected get beat(): number {
    // Little moves in a room that has been won.
    return this.floor === 0 ? 1000 : this.open ? 250 : 100;
  }

  /** All of them lie there. */
  protected nobodyStands(fallen: readonly Explorer[], _now: number) {
    this.settleAll(fallen, 'fall');
  }

  /** Whoever was off the line when the others went down, or when their own way ended, has no business here. */
  private sendLateHome() {
    for (const who of this.team) {
      const here = Boolean(this.playerOf(who)?.connected);
      if (who.journey || who.leaving || !here) {
        if (!here) who.leaving = false;
        continue;
      }
      const client = this.clientOf(who);
      if (!client || this.explorers.size < 2) continue;
      who.leaving = true;
      this.notice(client, 'Cả đội đang ở dưới hang. Bạn về lại trại của mình.');
      void this.sendHome(client, who);
    }
  }

  /** With nobody on the line the room waits: no clock runs out, and nobody strikes the moment somebody is back. */
  private holdStill(ms: number) {
    const { task } = this;
    if (task) {
      task.until += ms;
      task.nextAt += ms;
    }
    this.keeperSafeUntil += ms;
    for (const e of this.enemies) {
      e.nextAttack += ms;
      if (e.windup) e.windup += ms;
      for (const key of [
        'recoverUntil',
        'attackAnimUntil',
        'statusSlowUntil',
        'statusBurnUntil',
        'statusBleedUntil',
        'statusFreezeUntil',
        'statusBlindUntil',
        'downUntil',
        'openUntil',
      ] as const)
        if (e[key]) e[key] += ms;
    }
    for (const dot of this.enemyDots.values()) {
      dot.bleedTickAt += ms;
      dot.burnTickAt += ms;
    }
    for (const ai of this.enemyAi.values()) ai.nextBlinkAt += ms;
    for (const v of this.pendingVolatile) v.detonateAt += ms;
    for (const shot of this.projectiles) shot.expiresAt += ms;
    for (const h of this.tempHazards) if (h.expiresAt !== undefined) h.expiresAt += ms;
    this.tricks.hold(ms);
    this.wrath.hold(ms);
    this.puzzle?.hold(ms);
    if (this.fallsUntil) this.fallsUntil += ms;
  }

  /** One of them, from moment to moment: steps, leaps and what the ground does to them. */
  private goOn(now: number, clampedDt: number) {
    const p = this.me;

    if (!p?.connected || this.hp <= 0) {
      this.combat.cancel();
      this.blows = [];
      this.drawing = null;
      this.dodge = null;
    }

    // The step into a blow, unless the blow was given up.
    if (this.rush && (!p?.connected || this.hp <= 0 || !this.blows.some((b) => b.hit === this.rush!.hit)))
      this.rush = null;
    const { changed } = this.who;
    if (
      changed &&
      (this.hp <= 0 || this.floor === 0 || (now >= changed.until && !this.blows.some((b) => !b.from)))
    )
      this.changeBack(now);
    if (p && this.rush && now >= this.rush.at && !this.dodge) {
      const from = { x: p.x, y: p.y };
      const to = caveDodgeDestination(from, this.rush.angle, this.layout.blockers, this.rush.far);
      this.rush = null;
      if (to.x !== from.x || to.y !== from.y) {
        this.dodge = { from, to, elapsed: 0, duration: RUSH_MS };
        this.effect({ kind: 'rush', x: from.x, y: from.y, targetX: to.x, targetY: to.y });
      }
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
    if (p?.connected && this.hp > 0) this.updateHazards(p, now);
  }

  /** What one of them does to the foes just now. True when the others should hear of it at once. */
  private fight(now: number, dtMs: number): boolean {
    const p = this.me;
    if (!p) return false;
    let urgent = false;
    // Energy comes from fighting; by itself it only trickles, and in peace no further than half.
    const trickle = !this.open ? 2 : this.combat.energy < 50 ? 6 : 0;
    if (this.castQueued(now)) urgent = true;
    this.combat.update(
      p,
      this.enemies.filter((e) => !e.hidden),
      this.strength,
      now,
      dtMs,
      (enemy, damage) => this.skillHit(enemy, damage, now),
      (amount, form) => this.gather(p, amount, form),
      {
        blockers: this.layout.blockers,
        trickle,
        batter: (foe, amount) => this.tricks.wear(foe, amount, now),
        touch: (reaches) => {
          if (this.tricks.struck(p, reaches, now)) urgent = true;
        },
        onStepDash: (from, _to, t) => {
          this.dodgeInvulnUntil = Math.max(this.dodgeInvulnUntil, t + 280);
          const { step } = this.arts.form;
          this.decoys.push({
            x: from.x,
            y: from.y,
            detonateAt: t + (step === 'a' ? 2000 : 400),
            radius: 96,
            damage: Math.round(this.strength * 1.3 * artPower(this.arts.known.step ?? 1)),
            ...(step === 'a' ? { lures: true } : {}),
          });
          if (step === 'b') [this.sureNext, this.edge] = [true, Math.max(this.edge, 0.5)];
          urgent = true;
        },
      },
    );
    if (this.landBlows(p, now)) urgent = true;
    this.soulGoesOn(p, now);
    if (this.updateDecoys(now)) urgent = true;
    if (this.burnEmbers(now)) urgent = true;
    return urgent;
  }

  /** Breath gathered into health; what there is too much of goes to friends, or into the weapon. */
  private gather(p: Spot, amount: number, form?: FormSide): number {
    const healed = this.healPlayer(amount);
    if (form === 'b') this.gainEnergy(35);
    if (form === 'a') {
      const { who } = this;
      for (const mate of this.fit) {
        const at = this.playerOf(mate)!;
        if (mate === who || Math.hypot(at.x - p.x, at.y - p.y) > 200) continue;
        const much = this.as(mate, () => this.healPlayer(amount));
        if (much)
          this.effect({
            kind: 'potion',
            x: at.x,
            y: at.y,
            amount: much,
            label: `+${much} HP`,
            color: 0x6ee7b7,
          });
      }
    }
    return healed;
  }

  /** The foes, one after the other, each after whoever they are after. */
  private moveFoes(now: number, clampedDt: number): boolean {
    let urgentSnapshot = this.tickVenom(now);
    let activeMobWindups = 0;
    for (const e of this.enemies) {
      if (e.hp > 0 && !e.isBoss && e.windup > 0) activeMobWindups++;
    }

    // Two at a time may raise their hand against one; with more of them about, one more for each.
    const mostWindups = 1 + Math.max(1, this.fit.length);

    for (const enemy of this.enemies) {
      const target = this.targetOf(enemy, now);
      if (!target) break;
      if (enemy.hp <= 0) continue;
      this.who = target;
      const p = this.playerOf(target)!;
      const doing = this.struckBy.get(enemy.id) ?? target;

      // Tick DoTs & expire statuses
      if (enemy.statusSlowUntil && now >= enemy.statusSlowUntil) enemy.statusSlowUntil = undefined;
      const dot = this.enemyDots.get(enemy.id);
      if (enemy.statusBleedUntil) {
        if (now >= enemy.statusBleedUntil) {
          enemy.statusBleedUntil = undefined;
        } else if (dot && dot.bleedDmg > 0 && now >= dot.bleedTickAt) {
          dot.bleedTickAt = now + 1000;
          this.as(doing, () => this.damageEnemy(enemy, dot.bleedDmg, { isDoT: true }));
          if (enemy.hp <= 0) continue;
        }
      }
      if (enemy.statusBurnUntil) {
        if (now >= enemy.statusBurnUntil) {
          enemy.statusBurnUntil = undefined;
        } else if (dot && dot.burnDmg > 0 && now >= dot.burnTickAt) {
          dot.burnTickAt = now + 1000;
          this.as(doing, () => this.damageEnemy(enemy, dot.burnDmg, { isDoT: true }));
          if (enemy.hp <= 0) continue;
        }
      }

      if (enemy.kind === 'nest') continue;
      if (now < this.keeperSafeUntil) {
        // The guardian shows itself; nobody moves before that is done.
        enemy.aiState = 'idle';
        enemy.nextAttack = Math.max(enemy.nextAttack, this.keeperSafeUntil + 500);
        continue;
      }
      if (this.wrath.busy) {
        // Its servants know what is coming and keep their heads down.
        enemy.aiState = enemy.isBoss ? 'windup' : 'idle';
        enemy.windup = 0;
        enemy.nextAttack = Math.max(enemy.nextAttack, now + 700);
        continue;
      }
      if (enemy.statusFreezeUntil && now >= enemy.statusFreezeUntil) enemy.statusFreezeUntil = undefined;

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
      const hidden = enemy.hidden;
      const led = this.tricks.lead(
        enemy,
        (to, speed) => this.moveEnemy(enemy, to.x, to.y, (speed * clampedDt) / 1000),
        now,
      );
      if (hidden !== enemy.hidden) urgentSnapshot = true;
      if (led || enemy.hp <= 0) continue;
      if (enemy.thief) {
        this.runOff(enemy, p, clampedDt);
        continue;
      }
      const lure =
        !enemy.isBoss && enemy.windup <= 0
          ? this.team
              .flatMap((t) => t.decoys)
              .find((d) => d.lures && Math.hypot(d.x - enemy.x, d.y - enemy.y) < 380)
          : undefined;
      if (lure) {
        this.moveEnemy(enemy, lure.x, lure.y, ((enemy.speed ?? 60) * 1.4 * clampedDt) / 1000);
        continue;
      }
      if (enemy.seeks && enemy.windup <= 0 && distance > 120 && this.goForCore(enemy, now, clampedDt))
        continue;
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

          /** How hard it strikes whoever stands there; 0 where it does not reach. */
          let strikes: (at: Spot) => number = () => 0;
          const from = { x: enemy.x, y: enemy.y };
          const away = (at: Spot) => Math.hypot(at.x - from.x, at.y - from.y);
          const inCone = (at: Spot, radius: number, halfAngle: number) =>
            away(at) <= radius &&
            angleApart(Math.atan2(at.y - from.y, at.x - from.x), lockedAngle) <= halfAngle;
          const baseDamage =
            enemy.damage ??
            (enemy.kind === 'colossus' ? 42 : enemy.kind === 'golem' ? 18 : 5 + this.floor * 2);

          if (geom.kind === 'radial_burst') {
            this.effect({
              kind: 'radial_burst',
              x: enemy.x,
              y: enemy.y,
              color: enemy.isBoss ? this.layout.biome.palette.accentHex : 0xf43f5e,
            });
            strikes = (at) => Number(away(at) <= geom.radius);
          } else if (geom.kind === 'poison_spray') {
            this.effect({
              kind: 'poison_spray',
              x: enemy.x,
              y: enemy.y,
              angle: lockedAngle,
              color: 0x84cc16,
            });
            strikes = (at) => Number(inCone(at, geom.radius, geom.halfAngle));
            // T7+ Serpent leaves a bubbling temporary venom pool (3.5s, max 4 temp hazards/floor)
            if (enemy.kind === 'serpent' && this.floor >= 7) {
              this.spawnTempHazard(
                'poison_spore',
                enemy.x + Math.cos(lockedAngle) * 68,
                enemy.y + Math.sin(lockedAngle) * 68,
                now,
                'Vũng Độc Xà',
                Math.max(2, Math.round((enemy.damage ?? 10) * 0.45)),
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
            strikes = (at) => Number(inCone(at, geom.radius, geom.halfAngle));
          } else if (geom.kind === 'meteor') {
            const targetX = lockedTargetX ?? p.x;
            const targetY = lockedTargetY ?? p.y;
            this.effect({
              kind: 'meteor',
              x: targetX,
              y: targetY,
              color: this.floor === 15 ? 0xf97316 : 0xa855f7,
            });
            strikes = (at) => (Math.hypot(at.x - targetX, at.y - targetY) <= geom.radius ? 1.2 : 0);
            // T15 Magma Boss meteors leave temporary scorching lava puddles (3.5s)
            if (enemy.isBoss && enemy.bossVariant === 'magma') {
              this.spawnTempHazard('lava_pool', targetX, targetY, now, 'Dung Nham Nóng', 7);
            }
          } else if (geom.kind === 'laser') {
            const targetX = lockedTargetX ?? enemy.x + Math.cos(lockedAngle) * geom.length;
            const targetY = lockedTargetY ?? enemy.y + Math.sin(lockedAngle) * geom.length;
            const back = this.tricks.mirrored(enemy, { x: targetX, y: targetY }, now);
            this.effect({
              kind: 'laser',
              x: enemy.x,
              y: enemy.y,
              targetX: back?.x ?? targetX,
              targetY: back?.y ?? targetY,
              angle: lockedAngle,
              color: this.floor === 10 ? 0x38bdf8 : 0x06b6d4,
            });
            const dx = targetX - enemy.x;
            const dy = targetY - enemy.y;
            const lenSq = dx * dx + dy * dy;
            strikes = (at) => {
              const rawDot = (at.x - from.x) * dx + (at.y - from.y) * dy;
              // Require rawDot >= 0 so targets BEHIND the caster are never hit by a forward beam!
              if (back || lenSq <= 0 || rawDot < 0) return 0;
              const t = Math.min(1, rawDot / lenSq);
              const distToBeam = Math.hypot(at.x - (from.x + t * dx), at.y - (from.y + t * dy));
              return distToBeam <= geom.halfWidth && away(at) <= geom.length ? 1.15 : 0;
            };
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
            this.tricks.rammed(enemy, { x: fromX, y: fromY }, lockedAngle, geom.length, now);
            const dx = dest.x - fromX;
            const dy = dest.y - fromY;
            const lenSq = dx * dx + dy * dy;
            strikes = (at) => {
              const t =
                lenSq > 0 ? Math.max(0, Math.min(1, ((at.x - fromX) * dx + (at.y - fromY) * dy) / lenSq)) : 0;
              const distToPath = Math.hypot(at.x - (fromX + t * dx), at.y - (fromY + t * dy));
              return distToPath <= geom.halfWidth ? 1.1 : 0;
            };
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
            strikes = (at) => (away(at) >= geom.innerRadius && away(at) <= geom.outerRadius ? 1.15 : 0);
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
            strikes = (at) => {
              const relX = at.x - from.x;
              const relY = at.y - from.y;
              return [lockedAngle, lockedAngle + Math.PI / 2].some((beamAngle) => {
                const ux = Math.cos(beamAngle);
                const uy = Math.sin(beamAngle);
                const along = relX * ux + relY * uy;
                const perp = Math.abs(-relX * uy + relY * ux);
                return Math.abs(along) <= halfLen && perp <= geom.halfWidth;
              })
                ? 1.15
                : 0;
            };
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
            strikes = (at) => Number(away(at) < geom.radius);
          }

          // Rotate enemy / boss attack pattern
          enemy.attackKind = this.nextEnemyAttackKind(enemy, now, distance);

          if (enemy.hp > 0 && !(enemy.statusBlindUntil && now < enemy.statusBlindUntil))
            this.strikeAll((at) => Math.round(baseDamage * strikes(at)), now);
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
          if (enemy.isBoss || activeMobWindups < mostWindups) {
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
    }
    return urgentSnapshot;
  }
}

for (const key of [
  'hp',
  'account',
  'nextAction',
  'busy',
  'tradeBusy',
  'potionBusy',
  'flushPromise',
  'pendingLoot',
  'pendingProgressFloor',
  'nextLootRetry',
  'dailyDateKey',
  'taken',
  'journey',
  'shield',
  'surgeReadyAt',
  'iceReadyAt',
  'lastDodgeAt',
  'slipped',
  'riposte',
  'sureNext',
  'edge',
  'sealReadyAt',
  'queued',
  'arcWeight',
  'embers',
  'drunk',
  'comboCount',
  'comboExpiresAt',
  'chained',
  'basicComboStep',
  'basicComboUntil',
  'lastCounterAt',
  'dodgeCooldownUntil',
  'lastVolley',
  'dodgeInvulnUntil',
  'dodge',
  'rush',
  'blows',
  'drawing',
  'shelteredUntil',
  'secretReadyAt',
  'chainNext',
  'potionCooldownUntil',
  'usedPotionRequestIds',
  'hazardNextTick',
  'decoys',
  'combat',
] as const satisfies readonly (keyof Explorer)[])
  Object.defineProperty(CaveRoom.prototype, key, {
    configurable: true,
    get(this: { who: Explorer }) {
      return this.who[key];
    },
    set(this: { who: Record<string, unknown> }, value: unknown) {
      this.who[key] = value;
    },
  });
