import {
  FARM_VALLEY_REQUIRED_LEVEL,
  MAX_FARM_SHOP_QUANTITY,
  calculateFarmSellPrice,
  calculateFloatingMarketSellPrice,
  getFarmItemMeta,
  getFloatingMarketSchedule,
  isFarmProduceItem,
  vietnamDayString,
  type CropQuality,
  type FloatingMarketState,
  type MerchantBoatId,
} from '@cozy/game-data';
import type { AppContext } from '../context.js';
import { badRequest, conflict } from '../errors.js';
import { postLedger } from '../ledger.js';
import {
  farmIdempotentMutation,
  getOrCreateFarm,
  grantFarmXp,
  normalizeProduceItemId,
  publishFarmDelta,
  putFarmItem,
  takeFarmItem,
} from './farm-core.js';

export async function getFloatingMarketState(ctx: AppContext, userId: string): Promise<FloatingMarketState> {
  const farm = await getOrCreateFarm(ctx.db, userId);
  const now = ctx.now();
  const schedule = getFloatingMarketSchedule(now);

  const [buysRes, shipsRes] = await Promise.all([
    ctx.db.query<{ boat_id: string; item_id: string; bought: string }>(
      `SELECT boat_id, item_id, COALESCE(SUM(quantity), 0) AS bought
         FROM farm_market_trades
        WHERE farm_id = $1 AND slot_key = $2 AND trade_type = 'buy_supply'
        GROUP BY boat_id, item_id`,
      [farm.id, schedule.slotKey],
    ),
    ctx.db.query<{ boat_id: string; item_id: string }>(
      `SELECT boat_id, item_id
         FROM farm_market_trades
        WHERE farm_id = $1 AND slot_key = $2 AND trade_type = 'ship_order'`,
      [farm.id, schedule.slotKey],
    ),
  ]);

  const boughtMap = new Map<string, number>();
  for (const r of buysRes.rows) {
    boughtMap.set(`${r.boat_id}:${r.item_id}`, Number(r.bought ?? 0));
  }
  const completedShipKeys = new Set(shipsRes.rows.map((r) => `${r.boat_id}:${r.item_id}`));

  return {
    ...schedule,
    boats: schedule.boats.map((boat) => ({
      ...boat,
      supplies: boat.supplies.map((s) => {
        const used = boughtMap.get(`${boat.boatId}:${s.itemId}`) ?? 0;
        return {
          ...s,
          remainingQuota: Math.max(0, s.slotQuota - used),
        };
      }),
      shipmentOrder: {
        ...boat.shipmentOrder,
        completed: completedShipKeys.has(`${boat.boatId}:${boat.shipmentOrder.orderId}`),
      },
    })),
  };
}

