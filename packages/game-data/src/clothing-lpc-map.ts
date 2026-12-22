/**
 * Single source of truth: shop clothing sprite key → LPC catalog entry.
 *
 * For every clothing item in items.ts, this map declares either:
 *   - { kind: 'lpc' }  – use the specified LPC catalog sprite layer.
 *   - { kind: 'custom-draw-needed' } – no acceptable LPC equivalent exists;
 *     the renderer hides the slot and a pixel-art task is pending.
 *
 * Notes on gender coverage:
 *   - Most entries ship a sheet for both male + female bodies. A few one-gender sheets declare a
 *     `fallbackCatalogId` (e.g. the female-only kimono on a male body) so the slot never renders
 *     empty — the worn avatar shows the substitute instead of bare skin.
 *
 * BACK slot (wings / aura / orb): the world keeps its animated Phaser overlay in players.ts
 * (updateEquippedBackEffect), so the world LPC texture skips the back layer; the UI portraits
 * bake the real wing sheets (both `paths` and `paths2` fg/bg planes) via `wornLayersForSlot`.
 *
 * `custom-draw-needed` entries keep their bespoke pixel-art icons in the shop/wardrobe grid, but
 * may declare a `worn` pack substitute so an equipped item is never invisible on the avatar.
 *
 * FACE slot: only the round glasses map to a real LPC sheet. Every other face accessory is bespoke
 * hand-drawn art (`avatar.ts` / `chibi.ts`) that the avatar composites directly, so it declares no
 * `worn` substitute — the nearest pack sprite is a different item (see the FACE slot comment).
 */

/** A clothing entry backed by a real LPC catalog sprite. */
export interface ClothingLpcEntry {
  kind: 'lpc';
  slot: 'hat' | 'top' | 'face' | 'back';
  /** LPC catalog ID matching catalog.json → items[].id */
  catalogId: string;
  /** Z-order from catalog (preserved for portrait compositor). */
  z: number;
  /**
   * Forced pack variant (e.g. "yellow", "tiara_gold"). Overrides the nearest-colour dye match so a
   * shop item whose identity colour is not a literal pack palette entry still reads correctly.
   */
  variant?: string;
  /** One-gender-only note; undefined means both genders present. */
  genderNote?: string;
  /**
   * Catalog id worn instead of `catalogId` when the primary sheet has no path for the current
   * body (one-gender-only sheet). Keeps the slot visible on the other body.
   */
  fallbackCatalogId?: string;
  /** Forced pack variant for `fallbackCatalogId`. Defaults to `variant`. */
  fallbackVariant?: string;
  /**
   * Hero magnification for prestige headwear (default 1 = pack-native size).
   *
   * The pack's `hat_formal_crown` sheet is only 20x19 px inside the 64x64 LPC cell — the same
   * footprint as a flat cap — so at 1:1 a Legendary/Sovereign crown reads as a tiny pastry on
   * top of a 22x21 px head. Crown tiers draw this much larger, anchored on the row that rests on
   * the skull (`anchorY`) so the extra height grows upward into the avatar frame's headroom
   * instead of sliding down over the face. Only headwear uses this; every other layer is 1:1.
   */
  scale?: number;
  /**
   * Cell-relative Y (0-64, the sprite sheet's own pixel grid) that {@link scale} pivots on — the
   * row already sitting on the player's head. Defaults to 20 (pack hats' skull-seat row).
   */
  anchorY?: number;
  /**
   * Rarity aura worn by the avatar/portrait and the shop card (see `apps/web/src/art/prestige.ts`).
   * Only top-tier cosmetics declare one, so the aura stays a genuine status symbol.
   */
  prestige?: 'legendary' | 'sovereign';
  /**
   * Render the pack sheet's own finished colours instead of running the runtime dye pass. Sheets
   * like the two-tone neon cat ears ship as complete coloured art rather than a single-colour ramp,
   * so dyeing them with the item's identity colour muddies them. Native colour keeps the worn
   * avatar identical to the shop card, which already shows the sheet as authored.
   */
  nativeColor?: boolean;
}

