// ============================================================================
// File: packages/game-data/src/farm.ts
// Cozy Farm System (Hệ Thống Trang Trại Biên Hòa) Authoritative Game Data
// Single source of truth for crops, quality tiers, orchard/apiary, livestock,
// aquaculture, artisan crafting, tools/facilities, mastery, orders, and DTOs.
// ============================================================================

import {
  FARM_ALL_PLOT_TOTAL,
  getFarmPlotBed,
  type FarmMapKind,
  type FarmPlotSubZoneId,
  type FarmSubZoneId,
} from './map.js';
import type { WeatherCondition } from './weather.js';
import {
  FLOATING_MARKET_MAX_SURGE_PCT,
  HELPER_SUPPLY_CONFIG,
  TRACTOR_FUEL_CONFIG,
  type FarmHelperId,
  type FarmHelperLogEntry,
  type FarmHelperOfflineReport,
  type FarmHelperState,
  type FarmTractorState,
  type FloatingMarketSummary,
  type TractorSweepMode,
} from './farm-v3.js';

export type { FarmMapKind, FarmPlotSubZoneId, FarmSubZoneId, FarmValleyZoneId, FarmZoneId } from './map.js';
export * from './farm-v3.js';

// ==========================================
// 1. CROPS, SOIL, QUALITY & FERTILIZER CATALOG
// ==========================================

export type CropId =
  | 'crop_rice'
  | 'crop_corn'
  | 'crop_watermelon'
  | 'crop_tomato'
  | 'crop_chili'
  | 'crop_carrot'
  | 'crop_sunflower'
  | 'crop_strawberry'
  | 'crop_golden_lotus'
  | 'crop_jasmine'
  | 'crop_lavender'
  | 'crop_oolong_tea'
  | 'crop_robusta_coffee'
  | 'crop_velvet_rose';

export type CropGrowthStage = 'empty' | 'seed' | 'sprout' | 'blooming' | 'mature' | 'withered';

export type CropQuality = 'normal' | 'silver' | 'gold' | 'prismatic';

export type FertilizerType = 'bio' | 'worm' | 'golden';

export interface CropGrowthStageTiming {
  sproutAtSec: number;
  bloomingAtSec: number;
  matureAtSec: number;
}

export interface CropDef {
  id: CropId;
  name: string;
  description: string;
  seedItemId: string;
  harvestItemId: string;
  seedPrice: number;
  sellPrice: number;
  growthDurationSec: number;
  baseYieldMin: number;
  baseYieldMax: number;
  stages: CropGrowthStageTiming;
  sprite: string;
  unlockLevel: number;
  harvestXp: number;
  preferredZone?: FarmSubZoneId;
  greenhouseOnly?: boolean;
  valleyOnly?: boolean;
  apiarySynergy?: boolean;
}

export interface CropQualityDef {
  id: CropQuality;
  label: string;
  shortLabel: string;
  priceMultiplier: number;
  xpBonus: number;
  color: string;
  baseWateredChance: number;
  goldenFertilizerChance: number;
}

export interface FertilizerDef {
  type: FertilizerType;
  itemId: string;
  name: string;
  description: string;
  coinPrice: number;
  growthDurationMultiplier: number;
  yieldMultiplier: number;
  qualityBoost: number;
  sprite: string;
}

export type PlotState = 'locked' | 'untilled' | 'tilled_dry' | 'tilled_wet' | 'growing' | 'mature';

export interface FarmPlotConfig {
  index: number; // 0..75 (0..59 main farmstead, 60..75 flower valley)
  zoneId: FarmPlotSubZoneId;
  unlockPrice: number;
  isStarterUnlocked: boolean;
}

export const TOTAL_FARM_PLOTS = FARM_ALL_PLOT_TOTAL; // 76 (60 main + 16 valley)
export const STARTER_UNLOCKED_PLOT_INDICES = [0, 1, 2, 3] as const;
export const SOIL_MOISTURE_DURATION_SEC = 1800; // 30 minutes base (Tool Lv1)
export const FERTILIZER_GROWTH_MULTIPLIER = 0.5; // -50% required growth duration (bio)
export const WATERED_SPEED_MULTIPLIER = 1.5; // 1.5x growth speed when watered / rained / sprinkler
export const MIN_GROWTH_DURATION_RATIO = 0.25; // Anti-instant-harvest floor (25% of base duration)
export const MAX_FARM_SHOP_QUANTITY = 500;
export const FARM_COOP_FAME_DAILY_CAP = 150;
export const FARM_COOP_WATER_FAME = 15;
export const FARM_COOP_PET_FAME = 10;
export const FARM_VALLEY_REQUIRED_LEVEL = 3;
export const FARM_ORDER_REROLL_COST_COIN = 100;
export const FARM_PREFERRED_ZONE_SPEED_BONUS_PCT = 15;
export const FARM_PREFERRED_ZONE_QUALITY_BONUS_PCT = 10;

export const FARM_STARTER_KIT = {
  seeds: [
    { itemId: 'seed_rice', quantity: 4 },
    { itemId: 'seed_carrot', quantity: 2 },
  ],
  feeds: [{ itemId: 'feed_grain', quantity: 4 }],
  animals: ['chicken', 'chicken'] as const,
} as const;

export interface FarmTutorialStepDef {
  step: 1 | 2 | 3 | 4 | 5;
  id: 'till_4' | 'plant_4' | 'water_4' | 'care_chicken' | 'harvest_sell';
  title: string;
  instruction: string;
  targetCount: number;
  rewardCoin: number;
  rewardXp: number;
  bonusItemId?: string;
  bonusItemQty?: number;
}

export const FARM_TUTORIAL_STEPS: readonly FarmTutorialStepDef[] = [
  {
    step: 1,
    id: 'till_4',
    title: 'Bước 1/5 · Cuốc 4 ô đất khởi đầu',
    instruction: 'Chọn Cuốc [2] trên thanh công cụ rồi bấm vào 4 ô Ruộng Khởi Đầu để xới đất tơi xốp.',
    targetCount: 4,
    rewardCoin: 30,
    rewardXp: 20,
  },
  {
    step: 2,
    id: 'plant_4',
    title: 'Bước 2/5 · Gieo hạt giống vào luống',
    instruction: 'Chọn Hạt Lúa / Cà Rốt [5–6] (đã tặng sẵn trong kho!) rồi bấm gieo vào 4 ô vừa cuốc.',
    targetCount: 4,
    rewardCoin: 40,
    rewardXp: 20,
  },
  {
    step: 3,
    id: 'water_4',
    title: 'Bước 3/5 · Tưới nước cho cây lớn nhanh',
    instruction:
      'Chọn Bình Tưới [3] rồi tưới 4 ô vừa gieo (khi cạn nước, chạm Giếng Nước Cổ để múc đầy miễn phí!).',
    targetCount: 4,
    rewardCoin: 50,
    rewardXp: 25,
  },
  {
    step: 4,
    id: 'care_chicken',
    title: 'Bước 4/5 · Chăm sóc Gà tại Chuồng Gia Cầm',
    instruction: 'Ghé Chuồng Gia Cầm phía Tây Nam, cho đàn Gà ăn Thóc và vuốt ve để tăng độ vui vẻ.',
    targetCount: 1,
    rewardCoin: 60,
    rewardXp: 30,
  },
  {
    step: 5,
    id: 'harvest_sell',
    title: 'Bước 5/5 · Thu hoạch & Bán lô nông sản đầu tiên',
    instruction: 'Đợi cây chín, chọn Liềm [4] để gặt rồi bán tại Thùng Xuất Hàng hoặc Tiệm Bác Sáu!',
    targetCount: 1,
    rewardCoin: 150,
    rewardXp: 50,
    bonusItemId: 'seed_tomato',
    bonusItemQty: 2,
  },
] as const;

export interface FarmReputationTierDef {
  tier: 0 | 1 | 2 | 3;
  minReputation: number;
  label: string;
  shopDiscountPct: number;
  freeDailyOrderRerolls: number;
}

export const FARM_REPUTATION_TIERS: readonly FarmReputationTierDef[] = [
  { tier: 0, minReputation: 0, label: 'Nông Dân Tập Sự', shopDiscountPct: 0, freeDailyOrderRerolls: 0 },
  { tier: 1, minReputation: 200, label: 'Điền Chủ Đồng Nai', shopDiscountPct: 5, freeDailyOrderRerolls: 1 },
  { tier: 2, minReputation: 600, label: 'Nghệ Nhân Nông Sản', shopDiscountPct: 10, freeDailyOrderRerolls: 2 },
  {
    tier: 3,
    minReputation: 1500,
    label: 'Đại Điền Chủ Biên Hòa',
    shopDiscountPct: 15,
    freeDailyOrderRerolls: 3,
  },
] as const;

export function getFarmReputationPerk(reputation: number): FarmReputationTierDef {
  const rep = Math.max(0, Math.floor(Number.isFinite(reputation) ? reputation : 0));
  let matched: FarmReputationTierDef = FARM_REPUTATION_TIERS[0]!;
  for (const t of FARM_REPUTATION_TIERS) {
    if (rep >= t.minReputation) matched = t;
  }
  return matched;
}

export function getWateringCanMaxCharges(level: number): number {
  const def = FARM_TOOL_TIERS.watering_can.find((t) => t.tier === level) ?? FARM_TOOL_TIERS.watering_can[0]!;
  return def.maxCharges ?? 24;
}

export const CROP_QUALITIES: Record<CropQuality, CropQualityDef> = {
  normal: {
    id: 'normal',
    label: 'Tiêu Chuẩn',
    shortLabel: 'Thường',
    priceMultiplier: 1.0,
    xpBonus: 0,
    color: '#cbd5e1',
    baseWateredChance: 0.72,
    goldenFertilizerChance: 0.34,
  },
  silver: {
    id: 'silver',
    label: 'Tuyển Chọn Bạc',
    shortLabel: 'Bạc',
    priceMultiplier: 1.35,
    xpBonus: 4,
    color: '#7dd3fc',
    baseWateredChance: 0.2,
    goldenFertilizerChance: 0.35,
  },
  gold: {
    id: 'gold',
    label: 'Thượng Hạng Vàng',
    shortLabel: 'Vàng',
    priceMultiplier: 1.85,
    xpBonus: 8,
    color: '#fbbf24',
    baseWateredChance: 0.07,
    goldenFertilizerChance: 0.25,
  },
  prismatic: {
    id: 'prismatic',
    label: 'Đột Biến Ngũ Sắc',
    shortLabel: 'Ngũ Sắc',
    priceMultiplier: 3.0,
    xpBonus: 23,
    color: '#e879f9',
    baseWateredChance: 0.01,
    goldenFertilizerChance: 0.06,
  },
};

export const FERTILIZER_DEFS: Record<FertilizerType, FertilizerDef> = {
  bio: {
    type: 'bio',
    itemId: 'fertilizer_bio',
    name: 'Phân Vi Sinh Thúc Mầm',
    description: 'Men vi sinh hữu cơ giảm 50% thời gian lớn của cây trồng, có lãi ngay từ cây cấp 1.',
    coinPrice: 25,
    growthDurationMultiplier: 0.5,
    yieldMultiplier: 1.0,
    qualityBoost: 0,
    sprite: 'farm:fertilizer_bio',
  },
  worm: {
    type: 'worm',
    itemId: 'fertilizer_worm',
    name: 'Phân Trùn Quế Hữu Cơ',
    description: 'Bón lót đất tơi xốp tăng +50% sản lượng thu hoạch (tối thiểu +1) & +4% phẩm chất.',
    coinPrice: 55,
    growthDurationMultiplier: 1.0,
    yieldMultiplier: 1.5,
    qualityBoost: 0.04,
    sprite: 'farm:fertilizer_worm',
  },
  golden: {
    type: 'golden',
    itemId: 'fertilizer_golden',
    name: 'Phân Hoàng Kim Đột Biến',
    description:
      'Tăng mạnh tỷ lệ nông sản Vàng (+25%) & Ngũ Sắc (+6%), +25% sản lượng & giảm 20% thời gian lớn.',
    coinPrice: 110,
    growthDurationMultiplier: 0.8,
    yieldMultiplier: 1.25,
    qualityBoost: 0.25,
    sprite: 'farm:fertilizer_golden',
  },
};

export const CROPS: Record<CropId, CropDef> = {
  crop_rice: {
    id: 'crop_rice',
    name: 'Lúa Nước Nàng Thơm',
    description: 'Bông lúa vàng óng trĩu hạt, giống Nàng Thơm Chợ Đào hương phù sa ngọt ngào.',
    seedItemId: 'seed_rice',
    harvestItemId: 'crop_rice_harvest',
    seedPrice: 30,
    sellPrice: 22,
    growthDurationSec: 180, // 3 minutes base (90s fertilized)
    baseYieldMin: 2,
    baseYieldMax: 4,
    stages: {
      sproutAtSec: 45,
      bloomingAtSec: 108,
      matureAtSec: 180,
    },
    sprite: 'farm:crop_rice',
    unlockLevel: 1,
    harvestXp: 12,
  },
  crop_carrot: {
    id: 'crop_carrot',
    name: 'Cà Rốt Đỏ Đà Lạt',
    description: 'Củ cà rốt giòn ngọt thu hoạch cực nhanh, rất thích hợp xoay vòng vốn đầu mùa.',
    seedItemId: 'seed_carrot',
    harvestItemId: 'crop_carrot_harvest',
    seedPrice: 25,
    sellPrice: 15,
    growthDurationSec: 120, // 2 minutes base
    baseYieldMin: 2,
    baseYieldMax: 4,
    stages: {
      sproutAtSec: 30,
      bloomingAtSec: 72,
      matureAtSec: 120,
    },
    sprite: 'farm:crop_carrot',
    unlockLevel: 1,
    harvestXp: 10,
  },
  crop_corn: {
    id: 'crop_corn',
    name: 'Bắp Ngô Ngọt Sữa',
    description: 'Giống bắp ngô nếp ngọt sữa, bắp to hạt đều, vỏ bẹ xanh mướt.',
    seedItemId: 'seed_corn',
    harvestItemId: 'crop_corn_harvest',
    seedPrice: 50,
    sellPrice: 36,
    growthDurationSec: 360, // 6 minutes base (180s fertilized)
    baseYieldMin: 2,
    baseYieldMax: 5,
    stages: {
      sproutAtSec: 90,
      bloomingAtSec: 216,
      matureAtSec: 360,
    },
    sprite: 'farm:crop_corn',
    unlockLevel: 1,
    harvestXp: 14,
  },
  crop_watermelon: {
    id: 'crop_watermelon',
    name: 'Dưa Hấu Ruột Đỏ Long An',
    description: 'Dưa hấu vỏ xanh sọc đen, ruột đỏ au mọng nước ngọt lịm ngày nắng hạ.',
    seedItemId: 'seed_watermelon',
    harvestItemId: 'crop_watermelon_harvest',
    seedPrice: 120,
    sellPrice: 105,
    growthDurationSec: 600, // 10 minutes base (300s fertilized)
    baseYieldMin: 2,
    baseYieldMax: 4,
    stages: {
      sproutAtSec: 150,
      bloomingAtSec: 360,
      matureAtSec: 600,
    },
    sprite: 'farm:crop_watermelon',
    unlockLevel: 2,
    harvestXp: 20,
    preferredZone: 'field_terrace',
  },
  crop_tomato: {
    id: 'crop_tomato',
    name: 'Cà Chua Bi Chùm Mộng',
    description: 'Cà chua bi quả tròn căng bóng, đỏ mọng sai chùm thanh mát.',
    seedItemId: 'seed_tomato',
    harvestItemId: 'crop_tomato_harvest',
    seedPrice: 45,
    sellPrice: 22,
    growthDurationSec: 240, // 4 minutes base (120s fertilized)
    baseYieldMin: 3,
    baseYieldMax: 6,
    stages: {
      sproutAtSec: 60,
      bloomingAtSec: 144,
      matureAtSec: 240,
    },
    sprite: 'farm:crop_tomato',
    unlockLevel: 1,
    harvestXp: 13,
  },
  crop_chili: {
    id: 'crop_chili',
    name: 'Ớt Hiểm Chỉ Thiên',
    description: 'Ớt hiểm cay nồng đậm đà, quả chỉ thiên đỏ rực đặc trưng đồng bằng Nam Bộ.',
    seedItemId: 'seed_chili',
    harvestItemId: 'crop_chili_harvest',
    seedPrice: 60,
    sellPrice: 25,
    growthDurationSec: 300, // 5 minutes base (150s fertilized)
    baseYieldMin: 3,
    baseYieldMax: 7,
    stages: {
      sproutAtSec: 75,
      bloomingAtSec: 180,
      matureAtSec: 300,
    },
    sprite: 'farm:crop_chili',
    unlockLevel: 1,
    harvestXp: 14,
  },
  crop_sunflower: {
    id: 'crop_sunflower',
    name: 'Hướng Dương Nắng Sớm',
    description:
      'Đóa hướng dương rực vàng hút ong mật, giúp các thùng ong trong trại tăng +25% tốc độ cho mật!',
    seedItemId: 'seed_sunflower',
    harvestItemId: 'crop_sunflower_harvest',
    seedPrice: 85,
    sellPrice: 70,
    growthDurationSec: 420, // 7 minutes base
    baseYieldMin: 2,
    baseYieldMax: 4,
    stages: {
      sproutAtSec: 105,
      bloomingAtSec: 252,
      matureAtSec: 420,
    },
    sprite: 'farm:crop_sunflower',
    unlockLevel: 2,
    harvestXp: 18,
    preferredZone: 'field_meadow',
    apiarySynergy: true,
  },
  crop_strawberry: {
    id: 'crop_strawberry',
    name: 'Dâu Tây Đỏ Mọng',
    description: 'Dâu tây thơm lừng ngọt thanh, nguyên liệu thượng hạng nấu Mứt Dâu Mật Ong trong Xưởng.',
    seedItemId: 'seed_strawberry',
    harvestItemId: 'crop_strawberry_harvest',
    seedPrice: 160,
    sellPrice: 95,
    growthDurationSec: 540, // 9 minutes base
    baseYieldMin: 2,
    baseYieldMax: 5,
    stages: {
      sproutAtSec: 135,
      bloomingAtSec: 324,
      matureAtSec: 540,
    },
    sprite: 'farm:crop_strawberry',
    unlockLevel: 4,
    harvestXp: 24,
    preferredZone: 'greenhouse',
  },
  crop_golden_lotus: {
    id: 'crop_golden_lotus',
    name: 'Sen Vàng Đồng Tháp',
    description:
      'Loài sen quý phát sáng dịu dàng, đặc sản trồng tốt nhất trong Nhà Kính và kích hoạt Mật Ong Hoa Sen Hoàng Gia.',
    seedItemId: 'seed_golden_lotus',
    harvestItemId: 'crop_golden_lotus_harvest',
    seedPrice: 320,
    sellPrice: 210,
    growthDurationSec: 900, // 15 minutes base
    baseYieldMin: 2,
    baseYieldMax: 4,
    stages: {
      sproutAtSec: 225,
      bloomingAtSec: 540,
      matureAtSec: 900,
    },
    sprite: 'farm:crop_golden_lotus',
    unlockLevel: 5,
    harvestXp: 36,
    preferredZone: 'greenhouse',
    greenhouseOnly: true,
    apiarySynergy: true,
  },
  // FARM 3.0: THUNG LŨNG HOA SPECIALTY CROPS (valleyOnly: true)
  crop_jasmine: {
    id: 'crop_jasmine',
    name: 'Hoa Nhài Biên Hòa',
    description:
      'Những chùm hoa nhài trắng muốt tỏa hương ngọt thanh lúc hoàng hôn, ướp Trà Hoa Nhài cực thơm và hút ong mật.',
    seedItemId: 'seed_jasmine',
    harvestItemId: 'crop_jasmine_harvest',
    seedPrice: 110,
    sellPrice: 68,
    growthDurationSec: 360, // 6 minutes base
    baseYieldMin: 2,
    baseYieldMax: 4,
    stages: {
      sproutAtSec: 90,
      bloomingAtSec: 216,
      matureAtSec: 360,
    },
    sprite: 'farm:crop_jasmine',
    unlockLevel: 3,
    harvestXp: 20,
    preferredZone: 'valley_flower_terrace',
    valleyOnly: true,
    apiarySynergy: true,
  },
  crop_lavender: {
    id: 'crop_lavender',
    name: 'Oải Hương Sương Sớm',
    description:
      'Sắc tím oải hương dịu êm vùng Thung Lũng Hoa, chưng cất Tinh Dầu Oải Hương và kích hoạt Mật Ong Hoa Sen Hoàng Gia.',
    seedItemId: 'seed_lavender',
    harvestItemId: 'crop_lavender_harvest',
    seedPrice: 150,
    sellPrice: 92,
    growthDurationSec: 480, // 8 minutes base
    baseYieldMin: 2,
    baseYieldMax: 4,
    stages: {
      sproutAtSec: 120,
      bloomingAtSec: 288,
      matureAtSec: 480,
    },
    sprite: 'farm:crop_lavender',
    unlockLevel: 4,
    harvestXp: 24,
    preferredZone: 'valley_flower_terrace',
    valleyOnly: true,
    apiarySynergy: true,
  },
  crop_oolong_tea: {
    id: 'crop_oolong_tea',
    name: 'Trà Oolong Cao Nguyên',
    description:
      'Búp trà Oolong xanh ngọc hái sương sớm trên Đồi Cao Nguyên, hậu vị ngọt sâu rất được Ghe Chợ Nổi săn đón.',
    seedItemId: 'seed_oolong_tea',
    harvestItemId: 'crop_oolong_tea_harvest',
    seedPrice: 190,
    sellPrice: 96,
    growthDurationSec: 540, // 9 minutes base
    baseYieldMin: 3,
    baseYieldMax: 5,
    stages: {
      sproutAtSec: 135,
      bloomingAtSec: 324,
      matureAtSec: 540,
    },
    sprite: 'farm:crop_oolong_tea',
    unlockLevel: 5,
    harvestXp: 28,
    preferredZone: 'valley_highland_terrace',
    valleyOnly: true,
  },
  crop_robusta_coffee: {
    id: 'crop_robusta_coffee',
    name: 'Cà Phê Robusta Đồng Nai',
    description:
      'Chùm quả cà phê chín đỏ mọng vùng đất đỏ bazan Đồng Nai, rang mộc pha Cà Phê Phin đậm đà trứ danh.',
    seedItemId: 'seed_robusta_coffee',
    harvestItemId: 'crop_robusta_coffee_harvest',
    seedPrice: 230,
    sellPrice: 118,
    growthDurationSec: 660, // 11 minutes base
    baseYieldMin: 3,
    baseYieldMax: 5,
    stages: {
      sproutAtSec: 165,
      bloomingAtSec: 396,
      matureAtSec: 660,
    },
    sprite: 'farm:crop_robusta_coffee',
    unlockLevel: 5,
    harvestXp: 32,
    preferredZone: 'valley_highland_terrace',
    valleyOnly: true,
  },
  crop_velvet_rose: {
    id: 'crop_velvet_rose',
    name: 'Hoa Hồng Nhung Cổ',
    description:
      'Đóa hồng nhung đỏ thẫm cánh dày hương nồng quyến rũ, loài hoa quý nhất Thung Lũng Hoa Biên Hòa.',
    seedItemId: 'seed_velvet_rose',
    harvestItemId: 'crop_velvet_rose_harvest',
    seedPrice: 280,
    sellPrice: 195,
    growthDurationSec: 780, // 13 minutes base
    baseYieldMin: 2,
    baseYieldMax: 4,
    stages: {
      sproutAtSec: 195,
      bloomingAtSec: 468,
      matureAtSec: 780,
    },
    sprite: 'farm:crop_velvet_rose',
    unlockLevel: 6,
    harvestXp: 38,
    preferredZone: 'valley_flower_terrace',
    valleyOnly: true,
    apiarySynergy: true,
  },
};

