import { cavePlan, specialRoom } from './cave-maps.js';
import type { WrathMode } from './cave-wrath.js';
import type { Rect } from './map.js';
import type { ArtsChoice, ArtSkill, CaveArts } from './arts.js';
import type { MartialSkillId } from './martial.js';
import { isWalkable } from './movement.js';
import { SWORDS, type Rarity } from './items.js';
import type { SoulId } from './souls.js';
import type { FightAct } from './sword-styles.js';
import type { GemElement } from './cave-gems.js';
import type { CaveBag, CaveTripView } from './cave-trip.js';
import type { CaveLore, DishId, OmenId, SkyId } from './cave-camp.js';
import type { CaveWeekBoard } from './cave-week.js';
import type { RaidView, WorldBossGate } from './world-boss.js';

export const CAVE_WIDTH = 1280;
export const CAVE_HEIGHT = 800;
export const CAVE_SPAWN = { x: 204, y: 416 };
export const CAVE_EXIT = { x: 96, y: 416 };
export const CAVE_SHOP = { x: 500, y: 344 };
/** The tent of strange things, beyond the gate. */
export const CAVE_MYSTIC = { x: 1010, y: 344 };
/** Between the forge and the way back: somebody always keeps it burning. */
export const CAVE_CAMPFIRE = { x: 612, y: 584 };
/** In the middle of the cliff, where nothing on the screen covers it. */
export const CAVE_GATE = { x: 800, y: 344 };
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
  fire: 84,
  shrine: 88,
  chest: 88,
  ore: 76,
  piece: 66,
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
    passiveLabel: 'Hấp Linh: Đòn trúng cho thêm 40% nội lực.',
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
    damage: 98,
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
  arm(
    'twin_moon',
    0.32,
    'drain',
    'Nguyệt Thực: Hồi máu bằng 5% sát thương gây ra, tối đa 3 máu mỗi giây trong hang.',
  ),
  arm('shield_bronze', 0.1, 'guard', 'Khiên Chắn: Giảm 15% sát thương phải nhận.'),
  arm('shield_turtle', 0.18, 'guard', 'Mai Thần: Giảm 25% sát thương phải nhận.'),
  arm('staff_spirit', 0.14, 'mana_siphon', 'Hấp Linh: Đòn trúng cho thêm 40% nội lực.'),
  arm('staff_star', 0.24, 'starburst', 'Tinh Bạo: Đòn trúng nổ lan 30% sát thương ra xung quanh.'),
  arm('bow_hunter', 0.16, 'far_shot', 'Viễn Xạ: Mục tiêu cách xa trên 160 bước nhận thêm 20% sát thương.'),
  arm('bow_light', 0.28, 'far_shot', 'Viễn Xạ: Mục tiêu cách xa trên 160 bước nhận thêm 20% sát thương.'),
  arm(
    'dagger_night',
    0.36,
    'bleed',
    'Trảm Huyết: Chảy máu 20% sát thương. Nhát cuối đòn mạnh luôn chí mạng.',
  ),
  arm('boomerang_wind', 0.14, 'none', 'Đi Về: Trúng quái cả lúc bay đi lẫn lúc quay lại.'),
  arm('flail_spike', 0.18, 'stagger', 'Chấn Động: Đòn mạnh làm quái thường choáng 0,7 giây.'),
  arm('mace_iron', 0.12, 'armor_break', 'Phá Giáp: +15% sát thương lên Tinh Anh & Boss. Đòn mạnh hất lùi.'),
  arm('whip_serpent', 0.18, 'none', 'Quấn Kéo: Đòn mạnh kéo quái thường lại gần.'),
  arm('wand_dawn', 0.16, 'mana_siphon', 'Hấp Linh: Đòn trúng cho thêm 40% nội lực.'),
  arm(
    'boomerang_storm',
    0.3,
    'far_shot',
    'Viễn Xạ: Mục tiêu cách xa trên 160 bước nhận thêm 20% sát thương. Trúng cả lượt đi lẫn lượt về.',
  ),
  arm('flail_meteor', 0.22, 'burn', 'Thiêu Đốt: Đòn trúng nổ lan 25% sát thương và đốt quái bên cạnh.'),
  arm('mace_thunder', 0.22, 'shock', 'Lôi Truyền: Sét nhảy sang 2 quái gần đó, 30% sát thương.'),
  arm(
    'whip_jade',
    0.28,
    'bleed',
    'Độc Xà: Vết quất mất thêm 20% sát thương trong 3 giây. Đòn mạnh kéo quái lại.',
  ),
  arm('wand_aurora', 0.24, 'frost_slow', 'Hàn Quang: Làm chậm quái 35% trong 2,5 giây, chí mạng thêm 20%.'),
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

