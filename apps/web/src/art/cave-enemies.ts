import type { CaveBiomeId, CaveEnemy, CaveEnemyKind } from '@cozy/game-data';
import type Phaser from 'phaser';
import { PixelGrid } from './pixel';

export const CAVE_ENEMY_KINDS: readonly CaveEnemyKind[] = [
  'slime',
  'bat',
  'scorpion',
  'serpent',
  'golem',
  'colossus',
  'mimic',
  'wraith',
  'hound',
  'nest',
] as const;

export type CaveBossVariant = 'moss' | 'amber' | 'spore' | 'frost' | 'magma' | 'void';

export type CaveEnemySpriteVariant =
  CaveEnemyKind | 'boss_moss' | 'boss_amber' | 'boss_spore' | 'boss_frost' | 'boss_magma';

export const CAVE_ENEMY_SPRITE_VARIANTS: readonly CaveEnemySpriteVariant[] = [
  'slime',
  'bat',
  'scorpion',
  'serpent',
  'golem',
  'colossus',
  'mimic',
  'wraith',
  'hound',
  'nest',
  'boss_moss',
  'boss_spore',
  'boss_amber',
  'boss_frost',
  'boss_magma',
] as const;

export type CaveEnemyAnimState = 'idle' | 'move' | 'windup' | 'attack';

export const CAVE_ENEMY_ANIM_STATES: readonly CaveEnemyAnimState[] = [
  'idle',
  'move',
  'windup',
  'attack',
] as const;

export const CAVE_ENEMY_LOGICAL_W = 48;
export const CAVE_ENEMY_LOGICAL_H = 56;
export const CAVE_ENEMY_PIXEL_SCALE = 2;
export const CAVE_ENEMY_FRAME_W = CAVE_ENEMY_LOGICAL_W * CAVE_ENEMY_PIXEL_SCALE; // 96
export const CAVE_ENEMY_FRAME_H = CAVE_ENEMY_LOGICAL_H * CAVE_ENEMY_PIXEL_SCALE; // 112
export const CAVE_ENEMY_FRAME_COUNT = 16;

export interface CaveEnemyStateAnimConfig {
  readonly start: number;
  readonly end: number;
  readonly frameRate: number;
  readonly repeat: number;
}

export const CAVE_ENEMY_STATE_FRAMES: Record<CaveEnemyAnimState, CaveEnemyStateAnimConfig> = {
  idle: { start: 0, end: 3, frameRate: 6, repeat: -1 },
  move: { start: 4, end: 7, frameRate: 9, repeat: -1 },
  windup: { start: 8, end: 11, frameRate: 10, repeat: 0 },
  attack: { start: 12, end: 15, frameRate: 14, repeat: 0 },
} as const;

export function caveEnemyStateAnimConfig(
  variant: CaveEnemySpriteVariant,
  state: CaveEnemyAnimState,
): CaveEnemyStateAnimConfig {
  const base = CAVE_ENEMY_STATE_FRAMES[state];
  if (state === 'idle') {
    const heavy =
      variant === 'golem' ||
      variant === 'colossus' ||
      variant === 'boss_amber' ||
      variant === 'boss_frost' ||
      variant === 'boss_magma';
    return { ...base, frameRate: heavy ? 5 : 6 };
  }
  if (state === 'move') {
    if (variant === 'bat' || variant === 'hound') return { ...base, frameRate: 10 };
    if (
      variant === 'golem' ||
      variant === 'boss_amber' ||
      variant === 'boss_frost' ||
      variant === 'boss_magma' ||
      variant === 'colossus'
    ) {
      return { ...base, frameRate: 8 };
    }
    return base;
  }
  return base;
}

export function resolveCaveEnemySpriteVariant(
  kind: CaveEnemyKind,
  bossVariant?: CaveBossVariant,
): CaveEnemySpriteVariant {
  if (bossVariant === 'moss') return 'boss_moss';
  if (bossVariant === 'spore') return 'boss_spore';
  if (bossVariant === 'amber') return 'boss_amber';
  if (bossVariant === 'frost') return 'boss_frost';
  if (bossVariant === 'magma') return 'boss_magma';
  if (bossVariant === 'void') return 'colossus';
  return kind;
}

export function caveEnemyTextureKey(variant: CaveEnemySpriteVariant): string {
  return `cave:enemy:${variant}`;
}

export function caveEnemyAnimKey(variant: CaveEnemySpriteVariant): string {
  return `cave:enemy:${variant}:default`;
}

export function caveEnemyStateAnimKey(variant: CaveEnemySpriteVariant, state: CaveEnemyAnimState): string {
  return `cave:enemy:${variant}:${state}`;
}

/** Phaser.Textures.FilterMode.NEAREST === 1 (avoids top-level Phaser runtime import in Node/Vitest). */
function getNearestFilterMode(): Phaser.Textures.FilterMode {
  const runtimePhaser = (
    globalThis as unknown as {
      Phaser?: { Textures?: { FilterMode?: { NEAREST?: Phaser.Textures.FilterMode } } };
    }
  ).Phaser;
  return runtimePhaser?.Textures?.FilterMode?.NEAREST ?? (1 as Phaser.Textures.FilterMode);
}

// ============================================================================
// Pixel Art Studio Primitives (Strict Integer Grid, Hue-Shifted Ramps, Selout)
// ============================================================================

interface ColorRamp {
  readonly outline: string;
  readonly shadow: string;
  readonly mid: string;
  readonly light: string;
  readonly spec: string;
}

interface FramePose {
  readonly index: number;
  readonly state: CaveEnemyAnimState;
  readonly step: number;
}

function decodeFrame(frame: number): FramePose {
  const index =
    ((Math.trunc(frame) % CAVE_ENEMY_FRAME_COUNT) + CAVE_ENEMY_FRAME_COUNT) % CAVE_ENEMY_FRAME_COUNT;
  const state: CaveEnemyAnimState =
    index < 4 ? 'idle' : index < 8 ? 'move' : index < 12 ? 'windup' : 'attack';
  return { index, state, step: index % 4 };
}

function blitGrid(dst: PixelGrid, src: PixelGrid): void {
  const len = Math.min(dst.px.length, src.px.length);
  for (let i = 0; i < len; i++) {
    const c = src.px[i];
    if (c != null) dst.px[i] = c;
  }
}

function fillPolygon(g: PixelGrid, points: readonly [number, number][], color: string): void {
  if (points.length < 3) return;
  let minY = g.h - 1;
  let maxY = 0;
  for (const [, py] of points) {
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  const y0 = Math.max(0, Math.floor(minY));
  const y1 = Math.min(g.h - 1, Math.ceil(maxY));
  const xs: number[] = [];
  for (let y = y0; y <= y1; y++) {
    xs.length = 0;
    const scanY = y + 0.5;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [x1, py1] = points[j]!;
      const [x2, py2] = points[i]!;
      if ((py1 <= scanY && py2 > scanY) || (py2 <= scanY && py1 > scanY)) {
        xs.push(x1 + ((scanY - py1) * (x2 - x1)) / (py2 - py1));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const startX = Math.max(0, Math.floor(xs[k]!));
      const endX = Math.min(g.w - 1, Math.ceil(xs[k + 1]!));
      for (let x = startX; x <= endX; x++) {
        g.set(x, y, color);
      }
    }
  }
}

function thickLine(
  g: PixelGrid,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
  color: string,
): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = Math.round(x0 + (x1 - x0) * t);
    const cy = Math.round(y0 + (y1 - y0) * t);
    if (radius <= 0) {
      g.set(cx, cy, color);
    } else if (radius === 1) {
      g.set(cx, cy, color);
      g.set(cx + 1, cy, color);
      g.set(cx, cy + 1, color);
      g.set(cx + 1, cy + 1, color);
    } else {
      g.circle(cx, cy, radius, color);
    }
  }
}

function shadedEllipse(
  g: PixelGrid,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  ramp: ColorRamp,
  opts?: { lightDx?: number; lightDy?: number; specular?: boolean; selout?: boolean },
): void {
  const ldx = opts?.lightDx ?? 1;
  const ldy = opts?.lightDy ?? -1;
  if (opts?.selout) {
    g.ellipse(cx, cy, rx + 0.6, ry + 0.6, ramp.outline);
  }
  g.ellipse(cx, cy, rx, ry, ramp.shadow);
  if (rx > 1.5 && ry > 1.5) {
    g.ellipse(cx + ldx * 0.5, cy + ldy * 0.6, Math.max(1, rx - 1), Math.max(1, ry - 1), ramp.mid);
  }
  if (rx > 3 && ry > 2.5) {
    g.ellipse(cx + ldx, cy + ldy * 1.4, Math.max(1, rx - 2.6), Math.max(1, ry - 2.4), ramp.light);
  }
  if (opts?.specular && rx >= 4 && ry >= 3) {
    g.ellipse(
      cx + ldx * 1.5,
      cy - Math.max(1, Math.round(ry * 0.45)),
      Math.max(1.2, rx * 0.34),
      Math.max(1, ry * 0.2),
      ramp.spec,
    );
  }
}

function beveledPlate(
  g: PixelGrid,
  x: number,
  y: number,
  w: number,
  h: number,
  ramp: ColorRamp,
  opts?: { selout?: boolean; trim?: string },
): void {
  const rx = Math.round(x);
  const ry = Math.round(y);
  const rw = Math.max(4, Math.round(w));
  const rh = Math.max(4, Math.round(h));

  if (opts?.selout) {
    g.rect(rx + 1, ry, rw - 2, rh, ramp.outline);
    g.rect(rx, ry + 1, rw, rh - 2, ramp.outline);
    g.rect(rx + 1, ry + 1, rw - 2, rh - 2, ramp.shadow);
  } else {
    g.rect(rx + 1, ry, rw - 2, rh, ramp.shadow);
    g.rect(rx, ry + 1, rw, rh - 2, ramp.shadow);
  }

  const inset = opts?.selout ? 1 : 0;
  const iw = rw - inset * 2;
  const ih = rh - inset * 2;
  if (iw >= 3 && ih >= 3) {
    g.rect(rx + inset + 1, ry + inset, Math.max(1, iw - 2), Math.max(1, ih - 2), ramp.mid);
    g.rect(rx + inset + 1, ry + inset, Math.max(1, iw - 2), Math.min(2, ih - 1), ramp.light);
    g.rect(rx + inset + 2, ry + inset, Math.max(1, Math.floor(iw * 0.55)), 1, ramp.spec);
    g.rect(rx + inset, ry + rh - inset - 2, Math.max(1, iw - 1), 2, ramp.shadow);
    g.rect(rx + inset, ry + inset + 1, 1, Math.max(1, ih - 2), ramp.shadow);
  }
  if (opts?.trim && iw >= 4 && ih >= 4) {
    g.rect(rx + inset + 1, ry + rh - inset - 2, iw - 2, 1, opts.trim);
  }
}

/**
 * Heroic sculpted V-taper RPG armor/boulder torso (broad chest tapering to narrower waist)
 * with organic 3/4 shading, top bevel highlight, and optional metallic trim — ZERO flat boxes!
 */
function sculptedTorso(
  g: PixelGrid,
  cx: number,
  topY: number,
  topHalfW: number,
  botHalfW: number,
  h: number,
  ramp: ColorRamp,
  opts?: { trim?: string; shiftX?: number },
): void {
  const s = opts?.shiftX ?? 1;
  // Dark selout hull
  fillPolygon(
    g,
    [
      [cx - topHalfW, topY + 2],
      [cx - topHalfW + 2, topY],
      [cx + topHalfW - 2 + s, topY],
      [cx + topHalfW + s, topY + 2],
      [cx + botHalfW + s, topY + h - 2],
      [cx + botHalfW - 2 + s, topY + h],
      [cx - botHalfW + 2, topY + h],
      [cx - botHalfW, topY + h - 2],
    ],
    ramp.outline,
  );
  // Cool deep shadow fill
  fillPolygon(
    g,
    [
      [cx - topHalfW + 1, topY + 2],
      [cx - topHalfW + 3, topY + 1],
      [cx + topHalfW - 2 + s, topY + 1],
      [cx + topHalfW - 1 + s, topY + 2],
      [cx + botHalfW - 1 + s, topY + h - 2],
      [cx + botHalfW - 2 + s, topY + h - 1],
      [cx - botHalfW + 2, topY + h - 1],
      [cx - botHalfW + 1, topY + h - 2],
    ],
    ramp.shadow,
  );
  // Warm 3/4 midtone shifted right
  fillPolygon(
    g,
    [
      [cx - topHalfW + 3, topY + 2],
      [cx + topHalfW - 2 + s, topY + 1],
      [cx + botHalfW - 1 + s, topY + h - 3],
      [cx - botHalfW + 3, topY + h - 3],
    ],
    ramp.mid,
  );
  // Upper sculpted chest light plane
  fillPolygon(
    g,
    [
      [cx - topHalfW + 4, topY + 2],
      [cx + topHalfW - 2 + s, topY + 1],
      [cx + topHalfW - 4 + s, topY + Math.floor(h * 0.42)],
      [cx - topHalfW + 6, topY + Math.floor(h * 0.42)],
    ],
    ramp.light,
  );
  // Top collar specular edge
  g.line(cx - topHalfW + 4, topY + 1, cx + topHalfW - 3 + s, topY + 1, ramp.spec);
  // Waist trim/belt
  if (opts?.trim) {
    g.rect(cx - botHalfW + 2, topY + h - 3, botHalfW * 2 + s - 3, 2, opts.trim);
    g.rect(cx - botHalfW + 4, topY + h - 3, Math.max(2, botHalfW), 1, ramp.spec);
  }
}

/** Sculpted armored/boulder limb tapering from shoulder/elbow to heavy fist or knee. */
function sculptedGauntlet(
  g: PixelGrid,
  x: number,
  y: number,
  topW: number,
  botW: number,
  h: number,
  ramp: ColorRamp,
  opts?: { trim?: string; knuckleCol?: string },
): void {
  const cx = x + Math.round(Math.max(topW, botW) * 0.5);
  const th = topW * 0.5;
  const bh = botW * 0.5;
  fillPolygon(
    g,
    [
      [cx - th, y + 1],
      [cx + th, y + 1],
      [cx + bh + 1, y + h - 2],
      [cx + bh - 1, y + h],
      [cx - bh + 1, y + h],
      [cx - bh - 1, y + h - 2],
    ],
    ramp.outline,
  );
  fillPolygon(
    g,
    [
      [cx - th + 1, y + 2],
      [cx + th - 1, y + 2],
      [cx + bh, y + h - 2],
      [cx - bh, y + h - 2],
    ],
    ramp.shadow,
  );
  fillPolygon(
    g,
    [
      [cx - th + 2, y + 2],
      [cx + th - 1, y + 2],
      [cx + bh, y + h - 3],
      [cx - bh + 2, y + h - 3],
    ],
    ramp.mid,
  );
  g.line(cx - th + 2, y + 2, cx + th - 2, y + 2, ramp.light);
  g.line(cx + th - 1, y + 3, cx + bh - 1, y + h - 4, ramp.light);
  g.set(cx + th - 2, y + 2, ramp.spec);
  if (opts?.trim) {
    g.line(cx - bh + 1, y + h - 5, cx + bh - 1, y + h - 5, opts.trim);
  }
  if (opts?.knuckleCol) {
    g.rect(cx - Math.floor(bh) + 1, y + h - 3, Math.max(3, Math.round(botW) - 2), 2, opts.knuckleCol);
  }
}

/** Sculpted RPG war-helm with angular jaw taper (NOT a square block!). */
function sculptedHelm(
  g: PixelGrid,
  cx: number,
  topY: number,
  halfW: number,
  h: number,
  ramp: ColorRamp,
  opts?: { trim?: string },
): void {
  fillPolygon(
    g,
    [
      [cx - halfW + 2, topY],
      [cx + halfW - 1, topY],
      [cx + halfW + 1, topY + 3],
      [cx + halfW, topY + h - 3],
      [cx + halfW - 3, topY + h],
      [cx - halfW + 3, topY + h],
      [cx - halfW, topY + h - 3],
      [cx - halfW - 1, topY + 3],
    ],
    ramp.outline,
  );
  fillPolygon(
    g,
    [
      [cx - halfW + 2, topY + 1],
      [cx + halfW - 1, topY + 1],
      [cx + halfW, topY + 3],
      [cx + halfW - 1, topY + h - 3],
      [cx + halfW - 3, topY + h - 1],
      [cx - halfW + 3, topY + h - 1],
      [cx - halfW + 1, topY + h - 3],
      [cx - halfW, topY + 3],
    ],
    ramp.shadow,
  );
  fillPolygon(
    g,
    [
      [cx - halfW + 3, topY + 1],
      [cx + halfW - 1, topY + 1],
      [cx + halfW - 1, topY + h - 3],
      [cx - halfW + 4, topY + h - 2],
    ],
    ramp.mid,
  );
  g.line(cx - halfW + 3, topY + 1, cx + halfW - 2, topY + 1, ramp.light);
  g.line(cx - halfW + 4, topY + 2, cx + halfW - 3, topY + 2, ramp.light);
  g.line(cx - 1, topY + 1, cx + halfW - 3, topY + 1, ramp.spec);
  if (opts?.trim) {
    g.line(cx - halfW + 3, topY + h - 2, cx + halfW - 3, topY + h - 2, opts.trim);
  }
}

function crystalSpire(
  g: PixelGrid,
  bx: number,
  by: number,
  tx: number,
  ty: number,
  halfW: number,
  ramp: ColorRamp,
): void {
  const dx = tx - bx;
  const dy = ty - by;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const lx = bx + nx * halfW;
  const ly = by + ny * halfW;
  const rx = bx - nx * halfW;
  const ry = by - ny * halfW;
  fillPolygon(
    g,
    [
      [lx, ly],
      [rx, ry],
      [tx, ty],
    ],
    ramp.shadow,
  );
  fillPolygon(
    g,
    [
      [bx, by],
      [rx, ry],
      [tx, ty],
    ],
    ramp.mid,
  );
  g.line(bx, by, tx, ty, ramp.light);
  g.line(Math.round((bx + rx) * 0.5), Math.round((by + ry) * 0.5), tx, ty, ramp.light);
  g.set(tx, ty, ramp.spec);
}

/** Deliberate 4-point pixel star cluster — zero orphan single-pixel noise. */
function drawSparkCluster(
  g: PixelGrid,
  cx: number,
  cy: number,
  size: 1 | 2,
  core: string,
  halo: string,
): void {
  const x = Math.round(cx);
  const y = Math.round(cy);
  if (size === 1) {
    g.set(x - 1, y, halo);
    g.set(x + 1, y, halo);
    g.set(x, y - 1, halo);
    g.set(x, y + 1, halo);
    g.set(x, y, core);
  } else {
    g.line(x - 2, y, x + 2, y, halo);
    g.line(x, y - 2, x, y + 2, halo);
    g.set(x - 1, y - 1, halo);
    g.set(x + 1, y - 1, halo);
    g.set(x - 1, y + 1, halo);
    g.set(x + 1, y + 1, halo);
    g.set(x - 1, y, core);
    g.set(x + 1, y, core);
    g.set(x, y - 1, core);
    g.set(x, y + 1, core);
    g.set(x, y, '#ffffff');
  }
}

/** Smooth tapered 16-bit curved motion smear arc kept safely within frame bounds. */
function drawSlashArc(
  g: PixelGrid,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  startDeg: number,
  endDeg: number,
  outerCol: string,
  midCol: string,
  hotCol: string,
  maxWidth = 3,
): void {
  const steps = Math.max(16, Math.ceil(Math.abs(endDeg - startDeg) * 0.6));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const rad = ((startDeg + (endDeg - startDeg) * t) * Math.PI) / 180;
    const taper = Math.sin(t * Math.PI);
    const px = cx + Math.cos(rad) * rx;
    const py = cy + Math.sin(rad) * ry;
    const w = Math.max(0.6, taper * maxWidth);
    const nx = Math.cos(rad);
    const ny = Math.sin(rad);
    for (let o = -w; o <= w; o += 0.65) {
      const sx = Math.round(px + nx * o);
      const sy = Math.round(py + ny * o);
      if (sx < 1 || sx > g.w - 2 || sy < 1 || sy > g.h - 2) continue;
      const absO = Math.abs(o);
      if (absO <= w * 0.38 && taper > 0.35) {
        g.set(sx, sy, hotCol);
      } else if (absO <= w * 0.72) {
        g.set(sx, sy, midCol);
      } else {
        g.set(sx, sy, outerCol);
      }
    }
  }
}

