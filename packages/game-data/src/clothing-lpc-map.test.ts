/**
 * Tests for clothing-lpc-map.ts
 *
 * Verifies:
 * 1. Every shop clothing sprite key from items.ts (ITEM_SEEDS) is present in CLOTHING_LPC_MAP.
 * 2. Every 'lpc' entry has a non-empty catalogId and positive z.
 * 3. Every 'custom-draw-needed' entry has a non-empty note.
 * 4. Specific key requirements (beanie is not hood, cat_ears is not headband, etc.).
 * 5. Helper functions (lpcEntriesForSlot, clothingZ) work correctly.
 */

import { describe, it, expect } from 'vitest';
import {
  CLOTHING_LPC_MAP,
  CROWN_SEAT_Y,
  LEGENDARY_CROWN_SCALE,
  SOVEREIGN_CROWN_SCALE,
  clothingLayerScale,
  clothingPrestige,
  clothingZ,
  lpcEntriesForSlot,
  wornLayersForSlot,
} from './clothing-lpc-map.js';
import { ITEM_SEEDS } from './items.js';

// ---------------------------------------------------------------------------
// Collect clothing sprite keys from ITEM_SEEDS
// ---------------------------------------------------------------------------
const clothingItems = ITEM_SEEDS.filter((item) => item.type === 'clothing');
const clothingSpriteKeys: string[] = clothingItems
  .map((item) => {
    const sprite = item.sprite ?? '';
    const parts = sprite.split(':');
    return (parts[0] ?? '').trim();
  })
  .filter(Boolean);

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('CLOTHING_LPC_MAP completeness and validity', () => {
  it('covers all 35 clothing items in ITEM_SEEDS', () => {
    expect(clothingItems.length).toBe(35);
    expect(new Set(clothingSpriteKeys).size).toBe(clothingItems.length);

    const missing: string[] = [];
    for (const key of clothingSpriteKeys) {
      if (!CLOTHING_LPC_MAP[key]) {
        missing.push(key);
      }
    }
    expect(missing, `Missing keys: ${missing.join(', ')}`).toHaveLength(0);
  });

  it('every entry has a valid slot field', () => {
    const validSlots = new Set(['hat', 'top', 'face', 'back']);
    for (const [key, entry] of Object.entries(CLOTHING_LPC_MAP)) {
      expect(validSlots.has(entry.slot), `Key "${key}" has invalid slot "${entry.slot}"`).toBe(true);
    }
  });

  it('every custom-draw-needed entry has a non-empty note', () => {
    for (const [key, entry] of Object.entries(CLOTHING_LPC_MAP)) {
      if (entry.kind === 'custom-draw-needed') {
        expect(entry.note.length, `Key "${key}" custom-draw-needed entry has empty note`).toBeGreaterThan(0);
      }
    }
  });

  it('every lpc entry has a non-empty catalogId and positive z', () => {
    for (const [key, entry] of Object.entries(CLOTHING_LPC_MAP)) {
      if (entry.kind === 'lpc') {
        expect(entry.catalogId.length, `Key "${key}" lpc entry has empty catalogId`).toBeGreaterThan(0);
        expect(entry.z, `Key "${key}" lpc entry has non-positive z=${entry.z}`).toBeGreaterThan(0);
      }
    }
  });

  it('all expected custom-draw-needed items are properly flagged', () => {
    const customKeys = [
      // Bespoke face accessories; shades and eyepatch now use faithful LPC sheets.
      'mustache',
      'blush_anime',
      'bandage',
      'mask_kawaii',
      'starlight_pin',
      'wings_angel',
      'wings_fairy',
      'wings_cyber',
      'wings_demon',
      'sparkle_aura',
      'magic_orb',
    ];
    for (const key of customKeys) {
      expect(CLOTHING_LPC_MAP[key]?.kind, `Key "${key}" should be custom-draw-needed`).toBe(
        'custom-draw-needed',
      );
    }
  });

  it('has no procedurally drawn hats — every hat maps to a real LPC sprite', () => {
    for (const [key, entry] of Object.entries(CLOTHING_LPC_MAP)) {
      if (entry.slot === 'hat') expect(entry.kind, `hat "${key}"`).toBe('lpc');
    }
  });

  // Verify specific corrections from review
  it('beanie maps to a real knit-cap sprite (never the hood, never self-drawn)', () => {
    const entry = CLOTHING_LPC_MAP['beanie'];
    expect(entry?.kind).toBe('lpc');
    if (entry?.kind === 'lpc') {
      expect(entry.catalogId).toBe('headwear/hats/holiday/hat_holiday_christmas');
      expect(entry.catalogId).not.toBe('headwear/coverings/hoods/hat_hood_cloth');
    }
  });

  it('cat_ears maps to the real cat ear sprite (not a headband)', () => {
    const entry = CLOTHING_LPC_MAP['cat_ears'];
    expect(entry?.kind).toBe('lpc');
    if (entry?.kind === 'lpc') {
      expect(entry.catalogId).toBe('head/furry_ears/top/head_ears_cat');
      // The sheet is finished two-tone neon-orange art, so it must skip the runtime dye pass and
      // render exactly like the shop card instead of being muddied toward the #ec4899 identity dye.
      expect(entry.nativeColor).toBe(true);
      expect(wornLayersForSlot('hat')['cat_ears']?.nativeColor).toBe(true);
    }
  });

  it('keeps the round glasses on a real LPC sheet', () => {
    const entry = CLOTHING_LPC_MAP['glasses'];
    expect(entry?.kind).toBe('lpc');
    if (entry?.kind === 'lpc') {
      expect(entry.catalogId).toBe('headwear/accessories/glasses/facial_glasses_round');
      expect(entry.variant).toBe('black');
    }
  });

  it('maps shades and eyepatch to their faithful LPC catalog entries', () => {
    expect(CLOTHING_LPC_MAP['shades']).toMatchObject({
      kind: 'lpc',
      slot: 'face',
      catalogId: 'headwear/accessories/glasses/facial_glasses_sunglasses',
      z: 115,
      variant: 'black',
    });
    expect(CLOTHING_LPC_MAP['eyepatch']).toMatchObject({
      kind: 'lpc',
      slot: 'face',
      catalogId: 'headwear/accessories/eyepatch/facial_eyepatch_ambi',
      z: 115,
      variant: 'black',
    });
  });

  it('keeps bespoke face accessories free of mismatched LPC sheets', () => {
    for (const [key, entry] of Object.entries(CLOTHING_LPC_MAP)) {
      if (entry.slot !== 'face' || ['glasses', 'shades', 'eyepatch'].includes(key)) continue;
      expect(entry.kind, key).toBe('custom-draw-needed');
      if (entry.kind === 'custom-draw-needed') {
        expect(entry.worn, `${key} must not borrow an LPC sheet`).toBeUndefined();
      }
    }
  });

  it('straw_summer maps to hat_cap_bonnie (not hat_tricorne)', () => {
    const entry = CLOTHING_LPC_MAP['straw_summer'];
    expect(entry?.kind).toBe('lpc');
    if (entry?.kind === 'lpc') {
      expect(entry.catalogId).toBe('headwear/hats/caps/hat_cap_bonnie');
    }
  });

  it('straw_summer forces the straw-yellow variant so the avatar matches the card', () => {
    const entry = CLOTHING_LPC_MAP['straw_summer'];
    expect(entry?.kind).toBe('lpc');
    if (entry?.kind === 'lpc') {
      expect(entry.catalogId).toBe('headwear/hats/caps/hat_cap_bonnie');
      expect(entry.variant).toBe('yellow');
    }
  });

  it('chef maps to the white tophat silhouette (no self-drawn toque)', () => {
    const entry = CLOTHING_LPC_MAP['chef'];
    expect(entry?.kind).toBe('lpc');
    if (entry?.kind === 'lpc') {
      expect(entry.catalogId).toBe('headwear/hats/formal/hat_formal_tophat');
      expect(entry.variant).toBe('white');
    }
  });

  it('beret_artist maps to the real bowler sprite (no self-drawn beret)', () => {
    const entry = CLOTHING_LPC_MAP['beret_artist'];
    expect(entry?.kind).toBe('lpc');
    if (entry?.kind === 'lpc') {
      expect(entry.catalogId).toBe('headwear/hats/formal/hat_formal_bowler');
      expect(entry.variant).toBe('red');
    }
  });

  // Un-forced hats used to resolve their pack sheet from the player's *shirt* dye on the shop
  // card, so the card art disagreed with the avatar/portrait. Every identity-coloured hat now
  // pins its sheet explicitly so both surfaces render the same colour.
  it('pins the identity sheet on every un-forced colour hat', () => {
    const expected: Record<string, string> = {
      beanie: 'purple',
      cap: 'teal',
      cone: 'orange',
      witch_cosmic: 'lavender',
      beret_artist: 'red',
    };
    for (const [key, variant] of Object.entries(expected)) {
      const entry = CLOTHING_LPC_MAP[key];
      expect(entry?.kind, `hat "${key}"`).toBe('lpc');
      if (entry?.kind === 'lpc') expect(entry.variant, `hat "${key}" variant`).toBe(variant);
    }
  });

  it('witch_cosmic uses the luminous lavender sheet, not the dark plum `purple` sheet', () => {
    const entry = CLOTHING_LPC_MAP['witch_cosmic'];
    expect(entry?.kind).toBe('lpc');
    if (entry?.kind === 'lpc') {
      expect(entry.catalogId).toBe('headwear/hats/magic/hat_magic_celestial');
      expect(entry.variant).toBe('lavender');
      expect(entry.variant).not.toBe('purple');
    }
  });

  it('halo_angel maps to the real gold tiara sprite (no self-drawn halo)', () => {
    const entry = CLOTHING_LPC_MAP['halo_angel'];
    expect(entry?.kind).toBe('lpc');
    if (entry?.kind === 'lpc') {
      expect(entry.catalogId).toBe('headwear/hats/formal/hat_formal_tiara');
      expect(entry.variant).toBe('tiara_gold');
    }
  });

  it('diamond_crown maps to the platinum crown sprite (not the tiny tiara band)', () => {
    const entry = CLOTHING_LPC_MAP['diamond_crown'];
    expect(entry?.kind).toBe('lpc');
    if (entry?.kind === 'lpc') {
      expect(entry.catalogId).toBe('headwear/hats/formal/hat_formal_crown');
      expect(entry.catalogId).not.toBe('headwear/hats/formal/hat_formal_tiara');
      expect(entry.variant).toBe('white');
    }
  });
});

