import {
  BOW_DRAW,
  DRAWN_PACE,
  clampInput,
  ComboChain,
  drawCharge,
  drawnShot,
  drivingSpeed,
  vehicleById,
  PLAYER_SPEED,
  TRACTOR_SPEED_PX,
  POOP_FUSE_MS,
  POOP_INTERRUPT_LABELS,
  PILE_FREE_PLACES,
  SPOT_POOP_CHANNEL_MS,
  BELLY,
  bellySpeed,
  STINK_REACH_PX,
  POOP_URGE_MAX,
  SOILED_SKID_INTERVAL_PX,
  MAX_SOILED_ACCIDENTS,
  poopChannelProgress,
  type PoopInterruptReason,
  type ActiveTractorTier,
  facingAngle,
  normalizeSwordId,
  isAnglerPose,
  guardPace,
  isDrawnShot,
  roundTrip,
  isPersonAct,
  isSoulAct,
  SOUL_ACTS,
  SOUL_GUARDS,
  SOUL_BLOWS,
  SOULS,
  type SoulGuard,
  type SoulId,
  leavesAt,
  personKey,
  personOf,
  SECRET_COOLDOWN_MS,
  SURGE,
  SWORD_ACTS,
  swordHit,
  swordStyle,
  type Appearance,
  type MoveInput,
  type PersonAct,
  type PersonLook,
  type Rect,
  type TractorSweepMode,
  type TractorTier,
  type SoulAct,
  type SwordAct,
  type SwordGuard,
} from '@cozy/game-data';
import { getStateCallbacks, type Room } from 'colyseus.js';
import Phaser from 'phaser';
import { spawnFootstepDust, spawnWaterWake } from './atmosphere';

import { RIDE_DOTS, rideOf, rideSheet } from '../art/rides';
import { vehicleDensity } from '../art/vehicle-loader';
import { ensureVehicleTexture } from '../art/vehicle';
import { riderSeat, RIDER_SCALE, ROAD_SCALE } from '../art/rider';
import { ensureSoiledStainTexture } from '../art/poop';
import { playBlast } from './poop-blast';
import { BellyMood } from './belly-mood';
import { PoopWorld, type PileInfo } from './poop-entity';
import { tractorTextureKey } from './farm-tractor';
import { calculateBienHoaLighting } from './weather-engine';
import { useFarmUi } from '../lib/farm-store';
import { boatFrame, boatModel, boatSeatY, ensureBoatTexture, isPaddled, paddleOf } from '../art/boat';
import { useUi } from '../lib/store';
import { parseSafeAppearance, sanitizeCanvasText } from '../lib/sanitize';
import { fishRenderDimensions, getSpeciesData } from '../art/fish';
import { ensureFishTexture } from './fish-texture';
import { InputSendPacer, MovementPrediction, smoothMovement } from './movement-prediction';
import { MovementInterpolation } from './movement-interpolation';
import { boatPose } from './river-motion';
import { BoatLights } from './boat-lights';
import { catchesWater, splashPaddle } from './boat-rowing';
import { VehicleLights } from './vehicle-lights';
import { ensureWingTexture, WING_FLAP_CONFIG } from '../art/wing-textures';
import { projectBodyPoint, ringPoint, type BodyPoint } from '../art/body-space';
import { ensureFireflyTexture, ensureOrbTexture, ORB_TEXTURE_SCALE } from '../art/orb-texture';
import { auraOf, OUTER, propKey, wornProps, type PersonProp } from '../art/person-prop-key';
import {
  AHEAD_OF_TIME,
  BLOWS,
  CLIP_SHEETS,
  leaveSheet,
  PERSON_ANCHOR,
  dotsFor,
  requestSheet,
  ROOMY,
  showSheet,
  type PersonClip,
  type Sheet,
} from '../art/person-sheet';
import { createNameTag } from './name-tag';
import { crack, flyShot, gatherLight } from './shots';
import { GONE, SECRET_CUES, SHADOWS, OPENS } from './arm-secrets';
import { Vanish } from './vanish';
import { SoulFx, STEADY_ZOOM } from './soul-fx';
import { soulAura, soulLands, type Aura } from './soul-show';
import { BASHES, LANDS, SWORD_ELEMENT, SwordFx } from './sword-fx';
import { play } from '../lib/sound';
import { PRESTIGE_WORLD_AURA, getHighestPrestigeTier } from '../art/prestige';
import { heldFishY, nameplateAnchor, STATUS_GAP, trophyLabelY } from './nameplate-layout';
import { onPrimaryPointerDown } from './farm-pointer';
import {
  AdaptiveCrowdController,
  type AvatarLodTier,
  type CrowdFrameSummary,
  type PeerPositionRef,
  type ViewportRect,
} from './crowd-lod';

/** The soles rest this far above the container's origin. */
const SOLE_Y = -3;
/** Everything a caught fish, a cast or a bite can ask the body to do. */
export type FishingPhase =
  'ready' | 'charge' | 'cast' | 'hold' | 'nibble' | 'bite' | 'strike' | 'fight' | 'reel' | 'land' | 'miss';
const FISHING_CLIP: Record<FishingPhase, PersonClip> = {
  ready: 'fish_ready',
  // Drawing back is the start of the throw, held where the power bar is.
  charge: 'fish_cast',
  cast: 'fish_cast',
  hold: 'fish_hold',
  nibble: 'fish_nibble',
  bite: 'fish_bite',
  strike: 'fish_strike',
  fight: 'fish_fight',
  reel: 'fish_reel',
  land: 'fish_land',
  miss: 'fish_miss',
};
/** Pictures of the throw: fully drawn back, and letting go of the float. */
const CAST_BACK = 5;
const CAST_AWAY = 7;
/** A quick blow of the chain, or the heavy one. */
/** The last is what a soul does once to a whole hall. */
export type Blow = 'light' | 'heavy' | 'secret' | 'grand';
const isSwordAct = (act: PersonAct): act is SwordAct => (SWORD_ACTS as readonly string[]).includes(act);
/** Who is seen: the person they made, or whoever they have become. */
const lookOf = (a: Appearance, userId: string): PersonLook => {
  const person = personOf(a.person, userId);
  return a.soul ? { ...person, soul: a.soul } : person;
};
/** Share of a punch that has to be seen before the next may start, and before a step may cut it short. */
const BLOW_SEEN = 0.8;
const PUNCH_LANDS = 0.65;
/** A press this long before the next blow may start still counts. An older one is forgotten, or quick fingers would strike on long after they rest. */
const PRESS_KEPT_MS = 280;
/** A chain goes on if the next press comes this soon after the guard is back. */
const CHAIN_GRACE_MS = 300;
/** Longest wait for a blow that is still being drawn. */
const BLOW_WAIT_MS = 900;
/** A guard raised by striking comes down by itself this long after the last blow. */
const GUARD_LINGER_MS = 6000;
/** Height of a drawn arrow above the feet, until the picture says it better. */
const BOW_HEIGHT = 48;
/** Phases that last one pass and then settle into another. */
const FISHING_NEXT: Partial<Record<FishingPhase, FishingPhase>> = {
  cast: 'hold',
  nibble: 'hold',
  strike: 'fight',
};
/** Slower than this and the legs walk instead of run. */
const RUN_FROM = 120;
/** World pixels the head comes down when someone sits. */
const HEAD_SINK: Partial<Record<PersonClip, number>> = {
  sit: 12,
  squat: 18,
  ground: 22,
  // Souls are taller than people, and some of them have wings on their heads or leave the ground.
  ...Object.fromEntries(
    [...SOUL_GUARDS.flatMap((g) => [g, `${g}_walk`, `${g}_run`]), ...SOUL_ACTS].map((clip) => [
      clip,
      ({ ser5: -50, ser6: -58, bao5: -56, dre5: -64 } as Record<string, number>)[clip] ??
        (/ser/.test(clip) ? -26 : -18),
    ]),
  ),
};
/** Star size drawn at full texture scale; larger numbers make every worn sparkle smaller. */
const STAR_SIZE = 7;

/** Pre-baked tiny white textures tinted via Image.setTint so sparkles, halos & motes batch into 1 WebGL draw call. */
function ensureSharedAvatarVfxTextures(scene: Phaser.Scene): boolean {
  if (!scene.textures) return false;
  if (!scene.textures.exists('vfx:sparkle_star') && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 16;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(1, 8);
      ctx.lineTo(15, 8);
      ctx.moveTo(8, 1);
      ctx.lineTo(8, 15);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(8, 3);
      ctx.lineTo(9.8, 6.2);
      ctx.lineTo(13, 8);
      ctx.lineTo(9.8, 9.8);
      ctx.lineTo(8, 13);
      ctx.lineTo(6.2, 9.8);
      ctx.lineTo(3, 8);
      ctx.lineTo(6.2, 6.2);
      ctx.closePath();
      ctx.fill();
      scene.textures.addCanvas('vfx:sparkle_star', c);
    }
  }
  if (!scene.textures.exists('vfx:glow_mote') && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 8;
    c.height = 8;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.arc(4, 4, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(4, 4, 1.1, 0, Math.PI * 2);
      ctx.fill();
      scene.textures.addCanvas('vfx:glow_mote', c);
    }
  }
  if (!scene.textures.exists('vfx:aura_glow') && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.45, 'rgba(255,255,255,0.72)');
      grad.addColorStop(0.75, 'rgba(255,255,255,0.28)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      scene.textures.addCanvas('vfx:aura_glow', c);
    }
  }
  if (!scene.textures.exists('vfx:aura_ring') && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(32, 32, 26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(32, 32, 26, 0, Math.PI * 2);
      ctx.stroke();
      scene.textures.addCanvas('vfx:aura_ring', c);
    }
  }
  if (!scene.textures.exists('vfx:sunburst_rays') && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (ctx) {
      const rays = 8;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      for (let i = 0; i < rays; i++) {
        const ang = (i / rays) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(32 + Math.cos(ang) * 7, 32 + Math.sin(ang) * 7);
        ctx.lineTo(32 + Math.cos(ang) * 30, 32 + Math.sin(ang) * 30);
        ctx.stroke();
      }
      scene.textures.addCanvas('vfx:sunburst_rays', c);
    }
  }
  if (!scene.textures.exists('vfx:avatar_shadow') && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 24;
    c.height = 10;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(42, 36, 56, 0.25)';
      ctx.beginPath();
      ctx.ellipse(12, 5, 11, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      scene.textures.addCanvas('vfx:avatar_shadow', c);
    }
  }
  return (
    scene.textures.exists('vfx:sparkle_star') &&
    scene.textures.exists('vfx:glow_mote') &&
    scene.textures.exists('vfx:aura_glow') &&
    scene.textures.exists('vfx:aura_ring')
  );
}

export interface AvatarFrameContext {
  reducedMotion: boolean;
  windSpeedKmh: number;
  lampBrightness: number;
  allowDust: boolean;
  lod: AvatarLodTier;
}

interface PlayerSnapshot {
  userId: string;
  name: string;
  status: string;
  appearance: string;
  vehicle: string;
  x: number;
  y: number;
  dir: number;
  moving: boolean;
  seq: number;
  inputElapsedMs: number;
  speed?: number;
  emote: string;
  /** Server-authoritative seated posture (Ctrl toggle); cleared as soon as the player walks. */
  sitting?: boolean;
  chair?: boolean;
  stance?: boolean;
  act?: string;
  actSeq?: number;
  /** The string of a bow: 0 at rest, 1 held back, 2 let go; and how strong that shot is, 0 to 100. */
  draw?: number;
  charge?: number;
  /** Task 36 — server-authoritative soiled-pants flag; slows the walk to 70% until a bath. */
  soiled?: boolean;
  /** One of `BELLY`. */
  belly?: number;
  connected: boolean;
  inEvent: boolean;
  isDrivingTractor?: boolean;
  tractorTier?: number;
  tractorMode?: string;
}

type Callbacks = {
  onChange: (cb: () => void) => () => void;
  listen: (prop: string, cb: (v: unknown) => void) => () => void;
};

const EMOTE_ICON: Record<string, string> = {
  wave: '👋',
  laugh: '😂',
  heart: '❤️',
  shock: '😱',
  dance: '💃',
  sleep: '💤',
  angry: '💢',
  thumbs: '👍',
};

/** Task 39 — hard cap on skid decals per soiled episode: a short burst, never an endless trail. */
export const MAX_SOILED_SKID_DECALS = 2;
/** Task 46 — how long an emote bubble lingers before its fade-out dismissal. */
export const EMOTE_LINGER_MS = 3500;

/** Height of a vehicle's picture above the player's ground point, in world px. */
const VEHICLE_Y = -17 * ROAD_SCALE;

/**
 * Posture selector for the world sprite. A vehicle mount has its own seated composite, so `driving`
 * opts out entirely; a boat passenger is always seated, and on land the Ctrl toggle decides.
 */
export function seatedPosture(opts: { sitting: boolean; driving: boolean; onboard: boolean }): boolean {
  return !opts.driving && (opts.sitting || opts.onboard);
}

/** A soft shadow of a person, shown for the moment before the real one is drawn. */
function ensureSilhouette(scene: Phaser.Scene): string {
  const key = 'person:waiting';
  if (scene.textures?.exists(key) || typeof document === 'undefined') return key;
  const canvas = document.createElement('canvas');
  canvas.width = 78;
  canvas.height = 98;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(42, 36, 56, 0.28)';
    ctx.beginPath();
    ctx.ellipse(39, 35, 8.5, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect?.(29, 45, 20, 49, 8);
    ctx.fill();
  }
  scene.textures?.addCanvas(key, canvas);
  return key;
}

export class Avatar {
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Sprite;
  shadow: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Image;
  status: Phaser.GameObjects.Image | null = null;
  bubble: Phaser.GameObjects.Container | null = null;
  bubbleTimer: Phaser.Time.TimerEvent | null = null;
  emote: Phaser.GameObjects.Text | null = null;
  /** Task 46 — auto-dismiss timer so an emote never floats over the avatar forever. */
  emoteTimer: Phaser.Time.TimerEvent | null = null;
  /** Task 46 — the dismissal fade-out (kept so a new emote can cancel it mid-fade). */
  emoteFade: Phaser.Tweens.Tween | null = null;
  /** Task 52 — last seen weapon-tucked state; transitions swap the atlas and restore the weapon. */
  weaponsTuckedState = false;
  /** The character the player made, or a steady stand-in until they do. */
  person: PersonLook;
  /** Sheet on the sprite now, and what it was chosen for. */
  private sheet: Sheet | null = null;
  private poseId = '';
  private personId = '';
  private shownAt = 0;
  /** How far the paddle was in its stroke at the last look, 0 to 1. */
  private strokeAt = 0;
  target = { x: 0, y: 0 };
  dir = 0;
  moving = false;
  /** Seated posture: swaps the walk/idle frame for the `sit` pose in every direction. */
  sitting = false;
  /** Seated on furniture (upright chair pose) instead of squatting on the ground. */
  chair = false;
  appearance: Appearance;
  baseSpriteY = 0;
  feetOffset = 0;
  breathSeed = 0;
  dustTimer = 0;
  heldFishContainer: Phaser.GameObjects.Container | null = null;
  heldFishBackVfx: Phaser.GameObjects.Container | null = null;
  heldFishFrontVfx: Phaser.GameObjects.Container | null = null;
  heldFishSprite: Phaser.GameObjects.Image | null = null;
  heldFishBaseY = 0;
  heldFishKey: string | null = null;
  heldFishTweens: Phaser.Tweens.Tween[] = [];
  facingDependentEffects: { obj: { x: number }; baseRelX: number }[] = [];
  public isFishing = false;
  /** What the hands are doing with the rod: cast sweep, hold, bite tug or reel pull. */
  private fishingPhase: FishingPhase = 'ready';
  private afterStrike: FishingPhase = 'fight';
  /** How far the rod is drawn back for a throw, 0 to 1. */
  private fishingPower = 0;
  public heldFish: { speciesId: string; sizeCm: number } | null = null;
  backGlowContainer: Phaser.GameObjects.Container | null = null;
  backDecorContainer: Phaser.GameObjects.Container | null = null;
  backTweens: Phaser.Tweens.Tween[] = [];
  /** Effects placed in body space: one container behind the sprite, one in front of it. */
  private fxBehind: Phaser.GameObjects.Container | null = null;
  private fxFront: Phaser.GameObjects.Container | null = null;
  private bodyFx: {
    obj: { x: number; y: number };
    at: (time: number) => BodyPoint;
    front: boolean | null;
  }[] = [];
  /** Symmetric wing arcs that only make sense when both wings face the camera. */
  private flatWingFx: Phaser.GameObjects.Graphics | null = null;
  private lodTier: AvatarLodTier = 'full';
  hasWings = false;
  wingTweens: Phaser.Tweens.Tween[] = [];
  wingContainer: Phaser.GameObjects.Container | null = null;
  leftWingSprite: Phaser.GameObjects.Image | null = null;
  rightWingSprite: Phaser.GameObjects.Image | null = null;
  profileNearWingSprite: Phaser.GameObjects.Image | null = null;
  profileFarWingSprite: Phaser.GameObjects.Image | null = null;
  private currentWingDir = -1;
  flightHoverY = 0;
  flightTilt = 0;
  private flightSparkleTimer = 0;
  private walkStepTimer = 0;
  private stepFoot = false;
  boatSprite: Phaser.GameObjects.Image | null = null;
  /** The near side of the hull, over the passenger's legs. */
  private boatFront: Phaser.GameObjects.Image | null = null;
  /** What of the paddle is over the side: before the hull, or behind it when the far side is paddled on. */
  private oar: Phaser.GameObjects.Image | null = null;
  private oarSheet: Sheet | null = null;
  private baseLabelY = 0;
  private boatSeatOffsetY = 0;
  /** How far the head comes down in the pose on screen; the tag above it follows. */
  private sinkY = 0;
  private boatLights: BoatLights | null = null;
  interpolation = new MovementInterpolation();
  private hasPushedRemoteSnapshot = false;
  private lastRemoteX = 0;
  private lastRemoteY = 0;
  private lastRemoteDir = 0;
  private lastRemoteMoving = false;
  private lastRemoteSimTime = -Infinity;
  private lastSkippedSimTime = -Infinity;
  private lastSkippedReceivedAt = 0;
  vehicle = '';
  vehicleSprite: Phaser.GameObjects.Image | null = null;
  private vehicleFront: Phaser.GameObjects.Image | null = null;
  /** Tracks scale changes even when switching between two closed cars. */
  private vehicleShown = '';
  private ridingTwoWheeler = false;
  /** Ground speed last reported by the server; decides between a walk and a run. */
  speed: number = PLAYER_SPEED;
  private vehicleLights: VehicleLights | null = null;
  isDrivingTractor = false;
  tractorTier = 0;
  tractorSprite: Phaser.GameObjects.Image | null = null;
  private tractorHeadlight: Phaser.GameObjects.Image | null = null;
  private wasDrivingTractor = false;
  private lastTractorFrameKey = '';

  /** Combat stance (`X` toggle): weapon drawn → guard idle + combos enabled. */
  combat = false;
  /** Which blow of the chain comes next. */
  private combo = new ComboChain(Number.POSITIVE_INFINITY);
  /** A press after this starts the chain over. */
  private chainUntil = 0;
  private swordFx: (SwordFx | SoulFx)[] = [];
  private aura: { of: SoulId; show: Aura } | null = null;
  /** How full the gauge of their soul is, 0 to 1, where that is known. */
  soulShare = 0;
  /** How dark it is, for effects that shine. */
  private night = 0;
  /** The blow being struck, or null. */
  private action: {
    act: PersonAct;
    /** When it was asked for, and when its first picture was on screen. */
    asked: number;
    since: number;
    until: number;
    /** It has struck: a step may take over from here. */
    landed: number;
    /** From here the next blow of the chain, or a step, may take over; `free` is for a blow that starts from the guard. */
    link: number;
    free: number;
    id: number;
    seen: boolean;
    /** Past `landed`: only the way back to the guard is left. */
    over: boolean;
    /** Called once it is seen. */
    then: (() => void)[];
    /** A light shot of a bow: how far the string was pulled when it was let go, null while it is held back. */
    draw?: { charge: number | null; back: number; flown: boolean; full: number };
  } | null = null;
  /** The last press in the middle of a blow, and when it was; the blow follows on its own if that was not long ago. */
  private again: { blow: Blow; at: number } | null = null;
  /** When the next blow may follow the last one, also when a step has cut that one short. */
  private linkAt = 0;
  /** While somebody is gone and only their shadows are about. */
  private vanish: Vanish | null = null;
  /** How far the string is pulled, shown to the archer. */
  private pullBar: Phaser.GameObjects.Graphics | null = null;
  private actionCount = 0;
  /** Dancing until then (the dance emote). */
  private danceUntil = 0;

  /**
   * Task 36 — ongoing crouched "đi vệ sinh tại chỗ" channel. Non-null while the 3.0s progress bar
   * runs; finishing drops a pile, while moving/standing up mid-channel soils the pants.
   */
  poopChannel: { since: number; elapsed: number; duration: number } | null = null;
  /** Task 36 — soiled pants: brown stain sprite + 30% speed debuff until a bath. */
  soiled = false;
  private soiledStain: Phaser.GameObjects.Image | null = null;
  /** One of `BELLY`, and whether somebody else's is hard to stand next to. */
  belly: number = BELLY.calm;
  grossed = false;
  private mood: BellyMood | null = null;
  private poopBar: Phaser.GameObjects.Graphics | null = null;

  constructor(
    private scene: Phaser.Scene,
    public userId: string,
    name: string,
    appearance: Appearance,
    x: number,
    y: number,
    readonly isSelf: boolean,
  ) {
    this.appearance = appearance;
    this.isFishing = Boolean(appearance.isFishing);
    this.heldFish = appearance.heldFish ?? null;
    this.person = lookOf(appearance, userId);
    this.personId = personKey(this.person);
    this.feetOffset = 2 * PERSON_ANCHOR;
    ensureSharedAvatarVfxTextures(scene);
    this.shadow = scene.add.image(0, 0, 'vfx:avatar_shadow');
    this.baseSpriteY = -this.feetOffset / 2 - 3;
    this.baseLabelY = nameplateAnchor().restLabelY;
    this.breathSeed = Math.random() * 100;
    this.sprite = scene.add.sprite(0, this.baseSpriteY, ensureSilhouette(scene));
    const safeName = sanitizeCanvasText(name, 32) || 'Cư dân';
    this.label = createNameTag(scene, safeName, isSelf ? 'self' : 'peer', this.baseLabelY);
    // The cave is seen from further away than the town.
    if (scene.scene.key === 'cave') this.label.setScale(this.label.scale * 1.5);
    this.container = scene.add.container(x, y, [this.shadow, this.sprite, this.label]);
    this.container.setSize(28, 56);
    this.container.setDepth(y);
    this.sprite.setInteractive({ useHandCursor: !isSelf, pixelPerfect: false });
    if (!isSelf) {
      onPrimaryPointerDown(this.sprite, () => useUi.getState().inspect(userId));
    }
    this.target = { x, y };
    this.updateHeldFish();
    this.updateEquippedBackEffect();
    this.updateAnim(true);
  }

  pushRemoteSnapshot(x: number, y: number, dir: number, moving: boolean, time: number, receivedAt: number) {
    if (time <= this.lastRemoteSimTime) return;
    // Skip redundant stationary snapshots for idle peers while keeping the first settle snapshot
    // and bridging the latest skipped tick when movement resumes so interpolation stays jump-free.
    if (
      this.hasPushedRemoteSnapshot &&
      !moving &&
      !this.lastRemoteMoving &&
      x === this.lastRemoteX &&
      y === this.lastRemoteY &&
      dir === this.lastRemoteDir
    ) {
      if (time > this.lastSkippedSimTime) {
        this.lastSkippedSimTime = time;
        this.lastSkippedReceivedAt = receivedAt;
      }
      return;
    }
    if (this.lastSkippedSimTime > this.lastRemoteSimTime && this.lastSkippedSimTime < time) {
      this.interpolation.push(
        {
          x: this.lastRemoteX,
          y: this.lastRemoteY,
          dir: this.lastRemoteDir,
          moving: false,
          time: this.lastSkippedSimTime,
        },
        this.lastSkippedReceivedAt,
      );
    }
    this.lastSkippedSimTime = -Infinity;
    this.hasPushedRemoteSnapshot = true;
    this.lastRemoteX = x;
    this.lastRemoteY = y;
    this.lastRemoteDir = dir;
    this.lastRemoteMoving = moving;
    this.lastRemoteSimTime = time;
    this.interpolation.push({ x, y, dir, moving, time }, receivedAt);
  }

