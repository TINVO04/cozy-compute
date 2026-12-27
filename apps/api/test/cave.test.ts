import {
  ABYSS_TITLES,
  abyssFirst,
  CAVE_POTION,
  FORM_COST,
  WORLD_BOSS,
  WORLD_BOSS_TITLE,
  caveSaleValue,
  caveWeekKey,
  TEMPER_MAX,
  temperCost,
  WEEK_ESSENCE,
  weekBefore,
} from '@cozy/game-data';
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

it('puts a whole bag away once, never more than the cave holds, and tempers a weapon for what it costs', async () => {
  const p = await register(h);
  const transaction = (body: object) =>
    api(h, 'POST', '/internal/cave', { headers, body: { userId: p.id, ...body } });
  const bag = {
    resources: { stone: 12, iron: 40, crystal: 40, obsidian: 20, void_shard: 10 },
    essence: 120,
    potions: 1,
  };
  const twice = await Promise.all(
    [1, 2].map(() => transaction({ action: 'bank', requestId: 'trip-1:1', bank: bag })),
  );
  for (const r of twice) {
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ resources: bag.resources, essence: 120, potions: 3 });
  }
  // The longest way through the deepest Abyss brings more than a thousand.
  const deep = await transaction({
    userId: (await register(h)).id,
    action: 'bank',
    requestId: 'trip-deep:1',
    bank: { ...bag, essence: 1_425 },
  });
  expect(deep.body).toMatchObject({ essence: 1_425 });
  const greedy = { ...bag, resources: { ...bag.resources, void_shard: 100_000 } };
  expect((await transaction({ action: 'bank', requestId: 'trip-2:1', bank: greedy })).status).toBe(400);
  expect((await transaction({ action: 'bank', requestId: 'trip-3:1' })).status).toBe(400);

  expect((await transaction({ action: 'temper', item: 'frost', requestId: 't-0' })).status).toBe(400);
  const cost = temperCost('training', 0)!;
  const both = await Promise.all(
    [1, 2].map(() => transaction({ action: 'temper', item: 'training', requestId: 't-1' })),
  );
  for (const r of both) {
    expect(r.body.temper).toEqual({ training: 1 });
    expect(r.body.resources.stone).toBe(12 - cost.resources.stone);
    expect(r.body.essence).toBe(120 - cost.essence);
  }
  for (let i = 1; i < TEMPER_MAX; i++)
    expect((await transaction({ action: 'temper', item: 'training', requestId: `t-1-${i}` })).status).toBe(
      200,
    );
  const done = await transaction({ action: 'temper', item: 'training', requestId: 't-2' });
  expect(done.status).toBe(400);
  const poor = await register(h);
  const none = await api(h, 'POST', '/internal/cave', {
    headers,
    body: { userId: poor.id, action: 'temper', item: 'training', requestId: 't-3' },
  });
  expect(none.status).toBe(400);
  // Selling leaves the essence alone.
  const sold = await transaction({ action: 'sell', requestId: 's-1' });
  expect(sold.body.essence).toBeGreaterThan(0);
  expect(sold.body.resources.iron).toBe(0);
});

