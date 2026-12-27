import {
  type CaveRoomKind,
  CAVE_BIOMES,
  CAVE_CAMP_THEME,
  CAVE_EXIT,
  CAVE_GATE,
  CAVE_MYSTIC,
  specialRoom,
  CAVE_HEIGHT,
  CAVE_MAX_FLOOR,
  CAVE_SHOP,
  CAVE_SPAWN,
  CAVE_STAIRS,
  CAVE_SWORD_LADDER,
  CAVE_WEAPONS,
  CAVE_WIDTH,
  caveBiomeForFloor,
  caveFloorLayout,
  type CaveBiomeConfig,
  type CaveChest,
  type CaveDecorProp,
  type CaveObstacle,
} from '@cozy/game-data';
import { mulberry, shade } from './pixel';
import { drawTree, paintProp } from './town';

export type Ctx = CanvasRenderingContext2D;

/** Backward-compatible floor theme lookup (index 0 = Camp, 1..18 = 6 Biomes). */
export const CAVE_THEMES: readonly { name: string; floor: string; rock: string; light: string }[] =
  Array.from({ length: CAVE_MAX_FLOOR + 1 }, (_, floor) => {
    if (floor === 0) {
      return {
        name: CAVE_CAMP_THEME.name,
        floor: CAVE_CAMP_THEME.floor,
        rock: CAVE_CAMP_THEME.rock,
        light: CAVE_CAMP_THEME.accent,
      };
    }
    const biome = caveBiomeForFloor(floor);
    return {
      name: `${biome.name} · Tầng ${floor}`,
      floor: biome.palette.floor,
      rock: biome.palette.rock,
      light: biome.palette.accent,
    };
  });

export function rect(c: Ctx, color: string, x: number, y: number, w: number, h: number) {
  c.fillStyle = color;
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export function poly(c: Ctx, color: string, points: number[][]) {
  c.fillStyle = color;
  c.beginPath();
  points.forEach(([x, y], i) =>
    i ? c.lineTo(Math.round(x!), Math.round(y!)) : c.moveTo(Math.round(x!), Math.round(y!)),
  );
  c.closePath();
  c.fill();
}

export function oval(c: Ctx, color: string, x: number, y: number, rx: number, ry: number) {
  const iry = Math.floor(ry);
  if (iry <= 0 || rx <= 0) return;
  for (let dy = -iry; dy <= iry; dy++) {
    const ratio = (dy * dy) / (ry * ry);
    if (ratio > 1) continue;
    const dx = Math.floor(rx * Math.sqrt(Math.max(0, 1 - ratio)));
    rect(c, color, x - dx, y + dy, dx * 2 + 1, 1);
  }
}

export function stroke(c: Ctx, color: string, x: number, y: number, ex: number, ey: number, w = 1) {
  const n = Math.max(Math.abs(ex - x), Math.abs(ey - y), 1);
  for (let i = 0; i <= n; i++) rect(c, color, x + ((ex - x) * i) / n, y + ((ey - y) * i) / n, w, w);
}

export function glow(c: Ctx, x: number, y: number, color: string, radius: number, alpha = 0.18) {
  // On the small picture of one thing, light that reached the edge would end in a straight line.
  const { width, height } = c.canvas;
  if (width < CAVE_WIDTH) radius = Math.max(1, Math.min(radius, x, y, width - x, height - y));
  const g = c.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, color);
  g.addColorStop(1, color + '00');
  c.save();
  c.globalAlpha = alpha;
  c.fillStyle = g;
  c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  c.restore();
}

function hexNumToCss(n: number): string {
  return `#${(n & 0xffffff).toString(16).padStart(6, '0')}`;
}

export function rock(c: Ctx, x: number, y: number, w: number, h: number, color: string, seed: number) {
  const r = mulberry(seed);
  const top = y - h;
  oval(c, '#0b101855', x + w * 0.5, y + 3, w * 0.6, Math.max(4, h * 0.12));
  poly(c, shade(color, -0.46), [
    [x, y - 4],
    [x - 3, top + h * 0.44],
    [x + w * 0.16, top + 7],
    [x + w * 0.6, top],
    [x + w * 0.9, top + 14],
    [x + w, y - 6],
    [x + w * 0.72, y + 4],
  ]);
  poly(c, color, [
    [x + 2, top + h * 0.42],
    [x + w * 0.2, top + 7],
    [x + w * 0.61, top + 3],
    [x + w * 0.89, top + 15],
    [x + w * 0.76, top + h * 0.54],
    [x + w * 0.29, top + h * 0.64],
  ]);
  poly(c, shade(color, -0.18), [
    [x + w * 0.29, top + h * 0.64],
    [x + w * 0.76, top + h * 0.54],
    [x + w * 0.89, top + 15],
    [x + w - 3, y - 8],
    [x + w * 0.73, y],
    [x + w * 0.4, y - 5],
  ]);
  stroke(c, shade(color, 0.3), x + w * 0.2, top + 7, x + w * 0.58, top + 4, 2);
  stroke(c, shade(color, -0.35), x + w * 0.29, top + h * 0.64, x + w * 0.2, y - 4);
  for (let i = 0; i < 8; i++) {
    const px = x + 6 + r() * Math.max(2, w - 12);
    const py = top + 12 + r() * Math.max(2, h - 18);
    rect(c, shade(color, r() * 0.28 - 0.22), px, py, 3 + r() * 7, 1);
  }
}

export function crystal(c: Ctx, x: number, y: number, size: number, color: string) {
  glow(c, x, y - size * 0.35, color, size * 1.9, 0.2);
  const shards: [number, number, number][] = [
    [-Math.round(size * 0.32), 2, 0.66],
    [Math.round(size * 0.3), 3, 0.78],
    [0, 0, 1],
  ];
  for (const [dx, dy, s] of shards) {
    const h = size * s;
    const w = Math.max(4, size * 0.24 * s);
    const xx = x + dx;
    const yy = y + dy;
    poly(c, shade(color, -0.5), [
      [xx - w, yy],
      [xx - w * 1.15, yy - h * 0.62],
      [xx, yy - h],
      [xx + w * 1.05, yy - h * 0.66],
      [xx + w * 0.85, yy],
    ]);
    poly(c, color, [
      [xx, yy - h],
      [xx + w * 0.9, yy - h * 0.65],
      [xx + w * 0.7, yy - 2],
      [xx, yy],
    ]);
    poly(c, shade(color, 0.5), [
      [xx, yy - h],
      [xx - w * 0.85, yy - h * 0.61],
      [xx - w * 0.5, yy - 3],
      [xx, yy - 6],
    ]);
    rect(c, '#ecfeff', xx - 1, yy - h + 3, 2, Math.max(3, h * 0.38));
  }
}

function mushroom(c: Ctx, x: number, y: number, color: string, s = 1) {
  oval(c, '#0b161b55', x, y + 2, 7 * s, 3 * s);
  rect(c, '#787262', x - 2 * s, y - 9 * s, 4 * s, 10 * s);
  rect(c, '#d6d1bc', x - 1 * s, y - 9 * s, 2 * s, 9 * s);
  oval(c, shade(color, -0.45), x, y - 9 * s, 9 * s, 3.5 * s);
  oval(c, color, x, y - 11.5 * s, 9 * s, 5.2 * s);
  oval(c, shade(color, 0.35), x - 2 * s, y - 13 * s, 5 * s, 2.5 * s);
  rect(c, '#ecfdf5', x - 4 * s, y - 14 * s, 3 * s, 2 * s);
  rect(c, '#ecfdf5', x + 3 * s, y - 11 * s, 2 * s, 2 * s);
}

export function barrel(c: Ctx, x: number, y: number) {
  oval(c, '#15202755', x, y + 2, 14, 5);
  rect(c, '#3d2a20', x - 11, y - 26, 22, 26);
  oval(c, '#b98d59', x, y - 25, 11, 4);
  for (let i = 0; i < 5; i++) rect(c, i % 2 ? '#a0784e' : '#855c39', x - 9 + i * 4, y - 23, 3, 22);
  for (const dy of [-20, -7]) {
    rect(c, '#323a42', x - 12, y + dy, 24, 4);
    rect(c, '#8d99a4', x - 10, y + dy, 20, 1);
  }
}

function lantern(c: Ctx, x: number, y: number, color = '#ffc46b') {
  glow(c, x, y - 8, color, 74, 0.24);
  stroke(c, '#1c2026', x, y - 28, x, y - 17, 2);
  rect(c, '#2d323a', x - 6, y - 18, 12, 18);
  rect(c, shade(color, -0.25), x - 4, y - 15, 8, 12);
  rect(c, shade(color, 0.45), x - 2, y - 13, 4, 8);
  rect(c, '#ffffff', x - 1, y - 11, 2, 5);
  rect(c, '#1d242c', x - 7, y, 14, 3);
}

/**
 * Paints the 1280×800 ground, 2.5D perimeter walls, recessed stairs, portals, floor masonry,
 * sunken lava pits, and flat floor decorations for Floor 0 (Camp) and Floors 1..18 (6 Biomes).
 */
export function paintCaveWorld(floor: number): HTMLCanvasElement {
  const safeFloor = specialRoom(floor) ? floor : Math.max(0, Math.min(CAVE_MAX_FLOOR, Math.floor(floor)));
  const layout = caveFloorLayout(safeFloor);
  const canvas = document.createElement('canvas');
  canvas.width = CAVE_WIDTH;
  canvas.height = CAVE_HEIGHT;
  const c = canvas.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  const rand = mulberry(887 + safeFloor * 131);

  if (layout.isCamp) {
    paintCampGround(c, layout, rand);
  } else {
    paintDungeonGround(c, layout, rand);
  }
  return canvas;
}

