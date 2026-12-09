import type Phaser from 'phaser';
import { OCEAN_HEIGHT, OCEAN_WIDTH, RIVER_BRIDGE } from '@cozy/game-data';
import { useUi } from '../lib/store';
import { riverWave } from './river-motion';
import { calculateBienHoaLighting } from './weather-engine';

interface FishSchoolSpec {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  speed: number;
  phase: number;
  count: number;
  size: number;
}

const UNDERWATER_FISH_SCHOOLS: readonly FishSchoolSpec[] = [
  { cx: 230, cy: 178, rx: 68, ry: 22, speed: 0.00046, phase: 0.3, count: 3, size: 1.0 },
  { cx: 640, cy: 205, rx: 82, ry: 26, speed: -0.00038, phase: 1.8, count: 4, size: 0.9 },
  { cx: 1085, cy: 165, rx: 74, ry: 24, speed: 0.00042, phase: 3.1, count: 3, size: 1.05 },
  { cx: 1355, cy: 285, rx: 58, ry: 20, speed: -0.0005, phase: 4.5, count: 3, size: 0.85 },
  { cx: 345, cy: 665, rx: 76, ry: 24, speed: 0.0004, phase: 2.2, count: 3, size: 1.0 },
  { cx: 880, cy: 835, rx: 88, ry: 26, speed: -0.00036, phase: 5.1, count: 4, size: 1.1 },
  { cx: 1210, cy: 795, rx: 72, ry: 28, speed: 0.00044, phase: 0.9, count: 3, size: 1.15 },
];

const CARP_JUMP_SPOTS: readonly { x: number; y: number; offsetMs: number; periodMs: number }[] = [
  { x: 285, y: 196, offsetMs: 400, periodMs: 8800 },
  { x: 945, y: 178, offsetMs: 2600, periodMs: 9600 },
  { x: 1280, y: 292, offsetMs: 5100, periodMs: 9200 },
  { x: 370, y: 842, offsetMs: 3700, periodMs: 10200 },
  { x: 1135, y: 818, offsetMs: 6900, periodMs: 8600 },
];

const PIER_LANTERN_REFLECTIONS: readonly { x: number; y: number; dir: 1 | -1 }[] = [
  { x: 230, y: 39, dir: 1 },
  { x: 760, y: 39, dir: 1 },
  { x: 1250, y: 39, dir: 1 },
  { x: 310, y: 985, dir: -1 },
  { x: 840, y: 985, dir: -1 },
  { x: 1330, y: 985, dir: -1 },
];

