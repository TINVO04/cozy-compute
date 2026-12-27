import { describe, expect, it, vi } from 'vitest';
import {
  artHaste,
  artPower,
  CAVE_BLOCKERS,
  FIRST_SET,
  MARTIAL_SKILLS,
  caveFloorLayout,
  isWalkable,
  type CaveEnemy,
  type Rect,
} from '@cozy/game-data';
import { CaveCombat } from './cave-combat.js';

const player = () => ({ x: 400, y: 320, dir: 2, connected: true });
const enemy = (id: string, x: number, y: number, more: Partial<CaveEnemy> = {}): CaveEnemy => ({
  id,
  kind: 'slime',
  x,
  y,
  hp: 100,
  maxHp: 100,
  nextAttack: 0,
  windup: 0,
  ...more,
});
const skill = (id: string) => MARTIAL_SKILLS.find((s) => s.id === id)!;
const OPEN: Rect[] = [];
/** Somebody who knows what the dojo teaches first. */
const fresh = (emit: ConstructorParameters<typeof CaveCombat>[0]) =>
  Object.assign(new CaveCombat(emit), { set: [...FIRST_SET] });

describe('dojo techniques in cave combat', () => {
  it('knows only the four that were taken along, each in its own time and one after the other', () => {
    const c = fresh(vi.fn()),
      p = player();
    c.set = ['rain', 'spin', 'guard', 'step'];
    expect(c.start('heal', p, 'p', 1000)).toBe(false);
    expect(c.start('slash', p, 'p', 1000)).toBe(false);
    expect(c.start('unknown', p, 'p', 1000)).toBe(false);
    // It takes inner energy, and without enough of it nothing happens and nothing has to be waited for.
    c.energy = skill('rain').energy - 1;
    expect(c.start('rain', p, 'p', 1000)).toBe(false);
    expect(c.wait('rain', 1000)).toBe(0);
    c.energy = 100;
    expect(c.start('rain', p, 'p', 1000)).toBe(true);
    expect(c.energy).toBe(100 - skill('rain').energy);
    expect(c.start('spin', p, 'p', 1001)).toBe(false);
    c.cancel();
    expect(c.start('rain', p, 'p', 1500)).toBe(false);
    expect(c.start('spin', p, 'p', 1500)).toBe(true);
    c.cancel();
    expect(c.start('rain', p, 'p', 1000 + skill('rain').cooldown)).toBe(true);
  });

  it('hurts everybody around once, as much as the weapon does in so many seconds', () => {
    const c = fresh(vi.fn()),
      p = player(),
      hit = vi.fn();
    const foes = [
      enemy('a', 440, 320),
      enemy('b', 370, 340),
      enemy('far', 650, 320),
      enemy('dead', 410, 320, { hp: 0 }),
    ];
    c.start('spin', p, 'p', 1000);
    c.update(p, foes, 50, 1000 + skill('spin').windup - 10, 50, hit, vi.fn());
    expect(hit).not.toHaveBeenCalled();
    c.update(p, foes, 50, 1000 + skill('spin').windup, 50, hit, vi.fn());
    c.update(p, foes, 50, 2200, 50, hit, vi.fn());
    expect(hit.mock.calls.map(([e, n]) => [e.id, n])).toEqual([
      ['a', 80],
      ['b', 80],
    ]);
  });

  it('gets better with every seal that was found', () => {
    const c = fresh(vi.fn()),
      p = player(),
      hit = vi.fn();
    c.known = { spin: 4 };
    c.start('spin', p, 'p', 1000);
    expect(c.wait('spin', 1000)).toBe(Math.round(skill('spin').cooldown * artHaste(4)));
    c.update(p, [enemy('a', 440, 320)], 50, 1200, 50, hit, vi.fn());
    expect(hit.mock.calls[0]![1]).toBe(Math.round(50 * skill('spin').damage * artPower(4)));
  });

  it('dashes to the nearest foe, hits once and stops at rock', () => {
    const c = fresh(vi.fn()),
      p = { ...player(), x: 1130, dir: 1 },
      hit = vi.fn();
    // Behind their back, but there is nobody else.
    const foes = [enemy('a', 1170, 320)];
    c.start('wave', p, 'p', 1000, { enemies: foes });
    for (let i = 0; i < 9; i++) c.update(p, foes, 20, 1100 + i * 50, 50, hit, vi.fn());
    expect(hit).toHaveBeenCalledTimes(1);
    expect(p.x).toBeLessThan(1216);
    expect(p.x).toBeGreaterThan(1150);
    expect(isWalkable(p.x, p.y, CAVE_BLOCKERS)).toBe(true);

    const { blockers } = caveFloorLayout(1);
    const p2 = { x: 350, y: 256, dir: 2, connected: true };
    const c2 = fresh(vi.fn());
    c2.set = ['step'];
    c2.start('step', p2, 'p', 1000);
    for (let i = 0; i < 8; i++) c2.update(p2, [], 20, 1000 + i * 50, 50, vi.fn(), vi.fn(), { blockers });
    expect(p2.x).toBeLessThan(396);
    expect(isWalkable(p2.x, p2.y, blockers)).toBe(true);
  });

  it('steps where one is running to, not only where one looks', () => {
    const c = fresh(vi.fn()),
      p = player(),
      onStepStart = vi.fn(),
      onStepDash = vi.fn();
    c.set = ['step'];
    expect(c.start('step', p, 'p', 7000, { heading: -Math.PI / 2, onStepStart })).toBe(true);
    expect(onStepStart).toHaveBeenCalledWith(7000);
    const opts = { blockers: OPEN, onStepDash };
    for (let i = 0; i < 8; i++) c.update(p, [], 20, 7000 + i * 50, 50, vi.fn(), vi.fn(), opts);
    expect(onStepDash).toHaveBeenCalledTimes(1);
    expect(p.x).toBeCloseTo(400, 0);
    expect(p.y).toBeLessThan(200);
  });

  it('comes back sooner with haste, and at once when hurried all the way', () => {
    const c = fresh(vi.fn()),
      p = player();
    expect(c.start('spin', p, 'p', 1000, { haste: 0.75 })).toBe(true);
    expect(c.wait('spin', 1000)).toBe(Math.round(skill('spin').cooldown * 0.75));
    c.cancel();
    c.hurry(0.5, 1000);
    expect(c.wait('spin', 1000)).toBe(Math.round(skill('spin').cooldown * 0.375));
    c.hurry(1, 1000);
    expect(c.wait('spin', 1000)).toBe(0);
    c.energy = 10;
    c.update(p, [], 20, 1100, 100, vi.fn(), vi.fn(), { trickle: 6 });
    expect(c.energy).toBeCloseTo(10.6, 5);
  });

  it('forgets what was on its way when somebody leaves the line or the room', () => {
    const c = fresh(vi.fn()),
      p = player(),
      hit = vi.fn();
    c.start('spin', p, 'p', 1000);
    p.connected = false;
    c.update(p, [enemy('a', 440, 320)], 20, 1200, 50, hit, vi.fn());
    expect(c.busy).toBe(false);
    p.connected = true;
    c.start('bolt', p, 'p', 2000);
    c.cancel();
    c.update(p, [enemy('a', 440, 320)], 20, 2300, 50, hit, vi.fn());
    expect(hit).not.toHaveBeenCalled();
  });

  it('guards, heals, and keeps the guard up when a technique is broken off', () => {
    const emit = vi.fn(),
      heal = vi.fn().mockReturnValue(10);
    const c = fresh(emit),
      p = player();
    c.set = ['guard', 'heal', 'rain'];
    expect(c.start('guard', p, 'p', 1000)).toBe(true);
    expect(c.isGuarding(2500)).toBe(true);
    expect(c.isGuarding(2700)).toBe(false);
    c.start('heal', p, 'p', 1100);
    c.update(p, [], 20, 1390, 50, vi.fn(), heal);
    expect(heal).not.toHaveBeenCalled();
    c.update(p, [], 20, 1400, 50, vi.fn(), heal);
    expect(heal).toHaveBeenCalledWith(28, undefined);
    expect(emit).toHaveBeenLastCalledWith(
      expect.objectContaining({ skill: 'heal', phase: 'cast', amount: 10 }),
    );
    c.start('rain', p, 'p', 1500);
    expect(c.busy).toBe(true);
    c.cancelCast();
    expect(c.busy).toBe(false);
    expect(c.isGuarding(1600)).toBe(true);
  });

  it('turns to the nearest foe, those ahead before those behind', () => {
    const emit = vi.fn();
    const c = fresh(emit);
    const p = player();
    const foes = [enemy('behind', 320, 320), enemy('ahead', 520, 370), enemy('line', 640, 420)];
    expect(c.start('bolt', p, 'p', 1000, { enemies: foes })).toBe(true);
    expect(emit).toHaveBeenCalledWith(expect.objectContaining({ skill: 'bolt', angle: Math.atan2(50, 120) }));
    // It goes through everybody in its way.
    const hit = vi.fn();
    c.update(p, foes, 20, 1300, 50, hit, vi.fn(), { blockers: OPEN });
    expect(hit.mock.calls.map(([e]) => e.id)).toEqual(['ahead', 'line']);
  });

  it('is stopped by rock when it flies', () => {
    const c = fresh(vi.fn()),
      p = player(),
      hit = vi.fn();
    const foes = [enemy('a', 600, 320)];
    c.start('bolt', p, 'p', 1000, { enemies: foes });
    c.update(p, foes, 20, 1300, 50, hit, vi.fn(), { blockers: [{ x: 480, y: 280, w: 40, h: 80 }] });
    expect(hit).not.toHaveBeenCalled();
  });

  it('lets the rain fall where most of them stand', () => {
    const emit = vi.fn(),
      hit = vi.fn();
    const c = fresh(emit),
      p = player();
    c.set = ['rain'];
    const foes = [enemy('one', 440, 320), enemy('b', 600, 320), enemy('c', 630, 340)];
    c.start('rain', p, 'p', 1000, { enemies: foes });
    expect(emit).toHaveBeenCalledWith(expect.objectContaining({ far: 200 }));
    // Walking on does not move it.
    p.x = 300;
    c.update(p, foes, 20, 1600, 50, hit, vi.fn(), { blockers: OPEN });
    expect(hit.mock.calls.map(([e]) => e.id)).toEqual(['b', 'c']);
  });

  it('pushes common foes away and never a guardian', () => {
    const c = fresh(vi.fn()),
      p = player();
    const mob = enemy('m', 440, 320);
    const boss = enemy('boss', 360, 320, { isBoss: true });
    c.start('spin', p, 'p', 3000);
    c.update(p, [mob, boss], 20, 3500, 50, vi.fn(), vi.fn(), { blockers: OPEN });
    expect(mob.x).toBe(468);
    expect(boss.x).toBe(360);
  });
});

