import type { AuthContext, Client } from '@colyseus/core';
import {
  HORROR_CONFIG,
  HORROR_FLOORS,
  HORROR_FLOOR_ELEVATION,
  HORROR_QUICK_CHATS,
  HORROR_SCARES,
  HORROR_SQUAD_COLORS,
  HORROR_STORY_LETTERS,
  getHorrorHideSpot,
  horrorWalkable,
  type HorrorCompleteSummary,
  type HorrorEndingKind,
  type HorrorFloor,
  type HorrorNotebookEntry,
  type HorrorPhase,
  type HorrorPlayerState,
  type HorrorQuickChatKind,
  type HorrorQuickPing,
  type HorrorScareEvent,
  type HorrorSealChoice,
  type HorrorSnapshot,
  type HorrorTeammateSnapshot,
} from '@cozy/game-data';
import { BaseRoom, getDeps, type AuthenticatedSession, type WorldSpec } from './base.js';
import { HorrorAiEngine, type HorrorAiPlayerView } from './horror-ai.js';
import { HorrorDirector } from './horror-director.js';
import { HorrorPuzzleEngine } from './horror-puzzle.js';
import { isSafeId } from '../security/guard.js';
import { consumeEntryTicket, reportRealtimeSecurityEvent } from '../security/redis-security.js';

interface ParsedEntryTicket {
  mode: 'solo' | 'coop';
  roomKey: string;
  lobbyCode: string | null;
  partyId: string | null;
}

export interface HorrorSession extends AuthenticatedSession {
  horrorInit?: {
    runId: string;
    seed: number;
    startedAt: string;
    mode: 'solo' | 'coop';
    roomKey: string;
    lobbyCode: string | null;
    partyId: string | null;
  };
}

interface HorrorPlayerRuntime {
  sessionId: string;
  userId: string;
  runId: string;
  role: string;
  displayName: string;
  slotIndex: number;
  colorHex: string;
  ready: boolean;
  settled: boolean;
  escaped: boolean;
  floor: HorrorFloor;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  sprinting: boolean;
  playerState: HorrorPlayerState;
  staminaMs: number;
  staminaExhausted: boolean;
  hasFlashlight: boolean;
  flashlightOn: boolean;
  batteryMs: number;
  spareBatteries: number;
  hasStairKey: boolean;
  hasFloor2Key: boolean;
  hasCompass: boolean;
  hasTalisman: boolean;
  moving: boolean;
  hidingSpotId: string | null;
  safeUntilMs: number;
  downedRemainingMs: number;
  reviveProgress: number; // 0..1 when downed and being rescued
  revivingTargetSessionId: string | null;
  personalCaughtCount: number;
  lastMoveAtMs: number;
  lastNoiseAtMs: number;
  lastQuickChatAtMs: number;
  speedStrikes: number;
}

const SPAWN_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [-0.45, -0.1],
  [0.45, -0.1],
  [-0.45, 0.35],
  [0.45, 0.35],
];

function parseTicketValue(raw: string, fallbackUserId: string): ParsedEntryTicket {
  try {
    const parsed = JSON.parse(raw) as Partial<ParsedEntryTicket>;
    if (parsed && typeof parsed.roomKey === 'string' && parsed.roomKey.length > 0) {
      return {
        mode: parsed.mode === 'coop' ? 'coop' : 'solo',
        roomKey: parsed.roomKey,
        lobbyCode: typeof parsed.lobbyCode === 'string' ? parsed.lobbyCode : null,
        partyId: typeof parsed.partyId === 'string' ? parsed.partyId : null,
      };
    }
  } catch {
    // Legacy plain hex ticket -> solo private room for userId
  }
  return {
    mode: 'solo',
    roomKey: `solo:${fallbackUserId}`,
    lobbyCode: null,
    partyId: null,
  };
}

/**
 * Authoritative 1–4 Player Solo & Co-op 3D Horror Room for VietProDev "Ca Đêm".
 * - Solo (`mode: 'solo'`, `maxClients = 1`): classic pause + disconnect freeze + instant checkpoint respawn.
 * - Co-op (`mode: 'coop'`, `maxClients = 4`): squad lobby with 6-char code & Party auto-match,
 *   synchronized 3D teammates & flashlight beams, shared clues/keys, downed bleedout + teammate rescue (`[E]`),
 *   spectator mode with checkpoint auto-revive, quick radio pings (`1`–`4`), scaled multi-target AI,
 *   no world-pause in co-op, and independent per-player authoritative rewards with Co-op Bonus!
 */
export class HorrorRoom extends BaseRoom {
  override maxClients: number = HORROR_CONFIG.coop.maxPlayers;
  private roomKey = '';
  private mode: 'solo' | 'coop' = 'solo';
  private lobbyCode: string | null = null;
  private partyId: string | null = null;
  private hostSessionId = '';
  private createdAtIso = new Date().toISOString();

  private seed = 1;
  private seedInitialized = false;
  private phase: HorrorPhase = 'BRIEFING';
  private checkpointFloor: HorrorFloor = 1;
  private teamCaughtCount = 0;
  private peakPartySize = 1;

  private runStartMs = 0;
  private paused = false;
  private pauseStartedAtMs = 0;
  private totalPausedMs = 0;
  private disconnectedFreezeAtMs = 0;
  private roofChaseBurstAtMs = 0;
  private nextRoofDoorBangAtMs = 0;
  private roofChaseStarted = false;
  private squadRespawnAtMs = 0;
  private pendingFullRestart = false;
  private monsterRecoverAtMs = 0;

  private sharedHasStairKey = false;
  private sharedHasFloor2Key = false;
  private sharedHasTalisman = false;
  private uncleCallReceived = false;
  private uncleCallUntilMs = 0;
  private sealDescentActive = false;
  private sealingClimaxActive = false;
  private sharedNotebook: HorrorNotebookEntry[] = [];
  private activePings: HorrorQuickPing[] = [];
  private pingSeq = 0;

  private playersRuntime = new Map<string, HorrorPlayerRuntime>();
  private occupiedHideSpots = new Map<string, string>(); // spotId -> sessionId
  private puzzle: HorrorPuzzleEngine = new HorrorPuzzleEngine(1);
  private ai: HorrorAiEngine = new HorrorAiEngine(1);
  private director: HorrorDirector = new HorrorDirector(1, Date.now());
  private lastTickAtMs = 0;
  private lastBroadcastAtMs = 0;
  private simTimer: ReturnType<typeof this.clock.setInterval> | null = null;

  private get isCoopSession(): boolean {
    return this.mode === 'coop' || this.playersRuntime.size > 1;
  }

  protected world(): WorldSpec {
    return {
      width: 500,
      height: 1600,
      blockers: [],
      spawn: { x: 250, y: 1390 },
    };
  }

  protected presenceKey(): string {
    return `horror:${this.roomKey}`;
  }

  protected static override async authorizeJoin(
    session: AuthenticatedSession,
    options: Record<string, unknown>,
    _context?: AuthContext,
  ): Promise<HorrorSession> {
    const deps = getDeps();
    const rawTicket = await consumeEntryTicket(deps?.redis, `horror:entry:${session.userId}`);
    if (!rawTicket) {
      throw new Error('Cần xin vé vào VietProDev Ca Đêm từ thị trấn trước khi vào.');
    }
    const ticket = parseTicketValue(rawTicket, session.userId);

    const reqRoomKey =
      typeof options?.roomKey === 'string' && options.roomKey.length > 0
        ? options.roomKey
        : isSafeId(options?.ownerId)
          ? `solo:${options.ownerId}`
          : ticket.roomKey;

    if (reqRoomKey !== ticket.roomKey) {
      throw new Error('Vé vào phòng VietProDev không khớp với phòng đã chọn.');
    }
    if (ticket.mode === 'solo' && ticket.roomKey !== `solo:${session.userId}`) {
      throw new Error('Phiên chơi đơn không hợp lệ.');
    }

    const init = await deps.api.horrorStart(session.userId, {
      lobbyCode: ticket.lobbyCode,
      partySize: ticket.mode === 'coop' ? 2 : 1,
    });
    return {
      ...session,
      horrorInit: {
        ...init,
        mode: ticket.mode,
        roomKey: ticket.roomKey,
        lobbyCode: ticket.lobbyCode,
        partyId: ticket.partyId,
      },
    };
  }

