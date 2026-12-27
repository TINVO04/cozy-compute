import type {
  ChestMilestone,
  DailyActivityChestDefinition,
  DailyNavDestination,
  DailyQuestDefinition,
  StreakMilestoneDefinition,
  StreakTarget,
} from '@cozy/game-data';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Check, Compass, Flame, Gift, Shield, Sparkles, Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { guardCaveNavigation } from '../../game/cave-state';
import { net } from '../../game/net';
import { api, newIdempotencyKey, num, type Me } from '../../lib/api';
import { jitteredPollInterval } from '../../lib/cooldown';
import { qk, useRefreshEconomy } from '../../lib/queries';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { Button, CoinIcon, ErrorState, LoadingState, Modal, toastError } from '../../ui/primitives';
import { PixelFxSprite, type PixelFxName } from '../../vfx/PixelFxSprite';

export interface DailyQuestStateItem extends DailyQuestDefinition {
  progress: number;
  completed: boolean;
  claimed: boolean;
}

export interface DailyChestStateItem extends DailyActivityChestDefinition {
  unlocked: boolean;
  claimed: boolean;
  bonusItemId: string | null;
  coinAwarded: number | null;
}

export interface StreakMilestoneStateItem extends StreakMilestoneDefinition {
  unlocked: boolean;
  claimed: boolean;
}

export interface DailyHubResponse {
  dayKey: string;
  resetsAtUtc: string;
  totalPoints: number;
  maxChestPoints: number;
  maxAvailablePoints: number;
  quests: DailyQuestStateItem[];
  chests: DailyChestStateItem[];
  streak: {
    currentStreak: number;
    bestStreak: number;
    graceShields: number;
    maxGraceShields: number;
    qualifiedToday: boolean;
    shieldPendingToday: boolean;
    cycleStartedDay: string | null;
    lastQualifiedDay: string | null;
    unlockedTitles: string[];
  };
  streakMilestones: StreakMilestoneStateItem[];
}

