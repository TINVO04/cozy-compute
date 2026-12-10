/**
 * Zero-GC mutable virtual input bus shared between lazy-loaded mobile touch
 * overlays (React) and real-time game loops (13 Phaser 2D scenes, Three.js
 * Tour, Three.js Horror Solo/Co-op, Valorant 3D FPS, LoL MOBA).
 *
 * On Desktop (`data-input-mode="mouse"`), nothing writes here, so every field
 * stays at 0/false with zero CPU or memory overhead.
 */
export interface VirtualInputState {
  /** Normalized 2D/3D movement stick axes in [-1, 1]. */
  moveX: number;
  moveY: number;
  /** Accumulated camera look deltas (radians) since last frame (3D FPS / Tour / Horror / Valorant). */
  lookDx: number;
  lookDy: number;
  /** Held action flags. */
  sprint: boolean;
  crouch: boolean;
  fire: boolean;
  /** True while any virtual touch widget currently owns a finger (suppresses canvas tap-to-move). */
  touchControlActive: boolean;
}

export const virtualInput: VirtualInputState = {
  moveX: 0,
  moveY: 0,
  lookDx: 0,
  lookDy: 0,
  sprint: false,
  crouch: false,
  fire: false,
  touchControlActive: false,
};

export function setVirtualMove(x: number, y: number): void {
  const len = Math.hypot(x, y);
  if (len > 1) {
    virtualInput.moveX = x / len;
    virtualInput.moveY = y / len;
  } else {
    virtualInput.moveX = Math.abs(x) < 0.04 ? 0 : x;
    virtualInput.moveY = Math.abs(y) < 0.04 ? 0 : y;
  }
}

export function addVirtualLookDelta(dxRad: number, dyRad: number): void {
  if (!Number.isFinite(dxRad) || !Number.isFinite(dyRad)) return;
  virtualInput.lookDx += dxRad;
  virtualInput.lookDy += dyRad;
}

export function consumeVirtualLookDelta(): { dx: number; dy: number } {
  const dx = virtualInput.lookDx;
  const dy = virtualInput.lookDy;
  virtualInput.lookDx = 0;
  virtualInput.lookDy = 0;
  return { dx, dy };
}

export function resetVirtualInput(): void {
  virtualInput.moveX = 0;
  virtualInput.moveY = 0;
  virtualInput.lookDx = 0;
  virtualInput.lookDy = 0;
  virtualInput.sprint = false;
  virtualInput.crouch = false;
  virtualInput.fire = false;
  virtualInput.touchControlActive = false;
}
