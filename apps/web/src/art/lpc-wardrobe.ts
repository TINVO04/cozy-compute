import {
  COMBINABLE_LPC_WING_COMPONENTS,
  LPC_BODIES,
  LPC_SHOP_BY_ID,
  defaultLpcHead,
  weaponFamilyFor,
  type LpcLook,
} from '@cozy/game-data';
import { isBasic } from './lpc-basic';
import type { CatalogItem } from './lpc-avatar';

/**
 * Unified wardrobe taxonomy: which co-wearing LPC layer each catalog item belongs to, and the
 * sub-category chips that filter a slot's grid.
 *
 * Classification is NOT re-derived from pack groups/types here — that is what let the wardrobe
 * drift away from the shop. It reads the canonical `LPC_SHOP_BY_ID` entry
 * (`packages/game-data/src/lpc-shop.ts`) and uses the shop's own `slot`, so the Shop and the
 * Wardrobe share one source of truth: a backpack/basket/belt can never surface under Áo and no
 * sold item is left unclassified. Items the shop does not sell (free editor basics) fall back to
 * the `LPC_BASIC` table; anything in neither (fragments, `body/body`) is simply not shown.
 */

export const LPC_SLOTS: {
  key: keyof LpcLook;
  label: string;
}[] = [
  { key: 'head', label: 'Dáng mặt' },
  // Face *features*: worn with a face shape, so they never replace the head they sit on.
  { key: 'faceDetail', label: 'Chi tiết mặt' },
  // Facial hair is a hair-made layer (dyed with the hair colour) but it co-wears with any style.
  { key: 'beard', label: 'Râu & ria' },
  { key: 'hair', label: 'Kiểu tóc' },
  { key: 'top', label: 'Áo & giáp' },
  { key: 'belt', label: 'Thắt lưng' },
  { key: 'pants', label: 'Quần / váy' },
  { key: 'shoes', label: 'Giày' },
  { key: 'hat', label: 'Mũ & nón' },
  { key: 'back', label: 'Lưng & cánh' },
  { key: 'bodyPart', label: 'Thân' },
  { key: 'headwear', label: 'Phụ kiện đầu (sừng, tai thú)' },
  // Main-hand gear: the `weapon` layer holds every main-hand family (swords, daggers, staves,
  // bows, polearms, axes/blunt), while farming/mining implements live on their own `tool` layer.
  { key: 'weapon', label: 'Vũ khí' },
  // Off-hand shield: pack `weapons/shield/` sheets are authored for the LEFT forearm, so a
  // shield is its own layer and never shares a hand with the main-hand `weapon` (Task 53).
  { key: 'shield', label: 'Khiên (tay trái)' },
  { key: 'tool', label: 'Công cụ lao động' },
];

/** True when at least one playable body has a sheet for this item. */
export function fitsAnyBody(item: Pick<CatalogItem, 'paths' | 'layers'>): boolean {
  return LPC_BODIES.some((body) => item.paths[body] || item.layers?.some((layer) => layer.paths[body]));
}

export function lpcOptions(items: CatalogItem[], slot: LpcLayerDef): CatalogItem[] {
  const key = String(slot.key);
  return (
    items
      .filter((i) => {
        // Canonical source of truth: the shop's own `slot` decides the wardrobe layer.
        const canonical = LPC_SHOP_BY_ID[i.id];
        if (canonical) return canonical.slot === key;
        // Free editor basics are not sold, so they are absent from the shop table.
        return isBasic(key, i.id);
      })
      // Child-only sheets fit neither playable body: wearing one just made the slot vanish.
      .filter(fitsAnyBody)
      .sort((a, b) => a.name.localeCompare(b.name))
  );
}

/**
 * A combinable wing set: the base sheet plus its companion layers that fuse into one pair of wings.
 * Derived from the server-validated {@link COMBINABLE_LPC_WING_COMPONENTS}, so the renderer and the
 * wardrobe card note can never disagree about which items combine.
 */
export interface CombinableWingSet {
  /** Folder family — monarch / dragonfly / pixie. */
  kind: 'monarch' | 'dragonfly' | 'pixie';
  /** Base wing sheet id (e.g. `body/wings/monarch/wings_monarch`). */
  base: string;
  /** Companion sheet ids composited with the base (dots, edge, transparent…). */
  components: string[];
  /** Card annotation shown to players. */
  note: string;
}

