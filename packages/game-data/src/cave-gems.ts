import type { CaveWeapon } from './cave.js';

/** The six kinds of gem. They are set into the weapon for one expedition and crumble when it ends. */
export type GemElement = 'fire' | 'ice' | 'thunder' | 'blood' | 'shadow' | 'earth';

export interface GemElementInfo {
  name: string;
  color: string;
  colorHex: number;
  /** What three different gems of the kind do together. */
  resonance: string;
  /** What the kind adds to a secret technique, or to the surge of a weapon without one. */
  burst: string;
}

export const GEM_ELEMENTS: Record<GemElement, GemElementInfo> = {
  fire: {
    name: 'Lửa',
    color: '#f97316',
    colorHex: 0xf97316,
    resonance: 'Đòn kết chuỗi phóng một sóng lửa về phía trước.',
    burst: 'Để lại nền cháy 3 giây.',
  },
  ice: {
    name: 'Băng',
    color: '#38bdf8',
    colorHex: 0x38bdf8,
    resonance: 'Quái gục khi đang đông thì vỡ, làm đông quái bên cạnh.',
    burst: 'Đông cứng quái thường, làm chậm trùm.',
  },
  thunder: {
    name: 'Lôi',
    color: '#facc15',
    colorHex: 0xfacc15,
    resonance: 'Mọi đòn đều nảy sang một quái gần đó.',
    burst: 'Mỗi quái trúng đòn phóng sét sang một con khác.',
  },
  blood: {
    name: 'Huyết',
    color: '#fb7185',
    colorHex: 0xfb7185,
    resonance: 'Máu hồi thừa thành khiên, tối đa 30.',
    burst: 'Hồi 15% sát thương gây ra, tối đa 40 máu.',
  },
  shadow: {
    name: 'Ảnh',
    color: '#a78bfa',
    colorHex: 0xa78bfa,
    resonance: 'Né đúng lúc làm cả phòng chậm lại 1,5 giây.',
    burst: 'Hồi ngay lướt né, đòn kế chắc chắn chí mạng.',
  },
  earth: {
    name: 'Thổ',
    color: '#c08a4a',
    colorHex: 0xc08a4a,
    resonance: 'Đòn mạnh làm choáng cả tinh anh.',
    burst: 'Nhận khiên 30 máu.',
  },
};
export const GEM_ELEMENT_IDS = Object.keys(GEM_ELEMENTS) as GemElement[];

export type GemId =
  | 'ember'
  | 'blast'
  | 'trail'
  | 'melt'
  | 'rime'
  | 'shatter'
  | 'iceguard'
  | 'chill'
  | 'arc'
  | 'charge'
  | 'static'
  | 'recoil'
  | 'thirst'
  | 'oath'
  | 'heart'
  | 'mend'
  | 'wind'
  | 'riposte'
  | 'afterimage'
  | 'opening'
  | 'skin'
  | 'quake'
  | 'thorns'
  | 'vein';

export interface GemDef {
  id: GemId;
  element: GemElement;
  name: string;
  /** Its strength at each of the three levels. */
  values: readonly [number, number, number];
  /** `{v}` stands for the strength. */
  text: string;
}

const gem = (
  id: GemId,
  element: GemElement,
  name: string,
  values: readonly [number, number, number],
  text: string,
): GemDef => ({ id, element, name, values, text });

