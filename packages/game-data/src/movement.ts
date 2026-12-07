import { BLOCKERS, MAP_HEIGHT, MAP_WIDTH, type Rect } from './map.js';

export const PLAYER_SPEED = 150; // px per second
export const PLAYER_RADIUS = 10;
export const TICK_RATE = 20;

const SPATIAL_CELL_SHIFT = 7; // 128px cells
const SPATIAL_LINEAR_THRESHOLD = 12;

/**
 * Uniform-grid spatial index for static axis-aligned blocker rectangles.
 * Returns bit-for-bit identical AABB collision results to a linear scan while
 * reducing per-step checks from O(B) to O(1) (~1-3 rects per cell).
 */
export class SpatialBlockerIndex {
  private readonly cells = new Map<number, Rect[]>();

  constructor(private readonly blockers: readonly Rect[]) {
    for (let i = 0; i < blockers.length; i++) {
      const r = blockers[i]!;
      const minCx = Math.floor(r.x) >> SPATIAL_CELL_SHIFT;
      const maxCx = Math.floor(r.x + r.w) >> SPATIAL_CELL_SHIFT;
      const minCy = Math.floor(r.y) >> SPATIAL_CELL_SHIFT;
      const maxCy = Math.floor(r.y + r.h) >> SPATIAL_CELL_SHIFT;
      for (let cy = minCy; cy <= maxCy; cy++) {
        for (let cx = minCx; cx <= maxCx; cx++) {
          const key = ((cx & 0xffff) << 16) | (cy & 0xffff);
          let bucket = this.cells.get(key);
          if (!bucket) {
            bucket = [];
            this.cells.set(key, bucket);
          }
          bucket.push(r);
        }
      }
    }
  }

  collides(x: number, y: number): boolean {
    const left = x - PLAYER_RADIUS;
    const right = x + PLAYER_RADIUS;
    const top = y - 6;
    const bottom = y + 4;
    const minCx = Math.floor(left) >> SPATIAL_CELL_SHIFT;
    const maxCx = Math.floor(right) >> SPATIAL_CELL_SHIFT;
    const minCy = Math.floor(top) >> SPATIAL_CELL_SHIFT;
    const maxCy = Math.floor(bottom) >> SPATIAL_CELL_SHIFT;

    if (minCx === maxCx && minCy === maxCy) {
      const bucket = this.cells.get(((minCx & 0xffff) << 16) | (minCy & 0xffff));
      if (!bucket) return false;
      for (let i = 0; i < bucket.length; i++) {
        const r = bucket[i]!;
        if (right > r.x && left < r.x + r.w && bottom > r.y && top < r.y + r.h) return true;
      }
      return false;
    }

    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.cells.get(((cx & 0xffff) << 16) | (cy & 0xffff));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const r = bucket[i]!;
          if (right > r.x && left < r.x + r.w && bottom > r.y && top < r.y + r.h) return true;
        }
      }
    }
    return false;
  }

  get size(): number {
    return this.blockers.length;
  }
}

const spatialCache = new WeakMap<readonly Rect[], { length: number; index: SpatialBlockerIndex }>();

function getSpatialIndex(blockers: readonly Rect[]): SpatialBlockerIndex | null {
  if (blockers.length < SPATIAL_LINEAR_THRESHOLD) return null;
  const cached = spatialCache.get(blockers);
  if (cached && cached.length === blockers.length) return cached.index;
  const index = new SpatialBlockerIndex(blockers);
  spatialCache.set(blockers, { length: blockers.length, index });
  return index;
}

export interface MoveInput {
  x: number; // -1..1
  y: number; // -1..1
}

function collidesLinear(x: number, y: number, blockers: readonly Rect[]): boolean {
  // Collision uses the feet box of the avatar.
  const left = x - PLAYER_RADIUS;
  const right = x + PLAYER_RADIUS;
  const top = y - 6;
  const bottom = y + 4;
  for (let i = 0; i < blockers.length; i++) {
    const r = blockers[i]!;
    if (right > r.x && left < r.x + r.w && bottom > r.y && top < r.y + r.h) return true;
  }
  return false;
}

