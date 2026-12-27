import {
  SHOWROOM_PEDESTALS,
  STINK_MS,
  accumulateWalkDistance,
  clampPoopUrge,
  poopStateFor,
  type FishShadowTier,
  type PoopState,
  type ShadowTierInfo,
  type ZoneId,
} from '@cozy/game-data';
import {
  getNpcDefinition,
  getShopNpcForPanel,
  isNpcShopPanel,
  type NpcMood,
  type NpcShopPanelId,
} from '../data/npc-registry';
import { create } from 'zustand';
import { localStore, STORAGE_KEYS } from './storage';
import {
  loadSkillKeys,
  rebindSkillKey,
  saveSkillKeys,
  SKILL_KEY_PRESETS,
  type SkillKeys,
} from './skill-keybinds';
import {
  type AdminWeatherOverride,
  type TownConcept,
  type WeatherTelemetry,
  resolveEffectiveTelemetry,
} from '../game/weather-engine';

export type Panel =
  | 'cave-shop'
  | 'cave-gate'
  | 'resident'
  | 'party'
  | 'farm-care'
  | 'kitchen'
  | 'aquarium'
  | null
  | 'shop-vehicles'
  | 'shop-fashion'
  | 'shop-mystic'
  | 'shop-furniture'
  | 'shop-rods'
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
  | 'horror'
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

export interface ActiveNpcDialogue {
  npcId: string;
  pages: string[];
  pageIndex: number;
  mood: NpcMood;
  shopPanel: NpcShopPanelId | null;
  reactionNonce: number;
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
  activeDialogue: ActiveNpcDialogue | null;
  openNpcDialogue: (npcId: string, opts?: { pages?: string[]; mood?: NpcMood; openShop?: boolean }) => void;
  advanceNpcDialogue: () => void;
  reactNpcDialogue: (text: string, mood?: NpcMood) => void;
  switchDialogueNpc: (npcId: string, opts?: { pages?: string[]; mood?: NpcMood }) => void;
  closeNpcDialogue: () => void;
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
  /** Music, where there is some. Without sound there is none either. */
  music: boolean;
  setMusic: (music: boolean) => void;
  graphicsQuality: GraphicsQuality;
  setGraphicsQuality: (q: GraphicsQuality) => void;
  showFps: boolean;
  setShowFps: (v: boolean) => void;
  perfStats: { fps: number; frameMs: number };
  setPerfStats: (fps: number, frameMs: number) => void;
  /** Weapon drawn (`X` / HUD toggle): guard stance + combos. Shared so the HUD button and the key agree. */
  combat: boolean;
  /** When the sword's secret technique may be used again (`Date.now()`). */
  secretReadyAt: number;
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
   * Task 36 — true while a pile is close enough to clean. Keeps the HUD's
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
  setCombat: (v: boolean) => void;
  setSecretReadyAt: (at: number) => void;
  /** Sets the poop meter directly (clamped to 0..100) and re-derives `poopState`. */
  setPoopUrge: (urge: number) => void;
  /** Seconds until a full belly goes off; null while nothing is ticking. */
  poopFuse: number | null;
  setPoopFuse: (seconds: number | null) => void;
  /** The player's own bang, for as long as it is still on the screen. */
  poopBoom: { seed: number; at: number } | null;
  setPoopBoom: (boom: { seed: number; at: number } | null) => void;
  /** Feeds real walked pixels into the meter; returns the urge points gained this call. */
  addDistanceWalked: (distancePx: number) => number;
  /** Empties the meter and clears the banked remainder (used after a proper toilet visit). */
  resetPoopUrge: () => void;
  /** Marks the pants dirty/clean; the speed debuff and skid trail land in Task 36. */
  setSoiled: (v: boolean) => void;
  /** Until when the player reeks after a bang, by their own clock; null when they do not. */
  stinkUntil: number | null;
  setStinky: (v: boolean) => void;
  /** Flips the drawn/sheathed stance; shared by the `X` key and the HUD button. */
  toggleCombat: () => boolean;
  zoom: number;
  setZoom: (z: number | ((prev: number) => number)) => void;
  weather: WeatherTelemetry;
  weatherOverride: AdminWeatherOverride | null;
  setWeatherTelemetry: (weather: WeatherTelemetry) => void;
  setWeatherOverride: (override: Partial<AdminWeatherOverride> | null) => void;
  resetWeatherOverride: () => void;
  setTownConcept: (townConcept: TownConcept) => void;
  triggerSantaFlyby: (at?: number) => void;
  triggerLightning: () => void;
  triggerWindGust: () => void;
  shadowTierConfig: Record<FishShadowTier, ShadowTierInfo> | null;
  setShadowTierConfig: (cfg: Record<FishShadowTier, ShadowTierInfo> | null) => void;
  /** The keys of the four techniques one takes along, by their place. */
  skillKeybinds: SkillKeys;
  setSkillKeybind: (slot: number, key: string) => void;
  applySkillKeybindPreset: (preset: keyof typeof SKILL_KEY_PRESETS) => void;
  /** Number of currently mounted modal backdrops — avoids 60 FPS document.querySelector('.backdrop')! */
  openModalCount: number;
  incModalCount: () => void;
  decModalCount: () => void;
}

