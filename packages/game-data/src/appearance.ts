import { LPC_SHOP_BY_ID, isBasicLpc } from './lpc-shop.js';

export const SKIN_TONES = ['#f6d3b3', '#e8b98f', '#c98f63', '#a66b43', '#7a4a2c', '#553220'] as const;
export const HAIR_COLORS = [
  '#2b2320',
  '#6a3f24',
  '#c7853a',
  '#e9cf7d',
  '#b8b3ad',
  '#d2556a',
  '#4f6fd1',
  '#3e9b7a',
] as const;
export const HAIR_STYLES = ['short', 'long', 'bun', 'spiky', 'bald'] as const;
export const TOP_COLORS = ['#5b57a6', '#e0735b', '#3e9b7a', '#e6b84a', '#3a3f58', '#f2efe7'] as const;
/** Cloth palette for layered LPC garments. Keep in sync with the character creator. */
export const LPC_CLOTH_COLORS = [
  '#5b57a6',
  '#e0735b',
  '#3e9b7a',
  '#e6b84a',
  '#3a3f58',
  '#f2efe7',
  '#8b5a2b',
  '#b91c1c',
  '#0891b2',
  '#7c3aed',
] as const;
export const LPC_BODIES = ['male', 'female'] as const;

export type HairStyle = (typeof HAIR_STYLES)[number];
export type LpcBody = (typeof LPC_BODIES)[number];

/** Server-validated layered LPC look. Item ids reference the shipped LPC catalog. */
export interface LpcLook {
  body: LpcBody;
  head: string;
  hair: string | null;
  top: string | null;
  topColor: number;
  pants: string | null;
  pantsColor: number;
  shoes: string | null;
  shoesColor: number;
  hat: string | null;
  face: string | null;
}

export interface Appearance {
  skin: number; // index into SKIN_TONES, drives both avatar systems
  hairStyle: HairStyle;
  hairColor: number; // index into HAIR_COLORS
  baseTop: number; // index into TOP_COLORS, used when no top item is equipped
  /** Visual presentation style: 'chibi' for high-definition 2D vector, 'lpc' for classic retro pixel */
  avatarStyle?: 'chibi' | 'lpc';
  /** Layered Universal LPC look rendered in the world. Null keeps the legacy hand-drawn avatar. */
  lpc?: LpcLook | null;
  /** LPC catalog ids the player has bought. Server-managed; ignored on profile writes. */
  lpcOwned?: string[];
  /** Equipped item sprite keys by slot, resolved server side from inventory. */
  hat?: string | null;
  top?: string | null;
  face?: string | null;
  back?: string | null;
  rod?: string | null;
  sword?: string | null;
  boat?: string | null;
  vehicle?: string | null;
  heldFish?: {
    speciesId: string;
    sizeCm: number;
  } | null;
  isFishing?: boolean;
}

export const DEFAULT_LPC: LpcLook = {
  body: 'male',
  head: 'head/heads/human/heads_human_male',
  hair: 'hair/short/hair_plain',
  top: 'torso/shirts/longsleeve/torso_clothes_longsleeve',
  topColor: 2,
  pants: 'legs/pants/legs_pants',
  pantsColor: 4,
  shoes: 'feet/shoes/feet_shoes_basic',
  shoesColor: 5,
  hat: null,
  face: null,
};

export const DEFAULT_APPEARANCE: Appearance = {
  skin: 1,
  hairStyle: 'short',
  hairColor: 1,
  baseTop: 0,
  avatarStyle: 'lpc',
  lpc: DEFAULT_LPC,
};

const LPC_ID = /^[a-z0-9_/-]{1,80}$/i;

function lpcId(value: unknown): string | null {
  return typeof value === 'string' && LPC_ID.test(value) ? value : null;
}

export function sanitizeLpc(input: unknown): LpcLook | null {
  if (input == null) return null;
  const o = (input ?? {}) as Record<string, unknown>;
  const idx = (v: unknown, max: number, fallback: number) =>
    typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < max ? v : fallback;
  return {
    body: o.body === 'female' ? 'female' : 'male',
    head: lpcId(o.head) ?? DEFAULT_LPC.head,
    hair: lpcId(o.hair),
    top: lpcId(o.top),
    topColor: idx(o.topColor, LPC_CLOTH_COLORS.length, DEFAULT_LPC.topColor),
    pants: lpcId(o.pants),
    pantsColor: idx(o.pantsColor, LPC_CLOTH_COLORS.length, DEFAULT_LPC.pantsColor),
    shoes: lpcId(o.shoes),
    shoesColor: idx(o.shoesColor, LPC_CLOTH_COLORS.length, DEFAULT_LPC.shoesColor),
    hat: lpcId(o.hat),
    face: lpcId(o.face),
  };
}

/** Keeps only real LPC shop ids. Used to gate ownership; never trust this from a client write. */
export function sanitizeLpcOwned(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  for (const value of input) {
    if (typeof value === 'string' && LPC_SHOP_BY_ID[value]) seen.add(value);
  }
  return [...seen];
}

/**
 * Drops any equipped LPC layer the player has neither bought nor unlocked for free, so a client
 * cannot grant itself paid cosmetics by writing `/me/profile`.
 */
export function gateOwnedLpc(look: LpcLook, owned: string[]): LpcLook {
  const allowed = new Set(owned);
  const keep = (slot: string, id: string | null): string | null =>
    id && !isBasicLpc(slot, id) && !allowed.has(id) ? null : id;
  return {
    ...look,
    head: keep('head', look.head) ?? DEFAULT_LPC.head,
    hair: keep('hair', look.hair),
    top: keep('top', look.top),
    pants: keep('pants', look.pants),
    shoes: keep('shoes', look.shoes),
    hat: keep('hat', look.hat),
    face: keep('face', look.face),
  };
}

export function sanitizeAppearance(
  input: unknown,
): Omit<
  Appearance,
  'hat' | 'top' | 'face' | 'back' | 'rod' | 'sword' | 'boat' | 'vehicle' | 'heldFish' | 'isFishing'
> {
  const a = (input ?? {}) as Record<string, unknown>;
  const idx = (v: unknown, max: number, fallback: number) =>
    typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < max ? v : fallback;
  const hairStyle = HAIR_STYLES.includes(a.hairStyle as HairStyle) ? (a.hairStyle as HairStyle) : 'short';
  const avatarStyle = a.avatarStyle === 'chibi' ? 'chibi' : 'lpc';
  return {
    skin: idx(a.skin, SKIN_TONES.length, DEFAULT_APPEARANCE.skin),
    hairStyle,
    hairColor: idx(a.hairColor, HAIR_COLORS.length, DEFAULT_APPEARANCE.hairColor),
    baseTop: idx(a.baseTop, TOP_COLORS.length, DEFAULT_APPEARANCE.baseTop),
    avatarStyle,
    lpc: sanitizeLpc(a.lpc) ?? DEFAULT_LPC,
  };
}
