import { randomUUID } from 'node:crypto';
import { ClientState, Room, ServerError, type AuthContext, type Client } from '@colyseus/core';
import {
  AuthoritativeMovement,
  canAct,
  drawCharge,
  DRAWN_PACE,
  guardPace,
  isDrawnShot,
  isPersonAct,
  SECRET_COOLDOWN_MS,
  swordStyle,
  PLAYER_SPEED,
  TICK_RATE,
  BELLY,
  bellySpeed,
  STINK_MS,
  MAX_PILES_PER_PLAYER,
  MAX_PILES_PER_ROOM,
  PILE_FREE_PLACES,
  POOP_CLEAN_RADIUS_PX,
  SPOT_POOP_CHANNEL_MS,
  withinCleanRange,
  type Rect,
} from '@cozy/game-data';
import type { Redis } from 'ioredis';
import type { ApiClient, SessionInfo } from '../api.js';
import { cleanChat, EMOTES, normalizeForDuplicateCheck, type Emote } from '../chat.js';
import { PileState, PlayerState, RoomState } from '../schema.js';
import { getSecurityConfig, resolveClientIp, WS_CLOSE } from '../security/config.js';
import {
  ClientSecurityTracker,
  inspectPayload,
  isPlainObject,
  isSafeId,
  type BucketSpec,
  type PayloadCheckOptions,
} from '../security/guard.js';
import {
  applyTempMute,
  checkIpBlocked,
  checkUserBlocked,
  checkUserMuted,
  recordStrikeAndMaybeBlock,
  remainingSeconds,
  reportRealtimeSecurityEvent,
} from '../security/redis-security.js';
import { getConnectionRegistry } from '../security/transport.js';

export interface Deps {
  api: ApiClient;
  redis: Redis;
}

let deps: Deps;
export function setDeps(d: Deps) {
  deps = d;
}
export function getDeps(): Deps {
  return deps;
}

let latestWeather: unknown = null;
export function setLatestWeather(w: unknown) {
  latestWeather = w;
}
export function getLatestWeather(): unknown {
  return latestWeather;
}

export interface AuthenticatedSession extends SessionInfo {
  _clientIp?: string;
  _lastRoom?: string | null;
}

export interface ClientData {
  session: AuthenticatedSession;
  ip: string;
  movement: AuthoritativeMovement;
  mutedSet: Set<string>;
  lastChatAt: number[];
  lastMoveAt: number;
  inputCount: number;
  inputWindowStart: number;
  security: ClientSecurityTracker;
  /** The belly is counting down to a bang. */
  urgent?: boolean;
  /** When the player last sat down. */
  satAt?: number;
}

/** Until when each player reeks. Kept outside the rooms, so that walking through a door is no cure. */
const stinkUntil = new Map<string, number>();

export interface WorldSpec {
  width: number;
  height: number;
  blockers: Rect[];
  spawn: { x: number; y: number };
}

export interface SecureMessageOptions {
  bucket: string;
  capacity: number;
  refillPerSec: number;
  maxBytes?: number;
  maxDepth?: number;
  requirePlainObject?: boolean;
  rejectNonFinite?: boolean;
  strikeWeight?: number;
}

export interface SecurityCooldownPayload {
  kind: 'muted' | 'rate_limited' | 'ws_flood';
  retryAfterSec: number;
  bucket?: string;
  text: string;
}

const MAX_MUTE_LIST = 200;
const FIXED_SIM_STEP_MS = Math.round(1000 / TICK_RATE);
const MAX_SIM_DT_MS = 250;
const MAX_SIM_SUBSTEPS = 3;

function safeRedisCall(promise: Promise<unknown> | undefined) {
  if (promise && typeof promise.catch === 'function') {
    promise.catch(() => undefined);
  }
}

/** Shared authoritative movement, chat, anti-spam/anti-DDoS guards and presence for all rooms. */
export abstract class BaseRoom extends Room<RoomState> {
  protected abstract world(): WorldSpec;
  protected abstract presenceKey(): string;
  protected positionsPublished = new Map<string, { at: number; x: number; y: number }>();
  protected presencePublished = new Map<string, number>();
  protected data = new Map<string, ClientData>();
  /** Fallback security trackers when unit tests bypass setup()/onJoin(). */
  private fallbackTrackers = new Map<string, ClientSecurityTracker>();
  /** userId -> sessionId, so reconnecting from a new tab replaces the old one. */
  private byUser = new Map<string, string>();
  /** sessionId -> Client for O(1) lookup under high CCU instead of O(N) clients.find(). */
  private bySession = new Map<string, Client>();
  /** Sessions forcefully kicked/banned so onLeave() NEVER grants allowReconnection(). */
  protected kickedSessions = new Set<string>();
  /** Sessions that successfully reconnected during BaseRoom.onLeave() grace window. */
  protected reconnectedSessions = new Set<string>();
  /** How long somebody whose line has dropped may come back to the same place. */
  protected graceSeconds = 20;
  /** Monotonic local simulation clock; flushed to RoomState only on state changes or 1Hz heartbeat. */
  private simTimeAcc = 0;
  /** Fixed-step accumulator centered at half-step so Windows 15.6ms timer jitter never causes 0-2-0-2 beat oscillation. */
  private simStepAcc = FIXED_SIM_STEP_MS * 0.5;
  /** Shared room-wide 250ms tick bucket so moving players batch into 4 Redis HSETs/sec instead of 20. */
  private posFlushTick = 0;