// ---------------------------------------------------------------------------
// Prestige crowns: grand sizing + rarity aura metadata
// ---------------------------------------------------------------------------

describe('prestige crowns', () => {
  it('magnifies both crowns and anchors them on the head', () => {
    const crown = CLOTHING_LPC_MAP['crown'];
    const diamond = CLOTHING_LPC_MAP['diamond_crown'];
    expect(crown?.kind === 'lpc' && crown.scale).toBeGreaterThan(1);
    expect(diamond?.kind === 'lpc' && diamond.scale).toBeGreaterThan(1);
    // The Sovereign crown is the grandest item in the game.
    expect(diamond?.kind === 'lpc' && diamond.scale).toBeGreaterThan(
      crown?.kind === 'lpc' ? crown.scale! : 1,
    );
    expect(crown?.kind === 'lpc' && crown.anchorY).toBe(CROWN_SEAT_Y);
    expect(diamond?.kind === 'lpc' && diamond.anchorY).toBe(CROWN_SEAT_Y);
  });

  it('pins the crown to the gold sheet so the card art matches the avatar', () => {
    const crown = CLOTHING_LPC_MAP['crown'];
    expect(crown?.kind === 'lpc' && crown.variant).toBe('crown_gold');
    expect(crown?.kind === 'lpc' && crown.variant).not.toBe('yellow');
  });

  it('tags each crown with its prestige tier', () => {
    expect(clothingPrestige('crown')).toBe('legendary');
    expect(clothingPrestige('diamond_crown')).toBe('sovereign');
  });

  it('leaves every other cosmetic without a prestige aura', () => {
    for (const [key, entry] of Object.entries(CLOTHING_LPC_MAP)) {
      if (key === 'crown' || key === 'diamond_crown') continue;
      expect(
        entry.kind === 'lpc' && entry.prestige,
        `Key "${key}" should not carry a prestige tier`,
      ).toBeFalsy();
      expect(clothingPrestige(key), `clothingPrestige("${key}")`).toBeNull();
    }
  });

  it('exposes scale and prestige through the worn-layer map', () => {
    const hats = wornLayersForSlot('hat');
    expect(hats['crown']?.scale).toBe(LEGENDARY_CROWN_SCALE);
    expect(hats['diamond_crown']?.scale).toBe(SOVEREIGN_CROWN_SCALE);
    expect(hats['diamond_crown']?.anchorY).toBe(CROWN_SEAT_Y);
    // Untiered hats keep the default 1:1 render so nothing else changes size.
    expect(hats['cap']?.scale).toBeUndefined();
    expect(clothingLayerScale('cap')).toBeNull();
    expect(clothingLayerScale('crown')).toEqual({
      scale: LEGENDARY_CROWN_SCALE,
      anchorY: CROWN_SEAT_Y,
    });
    expect(clothingLayerScale('diamond_crown')).toEqual({
      scale: SOVEREIGN_CROWN_SCALE,
      anchorY: CROWN_SEAT_Y,
    });
  });
});