/** Escalating windup telegraph starburst & converging energy sparks (step 0 -> 3). */
function drawWindupTelegraph(
  g: PixelGrid,
  cx: number,
  cy: number,
  step: number,
  primary: string,
  hot: string,
): void {
  const x = Math.max(5, Math.min(g.w - 6, Math.round(cx)));
  const y = Math.max(5, Math.min(g.h - 6, Math.round(cy)));
  if (step === 0) {
    drawSparkCluster(g, x, y, 1, hot, primary);
    return;
  }
  if (step === 1) {
    drawSparkCluster(g, x, y, 1, '#ffffff', primary);
    drawSparkCluster(g, x - 4, y - 4, 1, hot, primary);
    drawSparkCluster(g, x + 4, y + 3, 1, hot, primary);
    return;
  }
  if (step === 2) {
    drawSparkCluster(g, x, y, 2, hot, primary);
    drawSparkCluster(g, x - 4, y - 3, 1, '#ffffff', primary);
    drawSparkCluster(g, x + 4, y - 3, 1, '#ffffff', primary);
    drawSparkCluster(g, x, y + 4, 1, hot, primary);
    return;
  }
  g.line(x - 4, y, x + 4, y, primary);
  g.line(x, y - 4, x, y + 4, primary);
  drawSparkCluster(g, x, y, 2, '#ffffff', hot);
  drawSparkCluster(g, x - 3, y - 3, 1, '#ffffff', hot);
  drawSparkCluster(g, x + 3, y + 3, 1, '#ffffff', hot);
}

/** Draws crisp monster eye with idle blink and windup/attack flare. */
function drawCreatureEye(
  g: PixelGrid,
  x: number,
  y: number,
  w: number,
  h: number,
  outline: string,
  iris: string,
  hot: string,
  mode: 'normal' | 'blink' | 'angry' | 'flare',
): void {
  const rx = Math.round(x);
  const ry = Math.round(y);
  if (mode === 'blink') {
    g.rect(rx, ry + Math.max(1, h - 2), w, 1, outline);
    return;
  }
  if (mode === 'flare') {
    g.rect(rx, ry, w, h, hot);
    g.set(rx + Math.min(w - 1, 1), ry, '#ffffff');
    return;
  }
  g.rect(rx, ry, w, h, outline);
  if (mode === 'angry') {
    g.rect(rx, ry + 1, w, Math.max(1, h - 1), iris);
    g.set(rx + w - 1, ry + 1, hot);
  } else {
    g.rect(rx + (w > 2 ? 1 : 0), ry + (h > 2 ? 1 : 0), Math.max(1, w - 1), Math.max(1, h - 1), iris);
    g.set(rx + Math.max(0, w - 1), ry, hot);
  }
}

// ============================================================================
// 1. SLIME — Crystal Slime (Emerald-Teal Jelly + Sapphire Core + Crystal Sprout)
// ============================================================================

const SLIME_RAMP: ColorRamp = {
  outline: '#061c20',
  shadow: '#0d4e52',
  mid: '#158a78',
  light: '#2fd9a6',
  spec: '#bbf7e8',
};

const SLIME_CORE_RAMP: ColorRamp = {
  outline: '#082f49',
  shadow: '#0284c7',
  mid: '#38bdf8',
  light: '#bae6fd',
  spec: '#ffffff',
};

function drawSlime(g: PixelGrid, pose: FramePose): void {
  const body = new PixelGrid(g.w, g.h);
  const { state, step } = pose;

  let cx = 23;
  let cy = 40;
  let rx = 14;
  let ry = 10;
  let sproutLean = -2;
  let coreDx = -4;
  let coreDy = 1;

  if (state === 'idle') {
    rx = [14, 15, 14, 13][step]!;
    ry = [10, 9, 10, 11][step]!;
    cy = 50 - ry;
    sproutLean = [-2, -3, -2, -1][step]!;
    coreDy = [1, 2, 1, 0][step]!;
  } else if (state === 'move') {
    const hopY = [0, 7, 9, 1][step]!;
    rx = [16, 11, 12, 16][step]!;
    ry = [8, 14, 13, 8][step]!;
    cx = [21, 24, 25, 23][step]!;
    cy = 50 - ry - hopY;
    sproutLean = [-1, -5, -6, -3][step]!;
    coreDx = [-3, -2, -2, -3][step]!;
  } else if (state === 'windup') {
    cx = [22, 20, 19, 18][step]!;
    rx = [15, 16, 16, 17][step]!;
    ry = [9, 9, 8, 8][step]!;
    cy = 50 - ry;
    sproutLean = [-3, -5, -6, -7][step]!;
    coreDx = -5;
    coreDy = step >= 2 ? 0 : 1;
  } else {
    // Pulled cleanly left of 24 so crystal spikes + impact slash fit 100% inside x=2..45!
    cx = [22, 23, 22, 23][step]!;
    rx = [14, 14, 14, 14][step]!;
    ry = [9, 9, 10, 10][step]!;
    cy = 50 - ry - [3, 4, 1, 0][step]!;
    sproutLean = [-6, -7, -4, -2][step]!;
    coreDx = [-2, -1, -3, -4][step]!;
  }

  shadedEllipse(body, cx, cy, rx, ry, SLIME_RAMP, { lightDx: 1.5, lightDy: -1.2, specular: true });
  body.ellipse(cx + 1, cy + Math.max(2, ry - 3), Math.max(4, rx - 5), 2, '#1db596');
  body.rect(cx - Math.floor(rx * 0.45), cy - Math.floor(ry * 0.55), 3, 2, '#ccfbf1');
  body.set(cx - Math.floor(rx * 0.45), cy - Math.floor(ry * 0.55), '#ffffff');

  // Floating faceted sapphire crystal core cleanly offset left of the eyes!
  const coreX = cx + coreDx;
  const coreY = cy + coreDy;
  const coreHot = state === 'windup' || (state === 'attack' && step <= 1);
  const coreScale = state === 'windup' && step >= 2 ? 1 : 0;
  fillPolygon(
    body,
    [
      [coreX, coreY - 4 - coreScale],
      [coreX + 3 + coreScale, coreY],
      [coreX, coreY + 4 + coreScale],
      [coreX - 3 - coreScale, coreY],
    ],
    coreHot ? '#38bdf8' : SLIME_CORE_RAMP.shadow,
  );
  fillPolygon(
    body,
    [
      [coreX, coreY - 3 - coreScale],
      [coreX + 2 + coreScale, coreY],
      [coreX, coreY + 2 + coreScale],
      [coreX - 1, coreY],
    ],
    coreHot ? '#e0f2fe' : SLIME_CORE_RAMP.mid,
  );
  body.set(coreX, coreY - 1, '#ffffff');

  // Bioluminescent crystal leaf sprout atop dome
  const topY = cy - ry + 1;
  thickLine(body, cx - 1, topY, cx - 1 + sproutLean, topY - 5, 0, '#0f766e');
  crystalSpire(body, cx - 1 + sproutLean, topY - 4, cx - 6 + sproutLean, topY - 8, 2, {
    outline: SLIME_RAMP.outline,
    shadow: '#0d9488',
    mid: '#2dd4bf',
    light: '#99f6e4',
    spec: '#ffffff',
  });
  crystalSpire(body, cx + sproutLean, topY - 5, cx + 4 + sproutLean, topY - 10, 2, {
    outline: SLIME_RAMP.outline,
    shadow: '#059669',
    mid: '#34d399',
    light: '#a7f3d0',
    spec: '#ffffff',
  });

  // Protruding razor crystal spikes bursting from front-right face during attack!
  if (state === 'attack' && step <= 2) {
    const spikeExt = [6, 10, 5][step]!;
    crystalSpire(body, cx + rx - 3, cy - 3, cx + rx - 3 + spikeExt, cy - 6, 2.2, SLIME_CORE_RAMP);
    crystalSpire(body, cx + rx - 2, cy + 1, cx + rx - 1 + spikeExt, cy + 1, 2.5, SLIME_CORE_RAMP);
    crystalSpire(
      body,
      cx + rx - 3,
      cy + 4,
      cx + rx - 3 + Math.max(3, spikeExt - 2),
      cy + 6,
      2,
      SLIME_CORE_RAMP,
    );
  }

  // Expressive 3/4 RIGHT eyes cleanly separated from sapphire core!
  const eyeY = cy - Math.max(1, Math.floor(ry * 0.22));
  const eyeMode =
    state === 'idle' && step === 2
      ? 'blink'
      : state === 'windup' && step >= 2
        ? 'flare'
        : state === 'attack' && step <= 1
          ? 'flare'
          : state === 'windup'
            ? 'angry'
            : 'normal';
  drawCreatureEye(body, cx + 2, eyeY, 3, 4, '#041c20', '#0ea5e9', '#fef08a', eyeMode);
  drawCreatureEye(body, cx + 8, eyeY, 3, 4, '#041c20', '#0ea5e9', '#fef08a', eyeMode);

  if (state === 'idle' || state === 'move') {
    body.rect(cx, eyeY + 4, 2, 1, '#5eead4');
    body.rect(cx + 10, eyeY + 4, 2, 1, '#5eead4');
  } else {
    // Fierce angry brow slant & clenched grin
    body.line(cx + 2, eyeY - 1, cx + 4, eyeY, '#041c20');
    body.line(cx + 8, eyeY, cx + 10, eyeY - 1, '#041c20');
    body.rect(cx + 4, eyeY + 4, 5, 1, '#041c20');
    body.set(cx + 5, eyeY + 4, '#ffffff');
    body.set(cx + 7, eyeY + 4, '#ffffff');
  }

  if (state === 'move' && step === 3) {
    body.rect(cx - rx - 3, 48, 2, 2, '#5eead4');
    body.rect(cx + rx + 2, 48, 2, 2, '#99f6e4');
  }

  body.outline(SLIME_RAMP.outline);
  blitGrid(g, body);

  if (state === 'windup') {
    drawWindupTelegraph(g, cx + rx - 1, cy - 2, step, '#38bdf8', '#fef08a');
    if (step >= 2) {
      drawSparkCluster(g, coreX, coreY, 1, '#ffffff', '#7dd3fc');
    }
  } else if (state === 'attack' && step <= 2) {
    if (step === 0) {
      drawSlashArc(g, cx + 8, cy, 10, 10, -48, 48, '#0284c7', '#38bdf8', '#ffffff', 2);
    } else if (step === 1) {
      drawSlashArc(g, cx + 8, cy, 13, 12, -58, 58, '#0284c7', '#67e8f9', '#ffffff', 2.8);
      drawSparkCluster(g, Math.min(44, cx + rx + 7), cy - 4, 2, '#ffffff', '#67e8f9');
    } else {
      drawSparkCluster(g, Math.min(44, cx + rx + 4), cy, 1, '#e0f2fe', '#38bdf8');
    }
  }
}

// ============================================================================
// 2. BAT — Shadow Amethyst Bat (3/4 Scalloped Wings, Sculpted Head, Ruby Eyes)
// ============================================================================

const MOSS_KING_RAMP: ColorRamp = {
  outline: '#04181c',
  shadow: '#0a3f47',
  mid: '#127a72',
  light: '#2cc79c',
  spec: '#d5fff1',
};
const KING_CROWN_RAMP: ColorRamp = {
  outline: '#5a3405',
  shadow: '#b4690e',
  mid: '#f5b82e',
  light: '#fde68a',
  spec: '#ffffff',
};

/** The great slime of the first deep: a hill of jelly with a crown grown out of it, and its young afloat inside. */
function drawBossMoss(g: PixelGrid, pose: FramePose): void {
  const body = new PixelGrid(g.w, g.h);
  const { state, step } = pose;
  const [rx, ry, hop] = (
    {
      idle: [
        [19, 16, 0],
        [20, 15, 0],
        [19, 16, 0],
        [18, 17, 0],
      ],
      move: [
        [21, 14, 0],
        [17, 18, 5],
        [17, 18, 6],
        [21, 13, 0],
      ],
      windup: [
        [20, 14, 0],
        [21, 13, 0],
        [21, 12, 0],
        [21, 11, 0],
      ],
      attack: [
        [18, 17, 4],
        [19, 16, 5],
        [21, 13, 0],
        [20, 15, 0],
      ],
    } as const
  )[state][step as 0 | 1 | 2 | 3];
  const cx = 23;
  const cy = 51 - ry - hop;
  shadedEllipse(body, cx, cy, rx, ry, MOSS_KING_RAMP, { lightDx: 1.5, lightDy: -1.2, specular: true });
  body.ellipse(cx + 1, cy + ry - 4, rx - 6, 2, '#1aa588');
  // The young it will let go of.
  for (const [dx, dy, r] of [
    [-14, 4, 2.8],
    [-8, 9, 2],
    [14, 5, 2.6],
  ] as const) {
    body.ellipse(cx + dx, cy + dy, r, r, '#0b5a5c');
    body.ellipse(cx + dx, cy + dy - 0.5, r - 0.9, r - 0.9, '#5eead4');
    body.set(cx + dx, cy + dy, '#04181c');
  }
  // Moss on its shoulders.
  for (const [dx, dy] of [
    [-14, -5],
    [-10, -9],
    [13, -6],
    [9, -10],
  ] as const) {
    const y = cy + Math.round((dy * ry) / 16);
    body.ellipse(cx + dx, y, 3, 1.6, '#3f7d2b');
    body.set(cx + dx - 1, y - 1, '#a3e635');
    body.set(cx + dx + 1, y, '#84cc16');
  }
  const top = cy - ry + 2;
  const flare = state === 'windup' ? step : 0;
  body.rect(cx - 9, top - 1, 19, 3, KING_CROWN_RAMP.shadow);
  body.rect(cx - 9, top - 1, 19, 1, KING_CROWN_RAMP.light);
  for (const [dx, tall] of [
    [-8, 6],
    [-4, 8],
    [0, 11],
    [4, 8],
    [8, 6],
  ] as const)
    crystalSpire(
      body,
      cx + dx,
      top,
      cx + dx * 1.15,
      top - tall,
      2,
      dx % 8 ? KING_CROWN_RAMP : SLIME_CORE_RAMP,
    );
  body.rect(cx - 1, top, 3, 1, flare ? '#ffffff' : '#7dd3fc');

  const eyeY = cy - Math.round(ry * 0.25);
  const hot = state === 'windup' || (state === 'attack' && step <= 1);
  const mode = state === 'idle' && step === 2 ? 'blink' : hot ? 'flare' : 'angry';
  drawCreatureEye(body, cx - 5, eyeY, 5, 5, '#04181c', '#0ea5e9', '#fef08a', mode);
  drawCreatureEye(body, cx + 6, eyeY, 5, 5, '#04181c', '#0ea5e9', '#fef08a', mode);
  const gape = hot ? 4 : 2;
  body.rect(cx - 5, eyeY + 7, 15, gape, '#04181c');
  for (const x of [-4, 0, 4, 8]) body.rect(cx + x, eyeY + 7, 1, Math.max(1, gape - 1), '#ecfeff');
  body.outline(MOSS_KING_RAMP.outline);
  blitGrid(g, body);
  if (state === 'windup') drawWindupTelegraph(g, 41, cy - 4, step, '#5eead4', '#fef08a');
  else if (state === 'attack' && step === 2)
    for (const x of [4, 9, 37, 42]) drawSparkCluster(g, x, 49, 1, '#ffffff', '#5eead4');
}

const BAT_FUR_RAMP: ColorRamp = {
  outline: '#120524',
  shadow: '#381063',
  mid: '#6b21a8',
  light: '#a855f7',
  spec: '#e9d5ff',
};

const BAT_WING_RAMP: ColorRamp = {
  outline: '#120524',
  shadow: '#270a4a',
  mid: '#581c87',
  light: '#9333ea',
  spec: '#f0abfc',
};

function drawBatWing(
  g: PixelGrid,
  rootX: number,
  rootY: number,
  dir: -1 | 1,
  span: number,
  tipDy: number,
  darkBack: boolean,
): void {
  const tipX = rootX + dir * span;
  const tipY = rootY + tipDy;
  const midX = rootX + dir * Math.round(span * 0.52);
  const midY = rootY + Math.round(tipDy * 0.45) - 3;
  const botInnerX = rootX + dir * Math.round(span * 0.3);
  const botInnerY = rootY + 9 + Math.round(tipDy * 0.15);
  const botOuterX = rootX + dir * Math.round(span * 0.72);
  const botOuterY = rootY + 8 + Math.round(tipDy * 0.45);

  const fillCol = darkBack ? BAT_WING_RAMP.shadow : BAT_WING_RAMP.mid;
  const veinCol = darkBack ? '#4c1d95' : BAT_WING_RAMP.light;
  const boneCol = darkBack ? '#a855f7' : '#d8b4fe';

  fillPolygon(
    g,
    [
      [rootX, rootY],
      [midX, midY],
      [botInnerX, botInnerY],
      [rootX, rootY + 7],
    ],
    fillCol,
  );
  fillPolygon(
    g,
    [
      [midX, midY],
      [tipX, tipY],
      [botOuterX, botOuterY],
      [botInnerX, botInnerY - 2],
    ],
    fillCol,
  );
  g.line(midX, midY, botInnerX, botInnerY, veinCol);
  g.line(midX, midY, botOuterX, botOuterY, veinCol);
  thickLine(g, rootX, rootY, midX, midY, 0, boneCol);
  thickLine(g, midX, midY, tipX, tipY, 0, boneCol);
  g.set(midX, midY - 1, '#f5d0fe');
  g.set(midX + dir, midY - 2, '#ffffff');
}