  /**
   * Static pre-room authentication executed by Colyseus MatchMaker BEFORE createRoom()/onCreate().
   * Prevents unauthenticated room creation, seat-reservation DoS, and pre-auth DB queries.
   */
  static override async onAuth(
    _token: string,
    options: Record<string, unknown> = {},
    context?: AuthContext,
  ): Promise<AuthenticatedSession> {
    const cfg = getSecurityConfig();
    const rawIp = context?.ip;
    const ip = resolveClientIp(
      {
        socket: context?.req?.socket,
        headers: (context?.req?.headers ?? context?.headers) as
          Record<string, string | string[] | undefined> | undefined,
        ip: Array.isArray(rawIp) ? rawIp[0] : rawIp,
      },
      cfg,
    );

    const activeDeps = getDeps();
    const ipBlock = await checkIpBlocked(activeDeps?.redis, ip);
    if (ipBlock) {
      reportRealtimeSecurityEvent(activeDeps, {
        category: 'auth_denied',
        severity: 'high',
        action: 'reject_ip_blocked',
        ip,
        room: this.name,
        bucket: 'ws.connect',
        detail: { reason: ipBlock.reason },
      });
      throw new ServerError(WS_CLOSE.BLOCKED, 'IP của bạn đang tạm thời bị chặn kết nối.');
    }

    const token = options?.token;
    if (typeof token !== 'string' || token.length === 0 || token.length > 200) {
      throw new ServerError(4001, 'Missing session token');
    }

    const session = (await activeDeps.api.session(token)) as AuthenticatedSession;
    const userBlock = await checkUserBlocked(activeDeps?.redis, session.userId);
    if (userBlock) {
      reportRealtimeSecurityEvent(activeDeps, {
        category: 'auth_denied',
        severity: 'high',
        action: 'reject_user_blocked',
        ip,
        userId: session.userId,
        room: this.name,
        bucket: 'ws.connect',
        detail: { reason: userBlock.reason },
      });
      throw new ServerError(WS_CLOSE.BLOCKED, 'Tài khoản của bạn đang bị tạm khóa kết nối.');
    }

    session._clientIp = ip;
    return this.authorizeJoin(session, options ?? {}, context);
  }

  /** Subclasses override this static hook to enforce room-specific tickets/ACL before onCreate(). */
  protected static async authorizeJoin(
    session: AuthenticatedSession,
    _options: Record<string, unknown>,
    _context?: AuthContext,
  ): Promise<AuthenticatedSession> {
    return session;
  }

  protected getSecurityTracker(sessionId: string): ClientSecurityTracker {
    const d = this.data.get(sessionId);
    if (d) return d.security;
    let tracker = this.fallbackTrackers.get(sessionId);
    if (!tracker) {
      tracker = new ClientSecurityTracker();
      this.fallbackTrackers.set(sessionId, tracker);
    }
    return tracker;
  }

  protected logRoomError(phase: string, err: unknown) {
    process.stderr.write(
      JSON.stringify({
        level: 'error',
        time: new Date().toISOString(),
        service: 'realtime',
        msg: 'room error caught',
        room: this.state?.kind ?? this.roomName ?? 'unknown',
        roomId: this.roomId,
        phase,
        err: err instanceof Error ? err.message : String(err),
      }) + '\n',
    );
  }

  protected emitCooldown(client: Client, payload: SecurityCooldownPayload) {
    client.send('security:cooldown', payload);
    client.send('notice', { kind: 'warning', text: payload.text });
  }

  protected kickClient(client: Client | undefined, code: number, reason: string) {
    if (!client) return;
    this.kickedSessions.add(client.sessionId);
    if (typeof client.leave === 'function') {
      client.leave(code, reason);
    }
  }

  protected handleSecurityViolation(
    client: Client,
    params: {
      bucket: string;
      category: 'ws_flood' | 'rate_limit' | 'chat_spam' | 'anti_cheat' | 'malformed_packet';
      reason: string;
      retryAfterSec: number;
      weight?: number;
      muteOnThreshold?: boolean;
      warningText?: string;
    },
  ) {
    const now = Date.now();
    const tracker = this.getSecurityTracker(client.sessionId);
    const strikes = tracker.addStrike(params.weight ?? 1, now);
    const d = this.data.get(client.sessionId);
    const p = this.state?.players?.get(client.sessionId);
    const userId = d?.session.userId ?? p?.userId;
    const ip = d?.ip ?? d?.session._clientIp ?? 'unknown';
    const roomKind = this.state?.kind ?? this.roomName ?? 'room';
    const cfg = getSecurityConfig();

    reportRealtimeSecurityEvent(getDeps(), {
      category: params.category,
      severity: strikes >= 5 ? 'high' : strikes >= 3 ? 'medium' : 'low',
      action: strikes >= 5 ? 'kick_ws_flood' : params.muteOnThreshold && strikes >= 3 ? 'temp_mute' : 'drop',
      ip: ip !== 'unknown' ? ip : undefined,
      userId,
      room: roomKind,
      bucket: params.bucket,
      detail: { reason: params.reason, strikes },
    });

    // Progressive escalation: Strike >= 3 on chat -> temporary server-backed mute (60s -> 300s)
    if (params.muteOnThreshold && strikes >= 3 && strikes < 5 && userId) {
      const muteSec = strikes >= 4 ? 300 : 60;
      tracker.mutedUntil = Math.max(tracker.mutedUntil, now + muteSec * 1000);
      tracker.muteReason = 'Spam chat liên tục';
      void applyTempMute(getDeps()?.redis, userId, muteSec, 'Tự động tắt chat do spam liên tục');
      this.emitCooldown(client, {
        kind: 'muted',
        retryAfterSec: muteSec,
        bucket: params.bucket,
        text: `Bạn đã bị tạm tắt chat ${muteSec} giây do gửi tin quá nhanh hoặc lặp lại.`,
      });
      return;
    }

    // Strike >= 5: non-reconnectable 4029 ws_flood kick + distributed strike counter
    if (strikes >= 5) {
      const kickCooldownSec = 30;
      this.emitCooldown(client, {
        kind: 'ws_flood',
        retryAfterSec: kickCooldownSec,
        bucket: params.bucket,
        text: 'Kết nối bị ngắt tạm thời do gửi quá nhiều yêu cầu. Vui lòng chờ 30 giây.',
      });
      if (ip !== 'unknown') {
        void recordStrikeAndMaybeBlock(getDeps()?.redis, {
          targetType: 'ip',
          target: ip,
          reason: `WS flood (${params.bucket})`,
          autoBlockThreshold: 4,
          blockDurationSec: 300,
          disableAutoBan: cfg.disableAutoBan,
        });
      }
      if (userId) {
        void recordStrikeAndMaybeBlock(getDeps()?.redis, {
          targetType: 'user',
          target: userId,
          reason: `WS flood (${params.bucket})`,
          autoBlockThreshold: 4,
          blockDurationSec: 300,
          disableAutoBan: cfg.disableAutoBan,
        });
      }
      this.kickClient(client, WS_CLOSE.WS_FLOOD, `ws_flood:${kickCooldownSec}`);
      return;
    }

    // Strikes 1-2 (or non-mute 3-4): rate-limited warning notice
    if (tracker.shouldEmitCooldownNotice(now)) {
      this.emitCooldown(client, {
        kind: 'rate_limited',
        retryAfterSec: Math.max(1, params.retryAfterSec),
        bucket: params.bucket,
        text: params.warningText ?? 'Bạn thao tác quá nhanh. Vui lòng chậm lại một chút.',
      });
    }
  }

