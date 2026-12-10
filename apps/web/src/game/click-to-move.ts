import { isWalkable, PLAYER_RADIUS, PLAYER_SPEED, type MoveInput, type Rect } from '@cozy/game-data';

export interface Point {
  x: number;
  y: number;
}

export interface ClickMoveWorld {
  width: number;
  height: number;
  blockers: Rect[];
  speed?: number;
}

export type SetTargetResult =
  | { status: 'moving'; target: Point; rawTarget: Point; adjusted: boolean; waypoints: Point[] }
  | { status: 'arrived'; target: Point; rawTarget: Point; adjusted: boolean }
  | { status: 'blocked'; rawTarget: Point };

export interface StepResult {
  status: 'idle' | 'moving' | 'arrived' | 'cancelled';
  input: MoveInput;
  target: Point | null;
}

const CELL_SIZE = 16;
const MAX_ASTAR_EXPANSIONS = 3500;
const SQRT2 = Math.SQRT2;
const DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, SQRT2],
  [1, -1, SQRT2],
  [-1, 1, SQRT2],
  [-1, -1, SQRT2],
];

const SECTOR_INPUTS: readonly MoveInput[] = [
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
  { x: -1, y: 1 },
  { x: -1, y: 0 },
  { x: -1, y: -1 },
  { x: 0, y: -1 },
  { x: 1, y: -1 },
];

/** Quantizes a delta vector `(dx, dy)` into one of 8 discrete `MoveInput` directions (or `{0, 0}` inside deadzone). */
export function directionFromDelta(dx: number, dy: number, deadzone = 16): MoveInput {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return { x: 0, y: 0 };
  if (Math.hypot(dx, dy) < deadzone) return { x: 0, y: 0 };
  const sector = ((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8;
  const dir = SECTOR_INPUTS[sector]!;
  return { x: dir.x, y: dir.y };
}

/**
 * Quantizes a continuous analog thumbstick vector `(dx, dy)` in `[-1..1]` into the server's
 * 8 discrete `MoveInput` directions (`-1 | 0 | 1`) with angular hysteresis around sector
 * boundaries. Prevents sub-pixel thumb tremor from spamming direction-change packets and
 * keeps client prediction bit-for-bit aligned with server `clampInput`.
 */
export function directionFromAnalogStick(
  dx: number,
  dy: number,
  prevInput: MoveInput,
  deadzone = 0.14,
  hysteresisRad = (6 * Math.PI) / 180,
): MoveInput {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return { x: 0, y: 0 };
  const wasMoving = prevInput.x !== 0 || prevInput.y !== 0;
  const effectiveDeadzone = wasMoving ? deadzone * 0.65 : deadzone;
  const mag = Math.hypot(dx, dy);
  if (mag < effectiveDeadzone) return { x: 0, y: 0 };

  const angle = Math.atan2(dy, dx);
  const prevIdx =
    prevInput.x !== 0 || prevInput.y !== 0
      ? SECTOR_INPUTS.findIndex((s) => s.x === prevInput.x && s.y === prevInput.y)
      : -1;

  if (prevIdx >= 0) {
    const prevCenter = prevIdx * (Math.PI / 4);
    let diff = angle - prevCenter;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) <= Math.PI / 8 + hysteresisRad) {
      const held = SECTOR_INPUTS[prevIdx]!;
      return { x: held.x, y: held.y };
    }
  }

  const sector = ((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8;
  const dir = SECTOR_INPUTS[sector]!;
  return { x: dir.x, y: dir.y };
}

/** Clamps a point to the valid player feet bounds used by `stepMovement`. */
export function clampToWorld(p: Point, world: Pick<ClickMoveWorld, 'width' | 'height'>): Point {
  const minX = PLAYER_RADIUS;
  const maxX = Math.max(PLAYER_RADIUS, world.width - PLAYER_RADIUS);
  const minY = 12;
  const maxY = Math.max(12, world.height - 4);
  return {
    x: Math.max(minX, Math.min(maxX, Number.isFinite(p.x) ? p.x : minX)),
    y: Math.max(minY, Math.min(maxY, Number.isFinite(p.y) ? p.y : minY)),
  };
}

/** Returns true if `(x, y)` is inside world bounds and free of blockers. */
export function isPointWalkable(x: number, y: number, world: ClickMoveWorld): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (x < PLAYER_RADIUS || x > world.width - PLAYER_RADIUS) return false;
  if (y < 12 || y > world.height - 4) return false;
  return isWalkable(x, y, world.blockers);
}

/**
 * Resolves a clicked target to the nearest walkable point within `maxRadius` px.
 * Returns `null` if the click is deep inside an obstacle or outside walkable reach.
 */
export function findNearestWalkable(
  raw: Point,
  start: Point,
  world: ClickMoveWorld,
  maxRadius = 160,
): { point: Point; adjusted: boolean } | null {
  const clamped = clampToWorld(raw, world);
  if (isPointWalkable(clamped.x, clamped.y, world)) {
    return { point: clamped, adjusted: false };
  }

  let best: Point | null = null;
  let bestScore = Infinity;
  const ringStep = 12;
  const angleCount = 16;

  for (let r = ringStep; r <= maxRadius; r += ringStep) {
    for (let i = 0; i < angleCount; i++) {
      const ang = (i / angleCount) * Math.PI * 2;
      const cand = clampToWorld(
        { x: clamped.x + Math.cos(ang) * r, y: clamped.y + Math.sin(ang) * r },
        world,
      );
      if (!isPointWalkable(cand.x, cand.y, world)) continue;
      const score =
        Math.hypot(cand.x - clamped.x, cand.y - clamped.y) +
        0.15 * Math.hypot(cand.x - start.x, cand.y - start.y);
      if (score < bestScore) {
        bestScore = score;
        best = cand;
      }
    }
    if (best) return { point: best, adjusted: true };
  }

  return null;
}

/** Checks straight-line walkability every 8px along segment `a -> b`. */
export function hasLineOfSight(a: Point, b: Point, world: ClickMoveWorld, clearance = 0): boolean {
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const steps = Math.max(1, Math.ceil(dist / 8));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const sx = a.x + (b.x - a.x) * t;
    const sy = a.y + (b.y - a.y) * t;
    if (!isPointWalkable(sx, sy, world)) return false;
    if (
      clearance > 0 &&
      i < steps &&
      (!isPointWalkable(sx - clearance, sy, world) ||
        !isPointWalkable(sx + clearance, sy, world) ||
        !isPointWalkable(sx, sy - clearance, world) ||
        !isPointWalkable(sx, sy + clearance, world))
    ) {
      return false;
    }
  }
  return true;
}