it('cooks from the farm and the fish bag, eats once, and never touches fish that are kept', async () => {
  const p = await register(h);
  const go = (body: object) => api(h, 'POST', '/internal/cave', { headers, body: { userId: p.id, ...body } });
  const { db } = h.ctx;
  expect((await go({ action: 'cook', item: 'com_nam', requestId: 'cook-poor' })).status).toBe(400);
  expect((await go({ action: 'cook', item: 'pizza', requestId: 'cook-odd' })).status).toBe(400);

  const farm = await db.query<{ id: string }>(
    `INSERT INTO farms (user_id) VALUES ($1) ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id RETURNING id`,
    [p.id],
  );
  await db.query(
    `INSERT INTO farm_warehouse_items (farm_id, item_id, category, quantity) VALUES ($1, 'crop_rice', 'crop', 4)`,
    [farm.rows[0]!.id],
  );
  expect((await go({ action: 'load', requestId: 'look' })).body.pantry).toEqual({ crop_rice: 4, fish: 0 });

  // Pressed twice at once: one meal, paid once.
  const rice = { action: 'cook', item: 'com_nam', requestId: 'cook-rice' };
  const both = await Promise.all([go(rice), go(rice)]);
  expect(both.map((r) => r.status)).toEqual([200, 200]);
  expect(both[0]!.body).toMatchObject({ meal: 'com_nam', pantry: { crop_rice: 1 } });
  expect((await go({ action: 'cook', item: 'com_nam', requestId: 'cook-more' })).status).toBe(400);
  expect((await go({ action: 'eat', requestId: 'eat:trip-1' })).body.meal).toBeNull();

  // Three fish, of which one is a favourite and one is in the hand.
  for (const [size, held, dear] of [
    [40, false, true],
    [30, true, false],
    [20, false, false],
  ])
    await db.query(
      `INSERT INTO user_fish_inventory (user_id, species_id, size_cm, weight_kg, is_held, is_favorite)
       VALUES ($1, 'ca_ro', $2, 1, $3, $4)`,
      [p.id, size, held, dear],
    );
  expect((await go({ action: 'cook', item: 'ca_nuong', requestId: 'cook-fish' })).status).toBe(400);
  await db.query(
    `INSERT INTO user_fish_inventory (user_id, species_id, size_cm, weight_kg) VALUES ($1, 'ca_ro', 25, 1)`,
    [p.id],
  );
  expect((await go({ action: 'cook', item: 'ca_nuong', requestId: 'cook-fish-2' })).body.meal).toBe(
    'ca_nuong',
  );
  const left = await db.query<{ size_cm: string }>(
    'SELECT size_cm FROM user_fish_inventory WHERE user_id = $1 ORDER BY size_cm',
    [p.id],
  );
  expect(left.rows.map((r) => Number(r.size_cm))).toEqual([30, 40]);
});

it('writes the book, and honours the first fall of a guardian once; every fall counts for the day', async () => {
  const p = await register(h);
  const go = (body: object) => api(h, 'POST', '/internal/cave', { headers, body: { userId: p.id, ...body } });
  const page = { gems: ['ember', 'nonsense'], foes: ['slime'], reactions: ['steam'] };
  const first = await go({ action: 'lore', requestId: 'lore-1', lore: { ...page, cleared: 1 } });
  expect(first.status).toBe(200);
  expect(first.body.honours).toEqual([{ title: 'Người Dỗ Slime', item: 'furn_cave_moss', fame: 10 }]);
  expect(first.body.lore).toEqual({ gems: ['ember'], foes: ['slime'], reactions: ['steam'], guardians: [1] });
  const again = await go({
    action: 'lore',
    requestId: 'lore-2',
    lore: { gems: ['rime'], foes: ['bat'], reactions: [], cleared: 1 },
  });
  expect(again.body.honours).toBeUndefined();
  expect(again.body.lore).toMatchObject({ gems: ['ember', 'rime'], foes: ['slime', 'bat'], guardians: [1] });

  const owned = await h.ctx.db.query(
    `SELECT quantity FROM inventory_items WHERE user_id = $1 AND item_id = 'furn_cave_moss'`,
    [p.id],
  );
  expect(owned.rows).toEqual([{ quantity: 1 }]);
  const hub = await api(h, 'GET', '/daily', { token: p.token });
  expect(hub.body.quests.find((q: { id: string }) => q.id === 'dq_cave_1')).toMatchObject({
    progress: 1,
    completed: true,
  });
  expect(hub.body.streak.unlockedTitles).toEqual(['Người Dỗ Slime']);
  // The statue is nothing one can buy: others do not even see it.
  const stranger = await register(h);
  const shop = await api(h, 'GET', '/shop', { token: stranger.token });
  expect(JSON.stringify(shop.body)).not.toContain('furn_cave_moss');
});

