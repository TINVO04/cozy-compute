import { describe, expect, it } from 'vitest';
import { computeTouchControlsActive } from './device';
import {
  addVirtualLookDelta,
  consumeVirtualLookDelta,
  resetVirtualInput,
  setVirtualMove,
  virtualInput,
} from './virtual-input';

describe('mobile device isolation & virtual input bus', () => {
  it('never enables touch controls on pure Desktop mouse+keyboard in auto mode', () => {
    expect(
      computeTouchControlsActive(
        { hasTouch: false, hasCoarsePointer: false, hasFinePointer: true, viewportTier: 'desktop' },
        'auto',
      ),
    ).toBe(false);
    // Even narrow desktop resize windows (e.g. 800x600 without touch) stay in desktop mode
    expect(
      computeTouchControlsActive(
        { hasTouch: false, hasCoarsePointer: false, hasFinePointer: true, viewportTier: 'phone' },
        'auto',
      ),
    ).toBe(false);
  });

  it('enables touch controls on touch phones/tablets and honors manual override', () => {
    expect(
      computeTouchControlsActive(
        { hasTouch: true, hasCoarsePointer: true, hasFinePointer: false, viewportTier: 'phone' },
        'auto',
      ),
    ).toBe(true);
    expect(
      computeTouchControlsActive(
        { hasTouch: false, hasCoarsePointer: false, hasFinePointer: true, viewportTier: 'desktop' },
        'on',
      ),
    ).toBe(true);
    expect(
      computeTouchControlsActive(
        { hasTouch: true, hasCoarsePointer: true, hasFinePointer: false, viewportTier: 'phone' },
        'off',
      ),
    ).toBe(false);
  });

  it('normalizes movement axes, accumulates look deltas, and resets cleanly', () => {
    resetVirtualInput();
    setVirtualMove(3, 4);
    expect(virtualInput.moveX).toBeCloseTo(0.6, 4);
    expect(virtualInput.moveY).toBeCloseTo(0.8, 4);

    setVirtualMove(0.01, -0.02);
    expect(virtualInput.moveX).toBe(0);
    expect(virtualInput.moveY).toBe(0);

    addVirtualLookDelta(0.15, -0.05);
    addVirtualLookDelta(0.05, 0.02);
    const delta = consumeVirtualLookDelta();
    expect(delta.dx).toBeCloseTo(0.2, 5);
    expect(delta.dy).toBeCloseTo(-0.03, 5);
    expect(consumeVirtualLookDelta()).toEqual({ dx: 0, dy: 0 });
    resetVirtualInput();
  });
});
