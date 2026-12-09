import { describe, expect, it } from 'vitest';
import {
  BALL_RADIUS,
  DEFAULT_TABLE_BOUNDS,
  createCaromRack,
  createStandard8BallRack,
  createBidaShotTracker,
  trackBidaShot,
  stepBilliardsPhysics,
  type StepPhysicsResult,
} from './billiards.js';
import {
  BIDA_BLOCKERS,
  BIDA_SPAWN,
  DELIVERY_DESTINATIONS,
  ZONES,
  BLOCKERS,
  zoneCenter,
  CYBERNET_SPAWN,
  CYBERNET_BLOCKERS,
} from './map.js';
import { isWalkable } from './movement.js';

describe('billiards and venue regressions', () => {
  it('resolves maximum-power collision before the cue tunnels through a target', () => {
    const [cue, target] = createCaromRack();
    cue!.x = 200;
    cue!.y = 200;
    cue!.vx = 36;
    target!.x = 220;
    target!.y = 200;
    const result = stepBilliardsPhysics([cue!, target!]);
    expect(result.ballCollisions).toContainEqual([0, 1]);
    expect(target!.vx).toBeGreaterThan(20);
    expect(cue!.x).toBeLessThan(target!.x);
  });
  it('requires three cue cushions before the second distinct target for a carom point', () => {
    const observe = (contacts: StepPhysicsResult['contacts']) => {
      const tracker = createBidaShotTracker();
      trackBidaShot(tracker, {
        contacts,
        anyMoving: true,
        ballCollisions: [],
        cushionCollisions: [],
        pocketedThisStep: [],
      });
      return tracker.caromPoint;
    };
    const first = { type: 'ball' as const, ids: [0, 1] as [number, number] };
    const second = { type: 'ball' as const, ids: [0, 2] as [number, number] };
    const cushion = { type: 'cushion' as const, id: 0 };
    expect(observe([first, cushion, cushion, second])).toBe(false);
    expect(observe([first, second, cushion, cushion, cushion])).toBe(false);
    expect(observe([first, cushion, cushion, cushion, second])).toBe(true);
    expect(observe([first, { type: 'cushion', id: 1 }, cushion, cushion, second])).toBe(false);
  });
  it('has walkable delivery destinations and a dedicated cybernet spawn', () => {
    for (const id of DELIVERY_DESTINATIONS) {
      expect(ZONES.some((z) => z.id === id)).toBe(true);
      const center = zoneCenter(id);
      if (['comga', 'bida', 'cybernet'].includes(id))
        expect(isWalkable(center.x, center.y, BLOCKERS), id).toBe(true);
    }
    expect(isWalkable(CYBERNET_SPAWN.x, CYBERNET_SPAWN.y, CYBERNET_BLOCKERS)).toBe(true);
    expect(isWalkable(BIDA_SPAWN.x, BIDA_SPAWN.y, BIDA_BLOCKERS)).toBe(true);
  });

  it('tracks dual Carom cue ball (yellow id=1) and cushion-after-contact accurately', () => {
    const tracker = createBidaShotTracker(1);
    const hitRed = { type: 'ball' as const, ids: [1, 2] as [number, number] };
    const hitWhite = { type: 'ball' as const, ids: [0, 1] as [number, number] };
    const yellowCushion = { type: 'cushion' as const, id: 1 };
    const whiteCushion = { type: 'cushion' as const, id: 0 };

    // Cushion BEFORE first hit must NOT set anyCushionAfterContact
    trackBidaShot(tracker, {
      contacts: [yellowCushion, whiteCushion],
      anyMoving: true,
      ballCollisions: [],
      cushionCollisions: [],
      pocketedThisStep: [],
    });
    expect(tracker.cushions).toBe(1);
    expect(tracker.anyCushionAfterContact).toBe(false);

    // Hit red, bounce yellow off 2 more rails (total 3 cushions), then hit white -> caromPoint!
    trackBidaShot(tracker, {
      contacts: [hitRed, yellowCushion, yellowCushion, hitWhite],
      anyMoving: true,
      ballCollisions: [],
      cushionCollisions: [],
      pocketedThisStep: [],
    });
    expect(tracker.firstHit).toBe(2);
    expect(tracker.anyCushionAfterContact).toBe(true);
    expect(tracker.cushions).toBe(3);
    expect(tracker.caromPoint).toBe(true);
  });

  it('keeps high-power break clusters clamped strictly inside table cushions', () => {
    const balls = createStandard8BallRack(DEFAULT_TABLE_BOUNDS);
    const cue = balls.find((b) => b.id === 0)!;
    cue.vx = 36;
    cue.vy = 0.2;
    for (let i = 0; i < 60; i++) {
      stepBilliardsPhysics(balls, DEFAULT_TABLE_BOUNDS, []);
      for (const b of balls) {
        if (b.pocketed) continue;
        expect(b.x).toBeGreaterThanOrEqual(DEFAULT_TABLE_BOUNDS.cushionLeft + BALL_RADIUS - 1e-6);
        expect(b.x).toBeLessThanOrEqual(DEFAULT_TABLE_BOUNDS.cushionRight - BALL_RADIUS + 1e-6);
        expect(b.y).toBeGreaterThanOrEqual(DEFAULT_TABLE_BOUNDS.cushionTop + BALL_RADIUS - 1e-6);
        expect(b.y).toBeLessThanOrEqual(DEFAULT_TABLE_BOUNDS.cushionBottom - BALL_RADIUS + 1e-6);
      }
    }
  });
});
