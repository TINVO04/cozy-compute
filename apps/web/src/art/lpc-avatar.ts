// Layered Universal LPC renderer for the in-world avatar.
// Composites the server-validated `appearance.lpc` look plus mapped equipped items into a
// 3-frame x 4-direction Phaser canvas texture. The "slim" proportion adds 8 torso/leg rows,
// so each frame is 64x72 (feet anchored at the bottom).
import {
  ANIM_LAYOUT,
  CLOTHING_LPC_MAP,
  COMBINABLE_LPC_WING_COMPONENTS,
  CROWN_SEAT_Y,
  HAIR_COLORS,
  HERO_HEAD_ID,
  ATTACK_VARIANT_ANIMS,
  LPC_CLOTH_COLORS,
  LPC_COMBAT_ANIMS,
  LPC_DEFAULT_HEAD_IDS,
  LPC_FISHING_ROD_ANIM,
  SKIN_TONES,
  defaultLpcHead,
  isShieldId,
  lpcAnimRow,
  normalizeRodId,
  lpcWeaponForSword,
  resolveAttackSheet,
  wornLayersForSlot,
  type Appearance,
  type ClothingWornLayer,
  type LpcAnimName,
  type LpcAnimSpec,
  type LpcBody,
  type LpcDirection,
  type LpcLook,
} from '@cozy/game-data';
import type Phaser from 'phaser';
import { dyePixels, hexToRgb, type DyeMode } from './lpc-dye';
import { dyeHeldRod } from './slung-rod';
import { drawChibiFaceAccessory } from './chibi';

export const LPC_CELL = 64;
/**
 * Frame height = the 64px pack cell plus the 8 slim-proportion rows and 8 transparent rows of
 * headroom, all folded into `LPC_EXTRA_ROWS`. That headroom is what lets prestige crowns draw
 * larger than the pack sheet without clipping their tips (see `clothingLayerScale`). Feet stay
 * anchored to the same on-screen pixel, so no avatar position changes with the headroom.
 */
export const LPC_FRAME_H = 80;
/** Rows the slim proportion adds, plus an equal amount of headroom above the crown of the head. */
export const LPC_EXTRA_ROWS = 16;
/** Transparent rows reserved above the pack cell for tall/prestige headwear. */
export const LPC_HEADROOM = LPC_EXTRA_ROWS - 8;
const DIR_NAMES: Record<number, string> = { 0: 'down', 1: 'left', 2: 'right', 3: 'up' };
/** In-game direction name → LPC compass direction (pack sheet rows are north/west/south/east). */
const DIR_COMPASS: Record<string, LpcDirection> = {
  up: 'north',
  left: 'west',
  down: 'south',
  right: 'east',
};

export interface CatalogItem {
  id: string;
  name: string;
  type: string;
  group: string;
  z: number;
  z2?: number | null;
  paths: Record<string, string>;
  paths2?: Record<string, string> | null;
  layers?: { paths: Record<string, string>; animation?: string; zPos: number }[];
  variants: string[];
  animations: string[];
  material?: string | null;
  matchBodyColor?: boolean;
  /** Hats only: sheets marking where hair is under the hat and must not poke out of it. */
  hairMask?: Record<string, string>;
}
type Entry = {
  belt?: BeltSample;
  nativeSheet?: { spec: LpcAnimSpec; direct: boolean; column: number };
  item: CatalogItem;
  body: string;
  z: number;
  variant?: string;
  tint?: string;
  /** How `tint` is applied; see `dyeModeFor`. */
  dye?: DyeMode;
  /** Per-head folder token for `${head}` face-expression paths (undefined skips the layer). */
  headToken?: string;
  /** Hero magnification for prestige headwear (1 = pack-native); see `ClothingLpcEntry.scale`. */
  scale?: number;
  /** Cell-relative row the `scale` pivots on, i.e. the row resting on the player's skull. */
  anchorY?: number;
  /** Render the sheet's finished colours instead of dyeing it (see `ClothingLpcEntry.nativeColor`). */
  nativeColor?: boolean;
  /** Vertical skull-crown shift for this layer, in source pixels; see `headSeatOffset`. */
  seatOffset?: number;
  /** Extra upward nudge in source pixels; negative lifts a hat off the brow. See `HAT_LIFT_Y`. */
  verticalOffset?: number;
  /**
   * Task 65 REWRITE — set for every resolver-approved held item: WHO holds it (main-hand weapon,
   * off-hand shield, field tool) and how it may draw (plane pair, scabbard layer). The render
   * path consults {@link resolveHeldGearPlan} with this meta — there is no other held-gear
   * branch anywhere in the renderer.
   */
  held?: {
    kind: HeldGearKind;
    planeDriven: boolean;
    layer: 'fg' | 'bg';
    /** True when the same item also pushed a foreground entry (see the bg-hidden rule). */
    hasFg?: boolean;
    /** Plane stems (plane-driven tools) for the pair composer. */
    stems?: string[];
  };
};

/**
 * Source-cell row the pack's standard adult-human crown occupies. Every hat / animal-ear sheet is
 * authored to rest on this seat, so headwear only lines up when the worn head's crown is here too.
 */
export const HEAD_SEAT_REFERENCE_Y = 15;

/**
 * Crown row measured from the pinned pack (`head/heads/human/.../walk.png`) for heads whose crown
 * differs from the standard adult head. `_small` human faces are ~3 px shorter, so their crown sits
 * three rows lower and pack headwear drawn at the standard seat floats in the air above them.
 * Keyed by catalog id; an absent id is assumed to sit at {@link HEAD_SEAT_REFERENCE_Y}.
 */
const HEAD_SEAT_OFFSETS: Record<string, number> = {
  // Human variants: small/elderly-small heads have lower crowns; the child sheet is shorter still.
  'head/heads/human/heads_human_male_small': 2,
  'head/heads/human/heads_human_female_small': 2,
  'head/heads/human/heads_human_elderly_small': 2,
  'head/heads/human/heads_human_child': 8,
  // Costume crowns measured from the south-facing LPC head cells in the pinned pack. Positive
  // values move gear down for shorter crowns; negative values lift gear for taller heads.
  'head/heads/beast/heads_boarman': 4,
  'head/heads/beast/heads_boarman_child': 9,
  'head/heads/beast/heads_minotaur': -7,
  'head/heads/beast/heads_minotaur_female': 4,
  'head/heads/beast/heads_minotaur_child': 9,
  'head/heads/beast/heads_wartotaur': 4,
  'head/heads/beast/heads_wolf_male': 4,
  'head/heads/beast/heads_wolf_female': 4,
  'head/heads/beast/heads_wolf_child': 10,
  'head/heads/fantasy/heads_goblin': -1,
  'head/heads/fantasy/heads_goblin_child': 1,
  'head/heads/fantasy/heads_orc_male': 2,
  'head/heads/fantasy/heads_orc_female': 0,
  'head/heads/fantasy/heads_orc_child': 8,
  'head/heads/fantasy/heads_troll': 2,
  'head/heads/fantasy/heads_troll_child': 9,
  'head/heads/farm/heads_mouse': 2,
  'head/heads/farm/heads_mouse_child': 9,
  'head/heads/farm/heads_pig': 5,
  'head/heads/farm/heads_pig_child': 8,
  'head/heads/farm/heads_rabbit': 2,
  'head/heads/farm/heads_rabbit_child': 9,
  'head/heads/farm/heads_rat': 2,
  'head/heads/farm/heads_rat_child': 9,
  'head/heads/farm/heads_sheep': 2,
  'head/heads/farm/heads_sheep_child': 9,
  'head/heads/reptile/heads_alien': 2,
  'head/heads/reptile/heads_lizard_male': 4,
  'head/heads/reptile/heads_lizard_female': 4,
  'head/heads/reptile/heads_lizard_child': 10,
  'head/heads/undead/heads_frankenstein': -2,
  'head/heads/undead/heads_jack': 0,
  'head/heads/undead/heads_skeleton': 0,
  'head/heads/undead/heads_vampire': 0,
  'head/heads/undead/heads_zombie': 0,
};

/**
 * Vertical offset (+y = down, in the pack's source-cell pixels) that top headwear must move to stay
 * seated on `headCatalogId`'s crown. Returns 0 for the standard adult head and any unknown or
 * costume head (whose crown sits at {@link HEAD_SEAT_REFERENCE_Y}).
 */
export function headSeatOffset(headCatalogId: string | null | undefined): number {
  return HEAD_SEAT_OFFSETS[headCatalogId ?? ''] ?? 0;
}

/**
 * Catalog sheet types authored to rest on the crown of the head (hats, animal ears, horns, fins).
 * Only these ride the skull seat — face expressions, hair and the head itself stay put.
 */
const SKULL_TOP_TYPES: ReadonlySet<string> = new Set([
  'hat',
  'hat_trim',
  'hat_accessory',
  'hat_overlay',
  'hat_buckle',
  'ears',
  'ears_inner',
  'furry_ears',
  'furry_ears_skin',
  'horns',
  'fins',
]);

/**
 * Source rows a worn hat is nudged up. The pack authors hats against a bare skull, whose eyes and
 * brow sit lower relative to the crown than this project's slim-proportioned render, so pack
 * brims (tophat, caps, berets, wizard cone) can rest on the eyebrows. Lifting every `hat`-family
 * layer two rows seats brims on the crown without floating. Animal ears, horns and fins are left
 * untouched so the per-face-shape skull seating stays exact, and magnified prestige crowns are
 * excluded because their own `anchorY` pivot already seats the rim (lifting them again would
 * float the crown and clip its tips).
 */
export const HAT_LIFT_Y = 2;

/**
 * Face sprite keys that still render from a real LPC sheet. Round glasses, shades, and eyepatch
 * use faithful pack layers; the remaining face accessories are bespoke hand-drawn art (see
 * `drawChibiFaceAccessory`) because the nearest pack sheet is a different item.
 */
const LPC_FACE_KEYS: ReadonlySet<string> = new Set(
  Object.entries(CLOTHING_LPC_MAP)
    .filter(([, e]) => e.slot === 'face' && e.kind === 'lpc')
    .map(([key]) => key),
);

/**
 * Pack z-order for each bespoke face accessory, so the hand-drawn art layers exactly where the
 * pack's own face layers sit relative to the head/expression (100/101), the hair (120) and the
 * hats (130): blush over the skin, the mask over the mouth, glasses-height accessories at 115, and
 * the crystal hairpin above the hair but still under a hat.
 */
const BESPOKE_FACE_Z: Record<string, number> = {
  blush_anime: 101,
  mustache: 111,
  mask_kawaii: 114,
  bandage: 115,
  starlight_pin: 126,
};

/**
 * The hand-drawn face accessory to composite over the LPC head for `sprite`, or null when the key
 * is LPC-backed (glasses, shades, eyepatch) or not a bespoke face item. Returns the item's pack z-order so the
 * compositor can slot the art between the head and the hair/hat layers.
 */
export function bespokeFaceAccessory(sprite: string | null | undefined): { key: string; z: number } | null {
  const key = (sprite ?? '').split(':')[0] ?? '';
  if (!key || LPC_FACE_KEYS.has(key)) return null;
  const entry = CLOTHING_LPC_MAP[key];
  if (!entry || entry.slot !== 'face' || entry.kind !== 'custom-draw-needed') return null;
  return { key, z: BESPOKE_FACE_Z[key] ?? 115 };
}

/**
 * Catalog id of the head actually rendered for `a` — the same choice `buildLpcEntries` makes, so
 * the bespoke face art rides the right skull-seat row (the `_small` human heads sit a few rows
 * lower).
 */
export function chosenHeadCatalogId(a: Appearance): string | null {
  const lpc = a.lpc;
  if (!lpc) return null;
  const fallback = defaultLpcHead(lpc.body);
  return lpc.head && !LPC_DEFAULT_HEAD_IDS.includes(lpc.head) ? lpc.head : fallback;
}

/**
 * Chibi head is 48 px wide; the pack's standard adult head is 22 px (source columns 21-42). Scaling
 * the hand-drawn accessory by this ratio makes it read at the same width on the LPC avatar as the
 * pack's own glasses/mask sheets do.
 */
const FACE_ACCESSORY_SCALE_X = 22 / 48;
/**
 * Vertical ratio between the two heads. The chibi head is 42 px tall and the pack's adult head is
 * roughly 22 source rows, but the landmarks are what matters: the chibi glasses sit at local rows
 * 17-27 and the pack's own `facial_glasses_round` sheet occupies source rows 27-32, so a 10 px chibi
 * accessory maps onto the 5 LPC rows the pack art uses for the same feature.
 */
const FACE_ACCESSORY_SCALE_Y = 0.524;
/** Chibi local row of the glasses centre (`drawChibiFaceAccessory` draws them at `headY + 17..27`). */
const CHIBI_EYE_ROW = 22;
/** Pack source row of that same eye line — the centre of the round-glasses sheet (27..32). */
const LPC_EYE_SOURCE_ROW = 29.5;
/** Rows the slim-proportion bands shift the head up (see `heightBands` + `SLIM_ROWS`). */
const SLIM_HEAD_SHIFT = 8;

/**
 * Per-accessory vertical nudge, in chibi pixels, applied on top of the shared eye-line anchor. The
 * two heads have irreconcilable proportions — the chibi mouth is 7 px below its eyes, while the
 * pack's adult head puts only ~3 source rows between the eye line and the chin — so the hand-drawn
 * art cannot be placed with one uniform scale and still match the card art. Each accessory is
 * nudged to the pack feature it stands in for: the shades/eyepatch stay on the eye line, the
 * plaster and heart blush drop onto the nose bridge and cheeks, the moustache and bear mask onto the
 * mouth, and the crystal hairpin rises from the temple into the hair.
 */
const BESPOKE_FACE_NUDGE: Record<string, number> = {
  shades: 0,
  eyepatch: 0,
  mask_kawaii: 0,
  blush_anime: 0,
  mustache: 1,
  bandage: 3,
  starlight_pin: -6,
};

/**
 * Composites a bespoke face accessory over the LPC head in frame cell `(x, y)`. The chibi accessory
 * art is anchored on the EYE LINE rather than the crown: the pack's adult head has a much taller
 * forehead than the chibi head (eyes 14.5 source rows below the crown vs 20.5 px of a 42 px head),
 * so a crown-anchored scale drifts every feature 3-6 rows too high. Matching glasses-to-glasses puts
 * the brow, cheeks, nose and mouth where the pack art puts them; the crown ends up ~3 rows lower,
 * which only matters for hair-level art and reads correctly as a temple hairpin.
 *
 * Directions mirror the east sheet the way the LPC east sprite faces, and the back view draws
 * nothing (the accessory faces away).
 */
function drawBespokeFace(
  ctx: CanvasRenderingContext2D,
  sprite: string,
  direction: string,
  x: number,
  y: number,
  extend: boolean,
  seat: number,
) {
  if (direction === 'up') return;
  const isSide = direction === 'left' || direction === 'right';
  const mirrored = direction === 'right';
  const eyeRow = (extend ? -SLIM_HEAD_SHIFT : 0) + LPC_EYE_SOURCE_ROW + seat;
  const nudge = BESPOKE_FACE_NUDGE[sprite.split(':')[0] ?? ''] ?? 0;
  ctx.save();
  ctx.translate(x + LPC_CELL / 2, y + eyeRow - (CHIBI_EYE_ROW - nudge) * FACE_ACCESSORY_SCALE_Y);
  ctx.scale(mirrored ? -FACE_ACCESSORY_SCALE_X : FACE_ACCESSORY_SCALE_X, FACE_ACCESSORY_SCALE_Y);
  drawChibiFaceAccessory(ctx, sprite, false, isSide, 0);
  ctx.restore();
}

/**
 * Shop clothing kind → LPC render layer, derived from CLOTHING_LPC_MAP (single source of truth).
 * Includes `custom-draw-needed` entries that declare a `worn` pack substitute, so an equipped
 * item is never invisible; entries with neither a sprite nor a substitute stay absent and are
 * silently skipped by the renderer (no layer added, no crash).
 */
const LAYER_MAP = {
  hat: wornLayersForSlot('hat'),
  top: wornLayersForSlot('top'),
  face: wornLayersForSlot('face'),
  back: wornLayersForSlot('back'),
} as const;
/** Back layer map — catalog ids only, kept for portrait compositors that predate LAYER_MAP. */
export const BACK_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(LAYER_MAP.back).map(([key, layer]) => [key, layer.catalogId]),
);

/**
 * Face-expression sheets live under a per-head folder (`head/faces/<head>/…`). Only the human
 * heads ship an expression sheet; costume heads (beast/farm/fantasy) keep their face in their own
 * sprite, so an expression layer is skipped instead of requesting a 404 URL.
 */
const FACE_HEAD_TOKEN: Record<string, string> = {
  'head/heads/human/heads_human_male': 'male',
  'head/heads/human/heads_human_male_small': 'male',
  'head/heads/human/heads_human_male_plump': 'male',
  'head/heads/human/heads_human_male_gaunt': 'male',
  'head/heads/human/heads_human_female': 'female',
  'head/heads/human/heads_human_female_small': 'female',
  'head/heads/human/heads_human_male_elderly': 'elderly',
  'head/heads/human/heads_human_female_elderly': 'elderly',
  'head/heads/human/heads_human_elderly_small': 'elderly',
};

/**
 * Sheet path for a catalog layer on `body`, substituting the face-expression `${head}` token.
 * Returns null when the layer is a face expression and the current head has no expression sheet.
 */
export function resolveLayerBase(
  item: { paths: Record<string, string> },
  body: string,
  headToken?: string,
): string | null {
  const base = item.paths[body];
  if (!base) return null;
  if (!base.includes('${head}')) return base;
  return headToken ? base.replace('${head}', headToken) : null;
}

const imageCache = new Map<string, Promise<HTMLImageElement>>();
const tintCache = new Map<string, HTMLCanvasElement>();
let catalogPromise: Promise<Map<string, CatalogItem>> | null = null;

function loadImage(url: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(url);
  if (cached) return cached;
  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(url));
    // Hero art is ours and ships with the app; everything else comes from the LPC pack.
    image.src = url.replace('/lpc-pack/hero/', '/lpc-hero/');
  });
  imageCache.set(url, promise);
  return promise;
}

/** Where the worn hat's hair mask lives, if it has one. */
const hairMaskBase = (worn: Entry[], body: string): string | undefined =>
  worn.find((e) => e.item.hairMask)?.item.hairMask?.[body];

/** Which dye an item takes on this character: the 3D heroes paint skin and hair with real ramps. */
export function dyeModeFor(
  item: Pick<CatalogItem, 'id' | 'group' | 'type' | 'material' | 'matchBodyColor'>,
  head: string | null | undefined,
): DyeMode {
  const hair = item.group === 'hair' || item.material === 'hair';
  const skin =
    item.type === 'body' || item.type === 'head' || item.material === 'body' || item.matchBodyColor;
  // Hero hats are painted in their final colours.
  if (item.id.startsWith('hero/hat/')) return 'none';
  if (item.id.startsWith('hero/')) return hair ? 'hero-grey-hair' : 'hero-grey-skin';
  if (head === HERO_HEAD_ID) return hair ? 'hero-pack-hair' : skin ? 'hero-body' : 'cloth';
  return hair ? 'hair' : 'cloth';
}

