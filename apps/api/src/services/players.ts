import { fameTitle } from '@cozy/economy';
import {
  normalizeBoatId,
  normalizeRodId,
  normalizeSwordId,
  PERSON_WEAR,
  sanitizeAppearance,
  soldWear,
  STARTER_ITEMS,
  wearItemId,
  accessoryLook,
  type Appearance,
  type PersonLook,
} from '@cozy/game-data';
import type { Queryable, Tx } from '../db.js';
import { badRequest } from '../errors.js';
import { postLedger } from '../ledger.js';
import { getOrCreateFarm } from './farm-core.js';

export const ONBOARDING_STEPS = [
  { id: 'avatar', label: 'Tùy chỉnh diện mạo nhân vật' },
  { id: 'fishing', label: 'Câu chú cá đầu tiên tại Bến Cảng' },
  { id: 'delivery', label: 'Giao một đơn hàng bưu kiện' },
  { id: 'cafe', label: 'Pha chế một ly nước tại Quán Cà Phê' },
  { id: 'purchase', label: 'Mua một món đồ trong cửa hàng' },
  { id: 'apartment', label: 'Trang trí nội thất trong căn hộ' },
] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number]['id'];
export const ONBOARDING_REWARD = { coin: 250, fame: 10 };
export const STARTING_COIN = 300;

export async function createPlayerRecords(tx: Tx, userId: string, displayName: string): Promise<void> {
  await tx.query(`INSERT INTO profiles (user_id, display_name, appearance) VALUES ($1, $2, $3)`, [
    userId,
    displayName,
    JSON.stringify(sanitizeAppearance({})),
  ]);
  await tx.query(`INSERT INTO balances (user_id) VALUES ($1)`, [userId]);
  await postLedger(tx, {
    userId,
    currency: 'coin',
    amount: STARTING_COIN,
    reason: 'starter_grant',
    idempotencyKey: `starter:${userId}`,
  });
  for (const item of STARTER_ITEMS) {
    await tx.query(`INSERT INTO inventory_items (user_id, item_id, quantity) VALUES ($1, $2, $3)`, [
      userId,
      item.itemId,
      item.quantity,
    ]);
  }
  await tx.query(`INSERT INTO apartments (user_id, name) VALUES ($1, $2)`, [
    userId,
    `${displayName}'s Place`,
  ]);
  // Pre-provision farm record immediately on registration so new players' farms are visitable right away.
  await getOrCreateFarm(tx, userId);
}

/** Marks an onboarding step done and pays the completion bonus exactly once. */
export async function completeOnboardingStep(tx: Tx, userId: string, step: OnboardingStep): Promise<void> {
  const r = await tx.query<{ onboarding: Record<string, boolean>; onboarding_completed_at: Date | null }>(
    `UPDATE users SET onboarding = onboarding || jsonb_build_object($2::text, true) WHERE id = $1
     RETURNING onboarding, onboarding_completed_at`,
    [userId, step],
  );
  const row = r.rows[0];
  if (!row || row.onboarding_completed_at) return;
  if (ONBOARDING_STEPS.every((s) => row.onboarding[s.id])) {
    await tx.query(`UPDATE users SET onboarding_completed_at = now() WHERE id = $1`, [userId]);
    await postLedger(tx, {
      userId,
      currency: 'coin',
      amount: ONBOARDING_REWARD.coin,
      reason: 'onboarding_bonus',
      idempotencyKey: `onboarding:coin:${userId}`,
    });
    await postLedger(tx, {
      userId,
      currency: 'fame',
      amount: ONBOARDING_REWARD.fame,
      reason: 'onboarding_bonus',
      idempotencyKey: `onboarding:fame:${userId}`,
    });
  }
}

/**
 * Refuses a character in clothes the player has not bought. What is worn already was fine when it was put on, before
 * there was a price on it, so it becomes the player's own.
 */