  /**
   * Task 52 — true in every state where the avatar must present zero weapons: fishing (the rod
   * owns both hands), boating, sitting (toilet visit or Ctrl-squat, which also covers the poop
   * channel) and driving. Leaving any of them flips this back and the carried weapon returns.
   */
  private weaponsTucked(): boolean {
    return Boolean(this.sitting || this.poopChannel || this.vehicle || this.boatSprite || this.isFishing);
  }

  /** Container-local Y of the crown of the head for the current renderer. */
  private get headTopY() {
    return nameplateAnchor().headTopY;
  }

  /** Nameplate Y with no trophy held, i.e. NAMEPLATE_GAP above the crown of the head. */
  private restLabelY() {
    return nameplateAnchor().restLabelY;
  }

  private placeLabel() {
    this.label.setY(this.tagY);
  }

  clearHeldFishEffects() {
    for (const t of this.heldFishTweens) {
      t.stop();
      t.remove();
    }
    this.heldFishTweens = [];
    this.facingDependentEffects = [];
    this.heldFishBackVfx = null;
    this.heldFishFrontVfx = null;
  }

  clearBackEffects() {
    for (const t of this.backTweens) {
      t.stop();
      t.remove();
    }
    this.backTweens = [];
    for (const t of this.wingTweens) {
      t.stop();
      t.remove();
    }
    this.wingTweens = [];
    this.bodyFx = [];
    this.flatWingFx = null;
    this.fxBehind?.destroy();
    this.fxFront?.destroy();
    this.fxBehind = null;
    this.fxFront = null;
    this.hasWings = false;
    this.currentWingDir = -1;
    this.leftWingSprite = null;
    this.rightWingSprite = null;
    this.profileNearWingSprite = null;
    this.profileFarWingSprite = null;
    this.wingContainer = null;
    this.shadow?.setScale?.(1, 1);
    this.shadow?.setAlpha?.(1);
    this.sprite.y = this.baseSpriteY;
    this.backDecorContainer = null;
    this.sprite.setRotation?.(0);
    this.flightHoverY = 0;
    this.flightTilt = 0;
    this.flightSparkleTimer = 0;
    this.walkStepTimer = 0;
    if (this.backGlowContainer) {
      this.backGlowContainer.destroy();
      this.backGlowContainer = null;
    }
  }

  /**
   * Switches avatar detail tier without losing sprite, outfit, wings silhouette,
   * vehicle, nameplate, or chat bubbles. Pauses non-visible tweens to cut CPU/GPU load in crowds.
   */
  setLod(tier: AvatarLodTier) {
    if (this.lodTier === tier) return;
    const prev = this.lodTier;
    this.lodTier = tier;

    const pauseAll = (list: Phaser.Tweens.Tween[], paused: boolean) => {
      for (let i = 0; i < list.length; i++) {
        const tw = list[i]!;
        if (paused) tw.pause?.();
        else tw.resume?.();
      }
    };

    if (tier === 'offscreen') {
      this.container.setVisible(false);
      this.vehicleLights?.hide();
      this.tractorHeadlight?.setVisible(false);
      this.boatLights?.hide();
      pauseAll(this.wingTweens, true);
      pauseAll(this.backTweens, true);
      pauseAll(this.heldFishTweens, true);
      return;
    }

    if (prev === 'offscreen') {
      this.container.setVisible(true);
    }

    if (tier === 'lite') {
      // Keep avatar, wings silhouette, vehicle, boat, nameplate & bubbles crisp; mute secondary glow/mote tweens.
      this.backDecorContainer?.setVisible(false);
      this.heldFishBackVfx?.setVisible(false);
      this.heldFishFrontVfx?.setVisible(false);
      pauseAll(this.wingTweens, false);
      pauseAll(this.backTweens, true);
      pauseAll(this.heldFishTweens, true);
    } else {
      this.backDecorContainer?.setVisible(true);
      this.heldFishBackVfx?.setVisible(true);
      this.heldFishFrontVfx?.setVisible(true);
      pauseAll(this.wingTweens, false);
      pauseAll(this.backTweens, false);
      pauseAll(this.heldFishTweens, false);
    }
  }

