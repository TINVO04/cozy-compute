import { describe, expect, it } from 'vitest';
import {
  ABYSS,
  armInHand,
  ART_LEVELS,
  abyssEven,
  abyssOpen,
  ART_SKILLS,
  CAVE_REGIONS,
  CAVE_SEALS,
  caveArts,
  chooseArts,
  DROPS,
  FIRST_SET,
  GUARDIAN_ARTS,
  guardianOfArt,
  MASTERY_MAX,
  masteryPower,
  NO_ARTS,
  martialAim,
  resonances,
  rollDrops,
  roomFoes,
  SKILL_FORMS,
  sealLevel,
  SOUL_IDS,
  sealValue,
  seededRng,
  study,
  wrathRules,
} from './index.js';

describe('the four techniques', () => {
  it('are only those whose seal has been found', () => {
    expect(caveArts(null)).toMatchObject({ known: {}, set: [], manuals: 0 });
    const some = caveArts({
      known: { heal: 2, wave: 1, slash: 4, rain: 99 },
      set: ['heal', 'heal', 'bolt', 'made-up'],
    });
    expect(some.known).toEqual({ heal: 2, wave: 1, rain: ART_LEVELS });
    // A place that is free goes to whatever else they know.
    expect(some.set).toEqual(['heal', 'wave', 'rain']);
    const all = caveArts({ known: Object.fromEntries(ART_SKILLS.map((s) => [s.id, 1])) });
    expect(all.set).toHaveLength(4);
  });
  it('are lent in the ring, four to everybody', () => {
    expect(caveArts(null).duel).toEqual(FIRST_SET);
    expect(caveArts({ duel: ['heal', 'heal', 'slash', 'made-up'] }).duel).toEqual([
      'heal',
      'wave',
      'spin',
      'bolt',
    ]);
    expect(
      caveArts({ duel: 'wave', forms: 7, form: null, seals: {}, depth: [], known: 3, kinds: 'x' }).duel,
    ).toEqual(FIRST_SET);
  });
  it('are meant only in ways that were learnt', () => {
    const arts = caveArts({
      forms: ['wave:a', 'wave:c', 'slash:a', 'spin:b:x'],
      form: { wave: 'b', spin: 'b' },
    });
    expect(arts.forms).toEqual(['wave:a']);
    expect(arts.form).toEqual({});
    expect(chooseArts(arts, { form: { wave: 'a' } }).form).toEqual({ wave: 'a' });
  });
  it('gain nothing by being chosen', () => {
    const arts = caveArts({ forms: ['wave:a'], depth: { 2: 1 } });
    const greedy = chooseArts(arts, { seals: [1, 2, 3], forms: ['rain:a'], depth: { 1: 5 } } as never);
    expect(greedy.forms).toEqual(['wave:a']);
    expect(greedy.depth).toEqual({ 2: 1 });
    expect(greedy.seals).toEqual([2]);
    const more = { known: { rain: 5 }, manuals: 9, mastery: { iron: 5 }, kinds: { iron: 'fire' } };
    expect(chooseArts(arts, more as never)).toMatchObject({ known: {}, manuals: 0, mastery: {}, kinds: {} });
  });
  it('have two forms each', () => {
    for (const { id } of ART_SKILLS) expect(SKILL_FORMS[id].a.name).not.toBe(SKILL_FORMS[id].b.name);
  });
  it('go for whoever is near, those ahead first', () => {
    const at = { x: 0, y: 0 };
    const [behind, ahead, far] = [
      { x: -80, y: 0 },
      { x: 120, y: 0 },
      { x: 400, y: 0 },
    ];
    expect(martialAim(at, 0, [behind, ahead, far], 300)).toBe(ahead);
    expect(martialAim(at, 0, [behind, far], 300)).toBe(behind);
    expect(martialAim(at, 0, [far], 300)).toBeNull();
  });
});

