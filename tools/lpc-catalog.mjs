// Build a machine-readable catalog of every LPC item from the pinned spritesheet pack.
// Excludes the "pregnant" body type per project decision. Metadata + on-disk availability only.
import { readdir, readFile, writeFile, stat } from 'node:fs/promises';
const root = new URL('../output/lpc-full/', import.meta.url);
const defsDir = new URL('sheet_definitions/', root);
const sheetsDir = new URL('spritesheets/', root);
const EXCLUDE = new Set(['pregnant']);
const REVISION = '58ce1aa479e4df32845a73a5d0afc221c3a893c2';
const exists = async (p) => {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
};
async function* walk(dir, prefix = '') {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) yield* walk(new URL(entry.name + '/', dir), `${prefix}${entry.name}/`);
    else yield `${prefix}${entry.name}`;
  }
}
const items = [];
for await (const rel of walk(defsDir)) {
  if (!rel.endsWith('.json')) continue;
  const base = rel.split('/').at(-1);
  if (base.startsWith('meta_') || rel.startsWith('meta_')) continue;
  const def = JSON.parse(await readFile(new URL(rel, defsDir), 'utf8'));
  const layers = {};
  for (const key of Object.keys(def).filter((k) => /^layer_\d+$/.test(k))) {
    const map = def[key];
    if (!map) continue;
    const perBody = {};
    for (const [body, path] of Object.entries(map)) {
      if (
        body === 'zPos' ||
        body === 'custom_animation' ||
        EXCLUDE.has(body) ||
        typeof path !== 'string' ||
        !path
      )
        continue;
      perBody[body] = path;
    }
    if (Object.keys(perBody).length)
      layers[key] = { zPos: map.zPos ?? 0, paths: perBody, animation: map.custom_animation };
  }
  const bodyTypes = [...new Set(Object.values(layers).flatMap((l) => Object.keys(l.paths)))].sort();
  const animations = def.animations ?? [];
  const variants = def.variants ?? [];
  const recolors = def.recolors
    ? {
        material: def.recolors.material ?? null,
        palettes: [
          ...new Set(
            Object.values(def.recolors)
              .filter((v) => v && typeof v === 'object')
              .flatMap((v) => v.palettes ?? []),
          ),
        ].sort(),
      }
    : null;
  const licenses = [...new Set((def.credits ?? []).flatMap((c) => c.licenses ?? []))].sort();
  // Is there at least one PNG on disk for this item (any body/animation/variant)?
  let available = false;
  for (const layer of Object.values(layers))
    for (const path of new Set(Object.values(layer.paths))) {
      if (await exists(new URL(path, sheetsDir))) {
        available = true;
        break;
      }
      if (available) break;
    }
  items.push({
    id: rel.slice(0, -'.json'.length),
    name: def.name ?? rel.split('/').at(-1),
    type: def.type_name ?? 'unknown',
    group: rel.split('/')[0],
    priority: def.priority ?? null,
    matchBodyColor: Boolean(def.match_body_color),
    available,
    layers,
    bodyTypes,
    animations,
    variants,
    recolors,
    licenses,
    permissive: licenses.some((l) => l.includes('OGA-BY 3.0') || l.includes('CC0')),
  });
}
const groupCounts = {};
for (const it of items) (groupCounts[it.group] ??= []).push(it);
const summary = Object.fromEntries(
  Object.entries(groupCounts)
    .map(([g, list]) => [g, { total: list.length, permissive: list.filter((i) => i.permissive).length }])
    .sort((a, b) => b[1].total - a[1].total),
);
const catalog = {
  revision: REVISION,
  excludedBodyTypes: [...EXCLUDE],
  bodyTypes: ['male', 'female', 'muscular', 'teen', 'child'],
  itemCount: items.length,
  summary,
  items,
};
await writeFile(
  new URL('../output/lpc/CATALOG.json', import.meta.url),
  JSON.stringify(catalog, null, 1) + '\n',
);
console.log('items', items.length, 'available', items.filter((i) => i.available).length);
console.log('permissive', items.filter((i) => i.permissive).length);
console.log(JSON.stringify(summary, null, 0));