  updateHeldFish() {
    const held = this.heldFish || this.appearance.heldFish;
    // The hand on a big fish is drawn, so a new skin tone redraws it.
    const currentKey = held ? `${held.speciesId}:${held.sizeCm}:${this.person.colors.skin ?? ''}` : null;
    if (this.heldFishKey === currentKey) return;
    this.heldFishKey = currentKey;

    this.clearHeldFishEffects();

    if (!held) {
      this.heldFish = null;
      if (this.heldFishContainer) {
        this.heldFishContainer.destroy();
        this.heldFishContainer = null;
        this.heldFishSprite = null;
      }
      this.baseLabelY = this.restLabelY();
      this.placeLabel();

      return;
    }
    this.heldFish = held;

    const { speciesId, sizeCm } = held;
    const texKey = ensureFishTexture(this.scene, speciesId);
    const { baseWidth, baseHeight } = fishRenderDimensions(speciesId);
    const aspect = baseHeight / baseWidth;

    // Display width: smoothly scaled based on sizeCm so small fish is ~32px and colossal whale is ~128px
    const targetW = Math.max(32, Math.min(128, Math.round(24 + Math.pow(sizeCm, 0.64) * 1.45)));
    const targetH = Math.round(targetW * aspect);

    if (!this.heldFishContainer) {
      this.heldFishContainer = this.scene.add.container(0, 0);
      this.container.add(this.heldFishContainer);
    }
    this.heldFishContainer.removeAll(true);

    const sp = getSpeciesData(speciesId);
    const rarity = sp?.rarity ?? 'common';
    const reducedMotion = useUi.getState().reducedMotion;
    const hasBatchedVfx = ensureSharedAvatarVfxTextures(this.scene);

    const backVfx = this.scene.add.container(0, 0);
    this.heldFishBackVfx = backVfx;
    this.heldFishContainer.add(backVfx);

    const addAuraGlowLayer = (
      parent: Phaser.GameObjects.Container,
      w: number,
      h: number,
      color: number,
      alpha: number,
    ) => {
      if (hasBatchedVfx) {
        const img = this.scene.add.image(0, 0, 'vfx:aura_glow');
        img.setTint(color);
        img.setAlpha(alpha);
        img.setScale(w / 64, h / 64);
        parent.add(img);
        return img;
      }
      const g = this.scene.add.graphics();
      g.fillStyle(color, alpha);
      g.fillEllipse(0, 0, w, h);
      parent.add(g);
      return g;
    };

    const addAuraRingLayer = (
      parent: Phaser.GameObjects.Container,
      w: number,
      h: number,
      color: number,
      alpha: number,
    ) => {
      if (hasBatchedVfx) {
        const img = this.scene.add.image(0, 0, 'vfx:aura_ring');
        img.setTint(color);
        img.setAlpha(alpha);
        img.setScale(w / 52, h / 52);
        parent.add(img);
        return img;
      }
      const g = this.scene.add.graphics();
      g.lineStyle(2, color, alpha);
      g.strokeEllipse(0, 0, w, h);
      parent.add(g);
      return g;
    };

    // --- 1. BACKDROP AURA (Rendered BEHIND the fish sprite using shared batched textures) ---
    if (rarity === 'eternal') {
      const aura = this.scene.add.container(0, 0);
      addAuraGlowLayer(aura, targetW * 1.65, targetH * 1.75, 0x581c87, 0.52);
      addAuraGlowLayer(aura, targetW * 1.32, targetH * 1.42, 0xe879f9, 0.42);
      backVfx.add(aura);

      const astralRing = this.scene.add.container(0, 0);
      addAuraRingLayer(astralRing, targetW * 1.48, targetH * 1.54, 0xfde047, 0.82);
      addAuraRingLayer(astralRing, targetW * 1.68, targetH * 1.24, 0x67e8f9, 0.65);
      backVfx.add(astralRing);

      if (!reducedMotion) {
        this.heldFishTweens.push(
          this.scene.tweens.add({
            targets: aura,
            scaleX: 1.14,
            scaleY: 1.14,
            alpha: 0.85,
            yoyo: true,
            repeat: -1,
            duration: 1100,
            ease: 'Sine.easeInOut',
          }),
          this.scene.tweens.add({
            targets: astralRing,
            angle: 360,
            repeat: -1,
            duration: 7200,
            ease: 'Linear',
          }),
        );
      }
    } else if (rarity === 'divine') {
      const aura = this.scene.add.container(0, 0);
      addAuraGlowLayer(aura, targetW * 1.58, targetH * 1.68, 0xfef08a, 0.44);
      addAuraGlowLayer(aura, targetW * 1.26, targetH * 1.36, 0xf8fafc, 0.54);
      backVfx.add(aura);

      const halo = this.scene.add.container(0, 0);
      addAuraRingLayer(halo, targetW * 1.42, targetH * 1.48, 0xfde68a, 0.85);
      addAuraRingLayer(halo, targetW * 1.6, targetH * 1.2, 0x38bdf8, 0.6);
      backVfx.add(halo);

      if (!reducedMotion) {
        this.heldFishTweens.push(
          this.scene.tweens.add({
            targets: halo,
            alpha: 0.52,
            yoyo: true,
            repeat: -1,
            duration: 1250,
            ease: 'Sine.easeInOut',
          }),
        );
      }
    } else if (rarity === 'sovereign' || rarity === 'defiant') {
      const color = rarity === 'sovereign' ? 0x67e8f9 : 0xfb7185;
      const accent = rarity === 'sovereign' ? 0xc4b5fd : 0xfde68a;
      const halo = this.scene.add.container(0, 0);
      addAuraRingLayer(halo, targetW * 1.36, targetH * 1.5, color, 0.65);
      addAuraRingLayer(halo, targetW * 1.56, targetH * 1.18, accent, 0.5);
      backVfx.add(halo);
      if (!reducedMotion) {
        this.heldFishTweens.push(
          this.scene.tweens.add({
            targets: halo,
            alpha: 0.5,
            yoyo: true,
            repeat: -1,
            duration: 1400,
            ease: 'Sine.easeInOut',
          }),
        );
      }
    } else if (rarity === 'legendary') {
      // Golden Celestial Sunburst Corona
      const aura = this.scene.add.container(0, 0);
      addAuraGlowLayer(aura, targetW * 1.6, targetH * 1.7, 0xd97706, 0.44);
      addAuraGlowLayer(aura, targetW * 1.3, targetH * 1.4, 0xf59e0b, 0.56);
      addAuraGlowLayer(aura, targetW * 1.05, targetH * 1.15, 0xfde047, 0.65);
      backVfx.add(aura);

      const rayLen = Math.max(targetW, targetH) * 0.72;
      let sunburst: Phaser.GameObjects.Image | Phaser.GameObjects.Graphics;
      if (hasBatchedVfx && this.scene.textures.exists('vfx:sunburst_rays')) {
        const img = this.scene.add.image(0, 0, 'vfx:sunburst_rays');
        img.setTint(0xfef08a);
        img.setAlpha(0.7);
        img.setScale((rayLen * 2) / 60, (rayLen * 2 * (targetH / targetW)) / 60);
        sunburst = img;
      } else {
        const g = this.scene.add.graphics();
        const rays = 8;
        g.lineStyle(2, 0xfef08a, 0.65);
        for (let i = 0; i < rays; i++) {
          const ang = (i / rays) * Math.PI * 2;
          g.lineBetween(0, 0, Math.cos(ang) * rayLen, Math.sin(ang) * rayLen * (targetH / targetW));
        }
        sunburst = g;
      }
      backVfx.add(sunburst);

      if (!reducedMotion) {
        this.heldFishTweens.push(
          this.scene.tweens.add({
            targets: aura,
            scaleX: 1.12,
            scaleY: 1.12,
            alpha: 0.82,
            yoyo: true,
            repeat: -1,
            duration: 1000,
            ease: 'Sine.easeInOut',
          }),
          this.scene.tweens.add({
            targets: sunburst,
            angle: 360,
            repeat: -1,
            duration: 8000,
            ease: 'Linear',
          }),
        );
      }
    } else if (rarity === 'epic') {
      // Cosmic Nebula Amethyst / Cyan Aura
      const aura = this.scene.add.container(0, 0);
      addAuraGlowLayer(aura, targetW * 1.5, targetH * 1.6, 0x6b21a8, 0.42);
      addAuraGlowLayer(aura, targetW * 1.25, targetH * 1.35, 0xa855f7, 0.54);
      addAuraGlowLayer(aura, targetW * 1.05, targetH * 1.15, 0xe879f9, 0.6);
      backVfx.add(aura);

      const ring = addAuraRingLayer(backVfx, targetW * 1.22, targetH * 1.28, 0x38bdf8, 0.6);

      if (!reducedMotion) {
        this.heldFishTweens.push(
          this.scene.tweens.add({
            targets: aura,
            scaleX: 1.14,
            scaleY: 1.14,
            alpha: 0.8,
            yoyo: true,
            repeat: -1,
            duration: 1100,
            ease: 'Sine.easeInOut',
          }),
          this.scene.tweens.add({
            targets: ring,
            angle: 360,
            repeat: -1,
            duration: 6500,
            ease: 'Linear',
          }),
        );
      }
    } else if (rarity === 'rare') {
      // Shimmering Sapphire Aqua Aura
      const aura = this.scene.add.container(0, 0);
      addAuraGlowLayer(aura, targetW * 1.38, targetH * 1.48, 0x0369a1, 0.4);
      addAuraGlowLayer(aura, targetW * 1.15, targetH * 1.25, 0x0284c7, 0.5);
      addAuraGlowLayer(aura, targetW * 0.95, targetH * 1.05, 0x38bdf8, 0.58);
      backVfx.add(aura);

      if (!reducedMotion) {
        this.heldFishTweens.push(
          this.scene.tweens.add({
            targets: aura,
            scaleX: 1.1,
            scaleY: 1.1,
            alpha: 0.72,
            yoyo: true,
            repeat: -1,
            duration: 1200,
            ease: 'Sine.easeInOut',
          }),
        );
      }
    }

    // --- 2. HELD FISH SPRITE ---
    this.heldFishSprite = this.scene.add.image(0, 0, texKey);
    this.heldFishSprite.setDisplaySize(targetW, targetH);
    this.heldFishContainer.add(this.heldFishSprite);

    const frontVfx = this.scene.add.container(0, 0);
    this.heldFishFrontVfx = frontVfx;
    this.heldFishContainer.add(frontVfx);

    // --- 3. FOREGROUND PARTICLES & SPARKLING STARS (Batched via shared texture) ---
    const addSparkleStar = (relX: number, relY: number, color: number, size: number, delayMs: number) => {
      const initialX = this.dir === 1 ? -relX : relX;
      let spk: Phaser.GameObjects.Image | Phaser.GameObjects.Graphics;
      const baseScale = hasBatchedVfx ? size / STAR_SIZE : 1;
      if (hasBatchedVfx) {
        const img = this.scene.add.image(initialX, relY, 'vfx:sparkle_star');
        img.setBlendMode(Phaser.BlendModes.ADD);
        img.setTint(color);
        img.setScale(baseScale);
        spk = img;
      } else {
        const g = this.scene.add.graphics();
        g.x = initialX;
        g.y = relY;
        g.fillStyle(color, 1);
        g.beginPath();
        g.moveTo(0, -size);
        g.lineTo(size * 0.35, -size * 0.35);
        g.lineTo(size, 0);
        g.lineTo(size * 0.35, size * 0.35);
        g.lineTo(0, size);
        g.lineTo(-size * 0.35, size * 0.35);
        g.lineTo(-size, 0);
        g.lineTo(-size * 0.35, -size * 0.35);
        g.closePath();
        g.fillPath();
        g.fillStyle(0xffffff, 0.95);
        g.fillRect(-0.75, -0.75, 1.5, 1.5);
        spk = g;
      }

      frontVfx.add(spk);
      this.facingDependentEffects.push({ obj: spk, baseRelX: relX });

      if (!reducedMotion) {
        spk.setScale(0.2 * baseScale);
        spk.setAlpha(0);
        const tw = this.scene.tweens.add({
          targets: spk,
          scaleX: 1.25 * baseScale,
          scaleY: 1.25 * baseScale,
          alpha: 1,
          y: relY - 4,
          yoyo: true,
          repeat: -1,
          duration: 650 + (delayMs % 400),
          delay: delayMs,
          ease: 'Sine.easeInOut',
        });
        this.heldFishTweens.push(tw);
      }
    };

    const addGlowingBeacon = (relX: number, relY: number, outerColor: number, radiusPx: number) => {
      const startX = this.dir === 1 ? -relX : relX;
      const beacon = this.scene.add.container(startX, relY);
      if (hasBatchedVfx) {
        const glow = this.scene.add.image(0, 0, 'vfx:aura_glow');
        glow.setBlendMode(Phaser.BlendModes.ADD);
        glow.setTint(outerColor);
        glow.setAlpha(0.85);
        glow.setScale((radiusPx * 2.2) / 64);
        const core = this.scene.add.image(0, 0, 'vfx:glow_mote');
        core.setBlendMode(Phaser.BlendModes.ADD);
        core.setTint(0xffffff);
        core.setScale(Math.max(0.75, radiusPx / 5));
        beacon.add([glow, core]);
      } else {
        const g = this.scene.add.graphics();
        g.fillStyle(outerColor, 0.85);
        g.fillCircle(0, 0, radiusPx);
        g.fillStyle(0xffffff, 1);
        g.fillCircle(0, 0, Math.max(1.5, radiusPx * 0.45));
        beacon.add(g);
      }
      frontVfx.add(beacon);
      this.facingDependentEffects.push({ obj: beacon, baseRelX: relX });
      return beacon;
    };

    if (rarity === 'eternal' || rarity === 'divine') {
      const primary = rarity === 'eternal' ? 0xe879f9 : 0xfef08a;
      const accent = rarity === 'eternal' ? 0xfde047 : 0x38bdf8;
      const count = rarity === 'eternal' ? 16 : 14;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2;
        addSparkleStar(
          Math.cos(angle) * targetW * 0.56,
          Math.sin(angle) * targetH * 0.6,
          i % 3 === 0 ? 0xffffff : i % 2 === 0 ? primary : accent,
          rarity === 'eternal' ? 5.2 : 4.8,
          i * 130,
        );
      }
    } else if (rarity === 'sovereign' || rarity === 'defiant') {
      const color = rarity === 'sovereign' ? 0x67e8f9 : 0xfb7185;
      const count = rarity === 'sovereign' ? 12 : 6;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2;
        addSparkleStar(
          Math.cos(angle) * targetW * 0.53,
          Math.sin(angle) * targetH * 0.57,
          i % 3 === 0 ? 0xffffff : color,
          rarity === 'sovereign' ? 4.5 : 3.5,
          i * 160,
        );
      }
    } else if (rarity === 'legendary') {
      // 10 Golden Starlight Particles
      addSparkleStar(-targetW * 0.4, -targetH * 0.32, 0xfde047, 4.5, 0);
      addSparkleStar(targetW * 0.38, -targetH * 0.3, 0xffffff, 5, 150);
      addSparkleStar(0, -targetH * 0.44, 0xfbbf24, 4.5, 300);
      addSparkleStar(-targetW * 0.22, targetH * 0.32, 0xfef08a, 3.5, 450);
      addSparkleStar(targetW * 0.28, targetH * 0.3, 0xffffff, 4, 600);
      addSparkleStar(targetW * 0.44, 0, 0xfde047, 4, 750);
      addSparkleStar(-targetW * 0.44, 0, 0xfbbf24, 4, 900);
      addSparkleStar(targetW * 0.15, -targetH * 0.36, 0xffffff, 3.5, 1050);
      addSparkleStar(-targetW * 0.15, targetH * 0.36, 0xfef08a, 3.5, 1200);
      addSparkleStar(0, targetH * 0.4, 0xfde047, 4, 1350);
    } else if (rarity === 'epic') {
      // 7 Prismatic Diamond Stars
      addSparkleStar(-targetW * 0.38, -targetH * 0.3, 0xc084fc, 4, 0);
      addSparkleStar(targetW * 0.38, -targetH * 0.28, 0x38bdf8, 4.5, 180);
      addSparkleStar(0, -targetH * 0.42, 0xffffff, 4.5, 360);
      addSparkleStar(targetW * 0.24, targetH * 0.32, 0xe879f9, 3.5, 540);
      addSparkleStar(-targetW * 0.28, targetH * 0.28, 0x38bdf8, 3.5, 720);
      addSparkleStar(targetW * 0.42, 0, 0xf472b6, 3.5, 900);
      addSparkleStar(-targetW * 0.15, -targetH * 0.36, 0xffffff, 3, 1080);
    } else if (rarity === 'rare') {
      // 4 Shimmering Aqua Stars
      addSparkleStar(-targetW * 0.32, -targetH * 0.3, 0x38bdf8, 3.5, 0);
      addSparkleStar(targetW * 0.35, -targetH * 0.25, 0xffffff, 4, 250);
      addSparkleStar(targetW * 0.1, targetH * 0.32, 0x7dd3fc, 3, 500);
      addSparkleStar(-targetW * 0.25, targetH * 0.28, 0x38bdf8, 3.5, 750);
    } else {
      // Fresh water droplets for common/uncommon
      addSparkleStar(-targetW * 0.25, -targetH * 0.2, 0x38bdf8, 2, 0);
      addSparkleStar(targetW * 0.25, targetH * 0.2, 0xffffff, 2, 400);
    }

    // --- 4. SPECIES-SPECIFIC UNIQUE EFFECTS (Batched shared textures) ---
    if (speciesId === 'narwhal') {
      // Cá Kỳ Lân Bắt Sóng Wi-Fi: Expanding concentric Wi-Fi wave pulses from horn!
      const hornBaseX = targetW * 0.44;
      const hornBaseY = -targetH * 0.08;
      const baseWaveScale = hasBatchedVfx ? 14 / 52 : 1;

      for (let w = 0; w < 3; w++) {
        const startX = this.dir === 1 ? -hornBaseX : hornBaseX;
        let wave: Phaser.GameObjects.Image | Phaser.GameObjects.Graphics;
        if (hasBatchedVfx) {
          const img = this.scene.add.image(startX, hornBaseY, 'vfx:aura_ring');
          img.setBlendMode(Phaser.BlendModes.ADD);
          img.setTint(0x38bdf8);
          img.setAlpha(0.95);
          img.setScale(baseWaveScale);
          wave = img;
        } else {
          const g = this.scene.add.graphics();
          g.x = startX;
          g.y = hornBaseY;
          g.lineStyle(2.5, 0x38bdf8, 0.95);
          g.strokeCircle(0, 0, 7);
          wave = g;
        }
        frontVfx.add(wave);
        this.facingDependentEffects.push({ obj: wave, baseRelX: hornBaseX });

        if (!reducedMotion) {
          wave.setScale(0.25 * baseWaveScale);
          wave.setAlpha(0.95);
          const tw = this.scene.tweens.add({
            targets: wave,
            scaleX: 2.8 * baseWaveScale,
            scaleY: 2.8 * baseWaveScale,
            alpha: 0,
            repeat: -1,
            duration: 1500,
            delay: w * 480,
            ease: 'Cubic.easeOut',
          });
          this.heldFishTweens.push(tw);
        }
      }

      // Horn tip glowing beacon
      const beacon = addGlowingBeacon(hornBaseX, hornBaseY, 0x38bdf8, 4);
      if (!reducedMotion) {
        const beaconTw = this.scene.tweens.add({
          targets: beacon,
          scaleX: 1.5,
          scaleY: 1.5,
          alpha: 0.5,
          yoyo: true,
          repeat: -1,
          duration: 400,
          ease: 'Sine.easeInOut',
        });
        this.heldFishTweens.push(beaconTw);
      }
    } else if (speciesId === 'anglerfish') {
      // Cá Lồng Đèn: Glowing pulsing deep-sea lantern beacon
      const bulbBaseX = targetW * 0.28;
      const bulbBaseY = -targetH * 0.44;
      const lantern = addGlowingBeacon(bulbBaseX, bulbBaseY, 0xfde047, 9);

      if (!reducedMotion) {
        const lanternTw = this.scene.tweens.add({
          targets: lantern,
          scaleX: 1.6,
          scaleY: 1.6,
          alpha: 0.6,
          yoyo: true,
          repeat: -1,
          duration: 600,
          ease: 'Sine.easeInOut',
        });
        this.heldFishTweens.push(lanternTw);
      }
    } else if (speciesId === 'electric_catfish' || speciesId === 'electric_eel') {
      // Crackling high-voltage lightning sparks
      const sparks = this.scene.add.container(0, 0);
      if (hasBatchedVfx) {
        const arcA = this.scene.add.image(-targetW * 0.03, -targetH * 0.17, 'vfx:sparkle_star');
        arcA.setBlendMode(Phaser.BlendModes.ADD);
        arcA.setTint(0xfef08a);
        arcA.setScale((targetW * 0.45) / 14, 0.32);
        arcA.setRotation(0.08);
        const arcB = this.scene.add.image(targetW * 0.03, targetH * 0.17, 'vfx:sparkle_star');
        arcB.setBlendMode(Phaser.BlendModes.ADD);
        arcB.setTint(0x38bdf8);
        arcB.setScale((targetW * 0.45) / 14, 0.32);
        arcB.setRotation(-0.08);
        sparks.add([arcA, arcB]);
      } else {
        const g = this.scene.add.graphics();
        g.lineStyle(1.5, 0xfef08a, 0.9);
        g.lineBetween(-targetW * 0.25, -targetH * 0.2, targetW * 0.2, -targetH * 0.15);
        g.lineStyle(1.5, 0x38bdf8, 0.9);
        g.lineBetween(-targetW * 0.2, targetH * 0.2, targetW * 0.25, targetH * 0.15);
        sparks.add(g);
      }
      frontVfx.add(sparks);

      if (!reducedMotion) {
        this.heldFishTweens.push(
          this.scene.tweens.add({
            targets: sparks,
            alpha: 0.2,
            yoyo: true,
            repeat: -1,
            duration: 120,
            ease: 'Stepped',
          }),
        );
      }
    } else if (speciesId === 'rubber_duck_leviathan') {
      // Crown jewels sparkles atop giant duck head
      const crownX = targetW * 0.32;
      const crownY = -targetH * 0.42;
      const crownGlow = addGlowingBeacon(crownX, crownY, 0xf59e0b, 5);

      if (!reducedMotion) {
        this.heldFishTweens.push(
          this.scene.tweens.add({
            targets: crownGlow,
            scaleX: 1.5,
            scaleY: 1.5,
            alpha: 0.5,
            yoyo: true,
            repeat: -1,
            duration: 500,
            ease: 'Sine.easeInOut',
          }),
        );
      }
    }

    if (this.lodTier === 'lite' || this.lodTier === 'offscreen') {
      backVfx.setVisible(false);
      frontVfx.setVisible(false);
      for (let i = 0; i < this.heldFishTweens.length; i++) {
        this.heldFishTweens[i]!.pause?.();
      }
    }

    // Whatever the size, both hands hold it overhead, so it never hides who caught it.
    this.applyOverheadTrophyPose(targetW, targetH);

    this.updateHeldFishFacing();
  }

  /**
   * "Hai tay đưa lên cao, cá ở trên": the trophy pose used for every catch that is not carried on
   * the shoulder. Task 56 — the avatar body itself swaps to the pack's authentic `emote` V-raise
   * pose (see `updateTrophyPose`), so the fish is hoisted overhead by real pack pixel-arms instead
   * of procedural stick quads. The nameplate then hangs above the fish (and its aura).
   */
  private applyOverheadTrophyPose(targetW: number, targetH: number) {
    const baseY = heldFishY(this.person.build, targetH);
    this.heldFishBaseY = baseY;
    this.heldFishSprite?.setPosition(0, 0);
    this.heldFishContainer?.setY(baseY + this.boatSeatOffsetY);
    this.updateAnim(true);

    this.baseLabelY = trophyLabelY(baseY, targetH);
    this.placeLabel();
  }

  /** True while the avatar should hold the overhead trophy pose for a raised fish. */
  private holdsOverheadTrophy(): boolean {
    const held = this.heldFish ?? this.appearance.heldFish;
    // Fishing owns the sprite before any fish does.
    return Boolean(held && !this.isFishing && !this.appearance.isFishing);
  }

  updateHeldFishFacing() {
    if (!this.heldFishSprite) return;
    const isFlipped = this.dir === 1;
    this.heldFishSprite.setFlipX(isFlipped);

    for (const fx of this.facingDependentEffects) {
      fx.obj.x = isFlipped ? -fx.baseRelX : fx.baseRelX;
    }

    if (this.heldFishContainer) {
      if (this.dir === 3) {
        this.container.sendToBack(this.heldFishContainer);
        this.container.sendToBack(this.shadow);
      } else {
        this.container.bringToTop(this.heldFishContainer);
        this.container.bringToTop(this.label);
      }
    }
  }

  /** Height of worn effects in the saddle. */
  private riderFxY(): number {
    return -24 * ROAD_SCALE;
  }

  updateBackFacing() {
    const isLeft = this.dir === 1;
    const isRight = this.dir === 2;

    if (!this.backGlowContainer) return;
    const def = vehicleById(this.vehicle);
    const driving =
      Boolean(this.vehicle) && (this.scene.scene.key === 'town' || this.scene.scene.key === 'farm');
    const riding = driving && def?.mounting.hideAvatar === false;

    const relX = riding ? (isLeft ? 9 : isRight ? -9 : 0) : isLeft ? 10 : isRight ? -10 : 0;
    const relY = riding ? this.riderFxY() : this.sprite ? this.sprite.y + 4 : this.baseSpriteY + 4;
    this.backGlowContainer.setPosition(relX, relY);

    if (this.flatWingFx) this.flatWingFx.visible = !isLeft && !isRight;

    // Dynamic wing flap sprites and animations based on facing direction
    const rawBack = this.appearance.back;
    const backKind = rawBack ? rawBack.split(':')[0] : null;
    if (this.hasWings && this.wingContainer && backKind) {
      if (this.currentWingDir !== this.dir) {
        this.currentWingDir = this.dir;
        for (const t of this.wingTweens) {
          t.stop();
          t.remove();
        }
        this.wingTweens = [];
        this.wingContainer.removeAll(true);
        this.leftWingSprite = null;
        this.rightWingSprite = null;
        this.profileNearWingSprite = null;
        this.profileFarWingSprite = null;

        const flap = WING_FLAP_CONFIG[backKind] ?? WING_FLAP_CONFIG.wings_angel!;
        const reducedMotion = useUi.getState().reducedMotion;

        if (this.dir === 0 || this.dir === 3) {
          // Front or Back: Symmetrical dual wings spreading from shoulders (nicely balanced scale)
          const frontTex = ensureWingTexture(this.scene, backKind, 'front');
          const baseScale = 1.15;
          this.leftWingSprite = this.scene.add.image(-4, -6, frontTex);
          this.leftWingSprite.setOrigin(0.88, 0.46);
          this.leftWingSprite.setScale(baseScale);
          this.rightWingSprite = this.scene.add.image(4, -6, frontTex);
          this.rightWingSprite.setFlipX(true);
          this.rightWingSprite.setOrigin(0.12, 0.46);
          this.rightWingSprite.setScale(baseScale);
          this.wingContainer.add([this.leftWingSprite, this.rightWingSprite]);

          if (!reducedMotion) {
            const twL = this.scene.tweens.add({
              targets: this.leftWingSprite,
              angle: -flap.maxAngle,
              scaleX: baseScale * flap.scaleXCompress,
              scaleY: baseScale * flap.scaleYStretch,
              yoyo: true,
              repeat: -1,
              duration: flap.duration,
              ease: flap.ease,
            });
            const twR = this.scene.tweens.add({
              targets: this.rightWingSprite,
              angle: flap.maxAngle,
              scaleX: baseScale * flap.scaleXCompress,
              scaleY: baseScale * flap.scaleYStretch,
              yoyo: true,
              repeat: -1,
              duration: flap.duration,
              ease: flap.ease,
            });
            this.wingTweens.push(twL, twR);
          }
        } else {
          // Side Profile: Aerodynamic swept-back wings with 3D far/near offset (nicely balanced scale)
          const profileTex = ensureWingTexture(this.scene, backKind, 'profile');
          const profileBaseScale = 1.1;
          this.profileFarWingSprite = this.scene.add.image(isLeft ? 6 : -6, -8, profileTex);
          this.profileFarWingSprite.setOrigin(isLeft ? 0.12 : 0.88, 0.46);
          if (!isLeft) this.profileFarWingSprite.setFlipX(true);
          this.profileFarWingSprite.setScale(profileBaseScale * 0.88);
          this.profileFarWingSprite.setAlpha(0.72);

          this.profileNearWingSprite = this.scene.add.image(isLeft ? 3 : -3, -5, profileTex);
          this.profileNearWingSprite.setOrigin(isLeft ? 0.12 : 0.88, 0.46);
          if (!isLeft) this.profileNearWingSprite.setFlipX(true);
          this.profileNearWingSprite.setScale(profileBaseScale);

          this.wingContainer.add([this.profileFarWingSprite, this.profileNearWingSprite]);

          if (!reducedMotion) {
            const twNear = this.scene.tweens.add({
              targets: this.profileNearWingSprite,
              angle: isLeft ? -flap.maxAngle * 0.75 : flap.maxAngle * 0.75,
              scaleY: profileBaseScale * flap.scaleYStretch,
              yoyo: true,
              repeat: -1,
              duration: flap.duration,
              ease: flap.ease,
            });
            const twFar = this.scene.tweens.add({
              targets: this.profileFarWingSprite,
              angle: isLeft ? -flap.maxAngle * 0.6 : flap.maxAngle * 0.6,
              scaleY: profileBaseScale * 0.88 * 1.08,
              delay: 50,
              yoyo: true,
              repeat: -1,
              duration: flap.duration,
              ease: flap.ease,
            });
            this.wingTweens.push(twNear, twFar);
          }
        }
      }

      const timeScale = this.moving ? 1.6 : 1.0;
      for (const tw of this.wingTweens) {
        tw.setTimeScale(timeScale);
      }
    }

    if (this.dir === 3) {
      this.container.bringToTop(this.backGlowContainer);
    } else {
      this.container.sendToBack(this.backGlowContainer);
    }
    if (this.fxBehind) this.container.sendToBack(this.fxBehind);
    if (this.fxFront) this.container.bringToTop(this.fxFront);
    this.container.sendToBack(this.shadow);
    if (this.dir === 3 || this.fxFront) {
      if (this.status) this.container.bringToTop(this.status);
      if (this.bubble) this.container.bringToTop(this.bubble);
      if (this.emote) this.container.bringToTop(this.emote);
      this.container.bringToTop(this.label);
    }
    this.placeBodyFx();
  }

  /** Registers an effect at a body-space point; {@link placeBodyFx} owns its x/y from now on. */
  private attachBodyFx(
    obj: Phaser.GameObjects.Graphics | Phaser.GameObjects.Image,
    at: (time: number) => BodyPoint,
  ) {
    this.fxBehind ??= this.scene.add.container(0, 0);
    this.fxFront ??= this.scene.add.container(0, 0);
    this.container.add(this.fxBehind);
    this.container.add(this.fxFront);
    this.bodyFx.push({ obj, at, front: null });
  }

  /** Projects every body-space effect for the current facing, in front of or behind the sprite. */
  private placeBodyFx(time = 0) {
    if (!this.fxBehind || !this.fxFront || !this.backGlowContainer) return;
    const clock = useUi.getState().reducedMotion ? 0 : time;
    for (const layer of [this.fxBehind, this.fxFront]) {
      layer.setPosition?.(this.sprite.x, this.backGlowContainer.y);
      layer.setRotation?.(this.sprite.rotation);
      layer.setVisible?.(this.backGlowContainer.visible !== false);
    }
    for (const fx of this.bodyFx) {
      const p = projectBodyPoint(fx.at(clock), this.dir);
      fx.obj.x = p.x;
      fx.obj.y = p.y;
      const front = p.depth > 0;
      if (front === fx.front) continue;
      fx.front = front;
      (front ? this.fxFront : this.fxBehind).add(fx.obj as unknown as Phaser.GameObjects.GameObject);
    }
  }

  updateEquippedBackEffect() {
    this.clearBackEffects();
    const rawBack = this.appearance.back;
    const backKind = rawBack ? rawBack.split(':')[0] : null;
    // Wings and an aura are worn in different places, so there may be both.
    const auraKind = auraOf(this.appearance);

    const isWing =
      backKind === 'wings_angel' ||
      backKind === 'wings_fairy' ||
      backKind === 'wings_cyber' ||
      backKind === 'wings_demon';
    this.hasWings = Boolean(isWing);

    const hasBackEffect = isWing || auraKind !== null;
    // Any top-tier (Legendary/Defiant/Sovereign) piece the character wears radiates in the world:
    // a crown, wings, an Abyssal rod, a Frost sword… The material palette follows the tier.
    const charPrestigeTier = getHighestPrestigeTier(this.appearance);
    const hasPrestigeAura = charPrestigeTier !== null;
    const hasFaceEffect = Boolean(this.appearance.extras?.some((id) => id.startsWith('starlight_pin')));

    if (!hasBackEffect && !hasPrestigeAura && !hasFaceEffect) return;

    this.backGlowContainer = this.scene.add.container(0, 0);
    this.container.add(this.backGlowContainer);

    if (this.hasWings) {
      this.wingContainer = this.scene.add.container(0, 0);
      this.backGlowContainer.add(this.wingContainer);
    }
    this.backDecorContainer = this.scene.add.container(0, 0);
    this.backGlowContainer.add(this.backDecorContainer);

    const reducedMotion = useUi.getState().reducedMotion;
    const hasBatchedVfx = ensureSharedAvatarVfxTextures(this.scene);

    // Helper: Add shimmering diamond sparkle star using shared batched texture (1 WebGL draw call across all players)
    const addSparkleStar = (
      at: BodyPoint | ((time: number) => BodyPoint),
      color: number,
      size: number,
      delayMs: number,
      duration = 650,
    ) => {
      let spk: Phaser.GameObjects.Image | Phaser.GameObjects.Graphics;
      if (hasBatchedVfx) {
        spk = this.scene.add
          .image(0, 0, 'vfx:sparkle_star')
          .setTint(color)
          .setScale(size / STAR_SIZE);
      } else {
        const g = this.scene.add.graphics();
        g.setBlendMode(Phaser.BlendModes.ADD);

        // Light ray flares
        g.lineStyle(1.6, color, 0.9);
        g.lineBetween(-size * 1.6, 0, size * 1.6, 0);
        g.lineBetween(0, -size * 1.6, 0, size * 1.6);

        // Diamond core
        g.fillStyle(color, 1);
        g.beginPath();
        g.moveTo(0, -size);
        g.lineTo(size * 0.35, -size * 0.35);
        g.lineTo(size, 0);
        g.lineTo(size * 0.35, size * 0.35);
        g.lineTo(0, size);
        g.lineTo(-size * 0.35, size * 0.35);
        g.lineTo(-size, 0);
        g.lineTo(-size * 0.35, -size * 0.35);
        g.closePath();
        g.fillPath();

        // White hot center
        g.fillStyle(0xffffff, 1);
        g.fillCircle(0, 0, Math.max(1, size * 0.32));
        spk = g;
      }

      this.attachBodyFx(spk, typeof at === 'function' ? at : () => at);

      if (!reducedMotion) {
        const baseScale = hasBatchedVfx ? size / STAR_SIZE : 1;
        spk.setScale(0.25 * baseScale);
        spk.setAlpha(0.1);
        const tw = this.scene.tweens.add({
          targets: spk,
          scaleX: 1.35 * baseScale,
          scaleY: 1.35 * baseScale,
          alpha: 0.7,
          yoyo: true,
          repeat: -1,
          duration,
          delay: delayMs,
          ease: 'Sine.easeInOut',
        });
        this.backTweens.push(tw);
      }
      return spk;
    };

    /** `x` as seen from the front; wings sweep back, so in profile their tips trail the shoulders. */
    const wingTip = (x: number, y: number): BodyPoint => ({ side: -x, front: -Math.abs(x) * 0.55, y });
    /** Crown of the head measured from the effect layers' origin (4px under the sprite centre). */
    const crownY = this.headTopY - this.baseSpriteY - 4;

    // Helper: Rising ethereal energy motes / dust drifting upward into the sky
    const addAscendingMotes = (
      parent: Phaser.GameObjects.Container,
      colors: number[],
      count: number,
      spreadX: number,
      riseDist: number,
    ) => {
      const targetParent =
        parent === this.backGlowContainer && this.backDecorContainer ? this.backDecorContainer : parent;
      for (let i = 0; i < count; i++) {
        const c = colors[i % colors.length]!;
        const startX = (i / (count - 1 || 1) - 0.5) * spreadX * 2;
        const startY = 8 + (i % 3) * 4;
        let p: Phaser.GameObjects.Image | Phaser.GameObjects.Graphics;
        if (hasBatchedVfx) {
          const img = this.scene.add.image(startX, startY, 'vfx:glow_mote');
          img.setTint(c).setAlpha(0.6);
          p = img;
        } else {
          const g = this.scene.add.graphics();
          g.setBlendMode(Phaser.BlendModes.ADD);
          g.fillStyle(c, 0.9);
          g.fillCircle(0, 0, 1.8);
          g.fillStyle(0xffffff, 1);
          g.fillCircle(0, 0, 0.9);
          g.x = startX;
          g.y = startY;
          p = g;
        }
        targetParent.add(p);

        if (!reducedMotion) {
          this.backTweens.push(
            this.scene.tweens.add({
              targets: p,
              y: startY - riseDist,
              x: startX * 1.35,
              alpha: 0,
              repeat: -1,
              duration: 1100 + i * 160,
              delay: i * 140,
              ease: 'Sine.easeOut',
            }),
          );
        }
      }
    };

    if (backKind === 'wings_angel') {
      // 🪽 Angel Wings: Pure sparkling celestial diamond flares & ascending gold dust motes
      addAscendingMotes(this.backGlowContainer, [0xfde047, 0xffffff, 0xfef08a], 6, 24, 30);

      addSparkleStar(wingTip(-26, -14), 0xffffff, 4.8, 0);
      addSparkleStar(wingTip(26, -14), 0xffffff, 4.8, 200);
      addSparkleStar(wingTip(-28, 4), 0xfde047, 4.2, 400);
      addSparkleStar(wingTip(28, 4), 0xfde047, 4.2, 600);
      addSparkleStar(wingTip(-18, 18), 0xffffff, 3.5, 800);
      addSparkleStar(wingTip(18, 18), 0xffffff, 3.5, 1000);
    } else if (backKind === 'wings_fairy') {
      // 🧚 Fairy Wings: Pure sparkling pastel stars & floating fairy dust motes
      addAscendingMotes(this.backGlowContainer, [0x67e8f9, 0xf472b6, 0xfef08a, 0xa7f3d0], 8, 24, 28);

      addSparkleStar(wingTip(-24, -12), 0x67e8f9, 4.4, 0);
      addSparkleStar(wingTip(24, -12), 0xf472b6, 4.4, 250);
      addSparkleStar(wingTip(-22, 14), 0xfef08a, 3.8, 500);
      addSparkleStar(wingTip(22, 14), 0xa7f3d0, 3.8, 750);
    } else if (backKind === 'wings_cyber') {
      // ⚡ Cyber Wings: Crackling high-voltage digital arc sparks & neon cyber glints
      const sparks = this.scene.add.graphics();
      sparks.setBlendMode(Phaser.BlendModes.ADD);
      sparks.lineStyle(1.6, 0xffffff, 0.95);
      sparks.lineBetween(-24, -6, -34, -12);
      sparks.lineBetween(24, -6, 34, -12);
      sparks.lineStyle(1.6, 0x22d3ee, 0.95);
      sparks.lineBetween(-20, 12, -28, 18);
      sparks.lineBetween(20, 12, 28, 18);
      this.backGlowContainer.add(sparks);
      this.flatWingFx = sparks;

      if (!reducedMotion) {
        this.backTweens.push(
          this.scene.tweens.add({
            targets: sparks,
            alpha: 0.1,
            yoyo: true,
            repeat: -1,
            duration: 100,
            ease: 'Stepped',
          }),
        );
      }

      addAscendingMotes(this.backGlowContainer, [0x22d3ee, 0xf97316, 0xffffff], 6, 22, 26);

      addSparkleStar(wingTip(-26, -10), 0x22d3ee, 4.5, 0, 350);
      addSparkleStar(wingTip(26, -10), 0x22d3ee, 4.5, 150, 350);
      addSparkleStar(wingTip(-22, 16), 0xf97316, 4.0, 300, 350);
      addSparkleStar(wingTip(22, 16), 0xf97316, 4.0, 450, 350);
    } else if (backKind === 'wings_demon') {
      // 🦇 Demon Wings: Pure hellfire rising embers & dark void diamond stars
      addAscendingMotes(this.backGlowContainer, [0xfb923c, 0xef4444, 0xc084fc, 0xf43f5e], 8, 26, 32);

      addSparkleStar(wingTip(-26, -14), 0xc084fc, 4.6, 0);
      addSparkleStar(wingTip(26, -14), 0xc084fc, 4.6, 200);
      addSparkleStar(wingTip(-28, 8), 0xef4444, 4.2, 400);
      addSparkleStar(wingTip(28, 8), 0xef4444, 4.2, 600);
    }
    if (auraKind === 'sparkle_aura') {
      // ✨ Sparkle Aura: Pure twinkling stars cluster & drifting starlight dust
      addAscendingMotes(this.backGlowContainer, [0xffffff, 0xfde047, 0x38bdf8], 6, 22, 28);

      // Six stars circling the body, so they pass behind the back and in front of the chest.
      const stars = [
        { y: -20, c: 0xffffff, s: 4.8 },
        { y: -4, c: 0xfde047, s: 4.5 },
        { y: 12, c: 0x38bdf8, s: 4.2 },
        { y: -14, c: 0xf472b6, s: 4.2 },
        { y: 2, c: 0xfef08a, s: 3.8 },
        { y: 16, c: 0xffffff, s: 3.8 },
      ];
      stars.forEach((st, i) => {
        const angle = (i / stars.length) * Math.PI * 2 + 0.5;
        addSparkleStar((t) => ringPoint(23, angle + t * 0.0005, st.y), st.c, st.s, i * 220, 650);
      });
    } else if (auraKind === 'snowfall') {
      // A small cloud of one's own, and what falls out of it.
      const cloud = this.scene.add.graphics();
      for (const [x, y, w, h, c] of [
        [0, 1, 34, 11, 0x9fb6cf],
        [-9, -2, 17, 11, 0xdbe7f3],
        [8, -3, 20, 13, 0xeef5fc],
        [0, -5, 16, 12, 0xffffff],
      ] as const)
        cloud.fillStyle(c, 0.94).fillEllipse(x, y, w, h);
      // Off to one side and a little behind: right above the head it passes for a cook's hat.
      cloud.setScale(0.8);
      this.attachBodyFx(cloud, (t) => ({ side: 19 + Math.sin(t * 0.0009) * 2, front: -9, y: crownY }));
      for (let i = 0; i < (reducedMotion ? 4 : 11); i++) {
        const flake = this.scene.add.graphics();
        flake.fillStyle(0xffffff, 0.95).fillRect(-1, -1, i % 3 ? 2 : 3, i % 3 ? 2 : 3);
        const from = (i * 0.381) % 1;
        this.attachBodyFx(flake, (t) => {
          const fall = reducedMotion ? from : (t * 0.00028 + from) % 1;
          return {
            side: ((i * 37) % 30) - 15 + Math.sin(t * 0.002 + i * 2) * 3,
            front: ((i * 23) % 22) - 11,
            y: crownY - 10 + fall * (40 - crownY),
          };
        });
      }
    } else if (auraKind === 'magic_orb') {
      // 🔮 Magic Orb: hovers behind the right shoulder; fireflies circle the whole body.
      const orb = this.scene.add.image(0, 0, ensureOrbTexture(this.scene)).setScale(1 / ORB_TEXTURE_SCALE);
      this.attachBodyFx(orb, (t) => ({ side: 19, front: -13, y: -16 + Math.sin(t * 0.0026) * 2.5 }));
      const firefly = ensureFireflyTexture(this.scene);
      for (let i = 0; i < 4; i++) {
        const fly = this.scene.add.image(0, 0, firefly);
        const angle = (i / 4) * Math.PI * 2 + 0.7;
        const height = [-22, -2, 10, -12][i]!;
        this.attachBodyFx(fly, (t) =>
          ringPoint(21, angle + t * 0.0009, height + Math.sin(t * 0.002 + i * 1.7) * 3),
        );
      }
    }

    // --- PRESTIGE AURA: top-tier equipment radiates its material palette in the world ---
    if (charPrestigeTier) {
      const aura = PRESTIGE_WORLD_AURA[charPrestigeTier];
      // Layered breathing halo in the material's colours, painted additively over the crown.
      aura.halo.forEach((color, i) => {
        const [w, h] = [(36 - i * 8) / 64, (20 - i * 5) / 64];
        const ring = this.scene.add
          .image(0, 0, 'vfx:aura_glow')
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(color)
          .setAlpha(0.1)
          .setScale(w, h);
        this.attachBodyFx(ring, () => ({ side: 0, front: 0, y: crownY - 2 }));
        if (reducedMotion) return;
        this.backTweens.push(
          this.scene.tweens.add({
            targets: ring,
            alpha: { from: 0.04, to: 0.13 },
            scaleX: { from: w * 0.94, to: w * 1.07 },
            scaleY: { from: h * 0.94, to: h * 1.07 },
            yoyo: true,
            repeat: -1,
            duration: 1500 + i * 340,
            delay: i * 190,
            ease: 'Sine.easeInOut',
          }),
        );
      });

      // Diamond sparkles circling the crown: three for Legendary/Defiant, five from Sovereign up.
      const count = charPrestigeTier === 'legendary' || charPrestigeTier === 'defiant' ? 3 : 5;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2;
        addSparkleStar(
          (t) => ringPoint(15, angle + t * 0.0006, crownY + (i % 2 ? -1 : -6)),
          aura.sparks[i % aura.sparks.length]!,
          Math.max(2.6, 5.2 - i * 0.5),
          i * 260,
          720 + i * 90,
        );
      }
    }

    if (hasFaceEffect) {
      // Pinned in the hair above the left eye, so it hides when that side faces away.
      addSparkleStar({ side: -7, front: 6, y: crownY + 9 }, 0xfde047, 3.6, 150, 750);
    }

    this.updateBackFacing();
  }

  private spawnFlightSparkle() {
    if (!this.scene?.sys || !this.scene?.sys.displayList || !this.scene.scene?.isActive?.()) return;
    if (typeof this.scene.add?.graphics !== 'function' || !this.scene.tweens?.add) return;

    const rawBack = this.appearance.back;
    const backKind = rawBack ? rawBack.split(':')[0] : 'wings_fairy';

    let color = 0x67e8f9;
    if (backKind === 'wings_angel') {
      color = Math.random() < 0.5 ? 0xfde047 : 0xffffff;
    } else if (backKind === 'wings_fairy') {
      const palette = [0x67e8f9, 0xf472b6, 0xfef08a, 0xa7f3d0];
      color = palette[Math.floor(Math.random() * palette.length)]!;
    } else if (backKind === 'wings_cyber') {
      color = Math.random() < 0.5 ? 0x22d3ee : 0xf97316;
    } else if (backKind === 'wings_demon') {
      color = Math.random() < 0.5 ? 0xef4444 : 0xc084fc;
    }

    const spreadX = Math.random() * 10 - 5;
    let spawnX = this.container.x + spreadX;
    let spawnY = this.container.y + this.flightHoverY - 4;
    if (this.dir === 1) spawnX += 10;
    else if (this.dir === 2) spawnX -= 10;
    else if (this.dir === 0) spawnY -= 8;
    else if (this.dir === 3) spawnY += 8;

    const sparkle = this.scene.add.graphics();
    sparkle.setBlendMode?.(Phaser.BlendModes.ADD);
    sparkle.fillStyle(color, 0.85);
    sparkle.fillRect(-1.5, -1.5, 3, 3);
    sparkle.fillStyle(0xffffff, 0.95);
    sparkle.fillRect(-0.75, -0.75, 1.5, 1.5);
    sparkle.setPosition(spawnX, spawnY);
    sparkle.setDepth?.((this.container?.depth ?? 0) - 1);

    this.scene.tweens.add({
      targets: sparkle,
      scaleX: 1.6,
      scaleY: 1.6,
      alpha: 0,
      y: spawnY + (this.dir === 3 ? 10 : -4),
      duration: 320,
      ease: 'Quad.easeOut',
      onComplete: () => sparkle.destroy(),
    });
  }

  setAppearance(a: Appearance) {
    // The picture of a vehicle is fetched before anybody gets on, or the first ride would start on thin air.
    if (a.vehicle && a.vehicle !== this.appearance.vehicle && rideOf(a.vehicle))
      void rideSheet(a.vehicle).catch(() => undefined);
    if (a.sword !== this.appearance.sword) this.blowsAskedAt = 0;
    if ((a.soul ?? null) !== (this.appearance.soul ?? null)) this.forgetBlow();
    const wasFishing = this.isFishing;
    if (a.isFishing !== undefined) {
      this.isFishing = Boolean(a.isFishing);
    }
    if (wasFishing && !this.isFishing) {
      this.fishingPhase = 'ready';
      this.fishingPower = 0;
    }
    // Draw the throw and the fight while the angler still stands waiting, so none of them comes late.
    if (!wasFishing && this.isFishing)
      for (const clip of new Set(Object.values(FISHING_CLIP))) this.sheetFor(clip, this.propsFor(false), 4);
    if (a.heldFish !== undefined) {
      this.heldFish = a.heldFish;
    }
    this.appearance = {
      ...a,
      isFishing: this.isFishing,
      heldFish: this.heldFish,
    };
    this.person = lookOf(this.appearance, this.userId);
    this.personId = personKey(this.person);
    this.updateHeldFish();
    this.updateEquippedBackEffect();
    this.updateHeldFishFacing();
    this.updateBackFacing();
    this.updateAnim(true);
  }

  /** Somebody else's hands: whatever these were about to do is over. */
  private forgetBlow() {
    this.action = null;
    this.again = null;
    this.linkAt = 0;
    this.combo.reset();
    this.dropFx();
  }

  /** Draws whoever they can turn into ahead of time, so that nobody has to wait for the wings. */
  readySoul(id: SoulId, first = AHEAD_OF_TIME + 1): Sheet[] {
    const { guard, chain, heavy, secret, grand } = swordStyle(SOULS[id].weapon)!;
    const { act } = SOULS[id].leap;
    const look = { ...this.person, soul: id };
    const clips = [
      guard,
      `${guard}_run`,
      `${guard}_walk`,
      ...chain,
      heavy,
      secret!.act,
      grand!.act,
      ...(act ? [act] : []),
    ] as PersonClip[];
    // How it stands comes first.
    return clips.map((clip, i) =>
      requestSheet(look, clip, [], { res: this.dots(clip), urgent: i ? AHEAD_OF_TIME + 1 : first }),
    );
  }

  setFacing(d: number) {
    this.dir = d;
    this.moving = false;
    this.updateAnim(true);
  }

  /** Sits down or stands up; `chair` decides between a seat and the ground. */
  setSitting(sitting: boolean) {
    if (this.sitting === sitting) return;
    this.sitting = sitting;
    this.updateAnim(true);
  }

  /** True while the crouched on-the-spot defecation channel is running. */
  get isPooping(): boolean {
    return this.poopChannel !== null;
  }

  /**
   * Starts the crouched channel (`setSitting` reads the squat pose). Returns false while mounted,
   * fishing or already busy — the caller must not arm a second timer.
   */
  beginPoopChannel(): boolean {
    if (this.poopChannel || this.vehicle || this.isFishing) return false;
    this.poopChannel = { since: performance.now(), elapsed: 0, duration: SPOT_POOP_CHANNEL_MS };
    this.setSitting(true);
    // Task 59 — when the channel starts while already seated (e.g. Ctrl-squat first), setSitting
    // no-ops; force the pose refresh so the street squat replaces the chair column instantly.
    this.updateAnim(true);
    return true;
  }

  /**
   * Advances the channel; reports `completed` once the full 1.5s has elapsed. By the clock, not by adding up frames:
   * a frame that began long before the key was pressed would count as squatting, and the room would not believe it.
   */
  advancePoopChannel(): 'active' | 'completed' {
    if (!this.poopChannel) return 'active';
    this.poopChannel.elapsed = performance.now() - this.poopChannel.since;
    return this.poopChannel.elapsed >= this.poopChannel.duration ? 'completed' : 'active';
  }

  /** Takes up the pose for what the body is on now. */
  refreshPose(): void {
    this.updateAnim(true);
  }

  /** Ends the channel and stands back up (completion or interruption both call this). */
  endPoopChannel(): void {
    if (!this.poopChannel) return;
    this.poopChannel = null;
    this.poopBar?.setVisible(false);
    this.poopBar?.clear();
    this.setSitting(false);
  }

  /**
   * Soiled-pants visual: a brown stain worn on the hips, plus a one-off flush and the shame emote.
   * The 30% speed debuff itself is applied by `PlayerLayer` (and the authoritative room).
   */
  setSoiled(soiled: boolean): void {
    if (this.soiled === soiled) return;
    this.soiled = soiled;
    if (soiled) {
      this.ensureSoiledStain();
      this.showEmote('shock');
      this.sprite.setTint?.(0xd9a066);
      this.scene.time.delayedCall(700, () => {
        if (this.sprite.active) this.sprite.clearTint?.();
      });
    } else {
      this.soiledStain?.setVisible(false);
      if (this.sprite.active) this.sprite.clearTint?.();
    }
  }

  private ensureSoiledStain(): void {
    const tex = ensureSoiledStainTexture(this.scene);
    if (!this.soiledStain) {
      this.soiledStain = this.scene.add.image(0, this.baseSpriteY + 24, tex).setOrigin(0.5, 0.5);
      // Index 2 sits right after the shadow (0) and the body sprite (1).
      this.container.addAt(this.soiledStain, 2);
    }
    this.soiledStain.setTexture(tex).setVisible(true).setAlpha(0.92);
  }

  /** Pulls the face that goes with the belly. */
  private updateMood(time: number): void {
    const mood =
      this.belly === BELLY.urgent
        ? 'urgent'
        : this.belly === BELLY.stinky
          ? 'stinky'
          : this.grossed
            ? 'grossed'
            : null;
    if (!mood && !this.mood) return;
    this.mood ??= new BellyMood(this.scene, this.container);
    this.mood.show(mood, time);
    const y = this.tagY - STATUS_GAP * (this.status ? 2 : 1);
    const feet = this.sinkY + this.boatSeatOffsetY;
    this.mood.update(time, y, feet, useUi.getState().reducedMotion, this.bubble !== null);
  }

  /** Keeps the channel bar and the pants stain glued to the body in every facing. */
  private updatePoopPresentation(time: number): void {
    if (this.poopChannel) {
      const width = 30;
      const height = 4;
      if (!this.poopBar) {
        this.poopBar = this.scene.add.graphics();
        this.container.add(this.poopBar);
      }
      const progress = poopChannelProgress(this.poopChannel.elapsed, this.poopChannel.duration);
      const y = this.tagY + 9;
      this.poopBar.setPosition(-width / 2, y).setVisible(true);
      this.poopBar.clear();
      this.poopBar.fillStyle(0x1e293b, 0.85).fillRoundedRect(0, 0, width, height, 2);
      this.poopBar.fillStyle(0xc98a3a, 1).fillRoundedRect(1, 1, (width - 2) * progress, height - 2, 1);
      this.poopBar.lineStyle(1, 0xfff7d6, 0.85).strokeRoundedRect(0.5, 0.5, width - 1, height - 1, 2);
      // Straining jitter; on land only, so boat/vehicle positioning stays untouched.
      if (!this.vehicle) this.sprite.setX(Math.sin(time * 0.045) * 1.2);
    } else if (!this.vehicle && this.belly === BELLY.urgent && !useUi.getState().reducedMotion) {
      this.sprite.setX(Math.sin(time * 0.05) * 0.9);
    } else if (!this.vehicle && this.sprite.x !== 0) {
      this.sprite.setX(0);
    }
    if (this.soiled && this.soiledStain) {
      // On the seat of the pants: not to be seen from the front.
      const side = this.dir === 1 ? 3 : this.dir === 2 ? -3 : 0;
      this.soiledStain.setVisible(this.dir !== 0).setScale(side ? 0.55 : 1, 1);
      this.soiledStain.setPosition(side, this.baseSpriteY + 24 + this.sinkY + this.boatSeatOffsetY);
    }
  }

  /**
   * Task 67b — the avatar is riding something with its own seated/driving composite (rowboat
   * floor seat, motorcycle, bicycle). Every combat input is soft-ignored while this is true:
   * no drawn stance, no auto-draw, no un-seat, no texture swap.
   */
  isRiding(): boolean {
    return Boolean(this.boatSprite || this.vehicle);
  }

  /** Draws or sheathes the weapon. Driven by the UI store so the key and the HUD toggle agree. */
  setCombat(on: boolean) {
    // Task 67b — a ride (rowboat floor seat, motorcycle, bicycle ...) owns the sprite: combat
    // input is soft-ignored (never un-seats, never swaps the texture). Sheathing (on=false) is
    // always allowed so a carried stance can never leak onto the ride.
    if (on && this.isRiding()) return;
    if (this.combat === on) return;
    this.combat = on;
    this.action = null;
    this.again = null;
    this.linkAt = 0;
    this.combo.reset();
    // Draw the blows right after the stance itself, so the first one lands without a wait.
    if (on) this.drawBlows(4);
    this.updateAnim(true);
  }

  private drawBlows(urgent: number) {
    const guard = this.guardClip();
    const { all } = this.moves();
    // Ahead of time, a small device only gets what the first press needs.
    const aimed = guard === 'gcun' ? (['gcun_draw'] as const) : [];
    const clips =
      urgent > AHEAD_OF_TIME && !ROOMY
        ? ([guard, all[0]!, ...aimed] as const)
        : ([guard, all[0]!, ...aimed, `${guard}_run`, ...all.slice(1), `${guard}_walk`] as const);
    for (const clip of clips) this.sheetFor(clip, this.propsFor(true), urgent);
  }

  /** The player's own blows are drawn while nothing is going on, so the very first press already strikes. */
  private readyBlows(time: number) {
    if (!this.isSelf || this.combat || time < this.blowsAskedAt) return;
    if (this.isRiding() || this.isFishing || !this.sheet) return;
    // Asking again keeps them from being forgotten.
    this.blowsAskedAt = time + 3000;
    this.drawBlows(AHEAD_OF_TIME + 1);
  }

  private blowsAskedAt = 0;
  /** Hears of every blow as it is first seen, and of a drawn arrow as it leaves, with how far the string was back. */
  witness: ((act: PersonAct, charge?: number) => void) | null = null;
  /** Where a shot of theirs is meant to go, if there is anybody in its way. */
  goal: ((reach: number) => { x: number; y: number } | null) | null = null;

  private guardClip(): SwordGuard | SoulGuard | 'fists' {
    return swordStyle(this.appearance.sword)?.guard ?? 'fists';
  }

  /** True while a blow is being struck, or another is about to follow: the feet stay planted. */
  get striking(): boolean {
    return this.action !== null && (!this.action.over || this.again !== null);
  }

  /** The string of the bow is held back. */
  get drawing(): boolean {
    return this.action?.draw?.charge === null;
  }

  /** The feet stay where they are for a blow; an archer may go on once the string is back. */
  planted(now: number): boolean {
    return this.striking && !(this.drawing && this.holdsString(now));
  }

  /** Blows for what is in hand: some that chain, a heavy one, and what only the rarest swords teach. */
  private moves(): { chain: readonly PersonAct[]; heavy: PersonAct; all: readonly PersonAct[] } {
    const style = swordStyle(this.appearance.sword);
    const chain: readonly PersonAct[] = style?.chain ?? ['jab', 'cross', 'hook'];
    const heavy: PersonAct = style?.heavy ?? 'smash';
    // The order they are drawn in: a chain must never wait for its next blow.
    return {
      chain,
      heavy,
      all: [
        ...chain,
        heavy,
        ...(style?.secret ? [style.secret.act] : []),
        ...(style?.grand ? [style.grand.act] : []),
      ],
    };
  }

  /** What a press would bring. */
  nextAct(blow: Blow): PersonAct | null {
    const { chain, heavy } = this.moves();
    if (blow === 'light') return chain[this.combo.next % chain.length]!;
    return blow === 'heavy' ? heavy : (swordStyle(this.appearance.sword)?.[blow]?.act ?? null);
  }

  /** The next blow of the chain. Returns it, so the room can be told; null when it has to wait. */
  attack(now: number): PersonAct | null {
    // Only a raised stance strikes, so a stray click can never throw a punch.
    if (!this.combat || this.weaponsTucked() || this.mustWait('light', now)) return null;
    if (now > this.chainUntil) this.combo.reset();
    const { chain } = this.moves();
    const act = chain[this.combo.push(now, chain.length)]!;
    this.strike(act, now, true);
    return act;
  }

  /** The heavy blow, on the same terms. */
  weaponSkill(now: number): PersonAct | null {
    if (!this.combat || this.weaponsTucked() || this.mustWait('heavy', now)) return null;
    this.combo.reset();
    const act = this.moves().heavy;
    this.strike(act, now, true);
    return act;
  }

  /**
   * The movement that goes with an art of the martial hall. The room has already decided on it, so it neither waits nor
   * needs a guard to be up.
   */
  follow(blow: 'light' | 'heavy', now: number, towards: number): void {
    if (this.weaponsTucked()) return;
    if (!this.combat) this.setCombat(true);
    this.dir = towards;
    this.again = null;
    if (now > this.chainUntil || blow === 'heavy') this.combo.reset();
    const { chain, heavy } = this.moves();
    this.strike(blow === 'heavy' ? heavy : chain[this.combo.push(now, chain.length)]!, now);
  }

  /** The secret technique of the sword in hand, if it has one, or what a soul does to the whole hall. */
  secretBlow(now: number, blow: 'secret' | 'grand' = 'secret'): PersonAct | null {
    const act = swordStyle(this.appearance.sword)?.[blow]?.act;
    if (!act || !this.combat || this.weaponsTucked() || this.mustWait(blow, now)) return null;
    this.combo.reset();
    this.strike(act, now, true);
    return act;
  }

  /** A press shortly before the blow is over is kept until then, so quick fingers never cut a swing short. */
  private mustWait(blow: Blow, now: number): boolean {
    const wait = now < this.opens(blow);
    this.again = wait ? { blow, at: now } : null;
    return wait;
  }

  /** When `blow` may start: the chain goes on from where the last one stopped, everything else from near the guard. */
  private opens(blow: Blow): number {
    if (!this.action) return this.linkAt;
    if (this.drawing) return Infinity;
    return blow === 'light' && this.combo.next > 0 ? this.action.link : this.action.free;
  }

  /** Runs `then` when the blow just begun is first seen: now, or when its pictures are ready. */
  onceSeen(then: () => void): void {
    if (this.action?.seen) then();
    else this.action?.then.push(then);
  }

  /** A blow is aimed as it starts; pressing again halfway does not turn it. */
  mayTurn(blow: Blow, now: number): boolean {
    return !this.action || now >= this.opens(blow);
  }

  /** Leaves a blow unfinished, to leap away. */
  breakOff(): void {
    this.again = null;
    if (!this.action) return;
    if (!this.action.over) {
      this.combo.reset();
      this.dropFx();
      if (!this.action.seen || this.drawing) this.linkAt = 0;
    }
    this.action = null;
    this.updateAnim(true);
  }

  /** Forgets the press that was kept, and leaves off what is left of a blow that has struck, or of a shot not let go. */
  rest(): void {
    this.again = null;
    if (this.action?.over || this.drawing) this.breakOff();
  }

  /**
   * A step asked for at `since` takes over from every press before it, but never from a blow on its way down nor from a
   * string that is being held.
   */
  walkOff(since: number): void {
    if (this.again && this.again.at <= since) this.again = null;
    const blow = this.action;
    if (blow && blow.asked <= since && !blow.seen && !this.drawing) this.breakOff();
  }

  /** Ends what the last blow left in the air, but for what stays about its master. */
  private dropFx(all = false): void {
    this.vanish?.destroy();
    this.vanish = null;
    for (const fx of this.swordFx) if (all || !fx.lasting) fx.destroy();
    this.swordFx = all ? [] : this.swordFx.filter((fx) => fx.lasting);
  }

  /** The blow that is due now: one kept from an earlier press, or the chain going on while the key is held. */
  dueBlow(now: number, held: boolean): Blow | null {
    if (this.again && now - this.again.at > PRESS_KEPT_MS) this.again = null;
    const blow = this.again?.blow ?? (held ? 'light' : null);
    return blow && now >= this.opens(blow) ? blow : null;
  }

  /** Shows a blow, the player's own or one the room reports. With `hold` the string of a bow stays back until `letGo`. */
  strike(act: PersonAct, now: number, own = false, hold = own) {
    // It counts from when it is first seen; one that is still being drawn is given up after a while.
    // A secret technique is worth waiting for.
    const late = now + (CLIP_SHEETS[act].seconds > 1.5 ? 4000 : 1.5 * BLOW_WAIT_MS);
    this.action = {
      act,
      asked: now,
      since: late,
      until: late,
      landed: late,
      link: late,
      free: late,
      id: ++this.actionCount,
      seen: false,
      over: false,
      then: [],
      ...(isDrawnShot(this.appearance.sword, act)
        ? { draw: { charge: hold ? null : 0, back: 0, flown: false, full: 0 } }
        : {}),
    };
    this.linkAt = late;
    this.chainUntil = late;
    this.updateAnim(true);
    this.blowSeen(now);
    if (own) play(act === 'hook' || act === 'smash' ? 'cave_hit' : 'cave_swing');
  }

  private blowSeen(now: number) {
    const blow = this.action;
    if (!blow || blow.seen || this.sheet?.clip !== blow.act) return;
    const long = CLIP_SHEETS[blow.act].seconds * 1000;
    const timed = isSwordAct(blow.act) ? BLOWS[blow.act] : isSoulAct(blow.act) ? SOUL_BLOWS[blow.act] : null;
    const link = timed ? timed.link * 1000 : long * BLOW_SEEN;
    const hits = timed ? timed.hits : [(PUNCH_LANDS * long) / 1000];
    Object.assign(blow, {
      seen: true,
      since: now,
      until: now + long,
      landed: now + Math.min(link, (hits.at(-1) ?? Infinity) * 1000),
      link: now + link,
      free: now + (timed ? (link + long) / 2 : link),
    });
    this.linkAt = blow.link;
    this.chainUntil = now + long + CHAIN_GRACE_MS;
    if (this.drawing) blow.until = blow.landed = Infinity;
    if (blow.draw) blow.draw.back = now + CLIP_SHEETS[blow.act].at![this.sheet.nocked ?? 0]! * long;
    for (const then of blow.then.splice(0)) then();
    if (!blow.draw) {
      this.letFly(blow.act, blow.id);
      this.witness?.(blow.act);
    }
    this.prepare(blow.act, blow.id);
    if (isSoulAct(blow.act)) return this.soulBlow(blow.act, blow.id, now);
    const element = SWORD_ELEMENT[normalizeSwordId(this.appearance.sword)];
    if (!element || !isSwordAct(blow.act) || !this.sheet || this.lodTier === 'offscreen') return;
    this.dropFx(blow.act === 'khi5');
    if (blow.act === 'gam5') this.goneFrom(this.sheet, now);
    this.soundSecret(blow.act, blow.id);
    const fx = new SwordFx(
      this.scene,
      element,
      blow.act,
      {
        tips: this.sheet.tips[this.dir] ?? [],
        roots: this.sheet.roots[this.dir] ?? [],
        long,
        at: BLOWS[blow.act].at,
        link: link / long,
        other: { tips: this.sheet.offTips[this.dir] ?? [], roots: this.sheet.offRoots[this.dir] ?? [] },
      },
      now,
      this.dir,
      () => ({
        anchor: { x: this.container.x + this.sprite.x, y: this.container.y + this.sprite.y },
        feet: { x: this.container.x, y: this.container.y },
      }),
      this.night,
    );
    this.swordFx.push(fx);
  }

  /** Its own shadow strikes the same blow once more, a little to the side. */
  private echo(after: number): void {
    const { sheet, dir } = this;
    if (!sheet || useUi.getState().reducedMotion) return;
    const side = this.actionCount % 2 ? 1 : -1;
    const at = {
      x: this.container.x + this.sprite.x + side * (dir === 0 || dir === 3 ? 30 : 12),
      y: this.container.y + this.sprite.y + (dir === 1 || dir === 2 ? side * 15 : 0),
    };
    const { scaleX } = this.sprite;
    this.scene.time.delayedCall(after, () => {
      if (!this.scene.textures.exists(sheet.key) || !this.scene.anims.exists(`${sheet.key}:${dir}`)) return;
      const shadow = this.scene.add
        .sprite(at.x, at.y, sheet.key)
        .setScale(scaleX)
        .setTint(0xf9a8d4)
        .setAlpha(0.62)
        .setDepth(this.container.y + side * 6);
      shadow.play(`${sheet.key}:${dir}`);
      this.scene.tweens.add({
        targets: shadow,
        alpha: 0,
        delay: 180,
        duration: 260,
        onComplete: () => shadow.destroy(),
      });
    });
  }

  private soulBlow(act: SoulAct, id: number, now: number): void {
    if (this.lodTier === 'offscreen') return;
    this.dropFx();
    const fx = SoulFx.for(this.scene, act, now, { x: this.container.x, y: this.container.y });
    if (fx) this.swordFx.push(fx);
    for (const [i, hit] of SOUL_BLOWS[act].hits.entries())
      this.scene.time.delayedCall(hit * 1000, () => {
        if (this.action?.id !== id || !this.container.active) return;
        const cue = soulLands(this.scene, act, i, { x: this.container.x, y: this.container.y }, this.dir);
        if (cue && this.isSelf) play(cue);
      });
    const { soul } = this.appearance;
    const echo = soul && SOULS[soul].echo;
    if (echo && swordHit(SOULS[soul].weapon, act)?.kind === 'light') this.echo(echo.after);
  }

  /** Melts into the dark and leaves the work to the shadows. */
  private goneFrom(sheet: Sheet, now: number): void {
    const { count, at, seconds } = CLIP_SHEETS.gam5;
    const nearest = (moment: number) =>
      at!.reduce((best, u, i) => (Math.abs(u - moment) < Math.abs(at![best]! - moment) ? i : best), 0);
    // A stab and a cut, in turns.
    const lunges = [0.8 / seconds, 1.22 / seconds].map(nearest);
    const id = this.action?.id;
    this.vanish = new Vanish(
      this.scene,
      {
        key: sheet.key,
        lunge: (dir, i) => dir * count + lunges[i % 2]!,
        scale: this.sprite.scaleX,
        lift: { x: this.sprite.x, y: this.sprite.y },
      },
      now,
      () => ({ x: this.container.x, y: this.container.y }),
      (seen) => this.container.setAlpha(seen),
      useUi.getState().reducedMotion,
    );
    if (!this.isSelf) return;
    for (const [when, cue] of [
      [GONE.from, 'vanish'],
      ...SHADOWS.map((ms) => [ms, 'cave_swing']),
      [OPENS, 'cave_hit'],
    ] as const)
      this.scene.time.delayedCall(Number(when), () => {
        if (this.action?.id === id && this.container.active)
          play(cue as 'vanish' | 'cave_swing' | 'cave_hit');
      });
  }

  /** A secret technique is heard whenever it comes down. */
  private soundSecret(act: SwordAct, id: number): void {
    const cue = SECRET_CUES[act];
    if (!cue || !this.isSelf) return;
    const { lands } = swordHit(normalizeSwordId(this.appearance.sword), act)!;
    for (const when of lands)
      this.scene.time.delayedCall(when, () => {
        if (this.action?.id === id && this.container.active) play(cue);
      });
  }

  /** Lets the string go; the rest of the blow follows from here. `charge` is what the room says of somebody else's shot. */
  letGo(now: number, charge?: number): void {
    const blow = this.action;
    if (!blow?.draw || blow.draw.charge !== null) return;
    if (!blow.seen) {
      blow.draw.charge = charge ?? 0;
      return;
    }
    const hit = swordHit(normalizeSwordId(this.appearance.sword), blow.act)!;
    const held = now - blow.since;
    blow.draw.charge = charge ?? drawCharge(held);
    // Everything after the shot is as long as ever.
    const leaves = blow.since + leavesAt(hit, held);
    const late = leaves - blow.since - hit.lands[0]!;
    const long = CLIP_SHEETS[blow.act].seconds * 1000;
    blow.landed = leaves;
    blow.until = blow.since + late + long;
    blow.link += late;
    blow.free += late;
    this.linkAt = blow.link;
    this.chainUntil = blow.until + CHAIN_GRACE_MS;
  }

  /** The picture of the full draw stays while the string is held, and the arrow leaves the string as it leaves the bow. */
  private updateDraw(dtMs: number, time: number): void {
    const blow = this.action;
    const pulled = this.isSelf && blow?.seen && this.drawing ? time - blow.since : 0;
    if (pulled >= BOW_DRAW.from) this.drawPull(drawCharge(pulled), time);
    else this.pullBar?.setVisible(false);
    if (!blow?.draw || !blow.seen) return;
    // On the move other pictures are shown, with the string held back in every one of them.
    const still = this.sheet?.clip === blow.act ? this.sheet : null;
    const { at } = CLIP_SHEETS[blow.act];
    const held = still?.nocked ?? 0;
    const key = `${still?.key}:${this.dir}`;
    if (this.holdsString(time)) {
      if (still) {
        if (Number(this.sprite.frame.name) % at!.length !== held) this.play(key, false, held);
        this.sprite.anims.timeScale = 0;
      }
      for (const fx of this.swordFx) fx.wait(dtMs);
      return;
    }
    if (blow.draw.charge === null || blow.draw.flown || time < blow.landed) return;
    blow.draw.flown = true;
    if (still) this.play(key, false, held + 1);
    if (this.scene.scene.key !== 'cave') this.shoot(blow.act, blow.draw.charge);
    this.witness?.(blow.act, blow.draw.charge);
  }

  /** The string is as far back as it goes, and stays there. */
  private holdsString(time: number): boolean {
    const blow = this.action;
    return Boolean(
      blow?.draw && blow.seen && !blow.draw.flown && time >= blow.draw.back && time < blow.landed,
    );
  }

  /** How strong the shot has become: a small bar over the archer, and a glint on the arrow once it is at its best. */
  private drawPull(charge: number, time: number): void {
    if (!this.pullBar) this.container.add((this.pullBar = this.scene.add.graphics()));
    const g = this.pullBar;
    const draw = this.action!.draw!;
    const [w, h] = [30, 5];
    const x = -w / 2;
    const y = this.tagY + 4;
    const full = charge >= 1;
    g.setVisible(true).clear();
    g.fillStyle(0x3b2a1f, 0.88).fillRect(x, y, w, h);
    g.fillStyle(full ? 0xffe08a : 0xe0a63c, 1).fillRect(x + 1, y + 1, Math.round((w - 2) * charge), h - 2);
    g.fillStyle(0xfff7d6, full ? 0.9 : 0.45).fillRect(x + 1, y + 1, Math.round((w - 2) * charge), 1);
    g.lineStyle(1, 0xfff1cf, 0.95).strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);
    if (!full) return;
    draw.full ||= time;
    const u = (time - draw.full) / 320;
    if (u >= 1 || useUi.getState().reducedMotion) return;
    // On the point of the arrow, which lies ahead of the bow.
    const [ax, ay] = [Math.cos(facingAngle(this.dir)) * 24, Math.sin(facingAngle(this.dir)) * 16];
    const size = Math.sin(Math.PI * u) * 7;
    const top = ay - this.bowHeight();
    g.fillStyle(0xfff7d6, 1);
    g.fillRect(ax - size, top - 0.75, size * 2, 1.5).fillRect(ax - 0.75, top - size, 1.5, size * 2);
    g.fillStyle(0xffffff, 1).fillRect(ax - 1.5, top - 1.5, 3, 3);
  }

  /** How high above the feet the arrow lies, by the hand on the string. */
  bowHeight(): number {
    const hand =
      this.sheet?.nocked === undefined ? undefined : this.sheet.tips[this.dir]?.[this.sheet.nocked];
    return hand ? -(this.sprite.y + hand.y) : BOW_HEIGHT;
  }

  private shoot(act: PersonAct, charge?: number): void {
    const weapon = normalizeSwordId(this.appearance.sword);
    const hit = swordHit(weapon, act);
    if (!hit?.flies || this.lodTier === 'offscreen') return;
    const { flies, reach } = charge === undefined ? hit : drawnShot(hit, charge);
    const to = this.goal?.(reach);
    const { x, y } = this.container;
    const angle = to ? Math.atan2(to.y - y, to.x - x) : facingAngle(this.dir);
    // It ends in whoever it hits, but for what flies on and comes back.
    const far = to && !hit.returns ? Math.hypot(to.x - x, to.y - y) : reach * (to ? 1 : 0.7);
    for (const turn of hit.fan ? [0, 0.34, -0.34].slice(0, hit.fan) : [0])
      flyShot(this.scene, {
        weapon,
        x: this.container.x,
        y: this.container.y,
        angle: angle + turn,
        speed: flies!,
        far,
        heavy: hit.kind === 'heavy',
        charge,
        height: this.bowHeight(),
        ...(hit.returns ? { back: roundTrip(hit) } : {}),
      });
  }

  /** What everybody sees coming: light gathering on a staff, and the dust where something heavy comes down. */
  private prepare(act: PersonAct, id: number): void {
    if (!isSwordAct(act) || this.lodTier === 'offscreen') return;
    const struck = BLOWS[act].hits.at(-1)! * 1000;
    const mine = () => this.action?.id === id && this.container.active;
    if (act === 'tru4' || act === 'dua4')
      gatherLight(this.scene, normalizeSwordId(this.appearance.sword), struck, () => {
        const tip = mine() ? this.tipNow() : null;
        return tip && { ...tip, depth: this.container.y + (this.dir === 3 ? -2 : 24) };
      });
    if (/^roi/.test(act))
      for (const hit of BLOWS[act].hits)
        this.scene.time.delayedCall(hit * 1000 + 12, () => {
          const tip = mine() ? this.tipNow() : null;
          if (!tip) return;
          if (this.isSelf) play('whip_crack');
          if (!useUi.getState().reducedMotion) crack(this.scene, tip, this.container.y + 48);
        });
    if (!(LANDS[act] || (BASHES[act] ?? 0) > 1) || useUi.getState().reducedMotion) return;
    this.scene.time.delayedCall(struck, () => {
      if (!mine()) return;
      const angle = facingAngle(this.dir);
      const [x, y] = [this.container.x + Math.cos(angle) * 26, this.container.y + Math.sin(angle) * 16];
      for (const off of [-16, -6, 6, 16]) spawnFootstepDust(this.scene, x + off, y + 4 - Math.abs(off) / 5);
    });
  }

  /** Where the point of what is held is in this picture, in world pixels. */
  private tipNow(): { x: number; y: number } | null {
    const sheet = this.sheet;
    const tip = sheet?.tips[this.dir]?.[Number(this.sprite.frame.name) % CLIP_SHEETS[sheet.clip].count];
    return tip
      ? { x: this.container.x + this.sprite.x + tip.x, y: this.container.y + this.sprite.y + tip.y }
      : null;
  }

  /** Arrows and bolts of light. In the cave the room says where they go, since there they hurt. */
  private letFly(act: PersonAct, id: number): void {
    const weapon = normalizeSwordId(this.appearance.sword);
    const hit = this.appearance.sword ? swordHit(weapon, act) : null;
    if (!hit?.flies || this.scene.scene.key === 'cave') return;
    this.scene.time.delayedCall(hit.lands[0]!, () => {
      if (this.action?.id === id && this.container.active) this.shoot(act);
    });
  }

  setFishingPhase(phase: FishingPhase, force = false) {
    if (!force && this.fishingPhase === phase) return;
    // Setting the hook is over in a blink; winding in waits for it.
    if (!force && this.fishingPhase === 'strike' && (phase === 'reel' || phase === 'fight')) {
      this.afterStrike = phase;
      return;
    }
    this.fishingPhase = phase;
    this.afterStrike = 'fight';
    if (phase === 'ready') this.fishingPower = 0;
    if (this.isFishing) this.updateAnim(true);
  }

  /** Draws the rod back as far as the throw has power, 0 to 1. */
  setFishingPower(power: number) {
    this.fishingPower = Math.max(0, Math.min(1, power));
    this.setFishingPhase('charge');
    this.updateAnim();
  }

  /** The catch or the loss is still being acted out. */
  get finishesCast(): boolean {
    return this.isFishing && (this.fishingPhase === 'land' || this.fishingPhase === 'miss');
  }

  /** Already getting ready for the next throw. */
  get startsCast(): boolean {
    return this.isFishing && ['ready', 'charge', 'cast'].includes(this.fishingPhase);
  }

  /** Picture the rod is held at while it is drawn back, which is also where the throw goes on from. */
  private get castStart(): number {
    const held = this.isFishing && (this.fishingPhase === 'charge' || this.fishingPhase === 'cast');
    return held ? Math.round(this.fishingPower * CAST_BACK) : 0;
  }

  /** Where the line leaves the drawn rod, in world pixels; null while no rod is on screen. */
  fishingTip() {
    const tips = this.sheet?.tips[this.dir];
    if (!this.isFishing || !tips?.length) return null;
    const { count } = CLIP_SHEETS[this.sheet!.clip];
    const picture = Number(this.sprite.frame.name) % count;
    const tip = tips[picture];
    if (!tip) return null;
    const c = Math.cos(this.sprite.rotation);
    const s = Math.sin(this.sprite.rotation);
    return {
      casting: this.fishingPhase === 'cast' && !(this.sheet!.clip === 'fish_cast' && picture >= CAST_AWAY),
      x: this.container.x + this.sprite.x + tip.x * c - tip.y * s,
      y: this.container.y + this.sprite.y + tip.x * s + tip.y * c,
    };
  }

  setStatus(text: string) {
    this.status?.destroy();
    this.status = null;
    const safe = sanitizeCanvasText(text, 64);
    if (!safe) return;
    this.status = createNameTag(this.scene, safe, 'status', this.tagY - STATUS_GAP);
    this.container.add(this.status);
  }

  say(text: string) {
    const safe = sanitizeCanvasText(text, 140);
    if (!safe) return;
    this.bubble?.destroy();
    this.bubbleTimer?.remove();
    const t = this.scene.add
      .text(0, 0, safe, {
        fontFamily: 'Inter Variable, Inter, system-ui, sans-serif',
        fontSize: '12px',
        color: '#2a2438',
        wordWrap: { width: 170 },
        resolution: 2,
        align: 'center',
      })
      .setOrigin(0.5, 1);
    const w = t.width + 16;
    const h = t.height + 10;
    const g = this.scene.add.graphics();
    g.fillStyle(0x2a2438, 1).fillRoundedRect(-w / 2 - 1, -h - 7, w + 2, h + 2, 8);
    g.fillStyle(0xffffff, 1).fillRoundedRect(-w / 2, -h - 6, w, h, 7);
    g.fillStyle(0xffffff, 1).fillTriangle(-5, -7, 5, -7, 0, -1);
    t.setPosition(0, -11);
    const offset = this.tagY - STATUS_GAP * (this.status ? 2 : 1);
    this.bubble = this.scene.add.container(0, offset, [g, t]);
    this.container.add(this.bubble);
    this.bubbleTimer = this.scene.time.delayedCall(Math.min(8000, 3000 + text.length * 60), () => {
      this.bubble?.destroy();
      this.bubble = null;
    });
  }

  showEmote(emote: string) {
    // Task 46 — cancel any pending dismissal or fade from the previous emote first, so a fresh
    // burst always starts from the bouncing opaque icon instead of a half-faded corpse.
    this.emoteTimer?.remove();
    this.emoteTimer = null;
    this.emoteFade?.remove();
    this.emoteFade = null;
    this.emote?.destroy();
    this.emote = null;
    if (!emote) return;
    if (emote === 'dance') this.danceUntil = this.scene.time.now + EMOTE_LINGER_MS;
    this.emote = this.scene.add
      .text(14, this.tagY + 10, EMOTE_ICON[emote] ?? '', {
        fontSize: '20px',
        resolution: 2,
      })
      .setOrigin(0.5);
    this.container.add(this.emote);
    if (!useUi.getState().reducedMotion) {
      this.emoteFade = this.scene.tweens.add({
        targets: this.emote,
        y: this.emote.y - 10,
        duration: 400,
        yoyo: true,
        repeat: 2,
        ease: 'Sine.easeInOut',
      });
    }
    // Task 46 — the panic/shock emote used to live forever: nothing ever removed `this.emote`.
    // Auto-dismiss after a short linger with a fade-out.
    this.emoteTimer = this.scene.time.delayedCall(EMOTE_LINGER_MS, () => this.dismissEmote());
  }

  /** Task 46 — fades the current emote out (respecting reduced motion) and frees it. */
  private dismissEmote() {
    const art = this.emote;
    this.emote = null;
    this.emoteTimer = null;
    this.emoteFade = null;
    if (!art) return;
    if (useUi.getState().reducedMotion) {
      art.destroy();
      return;
    }
    this.scene.tweens.add({
      targets: art,
      alpha: 0,
      duration: 260,
      onComplete: () => art.destroy(),
    });
  }

  /** What the player carries in this moment: the rod in hand, or sword and rod on the back, sword drawn or not. */
  private propsFor(drawn: boolean): PersonProp[] {
    const { sword, rod } = this.appearance;
    if (this.isFishing) return [{ kind: 'rod', id: rod ?? 'rod_twig', held: true }];
    // Whoever has become somebody else has nothing of their own with them.
    if (this.weaponsTucked() || this.appearance.soul) return [];
    return [
      ...(sword ? [{ kind: 'sword' as const, id: sword, held: drawn }] : []),
      ...(rod ? [{ kind: 'rod' as const, id: rod, held: false }] : []),
    ];
  }

  /** Hands in the lap or on the rod hold no fish. */
  private showsFish(): boolean {
    return !this.sitting && !this.isFishing && (!this.boatSprite || this.standsAboard());
  }

  /** Aboard, people get up to fish and to show off a catch, and sit down again to row. */
  private standsAboard(): boolean {
    return this.isFishing || (this.holdsOverheadTrophy() && !this.moving);
  }

  /** The one place that decides which clip the body plays. */
  private wantedPose(): { clip: PersonClip; props: PersonProp[]; rate: number } {
    const now = this.scene.time.now;
    const pose = (clip: PersonClip, props = this.propsFor(false), rate = 1) => ({ clip, props, rate });
    if (this.vehicle) return pose(vehicleById(this.vehicle)?.kind === 'bicycle' ? 'pedal' : 'ride', []);
    if (this.isDrivingTractor) return pose('sit', []);
    if (this.isFishing)
      return pose(FISHING_CLIP[this.fishingPhase], undefined, this.fishingPhase === 'charge' ? 0 : 1);
    if (this.action) {
      const holds = this.holdsString(now);
      const flies = this.hasWings && !useUi.getState().reducedMotion;
      if (holds && this.drawing && this.moving && !flies) return pose('gcun_draw', this.propsFor(true));
      return pose(this.action.act, this.propsFor(true), holds ? 0 : 1);
    }
    const onWater = this.scene.scene.key === 'ocean' || Boolean(this.boatSprite);
    if (seatedPosture({ sitting: this.sitting, driving: false, onboard: onWater && !this.standsAboard() })) {
      if (!onWater) return pose(this.chair ? 'sit' : this.poopChannel ? 'squat' : 'ground', []);
      if (!isPaddled(this.appearance.boat)) return pose('steer', []);
      return pose(
        'row',
        [{ kind: 'paddle', id: paddleOf(this.appearance.boat), held: true }],
        this.moving ? 1 : 0,
      );
    }
    if (this.moving) {
      // Wings carry the body, so the legs hang still.
      if (this.hasWings && !useUi.getState().reducedMotion)
        return this.holdsOverheadTrophy()
          ? pose('lift')
          : this.combat
            ? pose(this.guardClip(), this.propsFor(true))
            : pose('idle');
      const gait = this.speed >= RUN_FROM ? 'run' : 'walk';
      const lift = this.holdsOverheadTrophy();
      const guarded = this.combat && !lift;
      return pose(
        lift ? `lift_${gait}` : guarded ? `${this.guardClip()}_${gait}` : gait,
        this.propsFor(guarded),
        gait === 'run' ? this.speed / PLAYER_SPEED : 1.25,
      );
    }
    if (this.holdsOverheadTrophy()) return pose('lift');
    if (this.combat) return pose(this.guardClip(), this.propsFor(true));
    if (now < this.danceUntil) return pose('cheer');
    if (this.bubble) return pose('talk');
    return pose('idle');
  }

  private dots(clip: PersonClip, displayed = false): number {
    return dotsFor(
      clip,
      (this.scene.data?.get(STEADY_ZOOM) as number | undefined) ?? this.scene.cameras?.main?.zoom ?? 1,
      this.isSelf ? useUi.getState().graphicsQuality : 'performance',
      displayed,
    );
  }

  private sheetFor(clip: PersonClip, props: PersonProp[], urgent: number, res = this.dots(clip)): Sheet {
    return requestSheet(this.person, clip, [...props, ...wornProps(this.appearance)], {
      res,
      urgent: this.isSelf ? urgent - 1 : urgent,
    });
  }

  updateAnim(force = false) {
    const { clip, props, rate } = this.wantedPose();
    const step = this.isFishing ? `${this.fishingPhase}${this.castStart}` : (this.action?.id ?? 0);
    const res = this.dots(clip, true);
    const id = `${this.personId}|${clip}|${propKey([...props, ...wornProps(this.appearance)])}|${this.dir}|${step}|${res}`;
    if (id !== this.poseId) {
      const sheet = this.sheetFor(clip, props, 3, res);
      if (sheet.ready) {
        this.poseId = id;
        this.show(sheet, rate);
      } else if (this.sheet) {
        // Use the preloaded stance immediately, then upgrade on the same stride.
        if (this.sheet.clip !== clip && res !== this.dots(clip)) {
          const warm = this.sheetFor(clip, props, 3);
          if (warm.ready) {
            this.poseId = '';
            this.show(warm, rate);
          }
        }
        // Still being drawn: keep the last pose, but at least look the right way.
        const waiting = `${this.sheet.key}:${this.dir}`;
        if (this.sprite.anims.currentAnim?.key !== waiting) this.play(waiting, true);
      }
    } else if (this.sprite.anims) this.sprite.anims.timeScale = rate;
    if (!force) return;
    this.updateHeldFishFacing();
    this.updateBackFacing();
  }

  private show(sheet: Sheet, rate: number) {
    const old = this.sheet;
    if (old !== sheet) {
      showSheet(this.scene, sheet);
      this.sheet = sheet;
      this.sprite.setScale((this.ridingTwoWheeler ? RIDER_SCALE : 1) / sheet.res);
      this.sinkTo(HEAD_SINK[sheet.clip] ?? 0);
      if (this.wasDrivingTractor) this.hideBelowCab();
      if (old) leaveSheet(this.scene, old.key);
    }
    // Turning round mid-stride keeps the stride; a new blow starts from the top.
    // And an archer who turns goes on with the shot.
    const held = this.action?.act === sheet.clip && this.holdsString(this.scene.time.now);
    const start = held
      ? (sheet.nocked ?? 0)
      : this.action?.seen && old === sheet
        ? Number(this.sprite.frame.name) % CLIP_SHEETS[sheet.clip].count
        : this.castStart;
    const { count, seconds, loop } = CLIP_SHEETS[sheet.clip];
    this.shownAt = this.scene.time.now - (start / count) * seconds * 1000;
    this.play(`${sheet.key}:${this.dir}`, old?.clip === sheet.clip && loop, start);
    this.sprite.anims.timeScale = useUi.getState().reducedMotion && !this.moving && !this.action ? 0 : rate;
    this.updateHeldFishFacing();
    this.updateBackFacing();
  }

  /** The tractor's cab hides everything below the chest. */
  private hideBelowCab() {
    if (!this.sheet) return;
    const { frame } = CLIP_SHEETS[this.sheet.clip];
    const { res, cell } = this.sheet;
    this.sprite.setCrop(0, 0, cell.w * res, (frame.ground - PERSON_ANCHOR + 17 - cell.y) * res);
  }

  private play(key: string, keepStep: boolean, start = 0) {
    const at = keepStep ? (this.sprite.anims.currentFrame?.index ?? 1) - 1 : start;
    this.sprite.play({ key, startFrame: at });
  }

  /** Bottom edge of the name tag. */
  private get tagY(): number {
    const rest = this.sinkY ? this.restLabelY() : this.baseLabelY;
    return rest + this.boatSeatOffsetY + this.sinkY;
  }

  private sinkTo(offsetY: number) {
    const delta = offsetY - this.sinkY;
    if (!delta) return;
    this.sinkY = offsetY;
    this.label.setY(this.tagY);
    for (const over of [this.status, this.bubble, this.emote]) over?.setY(over.y + delta);
  }

  private setBoatSeatOffset(offsetY: number) {
    const delta = offsetY - this.boatSeatOffsetY;
    if (delta === 0) return;
    this.boatSeatOffsetY = offsetY;
    this.label.setY(this.tagY);
    if (this.status) {
      if (this.status.setY) this.status.setY(this.status.y + delta);
      else this.status.y += delta;
    }
    if (this.bubble) {
      if (this.bubble.setY) this.bubble.setY(this.bubble.y + delta);
      else this.bubble.y += delta;
    }
    if (this.emote) {
      if (this.emote.setY) this.emote.setY(this.emote.y + delta);
      else this.emote.y += delta;
    }
    if (this.heldFishContainer) {
      if (this.heldFishContainer.setY) this.heldFishContainer.setY(this.heldFishContainer.y + delta);
      else this.heldFishContainer.y += delta;
    }
    if (this.backGlowContainer) {
      if (this.backGlowContainer.setY) this.backGlowContainer.setY(this.backGlowContainer.y + delta);
      else this.backGlowContainer.y += delta;
    }
  }

  updateBoat(time: number, frameCtx?: AvatarFrameContext) {
    if (this.scene.scene.key !== 'ocean') {
      if (
        this.boatSprite ||
        this.boatSeatOffsetY !== 0 ||
        this.sprite.rotation !== 0 ||
        this.sprite.x !== 0
      ) {
        this.setBoatSeatOffset(0);
        this.boatLights?.hide();
        this.boatSprite?.destroy();
        this.boatSprite = null;
        this.boatFront?.destroy();
        this.boatFront = null;
        this.dropOar();
        this.shadow.setVisible(true);
        this.sprite.setPosition(0, this.baseSpriteY);
        this.sprite.setRotation(0);
        if (this.backGlowContainer) {
          this.backGlowContainer.setRotation?.(0);
          this.updateBackFacing();
        }
      }
      return;
    }

    this.shadow.setVisible(false);
    const boatId = boatModel(this.appearance.boat);
    const dir = (this.dir >= 0 && this.dir <= 3 ? this.dir : 0) as 0 | 1 | 2 | 3;
    this.setBoatSeatOffset(boatSeatY(boatId, dir));

    // The boat lies under the passenger, and the side nearer to us over their legs.
    const { originX, originY, scale } = boatFrame(boatId);
    this.boatSprite ??= this.scene.add.image(0, 0, ensureBoatTexture(this.scene, boatId, dir));
    this.boatFront ??= this.scene.add.image(0, 0, ensureBoatTexture(this.scene, boatId, dir, true));
    if (this.boatSprite.parentContainer !== this.container) {
      this.container.addAt(this.boatSprite, 0);
      this.container.addAt(this.boatFront, this.container.getIndex(this.sprite) + 1);
    }
    for (const [part, front] of [
      [this.boatSprite, false],
      [this.boatFront, true],
    ] as const) {
      const tex = ensureBoatTexture(this.scene, boatId, dir, front);
      if (part.texture.key !== tex) part.setTexture(tex);
      part.setOrigin(originX, originY).setScale(scale);
    }

    const windKmh = frameCtx ? frameCtx.windSpeedKmh : useUi.getState().weather.windSpeedKmh;
    const reduced = frameCtx ? frameCtx.reducedMotion : useUi.getState().reducedMotion;
    const { x, y } = this.container;
    const pose = boatPose(time, x, y, boatId, dir, this.moving, windKmh, reduced);
    this.boatSprite.setY(pose.heave).setRotation(pose.roll);
    this.boatFront.setY(pose.heave).setRotation(pose.roll);
    if (this.lodTier === 'full') {
      this.boatLights ??= new BoatLights(this.scene);
      this.boatLights.update(boatId, x, y, dir, pose.heave, pose.roll, time);
    } else this.boatLights?.hide();
    // The passenger sways with the hull; labels stay level.
    const seat = this.baseSpriteY + boatSeatY(boatId, dir);
    this.sprite.setPosition(-Math.sin(pose.roll) * seat, Math.cos(pose.roll) * seat + pose.heave);
    this.sprite.setRotation(pose.roll);
    this.updateOar(dir);

    if (this.moving && isPaddled(boatId) && !reduced && !this.standsAboard()) {
      // By the arms themselves, which stand still whenever the boat does.
      const stroke = this.sprite.anims.getProgress();
      if (catchesWater(this.strokeAt, stroke)) splashPaddle(this.scene, x, y, dir, this.lodTier !== 'full');
      this.strokeAt = stroke;
    }
  }

  private updateOar(dir: number) {
    if (this.sheet?.clip !== 'row') return void this.oar?.setVisible(false);
    const sheet = requestSheet(
      this.person,
      'row',
      [{ kind: 'paddle', id: paddleOf(this.appearance.boat) + OUTER, held: true }],
      {
        res: this.sheet.res,
        urgent: this.isSelf ? 2 : 3,
      },
    );
    if (!sheet.ready) return void this.oar?.setVisible(false);
    if (this.oarSheet !== sheet) {
      showSheet(this.scene, sheet);
      if (this.oarSheet) leaveSheet(this.scene, this.oarSheet.key);
      this.oarSheet = sheet;
    }
    const picture = this.sprite.frame.name;
    if (!this.oar) this.container.add((this.oar = this.scene.add.image(0, 0, sheet.key, picture)));
    this.oar.setTexture(sheet.key, picture);
    this.oar
      .setScale(this.sprite.scaleX)
      .setPosition(this.sprite.x, this.sprite.y)
      .setRotation(this.sprite.rotation)
      .setVisible(true);
    // The paddle is on the right: whoever goes left has the boat between it and us.
    if (dir === 1) this.container.moveBelow(this.oar, this.boatSprite!);
    else this.container.moveAbove(this.oar, this.boatFront!);
  }

  private dropOar() {
    this.oar?.destroy();
    this.oar = null;
    if (this.oarSheet) leaveSheet(this.scene, this.oarSheet.key);
    this.oarSheet = null;
  }

  update(dtMs: number, time: number, frameCtx?: AvatarFrameContext) {
    const reduced = frameCtx ? frameCtx.reducedMotion : useUi.getState().reducedMotion;
    const allowDust = frameCtx ? frameCtx.allowDust : true;
    const isLite = (frameCtx?.lod ?? this.lodTier) === 'lite';
    const lampBrightness =
      frameCtx !== undefined
        ? frameCtx.lampBrightness
        : (() => {
            const w = useUi.getState().weather;
            return calculateBienHoaLighting(w.solarHour, w).lampBrightness;
          })();
    const inFarmScene = this.scene.scene.key === 'farm' || this.scene.scene.key === 'farm_valley';
    const drivingTractor = Boolean(this.isDrivingTractor) && inFarmScene;
    // Combat one-shots self-terminate and hand the sprite back to the walk/idle/guard state.
    this.night = lampBrightness;
    this.readyBlows(time);
    this.blowSeen(time);
    if (this.swordFx.length) this.swordFx = this.swordFx.filter((fx) => fx.update(time));
    if (this.vanish && !this.vanish.update(time)) this.vanish = null;
    const soul = this.lodTier === 'offscreen' ? null : (this.appearance.soul ?? null);
    if (this.aura && this.aura.of !== soul) {
      this.aura.show.destroy();
      this.aura = null;
    }
    if (soul) {
      this.aura ??= { of: soul, show: soulAura(this.scene, soul) };
      const { x, y } = this.container;
      this.aura.show.update(time, { x, y }, this.moving, this.soulShare);
    }
    this.updateDraw(dtMs, time);
    if (this.action) {
      this.action.over = time >= this.action.landed;
      // Walking off cuts the way back to the guard short.
      if (time >= this.action.until || (this.action.over && this.moving)) this.action = null;
    }
    const next = this.isFishing ? FISHING_NEXT[this.fishingPhase] : undefined;
    if (
      next &&
      this.sheet?.clip === FISHING_CLIP[this.fishingPhase] &&
      time - this.shownAt >= CLIP_SHEETS[this.sheet.clip].seconds * 1000
    )
      this.setFishingPhase(this.fishingPhase === 'strike' ? this.afterStrike : next, true);
    // Task 52 — entering or leaving a weapon-free state (mount/dismount, stand up, hop off the
    // boat) swaps the atlas immediately, so the weapon reappears the frame it is legal again.
    const tucked = this.weaponsTucked();
    if (tucked !== this.weaponsTuckedState) {
      this.weaponsTuckedState = tucked;
      this.updateAnim(true);
    }
    this.updateAnim();
    this.updatePoopPresentation(time);
    this.updateMood(time);
    const driving =
      !drivingTractor && Boolean(this.vehicle) && (this.scene.scene.key === 'town' || inFarmScene);
    if (driving && !this.vehicleLights && !isLite) this.vehicleLights = new VehicleLights(this.scene);
    if (isLite) {
      this.vehicleLights?.hide();
    } else {
      this.vehicleLights?.update(
        driving ? this.vehicle : '',
        this.container.x,
        this.container.y,
        this.dir,
        lampBrightness,
      );
    }
    const def = this.vehicle ? vehicleById(this.vehicle) : undefined;
    const riding = driving && def?.mounting.hideAvatar === false;
    if (riding !== this.ridingTwoWheeler) {
      this.ridingTwoWheeler = riding;
      if (this.sheet) this.sprite.setScale((riding ? RIDER_SCALE : 1) / this.sheet.res);
      this.updateBackFacing();
      if (!riding) {
        this.sprite.setPosition(0, this.baseSpriteY);
        this.container.sendToBack(this.shadow);
      }
    }
    if (drivingTractor !== this.wasDrivingTractor) {
      this.wasDrivingTractor = drivingTractor;
      this.sprite.setCrop();
      this.sprite.setPosition(0, this.baseSpriteY);
      this.label.setY(this.tagY);
    }

    this.sprite.setVisible(!driving || riding);
    if (this.shadow) this.shadow.y = !driving && !drivingTractor ? SOLE_Y : 0;
    this.heldFishContainer?.setVisible(!driving && !drivingTractor && this.showsFish());
    this.backGlowContainer?.setVisible((!driving && !drivingTractor) || riding);

    if (drivingTractor) {
      const step = reduced ? 0 : this.moving ? Math.floor(time / 115) % 4 : Math.floor(time / 480) % 2;
      const dir = this.dir >= 0 && this.dir <= 3 ? this.dir : 0;
      const texKey = tractorTextureKey(this.tractorTier > 0 ? this.tractorTier : 1);
      const frameIdx = dir * 4 + step;

      const tractorFrameKey = `${texKey}:${dir}:${step}`;
      if (this.scene.textures.exists(texKey)) {
        if (!this.tractorSprite) {
          this.tractorSprite = this.scene.add.image(0, 2, texKey, frameIdx).setOrigin(0.5, 0.88);
          this.container.addAt(this.tractorSprite, 1);
          this.lastTractorFrameKey = '';
        }
        if (this.lastTractorFrameKey !== tractorFrameKey || !this.tractorSprite.visible) {
          this.tractorSprite.setTexture(texKey, frameIdx).setVisible(true);
        }
      }

      if (this.lastTractorFrameKey !== tractorFrameKey) {
        this.lastTractorFrameKey = tractorFrameKey;
        // Position seated player avatar cleanly inside open tractor cab!
        const bounce = !reduced && step % 2 === 1 ? -1 : 0;
        const seatX = dir === 1 ? 11 : dir === 2 ? -11 : 0;
        const seatY = -48 + bounce;
        this.hideBelowCab();
        this.sprite.setPosition(seatX, seatY);
        this.label.setY(this.baseLabelY - 12);
        if (this.tractorSprite) {
          if (dir === 0) {
            this.container.moveBelow(this.sprite, this.tractorSprite);
          } else {
            this.container.moveAbove(this.sprite, this.tractorSprite);
          }
        }
        this.container.bringToTop(this.label);
      }

      // Warm additive headlamp glow in front of tractor at dusk/night!
      if (!isLite && lampBrightness > 0.06 && this.scene.textures.exists('glow:farm_lantern')) {
        if (!this.tractorHeadlight) {
          this.tractorHeadlight = this.scene.add
            .image(0, 0, 'glow:farm_lantern')
            .setOrigin(0.5)
            .setDepth(2705)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setScale(1.15);
        }
        const hlX = this.container.x + (dir === 1 ? -34 : dir === 2 ? 34 : 0);
        const hlY = this.container.y + (dir === 0 ? 18 : dir === 3 ? -48 : -14);
        this.tractorHeadlight
          .setPosition(Math.round(hlX), Math.round(hlY))
          .setAlpha(lampBrightness * 0.85)
          .setVisible(true);
      } else {
        this.tractorHeadlight?.setVisible(false);
      }
    } else {
      this.tractorSprite?.setVisible(false);
      this.tractorHeadlight?.setVisible(false);
    }

    const frame = driving && this.moving && !reduced ? 1 + (Math.floor(time / 140) % 3) : 0;
    const ride = driving ? rideOf(this.vehicle) : null;
    if (driving) {
      const key = ensureVehicleTexture(this.scene, this.vehicle, this.dir, frame);
      if (!this.vehicleSprite) {
        this.vehicleSprite = this.scene.add.image(0, VEHICLE_Y, key).setScale(ROAD_SCALE);
        this.container.addAt(this.vehicleSprite, 1);
      }
      if (this.vehicleSprite.texture?.key !== key) this.vehicleSprite.setTexture(key);
      if (this.vehicle !== this.vehicleShown) {
        this.vehicleShown = this.vehicle;
        const scale = ride ? 1 / RIDE_DOTS : ROAD_SCALE / vehicleDensity(this.vehicle);
        this.vehicleSprite.setScale(scale).setY(ride ? -ride.ground : VEHICLE_Y);
      }
      if (this.vehicleSprite.visible !== true) this.vehicleSprite.setVisible(true);
      if (ride?.seat || (!ride && riding && (this.dir === 0 || this.dir === 3))) {
        // What lies before the rider goes over their legs.
        const front = ensureVehicleTexture(this.scene, this.vehicle, this.dir, frame, true);
        if (!this.vehicleFront) {
          this.vehicleFront = this.scene.add.image(0, 0, front);
          this.container.add(this.vehicleFront);
        }
        if (this.vehicleFront.texture?.key !== front) this.vehicleFront.setTexture(front);
        this.vehicleFront.setScale(this.vehicleSprite.scale).setY(this.vehicleSprite.y).setVisible(true);
        this.container.moveAbove(this.vehicleFront, this.sprite);
      } else this.vehicleFront?.setVisible(false);
    } else if (this.vehicleSprite?.visible) {
      this.vehicleSprite.setVisible(false);
      this.vehicleFront?.setVisible(false);
    }
    if (drivingTractor) {
      this.shadow?.setScale?.(1.35, 1.15);
      this.shadow?.setAlpha?.(0.88);
      if (this.moving && !reduced && allowDust) {
        this.dustTimer += dtMs;
        if (this.dustTimer >= 165) {
          this.dustTimer = 0;
          spawnFootstepDust(this.scene, this.container.x, this.container.y + 4);
        }
      }
      return;
    }

    if (this.scene.scene.key !== 'ocean') {
      if (
        this.boatSprite ||
        this.boatSeatOffsetY !== 0 ||
        this.sprite.rotation !== 0 ||
        this.sprite.x !== 0
      ) {
        this.updateBoat(time);
      }
    }

    if (this.scene.scene.key === 'ocean') {
      this.updateBoat(time, frameCtx);
      if (this.moving && !reduced && allowDust) {
        this.dustTimer += dtMs;
        if (this.dustTimer >= 180) {
          this.dustTimer = 0;
          spawnWaterWake(this.scene, this.container.x, this.container.y, this.dir);
        }
      }
      if (this.backGlowContainer) {
        const isLeft = this.dir === 1;
        const isRight = this.dir === 2;
        const relX = isLeft ? 10 : isRight ? -10 : 0;
        this.backGlowContainer.setPosition(this.sprite.x + relX, this.sprite.y + 4);
        this.backGlowContainer.setRotation?.(this.sprite.rotation);
      }
    } else if (this.moving) {
      if (this.hasWings && !driving && !reduced) {
        const flyBob = Math.sin(time * 0.0055 + this.breathSeed) * 1.5;
        const targetHoverY = -12 + flyBob;
        const liftSpeed = Math.min(1, dtMs * 0.008);
        this.flightHoverY = Phaser.Math.Linear(this.flightHoverY, targetHoverY, liftSpeed);

        const targetTilt = this.dir === 1 ? -0.09 : this.dir === 2 ? 0.09 : 0;
        this.flightTilt = Phaser.Math.Linear(this.flightTilt, targetTilt, Math.min(1, dtMs * 0.012));

        this.sprite.y = this.baseSpriteY + this.flightHoverY;
        this.sprite.setRotation(this.flightTilt);

        const shadowScale = Math.max(0.38, 1 - Math.abs(this.flightHoverY) * 0.05);
        const shadowAlpha = Math.max(0.32, 1 - Math.abs(this.flightHoverY) * 0.052);
        this.shadow?.setScale?.(shadowScale, shadowScale);
        this.shadow?.setAlpha?.(shadowAlpha);

        for (const tw of this.wingTweens) {
          tw.setTimeScale(2.2);
        }

        this.flightSparkleTimer += dtMs;
        if (this.flightSparkleTimer >= 100) {
          this.flightSparkleTimer = 0;
          this.spawnFlightSparkle();
        }
        this.dustTimer = 0;
      } else {
        this.flightTilt = 0;
        this.sprite.setRotation(0);
        this.flightHoverY = 0;
        this.sprite.y = this.baseSpriteY;
        this.shadow?.setScale?.(1, 1);
        this.shadow?.setAlpha?.(1);

        if (!reduced && allowDust) {
          this.dustTimer += dtMs;
          if (this.dustTimer >= 180) {
            this.dustTimer = 0;
            if (!driving) {
              this.stepFoot = !this.stepFoot;
              const footOffset = this.stepFoot ? 4 : -4;
              const dustX =
                this.dir === 1
                  ? this.container.x + 3
                  : this.dir === 2
                    ? this.container.x - 3
                    : this.container.x + footOffset;
              spawnFootstepDust(this.scene, dustX, this.container.y);
              // The great sabre is dragged along, and its point raises dust as well.
              if (this.sheet?.clip === 'ganc_run') {
                const tip = this.sheet.tips[this.dir]?.[0];
                if (tip) spawnFootstepDust(this.scene, this.container.x + tip.x, this.container.y);
              }
            }
          }
        }
      }
      if (this.backGlowContainer) {
        if (riding) {
          this.backGlowContainer.setRotation?.(0);
          const isLeft = this.dir === 1;
          const isRight = this.dir === 2;
          const bounce =
            isLeft || isRight
              ? [0, 1, 0, -1][(this.moving && !reduced ? 1 + (Math.floor(time / 140) % 3) : 0) % 4]!
              : 0;
          const relX = isLeft ? 9 : isRight ? -9 : 0;
          this.backGlowContainer.setPosition(relX, this.riderFxY() + bounce);
        } else {
          this.backGlowContainer.y = this.sprite.y + 4;
          this.backGlowContainer.setRotation?.(this.sprite.rotation);
        }
      }
    } else {
      this.dustTimer = 0;
      if (!reduced) {
        if (this.hasWings && !driving) {
          const landSpeed = Math.min(1, dtMs * 0.007);
          this.flightHoverY = Phaser.Math.Linear(this.flightHoverY, 0, landSpeed);
          this.flightTilt = Phaser.Math.Linear(this.flightTilt, 0, Math.min(1, dtMs * 0.012));
          this.sprite.setRotation(this.flightTilt);

          if (Math.abs(this.flightHoverY) < 0.2) {
            this.flightHoverY = 0;
            this.sprite.setRotation(0);
            this.sprite.y = this.baseSpriteY + Math.sin(time * 0.0035 + this.breathSeed) * 0.75;
            this.shadow?.setScale?.(1, 1);
            this.shadow?.setAlpha?.(1);
          } else {
            this.sprite.y = this.baseSpriteY + this.flightHoverY;
            const shadowScale = Math.max(0.38, 1 - Math.abs(this.flightHoverY) * 0.05);
            const shadowAlpha = Math.max(0.32, 1 - Math.abs(this.flightHoverY) * 0.052);
            this.shadow?.setScale?.(shadowScale, shadowScale);
            this.shadow?.setAlpha?.(shadowAlpha);
          }

          for (const tw of this.wingTweens) {
            tw.setTimeScale(1.0);
          }
        } else {
          this.flightHoverY = 0;
          this.flightTilt = 0;
          this.sprite.setRotation(0);
          this.sprite.y = this.baseSpriteY + Math.sin(time * 0.0035 + this.breathSeed) * 0.75;
          this.shadow?.setScale?.(1, 1);
          this.shadow?.setAlpha?.(1);
        }
      } else {
        this.flightHoverY = 0;
        this.flightTilt = 0;
        this.sprite.setRotation(0);
        this.sprite.y = this.baseSpriteY;
        this.shadow?.setScale?.(1, 1);
        this.shadow?.setAlpha?.(1);
      }
      if (this.backGlowContainer) {
        if (riding) {
          this.backGlowContainer.setRotation?.(0);
          const isLeft = this.dir === 1;
          const isRight = this.dir === 2;
          const relX = isLeft ? 9 : isRight ? -9 : 0;
          this.backGlowContainer.setPosition(relX, this.riderFxY());
        } else {
          this.backGlowContainer.y = this.sprite.y + 4;
          this.backGlowContainer.setRotation?.(this.sprite.rotation);
        }
      }
    }

    this.placeBodyFx(time);
    const flightLift = this.hasWings && !driving && !useUi.getState().reducedMotion ? this.flightHoverY : 0;
    this.label.setY(this.tagY + flightLift);

    if (riding) {
      // Only the wheels and reindeer move on the Christmas sheets. Their
      // handholds do not bounce with the suspension of the other bikes.
      const bounce = ride ? 0 : [0, -0.11, 0.22, -0.05][frame]! * ROAD_SCALE;
      const seat = riderSeat(this.vehicle, this.dir, this.sheet?.grip?.[this.dir]);
      this.sprite.setPosition(seat.x, seat.y + bounce).setRotation(0);
    }
    if (this.heldFishContainer) {
      if (!reduced && !isLite) {
        const bob = Math.sin(time * 0.0035 + this.breathSeed) * 1.5;
        const verticalShift =
          this.boatSeatOffsetY !== 0 ? this.boatSeatOffsetY : this.sprite.y - this.baseSpriteY;
        const targetY = this.heldFishBaseY + verticalShift + bob;
        if (this.heldFishContainer.setY) this.heldFishContainer.setY(targetY);
        else this.heldFishContainer.y = targetY;
        this.heldFishContainer.setRotation?.(this.sprite.rotation);
      } else {
        const verticalShift = this.boatSeatOffsetY !== 0 ? this.boatSeatOffsetY : 0;
        const targetY = this.heldFishBaseY + verticalShift;
        if (this.heldFishContainer.setY) this.heldFishContainer.setY(targetY);
        else this.heldFishContainer.y = targetY;
        this.heldFishContainer.setRotation?.(0);
      }
    }
    if (this.isFishing && !this.boatSprite) this.sprite.y = this.baseSpriteY;
  }

  destroy() {
    this.dropFx(true);
    this.vehicleLights?.destroy();
    this.tractorHeadlight?.destroy();
    this.tractorHeadlight = null;
    this.tractorSprite?.destroy();
    this.tractorSprite = null;
    this.boatLights?.destroy();
    this.aura?.show.destroy();
    this.aura = null;
    if (this.sheet) leaveSheet(this.scene, this.sheet.key);
    this.sheet = null;
    this.bubbleTimer?.remove();
    this.emoteTimer?.remove();
    this.emoteFade?.remove();
    this.emote?.destroy();
    this.clearHeldFishEffects();
    this.clearBackEffects();
    this.heldFishContainer?.destroy();
    this.backGlowContainer?.destroy();
    this.boatFront?.destroy();
    this.boatFront = null;
    this.dropOar();
    this.boatSprite?.destroy();
    this.boatSprite = null;
    this.container.destroy();
  }
}

