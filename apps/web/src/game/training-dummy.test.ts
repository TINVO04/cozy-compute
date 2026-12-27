import { CAVE_WEAPONS, SECRET_POWER, SOUL_IDS, SOULS, swordHit, swordStyle } from '@cozy/game-data';
import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { setGameSpeed, stepGame } from './game-speed';
import { blowOf, worthOf } from './training-dummy';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('./martial-effects', () => ({ facingOf: () => 0 }));

describe('the snowman that is struck', () => {
  it('knows every blow of every weapon, soul and bare hand', () => {
    for (const id of [...CAVE_WEAPONS.map((w) => w.swordItemId), ...SOUL_IDS.map((s) => SOULS[s].weapon)]) {
      const style = swordStyle(id)!;
      for (const act of [...style.chain, style.heavy, style.secret?.act, style.grand?.act]) {
        if (!act) continue;
        const hit = blowOf(id, act);
        expect(hit, `${id} ${act}`).toBeTruthy();
        expect(worthOf(id, hit!).damage, `${id} ${act}`).toBeGreaterThan(0);
      }
    }
    for (const act of ['jab', 'cross', 'hook', 'smash'] as const)
      expect(worthOf(null, blowOf(null, act)!).damage).toBeGreaterThan(0);
  });

  it('is hurt as much as somebody in the cave', () => {
    const flame = CAVE_WEAPONS.find((w) => w.swordItemId === 'sword_flame')!;
    const hit = swordHit('sword_flame', swordStyle('sword_flame')!.secret!.act)!;
    expect(worthOf('sword_flame', hit).damage).toBeCloseTo(flame.damage * hit.power * SECRET_POWER);
  });
});

describe('the speed of the game', () => {
  const start = () => {
    const seen: [number, number][] = [];
    const scene = { tweens: { timeScale: 1 } };
    const game = {
      loop: { callback: vi.fn((t: number, d: number) => void seen.push([t, d])) },
      scene: { getScenes: () => [scene] },
    } as unknown as Phaser.Game;
    let now = 1000;
    const frame = () =>
      (game.loop as unknown as { callback(t: number, d: number): void }).callback((now += 16), 16);
    return { game, scene, seen, frame };
  };

  it('slows pictures and tweens down together, and lets go of them again', () => {
    const { game, scene, seen, frame } = start();
    setGameSpeed(game, 0.25);
    frame();
    frame();
    expect(seen[1]![0] - seen[0]![0]).toBeCloseTo(4);
    expect(seen[1]![1]).toBeCloseTo(4);
    expect(scene.tweens.timeScale).toBe(0.25);
    setGameSpeed(game, 1);
    frame();
    expect(seen.at(-1)).toEqual([1048, 16]);
    expect(scene.tweens.timeScale).toBe(1);
  });

  it('stands still, but for a step at a time', () => {
    const { game, seen, frame } = start();
    setGameSpeed(game, 0);
    for (let i = 0; i < 20; i++) frame();
    expect(seen.at(-1)![0] - seen[0]![0]).toBeLessThan(0.1);
    const before = seen.at(-1)![0];
    stepGame(game, 40);
    for (let i = 0; i < 40; i++) frame();
    expect(seen.at(-1)![0] - before).toBeGreaterThan(39);
    expect(seen.at(-1)![0] - before).toBeLessThan(45);
  });
});
