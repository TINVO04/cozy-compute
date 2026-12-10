import { useCallback, useEffect, useRef, useState } from 'react';
import { setVirtualMove, virtualInput } from '../../lib/virtual-input';

export interface VirtualJoystickProps {
  /** Maximum stick travel radius in CSS px. */
  maxRadius?: number;
  /** If true, pushing forward past 85% radius engages `virtualInput.sprint` automatically. */
  enableSprintThreshold?: boolean;
  /** Optional external callback instead of (or in addition to) writing the global `virtualInput`. */
  onChange?: (x: number, y: number, sprinting: boolean) => void;
  /** Whether to write directly into the global `virtualInput` bus (default true). */
  writeGlobalBus?: boolean;
  ariaLabel?: string;
  size?: 'normal' | 'compact';
}

/**
 * Multi-touch analog thumbstick powered by Pointer Events + `setPointerCapture`.
 * Uses direct DOM transform updates on the knob ref for locked 60 FPS with zero React
 * re-renders while dragging.
 */
export function VirtualJoystick({
  maxRadius = 40,
  enableSprintThreshold = false,
  onChange,
  writeGlobalBus = true,
  ariaLabel = 'Cần gạt di chuyển cảm ứng',
  size = 'normal',
}: VirtualJoystickProps) {
  const zoneRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const pointerIdRef = useRef<number | null>(null);
  const originRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [active, setActive] = useState(false);
  const [sprinting, setSprinting] = useState(false);

  const applyVector = useCallback(
    (nx: number, ny: number, visualX: number, visualY: number, isSprint: boolean) => {
      if (knobRef.current) {
        knobRef.current.style.transform = `translate3d(${visualX.toFixed(1)}px, ${visualY.toFixed(1)}px, 0)`;
      }
      if (writeGlobalBus) {
        setVirtualMove(nx, ny);
        if (enableSprintThreshold) virtualInput.sprint = isSprint;
      }
      onChange?.(nx, ny, isSprint);
    },
    [enableSprintThreshold, onChange, writeGlobalBus],
  );

  const release = useCallback(() => {
    pointerIdRef.current = null;
    if (writeGlobalBus) virtualInput.touchControlActive = false;
    setActive(false);
    setSprinting(false);
    applyVector(0, 0, 0, 0, false);
  }, [applyVector, writeGlobalBus]);

  useEffect(() => {
    const onBlur = () => {
      if (pointerIdRef.current !== null) release();
    };
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('blur', onBlur);
      if (pointerIdRef.current !== null) {
        if (writeGlobalBus) {
          setVirtualMove(0, 0);
          if (enableSprintThreshold) virtualInput.sprint = false;
          virtualInput.touchControlActive = false;
        }
        onChange?.(0, 0, false);
      }
    };
  }, [enableSprintThreshold, onChange, release, writeGlobalBus]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== null) return;
    e.stopPropagation();
    pointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic pointer in tests */
    }
    const rect = e.currentTarget.getBoundingClientRect();
    originRef.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    if (writeGlobalBus) virtualInput.touchControlActive = true;
    setActive(true);
    updateFromClient(e.clientX, e.clientY);
  };

  const updateFromClient = (clientX: number, clientY: number) => {
    const dx = clientX - originRef.current.x;
    const dy = clientY - originRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxRadius);
    const angle = Math.atan2(dy, dx);
    const vx = dist > 0.5 ? Math.cos(angle) * clamped : 0;
    const vy = dist > 0.5 ? Math.sin(angle) * clamped : 0;
    const norm = clamped / maxRadius;
    const nx = norm < 0.12 ? 0 : vx / maxRadius;
    const ny = norm < 0.12 ? 0 : vy / maxRadius;
    const isSprint = enableSprintThreshold && norm >= 0.85 && ny < -0.35;
    setSprinting((prev) => (prev === isSprint ? prev : isSprint));
    applyVector(nx, ny, vx, vy, isSprint);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateFromClient(e.clientX, e.clientY);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    release();
  };

  const zoneStyle = size === 'compact' ? { width: 120, height: 120 } : undefined;
  const baseStyle = size === 'compact' ? { width: 96, height: 96 } : undefined;

  return (
    <div
      ref={zoneRef}
      className="vjoy-zone"
      style={zoneStyle}
      role="application"
      aria-label={ariaLabel}
      data-testid="virtual-joystick"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={() => {
        if (pointerIdRef.current !== null) release();
      }}
    >
      <div
        className={`vjoy-base ${active ? 'is-active' : ''} ${sprinting ? 'is-sprint' : ''}`}
        style={baseStyle}
      >
        {sprinting ? <span className="vjoy-sprint-pill">CHẠY NHANH</span> : null}
        <div ref={knobRef} className="vjoy-knob" />
      </div>
    </div>
  );
}
