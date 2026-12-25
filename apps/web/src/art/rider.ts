import { vehicleById } from '@cozy/game-data';
import { rideOf } from './rides';

/** How much larger than their pictures the older vehicles are on the road, so that nobody shrinks to half when getting on. */
export const ROAD_SCALE = 1.36;
/** Riders against people on foot. The older pictures were made for riders of 0.58. */
export const RIDER_SCALE = 0.58 * ROAD_SCALE;

export type RidingStyle = 'pedal' | 'scooter' | 'cruiser' | 'touring' | 'sport';
export function ridingStyle(id: string): RidingStyle {
  const vehicle = vehicleById(id);
  if (vehicle?.kind === 'bicycle') return 'pedal';
  if (vehicle?.id === 'motorcycle_coral' || vehicle?.id === 'motorcycle_honda_super_cub') return 'scooter';
  if (vehicle?.id === 'motorcycle_harley_fat_boy') return 'cruiser';
  if (vehicle?.id === 'motorcycle_bmw_r1250_gs') return 'touring';
  return 'sport';
}

/** Where the rider's sprite goes, from the player's ground point: over the saddle, which sits to the rear. */
export function riderSeat(id: string, dir: number): { x: number; y: number } {
  const drawn = rideOf(id)?.seat?.[dir];
  if (drawn) return { x: drawn[0]!, y: drawn[1]! };
  const style = ridingStyle(id);
  const back = style === 'sport' ? 4 : style === 'cruiser' ? 3.5 : 3;
  const y = style === 'cruiser' ? -31.5 : -33.5;
  return { x: (dir === 1 ? back : dir === 2 ? -back : 0) * ROAD_SCALE, y: y * ROAD_SCALE };
}
