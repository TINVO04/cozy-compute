import { weaponFamily, type WeaponFamily } from './items.js';
import { isWalkable } from './movement.js';
import type { Rect } from './map.js';
import { swordStyle, type SwordAct } from './sword-styles.js';

/** How long each blow keeps the sword busy, in ms: the `link` of the motion, which a test holds it to. */
export const SWORD_PACE: Record<SwordAct, number> = {
  tre1: 368,
  tre2: 368,
  tre3: 544,
  iro1: 270,
  iro2: 250,
  iro3: 300,
  iro4: 480,
  cry1: 200,
  cry2: 230,
  cry3: 260,
  cry4: 500,
  cry5: 480,
  anc1: 360,
  anc2: 350,
  anc3: 380,
  anc4: 500,
  anc5: 920,
  fla1: 230,
  fla2: 210,
  fla3: 240,
  fla4: 260,
  fla5: 360,
  fla6: 840,
  fla7: 2520,
  fro1: 210,
  fro2: 220,
  fro3: 250,
  fro4: 240,
  fro5: 330,
  fro6: 560,
  fro7: 1000,
  fro8: 2400,
  thu1: 280,
  thu2: 330,
  thu3: 290,
  thu4: 500,
  thu5: 960,
  thu6: 2300,
  riu1: 540,
  riu2: 500,
  riu3: 700,
  riu4: 920,
  riu5: 2360,
  dao1: 240,
  dao2: 250,
  dao3: 340,
  dao4: 580,
  dao5: 840,
  dao6: 2300,
  khi1: 340,
  khi2: 320,
  khi3: 540,
  khi4: 860,
  khi5: 2100,
  tru1: 380,
  tru2: 540,
  tru3: 400,
  tru4: 880,
  tru5: 2400,
  cun1: 460,
  cun2: 460,
  cun3: 480,
  cun4: 980,
  cun5: 2200,
};
/** When the edge of each blow comes down, in ms from its start: the moment the motion strikes, held to it by the same test. */
export const SWORD_LANDS: Record<SwordAct, readonly number[]> = {
  tre1: [276],
  tre2: [276],
  tre3: [473],
  iro1: [240],
  iro2: [220],
  iro3: [250],
  iro4: [400],
  cry1: [180],
  cry2: [200],
  cry3: [230],
  cry4: [200, 440],
  cry5: [380],
  anc1: [320],
  anc2: [310],
  anc3: [330],
  anc4: [420],
  anc5: [320, 820],
  fla1: [200],
  fla2: [190],
  fla3: [200],
  fla4: [230],
  fla5: [280],
  fla6: [360, 760],
  fla7: [2200],
  fro1: [190],
  fro2: [190],
  fro3: [220],
  fro4: [200],
  fro5: [300],
  fro6: [480],
  fro7: [380, 940],
  fro8: [2040],
  thu1: [210],
  thu2: [270],
  thu3: [220],
  thu4: [180, 420],
  thu5: [440, 850],
  thu6: [1840],
  riu1: [470],
  riu2: [410],
  riu3: [500],
  riu4: [660],
  riu5: [1860],
  dao1: [200],
  dao2: [210],
  dao3: [280],
  dao4: [200, 520],
  dao5: [720],
  dao6: [270, 510, 780, 1460, 1900],
  khi1: [280],
  khi2: [260],
  khi3: [460],
  khi4: [720],
  khi5: [],
  tru1: [270],
  tru2: [460],
  tru3: [270],
  tru4: [700],
  tru5: [1980],
  cun1: [380],
  cun2: [380],
  cun3: [380],
  cun4: [900],
  cun5: [],
};

/** What a blow does where it can hurt somebody. */
export interface SwordHit {
  kind: 'light' | 'heavy' | 'secret';
  /** Place in the chain, for the light ones; the last one sweeps. */
  step: 1 | 2 | 3;
  /** When the edge comes down, in ms from the start. A secret technique comes down more than once. */
  lands: readonly number[];
  /** How soon the next blow may follow. */
  pace: number;
  /** Share of the sword's own damage each time it comes down. Slow blows hit harder, so none is a waste of time. */
  power: number;
  reach: number;
  /** Half the angle it sweeps, in radians. */
  arc: number;
  /** How many it can hit at once. */
  most: number;
  /** A thrust or a shot: it only hurts within this far of the line it goes along, and `arc` does not count. */
  line?: number;
  /** A shot: how fast it goes, in dots a second. It hurts when it gets there. */
  flies?: number;
  /** For this long afterwards, in ms, whoever struck it is hurt only half as much. */
  guards?: number;
}

