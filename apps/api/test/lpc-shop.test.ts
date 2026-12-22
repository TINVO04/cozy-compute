import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_LPC, LPC_SHOP_BY_ID, LPC_SHOP_ITEMS } from '@cozy/game-data';
import { api, createHarness, makeEligible, register, type Harness } from './harness.js';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});

const buyLpc = (token: string, itemId: string, key: string) =>
  api(h, 'POST', '/lpc/purchase', {
    token,
    body: { itemId },
    headers: { 'idempotency-key': key },
  });

const saveLook = (token: string, appearance: Record<string, unknown>) =>
  api(h, 'PUT', '/me/profile', { token, body: { appearance, statusText: '' } });

describe('LPC cosmetics shop', () => {
  it('grants all LPC and clothing wardrobe items through the non-production test endpoint', async () => {
    const p = await register(h);
    const res = await api(h, 'POST', '/me/grant-all-wardrobe', { token: p.token });
    expect(res.status).toBe(200);
    expect(res.body.grantedLpcCount).toBe(622);
    expect(res.body.grantedClothingCount).toBeGreaterThan(0);
    expect(res.body.appearance.lpcOwned).toHaveLength(622);
    expect(new Set(res.body.appearance.lpcOwned).size).toBe(622);

    const shop = (await api(h, 'GET', '/shop', { token: p.token })).body as {
      type: string;
      owned: number;
    }[];
    expect(shop.filter((item) => item.type === 'clothing' && item.owned > 0).length).toBeGreaterThan(0);
    // Test unlocking also grants every fishing rod and sword into the inventory.
    const rods = shop.filter((item) => item.type === 'rod');
    expect(rods.length).toBeGreaterThan(0);
    expect(rods.every((item) => item.owned > 0)).toBe(true);
    expect(shop.filter((item) => item.type === 'sword' && item.owned > 0)).toHaveLength(6);
  });

  it('sells a layered cosmetic once, deducts its price, and records ownership', async () => {
    const p = await register(h);
    const item = LPC_SHOP_ITEMS.find((i) => i.slot === 'shoes' && i.price <= 300)!;
    const res = await buyLpc(p.token, item.id, 'lpc-shoes-0001');
    expect(res.status).toBe(200);
    expect(res.body.balances.coin).toBe(300 - item.price);
    expect(res.body.appearance.lpcOwned).toContain(item.id);
  });

  it('is idempotent: replaying the same key never double-charges', async () => {
    const p = await register(h);
    const item = LPC_SHOP_ITEMS.find((i) => i.price <= 300)!;
    const [a, b] = await Promise.all([
      buyLpc(p.token, item.id, 'lpc-idem-0001'),
      buyLpc(p.token, item.id, 'lpc-idem-0001'),
    ]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    const me = await api(h, 'GET', '/me', { token: p.token });
    expect(me.body.balances.coin).toBe(300 - item.price);
    expect(me.body.appearance.lpcOwned).toEqual([item.id]);
  });

  it('keeps every one of the 622 eligible catalogue items purchasable through the LPC purchase flow', async () => {
    const p = await register(h);
    const total = LPC_SHOP_ITEMS.reduce((sum, i) => sum + i.price, 0);
    const start = (await api(h, 'GET', '/me', { token: p.token })).body.balances.coin as number;
    await makeEligible(h, p.id, total + 5_000);
    expect(Object.keys(LPC_SHOP_BY_ID)).toHaveLength(622);

    for (const [index, item] of LPC_SHOP_ITEMS.entries()) {
      const res = await buyLpc(p.token, item.id, `lpc-all-${index}`);
      expect(res.status, item.id).toBe(200);
    }

    const me = await api(h, 'GET', '/me', { token: p.token });
    expect(me.body.appearance.lpcOwned).toHaveLength(622);
    expect(new Set(me.body.appearance.lpcOwned).size).toBe(622);
    expect(me.body.balances.coin).toBe(start + 5_000);
  }, 120_000);

  it('rejects catalogue ids that do not exist', async () => {
    const p = await register(h);
    const res = await buyLpc(p.token, 'hair/not/a/thing', 'lpc-bad-0001');
    expect(res.status).toBe(404);
  });

  it('refuses a purchase the player cannot afford and does not grant ownership', async () => {
    const p = await register(h);
    const pricey = LPC_SHOP_ITEMS.reduce((max, i) => (i.price > max.price ? i : max));
    const res = await buyLpc(p.token, pricey.id, 'lpc-broke-0001');
    expect(res.status).toBeGreaterThanOrEqual(400);
    const me = await api(h, 'GET', '/me', { token: p.token });
    expect(me.body.balances.coin).toBe(300);
    expect(me.body.appearance.lpcOwned).toEqual([]);
  });

  it('strips a paid layer the player has not bought', async () => {
    const p = await register(h);
    const hat = LPC_SHOP_ITEMS.find((i) => i.slot === 'hat')!;
    const res = await saveLook(p.token, { lpc: { ...DEFAULT_LPC, hat: hat.id } });
    expect(res.status).toBe(200);
    expect(res.body.appearance.lpc.hat).toBeNull();
  });

  it('keeps a paid layer the player has bought', async () => {
    const p = await register(h);
    const hat = LPC_SHOP_ITEMS.find((i) => i.slot === 'hat' && i.price <= 300)!;
    await buyLpc(p.token, hat.id, 'lpc-hat-0001');
    const res = await saveLook(p.token, { lpc: { ...DEFAULT_LPC, hat: hat.id } });
    expect(res.status).toBe(200);
    expect(res.body.appearance.lpc.hat).toBe(hat.id);
  });

  it('cannot be tricked into ownership by writing lpcOwned through /me/profile', async () => {
    const p = await register(h);
    const item = LPC_SHOP_ITEMS.find((i) => i.slot === 'top')!;
    const res = await saveLook(p.token, {
      lpc: { ...DEFAULT_LPC, top: item.id },
      lpcOwned: [item.id],
    });
    expect(res.status).toBe(200);
    expect(res.body.appearance.lpcOwned).toEqual([]);
    expect(res.body.appearance.lpc.top).toBeNull();
  });
});
