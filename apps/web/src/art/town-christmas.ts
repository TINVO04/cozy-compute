import {
  MAP_HEIGHT,
  MAP_WIDTH,
  PATHS,
  PIER,
  PLAZA,
  TILE,
  TOWN_ROADS,
  WATER,
  pointInRect,
  type Building,
  type Rect,
} from '@cozy/game-data';
import { mulberry } from './pixel';

const INK = '#2e3844';
const SNOW_OUTLINE = '#6b88a8';
const SNOW_SHADOW = '#bfd8f2';
const SNOW_MID = '#e8f4ff';
const SNOW_BRIGHT = '#ffffff';

const PINE_DARK = '#123828';
const PINE_MID = '#1e5c3e';
const PINE_LIGHT = '#2f8254';
const PINE_TIP = '#49a66d';

const RED_DARK = '#7f1d1d';
const RED_MID = '#dc2626';
const RED_BRIGHT = '#f87171';

const GOLD_DARK = '#92400e';
const GOLD_MID = '#eab308';
const GOLD_BRIGHT = '#fef08a';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function px(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w = 1, h = 1) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function oval(ctx: CanvasRenderingContext2D, color: string, cx: number, cy: number, rx: number, ry: number) {
  const iry = Math.max(1, Math.floor(ry));
  for (let dy = -iry; dy <= iry; dy++) {
    const ratio = dy / ry;
    if (Math.abs(ratio) >= 1) continue;
    const dx = Math.floor(rx * Math.sqrt(1 - ratio * ratio));
    px(ctx, color, cx - dx, cy + dy, dx * 2 + 1, 1);
  }
}

function isOnRoadOrWater(x: number, y: number): boolean {
  for (const r of WATER) {
    if (pointInRect(x, y, r)) return true;
  }
  if (pointInRect(x, y, PIER)) return true;
  for (const r of TOWN_ROADS) {
    if (pointInRect(x, y, r)) return true;
  }
  return false;
}

function isOnAnyPath(x: number, y: number): boolean {
  for (const p of PATHS) {
    if (pointInRect(x, y, p)) return true;
  }
  return false;
}

function expandRect(r: Rect, pad: number): Rect {
  return { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 };
}

/**
 * Full-map winter frost & snowdrift ground overlay (depth -9.5, above untouched `town-ground`).
 * Keeps road asphalt, crosswalks, plaza flagstones & river crystal-clear while transforming
 * every lawn, garden, plaza rim, curb & border into a cozy winter wonderland!
 */
export function paintChristmasGroundOverlay(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(MAP_WIDTH, MAP_HEIGHT);
  const rng = mulberry(25122026);
  const plazaPad = expandRect(PLAZA, 4);

  // 1. Cohesive hand-illustrated winter snow-meadow blankets across non-road grass & park areas
  // Smooth low-frequency wave field creates soft organic snowdrifts instead of noisy pixel checkerboard!
  const snowField = (x: number, y: number): number => {
    return (
      Math.sin(x * 0.022 + y * 0.011) * 0.38 +
      Math.cos(x * 0.013 - y * 0.027) * 0.34 +
      Math.sin((x + y) * 0.045) * 0.18 +
      Math.cos((x - y) * 0.065) * 0.1
    );
  };

  for (let y = 0; y < MAP_HEIGHT; y += 2) {
    for (let x = 0; x < MAP_WIDTH; x += 2) {
      if (isOnRoadOrWater(x + 1, y + 1)) continue;
      if (pointInRect(x + 1, y + 1, plazaPad)) continue;

      const onPath = isOnAnyPath(x + 1, y + 1);
      const v = snowField(x, y);

      if (onPath) {
        // Subtle crisp frost edge clinging only along the very outer rim of stone paths
        if (
          v > 0.62 &&
          (!isOnAnyPath(x - 4, y) ||
            !isOnAnyPath(x + 4, y) ||
            !isOnAnyPath(x, y - 4) ||
            !isOnAnyPath(x, y + 4))
        ) {
          ctx.fillStyle = 'rgba(240, 248, 255, 0.72)';
          ctx.fillRect(x, y, 2, 2);
        }
        continue;
      }

      // Grassy lawns: lush cohesive snow blanket with cool-blue shadow troughs & sunlit white crests
      if (v > -0.42) {
        if (v > 0.36) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.90)';
        } else if (v > -0.05) {
          ctx.fillStyle = 'rgba(235, 246, 255, 0.86)';
        } else if (v > -0.28) {
          ctx.fillStyle = 'rgba(206, 228, 248, 0.80)';
        } else {
          // Soft shaded snowbank rim transitioning cleanly onto frosted grass
          ctx.fillStyle = 'rgba(164, 198, 228, 0.68)';
        }
        ctx.fillRect(x, y, 2, 2);
      } else {
        // Remaining exposed park patches get a cool winter frost sheen
        ctx.fillStyle = 'rgba(218, 238, 252, 0.28)';
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }

  // 2. Sculpted organic snowdrift mounds nestled along borders & park clearings
  const drawSnowMound = (cx: number, cy: number, rx: number, ry: number) => {
    if (isOnRoadOrWater(cx, cy) || pointInRect(cx, cy, expandRect(PLAZA, 16))) return;
    oval(ctx, 'rgba(148, 184, 218, 0.45)', cx, cy + 2, rx + 1, ry);
    oval(ctx, 'rgba(238, 248, 255, 0.88)', cx, cy, rx, ry);
    oval(
      ctx,
      'rgba(255, 255, 255, 0.95)',
      cx - Math.round(rx * 0.14),
      cy - Math.round(ry * 0.22),
      rx * 0.68,
      ry * 0.54,
    );
  };

  for (let i = 0; i < 64; i++) {
    const mx = 24 + Math.floor(rng() * (MAP_WIDTH - 48));
    const my = 20 + Math.floor(rng() * (MAP_HEIGHT - 40));
    if (isOnAnyPath(mx, my)) continue;
    drawSnowMound(mx, my, 10 + Math.floor(rng() * 14), 5 + Math.floor(rng() * 6));
  }

  // 3. Soft snow cushions hugging road shoulders & sidewalk curbs (keeps asphalt dark & crisp)
  for (const r of TOWN_ROADS) {
    for (let x = r.x + 8; x < r.x + r.w - 8; x += 14) {
      if (rng() < 0.72) {
        const w = 6 + Math.floor(rng() * 7);
        px(ctx, 'rgba(220, 238, 252, 0.72)', x, r.y - 2, w, 3);
        px(ctx, 'rgba(255, 255, 255, 0.85)', x + 1, r.y - 2, Math.max(2, w - 2), 2);
      }
      if (rng() < 0.72) {
        const w = 6 + Math.floor(rng() * 7);
        px(ctx, 'rgba(220, 238, 252, 0.72)', x, r.y + r.h - 1, w, 3);
        px(ctx, 'rgba(255, 255, 255, 0.85)', x + 1, r.y + r.h - 1, Math.max(2, w - 2), 2);
      }
    }
  }

  // 4. Quảng Trường Trung Tâm festive winter transformation:
  //    - Frosted corner snow cushions around plaza perimeter
  //    - Royal Crimson & Burnished Gold Festival Carpet Runners leading to the Giant Tree!
  const fcx = 24 * TILE;
  const fcy = 516;

  // Festive carpet runners (North, South, West, East approaches into the central Tree dais)
  const drawCarpet = (x: number, y: number, w: number, h: number, vertical: boolean) => {
    px(ctx, 'rgba(60, 22, 26, 0.35)', x - 1, y + 1, w + 2, h + 1);
    px(ctx, '#7f1d1d', x, y, w, h);
    px(ctx, '#b91c1c', x + 2, y + 2, w - 4, h - 4);
    if (vertical) {
      px(ctx, '#eab308', x + 3, y + 2, 2, h - 4);
      px(ctx, '#eab308', x + w - 5, y + 2, 2, h - 4);
      for (let yy = y + 6; yy < y + h - 6; yy += 12) {
        px(ctx, '#fef08a', x + Math.floor(w / 2) - 2, yy, 4, 2);
        px(ctx, '#f87171', x + Math.floor(w / 2) - 1, yy + 4, 2, 2);
      }
    } else {
      px(ctx, '#eab308', x + 2, y + 3, w - 4, 2);
      px(ctx, '#eab308', x + 2, y + h - 5, w - 4, 2);
      for (let xx = x + 6; xx < x + w - 6; xx += 12) {
        px(ctx, '#fef08a', xx, y + Math.floor(h / 2) - 2, 2, 4);
        px(ctx, '#f87171', xx + 4, y + Math.floor(h / 2) - 1, 2, 2);
      }
    }
  };
  // North approach from Welcome Arch
  drawCarpet(fcx - 18, PLAZA.y + 8, 36, fcy - PLAZA.y - 54, true);
  // South approach from Spawn
  drawCarpet(fcx - 18, fcy + 42, 36, PLAZA.y + PLAZA.h - (fcy + 48), true);
  // Subtle compact West & East plaza carpet accents cleanly inside the mosaic promenade
  drawCarpet(fcx - 94, fcy - 12, 38, 24, false);
  drawCarpet(fcx + 56, fcy - 12, 38, 24, false);

  // Festive crimson-gold circular ring medallion under the Hero Christmas Tree
  oval(ctx, 'rgba(65, 24, 30, 0.35)', fcx, fcy + 4, 62, 38);
  oval(ctx, '#991b1b', fcx, fcy + 2, 60, 36);
  oval(ctx, '#eab308', fcx, fcy + 2, 56, 33);
  oval(ctx, '#b91c1c', fcx, fcy + 2, 52, 30);
  oval(ctx, '#f8fafc', fcx, fcy + 2, 45, 25);
  oval(ctx, '#dbeafe', fcx, fcy + 2, 40, 22);

  // Delicate scalloped frost snowbanks hugging the outer stone curbs of Quảng Trường
  for (let x = PLAZA.x + 6; x < PLAZA.x + PLAZA.w - 6; x += 6) {
    // Keep north & south carpet entrances clear
    if (Math.abs(x - fcx) < 52) continue;
    const hN = 4 + Math.round(Math.abs(Math.sin(x * 0.08)) * 5);
    px(ctx, 'rgba(180, 212, 238, 0.72)', x, PLAZA.y, 6, hN + 1);
    px(ctx, 'rgba(246, 251, 255, 0.90)', x, PLAZA.y, 6, Math.max(2, hN - 1));
    const hS = 4 + Math.round(Math.abs(Math.cos(x * 0.07)) * 5);
    px(ctx, 'rgba(180, 212, 238, 0.72)', x, PLAZA.y + PLAZA.h - hS - 1, 6, hS + 1);
    px(ctx, 'rgba(246, 251, 255, 0.90)', x, PLAZA.y + PLAZA.h - hS, 6, Math.max(2, hS - 1));
  }

  // 5. Shimmering frost rim along Đồng Nai lake / river bank (x = 35*32, y = 20*32..32*32)
  const lake = WATER[0]!;
  for (let x = lake.x; x < lake.x + lake.w; x += 10) {
    if (x >= PIER.x - 4 && x <= PIER.x + PIER.w + 4) continue;
    const h = 4 + Math.floor(rng() * 5);
    px(ctx, 'rgba(204, 234, 252, 0.78)', x, lake.y - 2, 9, h);
    px(ctx, 'rgba(255, 255, 255, 0.92)', x + 1, lake.y - 2, 7, Math.max(2, h - 2));
  }
  for (let y = lake.y; y < lake.y + lake.h - 8; y += 12) {
    const w = 5 + Math.floor(rng() * 5);
    px(ctx, 'rgba(204, 234, 252, 0.75)', lake.x - 2, y, w, 10);
    px(ctx, 'rgba(255, 255, 255, 0.9)', lake.x - 2, y + 1, Math.max(2, w - 2), 8);
  }

  // 6. Frosty snow tufts along Cầu Hóa An bridge curbs (leaves deck & lane markers untouched!)
  for (let y = PIER.y + 8; y < PIER.y + PIER.h - 24; y += 26) {
    px(ctx, 'rgba(235, 246, 255, 0.82)', PIER.x + 1, y, 4, 10);
    px(ctx, 'rgba(255, 255, 255, 0.95)', PIER.x + 1, y + 1, 2, 7);
    px(ctx, 'rgba(235, 246, 255, 0.82)', PIER.x + PIER.w - 5, y + 8, 4, 10);
    px(ctx, 'rgba(255, 255, 255, 0.95)', PIER.x + PIER.w - 3, y + 9, 2, 7);
  }

  return c;
}

