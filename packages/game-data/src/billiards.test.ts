import { describe, expect, it } from 'vitest';
import {
  BALL_RADIUS,
  FRICTION,
  CUSHION_RESTITUTION,
  calculateAimPrediction,
  computeProBidaAiShot,
  createCaromRack,
  createStandard8BallRack,
  createStandard9BallRack,
  createStandardPockets,
  DEFAULT_TABLE_BOUNDS,
  getBallGroup,
  getLegalTargetsForGroup,
  getLowestBallId,
  resetCueBallInKitchen,
  stepBilliardsPhysics,
  validateCuePlacement,
  type BidaBall,
} from './billiards.js';
import { BIDA_BLOCKERS, BIDA_SPAWN } from './map.js';
import { isWalkable } from './movement.js';

describe('billiards physics & match engine', () => {
  it('racks a standard 8-ball set of 16 balls with 8-ball in center', () => {
    const balls = createStandard8BallRack(DEFAULT_TABLE_BOUNDS);
    expect(balls).toHaveLength(16);

    const cue = balls.find((b) => b.id === 0);
    expect(cue).toBeDefined();
    expect(cue?.type).toBe('cue');
    expect(cue?.x).toBeLessThan(DEFAULT_TABLE_BOUNDS.cushionLeft + 300);

    const eight = balls.find((b) => b.id === 8);
    expect(eight).toBeDefined();
    expect(eight?.type).toBe('8ball');
    expect(eight?.color).toBe('#09090b');
    expect(eight?.y).toBe(cue?.y);
    const rear = balls
      .filter((b) => b.id !== 0 && b.x === Math.max(...balls.map((ball) => ball.x)))
      .sort((a, b) => a.y - b.y);
    expect(new Set([rear[0]?.type, rear.at(-1)?.type])).toEqual(new Set(['solid', 'stripe']));

    // All balls must be within cushion bounds
    for (const b of balls) {
      expect(b.x).toBeGreaterThan(DEFAULT_TABLE_BOUNDS.cushionLeft);
      expect(b.x).toBeLessThan(DEFAULT_TABLE_BOUNDS.cushionRight);
      expect(b.y).toBeGreaterThan(DEFAULT_TABLE_BOUNDS.cushionTop);
      expect(b.y).toBeLessThan(DEFAULT_TABLE_BOUNDS.cushionBottom);
    }
  });

  it('racks carom 3-ball set', () => {
    const balls = createCaromRack(DEFAULT_TABLE_BOUNDS);
    expect(balls).toHaveLength(3);
    expect(balls.map((b) => b.id)).toEqual([0, 1, 2]);
  });

  it('bounces ball off cushion with restitution', () => {
    const bounds = DEFAULT_TABLE_BOUNDS;
    const ball: BidaBall = {
      id: 0,
      number: 0,
      x: bounds.cushionRight - BALL_RADIUS + 2,
      y: 200,
      vx: 5,
      vy: 0,
      color: '#ffffff',
      type: 'cue',
      pocketed: false,
    };

    const res = stepBilliardsPhysics([ball], bounds, []);
    expect(ball.vx).toBeLessThan(0); // Reversed velocity
    expect(ball.vx).toBeCloseTo(-5 * FRICTION * CUSHION_RESTITUTION, 8);
    expect(ball.x).toBeLessThanOrEqual(bounds.cushionRight - BALL_RADIUS);
    expect(res.cushionCollisions).toContain(0);
  });

  it('pockets ball when within pocket radius', () => {
    const pockets = createStandardPockets(DEFAULT_TABLE_BOUNDS);
    const corner = pockets[0]!;

    const ball: BidaBall = {
      id: 1,
      number: 1,
      x: corner.x + 2,
      y: corner.y + 2,
      vx: 1,
      vy: 1,
      color: '#facc15',
      type: 'solid',
      pocketed: false,
    };

    const res = stepBilliardsPhysics([ball], DEFAULT_TABLE_BOUNDS, pockets);
    expect(ball.pocketed).toBe(true);
    expect(res.pocketedThisStep).toContain(1);
    expect(ball.vx).toBe(0);
    expect(ball.vy).toBe(0);
  });

  it('resolves elastic collision between two balls', () => {
    const b1: BidaBall = {
      id: 0,
      number: 0,
      x: 100,
      y: 200,
      vx: 4,
      vy: 0,
      color: '#ffffff',
      type: 'cue',
      pocketed: false,
    };
    const b2: BidaBall = {
      id: 1,
      number: 1,
      x: 100 + BALL_RADIUS * 1.5,
      y: 200,
      vx: 0,
      vy: 0,
      color: '#facc15',
      type: 'solid',
      pocketed: false,
    };

    const res = stepBilliardsPhysics([b1, b2], DEFAULT_TABLE_BOUNDS, []);
    expect(res.ballCollisions).toHaveLength(1);
    expect(b2.vx).toBeGreaterThan(0); // Target ball gained forward momentum
    expect(b1.vx).toBeLessThan(4); // Cue ball lost forward momentum
  });

  it('predicts aim raycast and target collision point accurately', () => {
    const cue: BidaBall = {
      id: 0,
      number: 0,
      x: 100,
      y: 200,
      vx: 0,
      vy: 0,
      color: '#ffffff',
      type: 'cue',
      pocketed: false,
    };
    const target: BidaBall = {
      id: 1,
      number: 1,
      x: 200,
      y: 200,
      vx: 0,
      vy: 0,
      color: '#facc15',
      type: 'solid',
      pocketed: false,
    };

    const pred = calculateAimPrediction(cue, [cue, target], 0, DEFAULT_TABLE_BOUNDS);
    expect(pred.hitBallId).toBe(1);
    expect(pred.cueBallCollisionPoint.x).toBeCloseTo(200 - BALL_RADIUS * 2, 0);
    expect(pred.cueBallCollisionPoint.y).toBeCloseTo(200, 0);
    expect(pred.targetBallDirection?.x).toBeCloseTo(1, 1);
  });

  it('resets cue ball in kitchen correctly after scratch', () => {
    const balls = createStandard8BallRack(DEFAULT_TABLE_BOUNDS);
    const cue = balls.find((b) => b.id === 0)!;
    cue.pocketed = true;
    cue.x = 0;
    cue.y = 0;

    resetCueBallInKitchen(DEFAULT_TABLE_BOUNDS, balls);
    expect(cue.pocketed).toBe(false);
    expect(cue.x).toBeGreaterThan(DEFAULT_TABLE_BOUNDS.cushionLeft);
    expect(cue.y).toBeGreaterThan(DEFAULT_TABLE_BOUNDS.cushionTop);
  });

  it('guarantees bida club entrance spawn point is free and walkable without table collision', () => {
    expect(isWalkable(BIDA_SPAWN.x, BIDA_SPAWN.y, BIDA_BLOCKERS)).toBe(true);
  });

  it('correctly classifies ball groups into solids (1-7), stripes (9-15), 8ball and cue', () => {
    expect(getBallGroup(0)).toBe('cue');
    expect(getBallGroup(1)).toBe('solid');
    expect(getBallGroup(7)).toBe('solid');
    expect(getBallGroup(8)).toBe('8ball');
    expect(getBallGroup(9)).toBe('stripe');
    expect(getBallGroup(15)).toBe('stripe');
  });

  it('determines legal 8-ball target balls for open table, assigned group, and 8-ball phase', () => {
    const balls = createStandard8BallRack(DEFAULT_TABLE_BOUNDS);

    // Open table (null group): legal targets are all object balls 1-15 except 8-ball
    const openTargets = getLegalTargetsForGroup(balls, null);
    expect(openTargets).toHaveLength(14);
    expect(openTargets).not.toContain(0);
    expect(openTargets).not.toContain(8);

    // Player assigned solids: legal targets are balls 1-7
    const solidTargets = getLegalTargetsForGroup(balls, 'solid');
    expect(solidTargets).toEqual([1, 2, 3, 4, 5, 6, 7]);

    // Player assigned stripes: legal targets are balls 9-15
    const stripeTargets = getLegalTargetsForGroup(balls, 'stripe');
    expect(stripeTargets).toEqual([9, 10, 11, 12, 13, 14, 15]);

    // Once all solids are pocketed, legal target becomes the 8-ball!
    balls.forEach((b) => {
      if (b.type === 'solid') b.pocketed = true;
    });
    const finalSolidTargets = getLegalTargetsForGroup(balls, 'solid');
    expect(finalSolidTargets).toEqual([8]);
  });

  it('applies topspin follow and backspin draw impulses cleanly on ball-ball collision', () => {
    const makePair = (spinY: number): [BidaBall, BidaBall] => [
      {
        id: 0,
        number: 0,
        x: 200,
        y: 225,
        vx: 10,
        vy: 0,
        color: '#ffffff',
        type: 'cue',
        pocketed: false,
        spinY,
      },
      {
        id: 1,
        number: 1,
        x: 200 + BALL_RADIUS * 2 + 4,
        y: 225,
        vx: 0,
        vy: 0,
        color: '#facc15',
        type: 'solid',
        pocketed: false,
      },
    ];

    const [cueStun, targetStun] = makePair(0);
    const [cueFollow, targetFollow] = makePair(1);
    const [cueDraw, targetDraw] = makePair(-1);

    for (let i = 0; i < 6; i++) {
      stepBilliardsPhysics([cueStun, targetStun], DEFAULT_TABLE_BOUNDS, []);
      stepBilliardsPhysics([cueFollow, targetFollow], DEFAULT_TABLE_BOUNDS, []);
      stepBilliardsPhysics([cueDraw, targetDraw], DEFAULT_TABLE_BOUNDS, []);
    }

    // Topspin follows briskly forward past stun; backspin draws cleanly backward!
    expect(cueFollow.vx).toBeGreaterThan(cueStun.vx + 2);
    expect(cueDraw.vx).toBeLessThan(-1.5);
    expect(cueDraw.x).toBeLessThan(cueStun.x);
    expect(cueFollow.x).toBeGreaterThan(cueStun.x);
    expect(Math.abs(cueFollow.spinY ?? 0)).toBeLessThan(0.4);
  });

  it('deflects tangential velocity off cushions with side English (spinX) and decays spin', () => {
    const bounds = DEFAULT_TABLE_BOUNDS;
    const rightEnglish: BidaBall = {
      id: 0,
      number: 0,
      x: bounds.cushionRight - BALL_RADIUS - 2,
      y: 225,
      vx: 10,
      vy: 0,
      color: '#ffffff',
      type: 'cue',
      pocketed: false,
      spinX: 1,
    };
    const leftEnglish: BidaBall = { ...rightEnglish, spinX: -1 };

    stepBilliardsPhysics([rightEnglish], bounds, []);
    stepBilliardsPhysics([leftEnglish], bounds, []);

    expect(rightEnglish.vx).toBeLessThan(0);
    expect(rightEnglish.vy).toBeGreaterThan(1.5);
    expect(leftEnglish.vy).toBeLessThan(-1.5);
    expect(Math.abs(rightEnglish.spinX ?? 0)).toBeCloseTo(0.62, 2);
  });

  it('computes cueDeflectionDir, targetRayEnd, and multi-cushion bankPreview in calculateAimPrediction', () => {
    const cue: BidaBall = {
      id: 0,
      number: 0,
      x: 150,
      y: 225,
      vx: 0,
      vy: 0,
      color: '#ffffff',
      type: 'cue',
      pocketed: false,
    };
    const target: BidaBall = {
      id: 1,
      number: 1,
      x: 300,
      y: 225,
      vx: 0,
      vy: 0,
      color: '#facc15',
      type: 'solid',
      pocketed: false,
    };

    const followPred = calculateAimPrediction(cue, [cue, target], 0, DEFAULT_TABLE_BOUNDS, [1], { spinY: 1 });
    const drawPred = calculateAimPrediction(cue, [cue, target], 0, DEFAULT_TABLE_BOUNDS, [1], { spinY: -1 });
    expect(followPred.cueDeflectionDir?.x).toBeGreaterThan(0.9);
    expect(followPred.cueDeflectionDir?.length).toBeGreaterThan(30);
    expect(drawPred.cueDeflectionDir?.x).toBeLessThan(-0.9);
    expect(drawPred.cueDeflectionDir?.length).toBeGreaterThan(30);
    expect(followPred.targetRayEnd?.x).toBeCloseTo(DEFAULT_TABLE_BOUNDS.cushionRight - BALL_RADIUS, 0);

    // Cushion-first bank preview with English shift & 2nd bounce point
    const bankZero = calculateAimPrediction(cue, [cue], -0.45, DEFAULT_TABLE_BOUNDS, undefined, { spinX: 0 });
    const bankSpin = calculateAimPrediction(cue, [cue], -0.45, DEFAULT_TABLE_BOUNDS, undefined, { spinX: 1 });
    expect(bankZero.bankPreview).toBeDefined();
    expect(bankSpin.bankPreview).toBeDefined();
    expect(bankZero.bankPreview?.secondHitX).toBeDefined();
    expect(bankZero.bankPreview?.secondHitY).toBeDefined();
    const bankShift = Math.hypot(
      bankSpin.bankPreview!.reflectEndX - bankZero.bankPreview!.reflectEndX,
      bankSpin.bankPreview!.reflectEndY - bankZero.bankPreview!.reflectEndY,
    );
    expect(bankShift).toBeGreaterThan(8);
  });

  it('racks authentic diamond 9-ball set and resolves lowest legal ball', () => {
    const balls = createStandard9BallRack(DEFAULT_TABLE_BOUNDS);
    expect(balls).toHaveLength(10);

    const ball1 = balls.find((b) => b.id === 1)!;
    const ball9 = balls.find((b) => b.id === 9)!;
    const cue = balls.find((b) => b.id === 0)!;
    expect(ball1.x).toBeLessThan(ball9.x);
    expect(ball9.y).toBeCloseTo(cue.y, 4);
    expect(getLowestBallId(balls)).toBe(1);

    ball1.pocketed = true;
    expect(getLowestBallId(balls)).toBe(2);

    balls.forEach((b) => {
      if (b.id > 0 && b.id < 9) b.pocketed = true;
    });
    expect(getLowestBallId(balls)).toBe(9);
  });

  it('validates Ball-in-Hand cue placement inside cushions, kitchen restriction, and ball overlap', () => {
    const balls = createStandard8BallRack(DEFAULT_TABLE_BOUNDS);
    const bounds = DEFAULT_TABLE_BOUNDS;
    const oneBall = balls.find((b) => b.id === 1)!;

    // Valid open table placement
    expect(validateCuePlacement(300, 140, balls, bounds, false).valid).toBe(true);
    // Out of cushion bounds
    expect(validateCuePlacement(bounds.cushionLeft, 200, balls, bounds, false).valid).toBe(false);
    expect(validateCuePlacement(bounds.cushionRight + 5, 200, balls, bounds, false).valid).toBe(false);
    // Overlapping another ball
    expect(validateCuePlacement(oneBall.x + 2, oneBall.y, balls, bounds, false).valid).toBe(false);
    // Kitchen-only restriction after break scratch
    const kitchenMaxX = bounds.cushionLeft + (bounds.cushionRight - bounds.cushionLeft) * 0.27;
    expect(validateCuePlacement(kitchenMaxX - 15, 160, balls, bounds, true).valid).toBe(true);
    expect(validateCuePlacement(kitchenMaxX + 40, 160, balls, bounds, true).valid).toBe(false);
  });

  it('computes smart 8-Ball AI shots that avoid obstructed/illegal balls and Carom 3-Băng shots without pockets', () => {
    const bounds = DEFAULT_TABLE_BOUNDS;
    const pockets = createStandardPockets(bounds);

    // 8-Ball scenario: ball 1 is blocked by the 8-ball, while ball 2 has a clean shot into top-right pocket
    const eightBallSetup: BidaBall[] = [
      { id: 0, number: 0, x: 250, y: 225, vx: 0, vy: 0, color: '#ffffff', type: 'cue', pocketed: false },
      { id: 8, number: 8, x: 400, y: 225, vx: 0, vy: 0, color: '#09090b', type: '8ball', pocketed: false },
      { id: 1, number: 1, x: 520, y: 225, vx: 0, vy: 0, color: '#facc15', type: 'solid', pocketed: false },
      {
        id: 2,
        number: 2,
        x: bounds.cushionRight - 100,
        y: bounds.cushionTop + 90,
        vx: 0,
        vy: 0,
        color: '#2563eb',
        type: 'solid',
        pocketed: false,
      },
    ];

    const poolShot = computeProBidaAiShot({
      balls: eightBallSetup,
      mode: '8ball',
      aiGroup: 'solid',
      difficulty: 'master',
      bounds,
      pockets,
      random: () => 0.5,
    });
    expect(Number.isFinite(poolShot.angle)).toBe(true);
    expect(poolShot.shotType).toBe('pot');
    expect(poolShot.targetBallId).toBe(2);
    expect(poolShot.calledPocket).toBe(2); // Top-right corner pocket

    // Verify predicted first hit is legal ball 2, NOT illegal 8-ball!
    const pred = calculateAimPrediction(eightBallSetup[0]!, eightBallSetup, poolShot.angle, bounds, [1, 2]);
    expect(pred.hitBallId).toBe(2);

    // Carom 3-Băng scenario (no pockets, testing Yellow cue id=1!)
    const caromBalls = createCaromRack(bounds);
    const caromShot = computeProBidaAiShot({
      balls: caromBalls,
      mode: 'carom',
      shooterCueId: 1,
      difficulty: 'pro',
      bounds,
      pockets: [],
      random: () => 0.5,
    });
    expect(caromShot.shotType).toBe('carom');
    expect(Number.isFinite(caromShot.angle)).toBe(true);
    expect(Number.isFinite(caromShot.power)).toBe(true);
    expect(caromShot.power).toBeGreaterThanOrEqual(40);
    expect(Math.abs(caromShot.spinX)).toBeGreaterThan(0);
    expect(caromShot.calledPocket).toBeUndefined();
  });
});