export function getPlotZoneId(index: number): FarmPlotSubZoneId {
  return getFarmPlotBed(index).id;
}

/**
 * Authoritative plot unlock pricing across all 76 plots (0..59 main farm + 60..75 flower valley).
 * Throws RangeError on invalid/negative/out-of-range plot indices.
 */
export function getPlotUnlockPrice(index: number): number {
  if (!Number.isInteger(index) || index < 0 || index >= TOTAL_FARM_PLOTS) {
    throw new RangeError(`Plot index out of bounds: ${index} (expected integer 0..${TOTAL_FARM_PLOTS - 1})`);
  }
  // Bed 0: field_starter (0..11)
  if (index < 4) return 0;
  if (index < 8) return 250;
  if (index < 12) return 500;
  // Bed 1: field_meadow (12..23)
  if (index < 16) return 1000;
  if (index < 20) return 1500;
  if (index < 24) return 2500;
  // Bed 2: field_river (24..35)
  if (index < 28) return 3500;
  if (index < 32) return 5000;
  if (index < 36) return 7500;
  // Bed 3: field_terrace (36..47)
  if (index < 40) return 4000;
  if (index < 44) return 6000;
  if (index < 48) return 8500;
  // Bed 4: greenhouse (48..59 — plots 48..51 unlock free with Greenhouse Lv1!)
  if (index < 52) return 0;
  if (index < 56) return 4000;
  if (index < 60) return 6500;
  // Bed 5: valley_flower_terrace (60..67 — plots 60..61 unlock free with Valley Flower Terrace!)
  if (index < 62) return 0;
  if (index < 64) return 3000;
  if (index < 68) return 4500;
  // Bed 6: valley_highland_terrace (68..75 — plots 68..69 unlock free with Highland Terrace!)
  if (index < 70) return 0;
  if (index < 72) return 5000;
  return 7500;
}

export const FARM_PLOT_CONFIGS: FarmPlotConfig[] = Array.from({ length: TOTAL_FARM_PLOTS }, (_, i) => ({
  index: i,
  zoneId: getPlotZoneId(i),
  unlockPrice: getPlotUnlockPrice(i),
  isStarterUnlocked: i < 4,
}));

// ==========================================
// 2. UNLOCKABLE FARM SUB-ZONES & SPRINKLERS
// ==========================================

export interface FarmZoneUnlockDef {
  id: FarmSubZoneId;
  label: string;
  description: string;
  requiredFarmLevel: number;
  unlockCostCoin: number;
  defaultUnlocked: boolean;
  speedBonusPct: number;
  qualityBonusPct: number;
  yieldBonusChance: number;
  autoMoisture: boolean;
  weatherProof: boolean;
  freePlotIndices: readonly number[];
}

export const FARM_ZONE_UNLOCKS: Record<FarmSubZoneId, FarmZoneUnlockDef> = {
  homestead: {
    id: 'homestead',
    label: 'Sân Nhà Chính & Quầy Chợ',
    description: 'Khu trung tâm nông trại gồm Nhà Chính, Tiệm Bác Sáu, Kho Silo, Xưởng Chế Biến và Ao Sen.',
    requiredFarmLevel: 1,
    unlockCostCoin: 0,
    defaultUnlocked: true,
    speedBonusPct: 0,
    qualityBonusPct: 0,
    yieldBonusChance: 0,
    autoMoisture: false,
    weatherProof: false,
    freePlotIndices: [],
  },
  field_starter: {
    id: 'field_starter',
    label: 'Ruộng Khởi Đầu',
    description: '12 ô đất màu mỡ gần lối vào (tặng sẵn 4 ô khai hoang miễn phí).',
    requiredFarmLevel: 1,
    unlockCostCoin: 0,
    defaultUnlocked: true,
    speedBonusPct: 0,
    qualityBonusPct: 0,
    yieldBonusChance: 0,
    autoMoisture: false,
    weatherProof: false,
    freePlotIndices: [0, 1, 2, 3],
  },
  field_meadow: {
    id: 'field_meadow',
    label: 'Ruộng Đồng Cỏ Hoa',
    description: '12 ô đất nắng gió (+5% tỷ lệ nông sản đột biến, thích hợp trồng Hướng Dương hút ong).',
    requiredFarmLevel: 2,
    unlockCostCoin: 800,
    defaultUnlocked: false,
    speedBonusPct: 0,
    qualityBonusPct: 5,
    yieldBonusChance: 0,
    autoMoisture: false,
    weatherProof: false,
    freePlotIndices: [12],
  },
  orchard_grove: {
    id: 'orchard_grove',
    label: 'Vườn Cây Ăn Trái & Trại Ong',
    description: 'Mở khóa 6 hố trồng cây ăn trái lâu năm và 4 bệ đặt thùng ong mật bên kia cầu suối sen.',
    requiredFarmLevel: 3,
    unlockCostCoin: 1500,
    defaultUnlocked: false,
    speedBonusPct: 0,
    qualityBonusPct: 5,
    yieldBonusChance: 0,
    autoMoisture: false,
    weatherProof: false,
    freePlotIndices: [],
  },
  field_river: {
    id: 'field_river',
    label: 'Ruộng Phù Sa Ven Suối',
    description: '12 ô đất phù sa giàu dinh dưỡng (+10% tốc độ lớn & +20% cơ hội thu hoạch thêm +1).',
    requiredFarmLevel: 4,
    unlockCostCoin: 2000,
    defaultUnlocked: false,
    speedBonusPct: 10,
    qualityBonusPct: 4,
    yieldBonusChance: 0.2,
    autoMoisture: false,
    weatherProof: false,
    freePlotIndices: [24],
  },
  greenhouse: {
    id: 'greenhouse',
    label: 'Nhà Kính Bốn Mùa',
    description:
      '12 luống nhà kính tưới ẩm tự động vĩnh viễn, chống mưa bão, +25% tốc độ lớn & trồng được Sen Vàng Đồng Tháp!',
    requiredFarmLevel: 5,
    unlockCostCoin: 6000,
    defaultUnlocked: false,
    speedBonusPct: 25,
    qualityBonusPct: 10,
    yieldBonusChance: 0.15,
    autoMoisture: true,
    weatherProof: true,
    freePlotIndices: [48, 49, 50, 51],
  },
  field_terrace: {
    id: 'field_terrace',
    label: 'Ruộng Bậc Nắng Nam',
    description: '12 ô đất đón nắng cực đẹp (+15% tốc độ lớn & +8% tỷ lệ nông sản Vàng).',
    requiredFarmLevel: 6,
    unlockCostCoin: 4500,
    defaultUnlocked: false,
    speedBonusPct: 15,
    qualityBonusPct: 8,
    yieldBonusChance: 0.1,
    autoMoisture: false,
    weatherProof: false,
    freePlotIndices: [36],
  },
  valley_flower_terrace: {
    id: 'valley_flower_terrace',
    label: 'Đồi Hoa Thơm Biên Hòa',
    description:
      '8 ô bậc thang đá tại Thung Lũng Hoa (tặng sẵn 2 ô miễn phí) chuyên trồng Hoa Nhài, Oải Hương & Hoa Hồng Nhung (+10% tốc độ, +10% chất lượng, +15% sản lượng).',
    requiredFarmLevel: 3,
    unlockCostCoin: 2500,
    defaultUnlocked: false,
    speedBonusPct: 10,
    qualityBonusPct: 10,
    yieldBonusChance: 0.15,
    autoMoisture: false,
    weatherProof: false,
    freePlotIndices: [60, 61],
  },
  valley_highland_terrace: {
    id: 'valley_highland_terrace',
    label: 'Đồi Trà & Cà Phê Cao Nguyên',
    description:
      '8 ô đất đỏ bazan tại Thung Lũng Hoa (tặng sẵn 2 ô miễn phí) chuyên canh Trà Oolong & Cà Phê Robusta Đồng Nai (+15% tốc độ, +12% chất lượng, +20% sản lượng).',
    requiredFarmLevel: 5,
    unlockCostCoin: 5500,
    defaultUnlocked: false,
    speedBonusPct: 15,
    qualityBonusPct: 12,
    yieldBonusChance: 0.2,
    autoMoisture: false,
    weatherProof: false,
    freePlotIndices: [68, 69],
  },
};

export type SprinklerTier = 1 | 2;

export interface SprinklerDef {
  tier: SprinklerTier;
  itemId: 'sprinkler_basic' | 'sprinkler_gold';
  name: string;
  description: string;
  coinPrice: number;
  requiredFarmLevel: number;
  coveragePlots: number;
  qualityBonusPct: number;
  sprite: string;
}

export const SPRINKLER_DEFS: Record<SprinklerTier, SprinklerDef> = {
  1: {
    tier: 1,
    itemId: 'sprinkler_basic',
    name: 'Vòi Phun Sương Tự Động',
    description: 'Giữ ẩm tự động vĩnh viễn cho ô đất lắp đặt và 2 ô liền kề cùng hàng (3 ô).',
    coinPrice: 400,
    requiredFarmLevel: 2,
    coveragePlots: 3,
    qualityBonusPct: 0,
    sprite: 'farm:sprinkler_basic',
  },
  2: {
    tier: 2,
    itemId: 'sprinkler_gold',
    name: 'Hệ Thống Tưới Phun Hoàng Kim',
    description:
      'Giữ ẩm tự động cho cả cụm 3×3 (9 ô) trong luống và tăng +10% tỷ lệ nông sản chất lượng cao!',
    coinPrice: 1200,
    requiredFarmLevel: 5,
    coveragePlots: 9,
    qualityBonusPct: 10,
    sprite: 'farm:sprinkler_gold',
  },
};

// ==========================================
// 3. ORCHARD PERENNIAL TREES & APIARY BEEHIVES
// ==========================================

export type OrchardTreeSpecies = 'tree_mango' | 'tree_orange' | 'tree_pomelo' | 'tree_durian';

export type OrchardTreeStage = 'sapling' | 'growing' | 'blossoming' | 'fruiting';

export interface OrchardTreeDef {
  species: OrchardTreeSpecies;
  name: string;
  description: string;
  saplingItemId: string;
  saplingPrice: number;
  harvestItemId: string;
  harvestName: string;
  sellPrice: number;
  maturationSec: number;
  regrowSec: number;
  yieldMin: number;
  yieldMax: number;
  unlockLevel: number;
  harvestXp: number;
  sprite: string;
}

export const ORCHARD_SLOT_COUNT = 6;
export const BEEHIVE_SLOT_COUNT = 4;

export const ORCHARD_TREES: Record<OrchardTreeSpecies, OrchardTreeDef> = {
  tree_mango: {
    species: 'tree_mango',
    name: 'Xoài Cát Hòa Lộc',
    description: 'Cây xoài tán rộng sai trĩu quả vàng ươm, thịt dẻo ngọt thơm lừng đặc sản phương Nam.',
    saplingItemId: 'sapling_mango',
    saplingPrice: 450,
    harvestItemId: 'orchard_mango',
    harvestName: 'Xoài Cát Hòa Lộc Chín',
    sellPrice: 55,
    maturationSec: 900, // 15m initial growth
    regrowSec: 600, // 10m recurring fruit cycle
    yieldMin: 2,
    yieldMax: 4,
    unlockLevel: 3,
    harvestXp: 15,
    sprite: 'farm:tree_mango',
  },
  tree_orange: {
    species: 'tree_orange',
    name: 'Cam Sành Miền Đông',
    description: 'Cam sành vỏ xanh bóng mọng nước ngọt thanh, kết trái đều đặn mỗi vụ.',
    saplingItemId: 'sapling_orange',
    saplingPrice: 550,
    harvestItemId: 'orchard_orange',
    harvestName: 'Cam Sành Mọng Nước',
    sellPrice: 45,
    maturationSec: 960, // 16m
    regrowSec: 600, // 10m
    yieldMin: 3,
    yieldMax: 5,
    unlockLevel: 3,
    harvestXp: 15,
    sprite: 'farm:tree_orange',
  },
  tree_pomelo: {
    species: 'tree_pomelo',
    name: 'Bưởi Tân Triều Biên Hòa',
    description:
      'Đặc sản trứ danh làng bưởi Tân Triều — tép mọng ngọt thanh, nguyên liệu pha Trà Bưởi Mật Ong.',
    saplingItemId: 'sapling_pomelo',
    saplingPrice: 700,
    harvestItemId: 'orchard_pomelo',
    harvestName: 'Bưởi Tân Triều Biên Hòa',
    sellPrice: 80,
    maturationSec: 1200, // 20m
    regrowSec: 720, // 12m
    yieldMin: 2,
    yieldMax: 4,
    unlockLevel: 3,
    harvestXp: 18,
    sprite: 'farm:tree_pomelo',
  },
  tree_durian: {
    species: 'tree_durian',
    name: 'Sầu Riêng Ri6 Hoàng Kim',
    description: 'Vua trái cây cơm vàng hạt lép béo ngậy, giá trị thương phẩm cực cao tại thị trấn.',
    saplingItemId: 'sapling_durian',
    saplingPrice: 1400,
    harvestItemId: 'orchard_durian',
    harvestName: 'Sầu Riêng Ri6 Thượng Hạng',
    sellPrice: 220,
    maturationSec: 1800, // 30m
    regrowSec: 1080, // 18m
    yieldMin: 1,
    yieldMax: 3,
    unlockLevel: 6,
    harvestXp: 28,
    sprite: 'farm:tree_durian',
  },
};

