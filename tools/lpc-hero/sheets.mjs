// pnpm lpc:hero — renders the 3D heroes and lays them onto every LPC animation frame.
//
// The pack's human head moves as a rigid block: this finds its exact offset in each frame and puts
// the new head and hair there, so clothes, hats and weapons keep lining up. Where an arm crosses
// the face the pack cuts the head out; the same pixels are cut from ours.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CELL, drawParts } from './draw.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const pack = join(root, 'output/lpc-full/spritesheets/head/heads/human');
const target = process.argv[2] ?? join(root, 'apps/web/public/lpc-hero');
/** Pack rows are N, W, S, E; the model renders S, W, E, N. */
const ROW_TO_DIR = [3, 1, 0, 2];
/** Hair and hats are laid out for both bodies, so either hero can wear either cut. */
const PARTS = (gender) => [
  { art: `head/${gender}`, out: `head/${gender}` },
  ...['hair/tousled/fg', 'hair/long/fg', 'hair/long/bg', 'hat/non_la', 'hat/non_la/mask'].map((name) => ({
    art: name,
    out: `${name}/${gender}`,
  })),
];

async function pixels(file) {
  const image = await loadImage(readFileSync(file));
  const ctx = createCanvas(image.width, image.height).getContext('2d');
  ctx.drawImage(image, 0, 0);
  return { w: image.width, h: image.height, data: ctx.getImageData(0, 0, image.width, image.height).data };
}
const cellOf = (sheet, col, row) => {
  const out = new Uint8ClampedArray(CELL * CELL * 4);
  for (let y = 0; y < CELL; y++) {
    const at = ((row * CELL + y) * sheet.w + col * CELL) * 4;
    out.set(sheet.data.subarray(at, at + CELL * 4), y * CELL * 4);
  }
  return out;
};
const bounds = (cell) => {
  let [x0, y0, x1, y1] = [CELL, CELL, -1, -1];
  for (let i = 0; i < CELL * CELL; i++)
    if (cell[i * 4 + 3]) {
      const x = i % CELL;
      const y = Math.floor(i / CELL);
      [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
};
/** Pixels that differ between `cell` and `ref` moved by (ox, oy). */
const mismatch = (cell, ref, ox, oy) => {
  let n = 0;
  for (let y = 0; y < CELL; y++)
    for (let x = 0; x < CELL; x++) {
      const inside = x - ox >= 0 && x - ox < CELL && y - oy >= 0 && y - oy < CELL;
      const i = (y * CELL + x) * 4;
      const j = ((y - oy) * CELL + x - ox) * 4;
      const alpha = inside ? ref[j + 3] : 0;
      if (cell[i + 3] !== alpha || (alpha && (cell[i] !== ref[j] || cell[i + 1] !== ref[j + 1]))) n++;
    }
  return n;
};

const parts = drawParts();
const report = {};
let written = 0;
for (const gender of ['male', 'female']) {
  const walk = await pixels(join(pack, gender, 'walk.png'));
  const refs = [0, 1, 2, 3].map((row) => cellOf(walk, 0, row));
  const boxes = refs.map(bounds);
  for (const file of readdirSync(join(pack, gender)).filter((f) => f.endsWith('.png'))) {
    const sheet = await pixels(join(pack, gender, file));
    const outs = PARTS(gender).map((part) => ({ ...part, canvas: createCanvas(sheet.w, sheet.h) }));
    for (let row = 0; row < sheet.h / CELL; row++)
      for (let col = 0; col < sheet.w / CELL; col++) {
        const cell = cellOf(sheet, col, row);
        const box = bounds(cell);
        if (!box) continue;
        let best = null;
        refs.forEach((ref, r) => {
          for (const oy of new Set([box.y0 - boxes[r].y0, box.y1 - boxes[r].y1]))
            for (const ox of new Set([box.x0 - boxes[r].x0, box.x1 - boxes[r].x1])) {
              const error = mismatch(cell, ref, ox, oy);
              if (!best || error < best.error) best = { error, r, ox, oy };
            }
        });
        if (best.error) (report[`${gender}/${file}`] ??= []).push(best.error);
        const { r, ox, oy } = best;
        for (const { art: name, canvas } of outs) {
          const art = parts[name][ROW_TO_DIR[r]];
          const image = canvas.getContext('2d').createImageData(CELL, CELL);
          for (let y = 0; y < CELL; y++)
            for (let x = 0; x < CELL; x++) {
              const [sx, sy] = [x - ox, y - oy];
              if (sx < 0 || sy < 0 || sx >= CELL || sy >= CELL) continue;
              const from = (sy * CELL + sx) * 4;
              const to = (y * CELL + x) * 4;
              if (!art[from + 3]) continue;
              // An arm in front of the face: the pack left a hole, so leave the same one.
              if (!/\/(bg|mask)$/.test(name) && refs[r][from + 3] && !cell[to + 3]) continue;
              image.data.set(art.subarray(from, from + 4), to);
            }
          canvas.getContext('2d').putImageData(image, col * CELL, row * CELL);
        }
      }
    for (const { out, canvas } of outs) {
      const path = join(target, out, file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, canvas.toBuffer('image/png'));
      written++;
    }
  }
}
console.log(`heroes: ${written} sheets → ${target}`);
console.log('frames without an exact head match:', JSON.stringify(report));