/** A blow every so often does the plain damage of the sword. */
const EVEN_PACE = 450;
type Shape = Partial<
  Pick<SwordHit, 'lands' | 'power' | 'reach' | 'arc' | 'most' | 'line' | 'flies' | 'guards'>
>;
const SECRETS: Partial<Record<SwordAct, Shape & Pick<Required<Shape>, 'lands' | 'power' | 'reach' | 'arc'>>> =
  {
    // The dragon breaks out of the ground, then goes round its master twice.
    fla7: { lands: [2200, 2450, 2700], power: 2, reach: 200, arc: Math.PI },
    // The blades of ice fly where the sword points.
    fro8: { lands: [2130, 2300, 2470], power: 2.1, reach: 230, arc: 1.35 },
    // Lightning, three times over, on everybody around.
    thu6: { lands: [1880, 2080, 2280], power: 2, reach: 210, arc: Math.PI },
    // One blow that splits the ground, and the ground closing again.
    riu5: { lands: [1950, 2250], power: 3.1, reach: 210, arc: 1.3 },
    // A dance: every turn cuts.
    dao6: { lands: [270, 510, 780, 1120, 1460, 1900], power: 0.95, reach: 140, arc: Math.PI },
    // The shell opens, and shelters its master for a while.
    khi5: { lands: [980, 1500, 2050], power: 1.7, reach: 150, arc: Math.PI, guards: 7000 },
    // Stars fall on whoever is near.
    tru5: { lands: [1850, 2050, 2250, 2450], power: 1.5, reach: 300, arc: Math.PI },
    // Arrows come down out of the clouds ahead.
    cun5: { lands: [1850, 2000, 2150, 2300], power: 1.5, reach: 320, arc: 1.25 },
  };

/** What sets a kind of weapon apart from a sword, for light and heavy blows, and for single ones. */
const FAMILIES: Record<WeaponFamily, { light: Shape; heavy: Shape }> = {
  sword: { light: {}, heavy: {} },
  // Keeps them at a distance and runs through a whole row.
  spear: { light: { reach: 138, line: 26, most: 3 }, heavy: { reach: 172, line: 32, most: 5 } },
  axe: { light: { reach: 104, arc: 1.45, most: 3 }, heavy: { reach: 132, arc: 1.6, most: 6 } },
  twin: { light: { reach: 88 }, heavy: { reach: 104 } },
  shield: { light: { reach: 90 }, heavy: { reach: 112 } },
  // From afar, so it is worth a little less.
  staff: {
    light: { reach: 270, line: 24, flies: 430, most: 1 },
    heavy: { reach: 126, arc: Math.PI, most: 8 },
  },
  bow: {
    light: { reach: 310, line: 18, flies: 720, most: 1 },
    heavy: { reach: 350, line: 24, flies: 900, most: 6 },
  },
};
const AFAR = 0.85;
const OWN: Partial<Record<SwordAct, Shape>> = {
  // Sweeps of the spear take in whoever stands beside.
  thu2: { reach: 122, line: undefined, arc: 1.35 },
  thu3: { reach: 122, line: undefined, arc: 1 },
  // The turn goes all the way round.
  riu3: { arc: Math.PI, most: 5 },
};