class MinHeap {
  private nodes: number[] = [];
  private scores: number[] = [];

  get size(): number {
    return this.nodes.length;
  }

  push(node: number, fScore: number): void {
    this.nodes.push(node);
    this.scores.push(fScore);
    this.bubbleUp(this.nodes.length - 1);
  }

  pop(): number {
    const top = this.nodes[0]!;
    const lastNode = this.nodes.pop()!;
    const lastScore = this.scores.pop()!;
    if (this.nodes.length > 0) {
      this.nodes[0] = lastNode;
      this.scores[0] = lastScore;
      this.sinkDown(0);
    }
    return top;
  }

  private bubbleUp(idx: number): void {
    const node = this.nodes[idx]!;
    const score = this.scores[idx]!;
    while (idx > 0) {
      const parentIdx = (idx - 1) >> 1;
      const parentScore = this.scores[parentIdx]!;
      if (score >= parentScore) break;
      this.nodes[idx] = this.nodes[parentIdx]!;
      this.scores[idx] = parentScore;
      idx = parentIdx;
    }
    this.nodes[idx] = node;
    this.scores[idx] = score;
  }

  private sinkDown(idx: number): void {
    const len = this.nodes.length;
    const node = this.nodes[idx]!;
    const score = this.scores[idx]!;
    while (true) {
      const left = idx * 2 + 1;
      const right = left + 1;
      let smallest = idx;
      let smallestScore = score;
      if (left < len && this.scores[left]! < smallestScore) {
        smallest = left;
        smallestScore = this.scores[left]!;
      }
      if (right < len && this.scores[right]! < smallestScore) {
        smallest = right;
      }
      if (smallest === idx) break;
      this.nodes[idx] = this.nodes[smallest]!;
      this.scores[idx] = this.scores[smallest]!;
      idx = smallest;
    }
    this.nodes[idx] = node;
    this.scores[idx] = score;
  }
}

