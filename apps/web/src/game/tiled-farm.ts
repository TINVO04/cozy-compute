import { TILE, type FarmMapKind } from '@cozy/game-data';
import Phaser from 'phaser';
import { farmTiledData, paintFarmTileset } from '../art/farm-landscape';
import { useUi } from '../lib/store';

export const FARM_TILESET_KEY = 'farm:master_tileset';
export const FARM_TILEMAP_KEY = 'farm:master_tilemap';
export const FARM_VALLEY_TILEMAP_KEY = 'farm:valley_tilemap';

const WATER_DEEP_FRAMES = [49, 50, 51, 50] as const;
const WATER_SHALLOW_FRAMES = [52, 53, 54, 53] as const;

export interface LoadedTiledFarmMap {
  map: Phaser.Tilemaps.Tilemap;
  groundLayer: Phaser.Tilemaps.TilemapLayer;
  pathsLayer: Phaser.Tilemaps.TilemapLayer | null;
  decoLayer: Phaser.Tilemaps.TilemapLayer | null;
  fencesBackLayer: Phaser.Tilemaps.TilemapLayer | null;
  frontFenceSprites: Phaser.GameObjects.Image[];
  waterTimer: Phaser.Time.TimerEvent | null;
  cleanup: () => void;
}

export function preloadTiledFarmAssets(scene: Phaser.Scene, mapKind: FarmMapKind = 'farm'): void {
  if (!scene.textures.exists(FARM_TILESET_KEY)) {
    scene.load.image(FARM_TILESET_KEY, '/farm/tilesets/farm_master_tileset.png');
  }
  if (mapKind === 'farm_valley') {
    if (!scene.cache.tilemap.exists(FARM_VALLEY_TILEMAP_KEY)) {
      scene.load.tilemapTiledJSON(FARM_VALLEY_TILEMAP_KEY, '/farm/tiled/farm_valley_map.json');
    }
  } else if (!scene.cache.tilemap.exists(FARM_TILEMAP_KEY)) {
    scene.load.tilemapTiledJSON(FARM_TILEMAP_KEY, '/farm/tiled/farm_map.json');
  }
}

/**
 * Extracts southern pen/wharf fence tiles from the `Fences_Front` Tiled layer into
 * crisp Y-sorted sprites so avatars and animals walking north render behind rails
 * while avatars standing south render in front!
 */
function buildYSortedFrontFences(
  scene: Phaser.Scene,
  map: Phaser.Tilemaps.Tilemap,
  mapKind: FarmMapKind,
): Phaser.GameObjects.Image[] {
  const layerData = map.getLayer('Fences_Front');
  if (!layerData || !scene.textures.exists(FARM_TILESET_KEY)) return [];

  const sourceImg = scene.textures.get(FARM_TILESET_KEY).getSourceImage() as
    HTMLImageElement | HTMLCanvasElement;
  if (!sourceImg) return [];

  const tileCols = Math.max(1, Math.floor(sourceImg.width / TILE));
  const rowTiles = new Map<number, { col: number; gid: number }[]>();

  for (let r = 0; r < layerData.height; r++) {
    for (let c = 0; c < layerData.width; c++) {
      const tile = layerData.data[r]?.[c];
      if (!tile || tile.index <= 0) continue;
      let list = rowTiles.get(r);
      if (!list) {
        list = [];
        rowTiles.set(r, list);
      }
      list.push({ col: c, gid: tile.index });
    }
  }

  const sprites: Phaser.GameObjects.Image[] = [];
  for (const [row, tiles] of rowTiles.entries()) {
    const minCol = Math.min(...tiles.map((t) => t.col));
    const maxCol = Math.max(...tiles.map((t) => t.col));
    const texKey = `${mapKind}:front_fence_row:${row}:${minCol}:${maxCol}`;
    if (!scene.textures.exists(texKey)) {
      const canvas = document.createElement('canvas');
      canvas.width = (maxCol - minCol + 1) * TILE;
      canvas.height = TILE;
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      for (const t of tiles) {
        const idx0 = t.gid - 1;
        const sx = (idx0 % tileCols) * TILE;
        const sy = Math.floor(idx0 / tileCols) * TILE;
        ctx.drawImage(sourceImg, sx, sy, TILE, TILE, (t.col - minCol) * TILE, 0, TILE, TILE);
      }
      const tex = scene.textures.addCanvas(texKey, canvas);
      tex?.setFilter?.(Phaser.Textures.FilterMode.NEAREST);
    }

    const img = scene.add
      .image(minCol * TILE, row * TILE, texKey)
      .setOrigin(0, 0)
      .setDepth((row + 1) * TILE - 2);
    sprites.push(img);
  }
  return sprites;
}

