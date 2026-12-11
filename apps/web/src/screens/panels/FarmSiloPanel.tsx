import {
  ANIMALS,
  ARTISAN_RECIPES,
  ARTISAN_STATIONS,
  BAC_SAU_SHOP_ITEMS,
  CROP_QUALITIES,
  CROPS,
  getFarmItemMeta,
  getWarehouseTabForItem,
  ORCHARD_TREES,
  POND_FISHES,
  WAREHOUSE_UPGRADE_TIERS,
  type WarehouseTab,
} from '@cozy/game-data';
import { Anchor, ArrowUpCircle, BookOpen, Box, CheckCircle2, Cog, Pin, Truck } from 'lucide-react';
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
import { Button, CoinIcon, LoadingState, Modal, Progress } from '../../ui/primitives';
import './farm.css';

const SILO_TABS: readonly { id: 'all' | WarehouseTab; label: string; icon: string }[] = [
  { id: 'all', label: 'Tất cả', icon: '📦' },
  { id: 'crops', label: 'Nông sản', icon: '🌾' },
  { id: 'orchard', label: 'Trái cây', icon: '🍊' },
  { id: 'animal_products', label: 'Chăn nuôi & Cá', icon: '🥚' },
  { id: 'artisan', label: 'Thủ công', icon: '🍯' },
  { id: 'seeds_stocks', label: 'Hạt & Giống', icon: '🌱' },
  { id: 'supplies', label: 'Vật tư', icon: '🧪' },
];

