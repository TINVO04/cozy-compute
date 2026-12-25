import { ITEM_SEEDS, PERSON_WEAR, starterPerson } from '@cozy/game-data';
import { describe, expect, it } from 'vitest';
import type { ShopItem } from './api';
import { ALL, closetOf, isOn, matches, plain, type Draft } from './closet';

const shop = ITEM_SEEDS.map(
  (i) =>
    ({
      ...i,
      slot: i.slot ?? null,
      price: i.coinPrice,
      owned: i.id === 'hat_santa' ? 1 : 0,
      equipped: false,
      enabled: true,
      wished: false,
    }) as unknown as ShopItem,
);
const items = closetOf(
  shop,
  PERSON_WEAR.filter((w) => !w.sold),
);
const draft: Draft = { look: starterPerson('nu'), items: ['hat_santa'], sword: null, rod: null };

describe('the wardrobe', () => {
  it('holds everything that can be worn or carried, and nothing else', () => {
    expect(items.some((i) => i.id.startsWith('furn_') || i.id.startsWith('boat_'))).toBe(false);
    // The old flat shirts have no 3D version.
    expect(items.some((i) => i.id.startsWith('top_'))).toBe(false);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
  });

  it('finds things without accents, by name, kind and occasion', () => {
    expect(plain('Đuôi Hồ Ly')).toBe('duoi ho ly');
    const found = (text: string) => matches(items, { ...ALL, having: 'all', text }, draft).map((i) => i.id);
    expect(found('mu ong gia')).toEqual(['hat_santa']);
    expect(found('noel')).toContain('neck_fairy_lights');
    expect(found('cung')).toContain('bow_hunter');
    expect(found('khong co gi')).toEqual([]);
  });

  it('filters by occasion and by rarity', () => {
    const some = (by: Partial<typeof ALL>) => matches(items, { ...ALL, having: 'all', ...by }, draft);
    const noel = some({ theme: 'noel' }).map((i) => i.id);
    expect(noel).toEqual(expect.arrayContaining(['hat_santa', 'wear_ao-noel']));
    expect(noel).not.toContain('neck_scarf');
    const rare = some({ rarity: 'defiant' });
    expect(rare.map((i) => i.id)).toContain('spear_dragon');
    expect(rare.every((i) => i.rarity === 'defiant')).toBe(true);
  });

  it('tells what is owned, worn and still to be had', () => {
    const ids = (having: 'mine' | 'on' | 'new') => matches(items, { ...ALL, having }, draft).map((i) => i.id);
    expect(ids('mine')).toContain('hat_santa');
    expect(ids('new')).not.toContain('hat_santa');
    expect(ids('on')).toEqual(
      expect.arrayContaining(['hat_santa', ...draft.look.wear.map((w) => `wear_${w}`)]),
    );
    expect(
      isOn(
        items.find((i) => i.id === 'hat_elf')!,
        draft,
      ),
    ).toBe(false);
  });

  it('says where a thing is sold when it is not here', () => {
    const only = (id: string) => items.find((i) => i.id === id)!.only;
    expect(only('spear_iron')).toMatch(/lò rèn/);
    expect(only('back_wings_angel')).toMatch(/Huyền Huyễn/);
    expect(only('neck_scarf')).toBeUndefined();
  });
});
