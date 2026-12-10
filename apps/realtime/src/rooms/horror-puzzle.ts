import {
  F1_STASH_HINT_TEXT,
  HORROR_ALL_DOORS,
  HORROR_CLUE_LABELS,
  HORROR_CONFIG,
  HORROR_EMPLOYEES,
  HORROR_STORY_LETTERS,
  getHorrorDoor,
  getHorrorInteractable,
  rollHorrorPuzzle,
  type HorrorDoppelgangerSnapshot,
  type HorrorDoppelgangerStage,
  type HorrorDoppelgangerTwinSide,
  type HorrorDoorState,
  type HorrorFloor,
  type HorrorNotebookEntry,
  type HorrorPuzzleSolution,
  type HorrorSealChoice,
} from '@cozy/game-data';

export interface DoppelgangerAccuseOutcome {
  ok: boolean;
  correct: boolean;
  message: string;
  sound?: string;
  grantedFloor2Key?: boolean;
  restartFromStart?: boolean;
}

export interface InteractOutcome {
  ok: boolean;
  message?: string;
  noise?: { floor: HorrorFloor; x: number; z: number; radius: number; kind: string };
  sound?: string;
  notebookEntry?: HorrorNotebookEntry;
  pickupKind?: 'flashlight' | 'battery' | 'stair_key' | 'compass' | 'talisman';
  progressStep?:
    | 'breaker_on'
    | 'f1_email_read'
    | 'f1_stair_unlocked'
    | 'cursed_server_down'
    | 'rooftop_unlocked'
    | 'neighbor_rescue'
    | 'sealing_climax_start'
    | 'demon_sealed'
    | 'rooftop_escape';
  openKeypad?: boolean;
  doorChanged?: HorrorDoorState;
  phoneAnswered?: boolean;
}

export interface BoltDoorOutcome {
  ok: boolean;
  message: string;
  sound?: string;
  doorChanged?: HorrorDoorState;
  noise?: { floor: HorrorFloor; x: number; z: number; radius: number; kind: string };
}

export interface KeypadOutcome {
  ok: boolean;
  unlocked: boolean;
  lockedOut: boolean;
  lockoutRemainingMs: number;
  wrongAttempts: number;
  message: string;
  noise?: { floor: HorrorFloor; x: number; z: number; radius: number; kind: string };
  doorChanged?: HorrorDoorState;
}

/**
 * Authoritative puzzle, door (open/close/bolt/pounding), compass, cursed servers,
 * stash, clue, and keypad state for one HorrorRoom run.
 * Keeps `solution.rooftopCode` and `solution.f1KeyStashId` strictly on the server.
 */
export class HorrorPuzzleEngine {
  public readonly solution: HorrorPuzzleSolution;
  public readonly doorStates = new Map<string, HorrorDoorState>();
  public readonly collectedIds = new Set<string>();
  public readonly searchedStashIds = new Set<string>();
  public readonly cursedServersDown = new Set<string>();
  public readonly lettersFoundIds = new Set<string>();
  public readonly usedRequestIds = new Set<string>();

  public breakerOn = false;
  public f1StairUnlocked = false;
  public hasFloor2Key = false;
  public f2StairUnlocked = false;
  public serverRepaired = false;
  public rooftopUnlocked = false;
  public sealingClimaxActive = false;
  public demonSealed = false;
  public phoneRinging = false;
  public phoneAnswered = false;
  public f1EmailRead = false;

  // Floor 2 Doppelgänger Observation Trial & Plot Twist state
  public doppelStage: HorrorDoppelgangerStage = 'IDLE';
  public doppelStageSinceMs = 0;
  public doppelClassroomEnteredAtMs = 0;
  public doppelWrongGuesses = 0;

  public keypadWrongAttempts = 0;
  public keypadLockoutUntilMs = 0;

  constructor(seed: number) {
    this.solution = rollHorrorPuzzle(seed);
    for (const door of HORROR_ALL_DOORS) {
      const locked =
        door.lockKind === 'permanent' ||
        door.lockKind === 'stair_key' ||
        door.lockKind === 'floor2_key' ||
        door.lockKind === 'floor2_keypad' ||
        door.lockKind === 'rooftop_keypad' ||
        door.lockKind === 'rooftop_breakers';
      this.doorStates.set(door.id, {
        id: door.id,
        open: Boolean(door.startsOpen) && !locked,
        locked,
        bolted: false,
        poundingUntilMs: 0,
      });
    }
  }

  public getClosedDoorSet(floor: HorrorFloor): Set<string> {
    const out = new Set<string>();
    for (const door of HORROR_ALL_DOORS) {
      if (door.floor !== floor) continue;
      const st = this.doorStates.get(door.id);
      if (!st || !st.open) out.add(door.id);
    }
    return out;
  }

  public getBoltedDoorSet(floor: HorrorFloor): Set<string> {
    const out = new Set<string>();
    for (const door of HORROR_ALL_DOORS) {
      if (door.floor !== floor) continue;
      const st = this.doorStates.get(door.id);
      if (st && !st.open && st.bolted) out.add(door.id);
    }
    return out;
  }

  public getAllDoorStates(): HorrorDoorState[] {
    return Array.from(this.doorStates.values());
  }

  /** Monster forces an unlocked unbolted interior door open (or closes a door during a server scare). */
  public setDoorOpen(doorId: string, open: boolean): HorrorDoorState | null {
    const st = this.doorStates.get(doorId);
    if (!st) return null;
    if (open && (st.locked || st.bolted)) return null;
    st.open = open;
    if (open) {
      st.bolted = false;
      st.poundingUntilMs = 0;
    }
    return { ...st };
  }

  public setDoorPounding(doorId: string, untilMs: number): HorrorDoorState | null {
    const st = this.doorStates.get(doorId);
    if (!st) return null;
    st.poundingUntilMs = untilMs;
    return { ...st };
  }

  /** Red-Eyed Demon smashes through a Floor 3 bolted door after pounding for 7 seconds. */
  public breakDoorBolt(doorId: string): HorrorDoorState | null {
    const st = this.doorStates.get(doorId);
    if (!st) return null;
    st.bolted = false;
    st.open = true;
    st.poundingUntilMs = 0;
    return { ...st };
  }

