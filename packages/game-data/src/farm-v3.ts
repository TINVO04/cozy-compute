// ============================================================================
// File: packages/game-data/src/farm-v3.ts
// Farm 3.0 Authoritative Systems:
// - Drivable Farm Tractor (Lv 1..3), Fuel Loop & Atomic Row/Bed Sweep Geometry
// - Hireable Farm Helpers (4 Specialists) + Smart AI Scarecrow & Catch-Up Math
// - Floating Market Wharf Rotating Merchant Boats (UTC+7 3h Slots),
//   Dynamic Surge Pricing (+35%..+65%), Bulk Shipments & Rare Supply Quotas
// - Shared Cross-Layer DTO Contracts (@cozy/api, @cozy/realtime, @cozy/web)
// ============================================================================

import { vietnamDayString } from './daily.js';
import {
  FARM_ALL_PLOT_TOTAL,
  getFarmPlotBed,
  getFarmPlotMapKind,
  type FarmMapKind,
  type FarmPlotSubZoneId,
  type FarmSubZoneId,
} from './map.js';
import type { CropQuality } from './farm.js';

// ==========================================
// 1. DRIVABLE FARM TRACTOR (LV 1..3)
// ==========================================

export type TractorTier = 0 | 1 | 2 | 3;
export type ActiveTractorTier = 1 | 2 | 3;
export type TractorSweepMode = 'till' | 'water' | 'plant' | 'harvest';
export type TractorSweepScope = 'row' | 'bed';

export interface TractorTierDef {
  tier: ActiveTractorTier;
  name: string;
  description: string;
  requiredFarmLevel: number;
  upgradeCostCoin: number;
  requiredParts: number;
  maxFuel: number;
  driveSpeedPx: number;
  maxSweepPlots: number;
  sameRowOnly: boolean;
  fuelPerSweep: number;
  sweepCooldownMs: number;
  harvestQualityBonusPct: number;
  doubleHarvestChance: number;
  spriteKey: 'tractor_lv1' | 'tractor_lv2' | 'tractor_lv3';
}

export const TRACTOR_SWEEP_MODES: readonly TractorSweepMode[] = [
  'till',
  'water',
  'plant',
  'harvest',
] as const;

export const TRACTOR_FUEL_CONFIG = {
  fuelItemId: 'tractor_bio_fuel',
  fuelPerCanister: 30,
  canisterShopPrice: 120,
  canisterMarketPrice: 95,
  emergencyCoinPerFuel: 5,
  partItemId: 'tractor_part',
  partShopPrice: 1200,
  partMarketPrice: 850,
} as const;

export const TRACTOR_SPEED_PX: Record<ActiveTractorTier, number> = {
  1: 185,
  2: 210,
  3: 235,
};

export const TRACTOR_TIERS: Record<ActiveTractorTier, TractorTierDef> = {
  1: {
    tier: 1,
    name: 'Máy Cày Đỏ Cổ Điển (Lv.1)',
    description: 'Máy cày chạy dầu sinh học bền bỉ, cày/tưới/gieo/gặt trọn 1 hàng 4 ô đất chỉ trong 1 lượt.',
    requiredFarmLevel: 3,
    upgradeCostCoin: 4500,
    requiredParts: 0,
    maxFuel: 100,
    driveSpeedPx: 185,
    maxSweepPlots: 4,
    sameRowOnly: true,
    fuelPerSweep: 5,
    sweepCooldownMs: 2500,
    harvestQualityBonusPct: 0,
    doubleHarvestChance: 0.05,
    spriteKey: 'tractor_lv1',
  },
  2: {
    tier: 2,
    name: 'Máy Cày Xanh Đa Năng (Lv.2)',
    description:
      'Gắn dàn xới thép rộng quét 8 ô trong cùng 1 luống (trọn Đồi Hoa Thung Lũng!), +5% chất lượng & +12% thu hoạch kép.',
    requiredFarmLevel: 5,
    upgradeCostCoin: 12000,
    requiredParts: 3,
    maxFuel: 180,
    driveSpeedPx: 210,
    maxSweepPlots: 8,
    sameRowOnly: false,
    fuelPerSweep: 6,
    sweepCooldownMs: 1800,
    harvestQualityBonusPct: 5,
    doubleHarvestChance: 0.12,
    spriteKey: 'tractor_lv2',
  },
  3: {
    tier: 3,
    name: 'Máy Cày Hoàng Kim Tự Hành (Lv.3)',
    description:
      'Siêu máy cày liên hợp quét sạch 12 ô cả luống ruộng hoặc Nhà Kính trong 1 lượt, +10% chất lượng & +25% thu hoạch kép!',
    requiredFarmLevel: 7,
    upgradeCostCoin: 28000,
    requiredParts: 6,
    maxFuel: 300,
    driveSpeedPx: 235,
    maxSweepPlots: 12,
    sameRowOnly: false,
    fuelPerSweep: 8,
    sweepCooldownMs: 1200,
    harvestQualityBonusPct: 10,
    doubleHarvestChance: 0.25,
    spriteKey: 'tractor_lv3',
  },
};

export type TractorSweepValidationError =
  'invalid_tier' | 'empty_plots' | 'too_many_plots' | 'invalid_plot_index' | 'cross_bed' | 'cross_row_lv1';

export type TractorSweepValidationResult =
  | {
      ok: true;
      bedId: FarmPlotSubZoneId;
      mapKind: FarmMapKind;
      uniqueIndices: number[];
    }
  | {
      ok: false;
      reason: TractorSweepValidationError;
    };

/**
 * Authoritative geometry validator shared between server API and client preview.
 * Prevents cross-bed / cross-map / over-tier / Lv1 cherry-picking sweeps.
 */
