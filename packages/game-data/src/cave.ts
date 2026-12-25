import type { Rect } from './map.js';
import type { MartialSkillId } from './martial.js';
import { isWalkable } from './movement.js';
import { SWORDS, type Rarity } from './items.js';
import type { SwordAct } from './sword-styles.js';

export const CAVE_WIDTH = 1280;
export const CAVE_HEIGHT = 800;
export const CAVE_SPAWN = { x: 204, y: 416 };
export const CAVE_EXIT = { x: 96, y: 416 };
export const CAVE_SHOP = { x: 500, y: 344 };
/** The tent of strange things, between the forge and the gate. */
export const CAVE_MYSTIC = { x: 812, y: 344 };
export const CAVE_GATE = { x: 1096, y: 344 };
export const CAVE_STAIRS = { x: 1124, y: 416 };
export const CAVE_MAX_FLOOR = 18;
export const CAVE_BASE_MAX_HP = 100;

/** Single source of truth for Cave interactive trigger distances shared by server & client. */
export const CAVE_INTERACT_RADIUS = {
  exit: 56,
  gate: 128,
  shop: 150,
  mystic: 96,
  stairs: 92,
  shrine: 88,
  chest: 88,
  ore: 76,
} as const;

/** Outer 2.5D cavern walls shared by all cave floors (playable interior: x 64..1216, y 96..728). */
export const CAVE_BLOCKERS: Rect[] = [
  { x: 0, y: 0, w: CAVE_WIDTH, h: 96 },
  { x: 0, y: 728, w: CAVE_WIDTH, h: 72 },
  { x: 0, y: 0, w: 64, h: CAVE_HEIGHT },
  { x: 1216, y: 0, w: 64, h: CAVE_HEIGHT },
];

export const CAVE_CHECKPOINTS = [1, 4, 7, 10, 13, 16] as const;
export type CaveCheckpointFloor = (typeof CAVE_CHECKPOINTS)[number];

export type CaveWeaponPassiveKind =
  | 'none'
  | 'armor_break'
  | 'mana_siphon'
  | 'bleed'
  | 'burn'
  | 'frost_slow'
  | 'shock'
  | 'stagger'
  | 'drain'
  | 'guard'
  | 'starburst'
  | 'far_shot';

export interface CaveWeaponConfig {
  /** What the account remembers; the six swords go by their short names. */
  id: string;
  swordItemId: string;
  name: string;
  damage: number;
  price: number;
  color: number;
  rarity: Rarity;
  critChance: number;
  passiveKind: CaveWeaponPassiveKind;
  passiveLabel: string;
}

/** Name, price and damage come from the item itself, so shop and cave can never disagree. */
const arm = (
  id: string,
  critChance: number,
  passiveKind: CaveWeaponPassiveKind,
  passiveLabel: string,
): CaveWeaponConfig => {
  const { name, damage, coinPrice, rarity, sprite } = SWORDS[id]!;
  return {
    id,
    swordItemId: id,
    name,
    damage,
    price: coinPrice,
    color: parseInt(sprite.split('#')[1]!, 16),
    rarity,
    critChance,
    passiveKind,
    passiveLabel,
  };
};

export const CAVE_WEAPONS: readonly CaveWeaponConfig[] = [
  {
    id: 'training',
    swordItemId: 'sword_training',
    name: 'Kiếm Tập Sự',
    damage: 12,
    price: 0,
    color: 0xd9bea2,
    rarity: 'common',
    critChance: 0.08,
    passiveKind: 'none',
    passiveLabel: 'Kiếm gỗ trúc cơ bản, cân bằng cho tầng đầu.',
  },
  {
    id: 'iron',
    swordItemId: 'sword_iron',
    name: 'Kiếm Sắt Rèn',
    damage: 22,
    price: 180,
    color: 0xc3dfed,
    rarity: 'rare',
    critChance: 0.12,
    passiveKind: 'armor_break',
    passiveLabel: 'Phá Giáp: +15% sát thương lên Tinh Anh & Boss.',
  },
  {
    id: 'crystal',
    swordItemId: 'sword_crystal',
    name: 'Huyền Tinh Kiếm',
    damage: 36,
    price: 650,
    color: 0x8af5de,
    rarity: 'epic',
    critChance: 0.16,
    passiveKind: 'mana_siphon',
    passiveLabel: 'Hấp Linh: Hồi +6 Nội lực mỗi đòn đánh trúng.',
  },
  {
    id: 'ancient',
    swordItemId: 'sword_ancient',
    name: 'Cổ Kiếm Trảm Long',
    damage: 55,
    price: 2800,
    color: 0xf59e0b,
    rarity: 'legendary',
    critChance: 0.22,
    passiveKind: 'bleed',
    passiveLabel: 'Trảm Huyết: Gây chảy máu 20% sát thương trong 3 giây.',
  },
  {
    id: 'flame',
    swordItemId: 'sword_flame',
    name: 'Xích Hỏa Thần Kiếm',
    damage: 75,
    price: 8500,
    color: 0xef4444,
    rarity: 'defiant',
    critChance: 0.26,
    passiveKind: 'burn',
    passiveLabel: 'Thiêu Đốt: Bùng hỏa diệm gây thêm 25% sát thương lan.',
  },
  {
    id: 'frost',
    swordItemId: 'sword_frost',
    name: 'Hàn Băng Thần Kiếm',
    damage: 90,
    price: 12000,
    color: 0x38bdf8,
    rarity: 'sovereign',
    critChance: 0.3,
    passiveKind: 'frost_slow',
    passiveLabel: 'Hàn Băng: Làm chậm quái 35% (2.5s) & +20% sát thương Chí Mạng.',
  },
  arm('spear_iron', 0.12, 'armor_break', 'Phá Giáp: +15% sát thương lên Tinh Anh & Boss.'),
  arm('spear_dragon', 0.24, 'shock', 'Lôi Truyền: Sét nhảy sang 2 quái gần đó, 30% sát thương.'),
  arm('axe_mountain', 0.14, 'stagger', 'Chấn Động: Đòn mạnh làm quái thường choáng 0,7 giây.'),
  arm('axe_quake', 0.24, 'stagger', 'Chấn Động: Đòn mạnh làm quái thường choáng 0,7 giây.'),
  arm('twin_swallow', 0.26, 'bleed', 'Trảm Huyết: Gây chảy máu 20% sát thương trong 3 giây.'),
  arm('twin_moon', 0.32, 'drain', 'Nguyệt Thực: Hồi máu bằng 5% sát thương gây ra.'),
  arm('shield_bronze', 0.1, 'guard', 'Khiên Chắn: Giảm 15% sát thương phải nhận.'),
  arm('shield_turtle', 0.18, 'guard', 'Mai Thần: Giảm 25% sát thương phải nhận.'),
  arm('staff_spirit', 0.14, 'mana_siphon', 'Hấp Linh: Hồi +6 Nội lực mỗi đòn đánh trúng.'),
  arm('staff_star', 0.24, 'starburst', 'Tinh Bạo: Đòn trúng nổ lan 30% sát thương ra xung quanh.'),
  arm('bow_hunter', 0.16, 'far_shot', 'Viễn Xạ: Mục tiêu cách xa trên 160 bước nhận thêm 20% sát thương.'),
  arm('bow_light', 0.28, 'far_shot', 'Viễn Xạ: Mục tiêu cách xa trên 160 bước nhận thêm 20% sát thương.'),
];
/** How much less it hurts behind a shield. */
export const caveGuardShare = (id: CaveWeapon): number =>
  id === 'shield_turtle' ? 0.25 : getCaveWeapon(id).passiveKind === 'guard' ? 0.15 : 0;
/** The six swords form a ladder: whoever holds one may take up those below it. Other weapons are bought one by one. */
export const CAVE_SWORD_LADDER = 6;

export type CaveWeapon = string;
export type CaveWeaponId = CaveWeapon;

export function getCaveWeapon(id: CaveWeapon): CaveWeaponConfig {
  return CAVE_WEAPONS.find((w) => w.id === id) ?? CAVE_WEAPONS[0]!;
}

export const CAVE_RESOURCES = [
  { id: 'stone', name: 'Đá Thô', price: 3, color: 0xa6b3ca, rarity: 'common' as Rarity },
  { id: 'iron', name: 'Quặng Sắt', price: 9, color: 0xe3ad7d, rarity: 'common' as Rarity },
  { id: 'crystal', name: 'Tinh Thể Lam', price: 24, color: 0x7eeed5, rarity: 'rare' as Rarity },
  { id: 'obsidian', name: 'Hắc Diện Thạch', price: 42, color: 0xf97316, rarity: 'epic' as Rarity },
  { id: 'void_shard', name: 'Mảnh Hư Không', price: 78, color: 0xc084fc, rarity: 'legendary' as Rarity },
] as const;

export type CaveResource = (typeof CAVE_RESOURCES)[number]['id'];

export function emptyCaveResources(): Record<CaveResource, number> {
  return { stone: 0, iron: 0, crystal: 0, obsidian: 0, void_shard: 0 };
}

export const CAVE_POTION = {
  id: 'potion',
  name: 'Bình Huyết Ngọc',
  description: 'Hồi ngay 45 Máu trong chiến đấu (phím H).',
  price: 45,
  healAmount: 45,
  maxStack: 10,
  cooldownMs: 4000,
  starterCount: 2,
} as const;

export const CAVE_DODGE = {
  distance: 112,
  durationMs: 200,
  invulnMs: 320,
  cooldownMs: 1550,
  energyCost: 0,
} as const;

export const CAVE_COMBO = {
  windowMs: 3600,
  maxCount: 50,
  critMultiplier: 1.65,
  tiers: [
    { minHits: 0, multiplier: 1.0, critBonus: 0, label: '' },
    { minHits: 3, multiplier: 1.1, critBonus: 0.04, label: 'Liên Kích!' },
    { minHits: 6, multiplier: 1.2, critBonus: 0.08, label: 'Sắc Bén!' },
    { minHits: 10, multiplier: 1.35, critBonus: 0.14, label: 'Cuồng Phong!' },
    { minHits: 16, multiplier: 1.5, critBonus: 0.2, label: 'TUYỆT KỸ!' },
  ],
} as const;

export interface CaveComboState {
  count: number;
  multiplier: number;
  label: string;
  expiresAt: number;
}

export function caveComboTier(count: number) {
  let active: (typeof CAVE_COMBO.tiers)[number] = CAVE_COMBO.tiers[0];
  for (const tier of CAVE_COMBO.tiers) {
    if (count >= tier.minHits) active = tier;
  }
  return active;
}

export type CaveBlessingId =
  'lifesteal' | 'swift_dodge' | 'crit_fury' | 'quartz_armor' | 'mana_storm' | 'double_miner';

export interface CaveBlessing {
  id: CaveBlessingId;
  name: string;
  shortLabel: string;
  description: string;
  icon: string;
  color: string;
  colorHex: number;
  stats: {
    lifestealRatio?: number;
    dodgeCooldownMult?: number;
    moveSpeedMult?: number;
    critChanceBonus?: number;
    critMultBonus?: number;
    maxHpBonus?: number;
    damageReduction?: number;
    energyRegenMult?: number;
    skillCooldownMult?: number;
    oreLootMultiplier?: number;
  };
}