/** A clothing entry that has no adequate LPC sprite — needs custom pixel art. */
export interface ClothingCustomEntry {
  kind: 'custom-draw-needed';
  slot: 'hat' | 'top' | 'face' | 'back';
  /** Description for the pixel-art task backlog. */
  note: string;
  /**
   * Closest real pack sprite to bake into the worn avatar (world texture + UI portraits). The shop
   * card still shows the bespoke pixel art, so this only stops the equipped item from being
   * invisible. Omit when no pack sprite is remotely suitable.
   */
  worn?: { catalogId: string; z: number; variant?: string };
}

export type ClothingEntry = ClothingLpcEntry | ClothingCustomEntry;

/**
 * Crown magnification per tier. Both crowns share the pack's 20x19 px `hat_formal_crown`
 * silhouette, and these values are sized against the LPC frame headroom added in
 * `lpc-avatar.ts`: the slim-proportioned body occupies frame rows 8-71 of the 80-row frame, so the
 * crown tips grow into the 8 transparent top rows. The seat row below (raised 20 → 23) makes the
 * enlarged band pivot at the rim rather than mid-dome, so the rim stays off the brow; on the
 * Sovereign tier the very tip pixels may graze the frame edge, which reads far better than a
 * crown pressed down over the forehead.
 */
export const LEGENDARY_CROWN_SCALE = 1.3;
export const SOVEREIGN_CROWN_SCALE = 1.4;
/**
 * Row of the pack's crown sheet that rests on the skull (the base band). Scaling pivots here, so
 * a bigger crown grows upward instead of sliding down over the brow. Raised from 20 → 23: the
 * crown's band bottoms out around source row 18, so a lower pivot let the enlarged rim creep down
 * onto the forehead and eyebrows.
 */
export const CROWN_SEAT_Y = 23;

/**
 * Maps every shop clothing sprite key to its LPC rendering strategy.
 * Sprite key = the part before the colon in items.ts `sprite` field (e.g. "hoodie" from "hoodie:#e0735b").
 */