  /** Player presses [Q] on a boltable room door to close+bolt or unbolt it from inside. */
  public boltDoor(params: {
    floor: HorrorFloor;
    playerX: number;
    playerZ: number;
    doorId: string;
  }): BoltDoorOutcome {
    const { floor, playerX, playerZ, doorId } = params;
    const door = getHorrorDoor(doorId);
    if (!door || door.floor !== floor) {
      return { ok: false, message: 'Không tìm thấy cửa ở tầng hiện tại.' };
    }
    if (!door.boltable) {
      return { ok: false, sound: 'door_locked', message: 'Cửa này không có chốt khóa trong.' };
    }
    const dist = Math.hypot(playerX - door.x, playerZ - door.z);
    if (dist > HORROR_CONFIG.player.interactRange + 0.55) {
      return { ok: false, message: 'Hãy đứng gần cửa hơn để chốt khóa!' };
    }
    const st = this.doorStates.get(door.id);
    if (!st || st.locked) {
      return { ok: false, sound: 'door_locked', message: 'Không thể chốt cửa đang bị khóa.' };
    }

    if (st.open) {
      // One-button panic defense: pressing [Q] on an open boltable door slams it shut & bolts immediately!
      st.open = false;
      st.bolted = true;
      return {
        ok: true,
        sound: 'door_bolt',
        message: `🔒 Đã đóng và CHỐT KHÓA ${door.label}!`,
        doorChanged: { ...st },
        noise: { floor, x: door.x, z: door.z, radius: HORROR_CONFIG.noise.doorRadius, kind: 'door' },
      };
    }

    st.bolted = !st.bolted;
    if (!st.bolted) {
      st.poundingUntilMs = 0;
    }
    return {
      ok: true,
      sound: 'door_bolt',
      message: st.bolted
        ? `🔒 Đã CHỐT KHÓA ${door.label} — an toàn khi Quỷ Mắt Đỏ đập cửa!`
        : `🔓 Đã mở chốt ${door.label}.`,
      doorChanged: { ...st },
      noise: { floor, x: door.x, z: door.z, radius: HORROR_CONFIG.noise.doorRadius * 0.7, kind: 'door' },
    };
  }

  public enterFloor2Doppelganger(nowMs: number): void {
    if (this.doppelStage !== 'IDLE') return;
    this.doppelStage = 'OBSERVING_ONE';
    this.doppelStageSinceMs = nowMs;
    this.doppelClassroomEnteredAtMs = 0;
  }

  public getDoppelgangerSnapshot(nowMs: number): HorrorDoppelgangerSnapshot {
    return {
      stage: this.doppelStage,
      stageElapsedMs:
        this.doppelStageSinceMs > 0 ? Math.max(0, Math.round(nowMs - this.doppelStageSinceMs)) : 0,
      apparentFakeSide: this.solution.f2FakeTwinSide,
      wrongGuesses: this.doppelWrongGuesses,
    };
  }

  /**
   * Advances Floor 2's Doppelgänger sequence cleanly on server time:
   * OBSERVING_ONE (strictly waits until a player steps INSIDE Phòng học Tầng 2 `z >= 9.35`!)
   *   -> CUTSCENE (NO pre-SMS! Second Anh Tuấn walks straight in & sits at the adjacent computer!)
   *   -> INVESTIGATING (both seated typing; subtle anomalies)
   *   -> TWIST_REVEAL -> RESOLVED.
   */
  public tickDoppelganger(
    nowMs: number,
    f2Players: ReadonlyArray<{ x: number; z: number }>,
  ): 'cutscene_started' | 'investigating_started' | 'twist_vanished' | null {
    if (
      this.doppelStage === 'IDLE' ||
      this.doppelStage === 'RESOLVED' ||
      this.doppelStage === 'INVESTIGATING'
    ) {
      return null;
    }
    const elapsed = Math.max(0, nowMs - this.doppelStageSinceMs);

    if (this.doppelStage === 'OBSERVING_ONE') {
      const insideClassroom = f2Players.some((p) => p.z >= HORROR_CONFIG.doppelganger.classroomTriggerMinZ);
      if (!insideClassroom) return null;
      if (this.doppelClassroomEnteredAtMs === 0) {
        this.doppelClassroomEnteredAtMs = nowMs;
        return null;
      }
      if (nowMs - this.doppelClassroomEnteredAtMs >= HORROR_CONFIG.doppelganger.classroomEntryHoldMs) {
        this.doppelStage = 'CUTSCENE';
        this.doppelStageSinceMs = nowMs;
        const clDoor = this.doorStates.get('door_f2_classroom');
        if (clDoor) {
          clDoor.open = true;
          clDoor.bolted = false;
        }
        return 'cutscene_started';
      }
      return null;
    }

    if (this.doppelStage === 'CUTSCENE' && elapsed >= HORROR_CONFIG.doppelganger.cutsceneDurationMs) {
      this.doppelStage = 'INVESTIGATING';
      this.doppelStageSinceMs = nowMs;
      return 'investigating_started';
    }

    if (this.doppelStage === 'TWIST_REVEAL' && elapsed >= HORROR_CONFIG.doppelganger.twistDurationMs) {
      this.doppelStage = 'RESOLVED';
      this.doppelStageSinceMs = nowMs;
      return 'twist_vanished';
    }

    return null;
  }