export const CAVE_BLESSINGS: readonly CaveBlessing[] = [
  {
    id: 'lifesteal',
    name: 'Huyết Ngọc Hấp Tinh',
    shortLabel: 'Hút máu',
    description: 'Hồi máu bằng 14% sát thương gây ra mỗi đòn đánh trúng (tối thiểu 2 HP).',
    icon: '🩸',
    color: '#fb7185',
    colorHex: 0xfb7185,
    stats: { lifestealRatio: 0.14 },
  },
  {
    id: 'swift_dodge',
    name: 'Thần Tốc Ảnh Bộ',
    shortLabel: 'Thần tốc né',
    description: 'Giảm 35% hồi chiêu Lướt Né và tăng 15% tốc độ di chuyển trong hang.',
    icon: '💨',
    color: '#38bdf8',
    colorHex: 0x38bdf8,
    stats: { dodgeCooldownMult: 0.65, moveSpeedMult: 1.15 },
  },
  {
    id: 'crit_fury',
    name: 'Cuồng Nộ Chí Mạng',
    shortLabel: 'Chí mạng',
    description: 'Tăng +20% tỷ lệ Chí Mạng và +25% sát thương đòn Chí Mạng.',
    icon: '⚡',
    color: '#f59e0b',
    colorHex: 0xf59e0b,
    stats: { critChanceBonus: 0.2, critMultBonus: 0.25 },
  },
  {
    id: 'quartz_armor',
    name: 'Giáp Thạch Anh',
    shortLabel: 'Giáp thạch anh',
    description: 'Tăng +30 Máu tối đa và giảm 20% sát thương nhận từ quái & bẫy.',
    icon: '🛡️',
    color: '#5eead4',
    colorHex: 0x5eead4,
    stats: { maxHpBonus: 30, damageReduction: 0.2 },
  },
  {
    id: 'mana_storm',
    name: 'Bão Nội Lực',
    shortLabel: 'Bão nội lực',
    description: 'Tăng 80% tốc độ hồi Nội lực và giảm 22% hồi chiêu kỹ năng Võ Đường.',
    icon: '🌀',
    color: '#a78bfa',
    colorHex: 0xa78bfa,
    stats: { energyRegenMult: 1.8, skillCooldownMult: 0.78 },
  },
  {
    id: 'double_miner',
    name: 'Thợ Mỏ Hoàng Kim',
    shortLabel: 'x2 Quặng',
    description: 'Nhân đôi (×2) toàn bộ tài nguyên thu được khi đào mỏ quặng và mở Rương tầng.',
    icon: '⛏️',
    color: '#facc15',
    colorHex: 0xfacc15,
    stats: { oreLootMultiplier: 2 },
  },
] as const;

export function getCaveBlessing(id: CaveBlessingId): CaveBlessing | undefined {
  return CAVE_BLESSINGS.find((b) => b.id === id);
}

/** Deterministic or randomized selection of up to `count` unowned blessings for a floor shrine. */
export function rollCaveBlessingChoices(
  active: readonly CaveBlessingId[],
  seed?: number,
  count = 3,
): CaveBlessingId[] {
  const pool = CAVE_BLESSINGS.map((b) => b.id).filter((id) => !active.includes(id));
  if (pool.length <= count) return pool;
  const remaining = [...pool];
  let state = (seed ?? Math.floor(Math.random() * 0x7fffffff)) >>> 0;
  const nextRand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  const picked: CaveBlessingId[] = [];
  while (picked.length < count && remaining.length > 0) {
    const idx = Math.floor(nextRand() * remaining.length);
    picked.push(remaining.splice(idx, 1)[0]!);
  }
  return picked;
}

export type CaveEnemyKind =
  'slime' | 'bat' | 'scorpion' | 'serpent' | 'golem' | 'colossus' | 'mimic' | 'wraith' | 'hound';

export type CaveAttackKind =
  | 'melee'
  | 'cone_slam'
  | 'radial_burst'
  | 'poison_spray'
  | 'meteor'
  | 'laser'
  | 'dash_strike'
  | 'orb_fan'
  | 'ring_nova'
  | 'cross_laser';

export type CaveBossVariant = 'amber' | 'frost' | 'magma' | 'void';
export type CaveEliteAffix = 'swift' | 'volatile' | 'shielded' | 'blink';
export type CaveEnemyAiState = 'idle' | 'move' | 'windup' | 'attack' | 'recover' | 'blink';

export interface CaveProjectile {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  color: number;
  kind: 'venom' | 'shadow' | 'frost' | 'magma' | 'void';
  expiresAt: number;
}

export interface CaveDifficultyTier {
  tier: number;
  label: string;
  color: number;
}

export const CAVE_DIFFICULTY_TIERS: readonly CaveDifficultyTier[] = [
  { tier: 1, label: 'Cấp 1 · Nhập Môn', color: 0x5eead4 },
  { tier: 2, label: 'Cấp 2 · Trung Cấp', color: 0xf59e0b },
  { tier: 3, label: 'Cấp 3 · Khá Khó', color: 0x4ade80 },
  { tier: 4, label: 'Cấp 4 · Khó', color: 0x38bdf8 },
  { tier: 5, label: 'Cấp 5 · Rất Khó', color: 0xf97316 },
  { tier: 6, label: 'Cấp 6 · Cực Khó', color: 0xc084fc },
] as const;

export function caveDifficultyTierForFloor(floor: number): CaveDifficultyTier {
  if (floor <= 0) return CAVE_DIFFICULTY_TIERS[0]!;
  const idx = Math.max(0, Math.min(CAVE_DIFFICULTY_TIERS.length - 1, Math.floor((floor - 1) / 3)));
  return CAVE_DIFFICULTY_TIERS[idx]!;
}

export type CaveBiomeId =
  'moss_sapphire' | 'amber_mine' | 'glowing_fungus' | 'crystal_frost' | 'ancient_forge' | 'void_sanctum';

export interface CaveBiomeConfig {
  id: CaveBiomeId;
  index: number;
  name: string;
  subtitle: string;
  floorStart: number;
  floorEnd: number;
  checkpointFloor: CaveCheckpointFloor;
  bossFloor: number | null;
  bossName: string | null;
  recommendedWeapon: CaveWeapon;
  featuredEnemies: readonly CaveEnemyKind[];
  primaryResource: CaveResource;
  palette: {
    floor: string;
    floorAlt: string;
    rock: string;
    rockShadow: string;
    accent: string;
    accentHex: number;
    ambient: string;
    hazard: string;
    fog: string;
    badgeBg: string;
    badgeText: string;
  };
  particleKind: 'dust' | 'amber_spark' | 'spore' | 'snow' | 'ember' | 'void_mote';
}

export const CAVE_BIOMES: readonly CaveBiomeConfig[] = [
  {
    id: 'moss_sapphire',
    index: 1,
    name: 'Hang Rêu Lam Ngọc',
    subtitle: 'Hành lang đá rêu phong lấp lánh tinh thể lam ngọc.',
    floorStart: 1,
    floorEnd: 3,
    checkpointFloor: 1,
    bossFloor: null,
    bossName: null,
    recommendedWeapon: 'training',
    featuredEnemies: ['slime', 'bat', 'hound', 'mimic'],
    primaryResource: 'stone',
    palette: {
      floor: '#364947',
      floorAlt: '#2e3f3d',
      rock: '#5c7470',
      rockShadow: '#233032',
      accent: '#5eead4',
      accentHex: 0x5eead4,
      ambient: '#1a2b2e',
      hazard: '#34d399',
      fog: '#0c191d',
      badgeBg: '#134e4a',
      badgeText: '#99f6e4',
    },
    particleKind: 'dust',
  },
  {
    id: 'amber_mine',
    index: 2,
    name: 'Hầm Mỏ Hổ Phách',
    subtitle: 'Đường ray mỏ cổ rực sáng nhựa hổ phách và bọ cạp đá.',
    floorStart: 4,
    floorEnd: 6,
    checkpointFloor: 4,
    bossFloor: 5,
    bossName: 'Cự Thạch Hộ Mỏ Cổ',
    recommendedWeapon: 'iron',
    featuredEnemies: ['scorpion', 'bat', 'mimic', 'golem'],
    primaryResource: 'iron',
    palette: {
      floor: '#4b3e33',
      floorAlt: '#3e332a',
      rock: '#7c634d',
      rockShadow: '#2f231b',
      accent: '#f59e0b',
      accentHex: 0xf59e0b,
      ambient: '#261b12',
      hazard: '#fbbf24',
      fog: '#1c140d',
      badgeBg: '#78350f',
      badgeText: '#fde68a',
    },
    particleKind: 'amber_spark',
  },
  {
    id: 'glowing_fungus',
    index: 3,
    name: 'Rừng Nấm Dạ Quang',
    subtitle: 'Rừng nấm phát sáng huyền ảo ẩn chứa bào tử độc và mãng xà.',
    floorStart: 7,
    floorEnd: 9,
    checkpointFloor: 7,
    bossFloor: null,
    bossName: null,
    recommendedWeapon: 'crystal',
    featuredEnemies: ['serpent', 'scorpion', 'wraith', 'mimic'],
    primaryResource: 'crystal',
    palette: {
      floor: '#293d3f',
      floorAlt: '#213136',
      rock: '#47666b',
      rockShadow: '#162328',
      accent: '#4ade80',
      accentHex: 0x4ade80,
      ambient: '#102424',
      hazard: '#84cc16',
      fog: '#0a1a1c',
      badgeBg: '#14532d',
      badgeText: '#bbf7d0',
    },
    particleKind: 'spore',
  },
  {
    id: 'crystal_frost',
    index: 4,
    name: 'Động Băng Huyền Tinh',
    subtitle: 'Hang băng vĩnh cửu kết tinh hàn thạch và oán linh lạnh giá.',
    floorStart: 10,
    floorEnd: 12,
    checkpointFloor: 10,
    bossFloor: 10,
    bossName: 'Băng Đế Huyền Tinh',
    recommendedWeapon: 'ancient',
    featuredEnemies: ['wraith', 'hound', 'serpent', 'golem'],
    primaryResource: 'crystal',
    palette: {
      floor: '#2c4154',
      floorAlt: '#243647',
      rock: '#537694',
      rockShadow: '#192736',
      accent: '#38bdf8',
      accentHex: 0x38bdf8,
      ambient: '#102030',
      hazard: '#7dd3fc',
      fog: '#0a1524',
      badgeBg: '#0c4a6e',
      badgeText: '#bae6fd',
    },
    particleKind: 'snow',
  },
  {
    id: 'ancient_forge',
    index: 5,
    name: 'Lò Rèn Dung Nham Cổ',
    subtitle: 'Lò rèn cổ đại sôi sục nham thạch và hắc diện thạch rực lửa.',
    floorStart: 13,
    floorEnd: 15,
    checkpointFloor: 13,
    bossFloor: 15,
    bossName: 'Hỏa Ngục Thần Tượng',
    recommendedWeapon: 'flame',
    featuredEnemies: ['hound', 'golem', 'serpent', 'mimic'],
    primaryResource: 'obsidian',
    palette: {
      floor: '#412b28',
      floorAlt: '#352220',
      rock: '#754942',
      rockShadow: '#261412',
      accent: '#f97316',
      accentHex: 0xf97316,
      ambient: '#29120e',
      hazard: '#ef4444',
      fog: '#1e0b09',
      badgeBg: '#7c2d12',
      badgeText: '#fed7aa',
    },
    particleKind: 'ember',
  },
  {
    id: 'void_sanctum',
    index: 6,
    name: 'Thánh Địa Hư Không',
    subtitle: 'Đền thờ tận cùng không gian nơi Chúa Tể Hư Không ngự trị.',
    floorStart: 16,
    floorEnd: 18,
    checkpointFloor: 16,
    bossFloor: 18,
    bossName: 'Chúa Tể Hư Không Cổ Đại',
    recommendedWeapon: 'frost',
    featuredEnemies: ['wraith', 'golem', 'colossus', 'hound'],
    primaryResource: 'void_shard',
    palette: {
      floor: '#221b33',
      floorAlt: '#1b152a',
      rock: '#47396b',
      rockShadow: '#130e20',
      accent: '#c084fc',
      accentHex: 0xc084fc,
      ambient: '#150d26',
      hazard: '#e879f9',
      fog: '#0c0818',
      badgeBg: '#4c1d95',
      badgeText: '#e9d5ff',
    },
    particleKind: 'void_mote',
  },
] as const;

