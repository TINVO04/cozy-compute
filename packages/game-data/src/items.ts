import { ACCESSORY_SEEDS, type WearPlace } from './accessories.js';
import { PERSON_WEAR, wearItemId } from './wear.js';
import { VEHICLES } from './vehicles.js';
import { GEN_Z_FURNITURE } from './furniture.js';
export { GEN_Z_FURNITURE, GEN_Z_FURNITURE_IDS } from './furniture.js';

export type ItemType = 'clothing' | 'furniture' | 'rod' | 'boat' | 'vehicle' | 'sword';
export type ClothingSlot = WearPlace | 'top' | 'rod' | 'boat' | 'vehicle' | 'sword';
export type Rarity =
  'common' | 'rare' | 'epic' | 'legendary' | 'defiant' | 'sovereign' | 'divine' | 'eternal';

export interface RarityTierDefinition {
  id: Rarity;
  rank: number;
  label: string;
  color: string;
  accentColor: string;
  bgTint: string;
  hexPrimary: number;
  hexAccent: number;
  rollQualityFactor: number;
  rollRodFactor: number;
  requiresTensionMinigame: boolean;
  baseFightDifficulty: number;
}

/**
 * Single source of truth for all item & fish rarity tiers.
 * Adding a higher tier here automatically propagates across economy rolls,
 * Tension Bar minigame scaling, Compendium, Backpack, Admin, and Phaser auras.
 */
export const RARITY_ORDER: readonly Rarity[] = [
  'common',
  'rare',
  'epic',
  'legendary',
  'defiant',
  'sovereign',
  'divine',
  'eternal',
] as const;

export const RARITY_REGISTRY: Record<Rarity, RarityTierDefinition> = {
  common: {
    id: 'common',
    rank: 1,
    label: 'Phổ thông',
    color: '#94a3b8',
    accentColor: '#cbd5e1',
    bgTint: 'rgba(148, 163, 184, 0.15)',
    hexPrimary: 0x94a3b8,
    hexAccent: 0xcbd5e1,
    rollQualityFactor: 0,
    rollRodFactor: 0,
    requiresTensionMinigame: false,
    baseFightDifficulty: 0,
  },
  rare: {
    id: 'rare',
    rank: 2,
    label: 'Hiếm có',
    color: '#38bdf8',
    accentColor: '#7dd3fc',
    bgTint: 'rgba(56, 189, 248, 0.15)',
    hexPrimary: 0x38bdf8,
    hexAccent: 0x7dd3fc,
    rollQualityFactor: 1,
    rollRodFactor: 0.4,
    requiresTensionMinigame: false,
    baseFightDifficulty: 0,
  },
  epic: {
    id: 'epic',
    rank: 3,
    label: 'Sử thi',
    color: '#c084fc',
    accentColor: '#38bdf8',
    bgTint: 'rgba(192, 132, 252, 0.16)',
    hexPrimary: 0xc084fc,
    hexAccent: 0x38bdf8,
    rollQualityFactor: 2,
    rollRodFactor: 1.0,
    requiresTensionMinigame: true,
    baseFightDifficulty: 1.0,
  },
  legendary: {
    id: 'legendary',
    rank: 4,
    label: 'Huyền thoại',
    color: '#fbbf24',
    accentColor: '#fef08a',
    bgTint: 'rgba(251, 191, 36, 0.18)',
    hexPrimary: 0xfbbf24,
    hexAccent: 0xfef08a,
    rollQualityFactor: 3,
    rollRodFactor: 1.8,
    requiresTensionMinigame: true,
    baseFightDifficulty: 1.65,
  },
  defiant: {
    id: 'defiant',
    rank: 5,
    label: 'Nghịch Thiên',
    color: '#fb7185',
    accentColor: '#fde68a',
    bgTint: 'rgba(251, 113, 133, 0.18)',
    hexPrimary: 0xfb7185,
    hexAccent: 0xfde68a,
    rollQualityFactor: 3.5,
    rollRodFactor: 2.0,
    requiresTensionMinigame: true,
    baseFightDifficulty: 2.25,
  },
  sovereign: {
    id: 'sovereign',
    rank: 6,
    label: 'Chí Tôn',
    color: '#67e8f9',
    accentColor: '#c4b5fd',
    bgTint: 'rgba(103, 232, 249, 0.18)',
    hexPrimary: 0x67e8f9,
    hexAccent: 0xc4b5fd,
    rollQualityFactor: 4,
    rollRodFactor: 2.2,
    requiresTensionMinigame: true,
    baseFightDifficulty: 2.95,
  },
  divine: {
    id: 'divine',
    rank: 7,
    label: 'Thần Vương',
    color: '#f8fafc',
    accentColor: '#fde68a',
    bgTint: 'rgba(253, 230, 138, 0.22)',
    hexPrimary: 0xf8fafc,
    hexAccent: 0xfde68a,
    rollQualityFactor: 4.5,
    rollRodFactor: 2.5,
    requiresTensionMinigame: true,
    baseFightDifficulty: 3.8,
  },
  eternal: {
    id: 'eternal',
    rank: 8,
    label: 'Vĩnh Hằng',
    color: '#e879f9',
    accentColor: '#fde047',
    bgTint: 'rgba(232, 121, 249, 0.22)',
    hexPrimary: 0xe879f9,
    hexAccent: 0xfde047,
    rollQualityFactor: 5,
    rollRodFactor: 2.8,
    requiresTensionMinigame: true,
    baseFightDifficulty: 4.75,
  },
};

export const RARITY_LABELS: Record<Rarity, string> = {
  common: RARITY_REGISTRY.common.label,
  rare: RARITY_REGISTRY.rare.label,
  epic: RARITY_REGISTRY.epic.label,
  legendary: RARITY_REGISTRY.legendary.label,
  defiant: RARITY_REGISTRY.defiant.label,
  sovereign: RARITY_REGISTRY.sovereign.label,
  divine: RARITY_REGISTRY.divine.label,
  eternal: RARITY_REGISTRY.eternal.label,
};

export interface RodVisualTheme {
  rodHex: number;
  lightHex: number;
  reelHex: number;
  auraHex?: number;
  hasAstralRing?: boolean;
}

export interface RodConfig {
  id: string;
  tier: number;
  name: string;
  description: string;
  coinPrice: number;
  rarity: Rarity;
  sprite: string;
  shadowBonus: number; // Boost weight for large shadows & rare/epic/legendary/mythic fish
  reactionBonusMs: number; // Widens reaction window (ms)
  biteSpeedBonus: number; // Reduces wait time until bite (0 to 0.65)
  castRangePx: number; // Max power-cast distance when holding Space
  tensionPower: number; // Pulling strength & line resilience in Tension Bar minigame
  visual: RodVisualTheme;
}

