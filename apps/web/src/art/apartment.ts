import { APARTMENT_COLS, APARTMENT_ROWS, APARTMENT_THEMES, TILE } from '@cozy/game-data';
import { hex, mulberry, PixelGrid, shade } from './pixel';

export const APT_TILE = TILE;
export const APT_ART_TOP = 48;
export const APT_ART_SIDE = 12;

function blendFloorPixel(g: PixelGrid, x: number, y: number, fallback: string, amount: number) {
  const cur = g.get(x, y) ?? fallback;
  g.set(x, y, shade(cur, amount));
}

function paintFloorPattern(
  g: PixelGrid,
  themeId: string,
  x0: number,
  floorY: number,
  w: number,
  floorH: number,
  floor: string,
  floorAlt: string,
) {
  const floorEnd = floorY + floorH;
  g.rect(x0, floorY, w, floorH, shade(floor, -0.14));

  if (themeId === 'matcha') {
    // Matcha tatami-wood weave: rectangular rush mats with sage-olive cloth borders
    const matW = 32;
    const matH = 16;
    const borderCol = '#687f64';
    const borderHi = '#849b7e';
    for (let my = floorY; my < floorEnd; my += matH) {
      const row = Math.floor((my - floorY) / matH);
      const stagger = row % 2 === 1 ? 16 : 0;
      for (let mx = x0 - stagger; mx < x0 + w; mx += matW) {
        const sx = Math.max(x0, mx);
        const ex = Math.min(x0 + w, mx + matW);
        const bw = ex - sx;
        const bh = Math.min(matH, floorEnd - my);
        if (bw <= 0 || bh <= 0) continue;
        const isAlt = (Math.floor((mx - x0) / matW) + row) % 2 === 0;
        const base = isAlt ? floor : floorAlt;
        g.rect(sx, my, bw, bh, base);
        // Subtle woven rush grain lines
        for (let dy = 2; dy < bh - 1; dy += 2) {
          g.rect(sx + 1, my + dy, Math.max(0, bw - 2), 1, shade(base, dy % 4 === 0 ? 0.05 : -0.04));
        }
        // Tatami woven cloth edging along top/bottom of each mat
        g.rect(sx, my, bw, 1, borderCol);
        if (bh > 2) g.rect(sx, my + 1, bw, 1, borderHi);
        if (mx >= x0) g.rect(mx, my, 1, bh, borderCol);
      }
    }
    return;
  }

  if (themeId === 'lilac') {
    // Pastel terrazzo tiles: 16x16 logical stone tiles with organic PRNG-scattered mineral flecks
    const tileS = 16;
    const chips = [shade(floor, 0.14), '#d8c9df', shade(floorAlt, -0.09), '#e4d5c4'];
    for (let ty = floorY; ty < floorEnd; ty += tileS) {
      const row = Math.floor((ty - floorY) / tileS);
      for (let tx = x0; tx < x0 + w; tx += tileS) {
        const col = Math.floor((tx - x0) / tileS);
        const bw = Math.min(tileS, x0 + w - tx);
        const bh = Math.min(tileS, floorEnd - ty);
        const base = (row + col) % 2 === 0 ? floor : floorAlt;
        g.rect(tx, ty, bw - 1, bh - 1, base);
        g.rect(tx + 1, ty, Math.max(0, bw - 2), 1, shade(base, 0.07));
        // Organic seeded terrazzo micro-flecks (never diagonal stripes!)
        const rng = mulberry(row * 197 + col * 53 + 17);
        for (let k = 0; k < 5; k++) {
          const cx = tx + 2 + Math.floor(rng() * Math.max(1, bw - 4));
          const cy = ty + 2 + Math.floor(rng() * Math.max(1, bh - 4));
          g.set(cx, cy, chips[Math.floor(rng() * chips.length)]!);
        }
      }
    }
    return;
  }

  if (themeId === 'night') {
    // Midnight slate herringbone parquet with cool silver-slate bevel highlights
    const cell = 8;
    for (let py = floorY; py < floorEnd; py += cell) {
      const row = Math.floor((py - floorY) / cell);
      for (let px = x0; px < x0 + w; px += cell) {
        const col = Math.floor((px - x0) / cell);
        const horiz = (row + col) % 2 === 0;
        const bw = Math.min(cell, x0 + w - px);
        const bh = Math.min(cell, floorEnd - py);
        if (horiz) {
          g.rect(px, py, bw - 1, 3, floor);
          g.rect(px, py, bw - 1, 1, shade(floor, 0.12));
          if (bh > 4) {
            g.rect(px, py + 4, bw - 1, Math.min(3, bh - 4), floorAlt);
            g.rect(px, py + 4, bw - 1, 1, shade(floorAlt, 0.1));
          }
        } else {
          g.rect(px, py, 3, bh - 1, floorAlt);
          g.rect(px, py, 1, bh - 1, shade(floorAlt, 0.12));
          if (bw > 4) {
            g.rect(px + 4, py, Math.min(3, bw - 4), bh - 1, floor);
            g.rect(px + 4, py, 1, bh - 1, shade(floor, 0.1));
          }
        }
      }
    }
    return;
  }

  if (themeId === 'peach') {
    // Warm rosy-peach basketweave parquet blocks
    const block = 16;
    for (let py = floorY; py < floorEnd; py += block) {
      const row = Math.floor((py - floorY) / block);
      for (let px = x0; px < x0 + w; px += block) {
        const col = Math.floor((px - x0) / block);
        const bw = Math.min(block, x0 + w - px);
        const bh = Math.min(block, floorEnd - py);
        const vert = (row + col) % 2 === 0;
        const base = vert ? floor : floorAlt;
        g.rect(px, py, bw, bh, shade(base, -0.11));
        if (vert) {
          for (let dx = 0; dx < bw - 1; dx += 4) {
            const c = dx % 8 === 0 ? base : shade(base, 0.04);
            g.rect(px + dx, py, Math.min(3, bw - dx - 1), bh - 1, c);
            g.rect(px + dx, py + 1, 1, Math.max(0, bh - 3), shade(c, 0.08));
          }
        } else {
          for (let dy = 0; dy < bh - 1; dy += 4) {
            const c = dy % 8 === 0 ? base : shade(base, 0.04);
            g.rect(px, py + dy, bw - 1, Math.min(3, bh - dy - 1), c);
            g.rect(px + 1, py + dy, Math.max(0, bw - 3), 1, shade(c, 0.08));
          }
        }
      }
    }
    return;
  }

  if (themeId === 'mint') {
    // Mint-sage airy chevron planks
    for (let y = floorY; y < floorEnd; y++) {
      for (let x = x0; x < x0 + w; x++) {
        const lx = x - x0;
        const ly = y - floorY;
        const band = Math.floor(lx / 16);
        const inBand = lx % 16;
        const diag = band % 2 === 0 ? ly + inBand : ly + (15 - inBand);
        const plank = Math.floor(diag / 8);
        const mod = diag % 8;
        const isSeam = inBand === 0 || mod === 0;
        const base = plank % 2 === 0 ? floor : floorAlt;
        const color = isSeam ? shade(base, -0.1) : mod === 1 ? shade(base, 0.08) : base;
        g.set(x, y, color);
      }
    }
    return;
  }

  // Default ('cozy'): Rich staggered honey-oak planks with wood grain & soft bevels
  for (let y = floorY; y < floorEnd; y += 8) {
    const row = Math.floor((y - floorY) / 8);
    const stagger = ((row * 19) % 3) * 16;
    for (let x = x0 - stagger; x < x0 + w; x += 48) {
      const start = Math.max(x0, x);
      const end = Math.min(x0 + w, x + 48);
      const pw = end - start;
      if (pw <= 1) continue;
      const color = (row + Math.floor(x / 48)) % 3 === 1 ? floorAlt : floor;
      g.rect(start, y, pw - 1, 7, color);
      g.rect(start + 1, y, Math.max(0, pw - 2), 1, shade(color, 0.13));
      g.rect(start + 1, y + 6, Math.max(0, pw - 2), 1, shade(color, -0.06));
      if (pw > 14) {
        g.rect(start + 4, y + 3, pw - 12, 1, shade(color, -0.05));
        g.set(start + Math.floor(pw * 0.62), y + 4, shade(color, -0.13));
      }
    }
  }
}