it('keeps the best time of a week, ranks it, and honours the first of the week that is over', async () => {
  // A Wednesday: last week is over for everybody.
  const day = 86_400_000;
  const real = h.clock.now;
  h.clock.now = Date.parse(`${caveWeekKey(real)}T05:00:00Z`) + 2 * day;
  const week = caveWeekKey(h.ctx.now().getTime());
  const people = [await register(h), await register(h), await register(h)];
  const run = (id: string, ms: number, requestId: string, of = week) =>
    api(h, 'POST', '/internal/cave', {
      headers,
      body: { userId: id, action: 'weekly', requestId, weekly: { week: of, ms, weapon: 'iron' } },
    });
  const load = (id: string) =>
    api(h, 'POST', '/internal/cave', { headers, body: { userId: id, action: 'load', requestId: 'l' } });
  const [a, b, c] = people as [(typeof people)[0], (typeof people)[0], (typeof people)[0]];

  const first = await run(a.id, 300_000, 'week:1');
  expect(first.status).toBe(200);
  expect(first.body.essence).toBe(WEEK_ESSENCE);
  expect(first.body.honours).toMatchObject([{ title: 'Kẻ Vượt Thử Thách' }]);
  expect(first.body.weekly).toMatchObject({ week, mine: { ms: 300_000 } });
  // Slower does not count, faster does; the essence comes once a week, and asking twice is asking once.
  expect((await run(a.id, 400_000, 'week:2')).body.weekly.mine.ms).toBe(300_000);
  const faster = await run(a.id, 200_000, 'week:3');
  expect(faster.body).toMatchObject({ essence: WEEK_ESSENCE, weekly: { mine: { ms: 200_000 } } });
  expect(faster.body.honours).toBeUndefined();
  expect((await run(a.id, 100_000, 'week:3')).body.weekly.mine.ms).toBe(200_000);
  await run(b.id, 150_000, 'week:4');
  const seen = (await load(a.id)).body.weekly;
  expect(seen.top.findIndex((t: { ms: number }) => t.ms === 150_000)).toBeLessThan(
    seen.top.findIndex((t: { ms: number }) => t.ms === 200_000),
  );
  expect(seen.mine.place).toBe((await load(b.id)).body.weekly.mine.place + 1);

  // Too fast to be true, a week that is not, and nobody but the room.
  expect((await run(c.id, 5_000, 'week:5')).status).toBe(400);
  expect((await run(c.id, 90_000, 'week:6', '2020-01-06')).status).toBe(400);
  const before = weekBefore(week);
  await h.ctx.db.query('DELETE FROM cave_weekly WHERE week = $1', [before]);
  for (const [who, ms] of [
    [a, 200_000],
    [b, 100_000],
  ] as const)
    await h.ctx.db.query(`INSERT INTO cave_weekly (week, user_id, ms, weapon) VALUES ($1, $2, $3, 'iron')`, [
      before,
      who.id,
      ms,
    ]);
  // On Monday somebody who set out on Sunday may still come back, faster than all of them.
  h.clock.now -= 2 * day;
  expect((await load(b.id)).body.honours).toBeUndefined();
  expect((await run(a.id, 95_000, 'week:7', before)).status).toBe(200);
  h.clock.now += 2 * day;
  expect((await load(b.id)).body.honours).toMatchObject([{ title: 'Á Quân Hang Tuần', fame: 20 }]);
  expect((await load(a.id)).body.honours).toMatchObject([{ title: 'Quán Quân Hang Tuần', fame: 30 }]);
  expect((await load(b.id)).body.honours).toBeUndefined();
  expect((await load(c.id)).body.weekly).toMatchObject({ mine: null });
  expect((await load(c.id)).body.weekly.last).toBeTruthy();
  // Somebody who stays away for weeks still gets what is theirs.
  await h.ctx.db.query(
    `INSERT INTO cave_weekly (week, user_id, ms, weapon) VALUES ('2026-06-01', $1, 90000, 'iron')`,
    [c.id],
  );
  expect((await load(c.id)).body.honours).toMatchObject([{ title: 'Quán Quân Hang Tuần' }]);
  expect((await load(c.id)).body.honours).toBeUndefined();
  h.clock.now = real;
});

