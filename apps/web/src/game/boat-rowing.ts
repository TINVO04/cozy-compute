import { SKIN_TONES, TOP_COLORS } from '@cozy/game-data';
import Phaser from 'phaser';
import { boatOarType, type BoatOarType } from '../art/boat';
import { lpcSquatFrameIndex } from '../art/lpc-avatar';
import { useUi } from '../lib/store';
import type { Avatar } from './players';

const PADDLE_TEX_KEY = 'tex:boat-paddle-double';
const OAR_TEX_KEY = 'tex:boat-oar-wood';

/**
 * Rowing rig anatomy in **rowing-container pixels**. The rig is parked on the avatar sprite's
 * origin (`sprite.x` / `sprite.y`), and that sprite keeps Phaser's default centre origin, so these
 * offsets are measured from the middle of the avatar frame rather than from the feet.
 */
export interface RowerRig {
  /** Shoulder line both sleeves reach out from. */
  shoulderY: number;
  /** Half-distance between the two shoulders. */
  shoulderX: number;
  /** Height of the shaft resting across the lap. */
  lapY: number;
  /** Sleeve thickness. */
  sleeveWidth: number;
  /** Drawn hand radius. */
  handRadius: number;
  /** How far along the shaft each hand grips. */
  gripReach: number;
}

/**
 * Hand/arm anchors per renderer. Measured from a live render of both avatars (see
 * `output/anatomy-probe-checker2.mjs`): the chibi crown sits at container y ≈ -46 with the shoulders
 * at ≈ -24 and the lap at ≈ -12; the taller LPC crown sits at ≈ -60 with the shoulders at ≈ -32 and
 * the lap at ≈ -12. `baseSpriteY` is `-feetOffset / 2 - 3`, so a chibi rig origin is its chest and an
 * LPC rig origin sits just above the hips. Both hands then land on the shaft instead of on the face.
 */
export function rowerRig(isLpc: boolean): RowerRig {
  return isLpc
    ? { shoulderY: 11, shoulderX: 8, lapY: 30, sleeveWidth: 3.4, handRadius: 2.6, gripReach: 6 }
    : { shoulderY: 4, shoulderX: 6.5, lapY: 15, sleeveWidth: 3, handRadius: 2.2, gripReach: 6 };
}

/** Half-height of an avatar frame: the rig's origin sits on it (`sprite.y = -feetOffset / 2 - 3`). */
export function rigOriginY(feetOffset: number): number {
  return -feetOffset / 2 - 3;
}

/**
 * Task 43 — the procedural sleeve + hand circles are a chibi-only fallback.
 *
 * The LPC pack already paints its own arms and closed hands in the seated rowing frame, so stamping
 * our vector sleeves over it produced phantom limbs (two sets of arms) chasing the loom. For LPC we
 * draw only the paddle/oars and let the stock frames hold them.
 */
export function rowerArmsVisible(isLpc: boolean): boolean {
  return !isLpc;
}

/** A drawn hand: where it closes on the loom, and which shoulder feeds it. */
export interface RowerGrip {
  x: number;
  y: number;
  /** -1 = left shoulder, +1 = right shoulder. */
  side: number;
}

/**
 * The two points where the hands close on the double-blade paddle shaft. The shaft rotates under
 * them during a stroke, so the shoulders are assigned by screen order: otherwise a sleeve crosses
 * the whole body to reach the hand that happens to be on the far side of the stroke angle.
 */
export function rowerGripPlan(px: number, py: number, angle: number, rig: RowerRig): RowerGrip[] {
  const dx = Math.cos(angle) * rig.gripReach;
  const dy = Math.sin(angle) * rig.gripReach;
  const fore = { x: px - dx, y: py - dy };
  const aft = { x: px + dx, y: py + dy };
  const left = fore.x <= aft.x ? fore : aft;
  const right = left === fore ? aft : fore;
  return [
    { ...left, side: -1 },
    { ...right, side: 1 },
  ];
}

/** An oar sprite, whose origin (0.35) is pinned to the brass oarlock collar. */
export interface OarPose {
  x: number;
  y: number;
  rotation: number;
  scaleX?: number;
}

/** Distance from the oarlock collar back to the middle of the wooden handle in the oar texture. */
export const OAR_HANDLE_REACH = 10;

/** Bow/stern oarlock offset: either side of the hull. */
export const SAMPAN_OARLOCK_X = 16;

