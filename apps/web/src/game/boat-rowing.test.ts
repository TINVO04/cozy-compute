import { expect, it } from 'vitest';
import { CLIP_SHEETS } from '../art/person-sheet';
import { catchesWater, STROKE_MS } from './boat-rowing';

it('splashes once a stroke, in step with the arms', () => {
  expect(STROKE_MS).toBe(CLIP_SHEETS.row.seconds * 1000);
  let splashes = 0;
  const at = (t: number) => (t % STROKE_MS) / STROKE_MS;
  for (let t = 0; t < STROKE_MS * 5; t += 16) if (catchesWater(at(t), at(t + 16))) splashes++;
  expect(splashes).toBe(5);
  // Lying still, with the arms held where they are.
  expect(catchesWater(0.4, 0.4)).toBe(false);
});
