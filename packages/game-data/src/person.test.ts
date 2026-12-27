import { describe, expect, it } from 'vitest';
import {
  changeWear,
  dressed,
  isPersonAct,
  personKey,
  personOf,
  PERSON_BUILDS,
  PERSON_COLORS,
  PERSON_HAIR,
  PERSON_WEAR,
  sanitizePerson,
  soldWear,
  starterPerson,
  wearItemId,
} from './person.js';
import { ITEM_SEEDS } from './items.js';

describe('person', () => {
  it('never lets anything undrawable into storage', () => {
    const p = sanitizePerson({
      build: 'robot',
      hair: '../../etc',
      colors: { hair: 99, eyes: 1.5, skin: 2 },
      face: { eyeSize: 40, chin: 'x', evil: 1 },
      wear: ['ao-hoodie', 'nope', 7],
    })!;
    expect(p.build).toBe('nu');
    expect(p.hair).toBe('dai-thang');
    expect(p.colors).toEqual({ hair: null, eyes: null, skin: 2 });
    expect(p.face.eyeSize).toBe(1);
    expect(p.face.chin).toBe(0);
    expect(p.face).not.toHaveProperty('evil');
    // Made-up clothes do not exist; what is missing is filled in, so nobody goes without.
    expect(p.wear).toEqual(['ao-hoodie', 'chan-vay']);
    for (const junk of [null, undefined, 3, 'x', []]) expect(sanitizePerson(junk)).toBeNull();
  });

  it('is stable: cleaning twice changes nothing', () => {
    for (const build of ['nu', 'nam'] as const) {
      const once = sanitizePerson(starterPerson(build))!;
      expect(sanitizePerson(once)).toEqual(once);
      expect(personKey(once)).toBe(personKey(sanitizePerson(once)!));
    }
  });

  it('round-trips each haircut on both builds without changing the rest of the look', () => {
    for (const build of PERSON_BUILDS) {
      const look = sanitizePerson(starterPerson(build))!;
      look.face.jaw = 0.4;
      look.colors.hair = PERSON_COLORS.hair.length - 1;
      const keys = new Set<string>();
      for (const { id } of PERSON_HAIR) {
        const picked = { ...look, hair: id };
        expect(sanitizePerson(picked)).toEqual(picked);
        keys.add(personKey(picked));
      }
      expect(keys.size).toBe(PERSON_HAIR.length);
    }
  });

  it('keeps everyone dressed in a shared street', () => {
    expect(dressed('nam', [])).toEqual(['ao-hoodie', 'quan-nam']);
    expect(dressed('nu', ['vay-hong'])).toEqual(['vay-hong']);
    expect(dressed('nu', ['vay-hong', 'chan-vay', 'giay-hong'])).toEqual([
      'ao-len-nu',
      'chan-vay',
      'giay-hong',
    ]);
    // Every garment is for everyone.
    for (const w of PERSON_WEAR)
      for (const build of PERSON_BUILDS) expect(dressed(build, [w.id])).toContain(w.id);
  });

  it('sells some garments and gives everyone the rest, starting clothes included', () => {
    for (const build of PERSON_BUILDS) expect(soldWear(starterPerson(build).wear)).toEqual([]);
    const sold = soldWear(PERSON_WEAR.map((w) => w.id));
    expect(sold.length).toBeGreaterThan(0);
    for (const id of sold)
      expect(ITEM_SEEDS.find((i) => i.id === wearItemId(id))).toMatchObject({
        type: 'clothing',
        sprite: `wear:${id}`,
      });
    // Nobody can be left standing without a free top and bottom.
    expect(soldWear(dressed('nu', []))).toEqual([]);
  });

  it('swaps clothes by place', () => {
    expect(changeWear(['ao-len-nu', 'chan-vay'], 'vay-xanh')).toEqual(['vay-xanh']);
    expect(changeWear(['vay-xanh'], 'vay-xanh')).toEqual([]);
  });

  it('gives players without a character a steady one', () => {
    expect(personOf(null, 'user-1').hair).toBe('bong-ngan');
    expect(personOf(null, 'user-1')).toEqual(personOf(undefined, 'user-1'));
    const builds = new Set(Array.from({ length: 40 }, (_, i) => personOf(null, `u${i}`).build));
    expect(builds.size).toBe(2);
    const own = starterPerson('nam');
    expect(personOf(own, 'x')).toBe(own);
  });

  it('knows its moves', () => {
    expect(isPersonAct('iro1')).toBe(true);
    expect(isPersonAct('constructor')).toBe(false);
    expect(isPersonAct(null)).toBe(false);
  });
});
