import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ITEM_SEEDS, starterPerson, type Appearance } from '@cozy/game-data';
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
      wear: ['ao-hoodie', 'quan-nam', 'vay-hong', 'nope'],
    };
    const saved = await api<Me>(h, 'PUT', '/me/profile', {
      token: p.token,
      body: { appearance: { ...plain, person } },
    });
    expect(saved.status).toBe(200);
    const read = (await api<Me>(h, 'GET', '/me', { token: p.token })).body.appearance.person!;
    expect(read).toEqual(saved.body.appearance.person);
    expect(read).toMatchObject({ build: 'nam', colors: { hair: 2, eyes: 1, skin: null } });
    // A dress is for everyone and replaces top and trousers; made-up clothes do not exist.
    expect(read.wear).toEqual(['vay-hong']);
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
      if (slot === 'back') expect(buy.status, id).toBe(200);
      else {
        expect(buy.status, id).toBe(400);
        expect(JSON.stringify(buy.body), id).toContain('not_for_sale');
      }
    }
  });
});