function tinted(image: HTMLImageElement, tint: string, mode: DyeMode): HTMLCanvasElement {
  const key = `${image.src}|${tint}|${mode}`;
  const cached = tintCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(image, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  dyePixels(data.data, tint, mode);
  ctx.putImageData(data, 0, 0);
  tintCache.set(key, canvas);
  return canvas;
}

/** Hair with everything under the hat trimmed off, frame by frame. */
function hairUnderHat(hair: HTMLImageElement | HTMLCanvasElement, key: string, mask: HTMLImageElement) {
  // A mismatched grid would trim the wrong frame; untrimmed hair is the lesser flaw.
  if (hair.width !== mask.width || hair.height !== mask.height) return hair;
  const cacheKey = `${key}|under|${mask.src}`;
  let canvas = tintCache.get(cacheKey);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = hair.width;
    canvas.height = hair.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(hair, 0, 0);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(mask, 0, 0);
    tintCache.set(cacheKey, canvas);
  }
  return canvas;
}

const catalogAnimations = new Map<string, string[]>();

/**
 * Task 47 — the animation sheets `id` actually ships, or null before the pack catalog has loaded.
 * Attack code uses this to never play a sheet the equipped weapon lacks (a bow has no `slash`, a
 * spear no `backslash`), which used to freeze the weapon on a walk frame mid-combo.
 */
export function lpcItemAnimations(id: string): string[] | null {
  return catalogAnimations.get(id) ?? null;
}

export function loadLpcCatalog(): Promise<Map<string, CatalogItem>> {
  if (!catalogPromise) {
    catalogPromise = fetch('/lpc/catalog.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('catalog'))))
      .then((data: { items: CatalogItem[] }) => {
        const byId = new Map(data.items.map((i) => [i.id, i]));
        for (const [id, item] of byId) catalogAnimations.set(id, item.animations);
        return byId;
      });
  }
  return catalogPromise;
}

function spriteColor(sprite: string | null | undefined): string | undefined {
  return sprite?.split(':')[1];
}

/**
 * Pack underlayer worn underneath everything: whenever a clothing slot is empty the
 * avatar shows these catalog layers instead of a bare body. Uses real pack sheets
 * (short shorts for every body, plus a white tanktop on the female body) — nothing is
 * hand-drawn, nothing is persisted in LpcLook, nothing is gated by shop ownership.
 */
const UNDERWEAR_PANTS = 'legs/shorts/legs_shorts_short';
const UNDERWEAR_PANTS_Z = 14; // above the body (z 10), below every real clothing layer (legs z 20+)
const UNDERWEAR_TANKTOP = 'torso/shirts/sleeveless/torso_clothes_sleeveless_tanktop';
const UNDERWEAR_TANKTOP_Z = 15;
/** The tanktop ships pre-rendered colours; white reads as plain underwear fabric. */
const UNDERWEAR_TANKTOP_VARIANT = 'white';

/**
 * Every sheet that makes up a combinable wing set — base first, then its companions — resolved from
 * any member id (base or companion). Empty for a back item that is not part of a fuse-able set.
 * Shared by the world renderer (`buildLpcEntries`) and the wardrobe card thumbnails, so a card and
 * the avatar always composite the same layers.
 */
export function combinableWingSheets(id: string): string[] {
  const base = COMBINABLE_LPC_WING_COMPONENTS[id]
    ? id
    : Object.keys(COMBINABLE_LPC_WING_COMPONENTS).find((b) =>
        (COMBINABLE_LPC_WING_COMPONENTS[b] ?? []).includes(id),
      );
  if (!base) return [];
  return [base, ...(COMBINABLE_LPC_WING_COMPONENTS[base] ?? [])];
}

export function buildLpcEntries(
  a: Appearance,
  byId: Map<string, CatalogItem>,
  options: { includeBack?: boolean } = {},
): Entry[] {
  const lpc: LpcLook | null | undefined = a.lpc;
  if (!lpc) return [];
  const list: Entry[] = [];
  const skin = SKIN_TONES[a.skin] ?? SKIN_TONES[1];
  const hair = HAIR_COLORS[a.hairColor] ?? HAIR_COLORS[1];
  const cloth = (i: number) => LPC_CLOTH_COLORS[i] ?? LPC_CLOTH_COLORS[0];
  const base = byId.get('body/body');
  if (base) list.push({ item: base, body: lpc.body, z: base.z, tint: skin, dye: dyeModeFor(base, lpc.head) });
  /** Hair-coloured dye for hair-made face features (eyebrows), else undefined (keep pack art). */
  const hairMade = (id: string | null) => (id && byId.get(id)?.material === 'hair' ? hair : undefined);
  // Never render a headless body: a null/empty head — or one of the two default heads, whose
  // gender may no longer match the current body — resolves to this body's own default face.
  // Skin tone still comes from the appearance, so the fallback face is always tinted correctly.
  const headFallback = defaultLpcHead(lpc.body);
  const chosenHead = lpc.head && !LPC_DEFAULT_HEAD_IDS.includes(lpc.head) ? lpc.head : headFallback;
  const faceHeadToken = FACE_HEAD_TOKEN[chosenHead];
  // Crown shift for a non-standard face shape, applied to every skull-top layer below.
  const seat = headSeatOffset(chosenHead);
  const add = (
    id: string | null,
    tint: string | undefined,
    overrideZ?: number,
    forcedVariant?: string,
    headToken?: string,
    heroScale?: { scale: number; anchorY: number },
  ) => {
    if (!id) return;
    const item = byId.get(id);
    if (!item) return;
    const push = (it: CatalogItem, z: number) =>
      list.push({
        item: it,
        body: lpc.body,
        z: overrideZ ?? z,
        tint,
        dye: dyeModeFor(it, lpc.head),
        variant: forcedVariant,
        headToken,
        scale: heroScale?.scale,
        anchorY: heroScale?.anchorY,
        // Top headwear (hats, crowns, cat ears, horns/fins) is authored on the standard head, so
        // it shifts with a non-standard crown; the head, hair and face layers never do.
        seatOffset: seat && SKULL_TOP_TYPES.has(it.type) ? seat : undefined,
        // Lift `hat`-family layers so brims clear the brow; magnified prestige crowns seat via
        // their own `anchorY` pivot instead and must not be lifted twice.
        verticalOffset: !heroScale && it.type.startsWith('hat') && !it.hairMask ? -HAT_LIFT_Y : undefined,
      });
    if (item.layers?.length) {
      for (const { paths, zPos, animation } of item.layers) {
        if (!animation) push({ ...item, paths }, zPos);
      }
      return;
    }
    if (item.paths) push(item, item.z);
    if (item.paths2) push({ ...item, paths: item.paths2 }, item.z2 ?? item.z);
  };
  // Equipped shop items win their slot outright — the free LPC layer of the same slot is
  // suppressed so two tops/hats never stack. The LPC layer only resolves when the shop
  // item actually renders on this body (mapped catalog id with a matching body path, or the
  // entry's one-gender fallback), otherwise removing it would leave the player with nothing at
  // all in that slot.
  /** Sprite key (before ':') of a shop slot value, e.g. 'straw_summer' from 'straw_summer:#f59e0b'. */
  const shopKey = (v: string | null | undefined) => v?.split(':')[0] ?? '';
  const resolves = (id: string | null) => Boolean(id && byId.get(id)?.paths[lpc.body]);
  /** Wearable layer for a shop slot value, or null when the key has no pack substitute. */
  const layer = (slot: keyof typeof LAYER_MAP, v: string | null | undefined) =>
    v ? ((LAYER_MAP[slot][shopKey(v)] ?? null) as ClothingWornLayer | null) : null;
  /** Primary sprite, else the entry's gender substitute, else null (slot stays on the free layer). */
  const pick = (
    l: ClothingWornLayer | null,
  ): {
    id: string;
    variant?: string;
    scale?: number;
    anchorY?: number;
    nativeColor?: boolean;
  } | null => {
    if (!l) return null;
    if (resolves(l.catalogId))
      return {
        id: l.catalogId,
        variant: l.variant,
        scale: l.scale,
        anchorY: l.anchorY,
        nativeColor: l.nativeColor,
      };
    if (l.fallbackCatalogId && resolves(l.fallbackCatalogId))
      return {
        id: l.fallbackCatalogId,
        variant: l.fallbackVariant ?? l.variant,
        scale: l.scale,
        anchorY: l.anchorY,
        nativeColor: l.nativeColor,
      };
    return null;
  };
  // Body cosmetics (body shapes, tails, wounds, prostheses) ride the base body: untinted like the
  // legacy back layer, because only *some* of them are body-coloured (a tail follows the skin, a
  // wound/shadow/wheelchair must not). The pack `z` sort keeps each one in its own plane.
  add(lpc.bodyPart ?? null, undefined);
  add(resolves(chosenHead) ? chosenHead : headFallback, skin);
  add(lpc.hair, hair);
  // Pack underlayer first, so an empty slot still shows shorts (and a tanktop on the
  // female body) instead of bare skin; real pants/tops render above them.
  add(UNDERWEAR_PANTS, undefined, UNDERWEAR_PANTS_Z);
  if (lpc.body === 'female')
    add(UNDERWEAR_TANKTOP, undefined, UNDERWEAR_TANKTOP_Z, UNDERWEAR_TANKTOP_VARIANT);
  add(lpc.pants, cloth(lpc.pantsColor));
  add(lpc.shoes, cloth(lpc.shoesColor));
  // Waist layer over the pants and shirt (pack z 65-70 vs 20/35): a belt no longer competes for
  // `top`, so belting up keeps the shirt. Undyed like the back layer (pre-rendered leathers).
  add(lpc.belt ?? null, undefined);
  const topPick = pick(layer('top', a.top));
  if (topPick) add(topPick.id, spriteColor(a.top) ?? cloth(lpc.topColor), 40, topPick.variant);
  else add(lpc.top, cloth(lpc.topColor));
  // Shop-identity colours that do not match a pack palette entry (straw yellow, gold halo) force
  // their real pack variant so the avatar matches the shop card instead of the nearest RGB guess.
  // Sheets flagged `nativeColor` (the two-tone neon cat ears) are already finished art, so they
  // skip the dye pass entirely and render exactly like the card.
  const hatPick = pick(layer('hat', a.hat));
  if (hatPick)
    add(
      hatPick.id,
      hatPick.nativeColor ? undefined : spriteColor(a.hat),
      undefined,
      hatPick.variant,
      undefined,
      heroScale(hatPick),
    );
  else add(lpc.hat, undefined);
  const facePick = pick(layer('face', a.face));
  if (facePick) add(facePick.id, spriteColor(a.face), undefined, facePick.variant, faceHeadToken);
  else add(lpc.face, undefined);
  // Face features sit on the face shape and carry the head token with it (expressions resolve a
  // per-head `${head}` folder). Only hair-made features are dyed — a skin-coloured blush must keep
  // its own art or it would vanish into the cheeks.
  add(lpc.faceDetail ?? null, hairMade(lpc.faceDetail ?? null), undefined, undefined, faceHeadToken);
  add(lpc.beard ?? null, hair);
  // LPC back layers (pack wings, backpacks, capes) render as regular static pack layers; the
  // legacy shop back slot remains excluded from the world texture because Phaser draws its effects.
  add(lpc.back ?? null, undefined);
  // Combinable wing sets fuse into one pair: the base sheet is only the frame, so the rest of the
  // set (Monarch's dots + edge, Dragonfly/Pixie's transparent overlay) is composited on top. Called
  // with any member id, so equipping a companion still draws the whole fused pair. Server-gated:
  // `combineWings` only survives sanitising when the player owns every component (see
  // `gateOwnedLpc`), so a base-only purchase never renders parts the player lacks.
  if (lpc.combineWings && lpc.back)
    for (const wingId of combinableWingSheets(lpc.back)) if (wingId !== lpc.back) add(wingId, undefined);
  if (options.includeBack ?? true) {
    const backPick = pick(layer('back', a.back));
    if (backPick) add(backPick.id, spriteColor(a.back), undefined, backPick.variant);
  }
  // Head appendages (horns, animal ears) are their own layer so they co-wear with hats.
  add(lpc.headwear ?? null, undefined);
  // Held gear (weapons, shields, tools) rides its own layer. The pack z-order does the seating:
  // blades/staves/tools draw in front of the body (z 140) while their `paths2` scabbard/behind
  // plane (z 9) and bows (z -1 background, z 140 foreground) slot around the torso automatically.
  // Task 53 — the shield is OFF-HAND: pack `weapons/shield/` sheets are authored for the left
  // forearm, so a shield never rides the main hand. A legacy look that still carries a shield id
  // in `weapon` (pre-split saves) is routed to the off-hand layer too, and the main hand stays
  // free so sword + shield reads as sword in the right hand, shield on the left forearm.
  // Task 63 — one main hand: a held field tool hides every weapon (piece or sword) so a character
  // carrying an axe/hoe/pickaxe/shovel/hammer/rod never holds a sword/staff/spear beside it. The
  // shop sword otherwise presents as its mapped pack sheet (Task 60).
  // Task 65 REWRITE — held gear flows through the single resolver: who is held (mutex) and how
  // each state draws are decided by resolveHeldGearSet / resolveHeldGearPlan; drawEntries only
  // renders the plan. No mutated clones, no per-item patch branches left in the render path.
  // Task 68 — the LEGACY rod slot (`appearance.rod`, the FishingShop purchase) is a main-hand
  // item exactly like `lpc.tool`: a player carrying the shop rod used to render BOTH the old
  // hand-drawn rod overlay and the sword re-injected from `appearance.sword`, because the mutex
  // only looked at `lpc.tool`. Fold the legacy slot in here so every source — `lpc.weapon`, the
  // mapped `appearance.sword` echo, packs — dies the same way.
  const picks = resolveHeldGearSet(lpc, a.sword, byId, Boolean(a.rod) && !lpc.tool);
  const planeDrivenSafe = (it: CatalogItem) => toolPlaneFullyAnimated(it);
  const pushHeld = (id: string | null, kind: HeldGearKind) => {
    if (!id) return;
    const item = byId.get(id);
    if (!item) return;
    const fgBody = item.paths[lpc.body] ?? null;
    const bgBody = planeDrivenSafe(item) ? null : (item.paths2?.[lpc.body] ?? null);
    // Task 72 — a bg-only item (pack ships no foreground half) must still render: it keeps its
    // behind-body art in EVERY state (hasFg:false), so the hands are never empty mid swing.
    if (!fgBody && !bgBody) return;
    const planeDriven = toolPlaneFullyAnimated(item);
    const stems = planeDriven ? toolPlaneStems(item, lpc.body) : undefined;
    const push = (
      it: CatalogItem,
      z: number,
      layer: 'fg' | 'bg',
      paths: Record<string, string>,
      hasFg: boolean,
    ) =>
      list.push({
        item: { ...it, paths },
        body: lpc.body,
        z,
        tint: undefined,
        variant: undefined,
        headToken: undefined,
        held: { kind, planeDriven, layer, hasFg, stems },
      });
    // Foreground (main) sheet.
    if (fgBody) push(item, item.z, 'fg', item.paths, true);
    // Scabbard / behind-body plane rides walk-family art only when a foreground twin exists.
    if (bgBody)
      push(
        { ...item, paths: item.paths2 as Record<string, string> },
        item.z2 ?? item.z,
        'bg',
        item.paths2 as Record<string, string>,
        Boolean(fgBody),
      );
  };
  pushHeld(picks.weapon, 'weapon');
  pushHeld(picks.shield, 'shield');
  pushHeld(picks.tool ?? picks.planeTool, 'tool');
  return list;
}

/** Hero magnification tuple for a worn layer, or undefined when it draws at pack-native size. */
function heroScale(layer: {
  scale?: number;
  anchorY?: number;
}): { scale: number; anchorY: number } | undefined {
  if (!layer.scale || layer.scale <= 1) return undefined;
  return { scale: layer.scale, anchorY: layer.anchorY ?? CROWN_SEAT_Y };
}

/** Approximate RGB for LPC variant names, used to pick the closest pre-rendered colour. */
const VARIANT_RGB: Record<string, [number, number, number]> = {
  black: [26, 26, 26],
  white: [242, 239, 231],
  gray: [128, 128, 128],
  dark_gray: [77, 77, 77],
  slate: [90, 100, 115],
  charcoal: [54, 58, 66],
  bluegray: [120, 140, 160],
  brown: [139, 90, 43],
  dark_brown: [90, 58, 34],
  light_brown: [196, 154, 108],
  tan: [210, 180, 140],
  walnut: [94, 62, 40],
  leather: [124, 78, 52],
  maroon: [128, 0, 0],
  red: [200, 40, 40],
  rose: [225, 100, 130],
  pink: [240, 140, 190],
  orange: [230, 130, 40],
  yellow: [230, 200, 60],
  gold: [212, 175, 55],
  green: [60, 150, 70],
  forest: [34, 90, 50],
  teal: [40, 150, 150],
  sky: [110, 180, 230],
  blue: [60, 90, 200],
  navy: [30, 45, 90],
  purple: [120, 60, 180],
  lavender: [180, 150, 220],
  blonde: [230, 210, 120],
  sandy: [220, 190, 140],
  ginger: [200, 110, 50],
  carrot: [230, 120, 40],
  chestnut: [120, 70, 40],
  raven: [30, 25, 30],
  ash: [150, 150, 150],
  platinum: [230, 230, 225],
  silver: [190, 195, 200],
  iron: [110, 115, 120],
  steel: [150, 160, 170],
  bronze: [170, 120, 60],
  copper: [180, 110, 70],
  brass: [190, 150, 60],
};

function nearestVariant(variants: string[], tint: string): string | null {
  const [tr, tg, tb] = hexToRgb(tint);
  let best: string | null = null;
  let bestDist = Infinity;
  for (const name of variants) {
    const rgb = VARIANT_RGB[name];
    if (!rgb) continue;
    const d = (rgb[0] - tr) ** 2 + (rgb[1] - tg) ** 2 + (rgb[2] - tb) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = name;
    }
  }
  return best;
}

/**
 * Neutral pack colours used for items the player has not dyed yet. The pack ships one
 * pre-rendered sheet per colour, and its "first" variant is whatever sorts first upstream
 * (often an electric blue), so an undyed item would flash that vivid source colour.
 */
const NEUTRAL_VARIANTS: readonly string[] = [
  'white',
  'black',
  'gray',
  'charcoal',
  'slate',
  'dark_gray',
  'brown',
  'leather',
  'walnut',
  'tan',
  'bluegray',
];

