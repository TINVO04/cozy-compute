import { DEFAULT_APPEARANCE, ITEM_SEEDS, PERSON_WEAR, starterPerson } from '@cozy/game-data';
import { expect, it } from 'vitest';
import type { ShopItem } from './api';
import { atCounter, fitting, stockFor, viewFor } from './boutique';
import { FREE_WEAR, closetOf, equippedDraft, pick } from './closet';

const shop = ITEM_SEEDS.map((i) => {
  const equipped = ['hat_antlers', 'back_wings_angel', 'neck_headphones'].includes(i.id);
  return {
    ...i,
    slot: i.slot ?? null,
    price: i.coinPrice,
    owned: equipped ? 1 : 0,
    equipped,
    enabled: true,
  } as unknown as ShopItem;
});
const all = closetOf(shop, FREE_WEAR);
const stock = stockFor(all, 'clothing');
const item = (id: string) => stock.find((i) => (i.garment ?? i.id) === id)!;

it('shows the wardrobe layers but keeps magical items and weapons off the ordinary shelves', () => {
  expect(stock.filter((i) => i.garment)).toHaveLength(PERSON_WEAR.length);
  expect(stock.some((i) => i.drawer === 'rod' || i.drawer === 'sword' || i.id === 'back_wings_angel')).toBe(
    false,
  );
  expect(stockFor(all, 'mystic').some((i) => i.id === 'back_wings_angel')).toBe(true);
  expect(atCounter(item('hat_antlers'), 'noel')).toBe(true);
  expect(viewFor(item('hat_antlers'))).toBe('face');
  expect(viewFor(item('back_pack'))).toBe('back');
  expect(viewFor(item('giay-chay'))).toBe('feet');
});
for (const build of ['nam', 'nu'] as const)
  it('layers trials, keeping the face, dye and other-shop gear: ' + build, () => {
    const person = starterPerson(build);
    person.hair = 'bui-may';
    person.colors.hair = 11;
    person.face.jaw = 0.3;
    const saved = equippedDraft({ id: 'player', appearance: { ...DEFAULT_APPEARANCE, person } }, shop);
    const socks = pick(saved, item('tat-tennis'), all);
    const shoes = pick(socks, item('giay-chay'), all);
    expect(shoes.look).toMatchObject({
      ...person,
      wear: expect.arrayContaining(['tat-tennis', 'giay-chay']),
    });
    expect(fitting(saved, shoes, all)).toMatchObject({ canApply: true, total: 0 });
    const earrings = item('ears_star_drop');
    const trial = pick(shoes, earrings, all);
    expect(trial.items.sort()).toEqual(['back_wings_angel', 'ears_star_drop', 'hat_antlers']);
    expect(saved.items).toContain('neck_headphones');
    expect(fitting(saved, trial, all)).toMatchObject({
      canApply: false,
      total: earrings.price,
      missing: [earrings],
    });
    const purchased = closetOf(
      shop.map((i) => (i.id === earrings.id ? { ...i, owned: 1 } : i)),
      FREE_WEAR,
    );
    expect(fitting(saved, trial, purchased).canApply).toBe(true);
    expect(fitting(saved, saved, purchased).changed).toBe(false);
  });
