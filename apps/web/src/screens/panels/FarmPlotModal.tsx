import {
  CROP_QUALITIES,
  CROPS,
  FARM_ZONE_UNLOCKS,
  FERTILIZER_DEFS,
  getCropGrowthProgress,
  getFarmPlotBed,
  getPlotUnlockPrice,
  isValleySubZone,
  SPRINKLER_DEFS,
  type CropId,
  type FertilizerType,
} from '@cozy/game-data';
import { Droplets, Lock, Sparkles, Sprout, Store, Unlock } from 'lucide-react';
import { useState } from 'react';
import { num, type Me } from '../../lib/api';
import {
  computeCropRoi,
  formatDurationVi,
  getItemDisplay,
  getWarehouseStock,
  useFarmActions,
  useFarmClock,
  useFarmSnapshot,
} from '../../lib/farm-api';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { Button, CoinIcon, LoadingState, Modal, Progress } from '../../ui/primitives';
import './farm.css';

export function FarmPlotModal({ me, onClose }: { me: Me; onClose: () => void }) {
  const plotIndex = useUi((s) => s.activePlotIndex);
  const room = useUi((s) => s.room);
  const setPanel = useUi((s) => s.setPanel);
  const [selectedSeed, setSelectedSeed] = useState<string>('');
  const [selectedFert, setSelectedFert] = useState<FertilizerType | ''>('');

  const {
    data: snapshot,
    isLoading,
    effectiveOwnerId,
    isOwner,
  } = useFarmSnapshot(room.ownerId, me.id, plotIndex !== null && plotIndex !== undefined);
  const actions = useFarmActions(me, effectiveOwnerId);
  const now = useFarmClock(plotIndex !== null && plotIndex !== undefined);

  if (plotIndex === null || plotIndex === undefined) return null;

  const plot = snapshot?.plots.find((p) => p.plotIndex === plotIndex);
  const bed = getFarmPlotBed(plotIndex);
  const zoneDef = FARM_ZONE_UNLOCKS[bed.id];
  const unlockedZones = new Set(snapshot?.farm.unlockedZones ?? ['homestead', 'field_starter']);
  const zoneUnlocked = unlockedZones.has(bed.id);
  const farmLevel = snapshot?.farm.level ?? 1;
  const unlockCost = plot?.unlockPrice ?? getPlotUnlockPrice(plotIndex);
  const isLocked = plot ? !plot.isUnlocked : plotIndex >= 4;

  const availableSeeds = Object.values(CROPS)
    .map((crop) => ({
      crop,
      stock: getWarehouseStock(snapshot, crop.seedItemId),
    }))
    .filter((entry) => entry.stock > 0);

  const isValleyPlot = isValleySubZone(bed.id);
  const canSowCropOnBed = (crop: (typeof CROPS)[CropId]): boolean => {
    if (crop.greenhouseOnly && bed.id !== 'greenhouse') return false;
    if (crop.valleyOnly && !isValleyPlot) return false;
    return true;
  };

  const effectiveSelectedSeed =
    selectedSeed && availableSeeds.some((s) => s.crop.seedItemId === selectedSeed && canSowCropOnBed(s.crop))
      ? selectedSeed
      : (availableSeeds.find((s) => canSowCropOnBed(s.crop))?.crop.seedItemId ?? '');

  const fertStock = {
    bio: getWarehouseStock(snapshot, 'fertilizer_bio'),
    worm: getWarehouseStock(snapshot, 'fertilizer_worm'),
    golden: getWarehouseStock(snapshot, 'fertilizer_golden'),
  };
  const basicSprinklerStock = getWarehouseStock(snapshot, 'sprinkler_basic');
  const goldSprinklerStock = getWarehouseStock(snapshot, 'sprinkler_gold');

  const cropDef = plot?.cropId ? CROPS[plot.cropId as CropId] : null;
  const liveProgress =
    plot?.plantedAt && cropDef
      ? getCropGrowthProgress(
          plot.plantedAt,
          cropDef,
          {
            isFertilized: plot.isFertilized,
            fertilizerType: plot.fertilizerType,
            isMoist: plot.isMoist,
            zoneSpeedBonusPct: zoneDef.speedBonusPct,
            weatherSpeedMultiplier: zoneDef.weatherProof ? 1 : snapshot?.weatherBuff?.growthSpeedMultiplier,
            preferredZoneMatch: plot.preferredZoneBonus,
            accumulatedSec: plot.growthAccumulatedSec,
            growthUpdatedAtMs:
              plot.growthAccumulatedSec !== undefined && snapshot?.serverTime
                ? Date.parse(snapshot.serverTime)
                : undefined,
          },
          now,
        )
      : null;

  const isMature = plot?.growthStage === 'mature' || liveProgress?.stage === 'mature';

  return (
    <Modal
      title={`Ô Đất #${plotIndex + 1} · ${zoneDef.label}`}
      description={
        zoneDef.autoMoisture
          ? 'Luống Nhà Kính tưới ẩm tự động vĩnh viễn & chống mưa bão.'
          : zoneDef.speedBonusPct > 0 || zoneDef.qualityBonusPct > 0 || zoneDef.yieldBonusChance > 0
            ? `Thưởng khu vực: ${[
                zoneDef.speedBonusPct > 0 ? `+${zoneDef.speedBonusPct}% tốc độ` : null,
                zoneDef.qualityBonusPct > 0 ? `+${zoneDef.qualityBonusPct}% phẩm chất` : null,
                zoneDef.yieldBonusChance > 0
                  ? `+${Math.round(zoneDef.yieldBonusChance * 100)}% sản lượng`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}`
            : 'Đất phù sa màu mỡ — tưới nước giúp tăng 1.5× tốc độ lớn và mở cơ hội nông sản Bạc/Vàng/Ngũ Sắc.'
      }
      onClose={onClose}
      width={540}
      footer={
        <>
          {isOwner ? (
            <Button
              variant="secondary"
              onClick={() => {
                play('click');
                setPanel('farm-shop');
              }}
            >
              <Store size={15} /> Tiệm Bác Sáu
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onClose}>
            Đóng (Esc)
          </Button>
        </>
      }
    >
      {isLoading || !snapshot ? (
        <LoadingState rows={3} />
      ) : !zoneUnlocked ? (
        /* Zone Locked State */
        <div
          className="farm-card is-locked"
          style={{ alignItems: 'center', textAlign: 'center', padding: 20 }}
        >
          <Lock size={30} color="var(--gold)" />
          <strong style={{ fontSize: 15 }}>Khu Vực “{zoneDef.label}” Chưa Mở Khóa</strong>
          <p className="muted" style={{ fontSize: 13 }}>
            {zoneDef.description}
          </p>
          <div className="farm-meta-row" style={{ justifyContent: 'center' }}>
            <span className="farm-tag farm-tag-gold">
              <CoinIcon size={12} /> {num(zoneDef.unlockCostCoin)} Xu
            </span>
            <span
              className={`farm-tag ${farmLevel >= zoneDef.requiredFarmLevel ? 'farm-tag-roi' : 'farm-tag-danger'}`}
            >
              Yêu cầu Nông Trại Lv.{zoneDef.requiredFarmLevel}
            </span>
          </div>
          {isOwner ? (
            <Button
              variant="reward"
              block
              disabled={
                farmLevel < zoneDef.requiredFarmLevel ||
                me.balances.coin < zoneDef.unlockCostCoin ||
                Boolean(actions.busyKey)
              }
              loading={actions.busyKey === `zone:${bed.id}`}
              onClick={() => void actions.unlockZone(bed.id)}
            >
              <Unlock size={15} /> Mở Khóa Khu Vực ({num(zoneDef.unlockCostCoin)} Xu)
            </Button>
          ) : (
            <p className="muted" style={{ fontSize: 12.5 }}>
              Chỉ chủ trang trại mới có thể mở rộng khu vực này.
            </p>
          )}
        </div>
      ) : isLocked ? (
        /* Individual Plot Locked State */
        <div
          className="farm-card is-locked"
          style={{ alignItems: 'center', textAlign: 'center', padding: 20 }}
        >
          <Lock size={30} color="var(--gold)" />
          <strong style={{ fontSize: 15 }}>Ô Đất #{plotIndex + 1} Chưa Khai Hoang</strong>
          <p className="muted" style={{ fontSize: 13 }}>
            Khai hoang ô đất để mở rộng diện tích canh tác và thu hoạch nhiều mùa vụ cùng lúc.
          </p>
          <div className="farm-tag farm-tag-gold" style={{ fontSize: 14, padding: '6px 14px' }}>
            <CoinIcon size={14} /> {num(unlockCost)} Xu
          </div>
          {isOwner ? (
            <Button
              variant="reward"
              block
              disabled={me.balances.coin < unlockCost || Boolean(actions.busyKey)}
              loading={actions.busyKey === `unlock:${plotIndex}`}
              onClick={() => void actions.unlockPlot(plotIndex)}
            >
              <Unlock size={15} /> Khai Hoang Ô #{plotIndex + 1} Ngay
            </Button>
          ) : (
            <p className="muted" style={{ fontSize: 12.5 }}>
              Chỉ chủ nông trại mới có thể khai hoang ô đất này.
            </p>
          )}
        </div>
      ) : (
        /* Unlocked Plot Controls */
        <div className="stack" style={{ gap: 12 }}>
          {/* Soil Moisture, Till & Sprinkler Bar */}
          <div className="farm-card" style={{ background: 'var(--surface-2)' }}>
            <div className="farm-card-row" style={{ flexWrap: 'wrap' }}>
              <div className="row" style={{ gap: 8 }}>
                <Droplets size={18} color={plot?.isMoist ? '#0284c7' : '#94a3b8'} />
                <div>
                  <strong style={{ fontSize: 13.5 }}>
                    {plot?.isMoist
                      ? zoneDef.autoMoisture
                        ? 'Nhà kính giữ ẩm tự động (+1.5×)'
                        : plot.sprinklerTier && plot.sprinklerTier > 0
                          ? `Vòi phun Lv.${plot.sprinklerTier} đang giữ ẩm (+1.5×)`
                          : 'Đất đang ẩm (+1.5× tốc độ & mở phẩm chất)'
                      : 'Đất khô (Tốc độ 1.0× — tưới để lên 1.5×)'}
                  </strong>
                  <div className="muted" style={{ fontSize: 12 }}>
                    Tình trạng đất: {plot?.isTilled ? 'Đã xới tơi xốp' : 'Chưa xới đất'}
                  </div>
                </div>
              </div>

              <div className="row" style={{ gap: 6 }}>
                {isOwner && !plot?.isTilled && !plot?.cropId ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={Boolean(actions.busyKey)}
                    loading={actions.busyKey === `till:${plotIndex}`}
                    onClick={() => void actions.tillPlots(plotIndex)}
                  >
                    ⛏️ Xới đất (+3 XP)
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant={plot?.isMoist ? 'ghost' : 'primary'}
                  disabled={
                    Boolean(actions.busyKey) || Boolean(plot?.isMoist) || (!plot?.cropId && !plot?.isTilled)
                  }
                  loading={actions.busyKey === `water:${plotIndex}`}
                  onClick={() => void actions.waterPlots(plotIndex, [plotIndex], effectiveOwnerId)}
                >
                  <Droplets size={14} />{' '}
                  {plot?.isMoist ? 'Đã đủ ẩm' : isOwner ? 'Tưới nước' : 'Tưới hộ (+15 Fame)'}
                </Button>
              </div>
            </div>

            {/* Installed Sprinkler removal + Installable Sprinkler row */}
            {isOwner && !zoneDef.autoMoisture && (plot?.sprinklerTier ?? 0) > 0 ? (
              <div
                className="farm-card-row"
                style={{ borderTop: '1px solid var(--line)', paddingTop: 8, flexWrap: 'wrap' }}
              >
                <span style={{ fontSize: 12, fontWeight: 600 }}>
                  💧 Đang lắp {SPRINKLER_DEFS[(plot?.sprinklerTier ?? 1) as 1 | 2].name} trên ô này
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={Boolean(actions.busyKey)}
                  loading={actions.busyKey === `sprinkler:remove:${plotIndex}`}
                  onClick={() => void actions.removeSprinkler(plotIndex)}
                >
                  🔧 Tháo vòi phun (cất vào Silo)
                </Button>
              </div>
            ) : null}
            {isOwner &&
            !zoneDef.autoMoisture &&
            (basicSprinklerStock > 0 || goldSprinklerStock > 0) &&
            (plot?.sprinklerTier ?? 0) < 2 ? (
              <div className="row wrap" style={{ gap: 6, borderTop: '1px solid var(--line)', paddingTop: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>💧 Lắp tưới tự động lên ô này:</span>
                {basicSprinklerStock > 0 && (plot?.sprinklerTier ?? 0) < 1 ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={actions.busyKey === `sprinkler:${plotIndex}`}
                    onClick={() => void actions.installSprinkler(plotIndex, 1)}
                  >
                    {SPRINKLER_DEFS[1].name} (Kho: {basicSprinklerStock})
                  </Button>
                ) : null}
                {goldSprinklerStock > 0 ? (
                  <Button
                    size="sm"
                    variant="reward"
                    loading={actions.busyKey === `sprinkler:${plotIndex}`}
                    onClick={() => void actions.installSprinkler(plotIndex, 2)}
                  >
                    {SPRINKLER_DEFS[2].name} (Kho: {goldSprinklerStock})
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Active Crop State */}
          {plot?.cropId && cropDef ? (
            <div className={`farm-card ${isMature ? 'is-ready' : ''}`}>
              <div className="farm-card-row">
                <div className="row" style={{ gap: 10 }}>
                  <div className="farm-item-icon" aria-hidden>
                    {getItemDisplay(cropDef.harvestItemId).icon}
                  </div>
                  <div>
                    <strong style={{ fontSize: 15 }}>{cropDef.name}</strong>
                    <div className="muted" style={{ fontSize: 12 }}>
                      Sản lượng: {cropDef.baseYieldMin}–{cropDef.baseYieldMax} · Giá cơ bản{' '}
                      {num(cropDef.sellPrice)} Xu
                    </div>
                  </div>
                </div>
                <span className={`farm-tag ${isMature ? 'farm-tag-roi' : 'farm-tag-sky'}`}>
                  {isMature
                    ? '✨ Chín rộ 100%'
                    : plot.growthStage === 'blooming'
                      ? 'Đơm hoa kết trái'
                      : plot.growthStage === 'sprout'
                        ? 'Cây con'
                        : 'Hạt mầm'}
                </span>
              </div>

              {liveProgress ? (
                <div className="farm-progress-wrap">
                  <div className="farm-progress-meta">
                    <span>Tiến độ sinh trưởng</span>
                    <span>
                      {isMature
                        ? 'Sẵn sàng thu hoạch!'
                        : `${liveProgress.progressPct}% · Còn ${formatDurationVi(liveProgress.remainingSec)}`}
                    </span>
                  </div>
                  <Progress
                    value={liveProgress.progressPct}
                    max={100}
                    tone={isMature ? 'success' : undefined}
                  />
                </div>
              ) : null}

              {plot.isFertilized ? (
                <span className="farm-tag farm-tag-roi">
                  <Sparkles size={12} /> Đã bón {FERTILIZER_DEFS[plot.fertilizerType ?? 'bio'].name}
                </span>
              ) : isOwner && !isMature ? (
                <div className="row wrap" style={{ gap: 6 }}>
                  {(['bio', 'worm', 'golden'] as const)
                    .filter((t) => fertStock[t] > 0)
                    .map((t) => (
                      <Button
                        key={t}
                        size="sm"
                        variant="secondary"
                        loading={actions.busyKey === `fert:${plotIndex}`}
                        onClick={() => void actions.fertilizePlots(plotIndex, t)}
                      >
                        🧪 Bón {FERTILIZER_DEFS[t].name} ({fertStock[t]})
                      </Button>
                    ))}
                </div>
              ) : null}

              {plot.cropQuality && plot.cropQuality !== 'normal' ? (
                <span className="farm-tag farm-tag-gold">
                  ★ Phẩm chất dự kiến: {CROP_QUALITIES[plot.cropQuality].label}
                </span>
              ) : null}

              {isMature && isOwner ? (
                <Button
                  variant="reward"
                  block
                  loading={actions.busyKey === `harvest:${plotIndex}`}
                  onClick={() => void actions.harvestPlots(plotIndex)}
                >
                  <Sparkles size={16} /> Thu Hoạch Nông Sản Vào Kho Silo
                </Button>
              ) : !isOwner ? (
                <p className="muted" style={{ fontSize: 12 }}>
                  Khách thăm trại có thể tưới nước hộ để nhận Danh tiếng, không thể tự ý thu hoạch của chủ
                  trại.
                </p>
              ) : null}
            </div>
          ) : isOwner ? (
            /* Sowing Interface */
            <div className="farm-card stack" style={{ gap: 10 }}>
              <strong style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Sprout size={16} color="#288f6a" /> Gieo Hạt Giống Mới
              </strong>

              {!plot?.isTilled ? (
                <div
                  className="farm-modal-banner"
                  style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}
                >
                  <span style={{ fontSize: 12.5 }}>
                    ⛏️ <strong>Bước 1: Xới đất trước khi gieo hạt!</strong> (Đất chưa cuốc sẽ không thể gieo.)
                  </span>
                  <Button
                    size="sm"
                    variant="reward"
                    disabled={Boolean(actions.busyKey)}
                    loading={actions.busyKey === `till:${plotIndex}`}
                    onClick={() => void actions.tillPlots(plotIndex)}
                  >
                    ⛏️ Xới đất ngay (+3 XP)
                  </Button>
                </div>
              ) : null}

              {availableSeeds.length === 0 ? (
                <div className="stack" style={{ gap: 10, alignItems: 'center', padding: '12px 0' }}>
                  <p className="muted" style={{ fontSize: 13, textAlign: 'center' }}>
                    Kho Silo đang hết hạt giống! Hãy ghé Tiệm Bác Sáu để mua giống mới.
                  </p>
                  <Button
                    variant="primary"
                    onClick={() => {
                      play('click');
                      setPanel('farm-shop');
                    }}
                  >
                    <Store size={15} /> Mở Tiệm Nông Nghiệp Bác Sáu
                  </Button>
                </div>
              ) : (
                <>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
                      gap: 8,
                    }}
                  >
                    {availableSeeds.map(({ crop, stock }) => {
                      const roi = computeCropRoi(crop);
                      const disabledGreenhouse = Boolean(crop.greenhouseOnly && bed.id !== 'greenhouse');
                      const disabledValley = Boolean(crop.valleyOnly && !isValleyPlot);
                      const disabled = disabledGreenhouse || disabledValley;
                      const selected = effectiveSelectedSeed === crop.seedItemId;
                      return (
                        <button
                          key={crop.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            play('click');
                            setSelectedSeed(crop.seedItemId);
                          }}
                          style={{
                            textAlign: 'left',
                            padding: 9,
                            borderRadius: 10,
                            border: selected ? '2px solid var(--primary)' : '1.5px solid var(--line)',
                            background: selected ? 'var(--primary-soft)' : 'var(--surface-2)',
                            cursor: disabled ? 'not-allowed' : 'pointer',
                            opacity: disabled ? 0.55 : 1,
                          }}
                        >
                          <div className="farm-card-row">
                            <strong style={{ fontSize: 12.5 }}>{crop.name}</strong>
                            <span className="farm-tag">×{stock}</span>
                          </div>
                          <div className="muted" style={{ fontSize: 11, marginTop: 3 }}>
                            {formatDurationVi(crop.growthDurationSec)} · +{roi.profitPerMin} Xu/p
                          </div>
                          {disabledGreenhouse ? (
                            <div style={{ fontSize: 10.5, color: 'var(--danger)', marginTop: 2 }}>
                              Chỉ trồng trong Nhà Kính
                            </div>
                          ) : disabledValley ? (
                            <div style={{ fontSize: 10.5, color: 'var(--danger)', marginTop: 2 }}>
                              Chỉ trồng tại Thung Lũng Hoa
                            </div>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>

                  {/* Fertilizer optional picker */}
                  {fertStock.bio + fertStock.worm + fertStock.golden > 0 ? (
                    <div className="farm-subtabs" role="group" aria-label="Chọn phân bón kèm theo">
                      <button
                        type="button"
                        className="farm-chip-btn"
                        aria-pressed={selectedFert === ''}
                        onClick={() => setSelectedFert('')}
                      >
                        Không bón phân
                      </button>
                      {(['bio', 'worm', 'golden'] as const)
                        .filter((t) => fertStock[t] > 0)
                        .map((t) => (
                          <button
                            key={t}
                            type="button"
                            className="farm-chip-btn"
                            aria-pressed={selectedFert === t}
                            onClick={() => setSelectedFert(t)}
                          >
                            🧪 {FERTILIZER_DEFS[t].name.replace('Phân ', '')} ({fertStock[t]})
                          </button>
                        ))}
                    </div>
                  ) : null}

                  <Button
                    variant="primary"
                    block
                    disabled={!plot?.isTilled || !effectiveSelectedSeed || Boolean(actions.busyKey)}
                    loading={actions.busyKey === `plant:${plotIndex}`}
                    onClick={() => {
                      if (!plot?.isTilled || !effectiveSelectedSeed) return;
                      void actions.plantPlots(plotIndex, effectiveSelectedSeed, {
                        useFertilizer: Boolean(selectedFert),
                        fertilizerType: selectedFert || undefined,
                      });
                    }}
                  >
                    <Sprout size={16} />{' '}
                    {!plot?.isTilled
                      ? 'Hãy xới đất trước khi gieo hạt'
                      : `Gieo Hạt Giống Xuống Ô #${plotIndex + 1}`}
                  </Button>
                </>
              )}
            </div>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
