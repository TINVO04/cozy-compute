import { describe, expect, it } from 'vitest';
import { SWORDS } from './items.js';
import { aimAt, inTheWay, swordHit } from './sword-hits.js';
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

  it('gives every kind of weapon a way of its own', () => {
    const hit = (sword: string, act: string) => swordHit(sword, act)!;
    const [spear, axe, bow, staff] = [
      hit('spear_iron', 'thu1'),
      hit('axe_mountain', 'riu1'),
      hit('bow_hunter', 'cun1'),
      hit('staff_spirit', 'tru1'),
    ];
    // A spear reaches further than a sword and runs through a row, an axe takes in more at once.
    expect(spear.reach).toBeGreaterThan(hit('sword_iron', 'iro1').reach);
    expect(spear.line).toBeGreaterThan(0);
    expect(axe.most).toBeGreaterThan(hit('sword_iron', 'iro1').most);
    // What flies leaves within the blow and is worth a little less than a cut of the same length.
    for (const shot of [bow, staff]) {
      expect(shot.flies).toBeGreaterThan(0);
      expect(shot.lands[0]).toBeLessThan(shot.pace);
      expect(shot.reach).toBeGreaterThan(200);
      expect(shot.power / shot.pace).toBeLessThan(
        hit('sword_iron', 'iro1').power / hit('sword_iron', 'iro1').pace,
      );
    }
    // Two cuts share the power of one blow.
    const twice = hit('twin_moon', 'dao4');
    expect(twice.lands).toHaveLength(2);
    expect(twice.power).toBeLessThan(1);
    expect(hit('shield_turtle', 'khi5').guards).toBeGreaterThan(0);
  });

  it('teaches a secret technique for the rarest weapons only', () => {
    for (const [id, style] of Object.entries(SWORD_STYLES))
      expect(Boolean(style.secret), id).toBe(['defiant', 'sovereign'].includes(SWORDS[id]!.rarity));
  });

  it('knows who stands in the way of a thrust', () => {
    const thrust = { reach: 140, arc: 1, line: 20 };
    const from = { x: 0, y: 0 };
    expect(inTheWay(thrust, from, { x: 120, y: 10 }, 0)).toBe(true);
    expect(inTheWay(thrust, from, { x: 120, y: 60 }, 0)).toBe(false);
    expect(inTheWay(thrust, from, { x: -40, y: 0 }, 0)).toBe(false);
    expect(inTheWay(thrust, from, { x: 160, y: 0 }, 0)).toBe(false);
    // The same downwards, and aslant.
    expect(inTheWay(thrust, from, { x: 10, y: 120 }, Math.PI / 2)).toBe(true);
    expect(inTheWay(thrust, from, { x: 60, y: 120 }, Math.PI / 2)).toBe(false);
    expect(inTheWay(thrust, from, { x: 70, y: 70 }, Math.PI / 4)).toBe(true);
    expect(inTheWay(thrust, from, { x: 70, y: -70 }, Math.PI / 4)).toBe(false);
    expect(inTheWay({ reach: 100, arc: 1 }, from, { x: 50, y: 50 }, 0)).toBe(true);
  });
});
