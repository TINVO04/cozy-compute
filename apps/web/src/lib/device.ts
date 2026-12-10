import { create } from 'zustand';
import { localStore, STORAGE_KEYS } from './storage';

export type TouchControlsMode = 'auto' | 'on' | 'off';
export type ViewportTier = 'phone' | 'tablet' | 'desktop';
export type OrientationKind = 'landscape' | 'portrait';

export interface DeviceSnapshot {
  hasTouch: boolean;
  hasCoarsePointer: boolean;
  hasFinePointer: boolean;
  isIOS: boolean;
  isStandalonePwa: boolean;
  width: number;
  height: number;
  orientation: OrientationKind;
  viewportTier: ViewportTier;
  touchMode: TouchControlsMode;
  tapToMove: boolean;
  haptics: boolean;
  lookSensitivity: number;
  /** True when mobile/touch virtual controls should be rendered. Always false on pure Desktop mouse+kb unless user chose 'on'. */
  touchControlsActive: boolean;
  /** True when compact landscape/portrait mobile UI styling should apply (phones & touch tablets). */
  mobileUi: boolean;
  /** Temporary per-session dismissal of the portrait->landscape rotate prompt (for rotation-locked phones). */
  portraitBypassed: boolean;
}

export interface DeviceStore extends DeviceSnapshot {
  setTouchMode: (mode: TouchControlsMode) => void;
  setTapToMove: (enabled: boolean) => void;
  setHaptics: (enabled: boolean) => void;
  setLookSensitivity: (sens: number) => void;
  setPortraitBypassed: (bypassed: boolean) => void;
  refreshCapabilities: () => void;
}

function readStoredTouchMode(): TouchControlsMode {
  const v = localStore.get(STORAGE_KEYS.TOUCH_MODE);
  if (v === 'auto' || v === 'on' || v === 'off') return v;
  return 'auto';
}

function readStoredBool(key: string, fallback: boolean): boolean {
  const v = localStore.get(key);
  if (v === '1' || v === 'true') return true;
  if (v === '0' || v === 'false') return false;
  return fallback;
}

function readStoredSens(): number {
  const raw = Number(localStore.get(STORAGE_KEYS.MOBILE_LOOK_SENS));
  if (Number.isFinite(raw) && raw >= 0.4 && raw <= 2.2) return raw;
  return 1.0;
}

function probeHardware(): Pick<
  DeviceSnapshot,
  | 'hasTouch'
  | 'hasCoarsePointer'
  | 'hasFinePointer'
  | 'isIOS'
  | 'isStandalonePwa'
  | 'width'
  | 'height'
  | 'orientation'
  | 'viewportTier'
> {
  if (typeof window === 'undefined') {
    return {
      hasTouch: false,
      hasCoarsePointer: false,
      hasFinePointer: true,
      isIOS: false,
      isStandalonePwa: false,
      width: 1280,
      height: 720,
      orientation: 'landscape',
      viewportTier: 'desktop',
    };
  }

  const width = window.innerWidth || 1280;
  const height = window.innerHeight || 720;
  const hasCoarsePointer = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  const hasFinePointer = window.matchMedia?.('(pointer: fine)')?.matches ?? true;
  const maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
  const hasTouch = hasCoarsePointer || maxTouchPoints > 0 || 'ontouchstart' in window;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && maxTouchPoints > 1);
  const isStandalonePwa =
    (window.matchMedia?.('(display-mode: standalone)')?.matches ?? false) ||
    (window.matchMedia?.('(display-mode: fullscreen)')?.matches ?? false) ||
    Boolean((navigator as { standalone?: boolean } | undefined)?.standalone);

  const shortSide = Math.min(width, height);
  const longSide = Math.max(width, height);
  const viewportTier: ViewportTier =
    shortSide <= 540 || longSide <= 932 ? 'phone' : hasTouch && shortSide <= 900 ? 'tablet' : 'desktop';
  const orientation: OrientationKind = width >= height ? 'landscape' : 'portrait';

  return {
    hasTouch,
    hasCoarsePointer,
    hasFinePointer,
    isIOS,
    isStandalonePwa,
    width,
    height,
    orientation,
    viewportTier,
  };
}

export function computeTouchControlsActive(
  hw: Pick<DeviceSnapshot, 'hasTouch' | 'hasCoarsePointer' | 'hasFinePointer' | 'viewportTier'>,
  mode: TouchControlsMode,
): boolean {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  if (hw.hasCoarsePointer && !hw.hasFinePointer) return true;
  if (hw.hasTouch && hw.viewportTier !== 'desktop' && !hw.hasFinePointer) return true;
  return false;
}

function syncDomAttributes(state: DeviceSnapshot): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.inputMode = state.touchControlsActive ? 'touch' : 'mouse';
  root.dataset.viewportTier = state.viewportTier;
  root.dataset.orientation = state.orientation;
  root.dataset.mobileUi = state.mobileUi ? '1' : '0';
  root.dataset.mobileLandscape = state.mobileUi && state.orientation === 'landscape' ? '1' : '0';
}

