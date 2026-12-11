import { CROPS, getTractorSweepTargetPlots, type FarmPlotState } from '@cozy/game-data';
import { describe, expect, it, vi } from 'vitest';
import {
  computeCropRoi,
  filterEligibleTractorPlots,
  formatDurationVi,
  getAoEPlotIndices,
  getItemDisplay,
  isItemSellableProduce,
} from './farm-api';
import { fertilizerTypeFromItemId, getActiveFarmTool, useFarmUi } from './farm-store';
import { isFarmRoomKind, useUi } from './store';

function makeUnlockedPlots(count = 12): FarmPlotState[] {
  return Array.from({ length: count }, (_, plotIndex) => ({
    plotIndex,
    zoneId: 'field_starter',
    isUnlocked: true,
    unlockPrice: 0,
    isTilled: true,
    wateredAt: null,
    isMoist: false,
    cropId: null,
    plantedAt: null,
    isFertilized: false,
    fertilizerType: null,
    sprinklerTier: 0,
    growthStage: 'empty',
    state: 'tilled_dry',
    progressPct: 0,
    readyAt: null,
    cropQuality: null,
  }));
}

describe('farm-store & farm-api client logic', () => {
  it('computes tool modes and AoE counts across hotbar slots 1..9', () => {
    const baseState = {
      activeSlot: 0,
      pinnedSlots: { 4: 'seed_rice', 5: 'seed_carrot', 6: 'seed_tomato', 7: 'seed_sunflower' },
      activeFertilizerId: 'fertilizer_golden',
      snapshot: {
        farm: {
          tools: { hoe: 2 as const, watering_can: 3 as const, scythe: 4 as const },
        },
      } as ReturnType<typeof useFarmUi.getState>['snapshot'],
    };

    expect(getActiveFarmTool({ ...baseState, activeSlot: 0 }).tool).toBe('inspect');
    expect(getActiveFarmTool({ ...baseState, activeSlot: 1 })).toMatchObject({ tool: 'hoe', aoeCount: 3 });
    expect(getActiveFarmTool({ ...baseState, activeSlot: 2 })).toMatchObject({
      tool: 'watering_can',
      aoeCount: 6,
    });
    expect(getActiveFarmTool({ ...baseState, activeSlot: 3 })).toMatchObject({ tool: 'scythe', aoeCount: 9 });
    expect(getActiveFarmTool({ ...baseState, activeSlot: 4 })).toMatchObject({
      tool: 'seed',
      itemId: 'seed_rice',
    });
    expect(getActiveFarmTool({ ...baseState, activeSlot: 8 })).toMatchObject({
      tool: 'fertilizer',
      itemId: 'fertilizer_golden',
    });
    expect(fertilizerTypeFromItemId('fertilizer_worm')).toBe('worm');
    expect(fertilizerTypeFromItemId('fertilizer_golden')).toBe('golden');
    expect(fertilizerTypeFromItemId('fertilizer_bio')).toBe('bio');
  });

  it('computes intra-bed AoE plot indices safely without crossing bed boundaries', () => {
    const plots = makeUnlockedPlots(12); // 4x3 bed 0..11
    expect(getAoEPlotIndices(5, 1, plots)).toEqual([5]);
    expect(getAoEPlotIndices(5, 3, plots).sort((a, b) => a - b)).toEqual([4, 5, 6]);
    expect(getAoEPlotIndices(0, 3, plots).sort((a, b) => a - b)).toEqual([0, 1]);
    expect(getAoEPlotIndices(5, 9, plots).sort((a, b) => a - b)).toEqual([0, 1, 2, 4, 5, 6, 8, 9, 10]);
  });

  it('formats Vietnamese item names, durations, sellability, and ROI cleanly without raw ID leaks', () => {
    const rice = getItemDisplay('crop_rice_harvest');
    expect(rice.name).toBe(CROPS.crop_rice.name);
    expect(rice.sellPrice).toBe(CROPS.crop_rice.sellPrice);
    expect(isItemSellableProduce('crop_rice_harvest')).toBe(true);
    expect(isItemSellableProduce('artisan_cheese')).toBe(true);
    expect(isItemSellableProduce('seed_rice')).toBe(false);

    const roi = computeCropRoi(CROPS.crop_carrot);
    expect(roi.avgProfit).toBeGreaterThan(0);
    expect(roi.profitPerMin).toBeGreaterThan(0);

    expect(formatDurationVi(0)).toBe('Sẵn sàng');
    expect(formatDurationVi(45)).toBe('45g');
    expect(formatDurationVi(125)).toBe('2p 5g');
    expect(formatDurationVi(3660)).toBe('1h 1p');
  });

  it('delegates requestFarmInteract to registered handler or falls back cleanly for fixture mode', () => {
    useFarmUi.getState().registerInteractHandler(null);
    useUi.setState({ panel: null, activePlotIndex: null });

    useFarmUi.getState().requestFarmInteract({
      kind: 'plot',
      id: 7,
      label: 'Ô #8',
      worldX: 100,
      worldY: 100,
    });
    expect(useUi.getState().panel).toBe('farm-plot');
    expect(useUi.getState().activePlotIndex).toBe(7);

    useFarmUi.getState().requestFarmInteract({
      kind: 'poi',
      id: 'farm_artisan',
      poiId: 'farm_artisan',
      label: 'Xưởng',
      worldX: 200,
      worldY: 200,
    });
    expect(useUi.getState().panel).toBe('farm-artisan');

    const spy = vi.fn();
    useFarmUi.getState().registerInteractHandler(spy);
    useFarmUi
      .getState()
      .requestFarmInteract(
        { kind: 'poi', id: 'farm_shop', poiId: 'farm_shop', label: 'Tiệm', worldX: 0, worldY: 0 },
        { shiftKey: true },
      );
    expect(spy).toHaveBeenCalledTimes(1);
    useFarmUi.getState().registerInteractHandler(null);
  });

  it('recognizes both farm and farm_valley via isFarmRoomKind and routes Farm 3.0 fallback targets', () => {
    expect(isFarmRoomKind('farm')).toBe(true);
    expect(isFarmRoomKind('farm_valley')).toBe(true);
    expect(isFarmRoomKind('town')).toBe(false);

    useFarmUi.getState().registerInteractHandler(null);
    useUi.setState({ panel: null });

    useFarmUi.getState().requestFarmInteract({
      kind: 'tractor',
      id: 'tractor_depot',
      label: 'Máy Cày',
      worldX: 0,
      worldY: 0,
    });
    expect(useUi.getState().panel).toBe('farm-tractor');

    useFarmUi.getState().requestFarmInteract({
      kind: 'scarecrow',
      id: 'ai_scarecrow',
      label: 'Bù Nhìn AI',
      worldX: 0,
      worldY: 0,
    });
    expect(useUi.getState().panel).toBe('farm-helpers');

    useFarmUi.getState().requestFarmInteract({
      kind: 'boat',
      id: 'boat_huong_hoa',
      label: 'Ghe Hoa Thơm',
      worldX: 0,
      worldY: 0,
    });
    expect(useUi.getState().panel).toBe('farm-market');
    expect(useFarmUi.getState().activeMarketBoatId).toBe('boat_huong_hoa');
  });

  it('preserves tractor driving state & snapshot across resetTransientSubMapState', () => {
    const farmUi = useFarmUi.getState();
    farmUi.setActiveFarmMap('farm_valley');
    farmUi.setTractorDriving(true);
    farmUi.setTractorPreviewPlotIndices([60, 61, 62, 63]);
    farmUi.setHoveredPlotIndex(61);

    farmUi.resetTransientSubMapState();
    const after = useFarmUi.getState();
    expect(after.tractorDriving).toBe(true);
    expect(after.activeFarmMap).toBe('farm_valley');
    expect(after.hoveredPlotIndex).toBeNull();
    expect(after.tractorPreviewPlotIndices).toEqual([]);

    farmUi.resetFarmSession();
    expect(useFarmUi.getState().tractorDriving).toBe(false);
  });

  it('filters eligible tractor sweep plots accurately across modes and valleyOnly/greenhouseOnly rules', () => {
    const plots: FarmPlotState[] = [
      {
        plotIndex: 0,
        zoneId: 'field_starter',
        isUnlocked: true,
        unlockPrice: 0,
        isTilled: false,
        wateredAt: null,
        isMoist: false,
        cropId: null,
        plantedAt: null,
        isFertilized: false,
        fertilizerType: null,
        sprinklerTier: 0,
        growthStage: 'empty',
        state: 'untilled',
        progressPct: 0,
        readyAt: null,
        cropQuality: null,
      },
      {
        plotIndex: 1,
        zoneId: 'field_starter',
        isUnlocked: true,
        unlockPrice: 0,
        isTilled: true,
        wateredAt: null,
        isMoist: false,
        cropId: 'crop_rice',
        plantedAt: new Date(Date.now() - 600_000).toISOString(),
        isFertilized: false,
        fertilizerType: null,
        sprinklerTier: 0,
        growthStage: 'mature',
        state: 'mature',
        progressPct: 100,
        readyAt: null,
        cropQuality: 'gold',
      },
      {
        plotIndex: 2,
        zoneId: 'field_starter',
        isUnlocked: true,
        unlockPrice: 0,
        isTilled: true,
        wateredAt: null,
        isMoist: false,
        cropId: 'crop_carrot',
        plantedAt: new Date(Date.now() - 20_000).toISOString(),
        isFertilized: false,
        fertilizerType: null,
        sprinklerTier: 0,
        growthStage: 'seed',
        state: 'growing',
        progressPct: 15,
        readyAt: null,
        cropQuality: null,
      },
      {
        plotIndex: 3,
        zoneId: 'field_starter',
        isUnlocked: true,
        unlockPrice: 0,
        isTilled: true,
        wateredAt: null,
        isMoist: false,
        cropId: null,
        plantedAt: null,
        isFertilized: false,
        fertilizerType: null,
        sprinklerTier: 0,
        growthStage: 'empty',
        state: 'tilled_dry',
        progressPct: 0,
        readyAt: null,
        cropQuality: null,
      },
      {
        plotIndex: 60,
        zoneId: 'valley_flower_terrace',
        isUnlocked: true,
        unlockPrice: 0,
        isTilled: true,
        wateredAt: null,
        isMoist: false,
        cropId: null,
        plantedAt: null,
        isFertilized: false,
        fertilizerType: null,
        sprinklerTier: 0,
        growthStage: 'empty',
        state: 'tilled_dry',
        progressPct: 0,
        readyAt: null,
        cropQuality: null,
      },
      {
        plotIndex: 61,
        zoneId: 'valley_flower_terrace',
        isUnlocked: false,
        unlockPrice: 0,
        isTilled: false,
        wateredAt: null,
        isMoist: false,
        cropId: null,
        plantedAt: null,
        isFertilized: false,
        fertilizerType: null,
        sprinklerTier: 0,
        growthStage: 'empty',
        state: 'locked',
        progressPct: 0,
        readyAt: null,
        cropQuality: null,
      },
    ];

    expect(filterEligibleTractorPlots('till', [0, 1, 2, 3], plots)).toEqual([0]);
    // Water skips mature plot 1 and untilled plot 0, targeting dry growing/tilled plots 2 & 3
    expect(filterEligibleTractorPlots('water', [0, 1, 2, 3], plots)).toEqual([2, 3]);
    expect(filterEligibleTractorPlots('harvest', [0, 1, 2, 3], plots)).toEqual([1]);
    // Valley-only jasmine seed blocked on main farm plots 0/3, allowed on tilled unlocked valley plot 60 (not locked 61)
    expect(filterEligibleTractorPlots('plant', [0, 3, 60, 61], plots, 'seed_jasmine')).toEqual([60]);
    // Regular rice seed requires tilled soil (excludes untilled 0, includes tilled 3 & 60)
    expect(filterEligibleTractorPlots('plant', [0, 3, 60, 61], plots, 'seed_rice')).toEqual([3, 60]);
    // Lv2 tractor on valley bed covers full 8-plot terrace
    expect(getTractorSweepTargetPlots(2, 60, 'bed')).toEqual([60, 61, 62, 63, 64, 65, 66, 67]);
  });

  it('resolves Farm 3.0 valley produce vs supplies correctly for sellability and display', () => {
    expect(isItemSellableProduce('crop_jasmine_harvest')).toBe(true);
    expect(isItemSellableProduce('artisan_lavender_perfume')).toBe(true);
    expect(isItemSellableProduce('tractor_part')).toBe(false);
    expect(isItemSellableProduce('helper_contract_voucher')).toBe(false);
    expect(getItemDisplay('crop_velvet_rose_harvest').name).toBe(CROPS.crop_velvet_rose.name);
  });
});
