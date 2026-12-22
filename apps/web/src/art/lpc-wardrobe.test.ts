/**
 * Wardrobe taxonomy guard.
 *
 * The unified wardrobe merges several co-wearing LPC layers into one card slot and filters each
 * slot with sub-category chips. Two failure modes are invisible until a player opens the panel:
 *
 *  - an item offered by **two layers** shows up twice (once per layer) and equipping one clears
 *    the other — the "duplicate item" bug;
 *  - a layer key that is **not a `LpcLook` field** can never be saved: the server sanitiser strips
 *    it and the renderer ignores it, so the item is a dead card.
 *
 * This runs against the shipped catalog, so it covers every real item without the sprite pack.
 */
import { readFileSync } from 'node:fs';
import { isEquipableHeldItem } from './lpc-wardrobe';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LPC, LPC_SHOP_BY_ID, type LpcLook } from '@cozy/game-data';
import type { CatalogItem } from './lpc-avatar';
import {
  COMBINABLE_WING_BADGE,
  COMBINABLE_WING_LAYERS,
  COMBINABLE_WING_NOTES,
  MERGED_SLOTS,
  clearLpcLayers,
  combinableWingLayerChips,
  combinableWingSet,
  fitsAnyBody,
  lpcCandidatesFor,
  lpcLayerForShopSlot,
  lpcOptions,
  shopSlotForLpcLayer,
  type MergedSlotDef,
} from './lpc-wardrobe';

interface CatalogEntry {
  id: string;
  name: string;
  group: string;
  type: string;
  z: number;
  paths: Record<string, string>;
  variants: string[];
  animations: string[];
}

const catalog = JSON.parse(
  readFileSync(new URL('../../public/lpc/catalog.json', import.meta.url), 'utf8'),
) as { items: CatalogEntry[] };

const items = catalog.items as unknown as CatalogItem[];
const byId = new Map(items.map((i) => [i.id, i]));

/** Every layer of every merged slot, in slot order. */
const layers = MERGED_SLOTS.flatMap((def) => def.layers.map((layer) => ({ def, layer })));

const layerCandidates = ({ layer }: { layer: (typeof layers)[number]['layer'] }) => lpcOptions(items, layer);

