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
  /** Photographs one thing by itself: only what `shows` names is visible, and it fills the picture. */
  const shoot = async (person, shows, yaw) => {
    const scene = new THREE.Scene();
    scene.add(anime.animeLights());
    const p = await anime.loadAnime3D(person);
    p.play('idle', 0);
    p.outline(1.2 / SIZE);
    p.root.rotation.y = yaw;
    for (let i = 0; i < 60; i++) p.step(1 / 60);
    p.root.traverse((o) => {
      if (o.isMesh) o.visible = [o.material].flat().some((m) => shows.test(m.name));
    });
    scene.add(p.root);
    // A first look from afar finds the thing, the second fills the picture with it.
    const small = document.createElement('canvas');
    small.width = small.height = SIZE;
    const ctx = small.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    const far = 2.4;
    renderer.render(scene, anime.animeCamera(1, far, 0.9));
    ctx.drawImage(canvas, 0, 0, SIZE, SIZE);
    const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
    let [x0, y0, x1, y1] = [SIZE, SIZE, 0, 0];
    for (let i = 0; i < SIZE * SIZE; i++) {
      if (data[i * 4 + 3] < 40) continue;
      const [x, y] = [i % SIZE, Math.floor(i / SIZE)];
      [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    }
    const metres = far / SIZE;
    const camera = anime.animeCamera(
      1,
      (Math.max(x1 - x0, y1 - y0) + 1) * metres * 1.14,
      0.9 + (SIZE / 2 - (y0 + y1 + 1) / 2) * metres,
    );
    camera.position.x += ((x0 + x1 + 1) / 2 - SIZE / 2) * metres;
    renderer.render(scene, camera);
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.drawImage(canvas, 0, 0, SIZE, SIZE);
    p.dispose();
    return small.toDataURL('image/webp', 0.92);
  };
  const photos = {};
  const plain = data.starterPerson('nu');
  for (const { id } of data.PERSON_HAIR)
    photos[`toc-${id}`] = await shoot({ ...plain, hair: id }, /HAIR/, 0.35);
  for (const { id } of data.PERSON_WEAR)
    photos[`do-${id}`] = await shoot({ ...plain, wear: [id] }, /CLOTH/, 0.35);
  return photos;
});
for (const [name, url] of Object.entries(photos))
  writeFileSync(`${out}${name}.webp`, Buffer.from(url.split(',')[1], 'base64'));
console.log(Object.keys(photos).length, 'photos in', out);
await browser.close();
