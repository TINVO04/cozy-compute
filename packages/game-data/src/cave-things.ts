import type { CaveFloorLayout } from './cave.js';
import { caveNooks, caveSpots } from './cave.js';
import type { CaveRoomKind } from './cave-trip.js';
import { isWalkable } from './movement.js';

/** What stands about in the rooms and can be turned against those who live there. */
export type CaveThingKind =
  | 'cart'
  | 'keg'
  | 'cap'
  | 'mirror'
  | 'gate'
  | 'islet'
  /** Scattered about: an old jar, a flower that heals, a stone full of lightning, a trap in the floor. */
  | 'urn'
  | 'bloom'
  | 'spark'
  | 'spikes'
  /** The pieces of a riddle. */
  | 'rune'
  | 'lamp'
  | 'prism'
  | 'plate'
  | 'bowl';
/** What answers to a blow, and is worth turning to. */
export const STRIKEABLE: readonly CaveThingKind[] = [
  'cart',
  'keg',
  'cap',
  'urn',
  'bloom',
  'spark',
  'rune',
  'lamp',
  'prism',
  'bowl',
];

export interface CaveThing {
  id: string;
  kind: CaveThingKind;
  x: number;
  y: number;
  /** Blows, or beams, it still takes. At none it is gone, or gone for a while. */
  hp: number;
  /** When it goes off. */
  fuse?: number;
  /** When what is gone comes back, or what has been used may be used again. */
  back?: number;
  /** How fast it rolls, to the right or to the left. */
  roll?: number;
  /** Somebody hides under it; or a trap that is about to spring. */
  stirs?: boolean;
  /** A piece of a riddle that shines. */
  lit?: boolean;
  /** Which way a mirror leans, and which sign a stone bears. */
  leans?: boolean;
  sign?: number;
}

interface ThingDef {
  name: string;
  /** How near a blow has to come, and how far it reaches when it goes off. */
  size: number;
  reach: number;
  /** In plain blows of the weapon in hand. */
  power: number;
  hp: number;
}
export const CAVE_THINGS: Record<CaveThingKind, ThingDef> = {
  cart: { name: 'Xe Goòng', size: 30, reach: 44, power: 4, hp: 1 },
  keg: { name: 'Thùng Thuốc', size: 24, reach: 112, power: 5, hp: 1 },
  cap: { name: 'Nấm Bào Tử', size: 30, reach: 118, power: 2, hp: 1 },
  mirror: { name: 'Gương Băng', size: 36, reach: 0, power: 5, hp: 2 },
  gate: { name: 'Khe Nứt', size: 34, reach: 120, power: 2, hp: 1 },
  islet: { name: 'Bệ Đá', size: 74, reach: 0, power: 0, hp: 1 },
  urn: { name: 'Hũ Cổ', size: 22, reach: 0, power: 0, hp: 1 },
  bloom: { name: 'Hoa Huyết', size: 26, reach: 150, power: 0, hp: 1 },
  spark: { name: 'Đá Sấm', size: 26, reach: 170, power: 1.6, hp: 1 },
  spikes: { name: 'Bẫy Chông', size: 46, reach: 46, power: 2.2, hp: 1 },
  rune: { name: 'Bia Đá', size: 30, reach: 0, power: 0, hp: 1 },
  lamp: { name: 'Đèn Đá', size: 28, reach: 0, power: 0, hp: 1 },
  prism: { name: 'Gương Xoay', size: 32, reach: 0, power: 0, hp: 1 },
  plate: { name: 'Phiến Đá', size: 46, reach: 0, power: 0, hp: 1 },
  bowl: { name: 'Đỉnh Lửa', size: 30, reach: 0, power: 0, hp: 1 },
};
/** What a blooming flower gives back, as a share of full health, and what a stone of lightning gives in energy. */
export const BLOOM_HEALS = 0.14;
export const SPARK_ENERGY = 15;
/** How long a trap waits once somebody stands on it, and until it is set again. */
export const SPIKES_MS = { warn: 550, back: 3200 } as const;
/** Scattered over every room with foes in it: how many of each, by region. */
const SCATTER = (region: number, boss: boolean): readonly (readonly [CaveThingKind, number])[] =>
  boss
    ? [
        ['bloom', 2],
        ['spark', 1],
      ]
    : [
        ['urn', 3],
        ['bloom', 1],
        ['spark', 1],
        ['spikes', region > 1 ? 2 : 1],
      ];
export const CART_SPEED = 440;
export const KEG_FUSE_MS = 1000;
export const THING_BACK_MS = { cap: 11_000, mirror: 12_000, gate: 3500 } as const;

/** Molten rock, or the void, that rises over everything but the islets. */
export interface CaveTide {
  /** Until then it only shows itself. */
  from: number;
  until: number;
}
export const TIDE = { warnMs: 2600, burnMs: 4000, everyMs: 21_000, tickMs: 700 } as const;

