import { LaneNavigator } from './navigation.js';
import {
  VAL_AGENTS,
  VAL_AGENT_IDS,
  VAL_ECONOMY,
  getValModeRules,
  VAL_SHIELDS,
  VAL_TIMERS,
  VAL_WEAPONS,
  createDefaultWeaponAmmo,
} from './catalog.js';
import {
  ASCENT_ATTACK_SPAWNS,
  ASCENT_BOT_ROUTES,
  ASCENT_DEFENSE_SPAWNS,
  ASCENT_DEPTH,
  ASCENT_MAP_RAMPS,
  ASCENT_RANGE_BOT_SPAWNS,
  ASCENT_RANGE_PLAYER_SPAWN,
  ASCENT_SITES,
  ASCENT_WIDTH,
  VAL_PLAYER_EYE_CROUCH,
  VAL_PLAYER_EYE_STAND,
  VAL_PLAYER_HEIGHT_STAND,
  VAL_PLAYER_JUMP_VEL,
  VAL_PLAYER_RADIUS,
  getActiveMapBoxes,
  getFloorHeightAt,
  getSiteAtPosition,
  hasLineOfSight3D,
  isPointInsideAnyBox,
  rayIntersectsPlayerHitbox,
  raycastBoxes3D,
  resolvePlayerMovement3D,
  valAimToDirection,
  valDirectionToAim,
  valGetRightVector,
} from './map.js';
import type {
  ValAbilitySlot,
  ValActionResult,
  ValAgentId,
  ValBuyItemKind,
  ValBuyableAbilitySlot,
  ValChamberTrap,
  ValFireZone,
  ValGameMode,
  ValIceWallSegment,
  ValLeerEye,
  ValLobbySummary,
  ValMapBox,
  ValMatchConfig,
  ValMatchSnapshot,
  ValOrbitalStrike,
  ValParticipantState,
  ValPhase,
  ValPlayerInput,
  ValProjectile,
  ValReconBolt,
  ValRoundEndReason,
  ValShieldId,
  ValShootOptions,
  ValSlowZone,
  ValSmokeZone,
  ValSoulOrb,
  ValSpikeState,
  ValStimBeacon,
  ValTeam,
  ValTransientEvent,
  ValTransientEventKind,
  ValUseAbilityOptions,
  ValWeaponId,
  ValWeaponSlot,
} from './types.js';

interface PurchaseRecord {
  kind: ValBuyItemKind;
  itemId: string;
  price: number;
  prevWeapon?: ValWeaponId | null;
  weaponSlot?: 'primary' | 'secondary';
  prevShield?: number;
  prevMaxShield?: number;
}

interface BotMemory {
  routeId: string;
  waypointIdx: number;
  nextAbilityAt: number;
  nextDecisionAt: number;
  strafeDir: -1 | 1;
  bend?: { x: number; z: number; until: number };
  lastSeenEnemyPos: { x: number; y: number; z: number; at: number } | null;
}

const BOT_NAMES_ATTACK = [
  'Bão Tố [Bot]',
  'Hỏa Long [Bot]',
  'Bóng Đêm [Bot]',
  'Ưng Nhãn [Bot]',
  'Băng Tâm [Bot]',
];

const BOT_NAMES_DEFENSE = [
  'Phong Thần [Bot]',
  'Xích Hỏa [Bot]',
  'U Minh [Bot]',
  'Thợ Săn [Bot]',
  'Ngọc Bích [Bot]',
];

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(current: number, target: number, maxDelta: number): number {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxDelta) return target;
  return normalizeAngle(current + Math.sign(diff) * maxDelta);
}

function distPointToRaySegmentSq(
  px: number,
  py: number,
  pz: number,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
): { distSq: number; t: number } {
  const lx = px - ox;
  const ly = py - oy;
  const lz = pz - oz;
  const t = clamp(lx * dx + ly * dy + lz * dz, 0, maxDist);
  const cx = ox + dx * t - px;
  const cy = oy + dy * t - py;
  const cz = oz + dz * t - pz;
  return { distSq: cx * cx + cy * cy + cz * cz, t };
}

export class ValorantMatchSim {
  readonly matchId: string;
  hostId: string;
  hostName: string;
  mode: ValGameMode;
  readonly mapName = 'ben_gom' as const;
  readonly createdAt: number;

  private rng: () => number;
  private nowMs = 1_000;
  private phase: ValPhase = 'lobby';
  private phaseEndsAt = 0;
  private roundNumber = 0;
  private halftimeSwapped = false;
  private scoreAttack = 0;
  private scoreDefense = 0;
  private lossStreakAttack = 0;
  private lossStreakDefense = 0;
  private lastRoundWinner: ValTeam | null = null;
  private lastRoundReason: ValRoundEndReason | null = null;
  private matchWinner: ValTeam | null = null;

  private participants = new Map<string, ValParticipantState>();
  private smokes: ValSmokeZone[] = [];
  private fires: ValFireZone[] = [];
  private slows: ValSlowZone[] = [];
  private iceWalls: ValIceWallSegment[] = [];
  private reconBolts: ValReconBolt[] = [];
  private leerEyes: ValLeerEye[] = [];
  private soulOrbs: ValSoulOrb[] = [];
  private stimBeacons: ValStimBeacon[] = [];
  private orbitalStrikes: ValOrbitalStrike[] = [];
  private chamberTraps: ValChamberTrap[] = [];
  private projectiles: ValProjectile[] = [];
  private events: ValTransientEvent[] = [];

  private spike: ValSpikeState = {
    status: 'dropped',
    carrierId: null,
    planterId: null,
    defuserId: null,
    site: null,
    x: 24,
    y: 0,
    z: 35,
    plantProgress: 0,
    defuseProgress: 0,
    defuseCheckpoint: false,
    detonateAt: 0,
  };

  private nextEntityId = 1;
  private nextEventId = 1;
  private nextSpikeBeepAt = 0;

  private roundPurchases = new Map<string, PurchaseRecord[]>();
  private roundKills = new Map<string, number>();
  private reloadingWeapon = new Map<string, ValWeaponId>();
  private spikeHolding = new Map<string, boolean>();
  private healRates = new Map<string, number>();
  private healCarry = new Map<string, number>();
  private devourHealCarry = new Map<string, number>();
  private dotDamageCarry = new Map<string, number>();
  private orbitalDamageCarry = new Map<string, number>();
  private fortifiedIceWalls = new Set<string>();
  private damageContributors = new Map<string, Map<string, number>>();
  private paranoiaHits = new Map<string, Set<string>>();
  private lastShotAt = new Map<string, number>();
  private inputAppliedThisStep = new Set<string>();
  private lanes?: LaneNavigator;
  private laneVersion = '';
  private botMemory = new Map<string, BotMemory>();
  private rangeRespawnAt = new Map<string, number>();

  constructor(config: ValMatchConfig) {
    this.matchId = config.matchId;
    this.hostId = config.hostId;
    this.hostName = config.hostName;
    this.mode = config.mode;
    this.createdAt = Date.now();
    this.rng = createSeededRng(config.seed ?? 20260417);

    if (config.autoAddHost !== false) {
      this.addHuman(config.hostId, config.hostName, 'attack');
    }
  }

  getNow(): number {
    return this.nowMs;
  }

  getPhase(): ValPhase {
    return this.phase;
  }

  getMode(): ValGameMode {
    return this.mode;
  }

  getParticipant(id: string): ValParticipantState | undefined {
    return this.participants.get(id);
  }

  getActiveBoxes(): ValMapBox[] {
    return getActiveMapBoxes(this.mode, this.phase === 'buy', this.iceWalls);
  }

  getActiveSmokes(): ValSmokeZone[] {
    return this.smokes.filter((s) => this.nowMs >= s.bloomAt);
  }

  getMaxHumans(): number {
    switch (this.mode) {
      case 'duel_1v1':
        return 2;
      case 'range':
        return 1;
      case 'coop_bots':
        return 5;
      case 'swiftplay_5v5':
      case 'competitive_5v5':
        return 10;
    }
  }

  getTeamCapacity(): number {
    return this.mode === 'duel_1v1' ? 1 : 5;
  }

  getLobbySummary(): ValLobbySummary {
    let humanCount = 0;
    let attackCount = 0;
    let defenseCount = 0;
    for (const p of this.participants.values()) {
      if (!p.isBot) humanCount += 1;
      if (p.team === 'attack') attackCount += 1;
      else defenseCount += 1;
    }
    return {
      matchId: this.matchId,
      hostId: this.hostId,
      hostName: this.hostName,
      mode: this.mode,
      mapName: this.mapName,
      phase: this.phase,
      humanCount,
      maxHumans: this.getMaxHumans(),
      attackCount,
      defenseCount,
      scoreAttack: this.scoreAttack,
      scoreDefense: this.scoreDefense,
      roundNumber: this.roundNumber,
      createdAt: this.createdAt,
    };
  }

  getSnapshot(_forViewerId?: string): ValMatchSnapshot {
    const participants: ValParticipantState[] = [];
    for (const p of this.participants.values()) {
      participants.push({
        ...p,
        ammo: { ...p.ammo },
        abilityCharges: { ...p.abilityCharges },
        abilityCooldownUntil: { ...p.abilityCooldownUntil },
        runItBackAnchor: p.runItBackAnchor ? { ...p.runItBackAnchor } : null,
        shroudedStep: p.shroudedStep ? { ...p.shroudedStep } : null,
        omenUltTarget: p.omenUltTarget ? { ...p.omenUltTarget } : null,
        devourOrbPos: p.devourOrbPos ? { ...p.devourOrbPos } : null,
        chamberAnchor: p.chamberAnchor ? { ...p.chamberAnchor } : null,
      });
    }
    return {
      matchId: this.matchId,
      hostId: this.hostId,
      hostName: this.hostName,
      mode: this.mode,
      mapName: this.mapName,
      phase: this.phase,
      now: this.nowMs,
      phaseEndsAt: this.phaseEndsAt,
      roundNumber: this.roundNumber,
      roundsToWin: getValModeRules(this.mode).roundsToWin,
      halftimeAfterRound: getValModeRules(this.mode).halftimeAfterRound,
      halftimeSwapped: this.halftimeSwapped,
      scoreAttack: this.scoreAttack,
      scoreDefense: this.scoreDefense,
      lossStreakAttack: this.lossStreakAttack,
      lossStreakDefense: this.lossStreakDefense,
      lastRoundWinner: this.lastRoundWinner,
      lastRoundReason: this.lastRoundReason,
      matchWinner: this.matchWinner,
      spike: { ...this.spike },
      participants,
      smokes: this.smokes.map((s) => ({ ...s })),
      fires: this.fires.map((f) => ({ ...f })),
      slows: this.slows.map((s) => ({ ...s })),
      iceWalls: this.iceWalls.map((w) => ({ ...w })),
      reconBolts: this.reconBolts.map((b) => ({ ...b })),
      leerEyes: this.leerEyes.map((e) => ({ ...e })),
      soulOrbs: this.soulOrbs.map((o) => ({ ...o })),
      stimBeacons: this.stimBeacons.map((b) => ({ ...b })),
      orbitalStrikes: this.orbitalStrikes.map((o) => ({ ...o })),
      chamberTraps: this.chamberTraps.map((t) => ({ ...t })),
      projectiles: this.projectiles.map((pr) => ({ ...pr })),
      events: this.events.map((e) => ({ ...e })),
    };
  }

  private createParticipant(
    id: string,
    name: string,
    isBot: boolean,
    team: ValTeam,
    agent: ValAgentId | null = null,
  ): ValParticipantState {
    const agentSpec = agent ? VAL_AGENTS[agent] : null;
    return {
      id,
      name,
      isBot,
      team,
      agent,
      agentLocked: isBot && agent !== null,
      alive: true,
      x: team === 'attack' ? 10 : 14.5,
      y: 0,
      z: team === 'attack' ? 35.5 : 2.8,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: team === 'attack' ? 0 : Math.PI,
      pitch: 0,
      crouch: false,
      walking: false,
      grounded: true,
      hp: 100,
      maxHp: 100,
      shield: 0,
      maxShield: 0,
      creds: this.mode === 'range' ? VAL_ECONOMY.maxCreds : VAL_ECONOMY.pistolCreds,
      kills: 0,
      deaths: 0,
      assists: 0,
      headshots: 0,
      damageDealt: 0,
      ultPoints: 0,
      ultMax: agentSpec ? agentSpec.ultCost : 7,
      activeSlot: 'secondary',
      primary: null,
      secondary: 'classic',
      ammo: createDefaultWeaponAmmo(),
      reloadingUntil: 0,
      nextFireAt: 0,
      equipUntil: 0,
      abilityCharges: {
        C: agentSpec ? agentSpec.abilities.C.freeChargesPerRound : 0,
        Q: agentSpec ? agentSpec.abilities.Q.freeChargesPerRound : 0,
        E: agentSpec ? agentSpec.abilities.E.freeChargesPerRound : 1,
      },
      abilityCooldownUntil: { C: 0, Q: 0, E: 0 },
      eSignatureKills: 0,
      tailwindReadyUntil: 0,
      dashUntil: 0,
      dashVx: 0,
      dashVz: 0,
      bladeStormKnives: 0,
      runItBackAnchor: null,
      phoenixReformUntil: 0,
      shroudedStep: null,
      omenUltTarget: null,
      huntersFuryShots: 0,
      huntersFuryUntil: 0,
      empressUntil: 0,
      devourUntil: 0,
      devourOrbPos: null,
      dismissUntil: 0,
      stimBuffUntil: 0,
      headhunterAmmo: agent === 'chamber' && this.mode === 'range' ? 8 : 0,
      headhunterActive: false,
      tourDeForceAmmo: 0,
      tourDeForceActive: false,
      chamberAnchor: null,
      flashUntil: 0,
      flashStrength: 0,
      nearsightUntil: 0,
      revealUntil: 0,
      slowUntil: 0,
      taggedUntil: 0,
      healUntil: 0,
      buyReady: false,
      makingNoise: false,
      lastDamageAt: 0,
      lastKillerId: null,
    };
  }

  private countTeam(team: ValTeam, humansOnly = false): number {
    let n = 0;
    for (const p of this.participants.values()) {
      if (p.team === team && (!humansOnly || !p.isBot)) n += 1;
    }
    return n;
  }

  private countHumans(): number {
    let n = 0;
    for (const p of this.participants.values()) {
      if (!p.isBot) n += 1;
    }
    return n;
  }

  private chooseJoinTeam(preferred?: ValTeam): ValTeam {
    if (this.mode === 'coop_bots' || this.mode === 'range') {
      return 'attack';
    }
    const cap = this.getTeamCapacity();
    const atk = this.countTeam('attack', true);
    const def = this.countTeam('defense', true);
    if (preferred === 'attack' && atk < cap) return 'attack';
    if (preferred === 'defense' && def < cap) return 'defense';
    return atk <= def ? 'attack' : 'defense';
  }

  addHuman(id: string, name: string, preferredTeam?: ValTeam): ValActionResult {
    const existing = this.participants.get(id);
    if (existing) {
      existing.name = name;
      existing.isBot = false;
      if (preferredTeam && this.phase === 'lobby') {
        this.switchTeam(id, preferredTeam);
      }
      return { ok: true };
    }

    if (this.phase !== 'lobby' && this.phase !== 'agent_select') {
      return { ok: false, reason: 'match_already_started' };
    }
    if (this.countHumans() >= this.getMaxHumans()) {
      return { ok: false, reason: 'lobby_full' };
    }

    const team = this.chooseJoinTeam(preferredTeam);
    const participant = this.createParticipant(id, name, false, team);
    this.participants.set(id, participant);
    return { ok: true };
  }

  removeHuman(id: string): ValActionResult {
    const p = this.participants.get(id);
    if (!p) return { ok: false, reason: 'not_found' };

    if (this.phase === 'lobby' || this.phase === 'agent_select' || this.mode === 'range') {
      this.participants.delete(id);
      this.spikeHolding.delete(id);
      if (this.hostId === id) {
        const nextHuman = [...this.participants.values()].find((m) => !m.isBot);
        if (nextHuman) {
          this.hostId = nextHuman.id;
          this.hostName = nextHuman.name;
        }
      }
      return { ok: true };
    }

    // Mid-match disconnect: promote slot to Bot so team isn't short-handed
    p.isBot = true;
    p.name = `${p.name} [Bot]`;
    this.spikeHolding.delete(id);
    if (this.hostId === id) {
      const nextHuman = [...this.participants.values()].find((m) => !m.isBot);
      if (nextHuman) {
        this.hostId = nextHuman.id;
        this.hostName = nextHuman.name;
      }
    }
    return { ok: true };
  }

  switchTeam(id: string, team: ValTeam): ValActionResult {
    if (this.phase !== 'lobby') {
      return { ok: false, reason: 'not_in_lobby' };
    }
    if (this.mode === 'coop_bots' || this.mode === 'range') {
      return { ok: false, reason: 'team_locked_for_mode' };
    }
    const p = this.participants.get(id);
    if (!p) return { ok: false, reason: 'not_found' };
    if (p.team === team) return { ok: true };
    if (this.countTeam(team, true) >= this.getTeamCapacity()) {
      return { ok: false, reason: 'team_full' };
    }
    p.team = team;
    return { ok: true };
  }

  startAgentSelect(): ValActionResult {
    if (this.phase !== 'lobby') {
      return { ok: false, reason: 'invalid_phase' };
    }
    if (this.countHumans() === 0) {
      return { ok: false, reason: 'no_humans' };
    }
    this.phase = 'agent_select';
    this.phaseEndsAt = this.nowMs + VAL_TIMERS.agentSelectMs;
    return { ok: true };
  }

  private getAvailableAgentForTeam(team: ValTeam, excludeId?: string): ValAgentId {
    const taken = new Set<ValAgentId>();
    for (const p of this.participants.values()) {
      if (p.team === team && p.id !== excludeId && p.agent) {
        taken.add(p.agent);
      }
    }
    for (const id of VAL_AGENT_IDS) {
      if (!taken.has(id)) return id;
    }
    return 'jett';
  }

  pickAgent(id: string, agent: ValAgentId): ValActionResult {
    if (this.phase !== 'agent_select') {
      return { ok: false, reason: 'not_agent_select' };
    }
    const p = this.participants.get(id);
    if (!p) return { ok: false, reason: 'not_found' };
    if (p.agentLocked) return { ok: false, reason: 'already_locked' };

    for (const other of this.participants.values()) {
      if (other.id !== id && other.team === p.team && other.agent === agent) {
        return { ok: false, reason: 'agent_taken_on_team' };
      }
    }

    p.agent = agent;
    p.ultMax = VAL_AGENTS[agent].ultCost;
    return { ok: true };
  }

  lockAgent(id: string): ValActionResult {
    if (this.phase !== 'agent_select') {
      return { ok: false, reason: 'not_agent_select' };
    }
    const p = this.participants.get(id);
    if (!p) return { ok: false, reason: 'not_found' };
    if (!p.agent) {
      p.agent = this.getAvailableAgentForTeam(p.team, p.id);
      p.ultMax = VAL_AGENTS[p.agent].ultCost;
    }
    p.agentLocked = true;

    const allHumansLocked = [...this.participants.values()].every((m) => m.isBot || m.agentLocked);
    if (allHumansLocked) {
      this.finalizeAgentSelectAndStartMatch();
    }
    return { ok: true };
  }

  startQuickMatch(humanId: string, humanName: string, mode: ValGameMode, agent: ValAgentId): ValActionResult {
    this.mode = mode;
    this.hostId = humanId;
    this.hostName = humanName;
    this.participants.clear();
    this.resetMatchTrackers();

    const human = this.createParticipant(humanId, humanName, false, 'attack', agent);
    human.agentLocked = true;
    human.ultMax = VAL_AGENTS[agent].ultCost;
    this.participants.set(humanId, human);

    this.finalizeAgentSelectAndStartMatch();
    return { ok: true };
  }

  private resetMatchTrackers(): void {
    this.roundNumber = 0;
    this.halftimeSwapped = false;
    this.scoreAttack = 0;
    this.scoreDefense = 0;
    this.lossStreakAttack = 0;
    this.lossStreakDefense = 0;
    this.lastRoundWinner = null;
    this.lastRoundReason = null;
    this.matchWinner = null;
    this.smokes = [];
    this.fires = [];
    this.slows = [];
    this.iceWalls = [];
    this.reconBolts = [];
    this.leerEyes = [];
    this.soulOrbs = [];
    this.stimBeacons = [];
    this.orbitalStrikes = [];
    this.chamberTraps = [];
    this.projectiles = [];
    this.events = [];
    this.roundPurchases.clear();
    this.roundKills.clear();
    this.reloadingWeapon.clear();
    this.spikeHolding.clear();
    this.healRates.clear();
    this.healCarry.clear();
    this.devourHealCarry.clear();
    this.dotDamageCarry.clear();
    this.orbitalDamageCarry.clear();
    this.fortifiedIceWalls.clear();
    this.damageContributors.clear();
    this.paranoiaHits.clear();
    this.lastShotAt.clear();
    this.botMemory.clear();
    this.rangeRespawnAt.clear();
  }

  private finalizeAgentSelectAndStartMatch(): void {
    // Auto-assign unlocked humans
    for (const p of this.participants.values()) {
      if (!p.agent) {
        p.agent = this.getAvailableAgentForTeam(p.team, p.id);
      }
      p.ultMax = VAL_AGENTS[p.agent].ultCost;
      p.agentLocked = true;
    }

    // Fill bots according to mode
    if (this.mode === 'range') {
      // Remove any existing bots and spawn 5 range bots
      for (const [k, v] of this.participants.entries()) {
        if (v.isBot) this.participants.delete(k);
      }
      for (let i = 0; i < 5; i++) {
        const agent = VAL_AGENT_IDS[i % VAL_AGENT_IDS.length] ?? 'jett';
        const botId = `bot_range_${i + 1}`;
        const bot = this.createParticipant(botId, `Bia Tập ${i + 1} [Bot]`, true, 'defense', agent);
        bot.creds = VAL_ECONOMY.maxCreds;
        this.participants.set(botId, bot);
      }
    } else {
      const targetPerTeam = this.mode === 'duel_1v1' ? 1 : 5;
      const fillTeam = (team: ValTeam) => {
        let count = this.countTeam(team);
        let idx = 0;
        const names = team === 'attack' ? BOT_NAMES_ATTACK : BOT_NAMES_DEFENSE;
        while (count < targetPerTeam) {
          const agent = this.getAvailableAgentForTeam(team);
          const botId = `bot_${team}_${count + 1}_${this.nextEntityId++}`;
          const botName = names[idx % names.length] ?? `Chiến Binh ${count + 1} [Bot]`;
          const bot = this.createParticipant(botId, botName, true, team, agent);
          this.participants.set(botId, bot);
          count += 1;
          idx += 1;
        }
      };
      fillTeam('attack');
      fillTeam('defense');
    }

    this.startRound(1, true);
  }