export type CaveEnemyKind =
  'slime' | 'bat' | 'scorpion' | 'serpent' | 'golem' | 'colossus' | 'mimic' | 'wraith' | 'hound' | 'nest';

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

export type CaveBossVariant = 'moss' | 'amber' | 'spore' | 'frost' | 'magma' | 'void';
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
  /** Shots let go together. */
  volley?: number;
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
    bossFloor: 6,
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
    bossFloor: 12,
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
  const special = specialRoom(floor);
  if (special) return CAVE_BIOMES[special.region - 1]!;
  const found = CAVE_BIOMES.find((b) => floor >= b.floorStart && floor <= b.floorEnd);
  return found ?? CAVE_BIOMES[CAVE_BIOMES.length - 1]!;
}

export function caveFloorTitle(floor: number): string {
  if (floor <= 0) return CAVE_CAMP_THEME.name;
  const biome = caveBiomeForFloor(floor);
  const special = specialRoom(floor);
  if (special)
    return `${biome.name} · ${{ arena: 'Sảnh Trùm', court: 'Sân Tĩnh', vault: 'Phòng Cơ Quan' }[special.kind]}`;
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
  | 'void_obelisk'
  | 'ruin_wall'
  | 'statue'
  | 'stalagmite';

export interface CaveObstacle {
  id: string;
  kind: CaveObstacleKind;
  /** Exact 2.5D base footprint collider (1:1 entry inside layout.blockers). */
  rect: Rect;
  visualHeight?: number;
}

export type CaveHazardKind =
  'healing_spring' | 'lava_pool' | 'poison_spore' | 'frost_patch' | 'void_rift' | 'ember';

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
  /** A great round of old mosaic. */
  | 'seal'
  /** Square paving. */
  | 'tiles'
  | 'carpet'
  | 'bones'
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
  /** Essence of gems, for tempering only. */
  essence?: number;
  /** How far each weapon has been tempered. */
  temper?: Partial<Record<CaveWeapon, number>>;
  /** Cooked and not yet eaten. */
  meal?: DishId | null;
  /** What there is to cook with: crops by their id, and fish. */
  pantry?: Record<string, number>;
  lore?: CaveLore;
  /** Techniques, their forms and the seals of guardians. */
  arts?: CaveArts;
  /** How the challenge of this week stands. */
  weekly?: CaveWeekBoard;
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
  statusFreezeUntil?: number;
  /** It stands before the lift, a boss or not. */
  keeper?: boolean;
  /** It runs with the gems. */
  thief?: boolean;
  /** It goes for the gem that is guarded, unless somebody stands in the way. */
  seeks?: boolean;
  statusBurnUntil?: number;
  statusBleedUntil?: number;
  /** Steam in its eyes: until then it strikes past everybody. */
  statusBlindUntil?: number;
  /** How firmly it stands, for elites and guardians. At nothing it goes down. */
  poise?: number;
  /** Until then it is down, and takes more. */
  downUntil?: number;
  /** Until then its core lies open. */
  openUntil?: number;
  /** Under a mushroom, where nothing reaches it. */
  hidden?: boolean;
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
  poise?: number;
  /** Down, or with its core open: now is the time. */
  weak?: boolean;
}