const parseAppearance = (raw: string): Appearance => parseSafeAppearance(raw);

/** Nobody goes into the Jade Cave with empty hands: whoever brings no sword is lent the bamboo one. */
const armed = (scene: Phaser.Scene, a: Appearance): Appearance =>
  a.sword || scene.scene.key !== 'cave' ? a : { ...a, sword: 'sword_training' };

/**
 * Renders all players in the current room. The local player is predicted with the same movement
 * function the server uses and reconciled against authoritative state; others are interpolated.
 */
export class PlayerLayer {
  private scripted = new Map<
    string,
    { from: { x: number; y: number }; to: { x: number; y: number }; elapsed: number; duration: number }
  >();
  scriptedMove(sid: string, from: { x: number; y: number }, to: { x: number; y: number }, duration: number) {
    this.scripted.set(sid, { from: { x: from.x, y: from.y }, to, elapsed: 0, duration });
  }
  clearScripted(sid?: string) {
    if (sid) this.scripted.delete(sid);
    else this.scripted.clear();
  }
  avatars = new Map<string, Avatar>();
  self: Avatar | null = null;
  selfSessionId = '';
  private input: MoveInput = { x: 0, y: 0 };
  private seq = 0;
  private prediction: MovementPrediction | null = null;
  private sendAcc = 0;
  private lastSent: MoveInput | null = null;
  private inputPacer = new InputSendPacer();
  private cleanup: (() => void)[] = [];
  private playerCleanup = new Map<string, (() => void)[]>();
  private world: { width: number; height: number; blockers: Rect[]; speed?: number };
  private $: ReturnType<typeof getStateCallbacks> | undefined;
  private crowdLod = new AdaptiveCrowdController();
  private readonly remotePeerPool: PeerPositionRef[] = [];
  private remotePeersScratch: PeerPositionRef[] = [];
  private readonly viewportScratch: ViewportRect = { left: 0, right: 0, top: 0, bottom: 0 };
  private readonly selfCtxScratch: AvatarFrameContext = {
    reducedMotion: false,
    windSpeedKmh: 0,
    lampBrightness: 0,
    allowDust: true,
    lod: 'full',
  };
  private readonly remoteFullCtxScratch: AvatarFrameContext = {
    reducedMotion: false,
    windSpeedKmh: 0,
    lampBrightness: 0,
    allowDust: true,
    lod: 'full',
  };
  private readonly remoteLiteCtxScratch: AvatarFrameContext = {
    reducedMotion: false,
    windSpeedKmh: 0,
    lampBrightness: 0,
    allowDust: false,
    lod: 'lite',
  };
  /** The guard came up on its own with a blow, so it also comes down on its own. */
  private guardByBlow = false;
  private lastBlowAt = 0;
  /** Set while the strike key or button is held down; says which side to strike towards, if any. */
  blowHeld: (() => number | undefined) | null = null;
  /** Since when it is held, and since when a step is asked for. Whichever came last is what the player wants. */
  private heldSince = -1;
  private stepSince = -1;
  private lastSelfMoveX = Number.NaN;
  private lastSelfMoveY = Number.NaN;
  private lastRealFrameAt = 0;
  public lastCrowdSummary: CrowdFrameSummary | null = null;
  /** What lies on the floor here. */
  private poopWorld: PoopWorld;
  /** Task 36 — banked walking distance until the next soiled skid smear. */
  private skidCarry = 0;
  /** Task 39 — decals dropped since the last wash; capped to a short 1-2 smear burst. */
  private skidDropped = 0;
  /**
   * Task 62 — consecutive soiled accidents since the last successful toilet visit (or bath).
   * Reset ONLY by completing the channel cleanly or by clearing the soiled flag; toggling,
   * key spam and re-soiling never decrement it, so at {@link MAX_SOILED_ACCIDENTS} the spot
   * squat is refused until the player actually relieves themselves properly.
   */
  private soiledAccidents = 0;
  /** How long a full belly has been held. */
  private fuseMs = 0;
  /** Whether the room has been told that the count-down runs. */
  private urgent = false;
  private grossedAcc = 0;

