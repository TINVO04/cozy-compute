import { afterEach, describe, expect, it } from 'vitest';
import { useUi } from './store';

/**
 * The drawn/sheathed weapon stance (Task 28) lives in the UI store so the `X` key, the HUD toggle
 * button and the avatar renderer all read the same value. These tests pin that contract.
 */
describe('UI store combat stance', () => {
  afterEach(() => useUi.getState().setCombat(false));

  it('starts sheathed so a fresh session shows the carry posture', () => {
    expect(useUi.getState().combat).toBe(false);
  });

  it('setCombat stores the stance and toggles it back', () => {
    useUi.getState().setCombat(true);
    expect(useUi.getState().combat).toBe(true);
    useUi.getState().setCombat(true);
    expect(useUi.getState().combat).toBe(true);
    useUi.getState().setCombat(false);
    expect(useUi.getState().combat).toBe(false);
  });

  it('toggleCombat flips the stance and reports the new value', () => {
    expect(useUi.getState().toggleCombat()).toBe(true);
    expect(useUi.getState().combat).toBe(true);
    expect(useUi.getState().toggleCombat()).toBe(false);
    expect(useUi.getState().combat).toBe(false);
  });
});
