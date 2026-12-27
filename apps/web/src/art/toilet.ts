import type Phaser from 'phaser';
import { PixelGrid, shade } from './pixel';

/**
 * The public restroom. The toilet is a 3D render (`tools/props/toilet.mjs`) at the town's own pixel
 * size: frame 0 at rest, the rest a flush. The house around it is drawn here, dot by dot.
 */
export const TOILET_KEY = 'restroom:toilet';
export const TOILET_FLUSH_ANIM = 'restroom:flush';
/** One frame, in world pixels. */
export const TOILET_DISPLAY = { w: 48, h: 64 } as const;
/** Row of the floor under the bowl, so a toilet stands on its seat point. */
export const TOILET_FLOOR_ROW = 57;
export const TOILET_FRAMES = 15;
/** The house, back to front: the room inside, the walls and roof before it, and one pair of doors. */
export const HOUSE_BACK_KEY = 'restroom:room';
export const HOUSE_FRONT_KEY = 'restroom:front';
export const DOORS_KEY = 'restroom:doors';
/** Paving before the doors. */
export const YARD_KEY = 'restroom:yard';
/** In world pixels; every piece stands on its bottom edge. */
export const HOUSE = { w: 148, h: 92, roof: 26, wall: 6, stall: 65 } as const;
export const DOORS = { w: 59, h: 30, floorGap: 8, states: 4 } as const;
/** Middle of a stall, from the left edge of the house. */
export const stallX = (index: number) => HOUSE.wall + HOUSE.stall / 2 + index * (HOUSE.stall + HOUSE.wall);

const INK = '#2a2438';
const TILE_LIGHT = '#e9f1f3';
const TILE_DARK = '#d6e3e8';
const GROUT = '#bccdd5';
const WALL = '#f2e6cf';
const ROOF = '#3f7a83';

