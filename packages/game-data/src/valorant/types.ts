export type ValAgentId = 'jett' | 'phoenix' | 'omen' | 'sova' | 'sage' | 'reyna' | 'brimstone' | 'chamber';

export type ValAgentRole = 'Duelist' | 'Controller' | 'Initiator' | 'Sentinel';

export type ValWeaponId =
  | 'knife'
  | 'classic'
  | 'shorty'
  | 'frenzy'
  | 'ghost'
  | 'sheriff'
  | 'stinger'
  | 'spectre'
  | 'bucky'
  | 'judge'
  | 'bulldog'
  | 'guardian'
  | 'phantom'
  | 'vandal'
  | 'marshal'
  | 'operator'
  | 'ares'
  | 'odin';

export type ValWeaponSlot = 'primary' | 'secondary' | 'melee';

export type ValWeaponCategory = 'melee' | 'sidearm' | 'smg' | 'shotgun' | 'rifle' | 'sniper' | 'heavy';

export type ValShieldId = 'none' | 'light' | 'heavy';

export type ValTeam = 'attack' | 'defense';

export type ValGameMode = 'competitive_5v5' | 'swiftplay_5v5' | 'duel_1v1' | 'coop_bots' | 'range';

export type ValPhase =
  'lobby' | 'agent_select' | 'buy' | 'combat' | 'planted' | 'round_end' | 'halftime' | 'match_end';

export type ValAbilitySlot = 'C' | 'Q' | 'E' | 'X';

export type ValBuyableAbilitySlot = 'C' | 'Q' | 'E';

export type ValBoxMaterial =
  'sandstone' | 'slate' | 'radianite' | 'wood' | 'brick' | 'metal' | 'arch' | 'trim' | 'glass' | 'roof';

export type ValPenetration = 'low' | 'medium' | 'high';

export type ValHitZone = 'head' | 'body' | 'leg';

export interface ValVec3 {
  x: number;
  y: number;
  z: number;
}

export interface ValMapBox {
  id: string;
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  material: ValBoxMaterial;
  penetrable?: boolean;
  walkableTop?: boolean;
  buyBarrier?: ValTeam;
  modeScope?: 'all' | '1v1_seal';
  label?: string;
}

export interface ValMapRamp {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  yLow: number;
  yHigh: number;
  axis: 'x' | 'z';
  dir: 1 | -1;
  material: ValBoxMaterial;
}

export interface ValSiteZone {
  id: 'A' | 'B';
  name: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  y: number;
  centerX: number;
  centerZ: number;
}

export interface ValSpawnPoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface ValWeaponSpec {
  id: ValWeaponId;
  name: string;
  skinName: string;
  slot: ValWeaponSlot;
  category: ValWeaponCategory;
  price: number;
  fireRate: number;
  magSize: number;
  reserveMax: number;
  reloadSec: number;
  equipSec: number;
  headNear: number;
  bodyNear: number;
  legNear: number;
  falloffDist: number;
  headFar: number;
  bodyFar: number;
  legFar: number;
  moveSpeed: number;
  baseSpread: number;
  moveSpread: number;
  crouchMult: number;
  recoilKick: number;
  recoilClimb: number;
  adsZoom: number;
  dualZoom: number;
  auto: boolean;
  suppressed: boolean;
  burstCount: number;
  adsBurstCount?: number;
  pellets?: number;
  pelletSpread?: number;
  penetration: ValPenetration;
  accentColor: string;
  shortDescVi: string;
}

export interface ValShieldSpec {
  id: ValShieldId;
  name: string;
  price: number;
  points: number;
  description: string;
}

export interface ValAbilitySpec {
  slot: ValAbilitySlot;
  name: string;
  viName: string;
  description: string;
  cost: number;
  maxCharges: number;
  freeChargesPerRound: number;
  cooldownSec: number;
  signatureKillRecharge: number;
}

export interface ValAgentPalette {
  accent: string;
  secondary: string;
  hair: string;
  skin: string;
  visor: string;
  hood: string;
}

export interface ValAgentSpec {
  id: ValAgentId;
  name: string;
  role: ValAgentRole;
  roleVi: string;
  tagline: string;
  palette: ValAgentPalette;
  ultCost: number;
  abilities: Record<ValAbilitySlot, ValAbilitySpec>;
}

export type ValSmokeStyle = 'hollow' | 'solid';

export interface ValSmokeZone {
  id: string;
  ownerId: string;
  team: ValTeam;
  kind: 'jett' | 'omen' | 'brimstone';
  style: ValSmokeStyle;
  x: number;
  y: number;
  z: number;
  radius: number;
  createdAt: number;
  bloomAt: number;
  expiresAt: number;
  originX?: number;
  originY?: number;
  originZ?: number;
}

