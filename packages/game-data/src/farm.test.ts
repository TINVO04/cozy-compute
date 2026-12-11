import { describe, expect, it } from 'vitest';
import type { AnimalType, CropId, FarmHelperId, OrchardTreeSpecies, PondFishSpecies } from './index.js';
import {
  ALL_FARM_ITEM_META,
  ALL_FARM_PLOT_BEDS,
  ANIMALS,
  ARTISAN_RECIPES,
  ARTISAN_STATIONS,
  BAC_SAU_SHOP_ITEMS,
  BASE_WAREHOUSE_CAPACITY,
  BEEHIVE_CONFIG,
  BEEHIVE_SLOT_COUNT,
  calculateArtisanDurationSec,
  calculateFarmSellPrice,
  calculateFloatingMarketSellPrice,
  calculateHelperCatchUpPlan,
  calculatePondFishWeight,
  CROP_QUALITIES,
  CROPS,
  DAILY_MARKET_CONTRACTS,
  FARM_ALL_PLOT_TOTAL,
  FARM_BEEHIVE_SLOTS,
  FARM_BLOCKERS,
  FARM_COLS,
  FARM_FACILITY_TIERS,
  FARM_GATE_EXIT,
  FARM_GATE_PORTAL,
  FARM_HEIGHT,
  FARM_HELPER_IDS,
  FARM_HELPERS,
  FARM_MAP,
  FARM_ORCHARD_SLOTS,
  FARM_ORDER_TEMPLATES,
  FARM_PLOT_BEDS,
  FARM_PLOT_CONFIGS,
  FARM_PLOT_TOTAL,
  FARM_POIS,
  FARM_ROWS,
  FARM_SPAWN,
  FARM_STARTER_PLOTS,
  FARM_TOOL_TIERS,
  FARM_TUTORIAL_STEPS,
  FARM_VALLEY_BOAT_BERTHS,
  FARM_VALLEY_COLS,
  FARM_VALLEY_HEIGHT,
  FARM_VALLEY_MAP,
  FARM_VALLEY_PLOT_BEDS,
  FARM_VALLEY_PLOT_START,
  FARM_VALLEY_PLOT_TOTAL,
  FARM_VALLEY_PORTAL,
  FARM_VALLEY_REQUIRED_LEVEL,
  FARM_VALLEY_ROWS,
  FARM_VALLEY_WIDTH,
  FARM_VALLEY_ZONES,
  FARM_WIDTH,
  FARM_ZONE_UNLOCKS,
  FARM_ZONES,
  FERTILIZER_DEFS,
  FERTILIZER_GROWTH_MULTIPLIER,
  FLOATING_MARKET_BOATS,
  FLOATING_MARKET_MAX_SURGE_PCT,
  generateDailyFarmOrders,
  getActiveScarecrowQualityBonusPct,
  getAnyFarmPlotRect,
  getBeehiveProgress,
  getCropAccumulatedBaseSec,
  getCropGrowthProgress,
  getCropGrowthStage,
  getEffectiveCropDurationSec,
  getFarmItemMeta,
  getFarmLevelProgress,
  getFarmPlotBed,
  getFarmPlotMapKind,
  getFarmPlotRect,
  getFarmReputationPerk,
  getFarmValleyPlotRect,
  getFloatingMarketSchedule,
  getFloatingMarketSlotWindow,
  getFloatingMarketSummary,
  getOrchardTreeProgress,
  getPlotState,
  getPlotUnlockPrice,
  getPondFishStage,
  getTractorSweepTargetPlots,
  getWarehouseTabForItem,
  getWateringCanMaxCharges,
  getWeatherFarmBuff,
  isFarmProduceItem,
  isFarmShopBuyableItem,
  isPlotMoist,
  MAX_CATCHUP_CYCLES_PER_HELPER,
  MAX_WAREHOUSE_CAPACITY,
  ORCHARD_SLOT_COUNT,
  ORCHARD_TREES,
  PATHS,
  POND_FISHES,
  rollCropQuality,
  SOIL_MOISTURE_DURATION_SEC,
  SPRINKLER_DEFS,
  STARTER_UNLOCKED_PLOT_INDICES,
  TILE,
  TOTAL_FARM_PLOTS,
  TOWN_FARM_PORTAL_SPAWN,
  TRACTOR_TIERS,
  validateTractorSweepPlots,
  WAREHOUSE_UPGRADE_TIERS,
  xpRequiredForFarmLevel,
  ZONES,
} from './index.js';