  override onCreate(options: {
    roomKey?: string;
    ownerId?: string;
    mode?: 'solo' | 'coop';
    lobbyCode?: string | null;
    partyId?: string | null;
  }) {
    const derivedKey =
      typeof options?.roomKey === 'string' && options.roomKey.length > 0 && options.roomKey.length <= 80
        ? options.roomKey
        : isSafeId(options?.ownerId)
          ? `solo:${options.ownerId}`
          : '';
    if (!derivedKey) throw new Error('Thiếu mã phòng Ca Đêm.');

    this.roomKey = derivedKey;
    this.mode = options?.mode === 'coop' || !derivedKey.startsWith('solo:') ? 'coop' : 'solo';
    this.maxClients = this.mode === 'solo' ? 1 : HORROR_CONFIG.coop.maxPlayers;
    this.lobbyCode =
      typeof options?.lobbyCode === 'string' && options.lobbyCode.length > 0
        ? options.lobbyCode
        : derivedKey.startsWith('coop:')
          ? derivedKey.slice(5)
          : derivedKey.startsWith('party:')
            ? derivedKey.slice(6).replace(/-/g, '').slice(0, 6).toUpperCase()
            : null;
    this.partyId = typeof options?.partyId === 'string' ? options.partyId : null;
    this.createdAtIso = new Date().toISOString();

    this.setup();
    this.state.kind = 'horror';
    this.state.label =
      this.mode === 'coop'
        ? `VietProDev — Ca Đêm Co-op (${this.lobbyCode ?? 'Tổ đội'})`
        : 'VietProDev — Ca Đêm (3D)';

    this.onSecureMessage(
      'horror:sync',
      { bucket: 'ws.horror.ctrl', capacity: 12, refillPerSec: 4, maxBytes: 128 },
      (client) => {
        const rt = this.playersRuntime.get(client.sessionId);
        if (!rt) return;
        client.send('horror:init', {
          runId: rt.runId,
          seed: this.seed,
          scares: HORROR_SCARES.map((s) => s.id),
          isAdmin: rt.role === 'admin',
          mySessionId: client.sessionId,
          mode: this.mode,
          lobbyCode: this.lobbyCode,
        });
        this.sendSnapshot(client, rt, Date.now());
      },
    );

    this.onSecureMessage(
      'horror:ready',
      { bucket: 'ws.horror.ctrl', capacity: 8, refillPerSec: 2, maxBytes: 128 },
      (client, msg: unknown) => {
        if (this.phase !== 'BRIEFING') return;
        const rt = this.playersRuntime.get(client.sessionId);
        if (!rt) return;
        rt.ready = Boolean((msg as Record<string, unknown>)?.ready);
        this.broadcastAllSnapshots(Date.now());
      },
    );

    this.onSecureMessage(
      'horror:begin',
      { bucket: 'ws.horror.ctrl', capacity: 4, refillPerSec: 1, maxBytes: 128 },
      (client) => {
        if (this.phase !== 'BRIEFING') return;
        if (this.playersRuntime.size > 1 && client.sessionId !== this.hostSessionId) {
          client.send('horror:interact_result', {
            ok: false,
            targetId: 'lobby',
            message: 'Chỉ đội trưởng mới có thể bắt đầu Ca Đêm cho cả tổ đội.',
          });
          return;
        }
        const now = Date.now();
        this.phase = 'FLOOR1_QUIET';
        this.runStartMs = now;
        this.lastTickAtMs = now;
        this.peakPartySize = Math.max(1, this.playersRuntime.size);
        this.director = new HorrorDirector(this.seed, now);

        // Lock room so latecomers cannot join mid-horror run
        void this.lock();
        void this.removeOpenLobbyListing();

        for (const rt of this.playersRuntime.values()) {
          rt.safeUntilMs = now + 2_500;
          rt.ready = true;
        }
        this.broadcast('horror:sound', {
          sound: 'door_close',
          detail: 'Cửa chính VietProDev đóng sập sau lưng...',
        });
        this.ai.enterFloor1PeekMode(now);
        this.broadcastAllSnapshots(now);
      },
    );

    this.onSecureMessage(
      'horror:move',
      { bucket: 'ws.horror.move', capacity: 45, refillPerSec: 30, maxBytes: 512 },
      (client, msg: unknown) => {
        if (!msg || typeof msg !== 'object') return;
        this.handleMove(client, msg as Record<string, unknown>);
      },
    );

    this.onSecureMessage(
      'horror:interact',
      { bucket: 'ws.horror.act', capacity: 12, refillPerSec: 6, maxBytes: 256 },
      (client, msg: unknown) => {
        if (!msg || typeof msg !== 'object') return;
        const m = msg as Record<string, unknown>;
        this.handleInteract(client, String(m.targetId ?? ''), String(m.requestId ?? ''));
      },
    );

    this.onSecureMessage(
      'horror:bolt_door',
      { bucket: 'ws.horror.act', capacity: 12, refillPerSec: 6, maxBytes: 200 },
      (client, msg: unknown) => {
        if (!msg || typeof msg !== 'object') return;
        const m = msg as Record<string, unknown>;
        this.handleBoltDoor(client, String(m.doorId ?? ''));
      },
    );

    this.onSecureMessage(
      'horror:hide',
      { bucket: 'ws.horror.act', capacity: 8, refillPerSec: 4, maxBytes: 128 },
      (client, msg: unknown) => {
        if (!msg || typeof msg !== 'object') return;
        const m = msg as Record<string, unknown>;
        this.handleHide(client, String(m.spotId ?? ''));
      },
    );

    this.onSecureMessage(
      'horror:unhide',
      { bucket: 'ws.horror.act', capacity: 8, refillPerSec: 4, maxBytes: 128 },
      (client) => this.handleUnhide(client),
    );

    this.onSecureMessage(
      'horror:revive',
      { bucket: 'ws.horror.act', capacity: 10, refillPerSec: 5, maxBytes: 160 },
      (client, msg: unknown) => {
        if (!msg || typeof msg !== 'object') return;
        const target = (msg as Record<string, unknown>).targetSessionId;
        this.handleRevive(client, typeof target === 'string' && target.length > 0 ? target : null);
      },
    );

    this.onSecureMessage(
      'horror:quick_chat',
      { bucket: 'ws.horror.act', capacity: 6, refillPerSec: 2, maxBytes: 128 },
      (client, msg: unknown) => {
        if (!msg || typeof msg !== 'object') return;
        this.handleQuickChat(client, String((msg as Record<string, unknown>).kind ?? ''));
      },
    );

    this.onSecureMessage(
      'horror:flashlight',
      { bucket: 'ws.horror.act', capacity: 12, refillPerSec: 6, maxBytes: 128 },
      (client, msg: unknown) => {
        if (!msg || typeof msg !== 'object') return;
        const m = msg as Record<string, unknown>;
        this.handleFlashlight(client, Boolean(m.on), Boolean(m.reloadBattery));
      },
    );

    this.onSecureMessage(
      'horror:keypad',
      { bucket: 'ws.horror.act', capacity: 8, refillPerSec: 3, maxBytes: 256 },
      (client, msg: unknown) => {
        if (!msg || typeof msg !== 'object') return;
        const m = msg as Record<string, unknown>;
        this.handleKeypad(client, String(m.code ?? ''), String(m.requestId ?? ''));
      },
    );

    this.onSecureMessage(
      'horror:doppel_accuse',
      { bucket: 'ws.horror.act', capacity: 8, refillPerSec: 3, maxBytes: 200 },
      (client, msg: unknown) => {
        if (!msg || typeof msg !== 'object') return;
        const m = msg as Record<string, unknown>;
        const side = m.side === 'B' ? 'B' : 'A';
        this.handleDoppelAccuse(client, side, String(m.requestId ?? ''));
      },
    );

    this.onSecureMessage(
      'horror:seal_choice',
      { bucket: 'ws.horror.act', capacity: 6, refillPerSec: 2, maxBytes: 128 },
      (_client, msg: unknown) => {
        if (!msg || typeof msg !== 'object') return;
        const raw = (msg as Record<string, unknown>).choice;
        const choice: HorrorSealChoice = raw === 'release' ? 'release' : 'seal';
        this.handleSealChoice(choice);
      },
    );

    this.onSecureMessage(
      'horror:pause',
      { bucket: 'ws.horror.ctrl', capacity: 6, refillPerSec: 2, maxBytes: 128 },
      (client, msg: unknown) => {
        if (!msg || typeof msg !== 'object') return;
        this.handlePause(client, Boolean((msg as Record<string, unknown>).paused));
      },
    );

    this.onSecureMessage(
      'horror:ack_call',
      { bucket: 'ws.horror.ctrl', capacity: 6, refillPerSec: 2, maxBytes: 128 },
      () => {
        this.uncleCallUntilMs = 0;
        this.broadcastAllSnapshots(Date.now());
      },
    );

    this.onSecureMessage(
      'horror:unstuck',
      { bucket: 'ws.horror.ctrl', capacity: 3, refillPerSec: 0.2, maxBytes: 128 },
      (client) => this.handleUnstuck(client),
    );

    this.onSecureMessage(
      'horror:debug_scare',
      { bucket: 'ws.horror.ctrl', capacity: 10, refillPerSec: 4, maxBytes: 256 },
      (client, msg: unknown) => {
        const rt = this.playersRuntime.get(client.sessionId);
        if (!rt || rt.role !== 'admin') return;
        const scareId = String((msg as Record<string, unknown>)?.scareId ?? '');
        const ev = this.director.triggerNamedScare(scareId, rt.floor, Date.now(), {
          x: rt.x,
          z: rt.z,
          bypassLimits: true,
        });
        if (ev) {
          this.broadcast('horror:scare', ev);
        }
      },
    );

    this.lastTickAtMs = Date.now();
    this.simTimer = this.clock.setInterval(() => this.simTick(), 100);
  }

  override onJoin(client: Client, options: unknown, session: HorrorSession) {
    super.onJoin(client, options, session);

    if (session.horrorInit && !this.seedInitialized) {
      this.seedInitialized = true;
      this.seed = session.horrorInit.seed;
      this.mode = session.horrorInit.mode;
      this.maxClients = this.mode === 'solo' ? 1 : HORROR_CONFIG.coop.maxPlayers;
      if (session.horrorInit.lobbyCode) this.lobbyCode = session.horrorInit.lobbyCode;
      if (session.horrorInit.partyId) this.partyId = session.horrorInit.partyId;
      this.puzzle = new HorrorPuzzleEngine(this.seed);
      this.ai = new HorrorAiEngine(this.seed);
      this.director = new HorrorDirector(this.seed, Date.now());
    }

    const now = Date.now();
    if (this.disconnectedFreezeAtMs > 0) {
      this.totalPausedMs += Math.max(0, now - this.disconnectedFreezeAtMs);
      this.disconnectedFreezeAtMs = 0;
    }

    // Reconnecting player restores existing runtime state if present
    let rt = Array.from(this.playersRuntime.values()).find((p) => p.userId === session.userId);
    if (rt) {
      const oldSid = rt.sessionId;
      this.playersRuntime.delete(oldSid);
      rt.sessionId = client.sessionId;
      rt.lastMoveAtMs = now;
      this.playersRuntime.set(client.sessionId, rt);
      if (this.hostSessionId === oldSid) this.hostSessionId = client.sessionId;
    } else {
      const usedSlots = new Set(Array.from(this.playersRuntime.values()).map((p) => p.slotIndex));
      let slotIndex = 0;
      while (usedSlots.has(slotIndex) && slotIndex < 4) slotIndex += 1;
      const offset = SPAWN_OFFSETS[slotIndex % SPAWN_OFFSETS.length]!;
      const sp = HORROR_FLOORS[1].checkpointSpawn;

      rt = {
        sessionId: client.sessionId,
        userId: session.userId,
        runId: session.horrorInit?.runId ?? '',
        role: session.role,
        displayName: session.displayName,
        slotIndex,
        colorHex: HORROR_SQUAD_COLORS[slotIndex % HORROR_SQUAD_COLORS.length]!,
        ready: this.playersRuntime.size === 0, // host starts ready
        settled: false,
        escaped: false,
        floor: 1,
        x: Number((sp.x + offset[0]).toFixed(3)),
        y: HORROR_FLOOR_ELEVATION[1],
        z: Number((sp.z + offset[1]).toFixed(3)),
        yaw: sp.yaw,
        pitch: 0,
        crouching: false,
        sprinting: false,
        playerState: 'WALKING',
        staminaMs: HORROR_CONFIG.player.staminaMaxMs,
        staminaExhausted: false,
        hasFlashlight: true,
        flashlightOn: true,
        batteryMs: HORROR_CONFIG.flashlight.batteryMs,
        spareBatteries: 0, // Start with Flashlight ONLY — pick up every battery & item manually!
        hasStairKey: this.sharedHasStairKey,
        hasFloor2Key: this.sharedHasFloor2Key,
        hasCompass: false,
        hasTalisman: this.sharedHasTalisman,
        moving: false,
        hidingSpotId: null,
        safeUntilMs: now + 3_000,
        downedRemainingMs: 0,
        reviveProgress: 0,
        revivingTargetSessionId: null,
        personalCaughtCount: 0,
        lastMoveAtMs: now,
        lastNoiseAtMs: 0,
        lastQuickChatAtMs: 0,
        speedStrikes: 0,
      };
      this.playersRuntime.set(client.sessionId, rt);
      if (!this.hostSessionId) {
        this.hostSessionId = client.sessionId;
      }
      this.peakPartySize = Math.max(this.peakPartySize, this.playersRuntime.size);
    }

    if (this.phase === 'BRIEFING' && this.mode === 'coop') {
      void this.updateOpenLobbyListing();
    }

    client.send('horror:init', {
      runId: rt.runId,
      seed: this.seed,
      scares: HORROR_SCARES.map((s) => s.id),
      isAdmin: session.role === 'admin',
      mySessionId: client.sessionId,
      mode: this.mode,
      lobbyCode: this.lobbyCode,
    });
    this.broadcastAllSnapshots(now);
  }

  override async onLeave(client: Client, consented: boolean) {
    const rt = this.playersRuntime.get(client.sessionId);
    if (!consented && this.phase !== 'ESCAPED' && this.phase !== 'ABANDONED') {
      // Only freeze solo AI while waiting for reconnect; in Co-op remaining teammates keep playing! (Section 23)
      if (this.playersRuntime.size <= 1) {
        this.disconnectedFreezeAtMs = Date.now();
      }
      try {
        await this.allowReconnection(client, HORROR_CONFIG.run.reconnectGraceSec);
        this.disconnectedFreezeAtMs = 0;
        return;
      } catch {
        this.disconnectedFreezeAtMs = 0;
      }
    }

    this.playersRuntime.delete(client.sessionId);
    for (const [spotId, sid] of this.occupiedHideSpots.entries()) {
      if (sid === client.sessionId) this.occupiedHideSpots.delete(spotId);
    }
    for (const other of this.playersRuntime.values()) {
      if (other.revivingTargetSessionId === client.sessionId) {
        other.revivingTargetSessionId = null;
      }
    }

    if (rt && !rt.settled && rt.runId) {
      await this.abandonPlayerRun(rt, 'left');
    }

    // Transfer host to next remaining player if host left
    if (this.hostSessionId === client.sessionId) {
      const next = this.playersRuntime.values().next().value as HorrorPlayerRuntime | undefined;
      this.hostSessionId = next?.sessionId ?? '';
    }

    if (this.playersRuntime.size === 0) {
      await this.removeOpenLobbyListing();
      this.phase = 'ABANDONED';
    } else {
      if (this.phase === 'BRIEFING' && this.mode === 'coop') {
        void this.updateOpenLobbyListing();
      }
      this.broadcastAllSnapshots(Date.now());
    }

    return super.onLeave(client, consented);
  }

  override async onDispose() {
    if (this.simTimer) {
      this.simTimer.clear?.();
      this.simTimer = null;
    }
    await this.removeOpenLobbyListing();
    for (const rt of this.playersRuntime.values()) {
      if (!rt.settled && rt.runId) {
        await this.abandonPlayerRun(rt, 'disposed');
      }
    }
    return super.onDispose?.();
  }

  private async updateOpenLobbyListing(): Promise<void> {
    if (this.mode !== 'coop' || !this.lobbyCode || this.phase !== 'BRIEFING') return;
    try {
      const host = this.playersRuntime.get(this.hostSessionId) ?? this.playersRuntime.values().next().value;
      const payload = JSON.stringify({
        lobbyCode: this.lobbyCode,
        roomKey: this.roomKey,
        hostName: host?.displayName ?? 'Đội trưởng',
        playerCount: this.playersRuntime.size,
        maxPlayers: this.maxClients,
        createdAt: this.createdAtIso,
        updatedAtMs: Date.now(),
      });
      await getDeps()?.redis?.hset('horror:open_lobbies', this.roomKey, payload);
    } catch {
      /* best-effort lobby directory */
    }
  }

  private async removeOpenLobbyListing(): Promise<void> {
    if (!this.roomKey) return;
    try {
      await getDeps()?.redis?.hdel('horror:open_lobbies', this.roomKey);
    } catch {
      /* best-effort */
    }
  }