export const CLOTHING_LPC_MAP: Record<string, ClothingEntry> = {
  // ── HAT slot ──────────────────────────────────────────────────────────────
  // Hats never use procedural/diff-drawn pixel art: every entry below resolves to a real,
  // hand-authored LPC pack sprite (closest available silhouette + forced pack variant).
  beanie: {
    kind: 'lpc',
    slot: 'hat',
    // No knit/toque sheet exists in the LPC pack; the holiday knit cap is the closest real
    // sprite (pompom + folded knit cuff). Forced to the plum/purple sheet so the card art and the
    // avatar both read the item's identity colour instead of a shirt-dye nearest match.
    catalogId: 'headwear/hats/holiday/hat_holiday_christmas',
    z: 130,
    variant: 'purple',
  },
  cap: {
    kind: 'lpc',
    slot: 'hat',
    // Mint (bạc hà) identity: the leather cap's cool teal sheet is the closest pack colour to
    // #3e9b7a; forcing it keeps the shop card, wardrobe card and avatar on the same sheet.
    catalogId: 'headwear/hats/caps/hat_cap_leather',
    z: 130,
    variant: 'teal',
  },
  chef: {
    kind: 'lpc',
    slot: 'hat',
    // Toque ≈ the tall formal tophat silhouette, forced to the pack's white sheet.
    catalogId: 'headwear/hats/formal/hat_formal_tophat',
    z: 130,
    variant: 'white',
  },
  cone: {
    kind: 'lpc',
    slot: 'hat',
    // Safety-cone orange: the wizard sheet's vivid orange matches the #ef7a3a sprite far better
    // than its yellow sheet (which reads as a plain golden cone hat).
    catalogId: 'headwear/hats/magic/hat_magic_wizard',
    z: 130,
    variant: 'orange',
  },
  crown: {
    kind: 'lpc',
    slot: 'hat',
    catalogId: 'headwear/hats/formal/hat_formal_crown',
    z: 130,
    // Force the 24K gold sheet: the item's #e6b84a identity dye is nearest the pack's vivid
    // 'yellow' sheet, which reads as cheap brass instead of royal gold.
    variant: 'crown_gold',
    scale: LEGENDARY_CROWN_SCALE,
    anchorY: CROWN_SEAT_Y,
    prestige: 'legendary',
  },
  cat_ears: {
    kind: 'lpc',
    slot: 'hat',
    catalogId: 'head/furry_ears/top/head_ears_cat',
    z: 130,
    // The pack sheet is finished two-tone neon-orange art (a cream inner ear on a vivid orange
    // shell), not a single-colour ramp. Dyeing it with the item's #ec4899 identity colour muddied
    // it to a dull pink-brown while the shop card kept the real orange. Render it as authored.
    nativeColor: true,
  },
  straw_summer: {
    kind: 'lpc',
    slot: 'hat',
    // Best available: boonie/bucket hat has a wide downward brim like a straw hat.
    // Tricorne (old map) is a pirate hat — completely wrong shape.
    // #f59e0b is nearer the pack's vivid 'orange' sheet, but the item art is straw yellow.
    catalogId: 'headwear/hats/caps/hat_cap_bonnie',
    z: 130,
    variant: 'yellow',
  },
  witch_cosmic: {
    kind: 'lpc',
    slot: 'hat',
    // Galaxy violet: the celestial sheet's `purple` file is actually a dark plum, while its
    // `lavender` file is the luminous violet the #7c3aed sprite and description call for.
    catalogId: 'headwear/hats/magic/hat_magic_celestial',
    z: 130,
    variant: 'lavender',
  },
  beret_artist: {
    kind: 'lpc',
    slot: 'hat',
    // No beret sheet exists in the LPC pack; the soft rounded bowler dome is the closest real
    // sprite. Forced to the red sheet so the beret's #e11d48 identity colour never drifts with
    // whatever top the player is wearing.
    catalogId: 'headwear/hats/formal/hat_formal_bowler',
    z: 130,
    variant: 'red',
  },
  // No conical hat exists in the pack; ours is rendered in 3D by `tools/lpc-hero`.
  non_la_bienhoa: {
    kind: 'lpc',
    slot: 'hat',
    catalogId: 'hero/hat/hat_non_la',
    z: 130,
    nativeColor: true,
  },
  halo_angel: {
    kind: 'lpc',
    slot: 'hat',
    // No floating-halo sheet exists; the pack's gold tiara band is the closest real sprite.
    catalogId: 'headwear/hats/formal/hat_formal_tiara',
    z: 130,
    variant: 'tiara_gold',
  },
  diamond_crown: {
    kind: 'lpc',
    slot: 'hat',
    // The tiara sheet is a 12x4 px hairband: on the head it collapsed into a flat strip. The
    // Sovereign tier now wears the pack's real five-point crown silhouette on its platinum/white
    // sheet — same majestic shape as the Legendary crown, diamond palette.
    catalogId: 'headwear/hats/formal/hat_formal_crown',
    z: 130,
    variant: 'white',
    scale: SOVEREIGN_CROWN_SCALE,
    anchorY: CROWN_SEAT_Y,
    prestige: 'sovereign',
  },

  // ── TOP slot ───────────────────────────────────────────────────────────────
  hoodie: {
    kind: 'lpc',
    slot: 'top',
    catalogId: 'torso/shirts/longsleeve/torso_clothes_longsleeve',
    z: 35,
  },
  tee: {
    kind: 'lpc',
    slot: 'top',
    catalogId: 'torso/shirts/shortsleeve/torso_clothes_tshirt',
    z: 35,
  },
  raincoat: {
    kind: 'lpc',
    slot: 'top',
    // tabard is the only jacket-style top with both male+female paths.
    // torso_jacket_trench (old map) is male-only.
    catalogId: 'torso/jacket/torso_jacket_tabard',
    z: 55,
  },
  suit: {
    kind: 'lpc',
    slot: 'top',
    // tabard has both genders; frock (old map) is male-only.
    catalogId: 'torso/jacket/torso_jacket_tabard',
    z: 55,
  },
  sweater: {
    kind: 'lpc',
    slot: 'top',
    // Cardigan variant is visually closer to a knit sweater than plain longsleeve2.
    catalogId: 'torso/shirts/longsleeve/torso_clothes_longsleeve2_cardigan',
    z: 35,
  },
  kimono: {
    kind: 'lpc',
    slot: 'top',
    catalogId: 'torso/dresses/kimono/dress_kimono',
    z: 30,
    genderNote: 'female-only sheet — male body wears the buttoned-longsleeve fallback.',
    // The pack ships no male kimono/tunic, so a full-animation buttoned longsleeve (robe-ish and
    // renderable in every world pose, including sit) stands in for the female-only kimono.
    fallbackCatalogId: 'torso/shirts/longsleeve/torso_clothes_longsleeve2_buttoned',
  },
  cyber_jacket: {
    kind: 'lpc',
    slot: 'top',
    // longsleeve_formal (collared/buttoned look) is the closest gender-neutral
    // approximation; torso_jacket_collared (old map) is male-only.
    catalogId: 'torso/shirts/longsleeve/torso_clothes_longsleeve_formal',
    z: 35,
    genderNote: 'male-only sheet — female body wears the longsleeve fallback.',
    fallbackCatalogId: 'torso/shirts/longsleeve/torso_clothes_longsleeve',
  },
  sailor_uniform: {
    kind: 'lpc',
    slot: 'top',
    catalogId: 'torso/shirts/shortsleeve/torso_clothes_shortsleeve',
    z: 35,
  },
  overalls: {
    kind: 'lpc',
    slot: 'top',
    catalogId: 'torso/aprons/torso_aprons_overalls',
    z: 38,
  },

  // ── FACE slot ──────────────────────────────────────────────────────────────
  // Round glasses, sunglasses, and the ambidextrous eyepatch have faithful LPC twins. Remaining
  // face accessories are bespoke, hand-drawn pixel art (`avatar.ts` / `chibi.ts`) and MUST NOT
  // borrow a pack sheet when it reads as a different item:
  //   · bandage      = anime-hero plaster over the nose bridge ≠ facial_mask_plain (hospital mask)
  //   · mask_kawaii  = printed cloth mask with a bear muzzle   ≠ facial_mask_plain (plain mask)
  //   · starlight_pin= crystal star hairpin                    ≠ hat_formal_tiara (gold crown band)
  //   · blush_anime  = sparkling heart cheek blush             ≠ face_blush (faint powder smudge)
  // With no `worn` fallback the LPC avatar composites the hand-drawn art itself (see
  // `lpcAvatarPortrait`/`ensureLpcAvatarTexture` → `drawChibiFaceAccessory`), and the shop/
  // wardrobe cards isolate it on transparency via `isolated-item.ts`.
  glasses: {
    kind: 'lpc',
    slot: 'face',
    // Round glasses (more circular) better matches "Kính Tròn".
    catalogId: 'headwear/accessories/glasses/facial_glasses_round',
    z: 115,
    // Black frames: without a forced variant the neutral-hash fallback can pick a bright colour
    // (the same bug that turned the eyepatch white on the shop card).
    variant: 'black',
  },
  shades: {
    kind: 'lpc',
    slot: 'face',
    catalogId: 'headwear/accessories/glasses/facial_glasses_sunglasses',
    z: 115,
    variant: 'black',
  },
  mustache: {
    kind: 'custom-draw-needed',
    slot: 'face',
    note: 'Curled noble handlebar moustache (Ria Mép Quý Tộc) — bespoke hand-drawn pixel art from avatar.ts/chibi.ts.',
  },
  blush_anime: {
    kind: 'custom-draw-needed',
    slot: 'face',
    note: 'Sparkling heart-shaped anime cheek blush (Má Hồng Trái Tim) — bespoke art; the LPC face_blush sheet is a faint powder smudge, not the item art.',
  },
  bandage: {
    kind: 'custom-draw-needed',
    slot: 'face',
    note: 'Anime-hero plaster across the nose bridge (Băng Dán Mũi) — bespoke art; the pack ships no face bandage (torso_bandages is a chest wrap, facial_mask_plain is a hospital mask).',
  },
  eyepatch: {
    kind: 'lpc',
    slot: 'face',
    catalogId: 'headwear/accessories/eyepatch/facial_eyepatch_ambi',
    z: 115,
    variant: 'black',
  },
  mask_kawaii: {
    kind: 'custom-draw-needed',
    slot: 'face',
    note: 'Cute printed cloth mask with a chibi bear muzzle (Khẩu Trang Gấu) — bespoke art; the pack only ships a plain surgical mask.',
  },
  starlight_pin: {
    kind: 'custom-draw-needed',
    slot: 'face',
    note: 'Faceted crystal star hairpin with a dangling jewel (Trâm Cài Tinh Tú) — bespoke art; no hairpin or star clip exists in the pack (hat_formal_tiara is a gold crown band).',
  },

  // ── BACK slot ──────────────────────────────────────────────────────────────
  // ALL six back items are bespoke, hand-drawn pixel art (see apps/web/src/art/chibi.ts and
  // avatar.ts). They intentionally have NO LPC mapping: the pack's real wing sheets (feathered,
  // pixie, bat, lunar, dragonfly, monarch) will be added as their own separate items later, so
  // reusing them here would duplicate and clash with those future releases. The portrait/mirror
  // composites the hand-drawn art directly (lpcAvatarPortrait → drawChibiBackUnderlay /
  // drawChibiBackForeground), and the shop/wardrobe cards isolate it via `isolated-item.ts`.
  wings_angel: {
    kind: 'custom-draw-needed',
    slot: 'back',
    note: 'Hand-drawn glowing feathered angel wings — bespoke pixel art, no LPC mapping by design. Do NOT substitute the pack wings_feathered sheet (it is reserved for a future real wings item).',
  },
  wings_fairy: {
    kind: 'custom-draw-needed',
    slot: 'back',
    note: 'Hand-drawn translucent pastel fairy wings — bespoke pixel art, no LPC mapping by design. Do NOT substitute the pack wings_pixie sheet (reserved for a future real wings item).',
  },
  wings_cyber: {
    kind: 'custom-draw-needed',
    slot: 'back',
    note: 'Hand-drawn mechanical/LED cyberpunk wings — bespoke pixel art, no LPC mapping by design. Do NOT substitute the pack wings_lunar sheet (reserved for a future real wings item).',
  },
  wings_demon: {
    kind: 'custom-draw-needed',
    slot: 'back',
    note: 'Hand-drawn night-shadow demon dragon wings — bespoke pixel art, no LPC mapping by design. Do NOT substitute the pack wings_bat sheet (reserved for a future real wings item).',
  },
  sparkle_aura: {
    kind: 'custom-draw-needed',
    slot: 'back',
    note: 'Hand-drawn sparkling star aura (sparkle particles drawn behind and in front of the avatar) — bespoke art, no LPC mapping by design. Do NOT substitute the dragonfly wing sheet.',
  },
  magic_orb: {
    kind: 'custom-draw-needed',
    slot: 'back',
    note: 'Hand-drawn floating magic crystal orb + firefly trail — bespoke art, no LPC mapping by design. Do NOT substitute the monarch wing sheet.',
  },
};

