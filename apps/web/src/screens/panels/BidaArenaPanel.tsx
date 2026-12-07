import {
  createBidaShotTracker,
  trackBidaShot,
  BALL_COLORS,
  BALL_RADIUS,
  calculateAimPrediction,
  createCaromRack,
  createStandard8BallRack,
  createStandardPockets,
  DEFAULT_TABLE_BOUNDS,
  getLegalTargetsForGroup,
  resetCueBallInKitchen,
  stepBilliardsPhysics,
  type BallGroup,
  type BidaBall,
} from '@cozy/game-data';
import { ChevronLeft, Play, RefreshCw, X, Zap } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { net } from '../../game/net';
import { type Me } from '../../lib/api';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { Button } from '../../ui/primitives';
import './panels-polish.css';

export interface TableSummary {
  id: string;
  name: string;
  mode: '8ball' | 'carom' | 'practice';
  hostId: string;
  hostName: string;
  guestId?: string;
  guestName?: string;
  status: 'waiting' | 'playing' | 'finished';
  score1: number;
  score2: number;
  turn: string;
  isAi?: boolean;
  isLocal2P?: boolean;
}

interface ActiveMatch {
  spectating?: boolean;
  simulating?: boolean;
  online?: boolean;
  id: string;
  name: string;
  mode: '8ball' | 'carom' | 'practice';
  hostId: string;
  hostName: string;
  guestId?: string;
  guestName?: string;
  status: 'waiting' | 'playing' | 'finished';
  turn: string;
  score1: number;
  score2: number;
  balls: BidaBall[];
  winner?: string;
  winnerName?: string;
  isAi?: boolean;
  isLocal2P?: boolean;
  hostGroup?: BallGroup;
  guestGroup?: BallGroup;
}

const DEFAULT_CLUB_TABLES: TableSummary[] = [
  {
    id: 'tbl_ai_minh_long',
    name: 'Bàn 01 · Giao Lưu Tranh Cúp',
    mode: '8ball',
    hostId: 'ai_minh_long',
    hostName: 'Minh Long (Cơ Thủ Hạng A)',
    status: 'waiting',
    score1: 0,
    score2: 0,
    turn: 'me',
    isAi: true,
  },
  {
    id: 'tbl_local_2p',
    name: 'Bàn 02 · Đấu 2 Người (Cùng Máy)',
    mode: '8ball',
    hostId: 'p1',
    hostName: 'Cơ Thủ 1 (Bạn)',
    guestId: 'p2',
    guestName: 'Cơ Thủ 2 (Đối thủ)',
    status: 'waiting',
    score1: 0,
    score2: 0,
    turn: 'p1',
    isLocal2P: true,
  },
  {
    id: 'tbl_ai_huy',
    name: 'Bàn 03 · Carom 3 Băng Quốc Tế',
    mode: 'carom',
    hostId: 'ai_huy',
    hostName: 'Trọng Tài Huy',
    status: 'waiting',
    score1: 0,
    score2: 0,
    turn: 'me',
    isAi: true,
  },
];

function MiniBallBadge({ num, pocketed }: { num: number; pocketed: boolean }) {
  const info = BALL_COLORS[num] ?? { color: '#ffffff', type: 'solid' };
  const isStripe = info.type === 'stripe';
  return (
    <span
      key={num}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 18,
        height: 18,
        borderRadius: '50%',
        backgroundColor: info.color,
        border: isStripe ? '2px dashed #ffffff' : '1px solid #ffffff',
        color: num === 1 || num === 9 ? '#000000' : '#ffffff',
        fontSize: 9,
        fontWeight: 800,
        opacity: pocketed ? 0.25 : 1,
        filter: pocketed ? 'grayscale(80%)' : 'none',
        lineHeight: 1,
      }}
      title={`Bi ${num} (${info.type === 'solid' ? 'Trơn' : 'Khoang'})${pocketed ? ' - Đã vào lỗ' : ' - Còn trên bàn'}`}
    >
      {num}
    </span>
  );
}