export interface BuildingChristmasResult {
  canvas: HTMLCanvasElement;
  /** World-offset bulb positions relative to canvas top-left (for live animated twinkling lights). */
  bulbs: { x: number; y: number; color: number }[];
}

const BULB_PALETTE = [0xfef08a, 0xef4444, 0x22c55e, 0x38bdf8, 0xf472b6, 0xfbbf24] as const;

function drawMiniWreath(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  oval(ctx, PINE_DARK, cx, cy, 8, 8);
  oval(ctx, PINE_MID, cx, cy, 7, 7);
  oval(ctx, PINE_LIGHT, cx - 1, cy - 1, 5, 5);
  // Hollow center
  ctx.clearRect(Math.round(cx - 3), Math.round(cy - 3), 6, 6);
  // Holly berries & gold beads
  px(ctx, RED_MID, cx - 5, cy - 2, 2, 2);
  px(ctx, RED_MID, cx + 4, cy - 1, 2, 2);
  px(ctx, GOLD_BRIGHT, cx - 4, cy + 3, 2, 2);
  px(ctx, GOLD_BRIGHT, cx + 3, cy + 3, 2, 2);
  px(ctx, RED_BRIGHT, cx, cy + 5, 2, 2);
  // Top crimson bow
  px(ctx, RED_DARK, cx - 4, cy - 8, 9, 4);
  px(ctx, RED_MID, cx - 3, cy - 7, 7, 3);
  px(ctx, GOLD_BRIGHT, cx - 1, cy - 7, 2, 2);
  // Ribbon tails
  px(ctx, RED_MID, cx - 3, cy - 4, 2, 4);
  px(ctx, RED_MID, cx + 2, cy - 4, 2, 4);
}

function drawMiniGift(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  body: string,
  dark: string,
  ribbon: string,
) {
  px(ctx, INK, x - 1, y - 1, w + 2, h + 2);
  px(ctx, body, x, y, w, h);
  px(ctx, dark, x, y + h - 3, w, 3);
  px(ctx, ribbon, x + Math.floor(w / 2) - 1, y, 2, h);
  px(ctx, ribbon, x, y + Math.floor(h / 2) - 1, w, 2);
  // Bow loop
  px(ctx, ribbon, x + Math.floor(w / 2) - 3, y - 2, 2, 2);
  px(ctx, ribbon, x + Math.floor(w / 2) + 1, y - 2, 2, 2);
}

/**
 * Scans the exact pixel alpha silhouette of any painted building or scenery house canvas
 * to hug its true roof contour with plump snow caps, hanging crystal icicles, festive pine swags,
 * doorway wreaths, gift stoops & animated fairy-light anchors!
 */
