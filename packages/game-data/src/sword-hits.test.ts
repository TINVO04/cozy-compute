import { describe, expect, it } from 'vitest';
import { CAVE_WEAPONS } from './cave.js';
import { weaponPace } from './cave-week.js';
import { SWORDS } from './items.js';
import {
  aimAt,
  BOW_DRAW,
  drawCharge,
  drawnShot,
  inTheWay,
  isDrawnShot,
  leavesAt,
  swordHit,
} from './sword-hits.js';
import { guardPace, SWORD_STYLES } from './sword-styles.js';
import { weaponTraits } from './weapon-traits.js';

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
    // What flies leaves within the blow, and let go in haste is worth no more than a cut of the same length.
    for (const shot of [bow, staff]) {
      expect(shot.flies).toBeGreaterThan(0);
      expect(shot.lands[0]).toBeLessThan(shot.pace);
      expect(shot.reach).toBeGreaterThan(200);
      const hasty = shot === bow ? drawnShot(shot, 0) : shot;
      expect(hasty.power / shot.pace).toBeLessThanOrEqual(
        hit('sword_iron', 'iro1').power / hit('sword_iron', 'iro1').pace + 1e-9,
      );
    }
    // The strong spell of a staff goes just as far, through several, and hits harder than a quick bolt.
    const spell = hit('staff_spirit', 'tru4');
    expect(spell.flies).toBeGreaterThan(0);
    expect(spell.reach).toBeGreaterThan(staff.reach);
    expect(spell.most).toBeGreaterThan(3);
    expect(spell.power).toBeGreaterThan(staff.power * 1.5);
    // The board is driven home with a step ahead and throws people back.
    const bash = hit('shield_bronze', 'khi4');
    expect(bash.most).toBeGreaterThan(hit('shield_bronze', 'khi1').most);
    expect(bash.rush).toBeGreaterThan(20);
    expect(bash.pushes).toBeGreaterThan(bash.rush!);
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

  it('makes a shot stronger the longer the string is held', () => {
    expect([0, BOW_DRAW.from, -50, NaN].map(drawCharge)).toEqual([0, 0, 0, 0]);
    expect(drawCharge((BOW_DRAW.from + BOW_DRAW.full) / 2)).toBeCloseTo(0.5);
    expect([BOW_DRAW.full, 60_000].map(drawCharge)).toEqual([1, 1]);
    const plain = swordHit('bow_hunter', 'cun1')!;
    const [tap, half, full] = [0, 0.5, 1].map((u) => drawnShot(plain, u)) as [
      typeof plain,
      typeof plain,
      typeof plain,
    ];
    expect(tap.power).toBeCloseTo(plain.power * 0.75);
    expect(full.power).toBeCloseTo(plain.power * 2.6);
    expect(half.power).toBeCloseTo((tap.power + full.power) / 2);
    expect(tap.reach).toBeLessThan(plain.reach);
    expect(full.reach).toBeGreaterThan(plain.reach);
    expect(full.flies).toBeGreaterThan(tap.flies!);
    // Nobody can ask for more than all.
    expect(drawnShot(plain, 7)).toEqual(full);
    // A tap leaves at its own pace, a held string as soon as it is let go.
    expect(leavesAt(plain, 80)).toBe(plain.lands[0]);
    expect(leavesAt(plain, 1500)).toBeLessThan(1600);
  });

  it('makes what is heavy slower to strike with and to run with, but not worth any less', () => {
    const chain = (id: string) => SWORD_STYLES[id]!.chain.map((act) => swordHit(id, act)!);
    const pace = (id: string) => chain(id).reduce((sum, h) => sum + h.pace, 0) / chain(id).length;
    for (const heavy of ['sword_ancient', 'axe_mountain', 'shield_bronze']) {
      expect(guardPace(heavy)).toBeLessThan(1);
      for (const light of ['sword_iron', 'sword_flame', 'twin_swallow'])
        expect(pace(heavy)).toBeGreaterThan(pace(light) * 1.5);
    }
    for (const id of ['sword_iron', 'twin_moon', 'spear_iron', 'bow_hunter', null])
      expect(guardPace(id)).toBe(1);
    // A slow blow hits harder, so over time it comes to the same.
    const worth = (id: string) => chain(id)[0]!.power / chain(id)[0]!.pace;
    expect(worth('axe_mountain')).toBeCloseTo(worth('sword_iron'));
  });

  it('draws only the light shots of a bow', () => {
    expect(['cun1', 'cun2', 'cun4', 'jab'].map((act) => isDrawnShot('bow_hunter', act))).toEqual([
      true,
      true,
      false,
      false,
    ]);
    // Nobody hangs in the air for as long as a key is held.
    expect(['cun1', 'cun2', 'cun3', 'cun5'].map((act) => isDrawnShot('bow_light', act))).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(isDrawnShot('staff_spirit', 'tru1')).toBe(false);
    expect(isDrawnShot(null, 'cun1')).toBe(false);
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

  it('gives weapons of one price about the same strength', () => {
    // How far each may be from the others of its price: a short reach pays, a long one or one that takes in many costs.
    const priced = (from: number, to: number) =>
      CAVE_WEAPONS.filter((w) => w.price >= from && w.price <= to).map((w) => ({
        id: w.id,
        strength: w.damage * weaponPace(w.id),
      }));
    for (const [from, to] of [
      [8000, 10_000],
      [11_000, 13_000],
    ] as const) {
      const all = priced(from, to);
      const mean = all.reduce((sum, w) => sum + w.strength, 0) / all.length;
      for (const { id, strength } of all) {
        expect(strength / mean, id).toBeGreaterThan(0.8);
        expect(strength / mean, id).toBeLessThan(1.28);
      }
    }
    // What costs more is worth more.
    const mean = (of: { strength: number }[]) => of.reduce((sum, w) => sum + w.strength, 0) / of.length;
    const steps = [
      priced(1, 550),
      priced(600, 1000),
      priced(2000, 3000),
      priced(8000, 10_000),
      priced(11_000, 13_000),
    ];
    for (let i = 1; i < steps.length; i++) expect(mean(steps[i]!)).toBeGreaterThan(mean(steps[i - 1]!) * 1.1);
  });

  it('says what a weapon is good at from what it does', () => {
    const stars = (id: string) => Object.fromEntries(weaponTraits(id).map((x) => [x.id, x.stars]));
    const [dagger, axe, spear, bow] = ['dagger_night', 'axe_quake', 'spear_dragon', 'bow_light'].map(stars);
    expect(dagger).toMatchObject({ speed: 5, reach: 1, shake: 1 });
    expect(axe).toMatchObject({ shake: 5, legs: 1 });
    expect(axe!.speed).toBeLessThan(dagger!.speed!);
    expect(axe!.blow).toBeGreaterThan(dagger!.blow!);
    expect(spear!.reach).toBeGreaterThan(dagger!.reach!);
    expect(bow!.reach).toBe(5);
    expect(bow!.speed).toBeLessThan(3);
    // Nobody is best at everything, and nobody bad at everything.
    for (const { id } of CAVE_WEAPONS) {
      const all = weaponTraits(id).map((x) => x.stars);
      expect(Math.min(...all), id).toBeLessThan(4);
      expect(Math.max(...all), id).toBeGreaterThan(2);
    }
  });
});