describe('Cozy Farm System Game Data (Farm 3.0 — 64×44 Estate + 56×40 Flower Valley)', () => {
  describe('Crops & Quality Catalog', () => {
    const cropIds: CropId[] = [
      'crop_rice',
      'crop_carrot',
      'crop_corn',
      'crop_watermelon',
      'crop_tomato',
      'crop_chili',
      'crop_sunflower',
      'crop_strawberry',
      'crop_golden_lotus',
      'crop_jasmine',
      'crop_lavender',
      'crop_oolong_tea',
      'crop_robusta_coffee',
      'crop_velvet_rose',
    ];

    it('defines all 14 authoritative crop definitions (9 Farm 2.0 + 5 Valley Specialty) with positive ROI', () => {
      expect(Object.keys(CROPS)).toHaveLength(14);
      for (const id of cropIds) {
        const crop = CROPS[id];
        expect(crop).toBeDefined();
        expect(crop.id).toBe(id);
        expect(crop.name.length).toBeGreaterThan(0);
        expect(crop.seedItemId.startsWith('seed_')).toBe(true);
        expect(crop.harvestItemId.endsWith('_harvest')).toBe(true);
        expect(crop.seedPrice).toBeGreaterThan(0);
        expect(crop.sellPrice).toBeGreaterThan(0);
        expect(crop.growthDurationSec).toBeGreaterThan(0);
        expect(crop.baseYieldMin).toBeGreaterThanOrEqual(1);
        expect(crop.baseYieldMax).toBeGreaterThanOrEqual(crop.baseYieldMin);
        expect(crop.stages.sproutAtSec).toBeGreaterThan(0);
        expect(crop.stages.bloomingAtSec).toBeGreaterThan(crop.stages.sproutAtSec);
        expect(crop.stages.matureAtSec).toBe(crop.growthDurationSec);
        expect(crop.sprite.startsWith('farm:')).toBe(true);
        expect(crop.unlockLevel).toBeGreaterThanOrEqual(1);

        // Selling average yield covers seed cost with profit
        const avgYield = (crop.baseYieldMin + crop.baseYieldMax) / 2;
        expect(avgYield * crop.sellPrice).toBeGreaterThan(crop.seedPrice);
      }
    });

    it('preserves legacy crop durations and defines quality & fertilizer multipliers', () => {
      expect(CROPS.crop_rice.growthDurationSec).toBe(180);
      expect(CROPS.crop_corn.growthDurationSec).toBe(360);
      expect(CROPS.crop_watermelon.growthDurationSec).toBe(600);
      expect(CROPS.crop_tomato.growthDurationSec).toBe(240);
      expect(CROPS.crop_chili.growthDurationSec).toBe(300);

      expect(CROP_QUALITIES.normal.priceMultiplier).toBe(1.0);
      expect(CROP_QUALITIES.silver.priceMultiplier).toBe(1.35);
      expect(CROP_QUALITIES.gold.priceMultiplier).toBe(1.85);
      expect(CROP_QUALITIES.prismatic.priceMultiplier).toBe(3.0);
      expect(Object.keys(FERTILIZER_DEFS)).toEqual(['bio', 'worm', 'golden']);
    });
  });

  describe('Orchard Trees, Beehives & Artisan Processing', () => {
    const speciesList: OrchardTreeSpecies[] = ['tree_mango', 'tree_orange', 'tree_pomelo', 'tree_durian'];

    it('defines 4 orchard trees, 6 orchard slots, and 4 beehive slots', () => {
      expect(Object.keys(ORCHARD_TREES)).toHaveLength(4);
      expect(ORCHARD_SLOT_COUNT).toBe(6);
      expect(FARM_ORCHARD_SLOTS).toHaveLength(6);
      expect(BEEHIVE_SLOT_COUNT).toBe(4);
      expect(FARM_BEEHIVE_SLOTS).toHaveLength(4);
      for (const s of speciesList) {
        const t = ORCHARD_TREES[s];
        expect(t.saplingPrice).toBeGreaterThan(0);
        expect(t.sellPrice).toBeGreaterThan(0);
        expect(t.maturationSec).toBeGreaterThan(t.regrowSec);
        expect(getFarmItemMeta(t.harvestItemId)).not.toBeNull();
        expect(getFarmItemMeta(t.saplingItemId)).not.toBeNull();
      }
      expect(getFarmItemMeta(BEEHIVE_CONFIG.baseYieldItemId)).not.toBeNull();
      expect(getFarmItemMeta(BEEHIVE_CONFIG.royalYieldItemId)).not.toBeNull();
    });

    it('defines 4 artisan stations and 14 value-added recipes (10 Farm 2.0 + 4 Valley Artisan, all strictly > raw value)', () => {
      expect(Object.keys(ARTISAN_STATIONS)).toHaveLength(4);
      expect(Object.keys(ARTISAN_RECIPES)).toHaveLength(14);
      for (const recipe of Object.values(ARTISAN_RECIPES)) {
        expect(ARTISAN_STATIONS[recipe.stationId]).toBeDefined();
        expect(recipe.inputs.length).toBeGreaterThan(0);
        let rawTotal = 0;
        for (const ing of recipe.inputs) {
          const meta = getFarmItemMeta(ing.itemId);
          expect(meta, `Missing item meta for ingredient ${ing.itemId}`).not.toBeNull();
          rawTotal += meta!.sellPrice * ing.quantity;
        }
        const outTotal = recipe.sellPrice * recipe.outputQuantity;
        expect(outTotal, `${recipe.id} must add value over raw inputs`).toBeGreaterThan(rawTotal);
        expect(getFarmItemMeta(recipe.outputItemId)).not.toBeNull();
      }
      // Upgrading artisan mill reduces processing time cleanly
      const flour = ARTISAN_RECIPES.recipe_rice_flour;
      expect(calculateArtisanDurationSec(flour, 1)).toBe(120);
      expect(calculateArtisanDurationSec(flour, 4)).toBeLessThan(120);
    });
  });

  describe('Livestock & Aquaculture Pond Catalogs', () => {
    const animalTypes: AnimalType[] = ['chicken', 'duck', 'cow', 'pig', 'goat', 'sheep'];
    const speciesList: PondFishSpecies[] = ['tra', 'basa', 'loc', 'tom_cang', 'bong_tuong'];

    it('defines all 6 livestock definitions with petting support', () => {
      expect(Object.keys(ANIMALS)).toHaveLength(6);
      for (const type of animalTypes) {
        const animal = ANIMALS[type];
        expect(animal.type).toBe(type);
        expect(animal.yieldItemId).toBe(animal.yieldItem);
        expect(animal.petCooldownSec).toBeGreaterThan(0);
        expect(animal.petHappinessBoost).toBeGreaterThan(0);
        expect(['coop', 'barn']).toContain(animal.housingKind);
      }
    });

    it('defines all 5 aquaculture freshwater species', () => {
      expect(Object.keys(POND_FISHES)).toHaveLength(5);
      for (const species of speciesList) {
        const fish = POND_FISHES[species];
        expect(fish.species).toBe(species);
        expect(fish.stages.juvenileWeightKg).toBeLessThan(fish.stages.adultWeightKg);
        expect(fish.stages.adultWeightKg).toBeLessThan(fish.stages.specialtyWeightKg);
      }
    });
  });

  describe('Expanded 76 Farm Plots (60 Main + 16 Valley), 7 Beds & Zone Unlocks', () => {
    it('defines 60 main plots + 16 valley plots = 76 total with 4 starter unlocked plots', () => {
      expect(FARM_PLOT_TOTAL).toBe(60);
      expect(FARM_VALLEY_PLOT_START).toBe(60);
      expect(FARM_VALLEY_PLOT_TOTAL).toBe(16);
      expect(FARM_ALL_PLOT_TOTAL).toBe(76);
      expect(TOTAL_FARM_PLOTS).toBe(76);
      expect(FARM_PLOT_BEDS).toHaveLength(5);
      expect(FARM_VALLEY_PLOT_BEDS).toHaveLength(2);
      expect(ALL_FARM_PLOT_BEDS).toHaveLength(7);
      expect(STARTER_UNLOCKED_PLOT_INDICES).toEqual([0, 1, 2, 3]);
      expect(FARM_STARTER_PLOTS).toEqual([0, 1, 2, 3]);
      expect(FARM_PLOT_CONFIGS).toHaveLength(76);

      for (let i = 0; i < 4; i++) {
        expect(FARM_PLOT_CONFIGS[i]!.isStarterUnlocked).toBe(true);
        expect(getPlotUnlockPrice(i)).toBe(0);
      }
      // Preserved legacy tiers 0..35
      expect(getPlotUnlockPrice(4)).toBe(250);
      expect(getPlotUnlockPrice(8)).toBe(500);
      expect(getPlotUnlockPrice(12)).toBe(1000);
      expect(getPlotUnlockPrice(16)).toBe(1500);
      expect(getPlotUnlockPrice(20)).toBe(2500);
      expect(getPlotUnlockPrice(24)).toBe(3500);
      expect(getPlotUnlockPrice(28)).toBe(5000);
      expect(getPlotUnlockPrice(32)).toBe(7500);
      // Expanded terrace & greenhouse tiers
      expect(getPlotUnlockPrice(36)).toBe(4000);
      expect(getPlotUnlockPrice(48)).toBe(0);
      expect(getPlotUnlockPrice(52)).toBe(4000);
      expect(getPlotUnlockPrice(56)).toBe(6500);
      // Farm 3.0 Valley specialty plots 60..75
      expect(getPlotUnlockPrice(60)).toBe(0);
      expect(getPlotUnlockPrice(62)).toBe(3000);
      expect(getPlotUnlockPrice(64)).toBe(4500);
      expect(getPlotUnlockPrice(68)).toBe(0);
      expect(getPlotUnlockPrice(70)).toBe(5000);
      expect(getPlotUnlockPrice(72)).toBe(7500);
    });

    it('computes valid non-overlapping plot rects inside main (0..59) and valley (60..75) map bounds', () => {
      const mainRects = Array.from({ length: FARM_PLOT_TOTAL }, (_, i) => getFarmPlotRect(i));
      for (let i = 0; i < mainRects.length; i++) {
        const r = mainRects[i]!;
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.w).toBeLessThanOrEqual(FARM_WIDTH);
        expect(r.y + r.h).toBeLessThanOrEqual(FARM_HEIGHT);
        expect(getFarmPlotMapKind(i)).toBe('farm');
        expect(getFarmPlotBed(i).id).toBe(FARM_PLOT_CONFIGS[i]!.zoneId);
        expect(getAnyFarmPlotRect(i)).toEqual(r);
        for (let j = i + 1; j < mainRects.length; j++) {
          const b = mainRects[j]!;
          const overlaps = r.x < b.x + b.w && r.x + r.w > b.x && r.y < b.y + b.h && r.y + r.h > b.y;
          expect(overlaps, `Main Plot ${i} overlaps Main Plot ${j}`).toBe(false);
        }
      }

      const valleyRects = Array.from({ length: FARM_VALLEY_PLOT_TOTAL }, (_, offset) => {
        const idx = FARM_VALLEY_PLOT_START + offset;
        return { idx, r: getFarmValleyPlotRect(idx) };
      });
      for (let i = 0; i < valleyRects.length; i++) {
        const { idx, r } = valleyRects[i]!;
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.w).toBeLessThanOrEqual(FARM_VALLEY_WIDTH);
        expect(r.y + r.h).toBeLessThanOrEqual(FARM_VALLEY_HEIGHT);
        expect(getFarmPlotMapKind(idx)).toBe('farm_valley');
        expect(getFarmPlotBed(idx).id).toBe(FARM_PLOT_CONFIGS[idx]!.zoneId);
        expect(getAnyFarmPlotRect(idx)).toEqual(r);
        for (let j = i + 1; j < valleyRects.length; j++) {
          const b = valleyRects[j]!.r;
          const overlaps = r.x < b.x + b.w && r.x + r.w > b.x && r.y < b.y + b.h && r.y + r.h > b.y;
          expect(overlaps, `Valley Plot ${idx} overlaps Valley Plot ${valleyRects[j]!.idx}`).toBe(false);
        }
      }

      expect(() => getFarmPlotRect(-1)).toThrow();
      expect(() => getFarmPlotRect(FARM_PLOT_TOTAL)).toThrow();
      expect(() => getFarmValleyPlotRect(FARM_VALLEY_PLOT_START - 1)).toThrow();
      expect(() => getFarmValleyPlotRect(TOTAL_FARM_PLOTS)).toThrow();
      expect(() => getPlotUnlockPrice(-1)).toThrow(RangeError);
      expect(() => getPlotUnlockPrice(TOTAL_FARM_PLOTS)).toThrow(RangeError);
    });

    it('defines 9 unlockable zones, tool ladders, facility ladders, sprinklers, and mastery curve', () => {
      expect(Object.keys(FARM_ZONE_UNLOCKS)).toHaveLength(9);
      expect(FARM_ZONE_UNLOCKS.valley_flower_terrace.freePlotIndices).toEqual([60, 61]);
      expect(FARM_ZONE_UNLOCKS.valley_highland_terrace.freePlotIndices).toEqual([68, 69]);
      expect(FARM_ZONE_UNLOCKS.greenhouse.weatherProof).toBe(true);
      expect(FARM_ZONE_UNLOCKS.greenhouse.autoMoisture).toBe(true);
      expect(SPRINKLER_DEFS[1].coveragePlots).toBe(3);
      expect(SPRINKLER_DEFS[2].coveragePlots).toBe(9);

      for (const tool of Object.values(FARM_TOOL_TIERS)) {
        expect(tool).toHaveLength(4);
        expect(tool.map((t) => t.aoePlots)).toEqual([1, 3, 6, 9]);
      }
      expect(FARM_FACILITY_TIERS.coop).toHaveLength(3);
      expect(FARM_FACILITY_TIERS.barn).toHaveLength(3);
      expect(FARM_FACILITY_TIERS.greenhouse).toHaveLength(3);
      expect(FARM_FACILITY_TIERS.artisan_mill).toHaveLength(4);
      expect(FARM_FACILITY_TIERS.aerator).toHaveLength(3);

      expect(xpRequiredForFarmLevel(1)).toBe(100);
      expect(getFarmLevelProgress(0).level).toBe(1);
      expect(getFarmLevelProgress(100).level).toBe(2);
      expect(getFarmLevelProgress(100).sellBonusPct).toBe(2);
    });
  });

  describe('Warehouse Silo Storage & Localized Item Metadata', () => {
    it('defines warehouse upgrade tiers cleanly up to 1000', () => {
      expect(BASE_WAREHOUSE_CAPACITY).toBe(100);
      expect(MAX_WAREHOUSE_CAPACITY).toBe(1000);
      expect(WAREHOUSE_UPGRADE_TIERS).toHaveLength(10);

      let prevCap = BASE_WAREHOUSE_CAPACITY;
      let prevCost = 0;
      for (const tier of WAREHOUSE_UPGRADE_TIERS) {
        expect(tier.capacity).toBeGreaterThan(prevCap);
        expect(tier.upgradeCostCoin).toBeGreaterThan(prevCost);
        prevCap = tier.capacity;
        prevCost = tier.upgradeCostCoin;
      }
      expect(prevCap).toBe(1000);
    });

    it('maps items to silo warehouse tabs and resolves localized metadata for every farm item', () => {
      expect(getWarehouseTabForItem('crop_rice_harvest')).toBe('crops');
      expect(getWarehouseTabForItem('artisan_cheese')).toBe('artisan');
      expect(getWarehouseTabForItem('orchard_pomelo')).toBe('orchard');
      expect(getWarehouseTabForItem('yield_honey')).toBe('animal_products');
      expect(getWarehouseTabForItem('fish_pond_tra_harvest')).toBe('animal_products');
      expect(getWarehouseTabForItem('seed_strawberry')).toBe('seeds_stocks');
      expect(getWarehouseTabForItem('sapling_mango')).toBe('seeds_stocks');
      expect(getWarehouseTabForItem('sprinkler_gold')).toBe('supplies');

      expect(Object.keys(ALL_FARM_ITEM_META).length).toBeGreaterThanOrEqual(60);
      expect(getFarmItemMeta('crop_rice_harvest')?.name).toContain('Lúa');
      expect(getFarmItemMeta('artisan_lotus_elixir')?.sellPrice).toBe(580);
    });
  });

  describe('Tiệm Nông Nghiệp Bác Sáu, Contracts & Tiered Orders', () => {
    it('enforces shop buyable allowlist (banning raw produce buyback)', () => {
      const seenIds = new Set<string>();
      for (const item of BAC_SAU_SHOP_ITEMS) {
        expect(seenIds.has(item.id)).toBe(false);
        seenIds.add(item.id);
        expect(item.coinPrice).toBeGreaterThan(0);
        expect(isFarmShopBuyableItem(item.id)).toBe(true);
      }
      // Raw produce, orchard fruits, honey, fish harvests, and artisan goods cannot be bought in shop!
      expect(isFarmShopBuyableItem('crop_rice_harvest')).toBe(false);
      expect(isFarmShopBuyableItem('yield_egg')).toBe(false);
      expect(isFarmShopBuyableItem('fish_pond_tra_harvest')).toBe(false);
      expect(isFarmShopBuyableItem('artisan_cheese')).toBe(false);
      expect(isFarmShopBuyableItem('orchard_pomelo')).toBe(false);
    });

    it('retains legacy daily contracts and deterministically generates tiered daily orders', () => {
      expect(DAILY_MARKET_CONTRACTS).toHaveLength(6);
      expect(FARM_ORDER_TEMPLATES.length).toBeGreaterThanOrEqual(10);

      const ordersA = generateDailyFarmOrders('farm-123', '2026-12-05', 5);
      const ordersB = generateDailyFarmOrders('farm-123', '2026-12-05', 5);
      expect(ordersA).toHaveLength(3);
      expect(ordersA.map((o) => o.id)).toEqual(ordersB.map((o) => o.id));
      for (const o of ordersA) {
        expect(o.minFarmLevel).toBeLessThanOrEqual(5);
      }
    });
  });

  describe('Pure Simulation Calculations', () => {
    it('calculates crop growth, moisture 1.5x boost, fertilizer, and anti-exploit floor', () => {
      const rice = CROPS.crop_rice; // 180s base
      const now = 1_000_000;

      // Legacy boolean signature preserved
      expect(getCropGrowthStage(now - 20_000, rice, false, now)).toBe('seed');
      expect(getCropGrowthStage(now - 60_000, rice, false, now)).toBe('sprout');
      expect(getCropGrowthStage(now - 120_000, rice, false, now)).toBe('blooming');
      expect(getCropGrowthStage(now - 180_000, rice, false, now)).toBe('mature');
      expect(FERTILIZER_GROWTH_MULTIPLIER).toBe(0.5);
      expect(getCropGrowthStage(now - 90_000, rice, true, now)).toBe('mature');

      // Watered cozy-bonus 1.5x -> 180 / 1.5 = 120s
      expect(getEffectiveCropDurationSec(rice, { isMoist: true })).toBe(120);
      expect(getCropGrowthProgress(now - 120_000, rice, { isMoist: true }, now).stage).toBe('mature');

      // Stacked buffs respect 25% base duration floor (45s for rice)
      const minDur = getEffectiveCropDurationSec(rice, {
        fertilizerType: 'bio',
        isMoist: true,
        zoneSpeedBonusPct: 25,
        facilitySpeedBonusPct: 40,
        weatherSpeedMultiplier: 1.15,
      });
      expect(minDur).toBe(45);
    });

    it('rolls crop quality deterministically and computes mastery sell pricing safely', () => {
      expect(rollCropQuality(() => 0, { isMoist: false })).toBe('normal');
      expect(rollCropQuality(() => 0.001, { isMoist: true })).toBe('prismatic');
      expect(rollCropQuality(() => 0.05, { isMoist: true, fertilizerType: 'golden' })).toBe('prismatic');
      expect(rollCropQuality(() => 0.99, { isMoist: true })).toBe('normal');

      expect(calculateFarmSellPrice(100, 5, 'normal', 1)).toBe(500);
      expect(calculateFarmSellPrice(100, 5, 'gold', 1)).toBe(925);
      expect(calculateFarmSellPrice(100, 5, 'prismatic', 16)).toBe(1950); // 100 * 3.0 * 1.3 * 5
      expect(calculateFarmSellPrice(100, -3, 'normal', 1)).toBe(0);
    });

    it('computes weather buff, orchard progress, beehive synergy, and pond aerator tiers', () => {
      expect(getWeatherFarmBuff('rain').autoWatersOutdoor).toBe(true);
      expect(getWeatherFarmBuff('clear').autoWatersOutdoor).toBe(false);

      const now = 5_000_000;
      const mango = ORCHARD_TREES.tree_mango;
      expect(getOrchardTreeProgress(now - 900_000, null, mango, now).readyToHarvest).toBe(true);
      expect(getOrchardTreeProgress(now - 2_000_000, now - 300_000, mango, now).readyToHarvest).toBe(false);
      expect(getOrchardTreeProgress(now - 2_000_000, now - 600_000, mango, now).readyToHarvest).toBe(true);

      const hiveBase = getBeehiveProgress(now - 600_000, null, 0, now);
      expect(hiveBase.synergyActive).toBe(false);
      expect(hiveBase.outputItemId).toBe('yield_honey');
      expect(hiveBase.readyToHarvest).toBe(true);

      const hiveRoyal = getBeehiveProgress(now - 480_000, null, 2, now);
      expect(hiveRoyal.synergyActive).toBe(true);
      expect(hiveRoyal.outputItemId).toBe('yield_royal_honey');
      expect(hiveRoyal.readyToHarvest).toBe(true);

      const tra = POND_FISHES.tra;
      const w0 = calculatePondFishWeight(now - 450_000, tra, 0, now);
      const w1 = calculatePondFishWeight(now - 450_000, tra, 1, now);
      const w2 = calculatePondFishWeight(now - 450_000, tra, 2, now);
      expect(w0).toBe(2.3);
      expect(w1).toBeGreaterThan(w0);
      expect(w2).toBeGreaterThan(w1);
      expect(getPondFishStage(w0, tra)).toBe('adult');
    });

    it('evaluates moisture decay and composite plot state cleanly', () => {
      expect(SOIL_MOISTURE_DURATION_SEC).toBe(1800);
      const now = 2_000_000;
      expect(isPlotMoist(now - 900_000, now)).toBe(true);
      expect(isPlotMoist(now - 1_860_000, now)).toBe(false);
      expect(isPlotMoist(null, now)).toBe(false);

      expect(
        getPlotState(
          { isUnlocked: false, isTilled: false, wateredAt: null, cropId: null, plantedAt: null },
          now,
        ),
      ).toBe('locked');
      expect(
        getPlotState(
          {
            isUnlocked: true,
            isTilled: true,
            wateredAt: now - 10_000,
            cropId: 'crop_rice',
            plantedAt: now - 130_000,
          },
          now,
        ),
      ).toBe('mature');
    });
  });

  describe('Expanded 64×44 Farm Map, East Valley Portal & 56×40 Flower Valley Sub-Map', () => {
    it('verifies main farm & valley map dimensions and portal coordinates', () => {
      expect(FARM_COLS).toBe(64);
      expect(FARM_ROWS).toBe(44);
      expect(FARM_WIDTH).toBe(64 * TILE);
      expect(FARM_HEIGHT).toBe(44 * TILE);
      expect(FARM_SPAWN.x).toBeLessThan(FARM_WIDTH);
      expect(FARM_SPAWN.y).toBeLessThan(FARM_HEIGHT);
      expect(FARM_GATE_EXIT.x).toBeLessThan(FARM_WIDTH);
      expect(TOWN_FARM_PORTAL_SPAWN.x).toBe(2 * TILE);
      expect(TOWN_FARM_PORTAL_SPAWN.y).toBe(11 * TILE);
      expect(FARM_GATE_PORTAL).toBeDefined();
      expect(FARM_VALLEY_PORTAL).toBeDefined();
      expect(FARM_ZONES).toHaveLength(17);
      expect(FARM_BLOCKERS.length).toBeGreaterThan(0);
      expect(FARM_MAP.cols).toBe(64);
      expect(FARM_MAP.rows).toBe(44);
      expect(FARM_MAP.plotTotal).toBe(60);
      expect(Object.keys(FARM_POIS).length).toBe(15);

      expect(FARM_VALLEY_COLS).toBe(56);
      expect(FARM_VALLEY_ROWS).toBe(40);
      expect(FARM_VALLEY_ZONES).toHaveLength(8);
      expect(FARM_VALLEY_BOAT_BERTHS).toHaveLength(3);
      expect(FARM_VALLEY_MAP.plotTotal).toBe(16);
    });

    it('preserves town map farm_gate zone and paved path connecting to it', () => {
      const farmGateZone = ZONES.find((z) => z.id === 'farm_gate');
      expect(farmGateZone).toBeDefined();
      expect(farmGateZone?.rect.x).toBe(0);
      expect(farmGateZone?.rect.y).toBe(10 * TILE);

      const pathAtGate = PATHS.find((p) => p.x === 0 && p.y === 10 * TILE);
      expect(pathAtGate).toBeDefined();
    });
  });

  describe('Farm 3.0 Drivable Tractor, Helpers & Floating Market Wharf', () => {
    it('validates tractor sweep geometry exhaustively across all 76 plots × 3 tiers and blocks exploits', () => {
      expect(Object.keys(TRACTOR_TIERS)).toHaveLength(3);
      for (const tier of [1, 2, 3] as const) {
        for (let plotIdx = 0; plotIdx < TOTAL_FARM_PLOTS; plotIdx++) {
          const targets = getTractorSweepTargetPlots(tier, plotIdx);
          expect(targets.length).toBeGreaterThan(0);
          expect(targets).toContain(plotIdx);
          const check = validateTractorSweepPlots(tier, targets);
          expect(check.ok, `tier=${tier} anchor=${plotIdx} failed`).toBe(true);
        }
      }

      // Reject locked tractor, empty, cross-bed, Lv1 cross-row, over-tier count, out-of-bounds
      expect(validateTractorSweepPlots(0, [0, 1]).ok).toBe(false);
      expect(validateTractorSweepPlots(1, []).ok).toBe(false);
      expect(validateTractorSweepPlots(1, [0, 4]).ok).toBe(false); // cross-row on Lv1
      expect(validateTractorSweepPlots(1, [0, 1, 2, 3, 4]).ok).toBe(false); // >4 on Lv1
      expect(validateTractorSweepPlots(2, [0, 12]).ok).toBe(false); // cross-bed
      expect(validateTractorSweepPlots(3, [59, 60]).ok).toBe(false); // cross-map (main -> valley)
      expect(validateTractorSweepPlots(3, [76]).ok).toBe(false); // out-of-bounds
      expect(validateTractorSweepPlots(2, [60, 61, 62, 63, 64, 65, 66, 67]).ok).toBe(true); // full Valley Terrace!
      expect(validateTractorSweepPlots(3, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]).ok).toBe(true); // full Main Bed!
    });

    it('defines 5 Farm Helpers & AI Scarecrow with anti-exploit catch-up math', () => {
      expect(FARM_HELPER_IDS).toHaveLength(5);
      for (const id of FARM_HELPER_IDS) {
        const def = FARM_HELPERS[id as FarmHelperId];
        expect(def.hireCostCoin).toBeGreaterThan(0);
        expect(def.tiers[1].cycleIntervalSec).toBeGreaterThan(def.tiers[2].cycleIntervalSec);
        expect(def.tiers[2].cycleIntervalSec).toBeGreaterThan(def.tiers[3].cycleIntervalSec);
        expect(def.tiers[3].actionsPerCycle).toBeGreaterThan(def.tiers[1].actionsPerCycle);
      }

      const now = 1_750_000_000_000;
      const normal = calculateHelperCatchUpPlan({
        helperId: 'helper_waterer',
        tier: 1,
        isActive: true,
        energy: 100,
        contractExpiresAtMs: now + 3600_000,
        lastRunAtMs: now - 600_000,
        nowMs: now,
      });
      expect(normal.rawCycles).toBe(3);
      expect(normal.executableCycles).toBe(3);
      expect(normal.nextLastRunAtMs).toBe(now - 600_000 + 3 * 180_000);

      const huge = calculateHelperCatchUpPlan({
        helperId: 'helper_waterer',
        tier: 1,
        isActive: true,
        energy: 200,
        contractExpiresAtMs: now + 86_400_000,
        lastRunAtMs: now - 100 * 180_000,
        nowMs: now,
      });
      expect(huge.rawCycles).toBe(100);
      expect(huge.executableCycles).toBe(MAX_CATCHUP_CYCLES_PER_HELPER);
      expect(huge.nextLastRunAtMs).toBe(now);

      const future = calculateHelperCatchUpPlan({
        helperId: 'helper_harvester',
        tier: 2,
        isActive: true,
        energy: 100,
        contractExpiresAtMs: now + 3600_000,
        lastRunAtMs: now + 60_000,
        nowMs: now,
      });
      expect(future.executableCycles).toBe(0);

      const expired = calculateHelperCatchUpPlan({
        helperId: 'helper_waterer',
        tier: 1,
        isActive: true,
        energy: 100,
        contractExpiresAtMs: now - 3600_000,
        lastRunAtMs: now - 3600_000,
        nowMs: now,
      });
      expect(expired.expired).toBe(true);
      expect(expired.executableCycles).toBe(0);

      expect(
        getActiveScarecrowQualityBonusPct(
          [
            {
              helperId: 'ai_scarecrow',
              tier: 3,
              isActive: true,
              energy: 50,
              contractExpiresAt: new Date(now + 60_000).toISOString(),
            },
          ],
          now,
        ),
      ).toBe(15);
      expect(
        getActiveScarecrowQualityBonusPct(
          [
            {
              helperId: 'ai_scarecrow',
              tier: 3,
              isActive: true,
              energy: 0,
              contractExpiresAt: new Date(now + 60_000).toISOString(),
            },
          ],
          now,
        ),
      ).toBe(0);
    });

    it('rotates Floating Market boats deterministically (UTC+7 3h slots) and guarantees zero arbitrage', () => {
      const sampleDate = new Date('2026-12-07T04:30:00Z'); // 11:30 UTC+7 -> slot 3 (09:00..12:00)
      const win = getFloatingMarketSlotWindow(sampleDate);
      expect(win.dayKey).toBe('2026-12-07');
      expect(win.slotIndex).toBe(3);
      expect(win.slotKey).toBe('2026-12-07:s3');

      const schedA = getFloatingMarketSchedule(sampleDate);
      const schedB = getFloatingMarketSchedule(sampleDate);
      expect(schedA.boats).toHaveLength(3);
      expect(schedA.boats.map((b) => b.boatId)).toEqual(schedB.boats.map((b) => b.boatId));
      expect(schedA.upcomingBoats.length).toBeGreaterThan(0);

      const summary = getFloatingMarketSummary(sampleDate);
      expect(summary.boats).toHaveLength(3);
      expect(summary.maxSurgePct).toBeGreaterThanOrEqual(35);
      expect(summary.maxSurgePct).toBeLessThanOrEqual(FLOATING_MARKET_MAX_SURGE_PCT);

      for (const boat of Object.values(FLOATING_MARKET_BOATS)) {
        for (const itemId of boat.surgePoolItemIds) {
          expect(isFarmProduceItem(itemId), `${boat.id} surge item ${itemId} must be produce`).toBe(true);
          expect(
            isFarmShopBuyableItem(itemId),
            `${boat.id} surge item ${itemId} must NOT be shop-buyable`,
          ).toBe(false);
        }
        for (const sup of boat.supplies) {
          const meta = getFarmItemMeta(sup.itemId);
          expect(meta, `Missing item meta for market supply ${sup.itemId}`).not.toBeNull();
          expect(meta!.sellPrice).toBeLessThan(sup.coinPrice);
        }
        for (const tpl of boat.shipmentTemplates) {
          let rawBase = 0;
          for (const req of tpl.items) {
            const meta = getFarmItemMeta(req.itemId);
            expect(meta, `Missing meta for shipment req ${req.itemId}`).not.toBeNull();
            rawBase += meta!.sellPrice * req.quantity;
          }
          expect(tpl.rewardCoin).toBeGreaterThan(rawBase);
        }
      }

      expect(calculateFloatingMarketSellPrice(100, 10, 'normal', 1, 50)).toBe(1500);
      expect(calculateFloatingMarketSellPrice(100, 10, 'normal', 1, 999)).toBe(1650);
      expect(calculateFloatingMarketSellPrice(100, -5, 'gold', 5, 50)).toBe(0);
    });

    it('guarantees monotonic accumulated crop growth (watering/rain stops never regress progress)', () => {
      const rice = CROPS.crop_rice; // 180s base
      const plantedAt = 1_000_000;
      // Grow dry for 60s -> 60 base-sec accumulated (33%)
      const tWater = plantedAt + 60_000;
      const accAtWater = getCropAccumulatedBaseSec(plantedAt, rice, { isMoist: false }, tWater);
      expect(accAtWater).toBeCloseTo(60, 1);

      // Immediately after watering: NO sudden retroactive jump!
      const progRightAfterWater = getCropGrowthProgress(
        plantedAt,
        rice,
        { isMoist: true, accumulatedSec: accAtWater, growthUpdatedAtMs: tWater },
        tWater,
      );
      expect(progRightAfterWater.progressPct).toBe(33);

      // Grow wet (1.5x) for 60s -> +90 base-sec => 150/180 (83%)
      const tDry = tWater + 60_000;
      const accAtDry = getCropAccumulatedBaseSec(
        plantedAt,
        rice,
        { isMoist: true, accumulatedSec: accAtWater, growthUpdatedAtMs: tWater },
        tDry,
      );
      expect(accAtDry).toBeCloseTo(150, 1);

      // Rain/moisture ends: progress NEVER regresses below 83%!
      const progAfterDry = getCropGrowthProgress(
        plantedAt,
        rice,
        { isMoist: false, accumulatedSec: accAtDry, growthUpdatedAtMs: tDry },
        tDry + 10_000,
      );
      expect(progAfterDry.progressPct).toBeGreaterThanOrEqual(88);
    });

    it('enforces Farm Overhaul balance invariants (watering tank, reputation perks, no trap shop items, tractor >= scythe)', () => {
      // Watering can tank capacities across Lv1..4
      expect(getWateringCanMaxCharges(1)).toBe(24);
      expect(getWateringCanMaxCharges(2)).toBe(48);
      expect(getWateringCanMaxCharges(3)).toBe(80);
      expect(getWateringCanMaxCharges(4)).toBe(120);

      // Reputation perks scale monotonically (0 -> 5 -> 10 -> 15% discount; 0 -> 1 -> 2 -> 3 free rerolls)
      expect(getFarmReputationPerk(0)).toMatchObject({
        tier: 0,
        shopDiscountPct: 0,
        freeDailyOrderRerolls: 0,
      });
      expect(getFarmReputationPerk(200)).toMatchObject({
        tier: 1,
        shopDiscountPct: 5,
        freeDailyOrderRerolls: 1,
      });
      expect(getFarmReputationPerk(600)).toMatchObject({
        tier: 2,
        shopDiscountPct: 10,
        freeDailyOrderRerolls: 2,
      });
      expect(getFarmReputationPerk(1500)).toMatchObject({
        tier: 3,
        shopDiscountPct: 15,
        freeDailyOrderRerolls: 3,
      });

      // Legacy tool_hoe / tool_watering_can shop traps are removed from Bác Sáu catalog
      expect(BAC_SAU_SHOP_ITEMS.some((i) => i.id === 'tool_hoe' || i.id === 'tool_watering_can')).toBe(false);

      // Tractor Lv3 double-harvest bonus never falls behind Scythe Lv4
      const scytheLv4Bonus = FARM_TOOL_TIERS.scythe[3]!.doubleHarvestChance ?? 0;
      expect(TRACTOR_TIERS[3].doubleHarvestChance).toBeGreaterThanOrEqual(scytheLv4Bonus);

      // 5-step onboarding tutorial & Lv3 Valley gate
      expect(FARM_TUTORIAL_STEPS).toHaveLength(5);
      expect(FARM_VALLEY_REQUIRED_LEVEL).toBe(3);
    });
  });
});