export const BEEHIVE_CONFIG = {
  itemId: 'supply_beehive',
  name: 'Thùng Ong Gỗ Langstroth',
  description:
    'Đặt tại Trại Ong để thu mật ong rừng mỗi 10 phút. Trồng từ 2 luống Hướng Dương / Sen Vàng để nâng cấp thành Mật Ong Hoa Sen Hoàng Gia (+25% tốc độ)!',
  coinPrice: 600,
  unlockLevel: 3,
  cycleDurationSec: 600, // 10m base (450s w/ flower synergy)
  synergyMinBloomingPlots: 2,
  synergySpeedMultiplier: 1.25,
  baseYieldItemId: 'yield_honey',
  baseYieldName: 'Mật Ong Hoa Rừng',
  baseYieldPrice: 110,
  royalYieldItemId: 'yield_royal_honey',
  royalYieldName: 'Mật Ong Hoa Sen Hoàng Gia',
  royalYieldPrice: 210,
  harvestXp: 15,
  sprite: 'farm:beehive',
} as const;

// ==========================================
// 4. LIVESTOCK TYPES & CATALOG
// ==========================================

export type AnimalType = 'chicken' | 'duck' | 'cow' | 'pig' | 'goat' | 'sheep';

export interface AnimalDef {
  type: AnimalType;
  name: string;
  facility: 'poultry_coop' | 'cattle_pasture' | 'pig_pen' | 'goat_pen';
  housingKind: 'coop' | 'barn';
  description: string;
  stockItemId: string;
  stockPrice: number;
  yieldItemId: string;
  yieldItem: string; // Interface contract compatibility
  yieldName: string;
  yieldPrice: number;
  feedItemId: string;
  feedName: string;
  feedIntervalSec: number;
  happinessBoost: number;
  petHappinessBoost: number;
  petCooldownSec: number;
  hungerDecaySec: number;
  soundBubble: string;
  sprite: string;
}

export const COOP_ANIMAL_TYPES: readonly AnimalType[] = ['chicken', 'duck'] as const;
export const BARN_ANIMAL_TYPES: readonly AnimalType[] = ['cow', 'pig', 'goat', 'sheep'] as const;

export const ANIMALS: Record<AnimalType, AnimalDef> = {
  chicken: {
    type: 'chicken',
    name: 'Gà Ri Thả Vườn',
    facility: 'poultry_coop',
    housingKind: 'coop',
    description: 'Gà ri lông vàng óng, mổ thóc lắt nhắt quanh ổ rơm, đẻ trứng rất đều.',
    stockItemId: 'stock_chicken',
    stockPrice: 200,
    yieldItemId: 'yield_egg',
    yieldItem: 'yield_egg',
    yieldName: 'Trứng Gà Ta Tươi',
    yieldPrice: 65,
    feedItemId: 'feed_grain',
    feedName: 'Thóc Bồ Thơm',
    feedIntervalSec: 300, // 5 minutes
    happinessBoost: 25,
    petHappinessBoost: 15,
    petCooldownSec: 180,
    hungerDecaySec: 600, // 10 minutes
    soundBubble: 'Cục tác! Cục ta cục tác!',
    sprite: 'farm:animal_chicken',
  },
  duck: {
    type: 'duck',
    name: 'Vịt Xiêm Bờ Ao',
    facility: 'poultry_coop',
    housingKind: 'coop',
    description: 'Vịt xiêm lông xám trắng, thích lạch bạch bơi lội và tắm mát dưới mương.',
    stockItemId: 'stock_duck',
    stockPrice: 220,
    yieldItemId: 'yield_duck_egg',
    yieldItem: 'yield_duck_egg',
    yieldName: 'Trứng Vịt Xiêm',
    yieldPrice: 75,
    feedItemId: 'feed_grain',
    feedName: 'Thóc Bồ Thơm',
    feedIntervalSec: 360, // 6 minutes
    happinessBoost: 25,
    petHappinessBoost: 15,
    petCooldownSec: 180,
    hungerDecaySec: 720,
    soundBubble: 'Cạp cạp cạp!',
    sprite: 'farm:animal_duck',
  },
  cow: {
    type: 'cow',
    name: 'Bò Sữa Đồng Nai',
    facility: 'cattle_pasture',
    housingKind: 'barn',
    description: 'Bò sữa Hà Lan thuần hóa, nhai cỏ chậm rãi bên máng gỗ, cho dòng sữa thơm béo.',
    stockItemId: 'stock_cow',
    stockPrice: 1800,
    yieldItemId: 'yield_milk',
    yieldItem: 'yield_milk',
    yieldName: 'Bình Sữa Bò Tươi',
    yieldPrice: 260,
    feedItemId: 'feed_hay',
    feedName: 'Rơm Khô Thượng Hạng',
    feedIntervalSec: 600, // 10 minutes
    happinessBoost: 15,
    petHappinessBoost: 18,
    petCooldownSec: 240,
    hungerDecaySec: 1200,
    soundBubble: 'Ùm bòoooo!',
    sprite: 'farm:animal_cow',
  },
  pig: {
    type: 'pig',
    name: 'Heo Mọi Sọc Dưa',
    facility: 'pig_pen',
    housingKind: 'barn',
    description: 'Heo sọc dưa háu ăn, thích đầm mình trong bãi sình ẩm ướt và ủi tìm nấm quý.',
    stockItemId: 'stock_pig',
    stockPrice: 800,
    yieldItemId: 'yield_truffle',
    yieldItem: 'yield_truffle',
    yieldName: 'Nấm Tràm Đầm Lầy',
    yieldPrice: 180,
    feedItemId: 'feed_corn_mash',
    feedName: 'Cám Bắp Lên Men',
    feedIntervalSec: 450, // 7.5 minutes
    happinessBoost: 20,
    petHappinessBoost: 15,
    petCooldownSec: 210,
    hungerDecaySec: 900,
    soundBubble: 'Ủn ỉn... zzz!',
    sprite: 'farm:animal_pig',
  },
  goat: {
    type: 'goat',
    name: 'Dê Núi Bách Thảo',
    facility: 'goat_pen',
    housingKind: 'barn',
    description: 'Dê Bách Thảo tinh nghịch, thích leo bục gỗ dốc đứng và gặm rơm trên cao.',
    stockItemId: 'stock_goat',
    stockPrice: 1200,
    yieldItemId: 'yield_goat_milk',
    yieldItem: 'yield_goat_milk',
    yieldName: 'Bình Sữa Dê Thanh Mát',
    yieldPrice: 210,
    feedItemId: 'feed_hay',
    feedName: 'Rơm Khô Thượng Hạng',
    feedIntervalSec: 500, // 8.3 minutes
    happinessBoost: 20,
    petHappinessBoost: 16,
    petCooldownSec: 210,
    hungerDecaySec: 1000,
    soundBubble: 'Be he he!',
    sprite: 'farm:animal_goat',
  },
  sheep: {
    type: 'sheep',
    name: 'Cừu Phan Rang',
    facility: 'goat_pen',
    housingKind: 'barn',
    description: 'Cừu Phan Rang chịu nắng gió tốt, cho lông cừu ấm áp mềm mại.',
    stockItemId: 'stock_sheep',
    stockPrice: 1400,
    yieldItemId: 'yield_wool',
    yieldItem: 'yield_wool',
    yieldName: 'Cuộn Len Cừu Trắng',
    yieldPrice: 240,
    feedItemId: 'feed_hay',
    feedName: 'Rơm Khô Thượng Hạng',
    feedIntervalSec: 540, // 9 minutes
    happinessBoost: 20,
    petHappinessBoost: 16,
    petCooldownSec: 210,
    hungerDecaySec: 1080,
    soundBubble: 'Beee beee!',
    sprite: 'farm:animal_sheep',
  },
};

// ==========================================
// 5. AQUACULTURE POND FISH TYPES & CATALOG
// ==========================================

export type PondFishSpecies = 'tra' | 'basa' | 'loc' | 'tom_cang' | 'bong_tuong';

export type PondFishStage = 'fingerling' | 'juvenile' | 'adult' | 'specialty';

export interface PondFishDef {
  species: PondFishSpecies;
  name: string;
  description: string;
  fingerlingItemId: string;
  fingerlingPrice: number;
  harvestItemId: string;
  marketWeightMinKg: number;
  marketWeightMaxKg: number;
  pricePerKg: number;
  growthDurationSec: number;
  feedItemIds: string[];
  stages: {
    juvenileWeightKg: number;
    adultWeightKg: number;
    specialtyWeightKg: number;
  };
  sprite: string;
}

export const POND_FISHES: Record<PondFishSpecies, PondFishDef> = {
  tra: {
    species: 'tra',
    name: 'Cá Tra Sông Tiền',
    description: 'Cá tra da trơn sông Tiền, vỗ béo bằng cám nổi thịt trắng phau béo ngậy.',
    fingerlingItemId: 'stock_fingerling_tra',
    fingerlingPrice: 150,
    harvestItemId: 'fish_pond_tra_harvest',
    marketWeightMinKg: 1.5,
    marketWeightMaxKg: 4.5,
    pricePerKg: 75,
    growthDurationSec: 900, // 15 mins to reach market size
    feedItemIds: ['feed_aquatic'],
    stages: {
      juvenileWeightKg: 0.8,
      adultWeightKg: 2.2,
      specialtyWeightKg: 3.8,
    },
    sprite: 'farm:pond_fish_tra',
  },
  basa: {
    species: 'basa',
    name: 'Cá Basa Bến Tre',
    description: 'Cá basa Bến Tre thớ thịt dày mọng, mình tròn vảy mỏng xuất khẩu trứ danh.',
    fingerlingItemId: 'stock_fingerling_basa',
    fingerlingPrice: 180,
    harvestItemId: 'fish_pond_basa_harvest',
    marketWeightMinKg: 1.2,
    marketWeightMaxKg: 3.8,
    pricePerKg: 95,
    growthDurationSec: 1200, // 20 mins
    feedItemIds: ['feed_aquatic'],
    stages: {
      juvenileWeightKg: 0.6,
      adultWeightKg: 1.8,
      specialtyWeightKg: 3.0,
    },
    sprite: 'farm:pond_fish_basa',
  },
  loc: {
    species: 'loc',
    name: 'Cá Lóc Bông Đồng Tháp',
    description: 'Cá lóc bông đồng thịt săn chắc, săn mồi nhanh như chớp, đặc sản sông nước.',
    fingerlingItemId: 'stock_fingerling_loc',
    fingerlingPrice: 220,
    harvestItemId: 'fish_pond_loc_harvest',
    marketWeightMinKg: 0.8,
    marketWeightMaxKg: 2.5,
    pricePerKg: 165,
    growthDurationSec: 1500, // 25 mins
    feedItemIds: ['feed_aquatic'],
    stages: {
      juvenileWeightKg: 0.4,
      adultWeightKg: 1.2,
      specialtyWeightKg: 2.0,
    },
    sprite: 'farm:pond_fish_loc',
  },
  tom_cang: {
    species: 'tom_cang',
    name: 'Tôm Càng Xanh Nam Bộ',
    description: 'Tôm càng xanh loại một, gạch son đầy đầu, thịt giòn sần sật ngọt lịm.',
    fingerlingItemId: 'stock_fingerling_tom_cang',
    fingerlingPrice: 260,
    harvestItemId: 'fish_pond_tom_cang_harvest',
    marketWeightMinKg: 0.2,
    marketWeightMaxKg: 0.65,
    pricePerKg: 760,
    growthDurationSec: 1800, // 30 mins
    feedItemIds: ['feed_aquatic'],
    stages: {
      juvenileWeightKg: 0.1,
      adultWeightKg: 0.35,
      specialtyWeightKg: 0.55,
    },
    sprite: 'farm:pond_fish_tom_cang',
  },
  bong_tuong: {
    species: 'bong_tuong',
    name: 'Cá Bống Tượng Sông Cửu Long',
    description: 'Cá bống tượng thịt thơm ngọt như thịt gà, loài cá nước ngọt cao cấp xuất khẩu.',
    fingerlingItemId: 'stock_fingerling_bong_tuong',
    fingerlingPrice: 300,
    harvestItemId: 'fish_pond_bong_tuong_harvest',
    marketWeightMinKg: 0.5,
    marketWeightMaxKg: 1.8,
    pricePerKg: 360,
    growthDurationSec: 2100, // 35 mins
    feedItemIds: ['feed_aquatic'],
    stages: {
      juvenileWeightKg: 0.3,
      adultWeightKg: 0.9,
      specialtyWeightKg: 1.5,
    },
    sprite: 'farm:pond_fish_bong_tuong',
  },
};

// ==========================================
// 6. ARTISAN PROCESSING STATIONS & RECIPES
// ==========================================

export type ArtisanStationId = 'grain_mill' | 'dairy_press' | 'jam_kettle' | 'craft_bench';

export type ArtisanRecipeId =
  | 'recipe_rice_flour'
  | 'recipe_corn_syrup'
  | 'recipe_artisan_cheese'
  | 'recipe_goat_butter'
  | 'recipe_strawberry_jam'
  | 'recipe_pomelo_tea'
  | 'recipe_lotus_elixir'
  | 'recipe_sunflower_bouquet'
  | 'recipe_chili_sauce'
  | 'recipe_smoked_fish'
  | 'recipe_jasmine_tea'
  | 'recipe_lavender_perfume'
  | 'recipe_dong_nai_coffee'
  | 'recipe_velvet_rose_elixir';

export interface ArtisanStationDef {
  id: ArtisanStationId;
  name: string;
  description: string;
  icon: string;
}

export interface ArtisanRecipeIngredient {
  itemId: string;
  quantity: number;
}

export interface ArtisanRecipeDef {
  id: ArtisanRecipeId;
  stationId: ArtisanStationId;
  name: string;
  description: string;
  inputs: readonly ArtisanRecipeIngredient[];
  outputItemId: string;
  outputName: string;
  outputQuantity: number;
  sellPrice: number; // per unit
  processDurationSec: number;
  requiredFarmLevel: number;
  xpReward: number;
  valueAddPct: number;
  sprite: string;
}

export const ARTISAN_STATIONS: Record<ArtisanStationId, ArtisanStationDef> = {
  grain_mill: {
    id: 'grain_mill',
    name: 'Cối Xay Gió Ngũ Cốc',
    description: 'Xay lúa gạo và ép bắp ngọt thành bột mịn và mạch nha nguyên chất.',
    icon: '🌾',
  },
  dairy_press: {
    id: 'dairy_press',
    name: 'Xưởng Ép Bơ & Phô Mai',
    description: 'Ủ sữa bò và sữa dê tươi thành phô mai và bơ thảo mộc béo ngậy.',
    icon: '🧀',
  },
  jam_kettle: {
    id: 'jam_kettle',
    name: 'Nồi Nấu Mứt & Trà Hoa',
    description: 'Cô đặc dâu tây, bưởi Tân Triều, sen vàng cùng mật ong nguyên chất.',
    icon: '🍯',
  },
  craft_bench: {
    id: 'craft_bench',
    name: 'Bàn Thủ Công Đặc Sản',
    description: 'Kết bó hoa hướng dương len cừu, làm tương ớt hiểm và hun khói cá tra.',
    icon: '💐',
  },
};