  /**
   * Registers a hardened message handler backed by Colyseus's `onMessage`:
   * enforces payload depth/size/prototype/NaN validation, global msg+byte budgets,
   * per-message token bucket, progressive strikes, and crash-safe sync/async try/catch.
   */
  protected onSecureMessage<T = unknown>(
    type: string,
    opts: SecureMessageOptions,
    handler: (client: Client, msg: T) => void | Promise<void>,
  ) {
    const spec: BucketSpec = {
      bucket: opts.bucket,
      capacity: opts.capacity,
      refillPerSec: opts.refillPerSec,
    };
    const payloadOpts: PayloadCheckOptions = {
      maxBytes: opts.maxBytes ?? 2048,
      maxDepth: opts.maxDepth ?? 4,
      rejectNonFinite: opts.rejectNonFinite ?? true,
    };

    return this.onMessage(type, (client, raw: unknown) => {
      const now = Date.now();
      const check = inspectPayload(raw, payloadOpts);
      if (!check.ok) {
        this.handleSecurityViolation(client, {
          bucket: opts.bucket,
          category: 'malformed_packet',
          reason: check.reason,
          retryAfterSec: 2,
          weight: check.reason === 'prototype_pollution_key' ? 3 : 1,
          warningText: 'Gói dữ liệu không hợp lệ đã bị từ chối.',
        });
        return;
      }

      if (opts.requirePlainObject && raw !== undefined && !isPlainObject(raw)) {
        this.handleSecurityViolation(client, {
          bucket: opts.bucket,
          category: 'malformed_packet',
          reason: 'expected_plain_object',
          retryAfterSec: 1,
        });
        return;
      }

      const cfg = getSecurityConfig();
      const tracker = this.getSecurityTracker(client.sessionId);

      const globalDecision = tracker.consumeGlobal(check.approxBytes, now);
      if (!globalDecision.ok) {
        this.handleSecurityViolation(client, {
          bucket: 'ws.global',
          category: 'ws_flood',
          reason: globalDecision.reason ?? 'global_rate',
          retryAfterSec: globalDecision.retryAfterSec,
          weight: 2,
        });
        return;
      }

      const bucketDecision = tracker.consumeBucket(spec, cfg.rateLimitScale, now);
      if (!bucketDecision.ok) {
        this.handleSecurityViolation(client, {
          bucket: opts.bucket,
          category: 'rate_limit',
          reason: 'bucket_exhausted',
          retryAfterSec: bucketDecision.retryAfterSec,
          weight: opts.strikeWeight ?? 1,
        });
        return;
      }

      try {
        const res = handler(client, raw as T);
        if (res && typeof (res as Promise<void>).catch === 'function') {
          (res as Promise<void>).catch((err) => this.logRoomError(`onMessage:${type}`, err));
        }
      } catch (err) {
        this.logRoomError(`onMessage:${type}`, err);
      }
    });
  }