  constructor(
    private scene: Phaser.Scene,
    private room: Room,
    world: { width: number; height: number; blockers: Rect[]; speed?: number },
    private onSelfMove?: (x: number, y: number) => void,
  ) {
    this.world = world;
    this.selfSessionId = room.sessionId;
    this.$ = getStateCallbacks(room);
    this.poopWorld = new PoopWorld(
      scene,
      () => this.self?.userId,
      () => this.tryCleanPoop(),
    );
    if (this.$) {
      const { piles } = this.$(room.state as never) as unknown as {
        piles?: {
          onAdd: (cb: (pile: PileInfo, id: string) => void, immediate?: boolean) => () => void;
          onRemove: (cb: (pile: PileInfo, id: string) => void) => () => void;
        };
      };
      if (piles)
        this.cleanup.push(
          piles.onAdd((pile, id) => this.poopWorld.add(id, pile), true),
          piles.onRemove((_pile, id) => this.poopWorld.remove(id)),
        );
      const players = (
        this.$(room.state as never) as unknown as {
          players: {
            onAdd: (cb: (p: PlayerSnapshot, k: string) => void, immediate?: boolean) => () => void;
            onRemove: (cb: (p: PlayerSnapshot, k: string) => void) => () => void;
          };
        }
      ).players;
      this.cleanup.push(players.onAdd((p, sid) => this.add(p, sid), true));
      this.cleanup.push(
        players.onRemove((_p, sid) => {
          this.playerCleanup.get(sid)?.forEach((fn) => fn());
          this.playerCleanup.delete(sid);
          if (this.avatars.get(sid) === this.self) {
            this.self = null;
            this.prediction = null;
            this.lastSelfMoveX = Number.NaN;
            this.lastSelfMoveY = Number.NaN;
          }
          this.avatars.get(sid)?.destroy();
          this.avatars.delete(sid);
        }),
      );
    }
    this.cleanup.push(
      room.onMessage('chat', (m: { from: string; text: string }) => this.avatars.get(m.from)?.say(m.text)),
    );

    this.cleanup.push(
      room.onMessage('poop:boom', (m: { from: string }) => {
        const av = this.avatars.get(m.from);
        if (av && av !== this.self) this.blast(av);
      }),
      room.onMessage('poop:cleaned', ({ userId, name }: { userId: string; name: string }) =>
        useUi.getState().toast({
          kind: 'success',
          title: 'Đã dọn dẹp! 🧹',
          body:
            userId === this.self?.userId ? 'Bạn đã dọn bãi của mình.' : `Bạn đã dọn giúp bãi của ${name}.`,
        }),
      ),
    );

    // Fallback sync: also inspect current room state directly if players already exist
    const rawState = room.state as unknown as { players?: Map<string, PlayerSnapshot> };
    if (rawState?.players && typeof rawState.players.forEach === 'function') {
      rawState.players.forEach((p, sid) => {
        if (!this.avatars.has(sid)) {
          this.add(p, sid);
        }
      });
    }

    // Also listen to state updates in case initial snapshot was delayed or SchemaSerializer is absent
    const onState = (state: unknown) => {
      const s = state as { players?: Map<string, PlayerSnapshot>; simulationTime?: number };
      const receivedAt = performance.now();
      if (s?.players && typeof s.players.forEach === 'function') {
        s.players.forEach((p, sid) => {
          if (!this.avatars.has(sid)) {
            this.add(p, sid);
          }
          const avatar = this.avatars.get(sid);
          if (!this.$ && avatar && avatar === this.self && !this.scripted.has(sid)) {
            this.prediction?.reconcile(p, this.world);
          } else if (avatar && avatar !== this.self && s.simulationTime !== undefined) {
            avatar.pushRemoteSnapshot(p.x, p.y, p.dir, p.moving, s.simulationTime, receivedAt);
          }
        });
      }
    };
    room.onStateChange(onState as never);
    this.cleanup.push(() => {
      room.onStateChange.remove(onState as never);
    });
  }

