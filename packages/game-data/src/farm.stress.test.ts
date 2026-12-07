import { describe, expect, it } from 'vitest';
import {
  calculateFloatingMarketSellPrice,
  calculateHelperCatchUpPlan,
  calculatePondFishWeight,
  CROPS,
  FARM_PLOT_CONFIGS,
  FERTILIZER_GROWTH_MULTIPLIER,
  FINGERLING_INITIAL_WEIGHT_KG,
  getCropGrowthStage,
  getPlotState,
  getPlotUnlockPrice,
  getPondFishStage,
  getWarehouseTabForItem,
  isPlotMoist,
  MAX_CATCHUP_CYCLES_PER_HELPER,
  POND_FISHES,
  SOIL_MOISTURE_DURATION_SEC,
  TOTAL_FARM_PLOTS,
  type CropId,
} from './index.js';

describe('Adversarial Stress & Boundary Testing: Cozy Farm Simulation Logic', () => {
  describe('getCropGrowthStage', () => {
    const fixedNow = 1_700_000_000_000;

    it('handles exact boundary transitions for all 14 crops (unfertilized)', () => {
      for (const [id, crop] of Object.entries(CROPS)) {
        const totalSec = crop.growthDurationSec;
        const sproutSec = Math.floor(totalSec * 0.25);
        const bloomingSec = Math.floor(totalSec * 0.6);

        expect(getCropGrowthStage(fixedNow, crop, false, fixedNow), `${id} at 0s`).toBe('seed');
        expect(getCropGrowthStage(fixedNow - (sproutSec * 1000 - 1), crop, false, fixedNow)).toBe('seed');
        expect(getCropGrowthStage(fixedNow - sproutSec * 1000, crop, false, fixedNow)).toBe('sprout');
        expect(getCropGrowthStage(fixedNow - (bloomingSec * 1000 - 1), crop, false, fixedNow)).toBe('sprout');
        expect(getCropGrowthStage(fixedNow - bloomingSec * 1000, crop, false, fixedNow)).toBe('blooming');
        expect(getCropGrowthStage(fixedNow - (totalSec * 1000 - 1), crop, false, fixedNow)).toBe('blooming');
        expect(getCropGrowthStage(fixedNow - totalSec * 1000, crop, false, fixedNow)).toBe('mature');
        expect(getCropGrowthStage(fixedNow - (totalSec + 3600) * 1000, crop, false, fixedNow)).toBe('mature');
      }
    });

    it('halves duration when bio-fertilized and resists future/invalid timestamps', () => {
      const rice = CROPS.crop_rice;
      expect(FERTILIZER_GROWTH_MULTIPLIER).toBe(0.5);
      expect(getCropGrowthStage(fixedNow - 54_000, rice, true, fixedNow)).toBe('blooming');
      expect(getCropGrowthStage(fixedNow - 90_000, rice, true, fixedNow)).toBe('mature');

      expect(getCropGrowthStage(fixedNow + 10_000, rice, false, fixedNow)).toBe('seed');
      expect(getCropGrowthStage(2 ** 50, rice, false, fixedNow)).toBe('seed');
      expect(getCropGrowthStage(0, rice, false, fixedNow)).toBe('mature');
      expect(getCropGrowthStage('invalid-date-string', rice, false, fixedNow)).toBe('seed');
    });
  });

  describe('isPlotMoist (Hardened Against Future-Timestamp Tampering)', () => {
    const fixedNow = 1_700_000_000_000;
    const moistureMs = SOIL_MOISTURE_DURATION_SEC * 1000;

    it('verifies exact boundary condition at 1800s and custom tool durations', () => {
      expect(isPlotMoist(fixedNow, fixedNow)).toBe(true);
      expect(isPlotMoist(fixedNow - (moistureMs - 1), fixedNow)).toBe(true);
      expect(isPlotMoist(fixedNow - moistureMs, fixedNow)).toBe(false);
      // Upgraded Lv4 Watering Can (90m = 5400s)
      expect(isPlotMoist(fixedNow - 3600 * 1000, fixedNow, 5400)).toBe(true);
      expect(isPlotMoist(fixedNow - 5400 * 1000, fixedNow, 5400)).toBe(false);
    });

    it('rejects nullish, invalid, and spoofed future timestamps', () => {
      expect(isPlotMoist(null, fixedNow)).toBe(false);
      expect(isPlotMoist(0, fixedNow)).toBe(false);
      expect(isPlotMoist('', fixedNow)).toBe(false);
      expect(isPlotMoist('not-a-date', fixedNow)).toBe(false);
      expect(isPlotMoist(NaN, fixedNow)).toBe(false);
      // Spoofed future timestamp is rejected (never perpetually moist!)
      expect(isPlotMoist(fixedNow + 365 * 86400 * 1000, fixedNow)).toBe(false);
    });
  });

  describe('calculatePondFishWeight & getPondFishStage', () => {
    const fixedNow = 1_700_000_000_000;

    it('caps growth at species marketWeightMaxKg and handles aerator tiers 0/1/2', () => {
      for (const def of Object.values(POND_FISHES)) {
        expect(calculatePondFishWeight(fixedNow, def, false, fixedNow)).toBe(FINGERLING_INITIAL_WEIGHT_KG);
        expect(calculatePondFishWeight(fixedNow - def.growthDurationSec * 1000, def, false, fixedNow)).toBe(
          def.marketWeightMaxKg,
        );
        expect(calculatePondFishWeight(fixedNow - def.growthDurationSec * 100_000, def, true, fixedNow)).toBe(
          def.marketWeightMaxKg,
        );
      }

      const tra = POND_FISHES.tra;
      expect(calculatePondFishWeight(fixedNow - 450_000, tra, true, fixedNow)).toBe(2.63);
      expect(calculatePondFishWeight(fixedNow - 450_000, tra, 2, fixedNow)).toBeGreaterThan(2.63);
      expect(calculatePondFishWeight(fixedNow + 10_000, tra, false, fixedNow)).toBe(0.1);
      expect(getPondFishStage(-5, tra)).toBe('fingerling');
      expect(getPondFishStage(100, tra)).toBe('specialty');
    });
  });

  describe('getPlotUnlockPrice (Hardened Bounds)', () => {
    it('matches FARM_PLOT_CONFIGS for all 76 plots (60 main + 16 valley) and rejects invalid indices', () => {
      expect(FARM_PLOT_CONFIGS).toHaveLength(TOTAL_FARM_PLOTS);
      for (let i = 0; i < TOTAL_FARM_PLOTS; i++) {
        expect(FARM_PLOT_CONFIGS[i]!.index).toBe(i);
        expect(FARM_PLOT_CONFIGS[i]!.unlockPrice).toBe(getPlotUnlockPrice(i));
        expect(FARM_PLOT_CONFIGS[i]!.isStarterUnlocked).toBe(i < 4);
      }

      expect(() => getPlotUnlockPrice(-1)).toThrow(RangeError);
      expect(() => getPlotUnlockPrice(-100)).toThrow(RangeError);
      expect(() => getPlotUnlockPrice(TOTAL_FARM_PLOTS)).toThrow(RangeError);
      expect(() => getPlotUnlockPrice(1000)).toThrow(RangeError);
      expect(() => getPlotUnlockPrice(NaN)).toThrow(RangeError);
      expect(() => getPlotUnlockPrice(1.5)).toThrow(RangeError);
    });
  });

  describe('getWarehouseTabForItem & getPlotState', () => {
    const fixedNow = 1_700_000_000_000;

    it('classifies all farm categories cleanly', () => {
      expect(getWarehouseTabForItem('crop_golden_lotus_harvest')).toBe('crops');
      expect(getWarehouseTabForItem('artisan_lotus_elixir')).toBe('artisan');
      expect(getWarehouseTabForItem('orchard_durian')).toBe('orchard');
      expect(getWarehouseTabForItem('yield_royal_honey')).toBe('animal_products');
      expect(getWarehouseTabForItem('sapling_durian')).toBe('seeds_stocks');
      expect(getWarehouseTabForItem('fertilizer_golden')).toBe('supplies');
      expect(getWarehouseTabForItem('')).toBe('supplies');
    });

    it('evaluates composite plot states cleanly including unknown crops', () => {
      expect(
        getPlotState(
          {
            isUnlocked: false,
            isTilled: true,
            wateredAt: fixedNow,
            cropId: 'crop_rice',
            plantedAt: fixedNow - 300_000,
          },
          fixedNow,
        ),
      ).toBe('locked');
      expect(
        getPlotState(
          { isUnlocked: true, isTilled: false, wateredAt: fixedNow, cropId: null, plantedAt: null },
          fixedNow,
        ),
      ).toBe('untilled');
      expect(
        getPlotState(
          {
            isUnlocked: true,
            isTilled: true,
            wateredAt: fixedNow - 100_000,
            cropId: 'unknown_crop' as unknown as CropId,
            plantedAt: fixedNow - 60_000,
          },
          fixedNow,
        ),
      ).toBe('tilled_wet');
    });
  });

  describe('Farm 3.0 Adversarial Catch-Up & Floating Market Overflow Bounds', () => {
    const fixedNow = 1_750_000_000_000;

    it('bounds 1-year offline helper catch-up and resists NaN/Infinity timestamps', () => {
      const yearAgo = fixedNow - 365 * 86_400_000;
      const plan = calculateHelperCatchUpPlan({
        helperId: 'ai_scarecrow',
        tier: 3,
        isActive: true,
        energy: 200,
        contractExpiresAtMs: fixedNow + 3600_000,
        lastRunAtMs: yearAgo,
        nowMs: fixedNow,
      });
      expect(plan.executableCycles).toBe(MAX_CATCHUP_CYCLES_PER_HELPER);
      expect(plan.nextLastRunAtMs).toBeGreaterThan(fixedNow - 120_000);

      const nanPlan = calculateHelperCatchUpPlan({
        helperId: 'helper_waterer',
        tier: 1,
        isActive: true,
        energy: 100,
        contractExpiresAtMs: NaN,
        lastRunAtMs: fixedNow - 600_000,
        nowMs: fixedNow,
      });
      expect(nanPlan.executableCycles).toBe(0);
      expect(nanPlan.expired).toBe(true);
    });

    it('guards Floating Market surge sell math against invalid quantities, extreme surgePct, and integer overflow', () => {
      expect(calculateFloatingMarketSellPrice(100, 0, 'normal', 1, 50)).toBe(0);
      expect(calculateFloatingMarketSellPrice(100, 1.5, 'normal', 1, 50)).toBe(0);
      expect(calculateFloatingMarketSellPrice(100, 10, 'normal', 1, -50)).toBe(1000);
      expect(calculateFloatingMarketSellPrice(100, 10, 'normal', 1, 5000)).toBe(1650);
      expect(Number.isSafeInteger(calculateFloatingMarketSellPrice(1e12, 1e8, 'prismatic', 20, 65))).toBe(
        true,
      );
    });
  });
});