  /** Evaluates player accusation of which identical Anh Tuấn is the uncanny fake; triggers the Double-Ghost Plot Twist! */
  public accuseDoppelganger(params: {
    floor: HorrorFloor;
    side: HorrorDoppelgangerTwinSide;
    requestId: string;
    nowMs: number;
  }): DoppelgangerAccuseOutcome {
    const { floor, side, requestId, nowMs } = params;
    if (floor !== 2) {
      return { ok: false, correct: false, message: 'Bạn phải đứng trên Tầng 2 để chỉ mặt kẻ giả mạo.' };
    }
    if (this.doppelStage !== 'INVESTIGATING') {
      return { ok: false, correct: false, message: 'Chưa thể phán đoán ở thời điểm này.' };
    }
    if (this.usedRequestIds.has(requestId)) {
      return { ok: false, correct: false, message: 'Yêu cầu đã được xử lý.' };
    }
    this.usedRequestIds.add(requestId);

    if (side === this.solution.f2FakeTwinSide) {
      this.hasFloor2Key = true;
      this.doppelStage = 'TWIST_REVEAL';
      this.doppelStageSinceMs = nowMs;
      return {
        ok: true,
        correct: true,
        grantedFloor2Key: true,
        sound: 'pickup_keys',
        message: '🔑 ĐÃ NHẬN CHÌA KHÓA LÊN TẦNG 3! Khoan... sao CẢ HAI NGƯỜI đều đang nhìn bạn CƯỜI?!',
      };
    }

    this.doppelWrongGuesses += 1;
    return {
      ok: true,
      correct: false,
      restartFromStart: true,
      sound: 'jumpscare_2',
      message:
        'CHỌN SAI RỒI!! Con ma bật cười lao thẳng tới — bạn bị kéo ngược về Sảnh Tầng 1 chơi lại từ đầu!',
    };
  }

  public currentObjective(
    hasFlashlight: boolean,
    hasStairKey: boolean,
    hasCompass: boolean,
    floor: HorrorFloor,
    opts?: {
      hasFloor2Key?: boolean;
      hasTalisman?: boolean;
      sealDescentActive?: boolean;
      roofChaseStarted?: boolean;
      roofDoorBolted?: boolean;
    },
  ): string {
    if (opts?.sealDescentActive) {
      if (floor > 2) {
        return '🔥 QUỶ MẮT ĐỎ CUỒNG NỘ! Quay ngược xuống cầu thang về WC Tầng 2 dán Lá Bùa phong ấn (hoặc nhảy qua nhà hàng xóm)!';
      }
      return '🧧 CHẠY VÀO WC TẦNG 2 — Áp sát gương nứt nhấn [E] dán Lá Bùa phong ấn Quỷ Mắt Đỏ!';
    }
    if (!hasFlashlight) return 'Bật đèn pin [F] và đọc Lệnh Trực Ca Đêm trên bàn trà Tầng 1';
    if (!this.breakerOn) {
      return 'Mục tiêu: Lên Phòng cuối Tầng 3 sửa Server · Trước tiên vào Pantry Tầng 1 bật cầu dao điện & đọc các lá thư bí ẩn';
    }
    if (!this.f1StairUnlocked) {
      if (!hasStairKey) {
        return 'Đọc email, nhặt pin & lục tìm Chìa khóa cầu thang Tầng 1 (cẩn thận góc tường & gương!)';
      }
      return 'Mở cửa cầu thang Tầng 1 để lên Tầng 2';
    }
    if (!this.f2StairUnlocked) {
      if (floor < 2) return 'Lên cầu thang Tầng 2 — kiểm tra xem ai đang tăng ca trong Phòng học Tầng 2';
      if (opts?.hasFloor2Key || this.hasFloor2Key) {
        return '🔑 Đã có Chìa khóa Tầng 3! Mau ra mở cửa sắt cầu thang lên Tầng 3!';
      }
      if (this.doppelStage === 'OBSERVING_ONE') {
        return 'Tầng 2: Vào Phòng học Tầng 2 — hình như anh Hoàng Tuấn vẫn đang ngồi bấm máy tính tăng ca?';
      }
      if (this.doppelStage === 'CUTSCENE') {
        return '🎬 Khoan đã... một anh Hoàng Tuấn nữa vừa bước vào Phòng học ngồi ngay bàn kế bên?!';
      }
      if (this.doppelStage === 'INVESTIGATING') {
        return '👁️ Cả hai anh Hoàng Tuấn đều đang ngồi bấm máy tính · Soi đèn pin kiểm tra bóng đổ, lắng nghe tiếng lạ & quan sát biểu hiện nhỏ — nhấn [E] hỏi chuyện & chỉ mặt KẺ GIẢ MẠO!';
      }
      return 'Mở cửa cầu thang Tầng 2 bằng Chìa khóa lên Tầng 3!';
    }
    if (!this.rooftopUnlocked) {
      if (floor < 3) {
        return 'Lên Tầng 3 — nhặt La bàn đồng, sửa Server Phòng cuối & ngắt 3 Máy chủ bị ám (hoặc giải khóa số 4 chữ số!)';
      }
      const compassHint = hasCompass ? '' : 'Nhặt La bàn đồng cạnh cầu thang · ';
      const talismanHint = opts?.hasTalisman
        ? ' · Đã có Lá Bùa Cổ!'
        : ' · Gợi ý: Tìm Lá Bùa Cổ giấu ở Kho mở sau Tầng 3';
      return `Tầng 3: ${compassHint}Trốn & chốt cửa [Q] khi La bàn báo 5s · Ngắt ${this.cursedServersDown.size}/${HORROR_CONFIG.floor3.cursedServersTotal} Máy chủ bị ám${talismanHint}`;
    }
    if (floor < 4) {
      return opts?.hasTalisman
        ? 'Cửa Sân Thượng đã mở — Cầm Lá Bùa lên Sân Thượng để bắt sóng nhận cuộc gọi từ Chú Ba Thầy Bùa!'
        : 'Cửa Sân Thượng đã mở — Lên Sân Thượng đóng cửa Inox rồi nhảy qua Nhà Hàng Xóm cầu cứu (hoặc tìm Lá Bùa ở Kho sau Tầng 3)!';
    }
    if (opts?.roofChaseStarted) {
      return '🔴 CỬA INOX SÂN THƯỢNG ĐÃ BỊ TÔNG TUNG! Chạy sang lan can trái nhấn [E] nhảy qua Nhà Hàng Xóm ngay!';
    }
    if (opts?.roofDoorBolted) {
      return '🚪 Quỷ Mắt Đỏ đang đập cửa Inox rầm rầm! Chạy sang lan can trái nhấn [E] nhảy qua Nhà Hàng Xóm cầu cứu!';
    }
    return '🚪 ĐÓNG & CHỐT CỬA INOX SÂN THƯỢNG NGAY [Q / E] — rồi chạy sang lan can trái nhảy qua Nhà Hàng Xóm!';
  }

