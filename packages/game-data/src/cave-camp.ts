import type { CaveEnemyKind } from './cave.js';
import { CAVE_GEMS, isGemId, REACTIONS, type GemElement, type GemId, type ReactionId } from './cave-gems.js';
import type { ItemDefinitionSeed } from './items.js';
import type { WeatherCondition } from './weather.js';

/**
 * What ties the cave to the rest of the town: a meal of what was grown and caught, the omen and the weather of the day,
 * and a book of all that has been met down there.
 */

/** Everything a meal, an omen or the weather may change about an expedition. Ones and noughts change nothing. */
export interface CaveMods {
  maxHp: number;
  heavy: number;
  heal: number;
  energy: number;
  /** How long until one may leap again. */
  dodge: number;
  rerolls: number;
  foeHp: number;
  foeDamage: number;
  foeSpeed: number;
  essence: number;
  /** What kegs, carts, caps and mirrors do. */
  things: number;
  /** Kinds of gems that turn up more often. */
  lean: Partial<Record<GemElement, number>>;
}

// ---------------------------------------------------------------- the kitchen

export type DishId = 'com_nam' | 'ca_nuong' | 'canh_ca_chua' | 'tra_nhai' | 'ca_phe' | 'che_bap';
export interface CaveDish {
  id: DishId;
  name: string;
  text: string;
  /** From the farm's store. */
  crops: Readonly<Record<string, number>>;
  /** From the fish bag, the smallest first; never one that is held, kept or in the aquarium. */
  fish?: number;
  mods: Partial<CaveMods>;
}
export const CAVE_DISHES: readonly CaveDish[] = [
  {
    id: 'com_nam',
    name: 'Cơm Nắm',
    text: 'Thêm 10 máu tối đa.',
    crops: { crop_rice: 3 },
    mods: { maxHp: 10 },
  },
  {
    id: 'ca_nuong',
    name: 'Cá Nướng Than',
    text: 'Đòn mạnh mạnh thêm 8%.',
    crops: {},
    fish: 2,
    mods: { heavy: 1.08 },
  },
  {
    id: 'canh_ca_chua',
    name: 'Canh Cà Chua',
    text: 'Suối và bình máu hồi thêm 20%.',
    crops: { crop_tomato: 2, crop_carrot: 2 },
    mods: { heal: 1.2 },
  },
  {
    id: 'tra_nhai',
    name: 'Trà Nhài',
    text: 'Nhận thêm 20% nội lực.',
    crops: { crop_jasmine: 1, crop_oolong_tea: 1 },
    mods: { energy: 1.2 },
  },
  {
    id: 'ca_phe',
    name: 'Cà Phê Phin',
    text: 'Lướt né hồi nhanh hơn 10%.',
    crops: { crop_robusta_coffee: 2 },
    mods: { dodge: 0.9 },
  },
  {
    id: 'che_bap',
    name: 'Chè Bắp',
    text: 'Một lần trong chuyến được đổi các viên ngọc đang mời.',
    crops: { crop_corn: 3 },
    mods: { rerolls: 1 },
  },
];
export const caveDish = (id: unknown): CaveDish | undefined => CAVE_DISHES.find((d) => d.id === id);
/** Whether there is enough for it; `pantry` counts crops by their id and fish as `fish`. */
export const canCook = (dish: CaveDish, pantry: Readonly<Record<string, number>>): boolean =>
  (pantry.fish ?? 0) >= (dish.fish ?? 0) &&
  Object.entries(dish.crops).every(([id, n]) => (pantry[id] ?? 0) >= n);

// ---------------------------------------------------------------- the omen of the day