  private startRound(roundNum: number, pistolReset: boolean): void {
    this.roundNumber = roundNum;
    this.lastRoundWinner = null;
    this.lastRoundReason = null;

    this.smokes = [];
    this.fires = [];
    this.slows = [];
    this.iceWalls = [];
    this.reconBolts = [];
    this.leerEyes = [];
    this.soulOrbs = [];
    this.stimBeacons = [];
    this.orbitalStrikes = [];
    this.chamberTraps = [];
    this.projectiles = [];
    this.roundPurchases.clear();
    this.roundKills.clear();
    this.reloadingWeapon.clear();
    this.spikeHolding.clear();
    this.healRates.clear();
    this.healCarry.clear();
    this.devourHealCarry.clear();
    this.dotDamageCarry.clear();
    this.orbitalDamageCarry.clear();
    this.fortifiedIceWalls.clear();
    this.damageContributors.clear();
    this.paranoiaHits.clear();
    this.rangeRespawnAt.clear();

    const attackers: ValParticipantState[] = [];
    const defenders: ValParticipantState[] = [];
    for (const p of this.participants.values()) {
      if (p.team === 'attack') attackers.push(p);
      else defenders.push(p);
    }

    const resetParticipant = (p: ValParticipantState, spawnIdx: number) => {
      const agent = p.agent ?? 'jett';
      const spec = VAL_AGENTS[agent];
      const survivedPrev = !pistolReset && roundNum > 1 && p.alive;

      let spawn =
        p.team === 'attack'
          ? (ASCENT_ATTACK_SPAWNS[spawnIdx % ASCENT_ATTACK_SPAWNS.length] ?? ASCENT_ATTACK_SPAWNS[0]!)
          : (ASCENT_DEFENSE_SPAWNS[spawnIdx % ASCENT_DEFENSE_SPAWNS.length] ?? ASCENT_DEFENSE_SPAWNS[0]!);

      if (this.mode === 'range') {
        spawn = p.isBot
          ? (ASCENT_RANGE_BOT_SPAWNS[spawnIdx % ASCENT_RANGE_BOT_SPAWNS.length] ??
            ASCENT_RANGE_BOT_SPAWNS[0]!)
          : ASCENT_RANGE_PLAYER_SPAWN;
      }

      p.alive = true;
      p.x = spawn.x;
      p.y = spawn.y;
      p.z = spawn.z;
      p.vx = 0;
      p.vy = 0;
      p.vz = 0;
      p.yaw = spawn.yaw;
      p.pitch = 0;
      p.crouch = false;
      p.walking = false;
      p.grounded = true;
      p.hp = 100;
      p.maxHp = 100;
      p.buyReady = false;
      p.makingNoise = false;
      p.reloadingUntil = 0;
      p.nextFireAt = 0;
      p.equipUntil = 0;
      p.eSignatureKills = 0;
      p.tailwindReadyUntil = 0;
      p.dashUntil = 0;
      p.dashVx = 0;
      p.dashVz = 0;
      p.bladeStormKnives = 0;
      p.runItBackAnchor = null;
      p.phoenixReformUntil = 0;
      p.shroudedStep = null;
      p.omenUltTarget = null;
      p.huntersFuryShots = 0;
      p.huntersFuryUntil = 0;
      p.empressUntil = 0;
      p.devourUntil = 0;
      p.devourOrbPos = null;
      p.dismissUntil = 0;
      p.stimBuffUntil = 0;
      p.headhunterActive = false;
      p.tourDeForceAmmo = 0;
      p.tourDeForceActive = false;
      p.chamberAnchor = null;
      p.flashUntil = 0;
      p.flashStrength = 0;
      p.nearsightUntil = 0;
      p.revealUntil = 0;
      p.slowUntil = 0;
      p.taggedUntil = 0;
      p.healUntil = 0;
      p.abilityCooldownUntil = { C: 0, Q: 0, E: 0 };

      if (this.mode === 'range') {
        p.creds = VAL_ECONOMY.maxCreds;
        p.primary = p.isBot ? null : (p.primary ?? 'vandal');
        p.secondary = 'classic';
        p.activeSlot = p.primary ? 'primary' : 'secondary';
        p.shield = p.isBot ? 0 : 50;
        p.maxShield = p.isBot ? 0 : 50;
        p.ultPoints = p.isBot ? 0 : spec.ultCost;
        p.abilityCharges = {
          C: spec.abilities.C.maxCharges,
          Q: spec.abilities.Q.maxCharges,
          E: spec.abilities.E.maxCharges,
        };
      } else if (pistolReset) {
        p.creds = VAL_ECONOMY.pistolCreds;
        p.primary = null;
        p.secondary = 'classic';
        p.activeSlot = 'secondary';
        p.shield = 0;
        p.maxShield = 0;
        if (this.halftimeSwapped && roundNum === getValModeRules(this.mode).halftimeAfterRound + 1) {
          p.ultPoints = 0;
        }
        p.abilityCharges = {
          C: spec.abilities.C.freeChargesPerRound,
          Q: spec.abilities.Q.freeChargesPerRound,
          E: spec.abilities.E.freeChargesPerRound,
        };
      } else {
        if (!survivedPrev) {
          p.primary = null;
          p.secondary = 'classic';
          p.shield = 0;
          p.maxShield = 0;
        }
        p.activeSlot = p.primary ? 'primary' : 'secondary';
        p.abilityCharges = {
          C: Math.max(p.abilityCharges.C, spec.abilities.C.freeChargesPerRound),
          Q: Math.max(p.abilityCharges.Q, spec.abilities.Q.freeChargesPerRound),
          E: Math.max(p.abilityCharges.E, spec.abilities.E.freeChargesPerRound),
        };
      }

      p.headhunterAmmo = agent === 'chamber' ? p.abilityCharges.Q : 0;
      p.ammo = createDefaultWeaponAmmo();
    };

    attackers.forEach((p, idx) => resetParticipant(p, idx));
    defenders.forEach((p, idx) => resetParticipant(p, idx));

    // Setup Spike
    if (this.mode === 'range') {
      this.spike = {
        status: 'dropped',
        carrierId: null,
        planterId: null,
        defuserId: null,
        site: null,
        x: 24,
        y: 0,
        z: 35,
        plantProgress: 0,
        defuseProgress: 0,
        defuseCheckpoint: false,
        detonateAt: 0,
      };
    } else {
      const carrier = attackers.find((a) => !a.isBot) ?? attackers[0] ?? null;
      this.spike = {
        status: carrier ? 'carried' : 'dropped',
        carrierId: carrier ? carrier.id : null,
        planterId: null,
        defuserId: null,
        site: null,
        x: carrier ? carrier.x : 10,
        y: 0,
        z: carrier ? carrier.z : 35.5,
        plantProgress: 0,
        defuseProgress: 0,
        defuseCheckpoint: false,
        detonateAt: 0,
      };
    }

    // Assign fresh bot routes & run bot buy phase immediately
    this.assignBotRoutes();

    if (this.mode === 'range') {
      this.phase = 'combat';
      this.phaseEndsAt = this.nowMs + 3_600_000;
      this.emitEvent('round_banner', { label: 'PHÒNG TẬP BẮN — CYBERNET FPS' });
    } else {
      this.phase = 'buy';
      this.phaseEndsAt = this.nowMs + getValModeRules(this.mode).buyMs;
      this.runBotBuyPhase();
      this.emitEvent('round_banner', { label: `HIỆP ${roundNum} — GIAI ĐOẠN MUA SẮM` });
    }
  }

  private emitEvent(
    kind: ValTransientEventKind,
    payload: Omit<ValTransientEvent, 'id' | 'at' | 'kind'> = {},
  ): void {
    this.events.push({
      id: this.nextEventId++,
      at: this.nowMs,
      kind,
      ...payload,
    });
    if (this.events.length > 140) {
      this.events.splice(0, this.events.length - 140);
    }
  }

  // ==================== BUY PHASE & ECONOMY ====================

  buyItem(id: string, itemKind: ValBuyItemKind, itemId: string): ValActionResult {
    if (this.phase !== 'buy' && this.mode !== 'range') {
      return { ok: false, reason: 'not_buy_phase' };
    }
    const p = this.participants.get(id);
    if (!p || !p.alive) return { ok: false, reason: 'invalid_player' };

    const purchases = this.roundPurchases.get(id) ?? [];

    if (itemKind === 'weapon') {
      if (!(itemId in VAL_WEAPONS) || itemId === 'knife') {
        return { ok: false, reason: 'invalid_weapon' };
      }
      const wId = itemId as ValWeaponId;
      const spec = VAL_WEAPONS[wId];
      if (spec.slot === 'melee') return { ok: false, reason: 'invalid_weapon' };

      // Check if replacing a weapon of the same slot bought THIS round -> auto refund first
      let refundIdx = -1;
      for (let i = purchases.length - 1; i >= 0; i--) {
        const rec = purchases[i];
        if (rec && rec.kind === 'weapon' && rec.weaponSlot === spec.slot) {
          refundIdx = i;
          break;
        }
      }
      const refundable = refundIdx >= 0 ? (purchases[refundIdx]?.price ?? 0) : 0;
      const netCost = spec.price - refundable;
      if (this.mode !== 'range' && p.creds < netCost) {
        return { ok: false, reason: 'insufficient_creds' };
      }

      let prevWeapon: ValWeaponId | null = spec.slot === 'primary' ? p.primary : p.secondary;
      if (refundIdx >= 0) {
        const oldRec = purchases[refundIdx]!;
        prevWeapon = oldRec.prevWeapon ?? null;
        if (this.mode !== 'range') {
          p.creds = Math.min(VAL_ECONOMY.maxCreds, p.creds + oldRec.price);
        }
        purchases.splice(refundIdx, 1);
      }

      if (this.mode !== 'range') {
        p.creds -= spec.price;
      }

      if (spec.slot === 'primary') {
        p.primary = wId;
        p.activeSlot = 'primary';
      } else {
        p.secondary = wId;
        p.activeSlot = 'secondary';
      }
      p.ammo[wId] = { mag: spec.magSize, reserve: spec.reserveMax };

      purchases.push({
        kind: 'weapon',
        itemId: wId,
        price: spec.price,
        prevWeapon,
        weaponSlot: spec.slot,
      });
      this.roundPurchases.set(id, purchases);
      return { ok: true };
    }

    if (itemKind === 'shield') {
      if (itemId !== 'light' && itemId !== 'heavy') {
        return { ok: false, reason: 'invalid_shield' };
      }
      const sId = itemId as ValShieldId;
      const spec = VAL_SHIELDS[sId];
      if (p.shield >= spec.points && p.maxShield >= spec.points) {
        return { ok: false, reason: 'already_equipped' };
      }

      // Refund shield bought earlier in same Buy Phase if upgrading/swapping
      let refundIdx = -1;
      for (let i = purchases.length - 1; i >= 0; i--) {
        if (purchases[i]?.kind === 'shield') {
          refundIdx = i;
          break;
        }
      }
      const refundable = refundIdx >= 0 ? (purchases[refundIdx]?.price ?? 0) : 0;
      if (this.mode !== 'range' && p.creds + refundable < spec.price) {
        return { ok: false, reason: 'insufficient_creds' };
      }

      let prevShield = p.shield;
      let prevMaxShield = p.maxShield;
      if (refundIdx >= 0) {
        const oldRec = purchases[refundIdx]!;
        prevShield = oldRec.prevShield ?? 0;
        prevMaxShield = oldRec.prevMaxShield ?? 0;
        if (this.mode !== 'range') {
          p.creds = Math.min(VAL_ECONOMY.maxCreds, p.creds + oldRec.price);
        }
        purchases.splice(refundIdx, 1);
      }

      if (this.mode !== 'range') {
        p.creds -= spec.price;
      }
      p.shield = spec.points;
      p.maxShield = spec.points;

      purchases.push({
        kind: 'shield',
        itemId: sId,
        price: spec.price,
        prevShield,
        prevMaxShield,
      });
      this.roundPurchases.set(id, purchases);
      return { ok: true };
    }

    if (itemKind === 'ability') {
      if (itemId !== 'C' && itemId !== 'Q' && itemId !== 'E') {
        return { ok: false, reason: 'invalid_ability' };
      }
      const slot = itemId as ValBuyableAbilitySlot;
      const agent = p.agent ?? 'jett';
      const ab = VAL_AGENTS[agent].abilities[slot];
      if (ab.cost <= 0) return { ok: false, reason: 'ability_not_buyable' };
      if (p.abilityCharges[slot] >= ab.maxCharges) {
        return { ok: false, reason: 'max_charges_reached' };
      }
      if (this.mode !== 'range' && p.creds < ab.cost) {
        return { ok: false, reason: 'insufficient_creds' };
      }
      if (this.mode !== 'range') {
        p.creds -= ab.cost;
      }
      p.abilityCharges[slot] += 1;
      if (agent === 'chamber' && slot === 'Q') {
        p.headhunterAmmo = p.abilityCharges.Q;
      }
      purchases.push({
        kind: 'ability',
        itemId: slot,
        price: ab.cost,
      });
      this.roundPurchases.set(id, purchases);
      return { ok: true };
    }

    return { ok: false, reason: 'unknown_item_kind' };
  }

  sellItem(id: string, itemKind: ValBuyItemKind, itemId: string): ValActionResult {
    if (this.phase !== 'buy' && this.mode !== 'range') {
      return { ok: false, reason: 'not_buy_phase' };
    }
    const p = this.participants.get(id);
    if (!p || !p.alive) return { ok: false, reason: 'invalid_player' };

    const purchases = this.roundPurchases.get(id);
    if (!purchases || purchases.length === 0) {
      return { ok: false, reason: 'nothing_to_sell' };
    }

    let foundIdx = -1;
    for (let i = purchases.length - 1; i >= 0; i--) {
      const rec = purchases[i];
      if (rec && rec.kind === itemKind && rec.itemId === itemId) {
        foundIdx = i;
        break;
      }
    }
    if (foundIdx < 0) {
      return { ok: false, reason: 'not_purchased_this_round' };
    }

    const rec = purchases[foundIdx]!;
    purchases.splice(foundIdx, 1);

    if (this.mode !== 'range') {
      p.creds = Math.min(VAL_ECONOMY.maxCreds, p.creds + rec.price);
    }

    if (rec.kind === 'weapon') {
      if (rec.weaponSlot === 'primary') {
        p.primary = rec.prevWeapon ?? null;
        if (!p.primary && p.activeSlot === 'primary') {
          p.activeSlot = 'secondary';
        }
      } else {
        p.secondary = rec.prevWeapon ?? 'classic';
      }
    } else if (rec.kind === 'shield') {
      p.shield = rec.prevShield ?? 0;
      p.maxShield = rec.prevMaxShield ?? 0;
    } else if (rec.kind === 'ability') {
      const slot = rec.itemId as ValBuyableAbilitySlot;
      p.abilityCharges[slot] = Math.max(0, p.abilityCharges[slot] - 1);
      if (p.agent === 'chamber' && slot === 'Q') {
        p.headhunterAmmo = p.abilityCharges.Q;
      }
    }

    return { ok: true };
  }

  setBuyReady(id: string, ready = true): ValActionResult {
    const p = this.participants.get(id);
    if (!p) return { ok: false, reason: 'not_found' };
    p.buyReady = ready;

    if (this.phase === 'buy') {
      const humans = [...this.participants.values()].filter((m) => !m.isBot && m.alive);
      if (humans.length > 0 && humans.every((h) => h.buyReady)) {
        this.enterCombatPhase();
      }
    }
    return { ok: true };
  }

  private enterCombatPhase(): void {
    this.phase = 'combat';
    this.phaseEndsAt = this.nowMs + getValModeRules(this.mode).combatMs;
    this.emitEvent('barrier_drop', { label: 'RÀO CHẮN HẠ XUỐNG — CHIẾN ĐẤU!' });
  }

  // ==================== INPUT, WEAPONS & MOVEMENT ====================

  private getActiveWeaponId(p: ValParticipantState): ValWeaponId {
    if (p.activeSlot === 'melee') return 'knife';
    if (p.activeSlot === 'primary' && p.primary) return p.primary;
    return p.secondary;
  }

  private getEyeHeight(p: ValParticipantState): number {
    return p.crouch ? VAL_PLAYER_EYE_CROUCH : VAL_PLAYER_EYE_STAND;
  }

  applyInput(id: string, input: ValPlayerInput, dtSec: number): ValActionResult {
    const p = this.participants.get(id);
    if (!p || !p.alive) return { ok: false, reason: 'invalid_player' };
    if (
      this.phase !== 'buy' &&
      this.phase !== 'combat' &&
      this.phase !== 'planted' &&
      this.phase !== 'round_end'
    ) {
      return { ok: false, reason: 'phase_locked' };
    }

    const safeDt = Number.isFinite(dtSec) ? clamp(dtSec, 0, 0.25) : 0;
    const yaw = Number.isFinite(input.yaw) ? normalizeAngle(input.yaw) : p.yaw;
    const pitch = Number.isFinite(input.pitch) ? clamp(input.pitch, -1.48, 1.48) : p.pitch;
    const rawForward = Number.isFinite(input.forward) ? clamp(input.forward, -1, 1) : 0;
    const rawRight = Number.isFinite(input.right) ? clamp(input.right, -1, 1) : 0;

    p.yaw = yaw;
    p.pitch = pitch;
    p.crouch = Boolean(input.crouch);
    p.walking = Boolean(input.walk);

    // Channeling Omen Ult, Phoenix Reform, Chamber TP, or planting/defusing locks movement
    const isLockedBySpike =
      (this.spike.status === 'planting' && this.spike.planterId === p.id) ||
      (this.spike.status === 'defusing' && this.spike.defuserId === p.id);
    const isChannelingUlt = p.omenUltTarget !== null;
    const isReforming = this.nowMs < p.phoenixReformUntil;
    const isChamberTping = p.chamberAnchor !== null && p.chamberAnchor.tpFinishAt > 0;
    const isShroudedChannel = p.shroudedStep !== null;

    const slowed = this.nowMs < p.slowUntil;
    const tagged = this.nowMs < p.taggedUntil;
    const dashing = this.nowMs < p.dashUntil;
    const dismissed = this.nowMs < p.dismissUntil;
    const stimmed = this.nowMs < p.stimBuffUntil;

    if (isLockedBySpike || isChannelingUlt || isReforming || isChamberTping) {
      p.vx = 0;
      p.vz = 0;
      p.makingNoise = false;
    } else if (dashing) {
      p.vx = p.dashVx;
      p.vz = p.dashVz;
      p.makingNoise = true;
    } else {
      const weapon = VAL_WEAPONS[this.getActiveWeaponId(p)];
      let moveSpeed = weapon.moveSpeed;
      if (p.crouch) moveSpeed *= 0.45;
      else if (p.walking) moveSpeed *= 0.56;
      if (slowed) moveSpeed *= 0.5;
      if (tagged) moveSpeed *= 0.38;
      if (isShroudedChannel) moveSpeed *= 0.2;
      if (dismissed) moveSpeed *= 1.3;
      if (stimmed) moveSpeed *= 1.15;

      const mag = Math.hypot(rawForward, rawRight);
      const nf = mag > 1 ? rawForward / mag : rawForward;
      const nr = mag > 1 ? rawRight / mag : rawRight;

      const fwdX = -Math.sin(yaw);
      const fwdZ = -Math.cos(yaw);
      const right = valGetRightVector(yaw);

      p.vx = (fwdX * nf + right.x * nr) * moveSpeed;
      p.vz = (fwdZ * nf + right.z * nr) * moveSpeed;

      const speed = Math.hypot(p.vx, p.vz);
      p.makingNoise = speed > 3.4 && !p.walking && !p.crouch;

      if (input.jump && p.grounded && !slowed && !isShroudedChannel) {
        p.vy = VAL_PLAYER_JUMP_VEL;
        p.grounded = false;
        p.makingNoise = true;
      }
    }

    if (safeDt > 0) {
      const boxes = this.getActiveBoxes();
      const moved = resolvePlayerMovement3D({
        x: p.x,
        y: p.y,
        z: p.z,
        vx: p.vx,
        vy: p.vy,
        vz: p.vz,
        grounded: p.grounded,
        crouch: p.crouch,
        dtSec: safeDt,
        boxes,
        ramps: ASCENT_MAP_RAMPS,
      });
      p.x = moved.x;
      p.y = moved.y;
      p.z = moved.z;
      p.vx = moved.vx;
      p.vy = moved.vy;
      p.vz = moved.vz;
      p.grounded = moved.grounded;
      this.inputAppliedThisStep.add(id);
    }

    // Keep carried Spike synced to carrier position
    if (this.spike.status === 'carried' && this.spike.carrierId === p.id) {
      this.spike.x = p.x;
      this.spike.y = p.y;
      this.spike.z = p.z;
    }

    return { ok: true };
  }

  switchWeapon(id: string, slot: ValWeaponSlot): ValActionResult {
    const p = this.participants.get(id);
    if (!p || !p.alive) return { ok: false, reason: 'invalid_player' };
    if (slot === 'primary' && !p.primary) {
      return { ok: false, reason: 'no_primary_weapon' };
    }
    const hadAbilityWeapon = p.headhunterActive || p.tourDeForceActive;
    if (p.activeSlot === slot && !hadAbilityWeapon) return { ok: true };

    p.headhunterActive = false;
    p.tourDeForceActive = false;
    p.activeSlot = slot;
    p.reloadingUntil = 0;
    this.reloadingWeapon.delete(id);
    const spec = VAL_WEAPONS[this.getActiveWeaponId(p)];
    p.equipUntil = this.nowMs + Math.round(spec.equipSec * 500);
    return { ok: true };
  }

  startReload(id: string): ValActionResult {
    const p = this.participants.get(id);
    if (!p || !p.alive) return { ok: false, reason: 'invalid_player' };
    if (p.headhunterActive || p.tourDeForceActive) {
      return { ok: false, reason: 'cannot_reload_ability_weapon' };
    }
    if (this.nowMs < p.reloadingUntil) return { ok: false, reason: 'already_reloading' };

    const weaponId = this.getActiveWeaponId(p);
    if (weaponId === 'knife') return { ok: false, reason: 'melee_cannot_reload' };
    const spec = VAL_WEAPONS[weaponId];
    const ammo = p.ammo[weaponId];
    if (ammo.mag >= spec.magSize) return { ok: false, reason: 'mag_full' };
    if (this.mode !== 'range' && ammo.reserve <= 0) return { ok: false, reason: 'no_reserve_ammo' };

    const reloadMult = this.nowMs < p.empressUntil ? 1.35 : 1;
    p.reloadingUntil = this.nowMs + Math.round((spec.reloadSec * 1000) / reloadMult);
    this.reloadingWeapon.set(id, weaponId);
    return { ok: true };
  }

  // ==================== SHOOTING & COMBAT ====================

