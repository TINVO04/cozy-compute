import {
  CAVE_MAX_FLOOR,
  CAVE_POTION,
  CAVE_RESOURCES,
  CAVE_SWORD_LADDER,
  CAVE_WEAPONS,
  caveSaleValue,
  emptyCaveResources,
  getCaveWeapon,
  type CaveAccount,
  type CaveResource,
  type CaveTransactionAction,
  type CaveWeapon,
} from '@cozy/game-data';
import type { AppContext } from '../context.js';
import { withTx, type Queryable } from '../db.js';
import { badRequest } from '../errors.js';
import { postLedger } from '../ledger.js';
import { resolvedAppearance } from './players.js';

export interface CaveTransaction {
  userId: string;
  action: CaveTransactionAction;
  requestId: string;
  item?: string;
  quantity?: number;
  floor?: number;
  bonusPotion?: boolean;
}

interface CaveAccountRow {
  weapon: CaveWeapon;
  stone: number;
  iron: number;
  crystal: number;
  obsidian: number;
  void_shard: number;
  potions: number;
  highest_floor: number;
}

export type CaveTransactionResult = CaveAccount & { coinDelta?: number };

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
      `SELECT weapon, stone, iron, crystal, obsidian, void_shard, potions, highest_floor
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
             obsidian = $6, void_shard = $7, potions = $8, highest_floor = $9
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
    return { ...account, arms, coinDelta };
  });
}
