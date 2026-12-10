import type { Room } from 'colyseus.js';
import {
  F1_STASH_HINT_TEXT,
  HORROR_CONFIG,
  HORROR_CORNER_PEEKS,
  HORROR_EMPLOYEES,
  HORROR_FLOORS,
  HORROR_FLOOR_ELEVATION,
  HORROR_QUICK_CHATS,
  HORROR_SCARES,
  HORROR_SQUAD_COLORS,
  HORROR_STORY_LETTERS,
  getHorrorDoor,
  getHorrorHideSpot,
  getHorrorInteractable,
  horrorLineOfSight,
  rollHorrorPuzzle,
  type HorrorCompleteSummary,
  type HorrorCornerPeekDef,
  type HorrorDoppelgangerStage,
  type HorrorDoppelgangerTwinSide,
  type HorrorDoorState,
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
import type { HorrorMoveSample } from './player-controller';

export interface HorrorInitEvent {
  runId: string;
  seed: number;
  scares: string[];
  isAdmin: boolean;
  mySessionId?: string;
  mode?: 'solo' | 'coop';
  lobbyCode?: string | null;
}

export interface HorrorInteractResultEvent {
  ok: boolean;
  targetId: string;
  message: string;
  sound?: string;
  notebookEntry?: HorrorNotebookEntry;
  openKeypad?: boolean;
  doorChanged?: HorrorDoorState;
}

export interface HorrorKeypadResultEvent {
  ok: boolean;
  unlocked: boolean;
  lockoutRemainingMs: number;
  wrongAttempts: number;
  message: string;
}

export interface HorrorSoundEvent {
  sound: string;
  x?: number;
  z?: number;
  floor?: HorrorFloor;
  detail?: string;
}

export interface HorrorCaughtEvent {
  caughtCount: number;
  checkpointFloor: HorrorFloor;
  respawnInMs: number;
  squadWipe?: boolean;
  restartFromStart?: boolean;
}

export interface HorrorRespawnEvent {
  floor: HorrorFloor;
  x: number;
  y: number;
  z: number;
  yaw: number;
  resetRun?: boolean;
  seed?: number;
}

export interface HorrorCorrectPosEvent {
  floor: HorrorFloor;
  x: number;
  y: number;
  z: number;
  notice?: string;
}

export interface HorrorTransportHandlers {
  onInit: (ev: HorrorInitEvent) => void;
  onSnapshot: (snap: HorrorSnapshot) => void;
  onScare: (ev: HorrorScareEvent) => void;
  onInteractResult: (ev: HorrorInteractResultEvent) => void;
  onKeypadResult: (ev: HorrorKeypadResultEvent) => void;
  onSound: (ev: HorrorSoundEvent) => void;
  onDoor: (ev: HorrorDoorState) => void;
  onCheckpoint: (ev: { floor: HorrorFloor; label: string }) => void;
  onCaught: (ev: HorrorCaughtEvent) => void;
  onRespawn: (ev: HorrorRespawnEvent) => void;
  onSealingClimax: (ev: { floor: HorrorFloor; x: number; z: number }) => void;
  onEscaped: (ev: HorrorCompleteSummary) => void;
  onCorrectPos: (ev: HorrorCorrectPosEvent) => void;
  onAbandoned: (ev: { reason: string }) => void;
}

export interface HorrorTransport {
  readonly isPreview: boolean;
  connect(handlers: HorrorTransportHandlers): () => void;
  sendReady(ready: boolean): void;
  sendBegin(): void;
  sendMove(sample: HorrorMoveSample): void;
  sendInteract(targetId: string): void;
  sendBoltDoor(doorId: string): void;
  sendHide(spotId: string): void;
  sendUnhide(): void;
  sendRevive(targetSessionId: string | null): void;
  sendQuickChat(kind: HorrorQuickChatKind): void;
  sendFlashlight(on: boolean, reloadBattery?: boolean): void;
  sendKeypad(code: string): void;
  sendDoppelAccuse(side: HorrorDoppelgangerTwinSide): void;
  sendSealChoice(choice: HorrorSealChoice): void;
  sendPause(paused: boolean): void;
  sendAckCall(): void;
  sendUnstuck(): void;
  sendDebugScare(scareId: string): void;
}

let reqSeq = 0;
function nextRequestId(): string {
  reqSeq += 1;
  return `hr_${Date.now().toString(36)}_${reqSeq}`;
}

/**
 * Authoritative Colyseus transport bridging the live 1–4 player `HorrorRoom` server with the 3D client.
 */
export class ColyseusHorrorTransport implements HorrorTransport {
  public readonly isPreview = false;
  private readonly room: Room;

  constructor(room: Room) {
    this.room = room;
  }

  public connect(handlers: HorrorTransportHandlers): () => void {
    const offs: Array<() => void> = [];
    let gotSnapshot = false;
    let syncTimer: number | null = null;
    let syncAttempts = 0;

    const clearSyncTimer = () => {
      if (syncTimer !== null) {
        clearInterval(syncTimer);
        syncTimer = null;
      }
    };

    const requestSync = () => {
      try {
        this.room.send('horror:sync', {});
      } catch {
        clearSyncTimer();
      }
    };

    const bind = <T>(type: string, fn: (data: T) => void) => {
      const off = this.room.onMessage<T>(type, fn);
      if (typeof off === 'function') offs.push(off);
    };

    bind<HorrorInitEvent>('horror:init', handlers.onInit);
    bind<HorrorSnapshot>('horror:snapshot', (snap) => {
      if (!gotSnapshot) {
        gotSnapshot = true;
        clearSyncTimer();
      }
      handlers.onSnapshot(snap);
    });
    bind<HorrorScareEvent>('horror:scare', handlers.onScare);
    bind<HorrorInteractResultEvent>('horror:interact_result', handlers.onInteractResult);
    bind<HorrorKeypadResultEvent>('horror:keypad_result', handlers.onKeypadResult);
    bind<HorrorSoundEvent>('horror:sound', handlers.onSound);
    bind<HorrorDoorState>('horror:door', handlers.onDoor);
    bind<{ floor: HorrorFloor; label: string }>('horror:checkpoint', handlers.onCheckpoint);
    bind<HorrorCaughtEvent>('horror:caught', handlers.onCaught);
    bind<HorrorRespawnEvent>('horror:respawn', handlers.onRespawn);
    bind<{ floor: HorrorFloor; x: number; z: number }>('horror:sealing_climax', handlers.onSealingClimax);
    bind<HorrorCompleteSummary>('horror:escaped', handlers.onEscaped);
    bind<HorrorCorrectPosEvent>('horror:correct_pos', handlers.onCorrectPos);
    bind<{ reason: string }>('horror:abandoned', handlers.onAbandoned);

    // Explicitly request initial init + snapshot in case onJoin() fired before HorrorCanvas finished lazy-loading.
    requestSync();
    syncTimer = window.setInterval(() => {
      if (gotSnapshot || syncAttempts >= 15) {
        clearSyncTimer();
        return;
      }
      syncAttempts += 1;
      requestSync();
    }, 1_200);

    return () => {
      clearSyncTimer();
      for (const off of offs) off();
    };
  }

  public sendReady(ready: boolean): void {
    this.room.send('horror:ready', { ready });
  }

  public sendBegin(): void {
    this.room.send('horror:begin', {});
  }

  public sendMove(sample: HorrorMoveSample): void {
    this.room.send('horror:move', {
      x: sample.x,
      y: sample.y,
      z: sample.z,
      yaw: sample.yaw,
      pitch: sample.pitch,
      floor: sample.floor,
      crouching: sample.crouching,
      sprinting: sample.sprinting,
    });
  }

  public sendInteract(targetId: string): void {
    this.room.send('horror:interact', { targetId, requestId: nextRequestId() });
  }

  public sendBoltDoor(doorId: string): void {
    this.room.send('horror:bolt_door', { doorId });
  }

  public sendHide(spotId: string): void {
    this.room.send('horror:hide', { spotId });
  }

  public sendUnhide(): void {
    this.room.send('horror:unhide', {});
  }

  public sendRevive(targetSessionId: string | null): void {
    this.room.send('horror:revive', { targetSessionId });
  }

  public sendQuickChat(kind: HorrorQuickChatKind): void {
    this.room.send('horror:quick_chat', { kind });
  }

  public sendFlashlight(on: boolean, reloadBattery = false): void {
    this.room.send('horror:flashlight', { on, reloadBattery });
  }

  public sendKeypad(code: string): void {
    this.room.send('horror:keypad', { code, requestId: nextRequestId() });
  }

  public sendDoppelAccuse(side: HorrorDoppelgangerTwinSide): void {
    this.room.send('horror:doppel_accuse', { side, requestId: nextRequestId() });
  }

  public sendSealChoice(choice: HorrorSealChoice): void {
    this.room.send('horror:seal_choice', { choice });
  }

  public sendPause(paused: boolean): void {
    this.room.send('horror:pause', { paused });
  }

  public sendAckCall(): void {
    this.room.send('horror:ack_call', {});
  }

  public sendUnstuck(): void {
    this.room.send('horror:unstuck', {});
  }

  public sendDebugScare(scareId: string): void {
    this.room.send('horror:debug_scare', { scareId });
  }
}

/**
 * Local standalone preview transport ONLY for `/horror?preview=1` (and `?coop=1` 4-player squad preview).
 * Real Cozy Compute gameplay ALWAYS uses authoritative `ColyseusHorrorTransport`!
 */
export class LocalPreviewHorrorTransport implements HorrorTransport {
  public readonly isPreview = true;
  private readonly coopMode: boolean;
  private handlers: HorrorTransportHandlers | null = null;
  private timer: number | null = null;
  private seed = 20261209;
  private puzzle = rollHorrorPuzzle(this.seed);
  private pendingRestartTimer: number | null = null;

  private phase: HorrorPhase = 'BRIEFING';
  private floor: HorrorFloor = 1;
  private x = 2.5;
  private y = 0;
  private z = 13.9;
  private yaw = 0;
  private playerState: HorrorPlayerState = 'WALKING';
  private hasFlashlight = true;
  private flashlightOn = true;
  private batteryMs: number = HORROR_CONFIG.flashlight.batteryMs;
  private spareBatteries = 0;
  private hasStairKey = false;
  private hasFloor2Key = false;
  private hasCompass = false;
  private hasTalisman = false;
  private doppelStage: HorrorDoppelgangerStage = 'IDLE';
  private doppelStageSinceMs = 0;
  private doppelClassroomEnteredAtMs = 0;
  private doppelStageFrozenMs: number | null = null;
  private doppelWrongGuesses = 0;
  private hidingSpotId: string | null = null;
  private staminaMs: number = HORROR_CONFIG.player.staminaMaxMs;
  private sprinting = false;
  private breakerOn = false;
  private f1StairUnlocked = false;
  private f2StairUnlocked = false;
  private serverRepaired = false;
  private rooftopUnlocked = false;
  private roofChaseStarted = false;
  private uncleCallActive = false;
  private uncleCallReceived = false;
  private sealDescentActive = false;
  private sealingClimaxActive = false;
  private demonSealed = false;
  private monsterEnraged = false;
  private cursedServersDown = new Set<string>();
  private lettersFoundIds = new Set<string>();
  private redSurgeState: 'NONE' | 'WARNING' | 'ACTIVE' = 'NONE';
  private redSurgeRemainingMs = 0;
  private compassState: 'CALM' | 'WARNING' | 'HUNTING' | 'POUNDING' | 'INTERFERENCE' = 'CALM';
  private compassRoomId: string | null = null;
  private compassRoomLabel: string | null = null;
  private compassTargetX = 2.45;
  private compassTargetZ = 2.05;
  private compassCountdownMs = 0;
  private compassPoundingDoorId: string | null = null;
  private monsterState: 'PATROL' | 'PEEKING' | 'FLEEING' | 'POUNDING' | 'CHASE' = 'PEEKING';
  private monsterYaw = Math.PI;
  private phoneRinging = false;
  private paused = false;
  private ready = true;
  private startedAt = 0;
  private caughtCount = 0;
  private revivingTargetSessionId: string | null = null;
  private monsterX = 0.88;
  private monsterZ = 6.78;
  private monsterFloor: HorrorFloor = 1;
  private monsterActive = false;
  private f1ActivePeek: HorrorCornerPeekDef | null = null;
  private f1LastPeekId: string | null = null;
  private f1PeekCount = 0;
  private f1PeekCooldownUntilMs = 0;
  private f1PeekTimeoutAtMs = 0;
  private f1FleeUntilMs = 0;
  private f1FleeTargetX = 0.96;
  private f1FleeTargetZ = 4.35;
  private f1PeekShowcaseLocked = false;
  private roofChaseBurstAtMs = 0;
  private nextRoofDoorBangAtMs = 0;
  private doors = new Map<string, HorrorDoorState>();
  private collected = new Set<string>();
  private searched = new Set<string>();
  private sharedNotebook: HorrorNotebookEntry[] = [];
  private teammates: HorrorTeammateSnapshot[] = [];
  private pings: HorrorQuickPing[] = [];
  private pingSeq = 0;

  constructor(opts: { coopPreview?: boolean } = {}) {
    this.coopMode = Boolean(opts.coopPreview);
    for (const f of [1, 2, 3, 4] as const) {
      for (const d of HORROR_FLOORS[f].doors) {
        this.doors.set(d.id, {
          id: d.id,
          open: Boolean(d.startsOpen),
          locked: d.lockKind !== 'none',
          bolted: false,
          poundingUntilMs: 0,
        });
      }
    }
    if (this.coopMode) {
      this.teammates = [
        {
          sessionId: 'bot_tuan',
          userId: 'u_tuan',
          displayName: 'Hoàng Tuấn',
          colorHex: HORROR_SQUAD_COLORS[1],
          isHost: false,
          ready: true,
          floor: 1,
          x: 1.55,
          y: 0,
          z: 10.6,
          yaw: 0.22,
          pitch: -0.04,
          crouching: false,
          sprinting: false,
          playerState: 'WALKING',
          hasFlashlight: true,
          flashlightOn: true,
          hidingSpotId: null,
          downedRemainingMs: 0,
          reviveProgress: 0,
          escaped: false,
        },
        {
          sessionId: 'bot_que',
          userId: 'u_que',
          displayName: 'Nguyệt Quế',
          colorHex: HORROR_SQUAD_COLORS[2],
          isHost: false,
          ready: true,
          floor: 1,
          x: 3.45,
          y: 0,
          z: 10.95,
          yaw: -0.25,
          pitch: -0.02,
          crouching: false,
          sprinting: false,
          playerState: 'WALKING',
          hasFlashlight: true,
          flashlightOn: true,
          hidingSpotId: null,
          downedRemainingMs: 0,
          reviveProgress: 0,
          escaped: false,
        },
        {
          sessionId: 'bot_lanh',
          userId: 'u_lanh',
          displayName: 'Phượng Lành',
          colorHex: HORROR_SQUAD_COLORS[3],
          isHost: false,
          ready: true,
          floor: 1,
          x: 2.55,
          y: 0,
          z: 11.45,
          yaw: Math.PI,
          pitch: -0.08,
          crouching: false,
          sprinting: false,
          playerState: 'WALKING',
          hasFlashlight: true,
          flashlightOn: true,
          hidingSpotId: null,
          downedRemainingMs: 0,
          reviveProgress: 0,
          escaped: false,
        },
      ];
    }
  }

  public connect(handlers: HorrorTransportHandlers): () => void {
    this.handlers = handlers;
    queueMicrotask(() => {
      handlers.onInit({
        runId: 'preview-local',
        seed: this.seed,
        scares: HORROR_SCARES.map((s) => s.id),
        isAdmin: true,
        mySessionId: 'local_host',
        mode: this.coopMode ? 'coop' : 'solo',
        lobbyCode: this.coopMode ? 'VPD4K9' : null,
      });
      this.emitSnapshot();
    });
    this.timer = window.setInterval(() => this.tick(), 120);
    return () => {
      if (this.timer !== null) clearInterval(this.timer);
      if (this.pendingRestartTimer !== null) clearTimeout(this.pendingRestartTimer);
      this.timer = null;
      this.pendingRestartTimer = null;
      this.handlers = null;
    };
  }

  public sendReady(ready: boolean): void {
    this.ready = ready;
    this.emitSnapshot();
  }

  public sendBegin(): void {
    const now = Date.now();
    this.phase = 'FLOOR1_QUIET';
    this.startedAt = now;
    this.f1ActivePeek = null;
    this.f1PeekCount = 0;
    this.f1PeekShowcaseLocked = false;
    this.f1PeekCooldownUntilMs = now + HORROR_CONFIG.haunts.f1PeekInitialGraceMs;
    this.handlers?.onSound({ sound: 'door_close', detail: 'Cửa chính VietProDev đóng sập sau lưng...' });
    this.emitSnapshot();
  }

  public sendMove(sample: HorrorMoveSample): void {
    if ((this.paused && !this.coopMode) || this.hidingSpotId) return;
    this.floor = sample.floor;
    this.x = sample.x;
    this.y = sample.y;
    this.z = sample.z;
    this.yaw = sample.yaw;
    this.sprinting = sample.sprinting;
    if (this.floor === 2 && this.doppelStage === 'IDLE' && !this.sealDescentActive) {
      this.doppelStage = 'OBSERVING_ONE';
      this.doppelStageSinceMs = Date.now();
      this.doppelClassroomEnteredAtMs = 0;
      this.doppelStageFrozenMs = null;
      this.emitSnapshot();
    }
    if (this.floor === 4 && this.rooftopUnlocked && this.hasTalisman && !this.uncleCallReceived) {
      this.uncleCallReceived = true;
      this.uncleCallActive = true;
      this.sealDescentActive = true;
      this.phase = 'SEAL_DESCENT';
      this.monsterEnraged = true;
      this.handlers?.onSound({ sound: 'phone_ring', floor: 4 });
      this.emitSnapshot();
    }
    if (this.floor === 4 && this.rooftopUnlocked && !this.sealDescentActive) {
      if (this.phase !== 'ROOF_CHASE' && this.phase !== 'ESCAPED') {
        this.phase = 'ROOF_CHASE';
      }
      const inox = this.doors.get('door_f4_rooftop_inox');
      if (!this.roofChaseStarted && this.z >= 7.1 && inox?.open && this.roofChaseBurstAtMs === 0) {
        this.roofChaseBurstAtMs = Date.now() + HORROR_CONFIG.director.roofDoorDelayMs;
      }
      if (Math.hypot(this.x - 0.14, this.z - 10.85) <= 0.72) {
        this.triggerEscape('neighbor_rescue');
      }
    }
  }

  private startLocalRoofDoorPounding(now: number): void {
    const until = now + HORROR_CONFIG.director.roofDoorBoltedHoldMs;
    this.roofChaseBurstAtMs = until;
    this.nextRoofDoorBangAtMs = now + 450;
    const st = this.doors.get('door_f4_rooftop_inox');
    if (st) {
      st.open = false;
      st.bolted = true;
      st.poundingUntilMs = until;
      this.handlers?.onDoor({ ...st });
    }
  }

  public sendInteract(targetId: string): void {
    const doorDef = getHorrorDoor(targetId);
    if (doorDef) {
      const st = this.doors.get(doorDef.id)!;
      if (st.locked) {
        if (doorDef.lockKind === 'stair_key' && this.hasStairKey) {
          st.locked = false;
          st.open = true;
          this.f1StairUnlocked = true;
          this.handlers?.onInteractResult({
            ok: true,
            targetId,
            message: 'Đã mở khóa cửa cầu thang lên Tầng 2!',
            sound: 'door_unlock',
            doorChanged: { ...st },
          });
        } else if (doorDef.lockKind === 'floor2_key') {
          if (this.hasFloor2Key) {
            st.locked = false;
            st.open = true;
            this.f2StairUnlocked = true;
            this.handlers?.onInteractResult({
              ok: true,
              targetId,
              message: '🔓 Đã mở khóa cửa cầu thang lên Tầng 3 bằng Chìa khóa!',
              sound: 'door_unlock',
              doorChanged: { ...st },
            });
          } else {
            this.handlers?.onInteractResult({
              ok: false,
              targetId,
              message:
                'Cửa lên Tầng 3 bị khóa — hãy vào Phòng học Tầng 2 gặp anh Hoàng Tuấn đang tăng ca để lấy chìa khóa!',
              sound: 'door_locked',
            });
          }
        } else if (doorDef.lockKind === 'floor2_keypad' || doorDef.lockKind === 'rooftop_keypad') {
          this.handlers?.onInteractResult({
            ok: true,
            targetId,
            message: 'Cửa lên Sân Thượng cần mật khẩu 4 chữ số (tìm 4 manh mối trên Tầng 3).',
            openKeypad: true,
          });
        } else if (doorDef.lockKind === 'rooftop_breakers') {
          this.handlers?.onInteractResult({
            ok: false,
            targetId,
            message: `Cửa Sân Thượng đang khóa — ngắt đủ ${this.cursedServersDown.size}/3 Máy chủ bị ám hoặc nhập mật khẩu bảng mã Tầng 3!`,
            sound: 'door_locked',
          });
        } else {
          this.handlers?.onInteractResult({
            ok: false,
            targetId,
            message: 'Cửa đã bị khóa chặt từ bên ngoài.',
            sound: 'door_locked',
          });
        }
      } else {
        st.open = !st.open;
        if (st.open) {
          st.bolted = false;
          st.poundingUntilMs = 0;
        } else if (doorDef.id === 'door_f4_rooftop_inox') {
          st.bolted = true;
          if (!this.roofChaseStarted && !this.sealDescentActive) {
            this.startLocalRoofDoorPounding(Date.now());
          }
        }
        this.handlers?.onInteractResult({
          ok: true,
          targetId,
          message: st.open
            ? `Đã mở ${doorDef.label}.`
            : st.bolted
              ? `🔒 Đã đóng & CHỐT KHÓA ${doorDef.label}! Quỷ Mắt Đỏ đang đập cửa rầm rầm — CHẠY SANG LAN CAN TRÁI NHẢY QUA NHÀ HÀNG XÓM!`
              : `Đã đóng ${doorDef.label}.`,
          sound: st.open ? 'door_open' : st.bolted ? 'door_bolt' : 'door_close',
          doorChanged: { ...st },
        });
      }
      this.emitSnapshot();
      return;
    }

    const item = getHorrorInteractable(targetId);
    if (!item) return;

    if (item.kind === 'flashlight') {
      this.hasFlashlight = true;
      this.flashlightOn = true;
      if (!this.coopMode) this.collected.add(item.id);
      this.handlers?.onInteractResult({
        ok: true,
        targetId,
        message: 'Đã nhặt Đèn pin trực đêm ([F] bật/tắt, [R] thay pin).',
        sound: 'pickup_keys',
      });
    } else if (item.kind === 'compass') {
      this.hasCompass = true;
      this.handlers?.onInteractResult({
        ok: true,
        targetId,
        message:
          '🧭 Đã cầm La bàn đồng định vị Quỷ Mắt Đỏ! Kim báo phòng nào — chạy phòng khác chốt cửa [Q] trong 5 giây!',
        sound: 'pickup_keys',
      });
    } else if (item.kind === 'cursed_server') {
      this.cursedServersDown.add(item.id);
      if (item.id === 'cursed_server_exec') this.serverRepaired = true;
      if (this.cursedServersDown.size >= HORROR_CONFIG.floor3.cursedServersTotal) {
        this.rooftopUnlocked = true;
        const gate = this.doors.get('door_f3_rooftop_gate');
        if (gate) {
          gate.locked = false;
          gate.open = true;
        }
        this.handlers?.onInteractResult({
          ok: true,
          targetId,
          message: '⚡ ĐÃ SỬA SERVER PHÒNG CUỐI & NGẮT ĐỦ 3/3 MÁY CHỦ! Cửa Sân Thượng đã bật mở!',
          sound: 'door_unlock',
          doorChanged: gate ? { ...gate } : undefined,
        });
      } else {
        this.handlers?.onInteractResult({
          ok: true,
          targetId,
          message: `⚡ Đã xử lý ${item.label} (${this.cursedServersDown.size}/3)! Quỷ Mắt Đỏ đang lao tới!`,
          sound: 'red_surge',
        });
      }
    } else if (item.kind === 'letter') {
      const def = HORROR_STORY_LETTERS.find((l) => l.id === item.id);
      if (def) {
        this.lettersFoundIds.add(def.id);
        this.collected.add(item.id);
        const entry: HorrorNotebookEntry = {
          id: def.id,
          title: `${def.byDemon ? '🩸 ' : '📜 '}${def.title}`,
          category: 'note',
          body: `Người viết: ${def.author}\n\n${def.body}`,
        };
        this.pushNotebook(entry);
        this.handlers?.onInteractResult({
          ok: true,
          targetId,
          message: `Đã đọc "${def.title}" (${this.lettersFoundIds.size}/${HORROR_STORY_LETTERS.length}).`,
          sound: def.byDemon ? 'breath_eerie' : 'switch_click',
          notebookEntry: entry,
        });
      }
    } else if (item.kind === 'talisman') {
      this.hasTalisman = true;
      this.collected.add(item.id);
      this.handlers?.onInteractResult({
        ok: true,
        targetId,
        message: '🧧 Đã nhặt LÁ BÙA CỔ TRẤN QUỶ! Lên Sân Thượng để Chú Ba Thầy Bùa gọi!',
        sound: 'pickup_keys',
      });
    } else if (item.kind === 'battery') {
      this.collected.add(item.id);
      this.spareBatteries += 1;
      this.handlers?.onInteractResult({
        ok: true,
        targetId,
        message: `🔋 Đã nhặt Pin dự phòng (hiện có ×${this.spareBatteries}).`,
        sound: 'pickup_keys',
      });
    } else if (item.kind === 'wc2_seal_altar') {
      if (this.sealDescentActive && this.hasTalisman) {
        this.sealingClimaxActive = true;
        this.uncleCallActive = false;
        this.monsterActive = false;
        this.monsterEnraged = false;
        this.handlers?.onSealingClimax({ floor: 2, x: 2.25, z: 7.36 });
        this.emitSnapshot();
        return;
      }
      this.handlers?.onInteractResult({
        ok: false,
        targetId,
        message:
          'Gương WC Tầng 2 nứt thành hình đôi mắt đỏ — cần Lá Bùa và cuộc gọi của Chú Ba trên Sân Thượng!',
        sound: 'breath_eerie',
      });
    } else if (item.kind === 'breaker') {
      this.breakerOn = true;
      this.phase = 'FLOOR1_HUNT';
      this.phoneRinging = true;
      this.monsterActive = false; // Floor 1 has ZERO chase — only distant watch & flee!
      this.f1ActivePeek = null;
      this.f1PeekCooldownUntilMs = Math.min(this.f1PeekCooldownUntilMs, Date.now() + 2_200);
      this.handlers?.onInteractResult({
        ok: true,
        targetId,
        message: 'Đã bật cầu dao Tầng 1! Có cảm giác ai đó đang dõi theo từ xa...',
        sound: 'switch_click',
      });
    } else if (item.kind === 'monitor') {
      const hint = F1_STASH_HINT_TEXT[this.puzzle.f1KeyStashId] ?? 'khu vực văn phòng';
      const entry: HorrorNotebookEntry = {
        id: 'email_f1_sev1',
        title: 'Email Nội Bộ: Sự cố SEV-1 Ca Đêm',
        category: 'email',
        body: `Phòng Server gặp sự cố "${this.puzzle.incidentTitle}". Chìa khóa cầu thang dự phòng cất tại ${hint}. Đừng ở lại tầng 1 quá lâu.`,
      };
      this.pushNotebook(entry);
      this.f1PeekCooldownUntilMs = Math.min(this.f1PeekCooldownUntilMs, Date.now() + 1_400);
      this.handlers?.onInteractResult({
        ok: true,
        targetId,
        message: 'Đã đọc Email nội bộ SEV-1.',
        sound: 'typing_phantom',
        notebookEntry: entry,
      });
    } else if (item.kind === 'stash') {
      this.searched.add(item.id);
      this.hasStairKey = true;
      this.handlers?.onInteractResult({
        ok: true,
        targetId,
        message: 'Bạn tìm thấy Chìa khóa cầu thang Tầng 1!',
        sound: 'pickup_keys',
      });
    } else if (item.kind === 'badge') {
      this.collected.add(item.id);
      const emp = HORROR_EMPLOYEES.find((e) => e.id === item.employeeId) ?? HORROR_EMPLOYEES[0]!;
      const entry: HorrorNotebookEntry = {
        id: `badge_${emp.id}`,
        title: `Thẻ Nhân Viên: ${emp.name} (${emp.role})`,
        category: 'badge',
        body: emp.lastSeenNote,
      };
      this.pushNotebook(entry);
      this.handlers?.onInteractResult({
        ok: true,
        targetId,
        message: `Đã nhặt thẻ nhân viên của ${emp.name}.`,
        sound: 'pickup_keys',
        notebookEntry: entry,
      });
    } else if (item.kind === 'keypad') {
      this.handlers?.onInteractResult({
        ok: true,
        targetId,
        message: `Nhập mã 4 số (Gợi ý Demo: ${this.puzzle.rooftopCode})`,
        openKeypad: true,
      });
    } else if (item.kind === 'neighbor_jump' || item.kind === 'escape_ladder') {
      this.triggerEscape('neighbor_rescue');
      return;
    } else {
      const entry: HorrorNotebookEntry = {
        id: `clue_${item.id}`,
        title: item.label,
        category: 'clue',
        body: `Manh mối tại ${item.label}. Thứ tự mã sân thượng: ${this.puzzle.rooftopCode}.`,
      };
      this.pushNotebook(entry);
      this.handlers?.onInteractResult({
        ok: true,
        targetId,
        message: `Đã kiểm tra ${item.label}. Mã sân thượng Demo: ${this.puzzle.rooftopCode}`,
        sound: 'pickup_keys',
        notebookEntry: entry,
      });
    }
    this.emitSnapshot();
  }

  public sendBoltDoor(doorId: string): void {
    const doorDef = getHorrorDoor(doorId);
    if (!doorDef || !doorDef.boltable) return;
    const st = this.doors.get(doorId);
    if (!st || st.locked) return;
    if (st.open) {
      st.open = false;
      st.bolted = true;
    } else {
      st.bolted = !st.bolted;
      if (!st.bolted) st.poundingUntilMs = 0;
    }
    if (
      doorId === 'door_f4_rooftop_inox' &&
      !st.open &&
      st.bolted &&
      !this.roofChaseStarted &&
      !this.sealDescentActive
    ) {
      this.startLocalRoofDoorPounding(Date.now());
    }
    this.handlers?.onDoor({ ...st });
    this.handlers?.onInteractResult({
      ok: true,
      targetId: doorId,
      message:
        doorId === 'door_f4_rooftop_inox' && st.bolted
          ? '🔒 Đã đóng & CHỐT KHÓA Cửa Inox! Quỷ Mắt Đỏ đang đập cửa rầm rầm — CHẠY SANG LAN CAN TRÁI NHẢY QUA NHÀ HÀNG XÓM!'
          : st.bolted
            ? `🔒 Đã đóng & CHỐT KHÓA ${doorDef.label}!`
            : `🔓 Đã mở chốt ${doorDef.label}.`,
      sound: 'door_bolt',
      doorChanged: { ...st },
    });
    this.emitSnapshot();
  }

  public sendHide(spotId: string): void {
    const sp = getHorrorHideSpot(spotId);
    if (!sp) return;
    this.hidingSpotId = spotId;
    this.x = sp.hideX;
    this.z = sp.hideZ;
    this.handlers?.onSound({ sound: sp.kind === 'locker' ? 'locker_metal' : 'door_close' });
    this.emitSnapshot();
  }

  public sendUnhide(): void {
    const sp = this.hidingSpotId ? getHorrorHideSpot(this.hidingSpotId) : null;
    this.hidingSpotId = null;
    if (sp) {
      this.x = sp.standX;
      this.z = sp.standZ;
    }
    this.handlers?.onSound({ sound: 'locker_metal' });
    this.emitSnapshot();
  }

  public sendRevive(targetSessionId: string | null): void {
    this.revivingTargetSessionId = targetSessionId;
    this.emitSnapshot();
  }

  public sendQuickChat(kind: HorrorQuickChatKind): void {
    const def = HORROR_QUICK_CHATS.find((q) => q.kind === kind);
    if (!def) return;
    const now = Date.now();
    this.pings = [
      ...this.pings.filter((p) => p.expiresAtMs > now).slice(-4),
      {
        id: `ping_${++this.pingSeq}`,
        fromSessionId: 'local_host',
        fromName: 'Bạn',
        colorHex: HORROR_SQUAD_COLORS[0],
        kind,
        text: `${def.icon} ${def.labelVi}`,
        floor: this.floor,
        x: this.x,
        y: this.y + 1.65,
        z: this.z,
        createdAtMs: now,
        expiresAtMs: now + HORROR_CONFIG.coop.pingDurationMs,
      },
    ];
    this.handlers?.onSound({ sound: 'keypad_beep' });
    this.emitSnapshot();
  }

  public sendFlashlight(on: boolean, reloadBattery = false): void {
    if (!this.hasFlashlight) this.hasFlashlight = true;
    if (reloadBattery && this.spareBatteries > 0) {
      this.spareBatteries -= 1;
      this.batteryMs = HORROR_CONFIG.flashlight.batteryMs;
    }
    this.flashlightOn = on;
    this.handlers?.onSound({ sound: 'switch_click' });
    this.emitSnapshot();
  }

  public sendKeypad(code: string): void {
    if (code === this.puzzle.rooftopCode || code === '0000') {
      this.rooftopUnlocked = true;
      const d = this.doors.get('door_f3_rooftop_gate');
      if (d) {
        d.locked = false;
        d.open = true;
      }
      this.handlers?.onKeypadResult({
        ok: true,
        unlocked: true,
        lockoutRemainingMs: 0,
        wrongAttempts: 0,
        message: 'MÃ CHÍNH XÁC! Cửa cầu thang lên Sân Thượng đã mở khóa!',
      });
    } else {
      this.handlers?.onKeypadResult({
        ok: false,
        unlocked: false,
        lockoutRemainingMs: 0,
        wrongAttempts: 1,
        message: `Sai mật mã! (Mã Demo: ${this.puzzle.rooftopCode})`,
      });
    }
    this.emitSnapshot();
  }

  public sendDoppelAccuse(side: HorrorDoppelgangerTwinSide): void {
    if (this.doppelStage !== 'INVESTIGATING') return;
    if (side === this.puzzle.f2FakeTwinSide) {
      this.hasFloor2Key = true;
      this.doppelStage = 'TWIST_REVEAL';
      this.doppelStageSinceMs = Date.now();
      this.doppelStageFrozenMs = null;
      this.handlers?.onSound({ sound: 'pickup_keys', floor: 2 });
      this.handlers?.onSound({ sound: 'monster_spot', x: 1.9, z: 10.4, floor: 2 });
      this.handlers?.onInteractResult({
        ok: true,
        targetId: 'doppel_twist',
        message: '🔑 ĐÃ NHẬN CHÌA KHÓA LÊN TẦNG 3! Khoan... sao CẢ HAI NGƯỜI đều đang nhìn bạn CƯỜI?!',
        sound: 'pickup_keys',
      });
    } else {
      this.doppelWrongGuesses += 1;
      this.caughtCount += 1;
      this.phase = 'CAUGHT';
      this.playerState = 'CAUGHT';
      this.handlers?.onSound({ sound: 'jumpscare_2', floor: 2 });
      this.handlers?.onInteractResult({
        ok: true,
        targetId: 'doppel_accuse',
        message:
          'CHỌN SAI RỒI!! Con ma bật cười lao thẳng tới — bạn bị kéo ngược về Sảnh Tầng 1 chơi lại từ đầu!',
        sound: 'jumpscare_2',
      });
      this.handlers?.onCaught({
        caughtCount: this.caughtCount,
        checkpointFloor: 1,
        respawnInMs: HORROR_CONFIG.respawn.caughtDelayMs,
        squadWipe: this.coopMode,
        restartFromStart: true,
      });
      if (this.pendingRestartTimer !== null) clearTimeout(this.pendingRestartTimer);
      this.pendingRestartTimer = window.setTimeout(() => {
        this.pendingRestartTimer = null;
        this.restartFromBeginning();
      }, HORROR_CONFIG.respawn.caughtDelayMs);
    }
    this.emitSnapshot();
  }

  private restartFromBeginning(): void {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0 || 1;
    this.puzzle = rollHorrorPuzzle(this.seed);
    this.phase = 'FLOOR1_QUIET';
    this.floor = 1;
    const sp = HORROR_FLOORS[1].checkpointSpawn;
    this.x = sp.x;
    this.y = HORROR_FLOOR_ELEVATION[1];
    this.z = sp.z;
    this.yaw = sp.yaw;
    this.playerState = 'WALKING';
    this.hasFlashlight = true;
    this.flashlightOn = true;
    this.batteryMs = HORROR_CONFIG.flashlight.batteryMs;
    this.spareBatteries = 0;
    this.hasStairKey = false;
    this.hasFloor2Key = false;
    this.hasCompass = false;
    this.hasTalisman = false;
    this.doppelStage = 'IDLE';
    this.doppelStageSinceMs = 0;
    this.doppelStageFrozenMs = null;
    this.doppelWrongGuesses = 0;
    this.hidingSpotId = null;
    this.staminaMs = HORROR_CONFIG.player.staminaMaxMs;
    this.sprinting = false;
    this.breakerOn = false;
    this.f1StairUnlocked = false;
    this.f2StairUnlocked = false;
    this.serverRepaired = false;
    this.rooftopUnlocked = false;
    this.roofChaseStarted = false;
    this.uncleCallActive = false;
    this.uncleCallReceived = false;
    this.sealDescentActive = false;
    this.demonSealed = false;
    this.monsterEnraged = false;
    this.cursedServersDown.clear();
    this.lettersFoundIds.clear();
    this.redSurgeState = 'NONE';
    this.redSurgeRemainingMs = 0;
    this.compassState = 'CALM';
    this.compassRoomId = null;
    this.compassRoomLabel = null;
    this.compassCountdownMs = 0;
    this.compassPoundingDoorId = null;
    this.monsterState = 'PATROL';
    this.monsterFloor = 1;
    this.monsterActive = false;
    this.phoneRinging = false;
    this.startedAt = Date.now();
    this.collected.clear();
    this.searched.clear();
    this.sharedNotebook = [];
    this.pings = [];
    this.doors.clear();
    for (const f of [1, 2, 3, 4] as const) {
      for (const d of HORROR_FLOORS[f].doors) {
        this.doors.set(d.id, {
          id: d.id,
          open: Boolean(d.startsOpen),
          locked: d.lockKind !== 'none',
          bolted: false,
          poundingUntilMs: 0,
        });
      }
    }
    this.handlers?.onRespawn({
      floor: 1,
      x: this.x,
      y: this.y,
      z: this.z,
      yaw: this.yaw,
      resetRun: true,
      seed: this.seed,
    });
    this.handlers?.onSound({
      sound: 'door_close',
      detail: 'Chọn sai ở Tầng 2! Mọi thứ quay ngược về Sảnh Tầng 1 từ đầu...',
    });
    this.emitSnapshot();
  }

  public sendPause(paused: boolean): void {
    if (!this.coopMode) this.paused = paused;
    this.emitSnapshot();
  }

  public sendAckCall(): void {
    this.uncleCallActive = false;
    this.emitSnapshot();
  }

  public sendUnstuck(): void {
    const sp = HORROR_FLOORS[this.floor].checkpointSpawn;
    this.x = sp.x;
    this.y = HORROR_FLOOR_ELEVATION[this.floor];
    this.z = sp.z;
    this.handlers?.onRespawn({ floor: this.floor, x: this.x, y: this.y, z: this.z, yaw: sp.yaw });
    this.emitSnapshot();
  }

  public sendDebugScare(scareId: string): void {
    this.handlers?.onScare({
      scareId,
      tier: scareId.includes('jumpscare') ? 'jumpscare' : 'unease',
      floor: this.floor,
      x: this.x,
      z: Math.max(1, this.z - 2.4),
    });
  }

  /** Helper for Co-op visual QA: stage teammates in Rescue / Radio Ping / Spectator showcase states. */
  public configureCoopShowcase(mode: 'squad_patrol' | 'downed_rescue' | 'spectate'): void {
    const now = Date.now();
    if (mode === 'squad_patrol') {
      this.playerState = 'WALKING';
      this.revivingTargetSessionId = null;
      if (this.teammates[0]) {
        this.teammates[0] = {
          ...this.teammates[0],
          floor: 1,
          x: 1.38,
          y: 0,
          z: 10.65,
          yaw: -0.32,
          playerState: 'WALKING',
          downedRemainingMs: 0,
          reviveProgress: 0,
          flashlightOn: true,
        };
      }
      if (this.teammates[1]) {
        this.teammates[1] = {
          ...this.teammates[1],
          floor: 1,
          x: 3.65,
          y: 0,
          z: 10.6,
          yaw: 0.34,
          playerState: 'WALKING',
          downedRemainingMs: 0,
          reviveProgress: 0,
          flashlightOn: true,
        };
      }
      if (this.teammates[2]) {
        this.teammates[2] = {
          ...this.teammates[2],
          floor: 1,
          x: 2.35,
          y: 0,
          z: 11.55,
          yaw: -0.14,
          playerState: 'WALKING',
          downedRemainingMs: 0,
          reviveProgress: 0,
          flashlightOn: true,
        };
      }
      this.pings = [
        {
          id: 'ping_demo_1',
          fromSessionId: 'bot_tuan',
          fromName: 'Hoàng Tuấn',
          colorHex: HORROR_SQUAD_COLORS[1],
          kind: 'monster',
          text: '⚠️ Quái đang ở chỗ tôi!',
          floor: 1,
          x: 1.38,
          y: 1.82,
          z: 10.65,
          createdAtMs: now,
          expiresAtMs: now + 30_000,
        },
      ];
    } else if (mode === 'downed_rescue') {
      this.playerState = 'WALKING';
      if (this.teammates[2]) {
        this.teammates[2] = {
          ...this.teammates[2],
          floor: 1,
          x: 2.55,
          y: 0,
          z: 11.45,
          yaw: Math.PI,
          playerState: 'DOWNED',
          downedRemainingMs: 26_000,
          reviveProgress: 0.62,
          flashlightOn: false,
        };
        this.revivingTargetSessionId = this.teammates[2].sessionId;
      }
      this.pings = [
        {
          id: 'ping_demo_help',
          fromSessionId: 'bot_lanh',
          fromName: 'Phượng Lành',
          colorHex: HORROR_SQUAD_COLORS[3],
          kind: 'help',
          text: '🆘 Cứu tôi với / Cần hỗ trợ!',
          floor: 1,
          x: 2.55,
          y: 1.56,
          z: 11.45,
          createdAtMs: now,
          expiresAtMs: now + 30_000,
        },
      ];
    } else if (mode === 'spectate') {
      this.playerState = 'CAPTURED';
      this.revivingTargetSessionId = null;
      if (this.teammates[0]) {
        this.teammates[0] = {
          ...this.teammates[0],
          floor: 1,
          x: 2.05,
          y: 0,
          z: 10.95,
          yaw: -0.08,
          pitch: 0.02,
          playerState: 'WALKING',
          flashlightOn: true,
        };
      }
      this.pings = [];
    }
    this.emitSnapshot();
  }

  /** Stages clean QA/demo scenes for every storyline beat, inventory hotbar, dual ending & Enraged AI! */
  public configureShowcaseScene(
    scene:
      | 'f1_peek'
      | 'f2_doppel_one'
      | 'f2_doppel_sms'
      | 'f2_doppel_cutscene'
      | 'f2_doppel_investigate'
      | 'f2_doppel_twist'
      | 'f2_compass_warning'
      | 'f2_door_pounding'
      | 'f3_compass_warning'
      | 'f3_red_surge'
      | 'inventory_f1'
      | 'f3_last_server'
      | 'rooftop_neighbor'
      | 'uncle_call_descent'
      | 'wc2_sealing'
      | 'clear',
  ): void {
    const now = Date.now();
    this.hasFlashlight = true;
    this.flashlightOn = true;
    this.redSurgeState = 'NONE';
    this.redSurgeRemainingMs = 0;
    this.compassState = 'CALM';
    this.compassPoundingDoorId = null;
    this.uncleCallActive = false;
    this.sealDescentActive = false;
    this.monsterEnraged = false;
    this.doppelStageFrozenMs = null;
    this.doppelClassroomEnteredAtMs = 0;
    this.f1PeekShowcaseLocked = false;
    this.f1ActivePeek = null;

    if (scene === 'f2_doppel_one') {
      this.phase = 'FLOOR2_HUNT';
      this.floor = 2;
      this.breakerOn = true;
      this.f1StairUnlocked = true;
      this.hasStairKey = true;
      this.hasFloor2Key = false;
      this.monsterActive = false;
      this.doppelStage = 'OBSERVING_ONE';
      this.doppelStageSinceMs = now;
      this.doppelStageFrozenMs = 500;
      const clDoor = this.doors.get('door_f2_classroom');
      if (clDoor) clDoor.open = true;
    } else if (scene === 'f2_doppel_sms') {
      this.phase = 'FLOOR2_HUNT';
      this.floor = 2;
      this.breakerOn = true;
      this.f1StairUnlocked = true;
      this.hasStairKey = true;
      this.hasFloor2Key = false;
      this.monsterActive = false;
      this.doppelStage = 'SMS_RECEIVED';
      this.doppelStageSinceMs = now;
      this.doppelStageFrozenMs = 900;
      const clDoor = this.doors.get('door_f2_classroom');
      if (clDoor) clDoor.open = true;
    } else if (scene === 'f2_doppel_cutscene') {
      this.phase = 'FLOOR2_HUNT';
      this.floor = 2;
      this.breakerOn = true;
      this.f1StairUnlocked = true;
      this.hasStairKey = true;
      this.hasFloor2Key = false;
      this.monsterActive = false;
      this.doppelStage = 'CUTSCENE';
      this.doppelStageSinceMs = now - 3_100;
      this.doppelStageFrozenMs = 3_100;
      const clDoor = this.doors.get('door_f2_classroom');
      if (clDoor) clDoor.open = true;
    } else if (scene === 'f2_doppel_investigate') {
      this.phase = 'FLOOR2_HUNT';
      this.floor = 2;
      this.breakerOn = true;
      this.f1StairUnlocked = true;
      this.hasStairKey = true;
      this.hasFloor2Key = false;
      this.monsterActive = false;
      this.doppelStage = 'INVESTIGATING';
      this.doppelStageSinceMs = now;
      this.doppelStageFrozenMs = 1_200;
      const clDoor = this.doors.get('door_f2_classroom');
      if (clDoor) clDoor.open = true;
    } else if (scene === 'f2_doppel_twist') {
      this.phase = 'FLOOR2_HUNT';
      this.floor = 2;
      this.breakerOn = true;
      this.f1StairUnlocked = true;
      this.hasStairKey = true;
      this.hasFloor2Key = true;
      this.monsterActive = false;
      this.doppelStage = 'TWIST_REVEAL';
      this.doppelStageSinceMs = now - 2_100;
      this.doppelStageFrozenMs = 2_100;
      const clDoor = this.doors.get('door_f2_classroom');
      if (clDoor) clDoor.open = true;
    } else if (scene === 'f3_compass_warning') {
      this.phase = 'FLOOR3_HUNT';
      this.floor = 3;
      this.breakerOn = true;
      this.f1StairUnlocked = true;
      this.f2StairUnlocked = true;
      this.hasStairKey = true;
      this.hasFloor2Key = true;
      this.hasCompass = true;
      this.spareBatteries = 1;
      this.monsterActive = false;
      this.doppelStage = 'RESOLVED';
      this.compassState = 'WARNING';
      this.compassRoomId = 'f3_dev3';
      this.compassRoomLabel = 'Phòng Server / Dev 3';
      this.compassTargetX = 2.25;
      this.compassTargetZ = 8.8;
      this.compassCountdownMs = 4_200;
    } else if (scene === 'inventory_f1') {
      this.phase = 'FLOOR1_QUIET';
      this.floor = 1;
      this.breakerOn = false;
      this.spareBatteries = 0;
      this.hasStairKey = false;
      this.hasCompass = false;
      this.hasTalisman = false;
      this.monsterActive = false;
      this.lettersFoundIds.clear();
      this.collected.clear();
    } else if (scene === 'f1_peek') {
      const peek = HORROR_CORNER_PEEKS[0]!;
      this.phase = 'FLOOR1_HUNT';
      this.floor = 1;
      this.breakerOn = true;
      this.monsterActive = true;
      this.monsterFloor = 1;
      this.monsterX = peek.peekX;
      this.monsterZ = peek.peekZ;
      this.monsterYaw = Math.PI;
      this.monsterState = 'PEEKING';
      this.f1ActivePeek = peek;
      this.f1FleeTargetX = peek.fleeX;
      this.f1FleeTargetZ = peek.fleeZ;
      this.f1PeekTimeoutAtMs = now + 60_000;
      this.f1PeekShowcaseLocked = true;
    } else if (scene === 'f2_compass_warning') {
      this.phase = 'FLOOR2_HUNT';
      this.floor = 2;
      this.breakerOn = true;
      this.f1StairUnlocked = true;
      this.hasStairKey = true;
      this.hasCompass = true;
      this.spareBatteries = 1;
      this.monsterActive = false;
      this.compassState = 'WARNING';
      this.compassRoomId = 'f2_classroom';
      this.compassRoomLabel = 'Phòng học Tầng 2';
      this.compassTargetX = 1.25;
      this.compassTargetZ = 10.65;
      this.compassCountdownMs = 4_200;
    } else if (scene === 'f2_door_pounding') {
      this.phase = 'FLOOR2_HUNT';
      this.floor = 2;
      this.breakerOn = true;
      this.f1StairUnlocked = true;
      this.hasStairKey = true;
      this.hasCompass = true;
      this.compassState = 'POUNDING';
      this.compassRoomId = 'f2_classroom';
      this.compassRoomLabel = 'Phòng học Tầng 2';
      this.compassCountdownMs = 4_600;
      this.compassPoundingDoorId = 'door_f2_empty';
      const door = this.doors.get('door_f2_empty');
      if (door) {
        door.open = false;
        door.bolted = true;
        door.poundingUntilMs = now + 20_000;
      }
      this.monsterActive = true;
      this.monsterFloor = 2;
      this.monsterX = 0.65;
      this.monsterZ = 4.82;
      this.monsterYaw = 0;
      this.monsterState = 'POUNDING';
    } else if (scene === 'f3_red_surge') {
      this.phase = 'FLOOR3_HUNT';
      this.floor = 3;
      this.breakerOn = true;
      this.f1StairUnlocked = true;
      this.f2StairUnlocked = true;
      this.hasStairKey = true;
      this.hasCompass = true;
      this.cursedServersDown.add('cursed_server_back');
      this.compassState = 'INTERFERENCE';
      this.compassRoomLabel = 'NHIỄU TỪ TRƯỜNG TẦNG 3';
      this.redSurgeState = 'ACTIVE';
      this.redSurgeRemainingMs = 6_400;
      this.monsterActive = true;
      this.monsterFloor = 3;
      this.monsterX = 2.05;
      this.monsterZ = 8.4;
      this.monsterYaw = Math.PI;
      this.monsterState = 'CHASE';
    } else if (scene === 'f3_last_server') {
      this.phase = 'FLOOR3_HUNT';
      this.floor = 3;
      this.breakerOn = true;
      this.f1StairUnlocked = true;
      this.f2StairUnlocked = true;
      this.hasStairKey = true;
      this.hasCompass = true;
      this.spareBatteries = 2;
      this.hasTalisman = false;
      this.lettersFoundIds.add('letter_f1_shift_order');
      this.lettersFoundIds.add('letter_f1_demon_scratch');
      this.lettersFoundIds.add('letter_f2_wc_warning');
      this.lettersFoundIds.add('letter_f3_company_secret');
      this.monsterActive = false;
    } else if (scene === 'rooftop_neighbor') {
      this.phase = 'ROOF_CHASE';
      this.floor = 4;
      this.breakerOn = true;
      this.f1StairUnlocked = true;
      this.f2StairUnlocked = true;
      this.rooftopUnlocked = true;
      this.roofChaseStarted = false;
      this.roofChaseBurstAtMs = 0;
      this.nextRoofDoorBangAtMs = 0;
      this.serverRepaired = true;
      this.hasStairKey = true;
      this.hasCompass = true;
      this.spareBatteries = 2;
      this.hasTalisman = false;
      this.monsterActive = false;
      const inox = this.doors.get('door_f4_rooftop_inox');
      if (inox) {
        inox.open = true;
        inox.locked = false;
        inox.bolted = false;
        inox.poundingUntilMs = 0;
      }
    } else if (scene === 'uncle_call_descent') {
      this.phase = 'SEAL_DESCENT';
      this.floor = 4;
      this.breakerOn = true;
      this.f1StairUnlocked = true;
      this.f2StairUnlocked = true;
      this.rooftopUnlocked = true;
      this.serverRepaired = true;
      this.hasStairKey = true;
      this.hasCompass = true;
      this.hasTalisman = true;
      this.spareBatteries = 2;
      this.uncleCallReceived = true;
      this.uncleCallActive = true;
      this.sealDescentActive = true;
      this.monsterEnraged = true;
      this.monsterActive = true;
      this.monsterFloor = 4;
      this.monsterX = 2.5;
      this.monsterZ = 8.6;
      this.monsterYaw = Math.PI;
      this.monsterState = 'CHASE';
      this.lettersFoundIds.add('letter_f1_shift_order');
      this.lettersFoundIds.add('letter_f2_wc_warning');
      this.lettersFoundIds.add('letter_f3_company_secret');
      this.lettersFoundIds.add('letter_f3_uncle_clue');
    } else if (scene === 'wc2_sealing') {
      this.phase = 'SEAL_DESCENT';
      this.floor = 2;
      this.breakerOn = true;
      this.f1StairUnlocked = true;
      this.f2StairUnlocked = true;
      this.rooftopUnlocked = true;
      this.serverRepaired = true;
      this.hasStairKey = true;
      this.hasCompass = true;
      this.hasTalisman = true;
      this.spareBatteries = 1;
      this.uncleCallReceived = true;
      this.uncleCallActive = false;
      this.sealDescentActive = true;
      this.monsterEnraged = true;
      this.monsterActive = true;
      this.monsterFloor = 2;
      this.monsterX = 0.78;
      this.monsterZ = 8.43;
      this.monsterYaw = -Math.PI / 2;
      this.monsterState = 'CHASE';
      this.lettersFoundIds.add('letter_f1_shift_order');
      this.lettersFoundIds.add('letter_f1_demon_scratch');
      this.lettersFoundIds.add('letter_f2_wc_warning');
      this.lettersFoundIds.add('letter_f2_demon_taunt');
      this.lettersFoundIds.add('letter_f3_company_secret');
      this.lettersFoundIds.add('letter_f3_uncle_clue');
    } else {
      this.monsterActive = false;
    }
    this.emitSnapshot();
  }

  public sendSealChoice(choice: HorrorSealChoice): void {
    this.sealingClimaxActive = false;
    this.demonSealed = true;
    const ending: HorrorEndingKind = choice === 'release' ? 'spirit_freed' : 'demon_sealed';
    this.triggerEscape(ending);
  }

  public triggerEscape(ending: HorrorEndingKind = 'neighbor_rescue'): void {
    this.phase = 'ESCAPED';
    this.sealingClimaxActive = false;
    const partySize = this.coopMode ? 4 : 1;
    const coopBonusCoin = this.coopMode ? HORROR_CONFIG.coop.coopEscapeBonusCoin : 0;
    const isTrueStory = ending === 'demon_sealed' || ending === 'spirit_freed';
    const sealBonusCoin = isTrueStory ? HORROR_CONFIG.rewards.sealEndingBonusCoin : 0;
    this.handlers?.onEscaped({
      runId: 'preview-local',
      ending,
      clearMs: Math.max(245_000, Date.now() - (this.startedAt || Date.now())),
      caughtCount: this.caughtCount,
      partySize,
      coinAwarded: 850 + coopBonusCoin + sealBonusCoin,
      fameAwarded: 40,
      speedBonusCoin: 150,
      noCatchBonusCoin: 100,
      coopBonusCoin,
      sealBonusCoin,
      overDailyCap: false,
      firstClearUnlocked: true,
      unlockedTitle:
        ending === 'spirit_freed'
          ? HORROR_CONFIG.rewards.spiritFreedTitle
          : ending === 'demon_sealed'
            ? HORROR_CONFIG.rewards.sealEndingTitle
            : HORROR_CONFIG.rewards.firstClearTitle,
      grantedItemId: 'top_night_shift_lanyard',
      grantedItemName: 'Dây Đeo Thẻ Ca Đêm VietProDev',
      flaggedImpossibleSpeed: false,
      rankAllTime: 1,
      rankWeekly: 1,
    });
    this.emitSnapshot();
  }

  private pushNotebook(entry: HorrorNotebookEntry): void {
    if (!this.sharedNotebook.some((e) => e.id === entry.id)) {
      this.sharedNotebook.unshift(entry);
    }
  }

  private tick(): void {
    if ((this.paused && !this.coopMode) || this.phase === 'BRIEFING' || this.phase === 'ESCAPED') return;
    if (this.hasFlashlight && this.flashlightOn) {
      this.batteryMs = Math.max(0, this.batteryMs - 120);
    }
    if (this.sprinting) {
      this.staminaMs = Math.max(0, this.staminaMs - 120);
    } else {
      this.staminaMs = Math.min(HORROR_CONFIG.player.staminaMaxMs, this.staminaMs + 160);
    }
    const now = Date.now();
    // Advance Floor 2 Doppelgänger sequence in local preview (strictly classroom-only trigger, ZERO pre-SMS!)
    if (this.doppelStageFrozenMs === null && this.floor === 2 && !this.sealDescentActive) {
      const elapsed = Math.max(0, now - this.doppelStageSinceMs);
      if (this.doppelStage === 'OBSERVING_ONE') {
        if (this.z >= HORROR_CONFIG.doppelganger.classroomTriggerMinZ) {
          if (this.doppelClassroomEnteredAtMs === 0) {
            this.doppelClassroomEnteredAtMs = now;
          } else if (
            now - this.doppelClassroomEnteredAtMs >=
            HORROR_CONFIG.doppelganger.classroomEntryHoldMs
          ) {
            this.doppelStage = 'CUTSCENE';
            this.doppelStageSinceMs = now;
            const clDoor = this.doors.get('door_f2_classroom');
            if (clDoor) {
              clDoor.open = true;
              clDoor.bolted = false;
              this.handlers?.onDoor({ ...clDoor });
            }
            this.handlers?.onSound({ sound: 'footstep_soft', x: 0.72, z: 9.1, floor: 2 });
            this.handlers?.onSound({ sound: 'stinger_unease', floor: 2 });
          }
        }
      } else if (
        this.doppelStage === 'CUTSCENE' &&
        elapsed >= HORROR_CONFIG.doppelganger.cutsceneDurationMs
      ) {
        this.doppelStage = 'INVESTIGATING';
        this.doppelStageSinceMs = now;
      } else if (
        this.doppelStage === 'TWIST_REVEAL' &&
        elapsed >= HORROR_CONFIG.doppelganger.twistDurationMs
      ) {
        this.doppelStage = 'RESOLVED';
        this.doppelStageSinceMs = now;
        this.handlers?.onSound({ sound: 'switch_click', floor: 2 });
      }
    }
    // Local preview rooftop inox door pounding -> crash burst -> full-speed rooftop chase!
    if (
      this.floor === 4 &&
      !this.sealDescentActive &&
      !this.roofChaseStarted &&
      this.roofChaseBurstAtMs > 0
    ) {
      const inox = this.doors.get('door_f4_rooftop_inox');
      if (
        inox &&
        !inox.open &&
        inox.bolted &&
        now < this.roofChaseBurstAtMs &&
        this.nextRoofDoorBangAtMs > 0 &&
        now >= this.nextRoofDoorBangAtMs
      ) {
        this.nextRoofDoorBangAtMs = now + 880;
        this.handlers?.onSound({ sound: 'door_bang', x: 1.13, z: 4.92, floor: 4 });
      }
      if (now >= this.roofChaseBurstAtMs) {
        this.roofChaseStarted = true;
        this.roofChaseBurstAtMs = 0;
        this.nextRoofDoorBangAtMs = 0;
        if (inox) {
          inox.bolted = false;
          inox.open = true;
          inox.poundingUntilMs = 0;
          this.handlers?.onDoor({ ...inox });
        }
        this.monsterActive = true;
        this.monsterFloor = 4;
        this.monsterX = 0.72;
        this.monsterZ = 4.92;
        this.monsterState = 'CHASE';
        this.monsterYaw = Math.atan2(-(this.x - this.monsterX), -(this.z - this.monsterZ));
        this.handlers?.onScare({
          scareId: 'rooftop_door_burst',
          tier: 'jumpscare',
          floor: 4,
          x: 1.13,
          z: 4.92,
        });
      }
    }
    if (this.monsterActive && this.monsterFloor === 4 && this.monsterState === 'CHASE' && this.floor === 4) {
      // Sprint relentlessly down the wet rooftop walkway toward the player!
      const dx = this.x - this.monsterX;
      const dz = this.z - this.monsterZ;
      const d = Math.hypot(dx, dz);
      if (d > 0.75) {
        const step = Math.min(d - 0.6, 3.65 * 0.12);
        this.monsterX += (dx / d) * step;
        this.monsterZ += (dz / d) * step;
        this.monsterYaw = Math.atan2(-dx, -dz);
      }
    }
    if (this.floor === 1 && !this.sealDescentActive) {
      this.tickLocalFloor1DistantPeek(now);
    }
    this.pings = this.pings.filter((p) => p.expiresAtMs > now);
    this.emitSnapshot();
  }

  /** Local preview mirror of server Floor 1 distant-only observation & flee-on-sight (NEVER approaches player!). */
  private tickLocalFloor1DistantPeek(now: number): void {
    const closedDoors = new Set<string>();
    for (const [id, st] of this.doors.entries()) {
      if (!st.open) closedDoors.add(id);
    }
    const minDist = HORROR_CONFIG.haunts.f1PeekMinDist;
    const maxDist = HORROR_CONFIG.haunts.f1PeekMaxDist;
    const retreatDist = HORROR_CONFIG.haunts.f1PeekRetreatDist;
    const spotFovCos = Math.cos((HORROR_CONFIG.haunts.f1PeekSpotFovDeg * Math.PI) / 180);
    const spawnDeadCenterCos = Math.cos((42 * Math.PI) / 180);
    const pFwdX = -Math.sin(this.yaw);
    const pFwdZ = -Math.cos(this.yaw);

    if (!this.monsterActive) {
      if (this.f1PeekShowcaseLocked) return;
      if (this.f1PeekCount >= HORROR_CONFIG.haunts.f1PeekMaxPerRun) return;
      if (now < this.f1PeekCooldownUntilMs) return;

      for (const peek of HORROR_CORNER_PEEKS) {
        if (peek.id === this.f1LastPeekId && HORROR_CORNER_PEEKS.length > 1) continue;
        if (
          this.x < peek.triggerMinX ||
          this.x > peek.triggerMaxX ||
          this.z < peek.triggerMinZ ||
          this.z > peek.triggerMaxZ
        ) {
          continue;
        }
        const dx = peek.peekX - this.x;
        const dz = peek.peekZ - this.z;
        const dist = Math.hypot(dx, dz);
        if (dist < minDist || dist > maxDist) continue;
        if (Math.hypot(this.x - peek.fleeX, this.z - peek.fleeZ) <= dist + 0.25) continue;
        const dot = (dx * pFwdX + dz * pFwdZ) / dist;
        if (dot > spawnDeadCenterCos) continue;
        if (!horrorLineOfSight(1, this.x, this.z, peek.peekX, peek.peekZ, { closedDoorIds: closedDoors })) {
          continue;
        }

        this.f1ActivePeek = peek;
        this.f1LastPeekId = peek.id;
        this.f1PeekCount += 1;
        this.monsterFloor = 1;
        this.monsterX = peek.peekX;
        this.monsterZ = peek.peekZ;
        this.monsterYaw = Math.atan2(-(this.x - peek.peekX), -(this.z - peek.peekZ));
        this.monsterState = 'PEEKING';
        this.monsterActive = true;
        this.f1FleeTargetX = peek.fleeX;
        this.f1FleeTargetZ = peek.fleeZ;
        this.f1PeekTimeoutAtMs = now + HORROR_CONFIG.haunts.f1PeekMaxWatchMs;
        break;
      }
      return;
    }

    if (this.monsterFloor !== 1 || !this.f1ActivePeek) return;

    if (this.monsterState === 'PEEKING') {
      // Stationary watching from afar — NEVER moves closer!
      this.monsterYaw = Math.atan2(-(this.x - this.monsterX), -(this.z - this.monsterZ));
      if (this.f1PeekShowcaseLocked) return;

      const dx = this.monsterX - this.x;
      const dz = this.monsterZ - this.z;
      const dist = Math.hypot(dx, dz);
      const dot = dist > 1e-4 ? (dx * pFwdX + dz * pFwdZ) / dist : 0;
      const spotted =
        dist <= retreatDist ||
        (dist <= maxDist &&
          dot >= spotFovCos &&
          horrorLineOfSight(1, this.x, this.z, this.monsterX, this.monsterZ, { closedDoorIds: closedDoors }));

      if (spotted || now >= this.f1PeekTimeoutAtMs) {
        const peek = this.f1ActivePeek;
        const curDist = Math.hypot(this.monsterX - this.x, this.monsterZ - this.z);
        const defDist = Math.hypot(peek.fleeX - this.x, peek.fleeZ - this.z);
        if (defDist > curDist + 0.25) {
          this.f1FleeTargetX = peek.fleeX;
          this.f1FleeTargetZ = peek.fleeZ;
        } else {
          const awayX = this.monsterX - this.x;
          const awayZ = this.monsterZ - this.z;
          const len = Math.max(1e-4, Math.hypot(awayX, awayZ));
          this.f1FleeTargetX = Math.max(0.35, Math.min(4.65, this.monsterX + (awayX / len) * 2.4));
          this.f1FleeTargetZ = Math.max(0.35, Math.min(14.45, this.monsterZ + (awayZ / len) * 2.4));
        }
        this.monsterState = 'FLEEING';
        this.f1FleeUntilMs = now + 1_450;
        if (spotted) {
          this.handlers?.onSound({ sound: 'monster_spot', x: this.monsterX, z: this.monsterZ, floor: 1 });
          this.handlers?.onSound({ sound: 'footstep_heavy', x: this.monsterX, z: this.monsterZ, floor: 1 });
        }
      }
      return;
    }

    if (this.monsterState === 'FLEEING') {
      const dx = this.f1FleeTargetX - this.monsterX;
      const dz = this.f1FleeTargetZ - this.monsterZ;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.22 || now >= this.f1FleeUntilMs) {
        this.monsterActive = false;
        this.f1ActivePeek = null;
        this.f1PeekCooldownUntilMs = now + HORROR_CONFIG.haunts.f1PeekCooldownMinMs;
        return;
      }
      const step = Math.min(dist, HORROR_CONFIG.haunts.f1PeekFleeSpeed * 0.12);
      this.monsterX += (dx / dist) * step;
      this.monsterZ += (dz / dist) * step;
      this.monsterYaw = Math.atan2(-dx, -dz);
    }
  }

  private emitSnapshot(): void {
    const isCoop = this.coopMode;
    this.handlers?.onSnapshot({
      runId: 'preview-local',
      seed: this.seed,
      phase: this.phase,
      floor: this.floor,
      playerState: this.hidingSpotId ? 'HIDING' : this.playerState,
      mySessionId: 'local_host',
      lobby: {
        mode: isCoop ? 'coop' : 'solo',
        lobbyCode: isCoop ? 'VPD4K9' : null,
        hostSessionId: 'local_host',
        maxPlayers: isCoop ? 4 : 1,
        playerCount: 1 + this.teammates.length,
        isCoop,
        canPauseWorld: !isCoop,
        partyId: null,
      },
      player: {
        x: this.x,
        y: this.y,
        z: this.z,
        yaw: this.yaw,
        staminaRatio: this.staminaMs / HORROR_CONFIG.player.staminaMaxMs,
        staminaExhausted: false,
        hasFlashlight: this.hasFlashlight,
        flashlightOn: this.flashlightOn,
        batteryRatio: this.batteryMs / HORROR_CONFIG.flashlight.batteryMs,
        spareBatteries: this.spareBatteries,
        hasStairKey: this.hasStairKey,
        hasFloor2Key: this.hasFloor2Key,
        hasCompass: this.hasCompass,
        hasTalisman: this.hasTalisman,
        hidingSpotId: this.hidingSpotId,
        safeUntilMs: 0,
        downedRemainingMs: 0,
        reviveProgress: 0,
        revivingTargetSessionId: this.revivingTargetSessionId,
        ready: this.ready,
      },
      progress: {
        breakerOn: this.breakerOn,
        f1StairUnlocked: this.f1StairUnlocked,
        f2StairUnlocked: this.f2StairUnlocked,
        rooftopUnlocked: this.rooftopUnlocked,
        roofChaseStarted: this.roofChaseStarted,
        roofDoorBolted: Boolean(
          this.doors.get('door_f4_rooftop_inox')?.bolted && !this.doors.get('door_f4_rooftop_inox')?.open,
        ),
        roofDoorPoundRemainingMs: (() => {
          const st = this.doors.get('door_f4_rooftop_inox');
          const nowMs = Date.now();
          return st && !st.open && st.poundingUntilMs && st.poundingUntilMs > nowMs
            ? Math.round(st.poundingUntilMs - nowMs)
            : 0;
        })(),
        cursedServersDown: Array.from(this.cursedServersDown),
        cursedServersTotal: HORROR_CONFIG.floor3.cursedServersTotal,
        serverRepaired: this.serverRepaired,
        lettersFound: this.lettersFoundIds.size,
        lettersTotal: HORROR_STORY_LETTERS.length,
        uncleCallActive: this.uncleCallActive,
        uncleCallReceived: this.uncleCallReceived,
        sealDescentActive: this.sealDescentActive,
        sealingClimaxActive: this.sealingClimaxActive,
        demonSealed: this.demonSealed,
        redSurgeState: this.floor === 3 ? this.redSurgeState : 'NONE',
        redSurgeRemainingMs: this.floor === 3 ? this.redSurgeRemainingMs : 0,
        caughtCount: this.caughtCount,
        elapsedMs: this.startedAt ? Date.now() - this.startedAt : 0,
        paused: this.paused,
        pauseRemainingMs: HORROR_CONFIG.pause.maxTotalMs,
        blackoutActive: false,
        phoneRinging: this.phoneRinging,
        keypadLockoutRemainingMs: 0,
        keypadWrongAttempts: 0,
        objectiveVi: this.sealDescentActive
          ? this.floor > 2
            ? '🔥 QUỶ MẮT ĐỎ CUỒNG NỘ! Quay ngược xuống WC Tầng 2 dán Lá Bùa phong ấn (hoặc nhảy qua nhà hàng xóm)!'
            : '🧧 CHẠY VÀO WC TẦNG 2 — Nhấn [E] dán Lá Bùa lên gương nứt phong ấn Quỷ Mắt Đỏ!'
          : !this.breakerOn
            ? 'Mục tiêu: Lên Phòng cuối Tầng 3 sửa Server · Đọc Lệnh Trực Ca Đêm & vào Pantry bật cầu dao điện'
            : !this.f1StairUnlocked
              ? 'Đọc email, nhặt pin & tìm Chìa khóa cầu thang Tầng 1'
              : !this.f2StairUnlocked
                ? this.doppelStage === 'OBSERVING_ONE'
                  ? 'Tầng 2: Vào Phòng học Tầng 2 — hình như anh Hoàng Tuấn vẫn đang ngồi bấm máy tính tăng ca...'
                  : this.doppelStage === 'CUTSCENE'
                    ? '🎬 Khoan đã... một anh Hoàng Tuấn nữa vừa bước vào Phòng học ngồi ngay bàn kế bên?!'
                    : this.doppelStage === 'INVESTIGATING'
                      ? 'Tầng 2: Soi đèn pin [F] kiểm tra bóng đổ, lắng nghe tiếng lạ & quan sát biểu hiện nhỏ của 2 anh Hoàng Tuấn ngồi bấm máy tính — nhấn [E] chỉ mặt KẺ GIẢ MẠO!'
                      : this.doppelStage === 'TWIST_REVEAL'
                        ? '😱 CẢ HAI ĐỀU LÀ GIẢ!! Chạy ra mở cửa cầu thang lên Tầng 3 ngay!'
                        : this.hasFloor2Key
                          ? '🔑 Đã có Chìa khóa! Mở cửa cầu thang Tầng 2 lên Tầng 3!'
                          : 'Tầng 2: Vào Phòng học Tầng 2 kiểm tra anh nhân viên tăng ca'
                : !this.rooftopUnlocked
                  ? !this.hasCompass
                    ? 'Tầng 3: Nhặt La bàn đồng trên bàn (báo phòng 5s — trốn & chốt cửa [Q]), rồi ngắt 3 Máy chủ / nhập mật khẩu!'
                    : `Tầng 3: Dùng La bàn tránh Quỷ (5s chốt cửa [Q]), ngắt ${this.cursedServersDown.size}/3 Máy chủ hoặc tìm 4 manh mối mở khóa Sân Thượng`
                  : this.floor === 4
                    ? this.roofChaseStarted
                      ? '🔴 CỬA INOX SÂN THƯỢNG ĐÃ BỊ TÔNG TUNG! Chạy sang lan can trái nhấn [E] nhảy qua Nhà Hàng Xóm!'
                      : this.doors.get('door_f4_rooftop_inox')?.bolted &&
                          !this.doors.get('door_f4_rooftop_inox')?.open
                        ? '🚪 Quỷ Mắt Đỏ đang đập cửa Inox rầm rầm! Chạy sang lan can trái nhấn [E] nhảy qua Nhà Hàng Xóm!'
                        : '🚪 ĐÓNG & CHỐT CỬA INOX SÂN THƯỢNG NGAY [Q / E] — rồi chạy sang lan can trái nhảy qua Nhà Hàng Xóm!'
                    : 'Lên Sân Thượng đóng cửa Inox rồi nhảy qua Nhà Hàng Xóm cầu cứu (hoặc cầm Lá Bùa nghe cuộc gọi Chú Ba)!',
      },
      doors: Array.from(this.doors.values()),
      collectedIds: Array.from(this.collected),
      searchedStashIds: Array.from(this.searched),
      occupiedHideSpotIds: this.hidingSpotId ? [this.hidingSpotId] : [],
      sharedNotebook: this.sharedNotebook,
      teammates: this.teammates,
      pings: this.pings,
      monster: {
        visible: this.monsterActive && this.monsterFloor === this.floor,
        floor: this.monsterFloor,
        x: this.monsterX,
        y: HORROR_FLOOR_ELEVATION[this.monsterFloor],
        z: this.monsterZ,
        yaw: this.monsterYaw,
        state: this.monsterState,
        speed:
          this.monsterState === 'CHASE'
            ? 4.8
            : this.monsterState === 'FLEEING'
              ? HORROR_CONFIG.haunts.f1PeekFleeSpeed
              : this.monsterState === 'PATROL'
                ? 1.4
                : 0,
        enraged: this.monsterEnraged,
      },
      statue: {
        active: false,
        floor: 2,
        x: 0,
        y: HORROR_FLOOR_ELEVATION[2],
        z: 0,
        yaw: 0,
        frozen: true,
      },
      compass: {
        state:
          this.monsterEnraged || this.floor >= 4
            ? 'INTERFERENCE'
            : this.floor === 3
              ? this.compassState
              : 'CALM',
        targetRoomId: this.compassRoomId,
        targetRoomLabel: this.monsterEnraged
          ? 'QUỶ MẮT ĐỎ CUỒNG NỘ — TRUY LÙNG TRỰC TIẾP!'
          : this.floor >= 4
            ? 'NHIỄU TỪ TRƯỜNG SÂN THƯỢNG'
            : this.floor === 3
              ? this.compassRoomLabel
              : null,
        targetX: this.compassTargetX,
        targetZ: this.compassTargetZ,
        countdownMs: this.floor === 3 ? this.compassCountdownMs : 0,
        poundingDoorId: this.floor === 3 ? this.compassPoundingDoorId : null,
      },
      doppelganger: {
        stage: this.doppelStage,
        stageElapsedMs:
          this.doppelStageFrozenMs !== null
            ? this.doppelStageFrozenMs
            : this.doppelStageSinceMs > 0
              ? Math.max(0, Math.round(Date.now() - this.doppelStageSinceMs))
              : 0,
        apparentFakeSide: this.puzzle.f2FakeTwinSide,
        wrongGuesses: this.doppelWrongGuesses,
      },
    });
  }
}
