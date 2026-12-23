import { LPC_SHOP_BY_ID, isBasicLpc } from './lpc-shop.js';
import { ULPC_CLOTH } from './palettes.js';
import { sanitizePerson, type PersonLook } from './person.js';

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
/** Cloth palette for layered LPC garments: 24 ULPC ramps, neutrals first (dye-popup order). */
export const LPC_CLOTH_COLORS = ULPC_CLOTH.map((p) => p.hex[p.hex.length - 1] as string);
export { ULPC_CLOTH as LPC_CLOTH_PALETTES };
export const LPC_BODIES = ['male', 'female'] as const;

export type HairStyle = (typeof HAIR_STYLES)[number];
export type LpcBody = (typeof LPC_BODIES)[number];

/**
 * Default (unstyled) human face per body. The face picker hides both ids — picking a face
 * shape/costume head can always be undone, and the fallback face always matches the body:
 * a female body never wears the male face (and vice versa).
 */
export const DEFAULT_LPC_HEADS: Record<LpcBody, string> = {
  male: 'head/heads/human/heads_human_male',
  female: 'head/heads/human/heads_human_female',
};

/** The 3D-rendered anime character: a face for both bodies, plus the cut each one starts with. */
export const HERO_HEAD_ID = 'hero/head/head_anime';
export const HERO_HAIR_IDS: Record<LpcBody, string> = {
  male: 'hero/hair/hair_tousled',
  female: 'hero/hair/hair_long',
};

/** Ids that mean "no face picked" — the renderer substitutes the body-aware default for them. */
export const LPC_DEFAULT_HEAD_IDS: readonly string[] = Object.values(DEFAULT_LPC_HEADS);

/** Body-aware default face. Never returns a head that belongs to the other body. */
export function defaultLpcHead(body: LpcBody): string {
  return DEFAULT_LPC_HEADS[body];
}

export const COMBINABLE_LPC_WING_COMPONENTS: Record<string, string[]> = {
  'body/wings/monarch/wings_monarch': [
    'body/wings/monarch/wings_monarch_dots',
    'body/wings/monarch/wings_monarch_edge',
  ],
  'body/wings/dragonfly/wings_dragonfly': ['body/wings/dragonfly/wings_dragonfly_transparent'],
  'body/wings/pixie/wings_pixie': ['body/wings/pixie/wings_pixie_transparent'],
};

/**
 * Base-sheet lookup for a combinable wing set: the base maps to itself and every companion overlay
 * (dots, edge, transparent) maps back to its base. Fusion is authorised by owning the base — the
 * companion layers are part of the same purchased set and are never bought separately.
 */
const COMBINABLE_LPC_WING_BASE: Record<string, string> = Object.fromEntries(
  Object.entries(COMBINABLE_LPC_WING_COMPONENTS).flatMap(([base, parts]) => [
    [base, base],
    ...parts.map((part) => [part, base]),
  ]),
);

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
  /** Face accessories worn *over* the face shape (glasses, masks, monocles, jewelry). */
  face: string | null;
  /** Head appendages (horns, animal ears, fins) — a separate layer so they co-wear with hats. */
  headwear?: string | null;
  /** LPC back layers (wings, capes, backpacks) — separate from legacy shop back-slot items. */
  back?: string | null;
  /** Body cosmetics drawn on the base body: body shapes, tails, wounds, prostheses, shadow. */
  bodyPart?: string | null;
  /** Waist layer (belts, sashes, buckles) — its own layer so belting up never strips the shirt. */
  belt?: string | null;
  /**
   * Face *features* worn with a face shape: expressions, eyes, eyebrows, nose, wrinkles. They are
   * not accessories — a detail equips on top of {@link face} instead of replacing the head.
   */
  faceDetail?: string | null;
  /** Facial hair (beards, mustaches) worn with any hair style and tinted like the hair. */
  beard?: string | null;
  /**
   * Held weapon layer (swords, daggers, staves, bows, polearms, axes/blunt) — the MAIN hand.
   * Its own layer so a weapon never displaces a shirt/back slot, and the pack z-order seats it
   * in the right hand.
   */
  weapon?: string | null;
  /**
   * Off-hand shield strapped to the LEFT forearm (Task 53): the pack's `weapons/shield/` sheets
   * are authored for the left arm with their own per-direction z-ordering. Its own layer so a
   * shield can never be lumped onto the same hand as {@link weapon} — sword in the right hand,
   * shield on the left forearm.
   */
  shield?: string | null;
  /** Held tool layer (pickaxe, hoe, shovel, axe, watering can, whip, rod tool, hammer). */
  tool?: string | null;
  /** Enable overlays for a combinable LPC wing set. */
  combineWings?: boolean;
}