describe('the forms of the techniques', () => {
  const run = (
    set: 'wave' | 'spin' | 'bolt' | 'rain' | 'guard',
    side: 'a' | 'b',
    foes: CaveEnemy[],
    onHit?: (e: CaveEnemy) => void,
  ) => {
    const c = fresh(vi.fn()),
      p = player(),
      batter = vi.fn();
    const hits: [string, number][] = [];
    c.set = [set];
    c.form = { [set]: side };
    c.start(set, p, 'p', 1000, { enemies: foes });
    for (let now = 1050; now < 4000; now += 50)
      c.update(
        p,
        foes,
        100,
        now,
        50,
        (e, n) => {
          hits.push([e.id, n]);
          onHit?.(e);
        },
        vi.fn(),
        { blockers: OPEN, batter },
      );
    return { c, p, hits, batter };
  };

  it('wave: further, or again at once after a kill', () => {
    expect(run('wave', 'a', []).p.x).toBeGreaterThan(600);
    const foe = enemy('a', 440, 320);
    const { c } = run('wave', 'b', [foe], (e) => (e.hp = 0));
    expect(c.wait('wave', 1200)).toBe(0);
    expect(run('wave', 'b', [enemy('a', 440, 320)]).c.wait('wave', 1200)).toBeGreaterThan(0);
  });
  it('spin: draws them in, or turns twice', () => {
    const foe = enemy('a', 500, 320);
    run('spin', 'a', [foe]);
    expect(foe.x).toBeLessThan(450);
    expect(run('spin', 'b', [enemy('a', 440, 320)]).hits.map(([, n]) => n)).toEqual([160, 96]);
  });
  it('bolt: fans out, or puts all into one', () => {
    const foes = () => [enemy('a', 520, 320), enemy('b', 520, 370), enemy('c', 620, 320)];
    expect(run('bolt', 'a', foes()).hits.map(([id]) => id)).toEqual(['a', 'b', 'c']);
    expect(run('bolt', 'b', foes()).hits).toEqual([['a', 360]]);
  });
  it('rain: falls three times, or breaks the stand of a great one', () => {
    expect(run('rain', 'a', [enemy('a', 520, 320)]).hits.map(([, n]) => n)).toEqual([160, 160, 160]);
    const heavy = run('rain', 'b', [enemy('a', 520, 320)]).batter;
    expect(heavy).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }), 45);
  });
  it('guard: holds for longer', () => {
    expect(run('guard', 'b', []).c.isGuarding(3900)).toBe(true);
    expect(run('guard', 'a', []).c.isGuarding(3900)).toBe(false);
  });
});
