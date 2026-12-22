/**
 * Rarity presentation shared by the DOM cards, the portrait canvas and the in-world Phaser aura.
 *
 * Everything here is derived from an item's `rarity`, never from a hardcoded list of item ids, so
 * any future clothing — including items added to the LPC pack later — automatically inherits the
 * right aura, shimmer and equipped border the moment it is given a rarity.
 *
 * Tiers:
 *   epic      → subtle violet ambient pulse
 *   legendary → regal golden shimmer + aura
 *   defiant   → rose/ember shimmer (Nghịch Thiên, sits just under Sovereign)
 *   sovereign → prismatic diamond rainbow shimmer + sparkles
 *   divine    → white-gold daylight
 *   eternal   → magenta nebula with a gold core
 *
 * Purely cosmetic: no game state is derived from it.
 */
import {
  FISHING_RODS,
  ITEM_SEEDS,
  LPC_SHOP_BY_ID,
  SWORDS,
  type Appearance,
  type Rarity,
} from '@cozy/game-data';

/** Card/aura FX tiers, i.e. every rarity that earns a visual treatment. */
export type PrestigeTier = 'epic' | TopPrestigeTier;

/** The tiers grand enough to also radiate on the baked portrait and in the world. */
export type TopPrestigeTier = 'legendary' | 'defiant' | 'sovereign' | 'divine' | 'eternal';

const RARITY_TIER: Record<string, PrestigeTier> = {
  epic: 'epic',
  legendary: 'legendary',
  defiant: 'defiant',
  sovereign: 'sovereign',
  divine: 'divine',
  eternal: 'eternal',
};

/** Relative rank of the top tiers, so the highest-tier worn piece always wins. */
const TOP_TIER_RANK: Record<TopPrestigeTier, number> = {
  legendary: 1,
  defiant: 2,
  sovereign: 3,
  divine: 4,
  eternal: 5,
};

const isTopTier = (tier: PrestigeTier | null): tier is TopPrestigeTier => tier !== null && tier !== 'epic';

/**
 * Item sprite → rarity, built once at module load from the shop item seeds plus the rod/sword
 * tables. Lets the portrait canvas and the worn-avatar aura classify an item from its `sprite`
 * string alone, so no call site needs to carry the whole item object.
 *
 * Clothing sprites key on their first token (`crown:#e6b84a` → `crown`). Rods and swords share the
 * `rod` / `sword` first token, so they key on their two-token prefix (`rod:twig`, `sword:frost`) to
 * stay unique.
 */
const SPRITE_RARITY: Map<string, Rarity> = (() => {
  const map = new Map<string, Rarity>();
  const add = (sprite: string, rarity: Rarity, twoToken: boolean) => {
    const parts = sprite.split(':');
    const key = twoToken ? parts.slice(0, 2).join(':') : (parts[0] ?? '');
    if (key && !map.has(key)) map.set(key, rarity);
  };
  for (const seed of ITEM_SEEDS) {
    if (seed.type === 'clothing') add(seed.sprite, seed.rarity, false);
  }
  for (const rod of Object.values(FISHING_RODS)) add(rod.sprite, rod.rarity, true);
  for (const sword of Object.values(SWORDS)) add(sword.sprite, sword.rarity, true);
  return map;
})();

/** Item id → rarity across every equipment type (clothing, rods, swords, boats…). */
const ITEM_ID_RARITY: Map<string, Rarity> = new Map(ITEM_SEEDS.map((seed) => [seed.id, seed.rarity]));

/** Rarity of a clothing/rod/sword `sprite` value (e.g. `crown:#e6b84a`), or null when unknown. */
export function spriteRarity(sprite: string | null | undefined): Rarity | null {
  const parts = (sprite ?? '').split(':');
  const first = parts[0] ?? '';
  if (!first) return null;
  const twoToken = parts.length > 1 ? `${first}:${parts[1]}` : '';
  return (twoToken ? SPRITE_RARITY.get(twoToken) : undefined) ?? SPRITE_RARITY.get(first) ?? null;
}