export const CAVE_GEMS: readonly GemDef[] = [
  gem('ember', 'fire', 'Hỏa Tâm', [15, 22, 30], 'Đòn trúng đốt thêm {v}% sát thương trong 3 giây.'),
  gem('blast', 'fire', 'Bùng Nổ', [60, 90, 120], 'Quái gục khi đang cháy nổ lan {v}% sát thương vũ khí.'),
  gem('trail', 'fire', 'Vệt Lửa', [35, 50, 70], 'Lướt né để lại vệt cháy, {v}% sát thương vũ khí mỗi nhịp.'),
  gem('melt', 'fire', 'Nung Chảy', [8, 12, 16], 'Quái đang cháy chịu thêm {v}% sát thương.'),
  gem('rime', 'ice', 'Sương Giá', [5, 4, 3], 'Trúng đủ {v} đòn thì đông cứng 1 giây.'),
  gem('shatter', 'ice', 'Vỡ Vụn', [40, 60, 80], 'Đánh quái đang đông thêm {v}% sát thương.'),
  gem('iceguard', 'ice', 'Giáp Băng', [12, 10, 8], 'Cứ {v} giây chặn hẳn một đòn.'),
  gem('chill', 'ice', 'Gió Buốt', [10, 15, 20], 'Quái ở gần đi chậm {v}%.'),
  gem('arc', 'thunder', 'Tia Nảy', [2, 3, 4], 'Cứ bốn nhịp đòn, sét nảy sang {v} quái.'),
  gem('charge', 'thunder', 'Nạp Điện', [150, 200, 260], 'Mỗi 10 liên kích giáng sét {v}% sát thương vũ khí.'),
  gem('static', 'thunder', 'Tĩnh Điện', [6, 9, 12], 'Tăng {v}% tỉ lệ chí mạng.'),
  gem('recoil', 'thunder', 'Sét Dội', [60, 90, 120], 'Bị đánh trúng thì phóng sét {v}% sát thương vũ khí.'),
  gem(
    'thirst',
    'blood',
    'Khát Máu',
    [2, 3, 4],
    'Hồi máu bằng {v}% sát thương gây ra, tối đa {v} máu mỗi giây.',
  ),
  gem('oath', 'blood', 'Huyết Thệ', [15, 22, 30], 'Dưới 40% máu, sát thương tăng {v}%.'),
  gem('heart', 'blood', 'Tim Ngọc', [15, 25, 35], 'Tăng {v} máu tối đa.'),
  gem('mend', 'blood', 'Hồi Sức', [10, 15, 20], 'Xong mỗi phòng hồi {v} máu.'),
  gem('wind', 'shadow', 'Bước Gió', [15, 22, 30], 'Lướt né hồi nhanh hơn {v}%.'),
  gem('riposte', 'shadow', 'Phản Kích', [60, 90, 120], 'Né đúng lúc, đòn kế thêm {v}% sát thương.'),
  gem('afterimage', 'shadow', 'Tàn Ảnh', [60, 90, 120], 'Lướt né để lại bóng nổ {v}% sát thương vũ khí.'),
  gem('opening', 'shadow', 'Sơ Hở', [20, 30, 40], 'Quái đang choáng hoặc hụt đòn chịu thêm {v}%.'),
  gem('skin', 'earth', 'Da Đá', [8, 12, 16], 'Giảm {v}% sát thương phải nhận.'),
  gem(
    'quake',
    'earth',
    'Địa Chấn',
    [40, 60, 80],
    'Đòn mạnh gây chấn động {v}% sát thương vũ khí quanh người.',
  ),
  gem('thorns', 'earth', 'Phản Chấn', [60, 90, 120], 'Bị đánh thì trả lại {v}% sát thương vũ khí.'),
  gem('vein', 'earth', 'Mạch Quặng', [25, 40, 60], 'Thêm {v}% Tinh Túy Ngọc nhặt được.'),
];
const BY_ID = new Map(CAVE_GEMS.map((g) => [g.id, g]));
export const gemDef = (id: GemId): GemDef => BY_ID.get(id)!;
export const isGemId = (id: unknown): id is GemId => typeof id === 'string' && BY_ID.has(id as GemId);

export interface CaveGem {
  id: GemId;
  level: 1 | 2 | 3;
}
export const GEM_SLOTS = 5;
export const GEMS_TO_RESONATE = 3;
/** However the gems are put together, they never do more than this to a blow. */
export const GEM_POWER_CAP = 2.2;

export const gemText = ({ id, level }: CaveGem): string =>
  gemDef(id).text.replaceAll('{v}', String(gemDef(id).values[level - 1]));

/** Strength of a gem in the weapon, 0 without it. */
export function gemValue(gems: readonly CaveGem[], id: GemId): number {
  const own = gems.find((g) => g.id === id);
  return own ? gemDef(id).values[own.level - 1]! : 0;
}

/** The weapons with a secret technique have a kind of their own, and count as one gem of it. */
const WEAPON_ELEMENT: Partial<Record<CaveWeapon, GemElement>> = {
  flame: 'fire',
  frost: 'ice',
  spear_dragon: 'thunder',
  staff_star: 'thunder',
  twin_moon: 'blood',
  dagger_night: 'shadow',
  bow_light: 'shadow',
  axe_quake: 'earth',
  shield_turtle: 'earth',
  boomerang_storm: 'shadow',
  flail_meteor: 'fire',
  mace_thunder: 'thunder',
  whip_jade: 'blood',
  wand_aurora: 'ice',
};
/** A weapon in somebody's hand: the kind it was given, and for how many gems of that kind it counts. */
export interface ArmInHand {
  id: CaveWeapon;
  kind: GemElement | null;
  counts: number;
}
/** Which kind a weapon is of: that of its make, unless its skill has come far enough for another to be chosen. */
export function armInHand(
  id: CaveWeapon,
  arts?: { mastery: Record<string, number>; kinds: Record<string, GemElement> } | null,
): ArmInHand {
  const level = arts?.mastery[id] ?? 0;
  const kind = arts?.kinds[id] ?? WEAPON_ELEMENT[id] ?? null;
  return { id, kind, counts: kind ? (level >= 5 ? 2 : 1) : 0 };
}
export const weaponElement = (weapon: CaveWeapon | ArmInHand): GemElement | null =>
  typeof weapon === 'string' ? (WEAPON_ELEMENT[weapon] ?? null) : weapon.kind;