/** Where a hand closes on one oar: back along the loom from the oarlock pivot to the handle. */
export function oarGripPoint(oar: OarPose, handleReach = OAR_HANDLE_REACH): { x: number; y: number } {
  const reach = handleReach * (oar.scaleX ?? 1);
  return {
    x: oar.x - Math.cos(oar.rotation) * reach,
    y: oar.y - Math.sin(oar.rotation) * reach,
  };
}

/**
 * Oarlock pivots for the sampan's two wooden oars. `angle` rocks each loom about its collar, so the
 * resting pose is simply the stroke parked at a small angle.
 *
 * In the bow/stern view the two oars sit either side of the hull and the port loom is turned about
 * (π): that sends its blade out into the water and its handle inboard into the waiting hand, instead
 * of the blade crossing the boat and the grip stranding the sleeve out past the gunwale.
 *
 * In the side view both looms run forward past the gunwale with the blades trailing aft, so the rig
 * mirrors when the rower faces the other way — each loom turns about (π) and the near/far oarlocks
 * swap. Without that the hands would be reaching backwards over the stern.
 */
export function sampanOarPose(opts: { side: boolean; isLeft: boolean; lapY: number; angle: number }): {
  port: OarPose;
  starboard: OarPose;
} {
  const { side, isLeft, lapY, angle } = opts;
  if (!side) {
    return {
      port: { x: -SAMPAN_OARLOCK_X, y: lapY, rotation: Math.PI - angle },
      starboard: { x: SAMPAN_OARLOCK_X, y: lapY, rotation: angle },
    };
  }
  const facing = isLeft ? -1 : 1;
  const turn = isLeft ? 0 : Math.PI;
  return {
    port: { x: facing * -2, y: lapY - 3, rotation: turn - facing * angle },
    starboard: { x: facing * 2, y: lapY + 3, rotation: turn - facing * (angle + 0.1) },
  };
}

/**
 * Sprite frame for a rowing avatar. The LPC pack is a 13-column 64x80 atlas: a chibi frame index
 * slices an arbitrary pose out of it, so LPC pin their atlas' seated squat column and let the drawn
 * arms carry the reach instead.
 */
export function rowerFrame(lpc: boolean, dir: number, reachFrame: number): number {
  return lpc ? lpcSquatFrameIndex(dir) : dir * 3 + reachFrame;
}

/** Ensures pixel-art double kayak paddle texture */
function ensurePaddleTexture(scene: Phaser.Scene): string {
  if (scene.textures.exists(PADDLE_TEX_KEY)) return PADDLE_TEX_KEY;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 16;
  const ctx = canvas.getContext('2d');
  if (!ctx) return PADDLE_TEX_KEY;
  ctx.imageSmoothingEnabled = false;

  const len = 50;
  const cx = 32;
  const cy = 8;
  const half = len / 2;

  // Central carbon shaft
  ctx.fillStyle = '#18181b';
  ctx.fillRect(cx - half, cy - 1, len, 3);
  ctx.fillStyle = '#52525b';
  ctx.fillRect(cx - half, cy - 1, len, 1);
  ctx.fillStyle = '#09090b';
  ctx.fillRect(cx - half, cy + 1, len, 1);

  // Left blade
  const bladeW = 10;
  ctx.fillStyle = '#09090b';
  ctx.fillRect(cx - half - bladeW, cy - 3, bladeW, 7);
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(cx - half - bladeW + 1, cy - 2, bladeW - 2, 5);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(cx - half - bladeW + 2, cy - 1, bladeW - 4, 3);
  ctx.fillStyle = '#bae6fd';
  ctx.fillRect(cx - half - bladeW + 3, cy, bladeW - 5, 1);

  // Right blade
  ctx.fillStyle = '#09090b';
  ctx.fillRect(cx + half, cy - 3, bladeW, 7);
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(cx + half + 1, cy - 2, bladeW - 2, 5);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(cx + half + 2, cy - 1, bladeW - 4, 3);
  ctx.fillStyle = '#bae6fd';
  ctx.fillRect(cx + half + 3, cy, bladeW - 5, 1);

  scene.textures.addCanvas(PADDLE_TEX_KEY, canvas);
  return PADDLE_TEX_KEY;
}

