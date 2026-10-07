// Copy the LPC sheets the app actually renders (walk only) into a production build.
// The full pack lives in gitignored output/lpc-full/; the web app only ever samples the
// `walk` animation, so production ships ~6 MB of sprites instead of ~300 MB.
//
// Usage: node tools/lpc-web-assets.mjs [targetDir]   (default: apps/web/dist/lpc-pack)
import { readFile, mkdir, copyFile, access } from 'node:fs/promises';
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
/** path prefix -> set of sheet files relative to the pack root */
const needed = new Map();
const add = async (prefix) => {
  if (!prefix || needed.has(prefix)) return;
  const base = join(packRoot, prefix, 'walk.png');
  if (await exists(base)) {
    needed.set(prefix, [`${prefix}walk.png`]);
    return;
  }
  // Variant-only layers ship one PNG per colour: walk/<name>.png
  const { readdir } = await import('node:fs/promises');
  try {
    const colors = await readdir(join(packRoot, prefix, 'walk'));
    needed.set(
      prefix,
      colors.filter((f) => f.endsWith('.png')).map((f) => `${prefix}walk/${f}`),
    );
  } catch {
    needed.set(prefix, []);
  }
};

for (const item of catalog.items) {
  for (const paths of [item.paths, item.paths2]) {
    if (!paths) continue;
    for (const prefix of Object.values(paths)) await add(prefix);
  }
}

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

console.log(`LPC web assets: copied ${copied} walk sheets to ${targetRoot} (${missing} missing)`);
