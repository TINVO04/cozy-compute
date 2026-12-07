import { randomUUID } from 'node:crypto';
import {
  BOATS,
  FISH,
  FISHING_RODS,
  SHADOW_TIER_CONFIG,
  calculateFishSize,
  createTensionFightPlan,
  getFishArchetype,
  getFishShadowTier,
  type FishShadowTier,
  type RodConfig,
  type ShadowTierOverride,
  type TensionFightPlan,
} from '@cozy/game-data';
import type { AppContext } from '../context.js';
import { AppError, badRequest, conflict, forbidden, notFound } from '../errors.js';

export const MYTHIC_FISH_REDIS_KEY = 'mythic_fish:active';
export const MYTHIC_FISH_LAST_KEY = 'mythic_fish:last_result';
export const MYTHIC_FISH_LOCK_KEY = 'mythic_fish:mutex';
export const MYTHIC_FISH_CHANNEL = 'mythic_fish';
const MAX_MYTHIC_EXHAUSTION_STACKS = 5;

const UNLOCK_LUA = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;

async function withMythicLock<T>(ctx: AppContext, fn: () => Promise<T>): Promise<T> {
  const token = randomUUID();
  let acquired = false;
  for (let i = 0; i < 15; i++) {
    const res = await ctx.redis.set(MYTHIC_FISH_LOCK_KEY, token, 'PX', 5000, 'NX').catch(() => 'OK');
    if (res === 'OK') {
      acquired = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 20));
  }
  if (!acquired) {
    throw conflict('mythic_busy', 'Cá Thần đang phản ứng dữ dội, hãy thử lại sau tích tắc!');
  }
  try {
    return await fn();
  } finally {
    await ctx.redis.eval(UNLOCK_LUA, 1, MYTHIC_FISH_LOCK_KEY, token).catch(() => undefined);
  }
}

export interface ActiveMythicFishEvent {
  eventId: string;
  speciesId: string;
  speciesName: string;
  rarity: string;
  title: string;
  roomKind: 'town' | 'ocean';
  shadowTier: FishShadowTier;
  customShadow: ShadowTierOverride;
  rewardMultiplier: number;
  weakenOnSnap: boolean;
  guaranteedGiantSize: boolean;
  exhaustionStacks: number;
  snapCount: number;
  startedAt: number;
  endsAt: number;
  summonedByAdminId: string;
  hookedByUserId: string | null;
  hookedByName: string | null;
  hookedUntil: number;
}

export interface MythicFishLastResult {
  eventId: string;
  speciesId: string;
  speciesName: string;
  roomKind: 'town' | 'ocean';
  outcome: 'caught' | 'expired' | 'dismissed';
  winnerId?: string;
  winnerName?: string;
  sizeCm?: number;
  weightKg?: number;
  coin?: number;
  fame?: number;
  snapCount: number;
  finishedAt: number;
}

export interface SummonMythicFishInput {
  speciesId: string;
  roomKind: 'town' | 'ocean';
  title?: string;
  durationSeconds?: number;
  rewardMultiplier?: number;
  weakenOnSnap?: boolean;
  guaranteedGiantSize?: boolean;
  shadowLengthPx?: number;
  shadowWidthPx?: number;
  hasCrown?: boolean;
  hasGlow?: boolean;
  hasDivineHalo?: boolean;
  hasEternalRings?: boolean;
}

async function publishMythicUpdate(ctx: AppContext, payload: Record<string, unknown>) {
  try {
    if (typeof (ctx.redis as { publish?: unknown }).publish === 'function') {
      await ctx.redis.publish(MYTHIC_FISH_CHANNEL, JSON.stringify(payload));
    }
  } catch {
    // Non-fatal in unit test mocks without pubsub
  }
}

