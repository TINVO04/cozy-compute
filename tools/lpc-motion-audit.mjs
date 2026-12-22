// Run with pnpm lpc:audit. The reference uses ORIGINAL sheet_definitions, never the
// generated catalog's plane selection, row lookup, cell layout or layer transforms.
import { createCanvas, Image, loadImage } from '@napi-rs/canvas';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildLpcEntries,
  fishingClips,
  fishingTipOffset,
  paintFishingAtlas,
  drawEntries,
  lpcVariantFor,
  LPC_COMBAT_BLOCKS,
  LPC_TEXTURE_BLOCKS,
  LPC_COMBAT_FRAME_W,
  LPC_COMBAT_FRAME_H,
  lpcBodyY,
  lpcCarryFrame,
} from '../apps/web/src/art/lpc-avatar.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const pack = join(root, 'output/lpc-full');
const source = join(pack, 'spritesheets');
const target = resolve(process.env.LPC_ASSETS || source);
const inject = process.argv.includes('--inject-drift');
const out = resolve(
  process.env.LPC_AUDIT_DIR || join(root, inject ? 'output/lpc-motion-negative' : 'output/lpc-motion'),
);
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const catalog = read(join(root, 'apps/web/public/lpc/catalog.json'));
const byId = new Map(catalog.items.map((it) => [it.id, it]));
mkdirSync(out, { recursive: true });