export function paintBuildingChristmasOverlay(
  srcCanvas: HTMLCanvasElement,
  opts: {
    seed: number;
    kind: 'building' | 'scenery' | 'gate';
    building?: Building;
  },
): BuildingChristmasResult {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const [c, ctx] = makeCanvas(w, h);
  const srcCtx = srcCanvas.getContext('2d')!;
  const imgData = srcCtx.getImageData(0, 0, w, h).data;
  const rng = mulberry(opts.seed);

  // Column scan: find exact top opaque pixel (alpha > 140) for every x column
  const topY = new Int16Array(w).fill(-1);
  let minTop = h;
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      if (imgData[(y * w + x) * 4 + 3]! > 140) {
        topY[x] = y;
        if (y < minTop) minTop = y;
        break;
      }
    }
  }

  // 1. Plump scalloped snow blanket hugging the exact roof ridge / parapet silhouette
  const snowDepthBase = opts.kind === 'building' ? 6 : 5;
  for (let x = 2; x < w - 2; x++) {
    const ty = topY[x]!;
    if (ty < 0) continue;
    // Only snow-cap upper roofline / upper terraces (ignore tiny ground props at bottom)
    if (ty > h * 0.52) continue;
    // Skip sharp vertical spire drops (e.g. antennas) so snow stays natural
    const leftY = topY[Math.max(0, x - 2)]!;
    const rightY = topY[Math.min(w - 1, x + 2)]!;
    if (leftY < 0 || rightY < 0 || Math.abs(leftY - ty) > 10 || Math.abs(rightY - ty) > 10) continue;

    const scallop = Math.round(Math.sin(x * 0.24 + opts.seed) * 1.6 + Math.cos(x * 0.11) * 1.1);
    const thick = Math.max(3, snowDepthBase + scallop);
    const sy = Math.max(0, ty - 2);

    // Subtle crisp underside outline & cool shadow lip
    px(ctx, SNOW_OUTLINE, x, sy + thick, 1, 1);
    px(ctx, SNOW_SHADOW, x, sy + Math.max(2, thick - 2), 1, 2);
    // Main snow pillow body
    px(ctx, SNOW_MID, x, sy + 1, 1, Math.max(2, thick - 2));
    // Sunlit pure white snow crest
    px(ctx, SNOW_BRIGHT, x, sy, 1, 2);
  }

  // 2. Hanging crystal icicles along the snow rim & fairy-light anchor collection
  const bulbs: { x: number; y: number; color: number }[] = [];
  const bulbStep = opts.kind === 'building' ? 11 : 13;
  let bulbIdx = 0;

  for (let x = 6; x < w - 6; x++) {
    const ty = topY[x]!;
    if (ty < 0 || ty > h * 0.5) continue;
    const prevY = topY[x - 3]!;
    const nextY = topY[x + 3]!;
    if (prevY < 0 || nextY < 0 || Math.abs(prevY - ty) > 8 || Math.abs(nextY - ty) > 8) continue;

    // Hanging icicles every ~14-22px
    if (x % 15 === 0 || (x % 9 === 0 && rng() < 0.38)) {
      const iceLen = 3 + Math.floor(rng() * 5);
      const iy = ty + snowDepthBase - 1;
      px(ctx, '#93c5fd', x, iy, 2, Math.max(2, iceLen - 1));
      px(ctx, '#e0f2fe', x, iy, 1, iceLen);
      px(ctx, '#ffffff', x, iy, 1, 2);
    }

    // Fairy string light wire & bulb along roof eaves
    if (x % bulbStep === 0) {
      const sag = Math.round(Math.sin(((x % (bulbStep * 3)) / (bulbStep * 3)) * Math.PI) * 3);
      const by = ty + snowDepthBase + 1 + sag;
      // Dark wire & tiny colored glass bulb
      px(ctx, '#1e293b', x - 1, by - 1, 3, 1);
      const col = BULB_PALETTE[bulbIdx % BULB_PALETTE.length]!;
      bulbIdx++;
      bulbs.push({ x, y: by + 1, color: col });
      px(ctx, `#${col.toString(16).padStart(6, '0')}`, x - 1, by, 3, 3);
      px(ctx, '#ffffff', x, by, 1, 1);
    }
  }

  // 3. Building-specific festive garlands, holly wreath, doorway bows & gift stoops
  if (opts.kind === 'building' && opts.building) {
    const b = opts.building;
    const doorCenterX = Math.round(4 + (b.door.x + b.door.w / 2) * TILE - b.rect.x);
    const bottomY = h - 4;

    // Lush evergreen pine garland swags along the front eave line (just below the top roof edge)
    const swagY = Math.min(minTop + 14, Math.round(h * 0.34));
    const spanStart = 8;
    const spanEnd = w - 8;
    const swagCount = Math.max(2, Math.round((spanEnd - spanStart) / 48));
    const swagW = (spanEnd - spanStart) / swagCount;

    for (let s = 0; s < swagCount; s++) {
      const sx0 = spanStart + s * swagW;
      const sx1 = sx0 + swagW;
      for (let x = Math.round(sx0); x <= Math.round(sx1); x += 2) {
        const u = (x - sx0) / swagW;
        const droop = Math.round(Math.sin(u * Math.PI) * 7);
        const gy = swagY + droop;
        px(ctx, PINE_DARK, x, gy - 1, 3, 5);
        px(ctx, PINE_MID, x, gy, 3, 3);
        px(ctx, PINE_LIGHT, x, gy, 2, 2);
        if (x % 8 === 0) {
          const ornCol = (x / 8) % 2 === 0 ? RED_MID : GOLD_BRIGHT;
          px(ctx, ornCol, x, gy + 1, 2, 2);
        }
      }
      // Red velvet bow at swag anchor points
      const bx = Math.round(sx0);
      px(ctx, RED_DARK, bx - 3, swagY - 2, 7, 4);
      px(ctx, RED_MID, bx - 2, swagY - 1, 5, 3);
      px(ctx, GOLD_BRIGHT, bx, swagY - 1, 1, 2);
      px(ctx, RED_MID, bx - 2, swagY + 2, 2, 3);
      px(ctx, RED_MID, bx + 1, swagY + 2, 2, 3);
    }
    // End bow on right corner
    px(ctx, RED_DARK, Math.round(spanEnd) - 3, swagY - 2, 7, 4);
    px(ctx, RED_MID, Math.round(spanEnd) - 2, swagY - 1, 5, 3);
    px(ctx, GOLD_BRIGHT, Math.round(spanEnd), swagY - 1, 1, 2);

    // Classic holly wreath centered cleanly above the doorway
    const wreathX = Math.max(18, Math.min(w - 18, doorCenterX));
    // The company's sign hangs lower than the others; the wreath goes on the door itself there.
    const wreathY = Math.max(swagY + 18, bottomY - (opts.building?.id === 'vietprodev' ? 20 : 46));
    drawMiniWreath(ctx, wreathX, wreathY);

    // Small glowing fairy bulbs on lower doorway awning
    for (let dx = -22; dx <= 22; dx += 11) {
      const lx = wreathX + dx;
      if (lx > 6 && lx < w - 6) {
        const col = BULB_PALETTE[bulbIdx++ % BULB_PALETTE.length]!;
        bulbs.push({ x: lx, y: wreathY + 10, color: col });
      }
    }

    // Mini gift clusters tucked beside entrance corners (never blocking the door!)
    const leftGiftX = Math.max(8, doorCenterX - Math.round((b.door.w * TILE) / 2) - 16);
    const rightGiftX = Math.min(w - 22, doorCenterX + Math.round((b.door.w * TILE) / 2) + 4);
    if (leftGiftX > 6) {
      drawMiniGift(ctx, leftGiftX, bottomY - 11, 10, 9, RED_MID, RED_DARK, GOLD_BRIGHT);
      drawMiniGift(ctx, leftGiftX + 8, bottomY - 8, 7, 6, '#16a34a', '#14532d', '#fef08a');
    }
    if (rightGiftX < w - 16) {
      drawMiniGift(ctx, rightGiftX, bottomY - 10, 9, 8, '#2563eb', '#1e3a8a', '#f8fafc');
      drawMiniGift(ctx, rightGiftX + 7, bottomY - 7, 7, 5, '#eab308', '#a16207', '#dc2626');
    }
  } else if (opts.kind === 'gate') {
    // Võ Đường gate festive pine bow & twin bells
    const midX = Math.round(w / 2);
    const midY = Math.max(14, minTop + 14);
    drawMiniWreath(ctx, midX, midY);
    bulbs.push(
      { x: midX - 24, y: midY + 2, color: 0xfef08a },
      { x: midX - 12, y: midY - 2, color: 0xef4444 },
      { x: midX + 12, y: midY - 2, color: 0x22c55e },
      { x: midX + 24, y: midY + 2, color: 0x38bdf8 },
    );
  } else {
    // Scenery houses & pagoda: compact festive wreath near front facade
    const cx = Math.round(w / 2);
    const wy = Math.min(h - 18, Math.max(minTop + 18, Math.round(h * 0.62)));
    if (w >= 46 && h >= 42) {
      drawMiniWreath(ctx, cx, wy);
    }
  }

  return { canvas: c, bulbs };
}