function drawBat(g: PixelGrid, pose: FramePose): void {
  const body = new PixelGrid(g.w, g.h);
  const { state, step } = pose;

  let cx = 23;
  let cy = 28;
  let nearWingDy = 0;
  let farWingDy = 0;
  let nearSpan = 16;
  let farSpan = 13;
  let mouthOpen = 0;

  if (state === 'idle') {
    cy = [27, 29, 28, 26][step]!;
    nearWingDy = [-9, -1, 8, -2][step]!;
    farWingDy = [-8, 0, 7, -1][step]!;
  } else if (state === 'move') {
    cx = [24, 26, 25, 24][step]!;
    cy = [26, 29, 27, 25][step]!;
    nearWingDy = [-11, 10, 4, -8][step]!;
    farWingDy = [-9, 8, 2, -6][step]!;
    nearSpan = [17, 15, 16, 17][step]!;
    farSpan = [14, 12, 13, 14][step]!;
    mouthOpen = 1;
  } else if (state === 'windup') {
    cx = [22, 20, 19, 18][step]!;
    cy = [25, 23, 21, 20][step]!;
    nearWingDy = [-7, -11, -13, -14][step]!;
    farWingDy = [-7, -10, -12, -13][step]!;
    nearSpan = [15, 16, 17, 17][step]!;
    farSpan = [12, 13, 14, 14][step]!;
    mouthOpen = [1, 2, 3, 4][step]!;
  } else {
    // Cleanly positioned at cx=22..24 so hawk-dive + double sonic wave stay 100% inside frame!
    cx = [23, 25, 24, 23][step]!;
    cy = [31, 32, 29, 27][step]!;
    nearWingDy = [-12, -10, 4, -4][step]!;
    farWingDy = [-11, -8, 3, -3][step]!;
    nearSpan = [17, 16, 15, 15][step]!;
    farSpan = [13, 12, 12, 13][step]!;
    mouthOpen = [4, 4, 2, 0][step]!;
  }

  if (state === 'attack' && step <= 1) {
    drawBatWing(body, cx - 4, cy - 3, -1, nearSpan, nearWingDy, false);
    drawBatWing(body, cx - 2, cy - 5, -1, farSpan, farWingDy - 3, true);
  } else {
    drawBatWing(body, cx + 4, cy - 2, 1, farSpan, farWingDy, true);
    drawBatWing(body, cx - 4, cy - 2, -1, nearSpan, nearWingDy, false);
  }

  // Curled clawed feet
  body.rect(cx - 4, cy + 9, 2, 3, '#c084fc');
  body.rect(cx + 2, cy + 9, 2, 3, '#c084fc');
  body.set(cx - 4, cy + 12, '#f5d0fe');
  body.set(cx + 3, cy + 12, '#f5d0fe');

  // Sculpted bat lower torso + distinct fluffy head (clear neck silhouette!)
  shadedEllipse(body, cx - 1, cy + 4, 6, 6, BAT_FUR_RAMP, { lightDx: 1, lightDy: -1, selout: true });
  body.ellipse(cx, cy + 5, 3.5, 3, '#a855f7');
  body.rect(cx, cy + 4, 3, 2, '#d8b4fe');
  // Distinct cheek-tufted head slightly forward-right
  shadedEllipse(body, cx + 2, cy - 3, 6.5, 5.5, BAT_FUR_RAMP, { lightDx: 1, lightDy: -1, selout: true });
  // Cute fierce cheek fur tufts
  body.rect(cx - 5, cy - 2, 2, 2, BAT_FUR_RAMP.mid);
  body.rect(cx + 8, cy - 2, 2, 2, BAT_FUR_RAMP.light);

  // Tall alert pointed ears with rose lining angled 3/4 right
  const earBackX = cx - 2;
  const earFrontX = cx + 5;
  fillPolygon(
    body,
    [
      [earBackX - 2, cy - 6],
      [earBackX - 4, cy - 15],
      [earBackX + 2, cy - 8],
    ],
    BAT_FUR_RAMP.shadow,
  );
  fillPolygon(
    body,
    [
      [earBackX - 1, cy - 7],
      [earBackX - 3, cy - 13],
      [earBackX + 1, cy - 8],
    ],
    '#e11d48',
  );
  fillPolygon(
    body,
    [
      [earFrontX - 1, cy - 7],
      [earFrontX + 2, cy - 16],
      [earFrontX + 4, cy - 7],
    ],
    BAT_FUR_RAMP.mid,
  );
  fillPolygon(
    body,
    [
      [earFrontX, cy - 8],
      [earFrontX + 2, cy - 14],
      [earFrontX + 3, cy - 8],
    ],
    '#fb7185',
  );

  // Piercing ruby-gold eyes
  const eyeMode =
    state === 'idle' && step === 2
      ? 'blink'
      : state === 'windup' && step >= 2
        ? 'flare'
        : state === 'attack' && step <= 1
          ? 'flare'
          : state === 'windup'
            ? 'angry'
            : 'normal';
  drawCreatureEye(body, cx + 1, cy - 5, 3, 3, '#090312', '#f43f5e', '#fde047', eyeMode);
  drawCreatureEye(body, cx + 6, cy - 5, 3, 3, '#090312', '#f43f5e', '#fde047', eyeMode);

  // Fanged snout & mouth
  const my = cy;
  body.rect(cx + 2, my, 6, 2 + mouthOpen, '#240519');
  if (mouthOpen >= 2) {
    body.rect(cx + 3, my + 1, 4, mouthOpen, '#be123c');
  }
  body.set(cx + 3, my + 1, '#ffffff');
  body.set(cx + 6, my + 1, '#ffffff');
  if (mouthOpen >= 2) {
    body.set(cx + 3, my + 1 + mouthOpen, '#ffffff');
    body.set(cx + 6, my + 1 + mouthOpen, '#ffffff');
  }

  body.outline(BAT_FUR_RAMP.outline);
  blitGrid(g, body);

  if (state === 'windup') {
    drawWindupTelegraph(g, cx + 10, cy + 1, step, '#e879f9', '#fde047');
  } else if (state === 'attack' && step <= 2) {
    if (step === 0) {
      drawSlashArc(g, cx + 7, cy + 1, 9, 9, -55, 55, '#9333ea', '#f43f5e', '#ffffff', 2);
    } else if (step === 1) {
      drawSlashArc(g, cx + 6, cy + 1, 13, 12, -62, 62, '#7e22ce', '#f43f5e', '#fef08a', 2.8);
      drawSlashArc(g, cx + 10, cy + 1, 8, 9, -48, 48, '#a855f7', '#fb7185', '#ffffff', 2);
    } else {
      drawSparkCluster(g, Math.min(44, cx + 13), cy + 1, 1, '#f5d0fe', '#c084fc');
    }
  }
}

// ============================================================================
// 3. HOUND — Crystalline Cave Hound (4-Leg Gallop, Dorsal Crystal Ridge, Snarl)
// ============================================================================

const HOUND_PELT_RAMP: ColorRamp = {
  outline: '#080c18',
  shadow: '#1e293b',
  mid: '#3b4c66',
  light: '#64748b',
  spec: '#cbd5e1',
};

const HOUND_CRYSTAL_RAMP: ColorRamp = {
  outline: '#062c30',
  shadow: '#0f766e',
  mid: '#14b8a6',
  light: '#5eead4',
  spec: '#f0fdfa',
};

function drawHoundLeg(
  g: PixelGrid,
  hipX: number,
  hipY: number,
  kneeX: number,
  kneeY: number,
  pawX: number,
  pawY: number,
  dark: boolean,
): void {
  const upperCol = dark ? '#162033' : HOUND_PELT_RAMP.mid;
  const lowerCol = dark ? '#243247' : HOUND_PELT_RAMP.light;
  thickLine(g, hipX, hipY, kneeX, kneeY, 1, upperCol);
  thickLine(g, kneeX, kneeY, pawX, pawY, 1, lowerCol);
  g.rect(Math.round(pawX), Math.round(pawY), 3, 2, dark ? '#334155' : '#94a3b8');
  g.set(Math.round(pawX) + 2, Math.round(pawY) + 1, '#e2e8f0');
}

function drawHound(g: PixelGrid, pose: FramePose): void {
  const body = new PixelGrid(g.w, g.h);
  const { state, step } = pose;

  let cx = 21;
  let cy = 34;
  let headDx = 11;
  let headDy = -6;
  let tailTipX = 5;
  let tailTipY = 26;
  let jawOpen = 1;
  let earsPinned = false;

  let bFar = [-10, 14];
  let bNear = [-6, 15];
  let fFar = [6, 14];
  let fNear = [10, 15];

  if (state === 'idle') {
    cy = [34, 35, 34, 33][step]!;
    tailTipY = [26, 28, 25, 24][step]!;
    jawOpen = [1, 2, 1, 1][step]!;
    bFar = [-10, 15];
    bNear = [-6, 15];
    fFar = [6, 15];
    fNear = [9, 15];
  } else if (state === 'move') {
    earsPinned = true;
    const bob = [-3, 0, -2, 1][step]!;
    cy = 34 + bob;
    cx = [22, 21, 22, 21][step]!;
    tailTipX = [3, 5, 4, 3][step]!;
    tailTipY = [31, 29, 32, 30][step]!;
    jawOpen = 2;
    if (step === 0) {
      bFar = [-14, 13];
      bNear = [-11, 15];
      fFar = [10, 12];
      fNear = [14, 11];
    } else if (step === 1) {
      bFar = [-4, 15];
      bNear = [-1, 14];
      fFar = [2, 15];
      fNear = [5, 14];
    } else if (step === 2) {
      bFar = [-12, 14];
      bNear = [-9, 16];
      fFar = [8, 16];
      fNear = [13, 14];
    } else {
      bFar = [-13, 14];
      bNear = [-7, 15];
      fFar = [4, 15];
      fNear = [9, 15];
    }
  } else if (state === 'windup') {
    earsPinned = true;
    cx = [20, 19, 18, 17][step]!;
    cy = [36, 37, 38, 38][step]!;
    headDx = 11;
    headDy = [-4, -3, -2, -2][step]!;
    tailTipX = 4;
    tailTipY = [27, 25, 24, 23][step]!;
    jawOpen = [2, 3, 4, 4][step]!;
    bFar = [-9, 11];
    bNear = [-5, 12];
    fFar = [7, 11];
    fNear = [11, 11];
  } else {
    // Pulled cleanly to cx=19..21 so wolf snout + triple claw slash fit 100% inside x=2..46!
    earsPinned = true;
    cx = [20, 21, 21, 21][step]!;
    cy = [31, 32, 35, 34][step]!;
    headDx = [11, 12, 11, 11][step]!;
    headDy = [-4, -3, -5, -6][step]!;
    tailTipX = [4, 5, 5, 5][step]!;
    tailTipY = [29, 30, 28, 26][step]!;
    jawOpen = [4, 4, 2, 1][step]!;
    if (step <= 1) {
      bFar = [-13, 15];
      bNear = [-10, 16];
      fFar = [8, 14];
      fNear = [14, step === 0 ? 4 : 8];
    } else {
      bFar = [-10, 14];
      bNear = [-6, 15];
      fFar = [7, 14];
      fNear = [11, 14];
    }
  }

  // Far legs
  drawHoundLeg(body, cx - 8, cy + 3, cx + bFar[0]! * 0.65, cy + 9, cx + bFar[0]!, cy + bFar[1]!, true);
  drawHoundLeg(body, cx + 6, cy + 3, cx + fFar[0]! * 0.85, cy + 9, cx + fFar[0]!, cy + fFar[1]!, true);

  // Whipping crystal-tipped tail
  thickLine(body, cx - 10, cy - 1, tailTipX + 2, tailTipY + 2, 1, HOUND_PELT_RAMP.shadow);
  body.line(cx - 10, cy - 2, tailTipX + 3, tailTipY + 1, HOUND_PELT_RAMP.light);
  crystalSpire(body, tailTipX + 3, tailTipY + 2, tailTipX - 1, tailTipY - 2, 2, HOUND_CRYSTAL_RAMP);

  // Muscular lupine torso
  shadedEllipse(body, cx - 4, cy + 1, 8, 5, HOUND_PELT_RAMP, { lightDx: 1, lightDy: -1 });
  shadedEllipse(body, cx + 4, cy, 8, 6, HOUND_PELT_RAMP, { lightDx: 1, lightDy: -1, specular: true });
  body.line(cx - 9, cy - 4, cx + 9, cy - 5, HOUND_PELT_RAMP.spec);

  // Jagged dorsal crystal ridge
  const crystalGlow = state === 'windup' && step >= 2;
  const cRamp: ColorRamp = crystalGlow
    ? { outline: '#083344', shadow: '#0ea5e9', mid: '#67e8f9', light: '#e0f2fe', spec: '#ffffff' }
    : HOUND_CRYSTAL_RAMP;
  crystalSpire(body, cx - 6, cy - 4, cx - 9, cy - 10, 2, cRamp);
  crystalSpire(body, cx - 1, cy - 5, cx - 3, cy - 12, 2.3, cRamp);
  crystalSpire(body, cx + 4, cy - 5, cx + 3, cy - 11, 2, cRamp);

  // Near legs
  drawHoundLeg(body, cx - 5, cy + 4, cx + bNear[0]! * 0.7, cy + 10, cx + bNear[0]!, cy + bNear[1]!, false);
  drawHoundLeg(
    body,
    cx + 8,
    cy + 3,
    cx + fNear[0]! * 0.85,
    cy + (state === 'attack' && step <= 1 ? 5 : 10),
    cx + fNear[0]!,
    cy + fNear[1]!,
    false,
  );

  // Sleek tapered angular wolf head facing RIGHT!
  const hx = cx + headDx;
  const hy = cy + headDy;
  // Fluffy neck ruff
  shadedEllipse(body, hx - 4, hy + 3, 5, 5, HOUND_PELT_RAMP, { lightDx: 1, lightDy: -1 });
  // Tapered wolf skull & sharp muzzle
  shadedEllipse(body, hx, hy, 5.5, 4.5, HOUND_PELT_RAMP, { lightDx: 1, lightDy: -1, selout: true });
  fillPolygon(
    body,
    [
      [hx + 2, hy - 3],
      [hx + 9, hy - 1],
      [hx + 8, hy + 1],
      [hx + 2, hy + 1],
    ],
    HOUND_PELT_RAMP.mid,
  );
  body.line(hx + 2, hy - 3, hx + 8, hy - 1, HOUND_PELT_RAMP.spec);
  body.rect(hx + 8, hy - 2, 2, 2, '#090d18'); // crisp dark wolf nose

  // Alert or pinned pointed ears
  if (earsPinned) {
    fillPolygon(
      body,
      [
        [hx - 2, hy - 3],
        [hx - 9, hy - 6],
        [hx - 3, hy - 1],
      ],
      HOUND_PELT_RAMP.shadow,
    );
    fillPolygon(
      body,
      [
        [hx, hy - 4],
        [hx - 7, hy - 7],
        [hx - 1, hy - 2],
      ],
      HOUND_PELT_RAMP.light,
    );
  } else {
    fillPolygon(
      body,
      [
        [hx - 4, hy - 3],
        [hx - 6, hy - 10],
        [hx - 1, hy - 4],
      ],
      HOUND_PELT_RAMP.shadow,
    );
    fillPolygon(
      body,
      [
        [hx - 1, hy - 4],
        [hx, hy - 11],
        [hx + 2, hy - 4],
      ],
      HOUND_PELT_RAMP.light,
    );
  }

  // Open snarling jaw & white fangs
  body.rect(hx + 2, hy + 1, 6, 1 + jawOpen, '#580d14');
  body.rect(hx + 2, hy + 1 + jawOpen, 5, 2, HOUND_PELT_RAMP.shadow);
  body.set(hx + 3, hy + 1, '#ffffff');
  body.set(hx + 6, hy + 1, '#ffffff');
  if (jawOpen >= 2) {
    body.set(hx + 4, hy + jawOpen, '#ffffff');
    body.set(hx + 2, hy + 2, '#f43f5e');
  }

  // Glowing crimson-gold predator eye
  const eyeMode =
    state === 'idle' && step === 2
      ? 'blink'
      : state === 'windup' && step >= 2
        ? 'flare'
        : state === 'attack' && step <= 1
          ? 'flare'
          : 'angry';
  drawCreatureEye(body, hx + 1, hy - 3, 3, 2, '#090d16', '#ef4444', '#fef08a', eyeMode);

  body.outline(HOUND_PELT_RAMP.outline);
  blitGrid(g, body);

  if (state === 'windup') {
    drawWindupTelegraph(g, cx + 1, cy - 11, step, '#2dd4bf', '#fef08a');
    if (step >= 2) {
      drawSparkCluster(g, hx + 6, hy + 1, 1, '#ffffff', '#ef4444');
    }
  } else if (state === 'attack' && step <= 2) {
    if (step === 0) {
      drawSlashArc(g, hx + 2, hy + 4, 8, 9, -55, 55, '#0f766e', '#5eead4', '#ffffff', 2);
    } else if (step === 1) {
      drawSlashArc(g, hx, hy + 5, 11, 11, -62, 62, '#dc2626', '#f97316', '#fef08a', 2.4);
      drawSlashArc(g, hx + 3, hy + 5, 11, 11, -52, 52, '#0d9488', '#5eead4', '#ffffff', 2.2);
      drawSparkCluster(g, Math.min(44, hx + 11), hy + 3, 2, '#ffffff', '#5eead4');
    } else {
      drawSparkCluster(g, Math.min(44, hx + 9), hy + 5, 1, '#ccfbf1', '#14b8a6');
    }
  }
}

// ============================================================================
// 4. SCORPION — Amber Crystal Scorpion (Scuttle Legs, Pincers, Arched Stinger)
// ============================================================================

const SCORP_CHITIN_RAMP: ColorRamp = {
  outline: '#1e0b04',
  shadow: '#6b2708',
  mid: '#b45309',
  light: '#f59e0b',
  spec: '#fef08a',
};

const SCORP_VENOM_RAMP: ColorRamp = {
  outline: '#2b0709',
  shadow: '#b91c1c',
  mid: '#ef4444',
  light: '#facc15',
  spec: '#ffffff',
};

