/**
 * Isolated pixel-art thumbnails for apparel that has no LPC sprite twin.
 *
 * Shop items marked `custom-draw-needed` in CLOTHING_LPC_MAP (face bandage, starlight pin,
 * cyber wings, sparkle aura, magic orb) cannot use the isolated LPC compositor, so they used to
 * fall back to `chibiItemIcon`, which draws a full bald mannequin head under the accessory. This
 * module reuses the dedicated pixel-art routines already authored in `avatar.ts` and extracts ONLY
 * the accessory pixels, so the wardrobe/shop grid shows the item on transparency.
 *
 * Hats are NOT handled here any more — every hat maps to a real LPC pack sprite.
 *
 * Face accessories are ALWAYS isolated, even when they also map to a real LPC pack sprite for the
 * worn avatar: the card art must never show the brown mannequin bust behind a pair of glasses.
 * {@link chibiFaceIcon} covers every face sprite key `avatar.ts` understands (including the round
 * glasses, which keep a real LPC sheet); {@link isolatedItemIcon} covers the `custom-draw-needed`
 * items that only exist as bespoke art.
 *
 * Isolation works by rendering the same avatar twice — once with the slot empty and once
 * with the item equipped — and keeping every pixel the item added or repainted. Pixels the
 * body draws over the accessory (hidden parts, e.g. the inner edge of a wing) are naturally
 * excluded, and the final `outline` pass restores a crisp silhouette edge where the
 * accessory used to merge into the skin/head.
 */
import { CLOTHING_LPC_MAP, type Appearance } from '@cozy/game-data';
import { drawAvatar, type Dir } from './avatar';
import { INK, PixelGrid } from './pixel';

export type IsolatedItemSlot = 'hat' | 'face' | 'back';

/**
 * Fast square thumbnails for apparel that has no LPC sprite twin.
 *
 * Hats are deliberately NOT isolated here: the shop hat entries all resolve to real, hand-authored
 * LPC pack sprites (see CLOTHING_LPC_MAP), because the self-drawn/diff-extracted hat art looked bad.
 * Only face and back accessories without a catalog twin keep the bespoke pixel art.
 */
export const ISOLATED_ITEM_KINDS: Readonly<Record<IsolatedItemSlot, readonly string[]>> = {
  hat: [],
  // Every bespoke face accessory except the LPC-backed round glasses. These are hand-drawn
  // (`avatar.ts` / `chibi.ts`) with no faithful pack twin, so the card art isolates them on
  // transparency and the LPC avatar composites the same art (see `lpc-avatar.ts`).
  face: ['mustache', 'blush_anime', 'bandage', 'mask_kawaii', 'starlight_pin'],
  // Every back item is bespoke, hand-drawn pixel art (wings/auras). None map to an LPC sheet by
  // design, so all six are isolated from the hand-drawn avatar for transparent card art.
  back: ['wings_angel', 'wings_fairy', 'wings_cyber', 'wings_demon', 'sparkle_aura', 'magic_orb'],
};

/**
 * Every face-accessory sprite key `avatar.ts` draws (see its FACE ACCESSORIES block). These get an
 * isolated head-less card icon even when the worn avatar falls back to a real LPC pack sheet.
 */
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

/** True when `sprite` has bespoke isolated pixel art and no acceptable LPC equivalent. */
export function hasIsolatedItemArt(sprite: string, slot: IsolatedItemSlot): boolean {
  const kind = sprite.split(':')[0] ?? '';
  if (!ISOLATED_ITEM_KINDS[slot].includes(kind)) return false;
  const entry = CLOTHING_LPC_MAP[kind];
  return entry?.kind === 'custom-draw-needed' && entry.slot === slot;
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
