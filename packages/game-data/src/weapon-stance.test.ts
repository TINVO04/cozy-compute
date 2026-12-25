import { expect, it } from 'vitest';
import { COMBO_WINDOW_MS, ComboChain } from './weapon-stance.js';

it('chains three blows, loops, and starts over after a pause', () => {
  const chain = new ComboChain();
  expect([0, 100, 200, 300].map((t) => chain.push(t))).toEqual([0, 1, 2, 0]);
  expect(chain.push(301 + COMBO_WINDOW_MS)).toBe(0);
  expect(chain.push(400 + COMBO_WINDOW_MS)).toBe(1);
  chain.reset();
  expect(chain.push(500 + COMBO_WINDOW_MS)).toBe(0);
});