export const FISHING_RODS: Record<string, RodConfig> = {
  rod_twig: {
    id: 'rod_twig',
    tier: 1,
    name: 'Cần Cành Cây',
    description: 'Cần câu mộc mạc uốn từ nhánh cây khô nhặt ven hồ. Phù hợp câu các loài cá nhỏ bóng 1-2.',
    coinPrice: 60,
    rarity: 'common',
    sprite: 'rod:twig:#8b5a2b',
    shadowBonus: 0,
    reactionBonusMs: 0,
    biteSpeedBonus: 0,
    castRangePx: 96,
    tensionPower: 1.0,
    visual: { rodHex: 0x854d0e, lightHex: 0xa16207, reelHex: 0x713f12 },
  },
  rod_wooden: {
    id: 'rod_wooden',
    tier: 2,
    name: 'Cần Gỗ Mộc',
    description: 'Thân gỗ thông đánh bóng kèm dây cước bền chắc, tăng tỷ lệ bóng 2-3 và phản xạ ổn định.',
    coinPrice: 350,
    rarity: 'common',
    sprite: 'rod:wooden:#b47547',
    shadowBonus: 0.25,
    reactionBonusMs: 60,
    biteSpeedBonus: 0.08,
    castRangePx: 115,
    tensionPower: 1.35,
    visual: { rodHex: 0xb45309, lightHex: 0xd97706, reelHex: 0x451a03 },
  },
  rod_fiberglass: {
    id: 'rod_fiberglass',
    tier: 3,
    name: 'Cần Sợi Thủy Tinh',
    description: 'Sợi thủy tinh cao cấp dẻo dai đàn hồi. Tăng mạnh cơ hội chạm trán các loài cá bóng 3-4.',
    coinPrice: 1200,
    rarity: 'rare',
    sprite: 'rod:fiberglass:#06b6d4',
    shadowBonus: 0.6,
    reactionBonusMs: 140,
    biteSpeedBonus: 0.15,
    castRangePx: 138,
    tensionPower: 1.85,
    visual: { rodHex: 0x0284c7, lightHex: 0x38bdf8, reelHex: 0xe2e8f0 },
  },
  rod_pro_carbon: {
    id: 'rod_pro_carbon',
    tier: 4,
    name: 'Cần Carbon Chuyên Nghiệp',
    description:
      'Sợi carbon đúc nhiệt siêu nhẹ, độ nhạy cao. Nới rộng thời gian phản xạ +250ms, săn cá bóng 4-5.',
    coinPrice: 3800,
    rarity: 'epic',
    sprite: 'rod:carbon:#334155',
    shadowBonus: 1.0,
    reactionBonusMs: 250,
    biteSpeedBonus: 0.25,
    castRangePx: 162,
    tensionPower: 2.45,
    visual: { rodHex: 0x1e293b, lightHex: 0x475569, reelHex: 0xf59e0b },
  },
  rod_golden_legend: {
    id: 'rod_golden_legend',
    tier: 5,
    name: 'Cần Vàng Thần Thoại',
    description:
      'Mạ vàng hoàng gia 24K nạm ngọc trai lấp lánh. Thu hút đặc biệt các loài thủy quái bóng 5 và bóng 6 vương miện!',
    coinPrice: 12500,
    rarity: 'legendary',
    sprite: 'rod:golden:#f59e0b',
    shadowBonus: 1.6,
    reactionBonusMs: 400,
    biteSpeedBonus: 0.35,
    castRangePx: 185,
    tensionPower: 3.15,
    visual: { rodHex: 0xf59e0b, lightHex: 0xfef08a, reelHex: 0xfbbf24, auraHex: 0xfef08a },
  },
  rod_abyssal: {
    id: 'rod_abyssal',
    tier: 6,
    name: 'Cần Biển Sâu Ma Thuật',
    description:
      'Chế tác từ xương cổ long ngàn năm phát quang lân tinh tím. Cá cắn mồi siêu nhanh, tối đa cơ hội bắt Leviathan!',
    coinPrice: 28000,
    rarity: 'sovereign',
    sprite: 'rod:abyssal:#8b5cf6',
    shadowBonus: 2.2,
    reactionBonusMs: 550,
    biteSpeedBonus: 0.5,
    castRangePx: 205,
    tensionPower: 3.9,
    visual: { rodHex: 0x581c87, lightHex: 0xc084fc, reelHex: 0x06b6d4, auraHex: 0x06b6d4 },
  },
  rod_divine_radiance: {
    id: 'rod_divine_radiance',
    tier: 7,
    name: 'Cần Thánh Quang Thần Vương',
    description:
      'Đúc từ bạch kim bắc cực khảm thánh ngọc và dây tơ thiên tằm vạn cân. Chế ngự nhẹ nhàng các thần thú bậc Thần Vương!',
    coinPrice: 65000,
    rarity: 'divine',
    sprite: 'rod:divine:#f8fafc',
    shadowBonus: 3.0,
    reactionBonusMs: 680,
    biteSpeedBonus: 0.55,
    castRangePx: 230,
    tensionPower: 4.9,
    visual: { rodHex: 0xe2e8f0, lightHex: 0xfef08a, reelHex: 0x38bdf8, auraHex: 0xfde68a },
  },
  rod_eternal_cosmos: {
    id: 'rod_eternal_cosmos',
    tier: 8,
    name: 'Cần Tinh Hà Vĩnh Hằng',
    description:
      'Thần khí tối thượng rèn từ hắc kim hư không và lõi kim cương đa sắc. Sở hữu tầm quăng cực đại và tinh hoàn trấn áp mọi Cá Thần Vĩnh Hằng!',
    coinPrice: 150000,
    rarity: 'eternal',
    sprite: 'rod:eternal:#e879f9',
    shadowBonus: 4.0,
    reactionBonusMs: 820,
    biteSpeedBonus: 0.62,
    castRangePx: 260,
    tensionPower: 6.2,
    visual: {
      rodHex: 0x3b0764,
      lightHex: 0xe879f9,
      reelHex: 0xfde047,
      auraHex: 0xe879f9,
      hasAstralRing: true,
    },
  },
};

/** Normalizes any rod identifier or sprite string into a valid canonical RodConfig id */
export function normalizeRodId(rod?: string | null): string {
  if (!rod) return 'rod_twig';
  if (Object.hasOwn(FISHING_RODS, rod)) return rod;
  const match = Object.values(FISHING_RODS).find(
    (r) =>
      r.sprite === rod ||
      rod.includes(r.id.replace(/^rod_/, '')) ||
      rod.includes(r.sprite.split(':')[1] ?? '__'),
  );
  if (match) return match.id;
  return 'rod_twig';
}

export interface SwordConfig {
  id: string;
  name: string;
  description: string;
  coinPrice: number;
  rarity: Rarity;
  sprite: string;
  damage: number;
  sheathColor?: string;
  bladeColor?: string;
  glowColor?: string;
  auraEffect?:
    | 'gleam'
    | 'wind'
    | 'flame'
    | 'frost'
    | 'dragon'
    | 'crystal'
    | 'thunder'
    | 'quake'
    | 'moon'
    | 'turtle'
    | 'spirit'
    | 'star'
    | 'light'
    | 'shadow';
  /** What kind of weapon it is; a sword when nothing is said. All of them are carried in the one `sword` place. */
  family?: WeaponFamily;
}

export const WEAPON_FAMILIES = {
  sword: 'Kiếm',
  spear: 'Thương',
  axe: 'Rìu lớn',
  twin: 'Song đao',
  shield: 'Kiếm khiên',
  staff: 'Pháp trượng',
  bow: 'Cung',
  dagger: 'Dao găm',
  boomerang: 'Boomerang',
  flail: 'Chùy xích',
  mace: 'Chùy',
  whip: 'Roi',
  wand: 'Đũa phép',
} as const;
export type WeaponFamily = keyof typeof WEAPON_FAMILIES;
export const weaponFamily = (id: string | null | undefined): WeaponFamily =>
  SWORDS[normalizeSwordId(id)]?.family ?? 'sword';

