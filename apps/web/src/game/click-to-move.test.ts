import { PLAYER_SPEED, stepMovement, type Rect } from '@cozy/game-data';
import { describe, expect, it } from 'vitest';
import {
  ClickToMoveController,
  directionFromAnalogStick,
  directionFromDelta,
  type ClickMoveWorld,
  type Point,
} from './click-to-move';
import { InputSendPacer } from './movement-prediction';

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

describe('directionFromAnalogStick & InputSendPacer (mobile anti-spam protection)', () => {
  it('quantizes continuous analog thumb jitter to identical discrete directions with 0 extra changes', () => {
    let prev = { x: 0, y: 0 };
    let changes = 0;
    // Simulate 120Hz mobile touch hold pointing roughly East with tiny sub-pixel thumb jitter
    for (let i = 0; i < 240; i++) {
      const angle = Math.sin(i * 0.7) * 0.12; // ±6.8° micro-tremor around East
      const mag = 0.72 + Math.cos(i * 0.5) * 0.08;
      const next = directionFromAnalogStick(Math.cos(angle) * mag, Math.sin(angle) * mag, prev);
      if (next.x !== prev.x || next.y !== prev.y) changes++;
      prev = next;
    }
    expect(prev).toEqual({ x: 1, y: 0 });
    expect(changes).toBe(1); // Only the initial start from idle!
  });

  it('prevents sector oscillation when resting thumb right on the 22.5° boundary', () => {
    let prev = directionFromAnalogStick(1, 0, { x: 0, y: 0 });
    expect(prev).toEqual({ x: 1, y: 0 });
    // Oscillate between 21° and 24° (crossing 22.5° every frame)
    let changes = 0;
    for (let i = 0; i < 60; i++) {
      const deg = i % 2 === 0 ? 21 : 24;
      const rad = (deg * Math.PI) / 180;
      const next = directionFromAnalogStick(Math.cos(rad) * 0.9, Math.sin(rad) * 0.9, prev);
      if (next.x !== prev.x || next.y !== prev.y) changes++;
      prev = next;
    }
    expect(changes).toBe(0);
    // Intentionally turning past 28.5° (e.g., 34°) switches cleanly to SE
    const turned = directionFromAnalogStick(
      Math.cos((34 * Math.PI) / 180),
      Math.sin((34 * Math.PI) / 180),
      prev,
    );
    expect(turned).toEqual({ x: 1, y: 1 });
  });

  it('immediately walks on light push past deadzone (preventing server Math.round(0.25) === 0 desync)', () => {
    expect(directionFromAnalogStick(0.25, 0, { x: 0, y: 0 })).toEqual({ x: 1, y: 0 });
    expect(directionFromAnalogStick(0.1, 0, { x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
  });

  it('caps sustained 120Hz circular joystick swirls strictly below server ws.move (45 cap / 30/s) while keeping stops instant', () => {
    const pacer = new InputSendPacer(10, 18, 0);
    // Mirror exact server ws.move TokenBucket (capacity: 45, refillPerSec: 30)
    let serverTokens = 45;
    let serverLastMs = 0;
    let totalSent = 0;
    let serverRejected = 0;

    // Simulate 10 full seconds at 120Hz (1,200 frames) spinning the joystick wildly every frame
    let prev = { x: 0, y: 0 };
    let lastSent = { x: 0, y: 0 };
    for (let frame = 0; frame < 1200; frame++) {
      const nowMs = frame * (1000 / 120);
      const angle = frame * 0.85; // crosses a new 45° sector almost every single frame
      const desired = directionFromAnalogStick(Math.cos(angle), Math.sin(angle), prev);
      prev = desired;
      const changed = desired.x !== lastSent.x || desired.y !== lastSent.y;
      if (changed && pacer.tryConsume(nowMs, false)) {
        lastSent = desired;
        totalSent++;
        serverTokens = Math.min(45, serverTokens + ((nowMs - serverLastMs) / 1000) * 30);
        serverLastMs = nowMs;
        if (serverTokens >= 1) serverTokens -= 1;
        else serverRejected++;
      }
    }

    expect(serverRejected).toBe(0); // NEVER trips server anti-spam!
    expect(totalSent).toBeLessThanOrEqual(195); // <= 10 burst + 10s * 18/s
    expect(totalSent).toBeGreaterThanOrEqual(170); // Still responsive (~18 turns/sec)
    // Releasing controls (stop) ALWAYS sends immediately with 0ms delay even right after burst
    expect(pacer.tryConsume(10_001, true)).toBe(true);
  });
});