/**
 * Paints crisp snow pillows & tiny Christmas ornaments directly over a tree canopy's silhouette.
 */
export function paintTreeSnowOverlay(srcCanvas: HTMLCanvasElement, seed: number): HTMLCanvasElement {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const [c, ctx] = makeCanvas(w, h);
  const srcCtx = srcCanvas.getContext('2d')!;
  const data = srcCtx.getImageData(0, 0, w, h).data;
  const rng = mulberry(seed);

  // Top canopy snow cushions
  for (let x = 4; x < w - 4; x++) {
    for (let y = 2; y < h * 0.66; y++) {
      if (data[(y * w + x) * 4 + 3]! > 150) {
        const thick = 3 + Math.round(Math.sin(x * 0.35 + seed) * 1.4);
        px(ctx, SNOW_OUTLINE, x, y + thick, 1, 1);
        px(ctx, SNOW_SHADOW, x, y + thick - 2, 1, 2);
        px(ctx, SNOW_MID, x, y, 1, Math.max(2, thick - 2));
        px(ctx, SNOW_BRIGHT, x, Math.max(0, y - 1), 1, 2);
        break;
      }
    }
  }

  // Scattered snow flecks & bright Christmas baubles inside the canopy
  const ornamentColors = [RED_MID, GOLD_BRIGHT, '#38bdf8', '#f472b6', '#fb923c'];
  for (let i = 0; i < 11; i++) {
    const ox = Math.floor(14 + rng() * (w - 28));
    const oy = Math.floor(16 + rng() * (h * 0.45));
    if (data[(oy * w + ox) * 4 + 3]! > 180) {
      const col = ornamentColors[i % ornamentColors.length]!;
      px(ctx, INK, ox - 1, oy - 1, 4, 4);
      px(ctx, col, ox, oy, 2, 2);
      px(ctx, '#ffffff', ox, oy, 1, 1);
    }
  }

  return c;
}

export interface HeroTreeAsset {
  canvas: HTMLCanvasElement;
  /** Offset from image origin (0.5, 1) -> bottom center of tree base. */
  starOffset: { x: number; y: number };
  bulbs: { x: number; y: number; color: number }[];
}

/**
 * Crown-jewel Giant Animated Christmas Tree for Quảng Trường Trung Tâm (128×172 px).
 * Features 6 lush snow-dusted evergreen tiers, golden tinsel swags, 28 jeweled ornaments,
 * a radiant golden Bethlehem Star topper, and a festive ring of 12 wrapped gifts!
 */
export function paintHeroChristmasTree(): HeroTreeAsset {
  const W = 128;
  const H = 172;
  const cx = W / 2;
  const [c, ctx] = makeCanvas(W, H);
  const bulbs: { x: number; y: number; color: number }[] = [];

  // 1. Ground shadow & festive octagonal stone/red-gold planter pedestal
  oval(ctx, 'rgba(30, 36, 52, 0.34)', cx, H - 10, 56, 14);
  oval(ctx, '#451a1a', cx, H - 16, 48, 12);
  oval(ctx, '#991b1b', cx, H - 18, 46, 11);
  oval(ctx, '#eab308', cx, H - 20, 44, 10);
  oval(ctx, '#e8f4ff', cx, H - 21, 40, 8);
  oval(ctx, '#ffffff', cx, H - 22, 34, 6);

  // Sturdy cedar trunk
  px(ctx, '#3b2214', cx - 8, H - 36, 16, 18);
  px(ctx, '#6b3e24', cx - 6, H - 35, 12, 16);
  px(ctx, '#8c5534', cx - 4, H - 35, 4, 15);

  // 2. Six lush layered evergreen bough tiers (bottom to top)
  const tiers: { yBot: number; h: number; halfW: number }[] = [
    { yBot: 140, h: 30, halfW: 50 },
    { yBot: 118, h: 28, halfW: 43 },
    { yBot: 97, h: 26, halfW: 36 },
    { yBot: 77, h: 24, halfW: 29 },
    { yBot: 58, h: 22, halfW: 22 },
    { yBot: 41, h: 22, halfW: 14 },
  ];

  tiers.forEach((tier, ti) => {
    const yTop = tier.yBot - tier.h;
    for (let row = 0; row <= tier.h; row++) {
      const p = row / tier.h;
      const hw = Math.max(2, Math.round(tier.halfW * (0.28 + 0.72 * p)));
      const y = yTop + row;

      // Scalloped bough fringe along the bottom 4 rows of each tier
      const isBottomEdge = row >= tier.h - 4;
      px(ctx, PINE_DARK, cx - hw - 1, y, hw * 2 + 2, 1);

      if (!isBottomEdge) {
        px(ctx, PINE_MID, cx - hw, y, hw * 2, 1);
        // Warm sunlit pine sheen on left-center boughs
        const lightW = Math.max(2, Math.round(hw * 1.15));
        px(ctx, PINE_LIGHT, cx - Math.round(hw * 0.78), y, lightW, 1);
        if (row < tier.h * 0.55) {
          px(ctx, PINE_TIP, cx - Math.round(hw * 0.52), y, Math.max(2, Math.round(hw * 0.5)), 1);
        }
      } else {
        // Bough tufts creating classic scalloped Christmas pine silhouette
        for (let bx = -hw; bx <= hw; bx += 6) {
          const drop = (Math.abs(bx) % 12 === 0 ? 2 : 0) + (row === tier.h ? 1 : 0);
          px(ctx, PINE_DARK, cx + bx, y, 5, 1 + drop);
          px(ctx, PINE_MID, cx + bx + 1, y, 3, Math.max(1, drop));
        }
      }
    }

    // Fluffy snow cushions resting on each tier's outer bough shoulders
    for (let sx = -tier.halfW + 2; sx <= tier.halfW - 2; sx += 11) {
      const distRatio = Math.abs(sx) / Math.max(1, tier.halfW);
      const sy = tier.yBot - 5 - Math.round((1 - distRatio) * 4);
      const sw = 6 + (Math.abs(sx) % 3);
      px(ctx, SNOW_SHADOW, cx + sx - 2, sy + 2, sw, 2);
      px(ctx, SNOW_MID, cx + sx - 2, sy + 1, sw, 2);
      px(ctx, SNOW_BRIGHT, cx + sx - 1, sy, Math.max(3, sw - 2), 2);
    }

    // Diagonal sweeping golden tinsel & red garland ribbon across each tier
    const span = Math.round(tier.halfW * 0.84);
    for (let gx = -span; gx <= span; gx += 2) {
      const u = (gx + span) / Math.max(1, span * 2);
      const gy = Math.round(
        yTop + tier.h * 0.45 + Math.sin(u * Math.PI) * 7 + (ti % 2 === 0 ? u * 4 - 2 : 2 - u * 4),
      );
      px(ctx, GOLD_DARK, cx + gx, gy + 1, 2, 2);
      px(ctx, GOLD_MID, cx + gx, gy, 2, 2);
      if (gx % 4 === 0) px(ctx, GOLD_BRIGHT, cx + gx, gy, 1, 1);
    }

    // Jeweled Christmas ornaments & animated twinkling bulb coordinates per tier
    const ornCount = Math.max(3, 6 - Math.floor(ti * 0.65));
    for (let oi = 0; oi < ornCount; oi++) {
      const u = ornCount === 1 ? 0.5 : oi / (ornCount - 1);
      const ox = Math.round(cx - tier.halfW * 0.72 + u * tier.halfW * 1.44);
      const oy = Math.round(yTop + tier.h * 0.62 + ((oi + ti) % 2 === 0 ? -3 : 3));
      const col = BULB_PALETTE[(ti * 3 + oi) % BULB_PALETTE.length]!;
      const hexCol = `#${col.toString(16).padStart(6, '0')}`;
      px(ctx, INK, ox - 2, oy - 2, 5, 5);
      px(ctx, hexCol, ox - 1, oy - 1, 3, 3);
      px(ctx, '#ffffff', ox - 1, oy - 1, 1, 1);
      bulbs.push({ x: ox - cx, y: oy - H, color: col });
    }
  });

  // 3. Radiant Golden Bethlehem Star Topper at (cx, 15)
  const starY = 16;
  oval(ctx, 'rgba(254, 240, 138, 0.35)', cx, starY, 13, 13);
  // Vertical & horizontal spikes
  px(ctx, GOLD_DARK, cx - 2, starY - 12, 4, 24);
  px(ctx, GOLD_DARK, cx - 12, starY - 2, 24, 4);
  px(ctx, GOLD_MID, cx - 1, starY - 11, 2, 22);
  px(ctx, GOLD_MID, cx - 11, starY - 1, 22, 2);
  // Diagonal rays
  for (let d = -6; d <= 6; d++) {
    px(ctx, GOLD_MID, cx + d - 1, starY + d - 1, 2, 2);
    px(ctx, GOLD_MID, cx + d - 1, starY - d - 1, 2, 2);
  }
  // Bright star core
  px(ctx, GOLD_BRIGHT, cx - 4, starY - 4, 8, 8);
  px(ctx, '#ffffff', cx - 2, starY - 2, 4, 4);

  // 4. Festive Pile of 10 Colorful Wrapped Presents encircling the tree base!
  const gifts: [number, number, number, number, string, string, string][] = [
    [cx - 44, H - 22, 13, 11, RED_MID, RED_DARK, GOLD_BRIGHT],
    [cx - 30, H - 19, 12, 10, '#16a34a', '#14532d', '#fef08a'],
    [cx - 17, H - 17, 11, 9, '#2563eb', '#1e3a8a', '#f8fafc'],
    [cx - 5, H - 16, 13, 10, '#eab308', '#92400e', RED_MID],
    [cx + 10, H - 17, 11, 9, '#db2777', '#831843', '#fef08a'],
    [cx + 22, H - 20, 13, 11, '#0891b2', '#164e63', '#f8fafc'],
    [cx + 34, H - 23, 11, 10, RED_MID, RED_DARK, '#ffffff'],
    // Stacked upper presents
    [cx - 38, H - 30, 9, 8, '#f59e0b', '#92400e', '#ffffff'],
    [cx + 26, H - 29, 9, 8, '#16a34a', '#14532d', RED_BRIGHT],
    [cx - 10, H - 25, 10, 8, '#9333ea', '#581c87', GOLD_BRIGHT],
  ];
  for (const [gx, gy, gw, gh, body, dark, rib] of gifts) {
    drawMiniGift(ctx, gx, gy, gw, gh, body, dark, rib);
  }

  return {
    canvas: c,
    starOffset: { x: 0, y: starY - H },
    bulbs,
  };
}

