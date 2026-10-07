// Universal LPC character compositor for the web app.
// Draws an arbitrary stack of catalog layers at an exact integer scale, applying the
// project's "slim" proportion study (extra torso/leg rows, narrower silhouette).
import { CELL, frameRect, heightBands } from './renderer.mjs';

export const PACK = '/lpc-pack/';
export const VISIBLE_BODY = ['male', 'female', 'muscular', 'teen', 'child'];
export const NARROW_GROUPS = new Set(['body', 'torso', 'legs', 'feet']);
export const SKIN_TONES = ['#f6d3b3', '#e8b98f', '#c98f63', '#a66b43', '#7a4a2c', '#553220'];
export const HAIR_COLORS = [
  '#2b2320',
  '#6a3f24',
  '#c7853a',
  '#e9cf7d',
  '#b8b3ad',
  '#d2556a',
  '#4f6fd1',
  '#3e9b7a',
];
export const CLOTH_COLORS = [
  '#5b57a6',
  '#e0735b',
  '#3e9b7a',
  '#e6b84a',
  '#3a3f58',
  '#f2efe7',
  '#8b5a2b',
  '#b91c1c',
  '#0891b2',
  '#7c3aed',
];

const imageCache = new Map();
const tintCache = new Map();

export function loadImage(url) {
  if (imageCache.has(url)) return imageCache.get(url);
  const promise = new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Không tải được ${url}`));
    image.src = url;
  });
  imageCache.set(url, promise);
  return promise;
}

/** Recolor a grayscale-ish sheet by luminance, keeping dark outlines and alpha intact. */
export function tinted(image, tint) {
  const key = `${image.src}|${tint}`;
  if (tintCache.has(key)) return tintCache.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const rgb = hexToRgb(tint);
  for (let i = 0; i < data.data.length; i += 4) {
    if (!data.data[i + 3]) continue;
    const r = data.data[i],
      g = data.data[i + 1],
      b = data.data[i + 2];
    const luminance = (r + g + b) / 3;
    if (luminance < 48) continue;
    const value = luminance / 255;
    data.data[i] = Math.round(rgb[0] * value);
    data.data[i + 1] = Math.round(rgb[1] * value);
    data.data[i + 2] = Math.round(rgb[2] * value);
  }
  ctx.putImageData(data, 0, 0);
  tintCache.set(key, canvas);
  return canvas;
}

export function hexToRgb(hex) {
  const value = hex.replace('#', '');
  return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
}

export function resolvePath(item, body) {
  if (item.paths?.[body]) return item.paths[body];
  const keys = Object.keys(item.paths ?? {});
  return keys.length ? item.paths[keys[0]] : null;
}

export function sheetUrl(item, body, action, variant) {
  const base = resolvePath(item, body);
  if (!base) return null;
  return variant ? `${PACK}${base}${action}/${variant}.png` : `${PACK}${base}${action}.png`;
}

export function supportsAction(item, action) {
  return !item.animations?.length || item.animations.includes(action);
}

/** Pick the colour source for a layer: a pre-rendered variant or a runtime tint. */
export function colorFor(entry, state) {
  const { item } = entry;
  if (item.variants?.length) return { variant: entry.variant ?? item.variants[0] };
  if (entry.tint) return { tint: entry.tint };
  if (item.matchBodyColor || item.material === 'body') return { tint: state.skin };
  if (item.material === 'hair' || item.group === 'hair') return { tint: state.hair };
  if (item.material === 'cloth' || item.material) return { tint: state.cloth };
  return {};
}

function narrowColumns(width = 54) {
  return Array.from({ length: width }, (_, x) => ({
    sx: Math.floor(((x + 0.5) * CELL) / width),
    tx: x + (CELL - width) / 2,
    w: 1,
  }));
}
const FULL_COLUMNS = [{ sx: 0, tx: 0, w: CELL }];

/**
 * Draw an ordered layer stack. Entries: { item, body, variant?, tint?, z? }.
 * The body base must be included by the caller. Returns the number of drawn layers.
 */
export async function drawStack(ctx, entries, opts) {
  const { action = 'walk', direction = 'down', frame = 0, scale = 2, x = 0, y = 0, build = 'slim' } = opts;
  const rect = frameRect(action, direction, frame);
  const bands = heightBands(action, build);
  const ordered = [...entries].sort((a, b) => (a.z ?? a.item.z ?? 0) - (b.z ?? b.item.z ?? 0));
  ctx.imageSmoothingEnabled = false;
  let drawn = 0;
  for (const entry of ordered) {
    const { item } = entry;
    if (!supportsAction(item, action)) continue;
    const color = colorFor(entry, opts.state ?? {});
    const url = sheetUrl(item, entry.body, action, color.variant);
    if (!url) continue;
    let src;
    try {
      const image = await loadImage(url);
      src = color.tint ? tinted(image, color.tint) : image;
    } catch {
      continue;
    }
    const columns = NARROW_GROUPS.has(item.group) ? narrowColumns() : FULL_COLUMNS;
    for (const band of bands)
      for (const column of columns)
        ctx.drawImage(
          src,
          rect.x + column.sx,
          rect.y + band.sourceY,
          column.w,
          band.height,
          Math.round(x) + column.tx * scale,
          Math.round(y) + band.targetY * scale,
          column.w * scale,
          band.height * scale,
        );
    drawn++;
  }
  return drawn;
}

export const LPC_FACINGS = [
  { dir: 'down', label: 'Trước' },
  { dir: 'left', label: 'Trái' },
  { dir: 'right', label: 'Phải' },
  { dir: 'up', label: 'Sau' },
];