export interface ValFireZone {
  id: string;
  ownerId: string;
  team: ValTeam;
  kind: 'molly' | 'wall_seg';
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  healOwner: boolean;
  dps: number;
  createdAt: number;
  expiresAt: number;
}

export interface ValSlowZone {
  id: string;
  ownerId: string;
  team: ValTeam;
  x: number;
  y: number;
  z: number;
  radius: number;
  createdAt: number;
  expiresAt: number;
}

export interface ValIceWallSegment {
  id: string;
  wallId: string;
  ownerId: string;
  team: ValTeam;
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  hp: number;
  maxHp: number;
  createdAt: number;
  fortifiedAt: number;
  expiresAt: number;
}

export interface ValLeerEye {
  id: string;
  ownerId: string;
  team: ValTeam;
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  createdAt: number;
  expiresAt: number;
}

export interface ValSoulOrb {
  id: string;
  ownerId: string;
  team: ValTeam;
  x: number;
  y: number;
  z: number;
  createdAt: number;
  expiresAt: number;
}

export interface ValStimBeacon {
  id: string;
  ownerId: string;
  team: ValTeam;
  x: number;
  y: number;
  z: number;
  radius: number;
  createdAt: number;
  expiresAt: number;
}

export interface ValOrbitalStrike {
  id: string;
  ownerId: string;
  team: ValTeam;
  x: number;
  z: number;
  radius: number;
  createdAt: number;
  activeAt: number;
  expiresAt: number;
}

export interface ValChamberTrap {
  id: string;
  ownerId: string;
  team: ValTeam;
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  triggeredAt: number;
  expiresAt: number;
}

export interface ValShroudedStepState {
  originX: number;
  originY: number;
  originZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  startedAt: number;
  finishAt: number;
}

export interface ValChamberAnchorState {
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  tpStartedAt: number;
  tpFinishAt: number;
}

export interface ValReconBolt {
  id: string;
  ownerId: string;
  team: ValTeam;
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  pulsesLeft: number;
  nextPulseAt: number;
  lastPulseAt: number;
  expiresAt: number;
}

export type ValProjectileKind =
  | 'jett_smoke'
  | 'phoenix_flash'
  | 'phoenix_molly'
  | 'brim_molly'
  | 'omen_paranoia'
  | 'sova_recon'
  | 'sova_shock'
  | 'sova_drone'
  | 'sage_slow'
  | 'jett_knife';

export interface ValProjectile {
  id: string;
  ownerId: string;
  team: ValTeam;
  kind: ValProjectileKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  bouncesLeft: number;
  curveDir?: -1 | 0 | 1;
  fuseAt: number;
  createdAt: number;
}

export type ValSpikeStatus =
  'carried' | 'dropped' | 'planting' | 'planted' | 'defusing' | 'defused' | 'detonated';

export interface ValSpikeState {
  status: ValSpikeStatus;
  carrierId: string | null;
  planterId: string | null;
  defuserId: string | null;
  site: 'A' | 'B' | null;
  x: number;
  y: number;
  z: number;
  plantProgress: number;
  defuseProgress: number;
  defuseCheckpoint: boolean;
  detonateAt: number;
}

export interface ValWeaponAmmoState {
  mag: number;
  reserve: number;
}

export interface ValParticipantState {
  id: string;
  name: string;
  isBot: boolean;
  team: ValTeam;
  agent: ValAgentId | null;
  agentLocked: boolean;
  alive: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  crouch: boolean;
  walking: boolean;
  grounded: boolean;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  creds: number;
  kills: number;
  deaths: number;
  assists: number;
  headshots: number;
  damageDealt: number;
  ultPoints: number;
  ultMax: number;
  activeSlot: ValWeaponSlot;
  primary: ValWeaponId | null;
  secondary: ValWeaponId;
  ammo: Record<ValWeaponId, ValWeaponAmmoState>;
  reloadingUntil: number;
  nextFireAt: number;
  equipUntil: number;
  abilityCharges: { C: number; Q: number; E: number };
  abilityCooldownUntil: { C: number; Q: number; E: number };
  eSignatureKills: number;
  tailwindReadyUntil: number;
  dashUntil: number;
  dashVx: number;
  dashVz: number;
  bladeStormKnives: number;
  runItBackAnchor: { x: number; y: number; z: number; expiresAt: number } | null;
  phoenixReformUntil: number;
  shroudedStep: ValShroudedStepState | null;
  omenUltTarget: { x: number; y: number; z: number; finishAt: number; hp: number } | null;
  huntersFuryShots: number;
  huntersFuryUntil: number;
  empressUntil: number;
  devourUntil: number;
  devourOrbPos: { x: number; y: number; z: number } | null;
  dismissUntil: number;
  stimBuffUntil: number;
  headhunterAmmo: number;
  headhunterActive: boolean;
  tourDeForceAmmo: number;
  tourDeForceActive: boolean;
  chamberAnchor: ValChamberAnchorState | null;
  flashUntil: number;
  flashStrength: number;
  nearsightUntil: number;
  revealUntil: number;
  slowUntil: number;
  taggedUntil: number;
  healUntil: number;
  buyReady: boolean;
  makingNoise: boolean;
  lastDamageAt: number;
  lastKillerId: string | null;
}

