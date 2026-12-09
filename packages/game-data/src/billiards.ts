/**
 * Authoritative 2D Billiards Physics, Spin/English Simulation, Pro Rules & AI Solver.
 * Used by both client-side simulation/prediction and server-side authoritative resolution.
 */

export const BALL_RADIUS = 8;
export const BALL_MASS = 1;
export const FRICTION = 0.99;
export const STOP_VELOCITY = 0.05;
export const RESTITUTION = 0.95;
export const CUSHION_RESTITUTION = 0.85;

export interface TableBounds {
  width: number;
  height: number;
  cushionLeft: number;
  cushionTop: number;
  cushionRight: number;
  cushionBottom: number;
}

export const DEFAULT_TABLE_BOUNDS: TableBounds = {
  width: 800,
  height: 450,
  cushionLeft: 36,
  cushionTop: 36,
  cushionRight: 764,
  cushionBottom: 414,
};

export type BallType = 'cue' | 'solid' | 'stripe' | '8ball';
export type BallGroup = 'solid' | 'stripe';
export type BidaAiDifficulty = 'amateur' | 'pro' | 'master';
export type BidaGameMode = '8ball' | '9ball' | 'carom';

export interface BidaBall {
  id: number;
  number: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  type: BallType;
  pocketed: boolean;
  /** Left/Right side English in [-1..1] (+1 = right English / CCW top-down). */
  spinX?: number;
  /** Backspin/Topspin in [-1..1] (+1 = topspin/follow, -1 = backspin/draw). */
  spinY?: number;
  /** Visual roll angle in radians for realistic 3D ball shading. */
  rollAngle?: number;
  /** Visual roll axis X unit component. */
  rollAxisX?: number;
  /** Visual roll axis Y unit component. */
  rollAxisY?: number;
}

export interface Pocket {
  x: number;
  y: number;
  radius: number;
}

export interface PocketedDetail {
  ballId: number;
  pocketIndex: number;
}

export interface StepPhysicsResult {
  contacts: ({ type: 'ball'; ids: [number, number] } | { type: 'cushion'; id: number })[];
  anyMoving: boolean;
  ballCollisions: [number, number][];
  cushionCollisions: number[];
  pocketedThisStep: number[];
  pocketedDetails?: PocketedDetail[];
}

export interface AimSpinInput {
  spinX?: number;
  spinY?: number;
}

export interface AimBankPreview {
  hitX: number;
  hitY: number;
  reflectEndX: number;
  reflectEndY: number;
  secondHitX?: number;
  secondHitY?: number;
}

export interface AimPrediction {
  cueBallCollisionPoint: { x: number; y: number };
  hitBallId?: number;
  targetBallDirection?: { x: number; y: number };
  isLegalHit?: boolean;
  cueDeflectionDir?: { x: number; y: number; length: number };
  bankPreview?: AimBankPreview;
  targetRayEnd?: { x: number; y: number };
}

export interface BidaShotTracker {
  shooterCueId: number;
  firstHit: number | undefined;
  cushions: number;
  targets: Set<number>;
  caromPoint: boolean;
  anyCushionAfterContact: boolean;
}

export interface CuePlacementCheck {
  valid: boolean;
  reason?: string;
}

export interface ProBidaAiShotInput {
  balls: BidaBall[];
  mode: BidaGameMode;
  aiGroup?: BallGroup | null;
  shooterCueId?: number;
  difficulty?: BidaAiDifficulty;
  bounds?: TableBounds;
  pockets?: Pocket[];
  random?: () => number;
}

export interface ProBidaAiShotResult {
  angle: number;
  power: number;
  spinX: number;
  spinY: number;
  calledPocket?: number;
  targetBallId?: number;
  confidence: number;
  shotType: 'pot' | 'carom' | 'kick' | 'safety';
}

function clampSpin(v: number | undefined): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
  return Math.max(-1, Math.min(1, v));
}

/** Determines whether a ball belongs to solid (1-7), stripe (9-15), 8ball or cue. */
export function getBallGroup(ballId: number): BallGroup | '8ball' | 'cue' {
  if (ballId === 0) return 'cue';
  if (ballId === 8) return '8ball';
  return ballId >= 1 && ballId <= 7 ? 'solid' : 'stripe';
}

/** Returns the list of ball IDs that are currently legal targets under 8-ball rules. */
export function getLegalTargetsForGroup(balls: BidaBall[], assignedGroup: BallGroup | null): number[] {
  const activeBalls = balls.filter((b) => !b.pocketed && b.id !== 0);
  if (!assignedGroup) {
    // Open table: any object ball 1-15 except 8-ball is a primary target.
    const nonEight = activeBalls.filter((b) => b.id !== 8);
    return nonEight.length > 0 ? nonEight.map((b) => b.id) : activeBalls.map((b) => b.id);
  }

  // If group is assigned: player must hit their own group of balls (solids or stripes)
  const ownBalls = activeBalls.filter((b) => b.type === assignedGroup);
  if (ownBalls.length > 0) {
    return ownBalls.map((b) => b.id);
  }

  // If all player's group balls are pocketed, the 8-ball becomes the legal target!
  const eightBall = activeBalls.find((b) => b.id === 8);
  return eightBall ? [8] : [];
}

/** Returns the lowest non-pocketed object ball ID (1..9+) for 9-Ball rules. */
export function getLowestBallId(balls: BidaBall[]): number | null {
  let lowest = Infinity;
  for (const b of balls) {
    if (!b.pocketed && b.id > 0 && b.id < lowest) {
      lowest = b.id;
    }
  }
  return Number.isFinite(lowest) ? lowest : null;
}

export const BALL_COLORS: Record<number, { color: string; type: BallType }> = {
  0: { color: '#f8fafc', type: 'cue' }, // Cue ball
  1: { color: '#facc15', type: 'solid' }, // 1 Yellow
  2: { color: '#2563eb', type: 'solid' }, // 2 Blue
  3: { color: '#dc2626', type: 'solid' }, // 3 Red
  4: { color: '#9333ea', type: 'solid' }, // 4 Purple
  5: { color: '#ea580c', type: 'solid' }, // 5 Orange
  6: { color: '#16a34a', type: 'solid' }, // 6 Green
  7: { color: '#9a3412', type: 'solid' }, // 7 Brown/Maroon
  8: { color: '#09090b', type: '8ball' }, // 8 Black
  9: { color: '#facc15', type: 'stripe' }, // 9 Yellow Stripe
  10: { color: '#2563eb', type: 'stripe' }, // 10 Blue Stripe
  11: { color: '#dc2626', type: 'stripe' }, // 11 Red Stripe
  12: { color: '#9333ea', type: 'stripe' }, // 12 Purple Stripe
  13: { color: '#ea580c', type: 'stripe' }, // 13 Orange Stripe
  14: { color: '#16a34a', type: 'stripe' }, // 14 Green Stripe
  15: { color: '#9a3412', type: 'stripe' }, // 15 Brown Stripe
};