function paintCampGround(c: Ctx, layout: ReturnType<typeof caveFloorLayout>, r: () => number) {
  // Base alpine moss-meadow clearing
  rect(c, '#3a5443', 0, 0, CAVE_WIDTH, CAVE_HEIGHT);
  rect(c, CAVE_CAMP_THEME.floor, 64, 96, CAVE_WIDTH - 128, CAVE_HEIGHT - 168);

  // Soft painterly grass & meadow patches (zero grid artifacts)
  for (let i = 0; i < 950; i++) {
    const x = 64 + r() * (CAVE_WIDTH - 128);
    const y = 96 + r() * (CAVE_HEIGHT - 168);
    const rx = 6 + r() * 26;
    const ry = 3 + r() * 9;
    oval(c, shade(CAVE_CAMP_THEME.floor, r() * 0.14 - 0.07), x, y, rx, ry);
  }

  // Main warm organic flagstone expedition road: Pass 1 = seamless worn dirt underlays, Pass 2 = irregular flagstones
  const drawDirtUnderlay = (x0: number, y0: number, x1: number, y1: number, halfWidth: number) => {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const dirtSteps = Math.max(2, Math.floor(dist / 10));
    for (let s = 0; s <= dirtSteps; s++) {
      const t = s / dirtSteps;
      const cx = x0 + (x1 - x0) * t + (r() * 4 - 2);
      const cy = y0 + (y1 - y0) * t + (r() * 4 - 2);
      oval(c, '#47554270', cx, cy, halfWidth + 11, halfWidth * 0.72 + 7);
      oval(c, s % 2 === 0 ? '#685f4b' : '#5e5644', cx, cy, halfWidth + 6, halfWidth * 0.66 + 4);
      oval(c, '#776d56', cx + (r() * 6 - 3), cy + (r() * 4 - 2), halfWidth * 0.72, halfWidth * 0.45);
    }
  };

  const drawCobbleStrip = (x0: number, y0: number, x1: number, y1: number, halfWidth: number) => {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const ux = (x1 - x0) / dist;
    const uy = (y1 - y0) / dist;
    const nx = -uy;
    const ny = ux;

    // Varied-width irregular flagstones with warm bevel highlights & mossy stone joints
    const stonePalette = ['#a79e83', '#b5aa8d', '#968f78', '#bfb496', '#8d8873', '#aca288'];
    let along = 4;
    let rowIdx = 0;
    while (along < dist - 4) {
      const rowStep = 13 + Math.floor(r() * 5);
      const cx = x0 + ux * along;
      const cy = y0 + uy * along;
      let across = -halfWidth + 2 + (rowIdx % 2) * 5;
      while (across <= halfWidth - 3) {
        const sw = 10 + Math.floor(r() * 10); // Varied stone width (10..19)
        const sh = 8 + Math.floor(r() * 6); // Varied stone length (8..13)
        const jx = r() * 3 - 1.5;
        const jy = r() * 3 - 1.5;
        const px = cx + nx * (across + sw * 0.4) + jx;
        const py = cy + ny * (across + sw * 0.4) + jy;
        const hw = sw * 0.48;
        const hh = sh * 0.48;
        const c1 = r() * 2.2 - 1.1;
        const c2 = r() * 2.2 - 1.1;
        const base = stonePalette[Math.floor(r() * stonePalette.length)]!;

        // Dark packed-earth crevice shadow under stone
        poly(c, '#4c4639', [
          [px - hw - 1, py - hh + 1],
          [px + hw + 1, py - hh + 1],
          [px + hw + 1, py + hh + 2],
          [px - hw - 1, py + hh + 2],
        ]);
        // Irregular bevelled flagstone body
        poly(c, base, [
          [px - hw + c1, py - hh],
          [px + hw, py - hh + c2],
          [px + hw - c1 * 0.6, py + hh],
          [px - hw, py + hh - c2 * 0.5],
        ]);
        // Warm top sunlit bevel highlight & lower shade lip
        rect(c, shade(base, 0.22), px - hw + 2, py - hh + 1, Math.max(4, sw - 5), 2);
        rect(c, shade(base, -0.24), px - hw + 1, py + hh - 1, Math.max(4, sw - 3), 1);

        // Occasional lush moss tufts tucked in flagstone joints
        if (r() < 0.24) {
          const mx = px + (r() > 0.5 ? hw : -hw);
          const my = py + (r() * 4 - 2);
          oval(c, '#4a6e4a', mx, my, 3.5, 2);
          rect(c, '#789c62', mx - 1, my - 1, 3, 1);
        }

        across += sw + 3 + Math.floor(r() * 3);
      }

      // Scattered smooth border pebbles hugging road edges
      for (const side of [-1, 1]) {
        if (r() < 0.65) {
          const edgeOff = side * (halfWidth + 5 + r() * 7);
          const bx = cx + nx * edgeOff + (r() * 6 - 3);
          const by = cy + ny * edgeOff + (r() * 6 - 3);
          const prx = 2.5 + r() * 3;
          const pry = 1.8 + r() * 2;
          oval(c, '#565143', bx, by + 1, prx + 0.8, pry + 0.5);
          oval(c, r() > 0.45 ? '#9f9882' : '#7f8375', bx, by, prx, pry);
          rect(c, '#cfc6ab', bx - 1, by - 1, Math.max(2, prx), 1);
        }
      }

      along += rowStep;
      rowIdx++;
    }
  };

  // Pass 1: All worn dirt underlays first so 3-way junctions merge cleanly with zero seam cuts
  drawDirtUnderlay(74, CAVE_SPAWN.y, CAVE_SHOP.x, CAVE_SHOP.y + 64, 30);
  drawDirtUnderlay(CAVE_SHOP.x, CAVE_SHOP.y + 64, CAVE_GATE.x, CAVE_GATE.y, 30);
  drawDirtUnderlay(CAVE_GATE.x, CAVE_GATE.y + 24, CAVE_MYSTIC.x, CAVE_MYSTIC.y, 20);
  drawDirtUnderlay(CAVE_SHOP.x, CAVE_SHOP.y + 76, 612, 560, 18);
  drawDirtUnderlay(560, 564, 290, 588, 16);
  drawDirtUnderlay(656, 560, 766, 550, 11);

  // Pass 2: All varied flagstones layered seamlessly over the unified dirt roadbed
  drawCobbleStrip(74, CAVE_SPAWN.y, CAVE_SHOP.x, CAVE_SHOP.y + 64, 30);
  drawCobbleStrip(CAVE_SHOP.x, CAVE_SHOP.y + 64, CAVE_GATE.x, CAVE_GATE.y, 30);
  drawCobbleStrip(CAVE_GATE.x, CAVE_GATE.y + 24, CAVE_MYSTIC.x, CAVE_MYSTIC.y, 18);

  // Handcrafted irregular stone plaza paving in front of Forge & Potion Counter
  const plazaX0 = CAVE_SHOP.x - 142;
  const plazaY0 = CAVE_SHOP.y - 54;
  const plazaW = 286;
  const plazaH = 82;
  oval(c, '#4954437a', CAVE_SHOP.x, plazaY0 + plazaH * 0.52, plazaW * 0.54, plazaH * 0.62);
  rect(c, '#5d5645', plazaX0, plazaY0, plazaW, plazaH);
  for (let i = 0; i < 40; i++) {
    oval(
      c,
      i % 2 === 0 ? '#6b624f' : '#534c3e',
      plazaX0 + 12 + r() * (plazaW - 24),
      plazaY0 + 8 + r() * (plazaH - 16),
      14 + r() * 18,
      6 + r() * 7,
    );
  }
  const plazaPalette = ['#b4a98c', '#a19980', '#c0b496', '#948d78', '#aba085'];
  for (let row = 0; row < 5; row++) {
    let px = plazaX0 + 4 + (row % 2) * 8;
    const py = plazaY0 + 4 + row * 15;
    while (px < plazaX0 + plazaW - 14) {
      const sw = 13 + Math.floor(r() * 12);
      const sh = 11 + Math.floor(r() * 3);
      const clampedW = Math.min(sw, plazaX0 + plazaW - 4 - px);
      const isNearFurnace = px > CAVE_SHOP.x + 64;
      const base = isNearFurnace
        ? shade(plazaPalette[Math.floor(r() * plazaPalette.length)]!, -0.06)
        : plazaPalette[Math.floor(r() * plazaPalette.length)]!;
      const j = r() * 1.6 - 0.8;
      poly(c, '#4b4538', [
        [px - 1, py + 1],
        [px + clampedW + 1, py + 1],
        [px + clampedW + 1, py + sh + 2],
        [px - 1, py + sh + 2],
      ]);
      poly(c, base, [
        [px + j, py],
        [px + clampedW, py + 1],
        [px + clampedW - j * 0.5, py + sh],
        [px, py + sh - 1],
      ]);
      rect(c, shade(base, 0.2), px + 2, py + 1, Math.max(4, clampedW - 4), 2);
      if (r() < 0.2 && (row === 0 || row === 4 || px < plazaX0 + 48)) {
        oval(c, '#4f734d', px + clampedW, py + sh - 2, 3.5, 2);
        rect(c, '#7fa367', px + clampedW - 1, py + sh - 3, 2, 1);
      }
      px += clampedW + 3;
    }
  }
  // Smooth border pebbles around the Forge plaza rim
  for (let i = 0; i < 24; i++) {
    const px = plazaX0 - 6 + r() * (plazaW + 12);
    const py = i % 2 === 0 ? plazaY0 - 4 + r() * 6 : plazaY0 + plazaH + r() * 6;
    oval(c, '#524c3e', px, py + 1, 4, 2.5);
    oval(c, '#a39c85', px, py, 3.2, 2);
    rect(c, '#d5ccb2', px - 1, py - 1, 2, 1);
  }

  // Cozy winding flagstone paths curving down to Campfire (612, 574) & Crystal Spring (248, 596)
  drawCobbleStrip(CAVE_SHOP.x, CAVE_SHOP.y + 76, 612, 560, 18);
  drawCobbleStrip(560, 564, 290, 588, 16);
  // Stepping-stone expedition spur connecting campfire clearing to minecart loading rails
  drawCobbleStrip(656, 560, 766, 550, 11);

  // Camp Crystal Healing Spring Basin at (248, 596, r=56)
  for (const h of layout.hazards) {
    if (h.kind === 'healing_spring') {
      oval(c, '#1c3336', h.x, h.y + 4, h.radius + 8, h.radius * 0.62 + 6);
      oval(c, '#587872', h.x, h.y + 2, h.radius + 5, h.radius * 0.6 + 3);
      oval(c, '#145369', h.x, h.y + 2, h.radius - 2, h.radius * 0.56);
      oval(c, '#1d8a99', h.x, h.y, h.radius - 6, h.radius * 0.48);
      oval(c, '#4adbc8', h.x - 4, h.y - 3, h.radius - 16, h.radius * 0.34);
      oval(c, '#a7f3d0', h.x - 10, h.y - 7, 14, 5);
      // Decorative mossy stones around spring rim
      for (let i = 0; i < 10; i++) {
        const ang = (i * Math.PI * 2) / 10;
        const rx = h.x + Math.cos(ang) * (h.radius + 1);
        const ry = h.y + Math.sin(ang) * (h.radius * 0.58 + 1);
        oval(c, '#4f625c', rx, ry, 8, 5);
        oval(c, '#85988a', rx - 1, ry - 2, 5, 2);
      }
      glow(c, h.x, h.y, '#5eead4', h.radius * 1.55, 0.22);
    }
  }

  // === RIGHT-MID EXPEDITION CAMP CLEARING STORYTELLING (x: 680..1040, y: 420..650) ===
  // 1. Mossy stepped stone ruins & ancient carved trail markers (x: 726..856, y: 432..494)
  oval(c, '#32483990', 792, 464, 68, 30);
  const ruinSlabs: [number, number, number, number][] = [
    [734, 444, 54, 24],
    [792, 440, 48, 22],
    [752, 466, 62, 22],
    [818, 462, 34, 20],
  ];
  for (const [rx, ry, rw, rh] of ruinSlabs) {
    rect(c, '#3e4742', rx, ry + 2, rw, rh);
    rect(c, '#7a847b', rx + 1, ry, rw - 2, rh - 2);
    rect(c, '#a6ae9d', rx + 2, ry + 1, rw - 5, 2);
    rect(c, '#566059', rx + Math.floor(rw * 0.45), ry + 3, 1, rh - 6);
    oval(c, '#46704e', rx + 6, ry + rh - 4, 9, 4);
    oval(c, '#7ca367', rx + 5, ry + rh - 5, 5, 2);
  }
  // Carved ancient directional rune stone inset in the mossy ruin center
  rect(c, '#2d3a3c', 777, 455, 14, 14);
  rect(c, '#5eead4', 782, 458, 4, 8);
  rect(c, '#5eead4', 780, 460, 8, 3);
  rect(c, '#ecfeff', 783, 459, 2, 4);
  glow(c, 784, 462, '#5eead4', 34, 0.16);

  // 2. Organic mossy bedrock outcrop with jagged turquoise & amber mineral fissures (x: 882..1016, y: 432..498)
  poly(c, '#3c4d4488', [
    [892, 466],
    [918, 442],
    [968, 438],
    [1012, 456],
    [1002, 486],
    [952, 492],
    [902, 484],
  ]);
  poly(c, '#56645e', [
    [900, 464],
    [926, 446],
    [966, 444],
    [998, 460],
    [986, 480],
    [940, 482],
  ]);
  poly(c, '#6a7870', [
    [912, 462],
    [934, 450],
    [964, 449],
    [984, 462],
    [962, 474],
    [928, 474],
  ]);
  // Jagged natural mineral crack branching organically through the bedrock
  const veinPts: [number, number][] = [
    [912, 466],
    [930, 456],
    [946, 460],
    [964, 452],
    [982, 462],
    [992, 468],
  ];
  for (let i = 0; i < veinPts.length - 1; i++) {
    const [x1, y1] = veinPts[i]!;
    const [x2, y2] = veinPts[i + 1]!;
    stroke(c, '#1c3b3d', x1, y1, x2, y2, 4);
    stroke(c, '#2dd4bf', x1, y1, x2, y2, 2);
    stroke(c, '#ccfbf1', x1 + 1, y1, x2, y2, 1);
  }
  // Short secondary amber-gold vein fork
  stroke(c, '#4d331d', 946, 460, 956, 472, 3);
  stroke(c, '#4d331d', 956, 472, 974, 476, 3);
  stroke(c, '#f59e0b', 946, 460, 956, 472, 1.5);
  stroke(c, '#fbbf24', 956, 472, 974, 476, 1.5);
  // Moss cushions hugging the bedrock edge
  oval(c, '#436b4a', 918, 478, 12, 5);
  oval(c, '#6f965d', 916, 476, 7, 3);
  oval(c, '#436b4a', 974, 446, 10, 4);
  glow(c, 954, 460, '#5eead4', 56, 0.16);
  crystal(c, 992, 468, 17, '#5eead4');
  crystal(c, 912, 472, 13, '#fbbf24');
  crystal(c, 956, 458, 11, '#7eeed5');

  // 3. Woven expedition camp rug, rolled bedroll & visible supply sacks beside campfire (x: 652..756, y: 520..596)
  // Soft shadow + terracotta & jade expedition rug
  rect(c, '#212d2570', 658, 550, 68, 46);
  rect(c, '#7c342b', 656, 548, 66, 44);
  rect(c, '#a24739', 659, 551, 60, 38);
  rect(c, '#d7aa5c', 662, 554, 54, 32);
  rect(c, '#2b615d', 665, 557, 48, 26);
  // Geometric diamond weave motif in center of rug
  poly(c, '#e8c474', [
    [689, 560],
    [701, 570],
    [689, 580],
    [677, 570],
  ]);
  poly(c, '#b34c3d', [
    [689, 564],
    [695, 570],
    [689, 576],
    [683, 570],
  ]);
  rect(c, '#fff3cf', 688, 569, 2, 2);
  // Cream carpet tassels along left & right rug ends
  for (let fy = 550; fy <= 590; fy += 4) {
    rect(c, '#e6d7b5', 652, fy, 4, 2);
    rect(c, '#e6d7b5', 722, fy, 4, 2);
  }
  // Rolled canvas explorer bedroll perched along upper rug edge
  oval(c, '#1c242066', 690, 546, 22, 6);
  rect(c, '#8d7552', 670, 538, 40, 10);
  rect(c, '#ccb48a', 671, 539, 38, 4);
  rect(c, '#543422', 679, 538, 3, 10);
  rect(c, '#543422', 698, 538, 3, 10);
  oval(c, '#b59a70', 670, 543, 3, 5);
  oval(c, '#705a3e', 710, 543, 3, 5);
  // Plump burlap expedition supply sacks tucked visibly right beside rug & above the bottom HUD dock
  const drawSupplySack = (sx: number, sy: number, tint: string) => {
    oval(c, '#1b272266', sx, sy + 7, 13, 5);
    oval(c, shade(tint, -0.3), sx, sy, 11, 9);
    oval(c, tint, sx - 1, sy - 1, 9, 7);
    oval(c, shade(tint, 0.25), sx - 3, sy - 4, 5, 3);
    rect(c, '#5c3c24', sx - 5, sy - 9, 10, 2); // tied rope neck
    oval(c, shade(tint, -0.1), sx, sy - 11, 5, 3);
  };
  drawSupplySack(684, 520, '#b69868');
  drawSupplySack(706, 524, '#a6875a');
  drawSupplySack(740, 544, '#9d835d');
  // Resting miner's pickaxe on ground beside rug & supply sacks
  stroke(c, '#6b472d', 728, 574, 746, 590, 3);
  stroke(c, '#a87950', 729, 574, 745, 588, 1);
  stroke(c, '#94a3b8', 723, 579, 735, 569, 3);
  stroke(c, '#e2e8f0', 724, 578, 734, 570, 1);

  // 4. Minecart timber gravel ballast bed, rail stoppers & shimmering ore heaps (x: 750..1016, y: 512..616)
  // Crushed slate-gravel ballast bed underneath the minecart spur
  oval(c, '#3e4c4988', 878, 554, 132, 42);
  rect(c, '#535e5c', 758, 524, 240, 58);
  for (let i = 0; i < 110; i++) {
    const gx = 758 + r() * 240;
    const gy = 522 + r() * 62;
    const col = i % 3 === 0 ? '#6e7b78' : i % 3 === 1 ? '#45504f' : '#85918b';
    rect(c, col, gx, gy, 2 + Math.floor(r() * 4), 2);
  }
  // Minecart spur tracks on lower-right camp clearing around minecart (874, 552)
  for (let x = 770; x < 985; x += 18) {
    rect(c, '#3d332c', x, 528, 5, 50);
    rect(c, '#90785a', x + 1, 529, 2, 48);
  }
  stroke(c, '#8c989e', 762, 535, 994, 535, 3);
  stroke(c, '#c7d2d6', 762, 535, 994, 535, 1);
  stroke(c, '#404a4f', 762, 571, 994, 571, 3);
  stroke(c, '#7e8a90', 762, 571, 994, 571, 1);
  // Heavy timber buffer stoppers at rail ends
  for (const bx of [758, 992]) {
    rect(c, '#3a291f', bx, 527, 7, 52);
    rect(c, '#8b6343', bx + 1, 528, 4, 48);
    rect(c, '#b88c5e', bx + 1, 528, 2, 46);
  }
  // Shimmering sorted ore heaps flanking the minecart tracks
  const drawOreHeap = (hx: number, hy: number, gemCol: string, secondaryCol: string) => {
    oval(c, '#1c262466', hx, hy + 7, 26, 10);
    oval(c, '#4c575c', hx, hy + 2, 23, 10);
    oval(c, '#667378', hx - 3, hy - 1, 18, 8);
    for (let i = 0; i < 6; i++) {
      const ox = hx - 13 + i * 5 + (i % 2) * 2;
      const oy = hy + 1 - (i % 3) * 3;
      oval(c, i % 2 === 0 ? gemCol : secondaryCol, ox, oy, 4.5, 3.2);
      rect(c, '#ffffff', ox - 1, oy - 2, 2, 1);
    }
    glow(c, hx, hy - 2, gemCol, 36, 0.16);
  };
  drawOreHeap(802, 514, '#5eead4', '#94a3b8');
  drawOreHeap(952, 514, '#f59e0b', '#d99a64');
  drawOreHeap(832, 602, '#e2a36b', '#8d99a2');
  drawOreHeap(946, 604, '#38bdf8', '#5eead4');
  // Wooden ore-sorting plank & shovel beside lower ore heap
  rect(c, '#4a3525', 866, 598, 46, 12);
  rect(c, '#9e764d', 868, 599, 42, 9);
  rect(c, '#c49b6c', 869, 600, 40, 2);

  // Soft ground contact shadows under camp obstacles
  for (const obs of layout.obstacles) {
    oval(
      c,
      '#121d2058',
      obs.rect.x + obs.rect.w / 2,
      obs.rect.y + obs.rect.h + 4,
      obs.rect.w * 0.56,
      Math.max(12, obs.rect.h * 0.32),
    );
  }

  // Warm orange furnace spill light pooling onto the cobblestones outside the Forge arch!
  glow(c, 603, 306, '#ff8b2b', 96, 0.3);
  glow(c, 603, 294, '#ffd466', 48, 0.24);
  oval(c, '#ff983833', 603, 314, 42, 18);

  // Continuous 2.5D northern mountain cliff wall (y: 0..96) with mossy overhanging vines
  for (let x = -24; x < CAVE_WIDTH + 32; x += 68) {
    rock(c, x, 98 + r() * 10, 88, 118 + r() * 32, '#707d78', x + 212);
  }
  // North cliff drop shadow onto clearing
  rect(c, '#15221e44', 64, 96, CAVE_WIDTH - 128, 12);
  for (let x = 24; x < CAVE_WIDTH - 24; x += 36) {
    const vy = 66 + r() * 18;
    oval(c, '#3e6948', x, vy, 26, 9);
    oval(c, '#769557', x - 5, vy - 4, 15, 5);
    for (let j = 0; j < 3; j++) {
      stroke(c, '#4b6c42', x + j * 5 - 4, vy, x + j * 5 - 3, vy + 14 + r() * 18);
    }
  }

  // West & East forest-cliff borders (x < 64 & x > 1216)
  for (let y = 132; y < 740; y += 64) {
    if (Math.abs(y - CAVE_SPAWN.y) > 76) {
      rock(c, -22, y, 78, 86, '#6a7873', y + 17);
    }
    rock(c, CAVE_WIDTH - 56, y, 82, 88, '#6a7873', y + 91);
  }

  // Southern forested ridge framing bottom (y >= 728)
  for (let x = -20; x < CAVE_WIDTH + 30; x += 72) {
    rock(c, x, CAVE_HEIGHT + 12, 90, 74 + r() * 20, '#5a6e65', x + 44);
  }

  // Cozy pine/oak trees tucked along outer non-playable border
  const borderTrees: [number, number, number][] = [
    [48, 175, 1.55],
    [44, 280, 1.45],
    [46, 560, 1.6],
    [52, 680, 1.65],
    [220, 108, 1.4],
    [664, 114, 1.5],
    [1130, 112, 1.45],
    [1236, 170, 1.5],
    [1242, 540, 1.65],
    [1234, 690, 1.75],
    [175, 768, 1.55],
    [410, 772, 1.6],
    [710, 770, 1.55],
    [1040, 768, 1.65],
  ];
  for (const [tx, ty, ts] of borderTrees) {
    drawTree(c, tx, ty, ts);
  }

  // Crystal clusters on camp ground + extra glowing cyan clusters flanking CỔNG HANG NGỌC!
  for (const prop of layout.decorProps) {
    if (prop.kind === 'crystal_cluster') {
      crystal(c, prop.x, prop.y, Math.round(28 * (prop.scale ?? 1)), hexNumToCss(prop.color ?? 0x5eead4));
    }
  }
  crystal(c, 700, 366, 24, '#38bdf8');
  crystal(c, 902, 362, 30, '#5eead4');
  crystal(c, 922, 338, 19, '#2dd4bf');
  crystal(c, 1164, 392, 22, '#7eeed5');

  // Wildflowers & meadow grass blades across walkable lawn
  for (let i = 0; i < 180; i++) {
    const x = 90 + r() * (CAVE_WIDTH - 180);
    const y = 135 + r() * (CAVE_HEIGHT - 230);
    // Keep cobblestones, forge plaza, expedition rug & minecart ballast tidy
    if (y > 290 && y < 455 && x > 80 && x < 1140) continue;
    if (x > 648 && x < 1018 && y > 426 && y < 626) continue;
    if (Math.hypot(x - 248, y - 596) < 76) continue;
    stroke(c, '#466444', x, y, x - 2, y - 6);
    stroke(c, '#9cad68', x + 2, y, x + 4, y - 5);
    if (i % 7 === 0) {
      oval(c, i % 14 === 0 ? '#f6cc8d' : '#a7f3d0', x, y - 7, 3, 2);
      rect(c, '#fff9d6', x, y - 8, 1, 1);
    }
  }

  // Campfire warm ground glow & Gate arcane threshold glow
  glow(c, 612, 568, '#ff9a3c', 135, 0.24);
  glow(c, CAVE_GATE.x, CAVE_GATE.y - 40, '#5eead4', 120, 0.22);

  // Camp lantern posts (from layout.torches)
  for (const torch of layout.torches) {
    if (Math.hypot(torch.x - 612, torch.y - 568) < 20) continue; // campfire itself
    lantern(c, torch.x, torch.y, hexNumToCss(torch.color));
  }
}