/**
 * Festive Overhead North Plaza Welcome Archway (`"MERRY CHRISTMAS"`).
 * Players walk cleanly underneath the arch!
 */
export function paintChristmasArch(): HTMLCanvasElement {
  const W = 160;
  const H = 90;
  const [c, ctx] = makeCanvas(W, H);

  // Twin candy-cane wrapped columns on left (x=10..20) and right (x=W-20..W-10)
  for (const pxX of [10, W - 20]) {
    // Snow base mound
    oval(ctx, SNOW_SHADOW, pxX + 5, H - 4, 11, 5);
    oval(ctx, SNOW_BRIGHT, pxX + 5, H - 6, 9, 4);
    // Striped column
    px(ctx, INK, pxX - 1, 20, 12, H - 24);
    for (let y = 21; y < H - 5; y += 6) {
      const red = Math.floor(y / 6) % 2 === 0;
      px(ctx, red ? RED_MID : '#f8fafc', pxX, y, 10, 6);
      px(ctx, red ? RED_BRIGHT : '#ffffff', pxX + 1, y, 3, 6);
      px(ctx, red ? RED_DARK : '#cbd5e1', pxX + 7, y, 3, 6);
    }
    // Pine & gold capital wrap
    px(ctx, PINE_DARK, pxX - 3, 18, 16, 8);
    px(ctx, PINE_MID, pxX - 2, 19, 14, 6);
    px(ctx, GOLD_BRIGHT, pxX + 2, 20, 6, 3);
  }

  // Arched evergreen pine bough top beam
  for (let x = 8; x <= W - 8; x += 2) {
    const u = (x - 8) / (W - 16);
    const archY = Math.round(22 - Math.sin(u * Math.PI) * 14);
    px(ctx, PINE_DARK, x, archY - 3, 4, 13);
    px(ctx, PINE_MID, x, archY - 2, 3, 10);
    px(ctx, PINE_LIGHT, x, archY - 2, 2, 5);
    // Snow dusting on top of arch
    px(ctx, SNOW_MID, x, archY - 4, 3, 3);
    px(ctx, SNOW_BRIGHT, x, archY - 4, 2, 2);
    // Colorful bulbs along the lower lip of the arch
    if (x % 12 === 0) {
      const col = BULB_PALETTE[Math.floor(x / 12) % BULB_PALETTE.length]!;
      px(ctx, `#${col.toString(16).padStart(6, '0')}`, x, archY + 8, 3, 3);
      px(ctx, '#ffffff', x + 1, archY + 8, 1, 1);
    }
  }

  // Crimson & gold holiday banner plaque centered cleanly with generous margin
  const bx = 26;
  const by = 14;
  const bw = W - 52;
  const bh = 18;
  px(ctx, GOLD_DARK, bx - 1, by - 1, bw + 2, bh + 2);
  px(ctx, GOLD_MID, bx, by, bw, bh);
  px(ctx, RED_DARK, bx + 2, by + 2, bw - 4, bh - 4);
  px(ctx, RED_MID, bx + 3, by + 3, bw - 6, bh - 6);
  ctx.font = '800 8px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fef08a';
  ctx.fillText('★ MERRY CHRISTMAS ★', W / 2, by + bh / 2 + 0.5);

  // Twin side velvet bows placed cleanly on the arch pillars outside the banner text
  for (const rx of [16, W - 16]) {
    px(ctx, RED_DARK, rx - 5, 22, 10, 6);
    px(ctx, RED_MID, rx - 4, 23, 8, 4);
    px(ctx, GOLD_BRIGHT, rx - 1, 24, 2, 2);
    px(ctx, RED_MID, rx - 3, 28, 2, 6);
    px(ctx, RED_MID, rx + 1, 28, 2, 6);
  }

  return c;
}

/**
 * Adorable pixel-art Snowman (Variant 0: Top Hat Gentleman, Variant 1: Santa Hat Cheerful).
 */