function octileHeuristic(c1: number, r1: number, c2: number, r2: number): number {
  const dx = Math.abs(c1 - c2);
  const dy = Math.abs(r1 - r2);
  return dx + dy + (SQRT2 - 2) * Math.min(dx, dy);
}

function stringPullPath(rawPoints: Point[], world: ClickMoveWorld): Point[] {
  if (rawPoints.length <= 2) return rawPoints.slice(1);
  const pulled: Point[] = [];
  let anchor = 0;
  while (anchor < rawPoints.length - 1) {
    let chosen = anchor + 1;
    for (let j = rawPoints.length - 1; j > anchor + 1; j--) {
      if (hasLineOfSight(rawPoints[anchor]!, rawPoints[j]!, world, 6)) {
        chosen = j;
        break;
      }
    }
    pulled.push(rawPoints[chosen]!);
    anchor = chosen;
  }
  return pulled;
}

/**
 * Finds a collision-free waypoint path from `start` to `goal` using line-of-sight
 * fast-pathing and a 16px-grid 8-directional A* with greedy string-pulling.
 */
export function findPath(start: Point, goal: Point, world: ClickMoveWorld): Point[] | null {
  const clampedStart = clampToWorld(start, world);
  const clampedGoal = clampToWorld(goal, world);

  if (hasLineOfSight(clampedStart, clampedGoal, world, 6)) {
    return [clampedGoal];
  }

  const cols = Math.max(1, Math.ceil(world.width / CELL_SIZE));
  const rows = Math.max(1, Math.ceil(world.height / CELL_SIZE));
  const total = cols * rows;

  // -1: uncomputed, 0: blocked, 1: tight walkable (near obstacle), 2: clear walkable (>=6px margin)
  const cellCache = new Int8Array(total);
  cellCache.fill(-1);

  const cellCenter = (col: number, row: number): Point => ({
    x: Math.min(world.width - PLAYER_RADIUS, Math.max(PLAYER_RADIUS, col * CELL_SIZE + CELL_SIZE / 2)),
    y: Math.min(world.height - 4, Math.max(12, row * CELL_SIZE + CELL_SIZE / 2)),
  });

  const getCellGrade = (col: number, row: number): number => {
    if (col < 0 || row < 0 || col >= cols || row >= rows) return 0;
    const idx = row * cols + col;
    const cached = cellCache[idx]!;
    if (cached !== -1) return cached;
    const c = cellCenter(col, row);
    if (!isPointWalkable(c.x, c.y, world)) {
      cellCache[idx] = 0;
      return 0;
    }
    const hasMargin =
      isPointWalkable(c.x - 6, c.y, world) &&
      isPointWalkable(c.x + 6, c.y, world) &&
      isPointWalkable(c.x, c.y - 6, world) &&
      isPointWalkable(c.x, c.y + 6, world);
    const grade = hasMargin ? 2 : 1;
    cellCache[idx] = grade;
    return grade;
  };

  const isCellWalkable = (col: number, row: number): boolean => getCellGrade(col, row) > 0;

  const snapCell = (p: Point): [number, number] => {
    const baseC = Math.max(0, Math.min(cols - 1, Math.floor(p.x / CELL_SIZE)));
    const baseR = Math.max(0, Math.min(rows - 1, Math.floor(p.y / CELL_SIZE)));
    if (isCellWalkable(baseC, baseR)) return [baseC, baseR];
    let bestC = baseC;
    let bestR = baseR;
    let bestDist = Infinity;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const nc = baseC + dc;
        const nr = baseR + dr;
        if (!isCellWalkable(nc, nr)) continue;
        const center = cellCenter(nc, nr);
        const d = Math.hypot(center.x - p.x, center.y - p.y);
        if (d < bestDist) {
          bestDist = d;
          bestC = nc;
          bestR = nr;
        }
      }
    }
    return [bestC, bestR];
  };

  const [startCol, startRow] = snapCell(clampedStart);
  const [goalCol, goalRow] = snapCell(clampedGoal);
  const startIdx = startRow * cols + startCol;
  const goalIdx = goalRow * cols + goalCol;

  if (startIdx === goalIdx) {
    return hasLineOfSight(clampedStart, clampedGoal, world) ? [clampedGoal] : null;
  }

  const gScore = new Float64Array(total);
  gScore.fill(Infinity);
  const cameFrom = new Int32Array(total);
  cameFrom.fill(-1);
  const closed = new Uint8Array(total);

  const heap = new MinHeap();
  gScore[startIdx] = 0;
  heap.push(startIdx, octileHeuristic(startCol, startRow, goalCol, goalRow));

  let expansions = 0;
  let reachedGoal = false;
  let closestIdx = startIdx;
  let closestGoalDist = Math.hypot(
    cellCenter(startCol, startRow).x - clampedGoal.x,
    cellCenter(startCol, startRow).y - clampedGoal.y,
  );

  while (heap.size > 0 && expansions < MAX_ASTAR_EXPANSIONS) {
    const cur = heap.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    expansions++;

    if (cur === goalIdx) {
      reachedGoal = true;
      break;
    }

    const cc = cur % cols;
    const cr = Math.floor(cur / cols);
    const curCenter = cellCenter(cc, cr);
    const curDist = Math.hypot(curCenter.x - clampedGoal.x, curCenter.y - clampedGoal.y);
    if (curDist < closestGoalDist) {
      closestGoalDist = curDist;
      closestIdx = cur;
    }

    const curG = gScore[cur]!;
    for (const [dc, dr, stepCost] of DIRS) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      const nIdx = nr * cols + nc;
      if (closed[nIdx]) continue;

      const isGoalNeighbor = nIdx === goalIdx;
      const grade = getCellGrade(nc, nr);
      if (!isGoalNeighbor && grade === 0) continue;
      // Prevent diagonal corner-cutting across blocker edges
      if (dc !== 0 && dr !== 0) {
        if (!isCellWalkable(cc + dc, cr) || !isCellWalkable(cc, cr + dr)) continue;
      }

      const marginPenalty = !isGoalNeighbor && grade === 1 ? 2 : 0;
      const tentativeG = curG + stepCost + marginPenalty;
      if (tentativeG < gScore[nIdx]!) {
        cameFrom[nIdx] = cur;
        gScore[nIdx] = tentativeG;
        heap.push(nIdx, tentativeG + octileHeuristic(nc, nr, goalCol, goalRow));
      }
    }
  }

  let endIdx = goalIdx;
  if (!reachedGoal) {
    if (closestIdx === startIdx || closestGoalDist > 48) {
      return null;
    }
    endIdx = closestIdx;
  }

  const cellChain: Point[] = [];
  let trace = endIdx;
  while (trace !== -1 && trace !== startIdx) {
    const tc = trace % cols;
    const tr = Math.floor(trace / cols);
    cellChain.push(cellCenter(tc, tr));
    trace = cameFrom[trace]!;
  }
  cellChain.reverse();

  const finalGoal = reachedGoal ? clampedGoal : (cellChain[cellChain.length - 1] ?? clampedGoal);
  if (reachedGoal && cellChain.length > 0) {
    cellChain[cellChain.length - 1] = finalGoal;
  }

  const rawPoints = [clampedStart, ...cellChain];
  const pulled = stringPullPath(rawPoints, world);
  return pulled.length > 0 ? pulled : [finalGoal];
}

