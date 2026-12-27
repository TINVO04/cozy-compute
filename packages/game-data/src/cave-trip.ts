import {
  CAVE_BIOMES,
  CAVE_RESOURCES,
  CAVE_WEAPONS,
  caveEliteAffixForFloor,
  caveEnemyLoot,
  caveFloor,
  caveFloorChest,
  caveOreLoot,
  emptyCaveResources,
  getCaveWeapon,
  type CaveEliteAffix,
  type CaveEnemy,
  type CaveResource,
  type CaveWeapon,
} from './cave.js';
import { caveArena, caveCourt, caveVault } from './cave-maps.js';
import type { CavePuzzleView } from './cave-puzzle.js';
import type { CaveWrathView } from './cave-wrath.js';
import type { DishId, OmenId, SkyId } from './cave-camp.js';
import type { CaveGem, GemElement } from './cave-gems.js';
import { POISE, type CaveThing, type CaveTide } from './cave-things.js';
import type { Rarity } from './items.js';

/**
 * An expedition goes through one region of the cave: three floors, six rooms, a guardian in the last. After every room
 * the traveller chooses among doors that say what lies behind them.
 */
export const TRIP_ROOMS = 6;
export const CAVE_REGIONS = CAVE_BIOMES.map((biome, i) => ({
  region: i + 1,
  biome,
  start: biome.floorStart,
  end: biome.floorEnd,
}));

export const regionStart = (region: number): number => region * 3 - 2;
export const roomFloor = (region: number, room: number): number =>
  regionStart(region) + Math.min(2, Math.floor(room / 2));
/** Whose rocks a room has: the guardian, the quiet rooms and the riddles have their own; null where one of three does. */
export const roomPlan = (region: number, kind: CaveRoomKind): number | null =>
  kind === 'boss'
    ? caveArena(region)
    : kind === 'puzzle'
      ? caveVault(region)
      : kind === 'rest' || kind === 'trader' || kind === 'mystery'
        ? caveCourt(region)
        : null;
/** A region opens once the floor above it is done. */
export const regionOpen = (region: number, highestFloor: number): boolean =>
  Number.isInteger(region) &&
  region >= 1 &&
  region <= CAVE_REGIONS.length &&
  (region === 1 || highestFloor >= regionStart(region) - 1);

// ---------------------------------------------------------------- rooms

export type CaveRoomKind = 'hunt' | 'elite' | 'mine' | 'puzzle' | 'rest' | 'trader' | 'mystery' | 'boss';
export type CaveGoal = 'waves' | 'guard' | 'nests' | 'thief' | 'altar';
/** What is out of the ordinary about a hunt. The door says so, for better and for worse. */
export type CaveTwist = 'rich' | 'swift' | 'charged';
export const TWISTS: Record<CaveTwist, { name: string; text: string; color: number }> = {
  rich: { name: 'Mạch Giàu', text: 'Tinh Túy nhiều hơn nửa, quái đánh đau hơn', color: 0xfacc15 },
  swift: { name: 'Quái Cuồng', text: 'Quái nhanh hơn, xong được chọn 4 ngọc', color: 0xf87171 },
  charged: { name: 'Đá Sấm', text: 'Năm hòn đá sấm chờ sẵn', color: 0xfde047 },
};
/** Whoever stands in the ring long enough opens the seal; `ms` all told, and how fast it closes again. */
export const ALTAR = { radius: 96, ms: 17_000, fades: 0.35 } as const;