/** Per-family player-facing note describing what the combination adds. */
export const COMBINABLE_WING_NOTES: Record<CombinableWingSet['kind'], string> = {
  monarch: '✨ Có thể kết hợp (Khung cánh + Điểm sáng + Viền hào quang)',
  dragonfly: '✨ Có thể kết hợp (Cánh khung + Cánh trong suốt)',
  pixie: '✨ Có thể kết hợp (Cánh khung + Cánh trong suốt)',
};

/**
 * Headline badge shown on every combinable-wing card, above the per-family detail note. Equipping
 * any of these sets auto-enables the multi-layer fusion (`combineWings`), so the card explains that
 * the halo/transparent companion sheets will light up automatically.
 */
export const COMBINABLE_WING_BADGE = '✨ Cánh ghép đa tầng';

/**
 * Player-facing layer names for a combinable wing set, ordered base → companions. Rendered as the
 * card's fusion checklist ([✓ Khung] [✓ Điểm sáng] [✓ Hào quang]); each label lines up with the
 * matching entry of `combinableWingSet(...).components`.
 */
export const COMBINABLE_WING_LAYERS: Record<CombinableWingSet['kind'], readonly string[]> = {
  monarch: ['Khung', 'Điểm sáng', 'Hào quang'],
  dragonfly: ['Khung', 'Màng trong suốt'],
  pixie: ['Khung', 'Màng trong suốt'],
};

/**
 * Player-facing sub-layer checklist for a combinable wing card: the frame plus every companion
 * sheet, tagged with whether the fused set currently composites it.
 */
export function combinableWingLayerChips(
  id: string | null | undefined,
  fused: boolean,
): { label: string; active: boolean }[] {
  const set = combinableWingSet(id);
  if (!set) return [];
  const labels = COMBINABLE_WING_LAYERS[set.kind];
  return labels.map((label, i) => ({ label, active: fused || i === 0 }));
}

/** Base sheet id → family, built from the canonical component map. */
const COMBINABLE_WING_BASE: Map<string, CombinableWingSet['kind']> = new Map(
  Object.keys(COMBINABLE_LPC_WING_COMPONENTS).map((base) => {
    const kind: CombinableWingSet['kind'] = base.includes('/monarch/')
      ? 'monarch'
      : base.includes('/dragonfly/')
        ? 'dragonfly'
        : 'pixie';
    return [base, kind] as const;
  }),
);

/** Companion sheet id → base sheet id (so equipping a component still fuses the whole set). */
const COMBINABLE_WING_OWNER: Map<string, string> = new Map(
  Object.entries(COMBINABLE_LPC_WING_COMPONENTS).flatMap(([base, parts]) =>
    parts.map((part) => [part, base] as const),
  ),
);

/**
 * Combinable wing set for a catalog id — the base sheet or any of its companions — or null when the
 * item is not part of a fuse-able set.
 */
export function combinableWingSet(id: string | null | undefined): CombinableWingSet | null {
  if (!id) return null;
  const base = COMBINABLE_WING_BASE.has(id) ? id : COMBINABLE_WING_OWNER.get(id);
  if (!base) return null;
  const kind = COMBINABLE_WING_BASE.get(base)!;
  return {
    kind,
    base,
    components: COMBINABLE_LPC_WING_COMPONENTS[base] ?? [],
    note: COMBINABLE_WING_NOTES[kind],
  };
}

/** Unified-wardrobe slot keys (shop slot ids + LPC-driven slots). */
export type MergedSlotKey =
  | 'hat'
  | 'headwear'
  | 'head'
  | 'face'
  | 'hair'
  | 'bodyPart'
  | 'top'
  | 'belt'
  | 'pants'
  | 'shoes'
  | 'back'
  | 'rod'
  | 'sword'
  | 'shield'
  | 'tool';

export type LpcLayerDef = (typeof LPC_SLOTS)[number];

export const lpcLayer = (key: keyof LpcLook): LpcLayerDef => LPC_SLOTS.find((s) => s.key === key)!;