export type ValTransientEventKind =
  | 'shot'
  | 'hit'
  | 'kill'
  | 'ability'
  | 'flash_pop'
  | 'smoke_pop'
  | 'shock_blast'
  | 'recon_pulse'
  | 'hunters_beam'
  | 'ice_wall'
  | 'ice_break'
  | 'tp'
  | 'dash'
  | 'spike_beep'
  | 'spike_plant'
  | 'spike_defuse'
  | 'barrier_drop'
  | 'round_banner'
  | 'heal'
  | 'resurrect'
  | 'omen_tp_start'
  | 'omen_tp_arrive'
  | 'reyna_leer'
  | 'reyna_devour'
  | 'reyna_dismiss'
  | 'reyna_empress'
  | 'brim_stim'
  | 'brim_sky_smoke'
  | 'brim_orbital'
  | 'chamber_trap'
  | 'chamber_tp'
  | 'chamber_ult';

export interface ValTransientEvent {
  id: number;
  at: number;
  kind: ValTransientEventKind;
  actorId?: string;
  actorName?: string;
  victimId?: string;
  victimName?: string;
  team?: ValTeam;
  agent?: ValAgentId;
  weaponId?: ValWeaponId;
  abilitySlot?: ValAbilitySlot;
  headshot?: boolean;
  damage?: number;
  streak?: number;
  x?: number;
  y?: number;
  z?: number;
  x2?: number;
  y2?: number;
  z2?: number;
  radius?: number;
  label?: string;
}

export type ValRoundEndReason = 'elimination' | 'spike_detonated' | 'spike_defused' | 'time_expired';

export interface ValLobbySummary {
  matchId: string;
  hostId: string;
  hostName: string;
  mode: ValGameMode;
  mapName: 'ben_gom';
  phase: ValPhase;
  humanCount: number;
  maxHumans: number;
  attackCount: number;
  defenseCount: number;
  scoreAttack: number;
  scoreDefense: number;
  roundNumber: number;
  createdAt: number;
}

export interface ValMatchSnapshot {
  matchId: string;
  hostId: string;
  hostName: string;
  mode: ValGameMode;
  mapName: 'ben_gom';
  phase: ValPhase;
  now: number;
  phaseEndsAt: number;
  roundNumber: number;
  roundsToWin: number;
  halftimeAfterRound: number;
  halftimeSwapped: boolean;
  scoreAttack: number;
  scoreDefense: number;
  lossStreakAttack: number;
  lossStreakDefense: number;
  lastRoundWinner: ValTeam | null;
  lastRoundReason: ValRoundEndReason | null;
  matchWinner: ValTeam | null;
  spike: ValSpikeState;
  participants: ValParticipantState[];
  smokes: ValSmokeZone[];
  fires: ValFireZone[];
  slows: ValSlowZone[];
  iceWalls: ValIceWallSegment[];
  reconBolts: ValReconBolt[];
  leerEyes: ValLeerEye[];
  soulOrbs: ValSoulOrb[];
  stimBeacons: ValStimBeacon[];
  orbitalStrikes: ValOrbitalStrike[];
  chamberTraps: ValChamberTrap[];
  projectiles: ValProjectile[];
  events: ValTransientEvent[];
}

export interface ValPlayerInput {
  seq: number;
  forward: number;
  right: number;
  yaw: number;
  pitch: number;
  jump: boolean;
  crouch: boolean;
  walk: boolean;
}

export interface ValShootOptions {
  aimYaw: number;
  aimPitch: number;
  secondaryFire?: boolean;
  ads?: boolean;
}

export interface ValUseAbilityOptions {
  altFire?: boolean;
  chargeRatio?: number;
  bounces?: number;
  targetX?: number;
  targetZ?: number;
  targets?: Array<{ x: number; z: number }>;
  rotateWall?: boolean;
}

export type ValBuyItemKind = 'weapon' | 'shield' | 'ability';

export interface ValMatchConfig {
  matchId: string;
  mode: ValGameMode;
  hostId: string;
  hostName: string;
  mapName?: 'ben_gom';
  seed?: number;
  autoAddHost?: boolean;
}

export interface ValActionResult {
  ok: boolean;
  reason?: string;
}

export interface ValBoxRayHit {
  dist: number;
  hitX: number;
  hitY: number;
  hitZ: number;
  box: ValMapBox;
  normal: ValVec3;
}

export interface ValPlayerRayHit {
  dist: number;
  zone: ValHitZone;
  hitX: number;
  hitY: number;
  hitZ: number;
}
