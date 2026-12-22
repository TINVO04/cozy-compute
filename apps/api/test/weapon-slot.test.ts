import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, createHarness, makeEligible, register, type Harness } from './harness.js';

/**
 * Task 60 — one weapon in the main hand. The six bespoke shop swords ("Vác kiếm") present
 * through the pack's own sword sheets, and the shop sword slot and the LPC `weapon` layer are
 * strictly mutually exclusive: whichever write lands last owns the main hand.
 */
let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});

describe('Task 60 unified weapon slot', () => {
  it('equipping a shop sword clears the packed weapon and reads back as its mapped LPC sword', async () => {
    const p = await register(h);
    await makeEligible(h, p.id, 10_000);
    const buy = await api(h, 'POST', '/shop/buy', {
      token: p.token,
      headers: { 'idempotency-key': 'weapon-slot-iron' },
      body: { itemId: 'sword_iron', price: 0 },
    });
    expect(buy.status).toBe(200);
    const equip = await api<{ appearance: { sword: string | null; lpc: { weapon: string | null } } }>(
      h,
      'POST',
      '/inventory/equip',
      { token: p.token, body: { itemId: 'sword_iron', slot: 'sword' } },
    );
    expect(equip.status).toBe(200);
    expect(equip.body.appearance.sword).toBe('sword_iron');
    // The shop sword presents through the pack sheets (so carry/combat are authentic pack art).
    expect(equip.body.appearance.lpc.weapon).toBe('weapons/sword/weapon_sword_longsword');
  });

  it('a profile write echoing the mapped sword keeps the inventory item authoritative', async () => {
    const p = await register(h);
    await api(h, 'POST', '/inventory/equip', {
      token: p.token,
      body: { itemId: 'sword_training', slot: 'sword' },
    });
    const save = await api<{
      appearance: { sword: string | null; lpc: { weapon: string | null; body: string } };
    }>(h, 'PUT', '/me/profile', {
      token: p.token,
      body: {
        appearance: {
          skin: 1,
          hairStyle: 'short',
          hairColor: 1,
          baseTop: 0,
          lpc: { body: 'male', weapon: 'weapons/sword/weapon_sword_arming' },
        },
      },
    });
    expect(save.status).toBe(200);
    // No dual wielding: the shop sword stays, and the mapped id is presentation, not ownership.
    expect(save.body.appearance.sword).toBe('sword_training');
  });

  it('writing a different LPC weapon unequips the shop sword — last write wins', async () => {
    const p = await register(h);
    await api(h, 'POST', '/inventory/equip', {
      token: p.token,
      body: { itemId: 'sword_training', slot: 'sword' },
    });
    const save = await api<{ appearance: { sword: string | null; lpc: { weapon: string | null } } }>(
      h,
      'PUT',
      '/me/profile',
      {
        token: p.token,
        body: {
          appearance: {
            skin: 1,
            hairStyle: 'short',
            hairColor: 1,
            baseTop: 0,
            lpc: { body: 'male', weapon: 'weapons/magic/weapon_magic_simple' },
          },
        },
      },
    );
    expect(save.status).toBe(200);
    expect(save.body.appearance.sword).toBeNull();
    // gateOwnedLpc strips the unowned item from the profile, but the shop sword is already gone.
    expect(save.body.appearance.lpc.weapon).toBeNull();

    // Re-equipping the shop sword after the LPC weapon clears the packed weapon again.
    const reEquip = await api<{ appearance: { sword: string | null; lpc: { weapon: string | null } } }>(
      h,
      'POST',
      '/inventory/equip',
      { token: p.token, body: { itemId: 'sword_training', slot: 'sword' } },
    );
    expect(reEquip.status).toBe(200);
    expect(reEquip.body.appearance.sword).toBe('sword_training');
    expect(reEquip.body.appearance.lpc.weapon).toBe('weapons/sword/weapon_sword_arming');
  });
});
