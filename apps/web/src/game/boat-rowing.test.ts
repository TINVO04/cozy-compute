import { lpcFrameIndex } from '../art/lpc-avatar';
import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    BlendModes: { ADD: 1 },
    Math: { Linear: (a: number, b: number, t: number) => a + (b - a) * t },
  },
}));

import {
  OAR_HANDLE_REACH,
  SAMPAN_OARLOCK_X,
  oarGripPoint,
  rigOriginY,
  rowerArmsVisible,
  rowerFrame,
  rowerGripPlan,
  rowerRig,
  sampanOarPose,
} from './boat-rowing';

const AV_H = 28;
const AV_SCALE = 2;
// Mirrors `avatarFeetOffset` in `./players`: the chibi sheet is the raw frame box, LPC uses its atlas.
const CHIBI_FEET = AV_H * AV_SCALE - 6;
const LPC_FEET = 80;

/** The sprite's local +x axis is the blade end of the oar texture; the handle trails behind it. */
const bladeDir = (rotation: number) => ({ x: Math.cos(rotation), y: Math.sin(rotation) });

/**
 * The rig is parked on the avatar sprite origin, so a rig-local height becomes a container height
 * once the frame half-height is added back. These are the shoulder/lap anchors the art really
 * renders at (measured from a live scene): if they drift, hands land on the avatar's chin.
 */
describe('boat rowing rig', () => {
  it('puts the shoulders on the real shoulder line for both renderers', () => {
    const chibi = rowerRig(false);
    const lpc = rowerRig(true);

    expect(rigOriginY(CHIBI_FEET) + chibi.shoulderY).toBe(-24);
    expect(rigOriginY(LPC_FEET) + lpc.shoulderY).toBe(-32);
    // The task pins the LPC shoulder line into this band in avatar-container coordinates.
    expect(rigOriginY(LPC_FEET) + lpc.shoulderY).toBeLessThanOrEqual(-30);
    expect(rigOriginY(LPC_FEET) + lpc.shoulderY).toBeGreaterThanOrEqual(-34);
  });

  it('holds the lap line at one height for chibi and LPC', () => {
    const chibiLap = rigOriginY(CHIBI_FEET) + rowerRig(false).lapY;
    const lpcLap = rigOriginY(LPC_FEET) + rowerRig(true).lapY;
    expect(lpcLap).toBe(chibiLap);
    // A lap line sits below the shoulders but still well above the feet.
    expect(chibiLap).toBeGreaterThan(-24);
    expect(chibiLap).toBeLessThan(0);
  });

  it('gives the taller LPC body a longer reach', () => {
    const chibi = rowerRig(false);
    const lpc = rowerRig(true);
    expect(lpc.shoulderY).toBeGreaterThan(chibi.shoulderY);
    expect(lpc.lapY).toBeGreaterThan(chibi.lapY);
    expect(lpc.shoulderX).toBeGreaterThan(chibi.shoulderX);
    expect(lpc.handRadius).toBeGreaterThan(chibi.handRadius);
  });

  it('keeps LPC on its own atlas frames and chibi on its own sheet', () => {
    const LPC_SQUAT = [0, 1, 2, 3].map((dir) => lpcFrameIndex('sit', dir, 2));
    for (let dir = 0; dir < 4; dir++) {
      expect(rowerFrame(true, dir, 1)).toBe(LPC_SQUAT[dir]);
      expect(rowerFrame(true, dir, 2)).toBe(LPC_SQUAT[dir]);
      // Every chibi index (0..11) must be impossible for LPC: that was the frame-override bug.
      for (let reach = 0; reach < 3; reach++) {
        expect(rowerFrame(true, dir, reach)).toBeGreaterThan(11);
        expect(rowerFrame(false, dir, reach)).toBe(dir * 3 + reach);
      }
    }
  });

  it('never draws procedural sleeves over an LPC body (Task 43)', () => {
    // The LPC pack paints its own arms in the seated frame; drawing ours too caused phantom limbs.
    expect(rowerArmsVisible(true)).toBe(false);
    expect(rowerArmsVisible(false)).toBe(true);
  });
});

describe('rower hand placement', () => {
  it('lands both paddle grips on the shaft, either side of its middle', () => {
    const rig = rowerRig(false);
    const px = 2;
    const py = rig.lapY;
    for (const angle of [-0.53, -0.22, 0, 0.05, 0.22, 0.53]) {
      const grips = rowerGripPlan(px, py, angle, rig);
      expect(grips).toHaveLength(2);
      const [left, right] = grips as [(typeof grips)[number], (typeof grips)[number]];
      expect(left.side).toBe(-1);
      expect(right.side).toBe(1);
      expect(left.x).toBeLessThan(right.x);
      for (const grip of grips) {
        // No lateral distance from the shaft axis: the hand is closed on the loom.
        const across = -(grip.x - px) * Math.sin(angle) + (grip.y - py) * Math.cos(angle);
        expect(Math.abs(across)).toBeLessThan(1e-9);
        const along = (grip.x - px) * Math.cos(angle) + (grip.y - py) * Math.sin(angle);
        expect(Math.abs(Math.abs(along) - rig.gripReach)).toBeLessThan(1e-9);
      }
      // Symmetric about the shaft centre.
      expect(Math.abs(left.x + right.x - 2 * px)).toBeLessThan(1e-9);
      expect(Math.abs(left.y + right.y - 2 * py)).toBeLessThan(1e-9);
    }
  });

  it('picks shoulders by screen order so no sleeve crosses the body', () => {
    const rig = rowerRig(true);
    // At a steep stroke angle the "fore" grip is the right-hand one.
    const grips = rowerGripPlan(0, rig.lapY, -0.6, rig);
    expect(grips[0]!.x).toBeLessThan(grips[1]!.x);
    expect(grips[0]!.side).toBe(-1);
    expect(grips[1]!.side).toBe(1);
  });

  it('puts the oar grip on the loom behind the oarlock', () => {
    const oar = { x: 16, y: 0, rotation: 0 };
    expect(oarGripPoint(oar)).toEqual({ x: 16 - OAR_HANDLE_REACH, y: 0 });
    // Scaling the oar scales how far back the handle sits.
    expect(oarGripPoint({ ...oar, scaleX: 2 })).toEqual({ x: 16 - OAR_HANDLE_REACH * 2, y: 0 });
    const angled = oarGripPoint({ x: 0, y: 10, rotation: Math.PI / 2 });
    expect(Math.abs(angled.x)).toBeLessThan(1e-9);
    expect(Math.abs(angled.y - (10 - OAR_HANDLE_REACH))).toBeLessThan(1e-9);
  });
});

