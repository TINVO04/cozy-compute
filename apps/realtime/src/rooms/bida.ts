import { randomUUID } from 'node:crypto';
import type { Client } from '@colyseus/core';
import {
  BALL_RADIUS,
  BIDA_BLOCKERS,
  BIDA_COLS,
  BIDA_ROWS,
  BIDA_SPAWN,
  createBidaShotTracker,
  createCaromRack,
  createStandard8BallRack,
  createStandard9BallRack,
  createStandardPockets,
  DEFAULT_TABLE_BOUNDS,
  getLegalTargetsForGroup,
  getLowestBallId,
  resetCueBallInKitchen,
  stepBilliardsPhysics,
  TILE,
  trackBidaShot,
  validateCuePlacement,
  type BidaBall,
} from '@cozy/game-data';
import { cleanChat } from '../chat.js';
import { BaseRoom, getDeps, type WorldSpec } from './base.js';

const MAX_ACTIVE_TABLES = 24;
const BIDA_PAIR_COOLDOWN_SEC = 180;
const SHOT_CLOCK_MS = 35_000;

export type BidaTableMode = '8ball' | '9ball' | 'carom' | 'practice';

export interface BidaTable {
  id: string;
  matchId?: string;
  name: string;
  mode: BidaTableMode;
  hostId: string;
  hostUserId: string;
  hostName: string;
  guestId?: string;
  guestUserId?: string;
  guestName?: string;
  status: 'waiting' | 'playing' | 'finished';
  turn: string;
  score1: number;
  score2: number;
  shotsCount: number;
  balls: BidaBall[];
  hostGroup?: 'solid' | 'stripe';
  guestGroup?: 'solid' | 'stripe';
  isBreakShot: boolean;
  ballInHand: boolean;
  ballInHandKitchen: boolean;
  calledPocket: number | null;
  turnDeadline: number;
  shooterCueId: number;
  caromCushions: number;
}

interface ActiveShotState {
  shooterId: string;
  shooterCueId: number;
  isBreakShot: boolean;
  calledPocket: number | null;
  elapsed: number;
  ticks: number;
  pocketed: number[];
  pocketedPockets: Map<number, number>;
  scratch: boolean;
  eight: boolean;
  nine: boolean;
  legalTargets: number[];
  tracker: ReturnType<typeof createBidaShotTracker>;
}

const VALID_MODES: readonly BidaTableMode[] = ['8ball', '9ball', 'carom', 'practice'];

function clampSpinValue(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(-1, Math.min(1, value));
}

function parseOptionalSpin(value: unknown): { ok: true; value: number } | { ok: false } {
  if (value === undefined) return { ok: true, value: 0 };
  if (typeof value !== 'number' || !Number.isFinite(value)) return { ok: false };
  return { ok: true, value: clampSpinValue(value) };
}

function parseCalledPocket(value: unknown): { provided: boolean; valid: boolean; value: number | null } {
  if (value === undefined) return { provided: false, valid: true, value: null };
  if (value === null) return { provided: true, valid: true, value: null };
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 5) {
    return { provided: true, valid: true, value };
  }
  return { provided: true, valid: false, value: null };
}

/** Authoritative multiplayer room for CLB Bida H2S Trảng Dài Biên Hòa. */
const STANDARD_POCKETS = createStandardPockets();

export class BidaRoom extends BaseRoom {
  override maxClients = 60;
  private shots = new Map<string, ActiveShotState>();
  private tables = new Map<string, BidaTable>();
  private spectators = new Map<string, string>();

  private isMember(table: BidaTable, sid: string) {
    return table.hostId === sid || table.guestId === sid;
  }

  private hasTable(sid: string) {
    return [...this.tables.values()].some((t) => this.isMember(t, sid));
  }

  private createRackForMode(mode: BidaTableMode): BidaBall[] {
    if (mode === 'carom') return createCaromRack();
    if (mode === '9ball') return createStandard9BallRack();
    return createStandard8BallRack();
  }

  private getShooterCueId(table: BidaTable, sessionId: string): number {
    if (table.mode === 'carom') {
      return sessionId === table.hostId ? 0 : 1;
    }
    return 0;
  }

  private tableStartPayload(table: BidaTable) {
    return {
      ...table,
      foul: false,
      foulReason: null as string | null,
      simulating: this.shots.has(table.id),
    };
  }

  private recompute8BallScores(table: BidaTable) {
    table.score1 = table.hostGroup
      ? table.balls.filter((b) => b.type === table.hostGroup && b.pocketed).length
      : 0;
    table.score2 = table.guestGroup
      ? table.balls.filter((b) => b.type === table.guestGroup && b.pocketed).length
      : 0;
  }