function drawScorpion(g: PixelGrid, pose: FramePose): void {
  const body = new PixelGrid(g.w, g.h);
  const { state, step } = pose;

  let cx = 22;
  let cy = 38;
  let legCycle = 0;
  let pincerReach = 0;
  let pincerSnap = 0;
  let tailCoil = 0;

  if (state === 'idle') {
    cy = [38, 39, 38, 38][step]!;
    pincerSnap = step % 2;
    tailCoil = [0, -1, 1, 0][step]!;
  } else if (state === 'move') {
    legCycle = step;
    cy = [38, 37, 38, 37][step]!;
    cx = [22, 23, 23, 22][step]!;
    pincerReach = [1, 2, 1, 0][step]!;
    pincerSnap = step % 2;
    tailCoil = [0, 1, 0, -1][step]!;
  } else if (state === 'windup') {
    cx = [21, 20, 19, 18][step]!;
    cy = [38, 39, 39, 40][step]!;
    pincerReach = [-1, -2, -2, -3][step]!;
    pincerSnap = 2;
    tailCoil = [-2, -4, -6, -7][step]!;
  } else {
    // Centered cleanly at cx=21..22 so overhead whip-sting slash fits 100% inside x=2..45!
    cx = [21, 22, 22, 22][step]!;
    cy = [38, 39, 38, 38][step]!;
    pincerReach = [3, 4, 2, 0][step]!;
    pincerSnap = [2, 0, 1, 0][step]!;
    tailCoil = [5, 11, 5, 1][step]!;
  }

  for (let l = 0; l < 4; l++) {
    const stride =
      state === 'move'
        ? (l + legCycle) % 2 === 0
          ? 2
          : -2
        : state === 'idle' && step === 2 && l % 2 === 0
          ? 1
          : 0;
    const bx = cx - 8 + l * 5;
    thickLine(body, bx, cy - 3, bx + 2 + stride, cy - 7, 0, SCORP_CHITIN_RAMP.shadow);
    thickLine(body, bx + 2 + stride, cy - 7, bx + 5 + stride, cy - 2, 0, SCORP_CHITIN_RAMP.mid);
    const kneeX = bx - 2 + stride;
    const kneeY = cy + 4;
    const footX = bx - 3 + stride;
    const footY = 49 - (state === 'move' && (l + legCycle) % 2 === 0 ? 2 : 0);
    thickLine(body, bx, cy + 2, kneeX, kneeY, 1, SCORP_CHITIN_RAMP.shadow);
    thickLine(body, kneeX, kneeY, footX, footY, 0, SCORP_CHITIN_RAMP.mid);
    body.set(kneeX, kneeY, SCORP_CHITIN_RAMP.light);
    body.set(footX, footY, SCORP_CHITIN_RAMP.spec);
  }

  const fpX = cx + 11 + pincerReach;
  const fpY = cy - 7;
  thickLine(body, cx + 6, cy - 4, fpX - 2, fpY + 1, 1, SCORP_CHITIN_RAMP.shadow);
  shadedEllipse(body, fpX + 1, fpY, 4, 3, SCORP_CHITIN_RAMP);
  body.line(fpX + 3, fpY - 1, fpX + 6, fpY - 2 - pincerSnap, SCORP_CHITIN_RAMP.light);
  body.line(fpX + 3, fpY + 1, fpX + 6, fpY + 1 + pincerSnap, SCORP_CHITIN_RAMP.light);

  shadedEllipse(body, cx - 2, cy, 12, 7, SCORP_CHITIN_RAMP, {
    lightDx: 1,
    lightDy: -1.5,
    specular: true,
    selout: true,
  });
  body.line(cx - 8, cy - 4, cx - 8, cy + 4, SCORP_CHITIN_RAMP.shadow);
  body.line(cx - 3, cy - 5, cx - 3, cy + 5, SCORP_CHITIN_RAMP.shadow);
  body.line(cx + 2, cy - 5, cx + 2, cy + 5, SCORP_CHITIN_RAMP.shadow);
  body.line(cx - 7, cy - 4, cx + 5, cy - 4, SCORP_CHITIN_RAMP.spec);

  const eyeHot = state === 'windup' || (state === 'attack' && step <= 1);
  body.rect(cx + 6, cy - 4, 2, 2, eyeHot ? '#ffffff' : '#fde047');
  body.rect(cx + 9, cy - 3, 2, 2, eyeHot ? '#fde047' : '#f59e0b');
  body.set(cx + 7, cy - 4, '#ffffff');

  const npX = cx + 12 + pincerReach;
  const npY = cy + 2;
  thickLine(body, cx + 6, cy + 1, npX - 3, npY, 1, SCORP_CHITIN_RAMP.mid);
  shadedEllipse(body, npX, npY, 5, 3.5, SCORP_CHITIN_RAMP, {
    lightDx: 1,
    lightDy: -1,
    specular: true,
    selout: true,
  });
  body.line(npX + 3, npY - 1, npX + 7, npY - 3 - pincerSnap, SCORP_CHITIN_RAMP.light);
  body.line(npX + 3, npY + 2, npX + 7, npY + 2 + pincerSnap, SCORP_CHITIN_RAMP.light);
  body.set(npX + 7, npY - 3 - pincerSnap, SCORP_CHITIN_RAMP.spec);

  const tailPts: [number, number][] =
    tailCoil > 4
      ? [
          [cx - 10, cy - 1],
          [cx - 11, cy - 9],
          [cx - 5, cy - 17],
          [cx + 3, cy - 19],
          [cx + 10, cy - 14 + (tailCoil > 8 ? 5 : 0)],
          [cx + 14 + (tailCoil > 8 ? 2 : 0), cy - 8 + (tailCoil > 8 ? 7 : 0)],
        ]
      : [
          [cx - 10, cy - 1],
          [cx - 14 + Math.round(tailCoil * 0.3), cy - 7],
          [cx - 13 + Math.round(tailCoil * 0.5), cy - 15],
          [cx - 8 + Math.round(tailCoil * 0.6), cy - 22 + Math.min(0, Math.round(tailCoil * 0.4))],
          [cx + 1 + Math.round(tailCoil * 0.7), cy - 24 + Math.min(0, Math.round(tailCoil * 0.3))],
          [cx + 8 + tailCoil, cy - 20 + Math.min(0, Math.round(tailCoil * 0.2))],
        ];

  for (let i = 0; i < tailPts.length - 1; i++) {
    const [x1, y1] = tailPts[i]!;
    const [x2, y2] = tailPts[i + 1]!;
    thickLine(body, x1, y1, x2, y2, i < 3 ? 2 : 1, SCORP_CHITIN_RAMP.shadow);
    thickLine(
      body,
      x1 + 1,
      y1 - 1,
      x2 + 1,
      y2 - 1,
      1,
      i >= 3 ? SCORP_CHITIN_RAMP.light : SCORP_CHITIN_RAMP.mid,
    );
    body.set(Math.round((x1 + x2) * 0.5), Math.round((y1 + y2) * 0.5) - 1, SCORP_CHITIN_RAMP.spec);
  }

  const [stBaseX, stBaseY] = tailPts[tailPts.length - 1]!;
  const stTipX = stBaseX + (tailCoil > 4 ? 5 : 6);
  const stTipY = stBaseY + (tailCoil > 4 ? 5 : 4);
  crystalSpire(body, stBaseX, stBaseY, stTipX, stTipY, 2.5, SCORP_VENOM_RAMP);

  body.outline(SCORP_CHITIN_RAMP.outline);
  blitGrid(g, body);

  if (state === 'windup') {
    drawWindupTelegraph(g, stTipX, stTipY, step, '#ef4444', '#fef08a');
  } else if (state === 'attack' && step <= 2) {
    if (step === 0) {
      drawSlashArc(g, cx + 6, cy - 12, 13, 12, -100, 15, '#b91c1c', '#f97316', '#fef08a', 2.4);
    } else if (step === 1) {
      drawSlashArc(g, cx + 6, cy - 6, 14, 15, -90, 35, '#dc2626', '#facc15', '#ffffff', 3);
      drawSparkCluster(g, Math.min(44, stTipX + 1), stTipY + 1, 2, '#ffffff', '#facc15');
    } else {
      drawSparkCluster(g, Math.min(44, stTipX), stTipY, 1, '#fef08a', '#ef4444');
    }
  }
}

// ============================================================================
// 5. SERPENT — Jade Spore-Cobra Serpent (S-Wave Coils, Hood, Spore Sacs, Fangs)
// ============================================================================

const SERPENT_SCALE_RAMP: ColorRamp = {
  outline: '#041a15',
  shadow: '#064e3b',
  mid: '#059669',
  light: '#34d399',
  spec: '#a7f3d0',
};

const SERPENT_SPORE_RAMP: ColorRamp = {
  outline: '#082f49',
  shadow: '#0284c7',
  mid: '#38bdf8',
  light: '#a3e635',
  spec: '#f0fdfa',
};

const SPORE_MOTHER_RAMP: ColorRamp = {
  outline: '#1a0b2e',
  shadow: '#3b1a63',
  mid: '#6d3fb0',
  light: '#b48cf0',
  spec: '#f3e8ff',
};
const SPORE_CAP_RAMP: ColorRamp = {
  outline: '#4a044e',
  shadow: '#86198f',
  mid: '#d946ef',
  light: '#f5a5fd',
  spec: '#ffffff',
};

function drawSerpent(
  g: PixelGrid,
  pose: FramePose,
  scales: ColorRamp = SERPENT_SCALE_RAMP,
  mother = false,
): void {
  const body = new PixelGrid(g.w, g.h);
  const { state, step } = pose;

  let baseX = 20;
  let midX = 17;
  let neckX = 24;
  let headX = 30;
  let headY = 17;
  let hoodW = 11;
  let tongueOut = false;
  let jawOpen = 0;

  if (state === 'idle') {
    const sway = [0, 2, 0, -2][step]!;
    midX = 17 - sway;
    neckX = 24 + sway;
    headX = 29 + sway;
    headY = [17, 18, 17, 16][step]!;
    tongueOut = step === 1 || step === 2;
  } else if (state === 'move') {
    const w1 = [3, 0, -3, 0][step]!;
    const w2 = [0, 3, 0, -3][step]!;
    const w3 = [-2, 0, 2, 0][step]!;
    baseX = 19 + w3;
    midX = 19 + w2;
    neckX = 26 + w1;
    headX = 32 + Math.round(w1 * 0.5);
    headY = [18, 19, 18, 17][step]!;
    tongueOut = step !== 3;
  } else if (state === 'windup') {
    baseX = 20;
    midX = [16, 14, 13, 12][step]!;
    neckX = [20, 18, 16, 15][step]!;
    headX = [25, 23, 21, 20][step]!;
    headY = [18, 19, 20, 20][step]!;
    hoodW = [12, 13, 14, 14][step]!;
    jawOpen = [1, 2, 3, 4][step]!;
    tongueOut = step <= 1;
  } else {
    // Anchored slightly left (baseX=16, headX=31..32) so fangs + venom burst stay 100% inside x=2..45!
    baseX = 16;
    midX = [18, 19, 18, 19][step]!;
    neckX = [24, 26, 24, 24][step]!;
    headX = [31, 32, 30, 29][step]!;
    headY = [21, 22, 19, 17][step]!;
    hoodW = [9, 8, 10, 11][step]!;
    jawOpen = [4, 4, 2, 0][step]!;
    tongueOut = step === 2;
  }

  shadedEllipse(body, baseX, 46, 12, 4.5, scales, { lightDx: 1, lightDy: -1, selout: true });
  thickLine(body, baseX - 10, 46, Math.max(3, baseX - 14), 42, 1, scales.mid);
  body.set(Math.max(3, baseX - 14), 41, scales.light);
  body.rect(baseX - 4, 45, 9, 2, scales.spec);
  body.set(baseX - 1, 45, scales.mid);
  body.set(baseX + 3, 45, scales.mid);

  const spinePts: [number, number][] = [
    [baseX + 2, 43],
    [midX, 37],
    [Math.round((midX + neckX) * 0.5), 30],
    [neckX, 24],
    [headX - 3, headY + 2],
  ];
  for (let i = 0; i < spinePts.length - 1; i++) {
    const [x1, y1] = spinePts[i]!;
    const [x2, y2] = spinePts[i + 1]!;
    thickLine(body, x1, y1, x2, y2, 4, scales.shadow);
    thickLine(body, x1 + 1, y1 - 1, x2 + 1, y2 - 1, 3, scales.mid);
    thickLine(body, x1 + 2, y1 - 1, x2 + 2, y2 - 1, 1, scales.spec);
  }

  const hoodCx = headX - 5;
  const hoodCy = headY + 4;
  shadedEllipse(body, hoodCx, hoodCy, hoodW, 8, scales, {
    lightDx: 1,
    lightDy: -1,
    selout: true,
  });
  const sporeHot = state === 'windup' || (state === 'attack' && step <= 1);
  const sacCol = sporeHot ? '#bef264' : SERPENT_SPORE_RAMP.mid;
  const sacCore = sporeHot ? '#ffffff' : '#e0f2fe';
  body.ellipse(hoodCx - 5, hoodCy - 1, 2.5, 2.5, SERPENT_SPORE_RAMP.shadow);
  body.ellipse(hoodCx - 5, hoodCy - 1, 1.5, 1.5, sacCol);
  body.set(hoodCx - 5, hoodCy - 2, sacCore);
  body.ellipse(hoodCx + 2, hoodCy + 2, 2.5, 2, SERPENT_SPORE_RAMP.shadow);
  body.ellipse(hoodCx + 2, hoodCy + 2, 1.5, 1.2, sacCol);
  body.set(hoodCx + 2, hoodCy + 1, sacCore);
  body.line(hoodCx - 7, hoodCy + 3, hoodCx - 1, hoodCy + 6, '#38bdf8');
  body.line(hoodCx - 1, hoodCy + 6, hoodCx + 4, hoodCy + 4, '#67e8f9');

  shadedEllipse(body, headX, headY - 2, 6, 4, scales, {
    lightDx: 1,
    lightDy: -1,
    specular: true,
    selout: true,
  });
  body.rect(headX + 2, headY - 3, 5, 3, scales.light);
  body.rect(headX - 3, headY - 6, 5, 2, scales.spec);

  if (jawOpen > 0) {
    body.rect(headX + 1, headY, 6, jawOpen + 1, '#4c0519');
    body.line(headX + 1, headY + jawOpen + 1, headX + 6, headY + jawOpen + 1, scales.mid);
    body.rect(headX + 5, headY, 1, 2, '#ffffff');
    body.rect(headX + 3, headY, 1, 2, '#ffffff');
    body.set(headX + 5, headY + 2, '#bef264');
  } else {
    body.set(headX + 5, headY, '#ffffff');
  }

  if (tongueOut) {
    const ty = headY + 1;
    body.line(headX + 6, ty, headX + 10, ty, '#f43f5e');
    body.set(headX + 11, ty - 1, '#fb7185');
    body.set(headX + 11, ty + 1, '#fb7185');
  }

  const eyeMode =
    state === 'idle' && step === 2
      ? 'blink'
      : state === 'windup' && step >= 2
        ? 'flare'
        : state === 'attack' && step <= 1
          ? 'flare'
          : 'angry';
  drawCreatureEye(body, headX + 1, headY - 4, 3, 3, '#041a15', '#facc15', '#ffffff', eyeMode);

  // The mother of them all wears the wood she lives in: a cap for a crown, and young ones along her coils.
  if (mother) {
    const toadstool = (x: number, y: number, r: number) => {
      body.rect(x - 1, y, 3, Math.max(2, Math.round(r * 0.7)), '#e9d5ff');
      shadedEllipse(body, x, y - 1, r, r * 0.6, SPORE_CAP_RAMP, { lightDx: -1, lightDy: -1, specular: true });
      body.set(x - Math.round(r * 0.4), y - 2, '#fef9c3');
      body.set(x + Math.round(r * 0.4), y - 1, '#fef9c3');
    };
    toadstool(headX - 1, headY - 8, 8);
    body.rect(headX - 5, headY - 11, 2, 2, '#fef9c3');
    body.rect(headX + 1, headY - 10, 2, 2, '#fef9c3');
    toadstool(baseX - 8, 42, 4);
    toadstool(baseX + 9, 43, 3);
    toadstool(midX - 4, 34, 3);
  }

  body.outline(scales.outline);
  blitGrid(g, body);

  if (state === 'windup') {
    drawWindupTelegraph(g, headX + 7, headY + 1, step, '#a3e635', '#fef08a');
    if (step >= 2) {
      drawSparkCluster(g, hoodCx - 5, hoodCy - 1, 1, '#ffffff', '#38bdf8');
    }
  } else if (state === 'attack' && step <= 2) {
    if (step === 0) {
      drawSlashArc(g, headX + 4, headY + 1, 7, 7, -45, 45, '#059669', '#a3e635', '#ffffff', 2);
    } else if (step === 1) {
      drawSlashArc(g, headX + 2, headY + 1, 9, 9, -52, 52, '#0284c7', '#a3e635', '#ffffff', 2.8);
      // Venom spray bolts shooting cleanly inside frame!
      g.line(headX + 6, headY, Math.min(45, headX + 12), headY - 4, '#a3e635');
      g.line(headX + 6, headY + 2, Math.min(45, headX + 12), headY + 5, '#38bdf8');
      drawSparkCluster(g, Math.min(44, headX + 11), headY - 3, 1, '#ffffff', '#a3e635');
      drawSparkCluster(g, Math.min(44, headX + 11), headY + 4, 1, '#ffffff', '#38bdf8');
    } else {
      drawSparkCluster(g, Math.min(44, headX + 9), headY + 1, 1, '#d9f99d', '#38bdf8');
    }
  }
}

// ============================================================================
// 6. WRAITH — Spectral Lantern Wraith (Billowing Cloak + Glowing Lantern-Hand)
// ============================================================================

const WRAITH_CLOAK_RAMP: ColorRamp = {
  outline: '#060c1f',
  shadow: '#172554',
  mid: '#0369a1',
  light: '#38bdf8',
  spec: '#bae6fd',
};

const WRAITH_LANTERN_RAMP: ColorRamp = {
  outline: '#240538',
  shadow: '#6b21a8',
  mid: '#c084fc',
  light: '#f0abfc',
  spec: '#ffffff',
};

function drawWraith(g: PixelGrid, pose: FramePose): void {
  const body = new PixelGrid(g.w, g.h);
  const { state, step } = pose;

  let cx = 22;
  let cy = 25;
  let lean = 2;
  let tailDrift = -3;
  let lanternX = 35;
  let lanternY = 25;
  let lanternScale = 1;

  if (state === 'idle') {
    cy = [25, 24, 25, 26][step]!;
    tailDrift = [-3, -4, -2, -3][step]!;
    lanternX = [35, 36, 35, 34][step]!;
    lanternY = cy + [1, -1, 0, 2][step]!;
  } else if (state === 'move') {
    cx = [23, 24, 24, 23][step]!;
    cy = [24, 23, 24, 25][step]!;
    lean = 5;
    tailDrift = [-8, -10, -7, -9][step]!;
    lanternX = 37;
    lanternY = cy - 1 + [0, -1, 0, 1][step]!;
  } else if (state === 'windup') {
    cx = [21, 19, 18, 17][step]!;
    cy = [24, 22, 21, 20][step]!;
    lean = [-1, -2, -3, -3][step]!;
    tailDrift = [-4, -5, -6, -7][step]!;
    lanternX = [33, 32, 31, 30][step]!;
    lanternY = [20, 16, 13, 11][step]!;
    lanternScale = step >= 2 ? 1.5 : 1.2;
  } else {
    // Anchored at cx=20..22 so the full spectral scythe-wave fits 100% inside x=2..45!
    cx = [21, 22, 22, 22][step]!;
    cy = [25, 26, 25, 25][step]!;
    lean = [5, 6, 4, 2][step]!;
    tailDrift = [-9, -10, -7, -4][step]!;
    lanternX = [32, 34, 35, 35][step]!;
    lanternY = [22, 27, 26, 25][step]!;
    lanternScale = step <= 1 ? 1.35 : 1;
  }

  for (let i = 0; i < 4; i++) {
    const startX = cx - 5 + i * 4;
    const startY = cy + 8;
    const wave = Math.round(Math.sin(step * 1.6 + i * 1.4) * 2);
    const endX = Math.max(3, startX + tailDrift + wave - (3 - i));
    const endY = cy + 20 + (i % 2 === 0 ? 3 : -1);
    thickLine(body, startX, startY, endX, endY, i === 1 || i === 2 ? 2 : 1, WRAITH_CLOAK_RAMP.shadow);
    body.line(
      startX + 1,
      startY,
      endX + 1,
      endY - 2,
      i >= 2 ? WRAITH_CLOAK_RAMP.light : WRAITH_CLOAK_RAMP.mid,
    );
  }

  fillPolygon(
    body,
    [
      [cx - 8, cy + 12],
      [cx - 6 + Math.round(lean * 0.3), cy - 3],
      [cx + 6 + Math.round(lean * 0.5), cy - 3],
      [cx + 8, cy + 11],
    ],
    WRAITH_CLOAK_RAMP.shadow,
  );
  fillPolygon(
    body,
    [
      [cx - 5, cy + 10],
      [cx - 3 + Math.round(lean * 0.4), cy - 2],
      [cx + 5 + Math.round(lean * 0.5), cy - 2],
      [cx + 6, cy + 9],
    ],
    WRAITH_CLOAK_RAMP.mid,
  );
  body.line(cx - 5 + Math.round(lean * 0.3), cy - 2, cx - 7, cy + 10, WRAITH_CLOAK_RAMP.light);
  body.line(cx + 4 + Math.round(lean * 0.5), cy - 2, cx + 6, cy + 8, WRAITH_CLOAK_RAMP.spec);

  thickLine(body, cx - 5, cy + 1, Math.max(3, cx - 10), cy + 6, 1, WRAITH_CLOAK_RAMP.mid);
  body.set(Math.max(2, cx - 11), cy + 7, '#bae6fd');

  const hx = cx + Math.round(lean * 0.6);
  const hy = cy - 9;
  shadedEllipse(body, hx, hy, 7, 7, WRAITH_CLOAK_RAMP, { lightDx: 1.5, lightDy: -1, selout: true });
  fillPolygon(
    body,
    [
      [hx - 3, hy - 6],
      [Math.max(3, hx - 11 + Math.round(tailDrift * 0.25)), hy - 8],
      [hx - 5, hy - 1],
    ],
    WRAITH_CLOAK_RAMP.mid,
  );
  body.line(
    hx - 2,
    hy - 6,
    Math.max(3, hx - 10 + Math.round(tailDrift * 0.25)),
    hy - 8,
    WRAITH_CLOAK_RAMP.spec,
  );

  body.ellipse(hx + 2, hy + 1, 4.5, 4.5, '#020617');
  const eyeHot = state === 'windup' || (state === 'attack' && step <= 1);
  if (state === 'idle' && step === 2) {
    body.rect(hx, hy + 1, 2, 1, '#38bdf8');
    body.rect(hx + 4, hy + 1, 2, 1, '#38bdf8');
  } else {
    body.rect(hx, hy, 2, 2, eyeHot ? '#ffffff' : '#67e8f9');
    body.rect(hx + 4, hy, 2, 2, eyeHot ? '#ffffff' : '#67e8f9');
    body.set(hx + 1, hy, '#ffffff');
    body.set(hx + 5, hy, '#ffffff');
  }

  thickLine(body, cx + 4, cy + 1, lanternX - 3, lanternY - 2, 1, WRAITH_CLOAK_RAMP.light);
  body.rect(lanternX - 3, lanternY - 3, 3, 2, '#e0f2fe');
  body.line(lanternX - 1, lanternY - 1, lanternX, lanternY + 1, '#94a3b8');
  body.rect(lanternX - 3, lanternY + 1, 7, 2, '#475569');
  body.rect(lanternX - 2, lanternY + 7, 5, 2, '#475569');
  shadedEllipse(body, lanternX, lanternY + 4, 2.8 * lanternScale, 3.2 * lanternScale, WRAITH_LANTERN_RAMP, {
    specular: true,
  });
  body.set(lanternX, lanternY + 4, '#ffffff');

  body.outline(WRAITH_CLOAK_RAMP.outline);
  blitGrid(g, body);

  if (state === 'windup') {
    drawWindupTelegraph(g, lanternX, lanternY + 3, step, '#d946ef', '#67e8f9');
  } else if (state === 'attack' && step <= 2) {
    if (step === 0) {
      drawSlashArc(g, cx + 10, cy + 1, 11, 13, -68, 55, '#6b21a8', '#e879f9', '#ffffff', 2.4);
    } else if (step === 1) {
      drawSlashArc(g, cx + 8, cy + 2, 14, 15, -72, 65, '#581c87', '#d946ef', '#ffffff', 3);
      drawSlashArc(g, cx + 11, cy + 2, 10, 11, -58, 50, '#0284c7', '#67e8f9', '#ffffff', 2);
      drawSparkCluster(g, Math.min(44, lanternX + 6), lanternY + 1, 2, '#ffffff', '#e879f9');
    } else {
      drawSparkCluster(g, Math.min(44, lanternX + 4), lanternY + 3, 1, '#f0abfc', '#38bdf8');
    }
  }
}