function paintDungeonGround(c: Ctx, layout: ReturnType<typeof caveFloorLayout>, r: () => number) {
  const biome = layout.biome;
  const pal = biome.palette;

  // Deep cavern surround behind 2.5D walls
  rect(c, pal.fog, 0, 0, CAVE_WIDTH, CAVE_HEIGHT);

  // Playable arena floor base (x: 64..1216, y: 96..728)
  rect(c, pal.floor, 64, 96, CAVE_WIDTH - 128, CAVE_HEIGHT - 168);

  // Organic layered mineral patches & stone flagstones (never a sterile grid)
  for (let i = 0; i < 1100; i++) {
    const x = 68 + r() * (CAVE_WIDTH - 136);
    const y = 100 + r() * (CAVE_HEIGHT - 176);
    const rx = 8 + r() * 30;
    const ry = 4 + r() * 11;
    const col = i % 3 === 0 ? pal.floorAlt : shade(pal.floor, r() * 0.14 - 0.07);
    oval(c, col, x, y, rx, ry);
  }

  // Biome-tailored floor masonry details
  if (biome.id === 'crystal_frost') {
    // Diagonal glacial sheen streaks & frozen facets
    for (let i = 0; i < 48; i++) {
      const x = 90 + r() * 1060;
      const y = 115 + r() * 580;
      const len = 18 + r() * 44;
      stroke(c, '#bae6fd35', x, y, x + len, y - len * 0.35, 2);
      stroke(c, '#ffffff22', x + 4, y - 2, x + len * 0.7, y - len * 0.24, 1);
    }
  } else if (biome.id === 'void_sanctum') {
    // Subtle carved obsidian temple tiles with faint violet inlaid borders
    for (let y = 128; y < 704; y += 64) {
      for (let x = 96; x < 1184; x += 80) {
        if ((x / 80 + y / 64 + 0.8) % 2 < 0.5) {
          rect(c, shade(pal.floor, 0.035), x, y, 74, 58);
          rect(c, '#7c3aed22', x, y, 74, 1);
          rect(c, '#7c3aed22', x, y, 1, 58);
        }
      }
    }
  } else if (biome.id === 'ancient_forge') {
    // Scorched dwarven basalt slabs + subtle glowing slag veins
    for (let i = 0; i < 36; i++) {
      const x = 96 + r() * 1080;
      const y = 120 + r() * 580;
      stroke(c, '#f9731630', x, y, x + 22 + r() * 34, y + (r() * 18 - 9), 2);
      stroke(c, '#fef08a22', x + 4, y, x + 18 + r() * 20, y + (r() * 12 - 6), 1);
    }
  } else if (biome.id === 'glowing_fungus') {
    // Glowing subterranean mycelium web filaments
    for (let i = 0; i < 42; i++) {
      const x = 96 + r() * 1080;
      const y = 120 + r() * 580;
      stroke(c, '#4ade8028', x, y, x + 16 + r() * 28, y + (r() * 20 - 10), 1);
      oval(c, '#2dd4bf22', x, y, 10 + r() * 16, 4 + r() * 6);
    }
  }

  // Crisp chiseled stone floor cracks & micro-pebbles
  for (let i = 0; i < 165; i++) {
    const x = 84 + r() * (CAVE_WIDTH - 168);
    const y = 114 + r() * (CAVE_HEIGHT - 210);
    stroke(c, shade(pal.floor, -0.28), x, y, x + 8, y - 3);
    stroke(c, shade(pal.floor, -0.28), x + 8, y - 3, x + 19, y + 2);
    stroke(c, shade(pal.floor, 0.14), x + 2, y + 2, x + 10, y - 1);
  }

  // Render flat ground decorations from layout.decorProps
  for (const prop of layout.decorProps) {
    paintGroundDecorProp(c, prop, biome);
  }

  // Render sunken Lava Pit obstacles directly into the ground layer (exact 1:1 with obs.rect!)
  for (const obs of layout.obstacles) {
    if (obs.kind === 'lava_pit') {
      paintSunkenLavaPit(c, obs.rect, r);
    } else {
      // Soft grounded foundation shadow for upright Y-sorted 2.5D obstacles
      oval(
        c,
        '#060a1066',
        obs.rect.x + obs.rect.w / 2,
        obs.rect.y + obs.rect.h + 2,
        obs.rect.w * 0.58,
        Math.max(10, obs.rect.h * 0.34),
      );
    }
  }

  // Paint recessed static floor rims under hazards so they integrate organically with terrain
  for (const h of layout.hazards) {
    if (h.kind === 'healing_spring') {
      oval(c, '#0e3640', h.x, h.y + 2, h.radius + 4, h.radius * 0.62 + 3);
      oval(c, '#146978', h.x, h.y + 1, h.radius - 2, h.radius * 0.56);
      oval(c, '#2dd4bf55', h.x, h.y, h.radius - 10, h.radius * 0.42);
      glow(c, h.x, h.y, '#5eead4', h.radius * 1.4, 0.2);
    } else if (h.kind === 'lava_pool') {
      oval(c, '#2b0d0a', h.x, h.y + 2, h.radius + 4, h.radius * 0.66 + 3);
      oval(c, '#9a1c14', h.x, h.y + 1, h.radius - 2, h.radius * 0.58);
      oval(c, '#ea580c', h.x - 3, h.y, h.radius - 10, h.radius * 0.44);
      oval(c, '#facc15aa', h.x - 6, h.y - 2, h.radius * 0.4, h.radius * 0.2);
      glow(c, h.x, h.y, '#f97316', h.radius * 1.45, 0.22);
    } else if (h.kind === 'frost_patch') {
      oval(c, '#1e3a5f88', h.x, h.y + 2, h.radius + 3, h.radius * 0.64 + 2);
      oval(c, '#7dd3fc55', h.x, h.y, h.radius - 4, h.radius * 0.56);
      oval(c, '#e0f2fe66', h.x - 6, h.y - 4, h.radius * 0.48, h.radius * 0.26);
    } else if (h.kind === 'poison_spore') {
      oval(c, '#14331d88', h.x, h.y + 2, h.radius + 3, h.radius * 0.62 + 2);
      oval(c, '#4d7c0f66', h.x, h.y, h.radius - 4, h.radius * 0.52);
    } else if (h.kind === 'void_rift') {
      oval(c, '#0a041a', h.x, h.y + 1, h.radius, h.radius * 0.6);
      oval(c, '#3b0764aa', h.x, h.y, h.radius - 8, h.radius * 0.46);
      glow(c, h.x, h.y, '#c084fc', h.radius * 1.45, 0.22);
    }
  }

  // === 2.5D PERIMETER CAVERN WALLS (matching CAVE_BLOCKERS 1:1!) ===
  // North cliff wall (y: 0..96) with chiseled vertical strata face & floor shadow
  rect(c, shade(pal.rockShadow, -0.3), 0, 0, CAVE_WIDTH, 34);
  for (let x = -28; x < CAVE_WIDTH + 32; x += 62) {
    rock(c, x, 94 + r() * 6, 84, 96 + r() * 26, pal.rock, x + layout.floor * 75);
  }
  // Crisp north wall base drop shadow onto playable floor (y: 96..112)
  const northShadow = c.createLinearGradient(0, 94, 0, 114);
  northShadow.addColorStop(0, '#04070dcc');
  northShadow.addColorStop(1, '#04070d00');
  c.fillStyle = northShadow;
  c.fillRect(64, 94, CAVE_WIDTH - 128, 20);

  // South cutaway rock wall (y: 728..800)
  for (let x = -24; x < CAVE_WIDTH + 32; x += 64) {
    rock(c, x, CAVE_HEIGHT + 16, 86, 88 + r() * 18, shade(pal.rock, -0.18), x + 19 + layout.floor * 13);
  }
  // West & East craggy walls (x: 0..64 & 1216..1280)
  for (let y = 112; y < 744; y += 58) {
    rock(c, -22, y, 86, 84, pal.rock, y + layout.floor * 11);
    rock(c, CAVE_WIDTH - 64, y, 86, 84, shade(pal.rock, -0.06), y + 41 + layout.floor * 17);
  }
  // West/East inner wall edge drop shadows
  rect(c, '#04070d55', 64, 96, 10, CAVE_HEIGHT - 168);
  rect(c, '#04070d55', CAVE_WIDTH - 74, 96, 10, CAVE_HEIGHT - 168);

  // Perimeter wall biome flora / crystals / icicles tucked along North & South cliff edges
  for (let i = 0; i < 42; i++) {
    const x = 92 + r() * (CAVE_WIDTH - 184);
    const y = i % 2 === 0 ? 102 : 724;
    if (biome.id === 'glowing_fungus') {
      mushroom(c, x, y, i % 3 === 0 ? '#2dd4bf' : pal.accent, 0.75 + r() * 0.65);
    } else if (biome.id === 'crystal_frost') {
      crystal(c, x, y, 14 + r() * 20, i % 3 === 0 ? '#bae6fd' : pal.accent);
    } else if (biome.id === 'ancient_forge') {
      if (i % 3 === 0) crystal(c, x, y, 14 + r() * 16, '#fb923c');
      else rock(c, x - 8, y, 18, 12, shade(pal.rock, -0.15), i + 51);
    } else if (biome.id === 'void_sanctum') {
      crystal(c, x, y, 15 + r() * 22, i % 2 === 0 ? '#c084fc' : '#38bdf8');
    } else if (i % 3 === 0) {
      crystal(c, x, y, 14 + r() * 20, pal.accent);
    } else if (biome.id === 'moss_sapphire' && i % 2 === 0) {
      mushroom(c, x, y, '#5eead4', 0.65 + r() * 0.5);
    } else {
      rock(c, x - 8, y, 16, 11, pal.rock, i + 77);
    }
  }

  // Timber support beams & wall torches aligned with layout.torches!
  for (const torch of layout.torches) {
    const isTop = torch.y < 200;
    if (isTop) {
      rect(c, '#17141a', torch.x - 24, 24, 12, 70);
      rect(c, '#6e553e', torch.x - 21, 27, 7, 65);
      rect(c, '#b3956a', torch.x - 20, 28, 2, 60);
      stroke(c, '#4f3d2f', torch.x - 16, 62, torch.x + 12, 34, 6);
      rect(c, '#2d373d', torch.x - 23, 62, 13, 5);
    }
    lantern(c, torch.x, torch.y, hexNumToCss(torch.color));
  }

  // === LEFT RETURN STAIRS (CAVE_EXIT = { 108, 416 }) ===
  oval(c, '#0b111c', CAVE_EXIT.x, CAVE_EXIT.y, 44, 34);
  for (let i = 0; i < 5; i++) {
    const sx = CAVE_EXIT.x - 32 + i * 5;
    const sy = CAVE_EXIT.y - 20 + i * 8;
    const sw = 62 - i * 9;
    rect(c, shade(pal.rock, -0.15), sx, sy, sw, 6);
    rect(c, shade(pal.rock, 0.25), sx, sy, sw, 2);
  }
  glow(c, CAVE_EXIT.x, CAVE_EXIT.y, '#ffca78', 54, 0.14);

  // === RIGHT DESCENT PORTAL (CAVE_STAIRS = { 1124, 416 }) ===
  const px = CAVE_STAIRS.x;
  const py = CAVE_STAIRS.y;
  oval(c, '#090e17', px, py + 10, 62, 30);
  oval(c, shade(pal.rock, 0.1), px, py + 8, 54, 24);
  oval(c, shade(pal.ambient, -0.2), px, py + 6, 44, 18);
  // Carved ancient portal arch monoliths framing the descent
  for (let i = 0; i < 7; i++) {
    const a = (i * Math.PI) / 6;
    const ax = px + Math.cos(a) * 52;
    const ay = py - 4 - Math.sin(a) * 68;
    rock(c, ax - 10, ay, 20, 26, shade(pal.rock, 0.08), i + layout.floor * 9);
    rect(c, pal.accent, ax - 2, ay - 16, 3, 8);
  }
  for (let i = 0; i < 5; i++) {
    rect(c, shade(pal.rock, -0.12 - i * 0.08), px - 30 + i * 4, py - 12 + i * 7, 60 - i * 8, 5);
    rect(c, shade(pal.rock, 0.22 - i * 0.08), px - 30 + i * 4, py - 12 + i * 7, 60 - i * 8, 1);
  }
  glow(c, px, py - 6, pal.accent, 96, 0.2);

  // The last of all halls has stars in its floor.
  if (layout.floor === 18 || (specialRoom(layout.floor)?.kind === 'arena' && biome.id === 'void_sanctum')) {
    glow(c, 604, 408, '#9333ea', 230, 0.24);
    for (let i = 0; i < 16; i++) {
      const ang = (i * Math.PI * 2) / 16;
      const sx = 604 + Math.cos(ang) * 210;
      const sy = 408 + Math.sin(ang) * 126;
      oval(c, i % 2 === 0 ? '#e879f9' : '#38bdf8', sx, sy, 4, 3);
      oval(c, '#ffffff', sx, sy, 1.5, 1.5);
    }
  }

  // Subtle atmospheric cave vignette drawing focus to the combat arena
  const vig = c.createRadialGradient(
    CAVE_WIDTH / 2,
    CAVE_HEIGHT / 2,
    260,
    CAVE_WIDTH / 2,
    CAVE_HEIGHT / 2,
    740,
  );
  vig.addColorStop(0, '#04081200');
  vig.addColorStop(1, '#0408128a');
  c.fillStyle = vig;
  c.fillRect(0, 0, CAVE_WIDTH, CAVE_HEIGHT);
}

