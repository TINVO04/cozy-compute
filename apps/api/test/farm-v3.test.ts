import { randomUUID } from 'node:crypto';
import {
  calculateFarmSellPrice,
  FARM_HELPERS,
  getFarmItemMeta,
  HELPER_SUPPLY_CONFIG,
  MAX_CATCHUP_CYCLES_PER_HELPER,
  MERCHANT_BOAT_IDS,
  TOTAL_FARM_PLOTS,
  TRACTOR_FUEL_CONFIG,
  TRACTOR_TIERS,
} from '@cozy/game-data';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, createHarness, makeEligible, register, type Harness } from './harness.js';

if (!process.env.TEST_DATABASE_URL) {
  process.env.TEST_DATABASE_URL = 'postgres://cozy:cozy_dev_password@127.0.0.1:55432/cozy_test';
}

let h: Harness;

beforeAll(async () => {
  h = await createHarness();
});

afterAll(async () => {
  await h?.close();
});

const post = (token: string, url: string, body?: unknown, key = randomUUID()) =>
  api(h, 'POST', url, { token, body, headers: { 'Idempotency-Key': key } });

async function setFarmLevel(userId: string, level: number) {
  await h.ctx.db.query('UPDATE farms SET farm_level = $2, farm_xp = $3 WHERE user_id = $1', [
    userId,
    level,
    level * 1500,
  ]);
}

async function seedWarehouse(
  userId: string,
  items: Array<{
    itemId: string;
    quantity: number;
    category?: string;
    quality?: 'normal' | 'silver' | 'gold' | 'prismatic';
  }>,
) {
  const farmRes = await h.ctx.db.query<{ id: string }>('SELECT id FROM farms WHERE user_id = $1', [userId]);
  const farmId = farmRes.rows[0]!.id;
  for (const item of items) {
    const q = item.quality ?? 'normal';
    const addSilver = q === 'silver' ? item.quantity : 0;
    const addGold = q === 'gold' ? item.quantity : 0;
    const addPrismatic = q === 'prismatic' ? item.quantity : 0;
    await h.ctx.db.query(
      `INSERT INTO farm_warehouse_items (farm_id, item_id, category, quantity, qty_silver, qty_gold, qty_prismatic)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (farm_id, item_id) DO UPDATE
         SET quantity = farm_warehouse_items.quantity + EXCLUDED.quantity,
             qty_silver = farm_warehouse_items.qty_silver + EXCLUDED.qty_silver,
             qty_gold = farm_warehouse_items.qty_gold + EXCLUDED.qty_gold,
             qty_prismatic = farm_warehouse_items.qty_prismatic + EXCLUDED.qty_prismatic`,
      [farmId, item.itemId, item.category ?? 'crop', item.quantity, addSilver, addGold, addPrismatic],
    );
  }
}

async function getCoinBalance(userId: string): Promise<number> {
  const r = await h.ctx.db.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [userId]);
  return Number(r.rows[0]?.coin ?? 0);
}

