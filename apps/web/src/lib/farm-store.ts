import {
  FARM_TOOL_TIERS,
  type CropQuality,
  type FarmHelperId,
  type FarmMapKind,
  type FarmSnapshot,
  type FarmValleyZoneId,
  type FarmZoneId,
  type FertilizerType,
  type MerchantBoatId,
  type TractorSweepMode,
  type TractorSweepScope,
  type TractorTier,
} from '@cozy/game-data';
import { create } from 'zustand';
import { useUi, type Panel } from './store';

export type FarmToolId = 'inspect' | 'hoe' | 'watering_can' | 'scythe' | 'seed' | 'fertilizer';

export type FarmTargetKind =
  | 'plot'
  | 'orchard'
  | 'beehive'
  | 'animal'
  | 'poi'
  | 'gate'
  | 'portal'
  | 'tractor'
  | 'helper'
  | 'scarecrow'
  | 'boat';

export type FarmPoiId =
  | FarmZoneId
  | FarmValleyZoneId
  | 'well'
  | 'bench'
  | 'tractor_depot'
  | 'helper_lodge'
  | 'scarecrow_hub'
  | 'floating_market'
  | 'merchant_boat';

export type FarmBarnTab = 'all' | 'poultry_coop' | 'cattle_pasture' | 'pig_pen' | 'goat_pen' | 'pond';

export type FarmQualityTier = CropQuality;

/** Authoritative snapshot alias imported from @cozy/game-data (zero drift across layers). */
export type FarmSnapshotData = FarmSnapshot;

export interface FarmNearbyTarget {
  kind: FarmTargetKind;
  /** plotIndex (0..75), orchard slot (0..5), beehive slot (0..3), animal/helper/boat id, or poiId */
  id: string | number;
  poiId?: FarmPoiId | string;
  label: string;
  sublabel?: string;
  actionHint?: string;
  worldX: number;
  worldY: number;
  distance?: number;
  meta?: Record<string, unknown>;
}

export interface FarmHelperMarker {
  helperId: FarmHelperId;
  mapKind: FarmMapKind;
  col: number;
  row: number;
  active: boolean;
}

export type FarmVfxKind =
  | 'till'
  | 'water'
  | 'plant'
  | 'harvest'
  | 'fertilize'
  | 'pet'
  | 'collect'
  | 'artisan'
  | 'unlock'
  | 'coin'
  | 'level_up'
  | 'order_complete'
  | 'tractor_sweep'
  | 'tractor_board'
  | 'tractor_refuel'
  | 'helper_work'
  | 'market_sale'
  | 'portal_warp';

export interface FarmVfxEvent {
  kind: FarmVfxKind;
  worldX?: number;
  worldY?: number;
  plotIndex?: number;
  plotIndices?: number[];
  sweepMode?: TractorSweepMode;
  mapKind?: FarmMapKind;
  text?: string;
  color?: string;
  quality?: FarmQualityTier;
}

export const FARM_VFX_EVENT = 'farm:vfx';
export const FARM_REFRESH_EVENT = 'farm:refresh';

export function emitFarmVfx(event: FarmVfxEvent): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<FarmVfxEvent>(FARM_VFX_EVENT, { detail: event }));
}

export function onFarmVfx(handler: (event: FarmVfxEvent) => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const listener = (ev: Event) => {
    const detail = (ev as CustomEvent<FarmVfxEvent>).detail;
    if (detail) handler(detail);
  };
  window.addEventListener(FARM_VFX_EVENT, listener);
  return () => window.removeEventListener(FARM_VFX_EVENT, listener);
}

export function emitFarmRefresh(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(FARM_REFRESH_EVENT));
}

export interface FarmFloatingReward {
  id: number;
  text: string;
  kind: 'coin' | 'xp' | 'fame' | 'item' | 'level';
  createdAt: number;
}

export type FarmInteractHandler = (
  target: FarmNearbyTarget,
  opts?: { inspect?: boolean; shiftKey?: boolean },
) => void;

export type FarmWalkHandler = (x: number, y: number, onArrive?: () => void, reachPx?: number) => void;

export interface FarmToolGuidance {
  message: string;
  suggestedSlot: number;
  suggestedLabel: string;
  expiresAt: number;
}

export interface FarmActiveToolInfo {
  slotIndex: number;
  tool: FarmToolId;
  itemId: string | null;
  aoeCount: number;
  label: string;
}

