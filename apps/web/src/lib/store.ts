import {
  SHOWROOM_PEDESTALS,
  type FishShadowTier,
  type MartialSkillId,
  type ShadowTierInfo,
  type ZoneId,
} from '@cozy/game-data';
import { create } from 'zustand';
import { localStore, STORAGE_KEYS } from './storage';
import {
  DEFAULT_SKILL_KEYBINDS,
  QWERASD_SKILL_KEYBINDS,
  loadSkillKeybinds,
  rebindSkillKey,
  saveSkillKeybinds,
  type SkillKeybindMap,
} from './skill-keybinds';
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
  | 'daily'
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
  | 'farm-shop'
  | 'farm-barn'
  | 'farm-artisan'
  | 'farm-orders'
  | 'farm-upgrades'
  | 'farm-tractor'
  | 'farm-helpers'
  | 'farm-market';
export type Activity = null | 'fishing' | 'delivery' | 'cafe';

export type RoomKind =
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
  | 'farm_valley'
  | 'ocean'
  | 'cave';

export type GraphicsQuality = 'auto' | 'high' | 'performance';

export function isFarmRoomKind(kind: RoomKind): kind is 'farm' | 'farm_valley' {
  return kind === 'farm' || kind === 'farm_valley';
}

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

export interface BidaOpenIntent {
  tab?: 'lobby' | 'cues' | 'leaderboard' | 'rules';
  tableId?: string;
  mode?: '8ball' | 'carom' | '9ball';
}

export interface CyberOpenIntent {
  app?: 'thispc' | 'lol' | 'valorant' | 'aimlab' | 'food' | 'specs' | 'browser' | 'music' | 'recycle';
}

interface UiState {
  panel: Panel;
  activity: Activity;
  zone: ZoneId | null;
  connection: 'connecting' | 'online' | 'reconnecting' | 'offline';
  connectionNote: string | null;
  connectionBlocked: boolean;
  room: {
    kind: RoomKind;
    ownerId?: string;
    label: string;
  };
  toasts: Toast[];
  chat: ChatLine[];
  delivery: DeliveryJob | null;
  inspectUserId: string | null;
  cyberStation: string | null;
  cyberIntent: CyberOpenIntent | null;
  bidaIntent: BidaOpenIntent | null;
  showroomVehicle: string | null;
  showroomPedestalIndex: number | null;
  showroomPedestalOverrides: Record<number, string>;
  setShowroomVehicle: (id: string | null) => void;
  setShowroomPedestalIndex: (idx: number | null) => void;
  cycleShowroomPedestal: (direction?: 1 | -1, pedestalIndex?: number) => void;
  editingApartment: boolean;
  reducedMotion: boolean;
  muted: boolean;
  graphicsQuality: GraphicsQuality;
  setGraphicsQuality: (q: GraphicsQuality) => void;
  showFps: boolean;
  setShowFps: (v: boolean) => void;
  perfStats: { fps: number; frameMs: number };
  setPerfStats: (fps: number, frameMs: number) => void;
  myUserId: string | null;
  activePlotIndex: number | null;
  farmOwnerId: string | null;
  setPanel: (p: Panel) => void;
  setCyberStation: (station: string | null) => void;
  setCyberIntent: (intent: CyberOpenIntent | null) => void;
  setBidaIntent: (intent: BidaOpenIntent | null) => void;
  setActivePlotIndex: (idx: number | null) => void;
  setFarmOwnerId: (id: string | null) => void;
  setActivity: (a: Activity) => void;
  setZone: (z: ZoneId | null) => void;
  setConnection: (c: UiState['connection']) => void;
  setConnectionNote: (note: string | null, blocked?: boolean) => void;
  setRoom: (r: UiState['room']) => void;
  resetSessionState: () => void;
  setMyUserId: (id: string | null) => void;
  toast: (t: Omit<Toast, 'id'>) => void;
  dismissToast: (id: number) => void;
  pushChat: (c: Omit<ChatLine, 'id'>) => void;
  setDelivery: (d: DeliveryJob | null) => void;
  inspect: (userId: string | null) => void;
  setEditingApartment: (v: boolean) => void;
  setMuted: (v: boolean) => void;
  zoom: number;
  setZoom: (z: number | ((prev: number) => number)) => void;
  weather: WeatherTelemetry;
  weatherOverride: AdminWeatherOverride | null;
  setWeatherTelemetry: (weather: WeatherTelemetry) => void;
  setWeatherOverride: (override: Partial<AdminWeatherOverride> | null) => void;
  resetWeatherOverride: () => void;
  triggerLightning: () => void;
  triggerWindGust: () => void;
  shadowTierConfig: Record<FishShadowTier, ShadowTierInfo> | null;
  setShadowTierConfig: (cfg: Record<FishShadowTier, ShadowTierInfo> | null) => void;
  skillKeybinds: SkillKeybindMap;
  setSkillKeybind: (skillId: MartialSkillId, key: string) => void;
  applySkillKeybindPreset: (preset: 'default' | 'qwerasd') => void;
  /** Number of currently mounted modal backdrops — avoids 60 FPS document.querySelector('.backdrop')! */
  openModalCount: number;
  incModalCount: () => void;
  decModalCount: () => void;
}

