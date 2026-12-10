import {
  clampInput,
  drivingSpeed,
  vehicleById,
  PLAYER_SPEED,
  TRACTOR_SPEED_PX,
  normalizeBoatId,
  type ActiveTractorTier,
  type Appearance,
  type MoveInput,
  type Rect,
  type TractorSweepMode,
  type TractorTier,
} from '@cozy/game-data';
import { getStateCallbacks, type Room } from 'colyseus.js';
import Phaser from 'phaser';
import { AVATAR_FEET_OFFSET, ensureAvatarTexture } from './avatars';
import { spawnFootstepDust, spawnWaterWake } from './atmosphere';
import { ensureVehicleTexture } from '../art/vehicle';
import { ensureRiddenVehicleTexture } from '../art/rider';
import { AV_FRAME_W, type Dir } from '../art/avatar';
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

export class Avatar {
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Sprite;
  shadow: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  status: Phaser.GameObjects.Text | null = null;
  bubble: Phaser.GameObjects.Container | null = null;
  bubbleTimer: Phaser.Time.TimerEvent | null = null;
  emote: Phaser.GameObjects.Text | null = null;
  texKey = '';
  target = { x: 0, y: 0 };
  dir = 0;
  moving = false;
  appearance: Appearance;
  baseSpriteY = 0;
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
  rodGlowContainer: Phaser.GameObjects.Container | null = null;
  rodTweens: Phaser.Tweens.Tween[] = [];
  swordGlowContainer: Phaser.GameObjects.Container | null = null;
  swordTweens: Phaser.Tweens.Tween[] = [];
  backGlowContainer: Phaser.GameObjects.Container | null = null;
  backDecorContainer: Phaser.GameObjects.Container | null = null;
  backTweens: Phaser.Tweens.Tween[] = [];
  facingDependentBackEffects: { obj: { x: number }; baseRelX: number }[] = [];
  private lodTier: AvatarLodTier = 'full';
  hasWings = false;
  wingTweens: Phaser.Tweens.Tween[] = [];
  wingContainer: Phaser.GameObjects.Container | null = null;
  leftWingSprite: Phaser.GameObjects.Image | null = null;
  rightWingSprite: Phaser.GameObjects.Image | null = null;
  profileNearWingSprite: Phaser.GameObjects.Image | null = null;
  profileFarWingSprite: Phaser.GameObjects.Image | null = null;
  private currentWingDir = -1;
  boatSprite: Phaser.GameObjects.Image | null = null;
  private baseLabelY = 0;
  private boatSeatOffsetY = 0;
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
  private ridingTwoWheeler = false;
  private vehicleLights: VehicleLights | null = null;
  isDrivingTractor = false;
  tractorTier = 0;
  tractorSprite: Phaser.GameObjects.Image | null = null;
  private tractorHeadlight: Phaser.GameObjects.Image | null = null;
  private wasDrivingTractor = false;
  private lastTractorFrameKey = '';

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
    ensureSharedAvatarVfxTextures(scene);
    this.shadow = scene.add.image(0, 0, 'vfx:avatar_shadow');
    this.texKey = ensureAvatarTexture(scene, appearance);
    this.baseSpriteY = -AVATAR_FEET_OFFSET / 2 - 3;
    this.baseLabelY = -AVATAR_FEET_OFFSET - 8;
    this.breathSeed = Math.random() * 100;
    this.sprite = scene.add.sprite(0, this.baseSpriteY, this.texKey, 0);
    const safeName = sanitizeCanvasText(name, 32) || 'Cư dân';
    this.label = scene.add
      .text(0, this.baseLabelY, safeName, {
        fontFamily: 'Inter Variable, Inter, system-ui, sans-serif',
        fontSize: '11px',
        fontStyle: '600',
        color: isSelf ? '#fff7d6' : '#ffffff',
        backgroundColor: isSelf ? 'rgba(75,63,143,0.92)' : 'rgba(42,36,56,0.72)',
        padding: { x: 5, y: 2 },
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
    this.facingDependentBackEffects = [];
    this.hasWings = false;
    this.currentWingDir = -1;
    this.leftWingSprite = null;
    this.rightWingSprite = null;
    this.profileNearWingSprite = null;
    this.profileFarWingSprite = null;
    this.wingContainer = null;
    this.shadow?.setScale?.(1, 1);
    this.shadow?.setAlpha?.(0.25);
    this.sprite.y = this.baseSpriteY;
    this.backDecorContainer = null;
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
    const held = this.appearance.heldFish;
    const currentKey = held ? `${held.speciesId}:${held.sizeCm}` : null;
    if (this.heldFishKey === currentKey) return;
    this.heldFishKey = currentKey;

    this.clearHeldFishEffects();

    if (!held) {
      if (this.heldFishContainer) {
        this.heldFishContainer.destroy();
        this.heldFishContainer = null;
        this.heldFishSprite = null;
      }
      this.baseLabelY = -AVATAR_FEET_OFFSET - 8;
      this.label.setY(this.baseLabelY + this.boatSeatOffsetY);
      return;
    }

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
      // Hoisted proudly above the player's head
      this.heldFishBaseY = -AVATAR_FEET_OFFSET - Math.max(12, Math.round(targetH * 0.45)) - 4;
      this.heldFishContainer.setY(this.heldFishBaseY + this.boatSeatOffsetY);
      // Place player name neatly above hoisted fish
      const labelY = this.heldFishBaseY - targetH / 2 - 8;
      this.baseLabelY = labelY;
      this.label.setY(this.baseLabelY + this.boatSeatOffsetY);
    } else {
      // Held at chest level in front
      this.heldFishBaseY = -22;
      this.heldFishContainer.setY(this.heldFishBaseY + this.boatSeatOffsetY);
      this.baseLabelY = -AVATAR_FEET_OFFSET - 8;
      this.label.setY(this.baseLabelY + this.boatSeatOffsetY);
    }

    this.updateHeldFishFacing();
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
    if (!rodId || this.appearance.heldFish || this.appearance.isFishing) return;

    let glowColor: number | null = null;
    if (rodId === 'rod_eternal_cosmos') glowColor = 0xe879f9;
    else if (rodId === 'rod_divine_radiance') glowColor = 0xfde68a;
    else if (rodId === 'rod_golden_legend') glowColor = 0xf59e0b;
    else if (rodId === 'rod_abyssal') glowColor = 0x8b5cf6;
    else if (rodId === 'rod_pro_carbon') glowColor = 0xa855f7;
    else if (rodId === 'rod_fiberglass') glowColor = 0x38bdf8;

    if (glowColor === null) return;

    this.rodGlowContainer = this.scene.add.container(0, this.boatSeatOffsetY);
    this.container.add(this.rodGlowContainer);

    // Rod tip sparkles on player's back (mirrors horizontally when facing left)
    const tip = this.scene.add.graphics();
    tip.x = this.dir === 1 ? -8 : 8;
    tip.y = -AVATAR_FEET_OFFSET + 8;
    tip.fillStyle(glowColor, 0.9);
    tip.fillCircle(0, 0, 3);
    tip.fillStyle(0xffffff, 1);
    tip.fillCircle(0, 0, 1.2);
    this.rodGlowContainer.add(tip);

    const reducedMotion = useUi.getState().reducedMotion;
    if (!reducedMotion) {
      const tw = this.scene.tweens.add({
        targets: tip,
        scaleX: 1.5,
        scaleY: 1.5,
        alpha: 0.4,
        yoyo: true,
        repeat: -1,
        duration: 700,
        ease: 'Sine.easeInOut',
      });
      this.rodTweens.push(tw);
    }
  }

