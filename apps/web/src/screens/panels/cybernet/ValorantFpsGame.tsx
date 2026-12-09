import { Crosshair, Flame, RotateCcw, Shield, Sparkles, Target, Trophy, Zap } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { play, type Cue } from '../../../lib/sound';
import { loadCyberPersonalBest, saveCyberPersonalBest } from './types';

export interface ValorantFpsGameProps {
  soundEnabled: boolean;
  playerName?: string;
}

type GameMode = 'retake' | 'range';
type WeaponId = 'vandal' | 'operator' | 'sheriff';
type CrosshairPreset = 'green' | 'cyan' | 'white';
type RoundStatus = 'playing' | 'round_won' | 'round_lost' | 'range_done';

interface WeaponSpec {
  id: WeaponId;
  keyNum: '1' | '2' | '3';
  name: string;
  skin: string;
  magSize: number;
  reserveMax: number;
  fireInterval: number;
  reloadTime: number;
  headDmg: number;
  bodyDmg: number;
  auto: boolean;
  adsZoom: number;
  baseSpread: number;
  moveSpread: number;
  recoilKick: number;
  recoilClimb: number;
  accent: string;
}

interface WeaponAmmoState {
  ammo: number;
  reserve: number;
}

interface AgentArchetype {
  name: string;
  accent: string;
  secondary: string;
  hair: string;
  skin: string;
  visor?: string;
  hooded?: boolean;
  spawnX: number;
  spawnY: number;
}

interface BotAgent {
  id: number;
  name: string;
  archetype: AgentArchetype;
  x: number;
  y: number;
  anchorX: number;
  anchorY: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  deathTimer: number;
  strafeDir: number;
  strafeTimer: number;
  stridePhase: number;
  aimTimer: number;
  shootCooldown: number;
  muzzleTimer: number;
  blindTimer: number;
  hitFlash: number;
  spotted: boolean;
}

interface BulletTracer {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  z2: number;
  fromBot: boolean;
  life: number;
  maxLife: number;
  color: string;
}

interface ImpactDecal {
  x: number;
  y: number;
  zBias: number;
  life: number;
}

interface WorldParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

interface ShellCasing {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  life: number;
}

interface KillFeedEntry {
  id: number;
  killer: string;
  weapon: string;
  victim: string;
  headshot: boolean;
  ttl: number;
}

interface KillEmblemState {
  title: string;
  victim: string;
  streak: number;
  headshot: boolean;
  timer: number;
  maxTimer: number;
}

interface HudSnapshot {
  mode: GameMode;
  status: RoundStatus;
  round: number;
  enemiesAlive: number;
  totalEnemies: number;
  rangeTime: number;
  hp: number;
  shield: number;
  creds: number;
  kills: number;
  headshots: number;
  shotsFired: number;
  shotsHit: number;
  score: number;
  weapon: WeaponId;
  ammo: number;
  maxAmmo: number;
  reserve: number;
  reloading: boolean;
  reloadPct: number;
  scoped: boolean;
  flashCharges: number;
  flashCd: number;
  dashCd: number;
  pointerLocked: boolean;
  bestScore: number;
  bestRound: number;
  bestHsRate: number;
}

const CANVAS_W = 840;
const CANVAS_H = 440;
const NUM_RAYS = 280;
const STRIP_W = CANVAS_W / NUM_RAYS;
const TEX_SIZE = 64;
const BASE_FOV = 0.66;
const PLAYER_RADIUS = 0.24;
const BOT_RADIUS = 0.3;
const RANGE_DURATION = 45;