export const ARTISAN_RECIPES: Record<ArtisanRecipeId, ArtisanRecipeDef> = {
  recipe_rice_flour: {
    id: 'recipe_rice_flour',
    stationId: 'grain_mill',
    name: 'Bột Gạo Nàng Thơm',
    description: 'Bột gạo xay mịn thơm nức mùi lúa mới, bán giá cao hơn +70% so với bán lúa thô.',
    inputs: [{ itemId: 'crop_rice_harvest', quantity: 4 }],
    outputItemId: 'artisan_rice_flour',
    outputName: 'Bột Gạo Nàng Thơm',
    outputQuantity: 2,
    sellPrice: 75,
    processDurationSec: 120,
    requiredFarmLevel: 1,
    xpReward: 20,
    valueAddPct: 70,
    sprite: 'farm:artisan_rice_flour',
  },
  recipe_corn_syrup: {
    id: 'recipe_corn_syrup',
    stationId: 'grain_mill',
    name: 'Mạch Nha Bắp Ngọt',
    description: 'Si-rô mạch nha vàng óng cô đặc từ bắp nếp ngọt sữa Biên Hòa.',
    inputs: [{ itemId: 'crop_corn_harvest', quantity: 4 }],
    outputItemId: 'artisan_corn_syrup',
    outputName: 'Mạch Nha Bắp Ngọt',
    outputQuantity: 2,
    sellPrice: 120,
    processDurationSec: 180,
    requiredFarmLevel: 1,
    xpReward: 24,
    valueAddPct: 70,
    sprite: 'farm:artisan_corn_syrup',
  },
  recipe_artisan_cheese: {
    id: 'recipe_artisan_cheese',
    stationId: 'dairy_press',
    name: 'Phô Mai Bò Sữa Đồng Nai',
    description: 'Bánh phô mai ủ vàng ươm thơm béo từ sữa bò tươi nguyên chất.',
    inputs: [{ itemId: 'yield_milk', quantity: 2 }],
    outputItemId: 'artisan_cheese',
    outputName: 'Phô Mai Bò Sữa Đồng Nai',
    outputQuantity: 2,
    sellPrice: 430,
    processDurationSec: 300,
    requiredFarmLevel: 2,
    xpReward: 34,
    valueAddPct: 65,
    sprite: 'farm:artisan_cheese',
  },
  recipe_goat_butter: {
    id: 'recipe_goat_butter',
    stationId: 'dairy_press',
    name: 'Bơ Sữa Dê Thảo Mộc',
    description: 'Bơ sữa dê mềm mịn thanh mát, được các tiệm bánh thị trấn săn đón.',
    inputs: [{ itemId: 'yield_goat_milk', quantity: 2 }],
    outputItemId: 'artisan_goat_butter',
    outputName: 'Bơ Sữa Dê Thảo Mộc',
    outputQuantity: 2,
    sellPrice: 350,
    processDurationSec: 240,
    requiredFarmLevel: 2,
    xpReward: 30,
    valueAddPct: 67,
    sprite: 'farm:artisan_goat_butter',
  },
  recipe_strawberry_jam: {
    id: 'recipe_strawberry_jam',
    stationId: 'jam_kettle',
    name: 'Mứt Dâu Mật Ong',
    description: 'Hũ mứt dâu tây đỏ sánh quyện mật ong hoa rừng ngọt dịu.',
    inputs: [
      { itemId: 'crop_strawberry_harvest', quantity: 3 },
      { itemId: 'yield_honey', quantity: 1 },
    ],
    outputItemId: 'artisan_strawberry_jam',
    outputName: 'Mứt Dâu Mật Ong',
    outputQuantity: 2,
    sellPrice: 340,
    processDurationSec: 240,
    requiredFarmLevel: 4,
    xpReward: 36,
    valueAddPct: 72,
    sprite: 'farm:artisan_strawberry_jam',
  },
  recipe_pomelo_tea: {
    id: 'recipe_pomelo_tea',
    stationId: 'jam_kettle',
    name: 'Trà Bưởi Tân Triều Mật Ong',
    description: 'Đặc sản thanh nhiệt tinh tế chế biến từ bưởi Tân Triều và mật ong nguyên chất.',
    inputs: [
      { itemId: 'orchard_pomelo', quantity: 2 },
      { itemId: 'yield_honey', quantity: 1 },
    ],
    outputItemId: 'artisan_pomelo_tea',
    outputName: 'Trà Bưởi Tân Triều Mật Ong',
    outputQuantity: 2,
    sellPrice: 240,
    processDurationSec: 240,
    requiredFarmLevel: 3,
    xpReward: 32,
    valueAddPct: 78,
    sprite: 'farm:artisan_pomelo_tea',
  },
  recipe_lotus_elixir: {
    id: 'recipe_lotus_elixir',
    stationId: 'jam_kettle',
    name: 'Trà Sen Hoàng Kim Thượng Hạng',
    description: 'Tuyệt phẩm thủ công từ Sen Vàng Đồng Tháp và Mật Ong Hoa Sen Hoàng Gia (+84% giá trị!).',
    inputs: [
      { itemId: 'crop_golden_lotus_harvest', quantity: 2 },
      { itemId: 'yield_royal_honey', quantity: 1 },
    ],
    outputItemId: 'artisan_lotus_elixir',
    outputName: 'Trà Sen Hoàng Kim Thượng Hạng',
    outputQuantity: 2,
    sellPrice: 580,
    processDurationSec: 420,
    requiredFarmLevel: 5,
    xpReward: 55,
    valueAddPct: 84,
    sprite: 'farm:artisan_lotus_elixir',
  },
  recipe_sunflower_bouquet: {
    id: 'recipe_sunflower_bouquet',
    stationId: 'craft_bench',
    name: 'Bó Hoa Hướng Dương Len Thủ Công',
    description: 'Bó hướng dương nắng sớm gói bằng len cừu Phan Rang tinh xảo, quà tặng cực hot.',
    inputs: [
      { itemId: 'crop_sunflower_harvest', quantity: 3 },
      { itemId: 'yield_wool', quantity: 1 },
    ],
    outputItemId: 'artisan_bouquet',
    outputName: 'Bó Hoa Hướng Dương Len Thủ Công',
    outputQuantity: 2,
    sellPrice: 385,
    processDurationSec: 180,
    requiredFarmLevel: 2,
    xpReward: 30,
    valueAddPct: 72,
    sprite: 'farm:artisan_bouquet',
  },
  recipe_chili_sauce: {
    id: 'recipe_chili_sauce',
    stationId: 'craft_bench',
    name: 'Tương Ớt Hiểm Biên Hòa',
    description: 'Tương ớt xay nhuyễn cùng cà chua bi chín mọng, cay nồng thơm nức mũi.',
    inputs: [
      { itemId: 'crop_chili_harvest', quantity: 5 },
      { itemId: 'crop_tomato_harvest', quantity: 3 },
    ],
    outputItemId: 'artisan_chili_sauce',
    outputName: 'Tương Ớt Hiểm Biên Hòa',
    outputQuantity: 2,
    sellPrice: 165,
    processDurationSec: 150,
    requiredFarmLevel: 1,
    xpReward: 24,
    valueAddPct: 76,
    sprite: 'farm:artisan_chili_sauce',
  },
  recipe_smoked_fish: {
    id: 'recipe_smoked_fish',
    stationId: 'craft_bench',
    name: 'Cá Tra Xông Khói Miền Tây',
    description: 'Cá tra ao nhà tẩm ớt hiểm xông khói thơm lừng, nâng giá trị +89%!',
    inputs: [
      { itemId: 'fish_pond_tra_harvest', quantity: 2 },
      { itemId: 'crop_chili_harvest', quantity: 1 },
    ],
    outputItemId: 'artisan_smoked_fish',
    outputName: 'Cá Tra Xông Khói Miền Tây',
    outputQuantity: 2,
    sellPrice: 405,
    processDurationSec: 240,
    requiredFarmLevel: 3,
    xpReward: 34,
    valueAddPct: 71,
    sprite: 'farm:artisan_smoked_fish',
  },
  // FARM 3.0: VALLEY SPECIALTY ARTISAN RECIPES
  recipe_jasmine_tea: {
    id: 'recipe_jasmine_tea',
    stationId: 'jam_kettle',
    name: 'Trà Hoa Nhài Ướp Sương',
    description: 'Trà xanh ướp Hoa Nhài Biên Hòa và Mật Ong Hoa Rừng thơm ngát, nâng giá trị +75%!',
    inputs: [
      { itemId: 'crop_jasmine_harvest', quantity: 3 },
      { itemId: 'yield_honey', quantity: 1 },
    ],
    outputItemId: 'artisan_jasmine_tea',
    outputName: 'Trà Hoa Nhài Ướp Sương',
    outputQuantity: 2,
    sellPrice: 275,
    processDurationSec: 240,
    requiredFarmLevel: 3,
    xpReward: 38,
    valueAddPct: 75,
    sprite: 'farm:artisan_jasmine_tea',
  },
  recipe_lavender_perfume: {
    id: 'recipe_lavender_perfume',
    stationId: 'craft_bench',
    name: 'Tinh Dầu Oải Hương Thung Lũng',
    description: 'Lọ tinh dầu oải hương chưng cất cùng Mật Ong Hoa Sen Hoàng Gia thanh tao (+79% giá trị).',
    inputs: [
      { itemId: 'crop_lavender_harvest', quantity: 3 },
      { itemId: 'yield_royal_honey', quantity: 1 },
    ],
    outputItemId: 'artisan_lavender_perfume',
    outputName: 'Tinh Dầu Oải Hương Thung Lũng',
    outputQuantity: 2,
    sellPrice: 435,
    processDurationSec: 300,
    requiredFarmLevel: 4,
    xpReward: 46,
    valueAddPct: 79,
    sprite: 'farm:artisan_lavender_perfume',
  },
  recipe_dong_nai_coffee: {
    id: 'recipe_dong_nai_coffee',
    stationId: 'grain_mill',
    name: 'Cà Phê Phin Rang Mộc Đồng Nai',
    description:
      'Hạt Robusta Đồng Nai rang mộc kết hợp Sữa Bò Tươi béo ngậy, đặc sản trứ danh (+78% giá trị).',
    inputs: [
      { itemId: 'crop_robusta_coffee_harvest', quantity: 4 },
      { itemId: 'yield_milk', quantity: 1 },
    ],
    outputItemId: 'artisan_dong_nai_coffee',
    outputName: 'Cà Phê Phin Rang Mộc Đồng Nai',
    outputQuantity: 2,
    sellPrice: 650,
    processDurationSec: 360,
    requiredFarmLevel: 5,
    xpReward: 56,
    valueAddPct: 78,
    sprite: 'farm:artisan_dong_nai_coffee',
  },
  recipe_velvet_rose_elixir: {
    id: 'recipe_velvet_rose_elixir',
    stationId: 'jam_kettle',
    name: 'Nước Hoa Hồng Nhung & Trà Oolong',
    description:
      'Tuyệt phẩm Thung Lũng Hoa từ Hoa Hồng Nhung Cổ, Trà Oolong Cao Nguyên và Mật Ong Hoàng Gia (+86% giá trị!).',
    inputs: [
      { itemId: 'crop_velvet_rose_harvest', quantity: 2 },
      { itemId: 'crop_oolong_tea_harvest', quantity: 2 },
      { itemId: 'yield_royal_honey', quantity: 1 },
    ],
    outputItemId: 'artisan_velvet_rose_elixir',
    outputName: 'Nước Hoa Hồng Nhung & Trà Oolong',
    outputQuantity: 2,
    sellPrice: 735,
    processDurationSec: 420,
    requiredFarmLevel: 6,
    xpReward: 68,
    valueAddPct: 86,
    sprite: 'farm:artisan_velvet_rose_elixir',
  },
};

// ==========================================
// 7. TOOLS, FACILITIES, WAREHOUSE SILO & MASTERY
// ==========================================

export type FarmToolId = 'hoe' | 'watering_can' | 'scythe';

export interface FarmToolTierDef {
  tier: 1 | 2 | 3 | 4;
  name: string;
  description: string;
  upgradeCostCoin: number;
  requiredFarmLevel: number;
  aoePlots: number;
  moistureDurationSec?: number; // watering_can
  maxCharges?: number; // watering_can tank capacity (refillable at Well / Pond)
  doubleHarvestChance?: number; // scythe
  extraTillXp?: number; // hoe
}

export const FARM_TOOL_TIERS: Record<FarmToolId, readonly FarmToolTierDef[]> = {
  hoe: [
    {
      tier: 1,
      name: 'Cuốc Khai Hoang Cán Tre',
      description: 'Xới đất 1 ô mỗi lượt.',
      upgradeCostCoin: 0,
      requiredFarmLevel: 1,
      aoePlots: 1,
      extraTillXp: 0,
    },
    {
      tier: 2,
      name: 'Cuốc Thép Rèn Biên Hòa',
      description: 'Xới nhanh 3 ô cùng lúc.',
      upgradeCostCoin: 600,
      requiredFarmLevel: 2,
      aoePlots: 3,
      extraTillXp: 1,
    },
    {
      tier: 3,
      name: 'Cuốc Bạc Phù Sa',
      description: 'Xới nhanh 6 ô cùng lúc, đất tơi đều đẹp.',
      upgradeCostCoin: 1800,
      requiredFarmLevel: 5,
      aoePlots: 6,
      extraTillXp: 2,
    },
    {
      tier: 4,
      name: 'Cuốc Hoàng Kim Thần Nông',
      description: 'Xới thần tốc 9 ô (3×3) cùng lúc và thưởng thêm XP canh tác.',
      upgradeCostCoin: 4500,
      requiredFarmLevel: 8,
      aoePlots: 9,
      extraTillXp: 3,
    },
  ],
  watering_can: [
    {
      tier: 1,
      name: 'Bình Tưới Gáo Dừa',
      description: 'Tưới 1 ô mỗi lượt, bình chứa 24 lượt nước, giữ ẩm 30 phút.',
      upgradeCostCoin: 0,
      requiredFarmLevel: 1,
      aoePlots: 1,
      moistureDurationSec: 1800,
      maxCharges: 24,
    },
    {
      tier: 2,
      name: 'Bình Tưới Đồng Xanh',
      description: 'Tưới 3 ô cùng lúc, bình chứa 48 lượt nước, giữ ẩm 45 phút.',
      upgradeCostCoin: 800,
      requiredFarmLevel: 2,
      aoePlots: 3,
      moistureDurationSec: 2700,
      maxCharges: 48,
    },
    {
      tier: 3,
      name: 'Bình Tưới Bạc Mưa Rào',
      description: 'Tưới 6 ô cùng lúc, bình chứa 80 lượt nước, giữ ẩm 60 phút.',
      upgradeCostCoin: 2400,
      requiredFarmLevel: 5,
      aoePlots: 6,
      moistureDurationSec: 3600,
      maxCharges: 80,
    },
    {
      tier: 4,
      name: 'Bình Tưới Hoàng Kim Ngọc Lộ',
      description: 'Tưới 9 ô (3×3) cùng lúc, bình chứa 120 lượt nước, giữ ẩm sâu 90 phút.',
      upgradeCostCoin: 6000,
      requiredFarmLevel: 8,
      aoePlots: 9,
      moistureDurationSec: 5400,
      maxCharges: 120,
    },
  ],
  scythe: [
    {
      tier: 1,
      name: 'Liềm Gặt Cán Gỗ',
      description: 'Thu hoạch từng ô chín.',
      upgradeCostCoin: 0,
      requiredFarmLevel: 1,
      aoePlots: 1,
      doubleHarvestChance: 0,
    },
    {
      tier: 2,
      name: 'Liềm Thép Bén Ngọt',
      description: 'Thu hoạch 3 ô cùng lúc, +5% cơ hội thu hoạch gấp đôi.',
      upgradeCostCoin: 900,
      requiredFarmLevel: 3,
      aoePlots: 3,
      doubleHarvestChance: 0.05,
    },
    {
      tier: 3,
      name: 'Liềm Bạc Trăng Khuyết',
      description: 'Thu hoạch 6 ô cùng lúc, +10% cơ hội thu hoạch gấp đôi.',
      upgradeCostCoin: 2800,
      requiredFarmLevel: 6,
      aoePlots: 6,
      doubleHarvestChance: 0.1,
    },
    {
      tier: 4,
      name: 'Liềm Hoàng Kim Mùa Vàng',
      description: 'Thu hoạch 9 ô cùng lúc, +18% cơ hội thu hoạch gấp đôi!',
      upgradeCostCoin: 7000,
      requiredFarmLevel: 9,
      aoePlots: 9,
      doubleHarvestChance: 0.18,
    },
  ],
};

export type FarmFacilityId = 'silo' | 'coop' | 'barn' | 'greenhouse' | 'artisan_mill' | 'aerator';

export interface FarmFacilityTierDef {
  level: number;
  name: string;
  description: string;
  upgradeCostCoin: number;
  requiredFarmLevel: number;
  capacity?: number; // silo, coop, barn, artisan_mill slots
  speedBonusPct?: number; // coop, barn, greenhouse, artisan_mill, aerator
  qualityBonusPct?: number; // barn, greenhouse, aerator
}

export const FARM_FACILITY_TIERS: Record<Exclude<FarmFacilityId, 'silo'>, readonly FarmFacilityTierDef[]> = {
  coop: [
    {
      level: 1,
      name: 'Chuồng Gia Cầm Khởi Đầu',
      description: 'Nuôi tối đa 6 gà/vịt.',
      upgradeCostCoin: 0,
      requiredFarmLevel: 1,
      capacity: 6,
      speedBonusPct: 0,
    },
    {
      level: 2,
      name: 'Chuồng Gia Cầm Mái Ngói',
      description: 'Tối đa 10 gà/vịt, tăng +10% tốc độ đẻ trứng.',
      upgradeCostCoin: 1200,
      requiredFarmLevel: 3,
      capacity: 10,
      speedBonusPct: 10,
    },
    {
      level: 3,
      name: 'Trang Trại Gia Cầm Chuẩn Vàng',
      description: 'Tối đa 14 gà/vịt, +20% tốc độ & +8% tỷ lệ trứng chất lượng cao.',
      upgradeCostCoin: 3600,
      requiredFarmLevel: 6,
      capacity: 14,
      speedBonusPct: 20,
      qualityBonusPct: 8,
    },
  ],
  barn: [
    {
      level: 1,
      name: 'Chuồng Trại Gia Súc Cơ Bản',
      description: 'Nuôi tối đa 6 gia súc lớn (bò, heo, dê, cừu).',
      upgradeCostCoin: 0,
      requiredFarmLevel: 1,
      capacity: 6,
      speedBonusPct: 0,
    },
    {
      level: 2,
      name: 'Chuồng Trại Gỗ Thông Rộng Rãi',
      description: 'Tối đa 10 gia súc lớn, tăng +10% tốc độ sản xuất.',
      upgradeCostCoin: 2500,
      requiredFarmLevel: 4,
      capacity: 10,
      speedBonusPct: 10,
    },
    {
      level: 3,
      name: 'Đại Nông Trại Chăn Nuôi',
      description: 'Tối đa 16 gia súc lớn, +20% tốc độ & +10% chất lượng sữa/len/nấm.',
      upgradeCostCoin: 7500,
      requiredFarmLevel: 7,
      capacity: 16,
      speedBonusPct: 20,
      qualityBonusPct: 10,
    },
  ],
  greenhouse: [
    {
      level: 0,
      name: 'Nhà Kính Chưa Khai Mở',
      description: 'Nâng cấp lên Cấp 1 để mở khóa 12 luống nhà kính tưới tự động & chống mưa bão.',
      upgradeCostCoin: 0,
      requiredFarmLevel: 1,
      capacity: 0,
      speedBonusPct: 0,
    },
    {
      level: 1,
      name: 'Nhà Kính Bốn Mùa',
      description:
        'Mở khóa 12 luống nhà kính (tặng sẵn 4 ô miễn phí), tự giữ ẩm vĩnh viễn, +25% tốc độ lớn & trồng Sen Vàng!',
      upgradeCostCoin: 6000,
      requiredFarmLevel: 5,
      capacity: 12,
      speedBonusPct: 25,
      qualityBonusPct: 10,
    },
    {
      level: 2,
      name: 'Nhà Kính Hoàng Gia Điều Hòa',
      description: 'Tăng +40% tốc độ lớn trong nhà kính và +15% tỷ lệ đột biến Ngũ Sắc!',
      upgradeCostCoin: 15000,
      requiredFarmLevel: 8,
      capacity: 12,
      speedBonusPct: 40,
      qualityBonusPct: 15,
    },
  ],
  artisan_mill: [
    {
      level: 1,
      name: 'Xưởng Chế Biến Thủ Công Cấp 1',
      description: 'Chạy đồng thời 2 dây chuyền chế biến nông sản.',
      upgradeCostCoin: 0,
      requiredFarmLevel: 1,
      capacity: 2,
      speedBonusPct: 0,
    },
    {
      level: 2,
      name: 'Xưởng Cối Xay Gió Cấp 2',
      description: 'Chạy đồng thời 4 dây chuyền, giảm 10% thời gian chế biến.',
      upgradeCostCoin: 2000,
      requiredFarmLevel: 3,
      capacity: 4,
      speedBonusPct: 10,
    },
    {
      level: 3,
      name: 'Xưởng Đặc Sản Biên Hòa Cấp 3',
      description: 'Chạy đồng thời 6 dây chuyền, giảm 20% thời gian chế biến.',
      upgradeCostCoin: 6000,
      requiredFarmLevel: 6,
      capacity: 6,
      speedBonusPct: 20,
    },
    {
      level: 4,
      name: 'Đại Xưởng Nghệ Nhân Hoàng Kim',
      description: 'Chạy đồng thời 8 dây chuyền, giảm 30% thời gian chế biến!',
      upgradeCostCoin: 16000,
      requiredFarmLevel: 9,
      capacity: 8,
      speedBonusPct: 30,
    },
  ],
  aerator: [
    {
      level: 0,
      name: 'Ao Sen Tự Nhiên',
      description: 'Chưa lắp guồng nước sục khí oxy.',
      upgradeCostCoin: 0,
      requiredFarmLevel: 1,
      speedBonusPct: 0,
      qualityBonusPct: 0,
    },
    {
      level: 1,
      name: 'Guồng Nước Sục Khí Oxy',
      description: 'Guồng gỗ quay sủi bọt giúp cá & tôm ao lớn nhanh hơn +15%.',
      upgradeCostCoin: 1500,
      requiredFarmLevel: 2,
      speedBonusPct: 15,
      qualityBonusPct: 5,
    },
    {
      level: 2,
      name: 'Guồng Nước Tuần Hoàn Công Nghệ',
      description: 'Tăng +30% tốc độ nuôi cá ao và thưởng +15% giá trị cá đạt hạng Đặc Sản!',
      upgradeCostCoin: 4500,
      requiredFarmLevel: 5,
      speedBonusPct: 30,
      qualityBonusPct: 15,
    },
  ],
};

