import { INK, PixelGrid } from './pixel';
import { drawFurniture } from './furniture';
export { drawFurniture } from './furniture';

import { chibiItemIcon } from './chibi';
import { chibiFaceIcon, isolatedItemIcon } from './isolated-item';
import { boatIcon } from './boat';
import { vehicleCanvas } from './vehicle';
import { normalizeRodId, normalizeSwordId, vehicleById } from '@cozy/game-data';
export { boatIcon } from './boat';

/** Resolves canonical or alias vehicle ID to pre-rendered icon URL with procedural canvas fallback. */
export function vehicleIcon(id: string): string {
  const v = vehicleById(id);
  if (v?.assetPath) {
    return `/vehicles/${v.assetPath}/icon.png`;
  }
  return vehicleCanvas(id).toDataURL();
}

/** Icon for any catalogue item, using HD Chibi mannequins for clothing, physical materials for furniture, and boat models. */
export function itemIcon(
  sprite: string,
  type: 'clothing' | 'furniture' | 'rod' | 'boat' | 'vehicle' | 'sword',
  size = { w: 1, h: 1 },
  scale = 3,
): string {
  const key = `${sprite}|${type}|${size.w}x${size.h}|${scale}`;
  const hit = iconCache.get(key);
  if (hit) return hit;
  if (type === 'vehicle') {
    const url = vehicleIcon(sprite);
    iconCache.set(key, url);
    return url;
  }

  if (type === 'boat') {
    const url = boatIcon(sprite);
    iconCache.set(key, url);
    return url;
  }

  if (type === 'rod') return rodIcon(sprite);
  if (type === 'sword') return swordIcon(sprite);

  if (type === 'clothing') {
    const [kind] = sprite.split(':');
    if (BACK_PHOTOS.includes(kind!)) return photo(kind!);
    const hatKinds = [
      'beanie',
      'cap',
      'chef',
      'cone',
      'crown',
      'cat_ears',
      'straw_summer',
      'witch_cosmic',
      'beret_artist',
      'halo_angel',
      'diamond_crown',
      'non_la_bienhoa',
      'hat_non_la_bienhoa',
    ];
    const faceKinds = [
      'glasses',
      'shades',
      'mustache',
      'blush_anime',
      'bandage',
      'eyepatch',
      'mask_kawaii',
      'starlight_pin',
    ];
    const slot: 'hat' | 'face' | 'top' = hatKinds.includes(kind!)
      ? 'hat'
      : faceKinds.includes(kind!)
        ? 'face'
        : 'top';
    // Apparel with dedicated pixel art but no other picture (chef toque, beret, halo, bandage…)
    // renders as an isolated item on transparency instead of a bald chibi mannequin.
    if (slot === 'hat' || slot === 'face') {
      const isolated = isolatedItemIcon(sprite, slot, 64);
      if (isolated) {
        iconCache.set(key, isolated);
        return isolated;
      }
    }
    // Face accessories are always head-less: never draw them on the mannequin bust.
    if (slot === 'face') {
      const face = chibiFaceIcon(sprite, 64);
      if (face) {
        iconCache.set(key, face);
        return face;
      }
    }
    const url = chibiItemIcon(sprite, slot, 64);
    iconCache.set(key, url);
    return url;
  }

  const canvas = drawFurniture(sprite, size).toCanvas(
    size.w > 1 || size.h > 1 ? Math.max(1, scale - 1) : scale,
  );
  const url = canvas.toDataURL();
  iconCache.set(key, url);
  return url;
}
const iconCache = new Map<string, string>();

/** Adorable plump yellow rubber duck with wing shine, orange bill and glistening eye */
export function duckGrid(): PixelGrid {
  const g = new PixelGrid(14, 13);
  const y = '#f5c542';
  const yL = '#ffeaa7';
  const yD = '#d49a24';

  // Body
  g.rect(2, 6, 10, 6, y);
  g.rect(3, 6, 8, 2, yL); // top shine
  g.rect(2, 11, 10, 1, yD); // bottom shadow
  // Wing tuft
  g.rect(3, 8, 5, 3, yD);
  g.rect(4, 8, 3, 2, y);

  // Head
  g.rect(6, 1, 6, 6, y);
  g.rect(7, 1, 4, 1, yL);
  g.set(10, 2, INK); // crisp eye pupil
  g.set(10, 3, INK);
  g.set(9, 2, '#ffffff'); // eye catchlight twinkle

  // Beak with smile curve
  g.rect(12, 3, 2, 3, '#e67e22');
  g.set(13, 4, '#d35400');

  // Tail perk
  g.rect(0, 5, 3, 3, y);
  g.set(0, 4, yL);

  g.outline(INK);
  return g;
}

export { drawFish, fishIcon } from './fish';