export function validateTractorSweepPlots(
  tier: TractorTier,
  plotIndices: readonly number[],
): TractorSweepValidationResult {
  if (tier !== 1 && tier !== 2 && tier !== 3) {
    return { ok: false, reason: 'invalid_tier' };
  }
  if (!Array.isArray(plotIndices) || plotIndices.length === 0) {
    return { ok: false, reason: 'empty_plots' };
  }
  const tierDef = TRACTOR_TIERS[tier];
  const uniqueSet = new Set<number>();
  for (const idx of plotIndices) {
    if (!Number.isInteger(idx) || idx < 0 || idx >= FARM_ALL_PLOT_TOTAL) {
      return { ok: false, reason: 'invalid_plot_index' };
    }
    uniqueSet.add(idx);
  }
  const uniqueIndices = Array.from(uniqueSet).sort((a, b) => a - b);
  if (uniqueIndices.length > tierDef.maxSweepPlots) {
    return { ok: false, reason: 'too_many_plots' };
  }

  const firstIndex = uniqueIndices[0]!;
  const bed = getFarmPlotBed(firstIndex);
  const firstRow = Math.floor((firstIndex - bed.startIndex) / bed.cols);

  for (const idx of uniqueIndices) {
    const plotBed = getFarmPlotBed(idx);
    if (plotBed.id !== bed.id) {
      return { ok: false, reason: 'cross_bed' };
    }
    if (tierDef.sameRowOnly) {
      const row = Math.floor((idx - bed.startIndex) / bed.cols);
      if (row !== firstRow) {
        return { ok: false, reason: 'cross_row_lv1' };
      }
    }
  }

  return {
    ok: true,
    bedId: bed.id,
    mapKind: getFarmPlotMapKind(firstIndex),
    uniqueIndices,
  };
}

/**
 * Deterministically computes valid sweep target plots for an anchor plot and tractor tier.
 * Always produces an array that passes `validateTractorSweepPlots(tier, result)`.
 */
export function getTractorSweepTargetPlots(
  tier: ActiveTractorTier,
  anchorPlotIndex: number,
  preferredScope?: TractorSweepScope,
): number[] {
  if (!Number.isInteger(anchorPlotIndex) || anchorPlotIndex < 0 || anchorPlotIndex >= FARM_ALL_PLOT_TOTAL) {
    return [];
  }
  const tierDef = TRACTOR_TIERS[tier];
  const bed = getFarmPlotBed(anchorPlotIndex);
  const localIdx = anchorPlotIndex - bed.startIndex;
  const col = localIdx % bed.cols;
  const row = Math.floor(localIdx / bed.cols);

  if (tierDef.sameRowOnly || preferredScope === 'row') {
    const rowWidth = Math.min(bed.cols, tierDef.maxSweepPlots);
    const maxStartCol = Math.max(0, bed.cols - rowWidth);
    const startCol = Math.min(col, maxStartCol);
    const indices: number[] = [];
    for (let c = startCol; c < startCol + rowWidth; c++) {
      indices.push(bed.startIndex + row * bed.cols + c);
    }
    return indices;
  }

  // Bed sweep (Lv2: up to 8 plots, Lv3: up to 12 plots) within the same bed.
  const targetCount = Math.min(bed.count, tierDef.maxSweepPlots);
  if (targetCount >= bed.count) {
    return Array.from({ length: bed.count }, (_, i) => bed.startIndex + i);
  }

  // When targetCount is an exact multiple of bed.cols (e.g. 8 plots on a 4×3 outdoor bed),
  // take contiguous full rows containing the anchor row.
  if (targetCount % bed.cols === 0) {
    const rowsNeeded = targetCount / bed.cols;
    const maxStartRow = Math.max(0, bed.rows - rowsNeeded);
    const startRow = Math.min(row, maxStartRow);
    const indices: number[] = [];
    for (let r = startRow; r < startRow + rowsNeeded; r++) {
      for (let c = 0; c < bed.cols; c++) {
        indices.push(bed.startIndex + r * bed.cols + c);
      }
    }
    return indices;
  }

  // Otherwise (e.g. 8 plots on a 6×2 greenhouse bed), include the entire anchor row first
  // and fill the remaining slots from the adjacent row centered near anchor col.
  const picked = new Set<number>();
  for (let c = 0; c < bed.cols && picked.size < targetCount; c++) {
    picked.add(bed.startIndex + row * bed.cols + c);
  }
  const rem = targetCount - picked.size;
  if (rem > 0 && bed.rows > 1) {
    const adjRow = row + 1 < bed.rows ? row + 1 : row - 1;
    const startCol = Math.max(0, Math.min(bed.cols - rem, col - Math.floor(rem / 2)));
    for (let c = startCol; c < startCol + rem && picked.size < targetCount; c++) {
      picked.add(bed.startIndex + adjRow * bed.cols + c);
    }
  }
  return Array.from(picked).sort((a, b) => a - b);
}

// ==========================================
// 2. FARM AUTOMATION: HIREABLE HELPERS & AI SCARECROW
// ==========================================

export type FarmHelperId =
  'helper_waterer' | 'helper_harvester' | 'helper_rancher' | 'helper_botanist' | 'ai_scarecrow';

export type FarmHelperRole = 'crop_care' | 'crop_harvest' | 'livestock' | 'orchard_apiary' | 'scarecrow_ai';
export type FarmHelperScope = 'all' | 'farm' | 'valley';
export type FarmHelperTier = 1 | 2 | 3;

/** Maps UI/DB helper scope ('all' | 'farm' | 'valley') cleanly to mapKind ('farm' | 'farm_valley'). */
export function helperScopeMatchesMap(scope: FarmHelperScope | string, mapKind: FarmMapKind): boolean {
  if (scope === 'all') return true;
  if (scope === 'valley' || scope === 'farm_valley') return mapKind === 'farm_valley';
  if (scope === 'farm') return mapKind === 'farm';
  return false;
}

export interface FarmHelperOfflineReport {
  syncedAt: string;
  elapsedMinutes: number;
  totalActions: number;
  wateredPlots: number;
  harvestedPlots: number;
  replantedPlots: number;
  fedAnimals: number;
  collectedAnimals: number;
  harvestedOrchards: number;
  harvestedBeehives: number;
  xpEarned: number;
  itemsSummary: Array<{ itemId: string; quantity: number }>;
  siloFullPaused: boolean;
}

export interface FarmHelperTierSpec {
  tier: FarmHelperTier;
  upgradeCostCoin: number;
  requiredChips: number;
  cycleIntervalSec: number;
  actionsPerCycle: number;
  maxEnergy: number;
  passiveQualityBonusPct: number;
}

export interface FarmHelperDef {
  id: FarmHelperId;
  name: string;
  title: string;
  role: FarmHelperRole;
  description: string;
  requiredFarmLevel: number;
  hireCostCoin: number;
  renewCostCoin: number;
  hireRequiresChip: boolean;
  energyPerActiveCycle: number;
  supportsReplantAtLv3: boolean;
  spriteKey: string;
  icon: string;
  tiers: Record<FarmHelperTier, FarmHelperTierSpec>;
}

