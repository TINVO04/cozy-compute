import { describe, expect, it } from 'vitest';
import { clampInput, isWalkable, stepMovement, PLAYER_SPEED, PLAYER_RADIUS } from './movement.js';
import { FISH, DEFAULT_ACTIVITY_CONFIG, SHADOW_TIER_CONFIG, SHADOW_TIER_IDS } from './activities.js';
import { ITEM_SEEDS, STARTER_ITEMS, FISHING_RODS, BOATS, RARITY_ORDER } from './items.js';
import { MAP_WIDTH, MAP_HEIGHT, BLOCKERS, SPAWN, zoneAt, pointInRect, ZONES } from './map.js';

describe('game-data movement', () => {
  it('clamps movement inputs correctly', () => {
    expect(clampInput({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
    expect(clampInput({ x: 10, y: -5 })).toEqual({ x: 1, y: -1 });
    expect(clampInput({ x: -0.8, y: 0.9 })).toEqual({ x: -1, y: 1 });
    expect(clampInput({ x: Number.NaN, y: Number.POSITIVE_INFINITY })).toEqual({ x: 0, y: 0 });
  });

  it('keeps stationary position when input is zero', () => {
    const start = { x: 100, y: 100 };
    const next = stepMovement(start, { x: 0, y: 0 }, 0.05);
    expect(next).toEqual(start);
  });

  it('moves diagonally normalized at expected speed', () => {
    const start = { x: 500, y: 500 };
    const dt = 0.1;
    const next = stepMovement(start, { x: 1, y: 1 }, dt, { blockers: [] });
    const expectedDist = PLAYER_SPEED * dt;
    const actualDist = Math.hypot(next.x - start.x, next.y - start.y);
    expect(actualDist).toBeCloseTo(expectedDist, 2);
  });

  it('prevents walking outside map boundaries', () => {
    const nearRightEdge = { x: MAP_WIDTH - 2, y: 200 };
    const next = stepMovement(nearRightEdge, { x: 1, y: 0 }, 1, { blockers: [] });
    expect(next.x).toBeLessThanOrEqual(MAP_WIDTH - PLAYER_RADIUS);

    const nearLeftEdge = { x: 2, y: 200 };
    const nextLeft = stepMovement(nearLeftEdge, { x: -1, y: 0 }, 1, { blockers: [] });
    expect(nextLeft.x).toBeGreaterThanOrEqual(PLAYER_RADIUS);

    const nearBottom = { x: 200, y: MAP_HEIGHT - 2 };
    const nextBottom = stepMovement(nearBottom, { x: 0, y: 1 }, 1, { blockers: [] });
    expect(nextBottom.y).toBeLessThanOrEqual(MAP_HEIGHT - 4);
  });

  it('slides along blockers when moving obliquely', () => {
    const blocker = { x: 100, y: 100, w: 50, h: 50 };
    // Position just to the left of the blocker
    const start = { x: 100 - PLAYER_RADIUS - 1, y: 120 };
    // Try to move right and down
    const next = stepMovement(start, { x: 1, y: 1 }, 0.05, { blockers: [blocker] });
    // x movement is blocked by blocker, but y movement can slide down
    expect(next.x).toBe(start.x);
    expect(next.y).toBeGreaterThan(start.y);
  });

  it('verifies spawn point is walkable', () => {
    expect(isWalkable(SPAWN.x, SPAWN.y, BLOCKERS)).toBe(true);
  });

  it('detects zones correctly', () => {
    for (const z of ZONES) {
      const midX = z.rect.x + z.rect.w / 2;
      const midY = z.rect.y + z.rect.h / 2;
      expect(pointInRect(midX, midY, z.rect)).toBe(true);
      expect(zoneAt(midX, midY)).toBe(z.id);
    }
  });
});

describe('game-data activities', () => {
  it('adds distinct higher-tier variants and pinnacle divine/eternal species with valid size ranges', () => {
    const ids = new Set(FISH.map((f) => f.id));
    expect(ids.size).toBe(FISH.length);
    expect(FISH.length).toBe(113);
    for (const rarity of ['defiant', 'sovereign'] as const) {
      const variants = FISH.filter((f) => f.rarity === rarity);
      expect(variants).toHaveLength(9);
      for (const fish of variants) {
        expect(ids.has(fish.variantOf!)).toBe(true);
        expect(fish.variantOf).not.toBe(fish.id);
        expect(fish.maxSizeCm).toBeGreaterThan(fish.minSizeCm);
        expect(fish.weight).toBeLessThan(1);
      }
    }
    for (const rarity of ['divine', 'eternal'] as const) {
      const gods = FISH.filter((f) => f.rarity === rarity);
      expect(gods).toHaveLength(10);
      for (const fish of gods) {
        expect(fish.maxSizeCm).toBeGreaterThan(fish.minSizeCm);
        expect(fish.weight).toBeGreaterThan(0);
        expect(fish.weight).toBeLessThan(0.045);
      }
    }
  });
  it('contains correctly configured fish species with positive rewards', () => {
    expect(FISH.length).toBeGreaterThanOrEqual(5);
    for (const fish of FISH) {
      expect(fish.id).toBeTruthy();
      expect(fish.weight).toBeGreaterThan(0);
      expect(fish.coin).toBeGreaterThan(0);
      expect(fish.fame).toBeGreaterThanOrEqual(0);
      expect(RARITY_ORDER).toContain(fish.rarity);
    }
  });

  it('has consistent activity defaults and soft caps', () => {
    expect(DEFAULT_ACTIVITY_CONFIG.fishing.dailySoftCap).toBeGreaterThan(0);
    expect(DEFAULT_ACTIVITY_CONFIG.delivery.baseCoin).toBeGreaterThan(0);
    expect(DEFAULT_ACTIVITY_CONFIG.cafe.steps).toBeGreaterThan(1);
    expect(DEFAULT_ACTIVITY_CONFIG.event_duck.placementCoin.length).toBe(3);
  });
});

import {
  autoSolveTensionPlan,
  computePowerCastTarget,
  createTensionFightPlan,
  simulateTensionFight,
} from './fishing.js';

describe('game-data items catalog', () => {
  it('has unique item ids across all item seeds', () => {
    const allIds = new Set<string>();
    for (const item of ITEM_SEEDS) {
      expect(allIds.has(item.id)).toBe(false);
      allIds.add(item.id);
      expect(item.coinPrice).toBeGreaterThan(0);
      expect(item.name.length).toBeGreaterThan(0);
      expect(['clothing', 'furniture', 'rod', 'boat', 'vehicle', 'sword']).toContain(item.type);
    }
  });

  it('starter items all exist in ITEM_SEEDS', () => {
    const seedIds = new Set(ITEM_SEEDS.map((s) => s.id));
    for (const starter of STARTER_ITEMS) {
      expect(seedIds.has(starter.itemId)).toBe(true);
      expect(starter.quantity).toBeGreaterThan(0);
    }
  });

  it('configures boats and speeds correctly', () => {
    const boats = Object.values(BOATS);
    expect(boats.length).toBeGreaterThanOrEqual(4);
    for (const boat of boats) {
      expect(boat.id).toMatch(/^boat_/);
      expect(boat.coinPrice).toBeGreaterThan(0);
      expect(boat.speed).toBeGreaterThan(100);
      expect(['shallows', 'coastal', 'open_sea', 'abyss']).toContain(boat.seaZoneAccess);
    }
  });

  it('configures fishing rods and all 8 shadow tiers correctly', () => {
    const rods = Object.values(FISHING_RODS);
    expect(rods).toHaveLength(8);
    for (const rod of rods) {
      expect(rod.id).toMatch(/^rod_/);
      expect(rod.coinPrice).toBeGreaterThanOrEqual(0);
      expect(rod.shadowBonus).toBeGreaterThanOrEqual(0);
      expect(rod.reactionBonusMs).toBeGreaterThanOrEqual(0);
      expect(rod.biteSpeedBonus).toBeGreaterThanOrEqual(0);
      expect(rod.castRangePx).toBeGreaterThanOrEqual(90);
      expect(rod.tensionPower).toBeGreaterThan(0);
    }

    for (const tier of SHADOW_TIER_IDS) {
      const cfg = SHADOW_TIER_CONFIG[tier];
      expect(cfg).toBeDefined();
      expect(cfg.lengthPx).toBeGreaterThan(0);
      expect(cfg.widthPx).toBeGreaterThan(0);
      expect(cfg.swimSpeed).toBeGreaterThan(0);
    }
    expect(SHADOW_TIER_CONFIG[6].hasCrown).toBe(true);
    expect(SHADOW_TIER_CONFIG[7].hasDivineHalo).toBe(true);
    expect(SHADOW_TIER_CONFIG[8].hasEternalRings).toBe(true);
  });

  it('validates deterministic Tension Bar fights and Power Cast water bounds', () => {
    const eternalFish = FISH.find((f) => f.id === 'behemoth_eternal_leviathan')!;
    const cosmosRod = FISHING_RODS['rod_eternal_cosmos']!;
    const twigRod = FISHING_RODS['rod_twig']!;

    const planGoodRod = createTensionFightPlan({ seed: 4242, fish: eternalFish, rod: cosmosRod });
    expect(planGoodRod.requiresMinigame).toBe(true);
    expect(planGoodRod.isUnderpoweredRod).toBe(false);
    const solved = autoSolveTensionPlan(planGoodRod);
    const winResult = simulateTensionFight(planGoodRod, solved);
    expect(winResult.outcome).toBe('caught');
    expect(winResult.peakTension).toBeLessThan(100);

    // Blindly holding Space forever with a twig rod against an Eternal Behemoth snaps the line!
    const planWeakRod = createTensionFightPlan({ seed: 4242, fish: eternalFish, rod: twigRod });
    expect(planWeakRod.isUnderpoweredRod).toBe(true);
    const snapResult = simulateTensionFight(planWeakRod, {
      holdIntervals: [{ startMs: 0, endMs: 15000 }],
      durationMs: 15000,
    });
    expect(snapResult.outcome).toBe('line_snapped');

    // Power Cast stays strictly inside Town Pond water bounds
    const castTarget = computePowerCastTarget({
      isOcean: false,
      selfX: 1220,
      selfY: 820,
      powerRatio: 1,
      maxRangePx: 260,
    });
    expect(castTarget.distancePx).toBeGreaterThan(50);

    // Ocean casts clear boat bows cleanly even on quick-cast (powerRatio = 0) in open river water
    const trawlerQuick = computePowerCastTarget({
      isOcean: true,
      selfX: 800,
      selfY: 720,
      powerRatio: 0,
      maxRangePx: twigRod.castRangePx,
      boatId: 'boat_trawler',
    });
    expect(trawlerQuick.distancePx).toBeGreaterThanOrEqual(148);
    expect(Math.abs(trawlerQuick.waterX - 800)).toBeGreaterThan(135);

    const trawlerMax = computePowerCastTarget({
      isOcean: true,
      selfX: 800,
      selfY: 720,
      powerRatio: 1,
      maxRangePx: cosmosRod.castRangePx,
      boatId: 'boat_trawler',
    });
    expect(trawlerMax.distancePx).toBeGreaterThan(trawlerQuick.distancePx);

    const cutterQuick = computePowerCastTarget({
      isOcean: true,
      selfX: 800,
      selfY: 720,
      powerRatio: 0,
      maxRangePx: twigRod.castRangePx,
      boatId: 'boat_cutter',
    });
    expect(cutterQuick.distancePx).toBeGreaterThanOrEqual(108);
    expect(cutterQuick.distancePx).toBeLessThan(trawlerQuick.distancePx);

    // Near Cầu Hóa An bridge pillar, ocean cast still avoids the pillar blocker cleanly
    const nearPillar = computePowerCastTarget({
      isOcean: true,
      selfX: 720,
      selfY: 560,
      powerRatio: 0,
      maxRangePx: twigRod.castRangePx,
      boatId: 'boat_cutter',
    });
    expect(nearPillar.distancePx).toBeGreaterThanOrEqual(90);
  });
});