export async function ownsClothes(tx: Queryable, userId: string, person: PersonLook | null | undefined) {
  const wanted = soldWear(person?.wear ?? []);
  const before = await tx.query<{ appearance: unknown }>(
    'SELECT appearance FROM profiles WHERE user_id = $1 FOR UPDATE',
    [userId],
  );
  const worn = soldWear(sanitizeAppearance(before.rows[0]?.appearance).person?.wear ?? []);
  if (worn.length)
    await tx.query(
      `INSERT INTO inventory_items (user_id, item_id, quantity)
       SELECT $1, id, 1 FROM item_definitions WHERE id = ANY($2) ON CONFLICT (user_id, item_id) DO NOTHING`,
      [userId, worn.map(wearItemId)],
    );
  if (!wanted.length) return;
  const owned = await tx.query<{ item_id: string }>(
    'SELECT item_id FROM inventory_items WHERE user_id = $1 AND quantity > 0 AND item_id = ANY($2)',
    [userId, wanted.map(wearItemId)],
  );
  const have = new Set(owned.rows.map((r) => r.item_id));
  const missing = PERSON_WEAR.filter((w) => wanted.includes(w.id) && !have.has(wearItemId(w.id)));
  if (missing.length)
    throw badRequest('not_owned', `Bạn chưa mua: ${missing.map((w) => w.name).join(', ')}.`);
}

/** Appearance with equipped clothing resolved from inventory. Clients never supply equipped sprites. */
export async function resolvedAppearance(q: Queryable, userId: string): Promise<Appearance> {
  const r = await q.query<{
    appearance: unknown;
    slot: string | null;
    sprite: string | null;
    held_fish: unknown;
    item_id: string | null;
  }>(
    `SELECT p.appearance, p.held_fish, i.equipped_slot AS slot, d.sprite, i.item_id
       FROM profiles p
       LEFT JOIN inventory_items i ON i.user_id = p.user_id AND i.equipped_slot IS NOT NULL
       LEFT JOIN item_definitions d ON d.id = i.item_id
      WHERE p.user_id = $1`,
    [userId],
  );
  const base = sanitizeAppearance(r.rows[0]?.appearance);
  const heldFish = (r.rows[0]?.held_fish ?? null) as Appearance['heldFish'];
  const out: Appearance = {
    ...base,
    hat: null,
    top: null,
    face: null,
    back: null,
    extras: [],
    rod: null,
    sword: null,
    boat: null,
    vehicle: null,
    heldFish,
    isFishing: false,
  };
  Object.assign(out, accessoryLook(r.rows));
  for (const row of r.rows) {
    if (row.slot === 'top') {
      out.top = row.sprite;
    } else if (row.slot === 'rod') {
      out.rod = row.item_id ?? (row.sprite ? normalizeRodId(row.sprite) : null);
    } else if (row.slot === 'sword') {
      out.sword = row.item_id ?? (row.sprite ? normalizeSwordId(row.sprite) : null);
    } else if (row.slot === 'vehicle') {
      out.vehicle = row.item_id;
    } else if (row.slot === 'boat') {
      out.boat = row.item_id ?? (row.sprite ? normalizeBoatId(row.sprite) : null);
    }
  }
  return out;
}

export async function playerSummary(q: Queryable, userId: string) {
  const r = await q.query<{
    id: string;
    email: string;
    role: string;
    email_verified: boolean;
    display_name: string;
    status_text: string;
    fame: number;
    coin: number;
    ai_credit_cents: number;
    onboarding: Record<string, boolean>;
    onboarding_completed_at: Date | null;
    created_at: Date;
    trust_score: number;
  }>(
    `SELECT u.id, u.email, u.role, coalesce(u.email_verified, true) AS email_verified,
            p.display_name, p.status_text, p.fame, b.coin, b.ai_credit_cents,
            u.onboarding, u.onboarding_completed_at, u.created_at, u.trust_score
       FROM users u JOIN profiles p ON p.user_id = u.id JOIN balances b ON b.user_id = u.id
      WHERE u.id = $1`,
    [userId],
  );
  const row = r.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    emailVerified: row.email_verified,
    displayName: row.display_name,
    statusText: row.status_text,
    title: fameTitle(row.fame),
    createdAt: row.created_at.toISOString(),
    balances: { coin: row.coin, fame: row.fame, aiCreditCents: row.ai_credit_cents },
    appearance: await resolvedAppearance(q, userId),
    onboarding: {
      completed: Boolean(row.onboarding_completed_at),
      reward: ONBOARDING_REWARD,
      steps: ONBOARDING_STEPS.map((s) => ({ ...s, done: Boolean(row.onboarding[s.id]) })),
    },
  };
}