// ---------------------------------------------------------------------------
// Helper: lpcEntriesForSlot
// ---------------------------------------------------------------------------

describe('lpcEntriesForSlot', () => {
  it('returns only lpc entries for the requested slot', () => {
    const hats = lpcEntriesForSlot('hat');
    expect(hats['cap']).toBe('headwear/hats/caps/hat_cap_leather');
    expect(hats['crown']).toBe('headwear/hats/formal/hat_formal_crown');
    expect(hats['cat_ears']).toBe('head/furry_ears/top/head_ears_cat');
    // custom-draw items should NOT appear
    expect(hats['bandage']).toBeUndefined();
    expect(hats['wings_cyber']).toBeUndefined();
    // hats are real sprites now
    expect(hats['beanie']).toBe('headwear/hats/holiday/hat_holiday_christmas');
    expect(hats['beret_artist']).toBe('headwear/hats/formal/hat_formal_bowler');
    expect(hats['chef']).toBe('headwear/hats/formal/hat_formal_tophat');
    expect(hats['halo_angel']).toBe('headwear/hats/formal/hat_formal_tiara');
  });

  it('does not include entries from other slots', () => {
    const hats = lpcEntriesForSlot('hat');
    expect(hats['hoodie']).toBeUndefined();
  });

  it('back slot has NO lpc mappings — the wings/auras are all hand-drawn', () => {
    const backs = lpcEntriesForSlot('back');
    expect(backs).toEqual({});
    for (const key of [
      'wings_angel',
      'wings_fairy',
      'wings_cyber',
      'wings_demon',
      'sparkle_aura',
      'magic_orb',
    ]) {
      expect(backs[key], key).toBeUndefined();
    }
  });

  it('face slot has correct entries', () => {
    const faces = lpcEntriesForSlot('face');
    // Round glasses, sunglasses, and the ambidextrous eyepatch render from LPC sheets.
    expect(faces).toEqual({
      glasses: 'headwear/accessories/glasses/facial_glasses_round',
      shades: 'headwear/accessories/glasses/facial_glasses_sunglasses',
      eyepatch: 'headwear/accessories/eyepatch/facial_eyepatch_ambi',
    });
    for (const key of ['mustache', 'blush_anime', 'bandage', 'mask_kawaii', 'starlight_pin']) {
      expect(faces[key], key).toBeUndefined();
    }
  });
});

