// Layered Universal LPC renderer for the in-world avatar.
// Composites the server-validated `appearance.lpc` look plus mapped equipped items into a
// 3-frame x 4-direction Phaser canvas texture. The "slim" proportion adds 8 torso/leg rows,
// so each frame is 64x72 (feet anchored at the bottom).
import {
  HAIR_COLORS,
  LPC_CLOTH_COLORS,
  SKIN_TONES,
  normalizeRodId,
  type Appearance,
  type LpcLook,
} from '@cozy/game-data';
import type Phaser from 'phaser';

export const LPC_CELL = 64;
export const LPC_FRAME_H = 72;
export const LPC_EXTRA_ROWS = 8;
const LPC_WALK_COLUMNS = [1, 3, 5];
const DIR_NAMES: Record<number, string> = { 0: 'down', 1: 'left', 2: 'right', 3: 'up' };
const NARROW_GROUPS = new Set(['body', 'torso', 'legs', 'feet']);

export interface CatalogItem {
  id: string;
  name: string;
  type: string;
  group: string;
  z: number;
  z2?: number | null;
  paths: Record<string, string>;
  paths2?: Record<string, string> | null;
  variants: string[];
  animations: string[];
  material?: string | null;
  matchBodyColor?: boolean;
}
type Entry = { item: CatalogItem; body: string; z: number; variant?: string; tint?: string };

/** Shop clothing kind -> LPC catalog id. Items missing from the catalog are simply skipped. */
const HAT_MAP: Record<string, string> = {
  beanie: 'headwear/coverings/hoods/hat_hood_cloth',
  cap: 'headwear/hats/caps/hat_cap_leather',
  chef: 'headwear/hats/formal/hat_formal_bowler',
  cone: 'headwear/hats/magic/hat_magic_wizard',
  crown: 'headwear/hats/formal/hat_formal_crown',
  cat_ears: 'headwear/coverings/headbands/hat_headband_tied',
  straw_summer: 'headwear/hats/tricorne/hat_tricorne',
  witch_cosmic: 'headwear/hats/magic/hat_magic_celestial',
  beret_artist: 'headwear/hats/formal/hat_formal_bowler',
  halo_angel: 'headwear/hats/formal/hat_formal_tiara',
};
const TOP_MAP: Record<string, string> = {
  hoodie: 'torso/shirts/longsleeve/torso_clothes_longsleeve',
  tee: 'torso/shirts/shortsleeve/torso_clothes_tshirt',
  raincoat: 'torso/jacket/torso_jacket_trench',
  suit: 'torso/jacket/torso_jacket_frock',
  sweater: 'torso/shirts/longsleeve/torso_clothes_longsleeve2',
  kimono: 'torso/dresses/kimono/dress_kimono',
  cyber_jacket: 'torso/jacket/torso_jacket_collared',
  sailor_uniform: 'torso/shirts/shortsleeve/torso_clothes_shortsleeve',
  overalls: 'torso/aprons/torso_aprons_overalls',
};
const FACE_MAP: Record<string, string> = {
  glasses: 'headwear/accessories/glasses/facial_glasses',
  shades: 'headwear/accessories/glasses/facial_glasses_sunglasses',
  mustache: 'hair/mustaches/beards_mustache',
  eyepatch: 'headwear/accessories/eyepatch/facial_eyepatch_ambi',
  mask_kawaii: 'headwear/accessories/facial_mask_plain',
  blush_anime: 'headwear/accessories/facial_mask_plain',
};

const imageCache = new Map<string, Promise<HTMLImageElement>>();
const tintCache = new Map<string, HTMLCanvasElement>();
let catalogPromise: Promise<Map<string, CatalogItem>> | null = null;

function loadImage(url: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(url);
  if (cached) return cached;
  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(url));
    image.src = url;
  });
  imageCache.set(url, promise);
  return promise;
}