  public interact(params: {
    floor: HorrorFloor;
    playerX: number;
    playerZ: number;
    targetId: string;
    requestId: string;
    displayName: string;
    hasStairKey: boolean;
    hasFloor2Key?: boolean;
    hasFlashlight: boolean;
    hasCompass?: boolean;
    hasTalisman?: boolean;
    sealDescentActive?: boolean;
    isCoop?: boolean;
    nowMs: number;
  }): InteractOutcome {
    const {
      floor,
      playerX,
      playerZ,
      targetId,
      requestId,
      displayName,
      hasStairKey,
      hasFloor2Key,
      hasFlashlight,
      hasCompass,
      hasTalisman,
      sealDescentActive,
      isCoop,
    } = params;
    if (!requestId || requestId.length > 80) {
      return { ok: false, message: 'Mã tương tác không hợp lệ.' };
    }
    if (this.usedRequestIds.has(requestId)) {
      return { ok: false, message: 'Yêu cầu đã được xử lý.' };
    }
    this.usedRequestIds.add(requestId);
    if (this.usedRequestIds.size > 400) {
      const first = this.usedRequestIds.values().next().value;
      if (first) this.usedRequestIds.delete(first);
    }

    const maxDist = HORROR_CONFIG.player.interactRange;

    // 1. Check doors first
    const door = getHorrorDoor(targetId);
    if (door) {
      if (door.floor !== floor) return { ok: false, message: 'Cửa ở tầng khác.' };
      const dist = Math.hypot(playerX - door.x, playerZ - door.z);
      if (dist > maxDist + 0.5) return { ok: false, message: 'Hãy đứng gần cửa hơn.' };

      const st = this.doorStates.get(door.id)!;
      if (door.lockKind === 'permanent') {
        return {
          ok: false,
          sound: 'door_locked',
          message: 'Cửa chính đã bị khóa trái từ bên ngoài. Phải tìm lối thoát lên Sân Thượng!',
        };
      }
      if (door.lockKind === 'stair_key' && st.locked) {
        if (!hasStairKey) {
          return {
            ok: false,
            sound: 'door_locked',
            message: 'Cửa cầu thang đã khóa. Cần tìm Chìa khóa cầu thang ở Tầng 1.',
          };
        }
        st.locked = false;
        st.open = true;
        this.f1StairUnlocked = true;
        return {
          ok: true,
          sound: 'door_unlock',
          message: 'Đã mở khóa cửa cầu thang lên Tầng 2!',
          progressStep: 'f1_stair_unlocked',
          doorChanged: { ...st },
          noise: { floor, x: door.x, z: door.z, radius: HORROR_CONFIG.noise.doorRadius, kind: 'door' },
        };
      }
      if (door.lockKind === 'floor2_key' && st.locked) {
        if (!hasFloor2Key && !this.hasFloor2Key) {
          return {
            ok: false,
            sound: 'door_locked',
            message:
              'Cửa cầu thang lên Tầng 3 đã khóa. Hãy vào Phòng học Tầng 2 phân biệt kẻ giả mạo để nhận Chìa khóa Tầng 3!',
          };
        }
        st.locked = false;
        st.open = true;
        this.f2StairUnlocked = true;
        return {
          ok: true,
          sound: 'door_unlock',
          message: '🔓 Đã mở khóa cửa cầu thang lên Tầng 3 — Chuẩn bị nhặt La bàn đồng trên Tầng 3!',
          doorChanged: { ...st },
          noise: { floor, x: door.x, z: door.z, radius: HORROR_CONFIG.noise.doorRadius, kind: 'door' },
        };
      }
      if ((door.lockKind === 'floor2_keypad' || door.lockKind === 'rooftop_keypad') && st.locked) {
        return {
          ok: true,
          openKeypad: true,
          sound: 'door_locked',
          message: 'Cửa bị khóa bằng mật khẩu 4 chữ số.',
        };
      }
      if (door.lockKind === 'rooftop_breakers' && st.locked) {
        return {
          ok: false,
          sound: 'door_locked',
          message: `Cửa Sân Thượng khóa nguồn điện! Cần ngắt đủ ${this.cursedServersDown.size}/${HORROR_CONFIG.floor3.cursedServersTotal} Máy chủ bị ám trên Tầng 3.`,
        };
      }

      // Standard unlocked interior door: toggle open/closed (closing Rooftop Inox Door auto-bolts in panic!)
      if (!st.open && st.bolted) {
        st.bolted = false;
        st.poundingUntilMs = 0;
        st.open = true;
      } else {
        st.open = !st.open;
        if (st.open) {
          st.bolted = false;
          st.poundingUntilMs = 0;
        } else if (door.id === 'door_f4_rooftop_inox') {
          st.bolted = true;
        }
      }
      return {
        ok: true,
        sound: st.open ? 'door_open' : st.bolted ? 'door_bolt' : 'door_close',
        message: st.open
          ? `Đã mở ${door.label}`
          : st.bolted
            ? `🔒 Đã đóng & CHỐT KHÓA ${door.label}! Chạy sang lan can trái nhảy qua Nhà Hàng Xóm ngay!`
            : door.boltable
              ? `Đã đóng ${door.label} · Bấm [Q] để chốt khóa chặn Quỷ Mắt Đỏ!`
              : `Đã đóng ${door.label}`,
        doorChanged: { ...st },
        noise: { floor, x: door.x, z: door.z, radius: HORROR_CONFIG.noise.doorRadius, kind: 'door' },
      };
    }

    // 2. Check interactable props / clues / stashes / compass / cursed servers / keypad / escape ladder
    const item = getHorrorInteractable(targetId);
    if (!item) return { ok: false, message: 'Không tìm thấy vật thể.' };
    if (item.floor !== floor) return { ok: false, message: 'Vật thể ở tầng khác.' };

    const dist = Math.min(
      Math.hypot(playerX - item.x, playerZ - item.z),
      Math.hypot(playerX - item.standX, playerZ - item.standZ),
    );
    if (dist > maxDist) {
      return { ok: false, message: 'Bạn đứng quá xa để tương tác.' };
    }

    switch (item.kind) {
      case 'flashlight': {
        if (hasFlashlight || (!isCoop && this.collectedIds.has(item.id))) {
          return { ok: false, message: 'Bạn đã có đèn pin rồi.' };
        }
        if (!isCoop) {
          this.collectedIds.add(item.id);
        }
        return {
          ok: true,
          pickupKind: 'flashlight',
          sound: 'switch_click',
          message: 'Đã nhặt Đèn pin trực đêm! Bấm [F] để bật/tắt.',
        };
      }

      case 'compass': {
        if (hasCompass) {
          return {
            ok: true,
            sound: 'switch_click',
            message:
              'La bàn đồng đang hiển thị trên tay bạn — khi kim báo phòng Quỷ sắp hiện (5s), chạy sang phòng khác và chốt cửa [Q]!',
          };
        }
        return {
          ok: true,
          pickupKind: 'compass',
          sound: 'pickup_keys',
          message:
            '🧭 Đã cầm La bàn đồng định vị Quỷ Mắt Đỏ! Kim chỉ phòng nào sắp có Quỷ sau 5s — chạy qua phòng khác & chốt cửa [Q]!',
        };
      }

      case 'cursed_server': {
        if (this.cursedServersDown.has(item.id)) {
          return { ok: false, message: `${item.label} đã được xử lý xong.` };
        }
        this.cursedServersDown.add(item.id);
        const isMainLastRoomServer = item.id === 'cursed_server_exec';
        if (isMainLastRoomServer) {
          this.serverRepaired = true;
        }
        const count = this.cursedServersDown.size;
        const total = HORROR_CONFIG.floor3.cursedServersTotal;
        const mainServerEntry: HorrorNotebookEntry | undefined = isMainLastRoomServer
          ? {
              id: 'log_f3_main_server_truth',
              title: 'Nhật Ký Server Chính (Phòng Cuối Tầng 3) — Bí Mật VietProDev',
              category: 'email',
              body: `=== BÁO CÁO PHỤC HỒI SERVER PHÒNG CUỐI · 02:31 ===\nNgười sửa: ${displayName}\n\n[CẢNH BÁO HỆ THỐNG]: Lỗi sập server không phải do phần mềm! Dòng điện cao thế của phòng này chạy thẳng qua hộp kỹ thuật sau GƯƠNG WC TẦNG 2 — nơi lá bùa cổ năm 2019 bị đập bỏ.\n\n[TIN NHẮN LẠ GHI ĐÈ LOG]: "MÀY SỬA XONG RỒI À? ĐÊM NAY KHÔNG AI RA KHỎI ĐÂY ĐƯỢC ĐÂU..."\n\nGợi ý: Kiểm tra Kho mở sau Tầng 3 xem Lá Bùa Cổ có còn giấu ở đó không, hoặc ngắt đủ 3 máy chủ lên Sân Thượng nhảy qua nhà hàng xóm!`,
            }
          : undefined;

        if (count >= total) {
          this.rooftopUnlocked = true;
          const gate = this.doorStates.get('door_f3_rooftop_gate');
          if (gate) {
            gate.locked = false;
            gate.open = true;
          }
          return {
            ok: true,
            sound: 'door_unlock',
            progressStep: 'rooftop_unlocked',
            doorChanged: gate ? { ...gate } : undefined,
            notebookEntry: mainServerEntry,
            message: isMainLastRoomServer
              ? `⚡ ĐÃ SỬA SERVER PHÒNG CUỐI & NGẮT ĐỦ ${count}/${total} MÁY CHỦ! Nhật ký hé lộ bí mật công ty — Cửa Sân Thượng đã mở!`
              : `⚡ ĐÃ NGẮT ĐỦ ${count}/${total} MÁY CHỦ BỊ ÁM! Cửa sắt lên Sân Thượng đã bật mở — CHẠY LÊN NGAY!`,
            noise: { floor, x: item.x, z: item.z, radius: 26, kind: 'cursed_server' },
          };
        }
        return {
          ok: true,
          sound: 'red_surge',
          progressStep: 'cursed_server_down',
          notebookEntry: mainServerEntry,
          message: isMainLastRoomServer
            ? `🖥️ Đã sửa Server Chính Phòng Cuối (${count}/${total})! Nhật ký hé lộ bí mật WC Tầng 2 — Quỷ Mắt Đỏ đang lao tới!`
            : `⚡ Đã ngắt ${item.label} (${count}/${total})! Còi hú đang hút Quỷ Mắt Đỏ tới — CHỐT CỬA [Q] HOẶC TRỐN NGAY!`,
          noise: { floor, x: item.x, z: item.z, radius: 26, kind: 'cursed_server' },
        };
      }

      case 'letter': {
        const def = HORROR_STORY_LETTERS.find((l) => l.id === item.id);
        if (!def) return { ok: false, message: 'Lá thư đã mờ không đọc được.' };
        this.lettersFoundIds.add(def.id);
        this.collectedIds.add(item.id);
        return {
          ok: true,
          sound: def.byDemon ? 'breath_eerie' : 'switch_click',
          message: def.byDemon
            ? `🩸 Đọc lời nhắn rùng rợn của Quỷ Mắt Đỏ (${this.lettersFoundIds.size}/${HORROR_STORY_LETTERS.length}) — đã lưu Sổ tay [Tab]!`
            : `📜 Đã đọc "${def.title}" (${this.lettersFoundIds.size}/${HORROR_STORY_LETTERS.length}) — đã lưu Sổ tay [Tab].`,
          notebookEntry: {
            id: def.id,
            title: `${def.byDemon ? '🩸 ' : '📜 '}${def.title}`,
            category: 'note',
            body: `Người viết: ${def.author}\n\n${def.body}`,
          },
        };
      }

      case 'talisman': {
        if (hasTalisman || this.collectedIds.has(item.id)) {
          return { ok: false, message: 'Bạn đã cầm Lá Bùa Cổ Trấn Quỷ trong ô vật phẩm rồi.' };
        }
        this.collectedIds.add(item.id);
        return {
          ok: true,
          pickupKind: 'talisman',
          sound: 'pickup_keys',
          message:
            '🧧 Đã nhặt LÁ BÙA CỔ TRẤN QUỶ! Hãy mang lên Sân Thượng để bắt sóng điện thoại — Chú Ba (Thầy Bùa) sẽ gọi chỉ cách phong ấn!',
          notebookEntry: {
            id: 'note_talisman_found',
            title: '🧧 Vật phẩm bí mật: Lá Bùa Cổ Trấn Quỷ',
            category: 'clue',
            body: 'Lá bùa giấy vàng cổ viết bằng chu sa đỏ còn ấm nóng trong tay. Mang lá bùa này lên Sân Thượng (Tầng 4) để có sóng di động gọi/nhận cuộc gọi từ Chú Ba Thầy Bùa — mở ra Kết Thúc Thật: quay ngược xuống WC Tầng 2 phong ấn Quỷ Mắt Đỏ!',
          },
        };
      }

      case 'wc2_seal_altar': {
        if (this.demonSealed) {
          return { ok: false, message: 'Nghi lễ tại WC Tầng 2 đã hoàn tất!' };
        }
        if (this.sealingClimaxActive) {
          return { ok: false, message: 'Hãy đưa ra lựa chọn cuối cùng trước tấm gương WC Tầng 2...' };
        }
        if (sealDescentActive && hasTalisman) {
          this.sealingClimaxActive = true;
          return {
            ok: true,
            progressStep: 'sealing_climax_start',
            sound: 'seal_ritual',
            message: 'Một bàn tay lạnh buốt đột ngột vươn ra từ tấm gương nứt, túm chặt lấy cổ tay bạn...',
          };
        }
        if (hasTalisman) {
          return {
            ok: false,
            sound: 'breath_eerie',
            message:
              'Bạn đã có Lá Bùa nhưng chưa biết khẩu quyết! Hãy lên Sân Thượng bắt sóng để Chú Ba Thầy Bùa gọi hướng dẫn trước!',
          };
        }
        return {
          ok: true,
          sound: 'breath_eerie',
          message:
            'Gương WC Tầng 2 nứt thành hình đôi mắt đỏ — phía sau có vết keo vàng như từng dán một lá bùa cổ đã bị xé mất...',
        };
      }

      case 'breaker': {
        if (this.breakerOn) return { ok: false, message: 'Cầu dao điện Tầng 1 đã được bật.' };
        this.breakerOn = true;
        this.phoneRinging = true;
        return {
          ok: true,
          sound: 'switch_click',
          progressStep: 'breaker_on',
          message: 'Cầu dao bật lên! Đèn huỳnh quang sáng lập lòe... Có ánh mắt đỏ vừa lóe lên ngoài sảnh.',
          noise: {
            floor,
            x: item.x,
            z: item.z,
            radius: HORROR_CONFIG.noise.breakerRadius,
            kind: 'breaker',
          },
        };
      }

      case 'phone': {
        if (!this.breakerOn) {
          return { ok: false, sound: 'switch_click', message: 'Điện thoại mất tín hiệu. Có lẽ do mất điện.' };
        }
        this.phoneRinging = false;
        this.phoneAnswered = true;
        return {
          ok: true,
          phoneAnswered: true,
          sound: 'breath_eerie',
          message: 'Đầu dây bên kia chỉ có tiếng gầm khẽ và tiếng đập cửa rầm rầm từ tầng trên...',
          notebookEntry: {
            id: 'note_phone_f1',
            title: 'Cuộc gọi nội bộ 02:14',
            category: 'note',
            body: `Người gọi: [UNKNOWN — EXT 000]. Không có giọng nói, chỉ có tiếng gầm khàn đục và tiếng đập cửa rầm rầm dội xuống từ Tầng 2. Màn hình hiển thị gọi nhỡ cho "${displayName}".`,
          },
        };
      }

      case 'monitor': {
        if (!this.breakerOn) {
          return { ok: false, message: 'Màn hình tắt ngóm. Hãy bật cầu dao điện ở Pantry trước.' };
        }
        const isClueMon = item.id === this.solution.f1ClueMonitorId;
        if (isClueMon) {
          const hint = F1_STASH_HINT_TEXT[this.solution.f1KeyStashId] ?? 'khu Pantry';
          const firstTime = !this.f1EmailRead;
          this.f1EmailRead = true;
          return {
            ok: true,
            sound: 'typing_phantom',
            progressStep: firstTime ? 'f1_email_read' : undefined,
            message: 'Đã đọc email khẩn SEV-1 — đã lưu manh mối chìa khóa vào Sổ tay [Tab].',
            notebookEntry: {
              id: 'email_f1_key_clue',
              title: `Email nội bộ: [SEV-1] ${this.solution.incidentTitle}`,
              category: 'email',
              body: `Từ: Nguyệt Quế <que@vietprodev.vn>\nĐến: Toàn đội trực ca đêm\nLúc: 01:48\n\nAnh Hải ơi, cửa chính tự khóa rồi! Em giấu tạm CHÌA KHÓA CẦU THANG LÊN TẦNG 2 ở ${hint}. Dưới Tầng 1 nó chỉ rình ló đầu dọa thôi, nhưng lên Tầng 2 nhớ nhìn chiếc LA BÀN ĐỒNG trên bàn — thấy báo phòng nào là chạy qua phòng khác CHỐT KHÓA CỬA [Q] ngay!`,
            },
          };
        }
        return {
          ok: true,
          sound: 'typing_phantom',
          message: 'Đã xem email trên màn hình — không thấy nhắc tới chìa khóa.',
          notebookEntry: {
            id: `email_lore_${item.id}`,
            title: 'Email nháp chưa gửi — 02:03',
            category: 'email',
            body: `Từ: Hoàng Tuấn <tuan@vietprodev.vn>\n\nĐừng nhìn lâu vào gương hay khung ảnh trên tường... Mình vừa thấy một cặp mắt đỏ ló ra ngoài cửa Pantry rồi biến mất. Nếu cậu đọc được dòng này (${displayName}), kiểm tra các màn hình khác để tìm chìa lên Tầng 2.`,
          },
        };
      }

      case 'stash': {
        if (this.searchedStashIds.has(item.id)) {
          return { ok: false, message: `Bạn đã lục ${item.label} rồi — không còn gì nữa.` };
        }
        this.searchedStashIds.add(item.id);
        const reward = this.solution.f1StashContents[item.id] ?? 'empty';
        if (reward === 'stair_key') {
          return {
            ok: true,
            pickupKind: 'stair_key',
            sound: 'pickup_keys',
            message: `Tìm thấy CHÌA KHÓA CẦU THANG TẦNG 2 trong ${item.label}!`,
          };
        }
        if (reward === 'battery') {
          return {
            ok: true,
            pickupKind: 'battery',
            sound: 'pickup_keys',
            message: `Nhặt được 1 Pin dự phòng trong ${item.label}.`,
          };
        }
        if (reward === 'lore_note') {
          return {
            ok: true,
            sound: 'switch_click',
            message: `Tìm thấy một tờ giấy nhớ nhàu nát trong ${item.label}.`,
            notebookEntry: {
              id: `note_stash_${item.id}`,
              title: 'Giấy nhớ vàng bị xé góc',
              category: 'note',
              body: '"Mọi cửa phòng đều có chốt khóa trong [Q]! Trên Tầng 2, hễ La bàn báo Quỷ Mắt Đỏ sắp xuất hiện ở phòng nào sau 5 giây, hãy chạy sang phòng khác, đóng cửa [E] rồi chốt khóa [Q] và đợi hết tiếng đập cửa rầm rầm hãy mở!"',
            },
          };
        }
        return {
          ok: true,
          sound: 'switch_click',
          message: `Lục ${item.label}... chỉ toàn giấy tờ cũ trống rỗng.`,
        };
      }

      case 'battery': {
        if (this.collectedIds.has(item.id)) return { ok: false, message: 'Viên pin này đã được nhặt.' };
        this.collectedIds.add(item.id);
        return {
          ok: true,
          pickupKind: 'battery',
          sound: 'pickup_keys',
          message: 'Đã nhặt Pin dự phòng (+65% pin khi thay).',
        };
      }

      case 'badge': {
        if (this.collectedIds.has(item.id)) return { ok: false, message: 'Bạn đã nhặt thẻ nhân viên này.' };
        this.collectedIds.add(item.id);
        const emp = HORROR_EMPLOYEES.find((e) => e.id === item.employeeId) ?? HORROR_EMPLOYEES[0]!;
        return {
          ok: true,
          sound: 'pickup_keys',
          message: `Nhặt thẻ nhân viên của ${emp.name} (${emp.role}) — đã lưu Sổ tay [Tab].`,
          notebookEntry: {
            id: `badge_${emp.id}`,
            title: `Thẻ Nhân Viên: ${emp.name} (${emp.badgeCode})`,
            category: 'badge',
            body: `${emp.role}\n\n${emp.lastSeenNote}`,
          },
        };
      }

      case 'clue_clock': {
        return {
          ok: true,
          sound: 'switch_click',
          message: `Đồng hồ treo tường Tầng 2 chết đứng ở đúng ${this.solution.clockHour}:00 — đã ghi Sổ tay.`,
          notebookEntry: {
            id: 'clue_clock',
            title: 'Manh mối [Giờ] — Đồng hồ Phòng học Tầng 2',
            category: 'clue',
            body: `Kim đồng hồ ngừng chạy hẳn, kim giờ chỉ thẳng vào số ${this.solution.clockHour} (0${this.solution.clockHour}:00).\n→ Chữ số [Giờ] = ${this.solution.clockHour}`,
            meta: { clockHour: this.solution.clockHour, digit: this.solution.clockHour },
          },
        };
      }

      case 'clue_calendar': {
        const ones = this.solution.calendarDay % 10;
        return {
          ok: true,
          sound: 'switch_click',
          message: `Lịch bàn Phòng học Tầng 2 khoanh đỏ ngày ${this.solution.calendarDay} — đã ghi Sổ tay.`,
          notebookEntry: {
            id: 'clue_calendar',
            title: 'Manh mối [Ngày] — Lịch bàn Phòng học Tầng 2',
            category: 'clue',
            body: `Tờ lịch tháng 12 khoanh đỏ quanh ngày ${this.solution.calendarDay}, kèm dòng chữ "Lấy chữ số hàng đơn vị".\n→ Chữ số [Ngày] = ${ones}`,
            meta: { calendarDay: this.solution.calendarDay, digit: ones },
          },
        };
      }

      case 'clue_order': {
        const orderText = this.solution.codeOrder.map((k) => HORROR_CLUE_LABELS[k]).join(' — ');
        return {
          ok: true,
          sound: 'switch_click',
          message: `Đã đọc tờ giấy thứ tự ghép mã lên Tầng 3: ${orderText}`,
          notebookEntry: {
            id: 'clue_order',
            title: 'Thứ tự ghép mã Khóa lên Tầng 3',
            category: 'clue',
            body: `Mảnh giấy dán trên bàn Phòng trống Tầng 2 ghi quy tắc ghép 4 chữ số mở khóa lên Tầng 3 đêm nay:\n\n${orderText}\n\n(Nhập đúng 4 chữ số theo thứ tự này tại khóa số cạnh cầu thang Tầng 2.)`,
            meta: { order: orderText },
          },
        };
      }

      case 'clue_phone_ext': {
        const ext = this.solution.phoneExtension;
        return {
          ok: true,
          sound: 'switch_click',
          message: `Nhãn máy lẻ trên bàn giáo viên Tầng 2 ghi ${ext} (số cuối in đậm ${this.solution.phoneDigit}) — đã ghi Sổ tay.`,
          notebookEntry: {
            id: 'clue_phone_ext',
            title: 'Manh mối [Máy lẻ] — Điện thoại Phòng học Tầng 2',
            category: 'clue',
            body: `Miếng nhãn dán trên điện thoại nội bộ Tầng 2 ghi: EXT-${ext.slice(0, -1)}[${this.solution.phoneDigit}]. Chữ số cuối được tô đậm.\n→ Chữ số [Máy lẻ] = ${this.solution.phoneDigit}`,
            meta: { phoneExtension: ext, digit: this.solution.phoneDigit },
          },
        };
      }

      case 'clue_server_log': {
        const errCode = this.solution.serverErrorCode;
        return {
          ok: true,
          sound: 'typing_phantom',
          message: `Bản in Log lỗi trong Phòng trống Tầng 2 lặp mã ${errCode} — đã ghi Sổ tay.`,
          notebookEntry: {
            id: 'clue_server_log',
            title: 'Manh mối [Rack] — Bản in Log Lỗi Tầng 2',
            category: 'clue',
            body: `=== PRODUCTION INCIDENT: ${this.solution.incidentTitle} ===\nTriệu chứng: ${this.solution.incidentSymptom}\n\n[02:14:01] FATAL ${errCode} — assignee: ${displayName}\n[02:14:02] FATAL ${errCode} — ĐỪNG MỞ CỬA KHI NGHE TIẾNG ĐẬP RẦM RẦM\n\n→ Chữ số cuối [Rack] = ${this.solution.serverDigit}`,
            meta: { serverErrorCode: errCode, digit: this.solution.serverDigit },
          },
        };
      }

      case 'keypad': {
        if (this.rooftopUnlocked) {
          return { ok: false, message: 'Cửa Sân Thượng đã mở khóa rồi!' };
        }
        return {
          ok: true,
          openKeypad: true,
          message: 'Nhập mật khẩu khẩn cấp 4 chữ số (từ 4 manh mối Tầng 3) để mở cửa lên Sân Thượng.',
        };
      }

      case 'neighbor_jump':
      case 'escape_ladder': {
        if (!this.rooftopUnlocked) {
          return {
            ok: false,
            message: 'Chưa thể thoát khi chưa sửa Server & ngắt đủ 3 Máy chủ bị ám ở Tầng 3.',
          };
        }
        return {
          ok: true,
          progressStep: 'neighbor_rescue',
          sound: 'door_unlock',
          message:
            'Bạn lấy đà nhảy qua lan can sang sân thượng nhà hàng xóm — ánh đèn ấm và tiếng người chạy ra ứng cứu!',
        };
      }
    }
  }

