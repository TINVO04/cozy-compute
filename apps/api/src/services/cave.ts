import {
  CAVE_MAX_FLOOR,
  CAVE_POTION,
  CAVE_RESOURCES,
  BAG_ESSENCE_MAX,
  CAVE_SWORD_LADDER,
  CAVE_WEAPONS,
  CAVE_REGIONS,
  CAVE_DISHES,
  CAVE_TROPHIES,
  canCook,
  caveDish,
  LORE_SIZE,
  LORE_TITLE,
  loreCount,
  mergeLore,
  caveWeekKey,
  weekBefore,
  weeklyTrip,
  WEEK_ESSENCE,
  WEEK_PLACES,
  WEEK_TITLE,
  canPay,
  caveSaleValue,
  emptyCaveResources,
  getCaveWeapon,
  regionHaul,
  TEMPER_MAX,
  temperCost,
  type CaveAccount,
  ABYSS_MAX,
  ABYSS_TITLES,
  abyssFirst,
  caveArts,
  chooseArts,
  FORM_COST,
  WORLD_BOSS,
  WORLD_BOSS_TITLE,
  rollDrops,
  study,
  type CaveDrop,
  type ArtsChoice,
  type CaveArts,
  type CaveBanking,
  type CaveDish,
  type CaveLore,
  type CaveResource,
  type CaveTransactionAction,
  type CaveWeapon,
  type CaveWeekBoard,
} from '@cozy/game-data';
import type { AppContext } from '../context.js';
import { withTx, type Queryable, type Tx } from '../db.js';
import { badRequest } from '../errors.js';
import { postLedger } from '../ledger.js';
import { invalidateDailyHubCache } from './daily.js';
import { takeFarmItem } from './farm-core.js';
import { resolvedAppearance } from './players.js';

export interface CaveTransaction {
  userId: string;
  action: CaveTransactionAction;
  requestId: string;
  item?: string;
  quantity?: number;
  floor?: number;
  bonusPotion?: boolean;
  bank?: CaveBanking;
  lore?: CaveLorePage;
  weekly?: { week: string; ms: number; weapon: string };
  arts?: Partial<Record<keyof ArtsChoice, unknown>>;
}

/** Potions one bag may bring: one from the chest of each guardian. */
export const TRIP_POTIONS = CAVE_REGIONS.length;
/** So many times as much falls from guardians where the game is only being tried out. */
const DROP_LUCK = Math.max(1, Number(process.env.CAVE_DROP_LUCK) || 1);
/** No bag holds more of any ore than the whole cave gives in two days: a way may begin on one and end on the next. */
const bankLimit = (id: CaveResource): number =>
  2 * CAVE_REGIONS.reduce((sum, { region }) => sum + regionHaul(region)[id], 0);

interface CaveAccountRow {
  weapon: CaveWeapon;
  stone: number;
  iron: number;
  crystal: number;
  obsidian: number;
  void_shard: number;
  potions: number;
  highest_floor: number;
  essence: number;
  temper: Partial<Record<CaveWeapon, number>>;
  meal: string | null;
  lore: Partial<CaveLore>;
  arts: Partial<CaveArts>;
}

/** What one expedition adds to the book. */
export interface CaveLorePage {
  gems: string[];
  foes: string[];
  reactions: string[];
  cleared?: number;
  /** How deep in the Abyss that was. */
  depth?: number;
}
/** What a page of the book brought, to be told once. */
export interface CaveHonour {
  title: string;
  item?: string;
  fame: number;
}

export type CaveTransactionResult = CaveAccount & {
  coinDelta?: number;
  honours?: CaveHonour[];
  /** What fell from a guardian, to be shown once. */
  drops?: CaveDrop[];
};

/** Fish that may go into the pot: none that is held, kept, or swimming at home. */
const SPARE_FISH = 'user_id = $1 AND NOT is_held AND NOT is_favorite AND aquarium_slot IS NULL';
const CROPS = [...new Set(CAVE_DISHES.flatMap((d) => Object.keys(d.crops)))];

