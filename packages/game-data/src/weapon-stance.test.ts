import { describe, expect, it } from 'vitest';
import { ANIM_LAYOUT, LPC_COMBAT_ANIMS, type LpcAnimName } from './anim-layout.js';
import { LPC_SHOP_ITEMS } from './lpc-shop.js';
import packCatalog from '../../../apps/web/public/lpc/catalog.json';

/** Shipped animation sheets per catalog id — the raw pack catalog the web app fetches. */
const SHIPPED_BY_ID = new Map(
  (packCatalog as { items: Array<{ id: string; animations: string[] }> }).items.map((item) => [
    item.id,
    item.animations,
  ]),
);
import {
  COMBO_WINDOW_MS,
  ComboChain,
  BESPOKE_SWORD_LPC,
  mainHandItemId,
  resolveAttackSheet,
  canStrike,
  lpcWeaponForSword,
  lpcWeaponForLegacySword,
  stanceGripFor,
  weaponFamilyFor,
  weaponProfileFor,
  type WeaponFamily,
} from './weapon-stance.js';

describe('weaponFamilyFor', () => {
  it('classifies every weapon family from the pack catalog ids', () => {
    const cases: Array<[string, WeaponFamily]> = [
      ['weapons/sword/weapon_sword_longsword', 'sword'],
      ['weapons/sword/weapon_sword_dagger', 'dagger'],
      ['weapons/blunt/weapon_blunt_waraxe', 'axe'],
      ['weapons/blunt/weapon_blunt_mace', 'mace'],
      ['weapons/magic/weapon_magic_simple', 'staff'],
      ['weapons/polearm/weapon_polearm_dragonspear', 'spear'],
      ['weapons/ranged/bow/weapon_ranged_bow_great', 'bow'],
      ['weapons/shields/engrailed/shield_two_engrailed', 'shield'],
      ['tools/tool_pickaxe', 'tool'],
      ['tools/tool_rod', 'tool'],
    ];
    for (const [id, family] of cases) expect(weaponFamilyFor(id), id).toBe(family);
  });

  it('reads bare hands and unknown ids as `none`', () => {
    expect(weaponFamilyFor(null)).toBe('none');
    expect(weaponFamilyFor(undefined)).toBe('none');
    expect(weaponFamilyFor('')).toBe('none');
    expect(weaponFamilyFor('torso/shirts/longsleeve/torso_clothes_longsleeve')).toBe('none');
  });
});

describe('weaponProfileFor', () => {
  it('gives each family its own carry posture', () => {
    expect(weaponProfileFor('weapons/sword/weapon_sword_longsword').carry).toBe('hip');
    expect(weaponProfileFor('weapons/blunt/weapon_blunt_waraxe').carry).toBe('shoulder');
    expect(weaponProfileFor('weapons/magic/weapon_magic_simple').carry).toBe('upright');
    expect(weaponProfileFor('weapons/polearm/weapon_polearm_dragonspear').carry).toBe('forward');
    expect(weaponProfileFor('weapons/ranged/bow/weapon_ranged_bow_great').carry).toBe('hand');
    expect(weaponProfileFor('weapons/shields/engrailed/shield_two_engrailed').carry).toBe('forearm');
    expect(weaponProfileFor('tools/tool_pickaxe').carry).toBe('back');
  });

  it('chains only sheets the pack ships, per family (Task 47)', () => {
    // 1H blades ship `slash` but most never shipped `backslash`, so the chain is slash-only.
    for (const id of ['weapons/sword/weapon_sword_longsword', 'weapons/sword/weapon_sword_dagger']) {
      expect(weaponProfileFor(id).combo).toEqual(['slash', 'slash', 'slash']);
    }
    // Spears ship `thrust` only; bows `shoot` only; staves `spellcast` — each chain plays the
    // family's own sheet so the weapon never freezes on a walk frame mid-combo.
    expect(weaponProfileFor('weapons/polearm/weapon_polearm_dragonspear').combo).toEqual([
      'thrust',
      'thrust',
      'thrust',
    ]);
    expect(weaponProfileFor('weapons/ranged/bow/weapon_ranged_bow_great').combo).toEqual([
      'shoot',
      'shoot',
      'shoot',
    ]);
    expect(weaponProfileFor('weapons/magic/weapon_magic_simple').combo).toEqual([
      'spellcast',
      'spellcast',
      'spellcast',
    ]);
  });

  it('finishes two-handed heavy weapons with a shipped slash and no backslash', () => {
    for (const id of [
      'weapons/blunt/weapon_blunt_waraxe',
      'weapons/blunt/weapon_blunt_mace',
      'weapons/blunt/weapon_blunt_flail',
    ]) {
      const profile = weaponProfileFor(id);
      expect(profile.combo[2]).toBe('slash');
      expect(profile.combo).not.toContain('backslash');
      expect(profile.carry).toBe('shoulder');
      expect(profile.twoHanded).toBe(true);
    }
  });

  it('binds the weapon special to the family', () => {
    expect(weaponProfileFor('weapons/magic/weapon_magic_simple').skill).toBe('spellcast');
    expect(weaponProfileFor('weapons/ranged/bow/weapon_ranged_bow_great').skill).toBe('shoot');
    expect(weaponProfileFor('weapons/sword/weapon_sword_longsword').skill).toBe('slash');
    expect(weaponProfileFor('weapons/sword/weapon_sword_longsword').skillFx).toBe('spin');
  });
});

