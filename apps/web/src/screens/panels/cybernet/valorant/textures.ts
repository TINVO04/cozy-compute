import * as THREE from 'three';
import type { ValBoxMaterial } from '@cozy/game-data';

export interface ValTextureBundle {
  materials: Record<ValBoxMaterial, THREE.CanvasTexture>;
  floor: THREE.CanvasTexture;
  siteDecalA: THREE.CanvasTexture;
  siteDecalB: THREE.CanvasTexture;
  buyBarrier: THREE.CanvasTexture;
  iceWall: THREE.CanvasTexture;
  iceCrack: THREE.CanvasTexture;
  iceFloor: THREE.CanvasTexture;
  smokeSwirlOmen: THREE.CanvasTexture;
  smokeSwirlJett: THREE.CanvasTexture;
  smokeSwirlBrimstone: THREE.CanvasTexture;
  goldSlowFloor: THREE.CanvasTexture;
  stimRing: THREE.CanvasTexture;
  orbitalWarning: THREE.CanvasTexture;
  flameSheet: THREE.CanvasTexture;
  skyDome: THREE.CanvasTexture;
  bannerA: THREE.CanvasTexture;
  bannerB: THREE.CanvasTexture;
  bannerMid: THREE.CanvasTexture;
  dispose: () => void;
}

function makeSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanvas(
  width: number,
  height: number,
): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to create 2D canvas context for Valorant procedural texture');
  }
  return { canvas, ctx };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  options: {
    repeat?: boolean;
    srgb?: boolean;
    clampY?: boolean;
  } = {},
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = options.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.wrapS = options.repeat === false ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = options.repeat === false || options.clampY ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Hand-painted Venetian plaster trowel washes (soft wide translucent ellipses,
 * clean stylized Riot VALORANT readability without noisy grunge).
 */
function drawPainterlyPlasterWashes(
  ctx: CanvasRenderingContext2D,
  w: number,
  yStart: number,
  yEnd: number,
  seed: number,
  count: number,
  lightAlpha: number,
  warmAlpha: number,
): void {
  const rng = makeSeededRng(seed);
  const span = Math.max(1, yEnd - yStart);
  for (let i = 0; i < count; i++) {
    const x = rng() * w;
    const y = yStart + rng() * span;
    const rx = 28 + rng() * 76;
    const ry = 14 + rng() * 38;
    const rot = (rng() - 0.5) * 0.8;
    const roll = rng();
    const grad = ctx.createRadialGradient(x, y, 2, x, y, rx);
    if (roll > 0.45) {
      grad.addColorStop(0, `rgba(255, 250, 238, ${lightAlpha})`);
      grad.addColorStop(1, 'rgba(255, 250, 238, 0)');
    } else {
      grad.addColorStop(0, `rgba(164, 124, 86, ${warmAlpha})`);
      grad.addColorStop(1, 'rgba(164, 124, 86, 0)');
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/**
 * Signature Ascent Venetian Stucco (512x512):
 * Sun-bleached warm Mediterranean cream-limestone plaster (#efe3cd -> #dfd0b4),
 * weathered terracotta upper cornice trim (#c8724e) with dentils & shadow,
 * subtle stone base plinth (#6d6a64), and baked top & bottom Ambient Occlusion
 * for crisp grounded AAA depth even without realtime shadows.
 */
function buildSandstoneTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);

  // Clean sunlit Venetian cream-limestone stucco gradient
  const stucco = ctx.createLinearGradient(0, 42, 0, S - 72);
  stucco.addColorStop(0.0, '#f3e9d6');
  stucco.addColorStop(0.45, '#efe3cd');
  stucco.addColorStop(0.82, '#e4d5ba');
  stucco.addColorStop(1.0, '#d8c6a6');
  ctx.fillStyle = stucco;
  ctx.fillRect(0, 0, S, S);

  // Gentle painterly trowel washes
  drawPainterlyPlasterWashes(ctx, S, 48, S - 78, 1011, 75, 0.14, 0.065);

  // Subtle architectural plaster joint lines & dado molding
  ctx.strokeStyle = 'rgba(138, 108, 76, 0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(S * 0.5, 58);
  ctx.lineTo(S * 0.5, S - 82);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 250, 240, 0.36)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(S * 0.5 + 2, 58);
  ctx.lineTo(S * 0.5 + 2, S - 82);
  ctx.stroke();

  // Subtle carved limestone dado stringcourse (clean Mediterranean detail)
  const dadoY = 368;
  ctx.fillStyle = '#d3c1a2';
  ctx.fillRect(0, dadoY, S, 12);
  ctx.fillStyle = 'rgba(255, 251, 242, 0.58)';
  ctx.fillRect(0, dadoY, S, 3);
  ctx.fillStyle = 'rgba(92, 68, 44, 0.24)';
  ctx.fillRect(0, dadoY + 12, S, 5);

  // Warm slightly deeper lower plaster band above plinth
  const lowerStucco = ctx.createLinearGradient(0, dadoY + 14, 0, S - 68);
  lowerStucco.addColorStop(0, 'rgba(165, 134, 98, 0.08)');
  lowerStucco.addColorStop(1, 'rgba(128, 100, 72, 0.18)');
  ctx.fillStyle = lowerStucco;
  ctx.fillRect(0, dadoY + 14, S, S - 68 - (dadoY + 14));

  // Weathered terracotta upper cornice trim (#c8724e)
  const corniceGrad = ctx.createLinearGradient(0, 0, 0, 34);
  corniceGrad.addColorStop(0, '#dc8d69');
  corniceGrad.addColorStop(0.28, '#c8724e');
  corniceGrad.addColorStop(0.85, '#a85637');
  corniceGrad.addColorStop(1, '#7c3a22');
  ctx.fillStyle = corniceGrad;
  ctx.fillRect(0, 0, S, 34);

  // Sunlit cornice highlight lip
  ctx.fillStyle = 'rgba(255, 232, 206, 0.45)';
  ctx.fillRect(0, 0, S, 5);

  // Italianate dentil molding brackets under cornice
  for (let x = 8; x < S; x += 32) {
    ctx.fillStyle = '#d1825e';
    ctx.fillRect(x, 34, 15, 13);
    ctx.fillStyle = 'rgba(255, 236, 214, 0.35)';
    ctx.fillRect(x, 34, 15, 3);
    ctx.fillStyle = 'rgba(64, 32, 18, 0.26)';
    ctx.fillRect(x, 47, 15, 5);
  }

  // Baked upper cornice Ambient Occlusion cast downward
  const topAo = ctx.createLinearGradient(0, 34, 0, 96);
  topAo.addColorStop(0, 'rgba(66, 38, 22, 0.34)');
  topAo.addColorStop(0.42, 'rgba(66, 38, 22, 0.12)');
  topAo.addColorStop(1, 'rgba(66, 38, 22, 0)');
  ctx.fillStyle = topAo;
  ctx.fillRect(0, 34, S, 62);

  // Subtle carved stone base plinth (#6d6a64) at bottom 13%
  const plinthY = S - 68;
  const plinthGrad = ctx.createLinearGradient(0, plinthY, 0, S);
  plinthGrad.addColorStop(0, '#858077');
  plinthGrad.addColorStop(0.16, '#706c65');
  plinthGrad.addColorStop(0.85, '#5d5952');
  plinthGrad.addColorStop(1, '#4b4842');
  ctx.fillStyle = plinthGrad;
  ctx.fillRect(0, plinthY, S, 68);

  // Plinth top beveled coping stone
  ctx.fillStyle = '#a7a092';
  ctx.fillRect(0, plinthY, S, 6);
  ctx.fillStyle = 'rgba(255, 250, 240, 0.32)';
  ctx.fillRect(0, plinthY, S, 2);
  ctx.fillStyle = 'rgba(35, 30, 24, 0.35)';
  ctx.fillRect(0, plinthY + 6, S, 3);

  // Vertical plinth dressed-stone joints
  for (let x = 0; x < S; x += 128) {
    ctx.fillStyle = 'rgba(36, 32, 26, 0.42)';
    ctx.fillRect(x, plinthY + 6, 3, 62);
    ctx.fillStyle = 'rgba(235, 228, 214, 0.16)';
    ctx.fillRect(x + 3, plinthY + 6, 2, 62);
  }

  // Baked warm-dark ground Ambient Occlusion along bottom 16%
  const bottomAo = ctx.createLinearGradient(0, S - 84, 0, S);
  bottomAo.addColorStop(0, 'rgba(36, 26, 16, 0)');
  bottomAo.addColorStop(0.55, 'rgba(36, 26, 16, 0.16)');
  bottomAo.addColorStop(1, 'rgba(26, 19, 12, 0.46)');
  ctx.fillStyle = bottomAo;
  ctx.fillRect(0, S - 84, S, 84);

  return finalizeTexture(canvas, anisotropy, { repeat: true, clampY: true });
}