/** Ensures pixel-art wooden oar texture for sampan */
function ensureOarTexture(scene: Phaser.Scene): string {
  if (scene.textures.exists(OAR_TEX_KEY)) return OAR_TEX_KEY;
  const canvas = document.createElement('canvas');
  canvas.width = 44;
  canvas.height = 12;
  const ctx = canvas.getContext('2d');
  if (!ctx) return OAR_TEX_KEY;
  ctx.imageSmoothingEnabled = false;

  const cy = 6;
  // Handle (grip)
  ctx.fillStyle = '#451a03';
  ctx.fillRect(2, cy - 1, 6, 3);

  // Wooden loom & shaft
  ctx.fillStyle = '#78350f';
  ctx.fillRect(8, cy - 1, 24, 3);
  ctx.fillStyle = '#d97706';
  ctx.fillRect(8, cy - 1, 24, 1);

  // Brass oarlock collar
  ctx.fillStyle = '#facc15';
  ctx.fillRect(16, cy - 2, 3, 5);
  ctx.fillStyle = '#ca8a04';
  ctx.fillRect(17, cy - 2, 1, 5);

  // Flared spoon blade
  ctx.fillStyle = '#451a03';
  ctx.fillRect(32, cy - 3, 11, 7);
  ctx.fillStyle = '#92400e';
  ctx.fillRect(33, cy - 2, 9, 5);
  ctx.fillStyle = '#b45309';
  ctx.fillRect(34, cy - 1, 7, 3);
  ctx.fillStyle = '#fde68a';
  ctx.fillRect(36, cy, 4, 1);

  scene.textures.addCanvas(OAR_TEX_KEY, canvas);
  return OAR_TEX_KEY;
}

export class BoatRowingController {
  private container: Phaser.GameObjects.Container;
  private paddleSprite: Phaser.GameObjects.Image | null = null;
  private leftOarSprite: Phaser.GameObjects.Image | null = null;
  private rightOarSprite: Phaser.GameObjects.Image | null = null;
  private armsGraphics: Phaser.GameObjects.Graphics;
  private splashTimer = 0;
  private currentOarType: BoatOarType = 'none';
  private strokePhase = 0;
  private lastSkinHex = '';
  private cachedSkinColor = 0xf1c27d;
  private lastShirtHex = '';
  private cachedShirtColor = 0x3b82f6;
  private lastPoseKey = '';
  private hadArmsGraphics = false;

  constructor(
    private scene: Phaser.Scene,
    private avatar: Avatar,
  ) {
    this.container = scene.add.container(0, 0);
    this.armsGraphics = scene.add.graphics();
    this.container.add(this.armsGraphics);
    // Add above avatar sprite so hands and paddle are held naturally in front of body
    this.avatar.container.add(this.container);
  }

  private initVisuals(type: BoatOarType) {
    if (this.currentOarType === type) return;
    this.currentOarType = type;

    this.paddleSprite?.destroy();
    this.leftOarSprite?.destroy();
    this.rightOarSprite?.destroy();
    this.paddleSprite = null;
    this.leftOarSprite = null;
    this.rightOarSprite = null;
    this.armsGraphics.clear();
    this.hadArmsGraphics = false;
    this.lastPoseKey = '';

    if (type === 'kayak_double') {
      const tex = ensurePaddleTexture(this.scene);
      this.paddleSprite = this.scene.add.image(0, 0, tex).setOrigin(0.5, 0.5);
      this.container.add(this.paddleSprite);
    } else if (type === 'sampan_oars') {
      const tex = ensureOarTexture(this.scene);
      this.leftOarSprite = this.scene.add.image(0, 0, tex).setOrigin(0.35, 0.5);
      this.rightOarSprite = this.scene.add.image(0, 0, tex).setOrigin(0.35, 0.5);
      this.container.add([this.leftOarSprite, this.rightOarSprite]);
    }
    // Sleeves and hands are drawn on top of the shaft so the grip reads as a closed hand around the
    // loom instead of a hand hidden behind it.
    this.container.bringToTop(this.armsGraphics);
  }

