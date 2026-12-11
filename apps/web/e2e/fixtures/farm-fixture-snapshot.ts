import {
  FARM_PLOT_BEDS,
  FARM_VALLEY_PLOT_BEDS,
  getFloatingMarketSummary,
  type AnimalType,
  type CropId,
  type FarmSnapshot,
  type OrchardTreeSpecies,
} from '@cozy/game-data';

const SAMPLE_MAIN_CROPS: readonly CropId[] = [
  'crop_rice',
  'crop_carrot',
  'crop_corn',
  'crop_watermelon',
  'crop_tomato',
  'crop_chili',
  'crop_sunflower',
  'crop_strawberry',
  'crop_golden_lotus',
];

const SAMPLE_VALLEY_CROPS: readonly CropId[] = [
  'crop_jasmine',
  'crop_lavender',
  'crop_velvet_rose',
  'crop_oolong_tea',
  'crop_robusta_coffee',
];

const SHOWCASE_ANIMALS: readonly {
  type: AnimalType;
  facility: FarmSnapshot['animals'][number]['facility'];
  name: string;
}[] = [
  { type: 'chicken', facility: 'poultry_coop', name: 'Gà Mái Mơ 1' },
  { type: 'chicken', facility: 'poultry_coop', name: 'Gà Mái Mơ 2' },
  { type: 'duck', facility: 'poultry_coop', name: 'Vịt Đồng 1' },
  { type: 'duck', facility: 'poultry_coop', name: 'Vịt Đồng 2' },
  { type: 'duck', facility: 'poultry_coop', name: 'Vịt Đồng 3' },
  { type: 'cow', facility: 'cattle_pasture', name: 'Bò Sữa Mộc Châu 1' },
  { type: 'cow', facility: 'cattle_pasture', name: 'Bò Sữa Mộc Châu 2' },
  { type: 'pig', facility: 'pig_pen', name: 'Heo Hồng 1' },
  { type: 'pig', facility: 'pig_pen', name: 'Heo Hồng 2' },
  { type: 'goat', facility: 'goat_pen', name: 'Dê Núi 1' },
  { type: 'goat', facility: 'goat_pen', name: 'Dê Núi 2' },
  { type: 'sheep', facility: 'goat_pen', name: 'Cừu Bông 1' },
  { type: 'sheep', facility: 'goat_pen', name: 'Cừu Bông 2' },
];

const ORCHARD_SPECIES: readonly OrchardTreeSpecies[] = [
  'tree_mango',
  'tree_orange',
  'tree_pomelo',
  'tree_durian',
  'tree_mango',
  'tree_orange',
];