export const HELPER_SHIFT_DURATION_SEC = 6 * 3600; // 6 hours per hire/renew
export const HELPER_MAX_CONTRACT_STACK_SEC = 24 * 3600; // 24h cap from now
export const MAX_CATCHUP_CYCLES_PER_HELPER = 48; // Covers up to 6h cleanly at Lv3 without stalling
export const MAX_HELPER_LOGS_STORED = 50;

export const HELPER_SUPPLY_CONFIG = {
  voucherItemId: 'helper_contract_voucher',
  voucherMarketPrice: 280,
  voucherShopPrice: 400,
  scarecrowChipItemId: 'ai_scarecrow_chip',
  scarecrowChipMarketPrice: 950,
  scarecrowChipShopPrice: 1350,
} as const;

export const FARM_HELPER_IDS: readonly FarmHelperId[] = [
  'helper_waterer',
  'helper_harvester',
  'helper_rancher',
  'helper_botanist',
  'ai_scarecrow',
] as const;

export const FARM_HELPERS: Record<FarmHelperId, FarmHelperDef> = {
  helper_waterer: {
    id: 'helper_waterer',
    name: 'Bé Út Tưới Tiêu',
    title: 'Trợ Lý Thủy Lợi',
    role: 'crop_care',
    description:
      'Chăm chỉ tuần tra các luống ruộng, tự động tưới ẩm các ô đất đã gieo để duy trì tốc độ lớn 1.5×.',
    requiredFarmLevel: 2,
    hireCostCoin: 400,
    renewCostCoin: 300,
    hireRequiresChip: false,
    energyPerActiveCycle: 2,
    supportsReplantAtLv3: false,
    spriteKey: 'helper_waterer',
    icon: '💧',
    tiers: {
      1: {
        tier: 1,
        upgradeCostCoin: 0,
        requiredChips: 0,
        cycleIntervalSec: 180,
        actionsPerCycle: 6,
        maxEnergy: 100,
        passiveQualityBonusPct: 0,
      },
      2: {
        tier: 2,
        upgradeCostCoin: 2500,
        requiredChips: 0,
        cycleIntervalSec: 140,
        actionsPerCycle: 12,
        maxEnergy: 140,
        passiveQualityBonusPct: 0,
      },
      3: {
        tier: 3,
        upgradeCostCoin: 6500,
        requiredChips: 0,
        cycleIntervalSec: 100,
        actionsPerCycle: 20,
        maxEnergy: 200,
        passiveQualityBonusPct: 0,
      },
    },
  },
  helper_harvester: {
    id: 'helper_harvester',
    name: 'Anh Tư Thu Hoạch',
    title: 'Trợ Lý Mùa Vàng',
    role: 'crop_harvest',
    description:
      'Tự động thu hoạch nông sản chín cất vào Kho Silo (tạm dừng an toàn nếu đầy kho). Cấp 3 hỗ trợ tự gieo lại hạt giống chọn sẵn!',
    requiredFarmLevel: 3,
    hireCostCoin: 650,
    renewCostCoin: 450,
    hireRequiresChip: false,
    energyPerActiveCycle: 3,
    supportsReplantAtLv3: true,
    spriteKey: 'helper_harvester',
    icon: '🌾',
    tiers: {
      1: {
        tier: 1,
        upgradeCostCoin: 0,
        requiredChips: 0,
        cycleIntervalSec: 240,
        actionsPerCycle: 4,
        maxEnergy: 100,
        passiveQualityBonusPct: 0,
      },
      2: {
        tier: 2,
        upgradeCostCoin: 3500,
        requiredChips: 0,
        cycleIntervalSec: 180,
        actionsPerCycle: 8,
        maxEnergy: 140,
        passiveQualityBonusPct: 0,
      },
      3: {
        tier: 3,
        upgradeCostCoin: 9000,
        requiredChips: 0,
        cycleIntervalSec: 120,
        actionsPerCycle: 16,
        maxEnergy: 200,
        passiveQualityBonusPct: 0,
      },
    },
  },
  helper_rancher: {
    id: 'helper_rancher',
    name: 'Chú Năm Chăn Nuôi',
    title: 'Trợ Lý Trang Trại Vật Nuôi',
    role: 'livestock',
    description:
      'Tự động thu trứng, vắt sữa, cắt len, tìm nấm, cho vật nuôi ăn thức ăn từ Kho Silo và vuốt ve tăng độ vui vẻ.',
    requiredFarmLevel: 3,
    hireCostCoin: 550,
    renewCostCoin: 400,
    hireRequiresChip: false,
    energyPerActiveCycle: 3,
    supportsReplantAtLv3: false,
    spriteKey: 'helper_rancher',
    icon: '🐄',
    tiers: {
      1: {
        tier: 1,
        upgradeCostCoin: 0,
        requiredChips: 0,
        cycleIntervalSec: 300,
        actionsPerCycle: 4,
        maxEnergy: 100,
        passiveQualityBonusPct: 0,
      },
      2: {
        tier: 2,
        upgradeCostCoin: 3000,
        requiredChips: 0,
        cycleIntervalSec: 240,
        actionsPerCycle: 8,
        maxEnergy: 140,
        passiveQualityBonusPct: 0,
      },
      3: {
        tier: 3,
        upgradeCostCoin: 7500,
        requiredChips: 0,
        cycleIntervalSec: 180,
        actionsPerCycle: 12,
        maxEnergy: 200,
        passiveQualityBonusPct: 0,
      },
    },
  },
  helper_botanist: {
    id: 'helper_botanist',
    name: 'Cô Bảy Vườn Quả & Ong',
    title: 'Nghệ Nhân Vườn Cây & Mật Ong',
    role: 'orchard_apiary',
    description:
      'Tự động hái trái cây chín tại Vườn Cây Ăn Trái, lấy mật ong (giữ nguyên thưởng Mật Ong Hoàng Gia) và tưới hoa Thung Lũng.',
    requiredFarmLevel: 4,
    hireCostCoin: 700,
    renewCostCoin: 500,
    hireRequiresChip: false,
    energyPerActiveCycle: 3,
    supportsReplantAtLv3: false,
    spriteKey: 'helper_botanist',
    icon: '🍯',
    tiers: {
      1: {
        tier: 1,
        upgradeCostCoin: 0,
        requiredChips: 0,
        cycleIntervalSec: 300,
        actionsPerCycle: 4,
        maxEnergy: 100,
        passiveQualityBonusPct: 0,
      },
      2: {
        tier: 2,
        upgradeCostCoin: 4000,
        requiredChips: 0,
        cycleIntervalSec: 240,
        actionsPerCycle: 8,
        maxEnergy: 140,
        passiveQualityBonusPct: 0,
      },
      3: {
        tier: 3,
        upgradeCostCoin: 10000,
        requiredChips: 0,
        cycleIntervalSec: 180,
        actionsPerCycle: 12,
        maxEnergy: 200,
        passiveQualityBonusPct: 0,
      },
    },
  },
  ai_scarecrow: {
    id: 'ai_scarecrow',
    name: 'Bù Nhìn Trợ Lý AI',
    title: 'Trạm Điều Phối Thông Minh',
    role: 'scarecrow_ai',
    description:
      'Bù nhìn cảm biến năng lượng mặt trời tại Nông Trại & Thung Lũng: tự động tưới và thu hoạch cây quý, đồng thời cộng thụ động +5%/+10%/+15% chất lượng nông sản!',
    requiredFarmLevel: 4,
    hireCostCoin: 950,
    renewCostCoin: 400,
    hireRequiresChip: true,
    energyPerActiveCycle: 2,
    supportsReplantAtLv3: false,
    spriteKey: 'ai_scarecrow',
    icon: '🤖',
    tiers: {
      1: {
        tier: 1,
        upgradeCostCoin: 0,
        requiredChips: 1,
        cycleIntervalSec: 240,
        actionsPerCycle: 6,
        maxEnergy: 120,
        passiveQualityBonusPct: 5,
      },
      2: {
        tier: 2,
        upgradeCostCoin: 4500,
        requiredChips: 1,
        cycleIntervalSec: 180,
        actionsPerCycle: 12,
        maxEnergy: 160,
        passiveQualityBonusPct: 10,
      },
      3: {
        tier: 3,
        upgradeCostCoin: 11000,
        requiredChips: 2,
        cycleIntervalSec: 120,
        actionsPerCycle: 18,
        maxEnergy: 200,
        passiveQualityBonusPct: 15,
      },
    },
  },
};

