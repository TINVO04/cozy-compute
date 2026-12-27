import { weaponFamily, type WeaponFamily } from './items.js';
import { isWalkable } from './movement.js';
import type { Rect } from './map.js';
import { soulOfWeapon, SOUL_BLOWS, type SoulAct } from './souls.js';
import { SOUL_STYLES, swordStyle, type SwordAct } from './sword-styles.js';

/** How long each blow keeps the sword busy, in ms: the `link` of the motion, which a test holds it to. */
export const SWORD_PACE: Record<SwordAct, number> = {
  tre1: 368,
  tre2: 368,
  tre3: 544,
  iro1: 270,
  iro2: 250,
  iro3: 300,
  iro4: 480,
  cry1: 250,
  cry2: 230,
  cry3: 260,
  cry4: 500,
  cry5: 520,
  anc1: 450,
  anc2: 435,
  anc3: 475,
  anc4: 680,
  anc5: 1059,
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
  fro7: 1060,
  fro8: 2400,
  thu1: 280,
  thu2: 360,
  thu3: 290,
  thu4: 500,
  thu5: 960,
  thu6: 2300,
  riu1: 599,
  riu2: 574,
  riu3: 757,
  riu4: 975,
  riu5: 2360,
  dao1: 217,
  dao2: 225,
  dao3: 300,
  dao4: 539,
  dao5: 845,
  dao6: 2300,
  khi1: 487,
  khi2: 490,
  khi3: 535,
  khi4: 834,
  khi5: 2100,
  tru1: 380,
  tru2: 540,
  tru3: 400,
  tru4: 840,
  tru5: 2400,
  cun1: 460,
  cun2: 460,
  cun3: 480,
  cun4: 980,
  cun5: 2200,
  gam1: 155,
  gam2: 165,
  gam3: 250,
  gam4: 660,
  gam5: 1900,
  boo1: 920,
  boo2: 920,
  boo3: 1380,
  boo4: 2080,
  xic1: 460,
  xic2: 470,
  xic3: 1020,
  xic4: 2100,
  chu1: 480,
  chu2: 500,
  chu3: 920,
  chu4: 2300,
  roi1: 360,
  roi2: 360,
  roi3: 620,
  roi4: 1860,
  dua1: 260,
  dua2: 270,
  dua3: 360,
  dua4: 760,
  dua5: 2160,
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
  cry1: [230],
  cry2: [200],
  cry3: [230],
  cry4: [220, 440],
  cry5: [420],
  anc1: [390],
  anc2: [375],
  anc3: [400],
  anc4: [560],
  anc5: [356, 937],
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
  fro7: [380, 980],
  fro8: [2040],
  thu1: [210],
  thu2: [300],
  thu3: [220],
  thu4: [180, 420],
  thu5: [440, 850],
  thu6: [1840],
  riu1: [518],
  riu2: [459],
  riu3: [527],
  riu4: [696],
  riu5: [1860],
  dao1: [184],
  dao2: [192],
  dao3: [251],
  dao4: [318, 448],
  dao5: [682],
  dao6: [270, 510, 780, 1460, 1900],
  khi1: [350],
  khi2: [365],
  khi3: [385],
  khi4: [510],
  khi5: [],
  tru1: [270],
  tru2: [460],
  tru3: [270],
  tru4: [650],
  tru5: [1980],
  cun1: [380],
  cun2: [380],
  cun3: [380],
  cun4: [900],
  cun5: [],
  gam1: [130],
  gam2: [140],
  gam3: [180],
  gam4: [260, 550],
  gam5: [1560],
  boo1: [260, 880],
  boo2: [260, 880],
  boo3: [560, 1330],
  boo4: [560, 2020],
  xic1: [340],
  xic2: [340],
  xic3: [860],
  xic4: [1800],
  chu1: [360],
  chu2: [370],
  chu3: [660],
  chu4: [600, 1200, 2040],
  roi1: [210],
  roi2: [230],
  roi3: [340, 440],
  roi4: [340, 800, 1380, 1500],
  dua1: [170],
  dua2: [180],
  dua3: [230],
  dua4: [600],
  dua5: [1500],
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
  /** How hard it wears down a stand, beside how strong it is. */
  shake: number;
  /** A thrust or a shot: it only hurts within this far of the line it goes along, and `arc` does not count. */
  line?: number;
  /** A shot: how fast it goes, in dots a second. It hurts when it gets there. */
  flies?: number;
  /** For this long afterwards, in ms, whoever struck it is hurt only half as much. */
  guards?: number;
  /** How far whoever strikes it steps ahead with it, in dots, during the last `RUSH_MS` before it lands. */
  rush?: number;
  /** How far it throws back whoever it hits, in dots, or draws them near when below nothing; the great ones stand firm. */
  pushes?: number;
  /** A shot that comes back to the hand, and hurts once more on its way. */
  returns?: boolean;
  /** The last time it comes down is always a critical one. */
  sure?: boolean;
  /** So many shots leave at once, each for somebody else within `arc`. */
  fan?: number;
  /** Health it gives back to whoever strikes it and to friends close by. */
  mends?: number;
  /** Feathers it leaves in whoever it hits, and whether it calls all of them back. */
  sticks?: number;
  recalls?: boolean;
  /** How much harder the last of it comes down on the strongest of those it hits. */
  ends?: number;
  /** What it puts into the gauge of a soul, and how much more it does with a full one, which it empties. */
  fills?: number;
  spends?: number;
  /** For how long whoever it hits does not know where they are, in ms. */
  stuns?: number;
  /** The one for the whole hall, once for every change. */
  grand?: boolean;
  /** Friends who lie there get up, with this share of their health. */
  raises?: number;
  /** Everybody falls asleep; see `DREAM`. */
  dreams?: boolean;
}

