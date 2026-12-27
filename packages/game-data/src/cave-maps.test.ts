import { describe, expect, it } from 'vitest';
import {
  BEAM_FIELDS,
  beamPath,
  CAVE_EXIT,
  CAVE_SPAWN,
  caveArena,
  caveCourt,
  caveFloorLayout,
  caveSpots,
  caveVault,
  CHANT_SPOTS,
  GUARDIAN_WRATH,
  isWalkable,
  LAMP_SPOTS,
  rollDoors,
  ROOM_KINDS,
  roomPlan,
  roomThings,
  TRIP_ROOMS,
  type CaveFloorLayout,
  type CaveRoomKind,
} from './index.js';

const dice = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
const REGIONS = [1, 2, 3, 4, 5, 6];
const FLOORS = Array.from({ length: 18 }, (_, i) => i + 1);
const SPECIAL = REGIONS.flatMap((r) => [caveArena(r), caveCourt(r), caveVault(r)]);

/** Every place one can walk to from the way in, on a grid of 16 dots. */
function reach({ blockers }: CaveFloorLayout): (x: number, y: number) => boolean {
  const seen = new Set<string>();
  const todo = [[Math.round(CAVE_SPAWN.x / 16), Math.round(CAVE_SPAWN.y / 16)]];
  while (todo.length) {
    const [x, y] = todo.pop() as [number, number];
    if (seen.has(`${x},${y}`) || !isWalkable(x * 16, y * 16, blockers)) continue;
    seen.add(`${x},${y}`);
    todo.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return (x, y) =>
    [0, 1, -1].some((dx) =>
      [0, 1, -1].some((dy) => seen.has(`${Math.round(x / 16) + dx},${Math.round(y / 16) + dy}`)),
    );
}

describe('the rooms below', () => {
  it('lead everywhere from the way in: to the doors, the chest and whatever stands in the middle', () => {
    for (const floor of [...FLOORS, ...SPECIAL]) {
      const layout = caveFloorLayout(floor);
      const there = reach(layout);
      for (const [x, y] of [
        [CAVE_EXIT.x, CAVE_EXIT.y],
        [layout.chestPos!.x, layout.chestPos!.y],
        [layout.shrinePos!.x, layout.shrinePos!.y],
        [1132, 232],
        [1132, 300],
        [1132, 416],
        [1132, 532],
        [1132, 600],
      ] as const)
        expect(there(x, y), `${floor}: ${x},${y}`).toBe(true);
      for (const o of layout.obstacles) {
        expect(o.rect.x).toBeGreaterThanOrEqual(64);
        expect(o.rect.x + o.rect.w).toBeLessThan(1040);
      }
    }
  });

  it('have room for a whole wave, and for what is scattered about', () => {
    for (const floor of FLOORS) {
      const layout = caveFloorLayout(floor);
      for (let turn = 0; turn < 18; turn++) {
        const spots = caveSpots(layout, 12, [], turn);
        expect(new Set(spots.map((s) => `${s.x},${s.y}`)).size, `${floor}/${turn}`).toBe(12);
      }
      for (let seed = 1; seed < 9; seed++) {
        const things = roomThings(Math.ceil(floor / 3), 'hunt', layout, [layout.chestPos!], dice(seed));
        for (const kind of ['urn', 'bloom', 'spark', 'spikes'] as const)
          expect(
            things.some((t) => t.kind === kind),
            `${floor} ${kind}`,
          ).toBe(true);
      }
    }
  });

  it('are the guardian’s own, the riddle’s own, or one of three', () => {
    expect(roomPlan(3, 'boss')).toBe(caveArena(3));
    expect(roomPlan(3, 'puzzle')).toBe(caveVault(3));
    expect(roomPlan(3, 'trader')).toBe(caveCourt(3));
    expect(roomPlan(3, 'hunt')).toBeNull();
    expect(caveFloorLayout(caveArena(3)).biome.id).toBe('glowing_fungus');
    for (const wrong of [100, 107, 200, 207, 307, 401]) expect(() => caveFloorLayout(wrong)).toThrow();
  });

  it('bring a riddle on every way down', () => {
    for (let seed = 1; seed < 80; seed++) {
      const rng = dice(seed);
      const seen: CaveRoomKind[] = ['hunt'];
      for (let next = 1; next < TRIP_ROOMS; next++)
        seen.push(...rollDoors(rng, next, [{ kind: 'hunt', goal: 'waves' }], seen).map((d) => d.kind));
      expect(seen).toContain('puzzle');
    }
    expect(ROOM_KINDS.puzzle.name).toBeTruthy();
  });
});

describe('riddles', () => {
  it('can be solved with light, whichever field it is, and stand clear of everything', () => {
    for (const { lamp, goal, mirrors } of BEAM_FIELDS) {
      const ways = Array.from({ length: 2 ** mirrors.length }, (_, n) =>
        beamPath(
          lamp,
          goal,
          mirrors.map((m, i) => ({ ...m, leans: Boolean((n >> i) & 1) })),
        ),
      );
      expect(ways.some((w) => w.arrives)).toBe(true);
      expect(ways.some((w) => !w.arrives)).toBe(true);
      for (const region of REGIONS) {
        const { blockers, chestPos } = caveFloorLayout(caveVault(region));
        for (const p of [...mirrors, lamp, goal, ...CHANT_SPOTS, ...LAMP_SPOTS]) {
          expect(isWalkable(p.x, p.y, blockers)).toBe(true);
          expect(Math.hypot(p.x - chestPos!.x, p.y - chestPos!.y)).toBeGreaterThan(110);
        }
      }
    }
  });
  it('every guardian has a great blow, and says how to live through it', () => {
    expect(GUARDIAN_WRATH).toHaveLength(6);
    for (const w of GUARDIAN_WRATH) {
      expect(w.hint.length).toBeLessThan(60);
      // Never from full health to nothing.
      expect(w.hurts).toBeLessThan(0.5);
      expect([...w.at]).toEqual([...w.at].sort((a, b) => b - a));
    }
  });
});