export async function getActiveMythicFish(ctx: AppContext): Promise<{
  active: ActiveMythicFishEvent | null;
  lastResult: MythicFishLastResult | null;
}> {
  const getFn = (ctx.redis as { get?: (k: string) => Promise<string | null> }).get;
  if (typeof getFn !== 'function') {
    return { active: null, lastResult: null };
  }
  const [rawActive, rawLast] = await Promise.all([
    ctx.redis.get(MYTHIC_FISH_REDIS_KEY),
    ctx.redis.get(MYTHIC_FISH_LAST_KEY),
  ]);

  let lastResult: MythicFishLastResult | null = null;
  if (rawLast) {
    try {
      lastResult = JSON.parse(rawLast) as MythicFishLastResult;
    } catch {
      lastResult = null;
    }
  }

  if (!rawActive) return { active: null, lastResult };

  try {
    const active = JSON.parse(rawActive) as ActiveMythicFishEvent;
    const now = ctx.now().getTime();
    if (now >= active.endsAt) {
      await ctx.redis.del(MYTHIC_FISH_REDIS_KEY);
      const expired: MythicFishLastResult = {
        eventId: active.eventId,
        speciesId: active.speciesId,
        speciesName: active.speciesName,
        roomKind: active.roomKind,
        outcome: 'expired',
        snapCount: active.snapCount,
        finishedAt: now,
      };
      await ctx.redis.set(MYTHIC_FISH_LAST_KEY, JSON.stringify(expired), 'EX', 86400);
      await publishMythicUpdate(ctx, { type: 'expired', eventId: active.eventId });
      return { active: null, lastResult: expired };
    }
    if (active.hookedByUserId && active.hookedUntil > 0 && now >= active.hookedUntil) {
      active.hookedByUserId = null;
      active.hookedByName = null;
      active.hookedUntil = 0;
      const ttlMs = Math.max(1000, active.endsAt - now);
      await ctx.redis.set(MYTHIC_FISH_REDIS_KEY, JSON.stringify(active), 'PX', ttlMs);
    }
    return { active, lastResult };
  } catch {
    return { active: null, lastResult };
  }
}

export async function summonMythicFish(
  ctx: AppContext,
  adminId: string,
  input: SummonMythicFishInput,
): Promise<ActiveMythicFishEvent> {
  const species = FISH.find((f) => f.id === input.speciesId);
  if (!species) throw notFound('Không tìm thấy loài cá này trong danh mục.');

  const existing = await getActiveMythicFish(ctx);
  if (existing.active) {
    throw conflict(
      'mythic_event_running',
      `Đang có sự kiện "${existing.active.speciesName}" đang diễn ra. Hãy thu hồi trước khi triệu hồi mới.`,
    );
  }

  const avgSize = (species.minSizeCm + species.maxSizeCm) / 2;
  const shadowTier = getFishShadowTier(avgSize, species.rarity, species.habitat);
  const baseShadow = SHADOW_TIER_CONFIG[shadowTier];
  const defaultBossScale = input.roomKind === 'ocean' ? 1.45 : 1.15;

  const customShadow: ShadowTierOverride = {
    lengthPx: input.shadowLengthPx ?? Math.round(Math.max(260, baseShadow.lengthPx * defaultBossScale)),
    widthPx: input.shadowWidthPx ?? Math.round(Math.max(80, baseShadow.widthPx * defaultBossScale)),
    swimSpeed: baseShadow.swimSpeed,
    wiggleSpeed: baseShadow.wiggleSpeed,
    hasCrown: input.hasCrown ?? true,
    hasGlow: input.hasGlow ?? true,
    hasDivineHalo: input.hasDivineHalo ?? shadowTier >= 7,
    hasEternalRings: input.hasEternalRings ?? shadowTier >= 8,
  };

  const durationSec = Math.max(60, Math.min(3600, Math.round(input.durationSeconds ?? 600)));
  const now = ctx.now().getTime();
  const active: ActiveMythicFishEvent = {
    eventId: randomUUID(),
    speciesId: species.id,
    speciesName: species.name,
    rarity: species.rarity,
    title: input.title?.trim() || `Cá Thần Xuất Thế: ${species.name}`,
    roomKind: input.roomKind,
    shadowTier,
    customShadow,
    rewardMultiplier: Math.max(1, Math.min(10, Number(input.rewardMultiplier ?? 2))),
    weakenOnSnap: input.weakenOnSnap ?? true,
    guaranteedGiantSize: input.guaranteedGiantSize ?? true,
    exhaustionStacks: 0,
    snapCount: 0,
    startedAt: now,
    endsAt: now + durationSec * 1000,
    summonedByAdminId: adminId,
    hookedByUserId: null,
    hookedByName: null,
    hookedUntil: 0,
  };

  await ctx.redis.set(MYTHIC_FISH_REDIS_KEY, JSON.stringify(active), 'PX', durationSec * 1000 + 5000);
  await publishMythicUpdate(ctx, { type: 'summoned', event: active });
  return active;
}

