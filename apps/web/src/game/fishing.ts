import { onPage, viewOf } from './view';
import {
  FISHING_NIBBLE_DURATION_MS,
  FISHING_RODS,
  isAnglerPose,
  SHADOW_TIER_CONFIG,
  SKIN_TONES,
  computePowerCastTarget,
  effectiveShadowRetreatDistance,
  normalizeBoatId,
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
import { net } from './net';
import type { FishingPhase } from './players';
import { playCatchBurstVfx, playWaterGeyserVfx, playWaterSplashVfx } from './vfx';

/** What a world scene offers so the angler's own sprite can act out the cast (all optional). */
type FishingHost = Phaser.Scene & {
  setSelfFishing?(active: boolean, direction?: number): void;
  setSelfFishingPhase?(phase: FishingPhase): void;
  setSelfFishingPower?(power: number): void;
  fishingTip?(sessionId?: string): { x: number; y: number; casting: boolean } | null;
};

export interface FishingSessionParams {
  selfX: number;
  selfY: number;
  waterX?: number;
  waterY?: number;
  facingDir?: number;
  castPowerRatio?: number;
  boatId?: string | null;
  skinIndex?: number;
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

export interface FishingSeatAnchor {
  x: number;
  y: number;
  containerDepth: number;
  boatId: string | null;
  skinIndex?: number;
}

export interface FishingRodDebugState {
  active: boolean;
  isReadyOnly: boolean;
  facingDir: number;
  boatId: string | null;
  rodId: string;
  rodDepth: number;
  lineDepth: number;
  handX: number;
  handY: number;
  rodTipX: number;
  rodTipY: number;
  bobberX: number;
  bobberY: number;
  rodLengthPx: number;
  castChargePower: number;
}

interface RodCraftPalette {
  outlineHex: number;
  bodyHex: number;
  lightHex: number;
  rimAccentHex?: number;
  gripHex: number;
  gripWrapHex: number;
  pommelHex: number;
  reelHex: number;
  ferruleHex: number;
  guideHex: number;
  auraRibbonHex?: number;
  tipAccentHex?: number;
}

function cssHexToNumber(hex: string | undefined, fallback: number): number {
  if (!hex || typeof hex !== 'string') return fallback;
  const cleaned = hex.trim().replace(/^#/, '');
  const parsed = Number.parseInt(cleaned, 16);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function rodCraftPalette(rod: RodConfig): RodCraftPalette {
  const rodCol = rod.visual?.rodHex ?? 0x854d0e;
  const rodLight = rod.visual?.lightHex ?? 0xa16207;
  const reelCol = rod.visual?.reelHex ?? 0x713f12;

  switch (rod.id) {
    case 'rod_twig':
      return {
        outlineHex: 0x090d16,
        bodyHex: 0x9a5b1a,
        lightHex: 0xd99b52,
        gripHex: 0x7c4a1d,
        gripWrapHex: 0xd6b588,
        pommelHex: 0xb45309,
        reelHex: 0x78350f,
        ferruleHex: 0x5c3410,
        guideHex: 0xe2e8f0,
      };
    case 'rod_wooden':
      return {
        outlineHex: 0x090d16,
        bodyHex: 0xc97324,
        lightHex: 0xf4b96b,
        gripHex: 0xb88450,
        gripWrapHex: 0x78350f,
        pommelHex: 0xfbbf24,
        reelHex: 0xd97706,
        ferruleHex: 0xf59e0b,
        guideHex: 0xf8fafc,
      };
    case 'rod_fiberglass':
      return {
        outlineHex: 0x090d16,
        bodyHex: 0x0284c7,
        lightHex: 0x7dd3fc,
        rimAccentHex: 0xe0f2fe,
        gripHex: 0x1e293b,
        gripWrapHex: 0x38bdf8,
        pommelHex: 0xe2e8f0,
        reelHex: 0xe2e8f0,
        ferruleHex: 0xf8fafc,
        guideHex: 0xffffff,
        tipAccentHex: 0x38bdf8,
      };
    case 'rod_pro_carbon':
      return {
        outlineHex: 0x050811,
        bodyHex: 0x334155,
        lightHex: 0xcbd5e1,
        rimAccentHex: 0x94a3b8,
        gripHex: 0x111827,
        gripWrapHex: 0xef4444,
        pommelHex: 0xf59e0b,
        reelHex: 0xf59e0b,
        ferruleHex: 0xef4444,
        guideHex: 0xf8fafc,
        tipAccentHex: 0xef4444,
      };
    case 'rod_golden_legend':
      return {
        outlineHex: 0x1c1205,
        bodyHex: 0xf59e0b,
        lightHex: 0xfef08a,
        rimAccentHex: 0xffffff,
        gripHex: 0x7f1d1d,
        gripWrapHex: 0xfbbf24,
        pommelHex: 0xfef08a,
        reelHex: 0xfbbf24,
        ferruleHex: 0xdc2626,
        guideHex: 0xfef9c3,
        auraRibbonHex: 0xfde047,
        tipAccentHex: 0xef4444,
      };
    case 'rod_abyssal':
      return {
        outlineHex: 0x090516,
        bodyHex: 0x6b21a8,
        lightHex: 0xd8b4fe,
        rimAccentHex: 0x22d3ee,
        gripHex: 0x1e1b4b,
        gripWrapHex: 0x06b6d4,
        pommelHex: 0x22d3ee,
        reelHex: 0x06b6d4,
        ferruleHex: 0x22d3ee,
        guideHex: 0xa5f3fc,
        auraRibbonHex: 0x06b6d4,
        tipAccentHex: 0x22d3ee,
      };
    case 'rod_divine_radiance':
      return {
        outlineHex: 0x0f172a,
        bodyHex: 0xf1f5f9,
        lightHex: 0xffffff,
        rimAccentHex: 0xfde68a,
        gripHex: 0x0369a1,
        gripWrapHex: 0xfde047,
        pommelHex: 0xfde047,
        reelHex: 0x38bdf8,
        ferruleHex: 0xf59e0b,
        guideHex: 0xfef9c3,
        auraRibbonHex: 0xfde68a,
        tipAccentHex: 0xfde047,
      };
    case 'rod_eternal_cosmos':
      return {
        outlineHex: 0x090314,
        bodyHex: 0x581c87,
        lightHex: 0xf0abfc,
        rimAccentHex: 0xfde047,
        gripHex: 0x1e1033,
        gripWrapHex: 0xe879f9,
        pommelHex: 0xfde047,
        reelHex: 0xfde047,
        ferruleHex: 0xfde047,
        guideHex: 0xf5d0fe,
        auraRibbonHex: 0xe879f9,
        tipAccentHex: 0xfde047,
      };
    default:
      return {
        outlineHex: 0x090d16,
        bodyHex: rodCol,
        lightHex: rodLight,
        gripHex: 0x1e293b,
        gripWrapHex: rodLight,
        pommelHex: rodLight,
        reelHex: reelCol,
        ferruleHex: rodLight,
        guideHex: 0xf8fafc,
        auraRibbonHex: rod.visual?.auraHex,
      };
  }
}

const ROD_CURVE_SEGMENTS = 14;
const ROD_HANDLE_WRAP_FRACS = [0.25, 0.5, 0.74] as const;
const ROD_GUIDE_STOPS = [0.22, 0.46, 0.7, 0.9] as const;
const ROD_TWIG_LEAVES: readonly (readonly [number, number])[] = [
  [0.34, 1.0],
  [0.58, 0.8],
];
const ROD_WOODEN_NODES = [0.28, 0.54, 0.78] as const;
const ROD_FIBERGLASS_STRIPES = [0.18, 0.36] as const;
const ROD_CARBON_WRAPS = [0.22, 0.46, 0.7] as const;
const ROD_ABYSSAL_RUNES = [0.26, 0.52, 0.76] as const;
const ROD_DIVINE_RINGS = [0.32, 0.62] as const;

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
  private readyBoatId: string | null = null;
  private readySkinIndex = 1;
  private castChargePower = 0;
  private castWhipStartAt = 0;
  private lastHandX = 0;
  private lastHandY = 0;
  private lastBoatId: string | null = null;
  private lastRodId = 'rod_twig';
  private lastRemoteRedrawAt = -Infinity;
  // Pre-allocated curve & guide point buffers to eliminate per-frame heap allocations.
  private readonly rodCurvePts: { x: number; y: number }[] = Array.from(
    { length: ROD_CURVE_SEGMENTS + 1 },
    () => ({ x: 0, y: 0 }),
  );
  private readonly rodGuidePts: { x: number; y: number }[] = Array.from(
    { length: ROD_GUIDE_STOPS.length },
    () => ({ x: 0, y: 0 }),
  );

  /** Remote anglers are looked up by session, so their line hangs from their own rod tip. */
  private readonly sessionId?: string;
  /** False until the float, thrown by the cast sweep, actually touches the water. */
  private floatLanded = false;
  /** Where and when the float left the rod; null before that. */
  private thrown: { x: number; y: number; at: number } | null = null;
  /** True while the angler's own sprite holds the rod, so there is a throw to watch. */
  private rodInHand = false;
  /** What the room was last told the body does. */
  private toldPose: FishingPhase | null = null;
  private lastReelAt = 0;
  private hookSet = false;
  private missTimer: Phaser.Time.TimerEvent | null = null;

  constructor(scene: Phaser.Scene, options?: { isRemote?: boolean; sessionId?: string }) {
    this.scene = scene;
    this.sessionId = options?.sessionId;
    this.isRemote = Boolean(options?.isRemote || options?.sessionId);
  }

  private get host(): FishingHost {
    return this.scene as FishingHost;
  }

  /** Drives the local angler's pose and tells the room; remote anglers follow what the room says. */
  private notifyFishingPhase(phase: FishingPhase) {
    if (this.isRemote) return;
    if (phase !== 'charge') this.host.setSelfFishingPhase?.(phase);
    if (this.toldPose !== phase && isAnglerPose(phase))
      net.send('fishing:pose', { pose: phase, dir: this.facingDir });
    this.toldPose = phase;
  }

  getScene(): Phaser.Scene {
    return this.scene;
  }

  getFacingDir(): number {
    return this.facingDir;
  }

  getVisualDebugState(): FishingRodDebugState {
    return {
      active: this.active,
      isReadyOnly: this.isReadyOnly,
      facingDir: this.facingDir,
      boatId: this.lastBoatId,
      rodId: this.lastRodId,
      rodDepth: this.rodGraphics?.depth ?? 0,
      lineDepth: this.lineGraphics?.depth ?? 0,
      handX: this.lastHandX,
      handY: this.lastHandY,
      rodTipX: this.rodTipX,
      rodTipY: this.rodTipY,
      bobberX: this.bobberCurrentX,
      bobberY: this.bobberCurrentY,
      rodLengthPx:
        Math.round(Math.hypot(this.rodTipX - this.lastHandX, this.rodTipY - this.lastHandY) * 10) / 10,
      castChargePower: this.castChargePower,
    };
  }

  private seatOffset(x: number, y: number): FishingSeatAnchor {
    const raw = (
      this.scene as Phaser.Scene & {
        getFishingSeatOffset?: (
          x: number,
          y: number,
        ) => Partial<FishingSeatAnchor> & { x: number; y: number };
      }
    ).getFishingSeatOffset?.(x, y);
    return {
      x: raw?.x ?? 0,
      y: raw?.y ?? 0,
      containerDepth: raw?.containerDepth ?? Math.round(y),
      boatId: raw?.boatId ?? null,
      skinIndex: raw?.skinIndex,
    };
  }

  /**
   * Computes hand, butt, tip, and curved control point for the fishing rod so it always:
   * 1. Clears the entire boat bow (including the 275px-wide Steamboat Trawler!)
   * 2. Arches upward with a crisp heroic silhouette (convex parabolic flex under load)
   * 3. Responds fluidly to Power Cast pullback, cast whip snap, nibbles, bite, and reeling.
   */
  private computeRodPose(opts: {
    selfX: number;
    selfY: number;
    rod: RodConfig;
    boatId: string | null;
    time: number;
    isReadyOnly: boolean;
  }) {
    const { selfX, selfY, rod, boatId, time, isReadyOnly } = opts;
    const isOcean = this.scene.scene.key === 'ocean';
    const normalizedBoat = boatId ? normalizeBoatId(boatId) : null;
    const isTrawler = isOcean && normalizedBoat === 'boat_trawler';
    const tierBonus = (Math.max(1, Math.min(8, rod.tier ?? 1)) - 1) * 2.4;

    let handX = selfX;
    let handY = selfY - 20;
    let buttX = selfX;
    let buttY = selfY - 13;
    let tipX = selfX;
    let tipY = selfY - 56;

    const horizReach = isOcean ? (isTrawler ? 124 : 88) + tierBonus : 64 + tierBonus;
    const vertRise = isOcean ? (isTrawler ? 78 : 68) + tierBonus * 0.6 : 56 + tierBonus * 0.65;

    if (this.facingDir === 1) {
      // Facing LEFT towards water
      handX = selfX - 6;
      handY = selfY - 19;
      buttX = handX + (isTrawler ? 13 : 12);
      buttY = handY + 6;
      tipX = selfX - horizReach;
      tipY = selfY - vertRise;
    } else if (this.facingDir === 2) {
      // Facing RIGHT towards water
      handX = selfX + 6;
      handY = selfY - 19;
      buttX = handX - (isTrawler ? 13 : 12);
      buttY = handY + 6;
      tipX = selfX + horizReach;
      tipY = selfY - vertRise;
    } else {
      // Facing DOWN (south) into open lake — proud diagonal forward-right arc
      handX = selfX + 4;
      handY = selfY - 19;
      buttX = handX - 11;
      buttY = handY + 5;
      tipX = selfX + (48 + tierBonus * 0.75);
      tipY = selfY - (44 + tierBonus * 0.5);
    }

    const sideSign = this.facingDir === 1 ? -1 : 1;
    let bendArchLift = 6;

    if (isReadyOnly) {
      const breathe = Math.sin(time * 0.0032) * 1.6;
      const charge = this.castChargePower;
      if (charge > 0.01) {
        // Pull rod cleanly back behind shoulder & lift higher while charging Power Cast
        const quiver = charge > 0.72 ? Math.sin(time * 0.055) * (charge - 0.72) * 4.5 : 0;
        tipX -= sideSign * (charge * 30) + quiver;
        tipY -= charge * 22 + breathe * 0.4;
        bendArchLift = 10 + charge * 10;
      } else {
        tipY += breathe;
      }
    } else {
      // Cast whip forward spring for first 280ms after casting out
      const sinceCastMs = Date.now() - this.castWhipStartAt;
      let whipOffsetX = 0;
      let whipOffsetY = 0;
      if (sinceCastMs >= 0 && sinceCastMs < 280) {
        const u = sinceCastMs / 280;
        const whip = Math.sin(u * Math.PI * 1.15) * Math.pow(1 - u, 1.35);
        whipOffsetX = sideSign * whip * 12;
        whipOffsetY = whip * 20;
        bendArchLift = 8 + whip * 10;
      }

      if (this.isReeling) {
        // Heroic deep parabolic bend towards fighting fish
        const pullIntensity = 18 + this.rodFlex * 0.85;
        const dxToBobber = this.bobberCurrentX - tipX;
        const dyToBobber = this.bobberCurrentY - tipY;
        const distToBobber = Math.hypot(dxToBobber, dyToBobber) || 1;
        tipX +=
          (dxToBobber / distToBobber) * Math.min(14, pullIntensity * 0.38) + (Math.random() - 0.5) * 3.2;
        tipY += pullIntensity + Math.sin(time * 0.045) * 2.2;
        bendArchLift = 18 + this.rodFlex * 0.55;
      } else if (this.isBite) {
        // Sharp rhythmic strike bend
        tipX += sideSign * 6 + Math.cos(time * 0.05) * 2.5;
        tipY += 20 + Math.sin(time * 0.045) * 5;
        bendArchLift = 16;
      } else {
        // Calm idle breathe + nibble dip
        const breathe = Math.sin(time * 0.003) * 1.6;
        const nibbleDip = Math.abs(this.bobberJitter) * 1.5;
        tipX += whipOffsetX;
        tipY += breathe + nibbleDip + whipOffsetY;
      }
    }

    // Convex upward parabolic control point (negative Y in screen space arches upward like a real flexed rod!)
    const midCtrlX = (handX + tipX) / 2 + sideSign * (this.isReeling || this.isBite ? 4 : 1);
    const midCtrlY = (handY + tipY) / 2 - bendArchLift;

    return { handX, handY, buttX, buttY, tipX, tipY, midCtrlX, midCtrlY };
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
  holdRodReady(params: {
    selfX: number;
    selfY: number;
    equippedRod?: RodConfig;
    boatId?: string | null;
    skinIndex?: number;
  }) {
    this.cleanupVisuals();
    this.lastRemoteRedrawAt = -Infinity;
    this.isLanding = false;
    this.active = true;
    this.isReadyOnly = true;
    this.castChargePower = 0;
    this.readyRod = params.equippedRod ?? FISHING_RODS['rod_twig']!;
    this.readySelfX = params.selfX;
    this.readySelfY = params.selfY;
    this.readyBoatId = params.boatId ?? null;
    this.readySkinIndex = params.skinIndex ?? 1;

    const { selfX, selfY } = params;
    const isOcean = this.scene.scene.key === 'ocean';
    const anchor = this.seatOffset(selfX, selfY);
    const boatId = anchor.boatId ?? this.readyBoatId;
    const resolved = computePowerCastTarget({
      isOcean,
      selfX,
      selfY,
      powerRatio: 0,
      maxRangePx: this.readyRod.castRangePx,
      boatId,
    });
    this.facingDir = resolved.facingDir;

    if (!this.isRemote) {
      this.host.setSelfFishing?.(true, this.facingDir);
      this.notifyFishingPhase('ready');
    }

    if (!this.rodGraphics) {
      this.rodGraphics = this.scene.add.graphics().setDepth(anchor.containerDepth + 12);
    }

    // Initialize live rod tip immediately so Power Cast aiming on frame 0 starts at the exact tip
    const initialPose = this.computeRodPose({
      selfX: selfX + anchor.x,
      selfY: selfY + anchor.y,
      rod: this.readyRod,
      boatId,
      time: 0,
      isReadyOnly: true,
    });
    this.rodTipX = initialPose.tipX;
    this.rodTipY = initialPose.tipY;
    this.lastHandX = initialPose.handX;
    this.lastHandY = initialPose.handY;
  }

  /** Starts in-world casting animation, places bobber on town lake, and spawns real water fish shadow */
  startCast(params: FishingSessionParams) {
    this.cleanup(true);
    this.lastRemoteRedrawAt = -Infinity;
    this.isReadyOnly = false;
    this.params = params;
    this.active = true;
    this.startTime = Date.now();
    this.castWhipStartAt = this.startTime;
    this.castChargePower = 0;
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
    this.hookSet = false;
    this.thrown = null;
    this.notifyFishingPhase('cast');

    const { selfX, selfY } = params;
    const isOcean = this.scene.scene.key === 'ocean';
    const rod = params.equippedRod ?? FISHING_RODS['rod_twig']!;
    const anchor = this.seatOffset(selfX, selfY);
    const boatId = anchor.boatId ?? params.boatId ?? null;
    const resolvedTarget = computePowerCastTarget({
      isOcean,
      selfX,
      selfY,
      powerRatio: params.castPowerRatio,
      maxRangePx: rod.castRangePx,
      boatId,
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
      this.host.setSelfFishing?.(true, facingDir);
    }

    this.bobberBaseX = waterX;
    this.bobberBaseY = waterY;
    this.bobberCurrentX = waterX;
    this.bobberCurrentY = waterY;

    // Initial rod tip position aligned with our redesigned pose so frame 1 never jumps
    const initialPose = this.computeRodPose({
      selfX: selfX + anchor.x,
      selfY: selfY + anchor.y,
      rod,
      boatId,
      time: 0,
      isReadyOnly: false,
    });
    this.rodTipX = initialPose.tipX;
    this.rodTipY = initialPose.tipY;

    // Fish starting position in deep lake water
    this.fishStartX = waterX + approachDx;
    this.fishStartY = waterY + approachDy;
    this.fishCurrentX = this.fishStartX;
    this.fishCurrentY = this.fishStartY;
    this.fishAngle = Math.atan2(waterY - this.fishStartY, waterX - this.fishStartX);

    // 1. Line & Rod Graphics (strictly in front of avatar + boat container depth!)
    const baseDepth = anchor.containerDepth;
    this.rodGraphics = this.scene.add.graphics().setDepth(baseDepth + 12);
    this.lineGraphics = this.scene.add.graphics().setDepth(baseDepth + 11);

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

    // The float stays hidden until the cast sweep lets go of it (see `landFloat`).
    this.floatLanded = false;
    this.bobberContainer.setVisible(false);

    // 3. Fish shadow under water (masked strictly to water surface; hidden while empty to skip WebGL stencil flush)
    this.shadowGraphics = this.scene.add.graphics().setDepth(-8).setVisible(false);
    const { mask, maskGraphics } = createWaterSurfaceMask(this.scene);
    this.shadowMask = mask;
    this.shadowMaskGraphics = maskGraphics;
    if (mask) {
      this.shadowGraphics.setMask(mask);
    }

    // 4. BITE Exclamation Mark container
    this.exclamation = this.scene.add
      .container(waterX, waterY - 26)
      .setDepth(Math.max(waterY + 12, baseDepth + 14))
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
    this.castChargePower = Math.max(0, Math.min(1, powerRatio));
    if (equippedRod) this.readyRod = equippedRod;
    const rod = this.readyRod ?? FISHING_RODS['rod_twig']!;
    const anchor = this.seatOffset(this.readySelfX, this.readySelfY);
    const boatId = anchor.boatId ?? this.readyBoatId;
    const pose = this.computeRodPose({
      selfX: this.readySelfX + anchor.x,
      selfY: this.readySelfY + anchor.y,
      rod,
      boatId,
      time: Date.now(),
      isReadyOnly: true,
    });
    this.host.setSelfFishingPower?.(this.castChargePower);
    this.notifyFishingPhase('charge');
    const tip = this.host.fishingTip?.(this.sessionId);
    this.rodTipX = tip?.x ?? pose.tipX;
    this.rodTipY = tip?.y ?? pose.tipY;
    this.renderPowerCastAim(anchor, rod, boatId, Date.now());
  }

  private renderPowerCastAim(anchor: FishingSeatAnchor, rod: RodConfig, boatId: string | null, time: number) {
    const isOcean = this.scene.scene.key === 'ocean';
    const target = computePowerCastTarget({
      isOcean,
      selfX: this.readySelfX,
      selfY: this.readySelfY,
      powerRatio: this.castChargePower,
      maxRangePx: rod.castRangePx,
      boatId,
    });
    const aimDepth = anchor.containerDepth + 10;
    if (!this.aimGraphics) {
      this.aimGraphics = this.scene.add.graphics().setDepth(aimDepth);
    } else if (this.aimGraphics.depth !== aimDepth) {
      this.aimGraphics.setDepth(aimDepth);
    }
    const g = this.aimGraphics;
    g.clear();
    const color = this.castChargePower > 0.8 ? 0xfde047 : 0x38bdf8;
    const pulse = 1 + Math.sin(time * 0.015) * 0.12;
    g.fillStyle(color, 0.22);
    g.fillEllipse(target.waterX, target.waterY, 26 * pulse, 14 * pulse);
    g.lineStyle(2.2, color, 0.94);
    g.strokeEllipse(target.waterX, target.waterY, 22 * pulse, 11 * pulse);
    g.fillStyle(0xffffff, 0.95);
    g.fillCircle(target.waterX, target.waterY, 2.6);

    // Dual-pass trajectory arc glued directly to the live cocked rod tip -> water landing ring
    const midX = (this.rodTipX + target.waterX) / 2;
    const midY = Math.min(this.rodTipY, target.waterY) - 20 - this.castChargePower * 24;
    g.lineStyle(3, 0x090d16, 0.36);
    g.beginPath();
    g.moveTo(this.rodTipX, this.rodTipY);
    for (let s = 1; s <= 12; s++) {
      const t = s / 12;
      const inv = 1 - t;
      const px = inv * inv * this.rodTipX + 2 * inv * t * midX + t * t * target.waterX;
      const py = inv * inv * this.rodTipY + 2 * inv * t * midY + t * t * target.waterY;
      g.lineTo(px, py);
    }
    g.strokePath();

    g.lineStyle(1.6, color, 0.84);
    g.beginPath();
    g.moveTo(this.rodTipX, this.rodTipY);
    for (let s = 1; s <= 12; s++) {
      const t = s / 12;
      const inv = 1 - t;
      const px = inv * inv * this.rodTipX + 2 * inv * t * midX + t * t * target.waterX;
      const py = inv * inv * this.rodTipY + 2 * inv * t * midY + t * t * target.waterY;
      g.lineTo(px, py);
    }
    g.strokePath();
  }

  clearPowerCastAim() {
    this.castChargePower = 0;
    this.aimGraphics?.destroy();
    this.aimGraphics = null;
  }

  /** The float hits the water: from here on there is something for a fish to bite. */
  private landFloat() {
    if (this.floatLanded) return;
    this.floatLanded = true;
    this.bobberCurrentX = this.bobberBaseX;
    this.bobberCurrentY = this.bobberBaseY;
    this.bobberContainer
      ?.setVisible(true)
      .setDepth(-7)
      .setAngle(0)
      .setPosition(this.bobberBaseX, this.bobberBaseY);
    if (!this.isRemote) play('splash');
    this.spawnRipple(this.bobberCurrentX, this.bobberCurrentY, 1.2);
    playWaterSplashVfx(this.scene, this.bobberCurrentX, this.bobberCurrentY + 4, {
      scale: 0.55,
      depth: this.bobberCurrentY + 3,
    });
  }

  /** The float sails from the rod tip to the water in an arc; true while it is in the air. */
  private flyFloat(now: number, depth: number): boolean {
    if (this.floatLanded || !this.rodInHand) return false;
    this.thrown ??= { x: this.rodTipX, y: this.rodTipY, at: now };
    const { x, y, at } = this.thrown;
    const far = Math.hypot(this.bobberBaseX - x, this.bobberBaseY - y);
    const u = (now - at) / Math.min(620, 300 + far * 1.4);
    if (u >= 1) return false;
    this.bobberCurrentX = x + (this.bobberBaseX - x) * u;
    this.bobberCurrentY =
      y + (this.bobberBaseY - y) * u - Math.sin(Math.PI * u) * Math.min(46, 14 + far * 0.2);
    this.bobberContainer
      ?.setVisible(true)
      .setDepth(depth)
      .setAngle((1 - u) * 200)
      .setPosition(this.bobberCurrentX, this.bobberCurrentY);
    return true;
  }

  /** Triggers when BITE happens */
  triggerBite() {
    if (!this.active || this.isBite) return;
    this.landFloat();
    this.isBite = true;
    this.notifyFishingPhase('bite');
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
    if (!this.active || this.isLanding) return;
    this.isReeling = true;
    // The first pull sets the hook; only after that is there something to wind in.
    this.notifyFishingPhase(this.hookSet ? 'reel' : 'strike');
    this.hookSet = true;
    // The mark means "strike now", which has just been done.
    this.exclamation?.setVisible(false);
    this.lastReelAt = Date.now();
    this.rodFlex = Math.min(22, 10 + progressPercent * 0.12);
    this.bobberJitter = (Math.random() - 0.5) * 8;
    this.spawnRipple(this.bobberCurrentX, this.bobberCurrentY, 0.9);
    if (Math.random() > 0.4) {
      this.spawnSplashes(this.bobberCurrentX, this.bobberCurrentY, 3);
    }
  }

  /** Nothing on the hook: the rod flies up empty and the shoulders drop, then the rod goes away. */
  catchFailed() {
    if (!this.active || this.missTimer) return;
    if (!this.params) return this.cleanup();
    this.isLanding = true;
    this.isBite = false;
    this.isReeling = false;
    this.notifyFishingPhase('miss');
    this.exclamation?.setVisible(false);
    this.shadowGraphics?.clear().setVisible(false);
    this.lineGraphics?.clear();
    this.bobberContainer?.setVisible(false);
    if (this.floatLanded) this.spawnSplashes(this.bobberCurrentX, this.bobberCurrentY, 6);
    this.missTimer = this.scene.time.delayedCall(950, () => this.cleanup());
  }

  /** Catch success animation: fish vaults from water into player hands */
  catchSuccess(fishSpeciesId: string, onComplete?: () => void) {
    this.missTimer?.remove();
    this.missTimer = null;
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

    const anchor = this.seatOffset(this.params.selfX, this.params.selfY);
    const startX = this.bobberCurrentX;
    const startY = this.bobberCurrentY;
    const endX = this.params.selfX + anchor.x;
    const endY = this.params.selfY + anchor.y - 20;
    const vaultDepth = Math.max(anchor.containerDepth + 20, endY + 20);

    // Big splash at catch location
    this.spawnSplashes(startX, startY, 14);
    this.spawnRipple(startX, startY, 2.2);
    playWaterGeyserVfx(this.scene, startX, startY + 6, { scale: 0.68, depth: startY + 5 });
    playCatchBurstVfx(this.scene, endX, endY + 12, { scale: 0.85, depth: vaultDepth + 4 });

    // Remove in-water visuals
    this.shadowGraphics?.clear().setVisible(false);
    this.lineGraphics?.clear();
    this.bobberContainer?.setVisible(false);

    // Parabolic vault arc for flying fish (renders cleanly in front of boat hull!)
    const fishGraphic = this.scene.add.graphics().setDepth(vaultDepth);
    const { baseWidth, baseHeight } = fishRenderDimensions(fishSpeciesId);
    this.flyingFish = this.scene.add
      .image(startX, startY, ensureFishTexture(this.scene, fishSpeciesId))
      .setDisplaySize(36, (36 * baseHeight) / baseWidth)
      .setDepth(vaultDepth + 1);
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

  private isRemoteOffCamera(ax: number, ay: number, bx?: number, by?: number): boolean {
    const cam = this.scene.cameras?.main;
    if (!cam || cam.worldView.width <= 0) return false;
    const vw = cam.worldView;
    const minX = vw.x - 140;
    const maxX = vw.x + vw.width + 140;
    const minY = vw.y - 140;
    const maxY = vw.y + vw.height + 140;
    if (ax >= minX && ax <= maxX && ay >= minY && ay <= maxY) return false;
    if (bx !== undefined && by !== undefined && bx >= minX && bx <= maxX && by >= minY && by <= maxY) {
      return false;
    }
    return true;
  }

  private updateRipplesAndSplashes(dtScale: number) {
    // 6. Update Ripples (in-place backward swap-remove, frame-rate independent)
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i]!;
      r.scale += 0.025 * dtScale;
      r.alpha -= 0.02 * dtScale;
      if (r.alpha <= 0) {
        r.circle.destroy();
        const last = this.ripples.pop()!;
        if (i < this.ripples.length) this.ripples[i] = last;
      } else {
        r.circle.setScale(r.scale);
        r.circle.setAlpha(r.alpha);
      }
    }

    // 7. Update Splashes (in-place backward swap-remove, frame-rate independent)
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const s = this.splashes[i]!;
      s.x += s.vx * dtScale;
      s.y += s.vy * dtScale;
      s.vy += 0.2 * dtScale;
      s.alpha -= 0.04 * dtScale;
      if (s.alpha <= 0) {
        s.p.destroy();
        const last = this.splashes.pop()!;
        if (i < this.splashes.length) this.splashes[i] = last;
      } else {
        s.p.setPosition(s.x, s.y);
        s.p.setAlpha(s.alpha);
      }
    }
  }

  /** Called every frame in TownScene update */
  update(time: number, _delta: number) {
    if (!this.active) return;
    const dtScale = Math.min(3, Math.max(0.1, (_delta || 16.6667) / 16.6667));
    if (this.isLanding) return this.updateRipplesAndSplashes(dtScale);
    // Letting go of the reel leaves the angler holding on against the fish.
    if (this.toldPose === 'reel' && Date.now() - this.lastReelAt > 400) this.notifyFishingPhase('fight');
    if (this.isReadyOnly) {
      if (this.isRemote) {
        if (this.isRemoteOffCamera(this.readySelfX, this.readySelfY)) return;
        if (time - this.lastRemoteRedrawAt < 50) return;
        this.lastRemoteRedrawAt = time;
      }
      this.drawRodOnly(time);
      return;
    }
    if (!this.params) return;

    // Frustum-cull off-screen remote anglers & throttle on-screen remote redraws to 20Hz (50ms)
    if (this.isRemote) {
      if (this.isRemoteOffCamera(this.params.selfX, this.params.selfY, this.bobberBaseX, this.bobberBaseY)) {
        this.updateRipplesAndSplashes(dtScale);
        return;
      }
      if (time - this.lastRemoteRedrawAt < 50) {
        this.updateRipplesAndSplashes(dtScale);
        return;
      }
      this.lastRemoteRedrawAt = time;
    }

    const now = Date.now();
    const { nibbleTimes, shadowTier } = this.params;
    const anchor = this.seatOffset(this.params.selfX, this.params.selfY);
    const selfX = this.params.selfX + anchor.x;
    const selfY = this.params.selfY + anchor.y;
    const boatId = anchor.boatId ?? this.params.boatId ?? null;
    const skinIndex = anchor.skinIndex ?? this.params.skinIndex ?? 1;
    const baseDepth = anchor.containerDepth;
    const rod = this.params.equippedRod ?? FISHING_RODS['rod_twig']!;
    const baseTierCfg =
      useUi.getState().shadowTierConfig?.[shadowTier] ??
      SHADOW_TIER_CONFIG[shadowTier] ??
      SHADOW_TIER_CONFIG[1];
    const tierCfg = this.params.customShadow ? { ...baseTierCfg, ...this.params.customShadow } : baseTierCfg;

    // Check Bite trigger before pose calculation so strike flex responds on the exact frame
    if (now >= this.biteAt && !this.isBite) {
      this.triggerBite();
    }

    // 1. Update Bobber Physics
    const wave = Math.sin(time * 0.004) * 2;
    this.bobberCurrentX = this.bobberBaseX + this.bobberJitter;
    this.bobberCurrentY = this.bobberBaseY + wave + (this.isBite ? 4 : 0);
    this.bobberJitter *= Math.pow(0.85, dtScale);
    this.bobberContainer?.setPosition(this.bobberCurrentX, this.bobberCurrentY);

    if (this.isBite && this.exclamation) {
      const exBounce = Math.sin(time * 0.02) * 4;
      this.exclamation.setPosition(this.bobberCurrentX, this.bobberCurrentY - 26 + exBounce);
    }

    // 2. Compute Heroic Rod Pose & Render Fishing Rod Held in Hands
    const pose = this.computeRodPose({
      selfX,
      selfY,
      rod,
      boatId,
      time,
      isReadyOnly: false,
    });
    this.rodTipX = pose.tipX;
    this.rodTipY = pose.tipY;
    this.lastHandX = pose.handX;
    this.lastHandY = pose.handY;
    this.lastBoatId = boatId;
    this.lastRodId = rod.id;

    const casting = this.renderRodVisuals(
      baseDepth,
      pose.handX,
      pose.handY,
      pose.buttX,
      pose.buttY,
      pose.midCtrlX,
      pose.midCtrlY,
      rod,
      skinIndex,
      time,
    );
    if (!casting && !this.floatLanded && !this.flyFloat(now, baseDepth + 11)) this.landFloat();

    // 3. Draw High-Contrast Dual-Pass Fishing Line from Tip Eyelet to Bobber Antenna
    if (casting && !this.floatLanded) this.lineGraphics?.clear();
    else if (this.lineGraphics) {
      const lineDepth = baseDepth + 11;
      if (this.lineGraphics.depth !== lineDepth) this.lineGraphics.setDepth(lineDepth);
      this.lineGraphics.clear();
      const isFighting = this.isBite || this.isReeling;
      const lineDist = Math.hypot(this.bobberCurrentX - this.rodTipX, this.bobberCurrentY - this.rodTipY);
      const sag = isFighting ? (Math.random() - 0.5) * 2.4 : Math.min(18, Math.max(7, lineDist * 0.085));
      const midX = (this.rodTipX + this.bobberCurrentX) / 2;
      const midY = (this.rodTipY + this.bobberCurrentY) / 2 + sag;
      const targetBobberY = this.bobberCurrentY - 7;

      // Subtle dark backing stroke so the line stays crisp in sunlit daytime AND bright foam
      this.lineGraphics.lineStyle(2.5, 0x08101c, isFighting ? 0.52 : 0.36);
      this.lineGraphics.beginPath();
      this.lineGraphics.moveTo(this.rodTipX, this.rodTipY);
      for (let s = 1; s <= 10; s++) {
        const p = s / 10;
        const inv = 1 - p;
        const px = inv * inv * this.rodTipX + 2 * inv * p * midX + p * p * this.bobberCurrentX;
        const py = inv * inv * this.rodTipY + 2 * inv * p * midY + p * p * targetBobberY;
        this.lineGraphics.lineTo(px, py);
      }
      this.lineGraphics.strokePath();

      // Primary taut fishing line (warm gold-white tension gleam while fighting)
      const lineHex = isFighting ? 0xfef08a : 0xf8fafc;
      this.lineGraphics.lineStyle(isFighting ? 1.6 : 1.35, lineHex, isFighting ? 0.98 : 0.88);
      this.lineGraphics.beginPath();
      this.lineGraphics.moveTo(this.rodTipX, this.rodTipY);
      for (let s = 1; s <= 10; s++) {
        const p = s / 10;
        const inv = 1 - p;
        const px = inv * inv * this.rodTipX + 2 * inv * p * midX + p * p * this.bobberCurrentX;
        const py = inv * inv * this.rodTipY + 2 * inv * p * midY + p * p * targetBobberY;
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
        if (this.shadowGraphics?.visible) this.shadowGraphics.clear().setVisible(false);
        if (this.floatLanded && Math.random() < 0.008) {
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
                if (!this.isBite) this.notifyFishingPhase('nibble');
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
      if (!this.shadowGraphics.visible) this.shadowGraphics.setVisible(true);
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

    this.updateRipplesAndSplashes(dtScale);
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
    const anchor = this.seatOffset(this.readySelfX, this.readySelfY);
    const selfX = this.readySelfX + anchor.x;
    const selfY = this.readySelfY + anchor.y;
    const boatId = anchor.boatId ?? this.readyBoatId;
    const skinIndex = anchor.skinIndex ?? this.readySkinIndex;
    const rod = this.readyRod ?? FISHING_RODS['rod_twig']!;

    const pose = this.computeRodPose({
      selfX,
      selfY,
      rod,
      boatId,
      time,
      isReadyOnly: true,
    });
    this.rodTipX = pose.tipX;
    this.rodTipY = pose.tipY;
    this.lastHandX = pose.handX;
    this.lastHandY = pose.handY;
    this.lastBoatId = boatId;
    this.lastRodId = rod.id;

    this.renderRodVisuals(
      anchor.containerDepth,
      pose.handX,
      pose.handY,
      pose.buttX,
      pose.buttY,
      pose.midCtrlX,
      pose.midCtrlY,
      rod,
      skinIndex,
      time,
    );

    if (this.castChargePower > 0.005) {
      this.renderPowerCastAim(anchor, rod, boatId, time);
    }
  }

  private renderRodVisuals(
    baseDepth: number,
    handX: number,
    handY: number,
    buttX: number,
    buttY: number,
    midCtrlX: number,
    midCtrlY: number,
    rod: RodConfig,
    skinIndex: number,
    time: number,
  ): boolean {
    if (!this.rodGraphics) return false;
    const rg = this.rodGraphics;
    rg.clear();
    // The angler holds a drawn rod already: hang the line from its tip, never paint a second one.
    const tip = this.host.fishingTip?.(this.sessionId);
    this.rodInHand = Boolean(tip);
    if (tip) {
      this.rodTipX = tip.x;
      this.rodTipY = tip.y;
      return tip.casting;
    }
    // Always sort strictly in front of BOTH the boat hull and character sprite (container.depth === baseDepth)
    const rodDepth = baseDepth + 12;
    if (rg.depth !== rodDepth) rg.setDepth(rodDepth);

    const style = rodCraftPalette(rod);
    const segments = ROD_CURVE_SEGMENTS;
    const pts = this.rodCurvePts;
    pts[0]!.x = handX;
    pts[0]!.y = handY;
    for (let s = 1; s <= segments; s++) {
      const p = s / segments;
      const inv = 1 - p;
      const pt = pts[s]!;
      pt.x = inv * inv * handX + 2 * inv * p * midCtrlX + p * p * this.rodTipX;
      pt.y = inv * inv * handY + 2 * inv * p * midCtrlY + p * p * this.rodTipY;
    }

    const sampleCurve = (p: number) => {
      const inv = 1 - p;
      return {
        x: inv * inv * handX + 2 * inv * p * midCtrlX + p * p * this.rodTipX,
        y: inv * inv * handY + 2 * inv * p * midCtrlY + p * p * this.rodTipY,
      };
    };

    const sampleNormal = (p: number) => {
      const tx = 2 * (1 - p) * (midCtrlX - handX) + 2 * p * (this.rodTipX - midCtrlX);
      const ty = 2 * (1 - p) * (midCtrlY - handY) + 2 * p * (this.rodTipY - midCtrlY);
      const len = Math.hypot(tx, ty) || 1;
      // Normal pointing visually upward (-Y) along the rod blank
      let nx = -ty / len;
      let ny = tx / len;
      if (ny > 0) {
        nx = -nx;
        ny = -ny;
      }
      return { nx, ny, tx: tx / len, ty: ty / len };
    };

    // 0. Sleek Linear Aura Ribbon along blank (Tier 5-8 legendary/sovereign/divine/eternal rods)
    if (style.auraRibbonHex !== undefined) {
      const auraPulse = 0.2 + Math.sin(time * 0.006) * 0.06;
      for (let s = 1; s <= segments; s++) {
        const p = s / segments;
        const w = 11.5 * (1 - p * 0.35);
        rg.lineStyle(w, style.auraRibbonHex, auraPulse);
        rg.lineBetween(pts[s - 1]!.x, pts[s - 1]!.y, pts[s]!.x, pts[s]!.y);
      }
      rg.fillStyle(style.auraRibbonHex, auraPulse * 1.1);
      rg.fillCircle(this.rodTipX, this.rodTipY, 7.5);
    }

    // A. Crafted Rod Grip & Handle (Butt -> Hand) with crisp dark ink silhouette
    rg.lineStyle(7.6, style.outlineHex, 0.96);
    rg.lineBetween(buttX, buttY, handX, handY);
    rg.lineStyle(5.0, style.gripHex, 1);
    rg.lineBetween(buttX, buttY, handX, handY);

    // Tactile grip wrap accents along handle
    const handleDx = handX - buttX;
    const handleDy = handY - buttY;
    for (let i = 0; i < ROD_HANDLE_WRAP_FRACS.length; i++) {
      const frac = ROD_HANDLE_WRAP_FRACS[i]!;
      const wx = buttX + handleDx * frac;
      const wy = buttY + handleDy * frac;
      rg.lineStyle(1.4, style.gripWrapHex, 0.9);
      rg.lineBetween(wx - 1.5, wy - 2.2, wx + 1.5, wy + 2.2);
    }

    // Metallic pommel butt cap with dark rim & bright glint
    rg.fillStyle(style.outlineHex, 0.96);
    rg.fillCircle(buttX, buttY, 4.2);
    rg.fillStyle(style.pommelHex, 1);
    rg.fillCircle(buttX, buttY, 2.9);
    rg.fillStyle(0xffffff, 0.7);
    rg.fillCircle(buttX - 0.8, buttY - 0.8, 1.0);

    // B. Spinning Reel (mounted on stem below foregrip, animated crank while reeling!)
    const reelAnchor = sampleCurve(0.06);
    const reelStemSide = this.facingDir === 1 ? -1 : 1;
    const reelX = reelAnchor.x + reelStemSide * 2;
    const reelY = reelAnchor.y + 6.5;

    // Reel stem foot
    rg.lineStyle(3.2, style.outlineHex, 0.95);
    rg.lineBetween(reelAnchor.x, reelAnchor.y + 1, reelX, reelY);
    rg.lineStyle(1.6, style.ferruleHex, 1);
    rg.lineBetween(reelAnchor.x, reelAnchor.y + 1, reelX, reelY);

    // Reel housing & spool
    rg.fillStyle(style.outlineHex, 0.96);
    rg.fillCircle(reelX, reelY, 5.4);
    rg.fillStyle(style.reelHex, 1);
    rg.fillCircle(reelX, reelY, 4.1);
    // Spooled fishing line band
    rg.fillStyle(0xf8fafc, 0.92);
    rg.fillRect(reelX - 2.3, reelY - 1.6, 4.6, 3.0);
    rg.lineStyle(1.1, style.outlineHex, 0.7);
    rg.strokeRect(reelX - 2.3, reelY - 1.6, 4.6, 3.0);
    // Specular glint on reel rim
    rg.fillStyle(0xffffff, 0.75);
    rg.fillCircle(reelX - 1.3, reelY - 2.1, 1.0);

    // Animated spinning reel crank arm (rotates smoothly while reeling!)
    const crankAngle = this.isReeling ? time * 0.028 : Math.PI * 0.72;
    const crankEndX = reelX + Math.cos(crankAngle) * 5.2;
    const crankEndY = reelY + Math.sin(crankAngle) * 5.2;
    rg.lineStyle(2.4, style.outlineHex, 0.95);
    rg.lineBetween(reelX, reelY, crankEndX, crankEndY);
    rg.lineStyle(1.3, 0xe2e8f0, 1);
    rg.lineBetween(reelX, reelY, crankEndX, crankEndY);
    rg.fillStyle(style.pommelHex, 1);
    rg.fillCircle(crankEndX, crankEndY, 1.8);

    // C. Curved Tapered Blank — 3 High-Contrast Layered Passes (Ink Outline -> Body -> Specular Highlight)
    // Pass 1: Bold dark outer silhouette so EVERY rod pops sharply against dark rain, ocean, and boat decks
    for (let s = 1; s <= segments; s++) {
      const p = s / segments;
      const bodyW = 5.2 * (1 - p * 0.62); // 5.2px at grip -> 2.0px at tip
      rg.lineStyle(bodyW + 2.8, style.outlineHex, 0.95);
      rg.lineBetween(pts[s - 1]!.x, pts[s - 1]!.y, pts[s]!.x, pts[s]!.y);
    }

    // Pass 2: Rich tapered rod shaft core
    for (let s = 1; s <= segments; s++) {
      const p = s / segments;
      const bodyW = 5.2 * (1 - p * 0.62);
      rg.lineStyle(bodyW, style.bodyHex, 1);
      rg.lineBetween(pts[s - 1]!.x, pts[s - 1]!.y, pts[s]!.x, pts[s]!.y);
    }

    // Pass 3: Crisp upper-bevel specular rim highlight (and bright metallic rim on dark rods)
    for (let s = 1; s <= segments; s++) {
      const p = s / segments;
      const bodyW = 5.2 * (1 - p * 0.62);
      const { nx, ny } = sampleNormal(p);
      const off = Math.max(0.6, bodyW * 0.24);
      rg.lineStyle(Math.max(1.2, bodyW * 0.42), style.lightHex, 0.92);
      rg.lineBetween(
        pts[s - 1]!.x + nx * off,
        pts[s - 1]!.y + ny * off,
        pts[s]!.x + nx * off,
        pts[s]!.y + ny * off,
      );
      if (style.rimAccentHex !== undefined) {
        rg.lineStyle(Math.max(0.85, bodyW * 0.22), style.rimAccentHex, 0.55);
        rg.lineBetween(
          pts[s - 1]!.x + nx * (off + 0.4),
          pts[s - 1]!.y + ny * (off + 0.4),
          pts[s]!.x + nx * (off + 0.4),
          pts[s]!.y + ny * (off + 0.4),
        );
      }
    }

    // D. Ferrule section collars + Metallic Eyelet Guides (Khoen cần) + Guide Thread
    const guidePositions = this.rodGuidePts;
    for (let i = 0; i < ROD_GUIDE_STOPS.length; i++) {
      const gp = ROD_GUIDE_STOPS[i]!;
      const pt = sampleCurve(gp);
      const { nx, ny } = sampleNormal(gp);
      // Underside (towards water/line) is opposite of upward normal
      const gx = pt.x - nx * 2.6;
      const gy = pt.y - ny * 2.6;
      const slot = guidePositions[i]!;
      slot.x = gx;
      slot.y = gy;

      // Ferrule wrap band around the blank at each guide
      rg.lineStyle(2.6, style.ferruleHex, 0.95);
      rg.lineBetween(pt.x - nx * 2.2, pt.y - ny * 2.2, pt.x + nx * 2.2, pt.y + ny * 2.2);

      // Eyelet ring (dark rim + gleaming metallic eyelet)
      rg.fillStyle(style.outlineHex, 0.95);
      rg.fillCircle(gx, gy, 2.2);
      rg.fillStyle(style.guideHex, 0.96);
      rg.fillCircle(gx, gy, 1.25);
    }

    // Faint taut fishing line running from reel spool along the underside eyelets to the tip ring
    rg.lineStyle(0.95, 0xf8fafc, 0.52);
    rg.beginPath();
    rg.moveTo(reelX, reelY - 1);
    for (let i = 0; i < guidePositions.length; i++) {
      const gp = guidePositions[i]!;
      rg.lineTo(gp.x, gp.y);
    }
    rg.lineTo(this.rodTipX, this.rodTipY);
    rg.strokePath();

    // Tip-Top Eyelet Ring at exact (rodTipX, rodTipY)
    rg.fillStyle(style.outlineHex, 0.96);
    rg.fillCircle(this.rodTipX, this.rodTipY, 3.0);
    rg.fillStyle(style.tipAccentHex ?? style.guideHex, 1);
    rg.fillCircle(this.rodTipX, this.rodTipY, 1.8);

    // E. Iconic Tier-Specific Craft Details (All 8 Rods Distinct!)
    if (rod.id === 'rod_twig') {
      // Twin vibrant green forest leaves sprouting from the wooden branch
      for (let i = 0; i < ROD_TWIG_LEAVES.length; i++) {
        const [lp, size] = ROD_TWIG_LEAVES[i]!;
        const pt = sampleCurve(lp);
        const { nx, ny } = sampleNormal(lp);
        const lx = pt.x + nx * 4.5;
        const ly = pt.y + ny * 4.5;
        rg.fillStyle(0x090d16, 0.9);
        rg.fillEllipse(lx, ly, 8.5 * size, 4.6 * size);
        rg.fillStyle(0x22c55e, 1);
        rg.fillEllipse(lx, ly, 6.8 * size, 3.3 * size);
        rg.fillStyle(0x86efac, 0.95);
        rg.fillEllipse(lx - 0.6, ly - 0.5, 3.6 * size, 1.4 * size);
      }
    } else if (rod.id === 'rod_wooden') {
      // Classic varnished bamboo node rings
      for (let i = 0; i < ROD_WOODEN_NODES.length; i++) {
        const np = ROD_WOODEN_NODES[i]!;
        const pt = sampleCurve(np);
        const { nx, ny } = sampleNormal(np);
        rg.lineStyle(2.2, 0x451a03, 0.95);
        rg.lineBetween(pt.x - nx * 2.5, pt.y - ny * 2.5, pt.x + nx * 2.5, pt.y + ny * 2.5);
      }
    } else if (rod.id === 'rod_fiberglass') {
      // Sleek white-cyan racing stripes
      for (let i = 0; i < ROD_FIBERGLASS_STRIPES.length; i++) {
        const sp = ROD_FIBERGLASS_STRIPES[i]!;
        const pt = sampleCurve(sp);
        const { nx, ny } = sampleNormal(sp);
        rg.lineStyle(2.6, 0xffffff, 0.92);
        rg.lineBetween(pt.x - nx * 2.4, pt.y - ny * 2.4, pt.x + nx * 2.4, pt.y + ny * 2.4);
      }
    } else if (rod.id === 'rod_pro_carbon') {
      // Bold crimson racing wraps + ruby sight tip
      for (let i = 0; i < ROD_CARBON_WRAPS.length; i++) {
        const cp = ROD_CARBON_WRAPS[i]!;
        const pt = sampleCurve(cp);
        const { nx, ny } = sampleNormal(cp);
        rg.lineStyle(3.2, 0xef4444, 0.96);
        rg.lineBetween(pt.x - nx * 2.6, pt.y - ny * 2.6, pt.x + nx * 2.6, pt.y + ny * 2.6);
      }
      rg.fillStyle(0xfef08a, 0.9);
      rg.fillCircle(this.rodTipX, this.rodTipY, 1.3);
    } else if (rod.id === 'rod_golden_legend') {
      // 24K golden crest gem at tip + sparkling royal glint
      const sparkle = 3.2 + Math.sin(time * 0.01) * 1.0;
      rg.fillStyle(0xef4444, 1);
      rg.fillCircle(this.rodTipX, this.rodTipY, 2.7);
      rg.lineStyle(1.4, 0xfef08a, 0.95);
      rg.lineBetween(this.rodTipX - sparkle, this.rodTipY, this.rodTipX + sparkle, this.rodTipY);
      rg.lineBetween(this.rodTipX, this.rodTipY - sparkle, this.rodTipX, this.rodTipY + sparkle);
    } else if (rod.id === 'rod_abyssal') {
      // Pulsing bioluminescent cyan runes + glowing abyssal crystal tip
      const glow = 0.75 + Math.sin(time * 0.008) * 0.25;
      for (let i = 0; i < ROD_ABYSSAL_RUNES.length; i++) {
        const pt = sampleCurve(ROD_ABYSSAL_RUNES[i]!);
        rg.fillStyle(0x22d3ee, glow);
        rg.fillCircle(pt.x, pt.y, 2.3);
      }
      rg.fillStyle(0x22d3ee, 0.45);
      rg.fillCircle(this.rodTipX, this.rodTipY, 5.5);
      rg.fillStyle(0xffffff, 0.95);
      rg.fillCircle(this.rodTipX, this.rodTipY, 2.0);
    } else if (rod.id === 'rod_divine_radiance') {
      // Radiant golden solar cross flare at tip + celestial rings along shaft
      const ray = 5.5 + Math.sin(time * 0.01) * 1.4;
      for (let i = 0; i < ROD_DIVINE_RINGS.length; i++) {
        const pt = sampleCurve(ROD_DIVINE_RINGS[i]!);
        rg.lineStyle(1.6, 0xfde047, 0.95);
        rg.strokeCircle(pt.x, pt.y, 4.2);
      }
      rg.lineStyle(1.8, 0xfde047, 0.95);
      rg.lineBetween(this.rodTipX - ray, this.rodTipY, this.rodTipX + ray, this.rodTipY);
      rg.lineBetween(this.rodTipX, this.rodTipY - ray, this.rodTipX, this.rodTipY + ray);
      rg.fillStyle(0xffffff, 1);
      rg.fillCircle(this.rodTipX, this.rodTipY, 2.4);
    } else if (rod.id === 'rod_eternal_cosmos') {
      // Orbiting golden Astral Ring + twin starlight moons around tip!
      const ringAngle = time * 0.0045;
      rg.lineStyle(2.0, 0xfde047, 0.92);
      rg.strokeEllipse(this.rodTipX, this.rodTipY, 20, 10.5);
      rg.lineStyle(1.2, 0x67e8f9, 0.72);
      rg.strokeEllipse(this.rodTipX, this.rodTipY, 15, 14);
      rg.fillStyle(0xe879f9, 1);
      rg.fillCircle(this.rodTipX + Math.cos(ringAngle) * 10, this.rodTipY + Math.sin(ringAngle) * 5.2, 2.5);
      rg.fillStyle(0x67e8f9, 1);
      rg.fillCircle(
        this.rodTipX + Math.cos(ringAngle + Math.PI) * 10,
        this.rodTipY + Math.sin(ringAngle + Math.PI) * 5.2,
        2.1,
      );
      rg.fillStyle(0xffffff, 1);
      rg.fillCircle(this.rodTipX, this.rodTipY, 2.3);
    }

    // F. Character's Two Gripping Hands (Using Actual Character Skin Tone!)
    const clampedSkin = Math.max(0, Math.min(SKIN_TONES.length - 1, Math.floor(skinIndex || 0)));
    const skinColor = cssHexToNumber(SKIN_TONES[clampedSkin], 0xf6d3b3);

    // Front hand wrapping reel seat / foregrip
    rg.fillStyle(skinColor, 1);
    rg.lineStyle(1.4, style.outlineHex, 0.95);
    rg.fillCircle(handX, handY, 3.8);
    rg.strokeCircle(handX, handY, 3.8);

    // Rear hand gripping lower handle
    const backHandX = buttX + handleDx * 0.42;
    const backHandY = buttY + handleDy * 0.42;
    rg.fillStyle(skinColor, 1);
    rg.fillCircle(backHandX, backHandY, 3.3);
    rg.strokeCircle(backHandX, backHandY, 3.3);
    return false;
  }

  cleanupVisuals() {
    this.missTimer?.remove();
    this.missTimer = null;
    this.thrown = null;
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
    // Mask is shared per scene and cleaned up on scene shutdown.
    this.shadowMask = null;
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

  /** `keepFishing` holds the angler's stance while one cast hands over to the next. */
  cleanup(keepFishing = false) {
    this.active = false;
    this.isLanding = false;
    this.toldPose = null;
    this.isReadyOnly = false;
    this.castChargePower = 0;
    this.readyRod = null;
    this.params = null;
    if (!this.isRemote && !keepFishing) this.host.setSelfFishing?.(false);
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
 * Renders the single roaming Mythic Fish Boss synchronized across all players in TownScene / OceanScene,
 * including a golden-violet co-op whirlpool target ring, live angler & exhaustion progress banner,
 * and a camera-edge directional off-screen boss pointer indicator.
 */
export class InWorldMythicBossRenderer {
  private scene: Phaser.Scene;
  private shadowGraphics: Phaser.GameObjects.Graphics | null = null;
  private mask: Phaser.Display.Masks.GeometryMask | null = null;
  private maskGraphics: Phaser.GameObjects.Graphics | null = null;
  private badge: Phaser.GameObjects.Text | null = null;
  private badgeBar: Phaser.GameObjects.Graphics | null = null;
  private offscreenPointer: Phaser.GameObjects.Container | null = null;
  private pointerArrow: Phaser.GameObjects.Graphics | null = null;
  private pointerLabel: Phaser.GameObjects.Text | null = null;
  private curX = 0;
  private curY = 0;
  private curAngle = 0;
  private initialized = false;
  private lastEventId = '';
  private lastRippleAt = 0;
  private lastAnglerScanAt = -Infinity;
  private cachedNearbyAnglers = 0;
  private hadBadgeBar = false;
  private lastBadgeBarKey = '';
  private wakeRipples: { circle: Phaser.GameObjects.Arc; alpha: number; scale: number }[] = [];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  private countNearbyAnglers(isHooked: boolean): number {
    const state = net.room?.state as
      { players?: Map<string, { x?: number; y?: number; connected?: boolean }> } | undefined;
    const players = state?.players;
    const radius = this.scene.scene.key === 'ocean' ? 420 : 320;
    let count = 0;
    if (players && typeof players.forEach === 'function') {
      players.forEach((p) => {
        if (!p || p.connected === false) return;
        if (typeof p.x !== 'number' || typeof p.y !== 'number') return;
        if (Math.hypot(p.x - this.curX, p.y - this.curY) <= radius) {
          count += 1;
        }
      });
    }
    if (isHooked) count = Math.max(1, count);
    return count;
  }

  private drawCoopWhirlpoolRing(
    g: Phaser.GameObjects.Graphics,
    boss: RoomMythicBossSnapshot,
    time: number,
    isHooked: boolean,
    nearbyAnglers: number,
    reduced: boolean,
  ): void {
    const rx = Math.max(54, boss.lengthPx * 0.25);
    const ry = rx * 0.56;
    const t = reduced ? 0 : time;
    const pulse = reduced ? 1 : 1 + Math.sin(t * 0.005) * (isHooked ? 0.08 : 0.045);
    const coopBoost = isHooked || nearbyAnglers >= 2 ? 1.25 : 1;

    // Soft violet abyssal whirlpool glow pool beneath boss
    g.fillStyle(0x7c3aed, Math.min(0.24, 0.11 * coopBoost));
    g.fillEllipse(this.curX, this.curY, rx * 2.05 * pulse, ry * 2.05 * pulse);
    g.fillStyle(0xfde047, Math.min(0.16, 0.06 * coopBoost));
    g.fillEllipse(this.curX, this.curY, rx * 1.25 * pulse, ry * 1.25 * pulse);

    // Outer rotating golden-violet segmented target ring (6 orbital arcs)
    const outerRot = t * (isHooked ? 0.0021 : 0.0011);
    const segments = 6;
    const arcSpan = (Math.PI * 2) / segments;
    for (let i = 0; i < segments; i++) {
      const startA = outerRot + i * arcSpan;
      const endA = startA + arcSpan * 0.58;
      const isGold = i % 2 === 0;
      g.lineStyle(isHooked ? 2.6 : 2.1, isGold ? 0xfde047 : 0xc084fc, Math.min(0.92, 0.62 * coopBoost));
      g.beginPath();
      const steps = 8;
      for (let s = 0; s <= steps; s++) {
        const a = startA + ((endA - startA) * s) / steps;
        const px = this.curX + Math.cos(a) * rx * pulse;
        const py = this.curY + Math.sin(a) * ry * pulse;
        if (s === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.strokePath();
    }

    // Inner counter-rotating swirl vortex filaments
    const innerRot = -t * (isHooked ? 0.0028 : 0.0015);
    for (let i = 0; i < 3; i++) {
      const baseA = innerRot + (i * Math.PI * 2) / 3;
      g.lineStyle(1.6, i === 0 ? 0xfef08a : 0xe879f9, Math.min(0.8, 0.48 * coopBoost));
      g.beginPath();
      for (let s = 0; s <= 10; s++) {
        const u = s / 10;
        const a = baseA + u * 1.45;
        const rScale = (0.86 - u * 0.34) * pulse;
        const px = this.curX + Math.cos(a) * rx * rScale;
        const py = this.curY + Math.sin(a) * ry * rScale;
        if (s === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.strokePath();
    }

    // Crisp outer focus halo when hooked or surrounded by co-op anglers
    if (isHooked || nearbyAnglers >= 2) {
      g.lineStyle(1.4, 0xfef08a, 0.46);
      g.strokeEllipse(this.curX, this.curY, rx * 2.28 * pulse, ry * 2.28 * pulse);
    }
  }

  private updateOffscreenPointer(
    boss: RoomMythicBossSnapshot,
    time: number,
    nearbyAnglers: number,
    exhaustPct: number,
    reduced: boolean,
  ): void {
    const cam = this.scene.cameras?.main;
    if (!cam || cam.worldView.width <= 0 || cam.worldView.height <= 0) {
      this.offscreenPointer?.setVisible(false);
      return;
    }

    const vw = cam.worldView;
    const onScreen =
      this.curX >= vw.x + 12 &&
      this.curX <= vw.x + vw.width - 12 &&
      this.curY >= vw.y + 12 &&
      this.curY <= vw.y + vw.height - 12;

    if (onScreen) {
      if (this.offscreenPointer?.visible) this.offscreenPointer.setVisible(false);
      return;
    }

    if (!this.offscreenPointer) {
      const arrow = this.scene.add.graphics();
      arrow.fillStyle(0x1e1b4b, 0.92);
      arrow.fillTriangle(14, 0, -9, -9, -5, 0);
      arrow.fillTriangle(14, 0, -5, 0, -9, 9);
      arrow.fillStyle(0xfde047, 1);
      arrow.fillTriangle(11, 0, -6, -6.5, -3, 0);
      arrow.fillStyle(0xe879f9, 1);
      arrow.fillTriangle(11, 0, -3, 0, -6, 6.5);
      arrow.lineStyle(1.4, 0xfef08a, 0.95);
      arrow.strokeTriangle(12, 0, -7, -7, -7, 7);

      const label = this.scene.add
        .text(0, 18, '', {
          fontFamily: 'Inter Variable, Inter, system-ui, sans-serif',
          fontSize: '10.5px',
          fontStyle: '700',
          color: '#fef08a',
          backgroundColor: 'rgba(24, 16, 48, 0.92)',
          padding: { x: 7, y: 3 },
          resolution: 2,
        })
        .setOrigin(0.5, 0);

      this.pointerArrow = arrow;
      this.pointerLabel = label;
      this.offscreenPointer = this.scene.add
        .container(0, 0, [arrow, label])
        .setScrollFactor(0)
        .setDepth(2500);
    }

    const centerWorldX = vw.x + vw.width / 2;
    const centerWorldY = vw.y + vw.height / 2;
    const dx = this.curX - centerWorldX;
    const dy = this.curY - centerWorldY;
    const angle = Math.atan2(dy, dx);
    const distMeters = Math.max(1, Math.round(Math.hypot(dx, dy) / 16));

    const page = viewOf(this.scene);
    const padX = Math.min(118, page.width * 0.24);
    const padTop = 76;
    const padBottom = 104;
    const halfW = Math.max(40, page.width / 2 - padX);
    const halfH = Math.max(40, (page.height - padTop - padBottom) / 2);
    const midY = padTop + halfH;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const scaleX = Math.abs(cosA) > 0.001 ? halfW / Math.abs(cosA) : Infinity;
    const scaleY = Math.abs(sinA) > 0.001 ? halfH / Math.abs(sinA) : Infinity;
    const edgeDist = Math.min(scaleX, scaleY);

    const screenX = Math.round(page.width / 2 + cosA * edgeDist);
    const screenY = Math.round(midY + sinA * edgeDist);

    const at = onPage(this.scene, screenX, screenY);
    this.offscreenPointer.setVisible(true).setPosition(at.x, at.y).setScale(at.scale);
    if (this.pointerArrow) {
      const pulse = reduced ? 1 : 1 + Math.sin(time * 0.0065) * 0.09;
      this.pointerArrow.setRotation(angle).setScale(pulse);
    }
    if (this.pointerLabel) {
      const labelText =
        nearbyAnglers > 1
          ? `👑 CÁ THẦN · ${nearbyAnglers} cần thủ · ${distMeters}m`
          : exhaustPct > 0
            ? `👑 ${boss.speciesName} -${exhaustPct}% · ${distMeters}m`
            : `👑 CÁ THẦN · ${distMeters}m`;
      if (this.pointerLabel.text !== labelText) {
        this.pointerLabel.setText(labelText);
      }
      // Flip label above arrow when near the bottom viewport edge
      this.pointerLabel.setY(screenY > page.height - 132 ? -32 : 14);
    }
  }

  update(boss: RoomMythicBossSnapshot | undefined, time: number, delta: number) {
    const reduced = useUi.getState().reducedMotion;
    const dtScale = Math.min(3, Math.max(0.1, (delta || 16.6667) / 16.6667));

    // Update existing wake ripples in-place (zero per-frame array allocation, frame-rate independent)
    for (let i = this.wakeRipples.length - 1; i >= 0; i--) {
      const r = this.wakeRipples[i]!;
      r.scale += 0.022 * dtScale;
      r.alpha -= 0.016 * dtScale;
      if (r.alpha <= 0) {
        r.circle.destroy();
        const last = this.wakeRipples.pop()!;
        if (i < this.wakeRipples.length) this.wakeRipples[i] = last;
      } else {
        r.circle.setScale(r.scale);
        r.circle.setAlpha(r.alpha);
      }
    }

    if (!boss || !boss.eventId) {
      if (this.initialized) {
        this.clearBossOnly();
      }
      return;
    }

    if (!this.shadowGraphics) {
      this.shadowGraphics = this.scene.add.graphics().setDepth(-8).setVisible(true);
      const m = createWaterSurfaceMask(this.scene);
      this.mask = m.mask;
      this.maskGraphics = m.maskGraphics;
      if (this.mask) this.shadowGraphics.setMask(this.mask);
    }

    if (!this.badge) {
      this.badge = this.scene.add
        .text(boss.x, boss.y - 36, '', {
          fontFamily: 'Inter Variable, Inter, system-ui, sans-serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#fde047',
          backgroundColor: 'rgba(18, 16, 36, 0.9)',
          padding: { x: 8, y: 3 },
          resolution: 2,
        })
        .setOrigin(0.5, 1)
        .setDepth(2400);
    }
    if (!this.badgeBar) {
      this.badgeBar = this.scene.add.graphics().setDepth(2399);
    }

    if (!this.initialized || this.lastEventId !== boss.eventId) {
      this.curX = boss.x;
      this.curY = boss.y;
      this.curAngle = boss.angle;
      this.lastEventId = boss.eventId;
      this.initialized = true;
      this.lastAnglerScanAt = -Infinity;
      this.hadBadgeBar = false;
      this.lastBadgeBarKey = '';
    } else {
      const lerp = Math.min(1, (delta / 1000) * 8);
      this.curX += (boss.x - this.curX) * lerp;
      this.curY += (boss.y - this.curY) * lerp;
      let da = ((boss.angle - this.curAngle + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (da < -Math.PI) da += Math.PI * 2;
      this.curAngle += da * lerp;
    }

    const isHooked = boss.mode === 'hooked' || boss.mode === 'biting';
    const isStalking = boss.mode === 'stalking';
    // Throttle angler proximity scan to 2Hz (500ms)
    if (time - this.lastAnglerScanAt >= 500) {
      this.lastAnglerScanAt = time;
      this.cachedNearbyAnglers = this.countNearbyAnglers(isHooked);
    }
    const nearbyAnglers = isHooked ? Math.max(1, this.cachedNearbyAnglers) : this.cachedNearbyAnglers;
    const exhaustPct = Math.min(80, Math.max(0, (boss.exhaustionStacks ?? 0) * 8));

    // Frustum-cull boss shadow/badge redraws when completely off-camera!
    const cam = this.scene.cameras?.main;
    let bossOnCamera = true;
    if (cam && cam.worldView.width > 0) {
      const vw = cam.worldView;
      const margin = Math.max(140, boss.lengthPx);
      bossOnCamera =
        this.curX >= vw.x - margin &&
        this.curX <= vw.x + vw.width + margin &&
        this.curY >= vw.y - margin &&
        this.curY <= vw.y + vw.height + margin;
    }

    if (bossOnCamera) {
      if (!this.shadowGraphics.visible) this.shadowGraphics.setVisible(true);
      if (!this.badge.visible) this.badge.setVisible(true);
      if (!this.badgeBar.visible) this.badgeBar.setVisible(true);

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

      this.shadowGraphics.clear();
      this.drawCoopWhirlpoolRing(this.shadowGraphics, boss, time, isHooked, nearbyAnglers, reduced);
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
          ? nearbyAnglers > 1
            ? `⚡ ${boss.hookedByName} đang đấu · Mệt -${exhaustPct}% · ${nearbyAnglers} cần thủ`
            : exhaustPct > 0
              ? `⚡ Đang đấu cần với ${boss.hookedByName} · Mệt -${exhaustPct}%`
              : `⚡ Đang đấu cần với ${boss.hookedByName}!`
          : nearbyAnglers > 1
            ? `👑 CÁ THẦN · Mệt -${exhaustPct}% · ${nearbyAnglers} cần thủ quanh đây`
            : exhaustPct > 0
              ? `👑 CÁ THẦN: ${boss.speciesName} · Mệt -${exhaustPct}%`
              : `👑 CÁ THẦN: ${boss.speciesName}`;
      if (this.badge.text !== statusTag) {
        this.badge.setText(statusTag);
      }
      const badgeY = this.curY - Math.max(30, boss.widthPx * 0.46);
      this.badge.setPosition(this.curX, badgeY);

      // Sleek exhaustion progress bar right under the co-op boss banner (dirty-checked!)
      if (exhaustPct > 0 || nearbyAnglers > 1) {
        const barW = 116;
        const barH = 5;
        const bx = Math.round(this.curX - barW / 2);
        const by = Math.round(badgeY + 2);
        const barKey = `${bx}:${by}:${exhaustPct}`;
        if (!this.hadBadgeBar || barKey !== this.lastBadgeBarKey) {
          this.hadBadgeBar = true;
          this.lastBadgeBarKey = barKey;
          this.badgeBar.clear();
          const ratio = Math.min(1, exhaustPct / 80);
          this.badgeBar.fillStyle(0x0f172a, 0.88);
          this.badgeBar.fillRoundedRect(bx, by, barW, barH, 2.5);
          if (ratio > 0) {
            this.badgeBar.fillStyle(0xe879f9, 0.92);
            this.badgeBar.fillRoundedRect(bx + 1, by + 1, Math.max(4, (barW - 2) * ratio), barH - 2, 2);
            this.badgeBar.fillStyle(0xfde047, 0.85);
            this.badgeBar.fillRoundedRect(bx + 1, by + 1, Math.max(3, (barW - 2) * ratio), 1.5, 1);
          }
          this.badgeBar.lineStyle(1, 0xc084fc, 0.72);
          this.badgeBar.strokeRoundedRect(bx, by, barW, barH, 2.5);
        }
      } else if (this.hadBadgeBar) {
        this.badgeBar.clear();
        this.hadBadgeBar = false;
        this.lastBadgeBarKey = '';
      }

      if (!reduced && time - this.lastRippleAt > (isHooked ? 260 : 900)) {
        this.lastRippleAt = time;
        const c = this.scene.add
          .circle(this.curX, this.curY, Math.max(16, boss.widthPx * 0.25), 0xffffff, 0)
          .setDepth(-9);
        c.setStrokeStyle(1.4, boss.hasEternalRings ? 0xe879f9 : 0xfde047, 0.65);
        this.wakeRipples.push({ circle: c, alpha: 0.75, scale: 1 });
      }
    } else {
      if (this.shadowGraphics.visible) this.shadowGraphics.setVisible(false);
      if (this.badge.visible) this.badge.setVisible(false);
      if (this.badgeBar.visible) this.badgeBar.setVisible(false);
    }

    this.updateOffscreenPointer(boss, time, nearbyAnglers, exhaustPct, reduced);
  }

  private clearBossOnly() {
    this.initialized = false;
    this.lastEventId = '';
    this.lastAnglerScanAt = -Infinity;
    this.cachedNearbyAnglers = 0;
    this.hadBadgeBar = false;
    this.lastBadgeBarKey = '';
    this.shadowGraphics?.clear().setVisible(false);
    this.badge?.setVisible(false);
    this.badge?.destroy();
    this.badge = null;
    this.badgeBar?.destroy();
    this.badgeBar = null;
    this.offscreenPointer?.destroy(true);
    this.offscreenPointer = null;
    this.pointerArrow = null;
    this.pointerLabel = null;
  }

  destroy() {
    this.clearBossOnly();
    if (this.shadowGraphics) {
      this.shadowGraphics.clearMask(false);
      this.shadowGraphics.destroy();
      this.shadowGraphics = null;
    }
    this.mask = null;
    this.maskGraphics = null;
    this.wakeRipples.forEach((r) => r.circle.destroy());
    this.wakeRipples = [];
  }
}
