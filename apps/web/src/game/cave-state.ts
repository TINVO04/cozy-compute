import { create } from 'zustand';
import type { CaveEffectKind, CaveSnapshot } from '@cozy/game-data';

export type CaveInteractableKind =
  'exit' | 'shop' | 'gate' | 'ore' | 'chest' | 'shrine' | 'stairs' | 'spring';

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

export const useCave = create<{
  snapshot: CaveSnapshot | null;
  prompt: string;
  nearInteractable: CaveInteractable | null;
  shopTab: 'forge' | 'map';
  lastEffect: CaveEffectFlash | null;
  confirmAction: CaveConfirmAction | null;
  blessingOpen: boolean;
  setSnapshot: (snapshot: CaveSnapshot | null) => void;
  setPrompt: (prompt: string) => void;
  setNearInteractable: (near: CaveInteractable | null) => void;
  setShopTab: (tab: 'forge' | 'map') => void;
  setLastEffect: (fx: CaveEffectFlash | null) => void;
  setConfirmAction: (action: CaveConfirmAction | null) => void;
  setBlessingOpen: (open: boolean) => void;
  reset: () => void;
}>((set) => ({
  snapshot: null,
  prompt: '',
  nearInteractable: null,
  shopTab: 'forge',
  lastEffect: null,
  confirmAction: null,
  blessingOpen: false,
  setSnapshot: (snapshot) => set({ snapshot }),
  setPrompt: (prompt) => set({ prompt }),
  setNearInteractable: (nearInteractable) => set({ nearInteractable }),
  setShopTab: (shopTab) => set({ shopTab }),
  setLastEffect: (lastEffect) => set({ lastEffect }),
  setConfirmAction: (confirmAction) => set({ confirmAction }),
  setBlessingOpen: (blessingOpen) => set({ blessingOpen }),
  reset: () =>
    set({
      snapshot: null,
      prompt: '',
      nearInteractable: null,
      shopTab: 'forge',
      lastEffect: null,
      confirmAction: null,
      blessingOpen: false,
    }),
}));
