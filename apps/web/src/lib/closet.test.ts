import {
  ITEM_SEEDS,
  PERSON_WEAR,
  starterPerson,
  ITEM_THEMES,
  sanitizePerson,
  wearById,
} from '@cozy/game-data';
import { describe, expect, it } from 'vitest';
import { CATEGORIES, PAIRINGS, VARIANTS, chooseWear, tryPairing } from './fashion';
import type { ShopItem } from './api';
import {
  ALL,
  closetOf,
  isOn,
  matches,
  plain,
  previewSet,
  studioLooks,
  suggestions,
  type Draft,
} from './closet';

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
  it('layers socks under shoes and replaces only the selected layer on either build', () => {
    const socks = matches(items, { ...ALL, category: 'socks', text: 'vo tennis', style: 'active' }, draft);
    expect(socks.map((item) => item.garment)).toEqual(['tat-tennis']);
    expect(matches(items, { ...ALL, category: 'accessory', text: 'socks' }, draft)).toContain(socks[0]);
    for (const build of ['nu', 'nam'] as const) {
      const start = {
        ...draft,
        look: tryPairing(starterPerson(build), ['ao-bong-ro', 'short-ro', 'gang-mo-to']),
      };
      const kit = suggestions(start, items).find((s) => s.label === 'Vào sân')!;
      expect(kit.pieces.every((i) => i.price === null)).toBe(true);
      const on = previewSet(start, kit.pieces, items);
      expect(on.look.wear).toEqual(['ao-bong-ro', 'short-ro', 'gang-mo-to', 'tat-ro', 'giay-san-dau'].sort());
      const swap = previewSet(on, socks, items);
      expect(swap.items).toEqual(start.items);
      expect(swap.look.wear).toEqual(
        ['ao-bong-ro', 'short-ro', 'gang-mo-to', 'tat-tennis', 'giay-san-dau'].sort(),
      );
      const run = tryPairing(swap.look, ['giay-chay']);
      expect(sanitizePerson(run)).toEqual(run);
      expect(chooseWear(run.wear, 'tat-tennis')).toEqual(
        ['ao-bong-ro', 'short-ro', 'gang-mo-to', 'giay-chay'].sort(),
      );
    }
  });
  it('finds free menswear sets by season, name and style without changing the build', () => {
    const find = (filter: Partial<typeof ALL>) =>
      studioLooks(matches(items, { ...ALL, category: 'menswear', gender: 'nam', ...filter }, draft), items);
    expect(find({ text: 'tuxedo', style: 'smart' }).map((s) => s.id)).toEqual(['ao-le-phuc']);
    expect(find({ season: 'summer', text: 'bong ro' }).map((s) => s.id)).toEqual(['ao-bong-ro']);
    expect(find({ season: 'winter', text: 'bomber' })[0]?.pieces.map((i) => i.garment)).toEqual([
      'ao-bomber-reu',
      'quan-cargo',
    ]);
    expect(find({ gender: 'nu' })).toEqual([]);
  });
  it('offers complete free studio looks and keeps shoes, face and accessories on both builds', () => {
    const studio = matches(items, { ...ALL, category: 'studio' }, draft);
    const looks = studioLooks(studio, items);
    expect(new Set(looks.flatMap((l) => l.pieces))).toEqual(new Set(studio));
    for (const { pieces } of looks) {
      for (const build of ['nu', 'nam'] as const) {
        const start = {
          ...draft,
          look: tryPairing(starterPerson(build), ['dam-tim', 'xang-dan', 'gang-tay']),
        };
        const after = previewSet(start, pieces, items);
        const wear = ['xang-dan', 'gang-tay', ...pieces.map((i) => i.garment)].sort();
        expect(after).toEqual({ ...start, look: { ...start.look, wear } });
        expect(previewSet(after, pieces, items)).toEqual(after);
      }
    }
  });
  it('finds complete sets from a skirt or a look name but never offers a missing half', () => {
    const lookup = (text: string) => matches(items, { ...ALL, category: 'studio', text }, draft);
    const skirt = lookup('xep ly cacao');
    expect(studioLooks(skirt, items).map((s) => s.id)).toEqual(['ao-cardigan-kem']);
    expect(
      studioLooks(
        skirt,
        items.filter((i) => i.garment !== 'ao-cardigan-kem'),
      ),
    ).toEqual([]);
    expect(studioLooks(lookup('khoi bac'), items)[0]?.pieces.map((i) => i.garment)).toEqual([
      'ao-bolero',
      'chan-vay-khoi',
    ]);
  });
  it('supplies free long trousers only when choosing an áo dài without long trousers', () => {
    for (const top of ['ao-dai', 'ao-tet']) {
      for (const bottom of ['chan-vay', 'quan-boi', 'quan-short', 'dam-satin', 'bikini']) {
        const next = chooseWear([bottom, 'giay-nau-nu', 'gang-tay'], top);
        expect(next.sort()).toEqual([top, 'quan-lua-nga', 'giay-nau-nu', 'gang-tay'].sort());
        expect(chooseWear(next, 'quan-lua-do')).toContain('quan-lua-do');
      }
      for (const bottom of ['quan-lua-den', 'quan-lua-do', 'quan-nam', 'quan-jean'])
        expect(chooseWear([bottom], top)).toEqual([bottom, top]);
      expect(chooseWear(['chan-vay', top], top)).toEqual(['chan-vay']);
    }
    expect(wearById.get('quan-lua-nga')?.sold).toBeUndefined();
  });
  it('offers combinations for every top, including complete accessory previews without changing unrelated slots', () => {
    for (const w of PERSON_WEAR.filter((w) => w.slots.includes('ao')))
      expect(PAIRINGS[w.id], w.id).toBeDefined();
    for (const [top, sets] of Object.entries(VARIANTS)) {
      expect(PAIRINGS[top], top).toBeDefined();
      const start = { ...draft, look: tryPairing(draft.look, [top]), rod: 'rod_bamboo', sword: 'sword_iron' };
      for (const [label, ...ids] of sets) {
        const parts = ids.map((id) => items.find((i) => (i.garment ?? i.id) === id)!);
        expect(parts.every(Boolean), label + ': ' + ids.join(',')).toBe(true);
        const after = previewSet(start, parts, items);
        expect(
          parts.every((i) => isOn(i, after)),
          label,
        ).toBe(true);
        expect(after.look.wear).toContain(top);
        expect(after).toMatchObject({
          sword: start.sword,
          rod: start.rod,
          look: { ...start.look, wear: after.look.wear },
        });
        expect(previewSet(after, parts, items)).toEqual(after);
        expect(sanitizePerson(after.look)).toEqual(after.look);
      }
    }
  });
  it('keeps partial sets available, and replaces only conflicting accessories when previewing', () => {
    const start = { ...draft, look: tryPairing(draft.look, ['bikini']), items: ['hat_santa', 'ears_jade'] };
    const limited = items.filter((i) => i.id !== 'face_shades');
    const set = suggestions(start, limited).find((s) => s.label === 'Nắng hè')!;
    expect(set.pieces.map((i) => i.id)).toEqual(['wear_xang-dan', 'hat_straw_summer']);
    const result = previewSet(start, set.pieces, limited);
    expect(result.items).toEqual(['ears_jade', 'hat_straw_summer']);
    expect(start.items).toEqual(['hat_santa', 'ears_jade']);
    expect(suggestions(result, limited).some((s) => s.label === 'Nắng hè')).toBe(false);
  });
  it('finds evening wear by the displayed style, without hidden promotional labels', () => {
    const byWord = matches(items, { ...ALL, text: 'dự tiệc' }, draft);
    expect(byWord).toEqual(matches(items, { ...ALL, style: 'glam' }, draft));
    expect(byWord.map((i) => i.garment)).toEqual(
      expect.arrayContaining(['dam-nhung', 'dam-lua-cheo', 'ao-satin', 'dam-yem', 'dam-nhun']),
    );
    expect(matches(items, { ...ALL, text: 'sexy', having: 'all' }, draft)).toEqual([]);
    expect(matches(items, { ...ALL, text: 'quyến rũ', having: 'all' }, draft)).toEqual([]);
  });
  it('mixes the sleep sets as separates and keeps the chosen footwear', () => {
    const tops = matches(items, { ...ALL, category: 'sleep', text: 'hai dây' }, draft);
    expect(tops.map((i) => i.garment).sort()).toEqual(['ao-day-hoa', 'ao-day-no']);
    for (const [top, shorts] of [
      ['ao-day-no', 'short-caro'],
      ['ao-day-hoa', 'short-hoa'],
    ] as const) {
      const start = { ...draft, look: tryPairing(draft.look, [top]) };
      const pair = suggestions(start, items).find((s) => s.label === 'Cơ bản')!;
      expect(pair.pieces.map((i) => i.garment)).toEqual([shorts]);
      const next = previewSet(start, pair.pieces, items);
      expect(next.look.wear).toEqual([top, shorts, 'giay-nau-nu'].sort());
      expect(chooseWear(next.look.wear, 'ao-dai')).toContain('quan-lua-nga');
    }
  });
  it('finds every theme, free and sold pieces, and combines filters without changing identity', () => {
    const find = (filter: Partial<typeof ALL>) =>
      matches(items, { ...ALL, having: 'all', ...filter }, draft).map((i) => i.id);
    for (const theme of Object.keys(ITEM_THEMES) as (keyof typeof ITEM_THEMES)[])
      expect(find({ theme }).length, theme).toBeGreaterThan(0);
    for (const category of Object.keys(CATEGORIES) as (keyof typeof CATEGORIES)[])
      expect(find({ category }).length, category).toBeGreaterThan(0);
    expect(find({ category: 'work', text: 'grab' })).toEqual(['wear_tai-xe-xanh']);
    expect(find({ season: 'winter', theme: 'beach' })).toEqual([]);
    expect(
      find({ season: 'summer', theme: 'beach', category: 'swim', gender: 'nu', style: 'active' }),
    ).toContain('wear_bikini');
    expect(find({ gender: 'nam' })).not.toContain('wear_dam-tim');
    expect(find({ gender: 'both' })).toContain('wear_y-te');
    expect(find({ text: 'noel' })).not.toContain('wear_ao-tet');
    expect(items.filter((i) => i.garment && !i.fashion?.groups.length).map((i) => i.id)).toEqual([]);
  });
  it('offers only real outfits for both builds, does not toggle off a matching item or overwrite face and dyes', () => {
    for (const [id, rest] of Object.entries(PAIRINGS)) {
      for (const garment of [id, ...rest]) expect(wearById.has(garment), garment).toBe(true);
      for (const build of ['nu', 'nam'] as const) {
        const look = starterPerson(build);
        look.colors.skin = 2;
        look.face.jaw = 0.4;
        const next = tryPairing(look, [id, ...rest]);
        expect(next.wear).toEqual(expect.arrayContaining([id, ...rest]));
        expect(next).toEqual({ ...look, wear: next.wear });
        expect(tryPairing(next, rest)).toEqual(next);
        expect(sanitizePerson(next)).toEqual(next);
      }
    }
  });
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