  setWorldBlockers(blockers: Rect[]) {
    this.world = { ...this.world, blockers };
  }

  setWorldSpeed(speed: number) {
    if (this.world.speed === speed) return;
    this.world = { ...this.world, speed };
  }

  saySelf(text: string) {
    this.self?.say(text);
  }

  setSelfHeldFish(heldFish: { speciesId: string; sizeCm: number } | null) {
    if (!this.self) return;
    this.self.heldFish = heldFish;
    const a = this.self.appearance;
    this.self.setAppearance({ ...a, heldFish });
  }

  setSelfFishing(isFishing: boolean, facingDir?: number) {
    if (!this.self) return;
    if (facingDir !== undefined) this.self.dir = facingDir;
    if (this.self.isFishing !== isFishing) this.self.setAppearance({ ...this.self.appearance, isFishing });
    if (facingDir !== undefined) this.self.setFacing(facingDir);
  }

  setSelfFishingPhase(phase: FishingPhase) {
    this.self?.setFishingPhase(phase);
  }

  setSelfFishingPower(power: number) {
    this.self?.setFishingPower(power);
  }

  /** What another angler's body does, as the room reports it. */
  showAngler(sessionId: string, pose: unknown, dir?: number) {
    const av = this.avatars.get(sessionId);
    if (!av || sessionId === this.selfSessionId || !isAnglerPose(pose)) return;
    if (!av.isFishing) {
      // Everything but taking the rod out belongs to a cast somebody already saw.
      if (pose !== 'ready') return;
      if (dir !== undefined) av.setFacing(dir);
      av.setAppearance({ ...av.appearance, isFishing: true });
    }
    if (pose === 'charge') av.setFishingPower(1);
    else av.setFishingPhase(pose);
  }

