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
  flameSheet: THREE.CanvasTexture;
  skyDome: THREE.CanvasTexture;
  bannerA: THREE.CanvasTexture;
  bannerB: THREE.CanvasTexture;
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

function drawSubtlePlaster(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
  alphaLight: number,
  alphaDark: number,
): void {
  const rng = makeSeededRng(seed);
  for (let i = 0; i < 65; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const rx = 14 + rng() * 34;
    const ry = 8 + rng() * 20;
    const isLight = rng() > 0.45;
    ctx.fillStyle = isLight ? `rgba(255, 248, 232, ${alphaLight})` : `rgba(116, 86, 56, ${alphaDark})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Ascent Venetian warm cream/ochre stucco wall with terracotta cornice,
 * crisp crimson-white VALORANT tactical band, and dark slate concrete wainscot.
 */
function buildSandstoneTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);

  // Upper Venetian warm cream stucco
  const stuccoGrad = ctx.createLinearGradient(0, 0, 0, 174);
  stuccoGrad.addColorStop(0, '#eadbc2');
  stuccoGrad.addColorStop(0.55, '#e2cea9');
  stuccoGrad.addColorStop(1, '#d4bc94');
  ctx.fillStyle = stuccoGrad;
  ctx.fillRect(0, 0, S, 174);

  drawSubtlePlaster(ctx, S, 168, 101, 0.14, 0.06);

  // Top terracotta cornice molding
  ctx.fillStyle = '#b95d3e';
  ctx.fillRect(0, 0, S, 14);
  ctx.fillStyle = '#d98462';
  ctx.fillRect(0, 0, S, 4);
  ctx.fillStyle = '#8d3f27';
  ctx.fillRect(0, 14, S, 5);
  // Dentil brackets under cornice
  ctx.fillStyle = '#c87354';
  for (let x = 4; x < S; x += 24) {
    ctx.fillRect(x, 19, 10, 7);
    ctx.fillStyle = 'rgba(40, 24, 16, 0.22)';
    ctx.fillRect(x, 26, 10, 3);
    ctx.fillStyle = '#c87354';
  }

  // Subtle vertical architectural plaster seams
  ctx.strokeStyle = 'rgba(128, 98, 66, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(128, 28);
  ctx.lineTo(128, 164);
  ctx.stroke();

  // Crisp crimson-white VALORANT tactical stripe band
  ctx.fillStyle = '#f8f4ec';
  ctx.fillRect(0, 154, S, 18);
  ctx.fillStyle = '#ff4655';
  ctx.fillRect(0, 158, S, 9);
  ctx.fillStyle = '#0f1923';
  for (let x = 0; x < S; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x + 42, 158);
    ctx.lineTo(x + 56, 158);
    ctx.lineTo(x + 48, 167);
    ctx.lineTo(x + 34, 167);
    ctx.closePath();
    ctx.fill();
  }

  // Dark slate concrete wainscot (bottom 32%)
  const wainscotGrad = ctx.createLinearGradient(0, 172, 0, S);
  wainscotGrad.addColorStop(0, '#445266');
  wainscotGrad.addColorStop(0.15, '#374355');
  wainscotGrad.addColorStop(1, '#26303f');
  ctx.fillStyle = wainscotGrad;
  ctx.fillRect(0, 172, S, S - 172);

  // Wainscot bevel cap & vertical expansion joints
  ctx.fillStyle = '#62748c';
  ctx.fillRect(0, 172, S, 3);
  ctx.fillStyle = '#1b2430';
  ctx.fillRect(0, 175, S, 2);

  for (let x = 0; x < S; x += 64) {
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(x, 177, 2, S - 177);
    ctx.fillStyle = 'rgba(203, 213, 225, 0.16)';
    ctx.fillRect(x + 2, 177, 1, S - 177);
    // Corner anchor bolts
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.arc(x + 9, 188, 2.3, 0, Math.PI * 2);
    ctx.arc(x + 55, 188, 2.3, 0, Math.PI * 2);
    ctx.arc(x + 9, 242, 2.3, 0, Math.PI * 2);
    ctx.arc(x + 55, 242, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ground ambient occlusion band
  const aoGrad = ctx.createLinearGradient(0, S - 22, 0, S);
  aoGrad.addColorStop(0, 'rgba(15, 23, 42, 0)');
  aoGrad.addColorStop(1, 'rgba(15, 23, 42, 0.42)');
  ctx.fillStyle = aoGrad;
  ctx.fillRect(0, S - 22, S, 22);

  return finalizeTexture(canvas, anisotropy, { repeat: true, clampY: true });
}

/**
 * Clean VALORANT slate architectural stone/concrete with crisp beveled panels.
 */
function buildSlateTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);
  const rng = makeSeededRng(202);

  ctx.fillStyle = '#475468';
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
      const tone = Math.floor((rng() - 0.5) * 16);
      ctx.fillStyle = `rgb(${71 + tone}, ${84 + tone}, ${103 + tone})`;
      ctx.fillRect(bx + 2, by + 2, cw - 4, rh - 4);

      // Subtle bevel highlight & shadow
      ctx.fillStyle = 'rgba(226, 232, 240, 0.14)';
      ctx.fillRect(bx + 2, by + 2, cw - 4, 2);
      ctx.fillRect(bx + 2, by + 2, 2, rh - 4);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.fillRect(bx + 2, by + rh - 4, cw - 4, 2);
      ctx.fillRect(bx + cw - 4, by + 2, 2, rh - 4);
    }
  }

  // Subtle metallic tie-rod holes
  ctx.fillStyle = '#1e293b';
  for (let r = 0; r < rows; r++) {
    const y = r * rh + rh * 0.5;
    for (let x = 22; x < S; x += 64) {
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Iconic Kingdom Industries Radianite crate:
 * dark gunmetal riveted frame, glowing emerald Radianite core slats, steel ribs,
 * and yellow-black hazard stripe base.
 */
function buildRadianiteTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);

  // Outer gunmetal frame
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, S, S);

  // Beveled frame highlight
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, S - 8, S - 8);

  // Recessed interior cavity
  ctx.fillStyle = '#0b1320';
  ctx.fillRect(22, 24, S - 44, 174);

  // Glowing emerald Radianite core slats
  const coreGrad = ctx.createLinearGradient(28, 28, S - 28, 192);
  coreGrad.addColorStop(0, '#059669');
  coreGrad.addColorStop(0.45, '#10b981');
  coreGrad.addColorStop(0.75, '#6ee7b7');
  coreGrad.addColorStop(1, '#10b981');
  ctx.fillStyle = coreGrad;
  ctx.fillRect(28, 30, S - 56, 162);

  // Luminous vertical Radianite energy veins
  for (let x = 36; x < S - 36; x += 36) {
    const glow = ctx.createLinearGradient(x, 30, x + 22, 30);
    glow.addColorStop(0, 'rgba(6, 78, 59, 0.35)');
    glow.addColorStop(0.5, 'rgba(167, 243, 208, 0.65)');
    glow.addColorStop(1, 'rgba(6, 78, 59, 0.35)');
    ctx.fillStyle = glow;
    ctx.fillRect(x, 30, 22, 162);
  }

  // Protective vertical steel ribs over glowing Radianite core
  for (let x = 58; x < S - 40; x += 44) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x, 24, 12, 174);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(x + 2, 24, 2, 174);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x + 10, 24, 2, 174);
  }

  // Horizontal central Kingdom clasp bar
  ctx.fillStyle = '#334155';
  ctx.fillRect(18, 102, S - 36, 20);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(18, 102, S - 36, 2);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(18, 120, S - 36, 2);

  // Kingdom diamond emblem in center
  ctx.save();
  ctx.translate(S / 2, 112);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-10, -10, 20, 20);
  ctx.strokeStyle = '#6ee7b7';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(-7, -7, 14, 14);
  ctx.restore();

  // Hazard yellow-black diagonal stripe along base
  ctx.save();
  ctx.beginPath();
  ctx.rect(18, 210, S - 36, 24);
  ctx.clip();
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(18, 210, S - 36, 24);
  ctx.fillStyle = '#111827';
  for (let x = -24; x < S + 24; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 234);
    ctx.lineTo(x + 14, 234);
    ctx.lineTo(x + 28, 210);
    ctx.lineTo(x + 14, 210);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 210, S - 36, 24);

  // Corner steel reinforcement brackets + rivets
  const corners: [number, number][] = [
    [0, 0],
    [S - 26, 0],
    [0, S - 26],
    [S - 26, S - 26],
  ];
  for (const [cx, cy] of corners) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(cx, cy, 26, 26);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx + 1, cy + 1, 24, 24);
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(cx + 13, cy + 13, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Tactical warm pine cargo crate with planks, diagonal cross-brace, bevels & iron corner plates.
 */
function buildWoodTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);
  const rng = makeSeededRng(303);

  ctx.fillStyle = '#a87442';
  ctx.fillRect(0, 0, S, S);

  // Horizontal pine planks inside crate
  const plankCount = 6;
  const ph = (S - 44) / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const py = 22 + i * ph;
    const delta = Math.floor((rng() - 0.5) * 18);
    ctx.fillStyle = `rgb(${168 + delta}, ${117 + Math.floor(delta * 0.7)}, ${66 + Math.floor(delta * 0.5)})`;
    ctx.fillRect(22, py, S - 44, ph - 2);
    // Subtle wood grain lines
    ctx.strokeStyle = 'rgba(84, 51, 24, 0.22)';
    ctx.lineWidth = 1.2;
    for (let g = 0; g < 3; g++) {
      const gy = py + 5 + g * (ph * 0.28);
      ctx.beginPath();
      ctx.moveTo(22, gy);
      ctx.bezierCurveTo(90, gy + (rng() - 0.5) * 4, 165, gy + (rng() - 0.5) * 4, S - 22, gy);
      ctx.stroke();
    }
    ctx.fillStyle = '#5a361a';
    ctx.fillRect(22, py + ph - 2, S - 44, 2);
  }

  // Diagonal cross-brace timber
  ctx.save();
  ctx.beginPath();
  ctx.rect(22, 22, S - 44, S - 44);
  ctx.clip();
  ctx.strokeStyle = '#8b5a2b';
  ctx.lineWidth = 26;
  ctx.beginPath();
  ctx.moveTo(16, S - 16);
  ctx.lineTo(S - 16, 16);
  ctx.stroke();
  ctx.strokeStyle = '#c48d55';
  ctx.lineWidth = 20;
  ctx.beginPath();
  ctx.moveTo(16, S - 16);
  ctx.lineTo(S - 16, 16);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(72, 42, 18, 0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(6, S - 28);
  ctx.lineTo(S - 28, 6);
  ctx.moveTo(28, S - 6);
  ctx.lineTo(S - 6, 28);
  ctx.stroke();
  ctx.restore();

  // Outer timber frame border
  ctx.fillStyle = '#bd864e';
  ctx.fillRect(0, 0, S, 24);
  ctx.fillRect(0, S - 24, S, 24);
  ctx.fillRect(0, 0, 24, S);
  ctx.fillRect(S - 24, 0, 24, S);

  ctx.strokeStyle = '#5c3818';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, S - 4, S - 4);
  ctx.strokeRect(24, 24, S - 48, S - 48);

  // Iron corner plates & bolts
  const plates: [number, number][] = [
    [0, 0],
    [S - 28, 0],
    [0, S - 28],
    [S - 28, S - 28],
  ];
  for (const [px, py] of plates) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(px, py, 28, 28);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(px + 2, py + 2, 24, 3);
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(px + 14, py + 14, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Warm Venetian terracotta/ochre courtyard masonry brick with mortar grooves & sunlit highlights.
 */
function buildBrickTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);
  const rng = makeSeededRng(404);

  // Mortar background
  ctx.fillStyle = '#c8b8a2';
  ctx.fillRect(0, 0, S, S);

  const rows = 8;
  const cols = 4;
  const rh = S / rows;
  const cw = S / cols;

  const palette = ['#b85d43', '#c46b4c', '#a85239', '#cc7a56', '#9e4d37', '#bd6848'];
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * cw + offset;
      const by = r * rh;
      const color = palette[Math.floor(rng() * palette.length)] ?? '#b85d43';
      ctx.fillStyle = color;
      ctx.fillRect(bx + 2.5, by + 2.5, cw - 5, rh - 5);

      // Sunlit top highlight & shaded underside
      ctx.fillStyle = 'rgba(255, 232, 200, 0.22)';
      ctx.fillRect(bx + 2.5, by + 2.5, cw - 5, 3);
      ctx.fillStyle = 'rgba(60, 24, 14, 0.25)';
      ctx.fillRect(bx + 2.5, by + rh - 5.5, cw - 5, 3);
    }
  }

  // Subtle Venetian plaster wash patches
  drawSubtlePlaster(ctx, S, S, 405, 0.08, 0.04);

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Brushed dark tactical steel for A Generator with cyan/amber LED power status & ventilation louvres.
 */
function buildMetalTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);

  const grad = ctx.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, '#364354');
  grad.addColorStop(0.5, '#283342');
  grad.addColorStop(1, '#1c2430');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  // Subtle brushed horizontal sheen
  ctx.fillStyle = 'rgba(226, 232, 240, 0.04)';
  for (let y = 0; y < S; y += 4) {
    ctx.fillRect(0, y, S, 1);
  }

  // Structural cabinet border
  ctx.strokeStyle = '#526378';
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, S - 12, S - 12);

  // Upper glowing cyan/amber power status strip
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(22, 24, S - 44, 24);
  ctx.fillStyle = '#22d3ee';
  ctx.fillRect(30, 32, 118, 8);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(160, 32, 34, 8);
  ctx.fillStyle = '#10b981';
  ctx.fillRect(204, 32, 22, 8);

  // Ventilation louvres (mid section)
  ctx.fillStyle = '#141c27';
  ctx.fillRect(22, 66, S - 44, 116);
  for (let y = 74; y < 176; y += 12) {
    ctx.fillStyle = '#3c4c61';
    ctx.fillRect(28, y, S - 56, 6);
    ctx.fillStyle = '#090e16';
    ctx.fillRect(28, y + 6, S - 56, 4);
  }

  // Lower caution plate & rivets
  ctx.fillStyle = '#334155';
  ctx.fillRect(22, 198, S - 44, 34);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(26, 202, 46, 26);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('GEN', 33, 220);

  ctx.fillStyle = '#94a3b8';
  const rivets: [number, number][] = [
    [16, 16],
    [S - 16, 16],
    [16, S - 16],
    [S - 16, S - 16],
  ];
  for (const [rx, ry] of rivets) {
    ctx.beginPath();
    ctx.arc(rx, ry, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Venetian carved limestone ashlar blocks for archways & pillars.
 */
function buildArchTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);
  const rng = makeSeededRng(505);

  ctx.fillStyle = '#d9ccb6';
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
      ctx.fillStyle = `rgb(${222 + d}, ${208 + d}, ${184 + d})`;
      ctx.fillRect(bx + 2, by + 2, cw - 4, rh - 4);
      ctx.fillStyle = 'rgba(255, 250, 240, 0.4)';
      ctx.fillRect(bx + 2, by + 2, cw - 4, 3);
      ctx.fillStyle = 'rgba(104, 86, 62, 0.28)';
      ctx.fillRect(bx + 2, by + rh - 4, cw - 4, 2);
    }
  }

  // Carved horizontal stone trim molding
  ctx.fillStyle = '#b9a68b';
  ctx.fillRect(0, 0, S, 12);
  ctx.fillRect(0, S - 12, S, 12);
  ctx.fillStyle = '#f3eadb';
  ctx.fillRect(0, 12, S, 3);

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Crisp Mediterranean stone parapet & architectural trim.
 */
function buildTrimTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);

  const grad = ctx.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, '#eee4d2');
  grad.addColorStop(0.2, '#dfd0b8');
  grad.addColorStop(0.85, '#c7b59a');
  grad.addColorStop(1, '#9d8c74');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  // Recessed balustrade panels
  for (let x = 14; x < S; x += 64) {
    ctx.fillStyle = '#b4a186';
    ctx.fillRect(x, 42, 36, 172);
    ctx.fillStyle = '#d3c2a8';
    ctx.fillRect(x + 4, 46, 28, 164);
    ctx.strokeStyle = 'rgba(255, 250, 240, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 4, 46, 28, 164);
  }

  // Crisp crimson accent line along top coping
  ctx.fillStyle = '#ff4655';
  ctx.fillRect(0, 22, S, 6);

  return finalizeTexture(canvas, anisotropy, { repeat: true, clampY: true });
}

/**
 * Mediterranean scalloped terracotta roof tiles.
 */
function buildRoofTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);
  const rng = makeSeededRng(606);

  ctx.fillStyle = '#9c432a';
  ctx.fillRect(0, 0, S, S);

  const rows = 8;
  const cols = 8;
  const rh = S / rows;
  const cw = S / cols;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tx = c * cw;
      const ty = r * rh;
      const shade = Math.floor((rng() - 0.5) * 20);
      const tileGrad = ctx.createLinearGradient(tx, ty, tx + cw, ty);
      tileGrad.addColorStop(0, `rgb(${148 + shade}, ${64 + shade}, ${40 + shade})`);
      tileGrad.addColorStop(0.45, `rgb(${208 + shade}, ${106 + shade}, ${68 + shade})`);
      tileGrad.addColorStop(1, `rgb(${132 + shade}, ${54 + shade}, ${32 + shade})`);
      ctx.fillStyle = tileGrad;
      ctx.fillRect(tx + 1, ty + 1, cw - 2, rh - 2);

      // Curved lower lip shadow
      ctx.fillStyle = 'rgba(42, 14, 8, 0.35)';
      ctx.fillRect(tx + 1, ty + rh - 5, cw - 2, 4);
    }
  }

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Sunlit steel-framed glass texture (for decorative glass boxes if non-barrier).
 */
function buildGlassTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);

  const grad = ctx.createLinearGradient(0, 0, S, S);
  grad.addColorStop(0, '#bae6fd');
  grad.addColorStop(0.5, '#38bdf8');
  grad.addColorStop(1, '#0284c7');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  // Diagonal sunlight glare streaks
  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.beginPath();
  ctx.moveTo(30, 0);
  ctx.lineTo(84, 0);
  ctx.lineTo(0, 84);
  ctx.lineTo(0, 30);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(160, 0);
  ctx.lineTo(192, 0);
  ctx.lineTo(0, 192);
  ctx.lineTo(0, 160);
  ctx.closePath();
  ctx.fill();

  // Steel mullion frame
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, S - 10, S - 10);
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(S / 2, 0);
  ctx.lineTo(S / 2, S);
  ctx.moveTo(0, S / 2);
  ctx.lineTo(S, S / 2);
  ctx.stroke();

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Matte Ascent piazza limestone cobble floor tiles — crisp mortar joints,
 * warm sunlit tonal variation, zero noisy aliasing.
 */
function buildFloorTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);
  const rng = makeSeededRng(707);

  // Warm sand mortar base
  ctx.fillStyle = '#8b8274';
  ctx.fillRect(0, 0, S, S);

  const grid = 4;
  const size = S / grid;

  for (let r = 0; r < grid; r++) {
    for (let c = 0; c < grid; c++) {
      const x = c * size;
      const y = r * size;
      const d = Math.floor((rng() - 0.5) * 14);
      const baseR = 184 + d;
      const baseG = 175 + d;
      const baseB = 158 + Math.floor(d * 0.9);
      ctx.fillStyle = `rgb(${baseR}, ${baseG}, ${baseB})`;
      ctx.fillRect(x + 2, y + 2, size - 4, size - 4);

      // Gentle sunlit corner highlight & edge bevel
      ctx.fillStyle = 'rgba(255, 250, 240, 0.2)';
      ctx.fillRect(x + 2, y + 2, size - 4, 2);
      ctx.fillRect(x + 2, y + 2, 2, size - 4);
      ctx.fillStyle = 'rgba(65, 58, 48, 0.14)';
      ctx.fillRect(x + 2, y + size - 4, size - 4, 2);
    }
  }

  // Subtle decorative inset diamond corner stones
  ctx.fillStyle = '#9f9584';
  for (let r = 0; r <= grid; r += 2) {
    for (let c = 0; c <= grid; c += 2) {
      ctx.save();
      ctx.translate(c * size, r * size);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-5, -5, 10, 10);
      ctx.restore();
    }
  }

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Site A / B floor painted tactical boundary & bold stenciled label decal.
 */
function buildSiteDecalTexture(siteId: 'A' | 'B', anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  const accent = siteId === 'A' ? '#ff4655' : '#f59e0b';
  const accentSoft = siteId === 'A' ? 'rgba(255, 70, 85, 0.16)' : 'rgba(245, 158, 11, 0.16)';

  ctx.clearRect(0, 0, S, S);

  // Subtle painted zone fill
  ctx.fillStyle = accentSoft;
  ctx.fillRect(14, 14, S - 28, S - 28);

  // Outer dashed hazard frame
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.setLineDash([28, 14]);
  ctx.strokeRect(18, 18, S - 36, S - 36);
  ctx.setLineDash([]);

  // Heavy solid corner L-brackets
  ctx.fillStyle = accent;
  const arm = 58;
  const thick = 14;
  // TL
  ctx.fillRect(12, 12, arm, thick);
  ctx.fillRect(12, 12, thick, arm);
  // TR
  ctx.fillRect(S - 12 - arm, 12, arm, thick);
  ctx.fillRect(S - 12 - thick, 12, thick, arm);
  // BL
  ctx.fillRect(12, S - 12 - thick, arm, thick);
  ctx.fillRect(12, S - 12 - arm, thick, arm);
  // BR
  ctx.fillRect(S - 12 - arm, S - 12 - thick, arm, thick);
  ctx.fillRect(S - 12 - thick, S - 12 - arm, thick, arm);

  // Diagonal hazard corner stripes
  ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
  ctx.font = '900 32px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PLANT ZONE', S / 2, 74);

  // Giant bold stenciled SITE A / SITE B emblem
  ctx.save();
  ctx.fillStyle = 'rgba(15, 25, 35, 0.55)';
  ctx.beginPath();
  ctx.arc(S / 2, S / 2 + 6, 116, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 154px sans-serif';
  ctx.fillText(siteId, S / 2, S / 2 + 14);
  ctx.restore();

  // Directional tactical chevrons at bottom
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 3; i++) {
    const cx = S / 2 + (i - 1) * 70;
    const cy = S - 64;
    ctx.beginPath();
    ctx.moveTo(cx - 20, cy + 12);
    ctx.lineTo(cx, cy - 10);
    ctx.lineTo(cx + 20, cy + 12);
    ctx.stroke();
  }

  return finalizeTexture(canvas, anisotropy, { repeat: false });
}

/**
 * Glowing hexagonal energy curtain for Buy Phase & 1v1 Seal barriers.
 */
function buildBuyBarrierTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);

  ctx.clearRect(0, 0, S, S);

  // Subtle vertical energy glow gradient
  const grad = ctx.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, 'rgba(56, 189, 248, 0.14)');
  grad.addColorStop(0.5, 'rgba(34, 211, 238, 0.28)');
  grad.addColorStop(1, 'rgba(56, 189, 248, 0.46)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  // Crisp hex honeycomb grid
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.65)';
  ctx.lineWidth = 2;
  const r = 22;
  const dx = r * 1.5;
  const dy = r * Math.sqrt(3);
  for (let col = -1; col <= Math.ceil(S / dx) + 1; col++) {
    for (let row = -1; row <= Math.ceil(S / dy) + 1; row++) {
      const cx = col * dx;
      const cy = row * dy + (col % 2 === 0 ? 0 : dy * 0.5);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }

  // Horizontal scanline pulses
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  for (let y = 0; y < S; y += 32) {
    ctx.fillRect(0, y, S, 3);
  }

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Faceted translucent cyan-white VALORANT Sage crystal ice wall.
 */
function buildIceWallTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);
  const rng = makeSeededRng(808);

  const grad = ctx.createLinearGradient(0, 0, S, S);
  grad.addColorStop(0, '#ecfeff');
  grad.addColorStop(0.45, '#67e8f9');
  grad.addColorStop(1, '#0891b2');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  // Geometric crystal facets
  for (let i = 0; i < 24; i++) {
    const x1 = rng() * S;
    const y1 = rng() * S;
    const size = 28 + rng() * 64;
    ctx.fillStyle =
      rng() > 0.5
        ? `rgba(255, 255, 255, ${0.18 + rng() * 0.24})`
        : `rgba(14, 116, 144, ${0.16 + rng() * 0.22})`;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + (rng() - 0.5) * size * 2, y1 + (rng() - 0.5) * size * 2);
    ctx.lineTo(x1 + (rng() - 0.5) * size * 2, y1 + (rng() - 0.5) * size * 2);
    ctx.closePath();
    ctx.fill();
  }

  // Crisp inner crystal fracture veins
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 10; i++) {
    let px = rng() * S;
    let py = rng() * S;
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (let s = 0; s < 4; s++) {
      px += (rng() - 0.5) * 68;
      py += (rng() - 0.5) * 68;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Luminous emerald-jade crystal rim
  ctx.strokeStyle = 'rgba(167, 243, 208, 0.85)';
  ctx.lineWidth = 5;
  ctx.strokeRect(3, 3, S - 6, S - 6);

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Progressive dark shatter cracks shown when Sage Ice Wall takes damage.
 */
function buildIceCrackTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);
  const rng = makeSeededRng(809);

  ctx.clearRect(0, 0, S, S);
  const cx = S / 2;
  const cy = S / 2;

  ctx.strokeStyle = 'rgba(8, 47, 73, 0.92)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 11; i++) {
    const angle = (i / 11) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    let px = cx;
    let py = cy;
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (let seg = 1; seg <= 4; seg++) {
      const dist = seg * 28;
      px = cx + Math.cos(angle + (rng() - 0.5) * 0.22) * dist;
      py = cy + Math.sin(angle + (rng() - 0.5) * 0.22) * dist;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // White frost highlights beside fractures
  ctx.strokeStyle = 'rgba(240, 253, 250, 0.85)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 38, 0, Math.PI * 2);
  ctx.arc(cx, cy, 78, 0, Math.PI * 2);
  ctx.stroke();

  return finalizeTexture(canvas, anisotropy, { repeat: false });
}

/**
 * Frosted crystalline circular/hexagonal slow field for Sage Slow Orb.
 */
function buildIceFloorTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);
  const cx = S / 2;
  const cy = S / 2;
  const rng = makeSeededRng(810);

  ctx.clearRect(0, 0, S, S);

  const rad = ctx.createRadialGradient(cx, cy, 12, cx, cy, S * 0.48);
  rad.addColorStop(0, 'rgba(165, 243, 252, 0.82)');
  rad.addColorStop(0.65, 'rgba(56, 189, 248, 0.62)');
  rad.addColorStop(0.92, 'rgba(14, 165, 233, 0.35)');
  rad.addColorStop(1, 'rgba(14, 165, 233, 0)');
  ctx.fillStyle = rad;
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.48, 0, Math.PI * 2);
  ctx.fill();

  // Sharp crystal shards radiating outward
  ctx.strokeStyle = 'rgba(236, 254, 255, 0.82)';
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + (rng() - 0.5) * 0.18;
    const r0 = 18 + rng() * 34;
    const r1 = 82 + rng() * 36;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a + 0.08) * r1, cy + Math.sin(a + 0.08) * r1);
    ctx.stroke();
  }

  return finalizeTexture(canvas, anisotropy, { repeat: false });
}

/**
 * Swirling soft cloud texture for hollow 3D VALORANT smokes (Omen or Jett).
 */
function buildSmokeSwirlTexture(kind: 'omen' | 'jett', anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);
  const rng = makeSeededRng(kind === 'omen' ? 901 : 902);

  if (kind === 'omen') {
    const bg = ctx.createLinearGradient(0, 0, S, S);
    bg.addColorStop(0, '#1e1b4b');
    bg.addColorStop(0.5, '#3b1578');
    bg.addColorStop(1, '#140f33');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, S, S);

    // Swirling dark violet clouds & ethereal magenta wisps
    for (let i = 0; i < 55; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const r = 18 + rng() * 44;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      const bright = rng() > 0.45;
      g.addColorStop(0, bright ? 'rgba(139, 92, 246, 0.5)' : 'rgba(15, 10, 38, 0.65)');
      g.addColorStop(1, 'rgba(30, 27, 75, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glowing arcane contour band
    ctx.strokeStyle = 'rgba(196, 181, 253, 0.35)';
    ctx.lineWidth = 4;
    for (let y = 32; y < S; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(S * 0.33, y - 22, S * 0.66, y + 22, S, y);
      ctx.stroke();
    }
  } else {
    const bg = ctx.createLinearGradient(0, 0, S, S);
    bg.addColorStop(0, '#e2eff8');
    bg.addColorStop(0.5, '#cbd9e8');
    bg.addColorStop(1, '#a9bfd4');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, S, S);

    for (let i = 0; i < 55; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const r = 20 + rng() * 48;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      const bright = rng() > 0.4;
      g.addColorStop(0, bright ? 'rgba(255, 255, 255, 0.58)' : 'rgba(100, 116, 139, 0.28)');
      g.addColorStop(1, 'rgba(224, 242, 254, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.3)';
    ctx.lineWidth = 5;
    for (let y = 40; y < S; y += 72) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(S * 0.3, y + 18, S * 0.7, y - 18, S, y);
      ctx.stroke();
    }
  }

  return finalizeTexture(canvas, anisotropy, { repeat: true });
}

/**
 * Stylized crisp VALORANT Phoenix flame sheet with alpha channel.
 */
function buildFlameSheetTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);

  ctx.clearRect(0, 0, S, S);

  // Rising layered stylized flame tongues
  const tongues = [
    { x: 46, w: 62, h: 196, color: '#ea580c' },
    { x: 102, w: 72, h: 238, color: '#f97316' },
    { x: 164, w: 68, h: 215, color: '#ea580c' },
    { x: 214, w: 54, h: 175, color: '#dc2626' },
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

  // Hot glowing yellow-white core along bottom edge
  const core = ctx.createLinearGradient(0, S, 0, S - 92);
  core.addColorStop(0, 'rgba(255, 251, 235, 0.95)');
  core.addColorStop(0.5, 'rgba(253, 224, 71, 0.72)');
  core.addColorStop(1, 'rgba(249, 115, 22, 0)');
  ctx.fillStyle = core;
  ctx.fillRect(10, S - 92, S - 20, 92);

  return finalizeTexture(canvas, anisotropy, { repeat: false });
}

/**
 * Procedural golden-hour Mediterranean Ascent sky dome with sun glow & stylized painterly clouds.
 */
function buildSkyDomeTexture(anisotropy: number): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const { canvas, ctx } = createCanvas(W, H);
  const rng = makeSeededRng(1001);

  // Deep azure zenith -> sunlit sky blue -> warm golden peach horizon
  const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
  skyGrad.addColorStop(0.0, '#163d75');
  skyGrad.addColorStop(0.24, '#2f6db5');
  skyGrad.addColorStop(0.45, '#68aef5');
  skyGrad.addColorStop(0.54, '#f6c89f');
  skyGrad.addColorStop(0.6, '#fde2b8');
  skyGrad.addColorStop(0.7, '#d4b498');
  skyGrad.addColorStop(1.0, '#7c8ba1');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, W, H);

  // Radiant Mediterranean golden sun halo
  const sunX = W * 0.28;
  const sunY = H * 0.43;
  const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 92);
  halo.addColorStop(0, 'rgba(255, 252, 235, 1)');
  halo.addColorStop(0.18, 'rgba(255, 236, 179, 0.92)');
  halo.addColorStop(0.45, 'rgba(251, 191, 128, 0.4)');
  halo.addColorStop(1, 'rgba(251, 191, 128, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 92, 0, Math.PI * 2);
  ctx.fill();

  // Crisp bright sun disc
  ctx.fillStyle = '#fffef4';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 13, 0, Math.PI * 2);
  ctx.fill();

  // Stylized painterly VALORANT horizon clouds
  for (let i = 0; i < 22; i++) {
    const cx = rng() * W;
    const cy = H * (0.28 + rng() * 0.22);
    const rw = 26 + rng() * 52;
    const rh = 6 + rng() * 13;

    // Warm cream upper puff
    ctx.fillStyle = 'rgba(255, 247, 234, 0.68)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft rose-gold underside
    ctx.fillStyle = 'rgba(235, 178, 148, 0.34)';
    ctx.beginPath();
    ctx.ellipse(cx + 4, cy + rh * 0.45, rw * 0.85, rh * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeTexture(canvas, anisotropy, { repeat: false });
}

/**
 * Wall-mounted Kingdom tactical callout banner (SITE A / SITE B) for instant spatial orientation.
 */
function buildSiteBannerTexture(siteId: 'A' | 'B', anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);
  const accent = siteId === 'A' ? '#ff4655' : '#f59e0b';

  ctx.fillStyle = '#0f1923';
  ctx.fillRect(0, 0, S, S);

  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, S, 26);
  ctx.fillRect(0, S - 26, S, 26);

  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 6;
  ctx.strokeRect(14, 38, S - 28, S - 76);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 132px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(siteId, S / 2, S / 2 + 8);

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
  const flameSheet = buildFlameSheetTexture(anisotropy);
  const skyDome = buildSkyDomeTexture(anisotropy);
  const bannerA = buildSiteBannerTexture('A', anisotropy);
  const bannerB = buildSiteBannerTexture('B', anisotropy);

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
    flameSheet,
    skyDome,
    bannerA,
    bannerB,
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
    flameSheet,
    skyDome,
    bannerA,
    bannerB,
    dispose: () => {
      for (const tex of allTextures) {
        tex.dispose();
      }
    },
  };
}