export function paintSnowman(variant: 0 | 1): HTMLCanvasElement {
  const W = 40;
  const H = 54;
  const cx = 20;
  const [c, ctx] = makeCanvas(W, H);

  // Contact shadow
  oval(ctx, 'rgba(38, 52, 74, 0.28)', cx, H - 4, 14, 5);

  // Bottom snowball
  oval(ctx, SNOW_OUTLINE, cx, H - 14, 13, 11);
  oval(ctx, SNOW_SHADOW, cx, H - 14, 12, 10);
  oval(ctx, SNOW_MID, cx - 1, H - 15, 10, 9);
  oval(ctx, SNOW_BRIGHT, cx - 3, H - 17, 6, 5);

  // Twig arms
  px(ctx, '#5c3a21', cx - 17, H - 30, 8, 2);
  px(ctx, '#5c3a21', cx - 18, H - 33, 2, 4);
  px(ctx, '#5c3a21', cx + 9, H - 30, 8, 2);
  px(ctx, '#5c3a21', cx + 16, H - 33, 2, 4);

  // Middle torso snowball
  oval(ctx, SNOW_OUTLINE, cx, H - 27, 10, 9);
  oval(ctx, SNOW_SHADOW, cx, H - 27, 9, 8);
  oval(ctx, SNOW_MID, cx - 1, H - 28, 8, 7);
  oval(ctx, SNOW_BRIGHT, cx - 2, H - 30, 5, 4);

  // Coal buttons
  px(ctx, INK, cx - 1, H - 29, 2, 2);
  px(ctx, INK, cx - 1, H - 24, 2, 2);
  px(ctx, INK, cx - 1, H - 16, 2, 2);

  // Knitted scarf
  const scarfMain = variant === 0 ? '#16a34a' : RED_MID;
  const scarfStripe = variant === 0 ? RED_MID : GOLD_BRIGHT;
  px(ctx, INK, cx - 8, H - 35, 16, 5);
  px(ctx, scarfMain, cx - 7, H - 34, 14, 3);
  px(ctx, scarfStripe, cx - 4, H - 34, 2, 3);
  px(ctx, scarfStripe, cx + 2, H - 34, 2, 3);
  // Scarf fluttering tail
  px(ctx, INK, cx + 4, H - 32, 5, 10);
  px(ctx, scarfMain, cx + 5, H - 31, 3, 8);
  px(ctx, scarfStripe, cx + 5, H - 28, 3, 2);
  px(ctx, scarfStripe, cx + 5, H - 24, 3, 1);

  // Head snowball
  oval(ctx, SNOW_OUTLINE, cx, H - 40, 8, 7);
  oval(ctx, SNOW_SHADOW, cx, H - 40, 7, 6);
  oval(ctx, SNOW_MID, cx - 1, H - 41, 6, 5);
  oval(ctx, SNOW_BRIGHT, cx - 2, H - 42, 4, 3);

  // Eyes, rosy cheeks, carrot nose & smile
  px(ctx, INK, cx - 3, H - 42, 2, 2);
  px(ctx, INK, cx + 2, H - 42, 2, 2);
  px(ctx, '#fda4af', cx - 5, H - 39, 2, 2);
  px(ctx, '#fda4af', cx + 4, H - 39, 2, 2);
  // Carrot nose
  px(ctx, '#c2410c', cx, H - 40, 6, 2);
  px(ctx, '#fb923c', cx, H - 40, 5, 1);
  // Smile
  px(ctx, INK, cx - 3, H - 37, 1, 1);
  px(ctx, INK, cx - 1, H - 36, 3, 1);
  px(ctx, INK, cx + 2, H - 37, 1, 1);

  if (variant === 0) {
    // Classic gentleman top hat with crimson holly band
    px(ctx, '#1e293b', cx - 9, H - 47, 18, 3);
    px(ctx, '#334155', cx - 8, H - 47, 16, 1);
    px(ctx, '#1e293b', cx - 6, H - 54, 12, 8);
    px(ctx, '#475569', cx - 5, H - 53, 4, 6);
    px(ctx, RED_MID, cx - 6, H - 49, 12, 2);
    px(ctx, PINE_LIGHT, cx + 3, H - 50, 3, 2);
    px(ctx, RED_BRIGHT, cx + 4, H - 49, 2, 2);
  } else {
    // Cozy floppy Santa hat with white fur brim & pom-pom
    px(ctx, RED_DARK, cx - 7, H - 52, 14, 7);
    px(ctx, RED_MID, cx - 6, H - 51, 12, 5);
    px(ctx, RED_MID, cx + 4, H - 50, 5, 4);
    px(ctx, SNOW_BRIGHT, cx + 8, H - 48, 4, 4);
    px(ctx, SNOW_OUTLINE, cx - 8, H - 47, 16, 3);
    px(ctx, SNOW_BRIGHT, cx - 7, H - 47, 14, 2);
    // Mini candy cane in right hand
    px(ctx, RED_MID, cx + 15, H - 36, 3, 12);
    px(ctx, '#ffffff', cx + 15, H - 34, 3, 2);
    px(ctx, '#ffffff', cx + 15, H - 30, 3, 2);
    px(ctx, RED_MID, cx + 13, H - 38, 4, 3);
  }

  return c;
}

/**
 * Giant striped peppermint Candy Cane prop with holly bow.
 */
export function paintCandyCane(flip = false): HTMLCanvasElement {
  const W = 24;
  const H = 42;
  const [c, ctx] = makeCanvas(W, H);
  if (flip) {
    ctx.translate(W, 0);
    ctx.scale(-1, 1);
  }

  oval(ctx, 'rgba(38, 52, 74, 0.26)', 13, H - 3, 7, 3);
  // Vertical cane shaft
  px(ctx, INK, 10, 10, 7, H - 13);
  for (let y = 11; y < H - 4; y += 4) {
    const red = Math.floor(y / 4) % 2 === 0;
    px(ctx, red ? RED_MID : '#ffffff', 11, y, 5, 4);
    px(ctx, red ? RED_BRIGHT : '#f8fafc', 12, y, 2, 4);
  }
  // Curved top hook
  px(ctx, INK, 4, 4, 13, 8);
  px(ctx, '#ffffff', 5, 5, 11, 6);
  px(ctx, RED_MID, 6, 5, 3, 6);
  px(ctx, RED_MID, 12, 5, 3, 6);
  ctx.clearRect(8, 9, 3, 4);
  px(ctx, INK, 4, 9, 5, 6);
  px(ctx, RED_MID, 5, 10, 3, 4);

  // Festive green holly leaves & gold bow on shaft
  px(ctx, PINE_DARK, 7, 16, 13, 5);
  px(ctx, PINE_LIGHT, 8, 17, 11, 3);
  px(ctx, RED_MID, 11, 16, 5, 4);
  px(ctx, GOLD_BRIGHT, 13, 17, 2, 2);

  return c;
}

/**
 * Cozy stacked Gift Box Cluster prop.
 */
export function paintGiftCluster(variant: 0 | 1): HTMLCanvasElement {
  const W = 44;
  const H = 30;
  const [c, ctx] = makeCanvas(W, H);
  oval(ctx, 'rgba(38, 52, 74, 0.26)', 22, H - 4, 19, 5);
  if (variant === 0) {
    drawMiniGift(ctx, 5, 11, 15, 14, RED_MID, RED_DARK, GOLD_BRIGHT);
    drawMiniGift(ctx, 22, 13, 15, 12, '#16a34a', '#14532d', '#fef08a');
    drawMiniGift(ctx, 14, 4, 12, 11, '#2563eb', '#1e3a8a', '#ffffff');
  } else {
    drawMiniGift(ctx, 6, 12, 16, 13, '#eab308', '#92400e', RED_MID);
    drawMiniGift(ctx, 23, 11, 14, 14, '#db2777', '#831843', '#fef08a');
    drawMiniGift(ctx, 16, 5, 11, 10, '#0891b2', '#164e63', GOLD_BRIGHT);
  }
  return c;
}

/**
 * Festive evergreen & crimson bow collar wrapped around streetlamps.
 */
export function paintLamppostBow(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(24, 24);
  px(ctx, PINE_DARK, 4, 6, 16, 7);
  px(ctx, PINE_MID, 5, 7, 14, 5);
  px(ctx, PINE_LIGHT, 6, 7, 10, 3);
  px(ctx, RED_DARK, 6, 5, 12, 6);
  px(ctx, RED_MID, 7, 6, 10, 4);
  px(ctx, GOLD_BRIGHT, 11, 7, 2, 2);
  // Ribbon tails & brass jingle bells
  px(ctx, RED_MID, 8, 11, 2, 7);
  px(ctx, RED_MID, 14, 11, 2, 7);
  px(ctx, GOLD_DARK, 9, 13, 3, 4);
  px(ctx, GOLD_BRIGHT, 10, 14, 2, 2);
  px(ctx, GOLD_DARK, 12, 14, 3, 4);
  px(ctx, GOLD_BRIGHT, 13, 15, 2, 2);
  return c;
}

/**
 * Luminous Golden Reindeer Ornament Sculpture for the Plaza Holiday Photo Corner.
 */
