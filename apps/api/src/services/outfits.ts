import {
  changeWear,
  dressed,
  isWearPlace,
  MAX_OUTFITS,
  sanitizeAppearance,
  personOf,
  WEAR_PLACES,
  wornInstead,
  type Outfit,
} from '@cozy/game-data';
import type { AppContext } from '../context.js';
import { withTx, type Queryable, type Tx } from '../db.js';
import { badRequest, notFound } from '../errors.js';
import { ownsClothes, resolvedAppearance } from './players.js';

const PLACES = Object.keys(WEAR_PLACES);

interface Row {
  slot: number;
  name: string;
  wear: string[];
  items: string[];
}

/** The outfits somebody has put away, by number. */
export async function outfitsOf(q: Queryable, userId: string): Promise<Outfit[]> {
  const r = await q.query<Row>(
    'SELECT slot, name, wear, items FROM outfits WHERE user_id = $1 ORDER BY slot',
    [userId],
  );
  return r.rows;
}

/** The accessories somebody has on. */
async function wornBy(q: Queryable, userId: string): Promise<string[]> {
  const r = await q.query<{ item_id: string }>(
    'SELECT item_id FROM inventory_items WHERE user_id = $1 AND equipped_slot = ANY($2) ORDER BY item_id',
    [userId, PLACES],
  );
  return r.rows.map((row) => row.item_id);
}

/** Puts away what is worn right now, as the server knows it: the clothes and every accessory. */
export async function keepOutfit(ctx: AppContext, userId: string, slot: number, name: string) {
  if (!Number.isInteger(slot) || slot < 1 || slot > MAX_OUTFITS)
    throw badRequest('outfit_slot', 'Tủ không có ngăn này.');
  await withTx(ctx.db, async (tx) => {
    await tx.query('SELECT user_id FROM balances WHERE user_id = $1 FOR UPDATE', [userId]);
    const profile = await tx.query<{ appearance: unknown }>(
      'SELECT appearance FROM profiles WHERE user_id = $1 FOR UPDATE',
      [userId],
    );
    const person = personOf(sanitizeAppearance(profile.rows[0]?.appearance).person, userId);
    await tx.query(
      `INSERT INTO outfits (user_id, slot, name, wear, items) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id, slot) DO UPDATE SET name = EXCLUDED.name, wear = EXCLUDED.wear, items = EXCLUDED.items`,
      [userId, slot, name, person.wear, await wornBy(tx, userId)],
    );
  });
  return outfitsOf(ctx.db, userId);
}

export async function dropOutfit(q: Queryable, userId: string, slot: number) {
  await q.query('DELETE FROM outfits WHERE user_id = $1 AND slot = $2', [userId, slot]);
  return outfitsOf(q, userId);
}

/** Changes into an outfit. What has gone missing since is left out; hair, face and colours stay as they are. */
export async function wearOutfit(ctx: AppContext, userId: string, slot: number) {
  const now = await withTx(ctx.db, async (tx) => {
    await tx.query('SELECT user_id FROM balances WHERE user_id = $1 FOR UPDATE', [userId]);
    const kept = await tx.query<Row>(
      'SELECT slot, name, wear, items FROM outfits WHERE user_id = $1 AND slot = $2',
      [userId, slot],
    );
    const outfit = kept.rows[0];
    if (!outfit) throw notFound('Bộ đồ này không còn trong tủ.');
    const profile = await tx.query<{ appearance: unknown }>(
      'SELECT appearance FROM profiles WHERE user_id = $1 FOR UPDATE',
      [userId],
    );
    const appearance = sanitizeAppearance(profile.rows[0]?.appearance);
    const person = personOf(appearance.person, userId);
    const wear = dressed(
      person.build,
      outfit.wear.reduce<string[]>((on, id) => changeWear(on, id), []),
    );
    await ownsClothes(tx, userId, { ...person, wear });
    await tx.query('UPDATE profiles SET appearance = $2, updated_at = now() WHERE user_id = $1', [
      userId,
      JSON.stringify({ ...appearance, person: { ...person, wear } }),
    ]);
    await undress(tx, userId);
    for (const itemId of outfit.items) await putOn(tx, userId, itemId);
    return { appearance: await resolvedAppearance(tx, userId), items: await wornBy(tx, userId) };
  });
  await ctx.redis.publish('player:appearance', JSON.stringify({ userId, appearance: now.appearance }));
  return now;
}

/** Takes every accessory off; clothes, weapon, rod and vehicle stay. */
export async function undress(tx: Queryable, userId: string) {
  await tx.query(
    'UPDATE inventory_items SET equipped_slot = NULL WHERE user_id = $1 AND equipped_slot = ANY($2)',
    [userId, PLACES],
  );
}
export async function undressAll(ctx: AppContext, userId: string) {
  await withTx(ctx.db, async (tx) => {
    await tx.query('SELECT user_id FROM balances WHERE user_id = $1 FOR UPDATE', [userId]);
    await undress(tx, userId);
  });
  return announce(ctx, userId);
}

/** Puts one accessory on and takes off what is in its way. False when it is not theirs, or does not belong at `place`. */
export async function putOn(
  tx: Tx | Queryable,
  userId: string,
  itemId: string,
  place?: string,
): Promise<boolean> {
  const r = await tx.query<{ id: string; slot: string | null }>(
    `SELECT d.id, d.slot FROM inventory_items i JOIN item_definitions d ON d.id = i.item_id
      WHERE i.user_id = $1 AND i.item_id = $2 AND i.quantity > 0 AND d.type = 'clothing'`,
    [userId, itemId],
  );
  const item = r.rows[0];
  if (!item || !isWearPlace(item.slot) || (place && item.slot !== place)) return false;
  const on = await tx.query<{ id: string; slot: string | null }>(
    `SELECT item_id AS id, equipped_slot AS slot FROM inventory_items WHERE user_id = $1 AND equipped_slot = ANY($2)`,
    [userId, PLACES],
  );
  const off = on.rows.filter((other) => wornInstead(item, other)).map((other) => other.id);
  if (off.length)
    await tx.query(
      'UPDATE inventory_items SET equipped_slot = NULL WHERE user_id = $1 AND item_id = ANY($2)',
      [userId, off],
    );
  await tx.query('UPDATE inventory_items SET equipped_slot = $3 WHERE user_id = $1 AND item_id = $2', [
    userId,
    itemId,
    item.slot,
  ]);
  return true;
}

async function announce(ctx: AppContext, userId: string) {
  const appearance = await resolvedAppearance(ctx.db, userId);
  await ctx.redis.publish('player:appearance', JSON.stringify({ userId, appearance }));
  return appearance;
}
