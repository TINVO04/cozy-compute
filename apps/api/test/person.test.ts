import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ITEM_SEEDS, starterPerson, wearItemId, type Appearance } from '@cozy/game-data';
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
});
