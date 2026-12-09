import type {
  ComgaRoundSpec,
  ComgaSauceId,
  ComgaSauceOption,
  CompanyFixStep,
  DntuClientQuestion,
  InteriorVenueRoom,
} from '@cozy/game-data';
import { useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Flame,
  GraduationCap,
  RotateCcw,
  Sparkles,
  Star,
  Terminal,
  Utensils,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, num } from '../lib/api';
import { qk, useRefreshEconomy } from '../lib/queries';
import { play } from '../lib/sound';
import { useUi } from '../lib/store';
import { Button, CoinIcon, Modal, toastError } from '../ui/primitives';
import { AimLabReflexGame } from './panels/cybernet/AimLabReflexGame';
import './panels/cybernet/cybernet.css';

const VENUE_PROMPTS: Record<
  InteriorVenueRoom,
  {
    cta: string;
    subtitle: string;
    modalTitle: string;
    modalSubtitle: string;
  }
> = {
  comga: {
    cta: '🍗 Vào Bếp Xối Mỡ Da Giòn',
    subtitle: 'Canh chuẩn 3 nhịp dầu sôi 180°C giúp Anh Sáu nhận ngay 36–60 Xu & Danh tiếng!',
    modalTitle: '🍗 Bếp Lửa Cơm Gà Xối Mỡ 68 Biên Hòa',
    modalSubtitle: 'Nhấn Space hoặc nút Xối Mỡ đúng vùng nhiệt vàng giòn 3 lần rồi chọn nước chấm!',
  },
  cybernet: {
    cta: '🎮 Luyện Phản Xạ Esports HNT',
    subtitle: 'Thử tài vẩy tâm 10 bia phản xạ trên màn 280Hz nhận ngay 40–65 Xu!',
    modalTitle: '🎮 Đấu Trường Phản Xạ Esports HNT 280Hz',
    modalSubtitle: 'Click mục tiêu hoặc nhấn phím 1–4 theo cột bia để hạ gọn 10 mục tiêu!',
  },
  company: {
    cta: '🛠️ Cứu Server Sprint Khẩn Cấp',
    subtitle: 'Chạy đúng thứ tự 4 lệnh khôi phục Production cùng anh em VietProDev nhận 42–65 Xu!',
    modalTitle: '🛠️ Trực Chiến Cứu Server VietProDev',
    modalSubtitle:
      'Đọc triệu chứng sự cố rồi bấm (hoặc nhấn phím 1–4) chạy đúng 4 lệnh khôi phục theo thứ tự!',
  },
  university: {
    cta: '🎓 Vấn Đáp Học Bổng DNTU',
    subtitle: 'Trả lời 3 câu đố vui Biên Hòa – Giao thông – Công nghệ nhận Học Bổng tới 70 Xu!',
    modalTitle: '🎓 Hội Trường Vấn Đáp Học Bổng DNTU',
    modalSubtitle: 'Chọn đáp án bằng chuột hoặc phím 1–4. Trả lời đúng càng nhiều, học bổng càng cao!',
  },
};

function isInteriorVenue(kind: string): kind is InteriorVenueRoom {
  return kind === 'comga' || kind === 'cybernet' || kind === 'company' || kind === 'university';
}

function notifyVenueReward(coin: number, fame: number, title: string, tired?: boolean) {
  if (coin <= 0 && fame <= 0) return;
  useUi.getState().toast({
    kind: 'reward',
    title,
    body: `+${num(coin)} Xu${fame ? ` · +${fame} Danh tiếng` : ''}${
      tired ? ' · Đã chạm giới hạn mềm hôm nay' : ''
    }`,
  });
}

async function ensureMinimumHumanElapsed(startedAtMs: number, minMs: number): Promise<void> {
  const elapsed = Date.now() - startedAtMs;
  if (elapsed < minMs) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, minMs - elapsed));
  }
}

/**
 * Smart floating action prompt + interactive mini-game modal that automatically activates
 * when the player is inside `comga`, `cybernet`, `company`, or `university` with no other modal open.
 */