/** Generates standard 6 pockets for pool tables. */
export function createStandardPockets(bounds: TableBounds = DEFAULT_TABLE_BOUNDS): Pocket[] {
  const cornerRadius = 18;
  const sideRadius = 15;
  const midX = (bounds.cushionLeft + bounds.cushionRight) / 2;

  return [
    { x: bounds.cushionLeft + 4, y: bounds.cushionTop + 4, radius: cornerRadius },
    { x: midX, y: bounds.cushionTop - 1, radius: sideRadius },
    { x: bounds.cushionRight - 4, y: bounds.cushionTop + 4, radius: cornerRadius },
    { x: bounds.cushionLeft + 4, y: bounds.cushionBottom - 4, radius: cornerRadius },
    { x: midX, y: bounds.cushionBottom + 1, radius: sideRadius },
    { x: bounds.cushionRight - 4, y: bounds.cushionBottom - 4, radius: cornerRadius },
  ];
}

/** Generates a standard triangular 8-ball rack. */
export function createStandard8BallRack(bounds: TableBounds = DEFAULT_TABLE_BOUNDS): BidaBall[] {
  const tableWidth = bounds.cushionRight - bounds.cushionLeft;
  const tableHeight = bounds.cushionBottom - bounds.cushionTop;
  const centerY = bounds.cushionTop + tableHeight / 2;

  // Cue ball at 25% of table (head string)
  const cueBall: BidaBall = {
    id: 0,
    number: 0,
    x: bounds.cushionLeft + tableWidth * 0.25,
    y: centerY,
    vx: 0,
    vy: 0,
    color: BALL_COLORS[0]!.color,
    type: 'cue',
    pocketed: false,
  };

  // 15 object balls in triangle
  // Row 0: 1 ball (Apex)
  // Row 1: 2 balls
  // Row 2: 3 balls (8-ball in center!)
  // Row 3: 4 balls
  // Row 4: 5 balls (Solid and stripe on opposite corners)
  const pattern = [[1], [9, 2], [3, 8, 10], [11, 4, 12, 13], [5, 6, 14, 7, 15]];

  const apexX = bounds.cushionLeft + tableWidth * 0.72;
  const dx = BALL_RADIUS * Math.sqrt(3) + 0.4;
  const dy = BALL_RADIUS * 2 + 0.4;

  const balls: BidaBall[] = [cueBall];

  pattern.forEach((row, rowIdx) => {
    const startY = centerY - ((row.length - 1) * dy) / 2;
    row.forEach((num, colIdx) => {
      const info = BALL_COLORS[num]!;
      balls.push({
        id: num,
        number: num,
        x: apexX + rowIdx * dx,
        y: startY + colIdx * dy,
        vx: 0,
        vy: 0,
        color: info.color,
        type: info.type,
        pocketed: false,
      });
    });
  });

  return balls;
}

/** Generates an authentic diamond 9-ball rack (1-ball at apex, 9-ball dead center). */
export function createStandard9BallRack(bounds: TableBounds = DEFAULT_TABLE_BOUNDS): BidaBall[] {
  const tableWidth = bounds.cushionRight - bounds.cushionLeft;
  const tableHeight = bounds.cushionBottom - bounds.cushionTop;
  const centerY = bounds.cushionTop + tableHeight / 2;

  const cueBall: BidaBall = {
    id: 0,
    number: 0,
    x: bounds.cushionLeft + tableWidth * 0.25,
    y: centerY,
    vx: 0,
    vy: 0,
    color: BALL_COLORS[0]!.color,
    type: 'cue',
    pocketed: false,
  };

  // Diamond 1-2-3-2-1 formation: 1 at apex, 9 in the center
  const pattern = [[1], [2, 3], [4, 9, 5], [6, 7], [8]];
  const apexX = bounds.cushionLeft + tableWidth * 0.7;
  const dx = BALL_RADIUS * Math.sqrt(3) + 0.4;
  const dy = BALL_RADIUS * 2 + 0.4;

  const balls: BidaBall[] = [cueBall];
  pattern.forEach((row, rowIdx) => {
    const startY = centerY - ((row.length - 1) * dy) / 2;
    row.forEach((num, colIdx) => {
      const info = BALL_COLORS[num]!;
      balls.push({
        id: num,
        number: num,
        x: apexX + rowIdx * dx,
        y: startY + colIdx * dy,
        vx: 0,
        vy: 0,
        color: info.color,
        type: info.type,
        pocketed: false,
      });
    });
  });

  return balls;
}

/** Generates Carom 3-cushion ball set (White cue, Yellow cue, Red target). */
export function createCaromRack(bounds: TableBounds = DEFAULT_TABLE_BOUNDS): BidaBall[] {
  const tableWidth = bounds.cushionRight - bounds.cushionLeft;
  const centerY = bounds.cushionTop + (bounds.cushionBottom - bounds.cushionTop) / 2;

  return [
    {
      id: 0,
      number: 0,
      x: bounds.cushionLeft + tableWidth * 0.25,
      y: centerY - 40,
      vx: 0,
      vy: 0,
      color: '#ffffff',
      type: 'cue',
      pocketed: false,
    },
    {
      id: 1,
      number: 1,
      x: bounds.cushionLeft + tableWidth * 0.25,
      y: centerY + 40,
      vx: 0,
      vy: 0,
      color: '#facc15',
      type: 'cue',
      pocketed: false,
    },
    {
      id: 2,
      number: 2,
      x: bounds.cushionLeft + tableWidth * 0.75,
      y: centerY,
      vx: 0,
      vy: 0,
      color: '#dc2626',
      type: 'solid',
      pocketed: false,
    },
  ];
}