// ============================================================================
// 7. MIMIC — Predatory Treasure Mimic (3/4 Gold Chest, Coins, Fangs, Tongue)
// ============================================================================

const MIMIC_WOOD_RAMP: ColorRamp = {
  outline: '#1a0a06',
  shadow: '#4a1f0e',
  mid: '#853c1b',
  light: '#bd612f',
  spec: '#e59a62',
};

const MIMIC_GOLD_RAMP: ColorRamp = {
  outline: '#271204',
  shadow: '#92400e',
  mid: '#d97706',
  light: '#fbbf24',
  spec: '#fef08a',
};

function drawMimic(g: PixelGrid, pose: FramePose): void {
  const body = new PixelGrid(g.w, g.h);
  const { state, step } = pose;

  let cx = 23;
  let baseY = 49;
  let jawOpen = 2;
  let tongueExt = 0;
  let lidTiltBack = 0;

  if (state === 'idle') {
    jawOpen = [1, 3, 2, 1][step]!;
    baseY = [49, 49, 48, 49][step]!;
  } else if (state === 'move') {
    const hop = [0, 6, 7, 1][step]!;
    baseY = 49 - hop;
    cx = [22, 24, 25, 23][step]!;
    jawOpen = [2, 8, 9, 3][step]!;
    tongueExt = [0, 5, 7, 2][step]!;
  } else if (state === 'windup') {
    cx = [21, 20, 19, 18][step]!;
    baseY = [49, 48, 48, 47][step]!;
    jawOpen = [4, 7, 10, 12][step]!;
    lidTiltBack = [1, 2, 3, 4][step]!;
    tongueExt = [2, 3, 4, 5][step]!;
  } else {
    // Anchored at cx=22..23 so the full lunge-chomp crunch shockwave fits 100% inside x=2..45!
    cx = [22, 23, 23, 23][step]!;
    baseY = [45, 47, 49, 49][step]!;
    jawOpen = [10, 2, 4, 2][step]!;
    tongueExt = [10, 5, 2, 0][step]!;
    lidTiltBack = [2, 0, 0, 0][step]!;
  }

  const boxX = cx - 12;
  const boxY = baseY - 12;
  body.rect(boxX, boxY, 7, 12, MIMIC_WOOD_RAMP.shadow);
  body.rect(boxX, boxY + 1, 2, 10, MIMIC_GOLD_RAMP.shadow);
  beveledPlate(body, boxX + 6, boxY, 19, 12, MIMIC_WOOD_RAMP, { trim: MIMIC_GOLD_RAMP.mid });
  body.line(boxX + 7, boxY + 6, boxX + 23, boxY + 6, MIMIC_WOOD_RAMP.shadow);
  body.rect(boxX + 6, boxY, 3, 12, MIMIC_GOLD_RAMP.mid);
  body.rect(boxX + 7, boxY, 1, 11, MIMIC_GOLD_RAMP.spec);
  body.rect(boxX + 22, boxY, 3, 12, MIMIC_GOLD_RAMP.mid);
  body.rect(boxX + 23, boxY, 1, 11, MIMIC_GOLD_RAMP.spec);
  body.rect(boxX + 14, boxY + 1, 5, 6, MIMIC_GOLD_RAMP.light);
  body.rect(boxX + 16, boxY + 3, 1, 3, '#1a0a06');

  const mawTop = boxY - jawOpen;
  if (jawOpen > 0) {
    body.rect(boxX + 2, mawTop, 22, jawOpen + 1, '#22062e');
    body.rect(boxX + 5, mawTop + 1, 17, Math.max(1, jawOpen - 1), '#581c87');
    if (jawOpen >= 3) {
      body.ellipse(boxX + 9, boxY - 1, 3, 1.5, '#fbbf24');
      body.ellipse(boxX + 14, boxY - 1, 3, 1.5, '#f59e0b');
      body.set(boxX + 9, boxY - 2, '#fef9c3');
      body.set(boxX + 14, boxY - 2, '#ffffff');
    }
    for (let tx = boxX + 7; tx <= boxX + 21; tx += 3) {
      body.rect(tx, boxY - 2, 2, 2, '#f8fafc');
      body.set(tx, boxY - 3, '#ffffff');
      if (jawOpen >= 3) {
        body.rect(tx + 1, mawTop + 1, 2, 2, '#f8fafc');
        body.set(tx + 1, mawTop + 3, '#cbd5e1');
      }
    }
  }

  if (tongueExt > 0) {
    const tStartX = boxX + 15;
    const tStartY = boxY - 3;
    const tTipX = Math.min(43, tStartX + 4 + tongueExt);
    const tTipY = tStartY + (state === 'attack' && step === 0 ? -2 : Math.round(Math.sin(step * 2) * 2));
    thickLine(body, tStartX, tStartY, tTipX - 2, tTipY, 1, '#be123c');
    body.line(tStartX, tStartY - 1, tTipX, tTipY - 1, '#f43f5e');
    body.set(tTipX, tTipY - 1, '#fda4af');
  }

  const lidX = boxX - 1 - lidTiltBack;
  const lidY = mawTop - 10;
  body.rect(lidX, lidY + 1, 7, 9, MIMIC_WOOD_RAMP.shadow);
  beveledPlate(body, lidX + 6, lidY, 21, 10, MIMIC_WOOD_RAMP, { trim: MIMIC_GOLD_RAMP.light });
  for (const bx of [lidX + 6, lidX + 15, lidX + 24]) {
    body.rect(bx, lidY, 3, 10, MIMIC_GOLD_RAMP.mid);
    body.rect(bx + 1, lidY, 1, 9, MIMIC_GOLD_RAMP.spec);
  }
  const eyeMode =
    state === 'idle' && step === 2
      ? 'blink'
      : state === 'windup' && step >= 2
        ? 'flare'
        : state === 'attack' && step <= 1
          ? 'flare'
          : 'normal';
  drawCreatureEye(body, lidX + 11, lidY + 5, 3, 3, '#1a0a06', '#f59e0b', '#ffffff', eyeMode);
  drawCreatureEye(body, lidX + 19, lidY + 5, 3, 3, '#1a0a06', '#f59e0b', '#ffffff', eyeMode);

  body.outline(MIMIC_WOOD_RAMP.outline);
  blitGrid(g, body);

  if (state === 'windup') {
    drawWindupTelegraph(g, boxX + 19, mawTop + Math.floor(jawOpen * 0.5), step, '#fbbf24', '#f43f5e');
  } else if (state === 'attack' && step <= 2) {
    if (step === 0) {
      drawSlashArc(g, boxX + 21, boxY - 6, 8, 8, -50, 50, '#be123c', '#fb7185', '#ffffff', 2.2);
    } else if (step === 1) {
      drawSlashArc(g, boxX + 20, boxY - 4, 10, 11, -65, 65, '#d97706', '#fde047', '#ffffff', 3);
      drawSparkCluster(g, Math.min(44, boxX + 28), boxY - 6, 2, '#ffffff', '#fde047');
    } else {
      drawSparkCluster(g, Math.min(44, boxX + 26), boxY - 2, 1, '#fef08a', '#f59e0b');
    }
  }
}

// ============================================================================
// 8. GOLEM — Ancient Moss-Basalt Golem (Sculpted V-Taper Boulders, Moss, Rune)
// ============================================================================

const GOLEM_STONE_RAMP: ColorRamp = {
  outline: '#090d1a',
  shadow: '#1e293b',
  mid: '#475569',
  light: '#7b8fa8',
  spec: '#cbd5e1',
};

const GOLEM_RUNE_RAMP: ColorRamp = {
  outline: '#082f49',
  shadow: '#0e7490',
  mid: '#06b6d4',
  light: '#67e8f9',
  spec: '#ffffff',
};

function drawGolem(g: PixelGrid, pose: FramePose): void {
  const body = new PixelGrid(g.w, g.h);
  const { state, step } = pose;

  let cx = 23;
  let torsoY = 18;
  let leftFootY = 40;
  let rightFootY = 40;
  let farArmX = 33;
  let farArmY = 22;
  let nearArmX = 6;
  let nearArmY = 23;
  let leanX = 1;

  if (state === 'idle') {
    const b = [0, 1, 0, -1][step]!;
    torsoY = 18 + b;
    farArmY = 22 + b;
    nearArmY = 23 + b;
  } else if (state === 'move') {
    const stomp = [0, 1, 0, -1][step]!;
    torsoY = 18 + Math.abs(stomp);
    leanX = [1, 2, 1, 2][step]!;
    leftFootY = [41, 38, 40, 41][step]!;
    rightFootY = [40, 41, 41, 38][step]!;
    nearArmX = [5, 8, 6, 4][step]!;
    nearArmY = [23, 21, 23, 25][step]!;
    farArmX = [34, 31, 33, 35][step]!;
    farArmY = [21, 24, 22, 20][step]!;
  } else if (state === 'windup') {
    cx = [22, 21, 20, 20][step]!;
    torsoY = [18, 17, 16, 16][step]!;
    leanX = [-1, -2, -2, -3][step]!;
    farArmX = [31, 30, 29, 28][step]!;
    farArmY = [16, 11, 7, 5][step]!;
    nearArmX = [7, 8, 9, 10][step]!;
    nearArmY = [17, 12, 8, 6][step]!;
  } else {
    // Grounded slam centered at cx=22 so seismic shockwave stays 100% inside x=2..45!
    cx = [22, 22, 22, 23][step]!;
    torsoY = [20, 22, 20, 18][step]!;
    leanX = [3, 4, 2, 1][step]!;
    farArmX = [31, 32, 32, 33][step]!;
    farArmY = [24, 33, 28, 22][step]!;
    nearArmX = [20, 23, 14, 7][step]!;
    nearArmY = [28, 34, 29, 23][step]!;
  }

  const coreHot = state === 'windup' || (state === 'attack' && step <= 1);

  // Far tapered boulder gauntlet
  sculptedGauntlet(body, farArmX, farArmY, 6, 9, 17, GOLEM_STONE_RAMP, {
    knuckleCol: coreHot ? '#ffffff' : GOLEM_RUNE_RAMP.mid,
  });

  // Sturdy sculpted basalt legs (narrower knee -> wide stomping foot)
  sculptedGauntlet(body, cx - 10, leftFootY, 7, 9, 11, GOLEM_STONE_RAMP);
  sculptedGauntlet(body, cx + 2, rightFootY, 7, 9, 11, GOLEM_STONE_RAMP);

  // Sculpted V-Taper monolithic basalt torso!
  const torsoCx = cx + leanX;
  sculptedTorso(body, torsoCx, torsoY, 13, 9, 23, GOLEM_STONE_RAMP, { shiftX: 1 });
  // Rugged rounded boulder shoulders
  shadedEllipse(body, torsoCx - 10, torsoY + 4, 5.5, 5, GOLEM_STONE_RAMP, { selout: true });
  shadedEllipse(body, torsoCx + 11, torsoY + 4, 5.5, 5, GOLEM_STONE_RAMP, { selout: true });

  // Ancient lush moss draped over basalt ledges
  body.rect(torsoCx - 11, torsoY + 1, 5, 2, '#15803d');
  body.rect(torsoCx - 10, torsoY, 3, 1, '#4ade80');
  body.rect(torsoCx + 6, torsoY + 15, 4, 2, '#16a34a');

  // Pulsing carved cyan rune core in center-right chest
  const coreX = torsoCx + 2;
  const coreY = torsoY + 11;
  const corePulse = (state === 'idle' && step % 2 === 0) || coreHot ? 1 : 0;
  body.ellipse(coreX, coreY, 4.5 + corePulse, 5.5 + corePulse, '#090d1a');
  body.ellipse(coreX, coreY, 3.5, 4.5, coreHot ? '#22d3ee' : GOLEM_RUNE_RAMP.shadow);
  body.ellipse(coreX, coreY - 1, 2, 3, coreHot ? '#e0f2fe' : GOLEM_RUNE_RAMP.light);
  body.set(coreX, coreY - 1, '#ffffff');

  // Jagged cyan crystal spires bursting from rocky shoulders & crown
  crystalSpire(body, torsoCx - 11, torsoY, torsoCx - 14, torsoY - 8, 2.3, GOLEM_RUNE_RAMP);
  crystalSpire(body, torsoCx + 11, torsoY, torsoCx + 14, torsoY - 7, 2.1, GOLEM_RUNE_RAMP);

  // Sculpted chiseled boulder head with overhanging brow
  const hy = torsoY - 10;
  sculptedHelm(body, torsoCx + 1, hy, 7, 12, GOLEM_STONE_RAMP);
  crystalSpire(body, torsoCx + 1, hy + 1, torsoCx + 2, hy - 5, 2, GOLEM_RUNE_RAMP);
  body.rect(torsoCx + 3, hy + 1, 4, 2, '#22c55e');

  // Deep recessed visor & twin glowing cyan eyes (3/4 right)
  body.rect(torsoCx - 2, hy + 5, 10, 3, '#090d1a');
  const eyeCol = coreHot ? '#ffffff' : '#22d3ee';
  body.rect(torsoCx, hy + 6, 3, 2, eyeCol);
  body.rect(torsoCx + 5, hy + 6, 2, 2, eyeCol);
  body.set(torsoCx + 1, hy + 6, '#ffffff');
  body.set(torsoCx + 5, hy + 6, '#ffffff');

  // Foreground massive tapered boulder gauntlet!
  sculptedGauntlet(body, nearArmX, nearArmY, 7, 10, 17, GOLEM_STONE_RAMP, {
    knuckleCol: coreHot ? '#ffffff' : GOLEM_RUNE_RAMP.light,
  });
  body.rect(nearArmX + 2, nearArmY + 3, 4, 2, '#16a34a');

  body.outline(GOLEM_STONE_RAMP.outline);
  blitGrid(g, body);

  if (state === 'windup') {
    drawWindupTelegraph(g, nearArmX + 6, nearArmY + 2, step, '#06b6d4', '#fef08a');
    if (step >= 2) {
      drawSparkCluster(g, coreX, coreY, 1, '#ffffff', '#67e8f9');
    }
  } else if (state === 'attack' && step <= 2) {
    if (step === 0) {
      drawSlashArc(g, cx + 8, torsoY + 10, 12, 14, -70, 50, '#0e7490', '#22d3ee', '#ffffff', 2.6);
    } else if (step === 1) {
      drawSlashArc(g, cx + 9, 44, 13, 7, -155, -20, '#0e7490', '#67e8f9', '#ffffff', 3);
      drawSparkCluster(g, Math.min(44, cx + 19), 44, 2, '#ffffff', '#67e8f9');
    } else {
      drawSparkCluster(g, Math.min(44, cx + 16), 46, 1, '#cffafe', '#06b6d4');
    }
  }
}

// ============================================================================
// 9. BOSS_AMBER — T5 Mini-Boss: Cự Thạch Hộ Mỏ Cổ (Golden-Amber Mine Colossus)
//    NO GREEN MOSS! Heroic V-Taper Sandstone/Bronze Colossus, Twin Amber Crystal
//    Horns, Crystal-Studded Heavy Pauldrons, Glowing Pyrite-Gold Furnace Chest!
// ============================================================================

const AMBER_STONE_RAMP: ColorRamp = {
  outline: '#1c0c04',
  shadow: '#6b3410',
  mid: '#a85a1f',
  light: '#df9a47',
  spec: '#fde68a',
};

const AMBER_CRYSTAL_RAMP: ColorRamp = {
  outline: '#2b1003',
  shadow: '#b45309',
  mid: '#f59e0b',
  light: '#fde047',
  spec: '#fffbeb',
};

