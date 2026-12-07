import {
  CROP_QUALITIES,
  CROPS,
  FARM_HELPER_IDS,
  FARM_HELPERS,
  getActiveScarecrowQualityBonusPct,
  HELPER_SHIFT_DURATION_SEC,
  HELPER_SUPPLY_CONFIG,
  type FarmHelperId,
  type FarmHelperLogActionType,
  type FarmHelperScope,
  type FarmHelperTier,
} from '@cozy/game-data';
import {
  AlertTriangle,
  Anchor,
  Bot,
  Box,
  CheckCircle2,
  Clock,
  Pause,
  Play,
  RefreshCw,
  ScrollText,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { num, type Me } from '../../lib/api';
import {
  formatDurationVi,
  getItemDisplay,
  getWarehouseStock,
  useFarmActions,
  useFarmClock,
  useFarmSnapshot,
} from '../../lib/farm-api';
import { sanitizeDisplayText } from '../../lib/sanitize';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { Button, CoinIcon, LoadingState, Modal, Progress } from '../../ui/primitives';
import './farm.css';

type LogFilter = 'all' | 'crops' | 'livestock' | 'orchard' | 'scarecrow';

const SCOPE_OPTIONS: readonly { id: FarmHelperScope; label: string }[] = [
  { id: 'all', label: 'Cả 2 khu' },
  { id: 'farm', label: 'Nông Trại' },
  { id: 'valley', label: 'Thung Lũng' },
];

function logActionIcon(actionType: FarmHelperLogActionType): string {
  switch (actionType) {
    case 'water_plot':
      return '💧';
    case 'harvest_plot':
      return '🌾';
    case 'replant_plot':
      return '🌱';
    case 'collect_animal':
      return '🥚';
    case 'feed_animal':
      return '🧺';
    case 'pet_animal':
      return '❤️';
    case 'harvest_orchard':
      return '🍊';
    case 'harvest_beehive':
      return '🍯';
    case 'silo_full_pause':
      return '⚠️';
  }
}

function logActionLabel(actionType: FarmHelperLogActionType): string {
  switch (actionType) {
    case 'water_plot':
      return 'Tưới ẩm';
    case 'harvest_plot':
      return 'Thu hoạch';
    case 'replant_plot':
      return 'Tự gieo lại';
    case 'collect_animal':
      return 'Thu vật nuôi';
    case 'feed_animal':
      return 'Cho thú ăn';
    case 'pet_animal':
      return 'Vuốt ve';
    case 'harvest_orchard':
      return 'Hái trái cây';
    case 'harvest_beehive':
      return 'Quay mật ong';
    case 'silo_full_pause':
      return 'Tạm dừng (Kho đầy)';
  }
}

function formatClockTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '--:--';
  return new Date(ms).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

export function FarmHelpersPanel({ me, onClose }: { me: Me; onClose: () => void }) {
  const room = useUi((s) => s.room);
  const setPanel = useUi((s) => s.setPanel);
  const [tab, setTab] = useState<'team' | 'logs'>('team');
  const [logFilter, setLogFilter] = useState<LogFilter>('all');

  const { data: snapshot, isLoading, effectiveOwnerId, isOwner } = useFarmSnapshot(room.ownerId, me.id, true);
  const actions = useFarmActions(me, effectiveOwnerId);
  const now = useFarmClock(true);

  const helpers = useMemo(() => snapshot?.helpers ?? [], [snapshot?.helpers]);
  const helperById = useMemo(() => new Map(helpers.map((h) => [h.helperId, h])), [helpers]);
  const logs = useMemo(() => snapshot?.helperLogs ?? [], [snapshot?.helperLogs]);
  const pendingCycles = snapshot?.pendingHelperCycles ?? 0;

  const farmLevel = snapshot?.farm.level ?? 1;
  const voucherStock = getWarehouseStock(snapshot, HELPER_SUPPLY_CONFIG.voucherItemId);
  const chipStock = getWarehouseStock(snapshot, HELPER_SUPPLY_CONFIG.scarecrowChipItemId);
  const siloUsed = snapshot?.warehouse.used ?? 0;
  const siloCap = snapshot?.warehouse.capacity ?? 100;
  const siloFull = siloUsed >= siloCap;

  const activeHelpersCount = helpers.filter(
    (h) => h.isActive && !h.isExpired && Date.parse(h.contractExpiresAt) > now && h.energy > 0,
  ).length;
  const scarecrowBonusPct = getActiveScarecrowQualityBonusPct(helpers, now);

  const filteredLogs = useMemo(() => {
    if (logFilter === 'all') return logs;
    return logs.filter((entry) => {
      if (logFilter === 'scarecrow') return entry.helperId === 'ai_scarecrow';
      if (logFilter === 'crops') {
        return (
          entry.actionType === 'water_plot' ||
          entry.actionType === 'harvest_plot' ||
          entry.actionType === 'replant_plot'
        );
      }
      if (logFilter === 'livestock') {
        return (
          entry.actionType === 'collect_animal' ||
          entry.actionType === 'feed_animal' ||
          entry.actionType === 'pet_animal'
        );
      }
      return entry.actionType === 'harvest_orchard' || entry.actionType === 'harvest_beehive';
    });
  }, [logFilter, logs]);

  const allSeeds = useMemo(
    () =>
      Object.values(CROPS).map((c) => ({
        seedItemId: c.seedItemId,
        name: c.name,
        stock: getWarehouseStock(snapshot, c.seedItemId),
      })),
    [snapshot],
  );

  return (
    <Modal
      title="Nhà Nhân Công & Bù Nhìn Trợ Lý AI"
      description="Thuê cư dân phụ việc và kích hoạt Bù Nhìn AI tuần tra tưới nước, thu hoạch, chăm sóc chuồng trại & vườn cây tự động."
      onClose={onClose}
      width={840}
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
                <Anchor size={15} /> Mua Phiếu & Chip tại Chợ Nổi
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  play('click');
                  setPanel('farm-silo');
                }}
              >
                <Box size={15} /> Mở Kho Silo ({siloUsed}/{siloCap})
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
          {/* Hero Sync Banner */}
          <div className="farm-modal-banner" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div className="row" style={{ gap: 12, flex: '1 1 320px' }}>
              <div className="farm-modal-avatar" aria-hidden>
                🤖
              </div>
              <div className="stack" style={{ gap: 4 }}>
                <div className="row wrap" style={{ gap: 6 }}>
                  <strong style={{ fontSize: 15 }}>
                    Đội Tự Động Hóa: {activeHelpersCount}/{FARM_HELPER_IDS.length} đang trực ca
                  </strong>
                  {scarecrowBonusPct > 0 ? (
                    <span className="farm-tag farm-tag-gold">
                      ✨ Bù Nhìn AI +{scarecrowBonusPct}% Phẩm chất
                    </span>
                  ) : null}
                </div>
                <div className="farm-meta-row">
                  <span className="farm-tag">📜 Phiếu Hợp Đồng: {voucherStock}</span>
                  <span className="farm-tag farm-tag-sky">⚡ Chip Bù Nhìn AI: {chipStock}</span>
                  <span className={`farm-tag ${siloFull ? 'farm-tag-danger' : 'farm-tag-roi'}`}>
                    Kho Silo: {siloUsed}/{siloCap}
                  </span>
                </div>
              </div>
            </div>

            {isOwner ? (
              <Button
                variant={pendingCycles > 0 ? 'reward' : 'primary'}
                disabled={helpers.length === 0 || Boolean(actions.busyKey)}
                loading={actions.busyKey === 'helper:sync'}
                onClick={() => void actions.syncHelpers()}
              >
                <RefreshCw size={15} />
                Thu gom &amp; Đồng bộ kết quả{pendingCycles > 0 ? ` (${pendingCycles})` : ''}
              </Button>
            ) : null}
          </div>

          {siloFull && isOwner ? (
            <div
              className="farm-card"
              role="status"
              style={{
                background: 'var(--gold-soft)',
                borderColor: '#d97706',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 12.5,
                  fontWeight: 700,
                  color: '#92400e',
                }}
              >
                <AlertTriangle size={16} aria-hidden /> Kho Silo đã đầy ({siloUsed}/{siloCap}) — trợ lý thu
                hoạch sẽ tạm dừng an toàn để không mất nông sản!
              </span>
              <div className="row" style={{ gap: 6 }}>
                <Button size="sm" variant="secondary" onClick={() => setPanel('farm-market')}>
                  ⛵ Bán giá Chợ Nổi
                </Button>
                <Button size="sm" variant="primary" onClick={() => setPanel('farm-silo')}>
                  Nâng cấp Silo
                </Button>
              </div>
            </div>
          ) : null}

          {/* Tabs */}
          <div className="farm-tabs" role="tablist" aria-label="Quản lý Trợ Lý Nông Trại">
            <button
              type="button"
              role="tab"
              className="farm-tab"
              aria-selected={tab === 'team'}
              onClick={() => {
                play('click');
                setTab('team');
              }}
            >
              <Users size={15} /> Cư Dân Phụ Việc &amp; Bù Nhìn AI ({FARM_HELPER_IDS.length})
            </button>
            <button
              type="button"
              role="tab"
              className="farm-tab"
              aria-selected={tab === 'logs'}
              onClick={() => {
                play('click');
                setTab('logs');
              }}
            >
              <ScrollText size={15} /> Nhật Ký Tự Động Hóa ({logs.length})
            </button>
          </div>

          {/* TAB 1: TEAM & AI SCARECROW */}
          {tab === 'team' ? (
            <div className="farm-scroll farm-card-grid">
              {FARM_HELPER_IDS.map((helperId: FarmHelperId) => {
                const def = FARM_HELPERS[helperId];
                const state = helperById.get(helperId);
                const levelLocked = farmLevel < def.requiredFarmLevel;
                const tier: FarmHelperTier = state?.tier ?? 1;
                const tierSpec = def.tiers[tier];
                const nextTier = (tier < 3 ? tier + 1 : null) as FarmHelperTier | null;
                const nextSpec = nextTier ? def.tiers[nextTier] : null;

                const expiresMs = state ? Date.parse(state.contractExpiresAt) : 0;
                const remSec = state ? Math.max(0, Math.ceil((expiresMs - now) / 1000)) : 0;
                const isExpired = !state || state.isExpired || remSec <= 0;
                const isWorking = Boolean(state && state.isActive && !isExpired && state.energy > 0);
                const shiftPct = Math.min(100, Math.round((remSec / HELPER_SHIFT_DURATION_SEC) * 100));
                const energyPct =
                  state && state.maxEnergy > 0 ? Math.round((state.energy / state.maxEnergy) * 100) : 0;

                const needsChipToHire = def.hireRequiresChip && chipStock < 1;
                const canHireCoin = !levelLocked && me.balances.coin >= def.hireCostCoin && !needsChipToHire;
                const canHireVoucher = !levelLocked && voucherStock >= 1 && !needsChipToHire;
                const canUpgrade =
                  Boolean(state && nextSpec) &&
                  me.balances.coin >= (nextSpec?.upgradeCostCoin ?? 0) &&
                  chipStock >= (nextSpec?.requiredChips ?? 0);

                return (
                  <article
                    key={helperId}
                    className={`farm-card ${isWorking ? 'is-ready' : levelLocked ? 'is-locked' : ''}`}
                  >
                    <div className="farm-card-row">
                      <div className="row" style={{ gap: 10 }}>
                        <div className="farm-item-icon" aria-hidden>
                          {def.icon}
                        </div>
                        <div>
                          <strong style={{ fontSize: 14 }}>{def.name}</strong>
                          <div className="muted" style={{ fontSize: 11.5 }}>
                            {def.title}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`farm-tag ${
                          isWorking
                            ? 'farm-tag-roi'
                            : state && isExpired
                              ? 'farm-tag-danger'
                              : state
                                ? 'farm-tag-gold'
                                : 'farm-tag-sky'
                        }`}
                      >
                        {state
                          ? isWorking
                            ? `Lv.${tier} · Trực ca`
                            : isExpired
                              ? `Lv.${tier} · Hết ca`
                              : state.energy <= 0
                                ? `Lv.${tier} · Hết sức`
                                : `Lv.${tier} · Tạm nghỉ`
                          : `Mở Lv.${def.requiredFarmLevel}`}
                      </span>
                    </div>

                    <p className="muted" style={{ fontSize: 12 }}>
                      {def.description}
                    </p>

                    <div className="farm-meta-row">
                      <span className="farm-tag">
                        <Clock size={11} /> {formatDurationVi(tierSpec.cycleIntervalSec)}/chu kỳ
                      </span>
                      <span className="farm-tag farm-tag-sky">
                        <Zap size={11} /> {tierSpec.actionsPerCycle} việc/lượt
                      </span>
                      {tierSpec.passiveQualityBonusPct > 0 ? (
                        <span className="farm-tag farm-tag-gold">
                          <Bot size={11} /> +{tierSpec.passiveQualityBonusPct}% Phẩm chất
                        </span>
                      ) : null}
                      {state ? <span className="farm-tag">Đã làm: {num(state.tasksCompleted)}</span> : null}
                    </div>

                    {state ? (
                      <>
                        {/* Shift Countdown & Energy Bars */}
                        <div className="stack" style={{ gap: 6 }}>
                          <div className="farm-progress-wrap">
                            <div className="farm-progress-meta">
                              <span>Thời gian ca (tối đa 24h)</span>
                              <span>{isExpired ? 'Đã hết ca' : formatDurationVi(remSec)}</span>
                            </div>
                            <Progress value={shiftPct} max={100} tone={isExpired ? 'reward' : 'success'} />
                          </div>
                          <div className="farm-progress-wrap">
                            <div className="farm-progress-meta">
                              <span>Năng lượng làm việc</span>
                              <span>
                                {state.energy}/{state.maxEnergy} ({energyPct}%)
                              </span>
                            </div>
                            <Progress
                              value={state.energy}
                              max={state.maxEnergy}
                              tone={energyPct <= 20 ? 'reward' : undefined}
                            />
                          </div>
                        </div>

                        {/* Owner Assignment Controls */}
                        {isOwner ? (
                          <div
                            className="stack"
                            style={{ gap: 8, paddingTop: 4, borderTop: '1px solid var(--line)' }}
                          >
                            <div className="farm-card-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                              <div
                                className="farm-subtabs"
                                role="group"
                                aria-label={`Phạm vi làm việc của ${def.name}`}
                              >
                                {SCOPE_OPTIONS.map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    className="farm-chip-btn"
                                    aria-pressed={state.assignedScope === opt.id}
                                    disabled={Boolean(actions.busyKey)}
                                    onClick={() =>
                                      void actions.assignHelper(helperId, {
                                        isActive: state.isActive,
                                        assignedScope: opt.id,
                                        replantSeedId: state.replantSeedId,
                                      })
                                    }
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={Boolean(actions.busyKey)}
                                onClick={() =>
                                  void actions.assignHelper(helperId, {
                                    isActive: !state.isActive,
                                    assignedScope: state.assignedScope,
                                    replantSeedId: state.replantSeedId,
                                  })
                                }
                              >
                                {state.isActive ? (
                                  <>
                                    <Pause size={12} /> Tạm nghỉ
                                  </>
                                ) : (
                                  <>
                                    <Play size={12} /> Tiếp tục
                                  </>
                                )}
                              </Button>
                            </div>

                            {def.supportsReplantAtLv3 && tier >= 3 ? (
                              <label className="stack" style={{ gap: 3, fontSize: 12 }}>
                                <span style={{ fontWeight: 600 }}>
                                  🌱 Hạt tự gieo lại sau thu hoạch (Lv.3):
                                </span>
                                <select
                                  className="select"
                                  style={{ height: 32, fontSize: 12 }}
                                  value={state.replantSeedId ?? ''}
                                  disabled={Boolean(actions.busyKey)}
                                  onChange={(e) =>
                                    void actions.assignHelper(helperId, {
                                      isActive: state.isActive,
                                      assignedScope: state.assignedScope,
                                      replantSeedId: e.target.value || null,
                                    })
                                  }
                                >
                                  <option value="">Không tự gieo lại</option>
                                  {allSeeds.map((s) => (
                                    <option key={s.seedItemId} value={s.seedItemId}>
                                      {s.name} (Kho Silo: {s.stock})
                                    </option>
                                  ))}
                                </select>
                              </label>
                            ) : null}

                            {/* Renew & Upgrade Row */}
                            <div className="row wrap" style={{ gap: 6 }}>
                              <Button
                                size="sm"
                                variant={isExpired || energyPct < 30 ? 'reward' : 'secondary'}
                                disabled={me.balances.coin < def.renewCostCoin || Boolean(actions.busyKey)}
                                loading={actions.busyKey === `helper:renew:${helperId}`}
                                onClick={() => void actions.renewHelper(helperId, false)}
                              >
                                +6h ({num(def.renewCostCoin)} Xu)
                              </Button>
                              {voucherStock > 0 ? (
                                <Button
                                  size="sm"
                                  variant="primary"
                                  disabled={Boolean(actions.busyKey)}
                                  loading={actions.busyKey === `helper:renew:${helperId}`}
                                  onClick={() => void actions.renewHelper(helperId, true)}
                                >
                                  📜 Gia hạn bằng Phiếu
                                </Button>
                              ) : null}
                              {nextSpec ? (
                                <Button
                                  size="sm"
                                  variant="primary"
                                  disabled={!canUpgrade || Boolean(actions.busyKey)}
                                  loading={actions.busyKey === `helper:upgrade:${helperId}`}
                                  onClick={() => void actions.upgradeHelper(helperId)}
                                >
                                  <Sparkles size={12} /> Lên Lv.{nextSpec.tier} (
                                  {num(nextSpec.upgradeCostCoin)} Xu
                                  {nextSpec.requiredChips > 0 ? ` + ${nextSpec.requiredChips} Chip` : ''})
                                </Button>
                              ) : (
                                <span className="farm-tag farm-tag-roi">
                                  <CheckCircle2 size={12} /> Tối đa Lv.3
                                </span>
                              )}
                            </div>
                          </div>
                        ) : null}
                      </>
                    ) : isOwner ? (
                      /* Hire Flow */
                      <div
                        className="stack"
                        style={{ gap: 8, paddingTop: 4, borderTop: '1px solid var(--line)' }}
                      >
                        <div className="farm-meta-row">
                          <span className="farm-tag farm-tag-gold">
                            <CoinIcon size={12} /> {num(def.hireCostCoin)} Xu / 6 giờ
                          </span>
                          {def.hireRequiresChip ? (
                            <span
                              className={`farm-tag ${chipStock >= 1 ? 'farm-tag-roi' : 'farm-tag-danger'}`}
                            >
                              ⚡ Cần 1 Chip AI (Kho: {chipStock})
                            </span>
                          ) : null}
                        </div>
                        <div className="row wrap" style={{ gap: 6 }}>
                          <Button
                            size="sm"
                            variant={canHireCoin ? 'reward' : 'secondary'}
                            disabled={!canHireCoin || Boolean(actions.busyKey)}
                            loading={actions.busyKey === `helper:hire:${helperId}`}
                            onClick={() => void actions.hireHelper(helperId, false)}
                          >
                            {levelLocked
                              ? `Cần Nông Trại Lv.${def.requiredFarmLevel}`
                              : needsChipToHire
                                ? 'Thiếu Chip Bù Nhìn AI'
                                : `Thuê Ca 6h (${num(def.hireCostCoin)} Xu)`}
                          </Button>
                          {!def.hireRequiresChip && voucherStock > 0 && !levelLocked ? (
                            <Button
                              size="sm"
                              variant="primary"
                              disabled={!canHireVoucher || Boolean(actions.busyKey)}
                              loading={actions.busyKey === `helper:hire:${helperId}`}
                              onClick={() => void actions.hireHelper(helperId, true)}
                            >
                              📜 Dùng Phiếu Hợp Đồng
                            </Button>
                          ) : null}
                          {needsChipToHire ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                play('click');
                                setPanel('farm-market');
                              }}
                            >
                              ⛵ Mua Chip tại Chợ Nổi
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          ) : (
            /* TAB 2: AUTO-WORK LOGS */
            <div className="stack" style={{ gap: 10 }}>
              <div className="farm-subtabs" role="group" aria-label="Lọc nhật ký tự động hóa">
                {[
                  { id: 'all', label: 'Tất cả' },
                  { id: 'crops', label: '🌾 Trồng trọt' },
                  { id: 'livestock', label: '🐄 Chăn nuôi' },
                  { id: 'orchard', label: '🍊 Vườn & Ong' },
                  { id: 'scarecrow', label: '🤖 Bù Nhìn AI' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className="farm-chip-btn"
                    aria-pressed={logFilter === f.id}
                    onClick={() => {
                      play('click');
                      setLogFilter(f.id as LogFilter);
                    }}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="farm-scroll farm-card-list">
                {filteredLogs.length === 0 ? (
                  <div
                    className="farm-card"
                    style={{ alignItems: 'center', textAlign: 'center', padding: 28 }}
                  >
                    <p className="muted">
                      Chưa có nhật ký tự động hóa nào. Hãy thuê trợ lý hoặc nhấn{' '}
                      <strong>Thu gom &amp; Đồng bộ kết quả</strong> sau khi trợ lý hoàn thành chu kỳ!
                    </p>
                  </div>
                ) : (
                  filteredLogs.map((entry) => {
                    const helperDef = FARM_HELPERS[entry.helperId];
                    const safeTarget = sanitizeDisplayText(entry.targetLabel, { maxLen: 90 }) || 'Nông trại';
                    const itemDisp = entry.itemId ? getItemDisplay(entry.itemId) : null;
                    const qDef =
                      entry.quality && entry.quality !== 'normal' ? CROP_QUALITIES[entry.quality] : null;

                    return (
                      <div key={entry.id} className="farm-card" style={{ padding: '10px 12px', gap: 6 }}>
                        <div className="farm-card-row" style={{ flexWrap: 'wrap' }}>
                          <div className="row" style={{ gap: 8, flex: '1 1 280px' }}>
                            <span style={{ fontSize: 18 }} aria-hidden>
                              {logActionIcon(entry.actionType)}
                            </span>
                            <div>
                              <strong style={{ fontSize: 13 }}>
                                {helperDef?.name ?? entry.helperId} · {logActionLabel(entry.actionType)}
                              </strong>
                              <div className="muted" style={{ fontSize: 12 }}>
                                {safeTarget}
                                {itemDisp && entry.quantity > 0
                                  ? ` → +${entry.quantity}× ${itemDisp.icon} ${itemDisp.name}`
                                  : ''}
                              </div>
                            </div>
                          </div>
                          <div className="row" style={{ gap: 6 }}>
                            {qDef ? (
                              <span
                                className="farm-tag"
                                style={{ background: `${qDef.color}30`, border: `1px solid ${qDef.color}` }}
                              >
                                ★ {qDef.shortLabel}
                              </span>
                            ) : null}
                            {entry.xpEarned > 0 ? (
                              <span className="farm-tag farm-tag-roi">+{entry.xpEarned} XP</span>
                            ) : null}
                            <span className="farm-tag tabular">{formatClockTime(entry.createdAt)}</span>
                          </div>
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