// Only adapt DOM image loading. All item selection and drawing run in the game's renderer.
globalThis.document = {
  createElement(tag) {
    if (tag !== 'canvas') throw Error(tag);
    return createCanvas(1, 1);
  },
};
globalThis.Image = class extends Image {
  get src() {
    return this.url;
  }
  set src(url) {
    this.url = url;
    const file = join(target, url.replace(/^\/lpc-pack\//, ''));
    if (!existsSync(file)) {
      this.onerror(new Error(file));
      return;
    }
    super.src = readFileSync(file);
  }
};
const images = new Map();
async function png(file) {
  if (!images.has(file)) images.set(file, await loadImage(readFileSync(join(source, file))));
  return images.get(file);
}
const directions = ['up', 'left', 'down', 'right'];
const bodies = ['male', 'female'];
const slots = ['weapon', 'shield', 'tool'];
const issues = [],
  notes = [],
  cases = [];
const sequences = new Map();
const files = new Set();
// The pinned pack supplies no ordinary walk cells for these six items. Report
// them separately. A seventh missing sequence is a regression, not a warning.
const noWalk = new Set([
  'tools/tool_rod',
  'tools/tool_whip',
  'weapons/blunt/weapon_blunt_club',
  'weapons/magic/weapon_magic_wand',
  'weapons/ranged/bow/weapon_ranged_bow_arrow',
  'weapons/ranged/weapon_ranged_boomerang',
]);
const dims = {
  walk: 9,
  idle: 2,
  run: 8,
  combat_idle: 2,
  slash: 6,
  thrust: 8,
  shoot: 13,
  spellcast: 7,
  backslash: 13,
};
const blockFor = (name) => [...LPC_TEXTURE_BLOCKS, ...LPC_COMBAT_BLOCKS].find((b) => b.anim === name);
const pixels = (ctx) =>
  new Uint32Array(ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data.buffer);
const diff = (a, b) => {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
  return n;
};
const strips = new Map();
function capture(key, ctx, column, count) {
  if (!strips.has(key)) strips.set(key, createCanvas(192 * count, 208));
  strips
    .get(key)
    .getContext('2d')
    .drawImage(ctx.canvas, column * 192, 0);
}

// Duplicate the eight torso/leg scanlines of the game's slim silhouette once,
// AFTER composing the original cell. The upper body, hands and all gear must move together.
function reference(ctx, planes, row, frame) {
  const w = ctx.canvas.width,
    h = ctx.canvas.height;
  ctx.clearRect(0, 0, w, h);
  for (const { image, size, col = frame } of planes) {
    const offset = (size - 64) / 2;
    ctx.drawImage(image, col * size, row * size, size, size, (w - size) / 2, h / 2 - 24 - offset, size, size);
  }
  const cell = pixels(ctx);
  const expected = new Uint32Array(cell.length);
  let dest = 0;
  for (let y = 8; y < h; y++) {
    const line = cell.subarray(y * w, (y + 1) * w);
    expected.set(line, dest);
    dest += w;
    if ([36, 39, 46, 48, 50, 52, 54, 55].includes(y - h / 2 + 24)) {
      expected.set(line, dest);
      dest += w;
    }
  }
  return expected;
}
function rawLayers(def) {
  return Object.entries(def)
    .filter(([k]) => /^layer_\d+$/.test(k))
    .map(([, v]) => v);
}
async function audit(item, body, slot, def, anim, custom, runCarry = false) {
  const variant = lpcVariantFor(item)?.replaceAll(' ', '_');
  const name = runCarry ? 'run:walk' : custom || anim;
  const baseName = runCarry ? 'walk' : anim.replace('_oversize', '');
  const size = custom?.endsWith('_128') ? 128 : custom ? 192 : 64;
  const planes = [];
  for (const layer of rawLayers(def)) {
    if (!layer[body] || (layer.custom_animation || null) !== custom) continue;
    const path = layer[body] + (custom ? '' : baseName + (variant ? '/' : '')) + (variant || '') + '.png';
    if (!existsSync(join(source, path))) continue;
    planes.push({ image: await png(path), size, z: layer.zPos });
  }
  if (!planes.length) {
    notes.push({ id: item.id, body, name, reason: 'No native sheet' });
    if (name !== 'walk' || !noWalk.has(item.id)) issues.push({ id: item.id, body, name, missing: name });
    return;
  }
  const block = blockFor(anim);
  if (!block) throw Error('Unbaked ' + anim);
  const sourceCount = baseName === 'walk' ? 9 : dims[baseName];
  for (const plane of planes)
    if (plane.image.width < sourceCount * size || plane.image.height !== size * 4)
      issues.push({ id: item.id, body, name, geometry: [plane.image.width, plane.image.height] });
  const bodyImage = await png('body/bodies/' + body + '/' + baseName + '.png');
  const appearance = { skin: 1, hairColor: 1, lpc: { body, [slot]: item.id } };
  const full = buildLpcEntries(
    {
      ...appearance,
      lpc: {
        ...appearance.lpc,
        hair: 'hair/afro/hair_flat_top_fade',
        top: 'torso/armour/torso_armour_leather',
      },
    },
    byId,
  );
  const entries = full
    .filter((e) => e.held || e.item.id === 'body/body')
    .map((e) => ({ ...e, tint: undefined }));
  const wide = LPC_COMBAT_BLOCKS.includes(block);
  const { w, h } = wide ? { w: LPC_COMBAT_FRAME_W, h: LPC_COMBAT_FRAME_H } : lpcCarryFrame(appearance);
  const frame = { x: 0, y: 0, w, h };
  const actual = createCanvas(w, h).getContext('2d');
  // Always compare on a full-size source grid. Cropping both sides to the atlas
  // cell would incorrectly pass when part of a long sprite falls below the feet.
  const ref = createCanvas(192, 208).getContext('2d');
  const result = createCanvas(192, 208).getContext('2d');
  const order = block.columns;
  const hash = createHash('sha256');
  const record = { id: item.id, body, name, anim, frames: 0, bad: 0 };
  cases.push(record);
  for (const [row, dir] of directions.entries()) {
    for (const col of order) {
      const sourceCol = runCarry ? col + 1 : col;
      const bodyCol = custom === 'slash_reverse_oversize' ? 5 - sourceCol : sourceCol;
      const layers = [...planes, { image: bodyImage, size: 64, z: 10, col: bodyCol }].sort(
        (a, b) => a.z - b.z,
      );
      const expected = reference(ref, layers, row, sourceCol);
      hash.update(expected);
      actual.clearRect(0, 0, w, h);
      const drift =
        inject &&
        item.id.endsWith('_katana') &&
        name === 'slash_128' &&
        body === 'male' &&
        dir === 'right' &&
        col === 2;
      const draw = actual.drawImage;
      if (drift)
        actual.drawImage = function (image, ...args) {
          if (image.src?.includes('/katana/')) args[4]++;
          return draw.call(this, image, ...args);
        };
      await drawEntries(actual, entries, dir, col, (w - 64) / 2, lpcBodyY(h), anim, true, null, frame);
      if (drift) actual.drawImage = draw;
      result.clearRect(0, 0, 192, 208);
      result.drawImage(actual.canvas, (192 - w) / 2, (208 - h) / 2);
      const n = diff(expected, pixels(result));
      record.frames++;
      if (n) {
        record.bad++;
        issues.push({ id: item.id, body, name, dir, col, pixels: n });
      }
      if (
        body === 'male' &&
        dir === 'right' &&
        wide &&
        /katana|longsword$|trident|sword_arming|blunt_club/.test(item.id)
      ) {
        const key = item.id.split('/').pop() + '-' + name;
        capture(key, result, col, dims[baseName]);
        result.clearRect(0, 0, 192, 208);
        await drawEntries(result, full, dir, col, (w - 64) / 2, lpcBodyY(h), anim, true, null, frame);
        capture('full-' + key, result, col, dims[baseName]);
      }
    }
  }
  const key = body + ':' + name + ':' + hash.digest('hex');
  if (!sequences.has(key)) sequences.set(key, []);
  sequences.get(key).push(item.id);
}
// Start from definitions, not the generated catalog: a dropped item must fail too.
const defs = join(pack, 'sheet_definitions');
for (const rel of readdirSync(defs, { recursive: true })) {
  const path = rel.replaceAll('\\', '/');
  if (
    !/^(weapons|tools)\//.test(path) ||
    !path.endsWith('.json') ||
    path.split('/').pop().startsWith('meta_')
  )
    continue;
  const id = path.slice(0, -5);
  const def = read(join(defs, path));
  const item = byId.get(id);
  if (!item) {
    issues.push({ id, missing: 'catalog' });
    continue;
  }
  const layers = rawLayers(def);
  if (
    JSON.stringify(def.animations ?? []) !== JSON.stringify(item.animations) ||
    JSON.stringify(def.variants ?? []) !== JSON.stringify(item.variants)
  )
    issues.push({ id, missing: 'animation or variant metadata' });
  if (item.layers?.length !== layers.length) issues.push({ id, missing: 'planes' });
  for (const [index, layer] of layers.entries())
    for (const body of bodies) {
      const prefix = layer[body];
      if (!prefix) continue;
      const plane = item.layers?.[index];
      if (
        plane?.paths[body] !== prefix ||
        plane.animation !== layer.custom_animation ||
        plane.zPos !== (layer.zPos ?? 0)
      )
        issues.push({ id, body, index, expected: prefix });
      const dir = join(source, prefix);
      if (!prefix.endsWith('/')) files.add(prefix + '.png');
      else if (existsSync(dir)) {
        for (const p of readdirSync(dir, { recursive: true }))
          if (p.endsWith('.png')) files.add(prefix + p.replaceAll('\\', '/'));
      } else issues.push({ id, body, missing: prefix });
    }
  const slot = slots[item.id.startsWith('tools/') ? 2 : item.id.includes('shield') ? 1 : 0];
  const custom = rawLayers(def)
    .map((l) => l.custom_animation)
    .filter(Boolean);
  for (const body of bodies) {
    if (!rawLayers(def).some((l) => l[body])) continue;
    for (const anim of [
      'walk',
      'idle',
      'run',
      'combat_idle',
      'slash',
      'thrust',
      'shoot',
      'spellcast',
      'backslash',
    ]) {
      const match =
        custom.find((x) => x === anim + '_128' || x === anim + '_oversize') ??
        (anim === 'slash' ? custom.find((x) => x === 'slash_reverse_oversize') : undefined);
      const declared = def.animations?.includes(
        { combat_idle: 'combat', backslash: '1h_backslash' }[anim] || anim,
      );
      if (
        anim === 'run' &&
        !declared &&
        slot !== 'shield' &&
        (def.animations?.includes('walk') || custom.includes('walk_128'))
      ) {
        await audit(item, body, slot, def, anim, custom.includes('walk_128') ? 'walk_128' : null, true);
      }
      if (!match && !declared && anim !== 'walk') continue;
      if (slot === 'tool' && anim !== 'walk') continue;
      await audit(
        item,
        body,
        slot,
        def,
        match?.endsWith('_oversize') && match !== 'slash_reverse_oversize' ? match : anim,
        match || null,
      );
    }
  }
}
let fishingFrames = 0,
  carryFrames = 0;
for (const body of bodies) {
  const a = {
    skin: 1,
    hairColor: 1,
    lpc: { body, hair: 'hair/afro/hair_flat_top_fade', top: 'torso/armour/torso_armour_leather' },
  };
  const atlas = createCanvas(1664, 512);
  const ctx = atlas.getContext('2d');
  await paintFishingAtlas(ctx, a, byId);
  writeFileSync(join(out, 'fishing-' + body + '.png'), atlas.toBuffer('image/png'));
  const rod = createCanvas(1664, 512).getContext('2d');
  for (const l of ['bg', 'fg']) rod.drawImage(await png('tools/fishing_rod/' + l + '.png'), 0, 0);
  const entries = buildLpcEntries(a, byId, { includeBack: false });
  for (const [r, dir] of directions.entries()) {
    const seat = createCanvas(128, 128).getContext('2d');
    await drawEntries(seat, entries, dir, r % 2 ? 2 : 0, 32, 40, 'sit', false);
    const cut = [94, 87, 90, 87][r];
    const lower = seat.getImageData(0, cut, 128, 128 - cut).data;
    const ref = createCanvas(128, 128).getContext('2d');
    const cols = new Set();
    for (const phase of Object.values(fishingClips))
      for (let col = phase.from; col <= phase.to; col++) cols.add(col);
    if (cols.size !== 11) issues.push({ body, dir, missing: 'rod columns' });
    let prev;
    for (const col of [...cols].sort((a, b) => a - b)) {
      const x = 128 * col,
        y = 128 * r;
      const offset = fishingTipOffset(13 * r + col);
      const tx = x + 64 + offset?.x,
        ty = y + 64 + offset?.y;
      const baseY = ty - [16, 9, 12, 9][r];
      const end = rod.getImageData(tx, baseY, 1, 1).data;
      const actual = ctx.getImageData(tx, ty, 1, 1).data;
      if (!offset || !end[3] || !actual[3]) issues.push({ body, dir, col, missing: 'rod tip' });
      ref.clearRect(0, 0, 128, 128);
      const dy = [16, 9, 12, 9][r];
      const plane = async (l) =>
        ref.drawImage(await png('tools/fishing_rod/' + l + '.png'), x, y, 128, 128, 0, dy, 128, 128);
      await plane('bg');
      ref.drawImage(seat.canvas, 0, 0);
      await plane('fg');
      const foot = ctx.getImageData(x, y + cut, 128, 128 - cut).data;
      if (!lower.some(Boolean) || diff(foot, ref.getImageData(0, cut, 128, 128 - cut).data))
        issues.push({ body, dir, col, missing: 'fixed seat' });
      const frame = ctx.getImageData(x, y, 128, 128).data;
      if (prev && diff(frame, prev) === 0) issues.push({ body, dir, col, missing: 'rod motion' });
      prev = frame;
      fishingFrames++;
    }
  }
  const sheet = createCanvas(6 * 128, 4 * 144);
  const seen = new Set();
  for (const [i, id] of [...noWalk].entries()) {
    const slot = id.startsWith('tools/') ? 'tool' : 'weapon';
    const appearance = { ...a, lpc: { ...a.lpc, [slot]: id } };
    const full = buildLpcEntries(appearance, byId);
    const { w, h } = lpcCarryFrame(appearance);
    const ctx = createCanvas(w, h).getContext('2d');
    const hash = createHash('sha256');
    for (const [row, dir] of directions.entries()) {
      for (const { anim, columns } of LPC_TEXTURE_BLOCKS) {
        const motions = new Set();
        for (const col of columns) {
          const draw = async (list) => {
            ctx.clearRect(0, 0, w, h);
            await drawEntries(ctx, list, dir, col, (w - 64) / 2, lpcBodyY(h), anim, true, null, {
              x: 0,
              y: 0,
              w,
              h,
            });
            return pixels(ctx);
          };
          const empty = await draw(full.filter((e) => !e.held));
          const dressed = await draw(full);
          hash.update(dressed);
          const delta = diff(empty, dressed);
          if (delta < 12) issues.push({ body, id, dir, anim, col, delta });
          const gear = await draw(full.filter((e) => e.held));
          motions.add(createHash('sha256').update(gear).digest('hex'));
          if (anim === 'walk' && col === 1) {
            await draw(full);
            sheet.getContext('2d').drawImage(ctx.canvas, i * 128, row * 144);
          }
          carryFrames++;
        }
        if (anim !== 'sit' && motions.size < 2) issues.push({ body, id, dir, anim, missing: 'belt motion' });
      }
    }
    const key = hash.digest('hex');
    if (seen.has(key)) issues.push({ body, id, missing: 'distinct carry' });
    seen.add(key);
  }
  writeFileSync(join(out, 'carry-' + body + '.png'), sheet.toBuffer('image/png'));
}
for (const file of files) {
  if (!existsSync(join(source, file)) || !existsSync(join(target, file))) issues.push({ missing: file });
  else if (target !== source && !readFileSync(join(source, file)).equals(readFileSync(join(target, file))))
    issues.push({ replaced: file });
}
const reused = [...sequences].filter(([, ids]) => ids.length > 1).map(([key, ids]) => ({ key, ids }));
for (const [key, c] of strips) writeFileSync(join(out, key + '.png'), c.toBuffer('image/png'));
const summary = {
  fishingFrames,
  carryFrames,
  items: new Set(cases.map((t) => t.id)).size,
  frames: cases.reduce((n, t) => n + t.frames, 0),
  bad: cases.reduce((n, t) => n + t.bad, 0),
  issues: issues.length,
  notes: notes.length,
};
summary.files = files.size;
summary.reused = reused.length;
writeFileSync(join(out, 'audit.json'), JSON.stringify({ summary, cases, issues, notes, reused }, null, 2));
console.log(summary, out);
if (issues.length) console.error(issues.slice(0, 5));
if (!summary.frames || issues.length) process.exitCode = 1;