  private respotBallAtFootSpot(balls: BidaBall[], ballId: number) {
    const ball = balls.find((b) => b.id === ballId);
    if (!ball) return;
    const tableWidth = DEFAULT_TABLE_BOUNDS.cushionRight - DEFAULT_TABLE_BOUNDS.cushionLeft;
    const centerY =
      DEFAULT_TABLE_BOUNDS.cushionTop +
      (DEFAULT_TABLE_BOUNDS.cushionBottom - DEFAULT_TABLE_BOUNDS.cushionTop) / 2;

    ball.pocketed = false;
    ball.vx = 0;
    ball.vy = 0;
    if (ball.spinX) ball.spinX = 0;
    if (ball.spinY) ball.spinY = 0;
    ball.x = DEFAULT_TABLE_BOUNDS.cushionLeft + tableWidth * 0.72;
    ball.y = centerY;

    let attempts = 0;
    while (
      attempts < 40 &&
      balls.some(
        (b) => b.id !== ballId && !b.pocketed && Math.hypot(b.x - ball.x, b.y - ball.y) < BALL_RADIUS * 2.15,
      )
    ) {
      attempts++;
      ball.x += BALL_RADIUS * 2.15;
      if (ball.x > DEFAULT_TABLE_BOUNDS.cushionRight - BALL_RADIUS * 2) {
        ball.x = Math.max(
          DEFAULT_TABLE_BOUNDS.cushionLeft + BALL_RADIUS * 2,
          DEFAULT_TABLE_BOUNDS.cushionLeft + tableWidth * 0.72 - attempts * BALL_RADIUS,
        );
        ball.y += attempts % 2 === 0 ? BALL_RADIUS * 2.15 : -BALL_RADIUS * 2.15;
        ball.y = Math.max(
          DEFAULT_TABLE_BOUNDS.cushionTop + BALL_RADIUS * 2,
          Math.min(DEFAULT_TABLE_BOUNDS.cushionBottom - BALL_RADIUS * 2, ball.y),
        );
      }
    }
  }

  protected world(): WorldSpec {
    return {
      width: BIDA_COLS * TILE,
      height: BIDA_ROWS * TILE,
      blockers: BIDA_BLOCKERS,
      spawn: BIDA_SPAWN,
    };
  }

  protected presenceKey() {
    return 'bida:bienhoa';
  }

  override onCreate() {
    this.setup();
    this.state.kind = 'bida';
    this.state.label = 'CLB Bida H2S Trảng Dài Biên Hòa';

    this.onSecureMessage<{ tableId?: string }>(
      'bida:watch',
      { bucket: 'ws.bida.lobby', capacity: 6, refillPerSec: 2, maxBytes: 256 },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        if (!p?.connected) return;
        const table = typeof msg?.tableId === 'string' ? this.tables.get(msg.tableId) : undefined;
        if (!table || this.hasTable(client.sessionId) || table.mode === 'practice') return;
        this.spectators.set(client.sessionId, table.id);
        client.send('bida:table_start', { ...this.tableStartPayload(table), spectating: true });
      },
    );

    this.onSecureMessage(
      'bida:unwatch',
      { bucket: 'ws.bida.lobby', capacity: 6, refillPerSec: 2, maxBytes: 128 },
      (client) => {
        this.spectators.delete(client.sessionId);
      },
    );

    this.onSecureMessage(
      'bida:get_tables',
      { bucket: 'ws.bida.lobby', capacity: 6, refillPerSec: 2, maxBytes: 128 },
      (client) => {
        const p = this.state.players.get(client.sessionId);
        if (!p?.connected) return;
        client.send('bida:tables_update', this.getTableSummaries());
        const table = [...this.tables.values()].find((t) => this.isMember(t, client.sessionId));
        if (table) client.send('bida:table_start', this.tableStartPayload(table));
      },
    );

