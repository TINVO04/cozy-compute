import {
  BEEHIVE_CONFIG,
  CROPS,
  FARM_FACILITY_TIERS,
  FARM_TOOL_TIERS,
  FARM_ZONE_UNLOCKS,
  getBeehiveProgress,
  getOrchardTreeProgress,
  isValleySubZone,
  ORCHARD_TREES,
  WAREHOUSE_UPGRADE_TIERS,
  type FarmFacilityId,
  type FarmSubZoneId,
  type FarmToolId as GameFarmToolId,
  type OrchardTreeSpecies,
} from '@cozy/game-data';
import {
  Building2,
  CheckCircle2,
  Globe,
  KeyRound,
  Lock,
  Map as MapIcon,
  Shield,
  Sparkles,
  Store,
  Trees,
  Wrench,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { net } from '../../game/net';
import { num, type Me } from '../../lib/api';
import {
  formatDurationVi,
  getWarehouseStock,
  useFarmActions,
  useFarmClock,
  useFarmSnapshot,
} from '../../lib/farm-api';
import { useFarmUi } from '../../lib/farm-store';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { Button, CoinIcon, LoadingState, Modal, Progress, Switch } from '../../ui/primitives';
import './farm.css';

const TOOL_META: Record<GameFarmToolId, { icon: string; title: string }> = {
  hoe: { icon: '⛏️', title: 'Cuốc Khai Hoang' },
  watering_can: { icon: '🚿', title: 'Bình Tưới Nước' },
  scythe: { icon: '🌾', title: 'Liềm Thu Hoạch' },
};

const FACILITY_META: Record<Exclude<FarmFacilityId, 'silo'>, { icon: string; title: string }> = {
  coop: { icon: '🐔', title: 'Chuồng Gia Cầm' },
  barn: { icon: '🐄', title: 'Chuồng Trại Gia Súc' },
  greenhouse: { icon: '🌿', title: 'Nhà Kính Bốn Mùa' },
  artisan_mill: { icon: '⚙️', title: 'Cối Xay Gió & Xưởng' },
  aerator: { icon: '💧', title: 'Guồng Nước Ao Sen' },
};

export function FarmUpgradesPanel({ me, onClose }: { me: Me; onClose: () => void }) {
  const room = useUi((s) => s.room);
  const setPanel = useUi((s) => s.setPanel);
  const initialTab = useFarmUi((s) => s.upgradesTab);
  const [tab, setTab] = useState<'tools' | 'facilities' | 'zones' | 'orchard' | 'privacy'>(initialTab);
  const [selectedSapling, setSelectedSapling] = useState<OrchardTreeSpecies>('tree_mango');
  const [confirmRemoveKey, setConfirmRemoveKey] = useState<string | null>(null);
  const [isPublicDraft, setIsPublicDraft] = useState(true);
  const [pinDraft, setPinDraft] = useState('');

  const { data: snapshot, isLoading, effectiveOwnerId, isOwner } = useFarmSnapshot(room.ownerId, me.id, true);
  const actions = useFarmActions(me, effectiveOwnerId);
  const now = useFarmClock(tab === 'orchard');

  const farmIsPublic = snapshot?.farm.isPublic;
  useEffect(() => {
    if (farmIsPublic !== undefined) {
      setIsPublicDraft(farmIsPublic);
    }
  }, [farmIsPublic]);

  const farmLevel = snapshot?.farm.level ?? 1;
  const unlockedZones = new Set<FarmSubZoneId>(
    snapshot?.farm.unlockedZones ?? ['homestead', 'field_starter'],
  );
  const orchardUnlocked = unlockedZones.has('orchard_grove');
  const beehiveStock = getWarehouseStock(snapshot, BEEHIVE_CONFIG.itemId);

  const bloomingFlowersCount = (snapshot?.plots ?? []).filter(
    (p) =>
      Boolean(p.cropId && CROPS[p.cropId]?.apiarySynergy) &&
      (p.growthStage === 'blooming' || p.growthStage === 'mature'),
  ).length;

  const currentSiloCap = snapshot?.warehouse.capacity ?? 100;
  const nextSiloTier = WAREHOUSE_UPGRADE_TIERS.find((t) => t.capacity > currentSiloCap) ?? null;

  return (
    <Modal
      title="Nhà Chính Nông Trại · Nâng Cấp & Mở Rộng"
      description={
        snapshot
          ? `Cấp ${farmLevel} (${snapshot.farm.title}) · Thưởng giá bán +${snapshot.farm.sellBonusPct}% · Uy tín ${num(snapshot.farm.reputation)}`
          : 'Quản lý nông cụ, công trình, mở rộng đất, vườn cây ăn trái, trại ong và quyền riêng tư.'
      }
      onClose={onClose}
      width={820}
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
              <Store size={15} /> Ghé Tiệm Bác Sáu
            </Button>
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
          <div className="farm-tabs" role="tablist" aria-label="Danh mục nâng cấp nông trại">
            {[
              { id: 'tools', label: 'Nông cụ AoE', icon: Wrench },
              { id: 'facilities', label: 'Công trình', icon: Building2 },
              { id: 'zones', label: 'Mở rộng khu vực', icon: MapIcon },
              { id: 'orchard', label: 'Vườn cây & Ong', icon: Trees },
              ...(isOwner ? [{ id: 'privacy', label: 'Quyền riêng tư', icon: Shield }] : []),
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  className="farm-tab"
                  aria-selected={tab === t.id}
                  onClick={() => {
                    play('click');
                    setTab(t.id as typeof tab);
                  }}
                >
                  <Icon size={14} /> {t.label}
                </button>
              );
            })}
          </div>

          <div className="farm-scroll stack" style={{ gap: 12 }}>
            {/* TAB 1: TOOLS */}
            {tab === 'tools' ? (
              <div className="farm-card-grid">
                {(['hoe', 'watering_can', 'scythe'] as const).map((toolId) => {
                  const curLv = snapshot.farm.tools[toolId];
                  const tiers = FARM_TOOL_TIERS[toolId];
                  const curDef = tiers.find((t) => t.tier === curLv) ?? tiers[0]!;
                  const nextDef = tiers.find((t) => t.tier === curLv + 1) ?? null;
                  const canAfford = nextDef ? me.balances.coin >= nextDef.upgradeCostCoin : false;
                  const levelOk = nextDef ? farmLevel >= nextDef.requiredFarmLevel : false;

                  return (
                    <article key={toolId} className={`farm-card ${!nextDef ? 'is-ready' : ''}`}>
                      <div className="farm-card-row">
                        <div className="row" style={{ gap: 10 }}>
                          <div className="farm-item-icon" aria-hidden>
                            {TOOL_META[toolId].icon}
                          </div>
                          <div>
                            <strong style={{ fontSize: 14 }}>{TOOL_META[toolId].title}</strong>
                            <div className="muted" style={{ fontSize: 12 }}>
                              {curDef.name}
                            </div>
                          </div>
                        </div>
                        <span className="farm-tag farm-tag-sky">Lv.{curLv}/4</span>
                      </div>

                      <p className="muted" style={{ fontSize: 12.5 }}>
                        Hiện tại: <strong>{curDef.description}</strong>
                      </p>

                      {nextDef ? (
                        <div
                          className="stack"
                          style={{
                            gap: 6,
                            padding: 10,
                            borderRadius: 10,
                            background: 'var(--surface-2)',
                            border: '1px solid var(--line)',
                          }}
                        >
                          <div style={{ fontSize: 12.5, fontWeight: 700 }}>
                            ⬆️ Cấp {nextDef.tier}: {nextDef.name}
                          </div>
                          <div className="muted" style={{ fontSize: 12 }}>
                            {nextDef.description}
                          </div>
                          <div className="farm-meta-row">
                            <span className="farm-tag farm-tag-gold">
                              <CoinIcon size={12} /> {num(nextDef.upgradeCostCoin)} Xu
                            </span>
                            <span className={`farm-tag ${levelOk ? 'farm-tag-roi' : 'farm-tag-danger'}`}>
                              Yêu cầu Lv.{nextDef.requiredFarmLevel}
                            </span>
                          </div>
                          {isOwner ? (
                            <Button
                              size="sm"
                              variant="primary"
                              disabled={!canAfford || !levelOk || Boolean(actions.busyKey)}
                              loading={actions.busyKey === `upgrade:tool:${toolId}`}
                              onClick={() => void actions.upgradeTool(toolId)}
                            >
                              {!levelOk
                                ? `Cần Nông Trại Lv.${nextDef.requiredFarmLevel}`
                                : !canAfford
                                  ? 'Không đủ Xu'
                                  : `Nâng lên Lv.${nextDef.tier}`}
                            </Button>
                          ) : null}
                        </div>
                      ) : (
                        <span className="farm-tag farm-tag-roi">
                          <CheckCircle2 size={13} /> Đã đạt cấp tối đa Hoàng Kim!
                        </span>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : null}

            {/* TAB 2: FACILITIES */}
            {tab === 'facilities' ? (
              <div className="farm-card-grid">
                {/* Silo Warehouse Card */}
                <article className={`farm-card ${!nextSiloTier ? 'is-ready' : ''}`}>
                  <div className="farm-card-row">
                    <div className="row" style={{ gap: 10 }}>
                      <div className="farm-item-icon" aria-hidden>
                        🏚️
                      </div>
                      <div>
                        <strong style={{ fontSize: 14 }}>Nhà Kho Nông Sản Silo</strong>
                        <div className="muted" style={{ fontSize: 12 }}>
                          Sức chứa: {snapshot.warehouse.used}/{currentSiloCap} ngăn
                        </div>
                      </div>
                    </div>
                    <span className="farm-tag farm-tag-sky">Cấp {snapshot.farm.facilities.silo}/10</span>
                  </div>
                  <Progress value={snapshot.warehouse.used} max={currentSiloCap} />
                  {nextSiloTier ? (
                    <div className="stack" style={{ gap: 6 }}>
                      <div className="farm-meta-row">
                        <span className="farm-tag farm-tag-roi">Mở rộng → {nextSiloTier.capacity} ngăn</span>
                        <span className="farm-tag farm-tag-gold">
                          <CoinIcon size={12} /> {num(nextSiloTier.upgradeCostCoin)} Xu
                        </span>
                      </div>
                      {isOwner ? (
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={
                            me.balances.coin < nextSiloTier.upgradeCostCoin || Boolean(actions.busyKey)
                          }
                          loading={actions.busyKey === 'upgrade:facility:silo'}
                          onClick={() => void actions.upgradeFacility('silo')}
                        >
                          Nâng cấp Kho Silo
                        </Button>
                      ) : null}
                    </div>
                  ) : (
                    <span className="farm-tag farm-tag-roi">✓ Sức chứa tối đa 1,000 ngăn!</span>
                  )}
                </article>

                {/* Other 5 Facilities */}
                {(['coop', 'barn', 'greenhouse', 'artisan_mill', 'aerator'] as const).map((facId) => {
                  const curLv = snapshot.farm.facilities[facId];
                  const tiers = FARM_FACILITY_TIERS[facId];
                  const curDef = tiers.find((t) => t.level === curLv) ?? tiers[0]!;
                  const nextDef = tiers.find((t) => t.level === curLv + 1) ?? null;
                  const maxLv = tiers[tiers.length - 1]?.level ?? curLv;
                  const canAfford = nextDef ? me.balances.coin >= nextDef.upgradeCostCoin : false;
                  const levelOk = nextDef ? farmLevel >= nextDef.requiredFarmLevel : false;

                  return (
                    <article key={facId} className={`farm-card ${!nextDef ? 'is-ready' : ''}`}>
                      <div className="farm-card-row">
                        <div className="row" style={{ gap: 10 }}>
                          <div className="farm-item-icon" aria-hidden>
                            {FACILITY_META[facId].icon}
                          </div>
                          <div>
                            <strong style={{ fontSize: 14 }}>{FACILITY_META[facId].title}</strong>
                            <div className="muted" style={{ fontSize: 12 }}>
                              {curDef.name}
                            </div>
                          </div>
                        </div>
                        <span className="farm-tag farm-tag-sky">
                          Lv.{curLv}/{maxLv}
                        </span>
                      </div>
                      <p className="muted" style={{ fontSize: 12 }}>
                        {curDef.description}
                      </p>
                      {nextDef ? (
                        <div
                          className="stack"
                          style={{
                            gap: 6,
                            padding: 10,
                            borderRadius: 10,
                            background: 'var(--surface-2)',
                            border: '1px solid var(--line)',
                          }}
                        >
                          <strong style={{ fontSize: 12.5 }}>⬆️ {nextDef.name}</strong>
                          <span className="muted" style={{ fontSize: 12 }}>
                            {nextDef.description}
                          </span>
                          <div className="farm-meta-row">
                            <span className="farm-tag farm-tag-gold">
                              <CoinIcon size={12} /> {num(nextDef.upgradeCostCoin)} Xu
                            </span>
                            <span className={`farm-tag ${levelOk ? 'farm-tag-roi' : 'farm-tag-danger'}`}>
                              Lv.{nextDef.requiredFarmLevel}
                            </span>
                          </div>
                          {isOwner ? (
                            <Button
                              size="sm"
                              variant="primary"
                              disabled={!canAfford || !levelOk || Boolean(actions.busyKey)}
                              loading={actions.busyKey === `upgrade:facility:${facId}`}
                              onClick={() => void actions.upgradeFacility(facId)}
                            >
                              {!levelOk
                                ? `Cần Lv.${nextDef.requiredFarmLevel}`
                                : !canAfford
                                  ? 'Không đủ Xu'
                                  : `Nâng cấp Lv.${nextDef.level}`}
                            </Button>
                          ) : null}
                        </div>
                      ) : (
                        <span className="farm-tag farm-tag-roi">✓ Đã đạt cấp tối đa!</span>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : null}

            {/* TAB 3: ZONE EXPANSION */}
            {tab === 'zones' ? (
              <div className="farm-card-grid">
                {Object.values(FARM_ZONE_UNLOCKS).map((zone) => {
                  const unlocked = unlockedZones.has(zone.id);
                  const zonePlots = snapshot.plots.filter((p) => p.zoneId === zone.id);
                  const unlockedPlotCount = zonePlots.filter((p) => p.isUnlocked).length;
                  const levelOk = farmLevel >= zone.requiredFarmLevel;
                  const canAfford = me.balances.coin >= zone.unlockCostCoin;

                  return (
                    <article key={zone.id} className={`farm-card ${unlocked ? 'is-ready' : 'is-locked'}`}>
                      <div className="farm-card-row">
                        <strong style={{ fontSize: 14 }}>{zone.label}</strong>
                        <span className={`farm-tag ${unlocked ? 'farm-tag-roi' : 'farm-tag-gold'}`}>
                          {unlocked ? '✓ Đã mở' : `Lv.${zone.requiredFarmLevel}`}
                        </span>
                      </div>
                      <p className="muted" style={{ fontSize: 12 }}>
                        {zone.description}
                      </p>
                      <div className="farm-meta-row">
                        {zonePlots.length > 0 ? (
                          <span className="farm-tag">
                            Ô đất: {unlockedPlotCount}/{zonePlots.length}
                          </span>
                        ) : null}
                        {zone.speedBonusPct > 0 ? (
                          <span className="farm-tag farm-tag-roi">+{zone.speedBonusPct}% tốc độ</span>
                        ) : null}
                        {zone.qualityBonusPct > 0 ? (
                          <span className="farm-tag farm-tag-gold">+{zone.qualityBonusPct}% phẩm chất</span>
                        ) : null}
                        {zone.yieldBonusChance > 0 ? (
                          <span className="farm-tag farm-tag-epic">
                            +{Math.round(zone.yieldBonusChance * 100)}% sản lượng
                          </span>
                        ) : null}
                        {zone.autoMoisture ? (
                          <span className="farm-tag farm-tag-sky">💧 Tự giữ ẩm</span>
                        ) : null}
                        {zone.weatherProof ? (
                          <span className="farm-tag farm-tag-epic">🛡️ Chống bão</span>
                        ) : null}
                      </div>
                      {!unlocked && isOwner ? (
                        <Button
                          size="sm"
                          variant="reward"
                          disabled={!levelOk || !canAfford || Boolean(actions.busyKey)}
                          loading={actions.busyKey === `zone:${zone.id}`}
                          onClick={() => void actions.unlockZone(zone.id)}
                        >
                          {!levelOk
                            ? `Mở ở Nông Trại Lv.${zone.requiredFarmLevel}`
                            : `Mở khóa khu vực (${num(zone.unlockCostCoin)} Xu)`}
                        </Button>
                      ) : unlocked && isValleySubZone(zone.id) && room.kind !== 'farm_valley' ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            play('farm_portal_warp');
                            onClose();
                            net.requestFarmPortalValley();
                          }}
                        >
                          🌸 Đi tới Thung Lũng Hoa →
                        </Button>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            ) : null}

            {/* TAB 4: ORCHARD & APIARY */}
            {tab === 'orchard' ? (
              <div className="stack" style={{ gap: 14 }}>
                {!orchardUnlocked ? (
                  <div
                    className="farm-card is-locked"
                    style={{ alignItems: 'center', textAlign: 'center', padding: 20 }}
                  >
                    <Lock size={28} color="var(--gold)" />
                    <strong>Vườn Cây Ăn Trái & Trại Ong chưa được mở khóa</strong>
                    <p className="muted" style={{ fontSize: 13 }}>
                      {FARM_ZONE_UNLOCKS.orchard_grove.description}
                    </p>
                    {isOwner ? (
                      <Button
                        variant="reward"
                        disabled={
                          farmLevel < FARM_ZONE_UNLOCKS.orchard_grove.requiredFarmLevel ||
                          me.balances.coin < FARM_ZONE_UNLOCKS.orchard_grove.unlockCostCoin ||
                          Boolean(actions.busyKey)
                        }
                        loading={actions.busyKey === 'zone:orchard_grove'}
                        onClick={() => void actions.unlockZone('orchard_grove')}
                      >
                        Mở Vườn Cây & Trại Ong ({num(FARM_ZONE_UNLOCKS.orchard_grove.unlockCostCoin)} Xu · Lv.
                        {FARM_ZONE_UNLOCKS.orchard_grove.requiredFarmLevel})
                      </Button>
                    ) : null}
                  </div>
                ) : (
                  <>
                    {/* Sapling Selector */}
                    {isOwner ? (
                      <div
                        className="farm-modal-banner"
                        style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}
                      >
                        <strong style={{ fontSize: 13.5 }}>🌳 Chọn cây giống để trồng vào hố trống:</strong>
                        <div className="farm-subtabs">
                          {Object.values(ORCHARD_TREES).map((tree) => {
                            const stock = getWarehouseStock(snapshot, tree.saplingItemId);
                            return (
                              <button
                                key={tree.species}
                                type="button"
                                className="farm-chip-btn"
                                aria-pressed={selectedSapling === tree.species}
                                onClick={() => setSelectedSapling(tree.species)}
                              >
                                {tree.name} (Kho: {stock})
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}

                    {/* 6 Orchard Tree Slots */}
                    <h3 style={{ fontSize: 14 }}>🍊 Vườn Cây Ăn Trái Lâu Năm (6 hố)</h3>
                    <div className="farm-card-grid">
                      {snapshot.orchard.map((slot) => {
                        const def = slot.species ? ORCHARD_TREES[slot.species] : null;
                        const live =
                          def && slot.plantedAt
                            ? getOrchardTreeProgress(slot.plantedAt, slot.lastHarvestAt, def, now)
                            : null;
                        const ready = live?.readyToHarvest ?? slot.readyToHarvest;
                        const remSec = live ? Math.max(0, Math.ceil((live.nextHarvestAtMs - now) / 1000)) : 0;
                        const saplingDef = ORCHARD_TREES[selectedSapling];
                        const saplingStock = getWarehouseStock(snapshot, saplingDef.saplingItemId);

                        return (
                          <article key={slot.slotIndex} className={`farm-card ${ready ? 'is-ready' : ''}`}>
                            <div className="farm-card-row">
                              <strong style={{ fontSize: 13.5 }}>
                                Hố #{slot.slotIndex + 1} · {def ? def.name : 'Hố đất trống'}
                              </strong>
                              {def ? (
                                <span className="farm-tag farm-tag-gold">{num(def.sellPrice)} Xu/trái</span>
                              ) : null}
                            </div>
                            {def && live ? (
                              <>
                                <div className="farm-progress-wrap">
                                  <div className="farm-progress-meta">
                                    <span>{ready ? '✨ Trái chín sai cành!' : 'Đang ra hoa kết trái…'}</span>
                                    <span>{ready ? '100%' : formatDurationVi(remSec)}</span>
                                  </div>
                                  <Progress
                                    value={live.progressPct}
                                    max={100}
                                    tone={ready ? 'success' : undefined}
                                  />
                                </div>
                                {isOwner ? (
                                  <div className="row" style={{ gap: 6 }}>
                                    <Button
                                      size="sm"
                                      variant={ready ? 'reward' : 'secondary'}
                                      style={{ flex: 1 }}
                                      disabled={!ready || Boolean(actions.busyKey)}
                                      loading={
                                        actions.busyKey === `orchard:harvest:orchard:${slot.slotIndex}`
                                      }
                                      onClick={() => void actions.harvestOrchard(slot.slotIndex, 'orchard')}
                                    >
                                      <Sparkles size={14} /> {ready ? 'Hái trái vào Silo' : 'Chờ trái chín'}
                                    </Button>
                                    {confirmRemoveKey === `orchard:${slot.slotIndex}` ? (
                                      <Button
                                        size="sm"
                                        variant="danger"
                                        disabled={Boolean(actions.busyKey)}
                                        loading={
                                          actions.busyKey === `orchard:remove:orchard_tree:${slot.slotIndex}`
                                        }
                                        onClick={() => {
                                          setConfirmRemoveKey(null);
                                          void actions.removeOrchardTree(slot.slotIndex, 'orchard_tree');
                                        }}
                                      >
                                        Xác nhận đốn?
                                      </Button>
                                    ) : (
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        disabled={Boolean(actions.busyKey)}
                                        title="Đốn cây ăn quả để trồng loại cây mới vào hố này"
                                        onClick={() => {
                                          play('click');
                                          setConfirmRemoveKey(`orchard:${slot.slotIndex}`);
                                        }}
                                      >
                                        🪓 Đốn cây
                                      </Button>
                                    )}
                                  </div>
                                ) : null}
                              </>
                            ) : isOwner ? (
                              <Button
                                size="sm"
                                variant={saplingStock > 0 ? 'primary' : 'secondary'}
                                disabled={Boolean(actions.busyKey)}
                                loading={actions.busyKey === `orchard:plant:${slot.slotIndex}`}
                                onClick={() =>
                                  saplingStock > 0
                                    ? void actions.plantOrchard(slot.slotIndex, selectedSapling)
                                    : setPanel('farm-shop')
                                }
                              >
                                {saplingStock > 0 ? `Trồng ${saplingDef.name}` : `Mua cây giống tại Bác Sáu`}
                              </Button>
                            ) : null}
                          </article>
                        );
                      })}
                    </div>

                    {/* 4 Beehives */}
                    <div className="farm-card-row" style={{ flexWrap: 'wrap' }}>
                      <h3 style={{ fontSize: 14 }}>🍯 Trại Ong Mật Hoa (4 bệ)</h3>
                      <span
                        className={`farm-tag ${
                          bloomingFlowersCount >= BEEHIVE_CONFIG.synergyMinBloomingPlots
                            ? 'farm-tag-gold'
                            : ''
                        }`}
                      >
                        🌻 Cộng hưởng hoa nở: {bloomingFlowersCount}/{BEEHIVE_CONFIG.synergyMinBloomingPlots}{' '}
                        luống{' '}
                        {bloomingFlowersCount >= BEEHIVE_CONFIG.synergyMinBloomingPlots
                          ? '(Đang tạo Mật Hoàng Gia +25%!)'
                          : '(Trồng Hướng Dương / Sen Vàng)'}
                      </span>
                    </div>
                    <div className="farm-card-grid">
                      {snapshot.beehives.map((hive) => {
                        const live =
                          hive.installed && hive.installedAt
                            ? getBeehiveProgress(
                                hive.installedAt,
                                hive.lastHarvestAt,
                                bloomingFlowersCount,
                                now,
                              )
                            : null;
                        const ready = live?.readyToHarvest ?? hive.readyToHarvest;
                        const remSec = live ? Math.max(0, Math.ceil((live.nextHarvestAtMs - now) / 1000)) : 0;
                        const isRoyal = live?.synergyActive ?? hive.synergyActive;

                        return (
                          <article key={hive.slotIndex} className={`farm-card ${ready ? 'is-ready' : ''}`}>
                            <div className="farm-card-row">
                              <strong style={{ fontSize: 13.5 }}>Thùng Ong #{hive.slotIndex + 1}</strong>
                              {hive.installed ? (
                                <span className={`farm-tag ${isRoyal ? 'farm-tag-gold' : 'farm-tag-roi'}`}>
                                  {isRoyal ? '✨ Mật Hoàng Gia (210 Xu)' : '🍯 Mật Hoa Rừng (110 Xu)'}
                                </span>
                              ) : (
                                <span className="farm-tag">Chưa lắp</span>
                              )}
                            </div>
                            {hive.installed && live ? (
                              <>
                                <div className="farm-progress-wrap">
                                  <div className="farm-progress-meta">
                                    <span>{ready ? '✨ Cầu mật đã đầy!' : 'Ong đang gom mật…'}</span>
                                    <span>{ready ? '100%' : formatDurationVi(remSec)}</span>
                                  </div>
                                  <Progress
                                    value={live.progressPct}
                                    max={100}
                                    tone={ready ? 'success' : undefined}
                                  />
                                </div>
                                {isOwner ? (
                                  <div className="row" style={{ gap: 6 }}>
                                    <Button
                                      size="sm"
                                      variant={ready ? 'reward' : 'secondary'}
                                      style={{ flex: 1 }}
                                      disabled={!ready || Boolean(actions.busyKey)}
                                      loading={
                                        actions.busyKey === `orchard:harvest:beehive:${hive.slotIndex}`
                                      }
                                      onClick={() => void actions.harvestOrchard(hive.slotIndex, 'beehive')}
                                    >
                                      🍯 {ready ? 'Quay mật vào Silo' : 'Đang gom mật'}
                                    </Button>
                                    {confirmRemoveKey === `beehive:${hive.slotIndex}` ? (
                                      <Button
                                        size="sm"
                                        variant="danger"
                                        disabled={Boolean(actions.busyKey)}
                                        loading={
                                          actions.busyKey === `orchard:remove:beehive:${hive.slotIndex}`
                                        }
                                        onClick={() => {
                                          setConfirmRemoveKey(null);
                                          void actions.removeOrchardTree(hive.slotIndex, 'beehive');
                                        }}
                                      >
                                        Tháo vào Silo?
                                      </Button>
                                    ) : (
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        disabled={Boolean(actions.busyKey)}
                                        title="Tháo Thùng Ong cất trả lại Kho Silo"
                                        onClick={() => {
                                          play('click');
                                          setConfirmRemoveKey(`beehive:${hive.slotIndex}`);
                                        }}
                                      >
                                        📦 Tháo
                                      </Button>
                                    )}
                                  </div>
                                ) : null}
                              </>
                            ) : isOwner ? (
                              <Button
                                size="sm"
                                variant={beehiveStock > 0 ? 'primary' : 'secondary'}
                                disabled={Boolean(actions.busyKey)}
                                loading={actions.busyKey === `beehive:install:${hive.slotIndex}`}
                                onClick={() =>
                                  beehiveStock > 0
                                    ? void actions.installBeehive(hive.slotIndex)
                                    : setPanel('farm-shop')
                                }
                              >
                                {beehiveStock > 0
                                  ? `Đặt Thùng Ong (Kho: ${beehiveStock})`
                                  : 'Mua Thùng Ong tại Bác Sáu'}
                              </Button>
                            ) : null}
                          </article>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            ) : null}

            {/* TAB 5: PRIVACY & VISITOR PIN SETTINGS */}
            {tab === 'privacy' && isOwner ? (
              <div className="farm-card stack" style={{ gap: 14 }}>
                <div className="farm-card-row">
                  <div className="row" style={{ gap: 10 }}>
                    <div className="farm-item-icon" aria-hidden>
                      {isPublicDraft ? (
                        <Globe size={20} color="#288f6a" />
                      ) : (
                        <Lock size={20} color="#d97706" />
                      )}
                    </div>
                    <div>
                      <strong style={{ fontSize: 15 }}>Quyền Ghé Thăm Nông Trại</strong>
                      <div className="muted" style={{ fontSize: 12.5 }}>
                        Cho phép bạn bè vào tham quan, tưới nước giúp (+15 Fame) và vuốt ve vật nuôi (+10
                        Fame).
                      </div>
                    </div>
                  </div>
                </div>

                <Switch
                  checked={isPublicDraft}
                  onChange={setIsPublicDraft}
                  label={
                    isPublicDraft
                      ? 'Công khai: Bạn bè có thể vào thẳng không cần mật khẩu'
                      : 'Riêng tư: Chỉ người có mật khẩu mới vào được (hoặc đóng cửa hoàn toàn nếu để trống)'
                  }
                />

                {!isPublicDraft ? (
                  <div className="stack" style={{ gap: 6 }}>
                    <label htmlFor="farm-pin-input" style={{ fontSize: 13, fontWeight: 600 }}>
                      <KeyRound size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
                      Mã PIN / Mật khẩu mới cho khách (
                      {snapshot.farm.hasPassword ? 'Hiện đang có mật khẩu' : 'Chưa đặt mật khẩu'}):
                    </label>
                    <input
                      id="farm-pin-input"
                      type="password"
                      className="input"
                      autoComplete="new-password"
                      maxLength={16}
                      placeholder="Nhập mã PIN (vd: 1234) hoặc để trống để giữ nguyên"
                      value={pinDraft}
                      onChange={(e) => setPinDraft(e.target.value)}
                    />
                  </div>
                ) : null}

                <div className="row wrap" style={{ gap: 8 }}>
                  <Button
                    variant="primary"
                    loading={actions.busyKey === 'settings'}
                    onClick={() => {
                      const nextPassword = isPublicDraft
                        ? undefined
                        : pinDraft.trim().length > 0
                          ? pinDraft.trim()
                          : undefined;
                      void actions.updateSettings(isPublicDraft, nextPassword).then((res) => {
                        if (res) setPinDraft('');
                      });
                    }}
                  >
                    Lưu cài đặt quyền riêng tư
                  </Button>
                  {!isPublicDraft && snapshot.farm.hasPassword ? (
                    <Button
                      variant="danger"
                      loading={actions.busyKey === 'settings'}
                      onClick={() => void actions.updateSettings(false, null)}
                    >
                      Xóa mật khẩu (Đóng cửa hoàn toàn)
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </Modal>
  );
}