  update(
    time: number,
    dtMs: number,
    isMoving: boolean,
    dir: number,
    boatId: string,
    seatY: number,
    pose: { heave: number; roll: number },
  ) {
    const oarType = boatOarType(boatId);
    if (oarType === 'none') {
      this.hide();
      return;
    }

    this.container.setVisible(true);
    this.initVisuals(oarType);

    const ui = useUi.getState();
    const reducedMotion = ui.reducedMotion;
    const isPerf = ui.graphicsQuality === 'performance';
    const skinHex = SKIN_TONES[this.avatar.appearance.skin] ?? SKIN_TONES[1]!;
    if (skinHex !== this.lastSkinHex) {
      this.lastSkinHex = skinHex;
      this.cachedSkinColor = Phaser.Display.Color.HexStringToColor(skinHex).color;
    }
    const skinColor = this.cachedSkinColor;
    const shirtHex =
      this.avatar.appearance.top?.split(':')[1] ??
      TOP_COLORS[this.avatar.appearance.baseTop] ??
      TOP_COLORS[0]!;
    if (shirtHex !== this.lastShirtHex) {
      this.lastShirtHex = shirtHex;
      this.cachedShirtColor = Phaser.Display.Color.HexStringToColor(shirtHex).color;
    }
    const shirtColor = this.cachedShirtColor;

    const side = dir === 1 || dir === 2;
    const isLeft = dir === 1;
    const isLpc = Boolean(this.avatar.appearance.lpc);
    const rig = rowerRig(isLpc);
    // Task 43: LPC holds the loom with its own stock arms; only chibi needs the drawn sleeves.
    const drawArms = rowerArmsVisible(isLpc);

    // Anchor the rowing gear on the avatar sprite's own origin (its frame centre), so the rig rides
    // the boat seat offset and the stroke lean with the body instead of floating beside it.
    const torsoX = this.avatar.sprite.x;
    const torsoY = this.avatar.sprite.y;
    this.container.setPosition(torsoX, torsoY);
    this.container.setRotation(this.avatar.sprite.rotation);

    if (oarType === 'kayak_double' && this.paddleSprite) {
      this.updateKayakPaddle(
        time,
        dtMs,
        isMoving,
        dir,
        side,
        isLeft,
        skinColor,
        shirtColor,
        reducedMotion,
        isPerf,
        pose,
        rig,
        drawArms,
      );
    } else if (oarType === 'sampan_oars' && this.leftOarSprite && this.rightOarSprite) {
      this.updateSampanOars(
        time,
        dtMs,
        isMoving,
        dir,
        side,
        isLeft,
        skinColor,
        shirtColor,
        reducedMotion,
        isPerf,
        pose,
        rig,
        drawArms,
      );
    }
  }

  private updateKayakPaddle(
    time: number,
    dtMs: number,
    isMoving: boolean,
    dir: number,
    side: boolean,
    isLeft: boolean,
    skinColor: number,
    shirtColor: number,
    reducedMotion: boolean,
    isPerf: boolean,
    pose: { heave: number; roll: number },
    rig: RowerRig,
    drawArms: boolean,
  ) {
    const paddle = this.paddleSprite!;

    if (!isMoving || reducedMotion) {
      // Idle: both hands hold the shaft across the lap. Dirty-checked, so a parked kayak costs nothing.
      const idleAngle = side ? (isLeft ? -0.22 : 0.22) : 0.05;
      const idleBob = reducedMotion || isPerf ? 0 : Math.round(Math.sin(time * 0.003) * 0.8 * 2) / 2;
      const py = rig.lapY + idleBob;
      const px = side ? (isLeft ? -2 : 2) : 0;
      const poseKey = `kayak_idle:${px}:${py}:${idleAngle}:${skinColor}:${shirtColor}`;
      if (poseKey === this.lastPoseKey) return;
      this.lastPoseKey = poseKey;

      paddle.setPosition(px, py).setRotation(idleAngle).setScale(1.1);
      this.armsGraphics.clear();
      this.hadArmsGraphics = drawArms;
      // Chibi only: the LPC seated frame has its own arms.
      if (drawArms) this.drawRowerHands(px, py, idleAngle, rig, skinColor, shirtColor);
      return;
    }

    this.lastPoseKey = '';
    this.armsGraphics.clear();
    this.hadArmsGraphics = true;

    // Active Kayak Paddling Cycle (720ms per cycle)
    const cycleMs = 720;
    this.strokePhase = (time % cycleMs) / cycleMs; // 0..1
    const p = this.strokePhase;
    const isFirstStroke = p < 0.5;
    const strokeP = isFirstStroke ? p / 0.5 : (p - 0.5) / 0.5; // 0..1 within current stroke

    // Alternating left and right paddle blade strokes
    // Blade reaches forward, dips into water, pulls back with power
    const sweep = Math.sin(strokeP * Math.PI);
    const tiltDirection = isFirstStroke ? -1 : 1;
    const baseAngle = side ? (isLeft ? -0.15 : 0.15) : 0;
    const strokeAngle = baseAngle + tiltDirection * (0.38 * sweep);
    const strokeForeAft = Math.cos(strokeP * Math.PI) * (side ? 4 : 2);
    const strokeDip = Math.sin(strokeP * Math.PI) * 2.8;

    const px = side ? (isLeft ? -2 - strokeForeAft : 2 + strokeForeAft) : 0;
    // The shaft lifts just off the lap as the stroke reaches forward, then rides back down.
    const py = rig.lapY - 2 + strokeDip;
    paddle.setPosition(px, py).setRotation(strokeAngle).setScale(1.15);

    // Dynamic body lean into the stroke
    const bodyLean = tiltDirection * sweep * 0.07;
    this.avatar.sprite.setRotation(pose.roll + bodyLean);

    // Alternate character reach frames during the stroke; LPC never take a chibi frame index.
    this.avatar.sprite.setFrame(
      rowerFrame(Boolean(this.avatar.appearance.lpc), this.avatar.dir, isFirstStroke ? 1 : 2),
    );

    // Draw active rower arms pulling the paddle (chibi only — never over an LPC body).
    if (drawArms) this.drawRowerHands(px, py, strokeAngle, rig, skinColor, shirtColor);

    // Spawn water droplet splash and foam ripples when blade enters water
    this.splashTimer += dtMs;
    const splashCooldown = isPerf ? 280 : 140;
    if (sweep > 0.65 && this.splashTimer >= splashCooldown) {
      this.splashTimer = 0;
      const tipDistance = 26;
      const dipDir = isFirstStroke ? -1 : 1;
      const bladeWorldX = this.avatar.container.x + paddle.x + Math.cos(strokeAngle) * (tipDistance * dipDir);
      const bladeWorldY =
        this.avatar.container.y + paddle.y + Math.sin(strokeAngle) * (tipDistance * dipDir) + 8;
      this.spawnOarSplash(bladeWorldX, bladeWorldY, isPerf);
    }
  }

