import { describe, expect, it } from 'vitest';
import {
  canCook,
  CAVE_DISHES,
  CAVE_OMENS,
  CAVE_TROPHIES,
  CAVE_TROPHY_SEEDS,
  caveMods,
  emptyLore,
  LORE_SIZE,
  loreCount,
  mergeLore,
  omenOf,
  skyOf,
} from './cave-camp.js';
import { CAVE_GEMS, rollGems, type CaveGem } from './cave-gems.js';
import { CROPS, type CropId } from './farm.js';

describe('the camp', () => {
  it('cooks only what the farm grows, and only with enough of it', () => {
    for (const d of CAVE_DISHES) {
      for (const id of Object.keys(d.crops)) expect(CROPS[id as CropId], id).toBeDefined();
      expect(canCook(d, {})).toBe(false);
      expect(canCook(d, { ...d.crops, fish: d.fish ?? 0 })).toBe(true);
      expect(caveMods(d.id)).not.toEqual(caveMods());
    }
  });

  it('has an omen for every day, another one each day, all of them in a week, each with two sides', () => {
    const days = Array.from({ length: 60 }, (_, i) =>
      omenOf(new Date(Date.UTC(2026, 11, 20 + i)).toISOString().slice(0, 10)),
    );
    for (let i = 1; i < days.length; i++) expect(days[i]!.id).not.toBe(days[i - 1]!.id);
    expect(new Set(days.slice(0, 7).map((o) => o.id)).size).toBe(CAVE_OMENS.length);
    for (const o of CAVE_OMENS) expect(o.good && o.bad).toBeTruthy();
  });

  it('puts a meal, an omen and the weather together', () => {
    const m = caveMods('canh_ca_chua', 'gio_am', 'mua');
    expect(m.heal).toBeCloseTo(1.2 * 1.25 * 1.1);
    expect(m.essence).toBe(0.8);
    expect(caveMods('nothing', undefined, null)).toEqual(caveMods());
    expect([
      skyOf('thunderstorm'),
      skyOf('drizzle'),
      skyOf('clear', 12),
      skyOf('clear', 22),
      skyOf(undefined),
    ]).toEqual(['giong', 'mua', 'nang', null, null]);
  });

  it('makes the gems of the day more common, and rules nothing out', () => {
    const count = (lean: object) => {
      let [seed, n, blood] = [7, 0, 0];
      const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 600; i++)
        for (const g of rollGems(rng, [] as CaveGem[], 'iron', 3, 1, lean)) {
          n++;
          if (CAVE_GEMS.find((d) => d.id === g.id)!.element === 'blood') blood++;
        }
      return blood / n;
    };
    const [plain, red] = [count({}), count({ blood: 2.2 })];
    expect(red).toBeGreaterThan(plain * 1.4);
    expect(red).toBeLessThan(0.6);
  });

  it('keeps a book of what there is, each thing once', () => {
    const a = mergeLore(
      { gems: ['ember'], foes: ['slime', 'dragon'] },
      { gems: ['ember', 'rime'], guardians: [2, 9] },
    );
    expect(a).toEqual({ gems: ['ember', 'rime'], foes: ['slime'], reactions: [], guardians: [2] });
    expect(mergeLore(null, undefined)).toEqual(emptyLore());
    expect(loreCount(a)).toBeLessThan(LORE_SIZE);
  });

  it('has a statue for every guardian, and none of them can be bought', () => {
    expect(CAVE_TROPHIES.map((t) => t.region)).toEqual([1, 2, 3, 4, 5, 6]);
    for (const t of CAVE_TROPHIES)
      expect(CAVE_TROPHY_SEEDS.find((s) => s.id === t.itemId)?.coinPrice).toBe(0);
  });
});
