// Photographs swords, rods, hats, glasses, wings and auras for their cards: node tools/props/hand-thumbs.mjs <address of a running dev server>
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
const { chromium } = createRequire(new URL('apps/web/package.json', root))('@playwright/test');
const out = fileURLToPath(new URL('apps/web/public/items/', root));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
await page.goto(`${process.argv[2] ?? 'http://127.0.0.1:5173'}/anime3d/motion.json`);
const photos = await page.evaluate(async () => {
  const THREE = await import('/@id/three');
  const { Sword, Rod } = await import('/src/art/person-props.ts');
  const { buildAdorn } = await import('/src/art/adorn.ts');
  const { animeLights } = await import('/src/art/anime3d.ts');
  const { ensureWingTexture } = await import('/src/art/wing-textures.ts');
  const { ensureOrbTexture, ensureFireflyTexture } = await import('/src/art/orb-texture.ts');
  const { SWORDS, FISHING_RODS, ITEM_SEEDS } = await import('/@id/@cozy/game-data');
  const SIZE = 168;
  const photos = {};
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  renderer.setSize(SIZE * 4, SIZE * 4, false);
  const card = () => {
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    return [c, g];
  };
  /** Fills the picture with the thing, with a dark line round it. */
  const shoot = (name, thing) => {
    const scene = new THREE.Scene();
    scene.add(animeLights(), thing);
    const box = new THREE.Box3().setFromObject(thing);
    const mid = box.getCenter(new THREE.Vector3());
    const half = (Math.max(box.max.x - box.min.x, box.max.y - box.min.y) / 2) * 1.08;
    const camera = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 20);
    camera.position.set(mid.x, mid.y, 8);
    renderer.render(scene, camera);
    const [c, g] = card();
    const [line, l] = card();
    l.drawImage(canvas, 0, 0, SIZE, SIZE);
    l.globalCompositeOperation = 'source-in';
    l.fillStyle = '#2a1c26';
    l.fillRect(0, 0, SIZE, SIZE);
    for (let i = 0; i < 12; i++) g.drawImage(line, Math.cos(i * 0.5236) * 1.8, Math.sin(i * 0.5236) * 1.8);
    g.drawImage(canvas, 0, 0, SIZE, SIZE);
    photos[name] = c.toDataURL('image/webp', 0.92);
  };
  const lean = (thing, turn) => {
    const g = new THREE.Group();
    thing.rotation.y = turn;
    const inner = new THREE.Group();
    inner.add(thing);
    inner.rotation.z = -Math.PI / 4;
    g.add(inner);
    return g;
  };
  for (const id of Object.keys(SWORDS)) shoot(id, lean(new Sword(id, true), 0.35));
  for (const id of Object.keys(FISHING_RODS)) {
    // Shorter and stouter than in the hand, or a card would show nothing but a thread.
    const rod = new Rod(id, 0.92);
    rod.bend(new THREE.Vector3(0, 0, -1), 0.55);
    rod.scale.set(1.25, 1, 1.25);
    shoot(id, lean(rod, -Math.PI / 2 + 0.55));
  }
  for (const { slot, sprite } of ITEM_SEEDS) {
    if (slot !== 'hat' && slot !== 'face') continue;
    const thing = buildAdorn(sprite);
    // Seen a little from above and from the side, as it would lie on a counter.
    thing.rotation.set(slot === 'hat' ? 0.28 : 0.1, slot === 'hat' ? -0.45 : -0.3, 0);
    // Everything is photographed at about the size of a sword.
    if (slot === 'face') thing.scale.setScalar(8);
    const group = new THREE.Group();
    group.add(thing);
    shoot(sprite.split(':')[0], group);
  }
  /** Draws the picture the town uses, without a scene to keep it. */
  const picture = (make) => {
    let made;
    make({
      textures: {
        exists: () => false,
        addCanvas: (_, c) => {
          made = c;
          return { setFilter() {} };
        },
      },
    });
    return made;
  };
  for (const kind of ['wings_angel', 'wings_fairy', 'wings_cyber', 'wings_demon']) {
    const wing = picture((scene) => ensureWingTexture(scene, kind, 'front'));
    const [c, g] = card();
    const k = (SIZE - 8) / 2 / 58;
    // The wing is drawn for the left side, its root at (56, 30).
    for (const side of [1, -1]) {
      g.setTransform(side * k, 0, 0, k, SIZE / 2 - side * 57 * k, SIZE / 2 - 32 * k);
      g.drawImage(wing, 0, 0);
    }
    photos[kind] = c.toDataURL('image/webp', 0.92);
  }
  const glow = (g, x, y, r, color) => {
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, color);
    f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const star = (g, x, y, r, color) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x, y - r);
    for (const [cx, cy] of [
      [r, 0],
      [0, r],
      [-r, 0],
      [0, -r],
    ])
      g.quadraticCurveTo(x, y, x + cx, y + cy);
    g.fill();
  };
  {
    const [c, g] = card();
    glow(g, 84, 84, 82, 'rgba(255, 214, 92, 0.75)');
    g.lineWidth = 5;
    g.strokeStyle = '#f2b32c';
    g.beginPath();
    g.ellipse(84, 84, 60, 60, 0, 0, 7);
    g.stroke();
    for (let i = 0; i < 8; i++)
      star(
        g,
        84 + Math.cos(i * 0.785) * 60,
        84 + Math.sin(i * 0.785) * 60,
        i % 2 ? 13 : 21,
        i % 2 ? '#fff' : '#ffd34d',
      );
    star(g, 84, 84, 36, '#fff6cf');
    photos.sparkle_aura = c.toDataURL('image/webp', 0.92);
  }
  {
    const [c, g] = card();
    glow(g, 84, 84, 84, 'rgba(192, 132, 252, 0.6)');
    const orb = picture(ensureOrbTexture);
    g.drawImage(orb, 24, 24, 120, 120);
    const fly = picture(ensureFireflyTexture);
    for (const [x, y, s] of [
      [14, 22, 34],
      [122, 14, 30],
      [128, 116, 36],
      [12, 122, 28],
    ])
      g.drawImage(fly, x, y, s, s);
    photos.magic_orb = c.toDataURL('image/webp', 0.92);
  }
  return photos;
});
for (const [name, url] of Object.entries(photos))
  writeFileSync(`${out}${name}.webp`, Buffer.from(url.split(',')[1], 'base64'));
console.log(Object.keys(photos).length, 'photos in', out);
await browser.close();
