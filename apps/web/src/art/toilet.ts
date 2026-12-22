import type Phaser from 'phaser';
import { PixelGrid, shade } from './pixel';

/**
 * Restroom props. The toilet is a 3D render (`tools/props/toilet.mjs`) at the characters' own pixel
 * size: frame 0 at rest, the rest a flush. The sign and the floor are drawn here.
 */
export const TOILET_KEY = 'restroom:toilet';
export const TOILET_FLUSH_ANIM = 'restroom:flush';
/** One frame, in world pixels. */
export const TOILET_DISPLAY = { w: 48, h: 64 } as const;
/** Row of the floor under the bowl, so a toilet stands on its seat point. */
export const TOILET_FLOOR_ROW = 58;
export const TOILET_FRAMES = 15;
/** Hanging/public "WC" signboard. */
export const TOILET_SIGN_KEY = 'restroom:sign';
/** Checkerboard porcelain floor tile for the restroom hut. */
export const TOILET_FLOOR_KEY = 'restroom:floor';

/** The sign and the floor are drawn at 2×. */
export const TOILET_SCALE = 2;
const SIGN_BLUE = '#1f5fa9';
const SIGN_BLUE_DEEP = '#17457c';

/** Stamps a compact 5-px-wide pixel font glyph (# = lit). */
function stampGlyph(g: PixelGrid, rows: readonly string[], x: number, y: number, color: string) {
  rows.forEach((row, j) => {
    [...row].forEach((ch, i) => {
      if (ch === '#') g.set(x + i, y + j, color);
    });
  });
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

/** Call from `preload()` in every scene with a restroom. */
export function preloadToilet(scene: Phaser.Scene) {
  if (scene.textures.exists(TOILET_KEY)) return;
  scene.load.spritesheet(TOILET_KEY, '/fx/toilet.png', {
    frameWidth: TOILET_DISPLAY.w,
    frameHeight: TOILET_DISPLAY.h,
  });
}

/** Idempotently builds the drawn props and the flush animation of the loaded toilet sheet. */
export function ensureRestroomTextures(scene: Phaser.Scene) {
  if (!scene.textures.exists(TOILET_SIGN_KEY)) {
    scene.textures.addCanvas(TOILET_SIGN_KEY, paintToiletSign());
  }
  if (!scene.textures.exists(TOILET_FLOOR_KEY)) {
    scene.textures.addCanvas(TOILET_FLOOR_KEY, paintToiletFloor());
  }
  if (scene.textures.exists(TOILET_KEY) && !scene.anims.exists(TOILET_FLUSH_ANIM)) {
    scene.anims.create({
      key: TOILET_FLUSH_ANIM,
      frames: [
        ...scene.anims.generateFrameNumbers(TOILET_KEY, { start: 1, end: TOILET_FRAMES - 1 }),
        { key: TOILET_KEY, frame: 0 },
      ],
      frameRate: 12,
    });
  }
}