describe('wardrobe slot layers', () => {
  it('keys every layer on a real LpcLook field that the server sanitises', () => {
    const keys = new Set(Object.keys(DEFAULT_LPC));
    for (const { layer } of layers) expect(keys, String(layer.key)).toContain(layer.key);
  });

  it('exposes the 14 canonical wardrobe slots with their expected labels', () => {
    expect(MERGED_SLOTS).toHaveLength(15);
    const labels = Object.fromEntries(MERGED_SLOTS.map((d) => [d.key, d.barLabel]));
    expect(labels).toMatchObject({
      hat: 'Mũ',
      headwear: 'Tai & sừng',
      head: 'Mặt',
      face: 'Phụ kiện',
      hair: 'Tóc',
      top: 'Áo',
      bodyPart: 'Thân',
      belt: 'Thắt lưng',
      pants: 'Quần',
      shoes: 'Giày',
      back: 'Lưng/Cánh',
      rod: 'Cần câu',
      sword: 'Vũ khí',
      shield: 'Khiên',
      tool: 'Công cụ',
    });
  });

  it('offers no item from two different layers (the duplicate-card bug)', () => {
    const owners = new Map<string, string[]>();
    for (const { layer } of layers) {
      for (const item of layerCandidates({ layer })) {
        owners.set(item.id, [...(owners.get(item.id) ?? []), String(layer.key)]);
      }
    }
    const duplicated = [...owners.entries()].filter(([, keys]) => keys.length > 1);
    expect(
      duplicated.map(([id, keys]) => `${id} → ${keys.join(' + ')}`),
      'an item must live in exactly one layer',
    ).toEqual([]);
  });

  it('offers no item from two different slots', () => {
    const owners = new Map<string, string[]>();
    for (const { def, layer } of layers) {
      for (const item of layerCandidates({ layer })) {
        owners.set(item.id, [...(owners.get(item.id) ?? []), def.key]);
      }
    }
    const duplicated = [...owners.entries()].filter(([, keys]) => keys.length > 1);
    expect(
      duplicated.map(([id, keys]) => `${id} → ${keys.join(' + ')}`),
      'an item must live in exactly one slot',
    ).toEqual([]);
  });

  it('splits the overloaded pack groups onto their own co-wearing layers', () => {
    const layerFor = (id: string) =>
      layers
        .filter(({ layer }) => layerCandidates({ layer }).some((i) => i.id === id))
        .map((l) => l.layer.key);
    // A belt owns the waist, so the shirt no longer has to give way for it.
    expect(layerFor('torso/waist/belt_leather')).toEqual(['belt']);
    expect(layerFor('torso/waist/obi/belt_obi')).toEqual(['belt']);
    // Backpacks/capes moved out of the shirt slot onto the back.
    expect(layerFor('torso/backpack/backpack')).toEqual(['back']);
    expect(layerFor('torso/cape/cape_solid')).toEqual(['back']);
    // Body shapes/tails/wounds are body cosmetics, wings stay on the back.
    expect(layerFor('body/tails/tail_cat')).toEqual(['bodyPart']);
    expect(layerFor('body/wounds/wound_ribs')).toEqual(['bodyPart']);
    expect(layerFor('body/wings/pixie/wings_pixie')).toEqual(['back']);
    // Face features are not accessories and facial hair is not a hairstyle.
    expect(layerFor('head/faces/face_blush')).toEqual(['faceDetail']);
    expect(layerFor('head/nose/head_nose_button')).toEqual(['faceDetail']);
    expect(layerFor('head/eyebrows/eyebrows_thin')).toEqual(['faceDetail']);
    expect(layerFor('hair/beards/beards_beard')).toEqual(['beard']);
    // A helmet crest decorates the helmet, not the face-accessory layer.
    expect(layerFor('headwear/helmets/accessories/hat_accessory_crest')).toEqual(['hat']);
  });

  it('keeps the face layer to true wearable accessories', () => {
    const face = MERGED_SLOTS.find((d) => d.key === 'face')!;
    const types = new Set(lpcOptions(items, face.layers[0]!).map((i) => i.type));
    for (const detail of ['expression', 'expression_crying', 'eyes', 'eyebrows', 'nose', 'wrinkles'])
      expect(types, detail).not.toContain(detail);
    for (const accessory of ['facial_eyes', 'facial_mask', 'earrings', 'earring_left', 'necklace', 'charm'])
      expect(types, accessory).toContain(accessory);
  });

  it('never offers an item that cannot be equipped (no fragments, no free base body)', () => {
    const offered = layers.flatMap(({ layer }) => layerCandidates({ layer }).map((i) => i.id));
    for (const id of ['body/body', 'torso/backpack/backpack_straps', 'torso/waist/obi/belt_obi_knot_left'])
      expect(offered, id).not.toContain(id);
  });
});

describe('wardrobe sub-category chips', () => {
  it('never matches one candidate with two chips of the same slot', () => {
    const overlaps: string[] = [];
    for (const def of MERGED_SLOTS) {
      if (!def.subs?.length) continue;
      const candidates = lpcCandidatesFor(
        items,
        items.map((i) => i.id),
        def,
      );
      const seen = new Map<string, string[]>();
      for (const item of new Map(candidates.map((c) => [c.item.id, c.item])).values()) {
        const keys = def.subs.filter((sub) => sub.test(item)).map((sub) => sub.key);
        if (keys.length > 1) seen.set(item.id, keys);
      }
      for (const [id, keys] of seen) overlaps.push(`${def.key}: ${id} → ${keys.join(' + ')}`);
    }
    expect(overlaps, 'a chip filter must never list the same card twice').toEqual([]);
  });

  it('files every candidate of every slot under exactly one chip', () => {
    // The wardrobe must stay fully navigable by chips: exactly one chip matches each card, so no
    // card is listed twice and none is orphaned. This is the "chưa phân loại" guard.
    for (const def of MERGED_SLOTS) {
      if (!def.subs?.length) continue;
      const candidates = lpcCandidatesFor(
        items,
        items.map((i) => i.id),
        def,
      );
      expect(candidates.length, def.key).toBeGreaterThan(0);
      for (const { item } of candidates) {
        const hits = (def.subs ?? []).filter((sub) => sub.test(item));
        expect(hits.length, `${def.key}: ${item.id}`).toBe(1);
      }
    }
  });
});

