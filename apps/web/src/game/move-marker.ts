import type Phaser from 'phaser';
import { useUi } from '../lib/store';
import type { Point } from './click-to-move';

type BurstKind = 'click' | 'arrival' | 'blocked';

interface BurstSlot {
  active: boolean;
  kind: BurstKind;
  x: number;
  y: number;
  elapsedMs: number;
  durationMs: number;
}

const BURST_POOL_SIZE = 4;
const COLOR_SHADOW = 0x1b1726;
const COLOR_MINT = 0x4eedca;
const COLOR_GOLD = 0xfef08a;
const COLOR_BLOCKED = 0xfb7185;

function easeOutCubic(t: number): number {
  const inv = 1 - Math.max(0, Math.min(1, t));
  return 1 - inv * inv * inv;
}

/**
 * Renders a clean, lightweight right-click destination marker (basic ground ring
 * + ripple burst), blocked-tile feedback (`✕`), and a directional hold-steering
 * arrow around the character when holding the right mouse button.
 *
 * Uses zero Phaser tweens and zero per-frame allocations.
 */
export class MoveDestinationMarker {
  private beaconGraphics: Phaser.GameObjects.Graphics;
  private overlayGraphics: Phaser.GameObjects.Graphics;

  private activeTarget: Point | null = null;
  private holdArrow: { x: number; y: number; angle: number } | null = null;
  private bursts: BurstSlot[] = [];
  private destroyed = false;
  private hadDrawable = false;
  private lastBeaconDepth = -9999;

  constructor(scene: Phaser.Scene) {
    this.beaconGraphics = scene.add.graphics().setDepth(10);
    this.overlayGraphics = scene.add.graphics().setDepth(4800);

    for (let i = 0; i < BURST_POOL_SIZE; i++) {
      this.bursts.push({
        active: false,
        kind: 'click',
        x: 0,
        y: 0,
        elapsedMs: 0,
        durationMs: 320,
      });
    }
  }

  private spawnBurst(kind: BurstKind, x: number, y: number, durationMs: number): void {
    let slot: BurstSlot | undefined;
    for (let i = 0; i < this.bursts.length; i++) {
      if (!this.bursts[i]!.active) {
        slot = this.bursts[i];
        break;
      }
    }
    if (!slot) {
      let oldest = this.bursts[0]!;
      for (let i = 1; i < this.bursts.length; i++) {
        if (this.bursts[i]!.elapsedMs > oldest.elapsedMs) oldest = this.bursts[i]!;
      }
      slot = oldest;
    }
    slot.active = true;
    slot.kind = kind;
    slot.x = x;
    slot.y = y;
    slot.elapsedMs = 0;
    slot.durationMs = durationMs;
  }

  showTarget(target: Point, _rawTarget?: Point, _adjusted?: boolean, mode: 'click' | 'drag' = 'click'): void {
    if (this.destroyed) return;
    this.activeTarget = { x: target.x, y: target.y };
    this.beaconGraphics.setDepth(Math.max(-1, Math.round(target.y - 1)));
    if (mode === 'click') {
      this.spawnBurst('click', target.x, target.y, 320);
    }
  }

  showBurstOnly(target: Point): void {
    if (this.destroyed) return;
    this.activeTarget = null;
    this.beaconGraphics.setDepth(Math.max(-1, Math.round(target.y - 1)));
    this.spawnBurst('click', target.x, target.y, 320);
  }

  showBlocked(rawTarget: Point): void {
    if (this.destroyed) return;
    this.activeTarget = null;
    this.spawnBurst('blocked', rawTarget.x, rawTarget.y, 400);
  }

  completeArrival(target: Point): void {
    if (this.destroyed) return;
    this.activeTarget = null;
    this.beaconGraphics.setDepth(Math.max(-1, Math.round(target.y - 1)));
    this.spawnBurst('arrival', target.x, target.y, 200);
  }

  clearTarget(): void {
    this.activeTarget = null;
  }

  setHoldArrow(origin: Point, angle: number): void {
    if (this.destroyed) return;
    if (!this.holdArrow) {
      this.holdArrow = { x: origin.x, y: origin.y, angle };
    } else {
      this.holdArrow.x = origin.x;
      this.holdArrow.y = origin.y;
      this.holdArrow.angle = angle;
    }
  }

  clearHoldArrow(): void {
    this.holdArrow = null;
  }

  isHoldArrowVisible(): boolean {
    return this.holdArrow !== null;
  }

  getHoldArrowAngle(): number | null {
    return this.holdArrow ? this.holdArrow.angle : null;
  }

  hasVisibleMarker(): boolean {
    if (this.activeTarget || this.holdArrow) return true;
    for (let i = 0; i < this.bursts.length; i++) {
      if (this.bursts[i]!.active) return true;
    }
    return false;
  }

