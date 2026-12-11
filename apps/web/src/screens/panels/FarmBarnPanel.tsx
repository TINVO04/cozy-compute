import {
  ANIMALS,
  BARN_ANIMAL_TYPES,
  calculatePondFishWeight,
  COOP_ANIMAL_TYPES,
  FARM_FACILITY_TIERS,
  getPondFishStage,
  POND_FISHES,
  type AnimalType,
  type PondFishSpecies,
} from '@cozy/game-data';
import { Fish, Heart, Sparkles, Store, Utensils } from 'lucide-react';
import { useState } from 'react';
import { num, type Me } from '../../lib/api';
import {
  formatDurationVi,
  getItemDisplay,
  getWarehouseStock,
  useFarmActions,
  useFarmClock,
  useFarmSnapshot,
} from '../../lib/farm-api';
import { useFarmUi, type FarmBarnTab } from '../../lib/farm-store';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { Button, CoinIcon, LoadingState, Modal, Progress } from '../../ui/primitives';
import './farm.css';

const BARN_TABS: readonly { id: FarmBarnTab; label: string; icon: string }[] = [
  { id: 'all', label: 'Tất cả', icon: '🏡' },
  { id: 'poultry_coop', label: 'Gia cầm', icon: '🐔' },
  { id: 'cattle_pasture', label: 'Bò sữa', icon: '🐄' },
  { id: 'pig_pen', label: 'Chuồng heo', icon: '🐷' },
  { id: 'goat_pen', label: 'Dê & Cừu', icon: '🐑' },
  { id: 'pond', label: 'Ao Sen', icon: '🐟' },
];

const ANIMAL_ICON: Record<AnimalType, string> = {
  chicken: '🐔',
  duck: '🦆',
  cow: '🐄',
  pig: '🐷',
  goat: '🐐',
  sheep: '🐑',
};

const STAGE_LABEL: Record<string, string> = {
  fingerling: 'Cá giống',
  juvenile: 'Cá choai',
  adult: 'Trưởng thành',
  specialty: 'Đặc sản hạng A',
};

