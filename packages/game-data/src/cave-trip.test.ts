import { describe, expect, it } from 'vitest';
import { CAVE_RESOURCES, CAVE_WEAPONS, caveFloorLayout, caveSpots } from './cave.js';
import {
  CAVE_GEMS,
  GEM_ELEMENT_IDS,
  gemText,
  resonances,
  rollGems,
  setGem,
  startingGems,
  STARTING_GEMS,
  type CaveGem,
} from './cave-gems.js';
import {
  BOSS_HEALTH,
  bagValue,
  burstCost,
  canPay,
  CAVE_REGIONS,
  carryEssence,
  emptyBag,
  HAUL_BY_ROOM,
  haulBetween,
  HUNT_HEALTH,
  regionHaul,
  regionOpen,
  rollDoors,
  roomFloor,
  roomFoes,
  splitBag,
  TEMPER_MAX,
  temperCost,
  temperPower,
  TRIP_ROOMS,
  type CaveDoor,
  type CaveRoomKind,
} from './cave-trip.js';
import { isWalkable } from './movement.js';

/** The same numbers every time. */
const dice = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

describe('a day in the cave', () => {
  it('gives exactly as many Coin as it always did', () => {
    const worth = CAVE_REGIONS.map(({ region }) => bagValue({ resources: regionHaul(region), essence: 0 }));
    expect(worth).toEqual([702, 1308, 2028, 2469, 3051, 4356]);
    expect(worth.reduce((a, b) => a + b)).toBe(13_914);
  });

  it('hands the haul out room by room without losing or adding a stone', () => {
    for (const { region } of CAVE_REGIONS) {
      const sum = emptyBag().resources;
      let from = 0;
      for (const to of [0.03, 0.12, 0.2, ...HAUL_BY_ROOM.slice(2)]) {
        const part = haulBetween(region, from, to);
        for (const r of CAVE_RESOURCES) sum[r.id] += part[r.id];
        from = to;
      }
      expect(sum).toEqual(regionHaul(region));
    }
  });
});

describe('the bag', () => {
  it('loses half of every kind on a fall, rounded down, so a single stone is safe', () => {
    const bag = { resources: { stone: 5, iron: 1, crystal: 0, obsidian: 8, void_shard: 3 }, essence: 7 };
    const { kept, lost } = splitBag(bag, 'fall');
    expect(lost).toEqual({
      resources: { stone: 2, iron: 0, crystal: 0, obsidian: 4, void_shard: 1 },
      essence: 3,
    });
    expect(kept.resources.stone).toBe(3);
    expect(splitBag(bag, 'leave').lost.resources.obsidian).toBe(2);
    expect(splitBag(bag, 'home').kept).toEqual(bag);
  });

  it('pays for carrying it on in essence, up to half', () => {
    expect(carryEssence(4356, 0)).toBe(0);
    expect(carryEssence(4356, 0.5)).toBe(54);
    expect(carryEssence(4356, 2)).toBe(54);
  });
});

describe('the way down', () => {
  it('opens a region once the floor above is done', () => {
    expect(CAVE_REGIONS.map((r) => regionOpen(r.region, 0))).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(regionOpen(3, 5)).toBe(false);
    expect(regionOpen(3, 6)).toBe(true);
    expect(regionOpen(7, 18)).toBe(false);
    expect([0, 1, 2, 3, 4, 5].map((room) => roomFloor(4, room))).toEqual([10, 10, 11, 11, 12, 12]);
  });

  it('always offers a real choice, water before the guardian, and an elite in time', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const rng = dice(seed);
      const past: CaveDoor[] = [{ id: 'x', kind: 'hunt', goal: 'waves' }];
      const seen: CaveRoomKind[] = [];
      for (let next = 1; next < TRIP_ROOMS; next++) {
        const doors = rollDoors(rng, next, past, seen);
        const kinds = doors.map((d) => d.kind);
        expect(new Set(kinds).size).toBe(kinds.length);
        if (next === TRIP_ROOMS - 1) expect(kinds).toEqual(['boss']);
        else expect(kinds.length).toBeGreaterThanOrEqual(2);
        if (next === TRIP_ROOMS - 2) expect(kinds).toContain('rest');
        const hunt = doors.find((d) => d.kind === 'hunt');
        if (hunt) expect(hunt.goal).not.toBe(past.at(-1)!.goal);
        seen.push(...kinds);
        past.push(doors[Math.floor(rng() * doors.length)]!);
      }
      expect(seen).toContain('elite');
    }
  });

  it('has the health it says in every room, and foes that stand on free ground', () => {
    for (const { region } of CAVE_REGIONS) {
      const waves = roomFoes(region, 2, { kind: 'hunt', goal: 'waves' }, dice(region));
      const sum = waves.flat().reduce((a, e) => a + e.maxHp, 0);
      expect(Math.abs(sum / HUNT_HEALTH[region - 1]! - 1)).toBeLessThan(0.02);
      const [[boss, ...rest]] = roomFoes(region, 5, { kind: 'boss' }, dice(region)) as [
        [NonNullable<unknown> & (typeof waves)[number][number], ...(typeof waves)[number]],
      ];
      expect(boss.maxHp).toBe(BOSS_HEALTH[region - 1]);
      expect(boss.keeper).toBe(true);
      expect(new Set([boss, ...rest].map((e) => e.id)).size).toBe(rest.length + 1);
      for (let i = 0; i < 3; i++) {
        const layout = caveFloorLayout(roomFloor(region, 0) + i);
        const spots = caveSpots(layout, 8, [], region + i, true);
        expect(new Set(spots.map((p) => `${p.x},${p.y}`)).size).toBe(8);
        for (const p of spots) expect(isWalkable(p.x, p.y, layout.blockers)).toBe(true);
      }
    }
  });
});

