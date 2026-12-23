import { SWORD_ACTS } from './sword-styles.js';
/**
 * The 3D person every player is: one of two bodies, plus choices laid on top. Pure data, shared by the
 * web renderer, the API that stores it and the rooms that broadcast it.
 */
export const PERSON_BUILDS = ['nu', 'nam'] as const;
export type PersonBuild = (typeof PERSON_BUILDS)[number];

/** Hairstyles fit both builds. `brow` keeps the eyebrows in step with the style's own colour. */
export const PERSON_HAIR = [
  { id: 'duoi-lech', name: 'Đuôi lệch', brow: '#c9bf9a' },
  { id: 'dai-thang', name: 'Dài thẳng', brow: '#2c3050' },
  { id: 'ngang-vai', name: 'Ngang vai', brow: '#2c3050' },
  { id: 'bui-doi', name: 'Búi đôi', brow: '#7a5a4c' },
  { id: 'tai-meo', name: 'Tai mèo', brow: '#2f2a3a' },
  { id: 'tai-may', name: 'Tai máy', brow: '#aab4c0' },
  { id: 'bong-ngan', name: 'Bồng ngắn', brow: '#a8716d' },
  { id: 'roi-ngan', name: 'Rối ngắn', brow: '#2b2a44' },
] as const;
export type PersonHair = (typeof PERSON_HAIR)[number]['id'];

/** `null` anywhere means the artist's own colour. */
export const PERSON_COLORS = {
  hair: ['#4a342e', '#f0c873', '#c65a4a', '#b9a2ee', '#f3a3bb', '#7fb7d9'],
  eyes: ['#7a4a2b', '#c8862e', '#4d8f4a', '#3f7fc4', '#7d5bc0', '#c2404f'],
  skin: ['#f3d8c2', '#dcb193', '#b98766', '#8a5f47'],
} as const;
export type PersonTint = keyof typeof PERSON_COLORS;

/** Face sliders, each from -1 to 1; 0 is the face as drawn. */
export const FACE_SLIDERS = [
  { id: 'eyeSize', name: 'Cỡ mắt' },
  { id: 'eyeGap', name: 'Khoảng cách mắt' },
  { id: 'eyeTilt', name: 'Độ xếch mắt' },
  { id: 'eyeHeight', name: 'Mắt cao thấp' },
  { id: 'nose', name: 'Mũi' },
  { id: 'mouthWidth', name: 'Bề rộng miệng' },
  { id: 'mouthHeight', name: 'Miệng cao thấp' },
  { id: 'jaw', name: 'Bề rộng hàm' },
  { id: 'chin', name: 'Độ dài cằm' },
] as const;
export type FaceShape = Record<(typeof FACE_SLIDERS)[number]['id'], number>;
export const PLAIN_FACE = Object.fromEntries(FACE_SLIDERS.map((f) => [f.id, 0])) as FaceShape;

/** Where a garment sits; every garment is cut for both bodies. A dress fills both `ao` and `quan`. */
export type PersonSlot = 'ao' | 'quan' | 'giay';
export interface PersonWear {
  id: string;
  name: string;
  slots: readonly PersonSlot[];
}
export const PERSON_WEAR: readonly PersonWear[] = [
  { id: 'ao-len-nu', name: 'Áo len nơ xanh', slots: ['ao'] },
  { id: 'ao-trang', name: 'Áo trắng', slots: ['ao'] },
  { id: 'chan-vay', name: 'Chân váy', slots: ['quan'] },
  { id: 'vay-hong', name: 'Váy hồng', slots: ['ao', 'quan'] },
  { id: 'vay-xanh', name: 'Váy xanh', slots: ['ao', 'quan'] },
  { id: 'giay-nau-nu', name: 'Giày nâu', slots: ['giay'] },
  { id: 'giay-hong', name: 'Giày hồng', slots: ['giay'] },
  { id: 'ao-hoodie', name: 'Áo hoodie', slots: ['ao'] },
  { id: 'ao-len-nam', name: 'Áo len cà vạt', slots: ['ao'] },
  { id: 'quan-nam', name: 'Quần dài', slots: ['quan'] },
  { id: 'giay-nau-nam', name: 'Giày da nâu', slots: ['giay'] },
];
const wearById = new Map(PERSON_WEAR.map((w) => [w.id, w]));
const STARTER_WEAR: Record<PersonBuild, readonly string[]> = {
  nu: ['ao-len-nu', 'chan-vay', 'giay-nau-nu'],
  nam: ['ao-hoodie', 'quan-nam', 'giay-nau-nam'],
};
export const STARTER_HAIR: Record<PersonBuild, PersonHair> = { nu: 'dai-thang', nam: 'roi-ngan' };

