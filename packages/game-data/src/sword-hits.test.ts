import { describe, expect, it } from 'vitest';
import { aimAt, swordHit } from './sword-hits.js';
import { SWORD_STYLES } from './sword-styles.js';

describe('what a blow does', () => {
  it('knows every blow of a school, and no blow of another', () => {
    for (const [sword, style] of Object.entries(SWORD_STYLES)) {
      const kinds = style.chain.map((act) => swordHit(sword, act)?.kind);
      expect(new Set(kinds)).toEqual(new Set(['light']));
      expect(swordHit(sword, style.chain.at(-1)!)?.step).toBe(3);
      expect(swordHit(sword, style.heavy)?.kind).toBe('heavy');
      if (style.secret) expect(swordHit(sword, style.secret.act)?.kind).toBe('secret');
    }
    expect(swordHit('sword_training', 'fla7')).toBeNull();
    expect(swordHit('sword_flame', 'jab')).toBeNull();
    // A name every object knows is still no sword.
    expect(swordHit('constructor', 'tre1')?.kind).toBe('light');
  });

  it('makes a heavy blow worth its time, and a secret one worth its rest', () => {
    for (const [sword, style] of Object.entries(SWORD_STYLES)) {
      const all = (act: string) => {
        const hit = swordHit(sword, act)!;
        return hit.power * hit.lands.length;
      };
      const best = Math.max(...style.chain.map(all));
      expect(all(style.heavy)).toBeGreaterThan(best);
      if (style.secret) expect(all(style.secret.act)).toBeGreaterThan(all(style.heavy) * 1.5);
    }
  });

  it('turns to whom the player points at, or else to the nearest', () => {
    const left = { x: -40, y: 0, hp: 5 };
    const right = { x: 60, y: 0, hp: 5 };
    const from = { x: 0, y: 0 };
    expect(aimAt(from, [right, left], 100)).toBe(left);
    expect(aimAt(from, [right, left], 100, 2)).toBe(right);
    expect(aimAt(from, [right, { ...left, hp: 0 }], 100)).toBe(right);
    expect(aimAt(from, [right], 50)).toBeNull();
  });
});
