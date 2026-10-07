// Reproducible import of the small, reviewed LPC preview subset. No package dependencies.
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const revision = '58ce1aa479e4df32845a73a5d0afc221c3a893c2';
const base = `https://raw.githubusercontent.com/LiberatedPixelCup/Universal-LPC-Spritesheet-Character-Generator/${revision}/`;
const root = new URL('../apps/web/public/lpc/', import.meta.url);
const layers = [
  ['body', 'body/bodies/male', 'body/body.json'],
  ['head', 'head/heads/human/male', 'head/heads/human/heads_human_male.json'],
  ['pants', 'legs/pants/male', 'legs/pants/legs_pants.json'],
  [
    'shirt',
    'torso/clothes/longsleeve/longsleeve/male',
    'torso/shirts/longsleeve/torso_clothes_longsleeve.json',
  ],
  [
    'sleeves',
    'torso/clothes/longsleeve/longsleeves/male',
    'torso/shirts/sleeves/torso_clothes_longsleeves.json',
  ],
];
async function fetchBytes(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status}: ${url}`);
  return Buffer.from(await response.arrayBuffer());
}
await mkdir(root, { recursive: true });
const assets = [];
for (const [id, path, definition] of layers) {
  const metadata = JSON.parse(await fetchBytes(base + 'sheet_definitions/' + definition));
  const credit = metadata.credits.find((entry) => entry.file === path);
  if (!credit?.licenses.includes('OGA-BY 3.0')) throw new Error(`Unreviewed license: ${id}`);
  for (const action of ['walk', 'sit']) {
    const source = base + `spritesheets/${path}/${action}.png`;
    const bytes = await fetchBytes(source);
    const width = bytes.readUInt32BE(16),
      height = bytes.readUInt32BE(20);
    if (width !== (action === 'walk' ? 576 : 192) || height !== 256)
      throw new Error(`Unexpected sheet: ${source}`);
    const file = `${id}-${action}.png`;
    await writeFile(new URL(file, root), bytes);
    assets.push({
      ...credit,
      upstreamCreditPath: credit.file,
      id,
      action,
      file,
      source,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      width,
      height,
      selectedLicense: 'OGA-BY 3.0',
      modifications:
        'Original PNG unchanged. Cozy Compute preview recolors clothing and optionally inserts whole pixel rows below the head to study taller proportions at runtime.',
    });
  }
}
await writeFile(new URL('credits.json', root), JSON.stringify({ revision, assets }, null, 2) + '\n');
const licenseUrl = 'https://static.opengameart.org/OGA-BY-3.0.txt';
await writeFile(new URL('OGA-BY-3.0.txt', root), await fetchBytes(licenseUrl));
const credits = [
  'Universal LPC preview — attribution',
  '',
  `Pinned upstream revision: ${revision}`,
  'Selected license for these assets: OGA-BY 3.0',
  licenseUrl,
  '',
  'PNG files are unmodified. Cozy Compute recolors clothing and optionally inserts whole pixel rows below the head to study taller proportions at runtime.',
  'The original art and its authors are not affiliated with or endorsing Cozy Compute.',
  'Full source URLs, individual credits, notes and checksums: credits.json',
  '',
  ...assets.map(
    (a) =>
      `${a.file}\nAuthors: ${a.authors.join(', ')}\nNotes: ${a.notes}\nSource: ${a.source}\nOriginal works: ${a.urls.join(', ')}\n`,
  ),
];
await writeFile(new URL('CREDITS.txt', root), credits.join('\n') + '\n');
console.log(`Imported ${assets.length} LPC layers with credits and license.`);