/** Stable FNV-1a hash: the same item always defaults to the same colour across sessions. */
function hashItemId(id: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Undyed default: pick a neutral colour the item actually ships, deterministically by id.
 * Items with no neutral sheet (e.g. gold-only trinkets) keep their first shipped variant.
 */
export function neutralVariantFor(itemId: string, variants: string[]): string {
  const neutral = NEUTRAL_VARIANTS.filter((name) => variants.includes(name));
  if (!neutral.length) return variants[0]!;
  return neutral[hashItemId(itemId) % neutral.length]!;
}

/**
 * Variant file to load for one layer: nearest to the player's dye when dyed, otherwise the
 * deterministic neutral default. A dye that matches no known variant name also falls back to
 * the neutral default, so the item never shows the pack's vivid first-sorted source colour.
 * Callers handle the forced variant (pack underlayer).
 */
export function lpcVariantFor(
  item: { id: string; variants: string[] },
  tint: string | undefined,
): string | null {
  if (!item.variants.length) return null;
  if (tint) {
    const match = nearestVariant(item.variants, tint);
    if (match) return match;
  }
  return neutralVariantFor(item.id, item.variants);
}

/** Tail-extend a layer without resizing the head: insert whole pixel rows in the torso/legs. */
function heightBands(rows: number[]) {
  const bands: { sourceY: number; height: number; targetY: number }[] = [];
  let start = 0;
  let added = 0;
  for (const row of rows) {
    bands.push({ sourceY: start, height: row + 1 - start, targetY: start + added - rows.length });
    added++;
    bands.push({ sourceY: row, height: 1, targetY: row + added - rows.length });
    start = row + 1;
  }
  bands.push({ sourceY: start, height: LPC_CELL - start, targetY: start + added - rows.length });
  return bands;
}
const SLIM_ROWS = [36, 39, 46, 48, 50, 52, 54, 55];

/**
 * Sheet to sample for a layer when drawing `spec`. Pack items declare the animations they ship,
 * and plenty of them omit idle/run/sit/combat; falling back to `idle` then `walk` keeps the
 * avatar complete instead of dropping that layer for the whole animation. The caller clamps the
 * frame column to the chosen sheet's frame count.
 */
export function sheetSpecFor(item: CatalogItem, spec: LpcAnimSpec): LpcAnimSpec {
  // The wheelchair replaces its whole sheet with the two-frame custom art, so it must never fall
  // back to `walk` (whose `walk/` sub-directory does not exist for this item).
  if (isWheelchairItem(item)) return ANIM_LAYOUT.wheelchair;
  const shipped = item.animations;
  if (!shipped.length || shipped.includes(spec.defName)) return spec;
  // Task 54 — resolve to the oversized sheet the item actually ships (a greatsword declares
  // `slash_oversize` instead of `slash`, the katana `walk_128` instead of `walk`); playing the
  // plain 64px spec would draw the wrong grid and sever the blade.
  for (const variant of ATTACK_VARIANT_ANIMS[spec.defName as LpcAnimName] ?? [])
    if (shipped.includes(variant)) return ANIM_LAYOUT[variant as LpcAnimName];
  if (shipped.includes(ANIM_LAYOUT.idle.defName)) return ANIM_LAYOUT.idle;
  return ANIM_LAYOUT.walk;
}

/**
 * Sheets to try for one layer, in load order: the requested sheet first, then each standard sheet
 * the item declares. Some held items list `walk` but ship their pixels on `shoot` (bows, arrows) or
 * `slash` (wands), so falling through the declared sheets keeps an equipped weapon visible instead
 * of silently dropping the layer.
 */
const STANDARD_SHEET_ORDER: LpcAnimName[] = [
  'shoot',
  'slash',
  'slash_oversize',
  'slash_128',
  'slash_reverse_oversize',
  'thrust',
  'thrust_oversize',
  'thrust_128',
  'spellcast',
  'hurt',
  'idle',
  'walk',
  'walk_128',
];
export function sheetTryOrder(item: CatalogItem, primary: LpcAnimSpec): LpcAnimSpec[] {
  const specs: LpcAnimSpec[] = [primary];
  for (const name of STANDARD_SHEET_ORDER) {
    if (item.animations.includes(name)) specs.push(ANIM_LAYOUT[name]);
  }
  // Task 61 — items that declare no animations (kite shields, some tools) ship walk-family art
  // only, but `sheetSpecFor` optimistically serves every spec to them. Falling back to walk (then
  // to it idled at frame 0 by the caller's column clamp) keeps such gear visible while standing.
  if (!item.animations.length) specs.push(ANIM_LAYOUT.walk, ANIM_LAYOUT.idle);
  const seen = new Set<string>();
  return specs.filter((spec) => (seen.has(spec.sheet) ? false : (seen.add(spec.sheet), true)));
}

/** True for the body-slot wheelchair, whose art ships its own two-frame `custom_animation`. */
export function isWheelchairItem(item: { type: string; animations: string[] }): boolean {
  return item.type === 'wheelchair' && item.animations.includes(ANIM_LAYOUT.wheelchair.defName);
}

/** Held gear rides in front of the body (`weapons`/`tools` planes, see `buildLpcEntries`). */
export const HELD_GEAR_Z = 140;

/**
 * The pack authors the *wielded* weapon pose on its `slash` sheet's first frame — the raised
 * guard where the hands hold the blade at chest height. Task: combat-stance alignment.
 */
const GUARD_SHEET_ORDER: readonly LpcAnimName[] = [
  'slash',
  'slash_128',
  'slash_oversize',
  'slash_reverse_oversize',
];

/**
 * Task: combat-stance alignment — the first slash-family sheet the item ships, or null when the
 * item declares none (tools/shields riding walk-family art keep their usual carry resolver).
 */
export function guardSheetFor(item: CatalogItem): LpcAnimSpec | null {
  if (!item.animations.length) return null;
  for (const name of GUARD_SHEET_ORDER) if (item.animations.includes(name)) return ANIM_LAYOUT[name];
  return null;
}

/**
 * Upstream seats a wheelchair rider on the `sit` sheet's third frame (`sit-<dir>,2`), the upright
 * chair pose whose legs drop over the seat — frames 0/1 are the kneeling ground pose.
 */
export const WHEELCHAIR_SIT_COLUMN = 2;

/**
 * Candidate pack URLs for one layer, in load order. Standard sheets live at
 * `<base><sheet>/<variant>.png`, but a handful of custom items (the wheelchair) keep their art in a
 * direct `<base><variant>.png` file with no `<sheet>/` sub-directory, so both are tried.
 */
export function lpcSheetCandidates(base: string, sheet: string, variant: string | null): string[] {
  // Pack files name colour variants with underscores while the catalog keeps the upstream display
  // names with spaces ("kite blue blue" → kite_blue_blue.png), so fold spaces before probing.
  const file = variant?.replace(/ /g, '_') ?? null;
  return file
    ? [`/lpc-pack/${base}${sheet}/${file}.png`, `/lpc-pack/${base}${file}.png`]
    : [`/lpc-pack/${base}${sheet}.png`, `/lpc-pack/${base}.png`];
}

/** First candidate URL that loads, or null when every candidate 404s. */
async function loadFirstImage(urls: string[]): Promise<HTMLImageElement | null> {
  for (const url of urls) {
    try {
      return await loadImage(url);
    } catch {
      // Try the next candidate URL.
    }
  }
  return null;
}

/**
 * The pack's custom tool planes: `paths`/`paths2` stems whose files are oversized direction-row
 * grids (128px cells, one compass row per direction — north/west/south/east) instead of the
 * standard 64px walk atlas. Sampling a plane at walk geometry smears chop-animation fragments
 * behind the body (the "floating axe over the nameplate/head" glitch) or samples an empty
 * transparent cell (the fishing rod's blank grey card), and the standing pose of some of these
 * tools exists *only* on the planes.
 */
export const TOOL_PLANE_CELL = 128;

/** Plane file stems. Folder bases (e.g. `tools/hoe/bg/`) ship normal 64px sheets and stay out. */
const TOOL_PLANE_STEMS: ReadonlySet<string> = new Set([
  'tools/fishing_rod/bg',
  'tools/fishing_rod/fg',
  'tools/whip/bg',
  'tools/whip/fg',
  'tools/axe/bg',
  'tools/hammer/bg',
  'tools/pickaxe/bg',
]);

/** Plane-sheet grid size for a layer base, or 0 when the base is a standard 64px walk folder. */
export function toolPlaneCellSize(base: string): number {
  return base && !base.endsWith('/') && TOOL_PLANE_STEMS.has(base) ? TOOL_PLANE_CELL : 0;
}

/**
 * True for plane-driven tools whose *entire* animation — including the held/walk pose — lives on
 * the custom 128px plane pair (the cast-style fishing rod and whip). Tools like the axe keep
 * `full`: their walk pose ships on the standard folder sheet while their plane only adds chop
 * animation fragments, which must never be sampled per walk frame.
 */
export function toolPlaneFullyAnimated(item: {
  id: string;
  layers?: CatalogItem['layers'];
  paths: Record<string, string>;
  paths2?: Record<string, string> | null;
}): boolean {
  if (!item.id.startsWith('tools/')) return false;
  if (item.layers?.length) return item.layers.every((layer) => !!layer.animation);
  return Boolean(item.paths['custom_animation'] && item.paths2?.['custom_animation']);
}

/**
 * Task 65 REWRITE — held-gear decisions in ONE pure place. The old draw path carried a chain of
 * per-patch branches (mutated `paths2` clones re-tested by `toolPlaneFullyAnimated`, an item-wide
 * guard override, group-plan double blits, sparse remaps) which together produced the giant
 * tool, the double-cropped blade and the vanished swing weapon. Every held item now flows
 * through {@link resolveHeldGearSet} (who is held) and {@link resolveHeldGearPlan} (how the
 * current state draws), and `drawEntries` renders exactly what the plan says.
 */
export type HeldGearKind = 'weapon' | 'shield' | 'tool';
export type HeldGearState = 'carry' | 'guard' | 'swing';

export interface HeldGearSet {
  /** Packed main-hand weapon (mapped bespoke swords included), null when a tool wins the hand. */
  weapon: string | null;
  /** Off-hand shield (legacy shield-in-`weapon` looks are routed here). */
  shield: string | null;
  /** Field tool gripped in the main hand (folder-carried art). */
  tool: string | null;
  /** Rod/whip-style tool whose pose lives on its 128px plane pair (never a folder carry). */
  planeTool: string | null;
}

/**
 * Who is holding what. STATUTORY one-main-hand rule: any tool (folder or plane driven) hides the
 * weapon AND the off-hand shield; a bespoke shop sword rides its mapped pack sheet; a shield id
 * in `weapon` (pre-split saves) is off-hand, not main hand.
 */
export function resolveHeldGearSet(
  look: { tool?: string | null; weapon?: string | null; shield?: string | null },
  sword: string | null | undefined,
  byId: Map<string, CatalogItem>,
  /** Task 68 — a legacy `appearance.rod` blocks the main hand but keeps its hand-drawn overlay. */
  legacyRodHeld = false,
): HeldGearSet {
  // Task 68 — the sword may ALSO arrive re-injected by the server echo into `look.weapon` (the
  // mapped pack id of the legacy `appearance.sword` slot). Both sources must die together under
  // the tool mutex, which the `weaponRaw`/`shieldRaw` fold already guarantees below.
  const plain = (id: string | null | undefined): CatalogItem | null => (id ? (byId.get(id) ?? null) : null);
  const isPlaneDriven = (item: CatalogItem | null): boolean => Boolean(item && toolPlaneFullyAnimated(item));
  // Task 76 — STALE ECHO guard: `look.weapon` can carry an OLD server echo (a previous mapped id
  // or garbage) that no longer resolves in the pack catalog. Render-wise that means EMPTY HANDS
  // while the legacy `appearance.sword` still maps fine. Priority: a look.weapon that RESOLVES
  // wins (it is the live preview); an unresolvable look.weapon is dropped fail-visibly and the
  // bespoke sword mapping takes over — one sword, never empty hands, never a hand-flicker swap.
  const legacyMapped = lpcWeaponForSword(sword ?? null) ?? null;
  const lookResolves = look.weapon ? plain(look.weapon) !== null : false;
  if (look.weapon && !lookResolves) {
    heldWarnOnce(
      look.weapon,
      'resolve',
      '*',
      'fg',
      'stale lpc.weapon echo (not in the pack catalog) — falling back to the mapped legacy sword',
    );
  }
  const weaponRaw = lookResolves ? look.weapon : (legacyMapped ?? null);
  const shieldRaw = look.shield ?? (isShieldId(weaponRaw) ? weaponRaw : null) ?? null;
  const weapon = isShieldId(weaponRaw) ? null : weaponRaw;

  const tool = look.tool ?? null;
  const toolItem = plain(tool);
  if ((tool && toolItem) || legacyRodHeld) {
    // One main hand: any tool blots out weapon + shield entirely — no matter which slot carried
    // it (`lpc.tool`, the mapped echo, or the legacy `appearance.rod`). A legacy rod returns NO
    // atlas entry of its own (the hand-drawn overlay is its look) but still owns the main hand.
    if (legacyRodHeld && !tool) return { weapon: null, shield: null, tool: null, planeTool: null };
    return {
      weapon: null,
      shield: null,
      tool,
      planeTool: toolItem && isPlaneDriven(toolItem) ? (tool ?? null) : null,
    };
  }
  return {
    weapon: weapon ?? null,
    shield: isShieldId(shieldRaw) ? shieldRaw : null,
    tool: null,
    planeTool: null,
  };
}

export interface HeldGearPlan {
  /** true -> the entry draws nothing in this state (e.g. scabbard planes outside carry). */
  hidden: boolean;
  /** 128px plane pair instead of the 64px sheet (plane-driven tools, every visible state). */
  plane: boolean;
  /** Which attack/carry sheet to sample. */
  spec: LpcAnimSpec;
  frameCol: number;
}

/**
 * How ONE held entry draws in the requested state.
 * - weapon: carry -> walk sheet at the requested frame; guard -> the item's slash-family guard
 *   (sheet frame 0); swing -> the attack sheet the item actually ships (resolveAttackSheet —
 *   the SAME resolver combat code uses, so arms and blade can never disagree).
 * - tool (folder-carried): the walk sheet in every state — the grip stays put while the body
 *   swings; its chop planes are never sampled.
 * - tool (plane-driven, rod/whip): the 128px plane pair in every visible state (downscaled,
 *   chosen column resolved against the live pack images at draw time).
 * - bg (scabbard/behind) layers draw only in `carry`, never mid swing/guard.
 */
export function resolveHeldGearPlan(options: {
  item: CatalogItem;
  kind: HeldGearKind;
  planeDriven?: boolean;
  /** 'fg' = main sheet entry; 'bg' = behind-body plane entry. */
  layer: 'fg' | 'bg';
  /**
   * Task 72 — true when the item ALSO ships a foreground entry. Items whose only art is the
   * behind-body half (some pack polearms/tools) must keep drawing it in combat states: hiding it
   * there would leave the hands literally empty, which is the "swing has no weapon" report.
   */
  hasFg?: boolean;
  state: HeldGearState;
  /** The canonical animation the avatar is playing (`walk`/`idle`/... or a combat swing). */
  anim: LpcAnimName;
  /** The frame column the avatar is currently on. */
  column: number;
}): HeldGearPlan {
  const { item, kind, planeDriven, layer, state, anim, column, hasFg } = options;
  const carrySpec = sheetSpecFor(item, ANIM_LAYOUT.walk);
  const carryPlan = (frameCol: number): HeldGearPlan => ({
    hidden: false,
    plane: false,
    spec: carrySpec,
    frameCol,
  });
  if (layer === 'bg') {
    // Scabbard / behind-body half: pack authors it for the walk family only — but ONLY when the
    // item has a foreground twin to carry the combat pose. A bg-only item keeps its art in every
    // state, so the hands are never empty mid swing/guard.
    if (state !== 'carry' && hasFg !== false)
      return { hidden: true, plane: false, spec: carrySpec, frameCol: column };
    const plan = planeDriven ? carryPlan(column) : carryPlan(column);
    return plan;
  }
  if (planeDriven) {
    // Rod/whip: the plane pair carries every pose; the column for the current compass row is
    // resolved against the pack images by the plane scanner at draw time.
    return { hidden: false, plane: true, spec: ANIM_LAYOUT.walk, frameCol: column };
  }
  if (kind === 'tool') return carryPlan(column);
  // Task 68 — unknown held kinds (future slots e.g. ammo) fail SAFE: nothing drawn, one trace.
  if (kind !== 'weapon' && kind !== 'shield' && kind !== 'tool') {
    console.warn(`[lpc-avatar] resolveHeldGearPlan: unknown kind "${kind}" — drawing nothing (safe plan)`);
    return { hidden: true, plane: false, spec: carrySpec, frameCol: column };
  }
  if (state === 'guard') {
    const guardSpec = resolveHeldGuardSpec(item);
    return guardSpec ? { hidden: false, plane: false, spec: guardSpec, frameCol: 0 } : carryPlan(0);
  }
  if (state === 'swing') {
    return { hidden: false, plane: false, spec: resolveHeldSwingSpec(item, anim), frameCol: column };
  }
  return carryPlan(column);
}

/**
 * First attack-family guard/sheet the item ships (pack authors the raised guard at frame 0).
 * Task 72 — polearms (trident/dragonspear/scythe…) ship NO slash sheet at all: their pack-authored
 * wielded pose lives on the THRUST-family sheet (thrust_oversize 8col x192, inset 64). Guard and
 * swing therefore resolve through the same thrust preferences instead of falling back to the
 * low walk_128 carry (the 'trident head on the ground' bug).
 */
export const HELD_GUARD_SHEET_ORDER: readonly LpcAnimName[] = [
  'slash',
  'slash_128',
  'slash_oversize',
  'slash_reverse_oversize',
  'thrust',
  'thrust_128',
  'thrust_oversize',
];

function resolveHeldGuardSpec(item: CatalogItem): LpcAnimSpec | null {
  for (const name of HELD_GUARD_SHEET_ORDER) {
    if (item.animations.includes(name)) {
      const spec = ANIM_LAYOUT[name];
      if (spec) return spec;
    }
  }
  return null;
}

/**
 * Task 72 — swing anim per item family: when the item ships a thrust-family sheet and no slash
 * sheet, the generic slash request must ride the shipped thrust sheet (pack-native geometry),
 * never the 13-col slash_128 tools grid the combat block defaults to.
 */
function resolveHeldSwingSpec(item: CatalogItem, anim: LpcAnimName): LpcAnimSpec {
  const fallback =
    ANIM_LAYOUT[resolveAttackSheet(item.animations, anim)] ?? sheetSpecFor(item, ANIM_LAYOUT.walk);
  const ships = (list: readonly LpcAnimName[]) => list.some((n) => item.animations.includes(n));
  const slashFamily = ships(['slash', 'slash_128', 'slash_oversize', 'slash_reverse_oversize']);
  if (!slashFamily && ships(['thrust', 'thrust_128', 'thrust_oversize'])) {
    for (const name of ['thrust_oversize', 'thrust_128', 'thrust'] as const)
      if (item.animations.includes(name)) return ANIM_LAYOUT[name];
  }
  return fallback;
}

/** Combat-swing animations (their cells live in the on-demand combat atlas). */
export function isHeldCombatSwing(anim: LpcAnimName | string): boolean {
  return LPC_COMBAT_ANIMS.includes(anim as LpcAnimName) && anim !== 'combat_idle';
}

const planeColumnCache = new Map<string, number | null>();

function toolPlaneCellForImage(image: HTMLImageElement): number {
  // Plane grids are 128px cells (fishing rod/whip cast sheets, the chop planes); standard 64px
  // walk folders keep 64 (both ship four direction rows).
  return image.height >= 512 ? TOOL_PLANE_CELL : LPC_CELL;
}

/** Plane sheet URLs for one body: folder stems carry `<folder>walk.png`, file stems `<stem>.png`. */
function toolPlaneUrl(stem: string): string {
  return stem.endsWith('/') ? `/lpc-pack/${stem}walk.png` : `/lpc-pack/${stem}.png`;
}

/** The tool's plane sheets on one body (paths under, paths2 over), de-duplicated, in pack z order. */
export function toolPlaneStems(
  item: {
    layers?: CatalogItem['layers'];
    z?: number;
    z2?: number | null;
    paths: Record<string, string>;
    paths2?: Record<string, string> | null;
  },
  body: string,
): string[] {
  if (item.layers?.length) {
    return [
      ...new Set(
        item.layers
          .slice()
          .sort((a, b) => a.zPos - b.zPos)
          .map((l) => l.paths[body])
          .filter((s): s is string => !!s),
      ),
    ];
  }
  const planes: { stem: string; z: number }[] = [];
  const front = item.paths[body];
  if (front) planes.push({ stem: front, z: item.z ?? 0 });
  const over = item.paths2?.[body];
  if (over) planes.push({ stem: over, z: item.z2 ?? item.z ?? 0 });
  // Paint order: the lower pack z (behind-body half) first, so the front sheet keeps covering it.
  planes.sort((p, q) => p.z - q.z);
  return [...new Set(planes.map((plane) => plane.stem))];
}

async function loadToolPlaneImages(
  item: {
    z?: number;
    z2?: number | null;
    paths: Record<string, string>;
    paths2?: Record<string, string> | null;
  },
  body: string,
): Promise<HTMLImageElement[]> {
  const images = await Promise.all(
    toolPlaneStems(item, body).map((stem) => loadImage(toolPlaneUrl(stem)).catch(() => null)),
  );
  return images.filter((image): image is HTMLImageElement => image != null);
}

/**
 * Resolves the plane column that reads as the complete held tool on one direction row: the pack
 * ships the plane frames offset and sparsely populated, so a positional index would sample an
 * empty cell — instead every column is scanned across all of the tool's planes on that row and
 * the fullest one wins. Cached per item/body/row; `null` when the row is empty on every plane.
 */
export async function toolPlaneColumn(
  item: { id: string; paths: Record<string, string>; paths2?: Record<string, string> | null },
  body: string,
  row: number,
  cell: number = TOOL_PLANE_CELL,
): Promise<number | null> {
  const key = `${item.id}|${body}|${row}|${cell}`;
  if (planeColumnCache.has(key)) return planeColumnCache.get(key) ?? null;
  const images = (await loadToolPlaneImages(item, body)).filter(
    (image) => toolPlaneCellForImage(image) === cell,
  );
  let result: number | null = null;
  if (images.length) {
    const columns = Math.floor(Math.max(...images.map((image) => image.width)) / cell);
    const counts = new Array<number>(columns).fill(0);
    const scratch = document.createElement('canvas');
    scratch.width = Math.max(...images.map((image) => image.width));
    scratch.height = cell;
    const sctx = scratch.getContext('2d', { willReadFrequently: true })!;
    for (const image of images) {
      sctx.clearRect(0, 0, scratch.width, cell);
      sctx.drawImage(image, 0, row * cell, image.width, cell, 0, 0, image.width, cell);
      const data = sctx.getImageData(0, 0, scratch.width, cell).data;
      const stride = image.width;
      for (let c = 0; c < columns; c++)
        for (let y = 0; y < cell; y += 2)
          for (let x = 0; x < cell; x += 2)
            if (data[(y * stride + c * cell + x) * 4 + 3]! > 8) counts[c] = counts[c]! + 1;
    }
    let best = -1;
    let bestCount = 0;
    for (let c = 0; c < columns; c++)
      if (counts[c]! > bestCount) {
        bestCount = counts[c]!;
        best = c;
      }
    result = bestCount > 0 && best >= 0 ? best : null;
  }
  planeColumnCache.set(key, result);
  return result;
}

const planeIconCache = new Map<string, { row: number; col: number; cell: number } | null>();

/**
 * Card icon frame for a tool: the fullest composite cell across *every* row of every plane
 * (pixel-sampled, cached). The pack hides the grip-gap of hand tools behind the avatar's body on
 * some direction rows, so the fullest frame is the one that reads as a complete, intact tool.
 */
export async function toolPlaneIconCell(
  item: { id: string; paths: Record<string, string>; paths2?: Record<string, string> | null },
  body: string,
): Promise<{ row: number; col: number; cell: number } | null> {
  const key = `${item.id}|${body}`;
  if (planeIconCache.has(key)) return planeIconCache.get(key) ?? null;
  const images = await loadToolPlaneImages(item, body);
  let result: { row: number; col: number; cell: number } | null = null;
  if (images.length) {
    const scratch = document.createElement('canvas');
    scratch.width = Math.max(...images.map((image) => image.width));
    scratch.height = Math.max(...images.map((image) => image.height));
    const sctx = scratch.getContext('2d', { willReadFrequently: true })!;
    let bestRow = -1;
    let bestCol = -1;
    let bestCount = 0;
    let bestCell = TOOL_PLANE_CELL;
    for (const cell of [...new Set(images.map(toolPlaneCellForImage))].sort((p, q) => q - p)) {
      const group = images.filter((image) => toolPlaneCellForImage(image) === cell);
      const rows = Math.floor(Math.max(...group.map((image) => image.height)) / cell);
      const cols = Math.floor(Math.max(...group.map((image) => image.width)) / cell);
      for (let row = 0; row < rows; row++)
        for (let col = 0; col < cols; col++) {
          let count = 0;
          let planesWithContent = 0;
          for (const image of group) {
            sctx.clearRect(0, 0, cell, cell);
            sctx.drawImage(image, col * cell, row * cell, cell, cell, 0, 0, cell, cell);
            const data = sctx.getImageData(0, 0, cell, cell).data;
            let own = 0;
            for (let y = 0; y < cell; y += 2)
              for (let x = 0; x < cell; x += 2)
                if (data[(y * cell + x) * 4 + 3]! > 8) {
                  own += 1;
                  count += 1;
                }
            if (own > 0) planesWithContent += 1;
          }
          // A frame painted by *both* planes is a composite of the whole silhouette; a lone
          // plane frame usually misses the grip-gap half, so strong bonus for connected art.
          if (planesWithContent >= 2) count += 1000;
          if (count > bestCount) {
            bestCount = count;
            bestRow = row;
            bestCol = col;
            bestCell = cell;
          }
        }
    }
    result = bestCount > 0 && bestCol >= 0 ? { row: bestRow, col: bestCol, cell: bestCell } : null;
  }
  planeIconCache.set(key, result);
  return result;
}

/**
 * Frame geometry of one loaded pack sheet (Task 54). Standard universal sheets are 64px cells of
 * exactly `spec.frameCount` columns, but the oversized weapon packs ship their swings in 128px
 * (`walk_128`/`*_128`) or 192px (`*_oversize`) cells with the 64px body centred inside each frame
 * — verified against upstream `sources/chargen.js`, which blits every 64px layer at
 * `offset = (frameSize - 64) / 2` inside the larger cell. Rendering a 128/192px sheet with the
 * 64px grid maths crops the middle of the atlas — the severed/missing blade bug.
 */
export interface LpcSheetFrameLayout {
  /** Cell edge of the sheet's frames (64, 128 or 192). */
  cell: number;
  /** Sheet columns actually stored (`W / cell`) — the frame-column clamp uses this. */
  cols: number;
  /** Sheet rows stored (`H / cell`). */
  rows: number;
  /** Offset of the centred 64px body cell inside one frame cell (`(cell - 64) / 2`). */
  inset: number;
}

/**
 * Infers the frame geometry of a loaded sheet from its pixel size plus the expected layout.
 * The 64px branch only matches an exact `frameCount × 64` sheet, so a 13-col 128px walk sheet
 * (1664×512) can never be mistaken for a 26-col 64px grid; the oversized branches accept any
 * exact multiple whose row count still covers the spec's direction rows.
 */
export function sheetFrameLayout(sheetW: number, sheetH: number, spec: LpcAnimSpec): LpcSheetFrameLayout {
  if (sheetW === spec.frameCount * LPC_CELL) {
    return {
      cell: LPC_CELL,
      cols: sheetW / LPC_CELL,
      rows: Math.max(1, Math.floor(sheetH / LPC_CELL)),
      inset: 0,
    };
  }
  // Task 72 — leader-verified: cell size is read PER SHEET from ANIM_LAYOUT (never guessed):
  // slash_oversize 1152x768 = 6col x 192; thrust_oversize 1536x768 = 8col x 192;
  // slash_128 / tools 1664x512 = 13col x 128. The ONE graft formula for every sheet:
  //   offset = -((frameSize - 64) / 2) on BOTH axes  → 192: -64, 128: -32, 64: 0
  // centring the pack gear cell on the body cell. frameCount/order also come from ANIM_LAYOUT.
  for (const cell of [spec.frameSize, 128, 192]) {
    if (cell <= LPC_CELL || sheetW % cell !== 0 || sheetH % cell !== 0) continue;
    const cols = sheetW / cell;
    const rows = sheetH / cell;
    if (cols < 1 || rows < spec.rows.length) continue;
    return { cell, cols, rows, inset: (cell - LPC_CELL) / 2 };
  }
  // Unknown custom art (e.g. direct-file tool sheets) keeps the legacy 64px reading.
  return {
    cell: LPC_CELL,
    cols: Math.max(1, Math.floor(sheetW / LPC_CELL)),
    rows: Math.max(1, Math.floor(sheetH / LPC_CELL)),
    inset: 0,
  };
}

/** Populated-column lists per sheet row, cached by sheet URL + row (the grids never change). */
const populatedSheetCache = new Map<string, number[][]>();

const populatedSheetScratch = { canvas: null as HTMLCanvasElement | null };

/**
 * Task 61 — for every grid row of an oversized sheet: the column indices whose cell carries
 * opaque art. The pack's weapon attack/walk planes are SPARSE, OFFSET grids (the longsword's
 * slash row 0 paints only its 9th column; the katana's walk sheet carries art on a single
 * compass row), so animating by positional index painted mostly empty cells — the
 * invisible-sword bug. Cached per sheet; the sheets are static pack art.
 */
function populatedSheetColumns(image: HTMLImageElement, layout: LpcSheetFrameLayout): number[][] {
  const key = `${image.src}|${layout.cell}`;
  const hit = populatedSheetCache.get(key);
  if (hit) return hit;
  if (!populatedSheetScratch.canvas) populatedSheetScratch.canvas = document.createElement('canvas');
  const canvas = populatedSheetScratch.canvas;
  canvas.width = layout.cell;
  canvas.height = layout.cell;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const rows: number[][] = [];
  try {
    for (let row = 0; row < layout.rows; row++) {
      ctx.clearRect(0, 0, layout.cell, layout.cell);
      ctx.drawImage(image, 0, row * layout.cell, layout.cell, layout.cell, 0, 0, layout.cell, layout.cell);
      const data = ctx.getImageData(0, 0, layout.cell, layout.cell).data;
      const populated: number[] = [];
      for (let col = 0; col < layout.cols; col++) {
        let count = 0;
        for (let y = 0; y < layout.cell && count < 4; y += 2)
          for (let x = col * layout.cell; x < (col + 1) * layout.cell && count < 4; x += 2)
            if (data[(y * layout.cell + x) * 4 + 3]! > 8) count++;
        if (count > 0) populated.push(col);
      }
      rows.push(populated);
    }
  } catch {
    /* cross-origin sheet: skip the sparse remap and keep positional frames */
  }
  populatedSheetCache.set(key, rows);
  return rows;
}

/**
 * Composites every layer of `entries` for one animation frame at (x, y). `anim` selects the pack
 * sheet and `column` the sheet frame; `extend` applies the project's slim proportion bands
 * (torso/legs stretched by 8 rows, plus the frame's transparent crown headroom, so every LPC
 * animation shares one 64x80 cell).
 */
/** Cached plane-sheet probe: `<base><sheet>` exists for `variant` and holds pixels at this cell. */
const PLANE_ROW_ART = new Map<string, boolean>();

async function planeRowHasArt(
  base: string,
  spec: LpcAnimSpec,
  variant: string | null,
  row: number,
  col = 0,
): Promise<boolean> {
  const key = `${base}|${spec.sheet}|${variant ?? ''}|${row}|${col}`;
  const cached = PLANE_ROW_ART.get(key);
  if (cached !== undefined) return cached;
  let has = false;
  const image = await loadFirstImage(lpcSheetCandidates(base, spec.sheet, variant));
  if (image) {
    const cell = spec.frameSize;
    const cellTop = row * cell;
    const cellLeft = col * cell;
    if (image.height >= cellTop + cell && image.width >= cellLeft + cell) {
      const canvas = document.createElement('canvas');
      canvas.width = cell;
      canvas.height = cell;
      const c2d = canvas.getContext('2d', { willReadFrequently: true });
      if (!c2d) {
        PLANE_ROW_ART.set(key, has);
        return has;
      }
      c2d.drawImage(image, cellLeft, cellTop, cell, cell, 0, 0, cell, cell);
      const px = c2d.getImageData(0, 0, cell, cell).data;
      // Stride sampling keeps the probe cheap: one opaque pixel is enough to qualify the sheet.
      for (let i = 3; i < px.length; i += 16)
        if (px[i]! > 8) {
          has = true;
          break;
        }
    }
  }
  PLANE_ROW_ART.set(key, has);
  return has;
}

/** Task 68 — one warn per (item, anim, dir, layer) per session so vanishing gear is nameable. */
const heldWarned = new Set<string>();
function heldWarnOnce(item: string, anim: string, dir: string, layer: string, why: string): void {
  const k = `${item}|${anim}|${dir}|${layer}`;
  if (heldWarned.has(k)) return;
  heldWarned.add(k);
  console.warn(`[lpc-avatar] held-gear skipped: ${item} (${anim} ${dir} ${layer}) — ${why}`);
}

// The pinned pack only supplies action art for these items. Sample a
// complete resting silhouette, then strap it to the moving belt. Coordinates
// are local to the original cell, including the 192px whip (not a 128px tool).
interface BeltSample {
  cell: number;
  row: number;
  col: number;
  stem: string;
  grip: [number, number];
  rotate?: number;
}
const beltSamples: Record<string, BeltSample> = {
  'tools/tool_rod': { cell: 128, row: 0, col: 2, stem: '', grip: [8, 15] },
  'tools/tool_whip': { cell: 192, row: 0, col: 0, stem: '', grip: [7, 7], rotate: 1 },
  'weapons/blunt/weapon_blunt_club': { cell: 192, row: 0, col: 0, stem: 'club', grip: [-3, 5] },
  'weapons/magic/weapon_magic_wand': {
    cell: 64,
    row: 1,
    col: 0,
    stem: 'slash/wand',
    grip: [-8, 13],
    rotate: 1,
  },
  'weapons/ranged/bow/weapon_ranged_bow_arrow': {
    cell: 64,
    row: 1,
    col: 0,
    stem: 'shoot/arrow',
    grip: [10, 15],
    rotate: 1,
  },
  'weapons/ranged/weapon_ranged_boomerang': { cell: 192, row: 0, col: 0, stem: 'boomerang', grip: [22, 4] },
};

async function drawBelt(
  ctx: CanvasRenderingContext2D,
  entry: Entry,
  sample: BeltSample,
  direction: string,
  column: number,
  x: number,
  y: number,
  anim: LpcAnimName,
  extend: boolean,
) {
  const { cell, row, col, stem, grip } = sample;
  const side = direction === 'left' || direction === 'up' ? 1 : -1;
  const step =
    anim === 'run'
      ? [0, -2, -1, 1, 0, -2, -1, 1][column]
      : anim === 'walk'
        ? [0, 1, 0, -1, 0, 1, 0, -1, 0][column]
        : column;
  const dx = side * (direction === 'down' || direction === 'up' ? 10 : 7);
  const dy = anim === 'sit' ? 14 : 11 + (step ?? 0);
  const layers = entry.item.layers ?? [];
  for (const layer of [...layers].sort((a, b) => a.zPos - b.zPos)) {
    const base = layer.paths[entry.body];
    if (!base) continue;
    const image = await loadFirstImage(['/lpc-pack/' + base + stem + '.png']);
    if (!image) continue;
    ctx.save();
    ctx.translate(x + 32 + dx, y + 32 + dy - (extend ? 6 : 0));
    ctx.scale(entry.item.id.endsWith('_wand') ? -side : side, 1);
    ctx.rotate(((sample.rotate ?? 0) * Math.PI) / 2);
    // Crop before drawing: no bleed into neighbours of the atlas.
    ctx.drawImage(
      image,
      col * cell,
      row * cell,
      cell,
      cell,
      -cell / 2 - grip[0],
      -cell / 2 - grip[1],
      cell,
      cell,
    );
    ctx.restore();
  }
}

// Choose the pose once, BEFORE sorting. A numbered plane isn't necessarily a
// scabbard: layer_2 can be the only foreground, and layer_8 can be a swing.
function nativePose(entries: Entry[], anim: LpcAnimName, column: number) {
  const main = entries.find(
    (e) => e.held && e.held.kind !== 'shield' && !e.held.planeDriven && e.item.layers,
  )?.item;
  const base = (name: LpcAnimName): LpcAnimName =>
    name.replace(/_(?:reverse_)?oversize$|_128$/, '') as LpcAnimName;
  let pose = base(anim);
  if (
    main &&
    !(
      beltSamples[main.id] &&
      !main.animations.includes('walk') &&
      ['idle', 'walk', 'run', 'sit'].includes(anim)
    )
  ) {
    if (anim === 'combat_idle' && !main.animations.includes('combat')) {
      const guard = resolveHeldGuardSpec(main);
      pose = guard
        ? base(guard.defName as LpcAnimName)
        : main.animations.includes('shoot')
          ? 'shoot'
          : 'walk';
      column = 0;
    } else if (anim === 'idle' && !main.animations.includes('idle')) {
      pose = 'walk';
      column = 0;
    } else if (
      anim === 'run' &&
      !main.animations.includes('run') &&
      main.animations.some((n) => n === 'walk' || n === 'walk_128')
    ) {
      // Run has eight steps. Walk's eight moving poses start after the rest cell.
      pose = 'walk';
      column += 1;
    }
  }
  const reverse =
    pose === 'slash' &&
    main?.animations.includes('slash_reverse_oversize') &&
    !main.animations.some((n) => n === 'slash' || n === 'slash_oversize' || n === 'slash_128');
  // In the source reverse animation only the body (including the off-hand) runs backwards.
  const bodyColumn = reverse ? ANIM_LAYOUT.slash.frameCount - 1 - column : column;
  const emitted = new Set<string>();
  const result: Entry[] = [];
  for (const e of entries) {
    const { item, held } = e;
    const belt = held && beltSamples[item.id];
    if (belt && ['idle', 'walk', 'run', 'sit'].includes(anim) && !item.animations.includes('walk')) {
      if (!emitted.has(item.id)) result.push({ ...e, belt, z: 145 });
      emitted.add(item.id);
      continue;
    }
    if (!held || !item.layers || held.planeDriven) {
      result.push(e);
      continue;
    }
    if (emitted.has(item.id)) continue;
    emitted.add(item.id);
    const custom = item.layers.filter((l) => l.animation && l.paths[e.body]);
    const match = (name: LpcAnimName) =>
      [name, ...(ATTACK_VARIANT_ANIMS[name] ?? [])].find((n) => custom.some((l) => l.animation === n));
    let selected = match(anim) ?? match(pose);
    let sheet = pose;
    if (!selected && item.animations.length && !item.animations.includes(ANIM_LAYOUT[sheet].defName)) {
      sheet = 'walk';
      selected = match(sheet);
    }
    const spec = ANIM_LAYOUT[selected ?? sheet];
    for (const layer of item.layers) {
      if (layer.animation !== selected || !layer.paths[e.body]) continue;
      result.push({
        ...e,
        item: { ...item, paths: layer.paths, paths2: null },
        z: layer.zPos,
        nativeSheet: {
          spec,
          direct: !!selected,
          column: selected === 'slash_reverse_oversize' ? column : bodyColumn,
        },
      });
    }
  }
  return { entries: result, anim: pose, column: bodyColumn };
}

export async function drawEntries(
  ctx: CanvasRenderingContext2D,
  entries: Entry[],
  direction: string,
  column: number,
  x: number,
  y: number,
  anim: LpcAnimName = 'walk',
  extend = true,
  /** Hand-drawn face accessory to composite in z-order (see `bespokeFaceAccessory`). */
  faceAccessory: { sprite: string; z: number; seat: number } | null = null,
  /**
   * Target atlas-frame rectangle. When provided, oversized weapon cells are composited whole
   * (blade, hilt and swing arc) clipped to the frame instead of being cropped to the 64px body
   * window — the full-cell fix in the oversized branch below.
   */
  frame?: { x: number; y: number; w: number; h: number },
) {
  ({ entries, anim, column } = nativePose(entries, anim, column));
  const spec = ANIM_LAYOUT[anim];
  const compass = DIR_COMPASS[direction] ?? 'south';
  const ordered = [...entries].sort((p, q) => p.z - q.z);
  // A wheelchair in the look seats the whole avatar: every other layer switches to the pack's
  // upright `sit` frame while the chair art plays its own two-frame custom animation around it.
  const seated = entries.some((e) => isWheelchairItem(e.item));
  ctx.imageSmoothingEnabled = false;
  const bands = heightBands(extend ? SLIM_ROWS : []);
  // The bespoke face art has no LPC sheet, so it is stamped between the z-sorted layers: after the
  // head/expression it rides on, but before the hair (120) and hats (130) that should cover it.
  let pendingFace = faceAccessory;
  const flushFace = () => {
    if (!pendingFace) return;
    const f = pendingFace;
    pendingFace = null;
    drawBespokeFace(ctx, f.sprite, direction, x, y, extend, f.seat);
  };
  // Task 61 — multi-plane gear (shields bg/fg, scabbards, bow planes) is ONE item: every plane
  // must sample the SAME sheet, row and column or the halves drift apart. The heater shields used
  // to split into two floating wedges: their pack folders ship no (or a fully transparent)
  // `bg/walk`, so the back plane silently fell back to `idle` while the front plane kept `walk`,
  // painting two unrelated fragments. Upstream resolves animations per item, so pick the first
  // declared sheet the ITEM can paint — at least one plane carries its art — and planes missing
  // it contribute nothing rather than a foreign animation. `groupPlans` maps item id to that
  // shared spec (null = no plane paints any declared sheet; keep the legacy per-plane fallback).
  const planeGroups = new Map<string, Entry[]>();
  for (const entry of ordered)
    if (entry.item.paths2) {
      const members = planeGroups.get(entry.item.id);
      if (members) members.push(entry);
      else planeGroups.set(entry.item.id, [entry]);
    }
  for (const [id, members] of planeGroups) if (members.length < 2) planeGroups.delete(id);
  // Resolved lazily, per (animation, seated-state, compass, column): the group's first sheet that
  // can paint this exact frame on at least one plane. heroes like the revised heater ship side
  // walk on a different sheet family than north/south, so the compass matters.
  const groupPlans = new Map<string, LpcAnimSpec | null>();
  const sheetFitsPlanes = async (
    item: CatalogItem,
    members: Entry[],
    candidate: LpcAnimSpec,
    col: number,
  ) => {
    const row = lpcAnimRow(candidate, compass);
    const probes = await Promise.all(
      members.map((member) => {
        // Each plane is asked about its OWN art. Asking the current plane twice sent tails, capes and
        // long hair to the front-only `hurt` sheet whenever their back half was empty.
        const memberBase = resolveLayerBase(member.item, member.body, member.headToken);
        if (!memberBase) return Promise.resolve(false);
        const memberVariant =
          member.variant ?? (member.nativeColor ? null : lpcVariantFor(item, member.tint));
        return planeRowHasArt(memberBase, candidate, memberVariant, row, col);
      }),
    );
    return probes.some(Boolean);
  };

  for (const entry of ordered) {
    if (pendingFace && entry.z > pendingFace.z) flushFace();
    const { item } = entry;
    if (entry.belt) {
      await drawBelt(ctx, entry, entry.belt, direction, column, x, y, anim, extend);
      continue;
    }
    const wheelchair = isWheelchairItem(item);
    // While seated, non-wheelchair layers ride the `sit` sheet so the body (and its clothes) fold
    // into the chair. Layers without a sit sheet still fall back to idle/walk rather than vanish.
    let used = wheelchair
      ? ANIM_LAYOUT.wheelchair
      : seated
        ? sheetSpecFor(item, ANIM_LAYOUT.sit)
        : sheetSpecFor(item, spec);
    // Never fall back to another body's sprite: incompatible layers (child/muscular-only)
    // are simply skipped so the avatar never renders a mismatched frame. Face expressions also
    // resolve their per-head `${head}` folder here, or drop out when the head has none.
    const base = resolveLayerBase(item, entry.body, entry.headToken);
    if (!base) continue;
    // Variant-only items ship pre-rendered colours; single-colour items are tinted at runtime.
    // Finished-art sheets (`nativeColor`) pick no ramp variant either — there is nothing to remap.
    const variant = entry.variant ?? (entry.nativeColor ? null : lpcVariantFor(item, entry.tint));
    // Task: combat-stance alignment — in the `combat_idle` stance the body raises its fists to
    // chest height, but a held weapon resolved through the `idle`/`walk` fallback paints its
    // hip-carry frame, so the blade floats diagonally at the hip while the hands are up. The
    // pack authors the wielded pose at `slash` frame 0 (the raised guard), so held gear samples
    // its slash sheet's first frame for the whole `combat_idle` block instead. The check is
    // ITEM-wide (any plane of a multi-plane item being the wielded main hand counts) — otherwise
    // the background scabbard plane (z 9, processed first in the z sort) computes the group plan
    // from its walk fallback and OVERRIDES the foreground blade's guard sheet, dragging the
    // sword back onto the hip mid-stance. Body layers keep the stance frames; items without a
    // slash family keep their previous resolver.
    // Task 65 REWRITE — held entries render ONLY what the resolver's plan says for the current
    // state; the legacy chains (item-wide guard override, group double-blit, mutated clone
    // plane test) are gone. Non-held multi-plane layers (capes, wings) keep the group logic.
    const heldMeta = entry.held;
    let frameCol = column;
    let image: HTMLImageElement | null = null;
    if (entry.nativeSheet) {
      used = entry.nativeSheet.spec;
      frameCol = entry.nativeSheet.column;
      const candidates = lpcSheetCandidates(base, used.sheet, variant);
      image = await loadFirstImage(entry.nativeSheet.direct ? candidates.slice(1) : candidates.slice(0, 1));
      if (!image) continue;
    } else if (heldMeta) {
      const state: HeldGearState = seated
        ? 'carry'
        : anim === 'combat_idle'
          ? 'guard'
          : isHeldCombatSwing(anim)
            ? 'swing'
            : 'carry';
      const plan = resolveHeldGearPlan({
        item,
        kind: heldMeta.kind,
        planeDriven: heldMeta.planeDriven,
        layer: heldMeta.layer,
        hasFg: heldMeta.hasFg,
        state,
        anim,
        column,
      });
      if (plan.hidden) {
        heldWarnOnce(
          entry.item.id,
          anim,
          compass,
          heldMeta.layer,
          'plan hidden for this state (scabbard while guard/swing — expected)',
        );
        continue;
      }
      if (plan.plane) {
        // Plane-driven tool (rod/whip): compose the 128px plane pair at the downscale that fits
        // the 64px walk cell; the compass row and the fullest populated column come from the
        // pack images themselves (never a positional guess).
        const stems = heldMeta.stems?.length ? heldMeta.stems : toolPlaneStems(item, entry.body);
        if (!stems.length) continue;
        const synthetic = {
          z: item.z,
          z2: item.z2,
          paths: { [entry.body]: stems[0] ?? '' } as Record<string, string>,
          paths2: (stems[1] ? { [entry.body]: stems[1] } : undefined) as Record<string, string> | undefined,
        };
        const planeCell = TOOL_PLANE_CELL;
        const planeCol = await toolPlaneColumn(
          { id: item.id, paths: synthetic.paths, paths2: synthetic.paths2 },
          entry.body,
          lpcAnimRow(used, compass),
          planeCell,
        );
        if (planeCol === null) continue;
        const images = await loadToolPlaneImages(
          { z: item.z, z2: item.z2, paths: synthetic.paths, paths2: synthetic.paths2 },
          entry.body,
        );
        const compose = document.createElement('canvas');
        compose.width = planeCell;
        compose.height = planeCell;
        const cctx = compose.getContext('2d')!;
        for (const image of images) {
          const cell = toolPlaneCellForImage(image);
          if (cell !== planeCell) continue;
          cctx.drawImage(
            image,
            planeCol * planeCell,
            lpcAnimRow(used, compass) * planeCell,
            planeCell,
            planeCell,
            0,
            0,
            planeCell,
            planeCell,
          );
        }
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(compose, 0, 0, planeCell, planeCell, Math.round(x), Math.round(y), LPC_CELL, LPC_CELL);
        continue;
      }
      // Standard sheet path with the plan's sheet + frame (spec validated against the pack), then
      // fall straight into the shared cell renderer below (bands, oversized remap, tint).
      const baseHeld = resolveLayerBase(item, entry.body, entry.headToken);
      if (!baseHeld) continue;
      used = plan.spec;
      frameCol = plan.frameCol;
      if (
        heldMeta.layer === 'bg' &&
        !(await planeRowHasArt(baseHeld, used, entry.variant ?? null, lpcAnimRow(used, compass), frameCol))
      )
        continue;
      image = await loadFirstImage(
        lpcSheetCandidates(
          baseHeld,
          used.sheet,
          entry.variant ?? (entry.nativeColor ? null : lpcVariantFor(item, entry.tint)),
        ),
      );
      if (!image) continue;
    } else {
      const group = !wheelchair ? planeGroups.get(item.id) : undefined;
      if (group) {
        const planKey = `${item.id}:${anim}:${seated}:${compass}:${frameCol}`;
        let plan = groupPlans.get(planKey);
        if (plan === undefined) {
          plan = null;
          for (const candidate of sheetTryOrder(item, used)) {
            // One-row sheets (`hurt`) only face the camera; an empty back view must stay empty.
            if (candidate.rows.length === 1 && candidate.sheet !== used.sheet) continue;
            if (await sheetFitsPlanes(item, group, candidate, frameCol)) {
              plan = candidate;
              break;
            }
          }
          groupPlans.set(planKey, plan);
        }
        if (plan) {
          used = plan;
          // Planes without this sheet (or with this frame empty) stay silent — a foreign-animation
          // fallback is exactly the half-shield split; the pack's own sheet owns the piece whole in
          // the other plane.
          const planRow = lpcAnimRow(plan, compass);
          if (!(await planeRowHasArt(base, plan, variant, planRow, frameCol))) continue;
          image = await loadFirstImage(lpcSheetCandidates(base, used.sheet, variant));
        }
      }
    }
    // Task 72 — PACK-NATIVE GRAFTING: no 'smart' sheet substitution. The gear draws from the
    // pack's own shipped sheet family at its native cell grid; if the pack doesn't ship it, the
    // item simply fails VISIBLE (heldWarnOnce) instead of silently picking a look-alike sheet.
    if (!image && heldMeta) {
      heldWarnOnce(
        entry.item.id,
        anim,
        compass,
        heldMeta.layer,
        `pack ships no ${used.sheet} sheet — rendering nothing (pack-native policy)`,
      );
      continue;
    }
    if (!image)
      for (const candidate of wheelchair ? [used] : sheetTryOrder(item, used)) {
        image = await loadFirstImage(lpcSheetCandidates(base, candidate.sheet, variant));
        if (image) {
          used = candidate;
          break;
        }
      }
    if (!image) {
      if (heldMeta)
        heldWarnOnce(
          entry.item.id,
          anim,
          compass,
          heldMeta.layer,
          'no sheet image resolved for the resolved spec',
        );
      continue;
    }
    // Task 54 — the sheet may be an oversized 128/192px weapon sheet with the 64px body centred
    // in each frame (upstream `chargen.js` blits every layer at `(frameSize - 64) / 2`); read its
    // real geometry instead of assuming the 64px grid, which used to crop the middle of the
    // atlas and sever blades.
    const layout = sheetFrameLayout(image.width, image.height, used);
    const sheetCol =
      seated && !wheelchair && used.defName === ANIM_LAYOUT.sit.defName
        ? Math.min(WHEELCHAIR_SIT_COLUMN, layout.cols - 1)
        : frameCol;
    const col = Math.min(sheetCol, layout.cols - 1);
    let src: HTMLImageElement | HTMLCanvasElement =
      entry.tint && !item.variants.length ? tinted(image, entry.tint, entry.dye ?? 'cloth') : image;
    const maskBase = item.group === 'hair' && hairMaskBase(ordered, entry.body);
    if (maskBase) {
      const mask = await loadFirstImage(lpcSheetCandidates(maskBase, used.sheet, null));
      if (mask) src = hairUnderHat(src, `${image.src}|${entry.tint ?? ''}`, mask);
    }
    const rowTop = lpcAnimRow(used, compass) * layout.cell;
    if (entry.nativeSheet && layout.cell > LPC_CELL) {
      // Use the body's exact scanline mapping across the WHOLE cell, including
      // both side margins. Painting the centre twice makes a second, offset grip.
      const pad = layout.inset;
      const left = Math.round(x) - pad;
      const top = Math.round(y);
      const blit = (from: number, to: number, height: number) => {
        ctx.drawImage(
          src,
          col * layout.cell,
          rowTop + pad + from,
          layout.cell,
          height,
          left,
          top + to,
          layout.cell,
          height,
        );
      };
      ctx.save();
      if (frame) {
        ctx.beginPath();
        ctx.rect(frame.x, frame.y, frame.w, frame.h);
        ctx.clip();
      }
      blit(-pad, -pad - (extend ? SLIM_ROWS.length : 0), pad);
      for (const band of bands) blit(band.sourceY, band.targetY, band.height);
      blit(LPC_CELL, LPC_CELL, pad);
      ctx.restore();
      continue;
    }
    if (layout.cell > LPC_CELL) {
      let drawCol = col;
      // Task 61 — the oversized weapon sheets are SPARSE, OFFSET grids: the pack scatters the
      // swing frames across the columns (the longsword's slash row 0 carries art only in its
      // last column, row 1 nowhere at all), so a positional index usually samples an EMPTY cell
      // — the weapon simply never appears, which is why armed characters punched air. When the
      // positional cell is empty, remap the frame onto the row's Nth populated column (cached
      // per sheet row), like the Task 50 tool-plane column scan already does for the rod/whip.
      const sheetRow = lpcAnimRow(used, compass);
      // Task 72 — REMAP MACHINE DIỆT: the pack grid is authoritative. Sparse sheets (the
      // longsword's offset rows) are authored that way on purpose; sampling col-as-is keeps the
      // grafting 1:1 with the pack's own cell coordinates, index zero drift, zero 'smart' moves.
      const perRow = populatedSheetColumns(image, layout);
      const populated = perRow[sheetRow] ?? [];
      if (populated.length && !populated.includes(col) && !heldMeta)
        drawCol = populated[col % populated.length]!;
      // Task 61 — full-cell composite. The pack authors the blade, hilt and swing arc across the
      // WHOLE oversized cell: the 64px body sits centred at `inset = (cell - 64) / 2`, and the
      // weapon art runs through the left (0..inset), right (cell-inset..cell) and top/bottom
      // bands. The old code copied only the body window, so Longswords/Katanas/Tridents lost
      // their entire blade and the character punched air. Paint the full cell 1:1 at the
      // body-relative offset (players' combat frames are 192×144, so it fits), clipped to the
      // target frame so nothing bleeds into the neighbouring atlas cells, then re-draw the
      // (slim-stretched) body window over it so hands stay glued to the body's torso bands.
      if (frame) {
        // Task 68 final — ONE anchor rule for every cell size (64/96/128/192), pack-aligned:
        // the pack cell carries a 64px body window at `inset = (cell-64)/2`, bottom at
        // `inset + 64`. Our bake is BOTTOM-ALIGNED (body feet at frame.h). Therefore
        //   dstCellTop = frame.h - (cell + 64) / 2
        // which is exactly `y - inset` given the bake's body top `y = frame.h - 64` — kept as an
        // explicit named offset (NOT reused inline math) so the anchor can never drift apart from
        // players.ts's bottom-aligned sprite lift again.
        const anchorTop = frame.h - (layout.cell + LPC_CELL) / 2;
        ctx.save();
        ctx.beginPath();
        ctx.rect(frame.x, frame.y, frame.w, frame.h);
        ctx.clip();
        ctx.drawImage(
          src,
          drawCol * layout.cell,
          sheetRow * layout.cell,
          layout.cell,
          layout.cell,
          Math.round(x) - layout.inset,
          Math.round(y - (frame.h - 64)) + Math.round(anchorTop),
          layout.cell,
          layout.cell,
        );
        ctx.restore();
      } else {
        // Task 76 (leader root-cause) — WALK-CARRY graft: oversized sheets (katana walk_128
        // 1664x512 = 13col x 128) centred their 64px body at `inset = (cel-64)/2`, so a 1:1
        // (0,0) walk graft copies the TOP-LEFT of the 128px cell — a cropped low blade 32px off
        // on BOTH axes (the user's 'low floating blade, missing grip'). Same universal rule as
        // combat: offset = -((frameSize-64)/2) on BOTH axes → 128: -32, 192: -64, 64: 0.
        ctx.drawImage(
          src,
          drawCol * layout.cell,
          sheetRow * layout.cell,
          layout.cell,
          layout.cell,
          Math.round(x) - layout.inset,
          Math.round(y) - layout.inset,
          layout.cell,
          layout.cell,
        );
      }
      const sxBody = drawCol * layout.cell + layout.inset;
      const syBody = sheetRow * layout.cell + layout.inset;
      // Task 65 follow-up — the full-cell composite above ALREADY contains the centred body the
      // pack authored inside the oversized cell. Re-drawing the slim body bands from the SAME
      // sheet re-stamps the weapon pixels that live inside the body window (guard + blade base)
      // at a different vertical placement: a second overlapped blade, and the band's 64px window
      // clips the real blade tip — exactly the "double sword, cropped tip" bug. The bands only
      // make sense for the slim path (frame == null); in combat cells the pack art is whole.
      // Task 76 — held grafts in the frame==null path (walk bake + WARDROBE PREVIEW) must skip
      // the bands entirely too: the graft is placed at (x-inset, y-inset) so the pack's OWN body
      // lands exactly on our body rows, and a band re-stamp of the UN-offset window would paint
      // the cropped top-left cell corner over the grafted blade — the preview "empty hands" bug.
      if (!frame && !heldMeta) {
        for (const band of bands) {
          const dy = y + band.targetY + (entry.seatOffset ?? 0) + (entry.verticalOffset ?? 0);
          ctx.drawImage(
            src,
            sxBody,
            syBody + band.sourceY,
            LPC_CELL,
            band.height,
            Math.round(x),
            Math.round(dy),
            LPC_CELL,
            band.height,
          );
        }
      }
      continue;
    }
    const sx = col * LPC_CELL;
    const sy = rowTop;
    // Prestige headwear (see ClothingLpcEntry.scale) draws enlarged about its skull-seat row, so
    // the extra height grows up into the frame's transparent headroom instead of down over the
    // face. The clip keeps an oversized layer inside its own frame, never bleeding into the
    // neighbouring atlas cell/direction row.
    const magnify = entry.scale ?? 1;
    const pivot = entry.anchorY ?? CROWN_SEAT_Y;
    const enlarged = magnify !== 1;
    // Non-standard face shapes (e.g. the human `_small` heads) sit their crown a few rows lower;
    // this slides the whole headwear sheet down with it so ears/crowns stay seated on the skull.
    // `verticalOffset` (negative) lifts hats off the brow independently of that seat shift.
    const seat = entry.seatOffset ?? 0;
    const lift = entry.verticalOffset ?? 0;
    if (enlarged) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(Math.round(x), Math.round(y) - LPC_EXTRA_ROWS, LPC_CELL, LPC_FRAME_H + seat);
      ctx.clip();
    }
    for (const band of bands) {
      // Scale pivots on `pivot` inside the source cell; at scale 1 this reduces to the plain
      // `y + targetY` band placement, plus the crown-seat shift.
      const dy =
        (enlarged
          ? y + band.targetY + (band.sourceY - pivot) * magnify + pivot - band.sourceY
          : y + band.targetY) +
        seat +
        lift;
      ctx.drawImage(
        src,
        sx,
        sy + band.sourceY,
        LPC_CELL,
        band.height,
        enlarged ? Math.round(x + (LPC_CELL - LPC_CELL * magnify) / 2) : Math.round(x),
        Math.round(dy),
        enlarged ? LPC_CELL * magnify : LPC_CELL,
        enlarged ? band.height * magnify : band.height,
      );
    }
    if (enlarged) ctx.restore();
  }
  // Trailing z: draw the face art after every layer it sits on top of (nothing was higher).
  flushFace();
}