export function paintReindeerSculpture(): HTMLCanvasElement {
  const W = 54;
  const H = 48;
  const [c, ctx] = makeCanvas(W, H);
  oval(ctx, 'rgba(38, 52, 74, 0.25)', 27, H - 5, 20, 6);
  // Snow mound base
  oval(ctx, SNOW_SHADOW, 27, H - 7, 18, 5);
  oval(ctx, SNOW_BRIGHT, 26, H - 8, 15, 4);

  // Golden illuminated reindeer silhouette (facing left toward tree)
  // Legs
  px(ctx, GOLD_DARK, 16, 28, 3, 13);
  px(ctx, GOLD_MID, 17, 28, 2, 12);
  px(ctx, GOLD_DARK, 22, 29, 3, 12);
  px(ctx, GOLD_BRIGHT, 23, 29, 1, 11);
  px(ctx, GOLD_DARK, 33, 28, 3, 13);
  px(ctx, GOLD_MID, 34, 28, 2, 12);
  px(ctx, GOLD_DARK, 38, 29, 3, 11);
  px(ctx, GOLD_BRIGHT, 39, 29, 1, 10);

  // Torso
  oval(ctx, GOLD_DARK, 28, 25, 13, 6);
  oval(ctx, GOLD_MID, 28, 24, 12, 5);
  oval(ctx, GOLD_BRIGHT, 27, 23, 9, 3);
  // Fluffy tail
  px(ctx, GOLD_BRIGHT, 40, 21, 4, 3);
  // Neck & proud head
  px(ctx, GOLD_DARK, 14, 12, 8, 13);
  px(ctx, GOLD_MID, 15, 13, 6, 11);
  px(ctx, GOLD_BRIGHT, 16, 13, 3, 9);
  oval(ctx, GOLD_DARK, 14, 13, 6, 4);
  oval(ctx, GOLD_MID, 14, 12, 5, 3);
  oval(ctx, GOLD_BRIGHT, 13, 11, 3, 2);
  // Glowing red Rudolph nose!
  px(ctx, RED_MID, 7, 12, 3, 3);
  px(ctx, '#ffffff', 8, 12, 1, 1);
  // Branched golden antlers
  px(ctx, GOLD_BRIGHT, 16, 4, 2, 8);
  px(ctx, GOLD_BRIGHT, 13, 6, 4, 2);
  px(ctx, GOLD_BRIGHT, 18, 5, 4, 2);
  px(ctx, GOLD_BRIGHT, 20, 3, 2, 6);
  // Crimson festive neck ribbon bow
  px(ctx, RED_DARK, 13, 20, 9, 4);
  px(ctx, RED_MID, 14, 21, 7, 2);
  px(ctx, RED_MID, 14, 23, 2, 5);
  px(ctx, RED_MID, 18, 23, 2, 4);

  return c;
}

/**
 * Cute Parachute Gift Box dropped by Santa Claus from the sky (3 color variants).
 */
export function paintParachuteGift(variant: 0 | 1 | 2): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(28, 38);
  const domeCols: [string, string][] = [
    [RED_MID, '#ffffff'],
    ['#16a34a', '#fef08a'],
    ['#0284c7', '#ffffff'],
  ];
  const [c1, c2] = domeCols[variant]!;
  // Parachute canopy
  oval(ctx, INK, 14, 11, 12, 9);
  oval(ctx, c1, 14, 11, 11, 8);
  px(ctx, c2, 11, 3, 6, 10);
  px(ctx, c2, 5, 7, 3, 6);
  px(ctx, c2, 20, 7, 3, 6);
  // Clear bottom half of canopy into clean dome arch
  ctx.clearRect(0, 13, 28, 12);
  // Scalloped canopy rim
  px(ctx, INK, 3, 12, 22, 2);
  // Delicate golden rigging cords
  ctx.strokeStyle = 'rgba(254, 240, 138, 0.85)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(5, 13);
  ctx.lineTo(11, 24);
  ctx.moveTo(14, 13);
  ctx.lineTo(14, 24);
  ctx.moveTo(23, 13);
  ctx.lineTo(17, 24);
  ctx.stroke();

  // Hanging wrapped gift box
  const boxCols: [string, string, string][] = [
    [RED_MID, RED_DARK, GOLD_BRIGHT],
    ['#eab308', '#92400e', RED_MID],
    ['#2563eb', '#1e3a8a', '#fef08a'],
  ];
  const [body, dark, rib] = boxCols[variant]!;
  drawMiniGift(ctx, 8, 24, 12, 11, body, dark, rib);
  return c;
}

/**
 * SHOWSTOPPER HERO ASSET: Santa Claus Riding His Carved Red-Gold Sleigh Pulled by 4 Galloping Reindeer
 * (Led by Glowing Red-Nosed Rudolph!) — 4 crisp 2x pixel-art animation frames (260×80 px each).
 * Faces EAST (+X); Phaser flips cleanly with `setFlipX(true)` when flying WEST.
 */