/** One reusable draw buffer for coherent ripples, current, underwater schools, carp jumps & dusk reflections. */
export class RiverSurface {
  private graphics: Phaser.GameObjects.Graphics;
  private scene: Phaser.Scene;
  private lastRedrawAt = -1000;
  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.graphics = scene.add.graphics().setDepth(-8);
  }
  update(time: number) {
    // 20 FPS surface wave redraw gives identical visual flow at 1/3 the Graphics rebuild cost.
    if (time - this.lastRedrawAt < 48 && this.lastRedrawAt >= 0) return;
    this.lastRedrawAt = time;

    const g = this.graphics;
    const ui = useUi.getState();
    const reduced = ui.reducedMotion;
    const t = reduced ? 0 : time;
    const cam = this.scene.cameras?.main;
    const vw = cam && cam.worldView.width > 0 ? cam.worldView : null;
    const vpLeft = vw ? vw.x - 40 : -Infinity;
    const vpRight = vw ? vw.x + vw.width + 40 : Infinity;
    const vpTop = vw ? vw.y - 40 : -Infinity;
    const vpBottom = vw ? vw.y + vw.height + 40 : Infinity;

    g.clear();
    // Batch all visible wavelets into a single path stroke instead of 160 separate beginPath/strokePath calls.
    g.lineStyle(1, 0xb4d6ba, 0.11);
    g.beginPath();
    for (let i = 0; i < 160; i++) {
      const x = 42 + ((i * 137.3) % (OCEAN_WIDTH - 84));
      const y = 52 + ((i * 83.7 + t * 0.006) % (OCEAN_HEIGHT - 104));
      if (x < vpLeft || x > vpRight || y < vpTop || y > vpBottom) continue;
      if (y > RIVER_BRIDGE.top - 10 && y < RIVER_BRIDGE.bottom + 20) continue;
      const wave = riverWave(t, x, y, ui.weather.windSpeedKmh);
      g.moveTo(x - 12, y + wave);
      g.lineTo(x - 4, y - 1 + wave);
      g.lineTo(x + 9, y + wave);
      g.lineTo(x + 18, y + 2 + wave);
    }
    g.strokePath();

    if (RIVER_BRIDGE.bottom + 70 >= vpTop && RIVER_BRIDGE.bottom <= vpBottom) {
      for (const x of [256, 596, 936, 1276]) {
        if (x + 70 < vpLeft || x - 70 > vpRight) continue;
        for (let i = 0; i < 4; i++) {
          const phase = (t * 0.00022 + i / 4) % 1;
          g.lineStyle(1, 0xc8e0c6, (1 - phase) * 0.22);
          g.strokeEllipse(x, RIVER_BRIDGE.bottom + 14 + phase * 46, 24 + phase * 40, 5 + phase * 12);
        }
      }
    }

    // Dynamic underwater schools, carp jump rings & shimmering lamp reflections pause cleanly under reducedMotion.
    if (reduced) return;

    // 1. Subtle darting underwater fish school silhouettes (frustum-culled)
    for (const school of UNDERWATER_FISH_SCHOOLS) {
      if (
        school.cx + school.rx + 24 < vpLeft ||
        school.cx - school.rx - 24 > vpRight ||
        school.cy + school.ry + 24 < vpTop ||
        school.cy - school.ry - 24 > vpBottom
      ) {
        continue;
      }
      const dart = Math.sin(t * 0.0014 + school.phase * 2.1) * 0.22;
      const baseAngle = t * school.speed + school.phase + dart;
      const dirSign = school.speed >= 0 ? 1 : -1;

      for (let f = 0; f < school.count; f++) {
        const lag = f * 0.24 * dirSign;
        const a = baseAngle - lag;
        const lateral = (f - (school.count - 1) / 2) * 8.5;
        const fx = school.cx + Math.cos(a) * school.rx + lateral * 0.45;
        const fy = school.cy + Math.sin(a * 1.15) * school.ry + lateral;
        if (fy > RIVER_BRIDGE.top - 16 && fy < RIVER_BRIDGE.bottom + 24) continue;

        const vx = -Math.sin(a) * school.rx * school.speed;
        const vy = Math.cos(a * 1.15) * 1.15 * school.ry * school.speed;
        const heading = Math.atan2(vy, vx);
        const bodyLen = 10 * school.size;
        const bodyW = 3.8 * school.size;
        const wag = Math.sin(t * 0.014 + f * 1.7 + school.phase) * 2.2;
        const cosH = Math.cos(heading);
        const sinH = Math.sin(heading);

        // Streamlined underwater shadow body
        g.fillStyle(0x0b3234, 0.27);
        g.fillEllipse(fx, fy, bodyLen, bodyW);
        // Subtle darker dorsal center & wagging tail fin
        g.fillStyle(0x072427, 0.22);
        const tx = fx - cosH * (bodyLen * 0.52);
        const ty = fy - sinH * (bodyLen * 0.52);
        g.fillTriangle(
          tx,
          ty,
          tx - cosH * 4.5 - sinH * (2.6 + wag * 0.45),
          ty - sinH * 4.5 + cosH * (2.6 + wag * 0.45),
          tx - cosH * 4.5 + sinH * (2.6 - wag * 0.45),
          ty - sinH * 4.5 - cosH * (2.6 - wag * 0.45),
        );
      }
    }

    // 2. Periodic carp jump ripple rings & fleeting silver splash glint
    for (const spot of CARP_JUMP_SPOTS) {
      if (spot.x + 60 < vpLeft || spot.x - 60 > vpRight || spot.y + 30 < vpTop || spot.y - 30 > vpBottom) {
        continue;
      }
      const elapsed = (t + spot.offsetMs) % spot.periodMs;
      if (elapsed > 2200) continue;

      // Fleeting carp arc glint at start of jump
      if (elapsed < 380) {
        const u = elapsed / 380;
        const hopY = Math.sin(u * Math.PI) * 11;
        const hopX = (u - 0.5) * 14;
        g.fillStyle(0xfef9c3, (1 - Math.abs(u - 0.5) * 1.6) * 0.72);
        g.fillEllipse(spot.x + hopX, spot.y - hopY, 8, 3.2);
        g.fillStyle(0xe0f2fe, 0.55);
        g.fillCircle(spot.x + hopX - 3, spot.y - hopY + 2, 1.8);
      }

      // Two staggered expanding concentric ripple rings
      for (let ring = 0; ring < 2; ring++) {
        const ringElapsed = elapsed - (120 + ring * 260);
        if (ringElapsed <= 0 || ringElapsed > 1800) continue;
        const p = ringElapsed / 1800;
        const alpha = (1 - p) * (ring === 0 ? 0.34 : 0.24);
        g.lineStyle(ring === 0 ? 1.3 : 1, 0xd1fae5, alpha);
        g.strokeEllipse(spot.x, spot.y, 12 + p * 44, 4.5 + p * 16);
      }
    }

    // 3. Dusk & night shimmering golden bridge-lamp & pier-lantern water reflections
    const lampBrightness = calculateBienHoaLighting(ui.weather.solarHour, ui.weather).lampBrightness;
    if (lampBrightness > 0.04) {
      const bridgeInView = RIVER_BRIDGE.bottom + 72 >= vpTop && RIVER_BRIDGE.top - 64 <= vpBottom;
      if (bridgeInView) {
        const startX = Math.max(16, Math.floor((Math.max(0, vpLeft) - 16) / 64) * 64 + 16);
        const endX = Math.min(OCEAN_WIDTH, vpRight + 16);
        for (let lx = startX; lx < endX; lx += 64) {
          // North Deck-1 reflection ribbons (skip sign zone [384, 676])
          if (lx < 384 || lx > 676) {
            for (let row = 0; row < 4; row++) {
              const sway = Math.sin(t * 0.0032 + lx * 0.07 + row * 1.35) * (2.6 + row * 0.95);
              const rw = 16 - row * 2.4;
              const ry = RIVER_BRIDGE.top - 16 - row * 8;
              const a = Math.min(0.62, lampBrightness * (0.44 - row * 0.085));
              g.fillStyle(row < 2 ? 0xfef08a : 0xf59e0b, a);
              g.fillRoundedRect(lx - rw / 2 + sway, ry, rw, 2.8, 1.2);
            }
          }
          // South Deck-2 reflection ribbons (skip clearance sign zone [668, 868])
          if (lx < 668 || lx > 868) {
            for (let row = 0; row < 4; row++) {
              const sway = Math.sin(t * 0.003 + lx * 0.065 + row * 1.5 + 1.1) * (2.6 + row * 1.0);
              const rw = 17 - row * 2.5;
              const ry = RIVER_BRIDGE.bottom + 18 + row * 8.5;
              const a = Math.min(0.65, lampBrightness * (0.46 - row * 0.088));
              g.fillStyle(row < 2 ? 0xfef08a : 0xf59e0b, a);
              g.fillRoundedRect(lx - rw / 2 + sway, ry, rw, 3, 1.2);
            }
          }
        }
      }

      // Cozy riverbank pier lantern reflections along the north & south shallows
      for (const p of PIER_LANTERN_REFLECTIONS) {
        if (p.x + 24 < vpLeft || p.x - 24 > vpRight || p.y + 30 < vpTop || p.y - 30 > vpBottom) continue;
        for (let row = 0; row < 3; row++) {
          const sway = Math.sin(t * 0.0036 + p.x * 0.05 + row * 1.4) * (2.2 + row * 0.8);
          const rw = 14 - row * 3;
          const ry = p.y + p.dir * (row * 6);
          g.fillStyle(row === 0 ? 0xfef08a : 0xf59e0b, Math.min(0.62, lampBrightness * (0.48 - row * 0.12)));
          g.fillRoundedRect(p.x - rw / 2 + sway, ry, rw, 2.6, 1.1);
        }
      }
    }
  }
  destroy() {
    this.graphics.destroy();
  }
}