/**
 * 2026 Pixel Art Coffee Cup for Bean There Cafe activity.
 * Renders an artisan ceramic mug with steamy aroma curls and ingredients.
 */
export function drawCoffeeCup(sequence: string[] = []): PixelGrid {
  const g = new PixelGrid(20, 20);

  // Ceramic saucer base rim
  g.rect(3, 18, 14, 1, '#cbd5e1');
  g.rect(5, 18, 10, 1, '#e2e8f0');

  // Ceramic mug body with high-contrast porcelain shading
  g.rect(4, 7, 12, 11, '#f1f5f9');
  g.rect(4, 7, 12, 1, '#ffffff'); // bright glazed rim
  g.rect(5, 8, 2, 9, '#ffffff'); // left specular highlight streak
  g.rect(14, 8, 2, 9, '#cbd5e1'); // right cylindrical shadow
  g.rect(4, 17, 12, 1, '#94a3b8'); // crisp bottom bevel
  // Ceramic mug handle with inner highlight
  g.rect(16, 9, 3, 6, '#e2e8f0');
  g.rect(16, 9, 2, 1, '#ffffff');
  g.rect(17, 10, 1, 4, '#ffffff');
  g.rect(16, 14, 3, 1, '#94a3b8');

  // Coffee beverage surface & golden crema ring
  const hasMilk = sequence.includes('milk') || sequence.includes('oat') || sequence.includes('foam');
  const brewCol = hasMilk ? '#b48356' : '#3b1c08';
  const cremaCol = hasMilk ? '#d6a577' : '#78350f';
  g.rect(5, 8, 10, 4, cremaCol);
  g.rect(6, 8, 8, 3, brewCol);

  // Latte art foam heart
  if (hasMilk) {
    g.rect(8, 8, 4, 2, '#fffbeb');
    g.set(7, 8, '#ffffff');
    g.set(12, 8, '#fffbeb');
    g.set(9, 10, '#ffffff');
    g.set(10, 10, '#fffbeb');
  } else {
    // Rich dark roast surface gleam
    g.set(7, 8, '#92400e');
    g.set(8, 8, '#b45309');
  }

  // Caramel drizzle
  if (sequence.includes('caramel')) {
    g.set(7, 9, '#f59e0b');
    g.set(9, 9, '#d97706');
    g.set(11, 9, '#f59e0b');
  }

  // Cinnamon dust specks
  if (sequence.includes('cinnamon')) {
    g.set(8, 8, '#78350f');
    g.set(11, 8, '#78350f');
  }

  // Ice cube
  if (sequence.includes('ice')) {
    g.rect(6, 7, 3, 3, '#7dd3fc');
    g.rect(6, 7, 2, 2, '#bae6fd');
    g.set(7, 7, '#ffffff');
  }

  // Crisp rising aromatic steam curls
  g.set(8, 5, 'rgba(255, 255, 255, 0.85)');
  g.set(9, 4, 'rgba(255, 255, 255, 0.85)');
  g.set(8, 3, 'rgba(255, 255, 255, 0.65)');
  g.set(9, 2, 'rgba(255, 255, 255, 0.45)');
  g.set(12, 5, 'rgba(255, 255, 255, 0.8)');
  g.set(13, 4, 'rgba(255, 255, 255, 0.65)');
  g.set(12, 3, 'rgba(255, 255, 255, 0.4)');

  g.outline(INK);
  return g;
}

const coffeeCache = new Map<string, string>();
export function coffeeIcon(sequence: string[] = [], scale = 4): string {
  const key = sequence.join(',') + '@' + scale;
  const hit = coffeeCache.get(key);
  if (hit) return hit;
  const url = drawCoffeeCup(sequence).toCanvas(scale).toDataURL();
  coffeeCache.set(key, url);
  return url;
}

/**
 * Masterpiece 28x28 diagonal 45-degree pixel art swords:
 * Features detailed pommel, grip with wrapping, ornate crossguard with quillons,
 * double-edged polished fuller blade with specular edge shine, tip glint, and silk tassel.
 */