export type WarehouseTab = 'crops' | 'animal_products' | 'artisan' | 'orchard' | 'seeds_stocks' | 'supplies';

export interface WarehouseUpgradeTier {
  tier: number;
  capacity: number;
  upgradeCostCoin: number;
}

export const BASE_WAREHOUSE_CAPACITY = 100;
export const MAX_WAREHOUSE_CAPACITY = 1000;
export const WAREHOUSE_UPGRADE_STEP = 50;

export const WAREHOUSE_UPGRADE_TIERS: WarehouseUpgradeTier[] = [
  { tier: 1, capacity: 150, upgradeCostCoin: 1000 },
  { tier: 2, capacity: 200, upgradeCostCoin: 2500 },
  { tier: 3, capacity: 250, upgradeCostCoin: 5000 },
  { tier: 4, capacity: 300, upgradeCostCoin: 10000 },
  { tier: 5, capacity: 350, upgradeCostCoin: 18000 },
  { tier: 6, capacity: 400, upgradeCostCoin: 28000 },
  { tier: 7, capacity: 450, upgradeCostCoin: 40000 },
  { tier: 8, capacity: 500, upgradeCostCoin: 55000 },
  { tier: 9, capacity: 700, upgradeCostCoin: 80000 },
  { tier: 10, capacity: 1000, upgradeCostCoin: 120000 },
];

export function getWarehouseTabForItem(itemId: string): WarehouseTab {
  if (itemId.startsWith('crop_') && itemId.endsWith('_harvest')) {
    return 'crops';
  }
  if (itemId.startsWith('artisan_')) {
    return 'artisan';
  }
  if (itemId.startsWith('orchard_')) {
    return 'orchard';
  }
  if (itemId.startsWith('yield_') || itemId.startsWith('fish_pond_')) {
    return 'animal_products';
  }
  if (itemId.startsWith('seed_') || itemId.startsWith('stock_') || itemId.startsWith('sapling_')) {
    return 'seeds_stocks';
  }
  return 'supplies';
}

// ==========================================
// 8. FARM MASTERY & LEVEL PROGRESSION (LV 1..20)
// ==========================================

export const MAX_FARM_LEVEL = 20;

export const FARM_XP_REWARDS = {
  till: 3,
  plant: 4,
  water: 3,
  fertilize: 4,
  harvest: 12,
  petAnimal: 8,
  feedAnimal: 10,
  collectAnimal: 12,
  orchardHarvest: 15,
  beehiveHarvest: 15,
  pondHarvest: 18,
  artisanCollect: 25,
  orderFulfillBase: 60,
} as const;

export const FARM_MASTERY_TITLES = [
  { minLevel: 1, title: 'Nông Dân Khởi Nghiệp' },
  { minLevel: 3, title: 'Chủ Vườn Đồng Nai' },
  { minLevel: 5, title: 'Nghệ Nhân Nhà Kính' },
  { minLevel: 8, title: 'Điền Chủ Thịnh Vượng' },
  { minLevel: 12, title: 'Bậc Thầy Canh Tác' },
  { minLevel: 16, title: 'Huyền Thoại Nông Trang' },
] as const;

export const FARM_MASTERY = {
  maxLevel: MAX_FARM_LEVEL,
  sellBonusPctPerLevel: 2,
  maxSellBonusPct: 30,
  xpRewards: FARM_XP_REWARDS,
  titles: FARM_MASTERY_TITLES,
} as const;

/** XP required to advance from `level` to `level + 1` (Lv1->2 = 100 XP). */
export function xpRequiredForFarmLevel(level: number): number {
  const clamped = Math.max(1, Math.min(MAX_FARM_LEVEL, Math.floor(level)));
  return Math.round(100 * Math.pow(clamped, 1.45));
}

export function getFarmLevelProgress(totalXp: number): {
  level: number;
  currentLevelXp: number;
  xpToNext: number;
  progressPct: number;
  title: string;
  sellBonusPct: number;
} {
  let remaining = Math.max(0, Math.floor(totalXp));
  let level = 1;
  while (level < MAX_FARM_LEVEL) {
    const needed = xpRequiredForFarmLevel(level);
    if (remaining < needed) break;
    remaining -= needed;
    level++;
  }
  const xpToNext = level >= MAX_FARM_LEVEL ? 0 : xpRequiredForFarmLevel(level);
  const progressPct =
    level >= MAX_FARM_LEVEL || xpToNext === 0 ? 100 : Math.min(100, Math.floor((remaining / xpToNext) * 100));
  return {
    level,
    currentLevelXp: remaining,
    xpToNext,
    progressPct,
    title: getFarmTitle(level),
    sellBonusPct: getFarmMasterySellBonusPct(level),
  };
}

export function getFarmMasterySellBonusPct(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  return Math.min(FARM_MASTERY.maxSellBonusPct, (lv - 1) * FARM_MASTERY.sellBonusPctPerLevel);
}

export function getFarmTitle(level: number): string {
  let title: string = FARM_MASTERY_TITLES[0].title;
  for (const entry of FARM_MASTERY_TITLES) {
    if (level >= entry.minLevel) title = entry.title;
  }
  return title;
}

// ==========================================
// 9. BÁC SÁU SHOP, CONTRACTS & TIERED ORDERS
// ==========================================

export type FarmShopCategory = 'seeds' | 'orchard' | 'livestock' | 'feed' | 'supplies';

export interface FarmShopItemDef {
  id: string;
  name: string;
  category: FarmShopCategory;
  coinPrice: number;
  description: string;
  unit: string;
  sprite: string;
  unlockLevel?: number;
}

/** Interface contract alias for shop item */
export type ShopItemDef = FarmShopItemDef;

export interface MarketContractDef {
  id: string;
  title: string;
  clientName: string;
  description: string;
  requiredItemId: string;
  requiredQuantity: number;
  rewardCoin: number;
  rewardFame: number;
  bonusPercent: number; // e.g. 25 for +25%
}

export interface FarmOrderItemReq {
  itemId: string;
  quantity: number;
}

export interface FarmOrderTemplateDef {
  id: string;
  tier: 1 | 2 | 3;
  minFarmLevel: number;
  title: string;
  clientName: string;
  description: string;
  items: readonly FarmOrderItemReq[];
  bonusPercent: number;
  rewardCoin: number;
  rewardXp: number;
  rewardFame: number;
  rewardReputation: number;
}

export const BAC_SAU_SHOP_ITEMS: FarmShopItemDef[] = [
  // SEEDS (9 crops)
  {
    id: 'seed_carrot',
    name: 'Hạt Giống Cà Rốt Đỏ Đà Lạt',
    category: 'seeds',
    coinPrice: 25,
    unit: 'túi giống',
    description: 'Cà rốt đỏ giòn ngọt thu hoạch siêu nhanh chỉ 2 phút, cực hợp người mới.',
    sprite: 'farm:seed_carrot',
    unlockLevel: 1,
  },
  {
    id: 'seed_rice',
    name: 'Hạt Giống Lúa Nước Nàng Thơm',
    category: 'seeds',
    coinPrice: 30,
    unit: 'túi giống',
    description: 'Lúa Nàng Thơm Chợ Đào trĩu hạt, thích hợp đất phù sa màu mỡ.',
    sprite: 'farm:seed_rice',
    unlockLevel: 1,
  },
  {
    id: 'seed_tomato',
    name: 'Hạt Giống Cà Chua Bi',
    category: 'seeds',
    coinPrice: 45,
    unit: 'túi giống',
    description: 'Cà chua bi trái tròn sai chùm, thu hoạch nhanh chóng.',
    sprite: 'farm:seed_tomato',
    unlockLevel: 1,
  },
  {
    id: 'seed_corn',
    name: 'Hạt Giống Bắp Ngô Ngọt Sữa',
    category: 'seeds',
    coinPrice: 50,
    unit: 'túi giống',
    description: 'Ngô nếp ngọt sữa hạt đều bắp to, chống chịu sâu bệnh tốt.',
    sprite: 'farm:seed_corn',
    unlockLevel: 1,
  },
  {
    id: 'seed_chili',
    name: 'Hạt Giống Ớt Hiểm Chỉ Thiên',
    category: 'seeds',
    coinPrice: 60,
    unit: 'túi giống',
    description: 'Ớt hiểm cay nồng đặc sản sông nước Nam Bộ.',
    sprite: 'farm:seed_chili',
    unlockLevel: 1,
  },
  {
    id: 'seed_sunflower',
    name: 'Hạt Giống Hướng Dương Nắng Sớm',
    category: 'seeds',
    coinPrice: 85,
    unit: 'túi giống',
    description: 'Hoa hướng dương rực vàng giúp thùng ong tăng +25% tốc độ cho mật!',
    sprite: 'farm:seed_sunflower',
    unlockLevel: 2,
  },
  {
    id: 'seed_watermelon',
    name: 'Hạt Giống Dưa Hấu Ruột Đỏ',
    category: 'seeds',
    coinPrice: 120,
    unit: 'túi giống',
    description: 'Dưa hấu Long An vỏ sọc mỏng ruột đỏ ngọt lịm mọng nước.',
    sprite: 'farm:seed_watermelon',
    unlockLevel: 2,
  },
  {
    id: 'seed_strawberry',
    name: 'Hạt Giống Dâu Tây Đỏ Mọng',
    category: 'seeds',
    coinPrice: 160,
    unit: 'túi giống',
    description: 'Dâu tây chín đỏ mọng nước, chế biến Mứt Dâu Mật Ong bán siêu lời.',
    sprite: 'farm:seed_strawberry',
    unlockLevel: 4,
  },
  {
    id: 'seed_golden_lotus',
    name: 'Hạt Giống Sen Vàng Đồng Tháp',
    category: 'seeds',
    coinPrice: 320,
    unit: 'hạt quý',
    description: 'Giống sen vàng trồng trong Nhà Kính, mở khóa Mật Ong Hoa Sen Hoàng Gia.',
    sprite: 'farm:seed_golden_lotus',
    unlockLevel: 5,
  },
  // FARM 3.0 VALLEY SPECIALTY SEEDS
  {
    id: 'seed_jasmine',
    name: 'Hạt Giống Hoa Nhài Biên Hòa',
    category: 'seeds',
    coinPrice: 110,
    unit: 'túi giống',
    description: 'Trồng tại Thung Lũng Hoa, hương nhài ngọt thanh hút ong và nấu Trà Hoa Nhài.',
    sprite: 'farm:seed_jasmine',
    unlockLevel: 3,
  },
  {
    id: 'seed_lavender',
    name: 'Hạt Giống Oải Hương Sương Sớm',
    category: 'seeds',
    coinPrice: 150,
    unit: 'túi giống',
    description: 'Trồng tại Thung Lũng Hoa, chế biến Tinh Dầu Oải Hương giá trị cao tại Chợ Nổi.',
    sprite: 'farm:seed_lavender',
    unlockLevel: 4,
  },
  {
    id: 'seed_oolong_tea',
    name: 'Hạt Giống Trà Oolong Cao Nguyên',
    category: 'seeds',
    coinPrice: 190,
    unit: 'túi giống',
    description: 'Trồng tại Đồi Trà & Cà Phê Thung Lũng, búp trà xanh ngọc được thương lái ưa chuộng.',
    sprite: 'farm:seed_oolong_tea',
    unlockLevel: 5,
  },
  {
    id: 'seed_robusta_coffee',
    name: 'Hạt Giống Cà Phê Robusta Đồng Nai',
    category: 'seeds',
    coinPrice: 230,
    unit: 'túi giống',
    description: 'Trồng tại Đồi Trà & Cà Phê Thung Lũng, xay Cà Phê Phin Rang Mộc bán siêu lời.',
    sprite: 'farm:seed_robusta_coffee',
    unlockLevel: 5,
  },
  {
    id: 'seed_velvet_rose',
    name: 'Hạt Giống Hoa Hồng Nhung Cổ',
    category: 'seeds',
    coinPrice: 280,
    unit: 'hạt quý',
    description: 'Loài hồng nhung quý hiếm bậc nhất Thung Lũng Hoa Biên Hòa, thu hút ong mật Hoàng Gia.',
    sprite: 'farm:seed_velvet_rose',
    unlockLevel: 6,
  },

  // ORCHARD SAPLINGS & BEEHIVES
  {
    id: 'sapling_mango',
    name: 'Cây Giống Xoài Cát Hòa Lộc',
    category: 'orchard',
    coinPrice: 450,
    unit: 'cây giống',
    description: 'Trồng một lần tại Vườn Cây Ăn Trái, hái xoài chín thơm lừng mãi mãi.',
    sprite: 'farm:sapling_mango',
    unlockLevel: 3,
  },
  {
    id: 'sapling_orange',
    name: 'Cây Giống Cam Sành Miền Đông',
    category: 'orchard',
    coinPrice: 550,
    unit: 'cây giống',
    description: 'Cây cam sành sai trĩu quả, cho thu hoạch đều đặn mỗi 10 phút.',
    sprite: 'farm:sapling_orange',
    unlockLevel: 3,
  },
  {
    id: 'sapling_pomelo',
    name: 'Cây Giống Bưởi Tân Triều Biên Hòa',
    category: 'orchard',
    coinPrice: 700,
    unit: 'cây giống',
    description: 'Đặc sản bưởi Tân Triều nổi tiếng, dùng nấu Trà Bưởi Mật Ong.',
    sprite: 'farm:sapling_pomelo',
    unlockLevel: 3,
  },
  {
    id: 'sapling_durian',
    name: 'Cây Giống Sầu Riêng Ri6 Hoàng Kim',
    category: 'orchard',
    coinPrice: 1400,
    unit: 'cây giống',
    description: 'Cây sầu riêng Ri6 lâu năm giá trị thương phẩm cực cao.',
    sprite: 'farm:sapling_durian',
    unlockLevel: 6,
  },
  {
    id: 'supply_beehive',
    name: 'Thùng Ong Gỗ Langstroth',
    category: 'orchard',
    coinPrice: 600,
    unit: 'thùng ong',
    description: 'Đặt tại Trại Ong để thu Mật Ong Hoa Rừng & Mật Ong Hoa Sen Hoàng Gia.',
    sprite: 'farm:beehive',
    unlockLevel: 3,
  },

  // LIVESTOCK CON GIỐNG
  {
    id: 'stock_chicken',
    name: 'Gà Ri Con Lông Vàng',
    category: 'livestock',
    coinPrice: 200,
    unit: 'con giống',
    description: 'Gà ri giống nhanh nhẹn, thích mổ thóc quanh ổ rơm.',
    sprite: 'farm:stock_chicken',
  },
  {
    id: 'stock_duck',
    name: 'Vịt Xiêm Con Bờ Ao',
    category: 'livestock',
    coinPrice: 220,
    unit: 'con giống',
    description: 'Vịt xiêm con lạch bạch dễ thương, thích tắm mát dưới mương.',
    sprite: 'farm:stock_duck',
  },
  {
    id: 'stock_pig',
    name: 'Heo Mọi Con Sọc Dưa',
    category: 'livestock',
    coinPrice: 800,
    unit: 'con giống',
    description: 'Heo sọc dưa háu ăn, thích ủi bùn tắm mát trong bãi sình.',
    sprite: 'farm:stock_pig',
  },
  {
    id: 'stock_goat',
    name: 'Dê Con Bách Thảo',
    category: 'livestock',
    coinPrice: 1200,
    unit: 'con giống',
    description: 'Dê Bách Thảo leo dốc khỏe khoắn, cho sữa thơm thanh ngọt.',
    sprite: 'farm:stock_goat',
  },
  {
    id: 'stock_sheep',
    name: 'Cừu Con Phan Rang',
    category: 'livestock',
    coinPrice: 1400,
    unit: 'con giống',
    description: 'Cừu con lông xoăn tít thích ăn cỏ khô và leo dốc.',
    sprite: 'farm:stock_sheep',
  },
  {
    id: 'stock_cow',
    name: 'Bê Con Sữa Hà Lan',
    category: 'livestock',
    coinPrice: 1800,
    unit: 'con giống',
    description: 'Bê con đốm trắng đen giống tốt, cho lượng sữa dồi dào.',
    sprite: 'farm:stock_cow',
  },

  // AQUACULTURE FINGERLINGS
  {
    id: 'stock_fingerling_tra',
    name: 'Cá Tra Bột Sông Tiền',
    category: 'livestock',
    coinPrice: 150,
    unit: 'bọc giống',
    description: 'Cá tra giống khỏe quẫy nước mạnh mẽ thả nuôi đầm sâu.',
    sprite: 'farm:stock_fingerling_tra',
  },
  {
    id: 'stock_fingerling_basa',
    name: 'Cá Basa Giống Bến Tre',
    category: 'livestock',
    coinPrice: 180,
    unit: 'bọc giống',
    description: 'Cá basa giống béo tròn lớn nhanh khi nuôi ao nước ngọt.',
    sprite: 'farm:stock_fingerling_basa',
  },
  {
    id: 'stock_fingerling_loc',
    name: 'Cá Lóc Bông Giống Đồng Tháp',
    category: 'livestock',
    coinPrice: 220,
    unit: 'bọc giống',
    description: 'Cá lóc bông con háu ăn, thịt chắc nịch đậm đà.',
    sprite: 'farm:stock_fingerling_loc',
  },
  {
    id: 'stock_fingerling_tom_cang',
    name: 'Tôm Càng Xanh Giống Nam Bộ',
    category: 'livestock',
    coinPrice: 260,
    unit: 'bọc giống',
    description: 'Ấu trùng tôm càng xanh trong suốt, cặp càng xanh dương đặc trưng.',
    sprite: 'farm:stock_fingerling_tom_cang',
  },
  {
    id: 'stock_fingerling_bong_tuong',
    name: 'Cá Bống Tượng Giống Sông Cửu Long',
    category: 'livestock',
    coinPrice: 300,
    unit: 'bọc giống',
    description: 'Cá bống tượng giống háu ăn, thích râm mát dưới bè nổi ao nhà.',
    sprite: 'farm:stock_fingerling_bong_tuong',
  },

  // FEED
  {
    id: 'feed_grain',
    name: 'Thóc Bồ Thơm',
    category: 'feed',
    coinPrice: 35,
    unit: 'bao tải',
    description: 'Hạt thóc chắc mẩy phơi ráo nắng, thức ăn cho gà và vịt.',
    sprite: 'farm:feed_grain',
  },
  {
    id: 'feed_corn_mash',
    name: 'Cám Bắp Lên Men',
    category: 'feed',
    coinPrice: 50,
    unit: 'thùng cám',
    description: 'Cám bắp ủ men thơm nồng kích thích tiêu hóa của heo mọi.',
    sprite: 'farm:feed_corn_mash',
  },
  {
    id: 'feed_hay',
    name: 'Rơm Khô Thượng Hạng',
    category: 'feed',
    coinPrice: 60,
    unit: 'bó rơm',
    description: 'Rơm cuộn vàng óng thơm mùi cỏ mật cho bò, dê và cừu.',
    sprite: 'farm:feed_hay',
  },
  {
    id: 'feed_aquatic',
    name: 'Cám Thủy Sản Viên Nổi',
    category: 'feed',
    coinPrice: 40,
    unit: 'bao 5kg',
    description: 'Viên cám nổi giàu đạm giúp cá ao tranh mồi lớn nhanh vù vù.',
    sprite: 'farm:feed_aquatic',
  },

  // SUPPLIES & EQUIPMENT (Zero-Dead-Ends: every supply item has real server gameplay impact!)
  {
    id: 'fertilizer_bio',
    name: 'Phân Vi Sinh Thúc Mầm',
    category: 'supplies',
    coinPrice: 25,
    unit: 'bọc men',
    description: 'Men vi sinh hữu cơ giảm 50% thời gian lớn của cây trồng.',
    sprite: 'farm:fertilizer_bio',
  },
  {
    id: 'fertilizer_worm',
    name: 'Phân Trùn Quế Hữu Cơ',
    category: 'supplies',
    coinPrice: 55,
    unit: 'bao 10kg',
    description: 'Bón lót đất tơi xốp tăng +50% năng suất nông sản khi thu hoạch.',
    sprite: 'farm:fertilizer_worm',
    unlockLevel: 2,
  },
  {
    id: 'fertilizer_golden',
    name: 'Phân Hoàng Kim Đột Biến',
    category: 'supplies',
    coinPrice: 110,
    unit: 'hũ tinh chất',
    description: 'Tăng mạnh cơ hội nông sản Vàng & Đột Biến Ngũ Sắc, +25% sản lượng, giảm 20% thời gian lớn.',
    sprite: 'farm:fertilizer_golden',
    unlockLevel: 3,
  },
  {
    id: 'sprinkler_basic',
    name: 'Vòi Phun Sương Tự Động',
    category: 'supplies',
    coinPrice: 400,
    unit: 'bộ vòi',
    description: 'Lắp lên ô đất để tự giữ ẩm vĩnh viễn cho cụm 3 ô liền kề!',
    sprite: 'farm:sprinkler_basic',
    unlockLevel: 2,
  },
  {
    id: 'sprinkler_gold',
    name: 'Hệ Thống Tưới Phun Hoàng Kim',
    category: 'supplies',
    coinPrice: 1200,
    unit: 'bộ tưới 3×3',
    description: 'Tự giữ ẩm 9 ô (3×3) và tăng +10% tỷ lệ nông sản chất lượng cao!',
    sprite: 'farm:sprinkler_gold',
    unlockLevel: 5,
  },
  {
    id: 'waterwheel_aerator',
    name: 'Guồng Nước Sục Khí Oxy',
    category: 'supplies',
    coinPrice: 1500,
    unit: 'bộ guồng',
    description: 'Kích hoạt guồng nước quay trên Ao Sen, tăng +15% tốc độ lớn cho toàn bộ cá ao!',
    sprite: 'farm:waterwheel_aerator',
    unlockLevel: 2,
  },
  // FARM 3.0 TRACTOR & AUTOMATION SUPPLIES (also discounted on Floating Market Boats!)
  {
    id: TRACTOR_FUEL_CONFIG.fuelItemId,
    name: 'Nhiên Liệu Sinh Học Nông Trại',
    category: 'supplies',
    coinPrice: TRACTOR_FUEL_CONFIG.canisterShopPrice,
    unit: 'can 30L',
    description: 'Nạp +30 nhiên liệu cho Máy Cày Nông Trại (mua rẻ hơn tại Ghe Cơ Khí Chợ Nổi!).',
    sprite: 'farm:tractor_bio_fuel',
    unlockLevel: 3,
  },
  {
    id: TRACTOR_FUEL_CONFIG.partItemId,
    name: 'Linh Kiện Cơ Khí Máy Cày',
    category: 'supplies',
    coinPrice: TRACTOR_FUEL_CONFIG.partShopPrice,
    unit: 'bộ linh kiện',
    description: 'Phụ tùng nâng cấp Máy Cày lên Cấp 2 & Cấp 3 (rẻ hơn tại Ghe Chợ Nổi từ Lv.3!).',
    sprite: 'farm:tractor_part',
    unlockLevel: 5,
  },
  {
    id: HELPER_SUPPLY_CONFIG.voucherItemId,
    name: 'Phiếu Hợp Đồng Trợ Lý 6 Giờ',
    category: 'supplies',
    coinPrice: HELPER_SUPPLY_CONFIG.voucherShopPrice,
    unit: 'phiếu',
    description: 'Thuê hoặc gia hạn 6 giờ làm việc + hồi đầy năng lượng cho bất kỳ Trợ Lý nào!',
    sprite: 'farm:helper_contract_voucher',
    unlockLevel: 2,
  },
  {
    id: HELPER_SUPPLY_CONFIG.scarecrowChipItemId,
    name: 'Vi Mạch Bù Nhìn AI',
    category: 'supplies',
    coinPrice: HELPER_SUPPLY_CONFIG.scarecrowChipShopPrice,
    unit: 'vi mạch',
    description: 'Linh kiện kích hoạt và nâng cấp Bù Nhìn Trợ Lý AI (+5%→+15% tỷ lệ nông sản quý!).',
    sprite: 'farm:ai_scarecrow_chip',
    unlockLevel: 4,
  },
];

