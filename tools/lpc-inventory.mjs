// Human-readable inventory of the pinned LPC pack from the full sparse clone.
import { readdir, readFile, writeFile } from 'node:fs/promises';
const root = new URL('../output/lpc-full/sheet_definitions/', import.meta.url);
const VI = {
  body: 'Cơ thể / nền',
  head: 'Đầu & khuôn mặt',
  hair: 'Tóc & râu',
  torso: 'Thân / áo',
  legs: 'Chân / quần',
  feet: 'Bàn chân / giày',
  arms: 'Tay / găng',
  headwear: 'Mũ & phụ kiện đầu',
  tools: 'Dụng cụ',
  weapons: 'Vũ khí',
};
async function* walk(dir, prefix = '') {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) yield* walk(new URL(entry.name + '/', dir), `${prefix}${entry.name}/`);
    else yield `${prefix}${entry.name}`;
  }
}
const items = [];
for await (const rel of walk(root)) {
  if (!rel.endsWith('.json') || rel.split('/').at(-1).startsWith('meta_')) continue;
  const def = JSON.parse(await readFile(new URL(rel, root), 'utf8'));
  const licenses = [...new Set((def.credits ?? []).flatMap((c) => c.licenses ?? []))].sort();
  const palettes = [
    ...new Set(
      Object.values(def.recolors ?? {})
        .filter((v) => v && typeof v === 'object')
        .flatMap((v) => v.palettes ?? []),
    ),
  ].sort();
  items.push({
    rel: rel.slice(0, -'.json'.length),
    top: rel.split('/')[0],
    sub: rel.split('/').slice(0, 2).join('/'),
    name: def.name ?? rel.split('/').at(-1),
    type: def.type_name ?? '',
    animations: (def.animations ?? []).length,
    variants: (def.variants ?? []).length,
    palettes,
    licenses,
  });
}
const permissive = (l) => l.some((x) => x.includes('OGA-BY 3.0') || x.includes('CC0'));
const lines = [
  '# Kiểm kê vật phẩm Universal LPC (bản ghim)',
  '',
  'Revision: 58ce1aa479e4df32845a73a5d0afc221c3a893c2 · đã bỏ kiểu thân `pregnant`',
  `Tổng ${items.length} vật phẩm · ${items.filter((i) => permissive(i.licenses)).length} dùng được OGA-BY/CC0`,
  '',
];
const byTop = {};
for (const it of items) (byTop[it.top] ??= []).push(it);
for (const [top, list] of Object.entries(byTop).sort((a, b) => b[1].length - a[1].length)) {
  const ok = list.filter((i) => permissive(i.licenses)).length;
  lines.push(`## ${VI[top] ?? top} — ${list.length} mục (${ok} mở)`, '');
  const bySub = {};
  for (const it of list) (bySub[it.sub] ??= []).push(it);
  for (const [sub, sublist] of Object.entries(bySub).sort()) {
    lines.push(`### ${sub.split('/').slice(1).join(' / ') || sub} (${sublist.length})`, '');
    for (const it of sublist.sort((a, b) => a.name.localeCompare(b.name))) {
      const lic = permissive(it.licenses) ? 'OGA/CC0' : it.licenses.join(' · ') || '?';
      const colors = it.variants
        ? `${it.variants} màu`
        : it.palettes.length
          ? `bảng màu ${it.palettes.join(', ')}`
          : '1 màu';
      lines.push(`- **${it.name}** — \`${it.rel}\` · ${it.animations} động tác · ${colors} · ${lic}`);
    }
    lines.push('');
  }
}
await writeFile(new URL('../output/lpc/INVENTORY.md', import.meta.url), lines.join('\n') + '\n');
console.log('items', items.length, 'permissive', items.filter((i) => permissive(i.licenses)).length);