export async function dismissMythicFish(ctx: AppContext): Promise<{ dismissed: boolean; eventId?: string }> {
  const { active } = await getActiveMythicFish(ctx);
  if (!active) return { dismissed: false };
  const now = ctx.now().getTime();
  await ctx.redis.del(MYTHIC_FISH_REDIS_KEY);
  const dismissedResult: MythicFishLastResult = {
    eventId: active.eventId,
    speciesId: active.speciesId,
    speciesName: active.speciesName,
    roomKind: active.roomKind,
    outcome: 'dismissed',
    snapCount: active.snapCount,
    finishedAt: now,
  };
  await ctx.redis.set(MYTHIC_FISH_LAST_KEY, JSON.stringify(dismissedResult), 'EX', 86400);
  await publishMythicUpdate(ctx, { type: 'dismissed', eventId: active.eventId });
  return { dismissed: true, eventId: active.eventId };
}

export async function lockMythicFishForHook(params: {
  ctx: AppContext;
  userId: string;
  userName: string;
  rod: RodConfig;
  seed: number;
}): Promise<{
  event: ActiveMythicFishEvent;
  species: (typeof FISH)[number];
  tensionPlan: TensionFightPlan;
}> {
  const { ctx, userId, userName, rod, seed } = params;
  return withMythicLock(ctx, async () => {
    const { active } = await getActiveMythicFish(ctx);
    if (!active) {
      throw badRequest('no_mythic_event', 'Sự kiện Cá Thần đã kết thúc hoặc chưa bắt đầu.');
    }

    const pos = await ctx.positionOf(userId);
    const now = ctx.now().getTime();
    if (!pos || pos.room !== active.roomKind || now - pos.at >= 15_000) {
      throw new AppError(
        409,
        'wrong_mythic_room',
        active.roomKind === 'ocean'
          ? 'Cá Thần đang xuất hiện ngoài Sông Đồng Nai / Biển Sâu! Hãy lái thuyền ra khơi!'
          : 'Cá Thần đang xuất hiện tại Hồ Làng! Hãy quay về Cầu Tàu Biên Hòa!',
      );
    }

    if (active.roomKind === 'ocean') {
      const equippedBoatRes = await ctx.db.query<{ item_id: string }>(
        `SELECT item_id FROM inventory_items WHERE user_id = $1 AND equipped_slot = 'boat'`,
        [userId],
      );
      const boatId = equippedBoatRes.rows[0]?.item_id;
      if (!boatId || !BOATS[boatId]) {
        throw new AppError(
          409,
          'no_boat_equipped',
          'Bạn cần trang bị thuyền trước khi câu Cá Thần ngoài khơi.',
        );
      }
    }

    if (active.hookedByUserId && active.hookedByUserId !== userId && active.hookedUntil > now) {
      throw conflict(
        'mythic_busy',
        `${active.hookedByName ?? 'Một cần thủ'} đang giằng co kịch liệt với ${active.speciesName}! Giữ nguyên phao để đón lõng nếu họ đứt dây!`,
      );
    }

    const species = FISH.find((f) => f.id === active.speciesId);
    if (!species) throw notFound('Không tìm thấy dữ liệu loài Cá Thần.');

    const tensionPlan = createTensionFightPlan({
      seed,
      fish: species,
      rod: rod ?? FISHING_RODS['rod_twig']!,
      isBossEvent: true,
      bossExhaustionStacks: active.weakenOnSnap
        ? Math.min(MAX_MYTHIC_EXHAUSTION_STACKS, active.exhaustionStacks)
        : 0,
    });

    active.hookedByUserId = userId;
    active.hookedByName = userName;
    active.hookedUntil = now + tensionPlan.maxDurationMs + 4000;

    const ttlMs = Math.max(2000, active.endsAt - now);
    await ctx.redis.set(MYTHIC_FISH_REDIS_KEY, JSON.stringify(active), 'PX', ttlMs);
    await publishMythicUpdate(ctx, {
      type: 'hooked',
      eventId: active.eventId,
      userId,
      userName,
      speciesName: active.speciesName,
      hookedUntil: active.hookedUntil,
    });

    return { event: active, species, tensionPlan };
  });
}