export interface HelperCatchUpInput {
  helperId: FarmHelperId;
  tier: FarmHelperTier;
  isActive: boolean;
  energy: number;
  contractExpiresAtMs: number;
  lastRunAtMs: number;
  nowMs: number;
}

export interface HelperCatchUpPlan {
  rawCycles: number;
  executableCycles: number;
  nextLastRunAtMs: number;
  cycleIntervalSec: number;
  actionsPerCycle: number;
  energyPerCycle: number;
  expired: boolean;
}

/**
 * Pure, deterministic, anti-exploit helper catch-up calculator.
 * - Immune to negative/future timestamps (`lastRunAtMs >= effectiveEndMs` -> 0 cycles).
 * - Strictly caps elapsed work at `contractExpiresAtMs`, available `energy`, and `MAX_CATCHUP_CYCLES_PER_HELPER`.
 * - Advances `nextLastRunAtMs` across ALL elapsed cycles so capped cycles cannot be replayed.
 */
export function calculateHelperCatchUpPlan(input: HelperCatchUpInput): HelperCatchUpPlan {
  const def = FARM_HELPERS[input.helperId];
  const tierSpec = def.tiers[input.tier];
  const intervalMs = tierSpec.cycleIntervalSec * 1000;
  const expired = !Number.isFinite(input.contractExpiresAtMs) || input.nowMs >= input.contractExpiresAtMs;

  if (
    !input.isActive ||
    !Number.isFinite(input.nowMs) ||
    !Number.isFinite(input.lastRunAtMs) ||
    !Number.isFinite(input.contractExpiresAtMs)
  ) {
    return {
      rawCycles: 0,
      executableCycles: 0,
      nextLastRunAtMs: Number.isFinite(input.lastRunAtMs) ? input.lastRunAtMs : input.nowMs,
      cycleIntervalSec: tierSpec.cycleIntervalSec,
      actionsPerCycle: tierSpec.actionsPerCycle,
      energyPerCycle: def.energyPerActiveCycle,
      expired,
    };
  }

  const effectiveEndMs = Math.min(input.nowMs, input.contractExpiresAtMs);
  if (input.lastRunAtMs >= effectiveEndMs || intervalMs <= 0) {
    return {
      rawCycles: 0,
      executableCycles: 0,
      nextLastRunAtMs: input.lastRunAtMs,
      cycleIntervalSec: tierSpec.cycleIntervalSec,
      actionsPerCycle: tierSpec.actionsPerCycle,
      energyPerCycle: def.energyPerActiveCycle,
      expired,
    };
  }

  const rawCycles = Math.floor((effectiveEndMs - input.lastRunAtMs) / intervalMs);
  const safeEnergy = Math.max(0, Math.floor(input.energy));
  const maxByEnergy = Math.floor(safeEnergy / def.energyPerActiveCycle);
  const executableCycles = Math.max(0, Math.min(rawCycles, maxByEnergy, MAX_CATCHUP_CYCLES_PER_HELPER));
  const nextLastRunAtMs = input.lastRunAtMs + rawCycles * intervalMs;

  return {
    rawCycles,
    executableCycles,
    nextLastRunAtMs,
    cycleIntervalSec: tierSpec.cycleIntervalSec,
    actionsPerCycle: tierSpec.actionsPerCycle,
    energyPerCycle: def.energyPerActiveCycle,
    expired,
  };
}

/** Computes active AI Scarecrow passive quality bonus (+5/+10/+15%) if active, unexpired & has energy. */
export function getActiveScarecrowQualityBonusPct(
  helpers: readonly Pick<
    FarmHelperState,
    'helperId' | 'tier' | 'isActive' | 'energy' | 'contractExpiresAt'
  >[],
  nowMs = Date.now(),
): number {
  const scarecrow = helpers.find((h) => h.helperId === 'ai_scarecrow');
  if (!scarecrow || !scarecrow.isActive || scarecrow.energy <= 0) return 0;
  const expiresMs = Date.parse(scarecrow.contractExpiresAt);
  if (!Number.isFinite(expiresMs) || nowMs >= expiresMs) return 0;
  return FARM_HELPERS.ai_scarecrow.tiers[scarecrow.tier]?.passiveQualityBonusPct ?? 0;
}

// ==========================================
// 3. FLOATING MARKET WHARF & MERCHANT BOATS (UTC+7 3H ROTATION)
// ==========================================

