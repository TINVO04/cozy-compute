import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ITEM_SEEDS, starterPerson, wearItemId, type Appearance, type Outfit } from '@cozy/game-data';
import { seedReferenceData } from '../src/migrate.js';
import { api, createHarness, makeEligible, register, type Harness } from './harness.js';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});

type Me = { appearance: Appearance };
const plain = { skin: 1, hairStyle: 'short', hairColor: 1, baseTop: 0 };

describe('the player’s own character', () => {
  it('saves separate socks and shoes with a purchased accessory and restores all five garments', async () => {
    const { token, id } = await register(h);
    await makeEligible(h, id, 1000);
    const wear = ['ao-bong-ro', 'short-ro', 'tat-ro', 'giay-san-dau', 'gang-mo-to'];
    const person = { ...starterPerson('nam'), wear };
    const body = { person, items: ['face_visor'] };
    expect((await api(h, 'PUT', '/me/look', { token, body })).status).toBe(404);
    const buy = await api(h, 'POST', '/shop/buy', {
      token,
      headers: { 'idempotency-key': 'studio-court-visor' },
      body: { itemId: 'face_visor', quantity: 1 },
    });
    expect(buy.status).toBe(200);
    expect((await api(h, 'PUT', '/me/look', { token, body })).status).toBe(200);
    expect((await api(h, 'PUT', '/outfits/1', { token, body: { name: 'Sân bóng' } })).status).toBe(200);
    const next = starterPerson('nu');
    expect((await api(h, 'PUT', '/me/look', { token, body: { person: next, items: [] } })).status).toBe(200);
    const back = await api<Me>(h, 'POST', '/outfits/1/wear', { token });
    expect(back.body.appearance.person).toEqual({ ...next, wear: [...wear].sort() });
    expect(back.body.appearance.face).toEqual(ITEM_SEEDS.find((i) => i.id === 'face_visor')!.sprite);
  });
  it('restores gloves, a watch and a handheld item without reverting the face or granting unowned items', async () => {
    const p = await register(h);
    const token = p.token;
    await makeEligible(h, p.id, 10000);
    const items = ['wrist_watch', 'hand_cane'];
    const person = { ...starterPerson('nu'), wear: ['vest-dem', 'quan-tay', 'gang-tay', 'cao-got'] };
    const save = () => api<Me>(h, 'PUT', '/me/look', { token, body: { person, items } });
    expect((await save()).status).toBe(404);
    for (const itemId of items)
      expect(
        (
          await api(h, 'POST', '/shop/buy', {
            token,
            headers: { 'idempotency-key': 'studio-' + itemId },
            body: { itemId, quantity: 1 },
          })
        ).status,
      ).toBe(200);
    expect((await save()).status).toBe(200);
    expect((await api(h, 'PUT', '/outfits/2', { token, body: { name: 'Đêm Noel' } })).status).toBe(200);
    const next = starterPerson('nam');
    next.hair = 'duoi-ngua';
    next.colors.hair = 11;
    next.face.jaw = 0.2;
    next.colors.skin = 2;
    expect((await api(h, 'PUT', '/me/look', { token, body: { person: next, items: [] } })).status).toBe(200);
    const back = await api<Me>(h, 'POST', '/outfits/2/wear', { token });
    expect(back.body.appearance.person).toEqual({ ...next, wear: [...person.wear].sort() });
    expect(back.body.appearance.extras).toEqual(
      items.map((id) => ITEM_SEEDS.find((i) => i.id === id)!.sprite),
    );
  });
  it('is saved, cleaned and read back, and starts out empty', async () => {
    const p = await register(h);
    expect((await api<Me>(h, 'GET', '/me', { token: p.token })).body.appearance.person ?? null).toBeNull();

    const person = {
      ...starterPerson('nam'),
      colors: { hair: 2, eyes: 1, skin: 99 },
      wear: ['ao-hoodie', 'quan-nam', 'chan-vay', 'nope'],
    };
    const saved = await api<Me>(h, 'PUT', '/me/profile', {
      token: p.token,
      body: { appearance: { ...plain, person } },
    });
    expect(saved.status).toBe(200);
    const read = (await api<Me>(h, 'GET', '/me', { token: p.token })).body.appearance.person!;
    expect(read).toEqual(saved.body.appearance.person);
    expect(read).toMatchObject({ build: 'nam', colors: { hair: 2, eyes: 1, skin: null } });
    // A skirt is for everyone and replaces the trousers; made-up clothes do not exist.
    expect(read.wear).toEqual(['ao-hoodie', 'chan-vay']);
  });

  it('keeps the sword a player carries when the character is saved', async () => {
    const p = await register(h);
    await api(h, 'POST', '/inventory/equip', {
      token: p.token,
      body: { itemId: 'sword_training', slot: 'sword' },
    });
    const saved = await api<Me>(h, 'PUT', '/me/profile', {
      token: p.token,
      body: { appearance: { ...plain, person: starterPerson('nu'), sword: 'sword_flame' } },
    });
    expect(saved.body.appearance.sword).toBe('sword_training');
    expect(saved.body.appearance.person?.build).toBe('nu');
  });

  it('dresses nobody in clothes they have not bought', async () => {
    const p = await register(h);
    await makeEligible(h, p.id, 10_000);
    const save = (wear: string[]) =>
      api<Me & { error?: { code: string } }>(h, 'PUT', '/me/profile', {
        token: p.token,
        body: { appearance: { ...plain, person: { ...starterPerson('nu'), wear } } },
      });
    const refused = await save(['vay-hong']);
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.body)).toContain('Váy hồng');
    expect((await api<Me>(h, 'GET', '/me', { token: p.token })).body.appearance.person ?? null).toBeNull();

    const buy = (key: string) =>
      api(h, 'POST', '/shop/buy', {
        token: p.token,
        headers: { 'idempotency-key': key },
        body: { itemId: wearItemId('vay-hong'), quantity: 1 },
      });
    expect((await buy('dress-first')).status).toBe(200);
    expect((await buy('dress-again')).status).toBe(409);
    expect((await save(['vay-hong'])).body.appearance.person?.wear).toEqual(['vay-hong']);
    // Bought is bought: off and on again.
    expect((await save(['ao-len-nu', 'chan-vay'])).status).toBe(200);
    expect((await save(['vay-hong', 'giay-hong'])).status).toBe(400);
    expect((await save(['vay-hong'])).status).toBe(200);
  });

  it('leaves players the clothes they wore before those had a price', async () => {
    const p = await register(h);
    const save = (wear: string[]) =>
      api<Me>(h, 'PUT', '/me/profile', {
        token: p.token,
        body: { appearance: { ...plain, person: { ...starterPerson('nu'), wear } } },
      });
    await h.ctx.db.query('UPDATE profiles SET appearance = $2 WHERE user_id = $1', [
      p.id,
      JSON.stringify({ ...plain, person: { ...starterPerson('nu'), wear: ['vay-xanh'] } }),
    ]);
    expect((await save(['ao-len-nu', 'chan-vay'])).status).toBe(200);
    expect((await save(['vay-xanh'])).status).toBe(200);
    expect((await save(['vay-hong'])).status).toBe(400);
  });

  it('shows hats and glasses that were bought and put on', async () => {
    const p = await register(h);
    await makeEligible(h, p.id, 10_000);
    for (const [slot, itemId] of [
      ['hat', 'hat_beanie_plum'],
      ['face', 'face_glasses'],
    ] as const) {
      const equip = () => api<Me>(h, 'POST', '/inventory/equip', { token: p.token, body: { slot, itemId } });
      expect((await equip()).status).toBe(404);
      await api(h, 'POST', '/shop/buy', {
        token: p.token,
        headers: { 'idempotency-key': itemId },
        body: { itemId, quantity: 1 },
      });
      expect((await equip()).body.appearance[slot]).toBe(ITEM_SEEDS.find((i) => i.id === itemId)!.sprite);
    }
  });

  it('does not sell clothes that the new characters cannot show', async () => {
    const p = await register(h);
    await makeEligible(h, p.id, 100_000);
    for (const slot of ['hat', 'top', 'face', 'back']) {
      const id = ITEM_SEEDS.find((i) => i.type === 'clothing' && i.slot === slot)!.id;
      const buy = await api<{ error?: { code: string } }>(h, 'POST', '/shop/buy', {
        token: p.token,
        headers: { 'idempotency-key': `person-${slot}` },
        body: { itemId: id, price: 0 },
      });
      if (slot !== 'top') expect(buy.status, id).toBe(200);
      else {
        expect(buy.status, id).toBe(400);
        expect(JSON.stringify(buy.body), id).toContain('not_for_sale');
      }
    }
  });

  it('wears one thing in every place, and saves a whole look at once', async () => {
    const p = await register(h);
    const give = (...ids: string[]) =>
      h.ctx.db.query(
        'INSERT INTO inventory_items (user_id, item_id, quantity) SELECT $1, unnest($2::text[]), 1 ON CONFLICT DO NOTHING',
        [p.id, ids],
      );
    await give('hat_santa', 'hat_elf', 'ears_hoops', 'neck_scarf', 'mouth_santa_beard', 'back_cape');
    const look = (items: string[], more = {}) =>
      api<Me>(h, 'PUT', '/me/look', {
        token: p.token,
        body: { person: starterPerson('nu'), items, sword: null, rod: null, ...more },
      });
    const all = await look(['hat_santa', 'ears_hoops', 'neck_scarf', 'back_cape']);
    expect(all.status).toBe(200);
    expect(all.body.appearance).toMatchObject({
      hat: 'santa:#d2232a',
      back: 'cape:#3f5d8a',
      extras: ['hoops:#f2c14e', 'scarf:#c2553d'],
    });
    // Another hat takes the place of the first; the beard hides the scarf, the rest stays on.
    const put = (itemId: string, slot: string) =>
      api<Me>(h, 'POST', '/inventory/equip', { token: p.token, body: { itemId, slot } });
    expect((await put('hat_elf', 'hat')).body.appearance.hat).toBe('elf:#2f8f4e');
    expect((await put('mouth_santa_beard', 'mouth')).body.appearance.extras).toEqual([
      'santa_beard:#ffffff',
      'hoops:#f2c14e',
    ]);
    // What is not owned stays in the shop, and nothing of the look is saved.
    expect((await look(['neck_pearls'])).status).toBe(404);
    expect((await look([], { sword: 'spear_dragon' })).status).toBe(404);
    expect((await api<Me>(h, 'GET', '/me', { token: p.token })).body.appearance.hat).toBe('elf:#2f8f4e');
    const bare = await api<Me>(h, 'POST', '/inventory/undress', { token: p.token });
    expect(bare.body.appearance).toMatchObject({ hat: null, back: null, extras: [] });
  });

  it('leaves the weapon in hand alone unless another one is chosen', async () => {
    const p = await register(h);
    // An older account: the sword is on the cave record and nowhere else.
    await h.ctx.db.query("INSERT INTO cave_accounts (user_id, weapon) VALUES ($1, 'frost')", [p.id]);
    const inHand = async () =>
      (await h.ctx.db.query('SELECT weapon FROM cave_accounts WHERE user_id = $1', [p.id])).rows[0]!.weapon;
    const save = (more: object) =>
      api<Me>(h, 'PUT', '/me/look', {
        token: p.token,
        body: { person: starterPerson('nu'), items: [], ...more },
      });
    expect((await save({ sword: null, rod: null })).status).toBe(200);
    expect(await inHand()).toBe('frost');
    // Another one is taken up: the first goes into the bag, and can be taken up again.
    expect((await save({ sword: 'sword_training' })).status).toBe(200);
    expect(await inHand()).toBe('training');
    expect((await save({ sword: 'sword_frost' })).status).toBe(200);
    // A wardrobe that says nothing of weapon and rod changes neither.
    expect((await save({})).body.appearance.sword).toBe('sword_frost');
    expect(await inHand()).toBe('frost');
  });

  it('moves accessories to their new places even when two of them want the same one', async () => {
    const p = await register(h);
    await h.ctx.db.query(
      `INSERT INTO inventory_items (user_id, item_id, quantity, equipped_slot)
       VALUES ($1, 'hat_halo_angel', 1, 'hat'), ($1, 'back_sparkle_aura', 1, 'back')`,
      [p.id],
    );
    await seedReferenceData(h.ctx.db);
    const worn = await h.ctx.db.query(
      'SELECT equipped_slot FROM inventory_items WHERE user_id = $1 AND equipped_slot IS NOT NULL',
      [p.id],
    );
    expect(worn.rows).toEqual([{ equipped_slot: 'aura' }]);
  });

  it('puts outfits away and changes into them again', async () => {
    const [p, other] = [await register(h), await register(h)];
    await h.ctx.db.query(
      "INSERT INTO inventory_items (user_id, item_id, quantity) VALUES ($1, 'ears_hoops', 1), ($1, 'neck_scarf', 1)",
      [p.id],
    );
    const save = (wear: string[], items: string[]) =>
      api<Me>(h, 'PUT', '/me/look', {
        token: p.token,
        body: { person: { ...starterPerson('nam'), wear }, items, sword: null, rod: null },
      });
    await save(['ao-hoodie', 'quan-nam'], ['ears_hoops']);
    const kept = await api<Outfit[]>(h, 'PUT', '/outfits/1', { token: p.token, body: { name: 'Đi chơi' } });
    expect(kept.body).toEqual([
      { slot: 1, name: 'Đi chơi', wear: ['ao-hoodie', 'quan-nam'], items: ['ears_hoops'] },
    ]);
    await save(['ao-len-nu', 'chan-vay'], ['neck_scarf']);
    const back = await api<Me & { items: string[] }>(h, 'POST', '/outfits/1/wear', { token: p.token });
    expect(back.body.items).toEqual(['ears_hoops']);
    expect(back.body.appearance.person?.wear).toEqual(['ao-hoodie', 'quan-nam']);
    expect(back.body.appearance.extras).toEqual(['hoops:#f2c14e']);
    // Lost in the meantime: it is simply left out.
    await h.ctx.db.query("DELETE FROM inventory_items WHERE user_id = $1 AND item_id = 'ears_hoops'", [p.id]);
    const without = await api<Me & { items: string[] }>(h, 'POST', '/outfits/1/wear', { token: p.token });
    expect(without.status).toBe(200);
    expect(without.body.items).toEqual([]);
    expect(without.body.appearance.extras).toEqual([]);
    // Asked for in the wrong place, nothing is put on and nothing comes off.
    await save(['ao-hoodie', 'quan-nam'], ['neck_scarf']);
    const wrong = await api(h, 'POST', '/inventory/equip', {
      token: p.token,
      body: { slot: 'hat', itemId: 'neck_scarf' },
    });
    expect(wrong.status).toBe(404);
    expect((await api<Me>(h, 'GET', '/me', { token: p.token })).body.appearance.extras).toHaveLength(1);
    // Nobody reaches into somebody else's wardrobe, and there are only so many shelves.
    expect((await api(h, 'POST', '/outfits/1/wear', { token: other.token })).status).toBe(404);
    expect((await api(h, 'PUT', '/outfits/13', { token: p.token, body: { name: 'x' } })).status).toBe(400);
    expect((await api<Outfit[]>(h, 'DELETE', '/outfits/1', { token: p.token })).body).toEqual([]);
  });

  it('sells weapons at the forge only', async () => {
    const p = await register(h);
    await makeEligible(h, p.id, 50_000);
    const r = await api<{ error: { code: string } }>(h, 'POST', '/shop/buy', {
      token: p.token,
      headers: { 'idempotency-key': 'spear-in-town' },
      body: { itemId: 'spear_iron', quantity: 1 },
    });
    expect(r.body.error.code).toBe('visit_forge');
  });
});
