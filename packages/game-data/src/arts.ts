/**
 * What somebody makes of themselves beside the weapon in hand: up to four techniques, how each of them is meant, the
 * seals of two guardians that were beaten in the Abyss, and how far the skill of each weapon has come.
 *
 * Nobody is born with any of it. Techniques, manuals and souls fall from guardians, by luck alone (`rollDrops`).
 */
import { CAVE_WEAPONS } from './cave.js';
import { GEM_ELEMENT_IDS, type GemElement } from './cave-gems.js';
import { CAVE_REGIONS } from './cave-trip.js';
import { MARTIAL_SKILLS, type MartialSkillId } from './martial.js';
import { isSoul, SOUL_IDS, type SoulId } from './souls.js';

export type ArtSkill = Exclude<MartialSkillId, 'slash'>;
export const ART_SLOTS = 4;
/** All there are to choose from; the slash is the plain blow of the ring. */
export const ART_SKILLS = MARTIAL_SKILLS.filter(
  (s): s is Extract<(typeof MARTIAL_SKILLS)[number], { id: ArtSkill }> => s.id !== 'slash',
);
/** What the dojo lends to whoever steps into the ring, where nobody is stronger for what they own. */
export const FIRST_SET: readonly ArtSkill[] = ['wave', 'spin', 'bolt', 'guard'];

export const ART_LEVELS = 5;
/** How much more a technique does at a level. */
export const artPower = (level: number): number => 1 + 0.12 * (Math.max(1, Math.min(ART_LEVELS, level)) - 1);
/** How much sooner it comes back. */
export const artHaste = (level: number): number => 1 - 0.04 * (Math.max(1, Math.min(ART_LEVELS, level)) - 1);

// ---------------------------------------------------------------- what guardians drop

/** Whose seals of a technique each guardian carries. */
export const GUARDIAN_ARTS: readonly (readonly ArtSkill[])[] = [
  ['wave', 'spin'],
  ['guard'],
  ['heal'],
  ['bolt'],
  ['rain'],
  ['step'],
];
export const guardianOfArt = (id: ArtSkill): number => 1 + GUARDIAN_ARTS.findIndex((a) => a.includes(id));
/** For every fall of a guardian, whoever has had a hand in it for themselves. */
export const DROPS = {
  art: 0.1,
  manual: 0.05,
  /** A soul that is not theirs yet: one fall in a hundred thousand. Whoever has them all finds none. */
  soul: 0.00001,
  /** The guardian of the world comes once a day and has three times as much with it. */
  world: 3,
  /** A seal of a technique that cannot get any better crumbles to essence. */
  spare: 20,
} as const;
export type CaveDrop =
  | { kind: 'art'; id: ArtSkill; level: number }
  | { kind: 'essence'; id: ArtSkill; amount: number }
  | { kind: 'manual'; have: number }
  | { kind: 'soul'; id: SoulId };

/** What falls from a guardian, 0 for the one of the world, and what somebody then has. Every piece for itself, by luck. */
export function rollDrops(
  arts: CaveArts,
  region: number,
  rng: () => number,
): { arts: CaveArts; essence: number; drops: CaveDrop[] } {
  const more = region ? 1 : DROPS.world;
  const drops: CaveDrop[] = [];
  let [next, essence] = [arts, 0];
  if (rng() < DROPS.art * more) {
    const from = region ? GUARDIAN_ARTS[region - 1]! : ART_SKILLS.map((s) => s.id);
    const id = from[Math.floor(rng() * from.length)]!;
    const level = (arts.known[id] ?? 0) + 1;
    if (level > ART_LEVELS) {
      essence += DROPS.spare;
      drops.push({ kind: 'essence', id, amount: DROPS.spare });
    } else {
      next = caveArts({ ...next, known: { ...next.known, [id]: level } });
      drops.push({ kind: 'art', id, level });
    }
  }
  if (rng() < DROPS.manual * more) {
    next = { ...next, manuals: next.manuals + 1 };
    drops.push({ kind: 'manual', have: next.manuals });
  }
  const missing = SOUL_IDS.filter((id) => !next.souls.includes(id));
  if (missing.length && rng() < DROPS.soul * more) {
    const id = missing[Math.floor(rng() * missing.length)]!;
    next = caveArts({ ...next, souls: [...next.souls, id] });
    drops.push({ kind: 'soul', id });
  }
  return { arts: next, essence, drops };
}

// ---------------------------------------------------------------- the skill of a weapon