export const SWORDS: Record<string, SwordConfig> = {
  sword_training: {
    id: 'sword_training',
    name: 'Kiếm Tập Sự',
    description: 'Thanh kiếm gỗ trúc mộc mạc của đệ tử võ đường, vác chéo sau lưng gọn gàng phong trần.',
    coinPrice: 50,
    rarity: 'common',
    sprite: 'sword:training:#d9bea2',
    damage: 12,
    sheathColor: '#854d0e',
    bladeColor: '#d9bea2',
  },
  sword_iron: {
    id: 'sword_iron',
    name: 'Kiếm Sắt Rèn',
    description:
      'Lưỡi thép tôi luyện sáng loáng, bao da đen viền đồng, chuôi kiếm gắn dải lụa đỏ thắm vác chéo lưng hiệp khách.',
    coinPrice: 180,
    rarity: 'rare',
    sprite: 'sword:iron:#c3dfed',
    damage: 22,
    sheathColor: '#1e293b',
    bladeColor: '#e2e8f0',
    glowColor: '#94a3b8',
    auraEffect: 'gleam',
  },
  sword_crystal: {
    id: 'sword_crystal',
    name: 'Huyền Tinh Kiếm',
    description: 'Đúc từ pha lê Hang Ngọc lấp lánh lam ngọc, tỏa hào quang thanh khiết khi mang sau lưng.',
    coinPrice: 650,
    rarity: 'epic',
    sprite: 'sword:crystal:#8af5de',
    damage: 36,
    sheathColor: '#0f766e',
    bladeColor: '#5eead4',
    glowColor: '#2dd4bf',
    auraEffect: 'crystal',
  },
  sword_ancient: {
    id: 'sword_ancient',
    name: 'Cổ Kiếm Trảm Long',
    description:
      'Thanh kiếm cổ đại khắc hoa văn rồng vàng, chuôi kiếm nạm ngọc tỏa khí phách anh hùng kiếm hiệp.',
    coinPrice: 2800,
    rarity: 'legendary',
    sprite: 'sword:ancient:#f59e0b',
    damage: 55,
    sheathColor: '#78350f',
    bladeColor: '#fbbf24',
    glowColor: '#fde047',
    auraEffect: 'dragon',
  },
  sword_flame: {
    id: 'sword_flame',
    name: 'Xích Hỏa Thần Kiếm',
    description: 'Thần kiếm nung trong hỏa diệm ngàn năm, tỏa ánh lửa hồng rực rỡ và tàn tro bay bổng.',
    coinPrice: 8500,
    rarity: 'defiant',
    sprite: 'sword:flame:#ef4444',
    damage: 75,
    sheathColor: '#991b1b',
    bladeColor: '#f87171',
    glowColor: '#f97316',
    auraEffect: 'flame',
  },
  sword_frost: {
    id: 'sword_frost',
    name: 'Hàn Băng Thần Kiếm',
    description: 'Kiếm băng vạn năm từ đỉnh tuyết sơn, sương lạnh tỏa quanh chuôi kiếm tựa tiên hiệp.',
    coinPrice: 12000,
    rarity: 'sovereign',
    sprite: 'sword:frost:#38bdf8',
    damage: 98,
    sheathColor: '#0369a1',
    bladeColor: '#bae6fd',
    glowColor: '#38bdf8',
    auraEffect: 'frost',
  },
  spear_iron: {
    id: 'spear_iron',
    family: 'spear',
    name: 'Thiết Thương',
    description:
      'Mũi thép ba cạnh trên cán gỗ sồi, chùm tua đỏ che mắt đối thủ. Giữ địch ngoài tầm rồi đâm xuyên hàng.',
    coinPrice: 320,
    rarity: 'rare',
    sprite: 'spear:steel:#cbd5e1',
    damage: 25,
    sheathColor: '#7a4a24',
    bladeColor: '#e2e8f0',
    glowColor: '#dc2626',
    auraEffect: 'gleam',
  },
  spear_dragon: {
    id: 'spear_dragon',
    family: 'spear',
    name: 'Lôi Long Thương',
    description:
      'Đầu rồng ngậm lưỡi thương, sấm chạy dọc thân cán. Bí kíp gọi chín tầng sét giáng quanh người.',
    coinPrice: 8800,
    rarity: 'defiant',
    sprite: 'spear:dragon:#facc15',
    damage: 74,
    sheathColor: '#1e1b4b',
    bladeColor: '#fef08a',
    glowColor: '#818cf8',
    auraEffect: 'thunder',
  },
  axe_mountain: {
    id: 'axe_mountain',
    family: 'axe',
    name: 'Rìu Khai Sơn',
    description: 'Lưỡi rìu bản rộng của tiều phu núi đá, nặng tay mà chắc đòn, bổ một nhát vang cả hang.',
    coinPrice: 780,
    rarity: 'epic',
    sprite: 'axe:mountain:#94a3b8',
    damage: 39,
    sheathColor: '#5b3a21',
    bladeColor: '#cbd5e1',
    glowColor: '#b45309',
    auraEffect: 'gleam',
  },
  axe_quake: {
    id: 'axe_quake',
    family: 'axe',
    name: 'Địa Chấn Cự Phủ',
    description:
      'Hai lưỡi đá nham thạch nứt sáng, mỗi cú bổ làm mặt đất nứt toác. Bí kíp chẻ đôi cả hang núi.',
    coinPrice: 12500,
    rarity: 'sovereign',
    sprite: 'axe:quake:#f59e0b',
    damage: 96,
    sheathColor: '#292524',
    bladeColor: '#78716c',
    glowColor: '#fb923c',
    auraEffect: 'quake',
  },
  twin_swallow: {
    id: 'twin_swallow',
    family: 'twin',
    name: 'Song Đao Yến Vĩ',
    description:
      'Cặp đao mỏng cong như đuôi én, mỗi tay một lưỡi, nhanh đến mức địch chỉ kịp nghe tiếng gió.',
    coinPrice: 900,
    rarity: 'epic',
    sprite: 'twin:swallow:#a3e4d7',
    damage: 42,
    sheathColor: '#134e4a',
    bladeColor: '#d1fae5',
    glowColor: '#34d399',
    auraEffect: 'gleam',
  },
  twin_moon: {
    id: 'twin_moon',
    family: 'twin',
    name: 'Song Nguyệt Ảnh Đao',
    description:
      'Hai vầng trăng khuyết tím bạc, chém tới đâu bóng trăng theo tới đó. Bí kíp múa liên hoàn không dứt.',
    coinPrice: 9200,
    rarity: 'defiant',
    sprite: 'twin:moon:#c4b5fd',
    damage: 73,
    sheathColor: '#3b0764',
    bladeColor: '#ede9fe',
    glowColor: '#a78bfa',
    auraEffect: 'moon',
  },
  shield_bronze: {
    id: 'shield_bronze',
    family: 'shield',
    name: 'Kiếm Khiên Đông Sơn',
    description: 'Kiếm ngắn đi cùng khiên tròn đúc hoa văn trống đồng. Đỡ trước, đánh sau.',
    coinPrice: 360,
    rarity: 'rare',
    sprite: 'shield:bronze:#d97706',
    damage: 24,
    sheathColor: '#78350f',
    bladeColor: '#e5e7eb',
    glowColor: '#d97706',
    auraEffect: 'gleam',
  },
  shield_turtle: {
    id: 'shield_turtle',
    family: 'shield',
    name: 'Kim Quy Kiếm Thuẫn',
    description: 'Mai Rùa Vàng hồ Gươm làm khiên, kiếm ngọc làm nanh. Bí kíp dựng mai thần che chở chủ nhân.',
    coinPrice: 9000,
    rarity: 'defiant',
    sprite: 'shield:turtle:#fbbf24',
    damage: 74,
    sheathColor: '#14532d',
    bladeColor: '#bbf7d0',
    glowColor: '#fcd34d',
    auraEffect: 'turtle',
  },
  staff_spirit: {
    id: 'staff_spirit',
    family: 'staff',
    name: 'Trượng Linh Mộc',
    description: 'Nhánh cổ thụ cuộn quanh viên ngọc lá, bắn linh khí từ xa và gom lại nội lực cho chủ.',
    coinPrice: 820,
    rarity: 'epic',
    sprite: 'staff:spirit:#86efac',
    damage: 39,
    sheathColor: '#6b4423',
    bladeColor: '#bbf7d0',
    glowColor: '#4ade80',
    auraEffect: 'spirit',
  },
  staff_star: {
    id: 'staff_star',
    family: 'staff',
    name: 'Tinh Tú Pháp Trượng',
    description: 'Vành sao quay quanh lõi thiên thạch. Bí kíp mở trời gọi mưa sao rơi xuống đầu địch.',
    coinPrice: 11800,
    rarity: 'sovereign',
    sprite: 'staff:star:#93c5fd',
    damage: 97,
    sheathColor: '#1e1b4b',
    bladeColor: '#e0e7ff',
    glowColor: '#60a5fa',
    auraEffect: 'star',
  },
  bow_hunter: {
    id: 'bow_hunter',
    family: 'bow',
    name: 'Cung Thợ Săn',
    description: 'Cung gỗ dâu quấn da, dây gai bền. Càng đứng xa mũi tên càng đau.',
    coinPrice: 340,
    rarity: 'rare',
    sprite: 'bow:hunter:#b45309',
    damage: 22,
    sheathColor: '#78350f',
    bladeColor: '#d6a56b',
    glowColor: '#92400e',
    auraEffect: 'gleam',
  },
  bow_light: {
    id: 'bow_light',
    family: 'bow',
    name: 'Linh Quang Thần Cung',
    description:
      'Cánh cung lông phượng, dây bằng nắng sớm, tên tự hiện khi kéo. Bí kíp bắn vạn mũi xuyên mây.',
    coinPrice: 9600,
    rarity: 'defiant',
    sprite: 'bow:light:#fde68a',
    damage: 70,
    sheathColor: '#92400e',
    bladeColor: '#fffbeb',
    glowColor: '#fde047',
    auraEffect: 'light',
  },
  dagger_night: {
    id: 'dagger_night',
    family: 'dagger',
    name: 'Đoản Đao Dạ Ảnh',
    description:
      'Lưỡi đen viền đỏ, rút ra là đèn đuốc chùng xuống. Bí kíp tan vào bóng tối, để lại năm cái bóng chém đan chéo.',
    coinPrice: 9400,
    rarity: 'defiant',
    sprite: 'dagger:night:#fb7185',
    damage: 73,
    sheathColor: '#1c1522',
    bladeColor: '#4b4460',
    glowColor: '#fb3f6c',
    auraEffect: 'shadow',
  },
  boomerang_wind: {
    id: 'boomerang_wind',
    family: 'boomerang',
    name: 'Boomerang Gió Nam',
    description: 'Cánh gỗ lim uốn cong, ném đi rồi tự quay về tay. Trúng cả lượt đi lẫn lượt về.',
    coinPrice: 360,
    rarity: 'rare',
    sprite: 'boomerang:wind:#e0a35b',
    damage: 20,
    sheathColor: '#7a4a24',
    bladeColor: '#c98a4b',
    glowColor: '#38bdf8',
    auraEffect: 'gleam',
  },
  flail_spike: {
    id: 'flail_spike',
    family: 'flail',
    name: 'Chùy Xích Gai',
    description:
      'Quả cầu gai nối cán bằng xích sắt, càng vung càng nặng. Quay đủ vòng rồi nện thì ai cũng choáng.',
    coinPrice: 980,
    rarity: 'epic',
    sprite: 'flail:spike:#94a3b8',
    damage: 44,
    sheathColor: '#4a3527',
    bladeColor: '#aab4c3',
    glowColor: '#f97316',
    auraEffect: 'gleam',
  },
  mace_iron: {
    id: 'mace_iron',
    family: 'mace',
    name: 'Thiết Chùy Sáu Cánh',
    description: 'Đầu chùy sáu cánh thép đặc, không cần sắc vẫn móp giáp.',
    coinPrice: 540,
    rarity: 'rare',
    sprite: 'mace:iron:#cbd5e1',
    damage: 33,
    sheathColor: '#5b3a21',
    bladeColor: '#b8c2cf',
    glowColor: '#e2b84a',
    auraEffect: 'gleam',
  },
  whip_serpent: {
    id: 'whip_serpent',
    family: 'whip',
    name: 'Roi Mãng Xà',
    description: 'Roi da bện dài gần hai sải tay, quất nghe nổ giòn. Đòn mạnh quấn lấy quái rồi kéo về.',
    coinPrice: 680,
    rarity: 'epic',
    sprite: 'whip:serpent:#a3542e',
    damage: 36,
    sheathColor: '#3b2414',
    bladeColor: '#8a4b2a',
    glowColor: '#f59e0b',
    auraEffect: 'gleam',
  },
  boomerang_storm: {
    id: 'boomerang_storm',
    family: 'boomerang',
    name: 'Phong Luân Bão Tố',
    description:
      'Bánh xe gió ba cánh, ném đi nghe như giông sắp tới. Bí kíp cho nó lượn quanh mình bốn vòng, càng xa càng dữ.',
    coinPrice: 8900,
    rarity: 'defiant',
    sprite: 'boomerang:storm:#5eead4',
    damage: 60,
    sheathColor: '#134e4a',
    bladeColor: '#8fb8c4',
    glowColor: '#2dd4bf',
    auraEffect: 'wind',
  },
  flail_meteor: {
    id: 'flail_meteor',
    family: 'flail',
    name: 'Chùy Xích Thiên Thạch',
    description:
      'Hòn đá rơi từ trời, trong lòng còn đỏ lửa. Bí kíp quay ba vòng rồi gọi cả một ngôi sao băng xuống theo.',
    coinPrice: 12200,
    rarity: 'sovereign',
    sprite: 'flail:meteor:#fb923c',
    damage: 94,
    sheathColor: '#3a2430',
    bladeColor: '#5b4a5e',
    glowColor: '#ff7a2f',
    auraEffect: 'flame',
  },
  mace_thunder: {
    id: 'mace_thunder',
    family: 'mace',
    name: 'Lôi Cổ Thần Chùy',
    description: 'Dùi của trống sấm. Bí kíp nện đất ba hồi, hồi nào trời cũng đánh đáp lại một lượt sét.',
    coinPrice: 9000,
    rarity: 'defiant',
    sprite: 'mace:thunder:#fde047',
    damage: 72,
    sheathColor: '#312e81',
    bladeColor: '#8b8fc7',
    glowColor: '#fde047',
    auraEffect: 'thunder',
  },
  whip_jade: {
    id: 'whip_jade',
    family: 'whip',
    name: 'Roi Thanh Xà',
    description:
      'Từng đốt ngọc nối nhau thành thân rắn. Bí kíp thả con rắn ra, nó cuộn quanh cả đám rồi siết lại.',
    coinPrice: 9100,
    rarity: 'defiant',
    sprite: 'whip:jade:#4ade80',
    damage: 72,
    sheathColor: '#14402c',
    bladeColor: '#34a06a',
    glowColor: '#86efac',
    auraEffect: 'spirit',
  },
  wand_aurora: {
    id: 'wand_aurora',
    family: 'wand',
    name: 'Đũa Phép Cực Quang',
    description: 'Mảnh băng giữ trọn một đêm cực quang. Bí kíp kéo cả bầu trời xuống thành từng dải sáng.',
    coinPrice: 9500,
    rarity: 'defiant',
    sprite: 'wand:aurora:#a5b4fc',
    damage: 73,
    sheathColor: '#312e55',
    bladeColor: '#cbd5f5',
    glowColor: '#7dd3fc',
    auraEffect: 'frost',
  },
  wand_dawn: {
    id: 'wand_dawn',
    family: 'wand',
    name: 'Đũa Phép Sao Mai',
    description: 'Nhánh mận già ngậm một ngôi sao nhỏ. Vẩy nhẹ là tia sáng bay đi, khỏi cần đọc thần chú.',
    coinPrice: 700,
    rarity: 'epic',
    sprite: 'wand:dawn:#f9a8d4',
    damage: 37,
    sheathColor: '#5b3a4e',
    bladeColor: '#e9d5b8',
    glowColor: '#f472b6',
    auraEffect: 'gleam',
  },
};

