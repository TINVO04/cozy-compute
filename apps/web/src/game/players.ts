import {
  DEFAULT_APPEARANCE,
  drivingSpeed,
  vehicleById,
  PLAYER_SPEED,
  normalizeBoatId,
  normalizeRodId,
  type Appearance,
  type MoveInput,
  type Rect,
} from '@cozy/game-data';
import { getStateCallbacks, type Room } from 'colyseus.js';
import Phaser from 'phaser';
import { avatarFeetOffset, AVATAR_FEET_OFFSET, ensureAvatarTexture } from './avatars';
import { spawnFootstepDust, spawnWaterWake } from './atmosphere';

import { ensureVehicleTexture } from '../art/vehicle';
import { ensureRiddenVehicleTexture } from '../art/rider';
import type { Dir } from '../art/avatar';
import {
  BOAT_SPRITE_ORIGIN_Y,
  BOAT_SPRITE_Y,
  boatWorldScaleFor,
  boatPassengerCenterY,
  ensureBoatTexture,
} from '../art/boat';
import { useUi } from '../lib/store';
import { fishRenderDimensions, getSpeciesData } from '../art/fish';
import { ensureFishTexture } from './fish-texture';
import { MovementPrediction, smoothMovement } from './movement-prediction';
import { MovementInterpolation } from './movement-interpolation';
import { boatPose } from './river-motion';
import { SteamboatLights } from './boat-lights';
import { BoatRowingController } from './boat-rowing';
import { VehicleLights } from './vehicle-lights';
import { ensureWingTexture, WING_FLAP_CONFIG } from '../art/wing-textures';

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
  shadow: Phaser.GameObjects.Ellipse;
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
  feetOffset = 0;
  breathSeed = 0;
  dustTimer = 0;
  heldFishContainer: Phaser.GameObjects.Container | null = null;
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
  backTweens: Phaser.Tweens.Tween[] = [];
  facingDependentBackEffects: { obj: { x: number }; baseRelX: number }[] = [];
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
  private animationState = '';
  vehicle = '';
  vehicleSprite: Phaser.GameObjects.Image | null = null;
  private ridingTwoWheeler = false;
  private vehicleLights: VehicleLights | null = null;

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
    this.feetOffset = avatarFeetOffset(appearance);
    this.shadow = scene.add.ellipse(0, 0, 22, 8, 0x2a2438, 0.25);
    this.texKey = ensureAvatarTexture(scene, appearance);
    this.baseSpriteY = -this.feetOffset / 2 - 3;
    this.baseLabelY = -this.feetOffset - 8;
    this.breathSeed = Math.random() * 100;
    this.sprite = scene.add.sprite(0, this.baseSpriteY, this.texKey, 0);
    this.label = scene.add
      .text(0, this.baseLabelY, name, {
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
    if (!isSelf) this.sprite.on('pointerdown', () => useUi.getState().inspect(userId));
    this.target = { x, y };
    this.updateHeldFish();
    this.updateEquippedRodEffect();
    this.updateEquippedSwordEffect();
    this.updateEquippedBackEffect();
  }

  clearHeldFishEffects() {
    for (const t of this.heldFishTweens) {
      t.stop();
      t.remove();
    }
    this.heldFishTweens = [];
    this.facingDependentEffects = [];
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
    if (this.backGlowContainer) {
      this.backGlowContainer.destroy();
      this.backGlowContainer = null;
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
      this.baseLabelY = -this.feetOffset - 8;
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

    // --- 1. BACKDROP AURA (Rendered BEHIND the fish sprite) ---
    if (rarity === 'sovereign' || rarity === 'defiant') {
      const color = rarity === 'sovereign' ? 0x67e8f9 : 0xfb7185;
      const accent = rarity === 'sovereign' ? 0xc4b5fd : 0xfde68a;
      const halo = this.scene.add.graphics();
      halo.lineStyle(2, color, 0.65);
      halo.strokeEllipse(0, 0, targetW * 1.36, targetH * 1.5);
      halo.lineStyle(1, accent, 0.5);
      halo.strokeEllipse(0, 0, targetW * 1.56, targetH * 1.18);
      this.heldFishContainer.add(halo);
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
      const aura = this.scene.add.graphics();
      aura.fillStyle(0xd97706, 0.32);
      aura.fillEllipse(0, 0, targetW * 1.6, targetH * 1.7);
      aura.fillStyle(0xf59e0b, 0.48);
      aura.fillEllipse(0, 0, targetW * 1.3, targetH * 1.4);
      aura.fillStyle(0xfde047, 0.62);
      aura.fillEllipse(0, 0, targetW * 1.05, targetH * 1.15);
      this.heldFishContainer.add(aura);

      const sunburst = this.scene.add.graphics();
      const rays = 8;
      const rayLen = Math.max(targetW, targetH) * 0.72;
      sunburst.lineStyle(2, 0xfef08a, 0.65);
      for (let i = 0; i < rays; i++) {
        const ang = (i / rays) * Math.PI * 2;
        sunburst.lineBetween(0, 0, Math.cos(ang) * rayLen, Math.sin(ang) * rayLen * (targetH / targetW));
      }
      this.heldFishContainer.add(sunburst);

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
      const aura = this.scene.add.graphics();
      aura.fillStyle(0x6b21a8, 0.3);
      aura.fillEllipse(0, 0, targetW * 1.5, targetH * 1.6);
      aura.fillStyle(0xa855f7, 0.45);
      aura.fillEllipse(0, 0, targetW * 1.25, targetH * 1.35);
      aura.fillStyle(0xe879f9, 0.55);
      aura.fillEllipse(0, 0, targetW * 1.05, targetH * 1.15);
      this.heldFishContainer.add(aura);

      const ring = this.scene.add.graphics();
      ring.lineStyle(1.8, 0x38bdf8, 0.6);
      ring.strokeEllipse(0, 0, targetW * 1.22, targetH * 1.28);
      this.heldFishContainer.add(ring);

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
      const aura = this.scene.add.graphics();
      aura.fillStyle(0x0369a1, 0.28);
      aura.fillEllipse(0, 0, targetW * 1.38, targetH * 1.48);
      aura.fillStyle(0x0284c7, 0.42);
      aura.fillEllipse(0, 0, targetW * 1.15, targetH * 1.25);
      aura.fillStyle(0x38bdf8, 0.55);
      aura.fillEllipse(0, 0, targetW * 0.95, targetH * 1.05);
      this.heldFishContainer.add(aura);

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

    // --- 3. FOREGROUND PARTICLES & SPARKLING STARS ---
    const addSparkleStar = (relX: number, relY: number, color: number, size: number, delayMs: number) => {
      const spk = this.scene.add.graphics();
      const initialX = this.dir === 1 ? -relX : relX;
      spk.x = initialX;
      spk.y = relY;
      spk.fillStyle(color, 1);
      spk.beginPath();
      spk.moveTo(0, -size);
      spk.lineTo(size * 0.35, -size * 0.35);
      spk.lineTo(size, 0);
      spk.lineTo(size * 0.35, size * 0.35);
      spk.lineTo(0, size);
      spk.lineTo(-size * 0.35, size * 0.35);
      spk.lineTo(-size, 0);
      spk.lineTo(-size * 0.35, -size * 0.35);
      spk.closePath();
      spk.fillPath();
      spk.fillStyle(0xffffff, 0.95);
      spk.fillRect(-0.75, -0.75, 1.5, 1.5);

      this.heldFishContainer!.add(spk);
      this.facingDependentEffects.push({ obj: spk, baseRelX: relX });

      if (!reducedMotion) {
        spk.setScale(0.2);
        spk.setAlpha(0);
        const tw = this.scene.tweens.add({
          targets: spk,
          scaleX: 1.25,
          scaleY: 1.25,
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

    if (rarity === 'sovereign' || rarity === 'defiant') {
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

    // --- 4. SPECIES-SPECIFIC UNIQUE EFFECTS ---
    if (speciesId === 'narwhal') {
      // Cá Kỳ Lân Bắt Sóng Wi-Fi: Expanding concentric Wi-Fi wave pulses from horn!
      const hornBaseX = targetW * 0.44;
      const hornBaseY = -targetH * 0.08;

      for (let w = 0; w < 3; w++) {
        const wave = this.scene.add.graphics();
        const startX = this.dir === 1 ? -hornBaseX : hornBaseX;
        wave.x = startX;
        wave.y = hornBaseY;
        wave.lineStyle(2.5, 0x38bdf8, 0.95);
        wave.strokeCircle(0, 0, 7);
        this.heldFishContainer.add(wave);
        this.facingDependentEffects.push({ obj: wave, baseRelX: hornBaseX });

        if (!reducedMotion) {
          wave.setScale(0.25);
          wave.setAlpha(0.95);
          const tw = this.scene.tweens.add({
            targets: wave,
            scaleX: 2.8,
            scaleY: 2.8,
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
      const beacon = this.scene.add.graphics();
      const beaconX = this.dir === 1 ? -hornBaseX : hornBaseX;
      beacon.x = beaconX;
      beacon.y = hornBaseY;
      beacon.fillStyle(0x38bdf8, 0.95);
      beacon.fillCircle(0, 0, 4);
      beacon.fillStyle(0xffffff, 1);
      beacon.fillCircle(0, 0, 2);
      this.heldFishContainer.add(beacon);
      this.facingDependentEffects.push({ obj: beacon, baseRelX: hornBaseX });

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

      const lantern = this.scene.add.graphics();
      const lanternX = this.dir === 1 ? -bulbBaseX : bulbBaseX;
      lantern.x = lanternX;
      lantern.y = bulbBaseY;
      lantern.fillStyle(0xfde047, 0.45);
      lantern.fillCircle(0, 0, 10);
      lantern.fillStyle(0xfacc15, 0.85);
      lantern.fillCircle(0, 0, 5);
      lantern.fillStyle(0xffffff, 1);
      lantern.fillCircle(0, 0, 2.5);
      this.heldFishContainer.add(lantern);
      this.facingDependentEffects.push({ obj: lantern, baseRelX: bulbBaseX });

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
      const sparks = this.scene.add.graphics();
      sparks.lineStyle(1.5, 0xfef08a, 0.9);
      sparks.lineBetween(-targetW * 0.25, -targetH * 0.2, targetW * 0.2, -targetH * 0.15);
      sparks.lineStyle(1.5, 0x38bdf8, 0.9);
      sparks.lineBetween(-targetW * 0.2, targetH * 0.2, targetW * 0.25, targetH * 0.15);
      this.heldFishContainer.add(sparks);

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
      const crownGlow = this.scene.add.graphics();
      const startX = this.dir === 1 ? -crownX : crownX;
      crownGlow.x = startX;
      crownGlow.y = crownY;
      crownGlow.fillStyle(0xf59e0b, 0.85);
      crownGlow.fillCircle(0, 0, 5);
      crownGlow.fillStyle(0xffffff, 1);
      crownGlow.fillCircle(0, 0, 2);
      this.heldFishContainer.add(crownGlow);
      this.facingDependentEffects.push({ obj: crownGlow, baseRelX: crownX });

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

    if (isGiant) {
      // Hoisted proudly above the player's head
      this.heldFishBaseY = -this.feetOffset - Math.max(12, Math.round(targetH * 0.45)) - 4;
      this.heldFishContainer.setY(this.heldFishBaseY + this.boatSeatOffsetY);
      // Place player name neatly above hoisted fish
      const labelY = this.heldFishBaseY - targetH / 2 - 8;
      this.baseLabelY = labelY;
      this.label.setY(this.baseLabelY + this.boatSeatOffsetY);
    } else {
      // Held at chest level in front
      this.heldFishBaseY = -22;
      this.heldFishContainer.setY(this.heldFishBaseY + this.boatSeatOffsetY);
      this.baseLabelY = -this.feetOffset - 8;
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

    const normId = normalizeRodId(rodId);
    const rodVisuals: Record<string, { body: number; wrap: number; glow: number | null }> = {
      rod_twig: { body: 0x854d0e, wrap: 0x65a30d, glow: null },
      rod_wooden: { body: 0xb45309, wrap: 0xd97706, glow: null },
      rod_fiberglass: { body: 0x0284c7, wrap: 0x38bdf8, glow: 0x38bdf8 },
      rod_pro_carbon: { body: 0x1e293b, wrap: 0xef4444, glow: 0xa855f7 },
      rod_golden_legend: { body: 0xf59e0b, wrap: 0xfef08a, glow: 0xf59e0b },
      rod_abyssal: { body: 0x581c87, wrap: 0x06b6d4, glow: 0x8b5cf6 },
    };
    const vis = rodVisuals[normId] ?? rodVisuals.rod_twig!;

    this.rodGlowContainer = this.scene.add.container(0, this.boatSeatOffsetY);
    this.container.add(this.rodGlowContainer);

    // Draw the fishing rod diagonally across back
    const rodGfx = this.scene.add.graphics();
    const isLeft = this.dir === 1;
    const startX = isLeft ? 5 : -5;
    const endX = isLeft ? -9 : 9;
    const startY = -this.feetOffset / 2 + 10;
    const endY = -this.feetOffset - 8;

    // Handle / grip
    rodGfx.lineStyle(3, 0x1e293b, 1);
    rodGfx.lineBetween(startX, startY, startX + (endX - startX) * 0.25, startY + (endY - startY) * 0.25);

    // Rod shaft
    rodGfx.lineStyle(2, vis.body, 1);
    rodGfx.lineBetween(startX + (endX - startX) * 0.25, startY + (endY - startY) * 0.25, endX, endY);

    // Guide thread wrapping (sleek cross bands, never breaking the shaft)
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

    this.rodGlowContainer.add(rodGfx);

    // Aura sparkle tween for enchanted rods
    if (vis.glow !== null) {
      const tipSparkle = this.scene.add.graphics();
      tipSparkle.x = endX;
      tipSparkle.y = endY;
      tipSparkle.fillStyle(vis.glow, 0.9);
      tipSparkle.fillCircle(0, 0, 3.5);
      tipSparkle.fillStyle(0xffffff, 1);
      tipSparkle.fillCircle(0, 0, 1.4);
      this.rodGlowContainer.add(tipSparkle);

      if (!useUi.getState().reducedMotion) {
        const tw = this.scene.tweens.add({
          targets: tipSparkle,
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

    this.updateRodFacing();
  }

  updateRodFacing() {
    if (!this.rodGlowContainer) return;
    const driving =
      Boolean(this.vehicle) && (this.scene.scene.key === 'town' || this.scene.scene.key === 'farm');
    if (driving || this.appearance.heldFish || this.appearance.isFishing) {
      this.rodGlowContainer.setVisible(false);
      return;
    }
    this.rodGlowContainer.setVisible(true);
    if (this.dir === 3) {
      this.rodGlowContainer.setDepth(this.sprite.depth + 1);
    } else {
      this.rodGlowContainer.setDepth(this.sprite.depth - 1);
    }
  }

  updateEquippedSwordEffect() {
    this.clearSwordEffects();
  }

  updateBackFacing() {
    if (!this.backGlowContainer) return;
    const def = vehicleById(this.vehicle);
    const kind = def?.kind;
    const driving =
      Boolean(this.vehicle) && (this.scene.scene.key === 'town' || this.scene.scene.key === 'farm');
    const riding = driving && (kind === 'bicycle' || kind === 'motorcycle');

    const isLeft = this.dir === 1;
    const isRight = this.dir === 2;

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

    const reducedMotion = useUi.getState().reducedMotion;

    // Helper: Add shimmering diamond sparkle star with cross flares and additive blending
    const addSparkleStar = (
      parent: Phaser.GameObjects.Container,
      relX: number,
      relY: number,
      color: number,
      size: number,
      delayMs: number,
      duration = 650,
    ) => {
      const spk = this.scene.add.graphics();
      const initialX = this.dir === 1 ? -relX : relX;
      spk.x = initialX;
      spk.y = relY;
      spk.setBlendMode(Phaser.BlendModes.ADD);

      // Light ray flares
      spk.lineStyle(1.6, color, 0.9);
      spk.lineBetween(-size * 1.6, 0, size * 1.6, 0);
      spk.lineBetween(0, -size * 1.6, 0, size * 1.6);

      // Diamond core
      spk.fillStyle(color, 1);
      spk.beginPath();
      spk.moveTo(0, -size);
      spk.lineTo(size * 0.35, -size * 0.35);
      spk.lineTo(size, 0);
      spk.lineTo(size * 0.35, size * 0.35);
      spk.lineTo(0, size);
      spk.lineTo(-size * 0.35, size * 0.35);
      spk.lineTo(-size, 0);
      spk.lineTo(-size * 0.35, -size * 0.35);
      spk.closePath();
      spk.fillPath();

      // White hot center
      spk.fillStyle(0xffffff, 1);
      spk.fillCircle(0, 0, Math.max(1, size * 0.32));

      parent.add(spk);
      this.facingDependentBackEffects.push({ obj: spk, baseRelX: relX });

      if (!reducedMotion) {
        spk.setScale(0.25);
        spk.setAlpha(0.2);
        const tw = this.scene.tweens.add({
          targets: spk,
          scaleX: 1.35,
          scaleY: 1.35,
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

    // Helper: Rising ethereal energy motes / dust drifting upward into the sky
    const addAscendingMotes = (
      parent: Phaser.GameObjects.Container,
      colors: number[],
      count: number,
      spreadX: number,
      riseDist: number,
    ) => {
      for (let i = 0; i < count; i++) {
        const p = this.scene.add.graphics();
        p.setBlendMode(Phaser.BlendModes.ADD);
        const c = colors[i % colors.length]!;
        p.fillStyle(c, 0.9);
        p.fillCircle(0, 0, 1.8);
        p.fillStyle(0xffffff, 1);
        p.fillCircle(0, 0, 0.9);

        const startX = (i / (count - 1 || 1) - 0.5) * spreadX * 2;
        const startY = 8 + (i % 3) * 4;
        p.x = startX;
        p.y = startY;
        parent.add(p);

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

    // --- HAT ACCESSORY: Diamond Crown Crown Flare ---
    if (hasHatEffect) {
      const crownY = -AVATAR_FEET_OFFSET + 2;
      addSparkleStar(this.backGlowContainer, 0, crownY, 0x67e8f9, 5.2, 0, 800);
      addSparkleStar(this.backGlowContainer, -8, crownY + 4, 0xffffff, 3.8, 300, 700);
      addSparkleStar(this.backGlowContainer, 8, crownY + 4, 0xffffff, 3.8, 600, 700);
    }

    // --- FACE ACCESSORY: Starlight Pin Twinkle ---
    if (hasFaceEffect) {
      const pinX = 7;
      const pinY = -AVATAR_FEET_OFFSET + 18;
      addSparkleStar(this.backGlowContainer, pinX, pinY, 0xfde047, 3.6, 150, 750);
    }

    this.updateBackFacing();
  }

  setAppearance(a: Appearance) {
    this.appearance = a;
    const feet = avatarFeetOffset(a);
    if (feet !== this.feetOffset) {
      this.feetOffset = feet;
      this.baseSpriteY = -feet / 2 - 3;
      this.sprite.setY(this.baseSpriteY);
      this.label.setY(-feet - 8);
    }
    this.updateEquippedRodEffect();
    this.updateHeldFish();
    this.updateEquippedSwordEffect();
    this.updateEquippedBackEffect();
    const key = ensureAvatarTexture(this.scene, a);
    this.updateHeldFishFacing();
    this.updateBackFacing();
    this.updateRodFacing();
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
    this.updateRodFacing();
  }

  setStatus(text: string) {
    this.status?.destroy();
    this.status = null;
    if (!text) return;
    this.status = this.scene.add
      .text(0, -this.feetOffset - 26 + this.boatSeatOffsetY, text, {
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
    this.bubble?.destroy();
    this.bubbleTimer?.remove();
    const t = this.scene.add
      .text(0, 0, text, {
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
    const offset = (this.status ? -this.feetOffset - 44 : -this.feetOffset - 26) + this.boatSeatOffsetY;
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
      .text(14, -this.feetOffset + 4 + this.boatSeatOffsetY, EMOTE_ICON[emote] ?? '', {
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
    this.updateRodFacing();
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

  updateBoat(time: number, dtMs = 16) {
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

    const ui = useUi.getState();
    const pose = boatPose(
      time,
      this.container.x,
      this.container.y,
      boatId,
      dir,
      this.moving,
      ui.weather.windSpeedKmh,
      ui.reducedMotion,
    );
    this.boatSprite.setY(BOAT_SPRITE_Y + pose.heave).setRotation(pose.roll);
    if (boatId === 'boat_trawler') {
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

  update(dtMs: number, time: number) {
    const driving =
      Boolean(this.vehicle) && (this.scene.scene.key === 'town' || this.scene.scene.key === 'farm');
    if (driving && !this.vehicleLights) this.vehicleLights = new VehicleLights(this.scene);
    this.vehicleLights?.update(driving ? this.vehicle : '', this.container.x, this.container.y, this.dir);
    const def = vehicleById(this.vehicle);
    const kind = def?.kind;
    const riding = driving && (kind === 'bicycle' || kind === 'motorcycle');
    if (riding !== this.ridingTwoWheeler) {
      this.ridingTwoWheeler = riding;
      this.sprite.setCrop();
      this.updateBackFacing();
    }
    this.sprite.setVisible(!driving);
    this.heldFishContainer?.setVisible(!driving);
    this.rodGlowContainer?.setVisible(!driving);
    this.swordGlowContainer?.setVisible(!driving);
    this.backGlowContainer?.setVisible(!driving || riding);
    if (driving) {
      const frame = this.moving && !useUi.getState().reducedMotion ? 1 + (Math.floor(time / 140) % 3) : 0;
      const key = riding
        ? ensureRiddenVehicleTexture(this.scene, this.appearance, this.vehicle, this.dir as Dir, frame)
        : ensureVehicleTexture(this.scene, this.vehicle, this.dir, frame);
      if (!this.vehicleSprite) {
        this.vehicleSprite = this.scene.add.image(0, -14, key);
        this.container.addAt(this.vehicleSprite, 1);
      }
      this.vehicleSprite.setTexture(key).setVisible(true);
      // contactY=37 (61 in the composite) is aligned with the player ground point.
      this.vehicleSprite.y = riding ? -29 : -17;
    } else this.vehicleSprite?.setVisible(false);
    if (this.scene.scene.key === 'ocean') {
      this.updateBoat(time, dtMs);
      if (this.moving && !useUi.getState().reducedMotion) {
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
      if (this.hasWings && !driving && !useUi.getState().reducedMotion) {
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
        if (!useUi.getState().reducedMotion) {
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
              ? [0, 1, 0, -1][
                  (this.moving && !useUi.getState().reducedMotion ? 1 + (Math.floor(time / 140) % 3) : 0) % 4
                ]!
              : 0;
          const relX = isLeft ? 9 : isRight ? -9 : 0;
          this.backGlowContainer.setPosition(relX, -34 + bounce);
        } else {
          this.backGlowContainer.y = this.sprite.y + 4;
        }
      }
    } else {
      this.dustTimer = 0;
      if (!useUi.getState().reducedMotion) {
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
    if (this.heldFishContainer && !useUi.getState().reducedMotion) {
      const bob = Math.sin(time * 0.0035 + this.breathSeed) * 1.5;
      const verticalShift =
        this.boatSeatOffsetY !== 0 ? this.boatSeatOffsetY : this.sprite.y - this.baseSpriteY;
      this.heldFishContainer.setY(this.heldFishBaseY + verticalShift + bob);
    }
  }

  destroy() {
    this.vehicleLights?.destroy();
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

const parseAppearance = (raw: string): Appearance => {
  try {
    return { ...DEFAULT_APPEARANCE, ...(JSON.parse(raw) as Appearance) };
  } catch {
    return DEFAULT_APPEARANCE;
  }
};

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
  avatars = new Map<string, Avatar>();
  self: Avatar | null = null;
  selfSessionId = '';
  private input: MoveInput = { x: 0, y: 0 };
  private seq = 0;
  private prediction: MovementPrediction | null = null;
  private sendAcc = 0;
  private lastSent: MoveInput | null = null;
  private cleanup: (() => void)[] = [];
  private playerCleanup = new Map<string, (() => void)[]>();
  private world: { width: number; height: number; blockers: Rect[]; speed?: number };
  private $: ReturnType<typeof getStateCallbacks>;

  constructor(
    private scene: Phaser.Scene,
    private room: Room,
    world: { width: number; height: number; blockers: Rect[]; speed?: number },
    private onSelfMove?: (x: number, y: number) => void,
  ) {
    this.world = world;
    this.selfSessionId = room.sessionId;
    this.$ = getStateCallbacks(room);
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
        }
        this.avatars.get(sid)?.destroy();
        this.avatars.delete(sid);
      }),
    );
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

    // Also listen to state updates in case initial snapshot was delayed
    const onState = (state: unknown) => {
      const s = state as { players?: Map<string, PlayerSnapshot>; simulationTime?: number };
      const receivedAt = performance.now();
      if (s?.players && typeof s.players.forEach === 'function') {
        s.players.forEach((p, sid) => {
          if (!this.avatars.has(sid)) {
            this.add(p, sid);
          }
          const avatar = this.avatars.get(sid);
          if (avatar && avatar !== this.self && s.simulationTime !== undefined) {
            avatar.interpolation.push(
              { x: p.x, y: p.y, dir: p.dir, moving: p.moving, time: s.simulationTime },
              receivedAt,
            );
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
      av.setStatus(p.status);
      av.container.setAlpha(p.connected ? 1 : 0.45);
      this.avatars.set(sid, av);
      if (isSelf) {
        if (p.speed !== undefined) this.setWorldSpeed(p.speed);
        this.self = av;
        this.prediction = new MovementPrediction({ x: p.x, y: p.y });
        this.seq = p.seq;
        this.lastSent = null;
        this.sendAcc = 50;
        this.scene.cameras.main.startFollow(av.container, true, 0.12, 0.12);
      }
      const $p = this.$(p as never) as unknown as Callbacks;
      this.playerCleanup.set(sid, [
        $p.onChange(() => {
          av.vehicle = p.vehicle || '';
          if (isSelf && !this.scripted.has(sid)) {
            if (this.scene.scene.key === 'town' || this.scene.scene.key === 'farm')
              this.world.speed = av.vehicle ? drivingSpeed(av.vehicle, p.x, p.y, true) : PLAYER_SPEED;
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
    } catch (err) {
      console.warn('[PlayerLayer] error adding avatar:', err);
    }
  }

  setInput(input: MoveInput) {
    this.input = input;
  }

  update(dtMs: number, time = 0) {
    if (!this.room.connection.isOpen) return;
    const dt = dtMs / 1000;
    // A sequence identifies a direction change, not a redundant repeat of a held key.
    // WebSockets are reliable: send changes immediately, with a 1 Hz keepalive.
    this.sendAcc += dtMs;
    const changed = !this.lastSent || this.input.x !== this.lastSent.x || this.input.y !== this.lastSent.y;
    const sendInterval = 1000;
    if (this.self && (this.seq === 0 || changed || this.sendAcc >= sendInterval)) {
      this.sendAcc = 0;
      if (this.seq === 0 || changed) this.seq++;
      this.lastSent = { ...this.input };
      this.room.send('input', { ...this.input, seq: this.seq });
    }
    // local prediction
    if (this.self && this.prediction && !this.scripted.has(this.selfSessionId)) {
      const av = this.self;
      const moving = this.input.x !== 0 || this.input.y !== 0;
      const before = this.prediction.position;
      if (this.scene.scene.key === 'town' || this.scene.scene.key === 'farm')
        this.world.speed = av.vehicle ? drivingSpeed(av.vehicle, before.x, before.y, true) : PLAYER_SPEED;
      const next = this.prediction.predict(this.seq, this.input, dtMs, this.world);
      const display = smoothMovement(av.container, before, next, dtMs);
      av.container.setPosition(display.x, display.y);
      if (moving) {
        if (this.input.x < 0) av.dir = 1;
        else if (this.input.x > 0) av.dir = 2;
        else if (this.input.y < 0) av.dir = 3;
        else av.dir = 0;
      }
      if (av.moving !== moving) {
        av.moving = moving;
        av.updateAnim();
      } else if (moving) av.updateAnim();
      this.onSelfMove?.(next.x, next.y);
    }
    // interpolate remote players, run micro-animations, and depth-sort everyone by feet position
    const now = performance.now();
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
          if (sid === this.selfSessionId) this.prediction = new MovementPrediction(motion.to);
          else av.target = { ...motion.to };
        }
      } else if (sid !== this.selfSessionId) {
        const sample = av.interpolation.sample(now);
        if (sample) {
          av.container.setPosition(sample.x, sample.y);
          av.dir = sample.dir;
          av.moving = sample.moving;
          av.updateAnim();
        } else {
          const k = 1 - Math.exp(-dt * 10);
          av.container.x += (av.target.x - av.container.x) * k;
          av.container.y += (av.target.y - av.container.y) * k;
        }
      }
      av.update(dtMs, time);
      if (av.container.depth !== av.container.y) av.container.setDepth(av.container.y);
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