export const MASTERY_MAX = 5;
/** What a manual studied for a weapon makes of its secret technique, or of the surge of one that has none. */
export const masteryPower = (level: number): number => 1 + 0.12 * Math.max(0, Math.min(MASTERY_MAX, level));
/** From this level on the weapon takes on a kind of one's choosing, and from the last on it counts for two of it. */
export const MASTERY_KIND = 1;
/** From here on pouring out also does what the kind of the weapon does, in tune or not. */
export const MASTERY_BURST = 3;
export const MASTERY_STEPS: readonly string[] = [
  'Kỹ năng phím L mạnh thêm 12%. Được chọn hệ nguyên tố cho vũ khí.',
  'Kỹ năng phím L mạnh thêm 24%.',
  'Mạnh thêm 36%. Dốc nội lực luôn kèm hiệu ứng của hệ đang chọn.',
  'Mạnh thêm 48%.',
  'Mạnh thêm 60%. Vũ khí tính như hai viên ngọc cùng hệ.',
];

const isArt = (id: unknown): id is ArtSkill => ART_SKILLS.some((s) => s.id === id);

// ---------------------------------------------------------------- forms

export type FormSide = 'a' | 'b';
export interface SkillForm {
  name: string;
  text: string;
}
/** Two ways to mean each technique. Learnt once with essence, then changed as one likes. In the cave only. */
export const SKILL_FORMS: Record<ArtSkill, Record<FormSide, SkillForm>> = {
  wave: {
    a: { name: 'Xuyên Vân', text: 'Lướt xa gấp rưỡi, sát thương thêm 20%.' },
    b: { name: 'Hồi Phong', text: 'Hạ được quái thì dùng lại được ngay.' },
  },
  spin: {
    a: { name: 'Hút Sen', text: 'Kéo quái lại gần thay vì đẩy ra.' },
    b: { name: 'Song Liên', text: 'Xoay thêm vòng nữa, mạnh bằng 60%.' },
  },
  guard: {
    a: { name: 'Phản Kiếm', text: 'Phản chấn mạnh gấp ba.' },
    b: { name: 'Kim Thân', text: 'Giữ được 3 giây.' },
  },
  bolt: {
    a: { name: 'Khai Phiến', text: 'Kiếm tỏa hình quạt thay vì bay thẳng.' },
    b: { name: 'Nhất Kiếm', text: 'Dồn cả ba vào kẻ đầu tiên, mạnh thêm 80%.' },
  },
  rain: {
    a: { name: 'Mưa Dai', text: 'Rơi ba đợt, mỗi đợt mạnh bằng 50%.' },
    b: { name: 'Thiên Kiếm', text: 'Làm trùm và tinh anh mất thế rất nhanh.' },
  },
  step: {
    a: { name: 'Thế Thân', text: 'Quái đuổi theo bóng cho tới khi nó nổ.' },
    b: { name: 'Ảnh Sát', text: 'Đòn kế tiếp chắc chắn chí mạng, mạnh thêm 50%.' },
  },
  heal: {
    a: { name: 'Hồi Xuân', text: 'Hồi 40 máu, bạn đứng gần cũng được hồi.' },
    b: { name: 'Vận Khí', text: 'Hồi thêm 35 nội lực.' },
  },
};
export const FORM_COST = 40;

// ---------------------------------------------------------------- the Abyss and its seals

export const ABYSS_MAX = 5;
/** It opens when the last guardian of the cave has fallen. */
export const ABYSS_FROM_FLOOR = CAVE_REGIONS.length * 3;
export interface AbyssRule {
  /** What is new at this depth; all that came before stays. */
  text: string;
  foeHp: number;
  foeDamage: number;
}
export const ABYSS: readonly AbyssRule[] = [
  { text: 'Quái vùng nào cũng mạnh như vùng cuối. Trùm tung đại chiêu ba lần.', foeHp: 1.1, foeDamage: 1 },
  { text: 'Đợt quái nào cũng có một con tinh anh.', foeHp: 1.35, foeDamage: 1.1 },
  {
    text: 'Trùm học thêm đại chiêu của trùm khác, đánh nối ngay sau chiêu của nó.',
    foeHp: 1.6,
    foeDamage: 1.2,
  },
  { text: 'Suối và bình máu chỉ hồi một nửa.', foeHp: 1.8, foeDamage: 1.25 },
  {
    text: 'Trùm còn 35% máu thì nổi điên: ra đòn nhanh hơn và gọi chiêu nhỏ liên tục.',
    foeHp: 2.05,
    foeDamage: 1.32,
  },
];
export const abyssRule = (depth: number): AbyssRule | null => ABYSS[depth - 1] ?? null;
/** Essence is worth more down there. */
export const abyssEssence = (depth: number): number => 1 + 0.4 * depth;
/** For the first time a guardian falls at a depth. */
export const abyssFirst = (depth: number): number => 15 * depth;
export const ABYSS_TITLES = {
  first: { title: 'Kẻ Xuống Vực', fame: 40 },
  all: { title: 'Chúa Tể Vực Sâu', fame: 150 },
} as const;

