/**
 * The challenge of the week: one and the same expedition for everybody, against the clock. Whatever weapon is taken along
 * is brought to the same strength, so only the way somebody fights counts.
 */
import { GEM_ELEMENT_IDS, type GemElement } from './cave-gems.js';
import { CAVE_REGIONS, TRIP_ROOMS, type CaveDoor, type CaveGoal } from './cave-trip.js';
import { getBienHoaDateKey, getCaveWeapon, type CaveWeapon } from './cave.js';
import { weaponFamily } from './items.js';
import { BOW_DRAW, drawnShot, isDrawnShot, swordHit, WEAPON_WEIGHS } from './sword-hits.js';
import { swordStyle } from './sword-styles.js';

/** Potions everybody gets for it; one's own stay in the bag. */
export const WEEK_FLASKS = 3;
/** Essence for the first time one gets through it in a week. */
export const WEEK_ESSENCE = 30;
/** Nobody goes down before they have beaten the first guardian. */
export const WEEK_FROM_FLOOR = 3;
export const WEEK_TITLE = { title: 'Kẻ Vượt Thử Thách', fame: 20 };
/** For the first three of a week, once it is over. */
export const WEEK_PLACES = [
  { title: 'Quán Quân Hang Tuần', fame: 30 },
  { title: 'Á Quân Hang Tuần', fame: 20 },
  { title: 'Quý Quân Hang Tuần', fame: 10 },
] as const;

export interface CaveWeekBoard {
  week: string;
  /** One's own best time, and which place that is. */
  mine: { ms: number; place: number } | null;
  finishers: number;
  top: { name: string; weapon: CaveWeapon; ms: number }[];
  /** Who was first the week before. */
  last: string | null;
}

/** The Monday, in Biên Hòa, on which the week of this moment began. */
export function caveWeekKey(timestamp = Date.now()): string {
  const day = Date.parse(`${getBienHoaDateKey(timestamp)}T00:00:00Z`);
  const sinceMonday = (new Date(day).getUTCDay() + 6) % 7;
  return new Date(day - sinceMonday * 86_400_000).toISOString().slice(0, 10);
}
export const weekBefore = (key: string): string =>
  new Date(Date.parse(`${key}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);

/** Chance that always falls the same way for the same words. */
export function seededRng(words: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < words.length; i++) h = Math.imul(h ^ words.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Where the week leads. Never into the first region, which everybody knows by heart, and never twice running. */
export function weeklyTrip(key: string): { region: number; element: GemElement; doors: CaveDoor[] } {
  const week = Math.floor(Date.parse(`${key}T00:00:00Z`) / (7 * 86_400_000));
  const rng = seededRng(`trip:${key}`);
  // Rooms that take as long as one needs, not as long as a clock says.
  const goal = (): CaveGoal => (rng() < 0.5 ? 'waves' : 'nests');
  const middle: Omit<CaveDoor, 'id'>[] = [
    { kind: 'hunt', goal: 'nests' },
    { kind: 'hunt', goal: goal() },
  ];
  middle.splice(Math.floor(rng() * 3), 0, { kind: 'elite' });
  const doors: Omit<CaveDoor, 'id'>[] = [
    { kind: 'hunt', goal: 'waves' },
    ...middle,
    { kind: 'rest' },
    { kind: 'boss' },
  ];
  return {
    region: 2 + (Math.abs(week * 2) % (CAVE_REGIONS.length - 1)),
    element: GEM_ELEMENT_IDS[Math.floor(rng() * GEM_ELEMENT_IDS.length)]!,
    doors: doors.slice(0, TRIP_ROOMS).map((d) => ({ id: 'door-0', ...d })),
  };
}

/** How much of its own damage a weapon deals in a second of plain blows. */
const PACES = new Map<CaveWeapon, number>();
export function weaponPace(weapon: CaveWeapon): number {
  const known = PACES.get(weapon);
  if (known !== undefined) return known;
  const found = pace(weapon);
  PACES.set(weapon, found);
  return found;
}
function pace(weapon: CaveWeapon): number {
  const { swordItemId } = getCaveWeapon(weapon);
  const hits = (swordStyle(swordItemId)?.chain ?? []).map((act) => {
    const hit = swordHit(swordItemId, act)!;
    const power = (isDrawnShot(swordItemId, act) ? drawnShot(hit, 1) : hit).power * hit.lands.length;
    // Whoever draws a bow all the way waits for it.
    const ms = isDrawnShot(swordItemId, act) ? BOW_DRAW.full + hit.pace - hit.lands[0]! : hit.pace;
    return { power: power * (hit.returns ? 2 : 1), ms };
  });
  const ms = hits.reduce((sum, h) => sum + h.ms, 0);
  return ms ? (hits.reduce((sum, h) => sum + h.power, 0) * 1000) / ms : 1.5;
}

const mightOf = (weapon: CaveWeapon): number =>
  WEAPON_WEIGHS[weaponFamily(getCaveWeapon(weapon).swordItemId)].might;

/** What one plain blow is worth in the challenge: any weapon does in a second what the one meant for the region does. */
export function weeklyDamage(weapon: CaveWeapon, region: number): number {
  const meant = CAVE_REGIONS[region - 1]!.biome.recommendedWeapon;
  // The same strength for all, and on top what each kind pays or gets for the way it is fought with.
  return Math.round(((getCaveWeapon(meant).damage * pace(meant) * mightOf(weapon)) / pace(weapon)) * 10) / 10;
}

/** 4:07,3 */
export function clockText(ms: number): string {
  const tenths = Math.floor(ms / 100);
  const s = Math.floor(tenths / 10);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')},${tenths % 10}`;
}