export interface PersonLook {
  build: PersonBuild;
  hair: PersonHair;
  /** Indexes into {@link PERSON_COLORS}, or null for the artist's colour. */
  colors: Record<PersonTint, number | null>;
  face: FaceShape;
  wear: string[];
}

export const starterPerson = (build: PersonBuild): PersonLook => ({
  build,
  hair: STARTER_HAIR[build],
  colors: { hair: null, eyes: null, skin: null },
  face: { ...PLAIN_FACE },
  wear: [...STARTER_WEAR[build]],
});

/** Puts a garment on, taking off whatever used the same place; choosing a worn garment takes it off. */
export function changeWear(worn: readonly string[], id: string): string[] {
  if (worn.includes(id)) return worn.filter((w) => w !== id);
  const slots = wearById.get(id)?.slots ?? [];
  return [...worn.filter((w) => !wearById.get(w)?.slots.some((s) => slots.includes(s))), id];
}

/** Everyone in a shared street wears at least a top and a bottom; shoes are optional. */
export function dressed(build: PersonBuild, wear: readonly string[]): string[] {
  let out: string[] = [];
  for (const id of wear) if (wearById.has(id) && !out.includes(id)) out = changeWear(out, id);
  const taken = new Set(out.flatMap((id) => [...wearById.get(id)!.slots]));
  for (const id of STARTER_WEAR[build]) {
    const slots = wearById.get(id)!.slots;
    if (!slots.includes('giay') && slots.every((s) => !taken.has(s))) out.push(id);
  }
  return out.sort();
}

const isOne = <T extends string>(list: readonly T[], v: unknown): v is T => list.includes(v as T);
const HAIR_IDS = PERSON_HAIR.map((h) => h.id);

/** The only door into storage and broadcast: anything unknown falls back to something drawable. */
export function sanitizePerson(input: unknown): PersonLook | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;
  const o = input as Record<string, unknown>;
  const build: PersonBuild = isOne(PERSON_BUILDS, o.build) ? o.build : 'nu';
  const colors = (o.colors ?? {}) as Record<string, unknown>;
  const pick = (what: PersonTint): number | null => {
    const v = colors[what];
    return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < PERSON_COLORS[what].length
      ? v
      : null;
  };
  const raw = (o.face ?? {}) as Record<string, unknown>;
  const face = Object.fromEntries(
    FACE_SLIDERS.map(({ id }) => {
      const v = raw[id];
      const n = typeof v === 'number' && Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;
      return [id, Math.round(n * 10) / 10 || 0];
    }),
  ) as FaceShape;
  const wear = Array.isArray(o.wear)
    ? o.wear.slice(0, 12).filter((w): w is string => typeof w === 'string')
    : [];
  return {
    build,
    hair: isOne(HAIR_IDS, o.hair) ? o.hair : STARTER_HAIR[build],
    colors: { hair: pick('hair'), eyes: pick('eyes'), skin: pick('skin') },
    face,
    wear: dressed(build, wear),
  };
}

/** Players who have not made a character yet still get a steady one of their own. */
export function personOf(person: PersonLook | null | undefined, seed: string): PersonLook {
  if (person) return person;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
  const look = starterPerson(PERSON_BUILDS[h % 2]!);
  look.hair = HAIR_IDS[(h >>> 3) % HAIR_IDS.length]!;
  return look;
}

/** Same key, same picture. */
export function personKey(p: PersonLook): string {
  const face = FACE_SLIDERS.map((f) => Math.round(p.face[f.id] * 10)).join(',');
  const c = p.colors;
  return [
    p.build,
    p.hair,
    c.hair ?? '-',
    c.eyes ?? '-',
    c.skin ?? '-',
    face,
    [...p.wear].sort().join('+'),
  ].join('|');
}

/** One-shot moves a player may show to the whole room. The server refuses anything else. */
export const PERSON_ACTS = ['jab', 'cross', 'hook', 'smash', ...SWORD_ACTS] as const;
export type PersonAct = (typeof PERSON_ACTS)[number];
export const isPersonAct = (v: unknown): v is PersonAct => isOne(PERSON_ACTS, v);
/** What an angler's body does between the messages that carry the cast, the nibbles and the bite. */
export const ANGLER_POSES = ['ready', 'charge', 'strike', 'reel', 'fight', 'land', 'miss'] as const;
export type AnglerPose = (typeof ANGLER_POSES)[number];
export const isAnglerPose = (v: unknown): v is AnglerPose => isOne(ANGLER_POSES, v);

/**
 * Shop things that show on a person. Hats, shirts and face pieces drawn for the old flat characters have
 * no 3D version yet: whoever bought one keeps it, but the shop does not sell what nobody could see.
 */
export const isShownOnPerson = (slot: string | null | undefined): boolean =>
  slot !== 'hat' && slot !== 'top' && slot !== 'face';