let nextId = 1;
const greetingRotation = new Map<string, number>();

function pickGreetingPages(npcId: string): string[] {
  const def = getNpcDefinition(npcId);
  if (!def || def.greetings.length === 0) return ['Xin chào!'];
  const idx = greetingRotation.get(npcId) ?? 0;
  greetingRotation.set(npcId, idx + 1);
  return [...def.greetings[idx % def.greetings.length]!];
}

function buildShopDialogue(npcId: string, shopPanel: NpcShopPanelId): ActiveNpcDialogue {
  const def = getNpcDefinition(npcId);
  const openingLine = def?.shopReactions?.open ?? pickGreetingPages(npcId)[0] ?? 'Mời bạn xem hàng!';
  return {
    npcId,
    pages: [openingLine],
    pageIndex: 0,
    mood: def?.defaultMood ?? 'happy',
    shopPanel,
    reactionNonce: nextId++,
  };
}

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
  activeDialogue: null,
  openNpcDialogue: (npcId, opts) =>
    set((s) => {
      const def = getNpcDefinition(npcId);
      if (!def) return s;
      const shouldOpenShop = Boolean(def.shopPanel && opts?.openShop !== false);
      const pages = opts?.pages?.length
        ? [...opts.pages]
        : shouldOpenShop && def.shopReactions?.open
          ? [def.shopReactions.open]
          : pickGreetingPages(npcId);
      const shopPanel = shouldOpenShop ? (def.shopPanel ?? null) : null;
      return {
        activeDialogue: {
          npcId: def.id,
          pages,
          pageIndex: 0,
          mood: opts?.mood ?? def.defaultMood ?? (shouldOpenShop ? 'happy' : 'neutral'),
          shopPanel,
          reactionNonce: nextId++,
        },
        ...(shopPanel ? { panel: shopPanel } : {}),
      };
    }),
  advanceNpcDialogue: () =>
    set((s) => {
      const d = s.activeDialogue;
      if (!d) return s;
      if (d.pageIndex + 1 < d.pages.length) {
        return {
          activeDialogue: {
            ...d,
            pageIndex: d.pageIndex + 1,
          },
        };
      }
      if (d.shopPanel) {
        return s;
      }
      return { activeDialogue: null };
    }),
  reactNpcDialogue: (text, mood) =>
    set((s) => {
      const d = s.activeDialogue;
      if (!d) return s;
      return {
        activeDialogue: {
          ...d,
          pages: [text],
          pageIndex: 0,
          mood: mood ?? d.mood,
          reactionNonce: nextId++,
        },
      };
    }),
  switchDialogueNpc: (npcId, opts) =>
    set((s) => {
      const def = getNpcDefinition(npcId);
      if (!def) return s;
      const prev = s.activeDialogue;
      if (prev && prev.npcId === def.id && !opts?.pages) return s;
      const pages = opts?.pages?.length
        ? [...opts.pages]
        : prev?.shopPanel && def.shopReactions?.open
          ? [def.shopReactions.open]
          : pickGreetingPages(def.id);
      return {
        activeDialogue: {
          npcId: def.id,
          pages,
          pageIndex: 0,
          mood: opts?.mood ?? def.defaultMood ?? (prev?.shopPanel ? 'happy' : 'neutral'),
          shopPanel: prev?.shopPanel ?? def.shopPanel ?? null,
          reactionNonce: nextId++,
        },
      };
    }),
  closeNpcDialogue: () =>
    set((s) => {
      const d = s.activeDialogue;
      if (!d) return s;
      return {
        activeDialogue: null,
        ...(d.shopPanel && s.panel === d.shopPanel ? { panel: null } : {}),
      };
    }),
  shadowTierConfig: null,
  setShadowTierConfig: (shadowTierConfig) => set({ shadowTierConfig }),
  skillKeybinds: loadSkillKeys(),
  setSkillKeybind: (slot, key) =>
    set((s) => {
      const next = rebindSkillKey(s.skillKeybinds, slot, key);
      if (next !== s.skillKeybinds) saveSkillKeys(next);
      return { skillKeybinds: next };
    }),
  applySkillKeybindPreset: (preset) =>
    set(() => {
      const next = SKILL_KEY_PRESETS[preset];
      saveSkillKeys(next);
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
  music: localStore.get(STORAGE_KEYS.NO_MUSIC) !== '1',
  setMusic: (music) => {
    localStore.set(STORAGE_KEYS.NO_MUSIC, music ? '0' : '1');
    set({ music });
  },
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
  combat: false,
  poopUrge: 0,
  poopState: 'normal',
  isSoiled: false,
  poopDistancePx: 0,
  poopChannelStartedAt: null,
  poopFuse: null,
  setPoopFuse: (poopFuse) => set({ poopFuse }),
  poopBoom: null,
  setPoopBoom: (poopBoom) => set({ poopBoom }),
  setPoopChannel: (poopChannelStartedAt) => set({ poopChannelStartedAt }),
  poopNearby: false,
  setPoopNearby: (poopNearby) => set({ poopNearby }),
  pierBerth: false,
  setPierBerth: (pierBerth) => set({ pierBerth }),
  zoom: (() => {
    if (typeof window === 'undefined') return 1;
    const v = parseFloat(localStore.get(STORAGE_KEYS.ZOOM) || '1');
    return isNaN(v) ? 1 : Math.max(0.5, Math.min(2.5, v));
  })(),
  myUserId: null,
  setPanel: (panel) =>
    set((s) => {
      const cyberReset = panel === 'cybernet' ? {} : { cyberIntent: null };
      if (isNpcShopPanel(panel)) {
        const current = s.activeDialogue;
        if (current && current.shopPanel === panel) {
          return { panel, ...cyberReset };
        }
        const shopNpc = getShopNpcForPanel(panel);
        return {
          panel,
          ...cyberReset,
          activeDialogue: buildShopDialogue(shopNpc.id, panel),
        };
      }
      if (panel === null && s.activeDialogue?.shopPanel) {
        return { panel: null, ...cyberReset, activeDialogue: null };
      }
      if (panel !== null && s.activeDialogue) {
        return { panel, ...cyberReset, activeDialogue: null };
      }
      return { panel, ...cyberReset };
    }),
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
      activeDialogue: null,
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
      combat: false,
      secretReadyAt: 0,
      poopUrge: 0,
      poopState: 'normal',
      poopDistancePx: 0,
      poopChannelStartedAt: null,
      poopFuse: null,
      poopBoom: null,
      poopNearby: false,
      isSoiled: false,
      stinkUntil: null,
      pierBerth: false,
    }),
  setMyUserId: (myUserId) => set({ myUserId }),
  toast: (t) => {
    const id = nextId++;
    set((s) => {
      // Deduplicate identical active toasts (e.g. rapid double triggers) instead of stacking copies
      const filtered = s.toasts.filter((x) => !(x.title === t.title && x.body === t.body));
      return { toasts: [...filtered.slice(-3), { ...t, id }] };
    });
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
  setCombat: (combat) => set({ combat }),
  secretReadyAt: 0,
  setSecretReadyAt: (secretReadyAt) => set({ secretReadyAt }),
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
  stinkUntil: null,
  // The server says when; the clock here only counts down, and goes on through a door.
  setStinky: (on) =>
    set((s) => {
      if (!on) return { stinkUntil: null };
      return s.stinkUntil !== null && s.stinkUntil > Date.now() ? {} : { stinkUntil: Date.now() + STINK_MS };
    }),
  toggleCombat: () => {
    const next = !get().combat;
    set({ combat: next });
    return next;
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
            townConcept: weather.townConcept,
            santaFlybyAt: weather.santaFlybyAt,
          }
        : null,
    }),
  setWeatherOverride: (override) => {
    set((s) => {
      const conceptFields = {
        townConcept: s.weather.townConcept,
        santaFlybyAt: s.weather.santaFlybyAt,
      };
      if (!override) {
        const next = resolveEffectiveTelemetry({ enabled: false, ...conceptFields }, null);
        return { weatherOverride: null, weather: next };
      }
      const merged: AdminWeatherOverride = {
        enabled: true,
        ...(s.weatherOverride ?? {}),
        ...conceptFields,
        ...override,
      };
      const next = resolveEffectiveTelemetry(merged, null);
      return { weatherOverride: merged, weather: next };
    });
  },
  resetWeatherOverride: () => {
    set((s) => {
      const next = resolveEffectiveTelemetry(
        {
          enabled: false,
          townConcept: s.weather.townConcept,
          santaFlybyAt: s.weather.santaFlybyAt,
        },
        null,
      );
      return { weatherOverride: null, weather: next };
    });
  },
  setTownConcept: (townConcept) => {
    set((s) => ({
      weather: { ...s.weather, townConcept },
      weatherOverride: s.weatherOverride ? { ...s.weatherOverride, townConcept } : null,
    }));
  },
  triggerSantaFlyby: (at = Date.now()) => {
    set((s) => ({
      weather: { ...s.weather, santaFlybyAt: at },
      weatherOverride: s.weatherOverride ? { ...s.weatherOverride, santaFlybyAt: at } : null,
    }));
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