describe('gems', () => {
  it('has four of each kind, every one with words for each level', () => {
    for (const e of GEM_ELEMENT_IDS) expect(CAVE_GEMS.filter((g) => g.element === e)).toHaveLength(4);
    for (const g of CAVE_GEMS)
      for (const level of [1, 2, 3] as const) expect(gemText({ id: g.id, level })).not.toContain('{v}');
  });

  it('resonates with three of a kind, a rare weapon counting as one', () => {
    const two: CaveGem[] = [
      { id: 'ember', level: 1 },
      { id: 'melt', level: 1 },
    ];
    expect(resonances(two, 'iron')).toEqual([]);
    expect(resonances(two, 'flame')).toEqual(['fire']);
    expect(resonances([...two, { id: 'blast', level: 1 }], 'iron')).toEqual(['fire']);
  });

  it('raises a gem found twice, and asks what to give up when there is no room', () => {
    const full = (['ember', 'melt', 'rime', 'arc', 'skin'] as const).map((id) => ({ id, level: 1 as const }));
    expect(setGem(full, { id: 'ember', level: 2 })!.find((g) => g.id === 'ember')!.level).toBe(2);
    expect(setGem(full, { id: 'heart', level: 1 })).toBeNull();
    expect(setGem(full, { id: 'heart', level: 1 }, 'arc')!.map((g) => g.id)).toEqual([
      'ember',
      'melt',
      'rime',
      'heart',
      'skin',
    ]);
  });

  it('hands out enough at the gate to resonate from the fourth region on', () => {
    for (const [i, count] of STARTING_GEMS.entries())
      for (const element of GEM_ELEMENT_IDS) {
        const gems = startingGems(i + 1, element, dice(i * 7 + 3));
        expect(new Set(gems.map((g) => g.id)).size).toBe(count);
        if (count >= 3) expect(resonances(gems, 'training')).toContain(element);
      }
  });

  it('never offers the same gem twice, nor one that is finished', () => {
    const gems: CaveGem[] = [{ id: 'ember', level: 3 }];
    for (let seed = 1; seed < 200; seed++) {
      const offer = rollGems(dice(seed), gems, 'flame');
      expect(new Set(offer.map((g) => g.id)).size).toBe(3);
      expect(offer.some((g) => g.id === 'ember')).toBe(false);
    }
  });
});

describe('tempering', () => {
  it('goes to five for every weapon, dearer for the rare, and never more than a fifth stronger', () => {
    for (const w of CAVE_WEAPONS) {
      for (let level = 0; level < TEMPER_MAX; level++) expect(temperCost(w.id, level)).not.toBeNull();
      expect(temperCost(w.id, TEMPER_MAX)).toBeNull();
    }
    expect(temperPower(5)).toBeCloseTo(1.2);
    expect(temperPower(9)).toBeCloseTo(1.2);
    expect([0, 2, 3, 4, 5].map(burstCost)).toEqual([100, 100, 90, 90, 80]);
    expect(temperCost('frost', 4)!.essence).toBeGreaterThan(temperCost('iron', 4)!.essence);
    expect(canPay(emptyBag(), temperCost('iron', 0)!)).toBe(false);
    expect(canPay(temperCost('iron', 2)!, temperCost('iron', 2)!)).toBe(true);
  });
});