  private updateSampanOars(
    time: number,
    dtMs: number,
    isMoving: boolean,
    dir: number,
    side: boolean,
    isLeft: boolean,
    skinColor: number,
    shirtColor: number,
    reducedMotion: boolean,
    isPerf: boolean,
    pose: { heave: number; roll: number },
    rig: RowerRig,
    drawArms: boolean,
  ) {
    // Resting the looms across the lap puts the handles inside both hands, exactly like the kayak.
    if (!isMoving || reducedMotion) {
      const poseKey = `sampan_idle:${side ? 1 : 0}:${isLeft ? 1 : 0}:${rig.lapY}:${skinColor}:${shirtColor}`;
      if (poseKey === this.lastPoseKey) return;
      this.lastPoseKey = poseKey;
      this.armsGraphics.clear();
      this.hadArmsGraphics = drawArms;
      this.placeOars(sampanOarPose({ side, isLeft, lapY: rig.lapY, angle: 0.25 }));
      if (drawArms) this.drawOarHands(rig, skinColor, shirtColor);
      return;
    }

    this.lastPoseKey = '';
    if (this.hadArmsGraphics || drawArms) this.armsGraphics.clear();
    this.hadArmsGraphics = drawArms;

    // Classic Sculling / Dual-Oar Row Cycle (800ms per cycle)
    const cycleMs = 800;
    const p = (time % cycleMs) / cycleMs;
    const isDrive = p < 0.65; // Power stroke (drive) vs recovery
    const strokeP = isDrive ? p / 0.65 : (p - 0.65) / 0.35;

    // Power drive: oars pivot backward firmly; Recovery: lift and swing forward
    const driveAngle = isDrive
      ? Phaser.Math.Linear(-0.45, 0.45, strokeP)
      : Phaser.Math.Linear(0.45, -0.45, strokeP);

    this.placeOars(sampanOarPose({ side, isLeft, lapY: rig.lapY - 2, angle: driveAngle }));

    // Rower leans back during drive, leans forward during recovery
    const leanAngle = isDrive ? 0.08 : -0.06;
    this.avatar.sprite.setRotation(pose.roll + leanAngle);
    // LPC must never take a chibi frame index (see `rowerFrame`).
    this.avatar.sprite.setFrame(
      rowerFrame(Boolean(this.avatar.appearance.lpc), this.avatar.dir, isDrive ? 1 : 0),
    );
    if (drawArms) this.drawOarHands(rig, skinColor, shirtColor);

    // Water splashes when oars catch water during drive
    this.splashTimer += dtMs;
    const splashCooldown = isPerf ? 360 : 180;
    if (isDrive && strokeP > 0.2 && strokeP < 0.7 && this.splashTimer >= splashCooldown) {
      this.splashTimer = 0;
      this.spawnOarSplash(this.avatar.container.x - 20, this.avatar.container.y + 6, isPerf);
      if (!isPerf) {
        this.spawnOarSplash(this.avatar.container.x + 20, this.avatar.container.y + 6, isPerf);
      }
    }
  }