/** Walls extend outside the placement grid; saved furniture coordinates stay unchanged (408×352 output). */
export function paintApartment(themeId: string): HTMLCanvasElement {
  const theme = APARTMENT_THEMES.find((t) => t.id === themeId) ?? APARTMENT_THEMES[0]!;
  const w = APARTMENT_COLS * 16; // 192
  const h = APARTMENT_ROWS * 16; // 144
  const g = new PixelGrid(w + 12, h + 32); // 204 × 176 -> toCanvas(2) = 408 × 352!
  const x0 = 6;
  const floorY = 40;
  const floorH = h - 16; // 128
  const wall = hex(theme.wall);
  const trim = hex(theme.trim);
  const floor = hex(theme.floor);
  const floorAlt = hex(theme.floorAlt);
  const dark = theme.id === 'night';

  // 1. Cutaway architectural room shell with beveled structural thickness
  g.rect(x0 + 3, 25, w, h + 2, '#1f2230');
  g.rect(x0 - 3, 0, w + 6, 41, shade(trim, -0.28));
  g.rect(x0 - 2, 2, w + 4, 37, wall);
  // Crown architectural border along cutaway top edge
  g.rect(x0 - 3, 0, w + 6, 3, shade(trim, 0.32));
  g.rect(x0 - 2, 1, w + 4, 1, shade(trim, 0.45));
  g.rect(x0, 3, w, 2, shade(wall, 0.24));

  // Subtle theme-specific upper wallpaper texture (low contrast, editorial craft)
  if (theme.id === 'lilac' || theme.id === 'peach') {
    for (let x = x0 + 6; x < x0 + w; x += 12) {
      g.rect(x, 5, 2, 22, shade(wall, -0.035));
    }
  } else if (theme.id === 'matcha') {
    for (let x = x0 + 16; x < x0 + w; x += 32) {
      g.rect(x, 4, 2, 24, shade(trim, 0.2));
    }
  } else if (theme.id === 'mint') {
    for (let x = x0 + 4; x < x0 + w; x += 8) {
      g.rect(x, 5, 1, 22, shade(wall, -0.04));
    }
  } else if (dark) {
    // Subtle muted twilight accent flecks on night wall
    for (const [sx, sy] of [
      [14, 7],
      [34, 15],
      [56, 8],
      [148, 9],
      [172, 18],
      [186, 7],
    ]) {
      g.set(x0 + sx!, sy!, '#575382');
    }
  }

  // Wainscoting panels, raised chair rail, and crisp skirting baseboard
  g.rect(x0, 28, w, 10, shade(wall, -0.09));
  for (let x = x0 + 4; x < x0 + w - 8; x += 20) {
    g.rect(x + 2, 30, 14, 6, shade(wall, -0.05));
    g.rect(x + 2, 30, 14, 1, shade(wall, 0.08));
    g.rect(x + 2, 35, 14, 1, shade(wall, -0.15));
    g.rect(x, 29, 1, 8, shade(wall, -0.14));
  }
  g.rect(x0, 27, w, 2, shade(trim, 0.28));
  g.rect(x0, 27, w, 1, shade(trim, 0.42));
  g.rect(x0, 37, w, 1, shade(trim, 0.18));
  g.rect(x0, 38, w, 2, trim);

  // Wall-corner ambient occlusion shading (soft darkening near left/right shell corners)
  for (let y = 4; y < 38; y++) {
    blendFloorPixel(g, x0, y, wall, -0.12);
    blendFloorPixel(g, x0 + 1, y, wall, -0.07);
    blendFloorPixel(g, x0 + 2, y, wall, -0.03);
    blendFloorPixel(g, x0 + w - 1, y, wall, -0.12);
    blendFloorPixel(g, x0 + w - 2, y, wall, -0.07);
    blendFloorPixel(g, x0 + w - 3, y, wall, -0.03);
  }

  // 2. Bespoke Theme Floor Craft + Baseboard/Corner Ambient Occlusion
  paintFloorPattern(g, theme.id, x0, floorY, w, floorH, floor, floorAlt);

  // Subtle floor ambient occlusion under baseboard & side walls
  for (let x = x0; x < x0 + w; x++) {
    blendFloorPixel(g, x, floorY, floor, -0.14);
    blendFloorPixel(g, x, floorY + 1, floor, -0.07);
  }
  for (let y = floorY; y < floorY + floorH; y++) {
    blendFloorPixel(g, x0, y, floor, -0.1);
    blendFloorPixel(g, x0 + 1, y, floor, -0.05);
    blendFloorPixel(g, x0 + w - 1, y, floor, -0.1);
    blendFloorPixel(g, x0 + w - 2, y, floor, -0.05);
  }

  // 3. Panoramic Biên Hòa River & Skyline Window (centered, wider view with lush details)
  const winW = 66;
  const wx = x0 + Math.floor((w - winW) / 2);
  g.rect(wx - 2, 7, winW + 4, 25, shade(trim, -0.12));
  g.rect(wx - 1, 8, winW + 2, 23, trim);

  if (dark) {
    // Night Biên Hòa skyline & Sông Đồng Nai moonlight view
    g.rect(wx, 9, winW, 12, '#1f2547');
    g.rect(wx, 14, winW, 7, '#2d3561');
    // Twinkling stars & crescent moon
    for (const [sx, sy] of [
      [8, 11],
      [19, 13],
      [35, 11],
      [48, 12],
      [58, 10],
    ]) {
      g.set(wx + sx!, sy!, '#f7efc8');
    }
    g.circle(wx + 52, 13, 2, '#fef08a');
    g.circle(wx + 53, 12, 2, '#1f2547');
    // Biên Hòa city skyline silhouettes with tiny amber apartment lights
    const buildings: [number, number, number][] = [
      [4, 7, 7],
      [13, 9, 9],
      [25, 8, 6],
      [36, 10, 8],
      [48, 8, 7],
      [57, 6, 5],
    ];
    for (const [bx, bw, bh] of buildings) {
      g.rect(wx + bx, 22 - bh, bw, bh, '#171d36');
      g.set(wx + bx + 2, 22 - bh + 2, '#fbbf24');
      if (bw >= 8) g.set(wx + bx + 5, 22 - bh + 4, '#fde68a');
    }
    // Dark Sông Đồng Nai water strip + golden bridge light glints
    g.rect(wx, 22, winW, 8, '#1e3252');
    g.rect(wx, 23, winW, 2, '#29466e');
    for (const gx of [12, 24, 38, 46, 54]) {
      g.rect(wx + gx, 25 + (gx % 3), 3, 1, '#f5c76b');
    }
  } else {
    // Sunny Biên Hòa riverfront, Núi Châu Thới hills & terracotta rooftops
    const skyTop = theme.id === 'peach' ? '#f6d4c8' : theme.id === 'lilac' ? '#d4d9f0' : '#a8d5df';
    const skyMid = theme.id === 'peach' ? '#fae7d6' : theme.id === 'lilac' ? '#e7e4f4' : '#cde8e2';
    g.rect(wx, 9, winW, 7, skyTop);
    g.rect(wx, 15, winW, 6, skyMid);
    // Fluffy sunlit clouds
    g.rect(wx + 7, 12, 11, 2, '#fffaf0');
    g.rect(wx + 9, 11, 7, 2, '#ffffff');
    g.rect(wx + 44, 13, 12, 2, '#fffaf0');
    g.rect(wx + 47, 12, 6, 2, '#ffffff');
    // Distant Biên Hòa rolling green hills & treetop canopy
    g.ellipse(wx + 16, 21, 18, 4, '#7da37e');
    g.ellipse(wx + 46, 21, 20, 5, '#6d9674');
    g.rect(wx, 20, winW, 3, '#5d8a62');
    // Tiny riverside Biên Hòa terracotta rooftops peeking above treeline
    g.rect(wx + 11, 18, 6, 2, '#c86a49');
    g.rect(wx + 12, 20, 4, 2, '#f5ebd6');
    g.rect(wx + 48, 17, 7, 2, '#c86a49');
    g.rect(wx + 49, 19, 5, 2, '#f5ebd6');
    // Gleaming Sông Đồng Nai water strip with warm sunlight ripples
    g.rect(wx, 23, winW, 7, '#64b2c9');
    g.rect(wx, 23, winW, 2, '#8ed2e3');
    g.rect(wx + 14, 25, 7, 1, '#e8f9fc');
    g.rect(wx + 37, 27, 9, 1, '#e8f9fc');
    g.rect(wx + 52, 24, 6, 1, '#e8f9fc');
  }

  // Crisp 3-bay window mullions & horizontal transom bar
  g.rect(wx + 20, 9, 2, 21, trim);
  g.rect(wx + 44, 9, 2, 21, trim);
  g.rect(wx, 19, winW, 2, shade(trim, 0.25));
  // Subtle diagonal window glass sheen
  g.line(wx + 24, 10, wx + 29, 15, dark ? '#566294' : '#edf7f7');
  g.line(wx + 28, 10, wx + 31, 13, dark ? '#566294' : '#edf7f7');

  // Curtain rod with brass/wood finials
  g.rect(wx - 7, 5, winW + 14, 2, shade(trim, -0.18));
  g.rect(wx - 8, 5, 2, 3, '#d4a654');
  g.rect(wx + winW + 6, 5, 2, 3, '#d4a654');

  // Tailored double-draped curtains with pleated highlights & tiebacks
  const curtain =
    theme.id === 'night'
      ? '#6e6291'
      : theme.id === 'peach'
        ? '#e8b6a8'
        : theme.id === 'lilac'
          ? '#c7b8d4'
          : theme.id === 'mint'
            ? '#c9dfd5'
            : '#dfd0b4';
  for (const [cx, tieInner] of [
    [wx - 5, 8],
    [wx + winW - 6, 1],
  ] as const) {
    g.rect(cx, 7, 11, 24, curtain);
    g.rect(cx + 2, 7, 2, 23, shade(curtain, 0.2));
    g.rect(cx + 6, 7, 1, 23, shade(curtain, -0.14));
    g.rect(cx + 9, 7, 1, 23, shade(curtain, -0.18));
    // Soft draped waist pinch & brass/trim tieback band
    g.rect(cx + 1, 22, 9, 2, '#d4a654');
    g.set(cx + tieInner, 23, shade(curtain, -0.22));
  }

  // Beveled window sill + miniature terracotta succulent pot on sill
  g.rect(wx - 4, 30, winW + 8, 3, shade(trim, 0.26));
  g.rect(wx - 4, 30, winW + 8, 1, shade(trim, 0.44));
  g.rect(wx - 3, 33, winW + 6, 1, shade(wall, -0.22));
  // Tiny succulent pot on left sill corner
  g.rect(wx + 12, 27, 5, 3, '#c26b47');
  g.rect(wx + 13, 25, 3, 2, '#4d8a55');
  g.set(wx + 14, 24, '#7ac278');

  // 4. Upgraded Wall Art Paintings, Floating Ledge & Warm Wall Sconce
  // Left framed painting: golden/wood double frame with Biên Hòa sunset scene
  const artLX = x0 + 13;
  g.rect(artLX, 9, 22, 16, shade(trim, -0.2));
  g.rect(artLX + 1, 10, 20, 14, '#d9b36c'); // gilded inner frame
  g.rect(artLX + 2, 11, 18, 12, dark ? '#3c3663' : '#f4e3c6');
  g.rect(artLX + 2, 17, 18, 6, dark ? '#2a4161' : '#7ea892');
  g.circle(artLX + 10, 15, 3, dark ? '#f3d485' : '#de9859');
  g.rect(artLX + 3, 20, 16, 2, dark ? '#4d6f8c' : '#58825a');
  g.rect(artLX + 1, 25, 20, 1, shade(wall, -0.16)); // soft picture drop shadow

  // Warm brass wall sconce with glowing glass shade & subtle wall light halo
  const scX = x0 + 45;
  if (!dark) {
    for (let dy = -4; dy <= 5; dy++) {
      for (let dx = -5; dx <= 5; dx++) {
        if (dx * dx + dy * dy <= 28) blendFloorPixel(g, scX + 1 + dx, 14 + dy, wall, 0.08);
      }
    }
  } else {
    for (let dy = -5; dy <= 6; dy++) {
      for (let dx = -6; dx <= 6; dx++) {
        if (dx * dx + dy * dy <= 38) blendFloorPixel(g, scX + 1 + dx, 14 + dy, wall, 0.24);
      }
    }
  }
  g.rect(scX, 16, 3, 7, '#a87d38'); // brass bracket
  g.rect(scX + 1, 17, 1, 5, '#e8c474');
  g.rect(scX - 3, 10, 9, 6, '#c79b4b'); // shade rim
  g.rect(scX - 2, 11, 7, 4, dark ? '#f7d288' : '#fef0c2'); // glowing sconce glass
  g.rect(scX, 12, 3, 2, '#ffffff');

  // Right framed botanical print + tiny floating shelf with book & trailing vine
  const artRX = x0 + w - 35;
  g.rect(artRX, 9, 20, 14, shade(trim, -0.2));
  g.rect(artRX + 1, 10, 18, 12, '#d9b36c');
  g.rect(artRX + 2, 11, 16, 10, '#eef0e4');
  g.rect(artRX + 9, 13, 2, 6, '#5c855e');
  g.circle(artRX + 8, 15, 2, '#73a371');
  g.circle(artRX + 12, 14, 2, '#86b582');
  g.rect(artRX + 1, 23, 18, 1, shade(wall, -0.16));

  // Cozy miniature shelf right of window
  const shX = wx + winW + 12;
  g.rect(shX, 23, 16, 2, shade(trim, -0.1));
  g.rect(shX, 22, 16, 1, shade(trim, 0.25));
  g.rect(shX + 2, 17, 3, 5, '#c9785d'); // mini hardcover
  g.rect(shX + 5, 18, 3, 4, '#6e9680'); // mini book
  g.rect(shX + 10, 19, 4, 3, '#c77b52'); // tiny pot
  g.rect(shX + 11, 17, 2, 2, '#5a9458');
  g.set(shX + 13, 24, '#5a9458'); // trailing vine leaf
  g.set(shX + 14, 26, '#487a46');

  // 5. Narrow Side Cutaway Walls & Front Architectural Lip
  for (const x of [x0 - 3, x0 + w]) {
    g.rect(x, 39, 3, h - 13, shade(wall, -0.14));
    g.rect(x, 39, 1, h - 13, shade(trim, 0.2));
  }
  g.rect(x0 - 3, h + 24, w + 6, 3, shade(trim, -0.1));
  g.rect(x0 - 2, h + 24, w + 4, 1, shade(trim, 0.36));

  // 6. Crisp Wooden Door Threshold & Cozy Woven Welcome Mat at Bottom Center (Server Spawn!)
  const doorCX = x0 + Math.floor(w / 2);
  // Woven welcome mat tucked right inside doorway
  g.rect(doorCX - 12, h + 17, 24, 6, shade(trim, -0.18));
  g.rect(doorCX - 11, h + 18, 22, 4, dark ? '#8a6d4b' : '#d6b68a');
  g.rect(doorCX - 9, h + 19, 18, 2, dark ? '#a6875f' : '#ebcfa6');
  // Polished oak entrance threshold sill
  g.rect(doorCX - 13, h + 24, 26, 3, '#6b472d');
  g.rect(doorCX - 12, h + 24, 24, 2, '#b88557');
  g.rect(doorCX - 11, h + 24, 22, 1, '#dfb282');

  // 7. Soft Sunlit / Moonlit Window Pool Cast Diagonally Across the Floor
  const poolDelta = dark ? 0.065 : 0.1;
  for (let y = 0; y < 34; y++) {
    const slant = Math.floor(y / 3);
    const fade = 1 - (y / 34) * 0.45;
    for (let x = wx + 5 - slant; x < wx + winW - 5 - slant; x++) {
      if (x < x0 + 2 || x >= x0 + w - 2) continue;
      // Leave delicate mullion shadow bars inside the sunlight pool for realistic depth!
      const relX = x + slant - wx;
      if (Math.abs(relX - 20) <= 0 || Math.abs(relX - 44) <= 0) continue;
      blendFloorPixel(g, x, floorY + y, floor, poolDelta * fade);
    }
  }

  return g.toCanvas(2);
}
