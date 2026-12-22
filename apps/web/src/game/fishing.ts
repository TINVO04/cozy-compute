import {
  FISHING_NIBBLE_DURATION_MS,
  FISHING_RODS,
  SHADOW_TIER_CONFIG,
  type FishShadowTier,
  type RodConfig,
  getRodVisualColors,
  hexToRgbNumber,
  normalizeRodId,
} from '@cozy/game-data';
import type Phaser from 'phaser';
import { play } from '../lib/sound';
import { fishNibblePose } from './fishing-motion';
import { drawOrganicFishShadow } from './fish-shadow';
import { ensureFishTexture } from './fish-texture';
import { fishRenderDimensions } from '../art/fish';

import type { FishingClip } from '../art/lpc-avatar';

type FishingScene = Phaser.Scene & {
  setSelfFishing(active: boolean, direction?: number): void;
  setSelfFishingPhase(phase: FishingClip): void;
  fishingTip(sessionId?: string): { x: number; y: number; casting: boolean } | null;
};

export interface FishingSessionParams {
  selfX: number;
  selfY: number;
  shadowTier: FishShadowTier;
  nibbleCount: number;
  nibbleTimes: number[];
  nibbleOrbitTurns?: number[];
  biteInMs: number;
  shadowDelayMs?: number;
  equippedRod?: RodConfig;
  onNibble?: (index: number) => void;
  onBite?: () => void;
}

export class InWorldFishingController {
  private scene: FishingScene;
  private sessionId?: string;
  private active = false;
  public isRemote = false;
  private params: FishingSessionParams | null = null;
  private startTime = 0;
  private floatLanded = false;
  private biteAt = 0;
  private shadowAppearAt = 0;
  private shadowSpawnedRipple = false;

  // Visual game objects in Phaser world
  private lineGraphics: Phaser.GameObjects.Graphics | null = null;
  private rodGraphics: Phaser.GameObjects.Graphics | null = null;
  private shadowGraphics: Phaser.GameObjects.Graphics | null = null;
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

  constructor(scene: FishingScene, options?: { sessionId: string }) {
    this.scene = scene;
    this.sessionId = options?.sessionId;
    this.isRemote = !!options;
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

  /**
   * Task 55 — pushes the current rod pose phase to the owning avatar (cast sweep, steady hold,
   * bite tug or reel pull-back). Remote fishers are driven by the scene through their snapshots.
   */
  private notifyFishingPhase(phase: FishingClip) {
    if (!this.isRemote) this.scene.setSelfFishingPhase(phase);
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
      this.scene.setSelfFishing(true, facingDir);
      this.notifyFishingPhase('ready');
    }

    if (!this.rodGraphics) {
      this.rodGraphics = this.scene.add.graphics().setDepth(selfY + 4);
    }
  }