/**
 * Pure right-click navigation controller that steers the local avatar along
 * A* waypoints using discrete 8-directional `MoveInput` matching `stepMovement`.
 */
export class ClickToMoveController {
  private waypoints: Point[] = [];
  private waypointIndex = 0;
  private lastPos: Point | null = null;
  private lastProgressPos: Point | null = null;
  private stuckMs = 0;

  setTarget(start: Point, rawTarget: Point, world: ClickMoveWorld): SetTargetResult {
    const clampedRaw = clampToWorld(rawTarget, world);
    const speed = world.speed ?? PLAYER_SPEED;
    const arrivalRadius = Math.max(8, Math.min(20, speed * 0.06));

    const resolved = findNearestWalkable(clampedRaw, start, world);
    if (!resolved) {
      this.cancel();
      return { status: 'blocked', rawTarget: clampedRaw };
    }

    const { point: goal, adjusted } = resolved;
    if (Math.hypot(goal.x - start.x, goal.y - start.y) <= arrivalRadius) {
      this.cancel();
      return { status: 'arrived', target: goal, rawTarget: clampedRaw, adjusted };
    }

    const path = findPath(start, goal, world);
    if (!path || path.length === 0) {
      this.cancel();
      return { status: 'blocked', rawTarget: clampedRaw };
    }

    this.waypoints = path;
    this.waypointIndex = 0;
    this.lastPos = { x: start.x, y: start.y };
    this.lastProgressPos = { x: start.x, y: start.y };
    this.stuckMs = 0;

    const finalTarget = path[path.length - 1]!;
    return {
      status: 'moving',
      target: finalTarget,
      rawTarget: clampedRaw,
      adjusted,
      waypoints: path.map((p) => ({ ...p })),
    };
  }