/** Normalizes any sword identifier or sprite string into a valid canonical SwordConfig id */
export function normalizeSwordId(sword?: string | null): string {
  if (!sword) return 'sword_training';
  // Whoever has become somebody else has no sword of their own; see `souls.ts`.
  if (Object.hasOwn(SWORDS, sword) || sword.startsWith('soul_')) return sword;
  const drawn = Object.values(SWORDS).find((s) => s.sprite === sword);
  if (drawn) return drawn.id;
  if (sword === 'training' || sword.includes('training')) return 'sword_training';
  if (sword === 'iron' || sword.includes('iron')) return 'sword_iron';
  if (sword === 'crystal' || sword.includes('crystal')) return 'sword_crystal';
  if (sword.includes('ancient')) return 'sword_ancient';
  if (sword.includes('flame')) return 'sword_flame';
  if (sword.includes('frost')) return 'sword_frost';
  return 'sword_training';
}

export type SeaZoneAccess = 'shallows' | 'coastal' | 'open_sea' | 'abyss';

export interface BoatConfig {
  id: string;
  name: string;
  description: string;
  coinPrice: number;
  rarity: Rarity;
  sprite: string;
  speed: number; // movement speed (pixels/sec) when mounted on water
  seaZoneAccess: SeaZoneAccess;
  wakeColor?: string;
  longHull?: boolean;
  perk?: { kind: 'sonar'; reductionPct: number } | { kind: 'moonlight'; reactionMs: number };
}

