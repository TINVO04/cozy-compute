// Copy the LPC sheets the app renders into a production build. The full pack lives in
// gitignored output/lpc-full/; shipping everything would be ~300 MB, so we ship every
// sheet reachable from catalog paths for the two supported body shapes (male/female —
// child/teen/muscular/... variants are excluded) across all their animations. That is
// ~104 MB of sprites, including the colour variants the palette system swaps in.
//
// Usage: node tools/lpc-web-assets.mjs [targetDir]   (default: apps/web/dist/lpc-pack)
import { readFile, mkdir, copyFile, access, readdir, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const packRoot = join(root, 'output/lpc-full/spritesheets');
const catalogPath = join(root, 'apps/web/public/lpc/catalog.json');
const targetRoot = process.argv[2]
  ? join(process.cwd(), process.argv[2])
  : join(root, 'apps/web/dist/lpc-pack');

const exists = async (p) => {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
};

const catalog = JSON.parse(await readFile(catalogPath, 'utf8'));
/** path prefix -> relative sheet files under the pack root */
const needed = new Map();

const collectDir = async (dir, rel) => {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const relEntry = `${rel}${entry.name}`;
    if (entry.isDirectory()) files.push(...(await collectDir(join(dir, entry.name), `${relEntry}/`)));
    else if (entry.name.endsWith('.png')) files.push(relEntry);
  }
  return files;
};

const add = async (prefix) => {
  if (!prefix || needed.has(prefix)) return;
  // Drop body shapes this app never renders: for body-typed layers the prefix tail is
  // the body folder (male/female/thin/child/...), where "thin" is the female clothing cut.
  const tail = prefix.replace(/\/+$/, '').split('/').pop();
  const isBodyTyped = /^(bodies|male|female|thin|child|teen|muscular|pregnant|skeleton|zombie)$/.test(tail);
  if (isBodyTyped && tail !== 'male' && tail !== 'female' && tail !== 'thin') {
    needed.set(prefix, []);
    return;
  }
  const dir = join(packRoot, prefix);
  if (await exists(dir)) {
    const statInfo = await stat(dir);
    if (statInfo.isDirectory()) {
      needed.set(prefix, await collectDir(dir, prefix));
      return;
    }
  }
  // Tool sheets ship as single 128px custom-animation files (bg.png / fg.png).
  if (await exists(`${dir}.png`)) {
    needed.set(prefix, [`${prefix.replace(/\/+$/, '')}.png`]);
    return;
  }
  needed.set(prefix, []);
};

// Extra prefixes the app renders but the catalog does not reference: the pack underlayer
// worn whenever a clothing slot is empty, and the fishing rod tool sheets.
const EXTRA_PREFIXES = [
  'legs/shorts/short_shorts/male/',
  'legs/shorts/short_shorts/thin/',
  'torso/clothes/sleeveless/tanktop/female/',
];

// Face-expression sheets live under a per-head folder (`head/faces/${head}/…`). Expand the token
// to every folder the renderer can substitute (human male/female/elderly) plus the universal
// non-human set, so the production bundle ships them instead of a 404.
const HEAD_TOKENS = ['male', 'female', 'elderly', 'global'];

for (const item of catalog.items) {
  for (const paths of item.layers?.map((layer) => layer.paths) ?? [item.paths, item.paths2]) {
    if (!paths) continue;
    for (const prefix of Object.values(paths)) {
      if (prefix.includes('${head}')) {
        for (const token of HEAD_TOKENS) await add(prefix.replace('${head}', token));
      } else {
        await add(prefix);
      }
    }
  }
}
for (const prefix of EXTRA_PREFIXES) await add(prefix);

let copied = 0;
let missing = 0;
for (const files of needed.values()) {
  for (const rel of files) {
    const src = join(packRoot, rel);
    const dest = join(targetRoot, rel);
    if (!(await exists(src))) {
      missing++;
      continue;
    }
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(src, dest);
    copied++;
  }
}

console.log(
  `LPC web assets: copied ${copied} sheets (all animations, male/female) to ${targetRoot} (${missing} missing)`,
);
