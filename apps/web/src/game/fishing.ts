import {
  FISHING_NIBBLE_DURATION_MS,
  FISHING_RODS,
  SHADOW_TIER_CONFIG,
  computePowerCastTarget,
  effectiveShadowRetreatDistance,
  type FishArchetype,
  type FishShadowTier,
  type FishingBehaviorConfig,
  type RodConfig,
  type ShadowTierInfo,
  type ShadowTierOverride,
} from '@cozy/game-data';
import type Phaser from 'phaser';
import { play } from '../lib/sound';
import { useUi } from '../lib/store';
import { fishNibblePose, fishStrikePose } from './fishing-motion';
import { createWaterSurfaceMask, drawOrganicFishShadow } from './fish-shadow';
import { ensureFishTexture } from './fish-texture';
import { fishRenderDimensions } from '../art/fish';
import { playCatchBurstVfx, playWaterGeyserVfx, playWaterSplashVfx } from './vfx';

export interface FishingSessionParams {
  selfX: number;
  selfY: number;
  waterX?: number;
  waterY?: number;
  facingDir?: number;
  castPowerRatio?: number;
  shadowTier: FishShadowTier;
  customShadow?: ShadowTierOverride | null;
  archetype?: FishArchetype;
  fakeoutIndices?: number[];
  nibbleCount: number;
  nibbleTimes: number[];
  nibbleOrbitTurns?: number[];
  biteInMs: number;
  shadowDelayMs?: number;
  behavior?: Partial<FishingBehaviorConfig>;
  equippedRod?: RodConfig;
  onNibble?: (index: number, isFakeout?: boolean) => void;
  onBite?: () => void;
}

export class InWorldFishingController {
  private scene: Phaser.Scene;
  private active = false;
  public isRemote = false;
  private params: FishingSessionParams | null = null;
  private startTime = 0;
  private biteAt = 0;
  private shadowAppearAt = 0;
  private shadowSpawnedRipple = false;