  handleShoot(id: string, opts: ValShootOptions): ValActionResult {
    if (this.phase !== 'combat' && this.phase !== 'planted' && this.phase !== 'round_end') {
      return { ok: false, reason: 'cannot_shoot_in_phase' };
    }
    const p = this.participants.get(id);
    if (!p || !p.alive) return { ok: false, reason: 'invalid_player' };
    if (p.omenUltTarget !== null) return { ok: false, reason: 'channeling_ult' };
    if (p.shroudedStep !== null) return { ok: false, reason: 'channeling_ability' };
    if (p.chamberAnchor !== null && p.chamberAnchor.tpFinishAt > 0) {
      return { ok: false, reason: 'channeling_ability' };
    }
    if (this.nowMs < p.phoenixReformUntil) return { ok: false, reason: 'reforming' };
    if (this.nowMs < p.dismissUntil) return { ok: false, reason: 'dismissed' };
    if (this.nowMs < p.nextFireAt) return { ok: false, reason: 'fire_cooldown' };
    if (this.nowMs < p.equipUntil) return { ok: false, reason: 'equipping' };
    if (this.nowMs < p.reloadingUntil) return { ok: false, reason: 'reloading' };

    const fireRateMult = (this.nowMs < p.empressUntil ? 1.15 : 1) * (this.nowMs < p.stimBuffUntil ? 1.15 : 1);

    p.yaw = Number.isFinite(opts.aimYaw) ? normalizeAngle(opts.aimYaw) : p.yaw;
    p.pitch = Number.isFinite(opts.aimPitch) ? clamp(opts.aimPitch, -1.48, 1.48) : p.pitch;

    const ox = p.x;
    const oy = p.y + this.getEyeHeight(p);
    const oz = p.z;
    const baseDir = valAimToDirection(p.yaw, p.pitch);

    // 1. Sova Hunter's Fury global wall-piercing energy beam
    if (p.huntersFuryShots > 0 && this.nowMs <= p.huntersFuryUntil) {
      p.huntersFuryShots -= 1;
      p.nextFireAt = this.nowMs + 750;
      const beamLen = 65;
      const endX = ox + baseDir.x * beamLen;
      const endY = oy + baseDir.y * beamLen;
      const endZ = oz + baseDir.z * beamLen;

      this.emitEvent('hunters_beam', {
        actorId: p.id,
        actorName: p.name,
        team: p.team,
        agent: p.agent ?? 'sova',
        abilitySlot: 'X',
        x: ox,
        y: oy,
        z: oz,
        x2: endX,
        y2: endY,
        z2: endZ,
        radius: 0.95,
      });

      for (const target of this.participants.values()) {
        if (!target.alive || target.team === p.team) continue;
        const centerY = target.y + (target.crouch ? 0.65 : 0.95);
        const { distSq } = distPointToRaySegmentSq(
          target.x,
          centerY,
          target.z,
          ox,
          oy,
          oz,
          baseDir.x,
          baseDir.y,
          baseDir.z,
          beamLen,
        );
        if (distSq <= 1.15 * 1.15) {
          target.revealUntil = Math.max(target.revealUntil, this.nowMs + 2_000);
          this.applyDamage(p, target, 80, { headshot: false, isUlt: true });
        }
      }

      if (p.huntersFuryShots <= 0) {
        p.huntersFuryUntil = 0;
      }
      return { ok: true };
    }

    // 2. Jett Blade Storm knives (100% accurate, LMB refreshes to 5 knives on kill!)
    if (p.bladeStormKnives > 0) {
      const boxes = this.getActiveBoxes();
      if (opts.secondaryFire) {
        const count = p.bladeStormKnives;
        p.bladeStormKnives = 0;
        p.nextFireAt = this.nowMs + 420;
        for (let i = 0; i < count; i++) {
          const spreadYaw = (i - (count - 1) / 2) * 0.032;
          const spreadPitch = (this.rng() - 0.5) * 0.028;
          const dir = valAimToDirection(p.yaw + spreadYaw, p.pitch + spreadPitch);
          this.fireHitscanRay(p, ox, oy, oz, dir.x, dir.y, dir.z, boxes, {
            weaponId: 'knife',
            abilitySlot: 'X',
            headNear: 150,
            bodyNear: 50,
            legNear: 42,
            headFar: 150,
            bodyFar: 50,
            legFar: 42,
            falloffDist: 100,
            penetration: 'low',
            isUlt: true,
            bladeStormRefresh: false,
          });
        }
      } else {
        p.bladeStormKnives -= 1;
        p.nextFireAt = this.nowMs + 160;
        this.fireHitscanRay(p, ox, oy, oz, baseDir.x, baseDir.y, baseDir.z, boxes, {
          weaponId: 'knife',
          abilitySlot: 'X',
          headNear: 150,
          bodyNear: 50,
          legNear: 42,
          headFar: 150,
          bodyFar: 50,
          legFar: 42,
          falloffDist: 100,
          penetration: 'low',
          isUlt: true,
          bladeStormRefresh: true,
        });
      }
      return { ok: true };
    }

    // 2b. Chamber Tour De Force golden sniper (5 shots, 0.85s cycle, 255 HS / 150 Body / 150 Leg + 4s slow on kill!)
    if (p.tourDeForceActive && p.tourDeForceAmmo > 0) {
      const boxes = this.getActiveBoxes();
      if (this.mode !== 'range') {
        p.tourDeForceAmmo -= 1;
      }
      p.nextFireAt = this.nowMs + Math.round(850 / fireRateMult);
      p.makingNoise = true;

      const horizSpeed = Math.hypot(p.vx, p.vz);
      const moveRatio = Math.min(1, horizSpeed / 3.2);
      const airPenalty = p.grounded ? 0 : 0.08;
      const spread =
        horizSpeed < 0.25 && p.grounded ? 0.0004 : (opts.ads ? 0.015 : 0.03) + 0.07 * moveRatio + airPenalty;
      const sy = (this.rng() - 0.5) * 2 * spread;
      const sp = (this.rng() - 0.5) * 2 * spread;
      const dir = valAimToDirection(p.yaw + sy, p.pitch + sp);

      this.fireHitscanRay(p, ox, oy, oz, dir.x, dir.y, dir.z, boxes, {
        weaponId: 'operator',
        abilitySlot: 'X',
        headNear: 255,
        bodyNear: 150,
        legNear: 150,
        headFar: 255,
        bodyFar: 150,
        legFar: 150,
        falloffDist: 100,
        penetration: 'high',
        isUlt: true,
        bladeStormRefresh: false,
        tourDeForceSlow: true,
      });

      if (p.tourDeForceAmmo <= 0 && this.mode !== 'range') {
        p.tourDeForceActive = false;
      }
      return { ok: true };
    }

    // 2c. Chamber Headhunter golden heavy pistol (159 HS / 55 Body / 46 Leg any range, 4.0/s, high pen!)
    if (p.headhunterActive) {
      let avail = Math.max(p.headhunterAmmo, p.abilityCharges.Q);
      if (avail <= 0 && this.mode === 'range') {
        avail = 8;
        p.headhunterAmmo = 8;
        p.abilityCharges.Q = 8;
      }
      if (avail <= 0) {
        p.headhunterActive = false;
        return { ok: false, reason: 'no_ability_charges' };
      }

      const boxes = this.getActiveBoxes();
      if (this.mode !== 'range') {
        avail -= 1;
        p.headhunterAmmo = avail;
        p.abilityCharges.Q = avail;
      }
      p.nextFireAt = this.nowMs + Math.round(250 / fireRateMult);
      p.makingNoise = true;

      const horizSpeed = Math.hypot(p.vx, p.vz);
      const moveRatio = Math.min(1, horizSpeed / 3.2);
      const airPenalty = p.grounded ? 0 : 0.08;
      const spread =
        horizSpeed < 0.25 && p.grounded
          ? 0.0005
          : (opts.ads ? 0.002 : 0.004) + 0.045 * moveRatio + airPenalty;
      const sy = (this.rng() - 0.5) * 2 * spread;
      const sp = (this.rng() - 0.5) * 2 * spread;
      const dir = valAimToDirection(p.yaw + sy, p.pitch + sp);

      this.fireHitscanRay(p, ox, oy, oz, dir.x, dir.y, dir.z, boxes, {
        weaponId: 'sheriff',
        abilitySlot: 'Q',
        headNear: 159,
        bodyNear: 55,
        legNear: 46,
        headFar: 159,
        bodyFar: 55,
        legFar: 46,
        falloffDist: 100,
        penetration: 'high',
        isUlt: false,
        bladeStormRefresh: false,
      });

      if (avail <= 0 && this.mode !== 'range') {
        p.headhunterActive = false;
      }
      return { ok: true };
    }

    // 3. Melee Tactical Knife
    const weaponId = this.getActiveWeaponId(p);
    const spec = VAL_WEAPONS[weaponId];

    if (weaponId === 'knife') {
      const boxes = this.getActiveBoxes();
      const heavy = Boolean(opts.secondaryFire);
      p.nextFireAt = this.nowMs + (heavy ? 950 : 550);
      const range = 2.25;

      // Check ice wall or recon bolt within melee range
      const wallHit = raycastBoxes3D(ox, oy, oz, baseDir.x, baseDir.y, baseDir.z, range, boxes);
      let bestTarget: ValParticipantState | null = null;
      let bestDist = wallHit ? wallHit.dist : range;

      for (const target of this.participants.values()) {
        if (!target.alive || target.team === p.team) continue;
        const hit = rayIntersectsPlayerHitbox(ox, oy, oz, baseDir.x, baseDir.y, baseDir.z, bestDist, target);
        if (hit && hit.dist < bestDist) {
          bestDist = hit.dist;
          bestTarget = target;
        }
      }

      if (bestTarget) {
        const atkFwd = valAimToDirection(p.yaw, 0);
        const vicFwd = valAimToDirection(bestTarget.yaw, 0);
        const backstab = atkFwd.x * vicFwd.x + atkFwd.z * vicFwd.z > 0.35;
        const dmg = heavy ? (backstab ? 150 : 75) : backstab ? 100 : 50;
        this.applyDamage(p, bestTarget, dmg, { weaponId: 'knife', headshot: false });
      } else if (wallHit) {
        this.damageIceWallIfMatch(wallHit.box.id, heavy ? 75 : 50);
      }

      this.emitEvent('shot', {
        actorId: p.id,
        actorName: p.name,
        team: p.team,
        weaponId: 'knife',
        x: ox,
        y: oy,
        z: oz,
        x2: ox + baseDir.x * Math.min(range, bestDist),
        y2: oy + baseDir.y * Math.min(range, bestDist),
        z2: oz + baseDir.z * Math.min(range, bestDist),
      });
      return { ok: true };
    }

    // 4. Guns (17 authentic firearms: multi-pellet shotguns, Bulldog ADS burst, Classic RMB burst, rifles/SMGs/snipers/heavy)
    const ammo = p.ammo[weaponId];
    if (ammo.mag <= 0) {
      this.startReload(id);
      return { ok: false, reason: 'empty_mag' };
    }

    const shotgunPellets = spec.pellets ?? 1;
    const isShotgun = shotgunPellets > 1;
    const isAdsBurst = !isShotgun && Boolean(opts.ads) && (spec.adsBurstCount ?? 0) > 1;
    const isClassicBurst = !isShotgun && !isAdsBurst && Boolean(opts.secondaryFire) && weaponId === 'classic';

    const ammoConsumed = isShotgun
      ? 1
      : isAdsBurst
        ? Math.min(spec.adsBurstCount!, ammo.mag)
        : isClassicBurst
          ? Math.min(spec.burstCount, ammo.mag)
          : 1;
    ammo.mag -= ammoConsumed;

    if (isAdsBurst) {
      p.nextFireAt = this.nowMs + Math.round(Math.max(180, ammoConsumed * 145) / fireRateMult);
    } else if (isClassicBurst) {
      p.nextFireAt = this.nowMs + Math.round(420 / fireRateMult);
    } else {
      p.nextFireAt = this.nowMs + Math.round(1000 / (spec.fireRate * fireRateMult));
    }

    if (!spec.suppressed) {
      p.makingNoise = true;
    }

    const lastShot = this.lastShotAt.get(id) ?? 0;
    const isFreshTap = this.nowMs - lastShot > 320;
    this.lastShotAt.set(id, this.nowMs);

    const horizSpeed = Math.hypot(p.vx, p.vz);
    const moveRatio = Math.min(1, horizSpeed / 3.2);
    const airPenalty = p.grounded ? 0 : 0.08;
    let spread = spec.baseSpread + spec.moveSpread * moveRatio + airPenalty;
    if (p.crouch) spread *= spec.crouchMult;
    if (opts.ads && spec.adsZoom > 1) {
      spread =
        (weaponId === 'operator' || weaponId === 'marshal') && horizSpeed < 0.25 && p.grounded
          ? 0.0004
          : spread * 0.65;
    }
    if (isClassicBurst) {
      spread += 0.026;
    } else if (isAdsBurst) {
      // Bulldog ADS 3-round burst is tight and accurate
      spread *= horizSpeed < 0.25 && p.grounded ? 0.35 : 0.55;
    } else if (!isShotgun && isFreshTap && horizSpeed < 0.2 && p.grounded && weaponId !== 'operator') {
      // Crisp first-shot tap accuracy when stationary
      spread *= 0.2;
    }

    const boxes = this.getActiveBoxes();

    if (isShotgun) {
      const cone = (spec.pelletSpread ?? 0.08) + spread * 0.45;
      const collector: {
        players: Map<string, { victim: ValParticipantState; damage: number; headshot: boolean }>;
        iceWalls: Map<string, number>;
        bolts: Map<string, { bolt: ValReconBolt; damage: number }>;
        leers: Map<string, { eye: ValLeerEye; damage: number }>;
        traps: Map<string, { trap: ValChamberTrap; damage: number }>;
        anchors: Map<string, { owner: ValParticipantState; damage: number }>;
        shades: Map<
          string,
          { owner: ValParticipantState; damage: number; endX: number; endY: number; endZ: number }
        >;
      } = {
        players: new Map(),
        iceWalls: new Map(),
        bolts: new Map(),
        leers: new Map(),
        traps: new Map(),
        anchors: new Map(),
        shades: new Map(),
      };

      const innerCount = Math.max(1, Math.round((shotgunPellets - 1) * 0.4));
      const outerCount = Math.max(1, shotgunPellets - 1 - innerCount);
      const baseAngle = this.rng() * Math.PI * 2;

      for (let i = 0; i < shotgunPellets; i++) {
        let sy = 0;
        let sp = 0;
        if (i === 0) {
          // Center pellet for reliable close-range aim point
          sy = (this.rng() - 0.5) * 0.28 * cone;
          sp = (this.rng() - 0.5) * 0.28 * cone;
        } else if (i <= innerCount) {
          const idx = i - 1;
          const angle = baseAngle + (idx / innerCount) * Math.PI * 2 + (this.rng() - 0.5) * 0.45;
          const rad = cone * (0.36 + this.rng() * 0.16);
          sy = Math.cos(angle) * rad;
          sp = Math.sin(angle) * rad;
        } else {
          const idx = i - 1 - innerCount;
          const angle =
            baseAngle + Math.PI / outerCount + (idx / outerCount) * Math.PI * 2 + (this.rng() - 0.5) * 0.35;
          const rad = cone * (0.72 + this.rng() * 0.28);
          sy = Math.cos(angle) * rad;
          sp = Math.sin(angle) * rad;
        }

        const dir = valAimToDirection(p.yaw + sy, p.pitch + sp);
        this.fireHitscanRay(p, ox, oy, oz, dir.x, dir.y, dir.z, boxes, {
          weaponId,
          headNear: spec.headNear,
          bodyNear: spec.bodyNear,
          legNear: spec.legNear,
          headFar: spec.headFar,
          bodyFar: spec.bodyFar,
          legFar: spec.legFar,
          falloffDist: spec.falloffDist,
          penetration: spec.penetration,
          isUlt: false,
          bladeStormRefresh: false,
          shotgunCollector: collector,
        });
      }

      // Flush summed shotgun pellet damage cleanly per victim / destructible
      for (const hit of collector.players.values()) {
        this.applyDamage(p, hit.victim, hit.damage, {
          weaponId,
          headshot: hit.headshot,
          isUlt: false,
          bladeStormRefresh: false,
        });
      }
      for (const shadeHit of collector.shades.values()) {
        if (!shadeHit.owner.omenUltTarget) continue;
        shadeHit.owner.omenUltTarget.hp -= shadeHit.damage;
        if (shadeHit.owner.omenUltTarget.hp <= 0) {
          shadeHit.owner.omenUltTarget = null;
          this.emitEvent('tp', {
            actorId: shadeHit.owner.id,
            team: shadeHit.owner.team,
            agent: shadeHit.owner.agent ?? 'omen',
            x: shadeHit.endX,
            y: shadeHit.endY,
            z: shadeHit.endZ,
            label: 'Phá Hình Bóng Màn!',
          });
        }
      }
      for (const boltHit of collector.bolts.values()) {
        boltHit.bolt.hp -= boltHit.damage;
        if (boltHit.bolt.hp <= 0) {
          this.reconBolts = this.reconBolts.filter((b) => b.id !== boltHit.bolt.id);
          this.emitEvent('ice_break', {
            actorId: p.id,
            x: boltHit.bolt.x,
            y: boltHit.bolt.y,
            z: boltHit.bolt.z,
            label: 'Phá Tên Trinh Sát!',
          });
        }
      }
      for (const leerHit of collector.leers.values()) {
        leerHit.eye.hp -= leerHit.damage;
        if (leerHit.eye.hp <= 0) {
          this.leerEyes = this.leerEyes.filter((e) => e.id !== leerHit.eye.id);
          this.emitEvent('ice_break', {
            actorId: p.id,
            x: leerHit.eye.x,
            y: leerHit.eye.y,
            z: leerHit.eye.z,
            label: 'Phá Ánh Nhìn Hư Không!',
          });
        }
      }
      for (const trapHit of collector.traps.values()) {
        trapHit.trap.hp -= trapHit.damage;
        if (trapHit.trap.hp <= 0) {
          this.chamberTraps = this.chamberTraps.filter((t) => t.id !== trapHit.trap.id);
          this.emitEvent('ice_break', {
            actorId: p.id,
            x: trapHit.trap.x,
            y: trapHit.trap.y + 0.25,
            z: trapHit.trap.z,
            label: 'Phá Bẫy Kim!',
          });
        }
      }
      for (const anchorHit of collector.anchors.values()) {
        const anchor = anchorHit.owner.chamberAnchor;
        if (!anchor) continue;
        anchor.hp -= anchorHit.damage;
        if (anchor.hp <= 0) {
          anchorHit.owner.chamberAnchor = null;
          if (this.mode !== 'range') {
            anchorHit.owner.abilityCharges.E = 0;
            anchorHit.owner.abilityCooldownUntil.E = this.nowMs + 45_000;
          }
          this.emitEvent('ice_break', {
            actorId: p.id,
            x: anchor.x,
            y: anchor.y + 0.35,
            z: anchor.z,
            label: 'Phá Điểm Hẹn Kim!',
          });
        }
      }
      for (const [wallId, wallDmg] of collector.iceWalls.entries()) {
        this.damageIceWallIfMatch(wallId, wallDmg);
      }

      return { ok: true };
    }

    for (let i = 0; i < ammoConsumed; i++) {
      const shotSpread = isAdsBurst && i === 0 ? spread * 0.45 : spread;
      const burstPitchClimb = isAdsBurst ? i * 0.0045 : 0;
      const sy = (this.rng() - 0.5) * 2 * shotSpread;
      const sp = (this.rng() - 0.5) * 2 * shotSpread + burstPitchClimb;
      const dir = valAimToDirection(p.yaw + sy, p.pitch + sp);

      this.fireHitscanRay(p, ox, oy, oz, dir.x, dir.y, dir.z, boxes, {
        weaponId,
        headNear: spec.headNear,
        bodyNear: spec.bodyNear,
        legNear: spec.legNear,
        headFar: spec.headFar,
        bodyFar: spec.bodyFar,
        legFar: spec.legFar,
        falloffDist: spec.falloffDist,
        penetration: spec.penetration,
        isUlt: false,
        bladeStormRefresh: false,
      });
    }

    return { ok: true };
  }

  private fireHitscanRay(
    shooter: ValParticipantState,
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    boxes: readonly ValMapBox[],
    params: {
      weaponId: ValWeaponId;
      abilitySlot?: ValAbilitySlot;
      headNear: number;
      bodyNear: number;
      legNear: number;
      headFar: number;
      bodyFar: number;
      legFar: number;
      falloffDist: number;
      penetration: 'low' | 'medium' | 'high';
      isUlt: boolean;
      bladeStormRefresh: boolean;
      tourDeForceSlow?: boolean;
      shotgunCollector?: {
        players: Map<string, { victim: ValParticipantState; damage: number; headshot: boolean }>;
        iceWalls: Map<string, number>;
        bolts: Map<string, { bolt: ValReconBolt; damage: number }>;
        leers: Map<string, { eye: ValLeerEye; damage: number }>;
        traps: Map<string, { trap: ValChamberTrap; damage: number }>;
        anchors: Map<string, { owner: ValParticipantState; damage: number }>;
        shades: Map<
          string,
          { owner: ValParticipantState; damage: number; endX: number; endY: number; endZ: number }
        >;
      };
    },
  ): void {
    const maxDist = 110;
    const wallHit = raycastBoxes3D(ox, oy, oz, dx, dy, dz, maxDist, boxes);
    let wallDist = wallHit ? wallHit.dist : maxDist;
    let wallbangMult = 1;

    // Allow medium/high penetration wallbangs through penetrable cover boxes (not ice walls / sandstone)
    if (wallHit && wallHit.box.penetrable && params.penetration !== 'low') {
      const behindStart = wallHit.dist + 0.05;
      const secondHit = raycastBoxes3D(
        ox + dx * behindStart,
        oy + dy * behindStart,
        oz + dz * behindStart,
        dx,
        dy,
        dz,
        maxDist - behindStart,
        boxes.filter((b) => b.id !== wallHit.box.id),
      );
      const extendedDist = secondHit ? behindStart + secondHit.dist : maxDist;
      // Check if an enemy stands behind the penetrable box
      let foundBehind = false;
      for (const target of this.participants.values()) {
        if (!target.alive || target.team === shooter.team) continue;
        const h = rayIntersectsPlayerHitbox(ox, oy, oz, dx, dy, dz, extendedDist, target);
        if (h && h.dist > wallDist && h.dist < extendedDist) {
          foundBehind = true;
          break;
        }
      }
      if (foundBehind) {
        wallDist = extendedDist;
        wallbangMult = params.penetration === 'high' ? 0.7 : 0.55;
      }
    }

    type RayHitTarget =
      | { kind: 'bolt'; bolt: ValReconBolt }
      | { kind: 'leer'; eye: ValLeerEye }
      | { kind: 'trap'; trap: ValChamberTrap }
      | { kind: 'anchor'; owner: ValParticipantState }
      | { kind: 'shade'; owner: ValParticipantState }
      | { kind: 'player'; player: ValParticipantState; zone: 'head' | 'body' | 'leg' };

    let closestHit: RayHitTarget | null = null;
    let bestDist = wallDist;

    // 1. Check enemy Sova Recon Bolts (destructible 20 HP!)
    for (const bolt of this.reconBolts) {
      if (bolt.team === shooter.team || bolt.hp <= 0) continue;
      const { distSq, t } = distPointToRaySegmentSq(bolt.x, bolt.y, bolt.z, ox, oy, oz, dx, dy, dz, bestDist);
      if (distSq <= 0.38 * 0.38 && t < bestDist) {
        bestDist = t;
        closestHit = { kind: 'bolt', bolt };
      }
    }

    // 2. Check enemy Reyna Leer Eyes (destructible 100 HP!)
    for (const eye of this.leerEyes) {
      if (eye.team === shooter.team || eye.hp <= 0) continue;
      const { distSq, t } = distPointToRaySegmentSq(eye.x, eye.y, eye.z, ox, oy, oz, dx, dy, dz, bestDist);
      if (distSq <= 0.55 * 0.55 && t < bestDist) {
        bestDist = t;
        closestHit = { kind: 'leer', eye };
      }
    }

    // 3. Check enemy Chamber Trademark Traps (destructible 20 HP!)
    for (const trap of this.chamberTraps) {
      if (trap.team === shooter.team || trap.hp <= 0) continue;
      const { distSq, t } = distPointToRaySegmentSq(
        trap.x,
        trap.y + 0.25,
        trap.z,
        ox,
        oy,
        oz,
        dx,
        dy,
        dz,
        bestDist,
      );
      if (distSq <= 0.38 * 0.38 && t < bestDist) {
        bestDist = t;
        closestHit = { kind: 'trap', trap };
      }
    }

    // 4. Check enemy Chamber Rendezvous Anchors (destructible 50 HP!)
    for (const candidate of this.participants.values()) {
      if (!candidate.alive || candidate.team === shooter.team || !candidate.chamberAnchor) continue;
      const anchor = candidate.chamberAnchor;
      if (anchor.hp <= 0) continue;
      const { distSq, t } = distPointToRaySegmentSq(
        anchor.x,
        anchor.y + 0.35,
        anchor.z,
        ox,
        oy,
        oz,
        dx,
        dy,
        dz,
        bestDist,
      );
      if (distSq <= 0.45 * 0.45 && t < bestDist) {
        bestDist = t;
        closestHit = { kind: 'anchor', owner: candidate };
      }
    }

    // 5. Check enemy Omen Ult Shades (destructible 100 HP!)
    for (const candidate of this.participants.values()) {
      if (!candidate.alive || candidate.team === shooter.team || !candidate.omenUltTarget) continue;
      const shade = candidate.omenUltTarget;
      const hit = rayIntersectsPlayerHitbox(ox, oy, oz, dx, dy, dz, bestDist, {
        x: shade.x,
        y: shade.y,
        z: shade.z,
        crouch: false,
      });
      if (hit && hit.dist < bestDist) {
        bestDist = hit.dist;
        closestHit = { kind: 'shade', owner: candidate };
      }
    }

    // 6. Check alive enemy players
    for (const target of this.participants.values()) {
      if (!target.alive || target.team === shooter.team) continue;
      const hit = rayIntersectsPlayerHitbox(ox, oy, oz, dx, dy, dz, bestDist, target);
      if (hit && hit.dist < bestDist) {
        bestDist = hit.dist;
        closestHit = { kind: 'player', player: target, zone: hit.zone };
      }
    }

    const endX = ox + dx * bestDist;
    const endY = oy + dy * bestDist;
    const endZ = oz + dz * bestDist;

    this.emitEvent('shot', {
      actorId: shooter.id,
      actorName: shooter.name,
      team: shooter.team,
      weaponId: params.weaponId,
      abilitySlot: params.abilitySlot,
      x: ox,
      y: oy,
      z: oz,
      x2: endX,
      y2: endY,
      z2: endZ,
    });

    if (closestHit?.kind === 'player') {
      const hitPlayer = closestHit.player;
      const hitZone = closestHit.zone;
      const isFar = bestDist > params.falloffDist;
      const baseDmg =
        hitZone === 'head'
          ? isFar
            ? params.headFar
            : params.headNear
          : hitZone === 'body'
            ? isFar
              ? params.bodyFar
              : params.bodyNear
            : isFar
              ? params.legFar
              : params.legNear;

      const finalDmg = Math.max(
        1,
        Math.round(baseDmg * (bestDist > (wallHit?.dist ?? maxDist) ? wallbangMult : 1)),
      );
      if (params.shotgunCollector) {
        const prev = params.shotgunCollector.players.get(hitPlayer.id);
        if (prev) {
          prev.damage += finalDmg;
          prev.headshot = prev.headshot || hitZone === 'head';
        } else {
          params.shotgunCollector.players.set(hitPlayer.id, {
            victim: hitPlayer,
            damage: finalDmg,
            headshot: hitZone === 'head',
          });
        }
        return;
      }
      this.applyDamage(shooter, hitPlayer, finalDmg, {
        weaponId: params.weaponId,
        abilitySlot: params.abilitySlot,
        headshot: hitZone === 'head',
        isUlt: params.isUlt,
        bladeStormRefresh: params.bladeStormRefresh,
        tourDeForceSlow: params.tourDeForceSlow,
      });
      return;
    }

    if (closestHit?.kind === 'shade') {
      const hitShadeOwner = closestHit.owner;
      const shade = hitShadeOwner.omenUltTarget;
      if (!shade) return;
      if (params.shotgunCollector) {
        const prev = params.shotgunCollector.shades.get(hitShadeOwner.id);
        if (prev) {
          prev.damage += params.bodyNear;
        } else {
          params.shotgunCollector.shades.set(hitShadeOwner.id, {
            owner: hitShadeOwner,
            damage: params.bodyNear,
            endX,
            endY,
            endZ,
          });
        }
        return;
      }
      shade.hp -= params.bodyNear;
      if (shade.hp <= 0) {
        hitShadeOwner.omenUltTarget = null;
        this.emitEvent('tp', {
          actorId: hitShadeOwner.id,
          team: hitShadeOwner.team,
          agent: hitShadeOwner.agent ?? 'omen',
          x: endX,
          y: endY,
          z: endZ,
          label: 'Phá Hình Bóng Màn!',
        });
      }
      return;
    }

    if (closestHit?.kind === 'leer') {
      const eye = closestHit.eye;
      if (params.shotgunCollector) {
        const prev = params.shotgunCollector.leers.get(eye.id);
        if (prev) {
          prev.damage += params.bodyNear;
        } else {
          params.shotgunCollector.leers.set(eye.id, { eye, damage: params.bodyNear });
        }
        return;
      }
      eye.hp -= params.bodyNear;
      if (eye.hp <= 0) {
        this.leerEyes = this.leerEyes.filter((e) => e.id !== eye.id);
        this.emitEvent('ice_break', {
          actorId: shooter.id,
          x: eye.x,
          y: eye.y,
          z: eye.z,
          label: 'Phá Ánh Nhìn Hư Không!',
        });
      }
      return;
    }

    if (closestHit?.kind === 'trap') {
      const trap = closestHit.trap;
      if (params.shotgunCollector) {
        const prev = params.shotgunCollector.traps.get(trap.id);
        if (prev) {
          prev.damage += params.bodyNear;
        } else {
          params.shotgunCollector.traps.set(trap.id, { trap, damage: params.bodyNear });
        }
        return;
      }
      trap.hp -= params.bodyNear;
      if (trap.hp <= 0) {
        this.chamberTraps = this.chamberTraps.filter((t) => t.id !== trap.id);
        this.emitEvent('ice_break', {
          actorId: shooter.id,
          x: trap.x,
          y: trap.y + 0.25,
          z: trap.z,
          label: 'Phá Bẫy Kim!',
        });
      }
      return;
    }

    if (closestHit?.kind === 'anchor') {
      const owner = closestHit.owner;
      const anchor = owner.chamberAnchor;
      if (!anchor) return;
      if (params.shotgunCollector) {
        const prev = params.shotgunCollector.anchors.get(owner.id);
        if (prev) {
          prev.damage += params.bodyNear;
        } else {
          params.shotgunCollector.anchors.set(owner.id, { owner, damage: params.bodyNear });
        }
        return;
      }
      anchor.hp -= params.bodyNear;
      if (anchor.hp <= 0) {
        owner.chamberAnchor = null;
        if (this.mode !== 'range') {
          owner.abilityCharges.E = 0;
          owner.abilityCooldownUntil.E = this.nowMs + 45_000;
        }
        this.emitEvent('ice_break', {
          actorId: shooter.id,
          x: anchor.x,
          y: anchor.y + 0.35,
          z: anchor.z,
          label: 'Phá Điểm Hẹn Kim!',
        });
      }
      return;
    }

    if (closestHit?.kind === 'bolt') {
      const hitBolt = closestHit.bolt;
      if (params.shotgunCollector) {
        const prev = params.shotgunCollector.bolts.get(hitBolt.id);
        if (prev) {
          prev.damage += params.bodyNear;
        } else {
          params.shotgunCollector.bolts.set(hitBolt.id, {
            bolt: hitBolt,
            damage: params.bodyNear,
          });
        }
        return;
      }
      hitBolt.hp -= params.bodyNear;
      if (hitBolt.hp <= 0) {
        this.reconBolts = this.reconBolts.filter((b) => b.id !== hitBolt.id);
        this.emitEvent('ice_break', {
          actorId: shooter.id,
          x: hitBolt.x,
          y: hitBolt.y,
          z: hitBolt.z,
          label: 'Phá Tên Trinh Sát!',
        });
      }
      return;
    }

    if (wallHit) {
      if (params.shotgunCollector) {
        params.shotgunCollector.iceWalls.set(
          wallHit.box.id,
          (params.shotgunCollector.iceWalls.get(wallHit.box.id) ?? 0) + params.bodyNear,
        );
        return;
      }
      this.damageIceWallIfMatch(wallHit.box.id, params.bodyNear);
    }
  }