const SHOP_BUYABLE_ID_SET = new Set(BAC_SAU_SHOP_ITEMS.map((item) => item.id));

/** Strict allowlist closing raw-produce buyback exploits in Bác Sáu Shop. */
export function isFarmShopBuyableItem(itemId: string): boolean {
  return SHOP_BUYABLE_ID_SET.has(itemId);
}

/** Legacy 6 daily contracts retained 100% for backward compatibility & Resident Quests */
export const DAILY_MARKET_CONTRACTS: MarketContractDef[] = [
  {
    id: 'contract_rice_50',
    title: 'Hợp Đồng Cung Ứng Lúa Nàng Thơm',
    clientName: 'Vựa Gạo Miền Tây - Chợ Bình Điền',
    description: 'Giao 50 bó lúa vàng Nàng Thơm đạt chuẩn xuất khẩu.',
    requiredItemId: 'crop_rice_harvest',
    requiredQuantity: 50,
    rewardCoin: 1375, // 50 * 22c = 1100c base + 25% bonus (275c)
    rewardFame: 30,
    bonusPercent: 25,
  },
  {
    id: 'contract_egg_50',
    title: 'Đơn Đặt Trứng Gà Ta Bánh Mì',
    clientName: 'Tiệm Bánh Mì Ba Béo',
    description: 'Cần gấp 50 quả trứng gà ta tươi làm sốt trứng thơm béo.',
    requiredItemId: 'yield_egg',
    requiredQuantity: 50,
    rewardCoin: 3125, // 50 * 50c = 2500c + 25% (625c)
    rewardFame: 40,
    bonusPercent: 25,
  },
  {
    id: 'contract_corn_40',
    title: 'Hợp Đồng Ngô Ngọt Lễ Hội Đêm Rằm',
    clientName: 'Quán Chè Bắp Phố Cổ',
    description: 'Cần 40 bắp ngô ngọt căng sữa nấu chè phục vụ khách du lịch.',
    requiredItemId: 'crop_corn_harvest',
    requiredQuantity: 40,
    rewardCoin: 1400, // 40 * 28c = 1120c + 25% (280c)
    rewardFame: 25,
    bonusPercent: 25,
  },
  {
    id: 'contract_watermelon_20',
    title: 'Đơn Dưa Hấu Ruột Đỏ Tiệc Cưới',
    clientName: 'Nhà Hàng Ven Sông Đồng Nai',
    description: 'Giao 20 trái dưa hấu Long An vỏ sọc ngọt lịm tráng miệng bàn tiệc.',
    requiredItemId: 'crop_watermelon_harvest',
    requiredQuantity: 20,
    rewardCoin: 1875, // 20 * 75c = 1500c + 25% (375c)
    rewardFame: 35,
    bonusPercent: 25,
  },
  {
    id: 'contract_milk_15',
    title: 'Hợp Đồng Sữa Bò Tươi Bến Tre',
    clientName: 'Xưởng Bánh Flan Sữa Cô Chín',
    description: '15 bình sữa bò tươi mới vắt làm mẻ bánh flan mềm mịn.',
    requiredItemId: 'yield_milk',
    requiredQuantity: 15,
    rewardCoin: 4875, // 15 * 260c = 3900c + 25% (975c)
    rewardFame: 50,
    bonusPercent: 25,
  },
  {
    id: 'contract_tra_fish_10',
    title: 'Đơn Thu Mua Cá Tra Xuất Khẩu',
    clientName: 'Công Ty Thủy Sản Sông Tiền',
    description: 'Giao 10 cá tra nuôi ao đạt chuẩn thịt trắng thương phẩm.',
    requiredItemId: 'fish_pond_tra_harvest',
    requiredQuantity: 10,
    rewardCoin: 3600,
    rewardFame: 45,
    bonusPercent: 25,
  },
];

/** Tiered Farm Order Board templates (multi-item, orchard, honey & artisan contracts) */
export const FARM_ORDER_TEMPLATES: readonly FarmOrderTemplateDef[] = [
  // Tier 1 (Lv 1+)
  {
    id: 'order_t1_morning_basket',
    tier: 1,
    minFarmLevel: 1,
    title: 'Giỏ Rau Củ Sáng Sớm',
    clientName: 'Chợ Biên Hòa Sáng',
    description: 'Giao 12 Cà Rốt Đỏ và 10 Cà Chua Bi tươi rói cho sạp rau sáng.',
    items: [
      { itemId: 'crop_carrot_harvest', quantity: 12 },
      { itemId: 'crop_tomato_harvest', quantity: 10 },
    ],
    bonusPercent: 30,
    rewardCoin: 540,
    rewardXp: 65,
    rewardFame: 18,
    rewardReputation: 15,
  },
  {
    id: 'order_t1_spicy_kitchen',
    tier: 1,
    minFarmLevel: 1,
    title: 'Gia Vị Quán Cơm Gà 68',
    clientName: 'Cơm Gà Xối Mỡ 68 Biên Hòa',
    description: 'Cần gấp 15 Bó Lúa Nàng Thơm và 12 Quả Ớt Hiểm pha mắm tỏi ớt.',
    items: [
      { itemId: 'crop_rice_harvest', quantity: 15 },
      { itemId: 'crop_chili_harvest', quantity: 12 },
    ],
    bonusPercent: 30,
    rewardCoin: 775,
    rewardXp: 75,
    rewardFame: 22,
    rewardReputation: 18,
  },
  {
    id: 'order_t1_sweet_flour',
    tier: 1,
    minFarmLevel: 1,
    title: 'Mẻ Bánh Bột Gạo Bắp Ngọt',
    clientName: 'Lò Bánh Cô Tư Trảng Dài',
    description: 'Cần 6 Bột Gạo Nàng Thơm và 8 Bắp Ngô Ngọt cho mẻ bánh sớm.',
    items: [
      { itemId: 'artisan_rice_flour', quantity: 6 },
      { itemId: 'crop_corn_harvest', quantity: 8 },
    ],
    bonusPercent: 35,
    rewardCoin: 910,
    rewardXp: 90,
    rewardFame: 25,
    rewardReputation: 22,
  },
  {
    id: 'order_t1_farm_breakfast',
    tier: 1,
    minFarmLevel: 1,
    title: 'Bữa Sáng Đủ Chất Sinh Viên DNTU',
    clientName: 'Căng Tin Đại Học DNTU',
    description: 'Giao 12 Trứng Gà Ta Tươi và 6 Tương Ớt Hiểm Biên Hòa.',
    items: [
      { itemId: 'yield_egg', quantity: 12 },
      { itemId: 'artisan_chili_sauce', quantity: 6 },
    ],
    bonusPercent: 35,
    rewardCoin: 2025,
    rewardXp: 100,
    rewardFame: 28,
    rewardReputation: 25,
  },
  // Tier 2 (Lv 2..4)
  {
    id: 'order_t2_sunflower_cafe',
    tier: 2,
    minFarmLevel: 2,
    title: 'Trang Trí Quán Cà Phê Bean There',
    clientName: 'Tiệm Cà Phê Bean There',
    description: 'Đặt 4 Bó Hoa Hướng Dương Len Thủ Công và 4 Mạch Nha Bắp Ngọt.',
    items: [
      { itemId: 'artisan_bouquet', quantity: 4 },
      { itemId: 'artisan_corn_syrup', quantity: 4 },
    ],
    bonusPercent: 35,
    rewardCoin: 2295,
    rewardXp: 120,
    rewardFame: 35,
    rewardReputation: 35,
  },
  {
    id: 'order_t2_dairy_feast',
    tier: 2,
    minFarmLevel: 2,
    title: 'Tiệc Phô Mai & Bơ Dê Phố Cổ',
    clientName: 'Nhà Hàng Ven Sông Đồng Nai',
    description: 'Giao 4 Phô Mai Bò Sữa Đồng Nai và 4 Bơ Sữa Dê Thảo Mộc.',
    items: [
      { itemId: 'artisan_cheese', quantity: 4 },
      { itemId: 'artisan_goat_butter', quantity: 4 },
    ],
    bonusPercent: 35,
    rewardCoin: 4215,
    rewardXp: 145,
    rewardFame: 45,
    rewardReputation: 45,
  },
  {
    id: 'order_t2_orchard_gift',
    tier: 2,
    minFarmLevel: 3,
    title: 'Giỏ Quà Đặc Sản Vườn Tân Triều',
    clientName: 'Phòng Du Lịch Đồng Nai',
    description: 'Giao 6 Bưởi Tân Triều, 6 Xoài Cát Hòa Lộc và 4 Mật Ong Hoa Rừng.',
    items: [
      { itemId: 'orchard_pomelo', quantity: 6 },
      { itemId: 'orchard_mango', quantity: 6 },
      { itemId: 'yield_honey', quantity: 4 },
    ],
    bonusPercent: 35,
    rewardCoin: 1690,
    rewardXp: 130,
    rewardFame: 40,
    rewardReputation: 40,
  },
  {
    id: 'order_t2_smoked_river',
    tier: 2,
    minFarmLevel: 3,
    title: 'Đặc Sản Cá Xông Khói Cuối Tuần',
    clientName: 'CLB Bida H2S Biên Hòa',
    description: 'Giao 6 Cá Tra Xông Khói Miền Tây và 4 Trà Bưởi Tân Triều Mật Ong.',
    items: [
      { itemId: 'artisan_smoked_fish', quantity: 6 },
      { itemId: 'artisan_pomelo_tea', quantity: 4 },
    ],
    bonusPercent: 35,
    rewardCoin: 3000,
    rewardXp: 140,
    rewardFame: 42,
    rewardReputation: 42,
  },
  // Tier 3 (Lv 4..6+)
  {
    id: 'order_t3_berry_brunch',
    tier: 3,
    minFarmLevel: 4,
    title: 'Tiệc Trà Chiều Dâu Tây Mật Ong',
    clientName: 'Công Ty Công Nghệ VietProDev',
    description: 'Đặt 6 Mứt Dâu Mật Ong và 6 Trà Bưởi Tân Triều cho buổi demo cuối tuần.',
    items: [
      { itemId: 'artisan_strawberry_jam', quantity: 6 },
      { itemId: 'artisan_pomelo_tea', quantity: 6 },
    ],
    bonusPercent: 40,
    rewardCoin: 4875,
    rewardXp: 185,
    rewardFame: 55,
    rewardReputation: 60,
  },
  {
    id: 'order_t3_golden_lotus',
    tier: 3,
    minFarmLevel: 5,
    title: 'Lễ Hội Trà Sen Hoàng Kim',
    clientName: 'Quảng Trường Trung Tâm Biên Hòa',
    description: 'Cần 4 Trà Sen Hoàng Kim Thượng Hạng và 4 Mật Ong Hoa Sen Hoàng Gia.',
    items: [
      { itemId: 'artisan_lotus_elixir', quantity: 4 },
      { itemId: 'yield_royal_honey', quantity: 4 },
    ],
    bonusPercent: 40,
    rewardCoin: 4425,
    rewardXp: 220,
    rewardFame: 70,
    rewardReputation: 80,
  },
  {
    id: 'order_t3_durian_export',
    tier: 3,
    minFarmLevel: 6,
    title: 'Lô Xuất Khẩu Sầu Riêng Ri6 Cao Cấp',
    clientName: 'Hội Nông Sản Cao Cấp Miền Nam',
    description: 'Giao 6 Sầu Riêng Ri6 Thượng Hạng và 6 Bưởi Tân Triều.',
    items: [
      { itemId: 'orchard_durian', quantity: 6 },
      { itemId: 'orchard_pomelo', quantity: 6 },
    ],
    bonusPercent: 40,
    rewardCoin: 2520,
    rewardXp: 200,
    rewardFame: 65,
    rewardReputation: 75,
  },
  // Farm 3.0 Valley Specialty Orders
  {
    id: 'order_t2_jasmine_tea',
    tier: 2,
    minFarmLevel: 3,
    title: 'Trà Hoa Nhài Chợ Nổi Biên Hòa',
    clientName: 'Thuyền Trà Sông Đồng Nai',
    description: 'Giao 4 Trà Hoa Nhài Ướp Sương và 6 Hoa Nhài Biên Hòa tươi.',
    items: [
      { itemId: 'artisan_jasmine_tea', quantity: 4 },
      { itemId: 'crop_jasmine_harvest', quantity: 6 },
    ],
    bonusPercent: 35,
    rewardCoin: 2150,
    rewardXp: 145,
    rewardFame: 42,
    rewardReputation: 45,
  },
  {
    id: 'order_t3_lavender_oil',
    tier: 3,
    minFarmLevel: 4,
    title: 'Bộ Quà Tinh Dầu Oải Hương Thung Lũng',
    clientName: 'Spa Thảo Mộc Phố Cổ',
    description: 'Giao 4 Tinh Dầu Oải Hương Thung Lũng và 6 Oải Hương Sương Sớm.',
    items: [
      { itemId: 'artisan_lavender_perfume', quantity: 4 },
      { itemId: 'crop_lavender_harvest', quantity: 6 },
    ],
    bonusPercent: 40,
    rewardCoin: 3350,
    rewardXp: 190,
    rewardFame: 58,
    rewardReputation: 65,
  },
  {
    id: 'order_t3_valley_coffee_rose',
    tier: 3,
    minFarmLevel: 6,
    title: 'Lễ Hội Cà Phê Phin & Hồng Nhung Cổ',
    clientName: 'Hiệp Hội Đặc Sản Đồng Nai',
    description: 'Giao 4 Cà Phê Phin Rang Mộc Đồng Nai và 2 Nước Hoa Hồng Nhung & Trà Oolong.',
    items: [
      { itemId: 'artisan_dong_nai_coffee', quantity: 4 },
      { itemId: 'artisan_velvet_rose_elixir', quantity: 2 },
    ],
    bonusPercent: 40,
    rewardCoin: 5850,
    rewardXp: 250,
    rewardFame: 80,
    rewardReputation: 95,
  },
];