/**
 * Face-slot LPC layer: glasses, eyepatches, face masks, monocles and jewelry. Face *features*
 * (expressions, eyes, eyebrows, nose, wrinkles) are NOT here — they are worn with the face shape
 * and live in their own `faceDetail` layer. Membership is decided by the canonical shop `slot`.
 */
export const LPC_FACE_LAYER: LpcLayerDef = {
  key: 'face',
  label: 'Kính, mặt nạ & trang sức',
};

/**
 * Sub-category chips inside one slot (pack-creator style): items in the same slot are mutually
 * exclusive, so they share one tab and the chips only filter what the grid shows.
 */
export interface LpcSubCategory {
  key: string;
  label: string;
  test: (item: CatalogItem) => boolean;
}

export const idIn = (item: CatalogItem, prefixes: string[]): boolean =>
  prefixes.some((p) => item.id.startsWith(p));

export interface MergedSlotDef {
  key: MergedSlotKey;
  icon: string;
  /** Full name used in headings/tooltips. */
  label: string;
  /** Compact name for the slot bar and the equipped-slots mini grid. */
  barLabel: string;
  /** LPC layers merged into this slot (empty for shop-only slots). */
  layers: LpcLayerDef[];
  /** Server equip slot when shop items can be equipped here, else null. */
  shopSlot:
    | 'hat'
    | 'top'
    | 'face'
    | 'back'
    | 'rod'
    | 'sword'
    | null; /** Sub-category chips rendered above the grid; omit for shop-only slots. */
  subs?: LpcSubCategory[];
}

