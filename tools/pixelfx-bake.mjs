// pnpm fx:bake <folder of a pixelfx clone> — bakes a few pixelfx effects into sprite sheets.
//
//   git clone https://github.com/patch-gg/pixelfx && git -C pixelfx checkout 5294518ce7c72e48b6100a744596e0acf57f2826
//
// pixelfx is MIT-licensed (see apps/web/public/fx/NOTICE.md). Baking keeps it out of the game bundle
// and turns every effect into one texture, so a crowd costs no more than a single character.
import { createCanvas } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const clone = process.argv[2];
if (!clone) throw new Error('usage: pnpm fx:bake <folder of a pixelfx clone>');
const { loadEffect, renderFrames } = await import(pathToFileURL(resolve(clone, 'tools/lib/fxlib.mjs')).href);
const root = fileURLToPath(new URL('../', import.meta.url));
const target = join(root, 'apps/web/public/fx');

/** Grey ramps: the game tints the sheet with the weapon's own rarity colour. */
const GREY = ['#4a4a4a', '#767676', '#a2a2a2', '#c8c8c8', '#e6e6e6', '#fafafa', '#ffffff'];
const isRamp = (v) => Array.isArray(v) && v.every((c) => /^#[0-9a-f]{3,8}$/i.test(c));
/** `from`/`to` are seconds into the effect. */
const EFFECTS = {
  slash: { id: 'melee/sword-slash', from: 0.03, to: 0.5, tint: true },
  spin: { id: 'melee/spin-slash', from: 0.03, to: 0.7, tint: true },
  smash: { id: 'impacts/blunt-hit', from: 0.12, to: 0.6 },
  magic: { id: 'arcane/mana-burst', from: 0.2, to: 0.8, tint: true },
  splash: { id: 'water/splash', from: 0.17, to: 0.62, options: { stone: false } },
};
const FPS = 20;

mkdirSync(target, { recursive: true });
const meta = {};
for (const [name, spec] of Object.entries(EFFECTS)) {
  const fx = await loadEffect(spec.id);
  // `light` is pixelfx's own bloom; at full strength it whites out the grass around a character.
  const options = { light: 0.3, ...spec.options };
  if (spec.tint)
    for (const [key, value] of Object.entries(fx.meta.options ?? {}))
      if (isRamp(value)) options[key] = GREY.slice(GREY.length - Math.min(GREY.length, value.length));
  const { w, h, frames } = renderFrames(fx, { fps: 60, actor: false, bg: 'none', options });
  const picked = frames.filter((f, i) => i % (60 / FPS) === 0 && f.t >= spec.from && f.t <= spec.to);
  // Trim every frame to the box the whole effect needs.
  let [x0, y0, x1, y1] = [w, h, 0, 0];
  for (const { clear } of picked)
    for (let i = 0; i < w * h; i++)
      if (clear[i * 4 + 3] > 12) {
        const [x, y] = [i % w, Math.floor(i / w)];
        [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x + 1), Math.max(y1, y + 1)];
      }
  const [fw, fh] = [x1 - x0, y1 - y0];
  const cols = Math.min(picked.length, Math.floor(1024 / fw));
  const canvas = createCanvas(cols * fw, Math.ceil(picked.length / cols) * fh);
  const ctx = canvas.getContext('2d');
  picked.forEach(({ clear }, i) => {
    const image = ctx.createImageData(fw, fh);
    for (let y = 0; y < fh; y++)
      image.data.set(clear.subarray(((y + y0) * w + x0) * 4, ((y + y0) * w + x1) * 4), y * fw * 4);
    ctx.putImageData(image, (i % cols) * fw, Math.floor(i / cols) * fh);
  });
  const png = canvas.toBuffer('image/png');
  writeFileSync(join(target, `${name}.png`), png);
  meta[name] = {
    w: fw,
    h: fh,
    frames: picked.length,
    fps: FPS,
    originX: +((fx.meta.origin[0] - x0) / fw).toFixed(4),
    originY: +((fx.meta.origin[1] - y0) / fh).toFixed(4),
  };
  console.log(name, meta[name], `${Math.round(png.length / 1024)} KB`);
}
writeFileSync(join(root, 'apps/web/src/game/pixel-fx-sheets.json'), JSON.stringify(meta, null, 2) + '\n');