function drawBossAmber(g: PixelGrid, pose: FramePose): void {
  const body = new PixelGrid(g.w, g.h);
  const { state, step } = pose;

  let cx = 23;
  let torsoY = 18;
  let leftFootY = 40;
  let rightFootY = 40;
  let farArmX = 33;
  let farArmY = 22;
  let nearArmX = 5;
  let nearArmY = 22;
  let leanX = 1;

  if (state === 'idle') {
    const b = [0, 1, 0, -1][step]!;
    torsoY = 18 + b;
    farArmY = 22 + b;
    nearArmY = 22 + b;
  } else if (state === 'move') {
    const stomp = [0, 1, 0, -1][step]!;
    torsoY = 18 + Math.abs(stomp);
    leanX = [1, 2, 1, 2][step]!;
    leftFootY = [41, 38, 40, 41][step]!;
    rightFootY = [40, 41, 41, 38][step]!;
    nearArmX = [4, 7, 5, 3][step]!;
    nearArmY = [22, 20, 22, 24][step]!;
    farArmX = [34, 31, 33, 35][step]!;
    farArmY = [21, 24, 22, 20][step]!;
  } else if (state === 'windup') {
    cx = [22, 20, 19, 19][step]!;
    torsoY = [18, 17, 17, 16][step]!;
    leanX = [-1, -2, -3, -3][step]!;
    farArmX = [32, 33, 33, 32][step]!;
    farArmY = [20, 18, 17, 17][step]!;
    nearArmX = [4, 3, 3, 4][step]!;
    nearArmY = [16, 11, 8, 6][step]!;
  } else {
    // Anchored at cx=22 so seismic hammer + erupting amber crystal spike stay 100% inside x=2..45!
    cx = [22, 22, 22, 23][step]!;
    torsoY = [20, 22, 20, 18][step]!;
    leanX = [3, 4, 2, 1][step]!;
    farArmX = [29, 28, 31, 33][step]!;
    farArmY = [24, 26, 23, 22][step]!;
    nearArmX = [20, 24, 14, 6][step]!;
    nearArmY = [22, 29, 27, 23][step]!;
  }

  const hot = state === 'windup' || (state === 'attack' && step <= 1);
  const torsoCx = cx + leanX;

  // Far sandstone-bronze gauntlet
  sculptedGauntlet(body, farArmX, farArmY, 6, 9, 16, AMBER_STONE_RAMP, {
    trim: AMBER_CRYSTAL_RAMP.mid,
  });
  crystalSpire(body, farArmX + 5, farArmY + 14, farArmX + 7, farArmY + 18, 1.8, AMBER_CRYSTAL_RAMP);

  // Heavy bronze-shod armored greaves
  sculptedGauntlet(body, cx - 10, leftFootY, 7, 9, 11, AMBER_STONE_RAMP, {
    trim: AMBER_CRYSTAL_RAMP.light,
  });
  sculptedGauntlet(body, cx + 2, rightFootY, 7, 9, 11, AMBER_STONE_RAMP, {
    trim: AMBER_CRYSTAL_RAMP.light,
  });

  // Heroic V-Taper Cracked Sandstone Armored Torso + Bronze Tasset Skirt!
  sculptedTorso(body, torsoCx, torsoY, 13, 8, 22, AMBER_STONE_RAMP, {
    trim: AMBER_CRYSTAL_RAMP.mid,
    shiftX: 1,
  });
  // Armored bronze waist tasset (breaks rectangular silhouette!)
  fillPolygon(
    body,
    [
      [torsoCx - 5, torsoY + 20],
      [torsoCx + 6, torsoY + 20],
      [torsoCx + 3, torsoY + 26],
      [torsoCx - 2, torsoY + 26],
    ],
    AMBER_STONE_RAMP.shadow,
  );
  body.line(torsoCx - 2, torsoY + 21, torsoCx + 3, torsoY + 21, AMBER_CRYSTAL_RAMP.light);
  // Cracked golden sandstone veins across chest plates
  body.line(torsoCx - 9, torsoY + 6, torsoCx - 6, torsoY + 11, '#fbbf24');
  body.line(torsoCx + 7, torsoY + 13, torsoCx + 10, torsoY + 17, '#fbbf24');

  // Glowing Pyrite-Gold Furnace Chest with bronze grate bars!
  const fx = torsoCx - 4;
  const fy = torsoY + 5;
  body.rect(fx, fy, 11, 10, '#260d04');
  body.rect(fx + 1, fy + 1, 9, 8, hot ? '#fef08a' : '#f59e0b');
  body.rect(fx + 2, fy + 2, 7, 6, hot ? '#ffffff' : '#fde047');
  if (step % 2 === 0 || hot) {
    body.rect(fx + 3, fy + 3, 5, 4, '#ffffff');
  }
  body.rect(fx + 3, fy + 1, 1, 8, '#5c2408');
  body.rect(fx + 5, fy + 1, 1, 8, '#5c2408');
  body.rect(fx + 8, fy + 1, 1, 8, '#5c2408');

  // Crystal-Studded Sculpted Rounded Heavy Pauldrons!
  shadedEllipse(body, torsoCx - 11, torsoY + 3, 6, 4.5, AMBER_STONE_RAMP, { selout: true });
  crystalSpire(body, torsoCx - 13, torsoY, torsoCx - 17, torsoY - 8, 2.3, AMBER_CRYSTAL_RAMP);
  crystalSpire(body, torsoCx - 9, torsoY - 1, torsoCx - 11, torsoY - 9, 1.9, AMBER_CRYSTAL_RAMP);

  shadedEllipse(body, torsoCx + 12, torsoY + 3, 6, 4.5, AMBER_STONE_RAMP, { selout: true });
  crystalSpire(body, torsoCx + 13, torsoY, torsoCx + 17, torsoY - 8, 2.2, AMBER_CRYSTAL_RAMP);
  crystalSpire(body, torsoCx + 10, torsoY - 1, torsoCx + 12, torsoY - 9, 1.9, AMBER_CRYSTAL_RAMP);

  // Sculpted Sandstone War-Helm + Twin Sweeping Amber Crystal Horns!
  const hy = torsoY - 10;
  sculptedHelm(body, torsoCx + 1, hy, 7, 11, AMBER_STONE_RAMP, { trim: AMBER_CRYSTAL_RAMP.mid });
  crystalSpire(body, torsoCx - 4, hy + 2, torsoCx - 10, hy - 7, 2.5, AMBER_CRYSTAL_RAMP);
  crystalSpire(body, torsoCx + 6, hy + 2, torsoCx + 12, hy - 7, 2.5, AMBER_CRYSTAL_RAMP);
  body.rect(torsoCx + 1, hy + 1, 2, 3, '#fde047');
  body.set(torsoCx + 1, hy + 1, '#ffffff');
  body.rect(torsoCx - 2, hy + 5, 10, 3, '#1f0b04');
  body.rect(torsoCx, hy + 5, 3, 2, hot ? '#ffffff' : '#fde047');
  body.rect(torsoCx + 5, hy + 5, 2, 2, hot ? '#ffffff' : '#fde047');

  // Colossal Crystal-Tipped Battering-Ram Foreground Gauntlet!
  sculptedGauntlet(body, nearArmX, nearArmY, 7, 11, 17, AMBER_STONE_RAMP, {
    trim: AMBER_CRYSTAL_RAMP.light,
    knuckleCol: hot ? '#ffffff' : '#fde047',
  });
  crystalSpire(body, nearArmX + 2, nearArmY + 14, nearArmX + 1, nearArmY + 19, 2, AMBER_CRYSTAL_RAMP);
  crystalSpire(body, nearArmX + 8, nearArmY + 14, nearArmX + 10, nearArmY + 19, 2.2, AMBER_CRYSTAL_RAMP);

  body.outline(AMBER_STONE_RAMP.outline);
  blitGrid(g, body);

  if (state === 'windup') {
    drawWindupTelegraph(g, nearArmX + 5, nearArmY + 4, step, '#f59e0b', '#fffbeb');
    if (step >= 2) {
      drawSparkCluster(g, fx + 5, fy + 5, 2, '#ffffff', '#fde047');
    }
  } else if (state === 'attack' && step <= 2) {
    if (step === 0) {
      drawSlashArc(g, cx + 6, torsoY + 8, 13, 14, -75, 55, '#b45309', '#f59e0b', '#fffbeb', 2.8);
    } else if (step === 1) {
      drawSlashArc(g, cx + 6, torsoY + 11, 14, 14, -65, 65, '#d97706', '#fde047', '#ffffff', 3.2);
      crystalSpire(g, Math.min(40, cx + 14), 50, Math.min(44, cx + 18), 38, 2.2, AMBER_CRYSTAL_RAMP);
      drawSparkCluster(g, Math.min(44, cx + 17), 37, 2, '#ffffff', '#fde047');
    } else {
      drawSparkCluster(g, Math.min(44, cx + 15), 44, 1, '#fef08a', '#f59e0b');
    }
  }
}

// ============================================================================
// 10. BOSS_FROST — T10 Mini-Boss: Băng Đế Huyền Tinh (Glacial Crystal Monarch)
//     Regal 5-Point Crystalline Ice Crown, Frosted Royal Indigo Mantle, Tapered
//     Glacial Cuirass + Radiant Diamond Heart, Razor Icicle Gauntlets & Shards!
// ============================================================================

const FROST_ARMOR_RAMP: ColorRamp = {
  outline: '#061228',
  shadow: '#163f73',
  mid: '#0284c7',
  light: '#7dd3fc',
  spec: '#f0f9ff',
};

const FROST_MANTLE_RAMP: ColorRamp = {
  outline: '#0b0e2a',
  shadow: '#1e1b4b',
  mid: '#3730a3',
  light: '#6366f1',
  spec: '#c7d2fe',
};

const FROST_DIAMOND_RAMP: ColorRamp = {
  outline: '#082f49',
  shadow: '#06b6d4',
  mid: '#67e8f9',
  light: '#cffafe',
  spec: '#ffffff',
};

function drawBossFrost(g: PixelGrid, pose: FramePose): void {
  const body = new PixelGrid(g.w, g.h);
  const { state, step } = pose;

  let cx = 23;
  let torsoY = 19;
  let cloakBillow = -4;
  let leanX = 1;
  let rightBladeX = 34;
  let rightBladeY = 27;
  let leftBladeX = 10;
  let leftBladeY = 27;
  let shardSpread = 0;

  if (state === 'idle') {
    const hover = [0, -1, 0, 1][step]!;
    torsoY = 19 + hover;
    cloakBillow = [-4, -5, -3, -4][step]!;
    rightBladeY = 27 + hover;
    leftBladeY = 27 - hover;
  } else if (state === 'move') {
    const glide = [0, -1, 0, -1][step]!;
    torsoY = 19 + glide;
    leanX = 3;
    cloakBillow = [-9, -11, -8, -10][step]!;
    rightBladeX = [35, 37, 36, 34][step]!;
    rightBladeY = [26, 25, 27, 26][step]!;
    leftBladeX = [10, 8, 9, 11][step]!;
    leftBladeY = [28, 29, 27, 28][step]!;
  } else if (state === 'windup') {
    cx = [22, 20, 19, 18][step]!;
    torsoY = [18, 17, 16, 16][step]!;
    leanX = [-1, -2, -2, -3][step]!;
    cloakBillow = [-5, -7, -8, -9][step]!;
    rightBladeX = [34, 33, 32, 31][step]!;
    rightBladeY = [22, 17, 13, 11][step]!;
    leftBladeX = [8, 7, 7, 8][step]!;
    leftBladeY = [21, 16, 13, 11][step]!;
    shardSpread = [1, 2, 3, 4][step]!;
  } else {
    // Anchored at cx=21..22 so glacial lance cross-slash fits 100% inside x=2..45!
    cx = [21, 22, 22, 23][step]!;
    torsoY = [20, 21, 20, 19][step]!;
    leanX = [3, 4, 2, 1][step]!;
    cloakBillow = [-9, -11, -8, -5][step]!;
    rightBladeX = [32, 34, 34, 34][step]!;
    rightBladeY = [24, 29, 28, 27][step]!;
    leftBladeX = [22, 26, 16, 10][step]!;
    leftBladeY = [23, 27, 28, 27][step]!;
    shardSpread = [4, 6, 3, 0][step]!;
  }

  const hot = state === 'windup' || (state === 'attack' && step <= 1);
  const torsoCx = cx + leanX;

  // Flowing Frosted Royal Indigo Mantle flaring regally to the ground!
  fillPolygon(
    body,
    [
      [torsoCx - 9, torsoY + 1],
      [torsoCx + 9, torsoY + 2],
      [torsoCx + 8, 49],
      [Math.max(3, torsoCx - 12 + cloakBillow), 49],
      [Math.max(4, torsoCx - 10 + Math.round(cloakBillow * 0.5)), torsoY + 14],
    ],
    FROST_MANTLE_RAMP.shadow,
  );
  fillPolygon(
    body,
    [
      [torsoCx - 7, torsoY + 2],
      [torsoCx + 7, torsoY + 3],
      [torsoCx + 5, 46],
      [Math.max(5, torsoCx - 9 + Math.round(cloakBillow * 0.7)), 46],
    ],
    FROST_MANTLE_RAMP.mid,
  );
  // Crystal hem trim along mantle edge
  body.line(Math.max(4, torsoCx - 11 + cloakBillow), 48, torsoCx + 7, 48, '#bae6fd');
  body.line(Math.max(5, torsoCx - 10 + cloakBillow), 47, torsoCx + 6, 47, '#38bdf8');

  // Armored glacial greaves stepping smoothly beneath royal battle-skirt
  const legStep = state === 'move' ? [0, 2, 0, -2][step]! : 0;
  sculptedGauntlet(body, cx - 7 + legStep, 39, 5, 6, 11, FROST_ARMOR_RAMP);
  sculptedGauntlet(body, cx + 1 - legStep, 39, 5, 6, 11, FROST_ARMOR_RAMP);

  // Far razor icicle gauntlet
  sculptedGauntlet(body, rightBladeX - 4, rightBladeY - 4, 5, 6, 8, FROST_ARMOR_RAMP);
  crystalSpire(
    body,
    rightBladeX,
    rightBladeY + 1,
    Math.min(44, rightBladeX + 7),
    rightBladeY + (state === 'attack' && step <= 1 ? 3 : 6),
    2.2,
    FROST_DIAMOND_RAMP,
  );

  // Regal V-Taper Sculpted Glacial Cuirass + Frosted Fur Mantle Collar!
  sculptedTorso(body, torsoCx, torsoY + 2, 10, 6, 19, FROST_ARMOR_RAMP, {
    trim: '#e0f2fe',
    shiftX: 1,
  });
  // Pointed glacial battle-tasset extending below waist
  fillPolygon(
    body,
    [
      [torsoCx - 5, torsoY + 20],
      [torsoCx + 6, torsoY + 20],
      [torsoCx + 1, torsoY + 27],
    ],
    FROST_ARMOR_RAMP.mid,
  );
  body.line(torsoCx - 3, torsoY + 21, torsoCx + 1, torsoY + 26, '#bae6fd');
  // Frosted white royal fur collar
  body.ellipse(torsoCx, torsoY + 2, 11, 3.2, '#bae6fd');
  body.ellipse(torsoCx, torsoY + 1, 9, 2, '#f0f9ff');

  // Radiant Faceted Cyan Diamond Heart in chest!
  const dhX = torsoCx + 1;
  const dhY = torsoY + 11;
  fillPolygon(
    body,
    [
      [dhX, dhY - 5],
      [dhX + 4, dhY],
      [dhX, dhY + 5],
      [dhX - 4, dhY],
    ],
    '#061228',
  );
  fillPolygon(
    body,
    [
      [dhX, dhY - 4],
      [dhX + 3, dhY],
      [dhX, dhY + 4],
      [dhX - 3, dhY],
    ],
    hot ? '#e0f2fe' : '#22d3ee',
  );
  body.rect(dhX - 1, dhY - 2, 2, 3, '#ffffff');

  // Sleek Sculpted Glacial Helm + Regal Spaced 5-Point Crystalline Ice Crown!
  const hy = torsoY - 9;
  sculptedHelm(body, torsoCx + 1, hy, 6, 10, FROST_ARMOR_RAMP);
  // Tapered needle-sharp royal Ice Crown (well-spaced spires, towering central tiara spire!)
  crystalSpire(body, torsoCx - 4, hy + 1, torsoCx - 8, hy - 5, 1.3, FROST_DIAMOND_RAMP);
  crystalSpire(body, torsoCx - 1, hy, torsoCx - 3, hy - 7, 1.3, FROST_DIAMOND_RAMP);
  crystalSpire(body, torsoCx + 1, hy, torsoCx + 1, hy - 10, 1.8, FROST_DIAMOND_RAMP);
  crystalSpire(body, torsoCx + 3, hy, torsoCx + 5, hy - 7, 1.3, FROST_DIAMOND_RAMP);
  crystalSpire(body, torsoCx + 6, hy + 1, torsoCx + 10, hy - 5, 1.3, FROST_DIAMOND_RAMP);
  // Piercing icy monarch eyes inside dark glacial visor
  body.rect(torsoCx - 2, hy + 4, 8, 3, '#061228');
  body.rect(torsoCx - 1, hy + 5, 2, 2, hot ? '#ffffff' : '#67e8f9');
  body.rect(torsoCx + 3, hy + 5, 2, 2, hot ? '#ffffff' : '#67e8f9');
  body.set(torsoCx, hy + 5, '#ffffff');

  // Foreground Razor Icicle Gauntlet!
  sculptedGauntlet(body, leftBladeX - 2, leftBladeY - 4, 5, 7, 8, FROST_ARMOR_RAMP);
  crystalSpire(
    body,
    leftBladeX + 2,
    leftBladeY + 2,
    leftBladeX + (state === 'attack' && step <= 1 ? 10 : 4),
    leftBladeY + (state === 'windup' ? -7 : 8),
    2.4,
    FROST_DIAMOND_RAMP,
  );

  body.outline(FROST_ARMOR_RAMP.outline);
  blitGrid(g, body);

  // Twin Hovering Orbital Ice Shards flanking shoulders!
  const shards = new PixelGrid(g.w, g.h);
  const orbBob = [0, -2, 0, 2][step]!;
  const s1x = Math.max(4, torsoCx - 14 + shardSpread);
  const s1y = torsoY - 3 + orbBob;
  const s2x = Math.min(43, torsoCx + 14 + shardSpread);
  const s2y = torsoY - 1 - orbBob;
  crystalSpire(shards, s1x, s1y + 4, s1x + (state === 'attack' ? 5 : 1), s1y - 4, 1.8, FROST_DIAMOND_RAMP);
  crystalSpire(shards, s2x, s2y + 4, s2x + (state === 'attack' ? 5 : 1), s2y - 4, 1.8, FROST_DIAMOND_RAMP);
  shards.outline(FROST_ARMOR_RAMP.outline);
  blitGrid(g, shards);

  if (state === 'windup') {
    drawWindupTelegraph(g, dhX, dhY, step, '#38bdf8', '#ffffff');
    if (step >= 2) {
      drawSparkCluster(g, torsoCx + 1, hy - 9, 1, '#ffffff', '#67e8f9');
    }
  } else if (state === 'attack' && step <= 2) {
    if (step === 0) {
      drawSlashArc(g, cx + 6, torsoY + 6, 13, 13, -72, 55, '#0284c7', '#67e8f9', '#ffffff', 2.6);
    } else if (step === 1) {
      drawSlashArc(g, cx + 7, torsoY + 7, 14, 14, -68, 68, '#0284c7', '#bae6fd', '#ffffff', 3.2);
      g.line(cx + 9, torsoY + 2, 44, torsoY - 2, '#67e8f9');
      g.line(cx + 9, torsoY + 3, 44, torsoY - 1, '#ffffff');
      g.line(cx + 10, torsoY + 11, 44, torsoY + 13, '#38bdf8');
      g.line(cx + 10, torsoY + 12, 44, torsoY + 14, '#ffffff');
      drawSparkCluster(g, 43, torsoY + 5, 2, '#ffffff', '#67e8f9');
    } else {
      drawSparkCluster(g, 42, torsoY + 6, 1, '#e0f2fe', '#38bdf8');
    }
  }
}

// ============================================================================
// 11. BOSS_MAGMA — T15 Mini-Boss: Hỏa Ngục Thần Tượng (Obsidian Forge Warlord)
//     Heroic V-Taper Obsidian-Iron Armor, Molten Lava Fissures, Roaring Forge-
//     Grate Chest Furnace, Twin Curved Demonic Iron Horns & Blazing Magma Fists!
// ============================================================================

const MAGMA_OBSIDIAN_RAMP: ColorRamp = {
  outline: '#120507',
  shadow: '#1c1917',
  mid: '#3b3533',
  light: '#645c58',
  spec: '#a8a29e',
};

const MAGMA_LAVA_RAMP: ColorRamp = {
  outline: '#2b0707',
  shadow: '#b91c1c',
  mid: '#f97316',
  light: '#facc15',
  spec: '#fef9c3',
};

function drawMagmaFlameFist(
  g: PixelGrid,
  x: number,
  y: number,
  topW: number,
  botW: number,
  h: number,
  blazing: boolean,
  step: number,
): void {
  sculptedGauntlet(g, x, y, topW, botW, h, MAGMA_OBSIDIAN_RAMP);
  const cx = x + Math.round(Math.max(topW, botW) * 0.5);
  // Molten fissure across forearm
  g.line(cx - 2, y + 3, cx + 2, y + 8, MAGMA_LAVA_RAMP.mid);
  // Blazing molten magma knuckles & roaring flame tongues!
  const ky = y + h - 6;
  const fw = Math.max(5, botW - 1);
  g.rect(cx - Math.floor(fw / 2), ky, fw, 5, MAGMA_LAVA_RAMP.shadow);
  g.rect(
    cx - Math.floor(fw / 2) + 1,
    ky + 1,
    fw - 2,
    4,
    blazing ? MAGMA_LAVA_RAMP.spec : MAGMA_LAVA_RAMP.mid,
  );
  g.rect(cx - 1, ky + 2, Math.max(2, fw - 4), 2, blazing ? '#ffffff' : MAGMA_LAVA_RAMP.light);
  const lick = step % 2 === 0 ? 1 : -1;
  g.rect(cx - Math.floor(fw / 2), ky - 2 + lick, 2, 3, MAGMA_LAVA_RAMP.mid);
  g.set(cx - Math.floor(fw / 2), ky - 2 + lick, MAGMA_LAVA_RAMP.light);
  g.rect(cx + Math.floor(fw / 2) - 1, ky - 1 - lick, 2, 3, '#ea580c');
  g.set(cx + Math.floor(fw / 2), ky - 1 - lick, MAGMA_LAVA_RAMP.spec);
}