/**
 * Returns all CLOTHING_LPC_MAP entries for a given slot that have a real LPC catalogId.
 * Convenient for building per-slot lookup tables in the renderer.
 *
 * @example
 * const HAT_MAP = lpcEntriesForSlot('hat');
 * // { cap: 'headwear/hats/caps/hat_cap_leather', cone: '...', ... }
 */
export function lpcEntriesForSlot(slot: ClothingEntry['slot']): Record<string, string> {
  return Object.fromEntries(
    Object.entries(CLOTHING_LPC_MAP)
      .filter(([, e]) => e.slot === slot && e.kind === 'lpc')
      .map(([key, e]) => [key, (e as ClothingLpcEntry).catalogId]),
  );
}

/** A real LPC sprite to wear for a shop key, normalized from either entry kind. */
export interface ClothingWornLayer {
  catalogId: string;
  z: number;
  /** Forced pack variant (identity colour) for `catalogId`. */
  variant?: string;
  /** Catalog id used when `catalogId` has no sheet for the current body. */
  fallbackCatalogId?: string;
  /** Forced pack variant for `fallbackCatalogId` (defaults to `variant`). */
  fallbackVariant?: string;
  /** Hero magnification for prestige headwear (see {@link ClothingLpcEntry.scale}). */
  scale?: number;
  /** Pivot row for {@link scale} (see {@link ClothingLpcEntry.anchorY}). */
  anchorY?: number;
  /** Render the sheet's finished colours instead of dyeing it (see {@link ClothingLpcEntry.nativeColor}). */
  nativeColor?: boolean;
}