/** How many of a kind there are, the weapon's own included. */
export function elementCount(
  gems: readonly CaveGem[],
  weapon: CaveWeapon | ArmInHand,
  element: GemElement,
): number {
  return (
    gems.filter((g) => gemDef(g.id).element === element).length +
    (weaponElement(weapon) === element ? (typeof weapon === 'string' ? 1 : weapon.counts) : 0)
  );
}
export const resonances = (gems: readonly CaveGem[], weapon: CaveWeapon | ArmInHand): GemElement[] =>
  GEM_ELEMENT_IDS.filter((e) => elementCount(gems, weapon, e) >= GEMS_TO_RESONATE);

/** Two kinds that act upon one another, once there are two gems of each. */
export type ReactionId = 'steam' | 'overload' | 'conduct' | 'siphon' | 'magma' | 'bulwark';
export const REACTIONS: readonly {
  id: ReactionId;
  pair: readonly [GemElement, GemElement];
  name: string;
  text: string;
}[] = [
  {
    id: 'steam',
    pair: ['fire', 'ice'],
    name: 'Hơi Nước',
    text: 'Quái vừa cháy vừa lạnh bị mù, đánh hụt 2 giây.',
  },
  {
    id: 'overload',
    pair: ['fire', 'thunder'],
    name: 'Nổ Điện',
    text: 'Sét đánh vào quái đang cháy thì nổ lan.',
  },
  { id: 'conduct', pair: ['ice', 'thunder'], name: 'Siêu Dẫn', text: 'Quái đang lạnh nhận sét gấp rưỡi.' },
  { id: 'siphon', pair: ['blood', 'shadow'], name: 'Hút Bóng', text: 'Né đúng lúc hồi 6 máu.' },
  { id: 'magma', pair: ['fire', 'earth'], name: 'Dung Nham', text: 'Đòn mạnh để lại vũng lửa hại quái.' },
  {
    id: 'bulwark',
    pair: ['blood', 'earth'],
    name: 'Thành Lũy',
    text: 'Đang có khiên thì đòn mạnh mạnh thêm 35%.',
  },
];
export const GEMS_TO_REACT = 2;
export const reactions = (gems: readonly CaveGem[], weapon: CaveWeapon | ArmInHand): ReactionId[] =>
  REACTIONS.filter((r) => r.pair.every((e) => elementCount(gems, weapon, e) >= GEMS_TO_REACT)).map(
    (r) => r.id,
  );

/** Gems to choose from: all different, none that is finished already, and rather of the kinds one has begun with. */
export function rollGems(
  rng: () => number,
  gems: readonly CaveGem[],
  weapon: CaveWeapon | ArmInHand,
  count = 3,
  level: 1 | 2 = 1,
  /** Kinds that turn up more often today. */
  lean: Partial<Record<GemElement, number>> = {},
): CaveGem[] {
  const left = CAVE_GEMS.filter((g) => gems.find((o) => o.id === g.id)?.level !== 3);
  const out: CaveGem[] = [];
  while (out.length < count && left.length) {
    const weights = left.map(
      (g) => (1 + Math.min(3, elementCount(gems, weapon, g.element)) * 0.6) * (lean[g.element] ?? 1),
    );
    let at = rng() * weights.reduce((a, w) => a + w, 0);
    let i = 0;
    while (i < left.length - 1 && (at -= weights[i]!) >= 0) i++;
    const [def] = left.splice(i, 1);
    const own = gems.find((g) => g.id === def!.id)?.level ?? 0;
    out.push({ id: def!.id, level: Math.min(3, Math.max(own + 1, level)) as CaveGem['level'] });
  }
  return out;
}

/** The gem set in: over the same one it raises it, `instead` of another it takes its place. Null when there is no room. */
export function setGem(gems: readonly CaveGem[], next: CaveGem, instead?: GemId): CaveGem[] | null {
  if (gems.some((g) => g.id === next.id)) return gems.map((g) => (g.id === next.id ? { ...next } : g));
  if (gems.length < GEM_SLOTS) return [...gems, { ...next }];
  if (!instead || !gems.some((g) => g.id === instead)) return null;
  return gems.map((g) => (g.id === instead ? { ...next } : g));
}

/** Gems handed out at the gate, so that nobody has to walk down from the top. Of one kind, up to three. */
export const STARTING_GEMS = [0, 1, 2, 3, 4, 4] as const;
export function startingGems(region: number, element: GemElement, rng: () => number): CaveGem[] {
  const count = STARTING_GEMS[region - 1] ?? 0;
  const own = CAVE_GEMS.filter((g) => g.element === element);
  const others = CAVE_GEMS.filter((g) => g.element !== element);
  const out: CaveGem[] = [];
  while (out.length < count) {
    const from = out.length < 3 ? own : others;
    out.push({ id: from.splice(Math.floor(rng() * from.length), 1)[0]!.id, level: 1 });
  }
  return out;
}
