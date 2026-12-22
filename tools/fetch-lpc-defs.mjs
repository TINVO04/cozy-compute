// Download every sheet_definition JSON for the pinned LPC revision (metadata only, no art).
import { mkdir, writeFile, readFile } from 'node:fs/promises';
const revision = '58ce1aa479e4df32845a73a5d0afc221c3a893c2';
const base = `https://raw.githubusercontent.com/LiberatedPixelCup/Universal-LPC-Spritesheet-Character-Generator/${revision}/`;
const tree = JSON.parse(await readFile(new URL('../output/lpc/tree.json', import.meta.url), 'utf8'));
const defs = tree.tree
  .filter((t) => t.type === 'blob' && t.path.startsWith('sheet_definitions/') && t.path.endsWith('.json'))
  .map((t) => t.path);
const out = new URL('../output/lpc/defs/', import.meta.url);
await mkdir(out, { recursive: true });
let done = 0;
const queue = [...defs];
await Promise.all(
  Array.from({ length: 24 }, async () => {
    while (queue.length) {
      const path = queue.shift();
      const name = path.slice('sheet_definitions/'.length).replaceAll('/', '__');
      try {
        const r = await fetch(base + path);
        if (!r.ok) throw new Error(String(r.status));
        await writeFile(new URL(name, out), Buffer.from(await r.arrayBuffer()));
      } catch (e) {
        console.error('FAIL', path, e.message);
      }
      if (++done % 100 === 0) console.error('fetched', done, '/', defs.length);
    }
  }),
);
console.log('definitions fetched:', defs.length);
