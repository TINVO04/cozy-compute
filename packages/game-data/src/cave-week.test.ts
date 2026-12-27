import { describe, expect, it } from 'vitest';
import {
  CAVE_REGIONS,
  CAVE_WEAPONS,
  caveWeekKey,
  clockText,
  getCaveWeapon,
  seededRng,
  TRIP_ROOMS,
  weekBefore,
  weeklyDamage,
  weeklyTrip,
} from './index.js';

const weeks = Array.from({ length: 30 }, (_, i) =>
  caveWeekKey(Date.parse('2026-12-26T03:00:00Z') + i * 7 * 86_400_000),
);

describe('the challenge of the week', () => {
  it('begins on Monday, by the clock of Biên Hòa', () => {
    expect(caveWeekKey(Date.parse('2026-12-26T03:00:00Z'))).toBe('2026-12-21');
    // Sunday evening there is still the old week; an hour past midnight is the new one, though not yet in London.
    expect(caveWeekKey(Date.parse('2026-12-27T16:59:00Z'))).toBe('2026-12-21');
    expect(caveWeekKey(Date.parse('2026-12-27T18:00:00Z'))).toBe('2026-12-28');
    expect(weekBefore('2026-12-28')).toBe('2026-12-21');
  });

  it('is the same for everybody, and another one the week after', () => {
    for (const key of weeks) expect(weeklyTrip(key)).toEqual(weeklyTrip(key));
    const regions = weeks.map((key) => weeklyTrip(key).region);
    regions.forEach((r, i) => i && expect(r).not.toBe(regions[i - 1]));
    expect(new Set(regions)).toEqual(new Set([2, 3, 4, 5, 6]));
  });

  it('goes through six rooms, with one elite, water before the guardian, and nothing that runs by the clock', () => {
    for (const key of weeks) {
      const { doors } = weeklyTrip(key);
      expect(doors).toHaveLength(TRIP_ROOMS);
      expect(doors.slice(-2).map((d) => d.kind)).toEqual(['rest', 'boss']);
      expect(doors.filter((d) => d.kind === 'elite')).toHaveLength(1);
      for (const d of doors) expect(['waves', 'nests', undefined]).toContain(d.goal);
    }
  });

  it('brings every weapon to about the same strength', () => {
    for (const { region, biome } of CAVE_REGIONS) {
      const meant = getCaveWeapon(biome.recommendedWeapon);
      expect(weeklyDamage(meant.id, region)).toBe(meant.damage);
      for (const w of CAVE_WEAPONS) {
        const share = weeklyDamage(w.id, region) / meant.damage;
        expect(share, w.id).toBeGreaterThan(0.6);
        expect(share, w.id).toBeLessThan(1.7);
      }
    }
  });

  it('rolls the same dice for the same words', () => {
    const [a, b, c] = [seededRng('a'), seededRng('a'), seededRng('b')];
    const rolls = Array.from({ length: 200 }, () => a());
    expect(rolls).toEqual(Array.from({ length: 200 }, () => b()));
    expect(rolls).not.toEqual(Array.from({ length: 200 }, () => c()));
    for (const r of rolls) expect(r >= 0 && r < 1).toBe(true);
    expect(rolls.reduce((x, y) => x + y) / 200).toBeCloseTo(0.5, 0);
  });

  it('reads the clock', () => {
    expect([0, 65_340, 247_999].map(clockText)).toEqual(['0:00,0', '1:05,3', '4:07,9']);
  });
});