/** Prestige FX tier for a rarity string, or null for common/rare/unknown. */
export function rarityPrestigeTier(rarity: string | null | undefined): PrestigeTier | null {
  return rarity ? (RARITY_TIER[rarity] ?? null) : null;
}

/**
 * CSS class that decorates a card-art tile (`prefix: 'card'`) or a portrait frame
 * (`prefix: 'aura'`) for a given rarity. Returns '' for un-tiered items.
 */
export function prestigeClassForRarity(rarity: string | null | undefined, prefix: 'card' | 'aura'): string {
  const tier = rarityPrestigeTier(rarity);
  return tier ? `fx-${prefix}-${tier}` : '';
}

/** Same as {@link prestigeClassForRarity} but takes the item's `sprite` value directly. */
export function spritePrestigeClass(sprite: string | null | undefined, prefix: 'card' | 'aura'): string {
  return prestigeClassForRarity(spriteRarity(sprite), prefix);
}

/**
 * Equipped/selected card border colour per rarity. Matches the rarity accent palette used by the
 * rarity pills so the frame and the label can never disagree.
 */
export const RARITY_BORDER: Record<string, string> = {
  common: 'rgba(148, 163, 184, 0.75)',
  uncommon: 'rgba(34, 197, 94, 0.85)',
  rare: 'rgba(56, 189, 248, 0.85)',
  epic: 'rgba(168, 85, 247, 0.9)',
  legendary: 'rgba(245, 158, 11, 0.95)',
  defiant: 'rgba(251, 113, 133, 0.95)',
  sovereign: 'rgba(56, 189, 248, 1)',
  divine: 'rgba(234, 179, 8, 1)',
  eternal: 'rgba(217, 70, 239, 1)',
};

/** Rarity-matched border colour, defaulting to the common slate frame. */
export function rarityBorder(rarity: string | null | undefined): string {
  return (rarity && RARITY_BORDER[rarity]) || RARITY_BORDER.common!;
}

/** Neutral hairline used by every wardrobe card that is not currently equipped. */
export const IDLE_CARD_BORDER = '1px solid var(--line-2)';
/** Idle card background: the plain panel surface, with no rarity tint of its own. */
export const IDLE_CARD_BACKGROUND = 'var(--surface-1)';
/** Equipped card background: a soft top-lit gradient that lifts the worn piece off the grid. */
export const EQUIPPED_CARD_BACKGROUND =
  'linear-gradient(180deg, rgba(255, 255, 255, 0.07) 0%, var(--surface-1) 100%)';

/** Decoration for one wardrobe grid card (shared by the shop-item and LPC-item families). */
export interface WardrobeCardFrame {
  /** Extra `fx-card-*` class powering the animated rarity glow; empty while un-equipped. */
  fx: string;
  /** Inline border: neutral hairline when idle, 2px rarity frame once equipped. */
  border: string;
  /** Inline background for the card. */
  background: string;
}

/**
 * Rarity glow is an EQUIPPED reward, never a browsing decoration. With 60-89 cards per wardrobe page
 * an animated frame on every tile drowned out the one item the player was actually wearing, so an
 * un-equipped card keeps a neutral hairline (its rarity still shows in the corner pill) and only the
 * equipped card earns `fx-card-*` plus the 2px rarity border.
 */
export function wardrobeCardFrame(equipped: boolean, rarity: string | null | undefined): WardrobeCardFrame {
  if (!equipped) {
    return { fx: '', border: IDLE_CARD_BORDER, background: IDLE_CARD_BACKGROUND };
  }
  return {
    fx: prestigeClassForRarity(rarity, 'card'),
    border: `2px solid ${rarityBorder(rarity)}`,
    background: EQUIPPED_CARD_BACKGROUND,
  };
}