function formatResetCountdown(resetsAtIso: string, nowMs: number): string {
  const diff = Math.max(0, Date.parse(resetsAtIso) - nowMs);
  const totalSec = Math.floor(diff / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  return `${String(h).padStart(2, '0')}g ${String(m).padStart(2, '0')}p`;
}

export function DailyQuestsPanel({ onClose }: { onClose: () => void; me?: Me }) {
  const qc = useQueryClient();
  const refreshEconomy = useRefreshEconomy();
  const myUserId = useUi((s) => s.myUserId);
  const roomKind = useUi((s) => s.room.kind);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [celebrationFx, setCelebrationFx] = useState<{ id: number; effect: PixelFxName } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const hub = useQuery({
    queryKey: ['daily-hub'],
    queryFn: () => api<DailyHubResponse>('/daily'),
    refetchInterval: jitteredPollInterval(15_000),
  });

  async function handleClaimQuest(quest: DailyQuestStateItem) {
    if (busyKey || quest.claimed || !quest.completed) return;
    setBusyKey(`quest:${quest.id}`);
    try {
      const res = await api<{
        ok: boolean;
        title: string;
        pointsAdded: number;
        totalPoints: number;
        coinAwarded: number;
        fameAwarded: number;
      }>('/daily/claim-quest', {
        body: { questId: quest.id },
        idempotencyKey: newIdempotencyKey(),
      });
      play('coin');
      setCelebrationFx({ id: Date.now(), effect: 'collect-burst' });
      useUi.getState().toast({
        kind: 'reward',
        title: `✨ Hoàn thành: ${res.title}`,
        body: `+${num(res.coinAwarded)} Xu · +${res.fameAwarded} Danh tiếng · +${res.pointsAdded} Điểm Năng Động`,
      });
      refreshEconomy();
      await qc.invalidateQueries({ queryKey: ['daily-hub'] });
    } catch (err) {
      play('error');
      toastError(err, 'Không thể nhận thưởng nhiệm vụ');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleClaimChest(chest: DailyChestStateItem) {
    if (busyKey || chest.claimed || !chest.unlocked) return;
    setBusyKey(`chest:${chest.milestone}`);
    try {
      const res = await api<{
        ok: boolean;
        chestName: string;
        coinAwarded: number;
        fameAwarded: number;
        bonusItemId: string | null;
        bonusItemName: string | null;
        duplicateFallbackCoin: number;
        streakIncremented: boolean;
        graceShieldUsed: boolean;
        currentStreak: number;
      }>('/daily/claim-chest', {
        body: { milestone: chest.milestone as ChestMilestone },
        idempotencyKey: newIdempotencyKey(),
      });
      play('cyber_victory');
      setCelebrationFx({ id: Date.now(), effect: 'chest-open' });
      const extras: string[] = [];
      if (res.bonusItemName) extras.push(`🎁 Trúng vật phẩm hiếm: ${res.bonusItemName}!`);
      else if (res.duplicateFallbackCoin > 0)
        extras.push(`+${res.duplicateFallbackCoin} Xu quy đổi vật phẩm trùng`);
      if (res.streakIncremented) {
        extras.push(
          res.graceShieldUsed
            ? `🛡️ Đã dùng Lá chắn giữ lửa · Chuỗi ${res.currentStreak} ngày!`
            : `🔥 Chuỗi tăng lên ${res.currentStreak} ngày!`,
        );
      }
      useUi.getState().toast({
        kind: 'reward',
        title: `🎉 Đã mở ${res.chestName}!`,
        body: [`+${num(res.coinAwarded)} Xu · +${res.fameAwarded} Danh tiếng`, ...extras].join(' · '),
      });
      refreshEconomy();
      await qc.invalidateQueries({ queryKey: ['daily-hub'] });
      await qc.invalidateQueries({ queryKey: qk.shop });
    } catch (err) {
      play('error');
      toastError(err, 'Không thể mở Rương Năng Động');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleClaimStreak(m: StreakMilestoneStateItem) {
    if (busyKey || m.claimed || !m.unlocked) return;
    setBusyKey(`streak:${m.days}`);
    try {
      const res = await api<{
        ok: boolean;
        label: string;
        coinAwarded: number;
        fameAwarded: number;
        bonusItemName: string | null;
        rewardTitle: string | null;
        graceShields: number;
      }>('/daily/claim-streak', {
        body: { streakDays: m.days as StreakTarget },
        idempotencyKey: newIdempotencyKey(),
      });
      play('cyber_victory');
      setCelebrationFx({ id: Date.now(), effect: 'chest-open' });
      const extras: string[] = [];
      if (res.bonusItemName) extras.push(`🎁 Tặng ${res.bonusItemName}`);
      if (res.rewardTitle) extras.push(`👑 Danh hiệu "${res.rewardTitle}"`);
      if (m.grantGraceShield) extras.push(`🛡️ Lá chắn: ${res.graceShields}/3`);
      useUi.getState().toast({
        kind: 'reward',
        title: `🔥 Mốc Chuỗi ${res.label}!`,
        body: [`+${num(res.coinAwarded)} Xu · +${res.fameAwarded} Danh tiếng`, ...extras].join(' · '),
      });
      refreshEconomy();
      await qc.invalidateQueries({ queryKey: ['daily-hub'] });
      await qc.invalidateQueries({ queryKey: qk.shop });
    } catch (err) {
      play('error');
      toastError(err, 'Không thể nhận mốc chuỗi ngày');
    } finally {
      setBusyKey(null);
    }
  }

  function handleQuickNavigate(dest: DailyNavDestination) {
    play('click');
    const destLabels: Record<DailyNavDestination, string> = {
      comga: 'Cơm Gà Xối Mỡ 68',
      cybernet: 'Cyber Game HNT',
      company: 'Văn Phòng VietProDev',
      university: 'Đại Học Công Nghệ Đồng Nai',
      bida: 'CLB Bida H2S',
      farm: 'Trang Trại Cá Nhân',
      pier: 'Bến Câu Cá Thị Trấn',
      cafe: 'Tiệm Cà Phê Thị Trấn',
      town: 'Thị Trấn Biên Hòa',
      cave: 'Hang Ngọc',
    };
    // Already there: nothing to leave, so nothing to ask.
    if (dest === 'cave' && roomKind === 'cave') return onClose();
    guardCaveNavigation(
      () => {
        onClose();
        switch (dest) {
          case 'comga':
            void net.goComGa('Cơm Gà Xối Mỡ 68 Biên Hòa');
            return;
          case 'cybernet':
            void net.goCyberNet('Cyber Game HNT Trảng Dài');
            return;
          case 'company':
            void net.goCompany('Văn Phòng VietProDev');
            return;
          case 'university':
            void net.goUniversity('Đại Học Công Nghệ Đồng Nai (DNTU)');
            return;
          case 'bida':
            void net.goBida('CLB Bida H2S Trảng Dài (Biên Hòa)');
            return;
          case 'farm':
            if (myUserId) {
              void net.goFarm(myUserId, 'Trang Trại Cá Nhân');
            }
            return;
          case 'pier':
            if (roomKind !== 'town' && roomKind !== 'ocean') {
              void net.goTown();
            }
            useUi.getState().toast({
              kind: 'info',
              title: '🎣 Hướng dẫn đi câu cá',
              body: 'Di chuyển về phía Đông Nam thị trấn (Cầu Hóa An & Bến Thuyền) rồi nhấn phím E để thả cần!',
            });
            return;
          case 'cafe':
            if (roomKind !== 'town') {
              void net.goTown();
            }
            useUi.getState().toast({
              kind: 'info',
              title: '☕ Nhịp sống phố phường',
              body: 'Ghé Tiệm Cà Phê Bean There hoặc Trạm Giao Hàng Siêu Tốc ở phía Tây thị trấn rồi nhấn E!',
            });
            return;
          case 'cave':
            if (roomKind !== 'town') void net.goTown('cave');
            useUi.getState().toast({
              kind: 'info',
              title: '💠 Đường tới Hang Ngọc',
              body: 'Đi hết con đường lớn về phía Đông thị trấn là tới cửa hang.',
            });
            return;
          case 'town':
          default:
            if (roomKind !== 'town') {
              void net.goTown();
            }
            return;
        }
      },
      { destinationLabel: destLabels[dest] },
    );
  }

  const data = hub.data;
  const pct = data ? Math.min(100, Math.max(0, (data.totalPoints / data.maxChestPoints) * 100)) : 0;

  return (
    <Modal
      title="🏮 Trạm Sôi Nổi Khu Phố Biên Hòa"
      description="Làm nhiệm vụ nhẹ nhàng mỗi ngày, tích đủ 100 Điểm Năng Động mở 4 Rương Báu và giữ lửa Chuỗi Chuyên Cần!"
      onClose={onClose}
      width={860}
    >
      {hub.isLoading ? <LoadingState rows={4} /> : null}
      {hub.error ? <ErrorState error={hub.error} onRetry={() => void hub.refetch()} /> : null}

      {data ? (
        <div className="stack" style={{ gap: 18, position: 'relative' }}>
          {celebrationFx ? (
            <div
              style={{
                position: 'fixed',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'none',
                zIndex: 90,
              }}
            >
              <PixelFxSprite
                key={celebrationFx.id}
                effect={celebrationFx.effect}
                scale={1.8}
                onComplete={() => setCelebrationFx(null)}
              />
            </div>
          ) : null}
          {/* 1. STREAK & GRACE SHIELD HEADER */}
          <section
            aria-label="Chuỗi ngày sôi nổi"
            style={{
              background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 55%, #fde68a 100%)',
              border: '1.5px solid #f59e0b',
              borderRadius: 16,
              padding: '14px 16px',
              boxShadow: '0 6px 18px rgba(217, 119, 6, 0.12)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span
                  className="tabular"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    background: 'linear-gradient(180deg, #ea580c 0%, #c2410c 100%)',
                    color: '#fff',
                    fontWeight: 800,
                    fontSize: 14,
                    padding: '6px 12px',
                    borderRadius: 999,
                    boxShadow: '0 3px 8px rgba(194, 65, 12, 0.3)',
                  }}
                >
                  <Flame size={16} />
                  Chuỗi {data.streak.currentStreak} ngày sôi nổi
                </span>

                <span
                  className="tabular"
                  title="Lá chắn tự động bảo vệ chuỗi ngày nếu bạn lỡ bận nghỉ mất 1 ngày (tối đa tích trữ 3 lá chắn)."
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    background: '#eff6ff',
                    color: '#1d4ed8',
                    border: '1px solid #93c5fd',
                    fontWeight: 700,
                    fontSize: 12.5,
                    padding: '5px 11px',
                    borderRadius: 999,
                  }}
                >
                  <Shield size={14} />
                  Lá chắn giữ lửa: {data.streak.graceShields}/{data.streak.maxGraceShields}
                </span>

                {data.streak.unlockedTitles.map((title) => (
                  <span
                    key={title}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      background: '#faf5ff',
                      color: '#7e22ce',
                      border: '1px solid #d8b4fe',
                      fontWeight: 700,
                      fontSize: 12,
                      padding: '4px 10px',
                      borderRadius: 999,
                    }}
                  >
                    <Award size={13} /> “{title}”
                  </span>
                ))}
              </div>

              <div style={{ fontSize: 12.5, color: '#78350f', fontWeight: 600 }}>
                {data.streak.qualifiedToday ? (
                  <span style={{ color: '#15803d', fontWeight: 700 }}>
                    ✓ Đã giữ lửa hôm nay · Làm mới sau {formatResetCountdown(data.resetsAtUtc, nowMs)}
                  </span>
                ) : data.streak.shieldPendingToday ? (
                  <span>🛡️ Mở Rương 50đ hôm nay để Lá chắn cứu chuỗi {data.streak.currentStreak} ngày!</span>
                ) : (
                  <span>
                    Mở <strong>Rương Bạc 50đ</strong> để +1 ngày chuỗi · Còn{' '}
                    {formatResetCountdown(data.resetsAtUtc, nowMs)}
                  </span>
                )}
              </div>
            </div>

            {/* Streak Milestone Claim Pills (3 / 7 / 14 / 30 days) */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
                gap: 8,
              }}
            >
              {data.streakMilestones.map((m) => {
                const claimable = m.unlocked && !m.claimed;
                return (
                  <div
                    key={m.days}
                    style={{
                      background: m.claimed
                        ? 'rgba(255, 255, 255, 0.65)'
                        : claimable
                          ? '#ffffff'
                          : 'rgba(255, 255, 255, 0.8)',
                      border: claimable ? '2px solid #ea580c' : '1px solid rgba(217, 119, 6, 0.3)',
                      borderRadius: 12,
                      padding: '8px 10px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 12.5, color: '#451a03' }}>
                        🔥 Mốc {m.days} ngày
                      </div>
                      <div
                        style={{
                          fontSize: 11.5,
                          color: '#92400e',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        +{num(m.coin)} Xu
                        {m.grantGraceShield ? ' · +1 🛡️' : ''}
                        {m.rewardItemName ? ' · 👒 Nón Lá' : ''}
                        {m.rewardTitle ? ` · 👑 Danh hiệu` : ''}
                      </div>
                    </div>
                    {m.claimed ? (
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          color: '#15803d',
                          background: '#dcfce7',
                          padding: '3px 8px',
                          borderRadius: 999,
                          flexShrink: 0,
                        }}
                      >
                        Đã nhận
                      </span>
                    ) : claimable ? (
                      <Button
                        size="sm"
                        variant="reward"
                        loading={busyKey === `streak:${m.days}`}
                        disabled={Boolean(busyKey)}
                        onClick={() => void handleClaimStreak(m)}
                      >
                        Nhận
                      </Button>
                    ) : (
                      <span style={{ fontSize: 11.5, fontWeight: 700, color: '#9a3412', flexShrink: 0 }}>
                        {Math.min(data.streak.currentStreak, m.days)}/{m.days}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* 2. ACTIVITY POINTS PROGRESS BAR (0 -> 100) & 4 TREASURE CHESTS */}
          <section
            aria-label="Rương năng động hàng ngày"
            style={{
              background: 'var(--surface-2, #faf4eb)',
              border: '1.5px solid var(--line-2, #d3c6af)',
              borderRadius: 16,
              padding: '16px 18px',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 10,
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Gift size={18} color="#d97706" />
                <strong style={{ fontSize: 15 }}>
                  Tiến Độ Sôi Nổi Hôm Nay: {data.totalPoints} / {data.maxChestPoints} Điểm Năng Động
                </strong>
              </div>
              <span className="muted" style={{ fontSize: 12 }}>
                Tổng điểm nhiệm vụ khả dụng: {data.maxAvailablePoints}đ (chỉ cần 100đ mở trọn 4 rương!)
              </span>
            </div>

            {/* Golden Progress Bar */}
            <div
              role="progressbar"
              aria-valuenow={Math.min(data.totalPoints, data.maxChestPoints)}
              aria-valuemin={0}
              aria-valuemax={data.maxChestPoints}
              style={{
                position: 'relative',
                height: 16,
                borderRadius: 999,
                background: '#e6dccb',
                overflow: 'hidden',
                boxShadow: 'inset 0 2px 4px rgba(40, 33, 54, 0.12)',
                marginBottom: 14,
              }}
            >
              <div
                style={{
                  width: `${pct}%`,
                  height: '100%',
                  borderRadius: 999,
                  background: 'linear-gradient(90deg, #f59e0b 0%, #fbbf24 55%, #10b981 100%)',
                  transition: 'width 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              />
            </div>

            {/* 4 Clickable Milestone Treasure Chests */}
            <div className="dq-milestone-grid">
              {data.chests.map((chest) => {
                const ready = chest.unlocked && !chest.claimed;
                return (
                  <button
                    key={chest.milestone}
                    type="button"
                    className={`dq-chest-card ${chest.claimed ? 'dq-chest-card--claimed' : ready ? 'dq-chest-card--ready' : ''}`}
                    disabled={!ready || Boolean(busyKey)}
                    onClick={() => void handleClaimChest(chest)}
                    aria-label={`${chest.name} (${chest.milestone} điểm)`}
                    style={{
                      cursor: ready ? 'pointer' : 'default',
                      background: chest.claimed
                        ? '#ecfdf5'
                        : ready
                          ? 'linear-gradient(180deg, #fffbeb 0%, #fde68a 100%)'
                          : 'var(--surface)',
                      border: chest.claimed
                        ? '1.5px solid #34d399'
                        : ready
                          ? '2px solid #d97706'
                          : '1.5px solid var(--line)',
                    }}
                  >
                    <div style={{ fontSize: 26, lineHeight: 1.1 }}>{chest.claimed ? '✅' : chest.icon}</div>
                    <div className="tabular" style={{ fontWeight: 800, fontSize: 12.5, color: 'var(--ink)' }}>
                      Mốc {chest.milestone}đ
                    </div>
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--ink-2)' }}>{chest.name}</div>
                    <div className="tabular" style={{ fontSize: 11, color: '#9a5b00', fontWeight: 700 }}>
                      +{num(chest.coin)} Xu · +{chest.fame} ★
                    </div>
                    {chest.grantsStreakDay ? (
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 800,
                          color: '#c2410c',
                          background: '#ffedd5',
                          padding: '2px 7px',
                          borderRadius: 999,
                        }}
                      >
                        +1 Ngày Chuỗi
                      </span>
                    ) : null}
                    {chest.rareDrop ? (
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 700,
                          color: '#7e22ce',
                          background: '#f3e8ff',
                          padding: '2px 7px',
                          borderRadius: 999,
                        }}
                      >
                        15% Mèo Thần Tài
                      </span>
                    ) : null}
                    <div
                      className="tabular"
                      style={{
                        marginTop: 2,
                        fontSize: 11.5,
                        fontWeight: 800,
                        color: chest.claimed ? '#15803d' : ready ? '#9a5b00' : 'var(--muted)',
                      }}
                    >
                      {chest.claimed
                        ? chest.bonusItemId
                          ? 'Đã mở (Trúng Mèo Vàng!)'
                          : 'Đã mở rương ✓'
                        : ready
                          ? busyKey === `chest:${chest.milestone}`
                            ? 'Đang mở…'
                            : 'Bấm mở ngay!'
                          : `Thiếu ${Math.max(0, chest.milestone - data.totalPoints)}đ`}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. SIX DAILY QUEST CARDS */}
          <section aria-label="Danh sách 6 nhiệm vụ hàng ngày">
            <div className="dq-quest-grid">
              {data.quests.map((q) => {
                const qPct = q.target > 0 ? Math.min(100, (q.progress / q.target) * 100) : 0;
                const canClaim = q.completed && !q.claimed;
                return (
                  <article
                    key={q.id}
                    className={`dq-quest-card ${canClaim ? 'dq-quest-card--claimable' : q.claimed ? 'dq-quest-card--claimed' : ''}`}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                      <div
                        aria-hidden
                        style={{
                          width: 42,
                          height: 42,
                          borderRadius: 12,
                          background: 'var(--surface-3, #efe6d5)',
                          display: 'grid',
                          placeItems: 'center',
                          fontSize: 22,
                          flexShrink: 0,
                        }}
                      >
                        {q.icon}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                          }}
                        >
                          <h3 style={{ fontSize: 14.5, fontWeight: 800 }}>{q.title}</h3>
                          <span
                            style={{
                              fontSize: 11.5,
                              fontWeight: 800,
                              color: '#52428d',
                              background: '#eeebf8',
                              padding: '2px 8px',
                              borderRadius: 999,
                              flexShrink: 0,
                            }}
                          >
                            +{q.points} Điểm
                          </span>
                        </div>
                        <p className="muted" style={{ fontSize: 12.5, marginTop: 3 }}>
                          {q.description}
                        </p>
                      </div>
                    </div>

                    <div className="stack" style={{ gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div
                          style={{
                            flex: 1,
                            height: 9,
                            borderRadius: 999,
                            background: '#e5dec9',
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              width: `${qPct}%`,
                              height: '100%',
                              borderRadius: 999,
                              background: q.completed ? '#16a34a' : '#5b4b9b',
                              transition: 'width 0.3s ease',
                            }}
                          />
                        </div>
                        <span
                          className="tabular"
                          style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--ink-2)' }}
                        >
                          {q.progress}/{q.target}
                        </span>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 12,
                            fontSize: 12.5,
                            fontWeight: 700,
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <CoinIcon size={14} /> +{q.coin} Xu
                          </span>
                          <span
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#d97706' }}
                          >
                            <Star size={13} /> +{q.fame} Danh tiếng
                          </span>
                        </div>

                        {q.claimed ? (
                          <Button size="sm" variant="secondary" disabled>
                            <Check size={14} /> Đã nhận
                          </Button>
                        ) : canClaim ? (
                          <Button
                            size="sm"
                            variant="reward"
                            loading={busyKey === `quest:${q.id}`}
                            disabled={Boolean(busyKey)}
                            onClick={() => void handleClaimQuest(q)}
                          >
                            <Sparkles size={14} /> Nhận thưởng
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => handleQuickNavigate(q.navTarget)}
                          >
                            <Compass size={14} /> Đi ngay · {q.navLabel}
                          </Button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      ) : null}
    </Modal>
  );
}