export const ROOM_KINDS: Record<CaveRoomKind, { name: string; reward: string; color: number }> = {
  hunt: { name: 'Săn Quái', reward: 'Chọn 1 trong 3 ngọc', color: 0x5eead4 },
  elite: { name: 'Tinh Anh', reward: 'Ngọc bậc 2, Tinh Túy Ngọc', color: 0xfbbf24 },
  mine: { name: 'Mạch Quặng', reward: 'Nhiều Tinh Túy Ngọc, không có ngọc', color: 0xc08a4a },
  puzzle: { name: 'Phòng Cơ Quan', reward: 'Giải đố lấy ngọc bậc 2', color: 0x818cf8 },
  rest: { name: 'Suối Nghỉ', reward: 'Hồi máu hoặc nâng ngọc', color: 0x4ade80 },
  trader: { name: 'Lái Buôn', reward: 'Đổi Tinh Túy lấy đồ', color: 0x60a5fa },
  mystery: { name: 'Bí Ẩn', reward: 'Hên xui, biết trước cái giá', color: 0xc084fc },
  boss: { name: 'Cửa Trùm', reward: 'Rương lớn, thang máy về', color: 0xf43f5e },
};
export const GOALS: Record<CaveGoal, { name: string; text: string }> = {
  waves: { name: 'Từng Đợt', text: 'Hạ hết các đợt quái' },
  guard: { name: 'Giữ Mạch Ngọc', text: 'Bảo vệ khối ngọc giữa phòng' },
  nests: { name: 'Phá Tổ', text: 'Phá ba tổ quái' },
  thief: { name: 'Đuổi Kẻ Trộm', text: 'Hạ kẻ trộm trước khi nó thoát' },
  altar: { name: 'Khai Ấn', text: 'Đứng giữ vòng ấn' },
};

export interface CaveDoor {
  id: string;
  kind: CaveRoomKind;
  goal?: CaveGoal;
  twist?: CaveTwist;
}

const ALL_GOALS = Object.keys(GOALS) as CaveGoal[];
const oneOf = <T>(rng: () => number, list: readonly T[]): T => list[Math.floor(rng() * list.length)]!;

/** The doors to room `next`. `past` are the rooms gone through, `seen` every kind of door shown so far. */
export function rollDoors(
  rng: () => number,
  next: number,
  past: readonly Pick<CaveDoor, 'kind' | 'goal'>[],
  seen: readonly CaveRoomKind[],
): CaveDoor[] {
  const last = past.at(-1);
  const goal = oneOf(
    rng,
    ALL_GOALS.filter((g) => g !== last?.goal),
  );
  // Every third hunt or so is a little different.
  const twist = rng() < 0.38 ? oneOf(rng, Object.keys(TWISTS) as CaveTwist[]) : undefined;
  const door = (kind: CaveRoomKind, i: number): CaveDoor => ({
    id: `door-${i}`,
    kind,
    ...(kind === 'hunt' ? { goal, ...(twist ? { twist } : {}) } : {}),
  });
  if (next >= TRIP_ROOMS - 1) return [door('boss', 0)];
  if (next === TRIP_ROOMS - 2) {
    // The breath before the guardian: water always, and something to weigh it against.
    const other = oneOf(rng, ['trader', 'mine', 'mystery'] as const);
    return [door('rest', 0), door(other, 1), door('hunt', 2)];
  }
  const kinds: CaveRoomKind[] = ['hunt'];
  if (next === TRIP_ROOMS - 3 && !seen.includes('elite')) kinds.push('elite');
  if (next === TRIP_ROOMS - 4 && !seen.includes('puzzle')) kinds.push('puzzle');
  const pool = (['elite', 'mine', 'puzzle', 'mystery', 'trader'] as const).filter(
    (k) =>
      !kinds.includes(k) && k !== last?.kind && (k !== 'elite' || next >= 2) && (k !== 'trader' || next >= 2),
  );
  const count = rng() < 0.6 ? 3 : 2;
  while (kinds.length < count && pool.length) kinds.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]!);
  return kinds.map(door);
}

// ---------------------------------------------------------------- foes

/** Health of all there is to beat in a hunting room, and of each region's guardian. */
export const HUNT_HEALTH = [1000, 2100, 2800, 4700, 7400, 8200] as const;
export const BOSS_HEALTH = [1500, 4200, 6200, 10_800, 16_800, 15_000] as const;
/**
 * Fights last longer the deeper one is: more foes, tougher ones, and more in the room that hurts beside them. So one hit of
 * theirs takes less from the third region on. Set by letting `cave-sim.ts` walk every region, not by the hit alone.
 */