export type MerchantBoatId = 'boat_huong_hoa' | 'boat_nong_san' | 'boat_co_khi' | 'boat_hoang_gia';
export type MerchantBoatSpriteKey = 'merchant_boat_flower' | 'merchant_boat_produce' | 'merchant_boat_supply';

export interface FloatingMarketSupplyDef {
  itemId: string;
  coinPrice: number;
  slotQuota: number;
  requiredFarmLevel: number;
}

export interface FloatingMarketShipmentTemplate {
  templateId: string;
  title: string;
  description: string;
  items: readonly { itemId: string; quantity: number }[];
  bonusPercent: number;
  rewardCoin: number;
  rewardXp: number;
  rewardFame: number;
  rewardReputation: number;
}

export interface MerchantBoatDef {
  id: MerchantBoatId;
  name: string;
  captainName: string;
  tagline: string;
  spriteKey: MerchantBoatSpriteKey;
  accentColor: string;
  surgeMinPct: number;
  surgeMaxPct: number;
  /** Strictly produce item IDs (crop/orchard/animal_product/artisan) — NEVER buyable supplies! */
  surgePoolItemIds: readonly string[];
  supplies: readonly FloatingMarketSupplyDef[];
  shipmentTemplates: readonly FloatingMarketShipmentTemplate[];
}

export const FLOATING_MARKET_SLOT_HOURS = 3;
export const FLOATING_MARKET_SLOTS_PER_DAY = 24 / FLOATING_MARKET_SLOT_HOURS; // 8
export const FLOATING_MARKET_DOCKED_COUNT = 3;
export const FLOATING_MARKET_SURGE_ITEMS_PER_BOAT = 3;
export const FLOATING_MARKET_MAX_SURGE_PCT = 65;

export const MERCHANT_BOAT_IDS: readonly MerchantBoatId[] = [
  'boat_huong_hoa',
  'boat_nong_san',
  'boat_co_khi',
  'boat_hoang_gia',
] as const;

