import { CAVE_POTION, caveSaleValue } from '@cozy/game-data';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { api, createHarness, makeEligible, register, type Harness } from './harness.js';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h?.close();
});

const headers = { 'x-internal-secret': 'test-internal-secret-123' };

it('rejects public loot claims; persists 5 resources, 6 swords, potions, highestFloor and atomic idempotent ledger', async () => {
  const p = await register(h);
  const transaction = (body: object) =>
    api(h, 'POST', '/internal/cave', { headers, body: { userId: p.id, ...body } });

  const forbidden = await api(h, 'POST', '/internal/cave', {
    token: p.token,
    body: { userId: p.id, action: 'loot', item: 'crystal', quantity: 20, requestId: 'fake' },
  });
  expect(forbidden.status).toBe(403);

  // Initial load: starter weapon, 5 zeroed resources, 2 starter potions, highestFloor 0
  const initial = await transaction({ action: 'load', requestId: 'load-0' });
  expect(initial.status).toBe(200);
  expect(initial.body.weapon).toBe('training');
  expect(initial.body.potions).toBe(CAVE_POTION.starterCount);
  expect(initial.body.highestFloor).toBe(0);
  expect(initial.body.resources).toEqual({ stone: 0, iron: 0, crystal: 0, obsidian: 0, void_shard: 0 });

  // Concurrent idempotent loot
  const loot = { action: 'loot', item: 'crystal', quantity: 4, requestId: 'kill-one' };
  const results = await Promise.all([transaction(loot), transaction(loot)]);
  expect(results.every((r) => r.status === 200 && r.body.resources.crystal === 4)).toBe(true);

  // Loot obsidian & void_shard + boss chest bonusPotion
  const lootObs = await transaction({
    action: 'loot',
    item: 'obsidian',
    quantity: 2,
    bonusPotion: true,
    requestId: 'boss-chest-10',
  });
  expect(lootObs.status).toBe(200);
  expect(lootObs.body.resources.obsidian).toBe(2);
  expect(lootObs.body.potions).toBe(3);

  const lootVoid = await transaction({
    action: 'loot',
    item: 'void_shard',
    quantity: 3,
    requestId: 'boss-18-drop',
  });
  expect(lootVoid.status).toBe(200);
  expect(lootVoid.body.resources.void_shard).toBe(3);

  // Buy weapon (iron = 180 coin from 300 starter coin -> 120)
  const purchase = { action: 'buy', item: 'iron', requestId: 'buy-one' };
  const buy = await transaction(purchase);
  expect(buy.status).toBe(200);
  expect(buy.body.coin).toBe(120);
  expect(buy.body.weapon).toBe('iron');
  // Idempotent replay
  expect((await transaction(purchase)).body.coin).toBe(120);

  // Insufficient coin for crystal (650 > 120)
  const fail = await transaction({ action: 'buy', item: 'crystal', requestId: 'buy-two' });
  expect(fail.status).toBe(409);

  // Buy potions (2 * 45 = 90 coin -> 30 coin, potions 3 -> 5) & idempotent replay
  const buyPot = { action: 'buy_potion', quantity: 2, requestId: 'buy-pot-1' };
  const boughtPot = await transaction(buyPot);
  expect(boughtPot.status).toBe(200);
  expect(boughtPot.body.coin).toBe(30);
  expect(boughtPot.body.potions).toBe(5);
  expect((await transaction(buyPot)).body.potions).toBe(5);

  // Use potion (5 -> 4) & idempotent replay
  const usePot = { action: 'use_potion', requestId: 'use-pot-1' };
  const usedPot = await transaction(usePot);
  expect(usedPot.status).toBe(200);
  expect(usedPot.body.potions).toBe(4);
  expect((await transaction(usePot)).body.potions).toBe(4);

  // Sell all 5 resources (crystal 4*24=96, obsidian 2*42=84, void_shard 3*78=234 => +414 coin -> 444)
  const expectedSale = caveSaleValue({ stone: 0, iron: 0, crystal: 4, obsidian: 2, void_shard: 3 });
  expect(expectedSale).toBe(414);
  const sell = { action: 'sell', requestId: 'sell-one' };
  const sold = await transaction(sell);
  expect(sold.status).toBe(200);
  expect(sold.body.coin).toBe(30 + expectedSale);
  const replay = await transaction(sell);
  expect(replay.body.coin).toBe(30 + expectedSale);
  expect(replay.body.resources).toEqual({ stone: 0, iron: 0, crystal: 0, obsidian: 0, void_shard: 0 });

  // Progress highestFloor monotonically (0 -> 5, 3 ignored, 18 saved)
  const prog5 = await transaction({ action: 'progress', floor: 5, requestId: 'prog-5' });
  expect(prog5.status).toBe(200);
  expect(prog5.body.highestFloor).toBe(5);
  const prog3 = await transaction({ action: 'progress', floor: 3, requestId: 'prog-3' });
  expect(prog3.status).toBe(200);
  expect(prog3.body.highestFloor).toBe(5);
  const prog18 = await transaction({ action: 'progress', floor: 18, requestId: 'prog-18' });
  expect(prog18.status).toBe(200);
  expect(prog18.body.highestFloor).toBe(18);

  // Grant coin and buy top-tier weapons through frost (verifies updated DB CHECK constraint + inventory_items equip!)
  await makeEligible(h, p.id, 30_000);
  let coinAfterFrost = 0;
  for (const weapon of ['crystal', 'ancient', 'flame', 'frost'] as const) {
    const r = await transaction({ action: 'buy', item: weapon, requestId: `buy-${weapon}` });
    expect(r.status).toBe(200);
    expect(r.body.weapon).toBe(weapon);
    coinAfterFrost = r.body.coin;
  }
  // Free re-equip of owned lower-tier sword (flame) and back to frost costs 0 coin; re-buying active sword returns 400.
  const reequipFlame = await transaction({ action: 'buy', item: 'flame', requestId: 'reequip-flame' });
  expect(reequipFlame.status).toBe(200);
  expect(reequipFlame.body.weapon).toBe('flame');
  expect(reequipFlame.body.coin).toBe(coinAfterFrost);

  const reequipFrost = await transaction({ action: 'buy', item: 'frost', requestId: 'reequip-frost' });
  expect(reequipFrost.status).toBe(200);
  expect(reequipFrost.body.weapon).toBe('frost');
  expect(reequipFrost.body.coin).toBe(coinAfterFrost);

  // The ladder is one of swords: other weapons are paid for one by one, and then stay.
  expect(reequipFrost.body.arms).toEqual(
    expect.arrayContaining(['training', 'iron', 'crystal', 'ancient', 'flame', 'frost']),
  );
  expect(reequipFrost.body.arms).not.toContain('bow_hunter');
  await makeEligible(h, p.id, 1_000);
  const purse = (await transaction({ action: 'load', requestId: 'purse' })).body.coin;
  const bow = await transaction({ action: 'buy', item: 'bow_hunter', requestId: 'buy-bow' });
  expect(bow.body).toMatchObject({ weapon: 'bow_hunter', coin: purse - 340 });
  expect(bow.body.arms).toContain('bow_hunter');
  const back = await transaction({ action: 'buy', item: 'frost', requestId: 'back-to-frost' });
  expect(back.body.coin).toBe(purse - 340);
  expect(back.body.arms).toContain('bow_hunter');
  // Older accounts have their sword on the cave record only. Picking up something else must not lose it.
  await h.ctx.db.query("DELETE FROM inventory_items WHERE user_id = $1 AND item_id LIKE 'sword_%'", [p.id]);
  await transaction({ action: 'buy', item: 'bow_hunter', requestId: 'old-account' });
  const old = await transaction({ action: 'buy', item: 'frost', requestId: 'old-account-back' });
  expect(old.body).toMatchObject({ weapon: 'frost', coin: purse - 340 });
  expect((await transaction({ action: 'buy', item: 'bow_moon', requestId: 'no-such' })).status).toBe(400);

  // The lesser swords that come with a better one are really in the bag, where the wardrobe finds them.
  await h.ctx.db.query(
    "DELETE FROM inventory_items WHERE user_id = $1 AND item_id LIKE 'sword_%' AND item_id <> 'sword_frost'",
    [p.id],
  );
  await transaction({ action: 'load', requestId: 'fill-the-bag' });
  const swords = await h.ctx.db.query(
    "SELECT item_id FROM inventory_items WHERE user_id = $1 AND quantity = 1 AND item_id LIKE 'sword_%' ORDER BY 1",
    [p.id],
  );
  expect(swords.rows.map((row) => row.item_id)).toEqual(
    expect.arrayContaining(['sword_iron', 'sword_crystal', 'sword_ancient', 'sword_flame', 'sword_frost']),
  );

  const duplicateActive = await transaction({ action: 'buy', item: 'frost', requestId: 'buy-dup-active' });
  expect(duplicateActive.status).toBe(400);

  // Reject exceeding potion maxStack (currently 4, buying 7 would be 11 > 10)
  const overfill = await transaction({ action: 'buy_potion', quantity: 7, requestId: 'buy-pot-over' });
  expect(overfill.status).toBe(400);

  // Verify final persisted load + ledger sum integrity
  const load = await transaction({ action: 'load', requestId: 'load-final' });
  expect(load.body.weapon).toBe('frost');
  expect(load.body.highestFloor).toBe(18);
  expect(load.body.potions).toBe(4);

  const ledgerSum = await h.ctx.db.query<{ total: string }>(
    `SELECT COALESCE(SUM(amount), 0)::text AS total FROM ledger_entries WHERE user_id = $1 AND currency = 'coin'`,
    [p.id],
  );
  // Note: starter coin (300) is created outside ledger_entries in balances default or via ledger; verify balance equals sum or check balance consistency
  const balRow = await h.ctx.db.query<{ coin: number }>('SELECT coin FROM balances WHERE user_id = $1', [
    p.id,
  ]);
  expect(load.body.coin).toBe(balRow.rows[0]!.coin);
  expect(Number(ledgerSum.rows[0]!.total)).toBe(balRow.rows[0]!.coin);

  const swordEquipped = await h.ctx.db.query<{ item_id: string }>(
    `SELECT item_id FROM inventory_items WHERE user_id = $1 AND equipped_slot = 'sword'`,
    [p.id],
  );
  expect(swordEquipped.rows).toEqual([{ item_id: 'sword_frost' }]);
});