  protected setup() {
    this.seatReservationTime = getSecurityConfig().seatReservationTime;
    this.setState(new RoomState());
    void this.loadPiles().catch((err) => this.logRoomError('piles', err));
    this.setPatchRate(FIXED_SIM_STEP_MS);
    this.setSimulationInterval((dt) => {
      try {
        const clampedDt = Number.isFinite(dt) ? Math.max(0, Math.min(MAX_SIM_DT_MS, dt)) : FIXED_SIM_STEP_MS;
        this.simStepAcc += clampedDt;
        let substeps = 0;
        while (this.simStepAcc >= FIXED_SIM_STEP_MS && substeps < MAX_SIM_SUBSTEPS) {
          this.simStepAcc -= FIXED_SIM_STEP_MS;
          this.tick(FIXED_SIM_STEP_MS);
          substeps += 1;
        }
        if (substeps >= MAX_SIM_SUBSTEPS && this.simStepAcc >= FIXED_SIM_STEP_MS) {
          this.simStepAcc = FIXED_SIM_STEP_MS * 0.5;
        }
      } catch (err) {
        this.logRoomError('tick', err);
      }
    }, FIXED_SIM_STEP_MS);

    this.onSecureMessage<{ x?: number; y?: number; seq?: number }>(
      'input',
      {
        bucket: 'ws.move',
        capacity: 45,
        refillPerSec: 30,
        maxBytes: 256,
        maxDepth: 2,
        requirePlainObject: true,
        rejectNonFinite: false, // AuthoritativeMovement safely sanitizes NaN/Infinity inputs
      },
      (client, msg) => {
        const d = this.data.get(client.sessionId);
        if (!d || !msg) return;
        const now = Date.now();
        if (now - d.inputWindowStart > 1000) {
          d.inputWindowStart = now;
          d.inputCount = 0;
        }
        if (++d.inputCount > Math.round(60 * getSecurityConfig().rateLimitScale)) return;
        // Walking off a seat is a stand-up: the seated pose can never survive a movement input.
        if ((msg.x ?? 0) !== 0 || (msg.y ?? 0) !== 0) {
          const seated = this.state.players.get(client.sessionId);
          if (seated?.sitting) seated.sitting = seated.chair = false;
        }
        d.movement.accept(msg);
      },
    );

    this.onSecureMessage<{ text?: string }>(
      'chat',
      {
        bucket: 'ws.chat',
        capacity: 6,
        refillPerSec: 1.5,
        maxBytes: 1536,
        maxDepth: 2,
        requirePlainObject: true,
      },
      (client, msg) => {
        const d = this.data.get(client.sessionId);
        const p = this.state.players.get(client.sessionId);
        if (!d || !p || typeof msg?.text !== 'string') return;
        const now = Date.now();

        // Synchronous mute check (hydrated on join + updated live via sec:channel:block pub/sub)
        // prevents async TOCTOU races under rapid multi-packet chat bursts.
        if (d.security.mutedUntil > now) {
          const retryAfterSec = Math.max(1, Math.ceil((d.security.mutedUntil - now) / 1000));
          this.emitCooldown(client, {
            kind: 'muted',
            retryAfterSec,
            bucket: 'ws.chat',
            text: `Bạn đang bị tạm tắt chat (${retryAfterSec}s còn lại).`,
          });
          return;
        }

        const text = cleanChat(msg.text);
        if (!text) return;

        const dupKey = normalizeForDuplicateCheck(text);
        const cadence = d.security.checkChatCadence(dupKey, getSecurityConfig().rateLimitScale, now);
        if (!cadence.ok) {
          const warningText =
            cadence.reason === 'chat_duplicate'
              ? 'Không gửi lặp lại cùng một tin nhắn liên tiếp.'
              : 'Bạn đang chat quá nhanh. Hãy chờ một chút.';
          this.handleSecurityViolation(client, {
            bucket: 'ws.chat',
            category: 'chat_spam',
            reason: cadence.reason,
            retryAfterSec: cadence.retryAfterSec,
            muteOnThreshold: true,
            warningText,
          });
          return;
        }

        d.security.recordChatAccepted(dupKey, now);
        d.lastChatAt.push(now);
        if (d.lastChatAt.length > 10) d.lastChatAt.shift();

        const payload = { from: client.sessionId, userId: p.userId, name: p.name, text, at: now };
        // Deliver individually so each recipient's mute list is respected server-side in O(1).
        for (const c of this.clients) {
          const other = this.data.get(c.sessionId);
          if (other?.mutedSet.has(p.userId)) continue;
          c.send('chat', payload);
        }
      },
    );

    // Only for show: one small message, and everybody else sees a puff, and one pile lies where the server knows the player to be.
    this.onSecureMessage<Record<string, never>>(
      'poop:boom',
      {
        bucket: 'ws.poop-boom',
        capacity: 2,
        refillPerSec: 0.1,
        maxBytes: 64,
        maxDepth: 2,
        requirePlainObject: true,
      },
      (client) => {
        const p = this.state.players.get(client.sessionId);
        const d = this.data.get(client.sessionId);
        // A bang is always seen coming.
        if (!p || !d?.urgent) return;
        d.urgent = false;
        stinkUntil.set(p.userId, Date.now() + STINK_MS);
        this.syncBelly(p, d, Date.now());
        this.broadcast('poop:boom', { from: client.sessionId }, { except: client });
        this.leavePile(p);
      },
    );

    // A job finished on the spot. Only a squat held long enough counts, and it lies where the server saw it.
    this.onSecureMessage<Record<string, never>>(
      'poop:pile',
      {
        bucket: 'ws.poop-pile',
        capacity: 4,
        refillPerSec: 0.7,
        maxBytes: 64,
        maxDepth: 2,
        requirePlainObject: true,
      },
      (client) => {
        const p = this.state.players.get(client.sessionId);
        const d = this.data.get(client.sessionId);
        if (!p?.sitting || p.chair || p.vehicle || p.isDrivingTractor || !d?.satAt) return;
        // A little early is the network, not a cheat.
        if (Date.now() - d.satAt < SPOT_POOP_CHANNEL_MS - 500) return;
        d.satAt = undefined;
        this.leavePile(p);
      },
    );

    // Anybody may clean up after anybody.
    this.onSecureMessage<{ id?: string }>(
      'poop:clean',
      {
        bucket: 'ws.poop-clean',
        capacity: 8,
        refillPerSec: 2,
        maxBytes: 128,
        maxDepth: 2,
        requirePlainObject: true,
      },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        const pile = typeof msg.id === 'string' ? this.state.piles.get(msg.id) : undefined;
        // The player sees themselves a little ahead of where the server has them.
        if (!p || !pile || !withinCleanRange(p.x, p.y, pile.x, pile.y, POOP_CLEAN_RADIUS_PX + 24)) return;
        const { userId, name } = pile;
        this.dropPile(msg.id!);
        client.send('poop:cleaned', { userId, name });
      },
    );

    this.onSecureMessage<{ urgent?: boolean }>(
      'belly',
      {
        bucket: 'ws.belly',
        capacity: 8,
        refillPerSec: 2,
        maxBytes: 64,
        maxDepth: 2,
        requirePlainObject: true,
      },
      (client, msg) => {
        const d = this.data.get(client.sessionId);
        if (d) d.urgent = msg.urgent === true;
      },
    );

    // The only way to be rid of soiled pants, and the quick way to be rid of the smell.
    this.onSecureMessage<Record<string, never>>(
      'wash',
      {
        bucket: 'ws.wash',
        capacity: 3,
        refillPerSec: 0.5,
        maxBytes: 64,
        maxDepth: 2,
        requirePlainObject: true,
      },
      (client) => {
        const p = this.state.players.get(client.sessionId);
        if (!p || !this.canWash(p)) return;
        p.soiled = false;
        stinkUntil.delete(p.userId);
      },
    );