/** A step with the whole weight behind it takes this long, in ms. */
export const RUSH_MS = 150;

/** A blow every so often does the plain damage of the sword. */
const EVEN_PACE = 450;
type Shape = Partial<
  Pick<
    SwordHit,
    | 'lands'
    | 'power'
    | 'reach'
    | 'arc'
    | 'most'
    | 'line'
    | 'flies'
    | 'guards'
    | 'rush'
    | 'pushes'
    | 'returns'
    | 'fan'
    | 'sure'
  >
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
    khi5: { lands: [980, 1500, 2050], power: 2.05, reach: 150, arc: Math.PI, guards: 7000 },
    // Stars fall on whoever is near.
    tru5: { lands: [1850, 2050, 2250, 2450], power: 1.5, reach: 300, arc: Math.PI },
    // Arrows come down out of the clouds ahead.
    cun5: { lands: [1850, 2000, 2150, 2300], power: 1.5, reach: 320, arc: 1.25 },
    // Five shadows cross each other, and then every cut opens at once.
    // The wheel goes round its master four times, wider and wider.
    boo4: { lands: [820, 1080, 1360, 1660], power: 1.5, reach: 215, arc: Math.PI },
    // The ball sweeps round three times, and then something much larger comes down.
    xic4: { lands: [640, 1000, 1360, 1800], power: 1.45, reach: 200, arc: Math.PI },
    // Three beats of the drum, and the sky answers every one of them.
    chu4: { lands: [600, 1200, 2040], power: 2, reach: 190, arc: Math.PI, pushes: 30 },
    // The snake winds itself round everybody and pulls tight.
    roi4: { lands: [340, 800, 1380, 1500], power: 1.55, reach: 210, arc: Math.PI, pushes: -60 },
    // Curtains of light come down one behind the other.
    dua5: { lands: [1500, 1740, 1980, 2220], power: 1.55, reach: 310, arc: Math.PI },
    gam5: { lands: [620, 790, 960, 1130, 1300, 1560], power: 1, reach: 185, arc: Math.PI },
  };

/**
 * What each kind pays for its strong side, and gets for its weak one, measured by the sword. Weapons of one price do the
 * same damage in a second before this counts.
 *
 * `might`: whoever has to stand close, strikes slowly or stands still to aim hurts more; whoever takes in many at once
 * or is well sheltered hurts less.
 * `shake`: how fast a blow of it wears down the stand of an elite or a guardian. Weight does that, not the edge.
 */