export function loadTiledFarmMap(scene: Phaser.Scene, mapKind: FarmMapKind = 'farm'): LoadedTiledFarmMap {
  const tilemapKey = mapKind === 'farm_valley' ? FARM_VALLEY_TILEMAP_KEY : FARM_TILEMAP_KEY;

  // Prefer native multi-layer Tiled 1.10 atlas; fallback to procedural canvas if unavailable
  if (scene.cache.tilemap.exists(tilemapKey) && scene.textures.exists(FARM_TILESET_KEY)) {
    scene.textures.get(FARM_TILESET_KEY).setFilter(Phaser.Textures.FilterMode.NEAREST);
    const map = scene.make.tilemap({ key: tilemapKey });
    const tileset = map.addTilesetImage('farm_master_tileset', FARM_TILESET_KEY);
    if (tileset) {
      const groundLayer = map.createLayer('Ground_Base', tileset, 0, 0)!.setDepth(-20);
      const pathsLayer = map.createLayer('Ground_Paths', tileset, 0, 0)?.setDepth(-15) ?? null;
      const decoLayer = map.createLayer('Ground_Deco', tileset, 0, 0)?.setDepth(-10) ?? null;
      const fencesBackLayer = map.createLayer('Fences_Back', tileset, 0, 0)?.setDepth(-8) ?? null;
      const frontFenceSprites = buildYSortedFrontFences(scene, map, mapKind);

      // Collect animated water tile coords once (zero per-frame allocations)
      const deepWaterCoords: [number, number][] = [];
      const shallowWaterCoords: [number, number][] = [];
      groundLayer.forEachTile((tile) => {
        if (tile.index === 49) deepWaterCoords.push([tile.x, tile.y]);
        else if (tile.index === 52) shallowWaterCoords.push([tile.x, tile.y]);
      });

      let waterStep = 0;
      const waterTimer = scene.time.addEvent({
        delay: 480,
        loop: true,
        callback: () => {
          if (!scene.sys?.isActive() || useUi.getState().reducedMotion) return;
          waterStep = (waterStep + 1) % WATER_DEEP_FRAMES.length;
          const deepGid = WATER_DEEP_FRAMES[waterStep]!;
          const shallowGid = WATER_SHALLOW_FRAMES[waterStep]!;
          for (const [cx, cy] of deepWaterCoords) {
            const t = groundLayer.getTileAt(cx, cy);
            if (t) t.index = deepGid;
          }
          for (const [cx, cy] of shallowWaterCoords) {
            const t = groundLayer.getTileAt(cx, cy);
            if (t) t.index = shallowGid;
          }
        },
      });

      return {
        map,
        groundLayer,
        pathsLayer,
        decoLayer,
        fencesBackLayer,
        frontFenceSprites,
        waterTimer,
        cleanup: () => {
          waterTimer.destroy();
          for (const spr of frontFenceSprites) spr.destroy();
          map.destroy();
        },
      };
    }
  }

  // Fallback path (headless tests or missing static asset)
  const tilesKey = 'farm:town-tiles';
  const mapKey = `${mapKind}:town-layout`;
  if (!scene.textures.exists(tilesKey)) scene.textures.addCanvas(tilesKey, paintFarmTileset());
  if (!scene.cache.tilemap.exists(mapKey)) {
    scene.cache.tilemap.add(mapKey, { format: Phaser.Tilemaps.Formats.TILED_JSON, data: farmTiledData() });
  }
  const map = scene.make.tilemap({ key: mapKey });
  const tileset = map.addTilesetImage('farm-town', tilesKey)!;
  const groundLayer = map.createLayer('Ground', tileset, 0, 0)!.setDepth(-20);
  return {
    map,
    groundLayer,
    pathsLayer: null,
    decoLayer: null,
    fencesBackLayer: null,
    frontFenceSprites: [],
    waterTimer: null,
    cleanup: () => {
      map.destroy();
    },
  };
}
