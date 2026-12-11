import {
  calculateFarmSellPrice,
  CROP_QUALITIES,
  FARM_ORDER_REROLL_COST_COIN,
  getFarmReputationPerk,
  type CropQuality,
} from '@cozy/game-data';
import { Award, CheckCircle2, PackageCheck, RefreshCw, ScrollText, Sparkles, Truck } from 'lucide-react';
import { useState } from 'react';
import { num, type Me } from '../../lib/api';
import {
  getItemDisplay,
  getWarehouseStock,
  isItemSellableProduce,
  useFarmActions,
  useFarmSnapshot,
} from '../../lib/farm-api';
import { useFarmUi } from '../../lib/farm-store';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { Button, CoinIcon, LoadingState, Modal } from '../../ui/primitives';
import './farm.css';

export function FarmOrderBoardPanel({ me, onClose }: { me: Me; onClose: () => void }) {
  const room = useUi((s) => s.room);
  const initialTab = useFarmUi((s) => s.orderBoardTab);
  const [tab, setTab] = useState<'orders' | 'shipping'>(initialTab);
  const [shipQtys, setShipQtys] = useState<Record<string, number>>({});

  const { data: snapshot, isLoading, effectiveOwnerId, isOwner } = useFarmSnapshot(room.ownerId, me.id, true);
  const actions = useFarmActions(me, effectiveOwnerId);

  const farmLevel = snapshot?.farm.level ?? 1;
  const sellBonusPct = snapshot?.farm.sellBonusPct ?? 0;
  const repPerk = getFarmReputationPerk(snapshot?.farm.reputation ?? 0);
  const freeRerollsLeft = snapshot?.farm.freeOrderRerollsRemaining ?? 0;
  const orders = snapshot?.orders ?? [];
  const legacyContracts = snapshot?.todayContracts ?? [];
  const completedLegacy = new Set(snapshot?.completedContracts ?? []);

  const sellableItems = (snapshot?.warehouse.items ?? []).filter(
    (it) => it.quantity > 0 && isItemSellableProduce(it.itemId),
  );

  const itemKey = (itemId: string, quality: CropQuality) => `${itemId}:${quality}`;
  const getShipQty = (key: string, max: number) => Math.max(1, Math.min(max, shipQtys[key] ?? max));
  const setShipQty = (key: string, val: number, max: number) =>
    setShipQtys((prev) => ({ ...prev, [key]: Math.max(1, Math.min(max, val)) }));

  const totalAllShippingCoin = sellableItems.reduce((sum, it) => {
    const meta = getItemDisplay(it.itemId);
    return sum + calculateFarmSellPrice(meta.sellPrice, it.quantity, it.quality, farmLevel);
  }, 0);

  return (
    <Modal
      title="Bảng Hợp Đồng Nông Trại & Thùng Xuất Hàng"
      description="Giao đơn hàng thương lái để nhận thưởng +30–40% Xu, XP, Danh tiếng & Uy tín, hoặc xuất sỉ toàn bộ nông sản."
      onClose={onClose}
      width={780}
      footer={
        <Button variant="ghost" onClick={onClose}>
          Đóng (Esc)
        </Button>
      }
    >
      {isLoading || !snapshot ? (
        <LoadingState rows={4} />
      ) : (
        <div className="stack" style={{ gap: 14 }}>
          <div className="farm-tabs" role="tablist" aria-label="Bảng đơn hàng và xuất hàng">
            <button
              type="button"
              role="tab"
              className="farm-tab"
              aria-selected={tab === 'orders'}
              onClick={() => {
                play('click');
                setTab('orders');
              }}
            >
              <ScrollText size={15} /> Đơn Hàng Hôm Nay ({orders.filter((o) => !o.completed).length} mở)
            </button>
            <button
              type="button"
              role="tab"
              className="farm-tab"
              aria-selected={tab === 'shipping'}
              onClick={() => {
                play('click');
                setTab('shipping');
              }}
            >
              <Truck size={15} /> Thùng Xuất Hàng (+{sellBonusPct}% Mastery)
            </button>
          </div>

          {tab === 'orders' ? (
            <div className="farm-scroll stack" style={{ gap: 14 }}>
              {/* Daily Tiered Orders */}
              <div className="stack" style={{ gap: 10 }}>
                <div className="farm-card-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <div className="row wrap" style={{ gap: 6 }}>
                    <strong style={{ fontSize: 14 }}>📜 Đơn Đặt Hàng Đặc Biệt Trong Ngày</strong>
                    <span className="farm-tag farm-tag-gold" title={`Danh hiệu: ${repPerk.label}`}>
                      ★ {repPerk.label} ({num(snapshot.farm.reputation)} Uy tín)
                    </span>
                    {repPerk.shopDiscountPct > 0 ? (
                      <span className="farm-tag farm-tag-roi">-{repPerk.shopDiscountPct}% Tiệm Bác Sáu</span>
                    ) : null}
                  </div>
                  {isOwner ? (
                    <Button
                      size="sm"
                      variant={freeRerollsLeft > 0 ? 'primary' : 'secondary'}
                      disabled={
                        Boolean(actions.busyKey) ||
                        (freeRerollsLeft <= 0 && me.balances.coin < FARM_ORDER_REROLL_COST_COIN)
                      }
                      loading={actions.busyKey === 'orders:reroll'}
                      onClick={() => void actions.rerollOrders()}
                    >
                      <RefreshCw size={13} />{' '}
                      {freeRerollsLeft > 0
                        ? `Đổi đơn mới (Miễn phí · còn ${freeRerollsLeft})`
                        : `Đổi đơn mới (${FARM_ORDER_REROLL_COST_COIN} Xu)`}
                    </Button>
                  ) : null}
                </div>
                {orders.map((order) => {
                  const satisfied =
                    !order.completed &&
                    order.items.every((req) => getWarehouseStock(snapshot, req.itemId) >= req.quantity);
                  return (
                    <article
                      key={order.id}
                      className={`farm-card ${order.completed ? 'is-done' : satisfied ? 'is-ready' : ''}`}
                    >
                      <div className="farm-card-row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
                        <div className="stack" style={{ gap: 4, flex: '1 1 320px' }}>
                          <div className="row wrap" style={{ gap: 6 }}>
                            <span
                              className={`farm-tag ${
                                order.tier === 3
                                  ? 'farm-tag-epic'
                                  : order.tier === 2
                                    ? 'farm-tag-gold'
                                    : 'farm-tag-sky'
                              }`}
                            >
                              Hạng {order.tier} (+{order.bonusPercent}%)
                            </span>
                            <strong style={{ fontSize: 14.5 }}>{order.title}</strong>
                            {order.completed ? (
                              <span className="farm-tag farm-tag-roi">
                                <CheckCircle2 size={12} /> Đã giao xong
                              </span>
                            ) : null}
                          </div>
                          <span className="muted" style={{ fontSize: 12 }}>
                            Đối tác: <strong>{order.clientName}</strong> — {order.description}
                          </span>
                          <div className="row wrap" style={{ gap: 6, marginTop: 4 }}>
                            {order.items.map((req) => {
                              const have = getWarehouseStock(snapshot, req.itemId);
                              const ok = have >= req.quantity;
                              const disp = getItemDisplay(req.itemId);
                              return (
                                <span
                                  key={req.itemId}
                                  className={`farm-tag ${ok ? 'farm-tag-roi' : 'farm-tag-danger'}`}
                                >
                                  {disp.icon} {disp.name}: {have}/{req.quantity}
                                </span>
                              );
                            })}
                          </div>
                          <div className="farm-meta-row" style={{ marginTop: 4 }}>
                            <span className="farm-tag farm-tag-gold">
                              <CoinIcon size={12} /> +{num(order.rewardCoin)} Xu
                            </span>
                            <span className="farm-tag farm-tag-roi">+{order.rewardXp} XP</span>
                            <span className="farm-tag farm-tag-sky">
                              <Award size={12} /> +{order.rewardFame} Danh tiếng
                            </span>
                            <span className="farm-tag">+{order.rewardReputation} Uy tín</span>
                          </div>
                        </div>

                        {isOwner ? (
                          <Button
                            variant={order.completed ? 'ghost' : satisfied ? 'reward' : 'secondary'}
                            disabled={order.completed || !satisfied || Boolean(actions.busyKey)}
                            loading={actions.busyKey === `order:${order.id}`}
                            onClick={() => void actions.fulfillOrder(order.id)}
                          >
                            {order.completed ? (
                              <>
                                <CheckCircle2 size={15} /> Hoàn tất
                              </>
                            ) : satisfied ? (
                              <>
                                <Sparkles size={15} /> Giao đơn ngay!
                              </>
                            ) : (
                              'Chưa đủ hàng'
                            )}
                          </Button>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Legacy Market Contracts (for Resident Quests) */}
              {legacyContracts.length > 0 ? (
                <div className="stack" style={{ gap: 8 }}>
                  <strong style={{ fontSize: 14 }}>
                    🏪 Hợp Đồng Chợ Đầu Mối (+25% Xu · Tính Nhiệm vụ Sổ Cư Dân)
                  </strong>
                  {legacyContracts.map((c) => {
                    const done = completedLegacy.has(c.id);
                    const have = getWarehouseStock(snapshot, c.requiredItemId);
                    const ok = !done && have >= c.requiredQuantity;
                    const disp = getItemDisplay(c.requiredItemId);
                    return (
                      <article key={c.id} className={`farm-card ${done ? 'is-done' : ok ? 'is-ready' : ''}`}>
                        <div className="farm-card-row" style={{ flexWrap: 'wrap' }}>
                          <div className="stack" style={{ gap: 3, flex: '1 1 300px' }}>
                            <div className="row wrap" style={{ gap: 6 }}>
                              <strong style={{ fontSize: 13.5 }}>{c.title}</strong>
                              {done ? <span className="farm-tag farm-tag-roi">✓ Đã giao</span> : null}
                            </div>
                            <span className="muted" style={{ fontSize: 12 }}>
                              {c.clientName} · Cần {c.requiredQuantity}× {disp.icon} {disp.name} (Kho:{' '}
                              <strong style={{ color: ok ? 'var(--success)' : 'var(--danger)' }}>
                                {have}
                              </strong>
                              )
                            </span>
                            <div className="farm-meta-row">
                              <span className="farm-tag farm-tag-gold">
                                <CoinIcon size={12} /> +{num(c.rewardCoin)} Xu
                              </span>
                              <span className="farm-tag farm-tag-sky">+{c.rewardFame} Danh tiếng</span>
                            </div>
                          </div>
                          {isOwner ? (
                            <Button
                              size="sm"
                              variant={ok ? 'reward' : 'secondary'}
                              disabled={!ok || Boolean(actions.busyKey)}
                              loading={actions.busyKey === `sell:${c.id}`}
                              onClick={() =>
                                void actions.sellProduce(c.requiredItemId, c.requiredQuantity, c.id)
                              }
                            >
                              {done ? 'Đã hoàn thành' : 'Giao hợp đồng'}
                            </Button>
                          ) : null}
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : (
            /* Shipping Bin Tab */
            <div className="stack" style={{ gap: 12 }}>
              <div
                className="farm-modal-banner"
                style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}
              >
                <div>
                  <strong style={{ fontSize: 14 }}>📦 Xuất Sỉ Nông Sản & Đặc Sản Thủ Công</strong>
                  <div className="muted" style={{ fontSize: 12.5 }}>
                    Tự động cộng thưởng phẩm chất (Bạc ×1.35, Vàng ×1.85, Ngũ Sắc ×3.0) và Cấp Nông Trại (+
                    {sellBonusPct}%).
                  </div>
                </div>
                {isOwner && sellableItems.length > 0 ? (
                  <Button
                    variant="reward"
                    loading={actions.busyKey === 'shipping:ship'}
                    onClick={() =>
                      void actions.shipBatch(
                        sellableItems.map((it) => ({
                          itemId: it.itemId,
                          quality: it.quality,
                          quantity: it.quantity,
                        })),
                      )
                    }
                  >
                    <PackageCheck size={15} /> Xuất tất cả (+{num(totalAllShippingCoin)} Xu)
                  </Button>
                ) : null}
              </div>

              <div className="farm-scroll farm-card-list">
                {sellableItems.length === 0 ? (
                  <div
                    className="farm-card"
                    style={{ alignItems: 'center', padding: 28, textAlign: 'center' }}
                  >
                    <p className="muted">
                      Kho Silo hiện chưa có nông sản, trái cây, sản phẩm chăn nuôi hay đồ thủ công để xuất
                      bán.
                    </p>
                  </div>
                ) : (
                  sellableItems.map((it) => {
                    const key = itemKey(it.itemId, it.quality);
                    const disp = getItemDisplay(it.itemId);
                    const qDef = CROP_QUALITIES[it.quality] ?? CROP_QUALITIES.normal;
                    const qty = getShipQty(key, it.quantity);
                    const unitPrice = calculateFarmSellPrice(disp.sellPrice, 1, it.quality, farmLevel);
                    const totalPrice = calculateFarmSellPrice(disp.sellPrice, qty, it.quality, farmLevel);

                    return (
                      <div key={key} className="farm-card">
                        <div className="farm-card-row" style={{ flexWrap: 'wrap' }}>
                          <div className="row" style={{ gap: 10, flex: '1 1 220px' }}>
                            <div className="farm-item-icon" aria-hidden>
                              {disp.icon}
                            </div>
                            <div>
                              <div className="row wrap" style={{ gap: 6 }}>
                                <strong style={{ fontSize: 13.5 }}>{disp.name}</strong>
                                {it.quality !== 'normal' ? (
                                  <span
                                    className="farm-tag"
                                    style={{
                                      background: `${qDef.color}30`,
                                      color: 'var(--ink)',
                                      border: `1px solid ${qDef.color}`,
                                    }}
                                  >
                                    ★ {qDef.shortLabel} (×{qDef.priceMultiplier})
                                  </span>
                                ) : null}
                              </div>
                              <div className="muted" style={{ fontSize: 12 }}>
                                Tồn kho: <strong>{it.quantity}</strong> · Đơn giá:{' '}
                                <strong>{num(unitPrice)} Xu</strong>
                              </div>
                            </div>
                          </div>

                          {isOwner ? (
                            <div className="row" style={{ gap: 8 }}>
                              <div className="farm-qty-group">
                                <button
                                  type="button"
                                  className="farm-qty-btn"
                                  onClick={() => setShipQty(key, qty - 1, it.quantity)}
                                  aria-label="Giảm số lượng"
                                >
                                  −
                                </button>
                                <span
                                  className="tabular"
                                  style={{ minWidth: 26, textAlign: 'center', fontWeight: 700 }}
                                >
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  className="farm-qty-btn"
                                  onClick={() => setShipQty(key, qty + 1, it.quantity)}
                                  aria-label="Tăng số lượng"
                                >
                                  +
                                </button>
                                <button
                                  type="button"
                                  className="farm-qty-btn"
                                  onClick={() => setShipQty(key, it.quantity, it.quantity)}
                                >
                                  Max
                                </button>
                              </div>
                              <Button
                                size="sm"
                                variant="primary"
                                disabled={Boolean(actions.busyKey)}
                                loading={actions.busyKey === 'shipping:ship'}
                                onClick={() =>
                                  void actions.shipBatch([
                                    { itemId: it.itemId, quality: it.quality, quantity: qty },
                                  ])
                                }
                              >
                                <CoinIcon size={12} /> +{num(totalPrice)} Xu
                              </Button>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
