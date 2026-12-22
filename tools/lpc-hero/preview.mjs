// node tools/lpc-hero/preview.mjs <out.png> — the drawn parts, dyed and enlarged, for a quick look.
import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
import { CELL, drawParts } from './draw.mjs';
import { dyePixels } from '../../apps/web/src/art/lpc-dye.ts';

const parts = drawParts();
const zoom = 5;
const looks = [
  ['head/male', 'hair/tousled/fg', null, '#f6d3b3', '#6a3f24'],
  ['head/female', 'hair/long/fg', 'hair/long/bg', '#f6d3b3', '#d2556a'],
  ['head/female', 'hair/long/fg', 'hair/long/bg', '#c98f63', '#2b2320'],
  ['head/male', 'hair/tousled/fg', null, '#e8b98f', '#2b2320', 'hat/non_la'],
  ['head/female', 'hair/long/fg', 'hair/long/bg', '#f6d3b3', '#3a2620', 'hat/non_la'],
];
const W = 40;
const sheet = createCanvas(W * 4 * zoom, 46 * looks.length * zoom);
const ctx = sheet.getContext('2d');
ctx.imageSmoothingEnabled = false;
ctx.fillStyle = '#6f7f8f';
ctx.fillRect(0, 0, sheet.width, sheet.height);
looks.forEach(([head, fg, bg, skin, hair, hat], row) =>
  [0, 1, 3, 2].forEach((d, col) => {
    for (const [name, tint, kind] of [
      [bg, hair, 'hair'],
      [head, skin, 'skin'],
      [fg, hair, 'hair'],
      [hat, null, null],
    ]) {
      if (!name) continue;
      const c = createCanvas(CELL, CELL);
      const g = c.getContext('2d');
      const img = g.createImageData(CELL, CELL);
      img.data.set(parts[name][d]);
      if (tint) dyePixels(img.data, tint, kind === 'skin' ? 'hero-grey-skin' : 'hero-grey-hair');
      g.putImageData(img, 0, 0);
      ctx.drawImage(c, 12, 8, W, 46, col * W * zoom, row * 46 * zoom, W * zoom, 46 * zoom);
    }
  }),
);
writeFileSync(process.argv[2], sheet.toBuffer('image/png'));