export const FOE_DAMAGE = [1, 0.85, 0.43, 0.52, 0.5, 0.48] as const;
/** And the harder they hit, the longer they take between two blows: there is time to see each one coming. */
export const FOE_REST = [1, 1.1, 1.9, 2.1, 2.2, 2.3] as const;
/** Who stands before the lift of each region: on which floor of the old lists, and as whom. */
const GUARDIANS: readonly { floor: number; at: number; name?: string; as?: Partial<CaveEnemy> }[] = [
  {
    floor: 3,
    at: 0,
    name: 'Chúa Slime Lam Ngọc',
    as: { kind: 'slime', bossVariant: 'moss', attackKind: 'radial_burst', speed: 58 },
  },
  { floor: 5, at: 0 },
  {
    floor: 9,
    at: 0,
    name: 'Xà Mẫu Dạ Quang',
    as: { kind: 'serpent', bossVariant: 'spore', attackKind: 'poison_spray', speed: 60 },
  },
  { floor: 10, at: 0 },
  { floor: 15, at: 0 },
  { floor: 18, at: 0 },
];

/** Whom one meets at the end of a region. */
export function guardianName(region: number): string {
  const g = GUARDIANS[region - 1]!;
  return g.name ?? caveFloor(g.floor).enemies[g.at]!.name ?? 'Kẻ Canh Thang Máy';
}

/** What the guardian of a region looks like. */
export function guardianLook(region: number): Pick<CaveEnemy, 'kind' | 'bossVariant'> {
  const g = GUARDIANS[region - 1]!;
  const { kind, bossVariant } = { ...caveFloor(g.floor).enemies[g.at]!, ...g.as };
  return { kind, bossVariant };
}

/** Shares `total` health out by what each used to have. */
function sharedOut(foes: CaveEnemy[], total: number): CaveEnemy[] {
  const sum = foes.reduce((a, e) => a + e.maxHp, 0);
  for (const e of foes) {
    e.maxHp = Math.max(1, Math.round((e.maxHp / sum) * total));
    e.hp = e.maxHp;
  }
  return foes;
}