describe('Farm 3.0 Backend & Anti-Cheat Suite (Valley, Tractor, Helpers, Floating Market)', () => {
  it('provisions 76 plots (60 main + 16 valley), enforces valleyOnly crops, and unlocks valley terraces', async () => {
    const owner = await register(h);
    const guest = await register(h);
    await makeEligible(h, owner.id, 100_000);

    const me0 = await api(h, 'GET', '/api/farm/me', { token: owner.token });
    expect(me0.status).toBe(200);
    expect(me0.body.plots).toHaveLength(TOTAL_FARM_PLOTS);
    expect(me0.body.tractor.tier).toBe(0);
    expect(me0.body.helpers).toEqual([]);
    expect(me0.body.helperLogs).toEqual([]);
    expect(me0.body.pendingHelperCycles).toBe(0);
    expect(me0.body.floatingMarket.boats).toHaveLength(3);

    // Cannot unlock valley_flower_terrace at Lv1
    const lowLv = await post(owner.token, '/api/farm/zones/unlock', { zoneId: 'valley_flower_terrace' });
    expect(lowLv.status).toBe(400);

    // Raise to Lv5 -> unlock both Valley terraces
    await setFarmLevel(owner.id, 5);
    const zFlower = await post(owner.token, '/api/farm/zones/unlock', { zoneId: 'valley_flower_terrace' });
    expect(zFlower.status).toBe(200);
    expect(zFlower.body.freePlotIndices).toEqual([60, 61]);

    const zHighland = await post(owner.token, '/api/farm/zones/unlock', {
      zoneId: 'valley_highland_terrace',
    });
    expect(zHighland.status).toBe(200);
    expect(zHighland.body.freePlotIndices).toEqual([68, 69]);

    // Buy jasmine seed -> rejected on main farm plot 0 (valley_only), accepted on tilled valley plot 60!
    await post(owner.token, '/api/farm/shop/buy', { itemId: 'seed_jasmine', quantity: 2 });
    await post(owner.token, '/api/farm/plots/till', { plotIndex: 0 });
    const badPlant = await post(owner.token, '/api/farm/plots/plant', {
      plotIndex: 0,
      seedItemId: 'seed_jasmine',
    });
    expect(badPlant.status).toBe(400);
    expect(badPlant.body.error.code).toBe('valley_only');

    await post(owner.token, '/api/farm/plots/till', { plotIndex: 60 });
    const okPlant = await post(owner.token, '/api/farm/plots/plant', {
      plotIndex: 60,
      seedItemId: 'seed_jasmine',
    });
    expect(okPlant.status).toBe(200);

    // Guest visit hides warehouse items & helper logs while exposing public valley plots
    const visit = await api(h, 'GET', `/api/farm/visit/${owner.id}`, { token: guest.token });
    expect(visit.status).toBe(200);
    expect(visit.body.isOwner).toBe(false);
    expect(visit.body.plots).toHaveLength(TOTAL_FARM_PLOTS);
    expect(visit.body.warehouse.items).toEqual([]);
    expect(visit.body.helperLogs).toEqual([]);
  });

  it('enforces Tractor Lv1->3 unlock/upgrade, fuel loop, geometry anti-cheat, cooldown, and atomic sweeps', async () => {
    const owner = await register(h);
    await makeEligible(h, owner.id, 200_000);
    await api(h, 'GET', '/api/farm/me', { token: owner.token });
    await setFarmLevel(owner.id, 7);

    // Locked tractor cannot sweep
    const lockedSweep = await post(owner.token, '/api/farm/tractor/sweep', {
      mode: 'till',
      plotIndices: [0, 1, 2, 3],
    });
    expect(lockedSweep.status).toBe(400);
    expect(lockedSweep.body.error.code).toBe('tractor_locked');

    // Unlock Lv1 with idempotency replay
    const unlockKey = randomUUID();
    const u1 = await post(owner.token, '/api/farm/tractor/unlock', {}, unlockKey);
    const u1Replay = await post(owner.token, '/api/farm/tractor/unlock', {}, unlockKey);
    expect(u1.status).toBe(200);
    expect(u1.body.tractor.tier).toBe(1);
    expect(u1.body.tractor.fuel).toBe(TRACTOR_TIERS[1].maxFuel);
    expect(u1Replay.status).toBe(200);
    expect(u1Replay.body.coinBalance).toBe(u1.body.coinBalance);

    // Internal farm-access bridge reports tractorTier=1 for Realtime verification
    const internalAccess = await api(h, 'POST', '/internal/farm-access', {
      headers: { 'x-internal-secret': 'test-internal-secret-123' },
      body: { ownerId: owner.id, visitorId: owner.id },
    });
    expect(internalAccess.status).toBe(200);
    expect(internalAccess.body.tractorTier).toBe(1);
    expect(internalAccess.body.tractorFuel).toBe(TRACTOR_TIERS[1].maxFuel);

    // Anti-cheat: Lv1 rejects cross-row [0, 4] and cross-bed [0, 12]
    const crossRow = await post(owner.token, '/api/farm/tractor/sweep', {
      mode: 'till',
      plotIndices: [0, 4],
    });
    expect(crossRow.status).toBe(400);
    expect(crossRow.body.error.code).toBe('cross_row_lv1');

    const crossBed = await post(owner.token, '/api/farm/tractor/sweep', {
      mode: 'till',
      plotIndices: [0, 12],
    });
    expect(crossBed.status).toBe(400);
    expect(crossBed.body.error.code).toBe('cross_bed');

    // Valid Lv1 row till [0, 1, 2, 3]
    const tillSweep = await post(owner.token, '/api/farm/tractor/sweep', {
      mode: 'till',
      plotIndices: [0, 1, 2, 3],
    });
    expect(tillSweep.status).toBe(200);
    expect(tillSweep.body.affectedPlots).toEqual([0, 1, 2, 3]);
    expect(tillSweep.body.fuelUsed).toBe(TRACTOR_TIERS[1].fuelPerSweep);

    // Immediate rapid spam within cooldown -> 429
    const spamSweep = await post(owner.token, '/api/farm/tractor/sweep', {
      mode: 'water',
      plotIndices: [0, 1, 2, 3],
    });
    expect(spamSweep.status).toBe(429);

    // Advance past cooldown -> plant 4 carrots -> advance 5m -> harvest 4 carrots atomically
    h.clock.now += TRACTOR_TIERS[1].sweepCooldownMs + 200;
    await seedWarehouse(owner.id, [{ itemId: 'seed_carrot', quantity: 10, category: 'seed' }]);
    const plantSweep = await post(owner.token, '/api/farm/tractor/sweep', {
      mode: 'plant',
      plotIndices: [0, 1, 2, 3],
      seedItemId: 'seed_carrot',
    });
    expect(plantSweep.status).toBe(200);
    expect(plantSweep.body.affectedPlots).toEqual([0, 1, 2, 3]);

    h.clock.now += 5 * 60 * 1000;
    const harvestSweep = await post(owner.token, '/api/farm/tractor/sweep', {
      mode: 'harvest',
      plotIndices: [0, 1, 2, 3],
    });
    expect(harvestSweep.status).toBe(200);
    expect(harvestSweep.body.affectedPlots).toEqual([0, 1, 2, 3]);
    expect(harvestSweep.body.harvestedItems.length).toBeGreaterThan(0);

    // Refuel via bio_fuel canister & coin emergency refuel
    await seedWarehouse(owner.id, [
      { itemId: TRACTOR_FUEL_CONFIG.fuelItemId, quantity: 2, category: 'supply' },
    ]);
    const refuelItem = await post(owner.token, '/api/farm/tractor/refuel', {
      source: 'fuel_item',
      quantity: 1,
    });
    expect(refuelItem.status).toBe(200);
    expect(refuelItem.body.fuelRemaining).toBe(TRACTOR_TIERS[1].maxFuel);

    // Refuel when already full -> 400 fuel_full
    const refuelFull = await post(owner.token, '/api/farm/tractor/refuel', { source: 'coin' });
    expect(refuelFull.status).toBe(400);
    expect(refuelFull.body.error.code).toBe('fuel_full');

    // Empty fuel sweep -> 400 insufficient_fuel
    const farmRes = await h.ctx.db.query<{ id: string }>('SELECT id FROM farms WHERE user_id = $1', [
      owner.id,
    ]);
    await h.ctx.db.query('UPDATE farm_tractor SET fuel = 0 WHERE farm_id = $1', [farmRes.rows[0]!.id]);
    h.clock.now += 5000;
    const drySweep = await post(owner.token, '/api/farm/tractor/sweep', {
      mode: 'water',
      plotIndices: [0, 1, 2, 3],
    });
    expect(drySweep.status).toBe(400);
    expect(drySweep.body.error.code).toBe('insufficient_fuel');

    // Upgrade Lv1 -> Lv2 requires 3 tractor_part -> fails without parts, succeeds with parts
    const upNoParts = await post(owner.token, '/api/farm/tractor/upgrade', {});
    expect(upNoParts.status).toBe(400);
    expect(upNoParts.body.error.code).toBe('insufficient_parts');

    await seedWarehouse(owner.id, [
      { itemId: TRACTOR_FUEL_CONFIG.partItemId, quantity: 9, category: 'supply' },
    ]);
    const upLv2 = await post(owner.token, '/api/farm/tractor/upgrade', {});
    expect(upLv2.status).toBe(200);
    expect(upLv2.body.tractor.tier).toBe(2);
    expect(upLv2.body.tractor.maxSweepPlots).toBe(8);

    const upLv3 = await post(owner.token, '/api/farm/tractor/upgrade', {});
    expect(upLv3.status).toBe(200);
    expect(upLv3.body.tractor.tier).toBe(3);
    expect(upLv3.body.tractor.maxSweepPlots).toBe(12);
  });

  it('runs deterministic Helper & AI Scarecrow catch-up with Silo cap, clock-tamper defense, and Lv3 replant', async () => {
    const owner = await register(h);
    await makeEligible(h, owner.id, 200_000);
    await api(h, 'GET', '/api/farm/me', { token: owner.token });
    await setFarmLevel(owner.id, 6);

    // AI Scarecrow requires 1 ai_scarecrow_chip
    const noChip = await post(owner.token, '/api/farm/helpers/hire', { helperId: 'ai_scarecrow' });
    expect(noChip.status).toBe(400);
    expect(noChip.body.error.code).toBe('insufficient_chips');

    await seedWarehouse(owner.id, [
      { itemId: HELPER_SUPPLY_CONFIG.scarecrowChipItemId, quantity: 4, category: 'supply' },
      { itemId: HELPER_SUPPLY_CONFIG.voucherItemId, quantity: 1, category: 'supply' },
      { itemId: 'seed_carrot', quantity: 12, category: 'seed' },
      { itemId: 'feed_grain', quantity: 5, category: 'supply' },
    ]);

    // Hire waterer (voucher), harvester, rancher, and ai_scarecrow
    const hireWaterer = await post(owner.token, '/api/farm/helpers/hire', {
      helperId: 'helper_waterer',
      useVoucher: true,
    });
    expect(hireWaterer.status).toBe(200);
    expect(hireWaterer.body.paidWithVoucher).toBe(true);

    const hireHarvester = await post(owner.token, '/api/farm/helpers/hire', { helperId: 'helper_harvester' });
    expect(hireHarvester.status).toBe(200);
    const hireRancher = await post(owner.token, '/api/farm/helpers/hire', { helperId: 'helper_rancher' });
    expect(hireRancher.status).toBe(200);
    const hireScarecrow = await post(owner.token, '/api/farm/helpers/hire', { helperId: 'ai_scarecrow' });
    expect(hireScarecrow.status).toBe(200);

    // Upgrade harvester Lv1 -> Lv3 and enable auto-replant seed_carrot
    await post(owner.token, '/api/farm/helpers/upgrade', { helperId: 'helper_harvester' });
    await post(owner.token, '/api/farm/helpers/upgrade', { helperId: 'helper_harvester' });
    const assignRes = await post(owner.token, '/api/farm/helpers/assign', {
      helperId: 'helper_harvester',
      assignedScope: 'farm',
      replantSeedId: 'seed_carrot',
    });
    expect(assignRes.status).toBe(200);
    expect(assignRes.body.helper.replantSeedId).toBe('seed_carrot');

    // Till & plant 4 carrots on plots 0..3
    for (const plotIndex of [0, 1, 2, 3]) {
      await post(owner.token, '/api/farm/plots/till', { plotIndex });
      await post(owner.token, '/api/farm/plots/plant', { plotIndex, seedItemId: 'seed_carrot' });
    }

    // Advance 10 minutes -> carrots mature, helpers accumulate cycles -> 1-click Sync with idempotency replay check
    h.clock.now += 10 * 60 * 1000;
    const syncKey = randomUUID();
    const sync1 = await post(owner.token, '/api/farm/helpers/sync', {}, syncKey);
    const syncReplay = await post(owner.token, '/api/farm/helpers/sync', {}, syncKey);
    expect(sync1.status).toBe(200);
    expect(sync1.body.syncedActions).toBeGreaterThan(0);
    expect(sync1.body.harvestedPlots).toBeGreaterThanOrEqual(4);
    expect(sync1.body.replantedPlots).toBeGreaterThanOrEqual(4);
    expect(sync1.body.animalActions).toBeGreaterThan(0);
    expect(sync1.body.logs.length).toBeGreaterThan(0);
    expect(syncReplay.body.syncedActions).toBe(sync1.body.syncedActions);

    // Offline auto-catchup on GET /api/farm/me produces offlineReport automatically!
    h.clock.now += 10 * 60 * 1000;
    const meAutoCatchup = await api(h, 'GET', '/api/farm/me', { token: owner.token });
    expect(meAutoCatchup.status).toBe(200);
    expect(meAutoCatchup.body.offlineReport).toBeTruthy();
    expect(meAutoCatchup.body.offlineReport.totalActions).toBeGreaterThan(0);
    const dismissRes = await post(owner.token, '/api/farm/helpers/dismiss-report', {});
    expect(dismissRes.status).toBe(200);

    // Anti-cheat: future last_run_at timestamp yields 0 cycles
    const farmRes = await h.ctx.db.query<{ id: string }>('SELECT id FROM farms WHERE user_id = $1', [
      owner.id,
    ]);
    await h.ctx.db.query(
      `UPDATE farm_helpers SET last_run_at = $2 WHERE farm_id = $1 AND helper_id = 'helper_waterer'`,
      [farmRes.rows[0]!.id, new Date(h.clock.now + 3600_000)],
    );
    const futureSync = await post(owner.token, '/api/farm/helpers/sync', {});
    expect(futureSync.status).toBe(200);
    expect(futureSync.body.wateredPlots).toBe(0);

    // Anti-cheat: 30-day offline jump capped strictly by contract expiry & MAX_CATCHUP_CYCLES_PER_HELPER (24)
    h.clock.now += 30 * 24 * 3600 * 1000;
    const longOffline = await post(owner.token, '/api/farm/helpers/sync', {});
    expect(longOffline.status).toBe(200);
    for (const helper of longOffline.body.helpers) {
      expect(helper.isExpired).toBe(true);
      const def = FARM_HELPERS[helper.helperId as keyof typeof FARM_HELPERS];
      expect(helper.energy).toBeGreaterThanOrEqual(
        Math.max(0, helper.maxEnergy - (MAX_CATCHUP_CYCLES_PER_HELPER + 5) * def.energyPerActiveCycle),
      );
    }

    // Immediate second sync after expiry performs 0 actions
    const postExpiry = await post(owner.token, '/api/farm/helpers/sync', {});
    expect(postExpiry.status).toBe(200);
    expect(postExpiry.body.syncedActions).toBe(0);

    // Silo full pause safety: plant 1 plot, fill Silo to 100/100, renew harvester, mature crop -> pauses gracefully with 0 item loss
    const renewRes = await post(owner.token, '/api/farm/helpers/renew', { helperId: 'helper_harvester' });
    expect(renewRes.status).toBe(200);
    await seedWarehouse(owner.id, [{ itemId: 'seed_carrot', quantity: 1, category: 'seed' }]);
    await post(owner.token, '/api/farm/plots/till', { plotIndex: 0 });
    await post(owner.token, '/api/farm/plots/plant', { plotIndex: 0, seedItemId: 'seed_carrot' });
    const meCap = await api(h, 'GET', '/api/farm/me', { token: owner.token });
    const spaceLeft = meCap.body.warehouse.capacity - meCap.body.warehouse.used;
    if (spaceLeft > 0) {
      await seedWarehouse(owner.id, [{ itemId: 'crop_rice_harvest', quantity: spaceLeft, category: 'crop' }]);
    }
    h.clock.now += 10 * 60 * 1000;
    const fullSync = await post(owner.token, '/api/farm/helpers/sync', {});
    expect(fullSync.status).toBe(200);
    expect(fullSync.body.siloFullPaused).toBe(true);
    expect(fullSync.body.logs.some((l: { actionType: string }) => l.actionType === 'silo_full_pause')).toBe(
      true,
    );
  });

  it('enforces Floating Market boat schedule, surge pricing, supply quotas, shipments, and anti-arbitrage', async () => {
    const owner = await register(h);
    await makeEligible(h, owner.id, 100_000);
    await api(h, 'GET', '/api/farm/me', { token: owner.token });
    await setFarmLevel(owner.id, 6);

    const marketRes = await api(h, 'GET', '/api/farm/market', { token: owner.token });
    expect(marketRes.status).toBe(200);
    expect(marketRes.body.boats).toHaveLength(3);

    const boat0 = marketRes.body.boats[0];
    const surge0 = boat0.surgeItems[0];
    const dockedIds = new Set(marketRes.body.boats.map((b: { boatId: string }) => b.boatId));
    const undockedBoatId = MERCHANT_BOAT_IDS.find((id) => !dockedIds.has(id))!;

    // Seed surge produce & sell to docked boat -> receives surge payout!
    await seedWarehouse(owner.id, [{ itemId: surge0.itemId, quantity: 10, category: 'crop' }]);
    const balBefore = await getCoinBalance(owner.id);
    const sellKey = randomUUID();
    const sell1 = await post(
      owner.token,
      '/api/farm/market/sell',
      { boatId: boat0.boatId, items: [{ itemId: surge0.itemId, quantity: 4, quality: 'normal' }] },
      sellKey,
    );
    const sellReplay = await post(
      owner.token,
      '/api/farm/market/sell',
      { boatId: boat0.boatId, items: [{ itemId: surge0.itemId, quantity: 4, quality: 'normal' }] },
      sellKey,
    );
    expect(sell1.status).toBe(200);
    expect(sell1.body.coinEarned).toBeGreaterThan(0);
    expect(sell1.body.coinBalance).toBe(balBefore + sell1.body.coinEarned);
    expect(sellReplay.body.coinBalance).toBe(sell1.body.coinBalance);

    // Anti-cheat: selling to undocked boat -> 409 boat_departed
    const undockedSell = await post(owner.token, '/api/farm/market/sell', {
      boatId: undockedBoatId,
      itemId: surge0.itemId,
      quantity: 1,
    });
    expect(undockedSell.status).toBe(409);
    expect(undockedSell.body.error.code).toBe('boat_departed');

    // Anti-cheat: selling buyable supply item (anti-arbitrage!) -> 400 not_produce
    const arbSell = await post(owner.token, '/api/farm/market/sell', {
      boatId: boat0.boatId,
      itemId: TRACTOR_FUEL_CONFIG.partItemId,
      quantity: 1,
    });
    expect(arbSell.status).toBe(400);
    expect(arbSell.body.error.code).toBe('not_produce');

    // Buy rare supply up to slotQuota -> next purchase exceeds quota (400 quota_exceeded)
    const supply0 = boat0.supplies[0];
    const buyAll = await post(owner.token, '/api/farm/market/buy', {
      boatId: boat0.boatId,
      itemId: supply0.itemId,
      quantity: supply0.slotQuota,
    });
    expect(buyAll.status).toBe(200);
    expect(buyAll.body.remainingQuota).toBe(0);

    const overQuota = await post(owner.token, '/api/farm/market/buy', {
      boatId: boat0.boatId,
      itemId: supply0.itemId,
      quantity: 1,
    });
    expect(overQuota.status).toBe(400);
    expect(overQuota.body.error.code).toBe('quota_exceeded');

    // Fulfill bulk boat shipment order once -> second attempt returns 409 order_completed
    const shipOrder = boat0.shipmentOrder;
    await seedWarehouse(
      owner.id,
      shipOrder.items.map((it: { itemId: string; quantity: number }) => ({
        itemId: it.itemId,
        quantity: it.quantity * 2,
        category: 'crop',
      })),
    );
    const meBeforeShip = await api(h, 'GET', '/api/farm/me', { token: owner.token });
    const shipFarmLevel = meBeforeShip.body.farm.level;
    const ship1 = await post(owner.token, '/api/farm/market/ship-order', {
      boatId: boat0.boatId,
      orderId: shipOrder.orderId,
    });
    expect(ship1.status).toBe(200);
    const expectedShipConsumed = shipOrder.items.reduce(
      (sum: number, req: { itemId: string; quantity: number }) => {
        const meta = getFarmItemMeta(req.itemId);
        return (
          sum + (meta ? calculateFarmSellPrice(meta.sellPrice, req.quantity, 'normal', shipFarmLevel) : 0)
        );
      },
      0,
    );
    const expectedShipCoin = Math.max(
      shipOrder.rewardCoin,
      Math.round(expectedShipConsumed * (1 + shipOrder.bonusPercent / 100)),
    );
    expect(ship1.body.coinEarned).toBe(expectedShipCoin);
    expect(ship1.body.fameEarned).toBe(shipOrder.rewardFame);

    const shipDup = await post(owner.token, '/api/farm/market/ship-order', {
      boatId: boat0.boatId,
      orderId: shipOrder.orderId,
    });
    expect(shipDup.status).toBe(409);
    expect(shipDup.body.error.code).toBe('order_completed');
  });
});