  getActiveTarget(): Point | null {
    return this.activeTarget ? { x: this.activeTarget.x, y: this.activeTarget.y } : null;
  }

  update(time: number, delta: number): void {
    if (this.destroyed) return;

    const dt = Number.isFinite(delta) ? Math.max(0, Math.min(250, delta)) : 16;
    const reduced = useUi.getState().reducedMotion;

    let hasActiveBurst = false;
    for (let i = 0; i < this.bursts.length; i++) {
      const b = this.bursts[i]!;
      if (!b.active) continue;
      b.elapsedMs += dt;
      if (b.elapsedMs >= b.durationMs) {
        b.active = false;
        continue;
      }
      hasActiveBurst = true;
    }

    if (!this.activeTarget && !this.holdArrow && !hasActiveBurst) {
      if (this.hadDrawable) {
        this.beaconGraphics.clear().setVisible(false);
        this.overlayGraphics.clear().setVisible(false);
        this.hadDrawable = false;
      }
      return;
    }

    if (!this.hadDrawable) {
      this.beaconGraphics.setVisible(true);
      this.overlayGraphics.setVisible(true);
      this.hadDrawable = true;
    }
    this.beaconGraphics.clear();
    this.overlayGraphics.clear();

    // 1. Basic isometric ground ring + center dot for quick-click destination
    if (this.activeTarget) {
      const nextDepth = Math.max(-1, Math.round(this.activeTarget.y - 1));
      if (nextDepth !== this.lastBeaconDepth) {
        this.lastBeaconDepth = nextDepth;
        this.beaconGraphics.setDepth(nextDepth);
      }
      this.drawBasicGroundRing(this.activeTarget.x, this.activeTarget.y, time, reduced);
    }

    // 2. Hold-to-steer directional arrow around player
    if (this.holdArrow) {
      if (!this.activeTarget) {
        const nextDepth = Math.max(-1, Math.round(this.holdArrow.y - 1));
        if (nextDepth !== this.lastBeaconDepth) {
          this.lastBeaconDepth = nextDepth;
          this.beaconGraphics.setDepth(nextDepth);
        }
      }
      this.drawHoldArrow(this.holdArrow.x, this.holdArrow.y, this.holdArrow.angle, time, reduced);
    }

    // 3. Click/arrival ripples & blocked X bursts
    for (let i = 0; i < this.bursts.length; i++) {
      const b = this.bursts[i]!;
      if (!b.active) continue;
      this.drawBurst(b, reduced);
    }
  }

  private drawBasicGroundRing(x: number, y: number, time: number, reduced: boolean): void {
    const g = this.beaconGraphics;
    const pulse = reduced ? 0 : Math.sin(time * 0.007);
    const rx = 11 + pulse * 1.0;
    const ry = 5.5 + pulse * 0.5;

    g.fillStyle(COLOR_MINT, 0.14);
    g.fillEllipse(x, y, rx * 2, ry * 2);

    g.lineStyle(3, COLOR_SHADOW, 0.45);
    g.strokeEllipse(x, y, rx * 2, ry * 2);

    g.lineStyle(1.8, COLOR_MINT, 0.92);
    g.strokeEllipse(x, y, rx * 2, ry * 2);

    g.fillStyle(COLOR_SHADOW, 0.72);
    g.fillCircle(x, y, 3.0);
    g.fillStyle(COLOR_MINT, 0.98);
    g.fillCircle(x, y, 2.0);
  }