  updateEquippedSwordEffect() {
    this.clearSwordEffects();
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

    for (const fx of this.facingDependentBackEffects) {
      fx.obj.x = isLeft ? -fx.baseRelX : fx.baseRelX;
    }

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
      if (this.status) this.container.bringToTop(this.status);
      if (this.bubble) this.container.bringToTop(this.bubble);
      if (this.emote) this.container.bringToTop(this.emote);
      this.container.bringToTop(this.label);
    } else {
      this.container.sendToBack(this.backGlowContainer);
      this.container.sendToBack(this.shadow);
    }
  }

  updateEquippedBackEffect() {
    this.clearBackEffects();
    const rawBack = this.appearance.back;
    const rawHat = this.appearance.hat;
    const rawFace = this.appearance.face;
    const backKind = rawBack ? rawBack.split(':')[0] : null;
    const hatKind = rawHat ? rawHat.split(':')[0] : null;
    const faceKind = rawFace ? rawFace.split(':')[0] : null;

    const isWing =
      backKind === 'wings_angel' ||
      backKind === 'wings_fairy' ||
      backKind === 'wings_cyber' ||
      backKind === 'wings_demon';
    this.hasWings = Boolean(isWing);

    const hasBackEffect = isWing || backKind === 'sparkle_aura' || backKind === 'magic_orb';
    const hasHatEffect = hatKind === 'diamond_crown';
    const hasFaceEffect = faceKind === 'starlight_pin';

    if (!hasBackEffect && !hasHatEffect && !hasFaceEffect) return;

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
      parent: Phaser.GameObjects.Container,
      relX: number,
      relY: number,
      color: number,
      size: number,
      delayMs: number,
      duration = 650,
    ) => {
      const targetParent =
        parent === this.backGlowContainer && this.backDecorContainer ? this.backDecorContainer : parent;
      const initialX = this.dir === 1 ? -relX : relX;
      let spk: Phaser.GameObjects.Image | Phaser.GameObjects.Graphics;
      if (hasBatchedVfx) {
        const img = this.scene.add.image(initialX, relY, 'vfx:sparkle_star');
        img.setBlendMode(Phaser.BlendModes.ADD);
        img.setTint(color);
        img.setScale(size / 4.5);
        spk = img;
      } else {
        const g = this.scene.add.graphics();
        g.x = initialX;
        g.y = relY;
        g.setBlendMode(Phaser.BlendModes.ADD);
        g.lineStyle(1.6, color, 0.9);
        g.lineBetween(-size * 1.6, 0, size * 1.6, 0);
        g.lineBetween(0, -size * 1.6, 0, size * 1.6);
        g.fillStyle(color, 1);
        g.fillCircle(0, 0, Math.max(1, size * 0.55));
        spk = g;
      }

      targetParent.add(spk);
      this.facingDependentBackEffects.push({ obj: spk, baseRelX: relX });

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

    // Helper: Rising ethereal energy motes using shared batched texture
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

      addSparkleStar(this.backGlowContainer, -26, -14, 0xffffff, 4.8, 0);
      addSparkleStar(this.backGlowContainer, 26, -14, 0xffffff, 4.8, 200);
      addSparkleStar(this.backGlowContainer, -28, 4, 0xfde047, 4.2, 400);
      addSparkleStar(this.backGlowContainer, 28, 4, 0xfde047, 4.2, 600);
      addSparkleStar(this.backGlowContainer, -18, 18, 0xffffff, 3.5, 800);
      addSparkleStar(this.backGlowContainer, 18, 18, 0xffffff, 3.5, 1000);
    } else if (backKind === 'wings_fairy') {
      // 🧚 Fairy Wings: Pure sparkling pastel stars & floating fairy dust motes
      addAscendingMotes(this.backGlowContainer, [0x67e8f9, 0xf472b6, 0xfef08a, 0xa7f3d0], 8, 24, 28);

      addSparkleStar(this.backGlowContainer, -24, -12, 0x67e8f9, 4.4, 0);
      addSparkleStar(this.backGlowContainer, 24, -12, 0xf472b6, 4.4, 250);
      addSparkleStar(this.backGlowContainer, -22, 14, 0xfef08a, 3.8, 500);
      addSparkleStar(this.backGlowContainer, 22, 14, 0xa7f3d0, 3.8, 750);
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

      addSparkleStar(this.backGlowContainer, -26, -10, 0x22d3ee, 4.5, 0, 350);
      addSparkleStar(this.backGlowContainer, 26, -10, 0x22d3ee, 4.5, 150, 350);
      addSparkleStar(this.backGlowContainer, -22, 16, 0xf97316, 4.0, 300, 350);
      addSparkleStar(this.backGlowContainer, 22, 16, 0xf97316, 4.0, 450, 350);
    } else if (backKind === 'wings_demon') {
      // 🦇 Demon Wings: Pure hellfire rising embers & dark void diamond stars
      addAscendingMotes(this.backGlowContainer, [0xfb923c, 0xef4444, 0xc084fc, 0xf43f5e], 8, 26, 32);

      addSparkleStar(this.backGlowContainer, -26, -14, 0xc084fc, 4.6, 0);
      addSparkleStar(this.backGlowContainer, 26, -14, 0xc084fc, 4.6, 200);
      addSparkleStar(this.backGlowContainer, -28, 8, 0xef4444, 4.2, 400);
      addSparkleStar(this.backGlowContainer, 28, 8, 0xef4444, 4.2, 600);
    } else if (backKind === 'sparkle_aura') {
      // ✨ Sparkle Aura: Pure twinkling stars cluster & drifting starlight dust
      addAscendingMotes(this.backGlowContainer, [0xffffff, 0xfde047, 0x38bdf8], 6, 22, 28);

      const starOffsets = [
        { x: -16, y: -22, c: 0xffffff, s: 4.8, d: 0 },
        { x: 18, y: -20, c: 0xfde047, s: 4.5, d: 220 },
        { x: -22, y: -6, c: 0x38bdf8, s: 4.2, d: 440 },
        { x: 22, y: -4, c: 0xf472b6, s: 4.2, d: 660 },
        { x: -14, y: 14, c: 0xfef08a, s: 3.8, d: 880 },
        { x: 14, y: 16, c: 0xffffff, s: 3.8, d: 1100 },
      ];
      for (const st of starOffsets) {
        addSparkleStar(this.backGlowContainer, st.x, st.y, st.c, st.s, st.d, 650);
      }
    } else if (backKind === 'magic_orb') {
      // 🔮 Magic Orb: Hovering luminescent crystal node & bioluminescent fireflies
      const orbGroup = this.scene.add.container(-14, -14);
      this.backGlowContainer.add(orbGroup);
      this.facingDependentBackEffects.push({ obj: orbGroup, baseRelX: -14 });

      addSparkleStar(orbGroup, 0, 0, 0xc084fc, 4.5, 0, 700);

      if (!reducedMotion) {
        this.backTweens.push(
          this.scene.tweens.add({
            targets: orbGroup,
            y: -19,
            duration: 1200,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut',
          }),
        );
      }

      // Bioluminescent fireflies
      for (let i = 0; i < 4; i++) {
        const ff = this.scene.add.graphics();
        ff.setBlendMode(Phaser.BlendModes.ADD);
        ff.fillStyle(0xbef264, 0.95);
        ff.fillCircle(0, 0, 2.2);
        ff.fillStyle(0xffffff, 1);
        ff.fillCircle(0, 0, 1);
        const ang = (i / 4) * Math.PI * 2;
        const fx = Math.cos(ang) * 16;
        const fy = Math.sin(ang) * 16;
        ff.x = fx;
        ff.y = fy;
        orbGroup.add(ff);

        if (!reducedMotion) {
          this.backTweens.push(
            this.scene.tweens.add({
              targets: ff,
              x: Math.cos(ang + Math.PI * 0.5) * 18,
              y: Math.sin(ang + Math.PI * 0.5) * 18,
              yoyo: true,
              repeat: -1,
              duration: 900 + i * 200,
              ease: 'Sine.easeInOut',
            }),
          );
        }
      }
    }

    // --- HAT ACCESSORY: Diamond Crown Flare (anchored relative to backGlowContainer at y ≈ -24) ---
    if (hasHatEffect) {
      const crownY = -27;
      addSparkleStar(this.backGlowContainer, 0, crownY, 0x67e8f9, 4.8, 0, 800);
      addSparkleStar(this.backGlowContainer, -8, crownY + 4, 0xffffff, 3.5, 300, 700);
      addSparkleStar(this.backGlowContainer, 8, crownY + 4, 0xffffff, 3.5, 600, 700);
    }

    // --- FACE ACCESSORY: Starlight Pin Twinkle (anchored near temple) ---
    if (hasFaceEffect) {
      const pinX = 7;
      const pinY = -12;
      addSparkleStar(this.backGlowContainer, pinX, pinY, 0xfde047, 3.4, 150, 750);
    }

    this.updateBackFacing();
  }

  setAppearance(a: Appearance) {
    this.appearance = a;
    this.updateHeldFish();
    this.updateEquippedRodEffect();
    this.updateEquippedSwordEffect();
    this.updateEquippedBackEffect();
    const key = ensureAvatarTexture(this.scene, a);
    this.updateHeldFishFacing();
    this.updateBackFacing();
    if (key === this.texKey) return;
    this.texKey = key;
    this.sprite.setTexture(key, this.dir * 3);
    this.updateAnim(true);
  }

  setFacing(d: number) {
    this.animationState = '';
    this.dir = d;
    this.moving = false;
    this.sprite.stop();
    this.sprite.setFrame(d * 3);
    this.updateHeldFishFacing();
    this.updateBackFacing();
  }

  setStatus(text: string) {
    this.status?.destroy();
    this.status = null;
    const safe = sanitizeCanvasText(text, 64);
    if (!safe) return;
    this.status = this.scene.add
      .text(0, -AVATAR_FEET_OFFSET - 26 + this.boatSeatOffsetY, safe, {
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
    const offset = (this.status ? -AVATAR_FEET_OFFSET - 44 : -AVATAR_FEET_OFFSET - 26) + this.boatSeatOffsetY;
    this.bubble = this.scene.add.container(0, offset, [g, t]);
    this.container.add(this.bubble);
    this.bubbleTimer = this.scene.time.delayedCall(Math.min(8000, 3000 + text.length * 60), () => {
      this.bubble?.destroy();
      this.bubble = null;
    });
  }

  showEmote(emote: string) {
    this.emote?.destroy();
    this.emote = null;
    if (!emote) return;
    this.emote = this.scene.add
      .text(14, -AVATAR_FEET_OFFSET + 4 + this.boatSeatOffsetY, EMOTE_ICON[emote] ?? '', {
        fontSize: '20px',
        resolution: 2,
      })
      .setOrigin(0.5);
    this.container.add(this.emote);
    if (!useUi.getState().reducedMotion) {
      this.scene.tweens.add({
        targets: this.emote,
        y: this.emote.y - 10,
        duration: 400,
        yoyo: true,
        repeat: 2,
        ease: 'Sine.easeInOut',
      });
    }
  }

  updateAnim(force = false) {
    const state = `${this.texKey}:${this.dir}:${this.moving}`;
    if (!force && this.animationState === state) return;
    this.animationState = state;
    const key = `${this.texKey}:walk${this.dir}`;
    if (this.moving && this.scene.scene.key !== 'ocean') {
      if (force || this.sprite.anims.currentAnim?.key !== key || !this.sprite.anims.isPlaying)
        this.sprite.play(key, true);
    } else {
      this.sprite.stop();
      this.sprite.setFrame(this.dir * 3);
    }
    this.updateHeldFishFacing();
    this.updateBackFacing();
  }

  private setBoatSeatOffset(offsetY: number) {
    const delta = offsetY - this.boatSeatOffsetY;
    if (delta === 0) return;
    this.boatSeatOffsetY = offsetY;
    this.label.setY(this.baseLabelY + offsetY);
    this.status?.setY(this.status.y + delta);
    this.bubble?.setY(this.bubble.y + delta);
    this.emote?.setY(this.emote.y + delta);
    this.heldFishContainer?.setY(this.heldFishContainer.y + delta);
    this.rodGlowContainer?.setY(this.rodGlowContainer.y + delta);
    this.swordGlowContainer?.setY(this.swordGlowContainer.y + delta);
  }

  updateBoat(time: number, dtMs = 16, frameCtx?: AvatarFrameContext) {
    if (this.scene.scene.key !== 'ocean') {
      this.setBoatSeatOffset(0);
      this.steamboatLights?.hide();
      this.boatRowing?.hide();
      if (this.boatSprite) {
        this.boatSprite.destroy();
        this.boatSprite = null;
        this.shadow.setVisible(true);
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
    }
    if (drivingTractor !== this.wasDrivingTractor) {
      this.wasDrivingTractor = drivingTractor;
      this.sprite.setCrop();
      this.sprite.setPosition(0, this.baseSpriteY);
      this.label.setY(this.baseLabelY + this.boatSeatOffsetY);
    }

    this.sprite.setVisible(!driving);
    this.heldFishContainer?.setVisible(!driving && !drivingTractor);
    this.rodGlowContainer?.setVisible(!isLite && !driving && !drivingTractor);
    this.swordGlowContainer?.setVisible(!isLite && !driving && !drivingTractor);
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
        this.sprite.setFrame(dir * 3);
        this.sprite.setCrop(0, 0, AV_FRAME_W, 33);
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
      this.vehicleSprite.y = riding ? -29 : -17;
    } else if (this.vehicleSprite?.visible) {
      this.vehicleSprite.setVisible(false);
    }
    if (drivingTractor) {
      this.shadow?.setScale?.(1.35, 1.15);
      this.shadow?.setAlpha?.(0.22);
      if (this.moving && !reduced && allowDust) {
        this.dustTimer += dtMs;
        if (this.dustTimer >= 165) {
          this.dustTimer = 0;
          spawnFootstepDust(this.scene, this.container.x, this.container.y + 4);
        }
      }
      return;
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
        this.backGlowContainer.setRotation(this.sprite.rotation);
      }
    } else if (this.moving) {
      if (this.hasWings && !driving && !reduced) {
        const flyBob = Math.sin(time * 0.008 + this.breathSeed) * 1.8;
        const hoverY = -4.5 + flyBob;
        this.sprite.y = this.baseSpriteY + hoverY;
        const shadowScale = Math.max(0.65, 1 - -hoverY * 0.04);
        this.shadow?.setScale?.(shadowScale, shadowScale);
        this.shadow?.setAlpha?.(Math.max(0.12, 0.25 - -hoverY * 0.015));
      } else {
        this.sprite.y = this.baseSpriteY;
        this.shadow?.setScale?.(1, 1);
        this.shadow?.setAlpha?.(0.25);
        if (!reduced && allowDust) {
          this.dustTimer += dtMs;
          if (this.dustTimer >= 220) {
            this.dustTimer = 0;
            if (!driving) spawnFootstepDust(this.scene, this.container.x, this.container.y);
          }
        }
      }
      if (this.backGlowContainer) {
        this.backGlowContainer.setRotation(0);
        if (riding) {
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
        }
      }
    } else {
      this.dustTimer = 0;
      if (!reduced) {
        if (this.hasWings && !driving) {
          const hoverBob = Math.sin(time * 0.0045 + this.breathSeed) * 2.2;
          const hoverY = -3.5 + hoverBob;
          this.sprite.y = this.baseSpriteY + hoverY;
          const shadowScale = Math.max(0.7, 1 - -hoverY * 0.04);
          this.shadow?.setScale?.(shadowScale, shadowScale);
          this.shadow?.setAlpha?.(Math.max(0.14, 0.25 - -hoverY * 0.015));
        } else {
          this.sprite.y = this.baseSpriteY + Math.sin(time * 0.0035 + this.breathSeed) * 0.75;
          this.shadow?.setScale?.(1, 1);
          this.shadow?.setAlpha?.(0.25);
        }
      } else {
        this.shadow?.setScale?.(1, 1);
        this.shadow?.setAlpha?.(0.25);
      }
      if (this.backGlowContainer) {
        this.backGlowContainer.setRotation(0);
        if (riding) {
          const isLeft = this.dir === 1;
          const isRight = this.dir === 2;
          const relX = isLeft ? 9 : isRight ? -9 : 0;
          this.backGlowContainer.setPosition(relX, -34);
        } else {
          this.backGlowContainer.y = this.sprite.y + 4;
        }
      }
    }

    if (riding) {
      this.sprite.stop();
    }
    if (this.heldFishContainer && !reduced && !isLite) {
      const bob = Math.sin(time * 0.0035 + this.breathSeed) * 1.5;
      const verticalShift =
        this.boatSeatOffsetY !== 0 ? this.boatSeatOffsetY : this.sprite.y - this.baseSpriteY;
      this.heldFishContainer.setY(this.heldFishBaseY + verticalShift + bob);
    }
  }

  destroy() {
    this.vehicleLights?.destroy();
    this.tractorHeadlight?.destroy();
    this.tractorHeadlight = null;
    this.tractorSprite?.destroy();
    this.tractorSprite = null;
    this.steamboatLights?.destroy();
    this.bubbleTimer?.remove();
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

  constructor(
    private scene: Phaser.Scene,
    private room: Room,
    world: { width: number; height: number; blockers: Rect[]; speed?: number },
    private onSelfMove?: (x: number, y: number) => void,
  ) {
    this.world = world;
    this.selfSessionId = room.sessionId;
    this.$ = getStateCallbacks(room);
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
    const a = this.self.appearance;
    this.self.setAppearance({ ...a, heldFish });
  }

  setSelfFishing(isFishing: boolean, facingDir?: number) {
    if (!this.self) return;
    if (facingDir !== undefined) {
      this.self.setFacing(facingDir);
    }
    const a = this.self.appearance;
    this.self.setAppearance({ ...a, isFishing });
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
              if (key === 'town' || key === 'farm' || key === 'farm_valley') {
                if (av.isDrivingTractor) {
                  const tTier = Math.max(1, Math.min(3, av.tractorTier || 1)) as ActiveTractorTier;
                  this.world.speed = TRACTOR_SPEED_PX[tTier];
                } else {
                  this.world.speed = av.vehicle ? drivingSpeed(av.vehicle, p.x, p.y, true) : PLAYER_SPEED;
                }
              }
              if (p.speed !== undefined) this.setWorldSpeed(p.speed);
              this.prediction?.reconcile(p, this.world);
            } else {
              av.target = { x: p.x, y: p.y };
              if (!(this.room.state as { simulationTime?: number }).simulationTime) {
                av.dir = p.dir;
                av.moving = p.moving;
                av.updateAnim();
              }
            }
            av.container.setAlpha(p.connected ? 1 : 0.45);
          }),
          $p.listen('appearance', (v) => av.setAppearance(parseAppearance(String(v)))),
          $p.listen('status', (v) => av.setStatus(String(v ?? ''))),
          $p.listen('emote', (v) => av.showEmote(String(v ?? ''))),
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
      const sceneKey = this.scene.scene.key;
      if (sceneKey === 'town' || sceneKey === 'farm' || sceneKey === 'farm_valley') {
        if (av.isDrivingTractor) {
          const tTier = Math.max(1, Math.min(3, av.tractorTier || 1)) as ActiveTractorTier;
          this.world.speed = TRACTOR_SPEED_PX[tTier];
        } else {
          this.world.speed = av.vehicle ? drivingSpeed(av.vehicle, before.x, before.y, true) : PLAYER_SPEED;
        }
      }
      const next = this.prediction.predict(this.seq, activeInput, moveDtMs, this.world);
      const display = smoothMovement(av.container, before, next, moveDtMs);
      av.container.setPosition(display.x, display.y);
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
      if (next.x !== this.lastSelfMoveX || next.y !== this.lastSelfMoveY) {
        this.lastSelfMoveX = next.x;
        this.lastSelfMoveY = next.y;
        this.onSelfMove?.(next.x, next.y);
      }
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
          av.dir = sample.dir;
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
  }

  destroy() {
    this.scripted.clear();
    this.cleanup.forEach((fn) => fn());
    this.playerCleanup.forEach((callbacks) => callbacks.forEach((fn) => fn()));
    this.playerCleanup.clear();
    this.avatars.forEach((a) => a.destroy());
    this.avatars.clear();
  }
}