/** Shared client & server validator for Ball-in-Hand (BIH) cue placement. */
export function validateCuePlacement(
  x: number,
  y: number,
  balls: BidaBall[],
  bounds: TableBounds = DEFAULT_TABLE_BOUNDS,
  kitchenOnly = false,
  cueBallId = 0,
): CuePlacementCheck {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return { valid: false, reason: 'Tọa độ đặt bi cái không hợp lệ!' };
  }
  const minX = bounds.cushionLeft + BALL_RADIUS;
  const maxX = bounds.cushionRight - BALL_RADIUS;
  const minY = bounds.cushionTop + BALL_RADIUS;
  const maxY = bounds.cushionBottom - BALL_RADIUS;

  if (x < minX || x > maxX || y < minY || y > maxY) {
    return { valid: false, reason: 'Bi cái phải được đặt bên trong thành băng!' };
  }
  if (kitchenOnly) {
    const kitchenMaxX = bounds.cushionLeft + (bounds.cushionRight - bounds.cushionLeft) * 0.27;
    if (x > kitchenMaxX) {
      return { valid: false, reason: 'Sau lỗi phá bi, phải đặt bi cái trong vùng bếp (phần đầu bàn)!' };
    }
  }
  const minSeparation = BALL_RADIUS * 2.15;
  for (const b of balls) {
    if (b.id === cueBallId || b.pocketed) continue;
    if (Math.hypot(b.x - x, b.y - y) < minSeparation) {
      return { valid: false, reason: 'Không thể đặt bi cái chồng lên bi khác!' };
    }
  }
  return { valid: true };
}

/** Resets cue ball to kitchen spot after scratch. */
export function resetCueBallInKitchen(bounds: TableBounds = DEFAULT_TABLE_BOUNDS, balls: BidaBall[]): void {
  const cue = balls.find((b) => b.id === 0);
  if (!cue) return;
  const tableWidth = bounds.cushionRight - bounds.cushionLeft;
  const centerY = bounds.cushionTop + (bounds.cushionBottom - bounds.cushionTop) / 2;

  cue.pocketed = false;
  cue.vx = 0;
  cue.vy = 0;
  if (cue.spinX) cue.spinX = 0;
  if (cue.spinY) cue.spinY = 0;
  cue.x = bounds.cushionLeft + tableWidth * 0.25;
  cue.y = centerY;

  // Make sure not colliding with another ball at kitchen
  while (
    balls.some((b) => b.id !== 0 && !b.pocketed && Math.hypot(b.x - cue.x, b.y - cue.y) < BALL_RADIUS * 2 + 2)
  ) {
    cue.y += BALL_RADIUS * 2;
    if (cue.y > bounds.cushionBottom - BALL_RADIUS * 2) {
      cue.y = bounds.cushionTop + BALL_RADIUS * 2;
      cue.x += BALL_RADIUS * 2;
    }
  }
}

/** Performs 1 physics tick: movement, spin/English, pockets, cushions, and ball-ball collisions. */
export function stepBilliardsPhysics(
  balls: BidaBall[],
  bounds: TableBounds = DEFAULT_TABLE_BOUNDS,
  pockets: Pocket[] = [],
): StepPhysicsResult {
  // Each substep travels at most half a radius, including two approaching balls.
  const speed = Math.max(0, ...balls.filter((b) => !b.pocketed).map((b) => Math.hypot(b.vx, b.vy)));
  const steps = Math.max(1, Math.ceil(speed / (BALL_RADIUS / 2)));
  const result: StepPhysicsResult = {
    anyMoving: false,
    ballCollisions: [],
    cushionCollisions: [],
    pocketedThisStep: [],
    pocketedDetails: [],
    contacts: [],
  };
  for (let i = 0; i < steps; i++) {
    const step = stepPhysics(balls, bounds, pockets, 1 / steps);
    result.ballCollisions.push(...step.ballCollisions);
    result.cushionCollisions.push(...step.cushionCollisions);
    result.pocketedThisStep.push(...step.pocketedThisStep);
    if (step.pocketedDetails && step.pocketedDetails.length > 0) {
      result.pocketedDetails!.push(...step.pocketedDetails);
    }
    result.contacts.push(...step.contacts);
    result.anyMoving = step.anyMoving;
  }
  return result;
}

function isSidePocketForBounds(pocket: Pocket, bounds: TableBounds): boolean {
  const midX = (bounds.cushionLeft + bounds.cushionRight) / 2;
  return (
    Math.abs(pocket.x - midX) < 20 &&
    (Math.abs(pocket.y - bounds.cushionTop) < 10 || Math.abs(pocket.y - bounds.cushionBottom) < 10)
  );
}

