import {
  BALL_COLORS,
  BALL_RADIUS,
  calculateAimPrediction,
  computeProBidaAiShot,
  createBidaShotTracker,
  createCaromRack,
  createStandard8BallRack,
  createStandard9BallRack,
  createStandardPockets,
  DEFAULT_TABLE_BOUNDS,
  getLegalTargetsForGroup,
  getLowestBallId,
  resetCueBallInKitchen,
  stepBilliardsPhysics,
  trackBidaShot,
  validateCuePlacement,
  type BallGroup,
  type BidaAiDifficulty,
  type BidaBall,
  type BidaGameMode,
  type Pocket,
  type TableBounds,
} from '@cozy/game-data';
import { QueryClientContext, useQuery } from '@tanstack/react-query';
import {
  Award,
  BookOpen,
  ChevronLeft,
  Clock,
  Crosshair,
  Crown,
  Eye,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Target,
  Trophy,
  Users,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { net } from '../../game/net';
import { api, type Me } from '../../lib/api';
import { triggerHaptic, useDevice } from '../../lib/device';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import './panels-polish.css';
import './bida.css';

/* ============================================================================
 * Types & Constants
 * ============================================================================ */

export type BidaMode = '8ball' | '9ball' | 'carom' | 'practice';
type LobbyTab = 'lobby' | 'cues' | 'leaderboard' | 'rules';
type CueId = 'maple_classic' | 'predator_revo' | 'mezz_emerald' | 'longoni_carom' | 'h2s_champion';

export interface TableSummary {
  id: string;
  name: string;
  mode: BidaMode;
  hostId: string;
  hostName: string;
  guestId?: string;
  guestName?: string;
  status: 'waiting' | 'playing' | 'finished';
  score1: number;
  score2: number;
  turn: string;
  isAi?: boolean;
  isLocal2P?: boolean;
}

interface ActiveMatch {
  spectating?: boolean;
  simulating?: boolean;
  online?: boolean;
  id: string;
  name: string;
  mode: BidaMode;
  hostId: string;
  hostName: string;
  guestId?: string;
  guestName?: string;
  status: 'waiting' | 'playing' | 'finished';
  turn: string;
  score1: number;
  score2: number;
  balls: BidaBall[];
  winner?: string;
  winnerName?: string;
  isAi?: boolean;
  isLocal2P?: boolean;
  hostGroup?: BallGroup;
  guestGroup?: BallGroup;
  isBreakShot?: boolean;
  ballInHand?: boolean;
  ballInHandKitchen?: boolean;
  calledPocket?: number | null;
  turnDeadline?: number;
  shooterCueId?: number;
  caromCushions?: number;
}

interface BidaRecordsResponse {
  leaderboard: { id: string; name: string; wins: number }[];
  history: {
    id: string;
    mode: string;
    winner_id: string;
    finished_at: string;
    host: string;
    guest: string;
  }[];
}

interface ProCueSpec {
  id: CueId;
  name: string;
  subtitle: string;
  tag: string;
  swatch: string;
  shaftTop: string;
  shaftMid: string;
  shaftBot: string;
  buttDark: string;
  buttLight: string;
  wrapColor: string;
  jointColor: string;
  inlayColor: string;
  tipColor: string;
  stats: { power: number; spin: number; aim: number };
}

interface PocketDropAnim {
  ball: BidaBall;
  startX: number;
  startY: number;
  pocketX: number;
  pocketY: number;
  startedAt: number;
}

interface TableParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  life: number;
  maxLife: number;
}

interface StrikeAnimation {
  cueBallX: number;
  cueBallY: number;
  angle: number;
  startPullback: number;
  startedAt: number;
}

interface EventBanner {
  id: number;
  tone: 'foul' | 'point' | 'gold';
  text: string;
}

const CUE_STORAGE_KEY = 'cozy:bida:cue';

const PRO_CUES: readonly ProCueSpec[] = [
  {
    id: 'maple_classic',
    name: 'Maple Classic',
    subtitle: 'Gỗ thích Bắc Mỹ · Cân bằng, vào cơ êm tay',
    tag: 'Cổ Điển',
    swatch: '#d9a45b',
    shaftTop: '#f6dfba',
    shaftMid: '#dfb579',
    shaftBot: '#b68443',
    buttDark: '#3f2010',
    buttLight: '#733e1f',
    wrapColor: '#1f1916',
    jointColor: '#d4af37',
    inlayColor: '#f5e1be',
    tipColor: '#38bdf8',
    stats: { power: 84, spin: 82, aim: 88 },
  },
  {
    id: 'predator_revo',
    name: 'Predator Revo Carbon',
    subtitle: 'Sợi Carbon đen nhám · Độ bạt cực thấp chuẩn Pro',
    tag: 'Carbon Pro',
    swatch: '#38bdf8',
    shaftTop: '#475569',
    shaftMid: '#1e293b',
    shaftBot: '#090d16',
    buttDark: '#0b0f18',
    buttLight: '#283449',
    wrapColor: '#111827',
    jointColor: '#cbd5e1',
    inlayColor: '#38bdf8',
    tipColor: '#0ea5e9',
    stats: { power: 95, spin: 96, aim: 94 },
  },
  {
    id: 'mezz_emerald',
    name: 'Mezz Emerald Pro',
    subtitle: 'Khảm ngọc lục bảo & đồng thau chế tác thủ công',
    tag: 'Ngọc Lục Bảo',
    swatch: '#10b981',
    shaftTop: '#f4e3c6',
    shaftMid: '#d9b57c',
    shaftBot: '#a77e45',
    buttDark: '#063327',
    buttLight: '#0f6a50',
    wrapColor: '#131d19',
    jointColor: '#e5c158',
    inlayColor: '#34d399',
    tipColor: '#38bdf8',
    stats: { power: 90, spin: 94, aim: 92 },
  },
  {
    id: 'longoni_carom',
    name: 'Longoni Carom 3C',
    subtitle: 'Chuyên dụng Carom 3 Băng khảm xà cừ Ý',
    tag: 'Carom 3C',
    swatch: '#60a5fa',
    shaftTop: '#f8ebd2',
    shaftMid: '#e2c18a',
    shaftBot: '#b68c50',
    buttDark: '#172554',
    buttLight: '#2563eb',
    wrapColor: '#0f172a',
    jointColor: '#e2e8f0',
    inlayColor: '#bae6fd',
    tipColor: '#2563eb',
    stats: { power: 92, spin: 98, aim: 93 },
  },
  {
    id: 'h2s_champion',
    name: 'H2S Hoàng Kim',
    subtitle: 'Phiên bản Vô Địch Biên Hòa khảm vàng ròng 24K',
    tag: 'Vô Địch',
    swatch: '#facc15',
    shaftTop: '#fff3d6',
    shaftMid: '#e7c27c',
    shaftBot: '#b7893a',
    buttDark: '#1c1408',
    buttLight: '#6b4710',
    wrapColor: '#181412',
    jointColor: '#fde047',
    inlayColor: '#facc15',
    tipColor: '#38bdf8',
    stats: { power: 98, spin: 97, aim: 99 },
  },
];

const AI_TIER_LABEL: Record<BidaAiDifficulty, string> = {
  amateur: 'Nghiệp Dư',
  pro: 'Hạng A',
  master: 'Kiện Tướng',
};

const POCKET_NAMES = [
  'Góc Trên Trái',
  'Lỗ Giữa Trên',
  'Góc Trên Phải',
  'Góc Dưới Trái',
  'Lỗ Giữa Dưới',
  'Góc Dưới Phải',
] as const;

const MODE_BADGE_TEXT: Record<BidaMode, string> = {
  '8ball': '8-BALL WPA',
  '9ball': '9-BALL PRO',
  carom: 'CAROM 3 BĂNG',
  practice: 'LUYỆN TẬP SOLO',
};

function readStoredCue(): CueId {
  try {
    const saved = globalThis.localStorage?.getItem(CUE_STORAGE_KEY);
    if (saved && PRO_CUES.some((c) => c.id === saved)) return saved as CueId;
  } catch {
    // Ignore storage access errors in strict sandboxes.
  }
  return 'predator_revo';
}

function writeStoredCue(id: CueId): void {
  try {
    globalThis.localStorage?.setItem(CUE_STORAGE_KEY, id);
  } catch {
    // Ignore storage quota or sandbox errors.
  }
}

function createRackForMode(mode: BidaMode): BidaBall[] {
  if (mode === 'carom') return createCaromRack();
  if (mode === '9ball') return createStandard9BallRack();
  return createStandard8BallRack();
}

function respotBallAtFootSpot(balls: BidaBall[], ballId: number, bounds: TableBounds = DEFAULT_TABLE_BOUNDS) {
  const ball = balls.find((b) => b.id === ballId);
  if (!ball) return;
  const tableWidth = bounds.cushionRight - bounds.cushionLeft;
  const centerY = bounds.cushionTop + (bounds.cushionBottom - bounds.cushionTop) / 2;

  ball.pocketed = false;
  ball.vx = 0;
  ball.vy = 0;
  ball.spinX = 0;
  ball.spinY = 0;
  ball.x = bounds.cushionLeft + tableWidth * 0.72;
  ball.y = centerY;

  let attempts = 0;
  while (
    attempts < 40 &&
    balls.some(
      (b) => b.id !== ballId && !b.pocketed && Math.hypot(b.x - ball.x, b.y - ball.y) < BALL_RADIUS * 2.15,
    )
  ) {
    attempts++;
    ball.x += BALL_RADIUS * 2.15;
    if (ball.x > bounds.cushionRight - BALL_RADIUS * 2) {
      ball.x = Math.max(
        bounds.cushionLeft + BALL_RADIUS * 2,
        bounds.cushionLeft + tableWidth * 0.72 - attempts * BALL_RADIUS,
      );
      ball.y += attempts % 2 === 0 ? BALL_RADIUS * 2.15 : -BALL_RADIUS * 2.15;
      ball.y = Math.max(
        bounds.cushionTop + BALL_RADIUS * 2,
        Math.min(bounds.cushionBottom - BALL_RADIUS * 2, ball.y),
      );
    }
  }
}

function findSmartAiCueSpot(
  balls: BidaBall[],
  kitchenOnly: boolean,
  bounds: TableBounds = DEFAULT_TABLE_BOUNDS,
): { x: number; y: number } {
  const tw = bounds.cushionRight - bounds.cushionLeft;
  const th = bounds.cushionBottom - bounds.cushionTop;
  const maxFrac = kitchenOnly ? 0.25 : 0.65;
  const candidates: { x: number; y: number }[] = [
    { x: bounds.cushionLeft + tw * 0.22, y: bounds.cushionTop + th * 0.5 },
    { x: bounds.cushionLeft + tw * 0.2, y: bounds.cushionTop + th * 0.32 },
    { x: bounds.cushionLeft + tw * 0.2, y: bounds.cushionTop + th * 0.68 },
    { x: bounds.cushionLeft + tw * maxFrac, y: bounds.cushionTop + th * 0.45 },
    { x: bounds.cushionLeft + tw * maxFrac, y: bounds.cushionTop + th * 0.55 },
  ];
  for (const pt of candidates) {
    if (validateCuePlacement(pt.x, pt.y, balls, bounds, kitchenOnly, 0).valid) {
      return pt;
    }
  }
  for (let gx = 0; gx < 10; gx++) {
    for (let gy = 0; gy < 6; gy++) {
      const x = bounds.cushionLeft + BALL_RADIUS * 2 + (tw * maxFrac - BALL_RADIUS * 2) * (gx / 9);
      const y = bounds.cushionTop + BALL_RADIUS * 2 + (th - BALL_RADIUS * 4) * (gy / 5);
      if (validateCuePlacement(x, y, balls, bounds, kitchenOnly, 0).valid) {
        return { x, y };
      }
    }
  }
  return { x: bounds.cushionLeft + tw * 0.24, y: bounds.cushionTop + th * 0.5 };
}

function describeSpinVi(spinX: number, spinY: number): string {
  const parts: string[] = [];
  if (Math.abs(spinY) >= 0.14) {
    parts.push(spinY > 0 ? `Trô +${Math.round(spinY * 100)}%` : `Kéo ${Math.round(spinY * 100)}%`);
  }
  if (Math.abs(spinX) >= 0.14) {
    parts.push(spinX > 0 ? 'Ép Phải' : 'Ép Trái');
  }
  return parts.length > 0 ? parts.join(' · ') : 'Tâm bi';
}

/* ============================================================================
 * Shared Canvas Painters (HiDPI Offscreen Table, 3D Balls, Pro Cue Stick)
 * ============================================================================ */

function drawDiamondSight(ctx: CanvasRenderingContext2D, cx: number, cy: number, gold: boolean) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.moveTo(0, -3.4);
  ctx.lineTo(3.4, 0);
  ctx.lineTo(0, 3.4);
  ctx.lineTo(-3.4, 0);
  ctx.closePath();
  ctx.fillStyle = gold ? '#f6d365' : '#f1ede2';
  ctx.fill();
  ctx.strokeStyle = gold ? '#8c6211' : '#8e8470';
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.restore();
}