// 16x16 Tactical Site A Haven Map
// 0 = Open Floor
// 1 = Haven Sandstone & Slate Wall (Site A Stencil)
// 2 = Kingdom Radianite Green Energy Crate
// 3 = Tactical Wooden Cargo Crate
// 4 = Haven Courtyard Brick / Ochre Stone Pillar
const VAL_MAP: readonly (readonly number[])[] = [
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  [1, 0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 4, 0, 0, 0, 1],
  [1, 0, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 1],
  [1, 0, 0, 0, 0, 0, 0, 2, 2, 0, 0, 0, 0, 0, 0, 1],
  [1, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 1],
  [1, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 1],
  [1, 0, 0, 4, 1, 0, 0, 0, 0, 0, 0, 1, 4, 0, 0, 1],
  [1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 1],
  [1, 0, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 1],
  [1, 4, 0, 0, 4, 0, 0, 0, 0, 0, 0, 4, 0, 0, 4, 1],
  [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
  [1, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 1],
  [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
  [1, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 4, 0, 0, 1],
  [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
];

const WEAPONS: Record<WeaponId, WeaponSpec> = {
  vandal: {
    id: 'vandal',
    keyNum: '1',
    name: 'VANDAL',
    skin: 'Prime Obsidian',
    magSize: 25,
    reserveMax: 75,
    fireInterval: 0.105,
    reloadTime: 1.7,
    headDmg: 160,
    bodyDmg: 40,
    auto: true,
    adsZoom: 1.25,
    baseSpread: 0.0035,
    moveSpread: 0.04,
    recoilKick: 12,
    recoilClimb: 4.5,
    accent: '#f59e0b',
  },
  operator: {
    id: 'operator',
    keyNum: '2',
    name: 'OPERATOR',
    skin: 'Crimson Ion',
    magSize: 5,
    reserveMax: 15,
    fireInterval: 1.15,
    reloadTime: 2.25,
    headDmg: 255,
    bodyDmg: 150,
    auto: false,
    adsZoom: 2.4,
    baseSpread: 0.06,
    moveSpread: 0.085,
    recoilKick: 24,
    recoilClimb: 12,
    accent: '#f43f5e',
  },
  sheriff: {
    id: 'sheriff',
    keyNum: '3',
    name: 'SHERIFF',
    skin: 'Reaver Silver',
    magSize: 6,
    reserveMax: 24,
    fireInterval: 0.26,
    reloadTime: 1.55,
    headDmg: 159,
    bodyDmg: 55,
    auto: false,
    adsZoom: 1.15,
    baseSpread: 0.0045,
    moveSpread: 0.032,
    recoilKick: 18,
    recoilClimb: 7,
    accent: '#a78bfa',
  },
};

const WEAPON_ORDER: WeaponId[] = ['vandal', 'operator', 'sheriff'];

const AGENT_ARCHETYPES: readonly AgentArchetype[] = [
  {
    name: 'Jett',
    accent: '#38bdf8',
    secondary: '#e0f2fe',
    hair: '#f1f5f9',
    skin: '#fde6cc',
    spawnX: 6.4,
    spawnY: 4.6,
  },
  {
    name: 'Reyna',
    accent: '#c084fc',
    secondary: '#581c87',
    hair: '#3b0764',
    skin: '#e5b899',
    visor: '#e879f9',
    spawnX: 9.6,
    spawnY: 4.6,
  },
  {
    name: 'Phoenix',
    accent: '#fb923c',
    secondary: '#1e293b',
    hair: '#f59e0b',
    skin: '#9a6240',
    spawnX: 3.3,
    spawnY: 7.5,
  },
  {
    name: 'Omen',
    accent: '#6366f1',
    secondary: '#1e1b4b',
    hair: '#0f172a',
    skin: '#111827',
    visor: '#38bdf8',
    hooded: true,
    spawnX: 8.5,
    spawnY: 2.2,
  },
  {
    name: 'Sova',
    accent: '#3b82f6',
    secondary: '#cbd5e1',
    hair: '#fde047',
    skin: '#f3cfb3',
    visor: '#22d3ee',
    spawnX: 12.2,
    spawnY: 7.5,
  },
];

const RANGE_SPAWN_POINTS: readonly { x: number; y: number }[] = [
  { x: 6.4, y: 4.6 },
  { x: 9.6, y: 4.6 },
  { x: 7.5, y: 5.5 },
  { x: 5.5, y: 2.4 },
  { x: 10.5, y: 2.4 },
  { x: 3.4, y: 7.6 },
  { x: 12.4, y: 7.6 },
  { x: 7.5, y: 8.6 },
  { x: 5.8, y: 10.2 },
  { x: 10.2, y: 10.2 },
];

const CROSSHAIR_STYLES: Record<
  CrosshairPreset,
  { label: string; color: string; dotOnly?: boolean; length: number; thickness: number }
> = {
  green: { label: 'Xanh Pro', color: '#22c55e', length: 7, thickness: 2 },
  cyan: { label: 'Chấm Cyan', color: '#22d3ee', dotOnly: true, length: 4, thickness: 2 },
  white: { label: 'Trắng Nhỏ', color: '#f8fafc', length: 5, thickness: 1.5 },
};

const STREAK_LABELS = ['', 'FIRST BLOOD', 'DOUBLE KILL', 'TRIPLE KILL', 'QUADRA KILL', 'ACE!!'];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function isMapCellSolid(mx: number, my: number): boolean {
  if (mx < 0 || mx >= 16 || my < 0 || my >= 16) return true;
  return (VAL_MAP[my]?.[mx] ?? 1) > 0;
}

function isCircleBlocked(x: number, y: number, r: number): boolean {
  return (
    isMapCellSolid(Math.floor(x - r), Math.floor(y - r)) ||
    isMapCellSolid(Math.floor(x + r), Math.floor(y - r)) ||
    isMapCellSolid(Math.floor(x - r), Math.floor(y + r)) ||
    isMapCellSolid(Math.floor(x + r), Math.floor(y + r))
  );
}

interface WallRayHit {
  perpDist: number;
  rawDist: number;
  hitX: number;
  hitY: number;
  wallType: number;
  side: 0 | 1;
  wallU: number;
}

function castDdaRay(px: number, py: number, rayDirX: number, rayDirY: number): WallRayHit {
  let mapX = Math.floor(px);
  let mapY = Math.floor(py);
  const deltaDistX = rayDirX === 0 ? 1e30 : Math.abs(1 / rayDirX);
  const deltaDistY = rayDirY === 0 ? 1e30 : Math.abs(1 / rayDirY);

  let stepX = 0;
  let stepY = 0;
  let sideDistX = 0;
  let sideDistY = 0;

  if (rayDirX < 0) {
    stepX = -1;
    sideDistX = (px - mapX) * deltaDistX;
  } else {
    stepX = 1;
    sideDistX = (mapX + 1 - px) * deltaDistX;
  }

  if (rayDirY < 0) {
    stepY = -1;
    sideDistY = (py - mapY) * deltaDistY;
  } else {
    stepY = 1;
    sideDistY = (mapY + 1 - py) * deltaDistY;
  }

  let wallType = 1;
  let side: 0 | 1 = 0;
  for (let steps = 0; steps < 42; steps++) {
    if (sideDistX < sideDistY) {
      sideDistX += deltaDistX;
      mapX += stepX;
      side = 0;
    } else {
      sideDistY += deltaDistY;
      mapY += stepY;
      side = 1;
    }
    if (mapX < 0 || mapX >= 16 || mapY < 0 || mapY >= 16) {
      wallType = 1;
      break;
    }
    const cell = VAL_MAP[mapY]?.[mapX] ?? 1;
    if (cell > 0) {
      wallType = cell;
      break;
    }
  }

  const perpDist = Math.max(0.06, side === 0 ? sideDistX - deltaDistX : sideDistY - deltaDistY);
  const hitX = px + perpDist * rayDirX;
  const hitY = py + perpDist * rayDirY;
  let wallU = side === 0 ? hitY : hitX;
  wallU -= Math.floor(wallU);

  const len = Math.hypot(rayDirX, rayDirY) || 1;
  return {
    perpDist,
    rawDist: perpDist * len,
    hitX,
    hitY,
    wallType,
    side,
    wallU,
  };
}

function hasLineOfSight(ax: number, ay: number, bx: number, by: number): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.08) return true;
  const hit = castDdaRay(ax, ay, dx / dist, dy / dist);
  return hit.rawDist >= dist - 0.16;
}

// ============================================================================
// PRE-BAKED 64x64 PROCEDURAL WALL TEXTURES (SUNLIT N/S + SHADOWED E/W)
// ============================================================================

interface WallTexturePair {
  ns: HTMLCanvasElement;
  ew: HTMLCanvasElement;
}

let cachedWallTextures: Record<number, WallTexturePair> | null = null;
let cachedAgentSprites: Record<string, [HTMLCanvasElement, HTMLCanvasElement]> | null = null;

function createOffscreen(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  return [c, g];
}

function makeShadowedVariant(src: HTMLCanvasElement): HTMLCanvasElement {
  const [dst, g] = createOffscreen(src.width, src.height);
  g.drawImage(src, 0, 0);
  g.fillStyle = 'rgba(10, 18, 32, 0.25)';
  g.fillRect(0, 0, src.width, src.height);
  return dst;
}

function buildWallTexture(type: 1 | 2 | 3 | 4): WallTexturePair {
  const [c, g] = createOffscreen(TEX_SIZE, TEX_SIZE);
  const rand = mulberry32(type * 9137 + 17);

  if (type === 1) {
    // 1. Haven Architectural Sandstone & Slate Wall + Site A Red-White Tactical Stencil
    g.fillStyle = '#d7c4a5';
    g.fillRect(0, 0, 64, 38);
    // Warm architectural stucco grain
    for (let y = 0; y < 38; y += 2) {
      for (let x = 0; x < 64; x += 2) {
        const delta = Math.floor((rand() - 0.5) * 18);
        g.fillStyle = `rgb(${214 + delta}, ${195 + delta}, ${164 + delta})`;
        g.fillRect(x, y, 2, 2);
      }
    }
    // Top plaster cornice shadow & highlight
    g.fillStyle = '#ede0c8';
    g.fillRect(0, 0, 64, 3);
    g.fillStyle = '#9c8669';
    g.fillRect(0, 3, 64, 2);
    // Crisp panel vertical seam
    g.fillStyle = 'rgba(65, 55, 42, 0.35)';
    g.fillRect(31, 5, 1, 33);
    g.fillRect(0, 5, 1, 33);

    // Site A Tactical Crimson-White Stencil Stripe Band (y=26..34)
    g.fillStyle = '#ff4655';
    g.fillRect(0, 27, 64, 5);
    g.fillStyle = '#f8fafc';
    g.fillRect(0, 25, 64, 2);
    g.fillRect(0, 32, 64, 2);
    // Crisp diagonal stencil chevrons
    g.fillStyle = '#f8fafc';
    for (let sx = 4; sx < 64; sx += 16) {
      g.beginPath();
      g.moveTo(sx, 32);
      g.lineTo(sx + 4, 27);
      g.lineTo(sx + 8, 27);
      g.lineTo(sx + 4, 32);
      g.closePath();
      g.fill();
    }

    // Architectural molding strip separating sandstone and slate
    g.fillStyle = '#536075';
    g.fillRect(0, 35, 64, 2);
    g.fillStyle = '#1e2634';
    g.fillRect(0, 37, 64, 3);

    // Lower dark slate concrete wainscot
    g.fillStyle = '#384354';
    g.fillRect(0, 40, 64, 19);
    for (let y = 40; y < 59; y += 2) {
      for (let x = 0; x < 64; x += 2) {
        const d = Math.floor((rand() - 0.5) * 14);
        g.fillStyle = `rgb(${56 + d}, ${67 + d}, ${84 + d})`;
        g.fillRect(x, y, 2, 2);
      }
    }
    // Concrete expansion joints + bolts
    g.fillStyle = '#202733';
    g.fillRect(31, 40, 2, 19);
    g.fillStyle = '#64748b';
    g.fillRect(4, 43, 2, 2);
    g.fillRect(26, 43, 2, 2);
    g.fillRect(36, 43, 2, 2);
    g.fillRect(58, 43, 2, 2);

    // Dark baseboard trim
    g.fillStyle = '#18202c';
    g.fillRect(0, 59, 64, 5);
    g.fillStyle = '#2c3749';
    g.fillRect(0, 59, 64, 1);
  } else if (type === 2) {
    // 2. Kingdom Radianite Green Energy Crate
    g.fillStyle = '#1f2937';
    g.fillRect(0, 0, 64, 64);

    // Brushed steel horizontal texture
    for (let y = 0; y < 64; y++) {
      const shade = 28 + Math.floor((rand() - 0.5) * 12);
      g.fillStyle = `rgb(${shade}, ${shade + 9}, ${shade + 19})`;
      g.fillRect(0, y, 64, 1);
    }

    // Outer recessed steel frame
    g.strokeStyle = '#475569';
    g.lineWidth = 3;
    g.strokeRect(1.5, 1.5, 61, 61);
    g.strokeStyle = '#0f172a';
    g.lineWidth = 2;
    g.strokeRect(5, 5, 54, 54);

    // Glowing Radianite Emerald Energy Core Chamber
    const coreGrad = g.createLinearGradient(10, 10, 54, 48);
    coreGrad.addColorStop(0, '#047857');
    coreGrad.addColorStop(0.5, '#10b981');
    coreGrad.addColorStop(1, '#065f46');
    g.fillStyle = coreGrad;
    g.fillRect(10, 10, 44, 38);

    // Glowing inner energy slats
    for (let sy = 13; sy <= 43; sy += 7) {
      g.fillStyle = '#34d399';
      g.fillRect(13, sy, 38, 4);
      g.fillStyle = '#a7f3d0';
      g.fillRect(16, sy + 1, 32, 2);
      g.fillStyle = '#064e3b';
      g.fillRect(13, sy + 4, 38, 2);
    }
    // Protective dark-steel vertical guard ribs over the Radianite core
    g.fillStyle = '#1e293b';
    g.fillRect(22, 9, 4, 40);
    g.fillRect(38, 9, 4, 40);
    g.fillStyle = '#64748b';
    g.fillRect(23, 9, 1, 40);
    g.fillRect(39, 9, 1, 40);

    // Brushed heavy steel corner brackets & rivets
    const corners: [number, number][] = [
      [0, 0],
      [52, 0],
      [0, 52],
      [52, 52],
    ];
    for (const [cx, cy] of corners) {
      g.fillStyle = '#334155';
      g.fillRect(cx, cy, 12, 12);
      g.fillStyle = '#94a3b8';
      g.fillRect(cx + 1, cy + 1, 10, 2);
      g.fillStyle = '#0f172a';
      g.fillRect(cx + 4, cy + 5, 3, 3);
      g.fillStyle = '#cbd5e1';
      g.fillRect(cx + 4, cy + 5, 2, 2);
    }

    // Yellow-black diagonal Kingdom hazard stripe along bottom
    g.fillStyle = '#111827';
    g.fillRect(12, 52, 40, 8);
    g.fillStyle = '#facc15';
    for (let hx = 12; hx < 52; hx += 8) {
      g.beginPath();
      g.moveTo(hx, 60);
      g.lineTo(hx + 4, 52);
      g.lineTo(hx + 8, 52);
      g.lineTo(hx + 4, 60);
      g.closePath();
      g.fill();
    }
  } else if (type === 3) {
    // 3. Tactical Wooden Cargo Crate
    g.fillStyle = '#9c6230';
    g.fillRect(0, 0, 64, 64);

    // Horizontal wood planks with warm wood grain
    for (let row = 0; row < 4; row++) {
      const py = row * 16;
      const tone = row % 2 === 0 ? 158 : 144;
      for (let y = py; y < py + 16; y++) {
        for (let x = 0; x < 64; x += 4) {
          const grain = Math.floor((rand() - 0.5) * 20);
          g.fillStyle = `rgb(${tone + grain}, ${Math.floor(tone * 0.62) + grain}, ${Math.floor(tone * 0.3) + Math.floor(grain * 0.5)})`;
          g.fillRect(x, y, 4, 1);
        }
      }
      // Plank bevel seam
      g.fillStyle = '#472811';
      g.fillRect(0, py + 15, 64, 1);
      g.fillStyle = '#c98b4e';
      g.fillRect(0, py, 64, 1);
    }

    // Diagonal cross-brace timber
    g.strokeStyle = '#5a3316';
    g.lineWidth = 10;
    g.beginPath();
    g.moveTo(7, 57);
    g.lineTo(57, 7);
    g.stroke();

    g.strokeStyle = '#b9783c';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(7, 57);
    g.lineTo(57, 7);
    g.stroke();

    g.strokeStyle = '#d89b5c';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(6, 54);
    g.lineTo(54, 6);
    g.stroke();

    // Heavy perimeter timber frame
    g.fillStyle = '#854f22';
    g.fillRect(0, 0, 64, 8);
    g.fillRect(0, 56, 64, 8);
    g.fillRect(0, 0, 8, 64);
    g.fillRect(56, 0, 8, 64);

    g.strokeStyle = '#3f220d';
    g.lineWidth = 2;
    g.strokeRect(1, 1, 62, 62);
    g.strokeRect(8, 8, 48, 48);

    // Iron corner plates & bolts
    const bolts: [number, number][] = [
      [3, 3],
      [58, 3],
      [3, 58],
      [58, 58],
      [30, 3],
      [30, 58],
    ];
    for (const [bx, by] of bolts) {
      g.fillStyle = '#1e293b';
      g.fillRect(bx - 1, by - 1, 5, 5);
      g.fillStyle = '#94a3b8';
      g.fillRect(bx, by, 3, 3);
    }
  } else {
    // 4. Haven Courtyard Brick / Ochre-Terracotta Stone Pillar
    g.fillStyle = '#5e3f30'; // Mortar base
    g.fillRect(0, 0, 64, 64);

    // Staggered stone masonry courses
    const brickH = 9;
    const brickW = 16;
    for (let row = 0; row < 6; row++) {
      const y = 7 + row * brickH;
      const offset = (row % 2) * 8;
      for (let bx = -offset; bx < 64; bx += brickW) {
        const toneShift = Math.floor((rand() - 0.5) * 26);
        const r = clamp(188 + toneShift, 145, 220);
        const gr = clamp(118 + Math.floor(toneShift * 0.75), 90, 155);
        const b = clamp(79 + Math.floor(toneShift * 0.55), 55, 110);
        g.fillStyle = `rgb(${r}, ${gr}, ${b})`;
        g.fillRect(bx + 1, y + 1, brickW - 2, brickH - 2);
        // Subtle sunlit top catchlight
        g.fillStyle = `rgba(255, 232, 200, 0.28)`;
        g.fillRect(bx + 1, y + 1, brickW - 2, 1);
        // Bottom brick shadow
        g.fillStyle = `rgba(45, 22, 12, 0.35)`;
        g.fillRect(bx + 1, y + brickH - 2, brickW - 2, 1);
      }
    }

    // Top stone cornice molding + deep shadow
    g.fillStyle = '#e5d1b2';
    g.fillRect(0, 0, 64, 5);
    g.fillStyle = '#b79e7c';
    g.fillRect(0, 4, 64, 2);
    g.fillStyle = '#3d2419';
    g.fillRect(0, 6, 64, 2);

    // Bottom weathered stone plinth
    g.fillStyle = '#47362e';
    g.fillRect(0, 58, 64, 6);
    g.fillStyle = '#7c6254';
    g.fillRect(0, 58, 64, 1);
  }

  return {
    ns: c,
    ew: makeShadowedVariant(c),
  };
}

function getWallTextures(): Record<number, WallTexturePair> | null {
  if (typeof document === 'undefined') return null;
  if (cachedWallTextures) return cachedWallTextures;
  cachedWallTextures = {
    1: buildWallTexture(1),
    2: buildWallTexture(2),
    3: buildWallTexture(3),
    4: buildWallTexture(4),
  };
  return cachedWallTextures;
}

// ============================================================================
// PRE-BAKED MULTI-PART 3D TACTICAL AGENT SPRITES (64x112, 2 STRIDE FRAMES)
// ============================================================================

function drawAgentSpriteFrame(agent: AgentArchetype, stride: 0 | 1): HTMLCanvasElement {
  const [raw, g] = createOffscreen(64, 112);
  const legShift = stride === 0 ? -2 : 2;
  const armShift = stride === 0 ? 1 : -1;

  // --- Tactical Combat Boots ---
  g.fillStyle = '#111827';
  g.fillRect(19 + legShift, 97, 10, 13);
  g.fillRect(35 - legShift, 97, 10, 13);
  g.fillStyle = '#334155';
  g.fillRect(20 + legShift, 99, 8, 3);
  g.fillRect(36 - legShift, 99, 8, 3);

  // --- Combat Pants & Knee Pads ---
  g.fillStyle = '#1e293b';
  g.fillRect(20 + legShift * 0.5, 68, 10, 31);
  g.fillRect(34 - legShift * 0.5, 68, 10, 31);
  // Subtle pants highlight & tactical knee pads
  g.fillStyle = '#334155';
  g.fillRect(21 + legShift * 0.5, 79, 8, 7);
  g.fillRect(35 - legShift * 0.5, 79, 8, 7);
  // Tactical belt + side pouch
  g.fillStyle = '#0f172a';
  g.fillRect(18, 63, 28, 7);
  g.fillStyle = agent.accent;
  g.fillRect(28, 64, 8, 4);

  // --- Armored Tactical Vest / Jacket ---
  g.fillStyle = agent.secondary;
  g.fillRect(15, 29, 34, 35);
  // Signature accent vest panels & shoulders
  g.fillStyle = agent.accent;
  g.fillRect(17, 30, 30, 26);
  // Dark ballistic armor chest plate
  g.fillStyle = '#0f172a';
  g.fillRect(21, 33, 22, 22);
  // Chest harness straps & tactical core emblem
  g.fillStyle = '#475569';
  g.fillRect(22, 31, 4, 29);
  g.fillRect(38, 31, 4, 29);
  g.fillStyle = agent.accent;
  g.fillRect(29, 38, 6, 8);

  // --- Shoulders & Sleeves ---
  g.fillStyle = agent.accent;
  g.fillRect(10, 31 + armShift, 8, 22);
  g.fillRect(46, 31 - armShift, 8, 22);
  g.fillStyle = '#111827';
  g.fillRect(11, 48 + armShift, 7, 7);
  g.fillRect(46, 48 - armShift, 7, 7);

  // --- Tactical Rifle Held Across Chest ---
  g.fillStyle = '#0b1120';
  g.fillRect(7, 45, 44, 7);
  g.fillStyle = '#475569';
  g.fillRect(15, 46, 26, 3);
  g.fillStyle = '#f59e0b';
  g.fillRect(24, 46, 10, 2);
  // Muzzle tip & mag
  g.fillStyle = '#1e293b';
  g.fillRect(2, 47, 7, 3);
  g.fillRect(26, 52, 5, 8);

  // --- Neck & Head (STRICTLY top 0%..24% of 112px -> y=3..27 for authentic headshot alignment!) ---
  g.fillStyle = agent.skin;
  g.fillRect(28, 24, 8, 6);

  if (agent.hooded) {
    // Omen dark hooded phantom cowl
    g.fillStyle = agent.secondary;
    g.beginPath();
    g.moveTo(19, 27);
    g.lineTo(22, 6);
    g.lineTo(32, 3);
    g.lineTo(42, 6);
    g.lineTo(45, 27);
    g.closePath();
    g.fill();
    g.fillStyle = '#090d16';
    g.beginPath();
    g.arc(32, 16, 8, 0, Math.PI * 2);
    g.fill();
    // Glowing triple shadow slits
    g.fillStyle = agent.visor ?? '#38bdf8';
    g.fillRect(27, 13, 2, 6);
    g.fillRect(31, 12, 2, 8);
    g.fillRect(35, 13, 2, 6);
  } else {
    // Crisp human tactical head silhouette
    g.fillStyle = agent.skin;
    g.beginPath();
    g.arc(32, 16, 9.5, 0, Math.PI * 2);
    g.fill();
    // Distinct hair silhouette
    g.fillStyle = agent.hair;
    g.beginPath();
    g.arc(32, 12, 10, Math.PI, Math.PI * 2);
    g.fill();
    g.fillRect(22, 9, 20, 5);
    // Jett topknot / Phoenix spikes / Reyna sleek crown
    if (agent.name === 'Jett') {
      g.fillRect(28, 3, 8, 6);
    } else if (agent.name === 'Phoenix') {
      g.fillStyle = '#fb923c';
      g.fillRect(24, 4, 4, 6);
      g.fillRect(30, 2, 4, 8);
      g.fillRect(36, 4, 4, 6);
    }
    // Eyes / Tactical Visor
    if (agent.visor) {
      g.fillStyle = agent.visor;
      g.fillRect(26, 14, 12, 3);
    } else {
      g.fillStyle = '#0f172a';
      g.fillRect(27, 15, 3, 2);
      g.fillRect(34, 15, 3, 2);
    }
  }

  // --- Crisp Valorant-Style Red Enemy Outline Highlight ---
  const [outlined, og] = createOffscreen(64, 112);
  // Create red silhouette mask
  const [mask, mg] = createOffscreen(64, 112);
  mg.drawImage(raw, 0, 0);
  mg.globalCompositeOperation = 'source-in';
  mg.fillStyle = '#ff3b5c';
  mg.fillRect(0, 0, 64, 112);

  // Stamp outline around 8 directions for crisp readable rim against any sandstone/brick wall
  const offsets: [number, number][] = [
    [-1.5, 0],
    [1.5, 0],
    [0, -1.5],
    [0, 1.5],
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  og.globalAlpha = 0.92;
  for (const [ox, oy] of offsets) {
    og.drawImage(mask, ox, oy);
  }
  og.globalAlpha = 1;
  og.drawImage(raw, 0, 0);

  return outlined;
}

function getAgentSprites(): Record<string, [HTMLCanvasElement, HTMLCanvasElement]> | null {
  if (typeof document === 'undefined') return null;
  if (cachedAgentSprites) return cachedAgentSprites;
  const map: Record<string, [HTMLCanvasElement, HTMLCanvasElement]> = {};
  for (const arch of AGENT_ARCHETYPES) {
    map[arch.name] = [drawAgentSpriteFrame(arch, 0), drawAgentSpriteFrame(arch, 1)];
  }
  cachedAgentSprites = map;
  return map;
}

function createInitialAmmo(): Record<WeaponId, WeaponAmmoState> {
  return {
    vandal: { ammo: WEAPONS.vandal.magSize, reserve: WEAPONS.vandal.reserveMax },
    operator: { ammo: WEAPONS.operator.magSize, reserve: WEAPONS.operator.reserveMax },
    sheriff: { ammo: WEAPONS.sheriff.magSize, reserve: WEAPONS.sheriff.reserveMax },
  };
}

function createRetakeBots(round: number): BotAgent[] {
  const hpScale = round <= 1 ? 100 : round === 2 ? 110 : 125;
  return AGENT_ARCHETYPES.map((arch, idx) => ({
    id: idx + 1,
    name: arch.name,
    archetype: arch,
    x: arch.spawnX,
    y: arch.spawnY,
    anchorX: arch.spawnX,
    anchorY: arch.spawnY,
    hp: hpScale,
    maxHp: hpScale,
    alive: true,
    deathTimer: 0,
    strafeDir: idx % 2 === 0 ? 1 : -1,
    strafeTimer: 1.0 + idx * 0.25,
    stridePhase: idx * 1.1,
    aimTimer: 0.9 + idx * 0.15,
    shootCooldown: 0.7 + idx * 0.2,
    muzzleTimer: 0,
    blindTimer: 0,
    hitFlash: 0,
    spotted: false,
  }));
}

function createRangeBots(): BotAgent[] {
  return AGENT_ARCHETYPES.map((arch, idx) => {
    const pt = RANGE_SPAWN_POINTS[idx] ?? { x: arch.spawnX, y: arch.spawnY };
    return {
      id: idx + 1,
      name: arch.name,
      archetype: arch,
      x: pt.x,
      y: pt.y,
      anchorX: pt.x,
      anchorY: pt.y,
      hp: 100,
      maxHp: 100,
      alive: true,
      deathTimer: 0,
      strafeDir: idx % 2 === 0 ? 1 : -1,
      strafeTimer: 1.1 + idx * 0.2,
      stridePhase: idx * 0.9,
      aimTimer: 99,
      shootCooldown: 99,
      muzzleTimer: 0,
      blindTimer: 0,
      hitFlash: 0,
      spotted: true,
    };
  });
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export function ValorantFpsGame({ soundEnabled, playerName }: ValorantFpsGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const playerNameRef = useRef(playerName?.trim() || 'Bạn');
  playerNameRef.current = playerName?.trim() || 'Bạn';

  const [crosshairPreset, setCrosshairPreset] = useState<CrosshairPreset>('green');
  const crosshairRef = useRef<CrosshairPreset>('green');
  crosshairRef.current = crosshairPreset;

  const [sensitivity, setSensitivity] = useState<number>(1.0);
  const sensitivityRef = useRef<number>(1.0);
  sensitivityRef.current = sensitivity;

  const initialPbRef = useRef<ReturnType<typeof loadCyberPersonalBest> | null>(null);
  initialPbRef.current ??= loadCyberPersonalBest();
  const initialPb = initialPbRef.current;

  const [hud, setHud] = useState<HudSnapshot>({
    mode: 'retake',
    status: 'playing',
    round: 1,
    enemiesAlive: 5,
    totalEnemies: 5,
    rangeTime: RANGE_DURATION,
    hp: 100,
    shield: 50,
    creds: 800,
    kills: 0,
    headshots: 0,
    shotsFired: 0,
    shotsHit: 0,
    score: 0,
    weapon: 'vandal',
    ammo: WEAPONS.vandal.magSize,
    maxAmmo: WEAPONS.vandal.magSize,
    reserve: WEAPONS.vandal.reserveMax,
    reloading: false,
    reloadPct: 0,
    scoped: false,
    flashCharges: 2,
    flashCd: 0,
    dashCd: 0,
    pointerLocked: false,
    bestScore: initialPb.valBestScore,
    bestRound: initialPb.valBestRound,
    bestHsRate: initialPb.valBestHsRate,
  });

  const engineRef = useRef({
    mode: 'retake' as GameMode,
    status: 'playing' as RoundStatus,
    round: 1,
    roundTransitionTimer: 0,
    rangeTime: RANGE_DURATION,
    creds: 800,
    kills: 0,
    roundKills: 0,
    headshots: 0,
    shotsFired: 0,
    shotsHit: 0,
    score: 0,
    bestScore: initialPb.valBestScore,
    bestRound: initialPb.valBestRound,
    bestHsRate: initialPb.valBestHsRate,
    sessionTotalKillsBase: initialPb.valTotalKills,

    player: {
      x: 7.5,
      y: 13.5,
      angle: -Math.PI / 2,
      pitch: 0,
      jumpZ: 0,
      jumpVel: 0,
      hp: 100,
      shield: 50,
      isMoving: false,
      isWalking: false,
      walkBob: 0,
      footstepCd: 0,
      dashTimer: 0,
      dashDx: 0,
      dashDy: 0,
      dashCd: 0,
      flashCharges: 2,
      flashCd: 0,
      flashScreenGlint: 0,
      damageFlash: 0,
      damageAngle: 0,
      screenPunch: 0,
    },

    weapon: {
      active: 'vandal' as WeaponId,
      inventory: createInitialAmmo(),
      fireCd: 0,
      reloading: false,
      reloadTimer: 0,
      reloadDuration: 1.7,
      equipTimer: 0,
      scoped: false,
      currentFovScale: BASE_FOV,
      recoilVisual: 0,
      recoilBloom: 0,
      recoilClimbPx: 0,
      muzzleFlash: 0,
      triggerHeld: false,
      semiLocked: false,
    },

    keys: {
      w: false,
      a: false,
      s: false,
      d: false,
      left: false,
      right: false,
      up: false,
      down: false,
      shift: false,
    },

    pointerLocked: false,
    pointerUnlockAt: 0,

    bots: createRetakeBots(1),
    rangeRespawnQueue: [] as { archIndex: number; timer: number }[],
    tracers: [] as BulletTracer[],
    decals: [] as ImpactDecal[],
    particles: [] as WorldParticle[],
    shells: [] as ShellCasing[],
    killFeed: [] as KillFeedEntry[],
    killEmblem: null as KillEmblemState | null,
    hitmarkerTimer: 0,
    hitmarkerType: 'body' as 'body' | 'head',
    nextFeedId: 1,
    hudSyncAccum: 0,
  });

  const playSfx = useCallback((cue: Cue) => {
    if (soundEnabledRef.current) {
      play(cue);
    }
  }, []);

  const syncHudNow = useCallback(() => {
    const e = engineRef.current;
    const wSpec = WEAPONS[e.weapon.active];
    const wInv = e.weapon.inventory[e.weapon.active];
    const aliveCount = e.bots.reduce((acc, b) => acc + (b.alive ? 1 : 0), 0);
    setHud({
      mode: e.mode,
      status: e.status,
      round: e.round,
      enemiesAlive: aliveCount,
      totalEnemies: e.bots.length,
      rangeTime: e.rangeTime,
      hp: Math.max(0, Math.ceil(e.player.hp)),
      shield: Math.max(0, Math.ceil(e.player.shield)),
      creds: e.creds,
      kills: e.kills,
      headshots: e.headshots,
      shotsFired: e.shotsFired,
      shotsHit: e.shotsHit,
      score: e.score,
      weapon: e.weapon.active,
      ammo: wInv.ammo,
      maxAmmo: wSpec.magSize,
      reserve: wInv.reserve,
      reloading: e.weapon.reloading,
      reloadPct: e.weapon.reloading
        ? clamp(1 - e.weapon.reloadTimer / Math.max(0.1, e.weapon.reloadDuration), 0, 1)
        : 0,
      scoped: e.weapon.scoped,
      flashCharges: e.player.flashCharges,
      flashCd: e.player.flashCd,
      dashCd: e.player.dashCd,
      pointerLocked: e.pointerLocked,
      bestScore: e.bestScore,
      bestRound: e.bestRound,
      bestHsRate: e.bestHsRate,
    });
  }, []);

  const persistBest = useCallback(() => {
    const e = engineRef.current;
    const hsRate = e.kills > 0 ? Math.round((e.headshots / e.kills) * 100) : 0;
    const saved = saveCyberPersonalBest({
      valBestScore: e.score,
      valBestHsRate: hsRate,
      valBestRound: e.mode === 'retake' ? e.round : 0,
      valTotalKills: e.sessionTotalKillsBase + e.kills,
    });
    e.bestScore = saved.valBestScore;
    e.bestRound = saved.valBestRound;
    e.bestHsRate = saved.valBestHsRate;
  }, []);

  const resetPlayerForRound = useCallback(
    (keepStats: boolean, mode: GameMode, nextRound: number) => {
      const e = engineRef.current;
      e.mode = mode;
      e.status = 'playing';
      e.round = nextRound;
      e.roundTransitionTimer = 0;
      e.roundKills = 0;

      if (!keepStats) {
        e.kills = 0;
        e.headshots = 0;
        e.shotsFired = 0;
        e.shotsHit = 0;
        e.score = 0;
        e.creds = 800;
        e.rangeTime = RANGE_DURATION;
        e.killFeed = [];
        e.sessionTotalKillsBase = loadCyberPersonalBest().valTotalKills;
      }

      e.player.x = 7.5;
      e.player.y = 13.5;
      e.player.angle = -Math.PI / 2;
      e.player.pitch = 0;
      e.player.jumpZ = 0;
      e.player.jumpVel = 0;
      e.player.hp = 100;
      e.player.shield = 50;
      e.player.dashTimer = 0;
      e.player.dashCd = 0;
      e.player.flashCharges = 2;
      e.player.flashCd = 0;
      e.player.flashScreenGlint = 0;
      e.player.damageFlash = 0;
      e.player.screenPunch = 0;

      e.weapon.inventory = createInitialAmmo();
      e.weapon.reloading = false;
      e.weapon.reloadTimer = 0;
      e.weapon.fireCd = 0;
      e.weapon.equipTimer = 0.22;
      e.weapon.scoped = false;
      e.weapon.currentFovScale = BASE_FOV;
      e.weapon.recoilVisual = 0;
      e.weapon.recoilBloom = 0;
      e.weapon.recoilClimbPx = 0;
      e.weapon.muzzleFlash = 0;
      e.weapon.triggerHeld = false;
      e.weapon.semiLocked = false;

      e.bots = mode === 'retake' ? createRetakeBots(nextRound) : createRangeBots();
      e.rangeRespawnQueue = [];
      e.tracers = [];
      e.decals = [];
      e.particles = [];
      e.shells = [];
      e.killEmblem = null;
      e.hitmarkerTimer = 0;

      syncHudNow();
    },
    [syncHudNow],
  );

  const switchWeapon = useCallback(
    (id: WeaponId) => {
      const e = engineRef.current;
      if (e.status !== 'playing') return;
      if (e.weapon.active === id) return;
      e.weapon.active = id;
      e.weapon.reloading = false;
      e.weapon.reloadTimer = 0;
      e.weapon.scoped = false;
      e.weapon.equipTimer = 0.24;
      e.weapon.recoilBloom = 0;
      e.weapon.recoilClimbPx = 0;
      e.weapon.semiLocked = false;
      playSfx('click');
      syncHudNow();
    },
    [playSfx, syncHudNow],
  );

  const startReload = useCallback(() => {
    const e = engineRef.current;
    if (e.status !== 'playing' || e.weapon.reloading) return;
    const spec = WEAPONS[e.weapon.active];
    const inv = e.weapon.inventory[e.weapon.active];
    if (inv.ammo >= spec.magSize || inv.reserve <= 0) return;
    e.weapon.reloading = true;
    e.weapon.reloadDuration = spec.reloadTime;
    e.weapon.reloadTimer = spec.reloadTime;
    e.weapon.scoped = false;
    playSfx('cyber_reload');
    syncHudNow();
  }, [playSfx, syncHudNow]);

  const castFlashbang = useCallback(() => {
    const e = engineRef.current;
    if (e.status !== 'playing') return;
    if (e.player.flashCharges <= 0 || e.player.flashCd > 0) {
      playSfx('error');
      return;
    }
    e.player.flashCharges = Math.max(0, e.player.flashCharges - 1);
    e.player.flashCd = e.mode === 'range' ? 6.0 : 4.5;
    e.player.flashScreenGlint = 0.35;
    playSfx('cyber_dash');
    playSfx('pop');

    const px = e.player.x;
    const py = e.player.y;
    const dirX = Math.cos(e.player.angle);
    const dirY = Math.sin(e.player.angle);

    // Spawn golden flash particles right ahead of player
    for (let i = 0; i < 12; i++) {
      const a = e.player.angle + (Math.random() - 0.5) * 0.9;
      const spd = 1.6 + Math.random() * 2.5;
      e.particles.push({
        x: px + dirX * 1.2,
        y: py + dirY * 1.2,
        z: 0.1 + (Math.random() - 0.5) * 0.25,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        vz: (Math.random() - 0.3) * 0.9,
        color: i % 2 === 0 ? '#fef08a' : '#ffffff',
        size: 5,
        life: 0.45,
        maxLife: 0.45,
      });
    }

    // Blind every visible alive bot in front cone (~78 deg) with clear LOS
    for (const bot of e.bots) {
      if (!bot.alive) continue;
      const dx = bot.x - px;
      const dy = bot.y - py;
      const dist = Math.hypot(dx, dy);
      if (dist > 14) continue;
      const dot = (dx * dirX + dy * dirY) / Math.max(0.001, dist);
      if (dot > 0.22 && hasLineOfSight(px, py, bot.x, bot.y)) {
        bot.blindTimer = 2.6;
        bot.aimTimer = 1.1;
      }
    }
    syncHudNow();
  }, [playSfx, syncHudNow]);

  const castDash = useCallback(() => {
    const e = engineRef.current;
    if (e.status !== 'playing') return;
    if (e.player.dashCd > 0) {
      playSfx('error');
      return;
    }
    const { keys, player } = e;
    const fwdX = Math.cos(player.angle);
    const fwdY = Math.sin(player.angle);
    const rightX = -fwdY;
    const rightY = fwdX;

    let mx = 0;
    let my = 0;
    if (keys.w) {
      mx += fwdX;
      my += fwdY;
    }
    if (keys.s) {
      mx -= fwdX;
      my -= fwdY;
    }
    if (keys.d) {
      mx += rightX;
      my += rightY;
    }
    if (keys.a) {
      mx -= rightX;
      my -= rightY;
    }
    const len = Math.hypot(mx, my);
    if (len < 0.01) {
      mx = fwdX;
      my = fwdY;
    } else {
      mx /= len;
      my /= len;
    }

    player.dashDx = mx;
    player.dashDy = my;
    player.dashTimer = 0.22;
    player.dashCd = 7.0;
    e.weapon.scoped = false;
    playSfx('cyber_dash');
    syncHudNow();
  }, [playSfx, syncHudNow]);

  const fireShot = useCallback(() => {
    const e = engineRef.current;
    if (e.status !== 'playing') return;
    if (e.weapon.reloading || e.weapon.fireCd > 0 || e.weapon.equipTimer > 0.06) return;

    const spec = WEAPONS[e.weapon.active];
    const inv = e.weapon.inventory[e.weapon.active];
    if (inv.ammo <= 0) {
      if (inv.reserve > 0) {
        startReload();
      } else {
        playSfx('error');
      }
      return;
    }

    inv.ammo -= 1;
    e.shotsFired += 1;
    e.weapon.fireCd = spec.fireInterval;
    e.weapon.muzzleFlash = 0.065;
    e.weapon.recoilVisual = spec.recoilKick;

    // Play weapon audio
    if (spec.id === 'operator') {
      playSfx('cyber_sniper');
    } else {
      playSfx('cyber_shot');
    }

    // Eject brass shell casing
    e.shells.push({
      x: CANVAS_W * 0.66,
      y: CANVAS_H * 0.72,
      vx: 160 + Math.random() * 110,
      vy: -(160 + Math.random() * 110),
      rot: Math.random() * Math.PI,
      vrot: 10 + Math.random() * 10,
      life: 0.65,
    });

    // Compute tactical accuracy spread (counter-strafing / Shift-walk / Sniper ADS reward!)
    const p = e.player;
    const isScopedOp = spec.id === 'operator' && e.weapon.scoped;
    let spreadRad = isScopedOp ? 0.0006 : spec.baseSpread;
    if (p.isMoving) {
      spreadRad += p.isWalking ? 0.004 : spec.moveSpread;
    }
    if (p.jumpZ > 0.02) {
      spreadRad += 0.065;
    }
    if (e.weapon.scoped && spec.id !== 'operator') {
      spreadRad *= 0.65;
    }
    spreadRad += e.weapon.recoilBloom;

    const spreadOffset = (Math.random() - 0.5) * 2 * spreadRad;
    const shotAngle = p.angle + spreadOffset;
    const shotDirX = Math.cos(shotAngle);
    const shotDirY = Math.sin(shotAngle);

    // Apply recoil climb AFTER computing current shot so first bullet is dead accurate!
    const currentClimbPx = e.weapon.recoilClimbPx;
    e.weapon.recoilBloom = Math.min(0.036, e.weapon.recoilBloom + (spec.id === 'vandal' ? 0.006 : 0.012));
    e.weapon.recoilClimbPx = Math.min(24, e.weapon.recoilClimbPx + spec.recoilClimb);

    // Unscope Operator right after shot (bolt-action feel!)
    if (spec.id === 'operator' && e.weapon.scoped) {
      e.weapon.scoped = false;
    }

    // Step 1: Cast exact DDA wall ray FIRST (impossible to shoot through walls!)
    const wallHit = castDdaRay(p.x, p.y, shotDirX, shotDirY);
    const wallPerpDist = wallHit.rawDist * Math.cos(shotAngle - p.angle);

    // Step 2: Project every alive bot strictly closer than wallPerpDist into camera space
    const dirX = Math.cos(p.angle);
    const dirY = Math.sin(p.angle);
    const fovScale = e.weapon.currentFovScale;
    const planeX = -dirY * fovScale;
    const planeY = dirX * fovScale;
    const invDet = 1 / (planeX * dirY - dirX * planeY);
    const zoomMul = BASE_FOV / fovScale;
    const horizonY = CANVAS_H / 2 + p.pitch;

    const shotScreenX = CANVAS_W / 2 + (Math.tan(spreadOffset) / fovScale) * (CANVAS_W / 2);
    const shotScreenY = CANVAS_H / 2 - currentClimbPx;

    let hitBot: BotAgent | null = null;
    let hitIsHead = false;
    let bestDepth = wallPerpDist;
    let hitWorldX = wallHit.hitX;
    let hitWorldY = wallHit.hitY;

    for (const bot of e.bots) {
      if (!bot.alive) continue;
      const sx = bot.x - p.x;
      const sy = bot.y - p.y;
      const transformX = invDet * (dirY * sx - dirX * sy);
      const transformY = invDet * (-planeY * sx + planeX * sy);

      if (transformY <= 0.16 || transformY >= bestDepth) continue;

      // Also check exact wall occlusion along the shot ray depth
      const screenX = (CANVAS_W / 2) * (1 + transformX / transformY);
      const projWallH = (CANVAS_H * 0.96 * zoomMul) / transformY;
      const jumpShift = p.jumpZ * 0.48 * projWallH;
      const botFloorY = horizonY + 0.56 * projWallH + jumpShift;
      const botHeight = 0.64 * projWallH;
      const botWidth = botHeight * 0.56;
      const botTop = botFloorY - botHeight;

      const dxScreen = Math.abs(shotScreenX - screenX);

      // Head hitbox: top 0%..26% of agent height
      const headTop = botTop - botHeight * 0.03;
      const headBottom = botTop + botHeight * 0.26;
      const headHalfW = Math.max(7, botWidth * 0.36);

      // Body hitbox: 26%..96% of agent height
      const bodyBottom = botTop + botHeight * 0.96;
      const bodyHalfW = Math.max(10, botWidth * 0.48);

      const inHead = shotScreenY >= headTop && shotScreenY <= headBottom && dxScreen <= headHalfW;
      const inBody =
        !inHead && shotScreenY > headBottom && shotScreenY <= bodyBottom && dxScreen <= bodyHalfW;

      if (inHead || inBody) {
        // Verify exact line-of-sight to the bot hit depth so peeking corners stay fair
        const botRayDist = Math.hypot(sx, sy);
        if (wallHit.rawDist >= botRayDist - 0.22) {
          bestDepth = transformY;
          hitBot = bot;
          hitIsHead = inHead;
          hitWorldX = bot.x;
          hitWorldY = bot.y;
        }
      }
    }

    // Spawn golden tracer from player to exact 3D hit point
    const targetDepth = Math.max(0.25, hitBot ? bestDepth : wallPerpDist);
    const impactLineH = (CANVAS_H * 0.96 * zoomMul) / targetDepth;
    const hitZBias = clamp(-(p.pitch + currentClimbPx) / impactLineH - p.jumpZ * 0.48, -0.42, 0.52);

    e.tracers.push({
      x1: p.x + dirX * 0.35 + planeX * 0.22,
      y1: p.y + dirY * 0.35 + planeY * 0.22,
      x2: hitWorldX,
      y2: hitWorldY,
      z2: hitZBias,
      fromBot: false,
      life: 0.09,
      maxLife: 0.09,
      color: spec.id === 'operator' ? '#fb7185' : '#fde047',
    });

    if (hitBot) {
      e.shotsHit += 1;
      const dmg = hitIsHead ? spec.headDmg : spec.bodyDmg;
      hitBot.hp -= dmg;
      hitBot.hitFlash = 0.14;
      e.hitmarkerTimer = hitIsHead ? 0.22 : 0.15;
      e.hitmarkerType = hitIsHead ? 'head' : 'body';

      // Spawn hit sparks in 3D space
      const sparkCount = hitIsHead ? 14 : 7;
      for (let i = 0; i < sparkCount; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 0.8 + Math.random() * 2.4;
        e.particles.push({
          x: hitBot.x,
          y: hitBot.y,
          z: hitIsHead ? 0.32 : 0.06,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          vz: 0.4 + Math.random() * 1.4,
          color: hitIsHead ? (i % 2 === 0 ? '#fde047' : '#ff4655') : '#f8fafc',
          size: hitIsHead ? 4.5 : 3,
          life: 0.38,
          maxLife: 0.38,
        });
      }

      if (hitIsHead) {
        playSfx('cyber_headshot');
      } else {
        playSfx('cyber_hitmarker');
      }

      if (hitBot.hp <= 0) {
        hitBot.hp = 0;
        hitBot.alive = false;
        hitBot.deathTimer = 0.45;
        e.kills += 1;
        e.roundKills += 1;
        if (hitIsHead) e.headshots += 1;
        e.creds += hitIsHead ? 400 : 300;
        e.score += hitIsHead ? 200 : 120;

        e.killFeed.unshift({
          id: e.nextFeedId++,
          killer: playerNameRef.current,
          weapon: spec.name,
          victim: hitBot.name,
          headshot: hitIsHead,
          ttl: 4.5,
        });
        if (e.killFeed.length > 4) e.killFeed.pop();

        const streakIdx = Math.min(5, e.roundKills);
        const aliveLeft = e.bots.reduce((acc, b) => acc + (b.alive ? 1 : 0), 0);
        const label =
          e.mode === 'retake' && aliveLeft === 0
            ? 'ACE!!'
            : (STREAK_LABELS[streakIdx] ?? `${e.roundKills} KILL STREAK`);
        e.killEmblem = {
          title: label,
          victim: hitBot.name,
          streak: streakIdx,
          headshot: hitIsHead,
          timer: 2.2,
          maxTimer: 2.2,
        };
        playSfx('cyber_kill_streak');

        if (e.mode === 'retake' && aliveLeft === 0) {
          e.status = 'round_won';
          e.creds += 1200;
          e.score += 350;
          e.roundTransitionTimer = 3.2;
          playSfx('cyber_victory');
        } else if (e.mode === 'range') {
          const archIndex = AGENT_ARCHETYPES.findIndex((a) => a.name === hitBot.name);
          e.rangeRespawnQueue.push({ archIndex: archIndex >= 0 ? archIndex : 0, timer: 0.45 });
        }

        persistBest();
      }
    } else {
      // Wall hit — spawn 3D bullet-hole decal at exact aim spot + wall sparks!
      e.decals.push({
        x: wallHit.hitX - shotDirX * 0.04,
        y: wallHit.hitY - shotDirY * 0.04,
        zBias: hitZBias,
        life: 6.0,
      });
      if (e.decals.length > 18) e.decals.shift();

      for (let i = 0; i < 6; i++) {
        const ang = shotAngle + Math.PI + (Math.random() - 0.5) * 1.6;
        const spd = 0.7 + Math.random() * 1.8;
        e.particles.push({
          x: wallHit.hitX - shotDirX * 0.06,
          y: wallHit.hitY - shotDirY * 0.06,
          z: -hitZBias,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          vz: 0.3 + Math.random() * 0.9,
          color: i % 2 === 0 ? '#fbbf24' : '#e2e8f0',
          size: 3,
          life: 0.26,
          maxLife: 0.26,
        });
      }
    }

    if (inv.ammo === 0 && inv.reserve > 0) {
      // Auto-trigger smooth reload after brief beat on empty mag
      startReload();
    } else {
      syncHudNow();
    }
  }, [persistBest, playSfx, startReload, syncHudNow]);

  // Pointer Lock state listener
  useEffect(() => {
    const canvasEl = canvasRef.current;
    const onPointerLockChange = () => {
      const locked = Boolean(canvasEl) && document.pointerLockElement === canvasEl;
      const e = engineRef.current;
      if (e.pointerLocked && !locked) {
        e.pointerUnlockAt = performance.now();
      }
      e.pointerLocked = locked;
      syncHudNow();
    };
    document.addEventListener('pointerlockchange', onPointerLockChange);
    return () => {
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      if (canvasEl && document.pointerLockElement === canvasEl) {
        try {
          document.exitPointerLock?.();
        } catch {
          // Ignore exit error
        }
      }
    };
  }, [syncHudNow]);

  // Keyboard & Window Blur Controls (IME-safe via e.code + e.key fallback!)
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (isTypingTarget(ev.target)) return;
      const e = engineRef.current;

      // Never let Esc escape-close CyberNet PC while Pointer Locked or right after unlocking!
      if (ev.key === 'Escape') {
        if (
          document.pointerLockElement === canvasRef.current ||
          performance.now() - e.pointerUnlockAt < 300
        ) {
          ev.stopPropagation();
        }
        return;
      }

      const code = ev.code;
      const k = ev.key.toLowerCase();

      if (code === 'KeyW' || k === 'w') e.keys.w = true;
      if (code === 'KeyA' || k === 'a') e.keys.a = true;
      if (code === 'KeyS' || k === 's') e.keys.s = true;
      if (code === 'KeyD' || k === 'd') e.keys.d = true;
      if (code === 'ShiftLeft' || code === 'ShiftRight' || ev.key === 'Shift') e.keys.shift = true;

      if (code === 'ArrowLeft') {
        ev.preventDefault();
        e.keys.left = true;
      }
      if (code === 'ArrowRight') {
        ev.preventDefault();
        e.keys.right = true;
      }
      if (code === 'ArrowUp') {
        ev.preventDefault();
        e.keys.up = true;
      }
      if (code === 'ArrowDown') {
        ev.preventDefault();
        e.keys.down = true;
      }

      if (code === 'Space') {
        ev.preventDefault();
        if (e.status === 'playing' && e.player.jumpZ <= 0.001) {
          e.player.jumpVel = 2.85;
        }
      }

      if (ev.repeat) return;

      if (code === 'KeyR' || k === 'r') startReload();
      if (code === 'Digit1' || k === '1') switchWeapon('vandal');
      if (code === 'Digit2' || k === '2') switchWeapon('operator');
      if (code === 'Digit3' || k === '3') switchWeapon('sheriff');
      if (code === 'KeyC' || k === 'c') castFlashbang();
      if (code === 'KeyE' || k === 'e') castDash();
    };

    const onKeyUp = (ev: KeyboardEvent) => {
      const e = engineRef.current;
      const code = ev.code;
      const k = ev.key.toLowerCase();
      if (code === 'KeyW' || k === 'w') e.keys.w = false;
      if (code === 'KeyA' || k === 'a') e.keys.a = false;
      if (code === 'KeyS' || k === 's') e.keys.s = false;
      if (code === 'KeyD' || k === 'd') e.keys.d = false;
      if (code === 'ShiftLeft' || code === 'ShiftRight' || ev.key === 'Shift') e.keys.shift = false;
      if (code === 'ArrowLeft') e.keys.left = false;
      if (code === 'ArrowRight') e.keys.right = false;
      if (code === 'ArrowUp') e.keys.up = false;
      if (code === 'ArrowDown') e.keys.down = false;
    };

    const onMouseUpGlobal = () => {
      const e = engineRef.current;
      e.weapon.triggerHeld = false;
      e.weapon.semiLocked = false;
    };

    const onBlur = () => {
      const e = engineRef.current;
      e.keys.w = false;
      e.keys.a = false;
      e.keys.s = false;
      e.keys.d = false;
      e.keys.left = false;
      e.keys.right = false;
      e.keys.up = false;
      e.keys.down = false;
      e.keys.shift = false;
      e.weapon.triggerHeld = false;
      e.weapon.semiLocked = false;
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mouseup', onMouseUpGlobal);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mouseup', onMouseUpGlobal);
      window.removeEventListener('blur', onBlur);
    };
  }, [castDash, castFlashbang, startReload, switchWeapon]);

  // Mouse handlers (True Pointer Lock 1:1 look + clean drag-aim fallback, ZERO broken hover-spin!)
  const handleCanvasMouseDown = useCallback(
    (ev: React.MouseEvent<HTMLCanvasElement>) => {
      const e = engineRef.current;
      if (e.status !== 'playing') return;

      if (ev.button === 2) {
        // Right-click: Toggle ADS / Tactical Sniper Scope
        ev.preventDefault();
        if (!e.weapon.reloading) {
          e.weapon.scoped = !e.weapon.scoped;
          playSfx('click');
          syncHudNow();
        }
        return;
      }

      if (ev.button === 0) {
        e.weapon.triggerHeld = true;
        // Request pointer lock cleanly if unlocked (gracefully ignored in headless/restricted browsers)
        const canvas = canvasRef.current;
        if (canvas && document.pointerLockElement !== canvas) {
          try {
            const res = canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
            if (res && typeof res.catch === 'function') {
              res.catch(() => {});
            }
          } catch {
            // Pointer lock optional
          }
        }
        fireShot();
        if (!WEAPONS[e.weapon.active].auto) {
          e.weapon.semiLocked = true;
        }
      }
    },
    [fireShot, playSfx, syncHudNow],
  );

  const handleCanvasMouseMove = useCallback((ev: React.MouseEvent<HTMLCanvasElement>) => {
    const e = engineRef.current;
    if (e.status !== 'playing') return;
    const locked = document.pointerLockElement === canvasRef.current;
    const dragAim = !locked && (ev.buttons & 1) === 1;
    if (!locked && !dragAim) return;

    const sens = sensitivityRef.current * (e.weapon.scoped ? 0.52 : 1.0);
    const yawRate = 0.0026 * sens;
    const pitchRate = 0.32 * sens;

    e.player.angle += ev.movementX * yawRate;
    e.player.pitch = clamp(e.player.pitch - ev.movementY * pitchRate, -48, 48);
  }, []);

  // ============================================================================
  // 60 FPS DDA RAYCASTING & SIMULATION LOOP
  // ============================================================================
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const wallTextures = getWallTextures();
    const agentSprites = getAgentSprites();
    const zBuffer = new Float32Array(NUM_RAYS);

    let animId = 0;
    let lastTime = performance.now();

    const tryMoveEntity = (
      entity: { x: number; y: number },
      dx: number,
      dy: number,
      radius: number,
    ): boolean => {
      let moved = false;
      const nx = entity.x + dx;
      if (!isCircleBlocked(nx, entity.y, radius)) {
        entity.x = nx;
        moved = true;
      }
      const ny = entity.y + dy;
      if (!isCircleBlocked(entity.x, ny, radius)) {
        entity.y = ny;
        moved = true;
      }
      return moved;
    };

    const drawWeaponViewmodel = (
      g: CanvasRenderingContext2D,
      weaponId: WeaponId,
      bobX: number,
      bobY: number,
      recoil: number,
      reloadOffset: number,
      equipOffset: number,
      muzzleFlash: number,
    ) => {
      const baseX = CANVAS_W - 235 + bobX + recoil * 0.45;
      const baseY = CANVAS_H - 148 + bobY + recoil * 1.15 + reloadOffset * 115 + equipOffset * 130;

      g.save();
      g.translate(baseX, baseY);
      if (reloadOffset > 0.02) {
        g.rotate(-reloadOffset * 0.28);
      }

      if (weaponId === 'vandal') {
        // --- [1] VANDAL — Prime Obsidian & Gold ---
        // Left gloved support hand
        g.fillStyle = '#1e293b';
        g.beginPath();
        g.roundRect(14, 74, 48, 34, 8);
        g.fill();
        g.fillStyle = '#334155';
        g.fillRect(20, 78, 34, 8);

        // Barrel shroud & vented compensator
        g.fillStyle = '#0f172a';
        g.fillRect(-52, 34, 62, 16);
        g.fillStyle = '#334155';
        g.fillRect(-48, 36, 54, 4);
        g.fillStyle = '#f59e0b';
        g.fillRect(-44, 43, 36, 3);
        // Muzzle brake slots
        g.fillStyle = '#020617';
        g.fillRect(-56, 35, 8, 14);
        g.fillStyle = '#475569';
        g.fillRect(-55, 37, 2, 10);

        // Main angular obsidian receiver
        g.fillStyle = '#0b1120';
        g.beginPath();
        g.moveTo(4, 24);
        g.lineTo(188, 32);
        g.lineTo(205, 86);
        g.lineTo(8, 76);
        g.closePath();
        g.fill();

        // Top receiver metallic bevel
        g.fillStyle = '#1e293b';
        g.beginPath();
        g.moveTo(8, 25);
        g.lineTo(184, 33);
        g.lineTo(180, 46);
        g.lineTo(10, 40);
        g.closePath();
        g.fill();

        // Prime Gold energy side rails
        g.fillStyle = '#f59e0b';
        g.beginPath();
        g.moveTo(18, 42);
        g.lineTo(164, 49);
        g.lineTo(160, 57);
        g.lineTo(18, 51);
        g.closePath();
        g.fill();
        g.fillStyle = '#fde047';
        g.fillRect(26, 45, 118, 3);

        // Glowing cyan Prime core energy crystal
        g.fillStyle = '#38bdf8';
        g.fillRect(72, 55, 42, 6);
        g.fillStyle = '#e0f2fe';
        g.fillRect(78, 56.5, 30, 3);

        // Angled holographic reflex optic sight
        g.fillStyle = '#111827';
        g.fillRect(76, 4, 52, 24);
        g.fillStyle = '#0f172a';
        g.fillRect(82, 8, 40, 14);
        g.strokeStyle = '#f59e0b';
        g.lineWidth = 1.5;
        g.strokeRect(76, 4, 52, 24);
        g.fillStyle = '#22d3ee';
        g.beginPath();
        g.arc(102, 15, 2.6, 0, Math.PI * 2);
        g.fill();

        // Curved magazine & tactical grip
        g.fillStyle = '#1e293b';
        g.fillRect(58, 74, 24, 44);
        g.fillStyle = '#f59e0b';
        g.fillRect(62, 82, 4, 28);

        // Right gloved trigger hand
        g.fillStyle = '#0f172a';
        g.beginPath();
        g.roundRect(128, 76, 54, 52, 10);
        g.fill();
        g.fillStyle = '#38bdf8';
        g.fillRect(136, 86, 22, 4);

        // Starburst muzzle flash
        if (muzzleFlash > 0) {
          drawMuzzleFlash(g, -62, 42, 34, '#fde047', '#f97316');
        }
      } else if (weaponId === 'operator') {
        // --- [2] OPERATOR — Crimson Ion Heavy Sniper ---
        // Extra-long fluted sniper barrel
        g.fillStyle = '#18181b';
        g.fillRect(-118, 38, 128, 14);
        g.fillStyle = '#3f3f46';
        g.fillRect(-114, 40, 120, 4);
        // Heavy slotted sniper muzzle brake
        g.fillStyle = '#09090b';
        g.fillRect(-130, 34, 18, 22);
        g.fillStyle = '#f43f5e';
        g.fillRect(-126, 43, 10, 4);

        // Heavy crimson-charcoal carbon body
        g.fillStyle = '#18181b';
        g.beginPath();
        g.moveTo(-4, 28);
        g.lineTo(196, 36);
        g.lineTo(212, 92);
        g.lineTo(-2, 78);
        g.closePath();
        g.fill();

        // Crimson Ion armor plates
        g.fillStyle = '#be123c';
        g.beginPath();
        g.moveTo(8, 36);
        g.lineTo(176, 44);
        g.lineTo(170, 62);
        g.lineTo(8, 56);
        g.closePath();
        g.fill();

        // Glowing rose-cyan energy conduit
        g.fillStyle = '#fb7185';
        g.fillRect(24, 48, 128, 5);
        g.fillStyle = '#ffe4e6';
        g.fillRect(36, 49.5, 96, 2);

        // Elevated Sniper Optic Scope + Mounting Rings
        g.fillStyle = '#27272a';
        g.fillRect(58, 18, 10, 16);
        g.fillRect(118, 20, 10, 16);
        g.fillStyle = '#09090b';
        g.beginPath();
        g.roundRect(22, -4, 134, 26, 8);
        g.fill();
        g.fillStyle = '#f43f5e';
        g.fillRect(26, 2, 124, 3);
        // Scope rear cyan lens sheen
        g.fillStyle = '#38bdf8';
        g.beginPath();
        g.ellipse(152, 9, 5, 10, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#bae6fd';
        g.beginPath();
        g.ellipse(151, 7, 2, 5, 0, 0, Math.PI * 2);
        g.fill();

        // Support hand & bolt knob
        g.fillStyle = '#27272a';
        g.beginPath();
        g.roundRect(12, 72, 46, 32, 8);
        g.fill();
        g.fillStyle = '#94a3b8';
        g.beginPath();
        g.arc(146, 60, 7, 0, Math.PI * 2);
        g.fill();

        if (muzzleFlash > 0) {
          drawMuzzleFlash(g, -134, 45, 48, '#fda4af', '#f43f5e');
        }
      } else {
        // --- [3] SHERIFF — Reaver Silver Revolver ---
        g.translate(36, 12);
        // Heavy machined brushed-silver barrel slab
        g.fillStyle = '#94a3b8';
        g.beginPath();
        g.moveTo(-22, 16);
        g.lineTo(106, 22);
        g.lineTo(102, 50);
        g.lineTo(-20, 44);
        g.closePath();
        g.fill();

        // Top silver highlight + Reaver dark vent cutouts
        g.fillStyle = '#e2e8f0';
        g.fillRect(-18, 18, 120, 5);
        g.fillStyle = '#1e293b';
        g.fillRect(-4, 27, 16, 6);
        g.fillRect(18, 28, 16, 6);
        g.fillRect(40, 29, 16, 6);

        // Glowing Reaver violet accent groove
        g.fillStyle = '#a78bfa';
        g.fillRect(-14, 38, 86, 3);

        // Fluted revolving 6-shot cylinder
        g.fillStyle = '#475569';
        g.beginPath();
        g.roundRect(62, 26, 42, 34, 6);
        g.fill();
        g.fillStyle = '#cbd5e1';
        g.fillRect(66, 30, 34, 5);
        g.fillStyle = '#1e293b';
        g.fillRect(66, 40, 34, 5);
        g.fillStyle = '#cbd5e1';
        g.fillRect(66, 49, 34, 5);

        // Dark tactical revolver grip + gloved hand
        g.fillStyle = '#0f172a';
        g.beginPath();
        g.moveTo(92, 54);
        g.lineTo(132, 58);
        g.lineTo(148, 126);
        g.lineTo(98, 122);
        g.closePath();
        g.fill();
        g.fillStyle = '#334155';
        g.beginPath();
        g.roundRect(88, 62, 52, 46, 10);
        g.fill();
        g.fillStyle = '#a78bfa';
        g.fillRect(96, 72, 18, 4);

        if (muzzleFlash > 0) {
          drawMuzzleFlash(g, -30, 30, 30, '#e9d5ff', '#f59e0b');
        }
      }

      g.restore();
    };

    const drawMuzzleFlash = (
      g: CanvasRenderingContext2D,
      cx: number,
      cy: number,
      radius: number,
      innerColor: string,
      outerColor: string,
    ) => {
      g.save();
      g.translate(cx, cy);
      // 8-point starburst outer flash
      g.fillStyle = outerColor;
      g.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        const r = i % 2 === 0 ? radius : radius * 0.36;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.fill();

      // Bright core
      g.fillStyle = innerColor;
      g.beginPath();
      g.arc(0, 0, radius * 0.38, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(0, 0, radius * 0.18, 0, Math.PI * 2);
      g.fill();
      g.restore();
    };

    const drawOperatorScopeOverlay = (g: CanvasRenderingContext2D, settled: boolean, rangeMeters: number) => {
      const cx = CANVAS_W / 2;
      const cy = CANVAS_H / 2;
      const radius = CANVAS_H * 0.45;

      // Crisp black optical aperture mask outside lens
      g.save();
      g.fillStyle = '#05070d';
      g.beginPath();
      g.rect(0, 0, CANVAS_W, CANVAS_H);
      g.arc(cx, cy, radius, 0, Math.PI * 2, true);
      g.fill();

      // Inner lens subtle red-navy optical vignette
      const vig = g.createRadialGradient(cx, cy, radius * 0.68, cx, cy, radius);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(0.86, 'rgba(15, 23, 42, 0.35)');
      vig.addColorStop(1, 'rgba(244, 63, 94, 0.45)');
      g.fillStyle = vig;
      g.beginPath();
      g.arc(cx, cy, radius, 0, Math.PI * 2);
      g.fill();

      // Scope metallic rim ring
      g.strokeStyle = '#1e293b';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(cx, cy, radius, 0, Math.PI * 2);
      g.stroke();

      // Ultra-thin tactical crosshairs + mildot ticks
      g.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(cx - radius, cy);
      g.lineTo(cx + radius, cy);
      g.moveTo(cx, cy - radius);
      g.lineTo(cx, cy + radius);
      g.stroke();

      g.strokeStyle = 'rgba(248, 250, 252, 0.55)';
      g.lineWidth = 1;
      for (const offset of [-90, -60, -30, 30, 60, 90]) {
        g.beginPath();
        g.moveTo(cx + offset, cy - 5);
        g.lineTo(cx + offset, cy + 5);
        g.moveTo(cx - 5, cy + offset);
        g.lineTo(cx + 5, cy + offset);
        g.stroke();
      }

      // Glowing Valorant center accuracy dot (pulsing bright cyan-red when settled!)
      g.fillStyle = settled ? '#ff4655' : 'rgba(255, 70, 85, 0.45)';
      g.beginPath();
      g.arc(cx, cy, settled ? 3.5 : 5, 0, Math.PI * 2);
      g.fill();
      if (settled) {
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(cx, cy, 1.5, 0, Math.PI * 2);
        g.fill();
      }

      // Rangefinder readout inside lower lens
      g.font = '700 10px monospace';
      g.fillStyle = '#38bdf8';
      g.textAlign = 'center';
      g.fillText(`OPTIC 2.4× · ${rangeMeters.toFixed(1)}M`, cx, cy + radius - 18);
      g.restore();
    };

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const e = engineRef.current;
      const { player, keys, weapon, bots } = e;
      const wSpec = WEAPONS[weapon.active];

      // ======================================================================
      // 1. UPDATE SIMULATION
      // ======================================================================
      if (e.status === 'round_won') {
        e.roundTransitionTimer -= dt;
        if (e.roundTransitionTimer <= 0) {
          resetPlayerForRound(true, 'retake', e.round + 1);
        }
      }

      if (e.status === 'playing') {
        // Range countdown timer
        if (e.mode === 'range') {
          e.rangeTime = Math.max(0, e.rangeTime - dt);
          if (e.rangeTime <= 0) {
            e.status = 'range_done';
            playSfx('cyber_victory');
            persistBest();
            syncHudNow();
          }
        }

        // Keyboard turning & vertical pitch
        const turnSpeed = (weapon.scoped ? 1.25 : 2.35) * sensitivityRef.current;
        if (keys.left) player.angle -= turnSpeed * dt;
        if (keys.right) player.angle += turnSpeed * dt;
        if (keys.up) player.pitch = clamp(player.pitch + 90 * dt, -48, 48);
        if (keys.down) player.pitch = clamp(player.pitch - 90 * dt, -48, 48);

        // Cooldowns & timers
        if (player.dashCd > 0) player.dashCd = Math.max(0, player.dashCd - dt);
        if (player.flashCd > 0) {
          player.flashCd = Math.max(0, player.flashCd - dt);
          if (e.mode === 'range' && player.flashCd === 0 && player.flashCharges < 2) {
            player.flashCharges += 1;
          }
        }
        if (player.flashScreenGlint > 0) player.flashScreenGlint = Math.max(0, player.flashScreenGlint - dt);
        if (player.damageFlash > 0) player.damageFlash = Math.max(0, player.damageFlash - dt * 1.9);
        if (player.screenPunch > 0) player.screenPunch = Math.max(0, player.screenPunch - dt * 36);
        if (weapon.fireCd > 0) weapon.fireCd = Math.max(0, weapon.fireCd - dt);
        if (weapon.equipTimer > 0) weapon.equipTimer = Math.max(0, weapon.equipTimer - dt);
        if (weapon.muzzleFlash > 0) weapon.muzzleFlash = Math.max(0, weapon.muzzleFlash - dt);

        // Reload completion
        if (weapon.reloading) {
          weapon.reloadTimer -= dt;
          if (weapon.reloadTimer <= 0) {
            const inv = weapon.inventory[weapon.active];
            const needed = wSpec.magSize - inv.ammo;
            if (e.mode === 'range') {
              inv.ammo = wSpec.magSize;
              inv.reserve = wSpec.reserveMax;
            } else {
              const take = Math.min(needed, inv.reserve);
              inv.ammo += take;
              inv.reserve -= take;
            }
            weapon.reloading = false;
            weapon.reloadTimer = 0;
            playSfx('click');
            syncHudNow();
          }
        }

        // Smooth FOV zoom interpolation
        const targetFov = weapon.scoped ? BASE_FOV / wSpec.adsZoom : BASE_FOV;
        weapon.currentFovScale += (targetFov - weapon.currentFovScale) * Math.min(1, dt * 16);

        // Recoil recovery
        weapon.recoilVisual *= Math.pow(0.001, dt);
        const bloomDecay = weapon.triggerHeld && wSpec.auto ? 0.015 : 0.14;
        weapon.recoilBloom = Math.max(0, weapon.recoilBloom - bloomDecay * dt);
        weapon.recoilClimbPx = Math.max(0, weapon.recoilClimbPx - (weapon.triggerHeld ? 16 : 68) * dt);

        // Auto-fire spray when holding trigger
        if (weapon.triggerHeld && !weapon.reloading && weapon.fireCd <= 0) {
          if (wSpec.auto || !weapon.semiLocked) {
            fireShot();
            if (!wSpec.auto) weapon.semiLocked = true;
          }
        }

        // Movement (Normalized 8-direction WASD + Silent Walk + Tailwind Dash!)
        const fwdX = Math.cos(player.angle);
        const fwdY = Math.sin(player.angle);
        const rightX = -fwdY;
        const rightY = fwdX;
        let moveX = 0;
        let moveY = 0;

        if (player.dashTimer > 0) {
          player.dashTimer = Math.max(0, player.dashTimer - dt);
          const dashSpeed = 12.2;
          tryMoveEntity(
            player,
            player.dashDx * dashSpeed * dt,
            player.dashDy * dashSpeed * dt,
            PLAYER_RADIUS,
          );
          player.isMoving = true;
          player.isWalking = false;
        } else {
          if (keys.w) {
            moveX += fwdX;
            moveY += fwdY;
          }
          if (keys.s) {
            moveX -= fwdX;
            moveY -= fwdY;
          }
          if (keys.d) {
            moveX += rightX;
            moveY += rightY;
          }
          if (keys.a) {
            moveX -= rightX;
            moveY -= rightY;
          }
          const mag = Math.hypot(moveX, moveY);
          if (mag > 0.01) {
            const walking = keys.shift || weapon.scoped;
            const speed = walking ? 2.05 : 4.15;
            const moved = tryMoveEntity(
              player,
              (moveX / mag) * speed * dt,
              (moveY / mag) * speed * dt,
              PLAYER_RADIUS,
            );
            player.isMoving = moved;
            player.isWalking = walking;
            if (moved) {
              player.walkBob += (walking ? 7.5 : 13.0) * dt;
              player.footstepCd -= dt;
              if (player.footstepCd <= 0 && !walking && player.jumpZ <= 0.01) {
                playSfx('click');
                player.footstepCd = 0.38;
              }
            }
          } else {
            player.isMoving = false;
            player.isWalking = false;
            player.walkBob *= Math.pow(0.05, dt);
          }
        }

        // Parabolic tactical jump
        if (player.jumpZ > 0 || player.jumpVel !== 0) {
          player.jumpZ += player.jumpVel * dt;
          player.jumpVel -= 9.8 * dt;
          if (player.jumpZ <= 0) {
            player.jumpZ = 0;
            player.jumpVel = 0;
          }
        }

        // Range bot respawn queue
        if (e.mode === 'range' && e.rangeRespawnQueue.length > 0) {
          for (let i = e.rangeRespawnQueue.length - 1; i >= 0; i--) {
            const item = e.rangeRespawnQueue[i];
            if (!item) continue;
            item.timer -= dt;
            if (item.timer <= 0) {
              e.rangeRespawnQueue.splice(i, 1);
              const targetBot = bots[item.archIndex];
              if (targetBot) {
                // Pick an open point away from player & other alive bots
                let bestPt = RANGE_SPAWN_POINTS[Math.floor(Math.random() * RANGE_SPAWN_POINTS.length)] ?? {
                  x: 7.5,
                  y: 4.5,
                };
                for (let tries = 0; tries < 10; tries++) {
                  const cand = RANGE_SPAWN_POINTS[Math.floor(Math.random() * RANGE_SPAWN_POINTS.length)];
                  if (!cand) continue;
                  const farFromPlayer = Math.hypot(cand.x - player.x, cand.y - player.y) > 3.8;
                  const farFromBots = bots.every(
                    (b) => !b.alive || Math.hypot(cand.x - b.x, cand.y - b.y) > 1.4,
                  );
                  if (farFromPlayer && farFromBots) {
                    bestPt = cand;
                    break;
                  }
                }
                targetBot.x = bestPt.x;
                targetBot.y = bestPt.y;
                targetBot.anchorX = bestPt.x;
                targetBot.anchorY = bestPt.y;
                targetBot.hp = 100;
                targetBot.maxHp = 100;
                targetBot.alive = true;
                targetBot.deathTimer = 0;
                targetBot.blindTimer = 0;
                targetBot.hitFlash = 0;
                targetBot.strafeDir = Math.random() < 0.5 ? 1 : -1;
              }
            }
          }
        }

        // Active Tactical Bot AI
        const strafeSpeed = e.mode === 'range' ? 1.55 : 1.15 + Math.min(0.65, (e.round - 1) * 0.22);
        for (const bot of bots) {
          if (!bot.alive) {
            if (bot.deathTimer > 0) bot.deathTimer = Math.max(0, bot.deathTimer - dt);
            continue;
          }
          if (bot.hitFlash > 0) bot.hitFlash = Math.max(0, bot.hitFlash - dt);
          if (bot.muzzleTimer > 0) bot.muzzleTimer = Math.max(0, bot.muzzleTimer - dt);

          const dxP = player.x - bot.x;
          const dyP = player.y - bot.y;
          const distToPlayer = Math.hypot(dxP, dyP) || 0.01;
          const los = distToPlayer < 14.5 && hasLineOfSight(bot.x, bot.y, player.x, player.y);
          bot.spotted = los;

          if (bot.blindTimer > 0) {
            bot.blindTimer = Math.max(0, bot.blindTimer - dt);
            // Blinded bot stumbles slowly and cannot fire
            bot.stridePhase += dt * 4;
            tryMoveEntity(
              bot,
              Math.cos(bot.stridePhase) * 0.55 * dt,
              Math.sin(bot.stridePhase) * 0.55 * dt,
              BOT_RADIUS,
            );
            continue;
          }

          // Strafe/peek around tactical anchor
          bot.strafeTimer -= dt;
          if (bot.strafeTimer <= 0) {
            bot.strafeDir *= -1;
            bot.strafeTimer = 0.9 + Math.random() * 1.25;
          }

          // Strafe perpendicular to player vector, gently pulled toward tactical anchor
          const perpX = (-dyP / distToPlayer) * bot.strafeDir;
          const perpY = (dxP / distToPlayer) * bot.strafeDir;
          const pullX = (bot.anchorX - bot.x) * 0.45;
          const pullY = (bot.anchorY - bot.y) * 0.45;
          let vx = perpX * strafeSpeed + pullX;
          let vy = perpY * strafeSpeed + pullY;

          // Keep clean separation from other alive bots and player
          for (const other of bots) {
            if (other.id === bot.id || !other.alive) continue;
            const odx = bot.x - other.x;
            const ody = bot.y - other.y;
            const od = Math.hypot(odx, ody);
            if (od > 0.001 && od < 1.15) {
              vx += (odx / od) * 1.8;
              vy += (ody / od) * 1.8;
            }
          }
          if (distToPlayer < 2.2) {
            vx -= (dxP / distToPlayer) * 1.6;
            vy -= (dyP / distToPlayer) * 1.6;
          }

          const movedBot = tryMoveEntity(bot, vx * dt, vy * dt, BOT_RADIUS);
          if (!movedBot) {
            bot.strafeDir *= -1;
          } else {
            bot.stridePhase += dt * 8.5;
          }

          // Combat telegraph + burst fire (only in Retake Site A mode!)
          if (e.mode === 'retake') {
            if (los) {
              bot.aimTimer -= dt;
              if (bot.aimTimer <= 0) {
                bot.shootCooldown -= dt;
                if (bot.shootCooldown <= 0) {
                  bot.muzzleTimer = 0.08;
                  bot.shootCooldown = Math.max(0.55, 1.05 - (e.round - 1) * 0.1) + Math.random() * 0.35;

                  // Spawn visible enemy red tracer
                  const inaccuracy = (Math.random() - 0.5) * 0.55;
                  const aimAng = Math.atan2(dyP, dxP) + inaccuracy * 0.25;
                  e.tracers.push({
                    x1: bot.x,
                    y1: bot.y,
                    x2: bot.x + Math.cos(aimAng) * distToPlayer,
                    y2: bot.y + Math.sin(aimAng) * distToPlayer,
                    z2: 0.08,
                    fromBot: true,
                    life: 0.11,
                    maxLife: 0.11,
                    color: '#ff4655',
                  });

                  // Hit probability decreases if player is dashing or strafing
                  const baseHitChance = Math.min(0.58, 0.3 + (e.round - 1) * 0.07);
                  const evadePenalty = player.dashTimer > 0 ? 0.85 : player.isMoving ? 0.32 : 0;
                  if (Math.random() < baseHitChance * (1 - evadePenalty)) {
                    const rawDmg = 13 + Math.min(8, (e.round - 1) * 2);
                    // Valorant-style shield absorbs 66% damage until depleted
                    if (player.shield > 0) {
                      const shieldAbsorb = Math.min(player.shield, Math.round(rawDmg * 0.66));
                      player.shield -= shieldAbsorb;
                      player.hp -= rawDmg - shieldAbsorb;
                    } else {
                      player.hp -= rawDmg;
                    }
                    player.damageFlash = 0.65;
                    player.damageAngle = Math.atan2(bot.y - player.y, bot.x - player.x) - player.angle;
                    player.screenPunch = 6;
                    playSfx('cyber_hitmarker');

                    if (player.hp <= 0) {
                      player.hp = 0;
                      e.status = 'round_lost';
                      weapon.scoped = false;
                      weapon.triggerHeld = false;
                      playSfx('error');
                      persistBest();
                    }
                    syncHudNow();
                  }
                }
              }
            } else {
              // Reset targeting glint telegraph smoothly when LOS broken
              bot.aimTimer = Math.min(0.68, bot.aimTimer + dt * 0.8);
            }
          }
        }
      }

      // Update transient VFX (tracers, particles, decals, shell casings, kill feed, emblem)
      for (let i = e.tracers.length - 1; i >= 0; i--) {
        const tr = e.tracers[i];
        if (!tr) continue;
        tr.life -= dt;
        if (tr.life <= 0) e.tracers.splice(i, 1);
      }
      for (let i = e.decals.length - 1; i >= 0; i--) {
        const dc = e.decals[i];
        if (!dc) continue;
        dc.life -= dt;
        if (dc.life <= 0) e.decals.splice(i, 1);
      }
      for (let i = e.particles.length - 1; i >= 0; i--) {
        const pt = e.particles[i];
        if (!pt) continue;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.z += pt.vz * dt;
        pt.vz -= 4.2 * dt;
        pt.life -= dt;
        if (pt.life <= 0) e.particles.splice(i, 1);
      }
      for (let i = e.shells.length - 1; i >= 0; i--) {
        const sh = e.shells[i];
        if (!sh) continue;
        sh.x += sh.vx * dt;
        sh.y += sh.vy * dt;
        sh.vy += 680 * dt;
        sh.rot += sh.vrot * dt;
        sh.life -= dt;
        if (sh.life <= 0) e.shells.splice(i, 1);
      }
      for (let i = e.killFeed.length - 1; i >= 0; i--) {
        const kf = e.killFeed[i];
        if (!kf) continue;
        kf.ttl -= dt;
        if (kf.ttl <= 0) e.killFeed.splice(i, 1);
      }
      if (e.killEmblem) {
        e.killEmblem.timer -= dt;
        if (e.killEmblem.timer <= 0) e.killEmblem = null;
      }
      if (e.hitmarkerTimer > 0) {
        e.hitmarkerTimer = Math.max(0, e.hitmarkerTimer - dt);
      }

      // Throttled ~10Hz HUD sync for cooldowns, reload bar & Range clock
      e.hudSyncAccum += dt;
      if (e.hudSyncAccum >= 0.1) {
        e.hudSyncAccum = 0;
        syncHudNow();
      }

      // ======================================================================
      // 2. RENDER 3D HAVEN SCENE
      // ======================================================================
      const punchY = player.screenPunch > 0 ? (Math.random() - 0.5) * player.screenPunch : 0;
      const horizonY = CANVAS_H / 2 + player.pitch + punchY;
      const dirX = Math.cos(player.angle);
      const dirY = Math.sin(player.angle);
      const fovScale = weapon.currentFovScale;
      const planeX = -dirY * fovScale;
      const planeY = dirX * fovScale;
      const zoomMul = BASE_FOV / fovScale;

      // --- 2A. Atmospheric Haven Courtyard Skybox ---
      const skyBottom = clamp(horizonY + 12, 40, CANVAS_H);
      const skyGrad = ctx.createLinearGradient(0, 0, 0, skyBottom);
      skyGrad.addColorStop(0, '#0a1e38');
      skyGrad.addColorStop(0.42, '#1c4d78');
      skyGrad.addColorStop(0.78, '#5a94b0');
      skyGrad.addColorStop(1, '#e8be8c');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, CANVAS_W, skyBottom);

      // Sun halo & parallax mountain ridge silhouettes
      const skyShift = (((-player.angle / (Math.PI * 2)) % 1) + 1) % 1;
      const sunX = ((skyShift * CANVAS_W * 2 + 260) % (CANVAS_W * 2)) - CANVAS_W * 0.4;
      const sunY = horizonY - 82;
      const sunGlow = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 110);
      sunGlow.addColorStop(0, 'rgba(255, 248, 220, 0.92)');
      sunGlow.addColorStop(0.28, 'rgba(253, 210, 145, 0.42)');
      sunGlow.addColorStop(1, 'rgba(253, 186, 116, 0)');
      ctx.fillStyle = sunGlow;
      ctx.fillRect(0, 0, CANVAS_W, skyBottom);

      // Soft Haven high clouds
      ctx.fillStyle = 'rgba(255, 245, 232, 0.22)';
      for (let ci = 0; ci < 5; ci++) {
        const cx = ((skyShift * CANVAS_W * 1.6 + ci * 240) % (CANVAS_W + 220)) - 110;
        const cy = horizonY - 125 + (ci % 3) * 26;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 78, 12, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Stylized distant Haven Bhutanese monastery mountain ridge
      ctx.fillStyle = 'rgba(32, 54, 78, 0.55)';
      ctx.beginPath();
      ctx.moveTo(0, skyBottom);
      for (let rx = 0; rx <= CANVAS_W; rx += 42) {
        const worldAng = (rx / CANVAS_W) * Math.PI * 2 + player.angle * 1.4;
        const peak = 26 + Math.sin(worldAng * 2.1) * 18 + Math.cos(worldAng * 5.3) * 10;
        ctx.lineTo(rx, horizonY - peak);
      }
      ctx.lineTo(CANVAS_W, skyBottom);
      ctx.closePath();
      ctx.fill();

      // --- 2B. Textured Depth Courtyard Floor ---
      const floorTop = Math.max(0, horizonY);
      const floorGrad = ctx.createLinearGradient(0, floorTop, 0, CANVAS_H);
      floorGrad.addColorStop(0, '#272f3d');
      floorGrad.addColorStop(0.22, '#494745');
      floorGrad.addColorStop(0.65, '#3b3d46');
      floorGrad.addColorStop(1, '#232732');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, floorTop, CANVAS_W, CANVAS_H - floorTop);

      // Subtle depth courtyard stone bands on floor
      ctx.strokeStyle = 'rgba(255, 240, 215, 0.05)';
      ctx.lineWidth = 1;
      for (let fy = 1; fy <= 8; fy++) {
        const t = (fy * fy) / 64;
        const yLine = floorTop + t * (CANVAS_H - floorTop);
        ctx.beginPath();
        ctx.moveTo(0, yLine);
        ctx.lineTo(CANVAS_W, yLine);
        ctx.stroke();
      }

      // --- 2C. True DDA Textured 3D Walls (Zero Wall Wobble, Crisp 3px Strips!) ---
      ctx.imageSmoothingEnabled = false;
      let centerWallRange = 12;

      for (let i = 0; i < NUM_RAYS; i++) {
        const cameraX = (2 * (i + 0.5)) / NUM_RAYS - 1;
        const rayDirX = dirX + planeX * cameraX;
        const rayDirY = dirY + planeY * cameraX;

        const hit = castDdaRay(player.x, player.y, rayDirX, rayDirY);
        zBuffer[i] = hit.perpDist;
        if (i === Math.floor(NUM_RAYS / 2)) {
          centerWallRange = hit.perpDist;
        }

        const lineHeight = (CANVAS_H * 0.96 * zoomMul) / hit.perpDist;
        const jumpShift = player.jumpZ * 0.48 * lineHeight;
        const wallTop = horizonY - 0.44 * lineHeight + jumpShift;

        let texX = Math.floor(hit.wallU * TEX_SIZE);
        if ((hit.side === 0 && rayDirX < 0) || (hit.side === 1 && rayDirY > 0)) {
          texX = TEX_SIZE - texX - 1;
        }
        texX = clamp(texX, 0, TEX_SIZE - 1);

        const texPair = wallTextures?.[hit.wallType] ?? wallTextures?.[1];
        const drawX = i * STRIP_W;
        if (texPair) {
          const srcCanvas = hit.side === 0 ? texPair.ew : texPair.ns;
          ctx.drawImage(srcCanvas, texX, 0, 1, TEX_SIZE, drawX, wallTop, STRIP_W, lineHeight);
        } else {
          ctx.fillStyle = hit.side === 0 ? '#64748b' : '#94a3b8';
          ctx.fillRect(drawX, wallTop, STRIP_W, lineHeight);
        }

        // Smooth atmospheric Haven dusk distance fog
        if (hit.perpDist > 3.2) {
          const fogAlpha = Math.min(0.6, (hit.perpDist - 3.2) / 15.5);
          ctx.fillStyle = `rgba(26, 36, 54, ${fogAlpha.toFixed(3)})`;
          ctx.fillRect(drawX, wallTop, STRIP_W, lineHeight);
        }
      }

      // Helper for projecting any 3D world point to camera space
      const invDet = 1 / (planeX * dirY - dirX * planeY);
      const projectPoint = (wx: number, wy: number) => {
        const sx = wx - player.x;
        const sy = wy - player.y;
        const transformX = invDet * (dirY * sx - dirX * sy);
        const transformY = invDet * (-planeY * sx + planeX * sy);
        const screenX = (CANVAS_W / 2) * (1 + transformX / Math.max(0.05, transformY));
        return { transformX, transformY, screenX };
      };

      // --- 2D. Projected Wall Bullet-Hole Decals ---
      for (const decal of e.decals) {
        const proj = projectPoint(decal.x, decal.y);
        if (proj.transformY <= 0.15) continue;
        const col = Math.floor(proj.screenX / STRIP_W);
        if (col < 0 || col >= NUM_RAYS) continue;
        if (proj.transformY > (zBuffer[col] ?? 999) + 0.14) continue;
        const lineH = (CANVAS_H * 0.96 * zoomMul) / proj.transformY;
        const jumpShift = player.jumpZ * 0.48 * lineH;
        const dy = horizonY + decal.zBias * lineH + jumpShift;
        const r = clamp(lineH * 0.015, 1.6, 5.5);
        ctx.fillStyle = `rgba(12, 16, 24, ${Math.min(0.85, decal.life * 0.35)})`;
        ctx.beginPath();
        ctx.arc(proj.screenX, dy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(251, 191, 36, ${Math.min(0.55, decal.life * 0.15)})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // --- 2E. Column-by-Column Z-Buffered Multi-Part 3D Tactical Bot Agents ---
      const renderableBots = bots
        .filter((b) => b.alive || b.deathTimer > 0)
        .map((bot) => {
          const proj = projectPoint(bot.x, bot.y);
          return { bot, ...proj };
        })
        .filter((entry) => entry.transformY > 0.2)
        .sort((a, b) => b.transformY - a.transformY);

      for (const entry of renderableBots) {
        const { bot, transformY, screenX } = entry;
        const projWallH = (CANVAS_H * 0.96 * zoomMul) / transformY;
        const jumpShift = player.jumpZ * 0.48 * projWallH;
        const botFloorY = horizonY + 0.56 * projWallH + jumpShift;
        const botHeight = 0.64 * projWallH;
        const botWidth = botHeight * 0.56;
        const deathDrop = bot.alive ? 0 : (1 - bot.deathTimer / 0.45) * botHeight * 0.72;
        const botTop = botFloorY - botHeight + deathDrop;
        const leftX = screenX - botWidth / 2;

        const startCol = Math.max(0, Math.floor(leftX / STRIP_W));
        const endCol = Math.min(NUM_RAYS - 1, Math.ceil((leftX + botWidth) / STRIP_W));
        if (startCol > endCol) continue;

        const frames = agentSprites?.[bot.name];
        const frameIdx: 0 | 1 = Math.sin(bot.stridePhase) >= 0 ? 0 : 1;
        const spriteImg = frames?.[frameIdx];

        let visibleCols = 0;
        const prevAlpha = ctx.globalAlpha;
        if (!bot.alive) {
          ctx.globalAlpha = clamp(bot.deathTimer / 0.45, 0, 1);
        }

        // Exact column-by-column zBuffer occlusion clipping (ZERO wall-corner pop-through!)
        if (spriteImg) {
          const drawH = bot.alive ? botHeight : botHeight * (0.35 + 0.65 * (bot.deathTimer / 0.45));
          for (let col = startCol; col <= endCol; col++) {
            if (transformY >= (zBuffer[col] ?? 999)) continue;
            visibleCols += 1;
            const colScreenX = col * STRIP_W;
            const u0 = ((colScreenX - leftX) / botWidth) * spriteImg.width;
            const uW = Math.max(1, (STRIP_W / botWidth) * spriteImg.width);
            if (u0 < 0 || u0 >= spriteImg.width) continue;
            ctx.drawImage(
              spriteImg,
              u0,
              0,
              Math.min(uW, spriteImg.width - u0),
              spriteImg.height,
              colScreenX,
              botTop,
              STRIP_W,
              drawH,
            );

            // Brief crisp white hit flash strip
            if (bot.hitFlash > 0) {
              ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.65, bot.hitFlash * 4.5)})`;
              ctx.fillRect(colScreenX, botTop, STRIP_W, drawH);
            }
          }
        }
        ctx.globalAlpha = prevAlpha;

        if (!bot.alive || visibleCols === 0) continue;

        // Check center visibility before drawing floating overlays
        const centerCol = clamp(Math.floor(screenX / STRIP_W), 0, NUM_RAYS - 1);
        const centerVisible = transformY < (zBuffer[centerCol] ?? 999);
        if (!centerVisible && visibleCols < 3) continue;

        // Bot targeting glint telegraph (0.65s warning before bot fires!)
        if (e.mode === 'retake' && bot.spotted && bot.blindTimer <= 0 && bot.aimTimer < 0.65) {
          const glintPulse = 0.65 + 0.35 * Math.sin(now * 0.045);
          const glintY = botTop + botHeight * 0.22;
          ctx.save();
          ctx.fillStyle = `rgba(255, 70, 85, ${glintPulse})`;
          ctx.beginPath();
          ctx.arc(screenX, glintY, clamp(botWidth * 0.18, 4, 11), 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(screenX, glintY, clamp(botWidth * 0.07, 2, 4.5), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Bot weapon muzzle flash
        if (bot.muzzleTimer > 0) {
          drawMuzzleFlash(
            ctx,
            screenX - botWidth * 0.22,
            botTop + botHeight * 0.44,
            clamp(botWidth * 0.26, 7, 20),
            '#fef08a',
            '#ef4444',
          );
        }

        // Blinded golden starburst icon above head
        if (bot.blindTimer > 0) {
          const fy = botTop + botHeight * 0.12;
          const fr = clamp(botWidth * 0.32, 9, 22);
          ctx.save();
          ctx.translate(screenX, fy);
          ctx.rotate(now * 0.008);
          ctx.fillStyle = 'rgba(254, 240, 138, 0.92)';
          ctx.beginPath();
          for (let s = 0; s < 12; s++) {
            const ang = (s * Math.PI) / 6;
            const r = s % 2 === 0 ? fr : fr * 0.4;
            if (s === 0) ctx.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
            else ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
          }
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(0, 0, fr * 0.36, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Crisp tactical name + HP bar above bot
        const barW = clamp(botWidth * 0.85, 34, 62);
        const barX = screenX - barW / 2;
        const barY = botTop - 12;
        ctx.fillStyle = 'rgba(9, 13, 22, 0.82)';
        ctx.fillRect(barX - 1, barY - 1, barW + 2, 6);
        const hpRatio = clamp(bot.hp / bot.maxHp, 0, 1);
        ctx.fillStyle = hpRatio > 0.45 ? '#ff4655' : '#fbbf24';
        ctx.fillRect(barX, barY, barW * hpRatio, 4);

        ctx.font = '800 10px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#090d16';
        ctx.fillText(bot.blindTimer > 0 ? `${bot.name} · LÓA!` : bot.name, screenX + 1, barY - 4);
        ctx.fillStyle = bot.blindTimer > 0 ? '#fde047' : '#f8fafc';
        ctx.fillText(bot.blindTimer > 0 ? `${bot.name} · LÓA!` : bot.name, screenX, barY - 5);
      }

      // --- 2F. Bullet Tracers & 3D Sparks ---
      ctx.imageSmoothingEnabled = true;
      for (const tr of e.tracers) {
        const p1 = projectPoint(tr.x1, tr.y1);
        const p2 = projectPoint(tr.x2, tr.y2);
        if (p2.transformY <= 0.15) continue;
        const startX = tr.fromBot ? p1.screenX : CANVAS_W * 0.64;
        const startY = tr.fromBot
          ? horizonY + (0.04 * CANVAS_H * 0.96 * zoomMul) / Math.max(0.5, p1.transformY)
          : CANVAS_H * 0.72;
        const endLineH = (CANVAS_H * 0.96 * zoomMul) / Math.max(0.25, p2.transformY);
        const endX = p2.screenX;
        const endY = horizonY + tr.z2 * endLineH + player.jumpZ * 0.48 * endLineH;
        ctx.save();
        ctx.globalAlpha = clamp(tr.life / tr.maxLife, 0, 1);
        ctx.strokeStyle = tr.color;
        ctx.lineWidth = tr.fromBot ? 2.5 : 2;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(endX, endY);
        ctx.stroke();
        ctx.restore();
      }

      for (const pt of e.particles) {
        const proj = projectPoint(pt.x, pt.y);
        if (proj.transformY <= 0.15) continue;
        const col = Math.floor(proj.screenX / STRIP_W);
        if (col < 0 || col >= NUM_RAYS) continue;
        if (proj.transformY > (zBuffer[col] ?? 999) + 0.18) continue;
        const lineH = (CANVAS_H * 0.96 * zoomMul) / proj.transformY;
        const py = horizonY - pt.z * lineH + player.jumpZ * 0.48 * lineH;
        const r = clamp((pt.size * 2.5) / proj.transformY, 1.5, 6);
        ctx.save();
        ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(proj.screenX, py, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Ejecting golden brass shell casings
      for (const sh of e.shells) {
        ctx.save();
        ctx.translate(sh.x, sh.y);
        ctx.rotate(sh.rot);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(-5, -2, 10, 4);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(-4, -1.5, 8, 1.5);
        ctx.restore();
      }

      // --- 2G. 1st-Person Weapon Viewmodel OR Full-Screen Operator Scope ---
      if (weapon.active === 'operator' && weapon.scoped) {
        const settled = !player.isMoving && player.jumpZ <= 0.01;
        drawOperatorScopeOverlay(ctx, settled, centerWallRange);
      } else {
        const bobX = Math.cos(player.walkBob) * (player.isWalking ? 4 : 10);
        const bobY = Math.abs(Math.sin(player.walkBob)) * (player.isWalking ? 4 : 11) + player.jumpZ * 18;
        const reloadProgress = weapon.reloading
          ? Math.sin(clamp(1 - weapon.reloadTimer / Math.max(0.1, weapon.reloadDuration), 0, 1) * Math.PI)
          : 0;
        const equipOffset = clamp(weapon.equipTimer / 0.24, 0, 1);
        drawWeaponViewmodel(
          ctx,
          weapon.active,
          bobX,
          bobY,
          weapon.recoilVisual,
          reloadProgress,
          equipOffset,
          weapon.muzzleFlash,
        );
      }

      // --- 2H. Jett Tailwind Dash Speed Lines & Flashbang Edge Glint ---
      if (player.dashTimer > 0) {
        ctx.save();
        const alpha = clamp(player.dashTimer / 0.22, 0, 1) * 0.7;
        ctx.strokeStyle = `rgba(56, 189, 248, ${alpha})`;
        ctx.lineWidth = 2.5;
        for (let l = 0; l < 14; l++) {
          const ang = (l / 14) * Math.PI * 2;
          const r1 = 175 + ((l * 37) % 55);
          const r2 = 430;
          ctx.beginPath();
          ctx.moveTo(CANVAS_W / 2 + Math.cos(ang) * r1, CANVAS_H / 2 + Math.sin(ang) * r1 * 0.62);
          ctx.lineTo(CANVAS_W / 2 + Math.cos(ang) * r2, CANVAS_H / 2 + Math.sin(ang) * r2 * 0.62);
          ctx.stroke();
        }
        ctx.restore();
      }

      if (player.flashScreenGlint > 0) {
        ctx.fillStyle = `rgba(254, 249, 195, ${(player.flashScreenGlint * 0.45).toFixed(3)})`;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      }

      // Directional red damage vignette + damage direction arc
      if (player.damageFlash > 0) {
        const dVig = ctx.createRadialGradient(
          CANVAS_W / 2,
          CANVAS_H / 2,
          CANVAS_H * 0.22,
          CANVAS_W / 2,
          CANVAS_H / 2,
          CANVAS_W * 0.56,
        );
        dVig.addColorStop(0, 'rgba(239, 68, 68, 0)');
        dVig.addColorStop(1, `rgba(220, 38, 38, ${(player.damageFlash * 0.62).toFixed(3)})`);
        ctx.fillStyle = dVig;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        // Directional arc indicator around crosshair
        ctx.save();
        ctx.translate(CANVAS_W / 2, CANVAS_H / 2);
        ctx.rotate(player.damageAngle - Math.PI / 2);
        ctx.strokeStyle = `rgba(255, 70, 85, ${Math.min(0.95, player.damageFlash * 1.4)})`;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, 56, -0.45, 0.45);
        ctx.stroke();
        ctx.restore();
      }

      // --- 2I. Dynamic Tactical Crosshair + Hitmarker + Reload Bar ---
      const chX = CANVAS_W / 2;
      const chY = CANVAS_H / 2;
      if (!(weapon.active === 'operator' && weapon.scoped)) {
        const preset = CROSSHAIR_STYLES[crosshairRef.current];
        const moveBloomPx = player.isMoving ? (player.isWalking ? 2 : 12) : 0;
        const jumpBloomPx = player.jumpZ > 0.02 ? 16 : 0;
        const sprayBloomPx = weapon.recoilBloom * 380;
        const gap = 4 + moveBloomPx + jumpBloomPx + sprayBloomPx;

        ctx.save();
        // Subtle black outline for readability against bright Haven sky & sandstone
        if (preset.dotOnly) {
          ctx.fillStyle = '#090d16';
          ctx.beginPath();
          ctx.arc(chX, chY, 3.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = preset.color;
          ctx.beginPath();
          ctx.arc(chX, chY, 2.2, 0, Math.PI * 2);
          ctx.fill();
          if (moveBloomPx + sprayBloomPx > 4) {
            ctx.strokeStyle = preset.color;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(chX, chY, gap + 2, 0, Math.PI * 2);
            ctx.stroke();
          }
        } else {
          const len = preset.length;
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
          ctx.lineWidth = preset.thickness + 2;
          ctx.beginPath();
          ctx.moveTo(chX, chY - gap);
          ctx.lineTo(chX, chY - gap - len);
          ctx.moveTo(chX, chY + gap);
          ctx.lineTo(chX, chY + gap + len);
          ctx.moveTo(chX - gap, chY);
          ctx.lineTo(chX - gap - len, chY);
          ctx.moveTo(chX + gap, chY);
          ctx.lineTo(chX + gap + len, chY);
          ctx.stroke();

          ctx.strokeStyle = preset.color;
          ctx.lineWidth = preset.thickness;
          ctx.beginPath();
          ctx.moveTo(chX, chY - gap);
          ctx.lineTo(chX, chY - gap - len);
          ctx.moveTo(chX, chY + gap);
          ctx.lineTo(chX, chY + gap + len);
          ctx.moveTo(chX - gap, chY);
          ctx.lineTo(chX - gap - len, chY);
          ctx.moveTo(chX + gap, chY);
          ctx.lineTo(chX + gap + len, chY);
          ctx.stroke();

          ctx.fillStyle = preset.color;
          ctx.fillRect(chX - 1, chY - 1, 2, 2);
        }
        ctx.restore();
      }

      // Crisp X-hitmarker
      if (e.hitmarkerTimer > 0) {
        const isHead = e.hitmarkerType === 'head';
        const hmSize = isHead ? 11 : 7;
        const hmGap = 4;
        ctx.save();
        ctx.globalAlpha = clamp(e.hitmarkerTimer / (isHead ? 0.22 : 0.15), 0, 1);
        ctx.strokeStyle = isHead ? '#fbbf24' : '#ffffff';
        ctx.lineWidth = isHead ? 2.6 : 1.8;
        ctx.beginPath();
        ctx.moveTo(chX - hmGap, chY - hmGap);
        ctx.lineTo(chX - hmGap - hmSize, chY - hmGap - hmSize);
        ctx.moveTo(chX + hmGap, chY - hmGap);
        ctx.lineTo(chX + hmGap + hmSize, chY - hmGap - hmSize);
        ctx.moveTo(chX - hmGap, chY + hmGap);
        ctx.lineTo(chX - hmGap - hmSize, chY + hmGap + hmSize);
        ctx.moveTo(chX + hmGap, chY + hmGap);
        ctx.lineTo(chX + hmGap + hmSize, chY + hmGap + hmSize);
        ctx.stroke();
        if (isHead) {
          ctx.strokeStyle = '#ff4655';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(chX, chY, 16, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Reload progress bar right under crosshair
      if (weapon.reloading) {
        const pct = clamp(1 - weapon.reloadTimer / Math.max(0.1, weapon.reloadDuration), 0, 1);
        const rw = 110;
        const rx = chX - rw / 2;
        const ry = chY + 36;
        ctx.fillStyle = 'rgba(9, 13, 22, 0.85)';
        ctx.fillRect(rx - 2, ry - 2, rw + 4, 10);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(rx, ry, rw * pct, 6);
        ctx.font = '800 10px Inter, system-ui, sans-serif';
        ctx.fillStyle = '#e2e8f0';
        ctx.textAlign = 'center';
        ctx.fillText('ĐANG NẠP ĐẠN...', chX, ry - 6);
      }

      // --- 2J. Top-Left Tactical Radar Minimap ---
      const mapSize = 108;
      const mapX = 12;
      const mapY = 12;
      const cellPx = mapSize / 16;

      ctx.save();
      ctx.fillStyle = 'rgba(9, 14, 26, 0.86)';
      ctx.fillRect(mapX, mapY, mapSize, mapSize);

      for (let r = 0; r < 16; r++) {
        for (let c = 0; c < 16; c++) {
          const cell = VAL_MAP[r]?.[c] ?? 0;
          if (cell > 0) {
            ctx.fillStyle =
              cell === 2 ? '#10b981' : cell === 3 ? '#b45309' : cell === 4 ? '#c27849' : '#475569';
            ctx.fillRect(mapX + c * cellPx, mapY + r * cellPx, cellPx + 0.4, cellPx + 0.4);
          }
        }
      }

      // Site A golden tactical zone marker
      ctx.fillStyle = 'rgba(255, 70, 85, 0.16)';
      ctx.fillRect(mapX + 5 * cellPx, mapY + 2 * cellPx, 6 * cellPx, 3.5 * cellPx);
      ctx.font = '900 10px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#fbbf24';
      ctx.textAlign = 'center';
      ctx.fillText('SITE A', mapX + 8 * cellPx, mapY + 2.4 * cellPx);

      // Player FOV vision cone
      const pRadX = mapX + player.x * cellPx;
      const pRadY = mapY + player.y * cellPx;
      const coneHalf = Math.atan(fovScale);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
      ctx.beginPath();
      ctx.moveTo(pRadX, pRadY);
      ctx.arc(pRadX, pRadY, 28, player.angle - coneHalf, player.angle + coneHalf);
      ctx.closePath();
      ctx.fill();

      // Alive enemies on radar (brighter when spotted or shooting)
      for (const bot of bots) {
        if (!bot.alive) continue;
        const bx = mapX + bot.x * cellPx;
        const by = mapY + bot.y * cellPx;
        ctx.fillStyle =
          bot.blindTimer > 0 ? '#fde047' : bot.spotted ? '#ff4655' : 'rgba(248, 113, 113, 0.65)';
        ctx.beginPath();
        ctx.arc(bx, by, bot.spotted ? 3.2 : 2.4, 0, Math.PI * 2);
        ctx.fill();
        if (bot.muzzleTimer > 0) {
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(bx, by, 6, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Player triangle icon on radar
      ctx.save();
      ctx.translate(pRadX, pRadY);
      ctx.rotate(player.angle);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(5.5, 0);
      ctx.lineTo(-3.5, -3.5);
      ctx.lineTo(-2, 0);
      ctx.lineTo(-3.5, 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(mapX, mapY, mapSize, mapSize);
      ctx.font = '800 9px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'left';
      ctx.fillText('HAVEN · SITE A', mapX + 4, mapY + mapSize - 4);
      ctx.restore();

      // --- 2K. Top-Right Live Tactical Kill Feed ---
      if (e.killFeed.length > 0) {
        ctx.save();
        for (let i = 0; i < e.killFeed.length; i++) {
          const item = e.killFeed[i];
          if (!item) continue;
          const alpha = clamp(item.ttl / 0.8, 0, 1);
          const ky = 14 + i * 26;
          const text = `${item.killer}   [${item.weapon}${item.headshot ? ' ◎' : ''}]   ${item.victim}`;
          ctx.font = '700 11px Inter, system-ui, sans-serif';
          const tw = ctx.measureText(text).width + 22;
          const kx = CANVAS_W - tw - 12;

          ctx.globalAlpha = alpha;
          ctx.fillStyle = item.headshot ? 'rgba(127, 29, 29, 0.88)' : 'rgba(15, 23, 42, 0.84)';
          ctx.fillRect(kx, ky, tw, 22);
          ctx.fillStyle = item.headshot ? '#fbbf24' : '#ff4655';
          ctx.fillRect(kx, ky, 3, 22);
          ctx.strokeStyle = item.headshot ? 'rgba(251, 191, 36, 0.55)' : 'rgba(255, 70, 85, 0.45)';
          ctx.lineWidth = 1;
          ctx.strokeRect(kx, ky, tw, 22);

          ctx.textAlign = 'left';
          ctx.fillStyle = '#38bdf8';
          const killerW = ctx.measureText(item.killer).width;
          ctx.fillText(item.killer, kx + 10, ky + 15);

          const wepTag = `  [${item.weapon}${item.headshot ? ' ◎' : ''}]  `;
          ctx.fillStyle = item.headshot ? '#fde047' : '#cbd5e1';
          const wepW = ctx.measureText(wepTag).width;
          ctx.fillText(wepTag, kx + 10 + killerW, ky + 15);

          ctx.fillStyle = '#fda4af';
          ctx.fillText(item.victim, kx + 10 + killerW + wepW, ky + 15);
        }
        ctx.restore();
      }

      // --- 2L. Bottom-Center Valorant Kill Emblem ---
      if (e.killEmblem) {
        const ke = e.killEmblem;
        const progress = 1 - ke.timer / ke.maxTimer;
        const alpha = ke.timer < 0.4 ? ke.timer / 0.4 : Math.min(1, progress * 7);
        const rise = Math.min(1, progress * 6) * 10;
        const ex = CANVAS_W / 2;
        const ey = CANVAS_H - 68 - rise;

        ctx.save();
        ctx.globalAlpha = clamp(alpha, 0, 1);

        // Glowing crimson-gold diamond emblem
        const grad = ctx.createRadialGradient(ex, ey, 4, ex, ey, 34);
        grad.addColorStop(0, ke.headshot ? 'rgba(251, 191, 36, 0.9)' : 'rgba(255, 70, 85, 0.85)');
        grad.addColorStop(1, 'rgba(255, 70, 85, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(ex, ey, 34, 0, Math.PI * 2);
        ctx.fill();

        ctx.translate(ex, ey);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-16, -16, 32, 32);
        ctx.strokeStyle = ke.headshot ? '#fbbf24' : '#ff4655';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(-16, -16, 32, 32);
        ctx.rotate(-Math.PI / 4);

        // Kill count numeral inside diamond
        ctx.font = '900 16px Inter, system-ui, sans-serif';
        ctx.fillStyle = ke.headshot ? '#fde047' : '#ffffff';
        ctx.textAlign = 'center';
        ctx.fillText(ke.headshot ? '★' : String(ke.streak), 0, 6);

        // Streak Banner text below diamond
        ctx.font = '900 12px Inter, system-ui, sans-serif';
        ctx.fillStyle = ke.headshot ? '#fde047' : '#ff4655';
        ctx.fillText(`${ke.title}${ke.headshot ? ' · HEADSHOT' : ''}`, 0, 34);
        ctx.restore();
      }

      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [fireShot, persistBest, playSfx, resetPlayerForRound, syncHudNow]);

  // Derived metrics for HUD
  const hsRate = hud.kills > 0 ? Math.round((hud.headshots / hud.kills) * 100) : 0;
  const accuracyRate = hud.shotsFired > 0 ? Math.round((hud.shotsHit / hud.shotsFired) * 100) : 0;
  const rangeElapsed = Math.max(1, RANGE_DURATION - hud.rangeTime);
  const killsPerMin = Math.round((hud.kills / rangeElapsed) * 60);

  const cycleCrosshair = () => {
    const order: CrosshairPreset[] = ['green', 'cyan', 'white'];
    const idx = order.indexOf(crosshairPreset);
    setCrosshairPreset(order[(idx + 1) % order.length] ?? 'green');
    playSfx('click');
  };

  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: '#090d16',
        color: '#f8fafc',
        userSelect: 'none',
        fontFamily: 'Inter, system-ui, sans-serif',
      }}
    >
      {/* TOP TACTICAL BAR */}
      <div
        style={{
          minHeight: 38,
          background: 'linear-gradient(90deg, #0b1120 0%, #111827 50%, #0b1120 100%)',
          borderBottom: '1px solid #1e293b',
          padding: '4px 10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
          fontSize: 11,
        }}
      >
        {/* Mode Switcher + Round Status */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div
            style={{
              display: 'inline-flex',
              background: '#090d16',
              border: '1px solid #1e293b',
              borderRadius: 6,
              padding: 2,
              gap: 2,
            }}
          >
            <button
              type="button"
              onClick={() => {
                playSfx('click');
                resetPlayerForRound(false, 'retake', 1);
              }}
              style={{
                border: 'none',
                borderRadius: 4,
                padding: '3px 8px',
                fontSize: 10,
                fontWeight: 800,
                cursor: 'pointer',
                background: hud.mode === 'retake' ? '#ff4655' : 'transparent',
                color: hud.mode === 'retake' ? '#ffffff' : '#94a3b8',
              }}
            >
              RETAKE SITE A
            </button>
            <button
              type="button"
              onClick={() => {
                playSfx('click');
                resetPlayerForRound(false, 'range', 1);
              }}
              style={{
                border: 'none',
                borderRadius: 4,
                padding: '3px 8px',
                fontSize: 10,
                fontWeight: 800,
                cursor: 'pointer',
                background: hud.mode === 'range' ? '#0284c7' : 'transparent',
                color: hud.mode === 'range' ? '#ffffff' : '#94a3b8',
              }}
            >
              THE RANGE 45s
            </button>
          </div>

          <span
            style={{
              padding: '3px 8px',
              borderRadius: 5,
              fontWeight: 900,
              fontSize: 11,
              background: hud.mode === 'retake' ? 'rgba(255, 70, 85, 0.16)' : 'rgba(56, 189, 248, 0.16)',
              border:
                hud.mode === 'retake'
                  ? '1px solid rgba(255, 70, 85, 0.45)'
                  : '1px solid rgba(56, 189, 248, 0.45)',
              color: hud.mode === 'retake' ? '#fda4af' : '#7dd3fc',
              whiteSpace: 'nowrap',
            }}
          >
            {hud.mode === 'retake'
              ? `ROUND ${hud.round} · CÒN ${hud.enemiesAlive} ĐỊCH`
              : `${hud.rangeTime.toFixed(1)}s · BẮN TẬP`}
          </span>
        </div>

        {/* Live Combat Telemetry */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 700 }}>
          <span style={{ color: '#fbbf24' }} title="Số mạng hạ gục">
            Hạ: {hud.kills}
          </span>
          <span style={{ color: '#34d399' }} title="Tỷ lệ bắn trúng đầu">
            HS: {hud.headshots} ({hsRate}%)
          </span>
          <span style={{ color: '#38bdf8' }} title="Điểm hiện tại">
            Điểm: {hud.score}
          </span>
          {hud.mode === 'retake' && (
            <span style={{ color: '#a7f3d0' }} title="Valorant Creds">
              ¤ {hud.creds}
            </span>
          )}
        </div>

        {/* Crosshair Preset, Sensitivity & Restart */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            onClick={cycleCrosshair}
            title="Đổi tâm ngắm (Crosshair)"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              background: '#0f172a',
              border: '1px solid #334155',
              borderRadius: 5,
              padding: '3px 7px',
              fontSize: 10,
              fontWeight: 700,
              color: CROSSHAIR_STYLES[crosshairPreset].color,
              cursor: 'pointer',
            }}
          >
            <Crosshair size={11} /> {CROSSHAIR_STYLES[crosshairPreset].label}
          </button>

          <label
            title="Độ nhạy chuột / xoay góc nhìn"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              background: '#0f172a',
              border: '1px solid #334155',
              borderRadius: 5,
              padding: '2px 6px',
              fontSize: 10,
              color: '#cbd5e1',
            }}
          >
            <span>Sens {sensitivity.toFixed(1)}</span>
            <input
              type="range"
              min={0.4}
              max={2.0}
              step={0.1}
              value={sensitivity}
              onChange={(ev) => setSensitivity(Number(ev.target.value))}
              style={{ width: 46, accentColor: '#ff4655', cursor: 'pointer' }}
            />
          </label>

          <button
            type="button"
            onClick={() => {
              playSfx('click');
              resetPlayerForRound(false, hud.mode, 1);
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              background: '#1e293b',
              border: '1px solid #334155',
              borderRadius: 5,
              padding: '3px 8px',
              fontSize: 10,
              fontWeight: 800,
              color: '#f8fafc',
              cursor: 'pointer',
            }}
          >
            <RotateCcw size={11} /> Chơi Lại
          </button>
        </div>
      </div>

      {/* MAIN 3D VIEWPORT */}
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden', background: '#050811' }}>
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          onMouseDown={handleCanvasMouseDown}
          onMouseMove={handleCanvasMouseMove}
          onContextMenu={(ev) => ev.preventDefault()}
          style={{
            width: '100%',
            height: '100%',
            display: 'block',
            cursor: hud.status === 'playing' ? 'crosshair' : 'default',
          }}
        />

        {/* Subtle Pointer-Lock / Control Hint Badge when unlocked */}
        {hud.status === 'playing' && !hud.pointerLocked && (
          <div
            style={{
              position: 'absolute',
              bottom: 8,
              left: 12,
              background: 'rgba(9, 13, 22, 0.78)',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              borderRadius: 6,
              padding: '3px 9px',
              fontSize: 10,
              color: '#cbd5e1',
              pointerEvents: 'none',
              backdropFilter: 'blur(4px)',
            }}
          >
            Nhấn vào màn hình để khóa chuột ngắm 3D · Mũi tên ←→ cũng xoay được · Chuột phải ADS
          </div>
        )}

        {/* Active Pointer-Lock badge */}
        {hud.status === 'playing' && hud.pointerLocked && (
          <div
            style={{
              position: 'absolute',
              bottom: 8,
              left: 12,
              background: 'rgba(16, 185, 129, 0.2)',
              border: '1px solid rgba(52, 211, 153, 0.5)',
              borderRadius: 6,
              padding: '3px 9px',
              fontSize: 10,
              fontWeight: 700,
              color: '#a7f3d0',
              pointerEvents: 'none',
            }}
          >
            ĐÃ KHÓA CHUỘT 3D · Nhấn [Esc] để thả chuột
          </div>
        )}

        {/* ROUND WON / ACE BANNER */}
        {hud.status === 'round_won' && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'rgba(9, 13, 22, 0.52)',
              pointerEvents: 'none',
            }}
          >
            <div
              style={{
                background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.94), rgba(6, 95, 70, 0.94))',
                border: '2px solid #fde047',
                borderRadius: 12,
                padding: '18px 34px',
                textAlign: 'center',
                boxShadow: '0 0 42px rgba(16, 185, 129, 0.65)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  fontSize: 22,
                  fontWeight: 900,
                  letterSpacing: 1,
                  color: '#fef08a',
                }}
              >
                <Trophy size={24} /> ACE! THẮNG ROUND {hud.round}
              </div>
              <div style={{ marginTop: 6, fontSize: 13, fontWeight: 700, color: '#ecfdf5' }}>
                +1.200 ¤ Creds · Đang chuẩn bị Round {hud.round + 1} (hồi full giáp & đạn)...
              </div>
            </div>
          </div>
        )}

        {/* ROUND LOST / DEFEAT OVERLAY */}
        {hud.status === 'round_lost' && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'rgba(9, 13, 22, 0.78)',
              backdropFilter: 'blur(3px)',
            }}
          >
            <div
              style={{
                background: '#0f172a',
                border: '2px solid #ff4655',
                borderRadius: 12,
                padding: '20px 28px',
                width: 340,
                textAlign: 'center',
                boxShadow: '0 20px 50px rgba(0,0,0,0.75)',
              }}
            >
              <div style={{ fontSize: 20, fontWeight: 900, color: '#ff4655', letterSpacing: 1 }}>
                THUA ROUND · CHƠI LẠI
              </div>
              <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
                Dừng chân tại Round {hud.round} · Kỷ lục cá nhân: Round {Math.max(hud.bestRound, hud.round)}
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, 1fr)',
                  gap: 8,
                  marginTop: 14,
                  marginBottom: 16,
                }}
              >
                <div style={{ background: '#1e293b', borderRadius: 8, padding: 8 }}>
                  <div style={{ fontSize: 10, color: '#94a3b8' }}>HẠ GỤC</div>
                  <div style={{ fontSize: 18, fontWeight: 900, color: '#fbbf24' }}>{hud.kills}</div>
                </div>
                <div style={{ background: '#1e293b', borderRadius: 8, padding: 8 }}>
                  <div style={{ fontSize: 10, color: '#94a3b8' }}>HEADSHOT %</div>
                  <div style={{ fontSize: 18, fontWeight: 900, color: '#34d399' }}>{hsRate}%</div>
                </div>
                <div style={{ background: '#1e293b', borderRadius: 8, padding: 8 }}>
                  <div style={{ fontSize: 10, color: '#94a3b8' }}>CHÍNH XÁC</div>
                  <div style={{ fontSize: 18, fontWeight: 900, color: '#38bdf8' }}>{accuracyRate}%</div>
                </div>
                <div style={{ background: '#1e293b', borderRadius: 8, padding: 8 }}>
                  <div style={{ fontSize: 10, color: '#94a3b8' }}>ĐIỂM / KỶ LỤC</div>
                  <div style={{ fontSize: 16, fontWeight: 900, color: '#f8fafc' }}>
                    {hud.score} / {Math.max(hud.bestScore, hud.score)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  resetPlayerForRound(false, 'retake', 1);
                }}
                style={{
                  width: '100%',
                  background: '#ff4655',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 8,
                  padding: '9px 16px',
                  fontWeight: 900,
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <RotateCcw size={15} /> Chơi Lại Retake Site A
              </button>
            </div>
          </div>
        )}

        {/* THE RANGE COMPLETE OVERLAY */}
        {hud.status === 'range_done' && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'rgba(9, 13, 22, 0.78)',
              backdropFilter: 'blur(3px)',
            }}
          >
            <div
              style={{
                background: '#0f172a',
                border: '2px solid #38bdf8',
                borderRadius: 12,
                padding: '20px 28px',
                width: 360,
                textAlign: 'center',
                boxShadow: '0 20px 50px rgba(0,0,0,0.75)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  fontSize: 19,
                  fontWeight: 900,
                  color: '#38bdf8',
                }}
              >
                <Target size={20} /> HOÀN THÀNH THE RANGE (45s)
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, 1fr)',
                  gap: 8,
                  marginTop: 14,
                  marginBottom: 16,
                }}
              >
                <div style={{ background: '#1e293b', borderRadius: 8, padding: 8 }}>
                  <div style={{ fontSize: 10, color: '#94a3b8' }}>HẠ GỤC · KILLS/PHÚT</div>
                  <div style={{ fontSize: 18, fontWeight: 900, color: '#fbbf24' }}>
                    {hud.kills} <span style={{ fontSize: 12, color: '#cbd5e1' }}>({killsPerMin}/p)</span>
                  </div>
                </div>
                <div style={{ background: '#1e293b', borderRadius: 8, padding: 8 }}>
                  <div style={{ fontSize: 10, color: '#94a3b8' }}>HEADSHOT %</div>
                  <div style={{ fontSize: 18, fontWeight: 900, color: '#34d399' }}>
                    {hsRate}% <span style={{ fontSize: 11, color: '#cbd5e1' }}>(Max {hud.bestHsRate}%)</span>
                  </div>
                </div>
                <div style={{ background: '#1e293b', borderRadius: 8, padding: 8 }}>
                  <div style={{ fontSize: 10, color: '#94a3b8' }}>ĐỘ CHÍNH XÁC</div>
                  <div style={{ fontSize: 18, fontWeight: 900, color: '#38bdf8' }}>{accuracyRate}%</div>
                </div>
                <div style={{ background: '#1e293b', borderRadius: 8, padding: 8 }}>
                  <div style={{ fontSize: 10, color: '#94a3b8' }}>ĐIỂM SỐ</div>
                  <div style={{ fontSize: 18, fontWeight: 900, color: '#f8fafc' }}>{hud.score}</div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => {
                    playSfx('click');
                    resetPlayerForRound(false, 'range', 1);
                  }}
                  style={{
                    flex: 1,
                    background: '#0284c7',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: 8,
                    padding: '9px 12px',
                    fontWeight: 900,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  Bắn Tập Tiếp
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playSfx('click');
                    resetPlayerForRound(false, 'retake', 1);
                  }}
                  style={{
                    flex: 1,
                    background: '#ff4655',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: 8,
                    padding: '9px 12px',
                    fontWeight: 900,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  Vào Retake 5v1
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* BOTTOM TACTICAL VALORANT HUD BAR */}
      <div
        style={{
          minHeight: 54,
          background: 'linear-gradient(180deg, #0d1424 0%, #070b14 100%)',
          borderTop: '1px solid #1e293b',
          padding: '6px 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        {/* Left: Shield + HP Bars */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Shield size={16} color="#38bdf8" />
            <div>
              <div style={{ fontSize: 15, fontWeight: 900, color: '#38bdf8', lineHeight: 1 }}>
                {hud.shield}
              </div>
              <div
                style={{
                  width: 44,
                  height: 4,
                  background: '#1e293b',
                  borderRadius: 2,
                  marginTop: 3,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${(hud.shield / 50) * 100}%`,
                    height: '100%',
                    background: '#38bdf8',
                  }}
                />
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Flame size={16} color={hud.hp > 35 ? '#34d399' : '#ff4655'} />
            <div>
              <div
                style={{
                  fontSize: 16,
                  fontWeight: 900,
                  color: hud.hp > 35 ? '#f8fafc' : '#ff4655',
                  lineHeight: 1,
                }}
              >
                {hud.hp}
              </div>
              <div
                style={{
                  width: 64,
                  height: 4,
                  background: '#1e293b',
                  borderRadius: 2,
                  marginTop: 3,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${hud.hp}%`,
                    height: '100%',
                    background: hud.hp > 35 ? '#22c55e' : '#ff4655',
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Center: Agent Abilities ([C] Flashbang & [E] Tailwind Dash) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            onClick={castFlashbang}
            title="Lóa Mắt các Bot trước mặt trong 2.6s [C]"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 10px',
              borderRadius: 7,
              background: hud.flashCharges > 0 && hud.flashCd <= 0 ? 'rgba(250, 204, 21, 0.16)' : '#0f172a',
              border:
                hud.flashCharges > 0 && hud.flashCd <= 0
                  ? '1px solid rgba(250, 204, 21, 0.55)'
                  : '1px solid #1e293b',
              color: hud.flashCharges > 0 && hud.flashCd <= 0 ? '#fef08a' : '#64748b',
              cursor: 'pointer',
              fontSize: 11,
              fontWeight: 800,
            }}
          >
            <Sparkles size={13} />
            <span>[C] Flash</span>
            <span style={{ fontSize: 10, opacity: 0.9 }}>
              {hud.flashCd > 0 ? `${hud.flashCd.toFixed(1)}s` : `×${hud.flashCharges}`}
            </span>
          </button>

          <button
            type="button"
            onClick={castDash}
            title="Tailwind Dash lướt né tốc độ cao theo hướng di chuyển [E]"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 10px',
              borderRadius: 7,
              background: hud.dashCd <= 0 ? 'rgba(56, 189, 248, 0.16)' : '#0f172a',
              border: hud.dashCd <= 0 ? '1px solid rgba(56, 189, 248, 0.55)' : '1px solid #1e293b',
              color: hud.dashCd <= 0 ? '#7dd3fc' : '#64748b',
              cursor: 'pointer',
              fontSize: 11,
              fontWeight: 800,
            }}
          >
            <Zap size={13} />
            <span>[E] Lướt Né</span>
            <span style={{ fontSize: 10, opacity: 0.9 }}>
              {hud.dashCd > 0 ? `${hud.dashCd.toFixed(1)}s` : 'Sẵn'}
            </span>
          </button>
        </div>

        {/* Right: Quick-Switch Weapons + Ammo Counter + Reload */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {WEAPON_ORDER.map((wId) => {
              const spec = WEAPONS[wId];
              const active = hud.weapon === wId;
              return (
                <button
                  key={wId}
                  type="button"
                  onClick={() => switchWeapon(wId)}
                  title={`${spec.name} · ${spec.skin} (HS ${spec.headDmg} / Body ${spec.bodyDmg})`}
                  style={{
                    padding: '4px 8px',
                    borderRadius: 6,
                    fontSize: 10,
                    fontWeight: 800,
                    cursor: 'pointer',
                    background: active ? 'rgba(255, 70, 85, 0.22)' : '#0f172a',
                    border: active ? `1px solid ${spec.accent}` : '1px solid #1e293b',
                    color: active ? '#ffffff' : '#94a3b8',
                  }}
                >
                  [{spec.keyNum}] {spec.name}
                </button>
              );
            })}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              gap: 3,
              padding: '2px 8px',
              background: '#090d16',
              borderRadius: 6,
              border: '1px solid #1e293b',
              minWidth: 66,
              justifyContent: 'center',
            }}
          >
            <span
              style={{
                fontSize: 18,
                fontWeight: 900,
                color: hud.ammo <= Math.ceil(hud.maxAmmo * 0.25) ? '#ff4655' : '#f8fafc',
              }}
            >
              {hud.ammo}
            </span>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#64748b' }}>/ {hud.reserve}</span>
          </div>

          <button
            type="button"
            onClick={startReload}
            disabled={hud.reloading || hud.ammo >= hud.maxAmmo || hud.reserve <= 0}
            style={{
              padding: '5px 9px',
              borderRadius: 6,
              border: '1px solid #334155',
              background: hud.reloading ? '#0284c7' : '#1e293b',
              color: '#f8fafc',
              fontSize: 10,
              fontWeight: 800,
              cursor: hud.reloading || hud.ammo >= hud.maxAmmo ? 'default' : 'pointer',
              opacity: hud.ammo >= hud.maxAmmo && !hud.reloading ? 0.55 : 1,
            }}
          >
            {hud.reloading ? `${Math.round(hud.reloadPct * 100)}%` : 'Nạp [R]'}
          </button>
        </div>
      </div>
    </div>
  );
}