  /** Starts in-world casting animation, places bobber on town lake, and spawns real water fish shadow */
  startCast(params: FishingSessionParams) {
    this.cleanup(true);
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
    // Task 55 v2 — no timer: the Avatar listens for the cast animation's real completion and
    // settles into the hold itself once the cast sweep (sheet cols 2..5, Task 69) has visibly
    // played (4 frames ≈ 500ms at 8fps).
    this.notifyFishingPhase('cast');

    const { selfX, selfY } = params;

    // Determine water target adjacent to pier walkway (x: 1216..1280, y: 640..960)
    let waterX = selfX - 48;
    let waterY = selfY + 12;
    let approachDx = -100;
    let approachDy = 50;
    let facingDir = 1; // 1 = facing left

    if (this.scene.scene.key === 'ocean') {
      // Cast across the current, keeping the float inside the river at either bank.
      facingDir = selfX < 120 ? 2 : 1;
      waterX = selfX + (facingDir === 2 ? 56 : -56);
      waterY = selfY > 950 ? selfY - 20 : selfY + 12;
      approachDx = facingDir === 2 ? 30 : -30;
      approachDy = selfY > 900 ? -40 : 40;
    } else if (selfY >= 910) {
      // End of pier: cast southward into open lake
      waterX = selfX;
      waterY = selfY + 56;
      approachDx = 30;
      approachDy = 90;
      facingDir = 0; // 0 = facing down
    } else if (selfX > 1248) {
      // Right side of pier
      waterX = selfX + 48;
      waterY = selfY + 12;
      approachDx = 100;
      approachDy = 50;
      facingDir = 2; // 2 = facing right
    }

    this.facingDir = facingDir;
    this.approachAngle = Math.atan2(approachDy, approachDx);
    let nibbleAngle = this.approachAngle;
    this.nibbleApproachAngles = params.nibbleTimes.map((_, index) => {
      const startAngle = nibbleAngle;
      nibbleAngle += (params.nibbleOrbitTurns?.[index] ?? 1.5) * Math.PI * 2;
      return startAngle;
    });

    // Make character face the water and adopt the fishing stance with rod in hand
    if (!this.isRemote) {
      this.scene.setSelfFishing(true, facingDir);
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

    this.floatLanded = false;
    this.bobberContainer.setVisible(false);

    // 3. Fish shadow under water
    this.shadowGraphics = this.scene.add.graphics().setDepth(-8);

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

  /** Triggers when BITE happens */
  triggerBite() {
    if (!this.active || this.isBite) return;
    this.isBite = true;
    if (!this.isRemote) {
      play('bite');
      play('splash');
    }
    this.notifyFishingPhase('bite');
    this.exclamation?.setVisible(true);
    this.spawnRipple(this.bobberCurrentX, this.bobberCurrentY, 1.6);
    this.spawnSplashes(this.bobberCurrentX, this.bobberCurrentY, 8);
    this.params?.onBite?.();
  }

  /**
   * Task 58 — the player has hooked the fish: the rod swings into the pull-back reel pose and the
   * Thrash & Reel minigame takes over (driven per tick by {@link onReelTick}).
   */
  beginReel() {
    if (!this.active) return;
    this.isBite = true;
    this.isReeling = true;
    this.exclamation?.setVisible(false);
    this.notifyFishingPhase('reel');
    this.rodFlex = 12;
    this.bobberJitter = (Math.random() - 0.5) * 10;
    this.spawnRipple(this.bobberCurrentX, this.bobberCurrentY, 1.4);
    this.spawnSplashes(this.bobberCurrentX, this.bobberCurrentY, 5);
  }

  /**
   * Task 58 — per-tick presentation of the Thrash & Reel minigame:
   * - thrashing fish: violent water ripples + splashes, the rod tip jitters hard;
   * - fatigued/calm fish: calm water, the rod reels in steadily.
   */
  onReelTick(progressPercent: number, thrashing: boolean) {
    if (!this.active) return;
    this.isReeling = true;
    if (thrashing) {
      this.rodFlex = Math.min(26, 14 + Math.random() * 9);
      this.bobberJitter = (Math.random() - 0.5) * 12;
      this.spawnRipple(this.bobberCurrentX, this.bobberCurrentY, 1.35);
      if (Math.random() > 0.35) {
        this.spawnSplashes(this.bobberCurrentX, this.bobberCurrentY, 4);
      }
    } else {
      this.rodFlex = Math.min(12, 4 + progressPercent * 0.07);
      this.bobberJitter *= 0.55;
      if (Math.random() > 0.78) {
        this.spawnRipple(this.bobberCurrentX, this.bobberCurrentY, 0.9);
      }
    }
  }

  /** Catch success animation: fish vaults from water into player hands */
  catchSuccess(fishSpeciesId: string, onComplete?: () => void) {
    this.isLanding = true;
    this.notifyFishingPhase('land');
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
    const tierCfg = SHADOW_TIER_CONFIG[shadowTier] ?? SHADOW_TIER_CONFIG[1];

    // Compute Hand, Butt and Rod Coordinates based on character's facing direction
    let handX = selfX;
    let handY = selfY - 29;
    let buttX = selfX;
    let buttY = selfY - 23;
    let tipTargetX = selfX;
    let tipTargetY = selfY - 36;

    if (this.facingDir === 1) {
      // Facing LEFT towards water
      handX = selfX - 10;
      handY = selfY - 29;
      buttX = handX + 11;
      buttY = handY + 6;
      tipTargetX = selfX - 46;
      tipTargetY = selfY - 36;
    } else if (this.facingDir === 2) {
      // Facing RIGHT towards water
      handX = selfX + 10;
      handY = selfY - 29;
      buttX = handX - 11;
      buttY = handY + 6;
      tipTargetX = selfX + 46;
      tipTargetY = selfY - 36;
    } else {
      // Facing DOWN (south) into open lake
      handX = selfX + 6;
      handY = selfY - 28;
      buttX = handX - 7;
      buttY = handY - 6;
      tipTargetX = selfX + 24;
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

    if (this.isBite && this.exclamation) {
      const exBounce = Math.sin(time * 0.02) * 4;
      this.exclamation.setPosition(this.bobberCurrentX, this.bobberCurrentY - 26 + exBounce);
    }

    // 2. Draw Fishing Rod Held in Hands
    const casting = this.renderRodVisuals(selfY, handX, handY, buttX, buttY, rod);
    if (!this.floatLanded) {
      if (casting && !this.isBite) return;
      this.floatLanded = true;
      this.bobberContainer?.setVisible(true);
      if (!this.isRemote) play('splash');
      this.spawnRipple(this.bobberCurrentX, this.bobberCurrentY, 1.2);
    }
    this.bobberContainer?.setPosition(this.bobberCurrentX, this.bobberCurrentY);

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

        // Base idle hover point ~22px from bobber along the approach line
        const hoverDist = 22;
        const hoverTargetX = this.bobberBaseX + Math.cos(this.approachAngle) * hoverDist;
        const hoverTargetY = this.bobberBaseY + Math.sin(this.approachAngle) * hoverDist;

        if (now < firstNibble) {
          // Approaching phase: fish swims smoothly from lake depths to bobber hover point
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
          // Nibbling phase (4 to 8 distinct, lifelike nibbles)
          let activeNibbleIdx = -1;
          for (let i = 0; i < nibbleTimes.length; i++) {
            const nt = nibbleTimes[i]!;
            if (now >= nt) {
              activeNibbleIdx = i;
              if (now < nt + FISHING_NIBBLE_DURATION_MS && !this.playedNibbles.has(i)) {
                this.playedNibbles.add(i);
                if (!this.isBite) this.notifyFishingPhase('nibble');
                if (!this.isRemote) {
                  play('nibble');
                }
                this.bobberJitter = (Math.random() - 0.5) * 8;
                this.spawnRipple(this.bobberCurrentX, this.bobberCurrentY, 1.15);
                this.params.onNibble?.(i);
              }
            } else {
              break;
            }
          }

          if (activeNibbleIdx >= 0) {
            const nibbleAt = nibbleTimes[activeNibbleIdx]!;
            const nextStrikeAt = nibbleTimes[activeNibbleIdx + 1] ?? this.biteAt;
            const pose = fishNibblePose(
              now - nibbleAt,
              nextStrikeAt - nibbleAt - FISHING_NIBBLE_DURATION_MS,
              this.nibbleApproachAngles[activeNibbleIdx] ?? this.approachAngle,
              this.params.nibbleOrbitTurns?.[activeNibbleIdx] ?? 1.5,
            );
            this.fishCurrentX = this.bobberBaseX + pose.x;
            this.fishCurrentY = this.bobberBaseY + pose.y;
            this.fishAngle = pose.angle;
            isRecoil = pose.isRecoil;
          } else {
            // Hovering between nibbles: attentive hovering facing bobber with gentle water drift
            const sway = Math.sin(time * 0.003 * tierCfg.swimSpeed) * 2.5;
            const breathe = Math.cos(time * 0.004) * 1.5;
            this.fishCurrentX = hoverTargetX + Math.cos(this.approachAngle + Math.PI / 2) * sway;
            this.fishCurrentY = hoverTargetY + Math.sin(this.approachAngle + Math.PI / 2) * sway + breathe;
            this.fishAngle = Math.atan2(
              this.bobberBaseY - this.fishCurrentY,
              this.bobberBaseX - this.fishCurrentX,
            );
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
    let handY = selfY - 29;
    let buttX = selfX;
    let buttY = selfY - 23;
    let tipTargetX = selfX;
    let tipTargetY = selfY - 36;

    if (this.facingDir === 1) {
      handX = selfX - 10;
      handY = selfY - 29;
      buttX = handX + 11;
      buttY = handY + 6;
      tipTargetX = selfX - 46;
      tipTargetY = selfY - 36;
    } else if (this.facingDir === 2) {
      handX = selfX + 10;
      handY = selfY - 29;
      buttX = handX - 11;
      buttY = handY + 6;
      tipTargetX = selfX + 46;
      tipTargetY = selfY - 36;
    } else {
      handX = selfX + 6;
      handY = selfY - 28;
      buttX = handX - 7;
      buttY = handY - 6;
      tipTargetX = selfX + 24;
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
    const tip = this.scene.fishingTip(this.sessionId);
    if (tip) {
      this.rodTipX = tip.x;
      this.rodTipY = tip.y;
      this.rodGraphics.clear();
      return tip.casting;
    }
    const rg = this.rodGraphics;
    rg.clear();
    rg.setDepth(selfY + 6);

    const normId = normalizeRodId(rod.id);
    const shared = getRodVisualColors(normId);
    const rodCol = hexToRgbNumber(shared.body);
    const rodLight = hexToRgbNumber(shared.accent);
    const reelCol = hexToRgbNumber(shared.reel);
    const glowCol = shared.glow ? hexToRgbNumber(shared.glow) : null;

    // Aura glow for enchanted rods
    if (glowCol !== null) {
      rg.fillStyle(glowCol, 0.22);
      rg.fillCircle((handX + this.rodTipX) / 2, (handY + this.rodTipY) / 2, 24);
    }

    // A. Rod Grip / Handle (from butt to hand)
    rg.lineStyle(3.5, 0x1e293b, 1);
    rg.beginPath();
    rg.moveTo(buttX, buttY);
    rg.lineTo(handX, handY);
    rg.strokePath();

    // Butt cap (metallic trim)
    rg.fillStyle(rodLight, 1);
    rg.fillCircle(buttX, buttY, 1.8);

    // B. Spinning Reel
    const reelX = handX;
    const reelY = handY + 3.5;
    rg.fillStyle(0x0f172a, 1);
    rg.fillCircle(reelX, reelY, 3);
    rg.fillStyle(reelCol, 1);
    rg.fillCircle(reelX, reelY, 2.2);
    // Spool line band
    rg.fillStyle(0xffffff, 0.9);
    rg.fillRect(reelX - 1.5, reelY - 1, 3, 2);
    // Reel crank
    rg.lineStyle(1.2, 0x0f172a, 1);
    rg.lineBetween(reelX - 1.5, reelY + 1.5, reelX - 3.5, reelY + 4);

    // C. Curved Tapered Blank (Thân Cần Câu uốn cong liền mạch, sắc nét)
    const midCtrlX = (handX + this.rodTipX) / 2;
    const midCtrlY = (handY + this.rodTipY) / 2 + (this.isReeling || this.isBite ? 8 : 2);

    const segments = 24;
    let prevX = handX;
    let prevY = handY;

    for (let s = 1; s <= segments; s++) {
      const p = s / segments;
      const inv = 1 - p;
      const curX = inv * inv * handX + 2 * inv * p * midCtrlX + p * p * this.rodTipX;
      const curY = inv * inv * handY + 2 * inv * p * midCtrlY + p * p * this.rodTipY;

      // Smooth taper width from 3.0px down to 1.2px
      const w = Math.max(1.2, 3.0 * (1 - p * 0.6));
      rg.lineStyle(w, rodCol, 1);
      rg.lineBetween(prevX, prevY, curX, curY);

      // Subtle metallic highlight stripe along spine
      rg.lineStyle(Math.max(0.8, w * 0.35), rodLight, 0.55);
      rg.lineBetween(prevX, prevY - 0.4, curX, curY - 0.4);

      prevX = curX;
      prevY = curY;
    }

    // D. Guides (Khoen cần) along the blank - delicate eyelets that never break the rod blank
    [0.32, 0.62, 0.88].forEach((gp) => {
      const inv = 1 - gp;
      const gx = inv * inv * handX + 2 * inv * gp * midCtrlX + gp * gp * this.rodTipX;
      const gy = inv * inv * handY + 2 * inv * gp * midCtrlY + gp * gp * this.rodTipY;
      // Tangent & Normal
      const tdx = 2 * (1 - gp) * (midCtrlX - handX) + 2 * gp * (this.rodTipX - midCtrlX);
      const tdy = 2 * (1 - gp) * (midCtrlY - handY) + 2 * gp * (this.rodTipY - midCtrlY);
      const len = Math.hypot(tdx, tdy) || 1;
      const nx = -tdy / len;
      const ny = tdx / len;

      // Subtle guide thread wrapping on the blank
      rg.fillStyle(rodLight, 0.8);
      rg.fillRect(gx - 1, gy - 0.8, 2, 1.6);

      // Delicate metallic guide eyelet extending slightly off the spine
      rg.lineStyle(1, 0xe2e8f0, 0.9);
      rg.strokeCircle(gx + nx * 1.8, gy + ny * 1.8, 1.1);
    });

    // E. Special rod flourishes
    if (rod.id === 'rod_twig') {
      const leafP = 0.38;
      const invL = 1 - leafP;
      const lx = invL * invL * handX + 2 * invL * leafP * midCtrlX + leafP * leafP * this.rodTipX;
      const ly = invL * invL * handY + 2 * invL * leafP * midCtrlY + leafP * leafP * this.rodTipY;
      const tdx = 2 * invL * (midCtrlX - handX) + 2 * leafP * (this.rodTipX - midCtrlX);
      const tdy = 2 * invL * (midCtrlY - handY) + 2 * leafP * (this.rodTipY - midCtrlY);
      const len = Math.hypot(tdx, tdy) || 1;
      const nx = -tdy / len;
      const ny = tdx / len;
      rg.fillStyle(0x22c55e, 0.95);
      rg.fillTriangle(lx, ly, lx + nx * 3.5, ly + ny * 3.5, lx + 2.5, ly - 0.5);
    } else if (rod.id === 'rod_pro_carbon') {
      [0.32, 0.62].forEach((gp) => {
        const inv = 1 - gp;
        const gx = inv * inv * handX + 2 * inv * gp * midCtrlX + gp * gp * this.rodTipX;
        const gy = inv * inv * handY + 2 * inv * gp * midCtrlY + gp * gp * this.rodTipY;
        rg.fillStyle(0xef4444, 0.95);
        rg.fillRect(gx - 1, gy - 0.8, 2, 1.6);
      });
    } else if (rod.id === 'rod_golden_legend') {
      rg.fillStyle(0xfef08a, 1);
      rg.fillCircle(this.rodTipX, this.rodTipY, 1.6);
    }

    // Tip eyelet
    rg.lineStyle(1, 0xffffff, 0.95);
    rg.strokeCircle(this.rodTipX, this.rodTipY, 1.2);

    // F. Hand Grip Overlay (Bàn tay màu da nắm trọn cán cần)
    const skinColor = 0xe8b98f;
    // Bàn tay ôm cán tại điểm grip (handX, handY)
    rg.fillStyle(skinColor, 1);
    rg.fillRect(handX - 2, handY - 2, 4, 4);
    rg.lineStyle(1, 0x1e293b, 0.45);
    rg.strokeRect(handX - 2, handY - 2, 4, 4);

    // Bàn tay sau trợ lực gần chuôi cần
    const backHandX = buttX + (handX - buttX) * 0.45;
    const backHandY = buttY + (handY - buttY) * 0.45;
    rg.fillStyle(skinColor, 0.95);
    rg.fillRect(backHandX - 1.5, backHandY - 1.5, 3, 3);
    rg.lineStyle(1, 0x1e293b, 0.4);
    rg.strokeRect(backHandX - 1.5, backHandY - 1.5, 3, 3);
  }

  cleanupVisuals() {
    this.landingTween?.remove();
    this.landingTween = null;
    this.landingFish?.destroy();
    this.landingFish = null;
    this.lineGraphics?.destroy();
    this.lineGraphics = null;
    this.shadowGraphics?.destroy();
    this.shadowGraphics = null;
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

  cleanup(keepFishing = false) {
    this.active = false;
    this.isLanding = false;
    this.isReadyOnly = false;
    this.readyRod = null;
    this.params = null;
    if (!this.isRemote && !keepFishing) {
      this.scene.setSelfFishing(false);
    }
    this.rodGraphics?.destroy();
    this.rodGraphics = null;
    this.cleanupVisuals();
  }
}