it('tells the rooms who is of the same party, and nobody else', async () => {
  const [a, b] = [await register(h), await register(h)];
  const party = (body: object, secret = headers) =>
    api(h, 'POST', '/internal/party', { headers: secret, body });
  expect((await party({ userId: a.id })).body).toEqual({ members: [] });
  const group = await h.ctx.db.query<{ id: string }>(
    'INSERT INTO resident_parties(leader_id) VALUES($1) RETURNING id',
    [a.id],
  );
  for (const p of [a, b])
    await h.ctx.db.query('INSERT INTO resident_party_members(user_id,party_id) VALUES($1,$2)', [
      p.id,
      group.rows[0]!.id,
    ]);
  const { members } = (await party({ userId: b.id })).body;
  expect(members.map((m: { id: string }) => m.id).sort()).toEqual([a.id, b.id].sort());
  expect(Object.keys(members[0]).sort()).toEqual(['id', 'name']);
  expect((await party({ userId: b.id }, { 'x-internal-secret': 'wrong' })).status).toBe(403);
});

it('keeps the techniques somebody chose, sells each form once, and gives seals only for falls in the Abyss', async () => {
  const p = await register(h);
  const go = (body: object) =>
    api(h, 'POST', '/internal/cave', {
      headers,
      body: { userId: p.id, requestId: crypto.randomUUID(), ...body },
    });
  expect((await go({ action: 'load' })).body.arts).toMatchObject({ forms: [], seals: [], depth: {} });
  // Whoever claims more than they have gets only what is theirs: nobody is born with a technique.
  const wish = { set: ['heal', 'rain', 'step', 'wave'], form: { heal: 'a' }, seals: [1, 2] };
  expect((await go({ action: 'arts', arts: wish })).body.arts).toMatchObject({
    set: [],
    form: {},
    seals: [],
  });
  await h.ctx.db.query('UPDATE cave_accounts SET essence = $2 WHERE user_id = $1', [p.id, FORM_COST * 2]);
  expect((await go({ action: 'form', item: 'heal:a' })).status).toBe(400);
  await h.ctx.db.query('UPDATE cave_accounts SET arts = $2 WHERE user_id = $1', [
    p.id,
    JSON.stringify({ known: { heal: 1, step: 2 } }),
  ]);
  const chosen = await go({ action: 'arts', arts: wish });
  expect(chosen.body.arts).toMatchObject({ set: ['heal', 'step'], form: {}, seals: [] });
  await h.ctx.db.query('UPDATE cave_accounts SET essence = 0 WHERE user_id = $1', [p.id]);
  expect((await go({ action: 'form', item: 'heal:a' })).status).toBe(400);
  await h.ctx.db.query('UPDATE cave_accounts SET essence = $2 WHERE user_id = $1', [p.id, FORM_COST * 2]);
  const learn = { action: 'form', item: 'heal:a', requestId: 'form-1' };
  await Promise.all([go(learn), go(learn)]);
  const learnt = await go({ action: 'load' });
  expect(learnt.body).toMatchObject({ essence: FORM_COST, arts: { forms: ['heal:a'], form: { heal: 'a' } } });
  for (const item of ['heal:a', 'heal:c', 'slash:a', 'x'])
    expect((await go({ action: 'form', item })).status).toBe(400);
  expect((await go({ action: 'load' })).body.essence).toBe(FORM_COST);

  const page = { gems: [], foes: [], reactions: [], cleared: 2 };
  // No step can be left out.
  expect((await go({ action: 'lore', lore: { ...page, depth: 2 } })).body.arts.depth).toEqual({});
  const first = await go({ action: 'lore', lore: { ...page, depth: 1 } });
  expect(first.body.arts.depth).toEqual({ 2: 1 });
  expect(first.body.essence).toBe(FORM_COST + abyssFirst(1));
  expect(first.body.honours).toMatchObject([ABYSS_TITLES.first]);
  const again = await go({ action: 'lore', lore: { ...page, depth: 1 } });
  expect(again.body.essence).toBe(FORM_COST + abyssFirst(1));
  expect(again.body.honours).toBeUndefined();
  expect((await go({ action: 'arts', arts: { seals: [2, 3] } })).body.arts.seals).toEqual([2]);
  expect((await go({ action: 'arts', arts: { set: ['bolt'] } })).body.arts).toMatchObject({
    seals: [2],
    form: { heal: 'a' },
  });
});