/** "WC" in a compact pixel font (# = lit). */
export const WC_GLYPHS = {
  W: ['#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  C: ['.###.', '#...#', '#....', '#....', '#...#', '.###.'],
} as const;

/** Tiled back wall and floor of both stalls. */
export function paintRoom(): HTMLCanvasElement {
  const { w, h, roof } = HOUSE;
  const g = new PixelGrid(w, h);
  const floor = 16;
  g.rect(0, roof, w, h - roof, TILE_LIGHT);
  for (let y = roof; y < h - floor; y += 8)
    for (let x = 0; x < w; x += 8) {
      if ((x / 8 + (y - roof) / 8) % 2) g.rect(x, y, 8, 8, '#e1ecef');
      g.rect(x, y + 7, 8, 1, GROUT);
      g.rect(x + 7, y, 1, 8, GROUT);
    }
  // A band of colour and the shade under the roof.
  g.rect(0, roof + 15, w, 3, '#8fc0c4');
  g.rect(0, roof, w, 5, '#b4c7cf');
  g.rect(0, h - floor, w, floor, TILE_DARK);
  for (let x = 0; x < w; x += 12) g.rect(x, h - floor, 1, floor, GROUT);
  g.rect(0, h - floor, w, 2, '#9fb3bd');
  g.rect(0, h - floor / 2, w, 1, GROUT);
  return g.toCanvas(1);
}

/** A narrow step of stone slabs from the doors to the lane. */
export function paintYard(): HTMLCanvasElement {
  const g = new PixelGrid(HOUSE.w, 16);
  g.rect(0, 0, HOUSE.w, 16, '#d9cfb6');
  for (let row = 0; row < 2; row++)
    for (let x = row % 2 ? -12 : 0; x < HOUSE.w; x += 24) {
      g.rect(x + 1, row * 8 + 1, 22, 6, '#ece3cd');
      g.rect(x + 1, row * 8 + 1, 22, 1, '#f7f1e1');
    }
  g.rect(0, 15, HOUSE.w, 1, '#a99a78');
  return g.toCanvas(1);
}

/** Roof with the sign, side walls and the partition: everything that stands before the people inside. */
export function paintFront(): HTMLCanvasElement {
  const { w, h, roof, wall, stall } = HOUSE;
  const g = new PixelGrid(w, h);
  for (const x of [0, wall + stall, w - wall]) {
    g.rect(x, roof - 2, wall, h - roof + 2, WALL);
    g.rect(x, roof - 2, 1, h - roof + 2, INK);
    g.rect(x + wall - 1, roof - 2, 1, h - roof + 2, INK);
    g.rect(x + 1, roof, 1, h - roof, shade(WALL, 0.25));
    g.rect(x + wall - 2, roof, 1, h - roof, shade(WALL, -0.14));
    g.rect(x + 1, h - 9, wall - 2, 8, '#a9bcc4');
    g.rect(x, h - 1, wall, 1, INK);
  }
  // Roof: three rows of shingles and a gutter.
  g.rect(0, 0, w, roof, ROOF);
  for (let row = 0; row < 3; row++) {
    const y = 1 + row * 6;
    g.rect(0, y, w, 1, shade(ROOF, 0.22));
    g.rect(0, y + 5, w, 1, shade(ROOF, -0.26));
    for (let x = (row % 2) * 5; x < w; x += 10) g.rect(x, y, 1, 5, shade(ROOF, -0.18));
  }
  g.rect(0, 19, w, 5, '#e8d6b4');
  g.rect(0, 23, w, 1, '#b99f73');
  g.rect(0, 0, w, 1, INK);
  g.rect(0, 18, w, 1, INK);
  g.rect(0, 24, w, 1, INK);
  g.rect(0, 0, 1, 25, INK);
  g.rect(w - 1, 0, 1, 25, INK);
  // The board.
  const [bx, by, bw, bh] = [w / 2 - 17, 3, 34, 16];
  g.rect(bx, by, bw, bh, INK);
  g.rect(bx + 1, by + 1, bw - 2, bh - 2, '#ffffff');
  g.rect(bx + 2, by + 2, bw - 4, bh - 4, '#1f5fa9');
  for (const [glyph, x] of [
    [WC_GLYPHS.W, bx + 11],
    [WC_GLYPHS.C, bx + 18],
  ] as const)
    glyph.forEach((line, j) =>
      [...line].forEach((ch, i) => {
        if (ch === '#') g.set(x + i, by + 5 + j, '#ffffff');
      }),
    );
  return g.toCanvas(1);
}

/** The swing doors in a row of pictures, from folded back to shut. People's heads and shoes stay in sight. */
export function paintDoors(): HTMLCanvasElement {
  const { w, h, states } = DOORS;
  const g = new PixelGrid(w * states, h);
  for (let state = 0; state < states; state++) {
    const leaf = Math.round(6 + ((w / 2 - 6) * state) / (states - 1));
    for (const right of [false, true]) {
      const x = state * w + (right ? w - leaf : 0);
      g.rect(x, 0, leaf, h, INK);
      g.rect(x + 1, 1, leaf - 2, h - 2, '#d58f4c');
      g.rect(x + 1, 1, leaf - 2, 1, '#f0b877');
      g.rect(x + 1, h - 2, leaf - 2, 1, '#a5642f');
      if (leaf > 12) {
        g.rect(x + 4, 5, leaf - 8, h - 10, '#a5642f');
        for (let y = 6; y < h - 6; y += 3) g.rect(x + 4, y, leaf - 8, 2, '#e3a35f');
      }
      if (leaf > 18) g.rect(right ? x + 2 : x + leaf - 4, h / 2 - 1, 2, 3, '#ffe9a8');
    }
  }
  return g.toCanvas(1);
}

/** Call from `preload()` in every scene with a restroom. */
export function preloadToilet(scene: Phaser.Scene) {
  if (scene.textures.exists(TOILET_KEY)) return;
  scene.load.spritesheet(TOILET_KEY, '/fx/toilet.png', {
    frameWidth: TOILET_DISPLAY.w,
    frameHeight: TOILET_DISPLAY.h,
  });
}

/** Idempotently builds the house and the flush animation of the loaded toilet sheet. */
export function ensureRestroomTextures(scene: Phaser.Scene) {
  if (!scene.textures.exists(HOUSE_BACK_KEY)) {
    scene.textures.addCanvas(HOUSE_BACK_KEY, paintRoom());
    scene.textures.addCanvas(HOUSE_FRONT_KEY, paintFront());
    scene.textures.addCanvas(YARD_KEY, paintYard());
    const doors = scene.textures.addCanvas(DOORS_KEY, paintDoors());
    for (let i = 0; i < DOORS.states; i++) doors?.add(i, 0, i * DOORS.w, 0, DOORS.w, DOORS.h);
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