const PINNED_STORAGE_KEY = 'cozy.farm.pinnedSlots.v1';
const DEFAULT_PINNED_SLOTS: Record<number, string | null> = {
  4: 'seed_rice',
  5: 'seed_carrot',
  6: 'seed_tomato',
  7: 'seed_sunflower',
};

function loadPinnedSlots(): Record<number, string | null> {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_PINNED_SLOTS };
  try {
    const raw = localStorage.getItem(PINNED_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PINNED_SLOTS };
    const parsed = JSON.parse(raw) as Record<string, string | null>;
    return {
      4: parsed['4'] ?? DEFAULT_PINNED_SLOTS[4] ?? null,
      5: parsed['5'] ?? DEFAULT_PINNED_SLOTS[5] ?? null,
      6: parsed['6'] ?? DEFAULT_PINNED_SLOTS[6] ?? null,
      7: parsed['7'] ?? DEFAULT_PINNED_SLOTS[7] ?? null,
    };
  } catch {
    return { ...DEFAULT_PINNED_SLOTS };
  }
}

function savePinnedSlots(slots: Record<number, string | null>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(slots));
  } catch {
    // ignore storage errors
  }
}

function toolAoe(tool: 'hoe' | 'watering_can' | 'scythe', level: number): number {
  const def = FARM_TOOL_TIERS[tool].find((t) => t.tier === level);
  return def?.aoePlots ?? 1;
}

export function getActiveFarmTool(
  state: Pick<FarmUiState, 'activeSlot' | 'pinnedSlots' | 'activeFertilizerId' | 'snapshot'>,
): FarmActiveToolInfo {
  const tools = state.snapshot?.farm.tools ?? { hoe: 1, watering_can: 1, scythe: 1 };
  switch (state.activeSlot) {
    case 0:
      return { slotIndex: 0, tool: 'inspect', itemId: null, aoeCount: 1, label: 'Tương tác / Xem' };
    case 1:
      return {
        slotIndex: 1,
        tool: 'hoe',
        itemId: null,
        aoeCount: toolAoe('hoe', tools.hoe),
        label: `Cuốc đất (Lv.${tools.hoe})`,
      };
    case 2:
      return {
        slotIndex: 2,
        tool: 'watering_can',
        itemId: null,
        aoeCount: toolAoe('watering_can', tools.watering_can),
        label: `Bình tưới (Lv.${tools.watering_can})`,
      };
    case 3:
      return {
        slotIndex: 3,
        tool: 'scythe',
        itemId: null,
        aoeCount: toolAoe('scythe', tools.scythe),
        label: `Liềm thu hoạch (Lv.${tools.scythe})`,
      };
    case 8:
      return {
        slotIndex: 8,
        tool: 'fertilizer',
        itemId: state.activeFertilizerId ?? 'fertilizer_bio',
        aoeCount: 1,
        label: 'Bón phân',
      };
    default: {
      const itemId = state.pinnedSlots[state.activeSlot] ?? null;
      return {
        slotIndex: state.activeSlot,
        tool: 'seed',
        itemId,
        aoeCount: toolAoe('hoe', tools.hoe),
        label: itemId ? 'Gieo hạt' : 'Ô hạt giống trống',
      };
    }
  }
}

export function fertilizerTypeFromItemId(itemId: string | null): FertilizerType {
  if (itemId === 'fertilizer_worm') return 'worm';
  if (itemId === 'fertilizer_golden') return 'golden';
  return 'bio';
}