function drawBossMagma(g: PixelGrid, pose: FramePose): void {
  const body = new PixelGrid(g.w, g.h);
  const { state, step } = pose;

  let cx = 23;
  let torsoY = 18;
  let leftFootY = 40;
  let rightFootY = 40;
  let farArmX = 33;
  let farArmY = 21;
  let nearArmX = 5;
  let nearArmY = 21;
  let leanX = 1;

  if (state === 'idle') {
    const b = [0, 1, 0, -1][step]!;
    torsoY = 18 + b;
    farArmY = 21 + b;
    nearArmY = 21 + b;
  } else if (state === 'move') {
    const stomp = [0, 1, 0, -1][step]!;
    torsoY = 18 + Math.abs(stomp);
    leanX = [2, 3, 2, 3][step]!;
    leftFootY = [41, 38, 40, 41][step]!;
    rightFootY = [40, 41, 41, 38][step]!;
    nearArmX = [4, 7, 5, 3][step]!;
    nearArmY = [21, 19, 22, 24][step]!;
    farArmX = [34, 31, 33, 35][step]!;
    farArmY = [20, 23, 21, 19][step]!;
  } else if (state === 'windup') {
    cx = [22, 20, 19, 18][step]!;
    torsoY = [18, 17, 16, 16][step]!;
    leanX = [-1, -2, -3, -3][step]!;
    farArmX = [33, 34, 34, 33][step]!;
    farArmY = [17, 13, 10, 9][step]!;
    nearArmX = [4, 3, 3, 4][step]!;
    nearArmY = [17, 13, 9, 7][step]!;
  } else {
    // Anchored at cx=21..22 so cataclysmic fiery cleave fits 100% inside x=2..45!
    cx = [21, 22, 22, 23][step]!;
    torsoY = [19, 21, 20, 18][step]!;
    leanX = [3, 4, 2, 1][step]!;
    farArmX = [29, 28, 31, 33][step]!;
    farArmY = [23, 25, 23, 21][step]!;
    nearArmX = [19, 23, 14, 6][step]!;
    nearArmY = [21, 26, 25, 22][step]!;
  }

  const hot = state === 'windup' || (state === 'attack' && step <= 1);
  const torsoCx = cx + leanX;

  // Far blazing magma gauntlet
  drawMagmaFlameFist(body, farArmX, farArmY, 6, 9, 17, hot, step);

  // Sculpted volcanic iron greaves with molten knee vents
  sculptedGauntlet(body, cx - 10, leftFootY, 7, 9, 11, MAGMA_OBSIDIAN_RAMP);
  body.rect(cx - 7, leftFootY + 3, 4, 2, '#f97316');
  sculptedGauntlet(body, cx + 2, rightFootY, 7, 9, 11, MAGMA_OBSIDIAN_RAMP);
  body.rect(cx + 5, rightFootY + 3, 4, 2, '#f97316');

  // Heroic V-Taper Obsidian-Iron Warlord Torso with glowing molten fissures!
  sculptedTorso(body, torsoCx, torsoY, 13, 8, 22, MAGMA_OBSIDIAN_RAMP, {
    trim: '#ea580c',
    shiftX: 1,
  });
  // Volcanic iron pelvic tasset anchoring torso solidly to armored greaves
  fillPolygon(
    body,
    [
      [torsoCx - 6, torsoY + 20],
      [torsoCx + 7, torsoY + 20],
      [torsoCx + 4, torsoY + 26],
      [torsoCx - 3, torsoY + 26],
    ],
    MAGMA_OBSIDIAN_RAMP.shadow,
  );
  body.line(torsoCx - 3, torsoY + 21, torsoCx + 4, torsoY + 21, '#f97316');
  body.line(torsoCx - 9, torsoY + 5, torsoCx - 6, torsoY + 11, '#f97316');
  body.set(torsoCx - 7, torsoY + 8, '#fde047');
  body.line(torsoCx + 7, torsoY + 6, torsoCx + 10, torsoY + 12, '#f97316');
  body.set(torsoCx + 9, torsoY + 9, '#fde047');

  // Roaring Forge-Grate Chest Furnace!
  const fx = torsoCx - 4;
  const fy = torsoY + 5;
  body.rect(fx, fy, 11, 11, '#1a0505');
  body.rect(fx + 1, fy + 1, 9, 9, '#dc2626');
  body.rect(fx + 2, fy + 2, 7, 7, hot ? '#fde047' : '#f97316');
  body.rect(fx + 3, fy + 3, 5, 5, hot ? '#ffffff' : '#facc15');
  body.rect(fx + 1, fy + 4, 9, 1, '#292524');
  body.rect(fx + 1, fy + 7, 9, 1, '#292524');
  body.rect(fx + 5, fy + 1, 1, 9, '#292524');

  // Spiked volcanic obsidian shoulder pauldrons with lava seams!
  shadedEllipse(body, torsoCx - 11, torsoY + 3, 6, 4.5, MAGMA_OBSIDIAN_RAMP, { selout: true });
  crystalSpire(body, torsoCx - 12, torsoY, torsoCx - 16, torsoY - 5, 2, MAGMA_OBSIDIAN_RAMP);
  body.line(torsoCx - 13, torsoY + 3, torsoCx - 8, torsoY + 4, '#f97316');

  shadedEllipse(body, torsoCx + 12, torsoY + 3, 6, 4.5, MAGMA_OBSIDIAN_RAMP, { selout: true });
  crystalSpire(body, torsoCx + 13, torsoY, torsoCx + 17, torsoY - 5, 2, MAGMA_OBSIDIAN_RAMP);
  body.line(torsoCx + 9, torsoY + 4, torsoCx + 14, torsoY + 3, '#f97316');

  // Fierce Sculpted Demonic War-Helm + Twin Sweeping Curved Iron Horns!
  const hy = torsoY - 10;
  sculptedHelm(body, torsoCx + 1, hy, 7, 11, MAGMA_OBSIDIAN_RAMP);
  // Sweeping thick-to-sharp curved demonic bull horns
  thickLine(body, torsoCx - 4, hy + 3, torsoCx - 11, hy - 1, 1, MAGMA_OBSIDIAN_RAMP.mid);
  thickLine(body, torsoCx - 11, hy - 1, torsoCx - 9, hy - 8, 1, MAGMA_OBSIDIAN_RAMP.light);
  body.set(torsoCx - 8, hy - 9, hot ? '#ffffff' : '#fde047');
  body.line(torsoCx - 10, hy - 2, torsoCx - 9, hy - 7, hot ? '#fef08a' : '#f97316');

  thickLine(body, torsoCx + 6, hy + 3, torsoCx + 13, hy - 1, 1, MAGMA_OBSIDIAN_RAMP.mid);
  thickLine(body, torsoCx + 13, hy - 1, torsoCx + 11, hy - 8, 1, MAGMA_OBSIDIAN_RAMP.light);
  body.set(torsoCx + 10, hy - 9, hot ? '#ffffff' : '#fde047');
  body.line(torsoCx + 12, hy - 2, torsoCx + 11, hy - 7, hot ? '#fef08a' : '#f97316');

  // Blazing demonic visor eyes
  body.rect(torsoCx - 2, hy + 4, 10, 4, '#140404');
  body.rect(torsoCx - 1, hy + 5, 3, 2, hot ? '#ffffff' : '#facc15');
  body.rect(torsoCx + 4, hy + 5, 3, 2, hot ? '#ffffff' : '#facc15');
  body.set(torsoCx, hy + 5, '#ffffff');
  body.set(torsoCx + 5, hy + 5, '#ffffff');

  // Foreground Blazing Magma Fist!
  drawMagmaFlameFist(body, nearArmX, nearArmY, 7, 10, 17, hot, step);

  body.outline(MAGMA_OBSIDIAN_RAMP.outline);
  blitGrid(g, body);

  if (state === 'windup') {
    drawWindupTelegraph(g, fx + 5, fy + 5, step, '#f97316', '#fef9c3');
    if (step >= 1) {
      drawSparkCluster(g, nearArmX + 5, nearArmY + 12, 1, '#fef08a', '#ea580c');
    }
    if (step >= 2) {
      drawSparkCluster(g, farArmX + 5, farArmY + 12, 1, '#ffffff', '#f97316');
    }
  } else if (state === 'attack' && step <= 2) {
    if (step === 0) {
      drawSlashArc(g, cx + 6, torsoY + 6, 14, 15, -78, 55, '#b91c1c', '#f97316', '#fef9c3', 3.2);
    } else if (step === 1) {
      drawSlashArc(g, cx + 6, torsoY + 8, 15, 16, -78, 74, '#dc2626', '#f97316', '#ffffff', 3.6);
      drawSlashArc(g, cx + 8, torsoY + 8, 11, 12, -62, 62, '#ea580c', '#fde047', '#ffffff', 2.2);
      drawSparkCluster(g, Math.min(44, cx + 18), torsoY - 2, 2, '#ffffff', '#fde047');
      drawSparkCluster(g, Math.min(44, cx + 18), torsoY + 18, 1, '#fef08a', '#f97316');
    } else {
      drawSparkCluster(g, Math.min(44, cx + 16), torsoY + 8, 1, '#fde047', '#dc2626');
    }
  }
}

// ============================================================================
// 12. COLOSSUS — T18 Final Boss: Chúa Tể Hư Không Cổ Đại (Cosmic Void Sovereign)
//     Floating Jagged Dark-Gold Sovereign Crown, 3 Orbiting Void-Eye Crystal
//     Runes, Inverted-V Fractured Astral Torso, Energy Tendrils & Gauntlets!
// ============================================================================

const VOID_ARMOR_RAMP: ColorRamp = {
  outline: '#060212',
  shadow: '#1b0b3d',
  mid: '#3b1578',
  light: '#6d28d9',
  spec: '#c4b5fd',
};

const VOID_GOLD_RAMP: ColorRamp = {
  outline: '#1c0c04',
  shadow: '#854d0e',
  mid: '#ca8a04',
  light: '#facc15',
  spec: '#fef9c3',
};

const VOID_CORE_RAMP: ColorRamp = {
  outline: '#1e0536',
  shadow: '#7e22ce',
  mid: '#d946ef',
  light: '#67e8f9',
  spec: '#ffffff',
};

function drawOrbitingVoidEye(g: PixelGrid, x: number, y: number, hot: boolean): void {
  const rx = Math.round(x);
  const ry = Math.round(y);
  fillPolygon(
    g,
    [
      [rx, ry - 4],
      [rx + 3, ry],
      [rx, ry + 4],
      [rx - 3, ry],
    ],
    '#2e1065',
  );
  fillPolygon(
    g,
    [
      [rx, ry - 3],
      [rx + 2, ry],
      [rx, ry + 3],
      [rx - 2, ry],
    ],
    hot ? '#e879f9' : '#9333ea',
  );
  g.rect(rx - 1, ry - 1, 3, 2, hot ? '#ffffff' : '#67e8f9');
  g.set(rx, ry - 1, '#090314');
  if (hot) g.set(rx, ry, '#ffffff');
}

function drawColossus(g: PixelGrid, pose: FramePose): void {
  const { state, step } = pose;

  let cx = 23;
  let torsoY = 19;
  let leanX = 1;
  let crownHover = 0;
  let fistLX = 3;
  let fistLY = 24;
  let fistRX = 36;
  let fistRY = 24;
  let orbitAngle = (step * Math.PI) / 2;
  let tendrilDrift = -1;

  if (state === 'idle') {
    const hover = [0, -2, 0, 2][step]!;
    torsoY = 19 + hover;
    crownHover = [-1, 0, 1, 0][step]!;
    fistLY = torsoY + 5 + [0, 2, 0, -2][step]!;
    fistRY = torsoY + 5 + [0, -2, 0, 2][step]!;
    tendrilDrift = [-1, 0, 1, 0][step]!;
  } else if (state === 'move') {
    const hover = [-1, -2, -1, 0][step]!;
    torsoY = 19 + hover;
    leanX = 3;
    crownHover = [0, -1, 0, 1][step]!;
    fistLX = [5, 7, 6, 5][step]!;
    fistLY = torsoY + 6;
    fistRX = [37, 38, 37, 36][step]!;
    fistRY = torsoY + 4;
    tendrilDrift = [-6, -8, -5, -7][step]!;
    orbitAngle = step * 1.1;
  } else if (state === 'windup') {
    cx = [22, 20, 19, 19][step]!;
    torsoY = [18, 16, 15, 15][step]!;
    leanX = [-1, -2, -2, -2][step]!;
    crownHover = [-1, -2, -2, -3][step]!;
    fistLX = [2, 1, 1, 2][step]!;
    fistLY = [20, 17, 15, 14][step]!;
    fistRX = [36, 37, 37, 36][step]!;
    fistRY = [19, 16, 14, 13][step]!;
    tendrilDrift = [-2, -3, -4, -5][step]!;
    orbitAngle = 0.25 + step * 0.22;
  } else {
    // Anchored at cx=21..22 so astral nova & void-eye beam stay 100% inside x=2..45!
    cx = [21, 22, 22, 23][step]!;
    torsoY = [18, 19, 19, 19][step]!;
    leanX = [3, 4, 2, 1][step]!;
    crownHover = [0, 1, 0, 0][step]!;
    fistLX = [19, 23, 12, 4][step]!;
    fistLY = [22, 25, 25, 24][step]!;
    fistRX = [34, 35, 35, 36][step]!;
    fistRY = [19, 21, 23, 24][step]!;
    tendrilDrift = [-7, -8, -5, -2][step]!;
    orbitAngle = 0.8 + step * 0.5;
  }

  const hot = state === 'windup' || (state === 'attack' && step <= 1);
  const torsoCx = cx + leanX;

  // Swirling cosmic void ground vortex
  g.ellipse(cx, 51, 14 + (step % 2), 3, '#13052b');
  g.ellipse(cx, 51, 9, 2, '#581c87');
  g.ellipse(cx, 51, 5, 1, hot ? '#67e8f9' : '#c084fc');

  // 3 Orbiting Glowing Void-Eye Crystal Runes circling WIDE around sovereign shoulders!
  const eyePositions: { x: number; y: number; front: boolean }[] = [];
  for (let i = 0; i < 3; i++) {
    const a = orbitAngle + (i * Math.PI * 2) / 3;
    const ex = Math.max(4, Math.min(43, torsoCx + Math.cos(a) * 16));
    const ey = Math.max(8, torsoY - 2 + Math.sin(a) * 5);
    eyePositions.push({ x: ex, y: ey, front: Math.sin(a) >= 0 });
  }
  const backEyes = new PixelGrid(g.w, g.h);
  for (const ep of eyePositions) {
    if (!ep.front) drawOrbitingVoidEye(backEyes, ep.x, ep.y, hot);
  }
  backEyes.outline(VOID_ARMOR_RAMP.outline);
  blitGrid(g, backEyes);

  const body = new PixelGrid(g.w, g.h);

  // Writhing lower astral energy tendrils below pointed floating tail!
  for (let i = 0; i < 4; i++) {
    const sx = torsoCx - 5 + i * 3;
    const sy = torsoY + 19;
    const wave = Math.round(Math.sin(step * 1.6 + i * 1.3) * 2);
    const ex = Math.max(4, sx + tendrilDrift + wave);
    const ey = 47 + (i % 2 === 0 ? 2 : -1);
    thickLine(body, sx, sy, ex, ey, 1, i % 2 === 0 ? '#6b21a8' : '#4c1d95');
    body.line(sx + 1, sy, ex + 1, ey - 2, i >= 2 ? '#e879f9' : '#38bdf8');
  }

  // Dramatic Inverted-V Fractured Astral Torso (wing-like split obsidian plates around void reactor!)
  // Left fractured plate tapering sharply inward toward waist
  fillPolygon(
    body,
    [
      [torsoCx - 12, torsoY + 1],
      [torsoCx - 3, torsoY + 2],
      [torsoCx - 2, torsoY + 19],
      [torsoCx - 7, torsoY + 16],
    ],
    VOID_ARMOR_RAMP.shadow,
  );
  fillPolygon(
    body,
    [
      [torsoCx - 10, torsoY + 2],
      [torsoCx - 4, torsoY + 3],
      [torsoCx - 3, torsoY + 16],
      [torsoCx - 7, torsoY + 14],
    ],
    VOID_ARMOR_RAMP.mid,
  );
  body.line(torsoCx - 11, torsoY + 1, torsoCx - 3, torsoY + 2, VOID_GOLD_RAMP.light);
  body.line(torsoCx - 11, torsoY + 2, torsoCx - 6, torsoY + 15, VOID_ARMOR_RAMP.spec);

  // Right fractured plate tapering sharply inward toward waist
  fillPolygon(
    body,
    [
      [torsoCx + 4, torsoY + 2],
      [torsoCx + 13, torsoY + 1],
      [torsoCx + 8, torsoY + 16],
      [torsoCx + 3, torsoY + 19],
    ],
    VOID_ARMOR_RAMP.shadow,
  );
  fillPolygon(
    body,
    [
      [torsoCx + 5, torsoY + 3],
      [torsoCx + 11, torsoY + 2],
      [torsoCx + 7, torsoY + 14],
      [torsoCx + 4, torsoY + 16],
    ],
    VOID_ARMOR_RAMP.mid,
  );
  body.line(torsoCx + 4, torsoY + 2, torsoCx + 12, torsoY + 1, VOID_GOLD_RAMP.light);
  body.line(torsoCx + 11, torsoY + 2, torsoCx + 7, torsoY + 14, VOID_ARMOR_RAMP.spec);

  // Floating pointed astral waist crystal tip
  fillPolygon(
    body,
    [
      [torsoCx - 4, torsoY + 17],
      [torsoCx + 5, torsoY + 17],
      [torsoCx + 1, torsoY + 24],
    ],
    VOID_ARMOR_RAMP.mid,
  );
  body.line(torsoCx - 3, torsoY + 17, torsoCx + 4, torsoY + 17, VOID_GOLD_RAMP.mid);

  // Blinding Astral Singularity Reactor suspended between fractured chest plates!
  const coreX = torsoCx + 1;
  const coreY = torsoY + 9;
  const cPulse = (state === 'idle' && step % 2 === 0) || hot ? 1 : 0;
  body.ellipse(coreX, coreY, 4.5 + cPulse, 6 + cPulse, '#090314');
  body.ellipse(coreX, coreY, 3.5, 5, VOID_CORE_RAMP.shadow);
  body.ellipse(coreX, coreY, 2.5, 4, hot ? '#67e8f9' : VOID_CORE_RAMP.mid);
  body.ellipse(coreX, coreY, 1.5, 2.5, '#ffffff');

  // Sleek Sculpted Sovereign Astral Mask Helm (3/4 right)
  const hy = torsoY - 10;
  sculptedHelm(body, torsoCx + 1, hy, 6, 10, VOID_ARMOR_RAMP, { trim: VOID_GOLD_RAMP.mid });
  body.rect(torsoCx - 2, hy + 4, 9, 3, '#04020d');
  body.rect(torsoCx - 1, hy + 4, 3, 2, hot ? '#ffffff' : '#22d3ee');
  body.rect(torsoCx + 4, hy + 4, 2, 2, hot ? '#ffffff' : '#22d3ee');
  body.set(torsoCx, hy + 4, '#ffffff');
  body.set(torsoCx + 4, hy + 4, '#ffffff');

  body.outline(VOID_ARMOR_RAMP.outline);
  blitGrid(g, body);

  // Sleek Floating Jagged Dark-Gold Sovereign Crown levitating above helm!
  const crown = new PixelGrid(g.w, g.h);
  const cyCrown = Math.max(4, hy - 2 + crownHover);
  crown.rect(torsoCx - 5, cyCrown, 12, 2, VOID_GOLD_RAMP.shadow);
  crown.rect(torsoCx - 4, cyCrown, 10, 1, VOID_GOLD_RAMP.light);
  crystalSpire(crown, torsoCx - 4, cyCrown, torsoCx - 7, cyCrown - 4, 1, VOID_GOLD_RAMP);
  crystalSpire(crown, torsoCx + 1, cyCrown, torsoCx + 1, cyCrown - 6, 1.5, VOID_GOLD_RAMP);
  crystalSpire(crown, torsoCx + 6, cyCrown, torsoCx + 9, cyCrown - 4, 1, VOID_GOLD_RAMP);
  crown.set(torsoCx + 1, cyCrown, '#e879f9');
  crown.outline(VOID_GOLD_RAMP.outline);
  blitGrid(g, crown);

  // Twin Detached Levitating Gold-Trimmed Tapered Sovereign Gauntlets!
  const fists = new PixelGrid(g.w, g.h);
  sculptedGauntlet(fists, fistRX, fistRY, 5, 7, 12, VOID_ARMOR_RAMP, {
    trim: VOID_GOLD_RAMP.light,
    knuckleCol: hot ? '#ffffff' : '#d946ef',
  });
  sculptedGauntlet(fists, fistLX, fistLY, 5, 7, 12, VOID_ARMOR_RAMP, {
    trim: VOID_GOLD_RAMP.light,
    knuckleCol: hot ? '#ffffff' : '#38bdf8',
  });
  fists.outline(VOID_ARMOR_RAMP.outline);
  blitGrid(g, fists);

  // Crackling cosmic plasma links to torso
  g.line(fistLX + 7, fistLY + 5, torsoCx - 9, torsoY + 9, step % 2 === 0 ? '#38bdf8' : '#e879f9');
  g.line(torsoCx + 10, torsoY + 9, fistRX, fistRY + 5, step % 2 === 0 ? '#e879f9' : '#38bdf8');

  // Front-half Orbiting Void-Eye Crystal Runes!
  const frontEyes = new PixelGrid(g.w, g.h);
  for (const ep of eyePositions) {
    if (ep.front) drawOrbitingVoidEye(frontEyes, ep.x, ep.y, hot);
  }
  frontEyes.outline(VOID_ARMOR_RAMP.outline);
  blitGrid(g, frontEyes);

  if (state === 'windup') {
    drawWindupTelegraph(g, coreX + 3, coreY, step, '#d946ef', '#67e8f9');
    if (step >= 2) {
      drawSparkCluster(g, torsoCx + 1, Math.max(3, cyCrown - 4), 1, '#ffffff', '#fde047');
    }
  } else if (state === 'attack' && step <= 2) {
    if (step === 0) {
      drawSlashArc(g, coreX + 6, coreY, 12, 14, -72, 62, '#7e22ce', '#e879f9', '#ffffff', 2.8);
    } else if (step === 1) {
      drawSlashArc(g, coreX + 6, coreY, 15, 16, -78, 78, '#6b21a8', '#d946ef', '#ffffff', 3.4);
      drawSlashArc(g, coreX + 9, coreY, 11, 12, -62, 62, '#0284c7', '#67e8f9', '#ffffff', 2.2);
      g.line(coreX + 4, coreY, 44, coreY, '#67e8f9');
      g.line(coreX + 5, coreY - 1, 44, coreY - 1, '#ffffff');
      drawSparkCluster(g, 43, coreY, 2, '#ffffff', '#e879f9');
    } else {
      drawSparkCluster(g, 42, coreY, 1, '#f0abfc', '#67e8f9');
    }
  }
}

