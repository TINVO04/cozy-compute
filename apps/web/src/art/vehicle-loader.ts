import type Phaser from 'phaser';
import { vehicleById, VEHICLE_ALIASES } from '@cozy/game-data';
import { ensureRideTexture, rideOf } from './rides';
import { vehicleCanvas } from './vehicle';

export interface VehicleAssetMetadata {
  id?: string;
  name?: string;
  brand?: string;
  category?: string;
  price?: number;
  speed?: number;
  description?: string;
  dimensions?: {
    frameWidth?: number;
    frameHeight?: number;
    spritesheetWidth?: number;
    spritesheetHeight?: number;
    previewWidth?: number;
    previewHeight?: number;
    iconWidth?: number;
    iconHeight?: number;
  };
  anchorPoints?: {
    contactY?: number;
    seat?: { x: number; y: number };
    center?: { x: number; y: number };
  };
  lights?: {
    headlight?: { frontOffsetX?: number; frontOffsetY?: number; color?: string };
    taillight?: { rearOffsetX?: number; rearOffsetY?: number; color?: string };
  };
  colors?: Record<string, string>;
}

// In-memory cache for loaded spritesheet images and promises
const spritesheetCache = new Map<string, HTMLImageElement>();
const inFlightSpritesheets = new Map<string, Promise<HTMLImageElement | null>>();
const metadataCache = new Map<string, VehicleAssetMetadata>();

/**
 * Resolves a vehicle ID, alias, or slug to its canonical static asset directory path.
 * Example: 'car_lamborghini' -> 'cars/lamborghini-aventador'
 * Returns null if input is invalid or contains path traversal characters.
 */
export function resolveVehicleAssetPath(id: string | null | undefined): string | null {
  if (!id || typeof id !== 'string') return null;
  const trimmed = id.trim();
  if (!trimmed) return null;

  // Security: reject path traversal and illegal characters
  if (trimmed.includes('..') || trimmed.includes('\\') || trimmed.startsWith('/')) {
    return null;
  }

  // 1. Check if vehicle definition has assetPath
  const def = vehicleById(trimmed);
  if (def?.assetPath) {
    return def.assetPath.replace(/^\/+/, '');
  }

  // 2. Check VEHICLE_ALIASES mapping
  if (Object.hasOwn(VEHICLE_ALIASES, trimmed)) {
    const aliasTarget = VEHICLE_ALIASES[trimmed];
    if (aliasTarget) {
      const targetDef = vehicleById(aliasTarget);
      if (targetDef?.assetPath) {
        return targetDef.assetPath.replace(/^\/+/, '');
      }
      if (/^[a-z0-9_-]+\/[a-z0-9_-]+$/i.test(aliasTarget)) {
        return aliasTarget;
      }
    }
  }

  // 3. If trimmed is already formatted as category/model slug
  if (/^[a-z0-9_-]+\/[a-z0-9_-]+$/i.test(trimmed)) {
    return trimmed;
  }

  return null;
}

/**
 * Returns public URL for spritesheet.png.
 */
export function getVehicleSpritesheetUrl(idOrPath: string): string | null {
  const assetPath = resolveVehicleAssetPath(idOrPath);
  return assetPath ? `/vehicles/${assetPath}/spritesheet.png` : null;
}

/**
 * Returns public URL for preview.png.
 */
export function getVehiclePreviewUrl(idOrPath: string): string | null {
  const assetPath = resolveVehicleAssetPath(idOrPath);
  return assetPath ? `/vehicles/${assetPath}/preview.png` : null;
}

/**
 * Returns public URL for icon.png.
 */
export function getVehicleIconUrl(idOrPath: string): string | null {
  const assetPath = resolveVehicleAssetPath(idOrPath);
  return assetPath ? `/vehicles/${assetPath}/icon.png` : null;
}

/**
 * Returns public URL for meta.json.
 */
