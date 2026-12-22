import type Phaser from 'phaser';
import { INK, PixelGrid, shade } from './pixel';

/**
 * Task 35 — Pixel-art porcelain toilet & public restroom props.
 *
 * The toilet is baked as TWO textures that share one 24×32 logical canvas: the cistern, raised
 * lid and seat back (`…-back`) and the seat front, bowl wall, pedestal
 * and floor shadow (`…-front`). The sitter faces the camera and is drawn over both halves; the
 * split only lets other scenes put something between them.
 *
 * Both halves keep the full logical canvas so they can share one display origin (`0.5, 1` at the
 * ground line) and stay pixel-aligned no matter which layer is visible.
 */

/** Texture key for the toilet's rear half (cistern + raised lid + seat back). */
export const TOILET_BACK_KEY = 'restroom:toilet-back';
/** Texture key for the toilet's front half (seat front + bowl + pedestal + floor shadow). */
export const TOILET_FRONT_KEY = 'restroom:toilet-front';
/** Hanging/public "WC" signboard. */
export const TOILET_SIGN_KEY = 'restroom:sign';
/** Checkerboard porcelain floor tile for the restroom hut. */
export const TOILET_FLOOR_KEY = 'restroom:floor';

/** Headline alias: the porcelain toilet body. */
export const TOILET_TEXTURE_KEY = TOILET_BACK_KEY;

/** Logical (pre-scale) canvas of the toilet plus the row where the two layers are cut. */
export const TOILET_ART = { w: 24, h: 32, split: 20 } as const;
/** Every bathroom prop is rendered at 2× so the porcelain reads crisp next to the LPC avatars. */
export const TOILET_SCALE = 2;
/** Display size of one toilet sprite in world pixels, used by the placement maths. */
export const TOILET_DISPLAY = {
  w: TOILET_ART.w * TOILET_SCALE,
  h: TOILET_ART.h * TOILET_SCALE,
} as const;

const PORCELAIN = '#f4f8fc';
const PORCELAIN_HI = '#ffffff';
/** Slightly toned porcelain used for the cistern body so the tank separates from the white seat. */
const PORCELAIN_BODY = '#e7eef5';
const PORCELAIN_LO = '#d3dee8';
const PORCELAIN_EDGE = '#bfcad6';
const WATER = '#a8cbdd';
const WATER_HI = '#d9edf7';
const WATER_LO = '#7fa8be';
/** Far wall of the bowl, seen above the water line — sells the depth of the opening. */
const BOWL_WALL = '#6d7d8c';
const CHROME = '#c3cbd4';
const CHROME_HI = '#e8edf2';
const CHROME_LO = '#98a2ad';
/** Hairline drawn between two porcelain parts so the tank, lid and seat stay separable. */
const SEAM = '#8d99a5';
/** Shadowed wall inside the bowl opening; the contrast that makes the prop read as a toilet. */
const BOWL_DARK = '#4d5c6a';
const SHADOW = 'rgba(22, 28, 36, 0.22)';
const SIGN_BLUE = '#1f5fa9';
const SIGN_BLUE_DEEP = '#17457c';

function createCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return c;
}

/** Stamps a compact 5-px-wide pixel font glyph (# = lit). */
function stampGlyph(g: PixelGrid, rows: readonly string[], x: number, y: number, color: string) {
  rows.forEach((row, j) => {
    [...row].forEach((ch, i) => {
      if (ch === '#') g.set(x + i, y + j, color);
    });
  });
}

/**
 * The complete porcelain toilet, drawn back-to-front in one logical grid: cistern → flush lever →
 * raised lid → seat ring → dark bowl opening → water → bowl wall → pedestal. Neighbouring parts
 * are separated by a one-pixel {@link SEAM} hairline (not ink) so all the bone-white porcelain
 * still reads apart, and the whole prop is inked only once at the end.
 */