export function drawSword(sprite: string): PixelGrid {
  const g = new PixelGrid(28, 28);
  const [, subtype = 'training'] = sprite.split(':');

  let bladeCol = '#d9bea2';
  let bladeHigh = '#f5ede3';
  let bladeDark = '#a8896a';
  let guardCol = '#78350f';
  let hiltCol = '#b45309';
  let pommelCol = '#92400e';
  let tasselCol = '#ca8a04';
  let auraCol: string | null = null;

  if (subtype === 'iron') {
    bladeCol = '#cbd5e1';
    bladeHigh = '#ffffff';
    bladeDark = '#64748b';
    guardCol = '#eab308'; // golden brass crossguard
    hiltCol = '#334155';
    pommelCol = '#e2e8f0';
    tasselCol = '#dc2626'; // red silk tassel
    auraCol = 'rgba(203, 213, 225, 0.6)';
  } else if (subtype === 'crystal') {
    bladeCol = '#2dd4bf';
    bladeHigh = '#ccfbf1';
    bladeDark = '#0f766e';
    guardCol = '#14b8a6';
    hiltCol = '#0e7490';
    pommelCol = '#67e8f9';
    tasselCol = '#06b6d4';
    auraCol = '#38bdf8';
  } else if (subtype === 'ancient') {
    bladeCol = '#facc15';
    bladeHigh = '#fef9c3';
    bladeDark = '#a16207';
    guardCol = '#b45309';
    hiltCol = '#92400e';
    pommelCol = '#fbbf24';
    tasselCol = '#b91c1c';
    auraCol = '#f59e0b';
  } else if (subtype === 'flame') {
    bladeCol = '#f87171';
    bladeHigh = '#fee2e2';
    bladeDark = '#991b1b';
    guardCol = '#dc2626';
    hiltCol = '#7f1d1d';
    pommelCol = '#ef4444';
    tasselCol = '#f97316';
    auraCol = '#ef4444';
  } else if (subtype === 'frost') {
    bladeCol = '#7dd3fc';
    bladeHigh = '#f0f9ff';
    bladeDark = '#0369a1';
    guardCol = '#38bdf8';
    hiltCol = '#075985';
    pommelCol = '#bae6fd';
    tasselCol = '#38bdf8';
    auraCol = '#bae6fd';
  }

  // 1. Pommel at (4, 23) with jewel highlight
  g.rect(4, 23, 2, 2, pommelCol);
  g.set(4, 23, '#ffffff');
  g.set(5, 23, pommelCol);

  // 2. Tassel dangling from pommel
  g.set(3, 24, tasselCol);
  g.set(3, 25, tasselCol);
  g.set(2, 26, tasselCol);
  g.set(3, 26, tasselCol);

  // 3. Grip / Hilt with high-contrast alternating tsuka cords: from (5, 22) to (8, 19)
  const grip = [
    [5, 22],
    [6, 21],
    [7, 20],
    [8, 19],
  ];
  grip.forEach(([x, y], idx) => {
    g.set(x!, y!, hiltCol);
    g.set(x! + 1, y!, idx % 2 === 0 ? '#ffffff' : '#cbd5e1');
  });

  // 4. Crossguard with sculpted quillon tips & bright centerpiece around (9, 18)
  g.set(7, 15, '#ffffff');
  g.set(7, 16, guardCol);
  g.set(8, 17, guardCol);
  g.set(9, 18, guardCol);
  g.set(10, 19, guardCol);
  g.set(11, 20, guardCol);
  g.set(12, 20, '#fef08a');
  // Guard centerpiece gem
  g.set(9, 17, '#ffffff');
  g.set(8, 18, '#fef9c3');

  // 5. Blade extending from (10, 16) to (22, 4) with crisp fuller & razor specular edge
  const bladePoints = [
    [10, 16],
    [11, 15],
    [12, 14],
    [13, 13],
    [14, 12],
    [15, 11],
    [16, 10],
    [17, 9],
    [18, 8],
    [19, 7],
    [20, 6],
    [21, 5],
    [22, 4],
  ];
  bladePoints.forEach(([x, y], idx) => {
    g.set(x!, y!, bladeDark); // lower bevel shadow
    g.set(x! + 1, y!, bladeCol); // fuller core ridge
    g.set(x!, y! - 1, idx % 3 === 1 ? '#ffffff' : bladeHigh); // crisp specular edge glint
    g.set(x! + 1, y! - 1, bladeHigh);
  });

  // 6. Blade Tip (strictly keeping (23, 3) & (24, 2) crisp!)
  g.set(23, 3, bladeCol);
  g.set(23, 2, bladeHigh);
  g.set(24, 2, '#ffffff'); // brilliant diamond glint at the point!

  // 7. Elemental Aura Sparks
  if (auraCol) {
    g.set(25, 1, '#ffffff');
    g.set(22, 1, auraCol);
    g.set(19, 4, auraCol);
    g.set(14, 9, auraCol);
  }

  g.outline(INK);
  return g;
}

/** Photographs of the things as they are in the hand; made by tools/props/hand-thumbs.mjs. */
const photo = (name: string) => `/items/${name}.webp`;
export const swordIcon = (id: string): string => photo(normalizeSwordId(id));
export const rodIcon = (id: string): string => photo(normalizeRodId(id));
const BACK_PHOTOS = ['wings_angel', 'wings_fairy', 'wings_cyber', 'wings_demon', 'sparkle_aura', 'magic_orb'];