export const FLOATING_MARKET_BOATS: Record<MerchantBoatId, MerchantBoatDef> = {
  boat_huong_hoa: {
    id: 'boat_huong_hoa',
    name: 'Ghe Hoa Thơm Cô Lan',
    captainName: 'Cô Lan Sông Đồng Nai',
    tagline: 'Thu mua hoa thơm Thung Lũng, tinh dầu & trà hoa giá đột biến!',
    spriteKey: 'merchant_boat_flower',
    accentColor: '#f472b6',
    surgeMinPct: 40,
    surgeMaxPct: 65,
    surgePoolItemIds: [
      'crop_jasmine_harvest',
      'crop_lavender_harvest',
      'crop_velvet_rose_harvest',
      'artisan_jasmine_tea',
      'artisan_lavender_perfume',
      'artisan_velvet_rose_elixir',
      'crop_sunflower_harvest',
      'crop_golden_lotus_harvest',
    ],
    supplies: [
      { itemId: 'seed_jasmine', coinPrice: 90, slotQuota: 12, requiredFarmLevel: 3 },
      { itemId: 'seed_lavender', coinPrice: 125, slotQuota: 10, requiredFarmLevel: 4 },
      { itemId: 'seed_velvet_rose', coinPrice: 235, slotQuota: 8, requiredFarmLevel: 6 },
      { itemId: 'fertilizer_golden', coinPrice: 130, slotQuota: 6, requiredFarmLevel: 2 },
    ],
    shipmentTemplates: [
      {
        templateId: 'ship_hoa_nhai',
        title: 'Chuyến Ghe Trà Nhài Đêm Trăng',
        description: 'Giao 8 Hoa Nhài Biên Hòa và 4 Trà Hoa Nhài Ướp Sương cập bến kịp chợ đêm.',
        items: [
          { itemId: 'crop_jasmine_harvest', quantity: 8 },
          { itemId: 'artisan_jasmine_tea', quantity: 4 },
        ],
        bonusPercent: 50,
        rewardCoin: 2466,
        rewardXp: 145,
        rewardFame: 40,
        rewardReputation: 45,
      },
      {
        templateId: 'ship_hoa_huong',
        title: 'Lô Tinh Dầu Oải Hương Xuất Cảng',
        description: 'Giao 6 Oải Hương Sương Sớm, 3 Tinh Dầu Oải Hương và 4 Hướng Dương Nắng Sớm.',
        items: [
          { itemId: 'crop_lavender_harvest', quantity: 6 },
          { itemId: 'artisan_lavender_perfume', quantity: 3 },
          { itemId: 'crop_sunflower_harvest', quantity: 4 },
        ],
        bonusPercent: 50,
        rewardCoin: 3074,
        rewardXp: 175,
        rewardFame: 50,
        rewardReputation: 55,
      },
    ],
  },
  boat_nong_san: {
    id: 'boat_nong_san',
    name: 'Ghe Đặc Sản Bến Cát',
    captainName: 'Chú Tư Bến Cát',
    tagline: 'Chuyên thu mua Trà Oolong, Cà Phê Robusta, Trái Cây & Đồ Thủ Công!',
    spriteKey: 'merchant_boat_produce',
    accentColor: '#34d399',
    surgeMinPct: 35,
    surgeMaxPct: 60,
    surgePoolItemIds: [
      'crop_oolong_tea_harvest',
      'crop_robusta_coffee_harvest',
      'artisan_dong_nai_coffee',
      'artisan_pomelo_tea',
      'artisan_strawberry_jam',
      'artisan_lotus_elixir',
      'orchard_durian',
      'orchard_pomelo',
      'yield_royal_honey',
    ],
    supplies: [
      { itemId: 'seed_oolong_tea', coinPrice: 160, slotQuota: 10, requiredFarmLevel: 5 },
      { itemId: 'seed_robusta_coffee', coinPrice: 195, slotQuota: 10, requiredFarmLevel: 5 },
      { itemId: 'fertilizer_worm', coinPrice: 75, slotQuota: 10, requiredFarmLevel: 1 },
      { itemId: 'fertilizer_bio', coinPrice: 60, slotQuota: 10, requiredFarmLevel: 1 },
    ],
    shipmentTemplates: [
      {
        templateId: 'ship_tra_ca_phe',
        title: 'Lô Trà Oolong & Cà Phê Cao Nguyên',
        description: 'Giao 8 Trà Oolong Cao Nguyên và 6 Cà Phê Robusta Đồng Nai mới thu hoạch.',
        items: [
          { itemId: 'crop_oolong_tea_harvest', quantity: 8 },
          { itemId: 'crop_robusta_coffee_harvest', quantity: 6 },
        ],
        bonusPercent: 50,
        rewardCoin: 2214,
        rewardXp: 150,
        rewardFame: 42,
        rewardReputation: 48,
      },
      {
        templateId: 'ship_dac_san_vuon',
        title: 'Chuyến Đặc Sản Vườn Đồng Nai',
        description: 'Giao 4 Bưởi Tân Triều, 4 Trà Bưởi Mật Ong và 2 Cà Phê Phin Rang Mộc.',
        items: [
          { itemId: 'orchard_pomelo', quantity: 4 },
          { itemId: 'artisan_pomelo_tea', quantity: 4 },
          { itemId: 'artisan_dong_nai_coffee', quantity: 2 },
        ],
        bonusPercent: 50,
        rewardCoin: 3870,
        rewardXp: 200,
        rewardFame: 58,
        rewardReputation: 65,
      },
    ],
  },
  boat_co_khi: {
    id: 'boat_co_khi',
    name: 'Ghe Cơ Khí & Trợ Lý',
    captainName: 'Bác Hai Tàu Sắt',
    tagline: 'Bán Linh Kiện Máy Cày, Nhiên Liệu, Phiếu Trợ Lý & thu mua nông sản chủ lực!',
    spriteKey: 'merchant_boat_supply',
    accentColor: '#38bdf8',
    surgeMinPct: 35,
    surgeMaxPct: 55,
    surgePoolItemIds: [
      'crop_rice_harvest',
      'crop_corn_harvest',
      'crop_watermelon_harvest',
      'yield_milk',
      'yield_wool',
      'yield_truffle',
      'artisan_cheese',
      'artisan_smoked_fish',
      'fish_pond_tom_cang_harvest',
      'fish_pond_bong_tuong_harvest',
    ],
    supplies: [
      { itemId: 'tractor_part', coinPrice: 850, slotQuota: 3, requiredFarmLevel: 3 },
      { itemId: 'tractor_bio_fuel', coinPrice: 95, slotQuota: 10, requiredFarmLevel: 3 },
      { itemId: 'helper_contract_voucher', coinPrice: 500, slotQuota: 4, requiredFarmLevel: 2 },
      { itemId: 'ai_scarecrow_chip', coinPrice: 950, slotQuota: 2, requiredFarmLevel: 3 },
    ],
    shipmentTemplates: [
      {
        templateId: 'ship_luong_thuc',
        title: 'Chuyến Hàng Lương Thực Xuôi Dòng',
        description: 'Giao 20 Lúa Nàng Thơm, 12 Bắp Ngô Ngọt Sữa và 8 Trứng Gà Ta Tươi.',
        items: [
          { itemId: 'crop_rice_harvest', quantity: 20 },
          { itemId: 'crop_corn_harvest', quantity: 12 },
          { itemId: 'yield_egg', quantity: 8 },
        ],
        bonusPercent: 50,
        rewardCoin: 1764,
        rewardXp: 120,
        rewardFame: 35,
        rewardReputation: 40,
      },
      {
        templateId: 'ship_chan_nuoi',
        title: 'Chuyến Hàng Chăn Nuôi & Thủy Sản',
        description: 'Giao 4 Bình Sữa Bò, 3 Len Cừu Trắng và 4 Cá Tra Xông Khói Miền Tây.',
        items: [
          { itemId: 'yield_milk', quantity: 4 },
          { itemId: 'yield_wool', quantity: 3 },
          { itemId: 'artisan_smoked_fish', quantity: 4 },
        ],
        bonusPercent: 50,
        rewardCoin: 3900,
        rewardXp: 185,
        rewardFame: 52,
        rewardReputation: 58,
      },
    ],
  },
  boat_hoang_gia: {
    id: 'boat_hoang_gia',
    name: 'Thuyền Buôn Hoàng Gia',
    captainName: 'Thương Nhân Minh Quân',
    tagline: 'Trả giá cực khủng (+45%–65%) cho tuyệt phẩm thủ công & cung cấp vật tư quý!',
    spriteKey: 'merchant_boat_flower',
    accentColor: '#fbbf24',
    surgeMinPct: 45,
    surgeMaxPct: 65,
    surgePoolItemIds: [
      'artisan_velvet_rose_elixir',
      'artisan_dong_nai_coffee',
      'artisan_lavender_perfume',
      'artisan_lotus_elixir',
      'artisan_cheese',
      'yield_royal_honey',
      'orchard_durian',
      'crop_velvet_rose_harvest',
    ],
    supplies: [
      { itemId: 'tractor_part', coinPrice: 820, slotQuota: 2, requiredFarmLevel: 3 },
      { itemId: 'ai_scarecrow_chip', coinPrice: 900, slotQuota: 2, requiredFarmLevel: 3 },
      { itemId: 'helper_contract_voucher', coinPrice: 480, slotQuota: 3, requiredFarmLevel: 2 },
      { itemId: 'seed_velvet_rose', coinPrice: 230, slotQuota: 6, requiredFarmLevel: 6 },
    ],
    shipmentTemplates: [
      {
        templateId: 'ship_hoang_gia_tra',
        title: 'Chuyến Thượng Phẩm Trà Hoa Hoàng Gia',
        description: 'Giao 2 Nước Hoa Hồng & Trà Oolong, 2 Trà Sen Hoàng Kim và 2 Mật Ong Hoa Sen Hoàng Gia.',
        items: [
          { itemId: 'artisan_velvet_rose_elixir', quantity: 2 },
          { itemId: 'artisan_lotus_elixir', quantity: 2 },
          { itemId: 'yield_royal_honey', quantity: 2 },
        ],
        bonusPercent: 50,
        rewardCoin: 4575,
        rewardXp: 240,
        rewardFame: 70,
        rewardReputation: 80,
      },
      {
        templateId: 'ship_hoang_gia_ca_phe',
        title: 'Lô Đặc Sản Triều Cống Biên Hòa',
        description: 'Giao 3 Cà Phê Phin Rang Mộc, 4 Sầu Riêng Ri6 và 3 Phô Mai Bò Sữa Đồng Nai.',
        items: [
          { itemId: 'artisan_dong_nai_coffee', quantity: 3 },
          { itemId: 'orchard_durian', quantity: 4 },
          { itemId: 'artisan_cheese', quantity: 3 },
        ],
        bonusPercent: 50,
        rewardCoin: 6180,
        rewardXp: 260,
        rewardFame: 75,
        rewardReputation: 85,
      },
    ],
  },
};

