import { describe, expect, it } from 'vitest';
import { caveFloorLayout } from './cave.js';
import { reactions, type CaveGem, type GemId } from './cave-gems.js';
import { CAVE_THINGS, roomThings } from './cave-things.js';
import { isWalkable } from './movement.js';

const gems = (...ids: GemId[]): CaveGem[] => ids.map((id) => ({ id, level: 1 }));
const dice = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

describe('two kinds together', () => {
  it('need two gems of each, and a rare weapon counts as one of its own', () => {
    expect(reactions(gems('ember', 'blast', 'rime'), 'iron')).toEqual([]);
    expect(reactions(gems('ember', 'blast', 'rime'), 'frost')).toEqual(['steam']);
    expect(reactions(gems('oath', 'mend', 'skin', 'quake'), 'iron')).toEqual(['bulwark']);
    expect(reactions(gems('ember', 'blast', 'arc', 'static', 'rime'), 'frost')).toEqual([
      'steam',
      'overload',
      'conduct',
    ]);
  });
});

describe('things in the rooms', () => {
  it('stand where one can get at them, apart from each other, in every room of every region', () => {
    for (let floor = 1; floor <= 18; floor++) {
      const layout = caveFloorLayout(floor);
      const region = Math.ceil(floor / 3);
      for (const kind of ['hunt', 'elite', 'boss'] as const)
        for (let seed = 1; seed < 12; seed++) {
          const things = roomThings(region, kind, layout, [], dice(seed));
          expect(things.length, `${floor} ${kind}`).toBeGreaterThan(0);
          for (const [i, t] of things.entries()) {
            expect(t.hp).toBe(CAVE_THINGS[t.kind].hp);
            if (t.kind !== 'islet')
              expect(isWalkable(t.x, t.y, layout.blockers), `${floor} ${t.kind}`).toBe(true);
            for (const other of things.slice(i + 1))
              if (t.kind !== 'islet' && other.kind !== 'islet')
                expect(Math.hypot(t.x - other.x, t.y - other.y)).toBeGreaterThan(30);
          }
        }
    }
  });

  it('islets are whole, and far enough apart to matter', () => {
    for (let floor = 13; floor <= 18; floor++) {
      const layout = caveFloorLayout(floor);
      const islets = roomThings(Math.ceil(floor / 3), 'boss', layout, [], dice(3)).filter(
        (t) => t.kind === 'islet',
      );
      expect(islets, `${floor}`).toHaveLength(3);
      for (const [i, a] of islets.entries()) {
        for (const dx of [-70, 0, 70]) expect(isWalkable(a.x + dx, a.y, layout.blockers)).toBe(true);
        for (const b of islets.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(250);
      }
    }
  });

  it('are nowhere to be found in a room of rest', () => {
    for (const kind of ['rest', 'trader', 'mystery', 'mine'] as const)
      expect(roomThings(2, kind, caveFloorLayout(4), [], dice(5))).toEqual([]);
  });
});