  // Visual game objects in Phaser world
  private lineGraphics: Phaser.GameObjects.Graphics | null = null;
  private rodGraphics: Phaser.GameObjects.Graphics | null = null;
  private shadowGraphics: Phaser.GameObjects.Graphics | null = null;
  private shadowMask: Phaser.Display.Masks.GeometryMask | null = null;
  private shadowMaskGraphics: Phaser.GameObjects.Graphics | null = null;
  private aimGraphics: Phaser.GameObjects.Graphics | null = null;
  private bobberContainer: Phaser.GameObjects.Container | null = null;
  private bobberSprite: Phaser.GameObjects.Graphics | null = null;
  private exclamation: Phaser.GameObjects.Container | null = null;
  private ripples: { circle: Phaser.GameObjects.Arc; alpha: number; scale: number }[] = [];
  private splashes: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    p: Phaser.GameObjects.Arc;
    alpha: number;
  }[] = [];
  private flyingFish: Phaser.GameObjects.Image | null = null;
  private landingFish: Phaser.GameObjects.Graphics | null = null;
  private landingTween: Phaser.Tweens.Tween | null = null;

  // Coordinates
  private rodTipX = 0;
  private rodTipY = 0;
  private bobberBaseX = 0;
  private bobberBaseY = 0;
  private bobberCurrentX = 0;
  private bobberCurrentY = 0;
  private fishStartX = 0;
  private fishStartY = 0;
  private fishCurrentX = 0;
  private fishCurrentY = 0;
  private fishAngle = 0;
  private approachAngle = 0;
  private nibbleApproachAngles: number[] = [];

  private isBite = false;
  private isReeling = false;
  private isLanding = false;
  private playedNibbles = new Set<number>();
  private bobberJitter = 0;
  private rodFlex = 0;
  private facingDir = 1;
  private isReadyOnly = false;
  private readyRod: RodConfig | null = null;
  private readySelfX = 0;
  private readySelfY = 0;

  constructor(scene: Phaser.Scene, options?: { isRemote?: boolean }) {
    this.scene = scene;
    if (options?.isRemote) {
      this.isRemote = true;
    }
  }

  getScene(): Phaser.Scene {
    return this.scene;
  }

  getFacingDir(): number {
    return this.facingDir;
  }

  private seatOffset(x: number, y: number) {
    return (
      (
        this.scene as Phaser.Scene & {
          getFishingSeatOffset?: (x: number, y: number) => { x: number; y: number };
        }
      ).getFishingSeatOffset?.(x, y) ?? { x: 0, y: 0 }
    );
  }

  triggerRemoteNibble(index: number) {
    if (!this.active || this.playedNibbles.has(index)) return;
    this.bobberJitter = (Math.random() - 0.5) * 8;
    this.spawnRipple(this.bobberCurrentX, this.bobberCurrentY, 1.15);
    if (!this.playedNibbles.has(index)) {
      this.playedNibbles.add(index);
    }
  }

  triggerRemoteBite() {
    this.triggerBite();
  }

  /** Puts character into fishing stance facing the water, holding their fishing rod in hand ready to cast */
  holdRodReady(params: { selfX: number; selfY: number; equippedRod?: RodConfig }) {
    this.cleanupVisuals();
    this.isLanding = false;
    this.active = true;
    this.isReadyOnly = true;
    this.readyRod = params.equippedRod ?? FISHING_RODS['rod_twig']!;
    this.readySelfX = params.selfX;
    this.readySelfY = params.selfY;

    const { selfX, selfY } = params;
    let facingDir = 1;
    if (this.scene.scene.key === 'ocean') {
      facingDir = selfX < 120 ? 2 : 1;
    } else if (selfY >= 910) {
      facingDir = 0;
    } else if (selfX > 1248) {
      facingDir = 2;
    }
    this.facingDir = facingDir;

    if (!this.isRemote) {
      (
        this.scene as unknown as { setSelfFishing?: (isFishing: boolean, dir?: number) => void }
      ).setSelfFishing?.(true, facingDir);
    }

    if (!this.rodGraphics) {
      this.rodGraphics = this.scene.add.graphics().setDepth(selfY + 4);
    }
  }

  /** Starts in-world casting animation, places bobber on town lake, and spawns real water fish shadow */
  startCast(params: FishingSessionParams) {
    this.cleanup();
    this.isReadyOnly = false;
    this.params = params;
    this.active = true;
    this.startTime = Date.now();
    this.biteAt = this.startTime + params.biteInMs;
    const shadowWait = params.shadowDelayMs ?? 7000 + Math.floor(Math.random() * 5001);
    this.shadowAppearAt = this.startTime + shadowWait;
    this.shadowSpawnedRipple = false;
    this.isBite = false;
    this.isReeling = false;
    this.isLanding = false;
    this.playedNibbles.clear();
    this.bobberJitter = 0;
    this.rodFlex = 0;

    const { selfX, selfY } = params;
    const isOcean = this.scene.scene.key === 'ocean';
    const rod = params.equippedRod ?? FISHING_RODS['rod_twig']!;
    const resolvedTarget = computePowerCastTarget({
      isOcean,
      selfX,
      selfY,
      powerRatio: params.castPowerRatio,
      maxRangePx: rod.castRangePx,
    });

    const waterX = params.waterX ?? resolvedTarget.waterX;
    const waterY = params.waterY ?? resolvedTarget.waterY;
    const facingDir = params.facingDir ?? resolvedTarget.facingDir;

    let approachDx = -100;
    let approachDy = 50;
    if (isOcean) {
      approachDx = facingDir === 2 ? 45 : -45;
      approachDy = selfY > 900 ? -50 : 50;
    } else if (facingDir === 0) {
      approachDx = 30;
      approachDy = 90;
    } else if (facingDir === 2) {
      approachDx = 100;
      approachDy = 50;
    }

    this.facingDir = facingDir;
    this.approachAngle = Math.atan2(approachDy, approachDx);
    this.nibbleApproachAngles = params.nibbleTimes.map((_, index) => {
      // Natural retreat position in open water facing the float, slight jitter per strike
      const jitter = ((index % 3) - 1) * 0.32;
      return this.approachAngle + jitter;
    });

    // Make character face the water and adopt the fishing stance with rod in hand
    if (!this.isRemote) {
      (
        this.scene as unknown as { setSelfFishing?: (isFishing: boolean, dir?: number) => void }
      ).setSelfFishing?.(true, facingDir);
    }

    this.bobberBaseX = waterX;
    this.bobberBaseY = waterY;
    this.bobberCurrentX = waterX;
    this.bobberCurrentY = waterY;

    // Initial rod tip position extending from hands towards water
    if (facingDir === 1) {
      this.rodTipX = selfX - 46;
      this.rodTipY = selfY - 36;
    } else if (facingDir === 2) {
      this.rodTipX = selfX + 46;
      this.rodTipY = selfY - 36;
    } else {
      this.rodTipX = selfX + 22;
      this.rodTipY = selfY - 2;
    }

    // Fish starting position in deep lake water
    this.fishStartX = waterX + approachDx;
    this.fishStartY = waterY + approachDy;
    this.fishCurrentX = this.fishStartX;
    this.fishCurrentY = this.fishStartY;
    this.fishAngle = Math.atan2(waterY - this.fishStartY, waterX - this.fishStartX);

    // 1. Line & Rod Graphics
    this.rodGraphics = this.scene.add.graphics().setDepth(selfY + 4);
    this.lineGraphics = this.scene.add.graphics().setDepth(selfY + 2);

    // 2. Bobber in water
    this.bobberContainer = this.scene.add.container(waterX, waterY).setDepth(-7);
    this.bobberSprite = this.scene.add.graphics();
    // Draw red/white bobber
    this.bobberSprite.fillStyle(0x0a1928, 0.35);
    this.bobberSprite.fillEllipse(0, 3, 10, 5); // water shadow
    this.bobberSprite.fillStyle(0xef4444, 1);
    this.bobberSprite.slice(0, 0, 5, Math.PI, 0, false); // red top half
    this.bobberSprite.fillPath();
    this.bobberSprite.fillStyle(0xffffff, 1);
    this.bobberSprite.slice(0, 0, 5, 0, Math.PI, false); // white bottom half
    this.bobberSprite.fillPath();
    this.bobberSprite.lineStyle(1, 0x0f172a, 0.8);
    this.bobberSprite.strokeCircle(0, 0, 5);
    this.bobberSprite.fillStyle(0xfbbf24, 1);
    this.bobberSprite.fillRect(-1, -9, 2, 5); // antenna
    this.bobberSprite.fillStyle(0xef4444, 1);
    this.bobberSprite.fillRect(-1.5, -10, 3, 2);
    this.bobberContainer.add(this.bobberSprite);

    // Initial cast splash
    if (!this.isRemote) play('splash');
    this.spawnRipple(waterX, waterY, 1.2);
    playWaterSplashVfx(this.scene, waterX, waterY + 4, { scale: 0.55, depth: waterY + 3 });

    // 3. Fish shadow under water (masked strictly to water surface so giant shadows never spill onto pier/grass)
    this.shadowGraphics = this.scene.add.graphics().setDepth(-8);
    const { mask, maskGraphics } = createWaterSurfaceMask(this.scene);
    this.shadowMask = mask;
    this.shadowMaskGraphics = maskGraphics;
    if (mask) {
      this.shadowGraphics.setMask(mask);
    }

    // 4. BITE Exclamation Mark container
    this.exclamation = this.scene.add
      .container(waterX, waterY - 26)
      .setDepth(waterY + 10)
      .setVisible(false);
    const exG = this.scene.add.graphics();
    // Red glow
    exG.fillStyle(0xef4444, 0.4);
    exG.fillCircle(0, -4, 14);
    // Red mark
    exG.fillStyle(0xdc2626, 1);
    exG.lineStyle(2, 0xffffff, 1);
    exG.fillRoundedRect(-3, -16, 6, 13, 2);
    exG.strokeRoundedRect(-3, -16, 6, 13, 2);
    exG.fillCircle(0, 2, 3);
    exG.strokeCircle(0, 2, 3);
    this.exclamation.add(exG);
  }

  /** Renders expanding Power Cast aiming reticle on the water while player holds Space */
  updatePowerCastAim(powerRatio: number, equippedRod?: RodConfig) {
    if (!this.active || !this.isReadyOnly) return;
    const rod = equippedRod ?? this.readyRod ?? FISHING_RODS['rod_twig']!;
    const isOcean = this.scene.scene.key === 'ocean';
    const target = computePowerCastTarget({
      isOcean,
      selfX: this.readySelfX,
      selfY: this.readySelfY,
      powerRatio,
      maxRangePx: rod.castRangePx,
    });
    if (!this.aimGraphics) {
      this.aimGraphics = this.scene.add.graphics().setDepth(this.readySelfY + 8);
    }
    const g = this.aimGraphics;
    g.clear();
    const color = powerRatio > 0.8 ? 0xfde047 : 0x38bdf8;
    const pulse = 1 + Math.sin(Date.now() * 0.015) * 0.12;
    g.fillStyle(color, 0.2);
    g.fillEllipse(target.waterX, target.waterY, 26 * pulse, 14 * pulse);
    g.lineStyle(2, color, 0.92);
    g.strokeEllipse(target.waterX, target.waterY, 22 * pulse, 11 * pulse);
    g.fillStyle(0xffffff, 0.95);
    g.fillCircle(target.waterX, target.waterY, 2.5);

    // Trajectory arc from rod tip to landing ring
    g.lineStyle(1.2, color, 0.55);
    g.beginPath();
    g.moveTo(this.rodTipX, this.rodTipY);
    const midX = (this.rodTipX + target.waterX) / 2;
    const midY = Math.min(this.rodTipY, target.waterY) - 18 - powerRatio * 20;
    for (let s = 1; s <= 10; s++) {
      const t = s / 10;
      const inv = 1 - t;
      const px = inv * inv * this.rodTipX + 2 * inv * t * midX + t * t * target.waterX;
      const py = inv * inv * this.rodTipY + 2 * inv * t * midY + t * t * target.waterY;
      g.lineTo(px, py);
    }
    g.strokePath();
  }

  clearPowerCastAim() {
    this.aimGraphics?.destroy();
    this.aimGraphics = null;
  }

  /** Triggers when BITE happens */
  triggerBite() {
    if (!this.active || this.isBite) return;
    this.isBite = true;
    this.isReeling = true;
    if (!this.isRemote) {
      play('bite');
      play('splash');
    }
    this.exclamation?.setVisible(true);
    this.spawnRipple(this.bobberCurrentX, this.bobberCurrentY, 1.6);
    this.spawnSplashes(this.bobberCurrentX, this.bobberCurrentY, 8);
    playWaterSplashVfx(this.scene, this.bobberCurrentX, this.bobberCurrentY + 4, {
      scale: 0.72,
      depth: this.bobberCurrentY + 4,
    });
    this.params?.onBite?.();
  }

  /** Player mashing space bar / tapping to reel */
  onMashReel(progressPercent: number) {
    if (!this.active) return;
    this.isReeling = true;
    this.rodFlex = Math.min(22, 10 + progressPercent * 0.12);
    this.bobberJitter = (Math.random() - 0.5) * 8;
    this.spawnRipple(this.bobberCurrentX, this.bobberCurrentY, 0.9);
    if (Math.random() > 0.4) {
      this.spawnSplashes(this.bobberCurrentX, this.bobberCurrentY, 3);
    }
  }

  /** Catch success animation: fish vaults from water into player hands */
  catchSuccess(fishSpeciesId: string, onComplete?: () => void) {
    this.isLanding = true;
    this.isBite = false;
    this.isReeling = false;
    this.exclamation?.setVisible(false);
    play('pop');
    play('coin');

    if (!this.params) {
      this.cleanup();
      onComplete?.();
      return;
    }

    const startX = this.bobberCurrentX;
    const startY = this.bobberCurrentY;
    const endX = this.params.selfX;
    const endY = this.params.selfY - 20;

    // Big splash at catch location
    this.spawnSplashes(startX, startY, 14);
    this.spawnRipple(startX, startY, 2.2);
    playWaterGeyserVfx(this.scene, startX, startY + 6, { scale: 0.68, depth: startY + 5 });
    playCatchBurstVfx(this.scene, endX, endY + 12, { scale: 0.85, depth: endY + 24 });

    // Remove in-water visuals
    this.shadowGraphics?.clear();
    this.lineGraphics?.clear();
    this.bobberContainer?.setVisible(false);

    // Parabolic vault arc for flying fish
    const fishGraphic = this.scene.add.graphics().setDepth(endY + 20);
    const { baseWidth, baseHeight } = fishRenderDimensions(fishSpeciesId);
    this.flyingFish = this.scene.add
      .image(startX, startY, ensureFishTexture(this.scene, fishSpeciesId))
      .setDisplaySize(36, (36 * baseHeight) / baseWidth)
      .setDepth(endY + 21);
    this.landingFish = fishGraphic;
    let t = 0;
    const arcTween = this.scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 650,
      ease: 'Quad.easeInOut',
      onUpdate: () => {
        t = arcTween.getValue() ?? 0;
        fishGraphic.clear();
        const curX = startX + (endX - startX) * t;
        const curY = startY + (endY - startY) * t - Math.sin(t * Math.PI) * 55;

        this.flyingFish?.setPosition(curX, curY).setAngle(Math.sin(t * Math.PI * 2) * 18);

        // Water droplets trailing behind
        if (Math.random() > 0.3) {
          fishGraphic.fillStyle(0xffffff, 0.8);
          fishGraphic.fillCircle(curX - 4 + (Math.random() - 0.5) * 6, curY + 6, 1.5);
        }
      },
      onComplete: () => {
        this.landingTween = null;
        this.landingFish = null;
        fishGraphic.destroy();
        this.cleanup();
        onComplete?.();
      },
    });
    this.landingTween = arcTween;
  }

  /** Called every frame in TownScene update */
  update(time: number, _delta: number) {
    if (!this.active) return;
    if (this.isLanding) return;
    if (this.isReadyOnly) {
      this.drawRodOnly(time);
      return;
    }
    if (!this.params) return;

    const now = Date.now();
    const { nibbleTimes, shadowTier } = this.params;
    const offset = this.seatOffset(this.params.selfX, this.params.selfY);
    const selfX = this.params.selfX + offset.x;
    const selfY = this.params.selfY + offset.y;
    const rod = this.params.equippedRod ?? FISHING_RODS['rod_twig']!;
    const baseTierCfg =
      useUi.getState().shadowTierConfig?.[shadowTier] ??
      SHADOW_TIER_CONFIG[shadowTier] ??
      SHADOW_TIER_CONFIG[1];
    const tierCfg = this.params.customShadow ? { ...baseTierCfg, ...this.params.customShadow } : baseTierCfg;

    // Compute Hand, Butt and Rod Coordinates based on character's facing direction
    let handX = selfX;
    let handY = selfY - 22;
    let buttX = selfX;
    let buttY = selfY - 16;
    let tipTargetX = selfX;
    let tipTargetY = selfY - 36;

    if (this.facingDir === 1) {
      // Facing LEFT towards water
      handX = selfX - 8;
      handY = selfY - 22;
      buttX = handX + 11;
      buttY = handY + 6;
      tipTargetX = selfX - 46;
      tipTargetY = selfY - 36;
    } else if (this.facingDir === 2) {
      // Facing RIGHT towards water
      handX = selfX + 8;
      handY = selfY - 22;
      buttX = handX - 11;
      buttY = handY + 6;
      tipTargetX = selfX + 46;
      tipTargetY = selfY - 36;
    } else {
      // Facing DOWN (south) into open lake
      handX = selfX + 3;
      handY = selfY - 20;
      buttX = handX - 4;
      buttY = handY - 10;
      tipTargetX = selfX + 22;
      tipTargetY = selfY - 2;
    }

    // Dynamic tip movement based on fishing phase
    let tipDipY = 0;
    let tipJitterX = 0;

    if (this.isReeling) {
      // Tug-of-war space mashing flex
      tipDipY = 14 + this.rodFlex * 0.75;
      tipJitterX = (Math.random() - 0.5) * 3;
    } else if (this.isBite) {
      // BITE bend
      tipDipY = 15 + Math.sin(time * 0.04) * 4;
      tipJitterX = Math.cos(time * 0.05) * 2;
    } else {
      // Idle breathing and nibble jolt
      const breathe = Math.sin(time * 0.003) * 1.5;
      tipDipY = breathe + Math.abs(this.bobberJitter) * 1.4;
    }

    this.rodTipX = tipTargetX + tipJitterX;
    this.rodTipY = tipTargetY + tipDipY;

    // Check Bite trigger
    if (now >= this.biteAt && !this.isBite) {
      this.triggerBite();
    }

    // 1. Update Bobber Physics
    const wave = Math.sin(time * 0.004) * 2;
    this.bobberCurrentX = this.bobberBaseX + this.bobberJitter;
    this.bobberCurrentY = this.bobberBaseY + wave + (this.isBite ? 4 : 0);
    this.bobberJitter *= 0.85;
    this.bobberContainer?.setPosition(this.bobberCurrentX, this.bobberCurrentY);

    if (this.isBite && this.exclamation) {
      const exBounce = Math.sin(time * 0.02) * 4;
      this.exclamation.setPosition(this.bobberCurrentX, this.bobberCurrentY - 26 + exBounce);
    }

    // 2. Draw Fishing Rod Held in Hands
    this.renderRodVisuals(selfY, handX, handY, buttX, buttY, rod);

    // 3. Draw Fishing Line from tip to bobber
    if (this.lineGraphics) {
      this.lineGraphics.clear();
      const sag = this.isBite || this.isReeling ? (Math.random() - 0.5) * 4 : 8;
      const midX = (this.rodTipX + this.bobberCurrentX) / 2;
      const midY = (this.rodTipY + this.bobberCurrentY) / 2 + sag;

      this.lineGraphics.lineStyle(1, 0xffffff, this.isReeling ? 0.95 : 0.7);
      this.lineGraphics.beginPath();
      this.lineGraphics.moveTo(this.rodTipX, this.rodTipY);
      for (let s = 1; s <= 8; s++) {
        const p = s / 8;
        const inv = 1 - p;
        const px = inv * inv * this.rodTipX + 2 * inv * p * midX + p * p * this.bobberCurrentX;
        const py = inv * inv * this.rodTipY + 2 * inv * p * midY + p * p * (this.bobberCurrentY - 6);
        this.lineGraphics.lineTo(px, py);
      }
      this.lineGraphics.strokePath();
    }

    // 4. In-World Fish Shadow Movement & Nibble Logic
    const firstNibble = nibbleTimes[0] ?? this.shadowAppearAt + 2000;
    let isRecoil = false;

    if (!this.isBite && !this.isReeling) {
      if (now < this.shadowAppearAt) {
        // Shadow has not appeared yet: calm water, waiting period (7-12s)
        this.shadowGraphics?.clear();
        if (Math.random() < 0.008) {
          this.spawnRipple(this.bobberCurrentX, this.bobberCurrentY, 0.7);
        }
      } else {
        if (!this.shadowSpawnedRipple) {
          this.shadowSpawnedRipple = true;
          // Water ripple where fish shadow emerges from depths
          this.spawnRipple(this.fishStartX, this.fishStartY, 1.4);
        }

        const baseRetreat = this.params.behavior?.retreatDistancePx ?? 80;
        const retreatDist = effectiveShadowRetreatDistance(baseRetreat, tierCfg.lengthPx);
        const dashSpeed = this.params.behavior?.dashSpeedFactor ?? 1.4;
        const strikeLeadMs = Math.max(120, Math.round(200 / dashSpeed));

        // When nibbleCount is 0 (instant strike)
        if (nibbleTimes.length === 0) {
          const timeUntilBite = this.biteAt - now;
          if (timeUntilBite <= strikeLeadMs && timeUntilBite > 0) {
            // Instant bite strike darting straight into bobber!
            const elapsedStrike = strikeLeadMs - timeUntilBite;
            const pose = fishStrikePose(elapsedStrike, strikeLeadMs, this.approachAngle, retreatDist);
            this.fishCurrentX = this.bobberBaseX + pose.x;
            this.fishCurrentY = this.bobberBaseY + pose.y;
            this.fishAngle = pose.angle;
          } else {
            // Hovering at retreat distance before instant bite
            const sway = Math.sin(time * 0.004 * tierCfg.swimSpeed) * 3;
            const dist = retreatDist + sway;
            this.fishCurrentX = this.bobberBaseX + Math.cos(this.approachAngle) * dist;
            this.fishCurrentY = this.bobberBaseY + Math.sin(this.approachAngle) * dist;
            this.fishAngle = this.approachAngle + Math.PI;
          }
        } else if (now < firstNibble) {
          // Approaching phase: fish swims smoothly from lake depths to retreat stalking point
          const hoverTargetX = this.bobberBaseX + Math.cos(this.approachAngle) * retreatDist;
          const hoverTargetY = this.bobberBaseY + Math.sin(this.approachAngle) * retreatDist;
          const approachDuration = Math.max(1, firstNibble - this.shadowAppearAt);
          const t = Math.min(1, Math.max(0, (now - this.shadowAppearAt) / approachDuration));
          const ease = 1 - Math.pow(1 - t, 3);
          this.fishCurrentX = this.fishStartX + (hoverTargetX - this.fishStartX) * ease;
          this.fishCurrentY = this.fishStartY + (hoverTargetY - this.fishStartY) * ease;
          this.fishAngle = Math.atan2(
            this.bobberBaseY - this.fishCurrentY,
            this.bobberBaseX - this.fishCurrentX,
          );
        } else {
          // Nibbling phase
          let activeNibbleIdx = -1;
          for (let i = 0; i < nibbleTimes.length; i++) {
            const nt = nibbleTimes[i]!;
            if (now >= nt) {
              activeNibbleIdx = i;
              if (now < nt + FISHING_NIBBLE_DURATION_MS && !this.playedNibbles.has(i)) {
                this.playedNibbles.add(i);
                const isFakeout = Boolean(this.params.fakeoutIndices?.includes(i));
                if (!this.isRemote) {
                  play('nibble');
                  if (isFakeout) play('splash');
                }
                this.bobberJitter = (Math.random() - 0.5) * (isFakeout ? 15 : 8);
                this.spawnRipple(this.bobberCurrentX, this.bobberCurrentY, isFakeout ? 1.55 : 1.15);
                if (isFakeout) {
                  this.spawnSplashes(this.bobberCurrentX, this.bobberCurrentY, 7);
                  playWaterSplashVfx(this.scene, this.bobberCurrentX, this.bobberCurrentY + 4, {
                    scale: 0.48,
                    depth: this.bobberCurrentY + 3,
                  });
                }
                this.params.onNibble?.(i, isFakeout);
              }
            } else {
              break;
            }
          }

          if (activeNibbleIdx >= 0) {
            const nibbleAt = nibbleTimes[activeNibbleIdx]!;
            const nextStrikeAt = nibbleTimes[activeNibbleIdx + 1] ?? this.biteAt;
            const currentAngle = this.nibbleApproachAngles[activeNibbleIdx] ?? this.approachAngle;

            // Final strike into bite right before biteAt
            if (activeNibbleIdx === nibbleTimes.length - 1 && this.biteAt - now <= strikeLeadMs) {
              const elapsedStrike = strikeLeadMs - (this.biteAt - now);
              const pose = fishStrikePose(elapsedStrike, strikeLeadMs, currentAngle, retreatDist);
              this.fishCurrentX = this.bobberBaseX + pose.x;
              this.fishCurrentY = this.bobberBaseY + pose.y;
              this.fishAngle = pose.angle;
            } else {
              const pose = fishNibblePose(
                now - nibbleAt,
                nextStrikeAt - nibbleAt - FISHING_NIBBLE_DURATION_MS,
                currentAngle,
                { retreatDistancePx: retreatDist, dashSpeedFactor: dashSpeed },
              );
              this.fishCurrentX = this.bobberBaseX + pose.x;
              this.fishCurrentY = this.bobberBaseY + pose.y;
              this.fishAngle = pose.angle;
              isRecoil = pose.isRecoil;
            }
          } else {
            // Hovering at retreat distance facing the float
            const sway = Math.sin(time * 0.003 * tierCfg.swimSpeed) * 2.5;
            const dist = retreatDist + sway;
            this.fishCurrentX = this.bobberBaseX + Math.cos(this.approachAngle) * dist;
            this.fishCurrentY = this.bobberBaseY + Math.sin(this.approachAngle) * dist;
            this.fishAngle = this.approachAngle + Math.PI;
          }
        }
      }
    } else {
      // BITE / Reeling: fish attached to bobber thrashing violently in water
      const thrash = Math.sin(time * 0.035 * tierCfg.wiggleSpeed) * 10;
      this.fishCurrentX = this.bobberCurrentX + Math.cos(time * 0.015) * 8;
      this.fishCurrentY = this.bobberCurrentY + 6 + thrash;
      this.fishAngle = Math.atan2(
        this.bobberCurrentY - this.fishCurrentY,
        this.bobberCurrentX - this.fishCurrentX,
      );
    }

    // 5. Render Real Water Fish Shadow
    if (this.shadowGraphics && (now >= this.shadowAppearAt || this.isBite || this.isReeling)) {
      this.shadowGraphics.clear();
      const fadeProgress = Math.min(1, Math.max(0.1, (now - this.shadowAppearAt) / 600));
      drawOrganicFishShadow(
        this.shadowGraphics,
        this.fishCurrentX,
        this.fishCurrentY,
        this.fishAngle,
        time,
        tierCfg,
        fadeProgress,
        this.isBite,
        isRecoil,
      );
    }

    // 6. Update Ripples
    this.ripples = this.ripples.filter((r) => {
      r.scale += 0.025;
      r.alpha -= 0.02;
      r.circle.setScale(r.scale);
      r.circle.setAlpha(r.alpha);
      if (r.alpha <= 0) {
        r.circle.destroy();
        return false;
      }
      return true;
    });

    // 7. Update Splashes
    this.splashes = this.splashes.filter((s) => {
      s.x += s.vx;
      s.y += s.vy;
      s.vy += 0.2;
      s.alpha -= 0.04;
      s.p.setPosition(s.x, s.y);
      s.p.setAlpha(s.alpha);
      if (s.alpha <= 0) {
        s.p.destroy();
        return false;
      }
      return true;
    });
  }

  private spawnRipple(x: number, y: number, initialScale = 1) {
    const c = this.scene.add.circle(x, y, 12, 0xffffff, 0).setDepth(-9);
    c.setStrokeStyle(1.2, 0xd6f1fa, 0.7);
    c.setScale(initialScale);
    this.ripples.push({ circle: c, alpha: 0.75, scale: initialScale });
  }

  private spawnSplashes(x: number, y: number, count = 6) {
    for (let i = 0; i < count; i++) {
      const p = this.scene.add.circle(x, y, 2, 0xffffff, 0.9).setDepth(y + 2);
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = 1.2 + Math.random() * 2;
      this.splashes.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.5,
        p,
        alpha: 0.9,
      });
    }
  }

  private drawRodOnly(time: number) {
    const offset = this.seatOffset(this.readySelfX, this.readySelfY);
    const selfX = this.readySelfX + offset.x;
    const selfY = this.readySelfY + offset.y;
    const rod = this.readyRod ?? FISHING_RODS['rod_twig']!;

    let handX = selfX;
    let handY = selfY - 22;
    let buttX = selfX;
    let buttY = selfY - 16;
    let tipTargetX = selfX;
    let tipTargetY = selfY - 36;

    if (this.facingDir === 1) {
      handX = selfX - 8;
      handY = selfY - 22;
      buttX = handX + 11;
      buttY = handY + 6;
      tipTargetX = selfX - 46;
      tipTargetY = selfY - 36;
    } else if (this.facingDir === 2) {
      handX = selfX + 8;
      handY = selfY - 22;
      buttX = handX - 11;
      buttY = handY + 6;
      tipTargetX = selfX + 46;
      tipTargetY = selfY - 36;
    } else {
      handX = selfX + 3;
      handY = selfY - 20;
      buttX = handX - 4;
      buttY = handY - 10;
      tipTargetX = selfX + 22;
      tipTargetY = selfY - 2;
    }

    const breathe = Math.sin(time * 0.003) * 1.5;
    this.rodTipX = tipTargetX;
    this.rodTipY = tipTargetY + breathe;

    this.renderRodVisuals(selfY, handX, handY, buttX, buttY, rod);
  }

  private renderRodVisuals(
    selfY: number,
    handX: number,
    handY: number,
    buttX: number,
    buttY: number,
    rod: RodConfig,
  ) {
    if (!this.rodGraphics) return;
    const rg = this.rodGraphics;
    rg.clear();
    rg.setDepth(selfY + 6);

    const rodCol = rod.visual?.rodHex ?? 0x854d0e;
    const rodLight = rod.visual?.lightHex ?? 0xa16207;
    const reelCol = rod.visual?.reelHex ?? 0x713f12;

    if (rod.visual?.auraHex !== undefined) {
      rg.fillStyle(rod.visual.auraHex, 0.24);
      rg.fillCircle((handX + this.rodTipX) / 2, (handY + this.rodTipY) / 2, 25);
    }
    if (rod.visual?.hasAstralRing) {
      const ringAngle = Date.now() * 0.004;
      rg.lineStyle(1.5, 0xfde047, 0.82);
      rg.strokeEllipse(this.rodTipX, this.rodTipY, 18, 10);
      rg.fillStyle(0xe879f9, 0.95);
      rg.fillCircle(this.rodTipX + Math.cos(ringAngle) * 9, this.rodTipY + Math.sin(ringAngle) * 5, 2);
    }

    // A. Rod Grip / Handle (from butt to hand)
    rg.lineStyle(4.5, 0x1e293b, 1);
    rg.beginPath();
    rg.moveTo(buttX, buttY);
    rg.lineTo(handX, handY);
    rg.strokePath();

    // Butt cap (metallic trim)
    rg.fillStyle(rodLight, 1);
    rg.fillCircle(buttX, buttY, 2.5);

    // B. Spinning Reel
    const reelX = handX;
    const reelY = handY + 4;
    rg.fillStyle(0x0f172a, 1);
    rg.fillCircle(reelX, reelY, 4);
    rg.fillStyle(reelCol, 1);
    rg.fillCircle(reelX, reelY, 3);
    // Spool line band
    rg.fillStyle(0xffffff, 0.85);
    rg.fillRect(reelX - 2, reelY - 1.5, 4, 3);
    // Reel crank
    rg.lineStyle(1.5, 0x0f172a, 1);
    rg.lineBetween(reelX - 2, reelY + 2, reelX - 4, reelY + 5);

    // C. Curved Tapered Blank (Thân Cần Câu uốn cong)
    const midCtrlX = (handX + this.rodTipX) / 2;
    const midCtrlY = (handY + this.rodTipY) / 2 + (this.isReeling || this.isBite ? 8 : 2);

    const segments = 10;
    let prevX = handX;
    let prevY = handY;

    for (let s = 1; s <= segments; s++) {
      const p = s / segments;
      const inv = 1 - p;
      const curX = inv * inv * handX + 2 * inv * p * midCtrlX + p * p * this.rodTipX;
      const curY = inv * inv * handY + 2 * inv * p * midCtrlY + p * p * this.rodTipY;

      // Taper width from 3.5px down to 1.2px
      const w = 3.5 * (1 - p * 0.65);
      rg.lineStyle(w, rodCol, 1);
      rg.lineBetween(prevX, prevY, curX, curY);

      // Highlight stripe along top of blank
      rg.lineStyle(Math.max(1, w * 0.4), rodLight, 0.7);
      rg.lineBetween(prevX, prevY - 0.5, curX, curY - 0.5);

      prevX = curX;
      prevY = curY;
    }

    // D. Guides (Khoen cần) along the blank
    [0.32, 0.62, 0.88].forEach((gp) => {
      const inv = 1 - gp;
      const gx = inv * inv * handX + 2 * inv * gp * midCtrlX + gp * gp * this.rodTipX;
      const gy = inv * inv * handY + 2 * inv * gp * midCtrlY + gp * gp * this.rodTipY;
      rg.fillStyle(0xffffff, 0.9);
      rg.fillCircle(gx, gy - 1.5, 1.5);
    });

    // E. Special rod flourishes
    if (rod.id === 'rod_twig') {
      const leafP = 0.38;
      const lx =
        (1 - leafP) * (1 - leafP) * handX + 2 * (1 - leafP) * leafP * midCtrlX + leafP * leafP * this.rodTipX;
      const ly =
        (1 - leafP) * (1 - leafP) * handY + 2 * (1 - leafP) * leafP * midCtrlY + leafP * leafP * this.rodTipY;
      rg.fillStyle(0x22c55e, 1);
      rg.fillEllipse(lx - 2, ly - 3, 5, 2.5);
    } else if (rod.id === 'rod_pro_carbon') {
      [0.32, 0.62].forEach((gp) => {
        const inv = 1 - gp;
        const gx = inv * inv * handX + 2 * inv * gp * midCtrlX + gp * gp * this.rodTipX;
        const gy = inv * inv * handY + 2 * inv * gp * midCtrlY + gp * gp * this.rodTipY;
        rg.fillStyle(0xef4444, 1);
        rg.fillRect(gx - 1.5, gy - 2, 3, 4);
      });
    } else if (rod.id === 'rod_golden_legend') {
      rg.fillStyle(0xef4444, 1);
      rg.fillCircle(this.rodTipX, this.rodTipY, 2.5);
    }

    // F. Character's Hands Gripping Handle (Đôi bàn tay ôm chặt cán cần)
    const skinColor = 0xf6d3b3;
    rg.fillStyle(skinColor, 1);
    rg.lineStyle(1, 0x1e293b, 0.8);
    rg.fillCircle(handX, handY, 3.5);
    rg.strokeCircle(handX, handY, 3.5);

    const backHandX = buttX + (handX - buttX) * 0.45;
    const backHandY = buttY + (handY - buttY) * 0.45;
    rg.fillCircle(backHandX, backHandY, 3.2);
    rg.strokeCircle(backHandX, backHandY, 3.2);
  }

  cleanupVisuals() {
    this.landingTween?.remove();
    this.landingTween = null;
    this.landingFish?.destroy();
    this.landingFish = null;
    this.lineGraphics?.destroy();
    this.lineGraphics = null;
    this.aimGraphics?.destroy();
    this.aimGraphics = null;
    if (this.shadowGraphics) {
      this.shadowGraphics.clearMask(false);
      this.shadowGraphics.destroy();
      this.shadowGraphics = null;
    }
    this.shadowMask?.destroy();
    this.shadowMask = null;
    this.shadowMaskGraphics?.destroy();
    this.shadowMaskGraphics = null;
    this.bobberContainer?.destroy();
    this.bobberContainer = null;
    this.bobberSprite = null;
    this.exclamation?.destroy();
    this.exclamation = null;
    this.flyingFish?.destroy();
    this.flyingFish = null;
    this.ripples.forEach((r) => r.circle.destroy());
    this.ripples = [];
    this.splashes.forEach((s) => s.p.destroy());
    this.splashes = [];
  }

  cleanup() {
    this.active = false;
    this.isLanding = false;
    this.isReadyOnly = false;
    this.readyRod = null;
    this.params = null;
    if (!this.isRemote) {
      (this.scene as unknown as { setSelfFishing?: (isFishing: boolean) => void }).setSelfFishing?.(false);
    }
    this.rodGraphics?.destroy();
    this.rodGraphics = null;
    this.cleanupVisuals();
  }
}

