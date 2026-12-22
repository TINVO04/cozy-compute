import {
  clampInput,
  ANIM_LAYOUT,
  mainHandItemId,
  resolveAttackSheet,
  ComboChain,
  LPC_SHOP_BY_ID,
  drivingSpeed,
  vehicleById,
  PLAYER_SPEED,
  TRACTOR_SPEED_PX,
  POOP_INTERRUPT_LABELS,
  SOILED_SKID_INTERVAL_PX,
  MAX_SOILED_ACCIDENTS,
  poopChannelProgress,
  soiledSpeed,
  type PoopInterruptReason,
  getRodVisualColors,
  hexToRgbNumber,
  normalizeBoatId,
  type ActiveTractorTier,
  normalizeRodId,
  normalizeSwordId,
  weaponProfileFor,
  canStrike,
  SKIN_TONES,
  type Appearance,
  type LpcAnimName,
  type MoveInput,
  type Rect,
  type TractorSweepMode,
  type TractorTier,
  type SwingFxKind,
} from '@cozy/game-data';
import { getStateCallbacks, type Room } from 'colyseus.js';
import Phaser from 'phaser';
import { avatarFeetOffset, ensureAvatarTexture, ensureAvatarWeaponlessTexture } from './avatars';
import { spawnFootstepDust, spawnWaterWake } from './atmosphere';

import { ensureVehicleTexture } from '../art/vehicle';
import { ensureRiddenVehicleTexture } from '../art/rider';
import { AV_FRAME_W, AV_H, AV_SCALE, type Dir } from '../art/avatar';
import { ensureSoiledStainTexture } from '../art/poop';
import { PoopWorld } from './poop-entity';
import { tractorTextureKey } from './farm-tractor';
import { calculateBienHoaLighting } from './weather-engine';
import { useFarmUi } from '../lib/farm-store';
import {
  BOAT_SPRITE_ORIGIN_Y,
  BOAT_SPRITE_Y,
  boatWorldScaleFor,
  boatPassengerCenterY,
  ensureBoatTexture,
} from '../art/boat';
import { useUi } from '../lib/store';
import { parseSafeAppearance, sanitizeCanvasText } from '../lib/sanitize';
import { fishRenderDimensions, getSpeciesData } from '../art/fish';
import { ensureFishTexture } from './fish-texture';
import { InputSendPacer, MovementPrediction, smoothMovement } from './movement-prediction';
import { MovementInterpolation } from './movement-interpolation';
import { boatPose } from './river-motion';
import { SteamboatLights } from './boat-lights';
import { BoatRowingController } from './boat-rowing';
import { VehicleLights } from './vehicle-lights';
import { ensureWingTexture, WING_FLAP_CONFIG } from '../art/wing-textures';
import { projectBodyPoint, ringPoint, type BodyPoint } from '../art/body-space';
import { ensureFireflyTexture, ensureOrbTexture, ORB_TEXTURE_SCALE } from '../art/orb-texture';
import {
  lpcCombatFramesPerRow,
  LPC_COMBAT_FRAME_H,
  lpcBodyY,
  lpcGenderSquatFrameIndex,
  lpcFrameIndex,
  LPC_STAND_COLUMN,
  lpcSquatFrameIndex,
  ensureLpcCombatTexture,
  ensureLpcFishingTexture,
  ensureLpcTrophyTexture,
  fishingTextureReady,
  fishingTipOffset,
  type FishingClip,
  lpcItemAnimations,
  LPC_CELL,
  LPC_COMBAT_FRAME_W,
} from '../art/lpc-avatar';
import { emitSwingFx, weaponFxColor } from './combat';
import { play } from '../lib/sound';
import { PRESTIGE_WORLD_AURA, getHighestPrestigeTier } from '../art/prestige';
import { heldFishOverheadY, nameplateAnchor, STATUS_GAP, trophyLabelY } from './nameplate-layout';
import { isRightClickPointer } from './farm-pointer';
import {
  AdaptiveCrowdController,
  type AvatarLodTier,
  type CrowdFrameSummary,
  type PeerPositionRef,
  type ViewportRect,
} from './crowd-lod';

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
  /** Task 36 — server-authoritative soiled-pants flag; slows the walk to 70% until a bath. */
  soiled?: boolean;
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

/** Task 39 — short on-the-spot defecation channel (1.5s), so spot pooping never drags. */
export const SPOT_POOP_CHANNEL_MS = 1500;
/** Task 39 — hard cap on skid decals per soiled episode: a short burst, never an endless trail. */
export const MAX_SOILED_SKID_DECALS = 2;
/** Task 46 — how long an emote bubble lingers before its fade-out dismissal. */
export const EMOTE_LINGER_MS = 3500;

/** Combat animations play a touch faster than the pack's default so a 3-hit combo reads as a flurry. */
const ACTION_TIME_SCALE = 1.6;
/**
 * Task 63 — bare fists have no weapon arc to sell the hit, so the punch chain runs noticeably
 * faster (and can start sooner) than an armed swing: snappy, responsive, satisfying.
 */
const UNARMED_ACTION_SCALE = 2.2;
const UNARMED_MIN_MS = 130;
/**
 * Task 45 — swing cue per FX flavour: light whoosh for arcs/crescents/spins, meaty thud for impacts
 * and a rising burst for magic. Reuses the existing synthesized cues (no new audio assets).
 */
const SWING_CUE: Record<SwingFxKind, 'cave_swing' | 'cyber_slash' | 'cave_hit' | 'cyber_ult'> = {
  arc: 'cave_swing',
  crescent: 'cave_swing',
  spin: 'cyber_slash',
  impact: 'cave_hit',
  burst: 'cyber_ult',
};
/** Container-local tip of an upright magic staff per facing (0 down, 1 left, 2 right, 3 up). */
const STAFF_TIP_OFFSET: Record<number, readonly [number, number]> = {
  0: [7, -21],
  1: [-14, -19],
  2: [14, -19],
  3: [4, -25],
};

const SWORD_VISUALS: Record<
  string,
  {
    scabbard: number;
    trim: number;
    guard: number;
    hilt: number;
    pommel: number;
    tassel: number;
    glow: number | null;
    sparkle: number | null;
  }
> = {
  sword_training: {
    scabbard: 0x854d0e,
    trim: 0xa16207,
    guard: 0x78350f,
    hilt: 0xb45309,
    pommel: 0x92400e,
    tassel: 0xca8a04,
    glow: null,
    sparkle: null,
  },
  sword_iron: {
    scabbard: 0x1e293b,
    trim: 0x475569,
    guard: 0xeab308,
    hilt: 0x334155,
    pommel: 0xcbd5e1,
    tassel: 0xdc2626,
    glow: 0x94a3b8,
    sparkle: null,
  },
  sword_crystal: {
    scabbard: 0x0f766e,
    trim: 0x14b8a6,
    guard: 0x2dd4bf,
    hilt: 0x0e7490,
    pommel: 0x67e8f9,
    tassel: 0x06b6d4,
    glow: 0x38bdf8,
    sparkle: 0xffffff,
  },
  sword_ancient: {
    scabbard: 0x78350f,
    trim: 0xb45309,
    guard: 0xf59e0b,
    hilt: 0x92400e,
    pommel: 0xfbbf24,
    tassel: 0xb91c1c,
    glow: 0xfde047,
    sparkle: 0xfef08a,
  },
  sword_flame: {
    scabbard: 0x450a0a,
    trim: 0x991b1b,
    guard: 0xdc2626,
    hilt: 0x7f1d1d,
    pommel: 0xef4444,
    tassel: 0xf97316,
    glow: 0xef4444,
    sparkle: 0xfbbf24,
  },
  sword_frost: {
    scabbard: 0x0369a1,
    trim: 0x0284c7,
    guard: 0x38bdf8,
    hilt: 0x075985,
    pommel: 0xbae6fd,
    tassel: 0x7dd3fc,
    glow: 0x38bdf8,
    sparkle: 0xffffff,
  },
};

/**
 * Vertical offset of the mounted-vehicle composite above the player's ground point, in world px.
 * Two-wheelers need the full saddle height so the seated rider straddles the tank; every other
 * vehicle only has to clear the hull (its `mounting.hideAvatar` decides whether a rider shows).
 */
const VEHICLE_RIDER_SEAT_OFFSET_Y = -29;
const VEHICLE_HULL_OFFSET_Y = -17;

/** `vehicleSeatOffsetY` for a mount: the saddle height when someone is actually seated on it. */
export function vehicleSeatOffsetFor(riding: boolean): number {
  return riding ? VEHICLE_RIDER_SEAT_OFFSET_Y : VEHICLE_HULL_OFFSET_Y;
}

/**
 * Posture selector for the world sprite. A vehicle mount has its own seated composite, so `driving`
 * opts out entirely; a boat passenger is always seated, and on land the Ctrl toggle decides.
 */
export function seatedPosture(opts: { sitting: boolean; driving: boolean; onboard: boolean }): boolean {
  return !opts.driving && (opts.sitting || opts.onboard);
}

export class Avatar {
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Sprite;
  shadow: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  status: Phaser.GameObjects.Text | null = null;
  bubble: Phaser.GameObjects.Container | null = null;
  bubbleTimer: Phaser.Time.TimerEvent | null = null;
  emote: Phaser.GameObjects.Text | null = null;
  /** Task 46 — auto-dismiss timer so an emote never floats over the avatar forever. */
  emoteTimer: Phaser.Time.TimerEvent | null = null;
  /** Task 46 — the dismissal fade-out (kept so a new emote can cancel it mid-fade). */
  emoteFade: Phaser.Tweens.Tween | null = null;
  /** Task 52 — last seen weapon-tucked state; transitions swap the atlas and restore the weapon. */
  weaponsTuckedState = false;
  texKey = '';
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
  /** Task 55 — the authentic rod pose currently shown: cast sweep, hold, bite tug or reel pull. */
  private fishingPhase: FishingClip = 'ready';
  /** Animation-completion listener that settles the cast sweep into the hold (Task 55 v2). */
  private onCastComplete: (anim: Phaser.Animations.Animation) => void = () => undefined;
  /** Texture key of the baked trophy (emote V-raise) pose, cached while a fish is held. */
  private trophyTexKey: string | null = null;
  public heldFish: { speciesId: string; sizeCm: number } | null = null;
  rodGlowContainer: Phaser.GameObjects.Container | null = null;
  private rodGfx: Phaser.GameObjects.Graphics | null = null;
  private rodTipSparkle: Phaser.GameObjects.Graphics | null = null;
  private lastRodDir = -1;
  rodTweens: Phaser.Tweens.Tween[] = [];
  swordGlowContainer: Phaser.GameObjects.Container | null = null;
  private swordGfx: Phaser.GameObjects.Graphics | null = null;
  private swordTipSparkle: Phaser.GameObjects.Graphics | null = null;
  private lastSwordDir = -1;
  swordTweens: Phaser.Tweens.Tween[] = [];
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
  private baseLabelY = 0;
  private boatSeatOffsetY = 0;
  /** Skin colour of the drawn hands/arms; re-read whenever the appearance changes. */
  private skinColor = 0xe8b98f;
  private steamboatLights: SteamboatLights | null = null;
  private boatRowing: BoatRowingController | null = null;
  interpolation = new MovementInterpolation();
  private hasPushedRemoteSnapshot = false;
  private lastRemoteX = 0;
  private lastRemoteY = 0;
  private lastRemoteDir = 0;
  private lastRemoteMoving = false;
  private lastRemoteSimTime = -Infinity;
  private lastSkippedSimTime = -Infinity;
  private lastSkippedReceivedAt = 0;
  private animationState = '';
  vehicle = '';
  vehicleSprite: Phaser.GameObjects.Image | null = null;
  /** Vertical seat offset applied to the mounted vehicle composite this frame. */
  vehicleSeatOffsetY = 0;
  private ridingTwoWheeler = false;
  private vehicleLights: VehicleLights | null = null;
  isDrivingTractor = false;
  tractorTier = 0;
  tractorSprite: Phaser.GameObjects.Image | null = null;
  private tractorHeadlight: Phaser.GameObjects.Image | null = null;
  private wasDrivingTractor = false;
  private lastTractorFrameKey = '';