function hexToRgb(hex: string): [number, number, number] {
  const v = hex.replace('#', '');
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

function tinted(image: HTMLImageElement, tint: string): HTMLCanvasElement {
  const key = `${image.src}|${tint}`;
  const cached = tintCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(image, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const rgb = hexToRgb(tint);
  for (let i = 0; i < data.data.length; i += 4) {
    const r = data.data[i]!;
    const g = data.data[i + 1]!;
    const b = data.data[i + 2]!;
    if (!data.data[i + 3]) continue;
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

export function loadLpcCatalog(): Promise<Map<string, CatalogItem>> {
  if (!catalogPromise) {
    catalogPromise = fetch('/lpc/catalog.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('catalog'))))
      .then((data: { items: CatalogItem[] }) => new Map(data.items.map((i) => [i.id, i])));
  }
  return catalogPromise;
}

function sprite(map: Record<string, string>, sprite: string | null | undefined): string | null {
  if (!sprite) return null;
  return map[sprite.split(':')[0]!] ?? null;
}
function spriteColor(sprite: string | null | undefined): string | undefined {
  return sprite?.split(':')[1];
}

export function buildLpcEntries(a: Appearance, byId: Map<string, CatalogItem>): Entry[] {
  const lpc: LpcLook | null | undefined = a.lpc;
  if (!lpc) return [];
  const list: Entry[] = [];
  const skin = SKIN_TONES[a.skin] ?? SKIN_TONES[1];
  const hair = HAIR_COLORS[a.hairColor] ?? HAIR_COLORS[1];
  const cloth = (i: number) => LPC_CLOTH_COLORS[i] ?? LPC_CLOTH_COLORS[0];
  const base = byId.get('body/body');
  if (base) list.push({ item: base, body: lpc.body, z: base.z, tint: skin });
  const add = (id: string | null, tint: string | undefined, overrideZ?: number) => {
    if (!id) return;
    const item = byId.get(id);
    if (!item) return;
    const push = (it: CatalogItem, z: number) =>
      list.push({ item: it, body: lpc.body, z: overrideZ ?? z, tint });
    if (item.paths) push(item, item.z);
    if (item.paths2) push({ ...item, paths: item.paths2 }, item.z2 ?? item.z);
  };
  const head = byId.get(lpc.head);
  if (head) add(lpc.head, skin);
  add(lpc.hair, hair);
  add(lpc.pants, cloth(lpc.pantsColor));
  add(lpc.shoes, cloth(lpc.shoesColor));
  add(lpc.top, cloth(lpc.topColor));
  add(lpc.hat, undefined);
  add(lpc.face, undefined);
  // Equipped shop items override the look and stay meaningful purchases.
  add(sprite(HAT_MAP, a.hat), spriteColor(a.hat));
  add(sprite(TOP_MAP, a.top), spriteColor(a.top) ?? cloth(lpc.topColor), 40);
  add(sprite(FACE_MAP, a.face), spriteColor(a.face), 130);
  return list;
}

/** Approximate RGB for LPC variant names, used to pick the closest pre-rendered colour. */
const VARIANT_RGB: Record<string, [number, number, number]> = {
  black: [26, 26, 26],
  white: [242, 239, 231],
  gray: [128, 128, 128],
  dark_gray: [77, 77, 77],
  slate: [90, 100, 115],
  charcoal: [54, 58, 66],
  bluegray: [120, 140, 160],
  brown: [139, 90, 43],
  dark_brown: [90, 58, 34],
  light_brown: [196, 154, 108],
  tan: [210, 180, 140],
  walnut: [94, 62, 40],
  leather: [124, 78, 52],
  maroon: [128, 0, 0],
  red: [200, 40, 40],
  rose: [225, 100, 130],
  pink: [240, 140, 190],
  orange: [230, 130, 40],
  yellow: [230, 200, 60],
  gold: [212, 175, 55],
  green: [60, 150, 70],
  forest: [34, 90, 50],
  teal: [40, 150, 150],
  sky: [110, 180, 230],
  blue: [60, 90, 200],
  navy: [30, 45, 90],
  purple: [120, 60, 180],
  lavender: [180, 150, 220],
  blonde: [230, 210, 120],
  sandy: [220, 190, 140],
  ginger: [200, 110, 50],
  carrot: [230, 120, 40],
  chestnut: [120, 70, 40],
  raven: [30, 25, 30],
  ash: [150, 150, 150],
  platinum: [230, 230, 225],
  silver: [190, 195, 200],
  iron: [110, 115, 120],
  steel: [150, 160, 170],
  bronze: [170, 120, 60],
  copper: [180, 110, 70],
  brass: [190, 150, 60],
};

function nearestVariant(variants: string[], tint: string | undefined): string {
  if (!tint) return variants[0]!;
  const [tr, tg, tb] = hexToRgb(tint);
  let best = variants[0]!;
  let bestDist = Infinity;
  for (const name of variants) {
    const rgb = VARIANT_RGB[name];
    if (!rgb) continue;
    const d = (rgb[0] - tr) ** 2 + (rgb[1] - tg) ** 2 + (rgb[2] - tb) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = name;
    }
  }
  return best;
}

function narrowColumns(): { sx: number; tx: number; w: number }[] {
  const width = 54;
  return Array.from({ length: width }, (_, x) => ({
    sx: Math.floor(((x + 0.5) * LPC_CELL) / width),
    tx: x + (LPC_CELL - width) / 2,
    w: 1,
  }));
}

/** Tail-extend a layer without resizing the head: insert whole pixel rows in the torso/legs. */
function heightBands(rows: number[]) {
  const bands: { sourceY: number; height: number; targetY: number }[] = [];
  let start = 0;
  let added = 0;
  for (const row of rows) {
    bands.push({ sourceY: start, height: row + 1 - start, targetY: start + added - rows.length });
    added++;
    bands.push({ sourceY: row, height: 1, targetY: row + added - rows.length });
    start = row + 1;
  }
  bands.push({ sourceY: start, height: LPC_CELL - start, targetY: start + added - rows.length });
  return bands;
}
const WALK_ROWS = [36, 39, 46, 48, 50, 52, 54, 55];

async function drawEntries(
  ctx: CanvasRenderingContext2D,
  entries: Entry[],
  direction: string,
  column: number,
  x: number,
  y: number,
) {
  const row = ['up', 'left', 'down', 'right'].indexOf(direction);
  const ordered = [...entries].sort((p, q) => p.z - q.z);
  ctx.imageSmoothingEnabled = false;
  const narrow = narrowColumns();
  const bands = heightBands(WALK_ROWS);
  for (const entry of ordered) {
    const { item } = entry;
    if (item.animations.length && !item.animations.includes('walk')) continue;
    const base = item.paths[entry.body] ?? Object.values(item.paths)[0];
    if (!base) continue;
    // Variant-only items ship pre-rendered colours; single-colour items are tinted at runtime.
    const variant =
      entry.variant ?? (item.variants.length ? nearestVariant(item.variants, entry.tint) : null);
    const url = variant ? `/lpc-pack/${base}walk/${variant}.png` : `/lpc-pack/${base}walk.png`;
    let image: HTMLImageElement;
    try {
      image = await loadImage(url);
    } catch {
      continue;
    }
    const src: CanvasImageSource = entry.tint && !item.variants.length ? tinted(image, entry.tint) : image;
    const sx = column * LPC_CELL;
    const sy = row * LPC_CELL;
    const cols = NARROW_GROUPS.has(item.group) ? narrow : [{ sx: 0, tx: 0, w: LPC_CELL }];
    for (const band of bands)
      for (const col of cols)
        ctx.drawImage(
          src,
          sx + col.sx,
          sy + band.sourceY,
          col.w,
          band.height,
          Math.round(x) + col.tx,
          Math.round(y) + band.targetY,
          col.w,
          band.height,
        );
  }
}

/** Creates (once) a layered LPC texture for an appearance and its four walk animations. */
export function ensureLpcAvatarTexture(scene: Phaser.Scene, a: Appearance, key: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = LPC_CELL * 3;
  canvas.height = LPC_FRAME_H * 4;
  const tex = scene.textures.addCanvas(key, canvas)!;
  for (let d = 0; d < 4; d++)
    for (let f = 0; f < 3; f++) tex.add(d * 3 + f, 0, f * LPC_CELL, d * LPC_FRAME_H, LPC_CELL, LPC_FRAME_H);
  for (let d = 0; d < 4; d++) {
    if (scene.anims.exists(`${key}:walk${d}`)) continue;
    scene.anims.create({
      key: `${key}:walk${d}`,
      frames: [1, 0, 2, 0].map((f) => ({ key, frame: d * 3 + f })),
      frameRate: 8,
      repeat: -1,
    });
  }
  void (async () => {
    try {
      const byId = await loadLpcCatalog();
      const entries = buildLpcEntries(a, byId);
      const ctx = canvas.getContext('2d')!;
      for (let d = 0; d < 4; d++)
        for (let f = 0; f < 3; f++) {
          await drawEntries(
            ctx,
            entries,
            DIR_NAMES[d]!,
            LPC_WALK_COLUMNS[f]!,
            f * LPC_CELL,
            d * LPC_FRAME_H + LPC_EXTRA_ROWS,
          );
        }
      tex.refresh();
    } catch {
      /* keep the blank texture; the next appearance change retries */
    }
  })();
  return key;
}

/** Async LPC portrait data URL for UI surfaces. Resolves to '' if the pack is unavailable. */
export async function lpcAvatarPortrait(a: Appearance, scale = 4): Promise<string> {
  if (!a.lpc) return '';
  const byId = await loadLpcCatalog();
  const entries = buildLpcEntries(a, byId);
  const canvas = document.createElement('canvas');
  canvas.width = LPC_CELL;
  canvas.height = LPC_FRAME_H;
  const ctx = canvas.getContext('2d')!;
  await drawEntries(ctx, entries, 'down', 1, 0, LPC_EXTRA_ROWS);
  if (a.rod && !a.heldFish && !a.isFishing) {
    drawLpcRod(ctx, a.rod, LPC_EXTRA_ROWS);
  }
  const out = document.createElement('canvas');
  out.width = LPC_CELL * scale;
  out.height = LPC_FRAME_H * scale;
  const octx = out.getContext('2d')!;
  octx.imageSmoothingEnabled = false;
  octx.drawImage(canvas, 0, 0, out.width, out.height);
  return out.toDataURL();
}

/** Draws the equipped fishing rod slung diagonally across the LPC avatar's back. */
export function drawLpcRod(ctx: CanvasRenderingContext2D, rawRodId: string, extraRows = LPC_EXTRA_ROWS) {
  const rodId = normalizeRodId(rawRodId);
  const colors: Record<string, { body: string; accent: string; glow?: string }> = {
    rod_twig: { body: '#854d0e', accent: '#65a30d' },
    rod_wooden: { body: '#b45309', accent: '#d97706' },
    rod_fiberglass: { body: '#0284c7', accent: '#38bdf8', glow: '#38bdf8' },
    rod_pro_carbon: { body: '#1e293b', accent: '#ef4444', glow: '#a855f7' },
    rod_golden_legend: { body: '#f59e0b', accent: '#fef08a', glow: '#f59e0b' },
    rod_abyssal: { body: '#581c87', accent: '#06b6d4', glow: '#8b5cf6' },
  };
  const visual = colors[rodId] ?? colors.rod_twig!;

  ctx.save();
  // Handle / grip at hip
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#1e293b';
  ctx.beginPath();
  ctx.moveTo(18, 54 + extraRows);
  ctx.lineTo(22, 48 + extraRows);
  ctx.stroke();

  // Rod shaft extending diagonally past right shoulder
  ctx.lineWidth = 2;
  ctx.strokeStyle = visual.body;
  ctx.beginPath();
  ctx.moveTo(22, 48 + extraRows);
  ctx.lineTo(47, 8);
  ctx.stroke();

  // Guide rings & thread accents
  ctx.fillStyle = visual.accent;
  ctx.fillRect(28, 38 + Math.floor(extraRows * 0.7), 2, 2);
  ctx.fillRect(35, 27 + Math.floor(extraRows * 0.4), 2, 2);
  ctx.fillRect(42, 16, 2, 2);

  // Tip
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(46, 7, 2, 2);

  // Glowing tip for high-tier rods
  if (visual.glow) {
    ctx.shadowColor = visual.glow;
    ctx.shadowBlur = 8;
    ctx.fillStyle = visual.accent;
    ctx.beginPath();
    ctx.arc(47, 8, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Fast square thumbnail of an item shown on a minimal mannequin, used by the visual pickers.
 * Uses the untransformed frame (single band, full cell) so a whole grid renders quickly.
 */
export async function lpcItemThumb(
  item: CatalogItem,
  slot: string,
  look: LpcLook,
  skin: number,
  hairColor: number,
  clothTint: string,
): Promise<string> {
  const key = `${item.id}|${slot}|${look.body}|${skin}|${hairColor}|${clothTint}`;
  const cached = thumbCache.get(key);
  if (cached) return cached;
  const byId = await loadLpcCatalog();
  const skinHex = SKIN_TONES[skin] ?? SKIN_TONES[1];
  const hairHex = HAIR_COLORS[hairColor] ?? HAIR_COLORS[1];
  const itemTint =
    item.matchBodyColor || item.material === 'body'
      ? skinHex
      : item.group === 'hair'
        ? hairHex
        : item.material
          ? clothTint
          : '';
  const context: { id: string | null | undefined; tint: string }[] = [{ id: 'body/body', tint: skinHex }];
  if (['head', 'hair', 'hat', 'face'].includes(slot)) context.push({ id: look.head, tint: skinHex });
  if (['hair', 'hat'].includes(slot)) context.push({ id: look.hair, tint: hairHex });
  const layers = [...context, { id: item.id, tint: itemTint }]
    .map((c) => ({ item: byId.get(c.id ?? ''), tint: c.tint }))
    .filter((c): c is { item: CatalogItem; tint: string } => Boolean(c.item))
    .sort((a, b) => a.item.z - b.item.z);
  const canvas = document.createElement('canvas');
  canvas.width = LPC_CELL;
  canvas.height = LPC_CELL;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  for (const { item: it, tint } of layers) {
    const base = it.paths[look.body] ?? Object.values(it.paths)[0];
    if (!base) continue;
    const variant = it.variants.length ? nearestVariant(it.variants, tint || undefined) : null;
    const url = variant ? `/lpc-pack/${base}walk/${variant}.png` : `/lpc-pack/${base}walk.png`;
    let image: HTMLImageElement;
    try {
      image = await loadImage(url);
    } catch {
      continue;
    }
    const src: CanvasImageSource = tint && !it.variants.length ? tinted(image, tint) : image;
    ctx.drawImage(src, 0, 2 * LPC_CELL, LPC_CELL, LPC_CELL, 0, 0, LPC_CELL, LPC_CELL);
  }
  const scale = 2;
  const out = document.createElement('canvas');
  out.width = LPC_CELL * scale;
  out.height = LPC_CELL * scale;
  const octx = out.getContext('2d')!;
  octx.imageSmoothingEnabled = false;
  octx.drawImage(canvas, 0, 0, out.width, out.height);
  const data = out.toDataURL();
  thumbCache.set(key, data);
  return data;
}

const thumbCache = new Map<string, string>();