function paintSunkenLavaPit(c: Ctx, rBox: { x: number; y: number; w: number; h: number }, r: () => number) {
  const { x, y, w, h } = rBox;
  // Jagged volcanic basalt crater rim matching exact collision footprint
  rect(c, '#1c0b0a', x - 4, y - 4, w + 8, h + 8);
  rect(c, '#43211e', x - 2, y - 2, w + 4, h + 4);
  rect(c, '#291210', x + 2, y + 2, w - 4, h - 4);
  // Deep recessed glowing magma basin
  rect(c, '#991b1b', x + 6, y + 6, w - 12, h - 12);
  rect(c, '#dc2626', x + 10, y + 10, w - 20, h - 20);
  // Swirling bright orange-yellow molten streams & dark cooling crust islands
  for (let i = 0; i < 14; i++) {
    const lx = x + 16 + r() * Math.max(8, w - 32);
    const ly = y + 14 + r() * Math.max(8, h - 28);
    oval(c, i % 3 === 0 ? '#facc15' : '#f97316', lx, ly, 10 + r() * 14, 4 + r() * 6);
  }
  for (let i = 0; i < 6; i++) {
    const cx = x + 18 + r() * Math.max(8, w - 36);
    const cy = y + 16 + r() * Math.max(8, h - 32);
    oval(c, '#3b1512', cx, cy, 8 + r() * 10, 4 + r() * 4);
  }
  // Top rim highlight bevel
  rect(c, '#7c443c', x - 2, y - 3, w + 4, 2);
  glow(c, x + w / 2, y + h / 2, '#f97316', Math.max(w, h) * 0.88, 0.28);
}

function paintGroundDecorProp(c: Ctx, prop: CaveDecorProp, biome: CaveBiomeConfig) {
  const accent = prop.color ? hexNumToCss(prop.color) : biome.palette.accent;
  const s = prop.scale ?? 1;

  if (prop.kind === 'rail') {
    const w = prop.w ?? 860;
    const h = prop.h ?? 52;
    const halfH = h / 2;
    for (let x = prop.x; x < prop.x + w; x += 26) {
      const curveY = prop.y + Math.sin(x / 210) * 20;
      rect(c, '#221c1e', x, curveY - halfH, 7, h);
      rect(c, '#6b5744', x + 1, curveY - halfH + 2, 3, h - 4);
    }
    for (let x = prop.x; x < prop.x + w; x += 4) {
      const curveY = prop.y + Math.sin(x / 210) * 20;
      for (const dy of [-halfH + 6, halfH - 9]) {
        rect(c, '#20262f', x, curveY + dy, 5, 4);
        rect(c, '#9ba49d', x, curveY + dy, 5, 1);
      }
    }
  } else if (prop.kind === 'crystal_bridge') {
    const w = prop.w ?? 220;
    const h = prop.h ?? 160;
    // Elevated luminous crystal / forge bridge deck
    rect(c, '#0b132088', prop.x - 4, prop.y + 4, w + 8, h + 4);
    rect(c, shade(accent, -0.55), prop.x, prop.y, w, h);
    rect(c, shade(accent, -0.3), prop.x + 4, prop.y + 6, w - 8, h - 12);
    // Transverse translucent crystal planks
    for (let px = prop.x + 8; px < prop.x + w - 12; px += 18) {
      rect(c, shade(accent, -0.1), px, prop.y + 10, 14, h - 20);
      rect(c, shade(accent, 0.38), px + 1, prop.y + 11, 12, 3);
      rect(c, '#ffffff44', px + 3, prop.y + 14, 8, h - 28);
    }
    // Glowing top & bottom carved energy railings
    rect(c, accent, prop.x, prop.y, w, 5);
    rect(c, '#ffffffbb', prop.x + 2, prop.y + 1, w - 4, 2);
    rect(c, accent, prop.x, prop.y + h - 5, w, 5);
    rect(c, '#ffffff99', prop.x + 2, prop.y + h - 4, w - 4, 1);
    glow(c, prop.x + w / 2, prop.y + h / 2, accent, Math.max(w, h) * 0.72, 0.2);
  } else if (prop.kind === 'void_rune_ring') {
    const rx = (prop.w ?? 260) / 2;
    const ry = (prop.h ?? 156) / 2;
    c.save();
    for (const factor of [1, 0.78, 0.52]) {
      c.strokeStyle = accent + (factor === 0.78 ? '85' : '48');
      c.lineWidth = factor === 0.78 ? 3 : 2;
      c.beginPath();
      c.ellipse(prop.x, prop.y, rx * factor, ry * factor, 0, 0, Math.PI * 2);
      c.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const x1 = prop.x + Math.cos(a) * rx * 0.52;
      const y1 = prop.y + Math.sin(a) * ry * 0.52;
      const x2 = prop.x + Math.cos(a) * rx;
      const y2 = prop.y + Math.sin(a) * ry;
      stroke(c, accent + '66', x1, y1, x2, y2, 2);
      oval(c, accent, x2, y2, 4, 3);
      oval(c, '#ffffff', x2, y2, 1.5, 1.5);
    }
    c.restore();
    glow(c, prop.x, prop.y, accent, rx * 1.15, 0.16);
  } else if (prop.kind === 'seal') {
    paintSeal(c, prop.x, prop.y, (prop.w ?? 280) / 2, (prop.h ?? 168) / 2, accent, biome.palette.rock);
  } else if (prop.kind === 'tiles') {
    const [w, h] = [prop.w ?? 600, prop.h ?? 400];
    const [x0, y0] = [prop.x - w / 2, prop.y - h / 2];
    rect(c, shade(biome.palette.rockShadow, -0.3), x0 - 6, y0 - 6, w + 12, h + 12);
    rect(c, shade(accent, -0.45), x0 - 3, y0 - 3, w + 6, h + 6);
    for (let y = 0; y < h; y += 44)
      for (let x = 0; x < w; x += 60) {
        const odd = (x / 60 + y / 44) % 2 === 1;
        const [tw, th] = [Math.min(58, w - x), Math.min(42, h - y)];
        rect(c, shade(biome.palette.rock, odd ? -0.34 : -0.42), x0 + x, y0 + y, tw, th);
        rect(c, shade(biome.palette.rock, odd ? -0.22 : -0.3), x0 + x, y0 + y, tw, 2);
        if ((x * 7 + y * 3) % 11 === 0)
          stroke(c, '#04070d55', x0 + x + 12, y0 + y + 8, x0 + x + 34, y0 + y + 28, 2);
      }
  } else if (prop.kind === 'carpet') {
    const w = prop.w ?? 240;
    const [x, y] = [prop.x, prop.y - 24];
    rect(c, '#04070d66', x, y + 4, w, 50);
    rect(c, shade(accent, -0.68), x, y, w, 48);
    rect(c, shade(accent, -0.5), x + 3, y + 5, w - 6, 38);
    for (let i = 14; i < w - 12; i += 34)
      poly(c, shade(accent, -0.2), [
        [x + i, y + 24],
        [x + i + 9, y + 15],
        [x + i + 18, y + 24],
        [x + i + 9, y + 33],
      ]);
    for (const dy of [4, 41]) rect(c, shade(accent, -0.15), x + 3, y + dy, w - 6, 2);
    // Worn through in places.
    for (let i = 30; i < w - 20; i += 118) oval(c, shade(biome.palette.floor, -0.05), x + i, y + 40, 12, 7);
  } else if (prop.kind === 'bones') {
    oval(c, '#04070d55', prop.x, prop.y + 7, 26, 8);
    for (const [dx, dy, ex, ey] of [
      [-20, 4, 2, 9],
      [-8, 11, 18, 3],
      [4, 10, 22, 11],
    ] as const) {
      stroke(c, '#8d8674', prop.x + dx, prop.y + dy + 1, prop.x + ex, prop.y + ey + 1, 4);
      stroke(c, '#e7e0cb', prop.x + dx, prop.y + dy, prop.x + ex, prop.y + ey, 3);
    }
    oval(c, '#8d8674', prop.x - 6, prop.y + 1, 10, 9);
    oval(c, '#efe8d4', prop.x - 7, prop.y - 1, 9, 8);
    rect(c, '#2a2620', prop.x - 12, prop.y - 2, 4, 4);
    rect(c, '#2a2620', prop.x - 5, prop.y - 2, 4, 4);
    rect(c, '#efe8d4', prop.x - 11, prop.y + 5, 8, 4);
  } else if (prop.kind === 'moss_patch') {
    oval(c, '#214d40', prop.x, prop.y, 28 * s, 14 * s);
    oval(c, '#347d63', prop.x - 4, prop.y - 2, 20 * s, 9 * s);
    oval(c, '#5eead466', prop.x - 6, prop.y - 4, 9 * s, 4 * s);
  } else if (prop.kind === 'puddle') {
    oval(c, '#10293388', prop.x, prop.y, 34 * s, 15 * s);
    oval(c, '#2a6b7c66', prop.x - 2, prop.y - 1, 25 * s, 10 * s);
    stroke(c, '#a5f3fc66', prop.x - 14 * s, prop.y - 3, prop.x + 10 * s, prop.y - 3, 1);
  } else if (prop.kind === 'ice_shard') {
    crystal(c, prop.x, prop.y, Math.round(22 * s), '#7dd3fc');
  } else if (prop.kind === 'magma_crack') {
    const w = prop.w ?? 80;
    stroke(c, '#450a0a', prop.x, prop.y, prop.x + w * 0.45, prop.y - 9, 5);
    stroke(c, '#450a0a', prop.x + w * 0.45, prop.y - 9, prop.x + w, prop.y + 4, 5);
    stroke(c, '#f97316', prop.x + 2, prop.y, prop.x + w * 0.45, prop.y - 9, 3);
    stroke(c, '#f97316', prop.x + w * 0.45, prop.y - 9, prop.x + w - 2, prop.y + 4, 3);
    stroke(c, '#fef08a', prop.x + 6, prop.y - 1, prop.x + w * 0.45, prop.y - 9, 1);
    glow(c, prop.x + w * 0.5, prop.y - 3, '#f97316', w * 0.65, 0.18);
  } else if (prop.kind === 'crystal_cluster') {
    crystal(c, prop.x, prop.y, Math.round(24 * s), accent);
  } else if (prop.kind === 'mushroom_cluster') {
    mushroom(c, prop.x - 10, prop.y + 3, accent, 0.85 * s);
    mushroom(c, prop.x + 10, prop.y + 2, shade(accent, 0.15), 0.72 * s);
    mushroom(c, prop.x, prop.y, accent, 1.15 * s);
  }
}