export const SEAL_SLOTS = 2;
export interface CaveSeal {
  region: number;
  name: string;
  color: number;
  /** What it is worth at its three levels, and how that is said. */
  values: readonly [number, number, number];
  text: (value: number) => string;
}
export const CAVE_SEALS: readonly CaveSeal[] = [
  {
    region: 1,
    name: 'Ấn Triều Dâng',
    color: 0x2dd4bf,
    values: [2, 3, 4],
    text: (n) => `Mỗi con quái ngã hồi ${n} máu.`,
  },
  {
    region: 2,
    name: 'Ấn Sơn Nhạc',
    color: 0xf59e0b,
    values: [25, 40, 60],
    text: (n) => `Sau khi lướt né, đòn kế tiếp mạnh thêm ${n}%.`,
  },
  {
    region: 3,
    name: 'Ấn Độc Xà',
    color: 0xa3e635,
    values: [20, 30, 45],
    text: (n) => `Kẻ trúng chiêu võ đường ngấm độc, mất thêm ${n}% trong 3 giây.`,
  },
  {
    region: 4,
    name: 'Ấn Băng Tâm',
    color: 0x7dd3fc,
    values: [24, 18, 13],
    text: (n) => `Cứ ${n} giây chặn trọn một đòn.`,
  },
  {
    region: 5,
    name: 'Ấn Hỏa Tâm',
    color: 0xf97316,
    values: [12, 18, 25],
    text: (n) => `Chiêu võ đường hồi nhanh hơn ${n}%.`,
  },
  {
    region: 6,
    name: 'Ấn Hư Không',
    color: 0xc084fc,
    values: [40, 70, 100],
    text: (n) =>
      n >= 100
        ? 'Dốc nội lực thì mọi chiêu võ đường hồi lại ngay.'
        : `Dốc nội lực thì mọi chiêu võ đường bớt ${n}% thời gian hồi.`,
  },
];
/** The first time a guardian falls in the Abyss brings its seal; deeper down it grows. */
export const sealLevel = (depth: number): 0 | 1 | 2 | 3 =>
  depth >= 5 ? 3 : depth >= 3 ? 2 : depth >= 1 ? 1 : 0;

// ---------------------------------------------------------------- what an account keeps of it

export interface CaveArts {
  /** Techniques whose seal has been found, and how good each is. */
  known: Partial<Record<ArtSkill, number>>;
  /** Up to four of them, taken along into the cave. */
  set: ArtSkill[];
  /** The four one borrows in the ring of the dojo. */
  duel: ArtSkill[];
  /** Manuals not studied yet, and what those that were have made of each weapon. */
  manuals: number;
  mastery: Record<string, number>;
  /** The kind somebody has given a weapon. */
  kinds: Record<string, GemElement>;
  /** Forms that were learnt, as `wave:a`. */
  forms: string[];
  /** Which of them is in use. */
  form: Partial<Record<ArtSkill, FormSide>>;
  /** Regions whose seals are worn. */
  seals: number[];
  /** How deep the guardian of each region was beaten. */
  depth: Partial<Record<number, number>>;
  /** Souls that were found, and the one they turn into. */
  souls: SoulId[];
  soul: SoulId | null;
}
export type ArtsChoice = Pick<CaveArts, 'set' | 'duel' | 'form' | 'seals' | 'kinds' | 'soul'>;

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const once = <T>(items: T[]): T[] => [...new Set(items)];

/** Four of the techniques, each once; whatever is missing is filled with the first ones. */
export function wholeSet(set: unknown): ArtSkill[] {
  const chosen = once(list(set).filter(isArt)).slice(0, ART_SLOTS);
  for (const id of [...FIRST_SET, ...ART_SKILLS.map((s) => s.id)])
    if (chosen.length < ART_SLOTS && !chosen.includes(id)) chosen.push(id);
  return chosen;
}