/** What comes at the traveller in a room, wave by wave. Where they stand is for the room to say. */
export function roomFoes(
  region: number,
  room: number,
  door: Pick<CaveDoor, 'kind' | 'goal'>,
  rng: () => number,
  depth = 0,
): CaveEnemy[][] {
  const waves = everydayFoes(region, room, door, rng);
  if (depth < 2 || door.kind !== 'hunt') return waves;
  // From the second depth on every wave has a strong one among it.
  const affixes: CaveEliteAffix[] = ['swift', 'volatile', 'shielded', 'blink'];
  for (const wave of waves) {
    const e = wave.find((x) => x.kind !== 'nest' && !x.thief && !x.seeks);
    if (!e) continue;
    e.maxHp = Math.round(e.maxHp * 1.6);
    Object.assign(e, {
      isElite: true,
      hp: e.maxHp,
      poise: POISE.full,
      name: `${e.name} Tinh Anh`,
      affix: oneOf(rng, affixes),
    });
  }
  return waves;
}
function everydayFoes(
  region: number,
  room: number,
  door: Pick<CaveDoor, 'kind' | 'goal'>,
  rng: () => number,
): CaveEnemy[][] {
  const floor = roomFloor(region, room);
  let seq = 0;
  const copy = (e: CaveEnemy, more: Partial<CaveEnemy> = {}): CaveEnemy => ({
    ...e,
    id: `enemy-${seq++}`,
    damage: Math.max(1, Math.round((e.damage ?? 8) * FOE_DAMAGE[region - 1]!)),
    isBoss: false,
    isElite: false,
    affix: undefined,
    ...more,
  });
  const common = caveFloor(floor).enemies.filter((e) => !e.isBoss && !e.isElite);
  let turn = Math.floor(rng() * common.length);
  const some = (n: number, more?: (i: number) => Partial<CaveEnemy>) =>
    Array.from({ length: n }, (_, i) => copy(common[turn++ % common.length]!, more?.(i)));
  const total = HUNT_HEALTH[region - 1]! * [0.85, 1, 1.15][floor - regionStart(region)]!;
  const crowd = region === 1 ? 2 : 3;

  if (door.kind === 'boss') {
    const g = GUARDIANS[region - 1]!;
    const was = caveFloor(g.floor).enemies[g.at]!;
    const health = BOSS_HEALTH[region - 1]!;
    const boss = copy(was, {
      ...g.as,
      isBoss: true,
      phase: 1,
      maxPhases: was.maxPhases ?? 2,
      keeper: true,
      poise: POISE.full,
      name: g.name ?? was.name,
      maxHp: health,
      hp: health,
    });
    return [[boss, ...sharedOut(some(crowd - 1), health * 0.12)]];
  }
  if (door.kind === 'elite') {
    const pair = region >= 3 ? 2 : 1;
    const strong = [...common].sort((a, b) => b.maxHp - a.maxHp);
    const affixes: CaveEliteAffix[] = ['swift', 'volatile', 'shielded', 'blink'];
    const elites = Array.from({ length: pair }, (_, i) =>
      copy(strong[i % strong.length]!, {
        isElite: true,
        poise: POISE.full,
        name: `${strong[i % strong.length]!.name} Tinh Anh`,
        affix: i === 0 ? (caveEliteAffixForFloor(floor) ?? 'swift') : oneOf(rng, affixes),
        damage: Math.round((strong[0]!.damage ?? 8) * FOE_DAMAGE[region - 1]! * 1.25),
      }),
    );
    return [[...sharedOut(elites, total * 0.8), ...sharedOut(some(crowd - 1), total * 0.2)]];
  }
  if (door.kind !== 'hunt') return [];

  if (door.goal === 'nests') {
    const nests = Array.from({ length: 3 }, () =>
      copy(common[0]!, {
        kind: 'nest',
        name: 'Tổ Quái',
        maxHp: Math.round(total * 0.11),
        hp: Math.round(total * 0.11),
        speed: 0,
        damage: 0,
      }),
    );
    return [[...nests, ...sharedOut(some(crowd), total * 0.2)]];
  }
  if (door.goal === 'thief') {
    const thief = copy(common[0]!, {
      kind: 'mimic',
      name: 'Kẻ Trộm Ngọc',
      thief: true,
      speed: 128,
      maxHp: Math.round(total * 0.24),
      hp: Math.round(total * 0.24),
    });
    return [[thief, ...sharedOut(some(crowd + 1), total * 0.6)]];
  }
  const long = door.goal === 'guard' || door.goal === 'altar';
  const sizes = long ? [crowd, crowd, crowd, crowd] : [crowd, crowd, crowd + 1];
  const waves = sizes.map((n) =>
    some(n, door.goal === 'guard' ? (i) => ({ seeks: i % 3 !== 2 }) : undefined),
  );
  sharedOut(waves.flat(), total * (long ? 0.85 : 1));
  return waves;
}
/** How hard the common foes of a region hit, all three floors together. */
function regionBite(region: number): number {
  const all = [0, 1, 2].flatMap((i) =>
    caveFloor(regionStart(region) + i).enemies.filter((e) => !e.isBoss && !e.isElite),
  );
  return (all.reduce((sum, e) => sum + (e.damage ?? 8), 0) / all.length) * FOE_DAMAGE[region - 1]!;
}
/** In the Abyss every region is as hard as the last one: how much more its foes take and give. */
export function abyssEven(region: number, keeper = false): { hp: number; damage: number } {
  const last = CAVE_REGIONS.length;
  return {
    hp: keeper ? 15_500 / BOSS_HEALTH[region - 1]! : HUNT_HEALTH[last - 1]! / HUNT_HEALTH[region - 1]!,
    // Those of the first region are slow, so what does land has to be felt.
    damage: Math.max(1, regionBite(last) / regionBite(region)) * (region === 1 ? 1.35 : 1),
  };
}
/** One more out of a nest. */
export function nestling(region: number, room: number, id: string, rng: () => number): CaveEnemy {
  const floor = roomFloor(region, room);
  const e = oneOf(
    rng,
    caveFloor(floor).enemies.filter((x) => !x.isBoss && !x.isElite),
  );
  const hp = Math.round(HUNT_HEALTH[region - 1]! * 0.05);
  return {
    ...e,
    id,
    hp,
    maxHp: hp,
    damage: Math.max(1, Math.round((e.damage ?? 8) * FOE_DAMAGE[region - 1]!)),
  };
}
export const GUARD_SECONDS = 45;
export const THIEF_SECONDS = 35;

// ---------------------------------------------------------------- what is brought home