export function createFarmPreviewSnapshot(): FarmSnapshot {
  const nowIso = new Date().toISOString();
  const futureIso = new Date(Date.now() + 24 * 3600_000).toISOString();
  const plantedIso = new Date(Date.now() - 180_000).toISOString();

  const allBeds = [...FARM_PLOT_BEDS, ...FARM_VALLEY_PLOT_BEDS];
  const plots: FarmSnapshot['plots'] = [];

  for (const bed of allBeds) {
    const isValley = bed.id.startsWith('valley_');
    for (let i = 0; i < bed.count; i++) {
      const plotIndex = bed.startIndex + i;
      const cropPool =
        bed.id === 'greenhouse'
          ? (['crop_golden_lotus', 'crop_strawberry'] as const)
          : isValley
            ? SAMPLE_VALLEY_CROPS
            : SAMPLE_MAIN_CROPS;
      const cropId = cropPool[plotIndex % cropPool.length]!;
      const stageCycle = ['seed', 'sprout', 'blooming', 'mature'] as const;
      const growthStage = i % 5 === 4 ? 'mature' : stageCycle[(plotIndex + i) % stageCycle.length]!;
      plots.push({
        plotIndex,
        zoneId: bed.id,
        isUnlocked: true,
        unlockPrice: 0,
        isTilled: true,
        wateredAt: nowIso,
        isMoist: true,
        cropId,
        plantedAt: plantedIso,
        isFertilized: i % 3 === 0,
        fertilizerType: i % 3 === 0 ? 'golden' : null,
        sprinklerTier: i === 5 ? 2 : i === 1 ? 1 : 0,
        growthStage,
        state: growthStage === 'mature' ? 'mature' : 'growing',
        progressPct: growthStage === 'mature' ? 100 : 65,
        readyAt: nowIso,
        cropQuality: growthStage === 'mature' ? 'gold' : 'normal',
      });
    }
  }

  return {
    isOwner: true,
    serverTime: nowIso,
    discoveredItems: ['crop_rice_harvest', 'crop_carrot_harvest', 'yield_egg'],
    farm: {
      id: 'preview-farm',
      ownerId: 'preview-owner',
      ownerName: 'Nông Dân Biên Hòa',
      isPublic: true,
      hasPassword: false,
      accessVersion: 1,
      warehouseCapacity: 300,
      level: 8,
      xp: 8400,
      currentLevelXp: 400,
      xpToNext: 1200,
      title: 'Nghệ Nhân Nông Sản',
      sellBonusPct: 14,
      reputation: 720,
      reputationTier: 2,
      reputationLabel: 'Nghệ Nhân Nông Sản',
      shopDiscountPct: 10,
      freeOrderRerollsRemaining: 2,
      tutorialStep: 5,
      tutorialClaimedSteps: [1, 2, 3, 4, 5],
      wateringCanCharges: 80,
      wateringCanMaxCharges: 80,
      valleyUnlocked: true,
      tools: { hoe: 3, watering_can: 3, scythe: 3 },
      facilities: { silo: 4, coop: 2, barn: 2, greenhouse: 2, artisan_mill: 2, aerator: 2 },
      unlockedZones: [
        'homestead',
        'field_starter',
        'field_meadow',
        'orchard_grove',
        'field_river',
        'greenhouse',
        'field_terrace',
        'valley_flower_terrace',
        'valley_highland_terrace',
      ],
    },
    plots,
    animals: SHOWCASE_ANIMALS.map((a, idx) => ({
      id: `preview-animal-${idx}`,
      animalType: a.type,
      facility: a.facility,
      name: a.name,
      fedAt: nowIso,
      pettedAt: nowIso,
      happiness: 95,
      affectionXp: 120,
      lastYieldAt: null,
      isHungry: false,
      canPet: idx % 3 === 0,
      yieldReady: idx % 2 === 0,
      nextYieldAt: nowIso,
    })),
    pondFishes: [
      {
        id: 'preview-fish-1',
        species: 'tra',
        stockedAt: plantedIso,
        fedAt: nowIso,
        currentWeightKg: 2.1,
        growthStage: 'adult',
        progressPct: 100,
        readyToHarvest: true,
        estimatedValueCoin: 260,
      },
    ],
    orchard: ORCHARD_SPECIES.map((species, slotIndex) => ({
      slotIndex,
      species,
      plantedAt: plantedIso,
      lastHarvestAt: null,
      stage: slotIndex % 2 === 0 ? 'fruiting' : 'blossoming',
      progressPct: slotIndex % 2 === 0 ? 100 : 75,
      readyToHarvest: slotIndex % 2 === 0,
      nextHarvestAt: nowIso,
    })),
    beehives: [0, 1, 2, 3].map((slotIndex) => ({
      slotIndex,
      installed: true,
      installedAt: plantedIso,
      lastHarvestAt: null,
      synergyActive: true,
      outputItemId: 'yield_royal_honey',
      progressPct: 100,
      readyToHarvest: true,
      nextHarvestAt: nowIso,
    })),
    artisanJobs: [],
    orders: [],
    warehouse: {
      used: 42,
      capacity: 300,
      nextUpgradeCost: 4500,
      nextUpgradeCapacity: 400,
      items: [
        { itemId: 'seed_rice', category: 'seed', quality: 'normal', quantity: 20 },
        { itemId: 'seed_jasmine', category: 'seed', quality: 'normal', quantity: 12 },
        { itemId: 'feed_grain', category: 'supply', quality: 'normal', quantity: 10 },
      ],
    },
    todayContracts: [],
    completedContracts: [],
    weatherBuff: {
      condition: 'clear',
      autoWatersOutdoor: false,
      growthSpeedMultiplier: 1.05,
      label: 'Nắng Đẹp Phù Sa (+5%)',
      description: 'Trời quang nắng ấm giúp cây trồng quang hợp +5% nhanh hơn.',
    },
    dailyCoopFameRemaining: 150,
    tractor: {
      tier: 2,
      fuel: 140,
      maxFuel: 180,
      lastSweepAt: null,
      totalSweeps: 12,
      cooldownMs: 1400,
      driveSpeedPx: 260,
      maxSweepPlots: 8,
    },
    helpers: [
      {
        helperId: 'helper_waterer',
        tier: 2,
        isActive: true,
        isExpired: false,
        energy: 92,
        maxEnergy: 120,
        assignedScope: 'all',
        replantSeedId: null,
        hiredAt: plantedIso,
        contractExpiresAt: futureIso,
        lastRunAt: nowIso,
        tasksCompleted: 48,
      },
      {
        helperId: 'helper_harvester',
        tier: 3,
        isActive: true,
        isExpired: false,
        energy: 110,
        maxEnergy: 140,
        assignedScope: 'all',
        replantSeedId: 'seed_jasmine',
        hiredAt: plantedIso,
        contractExpiresAt: futureIso,
        lastRunAt: nowIso,
        tasksCompleted: 64,
      },
      {
        helperId: 'helper_botanist',
        tier: 2,
        isActive: true,
        isExpired: false,
        energy: 88,
        maxEnergy: 120,
        assignedScope: 'valley',
        replantSeedId: null,
        hiredAt: plantedIso,
        contractExpiresAt: futureIso,
        lastRunAt: nowIso,
        tasksCompleted: 32,
      },
      {
        helperId: 'ai_scarecrow',
        tier: 3,
        isActive: true,
        isExpired: false,
        energy: 140,
        maxEnergy: 160,
        assignedScope: 'all',
        replantSeedId: null,
        hiredAt: plantedIso,
        contractExpiresAt: futureIso,
        lastRunAt: nowIso,
        tasksCompleted: 90,
      },
    ],
    helperLogs: [],
    pendingHelperCycles: 0,
    floatingMarket: getFloatingMarketSummary(new Date()),
    offlineReport: null,
  };
}
