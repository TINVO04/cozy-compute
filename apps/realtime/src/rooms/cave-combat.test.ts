import { describe, expect, it, vi } from 'vitest';
import { CAVE_BLOCKERS, caveFloorLayout, isWalkable, type CaveEnemy } from '@cozy/game-data';
import { CaveCombat } from './cave-combat.js';

const player = () => ({ x: 400, y: 320, dir: 2, connected: true });
const enemy = (id: string, x: number, y: number): CaveEnemy => ({
  id,
  kind: 'slime',
  x,
  y,
  hp: 100,
  maxHp: 100,
  nextAttack: 0,
  windup: 0,
});

describe('dojo techniques in cave combat', () => {
  it('enforces learned skills, energy, cooldowns and a single active cast', () => {
    const c = new CaveCombat(vi.fn()),
      p = player();
    expect(c.start('rain', p, 'p', 1000)).toBe(false);
    expect(c.start('unknown', p, 'p', 1000)).toBe(false);
    c.learned.push('rain');
    c.energy = 43;
    expect(c.start('rain', p, 'p', 1000)).toBe(false);
    c.energy = 100;
    expect(c.start('rain', p, 'p', 1000)).toBe(true);
    expect(c.energy).toBe(56);
    expect(c.start('slash', p, 'p', 1001)).toBe(false);
    c.cancel();
    expect(c.start('rain', p, 'p', 1500)).toBe(false);
  });

  it('resolves area damage after windup, once per living enemy, using any of the 6 equipped weapons', () => {
    const c = new CaveCombat(vi.fn()),
      p = player(),
      hit = vi.fn();
    c.learned.push('spin');
    const enemies = [
      enemy('a', 440, 320),
      enemy('b', 370, 340),
      enemy('far', 650, 320),
      { ...enemy('dead', 410, 320), hp: 0 },
    ];
    c.start('spin', p, 'p', 1000);
    c.update(p, enemies, 'iron', 1400, 50, hit, vi.fn());
    expect(hit).not.toHaveBeenCalled();
    c.update(p, enemies, 'iron', 1500, 50, hit, vi.fn());
    c.update(p, enemies, 'iron', 1600, 50, hit, vi.fn());
    expect(hit.mock.calls.map(([e, n]) => [e.id, n])).toEqual([
      ['a', 28],
      ['b', 28],
    ]);

    hit.mockClear();
    c.energy = 100;
    c.start('spin', p, 'p', 6000);
    c.update(p, enemies, 'frost', 6500, 50, hit, vi.fn());
    expect(hit.mock.calls.map(([e, n]) => [e.id, n])).toEqual([
      ['a', 113],
      ['b', 113],
    ]);
  });

  it('sweeps dash hits once and stops at cave outer walls and interior floor obstacles', () => {
    const c = new CaveCombat(vi.fn()),
      p = { ...player(), x: 1130 },
      hit = vi.fn();
    c.learned.push('wave');
    c.start('wave', p, 'p', 1000);
    const enemies = [enemy('a', 1170, 320)];
    for (let i = 0; i < 9; i++) c.update(p, enemies, 'training', 1520 + i * 50, 50, hit, vi.fn());
    expect(hit).toHaveBeenCalledTimes(1);
    expect(p.x).toBeLessThan(1216);
    expect(p.x).toBeGreaterThan(1150);
    expect(isWalkable(p.x, p.y, CAVE_BLOCKERS)).toBe(true);

    // Interior pillar collision on floor 1: pillar p1 is at x: 396..460, y: 236..276
    const floor1Blockers = caveFloorLayout(1).blockers;
    const p2 = { x: 350, y: 256, dir: 2, connected: true };
    const c2 = new CaveCombat(vi.fn());
    c2.learned.push('step');
    c2.start('step', p2, 'p', 1000);
    for (let i = 0; i < 8; i++) {
      c2.update(p2, [], 'training', 1120 + i * 50, 50, vi.fn(), vi.fn(), { blockers: floor1Blockers });
    }
    expect(p2.x).toBeLessThan(396);
    expect(isWalkable(p2.x, p2.y, floor1Blockers)).toBe(true);
  });

  it('applies mana_storm cooldown reduction and energy regeneration multipliers', () => {
    const c = new CaveCombat(vi.fn()),
      p = player();
    c.learned.push('spin');
    expect(c.start('spin', p, 'p', 1000, { cooldownMult: 0.78 })).toBe(true);
    // Spin base cooldown is 3400ms * 0.78 = 2652ms
    expect(c.cooldowns.spin).toBe(1000 + Math.round(3400 * 0.78));
    const energyAfterStart = c.energy;
    c.cancel();
    c.update(p, [], 'training', 1100, 100, vi.fn(), vi.fn(), { energyRegenMult: 1.8 });
    expect(c.energy).toBeCloseTo(energyAfterStart + (12 * 1.8 * 100) / 1000, 5);
  });

  it('cancels delayed attacks on disconnect and floor transitions', () => {
    const c = new CaveCombat(vi.fn()),
      p = player(),
      hit = vi.fn();
    c.start('slash', p, 'p', 1000);
    p.connected = false;
    c.update(p, [enemy('a', 440, 320)], 'training', 1200, 50, hit, vi.fn());
    expect(c.busy).toBe(false);
    expect(hit).not.toHaveBeenCalled();
    p.connected = true;
    c.start('slash', p, 'p', 2000);
    c.cancel();
    c.update(p, [enemy('a', 440, 320)], 'training', 2300, 50, hit, vi.fn());
    expect(hit).not.toHaveBeenCalled();
  });

  it('supports defensive guard and delayed healing', () => {
    const emit = vi.fn(),
      heal = vi.fn().mockReturnValue(10);
    const c = new CaveCombat(emit),
      p = player();
    c.learned.push('guard', 'heal');
    expect(c.start('guard', p, 'p', 1000)).toBe(true);
    expect(c.guardUntil).toBe(2000);
    c.start('heal', p, 'p', 1100);
    c.update(p, [], 'training', 1899, 50, vi.fn(), heal);
    expect(heal).not.toHaveBeenCalled();
    c.update(p, [], 'training', 1900, 50, vi.fn(), heal);
    expect(heal).toHaveBeenCalledWith(24);
    expect(emit).toHaveBeenLastCalledWith(
      expect.objectContaining({ skill: 'heal', phase: 'cast', amount: 10 }),
    );
  });

  it('auto-aims directional skills toward the nearest enemy in the facing hemisphere and falls back to p.dir', () => {
    const emit = vi.fn();
    const c = new CaveCombat(emit);
    c.learned.push('bolt');
    const p = { x: 400, y: 320, dir: 2, connected: true }; // facing East (angle 0)

    // Enemy slightly diagonally ahead (East-South-East) + another enemy behind (West)
    const enemies = [enemy('behind', 320, 320), enemy('ahead', 520, 370)];
    expect(c.start('bolt', p, 'p', 1000, { enemies })).toBe(true);
    const expectedAngle = Math.atan2(370 - 320, 520 - 400);
    expect(emit).toHaveBeenCalledWith(expect.objectContaining({ skill: 'bolt', angle: expectedAngle }));

    // Verify bolt hits that diagonal enemy when resolved
    const hit = vi.fn();
    c.update(p, enemies, 'training', 1650, 50, hit, vi.fn());
    expect(hit).toHaveBeenCalledTimes(1);
    expect(hit.mock.calls[0]![0].id).toBe('ahead');

    // cancelCast clears windup/dash while preserving active Guard shield
    c.learned.push('guard', 'rain');
    c.energy = 100;
    c.start('guard', p, 'p', 5000);
    expect(c.guardUntil).toBe(6000);
    c.start('rain', p, 'p', 5100, { enemies });
    expect(c.busy).toBe(true);
    c.cancelCast();
    expect(c.busy).toBe(false);
    expect(c.guardUntil).toBe(6000);
    expect(c.isGuarding(5500)).toBe(true);
    expect(c.isGuarding(6001)).toBe(false);
  });

  it('restores +5 energy on slash hit, pushes non-boss enemies on spin, emits phase:hit, and invokes step decoy hooks', () => {
    const emit = vi.fn();
    const c = new CaveCombat(emit);
    c.learned.push('spin', 'step');
    const p = { x: 400, y: 320, dir: 2, connected: true };

    // 1. Slash (Trảm phong) grants +5 energy when hitting >= 1 enemy and emits phase: 'hit'
    c.energy = 50;
    const hitEnemy = enemy('s1', 450, 320);
    c.start('slash', p, 'sess-1', 1000, { enemies: [hitEnemy] });
    c.update(p, [hitEnemy], 'iron', 1200, 50, vi.fn(), vi.fn());
    expect(c.energy).toBeCloseTo(50 + (12 * 50) / 1000 + 5, 5);
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: 'sess-1',
        skill: 'slash',
        phase: 'hit',
        x: 450,
        y: 320,
      }),
    );

    // Whiffed slash does NOT grant +5 bonus energy
    c.energy = 50;
    c.start('slash', p, 'sess-1', 2000, { enemies: [] });
    c.update(p, [], 'iron', 2200, 50, vi.fn(), vi.fn());
    expect(c.energy).toBeCloseTo(50 + (12 * 50) / 1000, 5);

    // 2. Spin (Liên hoa kiếm) pushes non-boss enemies outward by 28px, does NOT push boss
    const mob = enemy('m1', 440, 320);
    const boss = { ...enemy('boss', 360, 320), isBoss: true };
    c.energy = 100;
    c.start('spin', p, 'sess-1', 3000, { enemies: [mob, boss] });
    c.update(p, [mob, boss], 'iron', 3500, 50, vi.fn(), vi.fn());
    expect(mob.x).toBe(468); // pushed +28px east away from player at x=400
    expect(boss.x).toBe(360); // boss stays anchored

    // 3. Step (Ảnh bộ) triggers onStepStart and onStepDash hooks
    const onStepStart = vi.fn();
    const onStepDash = vi.fn();
    c.energy = 100;
    expect(c.start('step', p, 'sess-1', 7000, { onStepStart })).toBe(true);
    expect(onStepStart).toHaveBeenCalledWith(7000);
    c.update(p, [], 'iron', 7120, 50, vi.fn(), vi.fn(), { onStepDash });
    expect(onStepDash).toHaveBeenCalledWith({ x: 400, y: 320 }, expect.objectContaining({ y: 320 }), 7120);
  });
});