export type OmenId = 'trang_mau' | 'sao_bang' | 'suong_day' | 'dat_rung' | 'gio_am' | 'bong_dai' | 'gia_ret';
export interface CaveOmen {
  id: OmenId;
  name: string;
  good: string;
  bad: string;
  mods: Partial<CaveMods>;
}
/** Every one has a good side and a bad one. */
export const CAVE_OMENS: readonly CaveOmen[] = [
  {
    id: 'trang_mau',
    name: 'Trăng Máu',
    good: 'Ngọc Huyết ra nhiều, thêm 25% Tinh Túy',
    bad: 'quái đánh đau hơn 15%',
    mods: { lean: { blood: 2.2 }, essence: 1.25, foeDamage: 1.15 },
  },
  {
    id: 'sao_bang',
    name: 'Đêm Sao Băng',
    good: 'Ngọc Lôi ra nhiều, thêm 10% nội lực',
    bad: 'quái chạy nhanh hơn 12%',
    mods: { lean: { thunder: 2.2 }, energy: 1.1, foeSpeed: 1.12 },
  },
  {
    id: 'suong_day',
    name: 'Sương Dày',
    good: 'Thêm 25% nội lực',
    bad: 'suối và bình máu hồi bớt 10%',
    mods: { energy: 1.25, heal: 0.9 },
  },
  {
    id: 'dat_rung',
    name: 'Đất Rung',
    good: 'Ngọc Thổ ra nhiều, thùng nổ và xe goòng mạnh gấp rưỡi',
    bad: 'quái thêm 10% máu',
    mods: { lean: { earth: 2.2 }, things: 1.5, foeHp: 1.1 },
  },
  {
    id: 'gio_am',
    name: 'Gió Ấm',
    good: 'Suối và bình máu hồi thêm 25%',
    bad: 'Tinh Túy bớt 20%',
    mods: { heal: 1.25, essence: 0.8 },
  },
  {
    id: 'bong_dai',
    name: 'Bóng Dài',
    good: 'Ngọc Ảnh ra nhiều, lướt né hồi nhanh hơn 15%',
    bad: 'quái đánh đau hơn 10%',
    mods: { lean: { shadow: 2.2 }, dodge: 0.85, foeDamage: 1.1 },
  },
  {
    id: 'gia_ret',
    name: 'Giá Rét',
    good: 'Ngọc Băng ra nhiều, quái chậm hơn 10%',
    bad: 'nội lực nhận được bớt 12%',
    mods: { lean: { ice: 2.2 }, foeSpeed: 0.9, energy: 0.88 },
  },
];
export const caveOmen = (id: unknown): CaveOmen | undefined => CAVE_OMENS.find((o) => o.id === id);
/** The same for everybody all day long, and never the same two days running. */
export function omenOf(dateKey: string): CaveOmen {
  const day = Math.floor(Date.parse(`${dateKey}T00:00:00Z`) / 86_400_000);
  return CAVE_OMENS[(((day * 3) % CAVE_OMENS.length) + CAVE_OMENS.length) % CAVE_OMENS.length]!;
}

/** When the thief wears a red hat and chests come with a ribbon. Only to look at. */
export const christmasIn = (dateKey: string): boolean => {
  const day = dateKey.slice(5);
  return day >= '12-10' || day <= '01-03';
};
/** Where a miner who was dug out sits for the rest of the day, and what they have to tell. */
export const CAVE_MINER = { x: 676, y: 598 };
export const MINER_TALES = [
  'Ơn đào tôi lên, tôi nhớ mãi!',
  'Xe goòng húc trúng ai là người đó choáng. Cứ đánh vào xe.',
  'Thùng thuốc nổ không chừa ai đâu, châm xong thì chạy.',
  'Kẻ canh thang máy cũng biết mỏi. Đánh cho gục thế rồi hãy ra đòn mạnh.',
  'Nền cháy thì leo lên bệ đá. Tôi sống sót nhờ vậy đó.',
] as const;

// ---------------------------------------------------------------- the sky over the town

export type SkyId = 'giong' | 'mua' | 'nang';
export const CAVE_SKIES: Record<SkyId, { name: string; text: string; mods: Partial<CaveMods> }> = {
  giong: { name: 'Trời giông', text: 'Ngọc Lôi dễ gặp hơn', mods: { lean: { thunder: 1.6 } } },
  mua: { name: 'Trời mưa', text: 'Nước ngấm vào hang, suối và bình máu hồi thêm 10%', mods: { heal: 1.1 } },
  nang: { name: 'Trời nắng', text: 'Ngọc Lửa dễ gặp hơn', mods: { lean: { fire: 1.6 } } },
};
export function skyOf(condition: WeatherCondition | undefined, solarHour = 12): SkyId | null {
  if (condition === 'thunderstorm') return 'giong';
  if (condition === 'rain' || condition === 'heavy_rain' || condition === 'drizzle') return 'mua';
  if (condition === 'clear' && solarHour >= 6 && solarHour < 18) return 'nang';
  return null;
}

/** All of them together. */
export function caveMods(dish?: unknown, omen?: unknown, sky?: SkyId | null): CaveMods {
  const out: CaveMods = {
    maxHp: 0,
    heavy: 1,
    heal: 1,
    energy: 1,
    dodge: 1,
    rerolls: 0,
    foeHp: 1,
    foeDamage: 1,
    foeSpeed: 1,
    essence: 1,
    things: 1,
    lean: {},
  };
  for (const mods of [caveDish(dish)?.mods, caveOmen(omen)?.mods, sky ? CAVE_SKIES[sky]?.mods : undefined]) {
    if (!mods) continue;
    out.maxHp += mods.maxHp ?? 0;
    out.rerolls += mods.rerolls ?? 0;
    for (const key of [
      'heavy',
      'heal',
      'energy',
      'dodge',
      'foeHp',
      'foeDamage',
      'foeSpeed',
      'essence',
      'things',
    ] as const)
      out[key] *= mods[key] ?? 1;
    for (const [e, n] of Object.entries(mods.lean ?? {}) as [GemElement, number][])
      out.lean[e] = (out.lean[e] ?? 1) * n;
  }
  return out;
}

// ---------------------------------------------------------------- the book