it('lets things fall from a guardian once for each fall, and manuals go into a weapon', async () => {
  const p = await register(h);
  const go = (body: object) =>
    api(h, 'POST', '/internal/cave', {
      headers,
      body: { userId: p.id, requestId: crypto.randomUUID(), ...body },
    });
  const lore = { gems: [], foes: [], reactions: [], cleared: 4 };
  const { rng } = h.ctx;
  try {
    h.ctx.rng = () => 0;
    const fell = { action: 'lore', lore, requestId: 'fall-1' };
    expect((await go(fell)).body).toMatchObject({
      arts: { known: { bolt: 1 }, set: ['bolt'], manuals: 1 },
      drops: [
        { kind: 'art', id: 'bolt', level: 1 },
        { kind: 'manual', have: 1 },
        { kind: 'soul', id: 'seraph' },
      ],
    });
    // Asked twice, it falls once.
    const again = await go(fell);
    expect(again.body.drops).toBeUndefined();
    expect(again.body.arts).toMatchObject({
      known: { bolt: 1 },
      manuals: 1,
      souls: ['seraph'],
      soul: 'seraph',
    });
    h.ctx.rng = () => 0.5;
    expect((await go({ action: 'lore', lore })).body.drops).toBeUndefined();
    // A page without a fall brings nothing, whatever the luck.
    h.ctx.rng = () => 0;
    expect((await go({ action: 'lore', lore: { ...lore, cleared: undefined } })).body.drops).toBeUndefined();
  } finally {
    h.ctx.rng = rng;
  }
  expect((await go({ action: 'study', item: 'frost' })).status).toBe(400);
  const studied = await go({ action: 'study', item: 'training' });
  expect(studied.body.arts).toMatchObject({ manuals: 0, mastery: { training: 1 } });
  expect((await go({ action: 'study', item: 'training' })).status).toBe(400);
  const kinds = await go({ action: 'arts', arts: { kinds: { training: 'ice', frost: 'fire' } } });
  expect(kinds.body.arts.kinds).toEqual({ training: 'ice' });
  // Nobody gets a soul by asking for it.
  const other = await register(h);
  const asked = await go({ userId: other.id, action: 'arts', arts: { soul: 'seraph' } });
  expect(asked.body.arts).toMatchObject({ souls: [], soul: null });
});

it('thanks whoever brought the guardian down, once an evening, and names them once', async () => {
  const p = await register(h);
  const go = (requestId: string) =>
    api(h, 'POST', '/internal/cave', { headers, body: { userId: p.id, action: 'world', requestId } });
  const first = await go('world:2026-12-26');
  expect(first.body).toMatchObject({ essence: WORLD_BOSS.essence, honours: [WORLD_BOSS_TITLE] });
  const twice = await go('world:2026-12-26');
  expect(twice.body.essence).toBe(WORLD_BOSS.essence);
  expect(twice.body.honours).toBeUndefined();
  const next = await go('world:2026-12-27');
  expect(next.body.essence).toBe(WORLD_BOSS.essence * 2);
  expect(next.body.honours).toBeUndefined();
});