  /** Push a computed oarlock pose onto the two oar sprites. */
  private placeOars(pose: { port: OarPose; starboard: OarPose }) {
    this.leftOarSprite?.setPosition(pose.port.x, pose.port.y).setRotation(pose.port.rotation);
    this.rightOarSprite?.setPosition(pose.starboard.x, pose.starboard.y).setRotation(pose.starboard.rotation);
  }

  private drawRowerHands(
    px: number,
    py: number,
    angle: number,
    rig: RowerRig,
    skinColor: number,
    shirtColor: number,
  ) {
    // Both hands sit on the shaft, one either side of its centre, each fed by the nearer shoulder.
    for (const grip of rowerGripPlan(px, py, angle, rig)) {
      this.drawArm(grip, grip.side, rig, skinColor, shirtColor);
    }
  }

  /**
   * Both hands gripping the wooden oars: one sleeve per loom, drawn from the shoulder line out to
   * whichever grip point that oar currently presents.
   */
  private drawOarHands(rig: RowerRig, skinColor: number, shirtColor: number) {
    for (const oar of [this.leftOarSprite, this.rightOarSprite]) {
      if (!oar) continue;
      const grip = oarGripPoint(oar);
      this.drawArm(grip, grip.x >= 0 ? 1 : -1, rig, skinColor, shirtColor);
    }
  }

  /** One sleeve plus its closed hand, anchored to the shoulder on `side` (-1 left, +1 right). */
  private drawArm(
    grip: { x: number; y: number },
    side: number,
    rig: RowerRig,
    skinColor: number,
    shirtColor: number,
  ) {
    const g = this.armsGraphics;
    const shoulder = { x: side * rig.shoulderX, y: rig.shoulderY };

    g.lineStyle(rig.sleeveWidth, shirtColor, 0.95);
    g.lineBetween(shoulder.x, shoulder.y, grip.x, grip.y);
    // Cuff: a slightly darker band where the sleeve meets the wrist.
    g.lineStyle(rig.sleeveWidth + 0.6, shirtColor, 0.55);
    g.lineBetween(
      shoulder.x + (grip.x - shoulder.x) * 0.78,
      shoulder.y + (grip.y - shoulder.y) * 0.78,
      grip.x,
      grip.y,
    );

    g.fillStyle(skinColor, 1);
    g.fillCircle(grip.x, grip.y, rig.handRadius);
  }

  private spawnOarSplash(x: number, y: number, isPerf = false) {
    // Fixed depth (-8) prevents triggering Phaser full-scene depthSort() on every oar splash!
    const ripple = this.scene.add.ellipse(x, y, 6, 3, 0xffffff, 0.6);
    ripple.setDepth(-8);
    this.scene.tweens.add({
      targets: ripple,
      scaleX: 2.5,
      scaleY: 2.2,
      alpha: 0,
      duration: 350,
      ease: 'Quad.easeOut',
      onComplete: () => ripple.destroy(),
    });

    // Upward translucent water droplets (reduced density under performance mode)
    const dropCount = isPerf ? 1 : 2;
    for (let i = 0; i < dropCount; i++) {
      const drop = this.scene.add.circle(x + (Math.random() * 8 - 4), y - 2, 1.2, 0xbae6fd, 0.8);
      drop.setDepth(-8);
      this.scene.tweens.add({
        targets: drop,
        y: drop.y - 6 - Math.random() * 4,
        x: drop.x + (Math.random() * 6 - 3),
        alpha: 0,
        duration: 280,
        ease: 'Cubic.easeOut',
        onComplete: () => drop.destroy(),
      });
    }
  }

  hide() {
    this.container.setVisible(false);
    this.paddleSprite?.destroy();
    this.leftOarSprite?.destroy();
    this.rightOarSprite?.destroy();
    this.paddleSprite = null;
    this.leftOarSprite = null;
    this.rightOarSprite = null;
    if (this.hadArmsGraphics) {
      this.armsGraphics.clear();
      this.hadArmsGraphics = false;
    }
    this.lastPoseKey = '';
    this.currentOarType = 'none';
  }

  destroy() {
    this.hide();
    this.container.destroy();
  }
}
