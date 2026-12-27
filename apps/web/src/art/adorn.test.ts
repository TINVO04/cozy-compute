import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isWearPlace, ITEM_SEEDS } from '@cozy/game-data';
import { describe, expect, it } from 'vitest';
import { Box3, Vector3 } from 'three';
import { adornPlace, buildAdorn, isAdorn } from './adorn';
import { itemIcon } from './items';
import { propKey, wornProps } from './person-prop-key';

const worn = ITEM_SEEDS.filter((i) => isWearPlace(i.slot));
/** Wings and auras are drawn by the game, not built. */
const built = worn.filter((i) => !/^(wings_|sparkle_aura|magic_orb|snowfall)/.test(i.sprite));
const picture = (path: string) => fileURLToPath(new URL(`../../public${path}`, import.meta.url));

describe('accessories', () => {
  it('matches the grip to each handheld item and leaves ordinary accessories alone', () => {
    for (const { id, sprite, slot } of built) {
      const { handheld } = buildAdorn(sprite).userData;
      if (slot !== 'handheld') {
        expect(handheld, id).toBeUndefined();
        continue;
      }
      expect(adornPlace(sprite), id).toBe('off');
      const expected =
        id === 'hand_drink'
          ? 'cup'
          : id === 'hand_ball'
            ? 'ball'
            : ['hand_bag', 'hand_case', 'hand_lantern', 'hand_camera'].includes(id)
              ? 'handle'
              : 'stem';
      expect(handheld, id).toBe(expected);
    }
  });

  it('has a shape for everything the shops sell, of a size that fits', () => {
    expect(built.length).toBeGreaterThan(50);
    for (const { id, sprite } of built) {
      expect(isAdorn(sprite), id).toBe(true);
      const thing = buildAdorn(sprite);
      expect(thing.children.length, id).toBeGreaterThan(0);
      const size = new Box3().setFromObject(thing).getSize(new Vector3());
      const widest = Math.max(size.x, size.y, size.z);
      // A hat is measured in heads, a pair of glasses in metres.
      const place = adornPlace(sprite);
      if (place === 'hat' || place === 'hair') expect(widest, id).toBeLessThan(4.6);
      else expect(widest, id).toBeLessThan(place === 'face' ? 0.32 : 1.25);
    }
    expect(buildAdorn('nothing:#fff').children).toHaveLength(0);
  });

  it('has a photograph of every garment, hat and pair of glasses', () => {
    for (const { id, type, sprite } of ITEM_SEEDS)
      if (type === 'clothing' && (sprite.startsWith('wear:') || worn.some((w) => w.id === id)))
        expect(existsSync(picture(itemIcon(sprite, 'clothing'))), id).toBe(true);
  });

  it('names what is worn, so another hat is another picture', () => {
    const cap = wornProps({ hat: 'cap:#111111', face: 'glasses:#222222' });
    expect(propKey(cap)).toBe('worn:cap:#111111+worn:glasses:#222222');
    expect(wornProps({ hat: null })).toEqual([]);
    // Everything is worn at once; wings and auras are left to the game.
    const all = wornProps({
      hat: 'santa:#d2232a',
      back: 'wings_fairy:#38bdf8',
      extras: ['hoops:#f2c14e', 'scarf:#c2553d', 'snowfall:#e0f2fe'],
    });
    expect(all.map((p) => p.id)).toEqual(['santa:#d2232a', 'hoops:#f2c14e', 'scarf:#c2553d']);
  });
});