export const MERGED_SLOTS: MergedSlotDef[] = [
  {
    key: 'hat',
    icon: '🎩',
    label: 'Mũ',
    barLabel: 'Mũ',
    layers: [lpcLayer('hat')],
    shopSlot: 'hat',
    subs: [
      {
        key: 'hats',
        label: 'Mũ & nón',
        // The `hat` type only: trims/overlays/accessories are separate cards (`hat_details`), so a
        // trimmed bicorne never appears twice in the same grid.
        test: (i) =>
          i.type === 'hat' &&
          idIn(i, ['headwear/hats/']) &&
          !i.id.startsWith('headwear/hats/magic') &&
          !i.id.startsWith('headwear/hats/tricorne'),
      },
      {
        key: 'magic',
        label: 'Mũ phép thuật',
        test: (i) => i.type === 'hat' && i.id.startsWith('headwear/hats/magic'),
      },
      {
        key: 'tricorne',
        label: 'Tricorne',
        test: (i) => i.type === 'hat' && i.id.startsWith('headwear/hats/tricorne'),
      },
      {
        key: 'helmets',
        label: 'Mũ bảo hiểm',
        test: (i) => i.id.startsWith('headwear/helmets/') && i.type === 'hat',
      },
      {
        key: 'coverings',
        label: 'Mũ trùm & bandana',
        // Hoods ship as plain `hat` types under `headwear/coverings/`, so the folder is the only
        // reliable signal; the other covering types live at other paths.
        test: (i) =>
          i.id.startsWith('headwear/coverings/') ||
          ['headcover', 'headcover_rune', 'bandana', 'bandana_overlay', 'visor'].includes(i.type),
      },
      {
        key: 'hat_details',
        label: 'Viền & phụ kiện mũ',
        // Helmet crests/plumage/horns are the pack's `accessory` type; trims/buckles/overlays keep
        // their own type names.
        test: (i) => ['accessory', 'hat_accessory', 'hat_buckle', 'hat_overlay', 'hat_trim'].includes(i.type),
      },
    ],
  },
  {
    key: 'headwear',
    icon: '🦌',
    label: 'Phụ kiện đầu',
    barLabel: 'Tai & sừng',
    layers: [lpcLayer('headwear')],
    shopSlot: null,
    subs: [
      { key: 'horns', label: 'Sừng', test: (i) => i.type === 'horns' },
      {
        key: 'ears',
        label: 'Tai thú',
        test: (i) => ['ears', 'ears_inner', 'furry_ears', 'furry_ears_skin'].includes(i.type),
      },
      {
        key: 'other_headwear',
        label: 'Phụ kiện đầu khác',
        test: (i) =>
          ['fins', 'hairtie', 'hairtie_rune', 'headcover_rune', 'bandana_overlay'].includes(i.type),
      },
    ],
  },
  {
    key: 'head',
    icon: '🧑',
    label: 'Mặt & hoá trang',
    barLabel: 'Mặt',
    // Three co-wearing layers: the face shape, its features, and facial hair.
    layers: [lpcLayer('head'), lpcLayer('faceDetail'), lpcLayer('beard')],
    shopSlot: null,
    subs: [
      {
        key: 'faces',
        label: 'Dáng mặt',
        test: (i) => i.type === 'head' && i.id.startsWith('head/heads/human/'),
      },
      {
        key: 'costume_heads',
        label: 'Đầu hoá trang',
        test: (i) => i.type === 'head' && !i.id.startsWith('head/heads/human/'),
      },
      {
        key: 'brows',
        label: 'Mắt & Lông mày',
        test: (i) => ['eyes', 'eyebrows'].includes(i.type),
      },
      {
        key: 'expressions',
        label: 'Mũi & Biểu cảm',
        test: (i) => i.type === 'nose' || i.type.startsWith('expression'),
      },
      {
        key: 'skin_details',
        label: 'Nếp nhăn & Chi tiết da',
        test: (i) => i.type === 'wrinkles',
      },
      {
        key: 'face_wounds',
        label: 'Vết thương trên mặt',
        // Head/face wounds (brain, eyes, mouth) live on the face layer with the other details.
        test: (i) => i.type.startsWith('wound'),
      },
      {
        key: 'facial_hair',
        label: 'Râu & Ria',
        test: (i) => ['beard', 'mustache'].includes(i.type),
      },
    ],
  },
  {
    key: 'face',
    icon: '👓',
    label: 'Phụ kiện mặt (kính, khẩu trang, trang sức)',
    barLabel: 'Phụ kiện',
    layers: [LPC_FACE_LAYER],
    shopSlot: 'face',
    subs: [
      {
        key: 'glasses',
        label: 'Kính & Kính râm',
        test: (i) => i.type === 'facial_eyes' && !i.id.includes('/eyepatch/'),
      },
      {
        key: 'eyepatch',
        label: 'Bịt mắt',
        test: (i) => i.type === 'facial_eyes' && i.id.includes('/eyepatch/'),
      },
      { key: 'masks', label: 'Khẩu trang & Mặt nạ', test: (i) => i.type === 'facial_mask' },
      {
        key: 'monocle',
        label: 'Kính một tròng',
        test: (i) =>
          ['facial_left', 'facial_right', 'facial_left_trim', 'facial_right_trim'].includes(i.type),
      },
      {
        key: 'jewelry',
        label: 'Khuyên tai & Vòng cổ',
        test: (i) => ['earring_left', 'earring_right', 'earrings', 'necklace'].includes(i.type),
      },
      { key: 'pins', label: 'Trâm cài & Bùa', test: (i) => i.type === 'charm' },
      { key: 'neckwear', label: 'Cà vạt & Khăn', test: (i) => i.type === 'neck' },
    ],
  },
  {
    key: 'hair',
    icon: '💈',
    label: 'Tóc',
    barLabel: 'Tóc',
    layers: [lpcLayer('hair')],
    shopSlot: null,
    subs: [
      {
        key: 'short',
        label: 'Ngắn & Bob',
        test: (i) => idIn(i, ['hair/short/', 'hair/bob/', 'hero/hair/hair_tousled']),
      },
      {
        key: 'long',
        label: 'Dài',
        test: (i) => idIn(i, ['hair/long/', 'hair/xlong/', 'hero/hair/hair_long']),
      },
      { key: 'braids', label: 'Búi & Tết', test: (i) => i.id.startsWith('hair/braids/') },
      { key: 'curly', label: 'Xoăn', test: (i) => i.id.startsWith('hair/curly/') },
      { key: 'spiky', label: 'Spiky', test: (i) => i.id.startsWith('hair/spiky/') },
      { key: 'afro', label: 'Afro', test: (i) => i.id.startsWith('hair/afro/') },
      { key: 'pigtails', label: 'Tóc hai bên', test: (i) => i.id.startsWith('hair/pigtails/') },
      {
        key: 'extensions',
        label: 'Đuôi tóc & kiểu búi',
        test: (i) => ['hairextl', 'hairextr', 'ponytail', 'updo'].includes(i.type),
      },
      // `hair/bald/` also holds the buzzed/mohawk cuts, which the pack types as plain `hair`.
      {
        key: 'bald',
        label: 'Đầu trọc & cạo',
        test: (i) => i.type === 'bald' || i.id.startsWith('hair/bald/'),
      },
    ],
  },
  {
    key: 'top',
    icon: '👕',
    label: 'Áo',
    barLabel: 'Áo',
    layers: [lpcLayer('top')],
    shopSlot: 'top',
    subs: [
      {
        key: 'clothing',
        label: 'Áo & váy',
        test: (i) =>
          i.group === 'torso' && ['clothes', 'jacket', 'vest', 'apron', 'overalls', 'dress'].includes(i.type),
      },
      {
        key: 'armor',
        label: 'Giáp',
        test: (i) =>
          ['armour', 'chainmail', 'bauldron', 'shoulders', 'bracers'].includes(i.type) ||
          (i.group === 'arms' && i.type === 'arms'),
      },
      {
        key: 'armwear',
        label: 'Găng & phụ kiện tay',
        test: (i) =>
          i.group === 'arms' &&
          !['armour', 'chainmail', 'bauldron', 'shoulders', 'bracers', 'arms'].includes(i.type),
      },
      {
        key: 'layers',
        label: 'Áo khoác & lớp phủ',
        test: (i) =>
          [
            'sleeves',
            'dress_sleeves',
            'dress_sleeves_trim',
            'dress_trim',
            'jacket_collar',
            'jacket_pockets',
            'jacket_trim',
            'bandages',
          ].includes(i.type),
      },
    ],
  },
  {
    key: 'bodyPart',
    icon: '🧍',
    label: 'Thân (dáng người, đuôi, vết thương)',
    barLabel: 'Thân',
    layers: [lpcLayer('bodyPart')],
    shopSlot: null,
    subs: [
      {
        key: 'body_shapes',
        label: 'Dáng thân & Biến thể',
        // Body special overlays live together: the skeleton/zombie body replacement plus the
        // shadow overlay and the hand/leg prostheses.
        test: (i) => i.type === 'body' || i.type === 'shadow' || i.type.startsWith('prosthesis'),
      },
      { key: 'tails', label: 'Đuôi', test: (i) => i.type === 'tail' },
      { key: 'wounds', label: 'Vết thương & sẹo', test: (i) => i.type.startsWith('wound') },
      { key: 'other_body', label: 'Khác', test: (i) => i.type === 'wheelchair' },
    ],
  },
  {
    key: 'belt',
    icon: '🧶',
    label: 'Thắt lưng & đai',
    barLabel: 'Thắt lưng',
    layers: [lpcLayer('belt')],
    shopSlot: null,
    subs: [
      { key: 'belts', label: 'Thắt lưng', test: (i) => i.type === 'belt' },
      { key: 'sashes', label: 'Đai & Nơ', test: (i) => i.type === 'sash' },
      { key: 'buckles', label: 'Khoá', test: (i) => i.type === 'buckles' },
    ],
  },
  {
    key: 'pants',
    icon: '👖',
    label: 'Quần',
    barLabel: 'Quần',
    layers: [lpcLayer('pants')],
    shopSlot: null,
    subs: [
      { key: 'pants', label: 'Quần dài', test: (i) => i.id.startsWith('legs/pants/') },
      { key: 'shorts', label: 'Quần ngắn', test: (i) => i.id.startsWith('legs/shorts/') },
      { key: 'skirts', label: 'Váy & chân váy', test: (i) => i.id.startsWith('legs/skirts/') },
      { key: 'leggings', label: 'Leggings', test: (i) => i.id.startsWith('legs/leggings/') },
      {
        key: 'legwear',
        label: 'Giáp chân & Khác',
        test: (i) => !idIn(i, ['legs/pants/', 'legs/shorts/', 'legs/skirts/', 'legs/leggings/']),
      },
    ],
  },
  {
    key: 'shoes',
    icon: '👟',
    label: 'Giày',
    barLabel: 'Giày',
    layers: [lpcLayer('shoes')],
    shopSlot: null,
    subs: [
      { key: 'boots', label: 'Ủng', test: (i) => i.id.startsWith('feet/boots/') },
      {
        key: 'shoes',
        label: 'Giày & sandal',
        test: (i) => idIn(i, ['feet/shoes/', 'feet/feet_sandals', 'feet/feet_slippers']),
      },
      { key: 'socks', label: 'Tất', test: (i) => i.id.startsWith('feet/socks/') },
      {
        key: 'footwear',
        label: 'Giáp chân & Khác',
        test: (i) =>
          !idIn(i, ['feet/boots/', 'feet/shoes/', 'feet/socks/']) &&
          !['feet/feet_sandals', 'feet/feet_slippers'].includes(i.id),
      },
    ],
  },
  {
    key: 'back',
    icon: '🪽',
    label: 'Lưng/Cánh',
    barLabel: 'Lưng/Cánh',
    layers: [lpcLayer('back')],
    shopSlot: 'back',
    subs: [
      { key: 'wings', label: 'Cánh', test: (i) => i.type.startsWith('wings') },
      { key: 'packs', label: 'Ba lô & Túi', test: (i) => i.type === 'backpack' },
      { key: 'capes', label: 'Áo choàng', test: (i) => ['cape', 'cape_trim'].includes(i.type) },
      {
        key: 'other_back',
        label: 'Bao tên & Khác',
        test: (i) => !i.type.startsWith('wings') && !['backpack', 'cape', 'cape_trim'].includes(i.type),
      },
    ],
  },
  { key: 'rod', icon: '🎣', label: 'Cần câu', barLabel: 'Cần câu', layers: [], shopSlot: 'rod' },
  {
    // Main-hand weapons are LPC-driven: the `weapon` layer holds every main-hand family
    // (swords, daggers, staves, bows, polearms, axes/blunt) and the shop's legacy `sword` items
    // still equip into the same cell, so the two can never stack. Shields are NOT here — the
    // pack authors them for the left forearm, so they get their own off-hand slot below.
    key: 'sword',
    icon: '⚔',
    label: 'Vũ khí',
    barLabel: 'Vũ khí',
    layers: [lpcLayer('weapon')],
    shopSlot: 'sword',
    subs: [
      { key: 'swords', label: 'Kiếm & Dao găm', test: (i) => i.id.startsWith('weapons/sword/') },
      { key: 'staves', label: 'Gậy phép & Pháp trượng', test: (i) => i.id.startsWith('weapons/magic/') },
      { key: 'bows', label: 'Cung tên', test: (i) => i.id.startsWith('weapons/ranged/') },
      { key: 'polearms', label: 'Thương & Giáo dài', test: (i) => i.id.startsWith('weapons/polearm/') },
      { key: 'blunt', label: 'Rìu & Chùy nặng', test: (i) => i.id.startsWith('weapons/blunt/') },
    ],
  },
  {
    // Off-hand shields (Task 53): strapped to the LEFT forearm by the pack art, so equipping a
    // shield keeps the main `weapon` layer free — sword in the right hand, shield on the left arm.
    key: 'shield',
    icon: '🛡',
    label: 'Khiên (tay trái)',
    barLabel: 'Khiên',
    layers: [lpcLayer('shield')],
    shopSlot: null,
    subs: [{ key: 'shields', label: 'Khiên', test: (i) => i.id.startsWith('weapons/shields/') }],
  },
  {
    // Farming/mining implements. These are LPC-driven only (no server shop slot), so the layer is
    // cleared and worn exactly like the other wardrobe layers.
    key: 'tool',
    icon: '⛏',
    label: 'Công cụ lao động',
    barLabel: 'Công cụ',
    layers: [lpcLayer('tool')],
    shopSlot: null,
    subs: [
      {
        key: 'farm',
        label: 'Nông cụ',
        test: (i) =>
          ['tools/tool_axe', 'tools/tool_hoe', 'tools/tool_shovel', 'tools/tool_watering_can'].includes(i.id),
      },
      {
        key: 'extract',
        label: 'Khai thác & Xây dựng',
        test: (i) => ['tools/tool_pickaxe', 'tools/tool_hammer'].includes(i.id),
      },
      {
        key: 'husbandry',
        label: 'Chăn nuôi & Câu',
        test: (i) => ['tools/tool_rod', 'tools/tool_whip'].includes(i.id),
      },
    ],
  },
];