function stepPhysics(
  balls: BidaBall[],
  bounds: TableBounds = DEFAULT_TABLE_BOUNDS,
  pockets: Pocket[] = [],
  dt = 1,
): StepPhysicsResult {
  const contacts: StepPhysicsResult['contacts'] = [];
  const ballCollisions: [number, number][] = [];
  const cushionCollisions: number[] = [];
  const pocketedThisStep: number[] = [];
  const pocketedDetails: PocketedDetail[] = [];

  const activeBalls = balls.filter((b) => !b.pocketed);

  // 1. Move balls, apply spin/cloth resistance, check pockets and cushions
  for (const b of activeBalls) {
    if (b.vx === 0 && b.vy === 0) continue;

    // Subtle cloth swerve from side English on slow-to-medium shots
    const preSpeed = Math.hypot(b.vx, b.vy);
    const sxPre = clampSpin(b.spinX);
    if (sxPre !== 0 && preSpeed > 0.35 && preSpeed < 8) {
      const ux = b.vx / preSpeed;
      const uy = b.vy / preSpeed;
      // Right-hand perpendicular vector (-uy, ux)
      const swerve = 0.0028 * sxPre * dt;
      b.vx += -uy * swerve;
      b.vy += ux * swerve;
    }

    b.x += b.vx * dt;
    b.y += b.vy * dt;

    // Update visual rolling state
    if (preSpeed > 0.001) {
      b.rollAngle = ((b.rollAngle ?? 0) + (preSpeed * dt) / BALL_RADIUS) % (Math.PI * 2);
      b.rollAxisX = -b.vy / preSpeed;
      b.rollAxisY = b.vx / preSpeed;
    }

    // Check pockets (with fair side-pocket mouth entry check)
    for (let pIdx = 0; pIdx < pockets.length; pIdx++) {
      const p = pockets[pIdx]!;
      const dxp = p.x - b.x;
      const dyp = p.y - b.y;
      const dist = Math.hypot(dxp, dyp);
      if (dist < p.radius) {
        let captured = true;
        if (isSidePocketForBounds(p, bounds) && dist >= p.radius * 0.78 && preSpeed > 0.01) {
          const toPocketDot = (dxp * b.vx + dyp * b.vy) / ((dist || 1) * preSpeed);
          if (toPocketDot <= 0.18) {
            captured = false;
          }
        }
        if (captured) {
          b.pocketed = true;
          b.vx = 0;
          b.vy = 0;
          if (b.spinX) b.spinX = 0;
          if (b.spinY) b.spinY = 0;
          pocketedThisStep.push(b.id);
          pocketedDetails.push({ ballId: b.id, pocketIndex: pIdx });
          break;
        }
      }
    }

    if (b.pocketed) continue;

    // Cloth friction
    b.vx *= FRICTION ** dt;
    b.vy *= FRICTION ** dt;

    // Gradual spinY decay on cloth
    if (b.spinY) {
      b.spinY *= Math.pow(0.985, dt);
      if (Math.abs(b.spinY) < 0.002) b.spinY = 0;
    }

    // Natural low-speed rolling settle (strictly below speed = 0.75 so standard shots keep exact FRICTION curve)
    let curSpeed = Math.hypot(b.vx, b.vy);
    if (curSpeed > 0 && curSpeed < 0.75) {
      const nextSpeed = Math.max(0, curSpeed - 0.012 * dt);
      const scale = nextSpeed / curSpeed;
      b.vx *= scale;
      b.vy *= scale;
      curSpeed = nextSpeed;
    }

    if (curSpeed < STOP_VELOCITY) {
      b.vx = 0;
      b.vy = 0;
      if (b.spinX) b.spinX = 0;
      if (b.spinY) b.spinY = 0;
    }

    // Cushion bounces (exact zero-spin formula preserved when spinX === 0)
    if (b.x - BALL_RADIUS < bounds.cushionLeft) {
      const impactSpeed = Math.abs(b.vx);
      b.x = bounds.cushionLeft + BALL_RADIUS;
      b.vx = -b.vx * CUSHION_RESTITUTION;
      const sx = clampSpin(b.spinX);
      if (sx !== 0) {
        b.vy -= sx * impactSpeed * 0.28;
        b.spinX = sx * 0.62;
      }
      cushionCollisions.push(b.id);
      contacts.push({ type: 'cushion', id: b.id });
    } else if (b.x + BALL_RADIUS > bounds.cushionRight) {
      const impactSpeed = Math.abs(b.vx);
      b.x = bounds.cushionRight - BALL_RADIUS;
      b.vx = -b.vx * CUSHION_RESTITUTION;
      const sx = clampSpin(b.spinX);
      if (sx !== 0) {
        b.vy += sx * impactSpeed * 0.28;
        b.spinX = sx * 0.62;
      }
      cushionCollisions.push(b.id);
      contacts.push({ type: 'cushion', id: b.id });
    }

    if (b.y - BALL_RADIUS < bounds.cushionTop) {
      const impactSpeed = Math.abs(b.vy);
      b.y = bounds.cushionTop + BALL_RADIUS;
      b.vy = -b.vy * CUSHION_RESTITUTION;
      const sx = clampSpin(b.spinX);
      if (sx !== 0) {
        b.vx += sx * impactSpeed * 0.28;
        b.spinX = sx * 0.62;
      }
      cushionCollisions.push(b.id);
      contacts.push({ type: 'cushion', id: b.id });
    } else if (b.y + BALL_RADIUS > bounds.cushionBottom) {
      const impactSpeed = Math.abs(b.vy);
      b.y = bounds.cushionBottom - BALL_RADIUS;
      b.vy = -b.vy * CUSHION_RESTITUTION;
      const sx = clampSpin(b.spinX);
      if (sx !== 0) {
        b.vx -= sx * impactSpeed * 0.28;
        b.spinX = sx * 0.62;
      }
      cushionCollisions.push(b.id);
      contacts.push({ type: 'cushion', id: b.id });
    }
  }

  // 2. Ball-ball elastic collisions + Follow (topspin) / Draw (backspin) impulse
  const remaining = balls.filter((b) => !b.pocketed);
  let separatedAny = false;
  for (let i = 0; i < remaining.length; i++) {
    const b1 = remaining[i];
    if (!b1) continue;
    for (let j = i + 1; j < remaining.length; j++) {
      const b2 = remaining[j];
      if (!b2) continue;

      const dx = b2.x - b1.x;
      const dy = b2.y - b1.y;
      const dist = Math.hypot(dx, dy);
      const minDist = BALL_RADIUS * 2;

      if (dist < minDist && dist > 0.0001) {
        separatedAny = true;
        // Positional separation
        const overlap = (minDist - dist) * 0.5;
        const nx = dx / dist;
        const ny = dy / dist;

        b1.x -= nx * overlap;
        b1.y -= ny * overlap;
        b2.x += nx * overlap;
        b2.y += ny * overlap;

        // Pre-collision velocity & travel directions (needed for topspin/backspin)
        const v1x = b1.vx;
        const v1y = b1.vy;
        const v2x = b2.vx;
        const v2y = b2.vy;

        // Velocity along collision normal
        const kx = v1x - v2x;
        const ky = v1y - v2y;
        const p = (2 * (nx * kx + ny * ky)) / (BALL_MASS + BALL_MASS);

        if (p > 0) {
          const impulse = p * RESTITUTION;
          b1.vx -= impulse * BALL_MASS * nx;
          b1.vy -= impulse * BALL_MASS * ny;
          b2.vx += impulse * BALL_MASS * nx;
          b2.vy += impulse * BALL_MASS * ny;

          // Follow (topspin) / Draw (backspin) impulse along original pre-collision travel direction
          const sy1 = clampSpin(b1.spinY);
          if (sy1 !== 0) {
            const s1 = Math.hypot(v1x, v1y);
            if (s1 > 0.01) {
              const followScale = sy1 * p * 0.42;
              b1.vx += (v1x / s1) * followScale;
              b1.vy += (v1y / s1) * followScale;
              b1.spinY = sy1 * 0.25;
            }
          }
          const sy2 = clampSpin(b2.spinY);
          if (sy2 !== 0) {
            const s2 = Math.hypot(v2x, v2y);
            if (s2 > 0.01) {
              const followScale = sy2 * p * 0.42;
              b2.vx += (v2x / s2) * followScale;
              b2.vy += (v2y / s2) * followScale;
              b2.spinY = sy2 * 0.25;
            }
          }

          ballCollisions.push([b1.id, b2.id]);
          contacts.push({ type: 'ball', ids: [b1.id, b2.id] });
        }
      }
    }
  }

  // 3. Post-separation cushion clamp so high-energy break clusters never pop outside rails
  if (separatedAny) {
    const minX = bounds.cushionLeft + BALL_RADIUS;
    const maxX = bounds.cushionRight - BALL_RADIUS;
    const minY = bounds.cushionTop + BALL_RADIUS;
    const maxY = bounds.cushionBottom - BALL_RADIUS;
    for (const b of remaining) {
      if (b.x < minX) b.x = minX;
      else if (b.x > maxX) b.x = maxX;
      if (b.y < minY) b.y = minY;
      else if (b.y > maxY) b.y = maxY;
    }
  }

  const anyMoving = balls.some((b) => !b.pocketed && (b.vx !== 0 || b.vy !== 0));

  return {
    contacts,
    anyMoving,
    ballCollisions,
    cushionCollisions,
    pocketedThisStep,
    pocketedDetails,
  };
}

