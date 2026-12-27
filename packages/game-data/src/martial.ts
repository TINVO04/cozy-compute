import { getCaveWeapon, type CaveWeapon } from './cave.js';
import type { ArtSkill } from './arts.js';
import type { Rarity } from './items.js';
import type { Rect } from './map.js';
import { isWalkable } from './movement.js';

export const MARTIAL_WIDTH = 960;
export const MARTIAL_HEIGHT = 720;
export const MARTIAL_SPAWN = { x: 480, y: 628 };
export const MARTIAL_MASTER = { x: 168, y: 300 };
export const MARTIAL_DUMMY = { x: 784, y: 360 };
export const MARTIAL_RING = { x: 480, y: 360, radius: 196 };
export const MARTIAL_DOOR = { x: 1398, y: 558 };
export const MARTIAL_DASH_DISTANCE = 132;
export const MARTIAL_DASH_MS = 240;
export const MARTIAL_BLOCKERS: Rect[] = [
  { x: 0, y: 0, w: 960, h: 112 },
  { x: 0, y: 0, w: 40, h: 720 },
  { x: 920, y: 0, w: 40, h: 720 },
  { x: 0, y: 688, w: 960, h: 32 },
  { x: 140, y: 268, w: 56, h: 20 },
  { x: 772, y: 328, w: 24, h: 20 },
  { x: 92, y: 432, w: 98, h: 24 },
  { x: 786, y: 432, w: 98, h: 24 },
  { x: 102, y: 500, w: 100, h: 28 },
  { x: 774, y: 500, w: 100, h: 28 },
];
/**
 * The techniques of the dojo. `damage` is counted in seconds of plain blows with the weapon in hand, so that every weapon
 * has as much of them, and `energy` is the inner energy it takes in the cave, so that nobody throws them without a
 * thought. `duel` is what they do in the ring, where whoever stands across has to see them coming (`tell`).
 */
export const MARTIAL_SKILLS = [
  {
    id: 'slash',
    name: 'Trảm phong',
    description: 'Đòn thường trên võ đài, chém hình quạt phía trước.',
    range: 86,
    damage: 0.6,
    duel: 1,
    energy: 0,
    cooldown: 650,
    windup: 120,
    tell: 180,
    color: 0xffdd91,
  },
  {
    id: 'wave',
    name: 'Kiếm khí',
    description: 'Lao tới kẻ gần nhất, chém mọi thứ trên đường lướt.',
    range: 210,
    damage: 1.7,
    duel: 1.4,
    energy: 18,
    cooldown: 5000,
    windup: 90,
    tell: 420,
    color: 0x86efdc,
  },
  {
    id: 'spin',
    name: 'Liên hoa kiếm',
    description: 'Sáu phi kiếm xoay quanh người, chém và đẩy lùi kẻ vây quanh.',
    range: 124,
    damage: 1.6,
    duel: 1.25,
    energy: 18,
    cooldown: 6000,
    windup: 140,
    tell: 420,
    color: 0xf5a1c8,
  },
  {
    id: 'guard',
    name: 'Kim chung tráo',
    description: 'Trong 1,6 giây chịu ít hơn 75% sát thương. Đỡ trúng đòn thì phản chấn kẻ đứng gần.',
    range: 0,
    damage: 0,
    duel: 0,
    energy: 15,
    cooldown: 8000,
    windup: 0,
    tell: 0,
    color: 0xf9d477,
  },
  {
    id: 'bolt',
    name: 'Tam kiếm quyết',
    description: 'Ba phi kiếm bay thẳng tới kẻ gần nhất, xuyên qua cả hàng.',
    range: 320,
    damage: 2,
    duel: 1.3,
    energy: 22,
    cooldown: 6500,
    windup: 160,
    tell: 460,
    color: 0x8ccfff,
  },
  {
    id: 'rain',
    name: 'Vạn kiếm trận',
    description: 'Mưa kiếm rơi xuống chỗ địch đông nhất gần đó.',
    range: 280,
    damage: 3.2,
    duel: 1.8,
    energy: 36,
    cooldown: 13_000,
    windup: 480,
    tell: 850,
    color: 0xc3a3ff,
  },
  {
    id: 'step',
    name: 'Ảnh bộ',
    description: 'Lướt một đoạn, không ai chạm được. Bóng để lại phía sau phát nổ.',
    range: 0,
    damage: 0,
    duel: 0,
    energy: 12,
    cooldown: 6000,
    windup: 0,
    tell: 100,
    color: 0x9fe9eb,
  },
  {
    id: 'heal',
    name: 'Hồi nguyên',
    description: 'Tụ khí hồi 28 máu.',
    range: 0,
    damage: 0,
    duel: 0,
    energy: 30,
    cooldown: 20_000,
    windup: 300,
    tell: 700,
    color: 0xa5ecb0,
  },
] as const;
export type MartialSkillId = (typeof MARTIAL_SKILLS)[number]['id'];
export interface MartialFighter {
  sid: string;
  userId: string;
  name: string;
  weapon: CaveWeapon;
  /** The four techniques they fight with. */
  set: ArtSkill[];
  hp: number;
  cooldowns: Partial<Record<MartialSkillId, number>>;
  guardUntil: number;
}
export interface MartialMatch {
  id: string;
  a: string;
  b: string;
  startsAt: number;
  endsAt: number;
}
export interface MartialInvite {
  from: string;
  to: string;
  expiresAt: number;
}
export interface MartialRank {
  userId: string;
  name: string;
  rating: number;
  wins: number;
}
export interface MartialSnapshot {
  now: number;
  fighters: MartialFighter[];
  match: MartialMatch | null;
  invites: MartialInvite[];
  rankings: MartialRank[];
  result: string;
}
export interface MartialEffect {
  skill: MartialSkillId;
  phase: 'windup' | 'cast' | 'hit' | 'dash';
  sid?: string;
  sessionId?: string;
  targetSid?: string;
  duration?: number;
  endX?: number;
  endY?: number;
  x: number;
  y: number;
  angle: number;
  amount?: number;
  /** How far ahead a rain of swords comes down. */
  far?: number;
}

