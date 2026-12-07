import {
  ARTISAN_RECIPES,
  ARTISAN_STATIONS,
  calculateArtisanDurationSec,
  FARM_FACILITY_TIERS,
  type ArtisanRecipeDef,
  type ArtisanStationId,
} from '@cozy/game-data';
import { Anchor, CheckCircle2, Clock, Cog, Sparkles, TrendingUp, Wrench, XCircle } from 'lucide-react';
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
import { useFarmUi } from '../../lib/farm-store';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { Button, CoinIcon, LoadingState, Modal, Progress } from '../../ui/primitives';
import './farm.css';

export function FarmArtisanPanel({ me, onClose }: { me: Me; onClose: () => void }) {
  const room = useUi((s) => s.room);
  const setPanel = useUi((s) => s.setPanel);
  const [stationFilter, setStationFilter] = useState<'all' | ArtisanStationId>('all');

  const { data: snapshot, isLoading, effectiveOwnerId, isOwner } = useFarmSnapshot(room.ownerId, me.id, true);
  const actions = useFarmActions(me, effectiveOwnerId);
  const now = useFarmClock(true);

  const millLevel = snapshot?.farm.facilities.artisan_mill ?? 1;
  const millTier = FARM_FACILITY_TIERS.artisan_mill.find((t) => t.level === millLevel);
  const maxSlots = millTier?.capacity ?? 2;
  const speedBonusPct = millTier?.speedBonusPct ?? 0;
  const farmLevel = snapshot?.farm.level ?? 1;

  const activeJobs = (snapshot?.artisanJobs ?? []).filter(
    (j) => j.status === 'processing' || j.status === 'ready',
  );
  const slotsFull = activeJobs.length >= maxSlots;

  const recipes = Object.values(ARTISAN_RECIPES).filter(
    (r) => stationFilter === 'all' || r.stationId === stationFilter,
  );

  const canCraft = (recipe: ArtisanRecipeDef): boolean => {
    if (!isOwner || slotsFull || farmLevel < recipe.requiredFarmLevel) return false;
    return recipe.inputs.every((inp) => getWarehouseStock(snapshot, inp.itemId) >= inp.quantity);
  };

  return (
    <Modal
      title="Cối Xay Gió & Xưởng Chế Biến Thủ Công"
      description="Biến nông sản thô, sữa, trái cây và mật ong thành đặc sản Biên Hòa tăng +65% đến +89% giá trị!"
      onClose={onClose}
      width={800}
      footer={
        <>
          <Button
            variant="secondary"
            onClick={() => {
              play('click');
              setPanel('farm-market');
            }}
          >
            <Anchor size={15} /> Bán Đặc Sản Chợ Nổi (+35%–65%)
          </Button>
          {isOwner && millLevel < 4 ? (
            <Button
              variant="secondary"
              onClick={() => {
                play('click');
                useFarmUi.getState().setUpgradesTab('facilities');
                setPanel('farm-upgrades');
              }}
            >
              <Wrench size={15} /> Nâng cấp Xưởng (Mở thêm dây chuyền)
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
          {/* Workshop Capacity Banner */}
          <div className="farm-modal-banner" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div className="row" style={{ gap: 10 }}>
              <div className="farm-modal-avatar" aria-hidden>
                ⚙️
              </div>
              <div>
                <strong style={{ fontSize: 14 }}>{millTier?.name ?? 'Xưởng Chế Biến'}</strong>
                <div className="muted" style={{ fontSize: 12.5 }}>
                  Dây chuyền đang chạy:{' '}
                  <strong>
                    {activeJobs.length}/{maxSlots}
                  </strong>
                  {speedBonusPct > 0 ? ` · Tăng tốc chế biến -${speedBonusPct}% thời gian` : ''}
                </div>
              </div>
            </div>
            <span className="farm-tag farm-tag-gold">Cấp Nông Trại: Lv.{farmLevel}</span>
          </div>

          {/* Active Processing Queue */}
          <section className="stack" style={{ gap: 8 }} aria-label="Dây chuyền đang hoạt động">
            <h3 style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Cog size={16} color="var(--primary)" /> Hàng chờ chế biến ({activeJobs.length}/{maxSlots})
            </h3>
            {activeJobs.length === 0 ? (
              <p className="muted" style={{ fontSize: 12.5 }}>
                Chưa có mẻ hàng nào đang chạy. Chọn công thức bên dưới để bắt đầu chế biến đặc sản!
              </p>
            ) : (
              <div className="farm-card-grid">
                {activeJobs.map((job) => {
                  const recipe = ARTISAN_RECIPES[job.recipeId];
                  const station = ARTISAN_STATIONS[job.stationId];
                  const startMs = Date.parse(job.startedAt);
                  const readyMs = Date.parse(job.readyAt);
                  const totalSec = Math.max(1, (readyMs - startMs) / 1000);
                  const remSec = Math.max(0, Math.ceil((readyMs - now) / 1000));
                  const isReady = job.status === 'ready' || remSec <= 0;
                  const pct = isReady
                    ? 100
                    : Math.min(99, Math.max(2, Math.round(((totalSec - remSec) / totalSec) * 100)));

                  return (
                    <article key={job.id} className={`farm-card ${isReady ? 'is-ready' : ''}`}>
                      <div className="farm-card-row">
                        <div className="row" style={{ gap: 8 }}>
                          <div className="farm-item-icon" aria-hidden>
                            {station?.icon ?? '⚙️'}
                          </div>
                          <div>
                            <strong style={{ fontSize: 13.5 }}>
                              {recipe?.outputName ?? job.outputItemId}
                            </strong>
                            <div className="muted" style={{ fontSize: 12 }}>
                              Số lượng: ×{job.outputQuantity} · {station?.name}
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="farm-progress-wrap">
                        <div className="farm-progress-meta">
                          <span>{isReady ? '✨ Đã hoàn tất!' : 'Đang chế biến…'}</span>
                          <span>{isReady ? '100%' : formatDurationVi(remSec)}</span>
                        </div>
                        <Progress value={pct} max={100} tone={isReady ? 'success' : undefined} />
                      </div>
                      {isOwner ? (
                        <div className="row" style={{ gap: 6 }}>
                          {isReady ? (
                            <Button
                              size="sm"
                              variant="reward"
                              block
                              loading={actions.busyKey === `artisan:collect:${job.id}`}
                              onClick={() => void actions.collectArtisan(job.id, recipe?.outputName)}
                            >
                              <CheckCircle2 size={14} /> Nhận {job.outputQuantity}× thành phẩm
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="ghost"
                              block
                              loading={actions.busyKey === `artisan:cancel:${job.id}`}
                              onClick={() => void actions.cancelArtisan(job.id)}
                            >
                              <XCircle size={14} /> Hủy & hoàn nguyên liệu
                            </Button>
                          )}
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Station Filter Tabs */}
          <div className="farm-tabs" role="tablist" aria-label="Loại máy chế biến">
            <button
              type="button"
              role="tab"
              className="farm-tab"
              aria-selected={stationFilter === 'all'}
              onClick={() => {
                play('click');
                setStationFilter('all');
              }}
            >
              Tất cả ({Object.keys(ARTISAN_RECIPES).length})
            </button>
            {(Object.values(ARTISAN_STATIONS) as (typeof ARTISAN_STATIONS)[ArtisanStationId][]).map((st) => (
              <button
                key={st.id}
                type="button"
                role="tab"
                className="farm-tab"
                aria-selected={stationFilter === st.id}
                onClick={() => {
                  play('click');
                  setStationFilter(st.id);
                }}
              >
                <span aria-hidden>{st.icon}</span> {st.name}
              </button>
            ))}
          </div>

          {/* Recipe Catalog */}
          <div className="farm-scroll farm-card-grid">
            {recipes.map((recipe) => {
              const station = ARTISAN_STATIONS[recipe.stationId];
              const durationSec = calculateArtisanDurationSec(recipe, millLevel);
              const levelLocked = farmLevel < recipe.requiredFarmLevel;
              const craftable = canCraft(recipe);

              return (
                <article key={recipe.id} className={`farm-card ${levelLocked ? 'is-locked' : ''}`}>
                  <div className="farm-card-row">
                    <div className="row" style={{ gap: 10 }}>
                      <div className="farm-item-icon" aria-hidden>
                        {station.icon}
                      </div>
                      <div>
                        <strong style={{ fontSize: 13.5 }}>{recipe.name}</strong>
                        <div className="muted" style={{ fontSize: 11.5 }}>
                          {station.name}
                        </div>
                      </div>
                    </div>
                    <span className="farm-tag farm-tag-roi">
                      <TrendingUp size={11} /> +{recipe.valueAddPct}% giá trị
                    </span>
                  </div>

                  <p className="muted" style={{ fontSize: 12 }}>
                    {recipe.description}
                  </p>

                  {/* Required Ingredients */}
                  <div className="stack" style={{ gap: 4 }}>
                    {recipe.inputs.map((inp) => {
                      const have = getWarehouseStock(snapshot, inp.itemId);
                      const ok = have >= inp.quantity;
                      const disp = getItemDisplay(inp.itemId);
                      return (
                        <div
                          key={inp.itemId}
                          className="farm-card-row"
                          style={{
                            fontSize: 12,
                            padding: '4px 8px',
                            borderRadius: 7,
                            background: 'var(--surface-2)',
                          }}
                        >
                          <span>
                            {disp.icon} {disp.name}
                          </span>
                          <strong style={{ color: ok ? 'var(--success)' : 'var(--danger)' }}>
                            {have}/{inp.quantity}
                          </strong>
                        </div>
                      );
                    })}
                  </div>

                  <div className="farm-meta-row">
                    <span className="farm-tag farm-tag-gold">
                      <CoinIcon size={12} /> {num(recipe.sellPrice)} Xu ×{recipe.outputQuantity}
                    </span>
                    <span className="farm-tag">
                      <Clock size={11} /> {formatDurationVi(durationSec)}
                    </span>
                    <span className="farm-tag farm-tag-sky">+{recipe.xpReward} XP</span>
                    {recipe.id === 'recipe_jasmine_tea' ||
                    recipe.id === 'recipe_lavender_perfume' ||
                    recipe.id === 'recipe_dong_nai_coffee' ||
                    recipe.id === 'recipe_velvet_rose_elixir' ? (
                      <span className="farm-tag farm-tag-epic">🌸 Thung Lũng Hoa</span>
                    ) : null}
                  </div>

                  {isOwner ? (
                    <Button
                      size="sm"
                      variant={craftable ? 'primary' : 'secondary'}
                      disabled={!craftable || Boolean(actions.busyKey)}
                      loading={actions.busyKey === `artisan:start:${recipe.id}`}
                      onClick={() => void actions.startArtisan(recipe.stationId, recipe.id, 1, 'normal')}
                    >
                      <Sparkles size={14} />{' '}
                      {levelLocked
                        ? `Mở ở Nông Trại Lv.${recipe.requiredFarmLevel}`
                        : slotsFull
                          ? 'Hết dây chuyền trống'
                          : craftable
                            ? `Chế biến (+${recipe.outputQuantity} thành phẩm)`
                            : 'Thiếu nguyên liệu trong Silo'}
                    </Button>
                  ) : null}
                </article>
              );
            })}
          </div>
        </div>
      )}
    </Modal>
  );
}