export async function releaseMythicFishOnFail(params: {
  ctx: AppContext;
  eventId: string;
  userId: string;
  userName: string;
  reason: 'line_snapped' | 'escaped' | 'timeout';
}): Promise<ActiveMythicFishEvent | null> {
  const { ctx, eventId, userId, userName, reason } = params;
  return withMythicLock(ctx, async () => {
    const { active } = await getActiveMythicFish(ctx);
    if (!active || active.eventId !== eventId) return null;

    // Only the angler who currently holds the hook lock may release it (blocks griefing & infinite boss weakening).
    if (active.hookedByUserId !== userId) {
      throw forbidden('Chỉ cần thủ đang giằng co với Cá Thần mới có thể thả dây.');
    }

    active.hookedByUserId = null;
    active.hookedByName = null;
    active.hookedUntil = 0;
    active.snapCount += 1;
    if (active.weakenOnSnap) {
      active.exhaustionStacks = Math.min(MAX_MYTHIC_EXHAUSTION_STACKS, active.exhaustionStacks + 1);
    }

    const now = ctx.now().getTime();
    const ttlMs = Math.max(2000, active.endsAt - now);
    await ctx.redis.set(MYTHIC_FISH_REDIS_KEY, JSON.stringify(active), 'PX', ttlMs);
    await publishMythicUpdate(ctx, {
      type: 'escaped',
      eventId: active.eventId,
      userId,
      userName,
      reason,
      speciesName: active.speciesName,
      snapCount: active.snapCount,
      exhaustionStacks: active.exhaustionStacks,
      weakenOnSnap: active.weakenOnSnap,
    });
    return active;
  });
}

export async function claimMythicFishCatch(params: {
  ctx: AppContext;
  eventId: string;
  userId: string;
  userName: string;
}): Promise<{
  event: ActiveMythicFishEvent;
  species: (typeof FISH)[number];
  sizeCm: number;
  weightKg: number;
  sizeCategory: 'small' | 'standard' | 'large' | 'giant';
  coin: number;
  fame: number;
  archetype: string;
}> {
  const { ctx, eventId, userId, userName } = params;
  return withMythicLock(ctx, async () => {
    const { active } = await getActiveMythicFish(ctx);
    if (!active || active.eventId !== eventId) {
      throw conflict('mythic_already_caught', 'Chậm mất một nhịp! Cá Thần vừa bị bắt hoặc đã lặn mất!');
    }
    if (
      active.hookedByUserId &&
      active.hookedByUserId !== userId &&
      active.hookedUntil > ctx.now().getTime()
    ) {
      throw conflict('mythic_not_holder', 'Một cần thủ khác đang giữ lưỡi câu của Cá Thần.');
    }

    const species = FISH.find((f) => f.id === active.speciesId);
    if (!species) throw notFound('Không tìm thấy dữ liệu loài Cá Thần.');

    const deleted = await ctx.redis.del(MYTHIC_FISH_REDIS_KEY);
    if (!deleted) {
      throw conflict('mythic_already_caught', 'Chậm mất một nhịp! Cá Thần vừa bị bắt hoặc đã lặn mất!');
    }

    const size = active.guaranteedGiantSize
      ? calculateFishSize(() => 0.92 + ctx.rng() * 0.08, species)
      : calculateFishSize(ctx.rng, species);

    const coin = Math.max(1, Math.round(species.coin * active.rewardMultiplier));
    const fame = Math.max(1, Math.round(species.fame * active.rewardMultiplier));
    const now = ctx.now().getTime();

    const lastResult: MythicFishLastResult = {
      eventId: active.eventId,
      speciesId: species.id,
      speciesName: species.name,
      roomKind: active.roomKind,
      outcome: 'caught',
      winnerId: userId,
      winnerName: userName,
      sizeCm: size.sizeCm,
      weightKg: size.weightKg,
      coin,
      fame,
      snapCount: active.snapCount,
      finishedAt: now,
    };
    await ctx.redis.set(MYTHIC_FISH_LAST_KEY, JSON.stringify(lastResult), 'EX', 86400);
    await publishMythicUpdate(ctx, {
      type: 'caught',
      eventId: active.eventId,
      winnerId: userId,
      winnerName: userName,
      speciesId: species.id,
      speciesName: species.name,
      rarity: species.rarity,
      sizeCm: size.sizeCm,
      weightKg: size.weightKg,
      coin,
      fame,
    });

    return {
      event: active,
      species,
      sizeCm: size.sizeCm,
      weightKg: size.weightKg,
      sizeCategory: size.sizeCategory,
      coin,
      fame,
      archetype: getFishArchetype(species),
    };
  });
}