describe('Task 45 combat stance', () => {
  it('only allows a swing while the drawn stance is active and something is equipped', () => {
    expect(canStrike(false, true)).toBe(false);
    expect(canStrike(true, false)).toBe(false);
    expect(canStrike(false, false)).toBe(false);
    expect(canStrike(true, true)).toBe(true);
  });

  it('reads the drawn guard as one- or two-handed per family', () => {
    expect(stanceGripFor(weaponProfileFor('weapons/sword/weapon_sword_longsword'))).toBe('one-hand');
    expect(stanceGripFor(weaponProfileFor('weapons/sword/weapon_sword_dagger'))).toBe('one-hand');
    expect(stanceGripFor(weaponProfileFor('weapons/blunt/weapon_blunt_waraxe'))).toBe('two-hand');
    expect(stanceGripFor(weaponProfileFor('weapons/polearm/weapon_polearm_dragonspear'))).toBe('two-hand');
    expect(stanceGripFor(weaponProfileFor('weapons/ranged/bow/weapon_ranged_bow_great'))).toBe('two-hand');
    expect(stanceGripFor(weaponProfileFor('weapons/magic/weapon_magic_simple'))).toBe('one-hand');
    expect(stanceGripFor(weaponProfileFor(null))).toBe('one-hand');
  });

  it('keeps non-combat weapons on a body carry, not a hand grip', () => {
    // `carry` describes the base (out-of-combat) walk atlas: melee/defensive families rest on the
    // body (hip/shoulder/upright/forward/forearm/back), never gripped out in front.
    for (const id of [
      'weapons/sword/weapon_sword_longsword',
      'weapons/blunt/weapon_blunt_waraxe',
      'weapons/magic/weapon_magic_simple',
      'weapons/polearm/weapon_polearm_dragonspear',
      'weapons/shields/engrailed/shield_two_engrailed',
      'tools/tool_pickaxe',
    ]) {
      expect(weaponProfileFor(id).carry).not.toBe('hand');
    }
  });
});

describe('ComboChain', () => {
  it('advances hit 1 → 2 → 3 while presses stay inside the window', () => {
    const chain = new ComboChain(900);
    expect(chain.push(0)).toBe(0);
    expect(chain.push(200)).toBe(1);
    expect(chain.push(400)).toBe(2);
  });

  it('restarts from hit 1 once the window lapses', () => {
    const chain = new ComboChain(900);
    expect(chain.push(0)).toBe(0);
    expect(chain.push(1000)).toBe(0);
  });

  it('loops back to hit 1 after the third strike', () => {
    const chain = new ComboChain(900);
    expect([0, 100, 200, 300].map((t) => chain.push(t))).toEqual([0, 1, 2, 0]);
  });

  it('reset and isLinked reflect the chain state', () => {
    const chain = new ComboChain(COMBO_WINDOW_MS);
    chain.push(0);
    expect(chain.isLinked(400)).toBe(true);
    expect(chain.isLinked(2000)).toBe(false);
    chain.reset();
    expect(chain.isLinked(0)).toBe(false);
    expect(chain.push(0)).toBe(0);
  });
});