/**
 * Every shop key that can render on the layered avatar, keyed by the sprite key before ':'.
 * Unlike `lpcEntriesForSlot`, this also includes `custom-draw-needed` entries that declare a
 * `worn` pack substitute, so the equipped item is never invisible on the avatar.
 */
export function wornLayersForSlot(slot: ClothingEntry['slot']): Record<string, ClothingWornLayer> {
  const out: Record<string, ClothingWornLayer> = {};
  for (const [key, e] of Object.entries(CLOTHING_LPC_MAP)) {
    if (e.slot !== slot) continue;
    if (e.kind === 'lpc') {
      out[key] = {
        catalogId: e.catalogId,
        z: e.z,
        variant: e.variant,
        fallbackCatalogId: e.fallbackCatalogId,
        fallbackVariant: e.fallbackVariant,
        scale: e.scale,
        anchorY: e.anchorY,
        nativeColor: e.nativeColor,
      };
    } else if (e.worn) {
      out[key] = { catalogId: e.worn.catalogId, z: e.worn.z, variant: e.worn.variant };
    }
  }
  return out;
}

/**
 * Explicit pack variant for a shop clothing sprite key (e.g. `straw_summer` → `yellow`), or
 * undefined when the item relies on the normal dye/nearest-colour variant logic.
 */
