import { describe, expect, it } from 'vitest';
import {
  accessoryLook,
  ACCESSORY_SEEDS,
  isStrangeThing,
  placesOf,
  themeOf,
  wornInstead,
} from './accessories.js';
import { ITEM_SEEDS } from './items.js';

const item = (id: string) => ITEM_SEEDS.find((i) => i.id === id)!;

describe('accessories', () => {
  it('all have a name, a price and a place of their own', () => {
    const ids = ITEM_SEEDS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const i of ACCESSORY_SEEDS) {
      expect(placesOf(i).length, i.id).toBeGreaterThan(0);
      expect(i.coinPrice, i.id).toBeGreaterThan(0);
      expect(i.sprite, i.id).toMatch(/^[a-z_]+:#[0-9a-f]{6}$/);
    }
    const kinds = ITEM_SEEDS.filter((i) => placesOf(i).length).map((i) => i.sprite.split(':')[0]);
    expect(new Set(kinds).size).toBe(kinds.length);
  });

  it('go on together unless they want the same spot', () => {
    const outfit = [
      'hat_santa',
      'hair_holly',
      'face_glasses',
      'mark_red_nose',
      'ears_baubles',
      'neck_scarf_noel',
      'back_gift_sack',
      'waist_pouch',
      'aura_snow',
    ];
    for (const a of outfit)
      for (const b of outfit) expect(wornInstead(item(a), item(b)), `${a} ${b}`).toBe(false);
    expect(wornInstead(item('hat_santa'), item('hat_elf'))).toBe(true);
    expect(wornInstead(item('back_cape'), item('back_wings_angel'))).toBe(true);
    // Some fill two places.
    expect(wornInstead(item('hat_halo_angel'), item('hat_cap_mint'))).toBe(true);
    expect(wornInstead(item('neck_scarf'), item('mouth_santa_beard'))).toBe(true);
    // Nothing is in its own way, and a sword is in nobody's.
    expect(wornInstead(item('hat_santa'), item('hat_santa'))).toBe(false);
    expect(wornInstead(item('hat_santa'), item('sword_iron'))).toBe(false);
  });

  it('reach everybody as sprites, in the order of the places', () => {
    const worn = ['neck_scarf', 'hat_santa', 'ears_hoops', 'back_cape'].map((id) => {
      const { slot = null, sprite } = item(id);
      return { slot, sprite };
    });
    expect(accessoryLook(worn)).toEqual({
      hat: item('hat_santa').sprite,
      face: null,
      back: item('back_cape').sprite,
      extras: [item('ears_hoops').sprite, item('neck_scarf').sprite],
    });
  });

  it('know their occasion and their shop', () => {
    expect(themeOf(item('hat_santa'))).toBe('noel');
    expect(themeOf(item('sleigh_noel'))).toBe('noel');
    expect(themeOf(item('wear_dam-noel'))).toBe('noel');
    expect(themeOf(item('hat_cap_mint'))).toBeNull();
    expect(isStrangeThing(item('back_wings_angel'))).toBe(true);
    expect(isStrangeThing(item('back_cape'))).toBe(false);
    expect(isStrangeThing(item('aura_snow'))).toBe(true);
  });
});