/** Server and local practice share the same ordered shot observations (supports dual Carom cues). */
export function createBidaShotTracker(shooterCueId = 0): BidaShotTracker {
  return {
    shooterCueId,
    firstHit: undefined,
    cushions: 0,
    targets: new Set<number>(),
    caromPoint: false,
    anyCushionAfterContact: false,
  };
}

export function trackBidaShot(tracker: BidaShotTracker, step: StepPhysicsResult) {
  const cueId = tracker.shooterCueId;
  const caromTargets = [0, 1, 2].filter((id) => id !== cueId);

  for (const contact of step.contacts) {
    if (contact.type === 'cushion') {
      if (contact.id === cueId) tracker.cushions++;
      if (tracker.firstHit !== undefined) tracker.anyCushionAfterContact = true;
    } else if (contact.ids.includes(cueId)) {
      const target = contact.ids[0] === cueId ? contact.ids[1] : contact.ids[0];
      tracker.firstHit ??= target;
      if (!tracker.targets.has(target)) {
        tracker.targets.add(target);
        if (caromTargets.every((id) => tracker.targets.has(id)) && tracker.cushions >= 3) {
          tracker.caromPoint = true;
        }
      }
    }
  }
}

type CushionWall = 'left' | 'right' | 'top' | 'bottom';

function raycastToCushion(
  startX: number,
  startY: number,
  dirX: number,
  dirY: number,
  bounds: TableBounds,
): { x: number; y: number; dist: number; wall: CushionWall } {
  let bestDist = Infinity;
  let wall: CushionWall = 'right';
  const minX = bounds.cushionLeft + BALL_RADIUS;
  const maxX = bounds.cushionRight - BALL_RADIUS;
  const minY = bounds.cushionTop + BALL_RADIUS;
  const maxY = bounds.cushionBottom - BALL_RADIUS;

  if (dirX > 1e-6) {
    const d = (maxX - startX) / dirX;
    if (d > 1e-4 && d < bestDist) {
      bestDist = d;
      wall = 'right';
    }
  } else if (dirX < -1e-6) {
    const d = (minX - startX) / dirX;
    if (d > 1e-4 && d < bestDist) {
      bestDist = d;
      wall = 'left';
    }
  }
  if (dirY > 1e-6) {
    const d = (maxY - startY) / dirY;
    if (d > 1e-4 && d < bestDist) {
      bestDist = d;
      wall = 'bottom';
    }
  } else if (dirY < -1e-6) {
    const d = (minY - startY) / dirY;
    if (d > 1e-4 && d < bestDist) {
      bestDist = d;
      wall = 'top';
    }
  }

  const travel = Number.isFinite(bestDist) ? Math.min(bestDist, 1200) : 1000;
  return {
    x: startX + dirX * travel,
    y: startY + dirY * travel,
    dist: travel,
    wall,
  };
}

function reflectRayWithEnglish(
  dirX: number,
  dirY: number,
  wall: CushionWall,
  spinX: number,
): { x: number; y: number; nextSpinX: number } {
  let vx = dirX;
  let vy = dirY;
  if (wall === 'left') {
    const impact = Math.abs(vx);
    vx = -vx * CUSHION_RESTITUTION;
    vy -= spinX * impact * 0.28;
  } else if (wall === 'right') {
    const impact = Math.abs(vx);
    vx = -vx * CUSHION_RESTITUTION;
    vy += spinX * impact * 0.28;
  } else if (wall === 'top') {
    const impact = Math.abs(vy);
    vy = -vy * CUSHION_RESTITUTION;
    vx += spinX * impact * 0.28;
  } else {
    const impact = Math.abs(vy);
    vy = -vy * CUSHION_RESTITUTION;
    vx -= spinX * impact * 0.28;
  }
  const mag = Math.hypot(vx, vy) || 1;
  return { x: vx / mag, y: vy / mag, nextSpinX: spinX * 0.62 };
}

function buildBankPreview(
  startX: number,
  startY: number,
  dirX: number,
  dirY: number,
  bounds: TableBounds,
  spinX: number,
): AimBankPreview {
  const hit1 = raycastToCushion(startX, startY, dirX, dirY, bounds);
  const refl1 = reflectRayWithEnglish(dirX, dirY, hit1.wall, spinX);
  const hit2 = raycastToCushion(hit1.x, hit1.y, refl1.x, refl1.y, bounds);
  const refl2 = reflectRayWithEnglish(refl1.x, refl1.y, hit2.wall, refl1.nextSpinX);
  const hit3 = raycastToCushion(hit2.x, hit2.y, refl2.x, refl2.y, bounds);

  return {
    hitX: hit1.x,
    hitY: hit1.y,
    reflectEndX: hit2.x,
    reflectEndY: hit2.y,
    secondHitX: hit3.x,
    secondHitY: hit3.y,
  };
}

