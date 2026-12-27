/**
 * Every evening one of the guardians wakes in a hall of its own behind the gate of the cave. Everybody who wants to fight it
 * goes there together; nobody else hears of it. It is fought with all that one fights with in the cave.
 */
import { CAVE_REGIONS, guardianName, temperPower } from './cave-trip.js';
import { CAVE_EXIT, getBienHoaDateKey, type CaveWeapon } from './cave.js';
import { weeklyDamage } from './cave-week.js';

export const WORLD_BOSS = {
  /** By the clock of Biên Hòa; the hall opens so long before, and it goes to sleep again by itself. */
  hour: 20,
  warnMs: 10 * 60_000,
  staysMs: 12 * 60_000,
  /** For so long at the end it gives everything it has. */
  lastMs: 2 * 60_000,
  /** What one fighter alone has to do, and how much of that comes with each more. */
  health: 44_000,
  /** Some are easier to get at than others, so they have more to lose. */
  tough: [1, 1.2, 1, 1.3, 1.1, 0.95],
  perFriend: 0.8,
  /** How much harder it bites than the last guardian of the cave does. */
  bite: 0.72,
  /** Potions for everybody; one's own stay in the bag. */
  flasks: 4,
  /** Gems everybody chooses before the fight, on top of those they are given. */
  picks: 2,
  /** Essence for everybody who took a real part in it. */
  essence: 25,
  part: 0.12,
} as const;
export const WORLD_BOSS_TITLE = { title: 'Người Giữ Hang', fame: 30 } as const;

/** What it does because there are many of them. */
export const RAID = {
  /** Something falls on one of them that only several can bear together. */
  gather: { warnMs: 4600, r: 112, shared: 0.16, alone: 0.92 },
  /** Several of them carry something that hurts whoever is near. */
  scatter: { warnMs: 3800, r: 98, own: 0.12, others: 0.42 },
  marksEveryMs: 13_500,
  /** At these shares of its health it hides behind a ward, held up by pillars. */
  wardAt: [0.6, 0.3],
  /** Once a ward is gone it never gets back to more than this above it: what was won stays won. */
  wardKeeps: 0.08,
  ward: { ms: 32_000, takes: 0.08, heals: 0.0035, bursts: 0.5, downMs: 5200 },
  pillarHealth: 0.045,
  servantsEveryMs: 34_000,
  /** Whoever lies there gets up by themselves after so long, and longer each time. */
  upMs: 10_000,
  upLongerMs: 6000,
  /** Only so often; after that somebody has to come and help. */
  upTimes: 3,
  /** When nobody stands any more: so long, and so much of its health comes back. */
  allDownMs: 4000,
  allDownHeals: 0.06,
} as const;

/** How many have to stand together, so that it is borne by all of them. */
export const gatherNeeds = (standing: number): number =>
  Math.max(1, Math.min(6, standing, 2 + Math.floor(Math.max(0, standing - 2) / 3)));
/** What each of those who stand there loses of their full health. */
export function gatherHurts(inside: number, needs: number): number {
  const { shared, alone } = RAID.gather;
  if (inside >= needs || needs < 2) return shared;
  return shared + ((alone - shared) * (needs - inside)) / (needs - 1);
}
export const pillarCount = (fighters: number): number => Math.min(6, 2 + Math.floor(fighters / 2.5));

/** Whose turn it is: each of the six once in six days. */
export function worldBossOf(dateKey: string): { region: number; name: string } {
  const day = Math.floor(Date.parse(`${dateKey}T00:00:00Z`) / 86_400_000);
  const region = (((day * 5) % CAVE_REGIONS.length) + CAVE_REGIONS.length) % CAVE_REGIONS.length;
  return { region: region + 1, name: guardianName(region + 1) };
}
/** When it comes on the day of this moment. Biên Hòa is seven hours ahead all the year round. */
export const worldBossComes = (now: number): number =>
  Date.parse(`${getBienHoaDateKey(now)}T00:00:00Z`) + (WORLD_BOSS.hour - 7) * 3_600_000;

export interface WorldBossTurn {
  /** What the evening is counted by. */
  day: string;
  region: number;
  opens: number;
  comes: number;
  ends: number;
}
/** The fight that is on, or the next one. For trying it out it may come every so many minutes. */
export function worldBossTurn(now: number, everyMin = 0): WorldBossTurn {
  if (everyMin) {
    const each = everyMin * 60_000;
    const at = (turn: number): WorldBossTurn => {
      const opens = turn * each;
      const comes = opens + Math.min(60_000, each / 4);
      const day = `${getBienHoaDateKey(opens)}#${turn}`;
      return {
        day,
        region: 1 + (turn % 6),
        opens,
        comes,
        ends: Math.min(comes + WORLD_BOSS.staysMs, opens + each),
      };
    };
    const turn = at(Math.floor(now / each));
    return now < turn.ends ? turn : at(Math.floor(now / each) + 1);
  }
  const on = (time: number): WorldBossTurn => {
    const [day, comes] = [getBienHoaDateKey(time), worldBossComes(time)];
    const { region } = worldBossOf(day);
    return { day, region, opens: comes - WORLD_BOSS.warnMs, comes, ends: comes + WORLD_BOSS.staysMs };
  };
  const tonight = on(now);
  return now < tonight.ends ? tonight : on(now + 86_400_000);
}
/** What the gate says about it. `now` is the clock of the room. */
export interface WorldBossGate extends WorldBossTurn {
  now: number;
  /** It has fallen already. */
  over: boolean;
}
/** The way back to the camp. */
export const WORLD_BOSS_DOOR = { ...CAVE_EXIT, r: 84 } as const;

/**
 * What one plain blow is worth there: every weapon does as much in a second, so somebody new counts as much as anybody.
 * What has been put into tempering it counts on top.
 */
export const worldDamage = (weapon: CaveWeapon, temper: number): number =>
  Math.round(weeklyDamage(weapon, CAVE_REGIONS.length) * temperPower(temper) * 10) / 10;

/** Something that hangs over one of them, and goes where they go. */
export interface RaidMark {
  id: number;
  kind: 'gather' | 'scatter';
  /** Whom it follows. */
  sid: string;
  x: number;
  y: number;
  r: number;
  from: number;
  at: number;
  /** For what has to be borne together: how many it takes, and how many are there. */
  needs?: number;
  inside?: number;
}
/** What the travellers see of the evening beside what they see in any hall of a guardian. */
export interface RaidView {
  /** Announced, there, fallen, or gone without a fall. */
  phase: 'soon' | 'fight' | 'fallen' | 'gone';
  region: number;
  name: string;
  /** When it comes, or when it goes away again. */
  until: number;
  /** It gives everything it has. */
  rage: boolean;
  fighters: number;
  /** What oneself has done of it all, 0 to 1. */
  share: number;
  top: { name: string; share: number }[];
  /** Those who lie there. */
  down: number;
  marks: RaidMark[];
  ward: { until: number; from: number; of: number; pillars: { id: string; x: number; y: number }[] } | null;
  /** While one lies there oneself: when one gets up without help. */
  upAt: number | null;
  /** What one plain blow does here. */
  damage: number;
}