export function paintSantaSleighFrame(frame: 0 | 1 | 2 | 3): HTMLCanvasElement {
  const LW = 130;
  const LH = 40;
  const [raw, ctx] = makeCanvas(LW, LH);

  // Subtle vertical buoyancy bob per frame
  const bob = frame === 1 ? -1 : frame === 3 ? 1 : 0;

  // Helper to paint one dynamic galloping reindeer at logical (rx, ry)
  const drawReindeer = (rx: number, ry: number, phase: number, isRudolph: boolean, backRow: boolean) => {
    const f = (frame + phase) % 4;
    const leapY = f === 1 ? -2 : f === 2 ? -1 : f === 3 ? 0 : 1;
    const y = ry + leapY;
    const coatDark = backRow ? '#4b2814' : '#5e3016';
    const coatMid = backRow ? '#7c4523' : '#9c562c';
    const coatHi = backRow ? '#9e6238' : '#c47c48';
    const belly = backRow ? '#d4b48c' : '#f3dfc1';

    // Galloping leg poses (front & hind legs extend/tuck smoothly!)
    const frontExtend = f === 0 ? 4 : f === 1 ? 6 : f === 2 ? 2 : -1;
    const hindExtend = f === 0 ? -4 : f === 1 ? -6 : f === 2 ? -2 : 1;

    // Hind legs
    px(ctx, coatDark, rx + 1 + Math.round(hindExtend * 0.5), y + 9, 2, 5);
    px(ctx, '#29170b', rx + Math.round(hindExtend * 0.7), y + 13, 3, 2);
    px(ctx, coatMid, rx + 4 + Math.round(hindExtend * 0.35), y + 9, 2, 5);
    // Front legs
    px(ctx, coatDark, rx + 11 + Math.round(frontExtend * 0.5), y + 8, 2, 5);
    px(ctx, '#29170b', rx + 12 + Math.round(frontExtend * 0.7), y + 12, 3, 2);
    px(ctx, coatMid, rx + 9 + Math.round(frontExtend * 0.3), y + 9, 2, 4);

    // Body torso
    px(ctx, '#331a0c', rx + 1, y + 4, 14, 7);
    px(ctx, coatMid, rx + 2, y + 5, 12, 5);
    px(ctx, coatHi, rx + 3, y + 5, 10, 2);
    px(ctx, belly, rx + 4, y + 9, 7, 1);

    // Cute white bobtail
    px(ctx, '#fffbeb', rx, y + 4, 2, 2);

    // Red-and-gold festive bell saddle & collar
    px(ctx, RED_MID, rx + 5, y + 5, 5, 4);
    px(ctx, GOLD_BRIGHT, rx + 6, y + 6, 1, 1);
    px(ctx, GOLD_BRIGHT, rx + 8, y + 6, 1, 1);
    px(ctx, RED_MID, rx + 12, y + 4, 3, 4);
    px(ctx, GOLD_BRIGHT, rx + 13, y + 7, 2, 2);

    // Proud raised neck & head
    px(ctx, coatDark, rx + 12, y, 5, 6);
    px(ctx, coatMid, rx + 13, y + 1, 4, 4);
    px(ctx, coatMid, rx + 14, y - 1, 6, 4);
    px(ctx, coatHi, rx + 15, y - 1, 4, 2);
    // Eye & ear
    px(ctx, '#1e1b18', rx + 17, y, 1, 1);
    px(ctx, coatDark, rx + 13, y - 2, 2, 2);

    // Branched golden antlers
    px(ctx, '#d9a45b', rx + 14, y - 5, 1, 4);
    px(ctx, '#f5d08a', rx + 13, y - 6, 2, 2);
    px(ctx, '#f5d08a', rx + 15, y - 4, 3, 1);
    px(ctx, '#fde68a', rx + 16, y - 6, 1, 3);

    // Nose (Rudolph shines bright glowing crimson!)
    if (isRudolph) {
      px(ctx, 'rgba(239, 68, 68, 0.45)', rx + 19, y - 1, 4, 4);
      px(ctx, '#ff1e38', rx + 20, y, 2, 2);
      px(ctx, '#ffffff', rx + 20, y, 1, 1);
    } else {
      px(ctx, '#29170b', rx + 20, y + 1, 1, 1);
    }
  };

  // 1. Back-row pair of reindeer (slightly higher & deeper for 2x2 flying depth!)
  drawReindeer(68, 12, 2, false, true);
  drawReindeer(96, 10, 0, false, true);

  // 2. Shimmering golden reins connecting sleigh to the reindeer team
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(41, 19 + bob);
  ctx.quadraticCurveTo(60, 23 + bob, 83, 18);
  ctx.moveTo(41, 19 + bob);
  ctx.quadraticCurveTo(75, 25 + bob, 112, 16);
  ctx.stroke();

  // 3. Front-row reindeer pair — led by iconic RUDOLPH at front!
  drawReindeer(74, 18, 1, false, false);
  drawReindeer(104, 16, 3, true, false);

  // 4. Ornate Carved Royal-Crimson & Gold Sleigh + Overflowing Gift Sack + Jolly Santa Claus!
  const sx = 6;
  const sy = 15 + bob;

  // Overflowing festive sack of gifts at the back of the sleigh
  oval(ctx, '#6b3e24', sx + 10, sy + 5, 8, 7);
  oval(ctx, '#9a5b32', sx + 10, sy + 4, 7, 6);
  oval(ctx, '#be7a47', sx + 9, sy + 2, 5, 4);
  // Colorful presents & candy cane peeking out of the sack!
  px(ctx, '#16a34a', sx + 5, sy - 4, 6, 6);
  px(ctx, GOLD_BRIGHT, sx + 7, sy - 4, 2, 6);
  px(ctx, '#2563eb', sx + 11, sy - 5, 6, 6);
  px(ctx, '#ffffff', sx + 13, sy - 5, 2, 6);
  px(ctx, '#eab308', sx + 8, sy - 2, 5, 5);
  px(ctx, RED_MID, sx + 10, sy - 2, 1, 5);
  // Mini peppermint candy cane sticking up
  px(ctx, '#ffffff', sx + 4, sy - 6, 2, 6);
  px(ctx, RED_MID, sx + 4, sy - 6, 2, 2);
  px(ctx, RED_MID, sx + 4, sy - 2, 2, 2);

  // Jolly Santa Claus (`Ông Già Noel`) seated prominently!
  const santaX = sx + 23;
  const santaY = sy - 7;
  // Fluffy white fur trim & red winter coat torso
  px(ctx, RED_DARK, santaX - 2, santaY + 7, 13, 10);
  px(ctx, RED_MID, santaX - 1, santaY + 8, 11, 8);
  px(ctx, RED_BRIGHT, santaX, santaY + 8, 5, 6);
  // Wide black leather belt with golden buckle
  px(ctx, '#1e293b', santaX - 1, santaY + 13, 11, 2);
  px(ctx, GOLD_BRIGHT, santaX + 4, santaY + 13, 3, 2);
  // White vertical fur trim
  px(ctx, '#ffffff', santaX + 4, santaY + 8, 2, 5);

  // Waving left arm (animated cheerfully across the 4 frames!)
  const waveOffset = frame === 1 || frame === 2 ? -2 : 0;
  px(ctx, RED_MID, santaX - 3, santaY + 6 + waveOffset, 4, 5);
  px(ctx, '#ffffff', santaX - 4, santaY + 5 + waveOffset, 3, 2);
  px(ctx, '#1e293b', santaX - 4, santaY + 3 + waveOffset, 3, 3); // cozy black mitten waving!
  // Right arm holding golden reins forward
  px(ctx, RED_MID, santaX + 9, santaY + 9, 5, 3);
  px(ctx, '#ffffff', santaX + 12, santaY + 9, 2, 3);
  px(ctx, '#1e293b', santaX + 14, santaY + 9, 2, 3);

  // Santa's rosy cheerful face & glorious billowing white beard
  px(ctx, '#fed7aa', santaX + 2, santaY + 2, 7, 6);
  px(ctx, '#fb7185', santaX + 6, santaY + 4, 2, 2); // rosy cheek!
  px(ctx, '#1e293b', santaX + 7, santaY + 3, 1, 1); // sparkling eye
  // Billowing snow-white beard & mustache (flutters slightly in flight wind!)
  const beardFlutter = frame % 2 === 0 ? 0 : 1;
  px(ctx, '#e2e8f0', santaX + 1 - beardFlutter, santaY + 6, 9, 5);
  px(ctx, '#ffffff', santaX + 2, santaY + 5, 8, 5);
  px(ctx, '#ffffff', santaX + 4, santaY + 9, 5, 3);

  // Iconic floppy Santa hat with white fur brim & bouncing pom-pom
  px(ctx, RED_DARK, santaX, santaY - 3, 10, 5);
  px(ctx, RED_MID, santaX + 1, santaY - 2, 8, 4);
  px(ctx, RED_MID, santaX - 3, santaY - 1 + (frame % 2), 5, 3);
  px(ctx, '#ffffff', santaX - 5, santaY + (frame % 2), 3, 3); // bouncing pom-pom!
  px(ctx, '#e2e8f0', santaX, santaY + 1, 10, 2);
  px(ctx, '#ffffff', santaX + 1, santaY + 1, 8, 2);

  // Carved Royal-Crimson Sleigh Hull (drawn in front of Santa's legs)
  px(ctx, RED_DARK, sx + 4, sy + 7, 38, 10);
  px(ctx, RED_MID, sx + 5, sy + 8, 35, 8);
  // Swept graceful front prow & raised backrest curve
  px(ctx, RED_DARK, sx + 2, sy + 2, 6, 9);
  px(ctx, RED_MID, sx + 3, sy + 3, 4, 8);
  px(ctx, RED_DARK, sx + 38, sy + 4, 7, 11);
  px(ctx, RED_MID, sx + 39, sy + 5, 5, 9);
  px(ctx, RED_BRIGHT, sx + 40, sy + 5, 2, 5);

  // Ornate burnished gold trim, filigree rail & festive holly emblem on sleigh side
  px(ctx, GOLD_MID, sx + 3, sy + 7, 39, 2);
  px(ctx, GOLD_BRIGHT, sx + 4, sy + 7, 36, 1);
  px(ctx, GOLD_MID, sx + 6, sy + 15, 34, 2);
  px(ctx, GOLD_BRIGHT, sx + 16, sy + 11, 12, 2);
  px(ctx, GOLD_BRIGHT, sx + 20, sy + 10, 4, 4);
  px(ctx, PINE_LIGHT, sx + 30, sy + 10, 4, 3);
  px(ctx, RED_BRIGHT, sx + 32, sy + 11, 2, 2);

  // Sweeping Golden Sleigh Runners & Struts
  px(ctx, GOLD_DARK, sx + 12, sy + 16, 2, 5);
  px(ctx, GOLD_DARK, sx + 32, sy + 16, 2, 5);
  px(ctx, GOLD_MID, sx + 13, sy + 16, 1, 5);
  px(ctx, GOLD_MID, sx + 33, sy + 16, 1, 5);
  // Main runner bar with elegant upturned scroll front
  px(ctx, GOLD_DARK, sx + 4, sy + 20, 44, 3);
  px(ctx, GOLD_MID, sx + 5, sy + 20, 42, 2);
  px(ctx, GOLD_BRIGHT, sx + 6, sy + 20, 38, 1);
  px(ctx, GOLD_MID, sx + 46, sy + 17, 4, 4);
  px(ctx, GOLD_BRIGHT, sx + 47, sy + 16, 3, 2);
  px(ctx, GOLD_MID, sx + 44, sy + 15, 3, 2);

  // Scale up cleanly 2× with nearest-neighbor pixel precision (260×80 px!)
  const [out, outCtx] = makeCanvas(LW * 2, LH * 2);
  outCtx.imageSmoothingEnabled = false;
  outCtx.drawImage(raw, 0, 0, LW * 2, LH * 2);
  return out;
}