  private elapsedPlayMs(nowMs: number): number {
    if (this.runStartMs === 0) return 0;
    const currentPause = this.paused && this.pauseStartedAtMs > 0 ? nowMs - this.pauseStartedAtMs : 0;
    return Math.max(0, nowMs - this.runStartMs - this.totalPausedMs - currentPause);
  }

  private handleMove(client: Client, m: Record<string, unknown>): void {
    const rt = this.playersRuntime.get(client.sessionId);
    if (!rt) return;
    if (
      this.phase === 'BRIEFING' ||
      this.phase === 'CAUGHT' ||
      this.phase === 'ESCAPED' ||
      this.phase === 'ABANDONED'
    ) {
      return;
    }
    if (this.paused || rt.hidingSpotId || rt.playerState === 'CAPTURED' || rt.playerState === 'ESCAPED')
      return;

    const now = Date.now();
    const x = Number(m.x);
    const y = Number(m.y);
    const z = Number(m.z);
    const yaw = Number(m.yaw ?? rt.yaw);
    const pitch = Number(m.pitch ?? rt.pitch);
    const floorRaw = Number(m.floor ?? rt.floor);
    const isDowned = rt.playerState === 'DOWNED';
    const crouching = isDowned ? true : Boolean(m.crouching);
    const wantsSprint = !isDowned && Boolean(m.sprinting) && !crouching;

    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(yaw)) return;
    if (floorRaw !== 1 && floorRaw !== 2 && floorRaw !== 3 && floorRaw !== 4) return;
    const targetFloor = floorRaw as HorrorFloor;

    if (targetFloor >= 2 && !this.puzzle.f1StairUnlocked) {
      this.rejectMove(client, rt, 'Cửa cầu thang Tầng 1 chưa mở khóa.');
      return;
    }
    if (targetFloor >= 3 && !this.puzzle.f2StairUnlocked) {
      this.rejectMove(
        client,
        rt,
        'Cửa cầu thang lên Tầng 3 chưa mở khóa — cần lấy Chìa khóa từ Phòng học Tầng 2!',
      );
      return;
    }
    if (targetFloor === 4 && !this.puzzle.rooftopUnlocked) {
      this.rejectMove(client, rt, 'Cửa Sân Thượng chưa mở — cần ngắt đủ 3 Máy chủ bị ám ở Tầng 3!');
      return;
    }
    if (Math.abs(targetFloor - rt.floor) > 1) {
      this.rejectMove(client, rt, 'Không thể nhảy cóc tầng.');
      this.reportAntiCheat(rt, 'horror_floor_teleport', { from: rt.floor, to: targetFloor });
      return;
    }

    const dtSec = Math.max(0.02, Math.min(0.6, (now - rt.lastMoveAtMs) / 1000));
    const canSprint = wantsSprint && !rt.staminaExhausted && rt.staminaMs > 0;
    const maxSpeed = isDowned
      ? HORROR_CONFIG.coop.downedCrawlSpeed
      : crouching
        ? HORROR_CONFIG.player.crouchSpeed
        : canSprint
          ? HORROR_CONFIG.player.sprintSpeed
          : HORROR_CONFIG.player.walkSpeed;

    const dist = Math.hypot(x - rt.x, z - rt.z);
    const maxAllowed = maxSpeed * dtSec * 1.45 + (targetFloor !== rt.floor ? 3.8 : 0.65);
    if (dist > maxAllowed) {
      rt.speedStrikes += 1;
      this.rejectMove(client, rt, 'Tốc độ di chuyển bất thường.');
      if (rt.speedStrikes >= 3) {
        this.reportAntiCheat(rt, 'horror_speed_or_teleport', { dist, maxAllowed, floor: targetFloor });
        rt.speedStrikes = 0;
      }
      return;
    }
    rt.speedStrikes = Math.max(0, rt.speedStrikes - 1);

    const closedDoors = this.puzzle.getClosedDoorSet(targetFloor);
    const stairGateOpen =
      (targetFloor === 1 && !closedDoors.has('door_f1_stair_gate')) ||
      (targetFloor === 2 && (this.puzzle.f1StairUnlocked || this.puzzle.f2StairUnlocked)) ||
      (targetFloor === 3 && (this.puzzle.f2StairUnlocked || this.puzzle.rooftopUnlocked)) ||
      (targetFloor === 4 && !closedDoors.has('door_f4_rooftop_inox'));
    const inStairWell = x >= 1.02 && x <= 5.0 && z >= 4.12 && z <= 7.25;
    const onStairRamp =
      inStairWell && (Math.abs(y - HORROR_FLOOR_ELEVATION[targetFloor]) > 0.15 || stairGateOpen);

    if (
      !onStairRamp &&
      !horrorWalkable(targetFloor, x, z, { radius: 0.16, crouching, closedDoorIds: closedDoors })
    ) {
      if (!horrorWalkable(targetFloor, x, z, { radius: 0.04, crouching, closedDoorIds: closedDoors })) {
        this.rejectMove(client, rt);
        return;
      }
    }

    const prevFloor = rt.floor;
    rt.floor = targetFloor;
    rt.x = x;
    rt.y = Math.max(0, Math.min(13.5, y));
    rt.z = z;
    rt.yaw = yaw;
    rt.pitch = Math.max(-1.45, Math.min(1.45, pitch));
    rt.crouching = crouching;
    rt.sprinting = canSprint && dist > 0.02;
    rt.moving = dist > 0.015;
    if (!isDowned) {
      rt.playerState = rt.crouching ? 'CROUCHING' : rt.sprinting ? 'SPRINTING' : 'WALKING';
    }
    rt.lastMoveAtMs = now;

    // Emit movement noise to monster AI (downed players don't emit sprint noise)
    if (!isDowned && dist > 0.04 && now - rt.lastNoiseAtMs >= 380) {
      rt.lastNoiseAtMs = now;
      const noiseRadius = rt.sprinting
        ? HORROR_CONFIG.noise.sprintRadius
        : rt.crouching
          ? HORROR_CONFIG.noise.crouchRadius
          : HORROR_CONFIG.noise.walkRadius;
      this.ai.hearNoise(
        { floor: rt.floor, x: rt.x, z: rt.z, radius: noiseRadius, atMs: now, kind: 'move' },
        now,
      );
    }

    if (prevFloor !== targetFloor) {
      this.onPlayerChangedFloor(rt, prevFloor, targetFloor, now);
    }

    if (rt.floor === 4 && !this.sealDescentActive && !this.roofChaseStarted && rt.z >= 7.1) {
      const inox = this.puzzle.doorStates.get('door_f4_rooftop_inox');
      const inoxClosed = Boolean(inox && !inox.open);
      if (!inoxClosed) {
        // Player sprinted out without slamming the rooftop inox door -> ghost bursts out much sooner!
        const soon = now + HORROR_CONFIG.director.roofDoorDelayMs;
        this.roofChaseBurstAtMs =
          this.roofChaseBurstAtMs > 0 ? Math.min(this.roofChaseBurstAtMs, soon) : soon;
      } else if (this.roofChaseBurstAtMs === 0) {
        this.startRooftopDoorPounding(now);
      }
    }