export function toiletGrid(): PixelGrid {
  const { w, h } = TOILET_ART;
  const g = new PixelGrid(w, h);
  /** Outlined ellipse: `SEAM` border ring with a lighter fill inset inside it. */
  const oval = (cx: number, cy: number, rx: number, ry: number, fill: string) => {
    g.ellipse(cx, cy, rx, ry, SEAM);
    g.ellipse(cx, cy, rx - 0.7, ry - 0.7, fill);
  };

  // Cistern (két nước): a flat blue-grey body under a white overhanging lid slab, so the tank
  // reads as its own object next to the white seat.
  g.rect(3, 1, 17, 3, PORCELAIN_HI);
  g.rect(3, 3, 17, 1, PORCELAIN_LO);
  g.rect(4, 4, 15, 6, PORCELAIN_BODY);
  g.rect(4, 4, 2, 6, PORCELAIN_HI);
  g.rect(17, 4, 2, 6, PORCELAIN_LO);
  // Flush lever (cần gạt xả nước) on the right shoulder of the tank face.
  g.rect(14, 6, 4, 1, CHROME);
  g.rect(14, 6, 2, 1, CHROME_HI);
  g.rect(17, 7, 2, 2, CHROME_LO);

  // Raised lid (nắp mở) leaning forward over the cistern — a white slab with a shaded underside.
  oval(12, 11, 7.4, 3.4, PORCELAIN_HI);
  g.ellipse(12, 12.9, 6.6, 1.2, PORCELAIN_LO);

  // Seat ring (vành ngồi) — a wide rim so it still frames the sitter's hips.
  oval(12, 18.6, 8.4, 4.6, PORCELAIN);
  g.ellipse(12, 17.2, 7.6, 3.2, PORCELAIN_HI);
  g.ellipse(12, 21.6, 7.2, 1.2, PORCELAIN_LO);
  // Bowl opening: a shadowed well ringed by a hairline, then the water resting inside it.
  oval(12, 18.6, 5.6, 3.4, BOWL_DARK);
  g.ellipse(12, 17.6, 4.6, 1.8, BOWL_WALL);
  g.ellipse(12, 19.4, 4.4, 2.4, WATER);
  g.ellipse(11, 18.6, 2.6, 1.2, WATER_HI);
  g.ellipse(12, 20.6, 3.4, 1, WATER_LO);

  // Bowl front wall (thân bồn cầu) — a tapered trapezoid running toward the camera.
  g.rect(5, 23, 14, 1, PORCELAIN_EDGE);
  for (const [y, x0, x1] of [
    [23, 6, 17],
    [24, 6, 17],
    [25, 7, 16],
    [26, 7, 16],
  ] as const) {
    g.rect(x0, y, x1 - x0 + 1, 1, PORCELAIN);
    g.rect(x0, y, 2, 1, PORCELAIN_HI);
    g.rect(x1 - 1, y, 2, 1, PORCELAIN_LO);
  }

  // Pedestal foot (chân đế) the bowl stands on.
  g.rect(8, 27, 8, 1, PORCELAIN_EDGE);
  g.rect(9, 28, 6, 2, PORCELAIN);
  g.rect(9, 28, 1, 2, PORCELAIN_HI);
  g.rect(14, 28, 1, 2, PORCELAIN_LO);
  g.rect(8, 30, 8, 1, PORCELAIN_LO);

  // One crisp silhouette outline around the whole prop.
  g.outline(INK);
  return g;
}

/** One half of {@link toiletGrid}, padded back to the full canvas so both layers align. */
export function toiletLayerGrid(side: 'back' | 'front'): PixelGrid {
  const { w, h, split } = TOILET_ART;
  const full = toiletGrid();
  const out = new PixelGrid(w, h);
  for (let y = 0; y < h; y++) {
    const keep = side === 'back' ? y < split : y >= split;
    if (!keep) continue;
    for (let x = 0; x < w; x++) out.set(x, y, full.get(x, y));
  }
  return out;
}