/** How firmly the great ones stand. What wears it down, and what comes of it. */
export const POISE = {
  full: 100,
  light: 1.2,
  heavy: 5.5,
  secret: 9,
  /** Elites are not so steady. */
  elite: 1.8,
  downMs: 3000,
  /** While down, and while the core lies open. */
  downPower: 1.3,
  openPower: 1.4,
  openMs: 3200,
} as const;

const HUNT: readonly (readonly [CaveThingKind, number][])[] = [
  [['cart', 2]],
  [['keg', 3]],
  [['cap', 3]],
  [['mirror', 3]],
  [['keg', 3]],
  [['gate', 2]],
];
const BOSS: readonly (readonly [CaveThingKind, number][])[] = [
  [['cart', 1]],
  [['keg', 2]],
  [['cap', 4]],
  [['mirror', 4]],
  [['islet', 3]],
  [
    ['mirror', 3],
    ['islet', 3],
  ],
];
/** Three places far apart where a whole islet fits, clear of rock. */
function isletSpots(
  layout: CaveFloorLayout,
  count: number,
  taken: readonly { x: number; y: number }[],
): { x: number; y: number }[] {
  const { size } = CAVE_THINGS.islet;
  const fits = (x: number, y: number) =>
    Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2).every((a) =>
      [0.5, 1.1].every((far) =>
        isWalkable(x + Math.cos(a) * size * far, y + Math.sin(a) * size * 0.6 * far, layout.blockers),
      ),
    );
  const all: { x: number; y: number }[] = [];
  for (let x = 200; x <= 1060; x += 20)
    for (let y = 190; y <= 650; y += 20) if (fits(x, y)) all.push({ x, y });
  // Not under a chest or a shrine, as long as there is room elsewhere.
  const clear = all.filter((s) => taken.every((o) => Math.hypot(o.x - s.x, o.y - s.y) > size + 24));
  const free = clear.length >= count ? clear : all;
  const out: { x: number; y: number }[] = [];
  // The first not far from the way in, each other as far from those before it as can be.
  while (out.length < count && free.length) {
    const from = out.length ? out : [];
    const worth = (s: { x: number; y: number }) =>
      from.length
        ? Math.min(...from.map((o) => Math.hypot(o.x - s.x, o.y - s.y)))
        : -Math.hypot(s.x - 340, s.y - 408);
    out.push(free.reduce((best, s) => (worth(s) > worth(best) ? s : best)));
  }
  return out;
}

/** What a room of a region has standing in it. */
export function roomThings(
  region: number,
  kind: CaveRoomKind,
  layout: CaveFloorLayout,
  taken: readonly { x: number; y: number }[],
  rng: () => number,
  /** Stones of lightning beyond the usual. */
  sparks = 0,
): CaveThing[] {
  const list = kind === 'boss' ? BOSS : kind === 'hunt' || kind === 'elite' ? HUNT : null;
  const out: CaveThing[] = [];
  for (const [what, count] of list?.[region - 1] ?? []) {
    const spots =
      what === 'islet'
        ? isletSpots(layout, count, taken)
        : caveSpots(
            layout,
            count,
            // Where the guardian stands there is nothing but the guardian.
            [...taken, ...out, ...(kind === 'boss' ? [{ x: 604, y: 408 }] : [])],
            Math.floor(rng() * 18),
            what === 'cart' && kind !== 'boss',
          );
    for (const { x, y } of spots.slice(0, count))
      out.push({ id: `thing-${out.length}`, kind: what, x, y, hp: CAVE_THINGS[what].hp });
  }
  if (!list) return out;
  const small = [...SCATTER(region, kind === 'boss'), ['spark', sparks] as const].flatMap(([what, n]) =>
    Array<CaveThingKind>(n).fill(what),
  );
  const dry = out.filter((t) => t.kind === 'islet');
  const nooks = caveNooks(layout, small.length, [...taken, ...out], rng).filter((p) =>
    // Not on an islet: there one has other things to think of.
    dry.every((t) => Math.hypot(t.x - p.x, t.y - p.y) > CAVE_THINGS.islet.size + 20),
  );
  nooks.forEach(({ x, y }, i) =>
    out.push({ id: `thing-${out.length}`, kind: small[i]!, x, y, hp: CAVE_THINGS[small[i]!].hp }),
  );
  return out;
}

/** How each of the guardians is brought down, in as few words as fit on the card. */
export const GUARDIAN_TRICKS = [
  'Chặn slime con chạy về nhập lại',
  'Dụ nó húc vào cột đá',
  'Đánh cây nấm đang rung',
  'Đứng sau gương để tia dội lại',
  'Lên bệ đá, chờ lõi lộ ra',
  'Dùng lại các mẹo đã học',
] as const;
