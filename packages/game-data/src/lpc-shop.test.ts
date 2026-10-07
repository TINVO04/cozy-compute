import { describe, expect, it } from 'vitest';
import { DEFAULT_LPC, gateOwnedLpc, sanitizeLpcOwned } from './appearance.js';
import { isBasicLpc, LPC_BASIC, LPC_SHOP_BY_ID, LPC_SHOP_ITEMS } from './lpc-shop.js';

describe('LPC shop catalogue', () => {
  it('ships a non-empty, de-duplicated catalogue', () => {
    expect(LPC_SHOP_ITEMS.length).toBeGreaterThan(100);
    expect(new Set(LPC_SHOP_ITEMS.map((i) => i.id)).size).toBe(LPC_SHOP_ITEMS.length);
  });

  it('prices every item and only uses real slots and rarities', () => {
    const slots = new Set(['head', 'hair', 'top', 'pants', 'shoes', 'hat', 'face']);
    const rarities = new Set(['common', 'rare', 'epic', 'legendary']);
    for (const item of LPC_SHOP_ITEMS) {
      expect(item.price).toBeGreaterThan(0);
      expect(slots.has(item.slot)).toBe(true);
      expect(rarities.has(item.rarity)).toBe(true);
    }
  });

  it('never lists a basic item as purchasable', () => {
    const basic = new Set(Object.values(LPC_BASIC).flat());
    for (const item of LPC_SHOP_ITEMS) expect(basic.has(item.id)).toBe(false);
  });

  it('recognises free items and rejects unknown ids', () => {
    const [freeId] = LPC_BASIC.hair ?? [];
    expect(freeId).toBeTruthy();
    expect(isBasicLpc('hair', freeId)).toBe(true);
    expect(isBasicLpc('hair', null)).toBe(true);
    expect(isBasicLpc('hair', 'hair/does/not/exist')).toBe(false);
  });
});

describe('sanitizeLpcOwned', () => {
  it('keeps only ids the shop knows about', () => {
    const [paid] = LPC_SHOP_ITEMS;
    expect(paid).toBeTruthy();
    expect(sanitizeLpcOwned([paid!.id, 'nope/nope', 42, null])).toEqual([paid!.id]);
  });

  it('tolerates non-array input', () => {
    expect(sanitizeLpcOwned(null)).toEqual([]);
    expect(sanitizeLpcOwned('hack')).toEqual([]);
  });
});

describe('gateOwnedLpc', () => {
  const paid = LPC_SHOP_ITEMS.find((i) => i.slot === 'hat')!;

  it('strips a paid layer the player does not own', () => {
    const out = gateOwnedLpc({ ...DEFAULT_LPC, hat: paid.id }, []);
    expect(out.hat).toBeNull();
  });

  it('keeps a paid layer the player owns', () => {
    const out = gateOwnedLpc({ ...DEFAULT_LPC, hat: paid.id }, [paid.id]);
    expect(out.hat).toBe(paid.id);
  });

  it('always keeps free layers', () => {
    const freeHair = LPC_BASIC.hair![0]!;
    const out = gateOwnedLpc({ ...DEFAULT_LPC, hair: freeHair }, []);
    expect(out.hair).toBe(freeHair);
  });

  it('falls back to a default head when the equipped head is not owned', () => {
    const out = gateOwnedLpc({ ...DEFAULT_LPC, head: 'head/heads/human/heads_human_elf' }, []);
    expect(LPC_SHOP_BY_ID[out.head ?? ''] ?? null).toBeNull();
    expect(out.head).toBe(DEFAULT_LPC.head);
  });
});