// ============================================================================
// Public Frame & Spritesheet Generation API
// ============================================================================

/**
 * Generates a pure 48×56 logical PixelGrid for any of the 12 Crystal Cave enemy/boss
 * variants and any of the 16 multi-state frames:
 * - Frames 0–3:  `idle`   (breathing/hovering, blinking, core pulse)
 * - Frames 4–7:  `move`   (expressive 3/4 RIGHT locomotion)
 * - Frames 8–11: `windup` (escalating telegraph anticipation + energy charge)
 * - Frames 12–15:`attack` (lunge release, impact slash/beam smear, recovery)
 */
const NEST_RAMP: ColorRamp = {
  outline: '#1c0d18',
  shadow: '#3a1f36',
  mid: '#5e3350',
  light: '#8a5270',
  spec: '#e9c7dc',
};

/** A mound of roots and slime with something stirring in it. It stands still and only breathes. */
function drawNest(g: PixelGrid, pose: FramePose): void {
  const swell = [0, 1, 1, 0][pose.step]!;
  shadedEllipse(g, 24, 43 - swell, 19, 9 + swell, NEST_RAMP);
  shadedEllipse(g, 24, 37 - swell, 14, 9, NEST_RAMP);
  for (const [x, y] of [
    [8, 46],
    [38, 46],
    [13, 40],
    [33, 40],
  ] as const) {
    g.rect(x, y, 3, 5, NEST_RAMP.shadow);
    g.rect(x, y, 1, 4, NEST_RAMP.light);
  }
  // The eggs glow by turns.
  for (const [i, [x, y]] of (
    [
      [17, 36],
      [25, 33],
      [31, 38],
      [23, 42],
    ] as const
  ).entries()) {
    const hot = i === pose.step;
    g.rect(x - 2, y - 2, 5, 6, '#2a1420');
    g.rect(x - 1, y - 3, 3, 8, '#2a1420');
    g.rect(x - 1, y - 2, 3, 6, hot ? '#fde68a' : '#c084fc');
    g.rect(x - 1, y - 2, 1, 2, '#ffffff');
  }
}

export function caveEnemyFrameGrid(variant: CaveEnemySpriteVariant, frame: number): PixelGrid {
  const pose = decodeFrame(frame);
  const g = new PixelGrid(CAVE_ENEMY_LOGICAL_W, CAVE_ENEMY_LOGICAL_H);

  switch (variant) {
    case 'nest':
      drawNest(g, pose);
      break;
    case 'slime':
      drawSlime(g, pose);
      break;
    case 'bat':
      drawBat(g, pose);
      break;
    case 'hound':
      drawHound(g, pose);
      break;
    case 'scorpion':
      drawScorpion(g, pose);
      break;
    case 'serpent':
      drawSerpent(g, pose);
      break;
    case 'wraith':
      drawWraith(g, pose);
      break;
    case 'mimic':
      drawMimic(g, pose);
      break;
    case 'golem':
      drawGolem(g, pose);
      break;
    case 'boss_moss':
      drawBossMoss(g, pose);
      break;
    case 'boss_spore':
      drawSerpent(g, pose, SPORE_MOTHER_RAMP, true);
      break;
    case 'boss_amber':
      drawBossAmber(g, pose);
      break;
    case 'boss_frost':
      drawBossFrost(g, pose);
      break;
    case 'boss_magma':
      drawBossMagma(g, pose);
      break;
    case 'colossus':
      drawColossus(g, pose);
      break;
  }

  return g;
}

/** Renders a single 96×112 (48×56 @ 2×) frame canvas for any enemy/boss variant. */
export function caveEnemyFrame(variant: CaveEnemySpriteVariant, frame: number): HTMLCanvasElement {
  return caveEnemyFrameGrid(variant, frame).toCanvas(CAVE_ENEMY_PIXEL_SCALE);
}

/**
 * Draws the full 16-frame horizontal spritesheet (1536×112, crisp nearest-neighbor)
 * for any of the 12 variants onto a provided or newly created canvas.
 */
export function drawCaveEnemySheetToCanvas(
  variant: CaveEnemySpriteVariant,
  targetCanvas?: HTMLCanvasElement,
): HTMLCanvasElement {
  const sheet = targetCanvas ?? document.createElement('canvas');
  sheet.width = CAVE_ENEMY_FRAME_W * CAVE_ENEMY_FRAME_COUNT;
  sheet.height = CAVE_ENEMY_FRAME_H;
  const c = sheet.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  if (typeof c.clearRect === 'function') {
    c.clearRect(0, 0, sheet.width, sheet.height);
  }
  for (let i = 0; i < CAVE_ENEMY_FRAME_COUNT; i++) {
    const grid = caveEnemyFrameGrid(variant, i);
    grid.drawTo(c, i * CAVE_ENEMY_FRAME_W, 0, CAVE_ENEMY_PIXEL_SCALE);
  }
  return sheet;
}

/** Paints the royal Boss Crown pixel-art badge (48×32 canvas). */
export function paintBossCrownBadge(): HTMLCanvasElement {
  const g = new PixelGrid(24, 16);
  g.rect(3, 10, 18, 5, '#1f0a14');
  g.line(4, 10, 2, 4, '#1f0a14');
  g.line(20, 10, 22, 4, '#1f0a14');
  g.rect(4, 10, 16, 4, '#b45309');
  g.rect(4, 9, 16, 3, '#f59e0b');
  g.rect(5, 9, 14, 1, '#fef08a');
  const spikes: [number, number][] = [
    [4, 4],
    [8, 5],
    [12, 2],
    [16, 5],
    [20, 4],
  ];
  for (const [sx, sy] of spikes) {
    g.line(sx, 9, sx, sy, '#f59e0b');
    g.line(sx - 1, 9, sx, sy + 1, '#d97706');
    g.set(sx, sy, '#fef08a');
  }
  g.rect(11, 10, 2, 2, '#e879f9');
  g.set(11, 10, '#ffffff');
  g.set(7, 11, '#ef4444');
  g.set(16, 11, '#ef4444');
  g.set(12, 2, '#ffffff');
  return g.toCanvas(2);
}

/** Paints the golden Elite Star sigil badge (36×32 canvas). */
export function paintEliteBadge(): HTMLCanvasElement {
  const g = new PixelGrid(18, 16);
  g.line(9, 2, 9, 14, '#271406');
  g.line(3, 8, 15, 8, '#271406');
  g.ellipse(9, 8, 4, 4, '#78350f');
  g.line(9, 3, 9, 13, '#f59e0b');
  g.line(4, 8, 14, 8, '#f59e0b');
  g.ellipse(9, 8, 3, 3, '#fbbf24');
  g.line(6, 5, 12, 11, '#d97706');
  g.line(12, 5, 6, 11, '#d97706');
  g.rect(8, 7, 2, 2, '#fef9c3');
  g.set(8, 7, '#ffffff');
  return g.toCanvas(2);
}

/** The thief's hat in the days around Christmas. */
export function paintSantaHat(): HTMLCanvasElement {
  const g = new PixelGrid(24, 17);
  // The tip has fallen over to one side.
  for (let y = 0; y < 9; y++)
    g.rect(7 - Math.floor(y / 3) + (y < 3 ? 4 : 0), 3 + y, 8 + y - (y < 3 ? 2 : 0), 1, '#c81e2b');
  g.rect(14, 3, 5, 3, '#a81522');
  g.rect(8, 6, 3, 5, '#e2434e');
  g.rect(4, 12, 17, 4, '#e8edf2');
  g.rect(5, 12, 15, 2, '#ffffff');
  g.ellipse(20, 6, 2.4, 2.4, '#ffffff');
  g.set(21, 7, '#cfd8e2');
  g.outline('#3a0b10');
  return g.toCanvas(2);
}

function registerCaveEnemyAnimations(
  scene: Phaser.Scene,
  variant: CaveEnemySpriteVariant,
  texKey: string,
): void {
  if (!scene.anims || typeof scene.anims.exists !== 'function' || typeof scene.anims.create !== 'function') {
    return;
  }
  for (const state of CAVE_ENEMY_ANIM_STATES) {
    const animKey = caveEnemyStateAnimKey(variant, state);
    if (scene.anims.exists(animKey)) continue;
    const cfg = caveEnemyStateAnimConfig(variant, state);
    scene.anims.create({
      key: animKey,
      frames: Array.from({ length: cfg.end - cfg.start + 1 }, (_, idx) => ({
        key: texKey,
        frame: cfg.start + idx,
      })),
      frameRate: cfg.frameRate,
      repeat: cfg.repeat,
    });
  }
  const legacyKey = caveEnemyAnimKey(variant);
  if (!scene.anims.exists(legacyKey)) {
    const idleCfg = caveEnemyStateAnimConfig(variant, 'idle');
    scene.anims.create({
      key: legacyKey,
      frames: Array.from({ length: idleCfg.end - idleCfg.start + 1 }, (_, idx) => ({
        key: texKey,
        frame: idleCfg.start + idx,
      })),
      frameRate: idleCfg.frameRate,
      repeat: -1,
    });
  }
}

/**
 * Lazily registers a single monster/mini-boss 16-frame spritesheet AND its
 * 4 multi-state animations (`idle`, `move`, `windup`, `attack`) plus legacy default anim.
 */
export function ensureCaveEnemyKind(scene: Phaser.Scene, kind: CaveEnemySpriteVariant): string {
  const key = caveEnemyTextureKey(kind);
  if (!scene.textures.exists(key)) {
    const nearest = getNearestFilterMode();
    const sheet = drawCaveEnemySheetToCanvas(kind);
    const texture = scene.textures.addCanvas(key, sheet);
    if (texture) {
      texture.setFilter(nearest);
      for (let i = 0; i < CAVE_ENEMY_FRAME_COUNT; i++) {
        texture.add(i, 0, i * CAVE_ENEMY_FRAME_W, 0, CAVE_ENEMY_FRAME_W, CAVE_ENEMY_FRAME_H);
      }
    }
  }
  registerCaveEnemyAnimations(scene, kind, key);
  return key;
}

/** Registers lightweight Boss Crown & Elite Star badges once. */
export function ensureCaveEnemyBadges(scene: Phaser.Scene): void {
  const nearest = getNearestFilterMode();
  if (!scene.textures.exists('cave:badge:boss_crown')) {
    const tex = scene.textures.addCanvas('cave:badge:boss_crown', paintBossCrownBadge());
    tex?.setFilter(nearest);
  }
  if (!scene.textures.exists('cave:badge:santa_hat')) {
    const tex = scene.textures.addCanvas('cave:badge:santa_hat', paintSantaHat());
    tex?.setFilter(nearest);
  }
  if (!scene.textures.exists('cave:badge:elite_star')) {
    const tex = scene.textures.addCanvas('cave:badge:elite_star', paintEliteBadge());
    tex?.setFilter(nearest);
  }
}

/** Registers all 12 monster & mini-boss 16-frame spritesheets + 48 state animations + badges. */
export function ensureCaveEnemies(scene: Phaser.Scene): void {
  for (const variant of CAVE_ENEMY_SPRITE_VARIANTS) {
    ensureCaveEnemyKind(scene, variant);
  }
  ensureCaveEnemyBadges(scene);
}

/** Alias for `ensureCaveEnemies` registering all 12 sheets, 48 state animations, and badges. */
export function ensureCaveEnemyTextures(scene: Phaser.Scene): void {
  ensureCaveEnemies(scene);
}

// ============================================================================
// Scale, Shadow, Nameplate Offset & Biome Tint Tables
// ============================================================================

export const CAVE_ENEMY_SCALE: Record<CaveEnemySpriteVariant, number> = {
  nest: 1.15,
  slime: 0.9,
  bat: 0.82,
  scorpion: 0.92,
  serpent: 1.06,
  golem: 1.2,
  colossus: 1.6,
  mimic: 0.94,
  wraith: 1.02,
  hound: 0.96,
  boss_moss: 1.5,
  boss_spore: 1.62,
  boss_amber: 1.56,
  boss_frost: 1.58,
  boss_magma: 1.62,
} as const;

export const CAVE_ENEMY_SHADOW: Record<CaveEnemySpriteVariant, { readonly w: number; readonly h: number }> = {
  nest: { w: 58, h: 16 },
  slime: { w: 44, h: 12 },
  bat: { w: 34, h: 10 },
  scorpion: { w: 44, h: 12 },
  serpent: { w: 44, h: 12 },
  golem: { w: 50, h: 14 },
  colossus: { w: 54, h: 15 },
  mimic: { w: 44, h: 12 },
  wraith: { w: 44, h: 12 },
  hound: { w: 48, h: 13 },
  boss_moss: { w: 56, h: 16 },
  boss_spore: { w: 50, h: 14 },
  boss_amber: { w: 52, h: 15 },
  boss_frost: { w: 50, h: 14 },
  boss_magma: { w: 54, h: 15 },
} as const;

export const CAVE_BIOME_ENEMY_TINT: Record<CaveBiomeId, Partial<Record<CaveEnemyKind, number>>> = {
  moss_sapphire: {},
  amber_mine: {
    golem: 0xfde68a,
    hound: 0xfcd34d,
  },
  glowing_fungus: {
    wraith: 0xbbf7d0,
    scorpion: 0xd9f99d,
    golem: 0x86efac,
  },
  crystal_frost: {
    golem: 0xbae6fd,
    hound: 0x7dd3fc,
    serpent: 0x99f6e4,
    mimic: 0xbae6fd,
  },
  ancient_forge: {
    golem: 0xfdba74,
    hound: 0xfb923c,
    serpent: 0xfca5a5,
    wraith: 0xfed7aa,
    mimic: 0xfdba74,
  },
  void_sanctum: {
    golem: 0xd8b4fe,
    hound: 0xc4b5fd,
    wraith: 0xe9d5ff,
    mimic: 0xd8b4fe,
  },
} as const;

type EnemyVisualDescriptor = Pick<CaveEnemy, 'kind' | 'isBoss' | 'isElite'> & {
  bossVariant?: CaveBossVariant;
};

/** Display scale for each monster species, elevated for Elite & Boss encounters. */
export function enemyScaleFor(enemy: EnemyVisualDescriptor): number {
  const base = CAVE_ENEMY_SCALE[enemy.kind] ?? 0.9;
  if (enemy.isBoss) {
    if (enemy.bossVariant === 'moss') return CAVE_ENEMY_SCALE.boss_moss;
    if (enemy.bossVariant === 'spore') return CAVE_ENEMY_SCALE.boss_spore;
    if (enemy.bossVariant === 'amber') return CAVE_ENEMY_SCALE.boss_amber;
    if (enemy.bossVariant === 'frost') return CAVE_ENEMY_SCALE.boss_frost;
    if (enemy.bossVariant === 'magma') return CAVE_ENEMY_SCALE.boss_magma;
    return enemy.kind === 'colossus' || enemy.bossVariant === 'void' ? 1.82 : base * 1.32;
  }
  if (enemy.isElite) {
    return base * 1.15;
  }
  return base;
}

/** Vertical offset above enemy feet for nameplate & HP bar placement. */
export function enemyHpOffsetY(enemy: EnemyVisualDescriptor): number {
  const scale = enemyScaleFor(enemy);
  const variant = resolveCaveEnemySpriteVariant(enemy.kind, enemy.bossVariant);
  const baseH =
    variant === 'colossus'
      ? 92
      : variant === 'boss_spore' ||
          variant === 'boss_amber' ||
          variant === 'boss_frost' ||
          variant === 'boss_magma'
        ? 90
        : variant === 'golem'
          ? 86
          : variant === 'serpent' || variant === 'wraith'
            ? 84
            : 74;
  return Math.round(baseH * scale);
}

/** Ground contact shadow size matching species silhouette. */
export function enemyShadowSize(enemy: EnemyVisualDescriptor): {
  w: number;
  h: number;
} {
  const scale = enemyScaleFor(enemy);
  const variant = resolveCaveEnemySpriteVariant(enemy.kind, enemy.bossVariant);
  const baseW = CAVE_ENEMY_SHADOW[variant].w;
  return {
    w: Math.round(baseW * scale),
    h: Math.round(baseW * 0.28 * scale),
  };
}

/**
 * Subtle biome-native tinting for elemental non-boss variants.
 * Bespoke Mini-Bosses (`boss_amber`, `boss_frost`, `boss_magma`, `colossus`) carry
 * handcrafted palettes and return `null` so they are never washed out by tinting!
 */
export function enemyBiomeTint(
  enemy: Pick<CaveEnemy, 'kind' | 'isBoss'> & { bossVariant?: CaveBossVariant },
  biomeId: CaveBiomeId,
): number | null {
  if (enemy.bossVariant) return null;
  if (enemy.isBoss && (enemy.kind === 'golem' || enemy.kind === 'colossus')) return null;
  return CAVE_BIOME_ENEMY_TINT[biomeId]?.[enemy.kind] ?? null;
}
