import { SWORD_LANDS, SWORD_PACE } from '@cozy/game-data';
import { expect, it } from 'vitest';
import BLOWS from './blows.json';

it('the room counts with the pace the blows are really drawn at', () => {
  const drawn = Object.fromEntries(Object.entries(BLOWS).map(([act, b]) => [act, Math.round(b.link * 1000)]));
  expect(SWORD_PACE).toEqual(drawn);
  const struck = Object.entries(BLOWS).map(([act, b]) => [act, b.hits.map((t) => Math.round(t * 1000))]);
  expect(SWORD_LANDS).toEqual(Object.fromEntries(struck));
});
