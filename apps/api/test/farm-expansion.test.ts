import { randomUUID } from 'node:crypto';
import {
  ARTISAN_RECIPES,
  BEEHIVE_CONFIG,
  calculateFarmSellPrice,
  CROPS,
  FARM_COOP_FAME_DAILY_CAP,
  getFarmItemMeta,
  ORCHARD_TREES,
  POND_FISHES,
  TOTAL_FARM_PLOTS,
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
    level * 1000,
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

async function getProfileFame(userId: string): Promise<number> {
  const r = await h.ctx.db.query<{ fame: number }>('SELECT fame FROM profiles WHERE user_id = $1', [userId]);
  return r.rows[0]?.fame ?? 0;
}

describe('Expanded Cozy Farm System & Anti-Cheat Suite', () => {
  it('enforces zone unlocks, 60-plot expansion, greenhouse auto-moisture, and golden lotus gate', async () => {
    const owner = await register(h);
    await makeEligible(h, owner.id, 100_000);
    const me0 = await api(h, 'GET', '/api/farm/me', { token: owner.token });
    expect(me0.body.plots).toHaveLength(TOTAL_FARM_PLOTS);
    expect(me0.body.orchard).toHaveLength(6);
    expect(me0.body.beehives).toHaveLength(4);
    expect(me0.body.orders).toHaveLength(3);

    // Cannot unlock meadow plot 12 while field_meadow zone is locked
    const blockedPlot = await post(owner.token, '/api/farm/plots/unlock', { plotIndex: 12 });
    expect(blockedPlot.status).toBe(400);

    // Cannot unlock field_meadow at Farm Lv 1
    const lowLvZone = await post(owner.token, '/api/farm/zones/unlock', { zoneId: 'field_meadow' });
    expect(lowLvZone.status).toBe(400);

    // Raise to Lv 5 and unlock field_meadow + greenhouse (with idempotency replay)
    await setFarmLevel(owner.id, 5);
    const meadowKey = randomUUID();
    const z1 = await post(owner.token, '/api/farm/zones/unlock', { zoneId: 'field_meadow' }, meadowKey);
    const z1Replay = await post(owner.token, '/api/farm/zones/unlock', { zoneId: 'field_meadow' }, meadowKey);
    expect(z1.status).toBe(200);
    expect(z1Replay.status).toBe(200);
    expect(z1Replay.body.coinBalance).toBe(z1.body.coinBalance);
    expect(z1.body.freePlotIndices).toContain(12);

    const gh = await post(owner.token, '/api/farm/zones/unlock', { zoneId: 'greenhouse' });
    expect(gh.status).toBe(200);
    expect(gh.body.freePlotIndices).toEqual([48, 49, 50, 51]);

    // Buy golden lotus seed -> rejected outdoors on plot 0, rejected on untilled plot 48, accepted after till!
    await post(owner.token, '/api/farm/shop/buy', { itemId: 'seed_golden_lotus', quantity: 2 });
    await post(owner.token, '/api/farm/plots/till', { plotIndex: 0 });
    const outdoorLotus = await post(owner.token, '/api/farm/plots/plant', {
      plotIndex: 0,
      seedItemId: 'seed_golden_lotus',
    });
    expect(outdoorLotus.status).toBe(400);

    const untilledLotus = await post(owner.token, '/api/farm/plots/plant', {
      plotIndex: 48,
      seedItemId: 'seed_golden_lotus',
    });
    expect(untilledLotus.status).toBe(400);
    expect(untilledLotus.body.error.code).toBe('plot_not_tilled');

    await post(owner.token, '/api/farm/plots/till', { plotIndex: 48 });
    const indoorLotus = await post(owner.token, '/api/farm/plots/plant', {
      plotIndex: 48,
      seedItemId: 'seed_golden_lotus',
    });
    expect(indoorLotus.status).toBe(200);

    const meAfter = await api(h, 'GET', '/api/farm/me', { token: owner.token });
    expect(meAfter.body.plots[48].isMoist).toBe(true);
    expect(meAfter.body.farm.facilities.greenhouse).toBe(1);
  });

  it('supports explicit tilling, worm/golden fertilizers, quality rolls, sprinklers, and AoE tool upgrades', async () => {
    const owner = await register(h);
    await makeEligible(h, owner.id, 100_000);
    await api(h, 'GET', '/api/farm/me', { token: owner.token });
    await setFarmLevel(owner.id, 5);

    // Explicit till grants XP only once per plot (anti-XP-spam)
    const till1 = await post(owner.token, '/api/farm/plots/till', { plotIndex: 0 });
    expect(till1.status).toBe(200);
    expect(till1.body.xpEarned).toBeGreaterThan(0);
    const till2 = await post(owner.token, '/api/farm/plots/till', { plotIndex: 0 });
    expect(till2.status).toBe(200);
    expect(till2.body.xpEarned).toBe(0);

    // AoE till >1 rejected at Hoe Lv1
    const aoeFail = await post(owner.token, '/api/farm/plots/till', { plotIndices: [1, 2] });
    expect(aoeFail.status).toBe(400);

    // Seed legacy tool_hoe voucher in Silo and upgrade Hoe to Lv2 -> voucher discounts cost!
    await seedWarehouse(owner.id, [{ itemId: 'tool_hoe', quantity: 1, category: 'supply' }]);
    const upHoe = await post(owner.token, '/api/farm/upgrades/tool', { toolId: 'hoe' });
    expect(upHoe.status).toBe(200);
    expect(upHoe.body.newTier).toBe(2);
    expect(upHoe.body.discountCoin).toBe(120);

    // Now AoE till of 3 plots succeeds!
    const aoeOk = await post(owner.token, '/api/farm/plots/till', { plotIndices: [1, 2, 3] });
    expect(aoeOk.status).toBe(200);
    expect(aoeOk.body.newlyTilled).toEqual([1, 2, 3]);

    // Install basic sprinkler on plot 1 -> auto-hydrates plots 0, 1, 2; can also remove & reinstall cleanly!
    await post(owner.token, '/api/farm/shop/buy', { itemId: 'sprinkler_basic', quantity: 1 });
    const spr = await post(owner.token, '/api/farm/sprinklers/install', { plotIndex: 1, tier: 1 });
    expect(spr.status).toBe(200);
    expect(spr.body.coveredPlots).toEqual([0, 1, 2]);
    const sprRemove = await post(owner.token, '/api/farm/sprinklers/remove', { plotIndex: 1 });
    expect(sprRemove.status).toBe(200);
    const sprReinstall = await post(owner.token, '/api/farm/sprinklers/install', { plotIndex: 1, tier: 1 });
    expect(sprReinstall.status).toBe(200);

    // Plant rice with golden fertilizer, force prismatic roll via rngQueue
    await post(owner.token, '/api/farm/shop/buy', { itemId: 'seed_rice', quantity: 1 });
    await post(owner.token, '/api/farm/shop/buy', { itemId: 'fertilizer_golden', quantity: 1 });
    await post(owner.token, '/api/farm/plots/plant', {
      plotIndex: 1,
      seedItemId: 'seed_rice',
      fertilizerType: 'golden',
    });

    h.clock.now += 200_000;
    h.rngQueue.push(0.5, 0.001); // yield roll, then prismatic quality roll
    const harv = await post(owner.token, '/api/farm/plots/harvest', { plotIndex: 1 });
    expect(harv.status).toBe(200);
    expect(harv.body.quality).toBe('prismatic');
  });

  it('supports orchard perennial trees & beehive flower synergy (Royal Honey)', async () => {
    const owner = await register(h);
    await makeEligible(h, owner.id, 100_000);
    await api(h, 'GET', '/api/farm/me', { token: owner.token });
    await setFarmLevel(owner.id, 4);

    // Locked before orchard_grove unlock
    await post(owner.token, '/api/farm/shop/buy', { itemId: 'sapling_mango', quantity: 1 });
    const lockedTree = await post(owner.token, '/api/farm/orchard/plant', {
      slotIndex: 0,
      species: 'tree_mango',
    });
    expect(lockedTree.status).toBe(400);

    await post(owner.token, '/api/farm/zones/unlock', { zoneId: 'orchard_grove' });
    const plantTree = await post(owner.token, '/api/farm/orchard/plant', {
      slotIndex: 0,
      species: 'tree_mango',
    });
    expect(plantTree.status).toBe(200);

    // Premature harvest rejected
    expect((await post(owner.token, '/api/farm/orchard/harvest', { slotIndex: 0 })).status).toBe(400);

    // Fast forward maturationSec -> harvest -> regrowSec -> recurring harvest
    h.clock.now += ORCHARD_TREES.tree_mango.maturationSec * 1000 + 1000;
    const h1 = await post(owner.token, '/api/farm/orchard/harvest', { slotIndex: 0 });
    expect(h1.status).toBe(200);
    expect(h1.body.harvestedItem).toBe('orchard_mango');

    expect((await post(owner.token, '/api/farm/orchard/harvest', { slotIndex: 0 })).status).toBe(400);
    h.clock.now += ORCHARD_TREES.tree_mango.regrowSec * 1000 + 1000;
    const h2 = await post(owner.token, '/api/farm/orchard/harvest', { slotIndex: 0 });
    expect(h2.status).toBe(200);

    // Beehive synergy: till & plant 2 sunflowers -> bloom -> beehive produces yield_royal_honey
    await post(owner.token, '/api/farm/shop/buy', { itemId: 'supply_beehive', quantity: 1 });
    await post(owner.token, '/api/farm/shop/buy', { itemId: 'seed_sunflower', quantity: 2 });
    await post(owner.token, '/api/farm/plots/till', { plotIndex: 0 });
    await post(owner.token, '/api/farm/plots/till', { plotIndex: 1 });
    await post(owner.token, '/api/farm/plots/plant', { plotIndex: 0, seedItemId: 'seed_sunflower' });
    await post(owner.token, '/api/farm/plots/plant', { plotIndex: 1, seedItemId: 'seed_sunflower' });
    const hiveRes = await post(owner.token, '/api/farm/orchard/plant', { kind: 'beehive', slotIndex: 0 });
    expect(hiveRes.status).toBe(200);

    h.clock.now += BEEHIVE_CONFIG.cycleDurationSec * 1000 + 1000;
    const honeyRes = await post(owner.token, '/api/farm/orchard/harvest', { kind: 'beehive', slotIndex: 0 });
    expect(honeyRes.status).toBe(200);
    expect(honeyRes.body.synergyActive).toBe(true);
    expect(honeyRes.body.harvestedItem).toBe('yield_royal_honey');

    // Soft-lock fix: owner can chop down an orchard tree and remove a beehive back to Silo!
    const chopRes = await post(owner.token, '/api/farm/orchard/remove', {
      kind: 'orchard_tree',
      slotIndex: 0,
    });
    expect(chopRes.status).toBe(200);
    const removeHive = await post(owner.token, '/api/farm/orchard/remove', { kind: 'beehive', slotIndex: 0 });
    expect(removeHive.status).toBe(200);
  });

  it('supports livestock petting, coop capacity upgrades, waterwheel aerator, and artisan processing queue', async () => {
    const owner = await register(h);
    await makeEligible(h, owner.id, 100_000);
    const me = await api(h, 'GET', '/api/farm/me', { token: owner.token });
    await setFarmLevel(owner.id, 4);

    // Petting increases happiness & enforces cooldown
    const chicken = me.body.animals.find((a: { animalType: string }) => a.animalType === 'chicken')!;
    const pet1 = await post(owner.token, '/api/farm/animals/pet', { animalId: chicken.id });
    expect(pet1.status).toBe(200);
    expect(pet1.body.happiness).toBeGreaterThan(chicken.happiness);
    const petCooldown = await post(owner.token, '/api/farm/animals/pet', { animalId: chicken.id });
    expect(petCooldown.status).toBe(400);

    // Coop capacity Lv1 = 6 poultry (2 starter chickens + 4 bought = 6; 7th fails until coop Lv2)
    for (let i = 0; i < 4; i++) {
      expect((await post(owner.token, '/api/farm/animals/buy', { animalType: 'chicken' })).status).toBe(200);
    }
    expect((await post(owner.token, '/api/farm/animals/buy', { animalType: 'duck' })).status).toBe(400);

    // Soft-lock fix: selling an animal refunds 60% & frees coop slot
    const sellChicken = await post(owner.token, '/api/farm/animals/sell', { animalId: chicken.id });
    expect(sellChicken.status).toBe(200);
    expect(sellChicken.body.coinEarned).toBeGreaterThan(0);
    expect((await post(owner.token, '/api/farm/animals/buy', { animalType: 'chicken' })).status).toBe(200);
    expect((await post(owner.token, '/api/farm/animals/buy', { animalType: 'duck' })).status).toBe(400);

    const upCoop = await post(owner.token, '/api/farm/upgrades/facility', { facilityId: 'coop' });
    expect(upCoop.status).toBe(200);
    expect((await post(owner.token, '/api/farm/animals/buy', { animalType: 'duck' })).status).toBe(200);

    // Buying waterwheel_aerator auto-activates aerator Lv1 and rejects duplicate purchase
    const aeratorBuy = await post(owner.token, '/api/farm/shop/buy', {
      itemId: 'waterwheel_aerator',
      quantity: 1,
    });
    expect(aeratorBuy.status).toBe(200);
    expect(aeratorBuy.body.aeratorLevel).toBe(1);
    expect(
      (await post(owner.token, '/api/farm/shop/buy', { itemId: 'waterwheel_aerator', quantity: 1 })).status,
    ).toBe(400);

    // Pond fish grows faster with aerator (+15%) and harvests via /pond/harvest
    await post(owner.token, '/api/farm/shop/buy', { itemId: 'stock_fingerling_tra', quantity: 1 });
    await post(owner.token, '/api/farm/shop/buy', { itemId: 'feed_aquatic', quantity: 1 });
    const stockRes = await post(owner.token, '/api/farm/pond/stock', { fishSpecies: 'tra' });
    await post(owner.token, '/api/farm/pond/feed', { fishId: stockRes.body.fish.id });
    // With +15% aerator, 900 / 1.15 = 783s is already ready!
    h.clock.now += Math.ceil((POND_FISHES.tra.growthDurationSec / 1.15) * 1000) + 1000;
    const pondHarv = await post(owner.token, '/api/farm/pond/harvest', { fishId: stockRes.body.fish.id });
    expect(pondHarv.status).toBe(200);

    // Artisan Workshop: start 2 jobs (Lv1 cap = 2), 3rd blocked; reject premature collect; collect on time; cancel refunds
    await seedWarehouse(owner.id, [{ itemId: 'crop_rice_harvest', quantity: 16, quality: 'gold' }]);
    const j1 = await post(owner.token, '/api/farm/artisan/start', {
      stationId: 'grain_mill',
      recipeId: 'recipe_rice_flour',
      quantity: 1,
      quality: 'gold',
    });
    expect(j1.status).toBe(200);
    const j2 = await post(owner.token, '/api/farm/artisan/start', {
      stationId: 'grain_mill',
      recipeId: 'recipe_rice_flour',
      quantity: 1,
    });
    expect(j2.status).toBe(200);
    // 3rd concurrent job exceeds Lv1 cap of 2
    const j3 = await post(owner.token, '/api/farm/artisan/start', {
      stationId: 'grain_mill',
      recipeId: 'recipe_rice_flour',
      quantity: 1,
    });
    expect(j3.status).toBe(400);

    // Premature collect rejected
    expect((await post(owner.token, '/api/farm/artisan/collect', { jobId: j1.body.job.id })).status).toBe(
      400,
    );

    // Cancel j2 refunds ingredients
    const cancelRes = await post(owner.token, '/api/farm/artisan/cancel', { jobId: j2.body.job.id });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.refunded).toBe(true);

    // Advance duration & collect j1 (concurrent double-collect yields only 1 success)
    h.clock.now += ARTISAN_RECIPES.recipe_rice_flour.processDurationSec * 1000 + 1000;
    const [c1, c2] = await Promise.all([
      post(owner.token, '/api/farm/artisan/collect', { jobId: j1.body.job.id }),
      post(owner.token, '/api/farm/artisan/collect', { jobId: j1.body.job.id }),
    ]);
    expect([c1.status, c2.status].sort()).toEqual([200, 409]);
    const okCollect = c1.status === 200 ? c1 : c2;
    expect(okCollect.body.outputItemId).toBe('artisan_rice_flour');
    expect(okCollect.body.quality).toBe('gold');
  });

  it('supports Farm Order Board, Shipping Bin quality+mastery multipliers, and enforces anti-cheat caps', async () => {
    const owner = await register(h);
    const guest = await register(h);
    await makeEligible(h, owner.id, 100_000);
    const me = await api(h, 'GET', '/api/farm/me', { token: owner.token });

    // 1. Ban raw produce & artisan buyback in Bác Sáu Shop + enforce max quantity 500
    expect(
      (await post(owner.token, '/api/farm/shop/buy', { itemId: 'crop_rice_harvest', quantity: 1 })).status,
    ).toBe(400);
    expect((await post(owner.token, '/api/farm/shop/buy', { itemId: 'yield_egg', quantity: 1 })).status).toBe(
      400,
    );
    expect(
      (await post(owner.token, '/api/farm/shop/buy', { itemId: 'artisan_cheese', quantity: 1 })).status,
    ).toBe(400);
    expect(
      (await post(owner.token, '/api/farm/shop/buy', { itemId: 'seed_rice', quantity: 501 })).status,
    ).toBe(400);

    // 2. Fulfill daily Farm Order atomically with idempotency
    const order = me.body.orders[0];
    expect(order).toBeDefined();
    await seedWarehouse(
      owner.id,
      order.items.map((req: { itemId: string; quantity: number }) => ({
        itemId: req.itemId,
        quantity: req.quantity,
      })),
    );
    const orderKey = randomUUID();
    const o1 = await post(owner.token, '/api/farm/orders/fulfill', { orderId: order.id }, orderKey);
    const o1Replay = await post(owner.token, '/api/farm/orders/fulfill', { orderId: order.id }, orderKey);
    const o1Dup = await post(owner.token, '/api/farm/orders/fulfill', { orderId: order.id });
    expect(o1.status).toBe(200);
    expect(o1Replay.body).toEqual(o1.body);
    expect(o1Dup.status).toBe(409);
    const expectedOrderConsumed = order.items.reduce(
      (sum: number, req: { itemId: string; quantity: number }) => {
        const meta = getFarmItemMeta(req.itemId);
        return (
          sum +
          (meta ? calculateFarmSellPrice(meta.sellPrice, req.quantity, 'normal', me.body.farm.level) : 0)
        );
      },
      0,
    );
    const expectedOrderCoin = Math.max(
      order.rewardCoin,
      Math.round(expectedOrderConsumed * (1 + (order.bonusPercent ?? 35) / 100)),
    );
    expect(o1.body.coinEarned).toBe(expectedOrderCoin);

    // 3. Shipping Bin pays quality multiplier + Farm Mastery bonus
    await setFarmLevel(owner.id, 6); // +10% mastery sell bonus
    await seedWarehouse(owner.id, [
      { itemId: 'crop_rice_harvest', quantity: 2, quality: 'prismatic' },
      { itemId: 'artisan_cheese', quantity: 1, quality: 'gold' },
    ]);
    const shipRes = await post(owner.token, '/api/farm/shipping/ship', {
      items: [
        { itemId: 'crop_rice_harvest', quality: 'prismatic', quantity: 2 },
        { itemId: 'artisan_cheese', quality: 'gold', quantity: 1 },
      ],
    });
    expect(shipRes.status).toBe(200);
    expect(shipRes.body.masteryBonusPct).toBe(10);
    const expectedShipCoin =
      calculateFarmSellPrice(CROPS.crop_rice.sellPrice, 2, 'prismatic', 6) +
      calculateFarmSellPrice(getFarmItemMeta('artisan_cheese')!.sellPrice, 1, 'gold', 6);
    expect(shipRes.body.coinEarned).toBe(expectedShipCoin);

    // 4. Co-op Guest Fame daily cap strictly enforced at 150 Fame/day
    const guestFameBefore = await getProfileFame(guest.id);
    // Unlock plots 4..11 so owner has 12 starter plots
    for (let idx = 4; idx < 12; idx++) {
      await post(owner.token, '/api/farm/plots/unlock', { plotIndex: idx });
    }
    await post(owner.token, '/api/farm/shop/buy', { itemId: 'seed_rice', quantity: 12 });
    for (let idx = 0; idx < 12; idx++) {
      await post(owner.token, '/api/farm/plots/till', { plotIndex: idx });
      await post(owner.token, '/api/farm/plots/plant', { plotIndex: idx, seedItemId: 'seed_rice' });
    }
    let totalGuestFame = 0;
    for (let idx = 0; idx < 12; idx++) {
      const w = await post(guest.token, '/api/farm/plots/water', {
        farmOwnerId: owner.id,
        plotIndex: idx,
      });
      expect(w.status).toBe(200);
      totalGuestFame += w.body.fameAwarded;
    }
    expect(totalGuestFame).toBe(FARM_COOP_FAME_DAILY_CAP);
    expect((await getProfileFame(guest.id)) - guestFameBefore).toBe(FARM_COOP_FAME_DAILY_CAP);
  });
});
