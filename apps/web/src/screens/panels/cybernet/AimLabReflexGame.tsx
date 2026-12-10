import type { CyberDrillSpec, CyberTargetSpec } from '@cozy/game-data';
import { CYBER_DRILLS } from '@cozy/game-data';
import { useQueryClient } from '@tanstack/react-query';
import { Activity, Crosshair, Flame, RotateCcw, Sparkles, Star, Target, Trophy, Zap } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, num } from '../../../lib/api';
import { qk, useRefreshEconomy } from '../../../lib/queries';
import { triggerHaptic } from '../../../lib/device';
import { play } from '../../../lib/sound';
import { useUi } from '../../../lib/store';
import { Button, CoinIcon, toastError } from '../../../ui/primitives';
import { loadCyberPersonalBest, saveCyberPersonalBest } from './types';

interface CyberStartPayload {
  runId: string;
  nonce: string;
  drill: CyberDrillSpec;
  targets: CyberTargetSpec[];
  timeLimitMs: number;
  offlinePractice?: boolean;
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
  offlinePractice?: boolean;
}

interface HitFeedback {
  id: number;
  col: number;
  row: number;
  kind: 'hit' | 'miss' | 'timeout';
  label: string;
}

export interface AimLabReflexGameProps {
  soundEnabled?: boolean;
  onClose?: () => void;
  /** Inside CyberNet PC desktop, allow local practice if server is offline (e.g. fixture preview). */
  allowOfflinePractice?: boolean;
  compact?: boolean;
}

async function ensureMinimumHumanElapsed(startedAtMs: number, minMs: number): Promise<void> {
  const elapsed = Date.now() - startedAtMs;
  if (elapsed < minMs) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, minMs - elapsed));
  }
}

function buildOfflineDrill(): CyberStartPayload {
  const drill = CYBER_DRILLS[Math.floor(Math.random() * CYBER_DRILLS.length)] ?? CYBER_DRILLS[0]!;
  const targets: CyberTargetSpec[] = [];
  let prevCell = -1;
  for (let i = 0; i < drill.targetCount; i++) {
    let cell = Math.floor(Math.random() * (drill.gridCols * drill.gridRows));
    if (cell === prevCell) cell = (cell + 5) % (drill.gridCols * drill.gridRows);
    prevCell = cell;
    const col = cell % drill.gridCols;
    const row = Math.floor(cell / drill.gridCols);
    targets.push({
      id: i,
      col,
      row,
      normX: (col + 0.5) / drill.gridCols,
      normY: (row + 0.5) / drill.gridRows,
    });
  }
  return {
    runId: `local-${Date.now()}`,
    nonce: 'local',
    drill,
    targets,
    timeLimitMs: 28000,
    offlinePractice: true,
  };
}

