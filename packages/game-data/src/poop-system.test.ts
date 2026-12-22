import { describe, expect, it } from 'vitest';
import {
  POOP_METERS_PER_URGE,
  POOP_PIXELS_PER_METER,
  POOP_PIXELS_PER_URGE,
  POOP_STATES,
  POOP_STATE_BY_ID,
  POOP_STATE_MIN,
  POOP_URGE_MAX,
  accumulateWalkDistance,
  clampPoopUrge,
  distanceToPoopUrge,
  metersToPoopUrge,
  poopStateFor,
  poopUrgeProgress,
} from './poop-system.js';

describe('poop urge stages (Task 34)', () => {
  it('has exactly four states covering 0..100 with no gaps', () => {
    expect(POOP_STATES.map((s) => s.id)).toEqual(['normal', 'mild', 'urgent', 'exploding']);
    expect(POOP_STATES[0]!.min).toBe(0);
    expect(POOP_STATES.at(-1)!.max).toBe(POOP_URGE_MAX);
    POOP_STATES.forEach((state, i) => {
      const next = POOP_STATES[i + 1];
      if (next) expect(state.max + 1).toBe(next.min);
    });
  });

  it('maps the documented boundaries: 0..39, 40..69, 70..89, 90..100', () => {
    expect(poopStateFor(0)).toBe('normal');
    expect(poopStateFor(39)).toBe('normal');
    expect(poopStateFor(40)).toBe('mild');
    expect(poopStateFor(69)).toBe('mild');
    expect(poopStateFor(70)).toBe('urgent');
    expect(poopStateFor(89)).toBe('urgent');
    expect(poopStateFor(90)).toBe('exploding');
    expect(poopStateFor(100)).toBe('exploding');
    expect(POOP_STATE_MIN).toEqual({ normal: 0, mild: 40, urgent: 70, exploding: 90 });
  });

  it('clamps junk input instead of trusting it', () => {
    expect(clampPoopUrge(-25)).toBe(0);
    expect(clampPoopUrge(140)).toBe(100);
    expect(clampPoopUrge(Number.NaN)).toBe(0);
    expect(clampPoopUrge(Number.POSITIVE_INFINITY)).toBe(100);
    expect(poopStateFor(Number.NaN)).toBe('normal');
  });

  it('gives every state its own face, colour and funny quip', () => {
    const faces = POOP_STATES.map((s) => s.face);
    const colors = POOP_STATES.map((s) => s.color);
    expect(new Set(faces).size).toBe(4);
    expect(new Set(colors).size).toBe(4);
    POOP_STATES.forEach((state) => {
      expect(state.label.length).toBeGreaterThan(0);
      expect(state.quip.length).toBeGreaterThan(0);
      expect(POOP_STATE_BY_ID[state.id]).toBe(state);
    });
  });

  it('reports bar progress as a 0..1 fraction', () => {
    expect(poopUrgeProgress(0)).toBe(0);
    expect(poopUrgeProgress(50)).toBe(0.5);
    expect(poopUrgeProgress(100)).toBe(1);
    expect(poopUrgeProgress(400)).toBe(1);
  });
});

describe('distance-driven urge math (Task 34)', () => {
  it('buys one urge point per ~350 px / 12 m', () => {
    expect(POOP_PIXELS_PER_URGE).toBe(350);
    expect(POOP_METERS_PER_URGE).toBe(12);
    expect(POOP_PIXELS_PER_METER).toBeCloseTo(29.166, 2);
    expect(distanceToPoopUrge(349)).toBe(0);
    expect(distanceToPoopUrge(350)).toBe(1);
    expect(distanceToPoopUrge(3500)).toBe(10);
    expect(metersToPoopUrge(11)).toBe(0);
    expect(metersToPoopUrge(12)).toBe(1);
    expect(metersToPoopUrge(120)).toBe(10);
  });

  it('treats backwards, zero or junk distance as no progress', () => {
    expect(distanceToPoopUrge(0)).toBe(0);
    expect(distanceToPoopUrge(-500)).toBe(0);
    expect(distanceToPoopUrge(Number.NaN)).toBe(0);
    expect(metersToPoopUrge(Number.POSITIVE_INFINITY)).toBe(0);
    const tick = accumulateWalkDistance(10, 0, Number.NaN);
    expect(tick.urge).toBe(10);
    expect(tick.gained).toBe(0);
  });

  it('banks sub-350px remainders so slow steps still add up', () => {
    let urge = 0;
    let distancePx = 0;
    // 35 frames of 10 px each = exactly 350 px → exactly one point, zero remainder.
    for (let i = 0; i < 35; i++) {
      const tick = accumulateWalkDistance(urge, distancePx, 10);
      urge = tick.urge;
      distancePx = tick.distancePx;
    }
    expect(urge).toBe(1);
    expect(distancePx).toBe(0);
  });

  it('crosses every state boundary as the player keeps walking', () => {
    const reached: string[] = [];
    let urge = 0;
    let distancePx = 0;
    for (let step = 0; step < 90; step++) {
      const tick = accumulateWalkDistance(urge, distancePx, POOP_PIXELS_PER_URGE);
      urge = tick.urge;
      distancePx = tick.distancePx;
      reached.push(tick.state);
    }
    expect(reached[0]).toBe('normal');
    expect(reached[38]).toBe('normal');
    expect(reached[39]).toBe('mild');
    expect(reached[68]).toBe('mild');
    expect(reached[69]).toBe('urgent');
    expect(reached[88]).toBe('urgent');
    expect(reached[89]).toBe('exploding');
    expect(urge).toBe(90);
  });

  it('pins the meter at 100 and reports full', () => {
    const tick = accumulateWalkDistance(95, 0, POOP_PIXELS_PER_URGE * 10);
    expect(tick.urge).toBe(100);
    expect(tick.full).toBe(true);
    expect(tick.state).toBe('exploding');
  });

  it('reports the points gained in a single tick', () => {
    const tick = accumulateWalkDistance(20, 100, 1000);
    expect(tick.gained).toBe(3);
    expect(tick.urge).toBe(23);
    expect(tick.distancePx).toBe(50);
  });
});