describe('sampan oars', () => {
  it('bites outboard in the bow/stern view and keeps both handles inside the hull', () => {
    const rig = rowerRig(true);
    const pose = sampanOarPose({ side: false, isLeft: false, lapY: rig.lapY, angle: 0.25 });

    // Oarlocks either side of the hull.
    expect(pose.port.x).toBe(-SAMPAN_OARLOCK_X);
    expect(pose.starboard.x).toBe(SAMPAN_OARLOCK_X);

    const portGrip = oarGripPoint(pose.port);
    const starboardGrip = oarGripPoint(pose.starboard);

    // Handles pull INBOARD of the oarlock, otherwise the hand is stranded past the gunwale.
    expect(Math.abs(portGrip.x)).toBeLessThan(SAMPAN_OARLOCK_X);
    expect(Math.abs(starboardGrip.x)).toBeLessThan(SAMPAN_OARLOCK_X);
    expect(portGrip.x).toBeGreaterThan(-8);
    expect(portGrip.x).toBeLessThan(0);
    expect(starboardGrip.x).toBeGreaterThan(0);
    expect(starboardGrip.x).toBeLessThan(8);

    // …and the blades point the other way: out over the water on each side.
    expect(bladeDir(pose.port.rotation).x).toBeLessThan(-0.9);
    expect(bladeDir(pose.starboard.rotation).x).toBeGreaterThan(0.9);

    // A hand must actually reach the handle. The LPC torso is ~19px from shoulder to lap, so the
    // sleeve spans that; the pre-fix outboard grip stretched it to 23px and past the gunwale.
    const spans = [
      [portGrip, -rig.shoulderX],
      [starboardGrip, rig.shoulderX],
    ] as const;
    for (const [grip, shoulderX] of spans) {
      const span = Math.hypot(grip.x - shoulderX, grip.y - rig.shoulderY);
      expect(span).toBeLessThan(18);
    }
  });

  it('keeps each handle in hand for every stroke angle', () => {
    const rig = rowerRig(false);
    for (const angle of [-0.45, -0.2, 0, 0.2, 0.45]) {
      const pose = sampanOarPose({ side: false, isLeft: false, lapY: rig.lapY - 2, angle });
      const spans = [
        [oarGripPoint(pose.port), -rig.shoulderX],
        [oarGripPoint(pose.starboard), rig.shoulderX],
      ] as const;
      for (const [grip, shoulderX] of spans) {
        expect(Math.hypot(grip.x - shoulderX, grip.y - rig.shoulderY)).toBeLessThan(18);
      }
    }
  });

  it('keeps both handles forward and both blades aft in the side view, mirrored per facing', () => {
    const rig = rowerRig(true);
    for (const isLeft of [true, false]) {
      const pose = sampanOarPose({ side: true, isLeft, lapY: rig.lapY, angle: 0.25 });
      // The bow is -x when facing left and +x when facing right.
      const bow = isLeft ? -1 : 1;
      for (const oar of [pose.port, pose.starboard]) {
        expect(Math.sign(oarGripPoint(oar).x)).toBe(bow);
        const blade = bladeDir(oar.rotation);
        expect(Math.sign(blade.x)).toBe(-bow);
        // The blade bites downward into the water, never up into the boat.
        expect(blade.y).toBeGreaterThan(0);
      }
    }
  });

  it('rocks both oars about a fixed oarlock during the stroke', () => {
    const rig = rowerRig(false);
    const rest = sampanOarPose({ side: false, isLeft: false, lapY: rig.lapY, angle: 0.25 });
    const driven = sampanOarPose({ side: false, isLeft: false, lapY: rig.lapY, angle: 0.45 });
    expect(Math.abs(driven.starboard.rotation - rest.starboard.rotation)).toBeGreaterThan(0.1);
    expect(Math.abs(driven.port.rotation - rest.port.rotation)).toBeGreaterThan(0.1);
    // The oarlock pivot itself never moves during a stroke.
    expect({ x: driven.starboard.x, y: driven.starboard.y }).toEqual({
      x: rest.starboard.x,
      y: rest.starboard.y,
    });
  });
});
