import { normalizeSwordId } from './items.js';
import { SWORD_STYLES, type SwordAct } from './sword-styles.js';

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
}

/** A blow every so often does the plain damage of the sword. */
const EVEN_PACE = 450;
const SECRETS: Partial<Record<SwordAct, Pick<SwordHit, 'lands' | 'power' | 'reach' | 'arc'>>> = {
  // The dragon breaks out of the ground, then goes round its master twice.
  fla7: { lands: [2200, 2700, 3200], power: 2, reach: 200, arc: Math.PI },
  // The blades of ice fly where the sword points.
  fro8: { lands: [2130, 2300, 2470], power: 2.1, reach: 230, arc: 1.35 },
};

/** What `act` does with this sword, or null when the sword does not know it. */
export function swordHit(sword: string, act: string): SwordHit | null {
  const style = SWORD_STYLES[normalizeSwordId(sword)];
  if (!style) return null;
  const pace = SWORD_PACE[act as SwordAct];
  const secret = SECRETS[act as SwordAct];
  if (style.secret?.act === act && secret) return { kind: 'secret', step: 3, pace, most: 12, ...secret };
  if (style.heavy === act)
    return {
      kind: 'heavy',
      step: 3,
      lands: [Math.round(pace * 0.87)],
      pace,
      power: (1.6 * pace) / EVEN_PACE,
      reach: 124,
      arc: 1.3,
      most: 3,
    };
  const at = (style.chain as readonly string[]).indexOf(act);
  if (at < 0) return null;
  const last = at === style.chain.length - 1;
  return {
    kind: 'light',
    step: last ? 3 : at === 0 ? 1 : 2,
    lands: [Math.round(pace * 0.75)],
    pace,
    power: ((last ? 1.25 : 1.05) * pace) / EVEN_PACE,
    reach: last ? 108 : 94,
    arc: 1.15,
    most: last ? 2 : 1,
  };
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
