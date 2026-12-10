import {
  Coins,
  Crown,
  Flame,
  Heart,
  RotateCcw,
  Shield,
  ShoppingBag,
  Sparkles,
  Sword,
  Swords,
  Trophy,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import type { CSSProperties, MouseEvent as ReactMouseEvent } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { play, type Cue } from '../../../lib/sound';
import { triggerHaptic, useDevice } from '../../../lib/device';
import { VirtualJoystick } from '../../../components/mobile/VirtualJoystick';
import { loadCyberPersonalBest, saveCyberPersonalBest, type CyberPersonalBest } from './types';

export interface LolMobaGameProps {
  soundEnabled: boolean;
  playerName?: string;
}

type ChampionId = 'yasuo' | 'ahri' | 'ezreal';
type Team = 'blue' | 'red';
type MinionKind = 'melee' | 'caster' | 'cannon';
type MatchPhase = 'select' | 'playing' | 'victory' | 'defeat';
type DamageFlavor = 'physical' | 'crit' | 'magic' | 'true' | 'heal' | 'gold' | 'info';

interface AbilityMeta {
  key: 'Q' | 'W' | 'E' | 'R';
  name: string;
  shortDesc: string;
  cd: number;
  manaCost: number;
  accent: string;
}

interface ChampionConfig {
  id: ChampionId;
  name: string;
  title: string;
  role: string;
  difficulty: string;
  difficultyColor: string;
  accent: string;
  secondaryAccent: string;
  resourceName: string;
  usesFlow: boolean;
  baseHp: number;
  hpPerLevel: number;
  baseMana: number;
  manaPerLevel: number;
  manaRegen: number;
  baseAd: number;
  adPerLevel: number;
  attackRange: number;
  attackSpeed: number;
  moveSpeed: number;
  baseCrit: number;
  isMelee: boolean;
  abilities: Record<'Q' | 'W' | 'E' | 'R', AbilityMeta>;
}

interface ShopItem {
  id: 'doran' | 'greaves' | 'ie' | 'potion';
  name: string;
  cost: number;
  summary: string;
  accent: string;
  consumable?: boolean;
  ad?: number;
  maxHp?: number;
  asBonus?: number;
  msBonus?: number;
  critBonus?: number;
  healAmount?: number;
}

interface ChampionEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  targetX: number;
  targetY: number;
  movingToPoint: boolean;
  hp: number;
  maxHp: number;
  shield: number;
  shieldTimer: number;
  mana: number;
  maxMana: number;
  level: number;
  xp: number;
  attackCooldown: number;
  attackAnimTimer: number;
  airborneTimer: number;
  airborneDuration: number;
  charmTimer: number;
  hasteTimer: number;
  hasteFactor: number;
  ezMarkTimer: number;
  dashTimer: number;
  dashDuration: number;
  dashStartX: number;
  dashStartY: number;
  dashEndX: number;
  dashEndY: number;
  dashHitIds: Set<number>;
  dashSlashDamage: number;
  alive: boolean;
  respawnTimer: number;
  inBrush: boolean;
  walkPhase: number;
  hitFlash: number;
}

interface ZedAiState {
  qCd: number;
  wCd: number;
  qTelegraphTimer: number;
  qAimAngle: number;
  strafeDir: number;
  strafeTimer: number;
  retreating: boolean;
  shadow: {
    x: number;
    y: number;
    life: number;
    maxLife: number;
    facing: number;
  } | null;
}

interface MinionEntity {
  id: number;
  team: Team;
  kind: MinionKind;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  ad: number;
  range: number;
  speed: number;
  radius: number;
  goldValue: number;
  xpValue: number;
  attackCd: number;
  facing: number;
  airborneTimer: number;
  charmTimer: number;
  hitFlash: number;
  walkPhase: number;
}

interface TurretEntity {
  team: Team;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  range: number;
  attackCd: number;
  targetType: 'none' | 'player' | 'zed' | 'minion';
  targetId: number | null;
  aggroPlayerTimer: number;
  aggroZedTimer: number;
  ezMarkTimer: number;
  hitFlash: number;
  destroyed: boolean;
}

type ProjectileKind =
  | 'tornado'
  | 'ahri_orb'
  | 'ahri_foxfire'
  | 'ahri_charm'
  | 'ahri_ult_bolt'
  | 'ez_q'
  | 'ez_w'
  | 'ez_e_bolt'
  | 'ez_r'
  | 'player_aa'
  | 'zed_shuriken'
  | 'minion_bolt'
  | 'cannon_ball'
  | 'turret_orb';

interface Projectile {
  id: number;
  team: Team;
  kind: ProjectileKind;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  speed: number;
  radius: number;
  damage: number;
  damageFlavor: DamageFlavor;
  traveled: number;
  maxRange: number;
  piercing: boolean;
  blockable: boolean;
  hitIds: Set<number>;
  hitZed: boolean;
  hitPlayer: boolean;
  hitTurret: boolean;
  life: number;
  angle: number;
  spin: number;
  orbReturning?: boolean;
  homingTarget?: 'zed' | 'player' | 'minion' | 'turret';
  homingTargetId?: number;
  color: string;
}

interface WindwallEntity {
  x: number;
  y: number;
  nx: number;
  ny: number;
  tx: number;
  ty: number;
  halfWidth: number;
  life: number;
  maxLife: number;
}

interface OrbitingFoxFire {
  angle: number;
  life: number;
  armDelay: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  drag?: number;
  ring?: boolean;
}

interface SlashVfx {
  x: number;
  y: number;
  angle: number;
  radius: number;
  arc: number;
  color: string;
  secondaryColor?: string;
  life: number;
  maxLife: number;
  kind: 'arc' | 'thrust' | 'x_cut' | 'spin' | 'move_ping' | 'heal_ring' | 'level_pillar';
  length?: number;
}

interface Afterimage {
  x: number;
  y: number;
  facing: number;
  champ: ChampionId;
  life: number;
  maxLife: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  size: number;
  life: number;
  maxLife: number;
  bold?: boolean;
}

interface HudSnapshot {
  phase: MatchPhase;
  champId: ChampionId;
  level: number;
  xpPct: number;
  hp: number;
  maxHp: number;
  shield: number;
  mana: number;
  maxMana: number;
  gold: number;
  cs: number;
  kills: number;
  deaths: number;
  killStreak: number;
  matchTime: number;
  damageDealt: number;
  ad: number;
  attackSpeed: number;
  critChance: number;
  moveSpeed: number;
  qStacks: number;
  ahriRCharges: number;
  ahriRWindow: number;
  cooldowns: {
    Q: number;
    W: number;
    E: number;
    R: number;
    D: number;
    F: number;
  };
  maxCooldowns: {
    Q: number;
    W: number;
    E: number;
    R: number;
    D: number;
    F: number;
  };
  items: ShopItem['id'][];
  playerAlive: boolean;
  playerRespawn: number;
  zedLevel: number;
  zedAlive: boolean;
  zedRespawn: number;
  redTurretHp: number;
  redTurretMaxHp: number;
  blueTurretHp: number;
  blueTurretMaxHp: number;
  announcement: { text: string; sub?: string; tone: 'gold' | 'cyan' | 'crimson' } | null;
  finalScore: number;
  finalRank: 'S' | 'A' | 'B';
}

interface EngineState {
  phase: MatchPhase;
  champId: ChampionId;
  time: number;
  matchTime: number;
  waveTimer: number;
  waveCount: number;
  nextEntityId: number;
  gold: number;
  goldAccum: number;
  cs: number;
  kills: number;
  deaths: number;
  killStreak: number;
  damageDealt: number;
  items: ShopItem['id'][];
  player: ChampionEntity;
  zed: ChampionEntity;
  zedAi: ZedAiState;
  blueTurret: TurretEntity;
  redTurret: TurretEntity;
  minions: MinionEntity[];
  projectiles: Projectile[];
  windwalls: WindwallEntity[];
  foxFires: OrbitingFoxFire[];
  particles: Particle[];
  slashes: SlashVfx[];
  afterimages: Afterimage[];
  texts: FloatingText[];
  cooldowns: { Q: number; W: number; E: number; R: number; D: number; F: number };
  qStacks: number;
  qStackTimer: number;
  eqWindowTimer: number;
  ahriRCharges: number;
  ahriRWindow: number;
  ahriRLockout: number;
  ezRChannelTimer: number;
  ezRAimAngle: number;
  mouseX: number;
  mouseY: number;
  targetLock: { kind: 'zed' | 'minion' | 'turret'; id?: number } | null;
  shakeIntensity: number;
  announcement: { text: string; sub?: string; tone: 'gold' | 'cyan' | 'crimson'; timer: number } | null;
  lastWindwallSoundAt: number;
  finalScore: number;
  finalRank: 'S' | 'A' | 'B';
  dirtyHud: boolean;
}

const ARENA_W = 900;
const ARENA_H = 480;
const MINIMAP_W = 116;
const MINIMAP_H = 68;
const LANE_MIN_X = 24;
const LANE_MAX_X = 876;
const LANE_MIN_Y = 108;
const LANE_MAX_Y = 372;
const BLUE_FOUNTAIN = { x: 22, y: 240, radius: 42 };
const RED_FOUNTAIN = { x: 878, y: 240, radius: 42 };
const BLUE_TURRET_POS = { x: 92, y: 240 };
const RED_TURRET_POS = { x: 808, y: 240 };
const TURRET_RANGE = 135;
const TURRET_MAX_HP = 2200;
const TOP_BRUSH = { x: 458, y: 120, rx: 42, ry: 20 };
const BOT_BRUSH = { x: 442, y: 360, rx: 42, ry: 20 };
const XP_THRESHOLDS = [0, 100, 230, 390, 580, 820];
const FLASH_CD = 28;
const HEAL_CD = 24;

const CHAMPIONS: Record<ChampionId, ChampionConfig> = {
  yasuo: {
    id: 'yasuo',
    name: 'Yasuo',
    title: 'Kẻ Bất Dung Thứ',
    role: 'Đấu Sĩ · Cận Chiến',
    difficulty: 'Khó',
    difficultyColor: '#f59e0b',
    accent: '#38bdf8',
    secondaryAccent: '#c8aa6e',
    resourceName: 'Nhịp Kiếm',
    usesFlow: true,
    baseHp: 640,
    hpPerLevel: 76,
    baseMana: 100,
    manaPerLevel: 0,
    manaRegen: 0,
    baseAd: 64,
    adPerLevel: 7,
    attackRange: 74,
    attackSpeed: 0.96,
    moveSpeed: 176,
    baseCrit: 0.16,
    isMelee: true,
    abilities: {
      Q: {
        key: 'Q',
        name: 'Bão Kiếm',
        shortDesc: 'Đâm kiếm xuyên thấu (2 tích tụ -> Lốc Xoáy hất tung 1.1s)',
        cd: 2.2,
        manaCost: 0,
        accent: '#38bdf8',
      },
      W: {
        key: 'W',
        name: 'Tường Gió',
        shortDesc: 'Chặn & phá hủy toàn bộ phi tiêu và đạn lính trong 3.2s',
        cd: 10,
        manaCost: 0,
        accent: '#06b6d4',
      },
      E: {
        key: 'E',
        name: 'Quét Kiếm',
        shortDesc: 'Lướt kiếm nhanh theo hướng trỏ chuột, chém mục tiêu quanh đường lướt',
        cd: 1.8,
        manaCost: 0,
        accent: '#60a5fa',
      },
      R: {
        key: 'R',
        name: 'Trăn Trối',
        shortDesc: 'Dịch chuyển chém 3 nhát chữ X lên Zed (cực mạnh khi hất tung) +120 Giáp',
        cd: 22,
        manaCost: 0,
        accent: '#fbbf24',
      },
    },
  },
  ahri: {
    id: 'ahri',
    name: 'Ahri',
    title: 'Hồ Ly Chín Đuôi',
    role: 'Pháp Sư · Tầm Xa',
    difficulty: 'Trung Bình',
    difficultyColor: '#38bdf8',
    accent: '#ec4899',
    secondaryAccent: '#38bdf8',
    resourceName: 'Năng Lượng',
    usesFlow: false,
    baseHp: 575,
    hpPerLevel: 66,
    baseMana: 380,
    manaPerLevel: 42,
    manaRegen: 15,
    baseAd: 55,
    adPerLevel: 6,
    attackRange: 196,
    attackSpeed: 0.84,
    moveSpeed: 170,
    baseCrit: 0.05,
    isMelee: false,
    abilities: {
      Q: {
        key: 'Q',
        name: 'Quả Cầu Ma Thuật',
        shortDesc: 'Phóng cầu sát thương phép rồi vòng về Ahri gây sát thương chuẩn',
        cd: 3.0,
        manaCost: 50,
        accent: '#22d3ee',
      },
      W: {
        key: 'W',
        name: 'Lửa Hồ Ly',
        shortDesc: 'Tăng tốc chạy & triệu hồi 3 ngọn lửa tự tìm mục tiêu (ưu tiên Zed)',
        cd: 5.0,
        manaCost: 35,
        accent: '#60a5fa',
      },
      E: {
        key: 'E',
        name: 'Hôn Gió',
        shortDesc: 'Trái tim Mê Hoặc làm choáng 1.3s và kéo nhẹ Zed về phía Ahri',
        cd: 7.5,
        manaCost: 55,
        accent: '#f472b6',
      },
      R: {
        key: 'R',
        name: 'Phi Hồ',
        shortDesc: 'Lướt bắn 3 tia linh hồn tự tìm — tối đa 3 lần tái kích hoạt trong 8s',
        cd: 20,
        manaCost: 75,
        accent: '#a855f7',
      },
    },
  },
  ezreal: {
    id: 'ezreal',
    name: 'Ezreal',
    title: 'Nhà Thám Hiểm',
    role: 'Xạ Thủ · Cấu Rỉa',
    difficulty: 'Dễ',
    difficultyColor: '#34d399',
    accent: '#fbbf24',
    secondaryAccent: '#38bdf8',
    resourceName: 'Năng Lượng',
    usesFlow: false,
    baseHp: 590,
    hpPerLevel: 68,
    baseMana: 400,
    manaPerLevel: 45,
    manaRegen: 16,
    baseAd: 58,
    adPerLevel: 7,
    attackRange: 210,
    attackSpeed: 0.89,
    moveSpeed: 168,
    baseCrit: 0.1,
    isMelee: false,
    abilities: {
      Q: {
        key: 'Q',
        name: 'Phát Bắn Thần Bí',
        shortDesc: 'Đạn năng lượng tốc độ cao, trúng địch giảm 1.0s hồi mọi chiêu khác',
        cd: 1.8,
        manaCost: 28,
        accent: '#38bdf8',
      },
      W: {
        key: 'W',
        name: 'Tinh Hoa Tuôn Chảy',
        shortDesc: 'Đánh dấu Zed hoặc Trụ Đỏ 4s — đánh thường/Q kích nổ sát thương lớn',
        cd: 6.0,
        manaCost: 40,
        accent: '#fbbf24',
      },
      E: {
        key: 'E',
        name: 'Dịch Chuyển Cổ Học',
        shortDesc: 'Biến ánh vàng tức thì theo chuột + bắn tia tự tìm mục tiêu gần nhất',
        cd: 8.5,
        manaCost: 60,
        accent: '#f59e0b',
      },
      R: {
        key: 'R',
        name: 'Cung Ánh Sáng',
        shortDesc: 'Sóng ánh sáng vàng khổng lồ quét xuyên toàn bộ Đường Giữa',
        cd: 24,
        manaCost: 85,
        accent: '#fde047',
      },
    },
  },
};

const SHOP_ITEMS: ShopItem[] = [
  {
    id: 'doran',
    name: 'Kiếm Doran',
    cost: 350,
    summary: '+18 Sát Thương · +80 Máu Tối Đa',
    accent: '#f59e0b',
    ad: 18,
    maxHp: 80,
  },
  {
    id: 'greaves',
    name: 'Giày Cuồng Nộ',
    cost: 450,
    summary: '+25% Tốc Đánh · +0.6 Tốc Chạy',
    accent: '#38bdf8',
    asBonus: 0.25,
    msBonus: 32,
  },
  {
    id: 'ie',
    name: 'Vô Cực Kiếm',
    cost: 850,
    summary: '+42 Sát Thương · +40% Chí Mạng',
    accent: '#fbbf24',
    ad: 42,
    critBonus: 0.4,
  },
  {
    id: 'potion',
    name: 'Bình Máu Hồi Phục',
    cost: 120,
    summary: 'Hồi ngay +240 HP (tiêu hao)',
    accent: '#22c55e',
    consumable: true,
    healAmount: 240,
  },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function dist(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x2 - x1, y2 - y1);
}

function pointToSegmentDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 0.0001) return (px - ax) * (px - ax) + (py - ay) * (py - ay);
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return (px - projX) * (px - projX) + (py - projY) * (py - projY);
}

function segmentsIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): boolean {
  const ccw = (p1x: number, p1y: number, p2x: number, p2y: number, p3x: number, p3y: number) =>
    (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
  return (
    ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) &&
    ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy)
  );
}

function isInsideBrush(x: number, y: number): boolean {
  const topN =
    ((x - TOP_BRUSH.x) * (x - TOP_BRUSH.x)) / (TOP_BRUSH.rx * TOP_BRUSH.rx) +
    ((y - TOP_BRUSH.y) * (y - TOP_BRUSH.y)) / (TOP_BRUSH.ry * TOP_BRUSH.ry);
  if (topN <= 1) return true;
  const botN =
    ((x - BOT_BRUSH.x) * (x - BOT_BRUSH.x)) / (BOT_BRUSH.rx * BOT_BRUSH.rx) +
    ((y - BOT_BRUSH.y) * (y - BOT_BRUSH.y)) / (BOT_BRUSH.ry * BOT_BRUSH.ry);
  return botN <= 1;
}

