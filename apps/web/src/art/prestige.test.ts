import { describe, expect, it } from 'vitest';
import { DEFAULT_LPC, type Appearance } from '@cozy/game-data';
import {
  EQUIPPED_CARD_BACKGROUND,
  IDLE_CARD_BACKGROUND,
  IDLE_CARD_BORDER,
  PRESTIGE_WORLD_AURA,
  RARITY_BORDER,
  getAppearanceAuraClass,
  getHighestPrestigeTier,
  prestigeClassForRarity,
  prestigeTier,
  rarityBorder,
  rarityPrestigeTier,
  spritePrestigeClass,
  spriteRarity,
  wardrobeCardFrame,
} from './prestige';

/**
 * The prestige system is rarity-driven on purpose: any future clothing item — including items
 * added to the LPC pack later — must classify automatically from its `rarity`, never from a
 * hardcoded id list. These tests pin that contract plus the equipped-border palette.
 */
describe('generic rarity prestige tiers', () => {
  it('maps each FX rarity to its tier and leaves common/rare untiered', () => {
    expect(rarityPrestigeTier('epic')).toBe('epic');
    expect(rarityPrestigeTier('legendary')).toBe('legendary');
    expect(rarityPrestigeTier('defiant')).toBe('defiant');
    expect(rarityPrestigeTier('sovereign')).toBe('sovereign');
    expect(rarityPrestigeTier('common')).toBeNull();
    expect(rarityPrestigeTier('rare')).toBeNull();
    expect(rarityPrestigeTier(null)).toBeNull();
    expect(rarityPrestigeTier(undefined)).toBeNull();
  });

  it('builds the right fx class for cards and portrait auras', () => {
    expect(prestigeClassForRarity('legendary', 'card')).toBe('fx-card-legendary');
    expect(prestigeClassForRarity('sovereign', 'aura')).toBe('fx-aura-sovereign');
    expect(prestigeClassForRarity('epic', 'card')).toBe('fx-card-epic');
    expect(prestigeClassForRarity('defiant', 'aura')).toBe('fx-aura-defiant');
    expect(prestigeClassForRarity('common', 'card')).toBe('');
    expect(prestigeClassForRarity(null, 'aura')).toBe('');
  });
});

describe('sprite → rarity classification', () => {
  it('resolves clothing rarity from the sprite key alone', () => {
    expect(spriteRarity('crown:#e6b84a')).toBe('legendary');
    expect(spriteRarity('diamond_crown:#38bdf8')).toBe('sovereign');
    expect(spriteRarity('halo_angel:#facc15')).toBe('legendary');
    expect(spriteRarity('cone:#ef7a3a')).toBe('epic');
    expect(spriteRarity('beanie:#7a4b8c')).toBe('common');
    expect(spriteRarity('nope-not-a-sprite:#fff')).toBeNull();
    expect(spriteRarity(null)).toBeNull();
  });

  it('resolves rod and sword rarity from their two-token sprite prefix', () => {
    expect(spriteRarity('rod:twig:#8b5a2b')).toBe('common');
    expect(spriteRarity('rod:golden:#f59e0b')).toBe('legendary');
    expect(spriteRarity('rod:abyssal:#8b5cf6')).toBe('sovereign');
    expect(spriteRarity('sword:training:#d9bea2')).toBe('common');
    expect(spriteRarity('sword:flame:#ef4444')).toBe('defiant');
    expect(spriteRarity('sword:frost:#38bdf8')).toBe('sovereign');
  });

  it('derives the card/aura class straight from a sprite value', () => {
    expect(spritePrestigeClass('cone:#ef7a3a', 'card')).toBe('fx-card-epic');
    expect(spritePrestigeClass('crown:#e6b84a', 'card')).toBe('fx-card-legendary');
    expect(spritePrestigeClass('diamond_crown:#38bdf8', 'aura')).toBe('fx-aura-sovereign');
    expect(spritePrestigeClass('beanie:#7a4b8c', 'card')).toBe('');
  });

  it('restricts the world/portrait tier to the grand tiers whose palettes exist', () => {
    expect(prestigeTier('crown:#e6b84a')).toBe('legendary');
    expect(prestigeTier('diamond_crown:#38bdf8')).toBe('sovereign');
    expect(prestigeTier('rod:abyssal:#8b5cf6')).toBe('sovereign');
    expect(prestigeTier('sword:flame:#ef4444')).toBe('defiant');
    expect(prestigeTier('sword:frost:#38bdf8')).toBe('sovereign');
    // Epic gets card FX only — no Phaser world overlay / baked portrait palette.
    expect(prestigeTier('cone:#ef7a3a')).toBeNull();
    expect(prestigeTier('beanie:#7a4b8c')).toBeNull();
    expect(prestigeTier(null)).toBeNull();
  });
});

const appearance = (over: Partial<Appearance> = {}): Appearance => ({
  skin: 0,
  hairStyle: 'short',
  hairColor: 0,
  baseTop: 0,
  ...over,
});