// ==========================================
// 10. UNIFIED LOCALIZED ITEM METADATA REGISTRY
// ==========================================

export interface FarmItemMeta {
  id: string;
  name: string;
  description: string;
  sellPrice: number;
  buyPrice?: number;
  warehouseTab: WarehouseTab;
  dbCategory: 'crop' | 'animal_product' | 'artisan' | 'orchard' | 'seed' | 'supply';
  sprite: string;
  unit: string;
  icon: string;
}

const FARM_ITEM_META_MAP: Record<string, FarmItemMeta> = {};

function registerItemMeta(meta: FarmItemMeta) {
  FARM_ITEM_META_MAP[meta.id] = meta;
}

// Register shop items (seeds, saplings, livestock stocks, fingerlings, feeds, supplies)
for (const item of BAC_SAU_SHOP_ITEMS) {
  const isSeedOrStock =
    item.id.startsWith('seed_') || item.id.startsWith('stock_') || item.id.startsWith('sapling_');
  registerItemMeta({
    id: item.id,
    name: item.name,
    description: item.description,
    sellPrice: Math.max(1, Math.floor(item.coinPrice * 0.5)),
    buyPrice: item.coinPrice,
    warehouseTab: getWarehouseTabForItem(item.id),
    dbCategory: isSeedOrStock ? 'seed' : 'supply',
    sprite: item.sprite,
    unit: item.unit,
    icon:
      item.category === 'seeds'
        ? '🌱'
        : item.category === 'orchard'
          ? '🌳'
          : item.category === 'livestock'
            ? '🐾'
            : item.category === 'feed'
              ? '🧺'
              : '🧪',
  });
}

// Legacy tool upgrade vouchers (no longer sold in Bác Sáu shop, still redeemable for tool upgrade discounts)
registerItemMeta({
  id: 'tool_hoe',
  name: 'Phiếu Nâng Cấp Cuốc (Cũ)',
  description: 'Vật phẩm cũ dùng để giảm giá nâng cấp Cuốc tại Nhà Chính.',
  sellPrice: 60,
  buyPrice: 120,
  warehouseTab: 'supplies',
  dbCategory: 'supply',
  sprite: 'farm:tool_hoe',
  unit: 'cái',
  icon: '⛏️',
});
registerItemMeta({
  id: 'tool_watering_can',
  name: 'Phiếu Nâng Cấp Bình Tưới (Cũ)',
  description: 'Vật phẩm cũ dùng để giảm giá nâng cấp Bình Tưới tại Nhà Chính.',
  sellPrice: 75,
  buyPrice: 150,
  warehouseTab: 'supplies',
  dbCategory: 'supply',
  sprite: 'farm:tool_watering_can',
  unit: 'cái',
  icon: '🚿',
});

// Register harvested crops
for (const crop of Object.values(CROPS)) {
  const cropIcon =
    crop.id === 'crop_golden_lotus'
      ? '🪷'
      : crop.id === 'crop_sunflower'
        ? '🌻'
        : crop.id === 'crop_jasmine'
          ? '🌸'
          : crop.id === 'crop_lavender'
            ? '🪻'
            : crop.id === 'crop_oolong_tea'
              ? '🍵'
              : crop.id === 'crop_robusta_coffee'
                ? '☕'
                : crop.id === 'crop_velvet_rose'
                  ? '🌹'
                  : '🌾';
  registerItemMeta({
    id: crop.harvestItemId,
    name: crop.name,
    description: crop.description,
    sellPrice: crop.sellPrice,
    warehouseTab: 'crops',
    dbCategory: 'crop',
    sprite: crop.sprite,
    unit: 'phần',
    icon: cropIcon,
  });
}

// Register orchard fruits
for (const tree of Object.values(ORCHARD_TREES)) {
  registerItemMeta({
    id: tree.harvestItemId,
    name: tree.harvestName,
    description: tree.description,
    sellPrice: tree.sellPrice,
    warehouseTab: 'orchard',
    dbCategory: 'orchard',
    sprite: tree.sprite,
    unit: 'trái',
    icon: '🍊',
  });
}

// Register honey yields
registerItemMeta({
  id: BEEHIVE_CONFIG.baseYieldItemId,
  name: BEEHIVE_CONFIG.baseYieldName,
  description: 'Mật ong hoa rừng tự nhiên thơm ngọt từ Trại Ong.',
  sellPrice: BEEHIVE_CONFIG.baseYieldPrice,
  warehouseTab: 'animal_products',
  dbCategory: 'animal_product',
  sprite: 'farm:yield_honey',
  unit: 'hũ',
  icon: '🍯',
});
registerItemMeta({
  id: BEEHIVE_CONFIG.royalYieldItemId,
  name: BEEHIVE_CONFIG.royalYieldName,
  description: 'Mật ong thượng hạng tinh luyện khi ong hút mật từ Hướng Dương / Sen Vàng.',
  sellPrice: BEEHIVE_CONFIG.royalYieldPrice,
  warehouseTab: 'animal_products',
  dbCategory: 'animal_product',
  sprite: 'farm:yield_royal_honey',
  unit: 'hũ',
  icon: '✨',
});

// Register animal yields
for (const animal of Object.values(ANIMALS)) {
  registerItemMeta({
    id: animal.yieldItemId,
    name: animal.yieldName,
    description: `Nông sản chăn nuôi từ ${animal.name}.`,
    sellPrice: animal.yieldPrice,
    warehouseTab: 'animal_products',
    dbCategory: 'animal_product',
    sprite: animal.sprite,
    unit: 'phần',
    icon: '🥚',
  });
}

// Register aquaculture pond fish harvests
for (const fish of Object.values(POND_FISHES)) {
  const avgWeight = (fish.marketWeightMinKg + fish.marketWeightMaxKg) / 2;
  registerItemMeta({
    id: fish.harvestItemId,
    name: fish.name,
    description: fish.description,
    sellPrice: Math.round(avgWeight * fish.pricePerKg),
    warehouseTab: 'animal_products',
    dbCategory: 'animal_product',
    sprite: fish.sprite,
    unit: 'con',
    icon: '🐟',
  });
}

// Register artisan goods
for (const recipe of Object.values(ARTISAN_RECIPES)) {
  registerItemMeta({
    id: recipe.outputItemId,
    name: recipe.outputName,
    description: recipe.description,
    sellPrice: recipe.sellPrice,
    warehouseTab: 'artisan',
    dbCategory: 'artisan',
    sprite: recipe.sprite,
    unit: 'thành phẩm',
    icon: ARTISAN_STATIONS[recipe.stationId].icon,
  });
}

/** Single source of truth for localized farm item names, prices, icons & tabs. */
export function getFarmItemMeta(itemId: string): FarmItemMeta | null {
  return FARM_ITEM_META_MAP[itemId] ?? null;
}

/** True strictly for sellable farm produce (crops, animal products, orchard fruits, artisan goods). */
export function isFarmProduceItem(itemId: string): boolean {
  const meta = FARM_ITEM_META_MAP[itemId];
  if (!meta) return false;
  return (
    meta.dbCategory === 'crop' ||
    meta.dbCategory === 'animal_product' ||
    meta.dbCategory === 'artisan' ||
    meta.dbCategory === 'orchard'
  );
}

export const ALL_FARM_ITEM_META: Readonly<Record<string, FarmItemMeta>> = FARM_ITEM_META_MAP;

// ==========================================
// 11. SHARED AUTHORITATIVE DTO CONTRACTS
// (Shared across @cozy/api, @cozy/realtime, @cozy/web)
// ==========================================

export interface FarmToolLevels {
  hoe: 1 | 2 | 3 | 4;
  watering_can: 1 | 2 | 3 | 4;
  scythe: 1 | 2 | 3 | 4;
}

export interface FarmFacilityLevels {
  silo: number; // 0..10 (matching WAREHOUSE_UPGRADE_TIERS)
  coop: 1 | 2 | 3;
  barn: 1 | 2 | 3;
  greenhouse: 0 | 1 | 2;
  artisan_mill: 1 | 2 | 3 | 4;
  aerator: 0 | 1 | 2;
}

export interface FarmWeatherBuff {
  condition: WeatherCondition;
  autoWatersOutdoor: boolean;
  growthSpeedMultiplier: number;
  label: string;
  description: string;
}

export interface FarmSummaryState {
  id: string;
  ownerId: string;
  ownerName?: string;
  isPublic: boolean;
  hasPassword: boolean;
  accessVersion: number;
  warehouseCapacity: number;
  level: number;
  xp: number;
  currentLevelXp: number;
  xpToNext: number;
  title: string;
  sellBonusPct: number;
  reputation: number;
  reputationTier?: 0 | 1 | 2 | 3;
  reputationLabel?: string;
  shopDiscountPct?: number;
  freeOrderRerollsRemaining?: number;
  tutorialStep?: number;
  tutorialClaimedSteps?: number[];
  wateringCanCharges?: number;
  wateringCanMaxCharges?: number;
  valleyUnlocked?: boolean;
  unlockedZones: FarmSubZoneId[];
  tools: FarmToolLevels;
  facilities: FarmFacilityLevels;
}

export interface FarmPlotState {
  plotIndex: number;
  zoneId: FarmPlotSubZoneId;
  isUnlocked: boolean;
  unlockPrice: number;
  isTilled: boolean;
  wateredAt: string | null;
  isMoist: boolean;
  cropId: CropId | null;
  plantedAt: string | null;
  isFertilized: boolean;
  fertilizerType: FertilizerType | null;
  sprinklerTier: 0 | 1 | 2;
  growthStage: CropGrowthStage;
  state: PlotState;
  progressPct: number;
  readyAt: string | null;
  cropQuality: CropQuality | null;
  growthAccumulatedSec?: number;
  preferredZoneBonus?: boolean;
}

export interface FarmAnimalState {
  id: string;
  animalType: AnimalType;
  facility: AnimalDef['facility'];
  name?: string;
  fedAt: string | null;
  pettedAt: string | null;
  happiness: number;
  affectionXp: number;
  lastYieldAt: string | null;
  isHungry: boolean;
  canPet: boolean;
  yieldReady: boolean;
  nextYieldAt: string | null;
}

export interface FarmPondFishState {
  id: string;
  species: PondFishSpecies;
  stockedAt: string;
  fedAt: string | null;
  currentWeightKg: number;
  growthStage: PondFishStage;
  progressPct: number;
  readyToHarvest: boolean;
  estimatedValueCoin: number;
}

export interface FarmOrchardSlotState {
  slotIndex: number;
  species: OrchardTreeSpecies | null;
  plantedAt: string | null;
  lastHarvestAt: string | null;
  stage: OrchardTreeStage | 'empty';
  progressPct: number;
  readyToHarvest: boolean;
  nextHarvestAt: string | null;
}

export interface FarmBeehiveState {
  slotIndex: number;
  installed: boolean;
  installedAt: string | null;
  lastHarvestAt: string | null;
  synergyActive: boolean;
  outputItemId: typeof BEEHIVE_CONFIG.baseYieldItemId | typeof BEEHIVE_CONFIG.royalYieldItemId;
  progressPct: number;
  readyToHarvest: boolean;
  nextHarvestAt: string | null;
}

export interface FarmArtisanJobState {
  id: string;
  stationId: ArtisanStationId;
  slotIndex: number;
  recipeId: ArtisanRecipeId;
  inputQuality: CropQuality;
  quantity: number;
  startedAt: string;
  readyAt: string;
  outputItemId: string;
  outputQuantity: number;
  status: 'processing' | 'ready' | 'collected' | 'cancelled';
  progressPct: number;
}

export interface FarmOrderState {
  id: string;
  templateId: string;
  tier: 1 | 2 | 3;
  title: string;
  clientName: string;
  description: string;
  items: FarmOrderItemReq[];
  bonusPercent: number;
  rewardCoin: number;
  rewardXp: number;
  rewardFame: number;
  rewardReputation: number;
  completed: boolean;
  completedAt: string | null;
}

export interface FarmWarehouseItemState {
  itemId: string;
  category: string;
  quality: CropQuality;
  quantity: number;
}

export interface FarmWarehouseSummary {
  used: number;
  capacity: number;
  nextUpgradeCost: number | null;
  nextUpgradeCapacity: number | null;
  items: FarmWarehouseItemState[];
}

/** Complete authoritative Farm state returned by GET /api/farm/me & /api/farm/visit/:ownerId */
export interface FarmSnapshot {
  isOwner: boolean;
  farm: FarmSummaryState;
  plots: FarmPlotState[];
  animals: FarmAnimalState[];
  pondFishes: FarmPondFishState[];
  orchard: FarmOrchardSlotState[];
  beehives: FarmBeehiveState[];
  artisanJobs: FarmArtisanJobState[];
  orders: FarmOrderState[];
  warehouse: FarmWarehouseSummary;
  todayContracts: MarketContractDef[];
  completedContracts: string[];
  weatherBuff: FarmWeatherBuff;
  dailyCoopFameRemaining: number;
  // Farm 3.0 extensions
  tractor: FarmTractorState;
  helpers: FarmHelperState[];
  helperLogs: FarmHelperLogEntry[];
  pendingHelperCycles: number;
  floatingMarket: FloatingMarketSummary;
  offlineReport?: FarmHelperOfflineReport | null;
  discoveredItems?: string[];
  serverTime?: string;
}

/** Structured delta published over Redis 'farm:updated' -> Colyseus FarmRoom & FarmValleyRoom clients */
export interface FarmStateDelta {
  ownerId: string;
  actorId: string;
  kind:
    | 'plot'
    | 'zone'
    | 'sprinkler'
    | 'animal'
    | 'pond'
    | 'orchard'
    | 'beehive'
    | 'artisan'
    | 'order'
    | 'shipping'
    | 'upgrade'
    | 'settings'
    | 'tractor'
    | 'tractor_sweep'
    | 'helper'
    | 'market';
  plotIndices?: number[];
  zoneId?: FarmSubZoneId;
  slotIndex?: number;
  animalId?: string;
  stationId?: ArtisanStationId;
  tractorTier?: number;
  sweepMode?: TractorSweepMode;
  mapKind?: FarmMapKind;
  actorName?: string;
  action?: string;
  helperId?: FarmHelperId;
  message?: string;
  updatedAt: number;
}

// ==========================================
// 12. PURE AUTHORITATIVE GAMEPLAY CALCULATION HELPERS
// ==========================================

export interface CropGrowthCalcOpts {
  isFertilized?: boolean;
  fertilizerType?: FertilizerType | null;
  isMoist?: boolean;
  zoneSpeedBonusPct?: number;
  weatherSpeedMultiplier?: number;
  facilitySpeedBonusPct?: number;
  preferredZoneMatch?: boolean;
  /** Monotonic accumulated base-seconds of growth recorded before `growthUpdatedAtMs`. */
  accumulatedSec?: number;
  growthUpdatedAtMs?: number | null;
}

/** Computes instantaneous crop growth speed multiplier (base seconds progressed per real second). */
export function getCropGrowthSpeedMultiplier(cropDef: CropDef, opts: CropGrowthCalcOpts = {}): number {
  const fertType = opts.fertilizerType ?? (opts.isFertilized ? 'bio' : null);
  const fertMult =
    fertType && FERTILIZER_DEFS[fertType] && FERTILIZER_DEFS[fertType].growthDurationMultiplier > 0
      ? 1 / FERTILIZER_DEFS[fertType].growthDurationMultiplier
      : 1.0;

  let speedMult = fertMult;
  if (opts.isMoist) speedMult *= WATERED_SPEED_MULTIPLIER;
  // Avoid double-stacking Greenhouse zone (+25%) and facility Lv2 (+40%): take the higher bonus.
  const zoneOrFacilityPct = Math.max(opts.zoneSpeedBonusPct ?? 0, opts.facilitySpeedBonusPct ?? 0);
  if (zoneOrFacilityPct > 0) {
    speedMult *= 1 + zoneOrFacilityPct / 100;
  }
  if (opts.preferredZoneMatch) {
    speedMult *= 1 + FARM_PREFERRED_ZONE_SPEED_BONUS_PCT / 100;
  }
  if (opts.weatherSpeedMultiplier && opts.weatherSpeedMultiplier > 0) {
    speedMult *= opts.weatherSpeedMultiplier;
  }
  // Cap maximum speed at 1 / MIN_GROWTH_DURATION_RATIO (4x base speed -> min 25% duration)
  const maxSpeed = 1 / MIN_GROWTH_DURATION_RATIO;
  return Math.max(0.25, Math.min(maxSpeed, speedMult));
}