/**
 * A merged slot must hold at most one active item. These two maps are the bridge between the
 * server's shop equip slots and the free LPC layers the renderer suppresses while a shop item
 * of the same slot is worn (`apps/web/src/art/lpc-avatar.ts`).
 */
export const lpcLayerForShopSlot = (slot: MergedSlotDef['shopSlot']): keyof LpcLook | null => {
  const def = MERGED_SLOTS.find((d) => d.shopSlot === slot && d.layers.length > 0);
  return def?.layers[0]?.key ?? null;
};

export const shopSlotForLpcLayer = (layerKey: keyof LpcLook): MergedSlotDef['shopSlot'] => {
  const def = MERGED_SLOTS.find((d) => d.layers.some((l) => l.key === layerKey));
  return def?.shopSlot ?? null;
};

export const DYE_SLOT_LABELS: Record<'top' | 'pants' | 'shoes' | 'hair', string> = {
  top: 'Áo',
  pants: 'Quần',
  shoes: 'Giày',
  hair: 'Màu tóc',
};

export const isDyeLayer = (key: keyof LpcLook): key is 'top' | 'pants' | 'shoes' | 'hair' =>
  key === 'top' || key === 'pants' || key === 'shoes' || key === 'hair';

/**
 * Task 71 — hold-gear equipability (pack-native + hand-anchored-or-hidden policy):
 * a candidate in the Weapon/Tool wardrobe slots is renderable ONLY if the pack ships its sheets
 * AND the held-gear resolver knows the family (weaponFamilyFor !== 'none'). Legacy English-named
 * catalog strays (Boomerang/Crossbow ranks without a family, Crystal strays without sheets…)
 * used to offer a "Mặc" button that ended in empty hands — they are now listed nowhere.
 * Ammo (`*_arrow`) is AMMUNITION: purchasable, but never a hand-worn equipment row.
 */
