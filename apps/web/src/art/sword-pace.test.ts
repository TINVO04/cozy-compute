import { SWORD_PACE } from '@cozy/game-data';
import { expect, it } from 'vitest';
import BLOWS from './blows.json';

it('the room counts with the pace the blows are really drawn at', () => {
  const drawn = Object.fromEntries(Object.entries(BLOWS).map(([act, b]) => [act, Math.round(b.link * 1000)]));
  expect(SWORD_PACE).toEqual(drawn);
});
