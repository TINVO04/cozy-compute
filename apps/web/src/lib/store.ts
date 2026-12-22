import {
  SHOWROOM_PEDESTALS,
  accumulateWalkDistance,
  clampPoopUrge,
  poopStateFor,
  type PoopState,
  type ZoneId,
} from '@cozy/game-data';
import { create } from 'zustand';
import {
  type AdminWeatherOverride,
  type WeatherTelemetry,
  resolveEffectiveTelemetry,
} from '../game/weather-engine';

export type Panel =
  | 'cave-shop'
  | 'resident'
  | 'farm-care'
  | 'kitchen'
  | 'aquarium'
  | null
  | 'shop-vehicles'
  | 'shop-fashion'
  | 'shop-furniture'
  | 'shop-rods'
  | 'shop-swords'
  | 'wardrobe'
  | 'backpack'
  | 'tackle'
  | 'events'
  | 'ai'
  | 'friends'
  | 'apartments'
  | 'profile'
  | 'ledger'
  | 'fishdex'
  | 'bida'
  | 'cybernet'
  | 'farm-password'
  | 'farm-plot'
  | 'farm-silo'
  | 'farm-shop';
export type Activity = null | 'fishing' | 'delivery' | 'cafe';

export interface Toast {
  id: number;
  kind: 'success' | 'error' | 'info' | 'reward';
  title: string;
  body?: string;
}

export interface ChatLine {
  id: number;
  from: string;
  userId: string;
  name: string;
  text: string;
  at: number;
}

export interface DeliveryJob {
  runId: string;
  nonce: string;
  destination: ZoneId;
  destinationLabel: string;
  package: string;
  startedAt: number;
  timeLimitMs: number;
}

interface UiState {
  panel: Panel;
  activity: Activity;
  zone: ZoneId | null;
  connection: 'connecting' | 'online' | 'reconnecting' | 'offline';
  room: {
    kind:
      | 'martial'
      | 'town'
      | 'showroom'
      | 'apartment'
      | 'company'
      | 'university'
      | 'comga'
      | 'bida'
      | 'cybernet'
      | 'farm'
      | 'ocean'
      | 'cave';
    ownerId?: string;
    label: string;
  };
  toasts: Toast[];
  chat: ChatLine[];
  delivery: DeliveryJob | null;
  inspectUserId: string | null;
  cyberStation: string | null;
  showroomVehicle: string | null;
  showroomPedestalIndex: number | null;
  showroomPedestalOverrides: Record<number, string>;
  setShowroomVehicle: (id: string | null) => void;
  setShowroomPedestalIndex: (idx: number | null) => void;
  cycleShowroomPedestal: (direction?: 1 | -1, pedestalIndex?: number) => void;
  editingApartment: boolean;
  reducedMotion: boolean;
  muted: boolean;
  /** Weapon drawn (`X` / HUD toggle): guard stance + combos. Shared so the HUD button and the key agree. */
  combat: boolean;
  /** Task 34 — distance-driven poop urge, 0..100, fed by the local avatar's real walking distance. */
  poopUrge: number;
  /** Comic stage derived from `poopUrge`: normal | mild | urgent | exploding. */
  poopState: PoopState;
  /** Task 36 hook — true once the player got cut off mid-squat and soiled their pants. */
  isSoiled: boolean;
  /** Banked sub-350px walking remainder so slow steps still add up to a whole urge point. */
  poopDistancePx: number;
  /**
   * Task 36 — timestamp (ms) the local "đi vệ sinh tại chỗ" channel started, or null when idle.
   * The world sprite owns the crouched progress bar; the HUD button reads this to offer a cancel.
   */
  poopChannelStartedAt: number | null;
  setPoopChannel: (startedAt: number | null) => void;
  /**
   * Task 36 — true while a pile or skid smear is close enough to clean. Keeps the HUD's
   * `[E] Dọn dẹp` button honest instead of showing a dead control in an empty street.
   */
  poopNearby: boolean;
  setPoopNearby: (nearby: boolean) => void;
  /**
   * Task 61 — true while the self avatar stands on the boat-berth half of the town pier
   * (`y >= 26 * TILE`, the southern tip next to OCEAN_RETURN_SPAWN). On the fishing stretch
   * (`y < 26 * TILE`) it is false, so `[E]` always means "thả cần" there even for boat owners.
   */
  pierBerth: boolean;
  setPierBerth: (berth: boolean) => void;
  myUserId: string | null;
  activePlotIndex: number | null;
  farmOwnerId: string | null;
  setPanel: (p: Panel) => void;
  setCyberStation: (station: string | null) => void;
  setActivePlotIndex: (idx: number | null) => void;
  setFarmOwnerId: (id: string | null) => void;
  setActivity: (a: Activity) => void;
  setZone: (z: ZoneId | null) => void;
  setConnection: (c: UiState['connection']) => void;
  setRoom: (r: UiState['room']) => void;
  setMyUserId: (id: string | null) => void;
  toast: (t: Omit<Toast, 'id'>) => void;
  dismissToast: (id: number) => void;
  pushChat: (c: Omit<ChatLine, 'id'>) => void;
  setDelivery: (d: DeliveryJob | null) => void;
  inspect: (userId: string | null) => void;
  setEditingApartment: (v: boolean) => void;
  setMuted: (v: boolean) => void;
  setCombat: (v: boolean) => void;
  /** Sets the poop meter directly (clamped to 0..100) and re-derives `poopState`. */
  setPoopUrge: (urge: number) => void;
  /** Feeds real walked pixels into the meter; returns the urge points gained this call. */
  addDistanceWalked: (distancePx: number) => number;
  /** Empties the meter and clears the banked remainder (used after a proper toilet visit). */
  resetPoopUrge: () => void;
  /** Marks the pants dirty/clean; the speed debuff and skid trail land in Task 36. */
  setSoiled: (v: boolean) => void;
  /** Flips the drawn/sheathed stance; shared by the `X` key and the HUD button. */
  toggleCombat: () => boolean;
  zoom: number;
  setZoom: (z: number | ((prev: number) => number)) => void;
  weather: WeatherTelemetry;
  weatherOverride: AdminWeatherOverride | null;
  setWeatherTelemetry: (weather: WeatherTelemetry) => void;
  setWeatherOverride: (override: Partial<AdminWeatherOverride> | null) => void;
  resetWeatherOverride: () => void;
  triggerLightning: () => void;
  triggerWindGust: () => void;
}