export function isEquipableHeldItem(id: string): boolean {
  if (!id.startsWith('weapons/') && !id.startsWith('tools/')) return false;
  if (id.includes('/ranged/bow/') && /(arrow|bolt|quiver)/.test(id)) return false;
  return weaponFamilyFor(id) !== 'none';
}

/** Unified wardrobe grid renders at most this many cards per page (pack-creator style). */
export const GRID_PAGE_SIZE = 60;

/** Free basics + already-purchased LPC items for a merged slot, tagged with the layer they drive. */
export function lpcCandidatesFor(
  lpcItems: CatalogItem[],
  lpcOwnedIds: string[],
  def: MergedSlotDef,
): { item: CatalogItem; layerKey: keyof LpcLook; layerLabel: string }[] {
  return def.layers.flatMap((layer) =>
    lpcOptions(lpcItems, layer)
      .filter((i) => isBasic(String(layer.key), i.id) || lpcOwnedIds.includes(i.id))
      .map((i) => ({ item: i, layerKey: layer.key, layerLabel: layer.label }))
      // Task 71 — held-gear slots list only resolver-mappable pack equipment (policy above).
      .filter(
        ({ layerKey, item }) =>
          (layerKey !== 'weapon' && layerKey !== 'tool') || isEquipableHeldItem(item.id),
      ),
  );
}

/**
 * Bares a slot by clearing its LPC layers. The face/head layer falls back to the DEFAULT head
 * for the current body (never a naked engine placeholder, never the other gender's face); the
 * other layers become null so the renderer shows underwear and bare skin underneath.
 */
export function clearLpcLayers(look: LpcLook, layers: LpcLayerDef[]): LpcLook {
  const next: Record<string, unknown> = { ...(look as unknown as Record<string, unknown>) };
  // Every layer key is a string|null field of `LpcLook` (`body`/`combineWings` are never layers),
  // so the generic clear stays correct as new layers are split out of the old ones.
  for (const layer of layers) next[layer.key] = layer.key === 'head' ? defaultLpcHead(look.body) : null;
  // Un-equipping the back slot also drops the combinable-wing fusion flag: without the base sheet
  // the companion layers would render on their own.
  if (layers.some((l) => l.key === 'back')) next.combineWings = false;
  return next as unknown as LpcLook;
}
