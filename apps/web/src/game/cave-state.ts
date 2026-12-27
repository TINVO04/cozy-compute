import { create } from 'zustand';
import { ART_SLOTS, type CaveEffectKind, type CaveSnapshot, type CaveSummary } from '@cozy/game-data';
import { useUi } from '../lib/store';

export type CaveInteractableKind =
  | 'exit'
  | 'piece'
  | 'shop'
  | 'mystic'
  | 'gate'
  | 'ore'
  | 'chest'
  | 'shrine'
  | 'stairs'
  | 'spring'
  | 'rift'
  | 'fire';

export interface CaveInteractable {
  kind: CaveInteractableKind;
  label: string;
}

export interface CaveEffectFlash {
  kind: CaveEffectKind;
  at: number;
  label?: string;
}

export type CaveShopTab = 'forge' | 'map' | 'arts' | 'week' | 'world' | 'kitchen' | 'book';
/** A guardian comes into its hall, or falls in it. */
export interface CaveShow {
  kind: 'enter' | 'fall' | 'soul' | 'grand';
  name: string;
  /** Tells one from the next. */
  id: number;
}
export type CaveConfirmAction = 'retreat' | 'exit_town';

export interface CavePendingNav {
  title?: string;
  body?: string;
  confirmLabel?: string;
  run: () => void;
}

export const useCave = create<{
  snapshot: CaveSnapshot | null;
  prompt: string;
  nearInteractable: CaveInteractable | null;
  shopTab: CaveShopTab;
  /** The region the gate shows first, for whoever was sent there to look for something. */
  gateRegion: number | null;
  lastEffect: CaveEffectFlash | null;
  confirmAction: CaveConfirmAction | null;
  pendingNav: CavePendingNav | null;
  offerOpen: boolean;
  /** The offer put off for later, by its id. */
  dismissedOffer: string | null;
  summary: CaveSummary | null;
  show: CaveShow | null;
  setSnapshot: (snapshot: CaveSnapshot | null) => void;
  setPrompt: (prompt: string) => void;
  setNearInteractable: (near: CaveInteractable | null) => void;
  setShopTab: (tab: CaveShopTab) => void;
  setGateRegion: (region: number | null) => void;
  setLastEffect: (fx: CaveEffectFlash | null) => void;
  setConfirmAction: (action: CaveConfirmAction | null) => void;
  requestLeaveForNavigation: (nav: CavePendingNav) => void;
  clearPendingNav: () => void;
  setOfferOpen: (open: boolean) => void;
  setDismissedOffer: (id: string | null) => void;
  setSummary: (summary: CaveSummary | null) => void;
  reset: () => void;
}>((set) => ({
  snapshot: null,
  prompt: '',
  nearInteractable: null,
  shopTab: 'forge',
  gateRegion: null,
  lastEffect: null,
  confirmAction: null,
  pendingNav: null,
  offerOpen: false,
  dismissedOffer: null,
  summary: null,
  show: null,
  setSnapshot: (snapshot) => set({ snapshot }),
  setPrompt: (prompt) => set({ prompt }),
  setNearInteractable: (nearInteractable) => set({ nearInteractable }),
  setShopTab: (shopTab) => set({ shopTab }),
  setGateRegion: (gateRegion) => set({ gateRegion }),
  setLastEffect: (lastEffect) => set({ lastEffect }),
  setConfirmAction: (confirmAction) =>
    set({
      confirmAction,
      ...(confirmAction ? {} : { pendingNav: null }),
    }),
  requestLeaveForNavigation: (pendingNav) => set({ confirmAction: 'exit_town', pendingNav }),
  clearPendingNav: () => set({ pendingNav: null, confirmAction: null }),
  setOfferOpen: (offerOpen) => set({ offerOpen }),
  setDismissedOffer: (dismissedOffer) => set({ dismissedOffer }),
  setSummary: (summary) => set({ summary }),
  reset: () =>
    set({
      snapshot: null,
      prompt: '',
      nearInteractable: null,
      shopTab: 'forge',
      lastEffect: null,
      confirmAction: null,
      pendingNav: null,
      offerOpen: false,
      dismissedOffer: null,
      summary: null,
      show: null,
    }),
}));

/** Opens what stands at the camp: the smith has the forge, everything else is at the gate. */
export function openCamp(tab: CaveShopTab, region: number | null = null) {
  useCave.setState({ shopTab: tab, gateRegion: region });
  useUi.getState().setPanel(tab === 'forge' ? 'cave-shop' : 'cave-gate');
}

/** What walking out of the cave costs just now. */
export function leavingCosts(
  state: (Pick<CaveSnapshot, 'trip' | 'cleared'> & Partial<Pick<CaveSnapshot, 'hp' | 'raid'>>) | null,
): string {
  if (state?.raid) return 'Bạn không mất gì. Cửa điện còn mở thì vẫn quay lại đánh tiếp được.';
  if (!state?.trip) return 'Khoáng sản vẫn ở trong kho, bán được tại Balo hoặc khi quay lại.';
  if (state.trip.week)
    return state.trip.week.ms === null
      ? 'Bỏ thử thách lúc này thì lần này không tính giờ. Đồ của bạn không mất gì.'
      : 'Giờ của bạn đã được ghi lại rồi.';
  if ((state.hp ?? 1) <= 0)
    return 'Bạn đang gục. Bỏ về lúc này mất một nửa mỗi loại đồ trong túi, còn đồng đội vẫn đi tiếp.';
  return state.cleared
    ? 'Bỏ dở chuyến đi lúc này mất một phần tư mỗi loại đồ trong túi. Ngọc đang khảm sẽ tan.'
    : 'Phòng này chưa xong. Bỏ đi lúc này mất một nửa mỗi loại đồ trong túi. Ngọc đang khảm sẽ tan.';
}

/**
 * Guards global room-jump actions (DailyQuests, Apartments, CommunityBoard, PlayerCard)
 * when the player is actively inside a Hang Ngọc combat floor (floor > 0), routing through
 * CaveHud's arming-guarded ConfirmDialog instead of silently pulling them out mid-run.
 */
export function guardCaveNavigation(run: () => void, opts?: { destinationLabel?: string }): void {
  const roomKind = useUi.getState().room.kind;
  const floor = useCave.getState().snapshot?.floor ?? 0;
  if (roomKind === 'cave' && floor > 0) {
    const dest = opts?.destinationLabel ?? 'khu vực khác';
    useCave.getState().requestLeaveForNavigation({
      title: `Rời Hang Ngọc để đến ${dest}?`,
      confirmLabel: 'Rời Hang Ngọc',
      run,
    });
    return;
  }
  run();
}

/** How many of the four places hold a technique here: a key without one keeps doing what it always does. */
export const skillsAtHand = (room: string): number =>
  room === 'cave' ? (useCave.getState().snapshot?.combat?.set.length ?? 0) : ART_SLOTS;