export const CAVE_CAMP_THEME = {
  name: 'Trạm Cửa Hang Ngọc',
  subtitle: 'Doanh trại thám hiểm · Lò rèn 6 Thần Kiếm & Cổng Dịch Chuyển 6 Vùng',
  floor: '#6d7a5b',
  floorAlt: '#5f6c4f',
  rock: '#767d75',
  rockShadow: '#3c4542',
  accent: '#ffca78',
  accentHex: 0xffca78,
} as const;

export function caveBiomeForFloor(floor: number): CaveBiomeConfig {
  if (floor <= 0) return CAVE_BIOMES[0]!;
  const found = CAVE_BIOMES.find((b) => floor >= b.floorStart && floor <= b.floorEnd);
  return found ?? CAVE_BIOMES[CAVE_BIOMES.length - 1]!;
}

export function caveFloorTitle(floor: number): string {
  if (floor <= 0) return CAVE_CAMP_THEME.name;
  const biome = caveBiomeForFloor(floor);
  if (biome.bossFloor === floor && biome.bossName) {
    return `${biome.name} · Tầng ${floor} (${floor === 18 ? 'BOSS CUỐI' : 'MINI-BOSS'})`;
  }
  return `${biome.name} · Tầng ${floor}`;
}

export function unlockedCaveCheckpoints(highestFloor: number): CaveCheckpointFloor[] {
  const safeHighest = Math.max(0, Math.min(CAVE_MAX_FLOOR, Math.floor(highestFloor)));
  return CAVE_CHECKPOINTS.filter((cp) => cp === 1 || cp <= safeHighest + 1);
}

export function canSelectCaveFloor(targetFloor: number, highestFloor: number): boolean {
  if (!Number.isInteger(targetFloor) || targetFloor < 1 || targetFloor > CAVE_MAX_FLOOR) return false;
  const safeHighest = Math.max(0, Math.min(CAVE_MAX_FLOOR, Math.floor(highestFloor)));
  return targetFloor === 1 || targetFloor <= safeHighest + 1;
}

export type CaveObstacleKind =
  | 'pillar'
  | 'crystal_spire'
  | 'lava_pit'
  | 'mushroom_trunk'
  | 'forge_building'
  | 'mystic_tent'
  | 'campfire'
  | 'gate_arch'
  | 'void_obelisk';

export interface CaveObstacle {
  id: string;
  kind: CaveObstacleKind;
  /** Exact 2.5D base footprint collider (1:1 entry inside layout.blockers). */
  rect: Rect;
  visualHeight?: number;
}

export type CaveHazardKind = 'healing_spring' | 'lava_pool' | 'poison_spore' | 'frost_patch' | 'void_rift';

export interface CaveHazard {
  id: string;
  kind: CaveHazardKind;
  x: number;
  y: number;
  radius: number;
  damagePerTick: number;
  healPerTick: number;
  slowFactor?: number;
  tickMs: number;
  label: string;
  expiresAt?: number;
}

export interface CaveTorch {
  x: number;
  y: number;
  color: number;
  radius: number;
}

export type CaveDecorKind =
  | 'rail'
  | 'crystal_cluster'
  | 'mushroom_cluster'
  | 'moss_patch'
  | 'ice_shard'
  | 'magma_crack'
  | 'void_rune_ring'
  | 'crystal_bridge'
  | 'puddle'
  | 'crate'
  | 'barrel'
  | 'bench'
  | 'minecart';

export interface CaveDecorProp {
  kind: CaveDecorKind;
  x: number;
  y: number;
  w?: number;
  h?: number;
  scale?: number;
  color?: number;
}

export interface CaveFloorLayout {
  floor: number;
  isCamp: boolean;
  width: number;
  height: number;
  title: string;
  biome: CaveBiomeConfig;
  /** Perimeter walls + interior obstacle footprints (single source of truth for movement & collision). */
  blockers: Rect[];
  obstacles: CaveObstacle[];
  hazards: CaveHazard[];
  chestPos: { x: number; y: number } | null;
  shrinePos: { x: number; y: number } | null;
  torches: CaveTorch[];
  decorProps: CaveDecorProp[];
  spawn: { x: number; y: number };
  exitPos: { x: number; y: number };
}

export interface CaveChest {
  id: string;
  x: number;
  y: number;
  tier: 'wooden' | 'silver' | 'gold' | 'void';
  unlocked: boolean;
  opened: boolean;
  rewardResource: CaveResource;
  rewardQuantity: number;
  bonusPotion?: boolean;
}

export interface CaveAccount {
  weapon: CaveWeapon;
  resources: Record<CaveResource, number>;
  coin: number;
  potions: number;
  highestFloor: number;
  /** Which weapons may be taken up without paying. */
  arms?: CaveWeapon[];
}

export interface CaveEnemy {
  id: string;
  kind: CaveEnemyKind;
  name?: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  nextAttack: number;
  windup: number;
  windupDuration?: number;
  attackKind?: CaveAttackKind;
  targetX?: number;
  targetY?: number;
  aimAngle?: number;
  speed?: number;
  damage?: number;
  enraged?: boolean;
  isBoss?: boolean;
  isElite?: boolean;
  bossVariant?: CaveBossVariant;
  affix?: CaveEliteAffix;
  aiState?: CaveEnemyAiState;
  attackAnimUntil?: number;
  recoverUntil?: number;
  skillLabel?: string;
  phase?: number;
  maxPhases?: number;
  statusSlowUntil?: number;
  statusBurnUntil?: number;
  statusBleedUntil?: number;
}

export interface CaveOre {
  id: string;
  resource: CaveResource;
  x: number;
  y: number;
  hp: number;
}

export interface CaveBossSummary {
  id: string;
  name: string;
  kind: CaveEnemyKind;
  bossVariant?: CaveBossVariant;
  skillLabel?: string;
  hp: number;
  maxHp: number;
  phase: number;
  maxPhases: number;
  enraged: boolean;
  title: string;
}

export interface CaveSnapshot {
  combat?: {
    now: number;
    learned: MartialSkillId[];
    energy: number;
    cooldowns: Partial<Record<MartialSkillId, number>>;
    casting: MartialSkillId | null;
    guardUntil: number;
  };
  floor: number;
  hp: number;
  maxHp: number;
  account: CaveAccount;
  enemies: CaveEnemy[];
  ores: CaveOre[];
  cleared: boolean;
  clearedToday?: boolean;
  dailyDateKey?: string;
  clearedFloorsToday?: number[];
  biome: CaveBiomeConfig;
  layout: CaveFloorLayout;
  chest: CaveChest | null;
  shrineChoices: CaveBlessingId[] | null;
  activeBlessings: CaveBlessingId[];
  combo: CaveComboState;
  comboStep?: 1 | 2 | 3;
  dodgeCooldownUntil: number;
  dodgeInvulnUntil?: number;
  potionCooldownUntil: number;
  hazards: CaveHazard[];
  projectiles?: CaveProjectile[];
  difficultyTier?: CaveDifficultyTier;
  boss: CaveBossSummary | null;
}

export type CaveState = CaveSnapshot;

export type CaveEffectKind =
  | 'slash'
  | 'hit'
  | 'crit'
  | 'hurt'
  | 'defeat'
  | 'loot'
  | 'mine'
  | 'portal'
  | 'cone_slam'
  | 'radial_burst'
  | 'poison_spray'
  | 'meteor'
  | 'laser'
  | 'dodge'
  | 'chest_open'
  | 'blessing'
  | 'potion'
  | 'boss_phase'
  | 'hazard_tick'
  | 'counter'
  | 'decoy_burst'
  | 'enemy_blink'
  | 'dash_strike'
  | 'ring_nova'
  | 'cross_laser'
  | 'orb_fan'
  | 'volatile_burst'
  | 'shock'
  | 'starburst';

export interface CaveEffect {
  kind: CaveEffectKind;
  x: number;
  y: number;
  targetX?: number;
  targetY?: number;
  angle?: number;
  amount?: number;
  label?: string;
  color?: number;
  /** Whom a blow of the sword hit. */
  struck?: string[];
  /** Something was let fly: how fast, in dots a second, and how far it gets. */
  shot?: { speed: number; far: number; heavy: boolean };
  comboStep?: 1 | 2 | 3;
  weaponId?: CaveWeapon;
  isMonster?: boolean;
  enemyKind?: CaveEnemyKind;
  radius?: number;
  damage?: number;
  fromX?: number;
  fromY?: number;
  toX?: number;
  toY?: number;
  innerRadius?: number;
  outerRadius?: number;
  variant?: CaveBossVariant;
  length?: number;
  halfWidth?: number;
  count?: number;
  projKind?: CaveProjectile['kind'];
}

export type CaveActionMessage =
  | { action: 'attack'; act?: SwordAct; dir?: number }
  | { action: 'interact' }
  | { action: 'retreat' }
  | { action: 'exit_town' }
  | { action: 'refresh' }
  | { action: 'dodge'; dx?: number; dy?: number }
  | { action: 'potion'; requestId?: string }
  | { action: 'cast'; skill: MartialSkillId }
  | { action: 'choose_blessing'; blessing: CaveBlessingId }
  | { action: 'select_floor'; floor: number }
  | { action: 'buy'; item: CaveWeapon; requestId: string }
  | { action: 'buy_potion'; quantity?: number; requestId: string }
  | { action: 'sell'; requestId: string };

export type CaveTransactionAction =
  'load' | 'buy' | 'sell' | 'loot' | 'buy_potion' | 'use_potion' | 'progress';