let nextId = 1;
const SHOW_FPS_STORAGE_KEY = 'cozy.show_fps';

function readInitialGraphicsQuality(): GraphicsQuality {
  const saved = localStore.get(STORAGE_KEYS.GRAPHICS_QUALITY);
  if (saved === 'high' || saved === 'performance' || saved === 'auto') return saved;
  return 'auto';
}

function readInitialShowFps(): boolean {
  const saved = localStore.get(SHOW_FPS_STORAGE_KEY);
  return saved === '1' || saved === 'true';
}

function readInitialReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function syncDocumentQuality(quality: GraphicsQuality): void {
  if (typeof document !== 'undefined' && document.documentElement) {
    if (document.documentElement.dataset.quality !== quality) {
      document.documentElement.dataset.quality = quality;
    }
  }
}

const initialGraphicsQuality = readInitialGraphicsQuality();
syncDocumentQuality(initialGraphicsQuality);

export const useUi = create<UiState>((set, get) => ({
  shadowTierConfig: null,
  setShadowTierConfig: (shadowTierConfig) => set({ shadowTierConfig }),
  skillKeybinds: loadSkillKeybinds(),
  setSkillKeybind: (skillId, key) =>
    set((s) => {
      const next = rebindSkillKey(s.skillKeybinds, skillId, key);
      if (next !== s.skillKeybinds) saveSkillKeybinds(next);
      return { skillKeybinds: next };
    }),
  applySkillKeybindPreset: (preset) =>
    set(() => {
      const next = preset === 'qwerasd' ? { ...QWERASD_SKILL_KEYBINDS } : { ...DEFAULT_SKILL_KEYBINDS };
      saveSkillKeybinds(next);
      return { skillKeybinds: next };
    }),
  openModalCount: 0,
  incModalCount: () => set((s) => ({ openModalCount: s.openModalCount + 1 })),
  decModalCount: () => set((s) => ({ openModalCount: Math.max(0, s.openModalCount - 1) })),
  panel: null,
  activity: null,
  zone: null,
  connection: 'connecting',
  connectionNote: null,
  connectionBlocked: false,
  room: { kind: 'town', label: 'Town' },
  toasts: [],
  chat: [],
  delivery: null,
  inspectUserId: null,
  cyberStation: null,
  cyberIntent: null,
  bidaIntent: null,
  showroomVehicle: null,
  showroomPedestalIndex: null,
  showroomPedestalOverrides: {},
  setShowroomVehicle: (showroomVehicle) => {
    if (get().showroomVehicle !== showroomVehicle) set({ showroomVehicle });
  },
  setShowroomPedestalIndex: (showroomPedestalIndex) => {
    if (get().showroomPedestalIndex !== showroomPedestalIndex) set({ showroomPedestalIndex });
  },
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
  reducedMotion: readInitialReducedMotion(),
  muted: localStore.get(STORAGE_KEYS.MUTED) === '1',
  graphicsQuality: initialGraphicsQuality,
  setGraphicsQuality: (graphicsQuality) => {
    syncDocumentQuality(graphicsQuality);
    if (get().graphicsQuality === graphicsQuality) return;
    localStore.set(STORAGE_KEYS.GRAPHICS_QUALITY, graphicsQuality);
    set({ graphicsQuality });
  },
  showFps: readInitialShowFps(),
  setShowFps: (showFps) => {
    if (get().showFps === showFps) return;
    localStore.set(SHOW_FPS_STORAGE_KEY, showFps ? '1' : '0');
    set({ showFps });
  },
  perfStats: { fps: 0, frameMs: 0 },
  setPerfStats: (fps, frameMs) => {
    const cur = get().perfStats;
    if (cur.fps === fps && cur.frameMs === frameMs) return;
    set({ perfStats: { fps, frameMs } });
  },
  zoom: (() => {
    if (typeof window === 'undefined') return 1;
    const v = parseFloat(localStore.get(STORAGE_KEYS.ZOOM) || '1');
    return isNaN(v) ? 1 : Math.max(0.5, Math.min(2.5, v));
  })(),
  myUserId: null,
  setPanel: (panel) => set(panel === 'cybernet' ? { panel } : { panel, cyberIntent: null }),
  setCyberStation: (cyberStation) => {
    if (get().cyberStation !== cyberStation) set({ cyberStation });
  },
  setCyberIntent: (cyberIntent) => set({ cyberIntent }),
  setBidaIntent: (bidaIntent) => set({ bidaIntent }),
  setActivePlotIndex: (activePlotIndex) => {
    if (get().activePlotIndex !== activePlotIndex) set({ activePlotIndex });
  },
  setFarmOwnerId: (farmOwnerId) => {
    if (get().farmOwnerId !== farmOwnerId) set({ farmOwnerId });
  },
  setActivity: (activity) => {
    if (get().activity !== activity) set({ activity });
  },
  setZone: (zone) => {
    if (get().zone !== zone) set({ zone });
  },
  setConnection: (connection) =>
    set((s) => ({
      connection,
      ...(connection === 'online' ? { connectionNote: null, connectionBlocked: false } : {}),
      ...(connection === 'connecting' && !s.connectionBlocked ? { connectionNote: null } : {}),
    })),
  setConnectionNote: (connectionNote, blocked = false) => set({ connectionNote, connectionBlocked: blocked }),
  setRoom: (room) => set({ room }),
  resetSessionState: () =>
    set({
      panel: null,
      activity: null,
      zone: null,
      connection: 'connecting',
      connectionNote: null,
      connectionBlocked: false,
      room: { kind: 'town', label: 'Town' },
      chat: [],
      delivery: null,
      inspectUserId: null,
      cyberStation: null,
      cyberIntent: null,
      bidaIntent: null,
      showroomVehicle: null,
      showroomPedestalIndex: null,
      showroomPedestalOverrides: {},
      editingApartment: false,
      activePlotIndex: null,
      farmOwnerId: null,
      myUserId: null,
    }),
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
    if (get().muted === muted) return;
    localStore.set(STORAGE_KEYS.MUTED, muted ? '1' : '0');
    set({ muted });
  },
  setZoom: (z) => {
    const current = get().zoom;
    const next = typeof z === 'function' ? z(current) : z;
    const clamped = Math.round(Math.max(0.5, Math.min(2.5, next)) * 100) / 100;
    if (current === clamped) return;
    localStore.set(STORAGE_KEYS.ZOOM, String(clamped));
    set({ zoom: clamped });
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

if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const onReducedMotionChange = (event: MediaQueryListEvent) => {
    if (useUi.getState().reducedMotion !== event.matches) {
      useUi.setState({ reducedMotion: event.matches });
    }
  };
  if (typeof reducedMotionQuery.addEventListener === 'function') {
    reducedMotionQuery.addEventListener('change', onReducedMotionChange);
  } else if (typeof reducedMotionQuery.addListener === 'function') {
    reducedMotionQuery.addListener(onReducedMotionChange);
  }
}