/** Calculates raycast aim trajectory, spin deflection, target ray, and multi-cushion bank preview. */
export function calculateAimPrediction(
  cueBall: BidaBall,
  balls: BidaBall[],
  aimAngle: number,
  bounds: TableBounds = DEFAULT_TABLE_BOUNDS,
  legalTargetIds?: number[],
  spin: AimSpinInput = {},
): AimPrediction {
  const dirX = Math.cos(aimAngle);
  const dirY = Math.sin(aimAngle);
  const spinX = clampSpin(spin.spinX);
  const spinY = clampSpin(spin.spinY);

  let closestDist = Infinity;
  let hitBall: BidaBall | null = null;
  const collisionRadius = BALL_RADIUS * 2;

  for (const b of balls) {
    if (b.id === cueBall.id || b.pocketed) continue;

    // Vector from cue to object ball
    const vx = b.x - cueBall.x;
    const vy = b.y - cueBall.y;

    // Projection along aim line
    const t = vx * dirX + vy * dirY;
    if (t <= 0) continue; // Behind cue ball

    // Perpendicular distance squared
    const perpSq = vx * vx + vy * vy - t * t;
    if (perpSq <= collisionRadius * collisionRadius) {
      const dt = Math.sqrt(Math.max(0, collisionRadius * collisionRadius - perpSq));
      const dist = t - dt;
      if (dist > 0 && dist < closestDist) {
        closestDist = dist;
        hitBall = b;
      }
    }
  }

  // Cushion boundary intersection
  const cushionHit = raycastToCushion(cueBall.x, cueBall.y, dirX, dirY, bounds);
  const cushionDist = cushionHit.dist;

  if (hitBall && closestDist < cushionDist) {
    const colX = cueBall.x + dirX * closestDist;
    const colY = cueBall.y + dirY * closestDist;

    // Direction hit ball will take
    const targetDx = hitBall.x - colX;
    const targetDy = hitBall.y - colY;
    const targetDist = Math.hypot(targetDx, targetDy) || 1;
    const targetDirX = targetDx / targetDist;
    const targetDirY = targetDy / targetDist;
    const isLegalHit = legalTargetIds ? legalTargetIds.includes(hitBall.id) : true;

    // Compute exact post-collision cue deflection blended with spinY (follow/draw)
    const closingNormal = Math.max(0, dirX * targetDirX + dirY * targetDirY);
    let defVx = dirX - closingNormal * RESTITUTION * targetDirX;
    let defVy = dirY - closingNormal * RESTITUTION * targetDirY;
    if (spinY !== 0) {
      const followScale = spinY * closingNormal * 0.42;
      defVx += dirX * followScale;
      defVy += dirY * followScale;
    }
    const defMag = Math.hypot(defVx, defVy);
    const cueDeflectionDir =
      defMag > 0.01
        ? {
            x: defVx / defMag,
            y: defVy / defMag,
            length: Math.min(140, defMag * 120),
          }
        : { x: dirX, y: dirY, length: 0 };

    // Raycast object ball cleanly to first pocket or cushion rail
    const railEnd = raycastToCushion(hitBall.x, hitBall.y, targetDirX, targetDirY, bounds);
    let targetRayEnd = { x: railEnd.x, y: railEnd.y };
    if (balls.length > 3) {
      // Pool mode: snap cleanly to pocket center if object ball line enters a pocket mouth before rail
      const pockets = createStandardPockets(bounds);
      let bestPocketDist = railEnd.dist + BALL_RADIUS;
      for (const p of pockets) {
        const px = p.x - hitBall.x;
        const py = p.y - hitBall.y;
        const proj = px * targetDirX + py * targetDirY;
        if (proj <= 0 || proj > bestPocketDist) continue;
        const perp = Math.abs(px * targetDirY - py * targetDirX);
        if (perp < p.radius * 0.92) {
          bestPocketDist = proj;
          targetRayEnd = { x: p.x, y: p.y };
        }
      }
    }

    // Cushion reflection preview along cue deflection path (especially helpful in Carom 3-Băng!)
    const bankPreview =
      cueDeflectionDir.length >= 12
        ? buildBankPreview(colX, colY, cueDeflectionDir.x, cueDeflectionDir.y, bounds, spinX)
        : undefined;

    return {
      cueBallCollisionPoint: { x: colX, y: colY },
      hitBallId: hitBall.id,
      targetBallDirection: { x: targetDirX, y: targetDirY },
      isLegalHit,
      cueDeflectionDir,
      targetRayEnd,
      ...(bankPreview ? { bankPreview } : {}),
    };
  }

  const bankPreview = buildBankPreview(cueBall.x, cueBall.y, dirX, dirY, bounds, spinX);
  return {
    cueBallCollisionPoint: {
      x: cushionHit.x,
      y: cushionHit.y,
    },
    bankPreview,
  };
}

function isSegmentClear(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  balls: BidaBall[],
  ignoreIds: number[],
  clearanceRadius: number,
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-4) return true;
  const clearSq = clearanceRadius * clearanceRadius;

  for (const b of balls) {
    if (b.pocketed || ignoreIds.includes(b.id)) continue;
    const t = Math.max(0, Math.min(1, ((b.x - x1) * dx + (b.y - y1) * dy) / lenSq));
    if (t <= 0.001 || t >= 0.999) continue;
    const px = x1 + dx * t;
    const py = y1 + dy * t;
    const distSq = (b.x - px) * (b.x - px) + (b.y - py) * (b.y - py);
    if (distSq < clearSq) return false;
  }
  return true;
}

function willCueDeflectIntoPocket(
  ghostX: number,
  ghostY: number,
  defX: number,
  defY: number,
  pockets: Pocket[],
): boolean {
  for (const p of pockets) {
    const vx = p.x - ghostX;
    const vy = p.y - ghostY;
    const proj = vx * defX + vy * defY;
    if (proj <= 0 || proj > 240) continue;
    const perp = Math.abs(vx * defY - vy * defX);
    if (perp < p.radius * 0.95) return true;
  }
  return false;
}

function getDifficultyJitter(difficulty: BidaAiDifficulty): number {
  if (difficulty === 'amateur') return 0.055;
  if (difficulty === 'pro') return 0.018;
  return 0.005;
}

