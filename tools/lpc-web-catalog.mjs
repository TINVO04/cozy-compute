// Slim, tracked catalog shipped with the web app (no licenses/urls; those stay in CREDITS).
// Sources the full CATALOG.json produced by lpc-catalog.mjs from the pinned pack.
import { readFile, writeFile } from 'node:fs/promises';
import { HERO_ITEMS } from './lpc-hero/items.mjs';
const full = JSON.parse(await readFile(new URL('../output/lpc/CATALOG.json', import.meta.url), 'utf8'));
const items = full.items.map((it) => {
  const layer1 = it.layers.layer_1;
  const layer2 = it.layers.layer_2;
  return {
    id: it.id,
    name: it.name,
    type: it.type,
    group: it.group,
    z: layer1?.zPos ?? 0,
    z2: layer2?.zPos ?? null,
    paths: layer1?.paths ?? {},
    paths2: layer2?.paths ?? null,
    layers: /^(weapons|tools)\//.test(it.id) || it.layers.layer_3 ? Object.values(it.layers) : undefined,
    animations: it.animations,
    variants: it.variants,
    palettes: it.recolors?.palettes ?? [],
    material: it.recolors?.material ?? null,
    matchBodyColor: it.matchBodyColor,
  };
});
items.push(...HERO_ITEMS);
const slim = {
  revision: full.revision,
  excludedBodyTypes: full.excludedBodyTypes,
  count: items.length,
  items,
};
const text = JSON.stringify(slim);
await writeFile(new URL('../apps/web/public/lpc/catalog.json', import.meta.url), text + '\n');
console.log('items', items.length, 'bytes', Buffer.byteLength(text));
