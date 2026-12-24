import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ITEM_SEEDS } from '@cozy/game-data';
import { describe, expect, it } from 'vitest';
import { Box3, Vector3 } from 'three';
import { adornPlace, buildAdorn } from './adorn';
import { itemIcon } from './items';
import { propKey, wornProps } from './person-prop-key';

const worn = ITEM_SEEDS.filter((i) => i.slot === 'hat' || i.slot === 'face');
const picture = (path: string) => fileURLToPath(new URL(`../../public${path}`, import.meta.url));

describe('hats and things for the face', () => {
  it('has a shape for everything the shop sells, of a size that fits a head', () => {
    expect(worn.length).toBeGreaterThan(15);
    for (const { id, sprite } of worn) {
      const thing = buildAdorn(sprite);
      expect(thing.children.length, id).toBeGreaterThan(0);
      const size = new Box3().setFromObject(thing).getSize(new Vector3());
      const widest = Math.max(size.x, size.y, size.z);
      // A hat is measured in heads, a pair of glasses in metres.
      if (adornPlace(sprite) === 'hat') expect(widest, id).toBeLessThan(4.2);
      else expect(widest, id).toBeLessThan(0.2);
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
  });
});
