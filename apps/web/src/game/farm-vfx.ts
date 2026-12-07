import {
  FARM_ALL_PLOT_TOTAL,
  getAnyFarmPlotRect,
  getFarmPlotMapKind,
  type CropQuality,
  type FarmMapKind,
} from '@cozy/game-data';
import type Phaser from 'phaser';
import type { FarmVfxEvent } from '../lib/farm-store';
import { useUi } from '../lib/store';
import {
  playCatchBurstVfx,
  playConfettiVfx,
  playHealingBloomVfx,
  playPoofVfx,
  playWaterSplashVfx,
  preloadPixelFx,
  spawnPixelFx,
} from './vfx';

const FARM_VFX_SHEETS = [
  'splash',
  'collect-burst',
  'coin-spin',
  'healing-bloom',
  'poof',
  'sunburst',
  'confetti',
  'chest-open',
  'butterfly',
  'fireflies',
  'cherry-blossoms',
] as const;

export function preloadFarmVfx(): void {
  void preloadPixelFx(FARM_VFX_SHEETS);
}

function qualityColor(quality?: CropQuality): string {
  switch (quality) {
    case 'prismatic':
      return '#f0abfc';
    case 'gold':
      return '#fde047';
    case 'silver':
      return '#e2e8f0';
    default:
      return '#fef9c3';
  }
}

export function spawnFloatingFarmText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  color = '#fef08a',
): void {
  if (!scene.sys?.isActive() || !text) return;
  const reduced = useUi.getState().reducedMotion;
  const label = scene.add
    .text(Math.round(x), Math.round(y - 14), text, {
      fontFamily: 'Inter Variable, Inter, system-ui, sans-serif',
      fontSize: '12px',
      fontStyle: '700',
      color,
      stroke: '#2a2438',
      strokeThickness: 3,
      resolution: 2,
    })
    .setOrigin(0.5)
    .setDepth(3200);

  if (reduced) {
    scene.time.delayedCall(900, () => {
      if (label.active) label.destroy();
    });
    return;
  }

  scene.tweens.add({
    targets: label,
    y: label.y - 28,
    alpha: { from: 1, to: 0 },
    duration: 1050,
    ease: 'Cubic.easeOut',
    onComplete: () => {
      if (label.active) label.destroy();
    },
  });
}