export const WEAPON_WEIGHS: Record<WeaponFamily, { might: number; shake: number }> = {
  sword: { might: 1, shake: 1 },
  spear: { might: 1, shake: 0.9 },
  axe: { might: 1.08, shake: 1.6 },
  twin: { might: 1.07, shake: 0.7 },
  shield: { might: 0.97, shake: 1.2 },
  staff: { might: 1, shake: 0.8 },
  bow: { might: 1.3, shake: 0.6 },
  dagger: { might: 1.13, shake: 0.5 },
  boomerang: { might: 1.1, shake: 0.7 },
  flail: { might: 0.84, shake: 1.4 },
  mace: { might: 1, shake: 1.8 },
  whip: { might: 0.93, shake: 0.6 },
  wand: { might: 1, shake: 0.6 },
};

/** What sets a kind of weapon apart from a sword, for light and heavy blows, and for single ones. */
const FAMILIES: Record<WeaponFamily, { light: Shape; heavy: Shape }> = {
  sword: { light: {}, heavy: {} },
  // Keeps them at a distance and runs through a whole row.
  spear: { light: { reach: 138, line: 26, most: 3 }, heavy: { reach: 172, line: 32, most: 5 } },
  axe: { light: { reach: 104, arc: 1.45, most: 3 }, heavy: { reach: 132, arc: 1.6, most: 6 } },
  twin: { light: { reach: 88 }, heavy: { reach: 104 } },
  shield: { light: { reach: 90 }, heavy: { reach: 112 } },
  // From afar; the way there and the few it reaches at once are price enough.
  staff: {
    light: { reach: 270, line: 24, flies: 430, most: 2 },
    // A great ball of light, slow but going through everybody on its way.
    heavy: { reach: 330, line: 44, flies: 400, most: 6 },
  },
  bow: {
    light: { reach: 310, line: 18, flies: 720, most: 2 },
    heavy: { reach: 350, line: 24, flies: 900, most: 6 },
  },
  dagger: { light: { reach: 76 }, heavy: { reach: 92, rush: 95, most: 2, sure: true } },
  // Out and back again before the next one can leave the hand.
  boomerang: {
    light: { reach: 220, line: 26, flies: 720, most: 4, returns: true },
    heavy: { reach: 290, line: 34, flies: 760, most: 8, returns: true },
  },
  flail: { light: { reach: 104, arc: 1.35, most: 3 }, heavy: { reach: 128, arc: 1.7, most: 6 } },
  mace: { light: { reach: 90, arc: 1.05, most: 2 }, heavy: { reach: 112, arc: 1.3, most: 4, pushes: 60 } },
  whip: {
    light: { reach: 142, line: 22, most: 3 },
    heavy: { reach: 148, arc: Math.PI, most: 6, pushes: -80 },
  },
  wand: {
    light: { reach: 245, line: 20, flies: 620, most: 2 },
    heavy: { reach: 280, arc: 0.8, flies: 560, most: 3, fan: 3 },
  },
};
const OWN: Partial<Record<SwordAct, Shape>> = {
  // The rip upwards takes in whoever stands beside.
  thu3: { reach: 122, line: undefined, arc: 1 },
  // A step ahead, and the whole board into whoever stands there.
  khi4: { reach: 96, arc: 1.05, most: 5, rush: 46, pushes: 88 },
  // The turn goes all the way round.
  riu3: { arc: Math.PI, most: 5 },
  // The lash comes round from the side.
  roi2: { reach: 132, line: undefined, arc: 1.2 },
  // The second moment is the one it is caught in.
  boo1: { lands: SWORD_LANDS.boo1.slice(0, 1) },
  boo2: { lands: SWORD_LANDS.boo2.slice(0, 1) },
  boo3: { lands: SWORD_LANDS.boo3.slice(0, 1) },
  // It ends in a whirl with both sabres held out.
  dao4: { arc: Math.PI, most: 4 },
};