/**
 * Aged Venetian Courtyard Masonry (512x512):
 * Sun-faded dusty Venetian salmon-terracotta & cream limestone quoins
 * partially overlaid with soft cream plaster patches, pale sand mortar (#dfd3c0),
 * and baked top/bottom Ambient Occlusion — authentic Ascent A Main & Mid!
 */
function buildBrickTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  const rng = makeSeededRng(4042);

  // Weathered pale sand mortar bed
  ctx.fillStyle = '#dfd3c0';
  ctx.fillRect(0, 0, S, S);

  const rows = 12;
  const cols = 6;
  const rh = S / rows;
  const cw = S / cols;

  // Muted dusty sun-faded Venetian terracotta & warm sandstone tones (NEVER cartoon orange!)
  const brickPalette = [
    '#c98c6e',
    '#ba7c60',
    '#d7ab8e',
    '#c4866a',
    '#b5765c',
    '#d19d7f',
    '#cca086',
    '#be8266',
  ];

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * cw + offset;
      const by = r * rh;
      const baseColor = brickPalette[Math.floor(rng() * brickPalette.length)] ?? '#c98c6e';
      const padX = 3.2;
      const padY = 3.0;
      const bw = cw - padX * 2;
      const bh = rh - padY * 2;

      ctx.fillStyle = baseColor;
      ctx.fillRect(bx + padX, by + padY, bw, bh);

      // Gentle painterly sunlit top edge & recessed underside
      ctx.fillStyle = 'rgba(255, 244, 228, 0.22)';
      ctx.fillRect(bx + padX, by + padY, bw, 3.5);
      ctx.fillStyle = 'rgba(84, 46, 30, 0.16)';
      ctx.fillRect(bx + padX, by + padY + bh - 4, bw, 4);

      // Occasional warm limestone quoin/header brick for authentic Italian masonry variety
      if (rng() > 0.88) {
        ctx.fillStyle = 'rgba(232, 217, 194, 0.65)';
        ctx.fillRect(bx + padX, by + padY, bw, bh);
      }
    }
  }

  // Subtle aged Venetian plaster edge creeping cleanly from top & bottom masonry seams (no round polka-dots!)
  const drawPlasterEdge = (topEdge: boolean) => {
    ctx.save();
    ctx.beginPath();
    if (topEdge) {
      ctx.moveTo(0, 0);
      ctx.lineTo(S, 0);
      const pts = [44, 30, 56, 22, 38, 62, 26, 48, 34];
      for (let i = pts.length - 1; i >= 0; i--) {
        ctx.lineTo((i / (pts.length - 1)) * S, pts[i] ?? 32);
      }
    } else {
      ctx.moveTo(0, S);
      ctx.lineTo(S, S);
      const pts = [S - 36, S - 52, S - 28, S - 44, S - 24, S - 58, S - 34, S - 42, S - 30];
      for (let i = pts.length - 1; i >= 0; i--) {
        ctx.lineTo((i / (pts.length - 1)) * S, pts[i] ?? S - 32);
      }
    }
    ctx.closePath();
    const edgeGrad = ctx.createLinearGradient(0, topEdge ? 0 : S - 64, 0, topEdge ? 64 : S);
    edgeGrad.addColorStop(0, topEdge ? 'rgba(236, 224, 202, 0.9)' : 'rgba(218, 203, 178, 0.72)');
    edgeGrad.addColorStop(1, topEdge ? 'rgba(222, 206, 180, 0.75)' : 'rgba(205, 190, 165, 0.88)');
    ctx.fillStyle = edgeGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(72, 46, 30, 0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  };
  drawPlasterEdge(true);
  drawPlasterEdge(false);

  // Subtle warm mortar dust wash
  drawPainterlyPlasterWashes(ctx, S, 0, S, 4055, 45, 0.08, 0.05);

  // Baked top cornice & bottom ground Ambient Occlusion
  const topAo = ctx.createLinearGradient(0, 0, 0, 64);
  topAo.addColorStop(0, 'rgba(54, 30, 18, 0.34)');
  topAo.addColorStop(1, 'rgba(54, 30, 18, 0)');
  ctx.fillStyle = topAo;
  ctx.fillRect(0, 0, S, 64);

  const botAo = ctx.createLinearGradient(0, S - 82, 0, S);
  botAo.addColorStop(0, 'rgba(38, 24, 14, 0)');
  botAo.addColorStop(1, 'rgba(32, 20, 12, 0.44)');
  ctx.fillStyle = botAo;
  ctx.fillRect(0, S - 82, S, 82);

  return finalizeTexture(canvas, anisotropy, { repeat: true, clampY: true });
}

/**
 * Sunlit Ascent Piazza Flagstones (512x512):
 * Bright warm Mediterranean travertine/sandstone flagstones (#d4c9b4 / #c5b8a0 / #ded5c3)
 * laid in interlocking Renaissance courtyard ashlar courses with crisp warm-taupe mortar joints!
 */
function buildFloorTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  const rng = makeSeededRng(7077);

  // Warm taupe-sandstone mortar joints
  ctx.fillStyle = '#9c907c';
  ctx.fillRect(0, 0, S, S);

  // Interlocking Renaissance piazza ashlar flagstone layout (tiles seamlessly across 512x512!)
  const stones: [number, number, number, number][] = [
    // Row 0 (y = 0..128)
    [0, 0, 192, 128],
    [192, 0, 128, 128],
    [320, 0, 192, 128],
    // Row 1 (y = 128..256)
    [0, 128, 128, 128],
    [128, 128, 224, 128],
    [352, 128, 160, 128],
    // Row 2 (y = 256..384)
    [0, 256, 224, 128],
    [224, 256, 160, 128],
    [384, 256, 128, 128],
    // Row 3 (y = 384..512)
    [0, 384, 160, 128],
    [160, 384, 192, 128],
    [352, 384, 160, 128],
  ];

  const palette = ['#ded5c3', '#d6cbb6', '#cfc2aa', '#d4c9b4', '#c9bca4', '#dad0be'];

  for (const [x, y, w, h] of stones) {
    const gap = 4;
    const tone = palette[Math.floor(rng() * palette.length)] ?? '#d4c9b4';
    ctx.fillStyle = tone;
    ctx.fillRect(x + gap * 0.5, y + gap * 0.5, w - gap, h - gap);

    // Subtle sunlit directional gradient across each travertine slab
    const sg = ctx.createLinearGradient(x, y, x + w, y + h);
    sg.addColorStop(0, 'rgba(255, 251, 242, 0.22)');
    sg.addColorStop(0.6, 'rgba(255, 251, 242, 0)');
    sg.addColorStop(1, 'rgba(116, 98, 74, 0.14)');
    ctx.fillStyle = sg;
    ctx.fillRect(x + gap * 0.5, y + gap * 0.5, w - gap, h - gap);

    // Crisp sunlit top/left bevel & shaded bottom/right lip
    ctx.fillStyle = 'rgba(255, 252, 245, 0.36)';
    ctx.fillRect(x + gap * 0.5, y + gap * 0.5, w - gap, 3);
    ctx.fillRect(x + gap * 0.5, y + gap * 0.5, 3, h - gap);

    ctx.fillStyle = 'rgba(84, 72, 56, 0.2)';
    ctx.fillRect(x + gap * 0.5, y + h - gap * 0.5 - 3, w - gap, 3);
    ctx.fillRect(x + w - gap * 0.5 - 3, y + gap * 0.5, 3, h - gap);
  }

  // Subtle warm travertine surface variation & mineral grain
  drawPainterlyPlasterWashes(ctx, S, 0, S, 7088, 52, 0.08, 0.045);

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Clean matte architectural stone-slate (512x512) for A Heaven, Mid Catwalk & ramps
 * with dressed horizontal bevel bands & subtle top/bottom AO.
 */
function buildSlateTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  const rng = makeSeededRng(2022);

  ctx.fillStyle = '#475464';
  ctx.fillRect(0, 0, S, S);

  const rows = 4;
  const cols = 2;
  const rh = S / rows;
  const cw = S / cols;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * cw + offset;
      const by = r * rh;
      const tone = Math.floor((rng() - 0.5) * 14);
      ctx.fillStyle = `rgb(${94 + tone}, ${108 + tone}, ${124 + tone})`;
      ctx.fillRect(bx + 3, by + 3, cw - 6, rh - 6);

      // Subtle architectural bevel highlight & recess
      ctx.fillStyle = 'rgba(226, 236, 248, 0.2)';
      ctx.fillRect(bx + 3, by + 3, cw - 6, 3);
      ctx.fillRect(bx + 3, by + 3, 3, rh - 6);
      ctx.fillStyle = 'rgba(24, 34, 48, 0.28)';
      ctx.fillRect(bx + 3, by + rh - 6, cw - 6, 3);
      ctx.fillRect(bx + cw - 6, by + 3, 3, rh - 6);
    }
  }

  drawPainterlyPlasterWashes(ctx, S, 0, S, 2029, 36, 0.06, 0.04);

  // Subtle top/bottom AO
  const topAo = ctx.createLinearGradient(0, 0, 0, 40);
  topAo.addColorStop(0, 'rgba(20, 28, 38, 0.25)');
  topAo.addColorStop(1, 'rgba(20, 28, 38, 0)');
  ctx.fillStyle = topAo;
  ctx.fillRect(0, 0, S, 40);

  const botAo = ctx.createLinearGradient(0, S - 48, 0, S);
  botAo.addColorStop(0, 'rgba(20, 28, 38, 0)');
  botAo.addColorStop(1, 'rgba(18, 24, 34, 0.34)');
  ctx.fillStyle = botAo;
  ctx.fillRect(0, S - 48, S, 48);

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Authentic Kingdom Industries Radianite Crate (512x512):
 * Deep tactical slate-teal brushed steel housing, recessed glowing emerald Radianite
 * energy cells (#10b981 / #6ee7b7), rivets, Kingdom emblem & crisp hazard caution bar.
 */
function buildRadianiteTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);

  // Deep tactical slate-teal brushed steel body
  const bg = ctx.createLinearGradient(0, 0, 0, S);
  bg.addColorStop(0, '#2a3a4a');
  bg.addColorStop(0.5, '#1e2c3a');
  bg.addColorStop(1, '#14202b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  // Subtle brushed metal sheen
  ctx.fillStyle = 'rgba(226, 242, 255, 0.045)';
  for (let y = 0; y < S; y += 6) {
    ctx.fillRect(0, y, S, 2);
  }

  // Outer chamfered steel frame
  ctx.strokeStyle = '#536b82';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, S - 16, S - 16);
  ctx.strokeStyle = '#0d151e';
  ctx.lineWidth = 3;
  ctx.strokeRect(16, 16, S - 32, S - 32);

  // Recessed containment bay
  ctx.fillStyle = '#09121a';
  ctx.fillRect(42, 46, S - 84, 342);

  // Luminous emerald Radianite energy core cells
  const coreGrad = ctx.createLinearGradient(52, 56, S - 52, 378);
  coreGrad.addColorStop(0, '#047857');
  coreGrad.addColorStop(0.35, '#10b981');
  coreGrad.addColorStop(0.65, '#6ee7b7');
  coreGrad.addColorStop(1, '#059669');
  ctx.fillStyle = coreGrad;
  ctx.fillRect(54, 58, S - 108, 318);

  // Internal vertical energy cell glowing pulses
  for (let x = 70; x < S - 76; x += 72) {
    const cellGlow = ctx.createLinearGradient(x, 58, x + 46, 58);
    cellGlow.addColorStop(0, 'rgba(6, 78, 59, 0.42)');
    cellGlow.addColorStop(0.5, 'rgba(209, 250, 229, 0.72)');
    cellGlow.addColorStop(1, 'rgba(6, 78, 59, 0.42)');
    ctx.fillStyle = cellGlow;
    ctx.fillRect(x, 58, 46, 318);
  }

  // Protective armored dark slate ribs across Radianite core
  for (let x = 114; x < S - 80; x += 88) {
    ctx.fillStyle = '#1b2836';
    ctx.fillRect(x, 46, 22, 342);
    ctx.fillStyle = '#647d96';
    ctx.fillRect(x + 3, 46, 3, 342);
    ctx.fillStyle = '#0b121a';
    ctx.fillRect(x + 19, 46, 3, 342);
  }

  // Horizontal locking cross-bar & Kingdom diamond badge
  ctx.fillStyle = '#2d3f52';
  ctx.fillRect(36, 200, S - 72, 38);
  ctx.fillStyle = '#8aa3bc';
  ctx.fillRect(36, 200, S - 72, 3);
  ctx.fillStyle = '#0d151e';
  ctx.fillRect(36, 235, S - 72, 3);

  ctx.save();
  ctx.translate(S / 2, 219);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#0f1923';
  ctx.fillRect(-20, -20, 40, 40);
  ctx.strokeStyle = '#6ee7b7';
  ctx.lineWidth = 4;
  ctx.strokeRect(-14, -14, 28, 28);
  ctx.restore();

  // Crisp yellow-black diagonal hazard caution bar along base
  ctx.save();
  ctx.beginPath();
  ctx.rect(36, 418, S - 72, 46);
  ctx.clip();
  ctx.fillStyle = '#eab308';
  ctx.fillRect(36, 418, S - 72, 46);
  ctx.fillStyle = '#141b24';
  for (let x = -48; x < S + 48; x += 52) {
    ctx.beginPath();
    ctx.moveTo(x, 464);
    ctx.lineTo(x + 26, 464);
    ctx.lineTo(x + 52, 418);
    ctx.lineTo(x + 26, 418);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = '#0b121a';
  ctx.lineWidth = 4;
  ctx.strokeRect(36, 418, S - 72, 46);

  // Corner steel brackets & hex rivets
  const corners: [number, number][] = [
    [0, 0],
    [S - 50, 0],
    [0, S - 50],
    [S - 50, S - 50],
  ];
  for (const [cx, cy] of corners) {
    ctx.fillStyle = '#314457';
    ctx.fillRect(cx, cy, 50, 50);
    ctx.strokeStyle = '#6e88a1';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(cx + 2, cy + 2, 46, 46);
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(cx + 25, cy + 25, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(cx + 25, cy + 25, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ground AO
  const botAo = ctx.createLinearGradient(0, S - 56, 0, S);
  botAo.addColorStop(0, 'rgba(8, 12, 18, 0)');
  botAo.addColorStop(1, 'rgba(8, 12, 18, 0.42)');
  ctx.fillStyle = botAo;
  ctx.fillRect(0, S - 56, S, 56);

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Warm hand-painted cedar tactical cargo crate (512x512) with realistic plank grain,
 * chamfered dark timber frame, cross-brace, iron brackets & hex bolts.
 */
function buildWoodTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  const rng = makeSeededRng(3033);

  ctx.fillStyle = '#b47d48';
  ctx.fillRect(0, 0, S, S);

  // Horizontal cedar planks inside recessed panel
  const pad = 46;
  const plankCount = 6;
  const ph = (S - pad * 2) / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const py = pad + i * ph;
    const d = Math.floor((rng() - 0.5) * 18);
    ctx.fillStyle = `rgb(${182 + d}, ${128 + Math.floor(d * 0.72)}, ${74 + Math.floor(d * 0.5)})`;
    ctx.fillRect(pad, py, S - pad * 2, ph - 3);

    // Subtle sunlit top edge on plank
    ctx.fillStyle = 'rgba(255, 236, 206, 0.18)';
    ctx.fillRect(pad, py, S - pad * 2, 3);

    // Hand-painted cedar grain curves
    ctx.strokeStyle = 'rgba(92, 54, 24, 0.22)';
    ctx.lineWidth = 2;
    for (let g = 0; g < 4; g++) {
      const gy = py + 10 + g * (ph * 0.22);
      ctx.beginPath();
      ctx.moveTo(pad, gy);
      ctx.bezierCurveTo(175, gy + (rng() - 0.5) * 9, 340, gy + (rng() - 0.5) * 9, S - pad, gy);
      ctx.stroke();
    }

    // Recessed groove between planks
    ctx.fillStyle = '#5e381a';
    ctx.fillRect(pad, py + ph - 3, S - pad * 2, 3);
  }

  // Diagonal cross-brace timber with cast shadow
  ctx.save();
  ctx.beginPath();
  ctx.rect(pad, pad, S - pad * 2, S - pad * 2);
  ctx.clip();

  // Soft cast shadow behind brace
  ctx.strokeStyle = 'rgba(46, 24, 10, 0.35)';
  ctx.lineWidth = 56;
  ctx.beginPath();
  ctx.moveTo(38, S - 28);
  ctx.lineTo(S - 28, 38);
  ctx.stroke();

  // Chamfered outer dark timber edge
  ctx.strokeStyle = '#7e4e26';
  ctx.lineWidth = 52;
  ctx.beginPath();
  ctx.moveTo(32, S - 32);
  ctx.lineTo(S - 32, 32);
  ctx.stroke();

  // Sunlit face of cross-brace
  ctx.strokeStyle = '#c8925a';
  ctx.lineWidth = 40;
  ctx.beginPath();
  ctx.moveTo(32, S - 32);
  ctx.lineTo(S - 32, 32);
  ctx.stroke();
  ctx.restore();

  // Subtle stenciled cargo marking
  ctx.fillStyle = 'rgba(64, 36, 16, 0.42)';
  ctx.font = '900 28px sans-serif';
  ctx.fillText('K-04', 64, 102);

  // Outer chamfered dark walnut-cedar perimeter frame
  const frameGradTop = ctx.createLinearGradient(0, 0, 0, pad);
  frameGradTop.addColorStop(0, '#cf9a60');
  frameGradTop.addColorStop(1, '#9c6838');
  ctx.fillStyle = frameGradTop;
  ctx.fillRect(0, 0, S, pad);
  ctx.fillRect(0, S - pad, S, pad);
  ctx.fillRect(0, 0, pad, S);
  ctx.fillRect(S - pad, 0, pad, S);

  ctx.strokeStyle = '#5a3518';
  ctx.lineWidth = 5;
  ctx.strokeRect(3, 3, S - 6, S - 6);
  ctx.strokeRect(pad, pad, S - pad * 2, S - pad * 2);

  // Forged iron corner brackets & hex bolts
  const plates: [number, number][] = [
    [0, 0],
    [S - 54, 0],
    [0, S - 54],
    [S - 54, S - 54],
  ];
  for (const [px, py] of plates) {
    ctx.fillStyle = '#2d3948';
    ctx.fillRect(px, py, 54, 54);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(px + 3, py + 3, 48, 5);
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(px + 27, py + 27, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ground AO
  const botAo = ctx.createLinearGradient(0, S - 54, 0, S);
  botAo.addColorStop(0, 'rgba(32, 18, 8, 0)');
  botAo.addColorStop(1, 'rgba(26, 14, 6, 0.36)');
  ctx.fillStyle = botAo;
  ctx.fillRect(0, S - 54, S, 54);

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Sleek Gunmetal A Generator (512x512):
 * Brushed dark gunmetal industrial unit with recessed cooling intake louvres,
 * painted diagonal white/amber tactical stripes & subtle glowing cyan power status strip.
 */
function buildMetalTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);

  const grad = ctx.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, '#445264');
  grad.addColorStop(0.45, '#333f4f');
  grad.addColorStop(1, '#222b37');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  // Fine brushed horizontal grain
  ctx.fillStyle = 'rgba(232, 240, 248, 0.04)';
  for (let y = 0; y < S; y += 5) {
    ctx.fillRect(0, y, S, 2);
  }

  // Cabinet structural bezel
  ctx.strokeStyle = '#62748b';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, S - 20, S - 20);
  ctx.strokeStyle = '#131a24';
  ctx.lineWidth = 3;
  ctx.strokeRect(20, 20, S - 40, S - 40);

  // Upper glowing cyan power status bay
  ctx.fillStyle = '#101824';
  ctx.fillRect(42, 46, S - 84, 48);
  const cyanStrip = ctx.createLinearGradient(58, 62, 290, 62);
  cyanStrip.addColorStop(0, '#06b6d4');
  cyanStrip.addColorStop(0.6, '#67e8f9');
  cyanStrip.addColorStop(1, '#22d3ee');
  ctx.fillStyle = cyanStrip;
  ctx.fillRect(58, 62, 232, 16);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(314, 62, 66, 16);
  ctx.fillStyle = '#10b981';
  ctx.fillRect(400, 62, 48, 16);

  // Recessed intake louvres (mid section)
  ctx.fillStyle = '#151e2a';
  ctx.fillRect(42, 126, S - 84, 224);
  for (let y = 140; y < 338; y += 22) {
    ctx.fillStyle = '#47586e';
    ctx.fillRect(54, y, S - 108, 11);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.22)';
    ctx.fillRect(54, y, S - 108, 2);
    ctx.fillStyle = '#090e15';
    ctx.fillRect(54, y + 11, S - 108, 8);
  }

  // Painted diagonal white/amber tactical stripe band
  ctx.save();
  ctx.beginPath();
  ctx.rect(42, 384, S - 84, 72);
  ctx.clip();
  ctx.fillStyle = '#293545';
  ctx.fillRect(42, 384, S - 84, 72);

  for (let x = 22; x < 240; x += 48) {
    ctx.fillStyle = x % 96 === 22 ? '#f1f5f9' : '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(x, 456);
    ctx.lineTo(x + 22, 456);
    ctx.lineTo(x + 56, 384);
    ctx.lineTo(x + 34, 384);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = '#121923';
  ctx.lineWidth = 3;
  ctx.strokeRect(42, 384, S - 84, 72);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '900 32px sans-serif';
  ctx.fillText('GEN-A', 292, 432);

  // Corner bolts + ground AO
  ctx.fillStyle = '#94a3b8';
  const bolts: [number, number][] = [
    [32, 32],
    [S - 32, 32],
    [32, S - 32],
    [S - 32, S - 32],
  ];
  for (const [rx, ry] of bolts) {
    ctx.beginPath();
    ctx.arc(rx, ry, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const botAo = ctx.createLinearGradient(0, S - 56, 0, S);
  botAo.addColorStop(0, 'rgba(10, 14, 22, 0)');
  botAo.addColorStop(1, 'rgba(10, 14, 22, 0.42)');
  ctx.fillStyle = botAo;
  ctx.fillRect(0, S - 56, S, 56);

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Venetian carved travertine ashlar stone (512x512) for archways & pillars.
 */
function buildArchTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  const rng = makeSeededRng(5055);

  ctx.fillStyle = '#cbbca3';
  ctx.fillRect(0, 0, S, S);

  const rows = 4;
  const cols = 3;
  const rh = S / rows;
  const cw = S / cols;

  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * cw + off;
      const by = r * rh;
      const d = Math.floor((rng() - 0.5) * 14);
      ctx.fillStyle = `rgb(${232 + d}, ${220 + d}, ${198 + d})`;
      ctx.fillRect(bx + 3, by + 3, cw - 6, rh - 6);

      ctx.fillStyle = 'rgba(255, 252, 245, 0.45)';
      ctx.fillRect(bx + 3, by + 3, cw - 6, 4);
      ctx.fillStyle = 'rgba(108, 90, 66, 0.24)';
      ctx.fillRect(bx + 3, by + rh - 6, cw - 6, 4);
    }
  }

  // Carved classical cornice bands at top & bottom
  ctx.fillStyle = '#c5b498';
  ctx.fillRect(0, 0, S, 20);
  ctx.fillRect(0, S - 20, S, 20);
  ctx.fillStyle = '#f6efe2';
  ctx.fillRect(0, 20, S, 4);
  ctx.fillStyle = 'rgba(84, 66, 46, 0.25)';
  ctx.fillRect(0, S - 24, S, 4);

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Sunlit Venetian limestone balustrade parapet (512x512).
 */
function buildTrimTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);

  const grad = ctx.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, '#f4ecdc');
  grad.addColorStop(0.18, '#e8dbc4');
  grad.addColorStop(0.84, '#d3c2a6');
  grad.addColorStop(1, '#ae9c82');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  // Carved recessed Venetian balustrade panels
  for (let x = 28; x < S; x += 128) {
    ctx.fillStyle = '#bda98c';
    ctx.fillRect(x, 86, 72, 336);
    ctx.fillStyle = '#dfd0b8';
    ctx.fillRect(x + 8, 94, 56, 320);
    ctx.strokeStyle = 'rgba(255, 252, 244, 0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 8, 94, 56, 320);
  }

  // Subtle warm terracotta molding accent under top coping
  ctx.fillStyle = '#c8724e';
  ctx.fillRect(0, 44, S, 12);
  ctx.fillStyle = 'rgba(72, 42, 24, 0.24)';
  ctx.fillRect(0, 56, S, 6);

  return finalizeTexture(canvas, anisotropy, { repeat: true, clampY: true });
}

