import {
  BatteryCharging,
  Flashlight,
  Hand,
  Lock,
  Pause,
  Radio,
  ShieldAlert,
  Smartphone,
  UserCheck,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { HORROR_QUICK_CHATS, type HorrorQuickChatKind } from '@cozy/game-data';
import { triggerHaptic, useDevice } from '../../lib/device';
import { addVirtualLookDelta, resetVirtualInput } from '../../lib/virtual-input';
import { VirtualJoystick } from './VirtualJoystick';

export interface FpsTouchControlsProps {
  mode: 'tour' | 'horror';
  /** Active interaction prompt label (if looking at an interactable target). */
  promptLabel?: string | null;
  /** True when the player is near a boltable door or compass alert is urgent. */
  boltUrgent?: boolean;
  /** True when flashlight is currently turned on. */
  flashlightOn?: boolean;
  /** Spare battery count in Horror. */
  spareBatteries?: number;
  /** Unread messages on the Horror smartphone. */
  phoneUnread?: number;
  /** True when currently crouching. */
  crouching?: boolean;
  /** True when in 2-4P Co-op Horror mode. */
  isCoop?: boolean;
  /** True when currently downed / spectating in Co-op. */
  isSpectating?: boolean;
  onInteract?: () => void;
  onBoltDoor?: () => void;
  onToggleFlashlight?: () => void;
  onReloadBattery?: () => void;
  onToggleCrouch?: () => void;
  onTogglePhone?: () => void;
  onToggleMenu?: () => void;
  onQuickChat?: (kind: HorrorQuickChatKind) => void;
  onSpectateCycle?: (dir: 1 | -1) => void;
}

/**
 * Shared multi-touch 3D FPS overlay for VietProDev 3D Tour & 3D Horror (Solo/Co-op).
 * - Left: Analog thumbstick with auto-sprint threshold + Crouch toggle (Horror).
 * - Right half: Pointer-captured drag-to-look surface (works simultaneously with movement & buttons!).
 * - Right action pad: Interact, Bolt Door, Flashlight, Battery, Smartphone/Notebook, Pause, Co-op Radio.
 * - Strictly lazy-loaded and NEVER rendered on Desktop (`touchControlsActive === false`).
 */
export default function FpsTouchControls({
  mode,
  promptLabel,
  boltUrgent = false,
  flashlightOn = false,
  spareBatteries = 0,
  phoneUnread = 0,
  crouching = false,
  isCoop = false,
  isSpectating = false,
  onInteract,
  onBoltDoor,
  onToggleFlashlight,
  onReloadBattery,
  onToggleCrouch,
  onTogglePhone,
  onToggleMenu,
  onQuickChat,
  onSpectateCycle,
}: FpsTouchControlsProps) {
  const touchControlsActive = useDevice((s) => s.touchControlsActive);
  const lookSensitivity = useDevice((s) => s.lookSensitivity);
  const lookPtrRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const [radioOpen, setRadioOpen] = useState(false);

  useEffect(() => {
    return () => {
      resetVirtualInput();
    };
  }, []);

  if (!touchControlsActive) return null;

  return (
    <div className="fps-touch-root" data-testid={`fps-touch-${mode}`}>
      {/* Right-side multi-touch camera look pad */}
      <div
        className="fps-look-surface"
        aria-label="Vuốt màn hình để xoay góc nhìn 3D"
        data-testid="fps-look-surface"
        onPointerDown={(e) => {
          if (lookPtrRef.current) return;
          e.stopPropagation();
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            /* synthetic pointer */
          }
          lookPtrRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          const cur = lookPtrRef.current;
          if (!cur || cur.id !== e.pointerId) return;
          const dx = e.clientX - cur.x;
          const dy = e.clientY - cur.y;
          cur.x = e.clientX;
          cur.y = e.clientY;
          const sens = 0.0048 * lookSensitivity;
          addVirtualLookDelta(dx * sens, dy * sens * 0.85);
        }}
        onPointerUp={(e) => {
          if (lookPtrRef.current?.id === e.pointerId) {
            lookPtrRef.current = null;
          }
        }}
        onPointerCancel={(e) => {
          if (lookPtrRef.current?.id === e.pointerId) {
            lookPtrRef.current = null;
          }
        }}
      />

      {/* Top-right compact utility buttons (Horror only; Tour already renders its own top-right floor drawer button) */}
      {mode === 'horror' ? (
        <div className="fps-top-right-tools">
          {isCoop ? (
            <button
              type="button"
              className={`mobile-touch-btn mobile-touch-btn--round ${radioOpen ? 'mobile-touch-btn--active' : ''}`}
              style={{ width: 42, height: 42 }}
              aria-label="Bộ đàm Co-op"
              onClick={() => {
                triggerHaptic(10);
                setRadioOpen((v) => !v);
              }}
            >
              <Radio size={17} />
            </button>
          ) : null}
          <button
            type="button"
            className="mobile-touch-btn mobile-touch-btn--round"
            style={{ width: 42, height: 42, position: 'relative' }}
            aria-label="Mở Điện thoại và Sổ tay"
            onClick={() => {
              triggerHaptic(12);
              onTogglePhone?.();
            }}
          >
            <Smartphone size={17} />
            {phoneUnread > 0 ? (
              <span
                style={{
                  position: 'absolute',
                  top: -3,
                  right: -3,
                  minWidth: 16,
                  height: 16,
                  borderRadius: 999,
                  background: '#ef4444',
                  color: '#fff',
                  fontSize: '0.62rem',
                  fontWeight: 800,
                  display: 'grid',
                  placeItems: 'center',
                  padding: '0 4px',
                }}
              >
                {phoneUnread}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            className="mobile-touch-btn mobile-touch-btn--round"
            style={{ width: 42, height: 42 }}
            aria-label="Tạm dừng và Cài đặt"
            onClick={() => {
              triggerHaptic(12);
              onToggleMenu?.();
            }}
          >
            <Pause size={17} />
          </button>
        </div>
      ) : null}

      {/* Left Movement Joystick (+ Crouch toggle in Horror) */}
      {!isSpectating ? (
        <div className="fps-left-pad">
          {mode === 'horror' ? (
            <button
              type="button"
              className={`mobile-touch-btn mobile-touch-btn--round ${crouching ? 'mobile-touch-btn--active' : ''}`}
              style={{ width: 46, height: 46 }}
              aria-label={crouching ? 'Đứng dậy' : 'Cúi người'}
              aria-pressed={crouching}
              onClick={() => {
                triggerHaptic(12);
                onToggleCrouch?.();
              }}
            >
              <UserCheck size={17} />
              <span>{crouching ? 'Đứng' : 'Cúi'}</span>
            </button>
          ) : null}
          <VirtualJoystick
            enableSprintThreshold
            size="compact"
            ariaLabel={mode === 'horror' ? 'Di chuyển 3D Ca Đêm' : 'Di chuyển 3D Tham quan'}
          />
        </div>
      ) : null}

      {/* Right Action Cluster for Horror (or Spectator switcher in Co-op) */}
      {mode === 'horror' ? (
        <div className="fps-right-pad">
          {isSpectating ? (
            <div className="fps-btn-row">
              <button
                type="button"
                className="mobile-touch-btn"
                style={{ height: 46, padding: '0 14px', borderRadius: 14 }}
                onClick={() => onSpectateCycle?.(-1)}
              >
                ← Đồng đội trước
              </button>
              <button
                type="button"
                className="mobile-touch-btn"
                style={{ height: 46, padding: '0 14px', borderRadius: 14 }}
                onClick={() => onSpectateCycle?.(1)}
              >
                Đồng đội sau →
              </button>
            </div>
          ) : (
            <>
              {isCoop && radioOpen ? (
                <div
                  className="fps-btn-row"
                  style={{
                    background: 'rgba(15, 23, 42, 0.9)',
                    padding: '6px 8px',
                    borderRadius: 14,
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                  }}
                >
                  {HORROR_QUICK_CHATS.map((qc) => (
                    <button
                      key={qc.kind}
                      type="button"
                      className="mobile-touch-btn"
                      style={{ height: 36, padding: '0 8px', borderRadius: 10, fontSize: '0.68rem' }}
                      onClick={() => {
                        triggerHaptic(12);
                        onQuickChat?.(qc.kind);
                        setRadioOpen(false);
                      }}
                    >
                      {qc.icon} {qc.labelVi}
                    </button>
                  ))}
                </div>
              ) : null}

              <div className="fps-btn-row">
                <button
                  type="button"
                  className={`mobile-touch-btn mobile-touch-btn--round ${flashlightOn ? 'mobile-touch-btn--amber' : ''}`}
                  aria-label="Bật hoặc tắt đèn pin"
                  aria-pressed={flashlightOn}
                  onClick={() => {
                    triggerHaptic(14);
                    onToggleFlashlight?.();
                  }}
                >
                  <Flashlight size={18} />
                  <span>Đèn</span>
                </button>
                <button
                  type="button"
                  className="mobile-touch-btn mobile-touch-btn--round"
                  aria-label="Thay pin dự phòng"
                  disabled={spareBatteries <= 0}
                  onClick={() => {
                    triggerHaptic(14);
                    onReloadBattery?.();
                  }}
                >
                  <BatteryCharging size={18} />
                  <span>Pin ({spareBatteries})</span>
                </button>
              </div>

              <div className="fps-btn-row" style={{ alignItems: 'flex-end' }}>
                <button
                  type="button"
                  className={`mobile-touch-btn mobile-touch-btn--round ${boltUrgent ? 'mobile-touch-btn--danger' : ''}`}
                  style={{ width: 54, height: 54 }}
                  aria-label="Chốt hoặc mở khóa cửa"
                  onClick={() => {
                    triggerHaptic(20);
                    onBoltDoor?.();
                  }}
                >
                  {boltUrgent ? <ShieldAlert size={20} /> : <Lock size={19} />}
                  <span>Chốt cửa</span>
                </button>
                <button
                  type="button"
                  className={`mobile-touch-btn mobile-touch-btn--primary ${promptLabel ? 'is-ready' : ''}`}
                  style={{ minWidth: 72, height: 72 }}
                  aria-label={promptLabel ?? 'Tương tác'}
                  data-testid="horror-touch-interact"
                  onClick={() => {
                    triggerHaptic(18);
                    onInteract?.();
                  }}
                >
                  <Hand size={22} />
                  <span
                    style={{
                      maxWidth: 66,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {promptLabel ? 'Dùng' : 'Tương tác'}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