/**
 * Animation blocks baked into every LPC avatar texture, in order. `walk` stores the pack's whole
 * sheet: column 0 is the only standing pose (see {@link LPC_STAND_COLUMN}), 1-8 are the steps.
 * idle/run/sit are appended so the world can switch states without extra textures. `columns`
 * lists the pack sheet frames stored per direction; `cycle` is the play order over those cells.
 */
const LPC_TEXTURE_BLOCK_INPUT = [
  {
    anim: 'walk' as const,
    columns: [0, 1, 2, 3, 4, 5, 6, 7, 8],
    cycle: [1, 2, 3, 4, 5, 6, 7, 8],
    frameRate: 16,
    repeat: -1,
  },
  { anim: 'idle' as const, columns: [0, 1], cycle: [0, 1], frameRate: 4, repeat: -1 },
  {
    anim: 'run' as const,
    columns: [0, 1, 2, 3, 4, 5, 6, 7],
    cycle: [0, 1, 2, 3, 4, 5, 6, 7],
    frameRate: 12,
    repeat: -1,
  },
  { anim: 'sit' as const, columns: [0, 1, 2], cycle: [0, 1, 2], frameRate: 4, repeat: -1 },
];

export type LpcTextureAnim = LpcAnimName;

/** One atlas block request: the animation, the sheet frames it stores and how they play. */
interface LpcBlockInput {
  anim: LpcAnimName;
  columns: readonly number[];
  cycle: readonly number[];
  frameRate: number;
  repeat: number;
}