/** Returns date key (YYYY-MM-DD) in Asia/Ho_Chi_Minh (UTC+7) timezone. */
export function getBienHoaDateKey(timestamp = Date.now()): string {
  const d = new Date(timestamp + 7 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

/** Returns the complete spatial layout, 2.5D obstacle footprints, hazards, torches and POI positions for Floor 0..18. */
export function caveFloorLayout(floor: number): CaveFloorLayout {
  if (!Number.isInteger(floor) || floor < 0 || floor > CAVE_MAX_FLOOR) {
    throw new Error('Tầng hang không hợp lệ.');
  }

  const biome = caveBiomeForFloor(floor);

  if (floor === 0) {
    const obstacles: CaveObstacle[] = [
      { id: 'forge', kind: 'forge_building', rect: { x: 356, y: 196, w: 288, h: 92 }, visualHeight: 112 },
      { id: 'mystic', kind: 'mystic_tent', rect: { x: 746, y: 226, w: 132, h: 62 }, visualHeight: 96 },
      { id: 'campfire', kind: 'campfire', rect: { x: 584, y: 556, w: 56, h: 36 }, visualHeight: 28 },
      { id: 'gate_arch', kind: 'gate_arch', rect: { x: 1016, y: 204, w: 160, h: 74 }, visualHeight: 108 },
    ];
    return {
      floor: 0,
      isCamp: true,
      width: CAVE_WIDTH,
      height: CAVE_HEIGHT,
      title: CAVE_CAMP_THEME.name,
      biome,
      blockers: [...CAVE_BLOCKERS, ...obstacles.map((o) => o.rect)],
      obstacles,
      hazards: [
        {
          id: 'camp-spring',
          kind: 'healing_spring',
          x: 248,
          y: 596,
          radius: 56,
          damagePerTick: 0,
          healPerTick: 12,
          tickMs: 1000,
          label: 'Suối Tinh Thể Cửa Hang',
        },
      ],
      chestPos: null,
      shrinePos: null,
      torches: [
        { x: 344, y: 264, color: 0xffc46b, radius: 110 },
        { x: 612, y: 568, color: 0xff9a3c, radius: 130 },
        { x: 1004, y: 312, color: 0x5eead4, radius: 105 },
        { x: 1172, y: 312, color: 0x5eead4, radius: 105 },
      ],
      decorProps: [
        { kind: 'crate', x: 316, y: 298 },
        { kind: 'barrel', x: 676, y: 294 },
        { kind: 'barrel', x: 702, y: 306 },
        { kind: 'bench', x: 470, y: 574 },
        { kind: 'minecart', x: 874, y: 552 },
        { kind: 'crystal_cluster', x: 960, y: 318, scale: 1.2, color: 0x5eead4 },
        { kind: 'crystal_cluster', x: 256, y: 544, scale: 1.0, color: 0x7eeed5 },
      ],
      spawn: { ...CAVE_SPAWN },
      exitPos: { ...CAVE_GATE },
    };
  }

  const obstacles: CaveObstacle[] = [];
  const hazards: CaveHazard[] = [];
  const decorProps: CaveDecorProp[] = [];
  const chestPos = { x: 964, y: 192 };
  const shrinePos = { x: 964, y: 632 };

  const torches: CaveTorch[] = [
    { x: 224, y: 96, color: biome.palette.accentHex, radius: 115 },
    { x: 640, y: 96, color: biome.palette.accentHex, radius: 120 },
    { x: 1056, y: 96, color: biome.palette.accentHex, radius: 115 },
    { x: 224, y: 716, color: biome.palette.accentHex, radius: 110 },
    { x: 640, y: 716, color: biome.palette.accentHex, radius: 115 },
    { x: 1056, y: 716, color: biome.palette.accentHex, radius: 110 },
  ];

  // Biome 1: Hang Rêu Lam Ngọc (Floors 1-3)
  if (floor === 1) {
    obstacles.push(
      { id: 'p1', kind: 'pillar', rect: { x: 396, y: 236, w: 64, h: 40 }, visualHeight: 74 },
      { id: 'p2', kind: 'pillar', rect: { x: 396, y: 540, w: 64, h: 40 }, visualHeight: 74 },
      { id: 'p3', kind: 'crystal_spire', rect: { x: 744, y: 394, w: 64, h: 42 }, visualHeight: 84 },
    );
    decorProps.push(
      { kind: 'rail', x: 140, y: 416, w: 940, h: 52 },
      { kind: 'moss_patch', x: 320, y: 310, scale: 1.2 },
      { kind: 'moss_patch', x: 650, y: 530, scale: 1.3 },
      { kind: 'crystal_cluster', x: 776, y: 368, color: 0x5eead4 },
    );
  } else if (floor === 2) {
    obstacles.push(
      { id: 'p1', kind: 'pillar', rect: { x: 360, y: 224, w: 64, h: 40 }, visualHeight: 74 },
      { id: 'p2', kind: 'pillar', rect: { x: 360, y: 552, w: 64, h: 40 }, visualHeight: 74 },
      { id: 'p3', kind: 'crystal_spire', rect: { x: 684, y: 260, w: 64, h: 40 }, visualHeight: 80 },
      { id: 'p4', kind: 'crystal_spire', rect: { x: 684, y: 516, w: 64, h: 40 }, visualHeight: 80 },
    );
    hazards.push({
      id: 'h-spring-2',
      kind: 'healing_spring',
      x: 224,
      y: 596,
      radius: 48,
      damagePerTick: 0,
      healPerTick: 6,
      tickMs: 1400,
      label: 'Suối Lam Ngọc',
    });
    decorProps.push(
      { kind: 'moss_patch', x: 520, y: 390, scale: 1.5 },
      { kind: 'puddle', x: 490, y: 260, scale: 1.1 },
      { kind: 'crystal_cluster', x: 860, y: 310, color: 0x5eead4 },
    );
  } else if (floor === 3) {
    obstacles.push(
      { id: 'p1', kind: 'crystal_spire', rect: { x: 452, y: 244, w: 64, h: 42 }, visualHeight: 86 },
      { id: 'p2', kind: 'crystal_spire', rect: { x: 452, y: 528, w: 64, h: 42 }, visualHeight: 86 },
      { id: 'p3', kind: 'pillar', rect: { x: 760, y: 244, w: 64, h: 42 }, visualHeight: 76 },
      { id: 'p4', kind: 'pillar', rect: { x: 760, y: 528, w: 64, h: 42 }, visualHeight: 76 },
    );
    hazards.push({
      id: 'h-spring-3',
      kind: 'healing_spring',
      x: 224,
      y: 232,
      radius: 46,
      damagePerTick: 0,
      healPerTick: 6,
      tickMs: 1400,
      label: 'Suối Lam Ngọc',
    });
    decorProps.push(
      { kind: 'rail', x: 140, y: 416, w: 940, h: 52 },
      { kind: 'moss_patch', x: 616, y: 408, scale: 1.6 },
    );
  }
  // Biome 2: Hầm Mỏ Hổ Phách (Floors 4-6, Mini-Boss T5)
  else if (floor === 4) {
    obstacles.push(
      { id: 'm1', kind: 'pillar', rect: { x: 356, y: 232, w: 68, h: 42 }, visualHeight: 78 },
      { id: 'm2', kind: 'pillar', rect: { x: 644, y: 232, w: 68, h: 42 }, visualHeight: 78 },
      { id: 'm3', kind: 'pillar', rect: { x: 356, y: 544, w: 68, h: 42 }, visualHeight: 78 },
      { id: 'm4', kind: 'pillar', rect: { x: 644, y: 544, w: 68, h: 42 }, visualHeight: 78 },
    );
    hazards.push({
      id: 'h-amber-4',
      kind: 'poison_spore',
      x: 524,
      y: 572,
      radius: 50,
      damagePerTick: 4,
      healPerTick: 0,
      tickMs: 1300,
      label: 'Khí Mỏ Độc',
    });
    decorProps.push(
      { kind: 'rail', x: 150, y: 416, w: 920, h: 56 },
      { kind: 'minecart', x: 528, y: 232 },
      { kind: 'crate', x: 280, y: 244 },
    );
  } else if (floor === 5) {
    // Mini-Boss Arena: Cự Thạch Hộ Mỏ Cổ
    obstacles.push(
      { id: 'b5-1', kind: 'pillar', rect: { x: 320, y: 204, w: 68, h: 44 }, visualHeight: 88 },
      { id: 'b5-2', kind: 'pillar', rect: { x: 320, y: 572, w: 68, h: 44 }, visualHeight: 88 },
      { id: 'b5-3', kind: 'pillar', rect: { x: 820, y: 204, w: 68, h: 44 }, visualHeight: 88 },
      { id: 'b5-4', kind: 'pillar', rect: { x: 820, y: 572, w: 68, h: 44 }, visualHeight: 88 },
    );
    hazards.push({
      id: 'h-spring-5',
      kind: 'healing_spring',
      x: 216,
      y: 588,
      radius: 46,
      damagePerTick: 0,
      healPerTick: 7,
      tickMs: 1400,
      label: 'Suối Khoáng Hổ Phách',
    });
    decorProps.push(
      { kind: 'void_rune_ring', x: 604, y: 408, w: 280, h: 170, color: 0xf59e0b },
      { kind: 'crystal_cluster', x: 354, y: 196, color: 0xfbbf24 },
      { kind: 'crystal_cluster', x: 854, y: 196, color: 0xfbbf24 },
    );
  } else if (floor === 6) {
    obstacles.push(
      { id: 'm6-c', kind: 'crystal_spire', rect: { x: 566, y: 388, w: 76, h: 48 }, visualHeight: 92 },
      { id: 'm6-1', kind: 'pillar', rect: { x: 340, y: 224, w: 64, h: 40 }, visualHeight: 78 },
      { id: 'm6-2', kind: 'pillar', rect: { x: 784, y: 552, w: 64, h: 40 }, visualHeight: 78 },
    );
    hazards.push({
      id: 'h-amber-6',
      kind: 'poison_spore',
      x: 788,
      y: 268,
      radius: 52,
      damagePerTick: 5,
      healPerTick: 0,
      tickMs: 1300,
      label: 'Khí Mỏ Độc',
    });
    decorProps.push(
      { kind: 'rail', x: 150, y: 280, w: 860, h: 44 },
      { kind: 'barrel', x: 300, y: 560 },
      { kind: 'crystal_cluster', x: 604, y: 374, color: 0xf59e0b },
    );
  }
  // Biome 3: Rừng Nấm Dạ Quang (Floors 7-9)
  else if (floor === 7) {
    obstacles.push(
      { id: 'f7-1', kind: 'mushroom_trunk', rect: { x: 348, y: 228, w: 56, h: 36 }, visualHeight: 94 },
      { id: 'f7-2', kind: 'mushroom_trunk', rect: { x: 580, y: 392, w: 56, h: 36 }, visualHeight: 98 },
      { id: 'f7-3', kind: 'mushroom_trunk', rect: { x: 348, y: 552, w: 56, h: 36 }, visualHeight: 94 },
      { id: 'f7-4', kind: 'mushroom_trunk', rect: { x: 760, y: 260, w: 56, h: 36 }, visualHeight: 94 },
    );
    hazards.push(
      {
        id: 'h-spore-7a',
        kind: 'poison_spore',
        x: 520,
        y: 244,
        radius: 54,
        damagePerTick: 5,
        healPerTick: 0,
        tickMs: 1200,
        label: 'Bào Tử Độc',
      },
      {
        id: 'h-spore-7b',
        kind: 'poison_spore',
        x: 744,
        y: 556,
        radius: 54,
        damagePerTick: 5,
        healPerTick: 0,
        tickMs: 1200,
        label: 'Bào Tử Độc',
      },
    );
    decorProps.push(
      { kind: 'mushroom_cluster', x: 260, y: 300, color: 0x4ade80 },
      { kind: 'mushroom_cluster', x: 824, y: 460, color: 0x2dd4bf },
      { kind: 'puddle', x: 640, y: 520, scale: 1.3 },
    );
  } else if (floor === 8) {
    obstacles.push(
      { id: 'f8-1', kind: 'mushroom_trunk', rect: { x: 376, y: 204, w: 56, h: 36 }, visualHeight: 96 },
      { id: 'f8-2', kind: 'mushroom_trunk', rect: { x: 376, y: 576, w: 56, h: 36 }, visualHeight: 96 },
      { id: 'f8-3', kind: 'mushroom_trunk', rect: { x: 616, y: 280, w: 56, h: 36 }, visualHeight: 96 },
      { id: 'f8-4', kind: 'mushroom_trunk', rect: { x: 616, y: 500, w: 56, h: 36 }, visualHeight: 96 },
      { id: 'f8-5', kind: 'mushroom_trunk', rect: { x: 808, y: 396, w: 56, h: 36 }, visualHeight: 96 },
    );
    hazards.push(
      {
        id: 'h-spore-8',
        kind: 'poison_spore',
        x: 504,
        y: 408,
        radius: 54,
        damagePerTick: 5,
        healPerTick: 0,
        tickMs: 1200,
        label: 'Bào Tử Độc',
      },
      {
        id: 'h-spring-8',
        kind: 'healing_spring',
        x: 224,
        y: 596,
        radius: 46,
        damagePerTick: 0,
        healPerTick: 7,
        tickMs: 1400,
        label: 'Suối Linh Nấm',
      },
    );
    decorProps.push(
      { kind: 'mushroom_cluster', x: 524, y: 214, color: 0x4ade80 },
      { kind: 'mushroom_cluster', x: 760, y: 590, color: 0x34d399 },
    );
  } else if (floor === 9) {
    obstacles.push(
      { id: 'f9-1', kind: 'mushroom_trunk', rect: { x: 420, y: 220, w: 56, h: 36 }, visualHeight: 96 },
      { id: 'f9-2', kind: 'mushroom_trunk', rect: { x: 740, y: 220, w: 56, h: 36 }, visualHeight: 96 },
      { id: 'f9-3', kind: 'mushroom_trunk', rect: { x: 420, y: 560, w: 56, h: 36 }, visualHeight: 96 },
      { id: 'f9-4', kind: 'mushroom_trunk', rect: { x: 740, y: 560, w: 56, h: 36 }, visualHeight: 96 },
    );
    hazards.push(
      {
        id: 'h-spore-9a',
        kind: 'poison_spore',
        x: 604,
        y: 254,
        radius: 56,
        damagePerTick: 6,
        healPerTick: 0,
        tickMs: 1200,
        label: 'Bào Tử Độc',
      },
      {
        id: 'h-spore-9b',
        kind: 'poison_spore',
        x: 604,
        y: 562,
        radius: 56,
        damagePerTick: 6,
        healPerTick: 0,
        tickMs: 1200,
        label: 'Bào Tử Độc',
      },
    );
    decorProps.push(
      { kind: 'mushroom_cluster', x: 300, y: 410, color: 0x4ade80 },
      { kind: 'puddle', x: 604, y: 408, scale: 1.5 },
    );
  }
  // Biome 4: Động Băng Huyền Tinh (Floors 10-12, Mini-Boss T10)
  else if (floor === 10) {
    // Mini-Boss Arena: Băng Đế Huyền Tinh
    obstacles.push(
      { id: 'b10-1', kind: 'crystal_spire', rect: { x: 324, y: 204, w: 68, h: 44 }, visualHeight: 96 },
      { id: 'b10-2', kind: 'crystal_spire', rect: { x: 324, y: 572, w: 68, h: 44 }, visualHeight: 96 },
      { id: 'b10-3', kind: 'crystal_spire', rect: { x: 812, y: 204, w: 68, h: 44 }, visualHeight: 96 },
      { id: 'b10-4', kind: 'crystal_spire', rect: { x: 812, y: 572, w: 68, h: 44 }, visualHeight: 96 },
    );
    hazards.push(
      {
        id: 'h-frost-10',
        kind: 'frost_patch',
        x: 604,
        y: 248,
        radius: 58,
        damagePerTick: 4,
        healPerTick: 0,
        slowFactor: 0.72,
        tickMs: 1300,
        label: 'Sàn Băng Giá',
      },
      {
        id: 'h-spring-10',
        kind: 'healing_spring',
        x: 216,
        y: 596,
        radius: 46,
        damagePerTick: 0,
        healPerTick: 8,
        tickMs: 1400,
        label: 'Suối Ấm Băng Tâm',
      },
    );
    decorProps.push(
      { kind: 'void_rune_ring', x: 604, y: 408, w: 290, h: 176, color: 0x38bdf8 },
      { kind: 'ice_shard', x: 460, y: 580, scale: 1.2 },
      { kind: 'ice_shard', x: 740, y: 580, scale: 1.2 },
    );
  } else if (floor === 11) {
    // Crystal Bridge choke with wide 160px central span + upper & lower flank lanes!
    obstacles.push(
      { id: 'i11-top', kind: 'crystal_spire', rect: { x: 488, y: 224, w: 184, h: 88 }, visualHeight: 88 },
      { id: 'i11-bot', kind: 'crystal_spire', rect: { x: 488, y: 512, w: 184, h: 88 }, visualHeight: 88 },
    );
    hazards.push(
      {
        id: 'h-frost-11a',
        kind: 'frost_patch',
        x: 344,
        y: 412,
        radius: 56,
        damagePerTick: 4,
        healPerTick: 0,
        slowFactor: 0.72,
        tickMs: 1300,
        label: 'Sàn Băng Giá',
      },
      {
        id: 'h-frost-11b',
        kind: 'frost_patch',
        x: 804,
        y: 412,
        radius: 56,
        damagePerTick: 4,
        healPerTick: 0,
        slowFactor: 0.72,
        tickMs: 1300,
        label: 'Sàn Băng Giá',
      },
    );
    decorProps.push(
      { kind: 'crystal_bridge', x: 464, y: 332, w: 232, h: 160, color: 0x7dd3fc },
      { kind: 'ice_shard', x: 280, y: 260, scale: 1.1 },
      { kind: 'ice_shard', x: 840, y: 560, scale: 1.1 },
    );
  } else if (floor === 12) {
    obstacles.push(
      { id: 'i12-1', kind: 'crystal_spire', rect: { x: 360, y: 240, w: 64, h: 42 }, visualHeight: 92 },
      { id: 'i12-2', kind: 'crystal_spire', rect: { x: 600, y: 196, w: 64, h: 42 }, visualHeight: 92 },
      { id: 'i12-3', kind: 'crystal_spire', rect: { x: 600, y: 580, w: 64, h: 42 }, visualHeight: 92 },
      { id: 'i12-4', kind: 'crystal_spire', rect: { x: 800, y: 396, w: 64, h: 42 }, visualHeight: 92 },
    );
    hazards.push(
      {
        id: 'h-frost-12a',
        kind: 'frost_patch',
        x: 492,
        y: 344,
        radius: 58,
        damagePerTick: 5,
        healPerTick: 0,
        slowFactor: 0.7,
        tickMs: 1300,
        label: 'Sàn Băng Giá',
      },
      {
        id: 'h-frost-12b',
        kind: 'frost_patch',
        x: 684,
        y: 484,
        radius: 58,
        damagePerTick: 5,
        healPerTick: 0,
        slowFactor: 0.7,
        tickMs: 1300,
        label: 'Sàn Băng Giá',
      },
    );
    decorProps.push(
      { kind: 'ice_shard', x: 460, y: 560, scale: 1.3 },
      { kind: 'crystal_cluster', x: 832, y: 382, color: 0x38bdf8 },
    );
  }
  // Biome 5: Lò Rèn Dung Nham Cổ (Floors 13-15, Mini-Boss T15)
  else if (floor === 13) {
    obstacles.push(
      { id: 'l13-1', kind: 'lava_pit', rect: { x: 440, y: 208, w: 152, h: 92 }, visualHeight: 16 },
      { id: 'l13-2', kind: 'lava_pit', rect: { x: 440, y: 520, w: 152, h: 92 }, visualHeight: 16 },
      { id: 'l13-3', kind: 'pillar', rect: { x: 772, y: 248, w: 64, h: 42 }, visualHeight: 86 },
      { id: 'l13-4', kind: 'pillar', rect: { x: 772, y: 530, w: 64, h: 42 }, visualHeight: 86 },
    );
    hazards.push(
      {
        id: 'h-lava-13a',
        kind: 'lava_pool',
        x: 688,
        y: 412,
        radius: 54,
        damagePerTick: 7,
        healPerTick: 0,
        tickMs: 1100,
        label: 'Vũng Dung Nham',
      },
      {
        id: 'h-lava-13b',
        kind: 'lava_pool',
        x: 312,
        y: 556,
        radius: 50,
        damagePerTick: 7,
        healPerTick: 0,
        tickMs: 1100,
        label: 'Vũng Dung Nham',
      },
    );
    decorProps.push(
      { kind: 'crystal_bridge', x: 424, y: 320, w: 184, h: 180, color: 0xf97316 },
      { kind: 'magma_crack', x: 280, y: 260, w: 92 },
      { kind: 'magma_crack', x: 820, y: 396, w: 88 },
    );
  } else if (floor === 14) {
    obstacles.push(
      { id: 'l14-c', kind: 'lava_pit', rect: { x: 540, y: 356, w: 136, h: 108 }, visualHeight: 18 },
      { id: 'l14-1', kind: 'pillar', rect: { x: 340, y: 232, w: 60, h: 40 }, visualHeight: 84 },
      { id: 'l14-2', kind: 'pillar', rect: { x: 340, y: 548, w: 60, h: 40 }, visualHeight: 84 },
      { id: 'l14-3', kind: 'pillar', rect: { x: 796, y: 232, w: 60, h: 40 }, visualHeight: 84 },
      { id: 'l14-4', kind: 'pillar', rect: { x: 796, y: 548, w: 60, h: 40 }, visualHeight: 84 },
    );
    hazards.push(
      {
        id: 'h-lava-14a',
        kind: 'lava_pool',
        x: 608,
        y: 236,
        radius: 52,
        damagePerTick: 7,
        healPerTick: 0,
        tickMs: 1100,
        label: 'Vũng Dung Nham',
      },
      {
        id: 'h-lava-14b',
        kind: 'lava_pool',
        x: 608,
        y: 584,
        radius: 52,
        damagePerTick: 7,
        healPerTick: 0,
        tickMs: 1100,
        label: 'Vũng Dung Nham',
      },
    );
    decorProps.push(
      { kind: 'magma_crack', x: 420, y: 408, w: 86 },
      { kind: 'magma_crack', x: 720, y: 408, w: 86 },
    );
  } else if (floor === 15) {
    // Mini-Boss Arena: Hỏa Ngục Thần Tượng
    obstacles.push(
      { id: 'b15-1', kind: 'pillar', rect: { x: 320, y: 198, w: 68, h: 44 }, visualHeight: 96 },
      { id: 'b15-2', kind: 'pillar', rect: { x: 320, y: 576, w: 68, h: 44 }, visualHeight: 96 },
      { id: 'b15-3', kind: 'pillar', rect: { x: 816, y: 198, w: 68, h: 44 }, visualHeight: 96 },
      { id: 'b15-4', kind: 'pillar', rect: { x: 816, y: 576, w: 68, h: 44 }, visualHeight: 96 },
    );
    hazards.push(
      {
        id: 'h-lava-15a',
        kind: 'lava_pool',
        x: 604,
        y: 212,
        radius: 50,
        damagePerTick: 8,
        healPerTick: 0,
        tickMs: 1100,
        label: 'Vũng Dung Nham',
      },
      {
        id: 'h-lava-15b',
        kind: 'lava_pool',
        x: 604,
        y: 604,
        radius: 50,
        damagePerTick: 8,
        healPerTick: 0,
        tickMs: 1100,
        label: 'Vũng Dung Nham',
      },
      {
        id: 'h-spring-15',
        kind: 'healing_spring',
        x: 216,
        y: 224,
        radius: 46,
        damagePerTick: 0,
        healPerTick: 9,
        tickMs: 1400,
        label: 'Suối Giải Nhiệt Cổ',
      },
    );
    decorProps.push(
      { kind: 'void_rune_ring', x: 604, y: 408, w: 300, h: 180, color: 0xf97316 },
      { kind: 'magma_crack', x: 396, y: 312, w: 72 },
      { kind: 'magma_crack', x: 740, y: 504, w: 72 },
    );
  }
  // Biome 6: Thánh Địa Hư Không (Floors 16-18, Final Boss T18)
  else if (floor === 16) {
    obstacles.push(
      { id: 'v16-1', kind: 'void_obelisk', rect: { x: 380, y: 224, w: 64, h: 44 }, visualHeight: 102 },
      { id: 'v16-2', kind: 'void_obelisk', rect: { x: 380, y: 552, w: 64, h: 44 }, visualHeight: 102 },
      { id: 'v16-3', kind: 'void_obelisk', rect: { x: 740, y: 224, w: 64, h: 44 }, visualHeight: 102 },
      { id: 'v16-4', kind: 'void_obelisk', rect: { x: 740, y: 552, w: 64, h: 44 }, visualHeight: 102 },
    );
    hazards.push(
      {
        id: 'h-void-16a',
        kind: 'void_rift',
        x: 592,
        y: 244,
        radius: 52,
        damagePerTick: 9,
        healPerTick: 0,
        tickMs: 1100,
        label: 'Khe Nứt Hư Không',
      },
      {
        id: 'h-void-16b',
        kind: 'void_rift',
        x: 592,
        y: 572,
        radius: 52,
        damagePerTick: 9,
        healPerTick: 0,
        tickMs: 1100,
        label: 'Khe Nứt Hư Không',
      },
    );
    decorProps.push({ kind: 'void_rune_ring', x: 592, y: 408, w: 260, h: 156, color: 0xc084fc });
  } else if (floor === 17) {
    obstacles.push(
      { id: 'v17-1', kind: 'void_obelisk', rect: { x: 344, y: 392, w: 64, h: 44 }, visualHeight: 104 },
      { id: 'v17-2', kind: 'void_obelisk', rect: { x: 588, y: 200, w: 64, h: 44 }, visualHeight: 104 },
      { id: 'v17-3', kind: 'void_obelisk', rect: { x: 588, y: 576, w: 64, h: 44 }, visualHeight: 104 },
      { id: 'v17-4', kind: 'void_obelisk', rect: { x: 824, y: 392, w: 64, h: 44 }, visualHeight: 104 },
    );
    hazards.push(
      {
        id: 'h-void-17a',
        kind: 'void_rift',
        x: 472,
        y: 292,
        radius: 52,
        damagePerTick: 9,
        healPerTick: 0,
        tickMs: 1100,
        label: 'Khe Nứt Hư Không',
      },
      {
        id: 'h-void-17b',
        kind: 'void_rift',
        x: 736,
        y: 524,
        radius: 52,
        damagePerTick: 9,
        healPerTick: 0,
        tickMs: 1100,
        label: 'Khe Nứt Hư Không',
      },
    );
    decorProps.push({ kind: 'void_rune_ring', x: 616, y: 408, w: 280, h: 168, color: 0xa855f7 });
  } else {
    // Floor 18 — FINAL BOSS ARENA: Chúa Tể Hư Không Cổ Đại
    obstacles.push(
      { id: 'b18-1', kind: 'void_obelisk', rect: { x: 300, y: 192, w: 68, h: 46 }, visualHeight: 112 },
      { id: 'b18-2', kind: 'void_obelisk', rect: { x: 300, y: 580, w: 68, h: 46 }, visualHeight: 112 },
      { id: 'b18-3', kind: 'void_obelisk', rect: { x: 840, y: 192, w: 68, h: 46 }, visualHeight: 112 },
      { id: 'b18-4', kind: 'void_obelisk', rect: { x: 840, y: 580, w: 68, h: 46 }, visualHeight: 112 },
    );
    hazards.push(
      {
        id: 'h-void-18a',
        kind: 'void_rift',
        x: 604,
        y: 196,
        radius: 52,
        damagePerTick: 9,
        healPerTick: 0,
        tickMs: 1100,
        label: 'Khe Nứt Hư Không',
      },
      {
        id: 'h-void-18b',
        kind: 'void_rift',
        x: 604,
        y: 620,
        radius: 52,
        damagePerTick: 9,
        healPerTick: 0,
        tickMs: 1100,
        label: 'Khe Nứt Hư Không',
      },
      {
        id: 'h-spring-18',
        kind: 'healing_spring',
        x: 216,
        y: 604,
        radius: 48,
        damagePerTick: 0,
        healPerTick: 10,
        tickMs: 1400,
        label: 'Linh Tuyền Tinh Tú',
      },
    );
    decorProps.push(
      { kind: 'void_rune_ring', x: 604, y: 408, w: 360, h: 216, color: 0xc084fc },
      { kind: 'crystal_cluster', x: 334, y: 184, color: 0xe879f9 },
      { kind: 'crystal_cluster', x: 874, y: 184, color: 0xe879f9 },
      { kind: 'crystal_cluster', x: 334, y: 572, color: 0x38bdf8 },
      { kind: 'crystal_cluster', x: 874, y: 572, color: 0x38bdf8 },
    );
  }

  return {
    floor,
    isCamp: false,
    width: CAVE_WIDTH,
    height: CAVE_HEIGHT,
    title: caveFloorTitle(floor),
    biome,
    blockers: [...CAVE_BLOCKERS, ...obstacles.map((o) => o.rect)],
    obstacles,
    hazards,
    chestPos,
    shrinePos,
    torches,
    decorProps,
    spawn: { ...CAVE_SPAWN },
    exitPos: { ...CAVE_STAIRS },
  };
}

/** Checks if a point (with extra clearance padding) is walkable against a floor's blockers. */
function isClearPoint(x: number, y: number, blockers: Rect[], pad = 16): boolean {
  if (x < 88 || x > CAVE_WIDTH - 88 || y < 120 || y > CAVE_HEIGHT - 96) return false;
  if (!isWalkable(x, y, blockers)) return false;
  for (const r of blockers) {
    if (x + pad > r.x && x - pad < r.x + r.w && y + pad > r.y && y - pad < r.y + r.h) return false;
  }
  return true;
}

const ENEMY_SPAWN_CANDIDATES: readonly { x: number; y: number }[] = [
  { x: 604, y: 408 }, // 0: Grand Arena Center (used by Bosses!)
  { x: 468, y: 344 },
  { x: 468, y: 472 },
  { x: 740, y: 344 },
  { x: 740, y: 472 },
  { x: 544, y: 248 },
  { x: 680, y: 248 },
  { x: 544, y: 568 },
  { x: 680, y: 568 },
  { x: 360, y: 408 },
  { x: 848, y: 408 },
  { x: 492, y: 184 },
  { x: 708, y: 184 },
  { x: 492, y: 632 },
  { x: 708, y: 632 },
  { x: 296, y: 344 },
  { x: 296, y: 472 },
  { x: 884, y: 300 },
  { x: 884, y: 516 },
];

const ORE_ANCHORS: readonly { x: number; y: number }[] = [
  { x: 248, y: 148 },
  { x: 476, y: 140 },
  { x: 744, y: 140 },
  { x: 324, y: 676 },
  { x: 720, y: 676 },
];

function resolveSafeSpawn(
  preferredIndex: number,
  blockers: Rect[],
  used: { x: number; y: number }[],
  hazards: CaveHazard[],
): { x: number; y: number } {
  const ordered = [
    ...ENEMY_SPAWN_CANDIDATES.slice(preferredIndex),
    ...ENEMY_SPAWN_CANDIDATES.slice(0, preferredIndex),
  ];
  for (const pt of ordered) {
    const tooClose = used.some((u) => Math.hypot(u.x - pt.x, u.y - pt.y) < 54);
    const onDamagingHazard = hazards.some(
      (h) => h.damagePerTick > 0 && Math.hypot(h.x - pt.x, h.y - pt.y) < h.radius + 14,
    );
    if (!tooClose && !onDamagingHazard && isClearPoint(pt.x, pt.y, blockers, 18)) {
      return { x: pt.x, y: pt.y };
    }
  }
  // Fallback sweep ignoring hazard proximity if arena is tight
  for (const pt of ordered) {
    const tooClose = used.some((u) => Math.hypot(u.x - pt.x, u.y - pt.y) < 40);
    if (!tooClose && isClearPoint(pt.x, pt.y, blockers, 14)) {
      return { x: pt.x, y: pt.y };
    }
  }
  return { x: 512, y: 408 };
}

/** Generates the Floor Treasure Chest metadata for floors 1..18. */
export function caveFloorChest(floor: number, opened = false, unlocked = false): CaveChest {
  const layout = caveFloorLayout(floor);
  const pos = layout.chestPos ?? { x: 964, y: 192 };
  const isBossFloor = layout.biome.bossFloor === floor;
  let tier: CaveChest['tier'] = 'wooden';
  let rewardResource: CaveResource = 'iron';
  let rewardQuantity = 3;

  if (floor >= 16) {
    tier = 'void';
    rewardResource = 'void_shard';
    rewardQuantity = floor === 18 ? 4 : 2;
  } else if (floor >= 13) {
    tier = isBossFloor ? 'void' : 'gold';
    rewardResource = floor === 15 ? 'void_shard' : 'obsidian';
    rewardQuantity = floor === 15 ? 2 : 3;
  } else if (floor >= 10) {
    tier = 'gold';
    rewardResource = 'obsidian';
    rewardQuantity = floor === 10 ? 3 : 2;
  } else if (floor >= 7) {
    tier = 'silver';
    rewardResource = 'crystal';
    rewardQuantity = 3;
  } else if (floor >= 4) {
    tier = isBossFloor ? 'gold' : 'silver';
    rewardResource = 'crystal';
    rewardQuantity = floor === 5 ? 3 : 2;
  } else {
    tier = 'wooden';
    rewardResource = floor === 3 ? 'crystal' : 'iron';
    rewardQuantity = floor === 3 ? 2 : 3;
  }

  return {
    id: `chest-${floor}`,
    x: pos.x,
    y: pos.y,
    tier,
    unlocked,
    opened,
    rewardResource,
    rewardQuantity,
    bonusPotion: isBossFloor,
  };
}

/** Computes balanced loot resource and quantity for defeating a monster (always <= 20). */
export function caveEnemyLoot(
  enemy: Pick<CaveEnemy, 'kind' | 'isBoss' | 'isElite'>,
  floor: number,
): { resource: CaveResource; quantity: number } {
  if (enemy.isBoss) {
    if (floor >= 18) return { resource: 'void_shard', quantity: 6 };
    if (floor >= 15) return { resource: 'void_shard', quantity: 3 };
    if (floor >= 10) return { resource: 'obsidian', quantity: 4 };
    return { resource: 'crystal', quantity: 5 };
  }

  let resource: CaveResource = 'iron';
  if (floor >= 16) {
    resource = enemy.kind === 'colossus' || enemy.isElite ? 'void_shard' : 'obsidian';
  } else if (floor >= 13) {
    resource = enemy.kind === 'golem' || enemy.isElite ? 'obsidian' : 'crystal';
  } else if (floor >= 10) {
    resource = enemy.isElite || enemy.kind === 'golem' ? 'obsidian' : 'crystal';
  } else if (floor >= 7) {
    resource = 'crystal';
  } else if (floor >= 4) {
    resource = enemy.kind === 'golem' || enemy.kind === 'mimic' || enemy.isElite ? 'crystal' : 'iron';
  } else {
    resource = enemy.kind === 'mimic' ? 'crystal' : 'iron';
  }

  let quantity =
    resource === 'void_shard'
      ? 2
      : resource === 'obsidian'
        ? enemy.isElite || enemy.kind === 'golem'
          ? 2
          : 1
        : enemy.isElite || enemy.kind === 'mimic'
          ? 3
          : 2;

  if (enemy.isElite && resource === 'void_shard') quantity = 3;
  return { resource, quantity: Math.max(1, Math.min(20, quantity)) };
}

/** Computes balanced ore yield for mining a node (doubled when `double_miner` blessing is active, capped <= 20). */
export function caveOreLoot(floor: number, doubleMiner = false, resource?: CaveResource): number {
  let base: number;
  if (resource === 'void_shard') base = 1;
  else if (resource === 'obsidian') base = floor >= 16 ? 2 : 1;
  else if (resource === 'crystal') base = 2;
  else base = 2 + (floor >= 6 ? 1 : 0);
  return Math.min(20, doubleMiner ? base * 2 : base);
}

/** Extracts the active Boss HUD summary from an enemy list, or null if no living boss is present. */
export function caveActiveBoss(floor: number, enemies: readonly CaveEnemy[]): CaveBossSummary | null {
  const boss = enemies.find((e) => e.isBoss && e.hp > 0);
  if (!boss) return null;
  return {
    id: boss.id,
    name: boss.name ?? 'Thủ Lĩnh Hang Ngọc',
    kind: boss.kind,
    ...(boss.bossVariant ? { bossVariant: boss.bossVariant } : {}),
    ...(boss.skillLabel ? { skillLabel: boss.skillLabel } : {}),
    hp: boss.hp,
    maxHp: boss.maxHp,
    phase: boss.phase ?? 1,
    maxPhases: boss.maxPhases ?? (floor === 18 ? 3 : 2),
    enraged: !!boss.enraged,
    title: floor === 18 ? 'CHÚA TỂ HƯ KHÔNG · TẦNG 18' : `THỦ LĨNH TẦNG ${floor}`,
  };
}

/** Sweep in small steps so a dodge roll never clips walls or tactical floor blockers. */
export function caveDodgeDestination(
  origin: { x: number; y: number },
  angle: number,
  blockers: Rect[],
  distance: number = CAVE_DODGE.distance,
): { x: number; y: number } {
  let end = { x: origin.x, y: origin.y };
  for (let d = 4; d <= distance; d += 4) {
    const x = origin.x + Math.cos(angle) * d;
    const y = origin.y + Math.sin(angle) * d;
    if (x < 74 || x > CAVE_WIDTH - 74 || y < 102 || y > CAVE_HEIGHT - 76 || !isWalkable(x, y, blockers)) {
      break;
    }
    end = { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  }
  return end;
}

/** Deterministic Elite Affix assigned to T7..18 Elite monsters (keeps T1..6 beginner-friendly). */
export function caveEliteAffixForFloor(floor: number, index = 0): CaveEliteAffix | undefined {
  if (floor < 7) return undefined;
  if (floor <= 8) return 'swift';
  if (floor <= 12) return 'volatile';
  if (floor <= 15) return 'shielded';
  if (floor <= 17) return index === 1 ? 'volatile' : 'blink';
  return 'shielded';
}

/** Generates monsters and ores for any of the 18 cave tiers, guaranteed walkable against the floor's 2.5D blockers. */
export function caveFloor(
  floor: number,
  clearedToday = false,
  defeatedIds?: Set<string>,
  minedOreIds?: Set<string>,
): { enemies: CaveEnemy[]; ores: CaveOre[] } {
  if (!Number.isInteger(floor) || floor < 1 || floor > CAVE_MAX_FLOOR) {
    throw new Error('Tầng hang không hợp lệ.');
  }

  if (clearedToday) {
    return { enemies: [], ores: [] };
  }

  const layout = caveFloorLayout(floor);
  const used: { x: number; y: number }[] = [
    layout.spawn,
    layout.exitPos,
    ...(layout.chestPos ? [layout.chestPos] : []),
    ...(layout.shrinePos ? [layout.shrinePos] : []),
  ];

  // Count scaling: 3 + floor for floors 1..5; 7..10 for higher floors; focused 8 for T18 Final Boss
  const enemyCount = floor <= 5 ? 3 + floor : floor === 18 ? 8 : Math.min(10, 6 + Math.floor(floor / 3));

  const enemies: CaveEnemy[] = Array.from({ length: enemyCount }, (_, i) => {
    let kind: CaveEnemyKind = 'slime';
    let attackKind: CaveAttackKind = 'radial_burst';
    let name = 'Slime Lam Ngọc';
    let hp = 32;
    let speed = 48;
    let damage = 6 + floor * 2;
    let isBoss = false;
    let isElite = false;
    let bossVariant: CaveBossVariant | undefined;
    let maxPhases: number | undefined;

    if (floor === 18) {
      if (i === 0) {
        kind = 'colossus';
        attackKind = 'laser';
        name = 'Chúa Tể Hư Không Cổ Đại';
        hp = 2400;
        speed = 40;
        damage = 42;
        isBoss = true;
        bossVariant = 'void';
        maxPhases = 3;
      } else if (i <= 3) {
        kind = 'golem';
        attackKind = 'cone_slam';
        name = 'Hộ Vệ Hắc Diện';
        hp = 620;
        speed = 42;
        damage = 28;
        isElite = i === 1;
      } else if (i <= 5) {
        kind = 'wraith';
        attackKind = 'laser';
        name = 'Oán Linh Tinh Tú';
        hp = 520;
        speed = 64;
        damage = 25;
      } else {
        kind = 'hound';
        attackKind = 'melee';
        name = 'Sát Thủ Hư Không';
        hp = 470;
        speed = 86;
        damage = 24;
      }
    } else if (floor >= 16) {
      if (i === 0) {
        kind = 'colossus';
        attackKind = 'laser';
        name = 'Cự Nhân Hư Không';
        hp = 820 + (floor - 16) * 160;
        speed = 38;
        damage = 33;
        isElite = true;
      } else if (floor === 17 && i === 1) {
        kind = 'mimic';
        attackKind = 'radial_burst';
        name = 'Rương Hư Không';
        hp = 620;
        speed = 54;
        damage = 27;
        isElite = true;
      } else if (i % 3 === 0) {
        kind = 'golem';
        attackKind = 'cone_slam';
        name = 'Người Đá Hắc Diện';
        hp = 540 + (floor - 16) * 50;
        speed = 40;
        damage = 26;
      } else if (i % 3 === 1) {
        kind = 'wraith';
        attackKind = 'laser';
        name = 'Oán Linh Hư Không';
        hp = 460 + (floor - 16) * 40;
        speed = 64;
        damage = 24;
      } else {
        kind = 'hound';
        attackKind = 'melee';
        name = 'Ma Khuyển Hư Vô';
        hp = 430 + (floor - 16) * 40;
        speed = 84;
        damage = 22;
      }
    } else if (floor >= 13) {
      if (floor === 15 && i === 0) {
        kind = 'golem';
        attackKind = 'dash_strike';
        name = 'Hỏa Ngục Thần Tượng';
        hp = 1350;
        speed = 38;
        damage = 34;
        isBoss = true;
        bossVariant = 'magma';
        maxPhases = 2;
      } else if (floor === 13 && i === 0) {
        kind = 'mimic';
        attackKind = 'radial_burst';
        name = 'Rương Dung Nham Cổ';
        hp = 460;
        speed = 54;
        damage = 24;
        isElite = true;
      } else if (i % 3 === 0) {
        kind = 'golem';
        attackKind = 'cone_slam';
        name = 'Người Đá Dung Nham';
        hp = 440 + (floor - 13) * 45;
        speed = 38;
        damage = 22 + (floor - 13) * 2;
        isElite = floor === 14 && i === 0;
      } else if (i % 3 === 1) {
        kind = 'hound';
        attackKind = 'melee';
        name = 'Hỏa Khuyển Cổ';
        hp = 350 + (floor - 13) * 35;
        speed = 82;
        damage = 20 + (floor - 13);
      } else {
        kind = floor === 14 && i === 2 ? 'wraith' : 'serpent';
        attackKind = kind === 'wraith' ? 'laser' : 'poison_spray';
        name = kind === 'wraith' ? 'Tro Linh Lò Rèn' : 'Hỏa Xà Dung Nham';
        hp = 370 + (floor - 13) * 35;
        speed = 66;
        damage = 21 + (floor - 13);
      }
    } else if (floor >= 10) {
      if (floor === 10 && i === 0) {
        kind = 'golem';
        attackKind = 'orb_fan';
        name = 'Băng Đế Huyền Tinh';
        hp = 720;
        speed = 36;
        damage = 25;
        isBoss = true;
        bossVariant = 'frost';
        maxPhases = 2;
      } else if (floor === 11 && i === 0) {
        kind = 'mimic';
        attackKind = 'radial_burst';
        name = 'Rương Băng Cổ';
        hp = 360;
        speed = 52;
        damage = 20;
        isElite = true;
      } else if (i % 3 === 0) {
        kind = 'wraith';
        attackKind = 'laser';
        name = 'Oán Linh Tuyết';
        hp = 260 + (floor - 10) * 22;
        speed = 62;
        damage = 18 + (floor - 10);
      } else if (i % 3 === 1) {
        kind = 'hound';
        attackKind = 'melee';
        name = 'Sói Băng Huyền Tinh';
        hp = 250 + (floor - 10) * 20;
        speed = 80;
        damage = 16 + (floor - 10);
      } else {
        kind = floor === 12 && i === 2 ? 'golem' : 'serpent';
        attackKind = kind === 'golem' ? 'cone_slam' : 'poison_spray';
        name = kind === 'golem' ? 'Người Đá Huyền Tinh' : 'Băng Xà Ngọc Bích';
        hp = kind === 'golem' ? 380 : 280 + (floor - 10) * 22;
        speed = kind === 'golem' ? 36 : 64;
        damage = 18 + (floor - 10);
        isElite = floor === 12 && i === 2;
      }
    } else if (floor >= 7) {
      if (floor === 8 && i === 0) {
        kind = 'mimic';
        attackKind = 'radial_burst';
        name = 'Rương Nấm Dạ Quang';
        hp = 240;
        speed = 50;
        damage = 15;
        isElite = true;
      } else if (floor === 9 && i === 0) {
        kind = 'golem';
        attackKind = 'cone_slam';
        name = 'Người Đá Dạ Quang';
        hp = 310;
        speed = 36;
        damage = 17;
        isElite = true;
      } else if (i % 3 === 0) {
        kind = 'serpent';
        attackKind = 'poison_spray';
        name = 'Rắn Ngọc Bích';
        hp = 165 + (floor - 7) * 25;
        speed = 62;
        damage = 13 + (floor - 7);
        isElite = floor === 7 && i === 0;
      } else if (i % 3 === 1) {
        kind = 'scorpion';
        attackKind = 'orb_fan';
        name = 'Bọ Cạp Dạ Quang';
        hp = 150 + (floor - 7) * 22;
        speed = 52;
        damage = 12 + (floor - 7);
      } else {
        kind = 'wraith';
        attackKind = 'orb_fan';
        name = 'Oán Linh Bào Tử';
        hp = 145 + (floor - 7) * 25;
        speed = 60;
        damage = 14 + (floor - 7);
      }
    } else if (floor >= 4) {
      if (floor === 5 && i === 0) {
        kind = 'golem';
        attackKind = 'cone_slam';
        name = 'Cự Thạch Hộ Mỏ Cổ';
        hp = 320;
        speed = 34;
        damage = 18;
        isBoss = true;
        bossVariant = 'amber';
        maxPhases = 2;
      } else if ((floor === 4 || floor === 6) && i === 0) {
        kind = 'mimic';
        attackKind = 'radial_burst';
        name = 'Rương Quái Hổ Phách';
        hp = 130 + (floor - 4) * 15;
        speed = 48;
        damage = 12 + (floor - 4) * 2;
        isElite = true;
      } else if (i % 3 === 0) {
        kind = 'scorpion';
        attackKind = 'orb_fan';
        name = 'Bọ Cạp Hổ Phách';
        hp = 88 + (floor - 4) * 14;
        speed = 50;
        damage = 10 + (floor - 4);
      } else if (i % 3 === 1) {
        kind = 'bat';
        attackKind = 'melee';
        name = 'Dơi Hầm Mỏ';
        hp = 74 + (floor - 4) * 10;
        speed = 74;
        damage = 8 + (floor - 4);
      } else {
        kind = 'hound';
        attackKind = 'melee';
        name = 'Chó Săn Hầm Mỏ';
        hp = 84 + (floor - 4) * 12;
        speed = 78;
        damage = 10 + (floor - 4);
      }
    } else {
      // Floors 1..3: Hang Rêu Lam Ngọc
      if (floor === 3 && i === 0) {
        kind = 'mimic';
        attackKind = 'radial_burst';
        name = 'Rương Quái Rêu Lam';
        hp = 78;
        speed = 46;
        damage = 11;
        isElite = true;
      } else if (floor >= 2 && i === enemyCount - 1) {
        kind = 'hound';
        attackKind = 'melee';
        name = 'Ma Khuyển Rêu Đá';
        hp = 44 + (floor - 2) * 10;
        speed = 74;
        damage = 8 + floor;
      } else if (i % 2 === 1) {
        kind = 'bat';
        attackKind = 'melee';
        name = 'Dơi Hang Lam';
        hp = 22 + floor * 6;
        speed = 70;
        damage = 6 + floor * 2;
      } else {
        kind = 'slime';
        attackKind = 'radial_burst';
        name = 'Slime Lam Ngọc';
        hp = 24 + floor * 8;
        speed = 46;
        damage = 5 + floor * 2;
      }
    }

    const pos = resolveSafeSpawn(
      isBoss ? 0 : (i % (ENEMY_SPAWN_CANDIDATES.length - 1)) + 1,
      layout.blockers,
      used,
      layout.hazards,
    );
    used.push(pos);

    const affix = isElite && !isBoss ? caveEliteAffixForFloor(floor, i) : undefined;

    return {
      id: `enemy-${i}`,
      kind,
      name,
      x: pos.x,
      y: pos.y,
      hp,
      maxHp: hp,
      nextAttack: 0,
      windup: 0,
      attackKind,
      speed,
      damage,
      isBoss,
      isElite,
      aiState: 'idle',
      ...(bossVariant ? { bossVariant } : {}),
      ...(affix ? { affix } : {}),
      ...(isBoss ? { phase: 1, maxPhases } : {}),
    };
  });

  const ores: CaveOre[] = ORE_ANCHORS.map((anchor, i) => {
    let resource: CaveResource = 'stone';
    if (floor >= 16) {
      resource = i === 4 ? 'void_shard' : i >= 2 ? 'obsidian' : 'crystal';
    } else if (floor >= 13) {
      resource = i >= 3 ? 'obsidian' : i >= 1 ? 'crystal' : 'iron';
    } else if (floor >= 10) {
      resource = i === 4 ? 'obsidian' : i >= 1 ? 'crystal' : 'iron';
    } else if (floor >= 7) {
      resource = i >= 2 ? 'crystal' : i === 1 ? 'iron' : 'stone';
    } else if (floor >= 3) {
      resource = i > 1 ? 'crystal' : i % 2 ? 'iron' : 'stone';
    } else {
      resource = i % 2 ? 'iron' : 'stone';
    }

    return {
      id: `ore-${i}`,
      resource,
      x: anchor.x,
      y: anchor.y,
      hp: 3,
    };
  });

  const activeEnemies = defeatedIds ? enemies.filter((e) => !defeatedIds.has(e.id)) : enemies;
  const activeOres = minedOreIds ? ores.filter((o) => !minedOreIds.has(o.id)) : ores;
  return { enemies: activeEnemies, ores: activeOres };
}

export function caveNear(a: { x: number; y: number }, b: { x: number; y: number }, range = 76) {
  return Math.hypot(a.x - b.x, a.y - b.y) <= range;
}

export type CaveAttackShape = 'circle' | 'cone' | 'line' | 'ring' | 'cross';

export type CaveAttackGeometry =
  | { kind: 'laser'; length: number; halfWidth: number }
  | { kind: 'meteor'; radius: number }
  | { kind: 'cone_slam'; radius: number; halfAngle: number }
  | { kind: 'poison_spray'; radius: number; halfAngle: number }
  | { kind: 'radial_burst'; radius: number }
  | { kind: 'melee'; radius: number }
  | { kind: 'dash_strike'; shape: 'line'; length: number; halfWidth: number }
  | { kind: 'orb_fan'; shape: 'cone'; radius: number; halfAngle: number }
  | { kind: 'ring_nova'; shape: 'ring'; innerRadius: number; outerRadius: number }
  | { kind: 'cross_laser'; shape: 'cross'; length: number; halfWidth: number };

export function caveAttackShape(geom: CaveAttackGeometry): CaveAttackShape {
  switch (geom.kind) {
    case 'laser':
    case 'dash_strike':
      return 'line';
    case 'cone_slam':
    case 'poison_spray':
    case 'orb_fan':
      return 'cone';
    case 'ring_nova':
      return 'ring';
    case 'cross_laser':
      return 'cross';
    case 'meteor':
    case 'radial_burst':
    case 'melee':
      return 'circle';
  }
}

/** Authoritative hitbox geometry shared 1:1 by CaveRoom damage checks and CavePresentation telegraphs. */
export function caveAttackGeometry(
  enemy: Pick<CaveEnemy, 'attackKind' | 'kind' | 'isBoss'> & { phase?: number },
): CaveAttackGeometry {
  const attackKind = enemy.attackKind ?? 'melee';
  if (attackKind === 'laser') {
    return {
      kind: 'laser',
      length: enemy.isBoss || enemy.kind === 'colossus' ? 420 : 300,
      halfWidth: 26,
    };
  }
  if (attackKind === 'meteor') {
    return { kind: 'meteor', radius: 86 };
  }
  if (attackKind === 'cone_slam') {
    return {
      kind: 'cone_slam',
      radius: enemy.isBoss || enemy.kind === 'colossus' ? 145 : 118,
      halfAngle: Math.PI / 3,
    };
  }
  if (attackKind === 'poison_spray') {
    return { kind: 'poison_spray', radius: 145, halfAngle: Math.PI / 4 };
  }
  if (attackKind === 'radial_burst') {
    return { kind: 'radial_burst', radius: enemy.isBoss ? 128 : 96 };
  }
  if (attackKind === 'dash_strike') {
    return {
      kind: 'dash_strike',
      shape: 'line',
      length: enemy.isBoss ? 250 : enemy.kind === 'golem' ? 210 : 175,
      halfWidth: enemy.isBoss ? 30 : 24,
    };
  }
  if (attackKind === 'orb_fan') {
    return {
      kind: 'orb_fan',
      shape: 'cone',
      radius: enemy.isBoss ? 240 : 190,
      halfAngle: enemy.isBoss ? 0.65 : 0.45,
    };
  }
  if (attackKind === 'ring_nova') {
    return {
      kind: 'ring_nova',
      shape: 'ring',
      innerRadius: 68,
      outerRadius: enemy.isBoss ? 188 : 156,
    };
  }
  if (attackKind === 'cross_laser') {
    return {
      kind: 'cross_laser',
      shape: 'cross',
      length: enemy.isBoss ? 360 : 280,
      halfWidth: 24,
    };
  }
  return { kind: 'melee', radius: enemy.kind === 'serpent' ? 84 : 66 };
}

export function caveSaleValue(resources: Partial<Record<CaveResource, number>>) {
  return CAVE_RESOURCES.reduce((total, r) => total + (resources[r.id] ?? 0) * r.price, 0);
}
