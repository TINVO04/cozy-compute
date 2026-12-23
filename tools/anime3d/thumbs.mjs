// Photographs every hairstyle and garment for the wardrobe: node tools/anime3d/thumbs.mjs <address of a running dev server>
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
const { chromium } = createRequire(new URL('apps/web/package.json', root))('@playwright/test');
const out = fileURLToPath(new URL('apps/web/public/anime3d/anh/', root));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
await page.goto(`${process.argv[2] ?? 'http://127.0.0.1:5173'}/anime3d/motion.json`);
const photos = await page.evaluate(async () => {
  const THREE = await import('/@id/three');
  const anime = await import('/src/art/anime3d.ts');
  const data = await import('/@id/@cozy/game-data');
  const SIZE = 168;
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  renderer.setSize(SIZE * 4, SIZE * 4, false);
  const shoot = async (person, height, middle, yaw) => {
    const scene = new THREE.Scene();
    scene.add(anime.animeLights());
    const p = await anime.loadAnime3D(person);
    p.play('idle', 0);
    p.outline(1.2 / SIZE);
    p.root.rotation.y = yaw;
    for (let i = 0; i < 60; i++) p.step(1 / 60);
    scene.add(p.root);
    renderer.render(scene, anime.animeCamera(1, height, middle(p.eyeLevel)));
    const small = document.createElement('canvas');
    small.width = small.height = SIZE;
    const ctx = small.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, SIZE, SIZE);
    p.dispose();
    return small.toDataURL('image/webp', 0.9);
  };
  const photos = {};
  for (const { id } of data.PERSON_HAIR) {
    const build = id === data.STARTER_HAIR.nam || id === 'bong-ngan' ? 'nam' : 'nu';
    photos[`toc-${id}`] = await shoot(
      { ...data.starterPerson(build), hair: id },
      0.56,
      (eye) => eye - 0.04,
      0.35,
    );
  }
  // What part of the body a garment is seen on: height of the picture and its middle, in metres.
  const VIEW = { ao: [0.72, 1.08], quan: [0.95, 0.52], vay: [1.05, 0.98], giay: [0.36, 0.11] };
  for (const w of data.PERSON_WEAR) {
    const kind = w.slots.length > 1 ? 'vay' : w.slots[0];
    const [height, middle] = kind === 'quan' && w.build === 'nu' ? [0.6, 0.78] : VIEW[kind];
    const start = data.starterPerson(w.build);
    const wear = data.changeWear(
      start.wear.filter((x) => x !== w.id),
      w.id,
    );
    photos[`do-${w.id}`] = await shoot({ ...start, wear }, height, () => middle, 0.35);
  }
  return photos;
});
for (const [name, url] of Object.entries(photos))
  writeFileSync(`${out}${name}.webp`, Buffer.from(url.split(',')[1], 'base64'));
console.log(Object.keys(photos).length, 'photos in', out);
await browser.close();