// ---------------------------------------------------------------------------
// Worn substitutes and gender fallbacks
// ---------------------------------------------------------------------------

describe('worn substitutes and gender fallbacks', () => {
  it('keeps every custom-draw face entry free of any LPC worn mapping', () => {
    // The bespoke face art is composited by the avatar renderer, not an LPC substitute: a `worn`
    // sheet here would put a hospital mask / gold tiara on the player's face.
    for (const [key, entry] of Object.entries(CLOTHING_LPC_MAP)) {
      if (entry.kind !== 'custom-draw-needed' || entry.slot !== 'face') continue;
      expect(entry.worn, `Key "${key}" must not map to an LPC sheet`).toBeUndefined();
    }
  });

  it('keeps every hand-drawn back item free of any LPC worn mapping', () => {
    const bespokeBack = [
      'wings_angel',
      'wings_fairy',
      'wings_cyber',
      'wings_demon',
      'sparkle_aura',
      'magic_orb',
    ];
    for (const key of bespokeBack) {
      const entry = CLOTHING_LPC_MAP[key];
      expect(entry?.kind, key).toBe('custom-draw-needed');
      if (entry?.kind === 'custom-draw-needed') {
        expect(entry.worn, `${key} must not map to an LPC sheet`).toBeUndefined();
      }
    }
  });

  it('wornLayersForSlot exposes only the LPC-backed face item and no back entries', () => {
    // Back art is composited from the hand-drawn avatar, so the back slot has no LPC layers at all.
    const backs = wornLayersForSlot('back');
    expect(backs).toEqual({});

    // Round glasses, sunglasses, and eyepatch are the LPC-backed face layers.
    const faces = wornLayersForSlot('face');
    expect(Object.keys(faces)).toEqual(['glasses', 'shades', 'eyepatch']);
    expect(faces['glasses']?.catalogId).toBe('headwear/accessories/glasses/facial_glasses_round');
    expect(faces['shades']?.catalogId).toBe('headwear/accessories/glasses/facial_glasses_sunglasses');
    expect(faces['eyepatch']?.catalogId).toBe('headwear/accessories/eyepatch/facial_eyepatch_ambi');
    for (const key of ['bandage', 'mask_kawaii', 'starlight_pin', 'blush_anime']) {
      expect(faces[key], key).toBeUndefined();
    }
  });

  it('does not put entries from other slots into a slot map', () => {
    expect(wornLayersForSlot('hat')['wings_angel']).toBeUndefined();
    expect(wornLayersForSlot('top')['glasses']).toBeUndefined();
  });

  it('declares a gender fallback for the one-gender shop tops', () => {
    const kimono = CLOTHING_LPC_MAP['kimono'];
    expect(kimono?.kind === 'lpc' && kimono.fallbackCatalogId).toBe(
      'torso/shirts/longsleeve/torso_clothes_longsleeve2_buttoned',
    );
    const cyber = CLOTHING_LPC_MAP['cyber_jacket'];
    expect(cyber?.kind === 'lpc' && cyber.fallbackCatalogId).toBe(
      'torso/shirts/longsleeve/torso_clothes_longsleeve',
    );
  });
});

// ---------------------------------------------------------------------------
// Helper: clothingZ
// ---------------------------------------------------------------------------

describe('clothingZ', () => {
  it('returns correct z for lpc entries', () => {
    expect(clothingZ('crown')).toBe(130);
    expect(clothingZ('glasses')).toBe(115);
    expect(clothingZ('overalls')).toBe(38);
  });

  it('returns 0 for custom-draw-needed entries, including the hand-drawn back art', () => {
    expect(clothingZ('bandage')).toBe(0);
    for (const key of [
      'wings_angel',
      'wings_fairy',
      'wings_cyber',
      'wings_demon',
      'sparkle_aura',
      'magic_orb',
    ]) {
      expect(clothingZ(key), key).toBe(0);
    }
  });

  it('returns 0 for unknown keys', () => {
    expect(clothingZ('not_a_real_item')).toBe(0);
  });
});