/** What `act` does with this sword, or null when the sword does not know it. */
export function swordHit(sword: string, act: string): SwordHit | null {
  const style = swordStyle(sword);
  if (!style) return null;
  const pace = SWORD_PACE[act as SwordAct];
  const family = FAMILIES[weaponFamily(sword)];
  const secret = SECRETS[act as SwordAct];
  if (style.secret?.act === act && secret) return { kind: 'secret', step: 3, pace, most: 12, ...secret };
  if (style.heavy === act)
    return shaped(
      {
        kind: 'heavy',
        step: 3,
        lands: SWORD_LANDS[act],
        pace,
        power: (1.6 * pace) / EVEN_PACE,
        reach: 124,
        arc: 1.3,
        most: 3,
      },
      family.heavy,
      OWN[act as SwordAct],
    );
  const at = (style.chain as readonly string[]).indexOf(act);
  if (at < 0) return null;
  const last = at === style.chain.length - 1;
  return shaped(
    {
      kind: 'light',
      step: last ? 3 : at === 0 ? 1 : 2,
      lands: SWORD_LANDS[act as SwordAct],
      pace,
      power: ((last ? 1.25 : 1.05) * pace) / EVEN_PACE,
      reach: last ? 108 : 94,
      arc: 1.15,
      most: last ? 2 : 1,
    },
    family.light,
    OWN[act as SwordAct],
  );
}
/** A blow of a sword made into one of another weapon. Coming down more than once shares its power out. */
function shaped(hit: SwordHit, ...shapes: (Shape | undefined)[]): SwordHit {
  const out: SwordHit = Object.assign({}, hit, ...shapes);
  out.power *= (out.flies ? AFAR : 1) / out.lands.length;
  return out;
}
/** Whether somebody at `to` is in the way of a blow struck from `from` towards `angle`. */
export function inTheWay(
  hit: Pick<SwordHit, 'reach' | 'arc' | 'line'>,
  from: { x: number; y: number },
  to: { x: number; y: number },
  angle: number,
): boolean {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  if (Math.hypot(dx, dy) > hit.reach) return false;
  if (hit.line === undefined) return angleApart(Math.atan2(dy, dx), angle) <= hit.arc;
  const ahead = dx * Math.cos(angle) + dy * Math.sin(angle);
  return ahead >= -10 && Math.abs(dy * Math.cos(angle) - dx * Math.sin(angle)) <= hit.line + 14;
}

/** Down, left, right, up. */
const FACING = [Math.PI / 2, Math.PI, 0, -Math.PI / 2] as const;
export const facingAngle = (dir: number): number => FACING[dir] ?? FACING[0];
/** The smallest angle between two directions. */
export const angleApart = (a: number, b: number): number =>
  Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** Whom a blow is meant for: the nearest within reach on the side it is aimed at, or else the nearest of all. */
export function aimAt<T extends { x: number; y: number; hp: number }>(
  from: { x: number; y: number },
  foes: readonly T[],
  reach: number,
  dir?: number,
): T | null {
  const far = (e: T) => Math.hypot(e.x - from.x, e.y - from.y);
  const near = foes.filter((e) => e.hp > 0 && far(e) <= reach).sort((a, b) => far(a) - far(b));
  const ahead =
    dir === undefined
      ? undefined
      : near.find((e) => angleApart(Math.atan2(e.y - from.y, e.x - from.x), facingAngle(dir)) <= Math.PI / 3);
  return ahead ?? near[0] ?? null;
}

/** How far a shot gets before rock stops it. */
export function clearWay(
  from: { x: number; y: number },
  angle: number,
  reach: number,
  blockers: Rect[],
): number {
  for (let d = 16; d < reach; d += 12)
    if (!isWalkable(from.x + Math.cos(angle) * d, from.y + Math.sin(angle) * d, blockers)) return d;
  return reach;
}

/** Whom a shot is meant for: somebody it can get to, and only if there is nobody like that, whoever is behind the rock. */
export function aimShot<T extends { x: number; y: number; hp: number }>(
  from: { x: number; y: number },
  foes: readonly T[],
  reach: number,
  dir: number | undefined,
  blockers: Rect[],
): T | null {
  const open = foes.filter((e) => {
    const far = Math.hypot(e.x - from.x, e.y - from.y);
    return (
      e.hp > 0 &&
      far <= reach &&
      clearWay(from, Math.atan2(e.y - from.y, e.x - from.x), far, blockers) >= far - 20
    );
  });
  return aimAt(from, open, reach, dir) ?? aimAt(from, foes, reach, dir);
}