export function getVehicleMetaUrl(idOrPath: string): string | null {
  const assetPath = resolveVehicleAssetPath(idOrPath);
  return assetPath ? `/vehicles/${assetPath}/meta.json` : null;
}

/** Detail sheets baked by tools/props/cars.mjs keep the same footprint as the 48×40 offline frames. */
export function vehicleDensity(id: string): number {
  const path = resolveVehicleAssetPath(id);
  return path && !path.startsWith('noel/') && vehicleById(path) ? 3 : 1;
}

/**
 * Asynchronously loads a vehicle spritesheet Image.
 * Deduplicates in-flight requests and caches loaded images.
 */
export function loadVehicleSpritesheet(idOrPath: string, front = false): Promise<HTMLImageElement | null> {
  const assetPath = resolveVehicleAssetPath(idOrPath);
  if (!assetPath) return Promise.resolve(null);

  const key = front ? assetPath + ':front' : assetPath;
  const cached = spritesheetCache.get(key);
  if (cached) return Promise.resolve(cached);

  const inFlight = inFlightSpritesheets.get(key);
  if (inFlight) return inFlight;

  const url = front
    ? `/vehicles/${assetPath}/front.png`
    : vehicleDensity(assetPath) > 1
      ? `/vehicles/${assetPath}/detail.png`
      : getVehicleSpritesheetUrl(assetPath);
  if (!url) return Promise.resolve(null);

  const loadPromise = new Promise<HTMLImageElement | null>((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }

    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        spritesheetCache.set(key, img);
        inFlightSpritesheets.delete(key);
        resolve(img);
      };
      img.onerror = () => {
        inFlightSpritesheets.delete(key);
        resolve(null);
      };
      img.src = url;
    } catch {
      inFlightSpritesheets.delete(key);
      resolve(null);
    }
  });

  inFlightSpritesheets.set(key, loadPromise);
  return loadPromise;
}

/**
 * Asynchronously loads vehicle meta.json.
 */
export async function loadVehicleMetadata(idOrPath: string): Promise<VehicleAssetMetadata | null> {
  const assetPath = resolveVehicleAssetPath(idOrPath);
  if (!assetPath) return null;

  const cached = metadataCache.get(assetPath);
  if (cached) return cached;

  const url = getVehicleMetaUrl(assetPath);
  if (!url || typeof fetch === 'undefined') return null;

  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = (await res.json()) as VehicleAssetMetadata;
    metadataCache.set(assetPath, data);
    return data;
  } catch {
    return null;
  }
}

/**
 * Checks whether a vehicle's spritesheet is already cached in memory.
 */
export function isVehicleSpritesheetLoaded(idOrPath: string): boolean {
  const assetPath = resolveVehicleAssetPath(idOrPath);
  return Boolean(assetPath && spritesheetCache.has(assetPath));
}

/**
 * Returns cached spritesheet Image if available.
 */
export function getCachedVehicleSpritesheet(idOrPath: string): HTMLImageElement | null {
  const assetPath = resolveVehicleAssetPath(idOrPath);
  return assetPath ? (spritesheetCache.get(assetPath) ?? null) : null;
}

/**
 * Explicitly caches an image for testing or preloading.
 */
export function setCachedVehicleSpritesheet(idOrPath: string, img: HTMLImageElement): void {
  const assetPath = resolveVehicleAssetPath(idOrPath);
  if (assetPath) {
    spritesheetCache.set(assetPath, img);
  }
}

/**
 * Clears in-memory vehicle asset cache.
 */
export function clearVehicleAssetCache(): void {
  spritesheetCache.clear();
  inFlightSpritesheets.clear();
  metadataCache.clear();
}

/**
 * Preloads a list of vehicle spritesheets.
 */
export async function preloadVehicleAssets(ids: string[]): Promise<void> {
  await Promise.all(ids.map((id) => loadVehicleSpritesheet(id)));
}

/**
 * Blit one frame of a 4 × 4 atlas, without changing the texture dimensions after registration.
 */