  public submitKeypad(params: {
    floor: HorrorFloor;
    playerX: number;
    playerZ: number;
    code: string;
    requestId: string;
    nowMs: number;
  }): KeypadOutcome {
    const { floor, playerX, playerZ, code, requestId, nowMs } = params;
    const keypad = getHorrorInteractable('keypad_floor3_roof')!;
    if (floor !== keypad.floor) {
      return {
        ok: false,
        unlocked: false,
        lockedOut: false,
        lockoutRemainingMs: 0,
        wrongAttempts: this.keypadWrongAttempts,
        message: 'Bạn phải đứng trước khóa số cạnh cầu thang Sân Thượng (Tầng 3).',
      };
    }
    const dist = Math.min(
      Math.hypot(playerX - keypad.x, playerZ - keypad.z),
      Math.hypot(playerX - keypad.standX, playerZ - keypad.standZ),
    );
    if (dist > HORROR_CONFIG.player.interactRange + 0.45) {
      return {
        ok: false,
        unlocked: false,
        lockedOut: false,
        lockoutRemainingMs: 0,
        wrongAttempts: this.keypadWrongAttempts,
        message: 'Hãy đứng gần bảng khóa số hơn.',
      };
    }

    if (this.rooftopUnlocked) {
      return {
        ok: true,
        unlocked: true,
        lockedOut: false,
        lockoutRemainingMs: 0,
        wrongAttempts: this.keypadWrongAttempts,
        message: 'Cửa Sân Thượng đã được mở khóa!',
      };
    }

    if (nowMs < this.keypadLockoutUntilMs) {
      return {
        ok: false,
        unlocked: false,
        lockedOut: true,
        lockoutRemainingMs: Math.max(0, this.keypadLockoutUntilMs - nowMs),
        wrongAttempts: this.keypadWrongAttempts,
        message: 'Khóa số đang tạm khóa chống dò mã!',
      };
    }

    if (this.usedRequestIds.has(requestId)) {
      return {
        ok: false,
        unlocked: false,
        lockedOut: false,
        lockoutRemainingMs: 0,
        wrongAttempts: this.keypadWrongAttempts,
        message: 'Yêu cầu đã được xử lý.',
      };
    }
    this.usedRequestIds.add(requestId);

    const sanitized = code.replace(/\D/g, '').slice(0, 4);
    if (sanitized === this.solution.rooftopCode) {
      this.rooftopUnlocked = true;
      const gate = this.doorStates.get('door_f3_rooftop_gate')!;
      gate.locked = false;
      gate.open = true;
      return {
        ok: true,
        unlocked: true,
        lockedOut: false,
        lockoutRemainingMs: 0,
        wrongAttempts: this.keypadWrongAttempts,
        message: 'MÃ CHÍNH XÁC! Cửa sắt lên Sân Thượng đã bật mở — CHẠY LÊN NGAY!',
        doorChanged: { ...gate },
      };
    }

    this.keypadWrongAttempts += 1;
    let lockedOut = false;
    if (this.keypadWrongAttempts >= HORROR_CONFIG.keypad.maxWrong) {
      this.keypadLockoutUntilMs = nowMs + HORROR_CONFIG.keypad.lockoutMs;
      this.keypadWrongAttempts = 0;
      lockedOut = true;
    }

    return {
      ok: true,
      unlocked: false,
      lockedOut,
      lockoutRemainingMs: lockedOut ? HORROR_CONFIG.keypad.lockoutMs : 0,
      wrongAttempts: this.keypadWrongAttempts,
      message: lockedOut
        ? 'SAI QUÁ 3 LẦN! Còi báo động hú lớn và khóa tạm trong 30 giây — TRỐN VÀ CHỐT CỬA NGAY!'
        : 'MÃ SAI! Tiếng bíp chói tai vừa vang khắp hành lang Tầng 3!',
      noise: {
        floor: keypad.floor,
        x: keypad.x,
        z: keypad.z,
        radius: HORROR_CONFIG.noise.keypadWrongRadius,
        kind: 'keypad_wrong',
      },
    };
  }

  /** Authoritatively resolves the WC 2 climax moral choice (`'seal'` vs `'release'`). */
  public resolveSealChoice(choice: HorrorSealChoice): {
    ok: boolean;
    ending: 'demon_sealed' | 'spirit_freed';
  } {
    if (!this.sealingClimaxActive || this.demonSealed) {
      return { ok: false, ending: 'demon_sealed' };
    }
    this.sealingClimaxActive = false;
    this.demonSealed = true;
    return {
      ok: true,
      ending: choice === 'release' ? 'spirit_freed' : 'demon_sealed',
    };
  }
}
