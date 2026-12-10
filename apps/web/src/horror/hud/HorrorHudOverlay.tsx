import {
  BatteryCharging,
  ChevronLeft,
  ChevronRight,
  Compass,
  Eye,
  Flashlight,
  Footprints,
  KeyRound,
  Lock,
  MessageSquare,
  MousePointerClick,
  PhoneCall,
  Radio,
  ScrollText,
  Smartphone,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  HORROR_CONFIG,
  HORROR_QUICK_CHATS,
  HORROR_STORY_LETTERS,
  type HorrorSnapshot,
} from '@cozy/game-data';
import type { InteractionPrompt } from '../interaction';
import type { HorrorPhoneTab } from './PhoneOverlay';

const FLOOR_NAMES: Record<number, string> = {
  1: 'Tầng 1 · Sảnh SIED & Pantry',
  2: 'Tầng 2 · Quản lý & WC 2',
  3: 'Tầng 3 · Phòng Cuối Server',
  4: 'Sân Thượng · Nhà Hàng Xóm',
};

const FLOOR_SHORT: Record<number, string> = {
  1: 'T1',
  2: 'T2',
  3: 'T3',
  4: 'ST',
};

export function HorrorHudOverlay({
  snapshot,
  prompt,
  toast,
  whisper,
  pointerLocked,
  anyModalOpen,
  spectatingName,
  unreadPhoneCount = 0,
  onRequestLock,
  onSpectateCycle,
  onAckUncleCall,
  onOpenPhone,
}: {
  snapshot: HorrorSnapshot | null;
  prompt: InteractionPrompt | null;
  toast: string | null;
  whisper: string | null;
  pointerLocked: boolean;
  anyModalOpen: boolean;
  spectatingName: string | null;
  unreadPhoneCount?: number;
  onRequestLock: () => void;
  onSpectateCycle: (dir: 1 | -1) => void;
  onAckUncleCall?: () => void;
  onOpenPhone?: (tab?: HorrorPhoneTab) => void;
}) {
  if (!snapshot || snapshot.phase === 'BRIEFING') return null;
  if (snapshot.phase === 'ESCAPED') {
    // During the 3D Neighbor Leap Escape Cinematic (before EscapeSummaryModal opens), keep ONLY the cinematic subtitle!
    if (!whisper || anyModalOpen) return null;
    return (
      <div className="horror-hud" aria-live="polite">
        <div className="horror-whisper">“{whisper}”</div>
      </div>
    );
  }

  const isCoop = Boolean(snapshot.lobby?.isCoop);
  const isHiding = Boolean(snapshot.player.hidingSpotId);
  const isLocker = Boolean(snapshot.player.hidingSpotId?.includes('locker'));
  const isDowned = snapshot.playerState === 'DOWNED';
  const isSpectating = snapshot.playerState === 'CAPTURED';
  const showBattery =
    !isSpectating &&
    snapshot.player.hasFlashlight &&
    (snapshot.player.flashlightOn || snapshot.player.batteryRatio < 0.35);
  const showStamina =
    !isSpectating && !isDowned && (snapshot.player.staminaRatio < 0.97 || snapshot.player.staminaExhausted);
  const inDanger =
    (snapshot.monster.visible &&
      (snapshot.monster.state === 'CHASE' || snapshot.monster.state === 'POUNDING')) ||
    snapshot.progress.redSurgeState === 'ACTIVE' ||
    Boolean(snapshot.progress.sealDescentActive);

  const lettersFound = snapshot.progress.lettersFound ?? 0;
  const lettersTotal = snapshot.progress.lettersTotal ?? HORROR_STORY_LETTERS.length;
  const sealDescentActive = Boolean(snapshot.progress.sealDescentActive);
  const uncleCallActive = Boolean(snapshot.progress.uncleCallActive);
  const batteryPct = Math.round((snapshot.player.batteryRatio ?? 0) * 100);

  const compass = snapshot.compass;
  const doppel = snapshot.doppelganger;
  const isDoppelSms = snapshot.floor === 2 && doppel?.stage === 'SMS_RECEIVED';
  const isDoppelCutscene = snapshot.floor === 2 && doppel?.stage === 'CUTSCENE';
  const isDoppelTwist = snapshot.floor === 2 && doppel?.stage === 'TWIST_REVEAL';
  // Only float the urgent Compass widget during active alerts; calm exploration stays tidy inside the Phone's Radar app!
  const showCompassHud =
    !isSpectating &&
    !anyModalOpen &&
    compass &&
    ((snapshot.floor === 3 &&
      (compass.state === 'WARNING' || compass.state === 'HUNTING' || compass.state === 'POUNDING')) ||
      (snapshot.floor === 4 && snapshot.player.hasCompass && compass.state === 'INTERFERENCE'));

  // Relative compass needle rotation (0 deg = straight ahead of player camera!)
  let needleDeg = 0;
  if (compass) {
    if (compass.state === 'INTERFERENCE') {
      needleDeg = (Date.now() * 0.72) % 360;
    } else if (compass.targetRoomId) {
      const worldAngle = Math.atan2(
        -(compass.targetX - snapshot.player.x),
        -(compass.targetZ - snapshot.player.z),
      );
      needleDeg = ((snapshot.player.yaw - worldAngle) * 180) / Math.PI;
    } else {
      needleDeg = Math.sin(Date.now() * 0.0018) * 32;
    }
  }

  const compassSec = compass ? (compass.countdownMs / 1000).toFixed(1) : '0.0';
  const surgeState = snapshot.floor === 3 ? (snapshot.progress.redSurgeState ?? 'NONE') : 'NONE';
  const surgeSec = ((snapshot.progress.redSurgeRemainingMs ?? 0) / 1000).toFixed(1);
  const cursedDownCount = snapshot.progress.cursedServersDown?.length ?? 0;
  const cursedTotal = snapshot.progress.cursedServersTotal ?? 3;

  let urgentBanner: { tone: 'warn' | 'blood' | 'pound'; text: string } | null = null;
  if (sealDescentActive) {
    urgentBanner = {
      tone: 'blood',
      text:
        snapshot.floor > 2
          ? '🔥 QUỶ MẮT ĐỎ CUỒNG NỘ ĐANG TRUY LÙNG! QUAY NGƯỢC XUỐNG WC TẦNG 2 DÁN LÁ BÙA PHONG ẤN (HOẶC NHẢY QUA NHÀ HÀNG XÓM)!'
          : '🧧 ĐÃ TỚI TẦNG 2 — CHẠY NGAY VÀO WC TẦNG 2 ÁP SÁT GƯƠNG NỨT NHẤN [E] DÁN BÙA PHONG ẤN!',
    };
  } else if (surgeState === 'ACTIVE') {
    urgentBanner = {
      tone: 'blood',
      text: `🩸 ĐÈN ĐỎ MÁU ĐANG QUÉT (${surgeSec}s) — TẮT ĐÈN PIN [F] · CÚI IM LẶNG HOẶC CHỐT CỬA [Q]!`,
    };
  } else if (surgeState === 'WARNING') {
    urgentBanner = {
      tone: 'warn',
      text: `🩸 SẮP QUÉT ĐÈN ĐỎ MÁU (${surgeSec}s) — CHUẨN BỊ TẮT ĐÈN [F] & CHỐT CỬA [Q]!`,
    };
  } else if (snapshot.floor === 3 && compass?.state === 'WARNING') {
    urgentBanner = {
      tone: 'warn',
      text: `🧭 LA BÀN BÁO ĐỘNG: Quỷ Mắt Đỏ sắp hiện ở [${compass.targetRoomLabel ?? 'Phòng Tầng 3'}] sau ${compassSec}s — CHẠY PHÒNG KHÁC & CHỐT CỬA [Q]!`,
    };
  } else if (
    (snapshot.floor === 3 && compass?.state === 'POUNDING') ||
    snapshot.monster.state === 'POUNDING'
  ) {
    urgentBanner = {
      tone: 'pound',
      text: `🚪 QUỶ MẮT ĐỎ ĐANG ĐẬP CỬA RẦM RẦM${compass?.countdownMs ? ` (${compassSec}s)` : ''} — GIỮ CHỐT KHÓA, ĐỪNG MỞ CỬA!`,
    };
  } else if (snapshot.floor === 3 && compass?.state === 'HUNTING') {
    urgentBanner = {
      tone: 'blood',
      text: `🔴 QUỶ MẮT ĐỎ ĐANG LÙNG SỤC TẦNG 3 — CHẠY SANG PHÒNG KHÁC & CHỐT CỬA [Q] NGAY!`,
    };
  } else if (snapshot.floor === 4) {
    const roofPoundMs = snapshot.progress.roofDoorPoundRemainingMs ?? 0;
    const inoxDoor = snapshot.doors.find((d) => d.id === 'door_f4_rooftop_inox');
    if (roofPoundMs > 0) {
      urgentBanner = {
        tone: 'pound',
        text: `🚪 QUỶ MẮT ĐỎ ĐANG ĐẬP CỬA INOX RẦM RẦM (${(roofPoundMs / 1000).toFixed(1)}s) — CHẠY SANG LAN CAN TRÁI NHẢY QUA NHÀ HÀNG XÓM NGAY!`,
      };
    } else if (snapshot.progress.roofChaseStarted) {
      urgentBanner = {
        tone: 'blood',
        text: '🔴 CỬA INOX SÂN THƯỢNG ĐÃ BỊ TÔNG TUNG! CHẠY THẲNG SANG LAN CAN TRÁI NHẢY QUA NHÀ HÀNG XÓM!',
      };
    } else if (inoxDoor?.open) {
      urgentBanner = {
        tone: 'warn',
        text: '🚪 QUỶ MẮT ĐỎ ĐANG LAO LÊN CẦU THANG! ĐÓNG & CHỐT CỬA INOX [Q / E] — RỒI NHẢY QUA NHÀ HÀNG XÓM!',
      };
    }
  }

  // Find active revive progress (either we are rescuing someone, or someone is rescuing us!)
  const revivingMate = snapshot.player.revivingTargetSessionId
    ? snapshot.teammates.find((t) => t.sessionId === snapshot.player.revivingTargetSessionId)
    : null;
  const activeRevivePct = revivingMate
    ? Math.round(revivingMate.reviveProgress * 100)
    : isDowned && snapshot.player.reviveProgress > 0.02
      ? Math.round(snapshot.player.reviveProgress * 100)
      : 0;
  const activeReviveLabel = revivingMate
    ? `Đang cứu ${revivingMate.displayName}... (${activeRevivePct}%)`
    : isDowned && snapshot.player.reviveProgress > 0.02
      ? `Đồng đội đang cứu bạn... (${activeRevivePct}%)`
      : null;

  return (
    <div className="horror-hud" aria-live="polite">
      {isLocker ? <div className="horror-hiding-slats" aria-hidden="true" /> : null}
      {isDowned ? <div className="horror-downed-vignette" aria-hidden="true" /> : null}
      {surgeState === 'ACTIVE' || sealDescentActive || isDoppelTwist ? (
        <div className="horror-surge-vignette" aria-hidden="true" />
      ) : null}

      {/* Floor 2 Doppelgänger Cutscene Cinema Bars & Subtitle */}
      {isDoppelCutscene ? (
        <>
          <div className="horror-cinema-bar horror-cinema-bar--top" aria-hidden="true" />
          <div className="horror-cinema-bar horror-cinema-bar--bottom" aria-hidden="true" />
          <div className="horror-cinema-sub" role="status">
            Tiếng bước chân từ cầu thang vang lên... <strong>Anh Hoàng Tuấn</strong> bước vào Phòng học — đối
            diện <strong>CHÍNH BẢN THÂN MÌNH</strong>!
          </div>
        </>
      ) : null}

      {/* Floor 2 Doppelgänger Incoming SMS Push Notification (opens straight into Phone Inbox!) */}
      {isDoppelSms && !anyModalOpen ? (
        <aside className="horror-sms-card" role="status" aria-label="Tin nhắn mới từ Hoàng Tuấn">
          <div className="horror-sms-header">
            <div className="horror-sms-avatar">
              <MessageSquare size={17} aria-hidden="true" />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="horror-sms-sender">
                {HORROR_CONFIG.doppelganger.employeeName} ({HORROR_CONFIG.doppelganger.employeeRole})
              </div>
              <div className="horror-sms-meta">📱 TIN NHẮN ĐIỆN THOẠI · VỪA XONG</div>
            </div>
            {onOpenPhone ? (
              <button type="button" className="horror-phone-push-btn" onClick={() => onOpenPhone('messages')}>
                Mở ĐT [P]
              </button>
            ) : null}
          </div>
          <div className="horror-sms-body">“{HORROR_CONFIG.doppelganger.smsText}”</div>
          <div className="horror-sms-chill">
            Khoan đã... anh ấy nói đang đi từ Tầng 1 lên, vậy người đang ngồi tăng ca trước mặt là AI?!
          </div>
        </aside>
      ) : null}

      {/* Floor 2 Doppelgänger Double-Ghost Plot Twist Banner */}
      {isDoppelTwist ? (
        <div className="horror-twist-banner" role="alert">
          <div className="horror-twist-eyebrow">🔑 ĐÃ NHẬN CHÌA KHÓA LÊN TẦNG 3 · CẢ HAI ĐỀU LÀ GIẢ!!</div>
          <div className="horror-twist-quote">
            {(doppel?.stageElapsedMs ?? 0) < 950
              ? 'Khoan... sao cả hai anh Hoàng Tuấn đều đang từ từ ngoái cổ CƯỜI nhìn bạn?!'
              : `“${HORROR_CONFIG.doppelganger.twistLine}”`}
          </div>
        </div>
      ) : null}

      <div className="horror-hud-top">
        <div className="horror-floor-pill">
          <span className={`horror-floor-dot ${inDanger ? 'horror-floor-dot--danger' : ''}`} />
          <span>{FLOOR_NAMES[snapshot.floor] ?? `Tầng ${snapshot.floor}`}</span>
          {isCoop ? (
            <span style={{ color: '#7dd3fc', fontWeight: 700 }}>· Co-op {snapshot.lobby.playerCount}P</span>
          ) : null}
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#fde68a' }}>
            <ScrollText size={13} aria-hidden="true" /> Lá thư: {lettersFound}/{lettersTotal}
          </span>
          {snapshot.floor === 3 && !snapshot.progress.rooftopUnlocked ? (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                color: '#f87171',
                fontWeight: 700,
              }}
            >
              <Zap size={13} aria-hidden="true" /> Server bị ám: {cursedDownCount}/{cursedTotal}
            </span>
          ) : null}
        </div>

        <div className="horror-objective">{snapshot.progress.objectiveVi}</div>
      </div>

      {/* Urgent Brass Compass 5s Warning / Door Pounding / Floor 3 Blood-Red Surge / Enraged Seal Descent Banner */}
      {urgentBanner ? (
        <div className={`horror-alert-banner horror-alert-banner--${urgentBanner.tone}`} role="alert">
          {urgentBanner.text}
        </div>
      ) : null}

      {/* Uncle Ba Exorcist Live Incoming Call Overlay (Synced with Phone — non-blocking so player can sprint!) */}
      {uncleCallActive && !anyModalOpen ? (
        <aside className="horror-uncle-call" role="status" aria-label="Cuộc gọi từ Chú Ba Thầy Bùa">
          <div className="horror-uncle-header">
            <div className="horror-uncle-avatar">
              <PhoneCall size={18} aria-hidden="true" />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="horror-uncle-name">Chú Ba — Thầy Bùa</div>
              <div className="horror-uncle-sub">● ĐANG GỌI ĐẾN ĐIỆN THOẠI · SÓNG SÂN THƯỢNG</div>
            </div>
          </div>
          <div className="horror-uncle-body">
            “Alô cháu à! Chú Ba đây! <strong>Lá Bùa Cổ</strong> cháu cầm vừa phát khí rồi — ấn phong cũ ở{' '}
            <strong>NHÀ VỆ SINH TẦNG 2</strong> đã vỡ! Nếu muốn thoát thân ngay thì{' '}
            <strong>nhảy sang nhà hàng xóm</strong>; còn muốn trừ tà vĩnh viễn hãy{' '}
            <strong>quay ngược xuống WC Tầng 2</strong> dán bùa vào gương! Cẩn thận — nó biết cháu mang bùa
            nên đang <strong>CUỒNG NỘ truy lùng gắt gao hơn rất nhiều</strong>!”
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {onOpenPhone ? (
              <button
                type="button"
                className="horror-btn"
                style={{ flex: 1, padding: '7px 10px', fontSize: '0.76rem' }}
                onClick={() => onOpenPhone('messages')}
              >
                📱 Xem trên ĐT [P]
              </button>
            ) : null}
            {onAckUncleCall ? (
              <button
                type="button"
                className="horror-btn horror-btn--cyan"
                style={{ flex: 1, padding: '7px 10px', fontSize: '0.76rem' }}
                onClick={onAckUncleCall}
              >
                Đã rõ · Chạy tiếp!
              </button>
            ) : null}
          </div>
        </aside>
      ) : null}

      {/* Live Handheld Brass Compass Dial Widget (Floor 2 tracking / Floor 3 interference) */}
      {showCompassHud && compass ? (
        <div
          className={`horror-compass-hud ${
            compass.state === 'WARNING' || compass.state === 'POUNDING' || compass.state === 'HUNTING'
              ? 'horror-compass-hud--urgent'
              : compass.state === 'INTERFERENCE'
                ? 'horror-compass-hud--jammed'
                : ''
          }`}
          aria-label="La bàn định vị Quỷ Mắt Đỏ"
        >
          <div className="horror-compass-dial">
            <span className="horror-compass-n">N</span>
            <div
              className="horror-compass-needle"
              style={{ transform: `translate(-50%, -50%) rotate(${needleDeg}deg)` }}
            />
            <div className="horror-compass-center" />
          </div>
          <div className="horror-compass-info">
            <div className="horror-compass-title">
              <Compass size={12} aria-hidden="true" />
              {compass.state === 'INTERFERENCE'
                ? 'NHIỄU TỪ TRƯỜNG'
                : compass.state === 'WARNING'
                  ? `QUỶ HIỆN SAU ${compassSec}s`
                  : compass.state === 'POUNDING'
                    ? `ĐANG ĐẬP CỬA (${compassSec}s)`
                    : compass.state === 'HUNTING'
                      ? 'QUỶ ĐANG LÙNG SỤC!'
                      : 'LA BÀN ĐỒNG'}
            </div>
            <div className="horror-compass-sub">
              {compass.state === 'INTERFERENCE'
                ? snapshot.monster.enraged || sealDescentActive
                  ? 'Quỷ Cuồng Nộ — Truy lùng trực tiếp!'
                  : 'Kim quay loạn trên Sân Thượng'
                : compass.targetRoomLabel
                  ? `Phòng: ${compass.targetRoomLabel}`
                  : 'Đang quét Tầng 3 · Yên ắng'}
            </div>
          </div>
        </div>
      ) : null}

      {/* Co-op Squad Roster Strip */}
      {isCoop && snapshot.teammates.length > 0 ? (
        <div className="horror-hud-squad" aria-label="Trạng thái đồng đội">
          {snapshot.teammates.map((m) => {
            const downedSec = m.playerState === 'DOWNED' ? Math.ceil(m.downedRemainingMs / 1000) : null;
            const statusText =
              m.playerState === 'DOWNED'
                ? `🆘 ${downedSec}s`
                : m.playerState === 'CAPTURED'
                  ? '👁️ Quan sát'
                  : m.escaped
                    ? '✓ Thoát'
                    : m.hidingSpotId
                      ? 'Trốn'
                      : (FLOOR_SHORT[m.floor] ?? `T${m.floor}`);
            return (
              <div
                key={m.sessionId}
                className={`horror-hud-mate ${m.playerState === 'DOWNED' ? 'horror-hud-mate--downed' : ''}`}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <span className="horror-squad-dot" style={{ background: m.colorHex }} />
                  <span
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      maxWidth: 118,
                    }}
                  >
                    {m.displayName}
                  </span>
                </span>
                <span style={{ fontFamily: 'ui-monospace, monospace', fontWeight: 700, fontSize: '0.72rem' }}>
                  {statusText}
                </span>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Co-op Quick Radio Callout Feed */}
      {snapshot.pings && snapshot.pings.length > 0 ? (
        <div className="horror-radio-feed">
          {snapshot.pings.slice(-3).map((p) => (
            <div key={p.id} className="horror-radio-item" style={{ borderLeftColor: p.colorHex }}>
              <span style={{ fontWeight: 700, color: p.colorHex, marginRight: 6 }}>
                <Radio size={11} style={{ verticalAlign: '-1px', marginRight: 3 }} />
                {p.fromName} ({FLOOR_SHORT[p.floor] ?? `T${p.floor}`}):
              </span>
              <span>{p.text}</span>
            </div>
          ))}
        </div>
      ) : null}

      {toast && !urgentBanner ? <div className="horror-toast">{toast}</div> : null}

      {!anyModalOpen && !isSpectating && !isDoppelCutscene ? (
        <div className="horror-crosshair-wrap">
          <div className={`horror-dot ${prompt ? 'horror-dot--active' : ''}`} />
          {prompt ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
              <div className="horror-prompt-pill">
                <span className="horror-kbd">{prompt.keyHint}</span>
                <span>{prompt.label}</span>
              </div>
              {prompt.secondaryKeyHint && prompt.secondaryLabel ? (
                <div className="horror-prompt-pill horror-prompt-pill--bolt">
                  <span className="horror-kbd horror-kbd--amber">{prompt.secondaryKeyHint}</span>
                  <Lock size={13} aria-hidden="true" />
                  <span>{prompt.secondaryLabel}</span>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {activeReviveLabel ? (
        <div
          className="horror-revive-box"
          role="progressbar"
          aria-valuenow={activeRevivePct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="horror-revive-label">{activeReviveLabel}</div>
          <div className="horror-bar" style={{ height: 7 }}>
            <div
              className="horror-bar-fill horror-bar-fill--stamina"
              style={{ width: `${activeRevivePct}%` }}
            />
          </div>
        </div>
      ) : null}

      {isDowned ? (
        <div className="horror-downed-banner" role="alert">
          🆘 BẠN ĐÃ BỊ HẠ ({Math.ceil(snapshot.player.downedRemainingMs / 1000)}s) — Bò tìm đồng đội hoặc nhấn
          [3] gọi cứu!
        </div>
      ) : null}

      {isSpectating ? (
        <div className="horror-spectate-bar">
          <button
            type="button"
            className="horror-btn"
            style={{ padding: '4px 8px' }}
            onClick={() => onSpectateCycle(-1)}
            aria-label="Đồng đội trước"
          >
            <ChevronLeft size={15} />
          </button>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Eye size={15} color="#38bdf8" />
            <span>
              Đang quan sát: <strong>{spectatingName ?? 'Đồng đội'}</strong> · Tự hồi sinh khi đội mở
              Checkpoint tiếp theo
            </span>
          </span>
          <button
            type="button"
            className="horror-btn"
            style={{ padding: '4px 8px' }}
            onClick={() => onSpectateCycle(1)}
            aria-label="Đồng đội sau"
          >
            <ChevronRight size={15} />
          </button>
        </div>
      ) : null}

      {!pointerLocked &&
      !anyModalOpen &&
      !isSpectating &&
      !isDoppelCutscene &&
      !isDoppelTwist &&
      snapshot.phase !== 'CAUGHT' ? (
        <div className="horror-click-lock">
          <button type="button" className="horror-btn horror-btn--cyan" onClick={onRequestLock}>
            <MousePointerClick size={15} aria-hidden="true" />
            Nhấp vào màn hình để khóa chuột xoay góc nhìn
          </button>
        </div>
      ) : null}

      {whisper ? <div className="horror-whisper">“{whisper}”</div> : null}

      {/* Proper 5-Slot Visual Inventory Hotbar ("Ô Vật Phẩm" — Slot 1 is now the clickable Smartphone + Phone LED!) */}
      {!isSpectating && !isDoppelCutscene && !anyModalOpen ? (
        <div className="horror-inventory-bar" aria-label="Ô vật phẩm đang mang">
          {/* Slot 1: Điện thoại VietProDev (Click or press [P / Tab] to hold up; [F] toggles Phone LED Flashlight!) */}
          <button
            type="button"
            className={`horror-inv-slot horror-inv-slot--clickable ${
              snapshot.player.hasFlashlight
                ? snapshot.player.flashlightOn
                  ? 'horror-inv-slot--active'
                  : 'horror-inv-slot--owned'
                : 'horror-inv-slot--empty'
            }`}
            onClick={() => onOpenPhone?.(unreadPhoneCount > 0 || uncleCallActive ? 'messages' : 'tools')}
            title="Nhấp hoặc nhấn [P / Tab] cầm điện thoại lên · Nhấn [F] bật/tắt đèn pin camera"
          >
            <span className="horror-inv-key">[P]</span>
            <span
              className="horror-inv-count"
              style={{
                color: batteryPct < 20 ? '#f87171' : '#7dd3fc',
                right: unreadPhoneCount > 0 || uncleCallActive ? 13 : 5,
              }}
            >
              {batteryPct}%
            </span>
            {unreadPhoneCount > 0 || uncleCallActive ? (
              <span className="horror-inv-unread-dot" aria-label="Có tin nhắn mới">
                {uncleCallActive ? '📞' : unreadPhoneCount}
              </span>
            ) : null}
            <span className="horror-inv-icon" style={{ gap: 2 }}>
              <Smartphone
                size={19}
                color={snapshot.player.flashlightOn ? '#7dd3fc' : '#cbd5e1'}
                aria-hidden="true"
              />
              {snapshot.player.flashlightOn ? (
                <Flashlight size={12} color="#fde047" aria-hidden="true" />
              ) : null}
            </span>
            <span className="horror-inv-label">Điện thoại</span>
            <div className="horror-inv-mini-bar">
              <div
                className={`horror-inv-mini-fill ${batteryPct < 20 ? 'horror-inv-mini-fill--low' : ''}`}
                style={{ width: `${batteryPct}%` }}
              />
            </div>
          </button>

          {/* Slot 2: Pin dự phòng (Must pick up individually!) */}
          <div
            className={`horror-inv-slot ${
              snapshot.player.spareBatteries > 0 ? 'horror-inv-slot--owned' : 'horror-inv-slot--empty'
            }`}
          >
            <span className="horror-inv-key">[R]</span>
            {snapshot.player.spareBatteries > 0 ? (
              <span className="horror-inv-count">×{snapshot.player.spareBatteries}</span>
            ) : null}
            <span className="horror-inv-icon">
              <BatteryCharging
                size={20}
                color={snapshot.player.spareBatteries > 0 ? '#fde047' : '#475569'}
                aria-hidden="true"
              />
            </span>
            <span className="horror-inv-label">
              {snapshot.player.spareBatteries > 0 ? 'Pin dự phòng' : 'Chưa có pin'}
            </span>
          </div>

          {/* Slot 3: Chìa khóa cầu thang (T1 -> T2, sau đó nâng lên Chìa Tầng 3!) */}
          <div
            className={`horror-inv-slot ${
              snapshot.player.hasFloor2Key || snapshot.player.hasStairKey
                ? 'horror-inv-slot--owned'
                : 'horror-inv-slot--empty'
            }`}
          >
            <span className="horror-inv-key">{snapshot.player.hasFloor2Key ? 'T2' : 'T1'}</span>
            <span className="horror-inv-icon">
              <KeyRound
                size={20}
                color={
                  snapshot.player.hasFloor2Key
                    ? '#38bdf8'
                    : snapshot.player.hasStairKey
                      ? '#fbbf24'
                      : '#475569'
                }
                aria-hidden="true"
              />
            </span>
            <span className="horror-inv-label">
              {snapshot.player.hasFloor2Key
                ? 'Chìa Tầng 3'
                : snapshot.player.hasStairKey
                  ? 'Chìa Tầng 2'
                  : 'Trống'}
            </span>
          </div>

          {/* Slot 4: La bàn đồng (Tầng 3 — click opens Phone Radar!) */}
          <button
            type="button"
            className={`horror-inv-slot horror-inv-slot--clickable ${
              snapshot.player.hasCompass ? 'horror-inv-slot--owned' : 'horror-inv-slot--empty'
            }`}
            onClick={() => onOpenPhone?.('radar')}
            title="Xem cảm biến La bàn trên Điện thoại"
          >
            <span className="horror-inv-key">T3</span>
            <span className="horror-inv-icon">
              <Compass
                size={20}
                color={snapshot.player.hasCompass ? '#fcd34d' : '#475569'}
                aria-hidden="true"
              />
            </span>
            <span className="horror-inv-label">{snapshot.player.hasCompass ? 'La bàn đồng' : 'Trống'}</span>
          </button>

          {/* Slot 5: Lá Bùa Cổ Trấn Quỷ (Secret True Ending item!) */}
          <div
            className={`horror-inv-slot ${
              snapshot.player.hasTalisman ? 'horror-inv-slot--talisman' : 'horror-inv-slot--empty'
            }`}
          >
            <span className="horror-inv-key">BÍ MẬT</span>
            <span className="horror-inv-icon">
              <Sparkles
                size={20}
                color={snapshot.player.hasTalisman ? '#fde047' : '#475569'}
                aria-hidden="true"
              />
            </span>
            <span className="horror-inv-label">{snapshot.player.hasTalisman ? 'Lá Bùa Cổ' : 'Trống'}</span>
          </div>
        </div>
      ) : null}

      {!isDoppelCutscene ? (
        <div className="horror-hud-bottom">
          <div className="horror-gauges">
            {showBattery && !snapshot.player.hasFlashlight ? null : showStamina ? (
              <div className="horror-gauge-row">
                <Footprints size={14} color={snapshot.player.staminaExhausted ? '#ef4444' : '#a3e635'} />
                <div className="horror-bar">
                  <div
                    className={`horror-bar-fill ${snapshot.player.staminaExhausted ? 'horror-bar-fill--low' : 'horror-bar-fill--stamina'}`}
                    style={{ width: `${Math.round(snapshot.player.staminaRatio * 100)}%` }}
                  />
                </div>
              </div>
            ) : null}
          </div>

          <div className="horror-controls-hint">
            {isHiding ? (
              <span>[E] Ra khỏi chỗ trốn</span>
            ) : isSpectating ? (
              <span>[A / D] Đổi góc nhìn đồng đội · [Esc] Menu</span>
            ) : (
              <>
                {isCoop ? (
                  <span>{HORROR_QUICK_CHATS.map((q) => `[${q.key}]${q.icon}`).join(' ')} Bộ đàm</span>
                ) : null}
                <span>[F] Đèn ĐT</span>
                <span>[P / Tab] Điện thoại</span>
                <span>[Q] Chốt cửa</span>
                <span>[C] Cúi</span>
                <span>[Esc] Menu</span>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