export interface LpcTextureBlock {
  anim: LpcTextureAnim;
  /** Pack sheet frames stored per direction. */
  columns: readonly number[];
  /** Play order over the stored cells. */
  cycle: readonly number[];
  frameRate: number;
  repeat: number;
  /** Left edge of the block inside a direction row. */
  x: number;
  /** First texture frame index of the block; each direction adds `stride`. */
  base: number;
  /** Cells stored per direction. */
  stride: number;
}

/** Packs block requests into one atlas plan (x offset per direction row + flat frame base). */
function layoutBlocks(input: readonly LpcBlockInput[], cell = LPC_CELL): LpcTextureBlock[] {
  let x = 0;
  let base = 0;
  return input.map((block) => {
    const stride = block.columns.length;
    const out: LpcTextureBlock = {
      anim: block.anim,
      columns: [...block.columns],
      cycle: [...block.cycle],
      frameRate: block.frameRate,
      repeat: block.repeat,
      x,
      base,
      stride,
    };
    x += stride * cell;
    base += stride * 4;
    return out;
  });
}

export const LPC_TEXTURE_BLOCKS: readonly LpcTextureBlock[] = layoutBlocks(LPC_TEXTURE_BLOCK_INPUT);

/**
 * Combat atlas blocks (Task 28), one atlas cell per frame of every `LPC_COMBAT_ANIMS` animation.
 * Kept in its own on-demand texture because it is ~40 frames of extra art that only a player who
 * actually draws a weapon needs; the always-baked walk/idle/run/sit atlas stays lean.
 */