  private drawHoldArrow(x: number, y: number, angle: number, time: number, reduced: boolean): void {
    // Subtle mint ring under the character's feet while steering
    const bg = this.beaconGraphics;
    bg.lineStyle(2.4, COLOR_SHADOW, 0.36);
    bg.strokeEllipse(x, y, 28, 14);
    bg.lineStyle(1.4, COLOR_MINT, 0.45);
    bg.strokeEllipse(x, y, 28, 14);

    // Crisp rotated directional arrow pointing from character toward held cursor
    const g = this.overlayGraphics;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const px = -sin;
    const py = cos;
    const bob = reduced ? 0 : Math.sin(time * 0.01) * 2.0;
    const baseDist = 24 + bob;
    const cx = x + cos * baseDist;
    const cy = y - 8 + sin * baseDist * 0.78;

    const toWorld = (lx: number, ly: number): [number, number] => [
      cx + cos * lx + px * ly,
      cy + sin * lx + py * ly,
    ];

    // Dark outline polygon (stem + arrowhead)
    const [oTipX, oTipY] = toWorld(12.5, 0);
    const [oLHeadX, oLHeadY] = toWorld(-1.5, -8.5);
    const [oLInX, oLInY] = toWorld(-1.5, -3.6);
    const [oLTailX, oLTailY] = toWorld(-9.5, -3.6);
    const [oRTailX, oRTailY] = toWorld(-9.5, 3.6);
    const [oRInX, oRInY] = toWorld(-1.5, 3.6);
    const [oRHeadX, oRHeadY] = toWorld(-1.5, 8.5);

    g.fillStyle(COLOR_SHADOW, 0.9);
    g.beginPath();
    g.moveTo(oTipX, oTipY);
    g.lineTo(oLHeadX, oLHeadY);
    g.lineTo(oLInX, oLInY);
    g.lineTo(oLTailX, oLTailY);
    g.lineTo(oRTailX, oRTailY);
    g.lineTo(oRInX, oRInY);
    g.lineTo(oRHeadX, oRHeadY);
    g.closePath();
    g.fillPath();

    // Bright mint body
    const [mTipX, mTipY] = toWorld(10.2, 0);
    const [mLHeadX, mLHeadY] = toWorld(-0.2, -6.5);
    const [mLInX, mLInY] = toWorld(-0.2, -2.1);
    const [mLTailX, mLTailY] = toWorld(-7.8, -2.1);
    const [mRTailX, mRTailY] = toWorld(-7.8, 2.1);
    const [mRInX, mRInY] = toWorld(-0.2, 2.1);
    const [mRHeadX, mRHeadY] = toWorld(-0.2, 6.5);

    g.fillStyle(COLOR_MINT, 0.98);
    g.beginPath();
    g.moveTo(mTipX, mTipY);
    g.lineTo(mLHeadX, mLHeadY);
    g.lineTo(mLInX, mLInY);
    g.lineTo(mLTailX, mLTailY);
    g.lineTo(mRTailX, mRTailY);
    g.lineTo(mRInX, mRInY);
    g.lineTo(mRHeadX, mRHeadY);
    g.closePath();
    g.fillPath();

    // Warm golden inner tip highlight
    const [hTipX, hTipY] = toWorld(8.0, 0);
    const [hLX, hLY] = toWorld(1.2, -3.2);
    const [hRX, hRY] = toWorld(1.2, 3.2);
    g.fillStyle(COLOR_GOLD, 0.95);
    g.fillTriangle(hTipX, hTipY, hLX, hLY, hRX, hRY);
  }

  private drawBurst(b: BurstSlot, reduced: boolean): void {
    const progress = Math.max(0, Math.min(1, b.elapsedMs / b.durationMs));
    const eased = easeOutCubic(progress);
    const fade = 1 - progress;

    if (b.kind === 'click') {
      const g = this.beaconGraphics;
      const rx = 5 + (reduced ? 9 : eased * 15);
      const ry = 2.5 + (reduced ? 4.5 : eased * 7.5);
      g.lineStyle(2.6, COLOR_SHADOW, 0.4 * fade);
      g.strokeEllipse(b.x, b.y, rx * 2, ry * 2);
      g.lineStyle(1.8, COLOR_MINT, 0.92 * fade);
      g.strokeEllipse(b.x, b.y, rx * 2, ry * 2);
      return;
    }

    if (b.kind === 'arrival') {
      const g = this.beaconGraphics;
      const rx = 10 + (reduced ? 3 : eased * 10);
      const ry = 5 + (reduced ? 1.5 : eased * 5);
      g.lineStyle(1.8, COLOR_MINT, 0.78 * fade);
      g.strokeEllipse(b.x, b.y, rx * 2, ry * 2);
      return;
    }

    // Blocked destination coral ring + crisp X
    const g = this.overlayGraphics;
    const rx = 6 + (reduced ? 5 : eased * 10);
    const ry = 3 + (reduced ? 2.5 : eased * 5);
    g.lineStyle(2.6, COLOR_SHADOW, 0.55 * fade);
    g.strokeEllipse(b.x, b.y, rx * 2, ry * 2);
    g.lineStyle(1.8, COLOR_BLOCKED, 0.95 * fade);
    g.strokeEllipse(b.x, b.y, rx * 2, ry * 2);

    const xSize = 5;
    const cy = b.y - 9 - (reduced ? 0 : eased * 3);
    g.lineStyle(3.2, COLOR_SHADOW, 0.85 * fade);
    g.lineBetween(b.x - xSize, cy - xSize, b.x + xSize, cy + xSize);
    g.lineBetween(b.x + xSize, cy - xSize, b.x - xSize, cy + xSize);
    g.lineStyle(1.8, COLOR_BLOCKED, 0.98 * fade);
    g.lineBetween(b.x - xSize, cy - xSize, b.x + xSize, cy + xSize);
    g.lineBetween(b.x + xSize, cy - xSize, b.x - xSize, cy + xSize);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.activeTarget = null;
    this.holdArrow = null;
    this.beaconGraphics.destroy();
    this.overlayGraphics.destroy();
  }
}