  /** Another angler puts the rod away, once the catch or the loss has been seen. */
  stopAngler(sessionId: string) {
    const av = this.avatars.get(sessionId);
    if (!av) return;
    const stop = () => av.setAppearance({ ...av.appearance, isFishing: false });
    if (!av.finishesCast) return stop();
    this.scene.time.delayedCall(700, () => {
      if (this.avatars.get(sessionId) === av && !av.startsCast) stop();
    });
  }

  private add(p: PlayerSnapshot, sid: string) {
    if (!this.scene.sys || !this.scene.sys.displayList || !this.scene.scene.isActive()) return;
    if (this.avatars.has(sid)) return;
    try {
      const myId = useUi.getState().myUserId;
      const isSelf = sid === this.selfSessionId || (Boolean(myId) && p.userId === myId);
      const av = new Avatar(
        this.scene,
        p.userId,
        p.name,
        armed(this.scene, parseAppearance(p.appearance)),
        p.x,
        p.y,
        isSelf,
      );
      av.witness = (act, charge) => this.witness?.(av, act, charge);
      av.goal = (reach) => this.goal?.(av, reach) ?? null;
      av.vehicle = p.vehicle || '';
      av.isDrivingTractor = Boolean(p.isDrivingTractor);
      av.tractorTier = Number(p.tractorTier ?? 0);
      av.sitting = Boolean(p.sitting);
      av.chair = Boolean(p.chair);
      if (p.speed !== undefined) av.speed = p.speed;
      if (!isSelf) av.setCombat(Boolean(p.stance));
      av.setSoiled(isSelf ? useUi.getState().isSoiled : Boolean(p.soiled));
      // A reconnecting client keeps its soiled pants: re-assert the flag if the fresh state lost it.
      if (isSelf && useUi.getState().isSoiled && !p.soiled) this.room.send('soiled', { soiled: true });
      av.belly = Number(p.belly ?? BELLY.calm);
      if (isSelf) useUi.getState().setStinky(av.belly === BELLY.stinky);
      av.setStatus(p.status);
      av.container.setAlpha(p.connected ? 1 : 0.45);
      this.avatars.set(sid, av);
      if (isSelf) {
        if (this.scene.scene.key === 'farm' || this.scene.scene.key === 'farm_valley') {
          const farmStore = useFarmUi.getState();
          farmStore.setTractorDriving(av.isDrivingTractor);
          if (av.tractorTier > 0) farmStore.setTractorTier(av.tractorTier as TractorTier);
          if (p.tractorMode) farmStore.setTractorMode(p.tractorMode as TractorSweepMode);
        }
        if (p.speed !== undefined) this.setWorldSpeed(p.speed);
        this.self = av;
        this.prediction = new MovementPrediction({ x: p.x, y: p.y });
        this.lastSelfMoveX = Number.NaN;
        this.lastSelfMoveY = Number.NaN;
        this.seq = p.seq;
        this.lastSent = null;
        this.sendAcc = 50;
        this.inputPacer.reset(performance.now());
        if (this.scene.scene.key !== 'apartment') {
          const cam = this.scene.cameras.main;
          cam.setRoundPixels(false);
          cam.centerOn(p.x, p.y);
          cam.startFollow(av.container, false, 0.24, 0.24);
        }
      }
      if (this.$) {
        const $p = this.$(p as never) as unknown as Callbacks;
        this.playerCleanup.set(sid, [
          $p.onChange(() => {
            av.vehicle = p.vehicle || '';
            av.isDrivingTractor = Boolean(p.isDrivingTractor);
            av.tractorTier = Number(p.tractorTier ?? 0);
            if (p.speed !== undefined) av.speed = p.speed;
            if (isSelf && !this.scripted.has(sid)) {
              const key = this.scene.scene.key;
              if (key === 'farm' || key === 'farm_valley') {
                const farmStore = useFarmUi.getState();
                farmStore.setTractorDriving(av.isDrivingTractor);
                if (av.tractorTier > 0) farmStore.setTractorTier(av.tractorTier as TractorTier);
                if (p.tractorMode) farmStore.setTractorMode(p.tractorMode as TractorSweepMode);
              }
              // Task 62 — the re-asserted speed keeps the soiled ×0.7 debuff in every room.
              this.world.speed = this.selfWorldSpeed(av, p, useUi.getState().isSoiled);
              if (p.speed !== undefined) this.setWorldSpeed(p.speed);
              this.prediction?.reconcile(p, this.world);
            } else {
              av.target = { x: p.x, y: p.y };
              if (!(this.room.state as { simulationTime?: number }).simulationTime) {
                if (!av.isFishing) av.dir = p.dir;
                av.moving = p.moving;
                av.updateAnim();
              }
            }
            av.container.setAlpha(p.connected ? 1 : 0.45);
          }),
          $p.listen('appearance', (v) => {
            const next = armed(this.scene, parseAppearance(String(v)));
            // The rod goes away when the angler says so, not when the wardrobe or the catch is saved.
            if (av.isFishing) next.isFishing = true;
            if (isSelf && av.heldFish) next.heldFish = av.heldFish;
            av.setAppearance(isSelf && this.dressed ? this.dressed(next) : next);
          }),
          $p.listen('status', (v) => av.setStatus(String(v ?? ''))),
          $p.listen('emote', (v) => av.showEmote(String(v ?? ''))),
          $p.listen('sitting', (v) => {
            av.chair = Boolean(p.chair);
            av.setSitting(Boolean(v));
          }),
          $p.listen('chair', (v) => {
            av.chair = Boolean(v);
            av.updateAnim(true);
          }),
          // The player's own blows are shown the moment the key goes down.
          $p.listen('stance', (v) => {
            if (!isSelf) av.setCombat(Boolean(v));
          }),
          $p.listen('actSeq', () => {
            if (isSelf || !isPersonAct(p.act) || !av.combat) return;
            av.dir = p.dir;
            // Taken and let go within one message of the room: it was held all the same.
            av.strike(p.act, this.scene.time.now, false, (p.draw ?? 0) > 0);
            if (p.draw === 2) av.letGo(this.scene.time.now, (p.charge ?? 0) / 100);
          }),
          $p.listen('draw', (v) => {
            if (isSelf) return;
            if (v === 2) av.letGo(this.scene.time.now, (p.charge ?? 0) / 100);
            else if (!v && av.drawing) av.rest();
          }),
          $p.listen('soiled', (v) => {
            const soiled = Boolean(v);
            av.setSoiled(soiled);
            if (isSelf) useUi.getState().setSoiled(soiled);
          }),
          $p.listen('belly', (v) => {
            av.belly = Number(v ?? BELLY.calm);
            if (isSelf) useUi.getState().setStinky(av.belly === BELLY.stinky);
          }),
        ]);
      }
    } catch (err) {
      console.warn('[PlayerLayer] error adding avatar:', err);
    }
  }

  setInput(input: MoveInput) {
    this.input = clampInput(input);
  }

  getSelfWorldPosition(): { x: number; y: number } | null {
    if (this.prediction) return { ...this.prediction.position };
    if (this.self) return { x: this.self.container.x, y: this.self.container.y };
    return null;
  }

  getWorldConfig(): Readonly<{ width: number; height: number; blockers: Rect[]; speed: number }> {
    return {
      width: this.world.width,
      height: this.world.height,
      blockers: this.world.blockers,
      speed: this.world.speed ?? PLAYER_SPEED,
    };
  }

  isSelfScripted(): boolean {
    return this.scripted.has(this.selfSessionId);
  }

  /** Everyone else sitting on a chair or stall, where the server has them. */
  peersOnChairs(): { sessionId: string; x: number; y: number }[] {
    const out: { sessionId: string; x: number; y: number }[] = [];
    const players = this.room.state?.players as Map<string, PlayerSnapshot> | undefined;
    players?.forEach((p, sessionId) => {
      if (sessionId !== this.selfSessionId && p.sitting && p.chair) out.push({ sessionId, x: p.x, y: p.y });
    });
    return out;
  }

  /** Draws another person somewhere for a while, or lets them glide back to where they really are. */
  placePeer(sessionId: string, to: { x: number; y: number } | null, ms: number) {
    const avatar = this.avatars.get(sessionId);
    const players = this.room.state?.players as Map<string, PlayerSnapshot> | undefined;
    const real = players?.get(sessionId);
    if (!avatar || !real) return;
    const from = { x: avatar.container.x, y: avatar.container.y };
    const busy = this.scripted.get(sessionId);
    // Still gliding in: let that finish before holding them there.
    if (to && busy && busy.to.x === to.x && busy.elapsed < busy.duration * 0.5) return;
    this.scriptedMove(sessionId, from, to ?? { x: real.x, y: real.y }, ms);
    if (to) avatar.setFacing(0);
  }

  /** Whether the locally predicted avatar is currently seated. */
  selfSitting(): boolean {
    return Boolean(this.self?.sitting);
  }

  /** On something with wheels, which has to be left before anything else is sat on. */
  selfDriving(): boolean {
    return Boolean(this.self?.vehicle || this.self?.isDrivingTractor);
  }

  /**
   * Applies a seated posture to the local avatar and mirrors it to the room. The local avatar is
   * updated first so the keypress reads instantly; the `sitting` schema field then brings every
   * other client (and this one after a reconnect) in line. Walking clears it again server-side.
   */
  setSelfSitting(sitting: boolean, chair = false) {
    if (!this.self) return;
    // Whoever is on a ride sits there already.
    if (sitting && this.selfDriving()) return;
    const same = this.self.sitting === sitting && this.self.chair === (sitting && chair);
    this.self.chair = sitting && chair;
    if (same) return;
    // From the ground straight onto a seat: the body already sits, but the room has to know on what.
    if (this.self.sitting !== sitting) this.self.setSitting(sitting);
    else this.self.refreshPose();
    this.room.send('sit', { sitting, chair: this.self.chair });
  }

  /** Ctrl toggle: sit down where you stand, or stand back up from a seated pose. */
  toggleSelfSitting() {
    // Task 36: standing up mid-squat is an interruption, not a pose toggle.
    if (this.self?.isPooping) {
      this.interruptSelfPoop('stood-up');
      return;
    }
    this.setSelfSitting(!this.selfSitting());
  }

  /** True while the local avatar is squatting through the on-the-spot defecation channel. */
  selfIsPooping(): boolean {
    return Boolean(this.self?.isPooping);
  }

  /**
   * `V` / HUD button — "đi vệ sinh tại chỗ". Pressing it again mid-channel stands the player up and
   * soils their pants (the classic accident), exactly like walking away.
   *
   * Two gates guard entry to the channel: the belly must be full enough for the meter to offer it,
   * so that nobody can leave one pile after another, and a streak of {@link MAX_SOILED_ACCIDENTS} consecutive accidents cannot
   * be spammed past — only a proper toilet visit or a bath resets it.
   */
  toggleSelfPoop(): 'started' | 'soiled' | 'unavailable' {
    const self = this.self;
    if (!self) return 'unavailable';
    if (self.isPooping) return this.interruptSelfPoop('cancelled');
    if (useUi.getState().poopState === 'normal') {
      useUi.getState().toast({
        kind: 'info',
        title: 'Chưa có nhu cầu 💤',
        body: 'Bụng đang yên, chưa có nhu cầu đi vệ sinh!',
      });
      return 'unavailable';
    }
    if (this.soiledAccidents >= MAX_SOILED_ACCIDENTS) {
      useUi.getState().toast({
        kind: 'error',
        title: 'Ra quần 5 lần liên tiếp! 🥀',
        body: 'Không cố thêm nổi nữa — hãy vào toilet cho nhanh hoặc tắm rửa đã.',
      });
      return 'unavailable';
    }
    if (this.selfDriving() || self.isFishing || PILE_FREE_PLACES.has(this.scene.scene.key)) {
      useUi.getState().toast({
        kind: 'info',
        title: 'Chỗ này không tiện 🙈',
        body: 'Xuống xe, cất cần hoặc tìm chỗ khác đã.',
      });
      return 'unavailable';
    }
    // Afresh, even when already sitting: the room times the squat from here.
    if (self.sitting) this.setSelfSitting(false);
    this.setSelfSitting(true);
    if (!self.beginPoopChannel()) return 'unavailable';
    useUi.getState().setPoopChannel(performance.now());
    return 'started';
  }

  /**
   * Cuts the channel short. The player is now soiled: 30% slower until a bath, with a smear or two
   * behind them. Those come once per soiling, so doing it over and over leaves nothing more. Mirrored to the room so every client sees the brown stain and authoritative speed.
   */
  private interruptSelfPoop(reason: PoopInterruptReason): 'soiled' {
    const self = this.self;
    if (!self) return 'soiled';
    this.endSelfPoopPose();
    this.setSelfSoiled(true);
    // Task 62 — a fresh accident advances the consecutive-accident streak; never reset here by
    // toggling (this only fires per real accident, since the pose must start first).
    this.soiledAccidents++;
    useUi.getState().toast({
      kind: 'error',
      title: 'Ra quần rồi! 😱',
      body: `${POOP_INTERRUPT_LABELS[reason]} khiến bạn ra quần. Đi chậm 30% cho tới khi vào WC rửa.`,
    });
    return 'soiled';
  }

  /** Squatted to the end: the room leaves a pile there, and the belly is empty. */
  private completeSelfPoop(): void {
    const self = this.self;
    if (!self) return;
    // Before standing up: the room only believes in a pile of somebody who squats.
    this.room.send('poop:pile', {});
    this.endSelfPoopPose();
    this.soiledAccidents = 0; // Task 62 — a proper relief ends the accident streak.
    useUi.getState().resetPoopUrge();
    useUi.getState().toast({
      kind: 'success',
      title: 'Xong rồi! 💩',
      body: 'Bãi này nằm lại cho tới khi có người dọn, và có ghi tên bạn. Đến gần nhấn E để dọn.',
    });
  }

