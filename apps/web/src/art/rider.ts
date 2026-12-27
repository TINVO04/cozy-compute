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

/** In 48×40 art units from the tyre contact line. Shared by the baker and the rider. */
export const GRIP_WIDTH = 6.17;
export const GRIP_FORWARD = 7.6;
export function gripHeight(style: RidingStyle, dir: number): number {
  if (style === 'pedal') return [25.2, 24.5, 24.5, 27][dir]!;
  const side = dir === 1 || dir === 2;
  return (side ? 20.4 : 24.1) - (style === 'cruiser' ? 2 : 0);
}

/** Align the saddle pose to the handlebar. Until the rider sheet is ready use the nominal seat. */
export function riderSeat(
  id: string,
  dir: number,
  grip?: { x: number; y: number },
): { x: number; y: number } {
  const ride = rideOf(id);
  const drawn = ride?.seat?.[dir];
  const target = ride?.grip?.[dir];
  if (drawn && (!target || !grip)) return { x: drawn[0]!, y: drawn[1]! };
  const style = ridingStyle(id);
  const side = dir === 1 || dir === 2;
  if (grip) {
    const x = target?.[0] ?? (dir === 1 ? -1 : 1) * GRIP_FORWARD * ROAD_SCALE;
    const y = target?.[1] ?? -gripHeight(style, dir) * ROAD_SCALE;
    return {
      // The end views are symmetric. Don't let subpixel rig noise round to
      // a whole pixel to the left on a camera with roundPixels enabled.
      x: side ? x - grip.x * RIDER_SCALE : 0,
      y: y - grip.y * RIDER_SCALE,
    };
  }
  // The saddle is four units behind the axle midpoint. Looking along the
  // wheelbase puts it higher in the frame, especially when facing the camera.
  const y = style === 'pedal' ? -35.5 : style === 'cruiser' ? -32.5 : -34.5;
  const rise = side ? 0 : style === 'pedal' ? (dir === 0 ? 1.5 : 0.5) : dir === 0 ? 4.5 : 1.75;
  return { x: (dir === 1 ? 4 : dir === 2 ? -4 : 0) * ROAD_SCALE, y: (y - rise) * ROAD_SCALE };
}