function collides(
  x: number,
  y: number,
  blockers: readonly Rect[],
  index: SpatialBlockerIndex | null,
): boolean {
  return index ? index.collides(x, y) : collidesLinear(x, y, blockers);
}

export function clampInput(input: MoveInput): MoveInput {
  const x = Number.isFinite(input.x) ? Math.max(-1, Math.min(1, Math.round(input.x))) : 0;
  const y = Number.isFinite(input.y) ? Math.max(-1, Math.min(1, Math.round(input.y))) : 0;
  return { x, y };
}

/**
 * Deterministic movement shared by the authoritative server and client prediction.
 * Movement is resolved axis by axis so players slide along walls.
 */
export function stepMovement(
  pos: { x: number; y: number },
  rawInput: MoveInput,
  dtSeconds: number,
  opts: { blockers?: Rect[]; width?: number; height?: number; speed?: number } = {},
): { x: number; y: number } {
  const input = clampInput(rawInput);
  if (input.x === 0 && input.y === 0) return { x: pos.x, y: pos.y };
  const blockers = opts.blockers ?? BLOCKERS;
  const index = getSpatialIndex(blockers);
  const width = opts.width ?? MAP_WIDTH;
  const height = opts.height ?? MAP_HEIGHT;
  const speed = opts.speed ?? PLAYER_SPEED;
  const len = Math.hypot(input.x, input.y);
  const dt = Math.min(Math.max(dtSeconds, 0), 0.25);
  const dx = (input.x / len) * speed * dt;
  const dy = (input.y / len) * speed * dt;
  let x = pos.x;
  let y = pos.y;
  const steps = speed > PLAYER_SPEED ? Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 4)) : 1;
  const stepX = dx / steps;
  const stepY = dy / steps;
  for (let i = 0; i < steps; i++) {
    const nx = Math.max(PLAYER_RADIUS, Math.min(width - PLAYER_RADIUS, x + stepX));
    if (!collides(nx, y, blockers, index)) x = nx;
    const ny = Math.max(12, Math.min(height - 4, y + stepY));
    if (!collides(x, ny, blockers, index)) y = ny;
  }
  return { x, y };
}

export function isWalkable(x: number, y: number, blockers: Rect[] = BLOCKERS): boolean {
  return !collides(x, y, blockers, getSpatialIndex(blockers));
}

/** Server-side input tracking. Only server simulation time advances positions, never packet count or client time. */
export class AuthoritativeMovement {
  input: MoveInput = { x: 0, y: 0 };
  private receivedSeq = 0;
  private appliedSeq = 0;
  private elapsedMs = 0;

  accept(message: { x?: number; y?: number; seq?: number }) {
    const seq = message?.seq;
    if (!Number.isSafeInteger(seq) || seq! <= this.receivedSeq || seq! > 0xffffffff) return;
    this.receivedSeq = seq!;
    this.input = clampInput({ x: Number(message.x), y: Number(message.y) });
  }

  stop() {
    this.input = { x: 0, y: 0 };
  }

  advance(position: { x: number; y: number }, dtMs: number, world: Parameters<typeof stepMovement>[3]) {
    if (this.appliedSeq !== this.receivedSeq) {
      this.appliedSeq = this.receivedSeq;
      this.elapsedMs = 0;
    }
    const elapsed = Number.isFinite(dtMs) ? Math.max(0, Math.min(250, dtMs)) : 0;
    if (this.input.x || this.input.y) this.elapsedMs += elapsed;
    return {
      ...stepMovement(position, this.input, elapsed / 1000, world),
      seq: this.appliedSeq,
      inputElapsedMs: this.elapsedMs,
    };
  }
}