/**
 * Top-tier (portrait + world) tier for a clothing `sprite`, or null. Restricted to the tiers
 * whose material palettes exist for the baked canvas and the Phaser overlay.
 */
export function prestigeTier(sprite: string | null | undefined): TopPrestigeTier | null {
  const tier = rarityPrestigeTier(spriteRarity(sprite));
  return isTopTier(tier) ? tier : null;
}

/**
 * Resolve the rarity of an equipped value that may be a canonical item id (`rod_abyssal`), an LPC
 * catalog id (`body/wings/monarch/wings_monarch`) or a shop `sprite` string (`crown:#e6b84a`).
 */
function rarityForEquipped(value: string | null | undefined): Rarity | null {
  if (!value) return null;
  return LPC_SHOP_BY_ID[value]?.rarity ?? ITEM_ID_RARITY.get(value) ?? spriteRarity(value);
}

/**
 * Highest prestige tier across everything a character is wearing. Checks the resolved shop-slot
 * sprites (`hat`/`top`/`face`/`back`/`rod`/`sword`) and every equipped LPC layer — including wings,
 * headwear, body cosmetics and belts — so an Abyssal rod, a Dragon sword, Monarch wings or a
 * Sovereign crown all radiate the same aura. Returns null when nothing top-tier is worn.
 */
export function getHighestPrestigeTier(appearance: Appearance | null | undefined): TopPrestigeTier | null {
  if (!appearance) return null;
  const values: (string | null | undefined)[] = [
    appearance.hat,
    appearance.top,
    appearance.face,
    appearance.back,
    appearance.rod,
    appearance.sword,
  ];
  const lpc = appearance.lpc;
  if (lpc) {
    values.push(
      lpc.hat,
      lpc.top,
      lpc.back,
      lpc.headwear,
      lpc.bodyPart,
      lpc.face,
      lpc.faceDetail,
      lpc.beard,
      lpc.hair,
      lpc.pants,
      lpc.shoes,
      lpc.belt,
    );
  }
  let best: TopPrestigeTier | null = null;
  for (const value of values) {
    const tier = rarityPrestigeTier(rarityForEquipped(value));
    if (isTopTier(tier) && (!best || TOP_TIER_RANK[tier] > TOP_TIER_RANK[best])) best = tier;
  }
  return best;
}

/** Aura CSS class for the highest tier a character wears (`fx-aura-*`), or '' when nothing glows. */
export function getAppearanceAuraClass(appearance: Appearance | null | undefined): string {
  const tier = getHighestPrestigeTier(appearance);
  return tier ? `fx-aura-${tier}` : '';
}

/**
 * Phaser overlay palette per top tier, consumed by `game/players.ts` for the equipped prestige
 * aura. `halo` paints the layered ellipse behind the wearer, `sparks` the orbiting sparkles — the
 * same material story the CSS cards tell (24K gold, rose ember, cut diamond).
 */
export const PRESTIGE_WORLD_AURA: Record<TopPrestigeTier, { halo: number[]; sparks: number[] }> = {
  legendary: {
    halo: [0xf59e0b, 0xfbbf24, 0xfde047],
    sparks: [0xfffbe6, 0xfde047, 0xfbbf24],
  },
  defiant: {
    halo: [0xf43f5e, 0xfb7185, 0xffa1ad],
    sparks: [0xffffff, 0xfecdd3, 0xf43f5e],
  },
  sovereign: {
    halo: [0xa855f7, 0x67e8f9, 0xe0f2fe],
    sparks: [0xffffff, 0xa5f3fc, 0xc084fc, 0xf9a8d4],
  },
  divine: {
    halo: [0xfacc15, 0xfde68a, 0xffffff],
    sparks: [0xffffff, 0xfff7d6, 0xfde047, 0xbae6fd],
  },
  eternal: {
    halo: [0x6366f1, 0xe879f9, 0xfde047],
    sparks: [0xffffff, 0xf5d0fe, 0xfde047, 0xa5b4fc],
  },
};