/** A great round of mosaic, with a star in the middle and signs along its rim. */
function paintSeal(c: Ctx, x: number, y: number, rx: number, ry: number, accent: string, stone: string) {
  oval(c, '#04070d55', x, y + 5, rx + 6, ry + 5);
  for (const [share, color] of [
    [1, shade(stone, -0.5)],
    [0.97, shade(stone, -0.3)],
    [0.84, shade(accent, -0.55)],
    [0.81, shade(stone, -0.44)],
    [0.5, shade(accent, -0.5)],
    [0.47, shade(stone, -0.36)],
  ] as const)
    oval(c, color, x, y, rx * share, ry * share);
  // The stones of the outer ring.
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    stroke(
      c,
      '#04070d77',
      x + Math.cos(a) * rx * 0.85,
      y + Math.sin(a) * ry * 0.85,
      x + Math.cos(a) * rx * 0.96,
      y + Math.sin(a) * ry * 0.96,
      2,
    );
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.13;
    const [sx, sy] = [x + Math.cos(a) * rx * 0.66, y + Math.sin(a) * ry * 0.66];
    oval(c, shade(accent, -0.35), sx, sy, 9, 6);
    oval(c, shade(accent, i % 3 ? -0.05 : 0.3), sx, sy, 5, 3);
  }
  const tip = (a: number, far: number) => [x + Math.cos(a) * rx * far, y + Math.sin(a) * ry * far];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    poly(c, shade(accent, i % 2 ? -0.42 : -0.2), [
      tip(a, i % 2 ? 0.34 : 0.46),
      tip(a + 0.36, 0.14),
      [x, y],
      tip(a - 0.36, 0.14),
    ]);
  }
  oval(c, shade(accent, 0.1), x, y, rx * 0.07, ry * 0.07);
  glow(c, x, y, accent, rx, 0.14);
}

export interface RenderedObstacleSprite {
  canvas: HTMLCanvasElement;
  worldX: number;
  worldY: number;
  originX: number;
  originY: number;
  depth: number;
}

/**
 * Paints an upright 2.5D obstacle sprite aligned 1:1 with `obstacle.rect` base footprint
 * so avatars naturally occlude behind canopies, roofs, spires, and pillars via Y-sorting!
 */
export function paintCaveObstacle(
  obstacle: CaveObstacle,
  biome: CaveBiomeConfig,
  isCamp: boolean,
): RenderedObstacleSprite | null {
  if (obstacle.kind === 'lava_pit') return null; // Sunken pit painted in ground layer

  const { rect: box } = obstacle;
  const vh = obstacle.visualHeight ?? 76;
  const margin =
    obstacle.kind === 'forge_building' || obstacle.kind === 'mystic_tent'
      ? 28
      : obstacle.kind === 'mushroom_trunk'
        ? 38
        : obstacle.kind === 'gate_arch'
          ? 34
          : 18;
  // Light spreads further than the thing itself, and would otherwise end in a straight edge.
  const halo = obstacle.kind === 'crystal_spire' ? Math.ceil(Math.max(box.w, vh) * 0.95) : 0;
  const padX = Math.max(margin, halo - Math.floor(box.w / 2));
  const padTop = Math.max(obstacle.kind === 'forge_building' ? 28 : 24, halo - box.h);
  const padBottom = Math.max(8, halo - Math.floor(vh * 0.5));

  const cw = box.w + padX * 2;
  const ch = box.h + vh + padTop + padBottom;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const c = canvas.getContext('2d')!;
  c.imageSmoothingEnabled = false;

  const fx = padX;
  const fy = ch - padBottom - box.h;
  const baseY = ch - padBottom;
  const cx = Math.round(cw / 2);

  if (obstacle.kind === 'forge_building') {
    paintForgeBuilding(c, fx, fy, box.w, box.h, vh);
  } else if (obstacle.kind === 'mystic_tent') {
    paintMysticTent(c, fx, fy, box.w, box.h, vh);
  } else if (obstacle.kind === 'campfire') {
    paintCampfireObstacle(c, cx, baseY - box.h / 2);
  } else if (obstacle.kind === 'gate_arch') {
    paintGateArch(c, fx, fy, box.w, box.h, vh);
  } else if (obstacle.kind === 'pillar') {
    paintTacticalPillar(c, fx, fy, box.w, box.h, vh, biome, isCamp);
  } else if (obstacle.kind === 'crystal_spire') {
    paintCrystalSpire(c, fx, fy, box.w, box.h, vh, biome);
  } else if (obstacle.kind === 'mushroom_trunk') {
    paintGiantMushroom(c, cx, baseY, box.w, box.h, vh, biome);
  } else if (obstacle.kind === 'void_obelisk') {
    paintVoidObelisk(c, fx, fy, box.w, box.h, vh);
  } else if (obstacle.kind === 'ruin_wall') {
    paintRuinWall(c, fx, fy, box.w, box.h, vh, biome, box.x + box.y);
  } else if (obstacle.kind === 'statue') {
    paintStatue(c, fx, fy, box.w, box.h, vh, biome);
  } else if (obstacle.kind === 'stalagmite') {
    paintStalagmite(c, fx, fy, box.w, box.h, vh, biome);
  }

  return {
    canvas,
    worldX: Math.round(box.x + box.w / 2),
    worldY: Math.round(box.y + box.h),
    originX: 0.5,
    originY: (ch - padBottom) / ch,
    depth: Math.round(box.y + box.h),
  };
}

/** The tent of strange things: violet cloth under a gold star, a lit doorway and a crystal ball on a small table. */
function paintMysticTent(c: Ctx, x: number, y: number, w: number, h: number, vh: number) {
  const bottom = y + h;
  const cx = x + w / 2;
  const eaves = y - 14;
  const peak = eaves - (vh - 34);
  oval(c, '#1b142a66', cx, bottom - 2, w * 0.54, 12);

  // Cloth walls in folds
  rect(c, '#2a1a42', x, eaves, w, bottom - eaves);
  for (let i = 0; i < 11; i++) {
    const fold = x + 2 + i * ((w - 4) / 11);
    rect(c, i % 2 ? '#4d2f78' : '#5d3a8e', fold, eaves + 2, Math.ceil((w - 4) / 11), bottom - eaves - 5);
    rect(c, '#7a54ad', fold + 1, eaves + 4, 1, bottom - eaves - 12);
  }
  rect(c, '#d9a441', x, bottom - 6, w, 3);

  // Doorway with the curtain drawn aside, warm light within
  poly(c, '#170e26', [
    [cx - 27, bottom],
    [cx - 23, eaves + 20],
    [cx, eaves + 7],
    [cx + 23, eaves + 20],
    [cx + 27, bottom],
  ]);
  glow(c, cx, bottom - 24, '#c084fc', 40, 0.5);
  poly(c, '#8a5cc0', [
    [cx - 27, bottom],
    [cx - 23, eaves + 20],
    [cx - 8, eaves + 11],
    [cx - 18, bottom - 22],
    [cx - 16, bottom],
  ]);
  poly(c, '#8a5cc0', [
    [cx + 27, bottom],
    [cx + 23, eaves + 20],
    [cx + 8, eaves + 11],
    [cx + 18, bottom - 22],
    [cx + 16, bottom],
  ]);
  rect(c, '#f3cf7a', cx - 21, bottom - 25, 5, 3);
  rect(c, '#f3cf7a', cx + 16, bottom - 25, 5, 3);
  // Table and crystal ball
  rect(c, '#6b4322', cx - 11, bottom - 13, 22, 4);
  rect(c, '#4a2d16', cx - 8, bottom - 9, 3, 8);
  rect(c, '#4a2d16', cx + 5, bottom - 9, 3, 8);
  oval(c, '#7e3fa8', cx, bottom - 21, 8, 8);
  oval(c, '#c99bf5', cx - 1, bottom - 22, 5, 5);
  rect(c, '#ffffff', cx - 4, bottom - 26, 3, 3);

  // Pointed roof in stripes, with a scalloped gold hem
  const stripes = 8;
  for (let i = 0; i < stripes; i++) {
    const a = x - 14 + ((w + 28) * i) / stripes;
    const b = x - 14 + ((w + 28) * (i + 1)) / stripes;
    poly(c, i % 2 ? '#3d2461' : '#6d44a6', [
      [cx, peak],
      [a, eaves + 6],
      [b, eaves + 6],
    ]);
    oval(c, i % 2 ? '#3d2461' : '#6d44a6', (a + b) / 2, eaves + 6, (b - a) / 2, 6);
    rect(c, '#f3cf7a', (a + b) / 2 - 1, eaves + 12, 3, 3);
  }
  stroke(c, '#a884d6', cx - 2, peak + 4, x - 6, eaves + 3, 1);
  stroke(c, '#d9a441', x - 14, eaves + 5, x + w + 14, eaves + 5, 2);

  // Pole with a star
  rect(c, '#d9a441', cx - 1, peak - 14, 3, 18);
  poly(c, '#ffe08a', [
    [cx, peak - 27],
    [cx + 4, peak - 19],
    [cx + 12, peak - 17],
    [cx + 5, peak - 12],
    [cx + 7, peak - 4],
    [cx, peak - 9],
    [cx - 7, peak - 4],
    [cx - 5, peak - 12],
    [cx - 12, peak - 17],
    [cx - 4, peak - 19],
  ]);

  // Crystals and potion jars by the walls
  crystal(c, x + 12, bottom, 17, '#c084fc');
  crystal(c, x + w - 14, bottom, 14, '#5eead4');
  for (const [dx, tone] of [
    [28, '#f472b6'],
    [w - 34, '#fbbf24'],
  ] as const) {
    rect(c, '#e9dfcf', x + dx + 2, bottom - 13, 3, 4);
    oval(c, tone, x + dx + 3, bottom - 5, 5, 5);
    rect(c, '#ffffff', x + dx + 1, bottom - 8, 2, 2);
  }
}

