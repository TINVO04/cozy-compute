/** Card pictures of hand-drawn accessories, cut out of the figure that wears them. */
import type { Appearance } from '@cozy/game-data';
import { drawAvatar, type Dir } from './avatar';
import { INK, PixelGrid } from './pixel';

export type IsolatedItemSlot = 'hat' | 'face' | 'back';

export const ISOLATED_ITEM_KINDS: Readonly<Record<IsolatedItemSlot, readonly string[]>> = {
  hat: [],
  face: ['mustache', 'blush_anime', 'bandage', 'mask_kawaii', 'starlight_pin'],
  back: ['wings_angel', 'wings_fairy', 'wings_cyber', 'wings_demon', 'sparkle_aura', 'magic_orb'],
};

const CHIBI_FACE_KINDS = new Set([
  'glasses',
  'shades',
  'mustache',
  'blush_anime',
  'bandage',
  'eyepatch',
  'mask_kawaii',
  'starlight_pin',
]);

export function hasIsolatedItemArt(sprite: string, slot: IsolatedItemSlot): boolean {
  const kind = sprite.split(':')[0] ?? '';
  return ISOLATED_ITEM_KINDS[slot].includes(kind);
}

/** True when `avatar.ts` can draw this face accessory as bespoke pixel art. */
export function hasChibiFaceArt(sprite: string): boolean {
  return CHIBI_FACE_KINDS.has(sprite.split(':')[0] ?? '');
}

/** Minimal body the accessory rides on. Bald keeps hair from bleeding into the isolation diff. */
const BASE_APPEARANCE: Appearance = {
  skin: 0,
  hairStyle: 'bald',
  hairColor: 0,
  baseTop: 0,
};

/**
 * Diff-isolate one slot's pixels: render the avatar with the slot empty and with the item
 * equipped, keep every pixel the item added or repainted, then restore a crisp silhouette edge.
 */
function diffSlot(sprite: string, slot: IsolatedItemSlot, dir: Dir): PixelGrid | null {
  const base: Appearance = { ...BASE_APPEARANCE };
  if (slot === 'hat') base.hat = null;
  else if (slot === 'face') base.face = null;
  else base.back = null;
  const before = drawAvatar(base, dir, 0);
  const after = drawAvatar({ ...base, [slot]: sprite }, dir, 0);
  const out = new PixelGrid(after.w, after.h);
  let painted = false;
  for (let y = 0; y < after.h; y++) {
    for (let x = 0; x < after.w; x++) {
      const c = after.get(x, y);
      if (c && c !== before.get(x, y)) {
        out.set(x, y, c);
        painted = true;
      }
    }
  }
  if (!painted) return null;
  // Restore the silhouette edge where the accessory met the head/body (no outline in the diff).
  out.outline(INK);
  return out;
}

/**
 * The accessory pixels alone, on a transparent 16x28 grid, or null when the sprite is not an
 * isolated custom item (or the diff produced nothing).
 */
export function isolatedItemGrid(sprite: string, slot: IsolatedItemSlot, dir: Dir = 0): PixelGrid | null {
  if (!hasIsolatedItemArt(sprite, slot)) return null;
  return diffSlot(sprite, slot, dir);
}

/** Padded opaque bounds of a grid, or null when every pixel is transparent. */
function gridBounds(g: PixelGrid): { minX: number; minY: number; maxX: number; maxY: number } | null {
  let minX = g.w;
  let minY = g.h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      if (!g.get(x, y)) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  return maxX < 0 ? null : { minX, minY, maxX, maxY };
}

const iconCache = new Map<string, string>();
/** Largest integer pixel upscale, so a single pixel never becomes an ugly 15px block. */
const MAX_FIT = 8;

/** Scale an isolated grid into a `size`×`size` nearest-neighbour square data URL. */
function gridToIcon(grid: PixelGrid | null, size: number): string {
  if (!grid || typeof document === 'undefined') return '';
  const bbox = gridBounds(grid);
  if (!bbox) return '';
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const cropW = bbox.maxX - bbox.minX + 1;
  const cropH = bbox.maxY - bbox.minY + 1;
  // Integer upscale keeps the pixel grid even; 12% padding stops the outline hugging the edge.
  const fit = Math.max(1, Math.min(MAX_FIT, Math.floor(Math.min(size / cropW, size / cropH) * 0.88)));
  const dw = cropW * fit;
  const dh = cropH * fit;
  grid.drawTo(
    ctx,
    Math.floor((size - dw) / 2) - bbox.minX * fit,
    Math.floor((size - dh) / 2) - bbox.minY * fit,
    fit,
  );
  return canvas.toDataURL();
}

/**
 * Data URL of the isolated accessory icon, scaled to fill a `size`×`size` square with
 * nearest-neighbour crispness. Returns '' for sprites without bespoke isolated art.
 */
export function isolatedItemIcon(sprite: string, slot: IsolatedItemSlot, size = 64, dir: Dir = 0): string {
  const key = `iso|${sprite}|${slot}|${size}|${dir}`;
  const hit = iconCache.get(key);
  if (hit !== undefined) return hit;
  const url = gridToIcon(isolatedItemGrid(sprite, slot, dir), size);
  iconCache.set(key, url);
  return url;
}

/**
 * Head-less card icon for ANY face accessory `avatar.ts` draws — used by the shop grid so glasses,
 * masks, blush, eyepatches and pins never sit on a bare mannequin bust. Returns '' for unknown keys.
 */
export function chibiFaceIcon(sprite: string, size = 64, dir: Dir = 0): string {
  if (!hasChibiFaceArt(sprite)) return '';
  const key = `face|${sprite}|${size}|${dir}`;
  const hit = iconCache.get(key);
  if (hit !== undefined) return hit;
  const url = gridToIcon(diffSlot(sprite, 'face', dir), size);
  iconCache.set(key, url);
  return url;
}
