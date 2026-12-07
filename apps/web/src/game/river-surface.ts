import type Phaser from 'phaser';
import { OCEAN_HEIGHT, OCEAN_WIDTH, RIVER_BRIDGE } from '@cozy/game-data';
import { useUi } from '../lib/store';
import { riverWave } from './river-motion';

/** One reusable draw buffer for coherent ripples, current and pier eddies (frustum-culled & batched). */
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
    const t = ui.reducedMotion ? 0 : time;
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
  }
  destroy() {
    this.graphics.destroy();
  }
}