export function FarmBarnPanel({ me, onClose }: { me: Me; onClose: () => void }) {
  const room = useUi((s) => s.room);
  const setPanel = useUi((s) => s.setPanel);
  const initialTab = useFarmUi((s) => s.barnFacilityFilter);
  const [tab, setTab] = useState<FarmBarnTab>(initialTab);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmSellId, setConfirmSellId] = useState<string | null>(null);

  const { data: snapshot, isLoading, effectiveOwnerId, isOwner } = useFarmSnapshot(room.ownerId, me.id, true);
  const actions = useFarmActions(me, effectiveOwnerId);
  const now = useFarmClock(true);

  const animals = snapshot?.animals ?? [];
  const pondFishes = snapshot?.pondFishes ?? [];
  const coopLv = snapshot?.farm.facilities.coop ?? 1;
  const barnLv = snapshot?.farm.facilities.barn ?? 1;
  const aeratorLv = snapshot?.farm.facilities.aerator ?? 0;

  const coopCap = FARM_FACILITY_TIERS.coop.find((t) => t.level === coopLv)?.capacity ?? 6;
  const barnCap = FARM_FACILITY_TIERS.barn.find((t) => t.level === barnLv)?.capacity ?? 6;
  const coopCount = animals.filter((a) => COOP_ANIMAL_TYPES.includes(a.animalType)).length;
  const barnCount = animals.filter((a) => BARN_ANIMAL_TYPES.includes(a.animalType)).length;

  const visibleAnimals =
    tab === 'pond' ? [] : tab === 'all' ? animals : animals.filter((a) => a.facility === tab);
  const showPond = tab === 'all' || tab === 'pond';

  const readyCollectAnimals = visibleAnimals.filter((a) => a.yieldReady);
  const pettableAnimals = visibleAnimals.filter((a) => a.canPet);

  const handleBulkCollect = async () => {
    if (!isOwner || bulkBusy || readyCollectAnimals.length === 0) return;
    setBulkBusy(true);
    try {
      for (const a of readyCollectAnimals) {
        await actions.collectAnimal(a.id, ANIMALS[a.animalType]?.yieldName);
      }
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkPet = async () => {
    if (bulkBusy || pettableAnimals.length === 0) return;
    setBulkBusy(true);
    try {
      for (const a of pettableAnimals) {
        await actions.petAnimal(a.id, effectiveOwnerId);
      }
    } finally {
      setBulkBusy(false);
    }
  };

  const openShop = () => {
    play('click');
    setPanel('farm-shop');
  };

  const stockedAnimalTypes = isOwner
    ? Object.values(ANIMALS).filter(
        (a) => (tab === 'all' || a.facility === tab) && getWarehouseStock(snapshot, a.stockItemId) > 0,
      )
    : [];

  const stockedFingerlings = isOwner
    ? Object.values(POND_FISHES).filter((f) => getWarehouseStock(snapshot, f.fingerlingItemId) > 0)
    : [];

  return (
    <Modal
      title="Chuồng Trại Chăn Nuôi & Ao Sen Thủy Sản"
      description={
        isOwner
          ? 'Vuốt ve để tăng hạnh phúc & phẩm chất sản phẩm, cho ăn đều đặn và thu hoạch vào Kho Silo.'
          : 'Bạn đang thăm trại bạn bè — hãy vuốt ve các bé thú dễ thương để nhận +10 Danh tiếng!'
      }
      onClose={onClose}
      width={780}
      footer={
        <>
          {isOwner ? (
            <Button variant="secondary" onClick={openShop}>
              <Store size={15} /> Ghé Tiệm Bác Sáu mua giống & thức ăn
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
          {/* Summary Banner */}
          <div className="farm-modal-banner" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div className="farm-meta-row">
              <span className="farm-tag">
                🐔 Chuồng gia cầm Lv.{coopLv}: {coopCount}/{coopCap}
              </span>
              <span className="farm-tag">
                🐄 Chuồng gia súc Lv.{barnLv}: {barnCount}/{barnCap}
              </span>
              <span className="farm-tag farm-tag-sky">
                💧 Guồng nước Ao Sen:{' '}
                {aeratorLv > 0 ? `Lv.${aeratorLv} (+${aeratorLv === 2 ? 30 : 15}%)` : 'Chưa lắp'}
              </span>
            </div>
            <div className="row" style={{ gap: 8 }}>
              {pettableAnimals.length > 0 ? (
                <Button size="sm" variant="secondary" loading={bulkBusy} onClick={() => void handleBulkPet()}>
                  <Heart size={14} /> Vuốt ve tất cả ({pettableAnimals.length})
                </Button>
              ) : null}
              {isOwner && readyCollectAnimals.length > 0 ? (
                <Button
                  size="sm"
                  variant="reward"
                  loading={bulkBusy}
                  onClick={() => void handleBulkCollect()}
                >
                  <Sparkles size={14} /> Thu tất cả ({readyCollectAnimals.length})
                </Button>
              ) : null}
            </div>
          </div>

          {/* Facility Tabs */}
          <div className="farm-tabs" role="tablist" aria-label="Khu vực chăn nuôi">
            {BARN_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                className="farm-tab"
                aria-selected={tab === t.id}
                onClick={() => {
                  play('click');
                  setTab(t.id);
                }}
              >
                <span aria-hidden>{t.icon}</span> {t.label}
              </button>
            ))}
          </div>

          <div className="farm-scroll stack" style={{ gap: 16 }}>
            {/* Livestock Section */}
            {tab !== 'pond' ? (
              <div className="stack" style={{ gap: 10 }}>
                {/* Raise stocked animals from Silo */}
                {stockedAnimalTypes.length > 0 ? (
                  <div className="farm-card" style={{ background: 'var(--surface-2)' }}>
                    <strong style={{ fontSize: 13.5 }}>📦 Con giống đang chờ trong Kho Silo</strong>
                    <div className="row wrap" style={{ gap: 8 }}>
                      {stockedAnimalTypes.map((a) => {
                        const qty = getWarehouseStock(snapshot, a.stockItemId);
                        return (
                          <Button
                            key={a.type}
                            size="sm"
                            variant="primary"
                            loading={actions.busyKey === `animal:raise:${a.stockItemId}`}
                            onClick={() => void actions.raiseAnimal(a.stockItemId)}
                          >
                            {ANIMAL_ICON[a.type]} Thả {a.name} vào chuồng (Còn {qty})
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {visibleAnimals.length === 0 ? (
                  <div
                    className="farm-card"
                    style={{ alignItems: 'center', textAlign: 'center', padding: 24 }}
                  >
                    <p className="muted">Khu chuồng này chưa có vật nuôi nào.</p>
                    {isOwner ? (
                      <div className="row wrap" style={{ gap: 8, justifyContent: 'center' }}>
                        {Object.values(ANIMALS)
                          .filter((a) => tab === 'all' || a.facility === tab)
                          .map((a) => (
                            <Button
                              key={a.type}
                              size="sm"
                              variant="secondary"
                              disabled={me.balances.coin < a.stockPrice || Boolean(actions.busyKey)}
                              onClick={() => void actions.buyAnimalDirect(a.type)}
                            >
                              {ANIMAL_ICON[a.type]} Mua {a.name} ({num(a.stockPrice)} Xu)
                            </Button>
                          ))}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="farm-card-grid">
                    {visibleAnimals.map((animal) => {
                      const def = ANIMALS[animal.animalType];
                      if (!def) return null;
                      const feedStock = getWarehouseStock(snapshot, def.feedItemId);
                      const remainingSec = animal.nextYieldAt
                        ? Math.max(0, Math.ceil((Date.parse(animal.nextYieldAt) - now) / 1000))
                        : 0;
                      const isReady = animal.yieldReady || (Boolean(animal.nextYieldAt) && remainingSec <= 0);
                      const isGrowing = !animal.isHungry && !isReady && remainingSec > 0;
                      const pct = isReady
                        ? 100
                        : isGrowing
                          ? Math.max(
                              5,
                              Math.min(
                                99,
                                Math.round(
                                  ((def.feedIntervalSec - remainingSec) / def.feedIntervalSec) * 100,
                                ),
                              ),
                            )
                          : 0;

                      return (
                        <article key={animal.id} className={`farm-card ${isReady ? 'is-ready' : ''}`}>
                          <div className="farm-card-row">
                            <div className="row" style={{ gap: 10 }}>
                              <div className="farm-item-icon" aria-hidden>
                                {ANIMAL_ICON[animal.animalType]}
                              </div>
                              <div>
                                <strong style={{ fontSize: 14 }}>{animal.name || def.name}</strong>
                                <div className="muted" style={{ fontSize: 12 }}>
                                  {def.yieldName} ({num(def.yieldPrice)} Xu)
                                </div>
                              </div>
                            </div>
                            <span
                              className={`farm-tag ${animal.happiness >= 80 ? 'farm-tag-roi' : 'farm-tag-gold'}`}
                            >
                              ♥ {animal.happiness}%
                            </span>
                          </div>

                          <div className="farm-progress-wrap">
                            <div className="farm-progress-meta">
                              <span>
                                {isReady
                                  ? `✨ Đã có ${def.yieldName}!`
                                  : isGrowing
                                    ? 'Đang tạo sản phẩm…'
                                    : `Cần ${def.feedName} (Kho: ${feedStock})`}
                              </span>
                              <span>
                                {isGrowing ? formatDurationVi(remainingSec) : isReady ? '100%' : 'Đói'}
                              </span>
                            </div>
                            <Progress value={pct} max={100} tone={isReady ? 'success' : undefined} />
                          </div>

                          <div className="row" style={{ gap: 6 }}>
                            <Button
                              size="sm"
                              variant="secondary"
                              style={{ flex: 1 }}
                              disabled={!animal.canPet || Boolean(actions.busyKey)}
                              loading={actions.busyKey === `animal:pet:${animal.id}`}
                              onClick={() => void actions.petAnimal(animal.id, effectiveOwnerId)}
                            >
                              <Heart size={13} />{' '}
                              {animal.canPet ? (isOwner ? 'Vuốt ve' : 'Vuốt +10F') : 'Đã vuốt'}
                            </Button>
                            {isOwner ? (
                              isReady ? (
                                <Button
                                  size="sm"
                                  variant="reward"
                                  style={{ flex: 1 }}
                                  loading={actions.busyKey === `animal:collect:${animal.id}`}
                                  onClick={() => void actions.collectAnimal(animal.id, def.yieldName)}
                                >
                                  <Sparkles size={13} /> Thu hoạch
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="primary"
                                  style={{ flex: 1 }}
                                  disabled={!animal.isHungry || feedStock < 1 || Boolean(actions.busyKey)}
                                  loading={actions.busyKey === `animal:feed:${animal.id}`}
                                  onClick={() => void actions.feedAnimal(animal.id, def.feedItemId)}
                                >
                                  <Utensils size={13} /> {isGrowing ? 'Đã no' : 'Cho ăn'}
                                </Button>
                              )
                            ) : null}
                            {isOwner ? (
                              confirmSellId === animal.id ? (
                                <Button
                                  size="sm"
                                  variant="danger"
                                  disabled={Boolean(actions.busyKey)}
                                  loading={actions.busyKey === `animal:sell:${animal.id}`}
                                  onClick={() => {
                                    setConfirmSellId(null);
                                    void actions.sellAnimal(animal.id, animal.name || def.name);
                                  }}
                                >
                                  Bán +{num(Math.round(def.stockPrice * 0.6))}?
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={Boolean(actions.busyKey)}
                                  title={`Bán lại ${animal.name || def.name} nhận 60% giá giống (${num(Math.round(def.stockPrice * 0.6))} Xu)`}
                                  onClick={() => {
                                    play('click');
                                    setConfirmSellId(animal.id);
                                  }}
                                >
                                  💰 Bán
                                </Button>
                              )
                            ) : null}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}

                {/* Quick buy direct animals for owner */}
                {isOwner && tab !== 'all' ? (
                  <div className="farm-card" style={{ background: 'var(--surface-2)' }}>
                    <div className="farm-card-row" style={{ flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 12.5, fontWeight: 700 }}>
                        ➕ Nhận nuôi thêm trực tiếp vào chuồng:
                      </span>
                      <div className="row wrap" style={{ gap: 6 }}>
                        {Object.values(ANIMALS)
                          .filter((a) => a.facility === tab)
                          .map((a) => (
                            <Button
                              key={a.type}
                              size="sm"
                              variant="secondary"
                              disabled={me.balances.coin < a.stockPrice || Boolean(actions.busyKey)}
                              loading={actions.busyKey === `animal:buy:${a.type}`}
                              onClick={() => void actions.buyAnimalDirect(a.type)}
                            >
                              {ANIMAL_ICON[a.type]} {a.name} · <CoinIcon size={12} /> {num(a.stockPrice)}
                            </Button>
                          ))}
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Aquaculture Pond Section */}
            {showPond ? (
              <div className="stack" style={{ gap: 10 }}>
                <div className="farm-card-row">
                  <h3 style={{ fontSize: 15, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Fish size={17} color="#0284c7" /> Ao Sen Thủy Sản ({pondFishes.length} đàn cá/tôm)
                  </h3>
                  {isOwner ? (
                    <span className="farm-tag farm-tag-sky">
                      Cám thủy sản trong kho: {getWarehouseStock(snapshot, 'feed_aquatic')} bao
                    </span>
                  ) : null}
                </div>

                {stockedFingerlings.length > 0 ? (
                  <div className="farm-card" style={{ background: 'var(--surface-2)' }}>
                    <strong style={{ fontSize: 13 }}>🐟 Con giống thủy sản đang chờ trong Kho Silo</strong>
                    <div className="row wrap" style={{ gap: 8 }}>
                      {stockedFingerlings.map((f) => (
                        <Button
                          key={f.species}
                          size="sm"
                          variant="primary"
                          loading={actions.busyKey === `pond:stock:${f.species}`}
                          onClick={() => void actions.stockPond(f.species as PondFishSpecies)}
                        >
                          Thả {f.name} (Còn {getWarehouseStock(snapshot, f.fingerlingItemId)})
                        </Button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {pondFishes.length === 0 ? (
                  <div
                    className="farm-card"
                    style={{ alignItems: 'center', textAlign: 'center', padding: 20 }}
                  >
                    <p className="muted">
                      Ao Sen đang yên ả chưa có cá giống. Mua Cá Tra, Basa, Cá Lóc, Tôm Càng Xanh tại Tiệm Bác
                      Sáu!
                    </p>
                    {isOwner ? (
                      <div className="row wrap" style={{ gap: 8, justifyContent: 'center' }}>
                        {Object.values(POND_FISHES).map((f) => (
                          <Button
                            key={f.species}
                            size="sm"
                            variant="secondary"
                            disabled={me.balances.coin < f.fingerlingPrice || Boolean(actions.busyKey)}
                            loading={actions.busyKey === `buy:${f.fingerlingItemId}`}
                            onClick={() => void actions.buyShopItem(f.fingerlingItemId, 1)}
                          >
                            🐟 Mua {f.name} ({num(f.fingerlingPrice)} Xu)
                          </Button>
                        ))}
                        <Button size="sm" variant="ghost" onClick={openShop}>
                          <Store size={14} /> Tiệm Bác Sáu
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="farm-card-grid">
                    {pondFishes.map((fish) => {
                      const def = POND_FISHES[fish.species];
                      if (!def) return null;
                      const liveWeight = fish.fedAt
                        ? calculatePondFishWeight(fish.fedAt, def, aeratorLv, now)
                        : fish.currentWeightKg;
                      const liveStage = getPondFishStage(liveWeight, def);
                      const speedBonus = aeratorLv === 2 ? 1.3 : aeratorLv === 1 ? 1.15 : 1.0;
                      const effectiveDuration = Math.ceil(def.growthDurationSec / speedBonus);
                      const elapsed = fish.fedAt ? Math.max(0, (now - Date.parse(fish.fedAt)) / 1000) : 0;
                      const rem = fish.fedAt ? Math.max(0, Math.ceil(effectiveDuration - elapsed)) : 0;
                      const isReady = fish.readyToHarvest || (Boolean(fish.fedAt) && rem <= 0);
                      const pct = fish.fedAt
                        ? Math.min(100, Math.round((elapsed / effectiveDuration) * 100))
                        : 0;
                      const feedId = def.feedItemIds[0] ?? 'feed_aquatic';
                      const feedStock = getWarehouseStock(snapshot, feedId);
                      const estValue = Math.round(liveWeight * def.pricePerKg);

                      return (
                        <article key={fish.id} className={`farm-card ${isReady ? 'is-ready' : ''}`}>
                          <div className="farm-card-row">
                            <div className="row" style={{ gap: 10 }}>
                              <div className="farm-item-icon" aria-hidden>
                                🐟
                              </div>
                              <div>
                                <strong style={{ fontSize: 14 }}>{def.name}</strong>
                                <div className="muted" style={{ fontSize: 12 }}>
                                  {liveWeight.toFixed(2)} kg · ~{num(estValue)} Xu
                                </div>
                              </div>
                            </div>
                            <span className="farm-tag farm-tag-sky">
                              {STAGE_LABEL[liveStage] ?? liveStage}
                            </span>
                          </div>

                          <div className="farm-progress-wrap">
                            <div className="farm-progress-meta">
                              <span>
                                {isReady
                                  ? '✨ Đạt trọng lượng xuất ao!'
                                  : fish.fedAt
                                    ? 'Đang vỗ béo trong ao…'
                                    : `Cần ${getItemDisplay(feedId).name} (Kho: ${feedStock})`}
                              </span>
                              <span>
                                {fish.fedAt ? (isReady ? '100%' : formatDurationVi(rem)) : 'Chưa cho ăn'}
                              </span>
                            </div>
                            <Progress value={pct} max={100} tone={isReady ? 'success' : undefined} />
                          </div>

                          {isOwner ? (
                            <Button
                              size="sm"
                              variant={isReady ? 'reward' : 'primary'}
                              disabled={Boolean(actions.busyKey) || (fish.fedAt ? !isReady : feedStock < 1)}
                              loading={
                                actions.busyKey === `pond:${fish.fedAt ? 'harvest' : 'feed'}:${fish.id}`
                              }
                              onClick={() =>
                                fish.fedAt
                                  ? void actions.harvestPondFish(fish.id, fish.species)
                                  : void actions.feedPondFish(fish.id)
                              }
                            >
                              {fish.fedAt
                                ? isReady
                                  ? '🎣 Thu hoạch cá vào Silo'
                                  : `Chờ lớn (${formatDurationVi(rem)})`
                                : '🧺 Rải cám thủy sản'}
                            </Button>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </Modal>
  );
}
