import { afterEach, describe, expect, it } from 'vitest';
import { POOP_PIXELS_PER_URGE } from '@cozy/game-data';
import { useUi } from './store';

/**
 * Task 34 — the poop urge meter lives in the UI store so the HUD, the walking tracker and the
 * future toilet/on-the-spot actions all read and write one value. These tests pin the contract.
 */
describe('UI store poop urge meter (Task 34)', () => {
  const reset = () => {
    useUi.getState().resetPoopUrge();
    useUi.getState().setSoiled(false);
  };
  afterEach(reset);

  it('starts empty and comfortable', () => {
    reset();
    expect(useUi.getState().poopUrge).toBe(0);
    expect(useUi.getState().poopState).toBe('normal');
    expect(useUi.getState().isSoiled).toBe(false);
    expect(useUi.getState().poopDistancePx).toBe(0);
  });

  it('setPoopUrge clamps the value and re-derives the state', () => {
    useUi.getState().setPoopUrge(55);
    expect(useUi.getState().poopUrge).toBe(55);
    expect(useUi.getState().poopState).toBe('mild');
    useUi.getState().setPoopUrge(95);
    expect(useUi.getState().poopState).toBe('exploding');
    useUi.getState().setPoopUrge(500);
    expect(useUi.getState().poopUrge).toBe(100);
    useUi.getState().setPoopUrge(-20);
    expect(useUi.getState().poopUrge).toBe(0);
    expect(useUi.getState().poopState).toBe('normal');
  });

  it('addDistanceWalked banks sub-350px remainders across many small steps', () => {
    reset();
    // 350 one-pixel frames — the sort of slice a real walk produces — add up to exactly one point.
    for (let i = 0; i < 350; i++) useUi.getState().addDistanceWalked(1);
    expect(useUi.getState().poopUrge).toBe(1);
    expect(useUi.getState().poopState).toBe('normal');
    expect(useUi.getState().poopDistancePx).toBe(0);
  });

  it('addDistanceWalked reports the points gained and crosses into the right state', () => {
    reset();
    const gained = useUi.getState().addDistanceWalked(POOP_PIXELS_PER_URGE * 45);
    expect(gained).toBe(45);
    expect(useUi.getState().poopUrge).toBe(45);
    expect(useUi.getState().poopState).toBe('mild');
  });

  it('resetPoopUrge empties the meter but leaves the soiled flag alone', () => {
    useUi.getState().setPoopUrge(88);
    useUi.getState().addDistanceWalked(POOP_PIXELS_PER_URGE * 3);
    useUi.getState().setSoiled(true);
    useUi.getState().resetPoopUrge();
    expect(useUi.getState().poopUrge).toBe(0);
    expect(useUi.getState().poopState).toBe('normal');
    expect(useUi.getState().poopDistancePx).toBe(0);
    expect(useUi.getState().isSoiled).toBe(true);
  });

  it('setSoiled marks and clears the accident flag', () => {
    useUi.getState().setSoiled(true);
    expect(useUi.getState().isSoiled).toBe(true);
    useUi.getState().setSoiled(false);
    expect(useUi.getState().isSoiled).toBe(false);
  });
});