describe('Task 60 bespoke sword → LPC pack mapping', () => {
  const SWORDS = Object.keys(BESPOKE_SWORD_LPC);

  it('maps all six shop swords to purchasable LPC sword ids', () => {
    expect(SWORDS).toHaveLength(6);
    for (const lpcId of Object.values(BESPOKE_SWORD_LPC)) {
      expect(lpcId, lpcId).toMatch(/^weapons\/sword\//);
      // every mapped id must classify into the sword family so carry/combat come from the pack
      expect(weaponFamilyFor(lpcId), lpcId).toBe('sword');
    }
  });

  it('resolves ids and sprite strings through the same normalizer', () => {
    expect(lpcWeaponForSword('sword_iron')).toBe(BESPOKE_SWORD_LPC.sword_iron);
    expect(lpcWeaponForSword('sword:iron:#c3dfed')).toBe(BESPOKE_SWORD_LPC.sword_iron);
    expect(lpcWeaponForSword('sword_frost')).toBe('weapons/sword/weapon_sword_glowsword');
    expect(lpcWeaponForSword(null)).toBeNull();
    expect(lpcWeaponForSword('')).toBeNull();
    expect(lpcWeaponForSword('rod_twig')).toBeNull();
    expect(lpcWeaponForSword('weapons/sword/weapon_sword_katana')).toBeNull();
  });
});

describe('Task 73 supplement — legacy appearance.sword normalization', () => {
  it('maps every legacy shape onto the current pack weapon id', () => {
    // Bare sprite tokens an old profile could hold.
    expect(lpcWeaponForLegacySword('ancient')).toBe(BESPOKE_SWORD_LPC.sword_ancient);
    expect(lpcWeaponForLegacySword('iron')).toBe(BESPOKE_SWORD_LPC.sword_iron);
    expect(lpcWeaponForLegacySword('training')).toBe(BESPOKE_SWORD_LPC.sword_training);
    // Canonical ids, tinted sprite strings and already-mapped pack ids.
    expect(lpcWeaponForLegacySword('sword_frost')).toBe(BESPOKE_SWORD_LPC.sword_frost);
    expect(lpcWeaponForLegacySword('sword:flame:#ff0000')).toBe(BESPOKE_SWORD_LPC.sword_flame);
    expect(lpcWeaponForLegacySword('weapons/sword/weapon_sword_katana')).toBe(
      'weapons/sword/weapon_sword_katana',
    );
  });

  it('clears (null) when no current sword matches, so renamed art is never pinned', () => {
    expect(lpcWeaponForLegacySword('nope/dead/id')).toBeNull();
    expect(lpcWeaponForLegacySword('sword_retired')).toBeNull();
    expect(lpcWeaponForLegacySword('wooden')).toBeNull();
    expect(lpcWeaponForLegacySword('')).toBeNull();
    expect(lpcWeaponForLegacySword(null)).toBeNull();
    expect(lpcWeaponForLegacySword(undefined)).toBeNull();
  });

  it('stays consistent with the canonical mapping table for every shop sword', () => {
    for (const [id, mapped] of Object.entries(BESPOKE_SWORD_LPC)) {
      expect(lpcWeaponForLegacySword(id), id).toBe(mapped);
      expect(lpcWeaponForLegacySword(id.slice('sword_'.length)), id).toBe(mapped);
    }
  });
});

describe('Task 63 — one main hand & per-item attack audit', () => {
  /** Every weapon, shield and field tool in the shop catalog (family-sensitive items). */
  const ARMED_ITEMS = LPC_SHOP_ITEMS.filter((i) => weaponFamilyFor(i.id) !== 'none');
  it('matches the baked body block even for custom-only items', () => {
    expect(resolveAttackSheet(['walk', 'thrust_oversize'], 'spellcast')).toBe('thrust_oversize');
    expect(resolveAttackSheet(['slash_reverse_oversize'], 'shoot')).toBe('slash');
    expect(resolveAttackSheet(['walk_128', 'slash_128'], 'thrust')).toBe('slash');
  });

  it('covers every weapon, shield and field tool item in the catalog', () => {
    // 97 packed weapons + 8 field tools + shields all ship as catalog items with arm families.
    expect(ARMED_ITEMS.length).toBeGreaterThanOrEqual(100);
    for (const item of ARMED_ITEMS) expect(weaponProfileFor(item.id).family, item.id).not.toBe('none');
  });

  it('resolves every combo/skill hit of every armed item to a baked combat sheet (no walk freeze)', () => {
    for (const item of ARMED_ITEMS) {
      const profile = weaponProfileFor(item.id);
      const shipped = SHIPPED_BY_ID.get(item.id) ?? [];
      for (const anim of [...profile.combo, profile.skill]) {
        const resolved = resolveAttackSheet(shipped, anim);
        // The result must be a sheet the on-demand combat atlas actually baked, playable from
        // the body — a miss here is the old "weapon freezes on a walk frame" bug (Task 47).
        expect(LPC_COMBAT_ANIMS).toContain(resolved);
        expect(ANIM_LAYOUT[resolved], `${item.id}:${anim}->${resolved}`).toBeDefined();
      }
    }
  });

  it('items that ship a canonical attack sheet swing with their own sheet, never bare fists', () => {
    const canonical: readonly LpcAnimName[] = ['slash', 'thrust', 'spellcast', 'shoot'];
    for (const item of ARMED_ITEMS) {
      const shipped = (SHIPPED_BY_ID.get(item.id) ?? []) as readonly LpcAnimName[];
      if (!shipped.some((anim) => canonical.includes(anim))) continue;
      const profile = weaponProfileFor(item.id);
      const hits = [profile.combo[0]!, profile.combo[1]!, profile.combo[2]!, profile.skill];
      for (const anim of hits) {
        const resolved = resolveAttackSheet(shipped, anim);
        expect(
          shipped.includes(resolved) || canonical.includes(resolved),
          `${item.id}:${anim}->${resolved}`,
        ).toBe(true);
      }
    }
  });

  it('mainHandItemId gives the tool priority, then the packed weapon, then the mapped sword', () => {
    expect(mainHandItemId({ tool: 'tools/tool_axe', weapon: 'weapons/sword/weapon_sword_katana' })).toBe(
      'tools/tool_axe',
    );
    expect(mainHandItemId({ tool: null, weapon: 'weapons/sword/weapon_sword_katana' })).toBe(
      'weapons/sword/weapon_sword_katana',
    );
    expect(mainHandItemId({ weapon: null, tool: null }, 'sword_frost')).toBe(
      'weapons/sword/weapon_sword_glowsword',
    );
    expect(mainHandItemId(null, 'sword_training')).toBe('weapons/sword/weapon_sword_arming');
    expect(mainHandItemId(null, null)).toBeNull();
  });
});