export function BidaArenaPanel({ me, onClose }: { me: Me; onClose: () => void }) {
  const [serverTables, setServerTables] = useState<TableSummary[]>([]);
  const [activeMatch, setActiveMatch] = useState<ActiveMatch | null>(null);
  const [creating, setCreating] = useState(false);
  const [tableName, setTableName] = useState(`Bàn của ${me.displayName}`);
  const [tableType, setTableType] = useState<'8ball_2p' | '8ball_ai' | 'carom_ai' | 'practice' | 'online'>(
    '8ball_2p',
  );

  // Combined tables: server tables + default club tables
  const tables = [
    ...serverTables,
    ...DEFAULT_CLUB_TABLES.filter((d) => !serverTables.some((s) => s.id === d.id)),
  ];

  const [aimAngle, setAimAngle] = useState(0);
  const [power, setPower] = useState(30);
  const [isCharging, setIsCharging] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [winModal, setWinModal] = useState<{ winnerId: string; winnerName: string; reason: string } | null>(
    null,
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const ballsRef = useRef<BidaBall[]>([]);
  const activeMatchRef = useRef<ActiveMatch | null>(null);
  activeMatchRef.current = activeMatch;
  const shotHandlerRef = useRef<(angle: number, power: number, shooter: string) => void>(() => undefined);
  const simulationRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [opponentAim, setOpponentAim] = useState(0);
  const powerDirectionRef = useRef<1 | -1>(1);
  const chargingRef = useRef(false);
  const drawTableRef = useRef<() => void>(() => undefined);
  const lastAimSentAtRef = useRef(0);
  const keyboardHandlersRef = useRef({
    down: (_event: KeyboardEvent) => {},
    up: (_event: KeyboardEvent) => {},
  });

  const sendAimThrottled = useCallback((tableId: string, angle: number) => {
    if (!net.isConnected()) return;
    const now = performance.now();
    if (now - lastAimSentAtRef.current < 50) return;
    lastAimSentAtRef.current = now;
    net.send('bida:aim', { tableId, angle });
  }, []);

  useEffect(() => {
    net.send('bida:get_tables', {});

    const unsubTables = net.onRoomMessage<TableSummary[]>('bida:tables_update', (list) => {
      if (Array.isArray(list)) {
        setServerTables(list);
      }
    });

    const unsubJoined = net.onRoomMessage<ActiveMatch>('bida:table_joined', (match) => {
      ballsRef.current = match.balls;
      setActiveMatch({ ...match, online: true });
      setWinModal(null);
    });

    const unsubStart = net.onRoomMessage<ActiveMatch>('bida:table_start', (match) => {
      if (simulationRef.current !== null) clearInterval(simulationRef.current);
      simulationRef.current = null;
      ballsRef.current = match.balls;
      setActiveMatch({ ...match, online: true });
      setIsSimulating(Boolean(match.simulating));
      setWinModal(null);
      play('pop');
    });

    const unsubOpponentAim = net.onRoomMessage<{ angle: number }>('bida:opponent_aim', (msg) => {
      setOpponentAim(msg.angle);
    });

    const unsubShotExecuted = net.onRoomMessage<{ shooterId: string; angle: number; power: number }>(
      'bida:shot_executed',
      (msg) => {
        shotHandlerRef.current(msg.angle, msg.power, msg.shooterId);
      },
    );

    const unsubTurnChanged = net.onRoomMessage<{
      turn: string;
      scores: { score1: number; score2: number };
      scratch: boolean;
      balls: BidaBall[];
      hostGroup?: BallGroup;
      guestGroup?: BallGroup;
    }>('bida:turn_changed', (msg) => {
      if (simulationRef.current !== null) clearInterval(simulationRef.current);
      simulationRef.current = null;
      if (activeMatchRef.current) {
        setActiveMatch({
          ...activeMatchRef.current,
          turn: msg.turn,
          score1: msg.scores.score1,
          score2: msg.scores.score2,
          balls: msg.balls,
          hostGroup: msg.hostGroup ?? activeMatchRef.current.hostGroup,
          guestGroup: msg.guestGroup ?? activeMatchRef.current.guestGroup,
        });
      }
      ballsRef.current = msg.balls;
      setIsSimulating(false);
      if (msg.scratch) {
        play('bida_cushion');
        useUi.getState().toast({
          kind: 'info',
          title: '⚠️ Lỗi Rơi Bi Cái (Scratch)',
          body: 'Bi cái bị rơi vào lỗ! Nhường lượt đánh cho đối thủ.',
        });
      }
    });

    const unsubGameOver = net.onRoomMessage<{ winnerId: string; winnerName: string; reason: string }>(
      'bida:game_over',
      (msg) => {
        if (simulationRef.current !== null) clearInterval(simulationRef.current);
        simulationRef.current = null;
        if (activeMatchRef.current) setActiveMatch({ ...activeMatchRef.current, status: 'finished' });
        setWinModal(msg);
        setIsSimulating(false);
        play('bida_win');
      },
    );
    const unsubRoom = net.onRoom(() => net.send('bida:get_tables', {}));

    return () => {
      unsubRoom();
      const match = activeMatchRef.current;
      if (match?.online) {
        net.send(match.spectating ? 'bida:unwatch' : 'bida:leave_table', { tableId: match.id });
      }
      if (simulationRef.current !== null) clearInterval(simulationRef.current);
      simulationRef.current = null;
      unsubTables();
      unsubJoined();
      unsubStart();
      unsubOpponentAim();
      unsubShotExecuted();
      unsubTurnChanged();
      unsubGameOver();
    };
  }, []);

  const hasActiveMatch = Boolean(activeMatch);
  useEffect(() => {
    if (!hasActiveMatch) return;

    let running = true;
    const render = () => {
      if (!running) return;
      drawTableRef.current();
      animFrameRef.current = requestAnimationFrame(render);
    };
    animFrameRef.current = requestAnimationFrame(render);

    return () => {
      running = false;
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    };
  }, [hasActiveMatch]);

  const isMyTurn = Boolean(
    activeMatch &&
    !activeMatch.spectating &&
    activeMatch.status === 'playing' &&
    (activeMatch.mode === 'practice' ||
      activeMatch.isLocal2P ||
      (activeMatch.isAi && activeMatch.turn === 'me') ||
      activeMatch.turn === (net.room?.sessionId ?? 'me') ||
      (!activeMatch.guestId && activeMatch.hostId === (net.room?.sessionId ?? 'me'))),
  );

  const triggerShot = useCallback(() => {
    if (!activeMatch || !isMyTurn || isSimulating) return;

    if (activeMatch.online) {
      if (!net.isConnected()) return;
      setIsSimulating(true);
      net.send('bida:shot', {
        tableId: activeMatch.id,
        angle: aimAngle,
        power,
      });
    } else {
      shotHandlerRef.current(aimAngle, power, activeMatch.turn);
    }
  }, [activeMatch, isMyTurn, isSimulating, aimAngle, power]);

  // AI Opponent bot logic
  useEffect(() => {
    if (!activeMatch || !activeMatch.isAi || activeMatch.turn !== 'ai' || isSimulating) return;

    let shotTimer: ReturnType<typeof setTimeout> | undefined;
    const matchId = activeMatch.id;
    const timer = setTimeout(() => {
      const pockets = createStandardPockets(DEFAULT_TABLE_BOUNDS);
      const cue = ballsRef.current.find((b) => b.id === 0);
      if (!cue) return;

      const aiGroup = activeMatch.guestGroup;
      const legalTargetIds =
        activeMatch.mode === '8ball'
          ? getLegalTargetsForGroup(ballsRef.current, aiGroup ?? null)
          : ballsRef.current.filter((b) => b.id > 0 && !b.pocketed).map((b) => b.id);

      const pool = ballsRef.current.filter((b) => !b.pocketed && legalTargetIds.includes(b.id));
      if (pool.length === 0) return;

      const firstTarget = pool[0];
      const firstPocket = pockets[0];
      if (!firstTarget || !firstPocket) return;

      let bestTarget = firstTarget;
      let bestPocket = firstPocket;
      let bestDist = Infinity;

      for (const b of pool) {
        for (const p of pockets) {
          const d = Math.hypot(b.x - p.x, b.y - p.y);
          if (d < bestDist) {
            bestDist = d;
            bestTarget = b;
            bestPocket = p;
          }
        }
      }

      const pAngle = Math.atan2(bestPocket.y - bestTarget.y, bestPocket.x - bestTarget.x);
      const ghostX = bestTarget.x - Math.cos(pAngle) * BALL_RADIUS * 2;
      const ghostY = bestTarget.y - Math.sin(pAngle) * BALL_RADIUS * 2;
      const shotAngle = Math.atan2(ghostY - cue.y, ghostX - cue.x);
      const shotPow = Math.min(
        75,
        Math.max(30, Math.floor(Math.hypot(ghostX - cue.x, ghostY - cue.y) / 6) + 25),
      );

      setAimAngle(shotAngle);
      setPower(shotPow);

      shotTimer = setTimeout(() => {
        if (activeMatchRef.current?.id !== matchId || activeMatchRef.current.turn !== 'ai') return;
        shotHandlerRef.current(shotAngle, shotPow, 'ai');
      }, 500);
    }, 800);

    return () => {
      clearTimeout(timer);
      clearTimeout(shotTimer);
    };
  }, [activeMatch, isSimulating]);

  {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!activeMatch || !isMyTurn || isSimulating) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.matches('input, textarea, select') || target.isContentEditable)) return;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        setAimAngle((a) => {
          const next = a - 0.03;
          if (activeMatch.online) {
            sendAimThrottled(activeMatch.id, next);
          }
          return next;
        });
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        setAimAngle((a) => {
          const next = a + 0.03;
          if (activeMatch.online) {
            sendAimThrottled(activeMatch.id, next);
          }
          return next;
        });
      } else if (e.code === 'Space' && !e.repeat && !chargingRef.current) {
        e.preventDefault();
        chargingRef.current = true;
        setIsCharging(true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (activeMatch && isMyTurn && !isSimulating && e.code === 'Space' && chargingRef.current) {
        e.preventDefault();
        chargingRef.current = false;
        setIsCharging(false);
        triggerShot();
      }
    };

    keyboardHandlersRef.current = { down: onKeyDown, up: onKeyUp };
  }
  useEffect(() => {
    const down = (event: KeyboardEvent) => keyboardHandlersRef.current.down(event);
    const up = (event: KeyboardEvent) => keyboardHandlersRef.current.up(event);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  const triggerShotRef = useRef(triggerShot);
  triggerShotRef.current = triggerShot;

  useEffect(() => {
    if (!isCharging) return;
    const release = () => {
      if (!chargingRef.current) return;
      chargingRef.current = false;
      setIsCharging(false);
      triggerShotRef.current();
    };
    const cancelOnBlur = () => {
      chargingRef.current = false;
      setIsCharging(false);
    };
    window.addEventListener('mouseup', release);
    window.addEventListener('blur', cancelOnBlur);
    const interval = setInterval(() => {
      setPower((p) => {
        let dir = powerDirectionRef.current;
        if (p >= 98) {
          dir = -1;
          powerDirectionRef.current = -1;
        } else if (p <= 15) {
          dir = 1;
          powerDirectionRef.current = 1;
        }
        return Math.min(100, Math.max(10, p + dir * 3));
      });
    }, 25);
    return () => {
      window.removeEventListener('mouseup', release);
      window.removeEventListener('blur', cancelOnBlur);
      clearInterval(interval);
    };
  }, [isCharging]);

  function executeShotPhysics(angle: number, shotPower: number, _shooterId: string) {
    if (simulationRef.current !== null) clearInterval(simulationRef.current);
    const matchId = activeMatchRef.current?.id;
    const mode = activeMatchRef.current?.mode;
    const tracker = createBidaShotTracker();
    const balls = ballsRef.current;
    const legalTargets = getLegalTargetsForGroup(
      balls,
      (activeMatchRef.current?.turn === activeMatchRef.current?.hostId ||
      activeMatchRef.current?.turn === 'me' ||
      activeMatchRef.current?.turn === 'p1'
        ? activeMatchRef.current?.hostGroup
        : activeMatchRef.current?.guestGroup) ?? null,
    );
    const cueBall = balls.find((b) => b.id === 0);
    if (!cueBall) return;

    setIsSimulating(true);
    play('bida_hit');

    // Punchy, realistic tournament shot force (was 16, now up to 36 px/tick)
    const force = 4 + (shotPower / 100) * 32;
    cueBall.vx = Math.cos(angle) * force;
    cueBall.vy = Math.sin(angle) * force;

    const pockets = mode === 'carom' ? [] : createStandardPockets(DEFAULT_TABLE_BOUNDS);
    const pocketedThisShot: number[] = [];
    let scratch = false;
    let eightBallPocketed = false;

    const stepInterval = setInterval(() => {
      if (activeMatchRef.current?.id !== matchId) {
        clearInterval(stepInterval);
        simulationRef.current = null;
        return;
      }
      const res = stepBilliardsPhysics(balls, DEFAULT_TABLE_BOUNDS, pockets);
      trackBidaShot(tracker, res);

      if (res.ballCollisions.length > 0) {
        play('bida_hit');
      }
      if (res.cushionCollisions.length > 0) {
        play('bida_cushion');
      }
      if (res.pocketedThisStep.length > 0) {
        play('bida_pocket');
        for (const id of res.pocketedThisStep) {
          if (id === 0) scratch = true;
          else if (id === 8) eightBallPocketed = true;
          else pocketedThisShot.push(id);
        }
      }

      if (!res.anyMoving) {
        clearInterval(stepInterval);

        simulationRef.current = null;
        // Wait for server state; prediction never submits rewards or pocket claims.
        if (activeMatchRef.current?.online) return;

        // Local / Standalone / Bot settlement
        const match = activeMatchRef.current;
        if (!match) return;

        if (scratch) {
          resetCueBallInKitchen(DEFAULT_TABLE_BOUNDS, balls);
          play('bida_cushion');
        }

        if (mode === 'carom') {
          const isHost = match.isLocal2P ? match.turn === 'p1' : match.turn === 'me';
          const score1 = match.score1 + (isHost && tracker.caromPoint ? 1 : 0);
          const score2 = match.score2 + (!isHost && tracker.caromPoint ? 1 : 0);
          const nextTurn = tracker.caromPoint
            ? match.turn
            : match.isLocal2P
              ? isHost
                ? 'p2'
                : 'p1'
              : isHost
                ? 'ai'
                : 'me';
          setActiveMatch({
            ...match,
            turn: nextTurn,
            score1,
            score2,
            status: score1 >= 10 || score2 >= 10 ? 'finished' : 'playing',
          });
          if (score1 >= 10 || score2 >= 10)
            setWinModal({
              winnerId: match.turn,
              winnerName: isHost ? match.hostName : (match.guestName ?? 'Đối thủ'),
              reason: 'Đạt 10 điểm carom 3 băng.',
            });
          setIsSimulating(false);
          return;
        }
        const foul = !legalTargets.includes(tracker.firstHit ?? -1);
        let nextScore1 = match.score1;
        let nextScore2 = match.score2;
        if (match.isLocal2P) {
          if (match.turn === 'p1') nextScore1 += pocketedThisShot.length;
          else nextScore2 += pocketedThisShot.length;
        } else {
          if (match.turn === 'me' || match.mode === 'practice') nextScore1 += pocketedThisShot.length;
          else nextScore2 += pocketedThisShot.length;
        }

        // 8-Ball group assignment upon first pocketed legal object ball
        let nextHostGroup = match.hostGroup;
        let nextGuestGroup = match.guestGroup;
        if (match.mode === '8ball' && !scratch && !foul && !nextHostGroup && pocketedThisShot.length > 0) {
          const firstObjId = pocketedThisShot.find((id) => id > 0 && id !== 8);
          if (firstObjId) {
            const isSolid = firstObjId <= 7;
            const shooterGroup: BallGroup = isSolid ? 'solid' : 'stripe';
            const oppGroup: BallGroup = isSolid ? 'stripe' : 'solid';
            const isHostTurn = match.isLocal2P ? match.turn === 'p1' : match.turn === 'me';
            if (isHostTurn) {
              nextHostGroup = shooterGroup;
              nextGuestGroup = oppGroup;
            } else {
              nextGuestGroup = shooterGroup;
              nextHostGroup = oppGroup;
            }
          }
        }

        const isHostShooter = match.isLocal2P ? match.turn === 'p1' : match.turn === 'me';
        const currentShooterGroup = isHostShooter ? nextHostGroup : nextGuestGroup;

        if (eightBallPocketed) {
          const remainingOwn = currentShooterGroup
            ? balls.filter((b) => b.type === currentShooterGroup && !b.pocketed).length
            : 999;
          let winnerName = '';
          let winnerId = '';
          let reason = '';

          if (remainingOwn > 0 || scratch || foul || !currentShooterGroup) {
            if (match.isLocal2P) {
              winnerId = match.turn === 'p1' ? 'p2' : 'p1';
              winnerName = match.turn === 'p1' ? 'Cơ Thủ 2' : 'Cơ Thủ 1';
              reason = `${match.turn === 'p1' ? 'Cơ Thủ 1' : 'Cơ Thủ 2'} làm rơi bi số 8 khi chưa dọn sạch nhóm bi của mình! ${winnerName} chiến thắng!`;
            } else {
              winnerId = match.turn === 'me' ? 'ai' : 'me';
              winnerName = match.turn === 'me' ? match.guestName || 'Đối thủ' : me.displayName;
              reason = `Làm rơi bi số 8 khi chưa dọn sạch nhóm bi của mình! ${winnerName} chiến thắng!`;
            }
          } else {
            if (match.isLocal2P) {
              winnerId = match.turn;
              winnerName = match.turn === 'p1' ? 'Cơ Thủ 1' : 'Cơ Thủ 2';
              reason = `${winnerName} xuất sắc dọn sạch toàn bộ nhóm bi và đưa bi số 8 vào lỗ thành công!`;
            } else {
              winnerId = match.turn;
              winnerName = match.turn === 'me' ? me.displayName : match.guestName || 'Đối thủ';
              reason = `${winnerName} xuất sắc dọn sạch toàn bộ nhóm bi và đưa bi số 8 vào lỗ thành công!`;
            }
          }

          setActiveMatch({ ...match, status: 'finished' });
          setWinModal({ winnerId, winnerName, reason });
          setIsSimulating(false);
          play('bida_win');
          return;
        }

        // Determine if shooter legally pocketed own ball
        let legallyPocketedOwn = false;
        if (currentShooterGroup) {
          legallyPocketedOwn = pocketedThisShot.some((id) => {
            const b = balls.find((ball) => ball.id === id);
            return b?.type === currentShooterGroup;
          });
        } else {
          legallyPocketedOwn = pocketedThisShot.some((id) => id > 0 && id !== 8);
        }

        let nextTurn = match.turn;
        if (match.mode === 'practice') {
          nextTurn = 'me';
        } else if (match.isLocal2P) {
          if (scratch || foul || !legallyPocketedOwn) {
            nextTurn = match.turn === 'p1' ? 'p2' : 'p1';
          }
        } else if (match.isAi) {
          if (scratch || foul || !legallyPocketedOwn) {
            nextTurn = match.turn === 'me' ? 'ai' : 'me';
          }
        }

        setActiveMatch({
          ...match,
          turn: nextTurn,
          score1: nextScore1,
          score2: nextScore2,
          balls: balls.map((b) => ({ ...b })),
          hostGroup: nextHostGroup,
          guestGroup: nextGuestGroup,
        });
        setIsSimulating(false);
      }
    }, 16);
    simulationRef.current = stepInterval;
  }

  shotHandlerRef.current = executeShotPhysics;
  const drawTable = useCallback(() => {
    const displayAim = isMyTurn || activeMatch?.isAi || activeMatch?.isLocal2P ? aimAngle : opponentAim;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bounds = DEFAULT_TABLE_BOUNDS;
    const w = canvas.width;
    const h = canvas.height;
    const balls = ballsRef.current;
    const pockets = createStandardPockets(bounds);

    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#291809';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#451a03';
    ctx.fillRect(16, 16, w - 32, h - 32);

    ctx.fillStyle = '#fef08a';
    for (let d = 1; d <= 7; d++) {
      const dx = bounds.cushionLeft + ((bounds.cushionRight - bounds.cushionLeft) * d) / 8;
      ctx.beginPath();
      ctx.arc(dx, 8, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(dx, h - 8, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let d = 1; d <= 3; d++) {
      const dy = bounds.cushionTop + ((bounds.cushionBottom - bounds.cushionTop) * d) / 4;
      ctx.beginPath();
      ctx.arc(8, dy, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(w - 8, dy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    const isCarom = activeMatch?.mode === 'carom';
    ctx.fillStyle = isCarom ? '#1d4ed8' : '#047857';
    ctx.fillRect(
      bounds.cushionLeft,
      bounds.cushionTop,
      bounds.cushionRight - bounds.cushionLeft,
      bounds.cushionBottom - bounds.cushionTop,
    );

    ctx.strokeStyle = '#022c22';
    ctx.lineWidth = 3;
    ctx.strokeRect(
      bounds.cushionLeft,
      bounds.cushionTop,
      bounds.cushionRight - bounds.cushionLeft,
      bounds.cushionBottom - bounds.cushionTop,
    );

    const kitchenX = bounds.cushionLeft + (bounds.cushionRight - bounds.cushionLeft) * 0.25;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(kitchenX, bounds.cushionTop);
    ctx.lineTo(kitchenX, bounds.cushionBottom);
    ctx.stroke();

    if (!isCarom) {
      for (const p of pockets) {
        ctx.fillStyle = '#09090b';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#d4af37';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    const isHostTurn = activeMatch?.isLocal2P
      ? activeMatch.turn === 'p1'
      : activeMatch?.online
        ? activeMatch.turn === activeMatch.hostId
        : isMyTurn;
    const currentShooterGroup = isHostTurn ? activeMatch?.hostGroup : activeMatch?.guestGroup;

    const legalTargetIds =
      activeMatch?.mode === '8ball'
        ? getLegalTargetsForGroup(balls, currentShooterGroup ?? null)
        : activeMatch?.mode === 'carom'
          ? [1, 2]
          : balls.filter((b) => b.id > 0).map((b) => b.id);

    for (const b of balls) {
      if (b.pocketed) continue;

      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.beginPath();
      ctx.arc(b.x + 2, b.y + 3, BALL_RADIUS, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(b.x, b.y, BALL_RADIUS, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.arc(b.x - 3, b.y - 3, 3, 0, Math.PI * 2);
      ctx.fill();

      if (b.id > 0) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(b.x, b.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#09090b';
        ctx.font = '800 6px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(b.number), b.x, b.y + 0.5);

        // Highlight legal target balls with glowing aura
        if (legalTargetIds.includes(b.id) && isMyTurn && !isSimulating) {
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(b.x, b.y, BALL_RADIUS + 3.5, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(b.x, b.y, BALL_RADIUS + 5.5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    const cueBall = balls.find((b) => b.id === 0);
    if (cueBall && !cueBall.pocketed && !isSimulating) {
      const pred = calculateAimPrediction(cueBall, balls, displayAim, bounds, legalTargetIds);

      ctx.strokeStyle = 'rgba(254, 240, 138, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(cueBall.x, cueBall.y);
      ctx.lineTo(pred.cueBallCollisionPoint.x, pred.cueBallCollisionPoint.y);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pred.cueBallCollisionPoint.x, pred.cueBallCollisionPoint.y, BALL_RADIUS, 0, Math.PI * 2);
      ctx.stroke();

      if (pred.targetBallDirection) {
        const tx = pred.cueBallCollisionPoint.x;
        const ty = pred.cueBallCollisionPoint.y;
        ctx.strokeStyle = pred.isLegalHit ? '#22c55e' : '#ef4444';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx + pred.targetBallDirection.x * 45, ty + pred.targetBallDirection.y * 45);
        ctx.stroke();
      }

      if (pred.hitBallId !== undefined) {
        const hitBall = balls.find((b) => b.id === pred.hitBallId);
        if (hitBall) {
          const isLegal = pred.isLegalHit;
          const groupName =
            hitBall.id === 8
              ? 'Bi 8 Đen'
              : hitBall.type === 'solid'
                ? `Bi ${hitBall.number} (Trơn)`
                : `Bi ${hitBall.number} (Khoang)`;
          const text = isLegal ? `🎯 ${groupName} · Hợp lệ` : `⚠️ ${groupName} · Không hợp lệ!`;

          ctx.font = '700 10px sans-serif';
          ctx.textAlign = 'center';
          const tw = ctx.measureText(text).width;
          const bx = Math.min(
            bounds.cushionRight - tw / 2 - 8,
            Math.max(bounds.cushionLeft + tw / 2 + 8, pred.cueBallCollisionPoint.x),
          );
          const by =
            pred.cueBallCollisionPoint.y < bounds.cushionTop + 45
              ? pred.cueBallCollisionPoint.y + 26
              : pred.cueBallCollisionPoint.y - 22;

          ctx.fillStyle = isLegal ? 'rgba(6, 78, 59, 0.95)' : 'rgba(153, 27, 27, 0.95)';
          ctx.strokeStyle = isLegal ? '#34d399' : '#f87171';
          ctx.lineWidth = 1;
          ctx.fillRect(bx - tw / 2 - 6, by - 9, tw + 12, 18);
          ctx.strokeRect(bx - tw / 2 - 6, by - 9, tw + 12, 18);

          ctx.fillStyle = '#ffffff';
          ctx.fillText(text, bx, by + 3.5);
        }
      }

      const cueDist = 18 + (power / 100) * 55;
      const cueStartX = cueBall.x - Math.cos(displayAim) * cueDist;
      const cueStartY = cueBall.y - Math.sin(displayAim) * cueDist;
      const cueLength = 160;
      const cueEndX = cueStartX - Math.cos(displayAim) * cueLength;
      const cueEndY = cueStartY - Math.sin(displayAim) * cueLength;

      ctx.strokeStyle = '#eab308';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cueStartX, cueStartY);
      ctx.lineTo(cueEndX, cueEndY);
      ctx.stroke();

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cueStartX, cueStartY);
      ctx.lineTo(cueStartX - Math.cos(displayAim) * 4, cueStartY - Math.sin(displayAim) * 4);
      ctx.stroke();

      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cueEndX + Math.cos(displayAim) * 45, cueEndY + Math.sin(displayAim) * 45);
      ctx.lineTo(cueEndX, cueEndY);
      ctx.stroke();
    }
  }, [activeMatch, isMyTurn, aimAngle, opponentAim, power, isSimulating]);
  drawTableRef.current = drawTable;

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!activeMatch || !isMyTurn || isSimulating) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = (e.clientX - rect.left) * (canvas.width / rect.width);
    const my = (e.clientY - rect.top) * (canvas.height / rect.height);

    const cueBall = ballsRef.current.find((b) => b.id === 0);
    if (!cueBall) return;

    const angle = Math.atan2(my - cueBall.y, mx - cueBall.x);
    setAimAngle(angle);

    if (activeMatch.online) {
      sendAimThrottled(activeMatch.id, angle);
    }
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!activeMatch || !isMyTurn || isSimulating) return;
    e.preventDefault();
    setPower((p) => {
      const delta = e.deltaY < 0 ? 5 : -5;
      return Math.min(100, Math.max(10, p + delta));
    });
  };

  const handleStartSolo = () => {
    play('click');
    const match: ActiveMatch = {
      id: `solo_${Date.now()}`,
      name: `Luyện Tập (${me.displayName})`,
      mode: 'practice',
      hostId: 'me',
      hostName: me.displayName,
      status: 'playing',
      turn: 'me',
      score1: 0,
      score2: 0,
      balls: createStandard8BallRack(),
    };
    ballsRef.current = match.balls;
    setActiveMatch(match);
    setWinModal(null);
  };

  const handleCreateRoom = () => {
    play('click');
    setCreating(false);

    if (tableType === 'online' && net.isConnected()) {
      net.send('bida:create_table', {
        name: tableName,
        mode: '8ball',
      });
      return;
    }

    const is2P = tableType === '8ball_2p';
    const isAi = tableType === '8ball_ai' || tableType === 'carom_ai';
    const isCarom = tableType === 'carom_ai';
    const isPractice = tableType === 'practice';

    const match: ActiveMatch = {
      id: `match_${Date.now()}`,
      name: tableName,
      mode: isCarom ? 'carom' : isPractice ? 'practice' : '8ball',
      hostId: 'me',
      hostName: is2P ? 'Cơ Thủ 1' : me.displayName,
      guestId: is2P ? 'p2' : isAi ? 'ai' : undefined,
      guestName: is2P ? 'Cơ Thủ 2' : isCarom ? 'Trọng Tài Huy' : isAi ? 'Minh Long (Hạng A)' : undefined,
      status: 'playing',
      turn: is2P ? 'p1' : 'me',
      score1: 0,
      score2: 0,
      balls: isCarom ? createCaromRack() : createStandard8BallRack(),
      isAi,
      isLocal2P: is2P,
      hostGroup: undefined,
      guestGroup: undefined,
    };

    ballsRef.current = match.balls;
    setActiveMatch(match);
    setWinModal(null);
  };

  const handleJoinTable = (tbl: TableSummary) => {
    play('click');

    if (tbl.isAi || tbl.isLocal2P || !net.isConnected()) {
      const isCarom = tbl.mode === 'carom';
      const match: ActiveMatch = {
        id: `match_${Date.now()}`,
        name: tbl.name,
        mode: tbl.mode,
        hostId: tbl.isLocal2P ? 'p1' : 'me',
        hostName: tbl.isLocal2P ? 'Cơ Thủ 1' : me.displayName,
        guestId: tbl.isLocal2P ? 'p2' : 'ai',
        guestName: tbl.isLocal2P ? 'Cơ Thủ 2' : tbl.hostName,
        status: 'playing',
        turn: tbl.isLocal2P ? 'p1' : 'me',
        score1: 0,
        score2: 0,
        balls: isCarom ? createCaromRack() : createStandard8BallRack(),
        isAi: tbl.isAi ?? false,
        isLocal2P: tbl.isLocal2P ?? false,
        hostGroup: undefined,
        guestGroup: undefined,
      };

      ballsRef.current = match.balls;
      setActiveMatch(match);
      setWinModal(null);
      return;
    }

    net.send(tbl.status === 'playing' ? 'bida:watch' : 'bida:join_table', { tableId: tbl.id });
  };

  const handleRematch = () => {
    if (!activeMatch || activeMatch.spectating) return;
    play('click');

    if (!activeMatch.online) {
      const isCarom = activeMatch.mode === 'carom';
      const newBalls = isCarom ? createCaromRack() : createStandard8BallRack();
      ballsRef.current = newBalls;
      setActiveMatch({
        ...activeMatch,
        balls: newBalls,
        status: 'playing',
        score1: 0,
        score2: 0,
        turn: activeMatch.isLocal2P ? 'p1' : 'me',
        winner: undefined,
        winnerName: undefined,
        hostGroup: undefined,
        guestGroup: undefined,
      });
      setWinModal(null);
      return;
    }

    if (net.isConnected()) net.send('bida:rematch', { tableId: activeMatch.id });
  };

  const handleLeaveTable = () => {
    if (!activeMatch) return;
    play('click');
    if (activeMatch.online && net.isConnected()) {
      net.send(activeMatch.spectating ? 'bida:unwatch' : 'bida:leave_table', { tableId: activeMatch.id });
    }
    if (simulationRef.current !== null) clearInterval(simulationRef.current);
    simulationRef.current = null;
    activeMatchRef.current = null;
    setActiveMatch(null);
    setIsSimulating(false);
    setIsCharging(false);
    setWinModal(null);
    net.send('bida:get_tables', {});
  };

  useEffect(() => {
    useUi.getState().incModalCount();
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', close);
    return () => {
      useUi.getState().decModalCount();
      window.removeEventListener('keydown', close);
    };
  }, [onClose]);

  return (
    <div className="backdrop" role="dialog" aria-modal="true" aria-label="CLB Bida H2S Biên Hòa">
      <div className="modal bida-modal" style={{ maxWidth: 880, width: '95vw', padding: 0 }}>
        <div className="bida-header">
          <div className="row" style={{ gap: 12, minWidth: 0 }}>
            <span style={{ fontSize: 22, flexShrink: 0 }} aria-hidden="true">
              🎱
            </span>
            <div style={{ minWidth: 0 }}>
              <h2
                style={{
                  margin: 0,
                  fontSize: 18,
                  color: '#facc15',
                  fontWeight: 800,
                  letterSpacing: '-0.01em',
                }}
              >
                CLB BIDA H2S · BIÊN HÒA
              </h2>
              <span style={{ fontSize: 12.5, color: '#a1a1aa' }}>
                Trảng Dài · Bàn thi đấu chuẩn Tournament · Phòng lạnh 100%
              </span>
            </div>
          </div>
          <button
            type="button"
            className="bida-close-btn"
            onClick={() => {
              handleLeaveTable();
              onClose();
            }}
            aria-label="Đóng (Esc)"
          >
            <X size={18} />
          </button>
        </div>

        <div className="bida-body">
          {!activeMatch ? (
            <div>
              <div className="row between wrap" style={{ gap: 12, marginBottom: 16 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 16, color: '#f4f4f5' }}>Danh Sách Bàn Thi Đấu</h3>
                  <span style={{ fontSize: 13, color: '#a1a1aa' }}>
                    Chọn bàn để giao lưu 1v1 hoặc tự tạo phòng thách đấu
                  </span>
                </div>
                <div className="row wrap" style={{ gap: 8 }}>
                  <Button variant="secondary" className="bida-solo-btn" onClick={handleStartSolo}>
                    <Play size={15} /> Luyện Tập Solo
                  </Button>
                  <Button variant="primary" onClick={() => setCreating(true)}>
                    + Tạo Bàn Mới
                  </Button>
                </div>
              </div>

              {creating ? (
                <div
                  style={{
                    background: '#171c27',
                    padding: 16,
                    borderRadius: 12,
                    border: '1px solid #2e374d',
                    marginBottom: 16,
                  }}
                >
                  <h4 style={{ margin: '0 0 12px', color: '#facc15', fontSize: 15 }}>
                    Thiết Lập Bàn Bida Mới
                  </h4>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
                      gap: 12,
                      marginBottom: 12,
                    }}
                  >
                    <div>
                      <label style={{ fontSize: 12, color: '#cbd5e1', display: 'block', marginBottom: 4 }}>
                        Tên bàn đấu:
                      </label>
                      <input
                        type="text"
                        value={tableName}
                        onChange={(e) => setTableName(e.target.value)}
                        className="input"
                        style={{
                          width: '100%',
                          background: '#0f131c',
                          borderColor: '#334155',
                          color: '#f8fafc',
                        }}
                        maxLength={35}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 12, color: '#cbd5e1', display: 'block', marginBottom: 4 }}>
                        Thể loại & Chế độ thi đấu:
                      </label>
                      <select
                        value={tableType}
                        onChange={(e) => setTableType(e.target.value as typeof tableType)}
                        className="input"
                        style={{
                          width: '100%',
                          background: '#0f131c',
                          borderColor: '#334155',
                          color: '#f8fafc',
                        }}
                      >
                        <option value="8ball_2p">8-Ball Pool (Đấu 2 Người Cùng Máy / Pass & Play)</option>
                        <option value="8ball_ai">8-Ball Pool (Đấu Với AI Minh Long Hạng A)</option>
                        <option value="carom_ai">Carom 3 Băng (Đấu Với Trọng Tài Huy)</option>
                        <option value="practice">Luyện Tập Tự Do (Solo Practice)</option>
                        <option value="online">8-Ball Pool Online (Chờ Người Chơi Khác)</option>
                      </select>
                    </div>
                  </div>
                  <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
                    <Button variant="secondary" className="bida-solo-btn" onClick={() => setCreating(false)}>
                      Hủy
                    </Button>
                    <Button variant="primary" onClick={handleCreateRoom}>
                      Bắt Đầu Trận Đấu
                    </Button>
                  </div>
                </div>
              ) : null}

              <div className="bida-table-grid">
                {tables.map((tbl) => {
                  const isWaiting = tbl.status === 'waiting';
                  return (
                    <div
                      key={tbl.id}
                      className="bida-table-card"
                      style={{
                        borderColor: isWaiting ? '#10b981' : '#2a3140',
                      }}
                    >
                      <div className="stack" style={{ gap: 8 }}>
                        <div className="row between" style={{ alignItems: 'flex-start', gap: 8 }}>
                          <span style={{ fontWeight: 700, fontSize: 15, color: '#f8fafc', lineHeight: 1.3 }}>
                            {tbl.name}
                          </span>
                          <span
                            className="bida-mode-badge"
                            style={{
                              background: tbl.isLocal2P
                                ? 'rgba(59, 130, 246, 0.22)'
                                : tbl.isAi
                                  ? 'rgba(168, 85, 247, 0.22)'
                                  : isWaiting
                                    ? 'rgba(16, 185, 129, 0.22)'
                                    : 'rgba(234, 179, 8, 0.22)',
                              color: tbl.isLocal2P
                                ? '#93c5fd'
                                : tbl.isAi
                                  ? '#d8b4fe'
                                  : isWaiting
                                    ? '#6ee7b7'
                                    : '#fde047',
                            }}
                          >
                            {tbl.isLocal2P
                              ? 'Đấu 2 Người'
                              : tbl.isAi
                                ? 'Thách Đấu (AI)'
                                : isWaiting
                                  ? 'Chờ đối thủ (1/2)'
                                  : 'Đang thi đấu (2/2)'}
                          </span>
                        </div>
                        <div style={{ fontSize: 13, color: '#a1a1aa', lineHeight: 1.55 }}>
                          Thể loại:{' '}
                          <strong style={{ color: '#e4e4e7' }}>
                            {tbl.mode === '8ball'
                              ? '8-Ball Pool'
                              : tbl.mode === 'carom'
                                ? 'Carom 3 Băng'
                                : 'Tập luyện'}
                          </strong>
                          <br />
                          Chủ bàn: <strong style={{ color: '#e4e4e7' }}>{tbl.hostName}</strong>
                          {tbl.guestName ? (
                            <>
                              {' '}
                              vs <strong style={{ color: '#e4e4e7' }}>{tbl.guestName}</strong>
                            </>
                          ) : null}
                        </div>
                      </div>

                      <div className="row" style={{ justifyContent: 'flex-end' }}>
                        <Button variant="primary" size="sm" onClick={() => handleJoinTable(tbl)}>
                          <Play size={13} /> {tbl.status === 'playing' ? 'Xem trận' : 'Vào Bàn Đấu'}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div>
              <div
                className="row between wrap"
                style={{
                  gap: 12,
                  background: '#171c27',
                  padding: '10px 14px',
                  borderRadius: 10,
                  marginBottom: 12,
                  border: '1px solid #2b3447',
                }}
              >
                <div className="row wrap" style={{ gap: 12 }}>
                  <Button variant="secondary" size="sm" className="bida-solo-btn" onClick={handleLeaveTable}>
                    <ChevronLeft size={15} /> Rời Bàn
                  </Button>
                  <div>
                    <strong style={{ fontSize: 15, color: '#facc15' }}>{activeMatch.name}</strong>
                    <span style={{ fontSize: 12, color: '#a1a1aa', marginLeft: 8 }}>
                      (
                      {activeMatch.mode === '8ball'
                        ? '8-Ball Pool'
                        : activeMatch.mode === 'carom'
                          ? 'Carom 3 Băng'
                          : 'Tập luyện'}
                      )
                    </span>
                  </div>
                </div>

                <div className="row wrap tabular" style={{ gap: 16, alignItems: 'center' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                    <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                      <span style={{ fontWeight: 800, color: '#38bdf8' }}>{activeMatch.hostName}:</span>
                      <span style={{ fontSize: 18, fontWeight: 900, color: '#ffffff' }}>
                        {activeMatch.score1}
                      </span>
                      {activeMatch.mode === '8ball' ? (
                        <span
                          style={{
                            fontSize: 11,
                            padding: '1px 6px',
                            borderRadius: 4,
                            fontWeight: 700,
                            background:
                              activeMatch.hostGroup === 'solid'
                                ? 'rgba(250, 204, 21, 0.2)'
                                : activeMatch.hostGroup === 'stripe'
                                  ? 'rgba(168, 85, 247, 0.2)'
                                  : 'rgba(255, 255, 255, 0.1)',
                            color:
                              activeMatch.hostGroup === 'solid'
                                ? '#facc15'
                                : activeMatch.hostGroup === 'stripe'
                                  ? '#c084fc'
                                  : '#a1a1aa',
                            border: '1px solid currentColor',
                          }}
                        >
                          {activeMatch.hostGroup === 'solid'
                            ? '🟡 Bi Trơn (1-7)'
                            : activeMatch.hostGroup === 'stripe'
                              ? '🟣 Bi Khoang (9-15)'
                              : '⚪ Bàn Mở'}
                        </span>
                      ) : null}
                    </div>
                    {activeMatch.mode === '8ball' && activeMatch.hostGroup ? (
                      <div className="row" style={{ gap: 3, marginTop: 4 }}>
                        {(activeMatch.hostGroup === 'solid'
                          ? [1, 2, 3, 4, 5, 6, 7]
                          : [9, 10, 11, 12, 13, 14, 15]
                        ).map((n) => (
                          <MiniBallBadge
                            key={n}
                            num={n}
                            pocketed={Boolean(activeMatch.balls.find((b) => b.number === n)?.pocketed)}
                          />
                        ))}
                        {(activeMatch.hostGroup === 'solid'
                          ? [1, 2, 3, 4, 5, 6, 7]
                          : [9, 10, 11, 12, 13, 14, 15]
                        ).every((n) => activeMatch.balls.find((b) => b.number === n)?.pocketed) ? (
                          <span style={{ fontSize: 11, color: '#facc15', fontWeight: 800, marginLeft: 4 }}>
                            🎱 ĂN BI 8!
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  <span style={{ color: '#71717a', fontWeight: 900 }}>VS</span>

                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                    <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                      <span style={{ fontWeight: 800, color: '#f43f5e' }}>
                        {activeMatch.guestName ?? 'Chờ khách…'}:
                      </span>
                      <span style={{ fontSize: 18, fontWeight: 900 }}>{activeMatch.score2}</span>
                      {activeMatch.mode === '8ball' ? (
                        <span
                          style={{
                            fontSize: 11,
                            padding: '1px 6px',
                            borderRadius: 4,
                            fontWeight: 700,
                            background:
                              activeMatch.guestGroup === 'solid'
                                ? 'rgba(250, 204, 21, 0.2)'
                                : activeMatch.guestGroup === 'stripe'
                                  ? 'rgba(168, 85, 247, 0.2)'
                                  : 'rgba(255, 255, 255, 0.1)',
                            color:
                              activeMatch.guestGroup === 'solid'
                                ? '#facc15'
                                : activeMatch.guestGroup === 'stripe'
                                  ? '#c084fc'
                                  : '#a1a1aa',
                            border: '1px solid currentColor',
                          }}
                        >
                          {activeMatch.guestGroup === 'solid'
                            ? '🟡 Bi Trơn (1-7)'
                            : activeMatch.guestGroup === 'stripe'
                              ? '🟣 Bi Khoang (9-15)'
                              : '⚪ Bàn Mở'}
                        </span>
                      ) : null}
                    </div>
                    {activeMatch.mode === '8ball' && activeMatch.guestGroup ? (
                      <div className="row" style={{ gap: 3, marginTop: 4 }}>
                        {(activeMatch.guestGroup === 'solid'
                          ? [1, 2, 3, 4, 5, 6, 7]
                          : [9, 10, 11, 12, 13, 14, 15]
                        ).map((n) => (
                          <MiniBallBadge
                            key={n}
                            num={n}
                            pocketed={Boolean(activeMatch.balls.find((b) => b.number === n)?.pocketed)}
                          />
                        ))}
                        {(activeMatch.guestGroup === 'solid'
                          ? [1, 2, 3, 4, 5, 6, 7]
                          : [9, 10, 11, 12, 13, 14, 15]
                        ).every((n) => activeMatch.balls.find((b) => b.number === n)?.pocketed) ? (
                          <span style={{ fontSize: 11, color: '#facc15', fontWeight: 800, marginLeft: 4 }}>
                            🎱 ĂN BI 8!
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>

                <Button
                  disabled={
                    isSimulating ||
                    (!activeMatch.isAi &&
                      !activeMatch.isLocal2P &&
                      net.isConnected() &&
                      activeMatch.mode !== 'practice' &&
                      activeMatch.status !== 'finished')
                  }
                  variant="secondary"
                  size="sm"
                  onClick={handleRematch}
                  title="Xếp lại bi / Đấu lại"
                >
                  <RefreshCw size={14} /> Xếp Lại Bi
                </Button>
              </div>

              {activeMatch.status === 'waiting' ? (
                <p role="status">Đang chờ người chơi thứ hai vào bàn…</p>
              ) : null}
              {(() => {
                const isHostTurn = activeMatch.isLocal2P
                  ? activeMatch.turn === 'p1'
                  : activeMatch.online
                    ? activeMatch.turn === activeMatch.hostId
                    : isMyTurn;
                const currentTurnGroup = isHostTurn ? activeMatch.hostGroup : activeMatch.guestGroup;
                const currentTargetBalls =
                  currentTurnGroup === 'solid'
                    ? [1, 2, 3, 4, 5, 6, 7]
                    : currentTurnGroup === 'stripe'
                      ? [9, 10, 11, 12, 13, 14, 15]
                      : [];
                const remainingTargetCount = currentTargetBalls.filter(
                  (num) => !activeMatch.balls.find((b) => b.number === num)?.pocketed,
                ).length;
                const currentShooterName = activeMatch.isLocal2P
                  ? activeMatch.turn === 'p1'
                    ? 'Cơ Thủ 1'
                    : 'Cơ Thủ 2'
                  : isMyTurn
                    ? 'Bạn'
                    : (activeMatch.guestName ?? 'Đối thủ');

                return (
                  <div
                    style={{
                      padding: '10px 16px',
                      borderRadius: 6,
                      marginBottom: 10,
                      textAlign: 'center',
                      background: activeMatch.isLocal2P
                        ? activeMatch.turn === 'p1'
                          ? 'rgba(16, 185, 129, 0.2)'
                          : 'rgba(59, 130, 246, 0.2)'
                        : isMyTurn
                          ? 'rgba(16, 185, 129, 0.2)'
                          : 'rgba(234, 179, 8, 0.2)',
                      color: activeMatch.isLocal2P
                        ? activeMatch.turn === 'p1'
                          ? '#34d399'
                          : '#60a5fa'
                        : isMyTurn
                          ? '#34d399'
                          : '#facc15',
                      border: '1px solid currentColor',
                    }}
                  >
                    <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 4 }}>
                      {activeMatch.isLocal2P
                        ? activeMatch.turn === 'p1'
                          ? '🟢 LƯỢT CƠ THỦ 1 (CẦM CƠ) — Rê chuột ngắm bi, giữ Space để nạp lực!'
                          : '🔵 LƯỢT CƠ THỦ 2 (CẦM CƠ) — Rê chuột ngắm bi, giữ Space để nạp lực!'
                        : activeMatch.isAi && activeMatch.turn === 'ai'
                          ? '🤖 ĐỐI THỦ ĐANG TÍNH ĐƯỜNG CƠ (Vui lòng đợi)...'
                          : isMyTurn
                            ? '👉 LƯỢT CỦA BẠN (CẦM CƠ) — Rê chuột ngắm bi, kéo thanh lực hoặc giữ Space để đánh!'
                            : '⏳ ĐANG CHỜ ĐỐI THỦ ĐÁNH...'}
                    </div>

                    {activeMatch.mode === '8ball' ? (
                      <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                        {!currentTurnGroup ? (
                          <span style={{ color: '#fef08a' }}>
                            ⚪ <strong>BÀN MỞ (OPEN TABLE)</strong>: Chưa chọn nhóm bi. Hãy thụt bất kỳ{' '}
                            <strong>Bi Trơn (1-7)</strong> hoặc <strong>Bi Khoang (9-15)</strong> vào lỗ để
                            nhận nhóm! (Tránh bi 8 đen)
                          </span>
                        ) : remainingTargetCount > 0 ? (
                          <span>
                            🎯 Mục tiêu cần thụt của {currentShooterName}:{' '}
                            <strong style={{ color: currentTurnGroup === 'solid' ? '#facc15' : '#c084fc' }}>
                              {currentTurnGroup === 'solid'
                                ? 'BI TRƠN (Số 1 đến 7)'
                                : 'BI KHOANG (Số 9 đến 15)'}
                            </strong>{' '}
                            · Còn <strong>{remainingTargetCount} bi</strong> (Viền vàng sáng trên bàn) trước
                            khi được ăn Bi Số 8!
                          </span>
                        ) : (
                          <span style={{ color: '#4ade80' }}>
                            🔥 <strong>ĐÃ DỌN SẠCH NHÓM BI!</strong> Mục tiêu tối thượng hiện tại:{' '}
                            <strong style={{ color: '#facc15' }}>
                              THỤT BI SỐ 8 (ĐEN) VÀO LỖ ĐỂ CHIẾN THẮNG! 🎱
                            </strong>
                          </span>
                        )}
                      </div>
                    ) : (
                      <div style={{ fontSize: 12, color: '#e2e8f0' }}>
                        {activeMatch.mode === 'carom'
                          ? '🔴 Luật Carom 3 Băng: Đánh bi chủ chạm 2 bi mục tiêu và các mặt băng để ghi điểm'
                          : '🎯 Luyện tập tự do không giới hạn'}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div style={{ position: 'relative', display: 'flex', justifyContent: 'center' }}>
                <canvas
                  ref={canvasRef}
                  width={DEFAULT_TABLE_BOUNDS.width}
                  height={DEFAULT_TABLE_BOUNDS.height}
                  onMouseMove={handleCanvasMouseMove}
                  onWheel={handleCanvasWheel}
                  onMouseDown={() => {
                    if (isMyTurn && !isSimulating) {
                      chargingRef.current = true;
                      setIsCharging(true);
                    }
                  }}
                  onMouseUp={() => {
                    if (chargingRef.current || isCharging) {
                      chargingRef.current = false;
                      setIsCharging(false);
                      triggerShot();
                    }
                  }}
                  style={{
                    borderRadius: 8,
                    boxShadow: '0 8px 32px rgba(0, 0, 0, 0.65)',
                    cursor: isMyTurn ? 'crosshair' : 'default',
                    maxWidth: '100%',
                    height: 'auto',
                  }}
                />

                {isMyTurn && !isSimulating ? (
                  <div
                    style={{
                      position: 'absolute',
                      bottom: 12,
                      left: '50%',
                      transform: 'translateX(-50%)',
                      background: 'rgba(9, 9, 11, 0.94)',
                      padding: '8px 18px',
                      borderRadius: 14,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 6,
                      border: '1px solid #3f3f46',
                      boxShadow: '0 8px 24px rgba(0, 0, 0, 0.7)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <span style={{ fontSize: 13, fontWeight: 800, color: '#facc15', minWidth: 80 }}>
                        ⚡ Lực: {power}%
                      </span>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        step={1}
                        value={power}
                        onChange={(e) => setPower(Number(e.target.value))}
                        disabled={isSimulating}
                        style={{
                          width: 130,
                          cursor: 'pointer',
                          accentColor: power > 75 ? '#ef4444' : power > 45 ? '#eab308' : '#22c55e',
                        }}
                        title="Kéo thanh trượt để chỉnh lực đánh"
                      />
                      <Button
                        variant="reward"
                        size="sm"
                        onClick={() => triggerShot()}
                        disabled={isSimulating}
                        style={{ padding: '5px 14px', fontWeight: 800 }}
                      >
                        <Zap size={14} /> Đánh Cơ (Space)
                      </Button>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
                      <span style={{ color: '#a1a1aa' }}>Chọn nhanh:</span>
                      {[
                        { label: 'Gõ Nhẹ', val: 25 },
                        { label: 'Vừa', val: 55 },
                        { label: 'Mạnh', val: 80 },
                        { label: 'Max Phá Bi', val: 100 },
                      ].map((preset) => (
                        <button
                          key={preset.val}
                          type="button"
                          onClick={() => setPower(preset.val)}
                          disabled={isSimulating}
                          style={{
                            background: power === preset.val ? '#3f3f46' : '#18181b',
                            border: `1px solid ${power === preset.val ? '#facc15' : '#27272a'}`,
                            color: power === preset.val ? '#facc15' : '#d4d4d8',
                            borderRadius: 4,
                            padding: '1px 7px',
                            cursor: 'pointer',
                            fontSize: 11,
                            fontWeight: 600,
                          }}
                        >
                          {preset.label} ({preset.val}%)
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>

              <div
                className="row"
                style={{
                  justifyContent: 'space-between',
                  marginTop: 12,
                  fontSize: 12,
                  color: '#a1a1aa',
                }}
              >
                <span>
                  💡 <strong>Cách chỉnh lực:</strong> Kéo thanh trượt, chọn nhanh hoặc lăn chuột · Giữ{' '}
                  <strong>Space</strong> để nạp lực mượt mà · <strong>A / D</strong> tinh chỉnh góc ngắm
                </span>
                <span>🏆 CLB Bida H2S Trảng Dài · TP. Biên Hòa</span>
              </div>
            </div>
          )}
        </div>

        {winModal ? (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(0, 0, 0, 0.85)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 8,
              zIndex: 100,
            }}
          >
            <div
              style={{
                background: '#18181b',
                padding: 28,
                borderRadius: 12,
                border: '2px solid #facc15',
                textAlign: 'center',
                maxWidth: 420,
              }}
            >
              <div style={{ fontSize: 44, marginBottom: 8 }}>🏆</div>
              <h3 style={{ margin: '0 0 6px', fontSize: 22, color: '#facc15', fontWeight: 900 }}>
                {winModal.winnerId === net.room?.sessionId
                  ? 'BẠN ĐÃ CHIẾN THẮNG!'
                  : `${winModal.winnerName} THẮNG TRẬN!`}
              </h3>
              <p style={{ color: '#d4d4d8', fontSize: 14, margin: '0 0 16px' }}>{winModal.reason}</p>
              <div className="row" style={{ justifyContent: 'center', gap: 12 }}>
                <Button variant="secondary" onClick={handleLeaveTable}>
                  Rời Bàn
                </Button>
                <Button variant="primary" onClick={handleRematch}>
                  <RefreshCw size={15} /> Đấu Lại Ván Mới
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
