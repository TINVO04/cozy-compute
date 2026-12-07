import { PLAYER_SPEED, stepMovement, type Rect } from '@cozy/game-data';
import { describe, expect, it } from 'vitest';
import { ClickToMoveController, directionFromDelta, type ClickMoveWorld, type Point } from './click-to-move';

function simulateTrip(
  controller: ClickToMoveController,
  start: Point,
  world: ClickMoveWorld,
  dtMs = 50,
  maxSteps = 400,
) {
  let pos = { ...start };
  const speed = world.speed ?? PLAYER_SPEED;
  let steps = 0;
  let lastStatus: ReturnType<ClickToMoveController['step']>['status'] = 'idle';
  const inputs: Array<{ x: number; y: number }> = [];

  for (let i = 0; i < maxSteps; i++) {
    const res = controller.step(pos, dtMs, speed);
    lastStatus = res.status;
    if (res.status !== 'moving') break;
    inputs.push(res.input);
    pos = stepMovement(pos, res.input, dtMs / 1000, world);
    steps++;
  }

  return { pos, steps, lastStatus, inputs };
}

describe('ClickToMoveController', () => {
  const openWorld: ClickMoveWorld = { width: 1200, height: 900, blockers: [] };

  it('walks on an open road and arrives cleanly at the target', () => {
    const ctrl = new ClickToMoveController();
    const start = { x: 200, y: 200 };
    const target = { x: 420, y: 260 };

    const setRes = ctrl.setTarget(start, target, openWorld);
    expect(setRes.status).toBe('moving');
    if (setRes.status === 'moving') {
      expect(setRes.adjusted).toBe(false);
      expect(setRes.target).toEqual(target);
    }

    const sim = simulateTrip(ctrl, start, openWorld);
    expect(sim.lastStatus).toBe('arrived');
    expect(Math.hypot(sim.pos.x - target.x, sim.pos.y - target.y)).toBeLessThanOrEqual(12);
    expect(ctrl.isActive()).toBe(false);
  });

  it('steers diagonally then cardinally without axis oscillation', () => {
    const ctrl = new ClickToMoveController();
    const start = { x: 100, y: 100 };
    const target = { x: 300, y: 150 };
    ctrl.setTarget(start, target, openWorld);

    const sim = simulateTrip(ctrl, start, openWorld, 16);
    expect(sim.lastStatus).toBe('arrived');

    // Should never flip sign on x or y during a straight open-world trip
    let prevX = 0;
    let prevY = 0;
    for (const inp of sim.inputs) {
      if (prevX !== 0 && inp.x !== 0) expect(inp.x).toBe(prevX);
      if (prevY !== 0 && inp.y !== 0) expect(inp.y).toBe(prevY);
      if (inp.x !== 0) prevX = inp.x;
      if (inp.y !== 0) prevY = inp.y;
    }
  });

  it('scales arrival radius for high-speed vehicles (350 px/s) without overshooting', () => {
    const ctrl = new ClickToMoveController();
    const fastWorld: ClickMoveWorld = { ...openWorld, speed: 350 };
    const start = { x: 120, y: 180 };
    const target = { x: 640, y: 420 };

    const setRes = ctrl.setTarget(start, target, fastWorld);
    expect(setRes.status).toBe('moving');

    const sim = simulateTrip(ctrl, start, fastWorld, 50);
    expect(sim.lastStatus).toBe('arrived');
    expect(Math.hypot(sim.pos.x - target.x, sim.pos.y - target.y)).toBeLessThanOrEqual(22);
  });

  it('routes around obstacles using A* pathfinding', () => {
    const wall: Rect = { x: 260, y: 120, w: 64, h: 260 };
    const world: ClickMoveWorld = { width: 900, height: 600, blockers: [wall] };
    const ctrl = new ClickToMoveController();
    const start = { x: 180, y: 240 };
    const target = { x: 420, y: 240 };

    const setRes = ctrl.setTarget(start, target, world);
    expect(setRes.status).toBe('moving');
    if (setRes.status === 'moving') {
      expect(setRes.waypoints.length).toBeGreaterThan(1);
    }

    const sim = simulateTrip(ctrl, start, world, 50, 500);
    expect(sim.lastStatus).toBe('arrived');
    expect(Math.hypot(sim.pos.x - target.x, sim.pos.y - target.y)).toBeLessThanOrEqual(12);
  });

  it('snaps edge-of-blocker clicks to nearest walkable coordinate with adjusted=true', () => {
    const building: Rect = { x: 300, y: 200, w: 80, h: 80 };
    const world: ClickMoveWorld = { width: 800, height: 600, blockers: [building] };
    const ctrl = new ClickToMoveController();

    const setRes = ctrl.setTarget({ x: 200, y: 240 }, { x: 312, y: 240 }, world);
    expect(setRes.status).toBe('moving');
    if (setRes.status === 'moving') {
      expect(setRes.adjusted).toBe(true);
      expect(setRes.target.x).toBeLessThan(300);
    }
  });

  it('returns blocked when clicking deep inside a huge unwalkable region', () => {
    const hugeObstacle: Rect = { x: 250, y: 50, w: 600, h: 600 };
    const world: ClickMoveWorld = { width: 1000, height: 800, blockers: [hugeObstacle] };
    const ctrl = new ClickToMoveController();

    const setRes = ctrl.setTarget({ x: 100, y: 300 }, { x: 550, y: 350 }, world);
    expect(setRes.status).toBe('blocked');
    expect(ctrl.isActive()).toBe(false);
  });

  it('returns arrived immediately when clicking right at current position', () => {
    const ctrl = new ClickToMoveController();
    const setRes = ctrl.setTarget({ x: 300, y: 300 }, { x: 304, y: 298 }, openWorld);
    expect(setRes.status).toBe('arrived');
    expect(ctrl.isActive()).toBe(false);
  });

  it('cancels automatically when stuck against an obstacle for >= 450ms', () => {
    const ctrl = new ClickToMoveController();
    ctrl.setTarget({ x: 200, y: 200 }, { x: 500, y: 200 }, openWorld);

    // Feed frozen position for 500ms total
    let status: string = 'moving';
    for (let i = 0; i < 12; i++) {
      const res = ctrl.step({ x: 200, y: 200 }, 50);
      status = res.status;
      if (status === 'cancelled') break;
    }
    expect(status).toBe('cancelled');
    expect(ctrl.isActive()).toBe(false);
  });

  it('cancels automatically on teleport (> 96px jump in one tick)', () => {
    const ctrl = new ClickToMoveController();
    ctrl.setTarget({ x: 200, y: 200 }, { x: 500, y: 200 }, openWorld);

    const first = ctrl.step({ x: 205, y: 200 }, 50);
    expect(first.status).toBe('moving');

    const warped = ctrl.step({ x: 600, y: 600 }, 50);
    expect(warped.status).toBe('cancelled');
    expect(ctrl.isActive()).toBe(false);
  });

  it('supports manual cancellation via cancel()', () => {
    const ctrl = new ClickToMoveController();
    ctrl.setTarget({ x: 100, y: 100 }, { x: 400, y: 400 }, openWorld);
    expect(ctrl.isActive()).toBe(true);
    expect(ctrl.getRemainingWaypoints().length).toBeGreaterThan(0);

    ctrl.cancel();
    expect(ctrl.isActive()).toBe(false);
    expect(ctrl.getTarget()).toBeNull();
    expect(ctrl.getRemainingWaypoints()).toEqual([]);
    expect(ctrl.step({ x: 100, y: 100 }, 50)).toEqual({
      status: 'idle',
      input: { x: 0, y: 0 },
      target: null,
    });
  });
});

