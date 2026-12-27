import {
  CAVE_BASE_MAX_HP,
  type CaveAccount,
  type CaveBag,
  SOULS,
  type Soul,
  type SoulId,
  type MartialEffect,
  type SwordHit,
} from '@cozy/game-data';
import { CaveCombat } from './cave-combat.js';
import type { Journey } from './cave-journey.js';
import type { Spot } from './cave-tricks.js';

/** Fire on the ground that is no danger to whoever lit it. */
export interface Embers {
  id: string;
  x: number;
  y: number;
  radius: number;
  until: number;
  next: number;
  damage: number;
}
export interface ActiveDodge {
  from: Spot;
  to: Spot;
  elapsed: number;
  duration: number;
}
export interface PendingDecoy extends Spot {
  detonateAt: number;
  radius: number;
  damage: number;
  /** The foes run after it. */
  lures?: boolean;
}
/** A page for the book: what was met, and which guardian has just fallen. */
export interface CaveLorePage {
  gems: string[];
  foes: string[];
  reactions: string[];
  cleared?: number;
  /** How deep in the Abyss that was. */
  depth?: number;
}
/** A finished challenge of the week, on its way to the board. */
export interface CaveWeekRun {
  week: string;
  ms: number;
  weapon: string;
}
export type PendingLoot = { requestId: string } & (
  | { action: 'loot'; item: 'potion'; quantity: number }
  | { action: 'bank'; bank: CaveBag }
  | { action: 'eat' }
  | { action: 'lore'; lore: CaveLorePage }
  | { action: 'weekly'; weekly: CaveWeekRun }
);

/** All that belongs to one traveller alone; what they share is the room's. */
export class Explorer {
  hp: number = CAVE_BASE_MAX_HP;
  account: CaveAccount | null = null;
  journey: Journey | null = null;
  combat: CaveCombat;
  /** The day `taken` is about. Each has their own: somebody who comes after midnight brings the new one. */
  dailyDateKey = '';
  /** Share of each room's haul taken today, by `region:room`. */
  readonly taken = new Map<string, number>();

  // What is on its way to the account.
  busy = false;
  tradeBusy = false;
  potionBusy = false;
  flushPromise: Promise<void> | null = null;
  pendingLoot: PendingLoot[] = [];
  pendingProgressFloor = 0;
  nextLootRetry = 0;
  usedPotionRequestIds = new Set<string>();

  // Blows.
  nextAction = 0;
  /** Blows on their way down. */
  blows: {
    at: number;
    hit: SwordHit;
    foe: string | null;
    angle: number;
    from?: Spot;
    seen?: boolean;
    /** How far the string of a bow was pulled, 0 to 1. */
    charge?: number;
    /** The last of a blow that comes down more than once. */
    last?: boolean;
    /** The shadow of one that has struck already. */
    echo?: boolean;
  }[] = [];
  /** The shot whose string is held back, and since when by the room's clock. */
  drawing: { hit: SwordHit; at: number } | null = null;
  /** A step ahead that belongs to a blow under way: when it begins, where to, and which blow. */
  rush: { at: number; angle: number; far: number; hit: SwordHit } | null = null;
  comboCount = 0;
  comboExpiresAt = 0;
  /** Blows of this chain, however long; `comboCount` stops at its most. */
  chained = 0;
  basicComboStep: 1 | 2 | 3 = 1;
  basicComboUntil = 0;
  /** Place in the chain of the light blow that may follow. */
  chainNext = 0;
  secretReadyAt = 0;
  /** When a heavy blow may bring out the gems again, for a weapon without a secret technique. */
  surgeReadyAt = 0;
  /** Whom they have become, until when, and when they can change again. One ultimate for every change. */
  changed: {
    id: SoulId;
    until: number;
    spent: boolean;
    /** Whether the one for the whole hall is spent, and the bite taken. */
    grand: boolean;
    ate: boolean;
    /** How full the gauge is. */
    charge: number;
    /** When the next health of its own comes. */
    mendAt: number;
  } | null = null;
  soulReadyAt = 0;
  /** Their feathers, by the foe they are in. */
  readonly plumes = new Map<string, number>();
  /** The hall sleeps until then, and what was done to everybody in it meanwhile. */
  dream: { until: number; hurt: Map<string, number> } | null = null;

  // Staying alive.
  shield = 0;
  /** Until then the golden shell shelters the player. */
  shelteredUntil = 0;
  dodge: ActiveDodge | null = null;
  dodgeCooldownUntil = 0;
  dodgeInvulnUntil = 0;
  lastDodgeAt = -10_000;
  slipped = false;
  lastCounterAt = -1000;
  lastVolley: number | undefined;
  potionCooldownUntil = 0;
  hazardNextTick = new Map<string, number>();
  /** How long somebody has been kneeling beside them, while they lie there. */
  helped = 0;

  // Gems at work.
  iceReadyAt = 0;
  riposte = false;
  sureNext = false;
  /** How much more the next blow does. */
  edge = 0;
  /** When the seal of ice holds off a blow again. */
  sealReadyAt = 0;
  /** A technique that was called for a moment too early. */
  queued: { skill: string; until: number } | null = null;
  arcWeight = 0;
  drunk = { since: 0, much: 0 };
  embers: Embers[] = [];
  decoys: PendingDecoy[] = [];

  /** A miner they dug out today sits at their camp. */
  miner = false;

  /** The haul of this room had been theirs before, and how often they have used what stands in it. */
  repeated = false;
  used = 0;

  /** On their way out of here, while the others go on. */
  leaving = false;

  /** What was chosen at the lift, while the others still think. */
  lift: 'home' | 'send' | 'carry' | null = null;

  constructor(
    public sessionId: string,
    public userId: string,
    tell: (effect: MartialEffect) => void,
  ) {
    this.combat = new CaveCombat(tell);
  }

  /** Whoever they are at the moment, if not themselves. */
  get soul(): Soul | null {
    return this.changed && SOULS[this.changed.id];
  }

  /** Everything that belongs to one room only. */
  forgetRoom() {
    this.combat.cancel();
    this.queued = null;
    this.edge = 0;
    this.dodge = null;
    this.dodgeInvulnUntil = 0;
    this.shelteredUntil = 0;
    this.blows = [];
    this.rush = null;
    this.drawing = null;
    this.basicComboStep = 1;
    this.basicComboUntil = 0;
    this.lastCounterAt = -1000;
    this.hazardNextTick.clear();
    this.embers = [];
    this.decoys = [];
    this.surgeReadyAt = 0;
    this.helped = 0;
    this.lift = null;
    this.plumes.clear();
    this.dream = null;
  }
}