/** From one wall of a hall to the other. */
const HALL = 2000;
/** The blows of the souls. Power is a share of what a blow is worth to whoever has changed. */
const SOUL_HITS: Partial<Record<SoulAct, Omit<SwordHit, 'kind' | 'step' | 'lands' | 'pace'>>> = {
  // Feathers from either side, then three at once.
  ser1: { power: 1.15, reach: 250, arc: 1, line: 22, flies: 640, most: 2, shake: 0.9, sticks: 1 },
  ser2: { power: 1.15, reach: 250, arc: 1, line: 22, flies: 640, most: 2, shake: 0.9, sticks: 1 },
  ser3: { power: 1.5, reach: 270, arc: 0.8, flies: 680, fan: 3, most: 3, shake: 1, sticks: 2 },
  // All six wings come down: nobody close by stays where they are.
  ser4: { power: 2.2, reach: 165, arc: Math.PI, most: 8, shake: 1.4, pushes: 90, recalls: true },
  ser5: { power: 1.1, reach: 300, arc: Math.PI, most: 12, shake: 1.2, mends: 40, sticks: 1, ends: 3 },
  ser6: { power: 1.6, reach: HALL, arc: Math.PI, most: 99, shake: 1.2, sticks: 2, raises: 0.5 },
  // The flat of a very large hand, from either side; then both of them on the ground.
  bao1: { power: 1.75, reach: 122, arc: 1.4, most: 4, shake: 1.8, pushes: 24, fills: 7 },
  bao2: { power: 1.75, reach: 122, arc: 1.4, most: 4, shake: 1.8, pushes: 24, fills: 7 },
  bao3: { power: 2.6, reach: 140, arc: Math.PI, most: 6, shake: 2.2, stuns: 500, fills: 12 },
  bao4: { power: 2.4, reach: 195, arc: Math.PI, most: 12, shake: 2, pushes: 110, spends: 2.2 },
  bao5: { power: 1.7, reach: 225, arc: Math.PI, most: 12, shake: 2.5, stuns: 1500, fills: 10 },
  bao6: { power: 6, reach: HALL, arc: Math.PI, most: 99, shake: 3, stuns: 3000, fills: 40 },
  // Fists faster than anybody awake; the shadow of each strikes again.
  dre1: { power: 0.7, reach: 98, arc: 1.2, most: 2, shake: 0.7, fills: 1 },
  dre2: { power: 0.7, reach: 98, arc: 1.2, most: 2, shake: 0.7, fills: 1 },
  dre3: { power: 1.1, reach: 112, arc: Math.PI, most: 5, shake: 1, fills: 1 },
  dre4: { power: 0.46, reach: 135, arc: 1.2, most: 5, shake: 0.7, rush: 70, spends: 1.6 },
  dre5: { power: 0.66, reach: 165, arc: Math.PI, most: 12, shake: 0.8, ends: 4 },
  dre6: { power: 0.4, reach: HALL, arc: Math.PI, most: 99, shake: 1.5, dreams: true },
};
/** What happens to whoever stands close by when somebody arrives as a soul. */
export const SOUL_ARRIVES: SwordHit = {
  kind: 'heavy',
  step: 3,
  lands: [780],
  pace: 1100,
  power: 1.8,
  reach: 175,
  arc: Math.PI,
  most: 12,
  shake: 1.4,
  pushes: 60,
  sticks: 3,
};
function soulHit(style: (typeof SOUL_STYLES)[keyof typeof SOUL_STYLES], act: string): SwordHit | null {
  const hit = SOUL_HITS[act as SoulAct];
  if (!hit) return null;
  const { link, hits } = SOUL_BLOWS[act as SoulAct];
  const at = (style.chain as readonly string[]).indexOf(act);
  return {
    kind:
      style.secret?.act === act || style.grand?.act === act
        ? 'secret'
        : style.heavy === act
          ? 'heavy'
          : 'light',
    step: at < 0 || at === style.chain.length - 1 ? 3 : at === 0 ? 1 : 2,
    lands: hits.map((s) => Math.round(s * 1000)),
    pace: Math.round(link * 1000),
    ...(style.grand?.act === act ? { grand: true } : {}),
    ...hit,
  };
}

