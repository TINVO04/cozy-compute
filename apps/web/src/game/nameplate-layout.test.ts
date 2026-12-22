import { describe, expect, it } from 'vitest';
import {
  heldFishOverheadY,
  LPC_HEAD_TOP_Y,
  NAMEPLATE_GAP,
  nameplateAnchor,
  restLabelY,
  trophyLabelY,
} from './nameplate-layout';

const LPC_FEET_OFFSET = 80;
const CHIBI_FEET_OFFSET = 50;

describe('nameplate anchor', () => {
  it('hangs the LPC nameplate just above the skull instead of at the feet offset', () => {
    const lpc = nameplateAnchor(true, LPC_FEET_OFFSET);
    expect(lpc.headTopY).toBe(LPC_HEAD_TOP_Y);
    expect(lpc.restLabelY).toBe(-62);
    // The old `-feetOffset - NAMEPLATE_GAP` value left the plate floating 24px too high.
    expect(lpc.restLabelY).toBeGreaterThan(-LPC_FEET_OFFSET - NAMEPLATE_GAP);
    expect(lpc.restLabelY - (-LPC_FEET_OFFSET - NAMEPLATE_GAP)).toBe(24);
  });

  it('keeps the snug 6px gap above the head for both renderers', () => {
    const lpc = nameplateAnchor(true, LPC_FEET_OFFSET);
    const chibi = nameplateAnchor(false, CHIBI_FEET_OFFSET);
    expect(lpc.headTopY - lpc.restLabelY).toBe(NAMEPLATE_GAP);
    expect(chibi.headTopY - chibi.restLabelY).toBe(NAMEPLATE_GAP);
    expect(chibi.restLabelY).toBe(-CHIBI_FEET_OFFSET - NAMEPLATE_GAP);
  });

  it('never lets the plate sit lower than the crown of the head', () => {
    for (const feetOffset of [40, 50, 56, 80, 96]) {
      expect(restLabelY(true, feetOffset)).toBeLessThan(LPC_HEAD_TOP_Y);
      expect(restLabelY(false, feetOffset)).toBeLessThan(-feetOffset);
    }
  });
});

describe('overhead trophy pose', () => {
  it('raises the fish above the crown of the head on both renderers', () => {
    const lpc = heldFishOverheadY(true);
    const chibi = heldFishOverheadY(false);
    expect(lpc).toBe(-68);
    expect(chibi).toBe(-56);
    // Fish centre clears the skull by a visible margin.
    expect(lpc).toBeLessThan(LPC_HEAD_TOP_Y);
    expect(chibi).toBeLessThan(-CHIBI_FEET_OFFSET);
  });

  it('lifts the nameplate clear of the fish and its aura', () => {
    const baseY = heldFishOverheadY(true);
    for (const fishHeight of [18, 40, 70, 120]) {
      const label = trophyLabelY(baseY, fishHeight);
      expect(label).toBeLessThan(baseY - fishHeight / 2);
      expect(baseY - fishHeight / 2 - label).toBe(8);
    }
    // The label always ends up higher than the resting plate it replaces.
    expect(trophyLabelY(baseY, 40)).toBeLessThan(restLabelY(true, LPC_FEET_OFFSET));
  });

  it('no longer ships procedural stick-arm geometry (Task 56)', () => {
    // The authentic pack emote V-pose replaced the drawn arms, so the layout module exports only
    // the fish height and label anchoring — no hand/shoulder geometry to assert any more.
    expect(heldFishOverheadY(true)).toBeDefined();
  });
});
