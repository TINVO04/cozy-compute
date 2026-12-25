import { CANONICAL_VEHICLE_IDS, FESTIVE_VEHICLE_IDS } from '@cozy/game-data';
import { expect, it } from 'vitest';
import { GARAGE_SHELVES, shelfOf } from './garage';

it('has a shelf for every vehicle, and one of its own for Christmas', () => {
  for (const id of FESTIVE_VEHICLE_IDS) expect(shelfOf(id)).toBe('noel');
  const others = CANONICAL_VEHICLE_IDS.map(shelfOf);
  expect(new Set([...others, 'noel'])).toEqual(new Set(Object.keys(GARAGE_SHELVES)));
  expect(others).not.toContain('noel');
  expect(shelfOf('motorcycle_z1000')).toBe('superbikes');
  expect(shelfOf('car_vinfast_vf9')).toBe('luxury_muscle');
  expect(shelfOf('bicycle_martin_student')).toBe('heritage_bicycle');
});
