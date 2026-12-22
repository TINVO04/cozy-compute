/**
 * Catalog coverage guard.
 *
 * Every purchasable/equippable clothing item must resolve to a real LPC layer, otherwise the
 * avatar renders empty when the item is worn:
 *
 *  - `items.ts` apparel is sold to every player regardless of gender and previewed on both bodies,
 *    so each item must render on BOTH male and female (using its gender fallback when the primary
 *    sheet is one-gender-only, or its `custom-draw-needed` `worn` substitute).
 *  - Every extended LPC shop cosmetic must resolve for at least one body (one-gender sheets like
 *    dresses are filtered out of the wardrobe for the other body).
 *
 * The shipped catalog is committed, so this runs everywhere; sprite *files* live in the gitignored
 * pack and are validated by `tools/lpc-web-assets.mjs` at build time.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CLOTHING_LPC_MAP, ITEM_SEEDS, LPC_BASIC, LPC_SHOP_ITEMS } from '@cozy/game-data';

interface CatalogEntry {
  id: string;
  group: string;
  type: string;
  paths: Record<string, string>;
}

const catalog = JSON.parse(
  readFileSync(new URL('../../public/lpc/catalog.json', import.meta.url), 'utf8'),
) as { items: CatalogEntry[] };
const byId = new Map(catalog.items.map((i) => [i.id, i]));

const BODIES = ['male', 'female'] as const;
const resolves = (id: string | undefined, body: string) => Boolean(id && byId.get(id)?.paths[body]);

/**
 * Bespoke, hand-drawn pixel art with no faithful LPC twin. The portrait/mirror/world compositor
 * paints these pixels directly (`drawChibiBackUnderlay`/`drawChibiBackForeground` for back art,
 * `drawBespokeFace` for face accessories) and the shop/wardrobe cards isolate them on transparency
 * (`isolated-item.ts`), so they intentionally carry no `worn` LPC layer. They must not be flagged
 * as "blank on equipped" — the guard below still proves they stay out of the LPC layer map.
 */
const BESPOKE_ART = new Set([
  // Back — wings, sparkle aura, magic orb.
  'wings_angel',
  'wings_fairy',
  'wings_cyber',
  'wings_demon',
  'sparkle_aura',
  'magic_orb',
  // Face — hand-drawn accessories without faithful pack twins.
  'mustache',
  'blush_anime',
  'bandage',
  'mask_kawaii',
  'starlight_pin',
]);

/** Real layer the renderer bakes for a shop key on `body`, or null when the slot stays empty. */
function wornCatalogId(key: string, body: string): string | null {
  const entry = CLOTHING_LPC_MAP[key];
  if (!entry) return null;
  const primary = entry.kind === 'lpc' ? entry.catalogId : entry.worn?.catalogId;
  if (resolves(primary, body)) return primary!;
  const fallback = entry.kind === 'lpc' ? entry.fallbackCatalogId : undefined;
  if (resolves(fallback, body)) return fallback!;
  return null;
}

describe('clothing catalog coverage', () => {
  it('ships a catalog entry for every mapped catalog id', () => {
    const missing: string[] = [];
    for (const [key, entry] of Object.entries(CLOTHING_LPC_MAP)) {
      const ids = entry.kind === 'lpc' ? [entry.catalogId, entry.fallbackCatalogId] : [entry.worn?.catalogId];
      for (const id of ids) {
        if (id && !byId.has(id)) missing.push(`${key} → ${id}`);
      }
    }
    expect(missing, `Catalog ids absent from catalog.json: ${missing.join(', ')}`).toHaveLength(0);
  });

  it('renders every items.ts clothing item on both male and female bodies', () => {
    const broken: string[] = [];
    for (const item of ITEM_SEEDS.filter((i) => i.type === 'clothing')) {
      const key = (item.sprite ?? '').split(':')[0] ?? '';
      // Bespoke hand-drawn art has no LPC twin by design; the compositor paints it directly and
      // `isolated-item.test.ts` verifies the card art. Only LPC-backed items are checked here.
      if (BESPOKE_ART.has(key)) continue;
      for (const body of BODIES) {
        if (!wornCatalogId(key, body)) broken.push(`${item.id} (${body})`);
      }
    }
    expect(broken, `Blank on equipped: ${broken.join(', ')}`).toHaveLength(0);
  });

  it('keeps every bespoke hand-drawn item out of the LPC layer map', () => {
    for (const key of BESPOKE_ART) {
      const entry = CLOTHING_LPC_MAP[key];
      expect(entry?.kind, key).toBe('custom-draw-needed');
      if (entry?.kind === 'custom-draw-needed') {
        expect(entry.worn, `${key} must not fall back to an LPC sheet`).toBeUndefined();
      }
    }
  });

  it('lists every custom-draw face/back item as bespoke (no silently blank card)', () => {
    for (const [key, entry] of Object.entries(CLOTHING_LPC_MAP)) {
      if (entry.kind !== 'custom-draw-needed') continue;
      if (entry.slot !== 'face' && entry.slot !== 'back') continue;
      expect(BESPOKE_ART.has(key), `${key} must join BESPOKE_ART + ISOLATED_ITEM_KINDS`).toBe(true);
      expect(entry.worn, key).toBeUndefined();
    }
  });

  it('resolves every extended LPC shop cosmetic to at least one catalog path', () => {
    const broken = LPC_SHOP_ITEMS.filter((item) => {
      const paths = byId.get(item.id)?.paths;
      return !paths || !Object.values(paths).some(Boolean);
    }).map((item) => item.id);
    expect(broken, `No catalog path: ${broken.join(', ')}`).toHaveLength(0);
  });

  it('imports every eligible pack item as paid or free, excluding only pregnant pants, the base body and fragments', () => {
    const eligibleGroups = new Set([
      'arms',
      'body',
      'feet',
      'hair',
      'head',
      'headwear',
      'legs',
      'torso',
      'weapons',
      'tools',
    ]);
    // Fragments render as part of a parent item, and `body/body` is the free base body: neither is
    // a standalone cosmetic, so neither may be sold. The frock-coat partial sprites (collar, lapel,
    // lace, buttons, pockets) are the same deal — a lone overlay, never a shirt. Task 27 adds every
    // weapon and tool to the sellable set; only the pregnant-only pants stay out of `legs`.
    const fragmentTypes = new Set([
      'backpack_straps',
      'cargo',
      'sash_tie',
      'jacket_collar',
      'jacket_pockets',
      'jacket_trim',
    ]);
    const freeIds = new Set(Object.values(LPC_BASIC).flat());
    const shopIds = new Set(LPC_SHOP_ITEMS.map((item) => item.id));
    for (const item of catalog.items) {
      const eligible =
        eligibleGroups.has(item.group) &&
        item.id !== 'legs/pants/legs_pregnantpants' &&
        item.id !== 'body/body' &&
        // Drawn for a regular shop hat (`CLOTHING_LPC_MAP`), so it is sold there and not twice.
        !item.id.startsWith('hero/hat/') &&
        !fragmentTypes.has(item.type);
      if (eligible) {
        expect(shopIds.has(item.id) || freeIds.has(item.id), `${item.id} missing from shop and basics`).toBe(
          true,
        );
      } else {
        expect(shopIds.has(item.id), `${item.id} must be excluded`).toBe(false);
      }
    }
    // Guard the whole weapons/tools pack is imported, not just the subset the shop table happens
    // to include by accident.
    expect(LPC_SHOP_ITEMS.filter((i) => i.group === 'weapons')).toHaveLength(97);
    expect(LPC_SHOP_ITEMS.filter((i) => i.group === 'tools')).toHaveLength(8);
  });
});
