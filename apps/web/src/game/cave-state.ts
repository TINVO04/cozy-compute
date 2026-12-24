import { create } from 'zustand';
import type { CaveEffectKind, CaveSnapshot } from '@cozy/game-data';
import { useUi } from '../lib/store';

export type CaveInteractableKind =
  'exit' | 'shop' | 'mystic' | 'gate' | 'ore' | 'chest' | 'shrine' | 'stairs' | 'spring';

export interface CaveInteractable {
  kind: CaveInteractableKind;
  label: string;
}

export interface CaveEffectFlash {
  kind: CaveEffectKind;
  at: number;
  label?: string;
}

export type CaveConfirmAction = 'retreat' | 'exit_town';
export type CaveConfirmReason = 'floor18' | null;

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
  shopTab: 'forge' | 'map';
  lastEffect: CaveEffectFlash | null;
  confirmAction: CaveConfirmAction | null;
  confirmReason: CaveConfirmReason;
  pendingNav: CavePendingNav | null;
  blessingOpen: boolean;
  setSnapshot: (snapshot: CaveSnapshot | null) => void;
  setPrompt: (prompt: string) => void;
  setNearInteractable: (near: CaveInteractable | null) => void;
  setShopTab: (tab: 'forge' | 'map') => void;
  setLastEffect: (fx: CaveEffectFlash | null) => void;
  setConfirmAction: (action: CaveConfirmAction | null, reason?: CaveConfirmReason) => void;
  requestLeaveForNavigation: (nav: CavePendingNav) => void;
  clearPendingNav: () => void;
  setBlessingOpen: (open: boolean) => void;
  reset: () => void;
}>((set) => ({
  snapshot: null,
  prompt: '',
  nearInteractable: null,
  shopTab: 'forge',
  lastEffect: null,
  confirmAction: null,
  confirmReason: null,
  pendingNav: null,
  blessingOpen: false,
  setSnapshot: (snapshot) => set({ snapshot }),
  setPrompt: (prompt) => set({ prompt }),
  setNearInteractable: (nearInteractable) => set({ nearInteractable }),
  setShopTab: (shopTab) => set({ shopTab }),
  setLastEffect: (lastEffect) => set({ lastEffect }),
  setConfirmAction: (confirmAction, confirmReason = null) =>
    set({
      confirmAction,
      confirmReason: confirmAction ? confirmReason : null,
      ...(confirmAction ? {} : { pendingNav: null }),
    }),
  requestLeaveForNavigation: (pendingNav) =>
    set({ confirmAction: 'exit_town', confirmReason: null, pendingNav }),
  clearPendingNav: () => set({ pendingNav: null, confirmAction: null, confirmReason: null }),
  setBlessingOpen: (blessingOpen) => set({ blessingOpen }),
  reset: () =>
    set({
      snapshot: null,
      prompt: '',
      nearInteractable: null,
      shopTab: 'forge',
      lastEffect: null,
      confirmAction: null,
      confirmReason: null,
      pendingNav: null,
      blessingOpen: false,
    }),
}));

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