export function InteriorVenueHud() {
  const roomKind = useUi((s) => s.room.kind);
  const panel = useUi((s) => s.panel);
  const activity = useUi((s) => s.activity);
  const activeDialogue = useUi((s) => s.activeDialogue);
  const setPanel = useUi((s) => s.setPanel);
  const [openVenue, setOpenVenue] = useState<InteriorVenueRoom | null>(null);

  // Close active interior mini-game automatically if room changes or another global panel opens
  useEffect(() => {
    if (!isInteriorVenue(roomKind) || panel || activity || activeDialogue) {
      setOpenVenue(null);
    }
  }, [roomKind, panel, activity, activeDialogue]);

  // Allow in-world Phaser interactive stations (e.g. Bếp Xối Mỡ Da Giòn) to launch the venue minigame directly
  useEffect(() => {
    const onOpenActivity = (ev: Event) => {
      const detail = (ev as CustomEvent<{ venue?: string }>).detail;
      const targetVenue = detail?.venue ?? roomKind;
      if (!isInteriorVenue(targetVenue)) return;
      if (targetVenue !== roomKind) return;
      if (panel || activity || useUi.getState().activeDialogue) return;
      setOpenVenue(targetVenue);
    };
    window.addEventListener('cozy:open-venue-activity', onOpenActivity);
    return () => window.removeEventListener('cozy:open-venue-activity', onOpenActivity);
  }, [roomKind, panel, activity]);

  // Press E shortcut inside the venue (when no other modal/input is open and scene did not consume E) to launch the venue mini-game
  useEffect(() => {
    if (!isInteriorVenue(roomKind) || panel || activity || openVenue || activeDialogue) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const handledAt = (window as Window & { __cozySceneHandledE?: number }).__cozySceneHandledE ?? 0;
      if (performance.now() - handledAt < 80) return;
      const el = document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return;
      if (document.querySelector('.backdrop') || useUi.getState().activeDialogue) return;
      if (e.key === 'e' || e.key === 'E') {
        // In CyberNet, only trigger when not hovering/interacting with a PC station prompt if panel opened
        e.preventDefault();
        play('pop');
        setOpenVenue(roomKind);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [roomKind, panel, activity, openVenue, activeDialogue]);

  if (!isInteriorVenue(roomKind) || panel || activity || activeDialogue) return null;

  const meta = VENUE_PROMPTS[roomKind];
  const isCyber = roomKind === 'cybernet';
  const isCompany = roomKind === 'company';

  return (
    <>
      {!openVenue ? (
        <div
          role="region"
          aria-label="Hoạt động tại điểm đến"
          className={isCyber ? 'cn-venue-hud' : undefined}
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 18,
            transform: 'translateX(-50%)',
            zIndex: 28,
            width: 'min(640px, calc(100% - 28px))',
            background: isCompany
              ? 'linear-gradient(135deg, rgba(11, 27, 23, 0.96) 0%, rgba(19, 42, 36, 0.97) 100%)'
              : 'rgba(255, 253, 250, 0.98)',
            border: isCompany
              ? '1.5px solid rgba(201, 159, 77, 0.78)'
              : '2px solid var(--line-frame, #bba990)',
            borderRadius: 16,
            padding: '10px 14px',
            boxShadow: isCompany
              ? '0 14px 36px rgba(5, 16, 13, 0.44), inset 0 1px 0 rgba(110, 231, 183, 0.16)'
              : '0 12px 32px rgba(28, 22, 40, 0.24)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: '1 1 260px', minWidth: 0 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 11,
                background: isCyber
                  ? 'rgba(34, 211, 238, 0.14)'
                  : isCompany
                    ? 'rgba(16, 185, 129, 0.16)'
                    : 'var(--gold-soft, #fdf3de)',
                border: isCyber
                  ? '1px solid #22d3ee'
                  : isCompany
                    ? '1px solid rgba(52, 211, 153, 0.65)'
                    : '1px solid #f59e0b',
                display: 'grid',
                placeItems: 'center',
                color: isCyber ? '#22d3ee' : isCompany ? '#34d399' : '#d97706',
                flexShrink: 0,
              }}
            >
              {isCompany ? <Terminal size={18} /> : <Sparkles size={18} />}
            </div>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontWeight: 800,
                  fontSize: 13.5,
                  color: isCyber ? '#f8fafc' : isCompany ? '#ecfdf5' : 'var(--ink)',
                }}
              >
                {meta.cta}
              </div>
              <div
                className={isCyber || isCompany ? undefined : 'muted'}
                style={{
                  fontSize: 12,
                  color: isCyber ? '#94a3b8' : isCompany ? '#a7f3d0' : undefined,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {meta.subtitle}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            {roomKind === 'comga' ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  play('click');
                  setPanel('kitchen');
                }}
              >
                <Utensils size={14} /> Bếp Nông Sản
              </Button>
            ) : null}
            {roomKind === 'cybernet' ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  play('click');
                  setPanel('cybernet');
                }}
              >
                💻 Mở Máy VIP
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="reward"
              onClick={() => {
                play('pop');
                setOpenVenue(roomKind);
              }}
            >
              {meta.cta} <kbd style={{ marginLeft: 4, opacity: 0.9 }}>E</kbd>
            </Button>
          </div>
        </div>
      ) : null}

      {openVenue === 'comga' ? <ComgaFryerModal onClose={() => setOpenVenue(null)} /> : null}
      {openVenue === 'cybernet' ? <CyberEsportsModal onClose={() => setOpenVenue(null)} /> : null}
      {openVenue === 'company' ? <CompanyBugfixModal onClose={() => setOpenVenue(null)} /> : null}
      {openVenue === 'university' ? <DntuScholarModal onClose={() => setOpenVenue(null)} /> : null}
    </>
  );
}

// ============================================================================
// 1. CƠM GÀ XỐI MỠ 68 BIÊN HÒA — SIZZLING OIL TEMPERATURE GAUGE MINIGAME
// ============================================================================

interface ComgaStartPayload {
  runId: string;
  nonce: string;
  order: {
    id: string;
    dishName: string;
    customer: string;
    customerQuote: string;
    targetTempC: number;
    preferredSauce: ComgaSauceId;
  };
  sauces: ComgaSauceOption[];
  rounds: ComgaRoundSpec[];
  timeLimitMs: number;
}

interface ComgaResultPayload {
  outcome: 'crispy' | 'underdone' | 'too_fast';
  goldenHits: number;
  sauceMatched: boolean;
  coin: number;
  fame: number;
  tired?: boolean;
  message: string;
}

function ComgaFryerModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const refreshEconomy = useRefreshEconomy();
  const [sessionData, setSessionData] = useState<ComgaStartPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [hits, setHits] = useState<number[]>([]);
  const [lastFeedback, setLastFeedback] = useState<string>('');
  const [result, setResult] = useState<ComgaResultPayload | null>(null);

  const startedAtRef = useRef<number>(Date.now());
  const needleRef = useRef<number>(0.15);
  const needleElRef = useRef<HTMLDivElement>(null);
  const tempElRef = useRef<HTMLElement>(null);
  const activeRunIdRef = useRef<string | null>(null);

  const startNewOrder = useCallback(async () => {
    setLoading(true);
    setResult(null);
    setHits([]);
    setLastFeedback('');
    try {
      const data = await api<ComgaStartPayload>('/activities/comga_fryer/start', { body: {} });
      startedAtRef.current = Date.now();
      activeRunIdRef.current = data.runId;
      setSessionData(data);
    } catch (err) {
      toastError(err, 'Chưa thể vào bếp xối mỡ');
      onClose();
    } finally {
      setLoading(false);
    }
  }, [onClose]);

  useEffect(() => {
    void startNewOrder();
    return () => {
      if (activeRunIdRef.current) {
        void api('/activities/cancel', { body: { runId: activeRunIdRef.current } }).catch(() => undefined);
      }
    };
  }, [startNewOrder]);

  const roundIndex = hits.length;
  const activeRound =
    sessionData && roundIndex < sessionData.rounds.length ? sessionData.rounds[roundIndex] : null;

  // Smooth oscillating oil thermometer needle (direct DOM updates, zero 60Hz React re-renders)
  useEffect(() => {
    if (!activeRound || result || submitting) return;
    let raf = 0;
    const t0 = performance.now();
    const loop = (now: number) => {
      const sec = (now - t0) / 1000;
      const pos = 0.5 + 0.46 * Math.sin(sec * activeRound.sweepSpeedHz * Math.PI * 2);
      needleRef.current = pos;
      if (needleElRef.current) {
        needleElRef.current.style.left = `calc(${pos * 100}% - 4px)`;
      }
      if (tempElRef.current) {
        tempElRef.current.textContent = `${Math.round(130 + pos * 90)}°C`;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [activeRound, result, submitting]);

  const splashOil = useCallback(() => {
    if (!sessionData || !activeRound || submitting || result) return;
    const pos = Math.max(0, Math.min(1, Math.round(needleRef.current * 1000) / 1000));
    const inZone = Math.abs(pos - activeRound.sweetSpotCenter) <= activeRound.sweetSpotWidth / 2 + 0.02;
    play(inZone ? 'coin' : 'splash');
    setLastFeedback(
      inZone
        ? `🔥 Lượt ${roundIndex + 1}: Xèo xèo! Dầu chuẩn 180°C, da gà phồng vàng rụm!`
        : `💨 Lượt ${roundIndex + 1}: Hơi lệch nhịp nhiệt một chút, cố canh lượt tiếp nhé!`,
    );
    setHits((prev) => [...prev, pos]);
  }, [activeRound, result, roundIndex, sessionData, submitting]);

  const finishWithSauce = useCallback(
    async (chosenSauce: ComgaSauceId) => {
      if (!sessionData || hits.length < sessionData.rounds.length || submitting || result) return;
      setSubmitting(true);
      try {
        await ensureMinimumHumanElapsed(startedAtRef.current, 2350);
        const res = await api<ComgaResultPayload>('/activities/comga_fryer/complete', {
          body: {
            runId: sessionData.runId,
            nonce: sessionData.nonce,
            hitPositions: hits,
            chosenSauce,
          },
        });
        activeRunIdRef.current = null;
        setResult(res);
        if (res.outcome === 'crispy') {
          play('cyber_victory');
          notifyVenueReward(res.coin, res.fame, sessionData.order.dishName, res.tired);
          refreshEconomy();
          void qc.invalidateQueries({ queryKey: ['daily-hub'] });
          void qc.invalidateQueries({ queryKey: qk.activities });
        } else {
          play('error');
        }
      } catch (err) {
        toastError(err, 'Không thể hoàn tất mẻ gà');
      } finally {
        setSubmitting(false);
      }
    },
    [hits, qc, refreshEconomy, result, sessionData, submitting],
  );

  // Keyboard support: Space splashes oil; 1/2 picks sauce; Enter starts next dish on result
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (loading || submitting || e.repeat) return;
      if (result) {
        if (e.key === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          void startNewOrder();
        }
        return;
      }
      if (!sessionData) return;
      if (hits.length < sessionData.rounds.length) {
        if (e.code === 'Space' || e.key === ' ') {
          e.preventDefault();
          splashOil();
        }
      } else {
        if (e.key === '1' && sessionData.sauces[0]) {
          e.preventDefault();
          void finishWithSauce(sessionData.sauces[0].id);
        } else if (e.key === '2' && sessionData.sauces[1]) {
          e.preventDefault();
          void finishWithSauce(sessionData.sauces[1].id);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finishWithSauce, hits.length, loading, result, sessionData, splashOil, startNewOrder, submitting]);

  const meta = VENUE_PROMPTS.comga;

  return (
    <Modal title={meta.modalTitle} description={meta.modalSubtitle} onClose={onClose} width={620}>
      {loading ? <p role="status">Đang bắc chảo dầu nóng 68 Biên Hòa…</p> : null}

      {!loading && sessionData && !result ? (
        <div className="stack" style={{ gap: 16 }}>
          {/* Customer Order Ticket */}
          <div
            style={{
              background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)',
              border: '1.5px solid #f59e0b',
              borderRadius: 14,
              padding: '12px 16px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <strong style={{ fontSize: 15, color: '#78350f' }}>🍱 {sessionData.order.dishName}</strong>
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 800,
                  background: '#ea580c',
                  color: '#fff',
                  padding: '2px 9px',
                  borderRadius: 999,
                }}
              >
                Nhiệt chuẩn {sessionData.order.targetTempC}°C
              </span>
            </div>
            <p style={{ fontSize: 13, color: '#92400e', marginTop: 4 }}>
              <strong>{sessionData.order.customer}:</strong> “{sessionData.order.customerQuote}”
            </p>
          </div>

          {/* Step 1: 3 Oil Splash Timing Rounds */}
          {activeRound ? (
            <div
              style={{
                background: '#1c1917',
                color: '#fafaf9',
                borderRadius: 16,
                padding: '18px 18px',
                border: '2px solid #d97706',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                <span style={{ fontWeight: 800, color: '#fbbf24' }}>
                  🔥 Lượt Xối Mỡ {roundIndex + 1} / {sessionData.rounds.length}
                </span>
                <span style={{ fontSize: 12.5, color: '#d6d3d1' }}>
                  Nhiệt độ chảo: <strong ref={tempElRef}>{Math.round(130 + needleRef.current * 90)}°C</strong>
                </span>
              </div>

              {/* Oil Temperature Gauge Track */}
              <div
                style={{
                  position: 'relative',
                  height: 36,
                  borderRadius: 999,
                  background: 'linear-gradient(90deg, #38bdf8 0%, #4ade80 30%, #f59e0b 65%, #ef4444 100%)',
                  padding: 3,
                  overflow: 'hidden',
                  boxShadow: 'inset 0 2px 8px rgba(0,0,0,0.65)',
                }}
              >
                {/* Golden Crispy Sweet Spot */}
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: `${(activeRound.sweetSpotCenter - activeRound.sweetSpotWidth / 2) * 100}%`,
                    width: `${activeRound.sweetSpotWidth * 100}%`,
                    background: 'rgba(254, 240, 138, 0.92)',
                    borderLeft: '3px solid #ffffff',
                    borderRight: '3px solid #ffffff',
                    boxShadow: '0 0 18px rgba(250, 204, 21, 0.95)',
                    display: 'grid',
                    placeItems: 'center',
                    color: '#78350f',
                    fontSize: 11,
                    fontWeight: 900,
                  }}
                >
                  GIÒN RỤM
                </div>

                {/* Sweeping Needle */}
                <div
                  ref={needleElRef}
                  style={{
                    position: 'absolute',
                    top: -2,
                    bottom: -2,
                    left: `calc(${needleRef.current * 100}% - 4px)`,
                    width: 8,
                    borderRadius: 4,
                    background: '#ffffff',
                    border: '2px solid #0f172a',
                    boxShadow: '0 0 10px #ffffff',
                  }}
                />
              </div>

              {lastFeedback ? (
                <p style={{ marginTop: 10, fontSize: 12.5, color: '#fde68a', fontWeight: 600 }}>
                  {lastFeedback}
                </p>
              ) : (
                <p style={{ marginTop: 10, fontSize: 12.5, color: '#a8a29e' }}>
                  Canh kim trắng lướt vào vùng <strong>GIÒN RỤM</strong> rồi nhấn <strong>Space</strong>!
                </p>
              )}

              <div style={{ marginTop: 14, display: 'flex', justifyContent: 'center' }}>
                <Button variant="reward" size="lg" onClick={splashOil}>
                  <Flame size={18} /> Xối Mỡ Ngay! (Phím Space)
                </Button>
              </div>
            </div>
          ) : (
            /* Step 2: Sauce Selection */
            <div
              style={{
                background: 'var(--surface-2, #faf4eb)',
                border: '1.5px solid #d97706',
                borderRadius: 16,
                padding: 16,
              }}
            >
              <h3 style={{ fontSize: 15, marginBottom: 6 }}>
                🥣 Đã xối đủ 3 lượt dầu vàng! Chọn chén nước chấm khách dặn:
              </h3>
              <p className="muted" style={{ fontSize: 12.5, marginBottom: 12 }}>
                Bấm chuột hoặc nhấn phím <strong>1</strong> / <strong>2</strong> để dọn dĩa cơm nóng hổi ra
                bàn.
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {sessionData.sauces.map((sauce, idx) => (
                  <Button
                    key={sauce.id}
                    variant={sauce.id === sessionData.order.preferredSauce ? 'primary' : 'secondary'}
                    loading={submitting}
                    disabled={submitting}
                    onClick={() => void finishWithSauce(sauce.id)}
                    style={{ height: 'auto', padding: '12px 14px', flexDirection: 'column', gap: 4 }}
                  >
                    <strong>
                      [{idx + 1}] {sauce.label}
                    </strong>
                    <span style={{ fontSize: 11.5, opacity: 0.85, whiteSpace: 'normal' }}>
                      {sauce.shortNote}
                    </span>
                  </Button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : null}

      {result ? (
        <div className="stack" style={{ gap: 14, textAlign: 'center', padding: '8px 0' }}>
          <div style={{ fontSize: 42 }}>{result.outcome === 'crispy' ? '🍗✨' : '🍳'}</div>
          <h3>
            {result.outcome === 'crispy'
              ? `Hoàn hảo! Trúng ${result.goldenHits}/3 nhịp lửa vàng`
              : 'Mẻ gà chưa đạt độ giòn chuẩn'}
          </h3>
          <p className="muted">{result.message}</p>
          {result.coin > 0 ? (
            <div
              style={{ display: 'flex', justifyContent: 'center', gap: 16, fontSize: 18, fontWeight: 800 }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <CoinIcon size={18} /> +{result.coin} Xu
              </span>
              {result.fame > 0 ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#d97706' }}>
                  <Star size={18} /> +{result.fame} Danh tiếng
                </span>
              ) : null}
            </div>
          ) : null}
          <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 6 }}>
            <Button variant="ghost" onClick={onClose}>
              Đóng (Esc)
            </Button>
            <Button variant="reward" onClick={() => void startNewOrder()}>
              <RotateCcw size={15} /> Chiên mẻ tiếp theo (Enter)
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

// ============================================================================
// 2. CYBER GAME HNT TRẢNG DÀI — 10-TARGET ESPORTS REFLEX MONITOR
// ============================================================================

function CyberEsportsModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal
      title={VENUE_PROMPTS.cybernet.modalTitle}
      description={VENUE_PROMPTS.cybernet.modalSubtitle}
      onClose={onClose}
      width={720}
    >
      <AimLabReflexGame onClose={onClose} compact />
    </Modal>
  );
}

// ============================================================================
// 3. CÔNG TY VIETPRODEV — EMERGENCY SERVER SPRINT BUGFIX MINIGAME
// ============================================================================

interface CompanyStartPayload {
  runId: string;
  nonce: string;
  incident: {
    id: string;
    title: string;
    severity: string;
    reporter: string;
    symptom: string;
  };
  cards: CompanyFixStep[];
  timeLimitMs: number;
}

interface CompanyResultPayload {
  outcome: 'resolved' | 'wrong_order' | 'too_fast';
  expectedSteps?: CompanyFixStep[];
  coin: number;
  fame: number;
  tired?: boolean;
  message: string;
}

function CompanyBugfixModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const refreshEconomy = useRefreshEconomy();
  const [sessionData, setSessionData] = useState<CompanyStartPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [result, setResult] = useState<CompanyResultPayload | null>(null);

  const startedAtRef = useRef<number>(Date.now());
  const activeRunIdRef = useRef<string | null>(null);

  const startIncident = useCallback(async () => {
    setLoading(true);
    setResult(null);
    setSelectedIds([]);
    try {
      const data = await api<CompanyStartPayload>('/activities/company_bugfix/start', { body: {} });
      startedAtRef.current = Date.now();
      activeRunIdRef.current = data.runId;
      setSessionData(data);
    } catch (err) {
      toastError(err, 'Không thể mở bảng sự cố VietProDev');
      onClose();
    } finally {
      setLoading(false);
    }
  }, [onClose]);

  useEffect(() => {
    void startIncident();
    return () => {
      if (activeRunIdRef.current) {
        void api('/activities/cancel', { body: { runId: activeRunIdRef.current } }).catch(() => undefined);
      }
    };
  }, [startIncident]);

  const submitFix = useCallback(
    async (stepIds: string[]) => {
      if (!sessionData || submitting) return;
      setSubmitting(true);
      try {
        await ensureMinimumHumanElapsed(startedAtRef.current, 1950);
        const res = await api<CompanyResultPayload>('/activities/company_bugfix/complete', {
          body: {
            runId: sessionData.runId,
            nonce: sessionData.nonce,
            selectedStepIds: stepIds,
          },
        });
        activeRunIdRef.current = null;
        setResult(res);
        if (res.outcome === 'resolved') {
          play('cyber_victory');
          notifyVenueReward(res.coin, res.fame, 'Cứu Server Production Thành Công!', res.tired);
          refreshEconomy();
          void qc.invalidateQueries({ queryKey: ['daily-hub'] });
          void qc.invalidateQueries({ queryKey: qk.activities });
        } else {
          play('error');
        }
      } catch (err) {
        toastError(err, 'Không thể gửi lệnh khôi phục');
      } finally {
        setSubmitting(false);
      }
    },
    [qc, refreshEconomy, sessionData, submitting],
  );

  const pickCard = useCallback(
    (cardId: string) => {
      if (!sessionData || loading || submitting || result) return;
      if (selectedIds.includes(cardId)) return;
      play('click');
      const next = [...selectedIds, cardId];
      setSelectedIds(next);
      if (next.length === sessionData.cards.length) {
        void submitFix(next);
      }
    },
    [loading, result, selectedIds, sessionData, submitFix, submitting],
  );

  // Keyboard support: 1-4 picks card 1-4; Backspace undoes last step; Enter next incident
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (loading || submitting || e.repeat) return;
      if (result) {
        if (e.key === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          void startIncident();
        }
        return;
      }
      if (!sessionData) return;
      if (['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        const card = sessionData.cards[idx];
        if (card) {
          e.preventDefault();
          pickCard(card.id);
        }
      } else if (e.key === 'Backspace' && selectedIds.length > 0) {
        e.preventDefault();
        setSelectedIds((prev) => prev.slice(0, -1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [loading, pickCard, result, selectedIds.length, sessionData, startIncident, submitting]);

  return (
    <Modal
      title={VENUE_PROMPTS.company.modalTitle}
      description={VENUE_PROMPTS.company.modalSubtitle}
      onClose={onClose}
      width={680}
    >
      <style>{`
        @keyframes vpdSevPulse {
          0%, 100% { box-shadow: 0 0 0 0 rgba(244, 63, 94, 0.55), 0 0 12px rgba(225, 29, 72, 0.45); }
          50% { box-shadow: 0 0 0 4px rgba(244, 63, 94, 0), 0 0 18px rgba(244, 63, 94, 0.72); }
        }
        .vpd-sev-pill {
          animation: vpdSevPulse 1.8s ease-in-out infinite;
        }
        .vpd-runbook-btn {
          transition: background 150ms ease, border-color 150ms ease, box-shadow 150ms ease, transform 120ms ease;
        }
        .vpd-runbook-btn:not(:disabled):hover {
          background: linear-gradient(135deg, #102e28 0%, #163d34 100%) !important;
          border-color: #34d399 !important;
          box-shadow: 0 6px 20px rgba(16, 185, 129, 0.22), inset 0 1px 0 rgba(110, 231, 183, 0.16);
          transform: translateY(-1px);
        }
        .vpd-runbook-btn:not(:disabled):focus-visible {
          outline: 2px solid #6ee7b7;
          outline-offset: 2px;
        }
        @media (prefers-reduced-motion: reduce) {
          .vpd-sev-pill { animation: none; }
          .vpd-runbook-btn { transition: none; }
          .vpd-runbook-btn:not(:disabled):hover { transform: none; }
        }
      `}</style>

      {loading ? <p role="status">Đang tải nhật ký cảnh báo Server Rack…</p> : null}

      {!loading && sessionData && !result ? (
        <div className="stack" style={{ gap: 14 }}>
          {/* VietProDev SRE Incident Terminal */}
          <div
            style={{
              background: 'linear-gradient(180deg, #071412 0%, #0b1d19 100%)',
              color: '#ecfdf5',
              borderRadius: 14,
              border: '1.5px solid rgba(244, 63, 94, 0.52)',
              boxShadow: '0 14px 32px rgba(4, 14, 12, 0.34), inset 0 1px 0 rgba(110, 231, 183, 0.1)',
              overflow: 'hidden',
            }}
          >
            {/* macOS-style SRE Terminal Header Bar */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                padding: '8px 14px',
                background: 'rgba(14, 34, 29, 0.95)',
                borderBottom: '1px solid rgba(52, 211, 153, 0.18)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <div
                  style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}
                  aria-hidden="true"
                >
                  <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#ef4444' }} />
                  <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#f59e0b' }} />
                  <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#10b981' }} />
                </div>
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 11.5,
                    fontWeight: 700,
                    color: '#99f6e4',
                    letterSpacing: '0.02em',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  vietprodev-prod-sre-01
                </span>
              </div>
              <span
                className="vpd-sev-pill"
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  background: 'linear-gradient(135deg, #dc2626 0%, #e11d48 100%)',
                  color: '#fff',
                  padding: '3px 10px',
                  borderRadius: 999,
                  letterSpacing: '0.03em',
                  flexShrink: 0,
                }}
              >
                🚨 {sessionData.incident.severity}
              </span>
            </div>

            {/* Incident Log Body */}
            <div style={{ padding: '13px 16px 15px' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  flexWrap: 'wrap',
                  fontSize: 11.5,
                }}
              >
                <span style={{ fontFamily: 'var(--font-mono)', color: '#34d399', fontWeight: 700 }}>
                  $ tail -n 1 /var/log/vietprodev-incident.log
                </span>
                <span style={{ color: '#94a3b8' }}>Báo bởi: {sessionData.incident.reporter}</span>
              </div>
              <h3 style={{ fontSize: 15.5, marginTop: 8, color: '#fda4af', fontWeight: 800 }}>
                {sessionData.incident.title}
              </h3>
              <p
                style={{
                  fontSize: 12.5,
                  color: '#d1fae5',
                  marginTop: 6,
                  paddingLeft: 10,
                  borderLeft: '2px solid rgba(251, 113, 133, 0.55)',
                  lineHeight: 1.5,
                }}
              >
                {sessionData.incident.symptom}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 13.5 }}>
                Đã chạy {selectedIds.length}/{sessionData.cards.length} bước khôi phục:
              </strong>
              <div style={{ display: 'flex', gap: 4 }} aria-hidden="true">
                {sessionData.cards.map((c, i) => (
                  <span
                    key={c.id}
                    style={{
                      width: 18,
                      height: 5,
                      borderRadius: 999,
                      background: i < selectedIds.length ? '#10b981' : 'rgba(15, 36, 31, 0.18)',
                    }}
                  />
                ))}
              </div>
            </div>
            {selectedIds.length > 0 && !submitting ? (
              <Button size="sm" variant="ghost" onClick={() => setSelectedIds([])}>
                Đặt lại thứ tự
              </Button>
            ) : null}
          </div>

          <div style={{ display: 'grid', gap: 10 }}>
            {sessionData.cards.map((card, idx) => {
              const orderPos = selectedIds.indexOf(card.id);
              const chosen = orderPos !== -1;
              return (
                <button
                  key={card.id}
                  type="button"
                  className="vpd-runbook-btn"
                  disabled={chosen || submitting}
                  onClick={() => pickCard(card.id)}
                  style={{
                    textAlign: 'left',
                    padding: '12px 14px',
                    borderRadius: 12,
                    cursor: chosen ? 'default' : 'pointer',
                    background: chosen
                      ? 'linear-gradient(135deg, #064e3b 0%, #065f46 100%)'
                      : 'linear-gradient(135deg, #0a1f1c 0%, #102a25 100%)',
                    border: chosen ? '2px solid #34d399' : '1.5px solid rgba(45, 212, 191, 0.3)',
                    boxShadow: chosen
                      ? '0 6px 18px rgba(16, 185, 129, 0.22), inset 0 1px 0 rgba(167, 243, 208, 0.2)'
                      : '0 4px 12px rgba(4, 15, 13, 0.22)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: 12.5,
                        fontWeight: 700,
                        color: chosen ? '#a7f3d0' : '#5eead4',
                      }}
                    >
                      <Terminal size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />[{idx + 1}]{' '}
                      {card.command}
                    </div>
                    <div style={{ fontSize: 13, color: '#ecfdf5', opacity: 0.92, marginTop: 3 }}>
                      {card.label}
                    </div>
                  </div>
                  {chosen ? (
                    <span
                      style={{
                        background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                        color: '#ecfdf5',
                        fontWeight: 800,
                        fontSize: 12,
                        padding: '4px 10px',
                        borderRadius: 999,
                        border: '1px solid rgba(167, 243, 208, 0.45)',
                        boxShadow: '0 0 12px rgba(16, 185, 129, 0.4)',
                        flexShrink: 0,
                      }}
                    >
                      Bước #{orderPos + 1} ✓
                    </span>
                  ) : (
                    <kbd
                      style={{
                        fontSize: 11.5,
                        fontWeight: 700,
                        padding: '3px 9px',
                        borderRadius: 7,
                        background: 'rgba(15, 39, 34, 0.95)',
                        border: '1px solid rgba(52, 211, 153, 0.38)',
                        color: '#a7f3d0',
                        flexShrink: 0,
                      }}
                    >
                      Phím {idx + 1}
                    </kbd>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {result ? (
        <div className="stack" style={{ gap: 14, padding: '6px 0' }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 40 }}>{result.outcome === 'resolved' ? '🟢🚀' : '🟠🛠️'}</div>
            <h3 style={{ marginTop: 4 }}>
              {result.outcome === 'resolved' ? 'Hệ Thống Đã Xanh Mượt 100%!' : 'Quy Trình Cần Điều Chỉnh Lại'}
            </h3>
            <p className="muted" style={{ marginTop: 4 }}>
              {result.message}
            </p>
          </div>

          {result.expectedSteps && result.expectedSteps.length > 0 ? (
            <div
              style={{
                background: 'linear-gradient(180deg, #081714 0%, #0d221d 100%)',
                border: '1px solid rgba(52, 211, 153, 0.35)',
                color: '#d1fae5',
                borderRadius: 12,
                padding: '12px 15px',
                fontSize: 12.5,
              }}
            >
              <strong style={{ color: '#6ee7b7' }}>Thứ tự chuẩn của Runbook VietProDev:</strong>
              <ol style={{ margin: '7px 0 0', paddingLeft: 20, lineHeight: 1.6 }}>
                {result.expectedSteps.map((s) => (
                  <li key={s.id}>
                    <code style={{ color: '#5eead4', fontFamily: 'var(--font-mono)' }}>{s.command}</code> —{' '}
                    {s.label}
                  </li>
                ))}
              </ol>
            </div>
          ) : null}

          {result.coin > 0 ? (
            <div
              style={{ display: 'flex', justifyContent: 'center', gap: 16, fontSize: 18, fontWeight: 800 }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <CoinIcon size={18} /> +{result.coin} Xu
              </span>
              {result.fame > 0 ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#d97706' }}>
                  <Star size={18} /> +{result.fame} Danh tiếng
                </span>
              ) : null}
            </div>
          ) : null}

          <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
            <Button variant="ghost" onClick={onClose}>
              Đóng (Esc)
            </Button>
            <Button variant="reward" onClick={() => void startIncident()}>
              <RotateCcw size={15} /> Xử lý ca trực tiếp (Enter)
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

// ============================================================================
// 4. ĐẠI HỌC CÔNG NGHỆ ĐỒNG NAI (DNTU) — 3-QUESTION SCHOLARSHIP QUIZ
// ============================================================================

interface DntuStartPayload {
  runId: string;
  nonce: string;
  questions: DntuClientQuestion[];
  timeLimitMs: number;
}

interface DntuReviewItem {
  id: string;
  question: string;
  chosenIndex: number;
  correctIndex: number;
  correct: boolean;
  correctOption: string;
  explanation: string;
}

interface DntuResultPayload {
  outcome: 'graduated' | 'retry' | 'too_fast';
  grade?: string;
  correctCount: number;
  total: number;
  coin: number;
  fame: number;
  tired?: boolean;
  review: DntuReviewItem[];
  message: string;
}

function DntuScholarModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const refreshEconomy = useRefreshEconomy();
  const [sessionData, setSessionData] = useState<DntuStartPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [answers, setAnswers] = useState<number[]>([]);
  const [result, setResult] = useState<DntuResultPayload | null>(null);

  const startedAtRef = useRef<number>(Date.now());
  const activeRunIdRef = useRef<string | null>(null);

  const startQuiz = useCallback(async () => {
    setLoading(true);
    setResult(null);
    setAnswers([]);
    try {
      const data = await api<DntuStartPayload>('/activities/dntu_scholar/start', { body: {} });
      startedAtRef.current = Date.now();
      activeRunIdRef.current = data.runId;
      setSessionData(data);
    } catch (err) {
      toastError(err, 'Không thể bắt đầu buổi vấn đáp DNTU');
      onClose();
    } finally {
      setLoading(false);
    }
  }, [onClose]);

  useEffect(() => {
    void startQuiz();
    return () => {
      if (activeRunIdRef.current) {
        void api('/activities/cancel', { body: { runId: activeRunIdRef.current } }).catch(() => undefined);
      }
    };
  }, [startQuiz]);

  const submitQuiz = useCallback(
    async (finalAnswers: number[]) => {
      if (!sessionData || submitting) return;
      setSubmitting(true);
      try {
        await ensureMinimumHumanElapsed(startedAtRef.current, 2350);
        const res = await api<DntuResultPayload>('/activities/dntu_scholar/complete', {
          body: {
            runId: sessionData.runId,
            nonce: sessionData.nonce,
            answers: finalAnswers,
          },
        });
        activeRunIdRef.current = null;
        setResult(res);
        if (res.outcome === 'graduated') {
          play('cyber_victory');
          notifyVenueReward(res.coin, res.fame, `🎓 ${res.grade ?? 'Học Bổng DNTU'}`, res.tired);
          refreshEconomy();
          void qc.invalidateQueries({ queryKey: ['daily-hub'] });
          void qc.invalidateQueries({ queryKey: qk.activities });
        } else {
          play('pop');
        }
      } catch (err) {
        toastError(err, 'Không thể nộp bài vấn đáp');
      } finally {
        setSubmitting(false);
      }
    },
    [qc, refreshEconomy, sessionData, submitting],
  );

  const chooseOption = useCallback(
    (optIdx: number) => {
      if (!sessionData || loading || submitting || result) return;
      if (answers.length >= sessionData.questions.length) return;
      play('click');
      const next = [...answers, optIdx];
      setAnswers(next);
      if (next.length === sessionData.questions.length) {
        void submitQuiz(next);
      }
    },
    [answers, loading, result, sessionData, submitQuiz, submitting],
  );

  // Keyboard support: 1-4 selects option 1-4; Enter starts next quiz on result
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (loading || submitting || e.repeat) return;
      if (result) {
        if (e.key === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          void startQuiz();
        }
        return;
      }
      if (['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        chooseOption(Number(e.key) - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chooseOption, loading, result, startQuiz, submitting]);

  const currentQuestion = sessionData?.questions[answers.length] ?? null;

  return (
    <Modal
      title={VENUE_PROMPTS.university.modalTitle}
      description={VENUE_PROMPTS.university.modalSubtitle}
      onClose={onClose}
      width={680}
    >
      {loading ? <p role="status">Thầy Tân đang chuẩn bị bộ câu hỏi vấn đáp…</p> : null}

      {!loading && sessionData && currentQuestion && !result ? (
        <div className="stack" style={{ gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                background: '#fee2e2',
                color: '#991b1b',
                fontWeight: 800,
                fontSize: 12,
                padding: '4px 10px',
                borderRadius: 999,
              }}
            >
              <GraduationCap size={14} /> {currentQuestion.topicLabel}
            </span>
            <span style={{ fontWeight: 800, fontSize: 13, color: 'var(--ink-2)' }}>
              Câu hỏi {answers.length + 1} / {sessionData.questions.length}
            </span>
          </div>

          <div
            style={{
              background: 'linear-gradient(180deg, #fffdf9 0%, #fef3c7 100%)',
              border: '1.5px solid #f59e0b',
              borderRadius: 14,
              padding: '16px 18px',
            }}
          >
            <h3 style={{ fontSize: 16, lineHeight: 1.45 }}>{currentQuestion.question}</h3>
          </div>

          <div style={{ display: 'grid', gap: 10 }}>
            {currentQuestion.options.map((opt, idx) => (
              <button
                key={idx}
                type="button"
                disabled={submitting}
                onClick={() => chooseOption(idx)}
                style={{
                  textAlign: 'left',
                  padding: '12px 14px',
                  borderRadius: 12,
                  cursor: 'pointer',
                  background: 'var(--surface, #fffdfa)',
                  border: '1.5px solid var(--line-2, #d3c6af)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  fontSize: 13.5,
                  fontWeight: 600,
                }}
              >
                <kbd
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 8,
                    background: '#eeebf8',
                    color: '#52428d',
                    display: 'grid',
                    placeItems: 'center',
                    fontWeight: 800,
                    flexShrink: 0,
                  }}
                >
                  {idx + 1}
                </kbd>
                <span>{opt}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {submitting && !result ? <p role="status">Thầy Tân đang chấm bài vấn đáp…</p> : null}

      {result ? (
        <div className="stack" style={{ gap: 14 }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 38 }}>{result.correctCount === 3 ? '🎓🏆' : '🎓📘'}</div>
            <h3>
              {result.grade ?? 'Kết quả'} · Đúng {result.correctCount}/{result.total} câu
            </h3>
            <p className="muted" style={{ marginTop: 4 }}>
              {result.message}
            </p>
          </div>

          {result.coin > 0 ? (
            <div
              style={{ display: 'flex', justifyContent: 'center', gap: 16, fontSize: 18, fontWeight: 800 }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <CoinIcon size={18} /> +{result.coin} Xu
              </span>
              {result.fame > 0 ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#d97706' }}>
                  <Star size={18} /> +{result.fame} Danh tiếng
                </span>
              ) : null}
            </div>
          ) : null}

          {result.review.length > 0 ? (
            <div className="stack" style={{ gap: 8 }}>
              {result.review.map((r, i) => (
                <div
                  key={r.id}
                  style={{
                    background: r.correct ? '#ecfdf5' : '#fff7ed',
                    border: r.correct ? '1px solid #6ee7b7' : '1px solid #fdba74',
                    borderRadius: 12,
                    padding: '10px 12px',
                    fontSize: 12.5,
                  }}
                >
                  <div style={{ fontWeight: 700, color: r.correct ? '#065f46' : '#9a3412' }}>
                    <CheckCircle2 size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                    Câu {i + 1}: {r.correct ? 'Chính xác!' : `Đáp án đúng: ${r.correctOption}`}
                  </div>
                  <div className="muted" style={{ marginTop: 3 }}>
                    💡 {r.explanation}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
            <Button variant="ghost" onClick={onClose}>
              Rời hội trường (Esc)
            </Button>
            <Button variant="reward" onClick={() => void startQuiz()}>
              <RotateCcw size={15} /> Vấn đáp bộ đề mới (Enter)
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