const LPC_COMBAT_BLOCK_INPUT: readonly LpcBlockInput[] = LPC_COMBAT_ANIMS.map((anim) => {
  const spec = ANIM_LAYOUT[anim];
  const columns = [...spec.order];
  return { anim, columns, cycle: columns, frameRate: spec.frameRate, repeat: spec.repeat };
});

/**
 * Task 61 — combat frames are LARGE enough to hold a full oversized weapon cell (128/192px):
 * the pack authors the blade, hilt and swing arc across the whole cell around the centred 64px
 * body region, so a 64px atlas cell used to slice every blade off at the frame border. Each
 * frame keeps the same centre as the base sprite. The original art extends both
 * above AND below the feet. Symmetric padding keeps the feet fixed across swaps.
 */
export const LPC_COMBAT_FRAME_W = 192;
export const LPC_COMBAT_FRAME_H = LPC_FRAME_H + LPC_COMBAT_FRAME_W - LPC_CELL;

export function lpcCarryFrame(a: Pick<Appearance, 'lpc' | 'sword'>) {
  const w =
    a.lpc?.weapon || (a.lpc?.tool && beltSamples[a.lpc.tool]) || lpcWeaponForSword(a.sword) ? 128 : LPC_CELL;
  return { w, h: LPC_FRAME_H + w - LPC_CELL };
}

export function lpcBodyY(height: number) {
  return (height + LPC_FRAME_H) / 2 - LPC_CELL;
}

export const LPC_COMBAT_BLOCKS: readonly LpcTextureBlock[] = layoutBlocks(
  LPC_COMBAT_BLOCK_INPUT,
  LPC_COMBAT_FRAME_W,
);

/**
 * Task 64 (QA) — the combat atlas used to be ONE 12096×576 canvas (63 cells × 192px side by
 * side). Canvas textures upload to the GPU as a single texture, so on every renderer whose
 * `maxTextureSize` is below 12096 (8192 is a common ceiling) the upload silently fails and the
 * avatar draws a giant black rectangle instead of the stance art. Frame indices are continuous
 * (`layoutBlocks` advances `base` by `stride * 4`), so the atlas is simply WRAPPED onto lines of
 * at most `framesPerRow` frames, each line never wider than the WebGL1 baseline 4096px:
 *
 *   slot = index; col = slot % framesPerRow; row = floor(slot / framesPerRow);
 *   tex.add(slot, 0, col * frame.w, row * frame.h, frame.w, frame.h);
 *
 * `lpcCombatFrameIndex` and every Phaser animation keep their index-based contract unchanged.
 */
export function lpcCombatFramesPerRow(maxTextureSize?: number | null): number {
  const safe = Math.max(1024, Math.min(maxTextureSize ?? 8192, 4096));
  return Math.max(1, Math.floor(safe / LPC_COMBAT_FRAME_W));
}

/** Atlas cells total: every baked block stores `stride` frames per direction (4 directions). */
export const LPC_COMBAT_TOTAL_SLOTS = LPC_COMBAT_BLOCKS.reduce((n, b) => n + b.stride * 4, 0);

/** Default atlas budget (unsafe renderers log once; the bake is parameterised at runtime). */
export const LPC_COMBAT_FRAMES_PER_ROW = lpcCombatFramesPerRow();

export const LPC_COMBAT_TEXTURE_WIDTH = LPC_COMBAT_FRAMES_PER_ROW * LPC_COMBAT_FRAME_W;
export const LPC_COMBAT_TEXTURE_HEIGHT =
  Math.ceil(LPC_COMBAT_TOTAL_SLOTS / LPC_COMBAT_FRAMES_PER_ROW) * LPC_COMBAT_FRAME_H;

/** First combat-atlas frame index of `anim` for a direction (0 when the anim is not baked). */
export function lpcCombatFrameIndex(anim: LpcAnimName, dir: number): number {
  const block = LPC_COMBAT_BLOCKS.find((b) => b.anim === anim);
  return block ? block.base + dir * block.stride : 0;
}

export const LPC_TEXTURE_WIDTH = LPC_TEXTURE_BLOCKS.reduce((w, b) => w + b.stride * LPC_CELL, 0);
export const LPC_TEXTURE_HEIGHT = LPC_FRAME_H * 4;

/** Walk column with both feet together. 1-8 are mid-stride, so they must never be a resting pose. */
export const LPC_STAND_COLUMN = 0;

/**
 * Absolute texture frame index for an animation/direction, for consumers that need a static
 * pose instead of a playing animation (e.g. riders pinning the seated frame).
 */
export function lpcFrameIndex(anim: LpcTextureAnim, dir: number, offset = 0): number {
  const block = LPC_TEXTURE_BLOCKS.find((b) => b.anim === anim) ?? LPC_TEXTURE_BLOCKS[0]!;
  return block.base + dir * block.stride + Math.min(offset, block.stride - 1);
}

/**
 * Squat ("ngồi xổm") frame for the Ctrl toggle: the pack ships no crouch sheet, but the `sit`
 * sheet's {@link WHEELCHAIR_SIT_COLUMN} is the upright pose whose legs fold under the body — the
 * one silhouette in the pack that reads as a squat from every facing. Columns 0/1 kneel on the
 * ground, so pinning to the upright column keeps the posture identical in all four directions.
 */
export function lpcSquatFrameIndex(dir: number): number {
  return lpcFrameIndex('sit', dir, WHEELCHAIR_SIT_COLUMN);
}

/**
 * Task 59 — street-pooping pose: the pack's ground-sit columns sit the character flat on the
 * ground (knees up, body compressed — the exact crouch from the user's reference image), unlike
 * the wheelchair column's upright invisible-chair pose. Columns 0/1 are the two ground poses.
 */
export const STREET_POOP_SIT_COLUMN = 0;

/** Grounded street-squat frame of `dir` for the on-the-spot defecation channel. */
export function lpcStreetSquatFrameIndex(dir: number): number {
  return lpcFrameIndex('sit', dir, STREET_POOP_SIT_COLUMN);
}

/** Grounded power squat: knees spread wide, forearms braced between them (the pack's column 0). */
export const POWER_SQUAT_SIT_COLUMN = 0;
/** Compact ground crouch: knees together hugging the shins (the pack's column 1). */
export const COMPACT_CROUCH_SIT_COLUMN = 1;

/**
 * Task 33 v2 — gendered squats chosen from the pack's own `sit` sheet, so every posture stays a
 * 100% authentic sprite. Male bodies pin the knees-apart power squat (forearms braced between the
 * knees — the "lão luyện" look); female bodies stay compact and modest (knees together, hands
 * folded neatly on the lap — the seated column). `street` (the defecation crouch) drops the
 * female posture from the invisible chair onto the ground while still hugging her knees. Boats,
 * wheelchairs and rowing keep the shared upright helpers — only the deliberate squats branch.
 */
export function lpcGenderSquatFrameIndex(body: LpcBody | undefined, dir: number, street = false): number {
  const column =
    body === 'female' ? (street ? COMPACT_CROUCH_SIT_COLUMN : WHEELCHAIR_SIT_COLUMN) : POWER_SQUAT_SIT_COLUMN;
  return lpcFrameIndex('sit', dir, column);
}

/** In-flight bakes by canvas, so a caller can wait for real pixels instead of guessing a delay. */
const bakes = new WeakMap<object, Promise<void>>();

/** Resolves once `key` holds its art. Synchronous (chibi) and unknown textures resolve at once. */
/** The unfinished paint job of an atlas, or undefined once its pixels are there. */
export function lpcPaintPending(scene: Phaser.Scene, key: string): Promise<void> | undefined {
  return bakes.get(scene.textures.get(key)?.getSourceImage?.());
}

export function whenLpcTexturePainted(scene: Phaser.Scene, key: string): Promise<void> {
  return bakes.get(scene.textures.get(key).getSourceImage()) ?? Promise.resolve();
}

/**
 * Bakes one atlas plan into a Phaser canvas texture: registers every frame cell, creates one
 * `<key>:<anim><dir>` animation per block/direction, then fills the pixels asynchronously (the
 * texture starts blank and refreshes once the pack images resolve).
 */
function bakeLpcTexture(
  scene: Phaser.Scene,
  a: Appearance,
  key: string,
  blocks: readonly LpcTextureBlock[],
  width: number,
  height: number,
  frame: { w: number; h: number } = { w: LPC_CELL, h: LPC_FRAME_H },
  layout?: { framesPerRow?: number },
): void {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const tex = scene.textures.addCanvas(key, canvas)!;
  // Frame origins re-based onto the bake's own frame stride, so wide combat frames and
  // narrow base frames (64×80) share the same block-walking code.
  let origin = 0;
  const origins = new Map<string, number>();
  for (const block of blocks) {
    origins.set(block.anim, origin);
    origin += block.stride * frame.w;
  }
  // Every baked cell: frame indices are continuous (`base` advances by `stride * 4`), so when
  // `layout.framesPerRow` is set the atlas WRAPS onto ≤4096px lines instead of one GPU-hostile
  // canvas-wide row (Task 64 — a 12096px canvas fails `maxTextureSize` and renders solid black).
  const framesPerRow = layout?.framesPerRow ?? 0;
  const cells = new Map<number, { x: number; y: number }>();
  for (const block of blocks) {
    const x0 = origins.get(block.anim)!;
    for (let d = 0; d < 4; d++)
      for (let f = 0; f < block.stride; f++) {
        const index = block.base + d * block.stride + f;
        const cell = framesPerRow
          ? { x: (index % framesPerRow) * frame.w, y: Math.floor(index / framesPerRow) * frame.h }
          : { x: x0 + f * frame.w, y: d * frame.h };
        cells.set(index, cell);
        tex.add(index, 0, cell.x, cell.y, frame.w, frame.h);
      }
  }
  for (const block of blocks)
    for (let d = 0; d < 4; d++) {
      const animKey = `${key}:${block.anim}${d}`;
      if (scene.anims.exists(animKey)) continue;
      scene.anims.create({
        key: animKey,
        frames: block.cycle.map((f) => ({ key, frame: block.base + d * block.stride + f })),
        frameRate: block.frameRate,
        repeat: block.repeat,
      });
    }
  const painted = (async () => {
    try {
      const byId = await loadLpcCatalog();
      // World avatar: wings are drawn by the animated Phaser overlay, not baked into the texture.
      const entries = buildLpcEntries(a, byId, { includeBack: false });
      const faceAcc = bespokeFaceAccessory(a.face);
      const faceSeat = headSeatOffset(chosenHeadCatalogId(a));
      const faceArg = faceAcc && a.face ? { sprite: a.face, z: faceAcc.z, seat: faceSeat } : null;
      const ctx = canvas.getContext('2d')!;
      for (const block of blocks) {
        for (let d = 0; d < 4; d++)
          for (let f = 0; f < block.stride; f++) {
            const cell = cells.get(block.base + d * block.stride + f)!;
            // Body window centred in the frame: narrow frames == the legacy 64×80 geometry, wide
            // combat frames leave the inset that the oversized weapon cells are authored against.
            const frameX = cell.x;
            const frameY = cell.y;
            const ox = frameX + (frame.w - LPC_CELL) / 2;
            const oy = frameY + lpcBodyY(frame.h);
            await drawEntries(
              ctx,
              entries,
              DIR_NAMES[d]!,
              block.columns[f]!,
              ox,
              oy,
              block.anim,
              true,
              faceArg,
              { x: frameX, y: frameY, w: frame.w, h: frame.h },
            );
          }
      }
      // Task 64: a refresh failure used to vanish silently — log and retry once so one transient
      // GPU hiccup can't strand the avatar black/blank with zero diagnostics.
      try {
        tex.refresh();
      } catch (refreshError) {
        console.error(
          `[lpc-avatar] texture refresh failed for "${key}" (${width}x${height}) — retrying once`,
          refreshError,
        );
        tex.refresh();
      }
    } catch (bakeError) {
      // Task 64: silently swallowing a bake failure left the avatar blank/black with zero
      // diagnostics. Log loudly; the texture stays blank and the next appearance change retries.
      console.error(
        `[lpc-avatar] bake failed for "${key}" (${width}x${height}) — texture stays blank`,
        bakeError,
      );
    }
  })();
  bakes.set(canvas, painted);
  void painted.then(() => bakes.delete(canvas));
}