let nextId = 1;

export const useUi = create<UiState>((set, get) => ({
  panel: null,
  activity: null,
  zone: null,
  connection: 'connecting',
  room: { kind: 'town', label: 'Town' },
  toasts: [],
  chat: [],
  delivery: null,
  inspectUserId: null,
  cyberStation: null,
  showroomVehicle: null,
  showroomPedestalIndex: null,
  showroomPedestalOverrides: {},
  setShowroomVehicle: (showroomVehicle) => set({ showroomVehicle }),
  setShowroomPedestalIndex: (showroomPedestalIndex) => set({ showroomPedestalIndex }),
  cycleShowroomPedestal: (direction = 1, pedestalIndex) =>
    set((state) => {
      const targetIndex = pedestalIndex ?? state.showroomPedestalIndex;
      if (targetIndex === null || targetIndex === undefined) return state;
      const pedestal = SHOWROOM_PEDESTALS[targetIndex];
      if (!pedestal || !pedestal.vehicles.length) return state;
      const fallbackId = pedestal.vehicles[0] ?? '';
      const currentVehicleId = state.showroomPedestalOverrides[targetIndex] ?? fallbackId;
      const curIdx = pedestal.vehicles.indexOf(currentVehicleId);
      const nextIdx = (curIdx + direction + pedestal.vehicles.length) % pedestal.vehicles.length;
      const nextVehicleId = pedestal.vehicles[nextIdx] ?? fallbackId;
      const newOverrides = { ...state.showroomPedestalOverrides, [targetIndex]: nextVehicleId };
      return {
        showroomPedestalOverrides: newOverrides,
        ...(state.showroomPedestalIndex === targetIndex ? { showroomVehicle: nextVehicleId } : {}),
      };
    }),
  editingApartment: false,
  activePlotIndex: null,
  farmOwnerId: null,
  weather: resolveEffectiveTelemetry(null, null),
  weatherOverride: null,
  reducedMotion:
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  muted: typeof localStorage !== 'undefined' && localStorage.getItem('cozy.muted') === '1',
  combat: false,
  poopUrge: 0,
  poopState: 'normal',
  isSoiled: false,
  poopDistancePx: 0,
  poopChannelStartedAt: null,
  setPoopChannel: (poopChannelStartedAt) => set({ poopChannelStartedAt }),
  poopNearby: false,
  setPoopNearby: (poopNearby) => set({ poopNearby }),
  pierBerth: false,
  setPierBerth: (pierBerth) => set({ pierBerth }),
  zoom: (() => {
    if (typeof window === 'undefined') return 1;
    const v = parseFloat(localStorage.getItem('cozy.zoom') || '1');
    return isNaN(v) ? 1 : Math.max(0.5, Math.min(2.5, v));
  })(),
  myUserId: null,
  setPanel: (panel) => set({ panel }),
  setCyberStation: (cyberStation) => set({ cyberStation }),
  setActivePlotIndex: (activePlotIndex) => set({ activePlotIndex }),
  setFarmOwnerId: (farmOwnerId) => set({ farmOwnerId }),
  setActivity: (activity) => set({ activity }),
  setZone: (zone) => set({ zone }),
  setConnection: (connection) => set({ connection }),
  setRoom: (room) => set({ room }),
  setMyUserId: (myUserId) => set({ myUserId }),
  toast: (t) => {
    const id = nextId++;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...t, id }] }));
    setTimeout(
      () => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
      t.kind === 'error' ? 6000 : 4000,
    );
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
  pushChat: (c) => set((s) => ({ chat: [...s.chat.slice(-79), { ...c, id: nextId++ }] })),
  setDelivery: (delivery) => set({ delivery }),
  inspect: (inspectUserId) => set({ inspectUserId }),
  setEditingApartment: (editingApartment) => set({ editingApartment }),
  setMuted: (muted) => {
    try {
      localStorage.setItem('cozy.muted', muted ? '1' : '0');
    } catch {
      // localStorage may be disabled or full
    }
    set({ muted });
  },
  setCombat: (combat) => set({ combat }),
  setPoopUrge: (urge) => {
    const poopUrge = clampPoopUrge(urge);
    set({ poopUrge, poopState: poopStateFor(poopUrge) });
  },
  addDistanceWalked: (distancePx) => {
    const tick = accumulateWalkDistance(get().poopUrge, get().poopDistancePx, distancePx);
    set({ poopUrge: tick.urge, poopState: tick.state, poopDistancePx: tick.distancePx });
    return tick.gained;
  },
  resetPoopUrge: () => set({ poopUrge: 0, poopState: 'normal', poopDistancePx: 0 }),
  setSoiled: (isSoiled) => set({ isSoiled }),
  toggleCombat: () => {
    const next = !get().combat;
    set({ combat: next });
    return next;
  },
  setZoom: (z) => {
    set((s) => {
      const next = typeof z === 'function' ? z(s.zoom) : z;
      const clamped = Math.round(Math.max(0.5, Math.min(2.5, next)) * 100) / 100;
      try {
        localStorage.setItem('cozy.zoom', String(clamped));
      } catch {
        // localStorage may be disabled or full
      }
      return { zoom: clamped };
    });
  },
  setWeatherTelemetry: (weather) =>
    set({
      weather,
      weatherOverride: weather.isOverridden
        ? {
            enabled: true,
            solarHour: weather.timeFrozen ? weather.solarHour : null,
            condition: weather.condition,
            windSpeedKmh: weather.windSpeedKmh,
            rainIntensity: Math.min(1, weather.precipitationMm / 25),
            lightningAt: weather.lightningTriggeredAt,
            windGustAt: weather.windGustTriggeredAt,
          }
        : null,
    }),
  setWeatherOverride: (override) => {
    set((s) => {
      if (!override) {
        const next = resolveEffectiveTelemetry(null, null);
        return { weatherOverride: null, weather: next };
      }
      const merged: AdminWeatherOverride = {
        enabled: true,
        ...(s.weatherOverride ?? {}),
        ...override,
      };
      const next = resolveEffectiveTelemetry(merged, null);
      return { weatherOverride: merged, weather: next };
    });
  },
  resetWeatherOverride: () => {
    set(() => {
      const next = resolveEffectiveTelemetry(null, null);
      return { weatherOverride: null, weather: next };
    });
  },
  triggerLightning: () => {
    const now = Date.now();
    set((s) => {
      const ov = s.weatherOverride ?? { enabled: true };
      const nextOv: AdminWeatherOverride = { ...ov, enabled: true, lightningAt: now };
      return {
        weatherOverride: nextOv,
        weather: { ...s.weather, lightningTriggeredAt: now },
      };
    });
  },
  triggerWindGust: () => {
    const now = Date.now();
    set((s) => {
      const ov = s.weatherOverride ?? { enabled: true };
      const nextOv: AdminWeatherOverride = { ...ov, enabled: true, windGustAt: now };
      return {
        weatherOverride: nextOv,
        weather: { ...s.weather, windGustTriggeredAt: now },
      };
    });
  },
}));