function solveCaromAiShot(
  cue: BidaBall,
  balls: BidaBall[],
  bounds: TableBounds,
  difficulty: BidaAiDifficulty,
  rng: () => number,
): ProBidaAiShotResult {
  const targets = balls.filter((b) => !b.pocketed && b.id !== cue.id);
  if (targets.length < 2) {
    return {
      angle: 0,
      power: 55,
      spinX: 0,
      spinY: 0,
      confidence: 0.2,
      shotType: 'carom',
    };
  }

  interface CaromCandidate {
    angle: number;
    power: number;
    spinX: number;
    spinY: number;
    targetBallId: number;
  }

  const candidates: CaromCandidate[] = [];
  const centerX = (bounds.cushionLeft + bounds.cushionRight) / 2;
  const centerY = (bounds.cushionTop + bounds.cushionBottom) / 2;

  // 1. Direct target hits with varying cut offsets and running English
  for (let tIdx = 0; tIdx < targets.length; tIdx++) {
    const first = targets[tIdx]!;
    const dx = first.x - cue.x;
    const dy = first.y - cue.y;
    const baseDist = Math.hypot(dx, dy) || 1;
    const baseAngle = Math.atan2(dy, dx);
    const maxOffsetAngle = Math.atan2(BALL_RADIUS * 1.65, baseDist);

    for (const frac of [-0.68, -0.42, -0.2, 0.2, 0.42, 0.68]) {
      const angle = baseAngle + frac * maxOffsetAngle;
      // Choose natural running English matching the cut deflection side
      const runningSpin = frac > 0 ? -0.75 : 0.75;
      candidates.push({
        angle,
        power: 76,
        spinX: runningSpin,
        spinY: 0.2,
        targetBallId: first.id,
      });
      candidates.push({
        angle,
        power: 90,
        spinX: runningSpin * 0.6,
        spinY: -0.15,
        targetBallId: first.id,
      });
    }
  }

  // 2. 1-cushion bank shots off each rail toward the first target
  const minX = bounds.cushionLeft + BALL_RADIUS;
  const maxX = bounds.cushionRight - BALL_RADIUS;
  const minY = bounds.cushionTop + BALL_RADIUS;
  const maxY = bounds.cushionBottom - BALL_RADIUS;

  for (const first of targets) {
    const mirrors = [
      { mx: 2 * minX - first.x, my: first.y, spin: first.y > centerY ? -0.6 : 0.6 },
      { mx: 2 * maxX - first.x, my: first.y, spin: first.y > centerY ? 0.6 : -0.6 },
      { mx: first.x, my: 2 * minY - first.y, spin: first.x > centerX ? 0.6 : -0.6 },
      { mx: first.x, my: 2 * maxY - first.y, spin: first.x > centerX ? -0.6 : 0.6 },
    ];
    for (const m of mirrors) {
      candidates.push({
        angle: Math.atan2(m.my - cue.y, m.mx - cue.x),
        power: 84,
        spinX: m.spin,
        spinY: 0.15,
        targetBallId: first.id,
      });
    }
  }

  let bestScore = -Infinity;
  let bestShot: CaromCandidate = candidates[0]!;
  let foundExactCarom = false;

  for (const cand of candidates) {
    const simBalls: BidaBall[] = balls.map((b) => ({
      ...b,
      vx: 0,
      vy: 0,
      spinX: 0,
      spinY: 0,
    }));
    const simCue = simBalls.find((b) => b.id === cue.id)!;
    const force = 4 + (cand.power / 100) * 32;
    simCue.vx = Math.cos(cand.angle) * force;
    simCue.vy = Math.sin(cand.angle) * force;
    simCue.spinX = cand.spinX;
    simCue.spinY = cand.spinY;

    const tracker = createBidaShotTracker(cue.id);
    let minSecondDistAfter3Cushions = Infinity;
    let minSecondDistAny = Infinity;

    for (let tick = 0; tick < 260; tick++) {
      const step = stepBilliardsPhysics(simBalls, bounds, []);
      trackBidaShot(tracker, step);

      if (tracker.caromPoint) {
        break;
      }

      if (tracker.firstHit !== undefined) {
        const secondBall = simBalls.find((b) => b.id !== cue.id && b.id !== tracker.firstHit);
        if (secondBall) {
          const d = Math.hypot(simCue.x - secondBall.x, simCue.y - secondBall.y);
          if (d < minSecondDistAny) minSecondDistAny = d;
          if (tracker.cushions >= 3 && d < minSecondDistAfter3Cushions) {
            minSecondDistAfter3Cushions = d;
          }
        }
      }

      if (!step.anyMoving) break;
    }

    let score = 0;
    if (tracker.caromPoint) {
      score = 1000 + Math.min(tracker.cushions, 5) * 10;
      foundExactCarom = true;
    } else {
      if (tracker.firstHit !== undefined) score += 120;
      score += Math.min(tracker.cushions, 4) * 38;
      if (tracker.targets.size >= 2) score += 55;
      if (Number.isFinite(minSecondDistAfter3Cushions)) {
        score += 240 / (1 + minSecondDistAfter3Cushions / 28);
      } else if (Number.isFinite(minSecondDistAny)) {
        score += 60 / (1 + minSecondDistAny / 40);
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestShot = cand;
    }

    // Early exit once an exact 3-cushion carom shot is discovered
    if (foundExactCarom && score >= 1030) break;
  }

  const jitter = (rng() * 2 - 1) * getDifficultyJitter(difficulty);
  return {
    angle: bestShot.angle + jitter,
    power: bestShot.power,
    spinX: clampSpin(bestShot.spinX),
    spinY: clampSpin(bestShot.spinY),
    targetBallId: bestShot.targetBallId,
    confidence: foundExactCarom ? 0.95 : Math.min(0.82, Math.max(0.25, bestScore / 500)),
    shotType: 'carom',
  };
}

/** Pro Billiards AI solver supporting WPA 8-Ball, 9-Ball, and International Carom 3-Băng. */
export function computeProBidaAiShot(input: ProBidaAiShotInput): ProBidaAiShotResult {
  const bounds = input.bounds ?? DEFAULT_TABLE_BOUNDS;
  const difficulty = input.difficulty ?? 'pro';
  const rng = input.random ?? Math.random;
  const shooterCueId = input.shooterCueId ?? 0;
  const cue = input.balls.find((b) => b.id === shooterCueId && !b.pocketed);

  if (!cue) {
    return {
      angle: 0,
      power: 45,
      spinX: 0,
      spinY: 0,
      confidence: 0,
      shotType: 'safety',
    };
  }

  if (input.mode === 'carom') {
    return solveCaromAiShot(cue, input.balls, bounds, difficulty, rng);
  }

  const pockets = input.pockets ?? createStandardPockets(bounds);
  const legalIds =
    input.mode === '9ball'
      ? (() => {
          const lowest = getLowestBallId(input.balls);
          return lowest !== null ? [lowest] : [];
        })()
      : getLegalTargetsForGroup(input.balls, input.aiGroup ?? null);

  const legalBalls = input.balls.filter((b) => !b.pocketed && legalIds.includes(b.id));
  if (legalBalls.length === 0) {
    return {
      angle: 0,
      power: 40,
      spinX: 0,
      spinY: 0,
      confidence: 0,
      shotType: 'safety',
    };
  }

  const eightIsForbidden = input.mode === '8ball' && !legalIds.includes(8);
  const eightBall = eightIsForbidden ? input.balls.find((b) => b.id === 8 && !b.pocketed) : undefined;

  let bestPotScore = -Infinity;
  let bestPot: ProBidaAiShotResult | null = null;

  for (const tb of legalBalls) {
    for (let pIdx = 0; pIdx < pockets.length; pIdx++) {
      const pocket = pockets[pIdx]!;
      const toPx = pocket.x - tb.x;
      const toPy = pocket.y - tb.y;
      const distToPocket = Math.hypot(toPx, toPy);
      if (distToPocket < 1) continue;

      const uPx = toPx / distToPocket;
      const uPy = toPy / distToPocket;

      // Side pockets require a clean entry angle, not razor-thin rail grazes
      if (isSidePocketForBounds(pocket, bounds) && Math.abs(uPy) < 0.4) continue;

      const ghostX = tb.x - uPx * (BALL_RADIUS * 2);
      const ghostY = tb.y - uPy * (BALL_RADIUS * 2);

      // Ghost ball must be physically reachable inside the table cushions
      if (
        ghostX < bounds.cushionLeft + BALL_RADIUS * 0.75 ||
        ghostX > bounds.cushionRight - BALL_RADIUS * 0.75 ||
        ghostY < bounds.cushionTop + BALL_RADIUS * 0.75 ||
        ghostY > bounds.cushionBottom - BALL_RADIUS * 0.75
      ) {
        continue;
      }

      const toGx = ghostX - cue.x;
      const toGy = ghostY - cue.y;
      const distCueToGhost = Math.hypot(toGx, toGy);
      if (distCueToGhost < 1) continue;

      const uAx = toGx / distCueToGhost;
      const uAy = toGy / distCueToGhost;
      const dot = uAx * uPx + uAy * uPy;

      // Reject unrealistic cuts (> ~77 deg)
      if (dot <= 0.22) continue;

      // Verify BOTH cue->ghost AND target->pocket lanes are completely unobstructed
      if (!isSegmentClear(tb.x, tb.y, pocket.x, pocket.y, input.balls, [cue.id, tb.id], BALL_RADIUS * 1.98)) {
        continue;
      }
      if (!isSegmentClear(cue.x, cue.y, ghostX, ghostY, input.balls, [cue.id, tb.id], BALL_RADIUS * 1.98)) {
        continue;
      }

      const aimAngle = Math.atan2(uAy, uAx);
      const pred = calculateAimPrediction(cue, input.balls, aimAngle, bounds, legalIds);
      if (pred.hitBallId !== tb.id) continue;

      // Avoid accidentally knocking the illegal 8-ball toward a pocket
      if (eightBall) {
        const eightDistToObjLine =
          Math.abs((eightBall.x - tb.x) * uPy - (eightBall.y - tb.y) * uPx) < BALL_RADIUS * 2.4;
        const eightForward = (eightBall.x - tb.x) * uPx + (eightBall.y - tb.y) * uPy > 0;
        if (eightDistToObjLine && eightForward) continue;
      }

      // Pick best spinY (avoid scratch into pocket, apply realistic follow/draw)
      const spinCandidates = dot > 0.85 ? [-0.35, 0, 0.3] : [0, 0.28, -0.25];
      let chosenSpinY = 0;
      let scratchPenalty = 0;
      for (const candidateSpinY of spinCandidates) {
        const spinPred = calculateAimPrediction(cue, input.balls, aimAngle, bounds, legalIds, {
          spinY: candidateSpinY,
        });
        const def = spinPred.cueDeflectionDir;
        const risksScratch =
          def && def.length > 10 ? willCueDeflectIntoPocket(ghostX, ghostY, def.x, def.y, pockets) : false;
        if (!risksScratch) {
          chosenSpinY = candidateSpinY;
          scratchPenalty = 0;
          break;
        }
        chosenSpinY = candidateSpinY;
        scratchPenalty = -48;
      }

      const score =
        dot * 60 -
        (distCueToGhost + distToPocket * 1.15) * 0.045 +
        (isSidePocketForBounds(pocket, bounds) ? -4 : 3) +
        scratchPenalty;

      if (score > bestPotScore) {
        bestPotScore = score;
        const power = Math.min(
          84,
          Math.max(26, 25 + (distCueToGhost + distToPocket) * 0.068 + (1 - dot) * 18),
        );
        bestPot = {
          angle: aimAngle,
          power,
          spinX: 0,
          spinY: chosenSpinY,
          calledPocket: pIdx,
          targetBallId: tb.id,
          confidence: Math.min(0.98, Math.max(0.25, (score + 15) / 72)),
          shotType: 'pot',
        };
      }
    }
  }

  const jitter = (rng() * 2 - 1) * getDifficultyJitter(difficulty);
  if (bestPot) {
    return {
      ...bestPot,
      angle: bestPot.angle + jitter,
    };
  }

  // Fallback 1: Safe direct tap onto a clear legal ball (never hitting an illegal ball first)
  let bestSafeDist = Infinity;
  let bestSafe: ProBidaAiShotResult | null = null;
  for (const tb of legalBalls) {
    const angle = Math.atan2(tb.y - cue.y, tb.x - cue.x);
    const pred = calculateAimPrediction(cue, input.balls, angle, bounds, legalIds);
    if (pred.hitBallId === tb.id) {
      const dist = Math.hypot(tb.x - cue.x, tb.y - cue.y);
      if (dist < bestSafeDist) {
        bestSafeDist = dist;
        bestSafe = {
          angle,
          power: Math.min(58, Math.max(32, 28 + dist * 0.05)),
          spinX: 0,
          spinY: 0,
          targetBallId: tb.id,
          confidence: 0.45,
          shotType: 'safety',
        };
      }
    }
  }
  if (bestSafe) {
    return {
      ...bestSafe,
      angle: bestSafe.angle + jitter,
    };
  }

  // Fallback 2: Smart 1-cushion kick shot when completely snookered
  const minX = bounds.cushionLeft + BALL_RADIUS;
  const maxX = bounds.cushionRight - BALL_RADIUS;
  const minY = bounds.cushionTop + BALL_RADIUS;
  const maxY = bounds.cushionBottom - BALL_RADIUS;
  for (const tb of legalBalls) {
    const mirrors = [
      { mx: 2 * minX - tb.x, my: tb.y },
      { mx: 2 * maxX - tb.x, my: tb.y },
      { mx: tb.x, my: 2 * minY - tb.y },
      { mx: tb.x, my: 2 * maxY - tb.y },
    ];
    for (const m of mirrors) {
      const kickAngle = Math.atan2(m.my - cue.y, m.mx - cue.x);
      const pred = calculateAimPrediction(cue, input.balls, kickAngle, bounds, legalIds);
      // Ensure we hit the cushion first without clipping an illegal ball
      if (pred.hitBallId === undefined) {
        return {
          angle: kickAngle + jitter,
          power: 62,
          spinX: 0,
          spinY: 0,
          targetBallId: tb.id,
          confidence: 0.35,
          shotType: 'kick',
        };
      }
    }
  }

  // Ultimate fallback: aim straight at nearest legal ball
  const nearest = legalBalls.reduce((a, b) =>
    Math.hypot(a.x - cue.x, a.y - cue.y) <= Math.hypot(b.x - cue.x, b.y - cue.y) ? a : b,
  );
  return {
    angle: Math.atan2(nearest.y - cue.y, nearest.x - cue.x) + jitter,
    power: 48,
    spinX: 0,
    spinY: 0,
    targetBallId: nearest.id,
    confidence: 0.2,
    shotType: 'safety',
  };
}