function blitFrame(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dir: number,
  frame: number,
  density: number,
): void {
  const safeDir = ((dir % 4) + 4) % 4;
  const safeFrame = ((frame % 4) + 4) % 4;
  // A preloaded/cached sheet can still be the standard 192×160 atlas. Crop in source
  // pixels, then fit it to the existing texture without changing the sprite's scale.
  const w = (img.naturalWidth || img.width) / 4;
  const h = (img.naturalHeight || img.height) / 4;
  const targetW = 48 * density;
  const targetH = 40 * density;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.resetTransform?.();
  if (typeof ctx.clearRect === 'function') {
    ctx.clearRect(0, 0, targetW, targetH);
  }
  ctx.setTransform(targetW / w, 0, 0, targetH / h, 0, 0);
  try {
    ctx.drawImage(img, safeFrame * w, safeDir * h, w, h, 0, 0, w, h);
  } finally {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
}

/** Show an offline view immediately and repaint once the detailed sheet arrives. */
export function shopPicture(id: string, dir: number, redraw: () => void): HTMLCanvasElement {
  const density = vehicleDensity(id);
  const canvas = vehicleCanvas(id, dir, 0, density);
  if (density === 1) return canvas;
  const paint = (img: HTMLImageElement) => {
    const ctx = canvas.getContext('2d');
    if (ctx) blitFrame(ctx, img, dir, 0, density);
  };
  const cached = getCachedVehicleSpritesheet(id);
  if (cached) paint(cached);
  else
    void loadVehicleSpritesheet(id).then((img) => {
      if (!img) return;
      paint(img);
      redraw();
    });
  return canvas;
}

/**
 * Ensures a vehicle texture exists in the Phaser scene texture manager.
 *
 * Seamless zero-downtime lifecycle:
 * 1. If key already exists in scene.textures, returns key immediately.
 * 2. If not, synchronously registers a CanvasTexture with vehicleCanvas fallback.
 * 3. Kicks off async load of static PNG spritesheet.
 * 4. When PNG finishes loading, in-place overwrites the CanvasTexture context
 *    with frame (dir, frame) from the spritesheet and calls texture.refresh().
 */
export function ensureVehicleTexture(
  scene: Phaser.Scene,
  id: string,
  dir: number,
  frame = 0,
  front = false,
): string {
  if (rideOf(id)) return ensureRideTexture(scene, id, dir, frame, front);
  const key = `vehicle:${id}:${dir}:${frame}` + (front ? ':front' : '');
  if (scene.textures.exists(key)) return key;

  // Fallback canvas generated synchronously (zero downtime, no white screen)
  const density = vehicleDensity(id);
  const canvas = vehicleCanvas(id, dir, frame, density, front);

  // Check if spritesheet is already cached in memory
  const assetPath = resolveVehicleAssetPath(id);
  const cachedImg = assetPath ? spritesheetCache.get(front ? assetPath + ':front' : assetPath) : null;

  if (cachedImg) {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      blitFrame(ctx, cachedImg, dir, frame, density);
    }
    scene.textures.addCanvas(key, canvas);
    return key;
  }

  // Register canvas texture with fallback pixels
  scene.textures.addCanvas(key, canvas);

  // If asset path exists, initiate async background upgrade
  if (assetPath) {
    loadVehicleSpritesheet(assetPath, front)
      .then((img) => {
        if (!img) return;
        if (!scene.textures?.exists(key)) return;

        const currentTex = scene.textures.get(key) as unknown as
          | {
              getContext?: () => CanvasRenderingContext2D;
              refresh?: () => void;
            }
          | null
          | undefined;
        const ctx: CanvasRenderingContext2D | null =
          typeof currentTex?.getContext === 'function' ? currentTex.getContext() : canvas.getContext('2d');

        if (ctx) {
          blitFrame(ctx, img, dir, frame, density);
        }

        if (typeof currentTex?.refresh === 'function') {
          currentTex.refresh();
        }
      })
      .catch(() => {
        // Retain procedural fallback on error
      });
  }

  return key;
}