/** Computes effective total growth duration (seconds) with safe anti-exploit floor (25% base). */
export function getEffectiveCropDurationSec(cropDef: CropDef, opts: CropGrowthCalcOpts = {}): number {
  const speedMult = getCropGrowthSpeedMultiplier(cropDef, opts);
  const effective = cropDef.growthDurationSec / speedMult;
  const minFloor = cropDef.growthDurationSec * MIN_GROWTH_DURATION_RATIO;
  return Math.max(minFloor, effective);
}

/** Computes monotonic effective base-seconds progressed for a crop. */
export function getCropAccumulatedBaseSec(
  plantedAt: Date | string | number,
  cropDef: CropDef,
  opts: CropGrowthCalcOpts = {},
  now = Date.now(),
): number {
  const speedMult = getCropGrowthSpeedMultiplier(cropDef, opts);
  if (
    typeof opts.accumulatedSec === 'number' &&
    Number.isFinite(opts.accumulatedSec) &&
    typeof opts.growthUpdatedAtMs === 'number' &&
    Number.isFinite(opts.growthUpdatedAtMs)
  ) {
    const deltaRealSec = Math.max(0, (now - opts.growthUpdatedAtMs) / 1000);
    return Math.min(cropDef.growthDurationSec, Math.max(0, opts.accumulatedSec) + deltaRealSec * speedMult);
  }
  const plantedMs = typeof plantedAt === 'number' ? plantedAt : new Date(plantedAt).getTime();
  if (!Number.isFinite(plantedMs)) return 0;
  const elapsedSec = Math.max(0, (now - plantedMs) / 1000);
  return Math.min(cropDef.growthDurationSec, elapsedSec * speedMult);
}

/**
 * Calculates current growth stage of a crop given planted time and elapsed duration.
 * Backward-compatible: 3rd argument accepts either boolean `isFertilized` or `CropGrowthCalcOpts`.
 */
export function getCropGrowthStage(
  plantedAt: Date | string | number,
  cropDef: CropDef,
  fertilizedOrOpts: boolean | CropGrowthCalcOpts = false,
  now = Date.now(),
): CropGrowthStage {
  const opts: CropGrowthCalcOpts =
    typeof fertilizedOrOpts === 'boolean' ? { isFertilized: fertilizedOrOpts } : fertilizedOrOpts;
  const baseProgressed = getCropAccumulatedBaseSec(plantedAt, cropDef, opts, now);
  if (baseProgressed >= cropDef.growthDurationSec - 1e-6) return 'mature';
  const progressRatio = baseProgressed / cropDef.growthDurationSec;
  if (progressRatio >= 0.6) return 'blooming';
  if (progressRatio >= 0.25) return 'sprout';
  return 'seed';
}

export function getCropGrowthProgress(
  plantedAt: Date | string | number,
  cropDef: CropDef,
  opts: CropGrowthCalcOpts = {},
  now = Date.now(),
): {
  stage: CropGrowthStage;
  progressPct: number;
  remainingSec: number;
  totalDurationSec: number;
  readyAtMs: number;
} {
  const speedMult = getCropGrowthSpeedMultiplier(cropDef, opts);
  const totalDurationSec = getEffectiveCropDurationSec(cropDef, opts);
  const baseProgressed = getCropAccumulatedBaseSec(plantedAt, cropDef, opts, now);
  const ratio = Math.min(1, baseProgressed / cropDef.growthDurationSec);
  const remainingBaseSec = Math.max(0, cropDef.growthDurationSec - baseProgressed);
  const remainingRealSec = remainingBaseSec / speedMult;
  const stage = getCropGrowthStage(plantedAt, cropDef, opts, now);
  return {
    stage,
    progressPct: Math.min(100, Math.floor(ratio * 100)),
    remainingSec: Math.max(0, Math.ceil(remainingRealSec)),
    totalDurationSec,
    readyAtMs: now + Math.round(remainingRealSec * 1000),
  };
}

/**
 * Checks if soil is currently moist based on last watered timestamp.
 * Hardened against future timestamps (`elapsed >= 0`) so spoofed future dates cannot create permanent moisture.
 */
export function isPlotMoist(
  wateredAt: Date | string | number | null,
  now = Date.now(),
  moistureDurationSec = SOIL_MOISTURE_DURATION_SEC,
): boolean {
  if (!wateredAt) return false;
  const timeMs = typeof wateredAt === 'number' ? wateredAt : new Date(wateredAt).getTime();
  if (!Number.isFinite(timeMs)) return false;
  const elapsedMs = now - timeMs;
  return elapsedMs >= 0 && elapsedMs < moistureDurationSec * 1000;
}

/** Deterministic, testable Crop Quality & Rare Mutation roller. */
export function rollCropQuality(
  rng: () => number,
  opts: {
    isMoist: boolean;
    fertilizerType?: FertilizerType | null;
    farmLevel?: number;
    zoneQualityBonusPct?: number;
    sprinklerTier?: 0 | 1 | 2;
    scarecrowQualityBonusPct?: number;
    tractorQualityBonusPct?: number;
  },
): CropQuality {
  const isGolden = opts.fertilizerType === 'golden';
  if (!opts.isMoist && !isGolden) return 'normal';

  const lv = Math.max(1, Math.min(MAX_FARM_LEVEL, opts.farmLevel ?? 1));
  const extraPct =
    (opts.zoneQualityBonusPct ?? 0) +
    (opts.sprinklerTier === 2 ? SPRINKLER_DEFS[2].qualityBonusPct : 0) +
    (opts.fertilizerType === 'worm' ? 4 : 0) +
    Math.max(0, opts.scarecrowQualityBonusPct ?? 0) +
    Math.max(0, opts.tractorQualityBonusPct ?? 0);

  const prismaticChance = Math.min(
    0.2,
    (isGolden
      ? CROP_QUALITIES.prismatic.goldenFertilizerChance
      : CROP_QUALITIES.prismatic.baseWateredChance) +
      (lv - 1) * 0.002 +
      extraPct * 0.002,
  );
  const goldChance = Math.min(
    0.45,
    (isGolden ? CROP_QUALITIES.gold.goldenFertilizerChance : CROP_QUALITIES.gold.baseWateredChance) +
      (lv - 1) * 0.005 +
      extraPct * 0.005,
  );
  const silverChance = Math.min(
    0.5,
    (isGolden ? CROP_QUALITIES.silver.goldenFertilizerChance : CROP_QUALITIES.silver.baseWateredChance) +
      (lv - 1) * 0.008 +
      extraPct * 0.005,
  );

  const roll = Math.max(0, Math.min(0.999999, rng()));
  if (roll < prismaticChance) return 'prismatic';
  if (roll < prismaticChance + goldChance) return 'gold';
  if (roll < prismaticChance + goldChance + silverChance) return 'silver';
  return 'normal';
}

/** Computes safe integer sell price for any farm item factoring quality & Farm Mastery bonus. */
export function calculateFarmSellPrice(
  baseUnitPrice: number,
  quantity: number,
  quality: CropQuality = 'normal',
  farmLevel = 1,
): number {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) return 0;
  const qMult = CROP_QUALITIES[quality]?.priceMultiplier ?? 1.0;
  const masteryMult = 1 + getFarmMasterySellBonusPct(farmLevel) / 100;
  const total = Math.round(baseUnitPrice * qMult * masteryMult) * quantity;
  return Number.isSafeInteger(total) ? Math.max(0, total) : Number.MAX_SAFE_INTEGER;
}

/**
 * Computes safe integer Floating Market surge sell price factoring quality, Farm Mastery,
 * and clamped boat surge bonus (+0%..+65%).
 */
export function calculateFloatingMarketSellPrice(
  baseUnitPrice: number,
  quantity: number,
  quality: CropQuality = 'normal',
  farmLevel = 1,
  surgePct = 0,
): number {
  if (
    !Number.isSafeInteger(quantity) ||
    quantity <= 0 ||
    !Number.isFinite(baseUnitPrice) ||
    baseUnitPrice <= 0
  ) {
    return 0;
  }
  const qMult = CROP_QUALITIES[quality]?.priceMultiplier ?? 1.0;
  const masteryMult = 1 + getFarmMasterySellBonusPct(farmLevel) / 100;
  const clampedSurge = Math.max(0, Math.min(FLOATING_MARKET_MAX_SURGE_PCT, Math.floor(surgePct)));
  const surgeMult = 1 + clampedSurge / 100;
  const unitPrice = Math.round(baseUnitPrice * qMult * masteryMult * surgeMult);
  const total = unitPrice * quantity;
  return Number.isSafeInteger(total) ? Math.max(0, total) : Number.MAX_SAFE_INTEGER;
}

/** Maps live Bien Hoa weather condition to deterministic Farm gameplay buff. */
export function getWeatherFarmBuff(condition: WeatherCondition): FarmWeatherBuff {
  if (
    condition === 'drizzle' ||
    condition === 'rain' ||
    condition === 'heavy_rain' ||
    condition === 'thunderstorm'
  ) {
    return {
      condition,
      autoWatersOutdoor: true,
      growthSpeedMultiplier: 1.15,
      label: 'Mưa Tưới Tự Động (+15%)',
      description: 'Cơn mưa Biên Hòa giữ ẩm toàn bộ ruộng ngoài trời và đẩy nhanh tốc độ lớn +15%!',
    };
  }
  if (condition === 'clear') {
    return {
      condition,
      autoWatersOutdoor: false,
      growthSpeedMultiplier: 1.05,
      label: 'Nắng Đẹp Phù Sa (+5%)',
      description: 'Trời quang nắng ấm giúp cây trồng và vườn ăn trái quang hợp +5% nhanh hơn.',
    };
  }
  return {
    condition,
    autoWatersOutdoor: false,
    growthSpeedMultiplier: 1.0,
    label: 'Thời Tiết Ôn Hòa',
    description: 'Khí hậu mát mẻ ổn định thích hợp chăm sóc vật nuôi và chế biến nông sản.',
  };
}

export const FINGERLING_INITIAL_WEIGHT_KG = 0.1;

/**
 * Calculates pond fish weight based on stocking time, species growth duration, and aerator tier.
 * Backward-compatible: `aerator` accepts boolean (`true` = Lv 1 +15%) or tier number (`0 | 1 | 2`).
 */
export function calculatePondFishWeight(
  stockedAt: Date | string | number,
  speciesDef: PondFishDef,
  aerator: boolean | number = false,
  now = Date.now(),
  initialWeightKg = FINGERLING_INITIAL_WEIGHT_KG,
): number {
  const stockedMs = typeof stockedAt === 'number' ? stockedAt : new Date(stockedAt).getTime();
  if (!Number.isFinite(stockedMs)) return initialWeightKg;
  const elapsedSec = Math.max(0, (now - stockedMs) / 1000);
  const aeratorLevel = typeof aerator === 'boolean' ? (aerator ? 1 : 0) : Math.max(0, Math.min(2, aerator));
  const speedBonus = aeratorLevel === 2 ? 1.3 : aeratorLevel === 1 ? 1.15 : 1.0;
  const effectiveSec = elapsedSec * speedBonus;
  const progress = Math.min(1.0, effectiveSec / speciesDef.growthDurationSec);
  const weight = initialWeightKg + progress * (speciesDef.marketWeightMaxKg - initialWeightKg);
  return Math.round(weight * 100) / 100;
}

/** Determines stage of pond fish based on weight milestones. */
export function getPondFishStage(weightKg: number, speciesDef: PondFishDef): PondFishStage {
  if (weightKg >= speciesDef.stages.specialtyWeightKg) return 'specialty';
  if (weightKg >= speciesDef.stages.adultWeightKg) return 'adult';
  if (weightKg >= speciesDef.stages.juvenileWeightKg) return 'juvenile';
  return 'fingerling';
}

/** Computes orchard perennial tree maturation / recurring harvest state. */
export function getOrchardTreeProgress(
  plantedAt: Date | string | number,
  lastHarvestAt: Date | string | number | null,
  treeDef: OrchardTreeDef,
  now = Date.now(),
): {
  stage: OrchardTreeStage;
  progressPct: number;
  readyToHarvest: boolean;
  nextHarvestAtMs: number;
} {
  const plantedMs = typeof plantedAt === 'number' ? plantedAt : new Date(plantedAt).getTime();
  const harvestMs = lastHarvestAt
    ? typeof lastHarvestAt === 'number'
      ? lastHarvestAt
      : new Date(lastHarvestAt).getTime()
    : null;

  if (!harvestMs) {
    const elapsedSec = Math.max(0, (now - plantedMs) / 1000);
    const ratio = Math.min(1, elapsedSec / treeDef.maturationSec);
    const ready = elapsedSec >= treeDef.maturationSec;
    const stage: OrchardTreeStage = ready
      ? 'fruiting'
      : ratio >= 0.65
        ? 'blossoming'
        : ratio >= 0.3
          ? 'growing'
          : 'sapling';
    return {
      stage,
      progressPct: Math.min(100, Math.floor(ratio * 100)),
      readyToHarvest: ready,
      nextHarvestAtMs: plantedMs + treeDef.maturationSec * 1000,
    };
  }

  const elapsedSec = Math.max(0, (now - harvestMs) / 1000);
  const ratio = Math.min(1, elapsedSec / treeDef.regrowSec);
  const ready = elapsedSec >= treeDef.regrowSec;
  return {
    stage: ready ? 'fruiting' : 'blossoming',
    progressPct: Math.min(100, Math.floor(ratio * 100)),
    readyToHarvest: ready,
    nextHarvestAtMs: harvestMs + treeDef.regrowSec * 1000,
  };
}

/** Computes beehive honey production progress and royal honey synergy. */
export function getBeehiveProgress(
  installedAt: Date | string | number,
  lastHarvestAt: Date | string | number | null,
  bloomingSynergyPlots: number,
  now = Date.now(),
): {
  synergyActive: boolean;
  outputItemId: typeof BEEHIVE_CONFIG.baseYieldItemId | typeof BEEHIVE_CONFIG.royalYieldItemId;
  progressPct: number;
  readyToHarvest: boolean;
  nextHarvestAtMs: number;
} {
  const synergyActive = bloomingSynergyPlots >= BEEHIVE_CONFIG.synergyMinBloomingPlots;
  const cycleSec = synergyActive
    ? Math.round(BEEHIVE_CONFIG.cycleDurationSec / BEEHIVE_CONFIG.synergySpeedMultiplier)
    : BEEHIVE_CONFIG.cycleDurationSec;
  const baseMs = lastHarvestAt
    ? typeof lastHarvestAt === 'number'
      ? lastHarvestAt
      : new Date(lastHarvestAt).getTime()
    : typeof installedAt === 'number'
      ? installedAt
      : new Date(installedAt).getTime();
  const elapsedSec = Math.max(0, (now - baseMs) / 1000);
  const ratio = Math.min(1, elapsedSec / cycleSec);
  return {
    synergyActive,
    outputItemId: synergyActive ? BEEHIVE_CONFIG.royalYieldItemId : BEEHIVE_CONFIG.baseYieldItemId,
    progressPct: Math.min(100, Math.floor(ratio * 100)),
    readyToHarvest: elapsedSec >= cycleSec,
    nextHarvestAtMs: baseMs + cycleSec * 1000,
  };
}

/** Computes Artisan processing duration factoring Mill facility upgrade tier. */
export function calculateArtisanDurationSec(recipe: ArtisanRecipeDef, artisanMillLevel = 1): number {
  const clamped = Math.max(1, Math.min(4, Math.floor(artisanMillLevel)));
  const tier = FARM_FACILITY_TIERS.artisan_mill.find((t) => t.level === clamped);
  const reductionPct = tier?.speedBonusPct ?? 0;
  return Math.max(30, Math.round(recipe.processDurationSec * (1 - reductionPct / 100)));
}

/** Deterministic daily order selection (3 orders per farm per Vietnam UTC+7 day). */
export function generateDailyFarmOrders(
  farmId: string,
  dayKey: string,
  farmLevel: number,
  count = 3,
): FarmOrderTemplateDef[] {
  const eligible = FARM_ORDER_TEMPLATES.filter((o) => o.minFarmLevel <= Math.max(1, farmLevel));
  if (eligible.length <= count) return [...eligible];

  // FNV-1a 32-bit deterministic hash over farmId + dayKey
  const seedStr = `${farmId}:${dayKey}`;
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }

  const pool = [...eligible];
  const picked: FarmOrderTemplateDef[] = [];
  while (picked.length < count && pool.length > 0) {
    hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
    const idx = hash % pool.length;
    picked.push(pool.splice(idx, 1)[0]!);
  }
  return picked.sort((a, b) => a.tier - b.tier);
}

/** Determines composite UI display state of a farm plot. */
export function getPlotState(
  plot: {
    isUnlocked: boolean;
    isTilled: boolean;
    wateredAt: Date | string | number | null;
    cropId: CropId | null;
    plantedAt: Date | string | number | null;
    isFertilized?: boolean;
    fertilizerType?: FertilizerType | null;
    isMoistOverride?: boolean;
  },
  now = Date.now(),
): PlotState {
  if (!plot.isUnlocked) return 'locked';
  if (!plot.isTilled) return 'untilled';
  const moist = plot.isMoistOverride ?? isPlotMoist(plot.wateredAt, now);
  if (!plot.cropId || !plot.plantedAt) {
    return moist ? 'tilled_wet' : 'tilled_dry';
  }
  const cropDef = CROPS[plot.cropId];
  if (!cropDef) return moist ? 'tilled_wet' : 'tilled_dry';
  const stage = getCropGrowthStage(
    plot.plantedAt,
    cropDef,
    {
      isFertilized: plot.isFertilized,
      fertilizerType: plot.fertilizerType,
      isMoist: moist,
    },
    now,
  );
  if (stage === 'mature') return 'mature';
  return 'growing';
}