export interface CaveSnapshot {
  combat?: {
    now: number;
    /** The four techniques that were taken along, and how each is meant. */
    set: ArtSkill[];
    form: CaveArts['form'];
    /** What is left of the time a technique takes to come back. */
    haste: number;
    energy: number;
    cooldowns: Partial<Record<MartialSkillId, number>>;
    casting: MartialSkillId | null;
    guardUntil: number;
    /** The soul they can turn into: until when they are changed, when it may be done again, and whether its one ultimate is spent. */
    soul?: {
      id: SoulId;
      until: number;
      readyAt: number;
      spent: boolean;
      /** Their own feathers, by the foe they are in. */
      plumes: Record<string, number>;
      /** How full the gauge is, and whether the one for the whole hall is spent. */
      charge: number;
      grand: boolean;
    };
  };
  floor: number;
  hp: number;
  maxHp: number;
  account: CaveAccount;
  enemies: CaveEnemy[];
  ores: CaveOre[];
  cleared: boolean;
  dailyDateKey?: string;
  biome: CaveBiomeConfig;
  layout: CaveFloorLayout;
  chest: CaveChest | null;
  /** The expedition under way; none at the gate. */
  trip: CaveTripView | null;
  /** How much of each region's haul has been taken today, 0 to 1. */
  haul: number[];
  /** What today is like. */
  today?: { omen: OmenId; sky: SkyId | null; miner?: boolean; guardian?: WorldBossGate };
  /** The others who are here, and whether this is the one who chooses for all. Absent when alone. */
  mates?: CaveMate[];
  /** While one lies there oneself: how far whoever helps has got, 0 to 1. */
  helped?: number;
  host?: boolean;
  combo: CaveComboState;
  comboStep?: 1 | 2 | 3;
  dodgeCooldownUntil: number;
  dodgeInvulnUntil?: number;
  potionCooldownUntil: number;
  hazards: CaveHazard[];
  projectiles?: CaveProjectile[];
  difficultyTier?: CaveDifficultyTier;
  boss: CaveBossSummary | null;
  /** The guardian of the world, for whoever is in its hall. */
  raid?: RaidView;
}

export type CaveState = CaveSnapshot;

/** What goes over the line ten times a second: the rocks and paths are known by their number. */
/** Somebody of the same party, as the others see them. */
export interface CaveMate {
  sid: string;
  name: string;
  hp: number;
  maxHp: number;
  /** While they lie there: how far whoever kneels beside them has got, 0 to 1. */
  helped: number;
  /** Their line has dropped, or their way is over. */
  away: boolean;
}
/** Who of the party is about, as told at the gate. */
export interface CavePartyView {
  /** Whose camp this is. */
  host: string;
  mates: { id: string; name: string; here: boolean; camp: boolean }[];
}
export type CaveSnapshotSent = Omit<CaveSnapshot, 'layout' | 'biome'>;
const KNOWN_LAYOUTS = new Map<number, CaveFloorLayout>();
/** The whole of it again, as those who draw it want it. */
export function unpackCaveSnapshot(sent: CaveSnapshotSent): CaveSnapshot {
  const floor = sent.trip?.layoutFloor ?? sent.floor;
  let layout = KNOWN_LAYOUTS.get(floor);
  if (!layout) KNOWN_LAYOUTS.set(floor, (layout = caveFloorLayout(floor)));
  return { ...sent, layout, biome: layout.biome };
}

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
  /** Somebody steps ahead into their own blow. */
  | 'rush'
  | 'chest_open'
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
  | 'starburst'
  /** Slipped away at the last moment. */
  | 'perfect'
  | 'freeze'
  | 'surge'
  | 'fire_wave'
  | 'ward'
  | 'gem'
  /** Somebody turns into the soul they found, and back. */
  | 'soul'
  | 'soul_end'
  /** The wings keep them from falling; they bite into themselves; a blow goes right through them. */
  | 'soul_save'
  | 'soul_eat'
  | 'soul_slip'
  /** The one for the whole hall begins, and the hall wakes up again. */
  | 'soul_grand'
  | 'soul_wake'
  /** All of the gauge is let out. */
  | 'soul_vent'
  /** Feathers come back out of whoever they were in. */
  | 'plumes'
  /** The guardian falls. */
  | 'boss_fall'
  /** Its great blow comes down over the hall. */
  | 'wrath'
  /** Something small gives what it had. */
  | 'bloom'
  | 'spark'
  | 'urn'
  | 'spikes'
  /** A stone sings, a lamp turns, a riddle is solved. */
  | 'chime'
  | 'solved';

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
  shot?: {
    speed: number;
    far: number;
    heavy: boolean;
    charge?: number;
    /** It comes back to the hand, this many ms after it left. */
    back?: number;
    /** Several left at once, each its own way. */
    fan?: { angle: number; far: number }[];
  };
  comboStep?: 1 | 2 | 3;
  weaponId?: CaveWeapon;
  /** Who struck had become this one. */
  soul?: SoulId;
  /** Where feathers come out, and how many. */
  plumes?: { x: number; y: number; n: number }[];
  /** Where the last of an ultimate comes down. */
  ends?: { x: number; y: number };
  /** How long a leap takes, when it is not the usual one. */
  ms?: number;
  isMonster?: boolean;
  enemyKind?: CaveEnemyKind;
  radius?: number;
  damage?: number;
  /** How long it gives warning. */
  delay?: number;
  mode?: WrathMode;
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
  /** Whose it is, when there are several. */
  sid?: string;
}