export function boatPerkLabel({ perk }: BoatConfig): string {
  if (!perk) return '';
  return perk.kind === 'sonar'
    ? `Sonar · Giảm ${perk.reductionPct}% thời gian chờ bóng cá ngoài khơi`
    : `Ánh trăng · Thêm ${perk.reactionMs} ms để giật cần ngoài khơi`;
}

export const BOATS: Record<string, BoatConfig> = {
  boat_coracle: {
    id: 'boat_coracle',
    name: 'Thuyền Thúng Nan Tre',
    description:
      'Thuyền thúng đan từ nan tre trét dầu rái truyền thống Nam Bộ. Nhẹ nhàng, bền bỉ, dạo êm ả vùng đầm lầy và cửa sông ven bờ.',
    coinPrice: 1500,
    rarity: 'common',
    sprite: 'boat:coracle:#8b5a2b',
    speed: 130,
    seaZoneAccess: 'shallows',
    wakeColor: '#bae6fd',
  },
  boat_sampan: {
    id: 'boat_sampan',
    name: 'Thuyền Gỗ Tam Bản',
    description:
      'Thuyền gỗ ba lá vững chãi lướt sóng êm ái, có mui lá dừa che nắng mưa. Đủ chắc chắn để vượt sóng ra các rạn san hô ven biển.',
    coinPrice: 6000,
    rarity: 'rare',
    sprite: 'boat:sampan:#b47547',
    speed: 170,
    seaZoneAccess: 'coastal',
    wakeColor: '#38bdf8',
  },
  boat_noel: {
    id: 'boat_noel',
    name: 'Tam Bản Đêm Noel',
    description:
      'Thuyền ba lá khoác áo đỏ trắng, mũi thuyền dựng cây thông lấp lánh, mạn thuyền viền đèn màu. Chèo ra các rạn san hô ven biển vẫn tốt.',
    coinPrice: 9500,
    rarity: 'rare',
    sprite: 'boat:noel:#c8202c',
    speed: 180,
    seaZoneAccess: 'coastal',
    wakeColor: '#e0f2fe',
  },
  boat_cutter: {
    id: 'boat_cutter',
    name: 'Ca Nô Composite Cao Tốc',
    description:
      'Ca nô thân sợi composite gắn động cơ công suất cao, lướt sóng xé gió với vệt bọt tuyết trắng xóa. Thoải mái vươn ra toàn bộ vịnh biển khơi.',
    coinPrice: 22000,
    rarity: 'epic',
    sprite: 'boat:cutter:#0284c7',
    speed: 230,
    seaZoneAccess: 'open_sea',
    wakeColor: '#e0f2fe',
  },
  boat_trawler: {
    id: 'boat_trawler',
    name: 'Tàu Viễn Dương Hoàng Kim',
    description:
      'Tàu đánh cá đại dương kiên cố bọc đồng, trang bị đèn cao áp rọi biển đêm và radar định vị. Khắc tinh bão tố, tiến thẳng vào Rãnh Biển Sâu săn cá Thần Thoại!',
    coinPrice: 65000,
    rarity: 'legendary',
    sprite: 'boat:trawler:#f59e0b',
    speed: 270,
    seaZoneAccess: 'abyss',
    wakeColor: '#fef08a',
    longHull: true,
  },
  boat_manta: {
    id: 'boat_manta',
    name: 'Song Thân Hải Yến',
    description: 'Hai thân tàu xanh ngọc ôm sát mặt nước, đài sonar dò đàn cá dưới sóng.',
    coinPrice: 98000,
    rarity: 'defiant',
    sprite: 'boat:manta:#0dbfae',
    speed: 315,
    seaZoneAccess: 'abyss',
    longHull: true,
    perk: { kind: 'sonar', reductionPct: 25 },
  },
  boat_luna: {
    id: 'boat_luna',
    name: 'Du Thuyền Nguyệt Liên',
    description: 'Đèn sen hồng soi mũi thuyền, vầng trăng dát vàng nâng viên ngọc tím ở đuôi.',
    coinPrice: 115000,
    rarity: 'sovereign',
    sprite: 'boat:luna:#8944cb',
    speed: 290,
    seaZoneAccess: 'abyss',
    longHull: true,
    perk: { kind: 'moonlight', reactionMs: 450 },
  },
  // The four boats the game began with, redrawn for those who miss them: the same worth as those that followed.
  boat_old_kayak: {
    id: 'boat_old_kayak',
    name: 'Kayak Lam Ngày Đầu',
    description: 'Chiếc kayak xanh của những ngày đầu ra sông, khoang lái ôm gọn người chèo.',
    coinPrice: 1500,
    rarity: 'common',
    sprite: 'boat:old_kayak:#3b8ccf',
    speed: 130,
    seaZoneAccess: 'shallows',
    wakeColor: '#bae6fd',
  },
  boat_old_wood: {
    id: 'boat_old_wood',
    name: 'Xuồng Gỗ Ngày Đầu',
    description: 'Xuồng gỗ đỏ sẫm viền dày, treo phao trắng và phao cứu sinh như thuở mới mở bến.',
    coinPrice: 6000,
    rarity: 'rare',
    sprite: 'boat:old_wood:#63303a',
    speed: 170,
    seaZoneAccess: 'coastal',
    wakeColor: '#38bdf8',
  },
  boat_old_speed: {
    id: 'boat_old_speed',
    name: 'Ca Nô Lam Ngày Đầu',
    description: 'Ca nô mũi tròn viền phao xanh, ghế gỗ nâu và cỗ máy trắng to phía đuôi.',
    coinPrice: 22000,
    rarity: 'epic',
    sprite: 'boat:old_speed:#3d8fdd',
    speed: 230,
    seaZoneAccess: 'open_sea',
    wakeColor: '#e0f2fe',
  },
  boat_old_steam: {
    id: 'boat_old_steam',
    name: 'Tàu Hơi Nước Ngày Đầu',
    description: 'Tàu đen viền trắng, buồng lái tròn và ống khói ba đai vàng rọi đèn qua Rãnh Biển Sâu.',
    coinPrice: 65000,
    rarity: 'legendary',
    sprite: 'boat:old_steam:#262c3c',
    speed: 270,
    seaZoneAccess: 'abyss',
    wakeColor: '#fef08a',
    longHull: true,
  },
};

