import type Phaser from 'phaser';
import { CAVE_HEIGHT, CAVE_WIDTH, caveFloorLayout } from '@cozy/game-data';
import { paintCaveDecorSprite, paintCaveObstacle, paintCaveWorld } from '../art/cave-world';
import { useUi } from '../lib/store';
import { WorldScene } from './scenes';
import { viewOf } from './view';

interface CachedObstacleMeta {
  worldX: number;
  worldY: number;
  originX: number;
  originY: number;
  depth: number;
}

const OBSTACLE_META_CACHE = new Map<string, CachedObstacleMeta>();
const DECOR_ORIGIN_Y_CACHE = new Map<string, number>();

/** Whatever lies below ground: how it is seen, and how a floor with its rocks is laid out. */
export abstract class CaveSpace extends WorldScene {
  private ground: Phaser.GameObjects.Container | null = null;
  protected structures: Phaser.GameObjects.GameObject[] = [];
  private cachedFloorKeys: string[] = [];

  protected worldSize() {
    return { width: CAVE_WIDTH, height: CAVE_HEIGHT };
  }

  /**
   * Calibrates Cave combat viewport (~960x600 world px on desktop) so Bosses & Wraiths never
   * cast off-screen, while clamping zoom >= minFillZoom so Floor 0 and combat floors show zero black voids.
   */
  protected override fitCamera() {
    const view = viewOf(this);
    const { width, height } = this.worldSize();
    const cam = this.cameras.main;
    const scaleW = Math.max(1, view.width);
    const scaleH = Math.max(1, view.height);
    const zoomMultiplier = useUi.getState().zoom;
    const minFillZoom = Math.max(scaleW / width, scaleH / height);
    const rawBase = Math.max(0.78, Math.min(1.35, Math.min(scaleW / 980, scaleH / 600)));
    const baseZoom = Math.max(minFillZoom, Math.round(rawBase * 100) / 100);
    const zoom = Math.max(minFillZoom, Math.min(3.0, Math.round(baseZoom * zoomMultiplier * 100) / 100));
    cam.setZoom(zoom * view.density);
    const vw = scaleW / zoom;
    const vh = scaleH / zoom;
    cam.setBounds(
      Math.min(0, (width - vw) / 2),
      Math.min(0, (height - vh) / 2),
      Math.max(width, vw),
      Math.max(height, vh),
    );
    if (!this.layer?.self) {
      cam.centerOn(width / 2, height / 2);
    }
  }

  protected clearStructures() {
    for (const obj of this.structures) {
      obj.destroy();
    }
    this.structures = [];
  }

  /** The ground of a floor, and its rocks and things upright on it. */
  protected layFloor(floor: number) {
    if (!this.ground?.active) this.ground = this.add.container(0, 0).setDepth(-20);
    const { ground } = this;
    ground.removeAll(true);
    this.clearStructures();
    const layout = caveFloorLayout(floor);
    const key = `cave:world:v3:${floor}`;
    if (!this.textures.exists(key)) {
      this.textures.addCanvas(key, paintCaveWorld(floor));
    }
    // LRU cap of 2 cached cave ground textures (prevents ~78MB VRAM growth across 18 floors!)
    const existingIdx = this.cachedFloorKeys.indexOf(key);
    if (existingIdx >= 0) this.cachedFloorKeys.splice(existingIdx, 1);
    this.cachedFloorKeys.push(key);
    while (this.cachedFloorKeys.length > 2) {
      const evictKey = this.cachedFloorKeys.shift();
      if (evictKey && evictKey !== key && this.textures.exists(evictKey)) {
        this.textures.remove(evictKey);
      }
    }
    ground.add(this.add.image(0, 0, key).setOrigin(0));

    // Spawn Y-sorted 2.5D upright structures aligned 1:1 with layout.obstacles!
    for (const obs of layout.obstacles) {
      const obsKey = `cave:obs:v1:${floor}:${obs.id}`;
      let meta = OBSTACLE_META_CACHE.get(obsKey);
      if (!this.textures.exists(obsKey) || !meta) {
        const rendered = paintCaveObstacle(obs, layout.biome, layout.isCamp);
        if (!rendered) continue;
        if (!this.textures.exists(obsKey)) {
          this.textures.addCanvas(obsKey, rendered.canvas);
        }
        meta = {
          worldX: rendered.worldX,
          worldY: rendered.worldY,
          originX: rendered.originX,
          originY: rendered.originY,
          depth: rendered.depth,
        };
        OBSTACLE_META_CACHE.set(obsKey, meta);
      }
      const img = this.add
        .image(meta.worldX, meta.worldY, obsKey)
        .setOrigin(meta.originX, meta.originY)
        .setDepth(meta.depth);
      this.structures.push(img);
    }

    // Spawn Y-sorted upright 2.5D camp/mine props (crates, barrels, benches, minecarts)
    for (let i = 0; i < layout.decorProps.length; i++) {
      const prop = layout.decorProps[i]!;
      const propKey = `cave:decor:v1:${prop.kind}`;
      let originY = DECOR_ORIGIN_Y_CACHE.get(propKey);
      if (!this.textures.exists(propKey) || originY === undefined) {
        const rendered = paintCaveDecorSprite(prop);
        if (!rendered) continue;
        if (!this.textures.exists(propKey)) {
          this.textures.addCanvas(propKey, rendered.canvas);
        }
        originY = rendered.originY;
        DECOR_ORIGIN_Y_CACHE.set(propKey, originY);
      }
      const img = this.add.image(prop.x, prop.y, propKey).setOrigin(0.5, originY).setDepth(prop.y);
      this.structures.push(img);
    }
  }

  /** A word written on the ground or the wall. */
  protected readonly sign = (x: number, y: number, text: string, color = '#f1e4c2', depth = -5) => {
    const txt = this.add
      .text(x, y, text, {
        fontFamily: 'Inter, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color,
        stroke: '#16202a',
        strokeThickness: 4,
        align: 'center',
        resolution: 2,
      })
      .setOrigin(0.5)
      .setDepth(depth);
    this.structures.push(txt);
  };
}