function sameNumberArray(a: readonly number[], b: readonly number[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function fallbackInteract(target: FarmNearbyTarget): void {
  const ui = useUi.getState();
  if (target.kind === 'plot') {
    const idx = Number(target.id);
    if (Number.isFinite(idx)) {
      ui.setActivePlotIndex(idx);
      ui.setPanel('farm-plot');
    }
    return;
  }
  if (target.kind === 'animal') {
    ui.setPanel('farm-barn');
    return;
  }
  if (target.kind === 'orchard' || target.kind === 'beehive') {
    ui.setPanel('farm-upgrades');
    return;
  }
  if (target.kind === 'tractor') {
    ui.setPanel('farm-tractor');
    return;
  }
  if (target.kind === 'helper' || target.kind === 'scarecrow') {
    ui.setPanel('farm-helpers');
    return;
  }
  if (target.kind === 'boat') {
    const boatId = (target.meta?.boatId ?? target.id) as MerchantBoatId | undefined;
    if (boatId) useFarmUi.getState().setActiveMarketBoatId(boatId);
    ui.setPanel('farm-market');
    return;
  }
  const poi = String(target.poiId ?? target.id);
  const panelMap: Record<string, Panel> = {
    farm_shop: 'farm-shop',
    shop_bac_sau: 'farm-shop',
    farm_warehouse: 'farm-silo',
    silo_warehouse: 'farm-silo',
    farm_artisan: 'farm-artisan',
    artisan_mill: 'farm-artisan',
    farm_orders: 'farm-orders',
    order_board: 'farm-orders',
    farm_shipping: 'farm-orders',
    shipping_bin: 'farm-orders',
    farm_homestead: 'farm-upgrades',
    homestead_house: 'farm-upgrades',
    farm_greenhouse: 'farm-upgrades',
    greenhouse: 'farm-upgrades',
    farm_orchard: 'farm-upgrades',
    orchard_grove: 'farm-upgrades',
    farm_apiary: 'farm-upgrades',
    apiary_yard: 'farm-upgrades',
    barn_poultry: 'farm-barn',
    poultry_coop: 'farm-barn',
    barn_goat: 'farm-barn',
    goat_pen: 'farm-barn',
    barn_pig: 'farm-barn',
    pig_pen: 'farm-barn',
    barn_cattle: 'farm-barn',
    cattle_pasture: 'farm-barn',
    farm_pond: 'farm-barn',
    aquaculture_pond: 'farm-barn',
    valley_tractor_depot: 'farm-tractor',
    tractor_depot: 'farm-tractor',
    valley_helper_lodge: 'farm-helpers',
    helper_lodge: 'farm-helpers',
    valley_scarecrow_hub: 'farm-helpers',
    scarecrow_hub: 'farm-helpers',
    valley_floating_market: 'farm-market',
    floating_market: 'farm-market',
    merchant_boat: 'farm-market',
    valley_flower_terrace: 'farm-upgrades',
    valley_highland_terrace: 'farm-upgrades',
  };
  const next = panelMap[poi];
  if (next) {
    ui.setPanel(next);
  }
}

export interface FarmUiState {
  snapshot: FarmSnapshotData | null;
  setSnapshot: (snapshot: FarmSnapshotData | null) => void;
  activeRoomOwnerId: string | null;
  setActiveRoomOwnerId: (ownerId: string | null) => void;
  activeFarmMap: FarmMapKind;
  setActiveFarmMap: (mapKind: FarmMapKind) => void;
  activeSlot: number;
  setActiveSlot: (slot: number) => void;
  pinnedSlots: Record<number, string | null>;
  pinSlotItem: (slotIndex: number, itemId: string | null) => void;
  activeFertilizerId: string | null;
  setActiveFertilizerId: (id: string | null) => void;
  toolGuidance: FarmToolGuidance | null;
  showToolGuidance: (guidance: Omit<FarmToolGuidance, 'expiresAt'> | null) => void;
  nearbyTarget: FarmNearbyTarget | null;
  setNearbyTarget: (target: FarmNearbyTarget | null) => void;
  hoveredPlotIndex: number | null;
  setHoveredPlotIndex: (plotIndex: number | null) => void;
  currentSubZone: string;
  setCurrentSubZone: (zoneId: string) => void;
  playerTilePos: { col: number; row: number } | null;
  setPlayerTilePos: (pos: { col: number; row: number } | null) => void;
  minimapOpen: boolean;
  setMinimapOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  barnFacilityFilter: FarmBarnTab;
  setBarnFacilityFilter: (tab: FarmBarnTab) => void;
  orderBoardTab: 'orders' | 'shipping';
  setOrderBoardTab: (tab: 'orders' | 'shipping') => void;
  upgradesTab: 'tools' | 'facilities' | 'zones' | 'orchard' | 'privacy';
  setUpgradesTab: (tab: 'tools' | 'facilities' | 'zones' | 'orchard' | 'privacy') => void;
  // Farm 3.0 Tractor, Helpers & Floating Market live state
  tractorDriving: boolean;
  setTractorDriving: (driving: boolean) => void;
  tractorTier: TractorTier;
  setTractorTier: (tier: TractorTier) => void;
  tractorMode: TractorSweepMode;
  setTractorMode: (mode: TractorSweepMode) => void;
  tractorScope: TractorSweepScope;
  setTractorScope: (scope: TractorSweepScope) => void;
  tractorSeedItemId: string | null;
  setTractorSeedItemId: (itemId: string | null) => void;
  tractorFertilizerType: FertilizerType | null;
  setTractorFertilizerType: (fert: FertilizerType | null) => void;
  tractorPreviewPlotIndices: number[];
  setTractorPreviewPlotIndices: (indices: number[]) => void;
  tractorCooldownUntilMs: number;
  setTractorCooldownUntilMs: (untilMs: number) => void;
  activeMarketBoatId: MerchantBoatId | null;
  setActiveMarketBoatId: (boatId: MerchantBoatId | null) => void;
  helperMarkers: FarmHelperMarker[];
  setHelperMarkers: (markers: FarmHelperMarker[]) => void;
  floatingRewards: FarmFloatingReward[];
  pushFloatingReward: (text: string, kind?: FarmFloatingReward['kind']) => void;
  interactHandler: FarmInteractHandler | null;
  registerInteractHandler: (fn: FarmInteractHandler | null) => void;
  walkHandler: FarmWalkHandler | null;
  registerWalkHandler: (fn: FarmWalkHandler | null) => void;
  requestFarmWalk: (x: number, y: number, onArrive?: () => void, reachPx?: number) => void;
  requestFarmInteract: (target: FarmNearbyTarget, opts?: { inspect?: boolean; shiftKey?: boolean }) => void;
  resetTransientSubMapState: () => void;
  resetFarmSession: () => void;
}

let rewardSeq = 1;
let guidanceTimer: number | undefined;

export const useFarmUi = create<FarmUiState>((set, get) => ({
  snapshot: null,
  setSnapshot: (snapshot) =>
    set((s) => ({
      snapshot,
      tractorTier: snapshot?.tractor?.tier ?? s.tractorTier,
    })),
  activeRoomOwnerId: null,
  setActiveRoomOwnerId: (activeRoomOwnerId) => {
    if (get().activeRoomOwnerId !== activeRoomOwnerId) {
      set({ activeRoomOwnerId });
    }
  },
  activeFarmMap: 'farm',
  setActiveFarmMap: (activeFarmMap) => {
    if (get().activeFarmMap !== activeFarmMap) {
      set({ activeFarmMap });
    }
  },
  activeSlot: 0,
  setActiveSlot: (slot) => {
    const clamped = Math.max(0, Math.min(8, Math.floor(slot)));
    if (get().activeSlot !== clamped) set({ activeSlot: clamped });
  },
  pinnedSlots: loadPinnedSlots(),
  pinSlotItem: (slotIndex, itemId) => {
    if (slotIndex < 4 || slotIndex > 7) return;
    const next = { ...get().pinnedSlots, [slotIndex]: itemId };
    savePinnedSlots(next);
    set({ pinnedSlots: next });
  },
  activeFertilizerId: 'fertilizer_bio',
  setActiveFertilizerId: (activeFertilizerId) => set({ activeFertilizerId }),
  toolGuidance: null,
  showToolGuidance: (guidance) => {
    if (guidanceTimer !== undefined && typeof window !== 'undefined') {
      window.clearTimeout(guidanceTimer);
      guidanceTimer = undefined;
    }
    if (!guidance) {
      set({ toolGuidance: null });
      return;
    }
    const expiresAt = Date.now() + 4500;
    set({ toolGuidance: { ...guidance, expiresAt } });
    if (typeof window !== 'undefined') {
      guidanceTimer = window.setTimeout(() => {
        guidanceTimer = undefined;
        set((s) =>
          s.toolGuidance && s.toolGuidance.expiresAt <= Date.now() + 50 ? { toolGuidance: null } : s,
        );
      }, 4500);
    }
  },
  nearbyTarget: null,
  setNearbyTarget: (target) => {
    const prev = get().nearbyTarget;
    if (
      prev === target ||
      (prev &&
        target &&
        prev.kind === target.kind &&
        prev.id === target.id &&
        prev.poiId === target.poiId &&
        prev.label === target.label &&
        prev.sublabel === target.sublabel)
    ) {
      return;
    }
    set({ nearbyTarget: target });
  },
  hoveredPlotIndex: null,
  setHoveredPlotIndex: (hoveredPlotIndex) => {
    if (get().hoveredPlotIndex !== hoveredPlotIndex) set({ hoveredPlotIndex });
  },
  currentSubZone: 'farm_yard',
  setCurrentSubZone: (zoneId) => {
    if (get().currentSubZone !== zoneId) set({ currentSubZone: zoneId });
  },
  playerTilePos: null,
  setPlayerTilePos: (pos) => {
    const prev = get().playerTilePos;
    if (prev === pos || (prev && pos && prev.col === pos.col && prev.row === pos.row)) return;
    set({ playerTilePos: pos });
  },
  minimapOpen: false,
  setMinimapOpen: (open) =>
    set((s) => ({ minimapOpen: typeof open === 'function' ? open(s.minimapOpen) : open })),
  barnFacilityFilter: 'all',
  setBarnFacilityFilter: (barnFacilityFilter) => set({ barnFacilityFilter }),
  orderBoardTab: 'orders',
  setOrderBoardTab: (orderBoardTab) => set({ orderBoardTab }),
  upgradesTab: 'tools',
  setUpgradesTab: (upgradesTab) => set({ upgradesTab }),
  tractorDriving: false,
  setTractorDriving: (tractorDriving) => {
    if (get().tractorDriving !== tractorDriving) set({ tractorDriving });
  },
  tractorTier: 0,
  setTractorTier: (tractorTier) => {
    if (get().tractorTier !== tractorTier) set({ tractorTier });
  },
  tractorMode: 'till',
  setTractorMode: (tractorMode) => {
    if (get().tractorMode !== tractorMode) set({ tractorMode });
  },
  tractorScope: 'bed',
  setTractorScope: (tractorScope) => {
    if (get().tractorScope !== tractorScope) set({ tractorScope });
  },
  tractorSeedItemId: 'seed_rice',
  setTractorSeedItemId: (tractorSeedItemId) => {
    if (get().tractorSeedItemId !== tractorSeedItemId) set({ tractorSeedItemId });
  },
  tractorFertilizerType: null,
  setTractorFertilizerType: (tractorFertilizerType) => set({ tractorFertilizerType }),
  tractorPreviewPlotIndices: [],
  setTractorPreviewPlotIndices: (indices) => {
    if (!sameNumberArray(get().tractorPreviewPlotIndices, indices)) {
      set({ tractorPreviewPlotIndices: [...indices] });
    }
  },
  tractorCooldownUntilMs: 0,
  setTractorCooldownUntilMs: (tractorCooldownUntilMs) => set({ tractorCooldownUntilMs }),
  activeMarketBoatId: null,
  setActiveMarketBoatId: (activeMarketBoatId) => set({ activeMarketBoatId }),
  helperMarkers: [],
  setHelperMarkers: (markers) => {
    const prev = get().helperMarkers;
    if (
      prev.length === markers.length &&
      prev.every(
        (m, i) =>
          m.helperId === markers[i]?.helperId &&
          m.mapKind === markers[i]?.mapKind &&
          m.col === markers[i]?.col &&
          m.row === markers[i]?.row &&
          m.active === markers[i]?.active,
      )
    ) {
      return;
    }
    set({ helperMarkers: markers });
  },
  floatingRewards: [],
  pushFloatingReward: (text, kind = 'coin') => {
    const id = rewardSeq++;
    set((s) => ({
      floatingRewards: [...s.floatingRewards.slice(-4), { id, text, kind, createdAt: Date.now() }],
    }));
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        set((s) => ({ floatingRewards: s.floatingRewards.filter((r) => r.id !== id) }));
      }, 1750);
    }
  },
  interactHandler: null,
  registerInteractHandler: (interactHandler) => set({ interactHandler }),
  walkHandler: null,
  registerWalkHandler: (walkHandler) => set({ walkHandler }),
  requestFarmWalk: (x, y, onArrive, reachPx) => {
    const handler = get().walkHandler;
    if (handler) {
      handler(x, y, onArrive, reachPx);
    } else if (onArrive) {
      onArrive();
    }
  },
  requestFarmInteract: (target, opts) => {
    const handler = get().interactHandler;
    if (handler) {
      handler(target, opts);
    } else {
      fallbackInteract(target);
    }
  },
  resetTransientSubMapState: () =>
    set({
      nearbyTarget: null,
      hoveredPlotIndex: null,
      playerTilePos: null,
      tractorPreviewPlotIndices: [],
      helperMarkers: [],
      toolGuidance: null,
      walkHandler: null,
    }),
  resetFarmSession: () =>
    set({
      activeRoomOwnerId: null,
      activeFarmMap: 'farm',
      nearbyTarget: null,
      hoveredPlotIndex: null,
      currentSubZone: 'farm_yard',
      playerTilePos: null,
      minimapOpen: false,
      tractorDriving: false,
      tractorPreviewPlotIndices: [],
      tractorCooldownUntilMs: 0,
      activeMarketBoatId: null,
      helperMarkers: [],
      floatingRewards: [],
      toolGuidance: null,
      walkHandler: null,
    }),
}));