  step(pos: Point, dtMs: number, speed = PLAYER_SPEED): StepResult {
    if (!this.isActive()) {
      return { status: 'idle', input: { x: 0, y: 0 }, target: null };
    }

    // Cancel if an external warp/teleport moved the avatar unexpectedly far in one tick
    if (this.lastPos && Math.hypot(pos.x - this.lastPos.x, pos.y - this.lastPos.y) > 96) {
      this.cancel();
      return { status: 'cancelled', input: { x: 0, y: 0 }, target: null };
    }
    this.lastPos = { x: pos.x, y: pos.y };

    const safeSpeed = Number.isFinite(speed) && speed > 0 ? speed : PLAYER_SPEED;
    const finalArrival = Math.max(8, Math.min(20, safeSpeed * 0.06));
    const waypointArrival = Math.max(12, Math.min(22, safeSpeed * 0.07));
    const axisDeadband = Math.max(3, Math.min(10, safeSpeed * 0.025));

    while (this.waypointIndex < this.waypoints.length) {
      const wp = this.waypoints[this.waypointIndex]!;
      const isFinal = this.waypointIndex === this.waypoints.length - 1;
      const radius = isFinal ? finalArrival : waypointArrival;
      if (Math.hypot(wp.x - pos.x, wp.y - pos.y) <= radius) {
        this.waypointIndex++;
      } else {
        break;
      }
    }

    if (this.waypointIndex >= this.waypoints.length) {
      const finalTarget = this.waypoints[this.waypoints.length - 1] ?? null;
      this.cancel();
      return { status: 'arrived', input: { x: 0, y: 0 }, target: finalTarget };
    }

    // Stuck detection if no >= 10px progress is made for >= 600ms (immune to client-server reconcile jitter)
    const clampedDt = Number.isFinite(dtMs) ? Math.max(0, Math.min(250, dtMs)) : 0;
    if (
      this.lastProgressPos &&
      Math.hypot(pos.x - this.lastProgressPos.x, pos.y - this.lastProgressPos.y) >= 10
    ) {
      this.lastProgressPos = { x: pos.x, y: pos.y };
      this.stuckMs = 0;
    } else {
      this.stuckMs += clampedDt;
      if (this.stuckMs >= 600) {
        this.cancel();
        return { status: 'cancelled', input: { x: 0, y: 0 }, target: null };
      }
    }

    while (this.waypointIndex < this.waypoints.length) {
      const wp = this.waypoints[this.waypointIndex]!;
      const dx = wp.x - pos.x;
      const dy = wp.y - pos.y;
      const ix = Math.abs(dx) > axisDeadband ? Math.sign(dx) : 0;
      const iy = Math.abs(dy) > axisDeadband ? Math.sign(dy) : 0;
      if (ix !== 0 || iy !== 0) {
        return {
          status: 'moving',
          input: { x: ix, y: iy },
          target: this.waypoints[this.waypoints.length - 1] ?? null,
        };
      }
      this.waypointIndex++;
    }

    const finalTarget = this.waypoints[this.waypoints.length - 1] ?? null;
    this.cancel();
    return { status: 'arrived', input: { x: 0, y: 0 }, target: finalTarget };
  }

  cancel(): void {
    this.waypoints = [];
    this.waypointIndex = 0;
    this.lastPos = null;
    this.lastProgressPos = null;
    this.stuckMs = 0;
  }

  isActive(): boolean {
    return this.waypointIndex < this.waypoints.length;
  }

  getTarget(): Point | null {
    if (!this.isActive()) return null;
    const last = this.waypoints[this.waypoints.length - 1]!;
    return { x: last.x, y: last.y };
  }

  getRemainingWaypoints(): readonly Point[] {
    if (!this.isActive()) return [];
    return this.waypoints.slice(this.waypointIndex);
  }
}