/**
 * Mediterranean scalloped terracotta barrel roof tiles (512x512).
 */
function buildRoofTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  const rng = makeSeededRng(6066);

  ctx.fillStyle = '#9b4a30';
  ctx.fillRect(0, 0, S, S);

  const rows = 8;
  const cols = 10;
  const rh = S / rows;
  const cw = S / cols;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tx = c * cw;
      const ty = r * rh;
      const shade = Math.floor((rng() - 0.5) * 22);
      const tileGrad = ctx.createLinearGradient(tx, ty, tx + cw, ty);
      tileGrad.addColorStop(0, `rgb(${156 + shade}, ${72 + shade}, ${46 + shade})`);
      tileGrad.addColorStop(0.42, `rgb(${222 + shade}, ${124 + shade}, ${84 + shade})`);
      tileGrad.addColorStop(0.75, `rgb(${194 + shade}, ${96 + shade}, ${62 + shade})`);
      tileGrad.addColorStop(1, `rgb(${132 + shade}, ${58 + shade}, ${36 + shade})`);
      ctx.fillStyle = tileGrad;
      ctx.fillRect(tx + 1.5, ty + 1.5, cw - 3, rh - 3);

      // Curved terracotta lip shadow at bottom of each tile course
      ctx.fillStyle = 'rgba(46, 16, 8, 0.38)';
      ctx.fillRect(tx + 1.5, ty + rh - 8, cw - 3, 7);
    }
  }

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Sunlit Mediterranean window glass with painted sky-blue wooden mullions (512x512).
 */
function buildGlassTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);

  const grad = ctx.createLinearGradient(0, 0, S, S);
  grad.addColorStop(0, '#c7e8ff');
  grad.addColorStop(0.45, '#59a6e0');
  grad.addColorStop(1, '#265c8a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  // Soft diagonal sunlit specular reflections
  ctx.fillStyle = 'rgba(255, 252, 240, 0.24)';
  ctx.beginPath();
  ctx.moveTo(64, 0);
  ctx.lineTo(170, 0);
  ctx.lineTo(0, 170);
  ctx.lineTo(0, 64);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(310, 0);
  ctx.lineTo(374, 0);
  ctx.lineTo(0, 374);
  ctx.lineTo(0, 310);
  ctx.closePath();
  ctx.fill();

  // Mediterranean sky-blue wood mullions
  ctx.strokeStyle = '#3c688a';
  ctx.lineWidth = 20;
  ctx.strokeRect(10, 10, S - 20, S - 20);
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(S / 2, 0);
  ctx.lineTo(S / 2, S);
  ctx.moveTo(0, S / 2);
  ctx.lineTo(S, S / 2);
  ctx.stroke();

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Site A / B tactical painted floor boundary & crisp stenciled marker (512x512).
 * Clean semi-transparent treatment so sunlit Ascent flagstones shine right through!
 */
function buildSiteDecalTexture(siteId: 'A' | 'B', anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  const accent = siteId === 'A' ? '#ff4655' : '#f59e0b';
  const accentSoft = siteId === 'A' ? 'rgba(255, 70, 85, 0.08)' : 'rgba(245, 158, 11, 0.08)';

  ctx.clearRect(0, 0, S, S);

  // Subtle floor zone tint
  ctx.fillStyle = accentSoft;
  ctx.fillRect(14, 14, S - 28, S - 28);

  // Crisp outer dashed tactical boundary
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.setLineDash([32, 16]);
  ctx.strokeRect(18, 18, S - 36, S - 36);
  ctx.setLineDash([]);

  // Heavy painted corner L-brackets
  ctx.fillStyle = accent;
  const arm = 62;
  const thick = 14;
  ctx.fillRect(12, 12, arm, thick);
  ctx.fillRect(12, 12, thick, arm);
  ctx.fillRect(S - 12 - arm, 12, arm, thick);
  ctx.fillRect(S - 12 - thick, 12, thick, arm);
  ctx.fillRect(12, S - 12 - thick, arm, thick);
  ctx.fillRect(12, S - 12 - arm, thick, arm);
  ctx.fillRect(S - 12 - arm, S - 12 - thick, arm, thick);
  ctx.fillRect(S - 12 - thick, S - 12 - arm, thick, arm);

  // Crisp stenciled label
  ctx.fillStyle = 'rgba(255, 250, 240, 0.85)';
  ctx.font = '900 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PLANT ZONE', S / 2, 70);

  // Clean stenciled SITE emblem
  ctx.save();
  ctx.fillStyle = 'rgba(15, 25, 35, 0.42)';
  ctx.beginPath();
  ctx.arc(S / 2, S / 2 + 4, 108, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 9;
  ctx.stroke();

  ctx.fillStyle = '#fffaf0';
  ctx.font = '900 148px sans-serif';
  ctx.fillText(siteId, S / 2, S / 2 + 12);
  ctx.restore();

  // Tactical chevrons
  ctx.strokeStyle = accent;
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 3; i++) {
    const cx = S / 2 + (i - 1) * 68;
    const cy = S - 62;
    ctx.beginPath();
    ctx.moveTo(cx - 18, cy + 10);
    ctx.lineTo(cx, cy - 10);
    ctx.lineTo(cx + 18, cy + 10);
    ctx.stroke();
  }

  return finalizeTexture(canvas, anisotropy, { repeat: false });
}

/**
 * Sleek Riot VALORANT Buy Phase translucent vertical energy sheet (512x512):
 * Clean glowing cyan-teal gradient strongest along bottom floor emitter,
 * ultra-fine diagonal energy scanlines & luminous vertical wisps — NO bulky hex grid!
 */
function buildBuyBarrierTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);

  ctx.clearRect(0, 0, S, S);

  // Smooth sleek Riot VALORANT energy field gradient (crisp cyan glass sheen, never blows out floor!)
  const vGrad = ctx.createLinearGradient(0, 0, 0, S);
  vGrad.addColorStop(0.0, 'rgba(14, 165, 233, 0.02)');
  vGrad.addColorStop(0.45, 'rgba(34, 211, 238, 0.09)');
  vGrad.addColorStop(0.84, 'rgba(56, 189, 248, 0.22)');
  vGrad.addColorStop(0.96, 'rgba(56, 189, 248, 0.42)');
  vGrad.addColorStop(1.0, 'rgba(165, 243, 252, 0.62)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, S, S);

  // Subtle vertical luminous plasma wisps
  for (let x = 24; x < S; x += 64) {
    const wg = ctx.createLinearGradient(x, S, x, 64);
    wg.addColorStop(0, 'rgba(186, 230, 253, 0.22)');
    wg.addColorStop(0.6, 'rgba(56, 189, 248, 0.06)');
    wg.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = wg;
    ctx.fillRect(x, 64, 18, S - 64);
  }

  // Ultra-fine diagonal holographic scanlines
  ctx.strokeStyle = 'rgba(207, 250, 254, 0.16)';
  ctx.lineWidth = 1.5;
  for (let i = -S; i < S * 2; i += 24) {
    ctx.beginPath();
    ctx.moveTo(i, S);
    ctx.lineTo(i + S * 0.45, 0);
    ctx.stroke();
  }

  // Crisp bright horizontal energy pulse lines near lower half
  ctx.fillStyle = 'rgba(224, 249, 255, 0.34)';
  ctx.fillRect(0, S - 10, S, 6);
  ctx.fillStyle = 'rgba(165, 243, 252, 0.24)';
  ctx.fillRect(0, S - 68, S, 2);
  ctx.fillRect(0, S - 154, S, 2);

  return finalizeTexture(canvas, anisotropy, { repeat: true, clampY: true });
}

/**
 * Rich faceted glacial crystal specular texture for Sage's sculpted Ice Wall (512x512).
 */
function buildIceWallTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  const rng = makeSeededRng(8088);

  const grad = ctx.createLinearGradient(0, 0, S * 0.85, S);
  grad.addColorStop(0.0, '#e6fbff');
  grad.addColorStop(0.28, '#93ebff');
  grad.addColorStop(0.62, '#38bdf8');
  grad.addColorStop(1.0, '#0e7490');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  // Sharp overlapping refractive crystal facets
  for (let i = 0; i < 42; i++) {
    const x1 = rng() * S;
    const y1 = rng() * S;
    const size = 46 + rng() * 120;
    const bright = rng() > 0.46;
    ctx.fillStyle = bright
      ? `rgba(238, 253, 255, ${0.18 + rng() * 0.3})`
      : `rgba(8, 86, 118, ${0.16 + rng() * 0.26})`;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + (rng() - 0.5) * size * 1.8, y1 + (rng() - 0.5) * size * 2.2);
    ctx.lineTo(x1 + (rng() - 0.5) * size * 1.8, y1 + (rng() - 0.5) * size * 2.2);
    ctx.closePath();
    ctx.fill();
  }

  // Crisp bright internal frost veins & specular crystal ridges
  ctx.strokeStyle = 'rgba(240, 253, 255, 0.82)';
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 16; i++) {
    let px = rng() * S;
    let py = rng() * S;
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (let s = 0; s < 5; s++) {
      px += (rng() - 0.5) * 96;
      py += (rng() - 0.35) * 96;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Subtle emerald-cyan Radianite refraction tint along ridges
  const jadeGlow = ctx.createRadialGradient(S * 0.45, S * 0.35, 18, S * 0.45, S * 0.35, S * 0.55);
  jadeGlow.addColorStop(0, 'rgba(167, 243, 208, 0.32)');
  jadeGlow.addColorStop(1, 'rgba(14, 116, 144, 0)');
  ctx.fillStyle = jadeGlow;
  ctx.fillRect(0, 0, S, S);

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Progressive dark glacial shatter cracks overlaid as Sage's Ice Wall takes bullet damage (512x512).
 */
function buildIceCrackTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  const rng = makeSeededRng(8099);

  ctx.clearRect(0, 0, S, S);
  const hubs: [number, number][] = [
    [S * 0.5, S * 0.46],
    [S * 0.28, S * 0.68],
    [S * 0.72, S * 0.32],
  ];

  for (const [cx, cy] of hubs) {
    ctx.strokeStyle = 'rgba(6, 36, 56, 0.94)';
    ctx.lineWidth = 6;
    for (let i = 0; i < 9; i++) {
      const angle = (i / 9) * Math.PI * 2 + (rng() - 0.5) * 0.38;
      let px = cx;
      let py = cy;
      ctx.beginPath();
      ctx.moveTo(px, py);
      for (let seg = 1; seg <= 4; seg++) {
        const dist = seg * 46;
        px = cx + Math.cos(angle + (rng() - 0.5) * 0.26) * dist;
        py = cy + Math.sin(angle + (rng() - 0.5) * 0.26) * dist;
        ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // Crisp bright frost stress fractures beside cracks
    ctx.strokeStyle = 'rgba(232, 254, 255, 0.88)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 48, 0, Math.PI * 2);
    ctx.arc(cx, cy, 102, 0, Math.PI * 2);
    ctx.stroke();
  }

  return finalizeTexture(canvas, anisotropy, { repeat: false });
}

/**
 * Frosted crystalline circular slow ground field for Sage Slow Orb & ice wall frost mist (512x512).
 */
function buildIceFloorTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  const cx = S / 2;
  const cy = S / 2;
  const rng = makeSeededRng(8101);

  ctx.clearRect(0, 0, S, S);

  const rad = ctx.createRadialGradient(cx, cy, 24, cx, cy, S * 0.48);
  rad.addColorStop(0, 'rgba(207, 250, 254, 0.84)');
  rad.addColorStop(0.55, 'rgba(56, 189, 248, 0.56)');
  rad.addColorStop(0.86, 'rgba(14, 165, 233, 0.24)');
  rad.addColorStop(1, 'rgba(14, 165, 233, 0)');
  ctx.fillStyle = rad;
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.48, 0, Math.PI * 2);
  ctx.fill();

  // Sharp crystal fracture spokes radiating from center
  ctx.strokeStyle = 'rgba(240, 253, 255, 0.86)';
  ctx.lineWidth = 3.5;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + (rng() - 0.5) * 0.16;
    const r0 = 28 + rng() * 58;
    const r1 = 152 + rng() * 82;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a + 0.06) * r1, cy + Math.sin(a + 0.06) * r1);
    ctx.stroke();
  }

  return finalizeTexture(canvas, anisotropy, { repeat: false });
}

/**
 * Swirling soft cloud noise textures (kept as backup & supplemental texture for smoke VFX).
 */