/**
 * Creates (once) a layered LPC texture with walk, idle, run and sit blocks and registers one
 * `<key>:<anim><dir>` animation per block and direction. Frames are filled in asynchronously;
 * the texture starts blank and refreshes once the pack images resolve.
 */
export function ensureLpcAvatarTexture(scene: Phaser.Scene, a: Appearance, key: string): string {
  if (scene.textures.exists(key)) return key;
  const frame = lpcCarryFrame(a);
  bakeLpcTexture(
    scene,
    a,
    key,
    LPC_TEXTURE_BLOCKS,
    (LPC_TEXTURE_WIDTH / LPC_CELL) * frame.w,
    frame.h * 4,
    frame,
  );
  return key;
}

/**
 * Task 52 — a walk/idle/run/sit twin of the base atlas with every held weapon and tool stripped
 * (`weapon`/`tool` = null). Identical block layout, so every frame index and animation name stays
 * valid. States that must present zero weapons (fishing, boating, toilet sitting, driving) swap
 * the sprite onto this atlas instead of re-baking per state, and swap straight back on exit.
 */
export function ensureLpcWeaponlessTexture(scene: Phaser.Scene, a: Appearance, key: string): string {
  if (scene.textures.exists(key)) return key;
  const lpc = a.lpc ? { ...a.lpc, weapon: null, tool: null, shield: null } : a.lpc;
  bakeLpcTexture(
    scene,
    { ...a, lpc, sword: null },
    key,
    LPC_TEXTURE_BLOCKS,
    LPC_TEXTURE_WIDTH,
    LPC_TEXTURE_HEIGHT,
  );
  return key;
}

/**
 * Creates (once) the on-demand combat atlas for one appearance: `combat_idle`, `slash`,
 * `backslash`, `thrust`, `spellcast` and `shoot`, keyed `<key>:<anim><dir>` exactly like the base
 * atlas. Built lazily so only a player who draws a weapon pays for the extra frames (Task 28).
 */
export function ensureLpcCombatTexture(scene: Phaser.Scene, a: Appearance, key: string): string {
  if (scene.textures.exists(key)) return key;
  const renderer = scene.game.renderer as {
    maxTextureSize?: number;
    getMaxTextureSize?: () => number;
  } | null;
  const maxTextureSize = renderer
    ? (renderer.getMaxTextureSize?.() ?? renderer.maxTextureSize ?? null)
    : null;
  const framesPerRow = lpcCombatFramesPerRow(maxTextureSize);
  const width = framesPerRow * LPC_COMBAT_FRAME_W;
  const height = Math.ceil(LPC_COMBAT_TOTAL_SLOTS / framesPerRow) * LPC_COMBAT_FRAME_H;
  console.info(
    `[lpc-combat] renderer.maxTextureSize=${maxTextureSize ?? 'unknown (canvas fallback)'} — combat atlas ${width}x${height} (${LPC_COMBAT_TOTAL_SLOTS} frames, ${framesPerRow}/row)`,
  );
  bakeLpcTexture(
    scene,
    a,
    key,
    LPC_COMBAT_BLOCKS,
    width,
    height,
    { w: LPC_COMBAT_FRAME_W, h: LPC_COMBAT_FRAME_H },
    { framesPerRow },
  );
  return key;
}

// Gameplay adds a tucked ready pose, a small nibble, continued effort while
// playing the fish, and a final recovery. Never play the two empty sheet cells.
export const fishingClips = {
  ...LPC_FISHING_ROD_ANIM.phases,
  ready: { from: 2, to: 2, frameRate: 1, repeat: 0 },
  nibble: { from: 8, to: 9, frameRate: 7, repeat: 0 },
  fight: { from: 9, to: 11, frameRate: 6, repeat: -1 },
  land: { from: 10, to: 12, frameRate: 6, repeat: 0 },
};
export type FishingClip = keyof typeof fishingClips;

const paintedFishing = new WeakSet<object>();
export function fishingTextureReady(scene: Phaser.Scene, key: string) {
  return scene.textures.exists(key) && paintedFishing.has(scene.textures.get(key));
}

// Last coloured pixel at the end of each curve (not the bounding box:
// on the return stroke the tip is behind the hand). Offset from cell centre.
const rodEnds: readonly (readonly [number, number][])[] = [
  [
    [20, -31],
    [-25, -26],
    [-10, -27],
    [44, -25],
    [44, -18],
    [44, -19],
    [44, -19],
    [44, -24],
    [41, -28],
    [-2, -35],
    [-5, -33],
  ],
  [
    [-47, -8],
    [54, -3],
    [10, 0],
    [-63, -7],
    [-61, 3],
    [-61, 3],
    [-61, 3],
    [-61, 5],
    [-62, 6],
    [-50, -2],
    [-20, -18],
  ],
  [
    [4, -35],
    [-34, -25],
    [-22, -20],
    [29, 4],
    [28, 6],
    [28, 5],
    [28, 5],
    [28, 6],
    [21, 1],
    [18, -7],
    [4, -22],
  ],
  [
    [46, -8],
    [-55, -3],
    [-11, 0],
    [62, -7],
    [60, 3],
    [60, 3],
    [60, 3],
    [60, 5],
    [61, 6],
    [49, -2],
    [19, -18],
  ],
];
const seatDrop = (row: number) => [8, 1, 4, 1][row]!;
export function fishingTipOffset(frame: number) {
  const row = Math.floor(frame / 13);
  const tip = rodEnds[row]?.[(frame % 13) - 2];
  return tip ? { x: tip[0], y: tip[1] + seatDrop(row) + 8 } : null;
}

/** One plane of the pack's fishing rod in the colours of the equipped rod. */
function rodInHand(plane: HTMLImageElement, rodId: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = plane.width;
  canvas.height = plane.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(plane, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  dyeHeldRod(pixels.data, canvas.width, LPC_FISHING_ROD_ANIM.frameSize, rodId);
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}

export async function paintFishingAtlas(
  ctx: CanvasRenderingContext2D,
  a: Appearance,
  byId: Map<string, CatalogItem>,
  itemId = LPC_FISHING_ROD_ANIM.itemId,
  slim = true,
) {
  const spec = LPC_FISHING_ROD_ANIM;
  const rod = byId.get(itemId);
  const body = a.lpc?.body ?? 'male';
  const bg = rod?.paths[body],
    fg = rod?.paths2?.[body];
  if (!bg || !fg) throw Error('Missing fishing planes: ' + itemId);
  const [back, front] = (await Promise.all([bg, fg].map((p) => loadImage('/lpc-pack/' + p + '.png')))).map(
    (plane) => (a.rod ? rodInHand(plane, normalizeRodId(a.rod)) : plane),
  );
  const entries = buildLpcEntries(a, byId, { includeBack: false }).filter((e) => !e.held);
  const face = bespokeFaceAccessory(a.face);
  const accessory =
    face && a.face ? { sprite: a.face, z: face.z, seat: headSeatOffset(chosenHeadCatalogId(a)) } : null;
  const cell = spec.frameSize;
  const scratch = document.createElement('canvas');
  scratch.width = cell;
  scratch.height = cell;
  const pose = scratch.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  // Keep the seat fixed. Join at the belt, above the knees, using the same
  // cropped outfit for every frame. The hands and both planes translate together.
  for (let d = 0; d < 4; d++) {
    const row = lpcFishingRow(d),
      dir = DIR_NAMES[d]!;
    const drop = seatDrop(row);
    const top = slim ? 40 : 32;
    const belt = top + 46 + drop;
    const seat = document.createElement('canvas');
    seat.width = cell;
    seat.height = cell;
    await drawEntries(
      seat.getContext('2d')!,
      entries,
      dir,
      row % 2 ? WHEELCHAIR_SIT_COLUMN : 0,
      32,
      top,
      'sit',
      false,
      accessory,
    );
    for (let f = 2; f < spec.frameCount; f++) {
      const x = f * cell,
        y = row * cell;
      pose.clearRect(0, 0, cell, cell);
      await drawEntries(
        pose,
        entries,
        dir,
        spec.bodyFrames[f]!,
        32,
        top + drop,
        spec.bodyAnim,
        false,
        accessory,
      );
      ctx.drawImage(back!, x, y, cell, cell, x, y + top - 32 + drop, cell, cell);
      ctx.drawImage(pose.canvas, 0, 0, cell, belt, x, y, cell, belt);
      ctx.drawImage(seat, 0, belt, cell, cell - belt, x, y + belt, cell, cell - belt);
      ctx.drawImage(front!, x, y, cell, cell, x, y + top - 32 + drop, cell, cell);
    }
  }
}

export function ensureLpcFishingTexture(
  scene: Phaser.Scene,
  a: Appearance,
  key: string,
  options: { itemId?: string; slim?: boolean } = {},
): string {
  if (scene.textures.exists(key)) return key;
  const spec = LPC_FISHING_ROD_ANIM;
  const itemId = options.itemId ?? spec.itemId;
  const slim = options.slim ?? true;
  const cell = spec.frameSize;
  const dirs = spec.directions.length;
  // The custom sheet's rows are in the pack's north/west/south/east order, while the game indexes
  // directions down(0)/left(1)/right(2)/up(3). Map each game direction to the pack row that holds
  // its art, so a rod plane row and the character row share one atlas cell row.
  const canvas = document.createElement('canvas');
  canvas.width = cell * spec.frameCount;
  canvas.height = cell * dirs;
  const tex = scene.textures.addCanvas(key, canvas)!;
  for (let d = 0; d < dirs; d++) {
    const row = lpcFishingRow(d);
    for (let f = 0; f < spec.frameCount; f++)
      tex.add(row * spec.frameCount + f, 0, f * cell, row * cell, cell, cell);
  }
  for (let d = 0; d < dirs; d++) {
    const row = lpcFishingRow(d);
    for (const [phase, p] of Object.entries(fishingClips)) {
      const animKey = `${key}:${phase}${d}`;
      if (scene.anims.exists(animKey)) continue;
      const frames: number[] = [];
      for (let f = p.from; f <= p.to; f++) frames.push(row * spec.frameCount + f);
      scene.anims.create({
        key: animKey,
        frames: frames.map((f) => ({ key, frame: f })),
        frameRate: p.frameRate,
        repeat: p.repeat,
      });
    }
  }
  void (async () => {
    try {
      const byId = await loadLpcCatalog();
      await paintFishingAtlas(canvas.getContext('2d')!, a, byId, itemId, slim);
      tex.refresh();
      paintedFishing.add(tex);
    } catch (error) {
      console.warn('[lpc-fishing] using fallback pose', error);
    }
  })();
  return key;
}

/**
 * Pack row (0..3) that stores `dir` (game down/left/right/up) on the 128px fishing atlas: rows run
 * north → west → south → east, directions are down/left/right/up.
 */
export function lpcFishingRow(dir: number): number {
  return [2, 1, 3, 0][dir] ?? 2;
}

/**
 * Task 56 — the pack's `emote` sheet column that holds the authentic V-shaped raised-arms pose
 * (both arms angled up and out from the shoulders, hands open above the head — the exact trophy
 * stance from the user's reference screenshot).
 */
export const LPC_TROPHY_EMOTE_COLUMN = 2;

/**
 * Bakes the authentic LPC trophy pose (Task 56): every look layer is drawn from the pack's `emote`
 * V-raise column, one 64×80 frame per direction. Layers whose items don't ship an `emote` sheet
 * fall back to the closest standing pose via `sheetSpecFor`, exactly like the world bake. The
 * result is a static 4-frame texture (`<texKey>#h`, frame = direction) the avatar holds while a
 * trophy fish is raised overhead — replacing the old procedural stick arms.
 */
export function ensureLpcTrophyTexture(scene: Phaser.Scene, a: Appearance, key: string): string {
  if (scene.textures.exists(key)) return key;
  const canvas = document.createElement('canvas');
  canvas.width = LPC_CELL;
  canvas.height = LPC_FRAME_H * 4;
  const tex = scene.textures.addCanvas(key, canvas)!;
  for (let d = 0; d < 4; d++) tex.add(d, 0, 0, d * LPC_FRAME_H, LPC_CELL, LPC_FRAME_H);
  void (async () => {
    try {
      const byId = await loadLpcCatalog();
      const entries = buildLpcEntries(a, byId, { includeBack: false });
      const faceAcc = bespokeFaceAccessory(a.face);
      const faceSeat = headSeatOffset(chosenHeadCatalogId(a));
      const faceArg = faceAcc && a.face ? { sprite: a.face, z: faceAcc.z, seat: faceSeat } : null;
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      const column = Math.min(LPC_TROPHY_EMOTE_COLUMN, ANIM_LAYOUT.emote.frameCount - 1);
      for (let d = 0; d < 4; d++) {
        await drawEntries(ctx, entries, DIR_NAMES[d]!, column, 0, d * LPC_FRAME_H, 'emote', true, faceArg);
      }
      tex.refresh();
    } catch {
      /* keep the blank texture; trophy art is optional */
    }
  })();
  return key;
}

/**
 * Safety crop box per layer type (in the 64px source cell). This is only the *fallback* frame for a
 * card whose art cannot be measured (see `cellBounds`); the normal path frames the item exactly.
 *
 * Each box is the union of the south walk frame for every packed layer that can land on it, back
 * plane included, padded by a pixel. A box smaller than that union silently slices art off the card,
 * which is why they are not simply shrunk: the pack's hats span y0-48 and its capes y12-62 *between
 * them*, so one static box per type has to stay that tall even though the typical hat is only ~25px.
 *
 * Keyed by catalog `type` first (tighter than the wardrobe slot) and by the render slot after.
 */
export const THUMB_CROP: Record<string, { x: number; y: number; w: number; h: number }> = {
  head: { x: 16, y: 7, w: 31, h: 39 },
  hair: { x: 11, y: 3, w: 41, h: 55 },
  hat: { x: 10, y: 0, w: 42, h: 49 },
  headwear: { x: 14, y: 11, w: 35, h: 23 },
  face: { x: 18, y: 21, w: 27, h: 34 },
  top: { x: 14, y: 11, w: 37, h: 52 },
  pants: { x: 19, y: 42, w: 25, h: 21 },
  shoes: { x: 19, y: 48, w: 25, h: 16 },
};

/** Side of the square tile a card frame is magnified into. Constant so every card's thumbnail keeps
 * the same intrinsic size whatever the item measures — the tight frame does the filling, not the tile. */
const THUMB_BLOB = LPC_CELL * 2;
/** Task 68 — plane-safe thumbnail workspace: body window (64px) centred, any plane cell fits. */
const THUMB_WORK = 192;
const THUMB_MID = (THUMB_WORK - LPC_CELL) / 2;

/** Largest integer magnification. A card crops to the item, so a 25px hat only needs 5x; the cap is
 * for the handful of 2-5px trinkets (a stud ring, a single-eye sprite, a rune), where it decides how
 * big an art pixel may get. At 12x one source pixel is ~12 device px on a 128px tile: blocky, but a
 * pixel-art block is a clean square and far more legible than a speck. */
const THUMB_MAX_FIT = 12;

/** Crop rectangle in 64px source-cell space. */
export interface ThumbFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Tight alpha bounds of the whole scratch canvas, or `null` when it holds nothing to show. The size
 * comes from the canvas itself: the workspace grew from 64 to 192px for oversized weapons while this
 * kept measuring a 64px corner, which left nearly every wardrobe card blank. One
 * read-back of the scratch canvas — the same class of read as the dye pass, and it runs once per
 * item because the finished tile is memoised. Measuring the art is what lets a card drop the union
 * box (a plain hat wasted two thirds of its tile) without ever clipping a single pixel.
 */
function cellBounds(ctx: CanvasRenderingContext2D): ThumbFrame | null {
  try {
    const { width, height } = ctx.canvas;
    const { data } = ctx.getImageData(0, 0, width, height);
    let x0 = width;
    let y0 = height;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if ((data[(y * width + x) * 4 + 3] ?? 0) <= 16) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  } catch {
    // Tainted or stubbed canvas: fall back to the static box.
    return null;
  }
}

/** Grow a frame by `pad` pixels on every side, clamped to a `size`px square canvas. */
export function padFrame(frame: ThumbFrame, pad = 1, size = LPC_CELL): ThumbFrame {
  const x = Math.max(0, frame.x - pad);
  const y = Math.max(0, frame.y - pad);
  return {
    x,
    y,
    w: Math.min(size - x, frame.x + frame.w + pad - x),
    h: Math.min(size - y, frame.y + frame.h + pad - y),
  };
}

/**
 * Integer magnification for one card frame: the largest whole-pixel upscale that still fits the tile.
 * Nearest-neighbour is on, so a whole-number factor is what keeps the magnified art crisp; the tile
 * is a fixed size, so this factor is the only knob that decides how much of it the item covers.
 */
export function frameFit(frame: { w: number; h: number }): number {
  const longest = Math.max(frame.w, frame.h);
  return Math.min(THUMB_MAX_FIT, Math.max(1, Math.floor(THUMB_BLOB / longest)));
}

/**
 * Hard cap on the memoised thumbnails so a long session cannot grow without bound. Sized to hold a
 * full expanded catalogue (~650 items) across both bodies without evicting keys still on screen —
 * a smaller cap made an item that scrolled away re-render on the way back.
 */
const THUMB_CACHE_MAX = 2048;
/** Cap for the (16 KB each) dyed-cell canvases; they are cheap to recompute, so keep them tighter. */
const TINT_CELL_CACHE_MAX = 512;
/** Simultaneous thumbnail renders. Enough to fill a frame's cards without one long main-thread task. */
const THUMB_CONCURRENCY = 4;
/** Finished thumbnails, keyed by the full render identity (see `lpcItemThumb`). */
const thumbCache = new Map<string, string>();
/** Renders already queued or running, so duplicate mounts share one job instead of racing. */
const thumbInflight = new Map<string, Promise<string>>();
/** Cell-sized dye results, keyed by sheet + colour. */
const tintedCellCache = new Map<string, HTMLCanvasElement>();
let thumbsActive = 0;
const thumbWaiters: Array<() => void> = [];

/** Take one of the {@link THUMB_CONCURRENCY} render slots, waiting for a free one when saturated. */
function acquireThumbSlot(): Promise<void> {
  if (thumbsActive < THUMB_CONCURRENCY) {
    thumbsActive++;
    return Promise.resolve();
  }
  return new Promise((resolve) => thumbWaiters.push(resolve));
}

/** Free a render slot, handing it straight to the next waiter so the queue never stalls. */
function releaseThumbSlot(): void {
  const next = thumbWaiters.shift();
  if (next) {
    // The slot transfers to the waiter, so `thumbsActive` stays put.
    next();
    return;
  }
  thumbsActive--;
}

/**
 * Yield to the browser's paint step. `await` on a resolved promise only drains microtasks, so
 * without a real frame boundary a whole 60-card grid would still run as one long task and freeze
 * the main thread. Falls back to a macrotask where rAF is unavailable (SSR/tests).
 */
function nextThumbFrame(): Promise<void> {
  if (typeof requestAnimationFrame === 'function') {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Evict the oldest entry once a memo map is full (FIFO; Map preserves insertion order). */
function capCache<K, V>(cache: Map<K, V>, max = THUMB_CACHE_MAX, onEvict?: (value: V) => void): void {
  if (cache.size < max) return;
  const oldest = cache.keys().next().value;
  if (oldest === undefined) return;
  const value = cache.get(oldest);
  cache.delete(oldest);
  if (value !== undefined && onEvict) onEvict(value);
}

/** Blob URLs pin browser memory until revoked, so an evicted card must release its own. */
function releaseThumbUrl(url: string): void {
  if (url.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url);
  }
}

/**
 * Encode a finished card into something an `<img src>` can show. `toBlob` defers the PNG encode to
 * a background thread and yields a compact object URL; `toDataURL` instead base64-encodes the whole
 * PNG on the main thread (measured at 2.4s of a 6s cold sweep of 1315 cards, with single calls up to
 * 68ms — the last remaining long task). Falls back to a data URL where `toBlob` is unavailable.
 */
function canvasToUrl(canvas: HTMLCanvasElement): Promise<string> {
  const canBlob =
    typeof canvas.toBlob === 'function' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function';
  if (!canBlob) return Promise.resolve(canvas.toDataURL());
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob ? URL.createObjectURL(blob) : canvas.toDataURL()), 'image/png');
  });
}