/** Everything a region gives in a day: just what its three floors have always given. */
export function regionHaul(region: number): Record<CaveResource, number> {
  const out = emptyCaveResources();
  for (let floor = regionStart(region); floor < regionStart(region) + 3; floor++) {
    const { enemies, ores } = caveFloor(floor);
    for (const e of enemies) {
      const loot = caveEnemyLoot(e, floor);
      out[loot.resource] += loot.quantity;
    }
    for (const o of ores) out[o.resource] += caveOreLoot(floor, false, o.resource);
    const chest = caveFloorChest(floor);
    out[chest.rewardResource] += chest.rewardQuantity;
  }
  return out;
}
/** How much of the haul has been given by the end of each room; the guardian guards the most. */
export const HAUL_BY_ROOM = [0, 0.12, 0.25, 0.39, 0.53, 0.65, 1] as const;

/** The part of the haul between two shares of it, in whole pieces; all the parts together make exactly the whole. */
export function haulBetween(region: number, from: number, to: number): Record<CaveResource, number> {
  const all = regionHaul(region);
  const out = emptyCaveResources();
  const at = (n: number, share: number) => Math.floor(n * Math.max(0, Math.min(1, share)) + 1e-6);
  for (const { id } of CAVE_RESOURCES) out[id] = Math.max(0, at(all[id], to) - at(all[id], from));
  return out;
}

export interface CaveBag {
  resources: Record<CaveResource, number>;
  /** Essence of gems. It tempers weapons and cannot be sold. */
  essence: number;
}
/** No bag holds more essence than this. It is far above what the longest way through the deepest Abyss gives. */
export const BAG_ESSENCE_MAX = 20_000;
export const emptyBag = (): CaveBag => ({ resources: emptyCaveResources(), essence: 0 });
export const bagEmpty = (bag: CaveBag): boolean =>
  bag.essence <= 0 && CAVE_RESOURCES.every((r) => bag.resources[r.id] <= 0);
export const bagValue = (bag: CaveBag): number =>
  CAVE_RESOURCES.reduce((sum, r) => sum + r.price * bag.resources[r.id], 0);

/** Part of the bag that is lost: by falling or running, by turning back between rooms, and on the lift. */
export const BAG_LOSS = { fall: 0.5, leave: 0.25, home: 0 } as const;
export type TripEnd = keyof typeof BAG_LOSS;
/** What is left of the bag, and what is gone. Every kind for itself, and the loss is rounded down. */
export function splitBag(bag: CaveBag, end: TripEnd): { kept: CaveBag; lost: CaveBag } {
  const [kept, lost] = [emptyBag(), emptyBag()];
  const gone = (n: number) => Math.floor(n * BAG_LOSS[end]);
  for (const { id } of CAVE_RESOURCES) {
    lost.resources[id] = gone(bag.resources[id]);
    kept.resources[id] = bag.resources[id] - lost.resources[id];
  }
  lost.essence = gone(bag.essence);
  kept.essence = bag.essence - lost.essence;
  return { kept, lost };
}

/** For carrying the bag on past a guardian: a share of what the next region gives, paid in essence. */
export const CARRY_STEP = 0.25;
export const CARRY_MAX = 0.5;
export const ESSENCE_WORTH = 40;
export const carryEssence = (value: number, carry: number): number =>
  Math.floor((value * Math.min(CARRY_MAX, carry)) / ESSENCE_WORTH);
/** Essence in a room whose haul has been taken today, and what elites and ore add to it. */
export const roomEssence = (region: number): number => region + 1;

// ---------------------------------------------------------------- tempering

export const TEMPER_MAX = 5;
export const TEMPER_STEP = 0.04;
export const temperPower = (level: number): number =>
  1 + TEMPER_STEP * Math.max(0, Math.min(TEMPER_MAX, level));
/** How much more a secret technique is worth than its blows say. */
export const SECRET_POWER = 2.5;
/**
 * A weapon without a secret technique, as long as all energy is there: how much more its heavy blow does, and how long
 * until one of them brings out what the gems add.
 */
export const SURGE = { more: 0.35, rests: 12_000 } as const;
/** Inner energy it takes to pour everything into one blow. */
export const burstCost = (temper: number): number => (temper >= 5 ? 80 : temper >= 3 ? 90 : 100);