function buildSmokeSwirlTexture(
  kind: 'omen' | 'jett' | 'brimstone',
  anisotropy: number,
): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  const rng = makeSeededRng(kind === 'omen' ? 9011 : kind === 'jett' ? 9022 : 9033);

  if (kind === 'omen') {
    const bg = ctx.createLinearGradient(0, 0, S, S);
    bg.addColorStop(0, '#09061a');
    bg.addColorStop(0.5, '#241054');
    bg.addColorStop(1, '#0d0724');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, S, S);

    for (let i = 0; i < 72; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const r = 34 + rng() * 82;
      const g = ctx.createRadialGradient(x, y, 4, x, y, r);
      const bright = rng() > 0.5;
      g.addColorStop(0, bright ? 'rgba(139, 92, 246, 0.42)' : 'rgba(9, 6, 24, 0.72)');
      g.addColorStop(1, 'rgba(30, 15, 72, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'brimstone') {
    const bg = ctx.createLinearGradient(0, 0, S, S);
    bg.addColorStop(0, '#2a221c');
    bg.addColorStop(0.5, '#46372c');
    bg.addColorStop(1, '#1f1915');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, S, S);

    for (let i = 0; i < 84; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const r = 32 + rng() * 88;
      const g = ctx.createRadialGradient(x, y, 4, x, y, r);
      const roll = rng();
      if (roll > 0.72) {
        g.addColorStop(0, 'rgba(249, 115, 22, 0.34)');
        g.addColorStop(1, 'rgba(124, 45, 18, 0)');
      } else if (roll > 0.36) {
        g.addColorStop(0, 'rgba(120, 102, 86, 0.48)');
        g.addColorStop(1, 'rgba(62, 50, 40, 0)');
      } else {
        g.addColorStop(0, 'rgba(22, 18, 15, 0.74)');
        g.addColorStop(1, 'rgba(22, 18, 15, 0)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    const bg = ctx.createLinearGradient(0, 0, S, S);
    bg.addColorStop(0, '#edf6fc');
    bg.addColorStop(0.5, '#cfe2f2');
    bg.addColorStop(1, '#b4cde2');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, S, S);

    for (let i = 0; i < 72; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const r = 36 + rng() * 88;
      const g = ctx.createRadialGradient(x, y, 4, x, y, r);
      const bright = rng() > 0.42;
      g.addColorStop(0, bright ? 'rgba(255, 255, 255, 0.56)' : 'rgba(125, 165, 198, 0.28)');
      g.addColorStop(1, 'rgba(224, 242, 254, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Chamber's refined Art-Deco golden crystalline slow zone floor field (512x512).
 */
function buildGoldSlowFloorTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  const cx = S / 2;
  const cy = S / 2;

  ctx.clearRect(0, 0, S, S);

  const rad = ctx.createRadialGradient(cx, cy, 18, cx, cy, S * 0.48);
  rad.addColorStop(0, 'rgba(254, 240, 138, 0.72)');
  rad.addColorStop(0.48, 'rgba(234, 179, 8, 0.44)');
  rad.addColorStop(0.84, 'rgba(161, 98, 7, 0.26)');
  rad.addColorStop(1, 'rgba(161, 98, 7, 0)');
  ctx.fillStyle = rad;
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.48, 0, Math.PI * 2);
  ctx.fill();

  // Crisp Art-Deco geometric concentric hexagons & radiant filigree spokes
  const drawPoly = (r: number, sides: number, rot: number, stroke: string, lw: number) => {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.beginPath();
    for (let i = 0; i <= sides; i++) {
      const a = rot + (i / sides) * Math.PI * 2;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  };

  drawPoly(228, 12, 0, 'rgba(253, 224, 71, 0.88)', 5);
  drawPoly(186, 6, Math.PI / 6, 'rgba(250, 204, 21, 0.65)', 3.5);
  drawPoly(118, 6, 0, 'rgba(254, 249, 195, 0.82)', 3);

  ctx.strokeStyle = 'rgba(254, 240, 138, 0.78)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 42, cy + Math.sin(a) * 42);
    ctx.lineTo(cx + Math.cos(a) * 224, cy + Math.sin(a) * 224);
    ctx.stroke();
  }

  return finalizeTexture(canvas, anisotropy, { repeat: false });
}

/**
 * Brimstone Stim Beacon pulsing amber-teal tactical aura ring (512x512).
 */
function buildStimRingTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  const cx = S / 2;
  const cy = S / 2;

  ctx.clearRect(0, 0, S, S);

  const glow = ctx.createRadialGradient(cx, cy, 36, cx, cy, S * 0.49);
  glow.addColorStop(0, 'rgba(45, 212, 191, 0.26)');
  glow.addColorStop(0.68, 'rgba(249, 115, 22, 0.14)');
  glow.addColorStop(0.9, 'rgba(251, 146, 60, 0.56)');
  glow.addColorStop(0.97, 'rgba(45, 212, 191, 0.75)');
  glow.addColorStop(1, 'rgba(45, 212, 191, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.49, 0, Math.PI * 2);
  ctx.fill();

  // Crisp segmented outer tactical boundary arcs
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.92)';
  ctx.lineWidth = 8;
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI * 2 + 0.08;
    const a1 = ((i + 1) / 8) * Math.PI * 2 - 0.08;
    ctx.beginPath();
    ctx.arc(cx, cy, 232, a0, a1);
    ctx.stroke();
  }

  // Inner teal speed-boost ring
  ctx.strokeStyle = 'rgba(94, 234, 212, 0.85)';
  ctx.lineWidth = 4;
  ctx.setLineDash([18, 14]);
  ctx.beginPath();
  ctx.arc(cx, cy, 178, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Tactical upward chevrons around ring indicating rapid-fire buff
  ctx.strokeStyle = 'rgba(254, 240, 138, 0.88)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * 140, cy + Math.sin(a) * 140);
    ctx.rotate(a + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(-14, 8);
    ctx.lineTo(0, -8);
    ctx.lineTo(14, 8);
    ctx.stroke();
    ctx.restore();
  }

  return finalizeTexture(canvas, anisotropy, { repeat: false });
}

/**
 * Brimstone Orbital Strike high-contrast crimson-amber target warning reticle (512x512).
 */
function buildOrbitalWarningTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  const cx = S / 2;
  const cy = S / 2;

  ctx.clearRect(0, 0, S, S);

  const fill = ctx.createRadialGradient(cx, cy, 12, cx, cy, S * 0.49);
  fill.addColorStop(0, 'rgba(255, 237, 213, 0.65)');
  fill.addColorStop(0.28, 'rgba(249, 115, 22, 0.48)');
  fill.addColorStop(0.75, 'rgba(220, 38, 38, 0.34)');
  fill.addColorStop(0.94, 'rgba(239, 68, 68, 0.78)');
  fill.addColorStop(1, 'rgba(239, 68, 68, 0)');
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.49, 0, Math.PI * 2);
  ctx.fill();

  // Heavy danger perimeter ring + dashed inner lock-on circles
  ctx.strokeStyle = 'rgba(254, 215, 170, 0.96)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, 236, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(249, 115, 22, 0.9)';
  ctx.lineWidth = 5;
  ctx.setLineDash([28, 14]);
  ctx.beginPath();
  ctx.arc(cx, cy, 176, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = 'rgba(255, 251, 235, 0.92)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 88, 0, Math.PI * 2);
  ctx.stroke();

  // Tactical orbital crosshair axes
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 56, cy + Math.sin(a) * 56);
    ctx.lineTo(cx + Math.cos(a) * 238, cy + Math.sin(a) * 238);
    ctx.stroke();
  }

  return finalizeTexture(canvas, anisotropy, { repeat: false });
}

/**
 * Stylized crisp VALORANT Phoenix flame sheet (512x512).
 */
function buildFlameSheetTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);

  ctx.clearRect(0, 0, S, S);

  const tongues = [
    { x: 92, w: 124, h: 392, color: '#ea580c' },
    { x: 204, w: 144, h: 468, color: '#f97316' },
    { x: 328, w: 136, h: 432, color: '#ea580c' },
    { x: 428, w: 108, h: 356, color: '#dc2626' },
  ];

  for (const t of tongues) {
    const g = ctx.createLinearGradient(t.x, S, t.x, S - t.h);
    g.addColorStop(0, '#fef08a');
    g.addColorStop(0.28, '#fb923c');
    g.addColorStop(0.68, t.color);
    g.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(t.x - t.w * 0.55, S);
    ctx.quadraticCurveTo(t.x - t.w * 0.6, S - t.h * 0.55, t.x, S - t.h);
    ctx.quadraticCurveTo(t.x + t.w * 0.6, S - t.h * 0.55, t.x + t.w * 0.55, S);
    ctx.closePath();
    ctx.fill();
  }

  const core = ctx.createLinearGradient(0, S, 0, S - 180);
  core.addColorStop(0, 'rgba(255, 251, 235, 0.96)');
  core.addColorStop(0.5, 'rgba(253, 224, 71, 0.72)');
  core.addColorStop(1, 'rgba(249, 115, 22, 0)');
  ctx.fillStyle = core;
  ctx.fillRect(16, S - 180, S - 32, 180);

  return finalizeTexture(canvas, anisotropy, { repeat: false });
}

/**
 * Vibrant Golden-Hour Mediterranean Ascent Sky Dome (1024x512):
 * Radiant cerulean zenith (#2264b5) -> luminous azure (#5ca9ef) -> warm sunlit ivory-peach
 * horizon (#f9d8b3), sculpted painterly VALORANT cumulus clouds with golden undersides
 * and crisp bright sun halo!
 */