/**
 * One 64×64 dyed source cell, memoised per sheet + colour. Uses the exact `tinted()` maths so a card
 * never disagrees with the worn avatar, but reads back a single cell instead of the whole 576×256
 * sheet (~36x fewer pixels). Only layers with no pre-rendered colour variant reach this path.
 */
function tintedCell(
  image: HTMLImageElement,
  tint: string,
  sx = 0,
  sy = 2 * LPC_CELL,
  /** Task 68 — cell size to tint (the full plane cell for oversized weapon thumbnails). */
  cell = LPC_CELL,
  mode: DyeMode = 'cloth',
): HTMLCanvasElement {
  const key = `${image.src}|${tint}|${sx}|${sy}|${cell}|${mode}`;
  const hit = tintedCellCache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = cell;
  canvas.height = cell;
  // `willReadFrequently` keeps this scratch canvas in CPU memory, so the `getImageData` below is a
  // memcpy instead of a GPU pipeline stall (a 64x64 read-back was measuring up to 40ms per call and
  // was the last main-thread hitch when a whole wardrobe tab dyed its first batch). The canvas is
  // only a few KB, so software rasterising it costs nothing.
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(image, sx, sy, cell, cell, 0, 0, cell, cell);
  const data = ctx.getImageData(0, 0, cell, cell);
  dyePixels(data.data, tint, mode);
  ctx.putImageData(data, 0, 0);
  capCache(tintedCellCache, TINT_CELL_CACHE_MAX);
  tintedCellCache.set(key, canvas);
  return canvas;
}

/**
 * Fast square thumbnail used by the visual pickers. By default (isolated) it renders ONLY the
 * item layer on transparency — LPC sprites are self-complete shapes, so shirts, pants, hats and
 * hair all read fine without a mannequin, and face accessories are shown alone as well. Pass
 * { isolated: false } for the old full-mannequin render.
 *
 * Throttled: at most {@link THUMB_CONCURRENCY} renders run at once and each batch starts on a fresh
 * frame, so a 60-card grid fills in progressively instead of blocking the main thread. Results are
 * memoised by the full render identity, and in-flight duplicates share a single job.
 */
export async function lpcItemThumb(
  item: CatalogItem,
  slot: string,
  look: LpcLook,
  skin: number,
  hairColor: number,
  clothTint: string,
  options: { isolated?: boolean; variant?: string } = {},
): Promise<string> {
  const isolated = options.isolated ?? true;
  const key = `${item.id}|${slot}|${look.body}|${look.head === HERO_HEAD_ID ? 'hero' : ''}|${skin}|${hairColor}|${clothTint}|${options.variant ?? ''}|${isolated ? 'iso' : 'mannequin'}`;
  const cached = thumbCache.get(key);
  if (cached !== undefined) return cached;
  const running = thumbInflight.get(key);
  if (running) return running;
  // `finally` clears the in-flight entry even when the render throws, so a later mount can retry.
  const tracked = renderThumb(item, slot, look, skin, hairColor, clothTint, options, key, isolated).finally(
    () => thumbInflight.delete(key),
  );
  thumbInflight.set(key, tracked);
  return tracked;
}

/**
 * Back-worn pack layers (backpacks, jetpack fins) are strapped behind the avatar: their south walk
 * frame is empty because the body covers them, so a card built from that row comes out blank.
 */
export function backWornOnSheet(item: {
  paths: Record<string, string>;
  paths2?: Record<string, string> | null;
}): boolean {
  return !item.paths2 && Object.values(item.paths ?? {}).some((path) => path.startsWith('backpack/'));
}

/**
 * Cropped frame for an isolated card. Helmet crests and plumage are `type: accessory` and are drawn
 * on the hat layer even though the shop files them under the face tab, so a face box would slice
 * them off; everything else falls back to its wardrobe slot.
 */
export function thumbCropFor(
  item: { type: string },
  slot: string,
): { x: number; y: number; w: number; h: number } | undefined {
  return THUMB_CROP[item.type === 'accessory' ? 'hat' : item.type] ?? THUMB_CROP[slot];
}

/**
 * Body attempts for one card layer, in order. Plenty of packed layers were authored for a single
 * body type — skirts, corsets and robes are `female`, child clothes are `child`, wide pants are
 * `muscular` — yet the shop lists them for everyone, so the renderer walks this list until a sheet
 * resolves instead of dropping a blank card.
 *
 * Each attempt lists the base paths to try: the `paths2` back plane first when `withBackPlane` is
 * set, because a tail, a wing or a basket backpack has no pixels in its front sheet for the
 * south-facing frame. Only the item being shown is composed that way; context layers (body,
 * underwear, head) never expose their behind-the-body half on a card.
 */
export function thumbLayerPlans(
  item: {
    id: string;
    layers?: CatalogItem['layers'];
    z: number;
    z2?: number | null;
    paths: Record<string, string>;
    paths2?: Record<string, string> | null;
  },
  body: string,
  headToken: string,
  withBackPlane: boolean,
): string[][] {
  return [body, 'female', 'male', 'teen', 'child', 'muscular'].map((candidate) => {
    if (withBackPlane && item.layers?.length) {
      const layers = item.layers.filter((l) => l.paths[candidate]);
      const animation = layers.find((l) => !l.animation || l.animation === 'walk_128') ?? layers[0];
      return layers
        .filter((l) => l.animation === animation?.animation)
        .sort((a, b) => a.zPos - b.zPos)
        .map((l) => l.paths[candidate]!.replace('${head}', headToken));
    }
    const planes: { base: string; z: number }[] = [];
    const back = withBackPlane ? item.paths2?.[candidate] : undefined;
    const front = resolveLayerBase(item, candidate, headToken);
    if (back) planes.push({ base: back, z: item.z2 ?? item.z });
    if (front) planes.push({ base: front, z: item.z });
    // Task 50 — stack the planes by their pack z, not "paths2 first": a tail/wing keeps its
    // behind-body half under the front sheet (z2 < z), while a hoe/shovel packs its behind-body
    // half on `paths` (z 9) and the complete foreground tool on `paths2` (z 150).
    return planes
      .filter((plane) => !plane.base.includes('${head}'))
      .sort((p, q) => p.z - q.z)
      .map((plane) => plane.base);
  });
}

async function renderThumb(
  item: CatalogItem,
  slot: string,
  look: LpcLook,
  skin: number,
  hairColor: number,
  clothTint: string,
  options: { isolated?: boolean; variant?: string },
  key: string,
  isolated: boolean,
): Promise<string> {
  const byId = await loadLpcCatalog();
  await acquireThumbSlot();
  let out!: HTMLCanvasElement;
  try {
    // Let the browser paint the placeholder cards before this batch touches the canvas.
    await nextThumbFrame();
    const skinHex = SKIN_TONES[skin] ?? SKIN_TONES[1];
    const hairHex = HAIR_COLORS[hairColor] ?? HAIR_COLORS[1];
    const itemTint =
      item.material === 'hair'
        ? // Facial hair and eyebrows are hair: they track the player's hair dye.
          hairHex
        : item.matchBodyColor || item.material === 'body'
          ? // Body-coloured face art (blush, nose, wrinkles) must NOT be tinted to the skin or it
            // vanishes into the cheeks; use the shop item's identity colour instead.
            slot === 'face' || slot === 'faceDetail'
            ? clothTint || skinHex
            : skinHex
          : item.group === 'hair'
            ? hairHex
            : item.material
              ? clothTint
              : '';
    const context: { id: string | null | undefined; tint?: string }[] = isolated
      ? // Face accessories (glasses, mask, blush, eyepatch…) are shown alone on transparency — no
        // bare mannequin head behind them. Only the head/free face shape keeps its body context.
        slot === 'head'
        ? [{ id: look.head, tint: skinHex }]
        : []
      : [
          { id: 'body/body', tint: skinHex },
          // The mannequin wears the pack underlayer, so "no item" shows underwear, not bare skin.
          { id: UNDERWEAR_PANTS },
        ];
    if (!isolated) {
      if (look.body === 'female') context.push({ id: UNDERWEAR_TANKTOP });
      if (['head', 'hair', 'hat', 'face', 'faceDetail', 'beard'].includes(slot))
        context.push({ id: look.head, tint: skinHex });
      if (['hair', 'hat', 'beard'].includes(slot)) context.push({ id: look.hair, tint: hairHex });
    }
    // A combinable wing card previews the fused set — the frame plus its dots/edge or transparent
    // membrane companions — so the thumbnail shows the majestic multi-layer wing instead of a bare
    // frame. Non-wing items stay a single layer.
    const wingIds = combinableWingSheets(item.id);
    const shownIds = wingIds.length ? wingIds : [item.id];
    const layers = (
      [...context, ...shownIds.map((id) => ({ id, tint: itemTint, variant: options.variant }))] as {
        id: string | null | undefined;
        tint?: string;
        variant?: string;
      }[]
    )
      .map((c) => ({
        item: byId.get(c.id ?? ''),
        tint: c.tint,
        variant: c.variant ?? (c.id === UNDERWEAR_TANKTOP ? UNDERWEAR_TANKTOP_VARIANT : undefined),
        z:
          c.id === UNDERWEAR_PANTS
            ? UNDERWEAR_PANTS_Z
            : c.id === UNDERWEAR_TANKTOP
              ? UNDERWEAR_TANKTOP_Z
              : undefined,
      }))
      .filter((c) => c.item != null)
      .map((c) => ({
        item: c.item as CatalogItem,
        tint: c.tint,
        variant: c.variant,
        z: c.z,
      }))
      .sort((a, b) => (a.z ?? a.item.z) - (b.z ?? b.item.z));
    // Task 68 — a 64px workspace used to CLIP every oversized weapon plane at its 64px body
    // window: the cane/staff/spear shafts snapped into two disconnected chunks (the art outside
    // the window was cropped, and multi-plane items whose sheets use different grid sizes lost a
    // whole mid-piece). Composite on a plane-sized workspace instead — every plane draws its FULL
    // cell with the 64px body window centred at (THUMB_MID, THUMB_MID), pieces can never decohere,
    // and the fitted frame below still crops exactly to the art.
    const canvas = document.createElement('canvas');
    canvas.width = THUMB_WORK;
    canvas.height = THUMB_WORK;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.translate(THUMB_MID, THUMB_MID);
    ctx.imageSmoothingEnabled = false;
    // Card art always shows a face expression, so fall back to the body's human face folder when
    // the player is wearing a costume head (which has no expression sheet of its own).
    const headToken = FACE_HEAD_TOKEN[look.head] ?? (look.body === 'female' ? 'female' : 'male');
    // Pack layers normally live at `<base><sheet>/<variant>.png`; a handful (the wheelchair) keep
    // the sheet directly under the base, so try that filename too before dropping the layer.
    // Held gear can keep its art on a non-walk sheet (bows on `shoot`, wands on `slash`), so the
    // card walks every standard sheet the item declares, and variant sheets use underscores even
    // when the catalog spells a colour with spaces ("brown striped" → `brown_striped.png`).
    const STANDARD_STEMS = ['walk', 'idle', 'shoot', 'slash', 'thrust', 'spellcast', 'hurt', 'run', 'sit'];
    const variantFile = (name: string) => name.replace(/\s+/g, '_');
    const urlsFor = (base: string, variant: string | null, animations: string[]) => {
      const stems = [
        ...new Set([...STANDARD_STEMS.filter((stem) => animations.includes(stem)), ...STANDARD_STEMS]),
      ];
      if (variant) {
        const file = variantFile(variant);
        return [
          ...new Set([
            ...stems.map((stem) => `/lpc-pack/${base}${stem}/${file}.png`),
            `/lpc-pack/${base}${file}.png`,
          ]),
        ];
      }
      return [...new Set([...stems.map((stem) => `/lpc-pack/${base}${stem}.png`), `/lpc-pack/${base}.png`])];
    };
    const loadFirst = async (candidates: string[]): Promise<HTMLImageElement | null> => {
      for (const candidate of candidates) {
        try {
          const image = await loadImage(candidate);
          // Decode off the main thread before the blit: a 576x256 pack sheet decoded lazily inside
          // `drawImage` blocks the frame, and a grid of those makes first paint jank.
          await image.decode().catch(() => undefined);
          return image;
        } catch {
          // Try the next candidate URL.
        }
      }
      return null;
    };
    for (const { item: it, tint, variant: forced } of layers) {
      const variant = forced ?? lpcVariantFor(it, tint || undefined);
      const plans = thumbLayerPlans(
        it,
        look.body,
        headToken,
        isolated && (it.id === item.id || wingIds.includes(it.id)),
      );
      // Task 50 — every tool card composites the pack's own plane sheets at the fullest frame
      // (the complete-tool pose): hand tools split their silhouette across bg/fg planes and hide
      // the grip-gap behind the avatar's hand, so the fullest frame is the one that reads as an
      // intact tool instead of a severed handle with a floating wooden chip.
      // The hammer is the exception: its swing frames are fragments, its `walk` sheet is whole.
      if (it.id.startsWith('tools/') && it.group === 'tools' && it.id !== 'tools/tool_hammer') {
        const cell = await toolPlaneIconCell(it, look.body);
        const order = toolPlaneStems(it, look.body);
        if (cell && order.length > 1) {
          for (const stem of order) {
            const image = await loadImage(toolPlaneUrl(stem)).catch(() => null);
            if (!image || toolPlaneCellForImage(image) !== cell.cell) continue;
            const { cell: size } = cell;
            const at = -(size - LPC_CELL) / 2; // centred on the body cell, like every other plane
            ctx.drawImage(image, cell.col * size, cell.row * size, size, size, at, at, size, size);
          }
          continue;
        }
        // Single-plane tools (none shipped, but stay robust): fall through to the standard path.
      }
      let loaded: HTMLImageElement[] = [];
      for (const bases of plans) {
        const batch: HTMLImageElement[] = [];
        for (const base of bases) {
          const image = await loadFirst(urlsFor(base, variant, it.animations));
          if (image) batch.push(image);
        }
        if (batch.length) {
          loaded = batch;
          break;
        }
      }
      // Source direction row: 2 is south (facing the camera). A backpack strapped to the back has no
      // pixels there, so read row 0 (north) instead — the same frame the world draws when the avatar
      // walks away from the camera, and the only one where the pack is visible in full.
      const row = isolated && backWornOnSheet(it) ? 0 : 2;
      // Back layer first, so the front sheet keeps painting over it (paths2 z sits under paths z).
      // Task 54 — oversized weapon sheets carry the 64px body centred in each larger cell, so the
      // south frame is read at the centred body region instead of the middle of the atlas (which
      // is what severed the handles on katana/scimitar/greatsword cards).
      for (const image of loaded) {
        const layout = sheetFrameLayout(image.width, image.height, ANIM_LAYOUT.walk);
        // The plane's body window lives at (inset, inset) inside its own cell. Blit the WHOLE cell so
        // the pieces outside the window (blades, shafts, bow limbs) survive: after the translate
        // above, every plane's body window lands at (0, 0)..(64, 64), like the world bake.
        const { cell, inset } = layout;
        const rowTop = row * cell;
        if (tint && !it.variants.length)
          ctx.drawImage(tintedCell(image, tint, 0, rowTop, cell, dyeModeFor(it, look.head)), -inset, -inset);
        else ctx.drawImage(image, 0, rowTop, cell, cell, -inset, -inset, cell, cell);
      }
    }
    // Isolated thumbnails contain only the item layer, which usually occupies a small region of the
    // 64x64 cell (a typical hat is ~25x16 px). Frame that region exactly and magnify it, so the art
    // fills the card instead of shrinking to a speck inside `object-fit: contain`. The static
    // `THUMB_CROP` box is the fallback for a cell that cannot be measured; helmet crests and plumage
    // are `type: accessory` on the hat layer even though the shop files them under the face tab.
    const art = isolated ? cellBounds(ctx) : null;
    // The static boxes are authored in body-cell space; the workspace centres that cell.
    const box = thumbCropFor(item, slot);
    const fallback = box && { ...box, x: box.x + THUMB_MID, y: box.y + THUMB_MID };
    const frame = isolated
      ? art
        ? padFrame(art, 1, THUMB_WORK)
        : fallback
      : { x: THUMB_MID, y: THUMB_MID, w: LPC_CELL, h: LPC_CELL };
    out = document.createElement('canvas');
    out.width = THUMB_BLOB;
    out.height = THUMB_BLOB;
    // Deliberately GPU-backed: `willReadFrequently` here made `toBlob` copy the CPU canvas back to
    // the encoder's shared buffer and produced occasional 400ms+ stalls, far worse than the readback.
    const octx = out.getContext('2d')!;
    octx.imageSmoothingEnabled = false;
    if (frame) {
      // Whole-number upscale over the tight frame: the art lands at ~95% of the tile for typical
      // items (a hat's static box left it at ~35%) without ever sampling between art pixels.
      const fit = frameFit(frame);
      const dw = frame.w * fit;
      const dh = frame.h * fit;
      octx.drawImage(
        canvas,
        frame.x,
        frame.y,
        frame.w,
        frame.h,
        Math.floor((THUMB_BLOB - dw) / 2),
        Math.floor((THUMB_BLOB - dh) / 2),
        dw,
        dh,
      );
    } else {
      octx.drawImage(canvas, 0, 0, THUMB_BLOB, THUMB_BLOB);
    }
  } finally {
    // The slot bounds main-thread canvas work only (dye + crop). The PNG encode below runs off
    // the main thread, so holding the slot through it would throttle throughput for nothing.
    releaseThumbSlot();
  }
  const data = await canvasToUrl(out);
  capCache(thumbCache, THUMB_CACHE_MAX, releaseThumbUrl);
  thumbCache.set(key, data);
  return data;
}