    this.onSecureMessage<{ name?: string; mode?: BidaTableMode }>(
      'bida:create_table',
      { bucket: 'ws.bida.lobby', capacity: 6, refillPerSec: 2, maxBytes: 256 },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        if (!p?.connected || this.hasTable(client.sessionId) || !msg || typeof msg !== 'object') return;
        if (this.tables.size >= MAX_ACTIVE_TABLES) {
          client.send('notice', { kind: 'warning', text: 'Tất cả bàn bida đều đang có người chơi.' });
          return;
        }
        if (msg.mode !== undefined && !VALID_MODES.includes(msg.mode)) return;
        if (msg.name !== undefined && typeof msg.name !== 'string') return;

        const tableId = `table_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
        const mode: BidaTableMode = msg.mode ?? '8ball';
        const cleaned = msg.name ? cleanChat(msg.name, 30) : '';
        const name = cleaned || `Bàn của ${p.name}`;

        const isPractice = mode === 'practice';
        const balls = this.createRackForMode(mode);

        const table: BidaTable = {
          id: tableId,
          matchId: randomUUID(),
          name,
          mode,
          hostId: client.sessionId,
          hostUserId: p.userId,
          hostName: p.name,
          status: isPractice ? 'playing' : 'waiting',
          turn: client.sessionId,
          score1: 0,
          score2: 0,
          shotsCount: 0,
          balls,
          isBreakShot: true,
          ballInHand: false,
          ballInHandKitchen: false,
          calledPocket: null,
          turnDeadline: 0,
          shooterCueId: 0,
          caromCushions: 0,
        };

        this.tables.set(tableId, table);
        client.send('bida:table_joined', table);
        this.broadcastTablesUpdate();
      },
    );

    this.onSecureMessage<{ tableId?: string }>(
      'bida:join_table',
      { bucket: 'ws.bida.lobby', capacity: 6, refillPerSec: 2, maxBytes: 256 },
      (client, msg) => {
        if (!msg || typeof msg.tableId !== 'string') return;
        const table = this.tables.get(msg.tableId);
        const p = this.state.players.get(client.sessionId);
        if (
          !table ||
          !p?.connected ||
          table.hostUserId === p.userId ||
          table.mode === 'practice' ||
          table.status !== 'waiting' ||
          this.hasTable(client.sessionId)
        )
          return;

        table.guestId = client.sessionId;
        table.guestUserId = p.userId;
        table.guestName = p.name;
        table.status = 'playing';
        table.matchId = randomUUID();
        table.shotsCount = 0;
        table.score1 = 0;
        table.score2 = 0;
        table.hostGroup = undefined;
        table.guestGroup = undefined;
        table.balls = this.createRackForMode(table.mode);
        table.turn = table.hostId;
        table.isBreakShot = true;
        table.ballInHand = false;
        table.ballInHandKitchen = false;
        table.calledPocket = null;
        table.shooterCueId = this.getShooterCueId(table, table.turn);
        table.caromCushions = 0;
        table.turnDeadline = Date.now() + SHOT_CLOCK_MS;

        this.sendToTable(table, 'bida:table_start', this.tableStartPayload(table));
        this.broadcastTablesUpdate();
      },
    );

    this.onSecureMessage<{ tableId?: string }>(
      'bida:leave_table',
      { bucket: 'ws.bida.lobby', capacity: 6, refillPerSec: 2, maxBytes: 256 },
      (client, msg) => {
        if (!msg || typeof msg.tableId !== 'string') return;
        this.handlePlayerLeaveTable(client.sessionId, msg.tableId);
      },
    );

    this.onSecureMessage<{
      tableId?: string;
      angle?: number;
      power?: number;
      spinX?: number;
      spinY?: number;
      calledPocket?: number | null;
    }>(
      'bida:aim',
      { bucket: 'ws.bida.aim', capacity: 20, refillPerSec: 15, maxBytes: 384, rejectNonFinite: false },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        if (
          !p?.connected ||
          !msg ||
          typeof msg.tableId !== 'string' ||
          typeof msg.angle !== 'number' ||
          !Number.isFinite(msg.angle)
        )
          return;
        if (msg.power !== undefined && (typeof msg.power !== 'number' || !Number.isFinite(msg.power))) return;
        const spinXRes = parseOptionalSpin(msg.spinX);
        const spinYRes = parseOptionalSpin(msg.spinY);
        const pocketRes = parseCalledPocket(msg.calledPocket);
        if (!spinXRes.ok || !spinYRes.ok || !pocketRes.valid) return;

        const table = this.tables.get(msg.tableId);
        if (
          !table ||
          table.status !== 'playing' ||
          !this.isMember(table, client.sessionId) ||
          table.turn !== client.sessionId ||
          this.shots.has(table.id)
        )
          return;

        if (pocketRes.provided) {
          table.calledPocket = pocketRes.value;
        }

        const power = msg.power !== undefined ? Math.min(100, Math.max(1, msg.power)) : undefined;
        const aimPayload = {
          angle: msg.angle,
          ...(power !== undefined ? { power } : {}),
          spinX: spinXRes.value,
          spinY: spinYRes.value,
          calledPocket: table.calledPocket,
        };

        const opponent = client.sessionId === table.hostId ? table.guestId : table.hostId;
        for (const c of this.clients) {
          if (c.sessionId === opponent || this.spectators.get(c.sessionId) === table.id) {
            c.send('bida:opponent_aim', aimPayload);
          }
        }
      },
    );

    this.onSecureMessage<{ tableId?: string; x?: number; y?: number }>(
      'bida:place_cue',
      { bucket: 'ws.bida.aim', capacity: 15, refillPerSec: 10, maxBytes: 256, rejectNonFinite: false },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        if (
          !p?.connected ||
          !msg ||
          typeof msg.tableId !== 'string' ||
          typeof msg.x !== 'number' ||
          typeof msg.y !== 'number' ||
          !Number.isFinite(msg.x) ||
          !Number.isFinite(msg.y)
        )
          return;

        const table = this.tables.get(msg.tableId);
        if (
          !table ||
          table.status !== 'playing' ||
          table.mode === 'carom' ||
          !this.isMember(table, client.sessionId) ||
          table.turn !== client.sessionId ||
          !table.ballInHand ||
          this.shots.has(table.id)
        )
          return;

        const check = validateCuePlacement(
          msg.x,
          msg.y,
          table.balls,
          DEFAULT_TABLE_BOUNDS,
          table.ballInHandKitchen,
          0,
        );
        if (!check.valid) {
          client.send('notice', { kind: 'warning', text: check.reason ?? 'Vị trí đặt bi cái không hợp lệ!' });
          return;
        }

        const cue = table.balls.find((b) => b.id === 0);
        if (!cue) return;
        cue.pocketed = false;
        cue.x = msg.x;
        cue.y = msg.y;
        cue.vx = 0;
        cue.vy = 0;
        cue.spinX = 0;
        cue.spinY = 0;

        this.sendToTable(table, 'bida:cue_placed', {
          shooterId: client.sessionId,
          x: cue.x,
          y: cue.y,
          balls: table.balls,
          ballInHand: true,
          ballInHandKitchen: table.ballInHandKitchen,
        });
      },
    );

    this.onSecureMessage<{
      tableId?: string;
      angle?: number;
      power?: number;
      spinX?: number;
      spinY?: number;
      calledPocket?: number | null;
    }>(
      'bida:shot',
      { bucket: 'ws.bida.shot', capacity: 4, refillPerSec: 1.5, maxBytes: 384, rejectNonFinite: false },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        if (
          !p?.connected ||
          !msg ||
          typeof msg.tableId !== 'string' ||
          typeof msg.angle !== 'number' ||
          typeof msg.power !== 'number' ||
          !Number.isFinite(msg.angle) ||
          !Number.isFinite(msg.power)
        )
          return;
        const spinXRes = parseOptionalSpin(msg.spinX);
        const spinYRes = parseOptionalSpin(msg.spinY);
        const pocketRes = parseCalledPocket(msg.calledPocket);
        if (!spinXRes.ok || !spinYRes.ok || !pocketRes.valid) return;

        const table = this.tables.get(msg.tableId);
        if (
          !table ||
          table.status !== 'playing' ||
          !this.isMember(table, client.sessionId) ||
          table.turn !== client.sessionId ||
          this.shots.has(table.id)
        )
          return;

        const shooterCueId = this.getShooterCueId(table, client.sessionId);
        const cue = table.balls.find((b) => b.id === shooterCueId && !b.pocketed);
        if (!cue) return;

        if (pocketRes.provided) {
          table.calledPocket = pocketRes.value;
        }

        const power = Math.min(100, Math.max(1, msg.power));
        const angle = msg.angle % (Math.PI * 2);
        const spinX = spinXRes.value;
        const spinY = spinYRes.value;
        const group = client.sessionId === table.hostId ? table.hostGroup : table.guestGroup;

        let legalTargets: number[];
        if (table.mode === 'carom') {
          legalTargets = [0, 1, 2].filter((id) => id !== shooterCueId);
        } else if (table.mode === '9ball') {
          const lowest = getLowestBallId(table.balls);
          legalTargets = lowest !== null ? [lowest] : [];
        } else {
          legalTargets = getLegalTargetsForGroup(table.balls, group ?? null);
        }

        table.shotsCount++;
        table.ballInHand = false;
        table.ballInHandKitchen = false;
        table.shooterCueId = shooterCueId;
        table.caromCushions = 0;

        this.shots.set(table.id, {
          shooterId: client.sessionId,
          shooterCueId,
          isBreakShot: table.isBreakShot,
          calledPocket: table.calledPocket,
          elapsed: 0,
          ticks: 0,
          pocketed: [],
          pocketedPockets: new Map<number, number>(),
          scratch: false,
          eight: false,
          nine: false,
          legalTargets,
          tracker: createBidaShotTracker(shooterCueId),
        });

        this.sendToTable(table, 'bida:shot_executed', {
          shooterId: client.sessionId,
          shooterCueId,
          angle,
          power,
          spinX,
          spinY,
          calledPocket: table.calledPocket,
        });

        const force = 4 + (power / 100) * 32;
        cue.vx = Math.cos(angle) * force;
        cue.vy = Math.sin(angle) * force;
        cue.spinX = spinX;
        cue.spinY = spinY;
      },
    );

    // Client settlement claims are ignored. Only tick() can resolve a shot.
    this.onSecureMessage(
      'bida:shot_settled',
      { bucket: 'ws.bida.lobby', capacity: 4, refillPerSec: 1, maxBytes: 512 },
      () => undefined,
    );

    this.onSecureMessage<{ tableId?: string }>(
      'bida:rematch',
      { bucket: 'ws.bida.lobby', capacity: 6, refillPerSec: 2, maxBytes: 256 },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        if (!p?.connected || !msg || typeof msg.tableId !== 'string') return;
        const table = this.tables.get(msg.tableId);
        if (
          !table ||
          !this.isMember(table, client.sessionId) ||
          this.shots.has(table.id) ||
          (table.mode !== 'practice' && table.status !== 'finished') ||
          (table.mode !== 'practice' && !table.guestId)
        )
          return;

        table.balls = this.createRackForMode(table.mode);
        table.status = 'playing';
        table.matchId = randomUUID();
        table.score1 = 0;
        table.score2 = 0;
        table.shotsCount = 0;
        table.turn = table.hostId;
        table.hostGroup = undefined;
        table.guestGroup = undefined;
        table.isBreakShot = true;
        table.ballInHand = false;
        table.ballInHandKitchen = false;
        table.calledPocket = null;
        table.shooterCueId = this.getShooterCueId(table, table.turn);
        table.caromCushions = 0;
        table.turnDeadline = table.mode === 'practice' ? 0 : Date.now() + SHOT_CLOCK_MS;

        this.sendToTable(table, 'bida:table_start', this.tableStartPayload(table));
        this.broadcastTablesUpdate();
      },
    );
  }

  protected override tick(dtMs: number) {
    super.tick(dtMs);

    // 1. Advance active shot physics simulations
    for (const [id, shot] of this.shots) {
      const table = this.tables.get(id);
      if (!table || table.status !== 'playing') {
        this.shots.delete(id);
        continue;
      }
      shot.elapsed += Math.min(dtMs, 250);
      while (shot.elapsed >= 16) {
        shot.elapsed -= 16;
        const step = stepBilliardsPhysics(
          table.balls,
          DEFAULT_TABLE_BOUNDS,
          table.mode === 'carom' ? [] : STANDARD_POCKETS,
        );
        trackBidaShot(shot.tracker, step);

        if (step.pocketedDetails && step.pocketedDetails.length > 0) {
          for (const detail of step.pocketedDetails) {
            const { ballId, pocketIndex } = detail;
            if (ballId === shot.shooterCueId) {
              shot.scratch = true;
            } else if (ballId === 8) {
              shot.eight = true;
              shot.pocketedPockets.set(8, pocketIndex);
              if (table.mode === '9ball') shot.pocketed.push(8);
            } else {
              if (ballId === 9) shot.nine = true;
              shot.pocketed.push(ballId);
              shot.pocketedPockets.set(ballId, pocketIndex);
            }
          }
        } else {
          for (const ballId of step.pocketedThisStep) {
            if (ballId === shot.shooterCueId) {
              shot.scratch = true;
            } else if (ballId === 8) {
              shot.eight = true;
              if (table.mode === '9ball') shot.pocketed.push(8);
            } else {
              if (ballId === 9) shot.nine = true;
              shot.pocketed.push(ballId);
            }
          }
        }

        if (!step.anyMoving || ++shot.ticks >= 1600) {
          table.balls.forEach((b) => {
            b.vx = 0;
            b.vy = 0;
            if (b.spinX) b.spinX = 0;
            if (b.spinY) b.spinY = 0;
          });
          this.shots.delete(id);
          this.settleShot(table, shot);
          break;
        }
      }
    }

    // 2. Enforce 35-second authoritative shot clock on idle multiplayer turns
    const now = Date.now();
    for (const table of this.tables.values()) {
      if (
        table.status !== 'playing' ||
        table.mode === 'practice' ||
        this.shots.has(table.id) ||
        table.turnDeadline <= 0 ||
        now < table.turnDeadline
      ) {
        continue;
      }

      const nextTurn = table.turn === table.hostId ? (table.guestId ?? table.hostId) : table.hostId;
      table.turn = nextTurn;
      table.isBreakShot = false;
      table.calledPocket = null;
      table.caromCushions = 0;
      table.shooterCueId = this.getShooterCueId(table, nextTurn);
      table.ballInHand = table.mode !== 'carom';
      table.ballInHandKitchen = false;
      table.turnDeadline = now + SHOT_CLOCK_MS;

      const foulReason =
        table.mode === 'carom'
          ? 'Hết giờ 35 giây — Chuyển lượt cho đối thủ!'
          : 'Hết giờ 35 giây — Đối thủ được đặt bi tự do!';

      this.sendToTable(table, 'bida:turn_changed', {
        turn: table.turn,
        scores: { score1: table.score1, score2: table.score2 },
        scratch: false,
        foul: true,
        foulReason,
        ballInHand: table.ballInHand,
        ballInHandKitchen: table.ballInHandKitchen,
        isBreakShot: table.isBreakShot,
        shooterCueId: table.shooterCueId,
        caromCushions: table.caromCushions,
        turnDeadline: table.turnDeadline,
        calledPocket: table.calledPocket,
        balls: table.balls,
        hostGroup: table.hostGroup,
        guestGroup: table.guestGroup,
      });
    }
  }

  private settleShot(table: BidaTable, shot: ActiveShotState) {
    const shooterId = shot.shooterId;
    const isHost = shooterId === table.hostId;
    const opponentId = isHost ? table.guestId : table.hostId;
    const shooterName = isHost ? table.hostName : (table.guestName ?? 'Khách');
    const opponentName = isHost ? (table.guestName ?? 'Khách') : table.hostName;

    table.isBreakShot = false;
    table.calledPocket = null;

    // --- CAROM 3-BĂNG ---
    if (table.mode === 'carom') {
      const point = shot.tracker.caromPoint ? 1 : 0;
      table.caromCushions = shot.tracker.cushions;
      if (isHost) table.score1 += point;
      else table.score2 += point;

      if (!point) {
        table.turn = opponentId ?? table.hostId;
      }
      table.shooterCueId = this.getShooterCueId(table, table.turn);
      table.ballInHand = false;
      table.ballInHandKitchen = false;
      table.turnDeadline = Date.now() + SHOT_CLOCK_MS;

      if (table.score1 >= 10 || table.score2 >= 10) {
        table.status = 'finished';
        this.sendToTable(table, 'bida:game_over', {
          winnerId: shooterId,
          winnerName: shooterName,
          reason: 'Đạt 10 điểm carom 3 băng.',
        });
        this.broadcastTablesUpdate();
      } else {
        this.sendToTable(table, 'bida:turn_changed', {
          turn: table.turn,
          scores: { score1: table.score1, score2: table.score2 },
          scratch: false,
          foul: false,
          foulReason: null,
          ballInHand: false,
          ballInHandKitchen: false,
          isBreakShot: false,
          shooterCueId: table.shooterCueId,
          caromCushions: table.caromCushions,
          turnDeadline: table.turnDeadline,
          calledPocket: null,
          balls: table.balls,
        });
      }
      return;
    }

    // --- PRACTICE MODE ---
    if (table.mode === 'practice') {
      if (shot.scratch) {
        resetCueBallInKitchen(DEFAULT_TABLE_BOUNDS, table.balls);
      }
      table.score1 += shot.pocketed.length;
      table.ballInHand = shot.scratch;
      table.ballInHandKitchen = false;
      table.shooterCueId = 0;
      table.turnDeadline = 0;
      this.sendToTable(table, 'bida:turn_changed', {
        turn: shooterId,
        scores: { score1: table.score1, score2: 0 },
        scratch: shot.scratch,
        foul: shot.scratch,
        foulReason: shot.scratch ? 'Bi cái rơi lỗ (Scratch)!' : null,
        ballInHand: table.ballInHand,
        ballInHandKitchen: false,
        isBreakShot: false,
        shooterCueId: 0,
        caromCushions: 0,
        turnDeadline: 0,
        calledPocket: null,
        balls: table.balls,
      });
      return;
    }

    // --- 9-BALL PRO RULES ---
    if (table.mode === '9ball') {
      let foul = false;
      let foulReason: string | null = null;
      const lowestTarget = shot.legalTargets[0];

      if (shot.scratch) {
        foul = true;
        foulReason = 'Bi cái rơi lỗ (Scratch) — Đối thủ được đặt bi tự do!';
      } else if (shot.tracker.firstHit === undefined) {
        foul = true;
        foulReason = 'Không chạm bi mục tiêu thấp nhất — Đối thủ được đặt bi tự do!';
      } else if (!shot.legalTargets.includes(shot.tracker.firstHit)) {
        foul = true;
        foulReason = `Chạm sai bi (phải chạm bi số ${lowestTarget ?? 1} trước) — Đối thủ được đặt bi tự do!`;
      } else if (!shot.isBreakShot && shot.pocketed.length === 0 && !shot.tracker.anyCushionAfterContact) {
        foul = true;
        foulReason = 'Không có bi vào lỗ và không có bi chạm băng sau va chạm — Đối thủ được đặt bi tự do!';
      }

      if (shot.nine) {
        if (!foul) {
          if (isHost) table.score1 += shot.pocketed.length;
          else table.score2 += shot.pocketed.length;
          table.status = 'finished';
          this.sendToTable(table, 'bida:game_over', {
            winnerId: shooterId,
            winnerName: shooterName,
            reason: `${shooterName} đưa bi số 9 vào lỗ hợp lệ và giành chiến thắng!`,
          });
          this.broadcastTablesUpdate();
          return;
        }
        // 9-ball potted on a foul -> re-spot at foot spot!
        this.respotBallAtFootSpot(table.balls, 9);
      }

      if (shot.scratch) {
        resetCueBallInKitchen(DEFAULT_TABLE_BOUNDS, table.balls);
      }

      if (!foul && shot.pocketed.length > 0) {
        if (isHost) table.score1 += shot.pocketed.length;
        else table.score2 += shot.pocketed.length;
      }

      const keepTurn = !foul && shot.pocketed.length > 0;
      table.turn = keepTurn ? shooterId : (opponentId ?? table.hostId);
      table.ballInHand = foul;
      table.ballInHandKitchen = false;
      table.shooterCueId = 0;
      table.turnDeadline = Date.now() + SHOT_CLOCK_MS;

      this.sendToTable(table, 'bida:turn_changed', {
        turn: table.turn,
        scores: { score1: table.score1, score2: table.score2 },
        scratch: shot.scratch,
        foul,
        foulReason,
        ballInHand: table.ballInHand,
        ballInHandKitchen: table.ballInHandKitchen,
        isBreakShot: false,
        shooterCueId: 0,
        caromCushions: 0,
        turnDeadline: table.turnDeadline,
        calledPocket: null,
        balls: table.balls,
      });
      return;
    }

    // --- WPA 8-BALL PRO RULES ---
    let foul = false;
    let foulReason: string | null = null;
    const pocketedObj = shot.pocketed.filter((id) => id > 0 && id !== 8);

    if (shot.scratch) {
      foul = true;
      foulReason = 'Bi cái rơi lỗ (Scratch) — Đối thủ được đặt bi tự do!';
    } else if (shot.tracker.firstHit === undefined) {
      foul = true;
      foulReason = shot.isBreakShot
        ? 'Không chạm bi nào khi phá bi — Đối thủ được đặt bi tự do!'
        : 'Không chạm bi mục tiêu nào — Đối thủ được đặt bi tự do!';
    } else if (!shot.legalTargets.includes(shot.tracker.firstHit)) {
      foul = true;
      foulReason =
        shot.tracker.firstHit === 8
          ? 'Chạm bi số 8 trái luật — Đối thủ được đặt bi tự do!'
          : 'Chạm sai nhóm bi — Đối thủ được đặt bi tự do!';
    } else if (
      !shot.isBreakShot &&
      pocketedObj.length === 0 &&
      !shot.eight &&
      !shot.tracker.anyCushionAfterContact
    ) {
      foul = true;
      foulReason = 'Không có bi vào lỗ và không có bi chạm băng sau va chạm — Đối thủ được đặt bi tự do!';
    }

    // 8-Ball dropped on the BREAK shot -> re-spot on foot spot (never instant loss!)
    if (shot.isBreakShot && shot.eight) {
      this.respotBallAtFootSpot(table.balls, 8);
    }

    // Group assignment ONLY on non-break legal shot when table is still open
    if (!shot.isBreakShot && !foul && !table.hostGroup && pocketedObj.length > 0) {
      const firstObjId = pocketedObj[0]!;
      const shooterGroup: 'solid' | 'stripe' = firstObjId <= 7 ? 'solid' : 'stripe';
      const oppGroup: 'solid' | 'stripe' = shooterGroup === 'solid' ? 'stripe' : 'solid';
      if (isHost) {
        table.hostGroup = shooterGroup;
        table.guestGroup = oppGroup;
      } else {
        table.guestGroup = shooterGroup;
        table.hostGroup = oppGroup;
      }
    }

    const shooterGroup = isHost ? table.hostGroup : table.guestGroup;

    // 8-Ball win/loss & Call Pocket (only on non-break shots)
    if (!shot.isBreakShot && shot.eight) {
      const remainingOwnBalls = shooterGroup
        ? table.balls.filter((b) => b.type === shooterGroup && !b.pocketed).length
        : 999;
      const eightPocket = shot.pocketedPockets.get(8);
      const wrongCalledPocket =
        shot.calledPocket !== null && eightPocket !== undefined && eightPocket !== shot.calledPocket;

      this.recompute8BallScores(table);

      if (remainingOwnBalls > 0 || shot.scratch || foul || !shooterGroup || !shot.legalTargets.includes(8)) {
        table.status = 'finished';
        this.sendToTable(table, 'bida:game_over', {
          winnerId: opponentId ?? '',
          winnerName: opponentName,
          reason: `${shooterName} làm rơi bi số 8 trái luật hoặc khi chưa dọn sạch nhóm bi! ${opponentName} thắng cuộc!`,
        });
      } else if (wrongCalledPocket) {
        table.status = 'finished';
        this.sendToTable(table, 'bida:game_over', {
          winnerId: opponentId ?? '',
          winnerName: opponentName,
          reason: `${shooterName} đưa bi số 8 vào sai lỗ đã báo! ${opponentName} thắng cuộc!`,
        });
      } else {
        table.status = 'finished';
        this.sendToTable(table, 'bida:game_over', {
          winnerId: shooterId,
          winnerName: shooterName,
          reason: `${shooterName} xuất sắc dọn sạch toàn bộ nhóm bi và đưa bi số 8 vào lỗ thành công!`,
        });
      }
      this.broadcastTablesUpdate();
      return;
    }

    // Scratch handling: reset cue ball to kitchen
    if (shot.scratch) {
      resetCueBallInKitchen(DEFAULT_TABLE_BOUNDS, table.balls);
    }

    // Accurate 8-Ball group scoring (never crediting opponent's pocketed balls)
    this.recompute8BallScores(table);

    // Turn continuation
    let legallyPocketedOwn = false;
    if (!foul) {
      if (shot.isBreakShot) {
        legallyPocketedOwn = pocketedObj.length > 0 || shot.eight;
      } else if (shooterGroup) {
        legallyPocketedOwn = pocketedObj.some((id) => {
          const b = table.balls.find((ball) => ball.id === id);
          return b?.type === shooterGroup;
        });
      } else {
        legallyPocketedOwn = pocketedObj.length > 0;
      }
    }

    const nextTurn = foul || !legallyPocketedOwn ? (opponentId ?? table.hostId) : shooterId;
    table.turn = nextTurn;
    table.ballInHand = foul;
    table.ballInHandKitchen = shot.isBreakShot && shot.scratch;
    table.shooterCueId = 0;
    table.turnDeadline = Date.now() + SHOT_CLOCK_MS;

    this.sendToTable(table, 'bida:turn_changed', {
      turn: nextTurn,
      scores: { score1: table.score1, score2: table.score2 },
      scratch: shot.scratch,
      foul,
      foulReason,
      ballInHand: table.ballInHand,
      ballInHandKitchen: table.ballInHandKitchen,
      isBreakShot: table.isBreakShot,
      shooterCueId: table.shooterCueId,
      caromCushions: 0,
      turnDeadline: table.turnDeadline,
      calledPocket: table.calledPocket,
      balls: table.balls,
      hostGroup: table.hostGroup,
      guestGroup: table.guestGroup,
    });
  }

  override async onLeave(client: Client, consented: boolean) {
    this.spectators.delete(client.sessionId);
    await super.onLeave(client, consented);
    if (this.state.players.has(client.sessionId)) return;
    for (const [tableId] of this.tables) {
      this.handlePlayerLeaveTable(client.sessionId, tableId);
    }
  }

  private handlePlayerLeaveTable(sessionId: string, tableId: string) {
    const table = this.tables.get(tableId);
    if (!table) return;

    if (!this.isMember(table, sessionId)) return;
    this.shots.delete(tableId);

    if (table.hostId === sessionId) {
      if (table.status === 'playing' && table.guestId) {
        table.status = 'finished';
        this.sendToTable(
          table,
          'bida:game_over',
          {
            winnerId: table.guestId,
            winnerName: table.guestName ?? 'Bạn',
            reason: `${table.hostName} đã rời trận đấu. ${table.guestName ?? 'Bạn'} thắng do đối thủ bỏ cuộc!`,
          },
          sessionId,
        );
      }
      this.tables.delete(tableId);
      // Clean up spectators watching the removed table to prevent stale map leaks.
      for (const [specSid, watchedId] of this.spectators) {
        if (watchedId === tableId) this.spectators.delete(specSid);
      }
      this.broadcastTablesUpdate();
    } else if (table.guestId === sessionId) {
      const wasPlaying = table.status === 'playing';
      if (wasPlaying) {
        table.status = 'finished';
        this.sendToTable(
          table,
          'bida:game_over',
          {
            winnerId: table.hostId,
            winnerName: table.hostName,
            reason: `${table.guestName} đã rời trận đấu. ${table.hostName} thắng do đối thủ bỏ cuộc!`,
          },
          sessionId,
        );
      }
      table.guestId = undefined;
      table.guestName = undefined;
      table.guestUserId = undefined;
      table.status = 'waiting';
      table.balls = this.createRackForMode(table.mode);
      table.turn = table.hostId;
      table.score1 = 0;
      table.score2 = 0;
      table.shotsCount = 0;
      table.hostGroup = undefined;
      table.guestGroup = undefined;
      table.isBreakShot = true;
      table.ballInHand = false;
      table.ballInHandKitchen = false;
      table.calledPocket = null;
      table.turnDeadline = 0;
      table.shooterCueId = 0;
      table.caromCushions = 0;
      // Only send table_start when resetting a non-playing lobby so we never wipe Host's forfeit winModal.
      if (!wasPlaying) {
        this.sendToTable(table, 'bida:table_start', this.tableStartPayload(table));
      }
      this.broadcastTablesUpdate();
    }
  }

  private async persistOfficialResult(
    table: BidaTable,
    result: {
      id: string;
      hostId: string;
      guestId: string;
      winnerId: string;
      mode: '8ball' | 'carom';
    },
  ) {
    // Anti-win-trading: require at least 2 shots in a match and enforce a 3-minute same-pair cooldown.
    if (table.shotsCount < 2 || result.hostId === result.guestId) return;
    const redis = getDeps()?.redis;
    if (redis && typeof redis.set === 'function') {
      try {
        const pairKey = `bida:pair:${[result.hostId, result.guestId].sort().join(':')}`;
        const acquired = await redis.set(pairKey, '1', 'EX', BIDA_PAIR_COOLDOWN_SEC, 'NX');
        if (!acquired) return;
      } catch {
        // Proceed if Redis temporarily unavailable
      }
    }
    void getDeps()
      .api.bidaResult(result)
      .catch(() => {
        this.clock.setTimeout(() => {
          void getDeps()
            .api.bidaResult(result)
            .catch((error) => console.error('bida result persistence failed', error));
        }, 2000);
      });
  }

  private sendToTable(table: BidaTable, event: string, payload: unknown, excludeSessionId?: string) {
    if (event === 'bida:game_over' && table.mode !== 'practice' && table.guestUserId && table.matchId) {
      const winner = (payload as { winnerId: string }).winnerId;
      if (winner === table.hostId || winner === table.guestId) {
        // DB bida_matches CHECK constraint strictly accepts '8ball' | 'carom'; map '9ball' -> '8ball'.
        const persistMode: '8ball' | 'carom' = table.mode === 'carom' ? 'carom' : '8ball';
        const result = {
          id: table.matchId,
          hostId: table.hostUserId,
          guestId: table.guestUserId,
          winnerId: winner === table.hostId ? table.hostUserId : table.guestUserId,
          mode: persistMode,
        };
        void this.persistOfficialResult(table, result);
      }
    }
    for (const c of this.clients) {
      if (excludeSessionId && c.sessionId === excludeSessionId) continue;
      if (
        c.sessionId === table.hostId ||
        (table.guestId && c.sessionId === table.guestId) ||
        this.spectators.get(c.sessionId) === table.id
      ) {
        c.send(
          event,
          event === 'bida:table_start' && this.spectators.get(c.sessionId) === table.id
            ? { ...(payload as Record<string, unknown>), spectating: true }
            : payload,
        );
      }
    }
  }

  private broadcastTablesUpdate() {
    const summaries = this.getTableSummaries();
    for (const c of this.clients) {
      c.send('bida:tables_update', summaries);
    }
  }

  private getTableSummaries() {
    return Array.from(this.tables.values()).map((t) => ({
      id: t.id,
      name: t.name,
      mode: t.mode,
      hostId: t.hostId,
      hostName: t.hostName,
      guestId: t.guestId,
      guestName: t.guestName,
      status: t.status,
      score1: t.score1,
      score2: t.score2,
      turn: t.turn,
    }));
  }
}