function paintForgeBuilding(c: Ctx, x: number, y: number, w: number, h: number, vh: number) {
  const bottom = y + h;
  const wallTop = y - 16;
  const roofPeak = wallTop - (vh - 28);

  // Masonry base wall & warm timber posts
  rect(c, '#3a302b', x, wallTop, w, bottom - wallTop);
  rect(c, '#b7a485', x + 5, wallTop + 4, w - 10, bottom - wallTop - 9);
  for (let sy = wallTop + 16; sy < bottom - 8; sy += 14) {
    rect(c, '#958268', x + 7, sy, w - 14, 1);
    for (let sx = x + 12 + (sy % 2) * 10; sx < x + w - 12; sx += 30) {
      rect(c, '#8b7961', sx, sy, 1, 13);
    }
  }

  // Open timber-framed workshop interior recess (left = potion shelf, center = sword rack & anvil, right = furnace)
  rect(c, '#2d2424', x + 16, wallTop + 14, w - 92, bottom - wallTop - 22);
  rect(c, '#594032', x + 21, wallTop + 19, w - 102, bottom - wallTop - 30);

  // Structural cedar beams
  for (const bx of [x + 8, x + 82, x + w - 82, x + w - 16]) {
    rect(c, '#4f3526', bx, wallTop - 4, 9, bottom - wallTop + 4);
    rect(c, '#b08654', bx + 2, wallTop - 2, 3, bottom - wallTop);
  }

  // Shingled warm terracotta-cedar pitched roof overhanging smoothly
  poly(c, '#2f2222', [
    [x - 20, wallTop + 10],
    [x + 18, roofPeak + 16],
    [x + w - 18, roofPeak + 16],
    [x + w + 20, wallTop + 10],
  ]);
  const rows = Math.max(6, Math.floor((wallTop + 10 - (roofPeak + 18)) / 8));
  for (let row = 0; row < rows; row++) {
    const ry = roofPeak + 19 + row * 8;
    const inset = (rows - 1 - row) * 4;
    for (let sx = x - 14 + inset; sx < x + w + 10 - inset; sx += 14) {
      rect(c, ['#855e49', '#996c52', '#ad7c5b'][(row + Math.floor(sx / 14)) % 3]!, sx, ry, 13, 7);
      rect(c, '#c99870', sx + 1, ry, 11, 1);
      rect(c, '#463229', sx, ry + 7, 13, 1);
    }
  }
  stroke(c, '#dcb98a', x - 18, wallTop + 8, x + w + 18, wallTop + 8, 3);

  // Tall stone masonry chimney on right wing
  const chX = x + w - 58;
  rect(c, '#3e4242', chX, roofPeak - 8, 36, 66);
  for (let sy = roofPeak - 4; sy < roofPeak + 54; sy += 9) {
    for (let sx = chX + 2; sx < chX + 32; sx += 11) {
      rect(c, '#7e847e', sx + (sy % 2) * 3, sy, 9, 7);
      rect(c, '#b3b29d', sx + 1, sy, 8, 1);
    }
  }
  rect(c, '#2b3133', chX - 5, roofPeak - 12, 46, 7);
  rect(c, '#9ba08e', chX - 6, roofPeak - 14, 48, 3);

  // Right Wing: Glowing Brick Forge Furnace
  const fnX = x + w - 68;
  const fnY = bottom - 62;
  rect(c, '#48443f', fnX, fnY, 54, 58);
  oval(c, '#2a262a', fnX + 27, fnY + 26, 22, 24);
  rect(c, '#1c161d', fnX + 6, fnY + 26, 42, 28);
  glow(c, fnX + 27, fnY + 38, '#ff9f43', 66, 0.34);
  oval(c, '#d9480f', fnX + 27, fnY + 46, 19, 8);
  oval(c, '#ffd43b', fnX + 27, fnY + 45, 11, 4);
  for (let gx = fnX + 8; gx < fnX + 46; gx += 7) stroke(c, '#2e2b30', gx, fnY + 50, gx + 3, fnY + 34, 2);

  // Left Wing: Alchemist Potion Counter with glowing crimson Bình Huyết Ngọc flasks!
  rect(c, '#362720', x + 22, bottom - 34, 58, 28);
  rect(c, '#c4965b', x + 20, bottom - 36, 62, 6);
  const potionColors = ['#fb7185', '#ef4444', '#f43f5e', '#38bdf8'];
  for (let i = 0; i < 4; i++) {
    const px = x + 28 + i * 13;
    const py = bottom - 48;
    rect(c, '#1e293b', px, py + 4, 8, 9);
    rect(c, potionColors[i]!, px + 1, py + 6, 6, 6);
    rect(c, '#ffffff', px + 2, py + 7, 2, 2);
    rect(c, '#cbd5e1', px + 2, py + 1, 4, 3); // cork & glass neck
  }

  // The rack in the middle shows the six swords.
  for (let i = 0; i < CAVE_SWORD_LADDER; i++) {
    const sw = CAVE_WEAPONS[i]!;
    const sx = x + 96 + i * 15;
    const sy = bottom - 76;
    stroke(c, hexNumToCss(sw.color), sx, sy, sx, sy + 26, 3);
    rect(c, '#ffffffaa', sx, sy + 2, 1, 18);
    rect(c, '#eab308', sx - 3, sy + 24, 9, 3);
    rect(c, '#5b3729', sx, sy + 27, 3, 6);
  }

  // Main timber workbench & forged iron anvil
  rect(c, '#352822', x + 90, bottom - 32, 116, 28);
  rect(c, '#c4965b', x + 88, bottom - 34, 120, 6);
  poly(c, '#324148', [
    [x + 114, bottom - 36],
    [x + 110, bottom - 46],
    [x + 99, bottom - 50],
    [x + 102, bottom - 54],
    [x + 144, bottom - 54],
    [x + 156, bottom - 50],
    [x + 140, bottom - 46],
    [x + 138, bottom - 36],
  ]);
  rect(c, '#a5bcc0', x + 103, bottom - 55, 42, 3);

  // Friendly Blacksmith NPC behind counter
  const nx = x + 172;
  const ny = bottom - 68;
  rect(c, '#332936', nx, ny + 14, 18, 22);
  rect(c, '#d6ae76', nx - 1, ny + 2, 20, 16);
  rect(c, '#f4d3a4', nx + 1, ny + 4, 15, 11);
  rect(c, '#4d3b2e', nx - 3, ny - 2, 24, 7);
  rect(c, '#7a4638', nx + 1, ny + 18, 17, 18); // leather apron
  rect(c, '#23282c', nx + 9, ny + 8, 2, 2); // eyes
  rect(c, '#23282c', nx + 14, ny + 8, 2, 2);
}

function paintCampfireObstacle(c: Ctx, cx: number, cy: number) {
  // Mossy campfire stone circle
  oval(c, '#1c1816', cx, cy + 4, 29, 17);
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI * 2) / 10;
    const rx = cx + Math.cos(a) * 23;
    const ry = cy + Math.sin(a) * 12;
    oval(c, '#4c5458', rx, ry, 7, 5);
    oval(c, '#8d9699', rx - 1, ry - 2, 4, 2);
  }
  // Glowing charcoal bed & crossed firewood logs
  oval(c, '#591a0d', cx, cy + 1, 16, 9);
  oval(c, '#ea580c', cx, cy, 11, 6);
  oval(c, '#facc15', cx, cy - 1, 6, 3);
  stroke(c, '#4a2c1c', cx - 14, cy + 5, cx + 12, cy - 7, 4);
  stroke(c, '#7c4d32', cx - 13, cy + 4, cx + 11, cy - 7, 2);
  stroke(c, '#4a2c1c', cx - 12, cy - 7, cx + 14, cy + 5, 4);
  stroke(c, '#7c4d32', cx - 11, cy - 7, cx + 13, cy + 4, 2);
}

function paintGateArch(c: Ctx, x: number, y: number, w: number, h: number, vh: number) {
  const bottom = y + h;
  const archTop = y - vh + 12;
  const cx = x + w / 2;

  // Flanking craggy rock monoliths framing the cave portal
  rock(c, x - 24, bottom, 66, vh + h - 8, '#6e7e79', 101);
  rock(c, x + 22, y + 8, 76, vh + 12, '#798984', 202);
  rock(c, x + w - 98, y + 8, 78, vh + 12, '#758580', 303);
  rock(c, x + w - 40, bottom, 66, vh + h - 4, '#6b7b76', 404);

  // Dark carved tunnel archway opening
  poly(c, '#0b141d', [
    [x + 24, bottom],
    [x + 24, y - 16],
    [x + 40, archTop + 28],
    [cx - 20, archTop + 14],
    [cx + 20, archTop + 14],
    [x + w - 40, archTop + 28],
    [x + w - 24, y - 16],
    [x + w - 24, bottom],
  ]);
  poly(c, '#152734', [
    [x + 34, bottom],
    [x + 34, y - 12],
    [cx - 24, archTop + 28],
    [cx + 24, archTop + 28],
    [x + w - 34, y - 12],
    [x + w - 34, bottom],
  ]);

  // Heavy ancient timber portal lintel & carved side pillars
  for (const px of [x + 20, x + w - 30]) {
    rect(c, '#3e2f26', px, y - 24, 10, bottom - (y - 24));
    rect(c, '#a58459', px + 2, y - 22, 3, bottom - (y - 22));
    rect(c, '#47504e', px - 2, y - 6, 14, 6);
  }
  rect(c, '#423428', x + 14, y - 30, w - 28, 13);
  rect(c, '#bd9e69', x + 16, y - 29, w - 32, 3);

  // 6 Glowing Biome Rune Stones inlaid along the ancient arch keystone!
  for (let i = 0; i < CAVE_BIOMES.length; i++) {
    const b = CAVE_BIOMES[i]!;
    const rx = x + 32 + i * Math.floor((w - 68) / 5);
    const ry = y - 26;
    rect(c, '#1e293b', rx - 3, ry - 2, 9, 9);
    rect(c, b.palette.accent, rx - 1, ry, 5, 5);
    rect(c, '#ffffff', rx, ry + 1, 2, 2);
  }

  // Stepped stone threshold descending into the Crystal Cave
  for (let i = 0; i < 4; i++) {
    rect(c, '#7e887d', x + 36 - i * 4, bottom - 18 + i * 5, w - 72 + i * 8, 5);
    rect(c, '#b3b59e', x + 36 - i * 4, bottom - 18 + i * 5, w - 72 + i * 8, 1);
  }
  glow(c, cx, y + 20, '#5eead4', 76, 0.22);
}

function paintTacticalPillar(
  c: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  vh: number,
  biome: CaveBiomeConfig,
  _isCamp: boolean,
) {
  const pal = biome.palette;
  const top = y - vh + 14;
  const bottom = y + h;

  // Stepped base plinth aligned 1:1 with collision footprint
  rect(c, shade(pal.rockShadow, -0.35), x, y + 6, w, h - 6);
  rect(c, shade(pal.rock, -0.18), x + 2, y + 8, w - 4, h - 10);
  rect(c, shade(pal.rock, 0.2), x + 2, y + 8, w - 4, 3);

  // Vertical chiseled stone shaft rising vh pixels
  const shaftX = x + 6;
  const shaftW = w - 12;
  rect(c, shade(pal.rockShadow, -0.35), shaftX, top + 12, shaftW, bottom - top - 24);
  rect(c, pal.rock, shaftX + 2, top + 14, shaftW - 4, bottom - top - 28);
  // Left sunlit bevel & right shaded face
  rect(
    c,
    shade(pal.rock, 0.22),
    shaftX + 3,
    top + 14,
    Math.max(4, Math.floor(shaftW * 0.25)),
    bottom - top - 28,
  );
  rect(
    c,
    shade(pal.rock, -0.24),
    shaftX + shaftW - Math.max(6, Math.floor(shaftW * 0.28)),
    top + 14,
    Math.max(4, Math.floor(shaftW * 0.25)),
    bottom - top - 28,
  );
  // Horizontal masonry bands
  for (let sy = top + 28; sy < bottom - 16; sy += 16) {
    rect(c, shade(pal.rockShadow, -0.1), shaftX + 2, sy, shaftW - 4, 2);
    rect(c, shade(pal.rock, 0.16), shaftX + 3, sy + 2, shaftW - 6, 1);
  }

  // Carved glowing biome rune emblem inset in shaft center
  const midY = Math.round((top + bottom) / 2) - 4;
  rect(c, pal.rockShadow, x + w / 2 - 6, midY - 8, 12, 16);
  rect(c, pal.accent, x + w / 2 - 3, midY - 6, 6, 12);
  rect(c, '#ffffffcc', x + w / 2 - 1, midY - 4, 2, 8);
  glow(c, x + w / 2, midY, pal.accent, 28, 0.22);

  // Broad beveled pillar capital at top
  rect(c, shade(pal.rockShadow, -0.35), x - 2, top, w + 4, 18);
  rect(c, shade(pal.rock, 0.16), x, top + 2, w, 12);
  rect(c, shade(pal.rock, 0.36), x + 2, top + 2, w - 4, 4);

  // Biome weathering on cap (moss, frost rime, amber crust, or forge embers)
  if (biome.id === 'moss_sapphire' || biome.id === 'glowing_fungus') {
    oval(c, '#2d7a5e', x + w * 0.36, top + 5, w * 0.3, 5);
    oval(c, pal.accent, x + w * 0.3, top + 4, w * 0.14, 3);
  } else if (biome.id === 'ancient_forge') {
    rect(c, '#f97316', x + 4, top + 14, w - 8, 2);
  } else if (biome.id === 'amber_mine') {
    rect(c, '#f59e0b', x + 6, top + 14, w - 12, 2);
  }
}

/** What is left of a wall: courses of stone, broken off unevenly at the top. */
function paintRuinWall(
  c: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  vh: number,
  biome: CaveBiomeConfig,
  seed: number,
) {
  const pal = biome.palette;
  const bottom = y + h;
  const r = mulberry(seed);
  const cols = Math.round(w / 20);
  const tall = Array.from(
    { length: cols },
    (_, i) => vh * (0.5 + r() * 0.5) * (i === 0 || i === cols - 1 ? 0.6 : 1),
  );
  for (let i = 0; i < cols; i++) {
    const [cx, cw] = [x + (i * w) / cols, w / cols];
    const top = bottom - h * 0.5 - tall[i]!;
    rect(c, shade(pal.rockShadow, -0.4), cx - 1, top - 2, cw + 2, bottom - top + 2);
    for (let row = 0, sy = bottom - 14; sy > top - 4; row++, sy -= 13) {
      const off = row % 2 ? cw / 2 : 0;
      const [bh, by] = [Math.min(12, sy + 12 - top), Math.max(sy, top)];
      rect(c, shade(pal.rock, -0.2 + ((i * 3 + row * 5) % 4) * 0.05), cx, by, cw, bh);
      rect(c, shade(pal.rock, 0.2), cx, by, cw, 2);
      rect(c, shade(pal.rockShadow, -0.3), cx + off, by, 2, bh);
    }
    rect(c, shade(pal.rock, 0.36), cx, top, cw, 3);
    if (r() < 0.4) oval(c, shade(pal.accent, -0.3), cx + cw / 2, top + 1, cw * 0.42, 4);
  }
  // Stones that fell off it.
  for (let i = 0; i < 4; i++)
    rock(c, x + 6 + r() * (w - 24), bottom + 2, 13, 10, shade(pal.rock, -0.1), i + 3);
}

