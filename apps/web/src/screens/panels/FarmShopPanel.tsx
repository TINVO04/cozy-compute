import {
  BAC_SAU_SHOP_ITEMS,
  calculateFarmSellPrice,
  CROP_QUALITIES,
  CROPS,
  getFarmReputationPerk,
  MAX_FARM_SHOP_QUANTITY,
  ORCHARD_TREES,
  type FarmShopCategory,
  type FarmShopItemDef,
} from '@cozy/game-data';
import {
  Anchor,
  Award,
  CheckCircle2,
  Clock,
  DollarSign,
  ScrollText,
  ShoppingBag,
  TrendingUp,
  Truck,
} from 'lucide-react';
import { useState } from 'react';
import { num, type Me } from '../../lib/api';
import {
  computeCropRoi,
  formatDurationVi,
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
import { SdvQtyStepper, SdvShopBtn, SdvShopFrame } from './SdvShopShell';
import './farm.css';

type ShopTab = 'buy' | 'sell' | 'contracts';

const SHOP_CATEGORIES: readonly { id: 'all' | FarmShopCategory; label: string; icon: string }[] = [
  { id: 'all', label: 'Tất cả', icon: '🧺' },
  { id: 'seeds', label: 'Hạt giống', icon: '🌱' },
  { id: 'orchard', label: 'Cây & Ong', icon: '🍊' },
  { id: 'livestock', label: 'Con giống & Cá', icon: '🐾' },
  { id: 'feed', label: 'Thức ăn', icon: '🌾' },
  { id: 'supplies', label: 'Phân & Vật tư', icon: '🧪' },
];

export function FarmShopPanel({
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
  const [activeTab, setActiveTab] = useState<ShopTab>('buy');
  const [category, setCategory] = useState<'all' | FarmShopCategory>('seeds');
  const [quantities, setQuantities] = useState<Record<string, number>>({});

  const isVisitingFriend = Boolean(room.ownerId && room.ownerId !== me.id);
  const { data: snapshot, isLoading } = useFarmSnapshot(me.id, me.id, true);
  const actions = useFarmActions(me, me.id);

  const farmLevel = snapshot?.farm?.level ?? 1;
  const sellBonusPct = snapshot?.farm?.sellBonusPct ?? 0;
  const repPerk = getFarmReputationPerk(snapshot?.farm?.reputation ?? 0);
  const discountPct = snapshot?.farm?.shopDiscountPct ?? repPerk.shopDiscountPct;
  const discountedUnitPrice = (basePrice: number) =>
    Math.max(1, Math.round(basePrice * (1 - discountPct / 100)));
  const warehouseItems = snapshot?.warehouse?.items ?? [];
  const sellableItems = warehouseItems.filter(
    (item) => item.quantity > 0 && isItemSellableProduce(item.itemId),
  );
  const contracts = snapshot?.todayContracts ?? [];
  const completedSet = new Set(snapshot?.completedContracts ?? []);

  const getQty = (id: string, max = MAX_FARM_SHOP_QUANTITY) =>
    Math.max(1, Math.min(max, quantities[id] ?? 1));
  const setQty = (id: string, val: number, max = MAX_FARM_SHOP_QUANTITY) =>
    setQuantities((prev) => ({ ...prev, [id]: Math.max(1, Math.min(max, val)) }));

  const filteredBuyItems = BAC_SAU_SHOP_ITEMS.filter(
    (item) => category === 'all' || item.category === category,
  );

  const cropBySeedId = new Map(Object.values(CROPS).map((c) => [c.seedItemId, c]));
  const treeBySaplingId = new Map(Object.values(ORCHARD_TREES).map((t) => [t.saplingItemId, t]));

  const renderBuyMeta = (item: FarmShopItemDef) => {
    const crop = cropBySeedId.get(item.id);
    if (crop) {
      const roi = computeCropRoi(crop);
      return (
        <div className="farm-meta-row" style={{ marginTop: 4 }}>
          <span className="farm-tag">
            <Clock size={11} /> {formatDurationVi(crop.growthDurationSec)}
          </span>
          <span className="farm-tag">
            Thu {crop.baseYieldMin}–{crop.baseYieldMax} ({num(crop.sellPrice)} Xu/cái)
          </span>
          <span className="farm-tag farm-tag-roi">
            <TrendingUp size={11} /> +{roi.profitPerMin} Xu/phút
          </span>
          {crop.greenhouseOnly ? <span className="farm-tag farm-tag-epic">Nhà Kính</span> : null}
          {crop.valleyOnly ? <span className="farm-tag farm-tag-epic">🌸 Thung Lũng Hoa</span> : null}
          {crop.apiarySynergy ? <span className="farm-tag farm-tag-gold">🌻 +25% Ong</span> : null}
        </div>
      );
    }
    const tree = treeBySaplingId.get(item.id);
    if (tree) {
      return (
        <div className="farm-meta-row" style={{ marginTop: 4 }}>
          <span className="farm-tag">
            <Clock size={11} /> Trồng 1 lần · Tái thu {formatDurationVi(tree.regrowSec)}
          </span>
          <span className="farm-tag farm-tag-roi">
            {tree.yieldMin}–{tree.yieldMax} trái × {num(tree.sellPrice)} Xu
          </span>
        </div>
      );
    }
    return null;
  };

  const renderEmbeddedMeta = (item: FarmShopItemDef) => {
    const crop = cropBySeedId.get(item.id);
    if (crop) {
      const roi = computeCropRoi(crop);
      return (
        <div className="sdv-tags">
          <span className="sdv-tag is-neutral">
            <Clock size={10} /> {formatDurationVi(crop.growthDurationSec)}
          </span>
          <span className="sdv-tag is-neutral">
            Thu {crop.baseYieldMin}–{crop.baseYieldMax} ({num(crop.sellPrice)} Xu/cái)
          </span>
          <span className="sdv-tag is-roi">
            <TrendingUp size={10} /> +{roi.profitPerMin} Xu/p
          </span>
          {crop.greenhouseOnly ? <span className="sdv-tag is-epic">Nhà Kính</span> : null}
          {crop.valleyOnly ? <span className="sdv-tag is-epic">🌸 Thung Lũng Hoa</span> : null}
          {crop.apiarySynergy ? <span className="sdv-tag is-gold">🌻 +25% Ong</span> : null}
        </div>
      );
    }
    const tree = treeBySaplingId.get(item.id);
    if (tree) {
      return (
        <div className="sdv-tags">
          <span className="sdv-tag is-neutral">
            <Clock size={10} /> Trồng 1 lần · Tái thu {formatDurationVi(tree.regrowSec)}
          </span>
          <span className="sdv-tag is-roi">
            {tree.yieldMin}–{tree.yieldMax} trái × {num(tree.sellPrice)} Xu
          </span>
        </div>
      );
    }
    return null;
  };

  if (embedded) {
    return (
      <SdvShopFrame
        icon={<ShoppingBag size={16} />}
        title="Tiệm Nông Nghiệp Bác Sáu"
        wallets={
          <>
            <span className="sdv-meta-pill">Lv.{farmLevel}</span>
            {discountPct > 0 ? <span className="sdv-meta-pill">★ -{discountPct}%</span> : null}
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
            <div className="sdv-tabs" role="tablist" aria-label="Dịch vụ Tiệm Bác Sáu">
              {[
                { id: 'buy', label: 'Mua Vật Tư & Giống', icon: ShoppingBag },
                { id: 'sell', label: `Bán Sỉ (+${sellBonusPct}% Mastery)`, icon: DollarSign },
                { id: 'contracts', label: 'Hợp Đồng Chợ (+25%)', icon: ScrollText },
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    className="sdv-tab"
                    aria-selected={activeTab === t.id}
                    onClick={() => {
                      play('click');
                      setActiveTab(t.id as ShopTab);
                    }}
                  >
                    <Icon size={13} /> {t.label}
                  </button>
                );
              })}
            </div>
            {activeTab === 'buy' ? (
              <div className="sdv-chips" role="group" aria-label="Lọc theo danh mục vật tư">
                {SHOP_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="sdv-chip"
                    aria-pressed={category === c.id}
                    onClick={() => {
                      play('click');
                      setCategory(c.id);
                    }}
                  >
                    <span aria-hidden>{c.icon}</span> {c.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        }
        footer={
          <div className="sdv-tabs">
            <SdvShopBtn
              size="xs"
              variant="secondary"
              onClick={() => {
                play('click');
                setPanel('farm-market');
              }}
            >
              <Anchor size={12} /> Chợ Nổi (+35%–65%)
            </SdvShopBtn>
            <SdvShopBtn
              size="xs"
              variant="secondary"
              onClick={() => {
                play('click');
                useFarmUi.getState().setOrderBoardTab('orders');
                setPanel('farm-orders');
              }}
            >
              <Truck size={12} /> Bảng Đơn Hàng (+40%)
            </SdvShopBtn>
          </div>
        }
      >
        {isLoading ? (
          <LoadingState rows={4} />
        ) : activeTab === 'buy' ? (
          filteredBuyItems.map((item) => {
            const qty = getQty(item.id);
            const unitPrice = discountedUnitPrice(item.coinPrice);
            const totalCost = unitPrice * qty;
            const canAfford = me.balances.coin >= totalCost;
            const levelLocked = Boolean(item.unlockLevel && farmLevel < item.unlockLevel);
            const stock = getWarehouseStock(snapshot, item.id);
            const disp = getItemDisplay(item.id);

            return (
              <article key={item.id} className={`sdv-row ${levelLocked ? 'is-locked' : ''}`}>
                <div className="sdv-slot is-sm" aria-hidden>
                  <span className="sdv-slot-emoji">{disp.icon}</span>
                </div>
                <div className="sdv-row-main">
                  <div className="sdv-row-title">
                    <span>{item.name}</span>
                    <span className="sdv-tag is-neutral">Kho: {stock}</span>
                    {item.unlockLevel && item.unlockLevel > 1 ? (
                      <span className={`sdv-tag ${levelLocked ? 'is-danger' : 'is-sky'}`}>
                        Lv.{item.unlockLevel}
                      </span>
                    ) : null}
                  </div>
                  <p className="sdv-row-desc">{item.description}</p>
                  {renderEmbeddedMeta(item)}
                </div>
                <div className="sdv-row-act">
                  <span className="sdv-price tabular">
                    <CoinIcon size={12} /> {num(unitPrice)} Xu / {item.unit}
                    {discountPct > 0 && unitPrice < item.coinPrice ? (
                      <s style={{ opacity: 0.6, marginLeft: 4 }}>{num(item.coinPrice)}</s>
                    ) : null}
                  </span>
                  <div className="row" style={{ gap: 6 }}>
                    <SdvQtyStepper
                      value={qty}
                      max={MAX_FARM_SHOP_QUANTITY}
                      presets={[
                        { label: '×5', value: 5 },
                        { label: '×10', value: 10 },
                      ]}
                      ariaLabel={`số lượng ${item.name}`}
                      onChange={(next) => setQty(item.id, next)}
                    />
                    <SdvShopBtn
                      variant={canAfford && !levelLocked ? 'buy' : 'ghost'}
                      disabled={levelLocked || !canAfford || Boolean(actions.busyKey)}
                      loading={actions.busyKey === `buy:${item.id}`}
                      onClick={() => void actions.buyShopItem(item.id, qty)}
                    >
                      {levelLocked ? `Mở ở Lv.${item.unlockLevel}` : `Mua (${num(totalCost)} Xu)`}
                    </SdvShopBtn>
                  </div>
                </div>
              </article>
            );
          })
        ) : activeTab === 'sell' ? (
          sellableItems.length === 0 ? (
            <div className="sdv-empty">
              <strong>Kho Silo đang trống nông sản</strong>
              <span style={{ fontSize: 12 }}>
                Hãy thu hoạch cây trồng, chăn nuôi, ao cá hoặc chế biến trong Xưởng!
              </span>
            </div>
          ) : (
            sellableItems.map((item) => {
              const rowKey = `${item.itemId}:${item.quality}`;
              const disp = getItemDisplay(item.itemId);
              const qDef = CROP_QUALITIES[item.quality] ?? CROP_QUALITIES.normal;
              const qty = getQty(rowKey, item.quantity);
              const unitPrice = calculateFarmSellPrice(disp.sellPrice, 1, item.quality, farmLevel);
              const payout = calculateFarmSellPrice(disp.sellPrice, qty, item.quality, farmLevel);

              return (
                <article key={rowKey} className="sdv-row">
                  <div className="sdv-slot is-sm" aria-hidden>
                    <span className="sdv-slot-emoji">{disp.icon}</span>
                  </div>
                  <div className="sdv-row-main">
                    <div className="sdv-row-title">
                      <span>{disp.name}</span>
                      {item.quality !== 'normal' ? (
                        <span
                          className="sdv-tag"
                          style={{ background: `${qDef.color}30`, borderColor: qDef.color }}
                        >
                          ★ {qDef.shortLabel}
                        </span>
                      ) : null}
                    </div>
                    <div className="sdv-tags">
                      <span className="sdv-tag is-neutral">Tồn kho: {item.quantity}</span>
                      <span className="sdv-tag is-gold">Đơn giá: {num(unitPrice)} Xu</span>
                    </div>
                  </div>
                  <div className="sdv-row-act">
                    <div className="row" style={{ gap: 6 }}>
                      <SdvQtyStepper
                        value={qty}
                        max={item.quantity}
                        presets={[{ label: 'Max', value: item.quantity }]}
                        ariaLabel={`số lượng bán ${disp.name}`}
                        onChange={(next) => setQty(rowKey, next, item.quantity)}
                      />
                      <SdvShopBtn
                        variant="reward"
                        disabled={Boolean(actions.busyKey)}
                        loading={
                          actions.busyKey === 'shipping:ship' || actions.busyKey === `sell:${item.itemId}`
                        }
                        onClick={() => void actions.sellProduce(item.itemId, qty, undefined, item.quality)}
                      >
                        <CoinIcon size={12} /> Bán (+{num(payout)} Xu)
                      </SdvShopBtn>
                    </div>
                  </div>
                </article>
              );
            })
          )
        ) : contracts.length === 0 ? (
          <div className="sdv-empty">
            <strong>Chưa có hợp đồng chợ hôm nay</strong>
          </div>
        ) : (
          contracts.map((c) => {
            const stock = getWarehouseStock(snapshot, c.requiredItemId);
            const completed = completedSet.has(c.id);
            const satisfied = stock >= c.requiredQuantity && !completed;
            const disp = getItemDisplay(c.requiredItemId);

            return (
              <article
                key={c.id}
                className={`sdv-row ${completed ? 'is-done' : satisfied ? 'is-ready' : ''}`}
              >
                <div className="sdv-slot is-sm" aria-hidden>
                  <span className="sdv-slot-emoji">{disp.icon}</span>
                </div>
                <div className="sdv-row-main">
                  <div className="sdv-row-title">
                    <span>{c.title}</span>
                    {completed ? (
                      <span className="sdv-tag is-roi">
                        <CheckCircle2 size={10} /> Đã giao hôm nay
                      </span>
                    ) : null}
                  </div>
                  <p className="sdv-row-desc">
                    Đối tác: {c.clientName} · Giao {c.requiredQuantity}× {disp.name} (Có sẵn:{' '}
                    <strong>{stock}</strong>)
                  </p>
                  <div className="sdv-tags">
                    <span className="sdv-tag is-gold">
                      <CoinIcon size={10} /> +{num(c.rewardCoin)} Xu (+{c.bonusPercent}%)
                    </span>
                    <span className="sdv-tag is-sky">
                      <Award size={10} /> +{c.rewardFame} Danh tiếng
                    </span>
                  </div>
                </div>
                <div className="sdv-row-act">
                  <SdvShopBtn
                    variant={completed ? 'ghost' : satisfied ? 'reward' : 'secondary'}
                    disabled={!satisfied || Boolean(actions.busyKey)}
                    loading={actions.busyKey === `sell:${c.id}`}
                    onClick={() => void actions.sellProduce(c.requiredItemId, c.requiredQuantity, c.id)}
                  >
                    {completed ? '✓ Hoàn tất' : satisfied ? 'Giao Hợp Đồng' : 'Chưa đủ hàng'}
                  </SdvShopBtn>
                </div>
              </article>
            );
          })
        )}
      </SdvShopFrame>
    );
  }

  return (
    <Modal
      embedded={embedded}
      title="Tiệm Nông Nghiệp Bác Sáu"
      description="Hạt giống, cây ăn quả, con giống, thức ăn, phân bón & thu mua nông sản giá tốt tại Biên Hòa."
      onClose={onClose}
      width={780}
      footer={
        <>
          <Button
            variant="secondary"
            onClick={() => {
              play('click');
              setPanel('farm-market');
            }}
          >
            <Anchor size={15} /> Chợ Nổi (+35%–65%)
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              play('click');
              useFarmUi.getState().setOrderBoardTab('orders');
              setPanel('farm-orders');
            }}
          >
            <Truck size={15} /> Bảng Đơn Hàng (+40%)
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Đóng (Esc)
          </Button>
        </>
      }
    >
      {isLoading ? (
        <LoadingState rows={4} />
      ) : (
        <div className="stack" style={{ gap: 14 }}>
          {/* NPC Greeting + Balance */}
          <div className="farm-modal-banner" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div className="row" style={{ gap: 10 }}>
              <div className="farm-modal-avatar" aria-hidden>
                🌾
              </div>
              <div>
                <strong style={{ fontSize: 14 }}>Bác Sáu · Nông Dân Cựu Trào</strong>
                <div className="muted" style={{ fontSize: 12.5, fontStyle: 'italic' }}>
                  {isVisitingFriend
                    ? '“Đồ con mua ở đây sẽ gửi thẳng về Kho Silo nông trại của con nha!”'
                    : discountPct > 0
                      ? `“Con là ${repPerk.label}, bác giảm ngay ${discountPct}% mọi hạt giống & vật tư!”`
                      : '“Nhớ cuốc đất trước khi gieo, múc nước Giếng Cổ miễn phí rồi chăm chỉ tích Uy tín nha con!”'}
                </div>
              </div>
            </div>
            <div className="row wrap" style={{ gap: 8 }}>
              {discountPct > 0 ? (
                <span className="farm-tag farm-tag-roi">
                  ★ Giảm {discountPct}% ({repPerk.label})
                </span>
              ) : null}
              <span className="farm-tag farm-tag-gold" style={{ fontSize: 13 }}>
                <CoinIcon size={13} /> {num(me.balances.coin)} Xu
              </span>
              <span className="farm-tag">
                Silo: {snapshot?.warehouse.used ?? 0}/{snapshot?.warehouse.capacity ?? 100}
              </span>
            </div>
          </div>

          {/* 3 Main Tabs */}
          <div className="farm-tabs" role="tablist" aria-label="Dịch vụ Tiệm Bác Sáu">
            {[
              { id: 'buy', label: 'Mua Vật Tư & Giống', icon: ShoppingBag },
              { id: 'sell', label: `Bán Sỉ (+${sellBonusPct}% Mastery)`, icon: DollarSign },
              { id: 'contracts', label: 'Hợp Đồng Chợ (+25%)', icon: ScrollText },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  className="farm-tab"
                  aria-selected={activeTab === t.id}
                  onClick={() => {
                    play('click');
                    setActiveTab(t.id as ShopTab);
                  }}
                >
                  <Icon size={15} /> {t.label}
                </button>
              );
            })}
          </div>

          {/* TAB 1: BUY */}
          {activeTab === 'buy' ? (
            <div className="stack" style={{ gap: 10 }}>
              <div className="farm-subtabs" role="group" aria-label="Lọc theo danh mục vật tư">
                {SHOP_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="farm-chip-btn"
                    aria-pressed={category === c.id}
                    onClick={() => {
                      play('click');
                      setCategory(c.id);
                    }}
                  >
                    <span aria-hidden>{c.icon}</span> {c.label}
                  </button>
                ))}
              </div>

              <div className="farm-scroll farm-card-list">
                {filteredBuyItems.map((item) => {
                  const qty = getQty(item.id);
                  const unitPrice = discountedUnitPrice(item.coinPrice);
                  const totalCost = unitPrice * qty;
                  const canAfford = me.balances.coin >= totalCost;
                  const levelLocked = Boolean(item.unlockLevel && farmLevel < item.unlockLevel);
                  const stock = getWarehouseStock(snapshot, item.id);
                  const disp = getItemDisplay(item.id);

                  return (
                    <article key={item.id} className={`farm-card ${levelLocked ? 'is-locked' : ''}`}>
                      <div className="farm-card-row" style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
                        <div className="row" style={{ gap: 10, flex: '1 1 280px', alignItems: 'flex-start' }}>
                          <div className="farm-item-icon" aria-hidden>
                            {disp.icon}
                          </div>
                          <div style={{ flex: 1 }}>
                            <div className="row wrap" style={{ gap: 6 }}>
                              <strong style={{ fontSize: 14 }}>{item.name}</strong>
                              <span className="farm-tag">Kho: {stock}</span>
                              {item.unlockLevel && item.unlockLevel > 1 ? (
                                <span
                                  className={`farm-tag ${levelLocked ? 'farm-tag-danger' : 'farm-tag-sky'}`}
                                >
                                  Lv.{item.unlockLevel}
                                </span>
                              ) : null}
                            </div>
                            <p className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                              {item.description}
                            </p>
                            {renderBuyMeta(item)}
                          </div>
                        </div>

                        <div className="stack" style={{ gap: 6, alignItems: 'flex-end' }}>
                          <span className="farm-tag farm-tag-gold">
                            <CoinIcon size={12} /> {num(unitPrice)} Xu / {item.unit}
                            {discountPct > 0 && unitPrice < item.coinPrice ? (
                              <s style={{ opacity: 0.6, marginLeft: 4 }}>{num(item.coinPrice)}</s>
                            ) : null}
                          </span>
                          <div className="row" style={{ gap: 6 }}>
                            <div className="farm-qty-group">
                              <button
                                type="button"
                                className="farm-qty-btn"
                                onClick={() => setQty(item.id, qty - 1)}
                                aria-label={`Giảm số lượng ${item.name}`}
                              >
                                −
                              </button>
                              <span
                                className="tabular"
                                style={{ minWidth: 24, textAlign: 'center', fontWeight: 700 }}
                              >
                                {qty}
                              </span>
                              <button
                                type="button"
                                className="farm-qty-btn"
                                onClick={() => setQty(item.id, qty + 1)}
                                aria-label={`Tăng số lượng ${item.name}`}
                              >
                                +
                              </button>
                              <button
                                type="button"
                                className="farm-qty-btn"
                                onClick={() => setQty(item.id, 5)}
                              >
                                ×5
                              </button>
                              <button
                                type="button"
                                className="farm-qty-btn"
                                onClick={() => setQty(item.id, 10)}
                              >
                                ×10
                              </button>
                            </div>
                            <Button
                              size="sm"
                              variant={canAfford && !levelLocked ? 'primary' : 'secondary'}
                              disabled={levelLocked || !canAfford || Boolean(actions.busyKey)}
                              loading={actions.busyKey === `buy:${item.id}`}
                              onClick={() => void actions.buyShopItem(item.id, qty)}
                            >
                              {levelLocked ? `Mở ở Lv.${item.unlockLevel}` : `Mua (${num(totalCost)} Xu)`}
                            </Button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* TAB 2: SELL */}
          {activeTab === 'sell' ? (
            <div className="farm-scroll farm-card-list">
              {sellableItems.length === 0 ? (
                <div className="farm-card" style={{ alignItems: 'center', textAlign: 'center', padding: 28 }}>
                  <p className="muted">
                    Kho Silo đang trống nông sản. Hãy thu hoạch cây trồng, chăn nuôi, ao cá hoặc chế biến
                    trong Xưởng!
                  </p>
                </div>
              ) : (
                sellableItems.map((item) => {
                  const rowKey = `${item.itemId}:${item.quality}`;
                  const disp = getItemDisplay(item.itemId);
                  const qDef = CROP_QUALITIES[item.quality] ?? CROP_QUALITIES.normal;
                  const qty = getQty(rowKey, item.quantity);
                  const unitPrice = calculateFarmSellPrice(disp.sellPrice, 1, item.quality, farmLevel);
                  const payout = calculateFarmSellPrice(disp.sellPrice, qty, item.quality, farmLevel);

                  return (
                    <div key={rowKey} className="farm-card">
                      <div className="farm-card-row" style={{ flexWrap: 'wrap' }}>
                        <div className="row" style={{ gap: 10, flex: '1 1 240px' }}>
                          <div className="farm-item-icon" aria-hidden>
                            {disp.icon}
                          </div>
                          <div>
                            <div className="row wrap" style={{ gap: 6 }}>
                              <strong style={{ fontSize: 14 }}>{disp.name}</strong>
                              {item.quality !== 'normal' ? (
                                <span
                                  className="farm-tag"
                                  style={{ background: `${qDef.color}30`, border: `1px solid ${qDef.color}` }}
                                >
                                  ★ {qDef.shortLabel}
                                </span>
                              ) : null}
                            </div>
                            <div className="muted" style={{ fontSize: 12 }}>
                              Tồn kho: <strong>{item.quantity}</strong> · Đơn giá:{' '}
                              <strong>{num(unitPrice)} Xu</strong>
                            </div>
                          </div>
                        </div>

                        <div className="row" style={{ gap: 8 }}>
                          <div className="farm-qty-group">
                            <button
                              type="button"
                              className="farm-qty-btn"
                              onClick={() => setQty(rowKey, qty - 1, item.quantity)}
                              aria-label="Giảm số lượng bán"
                            >
                              −
                            </button>
                            <span
                              className="tabular"
                              style={{ minWidth: 24, textAlign: 'center', fontWeight: 700 }}
                            >
                              {qty}
                            </span>
                            <button
                              type="button"
                              className="farm-qty-btn"
                              onClick={() => setQty(rowKey, qty + 1, item.quantity)}
                              aria-label="Tăng số lượng bán"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              className="farm-qty-btn"
                              onClick={() => setQty(rowKey, item.quantity, item.quantity)}
                            >
                              Max
                            </button>
                          </div>
                          <Button
                            size="sm"
                            variant="reward"
                            disabled={Boolean(actions.busyKey)}
                            loading={
                              actions.busyKey === 'shipping:ship' || actions.busyKey === `sell:${item.itemId}`
                            }
                            onClick={() =>
                              void actions.sellProduce(item.itemId, qty, undefined, item.quality)
                            }
                          >
                            <CoinIcon size={12} /> Bán (+{num(payout)} Xu)
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : null}

          {/* TAB 3: CONTRACTS */}
          {activeTab === 'contracts' ? (
            <div className="farm-scroll farm-card-list">
              {contracts.map((c) => {
                const stock = getWarehouseStock(snapshot, c.requiredItemId);
                const completed = completedSet.has(c.id);
                const satisfied = stock >= c.requiredQuantity && !completed;
                const disp = getItemDisplay(c.requiredItemId);

                return (
                  <article
                    key={c.id}
                    className={`farm-card ${completed ? 'is-done' : satisfied ? 'is-ready' : ''}`}
                  >
                    <div className="farm-card-row" style={{ flexWrap: 'wrap' }}>
                      <div className="stack" style={{ gap: 4, flex: '1 1 320px' }}>
                        <div className="row wrap" style={{ gap: 6 }}>
                          <strong style={{ fontSize: 14 }}>{c.title}</strong>
                          {completed ? (
                            <span className="farm-tag farm-tag-roi">
                              <CheckCircle2 size={12} /> Đã giao hôm nay
                            </span>
                          ) : null}
                        </div>
                        <span className="muted" style={{ fontSize: 12 }}>
                          Đối tác: {c.clientName} · Yêu cầu: {c.requiredQuantity}× {disp.icon} {disp.name}{' '}
                          (Hiện có:{' '}
                          <strong
                            style={{ color: satisfied || completed ? 'var(--success)' : 'var(--danger)' }}
                          >
                            {stock}
                          </strong>
                          )
                        </span>
                        <div className="farm-meta-row">
                          <span className="farm-tag farm-tag-gold">
                            <CoinIcon size={12} /> +{num(c.rewardCoin)} Xu (+{c.bonusPercent}%)
                          </span>
                          <span className="farm-tag farm-tag-sky">
                            <Award size={12} /> +{c.rewardFame} Danh tiếng
                          </span>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant={completed ? 'ghost' : satisfied ? 'reward' : 'secondary'}
                        disabled={!satisfied || Boolean(actions.busyKey)}
                        loading={actions.busyKey === `sell:${c.id}`}
                        onClick={() => void actions.sellProduce(c.requiredItemId, c.requiredQuantity, c.id)}
                      >
                        {completed ? '✓ Hoàn tất' : satisfied ? 'Giao Hợp Đồng' : 'Chưa đủ hàng'}
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