  /** Combat stance (`X` toggle): weapon drawn → guard idle + combos enabled. */
  combat = false;
  /** Running 3-hit combo chain for this avatar. */
  private combo = new ComboChain();
  /** Currently playing one-shot combat animation, or null. */
  private action: { anim: LpcAnimName; until: number; hit: number; speed: number } | null = null;
  /** Lazily-built combat atlas key for the current look (see `ensureLpcCombatTexture`). */
  private combatTexKey: string | null = null;
  /** Task 67 — combat-atlas keys verified to have a finished async paint (sprite-switch gate). */
  private paintedCombatKeys = new Set<string>();
  /** Task 67 — sparse paint probes performed for the current combat atlas (throttle + give-up). */
  private combatPaintChecks = 0;
  /** Warned once about an atlas-too-large renderer (Task 64 walk-sheet fallback). */
  private combatTexFallbackWarned = false;
  /** Glow drawn at the tip of an upright magic staff (Task 28 carry flourish). */
  private staffGlow: Phaser.GameObjects.Graphics | null = null;
  /** Authentic 128px LPC fishing-rod cast texture key, built only while fishing. */
  private fishingTexKey: string | null = null;

  /**
   * Task 36 — ongoing crouched "đi vệ sinh tại chỗ" channel. Non-null while the 3.0s progress bar
   * runs; finishing drops a pile, while moving/standing up mid-channel soils the pants.
   */
  poopChannel: { elapsed: number; duration: number } | null = null;
  /** Task 36 — soiled pants: brown stain sprite + 30% speed debuff until a bath. */
  soiled = false;
  private soiledStain: Phaser.GameObjects.Image | null = null;
  private poopBar: Phaser.GameObjects.Graphics | null = null;