/** A guard of stone, leaning on its sword; its eyes still have some light in them. */
function paintStatue(c: Ctx, x: number, y: number, w: number, h: number, vh: number, biome: CaveBiomeConfig) {
  const pal = biome.palette;
  const [cx, bottom] = [x + w / 2, y + h];
  const top = y - vh + 20;
  const [dark, mid, light] = [shade(pal.rockShadow, -0.35), shade(pal.rock, -0.06), shade(pal.rock, 0.26)];
  rect(c, dark, x, bottom - 24, w, 24);
  rect(c, mid, x + 2, bottom - 22, w - 4, 18);
  rect(c, light, x + 2, bottom - 22, w - 4, 3);
  rect(c, shade(pal.accent, -0.2), cx - 9, bottom - 14, 18, 3);
  const foot = bottom - 24;
  // Cloak and body.
  poly(c, dark, [
    [cx - 23, foot],
    [cx - 17, top + 30],
    [cx + 17, top + 30],
    [cx + 23, foot],
  ]);
  poly(c, mid, [
    [cx - 19, foot - 1],
    [cx - 14, top + 32],
    [cx + 14, top + 32],
    [cx + 19, foot - 1],
  ]);
  poly(c, light, [
    [cx - 18, foot - 1],
    [cx - 13, top + 33],
    [cx - 7, top + 33],
    [cx - 10, foot - 1],
  ]);
  for (const dx of [-3, 5, 11])
    stroke(c, shade(pal.rock, -0.24), cx + dx, top + 46, cx + dx * 1.3, foot - 3, 2);
  // Shoulders, helmet, crest.
  for (const side of [-1, 1]) {
    oval(c, dark, cx + side * 15, top + 32, 9, 7);
    oval(c, light, cx + side * 15, top + 30, 7, 5);
  }
  rect(c, dark, cx - 11, top + 6, 22, 24);
  rect(c, mid, cx - 9, top + 8, 18, 20);
  rect(c, light, cx - 9, top + 8, 5, 18);
  rect(c, dark, cx - 7, top + 15, 14, 5);
  for (const dx of [-5, 2]) rect(c, pal.accent, cx + dx, top + 16, 3, 3);
  poly(c, light, [
    [cx - 3, top + 7],
    [cx, top - 6],
    [cx + 4, top + 7],
  ]);
  // Hands on the hilt, the blade down to the plinth.
  rect(c, dark, cx - 4, top + 42, 8, foot - top - 42);
  rect(c, shade(pal.rock, 0.42), cx - 2, top + 44, 4, foot - top - 46);
  rect(c, dark, cx - 12, top + 42, 24, 6);
  rect(c, light, cx - 11, top + 43, 22, 2);
  glow(c, cx, top + 17, pal.accent, 24, 0.2);
}

/** Drops of a thousand years, grown up from the floor. */
function paintStalagmite(
  c: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  vh: number,
  biome: CaveBiomeConfig,
) {
  const pal = biome.palette;
  const bottom = y + h;
  for (const [at, share, wide] of [
    [0.2, 0.55, 0.34],
    [0.82, 0.45, 0.32],
    [0.5, 1, 0.56],
  ] as const) {
    const cx = x + w * at;
    const [top, half] = [bottom - (h * 0.6 + vh * share), (w * wide) / 2 + 3];
    poly(c, shade(pal.rockShadow, -0.35), [
      [cx - half - 2, bottom],
      [cx - 3, top - 3],
      [cx + 3, top - 3],
      [cx + half + 2, bottom],
    ]);
    poly(c, pal.rock, [
      [cx - half, bottom - 2],
      [cx - 2, top],
      [cx + 2, top],
      [cx + half, bottom - 2],
    ]);
    poly(c, shade(pal.rock, 0.26), [
      [cx - half + 2, bottom - 2],
      [cx - 2, top + 2],
      [cx, top + 2],
      [cx - half * 0.3, bottom - 2],
    ]);
    for (let sy = top + 16; sy < bottom - 8; sy += 12) {
      const reach = ((sy - top) / (bottom - top)) * half;
      stroke(c, shade(pal.rock, -0.24), cx - reach * 0.6, sy, cx + reach * 0.8, sy + 3, 2);
    }
    oval(c, shade(pal.accent, 0.2), cx, top + 3, 3, 4);
  }
}

function paintCrystalSpire(
  c: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  vh: number,
  biome: CaveBiomeConfig,
) {
  const pal = biome.palette;
  const cx = x + w / 2;
  const bottom = y + h;

  // Craggy stone base covering exact footprint width (even wide T11 crystal walls!)
  const clusters = Math.max(1, Math.round(w / 62));
  const stepW = w / clusters;
  for (let i = 0; i < clusters; i++) {
    const bx = x + i * stepW;
    rock(c, bx + 2, bottom, stepW - 4, Math.min(44, h + 12), pal.rock, 500 + i * 37);
    const sx = bx + stepW / 2;
    const spireH = vh + (i % 2 === 0 ? 6 : -6);
    crystal(c, sx, bottom - 10, spireH, pal.accent);
  }
  glow(c, cx, bottom - vh * 0.5, pal.accent, Math.max(w, vh) * 0.9, 0.24);
}

function paintGiantMushroom(
  c: Ctx,
  cx: number,
  baseY: number,
  w: number,
  h: number,
  vh: number,
  biome: CaveBiomeConfig,
) {
  const capColor = biome.palette.accent;
  const stalkW = Math.max(24, Math.round(w * 0.56));
  const stalkTop = baseY - h - vh * 0.45;
  const capY = stalkTop - 8;
  const capRx = Math.round(w * 0.88);
  const capRy = Math.round(vh * 0.34);

  // Thick fibrous glowing mushroom stalk rooted at rect
  oval(c, '#0c1f21', cx, baseY - 4, stalkW * 0.65, 10);
  rect(c, '#474f48', cx - stalkW / 2, stalkTop, stalkW, baseY - stalkTop - 4);
  rect(c, '#b7c7b5', cx - stalkW / 2 + 3, stalkTop + 2, stalkW - 6, baseY - stalkTop - 8);
  rect(
    c,
    '#e4f2e1',
    cx - stalkW / 2 + 5,
    stalkTop + 2,
    Math.max(4, Math.floor(stalkW * 0.3)),
    baseY - stalkTop - 10,
  );

  // Wide overhanging bioluminescent mushroom umbrella canopy (avatars walk cleanly underneath!)
  glow(c, cx, capY, capColor, capRx * 1.4, 0.25);
  // Underside gills
  oval(c, shade(capColor, -0.58), cx, capY + capRy * 0.32, capRx, capRy * 0.52);
  oval(c, shade(capColor, -0.35), cx, capY + capRy * 0.28, capRx - 5, capRy * 0.4);
  // Main domed luminous cap
  oval(c, shade(capColor, -0.42), cx, capY, capRx + 2, capRy + 2);
  oval(c, capColor, cx, capY - 2, capRx - 1, capRy - 1);
  oval(c, shade(capColor, 0.35), cx - 6, capY - capRy * 0.28, capRx * 0.66, capRy * 0.56);
  // Glowing pale-mint spots on cap
  const spots: [number, number, number][] = [
    [-capRx * 0.45, -capRy * 0.12, 7],
    [capRx * 0.38, -capRy * 0.22, 6],
    [-capRx * 0.06, -capRy * 0.52, 8],
    [capRx * 0.14, capRy * 0.04, 5],
    [-capRx * 0.26, capRy * 0.12, 4],
  ];
  for (const [dx, dy, sr] of spots) {
    oval(c, '#ecfdf5', cx + dx, capY + dy, sr, sr * 0.65);
  }
}

function paintVoidObelisk(c: Ctx, x: number, y: number, w: number, h: number, vh: number) {
  const cx = x + w / 2;
  const bottom = y + h;
  const top = y - vh + 10;

  // Hexagonal obsidian altar base
  poly(c, '#0b0618', [
    [x, bottom - 6],
    [x + 8, y],
    [x + w - 8, y],
    [x + w, bottom - 6],
    [x + w - 10, bottom],
    [x + 10, bottom],
  ]);
  poly(c, '#2e2252', [
    [x + 4, bottom - 7],
    [x + 10, y + 3],
    [x + w - 10, y + 3],
    [x + w - 4, bottom - 7],
    [x + w - 12, bottom - 2],
    [x + 12, bottom - 2],
  ]);

  // Tapered obsidian monolith pillar
  poly(c, '#070412', [
    [cx - 18, bottom - 12],
    [cx - 13, top + 24],
    [cx, top + 8],
    [cx + 13, top + 24],
    [cx + 18, bottom - 12],
  ]);
  poly(c, '#1e1b4b', [
    [cx - 15, bottom - 14],
    [cx - 10, top + 26],
    [cx, top + 12],
    [cx + 10, top + 26],
    [cx + 15, bottom - 14],
  ]);
  // Faceted left highlight
  poly(c, '#3730a3', [
    [cx - 14, bottom - 15],
    [cx - 9, top + 26],
    [cx, top + 12],
    [cx, bottom - 15],
  ]);

  // Vertical glowing magenta & cyan void rune channel
  rect(c, '#090514', cx - 3, top + 26, 6, bottom - top - 44);
  for (let ry = top + 30; ry < bottom - 24; ry += 12) {
    rect(c, ry % 24 === 0 ? '#38bdf8' : '#e879f9', cx - 2, ry, 4, 7);
    rect(c, '#ffffff', cx - 1, ry + 1, 2, 3);
  }

  // Hovering crystal capstone diamond above obelisk
  poly(c, '#c084fc', [
    [cx, top - 12],
    [cx + 8, top - 2],
    [cx, top + 6],
    [cx - 8, top - 2],
  ]);
  poly(c, '#f5d0fe', [
    [cx, top - 11],
    [cx - 5, top - 2],
    [cx, top + 3],
  ]);
  glow(c, cx, top + 10, '#c084fc', 56, 0.3);
}

/** Paints upright Y-sorted 2.5D camp/mine props (`crate`, `barrel`, `bench`, `minecart`). */
export function paintCaveDecorSprite(
  prop: CaveDecorProp,
): { canvas: HTMLCanvasElement; originY: number } | null {
  if (prop.kind === 'crate' || prop.kind === 'bench') {
    return { canvas: paintProp(prop.kind), originY: 0.92 };
  }
  if (prop.kind === 'barrel') {
    const canvas = document.createElement('canvas');
    canvas.width = 36;
    canvas.height = 40;
    const c = canvas.getContext('2d')!;
    c.imageSmoothingEnabled = false;
    barrel(c, 18, 34);
    return { canvas, originY: 0.88 };
  }
  if (prop.kind === 'minecart') {
    const canvas = document.createElement('canvas');
    canvas.width = 76;
    canvas.height = 58;
    const c = canvas.getContext('2d')!;
    c.imageSmoothingEnabled = false;
    oval(c, '#0c141c55', 38, 49, 30, 8);
    // Ore heaped inside minecart
    rock(c, 18, 28, 22, 16, '#6d7f88', 6);
    rock(c, 36, 29, 20, 15, '#7e938a', 7);
    crystal(c, 36, 24, 15, '#5eead4');
    // Iron minecart hull
    rect(c, '#32383e', 12, 22, 52, 24);
    poly(c, '#7a878c', [
      [8, 22],
      [68, 22],
      [62, 43],
      [14, 43],
    ]);
    rect(c, '#b7bcc2', 9, 20, 58, 3);
    rect(c, '#49525a', 24, 24, 3, 18);
    rect(c, '#49525a', 49, 24, 3, 18);
    // Steel wheels
    for (const wx of [22, 54]) {
      oval(c, '#1d242b', wx, 46, 7, 7);
      oval(c, '#8c969c', wx, 46, 3, 3);
    }
    return { canvas, originY: 0.88 };
  }
  return null;
}

/**
 * Paints all 5 tiers of Crystal Cave Ore Nodes (`stone`, `iron`, `crystal`, `obsidian`, `void_shard`)
 * with progressive fracture cracks as HP drops (`3 -> 2 -> 1`).
 */
