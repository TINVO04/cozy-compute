import { describe, expect, it } from 'vitest';
import { HEAD_TOP_Y, heldFishY, NAMEPLATE_GAP, nameplateAnchor, trophyLabelY } from './nameplate-layout';

describe('nameplate', () => {
  it('hangs a snug gap above the crown of the head', () => {
    const { headTopY, restLabelY } = nameplateAnchor();
    expect(headTopY).toBe(HEAD_TOP_Y);
    expect(headTopY - restLabelY).toBe(NAMEPLATE_GAP);
  });

  it('clears a fish held overhead, however large', () => {
    for (const build of ['nu', 'nam'] as const)
      for (const height of [18, 40, 70, 120]) {
        const y = heldFishY(build, height);
        expect(trophyLabelY(y, height)).toBe(y - height / 2 - 8);
        expect(trophyLabelY(y, height)).toBeLessThan(nameplateAnchor().restLabelY);
      }
  });

  it('lays every fish in the hands, whatever its size', () => {
    for (const build of ['nu', 'nam'] as const) {
      // How far the picture reaches below the top of the fish's own hold: never down over the face.
      const lowest = (height: number) => heldFishY(build, height) + height / 2;
      expect(lowest(120)).toBeCloseTo(lowest(40));
      expect(lowest(12)).toBeLessThanOrEqual(lowest(40));
    }
  });
});