export async function sellFloatingMarketProduce(
  ctx: AppContext,
  userId: string,
  params: {
    boatId: MerchantBoatId;
    items: Array<{ itemId: string; quantity: number; quality?: CropQuality }>;
  },
  idempotencyKey: string,
) {
  if (!Array.isArray(params.items) || params.items.length === 0 || params.items.length > 50) {
    throw badRequest('invalid_sell_batch', 'Danh sách bán phải từ 1 đến 50 mặt hàng.');
  }

  const normalized = params.items.map((line) => {
    const itemId = normalizeProduceItemId(line.itemId);
    const quality: CropQuality = line.quality ?? 'normal';
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > MAX_FARM_SHOP_QUANTITY) {
      throw badRequest('invalid_quantity', `Số lượng mỗi dòng phải từ 1 đến ${MAX_FARM_SHOP_QUANTITY}.`);
    }
    if (!isFarmProduceItem(itemId)) {
      throw badRequest('not_produce', 'Ghe Chợ Nổi chỉ thu mua nông sản và đặc sản chế biến.');
    }
    return { itemId, quality, quantity: line.quantity };
  });

  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:market:sell',
    { boatId: params.boatId, items: normalized },
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      if (farm.farm_level < FARM_VALLEY_REQUIRED_LEVEL) {
        throw badRequest(
          'valley_locked',
          `Cần Nông Trại cấp ${FARM_VALLEY_REQUIRED_LEVEL} để giao thương tại Bến Chợ Nổi Thung Lũng Hoa!`,
        );
      }
      const now = ctx.now();
      const schedule = getFloatingMarketSchedule(now);
      const boat = schedule.boats.find((b) => b.boatId === params.boatId);
      if (!boat) {
        throw conflict('boat_departed', 'Ghe thương lái này không có mặt tại bến lúc này.');
      }

      const surgeByItem = new Map(boat.surgeItems.map((s) => [s.itemId, s.surgePct]));
      let totalCoin = 0;
      let totalItems = 0;
      const soldLines: Array<{
        itemId: string;
        quality: CropQuality;
        quantity: number;
        surgePct: number;
        coinEarned: number;
      }> = [];

      for (const line of normalized) {
        const surgePct = surgeByItem.get(line.itemId);
        if (surgePct === undefined) {
          throw badRequest(
            'item_not_in_surge',
            `${boat.name} hiện không thu mua đột biến mặt hàng ${line.itemId}.`,
          );
        }
        const meta = getFarmItemMeta(line.itemId);
        if (!meta) throw badRequest('unknown_item', `Không tìm thấy thông tin mặt hàng ${line.itemId}.`);

        await takeFarmItem(tx, farm.id, line.itemId, line.quantity, line.quality);
        const lineCoin = calculateFloatingMarketSellPrice(
          meta.sellPrice,
          line.quantity,
          line.quality,
          farm.farm_level,
          surgePct,
        );
        if (!Number.isSafeInteger(lineCoin) || lineCoin <= 0 || !Number.isSafeInteger(totalCoin + lineCoin)) {
          throw badRequest('amount_overflow', 'Giá trị giao dịch vượt giới hạn an toàn.');
        }

        const unitPrice = Math.round(lineCoin / line.quantity);
        await tx.query(
          `INSERT INTO farm_market_trades (
             farm_id, slot_key, boat_id, trade_type, item_id, quality, quantity, unit_price, surge_pct, total_coin, created_at
           )
           VALUES ($1, $2, $3, 'sell_surge', $4, $5, $6, $7, $8, $9, $10)`,
          [
            farm.id,
            schedule.slotKey,
            boat.boatId,
            line.itemId,
            line.quality,
            line.quantity,
            unitPrice,
            surgePct,
            lineCoin,
            now,
          ],
        );

        totalCoin += lineCoin;
        totalItems += line.quantity;
        soldLines.push({
          itemId: line.itemId,
          quality: line.quality,
          quantity: line.quantity,
          surgePct,
          coinEarned: lineCoin,
        });
      }

      const ledger = await postLedger(tx, {
        userId,
        currency: 'coin',
        amount: totalCoin,
        reason: 'farm_market_sell',
        referenceId: `${schedule.slotKey}:${boat.boatId}`,
        idempotencyKey: `farm:market:sell:${userId}:${idempotencyKey}`,
        metadata: { slotKey: schedule.slotKey, boatId: boat.boatId, totalItems, lines: soldLines.length },
      });

      const xpEarned = Math.min(80, Math.max(4, Math.floor(totalItems / 2)));
      const reputationEarned = Math.min(40, Math.max(2, Math.floor(totalItems / 3)));
      const xp = await grantFarmXp(tx, farm.id, xpEarned, reputationEarned);

      return {
        ok: true,
        slotKey: schedule.slotKey,
        boatId: boat.boatId,
        totalItems,
        coinEarned: totalCoin,
        xpEarned,
        reputationEarned,
        coinBalance: ledger.balanceAfter,
        soldLines,
        level: xp.level,
        leveledUp: xp.leveledUp,
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'market',
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function buyFloatingMarketSupply(
  ctx: AppContext,
  userId: string,
  params: { boatId: MerchantBoatId; itemId: string; quantity: number },
  idempotencyKey: string,
) {
  if (!Number.isInteger(params.quantity) || params.quantity < 1 || params.quantity > 50) {
    throw badRequest('invalid_quantity', 'Số lượng mua mỗi lượt phải từ 1 đến 50.');
  }

  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:market:buy',
    params,
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      if (farm.farm_level < FARM_VALLEY_REQUIRED_LEVEL) {
        throw badRequest(
          'valley_locked',
          `Cần Nông Trại cấp ${FARM_VALLEY_REQUIRED_LEVEL} để giao thương tại Bến Chợ Nổi Thung Lũng Hoa!`,
        );
      }
      const now = ctx.now();
      const schedule = getFloatingMarketSchedule(now);
      const boat = schedule.boats.find((b) => b.boatId === params.boatId);
      if (!boat) {
        throw conflict('boat_departed', 'Ghe thương lái này đã rời bến, hãy tải lại Chợ Nổi.');
      }

      const supply = boat.supplies.find((s) => s.itemId === params.itemId);
      if (!supply) {
        throw badRequest('supply_not_found', `${boat.name} không bày bán vật tư này.`);
      }
      if (farm.farm_level < supply.requiredFarmLevel) {
        throw badRequest(
          'farm_level_required',
          `Cần Nông Trại cấp ${supply.requiredFarmLevel} để mua vật tư này tại Chợ Nổi.`,
        );
      }

      const usedRes = await tx.query<{ bought: string }>(
        `SELECT COALESCE(SUM(quantity), 0) AS bought
           FROM farm_market_trades
          WHERE farm_id = $1 AND slot_key = $2 AND boat_id = $3 AND trade_type = 'buy_supply' AND item_id = $4`,
        [farm.id, schedule.slotKey, boat.boatId, supply.itemId],
      );
      const alreadyBought = Number(usedRes.rows[0]?.bought ?? 0);
      const remainingBefore = Math.max(0, supply.slotQuota - alreadyBought);
      if (params.quantity > remainingBefore) {
        throw badRequest(
          'quota_exceeded',
          `Vượt hạn mức chuyến ghe hiện tại (chỉ còn ${remainingBefore}/${supply.slotQuota}).`,
        );
      }

      const totalCost = supply.coinPrice * params.quantity;
      if (!Number.isSafeInteger(totalCost) || totalCost <= 0) {
        throw badRequest('amount_overflow', 'Tổng chi phí mua không hợp lệ.');
      }

      const balRes = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [
        userId,
      ]);
      if (Number(balRes.rows[0]?.coin ?? 0) < totalCost) {
        throw badRequest('insufficient_funds', 'Không đủ Xu để mua vật tư Chợ Nổi.');
      }

      const meta = getFarmItemMeta(supply.itemId);
      await putFarmItem(tx, farm.id, supply.itemId, params.quantity, meta?.dbCategory ?? 'supply', 'normal');

      const ledger = await postLedger(tx, {
        userId,
        currency: 'coin',
        amount: -totalCost,
        reason: 'farm_market_buy',
        referenceId: `${schedule.slotKey}:${boat.boatId}:${supply.itemId}`,
        idempotencyKey: `farm:market:buy:${userId}:${idempotencyKey}`,
        metadata: {
          slotKey: schedule.slotKey,
          boatId: boat.boatId,
          itemId: supply.itemId,
          quantity: params.quantity,
          unitPrice: supply.coinPrice,
        },
      });

      await tx.query(
        `INSERT INTO farm_market_trades (
           farm_id, slot_key, boat_id, trade_type, item_id, quantity, unit_price, surge_pct, total_coin, created_at
         )
         VALUES ($1, $2, $3, 'buy_supply', $4, $5, $6, 0, $7, $8)`,
        [
          farm.id,
          schedule.slotKey,
          boat.boatId,
          supply.itemId,
          params.quantity,
          supply.coinPrice,
          totalCost,
          now,
        ],
      );

      return {
        ok: true,
        slotKey: schedule.slotKey,
        boatId: boat.boatId,
        itemId: supply.itemId,
        quantity: params.quantity,
        totalCost,
        remainingQuota: remainingBefore - params.quantity,
        coinBalance: ledger.balanceAfter,
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'market',
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function fulfillFloatingMarketShipOrder(
  ctx: AppContext,
  userId: string,
  params: { boatId: MerchantBoatId; orderId: string },
  idempotencyKey: string,
) {
  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:market:ship_order',
    params,
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      if (farm.farm_level < FARM_VALLEY_REQUIRED_LEVEL) {
        throw badRequest(
          'valley_locked',
          `Cần Nông Trại cấp ${FARM_VALLEY_REQUIRED_LEVEL} để giao thương tại Bến Chợ Nổi Thung Lũng Hoa!`,
        );
      }
      const now = ctx.now();
      const schedule = getFloatingMarketSchedule(now);
      const boat = schedule.boats.find((b) => b.boatId === params.boatId);
      if (!boat) {
        throw conflict('boat_departed', 'Ghe thương lái này đã rời bến, hãy tải lại Chợ Nổi.');
      }

      const order = boat.shipmentOrder;
      if (order.orderId !== params.orderId) {
        throw badRequest('invalid_order', 'Đơn giao chuyến hàng không khớp với chuyến ghe hiện tại.');
      }

      const existing = await tx.query<{ id: string }>(
        `SELECT id FROM farm_market_trades
          WHERE farm_id = $1 AND slot_key = $2 AND boat_id = $3 AND trade_type = 'ship_order' AND item_id = $4`,
        [farm.id, schedule.slotKey, boat.boatId, order.orderId],
      );
      if (existing.rowCount) {
        throw conflict(
          'order_completed',
          'Bạn đã hoàn thành chuyến hàng của ghe này trong khung giờ hiện tại.',
        );
      }

      let exactConsumedValue = 0;
      for (const req of order.items) {
        const taken = await takeFarmItem(tx, farm.id, req.itemId, req.quantity);
        const meta = getFarmItemMeta(req.itemId);
        if (meta) {
          for (const q of ['normal', 'silver', 'gold', 'prismatic'] as const) {
            const qty = taken.breakdown[q];
            if (qty > 0) {
              exactConsumedValue += calculateFarmSellPrice(meta.sellPrice, qty, q, farm.farm_level);
            }
          }
        }
      }

      const finalRewardCoin = Math.max(
        order.rewardCoin,
        Math.round(exactConsumedValue * (1 + order.bonusPercent / 100)),
      );
      const { dayKey } = vietnamDayString(now);
      const totalQty = order.items.reduce((acc, it) => acc + it.quantity, 0);
      try {
        await tx.query(
          `INSERT INTO farm_market_trades (
             farm_id, slot_key, boat_id, trade_type, item_id, quantity, unit_price, surge_pct, total_coin, fame_earned, created_at
           )
           VALUES ($1, $2, $3, 'ship_order', $4, $5, $6, $7, $8, $9, $10)`,
          [
            farm.id,
            schedule.slotKey,
            boat.boatId,
            order.orderId,
            Math.max(1, totalQty),
            Math.round(finalRewardCoin / Math.max(1, totalQty)),
            order.bonusPercent,
            finalRewardCoin,
            order.rewardFame,
            now,
          ],
        );
      } catch (err) {
        if ((err as { code?: string }).code === '23505') {
          throw conflict('order_completed', 'Bạn đã hoàn thành chuyến hàng của ghe này.');
        }
        throw err;
      }

      // Count Floating Market shipments toward Resident Quests (supplier/gardener) as well!
      await tx.query(
        `INSERT INTO farm_contract_completions (farm_id, contract_id, day)
         VALUES ($1, $2, $3::date)
         ON CONFLICT DO NOTHING`,
        [farm.id, `market:${order.orderId}`, dayKey],
      );

      const coinLedger = await postLedger(tx, {
        userId,
        currency: 'coin',
        amount: finalRewardCoin,
        reason: 'farm_market_ship',
        referenceId: order.orderId,
        idempotencyKey: `farm:market:ship:${farm.id}:${order.orderId}:coin`,
        metadata: {
          slotKey: schedule.slotKey,
          boatId: boat.boatId,
          templateId: order.templateId,
          finalRewardCoin,
        },
      });

      let fameBalance = 0;
      if (order.rewardFame > 0) {
        fameBalance = (
          await postLedger(tx, {
            userId,
            currency: 'fame',
            amount: order.rewardFame,
            reason: 'farm_market_ship',
            referenceId: order.orderId,
            idempotencyKey: `farm:market:ship:${farm.id}:${order.orderId}:fame`,
            metadata: { slotKey: schedule.slotKey, boatId: boat.boatId, templateId: order.templateId },
          })
        ).balanceAfter;
      }

      const xp = await grantFarmXp(tx, farm.id, order.rewardXp, order.rewardReputation);
      return {
        ok: true,
        slotKey: schedule.slotKey,
        boatId: boat.boatId,
        orderId: order.orderId,
        coinEarned: finalRewardCoin,
        fameEarned: order.rewardFame,
        xpEarned: order.rewardXp,
        reputationEarned: order.rewardReputation,
        coinBalance: coinLedger.balanceAfter,
        fameBalance,
        level: xp.level,
        leveledUp: xp.leveledUp,
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'market',
    updatedAt: ctx.now().getTime(),
  });
  return result;
}