export function clothingVariant(spriteKey: string): string | undefined {
  const entry = CLOTHING_LPC_MAP[spriteKey];
  return entry?.kind === 'lpc' ? entry.variant : undefined;
}

/**
 * Returns the z-order for a given sprite key, falling back to a slot default.
 */
export function clothingZ(spriteKey: string): number {
  const entry = CLOTHING_LPC_MAP[spriteKey];
  if (!entry || entry.kind !== 'lpc') return 0;
  return entry.z;
}

/**
 * Hero magnification + pivot row for a shop clothing sprite key, or null when the layer draws at
 * pack-native size. Renderers use this to draw prestige headwear at its grand tier size.
 */
export function clothingLayerScale(spriteKey: string): { scale: number; anchorY: number } | null {
  const entry = CLOTHING_LPC_MAP[spriteKey];
  if (!entry || entry.kind !== 'lpc' || !entry.scale || entry.scale <= 1) return null;
  return { scale: entry.scale, anchorY: entry.anchorY ?? CROWN_SEAT_Y };
}

/**
 * Rarity aura declared by a shop clothing sprite key (`crown` → legendary, `diamond_crown` →
 * sovereign), or null for the cosmetic tiers that do not warrant one.
 */
export function clothingPrestige(spriteKey: string): 'legendary' | 'sovereign' | null {
  const entry = CLOTHING_LPC_MAP[spriteKey];
  return entry?.kind === 'lpc' ? (entry.prestige ?? null) : null;
}