/** Renders one toilet layer at `scale`, with the soft floor shadow baked under the front half. */
export function paintToiletLayer(side: 'back' | 'front', scale = TOILET_SCALE): HTMLCanvasElement {
  const { w, h } = TOILET_ART;
  const canvas = createCanvas(w * scale, h * scale);
  const ctx = canvas.getContext('2d')!;
  if (side === 'front') {
    ctx.save();
    ctx.fillStyle = SHADOW;
    ctx.beginPath();
    ctx.ellipse(12 * scale, 30.6 * scale, 10 * scale, 3 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  toiletLayerGrid(side).drawTo(ctx, 0, 0, scale);
  return canvas;
}

/** "WC" letters used by {@link paintToiletSign}. */
export const WC_GLYPHS = {
  W: ['#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  C: ['.###.', '#...#', '#....', '#....', '#...#', '.###.'],
} as const;

/**
 * "WC" signboard: a blue board with a white frame, pixel lettering and a tiny toilet pictogram.
 * Logical 20×14 → 40×28 px, hung on the restroom's back wall.
 */
export function paintToiletSign(scale = TOILET_SCALE): HTMLCanvasElement {
  const W = 20;
  const H = 14;
  const g = new PixelGrid(W, H);
  g.rect(0, 0, W, H, SIGN_BLUE);
  g.rect(0, 0, W, 1, shade(SIGN_BLUE, 0.18));
  g.rect(0, H - 1, W, 1, SIGN_BLUE_DEEP);
  // White frame just inside the board.
  g.rect(1, 1, 1, H - 2, '#ffffff');
  g.rect(W - 2, 1, 1, H - 2, '#ffffff');
  g.rect(1, 1, W - 2, 1, '#ffffff');
  g.rect(1, H - 2, W - 2, 1, '#ffffff');
  stampGlyph(g, WC_GLYPHS.W, 3, 4, '#ffffff');
  stampGlyph(g, WC_GLYPHS.C, 9, 4, '#ffffff');
  // Pictogram: a squat bowl with a cistern, hand-drawn to stay pixel-crisp.
  g.rect(15, 4, 3, 2, '#ffffff');
  g.ellipse(15, 8, 2.4, 2.2, '#ffffff');
  g.ellipse(15, 8, 1.4, 1.2, SIGN_BLUE);
  return g.toCanvas(scale);
}

/** Porcelain checkerboard floor tile (16×16 logical → one 32 px world tile at 2×). */
export function paintToiletFloor(scale = TOILET_SCALE): HTMLCanvasElement {
  const g = new PixelGrid(16, 16);
  const light = '#eef3f4';
  const dark = '#dbe7e8';
  const grout = '#c3d2d3';
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const checker = (Math.floor(x / 8) + Math.floor(y / 8)) % 2 === 0;
      g.set(x, y, checker ? light : dark);
    }
  }
  for (let i = 0; i < 16; i += 8) {
    g.rect(0, i, 16, 1, grout);
    g.rect(i, 0, 1, 16, grout);
  }
  return g.toCanvas(scale);
}

/** Idempotently registers the toilet body textures and returns the back-layer key. */
export function ensureToiletTexture(scene: Phaser.Scene): string {
  if (!scene.textures.exists(TOILET_BACK_KEY)) {
    scene.textures.addCanvas(TOILET_BACK_KEY, paintToiletLayer('back'));
  }
  if (!scene.textures.exists(TOILET_FRONT_KEY)) {
    scene.textures.addCanvas(TOILET_FRONT_KEY, paintToiletLayer('front'));
  }
  return TOILET_BACK_KEY;
}

/** Same as {@link ensureToiletTexture} but also builds the WC sign and the tiled floor. */
export function ensureRestroomTextures(scene: Phaser.Scene): string {
  const key = ensureToiletTexture(scene);
  if (!scene.textures.exists(TOILET_SIGN_KEY)) {
    scene.textures.addCanvas(TOILET_SIGN_KEY, paintToiletSign());
  }
  if (!scene.textures.exists(TOILET_FLOOR_KEY)) {
    scene.textures.addCanvas(TOILET_FLOOR_KEY, paintToiletFloor());
  }
  return key;
}