async function pantryOf(tx: Queryable, userId: string): Promise<Record<string, number>> {
  const crops = await tx.query<{ item_id: string; quantity: number }>(
    `SELECT w.item_id, w.quantity FROM farm_warehouse_items w JOIN farms f ON f.id = w.farm_id
     WHERE f.user_id = $1 AND w.item_id = ANY($2)`,
    [userId, CROPS],
  );
  const fish = await tx.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM user_fish_inventory WHERE ${SPARE_FISH}`,
    [userId],
  );
  return { ...Object.fromEntries(crops.rows.map((r) => [r.item_id, r.quantity])), fish: fish.rows[0]!.n };
}

async function cook(tx: Queryable, userId: string, dish: CaveDish) {
  if (!canCook(dish, await pantryOf(tx, userId)))
    throw badRequest('pantry_empty', 'Chưa đủ nguyên liệu trong kho.');
  const farm = await tx.query<{ id: string }>('SELECT id FROM farms WHERE user_id = $1', [userId]);
  for (const [item, n] of Object.entries(dish.crops)) await takeFarmItem(tx, farm.rows[0]!.id, item, n);
  if (!dish.fish) return;
  const taken = await tx.query(
    `DELETE FROM user_fish_inventory WHERE id IN (
       SELECT id FROM user_fish_inventory WHERE ${SPARE_FISH}
       ORDER BY size_cm, caught_at LIMIT $2 FOR UPDATE)`,
    [userId, dish.fish],
  );
  if (taken.rowCount !== dish.fish) throw badRequest('pantry_empty', 'Chưa đủ cá để nấu.');
}

/** Something to be called, and something to put up at home. Each only once. */
async function honour(tx: Tx, userId: string, key: string, h: CaveHonour) {
  await tx.query(
    `INSERT INTO daily_streaks (user_id, unlocked_titles) VALUES ($1, jsonb_build_array($2::text))
     ON CONFLICT (user_id) DO UPDATE
       SET unlocked_titles = CASE WHEN daily_streaks.unlocked_titles @> jsonb_build_array($2::text)
         THEN daily_streaks.unlocked_titles
         ELSE daily_streaks.unlocked_titles || jsonb_build_array($2::text) END,
       updated_at = now()`,
    [userId, h.title],
  );
  if (h.item)
    await tx.query(
      `INSERT INTO inventory_items (user_id, item_id, quantity) VALUES ($1, $2, 1)
       ON CONFLICT (user_id, item_id) DO NOTHING`,
      [userId, h.item],
    );
  await postLedger(tx, {
    userId,
    currency: 'fame',
    amount: h.fame,
    reason: 'cave_honour',
    referenceId: key,
    idempotencyKey: `cave_honour:${userId}:${key}`,
  });
}

/** Nobody fights through six rooms faster than this. */
const WEEK_FASTEST_MS = 45_000;

/**
 * Whoever was among the first three of a week whose board is closed hears of it the next time they come by, however late.
 * `open` is the first week that may still get a time.
 */
async function honourPastWeeks(tx: Tx, userId: string, open: string): Promise<CaveHonour[]> {
  const mine = await tx.query<{ week: string; ms: number; at: string }>(
    `UPDATE cave_weekly SET honoured = true WHERE user_id = $1 AND week < $2 AND NOT honoured
     RETURNING week::text AS week, ms, finished_at::text AS at`,
    [userId, open],
  );
  const out: CaveHonour[] = [];
  for (const { week, ms, at } of mine.rows) {
    const ahead = await tx.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM cave_weekly WHERE week = $1 AND (ms, finished_at) < ($2, $3::timestamptz)`,
      [week, ms, at],
    );
    const place = WEEK_PLACES[ahead.rows[0]!.n];
    if (!place) continue;
    await honour(tx, userId, `week:${week}`, place);
    out.push({ ...place });
  }
  return out;
}