const TEMPER_BASE: readonly (Partial<Record<CaveResource, number>> & { essence: number })[] = [
  { stone: 8, iron: 6, essence: 0 },
  { iron: 12, essence: 3 },
  { crystal: 8, iron: 8, essence: 8 },
  { obsidian: 6, crystal: 10, essence: 18 },
  { void_shard: 5, obsidian: 8, essence: 36 },
];
const TEMPER_RARITY: Partial<Record<Rarity, number>> = {
  common: 0.5,
  rare: 0.75,
  epic: 1,
  legendary: 1.25,
  defiant: 1.6,
  sovereign: 1.8,
};
/** What the next step costs; null when there is none. It always succeeds. */
export function temperCost(weapon: CaveWeapon, level: number): CaveBag | null {
  const base = TEMPER_BASE[level];
  if (!base || !CAVE_WEAPONS.some((w) => w.id === weapon)) return null;
  const by = TEMPER_RARITY[getCaveWeapon(weapon).rarity] ?? 1;
  const out = emptyBag();
  for (const { id } of CAVE_RESOURCES) out.resources[id] = Math.ceil((base[id] ?? 0) * by);
  out.essence = Math.ceil(base.essence * by);
  return out;
}
export const canPay = (have: CaveBag, cost: CaveBag): boolean =>
  have.essence >= cost.essence && CAVE_RESOURCES.every((r) => have.resources[r.id] >= cost.resources[r.id]);

// ---------------------------------------------------------------- what the traveller is shown

export interface CaveOption {
  id: string;
  title: string;
  text: string;
  gem?: CaveGem;
  /** Why it cannot be taken now. */
  barred?: string;
}
export interface CaveOffer {
  id: string;
  kind: 'gem' | 'swap' | 'rest' | 'trader' | 'mystery' | 'lift';
  title: string;
  text: string;
  options: CaveOption[];
}

export interface CaveTripView {
  region: number;
  room: number;
  /** How deep in the Abyss; not there on an ordinary way. */
  depth?: number;
  kind: CaveRoomKind;
  goal?: CaveGoal;
  twist?: CaveTwist;
  /** The seal that has to be stood upon, and how far open it is, 0 to 1. */
  altar?: { x: number; y: number; done: number };
  /** The floor whose rocks and paths the room has; `floor` says how hard it is. */
  layoutFloor: number;
  task: { text: string; done: boolean; now?: number; of?: number; until?: number };
  doors: (CaveDoor & { x: number; y: number })[];
  /** Which door each of a party would take, by session, and until when the others may still say. */
  votes?: Record<string, string>;
  voteUntil?: number;
  gems: CaveGem[];
  resonant: GemElement[];
  bag: CaveBag;
  carry: number;
  /** What stands about in the room, and what rises over its floor. */
  things: CaveThing[];
  tide: CaveTide | null;
  /** The great blow of the guardian, from its first sign until it is over. */
  wrath?: CaveWrathView | null;
  puzzle?: CavePuzzleView | null;
  offer: CaveOffer | null;
  /** The gem to be guarded. */
  core: { x: number; y: number; hp: number; maxHp: number } | null;
  shield: number;
  /** All energy is there, and the weapon knows no secret technique: heavy blows are worth more, and it costs nothing. */
  surging: boolean;
  burstCost: number;
  dish?: DishId | null;
  omen?: OmenId | null;
  sky?: SkyId | null;
  /** In the challenge of the week: since when it runs, how long it took once it is done, and what one plain blow is worth. */
  week?: { startedAt: number; ms: number | null; damage: number };
}

export interface CaveSummary {
  end: TripEnd;
  region: number;
  /** How deep in the Abyss it went. */
  depth?: number;
  rooms: number;
  kept: CaveBag;
  lost: CaveBag;
  gems: CaveGem[];
  best: number;
  /** The bag went up and the traveller goes on. */
  sentUp?: boolean;
  /** Not struck down: they left in the middle of a fight. */
  gaveUp?: boolean;
  /** From the challenge of the week: how long it took, or null when it was not finished. */
  week?: { ms: number | null };
}
