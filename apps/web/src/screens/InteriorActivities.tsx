import type {
  ComgaRoundSpec,
  ComgaSauceId,
  ComgaSauceOption,
  CompanyFixStep,
  CyberDrillSpec,
  CyberTargetSpec,
  DntuClientQuestion,
  InteriorVenueRoom,
} from '@cozy/game-data';
import { useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Crosshair,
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
  const setPanel = useUi((s) => s.setPanel);
  const [openVenue, setOpenVenue] = useState<InteriorVenueRoom | null>(null);

  // Close active interior mini-game automatically if room changes or another global panel opens
  useEffect(() => {
    if (!isInteriorVenue(roomKind) || panel || activity) {
      setOpenVenue(null);
    }
  }, [roomKind, panel, activity]);

  // Allow in-world Phaser interactive stations (e.g. Bếp Xối Mỡ Da Giòn) to launch the venue minigame directly
  useEffect(() => {
    const onOpenActivity = (ev: Event) => {
      const detail = (ev as CustomEvent<{ venue?: string }>).detail;
      const targetVenue = detail?.venue ?? roomKind;
      if (!isInteriorVenue(targetVenue)) return;
      if (targetVenue !== roomKind) return;
      if (panel || activity) return;
      setOpenVenue(targetVenue);
    };
    window.addEventListener('cozy:open-venue-activity', onOpenActivity);
    return () => window.removeEventListener('cozy:open-venue-activity', onOpenActivity);
  }, [roomKind, panel, activity]);

  // Press E shortcut inside the venue (when no other modal/input is open and scene did not consume E) to launch the venue mini-game
  useEffect(() => {
    if (!isInteriorVenue(roomKind) || panel || activity || openVenue) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const handledAt = (window as Window & { __cozySceneHandledE?: number }).__cozySceneHandledE ?? 0;
      if (performance.now() - handledAt < 80) return;
      const el = document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return;
      if (document.querySelector('.backdrop')) return;
      if (e.key === 'e' || e.key === 'E') {
        // In CyberNet, only trigger when not hovering/interacting with a PC station prompt if panel opened
        e.preventDefault();
        play('pop');
        setOpenVenue(roomKind);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [roomKind, panel, activity, openVenue]);

  if (!isInteriorVenue(roomKind) || panel || activity) return null;

  const meta = VENUE_PROMPTS[roomKind];

  return (
    <>
      {!openVenue ? (
        <div
          role="region"
          aria-label="Hoạt động tại điểm đến"
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 18,
            transform: 'translateX(-50%)',
            zIndex: 28,
            width: 'min(640px, calc(100% - 28px))',
            background: 'rgba(255, 253, 250, 0.98)',
            border: '2px solid var(--line-frame, #bba990)',
            borderRadius: 16,
            padding: '10px 14px',
            boxShadow: '0 12px 32px rgba(28, 22, 40, 0.24)',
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
                background: 'var(--gold-soft, #fdf3de)',
                border: '1px solid #f59e0b',
                display: 'grid',
                placeItems: 'center',
                color: '#d97706',
                flexShrink: 0,
              }}
            >
              <Sparkles size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 800, fontSize: 13.5, color: 'var(--ink)' }}>{meta.cta}</div>
              <div className="muted" style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis' }}>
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

interface CyberStartPayload {
  runId: string;
  nonce: string;
  drill: CyberDrillSpec;
  targets: CyberTargetSpec[];
  timeLimitMs: number;
}

interface CyberResultPayload {
  outcome: 'victory' | 'missed' | 'rejected';
  score: number;
  total: number;
  rank: 'S' | 'A' | 'B' | 'C';
  avgReactionMs?: number;
  coin: number;
  fame: number;
  tired?: boolean;
  message: string;
}

function CyberEsportsModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const refreshEconomy = useRefreshEconomy();
  const [sessionData, setSessionData] = useState<CyberStartPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [targetIdx, setTargetIdx] = useState(0);
  const [hits, setHits] = useState<{ id: number; col: number; reactionMs: number }[]>([]);
  const [result, setResult] = useState<CyberResultPayload | null>(null);

  const startedAtRef = useRef<number>(Date.now());
  const targetShownAtRef = useRef<number>(Date.now());
  const activeRunIdRef = useRef<string | null>(null);
  const hitsRef = useRef<{ id: number; col: number; reactionMs: number }[]>([]);

  const startDrill = useCallback(async () => {
    setLoading(true);
    setResult(null);
    setTargetIdx(0);
    setHits([]);
    hitsRef.current = [];
    try {
      const data = await api<CyberStartPayload>('/activities/cyber_esports/start', { body: {} });
      const now = Date.now();
      startedAtRef.current = now;
      targetShownAtRef.current = now;
      activeRunIdRef.current = data.runId;
      setSessionData(data);
    } catch (err) {
      toastError(err, 'Không thể khởi động bài tập Esports');
      onClose();
    } finally {
      setLoading(false);
    }
  }, [onClose]);

  useEffect(() => {
    void startDrill();
    return () => {
      if (activeRunIdRef.current) {
        void api('/activities/cancel', { body: { runId: activeRunIdRef.current } }).catch(() => undefined);
      }
    };
  }, [startDrill]);

  const submitDrill = useCallback(
    async (finalHits: { id: number; col: number; reactionMs: number }[]) => {
      if (!sessionData || submitting) return;
      setSubmitting(true);
      try {
        await ensureMinimumHumanElapsed(startedAtRef.current, 2150);
        const res = await api<CyberResultPayload>('/activities/cyber_esports/complete', {
          body: {
            runId: sessionData.runId,
            nonce: sessionData.nonce,
            hits: finalHits,
          },
        });
        activeRunIdRef.current = null;
        setResult(res);
        if (res.outcome === 'victory') {
          play('cyber_victory');
          notifyVenueReward(res.coin, res.fame, `${sessionData.drill.title} (Hạng ${res.rank})`, res.tired);
          refreshEconomy();
          void qc.invalidateQueries({ queryKey: ['daily-hub'] });
          void qc.invalidateQueries({ queryKey: qk.activities });
        } else {
          play('error');
        }
      } catch (err) {
        toastError(err, 'Không thể gửi kết quả Esports');
      } finally {
        setSubmitting(false);
      }
    },
    [qc, refreshEconomy, sessionData, submitting],
  );

  const advanceOrFinish = useCallback(
    (nextHits: { id: number; col: number; reactionMs: number }[], curIdx: number) => {
      if (!sessionData) return;
      if (curIdx + 1 >= sessionData.targets.length) {
        void submitDrill(nextHits);
      } else {
        targetShownAtRef.current = Date.now();
        setTargetIdx(curIdx + 1);
      }
    },
    [sessionData, submitDrill],
  );

  // Per-target timeout window
  useEffect(() => {
    if (!sessionData || loading || submitting || result) return;
    if (targetIdx >= sessionData.targets.length) return;
    const timer = window.setTimeout(() => {
      play('error');
      advanceOrFinish(hitsRef.current, targetIdx);
    }, sessionData.drill.windowMs);
    return () => window.clearTimeout(timer);
  }, [advanceOrFinish, loading, result, sessionData, submitting, targetIdx]);

  const fireColumn = useCallback(
    (col: number, clickedRow?: number) => {
      if (!sessionData || loading || submitting || result) return;
      const active = sessionData.targets[targetIdx];
      if (!active) return;
      const reactionMs = Math.max(95, Date.now() - targetShownAtRef.current);
      const isHit = active.col === col && (clickedRow === undefined || active.row === clickedRow);
      if (isHit) {
        play('cyber_headshot');
        const updated = [...hitsRef.current, { id: active.id, col: active.col, reactionMs }];
        hitsRef.current = updated;
        setHits(updated);
        advanceOrFinish(updated, targetIdx);
      } else {
        play('cyber_shot');
        advanceOrFinish(hitsRef.current, targetIdx);
      }
    },
    [advanceOrFinish, loading, result, sessionData, submitting, targetIdx],
  );

  // Keyboard support: 1-4 shoots lane 1-4; Enter restarts on result
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (loading || submitting || e.repeat) return;
      if (result) {
        if (e.key === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          void startDrill();
        }
        return;
      }
      if (['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        fireColumn(Number(e.key) - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fireColumn, loading, result, startDrill, submitting]);

  const activeTarget = sessionData?.targets[targetIdx] ?? null;

  return (
    <Modal
      title={VENUE_PROMPTS.cybernet.modalTitle}
      description={VENUE_PROMPTS.cybernet.modalSubtitle}
      onClose={onClose}
      width={680}
    >
      {loading ? <p role="status">Đang khởi động màn hình ROG 280Hz…</p> : null}

      {!loading && sessionData && !result ? (
        <div
          style={{
            background: 'radial-gradient(circle at 50% 35%, #0f172a 0%, #020617 100%)',
            border: '3px solid #38bdf8',
            borderRadius: 16,
            padding: 16,
            color: '#f8fafc',
            boxShadow: '0 0 28px rgba(56, 189, 248, 0.25)',
          }}
        >
          {/* Monitor Header */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 12,
              fontSize: 12.5,
              borderBottom: '1px solid #1e293b',
              paddingBottom: 8,
            }}
          >
            <span style={{ color: '#38bdf8', fontWeight: 800 }}>⚡ {sessionData.drill.title}</span>
            <div className="tabular" style={{ display: 'flex', gap: 14, fontWeight: 800 }}>
              <span>
                BIA: {Math.min(targetIdx + 1, sessionData.targets.length)}/{sessionData.targets.length}
              </span>
              <span style={{ color: '#4ade80' }}>TRÚNG: {hits.length}</span>
            </div>
          </div>

          {/* 4x3 Aim Reflex Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
              gap: 10,
              marginBottom: 12,
            }}
          >
            {Array.from({ length: 12 }, (_, cellIdx) => {
              const col = cellIdx % 4;
              const row = Math.floor(cellIdx / 4);
              const isTarget = activeTarget?.col === col && activeTarget?.row === row;
              return (
                <button
                  key={cellIdx}
                  type="button"
                  disabled={submitting}
                  onClick={() => fireColumn(col, row)}
                  aria-label={isTarget ? `Bia mục tiêu cột ${col + 1}` : `Ô trống cột ${col + 1}`}
                  style={{
                    height: 82,
                    borderRadius: 12,
                    cursor: 'crosshair',
                    border: isTarget ? '2px solid #f43f5e' : '1px solid rgba(56, 189, 248, 0.22)',
                    background: isTarget
                      ? 'radial-gradient(circle, rgba(244,63,94,0.42) 0%, rgba(15,23,42,0.9) 75%)'
                      : 'rgba(15, 23, 42, 0.65)',
                    boxShadow: isTarget ? '0 0 22px rgba(244, 63, 94, 0.65)' : 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    color: '#fff',
                    transition: 'transform 0.08s ease',
                  }}
                >
                  {isTarget ? (
                    <>
                      <Crosshair size={28} color="#fb7185" />
                      <span style={{ fontSize: 10.5, fontWeight: 900, color: '#fda4af' }}>
                        PHÍM {col + 1} · BẮN!
                      </span>
                    </>
                  ) : (
                    <span style={{ fontSize: 11, color: '#475569', fontWeight: 700 }}>Cột {col + 1}</span>
                  )}
                </button>
              );
            })}
          </div>

          <p style={{ fontSize: 12, color: '#94a3b8', textAlign: 'center' }}>{sessionData.drill.coachLine}</p>
        </div>
      ) : null}

      {result ? (
        <div className="stack" style={{ gap: 14, textAlign: 'center', padding: '8px 0' }}>
          <div
            style={{
              display: 'inline-grid',
              placeItems: 'center',
              width: 64,
              height: 64,
              margin: '0 auto',
              borderRadius: '50%',
              fontSize: 28,
              fontWeight: 900,
              color: '#fff',
              background:
                result.rank === 'S'
                  ? 'linear-gradient(135deg, #f59e0b, #ec4899)'
                  : result.outcome === 'victory'
                    ? 'linear-gradient(135deg, #0284c7, #6366f1)'
                    : '#64748b',
            }}
          >
            {result.rank}
          </div>
          <h3>
            Hạ gục {result.score}/{result.total} mục tiêu · Hạng {result.rank}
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
          <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
            <Button variant="ghost" onClick={onClose}>
              Rời máy tập (Esc)
            </Button>
            <Button variant="reward" onClick={() => void startDrill()}>
              <RotateCcw size={15} /> Bắn ván mới (Enter)
            </Button>
          </div>
        </div>
      ) : null}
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
      {loading ? <p role="status">Đang tải nhật ký cảnh báo Server Rack…</p> : null}

      {!loading && sessionData && !result ? (
        <div className="stack" style={{ gap: 14 }}>
          {/* Incident Alert Card */}
          <div
            style={{
              background: '#0f172a',
              color: '#f8fafc',
              borderRadius: 14,
              padding: '14px 16px',
              border: '1.5px solid #ef4444',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  background: '#dc2626',
                  color: '#fff',
                  padding: '2px 8px',
                  borderRadius: 999,
                }}
              >
                🚨 {sessionData.incident.severity}
              </span>
              <span style={{ fontSize: 12, color: '#94a3b8' }}>Báo bởi: {sessionData.incident.reporter}</span>
            </div>
            <h3 style={{ fontSize: 15, marginTop: 8, color: '#fca5a5' }}>{sessionData.incident.title}</h3>
            <p style={{ fontSize: 12.5, color: '#cbd5e1', marginTop: 4 }}>{sessionData.incident.symptom}</p>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 13.5 }}>
              Đã chạy {selectedIds.length}/{sessionData.cards.length} bước khôi phục:
            </strong>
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
                  disabled={chosen || submitting}
                  onClick={() => pickCard(card.id)}
                  style={{
                    textAlign: 'left',
                    padding: '12px 14px',
                    borderRadius: 12,
                    cursor: chosen ? 'default' : 'pointer',
                    background: chosen ? '#ecfdf5' : 'var(--surface, #fffdfa)',
                    border: chosen ? '2px solid #10b981' : '1.5px solid var(--line-2, #d3c6af)',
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
                        color: '#4338ca',
                      }}
                    >
                      <Terminal size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />[{idx + 1}]{' '}
                      {card.command}
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--ink)', marginTop: 2 }}>{card.label}</div>
                  </div>
                  {chosen ? (
                    <span
                      style={{
                        background: '#10b981',
                        color: '#fff',
                        fontWeight: 800,
                        fontSize: 12,
                        padding: '4px 10px',
                        borderRadius: 999,
                        flexShrink: 0,
                      }}
                    >
                      Bước #{orderPos + 1} ✓
                    </span>
                  ) : (
                    <kbd style={{ fontSize: 12, padding: '3px 8px', borderRadius: 6, background: '#efe6d5' }}>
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
                background: 'var(--surface-2, #faf4eb)',
                borderRadius: 12,
                padding: '10px 14px',
                fontSize: 12.5,
              }}
            >
              <strong>Thứ tự chuẩn của Runbook VietProDev:</strong>
              <ol style={{ margin: '6px 0 0', paddingLeft: 20 }}>
                {result.expectedSteps.map((s) => (
                  <li key={s.id}>
                    <code>{s.command}</code> — {s.label}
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