export function spawnPixelHeartPopup(scene: Phaser.Scene, x: number, y: number): void {
  if (!scene.sys?.isActive()) return;
  const reduced = useUi.getState().reducedMotion;
  const obj = scene.textures.exists('farm:icons')
    ? scene.add
        .image(Math.round(x), Math.round(y - 22), 'farm:icons', 12)
        .setOrigin(0.5)
        .setDepth(3150)
    : scene.add
        .text(Math.round(x), Math.round(y - 22), '♥', {
          fontSize: '14px',
          color: '#f43f5e',
          stroke: '#2a2438',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(3150);

  if (reduced) {
    scene.time.delayedCall(650, () => {
      if (obj.active) obj.destroy();
    });
    return;
  }

  scene.tweens.add({
    targets: obj,
    y: obj.y - 22,
    alpha: { from: 1, to: 0 },
    duration: 850,
    ease: 'Cubic.easeOut',
    onComplete: () => {
      if (obj.active) obj.destroy();
    },
  });
}

function resolvePoints(
  ev: FarmVfxEvent,
  fallbackX: number,
  fallbackY: number,
  activeMapKind: FarmMapKind,
): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  if (Array.isArray(ev.plotIndices) && ev.plotIndices.length > 0) {
    for (const idx of ev.plotIndices) {
      if (
        Number.isInteger(idx) &&
        idx >= 0 &&
        idx < FARM_ALL_PLOT_TOTAL &&
        getFarmPlotMapKind(idx) === activeMapKind
      ) {
        const r = getAnyFarmPlotRect(idx);
        pts.push({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
      }
    }
  } else if (
    typeof ev.plotIndex === 'number' &&
    Number.isInteger(ev.plotIndex) &&
    ev.plotIndex >= 0 &&
    ev.plotIndex < FARM_ALL_PLOT_TOTAL &&
    getFarmPlotMapKind(ev.plotIndex) === activeMapKind
  ) {
    const r = getAnyFarmPlotRect(ev.plotIndex);
    pts.push({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  } else if (typeof ev.worldX === 'number' && typeof ev.worldY === 'number') {
    pts.push({ x: ev.worldX, y: ev.worldY });
  } else {
    pts.push({ x: fallbackX, y: fallbackY });
  }
  return pts;
}

export function playFarmVfxEvent(
  scene: Phaser.Scene,
  ev: FarmVfxEvent,
  fallbackX = 1024,
  fallbackY = 704,
  activeMapKind: FarmMapKind = 'farm',
): void {
  if (!scene.sys?.isActive()) return;
  if (ev.mapKind && ev.mapKind !== activeMapKind) return;

  const pts = resolvePoints(ev, fallbackX, fallbackY, activeMapKind);
  if (pts.length === 0) return;
  const first = pts[0]!;
  const reduced = useUi.getState().reducedMotion;

  if (ev.kind === 'tractor_sweep') {
    const mode = ev.sweepMode ?? 'harvest';
    const staggerMs = reduced ? 0 : 55;
    pts.forEach((pt, idx) => {
      const fire = () => {
        if (!scene.sys?.isActive()) return;
        const depth = Math.round(pt.y) + 46;
        switch (mode) {
          case 'till':
            playPoofVfx(scene, pt.x, pt.y + 4, { scale: 0.52, tint: 0xd9b179, depth });
            break;
          case 'water':
            playWaterSplashVfx(scene, pt.x, pt.y + 2, { scale: 0.52, depth });
            break;
          case 'plant':
            playPoofVfx(scene, pt.x, pt.y, { scale: 0.44, tint: 0xa3e635, depth });
            playHealingBloomVfx(scene, pt.x, pt.y, { scale: 0.42, tint: 0x86efac, depth: depth + 2 });
            break;
          case 'harvest':
            playCatchBurstVfx(scene, pt.x, pt.y - 6, { scale: 0.68, depth });
            if (idx % 2 === 0) {
              spawnPixelFx(scene, 'coin-spin', pt.x, pt.y - 16, {
                scale: 0.55,
                durationMs: 650,
                depth: depth + 5,
              });
            }
            if (ev.quality === 'gold' || ev.quality === 'prismatic') {
              spawnPixelFx(scene, 'sunburst', pt.x, pt.y - 8, {
                scale: 0.5,
                tint: ev.quality === 'prismatic' ? 0xf0abfc : 0xfde047,
                durationMs: 700,
                depth: depth + 4,
              });
            }
            break;
        }
      };
      if (staggerMs > 0 && idx > 0) {
        scene.time.delayedCall(idx * staggerMs, fire);
      } else {
        fire();
      }
    });
    if (!reduced && pts.length >= 2) {
      scene.cameras?.main?.shake?.(95, 0.0024);
    }
    if (ev.text) {
      spawnFloatingFarmText(scene, first.x, first.y - 10, ev.text, ev.color ?? qualityColor(ev.quality));
    }
    return;
  }

  for (const pt of pts) {
    const depth = Math.round(pt.y) + 40;
    switch (ev.kind) {
      case 'till':
        playPoofVfx(scene, pt.x, pt.y + 4, { scale: 0.45, tint: 0xd9b179, depth });
        break;
      case 'water':
        playWaterSplashVfx(scene, pt.x, pt.y + 2, { scale: 0.45, depth });
        break;
      case 'plant':
        playPoofVfx(scene, pt.x, pt.y, { scale: 0.38, tint: 0xa3e635, depth });
        break;
      case 'fertilize':
        playHealingBloomVfx(scene, pt.x, pt.y, {
          scale: 0.55,
          tint: ev.quality === 'gold' ? 0xfde047 : 0x86efac,
          depth,
        });
        break;
      case 'harvest':
        playCatchBurstVfx(scene, pt.x, pt.y - 6, { scale: 0.65, depth });
        if (ev.quality === 'gold' || ev.quality === 'prismatic') {
          spawnPixelFx(scene, 'sunburst', pt.x, pt.y - 8, {
            scale: 0.55,
            tint: ev.quality === 'prismatic' ? 0xf0abfc : 0xfde047,
            durationMs: 750,
            depth: depth + 4,
          });
        }
        break;
      case 'pet':
        spawnPixelHeartPopup(scene, pt.x, pt.y);
        break;
      case 'collect':
        playCatchBurstVfx(scene, pt.x, pt.y - 6, { scale: 0.6, depth });
        spawnPixelFx(scene, 'coin-spin', pt.x, pt.y - 16, { scale: 0.6, durationMs: 700, depth: depth + 5 });
        break;
      case 'artisan':
        playHealingBloomVfx(scene, pt.x, pt.y - 10, { scale: 0.65, tint: 0xfde047, depth });
        break;
      case 'unlock':
        spawnPixelFx(scene, 'chest-open', pt.x, pt.y, { scale: 0.55, depth });
        playConfettiVfx(scene, pt.x, pt.y - 8, { scale: 0.5, depth: depth + 4 });
        break;
      case 'coin':
        spawnPixelFx(scene, 'coin-spin', pt.x, pt.y - 10, { scale: 0.65, durationMs: 750, depth });
        break;
      case 'tractor_board':
        playPoofVfx(scene, pt.x, pt.y + 6, { scale: 0.5, tint: 0xfde047, depth });
        break;
      case 'tractor_refuel':
        playHealingBloomVfx(scene, pt.x, pt.y - 6, { scale: 0.55, tint: 0x38bdf8, depth });
        break;
      case 'helper_work':
        playHealingBloomVfx(scene, pt.x, pt.y - 6, { scale: 0.45, tint: 0x67e8f9, depth });
        break;
      case 'market_sale':
        spawnPixelFx(scene, 'coin-spin', pt.x, pt.y - 14, { scale: 0.7, durationMs: 800, depth });
        playConfettiVfx(scene, pt.x, pt.y - 16, { scale: 0.58, depth: depth + 6 });
        break;
      case 'portal_warp':
        playHealingBloomVfx(scene, pt.x, pt.y - 6, { scale: 0.65, tint: 0xf9a8d4, depth: 3050 });
        break;
      case 'order_complete':
      case 'level_up':
        playConfettiVfx(scene, pt.x, pt.y - 14, { scale: 0.72, depth: 3100 });
        spawnPixelFx(scene, 'sunburst', pt.x, pt.y - 14, {
          scale: 0.75,
          tint: 0xfde047,
          durationMs: 950,
          depth: 3090,
        });
        break;
    }
  }

  if (ev.text) {
    spawnFloatingFarmText(scene, first.x, first.y, ev.text, ev.color ?? qualityColor(ev.quality));
  }
}
