import { INK, PixelGrid } from './pixel';
import { drawFurniture } from './furniture';
export { drawFurniture } from './furniture';

import { chibiItemIcon } from './chibi';
import { chibiFaceIcon, isolatedItemIcon } from './isolated-item';
import { boatIcon } from './boat';
import { vehicleCanvas } from './vehicle';
import { vehicleById } from '@cozy/game-data';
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

  if (type === 'rod') {
    const url = rodIcon(sprite, 4);
    iconCache.set(key, url);
    return url;
  }

  if (type === 'sword') {
    const url = swordIcon(sprite, 4);
    iconCache.set(key, url);
    return url;
  }

  if (type === 'clothing') {
    const [kind] = sprite.split(':');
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
    const backKinds = [
      'wings_angel',
      'wings_fairy',
      'wings_cyber',
      'wings_demon',
      'sparkle_aura',
      'magic_orb',
    ];
    const slot: 'hat' | 'face' | 'top' | 'back' = hatKinds.includes(kind!)
      ? 'hat'
      : faceKinds.includes(kind!)
        ? 'face'
        : backKinds.includes(kind!)
          ? 'back'
          : 'top';
    // Apparel with dedicated pixel art but no other picture (chef toque, beret, halo, bandage…)
    // renders as an isolated item on transparency instead of a bald chibi mannequin.
    if (slot === 'hat' || slot === 'face' || slot === 'back') {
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
 * 2026 Masterpiece Fishing Rod Pixel Art:
 * Diagonal 45-degree rods with detailed grip, reel, line guides, flex taper, and suspended bobber.
 */
export function drawFishingRod(sprite: string): PixelGrid {
  const [, subtype = 'twig'] = sprite.split(':');
  const g = new PixelGrid(28, 28);

  // Rod blank (Thân cần câu chéo từ góc dưới trái (4, 23) vút lên góc trên phải (23, 4))
  const drawBlank = (col: string, lCol: string, dCol: string) => {
    // Butt and handle
    g.rect(4, 22, 3, 3, dCol);
    g.rect(5, 21, 3, 3, col);
    g.rect(6, 20, 3, 3, lCol);

    // Main rod taper segments
    const pts = [
      [7, 19],
      [8, 18],
      [9, 17],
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

    pts.forEach(([x, y], idx) => {
      // Taper: thicker at bottom, thinner at tip
      if (idx < 6) {
        g.set(x!, y!, col);
        g.set(x! + 1, y!, lCol);
        g.set(x!, y! + 1, dCol);
      } else if (idx < 12) {
        g.set(x!, y!, col);
        g.set(x! + 1, y!, lCol);
      } else {
        g.set(x!, y!, lCol);
      }
    });

    // Tip guide
    g.set(23, 3, '#f8fafc');
  };

  switch (subtype) {
    case 'twig': {
      // Natural twisted branch with leafy shoot
      drawBlank('#8b5a2b', '#a3713f', '#5c3919');
      // Knots on branch
      g.set(11, 14, '#5c3919');
      g.set(16, 9, '#5c3919');
      // Small fresh green leaf sprouting
      g.set(15, 8, '#65a30d');
      g.set(14, 7, '#84cc16');
      // Simple twine string tied to handle
      g.rect(6, 21, 2, 2, '#d4a373');
      // Dangling fishing line and cork bobber
      g.set(23, 4, '#e2e8f0');
      g.set(23, 6, '#e2e8f0');
      g.set(22, 8, '#e2e8f0');
      g.set(22, 10, '#e2e8f0');
      // Tiny bobber
      g.rect(21, 11, 3, 2, '#ef4444');
      g.rect(21, 13, 3, 1, '#ffffff');
      break;
    }

    case 'wooden': {
      // Varnished pine wood rod with brass accents
      drawBlank('#b47547', '#d99b6c', '#784620');
      // Turned wood grip with leather wrap
      g.rect(4, 21, 3, 4, '#45220c');
      g.set(5, 22, '#6b3713');
      g.set(6, 23, '#6b3713');
      // Golden brass reel seat
      g.rect(8, 18, 3, 3, '#f59e0b');
      g.set(9, 19, '#fef08a');
      g.rect(7, 20, 2, 2, '#78350f'); // reel spool
      // Line guides (Khoen kim loại)
      g.set(12, 13, '#94a3b8');
      g.set(16, 9, '#94a3b8');
      g.set(20, 5, '#94a3b8');
      // Dangling line and painted wooden bobber
      g.set(23, 4, '#f8fafc');
      g.set(23, 7, '#f8fafc');
      g.set(22, 10, '#f8fafc');
      g.rect(21, 11, 3, 2, '#dc2626');
      g.rect(21, 13, 3, 2, '#f8fafc');
      break;
    }

    case 'fiberglass': {
      // Vivid cyan flexible fiberglass with neoprene handle
      drawBlank('#06b6d4', '#67e8f9', '#0e7490');
      // Black EVA foam grip
      g.rect(4, 21, 3, 4, '#1e293b');
      g.set(5, 22, '#334155');
      // Modern spinning reel
      g.rect(8, 17, 4, 3, '#38bdf8');
      g.rect(7, 19, 3, 3, '#0284c7');
      g.set(8, 20, '#bae6fd');
      // Ceramic guide rings
      g.set(12, 13, '#0284c7');
      g.set(16, 9, '#0284c7');
      g.set(20, 5, '#0284c7');
      // Fluorescent high-vis line
      g.set(23, 4, '#a7f3d0');
      g.set(23, 7, '#a7f3d0');
      g.set(22, 10, '#a7f3d0');
      g.rect(21, 11, 3, 2, '#f97316');
      g.rect(21, 13, 3, 2, '#38bdf8');
      break;
    }

    case 'carbon':
    case 'pro_carbon': {
      // High-modulus carbon fiber with matte black & diamond weave
      drawBlank('#334155', '#64748b', '#0f172a');
      // Carbon weave cross pattern
      g.set(9, 17, '#94a3b8');
      g.set(13, 13, '#94a3b8');
      g.set(17, 9, '#94a3b8');
      // Split grip carbon handle
      g.rect(4, 21, 3, 4, '#020617');
      g.set(4, 21, '#475569');
      // Metallic titanium reel with purple anodized spool
      g.rect(8, 17, 4, 4, '#6366f1');
      g.set(9, 18, '#c7d2fe');
      g.rect(7, 19, 3, 3, '#1e1b4b');
      // Titanium micro-guides
      g.set(12, 13, '#818cf8');
      g.set(16, 9, '#818cf8');
      g.set(20, 5, '#818cf8');
      // Braided high-spec line
      g.set(23, 4, '#e0e7ff');
      g.set(23, 7, '#e0e7ff');
      g.set(22, 10, '#e0e7ff');
      g.rect(21, 11, 3, 2, '#ec4899');
      g.rect(21, 13, 3, 2, '#f43f5e');
      break;
    }

    case 'golden': {
      // 24K Royal Gold blank with radiant luster & ruby inlay
      drawBlank('#f59e0b', '#fef08a', '#b45309');
      // Pure gold ornamental grip
      g.rect(4, 21, 3, 4, '#b45309');
      g.rect(5, 21, 2, 3, '#fbbf24');
      g.set(5, 22, '#fef08a');
      // Royal Dragon reel with ruby core
      g.rect(8, 17, 4, 4, '#f59e0b');
      g.set(9, 18, '#fef08a');
      g.rect(7, 19, 3, 3, '#b45309');
      g.set(8, 20, '#ef4444'); // ruby gem
      // Golden dragon scale guides
      g.set(12, 13, '#fbbf24');
      g.set(16, 9, '#fbbf24');
      g.set(20, 5, '#fbbf24');
      // Golden shimmering silk line
      g.set(23, 4, '#fef08a');
      g.set(23, 7, '#fef08a');
      g.set(22, 10, '#fef08a');
      // Royal Crown bobber
      g.rect(20, 10, 4, 2, '#fbbf24');
      g.set(21, 10, '#ef4444');
      g.set(22, 10, '#fef08a');
      g.rect(21, 12, 3, 2, '#ffffff');
      // Golden aura sparkle stars
      g.set(25, 2, '#fef08a');
      g.set(26, 3, '#ffffff');
      g.set(18, 2, '#fef08a');
      g.set(14, 6, '#fef08a');
      break;
    }

    case 'abyssal': {
      // Eldritch abyssal bone with glowing violet luminescent runes
      drawBlank('#7c3aed', '#c084fc', '#4c1d95');
      // Bone grip wrapped in abyssal leather
      g.rect(4, 21, 3, 4, '#2e1065');
      g.set(5, 22, '#a855f7');
      // Abyssal Eye reel (Con mắt hư không)
      g.rect(8, 17, 4, 4, '#6b21a8');
      g.set(9, 18, '#e879f9');
      g.rect(7, 19, 3, 3, '#3b0764');
      g.set(8, 20, '#22d3ee'); // glowing cyan eldritch eye pupil
      // Void thorn guides
      g.set(12, 13, '#c084fc');
      g.set(16, 9, '#c084fc');
      g.set(20, 5, '#c084fc');
      // Tendril void line
      g.set(23, 4, '#f0abfc');
      g.set(23, 7, '#f0abfc');
      g.set(22, 10, '#f0abfc');
      // Abyssal skull/pearl bobber
      g.rect(21, 10, 3, 3, '#67e8f9');
      g.set(22, 11, '#0891b2');
      g.rect(21, 13, 3, 1, '#c084fc');
      // Violet magic sparkles
      g.set(25, 2, '#e879f9');
      g.set(24, 1, '#ffffff');
      g.set(19, 3, '#a855f7');
      g.set(10, 11, '#c084fc');
      break;
    }

    case 'divine': {
      // Tier 7: Brushed Platinum & Radiant Sacred Gold with glacial sapphire gem
      drawBlank('#f8fafc', '#ffffff', '#94a3b8');
      g.rect(4, 21, 3, 4, '#cbd5e1');
      g.rect(5, 21, 2, 3, '#fde68a');
      g.set(5, 22, '#ffffff');
      // Sacred Platinum-Gold Reel with Sapphire core
      g.rect(8, 17, 4, 4, '#fde68a');
      g.set(9, 18, '#ffffff');
      g.rect(7, 19, 3, 3, '#e2e8f0');
      g.set(8, 20, '#38bdf8');
      // Radiant gold guides
      g.set(12, 13, '#fbbf24');
      g.set(16, 9, '#fbbf24');
      g.set(20, 5, '#fbbf24');
      // Celestial silk line & sacred halo bobber
      g.set(23, 4, '#ffffff');
      g.set(23, 7, '#fef08a');
      g.set(22, 10, '#ffffff');
      g.rect(20, 10, 4, 2, '#fde68a');
      g.set(21, 10, '#38bdf8');
      g.rect(21, 12, 3, 2, '#f8fafc');
      // Sacred light motes
      g.set(25, 2, '#ffffff');
      g.set(24, 1, '#fde68a');
      g.set(18, 2, '#38bdf8');
      g.set(14, 6, '#ffffff');
      break;
    }

    case 'eternal': {
      // Tier 8: Obsidian Void-Gold & Prismatic Diamond Astral Rod
      drawBlank('#581c87', '#e879f9', '#1e1b4b');
      g.rect(4, 21, 3, 4, '#1e1b4b');
      g.rect(5, 21, 2, 3, '#f59e0b');
      g.set(5, 22, '#fde047');
      // Astral Clockwork Reel with Prismatic Diamond core
      g.rect(8, 17, 4, 4, '#f59e0b');
      g.set(9, 18, '#fde047');
      g.rect(7, 19, 3, 3, '#3b0764');
      g.set(8, 20, '#ffffff');
      // Diamond guides
      g.set(12, 13, '#fde047');
      g.set(16, 9, '#e879f9');
      g.set(20, 5, '#fde047');
      // Starlight line & Eternal Crown bobber
      g.set(23, 4, '#fde047');
      g.set(23, 7, '#e879f9');
      g.set(22, 10, '#67e8f9');
      g.rect(20, 10, 4, 2, '#e879f9');
      g.set(21, 10, '#fde047');
      g.set(22, 10, '#ffffff');
      g.rect(21, 12, 3, 2, '#3b0764');
      // Astral ring & diamond stars
      g.set(25, 2, '#fde047');
      g.set(26, 3, '#e879f9');
      g.set(23, 1, '#67e8f9');
      g.set(18, 2, '#ffffff');
      g.set(13, 6, '#fde047');
      break;
    }
  }

  g.outline(INK);
  return g;
}

const rodCache = new Map<string, string>();
export function rodIcon(spriteOrId: string, scale = 4): string {
  const safeScale = scale > 12 ? Math.max(2, Math.round(scale / 16)) : Math.max(1, scale);
  const key = spriteOrId + '@' + safeScale;
  const hit = rodCache.get(key);
  if (hit) return hit;
  // If sprite is a full key like 'rod:twig:#8b5a2b', use directly; otherwise construct
  const sprite = spriteOrId.startsWith('rod:')
    ? spriteOrId
    : spriteOrId === 'rod_wooden'
      ? 'rod:wooden:#b47547'
      : spriteOrId === 'rod_fiberglass'
        ? 'rod:fiberglass:#06b6d4'
        : spriteOrId === 'rod_pro_carbon'
          ? 'rod:pro_carbon:#334155'
          : spriteOrId === 'rod_golden_legend'
            ? 'rod:golden:#f59e0b'
            : spriteOrId === 'rod_abyssal'
              ? 'rod:abyssal:#8b5cf6'
              : spriteOrId === 'rod_divine_radiance' || spriteOrId === 'rod_divine'
                ? 'rod:divine:#f8fafc'
                : spriteOrId === 'rod_eternal_cosmos' || spriteOrId === 'rod_eternal'
                  ? 'rod:eternal:#e879f9'
                  : 'rod:twig:#8b5a2b';
  const url = drawFishingRod(sprite).toCanvas(safeScale).toDataURL();
  rodCache.set(key, url);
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

const swordCache = new Map<string, string>();
export function swordIcon(spriteOrId: string, scale = 4): string {
  const safeScale = scale > 12 ? Math.max(2, Math.round(scale / 16)) : Math.max(1, scale);
  const key = spriteOrId + '@' + safeScale;
  const hit = swordCache.get(key);
  if (hit) return hit;
  const sprite = spriteOrId.startsWith('sword:')
    ? spriteOrId
    : spriteOrId === 'sword_iron' || spriteOrId === 'iron'
      ? 'sword:iron:#c3dfed'
      : spriteOrId === 'sword_crystal' || spriteOrId === 'crystal'
        ? 'sword:crystal:#8af5de'
        : spriteOrId === 'sword_ancient'
          ? 'sword:ancient:#f59e0b'
          : spriteOrId === 'sword_flame'
            ? 'sword:flame:#ef4444'
            : spriteOrId === 'sword_frost'
              ? 'sword:frost:#38bdf8'
              : 'sword:training:#d9bea2';
  const url = drawSword(sprite).toCanvas(safeScale).toDataURL();
  swordCache.set(key, url);
  return url;
}