function fnv1a32(seedStr: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

function nextLcg(state: number): number {
  return (Math.imul(state, 1664525) + 1013904223) >>> 0;
}

export interface FloatingMarketSlotWindow {
  dayKey: string;
  slotIndex: number; // 0..7
  slotKey: string; // YYYY-MM-DD:s0..s7
  arrivedAt: string;
  departsAt: string;
  nextSlotKey: string;
  nextArrivesAt: string;
}

/** Computes exact deterministic Vietnam (UTC+7) 3-hour slot window for Floating Market boats. */
export function getFloatingMarketSlotWindow(now: Date = new Date()): FloatingMarketSlotWindow {
  const { dayKey, startUtc } = vietnamDayString(now);
  const slotMs = FLOATING_MARKET_SLOT_HOURS * 3600 * 1000;
  const elapsedMs = Math.max(0, now.getTime() - startUtc.getTime());
  const slotIndex = Math.min(FLOATING_MARKET_SLOTS_PER_DAY - 1, Math.floor(elapsedMs / slotMs));
  const arrivedAtMs = startUtc.getTime() + slotIndex * slotMs;
  const departsAtMs = arrivedAtMs + slotMs;

  const nextWindowDate = new Date(departsAtMs + 1000);
  const nextDay = vietnamDayString(nextWindowDate);
  const nextSlotIndex = (slotIndex + 1) % FLOATING_MARKET_SLOTS_PER_DAY;
  const nextSlotKey = `${nextDay.dayKey}:s${nextSlotIndex}`;

  return {
    dayKey,
    slotIndex,
    slotKey: `${dayKey}:s${slotIndex}`,
    arrivedAt: new Date(arrivedAtMs).toISOString(),
    departsAt: new Date(departsAtMs).toISOString(),
    nextSlotKey,
    nextArrivesAt: new Date(departsAtMs).toISOString(),
  };
}

export interface FloatingMarketSurgeItemState {
  itemId: string;
  surgePct: number; // +35..+65
}

export interface FloatingMarketSupplyStockState {
  itemId: string;
  coinPrice: number;
  slotQuota: number;
  remainingQuota: number;
  requiredFarmLevel: number;
}

export interface FloatingMarketShipmentOrderState {
  orderId: string;
  templateId: string;
  title: string;
  description: string;
  items: { itemId: string; quantity: number }[];
  bonusPercent: number;
  rewardCoin: number;
  rewardXp: number;
  rewardFame: number;
  rewardReputation: number;
  completed: boolean;
}

export interface FloatingMarketDockedBoatState {
  berthIndex: 0 | 1 | 2;
  boatId: MerchantBoatId;
  name: string;
  captainName: string;
  tagline: string;
  spriteKey: MerchantBoatSpriteKey;
  accentColor: string;
  surgeItems: FloatingMarketSurgeItemState[];
  supplies: FloatingMarketSupplyStockState[];
  shipmentOrder: FloatingMarketShipmentOrderState;
}

export interface FloatingMarketUpcomingBoatState {
  boatId: MerchantBoatId;
  name: string;
  captainName: string;
  tagline: string;
  spriteKey: MerchantBoatSpriteKey;
  accentColor: string;
  arrivesAt: string;
  previewSurgeItems: FloatingMarketSurgeItemState[];
}

export interface FloatingMarketState {
  slotKey: string;
  serverTime: string;
  arrivedAt: string;
  departsAt: string;
  boats: FloatingMarketDockedBoatState[];
  upcomingBoats: FloatingMarketUpcomingBoatState[];
}

export interface FloatingMarketBoatSummary {
  berthIndex: 0 | 1 | 2;
  boatId: MerchantBoatId;
  name: string;
  spriteKey: MerchantBoatSpriteKey;
  accentColor: string;
  topSurgePct: number;
  surgeItemIds: string[];
}

/** Compact summary included in FarmSnapshot so HUD radar & Phaser boats render immediately. */
export interface FloatingMarketSummary {
  slotKey: string;
  arrivedAt: string;
  departsAt: string;
  maxSurgePct: number;
  boats: FloatingMarketBoatSummary[];
}

function buildSlotBoats(slotKey: string): {
  docked: FloatingMarketDockedBoatState[];
  undockedIds: MerchantBoatId[];
} {
  let seed = fnv1a32(`floating_market:${slotKey}`);
  const pool: MerchantBoatId[] = [...MERCHANT_BOAT_IDS];
  const pickedIds: MerchantBoatId[] = [];
  while (pickedIds.length < FLOATING_MARKET_DOCKED_COUNT && pool.length > 0) {
    seed = nextLcg(seed);
    const idx = seed % pool.length;
    pickedIds.push(pool.splice(idx, 1)[0]!);
  }

  const docked: FloatingMarketDockedBoatState[] = pickedIds.map((boatId, i) => {
    const def = FLOATING_MARKET_BOATS[boatId];
    let boatSeed = fnv1a32(`boat:${slotKey}:${boatId}`);

    // Pick 3 unique surge items with deterministic +surgeMinPct..+surgeMaxPct (step 5%)
    const itemPool = [...def.surgePoolItemIds];
    const surgeItems: FloatingMarketSurgeItemState[] = [];
    const spanSteps = Math.max(1, Math.floor((def.surgeMaxPct - def.surgeMinPct) / 5) + 1);
    while (surgeItems.length < FLOATING_MARKET_SURGE_ITEMS_PER_BOAT && itemPool.length > 0) {
      boatSeed = nextLcg(boatSeed);
      const itemIdx = boatSeed % itemPool.length;
      const itemId = itemPool.splice(itemIdx, 1)[0]!;
      boatSeed = nextLcg(boatSeed);
      const surgePct = Math.min(FLOATING_MARKET_MAX_SURGE_PCT, def.surgeMinPct + (boatSeed % spanSteps) * 5);
      surgeItems.push({ itemId, surgePct });
    }
    surgeItems.sort((a, b) => b.surgePct - a.surgePct);

    // Pick 1 deterministic bulk shipment template for this boat in this slot
    boatSeed = nextLcg(boatSeed);
    const tpl = def.shipmentTemplates[boatSeed % def.shipmentTemplates.length]!;

    return {
      berthIndex: i as 0 | 1 | 2,
      boatId,
      name: def.name,
      captainName: def.captainName,
      tagline: def.tagline,
      spriteKey: def.spriteKey,
      accentColor: def.accentColor,
      surgeItems,
      supplies: def.supplies.map((s) => ({
        itemId: s.itemId,
        coinPrice: s.coinPrice,
        slotQuota: s.slotQuota,
        remainingQuota: s.slotQuota,
        requiredFarmLevel: s.requiredFarmLevel,
      })),
      shipmentOrder: {
        orderId: `${slotKey}:${boatId}:${tpl.templateId}`,
        templateId: tpl.templateId,
        title: tpl.title,
        description: tpl.description,
        items: tpl.items.map((it) => ({ ...it })),
        bonusPercent: tpl.bonusPercent,
        rewardCoin: tpl.rewardCoin,
        rewardXp: tpl.rewardXp,
        rewardFame: tpl.rewardFame,
        rewardReputation: tpl.rewardReputation,
        completed: false,
      },
    };
  });

  return { docked, undockedIds: pool };
}

/** Deterministically resolves the full Floating Market state for any timestamp (UTC+7 3h slots). */
export function getFloatingMarketSchedule(now: Date = new Date()): FloatingMarketState {
  const window = getFloatingMarketSlotWindow(now);
  const current = buildSlotBoats(window.slotKey);
  const next = buildSlotBoats(window.nextSlotKey);

  // Upcoming list prioritizes boats arriving in the next slot (highlighting the currently absent 4th boat first)
  const undockedSet = new Set(current.undockedIds);
  const nextSorted = [...next.docked].sort(
    (a, b) => (undockedSet.has(b.boatId) ? 1 : 0) - (undockedSet.has(a.boatId) ? 1 : 0),
  );
  const upcomingBoats: FloatingMarketUpcomingBoatState[] = nextSorted.map((b) => ({
    boatId: b.boatId,
    name: b.name,
    captainName: b.captainName,
    tagline: b.tagline,
    spriteKey: b.spriteKey,
    accentColor: b.accentColor,
    arrivesAt: window.nextArrivesAt,
    previewSurgeItems: b.surgeItems,
  }));

  return {
    slotKey: window.slotKey,
    serverTime: now.toISOString(),
    arrivedAt: window.arrivedAt,
    departsAt: window.departsAt,
    boats: current.docked,
    upcomingBoats,
  };
}

/** Compact Floating Market summary embedded directly in FarmSnapshot. */
export function getFloatingMarketSummary(now: Date = new Date()): FloatingMarketSummary {
  const full = getFloatingMarketSchedule(now);
  let maxSurgePct = 0;
  const boats: FloatingMarketBoatSummary[] = full.boats.map((b) => {
    const topSurgePct = b.surgeItems.reduce((max, s) => Math.max(max, s.surgePct), 0);
    if (topSurgePct > maxSurgePct) maxSurgePct = topSurgePct;
    return {
      berthIndex: b.berthIndex,
      boatId: b.boatId,
      name: b.name,
      spriteKey: b.spriteKey,
      accentColor: b.accentColor,
      topSurgePct,
      surgeItemIds: b.surgeItems.map((s) => s.itemId),
    };
  });

  return {
    slotKey: full.slotKey,
    arrivedAt: full.arrivedAt,
    departsAt: full.departsAt,
    maxSurgePct,
    boats,
  };
}

// ==========================================
// 4. SHARED FARM 3.0 DTO CONTRACTS
// ==========================================

export interface FarmTractorState {
  tier: TractorTier;
  fuel: number;
  maxFuel: number;
  lastSweepAt: string | null;
  totalSweeps: number;
  cooldownMs: number;
  driveSpeedPx: number;
  maxSweepPlots: number;
}

export interface FarmHelperState {
  helperId: FarmHelperId;
  tier: FarmHelperTier;
  assignedScope: FarmHelperScope;
  replantSeedId: string | null;
  isActive: boolean;
  energy: number;
  maxEnergy: number;
  hiredAt: string;
  contractExpiresAt: string;
  lastRunAt: string;
  tasksCompleted: number;
  isExpired: boolean;
}

export type FarmHelperLogActionType =
  | 'water_plot'
  | 'harvest_plot'
  | 'replant_plot'
  | 'collect_animal'
  | 'feed_animal'
  | 'pet_animal'
  | 'harvest_orchard'
  | 'harvest_beehive'
  | 'silo_full_pause';

export interface FarmHelperLogEntry {
  id: string;
  helperId: FarmHelperId;
  actionType: FarmHelperLogActionType;
  targetLabel: string;
  itemId: string | null;
  quantity: number;
  quality: CropQuality | null;
  xpEarned: number;
  createdAt: string;
}

export interface FarmHelperSyncResult {
  syncedActions: number;
  wateredPlots: number;
  harvestedPlots: number;
  replantedPlots: number;
  animalActions: number;
  orchardActions: number;
  beehiveActions: number;
  collectedItems: { itemId: string; quality: CropQuality; quantity: number }[];
  xpEarned: number;
  siloFullPaused: boolean;
  helpers: FarmHelperState[];
  logs: FarmHelperLogEntry[];
}

export interface FarmTractorSweepResult {
  mode: TractorSweepMode;
  bedId: FarmPlotSubZoneId;
  mapKind: FarmMapKind;
  affectedPlots: number[];
  skippedPlots: number[];
  fuelUsed: number;
  fuelRemaining: number;
  cooldownMs: number;
  harvestedItems: { itemId: string; quality: CropQuality; quantity: number }[];
  xpEarned: number;
  siloFullPaused: boolean;
  tractor: FarmTractorState;
}

export interface FarmPortalTicket {
  from: FarmMapKind;
  to: FarmMapKind;
  ownerId: string;
  isDrivingTractor: boolean;
  tractorTier: TractorTier;
  tractorMode: TractorSweepMode;
}

export interface FarmTractorRealtimeState {
  isDrivingTractor: boolean;
  tractorTier: TractorTier;
  tractorMode: TractorSweepMode;
}

export type ValleySubZoneId = Extract<FarmSubZoneId, 'valley_flower_terrace' | 'valley_highland_terrace'>;
export const VALLEY_SUB_ZONE_IDS: readonly ValleySubZoneId[] = [
  'valley_flower_terrace',
  'valley_highland_terrace',
] as const;

export function isValleySubZone(zoneId: FarmSubZoneId): zoneId is ValleySubZoneId {
  return zoneId === 'valley_flower_terrace' || zoneId === 'valley_highland_terrace';
}