export type CaveActionMessage =
  /** With `draw` the string of a bow is only taken; the arrow leaves on `loose`. */
  | { action: 'attack'; act?: FightAct; dir?: number; draw?: boolean }
  | { action: 'loose'; dir?: number; off?: boolean }
  | { action: 'interact' }
  | { action: 'retreat' }
  | { action: 'exit_town' }
  | { action: 'refresh' }
  | { action: 'dodge'; dx?: number; dy?: number }
  | { action: 'potion'; requestId?: string }
  | { action: 'cast'; skill: MartialSkillId }
  /** Pours all inner energy into the weapon, where it has no secret technique. */
  /** Turns into the soul that was chosen. */
  | { action: 'soul' }
  /** Asks who of the party is about, and goes over to the camp of one of them. */
  | { action: 'party' }
  | { action: 'visit'; host: string }
  | { action: 'start_trip'; region: number; element?: GemElement; depth?: number }
  /** Learns a form of a technique, as `wave:a`. */
  | { action: 'form'; item: string; requestId: string }
  /** A manual goes into this weapon. */
  | { action: 'study'; item: CaveWeapon; requestId: string }
  /** Which techniques are taken along, how each is meant, and which seals are worn. */
  | { action: 'arts'; arts: Partial<ArtsChoice>; requestId: string }
  /** Into the challenge of the week, alone. */
  | { action: 'start_week' }
  | { action: 'pick'; offer: string; option: string }
  | { action: 'temper'; item: CaveWeapon; requestId: string }
  | { action: 'cook'; item: DishId; requestId: string }
  | { action: 'buy'; item: CaveWeapon; requestId: string }
  | { action: 'buy_potion'; quantity?: number; requestId: string }
  | { action: 'sell'; requestId: string };

export type CaveTransactionAction =
  | 'load'
  | 'buy'
  | 'sell'
  | 'loot'
  | 'buy_potion'
  | 'use_potion'
  | 'progress'
  | 'bank'
  | 'temper'
  | 'cook'
  | 'eat'
  | 'lore'
  | 'weekly'
  | 'arts'
  | 'form'
  | 'study'
  | 'world';

/** What the room asks the account to put away: a whole bag at once, under one name. */
export interface CaveBanking extends CaveBag {
  potions: number;
}

