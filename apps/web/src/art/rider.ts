import { vehicleById } from '@cozy/game-data';
import { rideOf } from './rides';

/** Bikes are drawn smaller than people, so riders shrink to fit the saddle. */
export const RIDER_SCALE = 0.58;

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
  return { x: dir === 1 ? back : dir === 2 ? -back : 0, y: style === 'cruiser' ? -31.5 : -33.5 };
}