describe('what falls from a guardian', () => {
  const luck =
    (...dice: number[]) =>
    () =>
      dice.shift() ?? 0.99;
  it('is of its own, a seal one time in ten and a manual one in twenty', () => {
    expect(rollDrops(NO_ARTS, 1, luck(0.1, 0.05)).drops).toEqual([]);
    const seal = rollDrops(NO_ARTS, 5, luck(0.099, 0));
    expect(seal.drops).toEqual([{ kind: 'art', id: 'rain', level: 1 }]);
    expect(seal.arts).toMatchObject({ known: { rain: 1 }, set: ['rain'] });
    const manual = rollDrops(NO_ARTS, 1, luck(0.5, 0.049));
    expect(manual.drops).toEqual([{ kind: 'manual', have: 1 }]);
    expect(manual.arts.manuals).toBe(1);
    // In the long run it is what is said.
    const rng = seededRng('drops');
    let [seals, manuals] = [0, 0];
    for (let i = 0; i < 20_000; i++)
      for (const d of rollDrops(NO_ARTS, 1 + (i % 6), rng).drops) {
        if (d.kind === 'art') seals++;
        else if (d.kind === 'manual') manuals++;
      }
    expect(seals / 20_000).toBeCloseTo(0.1, 1);
    expect(manuals / 20_000).toBeCloseTo(0.05, 1);
  });
  it('makes a technique better when it is found again, up to the last level', () => {
    let arts = NO_ARTS;
    for (let level = 1; level <= ART_LEVELS; level++) {
      const found = rollDrops(arts, 2, luck(0, 0));
      expect(found.drops).toEqual([{ kind: 'art', id: 'guard', level }]);
      arts = found.arts;
    }
    const spare = rollDrops(arts, 2, luck(0, 0));
    expect(spare).toMatchObject({ essence: DROPS.spare, drops: [{ kind: 'essence', id: 'guard' }] });
    expect(spare.arts.known).toEqual({ guard: ART_LEVELS });
  });
  it('is a soul once in a hundred thousand, and never one they have', () => {
    expect(DROPS.soul).toBe(0.001 / 100);
    expect(rollDrops(NO_ARTS, 1, luck(0.5, 0.5, 0.00001)).drops).toEqual([]);
    const soul = rollDrops(NO_ARTS, 1, luck(0.5, 0.5, 0.000009, 0));
    expect(soul.drops).toEqual([{ kind: 'soul', id: 'seraph' }]);
    expect(soul.arts).toMatchObject({ souls: ['seraph'], soul: 'seraph' });
    expect(rollDrops(soul.arts, 1, luck(0.5, 0.5, 0, 0)).drops).toEqual([{ kind: 'soul', id: 'bao' }]);
    const all = caveArts({ souls: SOUL_IDS });
    expect(rollDrops(all, 1, luck(0.5, 0.5, 0, 0)).drops).toEqual([]);
    expect(chooseArts(all, { soul: 'dream' }).soul).toBe('dream');
    // Choosing does not make anybody the owner of it.
    expect(chooseArts(NO_ARTS, { soul: 'seraph' }).soul).toBeNull();
    expect(caveArts({ souls: ['made-up', 'seraph', 'seraph'] }).souls).toEqual(['seraph']);
  });
  it('is found somewhere for every technique, and anything with the guardian of the world', () => {
    expect(GUARDIAN_ARTS.flat().sort()).toEqual(ART_SKILLS.map((s) => s.id).sort());
    for (const { id } of ART_SKILLS) expect(GUARDIAN_ARTS[guardianOfArt(id) - 1]).toContain(id);
    expect(rollDrops(NO_ARTS, 0, luck(0.29, 0.999, 0.14)).drops).toEqual([
      { kind: 'art', id: ART_SKILLS.at(-1)!.id, level: 1 },
      { kind: 'manual', have: 1 },
    ]);
  });
});

