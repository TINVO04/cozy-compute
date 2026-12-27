import { expect, it } from 'vitest';
import { GRIP_FORWARD, RIDER_SCALE, ROAD_SCALE, riderSeat } from './rider';
import { rideOf } from './rides';

it.each([
  ['bicycle_martin_student', [25.2, 24.5, 24.5, 27]],
  ['motorcycle_harley_fat_boy', [22.1, 18.4, 18.4, 22.1]],
  ['motorcycle_z1000', [24.1, 20.4, 20.4, 24.1]],
] as const)('keeps both builds on the grips of %s after turning', (id, heights) => {
  for (const [dir, height] of heights.entries()) {
    const facing = [0, -1, 1, 0][dir]!;
    for (const grip of [
      { x: facing * 19.76, y: 23.75 },
      { x: facing * 20.63, y: 25.19 },
    ]) {
      const seat = riderSeat(id, dir, grip);
      expect(seat.x + grip.x * RIDER_SCALE).toBeCloseTo(facing * GRIP_FORWARD * ROAD_SCALE);
      expect(seat.y + grip.y * RIDER_SCALE).toBeCloseTo(-height * ROAD_SCALE);
    }
    if (!facing) expect(riderSeat(id, dir, { x: 0.001, y: 20 }).x).toBe(0);
  }
});

it.each(['bicycle_noel', 'sleigh_noel'])('uses the baked handholds of %s once the pose is ready', (id) => {
  const ride = rideOf(id)!;
  for (const dir of [0, 1, 2, 3]) {
    const initial = riderSeat(id, dir);
    expect([initial.x, initial.y]).toEqual(ride.seat![dir]);
    const grip = { x: [0, -20, 20, 0][dir]!, y: 21 };
    const seat = riderSeat(id, dir, grip);
    expect(seat.x + grip.x * RIDER_SCALE).toBeCloseTo(ride.grip![dir]![0]!);
    expect(seat.y + grip.y * RIDER_SCALE).toBeCloseTo(ride.grip![dir]![1]!);
  }
});
