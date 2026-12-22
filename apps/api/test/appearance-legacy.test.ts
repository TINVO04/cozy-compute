// Task 73 — server-side sanitize of legacy appearance fields: a profile written
// with stale ids (renamed packs, dead slot keys, legacy sprite strings) must read
// back normalized WITHOUT resetting the clothing the player actually owns.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, createHarness, makeEligible, register, type Harness } from './harness.js';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});

describe('Task 73 legacy appearance sanitize', () => {
  it('normalizes legacy junk on write and preserves the owned clothing', async () => {
    const p = await register(h);
    const skin = 2;
    const hairColor = 6;
    const save = await api<{
      appearance: {
        skin: number;
        hairStyle: string;
        hairColor: number;
        baseTop: number;
        lpc: {
          weapon: string | null;
          tool: string | null;
          bodyPart: string | null;
          top: string | null;
        } | null;
        sword: string | null;
        rod: string | null;
        lpcOwned: string[];
      };
    }>(h, 'PUT', '/me/profile', {
      token: p.token,
      body: {
        appearance: {
          skin,
          hairStyle: 'long',
          hairColor,
          baseTop: 1,
          // Legacy junk a very old client (or an old DB row) could carry:
          sword: 'ancient',
          rod: 'wooden',
          lpc: {
            body: 'male',
            weapon: 'sword:ancient', // legacy bespoke sprite id (normalized below)
            tool: 'tools/tool_hammer_renamed_away', // unknown → null (safe fallback)
            bodyPart: 'body/body', // dead legacy slot key → null
            top: 'torso/shirts/torso_clothes_tunic', // free/basic id → kept
          },
          lpcOwned: ['body/body', 'nope/dead/id'], // claimed ownership is never honored by PUT
        },
      },
    });
    expect(save.status).toBe(200);
    const me = save.body.appearance;
    // The player's real clothing survives untouched (không reset appearance).
    expect(me.skin).toBe(skin);
    expect(me.hairStyle).toBe('long');
    expect(me.hairColor).toBe(hairColor);
    expect(me.baseTop).toBe(1);
    expect(me.lpc?.top).toBe('torso/shirts/torso_clothes_tunic');
    // Legacy values normalize: the un-owned mapped weapon drops to null (ownership
    // model — a client write cannot self-grant a sword the player never bought),
    // the renamed tool and dead slot key fall back to null. Nothing stale persists.
    expect(me.lpc?.weapon).toBeNull();
    expect(me.lpc?.tool).toBeNull();
    expect(me.lpc?.bodyPart).toBeNull();
    // Top-level legacy fields never persist (inventory is authoritative).
    expect(me.sword).toBeNull();
    expect(me.rod).toBeNull();
    // lpcOwned is refiltered against the current catalog (stale claims drop).
    expect(me.lpcOwned).toEqual([]);
  });

  it('a legacy sword echo no longer unequips the owned shop sword (regression for stuck kits)', async () => {
    const p = await register(h);
    await makeEligible(h, p.id, 10_000);
    const buy = await api(h, 'POST', '/shop/buy', {
      token: p.token,
      headers: { 'idempotency-key': 'task73-buy-iron' },
      body: { itemId: 'sword_iron', price: 0 },
    });
    expect(buy.status).toBe(200);
    const equip = await api<{
      appearance: { sword: string | null; lpc: { weapon: string | null } };
    }>(h, 'POST', '/inventory/equip', { token: p.token, body: { itemId: 'sword_iron', slot: 'sword' } });
    expect(equip.status).toBe(200);
    expect(equip.body.appearance.sword).toBe('sword_iron');
    expect(equip.body.appearance.lpc.weapon).toBe('weapons/sword/weapon_sword_longsword');
    // Before Task 73 this echo (legacy bespoke sprite id) mismatched the mapped id
    // and the PUT silently UNEQUIPPED the inventory sword ("kiếm cũ kẹt").
    const echo = await api<{
      appearance: { sword: string | null; lpc: { weapon: string | null } };
    }>(h, 'PUT', '/me/profile', {
      token: p.token,
      body: { appearance: { lpc: { body: 'male', weapon: 'sword:iron' } } },
    });
    expect(echo.status).toBe(200);
    expect(echo.body.appearance.sword).toBe('sword_iron');
    expect(echo.body.appearance.lpc.weapon).toBe('weapons/sword/weapon_sword_longsword');
  });

  it('unknown tool junk does not resurrect as a stuck tool (client cannot self-grant)', async () => {
    const p = await register(h);
    const save = await api<{
      appearance: { lpc: { tool: string | null; weapon: string | null } };
    }>(h, 'PUT', '/me/profile', {
      token: p.token,
      body: {
        appearance: {
          lpc: {
            body: 'male',
            tool: 'tools/old_rod_renamed',
            weapon: 'weapons/sword/weapon_sword_saber',
          },
        },
      },
    });
    expect(save.status).toBe(200);
    // The renamed tool falls back to null; the never-bought weapon cannot ride in
    // through a profile write (ownership gate) — client self-grant stays impossible.
    expect(save.body.appearance.lpc.tool).toBeNull();
    expect(save.body.appearance.lpc.weapon).toBeNull();
  });

  it('still equips shop swords end-to-end after the catalog gate (mapped id survives reads)', async () => {
    const p = await register(h);
    await makeEligible(h, p.id, 10_000);
    const buy = await api(h, 'POST', '/shop/buy', {
      token: p.token,
      headers: { 'idempotency-key': 'task73-buy-iron' },
      body: { itemId: 'sword_iron', price: 0 },
    });
    expect(buy.status).toBe(200);
    const equip = await api<{
      appearance: { sword: string | null; lpc: { weapon: string | null } };
    }>(h, 'POST', '/inventory/equip', { token: p.token, body: { itemId: 'sword_iron', slot: 'sword' } });
    expect(equip.status).toBe(200);
    expect(equip.body.appearance.sword).toBe('sword_iron');
    expect(equip.body.appearance.lpc.weapon).toBe('weapons/sword/weapon_sword_longsword');
  });
  it('PUT with BOTH legacy appearance.sword and lpc.weapon normalizes lpc.weapon from the legacy sword', async () => {
    const p = await register(h);
    await makeEligible(h, p.id, 10_000);
    const buy = await api(h, 'POST', '/shop/buy', {
      token: p.token,
      headers: { 'idempotency-key': 'task73b-buy-ancient' },
      body: { itemId: 'sword_ancient', price: 0 },
    });
    expect(buy.status).toBe(200);
    const equip = await api<{ appearance: { sword: string | null; lpc: { weapon: string | null } } }>(
      h,
      'POST',
      '/inventory/equip',
      { token: p.token, body: { itemId: 'sword_ancient', slot: 'sword' } },
    );
    expect(equip.status).toBe(200);
    expect(equip.body.appearance.lpc.weapon).toBe('weapons/sword/weapon_sword_katana');
    // A conflicting lpc.weapon rides alongside the legacy sword: the legacy field wins, so the
    // two stored fields agree and the owned sword is NOT unequipped.
    const save = await api<{ appearance: { sword: string | null; lpc: { weapon: string | null } } }>(
      h,
      'PUT',
      '/me/profile',
      {
        token: p.token,
        body: { appearance: { sword: 'ancient', lpc: { body: 'male', weapon: 'sword:flame' } } },
      },
    );
    expect(save.status).toBe(200);
    expect(save.body.appearance.lpc.weapon).toBe('weapons/sword/weapon_sword_katana');
    expect(save.body.appearance.sword).toBe('sword_ancient');
    // Readback agrees too (relay payload is built from the same summary).
    const again = await api<{ appearance: { sword: string | null; lpc: { weapon: string | null } } }>(
      h,
      'GET',
      '/me',
      { token: p.token },
    );
    expect(again.body.appearance.lpc.weapon).toBe('weapons/sword/weapon_sword_katana');
    expect(again.body.appearance.sword).toBe('sword_ancient');
  });

  it('PUT with a legacy sword that no longer exists clears lpc.weapon (no stale art)', async () => {
    const p = await register(h);
    const save = await api<{ appearance: { lpc: { weapon: string | null } } }>(h, 'PUT', '/me/profile', {
      token: p.token,
      body: {
        appearance: { sword: 'sword_retired', lpc: { body: 'male', weapon: 'sword:ancient' } },
      },
    });
    expect(save.status).toBe(200);
    expect(save.body.appearance.lpc.weapon).toBeNull();
  });

  it('legacy sword alone (no lpc payload) still cannot self-grant an un-owned weapon', async () => {
    const p = await register(h);
    const save = await api<{ appearance: { sword: string | null; lpc: { weapon: string | null } } }>(
      h,
      'PUT',
      '/me/profile',
      { token: p.token, body: { appearance: { sword: 'ancient' } } },
    );
    expect(save.status).toBe(200);
    // The legacy sword maps to the katana pack id, but the player owns no sword: the ownership
    // gate drops it, so a profile write can never self-grant a weapon.
    expect(save.body.appearance.sword).toBeNull();
    expect(save.body.appearance.lpc.weapon).toBeNull();
  });
  describe('Task 73 P0 — equipped sword permanence', () => {
    it('equip -> save -> reload keeps the sword equipped (the DB row survives a profile write)', async () => {
      const p = await register(h);
      const buy = await api(h, 'POST', '/shop/buy', {
        token: p.token,
        headers: { 'idempotency-key': 'p0-buy-training' },
        body: { itemId: 'sword_training', price: 50 },
      });
      expect(buy.status).toBe(200);
      const equip = await api<{ appearance: { sword: string | null; lpc: { weapon: string | null } } }>(
        h,
        'POST',
        '/inventory/equip',
        { token: p.token, body: { itemId: 'sword_training', slot: 'sword' } },
      );
      expect(equip.status).toBe(200);
      expect(equip.body.appearance.sword).toBe('sword_training');
      expect(equip.body.appearance.lpc.weapon).toBe('weapons/sword/weapon_sword_arming');

      // The wardrobe save ships the readback draft (what the panel builds when it opens AFTER
      // equipping) — the sword must survive.
      const read = await api<{ appearance: Record<string, unknown> }>(h, 'GET', '/me', { token: p.token });
      const a = read.body.appearance as {
        skin: number;
        hairStyle: string;
        hairColor: number;
        baseTop: number;
        lpc: unknown;
      };
      const save = await api<{ appearance: { sword: string | null; lpc: { weapon: string | null } } }>(
        h,
        'PUT',
        '/me/profile',
        {
          token: p.token,
          body: {
            appearance: {
              skin: a.skin,
              hairStyle: a.hairStyle,
              hairColor: a.hairColor,
              baseTop: a.baseTop,
              lpc: a.lpc,
            },
          },
        },
      );
      expect(save.status).toBe(200);
      expect(save.body.appearance.sword).toBe('sword_training');
      expect(save.body.appearance.lpc.weapon).toBe('weapons/sword/weapon_sword_arming');

      // Reload: still equipped.
      const reload = await api<{ appearance: { sword: string | null } }>(h, 'GET', '/me', { token: p.token });
      expect(reload.body.appearance.sword).toBe('sword_training');
    });

    it('a STALE draft (lpc.weapon: null) no longer unequips the sword on save', async () => {
      const p = await register(h);
      await api(h, 'POST', '/shop/buy', {
        token: p.token,
        headers: { 'idempotency-key': 'p0-buy-training-2' },
        body: { itemId: 'sword_training', price: 50 },
      });
      await api(h, 'POST', '/inventory/equip', {
        token: p.token,
        body: { itemId: 'sword_training', slot: 'sword' },
      });
      // A panel opened BEFORE the equip ships a draft with no main-hand weapon.
      const save = await api<{ appearance: { sword: string | null; lpc: { weapon: string | null } } }>(
        h,
        'PUT',
        '/me/profile',
        {
          token: p.token,
          body: {
            appearance: {
              skin: 0,
              hairStyle: 'short',
              hairColor: 0,
              baseTop: 0,
              lpc: { body: 'male', weapon: null, tool: null },
            },
          },
        },
      );
      expect(save.status).toBe(200);
      // The sword stays equipped and the readback re-injects its mapped pack weapon.
      expect(save.body.appearance.sword).toBe('sword_training');
      expect(save.body.appearance.lpc.weapon).toBe('weapons/sword/weapon_sword_arming');
    });

    it('an explicit DIFFERENT packed weapon still swaps out the shop sword (last write wins)', async () => {
      const p = await register(h);
      await api(h, 'POST', '/shop/buy', {
        token: p.token,
        headers: { 'idempotency-key': 'p0-buy-training-3' },
        body: { itemId: 'sword_training', price: 50 },
      });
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
              lpc: { body: 'male', weapon: 'weapons/sword/weapon_sword_katana' },
            },
          },
        },
      );
      expect(save.status).toBe(200);
      // The packed weapon write wins: the shop sword is unequipped (one main hand).
      expect(save.body.appearance.sword).toBeNull();
    });
  });
});