export function paintCaveOre(resource: string, hp: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 72;
  canvas.height = 72;
  const c = canvas.getContext('2d')!;
  c.imageSmoothingEnabled = false;

  const rockBase =
    resource === 'void_shard'
      ? '#312352'
      : resource === 'obsidian'
        ? '#261a1c'
        : resource === 'crystal'
          ? '#4a6672'
          : resource === 'iron'
            ? '#5c6066'
            : '#687782';

  rock(c, 14, 58, 44, 32, rockBase, hp * 37 + resource.length * 11);

  if (resource === 'void_shard') {
    crystal(c, 36, 50, 36, '#c084fc');
    crystal(c, 24, 54, 20, '#38bdf8');
    rect(c, '#ffffff', 35, 19, 2, 10);
  } else if (resource === 'obsidian') {
    // Sharp glossy volcanic black glass blades veined with glowing molten magma!
    glow(c, 36, 40, '#f97316', 32, 0.25);
    for (const [ox, oy, oh] of [
      [25, 52, 24],
      [46, 53, 26],
      [36, 50, 34],
    ]) {
      poly(c, '#09070b', [
        [ox! - 7, oy!],
        [ox! - 9, oy! - oh! * 0.62],
        [ox!, oy! - oh!],
        [ox! + 7, oy! - oh! * 0.6],
        [ox! + 6, oy!],
      ]);
      poly(c, '#29222c', [
        [ox!, oy! - oh!],
        [ox! - 6, oy! - oh! * 0.6],
        [ox! - 3, oy! - 2],
        [ox!, oy! - 4],
      ]);
      stroke(c, '#f97316', ox! - 1, oy! - oh! * 0.2, ox! + 2, oy! - oh! * 0.72, 2);
      stroke(c, '#fef08a', ox!, oy! - oh! * 0.3, ox! + 1, oy! - oh! * 0.65, 1);
    }
  } else if (resource === 'crystal') {
    crystal(c, 36, 51, 34, '#5eead4');
    crystal(c, 48, 55, 18, '#38bdf8');
  } else if (resource === 'iron') {
    for (let i = 0; i < 7; i++) {
      const x = 19 + (i % 3) * 11 + (i >= 6 ? 6 : 0);
      const y = 34 + Math.floor(i / 3) * 8;
      poly(c, '#b47448', [
        [x, y],
        [x + 8, y - 3],
        [x + 10, y + 3],
        [x + 3, y + 7],
      ]);
      poly(c, '#e6b181', [
        [x + 1, y],
        [x + 7, y - 2],
        [x + 8, y + 2],
        [x + 2, y + 4],
      ]);
      rect(c, '#fff0d6', x + 2, y - 1, 4, 1);
    }
  } else {
    // Stone mineral facets
    for (let i = 0; i < 6; i++) {
      const x = 20 + (i % 3) * 10;
      const y = 35 + Math.floor(i / 3) * 8;
      poly(c, '#a5b5bf', [
        [x, y],
        [x + 8, y - 3],
        [x + 9, y + 3],
        [x + 2, y + 6],
      ]);
      rect(c, '#e2ece9', x + 2, y - 1, 5, 1);
    }
  }

  // Progressive fracture cracks as ore is mined
  if (hp <= 2) {
    stroke(c, '#0e161f', 36, 28, 31, 44, 2);
    stroke(c, '#0e161f', 31, 44, 42, 54, 2);
  }
  if (hp <= 1) {
    stroke(c, '#0e161f', 24, 34, 36, 46, 2);
    stroke(c, '#0e161f', 48, 33, 38, 49, 2);
  }
  return canvas;
}

/** Paints the 4-tier Floor Treasure Chest (`wooden`, `silver`, `gold`, `void`) in locked, unlocked, or opened state. */
export function paintCaveChest(
  tier: CaveChest['tier'],
  unlocked: boolean,
  opened: boolean,
  wrapped = false,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 76;
  canvas.height = 68;
  const c = canvas.getContext('2d')!;
  c.imageSmoothingEnabled = false;

  const palettes: Record<
    CaveChest['tier'],
    { body: string; bodyHi: string; trim: string; trimHi: string; gem: string }
  > = {
    wooden: { body: '#7c4322', bodyHi: '#b06738', trim: '#a16207', trimHi: '#facc15', gem: '#5eead4' },
    silver: { body: '#3b4a5e', bodyHi: '#64748b', trim: '#94a3b8', trimHi: '#f1f5f9', gem: '#38bdf8' },
    gold: { body: '#9a3412', bodyHi: '#d97706', trim: '#f59e0b', trimHi: '#fef08a', gem: '#f97316' },
    void: { body: '#2e1065', bodyHi: '#581c87', trim: '#a855f7', trimHi: '#f0abfc', gem: '#38bdf8' },
  };
  const p = palettes[tier];

  oval(c, '#070b1466', 38, 58, 28, 9);
  if (unlocked && !opened) {
    glow(c, 38, 42, p.trimHi, 36, 0.32);
  }

  // Lower chest box
  rect(c, '#120c14', 14, 32, 48, 26);
  rect(c, p.body, 16, 34, 44, 22);
  rect(c, p.bodyHi, 18, 35, 40, 6);
  rect(c, p.trim, 16, 34, 6, 22);
  rect(c, p.trimHi, 17, 35, 2, 20);
  rect(c, p.trim, 54, 34, 6, 22);
  rect(c, p.trimHi, 55, 35, 2, 20);
  rect(c, p.trim, 16, 52, 44, 4);

  if (opened) {
    // Open tilted back lid + spilling sparkling treasure inside!
    rect(c, '#120c14', 13, 12, 50, 20);
    rect(c, shade(p.body, -0.35), 15, 14, 46, 16);
    rect(c, p.trim, 15, 14, 46, 3);
    rect(c, '#1a1026', 18, 29, 40, 9);
    // Gleaming pile of coins & biome crystals
    for (let i = 0; i < 6; i++) {
      oval(c, i % 2 === 0 ? '#facc15' : p.gem, 24 + i * 6, 32 - (i % 2) * 2, 5, 4);
      rect(c, '#ffffff', 23 + i * 6, 30 - (i % 2) * 2, 2, 2);
    }
  } else {
    // Closed domed chest lid
    rect(c, '#120c14', 12, 18, 52, 17);
    rect(c, p.body, 14, 20, 48, 13);
    rect(c, p.bodyHi, 16, 20, 44, 6);
    rect(c, p.trim, 14, 20, 6, 13);
    rect(c, p.trimHi, 15, 20, 2, 12);
    rect(c, p.trim, 56, 20, 6, 13);
    rect(c, p.trimHi, 57, 20, 2, 12);
    rect(c, p.trim, 35, 20, 6, 13);
    rect(c, p.trimHi, 36, 20, 2, 12);
    // Center clasp & jewel lock
    rect(c, '#120c14', 32, 29, 12, 12);
    rect(c, p.trim, 33, 30, 10, 10);
    rect(c, unlocked ? p.gem : '#475569', 35, 32, 6, 6);
    if (unlocked) rect(c, '#ffffff', 36, 33, 2, 2);
    // Dim iron chain across chest when still locked
    if (!unlocked) {
      stroke(c, '#64748b', 15, 26, 61, 46, 3);
      stroke(c, '#cbd5e1', 15, 26, 61, 46, 1);
    }
    if (wrapped) {
      // A present in the days around Christmas: ribbon down both sides of the lock, and a bow on the lid.
      for (const x of [23, 47]) {
        rect(c, '#8f1420', x, 20, 6, 36);
        rect(c, '#d92b3a', x + 1, 20, 4, 36);
      }
      oval(c, '#8f1420', 29, 15, 10, 6);
      oval(c, '#8f1420', 47, 15, 10, 6);
      oval(c, '#e5404e', 29, 15, 8, 4);
      oval(c, '#e5404e', 47, 15, 8, 4);
      rect(c, '#8f1420', 34, 11, 8, 9);
      rect(c, '#ff7a85', 35, 12, 6, 7);
    }
  }

  return canvas;
}

/** Paints the ancient carved Blessing Rune Shrine pedestal (`layout.shrinePos`). */
export function paintCaveShrine(accentHex: string, active: boolean): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 84;
  canvas.height = 96;
  const c = canvas.getContext('2d')!;
  c.imageSmoothingEnabled = false;

  const cx = 42;
  oval(c, '#070b1466', cx, 84, 30, 10);
  if (active) {
    glow(c, cx, 46, accentHex, 42, 0.34);
  }

  // Stepped circular runic dais
  oval(c, '#1a2232', cx, 80, 26, 10);
  oval(c, '#475569', cx, 78, 24, 9);
  oval(c, '#64748b', cx, 76, 19, 7);

  // Carved stone altar pillar
  rect(c, '#141b29', cx - 12, 48, 24, 30);
  rect(c, '#475569', cx - 10, 50, 20, 26);
  rect(c, '#64748b', cx - 9, 50, 6, 24);
  rect(c, '#1e293b', cx - 15, 44, 30, 7);
  rect(c, '#94a3b8', cx - 13, 45, 26, 3);

  // Engraved glowing front rune on pedestal
  const runeCol = active ? accentHex : '#64748b';
  rect(c, runeCol, cx - 2, 54, 4, 14);
  rect(c, runeCol, cx - 6, 58, 12, 3);
  if (active) rect(c, '#ffffff', cx - 1, 56, 2, 6);

  // Floating carved arcane crystal tablet hovering above altar!
  const cy = active ? 24 : 30;
  poly(c, '#0f172a', [
    [cx, cy - 14],
    [cx + 12, cy],
    [cx, cy + 14],
    [cx - 12, cy],
  ]);
  poly(c, active ? accentHex : '#475569', [
    [cx, cy - 11],
    [cx + 9, cy],
    [cx, cy + 11],
    [cx - 9, cy],
  ]);
  poly(c, active ? '#ffffffcc' : '#94a3b8', [
    [cx, cy - 10],
    [cx - 6, cy],
    [cx, cy + 5],
  ]);

  return canvas;
}

/** What is carved over a door, on a field of nine by nine. */
const DOOR_SIGNS: Record<CaveRoomKind, readonly string[]> = {
  // A wheel of the old machines.
  puzzle: [
    '...xxx...',
    '.x.xxx.x.',
    '.xxxxxxx.',
    'xxx...xxx',
    'xxx...xxx',
    'xxx...xxx',
    '.xxxxxxx.',
    '.x.xxx.x.',
    '...xxx...',
  ],
  hunt: [
    'x.......x',
    '.x.....x.',
    '..x...x..',
    '...x.x...',
    '....x....',
    '...x.x...',
    'xxx...xxx',
    '.x.....x.',
    'x.......x',
  ],
  elite: [
    '....x....',
    '...xxx...',
    '...xxx...',
    'xxxxxxxxx',
    '.xxxxxxx.',
    '..xxxxx..',
    '..xxxxx..',
    '.xxx.xxx.',
    '.x.....x.',
  ],
  mine: [
    '..xxxxx..',
    '.x..x..x.',
    'x...x...x',
    '....x....',
    '....x....',
    '....x....',
    '....x....',
    '....x....',
    '....x....',
  ],
  rest: [
    '....x....',
    '....x....',
    '...xxx...',
    '...xxx...',
    '..xxxxx..',
    '.xxxxxxx.',
    '.xxxxxxx.',
    '..xxxxx..',
    '...xxx...',
  ],
  trader: [
    '..xxxxx..',
    '.xxxxxxx.',
    '.xx...xx.',
    '.xx.x.xx.',
    '.xx.x.xx.',
    '.xx.x.xx.',
    '.xx...xx.',
    '.xxxxxxx.',
    '..xxxxx..',
  ],
  mystery: [
    '..xxxxx..',
    '.xx...xx.',
    '......xx.',
    '.....xx..',
    '....xx...',
    '....xx...',
    '.........',
    '....xx...',
    '....xx...',
  ],
  boss: [
    'x...x...x',
    'xx.xxx.xx',
    'xxxxxxxxx',
    'xxxxxxxxx',
    '.xxxxxxx.',
    '.........',
    '.xxxxxxx.',
    '.xxxxxxx.',
    '.........',
  ],
};

/** A door out of a finished room: a stone arch, the way behind it lit in the colour of what waits there. */
export function paintCaveDoor(kind: CaveRoomKind, color: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 92;
  canvas.height = 112;
  const c = canvas.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  const light = hexNumToCss(color);
  oval(c, '#070b1466', 46, 103, 40, 8);
  // The way in.
  rect(c, '#05070d', 20, 42, 52, 60);
  oval(c, '#05070d', 46, 42, 26, 22);
  for (const [inset, alpha] of [
    [0, '33'],
    [6, '44'],
    [12, '66'],
  ] as const) {
    rect(c, `${light}${alpha}`, 22 + inset, 46 + inset, 48 - inset * 2, 56 - inset);
    oval(c, `${light}${alpha}`, 46, 46 + inset, 24 - inset, 18 - inset);
  }
  // Steps down.
  rect(c, '#1a2232', 26, 96, 40, 6);
  rect(c, '#334155', 26, 96, 40, 2);
  // Two pillars and the stones over them.
  for (const x of [8, 68]) {
    rect(c, '#111827', x, 38, 16, 66);
    rect(c, '#475569', x + 2, 40, 12, 62);
    rect(c, '#64748b', x + 2, 40, 4, 62);
    for (let y = 52; y < 100; y += 14) rect(c, '#1f2937', x + 2, y, 12, 2);
    rect(c, '#111827', x - 2, 98, 20, 8);
    rect(c, '#64748b', x, 99, 16, 3);
  }
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * (1 - i / 8);
    const [x, y] = [46 + Math.cos(a) * 31, 42 - Math.sin(a) * 26];
    rect(c, '#111827', x - 8, y - 8, 16, 16);
    rect(c, i % 2 ? '#556277' : '#64748b', x - 6, y - 6, 12, 12);
    rect(c, '#8593a8', x - 6, y - 6, 12, 2);
  }
  // The sign, on a stone of its own.
  rect(c, '#0b1120', 31, 2, 30, 28);
  rect(c, '#1e293b', 33, 4, 26, 24);
  for (const [y, row] of DOOR_SIGNS[kind].entries())
    for (const [x, dot] of [...row].entries()) if (dot === 'x') rect(c, light, 37 + x * 2, 7 + y * 2, 2, 2);
  return canvas;
}

/** The great gem that is guarded, on a ring of stones. `share` is what is left of it. */
export function paintCaveCore(color: string, share: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 116;
  const c = canvas.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  glow(c, 48, 58, color, 46, 0.32);
  oval(c, '#070b1477', 48, 104, 38, 9);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    rock(c, 48 + Math.cos(a) * 28 - 7, 98 + Math.sin(a) * 7 - 6, 14, 11, '#475569', i + 3);
  }
  crystal(c, 32, 98, 15, color);
  crystal(c, 64, 98, 17, color);
  crystal(c, 48, 100, 34, color);
  // It cracks as it is struck.
  for (let i = 0; i < Math.round((1 - share) * 6); i++)
    stroke(c, '#0b1120', 40 + ((i * 7) % 16), 34 + i * 9, 48 + ((i * 11) % 14), 46 + i * 9, 2);
  return canvas;
}