  private damageIceWallIfMatch(boxId: string, damage: number): void {
    const idx = this.iceWalls.findIndex((w) => w.id === boxId);
    if (idx < 0) return;
    const seg = this.iceWalls[idx]!;
    seg.hp = Math.max(0, seg.hp - damage);
    if (seg.hp <= 0) {
      this.iceWalls.splice(idx, 1);
      this.fortifiedIceWalls.delete(seg.id);
      this.emitEvent('ice_break', {
        x: (seg.x1 + seg.x2) / 2,
        y: (seg.y1 + seg.y2) / 2,
        z: (seg.z1 + seg.z2) / 2,
        label: 'Vỡ Tường Băng!',
      });
    }
  }

  private applyDamage(
    attacker: ValParticipantState | null,
    victim: ValParticipantState,
    rawDamage: number,
    meta: {
      weaponId?: ValWeaponId;
      abilitySlot?: ValAbilitySlot;
      headshot?: boolean;
      isUlt?: boolean;
      bladeStormRefresh?: boolean;
      tourDeForceSlow?: boolean;
      ignoreArmor?: boolean;
    } = {},
  ): void {
    if (!victim.alive || rawDamage <= 0) return;
    // Reyna Dismiss: 100% intangible immunity to all bullet & ability damage!
    if (this.nowMs < victim.dismissUntil) return;
    if (attacker && attacker.id !== victim.id && attacker.team === victim.team) return;

    let hpDmg = rawDamage;
    if (victim.shield > 0 && !meta.ignoreArmor) {
      const absorbed = Math.min(victim.shield, Math.round(rawDamage * VAL_SHIELDS.armorAbsorbRatio));
      victim.shield -= absorbed;
      hpDmg = Math.max(0, rawDamage - absorbed);
    }

    victim.hp = Math.max(0, victim.hp - hpDmg);
    victim.lastDamageAt = this.nowMs;

    // Authentic VALORANT bullet tagging: getting hit by gunfire briefly slows movement to 38% for 280ms
    if (meta.weaponId && meta.weaponId !== 'knife' && !meta.isUlt) {
      victim.taggedUntil = Math.max(victim.taggedUntil, this.nowMs + 280);
      victim.vx *= 0.38;
      victim.vz *= 0.38;
    }

    if (attacker && attacker.id !== victim.id) {
      attacker.damageDealt += Math.round(rawDamage);
      let contrib = this.damageContributors.get(victim.id);
      if (!contrib) {
        contrib = new Map();
        this.damageContributors.set(victim.id, contrib);
      }
      contrib.set(attacker.id, this.nowMs);
    }

    this.emitEvent('hit', {
      actorId: attacker?.id,
      victimId: victim.id,
      weaponId: meta.weaponId,
      abilitySlot: meta.abilitySlot,
      headshot: Boolean(meta.headshot),
      damage: Math.round(rawDamage),
      x: victim.x,
      y: victim.y + (meta.headshot ? 1.62 : 1.05),
      z: victim.z,
    });

    if (victim.hp > 0) return;

    // Phoenix Run It Back interception (does NOT count as a death!)
    if (victim.runItBackAnchor && this.nowMs <= victim.runItBackAnchor.expiresAt) {
      const anchor = victim.runItBackAnchor;
      victim.x = anchor.x;
      victim.y = anchor.y;
      victim.z = anchor.z;
      victim.vx = 0;
      victim.vy = 0;
      victim.vz = 0;
      victim.hp = 100;
      victim.runItBackAnchor = null;
      victim.phoenixReformUntil = this.nowMs + 900;
      victim.equipUntil = Math.max(victim.equipUntil, this.nowMs + 900);
      victim.flashUntil = 0;
      victim.nearsightUntil = 0;
      victim.slowUntil = 0;
      victim.taggedUntil = 0;
      this.emitEvent('tp', {
        actorId: victim.id,
        actorName: victim.name,
        team: victim.team,
        agent: victim.agent ?? 'phoenix',
        abilitySlot: 'X',
        x: anchor.x,
        y: anchor.y,
        z: anchor.z,
        label: 'Hỏa Quay Ngược Thời Gian!',
      });
      return;
    }

    // True elimination
    victim.alive = false;
    victim.deaths += 1;
    victim.lastKillerId = attacker?.id ?? null;
    victim.shroudedStep = null;
    victim.phoenixReformUntil = 0;
    victim.omenUltTarget = null;
    victim.bladeStormKnives = 0;
    victim.huntersFuryShots = 0;
    victim.huntersFuryUntil = 0;
    victim.empressUntil = 0;
    victim.devourUntil = 0;
    victim.devourOrbPos = null;
    victim.dismissUntil = 0;
    victim.stimBuffUntil = 0;
    victim.headhunterActive = false;
    victim.tourDeForceAmmo = 0;
    victim.tourDeForceActive = false;
    victim.chamberAnchor = null;
    victim.reloadingUntil = 0;
    victim.taggedUntil = 0;
    victim.ultPoints = Math.min(victim.ultMax, victim.ultPoints + 1);
    this.spikeHolding.delete(victim.id);

    // Drop Spike if carrier/planter died
    if (
      (this.spike.status === 'carried' && this.spike.carrierId === victim.id) ||
      (this.spike.status === 'planting' && this.spike.planterId === victim.id)
    ) {
      this.spike.status = 'dropped';
      this.spike.carrierId = null;
      this.spike.planterId = null;
      this.spike.site = null;
      this.spike.plantProgress = 0;
      this.spike.x = victim.x;
      this.spike.y = victim.y;
      this.spike.z = victim.z;
    }

    // Cancel defuse if defuser died (preserving half checkpoint!)
    if (this.spike.status === 'defusing' && this.spike.defuserId === victim.id) {
      this.spike.status = 'planted';
      this.spike.defuserId = null;
      this.spike.defuseProgress = this.spike.defuseCheckpoint ? 0.5 : 0;
    }

    let killStreak: number | undefined;
    if (attacker && attacker.id !== victim.id) {
      attacker.kills += 1;
      const nextRoundKills = (this.roundKills.get(attacker.id) ?? 0) + 1;
      this.roundKills.set(attacker.id, nextRoundKills);
      killStreak = Math.min(5, nextRoundKills);
      if (meta.headshot) attacker.headshots += 1;
      if (this.mode !== 'range') {
        attacker.creds = Math.min(VAL_ECONOMY.maxCreds, attacker.creds + VAL_ECONOMY.killReward);
      }
      if (!meta.isUlt) {
        attacker.ultPoints = Math.min(attacker.ultMax, attacker.ultPoints + 1);
      }

      // Signature 2-kill recharge (Jett Tailwind & Phoenix Hot Hands)
      const agentSpec = attacker.agent ? VAL_AGENTS[attacker.agent] : null;
      if (agentSpec && agentSpec.abilities.E.signatureKillRecharge > 0 && attacker.abilityCharges.E === 0) {
        attacker.eSignatureKills += 1;
        if (attacker.eSignatureKills >= agentSpec.abilities.E.signatureKillRecharge) {
          attacker.abilityCharges.E = 1;
          attacker.eSignatureKills = 0;
        }
      }

      // Jett Blade Storm LMB kill refreshes back to 5 knives!
      if (meta.bladeStormRefresh) {
        attacker.bladeStormKnives = 5;
      }

      // Chamber Tour De Force kill spawns a 4.0s slow field (radius 4.5m) at victim's death spot!
      if (meta.tourDeForceSlow) {
        this.slows.push({
          id: `slow_${this.nextEntityId++}`,
          ownerId: attacker.id,
          team: attacker.team,
          x: victim.x,
          y: victim.y,
          z: victim.z,
          radius: 4.5,
          createdAt: this.nowMs,
          expiresAt: this.nowMs + 4_000,
        });
      }

      // Award assists to teammates who damaged victim in last 10s
      const contrib = this.damageContributors.get(victim.id);
      if (contrib) {
        for (const [helperId, lastAt] of contrib.entries()) {
          if (helperId === attacker.id) continue;
          if (this.nowMs - lastAt <= 10_000) {
            const helper = this.participants.get(helperId);
            if (helper && helper.team === attacker.team) {
              helper.assists += 1;
            }
          }
        }
      }
    }

    // Reyna Soul Orb spawn on kill or damage assist within 3000ms (+ Empress auto-Devour & timer reset!)
    const victimContrib = this.damageContributors.get(victim.id);
    for (const cand of this.participants.values()) {
      if (!cand.alive || cand.agent !== 'reyna' || cand.team === victim.team) continue;
      const gotKill = attacker?.id === cand.id;
      const lastAssistDmg = victimContrib?.get(cand.id);
      const recentAssist = lastAssistDmg !== undefined && this.nowMs - lastAssistDmg <= 3_000;
      if (!gotKill && !recentAssist) continue;

      const orbPos = { x: victim.x, y: victim.y + 1.15, z: victim.z };
      this.soulOrbs.push({
        id: `orb_${this.nextEntityId++}`,
        ownerId: cand.id,
        team: cand.team,
        x: orbPos.x,
        y: orbPos.y,
        z: orbPos.z,
        createdAt: this.nowMs,
        expiresAt: this.nowMs + 3_500,
      });

      if (this.nowMs < cand.empressUntil) {
        cand.empressUntil = this.nowMs + 25_000;
        cand.devourUntil = this.nowMs + 2_500;
        cand.devourOrbPos = { ...orbPos };
        this.devourHealCarry.delete(cand.id);
        this.emitEvent('reyna_devour', {
          actorId: cand.id,
          actorName: cand.name,
          team: cand.team,
          agent: 'reyna',
          abilitySlot: 'Q',
          x: cand.x,
          y: cand.y + 1.1,
          z: cand.z,
          x2: orbPos.x,
          y2: orbPos.y,
          z2: orbPos.z,
          label: 'Nữ Hoàng Tự Động Hấp Thụ!',
        });
      }
    }

    this.emitEvent('kill', {
      actorId: attacker?.id,
      actorName: attacker?.name,
      victimId: victim.id,
      victimName: victim.name,
      team: attacker?.team,
      agent: attacker?.agent ?? undefined,
      weaponId: meta.weaponId,
      abilitySlot: meta.abilitySlot,
      headshot: Boolean(meta.headshot),
      streak: killStreak,
      x: victim.x,
      y: victim.y + 1.2,
      z: victim.z,
    });

    if (this.mode === 'range' && victim.isBot) {
      this.rangeRespawnAt.set(victim.id, this.nowMs + 1_800);
    }
  }

  // ==================== ALL 32 AUTHENTIC AGENT ABILITIES ====================

