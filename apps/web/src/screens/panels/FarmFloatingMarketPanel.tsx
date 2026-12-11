import {
  calculateFloatingMarketSellPrice,
  CROP_QUALITIES,
  CROPS,
  FARM_VALLEY_REQUIRED_LEVEL,
  getFloatingMarketSchedule,
  type CropQuality,
  type FloatingMarketDockedBoatState,
  type MerchantBoatId,
} from '@cozy/game-data';
import {
  Anchor,
  Award,
  CalendarClock,
  CheckCircle2,
  Clock,
  Cog,
  Flame,
  PackageCheck,
  ShoppingBag,
  Sparkles,
  Tractor,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { num, type Me } from '../../lib/api';
import {
  computeCropRoi,
  formatDurationVi,
  getItemDisplay,
  getWarehouseStock,
  useFarmActions,
  useFarmClock,
  useFarmSnapshot,
  useFloatingMarket,
} from '../../lib/farm-api';
import { useFarmUi } from '../../lib/farm-store';
import { sanitizeDisplayText } from '../../lib/sanitize';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { Button, CoinIcon, LoadingState, Modal } from '../../ui/primitives';
import { SdvQtyStepper, SdvShopBtn, SdvShopFrame } from './SdvShopShell';
import './farm.css';

type MarketTab = 'trade' | 'supplies' | 'schedule';

export function FarmFloatingMarketPanel({
  me,
  onClose,
  embedded = false,
}: {
  me: Me;
  onClose: () => void;
  embedded?: boolean;
}) {
  const room = useUi((s) => s.room);
  const setPanel = useUi((s) => s.setPanel);
  const initialBoatId = useFarmUi((s) => s.activeMarketBoatId);

  const [tab, setTab] = useState<MarketTab>('trade');
  const [selectedBoatId, setSelectedBoatId] = useState<MerchantBoatId | null>(initialBoatId);
  const [showAllBoatSupplies, setShowAllBoatSupplies] = useState(false);

  useEffect(() => {
    if (initialBoatId) setSelectedBoatId(initialBoatId);
  }, [initialBoatId]);
  const [sellQtys, setSellQtys] = useState<Record<string, number>>({});
  const [buyQtys, setBuyQtys] = useState<Record<string, number>>({});

  const {
    data: snapshot,
    isLoading: snapLoading,
    effectiveOwnerId,
    isOwner,
  } = useFarmSnapshot(room.ownerId, me.id, true);
  const { data: marketData, isLoading: marketLoading } = useFloatingMarket(effectiveOwnerId, true);
  const actions = useFarmActions(me, effectiveOwnerId);
  const now = useFarmClock(true);

  const minuteBucket = Math.floor(now / 60_000);
  const fallbackMarket = useMemo(
    () => getFloatingMarketSchedule(new Date(minuteBucket * 60_000)),
    [minuteBucket],
  );
  const market = marketData ?? fallbackMarket;
  const boats = market.boats;

  const activeBoat: FloatingMarketDockedBoatState | undefined = useMemo(() => {
    if (selectedBoatId) {
      const found = boats.find((b) => b.boatId === selectedBoatId);
      if (found) return found;
    }
    return boats[0];
  }, [boats, selectedBoatId]);

  useEffect(() => {
    if (activeBoat?.boatId) {
      useUi.getState().switchDialogueNpc(activeBoat.boatId);
    }
  }, [activeBoat?.boatId]);

  const departsInSec = Math.max(0, Math.ceil((Date.parse(market.departsAt) - now) / 1000));
  const departingSoon = departsInSec > 0 && departsInSec <= 180;
  const farmLevel = snapshot?.farm.level ?? 1;
  const marketLocked = farmLevel < FARM_VALLEY_REQUIRED_LEVEL;
  const warehouseItems = useMemo(() => snapshot?.warehouse.items ?? [], [snapshot?.warehouse.items]);

  const cropBySeedId = useMemo(() => new Map(Object.values(CROPS).map((c) => [c.seedItemId, c])), []);

  // Matching Silo items eligible for surge selling on the selected boat
  const activeSurgeMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!activeBoat) return map;
    for (const s of activeBoat.surgeItems) {
      map.set(s.itemId, s.surgePct);
    }
    return map;
  }, [activeBoat]);

  const matchingSiloStacks = useMemo(() => {
    return warehouseItems
      .filter((it) => it.quantity > 0 && activeSurgeMap.has(it.itemId))
      .map((it) => {
        const surgePct = activeSurgeMap.get(it.itemId) ?? 0;
        const disp = getItemDisplay(it.itemId);
        const unitPrice = calculateFloatingMarketSellPrice(
          disp.sellPrice,
          1,
          it.quality,
          farmLevel,
          surgePct,
        );
        const fullPayout = calculateFloatingMarketSellPrice(
          disp.sellPrice,
          it.quantity,
          it.quality,
          farmLevel,
          surgePct,
        );
        return { ...it, surgePct, disp, unitPrice, fullPayout };
      })
      .sort((a, b) => b.fullPayout - a.fullPayout);
  }, [activeSurgeMap, farmLevel, warehouseItems]);

  const totalBulkSurgeCoin = matchingSiloStacks.reduce((sum, s) => sum + s.fullPayout, 0);

  const getSellQty = (key: string, max: number) => Math.max(1, Math.min(max, sellQtys[key] ?? max));
  const setSellQty = (key: string, val: number, max: number) =>
    setSellQtys((prev) => ({ ...prev, [key]: Math.max(1, Math.min(max, val)) }));

  const getBuyQty = (key: string, max: number) => Math.max(1, Math.min(Math.max(1, max), buyQtys[key] ?? 1));
  const setBuyQty = (key: string, val: number, max: number) =>
    setBuyQtys((prev) => ({ ...prev, [key]: Math.max(1, Math.min(Math.max(1, max), val)) }));

  const visibleSupplies = useMemo(() => {
    const sourceBoats = showAllBoatSupplies ? boats : activeBoat ? [activeBoat] : [];
    return sourceBoats.flatMap((boat) =>
      boat.supplies.map((sup) => ({
        boatId: boat.boatId,
        boatName: boat.name,
        accentColor: boat.accentColor,
        ...sup,
      })),
    );
  }, [activeBoat, boats, showAllBoatSupplies]);

  const shipmentOrder = activeBoat?.shipmentOrder;
  const shipmentSatisfied = Boolean(
    shipmentOrder &&
    !shipmentOrder.completed &&
    shipmentOrder.items.every((req) => getWarehouseStock(snapshot, req.itemId) >= req.quantity),
  );

  if (embedded) {
    return (
      <SdvShopFrame
        icon={<Anchor size={16} />}
        title="Cảng Chợ Nổi Giao Thương"
        wallets={
          <>
            <span className={`sdv-meta-pill ${departingSoon ? 'is-warn' : ''}`}>
              <Clock size={11} /> Rời bến: {formatDurationVi(departsInSec)}
            </span>
            <span className="sdv-meta-pill tabular">
              Silo {snapshot?.warehouse.used ?? 0}/{snapshot?.warehouse.capacity ?? 100}
            </span>
            <span className="sdv-wallet-pill tabular">
              <CoinIcon size={13} /> {num(me.balances.coin)} Xu
            </span>
          </>
        }
        subBar={
          <div className="stack" style={{ gap: 6, width: '100%' }}>
            <div className="sdv-berth-strip" role="group" aria-label="Chọn Ghe Thương Lái đang cập bến">
              {boats.map((boat) => {
                const selected = activeBoat?.boatId === boat.boatId;
                const topSurge = boat.surgeItems.reduce((m, s) => Math.max(m, s.surgePct), 0);
                const matchedCount = warehouseItems.filter(
                  (it) => it.quantity > 0 && boat.surgeItems.some((s) => s.itemId === it.itemId),
                ).length;
                return (
                  <button
                    key={boat.boatId}
                    type="button"
                    className={`sdv-berth-pill ${selected ? 'is-active' : ''}`}
                    aria-pressed={selected}
                    onClick={() => {
                      play('click');
                      setSelectedBoatId(boat.boatId);
                    }}
                  >
                    <div className="sdv-berth-top">
                      <span className="sdv-berth-name">
                        <span
                          className="farm-boat-dot"
                          style={{ background: boat.accentColor }}
                          aria-hidden
                        />
                        <span>{sanitizeDisplayText(boat.name, { maxLen: 48 })}</span>
                      </span>
                      <span className="sdv-tag is-surge">
                        <Flame size={10} /> +{topSurge}%
                      </span>
                    </div>
                    <div className="sdv-berth-sub">
                      <span>
                        Bến {boat.berthIndex + 1} · {boat.captainName}
                      </span>
                      {matchedCount > 0 ? (
                        <strong style={{ color: '#15803d' }}>{matchedCount} món sẵn</strong>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="sdv-tabs" role="tablist" aria-label="Dịch vụ Cảng Chợ Nổi">
              <button
                type="button"
                role="tab"
                className="sdv-tab"
                aria-selected={tab === 'trade'}
                onClick={() => {
                  play('click');
                  setTab('trade');
                }}
              >
                <Flame size={13} /> Bán Giá Đột Biến &amp; Chuyến Hàng
              </button>
              <button
                type="button"
                role="tab"
                className="sdv-tab"
                aria-selected={tab === 'supplies'}
                onClick={() => {
                  play('click');
                  setTab('supplies');
                }}
              >
                <ShoppingBag size={13} /> Vật Tư Quý &amp; Giống Hoa Lai
              </button>
              <button
                type="button"
                role="tab"
                className="sdv-tab"
                aria-selected={tab === 'schedule'}
                onClick={() => {
                  play('click');
                  setTab('schedule');
                }}
              >
                <CalendarClock size={13} /> Lịch Ghe Sắp Cập
              </button>
            </div>
          </div>
        }
        footer={
          isOwner ? (
            <div className="sdv-tabs">
              <SdvShopBtn
                size="xs"
                variant="secondary"
                onClick={() => {
                  play('click');
                  setPanel('farm-tractor');
                }}
              >
                <Tractor size={12} /> Trạm Máy Cày
              </SdvShopBtn>
              <SdvShopBtn
                size="xs"
                variant="secondary"
                onClick={() => {
                  play('click');
                  setPanel('farm-helpers');
                }}
              >
                <Users size={12} /> Đội Trợ Lý
              </SdvShopBtn>
            </div>
          ) : undefined
        }
      >
        {(snapLoading && !snapshot) || (marketLoading && !marketData && !snapshot) ? (
          <LoadingState rows={4} />
        ) : marketLocked ? (
          <div className="sdv-empty" style={{ padding: 24 }}>
            <strong>🔒 Cảng Chợ Nổi mở khóa từ Nông Trại Lv.{FARM_VALLEY_REQUIRED_LEVEL}</strong>
            <span style={{ fontSize: 12.5 }}>
              Hiện tại nông trại của bạn đang ở <strong>Lv.{farmLevel}</strong>. Hãy canh tác, hoàn thành Sổ
              Tay Tân Thủ &amp; giao đơn hàng tại Nông Trại Chính để mở khóa Thung Lũng Hoa &amp; Chợ Nổi!
            </span>
          </div>
        ) : tab === 'trade' && activeBoat ? (
          <>
            <div className="sdv-potion-bar">
              <div style={{ minWidth: 0 }}>
                <strong style={{ fontSize: 13 }}>
                  ⛵ {sanitizeDisplayText(activeBoat.name, { maxLen: 60 })} · {activeBoat.captainName}
                </strong>
                <div style={{ fontSize: 11.5, color: '#6e4a2f' }}>
                  “{sanitizeDisplayText(activeBoat.tagline, { maxLen: 140 })}”
                </div>
              </div>
              <div className="sdv-tags">
                {activeBoat.surgeItems.map((s) => {
                  const disp = getItemDisplay(s.itemId);
                  return (
                    <span key={s.itemId} className="sdv-tag is-surge">
                      {disp.icon} {disp.name} +{s.surgePct}%
                    </span>
                  );
                })}
              </div>
            </div>

            {shipmentOrder ? (
              <article
                className={`sdv-row ${shipmentOrder.completed ? 'is-done' : shipmentSatisfied ? 'is-ready' : ''}`}
              >
                <div className="sdv-row-main">
                  <div className="sdv-row-title">
                    <span className="sdv-tag is-epic">
                      <Anchor size={10} /> Chuyến Hàng (+{shipmentOrder.bonusPercent}%)
                    </span>
                    <span>{sanitizeDisplayText(shipmentOrder.title, { maxLen: 80 })}</span>
                    {shipmentOrder.completed ? (
                      <span className="sdv-tag is-roi">
                        <CheckCircle2 size={10} /> Đã giao
                      </span>
                    ) : null}
                  </div>
                  <p className="sdv-row-desc">
                    {sanitizeDisplayText(shipmentOrder.description, { maxLen: 160 })}
                  </p>
                  <div className="sdv-tags">
                    {shipmentOrder.items.map((req) => {
                      const have = getWarehouseStock(snapshot, req.itemId);
                      const ok = have >= req.quantity;
                      const disp = getItemDisplay(req.itemId);
                      return (
                        <span key={req.itemId} className={`sdv-tag ${ok ? 'is-roi' : 'is-danger'}`}>
                          {disp.icon} {disp.name}: {have}/{req.quantity}
                        </span>
                      );
                    })}
                    <span className="sdv-tag is-gold">+{num(shipmentOrder.rewardCoin)} Xu</span>
                    <span className="sdv-tag is-sky">+{shipmentOrder.rewardFame} Danh tiếng</span>
                  </div>
                </div>
                {isOwner ? (
                  <div className="sdv-row-act">
                    <SdvShopBtn
                      variant={shipmentOrder.completed ? 'ghost' : shipmentSatisfied ? 'reward' : 'secondary'}
                      disabled={shipmentOrder.completed || !shipmentSatisfied || Boolean(actions.busyKey)}
                      loading={
                        actions.busyKey === `market:ship:${activeBoat.boatId}:${shipmentOrder.orderId}`
                      }
                      onClick={() =>
                        void actions.fulfillBoatShipment(activeBoat.boatId, shipmentOrder.orderId)
                      }
                    >
                      {shipmentOrder.completed
                        ? 'Hoàn tất'
                        : shipmentSatisfied
                          ? 'Giao Chuyến!'
                          : 'Chưa đủ hàng'}
                    </SdvShopBtn>
                  </div>
                ) : null}
              </article>
            ) : null}

            <div className="sdv-section-label">
              <span>🔥 Nông sản đang được giá trên {activeBoat.name}</span>
              {isOwner && matchingSiloStacks.length > 0 ? (
                <SdvShopBtn
                  size="xs"
                  variant="reward"
                  disabled={Boolean(actions.busyKey)}
                  loading={actions.busyKey === `market:sell:${activeBoat.boatId}`}
                  onClick={() =>
                    void actions.sellFloatingMarketBulk(
                      activeBoat.boatId,
                      matchingSiloStacks.map((s) => ({
                        itemId: s.itemId,
                        quality: s.quality as CropQuality,
                        quantity: s.quantity,
                      })),
                    )
                  }
                >
                  <PackageCheck size={12} /> Bán Tất Cả (+{num(totalBulkSurgeCoin)} Xu)
                </SdvShopBtn>
              ) : null}
            </div>

            {matchingSiloStacks.length === 0 ? (
              <div className="sdv-empty">
                <span style={{ fontSize: 12.5 }}>
                  Kho Silo chưa có mặt hàng tăng giá của <strong>{activeBoat.name}</strong>. Thử ghe khác hoặc
                  ghé Xưởng Chế Biến!
                </span>
                {isOwner ? (
                  <div className="sdv-tabs">
                    <SdvShopBtn
                      size="xs"
                      variant="secondary"
                      onClick={() => {
                        play('click');
                        setPanel('farm-artisan');
                      }}
                    >
                      <Cog size={12} /> Mở Xưởng Chế Biến
                    </SdvShopBtn>
                    <SdvShopBtn
                      size="xs"
                      variant="buy"
                      onClick={() => {
                        play('click');
                        setTab('supplies');
                      }}
                    >
                      <ShoppingBag size={12} /> Xem Giống Hoa &amp; Vật Tư
                    </SdvShopBtn>
                  </div>
                ) : null}
              </div>
            ) : (
              matchingSiloStacks.map((st) => {
                const rowKey = `${activeBoat.boatId}:${st.itemId}:${st.quality}`;
                const qDef = CROP_QUALITIES[st.quality] ?? CROP_QUALITIES.normal;
                const qty = getSellQty(rowKey, st.quantity);
                const payout = calculateFloatingMarketSellPrice(
                  st.disp.sellPrice,
                  qty,
                  st.quality,
                  farmLevel,
                  st.surgePct,
                );

                return (
                  <article key={rowKey} className="sdv-row">
                    <div className="sdv-slot is-sm" aria-hidden>
                      <span className="sdv-slot-emoji">{st.disp.icon}</span>
                    </div>
                    <div className="sdv-row-main">
                      <div className="sdv-row-title">
                        <span>{st.disp.name}</span>
                        <span className="sdv-tag is-surge">+{st.surgePct}% Xu</span>
                        {st.quality !== 'normal' ? (
                          <span
                            className="sdv-tag"
                            style={{ background: `${qDef.color}30`, borderColor: qDef.color }}
                          >
                            ★ {qDef.shortLabel}
                          </span>
                        ) : null}
                      </div>
                      <div className="sdv-tags">
                        <span className="sdv-tag is-neutral">Tồn kho: {st.quantity}</span>
                        <span className="sdv-tag is-gold">
                          {num(st.unitPrice)} Xu/{st.disp.unit}
                        </span>
                      </div>
                    </div>
                    {isOwner ? (
                      <div className="sdv-row-act">
                        <div className="row" style={{ gap: 6 }}>
                          <SdvQtyStepper
                            value={qty}
                            max={st.quantity}
                            presets={[{ label: 'Max', value: st.quantity }]}
                            ariaLabel={`số lượng bán ${st.disp.name}`}
                            onChange={(next) => setSellQty(rowKey, next, st.quantity)}
                          />
                          <SdvShopBtn
                            variant="reward"
                            disabled={Boolean(actions.busyKey)}
                            loading={actions.busyKey === `market:sell:${activeBoat.boatId}`}
                            onClick={() =>
                              void actions.sellFloatingMarketBulk(activeBoat.boatId, [
                                { itemId: st.itemId, quality: st.quality, quantity: qty },
                              ])
                            }
                          >
                            <CoinIcon size={12} /> +{num(payout)} Xu
                          </SdvShopBtn>
                        </div>
                      </div>
                    ) : null}
                  </article>
                );
              })
            )}
          </>
        ) : tab === 'supplies' ? (
          <>
            <div className="sdv-section-label">
              <span>Hạn mức vật tư quý làm mới mỗi 3 giờ</span>
              <div className="sdv-chips">
                <button
                  type="button"
                  className="sdv-chip"
                  aria-pressed={!showAllBoatSupplies}
                  onClick={() => {
                    play('click');
                    setShowAllBoatSupplies(false);
                  }}
                >
                  Chỉ {activeBoat?.name ?? 'Ghe này'}
                </button>
                <button
                  type="button"
                  className="sdv-chip"
                  aria-pressed={showAllBoatSupplies}
                  onClick={() => {
                    play('click');
                    setShowAllBoatSupplies(true);
                  }}
                >
                  Tất cả {boats.length} Ghe
                </button>
              </div>
            </div>

            {visibleSupplies.map((sup) => {
              const key = `${sup.boatId}:${sup.itemId}`;
              const disp = getItemDisplay(sup.itemId);
              const crop = cropBySeedId.get(sup.itemId);
              const roi = crop ? computeCropRoi(crop) : null;
              const soldOut = sup.remainingQuota <= 0;
              const qty = getBuyQty(key, Math.max(1, sup.remainingQuota));
              const totalCost = sup.coinPrice * qty;
              const levelLocked = farmLevel < sup.requiredFarmLevel;
              const canAfford = me.balances.coin >= totalCost;
              const stock = getWarehouseStock(snapshot, sup.itemId);

              return (
                <article key={key} className={`sdv-row ${levelLocked || soldOut ? 'is-locked' : ''}`}>
                  <div className="sdv-slot is-sm" aria-hidden>
                    <span className="sdv-slot-emoji">{disp.icon}</span>
                  </div>
                  <div className="sdv-row-main">
                    <div className="sdv-row-title">
                      <span>{disp.name}</span>
                      <span className="sdv-tag is-neutral">Kho: {stock}</span>
                      <span className={`sdv-tag ${soldOut ? 'is-danger' : 'is-sky'}`}>
                        Còn {sup.remainingQuota}/{sup.slotQuota}
                      </span>
                      {sup.requiredFarmLevel > 1 ? (
                        <span className={`sdv-tag ${levelLocked ? 'is-danger' : 'is-roi'}`}>
                          Lv.{sup.requiredFarmLevel}
                        </span>
                      ) : null}
                    </div>
                    <p className="sdv-row-desc">
                      {disp.description}
                      {showAllBoatSupplies ? ` · Bán tại ${sup.boatName}` : ''}
                    </p>
                    {crop && roi ? (
                      <div className="sdv-tags">
                        <span className="sdv-tag is-epic">🌸 Thung Lũng Hoa</span>
                        <span className="sdv-tag is-neutral">
                          <Clock size={10} /> {formatDurationVi(crop.growthDurationSec)}
                        </span>
                        <span className="sdv-tag is-roi">
                          <TrendingUp size={10} /> +{roi.profitPerMin} Xu/p
                        </span>
                      </div>
                    ) : null}
                  </div>
                  {isOwner ? (
                    <div className="sdv-row-act">
                      <span className="sdv-price tabular">
                        <CoinIcon size={12} /> {num(sup.coinPrice)} Xu / {disp.unit}
                      </span>
                      <div className="row" style={{ gap: 6 }}>
                        <SdvQtyStepper
                          value={qty}
                          max={sup.remainingQuota}
                          disabled={soldOut}
                          presets={[{ label: 'Max', value: sup.remainingQuota }]}
                          ariaLabel={`số lượng mua ${disp.name}`}
                          onChange={(next) => setBuyQty(key, next, sup.remainingQuota)}
                        />
                        <SdvShopBtn
                          variant={canAfford && !levelLocked && !soldOut ? 'buy' : 'ghost'}
                          disabled={soldOut || levelLocked || !canAfford || Boolean(actions.busyKey)}
                          loading={actions.busyKey === `market:buy:${sup.boatId}:${sup.itemId}`}
                          onClick={() => void actions.buyFloatingMarketSupply(sup.boatId, sup.itemId, qty)}
                        >
                          {soldOut
                            ? 'Hết lượt'
                            : levelLocked
                              ? `Mở Lv.${sup.requiredFarmLevel}`
                              : `Mua (${num(totalCost)} Xu)`}
                        </SdvShopBtn>
                      </div>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </>
        ) : (
          <div className="sdv-grid-2">
            {market.upcomingBoats.map((up) => (
              <article key={up.boatId} className="sdv-tile">
                <div className="sdv-tile-body">
                  <div className="sdv-tile-head">
                    <span className="sdv-row-title">
                      <span className="farm-boat-dot" style={{ background: up.accentColor }} aria-hidden />
                      <span>{sanitizeDisplayText(up.name, { maxLen: 48 })}</span>
                    </span>
                    <span className="sdv-tag is-sky">
                      <Clock size={10} /> Sau {formatDurationVi(departsInSec)}
                    </span>
                  </div>
                  <p className="sdv-row-desc">
                    Thuyền trưởng: <strong>{up.captainName}</strong> — {up.tagline}
                  </p>
                  <div className="sdv-tags" style={{ marginTop: 4 }}>
                    {up.previewSurgeItems.map((s) => {
                      const disp = getItemDisplay(s.itemId);
                      return (
                        <span key={s.itemId} className="sdv-tag is-surge">
                          {disp.icon} {disp.name} +{s.surgePct}%
                        </span>
                      );
                    })}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </SdvShopFrame>
    );
  }

  return (
    <Modal
      embedded={embedded}
      title="Cảng Chợ Nổi Giao Thương · Sông Đồng Nai"
      description="Ghe thương lái cập bến theo khung 3 giờ (UTC+7): thu mua nông sản giá đột biến +35% đến +65%, nhận chuyến hàng +50% và bán vật tư quý hiếm!"
      onClose={onClose}
      width={860}
      footer={
        <>
          {isOwner ? (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  play('click');
                  setPanel('farm-tractor');
                }}
              >
                <Tractor size={15} /> Trạm Máy Cày
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  play('click');
                  setPanel('farm-helpers');
                }}
              >
                <Users size={15} /> Đội Trợ Lý
              </Button>
            </>
          ) : null}
          <Button variant="ghost" onClick={onClose}>
            Đóng (Esc)
          </Button>
        </>
      }
    >
      {(snapLoading && !snapshot) || (marketLoading && !marketData && !snapshot) ? (
        <LoadingState rows={4} />
      ) : (
        <div className="stack" style={{ gap: 14 }}>
          {/* Wharf Header Banner + Departure Timer */}
          {marketLocked ? (
            <div
              className="farm-card is-locked"
              style={{ alignItems: 'center', textAlign: 'center', padding: 18 }}
            >
              <strong style={{ fontSize: 15 }}>
                🔒 Cảng Chợ Nổi Giao Thương mở khóa ở Nông Trại Lv.{FARM_VALLEY_REQUIRED_LEVEL}
              </strong>
              <p className="muted" style={{ fontSize: 13 }}>
                Nông trại của bạn hiện đang ở <strong>Lv.{farmLevel}</strong>. Hãy trồng trọt, chăm vật nuôi
                và giao đơn hàng để lên Lv.{FARM_VALLEY_REQUIRED_LEVEL} rồi ghé Thung Lũng Hoa &amp; Chợ Nổi!
              </p>
            </div>
          ) : null}
          <div className="farm-modal-banner" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div className="row" style={{ gap: 10 }}>
              <div className="farm-modal-avatar" aria-hidden>
                ⛵
              </div>
              <div>
                <strong style={{ fontSize: 15 }}>Đoàn Ghe Chợ Nổi ({boats.length} bến đang cập)</strong>
                <div className="muted" style={{ fontSize: 12.5 }}>
                  Đổi đoàn ghe định kỳ 3 giờ · Giá đột biến tự động cộng dồn với Phẩm chất &amp; Cấp Nông
                  Trại!
                </div>
              </div>
            </div>
            <div className="row wrap" style={{ gap: 8 }}>
              <span className={`farm-tag ${departingSoon ? 'farm-tag-danger' : 'farm-tag-sky'}`}>
                <Clock size={12} /> Rời bến sau:{' '}
                <strong className="tabular">{formatDurationVi(departsInSec)}</strong>
              </span>
              <span className="farm-tag farm-tag-gold">
                <CoinIcon size={12} /> {num(me.balances.coin)} Xu
              </span>
              <span className="farm-tag">
                Silo: {snapshot?.warehouse.used ?? 0}/{snapshot?.warehouse.capacity ?? 100}
              </span>
            </div>
          </div>

          {/* 3 Docked Boat Selector Strip */}
          <div className="farm-boat-strip" role="group" aria-label="Chọn Ghe Thương Lái đang cập bến">
            {boats.map((boat) => {
              const selected = activeBoat?.boatId === boat.boatId;
              const topSurge = boat.surgeItems.reduce((m, s) => Math.max(m, s.surgePct), 0);
              const matchedCount = warehouseItems.filter(
                (it) => it.quantity > 0 && boat.surgeItems.some((s) => s.itemId === it.itemId),
              ).length;
              return (
                <button
                  key={boat.boatId}
                  type="button"
                  className={`farm-boat-pill ${selected ? 'is-active' : ''}`}
                  aria-pressed={selected}
                  onClick={() => {
                    play('click');
                    setSelectedBoatId(boat.boatId);
                  }}
                >
                  <div className="farm-card-row" style={{ width: '100%' }}>
                    <span className="row" style={{ gap: 6, minWidth: 0 }}>
                      <span className="farm-boat-dot" style={{ background: boat.accentColor }} aria-hidden />
                      <strong
                        style={{
                          fontSize: 13,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {sanitizeDisplayText(boat.name, { maxLen: 48 })}
                      </strong>
                    </span>
                    <span className="farm-tag farm-tag-surge">
                      <Flame size={11} /> +{topSurge}%
                    </span>
                  </div>
                  <div className="farm-card-row" style={{ width: '100%', fontSize: 11.5 }}>
                    <span className="muted">
                      Bến {boat.berthIndex + 1} · {boat.captainName}
                    </span>
                    {matchedCount > 0 ? (
                      <span style={{ color: 'var(--success)', fontWeight: 700 }}>
                        {matchedCount} món có sẵn
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Main Tabs */}
          <div className="farm-tabs" role="tablist" aria-label="Dịch vụ Cảng Chợ Nổi">
            <button
              type="button"
              role="tab"
              className="farm-tab"
              aria-selected={tab === 'trade'}
              onClick={() => {
                play('click');
                setTab('trade');
              }}
            >
              <Flame size={15} /> Bán Giá Đột Biến &amp; Chuyến Hàng
            </button>
            <button
              type="button"
              role="tab"
              className="farm-tab"
              aria-selected={tab === 'supplies'}
              onClick={() => {
                play('click');
                setTab('supplies');
              }}
            >
              <ShoppingBag size={15} /> Vật Tư Quý &amp; Giống Hoa Lai
            </button>
            <button
              type="button"
              role="tab"
              className="farm-tab"
              aria-selected={tab === 'schedule'}
              onClick={() => {
                play('click');
                setTab('schedule');
              }}
            >
              <CalendarClock size={15} /> Lịch Ghe Sắp Cập Bến
            </button>
          </div>

          {/* TAB 1: SURGE SELL & BOAT SHIPMENT */}
          {tab === 'trade' && activeBoat ? (
            <div className="farm-scroll stack" style={{ gap: 12 }}>
              {/* Active Boat Surge Showcase */}
              <div className="farm-card" style={{ background: 'var(--surface-2)' }}>
                <div className="farm-card-row" style={{ flexWrap: 'wrap' }}>
                  <div>
                    <strong style={{ fontSize: 14.5 }}>
                      ⛵ {sanitizeDisplayText(activeBoat.name, { maxLen: 60 })} · {activeBoat.captainName}
                    </strong>
                    <div className="muted" style={{ fontSize: 12 }}>
                      “{sanitizeDisplayText(activeBoat.tagline, { maxLen: 140 })}”
                    </div>
                  </div>
                  <div className="farm-meta-row">
                    {activeBoat.surgeItems.map((s) => {
                      const disp = getItemDisplay(s.itemId);
                      return (
                        <span key={s.itemId} className="farm-tag farm-tag-surge">
                          {disp.icon} {disp.name} <strong>+{s.surgePct}% Xu</strong>
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Boat Shipment Order (+50% Bonus) */}
              {shipmentOrder ? (
                <article
                  className={`farm-card ${shipmentOrder.completed ? 'is-done' : shipmentSatisfied ? 'is-ready' : ''}`}
                >
                  <div className="farm-card-row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
                    <div className="stack" style={{ gap: 4, flex: '1 1 360px' }}>
                      <div className="row wrap" style={{ gap: 6 }}>
                        <span className="farm-tag farm-tag-epic">
                          <Anchor size={11} /> Chuyến Hàng Chợ Nổi (+{shipmentOrder.bonusPercent}%)
                        </span>
                        <strong style={{ fontSize: 14.5 }}>
                          {sanitizeDisplayText(shipmentOrder.title, { maxLen: 80 })}
                        </strong>
                        {shipmentOrder.completed ? (
                          <span className="farm-tag farm-tag-roi">
                            <CheckCircle2 size={12} /> Đã giao chuyến này
                          </span>
                        ) : null}
                      </div>
                      <span className="muted" style={{ fontSize: 12 }}>
                        {sanitizeDisplayText(shipmentOrder.description, { maxLen: 160 })}
                      </span>
                      <div className="row wrap" style={{ gap: 6, marginTop: 2 }}>
                        {shipmentOrder.items.map((req) => {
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
                      <div className="farm-meta-row" style={{ marginTop: 2 }}>
                        <span className="farm-tag farm-tag-gold">
                          <CoinIcon size={12} /> +{num(shipmentOrder.rewardCoin)} Xu
                        </span>
                        <span className="farm-tag farm-tag-roi">+{shipmentOrder.rewardXp} XP</span>
                        <span className="farm-tag farm-tag-sky">
                          <Award size={12} /> +{shipmentOrder.rewardFame} Danh tiếng
                        </span>
                        <span className="farm-tag">+{shipmentOrder.rewardReputation} Uy tín</span>
                      </div>
                    </div>

                    {isOwner ? (
                      <Button
                        variant={
                          shipmentOrder.completed ? 'ghost' : shipmentSatisfied ? 'reward' : 'secondary'
                        }
                        disabled={shipmentOrder.completed || !shipmentSatisfied || Boolean(actions.busyKey)}
                        loading={
                          actions.busyKey === `market:ship:${activeBoat.boatId}:${shipmentOrder.orderId}`
                        }
                        onClick={() =>
                          void actions.fulfillBoatShipment(activeBoat.boatId, shipmentOrder.orderId)
                        }
                      >
                        {shipmentOrder.completed ? (
                          <>
                            <CheckCircle2 size={15} /> Hoàn tất
                          </>
                        ) : shipmentSatisfied ? (
                          <>
                            <Sparkles size={15} /> Giao Chuyến Hàng!
                          </>
                        ) : (
                          'Chưa đủ hàng'
                        )}
                      </Button>
                    ) : null}
                  </div>
                </article>
              ) : null}

              {/* Bulk Surge Produce Sell Section */}
              <div className="farm-card-row" style={{ flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 14 }}>🔥 Bán Nông Sản Đang Được Giá Trên {activeBoat.name}</strong>
                {isOwner && matchingSiloStacks.length > 0 ? (
                  <Button
                    size="sm"
                    variant="reward"
                    disabled={Boolean(actions.busyKey)}
                    loading={actions.busyKey === `market:sell:${activeBoat.boatId}`}
                    onClick={() =>
                      void actions.sellFloatingMarketBulk(
                        activeBoat.boatId,
                        matchingSiloStacks.map((s) => ({
                          itemId: s.itemId,
                          quality: s.quality as CropQuality,
                          quantity: s.quantity,
                        })),
                      )
                    }
                  >
                    <PackageCheck size={14} /> Bán Tất Cả Hàng Đột Biến (+{num(totalBulkSurgeCoin)} Xu)
                  </Button>
                ) : null}
              </div>

              {matchingSiloStacks.length === 0 ? (
                <div className="farm-card" style={{ alignItems: 'center', textAlign: 'center', padding: 22 }}>
                  <p className="muted" style={{ fontSize: 13 }}>
                    Kho Silo chưa có mặt hàng nào trong danh sách thu mua giá đột biến của{' '}
                    <strong>{activeBoat.name}</strong>. Thử chuyển sang Ghe bên cạnh hoặc ghé Xưởng Chế Biến!
                  </p>
                  {isOwner ? (
                    <div className="row wrap" style={{ gap: 8 }}>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          play('click');
                          setPanel('farm-artisan');
                        }}
                      >
                        <Cog size={14} /> Mở Xưởng Chế Biến
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => {
                          play('click');
                          setTab('supplies');
                        }}
                      >
                        <ShoppingBag size={14} /> Xem Giống Hoa &amp; Vật Tư
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="farm-card-list">
                  {matchingSiloStacks.map((st) => {
                    const rowKey = `${activeBoat.boatId}:${st.itemId}:${st.quality}`;
                    const qDef = CROP_QUALITIES[st.quality] ?? CROP_QUALITIES.normal;
                    const qty = getSellQty(rowKey, st.quantity);
                    const payout = calculateFloatingMarketSellPrice(
                      st.disp.sellPrice,
                      qty,
                      st.quality,
                      farmLevel,
                      st.surgePct,
                    );

                    return (
                      <div key={rowKey} className="farm-card">
                        <div className="farm-card-row" style={{ flexWrap: 'wrap' }}>
                          <div className="row" style={{ gap: 10, flex: '1 1 240px' }}>
                            <div className="farm-item-icon" aria-hidden>
                              {st.disp.icon}
                            </div>
                            <div>
                              <div className="row wrap" style={{ gap: 6 }}>
                                <strong style={{ fontSize: 14 }}>{st.disp.name}</strong>
                                <span className="farm-tag farm-tag-surge">
                                  <Flame size={11} /> +{st.surgePct}% Xu
                                </span>
                                {st.quality !== 'normal' ? (
                                  <span
                                    className="farm-tag"
                                    style={{
                                      background: `${qDef.color}30`,
                                      border: `1px solid ${qDef.color}`,
                                    }}
                                  >
                                    ★ {qDef.shortLabel}
                                  </span>
                                ) : null}
                              </div>
                              <div className="muted" style={{ fontSize: 12 }}>
                                Tồn kho: <strong>{st.quantity}</strong> · Giá đột biến:{' '}
                                <strong>
                                  {num(st.unitPrice)} Xu/{st.disp.unit}
                                </strong>
                              </div>
                            </div>
                          </div>

                          {isOwner ? (
                            <div className="row" style={{ gap: 8 }}>
                              <div className="farm-qty-group">
                                <button
                                  type="button"
                                  className="farm-qty-btn"
                                  onClick={() => setSellQty(rowKey, qty - 1, st.quantity)}
                                  aria-label={`Giảm số lượng bán ${st.disp.name}`}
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
                                  onClick={() => setSellQty(rowKey, qty + 1, st.quantity)}
                                  aria-label={`Tăng số lượng bán ${st.disp.name}`}
                                >
                                  +
                                </button>
                                <button
                                  type="button"
                                  className="farm-qty-btn"
                                  onClick={() => setSellQty(rowKey, st.quantity, st.quantity)}
                                >
                                  Max
                                </button>
                              </div>
                              <Button
                                size="sm"
                                variant="reward"
                                disabled={Boolean(actions.busyKey)}
                                loading={actions.busyKey === `market:sell:${activeBoat.boatId}`}
                                onClick={() =>
                                  void actions.sellFloatingMarketBulk(activeBoat.boatId, [
                                    { itemId: st.itemId, quality: st.quality, quantity: qty },
                                  ])
                                }
                              >
                                <CoinIcon size={12} /> +{num(payout)} Xu
                              </Button>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}

          {/* TAB 2: RARE SUPPLIES & HYBRID SEEDS */}
          {tab === 'supplies' ? (
            <div className="stack" style={{ gap: 10 }}>
              <div className="farm-card-row" style={{ flexWrap: 'wrap' }}>
                <span className="muted" style={{ fontSize: 12.5 }}>
                  Hạn mức vật tư quý hiếm làm mới mỗi 3 giờ theo từng Ghe Thương Lái.
                </span>
                <div className="farm-subtabs">
                  <button
                    type="button"
                    className="farm-chip-btn"
                    aria-pressed={!showAllBoatSupplies}
                    onClick={() => {
                      play('click');
                      setShowAllBoatSupplies(false);
                    }}
                  >
                    Chỉ {activeBoat?.name ?? 'Ghe đang chọn'}
                  </button>
                  <button
                    type="button"
                    className="farm-chip-btn"
                    aria-pressed={showAllBoatSupplies}
                    onClick={() => {
                      play('click');
                      setShowAllBoatSupplies(true);
                    }}
                  >
                    Tất cả {boats.length} Ghe đang cập
                  </button>
                </div>
              </div>

              <div className="farm-scroll farm-card-list">
                {visibleSupplies.map((sup) => {
                  const key = `${sup.boatId}:${sup.itemId}`;
                  const disp = getItemDisplay(sup.itemId);
                  const crop = cropBySeedId.get(sup.itemId);
                  const roi = crop ? computeCropRoi(crop) : null;
                  const soldOut = sup.remainingQuota <= 0;
                  const qty = getBuyQty(key, Math.max(1, sup.remainingQuota));
                  const totalCost = sup.coinPrice * qty;
                  const levelLocked = farmLevel < sup.requiredFarmLevel;
                  const canAfford = me.balances.coin >= totalCost;
                  const stock = getWarehouseStock(snapshot, sup.itemId);

                  return (
                    <article key={key} className={`farm-card ${levelLocked || soldOut ? 'is-locked' : ''}`}>
                      <div className="farm-card-row" style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
                        <div className="row" style={{ gap: 10, flex: '1 1 300px', alignItems: 'flex-start' }}>
                          <div className="farm-item-icon" aria-hidden>
                            {disp.icon}
                          </div>
                          <div style={{ flex: 1 }}>
                            <div className="row wrap" style={{ gap: 6 }}>
                              <strong style={{ fontSize: 14 }}>{disp.name}</strong>
                              <span className="farm-tag">Kho: {stock}</span>
                              <span className={`farm-tag ${soldOut ? 'farm-tag-danger' : 'farm-tag-sky'}`}>
                                Còn {sup.remainingQuota}/{sup.slotQuota} chuyến này
                              </span>
                              {sup.requiredFarmLevel > 1 ? (
                                <span
                                  className={`farm-tag ${levelLocked ? 'farm-tag-danger' : 'farm-tag-roi'}`}
                                >
                                  Lv.{sup.requiredFarmLevel}
                                </span>
                              ) : null}
                            </div>
                            <p className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                              {disp.description}
                              {showAllBoatSupplies ? ` · Bán tại ${sup.boatName}` : ''}
                            </p>
                            {crop && roi ? (
                              <div className="farm-meta-row" style={{ marginTop: 4 }}>
                                <span className="farm-tag farm-tag-epic">🌸 Thung Lũng Hoa</span>
                                <span className="farm-tag">
                                  <Clock size={11} /> {formatDurationVi(crop.growthDurationSec)}
                                </span>
                                <span className="farm-tag farm-tag-roi">
                                  <TrendingUp size={11} /> +{roi.profitPerMin} Xu/phút
                                </span>
                              </div>
                            ) : null}
                          </div>
                        </div>

                        {isOwner ? (
                          <div className="stack" style={{ gap: 6, alignItems: 'flex-end' }}>
                            <span className="farm-tag farm-tag-gold">
                              <CoinIcon size={12} /> {num(sup.coinPrice)} Xu / {disp.unit}
                            </span>
                            <div className="row" style={{ gap: 6 }}>
                              <div className="farm-qty-group">
                                <button
                                  type="button"
                                  className="farm-qty-btn"
                                  disabled={soldOut}
                                  onClick={() => setBuyQty(key, qty - 1, sup.remainingQuota)}
                                  aria-label={`Giảm số lượng mua ${disp.name}`}
                                >
                                  −
                                </button>
                                <span
                                  className="tabular"
                                  style={{ minWidth: 24, textAlign: 'center', fontWeight: 700 }}
                                >
                                  {soldOut ? 0 : qty}
                                </span>
                                <button
                                  type="button"
                                  className="farm-qty-btn"
                                  disabled={soldOut}
                                  onClick={() => setBuyQty(key, qty + 1, sup.remainingQuota)}
                                  aria-label={`Tăng số lượng mua ${disp.name}`}
                                >
                                  +
                                </button>
                                <button
                                  type="button"
                                  className="farm-qty-btn"
                                  disabled={soldOut}
                                  onClick={() => setBuyQty(key, sup.remainingQuota, sup.remainingQuota)}
                                >
                                  Max
                                </button>
                              </div>
                              <Button
                                size="sm"
                                variant={canAfford && !levelLocked && !soldOut ? 'primary' : 'secondary'}
                                disabled={soldOut || levelLocked || !canAfford || Boolean(actions.busyKey)}
                                loading={actions.busyKey === `market:buy:${sup.boatId}:${sup.itemId}`}
                                onClick={() =>
                                  void actions.buyFloatingMarketSupply(sup.boatId, sup.itemId, qty)
                                }
                              >
                                {soldOut
                                  ? 'Hết lượt'
                                  : levelLocked
                                    ? `Mở Lv.${sup.requiredFarmLevel}`
                                    : `Mua (${num(totalCost)} Xu)`}
                              </Button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* TAB 3: UPCOMING SCHEDULE FORECAST */}
          {tab === 'schedule' ? (
            <div className="farm-scroll farm-card-grid">
              {market.upcomingBoats.map((up) => (
                <article key={up.boatId} className="farm-card">
                  <div className="farm-card-row">
                    <span className="row" style={{ gap: 6 }}>
                      <span className="farm-boat-dot" style={{ background: up.accentColor }} aria-hidden />
                      <strong style={{ fontSize: 14 }}>{sanitizeDisplayText(up.name, { maxLen: 48 })}</strong>
                    </span>
                    <span className="farm-tag farm-tag-sky">
                      <Clock size={11} /> Sau {formatDurationVi(departsInSec)}
                    </span>
                  </div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    Thuyền trưởng: <strong>{up.captainName}</strong> — {up.tagline}
                  </div>
                  <div className="stack" style={{ gap: 4 }}>
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-2)' }}>
                      Dự báo mặt hàng tăng giá chuyến kế tiếp:
                    </span>
                    <div className="farm-meta-row">
                      {up.previewSurgeItems.map((s) => {
                        const disp = getItemDisplay(s.itemId);
                        return (
                          <span key={s.itemId} className="farm-tag farm-tag-surge">
                            {disp.icon} {disp.name} +{s.surgePct}%
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