function buildSnapshot(
  touchMode: TouchControlsMode,
  tapToMove: boolean,
  haptics: boolean,
  lookSensitivity: number,
  portraitBypassed: boolean,
): DeviceSnapshot {
  const hw = probeHardware();
  const touchControlsActive = computeTouchControlsActive(hw, touchMode);
  const mobileUi = touchControlsActive && (hw.viewportTier !== 'desktop' || touchMode === 'on');
  return {
    ...hw,
    touchMode,
    tapToMove,
    haptics,
    lookSensitivity,
    touchControlsActive,
    mobileUi,
    portraitBypassed,
  };
}

const initialSnap = buildSnapshot(
  readStoredTouchMode(),
  readStoredBool(STORAGE_KEYS.MOBILE_TAP_TO_MOVE, true),
  readStoredBool(STORAGE_KEYS.MOBILE_HAPTICS, true),
  readStoredSens(),
  false,
);

export const useDevice = create<DeviceStore>((set, get) => ({
  ...initialSnap,
  setTouchMode: (mode) => {
    localStore.set(STORAGE_KEYS.TOUCH_MODE, mode);
    const s = get();
    const next = buildSnapshot(mode, s.tapToMove, s.haptics, s.lookSensitivity, s.portraitBypassed);
    syncDomAttributes(next);
    set(next);
  },
  setTapToMove: (enabled) => {
    localStore.set(STORAGE_KEYS.MOBILE_TAP_TO_MOVE, enabled ? '1' : '0');
    set({ tapToMove: enabled });
  },
  setHaptics: (enabled) => {
    localStore.set(STORAGE_KEYS.MOBILE_HAPTICS, enabled ? '1' : '0');
    set({ haptics: enabled });
  },
  setLookSensitivity: (sens) => {
    const clamped = Math.round(Math.max(0.4, Math.min(2.2, sens)) * 100) / 100;
    localStore.set(STORAGE_KEYS.MOBILE_LOOK_SENS, String(clamped));
    set({ lookSensitivity: clamped });
  },
  setPortraitBypassed: (bypassed) => set({ portraitBypassed: bypassed }),
  refreshCapabilities: () => {
    const s = get();
    const next = buildSnapshot(s.touchMode, s.tapToMove, s.haptics, s.lookSensitivity, s.portraitBypassed);
    syncDomAttributes(next);
    if (
      next.width !== s.width ||
      next.height !== s.height ||
      next.orientation !== s.orientation ||
      next.viewportTier !== s.viewportTier ||
      next.touchControlsActive !== s.touchControlsActive ||
      next.mobileUi !== s.mobileUi ||
      next.hasCoarsePointer !== s.hasCoarsePointer ||
      next.hasFinePointer !== s.hasFinePointer
    ) {
      set(next);
    }
  },
}));

let runtimeInitialized = false;

/**
 * Bootstraps responsive device capability syncing and visualViewport keyboard offset
 * (`--vkb-offset`) once at app startup. Completely passive on Desktop.
 */
export function initDeviceRuntime(): void {
  if (runtimeInitialized || typeof window === 'undefined') return;
  runtimeInitialized = true;

  syncDomAttributes(useDevice.getState());

  const onResize = () => useDevice.getState().refreshCapabilities();
  window.addEventListener('resize', onResize, { passive: true });
  window.addEventListener('orientationchange', onResize, { passive: true });

  const coarseMq = window.matchMedia?.('(pointer: coarse)');
  const fineMq = window.matchMedia?.('(pointer: fine)');
  coarseMq?.addEventListener?.('change', onResize);
  fineMq?.addEventListener?.('change', onResize);

  const syncVisualViewport = () => {
    const vv = window.visualViewport;
    if (!vv) return;
    const kbHeight = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    document.documentElement.style.setProperty('--vkb-offset', `${kbHeight}px`);
  };
  window.visualViewport?.addEventListener('resize', syncVisualViewport, { passive: true });
  window.visualViewport?.addEventListener('scroll', syncVisualViewport, { passive: true });
  syncVisualViewport();
}

// Auto-bootstrap when imported in browser (including standalone E2E fixtures)
if (typeof window !== 'undefined') {
  initDeviceRuntime();
}

/** Gentle vibration feedback on supported Android devices; strictly no-op on Desktop or when muted. */
export function triggerHaptic(pattern: number | number[] = 18): void {
  const s = useDevice.getState();
  if (!s.touchControlsActive || !s.haptics) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Vibration API unavailable or blocked
  }
}

/** Best-effort fullscreen + landscape orientation lock (Android Chrome / PWA; safely no-ops on iOS Safari). */
export async function requestLandscapeFullscreen(): Promise<void> {
  try {
    const docEl = document.documentElement;
    if (!document.fullscreenElement && typeof docEl.requestFullscreen === 'function') {
      await docEl.requestFullscreen().catch(() => undefined);
    }
    const orient = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
    };
    if (orient && typeof orient.lock === 'function') {
      await orient.lock('landscape').catch(() => undefined);
    }
  } catch {
    // Expected on iOS Safari or browsers without orientation lock
  }
}