export interface Appearance {
  skin: number; // index into SKIN_TONES, drives both avatar systems
  hairStyle: HairStyle;
  hairColor: number; // index into HAIR_COLORS
  baseTop: number; // index into TOP_COLORS, used when no top item is equipped
  /** The 3D character the player made; null until they make one (see `personOf`). */
  person?: PersonLook | null;
  /** Layered Universal LPC look rendered in the world. Null keeps the legacy hand-drawn avatar. */
  lpc?: LpcLook | null;
  /**
   * Gender used by renderers that are not driven by the LPC look (the hand-drawn chibi avatar),
   * so posture work such as the ground squat can be differentiated without an LPC body. Optional:
   * when absent the active renderer falls back to {@link LpcLook.body} and then to `'male'`.
   */
  body?: LpcBody;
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
  head: DEFAULT_LPC_HEADS.male,
  hair: 'hair/short/hair_plain',
  top: 'torso/shirts/longsleeve/torso_clothes_longsleeve',
  topColor: 2,
  pants: 'legs/pants/legs_pants',
  pantsColor: 4,
  shoes: 'feet/shoes/feet_shoes_basic',
  shoesColor: 5,
  hat: null,
  face: null,
  headwear: null,
  back: null,
  bodyPart: null,
  belt: null,
  faceDetail: null,
  beard: null,
  weapon: null,
  shield: null,
  tool: null,
  combineWings: false,
};

export const DEFAULT_APPEARANCE: Appearance = {
  skin: 1,
  hairStyle: 'short',
  hairColor: 1,
  baseTop: 0,
  lpc: DEFAULT_LPC,
};

const LPC_ID = /^[a-z0-9_/-]{1,120}$/i;

function lpcId(value: unknown): string | null {
  return typeof value === 'string' && LPC_ID.test(value) ? value : null;
}

export function sanitizeLpc(input: unknown): LpcLook | null {
  if (input == null) return null;
  const o = (input ?? {}) as Record<string, unknown>;
  const idx = (v: unknown, max: number, fallback: number) =>
    typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < max ? v : fallback;
  const body: LpcBody = o.body === 'female' ? 'female' : 'male';
  const headRaw = lpcId(o.head);
  // Task 73 — one normalization point for every id layer: legacy aliases resolve
  // forward, ids the current catalog no longer knows drop to null (safe fallback:
  // the layer renders empty instead of pinning renamed "kẹt" art forever).
  const layer = (slot: string, value: unknown): string | null => {
    // Alias check runs before the id-shape regex: legacy bespoke sword sprite
    // strings contain ':' which the canonical id pattern rejects.
    if (typeof value === 'string' && value in LPC_LEGACY_LAYER_ALIASES) {
      return LPC_LEGACY_LAYER_ALIASES[value] ?? null;
    }
    const id = lpcId(value);
    if (id === null) return null;
    return isKnownLpcLayerId(slot, id) ? id : null;
  };
  return {
    body,
    // Both default heads normalise to the body's own default so the stored look can never
    // pair a female body with the male face (the picker hides them anyway).
    head: headRaw && !LPC_DEFAULT_HEAD_IDS.includes(headRaw) ? headRaw : defaultLpcHead(body),
    hair: layer('hair', o.hair),
    top: layer('top', o.top),
    topColor: idx(o.topColor, LPC_CLOTH_COLORS.length, DEFAULT_LPC.topColor),
    pants: layer('pants', o.pants),
    pantsColor: idx(o.pantsColor, LPC_CLOTH_COLORS.length, DEFAULT_LPC.pantsColor),
    shoes: layer('shoes', o.shoes),
    shoesColor: idx(o.shoesColor, LPC_CLOTH_COLORS.length, DEFAULT_LPC.shoesColor),
    hat: layer('hat', o.hat),
    face: layer('face', o.face),
    headwear: layer('headwear', o.headwear),
    back: layer('back', o.back),
    bodyPart: layer('bodyPart', o.bodyPart),
    belt: layer('belt', o.belt),
    faceDetail: layer('faceDetail', o.faceDetail),
    beard: layer('beard', o.beard),
    weapon: layer('weapon', o.weapon),
    shield: layer('shield', o.shield),
    tool: layer('tool', o.tool),
    combineWings: o.combineWings === true,
  };
}