async function weekBoard(tx: Queryable, userId: string, week: string): Promise<CaveWeekBoard> {
  const top = await tx.query<{ name: string; weapon: CaveWeapon; ms: number }>(
    `SELECT p.display_name AS name, w.weapon, w.ms FROM cave_weekly w JOIN profiles p ON p.user_id = w.user_id
     WHERE w.week = $1 ORDER BY w.ms, w.finished_at LIMIT 5`,
    [week],
  );
  const rest = await tx.query<{ n: number; ms: number | null; place: number | null; last: string | null }>(
    `SELECT (SELECT count(*)::int FROM cave_weekly WHERE week = $1) AS n, m.ms,
            CASE WHEN m.ms IS NULL THEN NULL ELSE 1 + (SELECT count(*)::int FROM cave_weekly a
              WHERE a.week = $1 AND (a.ms, a.finished_at) < (m.ms, m.finished_at)) END AS place,
            (SELECT p.display_name FROM cave_weekly l JOIN profiles p ON p.user_id = l.user_id
              WHERE l.week = $3 ORDER BY l.ms, l.finished_at LIMIT 1) AS last
     FROM (SELECT 1) one LEFT JOIN cave_weekly m ON m.week = $1 AND m.user_id = $2`,
    [week, userId, weekBefore(week)],
  );
  const { n, ms, place, last } = rest.rows[0]!;
  return { week, mine: ms && place ? { ms, place } : null, finishers: n, top: top.rows, last };
}

/**
 * The weapons somebody has: the bamboo sword, what is in the bag, and of the six swords every one below the best. The rest
 * make no ladder; a bow says nothing about owning a spear.
 */
async function armsOf(tx: Queryable, userId: string, inHand: CaveWeapon): Promise<CaveWeapon[]> {
  const bag = await tx.query<{ item_id: string }>(
    `SELECT item_id FROM inventory_items WHERE user_id = $1 AND quantity > 0 AND item_id = ANY($2)`,
    [userId, CAVE_WEAPONS.map((w) => w.swordItemId)],
  );
  const bought = new Set(bag.rows.map((r) => r.item_id));
  const has = CAVE_WEAPONS.map((w, i) => i === 0 || w.id === inHand || bought.has(w.swordItemId));
  const best = has.slice(0, CAVE_SWORD_LADDER).lastIndexOf(true);
  return CAVE_WEAPONS.filter((_, i) => has[i] || i <= best).map((w) => w.id);
}

/** Makes sure these weapons are really in the bag, where the wardrobe looks for them. */
export async function bagWeapons(tx: Queryable, userId: string, weapons: readonly CaveWeapon[]) {
  await tx.query(
    `INSERT INTO inventory_items (user_id, item_id, quantity) SELECT $1, unnest($2::text[]), 1
     ON CONFLICT (user_id, item_id) DO UPDATE SET quantity = 1 WHERE inventory_items.quantity < 1`,
    [userId, weapons.map((id) => getCaveWeapon(id).swordItemId)],
  );
}