    this.onSecureMessage<{ emote?: string }>(
      'emote',
      {
        bucket: 'ws.emote',
        capacity: 2,
        refillPerSec: 0.7,
        maxBytes: 128,
        maxDepth: 2,
        requirePlainObject: true,
      },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        if (!p || !EMOTES.includes(msg?.emote as Emote)) return;
        p.emote = msg.emote!;
        p.emoteAt = Date.now();
      },
    );

    // Shared postures: everyone in the room sees who sits down and who had an accident.
    this.onSecureMessage<{ sitting?: boolean; chair?: boolean }>(
      'sit',
      {
        bucket: 'ws.sit',
        capacity: 8,
        refillPerSec: 2,
        maxBytes: 128,
        maxDepth: 2,
        requirePlainObject: true,
      },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        const d = this.data.get(client.sessionId);
        if (!p || !d) return;
        // Whoever is on a ride sits there already, and gets off before sitting on anything else.
        const sits = msg.sitting === true && !p.vehicle && !p.isDrivingTractor;
        if (!sits) d.satAt = undefined;
        else if (!p.sitting) d.satAt = Date.now();
        p.sitting = sits;
        p.chair = p.sitting && msg.chair === true;
        if (p.sitting) {
          p.stance = false;
          this.dropString(client.sessionId, p);
        }
      },
    );

    // Fighting moves are for show, but everyone sees the same show: a move only goes out from a raised
    // stance, never from a seat, a saddle or a cab.
    const handsFree = (p: PlayerState) => !p.sitting && !p.vehicle && !p.isDrivingTractor;
    this.onSecureMessage<{ on?: boolean }>(
      'stance',
      {
        bucket: 'ws.stance',
        capacity: 8,
        refillPerSec: 3,
        maxBytes: 128,
        maxDepth: 2,
        requirePlainObject: true,
      },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        if (!p) return;
        p.stance = msg.on === true && handsFree(p);
        if (!p.stance) this.dropString(client.sessionId, p);
      },
    );
    this.onSecureMessage<{ act?: string; dir?: number; draw?: boolean }>(
      'act',
      {
        bucket: 'ws.act',
        capacity: 10,
        refillPerSec: 6,
        maxBytes: 128,
        maxDepth: 2,
        requirePlainObject: true,
      },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        if (!p?.stance || !handsFree(p) || !isPersonAct(msg.act)) return;
        // Every sword has its own school, and a secret technique needs its rest.
        const sword = this.sessionFor(client.sessionId)?.appearance?.sword;
        if (!canAct(sword, msg.act)) return;
        if (swordStyle(sword)?.secret?.act === msg.act) {
          const now = Date.now();
          // A little early is the network, not a cheat.
          if (now - (this.secretAt.get(p.userId) ?? 0) < SECRET_COOLDOWN_MS - 500) return;
          this.secretAt.set(p.userId, now);
        }
        // A blow may be aimed; the feet stay where they are.
        if (msg.dir === 0 || msg.dir === 1 || msg.dir === 2 || msg.dir === 3) p.dir = msg.dir;
        p.act = msg.act;
        p.actSeq = (p.actSeq + 1) % 256;
        p.charge = 0;
        // The string is taken now and let go with a message of its own; without that promise it is a mere tap.
        if (msg.draw === true && isDrawnShot(sword, msg.act)) {
          p.draw = 1;
          this.stringTakenAt.set(client.sessionId, Date.now());
        } else {
          this.dropString(client.sessionId, p);
          this.blowStruck(client.sessionId, p, sword, isDrawnShot(sword, msg.act) ? 0 : undefined);
        }
      },
    );
    this.onSecureMessage<{ off?: boolean }>(
      'loose',
      {
        bucket: 'ws.loose',
        capacity: 10,
        refillPerSec: 6,
        maxBytes: 64,
        maxDepth: 2,
        requirePlainObject: true,
      },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        const since = this.stringTakenAt.get(client.sessionId);
        if (!p || since === undefined) return;
        // Nobody shoots from a saddle or a seat.
        if (msg.off === true || !handsFree(p)) return this.dropString(client.sessionId, p);
        this.stringTakenAt.delete(client.sessionId);
        // By the room's own clock, whatever the archer says.
        p.charge = Math.round(drawCharge(Date.now() - since) * 100);
        p.draw = 2;
        this.blowStruck(
          client.sessionId,
          p,
          this.sessionFor(client.sessionId)?.appearance?.sword,
          p.charge / 100,
        );
      },
    );

    this.onSecureMessage<{ soiled?: boolean }>(
      'soiled',
      {
        bucket: 'ws.soiled',
        capacity: 8,
        refillPerSec: 2,
        maxBytes: 128,
        maxDepth: 2,
        requirePlainObject: true,
      },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        if (p && msg.soiled === true) p.soiled = true;
      },
    );

    this.onSecureMessage<{ userId?: string; muted?: boolean }>(
      'mute',
      {
        bucket: 'ws.mute',
        capacity: 5,
        refillPerSec: 0.5,
        maxBytes: 256,
        maxDepth: 2,
        requirePlainObject: true,
      },
      (client, msg) => {
        const d = this.data.get(client.sessionId);
        if (!d || !isSafeId(msg?.userId)) return;
        d.session.muted = d.session.muted.filter((id) => id !== msg.userId);
        d.mutedSet.delete(msg.userId);
        if (msg.muted === true) {
          if (d.session.muted.length >= MAX_MUTE_LIST) {
            client.send('notice', {
              kind: 'warning',
              text: `Danh sách tắt tiếng đã đạt giới hạn tối đa (${MAX_MUTE_LIST}).`,
            });
            return;
          }
          d.session.muted.push(msg.userId);
          d.mutedSet.add(msg.userId);
        }
      },
    );

    this.onSecureMessage<{ t?: number }>(
      'ping',
      {
        bucket: 'ws.ping',
        capacity: 4,
        refillPerSec: 2,
        maxBytes: 128,
        maxDepth: 2,
        requirePlainObject: true,
      },
      (client, msg) => {
        const t = typeof msg?.t === 'number' && Number.isFinite(msg.t) ? msg.t : 0;
        client.send('pong', { t });
      },
    );
  }

  override onJoin(client: Client, options: unknown, session: AuthenticatedSession) {
    const previous = this.byUser.get(session.userId);
    if (previous && previous !== client.sessionId) {
      const old = this.bySession.get(previous) ?? this.clients.find((c) => c.sessionId === previous);
      this.kickClient(old, WS_CLOSE.ANOTHER_TAB, 'Opened in another tab');
      this.removePlayer(previous);
    }
    this.byUser.set(session.userId, client.sessionId);
    this.bySession.set(client.sessionId, client);
    const spawn = this.spawnFor(session, options);
    const p = new PlayerState();
    p.userId = session.userId;
    p.name = session.displayName;
    p.status = session.statusText;
    p.appearance = JSON.stringify(session.appearance);
    p.x = spawn.x;
    p.y = spawn.y;
    this.state.players.set(client.sessionId, p);

    const mutedArr = Array.isArray(session.muted) ? session.muted.slice(0, MAX_MUTE_LIST) : [];
    const security = new ClientSecurityTracker();
    const clientData: ClientData = {
      session: {
        ...session,
        muted: mutedArr,
      },
      ip: session._clientIp ?? 'unknown',
      movement: new AuthoritativeMovement(),
      mutedSet: new Set(mutedArr),
      lastChatAt: [],
      lastMoveAt: 0,
      inputCount: 0,
      inputWindowStart: 0,
      security,
    };
    this.data.set(client.sessionId, clientData);
    this.fallbackTrackers.delete(client.sessionId);
    this.syncBelly(p, clientData, Date.now());
    p.speed = this.speedWithSoiled(this.playerSpeedFor(clientData, p), p);

    // Register cross-room session cap so one account cannot multi-box unbounded rooms.
    if (this.roomId) {
      getConnectionRegistry().registerUserSession(session.userId, {
        roomId: this.roomId,
        sessionId: client.sessionId,
        kick: () => this.kickClient(client, WS_CLOSE.ANOTHER_TAB, 'Opened in another tab'),
      });
    }

    // Half-open JOINING handshake watchdog (closes RT-05 memory leak on stalled sockets).
    const rawClient = client as Client & { state?: number; _enqueuedMessages?: unknown[] };
    if (rawClient.state === ClientState.JOINING && this.clock) {
      const timeoutMs = getSecurityConfig().joiningTimeoutMs;
      this.clock.setTimeout(() => {
        if (rawClient.state === ClientState.JOINING) {
          reportRealtimeSecurityEvent(getDeps(), {
            category: 'ws_flood',
            severity: 'medium',
            action: 'kick_joining_timeout',
            ip: clientData.ip !== 'unknown' ? clientData.ip : undefined,
            userId: session.userId,
            room: this.state?.kind ?? this.roomName ?? 'room',
            bucket: 'ws.connect',
            detail: { timeoutMs },
          });
          this.kickClient(client, WS_CLOSE.POLICY_VIOLATION, 'Join handshake timeout');
        }
      }, timeoutMs);
    }

    // Hydrate any active Redis chat mute on join
    void checkUserMuted(getDeps()?.redis, session.userId).then((mute) => {
      if (mute) {
        clientData.security.mutedUntil = Date.now() + remainingSeconds(mute) * 1000;
        clientData.security.muteReason = mute.reason;
      }
    });

    void this.publishPresence(session.userId);
    const currentW = getLatestWeather();
    if (currentW) client.send('weather:updated', currentW);
  }

  protected spawnFor(_session: AuthenticatedSession, _options?: unknown): { x: number; y: number } {
    return this.world().spawn;
  }

  override async onLeave(client: Client, consented: boolean) {
    this.reconnectedSessions.delete(client.sessionId);
    const p = this.state.players.get(client.sessionId);
    if (!p) {
      this.kickedSessions.delete(client.sessionId);
      this.fallbackTrackers.delete(client.sessionId);
      return;
    }
    const wasKicked = this.kickedSessions.has(client.sessionId);
    if (!consented && !wasKicked) {
      p.connected = false;
      const d = this.data.get(client.sessionId);
      d?.movement.stop();
      try {
        await this.allowReconnection(client, this.graceSeconds);
        // Re-check blocklist after reconnect so accounts blocked mid-grace cannot slip back in.
        const blocked = await checkUserBlocked(getDeps()?.redis, p.userId);
        if (blocked || this.kickedSessions.has(client.sessionId)) {
          this.kickClient(client, WS_CLOSE.BLOCKED, 'Account blocked');
          this.removePlayer(client.sessionId);
          return;
        }
        p.connected = true;
        this.reconnectedSessions.add(client.sessionId);
        return;
      } catch {
        // fall through to removal
      }
    }
    this.removePlayer(client.sessionId);
  }

  protected removePlayer(sessionId: string) {
    const p = this.state.players.get(sessionId);
    this.kickedSessions.delete(sessionId);
    this.reconnectedSessions.delete(sessionId);
    this.fallbackTrackers.delete(sessionId);
    this.bySession.delete(sessionId);
    if (!p) return;
    this.state.players.delete(sessionId);
    this.data.delete(sessionId);
    this.stringTakenAt.delete(sessionId);
    this.positionsPublished.delete(p.userId);
    this.presencePublished.delete(p.userId);
    if (this.roomId) {
      getConnectionRegistry().unregisterUserSession(p.userId, this.roomId, sessionId);
    }
    if (this.byUser.get(p.userId) === sessionId) {
      this.byUser.delete(p.userId);
      const redis = getDeps()?.redis;
      if (redis) {
        if (typeof redis.hdel === 'function') {
          safeRedisCall(redis.hdel('presence:online', p.userId));
          safeRedisCall(redis.hdel('positions', p.userId));
        }
        // Record server-authoritative last non-town room so TownRoom.spawnFor can verify `options.from`.
        if (this.state.kind && this.state.kind !== 'town' && typeof redis.set === 'function') {
          safeRedisCall(redis.set(`player:last_room:${p.userId}`, this.state.kind, 'EX', 120));
        }
      }
    }
  }

  /** When each player last used a secret technique. */
  private readonly secretAt = new Map<string, number>();
  /** Since when somebody holds the string of a bow back, by the room's clock. */
  private readonly stringTakenAt = new Map<string, number>();

  /** The bow comes down without a shot. */
  protected dropString(sessionId: string, p: PlayerState): void {
    this.stringTakenAt.delete(sessionId);
    if (p.draw) p.draw = 0;
  }

  protected sessionFor(sessionId: string): AuthenticatedSession | undefined {
    return this.data.get(sessionId)?.session;
  }

  protected sessionIdForUser(userId: string): string | undefined {
    return this.byUser.get(userId);
  }

  protected clientForUser(userId: string): Client | undefined {
    const sid = this.byUser.get(userId);
    if (!sid) return undefined;
    return this.bySession.get(sid) ?? this.clients.find((c) => c.sessionId === sid);
  }

  protected playerForUser(userId: string): PlayerState | undefined {
    const sid = this.byUser.get(userId);
    return sid ? this.state.players.get(sid) : undefined;
  }

  private async publishPresence(userId: string) {
    const redis = getDeps()?.redis;
    if (!redis || typeof redis.hset !== 'function') return;
    try {
      await redis.hset(
        'presence:online',
        userId,
        JSON.stringify({ room: this.presenceKey(), roomLabel: this.state.label, at: Date.now() }),
      );
    } catch {
      // Non-fatal in transient Redis blips
    }
  }

  /** Somebody has struck, `p.act` says how; `charge` is how far the string of a bow was drawn. */
  protected blowStruck(_sessionId: string, _p: PlayerState, _sword?: string | null, _charge?: number): void {}

  protected playerSpeedFor(_d: ClientData, _p: PlayerState): number {
    return PLAYER_SPEED;
  }

  /** Whether the string of a bow is held back: nobody runs like that. */
  protected holdsString(p: PlayerState): boolean {
    return p.draw === 1;
  }

  /** The weapon somebody fights with here. */
  protected weaponOf(p: PlayerState): string | null | undefined {
    return this.sessionFor(this.sessionIdForUser(p.userId) ?? '')?.appearance?.sword;
  }

  /** Task 36 — folds what the belly did, a drawn bow and a heavy weapon into whatever base speed the room computed. */
  protected speedWithSoiled(base: number, p: PlayerState): number {
    const armed = (this.holdsString(p) ? DRAWN_PACE : 1) * (p.stance ? guardPace(this.weaponOf(p)) : 1);
    return bellySpeed(base * armed, p.soiled, p.belly === BELLY.stinky);
  }

  /** Whether there is water where the player is. */
  protected canWash(_p: PlayerState): boolean {
    return false;
  }

  private pilesKey(): string {
    return `piles:${this.presenceKey()}`;
  }

  /** Piles outlive the room: an empty one is closed, and its floor is no cleaner for it. */
  private async loadPiles(): Promise<void> {
    const redis = getDeps()?.redis;
    if (!redis || typeof redis.hgetall !== 'function') return;
    for (const [id, raw] of Object.entries((await redis.hgetall(this.pilesKey())) ?? {})) {
      if (this.state.piles.size >= MAX_PILES_PER_ROOM) break;
      const { userId, name, x, y, at } = JSON.parse(raw) as PileState;
      this.state.piles.set(id, new PileState().assign({ userId, name, x, y, at }));
    }
  }

  /** Leaves a pile at the player's feet, until somebody cleans it. Beyond the limits the oldest one makes room. */
  private leavePile(p: PlayerState): void {
    if (PILE_FREE_PLACES.has(this.state.kind)) return;
    const oldest = [...this.state.piles.entries()].sort((a, b) => a[1].at - b[1].at);
    const own = oldest.filter(([, q]) => q.userId === p.userId);
    if (own.length >= MAX_PILES_PER_PLAYER) this.dropPile(own[0]![0]);
    else if (oldest.length >= MAX_PILES_PER_ROOM) this.dropPile(oldest[0]![0]);

    const id = randomUUID();
    const pile = { userId: p.userId, name: p.name, x: Math.round(p.x), y: Math.round(p.y), at: Date.now() };
    this.state.piles.set(id, new PileState().assign(pile));
    safeRedisCall(getDeps()?.redis?.hset?.(this.pilesKey(), id, JSON.stringify(pile)));
  }

  private dropPile(id: string): void {
    this.state.piles.delete(id);
    safeRedisCall(getDeps()?.redis?.hdel?.(this.pilesKey(), id));
  }

  /** Returns true when what the others see has changed. */
  private syncBelly(p: PlayerState, d: ClientData, now: number): boolean {
    const until = stinkUntil.get(p.userId);
    if (until !== undefined && until <= now) stinkUntil.delete(p.userId);
    const belly = until !== undefined && until > now ? BELLY.stinky : d.urgent ? BELLY.urgent : BELLY.calm;
    if (p.belly === belly) return false;
    p.belly = belly;
    return true;
  }

  protected tick(dtMs: number) {
    const stepMs = Number.isFinite(dtMs) ? Math.max(0, Math.min(MAX_SIM_DT_MS, dtMs)) : FIXED_SIM_STEP_MS;
    this.simTimeAcc += stepMs;
    const isMovingPosFlushBucket = this.posFlushTick++ % 5 === 0;
    const w = this.world();
    const now = Date.now();
    const maxJoinQueue = getSecurityConfig().maxJoiningEnqueuedMessages;
    let positions: Record<string, string> | null = null;
    let presence: Record<string, string> | null = null;
    let anyPlayerDirty = false;
    const presenceRoom = this.presenceKey();
    const roomLabel = this.state.label;

    // Guard against stalled JOINING sockets accumulating unbounded broadcast queues (RT-05).
    for (let i = 0; i < this.clients.length; i++) {
      const c = this.clients[i]!;
      const raw = c as Client & { state?: number; _enqueuedMessages?: unknown[] };
      if (
        raw.state === ClientState.JOINING &&
        Array.isArray(raw._enqueuedMessages) &&
        raw._enqueuedMessages.length > maxJoinQueue
      ) {
        this.kickClient(c, WS_CLOSE.POLICY_VIOLATION, 'Join queue overflow');
      }
    }

    this.state.players.forEach((p, sid) => {
      const d = this.data.get(sid);
      if (!d) return;
      if (this.syncBelly(p, d, now)) anyPlayerDirty = true;
      const nextSpeed = Math.round(this.speedWithSoiled(this.playerSpeedFor(d, p), p));
      if (p.speed !== nextSpeed) {
        p.speed = nextSpeed;
        anyPlayerDirty = true;
      }
      const next = d.movement.advance({ x: p.x, y: p.y }, stepMs, {
        blockers: w.blockers,
        width: w.width,
        height: w.height,
        speed: p.speed,
      });
      if (p.seq !== next.seq) {
        p.seq = next.seq;
        anyPlayerDirty = true;
      }
      const nextElapsed = Math.max(0, Math.round(next.inputElapsedMs));
      if (p.inputElapsedMs !== nextElapsed) {
        p.inputElapsedMs = nextElapsed;
        anyPlayerDirty = true;
      }
      const moved = Math.abs(next.x - p.x) > 1e-4 || Math.abs(next.y - p.y) > 1e-4;
      if (moved) {
        const nextDir =
          d.movement.input.x < 0
            ? 1
            : d.movement.input.x > 0
              ? 2
              : d.movement.input.y < 0
                ? 3
                : d.movement.input.y > 0
                  ? 0
                  : p.dir;
        if (p.dir !== nextDir) p.dir = nextDir;
        // Preserve full float32 precision (0 extra wire bytes) so diagonal walking never accumulates 0.1px drift vs client prediction.
        p.x = next.x;
        p.y = next.y;
        anyPlayerDirty = true;
      }
      if (p.moving !== moved) {
        p.moving = moved;
        anyPlayerDirty = true;
      }
      if (p.emote && now - p.emoteAt > 3000) {
        p.emote = '';
        anyPlayerDirty = true;
      }
      // Publish authoritative positions for server-side activity validation:
      // 4 Hz aligned to a shared room-wide bucket while moving, immediate flush on join/stop, 0.2 Hz keepalive when idle.
      const lastPos = this.positionsPublished.get(p.userId);
      const posDirty = !lastPos || lastPos.x !== p.x || lastPos.y !== p.y;
      const shouldPublishPos =
        !lastPos ||
        (moved && posDirty && isMovingPosFlushBucket) ||
        (!moved && posDirty) ||
        now - lastPos.at >= 5000;
      if (shouldPublishPos) {
        this.positionsPublished.set(p.userId, { at: now, x: p.x, y: p.y });
        if (!positions) positions = {};
        positions[p.userId] = JSON.stringify({ room: presenceRoom, x: p.x, y: p.y, at: now });
      }
      const lastPresence = this.presencePublished.get(p.userId) ?? 0;
      if (now - lastPresence >= 15_000) {
        this.presencePublished.set(p.userId, now);
        if (!presence) presence = {};
        presence[p.userId] = JSON.stringify({ room: presenceRoom, roomLabel, at: now });
      }
      this.afterMove(p, sid);
    });

    // Advance broadcasted simulationTime immediately when players move/change, or at 1Hz while idle
    // to eliminate empty 20Hz schema patches across large rooms without drifting interpolation clocks.
    if (anyPlayerDirty || this.simTimeAcc - this.state.simulationTime >= 1000) {
      this.state.simulationTime = this.simTimeAcc;
    }

    const redis = getDeps()?.redis;
    if (redis && typeof redis.hset === 'function') {
      if (positions) safeRedisCall(redis.hset('positions', positions));
      if (presence) safeRedisCall(redis.hset('presence:online', presence));
    }
  }

  protected afterMove(_p: PlayerState, _sessionId: string) {}

  updateAppearance(userId: string, appearance: unknown, statusText?: string) {
    const p = this.playerForUser(userId);
    if (!p) return;
    p.appearance = JSON.stringify(appearance);
    const sid = this.byUser.get(userId);
    const d = sid ? this.data.get(sid) : undefined;
    if (d && typeof appearance === 'object' && appearance !== null) {
      d.session.appearance = appearance as SessionInfo['appearance'];
      p.speed = this.speedWithSoiled(this.playerSpeedFor(d, p), p);
    }
    if (p.vehicle && p.vehicle !== (appearance as SessionInfo['appearance'])?.vehicle) p.vehicle = '';
    if (typeof statusText === 'string') p.status = statusText;
  }

  kick(userId: string, reason?: string) {
    const client = this.clientForUser(userId);
    if (!client) return;
    if (reason === 'email_unverified') {
      this.kickClient(client, WS_CLOSE.EMAIL_UNVERIFIED, 'Email unverified');
    } else if (reason === 'blocked' || reason === 'account_blocked' || reason === 'ip_blocked') {
      this.kickClient(client, WS_CLOSE.BLOCKED, 'Account blocked');
    } else if (reason === 'ws_flood') {
      this.kickClient(client, WS_CLOSE.WS_FLOOD, 'ws_flood');
    } else {
      this.kickClient(client, WS_CLOSE.SUSPENDED, 'Account suspended');
    }
  }

  kickByIp(ip: string, reason = 'IP blocked') {
    for (const [sid, d] of this.data) {
      if (d.ip === ip) {
        const c = this.bySession.get(sid) ?? this.clients.find((cl) => cl.sessionId === sid);
        this.kickClient(c, WS_CLOSE.BLOCKED, reason);
      }
    }
  }

  applyMuteState(userId: string, expiresAtIso: string | undefined, reason = 'Quản trị viên tạm tắt chat') {
    const sid = this.byUser.get(userId);
    if (!sid) return;
    const d = this.data.get(sid);
    if (!d) return;
    if (!expiresAtIso) {
      d.security.mutedUntil = 0;
      d.security.muteReason = '';
      return;
    }
    const exp = Date.parse(expiresAtIso);
    if (Number.isFinite(exp) && exp > Date.now()) {
      d.security.mutedUntil = exp;
      d.security.muteReason = reason;
      const client = this.bySession.get(sid) ?? this.clients.find((c) => c.sessionId === sid);
      if (client) {
        const retryAfterSec = Math.max(1, Math.ceil((exp - Date.now()) / 1000));
        this.emitCooldown(client, {
          kind: 'muted',
          retryAfterSec,
          bucket: 'ws.chat',
          text: `Bạn đã bị tạm tắt chat (${retryAfterSec}s): ${reason}`,
        });
      }
    }
  }
}