/**
 * Task 73 — compares raw client input with the sanitized result and returns the
 * layer ids that normalization dropped or rewrote, for server-side logging.
 */
export function normalizedOutLpcLayers(input: unknown): string[] {
  const o = (input ?? {}) as Record<string, unknown>;
  const clean = sanitizeLpc(input);
  if (!clean) return [];
  const changed: string[] = [];
  for (const slot of [
    'hair',
    'top',
    'pants',
    'shoes',
    'hat',
    'face',
    'headwear',
    'back',
    'bodyPart',
    'belt',
    'faceDetail',
    'beard',
    'weapon',
    'shield',
    'tool',
  ] as const) {
    const raw = o[slot];
    if (raw !== undefined && raw !== clean[slot]) changed.push(`${slot}:${String(raw)}`);
  }
  return changed;
}

/**
 * Task 73 — normalize legacy `lpc` layer ids before they reach storage or render.
 * Later catalog/asset rounds renamed some pack paths; a profile written before a
 * rename must never pin a dead id ("texture đã đổi" stuck-art bug). Known legacy
 * formats map forward to the current id; anything else the catalog does not know
 * falls back to `null` (the layer renders as “nothing equipped” — never broken art).
 */
export const LPC_LEGACY_LAYER_ALIASES: Readonly<Record<string, string | null>> = {
  // Dead legacy slot key seen in very old dumps — never was a real layer id.
  'body/body': null,
  // Old bespoke sword sprite strings ('sword:iron:#c3dfed') were inventory-layer
  // values, but if a client echoes one into an lpc weapon field, resolve to the
  // mapped pack weapon id exactly like the inventory read path does.
  'sword:training': 'weapons/sword/weapon_sword_arming',
  'sword:iron': 'weapons/sword/weapon_sword_longsword',
  'sword:crystal': 'weapons/sword/weapon_sword_longsword_alt',
  'sword:ancient': 'weapons/sword/weapon_sword_katana',
  'sword:flame': 'weapons/sword/weapon_sword_saber',
  'sword:frost': 'weapons/sword/weapon_sword_glowsword',
};

/**
 * An lpc layer id is only wearable when the current catalog (or the free/basic
 * list, or the body-aware default heads) still knows it. Unknown ids normalize to
 * `null` so renamed packs cannot keep a stale id alive in a stored profile.
 */
export function isKnownLpcLayerId(slot: string, id: string): boolean {
  return Boolean(LPC_SHOP_BY_ID[id]) || isBasicLpc(slot, id) || LPC_DEFAULT_HEAD_IDS.includes(id);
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
    head: keep('head', look.head) ?? defaultLpcHead(look.body),
    hair: keep('hair', look.hair),
    top: keep('top', look.top),
    pants: keep('pants', look.pants),
    shoes: keep('shoes', look.shoes),
    hat: keep('hat', look.hat),
    face: keep('face', look.face),
    headwear: keep('headwear', look.headwear ?? null),
    back: keep('back', look.back ?? null),
    bodyPart: keep('bodyPart', look.bodyPart ?? null),
    belt: keep('belt', look.belt ?? null),
    faceDetail: keep('faceDetail', look.faceDetail ?? null),
    beard: keep('beard', look.beard ?? null),
    weapon: keep('weapon', look.weapon ?? null),
    shield: keep('shield', look.shield ?? null),
    tool: keep('tool', look.tool ?? null),
    combineWings: look.combineWings === true && allowed.has(COMBINABLE_LPC_WING_BASE[look.back ?? ''] ?? ''),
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
  return {
    skin: idx(a.skin, SKIN_TONES.length, DEFAULT_APPEARANCE.skin),
    hairStyle,
    hairColor: idx(a.hairColor, HAIR_COLORS.length, DEFAULT_APPEARANCE.hairColor),
    baseTop: idx(a.baseTop, TOP_COLORS.length, DEFAULT_APPEARANCE.baseTop),
    lpc: sanitizeLpc(a.lpc) ?? DEFAULT_LPC,
  };
}