/** Normalizes any boat identifier or sprite string into a valid canonical BoatConfig id */
export function normalizeBoatId(boat?: string | null): string | null {
  if (!boat) return null;
  if (Object.hasOwn(BOATS, boat)) return boat;
  if (boat.includes('coracle')) return 'boat_coracle';
  if (boat.includes('sampan')) return 'boat_sampan';
  if (boat.includes('cutter')) return 'boat_cutter';
  if (boat.includes('trawler')) return 'boat_trawler';
  if (boat.includes('noel')) return 'boat_noel';
  const match = Object.values(BOATS).find((b) => b.sprite === boat);
  if (match) return match.id;
  return null;
}

export interface ItemDefinitionSeed {
  id: string;
  type: ItemType;
  name: string;
  description: string;
  rarity: Rarity;
  coinPrice: number;
  /** Sprite key used by the client renderer. */
  sprite: string;
  slot?: ClothingSlot;
  /** Furniture footprint in apartment tiles. */
  size?: { w: number; h: number };
  /** Apartment score contribution for furniture. */
  decor?: number;
}

/** A vehicle is as rare as it is dear, like everything else that is sold. */
const vehicleRarity = (price: number): Rarity =>
  price < 500
    ? 'common'
    : price < 1500
      ? 'rare'
      : price < 4000
        ? 'epic'
        : price < 12_000
          ? 'legendary'
          : 'defiant';