function formatTimer(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function computePlayerStats(champId: ChampionId, level: number, items: ShopItem['id'][]) {
  const cfg = CHAMPIONS[champId];
  let bonusAd = 0;
  let bonusHp = 0;
  let bonusAs = 0;
  let bonusMs = 0;
  let bonusCrit = 0;

  for (const id of items) {
    const item = SHOP_ITEMS.find((entry) => entry.id === id);
    if (!item) continue;
    bonusAd += item.ad ?? 0;
    bonusHp += item.maxHp ?? 0;
    bonusAs += item.asBonus ?? 0;
    bonusMs += item.msBonus ?? 0;
    bonusCrit += item.critBonus ?? 0;
  }

  const lvDelta = Math.max(0, level - 1);
  return {
    maxHp: cfg.baseHp + lvDelta * cfg.hpPerLevel + bonusHp,
    maxMana: cfg.baseMana + lvDelta * cfg.manaPerLevel,
    ad: cfg.baseAd + lvDelta * cfg.adPerLevel + bonusAd,
    attackSpeed: Number((cfg.attackSpeed * (1 + lvDelta * 0.05 + bonusAs)).toFixed(2)),
    moveSpeed: cfg.moveSpeed + bonusMs,
    critChance: Math.min(0.95, cfg.baseCrit + bonusCrit),
    attackRange: cfg.attackRange,
  };
}

function createInitialEngine(champId: ChampionId, phase: MatchPhase): EngineState {
  const stats = computePlayerStats(champId, 1, []);
  const cfg = CHAMPIONS[champId];
  return {
    phase,
    champId,
    time: 0,
    matchTime: 0,
    waveTimer: 1.0,
    waveCount: 0,
    nextEntityId: 1,
    gold: 500,
    goldAccum: 0,
    cs: 0,
    kills: 0,
    deaths: 0,
    killStreak: 0,
    damageDealt: 0,
    items: [],
    player: {
      x: 185,
      y: 240,
      vx: 0,
      vy: 0,
      facing: 0,
      targetX: 185,
      targetY: 240,
      movingToPoint: false,
      hp: stats.maxHp,
      maxHp: stats.maxHp,
      shield: 0,
      shieldTimer: 0,
      mana: cfg.usesFlow ? 25 : stats.maxMana,
      maxMana: stats.maxMana,
      level: 1,
      xp: 0,
      attackCooldown: 0,
      attackAnimTimer: 0,
      airborneTimer: 0,
      airborneDuration: 0.01,
      charmTimer: 0,
      hasteTimer: 0,
      hasteFactor: 1,
      ezMarkTimer: 0,
      dashTimer: 0,
      dashDuration: 0.01,
      dashStartX: 185,
      dashStartY: 240,
      dashEndX: 185,
      dashEndY: 240,
      dashHitIds: new Set(),
      dashSlashDamage: 0,
      alive: true,
      respawnTimer: 0,
      inBrush: false,
      walkPhase: 0,
      hitFlash: 0,
    },
    zed: {
      x: 695,
      y: 240,
      vx: 0,
      vy: 0,
      facing: Math.PI,
      targetX: 620,
      targetY: 240,
      movingToPoint: false,
      hp: 660,
      maxHp: 660,
      shield: 0,
      shieldTimer: 0,
      mana: 200,
      maxMana: 200,
      level: 1,
      xp: 0,
      attackCooldown: 0,
      attackAnimTimer: 0,
      airborneTimer: 0,
      airborneDuration: 0.01,
      charmTimer: 0,
      hasteTimer: 0,
      hasteFactor: 1,
      ezMarkTimer: 0,
      dashTimer: 0,
      dashDuration: 0.01,
      dashStartX: 695,
      dashStartY: 240,
      dashEndX: 695,
      dashEndY: 240,
      dashHitIds: new Set(),
      dashSlashDamage: 0,
      alive: true,
      respawnTimer: 0,
      inBrush: false,
      walkPhase: 0,
      hitFlash: 0,
    },
    zedAi: {
      qCd: 2.8,
      wCd: 6.5,
      qTelegraphTimer: 0,
      qAimAngle: Math.PI,
      strafeDir: 1,
      strafeTimer: 1.6,
      retreating: false,
      shadow: null,
    },
    blueTurret: {
      team: 'blue',
      x: BLUE_TURRET_POS.x,
      y: BLUE_TURRET_POS.y,
      hp: TURRET_MAX_HP,
      maxHp: TURRET_MAX_HP,
      range: TURRET_RANGE,
      attackCd: 0.4,
      targetType: 'none',
      targetId: null,
      aggroPlayerTimer: 0,
      aggroZedTimer: 0,
      ezMarkTimer: 0,
      hitFlash: 0,
      destroyed: false,
    },
    redTurret: {
      team: 'red',
      x: RED_TURRET_POS.x,
      y: RED_TURRET_POS.y,
      hp: TURRET_MAX_HP,
      maxHp: TURRET_MAX_HP,
      range: TURRET_RANGE,
      attackCd: 0.4,
      targetType: 'none',
      targetId: null,
      aggroPlayerTimer: 0,
      aggroZedTimer: 0,
      ezMarkTimer: 0,
      hitFlash: 0,
      destroyed: false,
    },
    minions: [],
    projectiles: [],
    windwalls: [],
    foxFires: [],
    particles: [],
    slashes: [],
    afterimages: [],
    texts: [],
    cooldowns: { Q: 0, W: 0, E: 0, R: 0, D: 0, F: 0 },
    qStacks: 0,
    qStackTimer: 0,
    eqWindowTimer: 0,
    ahriRCharges: 0,
    ahriRWindow: 0,
    ahriRLockout: 0,
    ezRChannelTimer: 0,
    ezRAimAngle: 0,
    mouseX: 480,
    mouseY: 240,
    targetLock: null,
    shakeIntensity: 0,
    announcement:
      phase === 'playing'
        ? {
            text: 'CHÀO MỪNG ĐẾN SUMMONER’S RIFT!',
            sub: 'Đẩy lính · Hạ gục Zed · Phá hủy Trụ Đỏ để chiến thắng',
            tone: 'gold',
            timer: 3.4,
          }
        : null,
    lastWindwallSoundAt: -10,
    finalScore: 0,
    finalRank: 'B',
    dirtyHud: true,
  };
}

function buildHudSnapshot(engine: EngineState): HudSnapshot {
  const cfg = CHAMPIONS[engine.champId];
  const stats = computePlayerStats(engine.champId, engine.player.level, engine.items);
  const curLvXp = XP_THRESHOLDS[Math.min(engine.player.level - 1, XP_THRESHOLDS.length - 1)] ?? 0;
  const nextLvXp = XP_THRESHOLDS[Math.min(engine.player.level, XP_THRESHOLDS.length - 1)] ?? curLvXp + 1;
  const xpPct =
    engine.player.level >= 6
      ? 100
      : clamp(((engine.player.xp - curLvXp) / Math.max(1, nextLvXp - curLvXp)) * 100, 0, 100);

  return {
    phase: engine.phase,
    champId: engine.champId,
    level: engine.player.level,
    xpPct,
    hp: Math.ceil(engine.player.hp),
    maxHp: Math.round(engine.player.maxHp),
    shield: Math.round(engine.player.shield),
    mana: Math.round(engine.player.mana),
    maxMana: Math.round(engine.player.maxMana),
    gold: Math.floor(engine.gold),
    cs: engine.cs,
    kills: engine.kills,
    deaths: engine.deaths,
    killStreak: engine.killStreak,
    matchTime: engine.matchTime,
    damageDealt: Math.round(engine.damageDealt),
    ad: Math.round(stats.ad),
    attackSpeed: stats.attackSpeed,
    critChance: Math.round(stats.critChance * 100),
    moveSpeed: Math.round(stats.moveSpeed * 2),
    qStacks: engine.qStacks,
    ahriRCharges: engine.ahriRCharges,
    ahriRWindow: engine.ahriRWindow,
    cooldowns: { ...engine.cooldowns },
    maxCooldowns: {
      Q: cfg.abilities.Q.cd,
      W: cfg.abilities.W.cd,
      E: cfg.abilities.E.cd,
      R: cfg.abilities.R.cd,
      D: FLASH_CD,
      F: HEAL_CD,
    },
    items: [...engine.items],
    playerAlive: engine.player.alive,
    playerRespawn: engine.player.respawnTimer,
    zedLevel: engine.zed.level,
    zedAlive: engine.zed.alive,
    zedRespawn: engine.zed.respawnTimer,
    redTurretHp: Math.max(0, Math.ceil(engine.redTurret.hp)),
    redTurretMaxHp: engine.redTurret.maxHp,
    blueTurretHp: Math.max(0, Math.ceil(engine.blueTurret.hp)),
    blueTurretMaxHp: engine.blueTurret.maxHp,
    announcement: engine.announcement
      ? {
          text: engine.announcement.text,
          sub: engine.announcement.sub,
          tone: engine.announcement.tone,
        }
      : null,
    finalScore: engine.finalScore,
    finalRank: engine.finalRank,
  };
}

/** Deterministic PRNG for pre-baked Summoner's Rift pebbles, moss, and trees. */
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

/** Pre-bakes the lush HiDPI Summoner's Rift Mid Lane terrain onto an offscreen canvas ONCE. */
function createTerrainCanvas(dpr: number): HTMLCanvasElement {
  const off = document.createElement('canvas');
  off.width = Math.round(ARENA_W * dpr);
  off.height = Math.round(ARENA_H * dpr);
  const ctx = off.getContext('2d');
  if (!ctx) return off;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const rand = mulberry32(202607);

  // 1. Deep jungle forest base gradient
  const baseGrad = ctx.createLinearGradient(0, 0, ARENA_W, ARENA_H);
  baseGrad.addColorStop(0, '#0a1718');
  baseGrad.addColorStop(0.5, '#0e1f1c');
  baseGrad.addColorStop(1, '#181319');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, ARENA_W, ARENA_H);

  // Soft mossy turf undulations across top & bottom jungle walls
  for (let i = 0; i < 95; i++) {
    const gx = rand() * ARENA_W;
    const gy = rand() < 0.5 ? rand() * 140 : 340 + rand() * 140;
    const r = 18 + rand() * 44;
    const g = ctx.createRadialGradient(gx, gy, 2, gx, gy, r);
    const blueSide = gx < 450;
    g.addColorStop(0, blueSide ? 'rgba(26, 70, 56, 0.32)' : 'rgba(46, 52, 42, 0.30)');
    g.addColorStop(1, 'rgba(10, 22, 18, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(gx, gy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Raised stone cliff embankments framing Mid Lane
  const drawEmbankment = (yTop: number, yBot: number, flip: boolean) => {
    ctx.save();
    const grad = ctx.createLinearGradient(0, yTop, 0, yBot);
    if (!flip) {
      grad.addColorStop(0, '#132520');
      grad.addColorStop(0.62, '#1f3433');
      grad.addColorStop(0.84, '#2c4045');
      grad.addColorStop(1, '#142024');
    } else {
      grad.addColorStop(0, '#142024');
      grad.addColorStop(0.16, '#2c4045');
      grad.addColorStop(0.38, '#1f3433');
      grad.addColorStop(1, '#132520');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, yTop, ARENA_W, yBot - yTop);
    ctx.restore();
  };
  drawEmbankment(98, 146, false);
  drawEmbankment(334, 382, true);

  // 3. Mid Lane Stone Road (slightly canted organic lane widening into central plaza)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 146);
  ctx.lineTo(350, 142);
  ctx.quadraticCurveTo(450, 126, 550, 142);
  ctx.lineTo(ARENA_W, 146);
  ctx.lineTo(ARENA_W, 334);
  ctx.lineTo(550, 338);
  ctx.quadraticCurveTo(450, 354, 350, 338);
  ctx.lineTo(0, 334);
  ctx.closePath();

  const laneGrad = ctx.createLinearGradient(0, 130, ARENA_W, 350);
  laneGrad.addColorStop(0, '#1c2c34');
  laneGrad.addColorStop(0.26, '#213337');
  laneGrad.addColorStop(0.5, '#1d3236');
  laneGrad.addColorStop(0.74, '#292b30');
  laneGrad.addColorStop(1, '#2b2028');
  ctx.fillStyle = laneGrad;
  ctx.fill();

  // Clip to lane road for flagstones, cracks & Runeterran carvings
  ctx.clip();

  // Subtle horizontal worn lane center runner
  const centerStrip = ctx.createLinearGradient(0, 198, 0, 282);
  centerStrip.addColorStop(0, 'rgba(180, 195, 190, 0)');
  centerStrip.addColorStop(0.5, 'rgba(190, 208, 200, 0.06)');
  centerStrip.addColorStop(1, 'rgba(180, 195, 190, 0)');
  ctx.fillStyle = centerStrip;
  ctx.fillRect(0, 198, ARENA_W, 84);

  // Worn Runeterran stone tiles
  const tileW = 36;
  const tileH = 26;
  for (let row = 0; row < 10; row++) {
    const ty = 128 + row * tileH;
    const xOffset = (row % 2) * 18;
    for (let col = -1; col < 27; col++) {
      const tx = col * tileW + xOffset;
      const shade = rand();
      ctx.fillStyle =
        shade > 0.65
          ? 'rgba(255, 245, 220, 0.045)'
          : shade < 0.3
            ? 'rgba(6, 14, 18, 0.14)'
            : 'rgba(120, 160, 155, 0.025)';
      ctx.fillRect(tx + 1.5, ty + 1.5, tileW - 3, tileH - 3);
      ctx.strokeStyle = 'rgba(7, 15, 20, 0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(tx + 0.5, ty + 0.5, tileW - 1, tileH - 1);
    }
  }

  // Moss patches creeping onto lane curbs
  for (let i = 0; i < 60; i++) {
    const mx = rand() * ARENA_W;
    const my = rand() < 0.5 ? 136 + rand() * 20 : 324 + rand() * 20;
    ctx.fillStyle = 'rgba(34, 88, 62, 0.28)';
    ctx.beginPath();
    ctx.ellipse(mx, my, 10 + rand() * 14, 4 + rand() * 6, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle carved lane guidance chevrons leading from turrets toward mid
  ctx.strokeStyle = 'rgba(200, 170, 110, 0.14)';
  ctx.lineWidth = 2;
  for (const cx of [195, 255, 315]) {
    ctx.beginPath();
    ctx.moveTo(cx - 10, 224);
    ctx.lineTo(cx + 8, 240);
    ctx.lineTo(cx - 10, 256);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(239, 100, 100, 0.14)';
  for (const cx of [585, 645, 705]) {
    ctx.beginPath();
    ctx.moveTo(cx + 10, 224);
    ctx.lineTo(cx - 8, 240);
    ctx.lineTo(cx + 10, 256);
    ctx.stroke();
  }
  ctx.restore();

  // Lane curb borders (crisp bevel highlight)
  ctx.strokeStyle = 'rgba(182, 198, 190, 0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 146);
  ctx.lineTo(350, 142);
  ctx.quadraticCurveTo(450, 126, 550, 142);
  ctx.lineTo(ARENA_W, 146);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, 334);
  ctx.lineTo(350, 338);
  ctx.quadraticCurveTo(450, 354, 550, 338);
  ctx.lineTo(ARENA_W, 334);
  ctx.stroke();

  // 4. Diagonal Shimmering River crossing Mid (x ≈ 415..485)
  ctx.save();
  // Rocky river bank outer halo
  ctx.beginPath();
  ctx.moveTo(438, 0);
  ctx.lineTo(526, 0);
  ctx.lineTo(462, ARENA_H);
  ctx.lineTo(374, ARENA_H);
  ctx.closePath();
  ctx.fillStyle = 'rgba(14, 34, 40, 0.72)';
  ctx.fill();

  // Main water channel
  ctx.beginPath();
  ctx.moveTo(448, 0);
  ctx.lineTo(516, 0);
  ctx.lineTo(452, ARENA_H);
  ctx.lineTo(384, ARENA_H);
  ctx.closePath();
  const riverGrad = ctx.createLinearGradient(418, 240, 486, 240);
  riverGrad.addColorStop(0, '#124e5d');
  riverGrad.addColorStop(0.22, '#0e3c52');
  riverGrad.addColorStop(0.5, '#09273b');
  riverGrad.addColorStop(0.78, '#0e3c52');
  riverGrad.addColorStop(1, '#124e5d');
  ctx.fillStyle = riverGrad;
  ctx.fill();

  // Subtle shallow turquoise shoreline shimmer
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(449, 0);
  ctx.lineTo(385, ARENA_H);
  ctx.moveTo(515, 0);
  ctx.lineTo(451, ARENA_H);
  ctx.stroke();

  // Sunken mossy stepping stones across the Mid ford
  for (let i = 0; i < 12; i++) {
    const sy = 152 + i * 16 + (rand() - 0.5) * 6;
    const centerX = 482 - (sy / ARENA_H) * 64;
    const sx = centerX + (rand() - 0.5) * 44;
    ctx.fillStyle = 'rgba(42, 74, 82, 0.52)';
    ctx.beginPath();
    ctx.ellipse(sx, sy, 8 + rand() * 8, 4 + rand() * 4, rand() * 1.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wet rocky pebbles along riverbanks
  for (let i = 0; i < 42; i++) {
    const py = rand() * ARENA_H;
    const leftEdge = 446 - (py / ARENA_H) * 64;
    const rightEdge = 518 - (py / ARENA_H) * 64;
    const px = rand() < 0.5 ? leftEdge + (rand() - 0.6) * 14 : rightEdge + (rand() - 0.4) * 14;
    ctx.fillStyle = rand() > 0.5 ? '#2c3d42' : '#3d5155';
    ctx.beginPath();
    ctx.ellipse(px, py, 3 + rand() * 5, 2 + rand() * 3, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 5. Engraved Center Mid-Lane Rune Seal over the river ford
  ctx.save();
  ctx.translate(450, 240);
  ctx.strokeStyle = 'rgba(200, 170, 110, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 44, Math.sin(a) * 44);
    ctx.lineTo(Math.cos(a) * 56, Math.sin(a) * 56);
    ctx.stroke();
  }
  ctx.restore();

  // 6. Twin River Brushes base dark turf shadows (live swaying blades drawn each frame)
  for (const brush of [TOP_BRUSH, BOT_BRUSH]) {
    ctx.save();
    const bg = ctx.createRadialGradient(brush.x, brush.y, 4, brush.x, brush.y, brush.rx);
    bg.addColorStop(0, 'rgba(10, 44, 28, 0.92)');
    bg.addColorStop(0.75, 'rgba(13, 56, 36, 0.72)');
    bg.addColorStop(1, 'rgba(10, 32, 22, 0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.ellipse(brush.x, brush.y, brush.rx + 4, brush.ry + 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 7. Blue Fountain Sanctuary Pad (far left) & Red Fountain Pad (far right)
  const drawFountainBase = (fx: number, fy: number, primary: string, glow: string) => {
    ctx.save();
    ctx.translate(fx, fy);
    const rad = ctx.createRadialGradient(0, 0, 6, 0, 0, 48);
    rad.addColorStop(0, glow);
    rad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.arc(0, 0, 48, 0, Math.PI * 2);
    ctx.fill();

    // Octagonal stone sanctuary plinth
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const px = Math.cos(a) * 34;
      const py = Math.sin(a) * 34;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#182534';
    ctx.fill();
    ctx.strokeStyle = primary;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(240, 230, 210, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  };
  drawFountainBase(BLUE_FOUNTAIN.x, BLUE_FOUNTAIN.y, '#0ac8b9', 'rgba(10, 200, 185, 0.28)');
  drawFountainBase(RED_FOUNTAIN.x, RED_FOUNTAIN.y, '#ef4444', 'rgba(239, 68, 68, 0.24)');

  // 8. Runeterran Turret Plinths (marble/gold blue side, obsidian/crimson red side)
  const drawTurretBase = (tx: number, ty: number, team: Team) => {
    ctx.save();
    ctx.translate(tx, ty);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(2, 6, 30, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const px = Math.cos(a) * 26;
      const py = Math.sin(a) * 26;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = team === 'blue' ? '#2c3d4d' : '#2a1d24';
    ctx.fill();
    ctx.strokeStyle = team === 'blue' ? '#c8aa6e' : '#991b1b';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();
  };
  drawTurretBase(BLUE_TURRET_POS.x, BLUE_TURRET_POS.y, 'blue');
  drawTurretBase(RED_TURRET_POS.x, RED_TURRET_POS.y, 'red');

  // 9. Rich Jungle Pine & Oak Foliage Clusters along top & bottom walls (avoiding river channel)
  const drawTree = (tx: number, ty: number, scale: number, blueBiome: boolean) => {
    ctx.save();
    ctx.translate(tx, ty);
    // Ground drop shadow
    ctx.fillStyle = 'rgba(2, 8, 10, 0.55)';
    ctx.beginPath();
    ctx.ellipse(4 * scale, 7 * scale, 18 * scale, 12 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Outer dark canopy
    ctx.fillStyle = blueBiome ? '#0e2c25' : '#1b2620';
    for (let k = 0; k < 5; k++) {
      const a = (k * Math.PI * 2) / 5 + tx * 0.1;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 7 * scale, Math.sin(a) * 6 * scale, 11 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
    // Mid foliage
    ctx.fillStyle = blueBiome ? '#164236' : '#28362a';
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI * 2) / 4 + 0.5;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 4 * scale - 1.5, Math.sin(a) * 4 * scale - 2, 8.5 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
    // Sunlit crown highlight
    ctx.fillStyle = blueBiome ? '#236350' : '#3d4f39';
    ctx.beginPath();
    ctx.arc(-3 * scale, -4 * scale, 6 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const treeSpots: Array<[number, number, number]> = [
    [35, 35, 1.15],
    [85, 52, 1.0],
    [140, 32, 1.2],
    [195, 62, 0.95],
    [255, 38, 1.15],
    [315, 60, 1.05],
    [372, 34, 1.1],
    [408, 66, 0.9],
    [548, 36, 1.1],
    [605, 60, 1.0],
    [665, 34, 1.2],
    [725, 58, 1.0],
    [785, 36, 1.15],
    [848, 48, 1.1],
    // Bottom forest wall
    [42, 438, 1.15],
    [98, 422, 1.0],
    [156, 444, 1.2],
    [218, 418, 0.95],
    [280, 442, 1.1],
    [340, 420, 0.95],
    [486, 428, 1.05],
    [545, 444, 1.15],
    [608, 418, 1.0],
    [668, 442, 1.2],
    [732, 420, 1.0],
    [792, 444, 1.15],
    [854, 432, 1.1],
  ];
  for (const [tx, ty, sc] of treeSpots) {
    drawTree(tx, ty, sc, tx < 450);
  }

  // Subtle decorative Hextech / Crimson rune crystals tucked into jungle rocks
  const crystals: Array<[number, number, string]> = [
    [168, 92, '#38bdf8'],
    [296, 392, '#0ac8b9'],
    [612, 92, '#ef4444'],
    [744, 392, '#f97316'],
  ];
  for (const [cx, cy, color] of crystals) {
    ctx.save();
    ctx.translate(cx, cy);
    const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 18);
    glow.addColorStop(0, `${color}55`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5, 0);
    ctx.lineTo(0, 6);
    ctx.lineTo(-5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Subtle vignette at edges for arena focus
  const vig = ctx.createRadialGradient(ARENA_W / 2, ARENA_H / 2, 260, ARENA_W / 2, ARENA_H / 2, 540);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(3, 8, 14, 0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, ARENA_W, ARENA_H);

  return off;
}

/** Stylized inline SVG Crest for Champion Select & HUD Portrait */
function ChampionCrest({ champId, size = 40 }: { champId: ChampionId; size?: number }) {
  if (champId === 'yasuo') {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" style={{ display: 'block', flexShrink: 0 }}>
        <defs>
          <radialGradient id="yasBg" cx="50%" cy="40%" r="60%">
            <stop offset="0%" stopColor="#1e3a5f" />
            <stop offset="100%" stopColor="#091321" />
          </radialGradient>
        </defs>
        <circle cx="24" cy="24" r="22" fill="url(#yasBg)" stroke="#c8aa6e" strokeWidth="2.2" />
        {/* Wind swirl */}
        <path
          d="M10 31 C16 24, 30 24, 38 15"
          fill="none"
          stroke="#38bdf8"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M12 36 C20 31, 30 30, 36 22"
          fill="none"
          stroke="#7dd3fc"
          strokeWidth="1.6"
          strokeLinecap="round"
          opacity="0.75"
        />
        {/* Katana blade */}
        <path d="M13 35 L36 12 L33 17 L16 34 Z" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="0.6" />
        <line x1="14" y1="31" x2="19" y2="36" stroke="#c8aa6e" strokeWidth="2.4" strokeLinecap="round" />
        {/* Silhouette crest */}
        <path d="M19 16 L24 10 L29 16 L24 22 Z" fill="#38bdf8" opacity="0.28" />
      </svg>
    );
  }
  if (champId === 'ahri') {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" style={{ display: 'block', flexShrink: 0 }}>
        <defs>
          <radialGradient id="ahriBg" cx="50%" cy="40%" r="60%">
            <stop offset="0%" stopColor="#4c1d45" />
            <stop offset="100%" stopColor="#130a1c" />
          </radialGradient>
          <radialGradient id="ahriOrb" cx="40%" cy="35%" r="60%">
            <stop offset="0%" stopColor="#e0f2fe" />
            <stop offset="55%" stopColor="#22d3ee" />
            <stop offset="100%" stopColor="#0284c7" />
          </radialGradient>
        </defs>
        <circle cx="24" cy="24" r="22" fill="url(#ahriBg)" stroke="#ec4899" strokeWidth="2.2" />
        {/* Fox ears */}
        <path d="M13 21 L16 10 L22 18 Z" fill="#f8fafc" stroke="#ec4899" strokeWidth="1.2" />
        <path d="M35 21 L32 10 L26 18 Z" fill="#f8fafc" stroke="#ec4899" strokeWidth="1.2" />
        {/* Spirit orb */}
        <circle cx="24" cy="28" r="8.5" fill="url(#ahriOrb)" />
        <circle cx="24" cy="28" r="11" fill="none" stroke="#f472b6" strokeWidth="1.3" strokeDasharray="4 3" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" style={{ display: 'block', flexShrink: 0 }}>
      <defs>
        <radialGradient id="ezBg" cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#423213" />
          <stop offset="100%" stopColor="#0f172a" />
        </radialGradient>
      </defs>
      <circle cx="24" cy="24" r="22" fill="url(#ezBg)" stroke="#fbbf24" strokeWidth="2.2" />
      {/* Golden arcane bow crescent */}
      <path d="M14 14 Q36 24 14 34" fill="none" stroke="#fde047" strokeWidth="3.2" strokeLinecap="round" />
      <line x1="12" y1="24" x2="38" y2="24" stroke="#38bdf8" strokeWidth="2.6" strokeLinecap="round" />
      <polygon points="39,24 31,19 33,24 31,29" fill="#fde047" />
      <circle cx="19" cy="24" r="4" fill="#fbbf24" opacity="0.85" />
    </svg>
  );
}

export function LolMobaGame({ soundEnabled, playerName }: LolMobaGameProps) {
  const [selectedChamp, setSelectedChamp] = useState<ChampionId>('yasuo');
  const [shopOpen, setShopOpen] = useState(false);
  const [personalBest, setPersonalBest] = useState<CyberPersonalBest>(() => loadCyberPersonalBest());

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const terrainRef = useRef<HTMLCanvasElement | null>(null);
  const soundEnabledRef = useRef(soundEnabled);
  const touchControlsActive = useDevice((s) => s.touchControlsActive);
  const lolStickRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  soundEnabledRef.current = soundEnabled;

  const engineRef = useRef<EngineState>(createInitialEngine('yasuo', 'select'));
  const [hud, setHud] = useState<HudSnapshot>(() => buildHudSnapshot(engineRef.current));

  const playCue = useCallback((cue: Cue) => {
    if (soundEnabledRef.current) {
      play(cue);
    }
  }, []);

  const announce = useCallback(
    (text: string, sub: string | undefined, tone: 'gold' | 'cyan' | 'crimson', duration = 2.6) => {
      engineRef.current.announcement = { text, sub, tone, timer: duration };
      engineRef.current.dirtyHud = true;
    },
    [],
  );

  const spawnText = useCallback(
    (x: number, y: number, text: string, color: string, size = 13, bold = true) => {
      engineRef.current.texts.push({
        x,
        y,
        vy: -34,
        text,
        color,
        size,
        life: 0.9,
        maxLife: 0.9,
        bold,
      });
    },
    [],
  );

  const spawnBurst = useCallback(
    (x: number, y: number, color: string, count: number, speed = 120, size = 3.2) => {
      const particles = engineRef.current.particles;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = speed * (0.35 + Math.random() * 0.75);
        const life = 0.25 + Math.random() * 0.35;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          size: size * (0.65 + Math.random() * 0.7),
          color,
          alpha: 1,
          life,
          maxLife: life,
          drag: 0.92,
        });
      }
    },
    [],
  );

  const spawnRing = useCallback((x: number, y: number, color: string, size: number, life = 0.32) => {
    engineRef.current.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size,
      color,
      alpha: 0.9,
      life,
      maxLife: life,
      ring: true,
    });
  }, []);

  const grantXp = useCallback(
    (amount: number) => {
      const eng = engineRef.current;
      const p = eng.player;
      p.xp += amount;
      let leveled = false;
      while (p.level < 6) {
        const nextThreshold = XP_THRESHOLDS[p.level];
        if (nextThreshold === undefined || p.xp < nextThreshold) break;
        p.level += 1;
        leveled = true;
      }
      if (leveled) {
        const nextStats = computePlayerStats(eng.champId, p.level, eng.items);
        const hpGain = Math.max(0, nextStats.maxHp - p.maxHp);
        p.maxHp = nextStats.maxHp;
        p.hp = Math.min(p.maxHp, p.hp + hpGain + 95);
        p.maxMana = nextStats.maxMana;
        if (!CHAMPIONS[eng.champId].usesFlow) {
          p.mana = Math.min(p.maxMana, p.mana + 65);
        }
        eng.slashes.push({
          x: p.x,
          y: p.y,
          angle: 0,
          radius: 36,
          arc: Math.PI * 2,
          color: '#fbbf24',
          life: 0.65,
          maxLife: 0.65,
          kind: 'level_pillar',
        });
        spawnText(p.x, p.y - 34, `LÊN CẤP ${p.level}!`, '#fde047', 14, true);
        playCue('cyber_gold');
        eng.dirtyHud = true;
      }
    },
    [playCue, spawnText],
  );

  const finalizeMatch = useCallback(
    (outcome: 'victory' | 'defeat') => {
      const eng = engineRef.current;
      if (eng.phase !== 'playing') return;
      eng.phase = outcome;
      const timeBonus = Math.max(0, Math.round(240 - eng.matchTime) * 4);
      const rawScore = Math.max(
        200,
        Math.round(
          (outcome === 'victory' ? 1250 : 350) +
            eng.kills * 280 -
            eng.deaths * 140 +
            eng.cs * 32 +
            timeBonus +
            eng.damageDealt * 0.08,
        ),
      );
      const rank: 'S' | 'A' | 'B' =
        outcome === 'victory' && (rawScore >= 2600 || (eng.deaths === 0 && eng.kills >= 2))
          ? 'S'
          : outcome === 'victory' && rawScore >= 1850
            ? 'A'
            : 'B';
      eng.finalScore = rawScore;
      eng.finalRank = rank;
      eng.shakeIntensity = 12;

      const prevPb = loadCyberPersonalBest();
      const updated = saveCyberPersonalBest({
        lolBestScore: outcome === 'victory' ? rawScore : prevPb.lolBestScore,
        lolWins: outcome === 'victory' ? prevPb.lolWins + 1 : prevPb.lolWins,
        lolBestCs: eng.cs,
        lolBestKda: `${eng.kills}/${eng.deaths}`,
      });
      setPersonalBest(updated);

      if (outcome === 'victory') {
        playCue('cyber_victory');
        announce('CHIẾN THẮNG! TRỤ ĐỎ ĐÃ SỤP ĐỔ!', `Hạng ${rank} · Điểm ${rawScore}`, 'gold', 5);
      } else {
        playCue('error');
        announce('THẤT BẠI! TRỤ XANH ĐÃ BỊ PHÁ HỦY', 'Thử lại và làm chủ Đường Giữa!', 'crimson', 5);
      }
      setShopOpen(false);
      eng.dirtyHud = true;
      setHud(buildHudSnapshot(eng));
    },
    [announce, playCue],
  );

  const spawnMinionWave = useCallback(() => {
    const eng = engineRef.current;
    eng.waveCount += 1;
    const isCannonWave = eng.waveCount % 2 === 0;
    const scale = 1 + Math.min(0.45, (eng.waveCount - 1) * 0.05);

    const pushTeamWave = (team: Team) => {
      const baseX = team === 'blue' ? 128 : 772;
      const dir = team === 'blue' ? 1 : -1;
      const meleeY = [220, 260];
      const casterY = [214, 266];

      for (const my of meleeY) {
        eng.minions.push({
          id: eng.nextEntityId++,
          team,
          kind: 'melee',
          x: baseX + dir * 20,
          y: my,
          hp: Math.round(320 * scale),
          maxHp: Math.round(320 * scale),
          ad: Math.round(22 * scale),
          range: 40,
          speed: 74,
          radius: 10.5,
          goldValue: 21,
          xpValue: 28,
          attackCd: 0.2,
          facing: team === 'blue' ? 0 : Math.PI,
          airborneTimer: 0,
          charmTimer: 0,
          hitFlash: 0,
          walkPhase: Math.random() * 6,
        });
      }
      for (const cy of casterY) {
        eng.minions.push({
          id: eng.nextEntityId++,
          team,
          kind: 'caster',
          x: baseX - dir * 10,
          y: cy,
          hp: Math.round(210 * scale),
          maxHp: Math.round(210 * scale),
          ad: Math.round(26 * scale),
          range: 132,
          speed: 72,
          radius: 9.5,
          goldValue: 14,
          xpValue: 20,
          attackCd: 0.3,
          facing: team === 'blue' ? 0 : Math.PI,
          airborneTimer: 0,
          charmTimer: 0,
          hitFlash: 0,
          walkPhase: Math.random() * 6,
        });
      }
      if (isCannonWave) {
        eng.minions.push({
          id: eng.nextEntityId++,
          team,
          kind: 'cannon',
          x: baseX + dir * 4,
          y: 240,
          hp: Math.round(580 * scale),
          maxHp: Math.round(580 * scale),
          ad: Math.round(38 * scale),
          range: 148,
          speed: 68,
          radius: 13.5,
          goldValue: 60,
          xpValue: 55,
          attackCd: 0.35,
          facing: team === 'blue' ? 0 : Math.PI,
          airborneTimer: 0,
          charmTimer: 0,
          hitFlash: 0,
          walkPhase: 0,
        });
      }
    };

    pushTeamWave('blue');
    pushTeamWave('red');
  }, []);

  const damageZed = useCallback(
    (rawAmount: number, flavor: DamageFlavor, fromPlayer: boolean, detonateEzMark = true): number => {
      const eng = engineRef.current;
      const z = eng.zed;
      if (!z.alive || eng.phase !== 'playing') return 0;

      let total = Math.max(1, Math.round(rawAmount));
      let critApplied = flavor === 'crit';

      if (fromPlayer && flavor === 'physical') {
        const stats = computePlayerStats(eng.champId, eng.player.level, eng.items);
        if (Math.random() < stats.critChance) {
          total = Math.round(total * 1.75);
          critApplied = true;
        }
      }

      z.hp -= total;
      z.hitFlash = 0.14;

      if (fromPlayer) {
        eng.damageDealt += total;
        // Player hitting Zed inside Red Turret range triggers authentic LoL turret aggro!
        if (
          !eng.redTurret.destroyed &&
          dist(eng.player.x, eng.player.y, eng.redTurret.x, eng.redTurret.y) <= eng.redTurret.range
        ) {
          eng.redTurret.aggroPlayerTimer = 3.2;
        }
      }

      const dmgColor = critApplied
        ? '#fb923c'
        : flavor === 'magic'
          ? '#38bdf8'
          : flavor === 'true'
            ? '#f0abfc'
            : '#f8fafc';
      spawnText(
        z.x + (Math.random() - 0.5) * 18,
        z.y - 26,
        critApplied ? `${total}!` : `${total}`,
        dmgColor,
        critApplied ? 15 : 12.5,
        true,
      );
      spawnBurst(z.x, z.y, critApplied ? '#fb923c' : '#ef4444', critApplied ? 8 : 5, 110, 2.8);

      // Ezreal W Essence Flux detonation!
      if (fromPlayer && detonateEzMark && z.ezMarkTimer > 0 && eng.champId === 'ezreal') {
        z.ezMarkTimer = 0;
        const stats = computePlayerStats(eng.champId, eng.player.level, eng.items);
        const bonus = Math.round(95 + stats.ad * 1.1);
        z.hp -= bonus;
        eng.damageDealt += bonus;
        eng.player.mana = Math.min(eng.player.maxMana, eng.player.mana + 30);
        spawnRing(z.x, z.y, '#fbbf24', 34, 0.35);
        spawnBurst(z.x, z.y, '#fde047', 12, 145, 3.2);
        spawnText(z.x, z.y - 44, `NỔ TINH HOA +${bonus}!`, '#fde047', 13, true);
        playCue('cyber_gold');
      } else if (fromPlayer) {
        playCue('cyber_hitmarker');
      }

      if (z.hp <= 0) {
        z.hp = 0;
        z.alive = false;
        z.respawnTimer = 10;
        z.airborneTimer = 0;
        z.charmTimer = 0;
        z.ezMarkTimer = 0;
        eng.zedAi.shadow = null;
        if (eng.targetLock?.kind === 'zed') eng.targetLock = null;

        spawnBurst(z.x, z.y, '#dc2626', 24, 175, 4);
        spawnRing(z.x, z.y, '#fbbf24', 44, 0.45);
        eng.shakeIntensity = Math.max(eng.shakeIntensity, 7);

        if (fromPlayer) {
          eng.kills += 1;
          eng.killStreak += 1;
          eng.gold += 300;
          grantXp(140);
          spawnText(z.x, z.y - 32, '+300 G', '#fde047', 15, true);
          playCue('cyber_kill_streak');
          const headline =
            eng.kills === 1
              ? 'CHIẾN CÔNG ĐẦU! HẠ GỤC ZED!'
              : eng.killStreak >= 3
                ? `KHÔNG THỂ CẢN PHÁ! (${eng.killStreak} MẠNG LIÊN TIẾP)`
                : `ĐÃ HẠ GỤC ZED! (+300 VÀNG)`;
          announce(headline, 'Đẩy nhanh đợt lính vào Trụ Đỏ!', 'gold', 3.1);
        } else {
          announce('ZED ĐÃ BỊ HẠ GỤC!', 'Đường Giữa đang rộng mở', 'cyan', 2.4);
        }
        eng.dirtyHud = true;
      }

      return total;
    },
    [announce, grantXp, playCue, spawnBurst, spawnRing, spawnText],
  );

  const damageMinion = useCallback(
    (m: MinionEntity, rawAmount: number, flavor: DamageFlavor, fromPlayer: boolean) => {
      const eng = engineRef.current;
      if (m.hp <= 0) return;

      let total = Math.max(1, Math.round(rawAmount));
      let critApplied = flavor === 'crit';
      if (fromPlayer && flavor === 'physical') {
        const stats = computePlayerStats(eng.champId, eng.player.level, eng.items);
        if (Math.random() < stats.critChance) {
          total = Math.round(total * 1.75);
          critApplied = true;
        }
      }

      m.hp -= total;
      m.hitFlash = 0.12;

      if (fromPlayer) {
        eng.damageDealt += total;
        const dmgColor = critApplied
          ? '#fb923c'
          : flavor === 'magic'
            ? '#38bdf8'
            : flavor === 'true'
              ? '#f0abfc'
              : '#e2e8f0';
        spawnText(
          m.x + (Math.random() - 0.5) * 10,
          m.y - 16,
          critApplied ? `${total}!` : `${total}`,
          dmgColor,
          critApplied ? 13 : 11,
          critApplied,
        );
      }

      if (m.hp <= 0) {
        spawnBurst(m.x, m.y, m.team === 'red' ? '#f87171' : '#60a5fa', 8, 85, 2.5);
        if (m.team === 'red') {
          if (fromPlayer) {
            eng.cs += 1;
            eng.gold += m.goldValue;
            grantXp(m.xpValue);
            spawnText(m.x, m.y - 24, `+${m.goldValue}G`, '#fde047', 12.5, true);
            playCue('cyber_gold');
            eng.dirtyHud = true;
          } else if (dist(eng.player.x, eng.player.y, m.x, m.y) < 260) {
            // Proximity XP when near dying enemy minion
            grantXp(Math.round(m.xpValue * 0.65));
          }
        } else if (eng.zed.alive && dist(eng.zed.x, eng.zed.y, m.x, m.y) < 220) {
          // Zed slowly gains XP alongside lane tempo
          eng.zed.xp += m.xpValue;
          const zedNextXp = XP_THRESHOLDS[eng.zed.level];
          if (eng.zed.level < 6 && zedNextXp !== undefined && eng.zed.xp >= zedNextXp) {
            eng.zed.level += 1;
            eng.zed.maxHp = 660 + (eng.zed.level - 1) * 80;
            eng.zed.hp = Math.min(eng.zed.maxHp, eng.zed.hp + 90);
          }
        }
        if (eng.targetLock?.kind === 'minion' && eng.targetLock.id === m.id) {
          eng.targetLock = null;
        }
      }
    },
    [grantXp, playCue, spawnBurst, spawnText],
  );

  const damageTurret = useCallback(
    (turret: TurretEntity, rawAmount: number, fromPlayer: boolean, detonateEzMark = true) => {
      const eng = engineRef.current;
      if (turret.destroyed || eng.phase !== 'playing') return;

      let total = Math.max(1, Math.round(rawAmount));
      turret.hp -= total;
      turret.hitFlash = 0.14;

      if (fromPlayer) {
        eng.damageDealt += total;
        spawnText(turret.x + (Math.random() - 0.5) * 18, turret.y - 34, `${total}`, '#f8fafc', 12.5, true);
        spawnBurst(turret.x, turret.y - 8, '#fbbf24', 5, 95, 2.5);
        playCue('cyber_hitmarker');

        if (detonateEzMark && turret.ezMarkTimer > 0 && eng.champId === 'ezreal') {
          turret.ezMarkTimer = 0;
          const stats = computePlayerStats(eng.champId, eng.player.level, eng.items);
          const bonus = Math.round(95 + stats.ad * 1.1);
          turret.hp -= bonus;
          eng.damageDealt += bonus;
          total += bonus;
          spawnRing(turret.x, turret.y, '#fbbf24', 42, 0.36);
          spawnBurst(turret.x, turret.y, '#fde047', 14, 150, 3.2);
          spawnText(turret.x, turret.y - 50, `NỔ TRỤ +${bonus}!`, '#fde047', 13.5, true);
          playCue('cyber_gold');
        }
      }

      if (turret.hp <= 0) {
        turret.hp = 0;
        turret.destroyed = true;
        spawnBurst(turret.x, turret.y, turret.team === 'red' ? '#ef4444' : '#38bdf8', 36, 220, 5);
        spawnBurst(turret.x, turret.y, '#fbbf24', 22, 160, 4);
        spawnRing(turret.x, turret.y, '#fde047', 88, 0.65);
        finalizeMatch(turret.team === 'red' ? 'victory' : 'defeat');
      }
    },
    [finalizeMatch, playCue, spawnBurst, spawnRing, spawnText],
  );

  const damagePlayer = useCallback(
    (rawAmount: number, fromZed: boolean) => {
      const eng = engineRef.current;
      const p = eng.player;
      if (!p.alive || eng.phase !== 'playing') return;

      // Yasuo passive Flow wind shield auto-proc at 100 Flow!
      if (eng.champId === 'yasuo' && p.mana >= 100 && p.shield <= 0) {
        p.mana = 0;
        p.shield = 85 + p.level * 15;
        p.shieldTimer = 2.6;
        spawnRing(p.x, p.y, '#38bdf8', 28, 0.35);
        spawnText(p.x, p.y - 34, `GIÁP GIÓ +${p.shield}`, '#38bdf8', 11.5, true);
        playCue('cyber_windwall');
      }

      let remaining = Math.max(1, Math.round(rawAmount));
      if (p.shield > 0) {
        const absorbed = Math.min(p.shield, remaining);
        p.shield -= absorbed;
        remaining -= absorbed;
      }

      if (remaining > 0) {
        p.hp -= remaining;
        p.hitFlash = 0.15;
        spawnText(p.x + (Math.random() - 0.5) * 14, p.y - 24, `-${remaining}`, '#f87171', 12, true);
      }

      // Zed attacking player inside Blue Turret range draws Blue Turret aggro!
      if (
        fromZed &&
        !eng.blueTurret.destroyed &&
        dist(eng.zed.x, eng.zed.y, eng.blueTurret.x, eng.blueTurret.y) <= eng.blueTurret.range
      ) {
        eng.blueTurret.aggroZedTimer = 3.2;
      }

      if (p.hp <= 0) {
        p.hp = 0;
        p.alive = false;
        p.respawnTimer = 5;
        p.shield = 0;
        p.dashTimer = 0;
        eng.deaths += 1;
        eng.killStreak = 0;
        eng.targetLock = null;
        eng.foxFires = [];
        spawnBurst(p.x, p.y, '#38bdf8', 22, 160, 4);
        eng.shakeIntensity = Math.max(eng.shakeIntensity, 8);
        playCue('error');
        announce('BẠN ĐÃ BỊ HẠ GỤC!', 'Hồi sinh tại Bệ Đá Cổ sau 5 giây...', 'crimson', 3.0);
        eng.dirtyHud = true;
      }
    },
    [announce, playCue, spawnBurst, spawnRing, spawnText],
  );

  const launchPlayerAutoAttack = useCallback(
    (target: { kind: 'zed' | 'minion' | 'turret'; minion?: MinionEntity }) => {
      const eng = engineRef.current;
      const p = eng.player;
      const cfg = CHAMPIONS[eng.champId];
      const stats = computePlayerStats(eng.champId, p.level, eng.items);

      let tx = eng.zed.x;
      let ty = eng.zed.y;
      if (target.kind === 'minion' && target.minion) {
        tx = target.minion.x;
        ty = target.minion.y;
      } else if (target.kind === 'turret') {
        tx = eng.redTurret.x;
        ty = eng.redTurret.y;
      }

      const angle = Math.atan2(ty - p.y, tx - p.x);
      p.facing = angle;
      p.attackCooldown = 1 / stats.attackSpeed;
      p.attackAnimTimer = 0.18;

      if (cfg.isMelee) {
        eng.slashes.push({
          x: p.x,
          y: p.y,
          angle,
          radius: 50,
          arc: 1.55,
          color: '#e0f2fe',
          secondaryColor: '#38bdf8',
          life: 0.18,
          maxLife: 0.18,
          kind: 'arc',
        });
        playCue('cyber_slash');
        if (target.kind === 'zed') {
          damageZed(stats.ad, 'physical', true);
        } else if (target.kind === 'minion' && target.minion) {
          damageMinion(target.minion, stats.ad, 'physical', true);
        } else if (target.kind === 'turret') {
          damageTurret(eng.redTurret, stats.ad, true);
        }
      } else {
        const speed = 560;
        eng.projectiles.push({
          id: eng.nextEntityId++,
          team: 'blue',
          kind: 'player_aa',
          x: p.x + Math.cos(angle) * 16,
          y: p.y + Math.sin(angle) * 16,
          prevX: p.x,
          prevY: p.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          speed,
          radius: 5.5,
          damage: stats.ad,
          damageFlavor: 'physical',
          traveled: 0,
          maxRange: 340,
          piercing: false,
          blockable: false,
          hitIds: new Set(),
          hitZed: false,
          hitPlayer: false,
          hitTurret: false,
          life: 1.2,
          angle,
          spin: 0,
          homingTarget: target.kind,
          homingTargetId: target.minion?.id,
          color: eng.champId === 'ahri' ? '#38bdf8' : '#fde047',
        });
        playCue('cyber_shot');
      }
    },
    [damageMinion, damageTurret, damageZed, playCue],
  );

  const castAbility = useCallback(
    (slot: 'Q' | 'W' | 'E' | 'R' | 'D' | 'F', preferSmartAim = false) => {
      const eng = engineRef.current;
      if (eng.phase !== 'playing' || !eng.player.alive) return;
      const p = eng.player;
      const cfg = CHAMPIONS[eng.champId];
      const stats = computePlayerStats(eng.champId, p.level, eng.items);

      // Compute aim direction toward cursor (or smart-aim Zed / nearest enemy when clicked from HUD)
      let aimX = eng.mouseX;
      let aimY = eng.mouseY;
      if (preferSmartAim || dist(p.x, p.y, aimX, aimY) < 8) {
        if (eng.zed.alive) {
          aimX = eng.zed.x;
          aimY = eng.zed.y;
        } else {
          const nearEnemy = eng.minions
            .filter((m) => m.team === 'red' && m.hp > 0)
            .sort((a, b) => dist(p.x, p.y, a.x, a.y) - dist(p.x, p.y, b.x, b.y))[0];
          if (nearEnemy) {
            aimX = nearEnemy.x;
            aimY = nearEnemy.y;
          } else if (!eng.redTurret.destroyed) {
            aimX = eng.redTurret.x;
            aimY = eng.redTurret.y;
          } else {
            aimX = p.x + Math.cos(p.facing) * 120;
            aimY = p.y + Math.sin(p.facing) * 120;
          }
        }
      }
      const aimAngle = Math.atan2(aimY - p.y, aimX - p.x);

      // Universal Summoner Spell D: Flash
      if (slot === 'D') {
        if (eng.cooldowns.D > 0) return;
        const flashDist = Math.min(155, Math.max(95, dist(p.x, p.y, aimX, aimY)));
        spawnBurst(p.x, p.y, '#fde047', 16, 130, 3.6);
        spawnRing(p.x, p.y, '#fbbf24', 28, 0.3);
        p.x = clamp(p.x + Math.cos(aimAngle) * flashDist, LANE_MIN_X, LANE_MAX_X);
        p.y = clamp(p.y + Math.sin(aimAngle) * flashDist, LANE_MIN_Y, LANE_MAX_Y);
        p.facing = aimAngle;
        p.dashTimer = 0;
        p.movingToPoint = false;
        spawnBurst(p.x, p.y, '#fef08a', 18, 145, 3.8);
        spawnRing(p.x, p.y, '#fbbf24', 36, 0.35);
        spawnText(p.x, p.y - 28, 'TỐC BIẾN!', '#fde047', 12, true);
        eng.cooldowns.D = FLASH_CD;
        playCue('cyber_dash');
        eng.dirtyHud = true;
        return;
      }

      // Universal Summoner Spell F: Heal
      if (slot === 'F') {
        if (eng.cooldowns.F > 0) return;
        const healAmt = 180 + 25 * p.level;
        p.hp = Math.min(p.maxHp, p.hp + healAmt);
        p.hasteTimer = Math.max(p.hasteTimer, 1.6);
        p.hasteFactor = Math.max(p.hasteFactor, 1.28);
        eng.slashes.push({
          x: p.x,
          y: p.y,
          angle: 0,
          radius: 44,
          arc: Math.PI * 2,
          color: '#34d399',
          life: 0.48,
          maxLife: 0.48,
          kind: 'heal_ring',
        });
        spawnBurst(p.x, p.y, '#34d399', 16, 105, 3.4);
        spawnText(p.x, p.y - 30, `+${healAmt} HP`, '#4ade80', 14, true);
        eng.cooldowns.F = HEAL_CD;
        playCue('pop');
        eng.dirtyHud = true;
        return;
      }

      // Ahri R multi-charge recast exception (up to 3 dashes inside 8s window)
      const isAhriRecast =
        eng.champId === 'ahri' && slot === 'R' && eng.ahriRCharges > 0 && eng.ahriRWindow > 0;

      if (!isAhriRecast && eng.cooldowns[slot] > 0) return;
      if (isAhriRecast && eng.ahriRLockout > 0) return;

      const meta = cfg.abilities[slot];
      const manaCost = isAhriRecast ? 0 : meta.manaCost;
      if (!cfg.usesFlow && p.mana < manaCost) {
        spawnText(p.x, p.y - 26, 'THIẾU NĂNG LƯỢNG!', '#60a5fa', 11.5, true);
        playCue('error');
        return;
      }
      if (!cfg.usesFlow) {
        p.mana = Math.max(0, p.mana - manaCost);
      }

      p.facing = aimAngle;

      // ==================== YASUO KIT ====================
      if (eng.champId === 'yasuo') {
        if (slot === 'Q') {
          eng.cooldowns.Q = meta.cd;
          const isEqSpin = p.dashTimer > 0 || eng.eqWindowTimer > 0;
          if (eng.qStacks >= 2) {
            // Gathering Storm Tornado or EQ Circular Knockup!
            eng.qStacks = 0;
            eng.qStackTimer = 0;
            if (isEqSpin) {
              eng.slashes.push({
                x: p.x,
                y: p.y,
                angle: 0,
                radius: 96,
                arc: Math.PI * 2,
                color: '#38bdf8',
                secondaryColor: '#e0f2fe',
                life: 0.38,
                maxLife: 0.38,
                kind: 'spin',
              });
              spawnBurst(p.x, p.y, '#7dd3fc', 20, 160, 3.6);
              playCue('cyber_windwall');
              playCue('cyber_slash');
              const spinDmg = stats.ad * 1.32 + 42;
              if (eng.zed.alive && dist(p.x, p.y, eng.zed.x, eng.zed.y) <= 104) {
                eng.zed.airborneTimer = 1.1;
                eng.zed.airborneDuration = 1.1;
                damageZed(spinDmg, 'physical', true);
                spawnText(eng.zed.x, eng.zed.y - 42, 'HẤT TUNG!', '#7dd3fc', 13, true);
              }
              for (const m of eng.minions) {
                if (m.team === 'red' && m.hp > 0 && dist(p.x, p.y, m.x, m.y) <= 104) {
                  m.airborneTimer = 1.1;
                  damageMinion(m, spinDmg, 'physical', true);
                }
              }
            } else {
              const speed = 445;
              eng.projectiles.push({
                id: eng.nextEntityId++,
                team: 'blue',
                kind: 'tornado',
                x: p.x + Math.cos(aimAngle) * 20,
                y: p.y + Math.sin(aimAngle) * 20,
                prevX: p.x,
                prevY: p.y,
                vx: Math.cos(aimAngle) * speed,
                vy: Math.sin(aimAngle) * speed,
                speed,
                radius: 28,
                damage: stats.ad * 1.3 + 42,
                damageFlavor: 'physical',
                traveled: 0,
                maxRange: 440,
                piercing: true,
                blockable: false,
                hitIds: new Set(),
                hitZed: false,
                hitPlayer: false,
                hitTurret: false,
                life: 1.2,
                angle: aimAngle,
                spin: 0,
                color: '#38bdf8',
              });
              spawnBurst(p.x + Math.cos(aimAngle) * 18, p.y + Math.sin(aimAngle) * 18, '#7dd3fc', 12, 110, 3);
              playCue('cyber_windwall');
              playCue('cyber_slash');
            }
          } else {
            // Piercing Steel Thrust (145px reach) or EQ Spin
            const dmg = stats.ad * 1.16 + 24;
            let hitSomething = false;
            if (isEqSpin) {
              eng.slashes.push({
                x: p.x,
                y: p.y,
                angle: 0,
                radius: 90,
                arc: Math.PI * 2,
                color: '#e0f2fe',
                secondaryColor: '#38bdf8',
                life: 0.28,
                maxLife: 0.28,
                kind: 'spin',
              });
              if (eng.zed.alive && dist(p.x, p.y, eng.zed.x, eng.zed.y) <= 96) {
                damageZed(dmg, 'physical', true);
                hitSomething = true;
              }
              for (const m of eng.minions) {
                if (m.team === 'red' && m.hp > 0 && dist(p.x, p.y, m.x, m.y) <= 96) {
                  damageMinion(m, dmg, 'physical', true);
                  hitSomething = true;
                }
              }
            } else {
              const reach = 145;
              const endX = p.x + Math.cos(aimAngle) * reach;
              const endY = p.y + Math.sin(aimAngle) * reach;
              eng.slashes.push({
                x: p.x,
                y: p.y,
                angle: aimAngle,
                radius: 26,
                length: reach,
                arc: 0.4,
                color: '#f8fafc',
                secondaryColor: '#38bdf8',
                life: 0.2,
                maxLife: 0.2,
                kind: 'thrust',
              });

              if (
                eng.zed.alive &&
                pointToSegmentDistSq(eng.zed.x, eng.zed.y, p.x, p.y, endX, endY) <= 34 * 34
              ) {
                damageZed(dmg, 'physical', true);
                hitSomething = true;
              }
              for (const m of eng.minions) {
                if (
                  m.team === 'red' &&
                  m.hp > 0 &&
                  pointToSegmentDistSq(m.x, m.y, p.x, p.y, endX, endY) <= (m.radius + 22) ** 2
                ) {
                  damageMinion(m, dmg, 'physical', true);
                  hitSomething = true;
                }
              }
            }
            playCue('cyber_slash');
            if (hitSomething) {
              eng.qStacks = Math.min(2, eng.qStacks + 1);
              eng.qStackTimer = 6.5;
              if (eng.qStacks === 2) {
                spawnRing(p.x, p.y, '#38bdf8', 32, 0.35);
                spawnText(p.x, p.y - 32, 'TỤ LỐC XOÁY!', '#7dd3fc', 12, true);
              }
            }
          }
          eng.dirtyHud = true;
          return;
        }

        if (slot === 'W') {
          eng.cooldowns.W = meta.cd;
          const nx = Math.cos(aimAngle);
          const ny = Math.sin(aimAngle);
          const wx = p.x + nx * 58;
          const wy = p.y + ny * 58;
          eng.windwalls.push({
            x: wx,
            y: wy,
            nx,
            ny,
            tx: -ny,
            ty: nx,
            halfWidth: 50,
            life: 3.2,
            maxLife: 3.2,
          });
          spawnBurst(wx, wy, '#22d3ee', 16, 120, 3.2);
          spawnText(wx, wy - 20, 'TƯỜNG GIÓ!', '#22d3ee', 12, true);
          playCue('cyber_windwall');
          eng.dirtyHud = true;
          return;
        }

        if (slot === 'E') {
          eng.cooldowns.E = meta.cd;
          const dashDist = 138;
          p.dashStartX = p.x;
          p.dashStartY = p.y;
          p.dashEndX = clamp(p.x + Math.cos(aimAngle) * dashDist, LANE_MIN_X, LANE_MAX_X);
          p.dashEndY = clamp(p.y + Math.sin(aimAngle) * dashDist, LANE_MIN_Y, LANE_MAX_Y);
          p.dashDuration = 0.17;
          p.dashTimer = 0.17;
          p.dashHitIds.clear();
          p.dashSlashDamage = stats.ad * 0.85 + 32;
          p.movingToPoint = false;
          eng.eqWindowTimer = 0.28;
          eng.afterimages.push({
            x: p.x,
            y: p.y,
            facing: aimAngle,
            champ: 'yasuo',
            life: 0.3,
            maxLife: 0.3,
          });
          playCue('cyber_dash');
          eng.dirtyHud = true;
          return;
        }

        if (slot === 'R') {
          const z = eng.zed;
          const maxRange = z.airborneTimer > 0 ? 430 : 305;
          if (!z.alive || dist(p.x, p.y, z.x, z.y) > maxRange) {
            spawnText(
              p.x,
              p.y - 30,
              z.alive ? 'ZED NGOÀI TẦM TRĂN TRỐI!' : 'ZED CHƯA HỒI SINH!',
              '#fbbf24',
              11.5,
              true,
            );
            playCue('error');
            return;
          }
          eng.cooldowns.R = meta.cd;
          const wasAirborne = z.airborneTimer > 0;
          eng.afterimages.push({
            x: p.x,
            y: p.y,
            facing: p.facing,
            champ: 'yasuo',
            life: 0.4,
            maxLife: 0.4,
          });
          const behindX = clamp(z.x + (z.x >= p.x ? 26 : -26), LANE_MIN_X, LANE_MAX_X);
          p.x = behindX;
          p.y = clamp(z.y, LANE_MIN_Y, LANE_MAX_Y);
          p.facing = Math.atan2(z.y - p.y, z.x - p.x);
          p.movingToPoint = false;
          p.shield = Math.max(p.shield, 120);
          p.shieldTimer = 3.5;

          z.airborneTimer = Math.max(z.airborneTimer, 0.72);
          z.airborneDuration = Math.max(z.airborneDuration, 0.72);

          eng.slashes.push({
            x: z.x,
            y: z.y,
            angle: aimAngle,
            radius: 56,
            arc: Math.PI * 2,
            color: '#fbbf24',
            secondaryColor: '#38bdf8',
            life: 0.48,
            maxLife: 0.48,
            kind: 'x_cut',
          });
          spawnBurst(z.x, z.y, '#fbbf24', 22, 180, 3.8);
          spawnBurst(z.x, z.y, '#38bdf8', 18, 150, 3.2);
          eng.shakeIntensity = 9;
          playCue('cyber_ult');

          const ultDmg = (stats.ad * 2.1 + 115) * (wasAirborne ? 1.35 : 1);
          damageZed(ultDmg, 'crit', true);
          announce(
            wasAirborne ? 'SORYE GE TON! TRĂN TRỐI HOÀN HẢO!' : 'TRĂN TRỐI!',
            '+120 Lá Chắn · Xuyên Giáp Chí Mạng',
            'gold',
            2.1,
          );
          eng.dirtyHud = true;
          return;
        }
      }

      // ==================== AHRI KIT ====================
      if (eng.champId === 'ahri') {
        if (slot === 'Q') {
          eng.cooldowns.Q = meta.cd;
          const speed = 475;
          eng.projectiles.push({
            id: eng.nextEntityId++,
            team: 'blue',
            kind: 'ahri_orb',
            x: p.x + Math.cos(aimAngle) * 18,
            y: p.y + Math.sin(aimAngle) * 18,
            prevX: p.x,
            prevY: p.y,
            vx: Math.cos(aimAngle) * speed,
            vy: Math.sin(aimAngle) * speed,
            speed,
            radius: 15,
            damage: 66 + stats.ad * 0.92,
            damageFlavor: 'magic',
            traveled: 0,
            maxRange: 305,
            piercing: true,
            blockable: false,
            hitIds: new Set(),
            hitZed: false,
            hitPlayer: false,
            hitTurret: false,
            life: 2.2,
            angle: aimAngle,
            spin: 0,
            orbReturning: false,
            color: '#22d3ee',
          });
          playCue('cyber_dash');
          eng.dirtyHud = true;
          return;
        }

        if (slot === 'W') {
          eng.cooldowns.W = meta.cd;
          p.hasteTimer = Math.max(p.hasteTimer, 1.65);
          p.hasteFactor = Math.max(p.hasteFactor, 1.32);
          eng.foxFires = [
            { angle: 0, life: 3.4, armDelay: 0.2 },
            { angle: (Math.PI * 2) / 3, life: 3.4, armDelay: 0.34 },
            { angle: (Math.PI * 4) / 3, life: 3.4, armDelay: 0.48 },
          ];
          spawnRing(p.x, p.y, '#60a5fa', 30, 0.3);
          playCue('pop');
          eng.dirtyHud = true;
          return;
        }

        if (slot === 'E') {
          eng.cooldowns.E = meta.cd;
          const speed = 490;
          eng.projectiles.push({
            id: eng.nextEntityId++,
            team: 'blue',
            kind: 'ahri_charm',
            x: p.x + Math.cos(aimAngle) * 18,
            y: p.y + Math.sin(aimAngle) * 18,
            prevX: p.x,
            prevY: p.y,
            vx: Math.cos(aimAngle) * speed,
            vy: Math.sin(aimAngle) * speed,
            speed,
            radius: 12,
            damage: 68 + stats.ad * 0.85,
            damageFlavor: 'magic',
            traveled: 0,
            maxRange: 350,
            piercing: false,
            blockable: false,
            hitIds: new Set(),
            hitZed: false,
            hitPlayer: false,
            hitTurret: false,
            life: 1.0,
            angle: aimAngle,
            spin: 0,
            color: '#f472b6',
          });
          playCue('cyber_windwall');
          eng.dirtyHud = true;
          return;
        }

        if (slot === 'R') {
          if (!isAhriRecast) {
            eng.ahriRCharges = 2;
            eng.ahriRWindow = 8.0;
          } else {
            eng.ahriRCharges -= 1;
            if (eng.ahriRCharges <= 0) {
              eng.ahriRWindow = 0;
              eng.cooldowns.R = meta.cd;
            }
          }
          eng.ahriRLockout = 0.5;
          const dashDist = 148;
          p.dashStartX = p.x;
          p.dashStartY = p.y;
          p.dashEndX = clamp(p.x + Math.cos(aimAngle) * dashDist, LANE_MIN_X, LANE_MAX_X);
          p.dashEndY = clamp(p.y + Math.sin(aimAngle) * dashDist, LANE_MIN_Y, LANE_MAX_Y);
          p.dashDuration = 0.16;
          p.dashTimer = 0.16;
          p.dashHitIds.clear();
          p.dashSlashDamage = 0;
          p.movingToPoint = false;
          eng.afterimages.push({
            x: p.x,
            y: p.y,
            facing: aimAngle,
            champ: 'ahri',
            life: 0.35,
            maxLife: 0.35,
          });
          spawnBurst(p.x, p.y, '#c084fc', 14, 130, 3.2);
          playCue('cyber_ult');

          // Fire 3 homing spirit bolts from dash end/current position prioritizing Zed!
          const targets: Array<{ kind: 'zed' | 'minion'; id?: number; x: number; y: number }> = [];
          if (eng.zed.alive && dist(p.dashEndX, p.dashEndY, eng.zed.x, eng.zed.y) <= 320) {
            targets.push({ kind: 'zed', x: eng.zed.x, y: eng.zed.y });
          }
          const nearMinions = eng.minions
            .filter((m) => m.team === 'red' && m.hp > 0 && dist(p.dashEndX, p.dashEndY, m.x, m.y) <= 280)
            .sort((a, b) => dist(p.dashEndX, p.dashEndY, a.x, a.y) - dist(p.dashEndX, p.dashEndY, b.x, b.y));
          for (const m of nearMinions) {
            if (targets.length >= 3) break;
            targets.push({ kind: 'minion', id: m.id, x: m.x, y: m.y });
          }
          // Fill up to 3 bolts focused on Zed if Zed is primary target
          while (
            targets.length > 0 &&
            targets.length < 3 &&
            eng.zed.alive &&
            dist(p.dashEndX, p.dashEndY, eng.zed.x, eng.zed.y) <= 320
          ) {
            targets.push({ kind: 'zed', x: eng.zed.x, y: eng.zed.y });
          }
          targets.forEach((t, idx) => {
            const spread = (idx - 1) * 0.35;
            const ba = Math.atan2(t.y - p.y, t.x - p.x) + spread;
            const speed = 470;
            eng.projectiles.push({
              id: eng.nextEntityId++,
              team: 'blue',
              kind: 'ahri_ult_bolt',
              x: p.x + Math.cos(ba) * 14,
              y: p.y + Math.sin(ba) * 14,
              prevX: p.x,
              prevY: p.y,
              vx: Math.cos(ba) * speed,
              vy: Math.sin(ba) * speed,
              speed,
              radius: 7,
              damage: 56 + stats.ad * 0.72,
              damageFlavor: 'magic',
              traveled: 0,
              maxRange: 380,
              piercing: false,
              blockable: false,
              hitIds: new Set(),
              hitZed: false,
              hitPlayer: false,
              hitTurret: false,
              life: 1.4,
              angle: ba,
              spin: 0,
              homingTarget: t.kind,
              homingTargetId: t.id,
              color: '#38bdf8',
            });
          });
          eng.dirtyHud = true;
          return;
        }
      }

      // ==================== EZREAL KIT ====================
      if (eng.champId === 'ezreal') {
        if (slot === 'Q') {
          eng.cooldowns.Q = meta.cd;
          const speed = 630;
          eng.projectiles.push({
            id: eng.nextEntityId++,
            team: 'blue',
            kind: 'ez_q',
            x: p.x + Math.cos(aimAngle) * 18,
            y: p.y + Math.sin(aimAngle) * 18,
            prevX: p.x,
            prevY: p.y,
            vx: Math.cos(aimAngle) * speed,
            vy: Math.sin(aimAngle) * speed,
            speed,
            radius: 9,
            damage: stats.ad * 1.28 + 32,
            damageFlavor: 'physical',
            traveled: 0,
            maxRange: 395,
            piercing: false,
            blockable: false,
            hitIds: new Set(),
            hitZed: false,
            hitPlayer: false,
            hitTurret: false,
            life: 0.9,
            angle: aimAngle,
            spin: 0,
            color: '#38bdf8',
          });
          playCue('cyber_shot');
          eng.dirtyHud = true;
          return;
        }

        if (slot === 'W') {
          eng.cooldowns.W = meta.cd;
          const speed = 510;
          eng.projectiles.push({
            id: eng.nextEntityId++,
            team: 'blue',
            kind: 'ez_w',
            x: p.x + Math.cos(aimAngle) * 18,
            y: p.y + Math.sin(aimAngle) * 18,
            prevX: p.x,
            prevY: p.y,
            vx: Math.cos(aimAngle) * speed,
            vy: Math.sin(aimAngle) * speed,
            speed,
            radius: 15,
            damage: 0,
            damageFlavor: 'magic',
            traveled: 0,
            maxRange: 380,
            piercing: false,
            blockable: false,
            hitIds: new Set(),
            hitZed: false,
            hitPlayer: false,
            hitTurret: false,
            life: 1.0,
            angle: aimAngle,
            spin: 0,
            color: '#fbbf24',
          });
          playCue('cyber_windwall');
          eng.dirtyHud = true;
          return;
        }

        if (slot === 'E') {
          eng.cooldowns.E = meta.cd;
          const blinkDist = Math.min(155, Math.max(95, dist(p.x, p.y, aimX, aimY)));
          spawnBurst(p.x, p.y, '#fbbf24', 14, 120, 3.2);
          spawnRing(p.x, p.y, '#fde047', 26, 0.28);
          p.x = clamp(p.x + Math.cos(aimAngle) * blinkDist, LANE_MIN_X, LANE_MAX_X);
          p.y = clamp(p.y + Math.sin(aimAngle) * blinkDist, LANE_MIN_Y, LANE_MAX_Y);
          p.movingToPoint = false;
          spawnBurst(p.x, p.y, '#fde047', 16, 135, 3.4);
          playCue('cyber_dash');

          // Homing arcane bolt prioritizing marked target / Zed / nearest minion
          let homingTarget: 'zed' | 'minion' | 'turret' | undefined;
          let homingId: number | undefined;
          let tx = p.x + Math.cos(aimAngle) * 120;
          let ty = p.y + Math.sin(aimAngle) * 120;

          if (eng.zed.alive && dist(p.x, p.y, eng.zed.x, eng.zed.y) <= 265) {
            homingTarget = 'zed';
            tx = eng.zed.x;
            ty = eng.zed.y;
          } else if (
            !eng.redTurret.destroyed &&
            eng.redTurret.ezMarkTimer > 0 &&
            dist(p.x, p.y, eng.redTurret.x, eng.redTurret.y) <= 265
          ) {
            homingTarget = 'turret';
            tx = eng.redTurret.x;
            ty = eng.redTurret.y;
          } else {
            const near = eng.minions
              .filter((m) => m.team === 'red' && m.hp > 0 && dist(p.x, p.y, m.x, m.y) <= 255)
              .sort((a, b) => dist(p.x, p.y, a.x, a.y) - dist(p.x, p.y, b.x, b.y))[0];
            if (near) {
              homingTarget = 'minion';
              homingId = near.id;
              tx = near.x;
              ty = near.y;
            }
          }

          if (homingTarget) {
            const ba = Math.atan2(ty - p.y, tx - p.x);
            const speed = 540;
            eng.projectiles.push({
              id: eng.nextEntityId++,
              team: 'blue',
              kind: 'ez_e_bolt',
              x: p.x,
              y: p.y,
              prevX: p.x,
              prevY: p.y,
              vx: Math.cos(ba) * speed,
              vy: Math.sin(ba) * speed,
              speed,
              radius: 8,
              damage: 76 + stats.ad * 0.85,
              damageFlavor: 'magic',
              traveled: 0,
              maxRange: 340,
              piercing: false,
              blockable: false,
              hitIds: new Set(),
              hitZed: false,
              hitPlayer: false,
              hitTurret: false,
              life: 1.1,
              angle: ba,
              spin: 0,
              homingTarget,
              homingTargetId: homingId,
              color: '#fbbf24',
            });
          }
          eng.dirtyHud = true;
          return;
        }

        if (slot === 'R') {
          eng.cooldowns.R = meta.cd;
          eng.ezRChannelTimer = 0.28;
          eng.ezRAimAngle = aimAngle;
          p.movingToPoint = false;
          spawnRing(p.x, p.y, '#fde047', 42, 0.32);
          spawnText(p.x, p.y - 32, 'CUNG ÁNH SÁNG!', '#fde047', 13, true);
          playCue('cyber_ult');
          eng.dirtyHud = true;
        }
      }
    },
    [announce, damageMinion, damageZed, playCue, spawnBurst, spawnRing, spawnText],
  );

  const triggerAttackMove = useCallback(() => {
    const eng = engineRef.current;
    if (eng.phase !== 'playing' || !eng.player.alive) return;
    const p = eng.player;
    const range = computePlayerStats(eng.champId, p.level, eng.items).attackRange;

    // Prioritize Zed in range, else lowest-HP red minion (smooth last-hitting!), else Red Turret
    if (eng.zed.alive && dist(p.x, p.y, eng.zed.x, eng.zed.y) <= range + 95) {
      eng.targetLock = { kind: 'zed' };
      return;
    }
    const candidates = eng.minions
      .filter((m) => m.team === 'red' && m.hp > 0 && dist(p.x, p.y, m.x, m.y) <= range + 140)
      .sort((a, b) => a.hp - b.hp);
    if (candidates[0]) {
      eng.targetLock = { kind: 'minion', id: candidates[0].id };
      return;
    }
    if (!eng.redTurret.destroyed && dist(p.x, p.y, eng.redTurret.x, eng.redTurret.y) <= range + 160) {
      eng.targetLock = { kind: 'turret' };
      return;
    }
    // Otherwise march toward mouse cursor
    p.targetX = clamp(eng.mouseX, LANE_MIN_X, LANE_MAX_X);
    p.targetY = clamp(eng.mouseY, LANE_MIN_Y, LANE_MAX_Y);
    p.movingToPoint = true;
    eng.targetLock = null;
  }, []);

  const buyShopItem = useCallback(
    (item: ShopItem) => {
      const eng = engineRef.current;
      if (eng.phase !== 'playing') return;
      if (eng.gold < item.cost) {
        playCue('error');
        spawnText(eng.player.x, eng.player.y - 30, 'CHƯA ĐỦ VÀNG!', '#f87171', 12, true);
        return;
      }
      if (!item.consumable && eng.items.includes(item.id)) {
        playCue('error');
        return;
      }
      if (item.consumable) {
        if (!eng.player.alive || eng.player.hp >= eng.player.maxHp - 1) {
          playCue('error');
          spawnText(eng.player.x, eng.player.y - 30, 'MÁU ĐÃ ĐẦY!', '#4ade80', 11.5, true);
          return;
        }
        eng.gold -= item.cost;
        const heal = item.healAmount ?? 240;
        eng.player.hp = Math.min(eng.player.maxHp, eng.player.hp + heal);
        spawnBurst(eng.player.x, eng.player.y, '#4ade80', 12, 95, 3);
        spawnText(eng.player.x, eng.player.y - 32, `+${heal} HP`, '#4ade80', 13.5, true);
        playCue('cyber_gold');
        eng.dirtyHud = true;
        setHud(buildHudSnapshot(eng));
        return;
      }

      eng.gold -= item.cost;
      eng.items.push(item.id);
      const nextStats = computePlayerStats(eng.champId, eng.player.level, eng.items);
      const hpDiff = Math.max(0, nextStats.maxHp - eng.player.maxHp);
      eng.player.maxHp = nextStats.maxHp;
      eng.player.hp = Math.min(eng.player.maxHp, eng.player.hp + hpDiff);
      spawnRing(eng.player.x, eng.player.y, '#fbbf24', 34, 0.38);
      spawnText(eng.player.x, eng.player.y - 34, `MUA ${item.name.toUpperCase()}!`, '#fde047', 12, true);
      playCue('cyber_gold');
      eng.dirtyHud = true;
      setHud(buildHudSnapshot(eng));
    },
    [playCue, spawnBurst, spawnRing, spawnText],
  );

  const startMatch = useCallback(
    (champId: ChampionId) => {
      setSelectedChamp(champId);
      setShopOpen(false);
      engineRef.current = createInitialEngine(champId, 'playing');
      playCue('cyber_ult');
      setHud(buildHudSnapshot(engineRef.current));
    },
    [playCue],
  );

  const openChampionSelect = useCallback(() => {
    setShopOpen(false);
    engineRef.current = createInitialEngine(selectedChamp, 'select');
    playCue('click');
    setHud(buildHudSnapshot(engineRef.current));
  }, [playCue, selectedChamp]);

  // Keyboard controls (safely ignores inputs/textareas)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      if (engineRef.current.phase !== 'playing') return;

      if (key === 'q' || key === 'w' || key === 'e' || key === 'r' || key === 'd' || key === 'f') {
        e.preventDefault();
        castAbility(key.toUpperCase() as 'Q' | 'W' | 'E' | 'R' | 'D' | 'F');
      } else if (key === 'a' || key === ' ') {
        e.preventDefault();
        triggerAttackMove();
      } else if (key === 'b') {
        e.preventDefault();
        playCue('click');
        setShopOpen((prev) => !prev);
      } else if (key === 's') {
        e.preventDefault();
        engineRef.current.player.movingToPoint = false;
        engineRef.current.targetLock = null;
      } else if (key === 'escape') {
        setShopOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [castAbility, playCue, triggerAttackMove]);

  // Single stable requestAnimationFrame simulation & HiDPI render loop
  useEffect(() => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    terrainRef.current = createTerrainCanvas(dpr);

    let rafId = 0;
    let lastTs = performance.now();
    let hudSyncAccum = 0;

    const updateSimulation = (dt: number) => {
      const eng = engineRef.current;
      eng.time += dt;

      if (eng.announcement) {
        eng.announcement.timer -= dt;
        if (eng.announcement.timer <= 0) {
          eng.announcement = null;
          eng.dirtyHud = true;
        }
      }

      if (eng.shakeIntensity > 0) {
        eng.shakeIntensity = Math.max(0, eng.shakeIntensity - dt * 26);
      }

      if (eng.phase !== 'playing') {
        // Still decay particles cleanly on victory/defeat screen
        for (let i = eng.particles.length - 1; i >= 0; i--) {
          const pt = eng.particles[i];
          if (!pt) continue;
          pt.life -= dt;
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          if (pt.life <= 0) eng.particles.splice(i, 1);
        }
        return;
      }

      eng.matchTime += dt;

      // Passive gold income (+3 G/s)
      eng.goldAccum += dt * 3;
      if (eng.goldAccum >= 1) {
        const whole = Math.floor(eng.goldAccum);
        eng.gold += whole;
        eng.goldAccum -= whole;
      }

      // Minion wave timer (every 14s)
      eng.waveTimer -= dt;
      if (eng.waveTimer <= 0) {
        spawnMinionWave();
        eng.waveTimer = 14;
      }

      // Ability cooldowns & skill windows
      for (const k of ['Q', 'W', 'E', 'R', 'D', 'F'] as const) {
        if (eng.cooldowns[k] > 0) {
          eng.cooldowns[k] = Math.max(0, eng.cooldowns[k] - dt);
        }
      }
      if (eng.qStacks > 0) {
        eng.qStackTimer -= dt;
        if (eng.qStackTimer <= 0) {
          eng.qStacks = 0;
          eng.dirtyHud = true;
        }
      }
      if (eng.eqWindowTimer > 0) eng.eqWindowTimer = Math.max(0, eng.eqWindowTimer - dt);
      if (eng.ahriRLockout > 0) eng.ahriRLockout = Math.max(0, eng.ahriRLockout - dt);
      if (eng.ahriRWindow > 0) {
        eng.ahriRWindow -= dt;
        if (eng.ahriRWindow <= 0 && eng.ahriRCharges > 0) {
          eng.ahriRCharges = 0;
          eng.cooldowns.R = CHAMPIONS.ahri.abilities.R.cd;
          eng.dirtyHud = true;
        }
      }

      // Ezreal R brief bow-draw channel -> release Trueshot Barrage across entire Mid Lane!
      if (eng.ezRChannelTimer > 0) {
        eng.ezRChannelTimer -= dt;
        if (eng.ezRChannelTimer <= 0 && eng.player.alive) {
          const stats = computePlayerStats('ezreal', eng.player.level, eng.items);
          const a = eng.ezRAimAngle;
          const speed = 640;
          eng.projectiles.push({
            id: eng.nextEntityId++,
            team: 'blue',
            kind: 'ez_r',
            x: eng.player.x + Math.cos(a) * 24,
            y: eng.player.y + Math.sin(a) * 24,
            prevX: eng.player.x,
            prevY: eng.player.y,
            vx: Math.cos(a) * speed,
            vy: Math.sin(a) * speed,
            speed,
            radius: 38,
            damage: 165 + stats.ad * 1.75,
            damageFlavor: 'magic',
            traveled: 0,
            maxRange: 1020,
            piercing: true,
            blockable: false,
            hitIds: new Set(),
            hitZed: false,
            hitPlayer: false,
            hitTurret: false,
            life: 2.0,
            angle: a,
            spin: 0,
            color: '#fde047',
          });
          eng.shakeIntensity = Math.max(eng.shakeIntensity, 6.5);
          playCue('cyber_slash');
        }
      }

      // ==================== PLAYER UPDATE ====================
      const p = eng.player;
      const cfg = CHAMPIONS[eng.champId];
      const pStats = computePlayerStats(eng.champId, p.level, eng.items);

      if (!p.alive) {
        p.respawnTimer -= dt;
        if (p.respawnTimer <= 0) {
          p.alive = true;
          p.x = BLUE_FOUNTAIN.x + 26;
          p.y = BLUE_FOUNTAIN.y;
          p.hp = p.maxHp;
          p.mana = cfg.usesFlow ? 30 : p.maxMana;
          p.movingToPoint = false;
          p.dashTimer = 0;
          spawnRing(p.x, p.y, '#38bdf8', 38, 0.4);
          announce('BẠN ĐÃ HỒI SINH!', 'Trở lại Đường Giữa ngay!', 'cyan', 2.0);
          eng.dirtyHud = true;
        }
      } else {
        if (p.attackCooldown > 0) p.attackCooldown = Math.max(0, p.attackCooldown - dt);
        if (p.attackAnimTimer > 0) p.attackAnimTimer = Math.max(0, p.attackAnimTimer - dt);
        if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);
        if (p.shieldTimer > 0) {
          p.shieldTimer -= dt;
          if (p.shieldTimer <= 0) p.shield = 0;
        }
        if (p.hasteTimer > 0) {
          p.hasteTimer -= dt;
          if (p.hasteTimer <= 0) p.hasteFactor = 1;
        }

        // Mana regen & Blue Fountain rapid heal pad
        if (!cfg.usesFlow) {
          p.mana = Math.min(p.maxMana, p.mana + cfg.manaRegen * dt);
        }
        p.hp = Math.min(p.maxHp, p.hp + 2.5 * dt);

        if (dist(p.x, p.y, BLUE_FOUNTAIN.x, BLUE_FOUNTAIN.y) <= BLUE_FOUNTAIN.radius + 14) {
          const wasLow = p.hp < p.maxHp - 2 || (!cfg.usesFlow && p.mana < p.maxMana - 2);
          p.hp = Math.min(p.maxHp, p.hp + 135 * dt);
          if (!cfg.usesFlow) p.mana = Math.min(p.maxMana, p.mana + 95 * dt);
          if (wasLow && Math.random() < dt * 11) {
            eng.particles.push({
              x: p.x + (Math.random() - 0.5) * 26,
              y: p.y + (Math.random() - 0.5) * 16,
              vx: (Math.random() - 0.5) * 12,
              vy: -38 - Math.random() * 24,
              size: 2.8,
              color: Math.random() < 0.5 ? '#34d399' : '#22d3ee',
              alpha: 0.95,
              life: 0.55,
              maxLife: 0.55,
            });
          }
        }

        // Dash movement vs normal / target-chase movement
        if (p.dashTimer > 0) {
          p.dashTimer = Math.max(0, p.dashTimer - dt);
          const t = 1 - p.dashTimer / Math.max(0.01, p.dashDuration);
          const ease = 1 - (1 - t) * (1 - t);
          const prevX = p.x;
          const prevY = p.y;
          p.x = p.dashStartX + (p.dashEndX - p.dashStartX) * ease;
          p.y = p.dashStartY + (p.dashEndY - p.dashStartY) * ease;

          if (Math.random() < 0.55) {
            eng.afterimages.push({
              x: prevX,
              y: prevY,
              facing: p.facing,
              champ: eng.champId,
              life: 0.22,
              maxLife: 0.22,
            });
          }

          // Yasuo E dash-through slash damage
          if (p.dashSlashDamage > 0) {
            if (eng.zed.alive && !p.dashHitIds.has(-1) && dist(p.x, p.y, eng.zed.x, eng.zed.y) <= 44) {
              p.dashHitIds.add(-1);
              damageZed(p.dashSlashDamage, 'magic', true);
              eng.slashes.push({
                x: eng.zed.x,
                y: eng.zed.y,
                angle: p.facing,
                radius: 36,
                arc: 1.8,
                color: '#7dd3fc',
                life: 0.2,
                maxLife: 0.2,
                kind: 'arc',
              });
            }
            for (const m of eng.minions) {
              if (m.team === 'red' && m.hp > 0 && !p.dashHitIds.has(m.id) && dist(p.x, p.y, m.x, m.y) <= 38) {
                p.dashHitIds.add(m.id);
                damageMinion(m, p.dashSlashDamage, 'magic', true);
              }
            }
          }
        } else if (eng.ezRChannelTimer <= 0) {
          const speed = pStats.moveSpeed * p.hasteFactor;

          // Resolve locked target
          let lockedPos: {
            x: number;
            y: number;
            kind: 'zed' | 'minion' | 'turret';
            minion?: MinionEntity;
            extraReach: number;
          } | null = null;
          if (eng.targetLock) {
            if (eng.targetLock.kind === 'zed' && eng.zed.alive) {
              lockedPos = { x: eng.zed.x, y: eng.zed.y, kind: 'zed', extraReach: 16 };
            } else if (eng.targetLock.kind === 'minion') {
              const m = eng.minions.find((entry) => entry.id === eng.targetLock?.id && entry.hp > 0);
              if (m) lockedPos = { x: m.x, y: m.y, kind: 'minion', minion: m, extraReach: m.radius };
              else eng.targetLock = null;
            } else if (eng.targetLock.kind === 'turret' && !eng.redTurret.destroyed) {
              lockedPos = { x: eng.redTurret.x, y: eng.redTurret.y, kind: 'turret', extraReach: 28 };
            } else {
              eng.targetLock = null;
            }
          }

          if (lockedPos) {
            const d = dist(p.x, p.y, lockedPos.x, lockedPos.y);
            if (d <= pStats.attackRange + lockedPos.extraReach) {
              p.vx = 0;
              p.vy = 0;
              p.facing = Math.atan2(lockedPos.y - p.y, lockedPos.x - p.x);
              if (p.attackCooldown <= 0) {
                launchPlayerAutoAttack({ kind: lockedPos.kind, minion: lockedPos.minion });
              }
            } else {
              const step = Math.min(d, speed * dt);
              const a = Math.atan2(lockedPos.y - p.y, lockedPos.x - p.x);
              p.x = clamp(p.x + Math.cos(a) * step, LANE_MIN_X, LANE_MAX_X);
              p.y = clamp(p.y + Math.sin(a) * step, LANE_MIN_Y, LANE_MAX_Y);
              p.facing = a;
              p.walkPhase += dt * 11;
              if (cfg.usesFlow) p.mana = Math.min(100, p.mana + step * 0.16);
            }
          } else if (lolStickRef.current.x !== 0 || lolStickRef.current.y !== 0) {
            const sx = lolStickRef.current.x;
            const sy = lolStickRef.current.y;
            const step = speed * dt;
            const a = Math.atan2(sy, sx);
            p.x = clamp(p.x + sx * step, LANE_MIN_X, LANE_MAX_X);
            p.y = clamp(p.y + sy * step, LANE_MIN_Y, LANE_MAX_Y);
            p.facing = a;
            p.movingToPoint = false;
            eng.targetLock = null;
            if (cfg.usesFlow) p.mana = Math.min(100, p.mana + step * 0.16);
          } else if (p.movingToPoint) {
            const d = dist(p.x, p.y, p.targetX, p.targetY);
            if (d <= 4) {
              p.x = p.targetX;
              p.y = p.targetY;
              p.movingToPoint = false;
            } else {
              const step = Math.min(d, speed * dt);
              const a = Math.atan2(p.targetY - p.y, p.targetX - p.x);
              p.x = clamp(p.x + Math.cos(a) * step, LANE_MIN_X, LANE_MAX_X);
              p.y = clamp(p.y + Math.sin(a) * step, LANE_MIN_Y, LANE_MAX_Y);
              p.facing = a;
              p.walkPhase += dt * 11;
              if (cfg.usesFlow) p.mana = Math.min(100, p.mana + step * 0.16);
            }
          } else if (p.attackCooldown <= 0) {
            // Auto-acquire enemy cleanly when standing in combat range
            if (eng.zed.alive && dist(p.x, p.y, eng.zed.x, eng.zed.y) <= pStats.attackRange + 16) {
              launchPlayerAutoAttack({ kind: 'zed' });
            } else {
              const nearRed = eng.minions
                .filter(
                  (m) =>
                    m.team === 'red' && m.hp > 0 && dist(p.x, p.y, m.x, m.y) <= pStats.attackRange + m.radius,
                )
                .sort((a, b) => a.hp - b.hp)[0];
              if (nearRed) {
                launchPlayerAutoAttack({ kind: 'minion', minion: nearRed });
              } else if (
                !eng.redTurret.destroyed &&
                dist(p.x, p.y, eng.redTurret.x, eng.redTurret.y) <= pStats.attackRange + 28
              ) {
                launchPlayerAutoAttack({ kind: 'turret' });
              }
            }
          }
        }
        p.inBrush = isInsideBrush(p.x, p.y);
      }

      // Ahri W Orbiting Fox-Fires
      if (eng.foxFires.length > 0 && p.alive) {
        for (let i = eng.foxFires.length - 1; i >= 0; i--) {
          const ff = eng.foxFires[i];
          if (!ff) continue;
          ff.angle += dt * 5.2;
          ff.life -= dt;
          ff.armDelay -= dt;
          if (ff.life <= 0) {
            eng.foxFires.splice(i, 1);
            continue;
          }
          if (ff.armDelay <= 0) {
            const fx = p.x + Math.cos(ff.angle) * 28;
            const fy = p.y + Math.sin(ff.angle) * 28;
            let tgtKind: 'zed' | 'minion' | undefined;
            let tgtId: number | undefined;
            let tx = 0;
            let ty = 0;
            if (eng.zed.alive && dist(p.x, p.y, eng.zed.x, eng.zed.y) <= 250) {
              tgtKind = 'zed';
              tx = eng.zed.x;
              ty = eng.zed.y;
            } else {
              const nearM = eng.minions
                .filter((m) => m.team === 'red' && m.hp > 0 && dist(p.x, p.y, m.x, m.y) <= 235)
                .sort((a, b) => dist(p.x, p.y, a.x, a.y) - dist(p.x, p.y, b.x, b.y))[0];
              if (nearM) {
                tgtKind = 'minion';
                tgtId = nearM.id;
                tx = nearM.x;
                ty = nearM.y;
              }
            }
            if (tgtKind) {
              const ba = Math.atan2(ty - fy, tx - fx);
              const speed = 460;
              eng.projectiles.push({
                id: eng.nextEntityId++,
                team: 'blue',
                kind: 'ahri_foxfire',
                x: fx,
                y: fy,
                prevX: fx,
                prevY: fy,
                vx: Math.cos(ba) * speed,
                vy: Math.sin(ba) * speed,
                speed,
                radius: 6.5,
                damage: 44 + pStats.ad * 0.52,
                damageFlavor: 'magic',
                traveled: 0,
                maxRange: 340,
                piercing: false,
                blockable: false,
                hitIds: new Set(),
                hitZed: false,
                hitPlayer: false,
                hitTurret: false,
                life: 1.3,
                angle: ba,
                spin: 0,
                homingTarget: tgtKind,
                homingTargetId: tgtId,
                color: '#60a5fa',
              });
              eng.foxFires.splice(i, 1);
              playCue('cyber_shot');
            }
          }
        }
      }

      // ==================== ZED [THÁCH ĐẤU AI] UPDATE ====================
      const z = eng.zed;
      const ai = eng.zedAi;
      // Gradual level scaling with match time so duels stay thrilling
      const expectedZedLv = clamp(1 + Math.floor(eng.matchTime / 45), 1, 6);
      if (z.level < expectedZedLv) {
        z.level = expectedZedLv;
        z.maxHp = 660 + (z.level - 1) * 80;
        z.hp = Math.min(z.maxHp, z.hp + 80);
      }
      const zedAd = 50 + (z.level - 1) * 7;

      if (ai.shadow) {
        ai.shadow.life -= dt;
        if (ai.shadow.life <= 0) ai.shadow = null;
      }

      if (!z.alive) {
        z.respawnTimer -= dt;
        if (z.respawnTimer <= 0) {
          z.alive = true;
          z.x = 768;
          z.y = 240;
          z.hp = z.maxHp;
          ai.retreating = false;
          ai.qCd = 2.0;
          ai.wCd = 5.5;
          spawnRing(z.x, z.y, '#ef4444', 36, 0.35);
          eng.dirtyHud = true;
        }
      } else {
        if (z.attackCooldown > 0) z.attackCooldown = Math.max(0, z.attackCooldown - dt);
        if (z.attackAnimTimer > 0) z.attackAnimTimer = Math.max(0, z.attackAnimTimer - dt);
        if (z.hitFlash > 0) z.hitFlash = Math.max(0, z.hitFlash - dt);
        if (z.ezMarkTimer > 0) z.ezMarkTimer = Math.max(0, z.ezMarkTimer - dt);
        if (ai.qCd > 0) ai.qCd = Math.max(0, ai.qCd - dt);
        if (ai.wCd > 0) ai.wCd = Math.max(0, ai.wCd - dt);

        // Passive & Red Fountain heal
        z.hp = Math.min(z.maxHp, z.hp + 3 * dt);
        if (dist(z.x, z.y, RED_FOUNTAIN.x, RED_FOUNTAIN.y) <= RED_FOUNTAIN.radius + 52) {
          z.hp = Math.min(z.maxHp, z.hp + 115 * dt);
        }

        if (z.airborneTimer > 0) {
          z.airborneTimer = Math.max(0, z.airborneTimer - dt);
          ai.qTelegraphTimer = 0;
        } else if (z.charmTimer > 0) {
          z.charmTimer = Math.max(0, z.charmTimer - dt);
          ai.qTelegraphTimer = 0;
          if (p.alive) {
            const a = Math.atan2(p.y - z.y, p.x - z.x);
            z.facing = a;
            z.x = clamp(z.x + Math.cos(a) * 52 * dt, LANE_MIN_X, LANE_MAX_X);
            z.y = clamp(z.y + Math.sin(a) * 52 * dt, LANE_MIN_Y, LANE_MAX_Y);
            z.walkPhase += dt * 6;
          }
        } else {
          // Decide retreat vs lane combat
          const hpRatio = z.hp / z.maxHp;
          if (hpRatio < 0.28) ai.retreating = true;
          else if (hpRatio > 0.72) ai.retreating = false;

          // Check Q telegraph completion -> launch Crimson Razor Shuriken (+ Shadow Shuriken!)
          if (ai.qTelegraphTimer > 0) {
            ai.qTelegraphTimer -= dt;
            if (ai.qTelegraphTimer <= 0) {
              const fireShuriken = (sx: number, sy: number, angle: number, dmgScale: number) => {
                const speed = 425;
                eng.projectiles.push({
                  id: eng.nextEntityId++,
                  team: 'red',
                  kind: 'zed_shuriken',
                  x: sx + Math.cos(angle) * 14,
                  y: sy + Math.sin(angle) * 14,
                  prevX: sx,
                  prevY: sy,
                  vx: Math.cos(angle) * speed,
                  vy: Math.sin(angle) * speed,
                  speed,
                  radius: 10,
                  damage: Math.round((56 + z.level * 11) * dmgScale),
                  damageFlavor: 'physical',
                  traveled: 0,
                  maxRange: 345,
                  piercing: false,
                  blockable: true,
                  hitIds: new Set(),
                  hitZed: false,
                  hitPlayer: false,
                  hitTurret: false,
                  life: 1.1,
                  angle,
                  spin: 0,
                  color: '#ef4444',
                });
              };
              const targetAngle = p.alive ? Math.atan2(p.y - z.y, p.x - z.x) : ai.qAimAngle;
              z.facing = targetAngle;
              fireShuriken(z.x, z.y, targetAngle, 1.0);
              if (ai.shadow && p.alive) {
                const shAngle = Math.atan2(p.y - ai.shadow.y, p.x - ai.shadow.x);
                ai.shadow.facing = shAngle;
                fireShuriken(ai.shadow.x, ai.shadow.y, shAngle, 0.72);
              }
              playCue('cyber_slash');
            }
          } else {
            const zSpeed = 152;
            ai.strafeTimer -= dt;
            if (ai.strafeTimer <= 0) {
              ai.strafeDir = -ai.strafeDir;
              ai.strafeTimer = 1.2 + Math.random() * 1.4;
            }

            if (ai.retreating) {
              const goalX = 835;
              const goalY = 240;
              const d = dist(z.x, z.y, goalX, goalY);
              if (d > 8) {
                const a = Math.atan2(goalY - z.y, goalX - z.x);
                z.x = clamp(z.x + Math.cos(a) * zSpeed * dt, LANE_MIN_X, LANE_MAX_X);
                z.y = clamp(z.y + Math.sin(a) * zSpeed * dt, LANE_MIN_Y, LANE_MAX_Y);
                z.facing = a;
                z.walkPhase += dt * 10;
              }
            } else {
              // Calculate frontline safely outside Blue Turret range unless minions tank
              const blueMinions = eng.minions.filter((m) => m.team === 'blue' && m.hp > 0);
              const redMinionsInBlueTurret = eng.minions.some(
                (m) =>
                  m.team === 'red' &&
                  m.hp > 0 &&
                  dist(m.x, m.y, BLUE_TURRET_POS.x, BLUE_TURRET_POS.y) < TURRET_RANGE,
              );
              const safeMinX = eng.blueTurret.destroyed || redMinionsInBlueTurret ? 118 : 242;

              // Look for low-HP blue minion to last-hit
              const lowBlue = blueMinions
                .filter((m) => m.x >= safeMinX - 10 && m.hp < 140)
                .sort((a, b) => a.hp - b.hp)[0];

              const dPlayer = p.alive ? dist(z.x, z.y, p.x, p.y) : 9999;

              // Living Shadow W cast when player is in mid-range duel
              if (p.alive && ai.wCd <= 0 && dPlayer < 290 && dPlayer > 95) {
                const pa = Math.atan2(p.y - z.y, p.x - z.x);
                const flank = pa + ai.strafeDir * 0.85;
                ai.shadow = {
                  x: clamp(z.x + Math.cos(flank) * 124, safeMinX, LANE_MAX_X - 24),
                  y: clamp(z.y + Math.sin(flank) * 112, LANE_MIN_Y + 18, LANE_MAX_Y - 18),
                  life: 3.9,
                  maxLife: 3.9,
                  facing: pa,
                };
                ai.wCd = 10.5;
                spawnBurst(ai.shadow.x, ai.shadow.y, '#991b1b', 12, 95, 3.2);
                spawnText(ai.shadow.x, ai.shadow.y - 24, 'PHÂN THÂN!', '#f87171', 11, true);
                playCue('cyber_dash');
              }

              // Telegraphed Q Razor Shuriken poke!
              if (p.alive && ai.qCd <= 0 && dPlayer <= 305) {
                ai.qCd = 3.9;
                ai.qTelegraphTimer = 0.28;
                ai.qAimAngle = Math.atan2(p.y - z.y, p.x - z.x);
                z.facing = ai.qAimAngle;
                spawnRing(z.x, z.y, '#ef4444', 24, 0.28);
              } else if (p.alive && dPlayer <= 74 && z.attackCooldown <= 0) {
                // Melee shadow slash on player
                const a = Math.atan2(p.y - z.y, p.x - z.x);
                z.facing = a;
                z.attackCooldown = 1.05;
                z.attackAnimTimer = 0.2;
                eng.slashes.push({
                  x: z.x,
                  y: z.y,
                  angle: a,
                  radius: 48,
                  arc: 1.6,
                  color: '#ef4444',
                  secondaryColor: '#991b1b',
                  life: 0.18,
                  maxLife: 0.18,
                  kind: 'arc',
                });
                damagePlayer(zedAd, true);
                playCue('cyber_slash');
              } else if (lowBlue && dist(z.x, z.y, lowBlue.x, lowBlue.y) <= 68 && z.attackCooldown <= 0) {
                const a = Math.atan2(lowBlue.y - z.y, lowBlue.x - z.x);
                z.facing = a;
                z.attackCooldown = 1.05;
                z.attackAnimTimer = 0.18;
                eng.slashes.push({
                  x: z.x,
                  y: z.y,
                  angle: a,
                  radius: 42,
                  arc: 1.4,
                  color: '#f87171',
                  life: 0.16,
                  maxLife: 0.16,
                  kind: 'arc',
                });
                damageMinion(lowBlue, zedAd, 'physical', false);
              } else {
                // Smart spacing / kiting target point
                let gx = 540;
                let gy = 240;
                if (lowBlue && (!p.alive || dPlayer > 175)) {
                  gx = lowBlue.x + 28;
                  gy = lowBlue.y;
                } else if (p.alive) {
                  const wantClose = p.hp / p.maxHp < 0.36;
                  const desiredDist = wantClose ? 54 : 178;
                  const fromPlayer = Math.atan2(z.y - p.y, z.x - p.x);
                  const strafeAngle = fromPlayer + ai.strafeDir * 0.58;
                  gx = p.x + Math.cos(strafeAngle) * desiredDist;
                  gy = p.y + Math.sin(strafeAngle) * desiredDist;
                } else if (blueMinions[0]) {
                  gx = blueMinions[0].x + 36;
                  gy = blueMinions[0].y;
                }

                gx = clamp(gx, safeMinX, 765);
                gy = clamp(gy, LANE_MIN_Y + 26, LANE_MAX_Y - 26);

                const d = dist(z.x, z.y, gx, gy);
                if (d > 8) {
                  const a = Math.atan2(gy - z.y, gx - z.x);
                  z.x = clamp(z.x + Math.cos(a) * zSpeed * dt, LANE_MIN_X, LANE_MAX_X);
                  z.y = clamp(z.y + Math.sin(a) * zSpeed * dt, LANE_MIN_Y, LANE_MAX_Y);
                  z.facing = p.alive && dPlayer < 260 ? Math.atan2(p.y - z.y, p.x - z.x) : a;
                  z.walkPhase += dt * 9.5;
                }
              }
            }
          }
        }
        z.inBrush = isInsideBrush(z.x, z.y);
      }

      // ==================== MINIONS UPDATE ====================
      for (const m of eng.minions) {
        if (m.hp <= 0) continue;
        if (m.attackCd > 0) m.attackCd = Math.max(0, m.attackCd - dt);
        if (m.hitFlash > 0) m.hitFlash = Math.max(0, m.hitFlash - dt);

        if (m.airborneTimer > 0) {
          m.airborneTimer = Math.max(0, m.airborneTimer - dt);
          continue;
        }
        if (m.charmTimer > 0) {
          m.charmTimer = Math.max(0, m.charmTimer - dt);
          if (p.alive) {
            const a = Math.atan2(p.y - m.y, p.x - m.x);
            m.x = clamp(m.x + Math.cos(a) * 35 * dt, LANE_MIN_X, LANE_MAX_X);
            m.y = clamp(m.y + Math.sin(a) * 35 * dt, LANE_MIN_Y, LANE_MAX_Y);
          }
          continue;
        }

        const enemyTeam: Team = m.team === 'blue' ? 'red' : 'blue';
        const enemyTurret = m.team === 'blue' ? eng.redTurret : eng.blueTurret;

        // Acquire nearest enemy minion, then enemy champ, then enemy turret
        let bestTarget:
          | { kind: 'minion'; ref: MinionEntity; d: number }
          | { kind: 'champ'; ref: ChampionEntity; isPlayer: boolean; d: number }
          | { kind: 'turret'; ref: TurretEntity; d: number }
          | null = null;

        let bestMinionDist = 185;
        for (const other of eng.minions) {
          if (other.team !== enemyTeam || other.hp <= 0) continue;
          const d = dist(m.x, m.y, other.x, other.y);
          if (d < bestMinionDist) {
            bestMinionDist = d;
            bestTarget = { kind: 'minion', ref: other, d };
          }
        }

        const enemyChamp = m.team === 'blue' ? eng.zed : eng.player;
        if (!bestTarget && enemyChamp.alive) {
          const dc = dist(m.x, m.y, enemyChamp.x, enemyChamp.y);
          if (dc < 165) {
            bestTarget = { kind: 'champ', ref: enemyChamp, isPlayer: m.team === 'red', d: dc };
          }
        }

        if (!bestTarget && !enemyTurret.destroyed) {
          const dtTurret = dist(m.x, m.y, enemyTurret.x, enemyTurret.y);
          if (dtTurret < m.range + 42) {
            bestTarget = { kind: 'turret', ref: enemyTurret, d: dtTurret };
          }
        }

        if (bestTarget) {
          const tx = bestTarget.ref.x;
          const ty = bestTarget.ref.y;
          const reach = m.range + (bestTarget.kind === 'turret' ? 28 : bestTarget.kind === 'champ' ? 14 : 10);
          m.facing = Math.atan2(ty - m.y, tx - m.x);

          if (bestTarget.d <= reach) {
            if (m.attackCd <= 0) {
              m.attackCd = m.kind === 'cannon' ? 1.35 : 1.15;
              if (m.kind === 'melee') {
                if (bestTarget.kind === 'minion') {
                  damageMinion(bestTarget.ref, m.ad, 'physical', false);
                } else if (bestTarget.kind === 'champ') {
                  if (bestTarget.isPlayer) damagePlayer(m.ad, false);
                  else damageZed(m.ad, 'physical', false, false);
                } else {
                  damageTurret(bestTarget.ref, m.ad, false, false);
                }
              } else {
                const sp = m.kind === 'cannon' ? 350 : 320;
                const ba = Math.atan2(ty - m.y, tx - m.x);
                eng.projectiles.push({
                  id: eng.nextEntityId++,
                  team: m.team,
                  kind: m.kind === 'cannon' ? 'cannon_ball' : 'minion_bolt',
                  x: m.x + Math.cos(ba) * 10,
                  y: m.y + Math.sin(ba) * 10,
                  prevX: m.x,
                  prevY: m.y,
                  vx: Math.cos(ba) * sp,
                  vy: Math.sin(ba) * sp,
                  speed: sp,
                  radius: m.kind === 'cannon' ? 6.5 : 4.5,
                  damage: m.ad,
                  damageFlavor: 'magic',
                  traveled: 0,
                  maxRange: 250,
                  piercing: false,
                  blockable: m.team === 'red',
                  hitIds: new Set(),
                  hitZed: false,
                  hitPlayer: false,
                  hitTurret: false,
                  life: 1.0,
                  angle: ba,
                  spin: 0,
                  homingTarget:
                    bestTarget.kind === 'minion'
                      ? 'minion'
                      : bestTarget.kind === 'turret'
                        ? 'turret'
                        : bestTarget.isPlayer
                          ? 'player'
                          : 'zed',
                  homingTargetId: bestTarget.kind === 'minion' ? bestTarget.ref.id : undefined,
                  color: m.team === 'blue' ? '#60a5fa' : '#f87171',
                });
              }
            }
          } else {
            const a = Math.atan2(ty - m.y, tx - m.x);
            m.x = clamp(m.x + Math.cos(a) * m.speed * dt, LANE_MIN_X, LANE_MAX_X);
            m.y = clamp(m.y + Math.sin(a) * m.speed * dt, LANE_MIN_Y + 26, LANE_MAX_Y - 26);
            m.walkPhase += dt * 9;
          }
        } else {
          // March along mid lane toward enemy turret
          const goalX = enemyTurret.x;
          const goalY = 240 + (m.y - 240) * 0.45;
          const a = Math.atan2(goalY - m.y, goalX - m.x);
          m.facing = a;
          m.x = clamp(m.x + Math.cos(a) * m.speed * dt, LANE_MIN_X, LANE_MAX_X);
          m.y = clamp(m.y + Math.sin(a) * m.speed * dt, LANE_MIN_Y + 26, LANE_MAX_Y - 26);
          m.walkPhase += dt * 9;
        }
      }

      // Soft separation between minions so waves stay readable and crisp
      for (let i = 0; i < eng.minions.length; i++) {
        const a = eng.minions[i];
        if (!a || a.hp <= 0) continue;
        for (let j = i + 1; j < eng.minions.length; j++) {
          const b = eng.minions[j];
          if (!b || b.hp <= 0) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          const minDist = a.radius + b.radius + 4;
          if (d > 0.01 && d < minDist) {
            const push = (minDist - d) * 0.35;
            const nx = dx / d;
            const ny = dy / d;
            a.x -= nx * push;
            a.y -= ny * push;
            b.x += nx * push;
            b.y += ny * push;
          }
        }
      }

      // Prune dead minions
      eng.minions = eng.minions.filter((m) => m.hp > 0);

      // ==================== TURRETS UPDATE ====================
      const updateTurret = (turret: TurretEntity) => {
        if (turret.destroyed) return;
        if (turret.hitFlash > 0) turret.hitFlash = Math.max(0, turret.hitFlash - dt);
        if (turret.ezMarkTimer > 0) turret.ezMarkTimer = Math.max(0, turret.ezMarkTimer - dt);
        if (turret.aggroPlayerTimer > 0) turret.aggroPlayerTimer = Math.max(0, turret.aggroPlayerTimer - dt);
        if (turret.aggroZedTimer > 0) turret.aggroZedTimer = Math.max(0, turret.aggroZedTimer - dt);
        if (turret.attackCd > 0) turret.attackCd = Math.max(0, turret.attackCd - dt);

        const enemyTeam: Team = turret.team === 'blue' ? 'red' : 'blue';
        const enemyChamp = turret.team === 'blue' ? eng.zed : eng.player;
        const champAggro = turret.team === 'red' ? turret.aggroPlayerTimer > 0 : turret.aggroZedTimer > 0;
        const dChamp = enemyChamp.alive ? dist(turret.x, turret.y, enemyChamp.x, enemyChamp.y) : 9999;

        const enemyMinionsInRange = eng.minions
          .filter(
            (m) => m.team === enemyTeam && m.hp > 0 && dist(turret.x, turret.y, m.x, m.y) <= turret.range,
          )
          .sort((a, b) => dist(turret.x, turret.y, a.x, a.y) - dist(turret.x, turret.y, b.x, b.y));

        // Authentic LoL turret target priority: champ if aggro'd, else enemy minions, else enemy champ
        let fireTarget: { kind: 'player' | 'zed' | 'minion'; x: number; y: number; id?: number } | null =
          null;
        if (champAggro && dChamp <= turret.range) {
          fireTarget = {
            kind: turret.team === 'red' ? 'player' : 'zed',
            x: enemyChamp.x,
            y: enemyChamp.y,
          };
        } else if (enemyMinionsInRange[0]) {
          const m = enemyMinionsInRange[0];
          fireTarget = { kind: 'minion', x: m.x, y: m.y, id: m.id };
        } else if (dChamp <= turret.range) {
          fireTarget = {
            kind: turret.team === 'red' ? 'player' : 'zed',
            x: enemyChamp.x,
            y: enemyChamp.y,
          };
        }

        turret.targetType = fireTarget ? fireTarget.kind : 'none';
        turret.targetId = fireTarget?.id ?? null;

        if (fireTarget && turret.attackCd <= 0) {
          turret.attackCd = 1.25;
          const ba = Math.atan2(fireTarget.y - (turret.y - 26), fireTarget.x - turret.x);
          const sp = 370;
          eng.projectiles.push({
            id: eng.nextEntityId++,
            team: turret.team,
            kind: 'turret_orb',
            x: turret.x,
            y: turret.y - 26,
            prevX: turret.x,
            prevY: turret.y - 26,
            vx: Math.cos(ba) * sp,
            vy: Math.sin(ba) * sp,
            speed: sp,
            radius: 7.5,
            damage: fireTarget.kind === 'minion' ? 98 : 112,
            damageFlavor: 'physical',
            traveled: 0,
            maxRange: 320,
            piercing: false,
            blockable: false,
            hitIds: new Set(),
            hitZed: false,
            hitPlayer: false,
            hitTurret: false,
            life: 1.4,
            angle: ba,
            spin: 0,
            homingTarget: fireTarget.kind,
            homingTargetId: fireTarget.id,
            color: turret.team === 'red' ? '#ef4444' : '#38bdf8',
          });
          playCue('cyber_shot');
        }
      };
      updateTurret(eng.blueTurret);
      updateTurret(eng.redTurret);

      // ==================== WINDWALLS UPDATE ====================
      for (let i = eng.windwalls.length - 1; i >= 0; i--) {
        const ww = eng.windwalls[i];
        if (!ww) continue;
        ww.life -= dt;
        if (ww.life <= 0) eng.windwalls.splice(i, 1);
      }

      // ==================== PROJECTILES UPDATE ====================
      for (let i = eng.projectiles.length - 1; i >= 0; i--) {
        const pr = eng.projectiles[i];
        if (!pr) continue;
        pr.life -= dt;
        pr.prevX = pr.x;
        pr.prevY = pr.y;
        pr.spin += dt * 16;

        // Ahri Q dynamic return curve back to Ahri's live position!
        if (pr.kind === 'ahri_orb') {
          if (!pr.orbReturning) {
            pr.x += pr.vx * dt;
            pr.y += pr.vy * dt;
            pr.traveled += Math.hypot(pr.vx * dt, pr.vy * dt);
            if (pr.traveled >= pr.maxRange) {
              pr.orbReturning = true;
              pr.hitIds.clear();
              pr.hitZed = false;
              pr.damageFlavor = 'true';
              pr.damage = Math.round(pr.damage * 1.06);
              pr.color = '#e879f9';
            }
          } else {
            const dx = p.x - pr.x;
            const dy = p.y - pr.y;
            const d = Math.hypot(dx, dy);
            if (d <= 20 || !p.alive) {
              eng.projectiles.splice(i, 1);
              continue;
            }
            const retSpeed = 530;
            pr.vx = (dx / d) * retSpeed;
            pr.vy = (dy / d) * retSpeed;
            pr.x += pr.vx * dt;
            pr.y += pr.vy * dt;
            pr.angle = Math.atan2(pr.vy, pr.vx);
          }
        } else if (pr.homingTarget) {
          let tx: number | null = null;
          let ty: number | null = null;
          if (pr.homingTarget === 'zed' && eng.zed.alive) {
            tx = eng.zed.x;
            ty = eng.zed.y;
          } else if (pr.homingTarget === 'player' && eng.player.alive) {
            tx = eng.player.x;
            ty = eng.player.y;
          } else if (pr.homingTarget === 'turret') {
            const trt = pr.team === 'blue' ? eng.redTurret : eng.blueTurret;
            if (!trt.destroyed) {
              tx = trt.x;
              ty = trt.y;
            }
          } else if (pr.homingTarget === 'minion') {
            const m = eng.minions.find((entry) => entry.id === pr.homingTargetId && entry.hp > 0);
            if (m) {
              tx = m.x;
              ty = m.y;
            }
          }
          if (tx !== null && ty !== null) {
            const a = Math.atan2(ty - pr.y, tx - pr.x);
            pr.vx = Math.cos(a) * pr.speed;
            pr.vy = Math.sin(a) * pr.speed;
            pr.angle = a;
          }
          pr.x += pr.vx * dt;
          pr.y += pr.vy * dt;
          pr.traveled += Math.hypot(pr.vx * dt, pr.vy * dt);
        } else {
          pr.x += pr.vx * dt;
          pr.y += pr.vy * dt;
          pr.traveled += Math.hypot(pr.vx * dt, pr.vy * dt);
        }

        // Check Yasuo Windwall Interception for enemy projectiles!
        if (pr.team === 'red' && pr.blockable && eng.windwalls.length > 0) {
          let blocked = false;
          for (const ww of eng.windwalls) {
            const ax = ww.x - ww.tx * ww.halfWidth;
            const ay = ww.y - ww.ty * ww.halfWidth;
            const bx = ww.x + ww.tx * ww.halfWidth;
            const by = ww.y + ww.ty * ww.halfWidth;
            const nearDistSq = pointToSegmentDistSq(pr.x, pr.y, ax, ay, bx, by);
            if (
              nearDistSq <= (pr.radius + 9) * (pr.radius + 9) ||
              segmentsIntersect(pr.prevX, pr.prevY, pr.x, pr.y, ax, ay, bx, by)
            ) {
              blocked = true;
              break;
            }
          }
          if (blocked) {
            spawnBurst(pr.x, pr.y, '#22d3ee', 12, 145, 3.2);
            spawnRing(pr.x, pr.y, '#7dd3fc', 22, 0.25);
            spawnText(pr.x, pr.y - 16, 'CHẶN!', '#22d3ee', 12, true);
            if (eng.time - eng.lastWindwallSoundAt > 0.14) {
              eng.lastWindwallSoundAt = eng.time;
              playCue('cyber_windwall');
            }
            eng.projectiles.splice(i, 1);
            continue;
          }
        }

        // Collision checks
        let remove = pr.life <= 0 || (!pr.orbReturning && pr.traveled >= pr.maxRange);

        if (!remove && pr.team === 'blue') {
          const isPlayerSkill =
            pr.kind !== 'minion_bolt' && pr.kind !== 'cannon_ball' && pr.kind !== 'turret_orb';

          // Check hit on Zed
          if (!pr.hitZed && eng.zed.alive && dist(pr.x, pr.y, eng.zed.x, eng.zed.y) <= pr.radius + 16) {
            pr.hitZed = true;
            if (pr.kind === 'ez_w') {
              eng.zed.ezMarkTimer = 4.0;
              spawnRing(eng.zed.x, eng.zed.y, '#fbbf24', 28, 0.3);
              spawnText(eng.zed.x, eng.zed.y - 32, 'ĐÁNH DẤU!', '#fde047', 12, true);
              playCue('cyber_hitmarker');
              remove = true;
            } else {
              if (pr.kind === 'tornado') {
                eng.zed.airborneTimer = 1.1;
                eng.zed.airborneDuration = 1.1;
                spawnText(eng.zed.x, eng.zed.y - 42, 'HẤT TUNG!', '#7dd3fc', 13, true);
                announce('LỐC XOÁY HẤT TUNG ZED!', 'Nhấn R ngay để tung Trăn Trối!', 'cyan', 1.8);
              } else if (pr.kind === 'ahri_charm') {
                eng.zed.charmTimer = 1.3;
                spawnBurst(eng.zed.x, eng.zed.y, '#f472b6', 14, 110, 3.4);
                spawnText(eng.zed.x, eng.zed.y - 42, 'MÊ HOẶC!', '#f472b6', 13, true);
              } else if (pr.kind === 'ez_q') {
                // Mystic Shot hit refunds 1.0s off all other cooldowns!
                eng.cooldowns.W = Math.max(0, eng.cooldowns.W - 1.0);
                eng.cooldowns.E = Math.max(0, eng.cooldowns.E - 1.0);
                eng.cooldowns.R = Math.max(0, eng.cooldowns.R - 1.0);
                spawnRing(eng.player.x, eng.player.y, '#38bdf8', 22, 0.2);
              }
              damageZed(pr.damage, pr.damageFlavor, isPlayerSkill);
              if (!pr.piercing) remove = true;
            }
          }

          // Check hit on Red Turret (for auto-attacks, minions, Ezreal W, Ezreal E bolt, and Ezreal Q when marked!)
          if (
            !remove &&
            !pr.hitTurret &&
            !eng.redTurret.destroyed &&
            (pr.kind === 'player_aa' ||
              pr.kind === 'ez_w' ||
              pr.kind === 'ez_e_bolt' ||
              (pr.kind === 'ez_q' && eng.redTurret.ezMarkTimer > 0) ||
              pr.kind === 'minion_bolt' ||
              pr.kind === 'cannon_ball') &&
            dist(pr.x, pr.y, eng.redTurret.x, eng.redTurret.y) <= pr.radius + 26
          ) {
            pr.hitTurret = true;
            if (pr.kind === 'ez_w') {
              eng.redTurret.ezMarkTimer = 4.0;
              spawnRing(eng.redTurret.x, eng.redTurret.y, '#fbbf24', 36, 0.34);
              spawnText(eng.redTurret.x, eng.redTurret.y - 42, 'ĐÁNH DẤU TRỤ!', '#fde047', 12, true);
              playCue('cyber_hitmarker');
              remove = true;
            } else {
              if (pr.kind === 'ez_q') {
                eng.cooldowns.W = Math.max(0, eng.cooldowns.W - 1.0);
                eng.cooldowns.E = Math.max(0, eng.cooldowns.E - 1.0);
                eng.cooldowns.R = Math.max(0, eng.cooldowns.R - 1.0);
              }
              damageTurret(eng.redTurret, pr.damage, isPlayerSkill);
              remove = true;
            }
          }

          // Check hit on Red Minions (Ezreal W passes straight through minions!)
          if (!remove && pr.kind !== 'ez_w') {
            for (const m of eng.minions) {
              if (m.team !== 'red' || m.hp <= 0 || pr.hitIds.has(m.id)) continue;
              if (pr.homingTarget === 'minion' && pr.homingTargetId !== m.id) continue;
              if (dist(pr.x, pr.y, m.x, m.y) <= pr.radius + m.radius + 2) {
                pr.hitIds.add(m.id);
                if (pr.kind === 'tornado') m.airborneTimer = 1.1;
                if (pr.kind === 'ahri_charm') m.charmTimer = 1.1;
                if (pr.kind === 'ez_q') {
                  eng.cooldowns.W = Math.max(0, eng.cooldowns.W - 1.0);
                  eng.cooldowns.E = Math.max(0, eng.cooldowns.E - 1.0);
                  eng.cooldowns.R = Math.max(0, eng.cooldowns.R - 1.0);
                }
                damageMinion(m, pr.damage, pr.damageFlavor, isPlayerSkill);
                if (!pr.piercing) {
                  remove = true;
                  break;
                }
              }
            }
          }
        } else if (!remove && pr.team === 'red') {
          // Hit on Player
          if (
            !pr.hitPlayer &&
            eng.player.alive &&
            (pr.homingTarget === undefined || pr.homingTarget === 'player') &&
            dist(pr.x, pr.y, eng.player.x, eng.player.y) <= pr.radius + 15
          ) {
            pr.hitPlayer = true;
            damagePlayer(pr.damage, pr.kind === 'zed_shuriken');
            if (!pr.piercing) remove = true;
          }

          // Hit on Blue Turret
          if (
            !remove &&
            !pr.hitTurret &&
            !eng.blueTurret.destroyed &&
            pr.homingTarget === 'turret' &&
            dist(pr.x, pr.y, eng.blueTurret.x, eng.blueTurret.y) <= pr.radius + 26
          ) {
            pr.hitTurret = true;
            damageTurret(eng.blueTurret, pr.damage, false, false);
            remove = true;
          }

          // Hit on Blue Minions
          if (!remove && pr.homingTarget !== 'player' && pr.homingTarget !== 'turret') {
            for (const m of eng.minions) {
              if (m.team !== 'blue' || m.hp <= 0 || pr.hitIds.has(m.id)) continue;
              if (pr.homingTarget === 'minion' && pr.homingTargetId !== m.id) continue;
              if (dist(pr.x, pr.y, m.x, m.y) <= pr.radius + m.radius + 2) {
                pr.hitIds.add(m.id);
                damageMinion(m, pr.damage, pr.damageFlavor, false);
                if (!pr.piercing) {
                  remove = true;
                  break;
                }
              }
            }
          }
        }

        if (remove) {
          eng.projectiles.splice(i, 1);
        }
      }

      // ==================== VFX DECAY ====================
      for (let i = eng.particles.length - 1; i >= 0; i--) {
        const pt = eng.particles[i];
        if (!pt) continue;
        pt.life -= dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        if (pt.drag) {
          pt.vx *= Math.pow(pt.drag, dt * 60);
          pt.vy *= Math.pow(pt.drag, dt * 60);
        }
        if (pt.life <= 0) eng.particles.splice(i, 1);
      }

      for (let i = eng.slashes.length - 1; i >= 0; i--) {
        const sl = eng.slashes[i];
        if (!sl) continue;
        sl.life -= dt;
        if (sl.life <= 0) eng.slashes.splice(i, 1);
      }

      for (let i = eng.afterimages.length - 1; i >= 0; i--) {
        const aiImg = eng.afterimages[i];
        if (!aiImg) continue;
        aiImg.life -= dt;
        if (aiImg.life <= 0) eng.afterimages.splice(i, 1);
      }

      for (let i = eng.texts.length - 1; i >= 0; i--) {
        const ft = eng.texts[i];
        if (!ft) continue;
        ft.life -= dt;
        ft.y += ft.vy * dt;
        ft.vy *= Math.pow(0.94, dt * 60);
        if (ft.life <= 0) eng.texts.splice(i, 1);
      }
    };

    const drawChampionModel = (
      ctx: CanvasRenderingContext2D,
      x: number,
      y: number,
      facing: number,
      kind: ChampionId | 'zed',
      opts: {
        alpha?: number;
        airborneOffset?: number;
        qStacks?: number;
        hitFlash?: number;
        walkPhase?: number;
        attackAnim?: number;
        telegraph?: boolean;
        time: number;
      },
    ) => {
      const lift = opts.airborneOffset ?? 0;
      const stride = Math.sin(opts.walkPhase ?? 0) * 2.2;
      ctx.save();
      ctx.globalAlpha = opts.alpha ?? 1;

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
      const shScale = Math.max(0.6, 1 - lift / 50);
      ctx.beginPath();
      ctx.ellipse(x, y + 10, 15 * shScale, 8 * shScale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Team selection ring under feet
      ctx.strokeStyle = kind === 'zed' ? 'rgba(239, 68, 68, 0.72)' : 'rgba(56, 189, 248, 0.78)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y + 6, 17, 10, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Yasuo 2-stack Gathering Storm whirlwind aura!
      if (kind === 'yasuo' && (opts.qStacks ?? 0) >= 2) {
        ctx.save();
        ctx.translate(x, y - lift);
        ctx.rotate(opts.time * 5.2);
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
        ctx.lineWidth = 2.4;
        for (let k = 0; k < 3; k++) {
          ctx.beginPath();
          ctx.arc(0, 0, 22 + k * 2, k * 2.1, k * 2.1 + 1.35);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Zed Q telegraph crimson danger glint!
      if (kind === 'zed' && opts.telegraph) {
        ctx.save();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(x, y - lift, 22 + Math.sin(opts.time * 35) * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Draw oriented multi-layer top-down champion body
      ctx.save();
      ctx.translate(x, y - lift);
      ctx.rotate(facing);

      if (kind === 'yasuo') {
        // Flowing dark-blue samurai hakama & wind scarf trailing behind
        ctx.fillStyle = '#0f2847';
        ctx.beginPath();
        ctx.moveTo(-18, -5 + stride * 0.5);
        ctx.quadraticCurveTo(-8, -11, 4, -8);
        ctx.lineTo(4, 8);
        ctx.quadraticCurveTo(-8, 11, -18, 5 - stride * 0.5);
        ctx.closePath();
        ctx.fill();

        // Torso tunic & silver samurai shoulder pauldron
        ctx.fillStyle = '#1e3a5f';
        ctx.beginPath();
        ctx.ellipse(0, 0, 10, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath();
        ctx.ellipse(2, -9.5, 6.5, 4.2, -0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#c8aa6e';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Gleaming steel katana angled dynamically
        const swing = (opts.attackAnim ?? 0) > 0 ? Math.sin((opts.attackAnim ?? 0) * 26) * 1.1 : 0;
        ctx.save();
        ctx.rotate(0.45 - swing);
        ctx.fillStyle = '#f1f5f9';
        ctx.beginPath();
        ctx.moveTo(4, 7);
        ctx.lineTo(27, 4);
        ctx.lineTo(29, 6.5);
        ctx.lineTo(4, 10);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1;
        ctx.stroke();
        // Gold tsuba guard
        ctx.fillStyle = '#c8aa6e';
        ctx.fillRect(4, 5.5, 3, 6);
        ctx.restore();

        // Head & spiky samurai ponytail
        ctx.fillStyle = '#fde6c4';
        ctx.beginPath();
        ctx.arc(2, 0, 6.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(0.5, 0, 6.4, Math.PI * 0.55, Math.PI * 1.45);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-4, -2);
        ctx.lineTo(-15, -6 + stride);
        ctx.lineTo(-10, 0);
        ctx.lineTo(-14, 5 - stride);
        ctx.lineTo(-4, 2);
        ctx.closePath();
        ctx.fill();
      } else if (kind === 'ahri') {
        // Fanning translucent glowing fox tails behind Ahri
        for (let t = -2; t <= 2; t++) {
          const sway = Math.sin(opts.time * 4.5 + t * 0.9) * 0.14;
          ctx.save();
          ctx.rotate(t * 0.24 + sway);
          const tg = ctx.createLinearGradient(-4, 0, -24, 0);
          tg.addColorStop(0, 'rgba(248, 250, 252, 0.92)');
          tg.addColorStop(0.65, 'rgba(244, 114, 182, 0.72)');
          tg.addColorStop(1, 'rgba(56, 189, 248, 0.45)');
          ctx.fillStyle = tg;
          ctx.beginPath();
          ctx.ellipse(-14, 0, 10.5, 3.6, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Crimson & white Ionian robes
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.ellipse(0, 0, 9.5, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#e11d48';
        ctx.lineWidth = 2.4;
        ctx.stroke();

        // Floating crystalline spirit orb on right side
        const orbX = 13;
        const orbY = 10 + Math.sin(opts.time * 6) * 1.8;
        const og = ctx.createRadialGradient(orbX, orbY, 1, orbX, orbY, 7);
        og.addColorStop(0, '#ffffff');
        og.addColorStop(0.5, '#22d3ee');
        og.addColorStop(1, 'rgba(14, 165, 233, 0)');
        ctx.fillStyle = og;
        ctx.beginPath();
        ctx.arc(orbX, orbY, 7, 0, Math.PI * 2);
        ctx.fill();

        // Head, dark hair & fox ears
        ctx.fillStyle = '#1f1629';
        ctx.beginPath();
        ctx.arc(1.5, 0, 6.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fde6d2';
        ctx.beginPath();
        ctx.arc(4, 0, 4.4, -Math.PI * 0.5, Math.PI * 0.5);
        ctx.fill();
        // Ears
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(0, -5);
        ctx.lineTo(-4, -12);
        ctx.lineTo(4, -7);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(0, 5);
        ctx.lineTo(-4, 12);
        ctx.lineTo(4, 7);
        ctx.closePath();
        ctx.fill();
      } else if (kind === 'ezreal') {
        // Blue-gold Piltover explorer coat & flowing scarf
        ctx.fillStyle = '#1e3a8a';
        ctx.beginPath();
        ctx.moveTo(-14, -6);
        ctx.lineTo(4, -10);
        ctx.lineTo(6, 10);
        ctx.lineTo(-14, 6);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // White-gold adventurer tunic
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.ellipse(1, 0, 8.5, 10, 0, 0, Math.PI * 2);
        ctx.fill();

        // Glowing golden Ne'Zuk Gauntlet extending forward
        const gg = ctx.createRadialGradient(14, 7, 1, 14, 7, 10);
        gg.addColorStop(0, '#fef9c3');
        gg.addColorStop(0.5, '#fbbf24');
        gg.addColorStop(1, 'rgba(251, 191, 36, 0)');
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(14, 7, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.roundRect(4, 4, 12, 6, 2);
        ctx.fill();

        // Spiky blonde hair & Piltover goggles
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(2, 0, 6.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(3.5, -4.5, 3, 3.2);
        ctx.fillRect(3.5, 1.3, 3, 3.2);
      } else {
        // ZED: Obsidian-crimson ninja armor, glowing red visor, twin shadow blades!
        // Dark smoke tendrils
        ctx.fillStyle = 'rgba(15, 10, 18, 0.72)';
        ctx.beginPath();
        ctx.moveTo(-19, -7 + stride * 0.6);
        ctx.lineTo(2, -11);
        ctx.lineTo(2, 11);
        ctx.lineTo(-19, 7 - stride * 0.6);
        ctx.closePath();
        ctx.fill();

        // Twin wrist shadow blades
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(4, -10);
        ctx.lineTo(22, -13);
        ctx.lineTo(14, -6);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(4, 10);
        ctx.lineTo(22, 13);
        ctx.lineTo(14, 6);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Obsidian & crimson armor shoulders
        ctx.fillStyle = '#1c1917';
        ctx.beginPath();
        ctx.ellipse(0, 0, 10, 12.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Crimson helmet & glowing eyes
        ctx.fillStyle = '#292524';
        ctx.beginPath();
        ctx.arc(2, 0, 6.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(5, -3.6, 3.2, 2.2);
        ctx.fillRect(5, 1.4, 3.2, 2.2);
      }

      // Hit flash highlight
      if ((opts.hitFlash ?? 0) > 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
      ctx.restore();
    };

    const drawChampionHealthBar = (
      ctx: CanvasRenderingContext2D,
      entity: ChampionEntity,
      isPlayer: boolean,
      label: string,
      usesFlow: boolean,
    ) => {
      const lift =
        entity.airborneTimer > 0
          ? Math.sin((entity.airborneTimer / Math.max(0.01, entity.airborneDuration)) * Math.PI) * 26
          : 0;
      const bx = Math.round(entity.x - 36);
      const by = Math.round(entity.y - 38 - lift);
      const barW = 58;
      const barH = 8;

      ctx.save();
      // Nameplate
      ctx.font = '700 10px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillText(label, entity.x + 1, by - 4);
      ctx.fillStyle = isPlayer ? '#e0f2fe' : '#fecaca';
      ctx.fillText(label, entity.x, by - 5);

      // Level square badge on left (classic LoL frame)
      ctx.fillStyle = '#090e17';
      ctx.fillRect(bx - 1, by - 1, 16, 15);
      ctx.strokeStyle = '#c8aa6e';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(bx - 0.5, by - 0.5, 15, 14);
      ctx.fillStyle = '#fef08a';
      ctx.font = '800 9.5px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(entity.level), bx + 7, by + 10);

      // Outer HP+Resource housing
      const hx = bx + 16;
      ctx.fillStyle = '#070b12';
      ctx.fillRect(hx - 1, by - 1, barW + 2, 15);
      ctx.strokeStyle = isPlayer ? '#475569' : '#7f1d1d';
      ctx.lineWidth = 1;
      ctx.strokeRect(hx - 0.5, by - 0.5, barW + 1, 14);

      // HP Fill
      const hpPct = clamp(entity.hp / Math.max(1, entity.maxHp), 0, 1);
      const hpFillW = barW * hpPct;
      const hpGrad = ctx.createLinearGradient(hx, by, hx, by + barH);
      if (isPlayer) {
        hpGrad.addColorStop(0, '#4ade80');
        hpGrad.addColorStop(1, '#16a34a');
      } else {
        hpGrad.addColorStop(0, '#f87171');
        hpGrad.addColorStop(1, '#dc2626');
      }
      ctx.fillStyle = hpGrad;
      ctx.fillRect(hx, by, hpFillW, barH);

      // Shield overlay
      if (entity.shield > 0) {
        const shPct = clamp(entity.shield / Math.max(1, entity.maxHp), 0, 1);
        const shW = Math.min(barW, barW * shPct);
        ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
        ctx.fillRect(Math.min(hx + hpFillW, hx + barW - shW), by, shW, barH);
      }

      // Authentic LoL 100-HP tick segments!
      const ticks = Math.floor(entity.maxHp / 100);
      ctx.fillStyle = 'rgba(7, 11, 18, 0.65)';
      for (let t = 1; t <= ticks; t++) {
        const tx = hx + (t * 100 * barW) / entity.maxHp;
        if (tx < hx + barW - 1) {
          ctx.fillRect(Math.round(tx), by, 1, barH);
        }
      }

      // Mana / Flow strip
      const mpPct = clamp(entity.mana / Math.max(1, entity.maxMana), 0, 1);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(hx, by + barH + 1, barW, 4);
      ctx.fillStyle = isPlayer ? (usesFlow ? '#e2e8f0' : '#38bdf8') : '#eab308';
      ctx.fillRect(hx, by + barH + 1, barW * mpPct, 4);

      // Status CC / Shield badges
      let statusBadge: { text: string; bg: string; color: string } | null = null;
      if (entity.airborneTimer > 0) {
        statusBadge = { text: 'HẤT TUNG!', bg: '#0369a1', color: '#e0f2fe' };
      } else if (entity.charmTimer > 0) {
        statusBadge = { text: 'MÊ HOẶC!', bg: '#be185d', color: '#fce7f3' };
      } else if (entity.shield > 0) {
        statusBadge = { text: 'LÁ CHẮN', bg: '#334155', color: '#f8fafc' };
      }
      if (statusBadge) {
        ctx.font = '800 8.5px Inter, system-ui, sans-serif';
        const tw = ctx.measureText(statusBadge.text).width + 10;
        ctx.fillStyle = statusBadge.bg;
        ctx.beginPath();
        ctx.roundRect(entity.x - tw / 2, by - 26, tw, 13, 3);
        ctx.fill();
        ctx.fillStyle = statusBadge.color;
        ctx.textAlign = 'center';
        ctx.fillText(statusBadge.text, entity.x, by - 16.5);
      }

      ctx.restore();
    };

    const renderFrame = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const wantW = Math.round(ARENA_W * dpr);
      const wantH = Math.round(ARENA_H * dpr);
      if (canvas.width !== wantW || canvas.height !== wantH) {
        canvas.width = wantW;
        canvas.height = wantH;
      }

      const eng = engineRef.current;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Micro screen shake on Ultimate / Turret Destroyed
      if (eng.shakeIntensity > 0.2) {
        const sx = (Math.random() - 0.5) * eng.shakeIntensity;
        const sy = (Math.random() - 0.5) * eng.shakeIntensity;
        ctx.translate(sx, sy);
      }

      // 1. Pre-baked HiDPI Summoner's Rift terrain
      if (terrainRef.current) {
        ctx.drawImage(terrainRef.current, 0, 0, ARENA_W, ARENA_H);
      }

      // 2. Live animated diagonal river ripples & sunlight glints
      ctx.save();
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.22)';
      ctx.lineWidth = 1.6;
      for (let r = 0; r < 11; r++) {
        const flow = ((eng.time * 26 + r * 46) % (ARENA_H + 40)) - 20;
        const rx = 482 - (flow / ARENA_H) * 64 + Math.sin(eng.time * 1.8 + r) * 10;
        ctx.beginPath();
        ctx.moveTo(rx - 10, flow);
        ctx.quadraticCurveTo(rx, flow + 4, rx + 10, flow - 1);
        ctx.stroke();
      }
      ctx.restore();

      // 3. Pulsing Blue Fountain Heal Pad rune glow
      ctx.save();
      const fpulse = 0.22 + Math.sin(eng.time * 3.5) * 0.08;
      ctx.strokeStyle = `rgba(52, 211, 153, ${fpulse + 0.25})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(BLUE_FOUNTAIN.x, BLUE_FOUNTAIN.y, 26 + Math.sin(eng.time * 3) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // 4. Turret Defense Range Rings + Crimson Aggro Laser!
      const drawTurretRangeAndTower = (turret: TurretEntity) => {
        const isRed = turret.team === 'red';
        const aggroPlayer = isRed && turret.targetType === 'player';

        if (!turret.destroyed) {
          ctx.save();
          ctx.setLineDash([7, 6]);
          ctx.lineWidth = aggroPlayer ? 2.5 : 1.4;
          ctx.strokeStyle = aggroPlayer
            ? `rgba(239, 68, 68, ${0.65 + Math.sin(eng.time * 18) * 0.25})`
            : isRed
              ? 'rgba(239, 68, 68, 0.26)'
              : 'rgba(56, 189, 248, 0.24)';
          ctx.beginPath();
          ctx.arc(turret.x, turret.y, turret.range, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);

          if (aggroPlayer && eng.player.alive) {
            ctx.fillStyle = `rgba(239, 68, 68, ${0.06 + Math.sin(eng.time * 18) * 0.04})`;
            ctx.beginPath();
            ctx.arc(turret.x, turret.y, turret.range, 0, Math.PI * 2);
            ctx.fill();
            // Red targeting laser beam from crystal spire to player
            ctx.strokeStyle = 'rgba(248, 113, 113, 0.85)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(turret.x, turret.y - 26);
            ctx.lineTo(eng.player.x, eng.player.y - 4);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Turret Spire Structure or Crumbled Rubble
        ctx.save();
        ctx.translate(turret.x, turret.y);
        if (turret.destroyed) {
          ctx.fillStyle = '#334155';
          for (let k = 0; k < 6; k++) {
            const a = k * 1.05;
            ctx.beginPath();
            ctx.ellipse(Math.cos(a) * 12, Math.sin(a) * 8, 6, 4, a, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
          return;
        }

        // Sculpted stone pillar
        ctx.fillStyle = isRed ? '#3a242c' : '#3b4e63';
        ctx.beginPath();
        ctx.moveTo(-15, 6);
        ctx.lineTo(-10, -20);
        ctx.lineTo(10, -20);
        ctx.lineTo(15, 6);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = isRed ? '#ef4444' : '#c8aa6e';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Metallic crown collar
        ctx.fillStyle = isRed ? '#7f1d1d' : '#c8aa6e';
        ctx.fillRect(-12, -21, 24, 5);

        // Floating glowing Hextech Sapphire / Ruby crystal spire
        const bob = Math.sin(eng.time * 3.8 + (isRed ? 2 : 0)) * 2.5;
        const glow = ctx.createRadialGradient(0, -30 + bob, 2, 0, -30 + bob, 22);
        glow.addColorStop(0, isRed ? 'rgba(248, 113, 113, 0.95)' : 'rgba(56, 189, 248, 0.95)');
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, -30 + bob, 22, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = turret.hitFlash > 0 ? '#ffffff' : isRed ? '#ef4444' : '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(0, -42 + bob);
        ctx.lineTo(8, -29 + bob);
        ctx.lineTo(0, -18 + bob);
        ctx.lineTo(-8, -29 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Ezreal W Essence Flux golden mark on Red Turret!
        if (turret.ezMarkTimer > 0) {
          ctx.save();
          ctx.rotate(eng.time * 3.6);
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.6;
          ctx.setLineDash([10, 6]);
          ctx.beginPath();
          ctx.arc(0, -10, 29, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }

        // Turret HP bar
        const bw = 54;
        ctx.fillStyle = '#070b12';
        ctx.fillRect(-bw / 2 - 1, -55, bw + 2, 8);
        ctx.fillStyle = isRed ? '#ef4444' : '#38bdf8';
        ctx.fillRect(-bw / 2, -54, bw * clamp(turret.hp / turret.maxHp, 0, 1), 6);
        ctx.strokeStyle = '#c8aa6e';
        ctx.lineWidth = 1;
        ctx.strokeRect(-bw / 2 - 1, -55, bw + 2, 8);
        ctx.restore();
      };
      drawTurretRangeAndTower(eng.blueTurret);
      drawTurretRangeAndTower(eng.redTurret);

      // 5. Subtle aim cursor indicator around player during active match
      if (eng.phase === 'playing' && eng.player.alive) {
        const p = eng.player;
        const aa = Math.atan2(eng.mouseY - p.y, eng.mouseX - p.x);
        ctx.save();
        ctx.translate(p.x + Math.cos(aa) * 26, p.y + Math.sin(aa) * 26);
        ctx.rotate(aa);
        ctx.fillStyle = 'rgba(200, 170, 110, 0.58)';
        ctx.beginPath();
        ctx.moveTo(6, 0);
        ctx.lineTo(-3, -4);
        ctx.lineTo(-1, 0);
        ctx.lineTo(-3, 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // 6. Minions (Melee Shield/Sword, Caster Hooded Mage, Wheeled Siege Cannon!)
      for (const m of eng.minions) {
        if (m.hp <= 0) continue;
        const lift = m.airborneTimer > 0 ? Math.sin(Math.min(1, m.airborneTimer) * Math.PI) * 20 : 0;
        const isBlue = m.team === 'blue';
        const primary = isBlue ? '#2563eb' : '#dc2626';
        const accent = isBlue ? '#93c5fd' : '#fca5a5';

        ctx.save();
        // Ground shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
        ctx.beginPath();
        ctx.ellipse(m.x, m.y + 6, m.radius * 0.95, m.radius * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.translate(m.x, m.y - lift);
        ctx.rotate(m.facing);

        if (m.kind === 'cannon') {
          // Miniature wheeled siege cannon
          ctx.fillStyle = '#334155';
          ctx.fillRect(-10, -10, 16, 4);
          ctx.fillRect(-10, 6, 16, 4);
          ctx.fillStyle = isBlue ? '#1d4ed8' : '#b91c1c';
          ctx.beginPath();
          ctx.roundRect(-11, -7, 17, 14, 3);
          ctx.fill();
          ctx.strokeStyle = '#c8aa6e';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          // Cannon barrel
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(2, -3.5, 13, 7);
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 1;
          ctx.strokeRect(2, -3.5, 13, 7);
        } else if (m.kind === 'melee') {
          // Armored melee minion with shield & short sword
          ctx.fillStyle = primary;
          ctx.beginPath();
          ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#c8aa6e';
          ctx.lineWidth = 1.3;
          ctx.stroke();
          // Front round shield
          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.arc(7, -5, 4.2, 0, Math.PI * 2);
          ctx.fill();
          // Short sword
          ctx.strokeStyle = '#f8fafc';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(4, 5);
          ctx.lineTo(13, 8);
          ctx.stroke();
        } else {
          // Hooded caster minion with glowing staff
          ctx.fillStyle = primary;
          ctx.beginPath();
          ctx.moveTo(-9, -6);
          ctx.lineTo(7, -5);
          ctx.lineTo(9, 0);
          ctx.lineTo(7, 5);
          ctx.lineTo(-9, 6);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.2;
          ctx.stroke();
          // Glowing wand orb
          ctx.fillStyle = isBlue ? '#38bdf8' : '#fb7185';
          ctx.beginPath();
          ctx.arc(10, 5, 3, 0, Math.PI * 2);
          ctx.fill();
        }

        if (m.hitFlash > 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.55)';
          ctx.beginPath();
          ctx.arc(0, 0, m.radius, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Crisp mini HP bar
        const mw = m.kind === 'cannon' ? 30 : 22;
        ctx.fillStyle = '#070b12';
        ctx.fillRect(m.x - mw / 2 - 1, m.y - m.radius - 11 - lift, mw + 2, 5);
        ctx.fillStyle = isBlue ? '#38bdf8' : '#ef4444';
        ctx.fillRect(m.x - mw / 2, m.y - m.radius - 10 - lift, mw * clamp(m.hp / m.maxHp, 0, 1), 3);
      }

      // 7. Afterimages (Yasuo E / R, Ahri R)
      for (const aiImg of eng.afterimages) {
        drawChampionModel(ctx, aiImg.x, aiImg.y, aiImg.facing, aiImg.champ, {
          alpha: (aiImg.life / aiImg.maxLife) * 0.42,
          time: eng.time,
        });
      }

      // 8. Zed Living Shadow Clone
      if (eng.zedAi.shadow) {
        const sh = eng.zedAi.shadow;
        drawChampionModel(ctx, sh.x, sh.y, sh.facing, 'zed', {
          alpha: 0.48,
          time: eng.time,
        });
        ctx.save();
        ctx.strokeStyle = 'rgba(220, 38, 38, 0.55)';
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(sh.x, sh.y, 17, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 9. Zed Champion Model
      if (eng.zed.alive) {
        const zLift =
          eng.zed.airborneTimer > 0
            ? Math.sin((eng.zed.airborneTimer / Math.max(0.01, eng.zed.airborneDuration)) * Math.PI) * 26
            : 0;
        drawChampionModel(ctx, eng.zed.x, eng.zed.y, eng.zed.facing, 'zed', {
          alpha: eng.zed.inBrush ? 0.58 : 1,
          airborneOffset: zLift,
          hitFlash: eng.zed.hitFlash,
          walkPhase: eng.zed.walkPhase,
          attackAnim: eng.zed.attackAnimTimer,
          telegraph: eng.zedAi.qTelegraphTimer > 0,
          time: eng.time,
        });

        // Ezreal W golden mark ring on Zed
        if (eng.zed.ezMarkTimer > 0) {
          ctx.save();
          ctx.translate(eng.zed.x, eng.zed.y - zLift);
          ctx.rotate(eng.time * 4.2);
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([9, 5]);
          ctx.beginPath();
          ctx.arc(0, 0, 23, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      // 10. Player Champion Model
      if (eng.player.alive) {
        drawChampionModel(ctx, eng.player.x, eng.player.y, eng.player.facing, eng.champId, {
          alpha: eng.player.inBrush ? 0.58 : 1,
          qStacks: eng.qStacks,
          hitFlash: eng.player.hitFlash,
          walkPhase: eng.player.walkPhase,
          attackAnim: eng.player.attackAnimTimer,
          time: eng.time,
        });

        // Ahri W Orbiting Fox-Fires
        for (const ff of eng.foxFires) {
          const fx = eng.player.x + Math.cos(ff.angle) * 28;
          const fy = eng.player.y + Math.sin(ff.angle) * 28;
          const g = ctx.createRadialGradient(fx, fy, 1, fx, fy, 9);
          g.addColorStop(0, '#ffffff');
          g.addColorStop(0.5, '#38bdf8');
          g.addColorStop(1, 'rgba(96, 165, 250, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(fx, fy, 9, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 11. Live Swaying River Brush Blades (rendered over feet for authentic LoL brush stealth!)
      for (const brush of [TOP_BRUSH, BOT_BRUSH]) {
        ctx.save();
        for (let b = 0; b < 18; b++) {
          const frac = (b + 0.5) / 18;
          const bx = brush.x - brush.rx * 0.78 + frac * brush.rx * 1.56;
          const by = brush.y + Math.sin(b * 2.4) * (brush.ry * 0.58);
          const sway = Math.sin(eng.time * 2.6 + b * 0.8) * 3.5;
          ctx.strokeStyle = b % 2 === 0 ? 'rgba(20, 108, 67, 0.82)' : 'rgba(34, 148, 92, 0.76)';
          ctx.lineWidth = 2.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(bx, by + 6);
          ctx.quadraticCurveTo(bx + sway * 0.6, by - 3, bx + sway, by - 11);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 12. Yasuo Windwalls (Shimmering Cyan Wall Barrier)
      for (const ww of eng.windwalls) {
        const ax = ww.x - ww.tx * ww.halfWidth;
        const ay = ww.y - ww.ty * ww.halfWidth;
        const bx = ww.x + ww.tx * ww.halfWidth;
        const by = ww.y + ww.ty * ww.halfWidth;
        const fade = clamp(ww.life / 0.45, 0, 1);

        ctx.save();
        ctx.globalAlpha = fade;
        // Outer cyan wind aura
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.35)';
        ctx.lineWidth = 16;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        // Core crisp energy curtain
        ctx.strokeStyle = '#67e8f9';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        // Animated wind streaks along wall
        ctx.strokeStyle = '#f0f9ff';
        ctx.lineWidth = 1.6;
        for (let s = 0; s < 4; s++) {
          const pFrac = ((eng.time * 1.4 + s * 0.25) % 1) * 0.75;
          const sx1 = ax + (bx - ax) * pFrac;
          const sy1 = ay + (by - ay) * pFrac;
          const sx2 = ax + (bx - ax) * (pFrac + 0.2);
          const sy2 = ay + (by - ay) * (pFrac + 0.2);
          ctx.beginPath();
          ctx.moveTo(sx1, sy1);
          ctx.lineTo(sx2, sy2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 13. Projectiles (Tornado, Shurikens, Ahri Orb/Charm, Ezreal Q/W/Trueshot Crescent!)
      for (const pr of eng.projectiles) {
        ctx.save();
        ctx.translate(pr.x, pr.y);

        if (pr.kind === 'tornado') {
          ctx.rotate(pr.spin);
          const tg = ctx.createRadialGradient(0, 0, 3, 0, 0, 30);
          tg.addColorStop(0, 'rgba(224, 242, 254, 0.85)');
          tg.addColorStop(0.55, 'rgba(56, 189, 248, 0.55)');
          tg.addColorStop(1, 'rgba(14, 165, 233, 0)');
          ctx.fillStyle = tg;
          ctx.beginPath();
          ctx.arc(0, 0, 30, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = '#e0f2fe';
          ctx.lineWidth = 2.6;
          for (let s = 0; s < 3; s++) {
            ctx.beginPath();
            ctx.arc(0, 0, 12 + s * 6, s * 2.1, s * 2.1 + 1.85);
            ctx.stroke();
          }
        } else if (pr.kind === 'zed_shuriken') {
          ctx.rotate(pr.spin * 1.4);
          ctx.fillStyle = '#dc2626';
          ctx.strokeStyle = '#fecaca';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          for (let k = 0; k < 3; k++) {
            const a = (k * Math.PI * 2) / 3;
            ctx.lineTo(Math.cos(a) * 12, Math.sin(a) * 12);
            ctx.lineTo(Math.cos(a + 0.55) * 4, Math.sin(a + 0.55) * 4);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (pr.kind === 'ahri_orb') {
          const og = ctx.createRadialGradient(0, 0, 2, 0, 0, 19);
          og.addColorStop(0, '#ffffff');
          og.addColorStop(0.45, pr.orbReturning ? '#e879f9' : '#22d3ee');
          og.addColorStop(1, 'rgba(34, 211, 238, 0)');
          ctx.fillStyle = og;
          ctx.beginPath();
          ctx.arc(0, 0, 19, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#f8fafc';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, 10, 0, Math.PI * 2);
          ctx.stroke();
        } else if (pr.kind === 'ahri_charm') {
          ctx.rotate(pr.angle);
          ctx.fillStyle = '#ec4899';
          ctx.shadowColor = '#f472b6';
          ctx.shadowBlur = 10;
          // Stylized glowing heart
          ctx.beginPath();
          ctx.moveTo(9, 0);
          ctx.bezierCurveTo(4, -9, -7, -7, -6, 0);
          ctx.bezierCurveTo(-7, 7, 4, 9, 9, 0);
          ctx.fill();
          ctx.shadowBlur = 0;
        } else if (pr.kind === 'ez_q') {
          ctx.rotate(pr.angle);
          const qg = ctx.createLinearGradient(-16, 0, 14, 0);
          qg.addColorStop(0, 'rgba(56, 189, 248, 0)');
          qg.addColorStop(0.6, '#38bdf8');
          qg.addColorStop(1, '#fef08a');
          ctx.fillStyle = qg;
          ctx.beginPath();
          ctx.moveTo(14, 0);
          ctx.lineTo(-14, -5);
          ctx.lineTo(-8, 0);
          ctx.lineTo(-14, 5);
          ctx.closePath();
          ctx.fill();
        } else if (pr.kind === 'ez_w') {
          ctx.rotate(pr.spin);
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0, 0, 12, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = 'rgba(251, 191, 36, 0.35)';
          ctx.fill();
        } else if (pr.kind === 'ez_r') {
          ctx.rotate(pr.angle);
          // Massive glowing golden Trueshot Barrage energy crescent!
          const rg = ctx.createRadialGradient(6, 0, 4, 0, 0, 46);
          rg.addColorStop(0, 'rgba(254, 249, 195, 0.96)');
          rg.addColorStop(0.5, 'rgba(251, 191, 36, 0.72)');
          rg.addColorStop(1, 'rgba(245, 158, 11, 0)');
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(0, 0, 46, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.moveTo(26, 0);
          ctx.quadraticCurveTo(6, -38, -22, -34);
          ctx.quadraticCurveTo(4, -10, 4, 0);
          ctx.quadraticCurveTo(4, 10, -22, 34);
          ctx.quadraticCurveTo(6, 38, 26, 0);
          ctx.closePath();
          ctx.fill();
        } else if (pr.kind === 'turret_orb') {
          const tg = ctx.createRadialGradient(0, 0, 1, 0, 0, 12);
          tg.addColorStop(0, '#ffffff');
          tg.addColorStop(0.5, pr.color);
          tg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = tg;
          ctx.beginPath();
          ctx.arc(0, 0, 12, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = pr.color;
          ctx.beginPath();
          ctx.arc(0, 0, pr.radius, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 14. Slash, Thrust, X-Cut, Heal & Move-Ping VFX
      for (const sl of eng.slashes) {
        const t = 1 - sl.life / sl.maxLife;
        const alpha = clamp(sl.life / sl.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(sl.x, sl.y);

        if (sl.kind === 'move_ping') {
          const r = 18 * (1 - t * 0.65);
          ctx.strokeStyle = sl.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(0, 0, r, r * 0.6, 0, 0, Math.PI * 2);
          ctx.stroke();
          // Chevron arrow pointing down
          ctx.beginPath();
          ctx.moveTo(-4, -10 + t * 7);
          ctx.lineTo(0, -4 + t * 7);
          ctx.lineTo(4, -10 + t * 7);
          ctx.stroke();
        } else if (sl.kind === 'arc') {
          ctx.rotate(sl.angle);
          ctx.strokeStyle = sl.color;
          ctx.lineWidth = 4.5 * alpha + 1.5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(0, 0, sl.radius, -sl.arc / 2, sl.arc / 2);
          ctx.stroke();
          if (sl.secondaryColor) {
            ctx.strokeStyle = sl.secondaryColor;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(0, 0, sl.radius - 7, -sl.arc / 2 + 0.15, sl.arc / 2 - 0.15);
            ctx.stroke();
          }
        } else if (sl.kind === 'thrust') {
          ctx.rotate(sl.angle);
          const len = sl.length ?? 140;
          const grad = ctx.createLinearGradient(0, 0, len, 0);
          grad.addColorStop(0, 'rgba(56, 189, 248, 0.05)');
          grad.addColorStop(0.55, sl.secondaryColor ?? '#38bdf8');
          grad.addColorStop(1, sl.color);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(8, -5);
          ctx.lineTo(len, 0);
          ctx.lineTo(8, 5);
          ctx.closePath();
          ctx.fill();
        } else if (sl.kind === 'spin') {
          ctx.rotate(t * 7);
          ctx.strokeStyle = sl.color;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.arc(0, 0, sl.radius * (0.7 + t * 0.3), 0, Math.PI * 1.65);
          ctx.stroke();
          if (sl.secondaryColor) {
            ctx.strokeStyle = sl.secondaryColor;
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.arc(0, 0, sl.radius * 0.72, Math.PI * 0.3, Math.PI * 1.85);
            ctx.stroke();
          }
        } else if (sl.kind === 'x_cut') {
          // Yasuo R dramatic 3-slash aerial gold-cyan X-cut!
          const len = sl.radius * (0.85 + t * 0.35);
          const cuts = [-0.72, 0.72, 0.05];
          cuts.forEach((ang, idx) => {
            ctx.save();
            ctx.rotate(ang);
            ctx.strokeStyle = idx === 1 ? '#38bdf8' : '#fde047';
            ctx.lineWidth = (idx === 2 ? 4 : 6.5) * alpha;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(-len, 0);
            ctx.lineTo(len, 0);
            ctx.stroke();
            ctx.restore();
          });
        } else if (sl.kind === 'heal_ring') {
          const r = 14 + t * sl.radius;
          ctx.strokeStyle = sl.color;
          ctx.lineWidth = 3 * alpha;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.stroke();
          // Emerald cross
          ctx.fillStyle = '#4ade80';
          ctx.fillRect(-3, -12 - t * 14, 6, 16);
          ctx.fillRect(-8, -7 - t * 14, 16, 6);
        } else if (sl.kind === 'level_pillar') {
          const g = ctx.createLinearGradient(0, -90, 0, 20);
          g.addColorStop(0, 'rgba(253, 224, 71, 0)');
          g.addColorStop(0.5, 'rgba(253, 224, 71, 0.45)');
          g.addColorStop(1, 'rgba(253, 224, 71, 0)');
          ctx.fillStyle = g;
          ctx.fillRect(-18, -90, 36, 110);
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.5 * alpha;
          ctx.beginPath();
          ctx.arc(0, 0, 14 + t * 34, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 15. Particles & expanding impact rings
      for (const pt of eng.particles) {
        const alpha = clamp(pt.life / pt.maxLife, 0, 1) * pt.alpha;
        ctx.save();
        ctx.globalAlpha = alpha;
        if (pt.ring) {
          const expand = 1 - pt.life / pt.maxLife;
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = 2.4 * alpha;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size * (0.35 + expand * 0.85), 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size * alpha + 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 16. Authentic LoL Champion Health / Resource Bars (always above combat VFX!)
      if (eng.zed.alive) {
        drawChampionHealthBar(ctx, eng.zed, false, 'Zed [Thách Đấu]', false);
      }
      if (eng.player.alive) {
        const champCfg = CHAMPIONS[eng.champId];
        drawChampionHealthBar(
          ctx,
          eng.player,
          true,
          playerName?.trim() ? `${playerName.trim()} (${champCfg.name})` : champCfg.name,
          champCfg.usesFlow,
        );
      }

      // 17. Crisp Floating Damage, Crit, Gold & Status Numbers
      for (const ft of eng.texts) {
        const alpha = clamp(ft.life / (ft.maxLife * 0.45), 0, 1);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `${ft.bold ? '800' : '600'} ${ft.size}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(5, 9, 15, 0.85)';
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
      }

      ctx.restore();

      // 18. Live Mini-Map Render (116x68 HiDPI)
      const mm = minimapRef.current;
      if (mm) {
        const mctx = mm.getContext('2d');
        if (mctx) {
          const mw = Math.round(MINIMAP_W * dpr);
          const mh = Math.round(MINIMAP_H * dpr);
          if (mm.width !== mw || mm.height !== mh) {
            mm.width = mw;
            mm.height = mh;
          }
          mctx.save();
          mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          const sx = MINIMAP_W / ARENA_W;
          const sy = MINIMAP_H / ARENA_H;

          // Mini-map background jungle & lane
          mctx.fillStyle = '#091518';
          mctx.fillRect(0, 0, MINIMAP_W, MINIMAP_H);
          mctx.fillStyle = '#1b2c32';
          mctx.fillRect(0, 140 * sy, MINIMAP_W, 200 * sy);

          // Diagonal river strip
          mctx.fillStyle = '#0d4158';
          mctx.beginPath();
          mctx.moveTo(448 * sx, 0);
          mctx.lineTo(516 * sx, 0);
          mctx.lineTo(452 * sx, MINIMAP_H);
          mctx.lineTo(384 * sx, MINIMAP_H);
          mctx.closePath();
          mctx.fill();

          // Turrets
          const drawMmTurret = (t: TurretEntity) => {
            mctx.fillStyle = t.destroyed ? '#475569' : t.team === 'blue' ? '#38bdf8' : '#ef4444';
            mctx.fillRect(t.x * sx - 3, t.y * sy - 3, 6, 6);
          };
          drawMmTurret(eng.blueTurret);
          drawMmTurret(eng.redTurret);

          // Minions
          for (const m of eng.minions) {
            if (m.hp <= 0) continue;
            mctx.fillStyle = m.team === 'blue' ? '#60a5fa' : '#f87171';
            mctx.fillRect(m.x * sx - 1.2, m.y * sy - 1.2, 2.4, 2.4);
          }

          // Zed crimson dot
          if (eng.zed.alive) {
            mctx.fillStyle = '#ef4444';
            mctx.beginPath();
            mctx.arc(eng.zed.x * sx, eng.zed.y * sy, 3.6, 0, Math.PI * 2);
            mctx.fill();
            mctx.strokeStyle = '#fecaca';
            mctx.lineWidth = 1;
            mctx.stroke();
          }

          // Player cyan/gold ring dot
          if (eng.player.alive) {
            mctx.fillStyle = '#22d3ee';
            mctx.beginPath();
            mctx.arc(eng.player.x * sx, eng.player.y * sy, 3.8, 0, Math.PI * 2);
            mctx.fill();
            mctx.strokeStyle = '#fde047';
            mctx.lineWidth = 1.3;
            mctx.stroke();
          }
          mctx.restore();
        }
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      updateSimulation(dt);
      renderFrame();

      hudSyncAccum += dt;
      if (hudSyncAccum >= 0.1 || engineRef.current.dirtyHud) {
        hudSyncAccum = 0;
        engineRef.current.dirtyHud = false;
        setHud(buildHudSnapshot(engineRef.current));
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    announce,
    damageMinion,
    damagePlayer,
    damageTurret,
    damageZed,
    launchPlayerAutoAttack,
    playCue,
    playerName,
    spawnBurst,
    spawnMinionWave,
    spawnRing,
    spawnText,
  ]);

  // Exact logical mouse coordinate mapping (900x480)
  const getLogicalCoords = useCallback((e: ReactMouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (ARENA_W / Math.max(1, rect.width));
    const y = (e.clientY - rect.top) * (ARENA_H / Math.max(1, rect.height));
    return { x: clamp(x, 0, ARENA_W), y: clamp(y, 0, ARENA_H) };
  }, []);

  const handleCanvasPointerCommand = useCallback(
    (e: ReactMouseEvent<HTMLCanvasElement>) => {
      const eng = engineRef.current;
      if (eng.phase !== 'playing' || !eng.player.alive) return;
      const { x, y } = getLogicalCoords(e);
      eng.mouseX = x;
      eng.mouseY = y;

      // 1. Check click on Zed
      if (eng.zed.alive && dist(x, y, eng.zed.x, eng.zed.y) <= 28) {
        eng.targetLock = { kind: 'zed' };
        eng.player.movingToPoint = false;
        eng.slashes.push({
          x: eng.zed.x,
          y: eng.zed.y + 4,
          angle: 0,
          radius: 18,
          arc: Math.PI * 2,
          color: '#ef4444',
          life: 0.3,
          maxLife: 0.3,
          kind: 'move_ping',
        });
        return;
      }

      // 2. Check click on Red Turret
      if (!eng.redTurret.destroyed && dist(x, y, eng.redTurret.x, eng.redTurret.y) <= 38) {
        eng.targetLock = { kind: 'turret' };
        eng.player.movingToPoint = false;
        eng.slashes.push({
          x: eng.redTurret.x,
          y: eng.redTurret.y + 6,
          angle: 0,
          radius: 22,
          arc: Math.PI * 2,
          color: '#ef4444',
          life: 0.32,
          maxLife: 0.32,
          kind: 'move_ping',
        });
        return;
      }

      // 3. Check click on any Red Minion
      const clickedMinion = eng.minions
        .filter((m) => m.team === 'red' && m.hp > 0 && dist(x, y, m.x, m.y) <= m.radius + 14)
        .sort((a, b) => dist(x, y, a.x, a.y) - dist(x, y, b.x, b.y))[0];

      if (clickedMinion) {
        eng.targetLock = { kind: 'minion', id: clickedMinion.id };
        eng.player.movingToPoint = false;
        eng.slashes.push({
          x: clickedMinion.x,
          y: clickedMinion.y + 4,
          angle: 0,
          radius: 15,
          arc: Math.PI * 2,
          color: '#f87171',
          life: 0.28,
          maxLife: 0.28,
          kind: 'move_ping',
        });
        return;
      }

      // 4. Move to clicked ground point (spawn iconic animated LoL move chevron ring!)
      const gx = clamp(x, LANE_MIN_X, LANE_MAX_X);
      const gy = clamp(y, LANE_MIN_Y, LANE_MAX_Y);
      eng.targetLock = null;
      eng.player.targetX = gx;
      eng.player.targetY = gy;
      eng.player.movingToPoint = true;
      eng.slashes.push({
        x: gx,
        y: gy,
        angle: 0,
        radius: 16,
        arc: Math.PI * 2,
        color: '#4ade80',
        life: 0.36,
        maxLife: 0.36,
        kind: 'move_ping',
      });
    },
    [getLogicalCoords],
  );

  const handleCanvasMouseMove = useCallback(
    (e: ReactMouseEvent<HTMLCanvasElement>) => {
      const { x, y } = getLogicalCoords(e);
      engineRef.current.mouseX = x;
      engineRef.current.mouseY = y;
    },
    [getLogicalCoords],
  );

  const handleMinimapClick = useCallback((e: ReactMouseEvent<HTMLCanvasElement>) => {
    const eng = engineRef.current;
    if (eng.phase !== 'playing' || !eng.player.alive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const lx = clamp(((e.clientX - rect.left) / Math.max(1, rect.width)) * ARENA_W, LANE_MIN_X, LANE_MAX_X);
    const ly = clamp(((e.clientY - rect.top) / Math.max(1, rect.height)) * ARENA_H, LANE_MIN_Y, LANE_MAX_Y);
    eng.targetLock = null;
    eng.player.targetX = lx;
    eng.player.targetY = ly;
    eng.player.movingToPoint = true;
  }, []);

  const activeChamp = CHAMPIONS[hud.champId];

  const abilityButtons = useMemo(() => {
    const ab = activeChamp.abilities;
    return [
      { slot: 'Q' as const, name: ab.Q.name, desc: ab.Q.shortDesc, accent: ab.Q.accent, icon: Sword },
      { slot: 'W' as const, name: ab.W.name, desc: ab.W.shortDesc, accent: ab.W.accent, icon: Wind },
      { slot: 'E' as const, name: ab.E.name, desc: ab.E.shortDesc, accent: ab.E.accent, icon: Zap },
      { slot: 'R' as const, name: ab.R.name, desc: ab.R.shortDesc, accent: ab.R.accent, icon: Crown },
      {
        slot: 'D' as const,
        name: 'Tốc Biến',
        desc: 'Dịch chuyển tức thì theo hướng trỏ chuột (28s)',
        accent: '#fbbf24',
        icon: Sparkles,
      },
      {
        slot: 'F' as const,
        name: 'Hồi Máu',
        desc: `Hồi ngay ${180 + 25 * hud.level} HP + tăng tốc chạy tức thì (24s)`,
        accent: '#34d399',
        icon: Heart,
      },
    ];
  }, [activeChamp, hud.level]);

  const topPillStyle: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    padding: '2px 8px',
    borderRadius: 4,
    background: 'rgba(15, 23, 42, 0.85)',
    border: '1px solid rgba(200, 170, 110, 0.28)',
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
  };

  return (
    <div
      style={{
        height: '100%',
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: '#060a12',
        color: '#f0e6d2',
        userSelect: 'none',
        overflow: 'hidden',
        position: 'relative',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      }}
    >
      {/* ==================== TOP BROADCAST HUD BAR ==================== */}
      <div
        style={{
          height: 36,
          flexShrink: 0,
          background: 'linear-gradient(180deg, #0d1624 0%, #070c14 100%)',
          borderBottom: '1px solid rgba(200, 170, 110, 0.35)',
          padding: '0 10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          fontSize: 11.5,
          zIndex: 5,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontWeight: 800,
              color: activeChamp.accent,
              letterSpacing: 0.2,
              whiteSpace: 'nowrap',
            }}
          >
            <Swords size={14} />
            {activeChamp.name}
            <span
              style={{
                background: 'rgba(200, 170, 110, 0.18)',
                border: '1px solid rgba(200, 170, 110, 0.5)',
                color: '#fde047',
                borderRadius: 3,
                padding: '0 4px',
                fontSize: 10,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              Lv.{hud.level}
            </span>
          </span>

          <div style={topPillStyle}>
            <span style={{ color: '#38bdf8', fontWeight: 800 }}>{hud.kills}</span>
            <span style={{ color: '#64748b' }}>/</span>
            <span style={{ color: '#f87171', fontWeight: 800 }}>{hud.deaths}</span>
            <span style={{ color: '#94a3b8', fontSize: 10, marginLeft: 2 }}>K/D</span>
          </div>

          <div style={topPillStyle}>
            <Flame size={12} color="#34d399" />
            <span style={{ color: '#e2e8f0', fontWeight: 700 }}>{hud.cs}</span>
            <span style={{ color: '#94a3b8', fontSize: 10 }}>CS</span>
          </div>

          <div style={{ ...topPillStyle, borderColor: 'rgba(56, 189, 248, 0.35)' }}>
            <span style={{ color: '#f0e6d2', fontWeight: 700 }}>{formatTimer(hud.matchTime)}</span>
          </div>

          <div style={{ ...topPillStyle, borderColor: 'rgba(251, 191, 36, 0.45)' }}>
            <Coins size={12} color="#fbbf24" />
            <span style={{ color: '#fde047', fontWeight: 800 }}>{hud.gold} G</span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          {hud.phase === 'playing' && (
            <button
              type="button"
              onClick={() => {
                playCue('click');
                setShopOpen((v) => !v);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '4px 9px',
                borderRadius: 4,
                border: shopOpen ? '1px solid #fbbf24' : '1px solid rgba(200, 170, 110, 0.45)',
                background: shopOpen
                  ? 'linear-gradient(180deg, rgba(202, 138, 4, 0.42), rgba(113, 63, 18, 0.55))'
                  : 'linear-gradient(180deg, #172334, #0d1522)',
                color: '#fde047',
                fontWeight: 700,
                fontSize: 11,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              <ShoppingBag size={12} />
              Cửa Hàng [B]
            </button>
          )}

          <button
            type="button"
            onClick={openChampionSelect}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '4px 8px',
              borderRadius: 4,
              border: '1px solid rgba(148, 163, 184, 0.32)',
              background: '#0f172a',
              color: '#cbd5e1',
              fontWeight: 600,
              fontSize: 11,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            <RotateCcw size={11} />
            Đổi Tướng
          </button>
        </div>
      </div>

      {/* ==================== MAIN SUMMONER'S RIFT CANVAS ARENA ==================== */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          position: 'relative',
          overflow: 'hidden',
          background: '#071112',
        }}
      >
        <canvas
          ref={canvasRef}
          onClick={handleCanvasPointerCommand}
          onContextMenu={(e) => {
            e.preventDefault();
            handleCanvasPointerCommand(e);
          }}
          onMouseMove={handleCanvasMouseMove}
          style={{
            width: '100%',
            height: '100%',
            display: 'block',
            cursor: 'crosshair',
          }}
        />

        {/* Mobile MOBA Controls (Wild Rift / Liên Quân style — strictly Touch-only, 0 Desktop impact) */}
        {touchControlsActive && hud.phase === 'playing' && !shopOpen ? (
          <div className="esports-touch-layer" data-testid="lol-mobile-controls">
            <div className="esports-left-zone">
              <VirtualJoystick
                size="compact"
                writeGlobalBus={false}
                ariaLabel="Di chuyển tướng LoL 1v1"
                onChange={(x, y) => {
                  lolStickRef.current = { x, y };
                }}
              />
            </div>
            <div className="esports-right-cluster">
              <div className="esports-btn-row">
                <button
                  type="button"
                  className="mobile-touch-btn mobile-touch-btn--round"
                  style={{ width: 42, height: 42 }}
                  onClick={() => {
                    triggerHaptic(12);
                    castAbility('D', true);
                  }}
                >
                  <span>D</span>
                </button>
                <button
                  type="button"
                  className="mobile-touch-btn mobile-touch-btn--round"
                  style={{ width: 42, height: 42 }}
                  onClick={() => {
                    triggerHaptic(12);
                    castAbility('F', true);
                  }}
                >
                  <span>F</span>
                </button>
                <button
                  type="button"
                  className="mobile-touch-btn mobile-touch-btn--round mobile-touch-btn--amber"
                  style={{ width: 44, height: 44 }}
                  onClick={() => {
                    triggerHaptic(12);
                    setShopOpen(true);
                  }}
                >
                  <ShoppingBag size={16} />
                </button>
              </div>
              <div className="esports-btn-row" style={{ alignItems: 'flex-end' }}>
                {(['Q', 'W', 'E', 'R'] as const).map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    className={`mobile-touch-btn mobile-touch-btn--round ${slot === 'R' ? 'mobile-touch-btn--amber' : ''}`}
                    style={{ width: 46, height: 46, fontSize: '0.82rem' }}
                    onClick={() => {
                      triggerHaptic(16);
                      castAbility(slot, true);
                    }}
                  >
                    <strong>{slot}</strong>
                  </button>
                ))}
                <button
                  type="button"
                  className="mobile-touch-btn mobile-touch-btn--primary"
                  style={{ minWidth: 64, height: 64 }}
                  aria-label="Đánh thường khóa mục tiêu"
                  onClick={() => {
                    triggerHaptic(14);
                    triggerAttackMove();
                  }}
                >
                  <Sword size={22} />
                  <span>Đánh</span>
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {/* Compact Turret Status Chips (Top Left & Top Right of Arena) */}
        {hud.phase === 'playing' && (
          <div
            style={{
              position: 'absolute',
              top: 8,
              left: 10,
              right: 10,
              display: 'flex',
              justifyContent: 'space-between',
              pointerEvents: 'none',
            }}
          >
            <div
              style={{
                background: 'rgba(7, 12, 20, 0.78)',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                borderRadius: 5,
                padding: '3px 8px',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 10.5,
              }}
            >
              <Shield size={12} color="#38bdf8" />
              <span style={{ color: '#bae6fd', fontWeight: 700 }}>Trụ Xanh</span>
              <span style={{ color: '#38bdf8', fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                {hud.blueTurretHp}
              </span>
            </div>

            <div
              style={{
                background: 'rgba(7, 12, 20, 0.78)',
                border: '1px solid rgba(239, 68, 68, 0.45)',
                borderRadius: 5,
                padding: '3px 8px',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 10.5,
              }}
            >
              <span style={{ color: '#f87171', fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                {hud.redTurretHp}
              </span>
              <span style={{ color: '#fecaca', fontWeight: 700 }}>Trụ Đỏ</span>
              <Shield size={12} color="#ef4444" />
            </div>
          </div>
        )}

        {/* In-Game Announcer Ribbon */}
        {hud.phase === 'playing' && hud.announcement && (
          <div
            style={{
              position: 'absolute',
              top: 10,
              left: '50%',
              transform: 'translateX(-50%)',
              pointerEvents: 'none',
              background:
                hud.announcement.tone === 'gold'
                  ? 'linear-gradient(90deg, rgba(15,23,42,0.15) 0%, rgba(120,90,40,0.92) 20%, rgba(161,115,38,0.96) 50%, rgba(120,90,40,0.92) 80%, rgba(15,23,42,0.15) 100%)'
                  : hud.announcement.tone === 'crimson'
                    ? 'linear-gradient(90deg, rgba(15,23,42,0.15) 0%, rgba(153,27,27,0.94) 22%, rgba(185,28,28,0.96) 50%, rgba(153,27,27,0.94) 78%, rgba(15,23,42,0.15) 100%)'
                    : 'linear-gradient(90deg, rgba(15,23,42,0.15) 0%, rgba(14,116,144,0.92) 22%, rgba(8,145,178,0.95) 50%, rgba(14,116,144,0.92) 78%, rgba(15,23,42,0.15) 100%)',
              borderTop: '1px solid rgba(254, 240, 138, 0.65)',
              borderBottom: '1px solid rgba(254, 240, 138, 0.65)',
              padding: '5px 28px',
              textAlign: 'center',
              boxShadow: '0 6px 24px rgba(0,0,0,0.55)',
              maxWidth: '72%',
            }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 900, letterSpacing: 0.8, color: '#fffbeb' }}>
              {hud.announcement.text}
            </div>
            {hud.announcement.sub && (
              <div style={{ fontSize: 10.5, color: '#fef3c7', marginTop: 1 }}>{hud.announcement.sub}</div>
            )}
          </div>
        )}

        {/* Respawn Countdown Banner when Player is Dead */}
        {hud.phase === 'playing' && !hud.playerAlive && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(6, 10, 18, 0.42)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
            }}
          >
            <div
              style={{
                background: 'rgba(10, 16, 28, 0.92)',
                border: '1px solid rgba(239, 68, 68, 0.65)',
                borderRadius: 10,
                padding: '12px 22px',
                textAlign: 'center',
                boxShadow: '0 10px 30px rgba(0,0,0,0.65)',
              }}
            >
              <div style={{ fontSize: 12, color: '#fca5a5', fontWeight: 700, letterSpacing: 1 }}>
                ĐANG CHỜ HỒI SINH TẠI BỆ ĐÁ CỔ
              </div>
              <div
                style={{
                  fontSize: 28,
                  fontWeight: 900,
                  color: '#fde047',
                  fontVariantNumeric: 'tabular-nums',
                  marginTop: 2,
                }}
              >
                {Math.ceil(hud.playerRespawn)}s
              </div>
            </div>
          </div>
        )}

        {/* Collapsible Quick-Buy Item Shop Drawer */}
        {hud.phase === 'playing' && shopOpen && (
          <div
            style={{
              position: 'absolute',
              top: 8,
              right: 10,
              width: 274,
              background: 'linear-gradient(180deg, rgba(13, 21, 35, 0.97), rgba(7, 11, 20, 0.98))',
              border: '1px solid rgba(200, 170, 110, 0.65)',
              borderRadius: 8,
              padding: 10,
              boxShadow: '0 14px 36px rgba(0, 0, 0, 0.72)',
              zIndex: 12,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingBottom: 6,
                marginBottom: 8,
                borderBottom: '1px solid rgba(200, 170, 110, 0.25)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <ShoppingBag size={14} color="#fbbf24" />
                <span style={{ fontSize: 12, fontWeight: 800, color: '#f0e6d2' }}>CỬA HÀNG TRANG BỊ</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 800,
                    color: '#fde047',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {hud.gold} G
                </span>
                <button
                  type="button"
                  onClick={() => setShopOpen(false)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#94a3b8',
                    cursor: 'pointer',
                    padding: 2,
                    display: 'flex',
                  }}
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {SHOP_ITEMS.map((item) => {
                const owned = !item.consumable && hud.items.includes(item.id);
                const canAfford = hud.gold >= item.cost;
                const disabled = owned || !canAfford;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => buyShopItem(item)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '7px 9px',
                      borderRadius: 6,
                      border: owned
                        ? '1px solid rgba(52, 211, 153, 0.45)'
                        : canAfford
                          ? '1px solid rgba(200, 170, 110, 0.45)'
                          : '1px solid rgba(71, 85, 105, 0.35)',
                      background: owned
                        ? 'rgba(16, 185, 129, 0.12)'
                        : canAfford
                          ? 'rgba(30, 41, 59, 0.78)'
                          : 'rgba(15, 23, 42, 0.55)',
                      cursor: disabled ? 'not-allowed' : 'pointer',
                      opacity: disabled && !owned ? 0.58 : 1,
                      textAlign: 'left',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 800, color: owned ? '#6ee7b7' : '#f8fafc' }}>
                        {item.name}
                      </div>
                      <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 1 }}>{item.summary}</div>
                    </div>
                    <span
                      style={{
                        flexShrink: 0,
                        fontSize: 11,
                        fontWeight: 800,
                        color: owned ? '#34d399' : canAfford ? '#fde047' : '#64748b',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {owned ? 'ĐÃ CÓ' : `${item.cost} G`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ==================== CHAMPION SELECT OVERLAY ==================== */}
        {hud.phase === 'select' && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background:
                'radial-gradient(circle at 50% 35%, rgba(12, 25, 42, 0.84) 0%, rgba(5, 9, 16, 0.94) 100%)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '12px 16px',
              gap: 10,
              overflowY: 'auto',
              zIndex: 15,
            }}
          >
            <div style={{ textAlign: 'center' }}>
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: 2.2,
                  color: '#0ac8b9',
                  textTransform: 'uppercase',
                }}
              >
                LIÊN MINH HUYỀN THOẠI · SUMMONER’S RIFT MID LANE
              </div>
              <div
                style={{
                  fontSize: 18,
                  fontWeight: 900,
                  color: '#f0e6d2',
                  letterSpacing: 0.6,
                  marginTop: 1,
                }}
              >
                CHỌN TƯỚNG ĐẤU 1v1 VỚI ZED [THÁCH ĐẤU AI]
              </div>
              {personalBest.lolWins > 0 && (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    marginTop: 4,
                    padding: '2px 10px',
                    borderRadius: 999,
                    background: 'rgba(200, 170, 110, 0.14)',
                    border: '1px solid rgba(200, 170, 110, 0.42)',
                    fontSize: 10.5,
                    color: '#fde047',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  <Trophy size={11} />
                  <span>{personalBest.lolWins} Thắng</span>
                  <span>·</span>
                  <span>Kỷ lục {personalBest.lolBestScore} điểm</span>
                  <span>·</span>
                  <span>CS tốt nhất: {personalBest.lolBestCs}</span>
                </div>
              )}
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 10,
                width: '100%',
                maxWidth: 720,
              }}
            >
              {(['yasuo', 'ahri', 'ezreal'] as ChampionId[]).map((cid) => {
                const c = CHAMPIONS[cid];
                const isSel = selectedChamp === cid;
                return (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => {
                      setSelectedChamp(cid);
                      playCue('click');
                    }}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      padding: '10px 11px',
                      borderRadius: 8,
                      border: isSel ? `1.5px solid ${c.accent}` : '1px solid rgba(200, 170, 110, 0.28)',
                      background: isSel
                        ? 'linear-gradient(180deg, rgba(22, 38, 60, 0.96), rgba(10, 17, 30, 0.98))'
                        : 'linear-gradient(180deg, rgba(13, 21, 35, 0.88), rgba(8, 13, 22, 0.92))',
                      boxShadow: isSel ? `0 0 20px ${c.accent}33` : 'none',
                      cursor: 'pointer',
                      textAlign: 'left',
                      transition: 'border-color 140ms ease, transform 140ms ease',
                      transform: isSel ? 'translateY(-2px)' : 'none',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                      <ChampionCrest champId={cid} size={38} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 900, color: '#f8fafc' }}>{c.name}</div>
                        <div style={{ fontSize: 10, color: '#c8aa6e', fontWeight: 600 }}>{c.title}</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 2 }}>
                          <span style={{ fontSize: 9.5, color: '#94a3b8' }}>{c.role}</span>
                          <span
                            style={{
                              fontSize: 9,
                              fontWeight: 800,
                              color: c.difficultyColor,
                              padding: '0 4px',
                              borderRadius: 3,
                              background: 'rgba(15, 23, 42, 0.8)',
                            }}
                          >
                            {c.difficulty}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 3,
                        borderTop: '1px solid rgba(148, 163, 184, 0.16)',
                        paddingTop: 6,
                      }}
                    >
                      {(['Q', 'W', 'E', 'R'] as const).map((sk) => (
                        <div
                          key={sk}
                          style={{
                            display: 'flex',
                            alignItems: 'baseline',
                            gap: 5,
                            fontSize: 9.8,
                            lineHeight: 1.28,
                          }}
                        >
                          <span
                            style={{
                              fontWeight: 900,
                              color: c.abilities[sk].accent,
                              width: 12,
                              flexShrink: 0,
                            }}
                          >
                            {sk}
                          </span>
                          <span style={{ color: '#e2e8f0', fontWeight: 700, whiteSpace: 'nowrap' }}>
                            {c.abilities[sk].name}:
                          </span>
                          <span
                            style={{
                              color: '#94a3b8',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                            title={c.abilities[sk].shortDesc}
                          >
                            {c.abilities[sk].shortDesc}
                          </span>
                        </div>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                onClick={() => startMatch(selectedChamp)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '9px 28px',
                  borderRadius: 6,
                  border: '1.5px solid #fde047',
                  background: 'linear-gradient(180deg, #d99f2c 0%, #9a6914 100%)',
                  color: '#090d16',
                  fontSize: 13.5,
                  fontWeight: 900,
                  letterSpacing: 1.1,
                  cursor: 'pointer',
                  boxShadow: '0 6px 24px rgba(217, 159, 44, 0.42)',
                }}
              >
                <Swords size={16} />
                VÀO TRẬN ĐẤU ({CHAMPIONS[selectedChamp].name.toUpperCase()})
              </button>
              <div style={{ fontSize: 10, color: '#94a3b8', textAlign: 'center' }}>
                Click Trái/Phải: Di chuyển & Đánh · <strong style={{ color: '#e2e8f0' }}>Q W E R</strong> Kỹ
                năng · <strong style={{ color: '#fde047' }}>D</strong> Tốc Biến ·{' '}
                <strong style={{ color: '#4ade80' }}>F</strong> Hồi Máu ·{' '}
                <strong style={{ color: '#38bdf8' }}>A / Space</strong> Tự đánh ·{' '}
                <strong style={{ color: '#fbbf24' }}>B</strong> Cửa hàng
              </div>
            </div>
          </div>
        )}

        {/* ==================== VICTORY / DEFEAT SCORECARD OVERLAY ==================== */}
        {(hud.phase === 'victory' || hud.phase === 'defeat') && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(5, 9, 16, 0.88)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 16,
              overflowY: 'auto',
              zIndex: 16,
            }}
          >
            <div
              style={{
                width: '100%',
                maxWidth: 480,
                background: 'linear-gradient(180deg, #111c2e 0%, #080d17 100%)',
                border:
                  hud.phase === 'victory' ? '1.5px solid #c8aa6e' : '1.5px solid rgba(239, 68, 68, 0.75)',
                borderRadius: 12,
                padding: '16px 20px',
                boxShadow: '0 20px 50px rgba(0, 0, 0, 0.78)',
                textAlign: 'center',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
                <Trophy size={26} color={hud.phase === 'victory' ? '#fde047' : '#f87171'} />
                <div>
                  <div
                    style={{
                      fontSize: 22,
                      fontWeight: 900,
                      letterSpacing: 1.5,
                      color: hud.phase === 'victory' ? '#fde047' : '#f87171',
                    }}
                  >
                    {hud.phase === 'victory' ? 'CHIẾN THẮNG!' : 'THẤT BẠI!'}
                  </div>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>
                    {activeChamp.name} · Đường Giữa 1v1 Pro · {formatTimer(hud.matchTime)}
                  </div>
                </div>
                <div
                  style={{
                    marginLeft: 6,
                    width: 40,
                    height: 40,
                    borderRadius: 8,
                    background:
                      hud.finalRank === 'S'
                        ? 'linear-gradient(135deg, #fde047, #ca8a04)'
                        : hud.finalRank === 'A'
                          ? 'linear-gradient(135deg, #38bdf8, #0284c7)'
                          : 'linear-gradient(135deg, #94a3b8, #475569)',
                    color: '#090d16',
                    fontWeight: 900,
                    fontSize: 22,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 4px 16px rgba(0,0,0,0.45)',
                  }}
                >
                  {hud.finalRank}
                </div>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: 8,
                  marginTop: 14,
                  marginBottom: 14,
                }}
              >
                {[
                  { label: 'K / D', value: `${hud.kills} / ${hud.deaths}`, color: '#38bdf8' },
                  { label: 'Lính (CS)', value: String(hud.cs), color: '#34d399' },
                  { label: 'Tổng Vàng', value: `${hud.gold} G`, color: '#fde047' },
                  { label: 'Sát Thương', value: hud.damageDealt.toLocaleString('vi-VN'), color: '#fb923c' },
                  { label: 'Thời Gian', value: formatTimer(hud.matchTime), color: '#e2e8f0' },
                  { label: 'Điểm Hạng', value: String(hud.finalScore), color: '#f0e6d2' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    style={{
                      background: 'rgba(15, 23, 42, 0.85)',
                      border: '1px solid rgba(200, 170, 110, 0.25)',
                      borderRadius: 6,
                      padding: '7px 6px',
                    }}
                  >
                    <div style={{ fontSize: 9.5, color: '#94a3b8', textTransform: 'uppercase' }}>
                      {stat.label}
                    </div>
                    <div
                      style={{
                        fontSize: 14.5,
                        fontWeight: 900,
                        color: stat.color,
                        fontVariantNumeric: 'tabular-nums',
                        marginTop: 2,
                      }}
                    >
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => startMatch(hud.champId)}
                  style={{
                    padding: '8px 20px',
                    borderRadius: 6,
                    border: '1px solid #fde047',
                    background: 'linear-gradient(180deg, #d99f2c, #9a6914)',
                    color: '#090d16',
                    fontWeight: 900,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  ĐẤU LẠI NGAY
                </button>
                <button
                  type="button"
                  onClick={openChampionSelect}
                  style={{
                    padding: '8px 16px',
                    borderRadius: 6,
                    border: '1px solid rgba(200, 170, 110, 0.48)',
                    background: '#0f172a',
                    color: '#f0e6d2',
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  ĐỔI TƯỚNG KHÁC
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ==================== BOTTOM HEXTECH LOL ACTION BAR ==================== */}
      <div
        style={{
          height: 86,
          flexShrink: 0,
          background: 'linear-gradient(180deg, #0d1624 0%, #070b12 100%)',
          borderTop: '1.5px solid rgba(200, 170, 110, 0.45)',
          padding: '6px 10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          zIndex: 5,
        }}
      >
        {/* LEFT: Portrait Crest, Level, Compact Stats & Owned Items */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 168 }}>
          <div style={{ position: 'relative' }}>
            <ChampionCrest champId={hud.champId} size={46} />
            <div
              style={{
                position: 'absolute',
                right: -3,
                bottom: -2,
                width: 19,
                height: 19,
                borderRadius: 999,
                background: '#090e17',
                border: '1.5px solid #c8aa6e',
                color: '#fde047',
                fontSize: 10,
                fontWeight: 900,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {hud.level}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, auto)',
                gap: '1px 10px',
                fontSize: 10,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span style={{ color: '#fb923c', fontWeight: 700 }}>AD {hud.ad}</span>
              <span style={{ color: '#38bdf8', fontWeight: 700 }}>AS {hud.attackSpeed}</span>
              <span style={{ color: '#fde047', fontWeight: 700 }}>CRIT {hud.critChance}%</span>
              <span style={{ color: '#94a3b8', fontWeight: 700 }}>MS {hud.moveSpeed}</span>
            </div>

            {/* 4 Owned Item Slots */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {[0, 1, 2, 3].map((slotIdx) => {
                const itemId = hud.items[slotIdx];
                const item = SHOP_ITEMS.find((entry) => entry.id === itemId);
                return (
                  <div
                    key={slotIdx}
                    title={item ? `${item.name}: ${item.summary}` : 'Ô trang bị trống (Nhấn B mở cửa hàng)'}
                    style={{
                      width: 24,
                      height: 22,
                      borderRadius: 4,
                      background: item ? 'rgba(200, 170, 110, 0.16)' : 'rgba(15, 23, 42, 0.85)',
                      border: item ? `1px solid ${item.accent}` : '1px solid rgba(100, 116, 139, 0.3)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 9,
                      fontWeight: 900,
                      color: item ? item.accent : '#475569',
                    }}
                  >
                    {item ? (item.id === 'doran' ? 'KD' : item.id === 'greaves' ? 'GC' : 'VC') : '·'}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* CENTER: 6 Ability Buttons (Q W E R | D F) + Detailed HP & Mana/Flow Bars */}
        <div
          style={{
            flex: 1,
            maxWidth: 420,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 5,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {abilityButtons.map((btn, idx) => {
              const Icon = btn.icon;
              const cd = hud.cooldowns[btn.slot];
              const maxCd = hud.maxCooldowns[btn.slot];
              const onCd = cd > 0.05;
              const pct = onCd ? clamp((cd / Math.max(0.1, maxCd)) * 100, 0, 100) : 0;
              const isSummoner = btn.slot === 'D' || btn.slot === 'F';
              const yasuoTornadoReady = hud.champId === 'yasuo' && btn.slot === 'Q' && hud.qStacks >= 2;
              const ahriRecastReady = hud.champId === 'ahri' && btn.slot === 'R' && hud.ahriRCharges > 0;

              return (
                <div key={btn.slot} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {idx === 4 && (
                    <div
                      style={{
                        width: 1,
                        height: 30,
                        background: 'rgba(200, 170, 110, 0.3)',
                        margin: '0 1px',
                      }}
                    />
                  )}
                  <button
                    type="button"
                    title={`${btn.slot} - ${btn.name}: ${btn.desc}`}
                    onClick={() => castAbility(btn.slot, true)}
                    style={{
                      position: 'relative',
                      width: isSummoner ? 38 : 44,
                      height: isSummoner ? 38 : 42,
                      borderRadius: 6,
                      border:
                        yasuoTornadoReady || ahriRecastReady
                          ? '1.5px solid #38bdf8'
                          : onCd
                            ? '1px solid rgba(71, 85, 105, 0.65)'
                            : `1.5px solid ${btn.accent}aa`,
                      background: onCd
                        ? '#0b111d'
                        : `linear-gradient(180deg, ${btn.accent}2e 0%, #0f172a 100%)`,
                      boxShadow: yasuoTornadoReady
                        ? '0 0 12px rgba(56, 189, 248, 0.7)'
                        : ahriRecastReady
                          ? '0 0 12px rgba(168, 85, 247, 0.7)'
                          : 'none',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: hud.phase === 'playing' ? 'pointer' : 'default',
                      overflow: 'hidden',
                      padding: 0,
                    }}
                  >
                    <Icon size={isSummoner ? 15 : 17} color={onCd ? '#475569' : btn.accent} />

                    {/* Keycap badge */}
                    <span
                      style={{
                        position: 'absolute',
                        left: 2,
                        bottom: 1,
                        fontSize: 9,
                        fontWeight: 900,
                        color: '#f8fafc',
                        background: 'rgba(2, 6, 23, 0.82)',
                        padding: '0 3px',
                        borderRadius: 2,
                        lineHeight: 1.25,
                      }}
                    >
                      {btn.slot}
                    </span>

                    {/* Yasuo Q Stack Glowing Dots */}
                    {hud.champId === 'yasuo' && btn.slot === 'Q' && (
                      <div
                        style={{
                          position: 'absolute',
                          top: 2,
                          right: 3,
                          display: 'flex',
                          gap: 2,
                        }}
                      >
                        {[1, 2].map((s) => (
                          <span
                            key={s}
                            style={{
                              width: 5,
                              height: 5,
                              borderRadius: 999,
                              background: hud.qStacks >= s ? '#38bdf8' : 'rgba(148, 163, 184, 0.35)',
                              boxShadow: hud.qStacks >= s ? '0 0 5px #38bdf8' : 'none',
                            }}
                          />
                        ))}
                      </div>
                    )}

                    {/* Ahri R Remaining Charges Badge */}
                    {ahriRecastReady && (
                      <span
                        style={{
                          position: 'absolute',
                          top: 1,
                          right: 3,
                          fontSize: 9,
                          fontWeight: 900,
                          color: '#e879f9',
                        }}
                      >
                        ×{hud.ahriRCharges}
                      </span>
                    )}

                    {/* Cooldown Dark Sweep Overlay */}
                    {onCd && (
                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          background: `linear-gradient(0deg, rgba(2, 6, 23, 0.85) ${pct}%, rgba(2, 6, 23, 0.35) ${pct}%)`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 12.5,
                          fontWeight: 900,
                          color: '#f8fafc',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {cd >= 10 ? Math.ceil(cd) : cd.toFixed(1)}
                      </div>
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Detailed HP & Mana/Flow Bars */}
          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 3 }}>
            <div
              style={{
                position: 'relative',
                height: 13,
                borderRadius: 3,
                background: '#080e17',
                border: '1px solid rgba(52, 211, 153, 0.45)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${clamp((hud.hp / Math.max(1, hud.maxHp)) * 100, 0, 100)}%`,
                  background: 'linear-gradient(90deg, #16a34a 0%, #4ade80 100%)',
                  transition: 'width 90ms linear',
                }}
              />
              <span
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 9.5,
                  fontWeight: 800,
                  color: '#ffffff',
                  textShadow: '0 1px 2px rgba(0,0,0,0.9)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {hud.hp} / {hud.maxHp}
                {hud.shield > 0 ? ` (+${hud.shield})` : ''}
              </span>
            </div>

            <div
              style={{
                position: 'relative',
                height: 11,
                borderRadius: 3,
                background: '#080e17',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${clamp((hud.mana / Math.max(1, hud.maxMana)) * 100, 0, 100)}%`,
                  background: activeChamp.usesFlow
                    ? 'linear-gradient(90deg, #0ea5e9 0%, #7dd3fc 100%)'
                    : 'linear-gradient(90deg, #0284c7 0%, #38bdf8 100%)',
                  transition: 'width 90ms linear',
                }}
              />
              <span
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 8.5,
                  fontWeight: 800,
                  color: '#ffffff',
                  textShadow: '0 1px 2px rgba(0, 0, 0, 0.95)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {activeChamp.resourceName}: {hud.mana} / {hud.maxMana}
              </span>
            </div>
          </div>
        </div>

        {/* RIGHT: Live Interactive Mini-Map (116x68) */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            gap: 2,
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: MINIMAP_W + 4,
              height: MINIMAP_H + 4,
              padding: 1,
              borderRadius: 5,
              border: '1.5px solid rgba(200, 170, 110, 0.65)',
              background: '#05080f',
              boxShadow: 'inset 0 0 10px rgba(0,0,0,0.75)',
            }}
          >
            <canvas
              ref={minimapRef}
              onClick={handleMinimapClick}
              title="Bản Đồ Nhỏ — Click để di chuyển nhanh"
              style={{
                width: MINIMAP_W,
                height: MINIMAP_H,
                display: 'block',
                borderRadius: 3,
                cursor: 'pointer',
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