describe('highest equipped prestige tier', () => {
  it('returns null for an empty, null or undefined appearance', () => {
    expect(getHighestPrestigeTier(null)).toBeNull();
    expect(getHighestPrestigeTier(undefined)).toBeNull();
    expect(getHighestPrestigeTier(appearance())).toBeNull();
    expect(getAppearanceAuraClass(null)).toBe('');
    expect(getAppearanceAuraClass(appearance())).toBe('');
  });

  it('classifies shop-slot sprites and canonical item ids', () => {
    expect(getHighestPrestigeTier(appearance({ hat: 'crown:#e6b84a' }))).toBe('legendary');
    expect(getHighestPrestigeTier(appearance({ rod: 'rod:abyssal:#8b5cf6' }))).toBe('sovereign');
    expect(getHighestPrestigeTier(appearance({ rod: 'rod_divine_radiance' }))).toBe('divine');
    // Eternal outranks everything else worn at the same time.
    expect(
      getHighestPrestigeTier(appearance({ rod: 'rod_eternal_cosmos', hat: 'diamond_crown:#38bdf8' })),
    ).toBe('eternal');
    expect(getHighestPrestigeTier(appearance({ sword: 'sword:frost:#38bdf8' }))).toBe('sovereign');
    // Bare item ids normalize through the seed table too.
    expect(getHighestPrestigeTier(appearance({ rod: 'rod_golden_legend' }))).toBe('legendary');
    expect(getHighestPrestigeTier(appearance({ sword: 'sword_flame' }))).toBe('defiant');
  });

  it('classifies equipped LPC layers (wings, crowns, body cosmetics) from the shop table', () => {
    const lpc = { ...DEFAULT_LPC, back: 'body/wings/monarch/wings_monarch' };
    expect(getHighestPrestigeTier(appearance({ lpc }))).toBe('legendary');
    // The default starter look wears no top-tier piece.
    expect(getHighestPrestigeTier(appearance({ lpc: DEFAULT_LPC }))).toBeNull();
  });

  it('wins with the highest tier when several pieces are worn', () => {
    const mixed = appearance({
      hat: 'crown:#e6b84a', // legendary
      lpc: { ...DEFAULT_LPC, back: 'body/wings/monarch/wings_monarch' }, // legendary
    });
    expect(getHighestPrestigeTier(mixed)).toBe('legendary');
    expect(getHighestPrestigeTier({ ...mixed, sword: 'sword:frost:#38bdf8' })).toBe('sovereign');
    expect(getHighestPrestigeTier({ ...mixed, sword: 'sword_flame' })).toBe('defiant');
    // Sovereign outranks Defiant regardless of check order.
    expect(getHighestPrestigeTier({ ...mixed, sword: 'sword_frost', rod: 'rod_abyssal' })).toBe('sovereign');
  });

  it('exposes the matching aura class for the mirror preview', () => {
    expect(getAppearanceAuraClass(appearance({ sword: 'sword_frost' }))).toBe('fx-aura-sovereign');
    expect(getAppearanceAuraClass(appearance({ sword: 'sword_flame' }))).toBe('fx-aura-defiant');
    expect(getAppearanceAuraClass(appearance({ hat: 'crown:#e6b84a' }))).toBe('fx-aura-legendary');
  });

  it('carries a defiant world-aura palette for the Phaser overlay', () => {
    expect(PRESTIGE_WORLD_AURA.defiant).toEqual({
      halo: [0xf43f5e, 0xfb7185, 0xffa1ad],
      sparks: [0xffffff, 0xfecdd3, 0xf43f5e],
    });
  });
});

describe('rarity-matched equipped borders', () => {
  it('uses the requested palette per rarity', () => {
    expect(RARITY_BORDER.common).toBe('rgba(148, 163, 184, 0.75)');
    expect(RARITY_BORDER.uncommon).toBe('rgba(34, 197, 94, 0.85)');
    expect(RARITY_BORDER.rare).toBe('rgba(56, 189, 248, 0.85)');
    expect(RARITY_BORDER.epic).toBe('rgba(168, 85, 247, 0.9)');
    expect(RARITY_BORDER.legendary).toBe('rgba(245, 158, 11, 0.95)');
    expect(RARITY_BORDER.defiant).toBe('rgba(251, 113, 133, 0.95)');
    expect(RARITY_BORDER.sovereign).toBe('rgba(56, 189, 248, 1)');
  });

  it('falls back to the common slate frame for unknown rarities', () => {
    expect(rarityBorder('legendary')).toBe(RARITY_BORDER.legendary);
    expect(rarityBorder('defiant')).toBe(RARITY_BORDER.defiant);
    expect(rarityBorder('common')).toBe(RARITY_BORDER.common);
    expect(rarityBorder(null)).toBe(RARITY_BORDER.common);
    expect(rarityBorder('mystery')).toBe(RARITY_BORDER.common);
  });
});

describe('wardrobeCardFrame (un-equipped cards stay neutral)', () => {
  it('never lets an un-equipped card carry a rarity glow or rarity colour', () => {
    for (const rarity of ['common', 'uncommon', 'rare', 'epic', 'legendary', 'defiant', 'sovereign']) {
      const frame = wardrobeCardFrame(false, rarity);
      expect(frame.fx).toBe('');
      expect(frame.border).toBe(IDLE_CARD_BORDER);
      expect(frame.background).toBe(IDLE_CARD_BACKGROUND);
      // The neutral hairline must not leak the tier's accent colour.
      expect(frame.border).not.toContain('rgba');
      expect(frame.border).not.toBe(rarityBorder(rarity));
    }
  });

  it('turns the animated glow and 2px rarity frame on only once equipped', () => {
    expect(wardrobeCardFrame(true, 'epic')).toEqual({
      fx: 'fx-card-epic',
      border: `2px solid ${rarityBorder('epic')}`,
      background: EQUIPPED_CARD_BACKGROUND,
    });
    expect(wardrobeCardFrame(true, 'legendary').fx).toBe('fx-card-legendary');
    expect(wardrobeCardFrame(true, 'sovereign').fx).toBe('fx-card-sovereign');
    expect(wardrobeCardFrame(true, 'legendary').border).toContain('2px solid');
  });

  it('still frames a low tier card when equipped, without inventing a glow', () => {
    const common = wardrobeCardFrame(true, 'common');
    expect(common.fx).toBe('');
    expect(common.border).toBe(`2px solid ${rarityBorder('common')}`);
    expect(wardrobeCardFrame(true, 'rare').fx).toBe('');
  });
});