/** What `act` does with this sword, or null when the sword does not know it. */
export function swordHit(sword: string, act: string): SwordHit | null {
  const soul = soulOfWeapon(sword);
  if (soul) return soulHit(SOUL_STYLES[soul.weapon], act);
  const style = swordStyle(sword);
  if (!style) return null;
  const pace = SWORD_PACE[act as SwordAct];
  const family = FAMILIES[weaponFamily(sword)];
  const secret = SECRETS[act as SwordAct];
  const { might, shake } = WEAPON_WEIGHS[weaponFamily(sword)];
  if (style.secret?.act === act && secret)
    return { kind: 'secret', step: 3, pace, most: 12, shake, ...secret, power: secret.power * might };
  if (style.heavy === act)
    return shaped(
      {
        kind: 'heavy',
        step: 3,
        lands: SWORD_LANDS[act as SwordAct],
        pace,
        power: (1.6 * might * pace) / EVEN_PACE,
        shake,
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
      power: ((last ? 1.25 : 1.05) * might * pace) / EVEN_PACE,
      shake,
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
  out.power *= (out.returns ? 0.6 : 1) / out.lands.length;
  return out;
}
/** How long the string has to be held, in ms since it was taken, before a shot gets stronger, and until it is at its best. */
export const BOW_DRAW = { from: 300, full: 1000 } as const;
/** What is left of an archer's pace while the string is held back. */
export const DRAWN_PACE = 0.5;
/** From letting go of the string to the arrow leaving it. */
const LET_GO_MS = 40;
/** What a light shot is worth when the string is barely pulled, and when it is pulled all the way. */
const PULLS = {
  tap: { power: 0.75, reach: 0.65, flies: 0.85 },
  full: { power: 2.6, reach: 1.4, flies: 1.35 },
} as const;

/** Whether this blow is a shot that waits for the string to be let go: the light ones of a bow, but for the one in a leap. */
export const isDrawnShot = (sword: string | null | undefined, act: string): boolean =>
  weaponFamily(sword) === 'bow' && act !== 'cun3' && swordHit(sword!, act)?.kind === 'light';

/** How strong a shot has become after so long, 0 to 1. */
export const drawCharge = (heldMs: number): number =>
  Number.isFinite(heldMs)
    ? Math.max(0, Math.min(1, (heldMs - BOW_DRAW.from) / (BOW_DRAW.full - BOW_DRAW.from)))
    : 0;

/** When the arrow leaves, in ms since the string was taken: a tap still has to pull it back first. */
export const leavesAt = (hit: Pick<SwordHit, 'lands'>, heldMs: number): number =>
  Math.max(hit.lands[0] ?? 0, heldMs + LET_GO_MS);

/** The light shot of a bow at this `charge`. */
export function drawnShot(hit: SwordHit, charge: number): SwordHit {
  const u = Math.max(0, Math.min(1, charge));
  const worth = (of: keyof (typeof PULLS)['tap']) => PULLS.tap[of] + (PULLS.full[of] - PULLS.tap[of]) * u;
  return {
    ...hit,
    power: hit.power * worth('power'),
    // Only an arrow with the whole string behind it goes through somebody.
    most: u >= 0.9 ? hit.most : 1,
    reach: hit.reach * worth('reach'),
    flies: hit.flies && hit.flies * worth('flies'),
  };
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

/** How long a shot that comes back is on its way, in ms, wherever it turns. */
export const roundTrip = (hit: Pick<SwordHit, 'reach' | 'flies'>): number =>
  hit.flies ? (2000 * hit.reach) / hit.flies : 0;
/** When it passes somebody at `d` on its way back, in ms since it left, having turned at `far`. */
export const passesBack = (hit: Pick<SwordHit, 'reach' | 'flies'>, d: number, far: number): number => {
  const out = (1000 * far) / hit.flies!;
  return out + (roundTrip(hit) - out) * (1 - Math.min(1, d / Math.max(1, far)));
};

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
