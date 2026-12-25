import { expect, it } from 'vitest';
import { calculateFishSize, FISH } from './activities.js';

it('gives every fish a weight, even the smallest at its lightest', () => {
  for (const fish of Object.values(FISH))
    for (const roll of [0, 0.5, 0.999])
      expect(calculateFishSize(() => roll, fish).weightKg, fish.id).toBeGreaterThan(0);
});
