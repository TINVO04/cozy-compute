import Phaser from 'phaser';
import { boatLamps } from '../art/boat';
import { useUi } from '../lib/store';
import { calculateBienHoaLighting } from './weather-engine';

const GLOW_TEXTURE = 'boat:lantern-glow';

/** Soft warm halos on every lantern of a boat, with a shimmer under them, above the river's night tint. */
export class BoatLights {
  private readonly glows: Phaser.GameObjects.Image[] = [];
  private lastLightCheckAt = -Infinity;
  private lastSolarHour = -1;
  private intensity = 0;

  constructor(private readonly scene: Phaser.Scene) {
    if (scene.textures.exists(GLOW_TEXTURE)) return;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not create the lantern glow texture.');
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255, 244, 205, 0.95)');
    gradient.addColorStop(0.07, 'rgba(255, 226, 158, 0.6)');
    gradient.addColorStop(0.2, 'rgba(255, 205, 128, 0.26)');
    gradient.addColorStop(0.5, 'rgba(255, 177, 98, 0.08)');
    gradient.addColorStop(1, 'rgba(255, 166, 87, 0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    scene.textures.addCanvas(GLOW_TEXTURE, canvas);
  }

  update(boatId: string, x: number, y: number, dir: number, heave: number, roll: number, time: number) {
    const { weather, reducedMotion } = useUi.getState();
    const hour = weather.solarHour;
    // Twice a second is plenty for the light of day.
    if (time - this.lastLightCheckAt >= 500 || hour !== this.lastSolarHour) {
      this.lastLightCheckAt = time;
      this.lastSolarHour = hour;
      this.intensity = Phaser.Math.Clamp(calculateBienHoaLighting(hour, weather).lampBrightness, 0, 1);
    }
    const lamps = this.intensity < 0.035 ? [] : boatLamps(boatId, dir);
    while (this.glows.length < lamps.length * 2)
      this.glows.push(
        this.scene.add
          .image(0, 0, GLOW_TEXTURE)
          .setName('boat:lantern')
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(2601),
      );
    const [sin, cos] = [Math.sin(roll), Math.cos(roll)];
    this.glows.forEach((glow, i) => {
      const lamp = lamps[i >> 1];
      if (!lamp) {
        glow.setVisible(false);
        return;
      }
      const flicker = reducedMotion
        ? 1
        : 0.95 + Math.sin(time / 340 + i) * 0.03 + Math.sin(time / 173 + i * 2) * 0.02;
      const at = { x: x + lamp.x * cos - lamp.y * sin, y: y + lamp.x * sin + lamp.y * cos + heave };
      const onWater = i % 2 === 1;
      glow
        .setPosition(at.x, onWater ? at.y + 26 : at.y)
        .setScale(onWater ? 1.1 : 0.9, onWater ? 0.32 : 0.9)
        .setAlpha((onWater ? 0.35 : 0.95) * this.intensity * flicker)
        .setVisible(true);
    });
  }

  hide() {
    for (const glow of this.glows) glow.setVisible(false);
  }

  destroy() {
    for (const glow of this.glows) glow.destroy();
    this.glows.length = 0;
  }
}
