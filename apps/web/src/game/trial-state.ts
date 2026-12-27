import type { SoulId } from '@cozy/game-data';
import { create } from 'zustand';

/** What the bench shows of a soul that is only being tried on. */
export const useSoulTrial = create<{
  /** Whom they are, and whom they are about to become. */
  soul: SoulId | null;
  waits: SoulId | null;
  charge: number;
  plumes: number;
  speed: number;
  /** Which way they walk on the spot. */
  walks: number | null;
}>(() => ({ soul: null, waits: null, charge: 0, plumes: 0, speed: 1, walks: null }));