/** Up to four of those somebody knows; a free place goes to whatever else they know. */
function ownSet(set: unknown, known: CaveArts['known']): ArtSkill[] {
  const chosen = once([...list(set).filter(isArt), ...ART_SKILLS.map((s) => s.id)]);
  return chosen.filter((id) => known[id]).slice(0, ART_SLOTS);
}

/** Whatever has been written down, as something that can be true. Nobody uses what they do not have. */
export function caveArts(raw: unknown): CaveArts {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const forms = once(
    list(r.forms).filter((f): f is string => {
      const [skill, side, more] = String(f).split(':');
      return isArt(skill) && (side === 'a' || side === 'b') && more === undefined;
    }),
  );
  const level = (n: unknown, most: number) =>
    Number.isInteger(n) ? Math.min(most, Math.max(0, n as number)) : 0;
  const known: CaveArts['known'] = {};
  for (const { id } of ART_SKILLS) {
    const n = level((r.known as Record<string, unknown> | undefined)?.[id], ART_LEVELS);
    if (n) known[id] = n;
  }
  const mastery: CaveArts['mastery'] = {};
  const kinds: CaveArts['kinds'] = {};
  for (const { id } of CAVE_WEAPONS) {
    const n = level((r.mastery as Record<string, unknown> | undefined)?.[id], MASTERY_MAX);
    if (n) mastery[id] = n;
    const kind = (r.kinds as Record<string, unknown> | undefined)?.[id] as GemElement;
    if (n >= MASTERY_KIND && GEM_ELEMENT_IDS.includes(kind)) kinds[id] = kind;
  }
  const form: CaveArts['form'] = {};
  for (const [skill, side] of Object.entries((r.form ?? {}) as Record<string, unknown>))
    if (isArt(skill) && (side === 'a' || side === 'b') && forms.includes(`${skill}:${side}`))
      form[skill] = side;
  const depth: CaveArts['depth'] = {};
  for (const { region } of CAVE_REGIONS) {
    const n = Number((r.depth as Record<number, unknown> | undefined)?.[region]);
    if (Number.isInteger(n) && n >= 1) depth[region] = Math.min(ABYSS_MAX, n);
  }
  const seals = once(list(r.seals).map(Number))
    .filter((region) => sealLevel(depth[region] ?? 0) > 0)
    .slice(0, SEAL_SLOTS);
  const souls = once(list(r.souls).filter(isSoul));
  return {
    known,
    set: ownSet(r.set, known),
    duel: wholeSet(r.duel),
    manuals: level(r.manuals, 999),
    mastery,
    kinds,
    forms,
    form,
    seals,
    depth,
    souls,
    soul: souls.find((id) => id === r.soul) ?? souls[0] ?? null,
  };
}
/** Whoever has not chosen anything yet. */
export const NO_ARTS: CaveArts = caveArts(null);
/** The same account with another choice; nothing is gained by choosing. */
export const chooseArts = (arts: CaveArts, choice: Partial<ArtsChoice>): CaveArts =>
  caveArts({
    ...arts,
    ...choice,
    known: arts.known,
    manuals: arts.manuals,
    mastery: arts.mastery,
    forms: arts.forms,
    depth: arts.depth,
    souls: arts.souls,
  });

/** A manual goes into a weapon. Null when there is none, or nothing left to learn. */
export function study(arts: CaveArts, weapon: string): CaveArts | null {
  const level = arts.mastery[weapon] ?? 0;
  if (arts.manuals < 1 || level >= MASTERY_MAX || !CAVE_WEAPONS.some((w) => w.id === weapon)) return null;
  return caveArts({
    ...arts,
    manuals: arts.manuals - 1,
    mastery: { ...arts.mastery, [weapon]: level + 1 },
  });
}

/** What a seal is worth to whoever wears it, 0 to everybody else. */
export function sealValue(arts: CaveArts | null | undefined, region: number): number {
  if (!arts?.seals.includes(region)) return 0;
  const level = sealLevel(arts.depth[region] ?? 0);
  return level ? CAVE_SEALS[region - 1]!.values[level - 1]! : 0;
}
/** Whether somebody may go down that far: one step at a time, in every region for itself. */
export const abyssOpen = (arts: CaveArts, region: number, depth: number, highestFloor: number): boolean =>
  depth === 0 ||
  (Number.isInteger(depth) &&
    depth >= 1 &&
    depth <= ABYSS_MAX &&
    highestFloor >= ABYSS_FROM_FLOOR &&
    depth <= (arts.depth[region] ?? 0) + 1);