    if (!isDowned && rt.floor === 4 && this.puzzle.rooftopUnlocked && !this.sealDescentActive) {
      const esc = HORROR_FLOORS[4].interactables.find((i) => i.id === 'rooftop_escape');
      if (esc && Math.hypot(rt.x - esc.x, rt.z - esc.z) <= 0.85) {
        void this.triggerPlayerEscape(client, rt, now, 'neighbor_rescue');
      }
    }
  }

  private startRooftopDoorPounding(now: number): void {
    const holdMs = HORROR_CONFIG.director.roofDoorBoltedHoldMs;
    const until = now + holdMs;
    this.roofChaseBurstAtMs = until;
    this.nextRoofDoorBangAtMs = now + 450;
    const st = this.puzzle.doorStates.get('door_f4_rooftop_inox');
    if (st) {
      st.open = false;
      st.bolted = true;
      st.poundingUntilMs = until;
      this.broadcast('horror:door', { ...st });
    }
  }

  private triggerUncleCallAndSealDescent(now: number): void {
    if (this.uncleCallReceived) return;
    this.uncleCallReceived = true;
    this.uncleCallUntilMs = now + HORROR_CONFIG.sealDescent.uncleCallDurationMs;
    this.sealDescentActive = true;
    this.phase = 'SEAL_DESCENT';
    this.checkpointFloor = 4;
    this.roofChaseStarted = true;
    this.roofChaseBurstAtMs = 0;

    // Make sure rooftop inox door & stair gates remain open for the dramatic descent!
    const inoxChanged = this.puzzle.setDoorOpen('door_f4_rooftop_inox', true);
    if (inoxChanged) this.broadcast('horror:door', inoxChanged);

    // Enraged Red-Eyed Demon awakens aggressively!
    this.ai.enterEnragedSealDescent(4, now, { x: 4.1, z: 9.9 });

    this.broadcast('horror:sound', { sound: 'phone_ring', floor: 4 });
    this.broadcast('horror:checkpoint', {
      floor: 4,
      label:
        '📞 CHÚ BA (THẦY BÙA) GỌI ĐẾN! QUỶ MẮT ĐỎ ĐÃ CUỒNG NỘ — QUAY NGƯỢC XUỐNG WC TẦNG 2 PHONG ẤN HOẶC NHẢY SANG NHÀ HÀNG XÓM!',
    });
    if (!this.sharedNotebook.some((e) => e.id === 'note_uncle_call')) {
      this.sharedNotebook.unshift({
        id: 'note_uncle_call',
        title: '📞 Cuộc Gọi Khẩn Của Chú Ba (Thầy Bùa)',
        category: 'note',
        body: '"Alô cháu à! Chú Ba đây! Lá bùa cháu đang cầm phát khí rồi — ấn phong cũ ở NHÀ VỆ SINH TẦNG 2 đã vỡ từ năm 2019!\n\nNếu muốn thoát thân an toàn ngay lúc này, nhảy sang Sân Thượng nhà hàng xóm cầu cứu. Còn nếu muốn phong ấn con Quỷ Mắt Đỏ vĩnh viễn: QUAY NGƯỢC TỪ SÂN THƯỢNG XUỐNG TẦNG 2, chạy vào WC Tầng 2 dán lá bùa vào trước tấm gương nứt!\n\nCẩn thận: nó đánh hơi thấy lá bùa rồi, nó đang CUỒNG NỘ truy lùng cháu gắt gao và đập vỡ chốt cửa nhanh hơn rất nhiều!"',
      });
    }
  }

  private onPlayerChangedFloor(
    rt: HorrorPlayerRuntime,
    _prevFloor: HorrorFloor,
    nextFloor: HorrorFloor,
    now: number,
  ): void {
    let unlockedCheckpoint: { floor: HorrorFloor; label: string } | null = null;

    if (this.sealDescentActive) {
      // During SEAL_DESCENT, keep Enraged Demon aggressively stalking the player's floor!
      if (nextFloor >= 2 && this.playersRuntime.size === 1) {
        rt.safeUntilMs = Math.max(rt.safeUntilMs, now + 1_800);
        this.ai.enterEnragedSealDescent(nextFloor, now);
      }
      return;
    }

    if (
      nextFloor === 2 &&
      this.phase !== 'FLOOR2_HUNT' &&
      this.phase !== 'FLOOR3_HUNT' &&
      this.phase !== 'ROOF_CHASE'
    ) {
      this.phase = 'FLOOR2_HUNT';
      this.checkpointFloor = 2;
      rt.safeUntilMs = now + 3_500;
      this.ai.enterFloor2DoppelgangerMode();
      this.puzzle.enterFloor2Doppelganger(now);
      unlockedCheckpoint = {
        floor: 2,
        label: 'Checkpoint Tầng 2 — Hình như anh Hoàng Tuấn vẫn đang tăng ca trong Phòng học...',
      };
    } else if (nextFloor === 3 && this.phase !== 'FLOOR3_HUNT' && this.phase !== 'ROOF_CHASE') {
      this.phase = 'FLOOR3_HUNT';
      this.checkpointFloor = 3;
      rt.safeUntilMs = now + 3_500;
      this.ai.wakeOnFloor(3, now);
      unlockedCheckpoint = {
        floor: 3,
        label: 'Checkpoint Tầng 3 — Nhặt La bàn đồng, sửa Server Phòng cuối & ngắt 3 Máy chủ bị ám!',
      };
    } else if (nextFloor === 4 && this.puzzle.rooftopUnlocked) {
      if (this.sharedHasTalisman && !this.uncleCallReceived) {
        this.triggerUncleCallAndSealDescent(now);
        this.reviveCapturedTeammatesAtCheckpoint(4, now);
        return;
      }
      if (this.phase !== 'ROOF_CHASE') {
        this.phase = 'ROOF_CHASE';
        this.checkpointFloor = 4;
        this.ai.state = 'DORMANT';
        this.roofChaseStarted = false;
        // Give player 4.2s to slam & bolt the rooftop inox door before the Red-Eyed Ghost bursts out!
        this.roofChaseBurstAtMs = now + 4_200;
        this.nextRoofDoorBangAtMs = 0;
        unlockedCheckpoint = {
          floor: 4,
          label: 'Checkpoint Sân Thượng — ĐÓNG CHỐT CỬA INOX [Q / E], rồi nhảy sang Nhà Hàng Xóm cầu cứu!',
        };
      }
    } else if (this.playersRuntime.size === 1) {
      if (nextFloor === 1) {
        this.ai.enterFloor1PeekMode(now);
      } else if (nextFloor === 2) {
        this.ai.enterFloor2DoppelgangerMode();
      } else if (nextFloor === 3) {
        this.ai.wakeOnFloor(3, now);
      }
    }

    if (unlockedCheckpoint) {
      this.broadcast('horror:checkpoint', unlockedCheckpoint);
      this.reviveCapturedTeammatesAtCheckpoint(unlockedCheckpoint.floor, now);
    }
  }

  private reviveCapturedTeammatesAtCheckpoint(floor: HorrorFloor, nowMs: number): void {
    const sp = HORROR_FLOORS[floor].checkpointSpawn;
    for (const p of this.playersRuntime.values()) {
      if (p.playerState !== 'CAPTURED') continue;
      const offset = SPAWN_OFFSETS[p.slotIndex % SPAWN_OFFSETS.length]!;
      p.floor = floor;
      p.x = sp.x + offset[0] * 0.5;
      p.y = HORROR_FLOOR_ELEVATION[floor];
      p.z = sp.z + offset[1] * 0.5;
      p.yaw = sp.yaw;
      p.playerState = 'WALKING';
      p.downedRemainingMs = 0;
      p.reviveProgress = 0;
      p.safeUntilMs = nowMs + HORROR_CONFIG.coop.reviveSafeMs;
      p.staminaMs = HORROR_CONFIG.player.staminaMaxMs;
      p.staminaExhausted = false;
      if (p.hasFlashlight) {
        p.batteryMs = Math.max(
          p.batteryMs,
          HORROR_CONFIG.flashlight.batteryMs * HORROR_CONFIG.coop.reviveMinBattery,
        );
      }
      const cl = this.clients.find((c) => c.sessionId === p.sessionId);
      cl?.send('horror:respawn', { floor, x: p.x, y: p.y, z: p.z, yaw: p.yaw });
      this.broadcast('horror:interact_result', {
        ok: true,
        targetId: 'checkpoint_revive',
        message: `✓ ${p.displayName} đã được hồi sinh tại Checkpoint Tầng ${floor}!`,
      });
    }
  }

  private handleInteract(client: Client, targetId: string, requestId: string): void {
    const rt = this.playersRuntime.get(client.sessionId);
    if (
      !rt ||
      this.paused ||
      this.phase === 'BRIEFING' ||
      this.phase === 'CAUGHT' ||
      this.phase === 'ESCAPED'
    )
      return;
    if (
      rt.hidingSpotId ||
      rt.playerState === 'DOWNED' ||
      rt.playerState === 'CAPTURED' ||
      rt.playerState === 'ESCAPED'
    ) {
      return;
    }

    const now = Date.now();
    const res = this.puzzle.interact({
      floor: rt.floor,
      playerX: rt.x,
      playerZ: rt.z,
      targetId,
      requestId,
      displayName: rt.displayName,
      hasStairKey: rt.hasStairKey || this.sharedHasStairKey,
      hasFloor2Key: rt.hasFloor2Key || this.sharedHasFloor2Key,
      hasFlashlight: rt.hasFlashlight,
      hasCompass: rt.hasCompass,
      hasTalisman: rt.hasTalisman || this.sharedHasTalisman,
      sealDescentActive: this.sealDescentActive,
      isCoop: this.isCoopSession,
      nowMs: now,
    });

    if (res.pickupKind === 'flashlight') {
      rt.hasFlashlight = true;
      rt.flashlightOn = true;
      rt.batteryMs = HORROR_CONFIG.flashlight.batteryMs;
    } else if (res.pickupKind === 'battery') {
      rt.spareBatteries += 1;
    } else if (res.pickupKind === 'compass') {
      rt.hasCompass = true;
    } else if (res.pickupKind === 'talisman') {
      this.sharedHasTalisman = true;
      for (const p of this.playersRuntime.values()) p.hasTalisman = true;
      if (this.isCoopSession) {
        this.broadcast('horror:interact_result', {
          ok: true,
          targetId: 'talisman_shared',
          message: `🧧 ${rt.displayName} đã tìm thấy LÁ BÙA CỔ TRẤN QUỶ cho cả đội! Mang lên Sân Thượng để Chú Ba gọi!`,
          sound: 'pickup_keys',
        });
      }
      if (
        !this.uncleCallReceived &&
        Array.from(this.playersRuntime.values()).some((p) => p.floor === 4 && !p.escaped)
      ) {
        this.triggerUncleCallAndSealDescent(now);
      }
    } else if (res.pickupKind === 'stair_key') {
      this.sharedHasStairKey = true;
      for (const p of this.playersRuntime.values()) p.hasStairKey = true;
      if (this.isCoopSession) {
        this.broadcast('horror:interact_result', {
          ok: true,
          targetId: 'stair_key_shared',
          message: `🔑 ${rt.displayName} đã tìm thấy Chìa khóa cầu thang cho cả đội!`,
          sound: 'pickup_keys',
        });
      }
    }

    if (res.notebookEntry) {
      if (!this.sharedNotebook.some((e) => e.id === res.notebookEntry!.id)) {
        this.sharedNotebook.unshift(res.notebookEntry);
        if (this.isCoopSession) {
          for (const other of this.clients) {
            if (other.sessionId === client.sessionId) continue;
            other.send('horror:interact_result', {
              ok: true,
              targetId,
              message: `📒 ${rt.displayName} vừa chia sẻ manh mối: ${res.notebookEntry.title}`,
              notebookEntry: res.notebookEntry,
            });
          }
        }
      }
    }

    if (res.noise) {
      this.ai.hearNoise({ ...res.noise, atMs: now }, now);
    }

    if (res.doorChanged) {
      this.broadcast('horror:door', res.doorChanged);
      if (
        res.doorChanged.id === 'door_f4_rooftop_inox' &&
        !res.doorChanged.open &&
        this.phase === 'ROOF_CHASE' &&
        !this.roofChaseStarted
      ) {
        this.startRooftopDoorPounding(now);
      }
    }

    if (res.progressStep === 'breaker_on' && this.phase === 'FLOOR1_QUIET') {
      this.phase = 'FLOOR1_HUNT';
      // Floor 1 has ZERO chase & ZERO approaching — queue a distant watch-and-flee sighting down the hall!
      this.ai.requestDistantFloor1Peek(now, 2_200);
      const phoneScare = this.director.triggerNamedScare('reception_phone_ring', 1, now, {
        x: 2.25,
        z: 9.85,
      });
      if (phoneScare) this.broadcast('horror:scare', phoneScare);
    } else if (res.progressStep === 'f1_email_read') {
      // Floor 1 NEVER lunges close behind your back — instead cue distant watching across the room!
      this.ai.requestDistantFloor1Peek(now, 1_400);
      client.send('horror:sound', {
        sound: 'breath_eerie',
        x: 1.75,
        z: 13.95,
        floor: 1,
      });
    } else if (res.progressStep === 'f1_stair_unlocked') {
      this.phase = 'STAIRWELL';
    } else if (res.progressStep === 'cursed_server_down') {
      this.broadcast('horror:sound', {
        sound: 'red_surge',
        x: rt.x,
        z: rt.z,
        floor: rt.floor,
      });
      if (this.isCoopSession) {
        this.broadcast('horror:interact_result', {
          ok: true,
          targetId,
          message: `⚡ ${rt.displayName} vừa ngắt 1 Máy chủ bị ám (${this.puzzle.cursedServersDown.size}/${HORROR_CONFIG.floor3.cursedServersTotal}) — Quỷ Mắt Đỏ đang lao tới!`,
        });
      }
    } else if (res.progressStep === 'rooftop_unlocked') {
      this.checkpointFloor = 4;
      this.broadcast('horror:interact_result', {
        ok: true,
        targetId: 'rooftop_unlocked',
        message: `🔓 ${rt.displayName} đã ngắt đủ 3/3 Máy chủ bị ám! Cửa Sân Thượng bật mở — CHẠY LÊN NGAY!`,
        sound: 'door_unlock',
      });
      this.reviveCapturedTeammatesAtCheckpoint(3, now);
    } else if (res.progressStep === 'neighbor_rescue' || res.progressStep === 'rooftop_escape') {
      void this.triggerPlayerEscape(client, rt, now, 'neighbor_rescue');
    } else if (res.progressStep === 'sealing_climax_start') {
      this.sealingClimaxActive = true;
      this.uncleCallUntilMs = 0;
      this.ai.state = 'DORMANT';
      this.ai.enragedMode = false;
      this.broadcast('horror:sealing_climax', { floor: 2, x: 2.25, z: 7.36 });
      this.broadcastAllSnapshots(now);
    } else if (res.progressStep === 'demon_sealed') {
      void this.triggerSquadSealEnding('demon_sealed', now);
    }

    client.send('horror:interact_result', {
      ok: res.ok,
      targetId,
      message: res.message,
      sound: res.sound,
      notebookEntry: res.notebookEntry,
      openKeypad: res.openKeypad,
      doorChanged: res.doorChanged,
    });
    this.broadcastAllSnapshots(now);
  }

  private handleBoltDoor(client: Client, doorId: string): void {
    const rt = this.playersRuntime.get(client.sessionId);
    if (
      !rt ||
      this.paused ||
      this.phase === 'BRIEFING' ||
      this.phase === 'CAUGHT' ||
      this.phase === 'ESCAPED' ||
      rt.hidingSpotId ||
      rt.playerState === 'DOWNED' ||
      rt.playerState === 'CAPTURED' ||
      rt.playerState === 'ESCAPED'
    ) {
      return;
    }
    const now = Date.now();
    const res = this.puzzle.boltDoor({
      floor: rt.floor,
      playerX: rt.x,
      playerZ: rt.z,
      doorId,
    });
    if (res.doorChanged) {
      this.broadcast('horror:door', res.doorChanged);
      if (
        res.doorChanged.id === 'door_f4_rooftop_inox' &&
        !res.doorChanged.open &&
        this.phase === 'ROOF_CHASE' &&
        !this.roofChaseStarted
      ) {
        this.startRooftopDoorPounding(now);
      }
    }
    if (res.noise) {
      this.ai.hearNoise({ ...res.noise, atMs: now }, now);
    }
    if (res.sound) {
      this.broadcast('horror:sound', { sound: res.sound, x: rt.x, z: rt.z, floor: rt.floor });
    }
    client.send('horror:interact_result', {
      ok: res.ok,
      targetId: doorId,
      message: res.message,
      sound: res.sound,
      doorChanged: res.doorChanged,
    });
    this.broadcastAllSnapshots(now);
  }

  private handleRevive(client: Client, targetSessionId: string | null): void {
    const rt = this.playersRuntime.get(client.sessionId);
    if (
      !rt ||
      rt.playerState === 'DOWNED' ||
      rt.playerState === 'CAPTURED' ||
      rt.playerState === 'ESCAPED' ||
      rt.hidingSpotId
    ) {
      return;
    }

    if (!targetSessionId) {
      rt.revivingTargetSessionId = null;
      return;
    }

    const target = this.playersRuntime.get(targetSessionId);
    if (!target || target.playerState !== 'DOWNED' || target.floor !== rt.floor) {
      rt.revivingTargetSessionId = null;
      return;
    }

    const dist = Math.hypot(target.x - rt.x, target.z - rt.z);
    if (dist > HORROR_CONFIG.coop.reviveRange + 0.35) {
      client.send('horror:interact_result', {
        ok: false,
        targetId: 'revive',
        message: 'Hãy tiến lại gần đồng đội hơn để cứu!',
      });
      return;
    }

    rt.revivingTargetSessionId = target.sessionId;
    this.broadcastAllSnapshots(Date.now());
  }

  private handleQuickChat(client: Client, kindRaw: string): void {
    const rt = this.playersRuntime.get(client.sessionId);
    if (!rt || this.phase === 'BRIEFING' || this.phase === 'ESCAPED' || rt.playerState === 'CAPTURED') return;

    const def = HORROR_QUICK_CHATS.find((q) => q.kind === kindRaw);
    if (!def) return;

    const now = Date.now();
    if (now - rt.lastQuickChatAtMs < HORROR_CONFIG.coop.quickChatCooldownMs) return;
    rt.lastQuickChatAtMs = now;

    const ping: HorrorQuickPing = {
      id: `ping_${++this.pingSeq}`,
      fromSessionId: rt.sessionId,
      fromName: rt.displayName,
      colorHex: rt.colorHex,
      kind: def.kind as HorrorQuickChatKind,
      text: `${def.icon} ${def.labelVi}`,
      floor: rt.floor,
      x: Number(rt.x.toFixed(2)),
      y: Number((rt.y + 1.65).toFixed(2)),
      z: Number(rt.z.toFixed(2)),
      createdAtMs: now,
      expiresAtMs: now + HORROR_CONFIG.coop.pingDurationMs,
    };
    this.activePings = [...this.activePings.filter((p) => p.expiresAtMs > now).slice(-5), ping];

    // Shouting on radio can draw the monster if nearby!
    if (def.noiseRadius > 0) {
      this.ai.hearNoise(
        { floor: rt.floor, x: rt.x, z: rt.z, radius: def.noiseRadius, atMs: now, kind: 'radio' },
        now,
      );
    }

    this.broadcast('horror:sound', { sound: 'keypad_beep', x: rt.x, z: rt.z, floor: rt.floor });
    this.broadcastAllSnapshots(now);
  }

  private handleHide(client: Client, spotId: string): void {
    const rt = this.playersRuntime.get(client.sessionId);
    if (
      !rt ||
      this.paused ||
      this.phase === 'CAUGHT' ||
      this.phase === 'ESCAPED' ||
      rt.playerState === 'DOWNED' ||
      rt.playerState === 'CAPTURED' ||
      rt.playerState === 'ESCAPED'
    ) {
      return;
    }
    if (rt.hidingSpotId) return;

    const spot = getHorrorHideSpot(spotId);
    if (!spot || spot.floor !== rt.floor) return;
    if (this.occupiedHideSpots.has(spot.id)) {
      client.send('horror:interact_result', {
        ok: false,
        targetId: spotId,
        message: 'Chỗ trốn này đang có đồng đội ẩn nấp!',
      });
      return;
    }

    const dist = Math.hypot(rt.x - spot.standX, rt.z - spot.standZ);
    if (dist > HORROR_CONFIG.player.interactRange) {
      client.send('horror:interact_result', {
        ok: false,
        targetId: spotId,
        message: 'Hãy đứng gần hơn để trốn.',
      });
      return;
    }

    const now = Date.now();
    const closedDoors = this.puzzle.getClosedDoorSet(rt.floor);
    this.ai.onPlayerEnteredHideSpot(this.toAiView(rt), spot.id, closedDoors, now);

    rt.revivingTargetSessionId = null;
    rt.hidingSpotId = spot.id;
    rt.playerState = 'HIDING';
    rt.sprinting = false;
    rt.crouching = spot.kind === 'under_desk';
    rt.x = spot.hideX;
    rt.z = spot.hideZ;
    rt.yaw = spot.peekYaw;
    this.occupiedHideSpots.set(spot.id, client.sessionId);

    if (rt.floor >= 2 && spot.kind === 'locker' && Math.hypot(this.ai.x - rt.x, this.ai.z - rt.z) > 6.0) {
      const sc = this.director.triggerNamedScare('locker_face_jumpscare', rt.floor, now, {
        x: rt.x,
        z: rt.z,
      });
      if (sc) client.send('horror:scare', sc);
    }

    client.send('horror:sound', { sound: spot.kind === 'locker' ? 'locker_metal' : 'door_close' });
    this.broadcastAllSnapshots(now);
  }

  private handleUnhide(client: Client): void {
    const rt = this.playersRuntime.get(client.sessionId);
    if (!rt || !rt.hidingSpotId) return;
    const spot = getHorrorHideSpot(rt.hidingSpotId);
    this.occupiedHideSpots.delete(rt.hidingSpotId);
    rt.hidingSpotId = null;
    rt.playerState = 'WALKING';
    if (spot) {
      rt.x = spot.standX;
      rt.z = spot.standZ;
      rt.crouching = spot.kind === 'under_desk';
    }
    client.send('horror:sound', { sound: spot?.kind === 'locker' ? 'locker_metal' : 'door_open' });
    this.broadcastAllSnapshots(Date.now());
  }

  private handleFlashlight(client: Client, on: boolean, reloadBattery: boolean): void {
    const rt = this.playersRuntime.get(client.sessionId);
    if (!rt || !rt.hasFlashlight || rt.playerState === 'CAPTURED') return;

    if (reloadBattery && rt.spareBatteries > 0 && rt.batteryMs < HORROR_CONFIG.flashlight.batteryMs * 0.92) {
      rt.spareBatteries -= 1;
      rt.batteryMs = Math.min(
        HORROR_CONFIG.flashlight.batteryMs,
        rt.batteryMs + HORROR_CONFIG.flashlight.batteryMs * HORROR_CONFIG.flashlight.batteryRestoreRatio,
      );
      client.send('horror:sound', { sound: 'pickup_keys' });
      client.send('horror:interact_result', {
        ok: true,
        targetId: 'flashlight',
        message: 'Đã thay pin mới cho đèn pin!',
      });
    } else if (on && rt.batteryMs <= 0) {
      if (rt.spareBatteries > 0) {
        rt.spareBatteries -= 1;
        rt.batteryMs = HORROR_CONFIG.flashlight.batteryMs * HORROR_CONFIG.flashlight.batteryRestoreRatio;
        rt.flashlightOn = true;
      } else {
        rt.flashlightOn = false;
        client.send('horror:interact_result', {
          ok: false,
          targetId: 'flashlight',
          message: 'Đèn pin đã cạn pin và không còn pin dự phòng!',
        });
      }
    } else {
      rt.flashlightOn = on && rt.batteryMs > 0;
    }

    client.send('horror:sound', { sound: 'switch_click' });
    this.broadcastAllSnapshots(Date.now());
  }

  private handleKeypad(client: Client, code: string, requestId: string): void {
    const rt = this.playersRuntime.get(client.sessionId);
    if (
      !rt ||
      this.paused ||
      this.phase === 'CAUGHT' ||
      this.phase === 'ESCAPED' ||
      rt.playerState === 'DOWNED'
    ) {
      return;
    }
    const now = Date.now();
    const res = this.puzzle.submitKeypad({
      floor: rt.floor,
      playerX: rt.x,
      playerZ: rt.z,
      code,
      requestId,
      nowMs: now,
    });

    if (res.noise) {
      this.ai.hearNoise({ ...res.noise, atMs: now }, now);
    }
    if (res.unlocked) {
      this.checkpointFloor = Math.max(this.checkpointFloor, 4) as HorrorFloor;
      if (res.doorChanged) this.broadcast('horror:door', res.doorChanged);
      this.broadcast('horror:interact_result', {
        ok: true,
        targetId: 'keypad',
        message: `🔓 ${rt.displayName} đã nhập đúng mật khẩu mở khóa Sân Thượng! CHẠY LÊN NGAY!`,
        sound: 'door_unlock',
      });
      this.reviveCapturedTeammatesAtCheckpoint(3, now);
    }
    client.send('horror:keypad_result', res);
    this.broadcastAllSnapshots(now);
  }

  private handleDoppelAccuse(client: Client, side: 'A' | 'B', requestId: string): void {
    const rt = this.playersRuntime.get(client.sessionId);
    if (
      !rt ||
      this.paused ||
      this.phase === 'CAUGHT' ||
      this.phase === 'ESCAPED' ||
      rt.playerState === 'DOWNED'
    ) {
      return;
    }
    const now = Date.now();
    const res = this.puzzle.accuseDoppelganger({
      floor: rt.floor,
      side,
      requestId,
      nowMs: now,
    });
    if (res.grantedFloor2Key) {
      this.sharedHasFloor2Key = true;
      for (const p of this.playersRuntime.values()) p.hasFloor2Key = true;
      this.broadcast('horror:sound', { sound: 'pickup_keys', floor: 2 });
      this.broadcast('horror:sound', { sound: 'ghost_laugh', x: 3.05, z: 11.1, floor: 2 });
      this.broadcast('horror:interact_result', {
        ok: true,
        targetId: 'doppel_twist',
        message: '🔑 Đã nhận Chìa khóa lên Tầng 3!',
        sound: 'pickup_keys',
      });
    } else if (res.restartFromStart) {
      // Wrong Floor 2 Doppelgänger guess -> dramatic jumpscare blackout & full restart back to Floor 1!
      rt.personalCaughtCount += 1;
      this.teamCaughtCount += 1;
      this.broadcast('horror:sound', { sound: 'jumpscare_2', floor: 2 });
      this.broadcast('horror:interact_result', {
        ok: true,
        targetId: 'doppel_accuse',
        message: res.message,
        sound: 'jumpscare_2',
      });
      this.triggerFullRestartCatch(now);
      return;
    } else {
      if (res.sound) {
        client.send('horror:sound', { sound: res.sound, floor: 2 });
      }
      client.send('horror:interact_result', {
        ok: res.ok,
        targetId: 'doppel_accuse',
        message: res.message,
        sound: res.sound,
      });
    }
    this.broadcastAllSnapshots(now);
  }

  private handlePause(client: Client, wantsPause: boolean): void {
    // Section 23: In Co-op (2+ players), Pause NEVER freezes the server/monster!
    if (this.isCoopSession) {
      const rt = this.playersRuntime.get(client.sessionId);
      if (rt) this.sendSnapshot(client, rt, Date.now());
      return;
    }

    const now = Date.now();
    if (wantsPause && !this.paused) {
      if (this.totalPausedMs >= HORROR_CONFIG.pause.maxTotalMs) {
        client.send('horror:interact_result', {
          ok: false,
          targetId: 'pause',
          message: 'Đã hết thời gian tạm dừng tối đa (5 phút) trong lượt này!',
        });
        return;
      }
      this.paused = true;
      this.pauseStartedAtMs = now;
    } else if (!wantsPause && this.paused) {
      this.totalPausedMs += Math.max(0, now - this.pauseStartedAtMs);
      this.paused = false;
      this.pauseStartedAtMs = 0;
      this.lastTickAtMs = now;
    }
    const rt = this.playersRuntime.get(client.sessionId);
    if (rt) this.sendSnapshot(client, rt, now);
  }

  private handleUnstuck(client: Client): void {
    const rt = this.playersRuntime.get(client.sessionId);
    if (!rt || this.phase === 'ESCAPED' || this.phase === 'ABANDONED') return;
    rt.personalCaughtCount += 1;
    this.teamCaughtCount += 1;
    this.respawnSinglePlayerAtCheckpoint(client, rt, Date.now());
    client.send('horror:interact_result', {
      ok: true,
      targetId: 'unstuck',
      message: 'Đã đưa bạn về điểm hồi sinh gần nhất.',
    });
  }

  private simTick(): void {
    const now = Date.now();
    const dtMs = Math.max(10, Math.min(250, now - this.lastTickAtMs));
    const dtSec = dtMs / 1000;
    this.lastTickAtMs = now;

    if (this.phase === 'BRIEFING') {
      // Periodic BRIEFING keepalive so late-mounting/reconnecting clients never miss the initial snapshot.
      if (now - this.lastBroadcastAtMs >= 1_500 && this.clients.length > 0) {
        this.lastBroadcastAtMs = now;
        this.broadcastAllSnapshots(now);
      }
      return;
    }
    if (this.phase === 'ESCAPED' || this.phase === 'ABANDONED') return;
    if (this.sealingClimaxActive) return;
    if (this.disconnectedFreezeAtMs > 0 && !this.isCoopSession) return;

    if (this.paused && !this.isCoopSession) {
      if (this.totalPausedMs + (now - this.pauseStartedAtMs) >= HORROR_CONFIG.pause.maxTotalMs) {
        this.totalPausedMs = HORROR_CONFIG.pause.maxTotalMs;
        this.paused = false;
        this.pauseStartedAtMs = 0;
      } else {
        return;
      }
    }

    if (this.elapsedPlayMs(now) > HORROR_CONFIG.run.maxDurationMs) {
      for (const rt of this.playersRuntime.values()) {
        if (!rt.settled && rt.runId) void this.abandonPlayerRun(rt, 'timeout');
      }
      this.phase = 'ABANDONED';
      this.broadcast('horror:abandoned', { reason: 'Hết thời gian tối đa của lượt chơi (60 phút).' });
      return;
    }

    // Advance Floor 2 Doppelgänger Trial timeline (Classroom Entry -> Cutscene -> Investigating -> Twist Vanish)
    const f2PlayersPos = Array.from(this.playersRuntime.values())
      .filter((p) => p.floor === 2 && !p.escaped && p.playerState !== 'CAPTURED')
      .map((p) => ({ x: p.x, z: p.z }));
    const doppelCue = this.puzzle.tickDoppelganger(now, f2PlayersPos);
    if (doppelCue === 'cutscene_started') {
      const clDoor = this.puzzle.doorStates.get('door_f2_classroom');
      if (clDoor) this.broadcast('horror:door', { ...clDoor });
      this.broadcast('horror:sound', { sound: 'footstep_soft', x: 0.72, z: 9.1, floor: 2 });
      this.broadcast('horror:sound', { sound: 'stinger_unease', floor: 2 });
      this.broadcastAllSnapshots(now);
    } else if (doppelCue === 'investigating_started' || doppelCue === 'twist_vanished') {
      if (doppelCue === 'twist_vanished') {
        this.broadcast('horror:sound', { sound: 'switch_click', floor: 2 });
      }
      this.broadcastAllSnapshots(now);
    }

    // Expire old quick-radio pings
    if (this.activePings.length > 0) {
      this.activePings = this.activePings.filter((p) => p.expiresAtMs > now);
    }

    // Pending squad/solo respawn (or full Floor 1 restart after wrong Floor 2 accusation!)
    if (this.phase === 'CAUGHT' && this.squadRespawnAtMs > 0 && now >= this.squadRespawnAtMs) {
      this.squadRespawnAtMs = 0;
      if (this.pendingFullRestart) {
        this.pendingFullRestart = false;
        this.restartRunFromBeginning(now);
      } else {
        this.respawnSquadAtCheckpoint(now);
      }
      return;
    }
    if (this.phase === 'CAUGHT') return;

    // Monster brief recovery pause after downing a teammate in Co-op
    if (this.monsterRecoverAtMs > 0 && now >= this.monsterRecoverAtMs) {
      this.monsterRecoverAtMs = 0;
      this.ai.resumeAfterCoopDown(now);
    }

    // Rooftop bolted inox door violent banging + door burst jumpscare!
    if (this.phase === 'ROOF_CHASE' && !this.roofChaseStarted && this.roofChaseBurstAtMs > 0) {
      const inoxSt = this.puzzle.doorStates.get('door_f4_rooftop_inox');
      if (
        inoxSt &&
        !inoxSt.open &&
        inoxSt.bolted &&
        now < this.roofChaseBurstAtMs &&
        this.nextRoofDoorBangAtMs > 0 &&
        now >= this.nextRoofDoorBangAtMs
      ) {
        this.nextRoofDoorBangAtMs = now + 880;
        this.broadcast('horror:sound', { sound: 'door_bang', x: 1.13, z: 4.92, floor: 4 });
      }
      if (now >= this.roofChaseBurstAtMs) {
        this.roofChaseStarted = true;
        this.roofChaseBurstAtMs = 0;
        this.nextRoofDoorBangAtMs = 0;
        const changed = this.puzzle.breakDoorBolt('door_f4_rooftop_inox');
        if (changed) this.broadcast('horror:door', changed);
        this.ai.wakeOnFloor(4, now, { x: 0.72, z: 4.92 });
        const sc = this.director.triggerNamedScare('rooftop_door_burst', 4, now, {
          x: 1.13,
          z: 4.92,
          bypassLimits: true,
        });
        if (sc) this.broadcast('horror:scare', sc);
      }
    }

    // Process Co-op revives & bleedouts, stamina, flashlight battery
    const aiPlayers = new Map<string, HorrorAiPlayerView>();
    const activeRescues = new Set<string>();

    for (const rt of this.playersRuntime.values()) {
      // Stamina drain / regen
      const recentlyMoved = now - rt.lastMoveAtMs < 350;
      if (rt.sprinting && recentlyMoved && !rt.hidingSpotId && rt.playerState !== 'DOWNED') {
        rt.staminaMs = Math.max(0, rt.staminaMs - dtMs);
        if (rt.staminaMs <= 0) {
          rt.staminaExhausted = true;
          rt.sprinting = false;
          this.ai.hearNoise(
            {
              floor: rt.floor,
              x: rt.x,
              z: rt.z,
              radius: HORROR_CONFIG.noise.pantRadius,
              atMs: now,
              kind: 'pant',
            },
            now,
          );
        }
      } else {
        const idleMult = recentlyMoved ? 1 : HORROR_CONFIG.player.staminaRegenIdleMult;
        const rate = (HORROR_CONFIG.player.staminaMaxMs / HORROR_CONFIG.player.staminaRegenMs) * idleMult;
        rt.staminaMs = Math.min(HORROR_CONFIG.player.staminaMaxMs, rt.staminaMs + dtMs * rate);
        if (
          rt.staminaExhausted &&
          rt.staminaMs >= HORROR_CONFIG.player.staminaMaxMs * HORROR_CONFIG.player.staminaRecoverThreshold
        ) {
          rt.staminaExhausted = false;
        }
      }

      // Flashlight battery drain
      if (
        rt.hasFlashlight &&
        rt.flashlightOn &&
        rt.playerState !== 'CAPTURED' &&
        rt.playerState !== 'ESCAPED'
      ) {
        rt.batteryMs = Math.max(0, rt.batteryMs - dtMs);
        if (rt.batteryMs <= 0) rt.flashlightOn = false;
      }

      // Active revive progress if this player is reviving a downed teammate!
      if (rt.revivingTargetSessionId) {
        const target = this.playersRuntime.get(rt.revivingTargetSessionId);
        const valid =
          target &&
          target.playerState === 'DOWNED' &&
          target.floor === rt.floor &&
          rt.playerState !== 'DOWNED' &&
          rt.playerState !== 'CAPTURED' &&
          !rt.hidingSpotId &&
          Math.hypot(target.x - rt.x, target.z - rt.z) <= HORROR_CONFIG.coop.reviveRange + 0.45;
        if (!valid || !target) {
          rt.revivingTargetSessionId = null;
        } else {
          activeRescues.add(target.sessionId);
          target.reviveProgress = Math.min(
            1,
            target.reviveProgress + dtMs / HORROR_CONFIG.coop.reviveDurationMs,
          );
          if (target.reviveProgress >= 1) {
            this.completeRevive(rt, target, now);
          }
        }
      }

      aiPlayers.set(rt.sessionId, this.toAiView(rt));
    }

    // Tick downed bleedout timers (paused while actively being rescued!)
    for (const rt of this.playersRuntime.values()) {
      if (rt.playerState !== 'DOWNED') continue;
      if (activeRescues.has(rt.sessionId)) continue;
      rt.reviveProgress = Math.max(0, rt.reviveProgress - dtSec * 0.3);
      rt.downedRemainingMs = Math.max(0, rt.downedRemainingMs - dtMs);
      if (rt.downedRemainingMs <= 0) {
        rt.playerState = 'CAPTURED';
        rt.flashlightOn = false;
        this.broadcast('horror:interact_result', {
          ok: false,
          targetId: 'captured',
          message: `💀 ${rt.displayName} đã bị kéo vào bóng tối! Hãy mở Checkpoint tiếp theo để hồi sinh đồng đội.`,
        });
        if (this.checkSquadWipe(now)) return;
      }
    }

    const livingPlayers = Array.from(this.playersRuntime.values()).filter(
      (p) => p.playerState !== 'DOWNED' && p.playerState !== 'CAPTURED' && p.playerState !== 'ESCAPED',
    );
    if (livingPlayers.length === 0) {
      // Everyone escaped -> finish room phase
      if (Array.from(this.playersRuntime.values()).every((p) => p.escaped)) {
        this.phase = 'ESCAPED';
      }
      return;
    }

    // Multi-floor Co-op AI relocation:
    // Normally operate on highest active player floor; during SEAL_DESCENT relentlessly track lowest descending player >= F2!
    if (this.ai.state !== 'CATCH' && !livingPlayers.some((p) => p.floor === this.ai.floor)) {
      if (this.sealDescentActive) {
        const descentTarget = livingPlayers.reduce<HorrorFloor>(
          (best, p) => (p.floor >= 2 && p.floor < best ? p.floor : best),
          4,
        );
        this.ai.enterEnragedSealDescent(descentTarget, now);
      } else {
        const highestFloor = livingPlayers.reduce<HorrorFloor>(
          (best, p) => (p.floor > best ? p.floor : best),
          livingPlayers[0]!.floor,
        );
        if (highestFloor <= 3 || this.roofChaseStarted) {
          this.ai.wakeOnFloor(highestFloor, now);
        }
      }
    }

    // Pick closest living player for Director tension telemetry
    const leadPlayer = livingPlayers.find((p) => p.floor === this.ai.floor) ?? livingPlayers[0]!;

    const closedDoors = this.puzzle.getClosedDoorSet(this.ai.floor);
    const boltedDoors = this.puzzle.getBoltedDoorSet(this.ai.floor);
    const dirResult = this.director.tick({
      nowMs: now,
      dtSec,
      phase: this.phase,
      playerFloor: leadPlayer.floor,
      playerX: leadPlayer.x,
      playerZ: leadPlayer.z,
      monsterFloor: this.ai.floor,
      monsterDist: Math.hypot(this.ai.x - leadPlayer.x, this.ai.z - leadPlayer.z),
      monsterChasing: this.ai.state === 'CHASE',
    });

    if (dirResult.nudgePatrolNearPlayer && this.ai.floor === leadPlayer.floor) {
      this.ai.nudgeToward(leadPlayer.x, leadPlayer.z, closedDoors);
    }
    if (dirResult.closeDoorId) {
      const changed = this.puzzle.setDoorOpen(dirResult.closeDoorId, false);
      if (changed) {
        this.broadcast('horror:door', changed);
        this.broadcast('horror:sound', { sound: 'door_close' });
      }
    }
    for (const sc of dirResult.scares) {
      this.broadcast('horror:scare', sc);
    }

    // Scale monster speed slightly for Co-op squads (Section 23 difficulty balance)
    const speedMult =
      1 + Math.max(0, livingPlayers.length - 1) * HORROR_CONFIG.coop.monsterSpeedScalePerExtraPlayer;

    const aiOut = this.ai.tick({
      dtSec,
      nowMs: now,
      players: aiPlayers,
      closedDoors,
      boltedDoors,
      blackoutActive: dirResult.blackoutActive,
      roofChaseActive: this.roofChaseStarted,
      speedMultiplier: speedMult,
    });

    if (aiOut.peekFled) {
      this.broadcast('horror:sound', {
        sound: 'monster_spot',
        x: this.ai.x,
        z: this.ai.z,
        floor: 1,
      });
      this.broadcast('horror:sound', {
        sound: 'footstep_heavy',
        x: this.ai.x,
        z: this.ai.z,
        floor: 1,
      });
    }
    if (aiOut.compassAlarm) {
      this.broadcast('horror:sound', {
        sound: 'compass_alarm',
        floor: 3,
      });
    }
    if (aiOut.poundingDoorId) {
      const changed = this.puzzle.setDoorPounding(aiOut.poundingDoorId, aiOut.poundingUntilMs);
      if (changed) this.broadcast('horror:door', changed);
      this.broadcast('horror:sound', {
        sound: 'door_bang',
        x: this.ai.x,
        z: this.ai.z,
        floor: this.ai.floor,
      });
    }
    if (aiOut.brokenBoltDoorId) {
      const changed = this.puzzle.breakDoorBolt(aiOut.brokenBoltDoorId);
      if (changed) this.broadcast('horror:door', changed);
      this.broadcast('horror:sound', {
        sound: 'door_bang',
        x: this.ai.x,
        z: this.ai.z,
        floor: this.ai.floor,
      });
      this.broadcast('horror:interact_result', {
        ok: false,
        targetId: aiOut.brokenBoltDoorId,
        message: '💥 QUỶ MẮT ĐỎ ĐÃ PHÁ TUNG CHỐT CỬA! CHẠY NGAY!',
      });
    }
    if (aiOut.redSurgeStarted === 'WARNING') {
      this.broadcast('horror:sound', { sound: 'red_surge', floor: 3 });
      this.broadcast('horror:interact_result', {
        ok: false,
        targetId: 'red_surge',
        message: '🩸 CẢNH BÁO ĐÈN ĐỎ MÁU! TẮT ĐÈN PIN [F] VÀ NGỒI IM / CHỐT CỬA [Q] NGAY!',
      });
    } else if (aiOut.redSurgeStarted === 'ACTIVE') {
      this.broadcast('horror:sound', { sound: 'red_surge', floor: 3 });
    }
    if (aiOut.forcedOpenDoorId) {
      const changed = this.puzzle.setDoorOpen(aiOut.forcedOpenDoorId, true);
      if (changed) {
        this.broadcast('horror:door', changed);
        this.broadcast('horror:sound', {
          sound: 'door_open',
          x: this.ai.x,
          z: this.ai.z,
          floor: this.ai.floor,
        });
      }
    }
    if (aiOut.spottedPlayer) {
      this.director.recordEncounter(now, 25);
      this.broadcast('horror:sound', {
        sound: 'monster_spot',
        x: this.ai.x,
        z: this.ai.z,
        floor: this.ai.floor,
      });
    }
    if (aiOut.caughtSessionId) {
      this.handleCatch(aiOut.caughtSessionId, now);
      return;
    }

    if (now - this.lastBroadcastAtMs >= 95) {
      this.lastBroadcastAtMs = now;
      this.broadcastAllSnapshots(now);
    }
  }

  private completeRevive(rescuer: HorrorPlayerRuntime, target: HorrorPlayerRuntime, nowMs: number): void {
    rescuer.revivingTargetSessionId = null;
    target.playerState = 'WALKING';
    target.downedRemainingMs = 0;
    target.reviveProgress = 0;
    target.crouching = false;
    target.safeUntilMs = nowMs + HORROR_CONFIG.coop.reviveSafeMs;
    target.staminaMs = HORROR_CONFIG.player.staminaMaxMs;
    target.staminaExhausted = false;
    if (target.hasFlashlight) {
      target.batteryMs = Math.max(
        target.batteryMs,
        HORROR_CONFIG.flashlight.batteryMs * HORROR_CONFIG.coop.reviveMinBattery,
      );
    }
    this.broadcast('horror:sound', { sound: 'pickup_keys', x: target.x, z: target.z, floor: target.floor });
    this.broadcast('horror:interact_result', {
      ok: true,
      targetId: 'revive_done',
      message: `✓ ${rescuer.displayName} đã cứu ${target.displayName} đứng dậy!`,
    });
    this.broadcastAllSnapshots(nowMs);
  }

  private handleCatch(sessionId: string, nowMs: number): void {
    const rt = this.playersRuntime.get(sessionId);
    if (!rt) return;

    rt.personalCaughtCount += 1;
    this.teamCaughtCount += 1;
    rt.revivingTargetSessionId = null;
    if (rt.hidingSpotId) {
      this.occupiedHideSpots.delete(rt.hidingSpotId);
      rt.hidingSpotId = null;
    }

    const sc: HorrorScareEvent = this.director.triggerNamedScare('catch_jumpscare', rt.floor, nowMs, {
      x: this.ai.x,
      z: this.ai.z,
      bypassLimits: true,
    }) ?? {
      scareId: 'catch_jumpscare',
      tier: 'jumpscare',
      floor: rt.floor,
      x: this.ai.x,
      z: this.ai.z,
    };

    const victimClient = this.clients.find((c) => c.sessionId === sessionId);
    victimClient?.send('horror:scare', sc);

    // Count remaining living (standing/hiding) teammates excluding victim
    const otherLiving = Array.from(this.playersRuntime.values()).filter(
      (p) =>
        p.sessionId !== sessionId &&
        p.playerState !== 'DOWNED' &&
        p.playerState !== 'CAPTURED' &&
        p.playerState !== 'ESCAPED',
    );

    if (this.isCoopSession && otherLiving.length > 0) {
      // CO-OP DOWNED STATE: teammate can rush over and rescue within 35s!
      rt.playerState = 'DOWNED';
      rt.crouching = true;
      rt.sprinting = false;
      rt.downedRemainingMs = HORROR_CONFIG.coop.downedBleedoutMs;
      rt.reviveProgress = 0;
      this.monsterRecoverAtMs = nowMs + 1_800;

      this.broadcast('horror:interact_result', {
        ok: false,
        targetId: 'teammate_downed',
        message: `🆘 ${rt.displayName} bị hạ tại Tầng ${rt.floor}! Chạy tới nhấn [E] để cứu trong 35 giây!`,
        sound: 'monster_growl',
      });
      this.broadcastAllSnapshots(nowMs);
      return;
    }

    // SOLO OR TOTAL SQUAD WIPE -> Checkpoint Respawn!
    this.triggerSquadWipe(nowMs, victimClient);
  }

  private checkSquadWipe(nowMs: number): boolean {
    const remainingStanding = Array.from(this.playersRuntime.values()).filter(
      (p) => p.playerState !== 'DOWNED' && p.playerState !== 'CAPTURED' && p.playerState !== 'ESCAPED',
    );
    const anyNotEscaped = Array.from(this.playersRuntime.values()).some((p) => !p.escaped);
    if (remainingStanding.length === 0 && anyNotEscaped) {
      this.triggerSquadWipe(nowMs);
      return true;
    }
    return false;
  }

  private triggerFullRestartCatch(nowMs: number): void {
    this.phase = 'CAUGHT';
    this.pendingFullRestart = true;
    this.squadRespawnAtMs = nowMs + HORROR_CONFIG.respawn.caughtDelayMs;
    this.monsterRecoverAtMs = 0;
    for (const p of this.playersRuntime.values()) {
      if (!p.escaped) {
        p.playerState = 'CAUGHT';
        p.revivingTargetSessionId = null;
        if (p.hidingSpotId) {
          this.occupiedHideSpots.delete(p.hidingSpotId);
          p.hidingSpotId = null;
        }
      }
    }
    this.broadcast('horror:caught', {
      caughtCount: this.teamCaughtCount,
      checkpointFloor: 1,
      respawnInMs: HORROR_CONFIG.respawn.caughtDelayMs,
      squadWipe: this.isCoopSession,
      restartFromStart: true,
    });
    this.broadcastAllSnapshots(nowMs);
  }

  /** Completely resets the run back to Floor 1 start with freshly rolled seed, locked doors, and empty inventory. */
  public restartRunFromBeginning(nowMs: number): void {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0 || 1;
    this.puzzle = new HorrorPuzzleEngine(this.seed);
    this.ai = new HorrorAiEngine(this.seed);
    this.director = new HorrorDirector(this.seed, nowMs);

    this.checkpointFloor = 1;
    this.phase = 'FLOOR1_QUIET';
    this.runStartMs = nowMs;
    this.totalPausedMs = 0;
    this.paused = false;
    this.pauseStartedAtMs = 0;
    this.roofChaseStarted = false;
    this.roofChaseBurstAtMs = 0;
    this.nextRoofDoorBangAtMs = 0;
    this.sharedHasStairKey = false;
    this.sharedHasFloor2Key = false;
    this.sharedHasTalisman = false;
    this.uncleCallReceived = false;
    this.uncleCallUntilMs = 0;
    this.sealDescentActive = false;
    this.sealingClimaxActive = false;
    this.sharedNotebook = [];
    this.activePings = [];
    this.occupiedHideSpots.clear();

    const sp = HORROR_FLOORS[1].checkpointSpawn;
    for (const rt of this.playersRuntime.values()) {
      if (rt.escaped) continue;
      const offset = SPAWN_OFFSETS[rt.slotIndex % SPAWN_OFFSETS.length]!;
      rt.floor = 1;
      rt.x = Number((sp.x + offset[0] * 0.45).toFixed(3));
      rt.y = HORROR_FLOOR_ELEVATION[1];
      rt.z = Number((sp.z + offset[1] * 0.45).toFixed(3));
      rt.yaw = sp.yaw;
      rt.pitch = 0;
      rt.crouching = false;
      rt.sprinting = false;
      rt.hidingSpotId = null;
      rt.downedRemainingMs = 0;
      rt.reviveProgress = 0;
      rt.revivingTargetSessionId = null;
      rt.playerState = 'WALKING';
      rt.staminaMs = HORROR_CONFIG.player.staminaMaxMs;
      rt.staminaExhausted = false;
      rt.hasFlashlight = true;
      rt.flashlightOn = true;
      rt.batteryMs = HORROR_CONFIG.flashlight.batteryMs;
      rt.spareBatteries = 0;
      rt.hasStairKey = false;
      rt.hasFloor2Key = false;
      rt.hasCompass = false;
      rt.hasTalisman = false;
      rt.safeUntilMs = nowMs + 2_500;

      const cl = this.clients.find((c) => c.sessionId === rt.sessionId);
      if (cl) {
        cl.send('horror:respawn', {
          floor: 1,
          x: rt.x,
          y: rt.y,
          z: rt.z,
          yaw: rt.yaw,
          resetRun: true,
          seed: this.seed,
        });
      }
    }

    this.ai.enterFloor1PeekMode(nowMs);
    this.broadcast('horror:sound', {
      sound: 'door_close',
      detail: 'Chọn sai ở Tầng 2! Mọi thứ quay ngược về Sảnh Tầng 1 từ đầu...',
    });
    this.broadcastAllSnapshots(nowMs);
  }

  private triggerSquadWipe(nowMs: number, _triggerClient?: Client): void {
    this.phase = 'CAUGHT';
    this.squadRespawnAtMs = nowMs + HORROR_CONFIG.respawn.caughtDelayMs;
    this.monsterRecoverAtMs = 0;
    for (const p of this.playersRuntime.values()) {
      if (!p.escaped) {
        p.playerState = 'CAUGHT';
        p.revivingTargetSessionId = null;
        if (p.hidingSpotId) {
          this.occupiedHideSpots.delete(p.hidingSpotId);
          p.hidingSpotId = null;
        }
      }
    }
    this.broadcast('horror:caught', {
      caughtCount: this.teamCaughtCount,
      checkpointFloor: this.checkpointFloor,
      respawnInMs: HORROR_CONFIG.respawn.caughtDelayMs,
      squadWipe: this.isCoopSession,
    });
    this.broadcastAllSnapshots(nowMs);
  }

  private respawnSquadAtCheckpoint(nowMs: number): void {
    const floor = this.checkpointFloor;
    for (const rt of this.playersRuntime.values()) {
      if (rt.escaped) continue;
      const cl = this.clients.find((c) => c.sessionId === rt.sessionId);
      if (cl) this.respawnSinglePlayerAtCheckpoint(cl, rt, nowMs, false);
    }

    if (this.sealDescentActive) {
      this.phase = 'SEAL_DESCENT';
      this.ai.enterEnragedSealDescent(floor >= 2 ? floor : 4, nowMs);
    } else if (floor === 4) {
      this.phase = 'ROOF_CHASE';
      this.roofChaseStarted = false;
      this.roofChaseBurstAtMs = nowMs + HORROR_CONFIG.director.roofDoorDelayMs;
      this.ai.state = 'DORMANT';
    } else if (floor === 3) {
      this.phase = 'FLOOR3_HUNT';
      this.ai.resetFarFromCheckpoint(3, nowMs);
    } else if (floor === 2) {
      this.phase = 'FLOOR2_HUNT';
      this.ai.enterFloor2DoppelgangerMode();
    } else {
      this.phase = this.puzzle.breakerOn ? 'FLOOR1_HUNT' : 'FLOOR1_QUIET';
      this.ai.enterFloor1PeekMode(nowMs);
    }
    this.broadcastAllSnapshots(nowMs);
  }

  private respawnSinglePlayerAtCheckpoint(
    client: Client,
    rt: HorrorPlayerRuntime,
    nowMs: number,
    broadcastNow = true,
  ): void {
    const floor = this.checkpointFloor;
    const sp = HORROR_FLOORS[floor].checkpointSpawn;
    const offset = SPAWN_OFFSETS[rt.slotIndex % SPAWN_OFFSETS.length]!;
    rt.floor = floor;
    rt.x = Number((sp.x + offset[0] * 0.45).toFixed(3));
    rt.y = HORROR_FLOOR_ELEVATION[floor];
    rt.z = Number((sp.z + offset[1] * 0.45).toFixed(3));
    rt.yaw = sp.yaw;
    rt.pitch = 0;
    rt.crouching = false;
    rt.sprinting = false;
    rt.hidingSpotId = null;
    rt.downedRemainingMs = 0;
    rt.reviveProgress = 0;
    rt.revivingTargetSessionId = null;
    rt.playerState = 'WALKING';
    rt.staminaMs = HORROR_CONFIG.player.staminaMaxMs;
    rt.staminaExhausted = false;
    rt.safeUntilMs = nowMs + HORROR_CONFIG.respawn.safeMs;

    if (rt.hasFlashlight) {
      const minBat = HORROR_CONFIG.flashlight.batteryMs * HORROR_CONFIG.respawn.minBattery;
      if (rt.batteryMs < minBat) rt.batteryMs = minBat;
    }

    client.send('horror:respawn', { floor, x: rt.x, y: rt.y, z: rt.z, yaw: rt.yaw });
    if (broadcastNow) this.broadcastAllSnapshots(nowMs);
  }

  private handleSealChoice(choice: HorrorSealChoice): void {
    if (!this.sealingClimaxActive || this.phase === 'ESCAPED' || this.phase === 'ABANDONED') return;
    const now = Date.now();
    const resolved = this.puzzle.resolveSealChoice(choice);
    if (!resolved.ok) return;
    this.sealingClimaxActive = false;
    void this.triggerSquadSealEnding(resolved.ending, now);
  }

  private async triggerSquadSealEnding(
    ending: 'demon_sealed' | 'spirit_freed',
    nowMs: number,
  ): Promise<void> {
    this.phase = 'ESCAPED';
    this.sealingClimaxActive = false;
    this.ai.state = 'DORMANT';
    this.ai.enragedMode = false;
    this.uncleCallUntilMs = 0;
    this.broadcast('horror:sound', {
      sound: ending === 'spirit_freed' ? 'ghost_peace' : 'seal_ritual',
      floor: 2,
    });

    const pending = Array.from(this.playersRuntime.values()).filter((p) => !p.settled && !p.escaped);
    await Promise.all(
      pending.map((p) => {
        const cl = this.clients.find((c) => c.sessionId === p.sessionId);
        if (!cl) return Promise.resolve();
        return this.triggerPlayerEscape(cl, p, nowMs, ending);
      }),
    );
  }

  private async triggerPlayerEscape(
    client: Client,
    rt: HorrorPlayerRuntime,
    nowMs: number,
    ending: HorrorEndingKind = 'neighbor_rescue',
  ): Promise<void> {
    if (rt.settled || rt.escaped) return;
    rt.settled = true;
    rt.escaped = true;
    rt.playerState = 'ESCAPED';
    rt.revivingTargetSessionId = null;

    const allEscaped = Array.from(this.playersRuntime.values()).every((p) => p.escaped);
    if (allEscaped) {
      this.phase = 'ESCAPED';
      this.ai.state = 'DORMANT';
    } else {
      this.broadcast('horror:interact_result', {
        ok: true,
        targetId: 'teammate_escaped',
        message:
          ending === 'demon_sealed'
            ? `🧧 ${rt.displayName} đã phong ấn Quỷ Mắt Đỏ tại WC Tầng 2!`
            : `🌅 ${rt.displayName} đã nhảy sang nhà hàng xóm cầu cứu thành công!`,
      });
    }

    const clearMs = this.elapsedPlayMs(nowMs);
    const partySize = Math.max(1, this.peakPartySize);
    let summary: HorrorCompleteSummary;
    try {
      summary = await getDeps().api.horrorComplete({
        runId: rt.runId,
        userId: rt.userId,
        clearMs,
        caughtCount: rt.personalCaughtCount,
        partySize,
        ending,
      });
    } catch (err) {
      this.logRoomError('horrorComplete', err);
      summary = {
        runId: rt.runId,
        ending,
        clearMs,
        caughtCount: rt.personalCaughtCount,
        partySize,
        coinAwarded: 0,
        fameAwarded: 0,
        speedBonusCoin: 0,
        noCatchBonusCoin: 0,
        coopBonusCoin: 0,
        sealBonusCoin: 0,
        overDailyCap: false,
        firstClearUnlocked: false,
        unlockedTitle: null,
        grantedItemId: null,
        grantedItemName: null,
        flaggedImpossibleSpeed: false,
        rankAllTime: null,
        rankWeekly: null,
      };
    }

    client.send('horror:escaped', summary);
    this.broadcastAllSnapshots(nowMs);
  }

  private async abandonPlayerRun(rt: HorrorPlayerRuntime, reason: string): Promise<void> {
    if (rt.settled || !rt.runId) return;
    rt.settled = true;
    try {
      await getDeps().api.horrorAbandon({
        runId: rt.runId,
        userId: rt.userId,
        reason,
      });
    } catch {
      /* best-effort */
    }
  }

  private rejectMove(client: Client, rt: HorrorPlayerRuntime, notice?: string): void {
    client.send('horror:correct_pos', {
      floor: rt.floor,
      x: rt.x,
      y: rt.y,
      z: rt.z,
      notice,
    });
  }

  private reportAntiCheat(rt: HorrorPlayerRuntime, action: string, detail: Record<string, unknown>): void {
    reportRealtimeSecurityEvent(getDeps(), {
      category: 'anti_cheat',
      severity: 'medium',
      action,
      userId: rt.userId,
      room: 'horror',
      detail,
    });
  }

  private toAiView(rt: HorrorPlayerRuntime): HorrorAiPlayerView {
    const recentlyMoved = Date.now() - rt.lastMoveAtMs < 350;
    return {
      sessionId: rt.sessionId,
      floor: rt.floor,
      x: rt.x,
      z: rt.z,
      yaw: rt.yaw,
      crouching: rt.crouching,
      sprinting: rt.sprinting && recentlyMoved,
      moving: rt.moving && recentlyMoved,
      flashlightOn: rt.hasFlashlight && rt.flashlightOn && rt.batteryMs > 0,
      hidingSpotId: rt.hidingSpotId,
      safeUntilMs: rt.safeUntilMs,
      caught:
        this.phase === 'CAUGHT' ||
        rt.playerState === 'DOWNED' ||
        rt.playerState === 'CAPTURED' ||
        rt.playerState === 'ESCAPED',
    };
  }

  private buildTeammatesList(excludeSessionId: string): HorrorTeammateSnapshot[] {
    const out: HorrorTeammateSnapshot[] = [];
    for (const p of this.playersRuntime.values()) {
      if (p.sessionId === excludeSessionId) continue;
      out.push({
        sessionId: p.sessionId,
        userId: p.userId,
        displayName: p.displayName,
        colorHex: p.colorHex,
        isHost: p.sessionId === this.hostSessionId,
        ready: p.ready,
        floor: p.floor,
        x: Number(p.x.toFixed(3)),
        y: Number(p.y.toFixed(3)),
        z: Number(p.z.toFixed(3)),
        yaw: Number(p.yaw.toFixed(3)),
        pitch: Number(p.pitch.toFixed(3)),
        crouching: p.crouching,
        sprinting: p.sprinting,
        playerState: p.playerState,
        hasFlashlight: p.hasFlashlight,
        flashlightOn: p.hasFlashlight && p.flashlightOn && p.batteryMs > 0,
        hidingSpotId: p.hidingSpotId,
        downedRemainingMs: Math.round(p.downedRemainingMs),
        reviveProgress: Number(p.reviveProgress.toFixed(2)),
        escaped: p.escaped,
      });
    }
    return out;
  }

  private buildSnapshot(rt: HorrorPlayerRuntime, nowMs: number): HorrorSnapshot {
    const pauseUsed =
      this.totalPausedMs + (this.paused && this.pauseStartedAtMs > 0 ? nowMs - this.pauseStartedAtMs : 0);
    const isCoop = this.isCoopSession;
    return {
      runId: rt.runId,
      seed: this.seed,
      phase: this.phase,
      floor: rt.floor,
      playerState: rt.playerState,
      mySessionId: rt.sessionId,
      lobby: {
        mode: this.mode,
        lobbyCode: this.lobbyCode,
        hostSessionId: this.hostSessionId,
        maxPlayers: this.maxClients,
        playerCount: this.playersRuntime.size,
        isCoop,
        canPauseWorld: !isCoop,
        partyId: this.partyId,
      },
      player: {
        x: Number(rt.x.toFixed(3)),
        y: Number(rt.y.toFixed(3)),
        z: Number(rt.z.toFixed(3)),
        yaw: Number(rt.yaw.toFixed(3)),
        staminaRatio: Number((rt.staminaMs / HORROR_CONFIG.player.staminaMaxMs).toFixed(3)),
        staminaExhausted: rt.staminaExhausted,
        hasFlashlight: rt.hasFlashlight,
        flashlightOn: rt.flashlightOn,
        batteryRatio: Number((rt.batteryMs / HORROR_CONFIG.flashlight.batteryMs).toFixed(3)),
        spareBatteries: rt.spareBatteries,
        hasStairKey: rt.hasStairKey || this.sharedHasStairKey,
        hasFloor2Key: rt.hasFloor2Key || this.sharedHasFloor2Key,
        hasCompass: rt.hasCompass,
        hasTalisman: rt.hasTalisman || this.sharedHasTalisman,
        hidingSpotId: rt.hidingSpotId,
        safeUntilMs: Math.max(0, rt.safeUntilMs - nowMs),
        downedRemainingMs: Math.round(rt.downedRemainingMs),
        reviveProgress: Number(rt.reviveProgress.toFixed(2)),
        revivingTargetSessionId: rt.revivingTargetSessionId,
        ready: rt.ready,
      },
      progress: {
        breakerOn: this.puzzle.breakerOn,
        f1StairUnlocked: this.puzzle.f1StairUnlocked,
        f2StairUnlocked: this.puzzle.f2StairUnlocked,
        rooftopUnlocked: this.puzzle.rooftopUnlocked,
        roofChaseStarted: this.roofChaseStarted,
        roofDoorBolted: Boolean(
          this.puzzle.doorStates.get('door_f4_rooftop_inox')?.bolted &&
          !this.puzzle.doorStates.get('door_f4_rooftop_inox')?.open,
        ),
        roofDoorPoundRemainingMs: (() => {
          const st = this.puzzle.doorStates.get('door_f4_rooftop_inox');
          return st && !st.open && st.poundingUntilMs && st.poundingUntilMs > nowMs
            ? Math.round(st.poundingUntilMs - nowMs)
            : 0;
        })(),
        cursedServersDown: Array.from(this.puzzle.cursedServersDown),
        cursedServersTotal: HORROR_CONFIG.floor3.cursedServersTotal,
        serverRepaired: this.puzzle.serverRepaired,
        lettersFound: this.puzzle.lettersFoundIds.size,
        lettersTotal: HORROR_STORY_LETTERS.length,
        uncleCallActive: this.uncleCallUntilMs > nowMs,
        uncleCallReceived: this.uncleCallReceived,
        sealDescentActive: this.sealDescentActive,
        sealingClimaxActive: this.sealingClimaxActive,
        demonSealed: this.puzzle.demonSealed,
        redSurgeState: rt.floor === 3 ? this.ai.redSurgeState : 'NONE',
        redSurgeRemainingMs:
          rt.floor === 3 && this.ai.redSurgeState !== 'NONE'
            ? Math.max(0, Math.round(this.ai.redSurgePhaseUntilMs - nowMs))
            : 0,
        caughtCount: this.teamCaughtCount,
        elapsedMs: this.elapsedPlayMs(nowMs),
        paused: this.paused,
        pauseRemainingMs: Math.max(0, HORROR_CONFIG.pause.maxTotalMs - pauseUsed),
        blackoutActive: nowMs < this.director.blackoutUntilMs,
        phoneRinging: this.puzzle.phoneRinging,
        keypadLockoutRemainingMs: Math.max(0, this.puzzle.keypadLockoutUntilMs - nowMs),
        keypadWrongAttempts: this.puzzle.keypadWrongAttempts,
        objectiveVi: this.puzzle.currentObjective(
          rt.hasFlashlight,
          rt.hasStairKey || this.sharedHasStairKey,
          rt.hasCompass,
          rt.floor,
          {
            hasFloor2Key: rt.hasFloor2Key || this.sharedHasFloor2Key,
            hasTalisman: rt.hasTalisman || this.sharedHasTalisman,
            sealDescentActive: this.sealDescentActive,
            roofChaseStarted: this.roofChaseStarted,
            roofDoorBolted: Boolean(
              this.puzzle.doorStates.get('door_f4_rooftop_inox')?.bolted &&
              !this.puzzle.doorStates.get('door_f4_rooftop_inox')?.open,
            ),
          },
        ),
      },
      doors: this.puzzle.getAllDoorStates(),
      collectedIds: Array.from(this.puzzle.collectedIds),
      searchedStashIds: Array.from(this.puzzle.searchedStashIds),
      occupiedHideSpotIds: Array.from(this.occupiedHideSpots.keys()),
      sharedNotebook: this.sharedNotebook,
      teammates: this.buildTeammatesList(rt.sessionId),
      pings: this.activePings,
      monster: this.ai.getMonsterSnapshot(rt.floor, rt.x, rt.z),
      statue: this.ai.getStatueSnapshot(rt.floor),
      compass: this.ai.getCompassSnapshot(rt.floor, nowMs),
      doppelganger: this.puzzle.getDoppelgangerSnapshot(nowMs),
    };
  }

  private sendSnapshot(client: Client, rt: HorrorPlayerRuntime, nowMs: number): void {
    client.send('horror:snapshot', this.buildSnapshot(rt, nowMs));
  }

  private broadcastAllSnapshots(nowMs: number): void {
    for (const client of this.clients) {
      const rt = this.playersRuntime.get(client.sessionId);
      if (rt) this.sendSnapshot(client, rt, nowMs);
    }
  }
}
