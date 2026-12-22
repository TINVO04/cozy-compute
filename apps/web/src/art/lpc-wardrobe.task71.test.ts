import { describe, expect, it } from 'vitest';
import { isEquipableHeldItem } from './lpc-wardrobe';

describe('Task 71 — held-gear equipability policy (pack-native, ammo split)', () => {
  it('pack gear with a resolvable family lists; ammo and family-less strays never do', () => {
    // 6 shop swords + mapped pack families: equippable
    expect(isEquipableHeldItem('weapons/sword/weapon_sword_longsword')).toBe(true);
    expect(isEquipableHeldItem('weapons/sword/weapon_sword_katana')).toBe(true);
    expect(isEquipableHeldItem('weapons/polearm/weapon_polearm_trident')).toBe(true);
    expect(isEquipableHeldItem('weapons/blunt/weapon_blunt_club')).toBe(true);
    expect(isEquipableHeldItem('tools/tool_axe')).toBe(true);
    expect(isEquipableHeldItem('weapons/shields/heater/shield_heater')).toBe(true);
    // Ammo = mua được nhưng KHÔNG phải trang bị tay
    expect(isEquipableHeldItem('weapons/ranged/bow/weapon_ranged_bow_arrow')).toBe(false);
    // Family-less legacy strays (boomerang/crossbow ranks) — resolver không biết cầm
    expect(isEquipableHeldItem('weapons/ranged/boomerang/weapon_ranged_boomerang')).toBe(false);
    expect(isEquipableHeldItem('weapons/ranged/crossbow/weapon_ranged_crossbow')).toBe(false);
    // Không phải weapons//tools/ — loại luôn
    expect(isEquipableHeldItem('arms/arms_armour')).toBe(false);
  });
});
