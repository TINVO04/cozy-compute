import {
  TRACTOR_FUEL_CONFIG,
  TRACTOR_TIERS,
  type ActiveTractorTier,
  type TractorTier,
} from '@cozy/game-data';
import {
  Anchor,
  CheckCircle2,
  Fuel,
  Gauge,
  KeyRound,
  Lock,
  Sparkles,
  Store,
  Tractor,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import { net } from '../../game/net';
import { num, type Me } from '../../lib/api';
import { getWarehouseStock, useFarmActions, useFarmSnapshot } from '../../lib/farm-api';
import { useFarmUi } from '../../lib/farm-store';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { Button, CoinIcon, LoadingState, Modal, Progress } from '../../ui/primitives';
import './farm.css';

const ACTIVE_TIERS: readonly ActiveTractorTier[] = [1, 2, 3];

export function FarmTractorPanel({ me, onClose }: { me: Me; onClose: () => void }) {
  const room = useUi((s) => s.room);
  const setPanel = useUi((s) => s.setPanel);
  const tractorDriving = useFarmUi((s) => s.tractorDriving);
  const [tab, setTab] = useState<'upgrade' | 'fuel'>('upgrade');

  const { data: snapshot, isLoading, effectiveOwnerId, isOwner } = useFarmSnapshot(room.ownerId, me.id, true);
  const actions = useFarmActions(me, effectiveOwnerId);

  const tractor = snapshot?.tractor ?? {
    tier: 0 as TractorTier,
    fuel: 0,
    maxFuel: 100,
    lastSweepAt: null,
    totalSweeps: 0,
    cooldownMs: 2500,
    driveSpeedPx: 185,
    maxSweepPlots: 4,
  };

  const farmLevel = snapshot?.farm.level ?? 1;
  const tier = tractor.tier;
  const unlocked = tier >= 1;
  const currentDef = unlocked ? TRACTOR_TIERS[tier as ActiveTractorTier] : null;
  const nextTier = (tier < 3 ? tier + 1 : null) as ActiveTractorTier | null;
  const nextDef = nextTier ? TRACTOR_TIERS[nextTier] : null;

  const partStock = getWarehouseStock(snapshot, TRACTOR_FUEL_CONFIG.partItemId);
  const fuelCanStock = getWarehouseStock(snapshot, TRACTOR_FUEL_CONFIG.fuelItemId);
  const missingFuel = Math.max(0, tractor.maxFuel - tractor.fuel);
  const fuelPct = tractor.maxFuel > 0 ? Math.round((tractor.fuel / tractor.maxFuel) * 100) : 0;

  const coinRefuel30Cost = Math.min(30, missingFuel) * TRACTOR_FUEL_CONFIG.emergencyCoinPerFuel;
  const coinRefuelFullCost = missingFuel * TRACTOR_FUEL_CONFIG.emergencyCoinPerFuel;
  const cansForFull = Math.max(1, Math.ceil(missingFuel / TRACTOR_FUEL_CONFIG.fuelPerCanister));
  const usableCansForFull = Math.min(fuelCanStock, cansForFull);

  const handleToggleDrive = () => {
    if (!unlocked || !isOwner) return;
    play('farm_tractor_start');
    net.send('tractor:toggle', {});
    onClose();
  };

  return (
    <Modal
      title="Nhà Xe Máy Cày & Trạm Nhiên Liệu"
      description="Cơ giới hóa nông trang với Máy Cày Lv.1–3: di chuyển cực nhanh, quét xới/tưới/gieo/gặt cả hàng hoặc trọn luống chỉ với 1 phím [Space]!"
      onClose={onClose}
      width={780}
      footer={
        <>
          {isOwner ? (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  play('click');
                  setPanel('farm-market');
                }}
              >
                <Anchor size={15} /> Mua Linh Kiện & Nhiên Liệu Chợ Nổi
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  play('click');
                  setPanel('farm-shop');
                }}
              >
                <Store size={15} /> Tiệm Bác Sáu
              </Button>
            </>
          ) : null}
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
          {/* Hero Status Banner */}
          <div className="farm-modal-banner" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div className="row" style={{ gap: 12, flex: '1 1 320px' }}>
              <div className="farm-modal-avatar" aria-hidden>
                🚜
              </div>
              <div className="stack" style={{ gap: 3, flex: 1 }}>
                <div className="row wrap" style={{ gap: 6 }}>
                  <strong style={{ fontSize: 15 }}>
                    {currentDef ? currentDef.name : 'Máy Cày Nông Trang (Chưa mở khóa)'}
                  </strong>
                  <span className={`farm-tag ${unlocked ? 'farm-tag-roi' : 'farm-tag-gold'}`}>
                    {unlocked ? `Lv.${tier}/3` : 'Yêu cầu Lv.3'}
                  </span>
                </div>
                <div className="muted" style={{ fontSize: 12.5 }}>
                  {currentDef
                    ? `Tốc độ ${currentDef.driveSpeedPx} px/s · Quét tối đa ${currentDef.maxSweepPlots} ô/lượt · Hồi chiêu ${(currentDef.sweepCooldownMs / 1000).toFixed(1)}g`
                    : 'Nhấn [T] để lên/xuống máy cày · [1–4] đổi chế độ · [Space/E] quét nguyên hàng hoặc trọn luống!'}
                </div>
                {unlocked ? (
                  <div className="farm-progress-wrap" style={{ marginTop: 4, maxWidth: 340 }}>
                    <div className="farm-progress-meta">
                      <span>
                        ⛽ Nhiên liệu sinh học: <strong>{tractor.fuel}</strong>/{tractor.maxFuel} ({fuelPct}%)
                      </span>
                      <span>Tiêu hao: {currentDef?.fuelPerSweep ?? 5}/lượt</span>
                    </div>
                    <Progress
                      value={tractor.fuel}
                      max={tractor.maxFuel}
                      tone={fuelPct <= 15 ? 'reward' : 'success'}
                    />
                  </div>
                ) : null}
              </div>
            </div>

            {isOwner && unlocked ? (
              <Button variant={tractorDriving ? 'secondary' : 'reward'} onClick={handleToggleDrive}>
                <Tractor size={16} />
                {tractorDriving ? 'Xuống Máy Cày [T]' : 'Lái Máy Cày Ngay [T]'}
              </Button>
            ) : null}
          </div>

          {!unlocked ? (
            /* Locked Showcase & Unlock Flow */
            <div className="stack" style={{ gap: 12 }}>
              <div
                className="farm-card is-locked"
                style={{ alignItems: 'center', textAlign: 'center', padding: 22 }}
              >
                <Lock size={28} color="var(--gold)" aria-hidden />
                <strong style={{ fontSize: 16 }}>Mở Khóa {TRACTOR_TIERS[1].name}</strong>
                <p className="muted" style={{ fontSize: 13, maxWidth: 540 }}>
                  {TRACTOR_TIERS[1].description} Hoạt động mượt mà trên cả Nông Trại Chính (64×44) lẫn Thung
                  Lũng Hoa (56×40) và đi thẳng qua Cổng Đông!
                </p>
                <div className="farm-meta-row" style={{ justifyContent: 'center' }}>
                  <span className="farm-tag farm-tag-gold">
                    <CoinIcon size={12} /> {num(TRACTOR_TIERS[1].upgradeCostCoin)} Xu
                  </span>
                  <span
                    className={`farm-tag ${farmLevel >= TRACTOR_TIERS[1].requiredFarmLevel ? 'farm-tag-roi' : 'farm-tag-danger'}`}
                  >
                    Yêu cầu Nông Trại Lv.{TRACTOR_TIERS[1].requiredFarmLevel} (Hiện Lv.{farmLevel})
                  </span>
                  <span className="farm-tag farm-tag-sky">Tặng đầy bình 100/100 ⛽</span>
                </div>
                {isOwner ? (
                  <Button
                    variant="reward"
                    disabled={
                      farmLevel < TRACTOR_TIERS[1].requiredFarmLevel ||
                      me.balances.coin < TRACTOR_TIERS[1].upgradeCostCoin ||
                      Boolean(actions.busyKey)
                    }
                    loading={actions.busyKey === 'tractor:unlock'}
                    onClick={() => void actions.unlockTractor()}
                  >
                    <KeyRound size={15} />
                    {farmLevel < TRACTOR_TIERS[1].requiredFarmLevel
                      ? `Cần Nông Trại Lv.${TRACTOR_TIERS[1].requiredFarmLevel}`
                      : me.balances.coin < TRACTOR_TIERS[1].upgradeCostCoin
                        ? 'Chưa đủ Xu'
                        : `Mở Khóa Máy Cày (${num(TRACTOR_TIERS[1].upgradeCostCoin)} Xu)`}
                  </Button>
                ) : (
                  <p className="muted" style={{ fontSize: 12.5 }}>
                    Chủ trang trại chưa mở khóa Máy Cày Nông Trang.
                  </p>
                )}
              </div>

              {/* Preview 3 Tiers */}
              <div className="farm-card-grid">
                {ACTIVE_TIERS.map((t) => {
                  const def = TRACTOR_TIERS[t];
                  return (
                    <article key={t} className="farm-card">
                      <div className="farm-card-row">
                        <strong style={{ fontSize: 13.5 }}>{def.name}</strong>
                        <span className="farm-tag farm-tag-sky">Lv.{def.requiredFarmLevel}+</span>
                      </div>
                      <p className="muted" style={{ fontSize: 12 }}>
                        {def.description}
                      </p>
                      <div className="farm-meta-row">
                        <span className="farm-tag farm-tag-roi">Quét {def.maxSweepPlots} ô</span>
                        <span className="farm-tag">Bình {def.maxFuel} ⛽</span>
                        <span className="farm-tag">{def.driveSpeedPx} px/s</span>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ) : (
            /* Unlocked Tabs: Upgrades vs Fuel & Stats */
            <>
              <div className="farm-tabs" role="tablist" aria-label="Quản lý Máy Cày">
                <button
                  type="button"
                  role="tab"
                  className="farm-tab"
                  aria-selected={tab === 'upgrade'}
                  onClick={() => {
                    play('click');
                    setTab('upgrade');
                  }}
                >
                  <Zap size={15} /> Nâng Cấp & Cấp Bậc (Lv.{tier}/3)
                </button>
                <button
                  type="button"
                  role="tab"
                  className="farm-tab"
                  aria-selected={tab === 'fuel'}
                  onClick={() => {
                    play('click');
                    setTab('fuel');
                  }}
                >
                  <Fuel size={15} /> Tiếp Nhiên Liệu & Thống Kê ({tractor.fuel}/{tractor.maxFuel})
                </button>
              </div>

              <div className="farm-scroll stack" style={{ gap: 12 }}>
                {tab === 'upgrade' ? (
                  <>
                    {/* Next Upgrade CTA Card */}
                    {nextDef && isOwner ? (
                      <div className="farm-card is-ready">
                        <div className="farm-card-row" style={{ flexWrap: 'wrap' }}>
                          <div className="stack" style={{ gap: 4, flex: '1 1 300px' }}>
                            <strong style={{ fontSize: 14.5 }}>⬆️ Nâng cấp lên {nextDef.name}</strong>
                            <p className="muted" style={{ fontSize: 12.5 }}>
                              {nextDef.description}
                            </p>
                            <div className="farm-meta-row">
                              <span
                                className={`farm-tag ${me.balances.coin >= nextDef.upgradeCostCoin ? 'farm-tag-gold' : 'farm-tag-danger'}`}
                              >
                                <CoinIcon size={12} /> {num(nextDef.upgradeCostCoin)} Xu
                              </span>
                              {nextDef.requiredParts > 0 ? (
                                <span
                                  className={`farm-tag ${partStock >= nextDef.requiredParts ? 'farm-tag-roi' : 'farm-tag-danger'}`}
                                >
                                  ⚙️ Linh Kiện Máy Cày: {partStock}/{nextDef.requiredParts}
                                </span>
                              ) : null}
                              <span
                                className={`farm-tag ${farmLevel >= nextDef.requiredFarmLevel ? 'farm-tag-roi' : 'farm-tag-danger'}`}
                              >
                                Yêu cầu Lv.{nextDef.requiredFarmLevel}
                              </span>
                            </div>
                          </div>
                          <div className="stack" style={{ gap: 6, alignItems: 'flex-end' }}>
                            <Button
                              variant="reward"
                              disabled={
                                farmLevel < nextDef.requiredFarmLevel ||
                                me.balances.coin < nextDef.upgradeCostCoin ||
                                partStock < nextDef.requiredParts ||
                                Boolean(actions.busyKey)
                              }
                              loading={actions.busyKey === 'tractor:upgrade'}
                              onClick={() => void actions.upgradeTractor()}
                            >
                              <Sparkles size={15} /> Nâng Cấp Lv.{nextDef.tier}
                            </Button>
                            {partStock < nextDef.requiredParts ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  play('click');
                                  setPanel('farm-market');
                                }}
                              >
                                ⛵ Săn Linh Kiện ở Chợ Nổi
                              </Button>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    ) : !nextDef ? (
                      <div className="farm-card is-ready">
                        <div className="farm-card-row">
                          <span className="farm-tag farm-tag-roi" style={{ fontSize: 13 }}>
                            <CheckCircle2 size={14} /> Đã đạt đỉnh cao Máy Cày Hoàng Kim Tự Hành Lv.3!
                          </span>
                          <span className="farm-tag farm-tag-gold">+10% Phẩm chất · +10% Thu hoạch kép</span>
                        </div>
                      </div>
                    ) : null}

                    {/* 3-Tier Comparison Grid */}
                    <div className="farm-card-grid">
                      {ACTIVE_TIERS.map((t) => {
                        const def = TRACTOR_TIERS[t];
                        const isCurrent = tier === t;
                        const isPassed = tier > t;
                        return (
                          <article
                            key={t}
                            className={`farm-card ${isCurrent ? 'is-ready' : isPassed ? 'is-done' : ''}`}
                          >
                            <div className="farm-card-row">
                              <strong style={{ fontSize: 13.5 }}>{def.name}</strong>
                              <span
                                className={`farm-tag ${isCurrent ? 'farm-tag-roi' : isPassed ? 'farm-tag-sky' : 'farm-tag-gold'}`}
                              >
                                {isCurrent
                                  ? 'Đang dùng'
                                  : isPassed
                                    ? '✓ Đã qua'
                                    : `Lv.${def.requiredFarmLevel}`}
                              </span>
                            </div>
                            <p className="muted" style={{ fontSize: 12 }}>
                              {def.description}
                            </p>
                            <div className="farm-meta-row">
                              <span className="farm-tag farm-tag-roi">
                                {def.sameRowOnly
                                  ? `1 hàng ${def.maxSweepPlots} ô`
                                  : `Cả luống ${def.maxSweepPlots} ô`}
                              </span>
                              <span className="farm-tag">
                                ⛽ {def.maxFuel} ({def.fuelPerSweep}/lượt)
                              </span>
                              <span className="farm-tag">⚡ {def.driveSpeedPx} px/s</span>
                              {def.harvestQualityBonusPct > 0 ? (
                                <span className="farm-tag farm-tag-gold">
                                  +{def.harvestQualityBonusPct}% Phẩm chất
                                </span>
                              ) : null}
                              {def.doubleHarvestChance > 0 ? (
                                <span className="farm-tag farm-tag-epic">
                                  +{Math.round(def.doubleHarvestChance * 100)}% Thu kép
                                </span>
                              ) : null}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  /* Fuel & Stats Tab */
                  <div className="stack" style={{ gap: 12 }}>
                    {isOwner ? (
                      <div className="farm-card-grid">
                        {/* Bio-Fuel Canister Refuel */}
                        <article className="farm-card">
                          <div className="farm-card-row">
                            <strong style={{ fontSize: 14 }}>⛽ Can Nhiên Liệu Sinh Học</strong>
                            <span className="farm-tag farm-tag-sky">Kho Silo: {fuelCanStock}</span>
                          </div>
                          <p className="muted" style={{ fontSize: 12.5 }}>
                            Mỗi can hồi +{TRACTOR_FUEL_CONFIG.fuelPerCanister} nhiên liệu. Giá ưu đãi chỉ{' '}
                            {TRACTOR_FUEL_CONFIG.canisterMarketPrice} Xu tại Ghe Cơ Khí Chợ Nổi!
                          </p>
                          <div className="row wrap" style={{ gap: 8 }}>
                            {fuelCanStock > 0 ? (
                              <>
                                <Button
                                  size="sm"
                                  variant="primary"
                                  disabled={missingFuel <= 0 || Boolean(actions.busyKey)}
                                  loading={actions.busyKey === 'tractor:refuel:fuel_item'}
                                  onClick={() => void actions.refuelTractor('fuel_item', 1)}
                                >
                                  Đổ 1 Can (+{TRACTOR_FUEL_CONFIG.fuelPerCanister} ⛽)
                                </Button>
                                {usableCansForFull > 1 ? (
                                  <Button
                                    size="sm"
                                    variant="reward"
                                    disabled={missingFuel <= 0 || Boolean(actions.busyKey)}
                                    loading={actions.busyKey === 'tractor:refuel:fuel_item'}
                                    onClick={() => void actions.refuelTractor('fuel_item', usableCansForFull)}
                                  >
                                    Đổ Đầy ({usableCansForFull} Can)
                                  </Button>
                                ) : null}
                              </>
                            ) : (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  play('click');
                                  setPanel('farm-market');
                                }}
                              >
                                ⛵ Mua Nhiên Liệu Chợ Nổi
                              </Button>
                            )}
                          </div>
                        </article>

                        {/* Emergency Coin Refuel */}
                        <article className="farm-card">
                          <div className="farm-card-row">
                            <strong style={{ fontSize: 14 }}>🪙 Tiếp Nhiên Liệu Nhanh Bằng Xu</strong>
                            <span className="farm-tag farm-tag-gold">
                              {TRACTOR_FUEL_CONFIG.emergencyCoinPerFuel} Xu / 1 ⛽
                            </span>
                          </div>
                          <p className="muted" style={{ fontSize: 12.5 }}>
                            Bơm trực tiếp tại trạm khi hết Can Nhiên Liệu trong kho, đảm bảo máy cày không bao
                            giờ ngừng giữa vụ!
                          </p>
                          <div className="row wrap" style={{ gap: 8 }}>
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={
                                missingFuel <= 0 ||
                                me.balances.coin < coinRefuel30Cost ||
                                Boolean(actions.busyKey)
                              }
                              loading={actions.busyKey === 'tractor:refuel:coin'}
                              onClick={() => void actions.refuelTractor('coin', Math.min(30, missingFuel))}
                            >
                              +{Math.min(30, missingFuel)} ⛽ ({num(coinRefuel30Cost)} Xu)
                            </Button>
                            <Button
                              size="sm"
                              variant="primary"
                              disabled={
                                missingFuel <= 0 ||
                                me.balances.coin < coinRefuelFullCost ||
                                Boolean(actions.busyKey)
                              }
                              loading={actions.busyKey === 'tractor:refuel:coin'}
                              onClick={() => void actions.refuelTractor('coin', missingFuel)}
                            >
                              Đổ Đầy Bình ({num(coinRefuelFullCost)} Xu)
                            </Button>
                          </div>
                        </article>
                      </div>
                    ) : null}

                    {/* Telemetry & Keybinds Card */}
                    <div className="farm-card" style={{ background: 'var(--surface-2)' }}>
                      <strong style={{ fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Gauge size={16} color="var(--primary)" /> Thống Kê Vận Hành & Phím Tắt Máy Cày
                      </strong>
                      <div className="farm-meta-row">
                        <span className="farm-tag farm-tag-roi">
                          Tổng lượt quét luống: {num(tractor.totalSweeps)} lượt
                        </span>
                        <span className="farm-tag farm-tag-sky">
                          Phạm vi tối đa: {tractor.maxSweepPlots} ô
                        </span>
                        <span className="farm-tag">Linh kiện dự trữ: {partStock}</span>
                        <span className="farm-tag">Tốc độ: {tractor.driveSpeedPx} px/s</span>
                      </div>
                      <div className="muted" style={{ fontSize: 12.5 }}>
                        <strong>Điều khiển nhanh:</strong> <kbd className="kbd">T</kbd> Lên / Xuống máy ·{' '}
                        <kbd className="kbd">1</kbd>–<kbd className="kbd">4</kbd> hoặc{' '}
                        <kbd className="kbd">R</kbd> đổi chế độ (Xới / Tưới / Gieo / Gặt) ·{' '}
                        <kbd className="kbd">Space</kbd> hoặc <kbd className="kbd">E</kbd> quét toàn bộ vùng
                        sáng màu vàng-xanh!
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