/** Sweep in small steps so a dash can never cross scenery or the tournament boundary. */
export function martialDashEnd(origin: { x: number; y: number }, angle: number, inRing: boolean) {
  let end = { ...origin };
  for (let distance = 2; distance <= MARTIAL_DASH_DISTANCE; distance += 2) {
    const x = origin.x + Math.cos(angle) * distance,
      y = origin.y + Math.sin(angle) * distance;
    if (x < 50 || x > MARTIAL_WIDTH - 50 || y < 118 || y > 684 || !isWalkable(x, y, MARTIAL_BLOCKERS)) break;
    if (inRing && Math.hypot(x - MARTIAL_RING.x, y - MARTIAL_RING.y) > MARTIAL_RING.radius) break;
    end = { x, y };
  }
  return end;
}

export function martialDashHits(
  from: { x: number; y: number },
  to: { x: number; y: number },
  target: { x: number; y: number },
) {
  const dx = to.x - from.x,
    dy = to.y - from.y;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq
    ? Math.max(0, Math.min(1, ((target.x - from.x) * dx + (target.y - from.y) * dy) / lengthSq))
    : 0;
  return Math.hypot(target.x - from.x - t * dx, target.y - from.y - t * dy) <= 30;
}
/** In the ring a rare weapon is only a little better than a common one, whatever its kind. */
const DUEL_DAMAGE: Record<Rarity, number> = {
  common: 12,
  rare: 16,
  epic: 20,
  legendary: 23,
  defiant: 26,
  sovereign: 28,
  divine: 30,
  eternal: 32,
};
export function martialDamage(weapon: CaveWeapon, skill: MartialSkillId, guarded: boolean) {
  const base = DUEL_DAMAGE[getCaveWeapon(weapon).rarity];
  const move = MARTIAL_SKILLS.find((s) => s.id === skill)!;
  return Math.max(0, Math.round(base * move.duel * (guarded ? 0.25 : 1)));
}
/** How far around its middle a rain of swords comes down. */
export const RAIN_RADIUS = 84;
/** Half as wide as the way of the flying swords. */
const BOLT_HALF = 34;
const turned = (angle: number, from: number) => Math.atan2(Math.sin(angle - from), Math.cos(angle - from));

export function martialHits(
  skill: MartialSkillId,
  origin: { x: number; y: number },
  target: { x: number; y: number },
  angle: number,
  far = 116,
) {
  const move = MARTIAL_SKILLS.find((s) => s.id === skill)!;
  const dx = target.x - origin.x,
    dy = target.y - origin.y;
  const distance = Math.hypot(dx, dy);
  if (skill === 'heal' || skill === 'step' || skill === 'guard') return false;
  if (skill === 'rain')
    return Math.hypot(dx - Math.cos(angle) * far, dy - Math.sin(angle) * far) <= RAIN_RADIUS;
  if (distance > move.range) return false;
  if (skill === 'spin' || distance < 18) return true;
  const off = turned(Math.atan2(dy, dx), angle);
  if (skill === 'bolt') return Math.cos(off) > 0 && Math.abs(Math.sin(off)) * distance <= BOLT_HALF;
  return Math.abs(off) <= (skill === 'wave' ? 0.28 : 1.05);
}

/** Whom a technique goes for: whoever is nearest, those one looks at before those behind one's back. */
export function martialAim<T extends { x: number; y: number }>(
  origin: { x: number; y: number },
  facing: number,
  targets: readonly T[],
  range: number,
): T | null {
  let best: T | null = null;
  let least = Infinity;
  for (const t of targets) {
    const far = Math.hypot(t.x - origin.x, t.y - origin.y);
    if (far > range) continue;
    const behind = Math.abs(turned(Math.atan2(t.y - origin.y, t.x - origin.x), facing)) > Math.PI / 2;
    const cost = far * (behind ? 1.7 : 1);
    if (cost < least) [best, least] = [t, cost];
  }
  return best;
}