describe('canonical shop sync', () => {
  it('offers nothing that would leave the slot empty on both bodies', () => {
    for (const { layer } of layers)
      for (const item of lpcOptions(items, layer)) expect(fitsAnyBody(item), item.id).toBe(true);
    expect(fitsAnyBody(items.find((i) => i.id === 'hair/short/hair_messy')!)).toBe(false);
  });

  it('places every sold catalog item in exactly the layer the shop assigns it', () => {
    // The wardrobe reads `LPC_SHOP_BY_ID`, so a shop item must show up under its canonical `slot`
    // and nowhere else — no backpack/basket/belt under Áo, no duplicate cards.
    const layerFor = new Map<string, string[]>();
    for (const { layer } of layers) {
      for (const item of lpcOptions(items, layer)) {
        layerFor.set(item.id, [...(layerFor.get(item.id) ?? []), String(layer.key)]);
      }
    }
    for (const [id, shop] of Object.entries(LPC_SHOP_BY_ID)) {
      const item = items.find((i) => i.id === id)!;
      // Child-only art fits nobody who can be played, so it must not be offered at all.
      expect(layerFor.get(id), id).toEqual(fitsAnyBody(item) ? [shop.slot] : undefined);
    }
  });

  it('never offers an unsold fragment or the free base body', () => {
    const offered = new Set(layers.flatMap(({ layer }) => lpcOptions(items, layer).map((i) => i.id)));
    for (const id of [
      'body/body',
      'torso/backpack/backpack_straps',
      'torso/backpack/cargo/backpack_contents_ore',
      'torso/waist/obi/belt_obi_knot_left',
    ])
      expect(offered.has(id), id).toBe(false);
  });
});

describe('combinable wings', () => {
  it('annotates each fuse-able set with the right note', () => {
    expect(combinableWingSet('body/wings/monarch/wings_monarch')).toMatchObject({
      kind: 'monarch',
      base: 'body/wings/monarch/wings_monarch',
      components: ['body/wings/monarch/wings_monarch_dots', 'body/wings/monarch/wings_monarch_edge'],
      note: COMBINABLE_WING_NOTES.monarch,
    });
    // Any component resolves back to its set, so equipping the companion still fuses the pair.
    expect(combinableWingSet('body/wings/dragonfly/wings_dragonfly_transparent')?.kind).toBe('dragonfly');
    expect(combinableWingSet('body/wings/pixie/wings_pixie')?.kind).toBe('pixie');
    expect(combinableWingSet('torso/backpack/backpack')).toBeNull();
  });

  it('exposes the concise fusion badge and per-set layer checklist', () => {
    expect(COMBINABLE_WING_BADGE).toBe('✨ Cánh ghép đa tầng');
    // Every set carries a non-empty note (data) and a layer checklist whose first entry is the
    // frame, so the card can always label what the fusion adds.
    for (const note of Object.values(COMBINABLE_WING_NOTES)) expect(note.length).toBeGreaterThan(0);
    expect(COMBINABLE_WING_LAYERS.monarch).toEqual(['Khung', 'Điểm sáng', 'Hào quang']);
    expect(COMBINABLE_WING_LAYERS.dragonfly).toEqual(['Khung', 'Màng trong suốt']);
    expect(COMBINABLE_WING_LAYERS.pixie).toEqual(['Khung', 'Màng trong suốt']);
  });

  it('marks only the frame active on a single-frame wing, every layer when fused', () => {
    const single = combinableWingLayerChips('body/wings/monarch/wings_monarch', false);
    expect(single.map((c) => [c.label, c.active])).toEqual([
      ['Khung', true],
      ['Điểm sáng', false],
      ['Hào quang', false],
    ]);
    const fused = combinableWingLayerChips('body/wings/monarch/wings_monarch', true);
    expect(fused.every((c) => c.active)).toBe(true);
    // Companions resolve back to the same family checklist; non-wings have none.
    expect(combinableWingLayerChips('body/wings/pixie/wings_pixie_transparent', true)).toHaveLength(2);
    expect(combinableWingLayerChips('torso/backpack/backpack', true)).toEqual([]);
    expect(combinableWingLayerChips(null, true)).toEqual([]);
  });
});

