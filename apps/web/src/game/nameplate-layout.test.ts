import { describe, expect, it } from 'vitest';
import {
  HEAD_TOP_Y,
  HELD_FISH_OVERHEAD_Y,
  NAMEPLATE_GAP,
  nameplateAnchor,
  trophyLabelY,
} from './nameplate-layout';

describe('nameplate', () => {
  it('hangs a snug gap above the crown of the head', () => {
    const { headTopY, restLabelY } = nameplateAnchor();
    expect(headTopY).toBe(HEAD_TOP_Y);
    expect(headTopY - restLabelY).toBe(NAMEPLATE_GAP);
  });

  it('clears a fish held overhead, however large', () => {
    expect(HELD_FISH_OVERHEAD_Y).toBeLessThan(HEAD_TOP_Y);
    for (const height of [18, 40, 70, 120])
      expect(trophyLabelY(HELD_FISH_OVERHEAD_Y, height)).toBe(HELD_FISH_OVERHEAD_Y - height / 2 - 8);
    expect(trophyLabelY(HELD_FISH_OVERHEAD_Y, 40)).toBeLessThan(nameplateAnchor().restLabelY);
  });
});