function buildSkyDomeTexture(anisotropy: number): THREE.CanvasTexture {
  const W = 1024;
  const H = 512;
  const { canvas, ctx } = createCanvas(W, H);
  const rng = makeSeededRng(1008);

  const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
  skyGrad.addColorStop(0.0, '#1a4f96');
  skyGrad.addColorStop(0.14, '#2264b5');
  skyGrad.addColorStop(0.32, '#5ca9ef');
  skyGrad.addColorStop(0.45, '#9ed0f9');
  skyGrad.addColorStop(0.52, '#f9d8b3');
  skyGrad.addColorStop(0.58, '#fce6c7');
  skyGrad.addColorStop(0.68, '#d9c4ad');
  skyGrad.addColorStop(1.0, '#8e9eb4');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, W, H);

  // Radiant golden Mediterranean sun halo & atmospheric bloom
  const sunX = W * 0.27;
  const sunY = H * 0.41;

  const wideGlow = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, 240);
  wideGlow.addColorStop(0, 'rgba(255, 250, 230, 0.85)');
  wideGlow.addColorStop(0.22, 'rgba(255, 232, 182, 0.52)');
  wideGlow.addColorStop(0.55, 'rgba(252, 200, 148, 0.18)');
  wideGlow.addColorStop(1, 'rgba(252, 200, 148, 0)');
  ctx.fillStyle = wideGlow;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 240, 0, Math.PI * 2);
  ctx.fill();

  const innerHalo = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 72);
  innerHalo.addColorStop(0, 'rgba(255, 255, 245, 1)');
  innerHalo.addColorStop(0.36, 'rgba(255, 245, 212, 0.88)');
  innerHalo.addColorStop(1, 'rgba(255, 224, 168, 0)');
  ctx.fillStyle = innerHalo;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 72, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fffff6';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 20, 0, Math.PI * 2);
  ctx.fill();

  // Stylized painterly VALORANT layered cumulus cloud banks around the horizon
  const drawCumulusCluster = (cx: number, cy: number, scale: number) => {
    const puffs = [
      { dx: -44, dy: 8, rx: 44, ry: 18 },
      { dx: 48, dy: 9, rx: 42, ry: 16 },
      { dx: -16, dy: -6, rx: 52, ry: 25 },
      { dx: 20, dy: -2, rx: 48, ry: 22 },
      { dx: 0, dy: 12, rx: 74, ry: 16 },
    ];

    // Cool sky-lavender shadowed cloud belly
    ctx.fillStyle = 'rgba(154, 178, 212, 0.42)';
    for (const p of puffs) {
      ctx.beginPath();
      ctx.ellipse(
        cx + p.dx * scale,
        cy + (p.dy + 7) * scale,
        p.rx * scale * 0.96,
        p.ry * scale * 0.72,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }

    // Warm golden-peach sun-bounced underside
    ctx.fillStyle = 'rgba(248, 206, 166, 0.58)';
    for (const p of puffs) {
      ctx.beginPath();
      ctx.ellipse(
        cx + (p.dx - 2) * scale,
        cy + (p.dy + 3) * scale,
        p.rx * scale * 0.94,
        p.ry * scale * 0.78,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }

    // Crisp sunlit ivory-white cloud crown
    ctx.fillStyle = 'rgba(255, 250, 240, 0.86)';
    for (const p of puffs) {
      ctx.beginPath();
      ctx.ellipse(
        cx + p.dx * scale,
        cy + (p.dy - 2) * scale,
        p.rx * scale * 0.88,
        p.ry * scale * 0.76,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  };

  for (let i = 0; i < 16; i++) {
    const cx = (i / 16) * W + (rng() - 0.5) * 44;
    const cy = H * (0.29 + rng() * 0.19);
    const scale = 0.65 + rng() * 0.85;
    drawCumulusCluster(cx, cy, scale);
    // Wrap near seam for seamless 360 dome
    if (cx < 120) drawCumulusCluster(cx + W, cy, scale);
    if (cx > W - 120) drawCumulusCluster(cx - W, cy, scale);
  }

  return finalizeTexture(canvas, anisotropy, { repeat: false });
}

/**
 * Clean architectural Venetian/VALORANT wall signage plaque ('A' | 'B' | 'MID') (512x512).
 */
function buildSiteBannerTexture(label: 'A' | 'B' | 'MID', anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  const accent = label === 'A' ? '#ff4655' : label === 'B' ? '#f59e0b' : '#38bdf8';

  // Matte weathered obsidian plaque with warm parchment border
  ctx.fillStyle = '#141e29';
  ctx.fillRect(0, 0, S, S);

  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, S, 44);
  ctx.fillRect(0, S - 44, S, 44);

  ctx.strokeStyle = '#efe3cd';
  ctx.lineWidth = 10;
  ctx.strokeRect(24, 68, S - 48, S - 136);

  // Subtle corner bolts
  ctx.fillStyle = '#94a3b8';
  for (const [bx, by] of [
    [42, 86],
    [S - 42, 86],
    [42, S - 86],
    [S - 42, S - 86],
  ] as [number, number][]) {
    ctx.beginPath();
    ctx.arc(bx, by, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#f8f4ec';
  ctx.font = label === 'MID' ? '900 164px sans-serif' : '900 256px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, S / 2, S / 2 + 12);

  return finalizeTexture(canvas, anisotropy, { repeat: false });
}

export function createValorantTextures(anisotropy = 4): ValTextureBundle {
  const materials: Record<ValBoxMaterial, THREE.CanvasTexture> = {
    sandstone: buildSandstoneTexture(anisotropy),
    slate: buildSlateTexture(anisotropy),
    radianite: buildRadianiteTexture(anisotropy),
    wood: buildWoodTexture(anisotropy),
    brick: buildBrickTexture(anisotropy),
    metal: buildMetalTexture(anisotropy),
    arch: buildArchTexture(anisotropy),
    trim: buildTrimTexture(anisotropy),
    glass: buildGlassTexture(anisotropy),
    roof: buildRoofTexture(anisotropy),
  };

  const floor = buildFloorTexture(anisotropy);
  const siteDecalA = buildSiteDecalTexture('A', anisotropy);
  const siteDecalB = buildSiteDecalTexture('B', anisotropy);
  const buyBarrier = buildBuyBarrierTexture(anisotropy);
  const iceWall = buildIceWallTexture(anisotropy);
  const iceCrack = buildIceCrackTexture(anisotropy);
  const iceFloor = buildIceFloorTexture(anisotropy);
  const smokeSwirlOmen = buildSmokeSwirlTexture('omen', anisotropy);
  const smokeSwirlJett = buildSmokeSwirlTexture('jett', anisotropy);
  const smokeSwirlBrimstone = buildSmokeSwirlTexture('brimstone', anisotropy);
  const goldSlowFloor = buildGoldSlowFloorTexture(anisotropy);
  const stimRing = buildStimRingTexture(anisotropy);
  const orbitalWarning = buildOrbitalWarningTexture(anisotropy);
  const flameSheet = buildFlameSheetTexture(anisotropy);
  const skyDome = buildSkyDomeTexture(anisotropy);
  const bannerA = buildSiteBannerTexture('A', anisotropy);
  const bannerB = buildSiteBannerTexture('B', anisotropy);
  const bannerMid = buildSiteBannerTexture('MID', anisotropy);

  const allTextures: THREE.Texture[] = [
    ...Object.values(materials),
    floor,
    siteDecalA,
    siteDecalB,
    buyBarrier,
    iceWall,
    iceCrack,
    iceFloor,
    smokeSwirlOmen,
    smokeSwirlJett,
    smokeSwirlBrimstone,
    goldSlowFloor,
    stimRing,
    orbitalWarning,
    flameSheet,
    skyDome,
    bannerA,
    bannerB,
    bannerMid,
  ];

  return {
    materials,
    floor,
    siteDecalA,
    siteDecalB,
    buyBarrier,
    iceWall,
    iceCrack,
    iceFloor,
    smokeSwirlOmen,
    smokeSwirlJett,
    smokeSwirlBrimstone,
    goldSlowFloor,
    stimRing,
    orbitalWarning,
    flameSheet,
    skyDome,
    bannerA,
    bannerB,
    bannerMid,
    dispose: () => {
      for (const tex of allTextures) {
        tex.dispose();
      }
    },
  };
}