export interface RoomMythicBossSnapshot {
  eventId: string;
  speciesId: string;
  speciesName: string;
  rarity: string;
  title: string;
  shadowTier: number;
  lengthPx: number;
  widthPx: number;
  swimSpeed: number;
  wiggleSpeed: number;
  hasCrown: boolean;
  hasGlow: boolean;
  hasDivineHalo: boolean;
  hasEternalRings: boolean;
  x: number;
  y: number;
  angle: number;
  mode: string;
  hookedByName: string;
  snapCount: number;
  exhaustionStacks: number;
}

/**
 * Renders the single roaming Mythic Fish Boss synchronized across all players in TownScene / OceanScene.
 */
export class InWorldMythicBossRenderer {
  private scene: Phaser.Scene;
  private shadowGraphics: Phaser.GameObjects.Graphics | null = null;
  private mask: Phaser.Display.Masks.GeometryMask | null = null;
  private maskGraphics: Phaser.GameObjects.Graphics | null = null;
  private badge: Phaser.GameObjects.Text | null = null;
  private curX = 0;
  private curY = 0;
  private curAngle = 0;
  private initialized = false;
  private lastEventId = '';
  private lastRippleAt = 0;
  private wakeRipples: { circle: Phaser.GameObjects.Arc; alpha: number; scale: number }[] = [];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  update(boss: RoomMythicBossSnapshot | undefined, time: number, delta: number) {
    // Update existing wake ripples
    this.wakeRipples = this.wakeRipples.filter((r) => {
      r.scale += 0.022;
      r.alpha -= 0.016;
      r.circle.setScale(r.scale);
      r.circle.setAlpha(r.alpha);
      if (r.alpha <= 0) {
        r.circle.destroy();
        return false;
      }
      return true;
    });

    if (!boss || !boss.eventId) {
      if (this.initialized) {
        this.clearBossOnly();
      }
      return;
    }

    if (!this.shadowGraphics) {
      this.shadowGraphics = this.scene.add.graphics().setDepth(-8);
      const m = createWaterSurfaceMask(this.scene);
      this.mask = m.mask;
      this.maskGraphics = m.maskGraphics;
      if (this.mask) this.shadowGraphics.setMask(this.mask);
    }

    if (!this.badge) {
      this.badge = this.scene.add
        .text(boss.x, boss.y - 36, '', {
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#fde047',
          backgroundColor: 'rgba(15, 23, 42, 0.88)',
          padding: { x: 8, y: 3 },
          resolution: 2,
        })
        .setOrigin(0.5, 1)
        .setDepth(2400);
    }

    if (!this.initialized || this.lastEventId !== boss.eventId) {
      this.curX = boss.x;
      this.curY = boss.y;
      this.curAngle = boss.angle;
      this.lastEventId = boss.eventId;
      this.initialized = true;
    } else {
      const lerp = Math.min(1, (delta / 1000) * 8);
      this.curX += (boss.x - this.curX) * lerp;
      this.curY += (boss.y - this.curY) * lerp;
      let da = ((boss.angle - this.curAngle + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (da < -Math.PI) da += Math.PI * 2;
      this.curAngle += da * lerp;
    }

    const tierInfo: ShadowTierInfo = {
      tier: (boss.shadowTier >= 1 && boss.shadowTier <= 8 ? boss.shadowTier : 6) as FishShadowTier,
      name: boss.speciesName,
      label: boss.title,
      color: '#e879f9',
      lengthPx: boss.lengthPx,
      widthPx: boss.widthPx,
      swimSpeed: boss.swimSpeed,
      wiggleSpeed: boss.wiggleSpeed,
      hasCrown: boss.hasCrown,
      hasGlow: boss.hasGlow,
      hasDivineHalo: boss.hasDivineHalo,
      hasEternalRings: boss.hasEternalRings,
    };

    const isHooked = boss.mode === 'hooked' || boss.mode === 'biting';
    const isStalking = boss.mode === 'stalking';

    this.shadowGraphics.clear();
    drawOrganicFishShadow(
      this.shadowGraphics,
      this.curX,
      this.curY,
      this.curAngle,
      time,
      tierInfo,
      1,
      isHooked,
      isStalking,
    );

    const statusTag =
      boss.mode === 'hooked' && boss.hookedByName
        ? `⚡ Đang đấu cần với ${boss.hookedByName}!`
        : boss.exhaustionStacks > 0
          ? `👑 ${boss.speciesName} (Mệt -${boss.exhaustionStacks * 8}%)`
          : `👑 CÁ THẦN: ${boss.speciesName}`;
    this.badge.setText(statusTag);
    this.badge.setPosition(this.curX, this.curY - Math.max(28, boss.widthPx * 0.45));

    if (time - this.lastRippleAt > (isHooked ? 260 : 900)) {
      this.lastRippleAt = time;
      const c = this.scene.add
        .circle(this.curX, this.curY, Math.max(16, boss.widthPx * 0.25), 0xffffff, 0)
        .setDepth(-9);
      c.setStrokeStyle(1.4, boss.hasEternalRings ? 0xe879f9 : 0xfde047, 0.65);
      this.wakeRipples.push({ circle: c, alpha: 0.75, scale: 1 });
    }
  }

  private clearBossOnly() {
    this.initialized = false;
    this.lastEventId = '';
    this.shadowGraphics?.clear();
    this.badge?.setVisible(false);
    this.badge?.destroy();
    this.badge = null;
  }

  destroy() {
    this.clearBossOnly();
    if (this.shadowGraphics) {
      this.shadowGraphics.clearMask(false);
      this.shadowGraphics.destroy();
      this.shadowGraphics = null;
    }
    this.mask?.destroy();
    this.mask = null;
    this.maskGraphics?.destroy();
    this.maskGraphics = null;
    this.wakeRipples.forEach((r) => r.circle.destroy());
    this.wakeRipples = [];
  }
}