describe('clearing a slot', () => {
  const worn: LpcLook = {
    ...DEFAULT_LPC,
    head: 'head/heads/beast/heads_minotaur',
    faceDetail: 'head/faces/face_blush',
    beard: 'hair/beards/beards_beard',
    belt: 'torso/waist/belt_leather',
    bodyPart: 'body/tails/tail_cat',
  };

  it('clears every layer a slot owns and nothing else', () => {
    const cleared = clearLpcLayers(worn, MERGED_SLOTS.find((d) => d.key === 'head')!.layers);
    expect(cleared.faceDetail).toBeNull();
    expect(cleared.beard).toBeNull();
    // The face falls back to the body's default face, never to a naked placeholder.
    expect(cleared.head).toBe(DEFAULT_LPC.head);
    // Untouched neighbours survive.
    expect(cleared.belt).toBe(worn.belt);
    expect(cleared.bodyPart).toBe(worn.bodyPart);
  });

  it('clears a split-out layer the renderer then simply skips', () => {
    const cleared = clearLpcLayers(
      worn,
      MERGED_SLOTS.filter((d) => d.key === 'belt' || d.key === 'bodyPart').flatMap((d) => d.layers),
    );
    expect(cleared.belt).toBeNull();
    expect(cleared.bodyPart).toBeNull();
    expect(cleared.beard).toBe(worn.beard);
  });
});

describe('slot bridges', () => {
  it('maps a shop slot to the single layer it suppresses', () => {
    expect(lpcLayerForShopSlot('back')).toBe('back');
    expect(lpcLayerForShopSlot('face')).toBe('face');
    // Legacy shop swords and the 97 LPC weapons share one cell, so equipping either clears the other.
    expect(lpcLayerForShopSlot('sword')).toBe('weapon');
    expect(lpcLayerForShopSlot('rod')).toBeNull();
  });

  it('imports all 63 main-hand weapons, 34 off-hand shields and 8 tools into their own slots', () => {
    const weapon = MERGED_SLOTS.find((d) => d.key === 'sword')!;
    const tool = MERGED_SLOTS.find((d) => d.key === 'tool')!;
    const ownedAll = items.map((i) => i.id);
    // Task 53: shields moved off the main hand onto the dedicated off-hand `shield` layer…
    // Task 71: the Vũ khí grid drops again (34 -> 30): Ammo (dan) and the family-less strays
    // (boomerang/crossbow ranks) are excluded by the isEquipableHeldItem policy; their DB rows
    // stay, they just stop being listable as hand-worn equipment.
    const weaponCandidates = lpcCandidatesFor(items, ownedAll, weapon);
    expect(weaponCandidates).toHaveLength(30);
    expect(weaponCandidates.filter((c) => !isEquipableHeldItem(c.item.id)).map((c) => c.item.id)).toEqual([]);
    expect(
      lpcCandidatesFor(
        items,
        ownedAll,
        MERGED_SLOTS.find((d) => d.key === 'shield')!,
      ),
    ).toHaveLength(63);
    expect(lpcCandidatesFor(items, ownedAll, tool)).toHaveLength(8);
    expect(weapon.layers.map((l) => l.key)).toEqual(['weapon']);
    expect(tool.layers.map((l) => l.key)).toEqual(['tool']);
  });

  it('maps a layer back to the slot that owns it', () => {
    for (const def of MERGED_SLOTS as MergedSlotDef[]) {
      for (const layer of def.layers) expect(shopSlotForLpcLayer(layer.key)).toBe(def.shopSlot);
    }
  });

  it('gives every layer exactly one owning slot', () => {
    const owners = new Map<string, number>();
    for (const def of MERGED_SLOTS)
      for (const layer of def.layers) owners.set(String(layer.key), (owners.get(String(layer.key)) ?? 0) + 1);
    expect([...owners.entries()].filter(([, n]) => n > 1)).toEqual([]);
    expect(owners.size).toBe(layers.length);
  });
});

describe('candidates a slot can show', () => {
  it('only offers owned or free items, and tags each with its own layer', () => {
    const owned = new Set(['torso/waist/belt_leather']);
    const belt = MERGED_SLOTS.find((d) => d.key === 'belt')!;
    const candidates = lpcCandidatesFor(items, [...owned], belt);
    expect(candidates.map((c) => c.item.id)).toEqual(['torso/waist/belt_leather']);
    expect(candidates[0]!.layerKey).toBe('belt');
    expect(candidates[0]!.layerLabel).toBe('Thắt lưng');
  });

  it('hides paid items the player does not own', () => {
    const belt = MERGED_SLOTS.find((d) => d.key === 'belt')!;
    const hidden = lpcCandidatesFor(items, [], belt).map((c) => c.item.id);
    expect(hidden).not.toContain('torso/waist/belt_leather');
  });

  it('resolves every offered id to a real catalog entry', () => {
    for (const { layer } of layers)
      for (const item of layerCandidates({ layer })) expect(byId.get(item.id), item.id).toBeDefined();
  });
});