describe('the skill of a weapon', () => {
  it('takes a manual for every step, and a kind only once there is one', () => {
    expect(study(NO_ARTS, 'iron')).toBeNull();
    let arts = caveArts({ manuals: 7 });
    expect(study(arts, 'made-up')).toBeNull();
    expect(chooseArts(arts, { kinds: { iron: 'ice' } }).kinds).toEqual({});
    expect(armInHand('iron', arts)).toEqual({ id: 'iron', kind: null, counts: 0 });
    for (let i = 1; i <= MASTERY_MAX; i++) arts = study(arts, 'iron')!;
    expect(arts).toMatchObject({ manuals: 2, mastery: { iron: MASTERY_MAX } });
    expect(study(arts, 'iron')).toBeNull();
    expect(masteryPower(MASTERY_MAX)).toBeCloseTo(1.6);
    arts = chooseArts(arts, { kinds: { iron: 'ice', flame: 'ice' } });
    expect(armInHand('iron', arts)).toEqual({ id: 'iron', kind: 'ice', counts: 2 });
    // One gem is enough then to be in tune.
    expect(resonances([{ id: 'rime', level: 1 }], armInHand('iron', arts))).toEqual(['ice']);
    // What has not been studied stays of the kind it was made of.
    expect(armInHand('flame', arts)).toEqual({ id: 'flame', kind: 'fire', counts: 1 });
  });
});

describe('the Abyss', () => {
  it('opens after the last guardian, one step after the other, in each region for itself', () => {
    const arts = caveArts({ depth: { 3: 2 } });
    expect(abyssOpen(arts, 3, 1, 17)).toBe(false);
    expect(abyssOpen(arts, 3, 3, 18)).toBe(true);
    expect(abyssOpen(arts, 3, 4, 18)).toBe(false);
    expect(abyssOpen(arts, 1, 2, 18)).toBe(false);
    expect(abyssOpen(arts, 1, 0, 0)).toBe(true);
    for (const odd of [6, 1.5, -1, NaN])
      expect(abyssOpen(caveArts({ depth: { 1: 5 } }), 1, odd, 18)).toBe(false);
  });
  it('is as hard in every region as in the last, and harder with every step', () => {
    for (const { region } of CAVE_REGIONS) {
      expect(abyssEven(region).hp).toBeGreaterThanOrEqual(1);
      expect(abyssEven(region).damage).toBeGreaterThanOrEqual(1);
    }
    for (let i = 1; i < ABYSS.length; i++) {
      expect(ABYSS[i]!.foeHp).toBeGreaterThan(ABYSS[i - 1]!.foeHp);
      expect(ABYSS[i]!.foeDamage).toBeGreaterThan(ABYSS[i - 1]!.foeDamage);
    }
  });
  it('has a strong one in every wave from the second depth on', () => {
    const strong = (depth: number) =>
      roomFoes(2, 1, { kind: 'hunt', goal: 'waves' }, seededRng('x'), depth).map(
        (wave) => wave.filter((e) => e.isElite).length,
      );
    expect(strong(1)).toEqual([0, 0, 0]);
    expect(strong(2)).toEqual([1, 1, 1]);
  });
  it('teaches each guardian another blow from the third depth on, and says how to escape it', () => {
    for (const { region } of CAVE_REGIONS) {
      expect(wrathRules(region, 3).parts.length).toBe(wrathRules(region, 2).parts.length + 1);
      expect(wrathRules(region, 3).hints).toHaveLength(wrathRules(region, 3).parts.length);
      expect(wrathRules(region, 3).hurts).toBeGreaterThan(0);
    }
  });
  it('gives seals that grow, and are worth something only while worn', () => {
    expect([0, 1, 2, 3, 4, 5].map(sealLevel)).toEqual([0, 1, 1, 2, 2, 3]);
    const arts = caveArts({ depth: { 1: 3, 2: 1, 5: 5 }, seals: [1, 5, 2] });
    expect(arts.seals).toEqual([1, 5]);
    expect(sealValue(arts, 1)).toBe(CAVE_SEALS[0]!.values[1]);
    expect(sealValue(arts, 5)).toBe(CAVE_SEALS[4]!.values[2]);
    expect(sealValue(arts, 2)).toBe(0);
  });
});