/** Called only by the trusted simulation, never by a browser. Inventory and ledger commit together. */
export async function caveTransaction(ctx: AppContext, b: CaveTransaction): Promise<CaveTransactionResult> {
  return withTx(ctx.db, async (tx) => {
    await tx.query('SELECT user_id FROM balances WHERE user_id = $1 FOR UPDATE', [b.userId]);
    await tx.query('INSERT INTO cave_accounts (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [b.userId]);
    const result = await tx.query<CaveAccountRow>(
      `SELECT weapon, stone, iron, crystal, obsidian, void_shard, potions, highest_floor, essence, temper, meal, lore, arts
       FROM cave_accounts WHERE user_id = $1 FOR UPDATE`,
      [b.userId],
    );
    const row = result.rows[0]!;
    const account: CaveAccount = {
      weapon: row.weapon,
      resources: {
        stone: row.stone,
        iron: row.iron,
        crystal: row.crystal,
        obsidian: row.obsidian,
        void_shard: row.void_shard,
      },
      coin: 0,
      potions: row.potions,
      highestFloor: row.highest_floor,
      essence: row.essence,
      temper: { ...row.temper },
      meal: caveDish(row.meal)?.id ?? null,
      lore: mergeLore(row.lore, null),
      arts: caveArts(row.arts),
    };
    let arms = await armsOf(tx, b.userId, account.weapon);
    // Older accounts have the weapon in hand on this record only, and the lesser swords nowhere at all.
    await bagWeapons(tx, b.userId, arms);

    // Keep Cave weapon synced with any sword bought/equipped in Town Sword Shop or Backpack
    const equippedSwordRes = await tx.query<{ item_id: string }>(
      `SELECT item_id FROM inventory_items WHERE user_id = $1 AND equipped_slot = 'sword' AND quantity > 0 LIMIT 1`,
      [b.userId],
    );
    const equippedSwordId = equippedSwordRes.rows[0]?.item_id;
    const syncedWeapon = equippedSwordId
      ? CAVE_WEAPONS.find((w) => w.swordItemId === equippedSwordId)
      : undefined;
    if (b.action === 'load' && syncedWeapon && syncedWeapon.id !== account.weapon) {
      account.weapon = syncedWeapon.id;
      await tx.query('UPDATE cave_accounts SET weapon = $2 WHERE user_id = $1', [b.userId, account.weapon]);
    }

    let publishAppearanceAfterTx = false;
    let coinDelta = 0;
    const thisWeek = caveWeekKey(ctx.now().getTime());
    const drops: CaveDrop[] = [];
    /** What the guardian of a region has with it, or, for 0, the one of the world. */
    const plunder = (region: number) => {
      const found = rollDrops(account.arts!, region, () => ctx.rng() / DROP_LUCK);
      account.arts = found.arts;
      account.essence! += found.essence;
      drops.push(...found.drops);
    };
    // Whoever set out on Sunday may come back on Monday; until that is over, last week is not decided.
    const openWeek = caveWeekKey(ctx.now().getTime() - 86_400_000);
    const honours: CaveHonour[] = b.action === 'load' ? await honourPastWeeks(tx, b.userId, openWeek) : [];
    const previous = await tx.query(
      'SELECT 1 FROM cave_transactions WHERE user_id = $1 AND request_id = $2',
      [b.userId, b.requestId],
    );
    if (b.action !== 'load' && !previous.rowCount) {
      let amount = 0;
      let boughtSwordItemId: string | null = null;

      if (b.action === 'buy') {
        const weapon = CAVE_WEAPONS.find((w) => w.id === b.item);
        if (!weapon) throw badRequest('weapon_invalid', 'Vũ khí không hợp lệ.');
        if (weapon.id === account.weapon) {
          throw badRequest('weapon_owned', 'Bạn đang trang bị vũ khí này rồi.');
        }
        // What is owned is taken up for nothing.
        if (!arms.includes(weapon.id)) {
          amount = -weapon.price;
          // A better sword brings the lesser ones of the ladder with it.
          arms = await armsOf(tx, b.userId, weapon.id);
          await bagWeapons(tx, b.userId, arms);
        }
        account.weapon = weapon.id;
        boughtSwordItemId = weapon.swordItemId;
        publishAppearanceAfterTx = true;
      } else if (b.action === 'buy_potion') {
        const qty = b.quantity ?? 1;
        if (!Number.isInteger(qty) || qty < 1 || qty > CAVE_POTION.maxStack) {
          throw badRequest('potion_invalid', 'Số lượng Bình Huyết Ngọc không hợp lệ.');
        }
        if (account.potions + qty > CAVE_POTION.maxStack) {
          throw badRequest('potion_full', `Túi chỉ chứa tối đa ${CAVE_POTION.maxStack} Bình Huyết Ngọc.`);
        }
        amount = -(CAVE_POTION.price * qty);
        account.potions += qty;
      } else if (b.action === 'use_potion') {
        if (account.potions < 1) {
          throw badRequest('no_potion', 'Bạn đã hết Bình Huyết Ngọc.');
        }
        account.potions -= 1;
      } else if (b.action === 'sell') {
        amount = caveSaleValue(account.resources);
        if (!amount) throw badRequest('empty_bag', 'Bạn chưa có tài nguyên để bán.');
        account.resources = emptyCaveResources();
      } else if (b.action === 'progress') {
        if (!Number.isInteger(b.floor) || b.floor! < 1 || b.floor! > CAVE_MAX_FLOOR) {
          throw badRequest('floor_invalid', 'Tầng hang không hợp lệ.');
        }
        if (b.floor! > account.highestFloor) {
          account.highestFloor = b.floor!;
        }
      } else if (b.action === 'bank') {
        const bag = b.bank;
        if (
          !bag ||
          bag.essence > BAG_ESSENCE_MAX ||
          CAVE_RESOURCES.some((r) => bag.resources[r.id] > bankLimit(r.id))
        )
          throw badRequest('bank_invalid', 'Túi đồ không hợp lệ.');
        for (const { id } of CAVE_RESOURCES) account.resources[id] += bag.resources[id];
        account.essence! += bag.essence;
        account.potions = Math.max(
          account.potions,
          Math.min(CAVE_POTION.maxStack, account.potions + bag.potions),
        );
      } else if (b.action === 'temper') {
        const id = b.item ?? '';
        if (!arms.includes(id)) throw badRequest('weapon_missing', 'Bạn chưa có vũ khí này.');
        const level = account.temper![id] ?? 0;
        const cost = temperCost(id, level);
        if (level >= TEMPER_MAX || !cost)
          throw badRequest('temper_done', 'Vũ khí này đã tôi luyện tới bậc cao nhất.');
        if (!canPay({ resources: account.resources, essence: account.essence! }, cost))
          throw badRequest('temper_poor', 'Chưa đủ nguyên liệu để tôi luyện.');
        for (const r of CAVE_RESOURCES) account.resources[r.id] -= cost.resources[r.id];
        account.essence! -= cost.essence;
        account.temper![id] = level + 1;
      } else if (b.action === 'world') {
        // They have helped to bring down the guardian of the world.
        account.essence! += WORLD_BOSS.essence;
        plunder(0);
        const before = await tx.query(
          `SELECT 1 FROM cave_transactions WHERE user_id = $1 AND request_id LIKE 'world:%' LIMIT 1`,
          [b.userId],
        );
        if (!before.rowCount) {
          honours.push(WORLD_BOSS_TITLE);
          await honour(tx, b.userId, 'world', WORLD_BOSS_TITLE);
        }
      } else if (b.action === 'arts') {
        if (!b.arts) throw badRequest('arts_invalid', 'Lựa chọn không hợp lệ.');
        account.arts = chooseArts(account.arts!, b.arts as Partial<ArtsChoice>);
      } else if (b.action === 'study') {
        const learnt = arms.includes(b.item ?? '') ? study(account.arts!, b.item!) : null;
        if (!learnt)
          throw badRequest('study_invalid', 'Cần một quyển Binh Pháp và vũ khí còn luyện được tiếp.');
        account.arts = learnt;
      } else if (b.action === 'form') {
        const arts = account.arts!;
        if (!arts.known[b.item?.split(':')[0] as keyof typeof arts.known])
          throw badRequest('form_unknown', 'Chưa có ấn của chiêu này.');
        const learnt = caveArts({ ...arts, forms: [...arts.forms, b.item] });
        if (arts.forms.includes(b.item ?? ''))
          throw badRequest('form_known', 'Bạn đã luyện biến chiêu này rồi.');
        if (!learnt.forms.includes(b.item ?? ''))
          throw badRequest('form_invalid', 'Không có biến chiêu này.');
        if (account.essence! < FORM_COST) throw badRequest('form_poor', 'Chưa đủ Tinh Túy Ngọc.');
        account.essence! -= FORM_COST;
        const [skill, side] = b.item!.split(':');
        account.arts = chooseArts(learnt, { form: { ...arts.form, [skill!]: side } });
      } else if (b.action === 'cook') {
        const dish = caveDish(b.item);
        if (!dish) throw badRequest('dish_invalid', 'Bếp không biết nấu món này.');
        if (account.meal) throw badRequest('meal_waiting', 'Món nấu trước còn nóng, xuống hang ăn đã.');
        await cook(tx, b.userId, dish);
        account.meal = dish.id;
      } else if (b.action === 'eat') {
        account.meal = null;
      } else if (b.action === 'lore') {
        const page = b.lore;
        if (!page) throw badRequest('lore_invalid', 'Trang sổ không hợp lệ.');
        const had = account.lore!;
        const lore = mergeLore(had, {
          gems: page.gems as CaveLore['gems'],
          foes: page.foes,
          reactions: page.reactions as CaveLore['reactions'],
          guardians: page.cleared ? [page.cleared] : [],
        });
        account.lore = lore;
        if (page.cleared) {
          await tx.query('INSERT INTO cave_clears (user_id, request_id, region) VALUES ($1, $2, $3)', [
            b.userId,
            b.requestId,
            page.cleared,
          ]);
          const trophy = CAVE_TROPHIES[page.cleared - 1]!;
          if (!had.guardians.includes(page.cleared))
            honours.push({ title: trophy.title, item: trophy.itemId, fame: trophy.fame });
          const arts = account.arts!;
          const depth = Math.min(ABYSS_MAX, page.depth ?? 0);
          // One step at a time, as the gate lets them.
          if (depth && depth === (arts.depth[page.cleared] ?? 0) + 1) {
            const first = !Object.keys(arts.depth).length;
            account.arts = caveArts({ ...arts, depth: { ...arts.depth, [page.cleared]: depth } });
            account.essence! += abyssFirst(depth);
            if (first) honours.push(ABYSS_TITLES.first);
            if (CAVE_REGIONS.every(({ region }) => account.arts!.depth[region] === ABYSS_MAX))
              honours.push(ABYSS_TITLES.all);
          }
        }
        if (page.cleared) plunder(page.cleared);
        if (loreCount(lore) === LORE_SIZE && loreCount(had) < LORE_SIZE) honours.push(LORE_TITLE);
        for (const h of honours)
          await honour(tx, b.userId, h.item ?? (h === LORE_TITLE ? 'book' : `abyss:${h.title}`), h);
      } else if (b.action === 'weekly') {
        const run = b.weekly;
        if (!run || ![thisWeek, openWeek].includes(run.week) || run.ms < WEEK_FASTEST_MS)
          throw badRequest('week_invalid', 'Lượt thử thách không hợp lệ.');
        const had = await tx.query<{ week: string }>(
          'SELECT week::text AS week FROM cave_weekly WHERE user_id = $1',
          [b.userId],
        );
        if (!had.rows.some((r) => r.week === run.week)) account.essence! += WEEK_ESSENCE;
        await tx.query(
          `INSERT INTO cave_weekly (week, user_id, ms, weapon, finished_at) VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (week, user_id) DO UPDATE
             SET ms = EXCLUDED.ms, weapon = EXCLUDED.weapon, finished_at = EXCLUDED.finished_at
             WHERE cave_weekly.ms > EXCLUDED.ms`,
          [run.week, b.userId, run.ms, run.weapon, ctx.now()],
        );
        // Its guardian counts for the day like any other.
        await tx.query('INSERT INTO cave_clears (user_id, request_id, region) VALUES ($1, $2, $3)', [
          b.userId,
          b.requestId,
          weeklyTrip(run.week).region,
        ]);
        plunder(weeklyTrip(run.week).region);
        if (!had.rowCount) {
          honours.push(WEEK_TITLE);
          await honour(tx, b.userId, 'week', WEEK_TITLE);
        }
      } else if (b.action === 'loot') {
        if (b.item === 'potion') {
          if (!Number.isInteger(b.quantity) || b.quantity! < 1 || b.quantity! > 3) {
            throw badRequest('loot_invalid', 'Vật phẩm không hợp lệ.');
          }
          account.potions = Math.min(CAVE_POTION.maxStack, account.potions + b.quantity!);
        } else {
          if (
            !CAVE_RESOURCES.some((r) => r.id === b.item) ||
            !Number.isInteger(b.quantity) ||
            b.quantity! < 1 ||
            b.quantity! > 20
          ) {
            throw badRequest('loot_invalid', 'Vật phẩm không hợp lệ.');
          }
          account.resources[b.item as CaveResource] += b.quantity!;
          if (b.bonusPotion) {
            account.potions = Math.min(CAVE_POTION.maxStack, account.potions + 1);
          }
        }
      } else {
        throw badRequest('action_invalid', 'Hành động hang ngọc không hợp lệ.');
      }

      if (amount) {
        coinDelta = amount;
        await postLedger(tx, {
          userId: b.userId,
          currency: 'coin',
          amount,
          reason: `cave_${b.action}`,
          idempotencyKey: `cave:${b.userId}:${b.requestId}`,
        });
      }

      if (boughtSwordItemId) {
        await tx.query(
          'UPDATE inventory_items SET equipped_slot = NULL WHERE user_id = $1 AND equipped_slot = $2',
          [b.userId, 'sword'],
        );
        await tx.query(
          `INSERT INTO inventory_items (user_id, item_id, quantity, equipped_slot)
           VALUES ($1, $2, 1, 'sword')
           ON CONFLICT (user_id, item_id) DO UPDATE SET equipped_slot = 'sword'`,
          [b.userId, boughtSwordItemId],
        );
      }

      await tx.query(
        `UPDATE cave_accounts
         SET weapon = $2, stone = $3, iron = $4, crystal = $5,
             obsidian = $6, void_shard = $7, potions = $8, highest_floor = $9,
             essence = $10, temper = $11, meal = $12, lore = $13, arts = $14
         WHERE user_id = $1`,
        [
          b.userId,
          account.weapon,
          account.resources.stone,
          account.resources.iron,
          account.resources.crystal,
          account.resources.obsidian,
          account.resources.void_shard,
          account.potions,
          account.highestFloor,
          account.essence,
          JSON.stringify(account.temper),
          account.meal,
          JSON.stringify(account.lore),
          JSON.stringify(account.arts),
        ],
      );
      await tx.query('INSERT INTO cave_transactions (user_id, request_id) VALUES ($1,$2)', [
        b.userId,
        b.requestId,
      ]);
    }
    const balance = await tx.query<{ coin: number }>('SELECT coin FROM balances WHERE user_id=$1', [
      b.userId,
    ]);
    account.coin = balance.rows[0]!.coin;
    if (publishAppearanceAfterTx) {
      const appearance = await resolvedAppearance(tx, b.userId);
      await ctx.redis.publish('player:appearance', JSON.stringify({ userId: b.userId, appearance }));
    }
    account.pantry = await pantryOf(tx, b.userId);
    account.weekly = await weekBoard(tx, b.userId, thisWeek);
    if (b.action === 'lore' || b.action === 'weekly') await invalidateDailyHubCache(ctx, b.userId);
    return {
      ...account,
      arms,
      coinDelta,
      ...(honours.length ? { honours } : {}),
      ...(drops.length ? { drops } : {}),
    };
  });
}