export const LORE_FOES = [
  'slime',
  'bat',
  'hound',
  'golem',
  'scorpion',
  'serpent',
  'wraith',
  'mimic',
] as const satisfies readonly CaveEnemyKind[];
export const LORE_FOE_NAMES: Record<(typeof LORE_FOES)[number], string> = {
  slime: 'Slime Tinh Thể',
  bat: 'Dơi Thạch Anh',
  hound: 'Chó Săn Pha Lê',
  golem: 'Người Đá',
  scorpion: 'Bọ Cạp Hổ Phách',
  serpent: 'Rắn Ngọc',
  wraith: 'Oán Linh',
  mimic: 'Kẻ Trộm Ngọc',
};
export interface CaveLore {
  gems: GemId[];
  foes: string[];
  reactions: ReactionId[];
  /** Regions whose guardian has fallen. */
  guardians: number[];
}
export const emptyLore = (): CaveLore => ({ gems: [], foes: [], reactions: [], guardians: [] });
/** Only what there is, each once, in a fixed order. */
export function mergeLore(
  a: Partial<CaveLore> | null | undefined,
  b: Partial<CaveLore> | null | undefined,
): CaveLore {
  const all = <T>(known: readonly T[], x: readonly T[] = [], y: readonly T[] = []) =>
    known.filter((k) => x.includes(k) || y.includes(k));
  return {
    gems: all(
      CAVE_GEMS.map((g) => g.id),
      a?.gems?.filter(isGemId),
      b?.gems?.filter(isGemId),
    ),
    foes: all<string>(LORE_FOES, a?.foes, b?.foes),
    reactions: all(
      REACTIONS.map((r) => r.id),
      a?.reactions,
      b?.reactions,
    ),
    guardians: all([1, 2, 3, 4, 5, 6], a?.guardians, b?.guardians),
  };
}
export const LORE_SIZE = CAVE_GEMS.length + LORE_FOES.length + REACTIONS.length + 6;
export const loreCount = (l: CaveLore): number =>
  l.gems.length + l.foes.length + l.reactions.length + l.guardians.length;

/** What the first fall of each guardian brings: something to put up at home, and something to be called. */
export interface CaveTrophy {
  region: number;
  itemId: string;
  title: string;
  fame: number;
}
export const CAVE_TROPHIES: readonly CaveTrophy[] = [
  { region: 1, itemId: 'furn_cave_moss', title: 'Người Dỗ Slime', fame: 10 },
  { region: 2, itemId: 'furn_cave_amber', title: 'Kẻ Phá Đá', fame: 15 },
  { region: 3, itemId: 'furn_cave_spore', title: 'Thợ Săn Nấm Rung', fame: 20 },
  { region: 4, itemId: 'furn_cave_frost', title: 'Người Bẻ Tia Băng', fame: 30 },
  { region: 5, itemId: 'furn_cave_magma', title: 'Kẻ Đi Trên Lửa', fame: 40 },
  { region: 6, itemId: 'furn_cave_void', title: 'Chúa Tể Hang Ngọc', fame: 60 },
];
export const LORE_TITLE = { title: 'Người Chép Sử Hang Ngọc', fame: 100 };

const statue = (
  kind: string,
  color: string,
  name: string,
  rarity: ItemDefinitionSeed['rarity'],
  text: string,
) =>
  ({
    id: `furn_cave_${kind}`,
    type: 'furniture',
    sprite: `cavestatue_${kind}:${color}`,
    size: { w: 2, h: 2 },
    decor: 12,
    name,
    rarity,
    coinPrice: 0,
    description: `${text} Chỉ trao cho người hạ được nó, không bán ở đâu.`,
  }) satisfies ItemDefinitionSeed;
export const CAVE_TROPHY_SEEDS: readonly ItemDefinitionSeed[] = [
  statue('moss', '#2cc79c', 'Tượng Chúa Slime', 'rare', 'Slime đội vương miện, tạc từ ngọc lam của tầng ba.'),
  statue('amber', '#f5b82e', 'Tượng Cự Thạch', 'rare', 'Cự Thạch Hộ Mỏ thu nhỏ, vai còn vết húc vào cột đá.'),
  statue('spore', '#d946ef', 'Tượng Xà Mẫu', 'epic', 'Xà Mẫu cuộn mình dưới tán nấm.'),
  statue('frost', '#38bdf8', 'Tượng Băng Đế', 'epic', 'Băng Đế Huyền Tinh, sờ vào thấy mát tay.'),
  statue(
    'magma',
    '#f97316',
    'Tượng Hỏa Ngục',
    'legendary',
    'Thần Tượng Hỏa Ngục, trong ngực vẫn còn đốm than.',
  ),
  statue(
    'void',
    '#c084fc',
    'Tượng Chúa Tể Hư Không',
    'legendary',
    'Chúa Tể Hư Không, nhìn lâu thấy nó nhìn lại.',
  ),
];