/** Returns date key (YYYY-MM-DD) in Asia/Ho_Chi_Minh (UTC+7) timezone. */
export function getBienHoaDateKey(timestamp = Date.now()): string {
  const d = new Date(timestamp + 7 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

/** Returns the complete spatial layout, 2.5D obstacle footprints, hazards, torches and POI positions for Floor 0..18. */
export function caveFloorLayout(floor: number): CaveFloorLayout {
  if (!Number.isInteger(floor) || floor < 0 || (floor > CAVE_MAX_FLOOR && !specialRoom(floor))) {
    throw new Error('Tầng hang không hợp lệ.');
  }

  const biome = caveBiomeForFloor(floor);

  if (floor === 0) {
    const obstacles: CaveObstacle[] = [
      { id: 'forge', kind: 'forge_building', rect: { x: 356, y: 196, w: 288, h: 92 }, visualHeight: 112 },
      { id: 'mystic', kind: 'mystic_tent', rect: { x: 944, y: 226, w: 132, h: 62 }, visualHeight: 96 },
      { id: 'campfire', kind: 'campfire', rect: { x: 584, y: 556, w: 56, h: 36 }, visualHeight: 28 },
      { id: 'gate_arch', kind: 'gate_arch', rect: { x: 720, y: 204, w: 160, h: 74 }, visualHeight: 108 },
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
        { x: 708, y: 312, color: 0x5eead4, radius: 105 },
        { x: 892, y: 312, color: 0x5eead4, radius: 105 },
      ],
      decorProps: [
        { kind: 'crate', x: 316, y: 298 },
        { kind: 'barrel', x: 664, y: 300 },
        { kind: 'barrel', x: 1104, y: 306 },
        { kind: 'bench', x: 470, y: 574 },
        { kind: 'minecart', x: 874, y: 552 },
        { kind: 'crystal_cluster', x: 1140, y: 318, scale: 1.2, color: 0x5eead4 },
        { kind: 'crystal_cluster', x: 256, y: 544, scale: 1.0, color: 0x7eeed5 },
      ],
      spawn: { ...CAVE_SPAWN },
      exitPos: { ...CAVE_GATE },
    };
  }

  const { obstacles, hazards, decorProps } = cavePlan(floor, biome.palette.accentHex);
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

/** Out of the way, along the walls and in the corners: where smaller things are found. */
const NOOKS: readonly { x: number; y: number }[] = [
  ...[320, 430, 540, 650, 760, 870].flatMap((x) => [
    { x, y: 150 },
    { x: x + 30, y: 676 },
  ]),
  { x: 130, y: 210 },
  { x: 130, y: 620 },
  { x: 270, y: 320 },
  { x: 270, y: 510 },
  { x: 900, y: 420 },
  { x: 1000, y: 330 },
  { x: 1000, y: 500 },
  { x: 460, y: 410 },
  { x: 720, y: 410 },
];
/** Free nooks for small things, in an order of chance, clear of what stands there already. */
export function caveNooks(
  layout: CaveFloorLayout,
  count: number,
  taken: readonly { x: number; y: number }[],
  rng: () => number,
): { x: number; y: number }[] {
  const left = NOOKS.filter(
    (p) =>
      isClearPoint(p.x, p.y, layout.blockers, 22) &&
      Math.hypot(p.x - layout.spawn.x, p.y - layout.spawn.y) > 100 &&
      layout.hazards.every((h) => Math.hypot(h.x - p.x, h.y - p.y) > h.radius + 20) &&
      taken.every((t) => Math.hypot(t.x - p.x, t.y - p.y) > 74),
  );
  const out: { x: number; y: number }[] = [];
  while (out.length < count && left.length) {
    const [at] = left.splice(Math.floor(rng() * left.length), 1);
    if (out.every((o) => Math.hypot(o.x - at!.x, o.y - at!.y) > 74)) out.push({ ...at! });
  }
  return out;
}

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

/** Free places to stand on in this room, the middle of it first for whoever is `great`. */
export function caveSpots(
  layout: CaveFloorLayout,
  count: number,
  taken: readonly { x: number; y: number }[] = [],
  turn = 0,
  great = false,
): { x: number; y: number }[] {
  const used = [layout.spawn, ...taken];
  return Array.from({ length: count }, (_, i) => {
    const at = great && i === 0 ? 0 : ((i * 5 + turn) % (ENEMY_SPAWN_CANDIDATES.length - 1)) + 1;
    const spot = resolveSafeSpawn(at, layout.blockers, used, layout.hazards);
    used.push(spot);
    return spot;
  });
}
export const CAVE_ORE_SPOTS = ORE_ANCHORS;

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
  const boss = enemies.find((e) => (e.isBoss || e.keeper) && e.hp > 0);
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
    maxPhases: boss.maxPhases ?? (!boss.isBoss ? 1 : floor === 18 ? 3 : 2),
    enraged: !!boss.enraged,
    ...(boss.poise === undefined ? {} : { poise: Math.round(boss.poise) }),
    ...(boss.downUntil || boss.openUntil ? { weak: true } : {}),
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

/** Where a leap ends for whoever flies: rock on the way is no matter, but there has to be ground at the end of it. */
export function caveFlightDestination(
  origin: { x: number; y: number },
  angle: number,
  blockers: Rect[],
  distance: number,
): { x: number; y: number } {
  for (let d = distance; d > 0; d -= 4) {
    const x = Math.round((origin.x + Math.cos(angle) * d) * 10) / 10;
    const y = Math.round((origin.y + Math.sin(angle) * d) * 10) / 10;
    if (x < 74 || x > CAVE_WIDTH - 74 || y < 102 || y > CAVE_HEIGHT - 76) continue;
    if (isWalkable(x, y, blockers)) return { x, y };
  }
  return { x: origin.x, y: origin.y };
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