describe('directionFromDelta', () => {
  it('returns zero input inside deadzone or on non-finite values', () => {
    expect(directionFromDelta(0, 0)).toEqual({ x: 0, y: 0 });
    expect(directionFromDelta(10, 10)).toEqual({ x: 0, y: 0 }); // hypot ~ 14.14 < 16
    expect(directionFromDelta(Number.NaN, 30)).toEqual({ x: 0, y: 0 });
  });

  it('quantizes angles into all 8 cardinal and diagonal directions', () => {
    expect(directionFromDelta(40, 0)).toEqual({ x: 1, y: 0 }); // E
    expect(directionFromDelta(30, 30)).toEqual({ x: 1, y: 1 }); // SE
    expect(directionFromDelta(0, 40)).toEqual({ x: 0, y: 1 }); // S
    expect(directionFromDelta(-30, 30)).toEqual({ x: -1, y: 1 }); // SW
    expect(directionFromDelta(-40, 0)).toEqual({ x: -1, y: 0 }); // W
    expect(directionFromDelta(-30, -30)).toEqual({ x: -1, y: -1 }); // NW
    expect(directionFromDelta(0, -40)).toEqual({ x: 0, y: -1 }); // N
    expect(directionFromDelta(30, -30)).toEqual({ x: 1, y: -1 }); // NE
  });
});
