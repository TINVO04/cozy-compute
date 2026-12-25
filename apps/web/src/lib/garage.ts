import { FESTIVE_VEHICLE_IDS, vehicleById } from '@cozy/game-data';

/** The shelves of the garage, in the order they are shown. */
export const GARAGE_SHELVES = {
  supercars: 'Siêu xe',
  luxury_muscle: 'Xe sang',
  superbikes: 'Mô tô PKL',
  heritage_bicycle: 'Xe phố & Đạp',
  noel: 'Giáng sinh',
} as const;
export type GarageShelf = keyof typeof GARAGE_SHELVES;

const LISTED: Record<string, GarageShelf> = {
  car_ferrari_f40: 'supercars',
  car_lamborghini: 'supercars',
  car_porsche: 'supercars',
  car_toyota_supra_mk4: 'supercars',
  car_sunset: 'supercars',
  car_astral_hyperion: 'supercars',
  car_bagac_led: 'heritage_bicycle',
  motorcycle_ducati: 'superbikes',
  motorcycle_kawasaki_ninja_h2: 'superbikes',
  motorcycle_yamaha_r1: 'superbikes',
  motorcycle_bmw_r1250_gs: 'superbikes',
  motorcycle_z1000: 'superbikes',
};

/** Every vehicle has a shelf: one not listed goes by its kind, so nothing new is ever out of sight. */
export function shelfOf(id: string): GarageShelf {
  if ((FESTIVE_VEHICLE_IDS as readonly string[]).includes(id)) return 'noel';
  return LISTED[id] ?? (vehicleById(id)?.kind === 'car' ? 'luxury_muscle' : 'heritage_bicycle');
}
