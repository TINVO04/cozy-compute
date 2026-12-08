import { TILE, RIVER_BRIDGE } from '@cozy/game-data';

export const OCEAN_COLS = 48;
export const OCEAN_ROWS = 32;
export const OCEAN_WIDTH = OCEAN_COLS * TILE; // 1536
export const OCEAN_HEIGHT = OCEAN_ROWS * TILE; // 1024

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  c.getContext('2d')!.imageSmoothingEnabled = false;
  return c;
}

function hash01(seed: number): number {
  let n = Math.imul((seed | 0) ^ ((seed | 0) >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function drawStoneEmbankment(ctx: CanvasRenderingContext2D, topY: number, isNorth: boolean): void {
  const height = 10;
  // Wet mortar base & shadow along water edge
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, topY, OCEAN_WIDTH, height);

  // Varied river-granite masonry blocks (kè đá sông Đồng Nai)
  let x = 0;
  let blockIdx = isNorth ? 100 : 900;
  while (x < OCEAN_WIDTH) {
    const bw = 16 + Math.floor(hash01(blockIdx++) * 14);
    const tone = hash01(blockIdx * 7);
    const bodyCol = tone < 0.3 ? '#64748b' : tone < 0.65 ? '#758596' : '#8595a3';
    const capCol = tone < 0.45 ? '#b4c0ca' : '#cbd5e1';

    ctx.fillStyle = bodyCol;
    ctx.fillRect(x + 1, topY + 1, bw - 2, height - 2);

    // Sunlit stone capstone lip on landward side
    ctx.fillStyle = capCol;
    ctx.fillRect(x + 1, isNorth ? topY + 1 : topY + height - 3, bw - 2, 2);

    // Dark wet granite course facing the river
    ctx.fillStyle = '#475569';
    ctx.fillRect(x + 1, isNorth ? topY + height - 3 : topY + 1, bw - 2, 2);

    // Occasional mossy river crevice patch
    if (hash01(blockIdx * 13) > 0.68) {
      ctx.fillStyle = '#2d6a4f';
      ctx.fillRect(x + 2, isNorth ? topY + 3 : topY + 4, Math.min(7, bw - 4), 2);
      ctx.fillStyle = '#40916c';
      ctx.fillRect(x + 3, isNorth ? topY + 2 : topY + 5, Math.min(4, bw - 6), 1);
    }

    x += bw;
  }

  // Soft dark water-edge shadow line right where granite meets the river
  ctx.fillStyle = 'rgba(8, 38, 36, 0.42)';
  ctx.fillRect(0, isNorth ? topY + height : topY - 2, OCEAN_WIDTH, 2);
}

function drawRiverbankFoliage(
  ctx: CanvasRenderingContext2D,
  isNorth: boolean,
  pierCenters: readonly number[],
): void {
  const bankTop = isNorth ? 0 : 992;
  const bankH = 32;
  const stoneY = isNorth ? 21 : 993;

  // 1. Rich moss & meadow base (replaces flat green checkerboard)
  const grassGrad = ctx.createLinearGradient(0, bankTop, 0, bankTop + bankH);
  if (isNorth) {
    grassGrad.addColorStop(0, '#14452f');
    grassGrad.addColorStop(0.55, '#1e643e');
    grassGrad.addColorStop(1, '#2d7a49');
  } else {
    grassGrad.addColorStop(0, '#2d7a49');
    grassGrad.addColorStop(0.45, '#1e643e');
    grassGrad.addColorStop(1, '#14452f');
  }
  ctx.fillStyle = grassGrad;
  ctx.fillRect(0, bankTop, OCEAN_WIDTH, bankH);

  // 2. Organic clustered riverbank shrubs & dappled meadow patches
  const shrubCount = 96;
  for (let i = 0; i < shrubCount; i++) {
    const seed = (isNorth ? 2000 : 5000) + i * 17;
    const sx = hash01(seed) * OCEAN_WIDTH;
    const sy = isNorth ? 3 + hash01(seed + 1) * 16 : 1004 + hash01(seed + 1) * 17;
    const rx = 10 + hash01(seed + 2) * 14;
    const ry = 5 + hash01(seed + 3) * 6;

    // Ground shadow
    ctx.fillStyle = 'rgba(9, 44, 28, 0.45)';
    ctx.beginPath();
    ctx.ellipse(sx + 1, sy + 2, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Mid foliage canopy
    ctx.fillStyle = i % 3 === 0 ? '#1b5e39' : i % 3 === 1 ? '#267847' : '#2f854f';
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx * 0.92, ry * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sunlit crown highlights
    ctx.fillStyle = i % 2 === 0 ? '#4ca65f' : '#65b76b';
    ctx.beginPath();
    ctx.ellipse(sx - rx * 0.2, sy - ry * 0.25, rx * 0.48, ry * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tiny wild riverbank blossoms
    if (hash01(seed + 5) > 0.78) {
      ctx.fillStyle = i % 2 === 0 ? '#fef08a' : '#fbcfe8';
      ctx.fillRect(Math.round(sx + 2), Math.round(sy - 1), 2, 2);
    }
  }

  // 3. Authentic Đồng Nai granite stone embankment
  drawStoneEmbankment(ctx, stoneY, isNorth);

  // Helper to keep piers crisp and uncluttered by dense reeds/palms
  const nearPier = (x: number, pad = 42) => pierCenters.some((pc) => Math.abs(x - pc) < pad);

  // 4. Lush riverside reed & cattail tufts (cỏ lau & bồn bồn) strictly within non-navigable edge
  for (let rx = 14; rx < OCEAN_WIDTH - 14; rx += 22) {
    const seed = (isNorth ? 7000 : 9000) + rx * 3;
    if (nearPier(rx, 40) || hash01(seed) < 0.34) continue;
    const baseY = isNorth ? 29 : 995;
    const dir = isNorth ? -1 : 1;
    const blades = 4 + Math.floor(hash01(seed + 1) * 4);

    for (let b = 0; b < blades; b++) {
      const bx = rx + (b - blades / 2) * 3.2 + (hash01(seed + b * 5) - 0.5) * 2;
      const lean = (hash01(seed + b * 9) - 0.5) * 7;
      const bh = 8 + hash01(seed + b * 11) * 7;
      ctx.strokeStyle = b % 2 === 0 ? '#14532d' : '#22c55e';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(bx, baseY);
      ctx.quadraticCurveTo(bx + lean * 0.4, baseY + dir * bh * 0.55, bx + lean, baseY + dir * bh);
      ctx.stroke();

      // Brown cattail head on select reeds
      if (b === 1 && hash01(seed + 19) > 0.52) {
        ctx.fillStyle = '#78350f';
        ctx.fillRect(Math.round(bx + lean - 1), Math.round(baseY + dir * bh - (isNorth ? 0 : 4)), 2.5, 4.5);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(Math.round(bx + lean - 0.5), Math.round(baseY + dir * bh - (isNorth ? 0 : 3)), 1, 2.5);
      }
    }
  }

  // 5. Overhanging weeping willow garlands & tropical palm fronds (tucked strictly inside y < 32 / y > 992)
  for (let fx = 52; fx < OCEAN_WIDTH - 40; fx += 92) {
    const seed = (isNorth ? 11000 : 14000) + fx;
    if (nearPier(fx, 48) || hash01(seed) < 0.25) continue;
    const isPalm = hash01(seed + 3) > 0.48;

    if (isPalm) {
      // Tropical coconut palm frond fan arching from bank edge
      const originY = isNorth ? 2 : 1022;
      const dir = isNorth ? 1 : -1;
      for (let f = -2; f <= 2; f++) {
        const angle = f * 0.36;
        const tipX = fx + Math.sin(angle) * 26;
        const tipY = originY + dir * (16 + Math.cos(angle) * 10);

        ctx.strokeStyle = 'rgba(6, 42, 26, 0.45)';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(fx, originY + dir * 2);
        ctx.quadraticCurveTo(fx + Math.sin(angle) * 14, originY + dir * 10, tipX, tipY + dir * 1.5);
        ctx.stroke();

        ctx.strokeStyle = f % 2 === 0 ? '#15803d' : '#22c55e';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(fx, originY);
        ctx.quadraticCurveTo(fx + Math.sin(angle) * 14, originY + dir * 8, tipX, tipY);
        ctx.stroke();

        ctx.strokeStyle = '#86efac';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(fx, originY);
        ctx.quadraticCurveTo(fx + Math.sin(angle) * 12, originY + dir * 7, tipX - f * 1.2, tipY - dir * 2);
        ctx.stroke();
      }
    } else {
      // Draped weeping willow canopy strands
      const crownY = isNorth ? 4 : 1020;
      const dir = isNorth ? 1 : -1;
      ctx.fillStyle = '#14532d';
      ctx.beginPath();
      ctx.ellipse(fx, crownY, 20, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      for (let s = -14; s <= 14; s += 4) {
        const len = 14 + hash01(seed + s * 7) * 10;
        const sway = Math.sin((fx + s) * 0.1) * 3;
        ctx.strokeStyle = s % 8 === 0 ? '#4ade80' : '#16a34a';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(fx + s, crownY);
        ctx.quadraticCurveTo(
          fx + s + sway,
          crownY + dir * len * 0.6,
          fx + s + sway * 1.4,
          crownY + dir * len,
        );
        ctx.stroke();
      }
    }
  }
}

function drawWoodenFishingPier(ctx: CanvasRenderingContext2D, cx: number, isNorth: boolean): void {
  const pierW = 62;
  const x0 = Math.round(cx - pierW / 2);
  // Strictly inside non-navigable top (y < 32) and bottom (y > 992) bank strips!
  const y0 = isNorth ? 8 : 993;
  const pierH = 23; // north: 8..31 (<32); south: 993..1016 (>992)

  // Drop shadow on embankment & bank foliage
  ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
  ctx.fillRect(x0 - 2, isNorth ? y0 + 2 : y0 - 1, pierW + 4, pierH);

  // Supporting timber stringers
  ctx.fillStyle = '#451a03';
  ctx.fillRect(x0, y0, pierW, pierH);

  // Horizontal weathered teak planks
  for (let py = y0 + 1; py < y0 + pierH - 1; py += 4) {
    const shade = (py / 4) % 2 === 0 ? '#92400e' : '#a15318';
    ctx.fillStyle = shade;
    ctx.fillRect(x0 + 2, py, pierW - 4, 3);
    ctx.fillStyle = '#ca8a34';
    ctx.fillRect(x0 + 3, py, pierW - 6, 1);
    // Plank nail dots
    ctx.fillStyle = '#3b1804';
    ctx.fillRect(x0 + 6, py + 1, 1, 1);
    ctx.fillRect(x0 + pierW - 7, py + 1, 1, 1);
  }

  // Timber mooring bollards at the river-facing corners
  const tipY = isNorth ? y0 + pierH - 4 : y0 + 1;
  for (const bx of [x0 + 2, x0 + pierW - 7]) {
    ctx.fillStyle = '#291003';
    ctx.fillRect(bx, tipY, 5, 4);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(bx + 1, tipY + 1, 3, 2);
  }

  // Coiled fishing rope accent on opposite corner
  const ropeX = x0 + 12;
  const ropeY = isNorth ? y0 + 14 : y0 + 9;
  ctx.strokeStyle = '#e7c89b';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(ropeX, ropeY, 3.2, 0, Math.PI * 2);
  ctx.stroke();

  // Cozy riverside wooden lantern post on right side of jetty
  const postX = x0 + pierW - 11;
  const postBaseY = isNorth ? y0 + 18 : y0 + 14;
  const lanternY = isNorth ? y0 + 8 : y0 + 4;

  // Soft warm amber glow halo around paper lantern
  const halo = ctx.createRadialGradient(postX + 1, lanternY + 2, 1, postX + 1, lanternY + 2, 11);
  halo.addColorStop(0, 'rgba(254, 240, 138, 0.72)');
  halo.addColorStop(0.55, 'rgba(245, 158, 11, 0.28)');
  halo.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(postX + 1, lanternY + 2, 11, 0, Math.PI * 2);
  ctx.fill();

  // Post shaft & crossarm
  ctx.fillStyle = '#451a03';
  ctx.fillRect(postX, lanternY, 2, Math.max(8, postBaseY - lanternY));
  ctx.fillStyle = '#78350f';
  ctx.fillRect(postX - 3, lanternY, 6, 2);
  // Warm glowing lantern housing
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(postX - 3, lanternY + 2, 5, 5);
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(postX - 2, lanternY + 3, 3, 3);
  // Little dark roof cap
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(postX - 4, lanternY + 1, 7, 1);

  // Soft waterline ripple hugging the river-facing timber edge
  const waterEdgeY = isNorth ? 33 : 991;
  ctx.strokeStyle = 'rgba(209, 250, 229, 0.28)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x0 + 4, waterEdgeY);
  ctx.quadraticCurveTo(cx, waterEdgeY + (isNorth ? 2.5 : -2.5), x0 + pierW - 4, waterEdgeY);
  ctx.stroke();
}

function drawLotusAndHyacinthRafts(ctx: CanvasRenderingContext2D): void {
  const rafts = [
    // Northern river eddy clusters (varied sizes, keeping boat lanes & center channel clear)
    { x: 108, y: 76, count: 9, spreadX: 54, spreadY: 34, hasLotus: true },
    { x: 325, y: 112, count: 6, spreadX: 38, spreadY: 26, hasLotus: false },
    { x: 520, y: 84, count: 12, spreadX: 68, spreadY: 40, hasLotus: true },
    { x: 895, y: 92, count: 10, spreadX: 58, spreadY: 36, hasLotus: true },
    { x: 1110, y: 118, count: 7, spreadX: 44, spreadY: 28, hasLotus: false },
    { x: 1365, y: 88, count: 11, spreadX: 62, spreadY: 38, hasLotus: true },
    // Southern river eddy clusters
    { x: 155, y: 924, count: 11, spreadX: 62, spreadY: 38, hasLotus: true },
    { x: 390, y: 944, count: 7, spreadX: 42, spreadY: 26, hasLotus: false },
    { x: 615, y: 928, count: 13, spreadX: 72, spreadY: 42, hasLotus: true },
    { x: 960, y: 922, count: 10, spreadX: 60, spreadY: 34, hasLotus: true },
    { x: 1185, y: 946, count: 6, spreadX: 40, spreadY: 26, hasLotus: false },
    { x: 1410, y: 926, count: 11, spreadX: 60, spreadY: 38, hasLotus: true },
  ];

  for (let rIdx = 0; rIdx < rafts.length; rIdx++) {
    const cl = rafts[rIdx]!;
    for (let i = 0; i < cl.count; i++) {
      const seed = 20000 + rIdx * 97 + i * 29;
      const hx = cl.x + (hash01(seed) - 0.5) * cl.spreadX;
      const hy = cl.y + (hash01(seed + 1) - 0.5) * cl.spreadY;
      const scale = 0.72 + hash01(seed + 2) * 0.68;
      const rot = hash01(seed + 3) * Math.PI * 2;
      const isLilyPad = i % 2 === 0;

      // Soft underwater shadow
      ctx.fillStyle = 'rgba(7, 41, 37, 0.36)';
      ctx.beginPath();
      ctx.ellipse(hx + 1.5, hy + 2.5, 8.5 * scale, 5.8 * scale, rot, 0, Math.PI * 2);
      ctx.fill();

      if (isLilyPad) {
        // Notched tropical lily pad with radial vein accent
        const notch = 0.42;
        ctx.fillStyle = '#14532d';
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.arc(hx, hy, 8.2 * scale, rot + notch, rot + Math.PI * 2 - notch);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = i % 4 === 0 ? '#15803d' : '#1e7e46';
        ctx.beginPath();
        ctx.moveTo(hx - 0.5, hy - 0.5);
        ctx.arc(hx - 0.5, hy - 0.5, 6.8 * scale, rot + notch, rot + Math.PI * 2 - notch);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#4ade80';
        ctx.beginPath();
        ctx.ellipse(hx - 1.8 * scale, hy - 1.8 * scale, 2.8 * scale, 1.4 * scale, rot, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Bulbous water-hyacinth leaf cluster
        ctx.fillStyle = '#14532d';
        ctx.beginPath();
        ctx.ellipse(hx, hy, 7.5 * scale, 5.2 * scale, rot, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#16a34a';
        ctx.beginPath();
        ctx.ellipse(hx - 1, hy - 1, 5.4 * scale, 3.6 * scale, rot, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#86efac';
        ctx.beginPath();
        ctx.ellipse(hx - 2, hy - 1.5, 2.2 * scale, 1.2 * scale, rot, 0, Math.PI * 2);
        ctx.fill();
      }

      // Delicate pink lotus blossoms (hoa sen hồng) on select lily pads
      if (cl.hasLotus && isLilyPad && i % 4 === 0) {
        ctx.fillStyle = '#db2777';
        for (let p = 0; p < 5; p++) {
          const pa = (p / 5) * Math.PI * 2 + rot;
          ctx.beginPath();
          ctx.ellipse(
            hx + Math.cos(pa) * 3.1 * scale,
            hy - 1.5 + Math.sin(pa) * 2.1 * scale,
            2.6 * scale,
            1.4 * scale,
            pa,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
        ctx.fillStyle = '#fbcfe8';
        for (let p = 0; p < 4; p++) {
          const pa = (p / 4) * Math.PI * 2 + 0.4;
          ctx.beginPath();
          ctx.ellipse(
            hx + Math.cos(pa) * 1.8 * scale,
            hy - 1.8 + Math.sin(pa) * 1.2 * scale,
            1.8 * scale,
            1.0 * scale,
            pa,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(hx, hy - 1.8, 1.4 * scale, 0, Math.PI * 2);
        ctx.fill();
      } else if (!isLilyPad && i % 3 === 1) {
        // Lavender water-hyacinth spire blossom (hoa lục bình tím)
        ctx.fillStyle = '#a855f7';
        ctx.beginPath();
        ctx.arc(hx, hy - 3.2, 2.8 * scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e9d5ff';
        ctx.beginPath();
        ctx.arc(hx - 0.6, hy - 3.8, 1.6 * scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.fillRect(hx - 0.6, hy - 3.6, 1.4, 1.4);
      }
    }
  }
}

/**
 * Grand Sông Đồng Nai & Cầu Hóa An Expedition Map:
 * Centered twin highway bridges of CẦU HÓA AN spanning across Sông Đồng Nai between Biên Hòa & Bình Dương,
 * surrounded by expansive, clear, flowing river waters for boating and fishing.
 * Free of clutter and islands, offering vast open navigation channels and authentic river ambiance.
 */
export function paintOceanLandscape(): HTMLCanvasElement {
  const c = canvas(OCEAN_WIDTH, OCEAN_HEIGHT);
  const ctx = c.getContext('2d')!;

  const bridgeY1 = RIVER_BRIDGE.top;
  const bridgeH1 = RIVER_BRIDGE.deckHeight;
  const bridgeGap = RIVER_BRIDGE.gap;
  const bridgeY2 = bridgeY1 + bridgeH1 + bridgeGap;
  const bridgeH2 = RIVER_BRIDGE.deckHeight;
  const bridgeTotalH = RIVER_BRIDGE.bottom - bridgeY1;

  // =========================================================================
  // 1. ALLUVIAL RIVER WATER (SÔNG ĐỒNG NAI) — LAYERED DEPTH & CAUSTIC RIBBONS
  // =========================================================================
  const baseGrad = ctx.createLinearGradient(0, 0, 0, OCEAN_HEIGHT);
  baseGrad.addColorStop(0, '#5f8b75');
  baseGrad.addColorStop(0.08, '#467d70');
  baseGrad.addColorStop(0.24, '#32675e');
  baseGrad.addColorStop(0.45, '#25544e');
  baseGrad.addColorStop(0.58, '#1f4b48');
  baseGrad.addColorStop(0.78, '#31665d');
  baseGrad.addColorStop(0.92, '#4a7f70');
  baseGrad.addColorStop(1, '#618c74');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, OCEAN_WIDTH, OCEAN_HEIGHT);

  // Subtle deep-channel longitudinal tonal bands following river flow
  for (const band of [
    { y: 245, h: 112, alpha: 0.2 },
    { y: 735, h: 148, alpha: 0.24 },
  ]) {
    const chGrad = ctx.createLinearGradient(0, band.y - band.h / 2, 0, band.y + band.h / 2);
    chGrad.addColorStop(0, 'rgba(13, 45, 48, 0)');
    chGrad.addColorStop(0.5, `rgba(13, 45, 48, ${band.alpha})`);
    chGrad.addColorStop(1, 'rgba(13, 45, 48, 0)');
    ctx.fillStyle = chGrad;
    ctx.fillRect(0, band.y - band.h / 2, OCEAN_WIDTH, band.h);
  }

  // Deep downstream pool blends organically into the current
  const depth = ctx.createRadialGradient(1140, 815, 34, 1140, 815, 440);
  depth.addColorStop(0, 'rgba(10, 38, 43, 0.72)');
  depth.addColorStop(0.52, 'rgba(18, 52, 53, 0.42)');
  depth.addColorStop(1, 'rgba(18, 52, 53, 0)');
  ctx.fillStyle = depth;
  ctx.fillRect(680, 585, 856, 405);

  // Subtle upstream emerald eddy around coral_reef reach
  const upstreamPool = ctx.createRadialGradient(540, 210, 24, 540, 210, 340);
  upstreamPool.addColorStop(0, 'rgba(34, 96, 86, 0.26)');
  upstreamPool.addColorStop(1, 'rgba(34, 96, 86, 0)');
  ctx.fillStyle = upstreamPool;
  ctx.fillRect(180, 40, 720, 320);

  // Organic shallow alluvial silt & pebble shelf hugging non-navigable margins
  for (let x = 0; x < OCEAN_WIDTH; x += 8) {
    const edgeN = 4 + Math.sin(x * 0.037) * 2.5 + Math.cos(x * 0.081) * 1.4;
    const edgeS = 4 + Math.cos(x * 0.041) * 2.5 + Math.sin(x * 0.073) * 1.4;
    ctx.fillStyle = 'rgba(128, 150, 118, 0.55)';
    ctx.fillRect(x, 31, 9, edgeN);
    ctx.fillRect(x, 993 - edgeS, 9, edgeS);
    ctx.fillStyle = 'rgba(184, 198, 162, 0.25)';
    ctx.fillRect(x, 31, 9, Math.max(1.5, edgeN * 0.45));
    ctx.fillRect(x, 993 - Math.max(1.5, edgeS * 0.45), 9, Math.max(1.5, edgeS * 0.45));
  }

  // Gentle dappled light caustic ribbons across open water
  ctx.lineCap = 'round';
  for (let row = 0; row < 38; row++) {
    const yBase = 48 + row * 25;
    if (yBase > bridgeY1 - 24 && yBase < bridgeY2 + bridgeH2 + 28) continue;
    const waveShift = Math.sin(row * 0.72) * 34;
    for (let seg = 0; seg < 18; seg++) {
      const seed = 31000 + row * 53 + seg * 19;
      if (hash01(seed) < 0.32) continue;
      const sx = ((seg * 94 + waveShift + hash01(seed + 1) * 38) % (OCEAN_WIDTH - 48)) + 24;
      const sy = yBase + (hash01(seed + 2) - 0.5) * 8;
      const len = 18 + hash01(seed + 3) * 26;
      const arch = (hash01(seed + 4) - 0.5) * 4;
      const warmSun = hash01(seed + 5) > 0.74;

      ctx.strokeStyle = warmSun ? 'rgba(254, 240, 138, 0.065)' : 'rgba(167, 243, 208, 0.085)';
      ctx.lineWidth = warmSun ? 1.5 : 1.8;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(sx + len * 0.5, sy + arch, sx + len, sy);
      ctx.stroke();
    }
  }

  // =========================================================================
  // 2. ORGANIC RIVERBANKS & COZY WOODEN FISHING PIERS (y < 32 & y > 992)
  // =========================================================================
  const northPiers = [210, 740, 1230] as const;
  const southPiers = [290, 820, 1310] as const;

  drawRiverbankFoliage(ctx, true, northPiers);
  drawRiverbankFoliage(ctx, false, southPiers);

  for (const pc of northPiers) drawWoodenFishingPier(ctx, pc, true);
  for (const pc of southPiers) drawWoodenFishingPier(ctx, pc, false);

  // =========================================================================
  // 3. FLOATING WATER HYACINTH RAFTS & PINK LOTUS BLOSSOMS (LỤC BÌNH & SEN)
  // =========================================================================
  drawLotusAndHyacinthRafts(ctx);

  // =========================================================================
  // 4. CẦU HÓA AN (BIÊN HÒA - BÌNH DƯƠNG) — THE GRAND TWIN HIGHWAY BRIDGES
  // =========================================================================
  // Bridge shadow cast on the emerald water
  ctx.fillStyle = 'rgba(4, 38, 32, 0.68)';
  ctx.fillRect(0, bridgeY1 + 10, OCEAN_WIDTH, bridgeTotalH + 24);

  // --- Concrete Bridge Piers + Pier Cutwater Foam Streaks ---
  const pierXs = RIVER_BRIDGE.pierXs;
  for (const px of pierXs) {
    // Upstream cutwater bow-wave chevron foam
    ctx.strokeStyle = 'rgba(226, 250, 242, 0.34)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px - 8, bridgeY1 - 1);
    ctx.quadraticCurveTo(px + 16, bridgeY1 - 16, px + 40, bridgeY1 - 1);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(167, 243, 208, 0.2)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(px - 14, bridgeY1 + 2);
    ctx.quadraticCurveTo(px + 16, bridgeY1 - 22, px + 46, bridgeY1 + 2);
    ctx.stroke();

    // Downstream cutwater whitewater foam wake ribbons
    ctx.fillStyle = 'rgba(226, 250, 242, 0.22)';
    ctx.beginPath();
    ctx.ellipse(px + 16, bridgeY2 + bridgeH2 + 16, 22, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    for (const streak of [-10, -2, 6, 14]) {
      const sLen = 14 + Math.abs(streak - 2) * 0.9;
      ctx.strokeStyle = 'rgba(209, 250, 229, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px + 14 + streak, bridgeY2 + bridgeH2 + 11);
      ctx.quadraticCurveTo(
        px + 14 + streak * 1.15,
        bridgeY2 + bridgeH2 + 11 + sLen * 0.55,
        px + 14 + streak * 0.8,
        bridgeY2 + bridgeH2 + 11 + sLen,
      );
      ctx.stroke();
    }

    // Underwater pier footing shadow & water cutwater
    ctx.fillStyle = '#064e3b';
    ctx.beginPath();
    ctx.ellipse(px + 16, bridgeY2 + bridgeH2 + 10, 26, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // Massive reinforced concrete pier column
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(px, bridgeY1 - 6, 32, bridgeTotalH + 18);
    ctx.fillStyle = '#334155';
    ctx.fillRect(px + 2, bridgeY1 - 4, 28, bridgeTotalH + 14);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(px + 5, bridgeY1 - 2, 22, bridgeTotalH + 10);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(px + 7, bridgeY1, 10, bridgeTotalH + 8);

    // River navigation clearance markers on piers (Đèn báo luồng tàu dưới gầm cầu)
    ctx.fillStyle = '#ef4444'; // Red port marker
    ctx.fillRect(px - 5, bridgeY2 + 8, 5, 8);
    ctx.fillStyle = '#22c55e'; // Green starboard marker
    ctx.fillRect(px + 32, bridgeY2 + 8, 5, 8);
  }

  // --- Intermediate concrete structural crossbeams in the median gap ---
  for (let bx = 0; bx < OCEAN_WIDTH; bx += 48) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(bx, bridgeY1 + bridgeH1, 14, bridgeGap);
    ctx.fillStyle = '#475569';
    ctx.fillRect(bx + 2, bridgeY1 + bridgeH1, 10, bridgeGap);
  }

  // --- Deck 1: Cầu Hóa An Mới (Bắc - hướng đi Bình Dương) ---
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, bridgeY1, OCEAN_WIDTH, bridgeH1);
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, bridgeY1 + 2, OCEAN_WIDTH, bridgeH1 - 4);
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, bridgeY1 + 5, OCEAN_WIDTH, bridgeH1 - 10);

  // White lane lines
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, bridgeY1 + 5, OCEAN_WIDTH, 2);
  ctx.fillRect(0, bridgeY1 + bridgeH1 - 6, OCEAN_WIDTH, 2);

  // Yellow dashed highway road centerline (Deck 1)
  ctx.fillStyle = '#fde047';
  for (let mx = 0; mx < OCEAN_WIDTH; mx += 28) {
    ctx.fillRect(mx, bridgeY1 + Math.floor(bridgeH1 / 2) - 1, 16, 2);
  }

  // Steel safety railings (Deck 1 - xanh dương Cầu Hóa An)
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(0, bridgeY1, OCEAN_WIDTH, 3);
  ctx.fillRect(0, bridgeY1 + bridgeH1 - 3, OCEAN_WIDTH, 3);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, bridgeY1 + 1, OCEAN_WIDTH, 1);
  ctx.fillRect(0, bridgeY1 + bridgeH1 - 2, OCEAN_WIDTH, 1);

  // --- Deck 2: Cầu Hóa An Cũ (Nam - hướng về Biên Hòa) ---
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, bridgeY2, OCEAN_WIDTH, bridgeH2);
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, bridgeY2 + 2, OCEAN_WIDTH, bridgeH2 - 4);
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, bridgeY2 + 5, OCEAN_WIDTH, bridgeH2 - 10);

  // White lane lines
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, bridgeY2 + 5, OCEAN_WIDTH, 2);
  ctx.fillRect(0, bridgeY2 + bridgeH2 - 6, OCEAN_WIDTH, 2);

  // Yellow dashed highway road centerline (Deck 2)
  ctx.fillStyle = '#fde047';
  for (let mx = 0; mx < OCEAN_WIDTH; mx += 28) {
    ctx.fillRect(mx, bridgeY2 + Math.floor(bridgeH2 / 2) - 1, 16, 2);
  }

  // Steel safety railings (Deck 2 - xanh dương Cầu Hóa An)
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(0, bridgeY2, OCEAN_WIDTH, 3);
  ctx.fillRect(0, bridgeY2 + bridgeH2 - 3, OCEAN_WIDTH, 3);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, bridgeY2 + 1, OCEAN_WIDTH, 1);
  ctx.fillRect(0, bridgeY2 + bridgeH2 - 2, OCEAN_WIDTH, 1);

  // Broad raised pedestrian paths, stone joints and crisp guardrail uprights.
  for (const deckY of [bridgeY1, bridgeY2]) {
    ctx.fillStyle = '#a8b3ac';
    ctx.fillRect(0, deckY + 4, OCEAN_WIDTH, 12);
    ctx.fillRect(0, deckY + 66, OCEAN_WIDTH, 8);
    ctx.fillStyle = '#d9dfce';
    ctx.fillRect(0, deckY + 16, OCEAN_WIDTH, 2);
    ctx.fillRect(0, deckY + 64, OCEAN_WIDTH, 2);
    for (let x = 0; x < OCEAN_WIDTH; x += 20) {
      ctx.fillStyle = '#7d918e';
      ctx.fillRect(x, deckY + 5, 1, 10);
      ctx.fillStyle = '#15516b';
      ctx.fillRect(x, deckY - 2, 3, 6);
      ctx.fillRect(x, deckY + 74, 3, 6);
      ctx.fillStyle = '#a6e4e5';
      ctx.fillRect(x, deckY - 2, 2, 1);
    }
  }

  // --- Streetlamps along Cầu Hóa An (skipping sign zones so zero lamp posts clip signs!) ---
  for (let lx = 16; lx < OCEAN_WIDTH; lx += 64) {
    // Lamp post on Deck 1 (skip overhead gantry sign zone [384, 676])
    if (lx < 384 || lx > 676) {
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(lx, bridgeY1 - 8, 2, 9);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(lx - 2, bridgeY1 - 10, 6, 3);
    }

    // Lamp post on Deck 2 (skip river navigation clearance sign zone [668, 868])
    if (lx < 668 || lx > 868) {
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(lx, bridgeY2 + bridgeH2 - 1, 2, 9);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(lx - 2, bridgeY2 + bridgeH2 + 7, 6, 3);
    }
  }

  // --- Bridge Sign #1: Raised Overhead Highway Gantry Sign (y = bridgeY1 - 44 .. bridgeY1 - 22) ---
  // Cleanly clears Deck-1 pedestrian heads at y = bridgeY1 - 19, supported by twin steel gantry pillars.
  for (const gx of [392, 668]) {
    // Steel gantry pillar shadow & body
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(gx - 3, bridgeY1 - 23, 6, 26);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(gx - 2, bridgeY1 - 23, 4, 25);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(gx - 1, bridgeY1 - 23, 1, 24);
    // Top bracket collar & deck base flange
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(gx - 4, bridgeY1 - 23, 8, 3);
    ctx.fillRect(gx - 4, bridgeY1, 8, 3);
  }

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(390, bridgeY1 - 44, 280, 22);
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(392, bridgeY1 - 42, 276, 18);
  ctx.fillStyle = '#0369a1';
  ctx.fillRect(392, bridgeY1 - 29, 276, 5);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(393, bridgeY1 - 41, 274, 1);
  // Crisp corner rivets
  ctx.fillStyle = '#e0f2fe';
  ctx.fillRect(395, bridgeY1 - 40, 2, 2);
  ctx.fillRect(663, bridgeY1 - 40, 2, 2);
  ctx.fillRect(395, bridgeY1 - 27, 2, 2);
  ctx.fillRect(663, bridgeY1 - 27, 2, 2);

  ctx.font = '700 11px "Inter Variable", Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.fillText('CẦU HÓA AN (BIÊN HÒA ⇄ BÌNH DƯƠNG)', 530, bridgeY1 - 31.5);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('CẦU HÓA AN (BIÊN HÒA ⇄ BÌNH DƯƠNG)', 530, bridgeY1 - 32.5);

  // --- Bridge Sign #2: Navigation Clearance Sign painted AFTER Deck-2 lamps (y = +10 .. +25) ---
  for (const bx of [684, 852]) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(bx - 2, bridgeY2 + bridgeH2, 4, 11);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(bx - 1, bridgeY2 + bridgeH2, 2, 10);
  }
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(672, bridgeY2 + bridgeH2 + 10, 192, 15);
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(674, bridgeY2 + bridgeH2 + 12, 188, 11);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(675, bridgeY2 + bridgeH2 + 12, 186, 1);
  ctx.fillStyle = '#fde047';
  ctx.font = '800 8.5px "Inter Variable", Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LUỒNG THÔNG THUYỀN (TĨNH KHÔNG 7M)', 768, bridgeY2 + bridgeH2 + 17.5, 180);
  ctx.textBaseline = 'alphabetic';

  // =========================================================================
  // 5. PHAO TIÊU BÁO LUỒNG ĐƯỜNG THỦY & TRỞ VỀ THỊ TRẤN
  // =========================================================================
  const buoys = [
    { x: 140, y: 720, color: '#10b981', label: 'VỀ BẾN BIÊN HÒA' },
    { x: 1380, y: 720, color: '#f6cf84', label: 'NƯỚC SÂU · CÁ QUÝ' },
    { x: 760, y: 318, color: '#bde1c4', label: 'THƯỢNG NGUỒN · CÁ HIẾM' },
  ];

  for (const b of buoys) {
    // Subtle concentric water wake ring around buoy base
    ctx.strokeStyle = 'rgba(209, 250, 229, 0.22)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(b.x, b.y + 11, 21, 8, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(2, 44, 34, 0.5)';
    ctx.beginPath();
    ctx.ellipse(b.x, b.y + 12, 16, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(b.x - 9, b.y + 10);
    ctx.lineTo(b.x + 9, b.y + 10);
    ctx.lineTo(b.x + 4, b.y);
    ctx.lineTo(b.x - 4, b.y);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(b.x - 7, b.y + 3, 14, 4);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(b.x - 1, b.y - 12, 2, 12);
    ctx.fillStyle = b.color;
    ctx.fillRect(b.x - 3, b.y - 16, 6, 5);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(b.x - 1, b.y - 15, 2, 2);

    ctx.font = '700 9px "Inter Variable", Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    const labelWidth = ctx.measureText(b.label).width + 16;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fillRect(b.x - labelWidth / 2, b.y + 16, labelWidth, 15);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(b.x - labelWidth / 2 + 0.5, b.y + 16.5, labelWidth - 1, 14);
    ctx.fillStyle = b.color;
    ctx.fillText(b.label, b.x, b.y + 27);
  }

  return c;
}