function createOffscreenStaticTable(mode: BidaMode, dpr: number): HTMLCanvasElement {
  const bounds = DEFAULT_TABLE_BOUNDS;
  const w = bounds.width;
  const h = bounds.height;
  const off = document.createElement('canvas');
  off.width = Math.round(w * dpr);
  off.height = Math.round(h * dpr);
  const ctx = off.getContext('2d');
  if (!ctx) return off;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const isCarom = mode === 'carom';
  const isNine = mode === '9ball';
  const railW = bounds.cushionLeft;
  const innerW = bounds.cushionRight - bounds.cushionLeft;
  const innerH = bounds.cushionBottom - bounds.cushionTop;

  // 1. Outer Beveled Dark Mahogany & Walnut Frame
  const outerGrad = ctx.createLinearGradient(0, 0, 0, h);
  outerGrad.addColorStop(0, '#3a1d0e');
  outerGrad.addColorStop(0.18, '#532a15');
  outerGrad.addColorStop(0.5, '#3b1d0d');
  outerGrad.addColorStop(0.84, '#4c2612');
  outerGrad.addColorStop(1, '#261107');
  ctx.fillStyle = outerGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle wood-grain texture lines along mahogany rails
  ctx.save();
  ctx.strokeStyle = 'rgba(20, 8, 2, 0.24)';
  ctx.lineWidth = 1;
  for (let y = 3; y < h; y += 5) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.restore();

  // Outer chamfer specular highlight + carbon-trimmed inset rail lip
  ctx.strokeStyle = 'rgba(255, 224, 165, 0.24)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  ctx.strokeStyle = '#140905';
  ctx.lineWidth = 3;
  ctx.strokeRect(railW - 9, railW - 9, innerW + 18, innerH + 18);

  // Brushed brass mitered corner plates & subtle rail trim line
  ctx.strokeStyle = 'rgba(218, 178, 76, 0.42)';
  ctx.lineWidth = 1;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  // Recessed Brushed-Gold H2S Nameplate cleanly centered between diamond sights (zero overlap!)
  const plaqueX = isCarom ? w / 2 : bounds.cushionLeft + innerW * 0.3125;
  const plaqueY = 12.5;
  ctx.save();
  const plaqueGrad = ctx.createLinearGradient(plaqueX - 38, plaqueY - 5, plaqueX + 38, plaqueY + 5);
  plaqueGrad.addColorStop(0, '#a67921');
  plaqueGrad.addColorStop(0.5, '#f6dc84');
  plaqueGrad.addColorStop(1, '#9c6e18');
  ctx.fillStyle = plaqueGrad;
  ctx.fillRect(plaqueX - 36, plaqueY - 5.5, 72, 11);
  ctx.strokeStyle = '#331e07';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(plaqueX - 36, plaqueY - 5.5, 72, 11);
  ctx.fillStyle = '#241405';
  ctx.font = '900 6.5px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('H2S · BIÊN HÒA', plaqueX, plaqueY + 0.5);
  ctx.restore();

  // Corner gunmetal/brass decorative castings
  const corners: [number, number][] = [
    [0, 0],
    [w - 28, 0],
    [0, h - 28],
    [w - 28, h - 28],
  ];
  for (const [cx, cy] of corners) {
    const cg = ctx.createLinearGradient(cx, cy, cx + 28, cy + 28);
    cg.addColorStop(0, '#5a4a2b');
    cg.addColorStop(0.5, '#2b241d');
    cg.addColorStop(1, '#14110f');
    ctx.fillStyle = cg;
    ctx.fillRect(cx, cy, 28, 28);
    ctx.strokeStyle = 'rgba(230, 190, 88, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx + 1, cy + 1, 26, 26);
  }

  // 2. Accurate Rail Diamond Sights (Pool: 6 on top/bottom skipping middle pocket; Carom: 7!)
  const topBottomIndices = isCarom ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 5, 6, 7];
  for (const d of topBottomIndices) {
    const dx = bounds.cushionLeft + (innerW * d) / 8;
    drawDiamondSight(ctx, dx, 18, isCarom);
    drawDiamondSight(ctx, dx, h - 18, isCarom);
  }
  for (let d = 1; d <= 3; d++) {
    const dy = bounds.cushionTop + (innerH * d) / 4;
    drawDiamondSight(ctx, 18, dy, isCarom);
    drawDiamondSight(ctx, w - 18, dy, isCarom);
  }

  // 3. Inner Cushion Rubber Nose Bevel
  const cushionNoseColor = isCarom ? '#123e8f' : isNine ? '#075d47' : '#085645';
  ctx.fillStyle = cushionNoseColor;
  ctx.fillRect(bounds.cushionLeft - 6, bounds.cushionTop - 6, innerW + 12, innerH + 12);

  // 4. Tournament Simonis Felt Surface
  const feltBase = ctx.createRadialGradient(w * 0.5, h * 0.5, 40, w * 0.5, h * 0.5, innerW * 0.62);
  if (isCarom) {
    feltBase.addColorStop(0, '#1e60cc');
    feltBase.addColorStop(0.58, '#174ca8');
    feltBase.addColorStop(1, '#0f3376');
  } else if (isNine) {
    feltBase.addColorStop(0, '#0d8566');
    feltBase.addColorStop(0.58, '#096850');
    feltBase.addColorStop(1, '#054636');
  } else {
    feltBase.addColorStop(0, '#0f7a62');
    feltBase.addColorStop(0.58, '#0a604d');
    feltBase.addColorStop(1, '#063f33');
  }
  ctx.fillStyle = feltBase;
  ctx.fillRect(bounds.cushionLeft, bounds.cushionTop, innerW, innerH);

  // Subtle fine Simonis cloth weave micro-texture
  ctx.save();
  ctx.beginPath();
  ctx.rect(bounds.cushionLeft, bounds.cushionTop, innerW, innerH);
  ctx.clip();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.018)';
  ctx.lineWidth = 1;
  for (let x = bounds.cushionLeft; x <= bounds.cushionRight; x += 6) {
    ctx.beginPath();
    ctx.moveTo(x, bounds.cushionTop);
    ctx.lineTo(x, bounds.cushionBottom);
    ctx.stroke();
  }

  // Dual-Cone Overhead Championship LED Spotlight Pools
  const leftSpot = ctx.createRadialGradient(
    bounds.cushionLeft + innerW * 0.3,
    bounds.cushionTop + innerH * 0.5,
    12,
    bounds.cushionLeft + innerW * 0.3,
    bounds.cushionTop + innerH * 0.5,
    220,
  );
  leftSpot.addColorStop(0, 'rgba(255, 252, 236, 0.14)');
  leftSpot.addColorStop(0.55, 'rgba(255, 252, 236, 0.04)');
  leftSpot.addColorStop(1, 'rgba(255, 252, 236, 0)');
  ctx.fillStyle = leftSpot;
  ctx.fillRect(bounds.cushionLeft, bounds.cushionTop, innerW, innerH);

  const rightSpot = ctx.createRadialGradient(
    bounds.cushionLeft + innerW * 0.7,
    bounds.cushionTop + innerH * 0.5,
    12,
    bounds.cushionLeft + innerW * 0.7,
    bounds.cushionTop + innerH * 0.5,
    220,
  );
  rightSpot.addColorStop(0, 'rgba(255, 252, 236, 0.14)');
  rightSpot.addColorStop(0.55, 'rgba(255, 252, 236, 0.04)');
  rightSpot.addColorStop(1, 'rgba(255, 252, 236, 0)');
  ctx.fillStyle = rightSpot;
  ctx.fillRect(bounds.cushionLeft, bounds.cushionTop, innerW, innerH);

  // Subtle H2S Tournament Felt Watermark Emblem in Center
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 42, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.font = '900 13px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('H2S PRO', 0, -4);
  ctx.font = '700 7.5px Inter, system-ui, sans-serif';
  ctx.fillText('BIÊN HÒA', 0, 10);
  ctx.restore();

  // Head-string baulk line + spots
  const kitchenX = bounds.cushionLeft + innerW * 0.25;
  const centerY = bounds.cushionTop + innerH / 2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(kitchenX, bounds.cushionTop);
  ctx.lineTo(kitchenX, bounds.cushionBottom);
  ctx.stroke();

  if (isCarom) {
    // 3 International UMB Carom spots
    const spots: [number, number][] = [
      [kitchenX, centerY],
      [kitchenX, centerY - 40],
      [kitchenX, centerY + 40],
      [bounds.cushionLeft + innerW * 0.5, centerY],
      [bounds.cushionLeft + innerW * 0.75, centerY],
    ];
    for (const [sx, sy] of spots) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
      ctx.beginPath();
      ctx.arc(sx, sy, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Head spot & foot spot
    const footX = bounds.cushionLeft + innerW * (isNine ? 0.7 : 0.72);
    for (const sx of [kitchenX, footX]) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
      ctx.beginPath();
      ctx.arc(sx, centerY, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Deep Inner Cushion Drop Shadow along all 4 rails
  const shadowSize = 13;
  const topSh = ctx.createLinearGradient(0, bounds.cushionTop, 0, bounds.cushionTop + shadowSize);
  topSh.addColorStop(0, 'rgba(0, 0, 0, 0.48)');
  topSh.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = topSh;
  ctx.fillRect(bounds.cushionLeft, bounds.cushionTop, innerW, shadowSize);

  const botSh = ctx.createLinearGradient(0, bounds.cushionBottom, 0, bounds.cushionBottom - shadowSize);
  botSh.addColorStop(0, 'rgba(0, 0, 0, 0.42)');
  botSh.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = botSh;
  ctx.fillRect(bounds.cushionLeft, bounds.cushionBottom - shadowSize, innerW, shadowSize);

  const leftSh = ctx.createLinearGradient(bounds.cushionLeft, 0, bounds.cushionLeft + shadowSize, 0);
  leftSh.addColorStop(0, 'rgba(0, 0, 0, 0.45)');
  leftSh.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = leftSh;
  ctx.fillRect(bounds.cushionLeft, bounds.cushionTop, shadowSize, innerH);

  const rightSh = ctx.createLinearGradient(bounds.cushionRight, 0, bounds.cushionRight - shadowSize, 0);
  rightSh.addColorStop(0, 'rgba(0, 0, 0, 0.42)');
  rightSh.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = rightSh;
  ctx.fillRect(bounds.cushionRight - shadowSize, bounds.cushionTop, shadowSize, innerH);

  ctx.restore();

  // Crisp Cushion Inner Edge Bevel Stroke
  ctx.strokeStyle = isCarom ? 'rgba(147, 197, 253, 0.25)' : 'rgba(110, 231, 183, 0.22)';
  ctx.lineWidth = 1.25;
  ctx.strokeRect(bounds.cushionLeft + 0.5, bounds.cushionTop + 0.5, innerW - 1, innerH - 1);

  // 5. Pocket Jaws & Deep Stitched Leather Drop Pockets (Pool Modes)
  if (!isCarom) {
    const pockets = createStandardPockets(bounds);
    for (const p of pockets) {
      // Stitched dark leather outer collar
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius + 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#1b110a';
      ctx.fill();
      ctx.strokeStyle = '#c89b3c';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Inner leather rim
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius + 1.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 224, 155, 0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Deep radial drop well
      const well = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, p.radius);
      well.addColorStop(0, '#020305');
      well.addColorStop(0.7, '#090b10');
      well.addColorStop(1, '#1a1e28');
      ctx.fillStyle = well;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  return off;
}

function drawProCueStick(
  ctx: CanvasRenderingContext2D,
  tipX: number,
  tipY: number,
  dirX: number,
  dirY: number,
  length: number,
  cue: ProCueSpec,
  withShadow: boolean,
) {
  const angle = Math.atan2(dirY, dirX);
  ctx.save();
  ctx.translate(tipX, tipY);
  ctx.rotate(angle);

  // Cue extends backwards along negative X from (0, 0) to (-length, 0)
  const tipLen = 3.5;
  const ferruleLen = 6;
  const shaftEnd = -length * 0.56;
  const jointLen = 7;
  const wrapStart = -length * 0.66;
  const wrapEnd = -length * 0.87;
  const bumperStart = -length + 5;

  const tipHalf = 2.1;
  const buttHalf = 4.6;
  const halfAt = (x: number) => tipHalf + (buttHalf - tipHalf) * Math.min(1, Math.max(0, -x / length));

  // Soft felt drop shadow under cue stick
  if (withShadow) {
    ctx.save();
    ctx.translate(2, 6);
    ctx.beginPath();
    ctx.moveTo(0, -tipHalf);
    ctx.lineTo(-length, -buttHalf);
    ctx.lineTo(-length, buttHalf);
    ctx.lineTo(0, tipHalf);
    ctx.closePath();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.fill();
    ctx.restore();
  }

  // Tapered Main Shaft
  const shaftGrad = ctx.createLinearGradient(0, -buttHalf, 0, buttHalf);
  shaftGrad.addColorStop(0, cue.shaftTop);
  shaftGrad.addColorStop(0.55, cue.shaftMid);
  shaftGrad.addColorStop(1, cue.shaftBot);
  ctx.fillStyle = shaftGrad;
  ctx.beginPath();
  ctx.moveTo(-(tipLen + ferruleLen), -halfAt(-(tipLen + ferruleLen)));
  ctx.lineTo(shaftEnd, -halfAt(shaftEnd));
  ctx.lineTo(shaftEnd, halfAt(shaftEnd));
  ctx.lineTo(-(tipLen + ferruleLen), halfAt(-(tipLen + ferruleLen)));
  ctx.closePath();
  ctx.fill();

  // Butt Section (behind joint)
  const buttGrad = ctx.createLinearGradient(0, -buttHalf, 0, buttHalf);
  buttGrad.addColorStop(0, cue.buttLight);
  buttGrad.addColorStop(0.5, cue.buttDark);
  buttGrad.addColorStop(1, '#06070a');
  ctx.fillStyle = buttGrad;
  ctx.beginPath();
  ctx.moveTo(shaftEnd, -halfAt(shaftEnd));
  ctx.lineTo(bumperStart, -halfAt(bumperStart));
  ctx.lineTo(bumperStart, halfAt(bumperStart));
  ctx.lineTo(shaftEnd, halfAt(shaftEnd));
  ctx.closePath();
  ctx.fill();

  // Decorative Diamond Inlays on Butt Forearm
  const inlayX1 = shaftEnd - jointLen - 11;
  const inlayX2 = shaftEnd - jointLen - 22;
  ctx.fillStyle = cue.inlayColor;
  for (const ix of [inlayX1, inlayX2]) {
    ctx.beginPath();
    ctx.moveTo(ix + 4.5, 0);
    ctx.lineTo(ix, -2.1);
    ctx.lineTo(ix - 4.5, 0);
    ctx.lineTo(ix, 2.1);
    ctx.closePath();
    ctx.fill();
  }

  // Leather / Irish Linen Grip Wrap
  ctx.fillStyle = cue.wrapColor;
  ctx.beginPath();
  ctx.moveTo(wrapStart, -halfAt(wrapStart));
  ctx.lineTo(wrapEnd, -halfAt(wrapEnd));
  ctx.lineTo(wrapEnd, halfAt(wrapEnd));
  ctx.lineTo(wrapStart, halfAt(wrapStart));
  ctx.closePath();
  ctx.fill();

  // Brushed Brass / Metallic Joint Collar + Accent Rings
  ctx.fillStyle = cue.jointColor;
  ctx.fillRect(shaftEnd - jointLen, -halfAt(shaftEnd), jointLen, halfAt(shaftEnd) * 2);
  ctx.fillRect(wrapStart - 1.5, -halfAt(wrapStart), 2, halfAt(wrapStart) * 2);
  ctx.fillRect(wrapEnd - 1.5, -halfAt(wrapEnd), 2, halfAt(wrapEnd) * 2);

  // Ivory Ferrule
  ctx.fillStyle = '#f8f5ee';
  ctx.beginPath();
  ctx.moveTo(-tipLen, -halfAt(-tipLen));
  ctx.lineTo(-(tipLen + ferruleLen), -halfAt(-(tipLen + ferruleLen)));
  ctx.lineTo(-(tipLen + ferruleLen), halfAt(-(tipLen + ferruleLen)));
  ctx.lineTo(-tipLen, halfAt(-tipLen));
  ctx.closePath();
  ctx.fill();

  // Kamui Blue Chalked Leather Tip
  ctx.fillStyle = cue.tipColor;
  ctx.beginPath();
  ctx.arc(-tipLen + 1.2, 0, tipHalf, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(-tipLen, tipHalf);
  ctx.lineTo(-tipLen, -tipHalf);
  ctx.closePath();
  ctx.fill();

  // Rubber Butt Bumper
  ctx.fillStyle = '#111318';
  ctx.fillRect(-length, -buttHalf * 0.92, 5, buttHalf * 1.84);

  // Subtle top specular highlight along cue shaft
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-(tipLen + ferruleLen), -tipHalf * 0.55);
  ctx.lineTo(bumperStart, -buttHalf * 0.45);
  ctx.stroke();

  ctx.restore();
}

function drawProBall(
  ctx: CanvasRenderingContext2D,
  ball: BidaBall,
  mode: BidaMode,
  opts: {
    scale?: number;
    alpha?: number;
    legalGlow?: boolean;
    shooterRing?: boolean;
    isLowest9?: boolean;
  } = {},
) {
  const scale = opts.scale ?? 1;
  const alpha = opts.alpha ?? 1;
  const r = BALL_RADIUS * scale;
  if (r <= 0.5) return;

  const isCarom = mode === 'carom';
  const roll = ball.rollAngle ?? 0;
  const ax = ball.rollAxisX ?? 0;
  const ay = ball.rollAxisY ?? 1;

  ctx.save();
  ctx.globalAlpha = alpha;

  // 1. Soft Directional Drop Shadow on Felt
  const shGrad = ctx.createRadialGradient(
    ball.x + 2.4 * scale,
    ball.y + 3.1 * scale,
    r * 0.25,
    ball.x + 2.4 * scale,
    ball.y + 3.1 * scale,
    r * 1.15,
  );
  shGrad.addColorStop(0, 'rgba(0, 0, 0, 0.42)');
  shGrad.addColorStop(0.7, 'rgba(0, 0, 0, 0.18)');
  shGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = shGrad;
  ctx.beginPath();
  ctx.arc(ball.x + 2.4 * scale, ball.y + 3.1 * scale, r * 1.15, 0, Math.PI * 2);
  ctx.fill();

  // 2. Clipped Sphere Body
  ctx.save();
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, r, 0, Math.PI * 2);
  ctx.clip();

  if (isCarom) {
    // Authentic UNNUMBERED Aramith Pro-Cup Carom Balls (White / Yellow / Red)
    const baseGrad = ctx.createRadialGradient(
      ball.x - r * 0.34,
      ball.y - r * 0.34,
      r * 0.1,
      ball.x,
      ball.y,
      r * 1.05,
    );
    if (ball.id === 0) {
      baseGrad.addColorStop(0, '#ffffff');
      baseGrad.addColorStop(0.65, '#f2eee4');
      baseGrad.addColorStop(1, '#c7bfb0');
    } else if (ball.id === 1) {
      baseGrad.addColorStop(0, '#fef9c3');
      baseGrad.addColorStop(0.55, '#facc15');
      baseGrad.addColorStop(1, '#a16207');
    } else {
      baseGrad.addColorStop(0, '#f87171');
      baseGrad.addColorStop(0.52, '#dc2626');
      baseGrad.addColorStop(1, '#7f1d1d');
    }
    ctx.fillStyle = baseGrad;
    ctx.fillRect(ball.x - r, ball.y - r, r * 2, r * 2);

    // Rotating Crimson Pro-Cup Spin Dots on White & Yellow Carom Cue Balls
    if (ball.id === 0 || ball.id === 1) {
      const dotAngles = [0, 2.094, 4.188];
      for (const offset of dotAngles) {
        const theta = roll + offset + ball.id * 1.1;
        const projX = Math.sin(theta) * (ay * 0.72 + 0.25) * r * 0.56;
        const projY = Math.cos(theta) * (ax * 0.72 + 0.25) * r * 0.56;
        if (Math.hypot(projX, projY) < r * 0.78) {
          ctx.fillStyle = ball.id === 0 ? 'rgba(220, 38, 38, 0.84)' : 'rgba(185, 28, 28, 0.72)';
          ctx.beginPath();
          ctx.arc(ball.x + projX, ball.y + projY, 1.35 * scale, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  } else if (ball.id === 0) {
    // Pool Cue Ball: Glossy Ivory + Rotating Aramith Red Spin Dot
    const cueGrad = ctx.createRadialGradient(
      ball.x - r * 0.35,
      ball.y - r * 0.35,
      r * 0.1,
      ball.x,
      ball.y,
      r * 1.05,
    );
    cueGrad.addColorStop(0, '#ffffff');
    cueGrad.addColorStop(0.62, '#f2eee4');
    cueGrad.addColorStop(1, '#c1b9a9');
    ctx.fillStyle = cueGrad;
    ctx.fillRect(ball.x - r, ball.y - r, r * 2, r * 2);

    const sx = Math.sin(roll) * r * 0.48;
    const sy = Math.cos(roll * 0.85) * r * 0.42;
    ctx.fillStyle = 'rgba(220, 38, 38, 0.82)';
    ctx.beginPath();
    ctx.arc(ball.x + sx, ball.y + sy, 1.45 * scale, 0, Math.PI * 2);
    ctx.fill();
  } else if (ball.type === 'stripe') {
    // TRUE 3D STRIPED BALL (9-15): Glossy Ivory Sphere + Vivid Clipped Equatorial Stripe Band!
    const ivoryGrad = ctx.createRadialGradient(
      ball.x - r * 0.32,
      ball.y - r * 0.32,
      r * 0.12,
      ball.x,
      ball.y,
      r * 1.05,
    );
    ivoryGrad.addColorStop(0, '#ffffff');
    ivoryGrad.addColorStop(0.68, '#f5f1e6');
    ivoryGrad.addColorStop(1, '#cfc8b8');
    ctx.fillStyle = ivoryGrad;
    ctx.fillRect(ball.x - r, ball.y - r, r * 2, r * 2);

    // Clipped Equatorial Vivid Colored Stripe Band (tilted/rolled subtly!)
    ctx.save();
    ctx.translate(ball.x, ball.y);
    ctx.rotate(ball.id * 0.55 + roll * 0.45);
    const bandHalf = r * 0.54;
    const bandGrad = ctx.createLinearGradient(0, -bandHalf, 0, bandHalf);
    bandGrad.addColorStop(0, ball.color);
    bandGrad.addColorStop(0.5, ball.color);
    bandGrad.addColorStop(1, ball.color);
    ctx.fillStyle = bandGrad;
    ctx.fillRect(-r - 1, -bandHalf, r * 2 + 2, bandHalf * 2);
    // Crisp dark micro-edge separating ivory cap & colored band
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.16)';
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.moveTo(-r, -bandHalf);
    ctx.lineTo(r, -bandHalf);
    ctx.moveTo(-r, bandHalf);
    ctx.lineTo(r, bandHalf);
    ctx.stroke();
    ctx.restore();
  } else {
    // Solid Pool Ball (1-7, 8)
    const solidGrad = ctx.createRadialGradient(
      ball.x - r * 0.36,
      ball.y - r * 0.36,
      r * 0.08,
      ball.x,
      ball.y,
      r * 1.08,
    );
    solidGrad.addColorStop(0, ball.id === 8 ? '#475569' : '#ffffff');
    solidGrad.addColorStop(0.24, ball.color);
    solidGrad.addColorStop(0.78, ball.color);
    solidGrad.addColorStop(1, '#07090e');
    ctx.fillStyle = solidGrad;
    ctx.fillRect(ball.x - r, ball.y - r, r * 2, r * 2);
  }

  // Crisp White Number Medallion & Bold Number (Pool object balls 1-15 ONLY)
  if (!isCarom && ball.id > 0) {
    ctx.fillStyle = '#faf8f2';
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, 4.15 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#09090b';
    ctx.font = `900 ${Math.max(5, 6.2 * scale)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(ball.number), ball.x, ball.y + 0.45 * scale);
  }

  // 3. Universal Phenolic 3D Spherical Shading + Overhead LED Specular Catchlight
  const hemiShade = ctx.createRadialGradient(
    ball.x - r * 0.32,
    ball.y - r * 0.32,
    r * 0.25,
    ball.x + r * 0.12,
    ball.y + r * 0.14,
    r * 1.08,
  );
  hemiShade.addColorStop(0, 'rgba(255, 255, 255, 0)');
  hemiShade.addColorStop(0.58, 'rgba(0, 0, 0, 0.04)');
  hemiShade.addColorStop(1, 'rgba(0, 0, 0, 0.38)');
  ctx.fillStyle = hemiShade;
  ctx.fillRect(ball.x - r, ball.y - r, r * 2, r * 2);

  // Sharp Overhead LED Glint
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.beginPath();
  ctx.ellipse(ball.x - r * 0.32, ball.y - r * 0.36, r * 0.28, r * 0.17, -Math.PI / 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore(); // end clip

  // Subtle sphere rim outline so dark 8-ball & white cue stay razor-crisp
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, r, 0, Math.PI * 2);
  ctx.stroke();

  // Optional Subtle Legal Target Halo / Lowest 9-Ball Ring / Active Carom Cue Ring
  if (opts.shooterRing) {
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, r + 3.2, 0, Math.PI * 2);
    ctx.stroke();
  } else if (opts.legalGlow) {
    ctx.strokeStyle = opts.isLowest9 ? '#38bdf8' : 'rgba(250, 204, 21, 0.72)';
    ctx.lineWidth = opts.isLowest9 ? 1.8 : 1.3;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, r + 3, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

/* ============================================================================
 * Subcomponents (MiniBallPill, CuePreviewCanvas, Safe Leaderboard Tab)
 * ============================================================================ */

function MiniBallPill({ num, pocketed }: { num: number; pocketed: boolean }) {
  const info = BALL_COLORS[num] ?? { color: '#ffffff', type: 'solid' };
  const isStripe = info.type === 'stripe';
  return (
    <span
      className={`bida-mini-ball ${pocketed ? 'is-pocketed' : ''}`}
      style={{ backgroundColor: isStripe ? '#f5f1e6' : info.color }}
      title={`Bi ${num} (${info.type === 'solid' ? 'Trơn' : info.type === 'stripe' ? 'Khoang' : 'Bi 8'})${pocketed ? ' · Đã vào lỗ' : ' · Còn trên bàn'}`}
    >
      {isStripe ? <span className="bida-mini-ball-stripe" style={{ backgroundColor: info.color }} /> : null}
      <span className="bida-mini-ball-num">{num}</span>
    </span>
  );
}

function CuePreviewCanvas({ cue }: { cue: ProCueSpec }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const logicalW = 260;
    const logicalH = 44;
    canvas.width = Math.round(logicalW * dpr);
    canvas.height = Math.round(logicalH * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, logicalW, logicalH);
    // Draw horizontal cue pointing right: tip near x=248, butt near x=12
    drawProCueStick(ctx, 246, logicalH / 2, 1, 0, 232, cue, true);
  }, [cue]);

  return <canvas ref={ref} className="bida-cue-canvas" aria-label={`Minh họa cơ ${cue.name}`} />;
}

function BidaLeaderboardContent({
  me,
  data,
  isLoading,
  isError,
}: {
  me: Me;
  data?: BidaRecordsResponse;
  isLoading?: boolean;
  isError?: boolean;
}) {
  const leaders = data?.leaderboard ?? [];
  const history = data?.history ?? [];

  return (
    <div className="bida-lb-grid">
      <section className="bida-lb-panel">
        <h3>
          <Trophy size={16} /> Top Cơ Thủ H2S · Biên Hòa
        </h3>
        {isLoading ? (
          <div className="bida-lb-empty">Đang tải bảng vàng giải đấu H2S…</div>
        ) : leaders.length > 0 ? (
          <ol className="bida-lb-list">
            {leaders.map((entry, idx) => (
              <li key={entry.id} className="bida-lb-row">
                <span style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                  <span className={`bida-rank-pill ${idx < 3 ? `rank-${idx + 1}` : ''}`}>{idx + 1}</span>
                  <strong style={{ color: '#f8f5ee', fontSize: 13 }}>{entry.name}</strong>
                </span>
                <span className="bida-mode-tag tag-finals">{entry.wins} trận thắng</span>
              </li>
            ))}
          </ol>
        ) : (
          <div className="bida-lb-empty">
            {isError
              ? 'Chưa thể kết nối máy chủ xếp hạng. Hãy đấu trực tuyến tại Bàn 04 để cập nhật thành tích!'
              : 'Chưa có trận xếp hạng nào tuần này. Hãy tạo Bàn 04 Online để ghi danh lên Bảng Vàng H2S!'}
          </div>
        )}
      </section>

      <section className="bida-lb-panel">
        <h3>
          <Award size={16} /> Lịch Sử Thi Đấu Của Bạn
        </h3>
        {isLoading ? (
          <div className="bida-lb-empty">Đang đồng bộ lịch sử trận đấu…</div>
        ) : history.length > 0 ? (
          <ul className="bida-lb-list">
            {history.slice(0, 6).map((m) => {
              const won = m.winner_id === me.id;
              return (
                <li key={m.id} className="bida-lb-row">
                  <div className="bida-online-row-meta">
                    <strong>
                      {m.host} vs {m.guest}
                    </strong>
                    <span>
                      {m.mode === 'carom' ? 'Carom 3 Băng' : 'Pool 8-Ball'} ·{' '}
                      {new Date(m.finished_at).toLocaleDateString('vi-VN')}
                    </span>
                  </div>
                  <span className={`bida-mode-tag ${won ? 'tag-8ball' : 'tag-9ball'}`}>
                    {won ? 'Thắng' : 'Thua'}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="bida-lb-empty">
            Bạn chưa có trận Online nào được ghi nhận. Các trận 1v1 trực tuyến (tối thiểu 2 cơ) sẽ tự động lưu
            vào bảng thành tích CLB!
          </div>
        )}
      </section>
    </div>
  );
}

function BidaLeaderboardWithQuery({ me }: { me: Me }) {
  const records = useQuery({
    queryKey: ['bida-records'],
    queryFn: () => api<BidaRecordsResponse>('/api/bida/records'),
    retry: false,
  });
  return (
    <BidaLeaderboardContent
      me={me}
      data={records.data}
      isLoading={records.isLoading}
      isError={records.isError}
    />
  );
}

function BidaLeaderboardTab({ me }: { me: Me }) {
  const queryClient = useContext(QueryClientContext);
  if (!queryClient) {
    return <BidaLeaderboardContent me={me} />;
  }
  return <BidaLeaderboardWithQuery me={me} />;
}

/* ============================================================================
 * Main Component: BidaArenaPanel
 * ============================================================================ */

export function BidaArenaPanel({ me, onClose }: { me: Me; onClose: () => void }) {
  const bidaIntent = useUi((s) => s.bidaIntent);
  const setBidaIntent = useUi((s) => s.setBidaIntent);

  // Lobby & Customization State
  const [activeTab, setActiveTab] = useState<LobbyTab>('lobby');
  const [highlightedTableId, setHighlightedTableId] = useState<string | null>(null);
  const [aiDifficulty, setAiDifficulty] = useState<BidaAiDifficulty>('pro');
  const [equippedCueId, setEquippedCueId] = useState<CueId>(readStoredCue);
  const [serverTables, setServerTables] = useState<TableSummary[]>([]);
  const [creating, setCreating] = useState(false);
  const [tableName, setTableName] = useState(`Bàn H2S · ${me.displayName}`);
  const [createMode, setCreateMode] = useState<'online_8ball' | 'online_9ball' | 'online_carom' | 'local_2p'>(
    'online_8ball',
  );

  // Active Match & Shot State
  const [activeMatch, setActiveMatch] = useState<ActiveMatch | null>(null);
  const [aimAngle, setAimAngle] = useState(0);
  const [power, setPower] = useState(55);
  const [spinX, setSpinX] = useState(0);
  const [spinY, setSpinY] = useState(0);
  const [calledPocket, setCalledPocket] = useState<number | null>(null);
  const [placingCue, setPlacingCue] = useState(false);
  const [fineAim, setFineAim] = useState(false);
  const [shiftHeld, setShiftHeld] = useState(false);
  const [isCharging, setIsCharging] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [opponentAim, setOpponentAim] = useState(0);
  const [opponentSpin, setOpponentSpin] = useState({ spinX: 0, spinY: 0 });
  const [caromLive, setCaromLive] = useState<{ cushions: number; hitCount: number }>({
    cushions: 0,
    hitCount: 0,
  });
  const [clockSec, setClockSec] = useState<number | null>(null);
  const [eventBanner, setEventBanner] = useState<EventBanner | null>(null);
  const [winModal, setWinModal] = useState<{ winnerId: string; winnerName: string; reason: string } | null>(
    null,
  );

  const equippedCue = useMemo(
    () => PRO_CUES.find((c) => c.id === equippedCueId) ?? PRO_CUES[1]!,
    [equippedCueId],
  );

  // Synchronous Refs for 60 FPS Canvas & Zero-Race Controls
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const staticTableRef = useRef<{ mode: BidaMode; dpr: number; canvas: HTMLCanvasElement } | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const ballsRef = useRef<BidaBall[]>([]);
  const activeMatchRef = useRef<ActiveMatch | null>(null);
  activeMatchRef.current = activeMatch;

  const isSimulatingRef = useRef(false);
  const aimAngleRef = useRef(aimAngle);
  aimAngleRef.current = aimAngle;
  const powerRef = useRef(power);
  powerRef.current = power;
  const spinXRef = useRef(spinX);
  spinXRef.current = spinX;
  const spinYRef = useRef(spinY);
  spinYRef.current = spinY;
  const calledPocketRef = useRef<number | null>(calledPocket);
  calledPocketRef.current = calledPocket;
  const fineAimRef = useRef(fineAim);
  fineAimRef.current = fineAim;
  const placingCueRef = useRef(placingCue);
  placingCueRef.current = placingCue;
  const hoverPosRef = useRef<{ x: number; y: number } | null>(null);
  const chargingRef = useRef(false);
  const touchControlsActive = useDevice((s) => s.touchControlsActive);
  const mobileFineStartXRef = useRef<number | null>(null);
  const mobilePowerDragRef = useRef<{ active: boolean; cancelled: boolean }>({
    active: false,
    cancelled: false,
  });
  const powerDirectionRef = useRef<1 | -1>(1);
  const simulationRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pocketAnimsRef = useRef<PocketDropAnim[]>([]);
  const particlesRef = useRef<TableParticle[]>([]);
  const strikeAnimRef = useRef<StrikeAnimation | null>(null);
  const lastAimSentAtRef = useRef(0);
  const lastSoundAtRef = useRef<{ hit: number; cushion: number }>({ hit: 0, cushion: 0 });
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bannerSeqRef = useRef(1);
  const drawTableRef = useRef<() => void>(() => undefined);
  const shotHandlerRef = useRef<
    (
      angle: number,
      shotPower: number,
      shooterId: string,
      sX?: number,
      sY?: number,
      cueBallId?: number,
      targetPocket?: number | null,
    ) => void
  >(() => undefined);
  const keyboardHandlersRef = useRef({
    down: (_event: KeyboardEvent) => {},
    up: (_event: KeyboardEvent) => {},
  });

  const showBanner = useCallback((tone: EventBanner['tone'], text: string) => {
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    setEventBanner({ id: bannerSeqRef.current++, tone, text });
    bannerTimerRef.current = setTimeout(() => {
      setEventBanner(null);
    }, 2600);
  }, []);

  const spawnChalkBurst = useCallback((x: number, y: number, angle: number) => {
    for (let i = 0; i < 8; i++) {
      const spread = (Math.random() - 0.5) * 1.4;
      const spd = 0.4 + Math.random() * 1.2;
      particlesRef.current.push({
        x: x - Math.cos(angle) * BALL_RADIUS,
        y: y - Math.sin(angle) * BALL_RADIUS,
        vx: Math.cos(angle + Math.PI + spread) * spd,
        vy: Math.sin(angle + Math.PI + spread) * spd,
        r: 1.5 + Math.random() * 2.2,
        color: 'rgba(125, 211, 252, 0.72)',
        life: 0,
        maxLife: 18 + Math.random() * 12,
      });
    }
  }, []);

  const spawnImpactSparks = useCallback((x: number, y: number) => {
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 1.0 + Math.random() * 1.8;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: 1.2 + Math.random() * 1.1,
        color: 'rgba(254, 240, 138, 0.9)',
        life: 0,
        maxLife: 11 + Math.random() * 6,
      });
    }
  }, []);

  // Consume in-world bidaIntent (Bàn 01..04, Giá Cơ Carbon Pro, Bảng Tỉ Số)
  useEffect(() => {
    if (!bidaIntent) return;
    if (bidaIntent.tab) {
      setActiveTab(bidaIntent.tab);
    }
    if (bidaIntent.tableId) {
      setHighlightedTableId(bidaIntent.tableId);
    }
    if (bidaIntent.mode === '9ball') setCreateMode('online_9ball');
    else if (bidaIntent.mode === 'carom') setCreateMode('online_carom');
    else if (bidaIntent.mode === '8ball') setCreateMode('online_8ball');
    setBidaIntent(null);
  }, [bidaIntent, setBidaIntent]);

  const sendAimThrottled = useCallback(
    (
      tableId: string,
      angle: number,
      sX = spinXRef.current,
      sY = spinYRef.current,
      pocket = calledPocketRef.current,
    ) => {
      if (!net.isConnected()) return;
      const now = performance.now();
      // Server `ws.bida.aim` refills at 15/sec; 80ms (~12.5 Hz) prevents continuous mobile fine-aim drags from rate-limiting.
      if (now - lastAimSentAtRef.current < 80) return;
      lastAimSentAtRef.current = now;
      net.send('bida:aim', {
        tableId,
        angle,
        spinX: sX,
        spinY: sY,
        calledPocket: pocket,
      });
    },
    [],
  );

  // Determine turn ownership & active cue ball ID
  const mySessionId = net.room?.sessionId ?? 'me';
  const isMyTurn = Boolean(
    activeMatch &&
    !activeMatch.spectating &&
    activeMatch.status === 'playing' &&
    (activeMatch.mode === 'practice' ||
      activeMatch.isLocal2P ||
      (activeMatch.isAi && activeMatch.turn === 'me') ||
      activeMatch.turn === mySessionId ||
      (!activeMatch.guestId && activeMatch.hostId === mySessionId)),
  );

  const isHostTurn = useMemo(() => {
    if (!activeMatch) return true;
    if (activeMatch.isLocal2P) return activeMatch.turn === 'p1';
    if (activeMatch.online) return activeMatch.turn === activeMatch.hostId;
    return activeMatch.turn === 'me';
  }, [activeMatch]);

  const activeShooterCueId = useMemo(() => {
    if (!activeMatch) return 0;
    if (activeMatch.mode === 'carom') {
      if (typeof activeMatch.shooterCueId === 'number') return activeMatch.shooterCueId;
      return isHostTurn ? 0 : 1;
    }
    return 0;
  }, [activeMatch, isHostTurn]);

  const currentLegalTargetIds = useMemo(() => {
    if (!activeMatch) return [];
    const balls = ballsRef.current.length > 0 ? ballsRef.current : activeMatch.balls;
    if (activeMatch.mode === 'carom') {
      return [0, 1, 2].filter((id) => id !== activeShooterCueId);
    }
    if (activeMatch.mode === '9ball') {
      const lowest = getLowestBallId(balls);
      return lowest !== null ? [lowest] : [];
    }
    if (activeMatch.mode === '8ball') {
      const grp = isHostTurn ? activeMatch.hostGroup : activeMatch.guestGroup;
      return getLegalTargetsForGroup(balls, grp ?? null);
    }
    return balls.filter((b) => b.id > 0 && !b.pocketed).map((b) => b.id);
  }, [activeMatch, activeShooterCueId, isHostTurn]);

  const needsCallPocket = Boolean(
    activeMatch &&
    activeMatch.mode === '8ball' &&
    isMyTurn &&
    !isSimulating &&
    !placingCue &&
    currentLegalTargetIds.length === 1 &&
    currentLegalTargetIds[0] === 8,
  );

  // Online WebSocket Event Subscriptions
  useEffect(() => {
    net.send('bida:get_tables', {});

    const unsubTables = net.onRoomMessage<TableSummary[]>('bida:tables_update', (list) => {
      if (Array.isArray(list)) {
        setServerTables(list);
      }
    });

    const unsubJoined = net.onRoomMessage<ActiveMatch>('bida:table_joined', (match) => {
      ballsRef.current = match.balls;
      isSimulatingRef.current = false;
      setIsSimulating(false);
      setPlacingCue(false);
      setCalledPocket(match.calledPocket ?? null);
      setCaromLive({ cushions: match.caromCushions ?? 0, hitCount: 0 });
      setActiveMatch({ ...match, online: true });
      setWinModal(null);
    });

    const unsubStart = net.onRoomMessage<ActiveMatch>('bida:table_start', (match) => {
      if (simulationRef.current !== null) clearInterval(simulationRef.current);
      simulationRef.current = null;
      ballsRef.current = match.balls;
      const sim = Boolean(match.simulating);
      isSimulatingRef.current = sim;
      setIsSimulating(sim);
      const isMine =
        !match.spectating &&
        match.status === 'playing' &&
        (match.turn === (net.room?.sessionId ?? 'me') || match.mode === 'practice');
      setPlacingCue(Boolean(match.ballInHand && isMine && match.mode !== 'carom'));
      setCalledPocket(match.calledPocket ?? null);
      setCaromLive({ cushions: match.caromCushions ?? 0, hitCount: 0 });
      setActiveMatch({ ...match, online: true });
      setWinModal(null);
      play('pop');
    });

    const unsubCuePlaced = net.onRoomMessage<{
      shooterId: string;
      x: number;
      y: number;
      balls: BidaBall[];
      ballInHand?: boolean;
      ballInHandKitchen?: boolean;
    }>('bida:cue_placed', (msg) => {
      ballsRef.current = msg.balls;
      play('bida_place');
      if (activeMatchRef.current) {
        setActiveMatch({
          ...activeMatchRef.current,
          balls: msg.balls,
          ballInHand: msg.ballInHand ?? activeMatchRef.current.ballInHand,
          ballInHandKitchen: msg.ballInHandKitchen ?? activeMatchRef.current.ballInHandKitchen,
        });
      }
    });

    const unsubOpponentAim = net.onRoomMessage<{
      angle: number;
      power?: number;
      spinX?: number;
      spinY?: number;
      calledPocket?: number | null;
    }>('bida:opponent_aim', (msg) => {
      setOpponentAim(msg.angle);
      setOpponentSpin({
        spinX: typeof msg.spinX === 'number' ? msg.spinX : 0,
        spinY: typeof msg.spinY === 'number' ? msg.spinY : 0,
      });
      if (msg.calledPocket !== undefined) {
        setCalledPocket(msg.calledPocket);
      }
    });

    const unsubShotExecuted = net.onRoomMessage<{
      shooterId: string;
      shooterCueId?: number;
      angle: number;
      power: number;
      spinX?: number;
      spinY?: number;
      calledPocket?: number | null;
    }>('bida:shot_executed', (msg) => {
      shotHandlerRef.current(
        msg.angle,
        msg.power,
        msg.shooterId,
        msg.spinX ?? 0,
        msg.spinY ?? 0,
        msg.shooterCueId,
        msg.calledPocket ?? null,
      );
    });

    const unsubTurnChanged = net.onRoomMessage<{
      turn: string;
      scores: { score1: number; score2: number };
      scratch: boolean;
      foul?: boolean;
      foulReason?: string | null;
      ballInHand?: boolean;
      ballInHandKitchen?: boolean;
      isBreakShot?: boolean;
      shooterCueId?: number;
      caromCushions?: number;
      turnDeadline?: number;
      calledPocket?: number | null;
      balls: BidaBall[];
      hostGroup?: BallGroup;
      guestGroup?: BallGroup;
    }>('bida:turn_changed', (msg) => {
      if (simulationRef.current !== null) clearInterval(simulationRef.current);
      simulationRef.current = null;
      ballsRef.current = msg.balls;
      isSimulatingRef.current = false;
      setIsSimulating(false);

      const prev = activeMatchRef.current;
      const mySid = net.room?.sessionId ?? 'me';
      const isNowMyTurn = Boolean(prev && !prev.spectating && msg.turn === mySid);
      const nextBallInHand = Boolean(msg.ballInHand);

      if (prev) {
        const caromScored =
          prev.mode === 'carom' && (msg.scores.score1 > prev.score1 || msg.scores.score2 > prev.score2);
        setActiveMatch({
          ...prev,
          turn: msg.turn,
          score1: msg.scores.score1,
          score2: msg.scores.score2,
          balls: msg.balls,
          hostGroup: msg.hostGroup ?? prev.hostGroup,
          guestGroup: msg.guestGroup ?? prev.guestGroup,
          ballInHand: nextBallInHand,
          ballInHandKitchen: Boolean(msg.ballInHandKitchen),
          isBreakShot: Boolean(msg.isBreakShot),
          shooterCueId: msg.shooterCueId ?? (prev.mode === 'carom' ? (msg.turn === prev.hostId ? 0 : 1) : 0),
          caromCushions: msg.caromCushions ?? 0,
          turnDeadline: msg.turnDeadline ?? prev.turnDeadline,
          calledPocket: msg.calledPocket ?? null,
        });
        setCalledPocket(msg.calledPocket ?? null);
        setPlacingCue(Boolean(nextBallInHand && isNowMyTurn && prev.mode !== 'carom'));
        setCaromLive({ cushions: msg.caromCushions ?? 0, hitCount: caromScored ? 2 : 0 });

        if (caromScored) {
          play('bida_carom_tick');
          showBanner('point', '✨ GHI ĐIỂM 3 BĂNG! (+1 điểm · Giữ lượt đánh)');
        }
      }

      if (msg.foul || msg.scratch) {
        play('bida_foul');
        const reason = msg.foulReason || 'Bi cái rơi lỗ (Scratch) — Đặt bi tự do!';
        showBanner('foul', `⚠ Lỗi: ${reason}`);
      } else if (nextBallInHand && isNowMyTurn) {
        showBanner('gold', '🎯 Đặt bi cái — Click lên bàn để đặt bi!');
      }
    });

    const unsubGameOver = net.onRoomMessage<{ winnerId: string; winnerName: string; reason: string }>(
      'bida:game_over',
      (msg) => {
        if (simulationRef.current !== null) clearInterval(simulationRef.current);
        simulationRef.current = null;
        isSimulatingRef.current = false;
        setIsSimulating(false);
        setPlacingCue(false);
        if (activeMatchRef.current) {
          setActiveMatch({ ...activeMatchRef.current, status: 'finished' });
        }
        setWinModal(msg);
        play('bida_win');
      },
    );

    const unsubRoom = net.onRoom(() => net.send('bida:get_tables', {}));

    return () => {
      unsubRoom();
      const match = activeMatchRef.current;
      if (match?.online) {
        net.send(match.spectating ? 'bida:unwatch' : 'bida:leave_table', { tableId: match.id });
      }
      if (simulationRef.current !== null) clearInterval(simulationRef.current);
      simulationRef.current = null;
      if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
      unsubTables();
      unsubJoined();
      unsubStart();
      unsubCuePlaced();
      unsubOpponentAim();
      unsubShotExecuted();
      unsubTurnChanged();
      unsubGameOver();
    };
  }, [showBanner]);

  // Live 35-Second Shot Clock Countdown on Online Matches
  const matchId = activeMatch?.id ?? null;
  const matchOnline = activeMatch?.online ?? false;
  const matchStatus = activeMatch?.status ?? null;
  const matchMode = activeMatch?.mode ?? null;
  const matchDeadline = activeMatch?.turnDeadline ?? null;
  useEffect(() => {
    if (
      !matchId ||
      !matchOnline ||
      matchStatus !== 'playing' ||
      matchMode === 'practice' ||
      !matchDeadline ||
      matchDeadline <= 0
    ) {
      setClockSec(null);
      return;
    }
    const deadline = matchDeadline;
    const update = () => {
      const rem = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setClockSec(rem);
    };
    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [matchId, matchOnline, matchStatus, matchMode, matchDeadline]);

  // 60 FPS Canvas Animation Loop when inside a match
  const hasActiveMatch = Boolean(activeMatch);
  useEffect(() => {
    if (!hasActiveMatch) return;
    let running = true;
    const render = () => {
      if (!running) return;
      drawTableRef.current();
      animFrameRef.current = requestAnimationFrame(render);
    };
    animFrameRef.current = requestAnimationFrame(render);
    return () => {
      running = false;
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    };
  }, [hasActiveMatch]);

  // Trigger Shot (Online authoritative OR local physics simulation)
  const triggerShot = useCallback(() => {
    const match = activeMatchRef.current;
    if (!match || !isMyTurn || isSimulatingRef.current || placingCueRef.current) return;

    const currentAngle = aimAngleRef.current;
    const currentPower = Math.min(100, Math.max(10, powerRef.current));
    const currentSpinX = spinXRef.current;
    const currentSpinY = spinYRef.current;
    const currentCalledPocket = calledPocketRef.current;

    if (match.online) {
      if (!net.isConnected()) return;
      isSimulatingRef.current = true;
      setIsSimulating(true);
      net.send('bida:shot', {
        tableId: match.id,
        angle: currentAngle,
        power: currentPower,
        spinX: currentSpinX,
        spinY: currentSpinY,
        calledPocket: currentCalledPocket,
      });
    } else {
      shotHandlerRef.current(
        currentAngle,
        currentPower,
        match.turn,
        currentSpinX,
        currentSpinY,
        activeShooterCueId,
        currentCalledPocket,
      );
    }
  }, [isMyTurn, activeShooterCueId]);

  const triggerShotRef = useRef(triggerShot);
  triggerShotRef.current = triggerShot;

  // Smart Local AI Bot Turn (computeProBidaAiShot for 8-Ball, 9-Ball & Carom 3-Băng)
  useEffect(() => {
    if (
      !activeMatch ||
      !activeMatch.isAi ||
      activeMatch.turn !== 'ai' ||
      activeMatch.status !== 'playing' ||
      isSimulating
    ) {
      return;
    }

    let shotTimer: ReturnType<typeof setTimeout> | undefined;
    const matchId = activeMatch.id;

    const thinkTimer = setTimeout(() => {
      const current = activeMatchRef.current;
      if (!current || current.id !== matchId || current.turn !== 'ai' || isSimulatingRef.current) return;

      const balls = ballsRef.current;
      const aiCueId = current.mode === 'carom' ? 1 : 0;

      // If AI received Ball-in-Hand, place cue ball smartly before aiming!
      if (current.ballInHand && current.mode !== 'carom') {
        const spot = findSmartAiCueSpot(balls, Boolean(current.ballInHandKitchen), DEFAULT_TABLE_BOUNDS);
        const cue = balls.find((b) => b.id === 0);
        if (cue) {
          cue.pocketed = false;
          cue.x = spot.x;
          cue.y = spot.y;
          cue.vx = 0;
          cue.vy = 0;
          play('bida_place');
        }
      }

      const aiMode: BidaGameMode = current.mode === 'practice' ? '8ball' : current.mode;
      const aiShot = computeProBidaAiShot({
        balls,
        mode: aiMode,
        aiGroup: current.guestGroup ?? null,
        shooterCueId: aiCueId,
        difficulty: aiDifficulty,
        bounds: DEFAULT_TABLE_BOUNDS,
      });

      setAimAngle(aiShot.angle);
      setPower(Math.round(aiShot.power));
      setSpinX(aiShot.spinX);
      setSpinY(aiShot.spinY);
      setCalledPocket(aiShot.calledPocket ?? null);

      shotTimer = setTimeout(() => {
        if (activeMatchRef.current?.id !== matchId || activeMatchRef.current.turn !== 'ai') return;
        shotHandlerRef.current(
          aiShot.angle,
          aiShot.power,
          'ai',
          aiShot.spinX,
          aiShot.spinY,
          aiCueId,
          aiShot.calledPocket ?? null,
        );
      }, 540);
    }, 760);

    return () => {
      clearTimeout(thinkTimer);
      clearTimeout(shotTimer);
    };
  }, [activeMatch, isSimulating, aiDifficulty]);

  // Keyboard Controls (Fine-Aim Shift, A/D/Arrows, Space quick-press OR charge-hold)
  {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') {
        setShiftHeld(true);
        return;
      }
      const match = activeMatchRef.current;
      if (!match || !isMyTurn || isSimulatingRef.current || placingCueRef.current) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.matches('input, textarea, select') || target.isContentEditable)) return;

      const step = e.shiftKey || fineAimRef.current ? 0.0025 : 0.018;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        if (chargingRef.current) return;
        e.preventDefault();
        setAimAngle((prev) => {
          const next = prev - step;
          aimAngleRef.current = next;
          if (match.online) sendAimThrottled(match.id, next);
          return next;
        });
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        if (chargingRef.current) return;
        e.preventDefault();
        setAimAngle((prev) => {
          const next = prev + step;
          aimAngleRef.current = next;
          if (match.online) sendAimThrottled(match.id, next);
          return next;
        });
      } else if (e.code === 'Space' && !e.repeat && !chargingRef.current) {
        e.preventDefault();
        chargingRef.current = true;
        setIsCharging(true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') {
        setShiftHeld(false);
        return;
      }
      const match = activeMatchRef.current;
      if (
        match &&
        isMyTurn &&
        !isSimulatingRef.current &&
        !placingCueRef.current &&
        e.code === 'Space' &&
        chargingRef.current
      ) {
        e.preventDefault();
        chargingRef.current = false;
        setIsCharging(false);
        triggerShotRef.current();
      }
    };

    keyboardHandlersRef.current = { down: onKeyDown, up: onKeyUp };
  }

  useEffect(() => {
    const down = (event: KeyboardEvent) => keyboardHandlersRef.current.down(event);
    const up = (event: KeyboardEvent) => keyboardHandlersRef.current.up(event);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // Power Charge Oscillator while Holding Mouse or Space (Aim stays 100% LOCKED!)
  useEffect(() => {
    if (!isCharging) return;
    const release = () => {
      if (!chargingRef.current) return;
      chargingRef.current = false;
      setIsCharging(false);
      triggerShotRef.current();
    };
    const cancelOnBlur = () => {
      chargingRef.current = false;
      setIsCharging(false);
    };
    window.addEventListener('mouseup', release);
    window.addEventListener('pointerup', release);
    window.addEventListener('blur', cancelOnBlur);
    const interval = setInterval(() => {
      setPower((p) => {
        let dir = powerDirectionRef.current;
        if (p >= 98) {
          dir = -1;
          powerDirectionRef.current = -1;
        } else if (p <= 15) {
          dir = 1;
          powerDirectionRef.current = 1;
        }
        const next = Math.min(100, Math.max(10, p + dir * 3));
        powerRef.current = next;
        return next;
      });
    }, 25);
    return () => {
      window.removeEventListener('mouseup', release);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('blur', cancelOnBlur);
      clearInterval(interval);
    };
  }, [isCharging]);

  // Execute Shot Physics Simulation (Local Authoritative-Parity + Online Client Prediction)
  function executeShotPhysics(
    angle: number,
    shotPower: number,
    shooterId: string,
    sX = 0,
    sY = 0,
    explicitCueId?: number,
    targetPocket: number | null = null,
  ) {
    if (simulationRef.current !== null) clearInterval(simulationRef.current);
    const matchAtStart = activeMatchRef.current;
    if (!matchAtStart) return;

    const matchId = matchAtStart.id;
    const mode = matchAtStart.mode;
    const isHostAtStart = matchAtStart.isLocal2P
      ? shooterId === 'p1'
      : matchAtStart.online
        ? shooterId === matchAtStart.hostId
        : shooterId === 'me';
    const shooterCueId =
      explicitCueId !== undefined ? explicitCueId : mode === 'carom' ? (isHostAtStart ? 0 : 1) : 0;

    const balls = ballsRef.current;
    const cueBall = balls.find((b) => b.id === shooterCueId && !b.pocketed);
    if (!cueBall) return;

    const isBreak = Boolean(matchAtStart.isBreakShot);
    const shooterGroup = isHostAtStart ? matchAtStart.hostGroup : matchAtStart.guestGroup;

    let legalTargets: number[];
    if (mode === 'carom') {
      legalTargets = [0, 1, 2].filter((id) => id !== shooterCueId);
    } else if (mode === '9ball') {
      const lowest = getLowestBallId(balls);
      legalTargets = lowest !== null ? [lowest] : [];
    } else if (mode === '8ball') {
      legalTargets = getLegalTargetsForGroup(balls, shooterGroup ?? null);
    } else {
      legalTargets = balls.filter((b) => b.id > 0 && !b.pocketed).map((b) => b.id);
    }

    const tracker = createBidaShotTracker(shooterCueId);
    isSimulatingRef.current = true;
    setIsSimulating(true);
    setPlacingCue(false);
    setCaromLive({ cushions: 0, hitCount: 0 });

    // Snappy 140ms Strike Follow-Through Animation + Kamui Chalk Puff + Crisp Cue Strike Audio
    strikeAnimRef.current = {
      cueBallX: cueBall.x,
      cueBallY: cueBall.y,
      angle,
      startPullback: 12 + (shotPower / 100) * 44,
      startedAt: performance.now(),
    };
    spawnChalkBurst(cueBall.x, cueBall.y, angle);
    play('bida_cue_strike');

    const force = 4 + (shotPower / 100) * 32;
    cueBall.vx = Math.cos(angle) * force;
    cueBall.vy = Math.sin(angle) * force;
    cueBall.spinX = sX;
    cueBall.spinY = sY;

    const pockets: Pocket[] = mode === 'carom' ? [] : createStandardPockets(DEFAULT_TABLE_BOUNDS);
    const pocketedThisShot: number[] = [];
    const pocketedPocketMap = new Map<number, number>();
    let scratch = false;
    let eightBallPocketed = false;
    let nineBallPocketed = false;
    let prevCaromCushions = 0;
    let prevCaromHits = 0;

    const stepInterval = setInterval(() => {
      if (activeMatchRef.current?.id !== matchId) {
        clearInterval(stepInterval);
        simulationRef.current = null;
        return;
      }
      const res = stepBilliardsPhysics(balls, DEFAULT_TABLE_BOUNDS, pockets);
      trackBidaShot(tracker, res);

      const now = performance.now();
      if (res.ballCollisions.length > 0) {
        if (now - lastSoundAtRef.current.hit > 42) {
          lastSoundAtRef.current.hit = now;
          play('bida_hit');
        }
        const [aId, bId] = res.ballCollisions[0]!;
        const ba = balls.find((b) => b.id === aId);
        const bb = balls.find((b) => b.id === bId);
        if (ba && bb && Math.hypot(ba.vx - bb.vx, ba.vy - bb.vy) > 4) {
          spawnImpactSparks((ba.x + bb.x) / 2, (ba.y + bb.y) / 2);
        }
      }

      if (res.cushionCollisions.length > 0 && now - lastSoundAtRef.current.cushion > 52) {
        lastSoundAtRef.current.cushion = now;
        play('bida_cushion');
      }

      if (mode === 'carom') {
        if (tracker.cushions !== prevCaromCushions || tracker.targets.size !== prevCaromHits) {
          if (tracker.cushions > prevCaromCushions && tracker.cushions <= 3) {
            play('bida_carom_tick');
          }
          prevCaromCushions = tracker.cushions;
          prevCaromHits = tracker.targets.size;
          setCaromLive({ cushions: tracker.cushions, hitCount: tracker.targets.size });
        }
      }

      if (res.pocketedDetails && res.pocketedDetails.length > 0) {
        play('bida_pocket');
        for (const detail of res.pocketedDetails) {
          const b = balls.find((item) => item.id === detail.ballId);
          const p = pockets[detail.pocketIndex];
          if (b && p) {
            pocketAnimsRef.current.push({
              ball: { ...b },
              startX: b.x,
              startY: b.y,
              pocketX: p.x,
              pocketY: p.y,
              startedAt: now,
            });
          }
          if (detail.ballId === shooterCueId) {
            scratch = true;
          } else if (detail.ballId === 8) {
            eightBallPocketed = true;
            pocketedPocketMap.set(8, detail.pocketIndex);
            if (mode === '9ball') pocketedThisShot.push(8);
          } else {
            if (detail.ballId === 9) nineBallPocketed = true;
            pocketedThisShot.push(detail.ballId);
            pocketedPocketMap.set(detail.ballId, detail.pocketIndex);
          }
        }
      } else if (res.pocketedThisStep.length > 0) {
        play('bida_pocket');
        for (const id of res.pocketedThisStep) {
          if (id === shooterCueId) scratch = true;
          else if (id === 8) {
            eightBallPocketed = true;
            if (mode === '9ball') pocketedThisShot.push(8);
          } else {
            if (id === 9) nineBallPocketed = true;
            pocketedThisShot.push(id);
          }
        }
      }

      if (!res.anyMoving) {
        clearInterval(stepInterval);
        simulationRef.current = null;
        // Online mode waits for authoritative server bida:turn_changed / bida:game_over!
        if (activeMatchRef.current?.online) return;

        const match = activeMatchRef.current;
        if (!match) return;

        const isHost = match.isLocal2P ? match.turn === 'p1' : match.turn === 'me';
        const shooterName = match.isLocal2P
          ? isHost
            ? 'Cơ Thủ 1'
            : 'Cơ Thủ 2'
          : isHost
            ? me.displayName
            : (match.guestName ?? 'Đối thủ');
        const opponentId = match.isLocal2P ? (isHost ? 'p2' : 'p1') : isHost ? 'ai' : 'me';
        const opponentName = match.isLocal2P
          ? isHost
            ? 'Cơ Thủ 2'
            : 'Cơ Thủ 1'
          : isHost
            ? (match.guestName ?? 'Đối thủ')
            : me.displayName;

        // ─── LOCAL CAROM 3-BĂNG ───
        if (mode === 'carom') {
          const point = tracker.caromPoint ? 1 : 0;
          const score1 = match.score1 + (isHost ? point : 0);
          const score2 = match.score2 + (!isHost ? point : 0);
          const nextTurn = point ? match.turn : opponentId;
          const nextIsHost = match.isLocal2P ? nextTurn === 'p1' : nextTurn === 'me';

          if (point) {
            showBanner('point', `✨ ${shooterName} GHI ĐIỂM 3 BĂNG! (${tracker.cushions} băng)`);
          }

          if (score1 >= 10 || score2 >= 10) {
            setActiveMatch({
              ...match,
              score1,
              score2,
              balls: balls.map((b) => ({ ...b })),
              status: 'finished',
            });
            setWinModal({
              winnerId: match.turn,
              winnerName: shooterName,
              reason: `${shooterName} đạt 10 điểm Carom 3 Băng quốc tế!`,
            });
            play('bida_win');
          } else {
            setActiveMatch({
              ...match,
              turn: nextTurn,
              score1,
              score2,
              isBreakShot: false,
              shooterCueId: nextIsHost ? 0 : 1,
              caromCushions: tracker.cushions,
              balls: balls.map((b) => ({ ...b })),
            });
          }
          isSimulatingRef.current = false;
          setIsSimulating(false);
          return;
        }

        // ─── LOCAL PRACTICE SOLO ───
        if (mode === 'practice') {
          if (scratch) {
            resetCueBallInKitchen(DEFAULT_TABLE_BOUNDS, balls);
            play('bida_foul');
            showBanner('foul', '⚠ Bi cái rơi lỗ — Click lên bàn để đặt lại bi cái!');
          }
          setActiveMatch({
            ...match,
            score1: match.score1 + pocketedThisShot.length,
            isBreakShot: false,
            ballInHand: scratch,
            ballInHandKitchen: false,
            balls: balls.map((b) => ({ ...b })),
          });
          setPlacingCue(scratch);
          isSimulatingRef.current = false;
          setIsSimulating(false);
          return;
        }

        // ─── LOCAL 9-BALL PRO RULES ───
        if (mode === '9ball') {
          let foul = false;
          let foulReason: string | null = null;
          const lowestTarget = legalTargets[0];

          if (scratch) {
            foul = true;
            foulReason = 'Bi cái rơi lỗ (Scratch) — Đặt bi tự do!';
          } else if (tracker.firstHit === undefined) {
            foul = true;
            foulReason = 'Không chạm bi mục tiêu thấp nhất — Đặt bi tự do!';
          } else if (!legalTargets.includes(tracker.firstHit)) {
            foul = true;
            foulReason = `Chạm sai bi (phải chạm bi số ${lowestTarget ?? 1} trước) — Đặt bi tự do!`;
          } else if (!isBreak && pocketedThisShot.length === 0 && !tracker.anyCushionAfterContact) {
            foul = true;
            foulReason = 'Không có bi vào lỗ & không có bi chạm băng — Đặt bi tự do!';
          }

          if (nineBallPocketed) {
            if (!foul) {
              const s1 = match.score1 + (isHost ? pocketedThisShot.length : 0);
              const s2 = match.score2 + (!isHost ? pocketedThisShot.length : 0);
              setActiveMatch({
                ...match,
                score1: s1,
                score2: s2,
                balls: balls.map((b) => ({ ...b })),
                status: 'finished',
              });
              setWinModal({
                winnerId: match.turn,
                winnerName: shooterName,
                reason: `${shooterName} đưa bi số 9 vào lỗ hợp lệ và giành chiến thắng!`,
              });
              play('bida_win');
              isSimulatingRef.current = false;
              setIsSimulating(false);
              return;
            }
            respotBallAtFootSpot(balls, 9);
          }

          if (scratch) {
            resetCueBallInKitchen(DEFAULT_TABLE_BOUNDS, balls);
          }

          const s1 = match.score1 + (!foul && isHost ? pocketedThisShot.length : 0);
          const s2 = match.score2 + (!foul && !isHost ? pocketedThisShot.length : 0);
          const keepTurn = !foul && pocketedThisShot.length > 0;
          const nextTurn = keepTurn ? match.turn : opponentId;
          const nextIsHuman = match.isLocal2P || nextTurn === 'me';

          if (foul) {
            play('bida_foul');
            showBanner('foul', `⚠ Lỗi: ${foulReason}`);
          } else if (isBreak) {
            showBanner('gold', '💥 Phá bi 9-Ball hợp lệ!');
          }

          setActiveMatch({
            ...match,
            turn: nextTurn,
            score1: s1,
            score2: s2,
            isBreakShot: false,
            ballInHand: foul,
            ballInHandKitchen: false,
            calledPocket: null,
            balls: balls.map((b) => ({ ...b })),
          });
          setCalledPocket(null);
          setPlacingCue(foul && nextIsHuman);
          isSimulatingRef.current = false;
          setIsSimulating(false);
          return;
        }

        // ─── LOCAL WPA 8-BALL PRO RULES ───
        const pocketedObj = pocketedThisShot.filter((id) => id > 0 && id !== 8);
        let foul = false;
        let foulReason: string | null = null;

        if (scratch) {
          foul = true;
          foulReason = 'Bi cái rơi lỗ (Scratch) — Đặt bi tự do!';
        } else if (tracker.firstHit === undefined) {
          foul = true;
          foulReason = isBreak
            ? 'Không chạm bi nào khi phá bi — Đặt bi tự do!'
            : 'Không chạm bi mục tiêu — Đặt bi tự do!';
        } else if (!legalTargets.includes(tracker.firstHit)) {
          foul = true;
          foulReason =
            tracker.firstHit === 8
              ? 'Chạm bi số 8 trái luật — Đặt bi tự do!'
              : 'Chạm sai nhóm bi — Đặt bi tự do!';
        } else if (
          !isBreak &&
          pocketedObj.length === 0 &&
          !eightBallPocketed &&
          !tracker.anyCushionAfterContact
        ) {
          foul = true;
          foulReason = 'Không có bi vào lỗ và không chạm băng sau va chạm — Đặt bi tự do!';
        }

        // 8-Ball dropped on break -> re-spot at foot spot (WPA standard)
        if (isBreak && eightBallPocketed) {
          respotBallAtFootSpot(balls, 8);
        }

        // Group assignment ONLY on non-break legal shot when table is open
        let nextHostGroup = match.hostGroup;
        let nextGuestGroup = match.guestGroup;
        let groupJustAssigned: BallGroup | null = null;
        if (!isBreak && !foul && !nextHostGroup && pocketedObj.length > 0) {
          const firstObjId = pocketedObj[0]!;
          const assigned: BallGroup = firstObjId <= 7 ? 'solid' : 'stripe';
          const oppGrp: BallGroup = assigned === 'solid' ? 'stripe' : 'solid';
          groupJustAssigned = assigned;
          if (isHost) {
            nextHostGroup = assigned;
            nextGuestGroup = oppGrp;
          } else {
            nextGuestGroup = assigned;
            nextHostGroup = oppGrp;
          }
        }

        const effectiveShooterGroup = isHost ? nextHostGroup : nextGuestGroup;
        const recomputedScore1 = nextHostGroup
          ? balls.filter((b) => b.type === nextHostGroup && b.pocketed).length
          : 0;
        const recomputedScore2 = nextGuestGroup
          ? balls.filter((b) => b.type === nextGuestGroup && b.pocketed).length
          : 0;

        // 8-Ball win/loss + Call Pocket check (non-break)
        if (!isBreak && eightBallPocketed) {
          const remainingOwn = effectiveShooterGroup
            ? balls.filter((b) => b.type === effectiveShooterGroup && !b.pocketed).length
            : 999;
          const eightPocketIdx = pocketedPocketMap.get(8);
          const wrongCalled =
            targetPocket !== null && eightPocketIdx !== undefined && eightPocketIdx !== targetPocket;

          let winId = match.turn;
          let winName = shooterName;
          let reason = `${shooterName} dọn sạch nhóm bi và đưa bi số 8 vào lỗ thành công!`;

          if (remainingOwn > 0 || scratch || foul || !effectiveShooterGroup || !legalTargets.includes(8)) {
            winId = opponentId;
            winName = opponentName;
            reason = `${shooterName} làm rơi bi số 8 trái luật hoặc khi chưa dọn sạch nhóm bi! ${opponentName} chiến thắng!`;
          } else if (wrongCalled) {
            winId = opponentId;
            winName = opponentName;
            reason = `${shooterName} đưa bi số 8 vào sai lỗ đã báo! ${opponentName} chiến thắng!`;
          }

          setActiveMatch({
            ...match,
            score1: recomputedScore1,
            score2: recomputedScore2,
            hostGroup: nextHostGroup,
            guestGroup: nextGuestGroup,
            balls: balls.map((b) => ({ ...b })),
            status: 'finished',
          });
          setWinModal({ winnerId: winId, winnerName: winName, reason });
          play('bida_win');
          isSimulatingRef.current = false;
          setIsSimulating(false);
          return;
        }

        if (scratch) {
          resetCueBallInKitchen(DEFAULT_TABLE_BOUNDS, balls);
        }

        let legallyPocketedOwn = false;
        if (!foul) {
          if (isBreak) {
            legallyPocketedOwn = pocketedObj.length > 0 || eightBallPocketed;
          } else if (effectiveShooterGroup) {
            legallyPocketedOwn = pocketedObj.some((id) => {
              const b = balls.find((ball) => ball.id === id);
              return b?.type === effectiveShooterGroup;
            });
          } else {
            legallyPocketedOwn = pocketedObj.length > 0;
          }
        }

        const nextTurn = foul || !legallyPocketedOwn ? opponentId : match.turn;
        const nextKitchen = isBreak && scratch;
        const nextIsHuman = match.isLocal2P || nextTurn === 'me';

        if (foul) {
          play('bida_foul');
          showBanner('foul', `⚠ Lỗi: ${foulReason}`);
        } else if (groupJustAssigned) {
          showBanner(
            'gold',
            `🎯 ${shooterName} nhận nhóm ${groupJustAssigned === 'solid' ? 'Bi Trơn (1–7)' : 'Bi Khoang (9–15)'}!`,
          );
        } else if (isBreak) {
          showBanner('gold', '💥 Phá bi hợp lệ — Bàn vẫn mở!');
        }

        setActiveMatch({
          ...match,
          turn: nextTurn,
          score1: recomputedScore1,
          score2: recomputedScore2,
          hostGroup: nextHostGroup,
          guestGroup: nextGuestGroup,
          isBreakShot: false,
          ballInHand: foul,
          ballInHandKitchen: nextKitchen,
          calledPocket: null,
          balls: balls.map((b) => ({ ...b })),
        });
        setCalledPocket(null);
        setPlacingCue(foul && nextIsHuman);
        isSimulatingRef.current = false;
        setIsSimulating(false);
      }
    }, 16);

    simulationRef.current = stepInterval;
  }

  shotHandlerRef.current = executeShotPhysics;

  // 60 FPS HiDPI Table Renderer
  const drawTable = useCallback(() => {
    const canvas = canvasRef.current;
    const match = activeMatchRef.current;
    if (!canvas || !match) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const bounds = DEFAULT_TABLE_BOUNDS;
    const targetW = Math.round(bounds.width * dpr);
    const targetH = Math.round(bounds.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Blit Pre-baked Offscreen Static Table (Zero per-frame heavy gradient overhead!)
    if (
      !staticTableRef.current ||
      staticTableRef.current.mode !== match.mode ||
      staticTableRef.current.dpr !== dpr
    ) {
      staticTableRef.current = {
        mode: match.mode,
        dpr,
        canvas: createOffscreenStaticTable(match.mode, dpr),
      };
    }
    ctx.clearRect(0, 0, bounds.width, bounds.height);
    ctx.drawImage(staticTableRef.current.canvas, 0, 0, bounds.width, bounds.height);

    const now = performance.now();
    const balls = ballsRef.current;
    const isCarom = match.mode === 'carom';
    const pockets = isCarom ? [] : createStandardPockets(bounds);

    // 2. Call Pocket Interactive Highlight Rings (8-Ball final shot)
    if (needsCallPocket && !isCarom) {
      const pulse = 0.6 + 0.4 * Math.sin(now / 220);
      pockets.forEach((p, idx) => {
        const isSelected = calledPocket === idx;
        ctx.save();
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius + (isSelected ? 5.5 : 3.5), 0, Math.PI * 2);
        ctx.strokeStyle = isSelected ? '#facc15' : `rgba(52, 211, 153, ${0.45 + 0.4 * pulse})`;
        ctx.lineWidth = isSelected ? 2.8 : 1.8;
        ctx.stroke();
        if (isSelected) {
          ctx.fillStyle = 'rgba(250, 204, 21, 0.22)';
          ctx.fill();
        }
        ctx.restore();
      });
    }

    // 3. Ball-in-Hand Valid Placement Zone & Translucent Ghost Cue Ball
    if (placingCue && isMyTurn && !isSimulating && !isCarom) {
      const kitchenOnly = Boolean(match.ballInHandKitchen);
      const maxX = kitchenOnly
        ? bounds.cushionLeft + (bounds.cushionRight - bounds.cushionLeft) * 0.27
        : bounds.cushionRight - BALL_RADIUS;
      const zoneX = bounds.cushionLeft + BALL_RADIUS;
      const zoneY = bounds.cushionTop + BALL_RADIUS;
      const zoneW = maxX - zoneX;
      const zoneH = bounds.cushionBottom - bounds.cushionTop - BALL_RADIUS * 2;

      ctx.save();
      ctx.fillStyle = 'rgba(16, 185, 129, 0.09)';
      ctx.fillRect(zoneX, zoneY, zoneW, zoneH);
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.72)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(zoneX, zoneY, zoneW, zoneH);
      ctx.setLineDash([]);

      const hover = hoverPosRef.current;
      if (hover) {
        const check = validateCuePlacement(hover.x, hover.y, balls, bounds, kitchenOnly, 0);
        ctx.beginPath();
        ctx.arc(hover.x, hover.y, BALL_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = check.valid ? 'rgba(255, 255, 255, 0.72)' : 'rgba(248, 113, 113, 0.45)';
        ctx.fill();
        ctx.strokeStyle = check.valid ? '#34d399' : '#ef4444';
        ctx.lineWidth = 2;
        ctx.stroke();
        if (!check.valid) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(hover.x - 3.5, hover.y - 3.5);
          ctx.lineTo(hover.x + 3.5, hover.y + 3.5);
          ctx.moveTo(hover.x + 3.5, hover.y - 3.5);
          ctx.lineTo(hover.x - 3.5, hover.y + 3.5);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 4. Pocket-Drop Shrink Animations (260ms fall into pocket well)
    if (pocketAnimsRef.current.length > 0) {
      pocketAnimsRef.current = pocketAnimsRef.current.filter((anim) => {
        const t = (now - anim.startedAt) / 260;
        if (t >= 1) return false;
        const ease = 1 - Math.pow(1 - t, 2);
        const bx = anim.startX + (anim.pocketX - anim.startX) * ease;
        const by = anim.startY + (anim.pocketY - anim.startY) * ease;
        drawProBall(ctx, { ...anim.ball, x: bx, y: by }, match.mode, {
          scale: 1 - 0.72 * ease,
          alpha: 1 - ease,
        });
        return true;
      });
    }

    // 5. Render All Active 3D Glossy Phenolic Balls
    const lowest9 = match.mode === '9ball' ? getLowestBallId(balls) : null;
    for (const b of balls) {
      if (b.pocketed) continue;
      const isLegal =
        !isSimulating &&
        isMyTurn &&
        !placingCue &&
        currentLegalTargetIds.includes(b.id) &&
        match.mode !== 'practice';
      const isActiveCaromCue = isCarom && !isSimulating && b.id === activeShooterCueId;
      drawProBall(ctx, b, match.mode, {
        legalGlow: isLegal,
        shooterRing: isActiveCaromCue,
        isLowest9: lowest9 === b.id,
      });
    }

    // 6. Render Chalk Dust & Hard Impact Spark Particles
    if (particlesRef.current.length > 0) {
      particlesRef.current = particlesRef.current.filter((p) => {
        p.life++;
        if (p.life >= p.maxLife) return false;
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.94;
        p.vy *= 0.94;
        ctx.save();
        ctx.globalAlpha = 1 - p.life / p.maxLife;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return true;
      });
    }

    // 7. Strike Follow-Through Cue Animation (140ms lunge forward on shot!)
    if (strikeAnimRef.current) {
      const anim = strikeAnimRef.current;
      const t = (now - anim.startedAt) / 140;
      if (t >= 1) {
        strikeAnimRef.current = null;
      } else {
        const dist = anim.startPullback * (1 - t * 1.15);
        const tipX = anim.cueBallX - Math.cos(anim.angle) * (BALL_RADIUS + dist);
        const tipY = anim.cueBallY - Math.sin(anim.angle) * (BALL_RADIUS + dist);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - Math.max(0, t - 0.55) * 2.2);
        drawProCueStick(ctx, tipX, tipY, Math.cos(anim.angle), Math.sin(anim.angle), 178, equippedCue, true);
        ctx.restore();
      }
    }

    // 8. Pro Aim Prediction Guides + Handcrafted Tapered Pro Cue Stick
    const showAimAndCue = !isSimulating && !placingCue && match.status === 'playing';
    const cueBall = balls.find((b) => b.id === activeShooterCueId && !b.pocketed);

    if (showAimAndCue && cueBall) {
      const showLocal = isMyTurn || Boolean(match.isAi) || Boolean(match.isLocal2P);
      const displayAim = showLocal ? aimAngle : opponentAim;
      const displaySpinX = showLocal ? spinX : opponentSpin.spinX;
      const displaySpinY = showLocal ? spinY : opponentSpin.spinY;

      const pred = calculateAimPrediction(cueBall, balls, displayAim, bounds, currentLegalTargetIds, {
        spinX: displaySpinX,
        spinY: displaySpinY,
      });

      // Primary Aim Sight Line
      ctx.save();
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.88)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(cueBall.x, cueBall.y);
      ctx.lineTo(pred.cueBallCollisionPoint.x, pred.cueBallCollisionPoint.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Translucent Ghost Ball Ring
      ctx.beginPath();
      ctx.arc(pred.cueBallCollisionPoint.x, pred.cueBallCollisionPoint.y, BALL_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fill();
      ctx.strokeStyle =
        pred.hitBallId !== undefined
          ? pred.isLegalHit
            ? 'rgba(110, 231, 183, 0.92)'
            : 'rgba(248, 113, 113, 0.95)'
          : 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Object Ball Trajectory Line (Legal Emerald/Gold vs Illegal Crimson + X)
      if (pred.hitBallId !== undefined && pred.targetBallDirection) {
        const hitBall = balls.find((b) => b.id === pred.hitBallId);
        const startX = hitBall ? hitBall.x : pred.cueBallCollisionPoint.x;
        const startY = hitBall ? hitBall.y : pred.cueBallCollisionPoint.y;
        const endX = pred.targetRayEnd ? pred.targetRayEnd.x : startX + pred.targetBallDirection.x * 75;
        const endY = pred.targetRayEnd ? pred.targetRayEnd.y : startY + pred.targetBallDirection.y * 75;

        // Limit preview length cleanly to ~140px so table stays uncluttered unless entering pocket
        const segLen = Math.hypot(endX - startX, endY - startY);
        const clampLen = pred.targetRayEnd ? Math.min(segLen, 165) : 75;
        const drawEndX = segLen > 1 ? startX + ((endX - startX) / segLen) * clampLen : endX;
        const drawEndY = segLen > 1 ? startY + ((endY - startY) / segLen) * clampLen : endY;

        ctx.strokeStyle = pred.isLegalHit ? '#34d399' : '#f87171';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(drawEndX, drawEndY);
        ctx.stroke();

        // Subtle endpoint target pip
        ctx.fillStyle = pred.isLegalHit ? '#6ee7b7' : '#fca5a5';
        ctx.beginPath();
        ctx.arc(drawEndX, drawEndY, 2.5, 0, Math.PI * 2);
        ctx.fill();

        if (!pred.isLegalHit) {
          const gx = pred.cueBallCollisionPoint.x;
          const gy = pred.cueBallCollisionPoint.y;
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(gx - 4, gy - 4);
          ctx.lineTo(gx + 4, gy + 4);
          ctx.moveTo(gx + 4, gy - 4);
          ctx.lineTo(gx - 4, gy + 4);
          ctx.stroke();
        }
      }

      // Cue-Ball Post-Impact Deflection / Follow / Draw Line (responds live to spinY!)
      let drewConnectedPoolBank = false;
      if (pred.cueDeflectionDir && pred.cueDeflectionDir.length >= 10) {
        const gx = pred.cueBallCollisionPoint.x;
        const gy = pred.cueBallCollisionPoint.y;
        const bp = pred.bankPreview;
        const distToBank = bp ? Math.hypot(bp.hitX - gx, bp.hitY - gy) : Infinity;
        const connectBank = Boolean(bp && (isCarom || distToBank <= 230));
        const len = connectBank ? distToBank : Math.min(115, pred.cueDeflectionDir.length * 0.9);

        ctx.strokeStyle = 'rgba(56, 189, 248, 0.88)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + pred.cueDeflectionDir.x * len, gy + pred.cueDeflectionDir.y * len);
        ctx.stroke();
        ctx.setLineDash([]);

        if (connectBank && bp) {
          drewConnectedPoolBank = true;
          const reflDx = bp.reflectEndX - bp.hitX;
          const reflDy = bp.reflectEndY - bp.hitY;
          const reflDist = Math.hypot(reflDx, reflDy) || 1;
          const leg1Len = isCarom ? reflDist : Math.min(reflDist, 125);
          const leg1EndX = bp.hitX + (reflDx / reflDist) * leg1Len;
          const leg1EndY = bp.hitY + (reflDy / reflDist) * leg1Len;

          ctx.strokeStyle = 'rgba(251, 191, 36, 0.88)';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(bp.hitX, bp.hitY);
          ctx.lineTo(leg1EndX, leg1EndY);
          ctx.stroke();

          ctx.fillStyle = '#facc15';
          ctx.beginPath();
          ctx.arc(bp.hitX, bp.hitY, 2.8, 0, Math.PI * 2);
          ctx.fill();

          if (isCarom && bp.secondHitX !== undefined && bp.secondHitY !== undefined) {
            const leg2Dx = bp.secondHitX - bp.reflectEndX;
            const leg2Dy = bp.secondHitY - bp.reflectEndY;
            const leg2Dist = Math.hypot(leg2Dx, leg2Dy) || 1;
            const leg2Len = Math.min(leg2Dist, 240);
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.5)';
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            ctx.moveTo(bp.reflectEndX, bp.reflectEndY);
            ctx.lineTo(
              bp.reflectEndX + (leg2Dx / leg2Dist) * leg2Len,
              bp.reflectEndY + (leg2Dy / leg2Dist) * leg2Len,
            );
            ctx.stroke();

            ctx.fillStyle = 'rgba(250, 204, 21, 0.75)';
            ctx.beginPath();
            ctx.arc(bp.reflectEndX, bp.reflectEndY, 2.4, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.setLineDash([]);
        }
      }

      // Direct Rail / Kick-Shot Bank Reflection Preview (when aiming straight at a cushion)
      if (!drewConnectedPoolBank && pred.bankPreview && pred.hitBallId === undefined) {
        const bp = pred.bankPreview;
        const reflDx = bp.reflectEndX - bp.hitX;
        const reflDy = bp.reflectEndY - bp.hitY;
        const reflDist = Math.hypot(reflDx, reflDy) || 1;
        const leg1Len = isCarom ? reflDist : Math.min(reflDist, 180);
        const leg1EndX = bp.hitX + (reflDx / reflDist) * leg1Len;
        const leg1EndY = bp.hitY + (reflDy / reflDist) * leg1Len;

        ctx.strokeStyle = 'rgba(251, 191, 36, 0.88)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(bp.hitX, bp.hitY);
        ctx.lineTo(leg1EndX, leg1EndY);
        ctx.stroke();

        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(bp.hitX, bp.hitY, 2.8, 0, Math.PI * 2);
        ctx.fill();

        if (isCarom && bp.secondHitX !== undefined && bp.secondHitY !== undefined) {
          const leg2Dx = bp.secondHitX - bp.reflectEndX;
          const leg2Dy = bp.secondHitY - bp.reflectEndY;
          const leg2Dist = Math.hypot(leg2Dx, leg2Dy) || 1;
          const leg2Len = Math.min(leg2Dist, 240);
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.52)';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(bp.reflectEndX, bp.reflectEndY);
          ctx.lineTo(
            bp.reflectEndX + (leg2Dx / leg2Dist) * leg2Len,
            bp.reflectEndY + (leg2Dy / leg2Dist) * leg2Len,
          );
          ctx.stroke();

          ctx.fillStyle = 'rgba(250, 204, 21, 0.75)';
          ctx.beginPath();
          ctx.arc(bp.reflectEndX, bp.reflectEndY, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.setLineDash([]);
      }

      // Handcrafted Tapered Pro Cue Stick (pulls back smoothly with power!)
      const pullback = 12 + (power / 100) * 44;
      const tipX = cueBall.x - Math.cos(displayAim) * (BALL_RADIUS + pullback);
      const tipY = cueBall.y - Math.sin(displayAim) * (BALL_RADIUS + pullback);
      drawProCueStick(ctx, tipX, tipY, Math.cos(displayAim), Math.sin(displayAim), 182, equippedCue, true);

      ctx.restore();
    }
  }, [
    activeShooterCueId,
    aimAngle,
    calledPocket,
    currentLegalTargetIds,
    equippedCue,
    isMyTurn,
    isSimulating,
    needsCallPocket,
    opponentAim,
    opponentSpin,
    placingCue,
    power,
    spinX,
    spinY,
  ]);

  drawTableRef.current = drawTable;

  // Logical coordinate helper (HiDPI-safe!)
  const getTableCoords = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * DEFAULT_TABLE_BOUNDS.width,
      y: ((clientY - rect.top) / rect.height) * DEFAULT_TABLE_BOUNDS.height,
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const match = activeMatchRef.current;
    if (!match || !isMyTurn || isSimulatingRef.current) return;
    const pt = getTableCoords(e.clientX, e.clientY);
    if (!pt) return;
    hoverPosRef.current = pt;

    if (placingCueRef.current) return;

    // LOCK aim angle completely while charging so hand tremor NEVER ruins the shot!
    if (chargingRef.current) return;

    const cueBall = ballsRef.current.find((b) => b.id === activeShooterCueId && !b.pocketed);
    if (!cueBall) return;

    const angle = Math.atan2(pt.y - cueBall.y, pt.x - cueBall.x);
    aimAngleRef.current = angle;
    setAimAngle(angle);

    if (match.online) {
      sendAimThrottled(match.id, angle);
    }
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const match = activeMatchRef.current;
    if (!match || !isMyTurn || isSimulatingRef.current) return;

    // Right click cancels charging cleanly
    if (e.button === 2) {
      if (chargingRef.current) {
        chargingRef.current = false;
        setIsCharging(false);
      }
      return;
    }

    const pt = getTableCoords(e.clientX, e.clientY);
    if (!pt) return;

    // 1. Interactive Ball-in-Hand Placement
    if (placingCueRef.current && match.mode !== 'carom') {
      const check = validateCuePlacement(
        pt.x,
        pt.y,
        ballsRef.current,
        DEFAULT_TABLE_BOUNDS,
        Boolean(match.ballInHandKitchen),
        0,
      );
      if (!check.valid) {
        play('bida_foul');
        showBanner('foul', check.reason ?? 'Vị trí đặt bi cái không hợp lệ!');
        return;
      }
      const cue = ballsRef.current.find((b) => b.id === 0);
      if (cue) {
        cue.pocketed = false;
        cue.x = pt.x;
        cue.y = pt.y;
        cue.vx = 0;
        cue.vy = 0;
      }
      play('bida_place');
      setPlacingCue(false);
      if (match.online) {
        net.send('bida:place_cue', { tableId: match.id, x: pt.x, y: pt.y });
      } else {
        setActiveMatch((prev) => (prev ? { ...prev, balls: ballsRef.current.map((b) => ({ ...b })) } : prev));
      }
      return;
    }

    // 2. Interactive Call Pocket on 8-Ball
    if (needsCallPocket && match.mode === '8ball') {
      const pockets = createStandardPockets(DEFAULT_TABLE_BOUNDS);
      for (let i = 0; i < pockets.length; i++) {
        const p = pockets[i]!;
        if (Math.hypot(pt.x - p.x, pt.y - p.y) <= p.radius + 15) {
          setCalledPocket(i);
          calledPocketRef.current = i;
          play('click');
          showBanner('gold', `🎯 Đã báo lỗ bi 8: ${POCKET_NAMES[i]}`);
          if (match.online) {
            sendAimThrottled(match.id, aimAngleRef.current, spinXRef.current, spinYRef.current, i);
          }
          return;
        }
      }
    }

    // 3. Begin Charging Shot (Aim is now locked!)
    chargingRef.current = true;
    setIsCharging(true);
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const match = activeMatchRef.current;
    if (!match || !isMyTurn || isSimulatingRef.current || placingCueRef.current || chargingRef.current)
      return;
    e.preventDefault();
    const delta = (e.deltaY < 0 ? -1 : 1) * (fineAimRef.current || e.shiftKey ? 0.0015 : 0.003);
    setAimAngle((prev) => {
      const next = prev + delta;
      aimAngleRef.current = next;
      if (match.online) sendAimThrottled(match.id, next);
      return next;
    });
  };

  // Interactive 2D Cue-Ball Spin / Ép-Phê Widget Handler
  const spinDragRef = useRef(false);
  const updateSpinFromPointer = (el: HTMLDivElement, clientX: number, clientY: number) => {
    if (!isMyTurn || isSimulating) return;
    const rect = el.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    const mag = Math.hypot(nx, ny);
    const clampedX = mag > 0.88 ? (nx / mag) * 0.88 : nx;
    const clampedY = mag > 0.88 ? (ny / mag) * 0.88 : ny;
    const nextX = Math.round(clampedX * 100) / 100;
    const nextY = Math.round(clampedY * 100) / 100;
    spinXRef.current = nextX;
    spinYRef.current = nextY;
    setSpinX(nextX);
    setSpinY(nextY);
    if (activeMatchRef.current?.online) {
      sendAimThrottled(activeMatchRef.current.id, aimAngleRef.current, nextX, nextY);
    }
  };

  const resetSpin = () => {
    spinXRef.current = 0;
    spinYRef.current = 0;
    setSpinX(0);
    setSpinY(0);
    play('bida_chalk');
    if (activeMatchRef.current?.online) {
      sendAimThrottled(activeMatchRef.current.id, aimAngleRef.current, 0, 0);
    }
  };

  // Match Starters
  const startLocalMatch = (opts: {
    name: string;
    mode: BidaMode;
    isAi?: boolean;
    isLocal2P?: boolean;
    guestName?: string;
  }) => {
    play('bida_cue_strike');
    const balls = createRackForMode(opts.mode);
    const match: ActiveMatch = {
      id: `local_${opts.mode}_${Date.now()}`,
      name: opts.name,
      mode: opts.mode,
      hostId: opts.isLocal2P ? 'p1' : 'me',
      hostName: opts.isLocal2P ? 'Cơ Thủ 1' : me.displayName,
      guestId: opts.isLocal2P ? 'p2' : opts.isAi ? 'ai' : undefined,
      guestName: opts.guestName,
      status: 'playing',
      turn: opts.isLocal2P ? 'p1' : 'me',
      score1: 0,
      score2: 0,
      balls,
      isAi: opts.isAi,
      isLocal2P: opts.isLocal2P,
      isBreakShot: true,
      ballInHand: false,
      ballInHandKitchen: false,
      calledPocket: null,
      shooterCueId: 0,
      caromCushions: 0,
    };
    ballsRef.current = balls;
    isSimulatingRef.current = false;
    setIsSimulating(false);
    setPlacingCue(false);
    setCalledPocket(null);
    setSpinX(0);
    setSpinY(0);
    setPower(opts.mode === 'carom' ? 68 : 60);
    setAimAngle(0);
    setCaromLive({ cushions: 0, hitCount: 0 });
    setWinModal(null);
    setEventBanner(null);
    setActiveMatch(match);
  };

  const handleStartSolo = () => {
    startLocalMatch({
      name: `Luyện Tập Solo · ${me.displayName}`,
      mode: 'practice',
    });
  };

  const handleCreateTableSubmit = () => {
    play('click');
    setCreating(false);

    if (createMode === 'local_2p') {
      startLocalMatch({
        name: tableName.trim() || 'Đấu 2 Người Cùng Máy',
        mode: '8ball',
        isLocal2P: true,
        guestName: 'Cơ Thủ 2',
      });
      return;
    }

    const onlineMode: BidaGameMode =
      createMode === 'online_9ball' ? '9ball' : createMode === 'online_carom' ? 'carom' : '8ball';

    if (net.isConnected()) {
      net.send('bida:create_table', {
        name: tableName.trim() || `Bàn của ${me.displayName}`,
        mode: onlineMode,
      });
      return;
    }

    // Graceful offline fallback to AI match of the selected mode
    startLocalMatch({
      name: tableName.trim() || `Bàn ${MODE_BADGE_TEXT[onlineMode]}`,
      mode: onlineMode,
      isAi: true,
      guestName:
        onlineMode === 'carom'
          ? `Trọng Tài Huy (${AI_TIER_LABEL[aiDifficulty]})`
          : `Minh Long (${AI_TIER_LABEL[aiDifficulty]})`,
    });
  };

  const handleJoinOnlineTable = (tbl: TableSummary) => {
    play('click');
    if (!net.isConnected()) {
      startLocalMatch({
        name: tbl.name,
        mode: tbl.mode,
        isAi: true,
        guestName: tbl.hostName,
      });
      return;
    }
    net.send(tbl.status === 'playing' ? 'bida:watch' : 'bida:join_table', { tableId: tbl.id });
  };

  const handleRematch = () => {
    if (!activeMatch || activeMatch.spectating) return;
    play('click');

    if (!activeMatch.online) {
      const newBalls = createRackForMode(activeMatch.mode);
      ballsRef.current = newBalls;
      isSimulatingRef.current = false;
      setIsSimulating(false);
      setPlacingCue(false);
      setCalledPocket(null);
      setSpinX(0);
      setSpinY(0);
      setCaromLive({ cushions: 0, hitCount: 0 });
      setWinModal(null);
      setActiveMatch({
        ...activeMatch,
        balls: newBalls,
        status: 'playing',
        score1: 0,
        score2: 0,
        turn: activeMatch.isLocal2P ? 'p1' : 'me',
        winner: undefined,
        winnerName: undefined,
        hostGroup: undefined,
        guestGroup: undefined,
        isBreakShot: true,
        ballInHand: false,
        ballInHandKitchen: false,
        calledPocket: null,
        shooterCueId: 0,
        caromCushions: 0,
      });
      return;
    }

    if (net.isConnected()) net.send('bida:rematch', { tableId: activeMatch.id });
  };

  const handleLeaveTable = () => {
    const match = activeMatchRef.current;
    if (!match) return;
    play('click');
    if (match.online && net.isConnected()) {
      net.send(match.spectating ? 'bida:unwatch' : 'bida:leave_table', { tableId: match.id });
    }
    if (simulationRef.current !== null) clearInterval(simulationRef.current);
    simulationRef.current = null;
    isSimulatingRef.current = false;
    activeMatchRef.current = null;
    setActiveMatch(null);
    setIsSimulating(false);
    setIsCharging(false);
    setPlacingCue(false);
    setWinModal(null);
    setEventBanner(null);
    net.send('bida:get_tables', {});
  };

  // Modal lifecycle + Escape handler
  useEffect(() => {
    useUi.getState().incModalCount();
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => {
      useUi.getState().decModalCount();
      window.removeEventListener('keydown', onEscape);
    };
  }, [onClose]);

  const pocketedPoolBalls = useMemo(() => {
    if (!activeMatch || activeMatch.mode === 'carom') return [];
    return activeMatch.balls.filter((b) => b.id > 0 && b.pocketed).sort((a, b) => a.number - b.number);
  }, [activeMatch]);

  const isMeWinner = Boolean(
    winModal &&
    (winModal.winnerId === 'me' ||
      (Boolean(net.room?.sessionId) && winModal.winnerId === net.room?.sessionId)),
  );

  const rematchDisabled = Boolean(
    !activeMatch ||
    activeMatch.spectating ||
    isSimulating ||
    (activeMatch.online && activeMatch.mode !== 'practice' && activeMatch.status !== 'finished'),
  );

  return (
    <div
      className="backdrop bida-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="CLB Bida H2S Biên Hòa"
    >
      <div className={`modal bida-modal bida-pro-modal ${activeMatch ? 'is-match' : ''}`}>
        {/* ── HEADER (Strict Invariant: .bida-header + .bida-close-btn top-right) ── */}
        <header className="bida-header">
          <div className="bida-brand">
            <div className="bida-emblem" aria-hidden="true">
              <span className="bida-emblem-core">8</span>
            </div>
            <div className="bida-brand-text">
              <h2 className="bida-title">CLB BIDA H2S · BIÊN HÒA</h2>
              <span className="bida-subtitle">
                {activeMatch
                  ? `${activeMatch.name} · ${MODE_BADGE_TEXT[activeMatch.mode]}`
                  : '8-Ball · 9-Ball · Carom 3 Băng Quốc Tế'}
              </span>
            </div>
          </div>

          {!activeMatch ? (
            <nav className="bida-tabs" aria-label="Danh mục CLB Bida">
              {(
                [
                  { id: 'lobby', label: 'Sảnh Thi Đấu', icon: Crown },
                  { id: 'cues', label: 'Kho Cơ Pro', icon: Wand2 },
                  { id: 'leaderboard', label: 'Bảng Xếp Hạng', icon: Trophy },
                  { id: 'rules', label: 'Luật Chuẩn', icon: BookOpen },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`bida-tab-btn ${activeTab === item.id ? 'is-active' : ''}`}
                    onClick={() => {
                      play('click');
                      setActiveTab(item.id);
                    }}
                  >
                    <Icon size={13} aria-hidden="true" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          ) : null}

          <div className="bida-header-right">
            {activeMatch ? (
              <>
                <button
                  type="button"
                  className="bida-btn bida-btn-ghost bida-btn-sm"
                  onClick={handleLeaveTable}
                  title="Về sảnh thi đấu"
                >
                  <ChevronLeft size={13} /> Về Sảnh
                </button>
                <button
                  type="button"
                  className="bida-btn bida-btn-ghost bida-btn-sm"
                  onClick={handleRematch}
                  disabled={rematchDisabled}
                  title="Chơi lại / Xếp lại bi"
                >
                  <RefreshCw size={12} /> Chơi Lại
                </button>
                <span className="bida-cue-header-pill" title={`Cơ đang sử dụng: ${equippedCue.name}`}>
                  <span className="bida-cue-swatch" style={{ backgroundColor: equippedCue.swatch }} />
                  {equippedCue.name}
                </span>
              </>
            ) : null}
            <button
              type="button"
              className="bida-close-btn"
              onClick={() => {
                handleLeaveTable();
                onClose();
              }}
              aria-label="Đóng (Esc)"
              title="Đóng (Esc)"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        {/* ── BODY ── */}
        <div className="bida-body">
          {!activeMatch ? (
            <>
              {/* ═══════════════ TAB 1: SẢNH THI ĐẤU ═══════════════ */}
              {activeTab === 'lobby' ? (
                <div>
                  <div className="bida-lobby-bar">
                    <div className="bida-diff-group">
                      <span className="bida-diff-label">Độ khó AI</span>
                      <div className="bida-segmented" role="group" aria-label="Chọn độ khó AI">
                        {(['amateur', 'pro', 'master'] as const).map((tier) => (
                          <button
                            key={tier}
                            type="button"
                            data-tier={tier}
                            className={`bida-seg-btn ${aiDifficulty === tier ? 'is-active' : ''}`}
                            onClick={() => {
                              play('click');
                              setAiDifficulty(tier);
                            }}
                          >
                            {AI_TIER_LABEL[tier]}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="bida-lobby-actions">
                      <button
                        type="button"
                        className="bida-btn bida-btn-ghost"
                        onClick={() => {
                          play('click');
                          setActiveTab('cues');
                        }}
                        title="Đổi cơ thi đấu"
                      >
                        <span className="bida-cue-swatch" style={{ backgroundColor: equippedCue.swatch }} />
                        {equippedCue.name}
                      </button>
                      <button type="button" className="bida-btn bida-btn-ghost" onClick={handleStartSolo}>
                        <Play size={14} /> Luyện Tập Solo
                      </button>
                      <button
                        type="button"
                        className="bida-btn bida-btn-gold"
                        onClick={() => {
                          play('click');
                          setCreating((prev) => !prev);
                        }}
                      >
                        <Plus size={14} /> Tạo Bàn Online
                      </button>
                    </div>
                  </div>

                  {creating ? (
                    <div className="bida-create-drawer">
                      <div className="bida-create-grid">
                        <div className="bida-field">
                          <label htmlFor="bida-table-name">Tên bàn đấu</label>
                          <input
                            id="bida-table-name"
                            type="text"
                            className="bida-input"
                            value={tableName}
                            onChange={(e) => setTableName(e.target.value)}
                            maxLength={32}
                          />
                        </div>
                        <div className="bida-field">
                          <label htmlFor="bida-create-mode">Thể thức thi đấu (Hỗ trợ cả 3 chuẩn)</label>
                          <select
                            id="bida-create-mode"
                            className="bida-input"
                            value={createMode}
                            onChange={(e) => setCreateMode(e.target.value as typeof createMode)}
                          >
                            <option value="online_8ball">Pool 8-Ball Championship (Online 1v1)</option>
                            <option value="online_9ball">Pool 9-Ball Pro (Online 1v1)</option>
                            <option value="online_carom">Carom 3 Băng Quốc Tế (Online 1v1)</option>
                            <option value="local_2p">Pool 8-Ball · 2 Người Cùng Máy (Pass &amp; Play)</option>
                          </select>
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="bida-btn bida-btn-ghost"
                            onClick={() => setCreating(false)}
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            className="bida-btn bida-btn-emerald"
                            onClick={handleCreateTableSubmit}
                          >
                            Mở Bàn Ngay
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {/* 4 Championship Club Tables matching 04-bida.png 1:1 */}
                  <div className="bida-club-grid">
                    {/* BÀN 01: Pool 8-Ball Championship */}
                    <article
                      className={`bida-club-card ${highlightedTableId === 'table_1' ? 'is-highlighted' : ''}`}
                    >
                      <div className="bida-felt-strip felt-8ball" />
                      <div className="bida-club-card-inner">
                        <div className="bida-card-top">
                          <div className="bida-table-num-row">
                            <span className="bida-table-num">01</span>
                            <h3 className="bida-card-title">Bàn 01 · Pool 8-Ball Championship</h3>
                          </div>
                          <span className="bida-mode-tag tag-8ball">8-BALL WPA</span>
                        </div>
                        <p className="bida-card-meta">
                          Đối thủ: <strong>Minh Long</strong> · AI {AI_TIER_LABEL[aiDifficulty]}
                          <br />
                          Nỉ Simonis 860 · Luật phá bi mở bàn, Đặt bi tự do &amp; Báo lỗ bi 8 chuẩn quốc tế.
                        </p>
                        <div className="bida-card-footer">
                          {highlightedTableId === 'table_1' ? (
                            <span className="bida-mode-tag tag-finals">★ Đã chọn từ sảnh</span>
                          ) : (
                            <span style={{ fontSize: 11.5, color: '#6ee7b7', fontWeight: 700 }}>
                              ● Sẵn sàng khai cơ
                            </span>
                          )}
                          <div className="bida-card-cta-row">
                            <button
                              type="button"
                              className="bida-btn bida-btn-emerald bida-btn-sm"
                              onClick={() =>
                                startLocalMatch({
                                  name: 'Bàn 01 · Pool 8-Ball Championship',
                                  mode: '8ball',
                                  isAi: true,
                                  guestName: `Minh Long (${AI_TIER_LABEL[aiDifficulty]})`,
                                })
                              }
                            >
                              <Play size={13} /> Thách Đấu 8-Ball
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>

                    {/* BÀN 02: Carom 3 Băng Quốc Tế */}
                    <article
                      className={`bida-club-card ${highlightedTableId === 'table_2' ? 'is-highlighted' : ''}`}
                    >
                      <div className="bida-felt-strip felt-carom" />
                      <div className="bida-club-card-inner">
                        <div className="bida-card-top">
                          <div className="bida-table-num-row">
                            <span className="bida-table-num">02</span>
                            <h3 className="bida-card-title">Bàn 02 · Carom 3 Băng Quốc Tế</h3>
                          </div>
                          <span className="bida-mode-tag tag-carom">CAROM 3C</span>
                        </div>
                        <p className="bida-card-meta">
                          Đối thủ: <strong>Trọng Tài Huy</strong> · AI Carom {AI_TIER_LABEL[aiDifficulty]}
                          <br />
                          Nỉ xanh Hoàng Gia không lỗ · Bi Trắng vs Bi Vàng Aramith Pro-Cup · Đua 10 điểm.
                        </p>
                        <div className="bida-card-footer">
                          {highlightedTableId === 'table_2' ? (
                            <span className="bida-mode-tag tag-finals">★ Đã chọn từ sảnh</span>
                          ) : (
                            <span style={{ fontSize: 11.5, color: '#93c5fd', fontWeight: 700 }}>
                              ● Chuẩn UMB · 2 đường dội băng
                            </span>
                          )}
                          <div className="bida-card-cta-row">
                            <button
                              type="button"
                              className="bida-btn bida-btn-royal bida-btn-sm"
                              onClick={() =>
                                startLocalMatch({
                                  name: 'Bàn 02 · Carom 3 Băng Quốc Tế',
                                  mode: 'carom',
                                  isAi: true,
                                  guestName: `Trọng Tài Huy (${AI_TIER_LABEL[aiDifficulty]})`,
                                })
                              }
                            >
                              <Play size={13} /> Đấu Carom 3 Băng
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>

                    {/* BÀN 03: VIP 9-Ball & Đấu 2 Người */}
                    <article
                      className={`bida-club-card ${highlightedTableId === 'table_3' ? 'is-highlighted' : ''}`}
                    >
                      <div className="bida-felt-strip felt-9ball" />
                      <div className="bida-club-card-inner">
                        <div className="bida-card-top">
                          <div className="bida-table-num-row">
                            <span className="bida-table-num">03</span>
                            <h3 className="bida-card-title">Bàn 03 · VIP 9-Ball &amp; Đấu 2 Người</h3>
                          </div>
                          <span className="bida-mode-tag tag-9ball">★ VIP 9-BALL</span>
                        </div>
                        <p className="bida-card-meta">
                          Chọn nhanh <strong>Đấu AI 9-Ball</strong> (xếp kim cương · ăn bi 9 thắng ngay) hoặc{' '}
                          <strong>2 Người Cùng Máy</strong> so cơ trực tiếp với bạn bè!
                        </p>
                        <div className="bida-card-footer">
                          {highlightedTableId === 'table_3' ? (
                            <span className="bida-mode-tag tag-finals">★ Đã chọn từ sảnh</span>
                          ) : (
                            <span style={{ fontSize: 11.5, color: '#fda4af', fontWeight: 700 }}>
                              ★ Khu VIP
                            </span>
                          )}
                          <div className="bida-card-cta-row">
                            <button
                              type="button"
                              className="bida-btn bida-btn-ghost bida-btn-sm"
                              onClick={() =>
                                startLocalMatch({
                                  name: 'Bàn 03 · Đấu 2 Người Cùng Máy',
                                  mode: '8ball',
                                  isLocal2P: true,
                                  guestName: 'Cơ Thủ 2',
                                })
                              }
                            >
                              <Users size={13} /> 2 Người Cùng Máy
                            </button>
                            <button
                              type="button"
                              className="bida-btn bida-btn-gold bida-btn-sm"
                              onClick={() =>
                                startLocalMatch({
                                  name: 'Bàn 03 · VIP Pool 9-Ball',
                                  mode: '9ball',
                                  isAi: true,
                                  guestName: `Kỳ Thủ Tuấn (${AI_TIER_LABEL[aiDifficulty]})`,
                                })
                              }
                            >
                              <Play size={13} /> Đấu AI 9-Ball
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>

                    {/* BÀN 04: Sân Khấu Chung Kết Online */}
                    <article
                      className={`bida-club-card ${highlightedTableId === 'table_4' ? 'is-highlighted' : ''}`}
                    >
                      <div className="bida-felt-strip felt-finals" />
                      <div className="bida-club-card-inner">
                        <div className="bida-card-top">
                          <div className="bida-table-num-row">
                            <span className="bida-table-num">04</span>
                            <h3 className="bida-card-title">Bàn 04 · Sân Khấu Chung Kết Online</h3>
                          </div>
                          <span className="bida-mode-tag tag-finals">
                            {serverTables.length > 0 ? `● ${serverTables.length} BÀN LIVE` : 'ONLINE 1v1'}
                          </span>
                        </div>

                        {serverTables.length > 0 ? (
                          <div className="bida-online-mini-list">
                            {serverTables.slice(0, 2).map((tbl) => (
                              <div key={tbl.id} className="bida-online-row">
                                <div className="bida-online-row-meta">
                                  <strong>{tbl.name}</strong>
                                  <span>
                                    {MODE_BADGE_TEXT[tbl.mode]} · {tbl.hostName}
                                    {tbl.guestName ? ` vs ${tbl.guestName}` : ' · Đang chờ khách'}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  className={`bida-btn bida-btn-sm ${tbl.status === 'playing' ? 'bida-btn-ghost' : 'bida-btn-gold'}`}
                                  onClick={() => handleJoinOnlineTable(tbl)}
                                >
                                  {tbl.status === 'playing' ? (
                                    <>
                                      <Eye size={12} /> Xem
                                    </>
                                  ) : (
                                    <>
                                      <Play size={12} /> Vào Bàn
                                    </>
                                  )}
                                </button>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="bida-card-meta">
                            Thi đấu <strong>Online 1v1 xếp hạng</strong> đồng bộ trực tiếp với đồng hồ 35 giây
                            &amp; ghi danh Bảng Vàng H2S! Chưa có bàn chờ nào — hãy khai màn ngay.
                          </p>
                        )}

                        <div className="bida-card-footer">
                          <span style={{ fontSize: 11.5, color: '#fef08a', fontWeight: 700 }}>
                            🏆 Tính điểm Bảng Xếp Hạng
                          </span>
                          <div className="bida-card-cta-row">
                            <button
                              type="button"
                              className="bida-btn bida-btn-gold bida-btn-sm"
                              onClick={() => {
                                play('click');
                                setCreating(true);
                              }}
                            >
                              <Plus size={13} /> Tạo Bàn Chung Kết
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  </div>

                  {/* Additional Live Online Tables (when > 2 active rooms) */}
                  {serverTables.length > 2 ? (
                    <div className="bida-live-rooms-strip">
                      <h4>Các Bàn Online Đang Mở Khác ({serverTables.length - 2})</h4>
                      <div className="bida-online-mini-list">
                        {serverTables.slice(2).map((tbl) => (
                          <div key={tbl.id} className="bida-online-row">
                            <div className="bida-online-row-meta">
                              <strong>{tbl.name}</strong>
                              <span>
                                {MODE_BADGE_TEXT[tbl.mode]} · {tbl.hostName}
                                {tbl.guestName ? ` vs ${tbl.guestName}` : ' · Đang chờ 1/2'}
                              </span>
                            </div>
                            <button
                              type="button"
                              className={`bida-btn bida-btn-sm ${tbl.status === 'playing' ? 'bida-btn-ghost' : 'bida-btn-emerald'}`}
                              onClick={() => handleJoinOnlineTable(tbl)}
                            >
                              {tbl.status === 'playing' ? 'Xem Trận' : 'Vào Đấu 1v1'}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* ═══════════════ TAB 2: KHO CƠ PRO ═══════════════ */}
              {activeTab === 'cues' ? (
                <div>
                  <div className="bida-cue-header-note">
                    <p>
                      Chọn cây cơ thi đấu yêu thích — cây cơ sẽ xuất hiện trực tiếp trên bàn đấu với hiệu ứng
                      đánh cơ &amp; bụi lơ Kamui chuẩn Pro!
                    </p>
                    <span className="bida-mode-tag tag-finals">Đang cầm: {equippedCue.name}</span>
                  </div>
                  <div className="bida-cue-grid">
                    {PRO_CUES.map((cue) => {
                      const isEquipped = cue.id === equippedCueId;
                      return (
                        <article key={cue.id} className={`bida-cue-card ${isEquipped ? 'is-equipped' : ''}`}>
                          <div className="bida-cue-canvas-stage">
                            <CuePreviewCanvas cue={cue} />
                          </div>
                          <div className="bida-cue-title-row">
                            <div>
                              <h3 className="bida-cue-name">{cue.name}</h3>
                              <p className="bida-cue-desc">{cue.subtitle}</p>
                            </div>
                            <span className={`bida-mode-tag ${isEquipped ? 'tag-finals' : 'tag-8ball'}`}>
                              {cue.tag}
                            </span>
                          </div>
                          <div className="bida-cue-stats">
                            <div className="bida-stat-row">
                              <span>Lực đánh</span>
                              <div className="bida-stat-track">
                                <div className="bida-stat-fill" style={{ width: `${cue.stats.power}%` }} />
                              </div>
                              <span className="bida-stat-num">{cue.stats.power}</span>
                            </div>
                            <div className="bida-stat-row">
                              <span>Độ êm Ép-Phê</span>
                              <div className="bida-stat-track">
                                <div className="bida-stat-fill" style={{ width: `${cue.stats.spin}%` }} />
                              </div>
                              <span className="bida-stat-num">{cue.stats.spin}</span>
                            </div>
                            <div className="bida-stat-row">
                              <span>Độ chuẩn ngắm</span>
                              <div className="bida-stat-track">
                                <div className="bida-stat-fill" style={{ width: `${cue.stats.aim}%` }} />
                              </div>
                              <span className="bida-stat-num">{cue.stats.aim}</span>
                            </div>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 'auto' }}>
                            <button
                              type="button"
                              className={`bida-btn bida-btn-sm ${isEquipped ? 'bida-btn-gold' : 'bida-btn-ghost'}`}
                              onClick={() => {
                                setEquippedCueId(cue.id);
                                writeStoredCue(cue.id);
                                play('bida_chalk');
                              }}
                            >
                              {isEquipped ? '✓ Đang Trang Bị' : 'Trang Bị Cơ Này'}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* ═══════════════ TAB 3: BẢNG XẾP HẠNG ═══════════════ */}
              {activeTab === 'leaderboard' ? <BidaLeaderboardTab me={me} /> : null}

              {/* ═══════════════ TAB 4: LUẬT CHUẨN ═══════════════ */}
              {activeTab === 'rules' ? (
                <div className="bida-rules-grid">
                  <article className="bida-rule-card">
                    <h3>
                      <Target size={15} /> Pool 8-Ball Chuẩn WPA
                    </h3>
                    <ul className="bida-rule-list">
                      <li>
                        <strong>Phá bi mở bàn:</strong> Cú phá bi đầu tiên không khóa nhóm. Nếu bi 8 rơi khi
                        phá bi sẽ được đặt lại điểm cuối bàn.
                      </li>
                      <li>
                        <strong>Chọn nhóm bi:</strong> Ăn hợp lệ bi <strong>Trơn (1–7)</strong> hoặc{' '}
                        <strong>Khoang (9–15)</strong> ở cú đánh sau để nhận nhóm.
                      </li>
                      <li>
                        <strong>Đặt bi tự do (Ball-in-Hand):</strong> Phạm lỗi rơi bi cái, chạm sai nhóm hoặc
                        không chạm băng sau va chạm sẽ trao quyền đặt bi tự do cho đối thủ.
                      </li>
                      <li>
                        <strong>Báo lỗ bi 8:</strong> Khi dọn sạch nhóm, click trực tiếp vào lỗ muốn đánh trên
                        bàn trước khi đưa bi 8 vào lỗ để thắng!
                      </li>
                    </ul>
                  </article>

                  <article className="bida-rule-card">
                    <h3>
                      <Sparkles size={15} /> Pool 9-Ball Tốc Độ
                    </h3>
                    <ul className="bida-rule-list">
                      <li>
                        <strong>Xếp hình kim cương:</strong> Gồm bi 1 đến bi 9 (bi 1 ở đỉnh, bi 9 ở tâm).
                      </li>
                      <li>
                        <strong>Chạm bi nhỏ nhất trước:</strong> Bi cái bắt buộc chạm bi có số nhỏ nhất còn
                        trên bàn đầu tiên (viền xanh sáng).
                      </li>
                      <li>
                        <strong>Ăn bi 9 thắng ngay:</strong> Đưa bi số 9 vào lỗ hợp lệ (kể cả đánh chuyền
                        combo) giúp bạn thắng lập tức!
                      </li>
                      <li>
                        <strong>Phạm lỗi:</strong> Nếu bi 9 rơi trong cú đánh lỗi, bi 9 sẽ được đặt lại điểm
                        cuối bàn và đối thủ được đặt bi tự do.
                      </li>
                    </ul>
                  </article>

                  <article className="bida-rule-card">
                    <h3>
                      <Crown size={15} /> Carom 3 Băng Quốc Tế
                    </h3>
                    <ul className="bida-rule-list">
                      <li>
                        <strong>Bàn không lỗ chuẩn UMB:</strong> Gồm 3 bi Aramith Pro-Cup không số (Trắng,
                        Vàng, Đỏ).
                      </li>
                      <li>
                        <strong>2 bi chủ riêng biệt:</strong> Người 1 cầm <strong>Bi Trắng</strong>, Người 2
                        cầm <strong>Bi Vàng</strong>.
                      </li>
                      <li>
                        <strong>Ghi điểm 3 băng:</strong> Đánh bi chủ chạm cả 2 bi còn lại và chạm ít nhất{' '}
                        <strong>3 mặt băng</strong> trước khi chạm bi thứ hai (+1 điểm &amp; giữ lượt).
                      </li>
                      <li>
                        <strong>Chạm mốc 10 điểm:</strong> Cơ thủ đạt 10 điểm trước giành cúp vô địch bàn!
                      </li>
                    </ul>
                  </article>

                  <article className="bida-rule-card">
                    <h3>
                      <Crosshair size={15} /> Ép-Phê &amp; Ngắm Tinh Chỉnh
                    </h3>
                    <ul className="bida-rule-list">
                      <li>
                        <strong>Bi cái Ép-Phê 2D:</strong> Kéo chấm đỏ lên trên để <strong>Trô (+)</strong>,
                        xuống dưới để <strong>Kéo (-)</strong>, sang trái/phải để bẻ góc dội băng!
                      </li>
                      <li>
                        <strong>Ngắm siêu mịn:</strong> Giữ <strong>Shift + A/D</strong> (hoặc lăn con lăn
                        chuột trên bàn) để chỉnh từng 0.0025 radian.
                      </li>
                      <li>
                        <strong>Khóa góc khi nạp lực:</strong> Khi nhấn giữ chuột trái hoặc{' '}
                        <strong>Space</strong>, góc ngắm tự khóa chặt giúp không rung tay. Click chuột phải để
                        hủy lực!
                      </li>
                    </ul>
                  </article>
                </div>
              ) : null}
            </>
          ) : (
            /* ═══════════════ PLAYABLE CHAMPIONSHIP MATCH VIEW ═══════════════ */
            <>
              {/* 1. PRO BROADCAST SCOREBOARD BAR (Strictly ABOVE canvas — ZERO overlap!) */}
              <div className="bida-scoreboard">
                {/* Left Player Wing */}
                <div
                  className={`bida-player-wing ${isHostTurn && activeMatch.status === 'playing' ? 'is-active' : ''}`}
                >
                  <div className="bida-player-info">
                    <div className="bida-player-name-row">
                      <span className="bida-turn-dot" />
                      {activeMatch.mode === 'carom' ? (
                        <span className="bida-carom-orb orb-white" title="Bi Trắng" />
                      ) : null}
                      <span className="bida-player-name">{activeMatch.hostName}</span>
                    </div>
                    {activeMatch.mode === '8ball' ? (
                      activeMatch.hostGroup ? (
                        <div className="bida-ball-pips">
                          {(activeMatch.hostGroup === 'solid'
                            ? [1, 2, 3, 4, 5, 6, 7]
                            : [9, 10, 11, 12, 13, 14, 15]
                          ).map((n) => (
                            <MiniBallPill
                              key={n}
                              num={n}
                              pocketed={Boolean(activeMatch.balls.find((b) => b.number === n)?.pocketed)}
                            />
                          ))}
                          {(activeMatch.hostGroup === 'solid'
                            ? [1, 2, 3, 4, 5, 6, 7]
                            : [9, 10, 11, 12, 13, 14, 15]
                          ).every((n) => activeMatch.balls.find((b) => b.number === n)?.pocketed) ? (
                            <span className="bida-group-pill is-eight">🎱 Bi 8</span>
                          ) : null}
                        </div>
                      ) : (
                        <span className="bida-group-pill">Bàn Mở</span>
                      )
                    ) : activeMatch.mode === '9ball' ? (
                      <span className="bida-group-pill">
                        Mục tiêu: Bi #{getLowestBallId(activeMatch.balls) ?? 9}
                      </span>
                    ) : activeMatch.mode === 'carom' ? (
                      <span className="bida-group-pill">Bi Trắng · Mục tiêu 10đ</span>
                    ) : (
                      <span className="bida-group-pill">Luyện tập tự do</span>
                    )}
                  </div>
                  <div className="bida-score-box">{activeMatch.score1}</div>
                </div>

                {/* Center Broadcast Core: Mode, 35s Shot Clock, Carom Pips / Call Pocket */}
                <div className="bida-broadcast-center">
                  <div className="bida-mode-clock-row">
                    <span className="bida-center-mode-pill">{MODE_BADGE_TEXT[activeMatch.mode]}</span>
                    {activeMatch.spectating ? (
                      <span className="bida-mode-tag tag-carom">ĐANG XEM</span>
                    ) : null}
                    {clockSec !== null ? (
                      <span
                        className={`bida-clock-pill ${clockSec <= 7 ? 'is-danger' : clockSec <= 12 ? 'is-warn' : ''}`}
                      >
                        <Clock size={11} /> {clockSec}s
                      </span>
                    ) : null}
                  </div>

                  {clockSec !== null ? (
                    <div className="bida-clock-bar" aria-hidden="true">
                      <div
                        className={`bida-clock-bar-fill ${clockSec <= 7 ? 'is-danger' : clockSec <= 12 ? 'is-warn' : ''}`}
                        style={{ width: `${Math.min(100, (clockSec / 35) * 100)}%` }}
                      />
                    </div>
                  ) : null}

                  <div className="bida-center-sub">
                    {activeMatch.mode === 'carom' ? (
                      <span className="bida-carom-pips">
                        Băng:
                        {[1, 2, 3].map((idx) => (
                          <span
                            key={idx}
                            className={`bida-cushion-dot ${caromLive.cushions >= idx ? 'is-lit' : ''}`}
                          />
                        ))}
                        <span className={`bida-target-check ${caromLive.hitCount >= 1 ? 'is-hit' : ''}`}>
                          Bi 1 {caromLive.hitCount >= 1 ? '✓' : ''}
                        </span>
                        <span className={`bida-target-check ${caromLive.hitCount >= 2 ? 'is-hit' : ''}`}>
                          Bi 2 {caromLive.hitCount >= 2 ? '✓' : ''}
                        </span>
                      </span>
                    ) : placingCue && isMyTurn ? (
                      <span style={{ color: '#6ee7b7' }}>
                        ✋{' '}
                        {activeMatch.ballInHandKitchen
                          ? 'Click đặt bi cái trong vùng bếp!'
                          : 'Đặt bi tự do — Click lên bàn để đặt bi cái!'}
                      </span>
                    ) : needsCallPocket ? (
                      <span style={{ color: '#fef08a' }}>
                        🎯 Chọn lỗ bi 8:{' '}
                        {calledPocket !== null ? POCKET_NAMES[calledPocket] : 'Click lỗ sáng trên bàn'}
                      </span>
                    ) : activeMatch.isAi && activeMatch.turn === 'ai' ? (
                      <span style={{ color: '#fde047' }}>🤖 Đối thủ AI đang tính đường cơ…</span>
                    ) : isMyTurn ? (
                      <span style={{ color: '#6ee7b7' }}>
                        {activeMatch.isLocal2P
                          ? `Lượt ${activeMatch.turn === 'p1' ? 'Cơ Thủ 1' : 'Cơ Thủ 2'} cầm cơ`
                          : 'Lượt của bạn · Ngắm & đánh cơ'}
                      </span>
                    ) : (
                      <span style={{ color: '#cbd5e1' }}>Đang chờ đối thủ đánh…</span>
                    )}
                  </div>
                </div>

                {/* Right Player Wing + Quick Controls */}
                <div
                  className={`bida-player-wing is-right ${!isHostTurn && activeMatch.status === 'playing' ? 'is-active' : ''}`}
                >
                  {activeMatch.mode !== 'practice' ? (
                    <>
                      <div className="bida-score-box">{activeMatch.score2}</div>
                      <div className="bida-player-info">
                        <div className="bida-player-name-row">
                          <span className="bida-player-name">{activeMatch.guestName ?? 'Chờ đối thủ…'}</span>
                          {activeMatch.mode === 'carom' ? (
                            <span className="bida-carom-orb orb-yellow" title="Bi Vàng" />
                          ) : null}
                          <span className="bida-turn-dot" />
                        </div>
                        {activeMatch.mode === '8ball' ? (
                          activeMatch.guestGroup ? (
                            <div className="bida-ball-pips">
                              {(activeMatch.guestGroup === 'solid'
                                ? [1, 2, 3, 4, 5, 6, 7]
                                : [9, 10, 11, 12, 13, 14, 15]
                              ).map((n) => (
                                <MiniBallPill
                                  key={n}
                                  num={n}
                                  pocketed={Boolean(activeMatch.balls.find((b) => b.number === n)?.pocketed)}
                                />
                              ))}
                            </div>
                          ) : (
                            <span className="bida-group-pill">Bàn Mở</span>
                          )
                        ) : activeMatch.mode === 'carom' ? (
                          <span className="bida-group-pill">Bi Vàng · Carom 3C</span>
                        ) : null}
                      </div>
                    </>
                  ) : (
                    <div className="bida-player-info">
                      <span className="bida-group-pill">Chế Độ Luyện Tập Tự Do</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Online Waiting Status Banner (Invariant: ONLY role="status" while waiting!) */}
              {activeMatch.status === 'waiting' ? (
                <div className="bida-waiting-banner" role="status">
                  Đang chờ người chơi thứ hai vào bàn…
                </div>
              ) : null}

              {/* 2. HiDPI CHAMPIONSHIP TABLE STAGE (Zero HUD blocking felt!) */}
              <div className="bida-stage-wrap">
                <div className="bida-canvas-frame">
                  {eventBanner ? (
                    <div
                      key={eventBanner.id}
                      className={`bida-event-toast tone-${eventBanner.tone}`}
                      aria-live="polite"
                    >
                      {eventBanner.text}
                    </div>
                  ) : null}

                  <canvas
                    ref={canvasRef}
                    className="bida-table-canvas"
                    onPointerMove={handleCanvasPointerMove}
                    onPointerDown={handleCanvasPointerDown}
                    onWheel={handleCanvasWheel}
                    onContextMenu={(e) => e.preventDefault()}
                    style={{
                      cursor: placingCue ? 'copy' : isMyTurn && !isSimulating ? 'crosshair' : 'default',
                    }}
                  />
                </div>
              </div>

              {/* 2.5. MOBILE PRO TOUCH CONTROLS: Fine-Aim Wheel + Pull-to-Shoot Power Bar + 1-Tap Cancel (Touch-only, 0 Desktop impact) */}
              {touchControlsActive && isMyTurn && !isSimulating && !placingCue ? (
                <div className="bida-mobile-controls" data-testid="bida-mobile-controls">
                  <div
                    className="bida-mobile-fine-wheel"
                    role="slider"
                    aria-label="Bánh xe vi chỉnh góc cơ Bida"
                    aria-valuetext={`${Math.round(((aimAngle * 180) / Math.PI + 360) % 360)} độ`}
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      mobileFineStartXRef.current = e.clientX;
                    }}
                    onPointerMove={(e) => {
                      if (mobileFineStartXRef.current === null) return;
                      const dx = e.clientX - mobileFineStartXRef.current;
                      mobileFineStartXRef.current = e.clientX;
                      setAimAngle((prev) => {
                        const next = prev + dx * 0.0028;
                        aimAngleRef.current = next;
                        if (activeMatchRef.current?.online) {
                          sendAimThrottled(activeMatchRef.current.id, next);
                        }
                        return next;
                      });
                    }}
                    onPointerUp={() => {
                      mobileFineStartXRef.current = null;
                    }}
                    onPointerCancel={() => {
                      mobileFineStartXRef.current = null;
                    }}
                  >
                    ↔ Vuốt vi chỉnh góc cơ (Fine-Aim)
                  </div>

                  <div
                    className="bida-mobile-power-track"
                    role="slider"
                    aria-label="Thanh kéo lực đánh cơ Bida"
                    aria-valuenow={power}
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      mobilePowerDragRef.current = { active: true, cancelled: false };
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pct = Math.round(
                        Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100)),
                      );
                      powerRef.current = pct;
                      setPower(pct);
                    }}
                    onPointerMove={(e) => {
                      if (!mobilePowerDragRef.current.active) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pct = Math.round(
                        Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100)),
                      );
                      powerRef.current = pct;
                      setPower(pct);
                    }}
                    onPointerUp={() => {
                      const drag = mobilePowerDragRef.current;
                      mobilePowerDragRef.current = { active: false, cancelled: false };
                      if (!drag.active || drag.cancelled) return;
                      if (powerRef.current >= 10) {
                        triggerHaptic(22);
                        triggerShot();
                      }
                    }}
                    onPointerCancel={() => {
                      mobilePowerDragRef.current = { active: false, cancelled: true };
                    }}
                  >
                    <div className="bida-mobile-power-fill" style={{ width: `${power}%` }} />
                    <span style={{ position: 'relative', zIndex: 1 }}>
                      {power >= 10 ? `Kéo & Thả đánh (${power}%)` : 'Kéo lấy lực →'}
                    </span>
                  </div>

                  <button
                    type="button"
                    className="bida-btn bida-btn-ghost bida-btn-sm"
                    onClick={() => {
                      mobilePowerDragRef.current = { active: false, cancelled: true };
                      chargingRef.current = false;
                      powerRef.current = 0;
                      setPower(0);
                    }}
                  >
                    Hủy lực
                  </button>
                </div>
              ) : null}

              {/* 3. PRO 3-ZONE CONTROL DOCK BELOW CANVAS */}
              <div className="bida-control-dock">
                {/* Left Zone: Interactive 2D Spin / Ép-Phê Dial */}
                <div className="bida-spin-zone">
                  <div
                    className={`bida-spin-ball ${!isMyTurn || isSimulating ? 'is-disabled' : ''}`}
                    role="slider"
                    tabIndex={0}
                    aria-label="Chỉnh điểm chạm Ép-Phê trên bi cái"
                    aria-valuetext={describeSpinVi(spinX, spinY)}
                    onPointerDown={(e) => {
                      if (!isMyTurn || isSimulating) return;
                      spinDragRef.current = true;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      updateSpinFromPointer(e.currentTarget, e.clientX, e.clientY);
                      play('bida_chalk');
                    }}
                    onPointerMove={(e) => {
                      if (!spinDragRef.current) return;
                      updateSpinFromPointer(e.currentTarget, e.clientX, e.clientY);
                    }}
                    onPointerUp={() => {
                      spinDragRef.current = false;
                    }}
                    onPointerCancel={() => {
                      spinDragRef.current = false;
                    }}
                    onDoubleClick={resetSpin}
                  >
                    <span className="bida-spin-cross-h" />
                    <span className="bida-spin-cross-v" />
                    <span className="bida-spin-ring" />
                    <span
                      className="bida-spin-dot"
                      style={{
                        left: `${50 + spinX * 36}%`,
                        top: `${50 - spinY * 36}%`,
                      }}
                    />
                  </div>
                  <div className="bida-spin-meta">
                    <span className="bida-spin-title">Ép-Phê · Trô/Kéo</span>
                    <span className="bida-spin-readout">{describeSpinVi(spinX, spinY)}</span>
                    <button
                      type="button"
                      className="bida-spin-reset"
                      onClick={resetSpin}
                      disabled={!isMyTurn || isSimulating || (spinX === 0 && spinY === 0)}
                    >
                      <RotateCcw size={10} style={{ display: 'inline', marginRight: 3 }} />
                      Đặt lại tâm
                    </button>
                  </div>
                </div>

                {/* Center Zone: Segmented Power Gauge, Fine-Aim & Primary Shot CTA */}
                <div className="bida-power-zone">
                  <div className="bida-power-top">
                    <div className="bida-power-label-row">
                      <span className="bida-power-pct">⚡ Lực {power}%</span>
                      <div className="bida-presets">
                        {[
                          { label: 'Nhẹ', val: 25 },
                          { label: 'Vừa', val: 55 },
                          { label: 'Mạnh', val: 80 },
                          { label: 'Phá', val: 100 },
                        ].map((preset) => (
                          <button
                            key={preset.val}
                            type="button"
                            className={`bida-preset-btn ${power === preset.val ? 'is-active' : ''}`}
                            disabled={!isMyTurn || isSimulating}
                            onClick={() => {
                              powerRef.current = preset.val;
                              setPower(preset.val);
                            }}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {activeMatch.ballInHand && isMyTurn && !placingCue && activeMatch.mode !== 'carom' ? (
                        <button
                          type="button"
                          className="bida-fine-toggle is-on"
                          onClick={() => setPlacingCue(true)}
                        >
                          ✋ Đặt lại bi cái
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className={`bida-fine-toggle ${fineAim || shiftHeld ? 'is-on' : ''}`}
                        onClick={() => setFineAim((v) => !v)}
                        title="Giữ Shift hoặc bật để tinh chỉnh góc siêu mịn (0.0025 rad)"
                      >
                        <Crosshair size={11} /> Ngắm mịn (Shift)
                      </button>
                    </div>
                  </div>

                  <div className="bida-power-controls">
                    <div className="bida-power-bar-wrap">
                      <div className="bida-power-bar-fill" style={{ width: `${power}%` }} />
                      <div className="bida-power-ticks" />
                      <input
                        type="range"
                        min={10}
                        max={100}
                        step={1}
                        value={power}
                        aria-label="Thanh chỉnh lực đánh cơ"
                        className="bida-power-range"
                        disabled={!isMyTurn || isSimulating}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          powerRef.current = val;
                          setPower(val);
                        }}
                      />
                    </div>

                    <button
                      type="button"
                      className="bida-shoot-btn"
                      onClick={() => triggerShot()}
                      disabled={!isMyTurn || isSimulating || placingCue}
                    >
                      <Zap size={14} /> Đánh Cơ (Space)
                    </button>
                  </div>
                </div>

                {/* Right Zone: Mahogany Ball Return Tray (Pool) or Carom Race-to-10 Progress */}
                <div className="bida-tray-zone">
                  {activeMatch.mode === 'carom' ? (
                    <>
                      <div className="bida-tray-head">
                        <span>Mục tiêu: 10 điểm</span>
                        <span style={{ color: '#fef08a' }}>
                          {activeMatch.score1} – {activeMatch.score2}
                        </span>
                      </div>
                      <div className="bida-carom-race">
                        <div className="bida-race-track">
                          <div
                            className="bida-race-p1"
                            style={{ width: `${Math.min(50, (activeMatch.score1 / 10) * 50)}%` }}
                          />
                          <div
                            className="bida-race-p2"
                            style={{ width: `${Math.min(50, (activeMatch.score2 / 10) * 50)}%` }}
                          />
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: 10,
                            color: '#94a3b8',
                          }}
                        >
                          <span>Trắng ({activeMatch.score1}/10)</span>
                          <span>Vàng ({activeMatch.score2}/10)</span>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="bida-tray-head">
                        <span>Rãnh Bi Đã Ăn</span>
                        <span style={{ color: '#fef08a' }}>{pocketedPoolBalls.length} bi</span>
                      </div>
                      <div className="bida-ball-groove">
                        {pocketedPoolBalls.length > 0 ? (
                          pocketedPoolBalls.map((b) => (
                            <MiniBallPill key={b.id} num={b.number} pocketed={false} />
                          ))
                        ) : (
                          <span className="bida-groove-empty">Chưa có bi vào lỗ</span>
                        )}
                      </div>
                    </>
                  )}
                  <div className="bida-cue-mini-chip">
                    <span>Cơ:</span>
                    <strong>{equippedCue.name}</strong>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* ── VICTORY MODAL OVERLAY ── */}
        {winModal ? (
          <div className="bida-win-overlay">
            <div className="bida-win-card">
              <div className="bida-win-trophy" aria-hidden="true">
                🏆
              </div>
              <h3>{isMeWinner ? 'BẠN ĐÃ CHIẾN THẮNG!' : `${winModal.winnerName} THẮNG TRẬN!`}</h3>
              <p>{winModal.reason}</p>
              <div className="bida-win-actions">
                <button type="button" className="bida-btn bida-btn-ghost" onClick={handleLeaveTable}>
                  Về Sảnh CLB
                </button>
                <button type="button" className="bida-btn bida-btn-gold" onClick={handleRematch}>
                  <RefreshCw size={14} /> Đấu Lại Ván Mới
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