  constructor(
    private scene: Phaser.Scene,
    public userId: string,
    name: string,
    appearance: Appearance,
    x: number,
    y: number,
    isSelf: boolean,
  ) {
    this.appearance = appearance;
    this.isFishing = Boolean(appearance.isFishing);
    this.heldFish = appearance.heldFish ?? null;
    this.feetOffset = avatarFeetOffset(appearance);
    ensureSharedAvatarVfxTextures(scene);
    this.shadow = scene.add.image(0, 0, 'vfx:avatar_shadow');
    this.texKey = ensureAvatarTexture(scene, appearance);
    this.baseSpriteY = -this.feetOffset / 2 - 3;
    // LPC art puts the crown of the head ~56px up, not `feetOffset` away, so the plate hangs off
    // the head itself: the old feet-offset anchor left it floating ~24px above the hair.
    this.baseLabelY = nameplateAnchor(Boolean(appearance.lpc), this.feetOffset).restLabelY;
    this.syncSkinColor();
    this.breathSeed = Math.random() * 100;
    this.sprite = scene.add.sprite(0, this.baseSpriteY, this.texKey, 0);
    const safeName = sanitizeCanvasText(name, 32) || 'Cư dân';
    this.label = scene.add
      .text(0, this.baseLabelY, safeName, {
        fontFamily: '"Pixelify Sans", monospace',
        fontSize: '7px',
        fontStyle: '700',
        color: isSelf ? '#fff7d6' : '#ffffff',
        stroke: '#1e293b',
        strokeThickness: 2,
        backgroundColor: isSelf ? 'rgba(75,63,143,0.92)' : 'rgba(42,36,56,0.72)',
        padding: { x: 9, y: 4 },
        resolution: 2,
      })
      .setOrigin(0.5, 1);
    this.container = scene.add.container(x, y, [this.shadow, this.sprite, this.label]);
    this.container.setSize(28, 56);
    this.container.setDepth(y);
    this.sprite.setInteractive({ useHandCursor: !isSelf, pixelPerfect: false });
    if (!isSelf) {
      this.sprite.on('pointerdown', (pointer?: Phaser.Input.Pointer) => {
        if (isRightClickPointer(pointer)) return;
        useUi.getState().inspect(userId);
      });
    }
    this.target = { x, y };
    this.updateHeldFish();
    this.updateEquippedRodEffect();
    this.updateEquippedSwordEffect();
    this.updateEquippedBackEffect();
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

  /** True when the avatar is drawn from the LPC pack (different head height than the chibi sheet). */
  private get isLpc() {
    return Boolean(this.appearance.lpc);
  }

  /**
   * Task 52 — true in every state where the avatar must present zero weapons: fishing (the rod
   * owns both hands), boating, sitting (toilet visit or Ctrl-squat, which also covers the poop
   * channel) and driving. Leaving any of them flips this back and the carried weapon returns.
   */
  private weaponsTucked(): boolean {
    return Boolean(this.sitting || this.poopChannel || this.vehicle || this.boatSprite || this.isFishing);
  }

  /**
   * Task 52 — the walk atlas the avatar wears right now. Tucked states swap to the lazily-baked
   * weaponless twin (`<texKey>#b`, identical frame layout); leaving a state swaps straight back,
   * so weapon rendering restores without re-baking anything.
   */
  private presentedTextureKey(): string {
    if (!this.weaponsTucked()) return this.texKey;
    return ensureAvatarWeaponlessTexture(this.scene, this.appearance, `${this.texKey}#b`);
  }

  /** Resting frame for the current facing: feet together, never a frame out of the walk cycle. */
  private standFrame(): number {
    return this.isLpc ? lpcFrameIndex('walk', this.dir, LPC_STAND_COLUMN) : this.dir * 3;
  }

  /** Container-local Y of the crown of the head for the current renderer. */
  private get headTopY() {
    return nameplateAnchor(this.isLpc, this.feetOffset).headTopY;
  }

  /** Nameplate Y with no trophy held, i.e. NAMEPLATE_GAP above the crown of the head. */
  private restLabelY() {
    return nameplateAnchor(this.isLpc, this.feetOffset).restLabelY;
  }

  /** Keep the drawn hands/arms matching the player's chosen skin tone. */
  private syncSkinColor() {
    const hex = SKIN_TONES[this.appearance.skin] ?? SKIN_TONES[1];
    this.skinColor = hex ? hexToRgbNumber(hex) : 0xe8b98f;
  }

  private placeLabel() {
    this.label.setY(this.baseLabelY + this.boatSeatOffsetY);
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

  clearRodEffects() {
    for (const t of this.rodTweens) {
      t.stop();
      t.remove();
    }
    this.rodTweens = [];
    if (this.rodGlowContainer) {
      this.rodGlowContainer.destroy();
      this.rodGlowContainer = null;
    }
    this.rodGfx = null;
    this.rodTipSparkle = null;
    this.lastRodDir = -1;
  }

  clearSwordEffects() {
    for (const t of this.swordTweens) {
      t.stop();
      t.remove();
    }
    this.swordTweens = [];
    if (this.swordGlowContainer) {
      this.swordGlowContainer.destroy();
      this.swordGlowContainer = null;
    }
    this.swordGfx = null;
    this.swordTipSparkle = null;
    this.lastSwordDir = -1;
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
      this.steamboatLights?.hide();
      pauseAll(this.wingTweens, true);
      pauseAll(this.backTweens, true);
      pauseAll(this.rodTweens, true);
      pauseAll(this.swordTweens, true);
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
      pauseAll(this.rodTweens, true);
      pauseAll(this.swordTweens, true);
      pauseAll(this.heldFishTweens, true);
    } else {
      this.backDecorContainer?.setVisible(true);
      this.heldFishBackVfx?.setVisible(true);
      this.heldFishFrontVfx?.setVisible(true);
      pauseAll(this.wingTweens, false);
      pauseAll(this.backTweens, false);
      pauseAll(this.rodTweens, false);
      pauseAll(this.swordTweens, false);
      pauseAll(this.heldFishTweens, false);
    }
  }

  updateHeldFish() {
    const held = this.heldFish || this.appearance.heldFish;
    // The skin tone is part of the key: the drawn hands/arms are recoloured with the palette, so a
    // skin change must rebuild the pose even when the same fish stays in hand.
    const currentKey = held ? `${held.speciesId}:${held.sizeCm}:${this.appearance.skin}` : null;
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

    const isGiant = sizeCm > 120;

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
      const baseScale = hasBatchedVfx ? size / 4.5 : 1;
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

    if (isGiant) {
      // Cá lớn (>120cm): Vác lên vai ngang
      this.heldFishBaseY = -48;
      this.heldFishSprite.setPosition(0, 0);
      this.heldFishContainer.setY(this.heldFishBaseY + this.boatSeatOffsetY);
      // Bàn tay màu da đặt ôm lên thân cá phía trên vai
      const handGfx = this.scene.add.graphics();
      handGfx.fillStyle(this.skinColor, 1);
      handGfx.fillRect(-2, 0, 4, 3);
      handGfx.lineStyle(1, 0x1e293b, 0.45);
      handGfx.strokeRect(-2, 0, 4, 3);
      this.heldFishContainer.add(handGfx);

      this.baseLabelY = trophyLabelY(this.heldFishBaseY, targetH);
      this.placeLabel();
    } else {
      // Cá bé & vừa (<=120cm): Tư thế cúp — hai tay nâng cá LÊN CAO trên đầu.
      this.applyOverheadTrophyPose(targetW, targetH);
    }

    this.updateHeldFishFacing();
  }

  /**
   * "Hai tay đưa lên cao, cá ở trên": the trophy pose used for every catch that is not carried on
   * the shoulder. Task 56 — the avatar body itself swaps to the pack's authentic `emote` V-raise
   * pose (see `updateTrophyPose`), so the fish is hoisted overhead by real pack pixel-arms instead
   * of procedural stick quads. The nameplate then hangs above the fish (and its aura).
   */
  private applyOverheadTrophyPose(targetW: number, targetH: number) {
    const baseY = heldFishOverheadY(this.isLpc);
    this.heldFishBaseY = baseY;
    this.heldFishSprite?.setPosition(0, 0);
    this.heldFishContainer?.setY(baseY + this.boatSeatOffsetY);
    this.trophyTexKey = null;
    this.updateAnim(true);

    this.baseLabelY = trophyLabelY(baseY, targetH);
    this.placeLabel();
  }

  /**
   * Task 56 — pins the sprite to the baked authentic V-shaped raised-arms pose while a trophy fish
   * is held overhead: both pack arms angled up and out from the shoulders, hands open toward the
   * fish. One static frame per facing (the emote V is a hold, not a cycle).
   */
  private updateTrophyPose(force = false) {
    const appearance = this.heldFish || this.appearance.heldFish ? this.appearance : null;
    if (!appearance || !this.isLpc || !this.heldFishSprite) return;
    // Derive the base atlas from the current look (setAppearance may not have re-cached texKey
    // yet when updateHeldFish runs mid-call), so the trophy pose never outlives a wardrobe change.
    const baseKey = ensureAvatarTexture(this.scene, appearance);
    const key = ensureLpcTrophyTexture(this.scene, appearance, `${baseKey}#h`);
    this.trophyTexKey = key;
    if (
      force ||
      this.sprite.texture?.key !== key ||
      (this.sprite.anims?.currentAnim && this.sprite.anims?.isPlaying)
    ) {
      this.sprite.anims?.stop();
      this.sprite.setTexture(key);
    }
    this.sprite.setFrame(this.dir);
    this.animationState = `${key}:trophy:${this.dir}`;
  }

  /** True while the avatar should hold the overhead trophy pose for a raised fish. */
  private holdsOverheadTrophy(): boolean {
    const held = this.heldFish ?? this.appearance.heldFish;
    // Giants ride the shoulder (their own pose); fishing owns the sprite before any fish does.
    return Boolean(held && held.sizeCm <= 120 && !this.isFishing && !this.appearance.isFishing);
  }

  updateHeldFishFacing() {
    if (!this.heldFishSprite) return;
    const isFlipped = this.dir === 1;
    this.heldFishSprite.setFlipX(isFlipped);

    for (const fx of this.facingDependentEffects) {
      fx.obj.x = isFlipped ? -fx.baseRelX : fx.baseRelX;
    }

    if (this.heldFishContainer) {
      const isGiant = (this.appearance.heldFish?.sizeCm ?? 0) > 120;
      if (this.dir === 3 && !isGiant) {
        this.container.sendToBack(this.heldFishContainer);
        this.container.sendToBack(this.shadow);
      } else {
        this.container.bringToTop(this.heldFishContainer);
        this.container.bringToTop(this.label);
      }
    }
  }

  updateEquippedRodEffect() {
    this.clearRodEffects();
    const rodId = this.appearance.rod;
    const isFishing = this.isFishing || Boolean(this.appearance.isFishing);
    if (!rodId || isFishing) return;

    this.rodGlowContainer = this.scene.add.container(0, this.boatSeatOffsetY);
    this.container.add(this.rodGlowContainer);

    this.rodGfx = this.scene.add.graphics();
    this.rodGlowContainer.add(this.rodGfx);

    const normId = normalizeRodId(rodId);
    const shared = getRodVisualColors(normId);
    if (shared.glow) {
      this.rodTipSparkle = this.scene.add.graphics();
      this.rodGlowContainer.add(this.rodTipSparkle);
    }

    this.lastRodDir = -1;
    this.updateRodFacing();
  }

  updateRodFacing() {
    if (!this.rodGlowContainer || !this.rodGfx) return;
    const driving =
      Boolean(this.vehicle) && (this.scene.scene.key === 'town' || this.scene.scene.key === 'farm');
    const isFishing = this.isFishing || Boolean(this.appearance.isFishing);
    if (driving || isFishing) {
      this.rodGlowContainer.setVisible(false);
      return;
    }
    this.rodGlowContainer.setVisible(true);

    // 1. Z-Order: the held rod must always stay visible. Facing away (dir 3) it is slung over the
    // back; facing front/sideways (dir 0/1/2) it is held out from the hand, so it draws over the
    // torso instead of hiding behind it. Only the ground shadow stays at the very back.
    this.container.sendToBack(this.shadow);
    this.container.bringToTop(this.rodGlowContainer);
    if (this.status) this.container.bringToTop(this.status);
    if (this.bubble) this.container.bringToTop(this.bubble);
    if (this.emote) this.container.bringToTop(this.emote);
    this.container.bringToTop(this.label);

    // 2. Hình học cần theo hướng dir
    if (this.lastRodDir === this.dir) return;
    this.lastRodDir = this.dir;

    const rodId = this.appearance.rod;
    if (!rodId) return;
    const normId = normalizeRodId(rodId);
    const shared = getRodVisualColors(normId);
    const vis = {
      body: hexToRgbNumber(shared.body),
      wrap: hexToRgbNumber(shared.accent),
      glow: shared.glow ? hexToRgbNumber(shared.glow) : null,
    };

    const rodGfx = this.rodGfx;
    rodGfx.clear();

    // Held-rod geometry: grip at the hand/waist, tip out past the shoulder. Front and side views
    // angle the rod OUTWARD so the shaft, grip, rings and glowing tip extend past the silhouette;
    // the back view keeps the classic slung-across-the-back diagonal.
    let startX = 12;
    let endX = 26;
    let startY = -20;
    let endY = -62;

    if (this.dir === 1) {
      // Quay trái: cần cầm ở tay trái, chếch ra ngoài bên trái.
      startX = -12;
      endX = -26;
    } else if (this.dir === 2) {
      // Quay phải: cần cầm ở tay phải, chếch ra ngoài bên phải.
      startX = 12;
      endX = 26;
    } else if (this.dir === 3) {
      // Quay lên (nhìn lưng): chéo từ hông trái sang vai phải.
      startX = -7;
      endX = 9;
      startY = -22;
      endY = -56;
    }
    // dir 0 (nhìn trước) dùng cần chếch ra ngoài bên phải đã đặt ở trên.

    // Handle / grip (phần tay cầm ở hông)
    rodGfx.lineStyle(3, 0x1e293b, 1);
    rodGfx.lineBetween(startX, startY, startX + (endX - startX) * 0.25, startY + (endY - startY) * 0.25);

    // Rod shaft
    rodGfx.lineStyle(2, vis.body, 1);
    rodGfx.lineBetween(startX + (endX - startX) * 0.25, startY + (endY - startY) * 0.25, endX, endY);

    // Guide thread wrapping
    const rdx = endX - startX;
    const rdy = endY - startY;
    const rlen = Math.hypot(rdx, rdy) || 1;
    const rnx = -rdy / rlen;
    const rny = rdx / rlen;
    rodGfx.lineStyle(1.2, vis.wrap, 0.9);
    for (const p of [0.5, 0.75]) {
      const gx = startX + rdx * p;
      const gy = startY + rdy * p;
      rodGfx.lineBetween(gx - rnx * 1.4, gy - rny * 1.4, gx + rnx * 1.4, gy + rny * 1.4);
    }

    // Tip eyelet
    rodGfx.fillStyle(vis.glow ?? 0xffffff, 1);
    rodGfx.fillCircle(endX, endY, 1.2);

    // Aura sparkle tween cho enchanted rods
    if (this.rodTipSparkle && vis.glow !== null) {
      this.rodTipSparkle.clear();
      this.rodTipSparkle.setPosition(endX, endY);
      this.rodTipSparkle.fillStyle(vis.glow, 0.9);
      this.rodTipSparkle.fillCircle(0, 0, 3.5);
      this.rodTipSparkle.fillStyle(0xffffff, 1);
      this.rodTipSparkle.fillCircle(0, 0, 1.4);
      if (!useUi.getState().reducedMotion && this.rodTweens.length === 0) {
        const tw = this.scene.tweens.add({
          targets: this.rodTipSparkle,
          scaleX: 1.6,
          scaleY: 1.6,
          alpha: 0.35,
          yoyo: true,
          repeat: -1,
          duration: 650,
          ease: 'Sine.easeInOut',
        });
        this.rodTweens.push(tw);
      }
    }
  }

  updateEquippedSwordEffect() {
    this.clearSwordEffects();
    // Task 48 — the LPC pack art carries the weapon itself (sheathed carry on the walk atlas,
    // drawn into the hands on the combat atlas). The legacy procedural slung sword on top of that
    // double-rendered the weapon and stayed glued to the back while the pack swung, so LPC
    // avatars never draw it — one look, one weapon, in exactly one place.
    if (this.isLpc) return;
    const swordId = this.appearance.sword;
    const isFishing = this.isFishing || Boolean(this.appearance.isFishing);
    if (!swordId || isFishing) return;

    this.swordGlowContainer = this.scene.add.container(0, this.boatSeatOffsetY);
    this.container.add(this.swordGlowContainer);

    this.swordGfx = this.scene.add.graphics();
    this.swordGlowContainer.add(this.swordGfx);

    const normId = normalizeSwordId(swordId);
    const vis = SWORD_VISUALS[normId] ?? SWORD_VISUALS.sword_training!;
    if (vis.glow !== null) {
      this.swordTipSparkle = this.scene.add.graphics();
      this.swordGlowContainer.add(this.swordTipSparkle);
    }

    this.lastSwordDir = -1;
    this.updateSwordFacing();
  }

  updateSwordFacing() {
    if (!this.swordGlowContainer || !this.swordGfx) return;
    // Task 52 — fishing, boating, toilet sitting and driving all tuck the weapon: its procedural
    // glow hides with the blade (previously only driving/fishing hid it).
    if (this.weaponsTucked()) {
      this.swordGlowContainer.setVisible(false);
      return;
    }
    this.swordGlowContainer.setVisible(true);

    // Z-Order:
    // Khi dir === 3 (nhìn lưng): kiếm vác sau lưng nằm TRÊN sprite
    // Khi dir !== 3 (nhìn trước dir=0 hoặc bên hông dir=1,2): kiếm nằm SAU sprite (depth dưới)
    if (this.dir === 3) {
      this.container.bringToTop(this.swordGlowContainer);
      this.container.bringToTop(this.label);
    } else {
      this.container.sendToBack(this.swordGlowContainer);
      this.container.sendToBack(this.shadow);
    }

    if (this.lastSwordDir === this.dir) return;
    this.lastSwordDir = this.dir;

    const swordId = this.appearance.sword;
    if (!swordId) return;
    const normId = normalizeSwordId(swordId);
    const vis = SWORD_VISUALS[normId] ?? SWORD_VISUALS.sword_training!;

    const gfx = this.swordGfx;
    gfx.clear();

    // Task 68x (nghi.an b) — anchor the slung sword to the ACTUAL body height. The constants below
    // were tuned for the classic 56px chibi; the HD-chibi renderer shares this code path with a
    // much taller sprite, which yanked the whole scabbard down next to the FEET (t68x-guard.png:
    // the blade lying on the floor beside the player, and on every OTHER player too — every
    // avatar container shares this one drawing). Scale the whole geometry by the displayed body
    // height so the hilt rides the shoulder and the scabbard tip rides the hip on every renderer,
    // every container, with any container scale/flip.
    const bodyScale = Math.max(1, (this.sprite.displayHeight || AV_H * AV_SCALE) / (AV_H * AV_SCALE));

    // Hình học kiếm vác chéo lưng:
    // Chóp bao kiếm ở hông (startX, startY), chuôi kiếm qua vai đối diện (endX, endY)
    let startX = -8 * bodyScale;
    let endX = 8 * bodyScale;
    const startY = -24 * bodyScale;
    const endY = -52 * bodyScale;

    if (this.dir === 1) {
      // Quay trái: lưng ở bên phải
      startX = 5;
      endX = -3;
    } else if (this.dir === 2) {
      // Quay phải: lưng ở bên trái
      startX = -5 * bodyScale;
      endX = 3 * bodyScale;
    } else if (this.dir === 3) {
      // Quay lên (nhìn lưng): chéo từ hông trái lên vai phải
      startX = -8 * bodyScale;
      endX = 8 * bodyScale;
    } else {
      // Quay xuống (nhìn trước): nằm sau lưng, chuôi kiếm và tua rua nhô qua vai phải
      startX = -8 * bodyScale;
      endX = 8 * bodyScale;
    }

    const dx = endX - startX;
    const dy = endY - startY;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    // 1. Thân bao kiếm (scabbard)
    const mouthX = startX + dx * 0.74;
    const mouthY = startY + dy * 0.74;
    gfx.lineStyle(3.2 * bodyScale, vis.scabbard, 1);
    gfx.lineBetween(startX, startY, mouthX, mouthY);

    // 2. Viền kim loại bao kiếm (scabbard trim)
    gfx.lineStyle(3.2 * bodyScale, vis.trim, 1);
    gfx.lineBetween(startX, startY, startX + dx * 0.12, startY + dy * 0.12);
    gfx.lineBetween(mouthX - dx * 0.08, mouthY - dy * 0.08, mouthX, mouthY);

    // 3. Đốc kiếm (crossguard - thanh ngang chắn tay ở miệng bao)
    gfx.lineStyle(2 * bodyScale, vis.guard, 1);
    gfx.lineBetween(
      mouthX - nx * 3.5 * bodyScale,
      mouthY - ny * 3.5 * bodyScale,
      mouthX + nx * 3.5 * bodyScale,
      mouthY + ny * 3.5 * bodyScale,
    );

    // 4. Chuôi kiếm (hilt / grip)
    const pommelX = endX;
    const pommelY = endY;
    gfx.lineStyle(2.2 * bodyScale, vis.hilt, 1);
    gfx.lineBetween(mouthX, mouthY, pommelX, pommelY);

    // 5. Núm chuôi (pommel)
    gfx.fillStyle(vis.pommel, 1);
    gfx.fillCircle(pommelX, pommelY, 1.8 * bodyScale);

    // 6. Tua rua kiếm hiệp (silk tassel rủ xuống từ chuôi)
    const tasselSign = this.dir === 1 ? -1 : 1;
    gfx.lineStyle(1.4 * bodyScale, vis.tassel, 0.95);
    gfx.lineBetween(pommelX, pommelY, pommelX + tasselSign * 2 * bodyScale, pommelY + 6 * bodyScale);
    gfx.lineBetween(
      pommelX + tasselSign * 2 * bodyScale,
      pommelY + 6 * bodyScale,
      pommelX + tasselSign * 2.5 * bodyScale,
      pommelY + 11 * bodyScale,
    );

    // 7. Hiệu ứng kiếm phát sáng (magic aura / sparkle)
    if (this.swordTipSparkle && vis.glow !== null) {
      this.swordTipSparkle.clear();
      this.swordTipSparkle.setPosition(mouthX, mouthY);
      this.swordTipSparkle.fillStyle(vis.glow, 0.9);
      this.swordTipSparkle.fillCircle(0, 0, 3.5 * bodyScale);
      this.swordTipSparkle.fillStyle(0xffffff, 1);
      this.swordTipSparkle.fillCircle(0, 0, 1.4 * bodyScale);
      if (!useUi.getState().reducedMotion && this.swordTweens.length === 0) {
        const tw = this.scene.tweens.add({
          targets: this.swordTipSparkle,
          scaleX: 1.5,
          scaleY: 1.5,
          alpha: 0.35,
          yoyo: true,
          repeat: -1,
          duration: 700,
          ease: 'Sine.easeInOut',
        });
        this.swordTweens.push(tw);
      }
    }
  }

  updateBackFacing() {
    const isLeft = this.dir === 1;
    const isRight = this.dir === 2;

    if (this.rodGlowContainer && this.rodGlowContainer.list.length > 0) {
      const tipObj = this.rodGlowContainer.list[0] as Phaser.GameObjects.Graphics;
      tipObj.x = isLeft ? -8 : 8;
    }

    if (!this.backGlowContainer) return;
    const def = vehicleById(this.vehicle);
    const kind = def?.kind;
    const driving =
      Boolean(this.vehicle) && (this.scene.scene.key === 'town' || this.scene.scene.key === 'farm');
    const riding = driving && (kind === 'bicycle' || kind === 'motorcycle');

    const relX = riding ? (isLeft ? 9 : isRight ? -9 : 0) : isLeft ? 10 : isRight ? -10 : 0;
    const relY = riding ? -34 : this.sprite ? this.sprite.y + 4 : this.baseSpriteY + 4;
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
    const rawFace = this.appearance.face;
    const backKind = rawBack ? rawBack.split(':')[0] : null;
    const faceKind = rawFace ? rawFace.split(':')[0] : null;

    const isWing =
      backKind === 'wings_angel' ||
      backKind === 'wings_fairy' ||
      backKind === 'wings_cyber' ||
      backKind === 'wings_demon';
    this.hasWings = Boolean(isWing);

    const hasBackEffect = isWing || backKind === 'sparkle_aura' || backKind === 'magic_orb';
    // Any top-tier (Legendary/Defiant/Sovereign) piece the character wears radiates in the world:
    // a crown, wings, an Abyssal rod, a Frost sword… The material palette follows the tier.
    const charPrestigeTier = getHighestPrestigeTier(this.appearance);
    const hasPrestigeAura = charPrestigeTier !== null;
    const hasFaceEffect = faceKind === 'starlight_pin';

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
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(color)
          .setScale(size / 4.5);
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
        const baseScale = hasBatchedVfx ? size / 4.5 : 1;
        spk.setScale(0.25 * baseScale);
        spk.setAlpha(0.2);
        const tw = this.scene.tweens.add({
          targets: spk,
          scaleX: 1.35 * baseScale,
          scaleY: 1.35 * baseScale,
          alpha: 1,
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
          img.setBlendMode(Phaser.BlendModes.ADD);
          img.setTint(c);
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
    } else if (backKind === 'sparkle_aura') {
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
    } else if (backKind === 'magic_orb') {
      // 🔮 Magic Orb: hovers behind the right shoulder; fireflies circle the whole body.
      const orb = this.scene.add.image(0, 0, ensureOrbTexture(this.scene)).setScale(1 / ORB_TEXTURE_SCALE);
      this.attachBodyFx(orb, (t) => ({ side: 19, front: -13, y: -16 + Math.sin(t * 0.0026) * 2.5 }));
      const firefly = ensureFireflyTexture(this.scene);
      for (let i = 0; i < 4; i++) {
        const fly = this.scene.add.image(0, 0, firefly).setScale(1 / ORB_TEXTURE_SCALE);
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
        const ring = this.scene.add.graphics();
        ring.setBlendMode(Phaser.BlendModes.ADD);
        ring.fillStyle(color, 0.2 - i * 0.045);
        ring.fillEllipse(0, 0, 32 - i * 6, 17 - i * 3.4);
        this.attachBodyFx(ring, () => ({ side: 0, front: 0, y: crownY - 2 }));
        if (reducedMotion) return;
        this.backTweens.push(
          this.scene.tweens.add({
            targets: ring,
            alpha: { from: 0.45, to: 1 },
            scaleX: { from: 0.94, to: 1.07 },
            scaleY: { from: 0.94, to: 1.07 },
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

  /** Task 52 — when nothing is equipped, every weapon glow/sparkle/aura is destroyed at once. */
  private purgeUnarmedWeaponFx(): void {
    if (this.appearance.lpc?.weapon || this.appearance.sword) return;
    this.clearSwordEffects();
    if (this.staffGlow) {
      this.staffGlow.destroy();
      this.staffGlow = null;
    }
  }

  setAppearance(a: Appearance) {
    const wasFishing = this.isFishing;
    if (a.isFishing !== undefined) {
      this.isFishing = Boolean(a.isFishing);
    }
    if (wasFishing && !this.isFishing && this.isLpc) {
      this.sprite.off(Phaser.Animations.Events.ANIMATION_COMPLETE, this.onCastComplete);
      this.fishingPhase = 'ready';
      this.sprite.setTexture(this.texKey);
    }
    if (a.heldFish !== undefined) {
      this.heldFish = a.heldFish;
    }
    this.appearance = {
      ...a,
      isFishing: this.isFishing,
      heldFish: this.heldFish,
    };
    // A new look invalidates any in-flight combo (the weapon art changed); start the chain clean.
    this.action = null;
    this.combo.reset();
    this.animationState = '';
    // Task 67 — every derivative atlas is keyed from the base texture, so a swapped weapon must
    // never keep animating an old combat sheet (`combatTexKey` used to survive until the stance
    // was re-toggled, leaving the OLD weapon stuck in hand for as long as the stance lasted).
    // Invalidate now, prewarm the fresh bake, and let `updateAnim` fall back to the walk-carry
    // base sheet (which already shows the new weapon) until the new atlas paint lands.
    this.combatTexKey = null;
    this.combatTexFallbackWarned = false;
    this.paintedCombatKeys.clear();
    this.combatPaintChecks = 0;
    const feet = avatarFeetOffset(this.appearance);
    this.syncSkinColor();
    if (feet !== this.feetOffset) {
      this.feetOffset = feet;
      this.baseSpriteY = -feet / 2 - 3;
      if (this.sprite.setY) this.sprite.setY(this.baseSpriteY);
      else this.sprite.y = this.baseSpriteY;
      this.baseLabelY = this.restLabelY();
      this.placeLabel();
    }
    this.updateEquippedRodEffect();
    this.updateHeldFish();
    this.updateEquippedSwordEffect();
    // Task 52 — an unarmed look carries zero weapon FX: purge the last glow/sparkle immediately.
    this.purgeUnarmedWeaponFx();
    this.updateEquippedBackEffect();
    const key = ensureAvatarTexture(this.scene, this.appearance);
    this.updateHeldFishFacing();
    this.updateBackFacing();
    this.updateRodFacing();
    this.updateSwordFacing();
    const keyChanged = key !== this.texKey;
    this.texKey = key;
    // Task 67 — AFTER the base texture re-cache (a prewarm before this point would rebuild the
    // combat atlas from the STALE base key and keep the old weapon art: the exact bug where a
    // swapped weapon stayed stuck on hand while a stance/session stayed open). Invalidate +
    // prewarm from the fresh key; the swing/stance steps below then read the new weapon.
    this.combatTexKey = null;
    this.combatTexFallbackWarned = false;
    if (keyChanged && this.combat) void this.ensureCombatTexture();
    if (keyChanged && !this.usesAuthenticRod()) this.sprite.setTexture(key, this.standFrame());
    if (keyChanged || wasFishing !== this.isFishing) this.updateAnim(true);
  }

  setFacing(d: number) {
    this.animationState = '';
    this.dir = d;
    this.moving = false;
    this.updateAnim(true);
  }

  /**
   * Toggles the squat posture. Both renderers have a dedicated crouch source for the current facing,
   * so a seated avatar needs no per-direction special casing at the call site: direction 0 reads the
   * front-facing squat, 1/2 the west/east profile and 3 the back.
   */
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
    this.poopChannel = { elapsed: 0, duration: SPOT_POOP_CHANNEL_MS };
    this.setSitting(true);
    // Task 59 — when the channel starts while already seated (e.g. Ctrl-squat first), setSitting
    // no-ops; force the pose refresh so the street squat replaces the chair column instantly.
    this.updateAnim(true);
    return true;
  }

  /** Advances the channel; reports `completed` once the full 1.5s has elapsed. */
  advancePoopChannel(dtMs: number): 'active' | 'completed' {
    if (!this.poopChannel) return 'active';
    this.poopChannel.elapsed += Number.isFinite(dtMs) ? Math.max(0, dtMs) : 0;
    return this.poopChannel.elapsed >= this.poopChannel.duration ? 'completed' : 'active';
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
      this.soiledStain = this.scene.add.image(0, this.baseSpriteY + 8, tex).setOrigin(0.5, 0.5);
      // Index 2 sits right after the shadow (0) and the body sprite (1).
      this.container.addAt(this.soiledStain, 2);
    }
    this.soiledStain.setTexture(tex).setVisible(true).setAlpha(0.92);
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
      const y = this.baseLabelY + this.boatSeatOffsetY + 9;
      this.poopBar.setPosition(-width / 2, y).setVisible(true);
      this.poopBar.clear();
      this.poopBar.fillStyle(0x1e293b, 0.85).fillRoundedRect(0, 0, width, height, 2);
      this.poopBar.fillStyle(0xc98a3a, 1).fillRoundedRect(1, 1, (width - 2) * progress, height - 2, 1);
      this.poopBar.lineStyle(1, 0xfff7d6, 0.85).strokeRoundedRect(0.5, 0.5, width - 1, height - 1, 2);
      // Straining jitter; on land only, so boat/vehicle positioning stays untouched.
      if (!this.vehicle) this.sprite.setX(Math.sin(time * 0.045) * 1.2);
    } else if (!this.vehicle && this.sprite.x !== 0) {
      this.sprite.setX(0);
    }
    if (this.soiledStain?.visible) {
      const side = this.dir === 1 ? -2 : this.dir === 2 ? 2 : 0;
      this.soiledStain.setPosition(side, this.baseSpriteY + 8 + this.boatSeatOffsetY);
    }
  }

  /** True while the avatar should render the pack's authentic 128px fishing-rod composite. */
  usesAuthenticRod(): boolean {
    return Boolean(this.appearance.lpc && this.isFishing);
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
    if (on) {
      this.ensureCombatTexture();
    } else {
      // Task 45: sheathing cancels any in-flight swing, so the sprite snaps straight back to the
      // carried (base atlas) posture instead of finishing a slash on the combat atlas.
      this.action = null;
      this.combo.reset();
    }
    this.animationState = '';
    this.updateAnim(true);
  }

  /** `J` / left-click: advance the combo (held weapon, field tool, or bare fists — Task 49). */
  attack(now: number): boolean {
    // Task 72 (leader spec) — X is the ONLY combat switch. Attacks no longer auto-draw the weapon:
    // outside the drawn stance J/K/clicks do nothing, so a stray click can never put the avatar
    // into combat or hand it a weapon.
    // Task 67b — riding (boat floor seat, motorcycle, ...): combat input is soft-ignored entirely.
    if (this.weaponsTucked()) return false;
    const id = mainHandItemId(this.appearance.lpc, this.appearance.sword);
    if (!canStrike(this.combat, true)) return false;
    const profile = weaponProfileFor(id);
    const hit = this.combo.push(now);
    this.playAction(profile.combo[hit]!, hit, profile.comboFx[hit]!, profile.twoHanded, id, now);
    return true;
  }

  /** `K` / right-click: special (`spellcast` staves, `shoot` bows, spin for swords, jab when bare). */
  weaponSkill(now: number): boolean {
    // Task 72 — same X-only contract as `attack`: no auto-draw, no dead-input surprises.
    // Task 67b — riding: soft-ignore (no stance, no un-seat, no texture swap).
    if (this.weaponsTucked()) return false;
    const id = mainHandItemId(this.appearance.lpc, this.appearance.sword);
    if (!canStrike(this.combat, true)) return false;
    const profile = weaponProfileFor(id);
    this.combo.reset();
    this.playAction(profile.skill, 2, profile.skillFx, profile.twoHanded, id, now);
    return true;
  }

  /**
   * Task 67 — true once the async combat-bake has actually painted pixels for this atlas key.
   * The bake registers the texture and its animations synchronously but paints over the next
   * frames, so gating sprite switches on paintedness (with a give-up fallback) avoids flashing
   * blank combat frames right after a look change while never re-showing an OLD weapon sheet.
   */
  private combatTexturePainted(key: string): boolean {
    if (this.paintedCombatKeys.has(key)) return true;
    this.combatPaintChecks += 1;
    if (this.combatPaintChecks > 24) return true; // give up: Task 64 logs a failed paint loudly
    const tex = this.scene.textures?.get(key) as unknown as {
      source?: { image?: HTMLCanvasElement }[];
    } | null;
    const canvas = tex?.source?.[0]?.image as HTMLCanvasElement | undefined | null;
    if (!canvas || typeof canvas.getContext !== 'function') return false;
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) return false;
      // Task 64 wrap + Task 67 painted-gate: sample INSIDE the body band of a baked cell row.
      // The old rows (0 and height/2) now land on cell boundaries / weapon headroom — both are
      // transparent in the wrapped layout. Sample the legs, not the new bottom padding.
      const rowOf = (cellRow: number) =>
        Math.min(canvas.height - 1, cellRow * LPC_COMBAT_FRAME_H + lpcBodyY(LPC_COMBAT_FRAME_H) + 48);
      const midCellRow = Math.floor(canvas.height / LPC_COMBAT_FRAME_H / 2);
      for (const row of [rowOf(0), rowOf(midCellRow)]) {
        const data = ctx.getImageData(0, Math.min(canvas.height - 1, row), canvas.width, 1).data;
        for (let i = 3; i < data.length; i += 24)
          if (data[i]! > 8) {
            this.paintedCombatKeys.add(key);
            return true;
          }
      }
    } catch {
      return false;
    }
    return false;
  }

  /** Combat atlas key for this look, built once and reused (`<walk key>#c`). */
  private ensureCombatTexture(): string | null {
    if (!this.appearance.lpc || !this.texKey) return null;
    // Task 64 fallback: the bake wraps its canvas to `min(4096, maxTextureSize)`, but an extremely
    // constrained renderer (< ~192px) still cannot host the atlas — stay on the plain walk sheet
    // (avatar visible, never black) instead of showing failed-texture frames.
    const renderer = this.scene.game.renderer as {
      maxTextureSize?: number;
      getMaxTextureSize?: () => number;
    } | null;
    const maxTextureSize =
      (renderer ? (renderer.getMaxTextureSize?.() ?? renderer.maxTextureSize) : null) ?? 8192;
    const framesPerRow = lpcCombatFramesPerRow(maxTextureSize);
    if (framesPerRow * LPC_COMBAT_FRAME_W > maxTextureSize) {
      if (!this.combatTexFallbackWarned) {
        this.combatTexFallbackWarned = true;
        console.warn(
          `[lpc-combat] combat atlas ${framesPerRow * LPC_COMBAT_FRAME_W}px exceeds renderer maxTextureSize ${maxTextureSize}px — combat stays on the plain walk sheet`,
        );
      }
      return null;
    }
    this.combatTexKey = ensureLpcCombatTexture(this.scene, this.appearance, `${this.texKey}#c`);
    return this.combatTexKey;
  }

  private ensureFishingTexture(): string | null {
    if (!this.appearance.lpc || !this.texKey) return null;
    // The pack's rod composite replaces all held gear: fishing needs both hands on the rod, so
    // the main weapon, the off-hand shield and the tool are all stripped from the composite.
    this.fishingTexKey = ensureLpcFishingTexture(this.scene, this.appearance, `${this.texKey}#f`);
    return this.fishingTexKey;
  }

  /** Task 47/54 — the family combo/skill body animation the equipped weapon actually ships.
   * Bows only have `shoot`, spears only `thrust`, staves only `spellcast`, many 1H blades never
   * shipped a `backslash` sheet, and the big weapons (greatswords, war axes, halberds, katana) may
   * only declare the oversized `slash_oversize`/`thrust_oversize` variants — playing a missing
   * sheet froze the weapon on a walk frame mid-combo or cropped the blade out of the atlas.
   */
  private compatibleSheetFor(weapon: string | null, anim: LpcAnimName): LpcAnimName {
    // Bare fists (Task 49) ship no catalog entry — the combat atlas always bakes every body sheet.
    if (!weapon) return anim;
    // Task 63 — one shared, catalog-audited resolver (see weapon-stance/resolveAttackSheet).
    return resolveAttackSheet(lpcItemAnimations(weapon), anim);
  }

  /** Plays one combo/skill animation on the combat atlas and throws its swing FX. */
  private playAction(
    anim: LpcAnimName,
    hit: number,
    fx: Parameters<typeof emitSwingFx>[1]['kind'],
    twoHanded: boolean,
    weapon: string | null,
    now: number,
  ) {
    const key = this.ensureCombatTexture();
    if (!key) return;
    // Task 47: resolve the hit to a sheet the weapon ships before playing, so the weapon never
    // freezes on a walk frame mid-combo.
    const sheet = this.compatibleSheetFor(weapon, anim);
    const spec = ANIM_LAYOUT[sheet];
    // Task 63 — unarmed punches snap (faster scale, shorter floor); armed swings keep the flurry.
    const speed = weapon ? ACTION_TIME_SCALE : UNARMED_ACTION_SCALE;
    const durationMs = Math.max(
      weapon ? 220 : UNARMED_MIN_MS,
      (spec.order.length / (spec.frameRate * speed)) * 1000,
    );
    this.action = { anim: sheet, until: now + durationMs, hit, speed };
    this.animationState = '';
    this.updateAnim(true);
    emitSwingFx(this.scene, {
      x: this.container.x,
      y: this.container.y + this.baseSpriteY - 2,
      dir: this.dir,
      kind: fx,
      color: weaponFxColor(weapon ? LPC_SHOP_BY_ID[weapon]?.rarity : null),
      heavy: hit === 2,
      radius: twoHanded ? 54 : 40,
    });
    // Task 45: each swing carries its own cue. Local-only — `playAction` is only reachable from
    // `selfAttack`/`selfWeaponSkill` on the local avatar, never from remote interpolation.
    play(SWING_CUE[fx] ?? 'cave_swing');
  }

  /** True while a magic staff is the held weapon (drives the upright gem emitter flourish). */
  private isStaffEquipped(): boolean {
    return weaponProfileFor(this.appearance.lpc?.weapon ?? null).family === 'staff';
  }

  /** Upright staves carry a glowing gem at the tip — drawn as a pulsing halo on the container. */
  private updateStaffGlow(time: number) {
    // Task 52 — tucked states (fishing/boating/seated/driving) hide the staff aura with the staff.
    const show = !this.weaponsTucked() && this.isStaffEquipped();
    if (!show) {
      this.staffGlow?.setVisible(false);
      return;
    }
    if (!this.staffGlow) {
      this.staffGlow = this.scene.add.graphics();
      // Sit above the sprite but below the nameplate (children draw in insertion order).
      this.container.addAt(this.staffGlow, 2);
    }
    const tip = STAFF_TIP_OFFSET[this.dir] ?? STAFF_TIP_OFFSET[0]!;
    const pulse = 1 + Math.sin(time * 0.006) * 0.22;
    const g = this.staffGlow
      .setVisible(true)
      .setPosition(tip[0], this.baseSpriteY + tip[1] + this.boatSeatOffsetY);
    g.clear();
    g.fillStyle(weaponFxColor(LPC_SHOP_BY_ID[this.appearance.lpc?.weapon ?? '']?.rarity), 0.32);
    g.fillCircle(0, 0, 6.5 * pulse);
    g.fillStyle(0xffffff, 0.9);
    g.fillCircle(0, 0, 2.2 * pulse);
  }

  setFishingPhase(phase: FishingClip, force = false) {
    if (!force && this.fishingPhase === phase) return;
    this.fishingPhase = phase;
    if (this.usesAuthenticRod()) this.updateFishingPose();
  }

  fishingTip() {
    if (!this.usesAuthenticRod() || !this.fishingTexKey || this.sprite.texture.key !== this.fishingTexKey)
      return null;
    const tip = fishingTipOffset(Number(this.sprite.frame.name));
    if (!tip) return null;
    const c = Math.cos(this.sprite.rotation),
      s = Math.sin(this.sprite.rotation);
    return {
      casting: this.fishingPhase === 'cast',
      x: this.container.x + this.sprite.x + tip.x * c - tip.y * s,
      y: this.container.y + this.sprite.y + tip.x * s + tip.y * c,
    };
  }

  private updateFishingPose() {
    const key = this.ensureFishingTexture();
    if (!key || !fishingTextureReady(this.scene, key)) return;
    const phase = this.fishingPhase;
    const animKey = `${key}:${phase}${this.dir}`;
    if (this.sprite.texture.key === key && this.sprite.anims.currentAnim?.key === animKey) return;
    const event = Phaser.Animations.Events.ANIMATION_COMPLETE;
    this.sprite.off(event, this.onCastComplete);
    this.sprite.setTexture(key);
    this.sprite.anims.timeScale = 1;
    this.sprite.play(animKey);
    const next = phase === 'cast' || phase === 'nibble' ? 'hold' : phase === 'reel' ? 'fight' : null;
    if (next) {
      this.onCastComplete = (anim) => {
        if (anim.key !== animKey || !this.usesAuthenticRod() || this.fishingPhase !== phase) return;
        this.sprite.off(event, this.onCastComplete);
        this.setFishingPhase(next);
      };
      this.sprite.on(event, this.onCastComplete);
    }
    this.animationState = `${key}:fishing:${phase}:${this.dir}`;
    this.updateHeldFishFacing();
    this.updateBackFacing();
  }

  setStatus(text: string) {
    this.status?.destroy();
    this.status = null;
    const safe = sanitizeCanvasText(text, 64);
    if (!safe) return;
    this.status = this.scene.add
      .text(0, this.baseLabelY - STATUS_GAP + this.boatSeatOffsetY, safe, {
        fontFamily: 'Inter Variable, Inter, system-ui, sans-serif',
        fontSize: '10px',
        color: '#2a2438',
        backgroundColor: 'rgba(255,255,255,0.85)',
        padding: { x: 4, y: 1 },
        resolution: 2,
      })
      .setOrigin(0.5, 1);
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
    const offset =
      (this.status ? this.baseLabelY - STATUS_GAP * 2 : this.baseLabelY - STATUS_GAP) + this.boatSeatOffsetY;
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
    this.emote = this.scene.add
      .text(14, this.baseLabelY + 10 + this.boatSeatOffsetY, EMOTE_ICON[emote] ?? '', {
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

  updateAnim(force = false) {
    // Fishing owns the sprite: the pack composites the rod around the `thrust` body itself.
    if (this.usesAuthenticRod()) {
      this.updateFishingPose();
      return;
    }
    // Task 67 — a swapped weapon mid-combat invalidates the atlas; lazily re-ensure it and keep
    // the sprite on the base walk-carry sheet (which already shows the NEW weapon) until the
    // fresh bake's async paint lands instead of flashing blank frames.
    if (this.combat && this.combatTexKey === null && !this.action) this.ensureCombatTexture();
    // A combo/skill one-shot owns the sprite until it finishes (see `playAction`). Gated on the
    // drawn stance too (Task 45): sheathing mid-swing drops straight back to the carried atlas.
    if (
      this.combat &&
      this.action &&
      this.combatTexKey &&
      this.combatTexturePainted(this.combatTexKey) &&
      this.scene.textures.exists(this.combatTexKey)
    ) {
      const animKey = `${this.combatTexKey}:${this.action.anim}${this.dir}`;
      if (
        force ||
        this.sprite.texture?.key !== this.combatTexKey ||
        this.sprite.anims?.currentAnim?.key !== animKey ||
        !this.sprite.anims?.isPlaying
      ) {
        this.sprite.setTexture(this.combatTexKey);
        this.sprite.play(animKey, true);
        if (this.sprite.anims) this.sprite.anims.timeScale = this.action.speed;
      }
      this.updateHeldFishFacing();
      this.updateBackFacing();
      this.updateRodFacing();
      this.updateSwordFacing();
      return;
    }
    // Task 56 — a trophy fish raised overhead rides the pack's authentic V-raise (emote) pose:
    // real raised arms replace the old procedural sticks. Combat swings still win the sprite, and
    // the legacy chibi renderer (no LPC atlas) keeps its regular walk/idle sheet.
    if (this.isLpc && this.holdsOverheadTrophy() && !(this.combat && this.action)) {
      this.updateTrophyPose(force);
      this.updateBackFacing();
      return;
    }
    const reducedMotion = useUi.getState().reducedMotion;
    const isFlying = this.hasWings && !this.vehicle && !this.boatSprite && !reducedMotion;
    // Task 52 — tucked states (fishing, boating, seated, driving) wear the weaponless twin atlas,
    // so the walk/sit frames show a bare-armed avatar until the weapon is legal again.
    const baseKey = this.presentedTextureKey();
    // A boat passenger and a Ctrl-seated avatar share one posture: the pack's `sit` sheet. Riding a
    // vehicle has its own seated composite (see `ensureRiddenVehicleTexture`), so `driving` opts out.
    const driving = Boolean(this.vehicle);
    const onboard = this.scene.scene.key === 'ocean' || Boolean(this.boatSprite);
    const seated = seatedPosture({ sitting: this.sitting, driving, onboard });
    const state = `${baseKey}:${this.dir}:${this.moving}:${isFlying}:${seated}:${this.combat}`;
    if (!force && this.animationState === state) return;
    this.animationState = state;
    const key = `${baseKey}:walk${this.dir}`;
    const sitKey = `${baseKey}:sit${this.dir}`;
    // Any combat-stance/action pass may have left the combat atlas on the sprite; the walk and sit
    // blocks live on the (possibly weaponless) base atlas, so restore it before reading frames.
    const restoreBase = () => {
      if (this.sprite.texture?.key !== baseKey) this.sprite.setTexture(baseKey);
    };
    if (seated) {
      // One squat per facing and body. The LPC pack ships no crouch sheet, so the pose pins a
      // `sit` column (see `lpcGenderSquatFrameIndex`) rather than cycling the pack's kneeling
      // frames; the chibi renderer draws its own squat legs/arms straight into the sitting frame.
      this.sprite.stop();
      restoreBase();
      if (this.appearance.lpc) {
        // Task 33 v2 — squats read by body: males power-squat with the knees spread and the
        // forearms braced between them; females stay compact and modest with the hands folded on
        // the lap. Street pooping (Task 59) still crouches flat on the ground for both, females on
        // the compact hug-the-knees column instead of the spread one.
        this.sprite.setFrame(
          this.chair
            ? lpcSquatFrameIndex(this.dir)
            : lpcGenderSquatFrameIndex(this.appearance.lpc.body, this.dir, this.poopChannel !== null),
        );
      } else if (this.scene.anims.exists(sitKey)) this.sprite.play(sitKey, true);
      else this.sprite.setFrame(this.standFrame());
    } else if (this.moving && this.scene.scene.key !== 'ocean') {
      if (isFlying) {
        // Phương án B: khi bay thật, không dùng walkcycle bước chân; ép chân duỗi thẳng (frame idle)
        this.sprite.stop();
        restoreBase();
        this.sprite.setFrame(this.standFrame());
      } else {
        restoreBase();
        if (force || this.sprite.anims?.currentAnim?.key !== key || !this.sprite.anims?.isPlaying)
          this.sprite.play(key, true);
        if (this.sprite.anims) {
          this.sprite.anims.timeScale = 1.375;
        }
      }
    } else if (
      this.combat &&
      this.appearance.lpc &&
      this.combatTexKey &&
      this.combatTexturePainted(this.combatTexKey) &&
      this.scene.textures.exists(this.combatTexKey) &&
      this.scene.anims.exists(`${this.combatTexKey}:combat_idle${this.dir}`)
    ) {
      // Drawn stance (`X`): the pack's guard idle, with the weapon held ready instead of sheathed.
      const stanceKey = `${this.combatTexKey}:combat_idle${this.dir}`;
      if (
        force ||
        this.sprite.texture?.key !== this.combatTexKey ||
        this.sprite.anims?.currentAnim?.key !== stanceKey ||
        !this.sprite.anims?.isPlaying
      ) {
        this.sprite.setTexture(this.combatTexKey);
        this.sprite.play(stanceKey, true);
        if (this.sprite.anims) this.sprite.anims.timeScale = 1;
      }
    } else {
      this.sprite.stop();
      restoreBase();
      this.sprite.setFrame(this.standFrame());
    }
    // Atlas cells are padded symmetrically about the same foot line. No sprite lift on swap.
    this.updateHeldFishFacing();
    this.updateBackFacing();
    this.updateRodFacing();
    this.updateSwordFacing();
  }

  private setBoatSeatOffset(offsetY: number) {
    const delta = offsetY - this.boatSeatOffsetY;
    if (delta === 0) return;
    this.boatSeatOffsetY = offsetY;
    if (this.label.setY) this.label.setY(this.baseLabelY + offsetY);
    else this.label.y = this.baseLabelY + offsetY;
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
    if (this.rodGlowContainer) {
      if (this.rodGlowContainer.setY) this.rodGlowContainer.setY(this.rodGlowContainer.y + delta);
      else this.rodGlowContainer.y += delta;
    }
    if (this.swordGlowContainer) {
      if (this.swordGlowContainer.setY) this.swordGlowContainer.setY(this.swordGlowContainer.y + delta);
      else this.swordGlowContainer.y += delta;
    }
    if (this.backGlowContainer) {
      if (this.backGlowContainer.setY) this.backGlowContainer.setY(this.backGlowContainer.y + delta);
      else this.backGlowContainer.y += delta;
    }
  }

  updateBoat(time: number, dtMs = 16, frameCtx?: AvatarFrameContext) {
    if (this.scene.scene.key !== 'ocean') {
      if (
        this.boatSprite ||
        this.boatSeatOffsetY !== 0 ||
        this.sprite.rotation !== 0 ||
        this.sprite.x !== 0
      ) {
        this.setBoatSeatOffset(0);
        this.steamboatLights?.hide();
        this.boatRowing?.hide();
        this.boatSprite?.destroy();
        this.boatSprite = null;
        this.shadow.setVisible(true);
        this.sprite.setPosition(0, this.baseSpriteY);
        this.sprite.setRotation(0);
        this.sprite.setScale?.(1);
        if (this.backGlowContainer) {
          this.backGlowContainer.setRotation?.(0);
          this.updateBackFacing();
        }
        if (this.rodGlowContainer) {
          this.rodGlowContainer.setRotation?.(0);
          this.lastRodDir = -1;
          this.updateRodFacing();
        }
        if (this.swordGlowContainer) {
          this.swordGlowContainer.setRotation?.(0);
          this.lastSwordDir = -1;
          this.updateSwordFacing();
        }
      }
      return;
    }

    this.shadow.setVisible(false);
    const boatId = normalizeBoatId(this.appearance.boat) ?? 'boat_coracle';
    const dir = (this.dir >= 0 && this.dir <= 3 ? this.dir : 0) as 0 | 1 | 2 | 3;
    const tex = ensureBoatTexture(this.scene, boatId, dir);
    const boatScale = boatWorldScaleFor(boatId);
    const seatY = boatPassengerCenterY(boatId);
    this.setBoatSeatOffset(seatY - this.baseSpriteY);

    if (!this.boatSprite) {
      this.boatSprite = this.scene.add
        .image(0, BOAT_SPRITE_Y, tex)
        .setOrigin(0.5, BOAT_SPRITE_ORIGIN_Y)
        .setScale(boatScale);
      this.container.add(this.boatSprite);
      this.container.sendToBack(this.boatSprite);
    } else if (this.boatSprite.texture.key !== tex) {
      this.boatSprite.setTexture(tex);
    }
    if (this.boatSprite.scaleX !== boatScale || this.boatSprite.scaleY !== boatScale) {
      this.boatSprite.setScale(boatScale);
    }

    const windKmh = frameCtx ? frameCtx.windSpeedKmh : useUi.getState().weather.windSpeedKmh;
    const reduced = frameCtx ? frameCtx.reducedMotion : useUi.getState().reducedMotion;
    const pose = boatPose(
      time,
      this.container.x,
      this.container.y,
      boatId,
      dir,
      this.moving,
      windKmh,
      reduced,
    );
    this.boatSprite.setY(BOAT_SPRITE_Y + pose.heave).setRotation(pose.roll);
    if (boatId === 'boat_trawler' && this.lodTier === 'full') {
      this.steamboatLights ??= new SteamboatLights(this.scene);
      this.steamboatLights.update(
        true,
        this.container.x,
        this.container.y,
        dir,
        seatY,
        pose.heave,
        pose.roll,
        time,
      );
    } else {
      this.steamboatLights?.hide();
    }
    // Center the passenger on the deck and rotate them with the hull; labels stay level.
    this.sprite.setPosition(-Math.sin(pose.roll) * seatY, Math.cos(pose.roll) * seatY + pose.heave);
    this.sprite.setRotation(pose.roll);

    if (this.isFishing) {
      this.boatRowing?.hide();
      return;
    }
    this.boatRowing ??= new BoatRowingController(this.scene, this);
    this.boatRowing.update(time, dtMs, this.moving, dir, boatId, seatY, pose);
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
    if (this.action && time >= this.action.until) {
      this.action = null;
      this.animationState = '';
      this.updateAnim(true);
    }
    // Task 52 — entering or leaving a weapon-free state (mount/dismount, stand up, hop off the
    // boat) swaps the atlas immediately, so the weapon reappears the frame it is legal again.
    const tucked = this.weaponsTucked();
    if (tucked !== this.weaponsTuckedState) {
      this.weaponsTuckedState = tucked;
      this.updateAnim(true);
    }
    this.updateStaffGlow(time);
    this.updatePoopPresentation(time);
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
    const kind = def?.kind;
    const riding = driving && (kind === 'bicycle' || kind === 'motorcycle');
    if (riding !== this.ridingTwoWheeler) {
      this.ridingTwoWheeler = riding;
      this.sprite.setCrop();
      this.updateBackFacing();
      if (!riding) {
        this.sprite.y = this.baseSpriteY;
        this.container.sendToBack(this.shadow);
        this.sprite.setFrame(this.standFrame());
      }
    }
    if (drivingTractor !== this.wasDrivingTractor) {
      this.wasDrivingTractor = drivingTractor;
      this.sprite.setCrop();
      this.sprite.setPosition(0, this.baseSpriteY);
      this.label.setY(this.baseLabelY + this.boatSeatOffsetY);
    }

    const showRod = !driving && !this.isFishing && !this.appearance.isFishing;
    this.sprite.setVisible(!driving);
    this.heldFishContainer?.setVisible(!driving && !drivingTractor);
    this.rodGlowContainer?.setVisible(!isLite && showRod && !drivingTractor);
    // Task 52 — the procedural sword overlay follows the tucked state, not just driving.
    this.swordGlowContainer?.setVisible(!isLite && !this.weaponsTucked() && !drivingTractor);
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
        const seatY = (dir === 0 ? -31 : -32) + bounce;
        this.sprite.stop();
        // The cab hides everything below the chest, whichever sheet the driver is drawn from.
        const cabin = this.isLpc ? { w: LPC_CELL, h: 46 } : { w: AV_FRAME_W, h: 33 };
        this.sprite.setFrame(this.isLpc ? lpcSquatFrameIndex(dir) : dir * 3);
        this.sprite.setCrop(0, 0, cabin.w, cabin.h);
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

    if (driving) {
      const frame = this.moving && !reduced ? 1 + (Math.floor(time / 140) % 3) : 0;
      const key = riding
        ? ensureRiddenVehicleTexture(this.scene, this.appearance, this.vehicle, this.dir as Dir, frame)
        : ensureVehicleTexture(this.scene, this.vehicle, this.dir, frame);
      if (!this.vehicleSprite) {
        this.vehicleSprite = this.scene.add.image(0, -14, key);
        this.container.addAt(this.vehicleSprite, 1);
      }
      if (this.vehicleSprite.texture?.key !== key) this.vehicleSprite.setTexture(key);
      if (this.vehicleSprite.visible !== true) this.vehicleSprite.setVisible(true);
      // contactY=37 (61 in the composite) is aligned with the player ground point.
      this.vehicleSeatOffsetY = vehicleSeatOffsetFor(riding);
      this.vehicleSprite.y = this.vehicleSeatOffsetY;
    } else if (this.vehicleSprite?.visible) {
      this.vehicleSprite.setVisible(false);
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
        this.updateBoat(time, dtMs);
      }
    }

    if (this.scene.scene.key === 'ocean') {
      this.updateBoat(time, dtMs, frameCtx);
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
          this.backGlowContainer.setPosition(relX, -34 + bounce);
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
          this.backGlowContainer.setPosition(relX, -34);
        } else {
          this.backGlowContainer.y = this.sprite.y + 4;
          this.backGlowContainer.setRotation?.(this.sprite.rotation);
        }
      }
    }

    this.placeBodyFx(time);
    if (this.rodGlowContainer) {
      const targetY = this.boatSeatOffsetY + (this.sprite.y - this.baseSpriteY);
      if (this.rodGlowContainer.setY) this.rodGlowContainer.setY(targetY);
      else this.rodGlowContainer.y = targetY;
      this.rodGlowContainer.setRotation?.(this.sprite.rotation);
    }
    if (this.swordGlowContainer) {
      const targetY = this.boatSeatOffsetY + (this.sprite.y - this.baseSpriteY);
      if (this.swordGlowContainer.setY) this.swordGlowContainer.setY(targetY);
      else this.swordGlowContainer.y = targetY;
      this.swordGlowContainer.setRotation?.(this.sprite.rotation);
    }
    const flightLift = this.hasWings && !driving && !useUi.getState().reducedMotion ? this.flightHoverY : 0;
    if (this.label.setY) this.label.setY(this.baseLabelY + this.boatSeatOffsetY + flightLift);
    else this.label.y = this.baseLabelY + this.boatSeatOffsetY + flightLift;

    if (riding) {
      this.sprite.stop();
      if (this.appearance.lpc) {
        // LPC riders keep the same upright `sit` column the composite straddles the saddle with.
        this.sprite.setFrame(lpcSquatFrameIndex(this.dir));
      }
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
    if (this.usesAuthenticRod()) {
      if (!this.boatSprite) this.sprite.y = this.baseSpriteY;
      if (this.sprite.texture.key !== this.fishingTexKey) this.updateFishingPose();
    }
  }

  destroy() {
    this.vehicleLights?.destroy();
    this.tractorHeadlight?.destroy();
    this.tractorHeadlight = null;
    this.tractorSprite?.destroy();
    this.tractorSprite = null;
    this.steamboatLights?.destroy();
    this.sprite.off(Phaser.Animations.Events.ANIMATION_COMPLETE, this.onCastComplete);
    this.bubbleTimer?.remove();
    this.emoteTimer?.remove();
    this.emoteFade?.remove();
    this.emote?.destroy();
    this.clearHeldFishEffects();
    this.clearRodEffects();
    this.clearSwordEffects();
    this.clearBackEffects();
    this.heldFishContainer?.destroy();
    this.rodGlowContainer?.destroy();
    this.swordGlowContainer?.destroy();
    this.backGlowContainer?.destroy();
    this.boatRowing?.destroy();
    this.boatRowing = null;
    this.boatSprite?.destroy();
    this.boatSprite = null;
    this.container.destroy();
  }
}

const parseAppearance = (raw: string): Appearance => parseSafeAppearance(raw);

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
  private lastSelfMoveX = Number.NaN;
  private lastSelfMoveY = Number.NaN;
  private lastRealFrameAt = 0;
  public lastCrowdSummary: CrowdFrameSummary | null = null;
  /** Task 36 — per-scene view of the session-persistent poop entities. */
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

  constructor(
    private scene: Phaser.Scene,
    private room: Room,
    world: { width: number; height: number; blockers: Rect[]; speed?: number },
    private onSelfMove?: (x: number, y: number) => void,
  ) {
    this.world = world;
    this.selfSessionId = room.sessionId;
    this.$ = getStateCallbacks(room);
    // Task 36: piles live in the session-wide registry, so a brand-new scene view restores them.
    this.poopWorld = new PoopWorld(scene);
    if (this.$) {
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

  setSelfFishingPhase(phase: FishingClip) {
    this.self?.setFishingPhase(phase);
  }

  private add(p: PlayerSnapshot, sid: string) {
    if (!this.scene.sys || !this.scene.sys.displayList || !this.scene.scene.isActive()) return;
    if (this.avatars.has(sid)) return;
    try {
      const myId = useUi.getState().myUserId;
      const isSelf = sid === this.selfSessionId || (Boolean(myId) && p.userId === myId);
      const av = new Avatar(this.scene, p.userId, p.name, parseAppearance(p.appearance), p.x, p.y, isSelf);
      av.vehicle = p.vehicle || '';
      av.isDrivingTractor = Boolean(p.isDrivingTractor);
      av.tractorTier = Number(p.tractorTier ?? 0);
      av.sitting = Boolean(p.sitting);
      av.setSoiled(isSelf ? useUi.getState().isSoiled : Boolean(p.soiled));
      // A reconnecting client keeps its soiled pants: re-assert the flag if the fresh state lost it.
      if (isSelf && useUi.getState().isSoiled && !p.soiled) this.room.send('soiled', { soiled: true });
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
            const next = parseAppearance(String(v));
            if (isSelf) {
              if (av.isFishing) next.isFishing = true;
              if (av.heldFish) next.heldFish = av.heldFish;
            }
            av.setAppearance(next);
          }),
          $p.listen('status', (v) => av.setStatus(String(v ?? ''))),
          $p.listen('emote', (v) => av.showEmote(String(v ?? ''))),
          $p.listen('sitting', (v) => av.setSitting(Boolean(v))),
          $p.listen('soiled', (v) => {
            const soiled = Boolean(v);
            av.setSoiled(soiled);
            if (isSelf) useUi.getState().setSoiled(soiled);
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

  /** Whether the locally predicted avatar is currently seated. */
  selfSitting(): boolean {
    return Boolean(this.self?.sitting);
  }

  /**
   * Applies a seated posture to the local avatar and mirrors it to the room. The local avatar is
   * updated first so the keypress reads instantly; the `sitting` schema field then brings every
   * other client (and this one after a reconnect) in line. Walking clears it again server-side.
   */
  setSelfSitting(sitting: boolean, chair = false) {
    if (!this.self) return;
    this.self.chair = sitting && chair;
    if (this.self.sitting === sitting) return;
    this.self.setSitting(sitting);
    this.room.send('sit', { sitting });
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
   * Task 62 — two gates guard entry to the channel: the bladder must actually hold an urge
   * (`poopUrge > 0`), and a streak of {@link MAX_SOILED_ACCIDENTS} consecutive accidents cannot
   * be spammed past — only a proper toilet visit or a bath resets it.
   */
  toggleSelfPoop(): 'started' | 'soiled' | 'unavailable' {
    const self = this.self;
    if (!self) return 'unavailable';
    if (self.isPooping) return this.interruptSelfPoop('cancelled');
    if (useUi.getState().poopUrge <= 0) {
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
    if (self.vehicle || self.isFishing || this.scene.scene.key === 'ocean') return 'unavailable';
    this.setSelfSitting(true);
    if (!self.beginPoopChannel()) return 'unavailable';
    useUi.getState().setPoopChannel(performance.now());
    return 'started';
  }

  /**
   * Cuts the channel short. The player is now soiled: 30% slower and dragging a short skid burst
   * until a bath. Mirrored to the room so every client sees the brown stain and authoritative speed.
   */
  private interruptSelfPoop(reason: PoopInterruptReason): 'soiled' {
    const self = this.self;
    if (!self) return 'soiled';
    // Task 59 — every fresh accident gets a full skid burst: without this reset the cap from the
    // first accident silenced every later one (the disappearing diarrhea trail bug).
    this.skidDropped = 0;
    this.skidCarry = 0;
    this.endSelfPoopPose();
    this.setSelfSoiled(true);
    // Task 62 — a fresh accident advances the consecutive-accident streak; never reset here by
    // toggling (this only fires per real accident, since the pose must start first).
    this.soiledAccidents++;
    useUi.getState().toast({
      kind: 'error',
      title: 'Ra quần rồi! 😱',
      body: `${POOP_INTERRUPT_LABELS[reason]} khiến bạn ra quần. Tốc độ -30% và để lại vết bẩn khi đi.`,
    });
    return 'soiled';
  }

  /** Full 3.0s channel: drops the persistent pile and empties the urge meter. */
  private completeSelfPoop(): void {
    const self = this.self;
    if (!self) return;
    const { x, y } = self.container;
    this.endSelfPoopPose();
    this.poopWorld.spawnPile(x, y);
    this.soiledAccidents = 0; // Task 62 — a proper relief ends the accident streak.
    useUi.getState().resetPoopUrge();
    useUi.getState().toast({
      kind: 'success',
      title: 'Xong rồi! 💩',
      body: 'Đống phân để lại trên mặt đất. Đến gần và nhấn E để dọn dẹp.',
    });
  }

  /** Restores the standing pose locally and mirrors the stand-up to the room. */
  private endSelfPoopPose(): void {
    const self = this.self;
    if (!self) return;
    if (self.sitting) this.setSelfSitting(false);
    self.endPoopChannel();
    useUi.getState().setPoopChannel(null);
  }

  /** Task 36 — sets (or clears) the soiled state on the local avatar and the authoritative room. */
  setSelfSoiled(soiled: boolean): void {
    this.self?.setSoiled(soiled);
    useUi.getState().setSoiled(soiled);
    this.room.send('soiled', { soiled });
    if (!soiled) this.soiledAccidents = 0; // Task 62 — a bath wipes the accident streak too.
  }

  /**
   * `E` while standing on a pile: wipes exactly the pile the `[E] Dọn dẹp` prompt points at.
   * Returns true when something was actually cleaned, so the caller can swallow the keypress and
   * never steal `E` from a nearby door, dock or boat.
   */
  tryCleanPoop(): boolean {
    const self = this.self;
    if (!self) return false;
    const pile = this.poopWorld.nearest(self.container.x, self.container.y);
    if (!pile || !this.poopWorld.clean(pile.id)) return false;
    useUi.getState().toast({
      kind: 'success',
      title: 'Đã dọn dẹp! 🧹',
      body: 'Đống phân đã được dọn sạch.',
    });
    return true;
  }

  /** Closest cleanable entity to the local avatar, or null. Drives the `[E] Dọn dẹp` prompt. */
  nearestPoop(): ReturnType<PoopWorld['nearest']> {
    const self = this.self;
    return self ? this.poopWorld.nearest(self.container.x, self.container.y) : null;
  }

  /** `J` / left-click: swing the local weapon. Advances the 3-hit combo (no-op without one). */
  selfAttack() {
    this.self?.attack(performance.now());
  }

  /** `K` / right-click: fire the local weapon special (`spellcast`/`shoot`/spin). */
  selfWeaponSkill() {
    this.self?.weaponSkill(performance.now());
  }

  /**
   * `X`: sheathe/unsheathe. Returns true when the stance is now drawn. Out of stance the weapon
   * rides its carried posture. Task 49: bare hands may fight too (fist combos), so `X` no longer
   * requires a weapon or tool to be equipped.
   */
  toggleSelfCombat(): boolean {
    return useUi.getState().toggleCombat();
  }

  /** True when the local avatar should render the pack's authentic fishing-rod composite. */
  selfUsesLpcFishingRod(): boolean {
    return Boolean(this.self?.usesAuthenticRod());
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
    const normalizedInput = clampInput(this.input);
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
      const moving = activeInput.x !== 0 || activeInput.y !== 0;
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
        else av.dir = 0;
      }
      if (av.moving !== moving) {
        av.moving = moving;
        av.updateAnim();
      } else if (moving) av.updateAnim();
      // Task 36: walking away mid-squat is the classic accident — check it before the channel can
      // tick to completion on the same frame.
      if (moving && av.isPooping) {
        this.interruptSelfPoop('moved');
      } else if (av.isPooping && av.advancePoopChannel(dtMs) === 'completed') {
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
    if (this.self?.isRiding() && useUi.getState().combat) useUi.getState().setCombat(false);
    if (this.self) this.self.setCombat(useUi.getState().combat);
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
          if (!av.isFishing) av.dir = sample.dir;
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
    this.updatePoopPrompt();
  }

  /** Base walk/drive speed for the local avatar with the Task 36 soiled debuff folded in. */
  private selfWorldSpeed(av: Avatar, position: { x: number; y: number }, soiled: boolean): number {
    const scene = this.scene.scene.key;
    // Rooms without roads (cave, martial, ocean…) own their speed; the server re-asserts it.
    if (scene !== 'town' && scene !== 'farm' && scene !== 'farm_valley')
      return this.world.speed ?? PLAYER_SPEED;
    if (av.isDrivingTractor) {
      const tier = Math.max(1, Math.min(3, av.tractorTier || 1)) as ActiveTractorTier;
      return TRACTOR_SPEED_PX[tier];
    }
    const base = av.vehicle ? drivingSpeed(av.vehicle, position.x, position.y, true) : PLAYER_SPEED;
    return soiledSpeed(base, soiled);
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
      this.poopWorld.dropSkid(x, y - 1, rotation);
      this.skidDropped += 1;
    }
  }

  /**
   * Task 41 — the pile prompt lives in the HUD help bar now: this only reports proximity to the
   * store so `[E]` swaps from "tương tác" to "dọn dẹp". No floating world text.
   */
  private updatePoopPrompt(): void {
    const self = this.self;
    const ui = useUi.getState();
    const blocked = ui.panel !== null || ui.activity !== null || Boolean(document.querySelector('.backdrop'));
    const near = self && !blocked ? this.poopWorld.nearest(self.container.x, self.container.y) : null;
    if (useUi.getState().poopNearby !== Boolean(near)) useUi.getState().setPoopNearby(Boolean(near));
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
