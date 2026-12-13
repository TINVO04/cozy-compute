import { ASCENT_DEPTH, ASCENT_WIDTH, VAL_PLAYER_RADIUS, VAL_PLAYER_HEIGHT_STAND } from './map.js';
import type { ValMapBox } from './types.js';

// Half-metre cells. Build only when a waypoint is obstructed; teammates share the grid.
const width = ASCENT_WIDTH * 2;
const size = width * ASCENT_DEPTH * 2;
type Point = { x: number; z: number };
const pos = (i: number) => ({ x: (i % width) / 2, z: Math.floor(i / width) / 2 });
const cell = (p: Point) => Math.round(p.z * 2) * width + Math.round(p.x * 2);

export class LaneNavigator {
  private blocked = new Uint8Array(size);
  private queue = new Int32Array(size);
  private parent = new Int32Array(size);
  constructor(boxes: ValMapBox[]) {
    for (const b of boxes) {
      if (b.y1 >= VAL_PLAYER_HEIGHT_STAND || b.y2 <= 0) continue;
      // Ground routes must go around a deck; its sides are not ramps.
      const r = VAL_PLAYER_RADIUS;
      const left = Math.max(0, Math.ceil((b.x1 - r) * 2));
      const right = Math.min(width, Math.floor((b.x2 + r) * 2) + 1);
      for (let z = Math.max(0, Math.ceil((b.z1 - r) * 2)); z <= Math.floor((b.z2 + r) * 2); z++) {
        this.blocked.fill(1, z * width + left, z * width + right);
      }
    }
  }
  clear(from: Point, to: Point) {
    const dx = to.x - from.x,
      dz = to.z - from.z;
    const steps = Math.ceil(Math.hypot(dx, dz) * 5);
    for (let i = 1; i <= steps; i++) {
      if (this.blocked[cell({ x: from.x + (dx * i) / steps, z: from.z + (dz * i) / steps })]) return false;
    }
    return true;
  }
  detour(from: Point, to: Point): Point {
    const start = cell(from),
      end = cell(to);
    this.parent.fill(-1);
    this.parent[start] = start;
    this.queue[0] = start;
    let tail = 1,
      closest = start,
      best = Infinity;
    for (let head = 0; head < tail; head++) {
      const i = this.queue[head]!;
      const p = pos(i);
      const dist = (p.x - to.x) ** 2 + (p.z - to.z) ** 2;
      if (dist < best) {
        best = dist;
        closest = i;
      }
      if (i === end) break;
      for (const n of [i - width, i + width, i - 1, i + 1]) {
        if (this.blocked[n] || this.parent[n] !== -1) continue;
        this.parent[n] = i;
        this.queue[tail++] = n;
      }
    }
    // Skip unnecessary bends, but never cut across a blocked corner.
    while (closest !== start && this.parent[closest] !== start && !this.clear(from, pos(closest))) {
      closest = this.parent[closest]!;
    }
    return pos(closest);
  }
}
