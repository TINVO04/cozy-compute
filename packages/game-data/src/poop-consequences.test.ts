import { describe, expect, it } from 'vitest';
import {
  MAX_POOP_SKIDS_PER_SCENE,
  POOP_CHANNEL_MS,
  POOP_CLEAN_CLUSTER_RADIUS_PX,
  POOP_CLEAN_RADIUS_PX,
  POOP_INTERRUPT_LABELS,
  SOILED_SKID_INTERVAL_PX,
  SOILED_SPEED_MULTIPLIER,
  advanceSkidDistance,
  isPoopChannelComplete,
  poopChannelProgress,
  poopChannelRemainingMs,
  shouldDropSkid,
  soiledSpeed,
  withinCleanRange,
} from './poop-consequences.js';

describe('on-the-spot defecation channel (Task 36)', () => {
  it('runs for exactly 3.0 seconds', () => {
    expect(POOP_CHANNEL_MS).toBe(3000);
    expect(poopChannelProgress(0)).toBe(0);
    expect(poopChannelProgress(1500)).toBeCloseTo(0.5);
    expect(poopChannelProgress(3000)).toBe(1);
  });

  it('completes at 3.0s and never before', () => {
    expect(isPoopChannelComplete(2999)).toBe(false);
    expect(isPoopChannelComplete(3000)).toBe(true);
    expect(isPoopChannelComplete(9000)).toBe(true);
  });

  it('clamps junk input instead of trusting the clock', () => {
    expect(poopChannelProgress(-50)).toBe(0);
    expect(poopChannelProgress(Number.NaN)).toBe(0);
    expect(poopChannelProgress(5000, 0)).toBe(1);
    expect(poopChannelRemainingMs(1000)).toBe(2000);
    expect(poopChannelRemainingMs(9999)).toBe(0);
    expect(poopChannelRemainingMs(Number.NaN)).toBe(POOP_CHANNEL_MS);
  });

  it('documents every interruption as a pants-dirtying accident', () => {
    expect(Object.keys(POOP_INTERRUPT_LABELS).sort()).toEqual(['cancelled', 'moved', 'stood-up']);
    for (const label of Object.values(POOP_INTERRUPT_LABELS)) expect(label.length).toBeGreaterThan(0);
  });
});

describe('soiled-pants consequences (Task 36)', () => {
  it('applies exactly a 30% speed debuff while soiled', () => {
    expect(SOILED_SPEED_MULTIPLIER).toBe(0.7);
    expect(soiledSpeed(150, false)).toBe(150);
    expect(soiledSpeed(150, true)).toBeCloseTo(105);
    expect(soiledSpeed(280, true)).toBeCloseTo(196);
    expect(soiledSpeed(Number.NaN, true)).toBe(0);
  });

  it('leaves a skid smear every ~18px walked, banking the remainder', () => {
    expect(SOILED_SKID_INTERVAL_PX).toBe(18);
    expect(shouldDropSkid(0, 10)).toBe(false);
    expect(shouldDropSkid(10, 8)).toBe(true);
    // 10 + 8 = 18 → one smear, zero carry.
    expect(advanceSkidDistance(10, 8)).toBe(0);
    // 10 + 20 = 30 → one smear, 12px carry.
    expect(advanceSkidDistance(10, 20)).toBe(12);
    expect(advanceSkidDistance(0, -5)).toBe(0);
    expect(advanceSkidDistance(Number.NaN, Number.NaN)).toBe(0);
  });
});

describe('cleaning range (Task 36)', () => {
  it('prompts within the pile radius and cluster-cleans a little wider', () => {
    expect(POOP_CLEAN_RADIUS_PX).toBe(46);
    expect(POOP_CLEAN_CLUSTER_RADIUS_PX).toBeGreaterThan(POOP_CLEAN_RADIUS_PX);
    expect(withinCleanRange(0, 0, 40, 0)).toBe(true);
    expect(withinCleanRange(0, 0, 47, 0)).toBe(false);
    expect(withinCleanRange(0, 0, 50, 0, POOP_CLEAN_CLUSTER_RADIUS_PX)).toBe(true);
    expect(withinCleanRange(0, 0, 10, 10, Number.NaN)).toBe(true);
  });

  it('caps skid smears per scene', () => {
    expect(MAX_POOP_SKIDS_PER_SCENE).toBeGreaterThan(0);
  });
});