  useAbility(id: string, slot: ValAbilitySlot, opts: ValUseAbilityOptions = {}): ValActionResult {
    if (this.phase !== 'combat' && this.phase !== 'planted' && this.phase !== 'round_end') {
      return { ok: false, reason: 'cannot_use_ability_in_phase' };
    }
    const p = this.participants.get(id);
    if (!p || !p.alive || !p.agent) return { ok: false, reason: 'invalid_player' };

    // Omen From The Shadows [X]: pressing X again during channel cancels teleport cleanly!
    if (p.agent === 'omen' && slot === 'X' && p.omenUltTarget !== null) {
      p.omenUltTarget = null;
      p.equipUntil = Math.max(p.equipUntil, this.nowMs + 450);
      this.emitEvent('tp', {
        actorId: p.id,
        actorName: p.name,
        team: p.team,
        agent: 'omen',
        abilitySlot: 'X',
        x: p.x,
        y: p.y,
        z: p.z,
        label: 'Hủy Từ Bóng Đêm',
      });
      return { ok: true };
    }

    if (p.omenUltTarget !== null) return { ok: false, reason: 'channeling_ult' };
    if (p.shroudedStep !== null) return { ok: false, reason: 'channeling_ability' };
    if (p.chamberAnchor !== null && p.chamberAnchor.tpFinishAt > 0) {
      return { ok: false, reason: 'channeling_ability' };
    }
    if (this.nowMs < p.phoenixReformUntil) return { ok: false, reason: 'reforming' };
    if (this.nowMs < p.dismissUntil) return { ok: false, reason: 'dismissed' };

    const agentSpec = VAL_AGENTS[p.agent];
    const abSpec = agentSpec.abilities[slot];

    const customChargeCheck =
      (p.agent === 'reyna' && (slot === 'Q' || slot === 'E')) ||
      (p.agent === 'chamber' && (slot === 'Q' || slot === 'E' || (slot === 'X' && p.tourDeForceAmmo > 0)));

    if (!customChargeCheck) {
      if (slot === 'X') {
        if (this.mode !== 'range' && p.ultPoints < p.ultMax) {
          return { ok: false, reason: 'ult_not_ready' };
        }
      } else {
        if (this.mode !== 'range' && p.abilityCharges[slot] <= 0) {
          return { ok: false, reason: 'no_ability_charges' };
        }
      }
    }

    const ox = p.x;
    const oy = p.y + this.getEyeHeight(p);
    const oz = p.z;
    const dir = valAimToDirection(p.yaw, p.pitch);
    const boxes = this.getActiveBoxes();

    const consumeCharge = () => {
      if (this.mode === 'range') return;
      if (slot === 'X') {
        p.ultPoints = 0;
      } else {
        p.abilityCharges[slot] = Math.max(0, p.abilityCharges[slot] - 1);
        if (abSpec.cooldownSec > 0 && p.abilityCooldownUntil[slot] <= this.nowMs) {
          p.abilityCooldownUntil[slot] = this.nowMs + abSpec.cooldownSec * 1000;
        }
      }
    };

    // ----- JETT -----
    if (p.agent === 'jett') {
      if (slot === 'C') {
        // Cloudburst smoke
        consumeCharge();
        this.projectiles.push({
          id: `proj_${this.nextEntityId++}`,
          ownerId: p.id,
          team: p.team,
          kind: 'jett_smoke',
          x: ox + dir.x * 0.5,
          y: oy + dir.y * 0.5,
          z: oz + dir.z * 0.5,
          vx: dir.x * 24,
          vy: dir.y * 24 + 1.2,
          vz: dir.z * 24,
          bouncesLeft: 0,
          fuseAt: this.nowMs + 280,
          createdAt: this.nowMs,
        });
        this.emitEvent('ability', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'jett',
          abilitySlot: 'C',
          x: ox,
          y: oy,
          z: oz,
          label: 'Bão Mây',
        });
        return { ok: true };
      }
      if (slot === 'Q') {
        // Updraft vertical boost
        consumeCharge();
        p.vy = 9.6;
        p.y += 0.08;
        p.grounded = false;
        p.makingNoise = true;
        this.emitEvent('dash', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'jett',
          abilitySlot: 'Q',
          x: p.x,
          y: p.y,
          z: p.z,
          label: 'Updraft',
        });
        return { ok: true };
      }
      if (slot === 'E') {
        // Tailwind fast dash
        consumeCharge();
        const moveLen = Math.hypot(p.vx, p.vz);
        const dashDirX = moveLen > 0.3 ? p.vx / moveLen : -Math.sin(p.yaw);
        const dashDirZ = moveLen > 0.3 ? p.vz / moveLen : -Math.cos(p.yaw);
        p.dashVx = dashDirX * 17.5;
        p.dashVz = dashDirZ * 17.5;
        p.vx = p.dashVx;
        p.vz = p.dashVz;
        p.dashUntil = this.nowMs + 230;
        p.tailwindReadyUntil = this.nowMs + 12_000;
        p.makingNoise = true;
        this.emitEvent('dash', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'jett',
          abilitySlot: 'E',
          x: p.x,
          y: p.y + 0.9,
          z: p.z,
          x2: p.x + dashDirX * 4,
          y2: p.y + 0.9,
          z2: p.z + dashDirZ * 4,
          label: 'Tailwind',
        });
        return { ok: true };
      }
      if (slot === 'X') {
        // Blade Storm
        consumeCharge();
        p.bladeStormKnives = 5;
        p.nextFireAt = this.nowMs + 120;
        this.emitEvent('dash', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'jett',
          abilitySlot: 'X',
          x: p.x,
          y: p.y + 1.3,
          z: p.z,
          label: 'Bão Phi Tiêu!',
        });
        return { ok: true };
      }
    }

    // ----- PHOENIX -----
    if (p.agent === 'phoenix') {
      if (slot === 'C') {
        // Blaze 6-segment fire wall
        consumeCharge();
        const fwdX = -Math.sin(p.yaw);
        const fwdZ = -Math.cos(p.yaw);
        for (let i = 0; i < 6; i++) {
          const dist = 2.0 + i * 1.75;
          const fx = clamp(p.x + fwdX * dist, 1.5, ASCENT_WIDTH - 1.5);
          const fz = clamp(p.z + fwdZ * dist, 1.5, ASCENT_DEPTH - 1.5);
          const wallCheck = raycastBoxes3D(ox, p.y + 0.8, oz, fwdX, 0, fwdZ, dist, boxes);
          if (wallCheck && wallCheck.dist < dist - 0.3) break;
          const fy = getFloorHeightAt(fx, fz, p.y, boxes, ASCENT_MAP_RAMPS);
          this.fires.push({
            id: `fire_${this.nextEntityId++}`,
            ownerId: p.id,
            team: p.team,
            kind: 'wall_seg',
            x: fx,
            y: fy,
            z: fz,
            radius: 1.0,
            height: 2.8,
            healOwner: true,
            dps: 30,
            createdAt: this.nowMs,
            expiresAt: this.nowMs + 8_000,
          });
        }
        this.emitEvent('ability', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'phoenix',
          abilitySlot: 'C',
          x: p.x,
          y: p.y + 1.0,
          z: p.z,
          label: 'Tường Lửa',
        });
        return { ok: true };
      }
      if (slot === 'Q') {
        // Curveball flash (left or right)
        consumeCharge();
        const curveDir: -1 | 1 = opts.altFire ? 1 : -1;
        this.projectiles.push({
          id: `proj_${this.nextEntityId++}`,
          ownerId: p.id,
          team: p.team,
          kind: 'phoenix_flash',
          x: ox + dir.x * 0.5,
          y: oy + dir.y * 0.3,
          z: oz + dir.z * 0.5,
          vx: dir.x * 15.5,
          vy: dir.y * 12,
          vz: dir.z * 15.5,
          bouncesLeft: 0,
          curveDir,
          fuseAt: this.nowMs + 550,
          createdAt: this.nowMs,
        });
        this.emitEvent('ability', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'phoenix',
          abilitySlot: 'Q',
          x: ox,
          y: oy,
          z: oz,
          label: 'Cầu Lửa Chớp',
        });
        return { ok: true };
      }
      if (slot === 'E') {
        // Hot Hands molly
        consumeCharge();
        this.projectiles.push({
          id: `proj_${this.nextEntityId++}`,
          ownerId: p.id,
          team: p.team,
          kind: 'phoenix_molly',
          x: ox + dir.x * 0.5,
          y: oy + dir.y * 0.5,
          z: oz + dir.z * 0.5,
          vx: dir.x * 16.5,
          vy: dir.y * 16.5 + 3.2,
          vz: dir.z * 16.5,
          bouncesLeft: 1,
          fuseAt: this.nowMs + 1_500,
          createdAt: this.nowMs,
        });
        this.emitEvent('ability', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'phoenix',
          abilitySlot: 'E',
          x: ox,
          y: oy,
          z: oz,
          label: 'Bàn Tay Lửa',
        });
        return { ok: true };
      }
      if (slot === 'X') {
        // Run It Back
        consumeCharge();
        p.runItBackAnchor = {
          x: p.x,
          y: p.y,
          z: p.z,
          expiresAt: this.nowMs + 10_000,
        };
        this.emitEvent('tp', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'phoenix',
          abilitySlot: 'X',
          x: p.x,
          y: p.y,
          z: p.z,
          label: 'Quay Ngược Thời Gian!',
        });
        return { ok: true };
      }
    }

    // ----- OMEN -----
    if (p.agent === 'omen') {
      if (slot === 'C') {
        // Shrouded Step: authentic 1.0s wind-up channel (vulnerable at origin) -> teleport -> 0.55s unequip lock!
        const maxTp = 15;
        let tx = ox + dir.x * maxTp;
        let ty = p.y;
        let tz = oz + dir.z * maxTp;

        if (
          opts.targetX !== undefined &&
          opts.targetZ !== undefined &&
          Number.isFinite(opts.targetX) &&
          Number.isFinite(opts.targetZ)
        ) {
          const dxTarget = opts.targetX - p.x;
          const dzTarget = opts.targetZ - p.z;
          const distTarget = Math.hypot(dxTarget, dzTarget);
          const scale = distTarget > maxTp ? maxTp / distTarget : 1;
          tx = clamp(p.x + dxTarget * scale, 1.5, ASCENT_WIDTH - 1.5);
          tz = clamp(p.z + dzTarget * scale, 1.5, ASCENT_DEPTH - 1.5);
          ty = getFloorHeightAt(tx, tz, p.y + 2.5, boxes, ASCENT_MAP_RAMPS);
        } else {
          const boxHit = raycastBoxes3D(ox, oy, oz, dir.x, dir.y, dir.z, maxTp, boxes);
          let floorDist = Infinity;
          if (dir.y < -0.02) {
            floorDist = -oy / dir.y;
          }

          if (boxHit && boxHit.dist <= floorDist) {
            if (boxHit.normal.y > 0.5 && boxHit.box.walkableTop) {
              tx = boxHit.hitX;
              ty = boxHit.box.y2;
              tz = boxHit.hitZ;
            } else {
              tx = boxHit.hitX + boxHit.normal.x * (VAL_PLAYER_RADIUS + 0.18);
              tz = boxHit.hitZ + boxHit.normal.z * (VAL_PLAYER_RADIUS + 0.18);
              ty = getFloorHeightAt(tx, tz, Math.max(p.y, boxHit.hitY), boxes, ASCENT_MAP_RAMPS);
            }
          } else if (floorDist < maxTp && floorDist > 0.5) {
            tx = ox + dir.x * floorDist;
            tz = oz + dir.z * floorDist;
            ty = getFloorHeightAt(tx, tz, p.y + 0.4, boxes, ASCENT_MAP_RAMPS);
          } else {
            tx = clamp(tx, 1.6, ASCENT_WIDTH - 1.6);
            tz = clamp(tz, 1.6, ASCENT_DEPTH - 1.6);
            ty = getFloorHeightAt(tx, tz, Math.max(p.y, oy + dir.y * maxTp), boxes, ASCENT_MAP_RAMPS);
          }
        }

        tx = clamp(tx, 1.5, ASCENT_WIDTH - 1.5);
        tz = clamp(tz, 1.5, ASCENT_DEPTH - 1.5);
        if (this.mode === 'duel_1v1') {
          tx = Math.min(tx, 28.6);
        }

        if (isPointInsideAnyBox(tx, ty, tz, boxes)) {
          // Step back slightly toward Omen until clear
          for (let frac = 0.85; frac >= 0.2; frac -= 0.15) {
            const cx = p.x + (tx - p.x) * frac;
            const cz = p.z + (tz - p.z) * frac;
            const cy = getFloorHeightAt(cx, cz, ty, boxes, ASCENT_MAP_RAMPS);
            if (!isPointInsideAnyBox(cx, cy, cz, boxes)) {
              tx = cx;
              ty = cy;
              tz = cz;
              break;
            }
          }
        }

        consumeCharge();
        p.shroudedStep = {
          originX: p.x,
          originY: p.y,
          originZ: p.z,
          targetX: tx,
          targetY: ty,
          targetZ: tz,
          startedAt: this.nowMs,
          finishAt: this.nowMs + 1_000,
        };
        p.equipUntil = Math.max(p.equipUntil, this.nowMs + 1_550);
        p.reloadingUntil = 0;
        this.reloadingWeapon.delete(p.id);
        this.emitEvent('omen_tp_start', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'omen',
          abilitySlot: 'C',
          x: p.x,
          y: p.y,
          z: p.z,
          x2: tx,
          y2: ty,
          z2: tz,
          label: 'Bước Chân Bóng Tối',
        });
        return { ok: true };
      }
      if (slot === 'Q') {
        // Paranoia wall-piercing wave (24m range, 2.0s nearsight)
        consumeCharge();
        const projId = `proj_${this.nextEntityId++}`;
        this.paranoiaHits.set(projId, new Set([p.id]));
        this.projectiles.push({
          id: projId,
          ownerId: p.id,
          team: p.team,
          kind: 'omen_paranoia',
          x: ox + dir.x * 0.5,
          y: oy - 0.15,
          z: oz + dir.z * 0.5,
          vx: dir.x * 20,
          vy: dir.y * 20,
          vz: dir.z * 20,
          bouncesLeft: 0,
          fuseAt: this.nowMs + 1_200,
          createdAt: this.nowMs,
        });
        this.emitEvent('ability', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'omen',
          abilitySlot: 'Q',
          x: ox,
          y: oy,
          z: oz,
          label: 'Ám Ảnh Cận Thị',
        });
        return { ok: true };
      }
      if (slot === 'E') {
        // Dark Cover hollow smoke (radius 3.75m, 520ms travel -> 15s bloom, 30s recharge)
        consumeCharge();
        const tx = clamp(
          opts.targetX !== undefined && Number.isFinite(opts.targetX) ? opts.targetX : ox + dir.x * 12,
          1.8,
          ASCENT_WIDTH - 1.8,
        );
        const tz = clamp(
          opts.targetZ !== undefined && Number.isFinite(opts.targetZ) ? opts.targetZ : oz + dir.z * 12,
          1.8,
          ASCENT_DEPTH - 1.8,
        );
        const ty = getFloorHeightAt(tx, tz, p.y + 1.0, boxes, ASCENT_MAP_RAMPS);
        this.smokes.push({
          id: `smoke_${this.nextEntityId++}`,
          ownerId: p.id,
          team: p.team,
          kind: 'omen',
          style: 'hollow',
          x: tx,
          y: ty,
          z: tz,
          radius: 3.75,
          createdAt: this.nowMs,
          bloomAt: this.nowMs + 520,
          expiresAt: this.nowMs + 15_520,
          originX: ox,
          originY: oy,
          originZ: oz,
        });
        this.emitEvent('smoke_pop', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'omen',
          abilitySlot: 'E',
          x: tx,
          y: ty + 1.5,
          z: tz,
          radius: 3.75,
        });
        return { ok: true };
      }
      if (slot === 'X') {
        // From The Shadows global teleport
        consumeCharge();
        const fallbackSite = ASCENT_SITES[0]!;
        let tx = clamp(
          opts.targetX !== undefined && Number.isFinite(opts.targetX) ? opts.targetX : fallbackSite.centerX,
          2.0,
          ASCENT_WIDTH - 2.0,
        );
        const tz = clamp(
          opts.targetZ !== undefined && Number.isFinite(opts.targetZ) ? opts.targetZ : fallbackSite.centerZ,
          2.0,
          ASCENT_DEPTH - 2.0,
        );
        if (this.mode === 'duel_1v1') {
          tx = Math.min(tx, 28.5);
        }
        const ty = getFloorHeightAt(tx, tz, 2.5, boxes, ASCENT_MAP_RAMPS);
        p.omenUltTarget = {
          x: tx,
          y: ty,
          z: tz,
          finishAt: this.nowMs + 2_800,
          hp: 100,
        };
        this.emitEvent('tp', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'omen',
          abilitySlot: 'X',
          x: p.x,
          y: p.y,
          z: p.z,
          x2: tx,
          y2: ty,
          z2: tz,
          label: 'Từ Bóng Đêm!',
        });
        return { ok: true };
      }
    }

    // ----- SOVA -----
    if (p.agent === 'sova') {
      if (slot === 'C') {
        // Owl Recon Pulse
        consumeCharge();
        this.projectiles.push({
          id: `proj_${this.nextEntityId++}`,
          ownerId: p.id,
          team: p.team,
          kind: 'sova_drone',
          x: ox + dir.x * 0.6,
          y: oy,
          z: oz + dir.z * 0.6,
          vx: dir.x * 22,
          vy: dir.y * 8,
          vz: dir.z * 22,
          bouncesLeft: 0,
          fuseAt: this.nowMs + 900,
          createdAt: this.nowMs,
        });
        // Immediate forward cone scan (24m)
        for (const enemy of this.participants.values()) {
          if (!enemy.alive || enemy.team === p.team) continue;
          const ex = enemy.x - ox;
          const ey = enemy.y + 1.1 - oy;
          const ez = enemy.z - oz;
          const dist = Math.hypot(ex, ey, ez);
          if (dist > 24 || dist < 0.1) continue;
          const dot = (ex * dir.x + ey * dir.y + ez * dir.z) / dist;
          if (dot > 0.6 && hasLineOfSight3D(ox, oy, oz, enemy.x, enemy.y + 1.1, enemy.z, boxes)) {
            enemy.revealUntil = Math.max(enemy.revealUntil, this.nowMs + 3_000);
          }
        }
        this.emitEvent('recon_pulse', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'sova',
          abilitySlot: 'C',
          x: ox + dir.x * 4,
          y: oy,
          z: oz + dir.z * 4,
          radius: 12,
        });
        return { ok: true };
      }
      if (slot === 'Q' || slot === 'E') {
        // Shock Bolt (Q) or Recon Bolt (E) with 0/1/2 bounces & charge speed
        consumeCharge();
        const charge = clamp(opts.chargeRatio ?? 0.7, 0.35, 1.0);
        const bounces = Math.round(clamp(opts.bounces ?? 0, 0, 2));
        const speed = 16 + charge * 22;
        this.projectiles.push({
          id: `proj_${this.nextEntityId++}`,
          ownerId: p.id,
          team: p.team,
          kind: slot === 'E' ? 'sova_recon' : 'sova_shock',
          x: ox + dir.x * 0.5,
          y: oy + dir.y * 0.5,
          z: oz + dir.z * 0.5,
          vx: dir.x * speed,
          vy: dir.y * speed + 1.4,
          vz: dir.z * speed,
          bouncesLeft: bounces,
          fuseAt: this.nowMs + 4_500,
          createdAt: this.nowMs,
        });
        this.emitEvent('ability', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'sova',
          abilitySlot: slot,
          x: ox,
          y: oy,
          z: oz,
          label: slot === 'E' ? 'Tên Trinh Sát' : 'Tên Sốc Điện',
        });
        return { ok: true };
      }
      if (slot === 'X') {
        // Hunter's Fury (3 wall-piercing beams)
        consumeCharge();
        p.huntersFuryShots = 3;
        p.huntersFuryUntil = this.nowMs + 7_500;
        p.nextFireAt = this.nowMs + 150;
        this.emitEvent('recon_pulse', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'sova',
          abilitySlot: 'X',
          x: p.x,
          y: p.y + 1.4,
          z: p.z,
          radius: 5,
          label: 'Cơn Thịnh Nộ Thợ Săn!',
        });
        return { ok: true };
      }
    }

    // ----- SAGE -----
    if (p.agent === 'sage') {
      if (slot === 'C') {
        // Barrier Orb — 4 solid 1.3m x 2.8m x 0.75m ice segments (600 HP each, 30s)
        consumeCharge();
        const fwdX = -Math.sin(p.yaw);
        const fwdZ = -Math.cos(p.yaw);
        const centerX = clamp(p.x + fwdX * 3.2, 2.2, ASCENT_WIDTH - 2.2);
        const centerZ = clamp(p.z + fwdZ * 3.2, 2.2, ASCENT_DEPTH - 2.2);
        const baseY = getFloorHeightAt(centerX, centerZ, p.y, boxes, ASCENT_MAP_RAMPS);

        const facingNS = Math.abs(Math.cos(p.yaw)) >= Math.abs(Math.sin(p.yaw));
        const runAlongX = opts.rotateWall ? !facingNS : facingNS;
        const wallId = `icewall_${this.nextEntityId++}`;
        const segW = 1.3;
        const segT = 0.75;
        const segH = 2.8;

        for (let i = 0; i < 4; i++) {
          const offset = (i - 1.5) * segW;
          const sx = runAlongX ? centerX + offset : centerX;
          const sz = runAlongX ? centerZ : centerZ + offset;
          const halfX = (runAlongX ? segW : segT) * 0.5;
          const halfZ = (runAlongX ? segT : segW) * 0.5;
          const seg: ValIceWallSegment = {
            id: `${wallId}_${i}`,
            wallId,
            ownerId: p.id,
            team: p.team,
            x1: clamp(sx - halfX, 1.0, ASCENT_WIDTH - 1.0),
            y1: baseY,
            z1: clamp(sz - halfZ, 1.0, ASCENT_DEPTH - 1.0),
            x2: clamp(sx + halfX, 1.0, ASCENT_WIDTH - 1.0),
            y2: baseY + segH,
            z2: clamp(sz + halfZ, 1.0, ASCENT_DEPTH - 1.0),
            hp: 400,
            maxHp: 800,
            createdAt: this.nowMs,
            fortifiedAt: this.nowMs + 3_300,
            expiresAt: this.nowMs + 30_000,
          };
          this.iceWalls.push(seg);

          // Authentic Sage wall-boost: if any alive player overlaps the new ice block, lift them onto top!
          for (const target of this.participants.values()) {
            if (!target.alive) continue;
            if (
              target.x + VAL_PLAYER_RADIUS > seg.x1 &&
              target.x - VAL_PLAYER_RADIUS < seg.x2 &&
              target.z + VAL_PLAYER_RADIUS > seg.z1 &&
              target.z - VAL_PLAYER_RADIUS < seg.z2 &&
              target.y < seg.y2 &&
              target.y + VAL_PLAYER_HEIGHT_STAND > seg.y1
            ) {
              target.y = seg.y2;
              target.vy = 0;
              target.grounded = true;
            }
          }
        }
        this.emitEvent('ice_wall', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'sage',
          abilitySlot: 'C',
          x: centerX,
          y: baseY + 1.4,
          z: centerZ,
          label: 'Tường Băng',
        });
        return { ok: true };
      }
      if (slot === 'Q') {
        // Slow Orb
        consumeCharge();
        this.projectiles.push({
          id: `proj_${this.nextEntityId++}`,
          ownerId: p.id,
          team: p.team,
          kind: 'sage_slow',
          x: ox + dir.x * 0.5,
          y: oy + dir.y * 0.5,
          z: oz + dir.z * 0.5,
          vx: dir.x * 18,
          vy: dir.y * 18 + 2.8,
          vz: dir.z * 18,
          bouncesLeft: 1,
          fuseAt: this.nowMs + 1_800,
          createdAt: this.nowMs,
        });
        this.emitEvent('ability', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'sage',
          abilitySlot: 'Q',
          x: ox,
          y: oy,
          z: oz,
          label: 'Cầu Làm Chậm',
        });
        return { ok: true };
      }
      if (slot === 'E') {
        // Healing Orb: RMB self (+50 over 4s) or LMB ally (+100 over 4s)
        if (opts.altFire) {
          if (p.hp >= p.maxHp) return { ok: false, reason: 'already_full_hp' };
          consumeCharge();
          p.healUntil = this.nowMs + 4_000;
          this.healRates.set(p.id, 12.5);
          this.emitEvent('heal', {
            actorId: p.id,
            actorName: p.name,
            victimId: p.id,
            team: p.team,
            agent: 'sage',
            abilitySlot: 'E',
            x: p.x,
            y: p.y + 1.1,
            z: p.z,
          });
          return { ok: true };
        }

        // LMB: find best wounded ally within 18m
        let bestAlly: ValParticipantState | null = null;
        let bestScore = -Infinity;
        for (const ally of this.participants.values()) {
          if (!ally.alive || ally.id === p.id || ally.team !== p.team) continue;
          if (ally.hp >= ally.maxHp) continue;
          const ax = ally.x - ox;
          const ay = ally.y + 1.1 - oy;
          const az = ally.z - oz;
          const dist = Math.hypot(ax, ay, az);
          if (dist > 18) continue;
          const dot = dist > 0.01 ? (ax * dir.x + ay * dir.y + az * dir.z) / dist : 1;
          const score = dot * 10 - dist * 0.3;
          if (score > bestScore) {
            bestScore = score;
            bestAlly = ally;
          }
        }
        if (!bestAlly) {
          return { ok: false, reason: 'no_wounded_ally' };
        }
        consumeCharge();
        bestAlly.healUntil = this.nowMs + 4_000;
        this.healRates.set(bestAlly.id, 25);
        this.emitEvent('heal', {
          actorId: p.id,
          actorName: p.name,
          victimId: bestAlly.id,
          team: p.team,
          agent: 'sage',
          abilitySlot: 'E',
          x: bestAlly.x,
          y: bestAlly.y + 1.1,
          z: bestAlly.z,
        });
        return { ok: true };
      }
      if (slot === 'X') {
        // Resurrection: revive nearest dead ally (or solo 1v1 battle surge!)
        const teammates = [...this.participants.values()].filter((m) => m.team === p.team && m.id !== p.id);
        if (teammates.length === 0) {
          // 1v1 solo battle surge
          consumeCharge();
          p.hp = 100;
          p.shield = 50;
          p.maxShield = 50;
          this.emitEvent('resurrect', {
            actorId: p.id,
            actorName: p.name,
            victimId: p.id,
            team: p.team,
            agent: 'sage',
            abilitySlot: 'X',
            x: p.x,
            y: p.y + 1.0,
            z: p.z,
            label: 'Hồi Sinh Chiến Ý (+100 HP & 50 Giáp)!',
          });
          return { ok: true };
        }

        let nearestDead: ValParticipantState | null = null;
        let nearestDist = 12;
        for (const ally of teammates) {
          if (ally.alive) continue;
          const d = Math.hypot(ally.x - p.x, ally.z - p.z);
          if (d <= nearestDist) {
            nearestDist = d;
            nearestDead = ally;
          }
        }
        if (!nearestDead) {
          return { ok: false, reason: 'no_dead_ally_in_range' };
        }
        consumeCharge();
        nearestDead.alive = true;
        nearestDead.hp = 100;
        nearestDead.shield = 0;
        nearestDead.maxShield = 0;
        nearestDead.vx = 0;
        nearestDead.vy = 0;
        nearestDead.vz = 0;
        nearestDead.flashUntil = 0;
        nearestDead.nearsightUntil = 0;
        nearestDead.slowUntil = 0;
        nearestDead.taggedUntil = 0;
        this.emitEvent('resurrect', {
          actorId: p.id,
          actorName: p.name,
          victimId: nearestDead.id,
          victimName: nearestDead.name,
          team: p.team,
          agent: 'sage',
          abilitySlot: 'X',
          x: nearestDead.x,
          y: nearestDead.y + 1.0,
          z: nearestDead.z,
          label: `Ngọc hồi sinh ${nearestDead.name}!`,
        });
        return { ok: true };
      }
    }

    // ----- REYNA -----
    if (p.agent === 'reyna') {
      if (slot === 'C') {
        // Leer: wall-piercing purple eye 9m forward (100 HP, 2.6s duration, blinds enemies looking toward it within 32m)
        consumeCharge();
        let lx = clamp(ox + dir.x * 9.0, 1.5, ASCENT_WIDTH - 1.5);
        let ly = clamp(oy + dir.y * 9.0, 1.4, 5.0);
        let lz = clamp(oz + dir.z * 9.0, 1.5, ASCENT_DEPTH - 1.5);

        // If eye lands literally inside a wall box, emerge cleanly past the wall (or step slightly back)
        if (isPointInsideAnyBox(lx, Math.max(0, ly - 0.5), lz, boxes, 0.22, 0.5)) {
          const probeDists = [10.0, 10.8, 11.6, 8.0, 7.0, 6.0, 4.5];
          for (const dProbe of probeDists) {
            const cx = clamp(ox + dir.x * dProbe, 1.5, ASCENT_WIDTH - 1.5);
            const cy = clamp(oy + dir.y * dProbe, 1.4, 5.0);
            const cz = clamp(oz + dir.z * dProbe, 1.5, ASCENT_DEPTH - 1.5);
            if (!isPointInsideAnyBox(cx, Math.max(0, cy - 0.5), cz, boxes, 0.22, 0.5)) {
              lx = cx;
              ly = cy;
              lz = cz;
              break;
            }
          }
        }

        this.leerEyes.push({
          id: `leer_${this.nextEntityId++}`,
          ownerId: p.id,
          team: p.team,
          x: lx,
          y: ly,
          z: lz,
          hp: 100,
          maxHp: 100,
          createdAt: this.nowMs,
          expiresAt: this.nowMs + 2_600,
        });
        this.emitEvent('reyna_leer', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'reyna',
          abilitySlot: 'C',
          x: lx,
          y: ly,
          z: lz,
          radius: 32,
          label: 'Ánh Nhìn Hư Không',
        });
        return { ok: true };
      }

      if (slot === 'Q' || slot === 'E') {
        const isDismiss = slot === 'E';
        const empressFreeDismiss = isDismiss && this.nowMs < p.empressUntil;
        const hasSoulCharge =
          this.mode === 'range' || empressFreeDismiss || p.abilityCharges.Q > 0 || p.abilityCharges.E > 0;
        if (!hasSoulCharge) {
          return { ok: false, reason: 'no_ability_charges' };
        }

        // Find nearest active Soul Orb belonging to this Reyna
        let bestIdx = -1;
        let bestDist = Infinity;
        for (let i = 0; i < this.soulOrbs.length; i++) {
          const orb = this.soulOrbs[i]!;
          if (orb.ownerId !== p.id || orb.expiresAt <= this.nowMs) continue;
          const d = Math.hypot(orb.x - p.x, orb.z - p.z);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }

        let orbPos: { x: number; y: number; z: number };
        if (bestIdx >= 0) {
          const consumed = this.soulOrbs[bestIdx]!;
          orbPos = { x: consumed.x, y: consumed.y, z: consumed.z };
          this.soulOrbs.splice(bestIdx, 1);
        } else if (this.mode === 'range') {
          orbPos = {
            x: clamp(ox + dir.x * 4.0, 1.5, ASCENT_WIDTH - 1.5),
            y: Math.max(0.8, oy),
            z: clamp(oz + dir.z * 4.0, 1.5, ASCENT_DEPTH - 1.5),
          };
        } else {
          return { ok: false, reason: 'no_soul_orb' };
        }

        if (this.mode !== 'range' && !empressFreeDismiss) {
          if (p.abilityCharges[slot] > 0) {
            p.abilityCharges[slot] -= 1;
          } else {
            const otherSlot: 'Q' | 'E' = slot === 'Q' ? 'E' : 'Q';
            p.abilityCharges[otherSlot] = Math.max(0, p.abilityCharges[otherSlot] - 1);
          }
        }

        if (slot === 'Q') {
          // Devour: 2.5s heal tether @ 40 HP/s up to 100 HP + overheal shield up to 50 (150 total!)
          p.devourUntil = this.nowMs + 2_500;
          p.devourOrbPos = orbPos;
          this.devourHealCarry.delete(p.id);
          this.emitEvent('reyna_devour', {
            actorId: p.id,
            actorName: p.name,
            team: p.team,
            agent: 'reyna',
            abilitySlot: 'Q',
            x: p.x,
            y: p.y + 1.1,
            z: p.z,
            x2: orbPos.x,
            y2: orbPos.y,
            z2: orbPos.z,
            label: 'Hấp Thụ Linh Hồn',
          });
          return { ok: true };
        }

        // Dismiss: 2.0s Intangible invulnerable +30% speed (invisible if Empress active!), cannot shoot
        p.dismissUntil = this.nowMs + 2_000;
        p.equipUntil = Math.max(p.equipUntil, this.nowMs + 2_350);
        p.reloadingUntil = 0;
        this.reloadingWeapon.delete(p.id);
        this.emitEvent('reyna_dismiss', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'reyna',
          abilitySlot: 'E',
          x: p.x,
          y: p.y + 1.1,
          z: p.z,
          x2: orbPos.x,
          y2: orbPos.y,
          z2: orbPos.z,
          label: this.nowMs < p.empressUntil ? 'Bất Diệt (Tàng Hình)!' : 'Bất Diệt',
        });
        return { ok: true };
      }

      if (slot === 'X') {
        // Empress: 25s +15% fire rate, +35% reload speed, auto-Devour & timer refresh on kill!
        consumeCharge();
        p.empressUntil = this.nowMs + 25_000;
        this.emitEvent('reyna_empress', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'reyna',
          abilitySlot: 'X',
          x: p.x,
          y: p.y + 1.2,
          z: p.z,
          label: 'Nữ Hoàng Hư Không!',
        });
        return { ok: true };
      }
    }

    // ----- BRIMSTONE -----
    if (p.agent === 'brimstone') {
      if (slot === 'C') {
        // Stim Beacon: 6m radius, 12s, +15% fire rate & move speed to allies!
        consumeCharge();
        const fwdX = -Math.sin(p.yaw);
        const fwdZ = -Math.cos(p.yaw);
        const wallCheck = raycastBoxes3D(ox, p.y + 0.8, oz, fwdX, 0, fwdZ, 3.5, boxes);
        const placeDist = wallCheck ? Math.max(0.6, wallCheck.dist - 0.35) : 3.5;
        const bx = clamp(p.x + fwdX * placeDist, 1.5, ASCENT_WIDTH - 1.5);
        const bz = clamp(p.z + fwdZ * placeDist, 1.5, ASCENT_DEPTH - 1.5);
        const by = getFloorHeightAt(bx, bz, p.y + 0.5, boxes, ASCENT_MAP_RAMPS);

        this.stimBeacons.push({
          id: `stim_${this.nextEntityId++}`,
          ownerId: p.id,
          team: p.team,
          x: bx,
          y: by,
          z: bz,
          radius: 6.0,
          createdAt: this.nowMs,
          expiresAt: this.nowMs + 12_000,
        });
        this.emitEvent('brim_stim', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'brimstone',
          abilitySlot: 'C',
          x: bx,
          y: by + 0.2,
          z: bz,
          radius: 6.0,
          label: 'Trạm Kích Thích',
        });
        return { ok: true };
      }

      if (slot === 'Q') {
        // Incendiary: bouncing molly -> 7.0s 60 DPS fire zone
        consumeCharge();
        this.projectiles.push({
          id: `proj_${this.nextEntityId++}`,
          ownerId: p.id,
          team: p.team,
          kind: 'brim_molly',
          x: ox + dir.x * 0.5,
          y: oy + dir.y * 0.5,
          z: oz + dir.z * 0.5,
          vx: dir.x * 18.5,
          vy: dir.y * 18.5 + 3.4,
          vz: dir.z * 18.5,
          bouncesLeft: 1,
          fuseAt: this.nowMs + 2_000,
          createdAt: this.nowMs,
        });
        this.emitEvent('ability', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'brimstone',
          abilitySlot: 'Q',
          x: ox,
          y: oy,
          z: oz,
          label: 'Lựu Đạn Cháy',
        });
        return { ok: true };
      }

      if (slot === 'E') {
        // Sky Smoke: deploy 1-3 simultaneous solid smokes with 1.0s sky-drop & 19.25s active duration!
        const maxAvailable = this.mode === 'range' ? 3 : Math.min(3, p.abilityCharges.E);
        if (maxAvailable <= 0) {
          return { ok: false, reason: 'no_ability_charges' };
        }

        const rawTargets: Array<{ x: number; z: number }> = [];
        if (Array.isArray(opts.targets) && opts.targets.length > 0) {
          for (const t of opts.targets) {
            if (t && Number.isFinite(t.x) && Number.isFinite(t.z)) {
              rawTargets.push({ x: t.x, z: t.z });
            }
          }
        }
        if (rawTargets.length === 0) {
          rawTargets.push({
            x: opts.targetX !== undefined && Number.isFinite(opts.targetX) ? opts.targetX : ox + dir.x * 12,
            z: opts.targetZ !== undefined && Number.isFinite(opts.targetZ) ? opts.targetZ : oz + dir.z * 12,
          });
        }

        const deployTargets = rawTargets.slice(0, maxAvailable);
        if (this.mode !== 'range') {
          p.abilityCharges.E = Math.max(0, p.abilityCharges.E - deployTargets.length);
        }

        for (const t of deployTargets) {
          const tx = clamp(t.x, 1.8, ASCENT_WIDTH - 1.8);
          const tz = clamp(t.z, 1.8, ASCENT_DEPTH - 1.8);
          const ty = getFloorHeightAt(tx, tz, p.y + 1.0, boxes, ASCENT_MAP_RAMPS);
          this.smokes.push({
            id: `smoke_${this.nextEntityId++}`,
            ownerId: p.id,
            team: p.team,
            kind: 'brimstone',
            style: 'solid',
            x: tx,
            y: ty,
            z: tz,
            radius: 4.1,
            createdAt: this.nowMs,
            bloomAt: this.nowMs + 1_000,
            expiresAt: this.nowMs + 20_250,
            originX: tx,
            originY: 22,
            originZ: tz,
          });
          this.emitEvent('brim_sky_smoke', {
            actorId: p.id,
            actorName: p.name,
            team: p.team,
            agent: 'brimstone',
            abilitySlot: 'E',
            x: tx,
            y: ty + 1.5,
            z: tz,
            radius: 4.1,
            label: 'Khói Không Phủ',
          });
        }
        return { ok: true };
      }

      if (slot === 'X') {
        // Orbital Strike: 1.5s warning telegraph -> 3.0s 180 DPS sky laser (radius 5.2m)!
        consumeCharge();
        let tx = clamp(
          opts.targetX !== undefined && Number.isFinite(opts.targetX) ? opts.targetX : ox + dir.x * 14,
          2.0,
          ASCENT_WIDTH - 2.0,
        );
        const tz = clamp(
          opts.targetZ !== undefined && Number.isFinite(opts.targetZ) ? opts.targetZ : oz + dir.z * 14,
          2.0,
          ASCENT_DEPTH - 2.0,
        );
        if (this.mode === 'duel_1v1') {
          tx = Math.min(tx, 28.5);
        }
        this.orbitalStrikes.push({
          id: `orbital_${this.nextEntityId++}`,
          ownerId: p.id,
          team: p.team,
          x: tx,
          z: tz,
          radius: 5.2,
          createdAt: this.nowMs,
          activeAt: this.nowMs + 1_500,
          expiresAt: this.nowMs + 4_500,
        });
        this.emitEvent('brim_orbital', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'brimstone',
          abilitySlot: 'X',
          x: tx,
          y: 0,
          z: tz,
          radius: 5.2,
          label: 'Không Kích Quỹ Đạo!',
        });
        return { ok: true };
      }
    }

    // ----- CHAMBER -----
    if (p.agent === 'chamber') {
      if (slot === 'C') {
        // Trademark: 20 HP spider-bot placed 2.2m ahead -> detects enemy within 8m with LOS -> 4s slow field!
        consumeCharge();
        const fwdX = -Math.sin(p.yaw);
        const fwdZ = -Math.cos(p.yaw);
        const wallCheck = raycastBoxes3D(ox, p.y + 0.8, oz, fwdX, 0, fwdZ, 2.2, boxes);
        const placeDist = wallCheck ? Math.max(0.5, wallCheck.dist - 0.3) : 2.2;
        const tx = clamp(p.x + fwdX * placeDist, 1.5, ASCENT_WIDTH - 1.5);
        const tz = clamp(p.z + fwdZ * placeDist, 1.5, ASCENT_DEPTH - 1.5);
        const ty = getFloorHeightAt(tx, tz, p.y + 0.5, boxes, ASCENT_MAP_RAMPS);

        // Only 1 active Trademark per Chamber
        this.chamberTraps = this.chamberTraps.filter((t) => t.ownerId !== p.id);
        this.chamberTraps.push({
          id: `trap_${this.nextEntityId++}`,
          ownerId: p.id,
          team: p.team,
          x: tx,
          y: ty,
          z: tz,
          hp: 20,
          maxHp: 20,
          triggeredAt: 0,
          expiresAt: this.nowMs + 100_000,
        });
        this.emitEvent('ability', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'chamber',
          abilitySlot: 'C',
          x: tx,
          y: ty + 0.25,
          z: tz,
          label: 'Bẫy Cảm Biến',
        });
        return { ok: true };
      }

      if (slot === 'Q') {
        // Headhunter: toggle heavy golden pistol (bullets stored in abilityCharges.Q & synced with headhunterAmmo)
        if (p.headhunterActive) {
          p.headhunterActive = false;
          p.equipUntil = Math.max(p.equipUntil, this.nowMs + 250);
          return { ok: true };
        }
        let avail = Math.max(p.headhunterAmmo, p.abilityCharges.Q);
        if (avail <= 0 && this.mode === 'range') {
          avail = 8;
        }
        if (avail <= 0) {
          return { ok: false, reason: 'no_ability_charges' };
        }
        p.headhunterAmmo = avail;
        p.abilityCharges.Q = avail;
        p.headhunterActive = true;
        p.tourDeForceActive = false;
        p.reloadingUntil = 0;
        this.reloadingWeapon.delete(p.id);
        p.nextFireAt = Math.max(p.nextFireAt, this.nowMs + 150);
        this.emitEvent('ability', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'chamber',
          abilitySlot: 'Q',
          x: ox,
          y: oy,
          z: oz,
          label: 'Súng Lục Vàng',
        });
        return { ok: true };
      }

      if (slot === 'E') {
        // Rendezvous: place 50 HP anchor at feet OR activate 0.22s snap-TP from within 18m!
        if (!p.chamberAnchor) {
          if (this.mode !== 'range' && this.nowMs < p.abilityCooldownUntil.E) {
            return { ok: false, reason: 'ability_on_cooldown' };
          }
          p.chamberAnchor = {
            x: p.x,
            y: p.y,
            z: p.z,
            hp: 50,
            maxHp: 50,
            tpStartedAt: 0,
            tpFinishAt: 0,
          };
          this.emitEvent('ability', {
            actorId: p.id,
            actorName: p.name,
            team: p.team,
            agent: 'chamber',
            abilitySlot: 'E',
            x: p.x,
            y: p.y + 0.2,
            z: p.z,
            label: 'Đặt Điểm Hẹn',
          });
          return { ok: true };
        }

        // Optional altFire: recall anchor cleanly (30s CD)
        if (opts.altFire) {
          p.chamberAnchor = null;
          if (this.mode !== 'range') {
            p.abilityCharges.E = 0;
            p.abilityCooldownUntil.E = this.nowMs + 30_000;
          }
          return { ok: true };
        }

        const anchor = p.chamberAnchor;
        const distToAnchor = Math.hypot(p.x - anchor.x, p.z - anchor.z);
        if (distToAnchor > 18.0) {
          return { ok: false, reason: 'anchor_out_of_range' };
        }
        if (this.mode !== 'range' && this.nowMs < p.abilityCooldownUntil.E) {
          return { ok: false, reason: 'ability_on_cooldown' };
        }

        anchor.tpStartedAt = this.nowMs;
        anchor.tpFinishAt = this.nowMs + 220;
        p.equipUntil = Math.max(p.equipUntil, this.nowMs + 520);
        p.reloadingUntil = 0;
        this.reloadingWeapon.delete(p.id);
        this.emitEvent('chamber_tp', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'chamber',
          abilitySlot: 'E',
          x: p.x,
          y: p.y,
          z: p.z,
          x2: anchor.x,
          y2: anchor.y,
          z2: anchor.z,
          label: 'Điểm Hẹn!',
        });
        return { ok: true };
      }

      if (slot === 'X') {
        // Tour De Force: 5 golden sniper shots (255 HS / 150 Body / 150 Leg + 4s slow field on kill!)
        if (p.tourDeForceAmmo > 0) {
          p.tourDeForceActive = !p.tourDeForceActive;
          if (p.tourDeForceActive) {
            p.headhunterActive = false;
            p.nextFireAt = Math.max(p.nextFireAt, this.nowMs + 150);
          }
          return { ok: true };
        }
        if (this.mode !== 'range' && p.ultPoints < p.ultMax) {
          return { ok: false, reason: 'ult_not_ready' };
        }
        consumeCharge();
        p.tourDeForceAmmo = 5;
        p.tourDeForceActive = true;
        p.headhunterActive = false;
        p.reloadingUntil = 0;
        this.reloadingWeapon.delete(p.id);
        p.nextFireAt = Math.max(p.nextFireAt, this.nowMs + 150);
        this.emitEvent('chamber_ult', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: 'chamber',
          abilitySlot: 'X',
          x: p.x,
          y: p.y + 1.3,
          z: p.z,
          label: 'Tuyệt Tác (Tour De Force)!',
        });
        return { ok: true };
      }
    }

    return { ok: false, reason: 'unsupported_ability' };
  }

  // ==================== SPIKE PLANT / DEFUSE ====================

  handleSpikeAction(id: string, holding: boolean): ValActionResult {
    const p = this.participants.get(id);
    if (!p || !p.alive) {
      this.spikeHolding.delete(id);
      return { ok: false, reason: 'invalid_player' };
    }
    this.spikeHolding.set(id, holding);

    if (!holding) {
      if (this.spike.status === 'planting' && this.spike.planterId === id) {
        this.spike.status = 'carried';
        this.spike.planterId = null;
        this.spike.plantProgress = 0;
        this.spike.site = null;
      }
      if (this.spike.status === 'defusing' && this.spike.defuserId === id) {
        this.spike.status = 'planted';
        this.spike.defuserId = null;
        this.spike.defuseProgress = this.spike.defuseCheckpoint ? 0.5 : 0;
      }
    }
    return { ok: true };
  }

  // ==================== MAIN SIMULATION STEP ====================

  step(dtSec: number): void {
    const safeDt = Number.isFinite(dtSec) ? clamp(dtSec, 0, 0.25) : 0;
    if (safeDt <= 0) return;

    this.nowMs += safeDt * 1000;

    // Prune stale transient events (> 2.5s old)
    const eventCutoff = this.nowMs - 2_500;
    if (this.events.length > 0 && (this.events[0]?.at ?? 0) < eventCutoff) {
      this.events = this.events.filter((e) => e.at >= eventCutoff);
    }

    // Handle lobby/agent_select/halftime/round_end/match_end phase timers
    if (this.phase === 'lobby' || this.phase === 'match_end') {
      this.inputAppliedThisStep.clear();
      return;
    }

    if (this.phase === 'agent_select') {
      if (this.nowMs >= this.phaseEndsAt) {
        this.finalizeAgentSelectAndStartMatch();
      }
      this.inputAppliedThisStep.clear();
      return;
    }

    if (this.phase === 'halftime') {
      if (this.nowMs >= this.phaseEndsAt) {
        this.startRound(this.roundNumber + 1, true);
      }
      this.inputAppliedThisStep.clear();
      return;
    }

    if (this.phase === 'round_end') {
      this.stepWorldEntities(safeDt);
      if (this.nowMs >= this.phaseEndsAt) {
        this.advanceAfterRoundEnd();
      }
      this.inputAppliedThisStep.clear();
      return;
    }

    if (this.phase === 'buy') {
      // Run residual physics for players who didn't send input this tick
      this.stepResidualPlayerPhysics(safeDt);
      if (this.nowMs >= this.phaseEndsAt) {
        this.enterCombatPhase();
      }
      this.inputAppliedThisStep.clear();
      return;
    }

    // Combat / Planted phase
    this.stepBots(safeDt);
    this.stepResidualPlayerPhysics(safeDt);
    this.stepPlayerTimers(safeDt);
    this.stepWorldEntities(safeDt);
    this.stepSpike(safeDt);
    this.stepRangeRespawns();
    this.checkRoundWinConditions();

    this.inputAppliedThisStep.clear();
  }

  private stepResidualPlayerPhysics(dtSec: number): void {
    const boxes = this.getActiveBoxes();
    for (const p of this.participants.values()) {
      if (!p.alive || this.inputAppliedThisStep.has(p.id)) continue;

      const dashing = this.nowMs < p.dashUntil;
      if (dashing) {
        p.vx = p.dashVx;
        p.vz = p.dashVz;
      } else if (p.grounded) {
        // Gentle horizontal damping when no input was applied
        p.vx *= Math.max(0, 1 - 12 * dtSec);
        p.vz *= Math.max(0, 1 - 12 * dtSec);
        if (Math.abs(p.vx) < 0.05) p.vx = 0;
        if (Math.abs(p.vz) < 0.05) p.vz = 0;
      }

      const moved = resolvePlayerMovement3D({
        x: p.x,
        y: p.y,
        z: p.z,
        vx: p.vx,
        vy: p.vy,
        vz: p.vz,
        grounded: p.grounded,
        crouch: p.crouch,
        dtSec,
        boxes,
        ramps: ASCENT_MAP_RAMPS,
      });
      p.x = moved.x;
      p.y = moved.y;
      p.z = moved.z;
      p.vx = moved.vx;
      p.vy = moved.vy;
      p.vz = moved.vz;
      p.grounded = moved.grounded;

      if (this.spike.status === 'carried' && this.spike.carrierId === p.id) {
        this.spike.x = p.x;
        this.spike.y = p.y;
        this.spike.z = p.z;
      }
    }
  }

  private stepPlayerTimers(dtSec: number): void {
    for (const p of this.participants.values()) {
      if (!p.alive) continue;

      // Finish reload
      if (p.reloadingUntil > 0 && this.nowMs >= p.reloadingUntil) {
        const wId = this.reloadingWeapon.get(p.id) ?? this.getActiveWeaponId(p);
        const spec = VAL_WEAPONS[wId];
        const ammo = p.ammo[wId];
        if (spec.magSize > 0) {
          if (this.mode === 'range') {
            ammo.mag = spec.magSize;
            ammo.reserve = spec.reserveMax;
          } else {
            const needed = Math.min(spec.magSize - ammo.mag, ammo.reserve);
            ammo.mag += needed;
            ammo.reserve -= needed;
          }
        }
        p.reloadingUntil = 0;
        this.reloadingWeapon.delete(p.id);
      }

      // Signature ability cooldown recharge (Omen Dark Cover 30s, Sova Recon 40s, Sage Heal 45s)
      if (p.agent) {
        const abE = VAL_AGENTS[p.agent].abilities.E;
        if (abE.cooldownSec > 0 && p.abilityCooldownUntil.E > 0 && this.nowMs >= p.abilityCooldownUntil.E) {
          if (p.abilityCharges.E < abE.maxCharges) {
            p.abilityCharges.E += 1;
          }
          if (p.abilityCharges.E < abE.maxCharges) {
            p.abilityCooldownUntil.E = this.nowMs + abE.cooldownSec * 1000;
          } else {
            p.abilityCooldownUntil.E = 0;
          }
        }
      }

      // Clear expired flash strength
      if (p.flashUntil > 0 && this.nowMs >= p.flashUntil) {
        p.flashUntil = 0;
        p.flashStrength = 0;
      }

      // Clear expired bullet tagging, reform lock, dismiss, empress, stim buff
      if (p.taggedUntil > 0 && this.nowMs >= p.taggedUntil) {
        p.taggedUntil = 0;
      }
      if (p.phoenixReformUntil > 0 && this.nowMs >= p.phoenixReformUntil) {
        p.phoenixReformUntil = 0;
      }
      if (p.dismissUntil > 0 && this.nowMs >= p.dismissUntil) {
        p.dismissUntil = 0;
      }
      if (p.empressUntil > 0 && this.nowMs >= p.empressUntil) {
        p.empressUntil = 0;
      }
      if (p.stimBuffUntil > 0 && this.nowMs >= p.stimBuffUntil) {
        p.stimBuffUntil = 0;
      }

      // Clear expired Hunter's Fury
      if (p.huntersFuryShots > 0 && this.nowMs > p.huntersFuryUntil) {
        p.huntersFuryShots = 0;
        p.huntersFuryUntil = 0;
      }

      // Omen Shrouded Step (1.0s channel completion -> teleport!)
      if (p.shroudedStep && this.nowMs >= p.shroudedStep.finishAt) {
        const step = p.shroudedStep;
        p.x = step.targetX;
        p.y = step.targetY;
        p.z = step.targetZ;
        p.vx = 0;
        p.vy = 0;
        p.vz = 0;
        p.grounded = true;
        p.shroudedStep = null;
        this.emitEvent('omen_tp_arrive', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: p.agent ?? 'omen',
          abilitySlot: 'C',
          x: step.originX,
          y: step.originY,
          z: step.originZ,
          x2: step.targetX,
          y2: step.targetY,
          z2: step.targetZ,
          label: 'Bước Chân Bóng Tối',
        });
      }

      // Chamber Rendezvous (0.22s snap-TP completion -> teleport & 30s cooldown!)
      if (p.chamberAnchor && p.chamberAnchor.tpFinishAt > 0 && this.nowMs >= p.chamberAnchor.tpFinishAt) {
        const anchor = p.chamberAnchor;
        const prevX = p.x;
        const prevY = p.y;
        const prevZ = p.z;
        p.x = anchor.x;
        p.y = anchor.y;
        p.z = anchor.z;
        p.vx = 0;
        p.vy = 0;
        p.vz = 0;
        p.grounded = true;
        p.chamberAnchor = null;
        if (this.mode !== 'range') {
          p.abilityCharges.E = 0;
          p.abilityCooldownUntil.E = this.nowMs + 30_000;
        }
        this.emitEvent('tp', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: p.agent ?? 'chamber',
          abilitySlot: 'E',
          x: prevX,
          y: prevY,
          z: prevZ,
          x2: anchor.x,
          y2: anchor.y,
          z2: anchor.z,
          label: 'Kim Dịch Chuyển!',
        });
      }

      // Phoenix Run It Back expiry -> teleport back safely with 100 HP & 0.9s reform lock
      if (p.runItBackAnchor && this.nowMs >= p.runItBackAnchor.expiresAt) {
        const anchor = p.runItBackAnchor;
        p.x = anchor.x;
        p.y = anchor.y;
        p.z = anchor.z;
        p.vx = 0;
        p.vy = 0;
        p.vz = 0;
        p.hp = 100;
        p.taggedUntil = 0;
        p.runItBackAnchor = null;
        p.phoenixReformUntil = this.nowMs + 900;
        p.equipUntil = Math.max(p.equipUntil, this.nowMs + 900);
        this.emitEvent('tp', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: p.agent ?? 'phoenix',
          abilitySlot: 'X',
          x: anchor.x,
          y: anchor.y,
          z: anchor.z,
          label: 'Hỏa hoàn thành Quay Ngược Thời Gian',
        });
      }

      // Omen From The Shadows completion
      if (p.omenUltTarget && this.nowMs >= p.omenUltTarget.finishAt) {
        const dst = p.omenUltTarget;
        p.x = dst.x;
        p.y = dst.y;
        p.z = dst.z;
        p.vx = 0;
        p.vy = 0;
        p.vz = 0;
        p.grounded = true;
        p.omenUltTarget = null;
        this.emitEvent('tp', {
          actorId: p.id,
          actorName: p.name,
          team: p.team,
          agent: p.agent ?? 'omen',
          abilitySlot: 'X',
          x: dst.x,
          y: dst.y,
          z: dst.z,
          label: 'Màn xuất hiện Từ Bóng Đêm!',
        });
      }

      // Sage Healing Orb ticks (integrates exact active window so 4s heals exact +50/+100 HP)
      if (p.healUntil > 0) {
        const prevNow = this.nowMs - dtSec * 1000;
        const activeMs = Math.max(0, Math.min(this.nowMs, p.healUntil) - prevNow);
        if (activeMs > 0) {
          const rate = this.healRates.get(p.id) ?? 12.5;
          const acc = (this.healCarry.get(p.id) ?? 0) + rate * (activeMs / 1000);
          const whole = Math.floor(acc + 1e-6);
          if (whole >= 1) {
            p.hp = Math.min(p.maxHp, p.hp + whole);
            this.healCarry.set(p.id, Math.max(0, acc - whole));
          } else {
            this.healCarry.set(p.id, acc);
          }
        }
        if (this.nowMs >= p.healUntil) {
          p.healUntil = 0;
          this.healRates.delete(p.id);
          this.healCarry.delete(p.id);
        }
      }

      // Reyna Devour ticks (40 HP/s over 2.5s -> 100 HP + overheal into shield up to 50 = 150 total!)
      if (p.devourUntil > 0) {
        const prevNow = this.nowMs - dtSec * 1000;
        const activeMs = Math.max(0, Math.min(this.nowMs, p.devourUntil) - prevNow);
        if (activeMs > 0) {
          const acc = (this.devourHealCarry.get(p.id) ?? 0) + 40 * (activeMs / 1000);
          const whole = Math.floor(acc + 1e-6);
          if (whole >= 1) {
            let rem = whole;
            if (p.hp < p.maxHp) {
              const toHp = Math.min(rem, p.maxHp - p.hp);
              p.hp += toHp;
              rem -= toHp;
            }
            if (rem > 0 && p.shield < 50) {
              p.shield = Math.min(50, p.shield + rem);
              p.maxShield = Math.max(p.maxShield, p.shield);
            }
            this.devourHealCarry.set(p.id, Math.max(0, acc - whole));
          } else {
            this.devourHealCarry.set(p.id, acc);
          }
        }
        if (this.nowMs >= p.devourUntil) {
          p.devourUntil = 0;
          p.devourOrbPos = null;
          this.devourHealCarry.delete(p.id);
        }
      }
    }
  }

  private stepWorldEntities(dtSec: number): void {
    // 1. Expire smokes, fires, slows, ice walls, recon bolts & new tactical entities
    this.smokes = this.smokes.filter((s) => s.expiresAt > this.nowMs);
    this.fires = this.fires.filter((f) => f.expiresAt > this.nowMs);
    this.slows = this.slows.filter((s) => s.expiresAt > this.nowMs);
    const prevIceWalls = this.iceWalls;
    this.iceWalls = this.iceWalls.filter((w) => w.expiresAt > this.nowMs && w.hp > 0);
    if (this.iceWalls.length !== prevIceWalls.length) {
      const aliveWallIds = new Set(this.iceWalls.map((w) => w.id));
      for (const id of this.fortifiedIceWalls) {
        if (!aliveWallIds.has(id)) this.fortifiedIceWalls.delete(id);
      }
    }
    this.reconBolts = this.reconBolts.filter((b) => b.expiresAt > this.nowMs && b.hp > 0 && b.pulsesLeft > 0);
    this.leerEyes = this.leerEyes.filter((e) => e.expiresAt > this.nowMs && e.hp > 0);
    this.soulOrbs = this.soulOrbs.filter((o) => o.expiresAt > this.nowMs);
    this.stimBeacons = this.stimBeacons.filter((b) => b.expiresAt > this.nowMs);
    this.orbitalStrikes = this.orbitalStrikes.filter((o) => o.expiresAt > this.nowMs);
    this.chamberTraps = this.chamberTraps.filter((t) => t.expiresAt > this.nowMs && t.hp > 0);

    // Fortify Sage Ice Wall segments from 400 HP -> 800 HP after 3.3s!
    for (const seg of this.iceWalls) {
      if (this.nowMs >= seg.fortifiedAt && !this.fortifiedIceWalls.has(seg.id)) {
        this.fortifiedIceWalls.add(seg.id);
        seg.hp = Math.min(seg.maxHp, seg.hp + 400);
      }
    }

    const boxes = this.getActiveBoxes();
    const activeSmokes = this.getActiveSmokes();

    // 2. Step projectiles
    const survivingProjectiles: ValProjectile[] = [];
    for (const proj of this.projectiles) {
      const keep = this.stepSingleProjectile(proj, dtSec, boxes);
      if (keep) {
        survivingProjectiles.push(proj);
      } else {
        this.paranoiaHits.delete(proj.id);
      }
    }
    this.projectiles = survivingProjectiles;

    // 3. Fire zones (Phoenix Blaze & Hot Hands: DPS enemies, heal Phoenix!)
    for (const p of this.participants.values()) {
      if (!p.alive) continue;
      let highestEnemyDps = 0;
      let fireAttacker: ValParticipantState | null = null;
      let healingByOwnFire = false;

      for (const f of this.fires) {
        const dx = p.x - f.x;
        const dz = p.z - f.z;
        if (dx * dx + dz * dz > f.radius * f.radius) continue;
        if (p.y > f.y + Math.max(1.2, f.height) || p.y + 1.8 < f.y - 0.3) continue;

        if (f.ownerId === p.id && f.healOwner) {
          healingByOwnFire = true;
        } else if (f.team !== p.team) {
          if (f.dps > highestEnemyDps) {
            highestEnemyDps = f.dps;
            fireAttacker = this.participants.get(f.ownerId) ?? null;
          }
        }
      }

      if (healingByOwnFire && p.hp < p.maxHp) {
        const acc = (this.healCarry.get(`${p.id}_fire`) ?? 0) + 12 * dtSec;
        const whole = Math.floor(acc);
        if (whole >= 1) {
          p.hp = Math.min(p.maxHp, p.hp + whole);
          this.healCarry.set(`${p.id}_fire`, acc - whole);
        } else {
          this.healCarry.set(`${p.id}_fire`, acc);
        }
      }

      if (highestEnemyDps > 0) {
        const acc = (this.dotDamageCarry.get(p.id) ?? 0) + highestEnemyDps * dtSec;
        const whole = Math.floor(acc);
        if (whole >= 1) {
          this.dotDamageCarry.set(p.id, acc - whole);
          this.applyDamage(fireAttacker, p, whole, {
            abilitySlot: fireAttacker?.agent === 'brimstone' ? 'Q' : 'E',
            headshot: false,
          });
        } else {
          this.dotDamageCarry.set(p.id, acc);
        }
      }
    }

    // 4. Slow zones (Sage Slow Orb)
    for (const p of this.participants.values()) {
      if (!p.alive) continue;
      for (const s of this.slows) {
        const dx = p.x - s.x;
        const dz = p.z - s.z;
        if (dx * dx + dz * dz <= s.radius * s.radius && Math.abs(p.y - s.y) <= 1.2) {
          p.slowUntil = Math.max(p.slowUntil, this.nowMs + 250);
          break;
        }
      }
    }

    // 5. Sova Recon Bolts sonar pulses (3 pulses, 1.6s apart, LOS-checked)
    for (const bolt of this.reconBolts) {
      if (bolt.pulsesLeft > 0 && this.nowMs >= bolt.nextPulseAt) {
        bolt.pulsesLeft -= 1;
        bolt.lastPulseAt = this.nowMs;
        bolt.nextPulseAt = this.nowMs + 1_600;

        this.emitEvent('recon_pulse', {
          actorId: bolt.ownerId,
          team: bolt.team,
          agent: this.participants.get(bolt.ownerId)?.agent ?? 'sova',
          abilitySlot: 'E',
          x: bolt.x,
          y: bolt.y,
          z: bolt.z,
          radius: 30,
        });

        for (const enemy of this.participants.values()) {
          if (!enemy.alive || enemy.team === bolt.team) continue;
          const dist = Math.hypot(enemy.x - bolt.x, enemy.y + 1.1 - bolt.y, enemy.z - bolt.z);
          if (dist > 32) continue;
          if (
            hasLineOfSight3D(bolt.x, bolt.y, bolt.z, enemy.x, enemy.y + 1.1, enemy.z, boxes, activeSmokes)
          ) {
            enemy.revealUntil = Math.max(enemy.revealUntil, this.nowMs + 2_200);
          }
        }
      }
    }

    // 6. Reyna Leer Eyes (blinds enemies looking toward the eye within 32m with LOS!)
    for (const eye of this.leerEyes) {
      for (const enemy of this.participants.values()) {
        if (!enemy.alive || enemy.team === eye.team) continue;
        const eyeY = enemy.y + this.getEyeHeight(enemy);
        const dx = eye.x - enemy.x;
        const dy = eye.y - eyeY;
        const dz = eye.z - enemy.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist > 32) continue;
        const facing = valAimToDirection(enemy.yaw, enemy.pitch);
        const dot = dist > 1e-4 ? (facing.x * dx + facing.y * dy + facing.z * dz) / dist : 1;
        if (
          dot > 0.32 &&
          hasLineOfSight3D(enemy.x, eyeY, enemy.z, eye.x, eye.y, eye.z, boxes, activeSmokes)
        ) {
          enemy.nearsightUntil = Math.max(enemy.nearsightUntil, this.nowMs + 450);
        }
      }
    }

    // 7. Brimstone Stim Beacons (+15% fire rate & move speed for allies inside radius)
    for (const p of this.participants.values()) {
      if (!p.alive) continue;
      for (const beacon of this.stimBeacons) {
        if (beacon.team !== p.team) continue;
        const dx = p.x - beacon.x;
        const dz = p.z - beacon.z;
        if (dx * dx + dz * dz <= beacon.radius * beacon.radius && Math.abs(p.y - beacon.y) <= 2.2) {
          p.stimBuffUntil = Math.max(p.stimBuffUntil, this.nowMs + 300);
          break;
        }
      }
    }

    // 8. Brimstone Orbital Strikes (1.5s telegraph -> 3.0s 180 DPS sky laser!)
    const prevTickNow = this.nowMs - dtSec * 1000;
    for (const strike of this.orbitalStrikes) {
      if (this.nowMs < strike.activeAt) continue;
      const activeMs = Math.max(
        0,
        Math.min(this.nowMs, strike.expiresAt) - Math.max(prevTickNow, strike.activeAt),
      );
      if (activeMs <= 0) continue;
      const attacker = this.participants.get(strike.ownerId) ?? null;

      for (const target of this.participants.values()) {
        if (!target.alive) continue;
        const dx = target.x - strike.x;
        const dz = target.z - strike.z;
        if (dx * dx + dz * dz > strike.radius * strike.radius) continue;
        const acc = (this.orbitalDamageCarry.get(target.id) ?? 0) + 180 * (activeMs / 1000);
        const whole = Math.floor(acc + 1e-6);
        if (whole >= 1) {
          this.orbitalDamageCarry.set(target.id, Math.max(0, acc - whole));
          this.applyDamage(attacker, target, whole, { abilitySlot: 'X', isUlt: true, headshot: false });
        } else {
          this.orbitalDamageCarry.set(target.id, acc);
        }
      }
    }

    // 9. Chamber Trademark spider-bot traps (detects enemy within 8.0m with LOS -> triggers 4s slow field!)
    for (const trap of this.chamberTraps) {
      if (trap.triggeredAt > 0 || trap.hp <= 0) continue;
      for (const enemy of this.participants.values()) {
        if (!enemy.alive || enemy.team === trap.team) continue;
        if (this.nowMs < enemy.dismissUntil && this.nowMs < enemy.empressUntil) continue;
        const d = Math.hypot(enemy.x - trap.x, enemy.y + 0.8 - (trap.y + 0.35), enemy.z - trap.z);
        if (d > 8.0) continue;
        if (
          hasLineOfSight3D(
            trap.x,
            trap.y + 0.35,
            trap.z,
            enemy.x,
            enemy.y + 1.0,
            enemy.z,
            boxes,
            activeSmokes,
          )
        ) {
          trap.triggeredAt = this.nowMs;
          trap.expiresAt = Math.min(trap.expiresAt, this.nowMs + 500);
          this.slows.push({
            id: `slow_${this.nextEntityId++}`,
            ownerId: trap.ownerId,
            team: trap.team,
            x: enemy.x,
            y: enemy.y,
            z: enemy.z,
            radius: 5.0,
            createdAt: this.nowMs,
            expiresAt: this.nowMs + 4_000,
          });
          this.emitEvent('chamber_trap', {
            actorId: trap.ownerId,
            victimId: enemy.id,
            victimName: enemy.name,
            team: trap.team,
            agent: 'chamber',
            abilitySlot: 'C',
            x: trap.x,
            y: trap.y + 0.3,
            z: trap.z,
            x2: enemy.x,
            y2: enemy.y,
            z2: enemy.z,
            radius: 5.0,
            label: 'Bẫy Cảm Biến Kim Kích Hoạt!',
          });
          break;
        }
      }
    }
  }

  private stepSingleProjectile(proj: ValProjectile, dtSec: number, boxes: readonly ValMapBox[]): boolean {
    const expired = this.nowMs >= proj.fuseAt;

    // Omen Paranoia: wall-piercing wave
    if (proj.kind === 'omen_paranoia') {
      proj.x += proj.vx * dtSec;
      proj.y += proj.vy * dtSec;
      proj.z += proj.vz * dtSec;
      const hitSet = this.paranoiaHits.get(proj.id) ?? new Set<string>([proj.ownerId]);
      this.paranoiaHits.set(proj.id, hitSet);

      for (const target of this.participants.values()) {
        if (!target.alive || hitSet.has(target.id)) continue;
        const d = Math.hypot(target.x - proj.x, target.y + 1.1 - proj.y, target.z - proj.z);
        if (d <= 2.35) {
          hitSet.add(target.id);
          target.nearsightUntil = Math.max(target.nearsightUntil, this.nowMs + 2_000);
        }
      }
      return !expired;
    }

    // Sova Owl Recon Pulse wave
    if (proj.kind === 'sova_drone') {
      const stepDist = Math.hypot(proj.vx * dtSec, proj.vy * dtSec, proj.vz * dtSec);
      const wallHit =
        stepDist > 1e-4
          ? raycastBoxes3D(proj.x, proj.y, proj.z, proj.vx, proj.vy, proj.vz, stepDist, boxes)
          : null;
      if (wallHit) {
        return false;
      }
      proj.x += proj.vx * dtSec;
      proj.y += proj.vy * dtSec;
      proj.z += proj.vz * dtSec;
      for (const enemy of this.participants.values()) {
        if (!enemy.alive || enemy.team === proj.team) continue;
        const d = Math.hypot(enemy.x - proj.x, enemy.y + 1.1 - proj.y, enemy.z - proj.z);
        if (d <= 6.5 && hasLineOfSight3D(proj.x, proj.y, proj.z, enemy.x, enemy.y + 1.1, enemy.z, boxes)) {
          enemy.revealUntil = Math.max(enemy.revealUntil, this.nowMs + 3_000);
        }
      }
      return !expired;
    }

    // Phoenix Curveball curving flash
    if (proj.kind === 'phoenix_flash') {
      const curveAngle = -(proj.curveDir ?? -1) * 2.5 * dtSec;
      const cosA = Math.cos(curveAngle);
      const sinA = Math.sin(curveAngle);
      const nvx = proj.vx * cosA + proj.vz * sinA;
      const nvz = -proj.vx * sinA + proj.vz * cosA;
      proj.vx = nvx;
      proj.vz = nvz;

      const stepDist = Math.hypot(proj.vx * dtSec, proj.vy * dtSec, proj.vz * dtSec);
      const hit =
        stepDist > 1e-4
          ? raycastBoxes3D(proj.x, proj.y, proj.z, proj.vx, proj.vy, proj.vz, stepDist, boxes)
          : null;
      if (hit) {
        proj.x = hit.hitX + hit.normal.x * 0.15;
        proj.y = hit.hitY + hit.normal.y * 0.15;
        proj.z = hit.hitZ + hit.normal.z * 0.15;
        this.detonateFlash(proj, boxes);
        return false;
      }

      proj.x += proj.vx * dtSec;
      proj.y = Math.max(0.2, proj.y + proj.vy * dtSec);
      proj.z += proj.vz * dtSec;

      if (expired) {
        this.detonateFlash(proj, boxes);
        return false;
      }
      return true;
    }

    // Gravity-driven projectiles (jett_smoke, phoenix_molly, sage_slow, sova_recon, sova_shock)
    const gravity =
      proj.kind === 'jett_smoke'
        ? -4.0
        : proj.kind === 'sova_recon' || proj.kind === 'sova_shock'
          ? -9.5
          : -16.0;

    proj.vy += gravity * dtSec;

    const dx = proj.vx * dtSec;
    const dy = proj.vy * dtSec;
    const dz = proj.vz * dtSec;
    const stepDist = Math.hypot(dx, dy, dz);

    const boxHit =
      stepDist > 1e-4 ? raycastBoxes3D(proj.x, proj.y, proj.z, dx, dy, dz, stepDist, boxes) : null;
    let floorHitT: number | null = null;
    if (proj.y > 0.05 && proj.y + dy <= 0.05 && dy < -1e-4) {
      floorHitT = (0.05 - proj.y) / dy;
    }

    const hitFloorFirst =
      floorHitT !== null &&
      floorHitT >= 0 &&
      floorHitT <= 1 &&
      (!boxHit || floorHitT * stepDist < boxHit.dist);

    if (hitFloorFirst && floorHitT !== null) {
      const hx = clamp(proj.x + dx * floorHitT, 1.2, ASCENT_WIDTH - 1.2);
      const hy = 0.06;
      const hz = clamp(proj.z + dz * floorHitT, 1.2, ASCENT_DEPTH - 1.2);

      if ((proj.kind === 'sova_recon' || proj.kind === 'sova_shock') && proj.bouncesLeft > 0) {
        proj.x = hx;
        proj.y = hy + 0.08;
        proj.z = hz;
        proj.vy = Math.abs(proj.vy) * 0.88;
        proj.bouncesLeft -= 1;
        return !expired;
      }

      this.resolveProjectileImpact(proj, hx, hy, hz, { x: 0, y: 1, z: 0 });
      return false;
    }

    if (boxHit) {
      const hx = boxHit.hitX + boxHit.normal.x * 0.08;
      const hy = boxHit.hitY + boxHit.normal.y * 0.08;
      const hz = boxHit.hitZ + boxHit.normal.z * 0.08;

      if (proj.bouncesLeft > 0) {
        const isFloorLike = boxHit.normal.y > 0.7;
        if (
          isFloorLike &&
          (proj.kind === 'phoenix_molly' || proj.kind === 'brim_molly' || proj.kind === 'sage_slow')
        ) {
          this.resolveProjectileImpact(proj, hx, hy, hz, boxHit.normal);
          return false;
        }
        const dot = proj.vx * boxHit.normal.x + proj.vy * boxHit.normal.y + proj.vz * boxHit.normal.z;
        const rest = proj.kind === 'sova_recon' || proj.kind === 'sova_shock' ? 0.92 : 0.4;
        proj.vx = (proj.vx - 2 * dot * boxHit.normal.x) * rest;
        proj.vy = (proj.vy - 2 * dot * boxHit.normal.y) * rest;
        proj.vz = (proj.vz - 2 * dot * boxHit.normal.z) * rest;
        proj.x = hx;
        proj.y = hy;
        proj.z = hz;
        proj.bouncesLeft -= 1;
        return !expired;
      }

      this.resolveProjectileImpact(proj, hx, hy, hz, boxHit.normal);
      return false;
    }

    proj.x = clamp(proj.x + dx, 1.1, ASCENT_WIDTH - 1.1);
    proj.y = Math.max(0.05, proj.y + dy);
    proj.z = clamp(proj.z + dz, 1.1, ASCENT_DEPTH - 1.1);

    if (expired) {
      const fy = getFloorHeightAt(proj.x, proj.z, proj.y, boxes, ASCENT_MAP_RAMPS);
      this.resolveProjectileImpact(proj, proj.x, proj.kind === 'jett_smoke' ? proj.y : fy, proj.z, {
        x: 0,
        y: 1,
        z: 0,
      });
      return false;
    }

    return true;
  }

  private detonateFlash(proj: ValProjectile, boxes: readonly ValMapBox[]): void {
    this.emitEvent('flash_pop', {
      actorId: proj.ownerId,
      team: proj.team,
      agent: this.participants.get(proj.ownerId)?.agent ?? 'phoenix',
      abilitySlot: 'Q',
      x: proj.x,
      y: proj.y,
      z: proj.z,
      radius: 20,
    });

    for (const target of this.participants.values()) {
      if (!target.alive) continue;
      const eyeY = target.y + this.getEyeHeight(target);
      const dx = proj.x - target.x;
      const dy = proj.y - eyeY;
      const dz = proj.z - target.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 38) continue;

      if (!hasLineOfSight3D(target.x, eyeY, target.z, proj.x, proj.y, proj.z, boxes)) {
        continue;
      }

      const facing = valAimToDirection(target.yaw, target.pitch);
      const dot = dist > 1e-4 ? (facing.x * dx + facing.y * dy + facing.z * dz) / dist : 1;

      // Looking toward flash -> full 1.5s blind; turned away -> brief 0.3s half-flash
      const durationMs = dot > 0.35 ? 1_500 : 300;
      const strength = dot > 0.35 ? 1.0 : 0.32;
      target.flashUntil = Math.max(target.flashUntil, this.nowMs + durationMs);
      target.flashStrength = Math.max(target.flashStrength, strength);
    }
  }

  private resolveProjectileImpact(
    proj: ValProjectile,
    hx: number,
    hy: number,
    hz: number,
    normal: { x: number; y: number; z: number },
  ): void {
    if (proj.kind === 'jett_smoke') {
      const yBase = Math.max(0, hy - 1.2);
      const owner = this.participants.get(proj.ownerId);
      this.smokes.push({
        id: `smoke_${this.nextEntityId++}`,
        ownerId: proj.ownerId,
        team: proj.team,
        kind: 'jett',
        style: 'hollow',
        x: hx,
        y: yBase,
        z: hz,
        radius: 3.1,
        createdAt: proj.createdAt,
        bloomAt: this.nowMs,
        expiresAt: this.nowMs + 4_500,
        originX: owner ? owner.x : hx,
        originY: owner ? owner.y + 1.5 : hy,
        originZ: owner ? owner.z : hz,
      });
      this.emitEvent('smoke_pop', {
        actorId: proj.ownerId,
        team: proj.team,
        agent: owner?.agent ?? 'jett',
        abilitySlot: 'C',
        x: hx,
        y: yBase + 1.4,
        z: hz,
        radius: 3.1,
      });
      return;
    }

    if (proj.kind === 'phoenix_molly') {
      this.fires.push({
        id: `fire_${this.nextEntityId++}`,
        ownerId: proj.ownerId,
        team: proj.team,
        kind: 'molly',
        x: hx,
        y: Math.max(0, hy - 0.05),
        z: hz,
        radius: 3.4,
        height: 0.6,
        healOwner: true,
        dps: 60,
        createdAt: this.nowMs,
        expiresAt: this.nowMs + 4_000,
      });
      return;
    }

    if (proj.kind === 'brim_molly') {
      this.fires.push({
        id: `fire_${this.nextEntityId++}`,
        ownerId: proj.ownerId,
        team: proj.team,
        kind: 'molly',
        x: hx,
        y: Math.max(0, hy - 0.05),
        z: hz,
        radius: 3.6,
        height: 0.6,
        healOwner: false,
        dps: 60,
        createdAt: this.nowMs,
        expiresAt: this.nowMs + 7_000,
      });
      return;
    }

    if (proj.kind === 'sage_slow') {
      this.slows.push({
        id: `slow_${this.nextEntityId++}`,
        ownerId: proj.ownerId,
        team: proj.team,
        x: hx,
        y: Math.max(0, hy - 0.05),
        z: hz,
        radius: 4.2,
        createdAt: this.nowMs,
        expiresAt: this.nowMs + 7_000,
      });
      return;
    }

    if (proj.kind === 'sova_recon') {
      this.reconBolts.push({
        id: `recon_${this.nextEntityId++}`,
        ownerId: proj.ownerId,
        team: proj.team,
        x: hx + normal.x * 0.1,
        y: Math.max(0.15, hy + normal.y * 0.1),
        z: hz + normal.z * 0.1,
        hp: 20,
        maxHp: 20,
        pulsesLeft: 3,
        nextPulseAt: this.nowMs + 180,
        lastPulseAt: 0,
        expiresAt: this.nowMs + 6_200,
      });
      return;
    }

    if (proj.kind === 'sova_shock') {
      const attacker = this.participants.get(proj.ownerId) ?? null;
      const blastRadius = 4.5;
      this.emitEvent('shock_blast', {
        actorId: proj.ownerId,
        team: proj.team,
        agent: attacker?.agent ?? 'sova',
        abilitySlot: 'Q',
        x: hx,
        y: hy,
        z: hz,
        radius: blastRadius,
      });
      for (const target of this.participants.values()) {
        if (!target.alive || target.team === proj.team) continue;
        const d = Math.hypot(target.x - hx, target.y + 0.9 - hy, target.z - hz);
        if (d <= blastRadius) {
          const dmg = Math.round(75 * (1 - 0.8 * (d / blastRadius)));
          this.applyDamage(attacker, target, Math.max(15, dmg), { abilitySlot: 'Q', headshot: false });
        }
      }
    }
  }

  // ==================== SPIKE TICK & ROUND RESOLUTION ====================

  private stepSpike(dtSec: number): void {
    if (this.mode === 'range') return;

    // 1. Dropped spike auto-pickup by alive Attacker within 1.6m
    if (this.spike.status === 'dropped') {
      for (const p of this.participants.values()) {
        if (!p.alive || p.team !== 'attack') continue;
        const d = Math.hypot(p.x - this.spike.x, p.z - this.spike.z);
        if (d <= 1.6 && Math.abs(p.y - this.spike.y) <= 1.4) {
          this.spike.status = 'carried';
          this.spike.carrierId = p.id;
          break;
        }
      }
    }

    // 2. Planting progress (combat phase)
    if (this.phase === 'combat' && (this.spike.status === 'carried' || this.spike.status === 'planting')) {
      const carrierId = this.spike.status === 'planting' ? this.spike.planterId : this.spike.carrierId;
      const carrier = carrierId ? this.participants.get(carrierId) : null;
      const holding = carrier ? Boolean(this.spikeHolding.get(carrier.id)) : false;
      const site = carrier ? getSiteAtPosition(carrier.x, carrier.z, this.mode) : null;

      if (carrier && carrier.alive && carrier.grounded && holding && site) {
        this.spike.status = 'planting';
        this.spike.planterId = carrier.id;
        this.spike.site = site.id;
        this.spike.x = carrier.x;
        this.spike.y = carrier.y;
        this.spike.z = carrier.z;
        this.spike.plantProgress += (dtSec * 1000) / VAL_TIMERS.spikePlantMs;

        if (this.spike.plantProgress >= 1) {
          this.spike.plantProgress = 1;
          this.spike.status = 'planted';
          this.spike.carrierId = null;
          this.spike.planterId = null;
          this.spike.detonateAt = this.nowMs + VAL_TIMERS.spikeDetonateMs;
          this.spike.defuseProgress = 0;
          this.spike.defuseCheckpoint = false;
          this.spikeHolding.set(carrier.id, false);

          this.phase = 'planted';
          this.phaseEndsAt = this.spike.detonateAt;
          this.nextSpikeBeepAt = this.nowMs + 900;

          // Award +300 plant bonus to every Attacker & +1 ult point to planter!
          for (const atk of this.participants.values()) {
            if (atk.team === 'attack') {
              atk.creds = Math.min(VAL_ECONOMY.maxCreds, atk.creds + VAL_ECONOMY.plantBonus);
            }
          }
          carrier.ultPoints = Math.min(carrier.ultMax, carrier.ultPoints + 1);

          this.emitEvent('spike_plant', {
            actorId: carrier.id,
            actorName: carrier.name,
            team: 'attack',
            agent: carrier.agent ?? undefined,
            x: this.spike.x,
            y: this.spike.y,
            z: this.spike.z,
            label: `SPIKE ĐÃ ĐẶT TẠI KHU ${site.id}!`,
          });
        }
      } else if (this.spike.status === 'planting') {
        this.spike.status = 'carried';
        this.spike.planterId = null;
        this.spike.plantProgress = 0;
        this.spike.site = null;
      }
    }

    // 3. Defusing progress & detonation countdown (planted phase)
    if (this.phase === 'planted') {
      // Periodic audible/visual beep
      const remainMs = Math.max(0, this.spike.detonateAt - this.nowMs);
      if (this.nowMs >= this.nextSpikeBeepAt) {
        const interval = remainMs < 5_000 ? 220 : remainMs < 10_000 ? 380 : remainMs < 20_000 ? 600 : 950;
        this.nextSpikeBeepAt = this.nowMs + interval;
        this.emitEvent('spike_beep', {
          x: this.spike.x,
          y: this.spike.y + 0.3,
          z: this.spike.z,
        });
      }

      // Check detonation
      if (this.nowMs >= this.spike.detonateAt) {
        this.spike.status = 'detonated';
        this.spike.defuserId = null;
        this.emitEvent('shock_blast', {
          x: this.spike.x,
          y: this.spike.y + 1,
          z: this.spike.z,
          radius: 18,
          label: 'SPIKE PHÁT NỔ!',
        });
        for (const p of this.participants.values()) {
          if (!p.alive) continue;
          const d = Math.hypot(p.x - this.spike.x, p.z - this.spike.z);
          if (d <= 18) {
            p.alive = false;
            p.hp = 0;
            p.deaths += 1;
          }
        }
        this.endRound('attack', 'spike_detonated');
        return;
      }

      // Check defusing
      let defuser: ValParticipantState | null = this.spike.defuserId
        ? (this.participants.get(this.spike.defuserId) ?? null)
        : null;

      if (defuser) {
        const holding = Boolean(this.spikeHolding.get(defuser.id));
        const d = Math.hypot(defuser.x - this.spike.x, defuser.z - this.spike.z);
        if (!defuser.alive || !holding || d > 2.4 || Math.abs(defuser.y - this.spike.y) > 1.6) {
          this.spike.status = 'planted';
          this.spike.defuserId = null;
          this.spike.defuseProgress = this.spike.defuseCheckpoint ? 0.5 : 0;
          defuser = null;
        }
      }

      if (!defuser) {
        for (const p of this.participants.values()) {
          if (!p.alive || p.team !== 'defense') continue;
          if (!this.spikeHolding.get(p.id)) continue;
          const d = Math.hypot(p.x - this.spike.x, p.z - this.spike.z);
          if (d <= 2.4 && Math.abs(p.y - this.spike.y) <= 1.6) {
            defuser = p;
            this.spike.status = 'defusing';
            this.spike.defuserId = p.id;
            if (this.spike.defuseCheckpoint && this.spike.defuseProgress < 0.5) {
              this.spike.defuseProgress = 0.5;
            }
            break;
          }
        }
      }

      if (defuser && this.spike.status === 'defusing') {
        this.spike.defuseProgress += (dtSec * 1000) / VAL_TIMERS.spikeDefuseMs;
        if (this.spike.defuseProgress >= 0.5) {
          this.spike.defuseCheckpoint = true;
        }
        if (this.spike.defuseProgress >= 1) {
          this.spike.defuseProgress = 1;
          this.spike.status = 'defused';
          this.spike.defuserId = null;
          this.spikeHolding.set(defuser.id, false);
          defuser.ultPoints = Math.min(defuser.ultMax, defuser.ultPoints + 1);
          this.emitEvent('spike_defuse', {
            actorId: defuser.id,
            actorName: defuser.name,
            team: 'defense',
            agent: defuser.agent ?? undefined,
            x: this.spike.x,
            y: this.spike.y,
            z: this.spike.z,
            label: 'SPIKE ĐÃ ĐƯỢC GỠ THÀNH CÔNG!',
          });
          this.endRound('defense', 'spike_defused');
        }
      }
    }
  }

  private stepRangeRespawns(): void {
    if (this.mode !== 'range') return;
    let botIdx = 0;
    for (const p of this.participants.values()) {
      if (!p.isBot) continue;
      const respawnAt = this.rangeRespawnAt.get(p.id);
      if (respawnAt && this.nowMs >= respawnAt) {
        const spawn =
          ASCENT_RANGE_BOT_SPAWNS[botIdx % ASCENT_RANGE_BOT_SPAWNS.length] ?? ASCENT_RANGE_BOT_SPAWNS[0]!;
        p.alive = true;
        p.hp = 100;
        p.shield = 0;
        p.x = spawn.x;
        p.y = spawn.y;
        p.z = spawn.z;
        p.vx = 0;
        p.vy = 0;
        p.vz = 0;
        p.grounded = true;
        p.taggedUntil = 0;
        this.rangeRespawnAt.delete(p.id);
      }
      botIdx += 1;
    }
  }

  private checkRoundWinConditions(): void {
    if (this.mode === 'range') return;
    if (this.phase !== 'combat' && this.phase !== 'planted') return;

    let aliveAtk = 0;
    let aliveDef = 0;
    for (const p of this.participants.values()) {
      if (!p.alive) continue;
      if (p.team === 'attack') aliveAtk += 1;
      else aliveDef += 1;
    }

    if (aliveDef === 0) {
      this.endRound('attack', 'elimination');
      return;
    }

    if (this.phase === 'combat') {
      if (aliveAtk === 0) {
        this.endRound('defense', 'elimination');
        return;
      }
      if (this.nowMs >= this.phaseEndsAt) {
        this.endRound('defense', 'time_expired');
      }
    }
  }

  private endRound(winner: ValTeam, reason: ValRoundEndReason): void {
    if (this.phase === 'round_end' || this.phase === 'halftime' || this.phase === 'match_end') return;

    this.lastRoundWinner = winner;
    this.lastRoundReason = reason;
    this.phase = 'round_end';
    this.phaseEndsAt = this.nowMs + VAL_TIMERS.roundEndMs;

    if (winner === 'attack') {
      this.scoreAttack += 1;
      this.lossStreakAttack = 0;
      this.lossStreakDefense = Math.min(3, this.lossStreakDefense + 1);
    } else {
      this.scoreDefense += 1;
      this.lossStreakDefense = 0;
      this.lossStreakAttack = Math.min(3, this.lossStreakAttack + 1);
    }

    // Payout round economy
    const losingStreak = winner === 'attack' ? this.lossStreakDefense : this.lossStreakAttack;
    const lossReward =
      VAL_ECONOMY.lossStreakRewards[Math.min(2, Math.max(0, losingStreak - 1))] ??
      VAL_ECONOMY.lossStreakRewards[0];

    for (const p of this.participants.values()) {
      if (p.team === winner) {
        p.creds = Math.min(VAL_ECONOMY.maxCreds, p.creds + VAL_ECONOMY.winReward);
      } else {
        const survivedTimeoutLoss = reason === 'time_expired' && p.alive && p.team === 'attack';
        const payout = survivedTimeoutLoss ? VAL_ECONOMY.minSurviveLossReward : lossReward;
        p.creds = Math.min(VAL_ECONOMY.maxCreds, p.creds + payout);
      }
    }

    const bannerTeam = winner === 'attack' ? 'PHE TẤN CÔNG' : 'PHE PHÒNG THỦ';
    this.emitEvent('round_banner', {
      team: winner,
      label: `${bannerTeam} THẮNG HIỆP ${this.roundNumber}!`,
    });
  }

  private advanceAfterRoundEnd(): void {
    const rules = getValModeRules(this.mode);
    if (this.scoreAttack >= rules.roundsToWin || this.scoreDefense >= rules.roundsToWin) {
      this.phase = 'match_end';
      this.matchWinner = this.scoreAttack >= this.scoreDefense ? 'attack' : 'defense';
      this.phaseEndsAt = this.nowMs;
      this.emitEvent('round_banner', {
        team: this.matchWinner,
        label:
          this.matchWinner === 'attack'
            ? 'CHIẾN THẮNG CHUNG CUỘC — PHE TẤN CÔNG!'
            : 'CHIẾN THẮNG CHUNG CUỘC — PHE PHÒNG THỦ!',
      });
      return;
    }

    if (!this.halftimeSwapped && this.roundNumber === rules.halftimeAfterRound) {
      this.halftimeSwapped = true;
      this.phase = 'halftime';
      this.phaseEndsAt = this.nowMs + VAL_TIMERS.halftimeMs;

      // Swap teams & scores attached to squads!
      for (const p of this.participants.values()) {
        p.team = p.team === 'attack' ? 'defense' : 'attack';
      }
      const prevAtk = this.scoreAttack;
      this.scoreAttack = this.scoreDefense;
      this.scoreDefense = prevAtk;
      this.lossStreakAttack = 0;
      this.lossStreakDefense = 0;

      this.emitEvent('round_banner', { label: 'ĐỔI BÊN — HIỆP 2 BẮT ĐẦU!' });
      return;
    }

    this.startRound(this.roundNumber + 1, false);
  }

  // ==================== TACTICAL BOT AI ====================

  private assignBotRoutes(): void {
    const atkRoutes = ASCENT_BOT_ROUTES.filter(
      (r) => r.team === 'attack' && (this.mode !== 'duel_1v1' || r.site !== 'B'),
    );
    const defRoutes = ASCENT_BOT_ROUTES.filter(
      (r) => r.team === 'defense' && (this.mode !== 'duel_1v1' || r.site !== 'B'),
    );

    let atkIdx = 0;
    let defIdx = 0;
    const teamSiteChoice: 'A' | 'B' = this.mode === 'duel_1v1' || this.rng() < 0.55 ? 'A' : 'B';

    const split = atkRoutes.filter((r) => r.site === teamSiteChoice);
    for (const p of this.participants.values()) {
      if (!p.isBot) continue;
      const pool = p.team === 'attack' ? atkRoutes : defRoutes;
      const chosen = p.team === 'attack' ? split[atkIdx++ % split.length]! : pool[defIdx++ % pool.length]!;

      this.botMemory.set(p.id, {
        routeId: chosen.id,
        waypointIdx: 0,
        nextAbilityAt: this.nowMs + 2_500 + Math.round(this.rng() * 4_500),
        nextDecisionAt: this.nowMs + Math.round(this.rng() * 400),
        strafeDir: this.rng() < 0.5 ? -1 : 1,

        lastSeenEnemyPos: null,
      });
    }
  }

  private runBotBuyPhase(): void {
    for (const bot of this.participants.values()) {
      if (!bot.isBot || !bot.alive) continue;
      const c = bot.creds;
      const r = this.rng();
      const currentPrimaryPrice = bot.primary ? VAL_WEAPONS[bot.primary].price : 0;

      const tryUpgradePrimary = (weapon: ValWeaponId) => {
        if (VAL_WEAPONS[weapon].price > currentPrimaryPrice) {
          this.buyItem(bot.id, 'weapon', weapon);
        }
      };

      if (
        c >= 5_700 &&
        r < 0.22 &&
        (bot.agent === 'jett' || bot.agent === 'omen' || bot.agent === 'sova' || bot.agent === 'chamber')
      ) {
        // Full buy Sniper: Operator + Heavy Shield
        tryUpgradePrimary('operator');
        this.buyItem(bot.id, 'shield', 'heavy');
      } else if (c >= 3_900) {
        // Full buy: Vandal / Phantom (occasional Odin) + Heavy Shield
        const weapon: ValWeaponId = c >= 4_200 && r < 0.12 ? 'odin' : r < 0.56 ? 'vandal' : 'phantom';
        tryUpgradePrimary(weapon);
        this.buyItem(bot.id, 'shield', 'heavy');
      } else if (c >= 2_450) {
        // Half-buy / Force buy: Bulldog / Spectre / Guardian / Judge / Marshal
        let weapon: ValWeaponId;
        if (r < 0.34) weapon = 'bulldog';
        else if (r < 0.64) weapon = 'spectre';
        else if (r < 0.8) weapon = 'guardian';
        else if (r < 0.92) weapon = 'judge';
        else weapon = 'marshal';
        tryUpgradePrimary(weapon);
        this.buyItem(bot.id, 'shield', c >= 3_100 ? 'heavy' : 'light');
      } else if (c >= 1_350) {
        // Eco / Light force: Spectre / Marshal / Stinger / Bucky / Sheriff + Light Shield
        if (c >= 2_000 && r < 0.35) {
          tryUpgradePrimary('spectre');
        } else if (r < 0.6) {
          tryUpgradePrimary('marshal');
        } else if (r < 0.8) {
          tryUpgradePrimary('stinger');
        } else if (r < 0.9) {
          tryUpgradePrimary('bucky');
        } else {
          this.buyItem(bot.id, 'weapon', 'sheriff');
        }
        this.buyItem(bot.id, 'shield', 'light');
      } else if (c >= 800) {
        // Pistol round (800 creds): Ghost / Sheriff / Frenzy
        if (r < 0.5) {
          this.buyItem(bot.id, 'weapon', 'ghost');
        } else if (r < 0.8) {
          this.buyItem(bot.id, 'weapon', 'sheriff');
        } else {
          this.buyItem(bot.id, 'weapon', 'frenzy');
        }
      } else if (c >= 500) {
        this.buyItem(bot.id, 'weapon', 'ghost');
      } else if (c >= 400) {
        this.buyItem(bot.id, 'shield', 'light');
      }

      // Buy 1-2 affordable tactical abilities
      this.buyItem(bot.id, 'ability', 'Q');
      this.buyItem(bot.id, 'ability', 'C');
      if (bot.agent === 'brimstone') {
        this.buyItem(bot.id, 'ability', 'E');
      }
      bot.buyReady = true;
    }
  }

  private stepBots(dtSec: number): void {
    const boxes = this.getActiveBoxes();
    const activeSmokes = this.getActiveSmokes();
    const fireWalls = this.fires.filter((f) => f.kind === 'wall_seg');
    const version =
      this.mode +
      ':' +
      this.iceWalls
        .filter((w) => w.hp > 0)
        .map((w) => w.id)
        .join(',');
    if (!this.lanes || version !== this.laneVersion) {
      this.lanes = new LaneNavigator(boxes);
      this.laneVersion = version;
      for (const m of this.botMemory.values()) m.bend = undefined;
    }

    for (const bot of this.participants.values()) {
      if (!bot.isBot || !bot.alive) continue;

      // Range mode: smooth strafing targets (non-lethal practice dummies)
      if (this.mode === 'range') {
        const mem = this.botMemory.get(bot.id) ?? {
          routeId: 'range',
          waypointIdx: 0,
          nextAbilityAt: 0,
          nextDecisionAt: this.nowMs + 1_400,
          strafeDir: 1 as const,

          lastSeenEnemyPos: null,
        };
        if (this.nowMs >= mem.nextDecisionAt) {
          mem.strafeDir = mem.strafeDir === 1 ? -1 : 1;
          mem.nextDecisionAt = this.nowMs + 1_200 + Math.round(this.rng() * 1_100);
        }
        this.botMemory.set(bot.id, mem);
        this.applyInput(
          bot.id,
          {
            seq: 0,
            forward: 0,
            right: mem.strafeDir * 0.55,
            yaw: Math.PI,
            pitch: 0,
            jump: false,
            crouch: false,
            walk: true,
          },
          dtSec,
        );
        continue;
      }

      const mem = this.botMemory.get(bot.id);
      if (!mem) continue;

      const blinded = this.nowMs < bot.flashUntil && bot.flashStrength > 0.6;
      const nearsighted = this.nowMs < bot.nearsightUntil;
      const visionRange = blinded ? 1.5 : nearsighted ? 7.0 : 36.0;

      // 1. Find closest visible enemy (respecting Walls, Smokes & Fire Walls unless revealed!)
      let targetEnemy: ValParticipantState | null = null;
      let targetDist = visionRange;
      const eyeY = bot.y + this.getEyeHeight(bot);

      for (const enemy of this.participants.values()) {
        if (!enemy.alive || enemy.team === bot.team) continue;
        // Invisible during Reyna Empress Dismiss
        if (this.nowMs < enemy.dismissUntil && this.nowMs < enemy.empressUntil) continue;
        const d = Math.hypot(enemy.x - bot.x, enemy.y - bot.y, enemy.z - bot.z);
        if (d > targetDist) continue;
        const revealed = this.nowMs < enemy.revealUntil;
        const canSee = hasLineOfSight3D(
          bot.x,
          eyeY,
          bot.z,
          enemy.x,
          enemy.y + 1.2,
          enemy.z,
          boxes,
          revealed ? [] : activeSmokes,
          revealed ? [] : fireWalls,
        );
        if (canSee) {
          targetDist = d;
          targetEnemy = enemy;
          mem.lastSeenEnemyPos = { x: enemy.x, y: enemy.y, z: enemy.z, at: this.nowMs };
        }
      }

      // 2. Check hazard avoidance (enemy fire/molly & Orbital Strikes)
      let evadeX = 0;
      let evadeZ = 0;
      for (const f of this.fires) {
        if (f.team === bot.team) continue;
        const dx = bot.x - f.x;
        const dz = bot.z - f.z;
        const d = Math.hypot(dx, dz);
        if (d < f.radius + 0.8 && d > 0.01) {
          evadeX += dx / d;
          evadeZ += dz / d;
        }
      }
      for (const strike of this.orbitalStrikes) {
        const dx = bot.x - strike.x;
        const dz = bot.z - strike.z;
        const d = Math.hypot(dx, dz);
        if (d < strike.radius + 1.0 && d > 0.01) {
          evadeX += (dx / d) * 1.5;
          evadeZ += (dz / d) * 1.5;
        }
      }

      // 3. Objective: Attack Plant or Defense Defuse
      if (bot.team === 'attack' && this.phase === 'combat' && this.spike.carrierId === bot.id) {
        const site = getSiteAtPosition(bot.x, bot.z, this.mode);
        if (site && (!targetEnemy || targetDist > 9)) {
          this.handleSpikeAction(bot.id, true);
          this.applyInput(
            bot.id,
            { seq: 0, forward: 0, right: 0, yaw: bot.yaw, pitch: 0, jump: false, crouch: true, walk: false },
            dtSec,
          );
          continue;
        } else {
          this.handleSpikeAction(bot.id, false);
        }
      }

      if (bot.team === 'defense' && this.phase === 'planted') {
        const dSpike = Math.hypot(bot.x - this.spike.x, bot.z - this.spike.z);
        if (
          dSpike <= 2.1 &&
          !targetEnemy &&
          (this.spike.defuserId === null || this.spike.defuserId === bot.id)
        ) {
          this.handleSpikeAction(bot.id, true);
          this.applyInput(
            bot.id,
            { seq: 0, forward: 0, right: 0, yaw: bot.yaw, pitch: 0, jump: false, crouch: true, walk: false },
            dtSec,
          );
          continue;
        } else if (this.spike.defuserId === bot.id && targetEnemy && targetDist < 12) {
          this.handleSpikeAction(bot.id, false);
        }
      }

      // 4. Determine navigation goal
      let goalX = bot.x;
      let goalZ = bot.z;
      let hasGoal = false;

      if (evadeX !== 0 || evadeZ !== 0) {
        goalX = bot.x + evadeX * 4;
        goalZ = bot.z + evadeZ * 4;
        hasGoal = true;
      } else if (this.phase === 'planted' && bot.team === 'defense') {
        goalX = this.spike.x;
        goalZ = this.spike.z;
        hasGoal = true;
      } else if (this.spike.status === 'dropped' && bot.team === 'attack') {
        goalX = this.spike.x;
        goalZ = this.spike.z;
        hasGoal = true;
      } else {
        const route = ASCENT_BOT_ROUTES.find((r) => r.id === mem.routeId);
        if (route && mem.waypointIdx < route.points.length) {
          const wp = route.points[mem.waypointIdx]!;
          if (Math.hypot(wp.x - bot.x, wp.z - bot.z) < 1.35) {
            mem.waypointIdx = Math.min(route.points.length - 1, mem.waypointIdx + 1);
          }
          const activeWp = route.points[mem.waypointIdx]!;
          goalX = activeWp.x;
          goalZ = activeWp.z;
          hasGoal = Math.hypot(goalX - bot.x, goalZ - bot.z) > 1.1;
        }
      }

      // 5. Aim, Tactical Utility & Shooting
      let desiredYaw = bot.yaw;
      let desiredPitch = 0;
      let forward = 0;
      let right = 0;

      if (targetEnemy) {
        const aim = valDirectionToAim(
          targetEnemy.x - bot.x,
          targetEnemy.y + (targetEnemy.crouch ? 0.95 : 1.35) - eyeY,
          targetEnemy.z - bot.z,
        );
        desiredYaw = lerpAngle(bot.yaw, aim.yaw, 7.5 * dtSec);
        desiredPitch = clamp(aim.pitch, -0.75, 0.75);

        // Strafe-stop when engaging
        if (this.nowMs >= mem.nextDecisionAt) {
          mem.strafeDir = mem.strafeDir === 1 ? -1 : 1;
          mem.nextDecisionAt = this.nowMs + 700 + Math.round(this.rng() * 700);
        }
        right = targetDist > 8 ? mem.strafeDir * 0.35 : mem.strafeDir * 0.65;
        forward = targetDist > 18 ? 0.35 : 0;

        // Tactical utility use on contact
        if (this.nowMs >= mem.nextAbilityAt && !blinded) {
          this.tryBotUtility(bot, targetEnemy);
          mem.nextAbilityAt = this.nowMs + 7_000 + Math.round(this.rng() * 5_000);
        }

        // Fire when crosshair aligns
        const angleErr = Math.abs(normalizeAngle(aim.yaw - desiredYaw));
        if (angleErr < 0.16 && !blinded) {
          const jitter = 0.045;
          const activeWeapon = this.getActiveWeaponId(bot);
          const useAds =
            activeWeapon === 'operator' ||
            activeWeapon === 'marshal' ||
            (activeWeapon === 'bulldog' && targetDist > 16);
          this.handleShoot(bot.id, {
            aimYaw: aim.yaw + (this.rng() - 0.5) * jitter,
            aimPitch: desiredPitch + (this.rng() - 0.5) * jitter * 0.7,
            ads: useAds,
          });
        }
      } else if (hasGoal) {
        const goal = { x: goalX, z: goalZ };
        if (this.lanes.clear(bot, goal)) mem.bend = undefined;
        else if (
          !mem.bend ||
          mem.bend.until <= this.nowMs ||
          Math.hypot(mem.bend.x - bot.x, mem.bend.z - bot.z) < 0.3
        ) {
          mem.bend = { ...this.lanes.detour(bot, goal), until: this.nowMs + 750 };
        }
        const next = mem.bend ?? goal;
        const moveAim = valDirectionToAim(next.x - bot.x, 0, next.z - bot.z);
        desiredYaw = lerpAngle(bot.yaw, moveAim.yaw, 9.0 * dtSec);
        forward = Math.max(0, Math.cos(desiredYaw - moveAim.yaw));

        // Throw Sova Recon or Omen Smoke proactively when approaching site
        if (this.nowMs >= mem.nextAbilityAt && bot.agent === 'sova' && bot.abilityCharges.E > 0) {
          bot.yaw = moveAim.yaw;
          bot.pitch = 0.12;
          this.useAbility(bot.id, 'E', { chargeRatio: 0.75, bounces: 1 });
          mem.nextAbilityAt = this.nowMs + 14_000;
        }
      }

      // Self-heal for Sage bot when injured
      if (bot.agent === 'sage' && bot.hp < 70 && bot.abilityCharges.E > 0) {
        this.useAbility(bot.id, 'E', { altFire: true });
      }

      this.applyInput(
        bot.id,
        {
          seq: 0,
          forward,
          right,
          yaw: desiredYaw,
          pitch: desiredPitch,
          jump: false,
          crouch: false,
          walk: false,
        },
        dtSec,
      );
    }
  }

  private tryBotUtility(bot: ValParticipantState, enemy: ValParticipantState): void {
    if (!bot.agent) return;
    if (bot.agent === 'omen' && bot.abilityCharges.E > 0) {
      this.useAbility(bot.id, 'E', {
        targetX: (bot.x + enemy.x) * 0.5,
        targetZ: (bot.z + enemy.z) * 0.5,
      });
    } else if (bot.agent === 'jett' && bot.abilityCharges.C > 0) {
      this.useAbility(bot.id, 'C');
    } else if (bot.agent === 'phoenix' && bot.abilityCharges.Q > 0) {
      this.useAbility(bot.id, 'Q', { altFire: this.rng() < 0.5 });
    } else if (bot.agent === 'sova' && bot.abilityCharges.E > 0) {
      this.useAbility(bot.id, 'E', { chargeRatio: 0.7, bounces: 1 });
    } else if (bot.agent === 'sage' && bot.abilityCharges.Q > 0) {
      this.useAbility(bot.id, 'Q');
    } else if (bot.agent === 'reyna' && bot.abilityCharges.C > 0) {
      this.useAbility(bot.id, 'C');
    } else if (bot.agent === 'brimstone' && bot.abilityCharges.E > 0) {
      this.useAbility(bot.id, 'E', {
        targets: [{ x: (bot.x + enemy.x) * 0.5, z: (bot.z + enemy.z) * 0.5 }],
      });
    } else if (bot.agent === 'brimstone' && bot.abilityCharges.C > 0) {
      this.useAbility(bot.id, 'C');
    } else if (bot.agent === 'chamber' && !bot.chamberAnchor) {
      this.useAbility(bot.id, 'E');
    } else if (bot.agent === 'chamber' && bot.abilityCharges.C > 0) {
      this.useAbility(bot.id, 'C');
    }
  }
}