export function AimLabReflexGame({
  soundEnabled = true,
  onClose,
  allowOfflinePractice = false,
  compact = false,
}: AimLabReflexGameProps) {
  const qc = useQueryClient();
  const refreshEconomy = useRefreshEconomy();
  const [sessionData, setSessionData] = useState<CyberStartPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [targetIdx, setTargetIdx] = useState(0);
  const [hits, setHits] = useState<{ id: number; col: number; reactionMs: number }[]>([]);
  const [attempts, setAttempts] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [windowPct, setWindowPct] = useState(100);
  const [feedback, setFeedback] = useState<HitFeedback | null>(null);
  const [result, setResult] = useState<CyberResultPayload | null>(null);
  const [pb, setPb] = useState(() => loadCyberPersonalBest());

  const startedAtRef = useRef<number>(Date.now());
  const targetShownAtRef = useRef<number>(Date.now());
  const activeRunIdRef = useRef<string | null>(null);
  const hitsRef = useRef<{ id: number; col: number; reactionMs: number }[]>([]);
  const feedbackIdRef = useRef(0);

  const sfx = useCallback(
    (cue: Parameters<typeof play>[0]) => {
      if (soundEnabled) play(cue);
    },
    [soundEnabled],
  );

  const startDrill = useCallback(async () => {
    setLoading(true);
    setResult(null);
    setTargetIdx(0);
    setHits([]);
    setAttempts(0);
    setStreak(0);
    setBestStreak(0);
    setWindowPct(100);
    setFeedback(null);
    hitsRef.current = [];
    try {
      const data = await api<CyberStartPayload>('/activities/cyber_esports/start', { body: {} });
      const now = Date.now();
      startedAtRef.current = now;
      targetShownAtRef.current = now;
      activeRunIdRef.current = data.runId;
      setSessionData(data);
    } catch (err) {
      if (allowOfflinePractice) {
        const fallback = buildOfflineDrill();
        const now = Date.now();
        startedAtRef.current = now;
        targetShownAtRef.current = now;
        activeRunIdRef.current = null;
        setSessionData(fallback);
      } else {
        toastError(err, 'Không thể khởi động bài tập Esports');
        onClose?.();
      }
    } finally {
      setLoading(false);
    }
  }, [allowOfflinePractice, onClose]);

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
        const avgMs =
          finalHits.length > 0
            ? Math.round(finalHits.reduce((sum, h) => sum + h.reactionMs, 0) / finalHits.length)
            : undefined;

        if (sessionData.offlinePractice) {
          const score = finalHits.length;
          const total = sessionData.targets.length;
          const rank: 'S' | 'A' | 'B' | 'C' =
            score >= total ? 'S' : score >= 8 ? 'A' : score >= 5 ? 'B' : 'C';
          const outcome = score >= 5 ? 'victory' : 'missed';
          const localRes: CyberResultPayload = {
            outcome,
            score,
            total,
            rank,
            avgReactionMs: avgMs,
            coin: 0,
            fame: 0,
            offlinePractice: true,
            message:
              outcome === 'victory'
                ? `Chế độ tập luyện 280Hz! Tốc độ phản xạ trung bình ${avgMs ?? 0}ms.`
                : 'Chưa đủ 5 bia mục tiêu — giữ bình tĩnh và vẩy tâm chuẩn hơn nhé!',
          };
          setResult(localRes);
          if (outcome === 'victory') sfx('cyber_victory');
          else sfx('error');
          const nextPb = saveCyberPersonalBest({
            aimBestRank: rank,
            aimBestAvgMs: avgMs ?? undefined,
            aimRunsCompleted: pb.aimRunsCompleted + 1,
          });
          setPb(nextPb);
          return;
        }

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
        const nextPb = saveCyberPersonalBest({
          aimBestRank: res.rank,
          aimBestAvgMs: res.avgReactionMs ?? avgMs,
          aimRunsCompleted: pb.aimRunsCompleted + 1,
        });
        setPb(nextPb);

        if (res.outcome === 'victory') {
          sfx('cyber_victory');
          if (res.coin > 0 || res.fame > 0) {
            useUi.getState().toast({
              kind: 'reward',
              title: `${sessionData.drill.title} (Hạng ${res.rank})`,
              body: `+${num(res.coin)} Xu${res.fame ? ` · +${res.fame} Danh tiếng` : ''}${
                res.tired ? ' · Đã chạm giới hạn mềm hôm nay' : ''
              }`,
            });
          }
          refreshEconomy();
          void qc.invalidateQueries({ queryKey: ['daily-hub'] });
          void qc.invalidateQueries({ queryKey: qk.activities });
        } else {
          sfx('error');
        }
      } catch (err) {
        toastError(err, 'Không thể gửi kết quả Esports');
      } finally {
        setSubmitting(false);
      }
    },
    [pb.aimRunsCompleted, qc, refreshEconomy, sessionData, sfx, submitting],
  );

  const advanceOrFinish = useCallback(
    (nextHits: { id: number; col: number; reactionMs: number }[], curIdx: number) => {
      if (!sessionData) return;
      if (curIdx + 1 >= sessionData.targets.length) {
        void submitDrill(nextHits);
      } else {
        targetShownAtRef.current = Date.now();
        setWindowPct(100);
        setTargetIdx(curIdx + 1);
      }
    },
    [sessionData, submitDrill],
  );

  // Per-target countdown animation & timeout window
  useEffect(() => {
    if (!sessionData || loading || submitting || result) return;
    if (targetIdx >= sessionData.targets.length) return;
    const windowMs = sessionData.drill.windowMs;
    const active = sessionData.targets[targetIdx];

    const rafLoop = () => {
      const elapsed = Date.now() - targetShownAtRef.current;
      const pct = Math.max(0, 100 - (elapsed / windowMs) * 100);
      setWindowPct(pct);
    };
    const interval = window.setInterval(rafLoop, 45);
    const timer = window.setTimeout(() => {
      sfx('error');
      setStreak(0);
      setAttempts((a) => a + 1);
      if (active) {
        feedbackIdRef.current += 1;
        setFeedback({
          id: feedbackIdRef.current,
          col: active.col,
          row: active.row,
          kind: 'timeout',
          label: 'QUÁ GIỜ!',
        });
      }
      advanceOrFinish(hitsRef.current, targetIdx);
    }, windowMs);

    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timer);
    };
  }, [advanceOrFinish, loading, result, sessionData, sfx, submitting, targetIdx]);

  const fireColumn = useCallback(
    (col: number, clickedRow?: number) => {
      if (!sessionData || loading || submitting || result) return;
      const active = sessionData.targets[targetIdx];
      if (!active) return;
      const reactionMs = Math.max(95, Date.now() - targetShownAtRef.current);
      const isHit = active.col === col && (clickedRow === undefined || active.row === clickedRow);
      setAttempts((a) => a + 1);
      feedbackIdRef.current += 1;

      if (isHit) {
        const nextStreak = streak + 1;
        setStreak(nextStreak);
        setBestStreak((b) => Math.max(b, nextStreak));
        sfx(nextStreak >= 5 ? 'cyber_kill_streak' : 'cyber_headshot');
        const speedTag = reactionMs < 240 ? 'THẦN TỐC!' : reactionMs < 420 ? 'CHUẨN!' : 'TRÚNG!';
        setFeedback({
          id: feedbackIdRef.current,
          col: active.col,
          row: active.row,
          kind: 'hit',
          label: `${reactionMs}ms · ${speedTag}`,
        });
        const updated = [...hitsRef.current, { id: active.id, col: active.col, reactionMs }];
        hitsRef.current = updated;
        setHits(updated);
        advanceOrFinish(updated, targetIdx);
      } else {
        setStreak(0);
        sfx('cyber_shot');
        setFeedback({
          id: feedbackIdRef.current,
          col,
          row: clickedRow ?? active.row,
          kind: 'miss',
          label: 'TRƯỢT!',
        });
        advanceOrFinish(hitsRef.current, targetIdx);
      }
    },
    [advanceOrFinish, loading, result, sessionData, sfx, streak, submitting, targetIdx],
  );

  // Keyboard support: 1-4 shoots lane 1-4; Enter/Space restarts on result
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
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
  const avgReaction =
    hits.length > 0 ? Math.round(hits.reduce((sum, h) => sum + h.reactionMs, 0) / hits.length) : null;
  const accuracy = attempts > 0 ? Math.round((hits.length / attempts) * 100) : 100;
  const ringColor = windowPct > 55 ? '#22d3ee' : windowPct > 28 ? '#fbbf24' : '#f43f5e';

  return (
    <div className={`cn-aimlab-root ${compact ? 'is-compact' : ''}`}>
      {/* Top 280Hz Telemetry Bar */}
      <div className="cn-aimlab-topbar">
        <div className="cn-aimlab-brand">
          <span className="cn-aimlab-badge">
            <Zap size={13} /> AIM LAB 280Hz
          </span>
          <span className="cn-aimlab-drill-title">
            {sessionData?.drill.title ?? 'Đang nạp bài tập phản xạ Esports…'}
          </span>
          {sessionData?.offlinePractice ? (
            <span className="cn-pill-muted">Chế Độ Tập Luyện</span>
          ) : (
            <span className="cn-pill-reward">
              <Sparkles size={11} /> Thưởng Xu & Danh Tiếng Thật
            </span>
          )}
        </div>

        <div className="cn-aimlab-telemetry tabular">
          <div className="cn-tele-cell">
            <span className="cn-tele-lbl">BIA</span>
            <strong>
              {sessionData
                ? `${Math.min(targetIdx + 1, sessionData.targets.length)}/${sessionData.targets.length}`
                : '—'}
            </strong>
          </div>
          <div className="cn-tele-cell is-green">
            <span className="cn-tele-lbl">TRÚNG</span>
            <strong>{hits.length}</strong>
          </div>
          <div className="cn-tele-cell is-amber">
            <span className="cn-tele-lbl">CHUỖI</span>
            <strong>
              {streak > 0 ? <Flame size={12} style={{ display: 'inline', verticalAlign: '-2px' }} /> : null}
              {streak}
            </strong>
          </div>
          <div className="cn-tele-cell is-cyan">
            <span className="cn-tele-lbl">PHẢN XẠ</span>
            <strong>{avgReaction !== null ? `${avgReaction}ms` : '—'}</strong>
          </div>
          <div className="cn-tele-cell">
            <span className="cn-tele-lbl">CHÍNH XÁC</span>
            <strong>{accuracy}%</strong>
          </div>
        </div>
      </div>

      {/* Main Arena Stage */}
      <div className="cn-aimlab-stage">
        {loading ? (
          <div className="cn-aimlab-loading" role="status">
            <Activity size={28} className="cn-spin-soft" color="#38bdf8" />
            <p>Đang đồng bộ cảm biến quang học 280Hz với máy chủ HNT…</p>
          </div>
        ) : null}

        {!loading && sessionData && !result ? (
          <>
            {/* Per-target shrinking time rail */}
            <div className="cn-aimlab-timer-track" aria-hidden="true">
              <div
                className="cn-aimlab-timer-fill"
                style={{ width: `${windowPct}%`, backgroundColor: ringColor }}
              />
            </div>

            {/* 4x3 Precision Target Firing Range */}
            <div className="cn-aimlab-grid">
              {Array.from({ length: 12 }, (_, cellIdx) => {
                const col = cellIdx % 4;
                const row = Math.floor(cellIdx / 4);
                const isTarget = activeTarget?.col === col && activeTarget?.row === row;
                const isClutch = isTarget && targetIdx === sessionData.targets.length - 1;
                const cellFeedback =
                  feedback && feedback.col === col && feedback.row === row ? feedback : null;
                const ringDash = 188.5;
                const ringOffset = ringDash * (1 - windowPct / 100);

                return (
                  <button
                    key={cellIdx}
                    type="button"
                    disabled={submitting}
                    onPointerDown={(e) => {
                      if (e.pointerType !== 'touch') return;
                      e.preventDefault();
                      triggerHaptic(10);
                      fireColumn(col, row);
                    }}
                    onClick={() => fireColumn(col, row)}
                    aria-label={isTarget ? `Bia mục tiêu cột ${col + 1}` : `Ô trống cột ${col + 1}`}
                    className={`cn-aim-cell ${isTarget ? 'is-target' : ''} ${isClutch ? 'is-clutch' : ''}`}
                  >
                    <span className="cn-aim-cell-lane">[{col + 1}]</span>

                    {isTarget ? (
                      <div className="cn-aim-orb-wrap">
                        <svg className="cn-aim-ring" viewBox="0 0 68 68" aria-hidden="true">
                          <circle cx="34" cy="34" r="30" className="cn-aim-ring-bg" />
                          <circle
                            cx="34"
                            cy="34"
                            r="30"
                            className="cn-aim-ring-fg"
                            style={{
                              stroke: isClutch ? '#fbbf24' : ringColor,
                              strokeDasharray: ringDash,
                              strokeDashoffset: ringOffset,
                            }}
                          />
                        </svg>
                        <div className={`cn-aim-orb ${isClutch ? 'is-clutch' : ''}`}>
                          <Crosshair size={22} />
                        </div>
                        <span className="cn-aim-shoot-tag">
                          {isClutch ? `CLUTCH · PHÍM ${col + 1}` : `BẮN · PHÍM ${col + 1}`}
                        </span>
                      </div>
                    ) : (
                      <div className="cn-aim-idle-reticle">
                        <Target size={16} />
                      </div>
                    )}

                    {cellFeedback ? (
                      <span
                        key={cellFeedback.id}
                        className={`cn-aim-pop is-${cellFeedback.kind}`}
                        aria-live="polite"
                      >
                        {cellFeedback.label}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="cn-aimlab-coach">
              <span>{sessionData.drill.coachLine}</span>
              <span className="cn-aimlab-kb-hint">
                Chuột trái vào bia hoặc bấm nhanh phím [1] [2] [3] [4]
              </span>
            </div>
          </>
        ) : null}

        {result ? (
          <div className="cn-aimlab-result">
            <div className={`cn-rank-emblem rank-${result.rank.toLowerCase()}`}>{result.rank}</div>
            <h3>
              Hạ gục {result.score}/{result.total} mục tiêu · Hạng {result.rank}
            </h3>
            <p className="cn-aimlab-result-msg">{result.message}</p>

            <div className="cn-aimlab-stats-row tabular">
              <div className="cn-stat-box">
                <span>Phản xạ TB</span>
                <strong>{result.avgReactionMs ? `${result.avgReactionMs} ms` : '—'}</strong>
              </div>
              <div className="cn-stat-box">
                <span>Chuỗi dài nhất</span>
                <strong>{bestStreak} liên tiếp</strong>
              </div>
              <div className="cn-stat-box">
                <span>Kỷ lục cá nhân</span>
                <strong>
                  <Trophy size={13} style={{ display: 'inline', verticalAlign: '-2px', color: '#fbbf24' }} />{' '}
                  Hạng {pb.aimBestRank ?? result.rank}
                  {pb.aimBestAvgMs ? ` · ${pb.aimBestAvgMs}ms` : ''}
                </strong>
              </div>
            </div>

            {result.coin > 0 ? (
              <div className="cn-aimlab-reward-banner">
                <span>
                  <CoinIcon size={18} /> +{num(result.coin)} Xu
                </span>
                {result.fame > 0 ? (
                  <span style={{ color: '#fbbf24' }}>
                    <Star size={17} /> +{result.fame} Danh tiếng
                  </span>
                ) : null}
              </div>
            ) : null}

            <div className="cn-aimlab-actions">
              {onClose ? (
                <Button variant="ghost" onClick={onClose}>
                  Rời máy tập (Esc)
                </Button>
              ) : null}
              <Button variant="reward" onClick={() => void startDrill()}>
                <RotateCcw size={15} /> Bắn ván mới (Enter)
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