  /** A full belly gives a few seconds to find somewhere, then goes off. */
  private updateFuse(dtMs: number): void {
    const self = this.self;
    const ui = useUi.getState();
    const relieving = self?.isPooping || this.scripted.has(this.selfSessionId);
    if (!self || ui.poopUrge < POOP_URGE_MAX || relieving || PILE_FREE_PLACES.has(this.scene.scene.key)) {
      this.fuseMs = 0;
      if (ui.poopFuse !== null) ui.setPoopFuse(null);
      if (this.urgent) this.room.send('belly', { urgent: (this.urgent = false) });
      return;
    }
    if (!this.urgent) this.room.send('belly', { urgent: (this.urgent = true) });
    // Nobody is cut off in the middle of landing a fish.
    if (!self.isFishing) this.fuseMs += dtMs;
    const left = Math.ceil((POOP_FUSE_MS - this.fuseMs) / 1000);
    if (left > 0) {
      if (left !== ui.poopFuse) ui.setPoopFuse(left);
      return;
    }
    this.fuseMs = 0;
    ui.setPoopFuse(null);
    ui.resetPoopUrge();
    this.blast(self);
    this.room.send('poop:boom', {});
    this.urgent = false;
    // Only the one it happened to has to clean a screen.
    ui.setPoopBoom({ seed: Math.floor(Math.random() * 0xffffffff), at: Date.now() });
    if (!ui.reducedMotion) this.scene.cameras.main.shake(520, 0.014);
  }

  /** The bang on the map. The pile it leaves comes from the room. */
  private blast(av: Avatar): void {
    const { x, y } = av.container;
    if (!useUi.getState().reducedMotion) playBlast(this.scene, x, y);
  }

  /** Restores the standing pose locally and mirrors the stand-up to the room. */
  private endSelfPoopPose(): void {
    const self = this.self;
    if (!self) return;
    if (self.sitting) this.setSelfSitting(false);
    self.endPoopChannel();
    useUi.getState().setPoopChannel(null);
  }

  /** Water at last: the server takes off the stain and the smell, and everybody sees it. */
  washSelf(): void {
    this.room.send('wash', {});
    this.soiledAccidents = 0;
  }

  /** Whoever stands next to somebody who reeks pulls a face; every client works that out by itself. */
  private updateGrossed(dtMs: number): void {
    this.grossedAcc += dtMs;
    if (this.grossedAcc < 350) return;
    this.grossedAcc = 0;
    const reeking = [...this.avatars.values()].filter((av) => av.belly === BELLY.stinky);
    for (const av of this.avatars.values())
      av.grossed = reeking.some(
        ({ container: c }) => Math.hypot(c.x - av.container.x, c.y - av.container.y) < STINK_REACH_PX,
      );
  }

  /** Task 36 — sets (or clears) the soiled state on the local avatar and the authoritative room. */
  setSelfSoiled(soiled: boolean): void {
    this.self?.setSoiled(soiled);
    useUi.getState().setSoiled(soiled);
    this.room.send('soiled', { soiled });
    if (!soiled) this.soiledAccidents = 0; // Task 62 — a bath wipes the accident streak too.
  }

  /**
   * `E` while standing on a pile: asks the room to clean exactly the one the `[E] Dọn dẹp` prompt points
   * at. Returns true when there is one, so the caller can swallow the keypress, and never steals `E`
   * from a nearby door, dock or boat.
   */
  tryCleanPoop(): boolean {
    const self = this.self;
    if (!self) return false;
    const pile = this.poopWorld.nearest(self.container.x, self.container.y);
    if (!pile) return false;
    if (this.poopWorld.toClean(pile.id)) this.room.send('poop:clean', { id: pile.id });
    return true;
  }

  /** Closest cleanable entity to the local avatar, or null. Drives the `[E] Dọn dẹp` prompt. */
  nearestPoop(): ReturnType<PoopWorld['nearest']> {
    const self = this.self;
    return self ? this.poopWorld.nearest(self.container.x, self.container.y) : null;
  }

  /** Hears of everybody's blows, where there is something that is struck by them; and whom the player turns to for one. */
  witness: ((av: Avatar, act: PersonAct, charge?: number) => void) | null = null;
  turnsTo: ((blow: Blow) => number | undefined) | null = null;
  goal: ((av: Avatar, reach: number) => { x: number; y: number } | null) | null = null;
  /** For trying things out: the player as this screen alone shows them. */
  dressed: ((a: Appearance) => Appearance) | null = null;
  /** The weapon the room counts their pace with, where that is not the one that is shown. */
  pace: string | null | undefined;
  /** Walking on the spot, this way. */
  treadmill: number | null = null;

  /** Where blows hurt somebody: whether one may be struck now, whom it turns to, and who has to be told. */
  fight: {
    ready(): boolean;
    aim(towards: number | undefined, blow: Blow): number | undefined;
    /** With `draw` only the string of the bow is taken; `loose` lets it go, or eases it back when `off`. */
    tell(act: PersonAct, dir: number, draw: boolean): void;
    loose(dir: number, off: boolean): void;
    /**
     * Everything there is into one blow. Says whether a secret technique may be thrown now, or null where that is only a
     * matter of waiting.
     */
    pour?(knowsSecret: boolean): boolean | null;
  } | null = null;

  /** Tells the room that the string of the bow is let go, or eased back when `off`. */
  private tellLoose(dir: number, off: boolean) {
    if (this.fight) this.fight.loose(dir, off);
    else this.room.send('loose', { off });
  }

  /** The button is up again: the arrow flies. */
  private letGo(now: number) {
    const av = this.self!;
    // Whoever it was meant for may have moved on meanwhile.
    av.dir = this.fight?.aim(av.dir, 'light') ?? av.dir;
    av.onceSeen(() => this.tellLoose(av.dir, false));
    av.letGo(now);
  }

  /** Forgets the press that was kept and leaves off what is left of a blow, or a shot not let go. */
  rest() {
    const av = this.self;
    if (av?.drawing) this.tellLoose(av.dir, true);
    av?.rest();
  }

  /** Strikes, raising the guard first when it is down. `towards` turns the player to that side. */
  selfBlow(blow: Blow, towards?: number) {
    const av = this.self;
    if (!av || av.isFishing || av.isPooping || this.fight?.ready() === false) return;
    // The string is back already. Any other blow makes the archer ease it.
    if (av.drawing && blow === 'light') return;
    if (av.drawing) this.rest();
    // Where it hurts, it has to hurt when it is seen, not when the key goes down; and a string is held from then on.
    const tell = (act: PersonAct) => {
      const draw = av.drawing;
      if (this.fight) av.onceSeen(() => this.fight?.tell(act, av.dir, draw));
      else if (draw) av.onceSeen(() => this.room.send('act', { act, dir: av.dir, draw }));
      else this.room.send('act', { act, dir: av.dir });
    };
    if (!av.combat) {
      useUi.getState().setCombat(true);
      this.syncSelfStance();
      if (!av.combat) return;
      this.guardByBlow = true;
    }
    const now = this.scene.time.now;
    this.lastBlowAt = now;
    const side = this.fight ? this.fight.aim(towards, blow) : (this.turnsTo?.(blow) ?? towards);
    if (side !== undefined && av.mayTurn(blow, now)) av.dir = side;
    if (blow === 'grand') {
      const act = av.secretBlow(now, 'grand');
      if (act) tell(act);
      return;
    }
    if (blow === 'secret') {
      const technique = swordStyle(av.appearance.sword)?.secret;
      const allowed = this.fight?.pour?.(Boolean(technique)) ?? null;
      if (allowed !== null) {
        const act = allowed ? av.secretBlow(now) : null;
        if (act) tell(act);
        return;
      }
      const { secretReadyAt, toast, setSecretReadyAt } = useUi.getState();
      if (!technique)
        return toast({
          kind: 'info',
          title: 'Vũ khí này chưa có bí kíp',
          body: this.fight
            ? `Không tốn nội lực. Cứ để đầy, đòn mạnh (K) tự mạnh thêm ${SURGE.more * 100}%.`
            : 'Chỉ thần binh từ bậc Nghịch Thiên trở lên mới truyền bí kíp.',
        });
      if (Date.now() < secretReadyAt) return;
      const act = av.secretBlow(now);
      if (!act) return;
      setSecretReadyAt(Date.now() + SECRET_COOLDOWN_MS);
      tell(act);
      return;
    }
    const act = blow === 'heavy' ? av.weaponSkill(now) : av.attack(now);
    if (act) tell(act);
  }

  /** Raises or lowers the guard the way the button says, getting up first if need be. */
  private syncSelfStance() {
    const av = this.self;
    if (!av) return;
    const ui = useUi.getState();
    if (ui.combat && av.isRiding()) {
      ui.setCombat(false);
      ui.toast({ kind: 'info', title: 'Hãy xuống xe hoặc rời thuyền rồi mới thủ thế' });
    }
    const on = useUi.getState().combat;
    if (av.combat === on) return;
    if (on && av.sitting) this.setSelfSitting(false);
    av.setCombat(on);
    this.guardByBlow = false;
    this.room.send('stance', { on: av.combat });
  }

  /**
   * `X`: sheathe/unsheathe. Returns true when the stance is now drawn. Out of stance the weapon
   * rides its carried posture. Task 49: bare hands may fight too (fist combos), so `X` no longer
   * requires a weapon or tool to be equipped.
   */
  toggleSelfCombat(): boolean {
    return useUi.getState().toggleCombat();
  }

  update(dtMs: number, time = 0) {
    if (!this.room.connection.isOpen) return;
    // Measure real wall-clock frame time so prediction stays clock-locked to the authoritative server
    // and AdaptiveCrowdController sees true FPS drops (Phaser's `delta` is smoothed/clamped by TimeStep).
    const now = performance.now();
    const rawRealDt = this.lastRealFrameAt > 0 ? now - this.lastRealFrameAt : dtMs;
    this.lastRealFrameAt = now;
    const realDtMs =
      Number.isFinite(rawRealDt) && rawRealDt >= 1 && rawRealDt <= 250
        ? rawRealDt
        : Math.max(1, Math.min(100, dtMs));
    const moveDtMs = Math.min(100, realDtMs);
    const dt = moveDtMs / 1000;
    // A sequence identifies a direction change, not a redundant repeat of a held key.
    // WebSockets are reliable: send quantized direction changes immediately (paced well below
    // server `ws.move` anti-spam limits during rapid mobile swirls), with a 1 Hz keepalive.
    this.sendAcc += moveDtMs;
    // A step asked for after a press takes over from it; one from before waits until the blow is over.
    const steps = this.input.x !== 0 || this.input.y !== 0;
    if (!steps) this.stepSince = -1;
    else if (this.stepSince < 0) this.stepSince = time;
    if (!this.blowHeld) this.heldSince = -1;
    else if (this.heldSince < 0) this.heldSince = time;
    if (steps) this.self?.walkOff(this.stepSince);
    // A blow plants the feet; the walk goes on by itself right after.
    const normalizedInput = clampInput(this.self?.planted(time) ? { x: 0, y: 0 } : this.input);
    const changed =
      !this.lastSent || normalizedInput.x !== this.lastSent.x || normalizedInput.y !== this.lastSent.y;
    const sendInterval = 1000;
    const isStop = normalizedInput.x === 0 && normalizedInput.y === 0;
    let activeInput = normalizedInput;

    if (this.self) {
      const mustInit = this.seq === 0;
      const keepaliveDue = this.sendAcc >= sendInterval;
      if (mustInit || (changed && this.inputPacer.tryConsume(now, isStop))) {
        this.sendAcc = 0;
        this.seq++;
        this.lastSent = { ...normalizedInput };
        this.room.send('input', { ...normalizedInput, seq: this.seq });
      } else if (changed && this.lastSent) {
        // Hold local prediction on the last sent input until the pacer emits the queued turn (~55ms)
        activeInput = this.lastSent;
      } else if (keepaliveDue) {
        this.sendAcc = 0;
        this.lastSent = { ...normalizedInput };
        this.room.send('input', { ...normalizedInput, seq: this.seq });
      }
    }
    // local prediction
    if (this.self && this.prediction && !this.scripted.has(this.selfSessionId)) {
      const av = this.self;
      const steps = activeInput.x !== 0 || activeInput.y !== 0;
      const moving = steps || this.treadmill !== null;
      const before = this.prediction.position;
      const isSoiled = useUi.getState().isSoiled;
      // Task 62 — the soiled ×0.7 debuff folds into the predicted world speed in EVERY room
      // (town, farm and the cave), so mashing keys can never out-run the authoritative slow walk:
      // the same multiplier runs room-side in base.ts's tick, and any drift is reconciled below.
      this.world.speed = this.selfWorldSpeed(av, before, isSoiled);
      const next = this.prediction.predict(this.seq, activeInput, moveDtMs, this.world);
      const display = smoothMovement(av.container, before, next, moveDtMs);
      av.container.setPosition(display.x, display.y);
      // Task 34: the poop urge meter ("Thanh Mắc Ỉa") is fed by the local avatar's *real* travel —
      // post-collision displacement, so walking into a wall buys nothing. Sub-350 px remainders are
      // banked by the store, and scripted teleports never reach this branch.
      const walked = Math.hypot(next.x - before.x, next.y - before.y);
      if (walked > 0) useUi.getState().addDistanceWalked(walked);
      // Task 39: soiled pants leave a short (max 2 decal) skid burst, never an endless trail.
      this.trackSkidTrail(av, display.x, display.y, walked, moving, isSoiled);
      if (moving) {
        if (activeInput.x < 0) av.dir = 1;
        else if (activeInput.x > 0) av.dir = 2;
        else if (activeInput.y < 0) av.dir = 3;
        else if (activeInput.y > 0) av.dir = 0;
        else av.dir = this.treadmill ?? av.dir;
      }
      if (av.moving !== moving) {
        av.moving = moving;
        av.updateAnim();
      } else if (moving) av.updateAnim();
      // Task 36: walking away mid-squat is the classic accident — check it before the channel can
      // tick to completion on the same frame.
      if (moving && av.isPooping) {
        this.interruptSelfPoop('moved');
      } else if (av.isPooping && av.advancePoopChannel() === 'completed') {
        this.completeSelfPoop();
      }
      // Walking is the universal stand-up: any WASD/arrow input while seated gets up and walks.
      if (moving && av.sitting && !av.isPooping) this.setSelfSitting(false);
      if (next.x !== this.lastSelfMoveX || next.y !== this.lastSelfMoveY) {
        this.lastSelfMoveX = next.x;
        this.lastSelfMoveY = next.y;
        this.onSelfMove?.(next.x, next.y);
      }
    }
    // Combat stance lives in the UI store so the `X` key and the HUD toggle stay in sync. Kept
    // outside the prediction branch: `setCombat` no-ops when unchanged, so it is called every frame.
    // Task 49: the stance mirrors the store unconditionally — a bare-handed guard (fist combos) is
    // valid, so unequipping gear no longer drops the drawn stance.
    // Task 67b — while riding, every combat input is soft-ignored: force the store (and the HUD)
    // back off so the stance can never leap onto the boat/vehicle composite mid-ride.
    this.syncSelfStance();
    if (this.self?.combat) {
      if (this.self.drawing && !this.blowHeld) this.letGo(time);
      const due = this.self.dueBlow(time, this.blowHeld !== null && this.heldSince >= this.stepSince);
      if (due) this.selfBlow(due, this.blowHeld?.());
      else if (this.guardByBlow && time - this.lastBlowAt > GUARD_LINGER_MS)
        useUi.getState().setCombat(false);
    }
    // Keep camera follow frame-rate-independent across 60Hz/120Hz/144Hz displays with zero sub-pixel lag judder.
    const cam = this.scene.cameras?.main;
    if (cam && this.self && this.scene.scene.key !== 'apartment') {
      if (cam.roundPixels) cam.setRoundPixels(false);
      const activeSpeed = this.world.speed ?? PLAYER_SPEED;
      const followRate = activeSpeed > 220 ? 24 : 16;
      const followLerp = 1 - Math.exp((-followRate * realDtMs) / 1000);
      cam.setLerp(followLerp, followLerp);
    }
    // Interpolate remote players, apply adaptive crowd LOD & camera culling, run micro-animations, and depth-sort visible avatars.
    this.crowdLod.recordFrame(realDtMs);

    const ui = useUi.getState();
    const lighting = calculateBienHoaLighting(ui.weather.solarHour, ui.weather);
    let viewport: ViewportRect | null = null;
    const worldView = cam?.worldView;
    if (worldView && worldView.width > 0 && worldView.height > 0) {
      this.viewportScratch.left = worldView.x - 160;
      this.viewportScratch.right = worldView.x + worldView.width + 160;
      this.viewportScratch.top = worldView.y - 160;
      this.viewportScratch.bottom = worldView.y + worldView.height + 160;
      viewport = this.viewportScratch;
    }
    const focusX = this.self ? this.self.container.x : cam ? cam.worldView.centerX : 0;
    const focusY = this.self ? this.self.container.y : cam ? cam.worldView.centerY : 0;

    // 1. Advance positions for all remote players first so frustum culling checks current coordinates.
    let remoteCount = 0;
    for (const [sid, av] of this.avatars) {
      const motion = this.scripted.get(sid);
      if (motion) {
        motion.elapsed = Math.min(motion.duration, motion.elapsed + dtMs);
        const t = motion.elapsed / motion.duration;
        av.container.setPosition(
          motion.from.x + (motion.to.x - motion.from.x) * t,
          motion.from.y + (motion.to.y - motion.from.y) * t,
        );
        if (t >= 1) {
          this.scripted.delete(sid);
          if (sid === this.selfSessionId) {
            this.prediction = new MovementPrediction(motion.to);
            this.lastSelfMoveX = Number.NaN;
            this.lastSelfMoveY = Number.NaN;
          } else {
            av.target = { ...motion.to };
          }
        }
      } else if (sid !== this.selfSessionId) {
        const sample = av.interpolation.sample(now);
        if (sample) {
          av.container.setPosition(sample.x, sample.y);
          if (!av.isFishing && !av.planted(time)) av.dir = sample.dir;
          av.moving = sample.moving;
        } else {
          const k = 1 - Math.exp(-dt * 10);
          av.container.x += (av.target.x - av.container.x) * k;
          av.container.y += (av.target.y - av.container.y) * k;
        }
      }
      if (sid !== this.selfSessionId) {
        let entry = this.remotePeerPool[remoteCount];
        if (!entry) {
          entry = { id: sid, x: av.container.x, y: av.container.y };
          this.remotePeerPool.push(entry);
        } else {
          entry.id = sid;
          entry.x = av.container.x;
          entry.y = av.container.y;
        }
        this.remotePeersScratch[remoteCount] = entry;
        remoteCount++;
      }
    }
    this.remotePeersScratch.length = remoteCount;

    // 2. Classify visible vs off-screen & full-VFX vs crowd-lite tiers once per frame.
    const { tiers, summary } = this.crowdLod.classify(
      focusX,
      focusY,
      this.remotePeersScratch,
      viewport,
      ui.graphicsQuality,
    );
    this.lastCrowdSummary = summary;

    // 3. Reuse pre-allocated per-frame scratch context objects (0 heap allocations in hot loop).
    const selfCtx = this.selfCtxScratch;
    selfCtx.reducedMotion = ui.reducedMotion;
    selfCtx.windSpeedKmh = ui.weather.windSpeedKmh;
    selfCtx.lampBrightness = lighting.lampBrightness;
    selfCtx.allowDust = true;
    selfCtx.lod = 'full';

    const peerFullCtx = this.remoteFullCtxScratch;
    peerFullCtx.reducedMotion = ui.reducedMotion;
    peerFullCtx.windSpeedKmh = ui.weather.windSpeedKmh;
    peerFullCtx.lampBrightness = lighting.lampBrightness;
    peerFullCtx.allowDust = summary.allowRemoteDust;
    peerFullCtx.lod = 'full';

    const peerLiteCtx = this.remoteLiteCtxScratch;
    peerLiteCtx.reducedMotion = ui.reducedMotion;
    peerLiteCtx.windSpeedKmh = ui.weather.windSpeedKmh;
    peerLiteCtx.lampBrightness = lighting.lampBrightness;
    peerLiteCtx.allowDust = false;
    peerLiteCtx.lod = 'lite';

    for (const [sid, av] of this.avatars) {
      if (sid === this.selfSessionId) {
        av.setLod('full');
        av.update(moveDtMs, time, selfCtx);
        const depth = Math.round(av.container.y);
        if (av.container.depth !== depth) av.container.setDepth(depth);
        continue;
      }
      const tier = tiers.get(sid) ?? 'full';
      av.setLod(tier);
      if (tier === 'offscreen') continue;
      av.updateAnim();
      av.update(moveDtMs, time, tier === 'full' ? peerFullCtx : peerLiteCtx);
      const depth = Math.round(av.container.y);
      if (av.container.depth !== depth) av.container.setDepth(depth);
    }
    this.updateFuse(moveDtMs);
    this.updateGrossed(dtMs);
    this.updatePoopPrompt();
  }

  /** Base walk/drive speed for the local avatar with the Task 36 soiled debuff folded in. */
  private selfWorldSpeed(av: Avatar, position: { x: number; y: number }, soiled: boolean): number {
    const scene = this.scene.scene.key;
    // Rooms without roads (cave, martial, ocean…) own their speed; the server re-asserts it.
    if (scene !== 'town' && scene !== 'farm' && scene !== 'farm_valley')
      return this.world.speed ?? PLAYER_SPEED;
    const tier = Math.max(1, Math.min(3, av.tractorTier || 1)) as ActiveTractorTier;
    const base = av.isDrivingTractor
      ? TRACTOR_SPEED_PX[tier]
      : av.vehicle
        ? drivingSpeed(av.vehicle, position.x, position.y, true)
        : PLAYER_SPEED;
    const armed =
      (av.drawing ? DRAWN_PACE : 1) *
      (av.combat ? guardPace(this.pace === undefined ? av.appearance.sword : this.pace) : 1);
    // Rounded as the room does it.
    return Math.round(bellySpeed(base * armed, soiled, useUi.getState().stinkUntil !== null));
  }

  /**
   * Task 39 — a soiled player leaves at most {@link MAX_SOILED_SKID_DECALS} short smears per
   * accident, then walks clean until washed. The burst resets on a wash, so there is never an
   * endless road-long trail behind the character.
   */
  private trackSkidTrail(
    av: Avatar,
    x: number,
    y: number,
    walked: number,
    moving: boolean,
    soiled: boolean,
  ): void {
    if (!soiled) {
      this.skidCarry = 0;
      this.skidDropped = 0;
      return;
    }
    if (!moving || walked <= 0) {
      if (!moving) this.skidCarry = 0;
      return;
    }
    if (this.skidDropped >= MAX_SOILED_SKID_DECALS) return;
    this.skidCarry += walked;
    while (this.skidCarry >= SOILED_SKID_INTERVAL_PX && this.skidDropped < MAX_SOILED_SKID_DECALS) {
      this.skidCarry -= SOILED_SKID_INTERVAL_PX;
      const rotation = av.dir === 1 ? -0.32 : av.dir === 2 ? 0.32 : (Math.random() - 0.5) * 0.4;
      this.poopWorld.smear(x, y - 1, rotation);
      this.skidDropped += 1;
    }
  }

  /**
   * Task 41 — the pile prompt lives in the HUD help bar now: this only reports proximity to the
   * store so `[E]` swaps from "tương tác" to "dọn dẹp". The pile itself says whose it is.
   */
  private updatePoopPrompt(): void {
    const self = this.self;
    const ui = useUi.getState();
    const blocked = ui.panel !== null || ui.activity !== null || Boolean(document.querySelector('.backdrop'));
    const near = self && !blocked ? this.poopWorld.nearest(self.container.x, self.container.y) : null;
    if (useUi.getState().poopNearby !== Boolean(near)) useUi.getState().setPoopNearby(Boolean(near));
    if (self) this.poopWorld.showNote(self.container.x, self.container.y);
  }

  destroy() {
    this.scripted.clear();
    this.cleanup.forEach((fn) => fn());
    this.playerCleanup.forEach((callbacks) => callbacks.forEach((fn) => fn()));
    this.playerCleanup.clear();
    this.avatars.forEach((a) => a.destroy());
    this.avatars.clear();
    this.poopWorld?.destroy();
  }
}
