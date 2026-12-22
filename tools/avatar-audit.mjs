// pnpm avatar:audit — three independent checks of what players actually see. Needs output/lpc-full.
//  1. cards:   every item offered in the wardrobe draws something on its card, for both bodies.
//  2. facings: layers with a front and a back half never borrow the front-only `hurt` sheet.
//  3. heroes:  the 3D head and hair cover every frame in which the LPC head is visible.
import { createCanvas, Image, loadImage } from '@napi-rs/canvas';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const pack = join(root, 'output/lpc-full/spritesheets');
const web = join(root, 'apps/web/public');
globalThis.document = { createElement: () => createCanvas(1, 1) };
globalThis.requestAnimationFrame = (run) => setTimeout(run, 0);
URL.createObjectURL = undefined; // keep cards as data URLs
globalThis.fetch = async (url) => ({
  ok: true,
  json: async () => JSON.parse(readFileSync(web + url, 'utf8')),
});
globalThis.Image = class extends Image {
  get src() {
    return this.url;
  }
  set src(url) {
    this.url = url;
    const file = url.startsWith('/lpc-pack/') ? join(pack, url.slice(10)) : join(web, url);
    if (existsSync(file)) super.src = readFileSync(file);
    else this.onerror(new Error(file));
  }
  decode() {
    return Promise.resolve();
  }
};

const art = await import('../apps/web/src/art/lpc-avatar.ts');
const { fitsAnyBody, lpcOptions, LPC_SLOTS } = await import('../apps/web/src/art/lpc-wardrobe.ts');
const { DEFAULT_APPEARANCE, DEFAULT_LPC } = await import('../packages/game-data/src/index.ts');
const byId = await art.loadLpcCatalog();
const problems = [];
const opaque = (ctx, x = 0, y = 0, w = ctx.canvas.width, h = ctx.canvas.height) => {
  const { data } = ctx.getImageData(x, y, w, h);
  let n = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i]) n++;
  return n;
};

// 1. cards
const offered = LPC_SLOTS.flatMap((slot) =>
  lpcOptions([...byId.values()], slot).map((item) => ({ item, slot: slot.key })),
);
let cards = 0;
for (const body of ['male', 'female'])
  await Promise.all(
    offered.map(async ({ item, slot }) => {
      const url = await art.lpcItemThumb(item, slot, { ...DEFAULT_LPC, body }, 1, 1, '#5b57a6');
      const ctx = createCanvas(128, 128).getContext('2d');
      ctx.drawImage(await loadImage(Buffer.from(url.split(',')[1], 'base64')), 0, 0);
      cards++;
      if (!opaque(ctx)) problems.push(`blank card: ${item.id} (${body})`);
    }),
  );

// 2. facings
const context = Object.getPrototypeOf(createCanvas(1, 1).getContext('2d'));
const { drawImage } = context;
const target = createCanvas(64, 80).getContext('2d');
let sheets = [];
context.drawImage = function (image, ...args) {
  if (this === target) sheets.push([image.width, image.height]);
  return drawImage.call(this, image, ...args);
};
let facings = 0;
for (const { item, slot } of offered.filter(
  ({ item }) => item.paths2 && item.animations.includes('walk') && !item.layers,
))
  for (const body of ['male', 'female'])
    for (const dir of ['down', 'left', 'right', 'up']) {
      const lpc = { ...DEFAULT_LPC, body, [slot]: item.id };
      const layers = art
        .buildLpcEntries({ ...DEFAULT_APPEARANCE, lpc }, byId)
        .filter((e) => e.item.id === item.id);
      sheets = [];
      await art.drawEntries(target, layers, dir, art.LPC_STAND_COLUMN, 0, 16, 'walk');
      facings++;
      // `hurt` is the only one-row sheet: whatever is drawn from it faces the camera.
      if (sheets.some(([, h]) => h === 64))
        problems.push(`front view used facing ${dir}: ${item.id} (${body})`);
    }
context.drawImage = drawImage;

// 3. heroes
let frames = 0;
for (const body of ['male', 'female'])
  for (const file of readdirSync(join(pack, `head/heads/human/${body}`)).filter((f) => f.endsWith('.png'))) {
    const read = async (path) => {
      const image = await loadImage(readFileSync(path));
      const ctx = createCanvas(image.width, image.height).getContext('2d');
      ctx.drawImage(image, 0, 0);
      return ctx;
    };
    const head = await read(join(pack, `head/heads/human/${body}`, file));
    const parts = ['head', 'hair/tousled/fg', 'hair/long/fg'];
    const heroes = await Promise.all(parts.map((p) => read(join(web, 'lpc-hero', p, body, file))));
    for (let y = 0; y < head.canvas.height; y += 64)
      for (let x = 0; x < head.canvas.width; x += 64) {
        if (!opaque(head, x, y, 64, 64)) continue;
        frames++;
        heroes.forEach((ctx, i) => {
          if (opaque(ctx, x, y, 64, 64) < 60)
            problems.push(`missing ${parts[i]}: ${body}/${file} ${x / 64},${y / 64}`);
        });
      }
  }

const hidden = [...byId.values()].filter((item) => !fitsAnyBody(item)).length;
console.log(
  `cards ${cards}, facings ${facings}, hero frames ${frames}, items no body can wear (hidden) ${hidden}`,
);
console.log(problems.length ? problems.join('\n') : 'no problems');
process.exitCode = problems.length ? 1 : 0;