export const ITEM_SEEDS: ItemDefinitionSeed[] = [
  // fishing rods
  ...Object.values(FISHING_RODS).map((r) => ({
    id: r.id,
    type: 'rod' as const,
    slot: 'rod' as const,
    name: r.name,
    description: r.description,
    rarity: r.rarity,
    coinPrice: r.coinPrice,
    sprite: r.sprite,
  })),
  // vehicles
  ...Object.values(VEHICLES).map((v) => ({
    id: v.id,
    type: 'vehicle' as const,
    slot: 'vehicle' as const,
    name: v.name,
    description: v.description
      ? `${v.description} Tốc độ ${v.speed} px/s. V để lên/xuống xe.`
      : `Chạy nhanh gấp ${(v.speed / 150).toFixed(1)} lần đi bộ trên đường. V để lên / xuống xe.`,
    rarity: vehicleRarity(v.price),
    coinPrice: v.price,
    sprite: v.id,
  })),
  ...Object.values(BOATS).map((b) => ({
    id: b.id,
    type: 'boat' as const,
    slot: 'boat' as const,
    name: b.name,
    description: b.perk ? `${b.description} ${boatPerkLabel(b)}.` : b.description,
    rarity: b.rarity,
    coinPrice: b.coinPrice,
    sprite: b.sprite,
  })),
  // martial swords (vác chéo người hiệp khách)
  ...Object.values(SWORDS).map((s) => ({
    id: s.id,
    type: 'sword' as const,
    slot: 'sword' as const,
    name: s.name,
    description: s.description,
    rarity: s.rarity,
    coinPrice: s.coinPrice,
    sprite: s.sprite,
  })),
  // garments of the 3D person; worn through the wardrobe, so they take no slot
  ...PERSON_WEAR.flatMap(({ id, name, sold }) =>
    sold
      ? [
          {
            id: wearItemId(id),
            type: 'clothing' as const,
            name,
            description: sold.blurb,
            rarity: sold.rarity,
            coinPrice: sold.price,
            sprite: `wear:${id}`,
          },
        ]
      : [],
  ),
  ...ACCESSORY_SEEDS,
  // clothing: hats
  {
    id: 'hat_beanie_plum',
    type: 'clothing',
    slot: 'hat',
    sprite: 'beanie:#7a4b8c',
    name: 'Mũ Len Mận Chín',
    rarity: 'common',
    coinPrice: 120,
    description: 'Mũ len ấm áp cho những ngày trời trở gió bên bờ hồ.',
  },
  {
    id: 'hat_cap_mint',
    type: 'clothing',
    slot: 'hat',
    sprite: 'cap:#3e9b7a',
    name: 'Mũ Lưỡi Trai Bạc Hà',
    rarity: 'common',
    coinPrice: 150,
    description: 'Chiếc mũ lưỡi trai năng động che nắng khi đi câu cá.',
  },
  {
    id: 'hat_chef',
    type: 'clothing',
    slot: 'hat',
    sprite: 'chef:#f7f4ee',
    name: 'Mũ Đầu Bếp Đáng Ngờ',
    rarity: 'rare',
    coinPrice: 420,
    description: 'Bạn chưa từng nấu ăn, nhưng chiếc mũ này lại tạo cảm giác đầu bếp thượng hạng.',
  },
  {
    id: 'hat_cone',
    type: 'clothing',
    slot: 'hat',
    sprite: 'cone:#ef7a3a',
    name: 'Nón Giao Thông Tinh Nghịch',
    rarity: 'epic',
    coinPrice: 1200,
    description: 'Một chiếc nón hình chóp giao thông nổi bật giữa đám đông.',
  },
  {
    id: 'hat_crown',
    type: 'clothing',
    slot: 'hat',
    sprite: 'crown:#e6b84a',
    name: 'Vương Miện Quý Phái',
    rarity: 'legendary',
    coinPrice: 4800,
    description: 'Tác phẩm hoàng gia bằng vàng nguyên chất khẳng định đẳng cấp quý tộc.',
  },
  {
    id: 'hat_cat_ears',
    type: 'clothing',
    slot: 'hat',
    sprite: 'cat_ears:#ec4899',
    name: 'Tai Mèo Anime Neon',
    rarity: 'rare',
    coinPrice: 650,
    description: 'Tai mèo Chibi 2 màu hồng phấn phát sáng cực dễ thương.',
  },
  {
    id: 'hat_straw_summer',
    type: 'clothing',
    slot: 'hat',
    sprite: 'straw_summer:#f59e0b',
    name: 'Mũ Cói Mùa Hè Thủy Thủ',
    rarity: 'common',
    coinPrice: 190,
    description: 'Chiếc mũ cói thắt ruy băng đỏ lý tưởng cho những chuyến câu bến tàu.',
  },
  {
    id: 'hat_witch_cosmic',
    type: 'clothing',
    slot: 'hat',
    sprite: 'witch_cosmic:#7c3aed',
    name: 'Mũ Phù Thủy Ngân Hà',
    rarity: 'epic',
    coinPrice: 1600,
    description: 'Mũ chóp tím huyền bí đính dải ngân hà và ngôi sao hoàng kim.',
  },
  {
    id: 'hat_beret_artist',
    type: 'clothing',
    slot: 'hat',
    sprite: 'beret_artist:#e11d48',
    name: 'Mũ Nồi Nghệ Sĩ Paris',
    rarity: 'rare',
    coinPrice: 480,
    description: 'Mũ beret dạ lãng mạn mang đậm chất thi vị đường phố.',
  },
  {
    id: 'hat_halo_angel',
    type: 'clothing',
    slot: 'aura',
    sprite: 'halo_angel:#facc15',
    name: 'Hào Quang Thiên Thần',
    rarity: 'legendary',
    coinPrice: 5500,
    description: 'Vòng hào quang vàng nguyên chất lơ lửng tỏa sáng thuần khiết.',
  },
  // clothing: tops
  {
    id: 'top_hoodie_coral',
    type: 'clothing',
    slot: 'top',
    sprite: 'hoodie:#e0735b',
    name: 'Áo Hoodie San Hô',
    rarity: 'common',
    coinPrice: 180,
    description: 'Áo khoác nỉ san hô ấm áp với túi kangaroo tiện lợi.',
  },
  {
    id: 'top_tee_sky',
    type: 'clothing',
    slot: 'top',
    sprite: 'tee:#6f9fe0',
    name: 'Áo Thun Bầu Trời',
    rarity: 'common',
    coinPrice: 140,
    description: 'Chiếc áo thun xanh da trời thanh lịch, thoáng mát suốt ngày dài.',
  },
  {
    id: 'top_raincoat',
    type: 'clothing',
    slot: 'top',
    sprite: 'raincoat:#e6c63a',
    name: 'Áo Mưa Bến Cảng',
    rarity: 'rare',
    coinPrice: 520,
    description: 'Áo mưa chống thấm chuyên dụng cho các cần thủ kiên cường dưới mưa.',
  },
  {
    id: 'top_suit',
    type: 'clothing',
    slot: 'top',
    sprite: 'suit:#2f3350',
    name: 'Âu Phục Phỏng Vấn',
    rarity: 'epic',
    coinPrice: 1500,
    description: 'Bộ vest chỉnh chu, lịch lãm cho những dịp trang trọng.',
  },
  {
    id: 'top_sweater_duck',
    type: 'clothing',
    slot: 'top',
    sprite: 'sweater:#3e9b7a',
    name: 'Áo Len Vịt Vàng',
    rarity: 'legendary',
    coinPrice: 5200,
    description: 'Áo len đan tay họa tiết chú vịt vàng biểu tượng của thị trấn.',
  },
  {
    id: 'top_kimono_sakura',
    type: 'clothing',
    slot: 'top',
    sprite: 'kimono:#f472b6',
    name: 'Yukata Hoa Anh Đào',
    rarity: 'rare',
    coinPrice: 680,
    description: 'Trang phục truyền thống Nhật Bản họa tiết hoa anh đào thanh nhã.',
  },
  {
    id: 'top_cyber_jacket',
    type: 'clothing',
    slot: 'top',
    sprite: 'cyber_jacket:#06b6d4',
    name: 'Áo Khoác Cyberpunk LED',
    rarity: 'epic',
    coinPrice: 1800,
    description: 'Áo khoác công nghệ tương lai viền đèn neon xanh cyan rực rỡ.',
  },
  {
    id: 'top_sailor_uniform',
    type: 'clothing',
    slot: 'top',
    sprite: 'sailor_uniform:#1e40af',
    name: 'Đồng Phục Thủy Thủ Anime',
    rarity: 'rare',
    coinPrice: 580,
    description: 'Áo thủy thủ cổ bẻ thắt nơ đỏ phong cách Chibi kinh điển.',
  },
  {
    id: 'top_overalls_cozy',
    type: 'clothing',
    slot: 'top',
    sprite: 'overalls:#2563eb',
    name: 'Yếm Denim Thợ Câu Phố Biển',
    rarity: 'common',
    coinPrice: 220,
    description: 'Quần yếm bò thời trang bền bỉ có túi riêng đựng mồi câu.',
  },
  // clothing: face
  {
    id: 'face_glasses',
    type: 'clothing',
    slot: 'face',
    sprite: 'glasses:#2b2320',
    name: 'Kính Tròn Trí Thức',
    rarity: 'common',
    coinPrice: 100,
    description: 'Gọng kính đen tròn cổ điển tôn lên vẻ thông thái.',
  },
  {
    id: 'face_shades',
    type: 'clothing',
    slot: 'face',
    sprite: 'shades:#1c1c28',
    name: 'Kính Râm Cực Ngầu',
    rarity: 'rare',
    coinPrice: 380,
    description: 'Kính râm đen sành điệu, bất chấp ngày hay đêm.',
  },
  {
    id: 'face_mustache',
    type: 'clothing',
    slot: 'mouth',
    sprite: 'mustache:#5a3a22',
    name: 'Ria Mép Quý Tộc',
    rarity: 'epic',
    coinPrice: 900,
    description: 'Hàng ria mép uốn cong lịch thiệp của một quý ông.',
  },
  {
    id: 'face_blush_anime',
    type: 'clothing',
    slot: 'mark',
    sprite: 'blush_anime:#f472b6',
    name: 'Má Hồng Trái Tim Anime',
    rarity: 'rare',
    coinPrice: 320,
    description: 'Hiệu ứng gò má ửng hồng long lanh hình trái tim Chibi ngọt ngào.',
  },
  {
    id: 'face_bandage',
    type: 'clothing',
    slot: 'mark',
    sprite: 'bandage:#fbbf24',
    name: 'Băng Dán Mũi Anime Hero',
    rarity: 'common',
    coinPrice: 120,
    description: 'Miếng băng cá nhân chéo mũi phong cách hoạt hình tràn đầy năng lượng.',
  },
  {
    id: 'face_eyepatch_pirate',
    type: 'clothing',
    slot: 'face',
    sprite: 'eyepatch:#0f172a',
    name: 'Bịt Mắt Thuyền Trưởng',
    rarity: 'epic',
    coinPrice: 850,
    description: 'Bịt mắt da đen cá tính của thuyền trưởng hải tặc khét tiếng.',
  },
  {
    id: 'face_mask_kawaii',
    type: 'clothing',
    slot: 'mouth',
    sprite: 'mask_kawaii:#38bdf8',
    name: 'Khẩu Trang Gấu Chibi',
    rarity: 'common',
    coinPrice: 150,
    description: 'Khẩu trang mềm mại in hình mũi gấu bông siêu dễ thương.',
  },
  {
    id: 'face_starlight_pin',
    type: 'clothing',
    slot: 'hair',
    sprite: 'starlight_pin:#facc15',
    name: 'Trâm Cài Tinh Tú Lấp Lánh',
    rarity: 'rare',
    coinPrice: 880,
    description: 'Trâm cài tóc ánh sao pha lê lung linh và hiệu ứng ngôi sao lấp lánh nơi gò má.',
  },
  // clothing: sparkly hat accessories
  {
    id: 'hat_diamond_crown',
    type: 'clothing',
    slot: 'hat',
    sprite: 'diamond_crown:#38bdf8',
    name: 'Vương Miện Kim Cương Tinh Khiết',
    rarity: 'sovereign',
    coinPrice: 9999,
    description:
      'Được chế tác từ bạch kim và kim cương vạn mặt cắt, tỏa ra tia sáng khúc xạ cầu vồng rực rỡ.',
  },
  {
    id: 'hat_non_la_bienhoa',
    type: 'clothing',
    slot: 'hat',
    sprite: 'non_la_bienhoa:#eab308',
    name: 'Nón Lá Vẽ Tay Sông Phố',
    rarity: 'epic',
    coinPrice: 680,
    description: 'Nón lá thủ công Biên Hòa vẽ tay sóng nước sông Đồng Nai và đóa sen hồng thanh khiết.',
  },
  // clothing: wings & back accessories
  {
    id: 'back_wings_angel',
    type: 'clothing',
    slot: 'back',
    sprite: 'wings_angel:#facc15',
    name: 'Cánh Thiên Thần Phát Sáng',
    rarity: 'legendary',
    coinPrice: 6800,
    description: 'Đôi cánh thiên giới lông vũ trắng muốt viền hào quang hoàng kim lấp lánh thuần khiết.',
  },
  {
    id: 'back_wings_fairy',
    type: 'clothing',
    slot: 'back',
    sprite: 'wings_fairy:#38bdf8',
    name: 'Cánh Tiên Bướm Dạ Quang',
    rarity: 'epic',
    coinPrice: 4200,
    description: 'Cánh mỏng cánh bướm trong suốt đổi sắc pastel ngũ sắc kèm bụi phấn phát sáng huyền ảo.',
  },
  {
    id: 'back_wings_cyber',
    type: 'clothing',
    slot: 'back',
    sprite: 'wings_cyber:#06b6d4',
    name: 'Cánh Cơ Giáp Cyberpunk LED',
    rarity: 'epic',
    coinPrice: 5500,
    description:
      'Cánh năng lượng phản lực Mecha tương lai với phiến sáng Neon Cyan và luồng plasma cam rực lửa.',
  },
  {
    id: 'back_wings_demon',
    type: 'clothing',
    slot: 'back',
    sprite: 'wings_demon:#a855f7',
    name: 'Cánh Ác Ma Bóng Đêm',
    rarity: 'legendary',
    coinPrice: 6666,
    description: 'Đôi cánh rồng ác ma gai góc bóng đêm bằng hắc diện thạch toát lên đốm lửa ma mị tím biếc.',
  },
  {
    id: 'back_sparkle_aura',
    type: 'clothing',
    slot: 'aura',
    sprite: 'sparkle_aura:#fef08a',
    name: 'Hào Quang Tinh Tú Lấp Lánh',
    rarity: 'legendary',
    coinPrice: 7200,
    description: 'Hàng ngàn hạt bụi sao và ánh sao tinh tú 4 cánh xoay tròn lấp lánh bao quanh cơ thể.',
  },
  {
    id: 'back_magic_orb',
    type: 'clothing',
    slot: 'aura',
    sprite: 'magic_orb:#c084fc',
    name: 'Quả Cầu Ma Thuật & Đom Đóm Vai',
    rarity: 'epic',
    coinPrice: 3800,
    description: 'Quả cầu pha lê phép thuật lơ lửng bên vai cùng đàn đom đóm dạ quang lấp lánh như cổ tích.',
  },
  // furniture
  ...GEN_Z_FURNITURE,
  {
    id: 'furn_chair',
    type: 'furniture',
    sprite: 'chair:#b7b890',
    size: { w: 1, h: 1 },
    decor: 2,
    name: 'Ghế Gỗ Mộc Mạc',
    rarity: 'common',
    coinPrice: 90,
    description: 'Ghế tựa gỗ ấm cúng cho căn hộ nhỏ của bạn.',
  },
  {
    id: 'furn_table',
    type: 'furniture',
    sprite: 'table:#8a5a3b',
    size: { w: 2, h: 1 },
    decor: 3,
    name: 'Bàn Trà Ăn Vặt',
    rarity: 'common',
    coinPrice: 160,
    description: 'Chiếc bàn gỗ nhỏ gọn để vừa ấm trà và vài món ăn nhẹ.',
  },
  {
    id: 'furn_plant',
    type: 'furniture',
    sprite: 'plant:#3e9b7a',
    size: { w: 1, h: 1 },
    decor: 3,
    name: 'Chậu Monstera Góc Chill',
    rarity: 'common',
    coinPrice: 110,
    description: 'Mang hơi thở thiên nhiên tươi mát vào không gian sống.',
  },
  {
    id: 'furn_rug',
    type: 'furniture',
    sprite: 'rug:#b6a3bd',
    size: { w: 2, h: 2 },
    decor: 4,
    name: 'Thảm Caro Lilac',
    rarity: 'common',
    coinPrice: 200,
    description: 'Thảm caro tím lilac và kem, trải dưới bàn hoặc ghế cho góc chill mềm mại.',
  },
  {
    id: 'furn_lamp',
    type: 'furniture',
    sprite: 'lamp:#dcc79a',
    size: { w: 1, h: 1 },
    decor: 3,
    name: 'Đèn Cây Nghệ Thuật',
    rarity: 'common',
    coinPrice: 130,
    description: 'Ánh sáng vàng ấm áp lan tỏa khắp căn phòng vào ban đêm.',
  },
  {
    id: 'furn_bed',
    type: 'furniture',
    sprite: 'bed:#9caec9',
    size: { w: 2, h: 2 },
    decor: 5,
    name: 'Giường Ngủ Êm Ái',
    rarity: 'rare',
    coinPrice: 480,
    description: 'Nơi nghỉ ngơi lý tưởng sau một ngày câu cá miệt mài.',
  },
  {
    id: 'furn_sofa',
    type: 'furniture',
    sprite: 'sofa:#c69d90',
    size: { w: 2, h: 1 },
    decor: 5,
    name: 'Sofa Thư Giãn',
    rarity: 'rare',
    coinPrice: 540,
    description: 'Chiếc ghế sofa êm ái để tiếp đón bạn bè đến thăm nhà.',
  },
  {
    id: 'furn_bookshelf',
    type: 'furniture',
    sprite: 'bookshelf:#8a5a3b',
    size: { w: 2, h: 1 },
    decor: 5,
    name: 'Kệ Sách Tri Thức',
    rarity: 'rare',
    coinPrice: 460,
    description: 'Kệ gỗ trưng bày sách và những kỷ vật đáng nhớ.',
  },
  {
    id: 'furn_tv',
    type: 'furniture',
    sprite: 'tv:#2f3350',
    size: { w: 2, h: 1 },
    decor: 6,
    name: 'Tivi Màn Siêu Lớn',
    rarity: 'epic',
    coinPrice: 1300,
    description: 'Màn hình tivi giải trí sắc nét cho phòng khách hiện đại.',
  },
  {
    id: 'furn_aquarium',
    type: 'furniture',
    sprite: 'aquarium:#6fc3d8',
    size: { w: 2, h: 1 },
    decor: 7,
    name: 'Bể Cá Thủy Sinh',
    rarity: 'epic',
    coinPrice: 1600,
    description: 'Bể kính trong suốt ngắm nhìn những chú cá bơi lội tung tăng.',
  },
  {
    id: 'furn_duck_statue',
    type: 'furniture',
    sprite: 'duckstatue:#e6c63a',
    size: { w: 1, h: 1 },
    decor: 12,
    name: 'Tượng Vịt Vàng Thần Tài',
    rarity: 'legendary',
    coinPrice: 6000,
    description: 'Tượng vịt vàng đúc đồng mang lại may mắn và tài lộc.',
  },
  {
    id: 'furn_gaming_chair',
    type: 'furniture',
    sprite: 'gamingchair:#a0b8bd',
    size: { w: 1, h: 1 },
    decor: 6,
    name: 'Ghế Setup Pastel',
    rarity: 'epic',
    coinPrice: 1400,
    description: 'Ghế công thái học xanh khói, gối tựa êm và chân xoay gọn gàng cho góc setup.',
  },
  {
    id: 'furn_arcade_machine',
    type: 'furniture',
    sprite: 'arcade:#ae9dbc',
    size: { w: 1, h: 2 },
    decor: 9,
    name: 'Máy Game Thùng Retro 1980',
    rarity: 'epic',
    coinPrice: 2400,
    description: 'Tủ arcade trang trí màu lilac, màn hình pixel và nút bấm nhiều màu gợi thời 8-bit.',
  },
  {
    id: 'furn_cat_tree',
    type: 'furniture',
    sprite: 'cattree:#c9ad8e',
    size: { w: 1, h: 2 },
    decor: 7,
    name: 'Nhà Cây Mèo Chibi 3 Tầng',
    rarity: 'rare',
    coinPrice: 850,
    description: 'Tháp cào móng 3 tầng lót đệm nhung êm ái cho hoàng thượng.',
  },
  {
    id: 'furn_lucky_cat_gold',
    type: 'furniture',
    sprite: 'lucky_cat_gold',
    size: { w: 1, h: 1 },
    decor: 10,
    name: 'Mèo Thần Tài Vẫy Tay',
    rarity: 'legendary',
    coinPrice: 880,
    description: 'Mèo Maneki-neko mạ vàng ngồi đệm gấm đỏ vẫy gọi may mắn và tài lộc cho căn hộ.',
  },
];

/** Items granted to every new player so housing and style are usable from minute one. */
export const STARTER_ITEMS: { itemId: string; quantity: number }[] = [
  { itemId: 'furn_chair', quantity: 2 },
  { itemId: 'furn_table', quantity: 1 },
  { itemId: 'furn_plant', quantity: 1 },
  { itemId: 'hat_cap_mint', quantity: 1 },
  { itemId: 'rod_twig', quantity: 1 },
];
