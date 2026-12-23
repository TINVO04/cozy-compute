import Phaser from 'phaser';
import { boatOarType, type BoatOarType } from '../art/boat';
import { useUi } from '../lib/store';
import type { Avatar } from './players';

const PADDLE_TEX_KEY = 'tex:boat-paddle-double';
const OAR_TEX_KEY = 'tex:boat-oar-wood';

/** Height of the shaft across the lap, from the sprite's anchor. */
const LAP_Y = 32;

/** An oar sprite, whose origin (0.35) is pinned to the brass oarlock collar. */
export interface OarPose {
  x: number;
  y: number;
  rotation: number;
  scaleX?: number;
}

/** Bow/stern oarlock offset: either side of the hull. */
export const SAMPAN_OARLOCK_X = 16;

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
  private splashTimer = 0;
  private currentOarType: BoatOarType = 'none';
  private strokePhase = 0;
  private lastPoseKey = '';

  constructor(
    private scene: Phaser.Scene,
    private avatar: Avatar,
  ) {
    this.container = scene.add.container(0, 0);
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
    const side = dir === 1 || dir === 2;
    const isLeft = dir === 1;
    // Anchor the rowing gear on the avatar sprite's own origin (its frame centre), so the rig rides
    // the boat seat offset and the stroke lean with the body instead of floating beside it.
    const torsoX = this.avatar.sprite.x;
    const torsoY = this.avatar.sprite.y;
    this.container.setPosition(torsoX, torsoY);
    this.container.setRotation(this.avatar.sprite.rotation);

    if (oarType === 'kayak_double' && this.paddleSprite) {
      this.updateKayakPaddle(time, dtMs, isMoving, dir, side, isLeft, reducedMotion, isPerf, pose);
    } else if (oarType === 'sampan_oars' && this.leftOarSprite && this.rightOarSprite) {
      this.updateSampanOars(time, dtMs, isMoving, dir, side, isLeft, reducedMotion, isPerf, pose);
    }
  }

  private updateKayakPaddle(
    time: number,
    dtMs: number,
    isMoving: boolean,
    dir: number,
    side: boolean,
    isLeft: boolean,
    reducedMotion: boolean,
    isPerf: boolean,
    pose: { heave: number; roll: number },
  ) {
    const paddle = this.paddleSprite!;

    if (!isMoving || reducedMotion) {
      // Idle: both hands hold the shaft across the lap. Dirty-checked, so a parked kayak costs nothing.
      const idleAngle = side ? (isLeft ? -0.22 : 0.22) : 0.05;
      const idleBob = reducedMotion || isPerf ? 0 : Math.round(Math.sin(time * 0.003) * 0.8 * 2) / 2;
      const py = LAP_Y + idleBob;
      const px = side ? (isLeft ? -2 : 2) : 0;
      const poseKey = `kayak_idle:${px}:${py}:${idleAngle}`;
      if (poseKey === this.lastPoseKey) return;
      this.lastPoseKey = poseKey;

      paddle.setPosition(px, py).setRotation(idleAngle).setScale(1.1);
      return;
    }

    this.lastPoseKey = '';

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
    const py = LAP_Y - 2 + strokeDip;
    paddle.setPosition(px, py).setRotation(strokeAngle).setScale(1.15);

    // Dynamic body lean into the stroke
    const bodyLean = tiltDirection * sweep * 0.07;
    this.avatar.sprite.setRotation(pose.roll + bodyLean);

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
    reducedMotion: boolean,
    isPerf: boolean,
    pose: { heave: number; roll: number },
  ) {
    // Resting the looms across the lap puts the handles inside both hands, exactly like the kayak.
    if (!isMoving || reducedMotion) {
      const poseKey = `sampan_idle:${side ? 1 : 0}:${isLeft ? 1 : 0}:${LAP_Y}`;
      if (poseKey === this.lastPoseKey) return;
      this.lastPoseKey = poseKey;
      this.placeOars(sampanOarPose({ side, isLeft, lapY: LAP_Y, angle: 0.25 }));
      return;
    }

    this.lastPoseKey = '';

    // Classic Sculling / Dual-Oar Row Cycle (800ms per cycle)
    const cycleMs = 800;
    const p = (time % cycleMs) / cycleMs;
    const isDrive = p < 0.65; // Power stroke (drive) vs recovery
    const strokeP = isDrive ? p / 0.65 : (p - 0.65) / 0.35;

    // Power drive: oars pivot backward firmly; Recovery: lift and swing forward
    const driveAngle = isDrive
      ? Phaser.Math.Linear(-0.45, 0.45, strokeP)
      : Phaser.Math.Linear(0.45, -0.45, strokeP);

    this.placeOars(sampanOarPose({ side, isLeft, lapY: LAP_Y - 2, angle: driveAngle }));

    // Rower leans back during drive, leans forward during recovery
    const leanAngle = isDrive ? 0.08 : -0.06;
    this.avatar.sprite.setRotation(pose.roll + leanAngle);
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
    this.lastPoseKey = '';
    this.currentOarType = 'none';
  }

  destroy() {
    this.hide();
    this.container.destroy();
  }
}