export function FarmSiloPanel({ me, onClose }: { me: Me; onClose: () => void }) {
  const room = useUi((s) => s.room);
  const setPanel = useUi((s) => s.setPanel);
  const [mode, setMode] = useState<'silo' | 'almanac'>('silo');
  const [siloTab, setSiloTab] = useState<'all' | WarehouseTab>('all');
  const [almanacSection, setAlmanacSection] = useState<'crops' | 'orchard' | 'animals' | 'artisan'>('crops');
  const [confirmBuybackId, setConfirmBuybackId] = useState<string | null>(null);

  const isVisitingFriend = Boolean(room.ownerId && room.ownerId !== me.id);
  const { data: snapshot, isLoading } = useFarmSnapshot(me.id, me.id, true);
  const actions = useFarmActions(me, me.id);

  const items = snapshot?.warehouse.items ?? [];
  const capacity = snapshot?.warehouse.capacity ?? 100;
  const used = snapshot?.warehouse.used ?? items.reduce((sum, it) => sum + it.quantity, 0);
  const nextTier = WAREHOUSE_UPGRADE_TIERS.find((t) => t.capacity > capacity) ?? null;
  const nextCost = snapshot?.warehouse.nextUpgradeCost ?? nextTier?.upgradeCostCoin ?? null;
  const nextCap = snapshot?.warehouse.nextUpgradeCapacity ?? nextTier?.capacity ?? null;

  const filteredItems = items.filter((it) => {
    if (it.quantity <= 0) return false;
    if (siloTab === 'all') return true;
    return getWarehouseTabForItem(it.itemId) === siloTab;
  });

  const isSupplyBuybackEligible = (itemId: string): boolean => {
    if (isItemSellableProduce(itemId)) return false;
    return (
      BAC_SAU_SHOP_ITEMS.some((s) => s.id === itemId) ||
      itemId === 'tool_hoe' ||
      itemId === 'tool_watering_can' ||
      itemId.startsWith('seed_') ||
      itemId.startsWith('stock_') ||
      itemId.startsWith('sapling_') ||
      itemId.startsWith('feed_') ||
      itemId.startsWith('fertilizer_') ||
      itemId.startsWith('sprinkler_')
    );
  };

  const getSupplyBuybackUnit = (itemId: string): number => {
    const shopDef = BAC_SAU_SHOP_ITEMS.find((s) => s.id === itemId);
    const meta = getFarmItemMeta(itemId);
    return Math.max(
      1,
      Math.floor((shopDef?.coinPrice ?? meta?.buyPrice ?? (meta?.sellPrice ?? 20) * 2) * 0.5),
    );
  };

  const pinToFreeSeedSlot = (seedItemId: string) => {
    const farmUi = useFarmUi.getState();
    const seedSlots = [4, 5, 6, 7];
    const existing = seedSlots.find((idx) => farmUi.pinnedSlots[idx] === seedItemId);
    const emptySlot = seedSlots.find((idx) => !farmUi.pinnedSlots[idx]);
    const depletedSlot = seedSlots.find((idx) => {
      const pinned = farmUi.pinnedSlots[idx];
      return pinned ? getWarehouseStock(snapshot, pinned) <= 0 : true;
    });
    const targetSlot = existing ?? emptySlot ?? depletedSlot ?? 4;
    farmUi.pinSlotItem(targetSlot, seedItemId);
    farmUi.setActiveSlot(targetSlot);
    play('click');
    useUi.getState().toast({
      kind: 'success',
      title: `Đã gắn vào Phím ${targetSlot + 1}!`,
      body: `${getItemDisplay(seedItemId).name} sẵn sàng gieo nhanh ngoài ruộng.`,
    });
  };

  return (
    <Modal
      title="Nhà Kho Nông Sản Silo & Sổ Tay Nông Trại"
      description="Quản lý tồn kho theo phẩm chất, nâng cấp sức chứa lên tới 1,000 ngăn và tra cứu cẩm nang nông trang."
      onClose={onClose}
      width={780}
      footer={
        <>
          <Button
            variant="secondary"
            onClick={() => {
              play('click');
              useFarmUi.getState().setOrderBoardTab('shipping');
              setPanel('farm-orders');
            }}
          >
            <Truck size={15} /> Mở Thùng Xuất Hàng
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              play('click');
              setPanel('farm-market');
            }}
          >
            <Anchor size={15} /> Cảng Chợ Nổi (+35%–65%)
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              play('click');
              setPanel('farm-artisan');
            }}
          >
            <Cog size={15} /> Xưởng Chế Biến
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Đóng (Esc)
          </Button>
        </>
      }
    >
      {isLoading || !snapshot ? (
        <LoadingState rows={4} />
      ) : (
        <div className="stack" style={{ gap: 14 }}>
          {isVisitingFriend ? (
            <div className="farm-modal-banner" style={{ fontSize: 12.5 }}>
              🏡 Bạn đang thăm trang trại của bạn bè — đây là <strong>Kho Silo cá nhân của bạn</strong>.
            </div>
          ) : null}
          {/* Primary Mode Switch: Silo vs Almanac */}
          <div className="farm-tabs" role="tablist" aria-label="Chế độ xem Kho Silo">
            <button
              type="button"
              role="tab"
              className="farm-tab"
              aria-selected={mode === 'silo'}
              onClick={() => {
                play('click');
                setMode('silo');
              }}
            >
              <Box size={15} /> Kho Silo ({used}/{capacity})
            </button>
            <button
              type="button"
              role="tab"
              className="farm-tab"
              aria-selected={mode === 'almanac'}
              onClick={() => {
                play('click');
                setMode('almanac');
              }}
            >
              <BookOpen size={15} /> Sổ Tay Nông Trại (Cẩm nang & ROI)
            </button>
          </div>

          {mode === 'silo' ? (
            <div className="stack" style={{ gap: 12 }}>
              {/* Real Tiered Capacity Bar */}
              <div className="farm-card" style={{ background: 'var(--surface-2)' }}>
                <div className="farm-card-row" style={{ flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 13.5 }}>
                    Sức chứa Kho Silo: <strong className="tabular">{used}</strong> /{' '}
                    <strong className="tabular">{capacity}</strong> ngăn
                  </span>
                  {nextCost !== null && nextCap !== null ? (
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={me.balances.coin < nextCost || Boolean(actions.busyKey)}
                      loading={actions.busyKey === 'upgrade:facility:silo'}
                      onClick={() => void actions.upgradeFacility('silo')}
                    >
                      <ArrowUpCircle size={14} /> Nâng lên {nextCap} ngăn ({num(nextCost)} Xu)
                    </Button>
                  ) : (
                    <span className="farm-tag farm-tag-roi">
                      <CheckCircle2 size={13} /> Đạt sức chứa tối đa 1,000 ngăn
                    </span>
                  )}
                </div>
                <Progress
                  value={used}
                  max={capacity}
                  tone={used >= capacity ? 'reward' : used > capacity * 0.8 ? 'reward' : 'success'}
                />
              </div>

              {/* Category Filter Chips */}
              <div className="farm-subtabs" role="group" aria-label="Lọc vật phẩm trong kho">
                {SILO_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="farm-chip-btn"
                    aria-pressed={siloTab === t.id}
                    onClick={() => {
                      play('click');
                      setSiloTab(t.id);
                    }}
                  >
                    <span aria-hidden>{t.icon}</span> {t.label}
                  </button>
                ))}
              </div>

              {/* Items Grid */}
              <div className="farm-scroll">
                {filteredItems.length === 0 ? (
                  <div
                    className="farm-card"
                    style={{ alignItems: 'center', textAlign: 'center', padding: 28 }}
                  >
                    <p className="muted">Danh mục này hiện chưa có vật phẩm trong Kho Silo.</p>
                  </div>
                ) : (
                  <div className="farm-silo-grid">
                    {filteredItems.map((it) => {
                      const disp = getItemDisplay(it.itemId);
                      const qDef = CROP_QUALITIES[it.quality] ?? CROP_QUALITIES.normal;
                      const isSeed = it.itemId.startsWith('seed_');
                      const isSellable = isItemSellableProduce(it.itemId);
                      const isSupplyBuyback = isSupplyBuybackEligible(it.itemId);
                      const buybackUnit = isSupplyBuyback ? getSupplyBuybackUnit(it.itemId) : 0;

                      return (
                        <article key={`${it.itemId}:${it.quality}`} className="farm-silo-card">
                          <span className="farm-silo-qty">×{it.quantity}</span>
                          <div className="farm-item-icon" aria-hidden>
                            {disp.icon}
                          </div>
                          <strong style={{ fontSize: 12.5, lineHeight: 1.25 }}>{disp.name}</strong>
                          {it.quality !== 'normal' ? (
                            <span
                              className="farm-tag"
                              style={{ background: `${qDef.color}30`, border: `1px solid ${qDef.color}` }}
                            >
                              ★ {qDef.shortLabel}
                            </span>
                          ) : null}
                          <span className="muted" style={{ fontSize: 11 }}>
                            {isSupplyBuyback
                              ? `Thanh lý: ${num(buybackUnit)} Xu / ${disp.unit}`
                              : `${num(disp.sellPrice)} Xu / ${disp.unit}`}
                          </span>
                          {isSeed ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => pinToFreeSeedSlot(it.itemId)}
                            >
                              <Pin size={12} /> Gắn phím nóng
                            </Button>
                          ) : it.itemId === 'tractor_part' || it.itemId === 'tractor_bio_fuel' ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                play('click');
                                setPanel('farm-tractor');
                              }}
                            >
                              🚜 Trạm Máy Cày →
                            </Button>
                          ) : it.itemId === 'helper_contract_voucher' || it.itemId === 'ai_scarecrow_chip' ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                play('click');
                                setPanel('farm-helpers');
                              }}
                            >
                              🤖 Đội Trợ Lý →
                            </Button>
                          ) : isSellable ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                play('click');
                                useFarmUi.getState().setOrderBoardTab('shipping');
                                setPanel('farm-orders');
                              }}
                            >
                              Xuất bán →
                            </Button>
                          ) : null}
                          {isSupplyBuyback ? (
                            confirmBuybackId === it.itemId ? (
                              <Button
                                size="sm"
                                variant="danger"
                                disabled={Boolean(actions.busyKey)}
                                loading={actions.busyKey === `sell:${it.itemId}`}
                                onClick={() => {
                                  setConfirmBuybackId(null);
                                  void actions.sellProduce(it.itemId, 1, undefined, it.quality);
                                }}
                              >
                                Bán 1 (+{num(buybackUnit)} Xu)?
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={Boolean(actions.busyKey)}
                                title={`Thanh lý bớt vật tư dư nhận 50% giá gốc (${num(buybackUnit)} Xu/cái)`}
                                onClick={() => {
                                  play('click');
                                  setConfirmBuybackId(it.itemId);
                                }}
                              >
                                💰 Bán dư (50%)
                              </Button>
                            )
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* FARM ALMANAC TAB */
            <div className="stack" style={{ gap: 10 }}>
              <div className="farm-subtabs" role="group" aria-label="Danh mục Sổ Tay Nông Trại">
                {[
                  { id: 'crops', label: `🌾 Cây & Hoa (${Object.keys(CROPS).length})` },
                  { id: 'orchard', label: `🍊 Cây ăn trái (${Object.keys(ORCHARD_TREES).length})` },
                  {
                    id: 'animals',
                    label: `🐄 Chăn nuôi & Ao (${Object.keys(ANIMALS).length + Object.keys(POND_FISHES).length})`,
                  },
                  { id: 'artisan', label: `🍯 Thủ công (${Object.keys(ARTISAN_RECIPES).length})` },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="farm-chip-btn"
                    aria-pressed={almanacSection === s.id}
                    onClick={() => {
                      play('click');
                      setAlmanacSection(s.id as typeof almanacSection);
                    }}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <div className="farm-scroll farm-card-grid">
                {almanacSection === 'crops'
                  ? Object.values(CROPS).map((crop) => {
                      const roi = computeCropRoi(crop);
                      return (
                        <article key={crop.id} className="farm-card">
                          <div className="farm-card-row">
                            <strong style={{ fontSize: 13.5 }}>
                              {getItemDisplay(crop.harvestItemId).icon} {crop.name}
                            </strong>
                            <span className="farm-tag farm-tag-sky">Lv.{crop.unlockLevel}</span>
                          </div>
                          <p className="muted" style={{ fontSize: 12 }}>
                            {crop.description}
                          </p>
                          <div className="farm-meta-row">
                            <span className="farm-tag">Giống: {num(crop.seedPrice)} Xu</span>
                            <span className="farm-tag farm-tag-gold">
                              <CoinIcon size={11} /> {num(crop.sellPrice)} Xu
                            </span>
                            <span className="farm-tag">{formatDurationVi(crop.growthDurationSec)}</span>
                            <span className="farm-tag farm-tag-roi">+{roi.profitPerMin} Xu/p</span>
                            {crop.valleyOnly ? (
                              <span className="farm-tag farm-tag-epic">🌸 Thung Lũng Hoa</span>
                            ) : null}
                            {crop.greenhouseOnly ? (
                              <span className="farm-tag farm-tag-sky">🌿 Nhà Kính</span>
                            ) : null}
                          </div>
                        </article>
                      );
                    })
                  : null}

                {almanacSection === 'orchard'
                  ? Object.values(ORCHARD_TREES).map((tree) => (
                      <article key={tree.species} className="farm-card">
                        <div className="farm-card-row">
                          <strong style={{ fontSize: 13.5 }}>🍊 {tree.name}</strong>
                          <span className="farm-tag farm-tag-sky">Lv.{tree.unlockLevel}</span>
                        </div>
                        <p className="muted" style={{ fontSize: 12 }}>
                          {tree.description}
                        </p>
                        <div className="farm-meta-row">
                          <span className="farm-tag">Giống: {num(tree.saplingPrice)} Xu</span>
                          <span className="farm-tag farm-tag-gold">
                            {num(tree.sellPrice)} Xu × ({tree.yieldMin}–{tree.yieldMax})
                          </span>
                          <span className="farm-tag farm-tag-roi">
                            Tái thu {formatDurationVi(tree.regrowSec)}
                          </span>
                        </div>
                      </article>
                    ))
                  : null}

                {almanacSection === 'animals' ? (
                  <>
                    {Object.values(ANIMALS).map((a) => (
                      <article key={a.type} className="farm-card">
                        <strong style={{ fontSize: 13.5 }}>{a.name}</strong>
                        <p className="muted" style={{ fontSize: 12 }}>
                          {a.description}
                        </p>
                        <div className="farm-meta-row">
                          <span className="farm-tag farm-tag-gold">
                            {a.yieldName} ({num(a.yieldPrice)} Xu)
                          </span>
                          <span className="farm-tag">Chu kỳ: {formatDurationVi(a.feedIntervalSec)}</span>
                          <span className="farm-tag">Ăn: {a.feedName}</span>
                        </div>
                      </article>
                    ))}
                    {Object.values(POND_FISHES).map((f) => (
                      <article key={f.species} className="farm-card">
                        <strong style={{ fontSize: 13.5 }}>🐟 {f.name}</strong>
                        <p className="muted" style={{ fontSize: 12 }}>
                          {f.description}
                        </p>
                        <div className="farm-meta-row">
                          <span className="farm-tag farm-tag-gold">{num(f.pricePerKg)} Xu/kg</span>
                          <span className="farm-tag">
                            {f.marketWeightMinKg}–{f.marketWeightMaxKg} kg
                          </span>
                          <span className="farm-tag">{formatDurationVi(f.growthDurationSec)}</span>
                        </div>
                      </article>
                    ))}
                  </>
                ) : null}

                {almanacSection === 'artisan'
                  ? Object.values(ARTISAN_RECIPES).map((r) => (
                      <article key={r.id} className="farm-card">
                        <div className="farm-card-row">
                          <strong style={{ fontSize: 13.5 }}>
                            {ARTISAN_STATIONS[r.stationId].icon} {r.name}
                          </strong>
                          <span className="farm-tag farm-tag-roi">+{r.valueAddPct}%</span>
                        </div>
                        <p className="muted" style={{ fontSize: 12 }}>
                          {r.description}
                        </p>
                        <div className="farm-meta-row">
                          <span className="farm-tag farm-tag-gold">
                            {num(r.sellPrice)} Xu ×{r.outputQuantity}
                          </span>
                          <span className="farm-tag">{formatDurationVi(r.processDurationSec)}</span>
                          <span className="farm-tag farm-tag-sky">Lv.{r.requiredFarmLevel}</span>
                        </div>
                      </article>
                    ))
                  : null}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
