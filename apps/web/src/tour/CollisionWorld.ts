import {
  DEFAULT_EYE_HEIGHT,
  DEFAULT_PLAYER_RADIUS,
  type AabbCollider,
  type ResolvedAabbCollider,
  type RoomStatus,
  type StairRampSpec,
  type TourFloorSpec,
  type TourManifest,
  type TourPortalSpec,
  type TourRoomSpec,
  type TourStairSpec,
} from './tour-types';

const STEP_TOLERANCE = 0.2;
const HEAD_MARGIN = 0.15;
const MAX_STEP_DELTA = 0.55;
const RAMP_AXIS_PAD = 0.06;
const DEFAULT_PORTAL_PREFETCH_RADIUS = 10;

function isPosInsideBounds(pos: Vec3Pos, b: AabbCollider, padXZ = 0, padY = 0.3): boolean {
  const minX = Math.min(b.minX, b.maxX) - padXZ;
  const maxX = Math.max(b.minX, b.maxX) + padXZ;
  const minZ = Math.min(b.minZ, b.maxZ) - padXZ;
  const maxZ = Math.max(b.minZ, b.maxZ) + padXZ;
  const rawMinY = b.minY ?? -1e6;
  const rawMaxY = b.maxY ?? 1e6;
  const minY = Math.min(rawMinY, rawMaxY) - padY;
  const maxY = Math.max(rawMinY, rawMaxY) + padY;
  return pos.x >= minX && pos.x <= maxX && pos.z >= minZ && pos.z <= maxZ && pos.y >= minY && pos.y <= maxY;
}

export interface Vec3Pos {
  x: number;
  y: number;
  z: number;
}

export interface RampEntry {
  ramp: StairRampSpec;
  stairId: string;
  ownerFloorId: string;
  targetFloorId?: string;
}

export interface DetectedLocation {
  floorId: string;
  floorName: string;
  floorFolder: string;
  roomId: string | null;
  roomName: string;
  roomFolder: string;
  roomStatus: RoomStatus | null;
}

/**
 * Evaluates a sloped ramp's surface Y at `(x, z)`, or returns `null` if `(x, z)` is outside the ramp footprint.
 * Pads slightly along the travel axis (`RAMP_AXIS_PAD`) for smooth entry/exit transitions while keeping
 * perpendicular edges strict so players walking beside a staircase do not snag onto it.
 */
export function sampleRampY(ramp: StairRampSpec, x: number, z: number): number | null {
  const padX = ramp.axis === 'x' ? RAMP_AXIS_PAD : 0;
  const padZ = ramp.axis === 'z' ? RAMP_AXIS_PAD : 0;
  if (x < ramp.minX - padX || x > ramp.maxX + padX || z < ramp.minZ - padZ || z > ramp.maxZ + padZ) {
    return null;
  }

  let t: number;
  if (ramp.axis === 'x') {
    const span = Math.max(1e-4, ramp.maxX - ramp.minX);
    t = ramp.direction === 1 ? (x - ramp.minX) / span : (ramp.maxX - x) / span;
  } else {
    const span = Math.max(1e-4, ramp.maxZ - ramp.minZ);
    t = ramp.direction === 1 ? (z - ramp.minZ) / span : (ramp.maxZ - z) / span;
  }
  const clamped = Math.max(0, Math.min(1, t));
  return ramp.yStart + clamped * (ramp.yEnd - ramp.yStart);
}

/** Expands a `TourStairSpec` into its one or more walkable `StairRampSpec` segments. */
export function extractStairRamps(stair: TourStairSpec, ownerFloorId: string): RampEntry[] {
  const entries: RampEntry[] = [];
  if (Array.isArray(stair.ramps) && stair.ramps.length > 0) {
    for (const r of stair.ramps) {
      entries.push({
        ramp: r,
        stairId: stair.id,
        ownerFloorId: r.sourceFloorId ?? stair.sourceFloorId ?? ownerFloorId,
        targetFloorId: r.targetFloorId ?? stair.targetFloorId,
      });
    }
  } else {
    entries.push({
      ramp: stair,
      stairId: stair.id,
      ownerFloorId: stair.sourceFloorId ?? ownerFloorId,
      targetFloorId: stair.targetFloorId,
    });
  }
  return entries;
}

function resolveCollider(c: AabbCollider, defaultMinY: number, defaultMaxY: number): ResolvedAabbCollider {
  const minX = Math.min(c.minX, c.maxX);
  const maxX = Math.max(c.minX, c.maxX);
  const minZ = Math.min(c.minZ, c.maxZ);
  const maxZ = Math.max(c.minZ, c.maxZ);
  const rawMinY = c.minY ?? defaultMinY;
  const rawMaxY = c.maxY ?? defaultMaxY;
  return {
    id: c.id,
    minX,
    maxX,
    minY: Math.min(rawMinY, rawMaxY),
    maxY: Math.max(rawMinY, rawMaxY),
    minZ,
    maxZ,
  };
}

/** Pure circle-vs-AABB overlap test in XZ plane. */
function circleIntersectsAabbXZ(cx: number, cz: number, radius: number, box: ResolvedAabbCollider): boolean {
  const closestX = Math.max(box.minX, Math.min(cx, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(cz, box.maxZ));
  const dx = cx - closestX;
  const dz = cz - closestZ;
  return dx * dx + dz * dz < radius * radius - 1e-9;
}

/** Pushes circle `(cx, cz, radius)` out of an AABB along the minimum penetration vector. */
function depenetrateCircleAabbXZ(
  cx: number,
  cz: number,
  radius: number,
  box: ResolvedAabbCollider,
): { x: number; z: number } {
  const closestX = Math.max(box.minX, Math.min(cx, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(cz, box.maxZ));
  const dx = cx - closestX;
  const dz = cz - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radius * radius - 1e-9) {
    return { x: cx, z: cz };
  }

  if (distSq > 1e-10) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist + 1e-4;
    return {
      x: cx + (dx / dist) * push,
      z: cz + (dz / dist) * push,
    };
  }

  // Center is strictly inside the box — push out toward the nearest face.
  const penLeft = cx - box.minX;
  const penRight = box.maxX - cx;
  const penBack = cz - box.minZ;
  const penFront = box.maxZ - cz;
  const minPen = Math.min(penLeft, penRight, penBack, penFront);

  if (minPen === penLeft) return { x: box.minX - radius - 1e-4, z: cz };
  if (minPen === penRight) return { x: box.maxX + radius + 1e-4, z: cz };
  if (minPen === penBack) return { x: cx, z: box.minZ - radius - 1e-4 };
  return { x: cx, z: box.maxZ + radius + 1e-4 };
}

/**
 * Pure, deterministic first-person collision & ramp elevation solver.
 * Holds colliders, ramps, and floor elevations for the currently loaded floor(s).
 */
export class CollisionWorld {
  private colliders: ResolvedAabbCollider[] = [];
  private ramps: RampEntry[] = [];
  private floorElevations: number[] = [];
  private portals: TourPortalSpec[] = [];
  private loadedFloors: TourFloorSpec[] = [];

  public readonly radius: number;
  public readonly eyeHeight: number;

  constructor(options?: { radius?: number; eyeHeight?: number }) {
    this.radius = options?.radius ?? DEFAULT_PLAYER_RADIUS;
    this.eyeHeight = options?.eyeHeight ?? DEFAULT_EYE_HEIGHT;
  }

  /** Rebuilds active collision geometry from the currently mounted floor specs. */
  public setActiveFloors(floors: TourFloorSpec[]): void {
    this.loadedFloors = floors;
    const colliders: ResolvedAabbCollider[] = [];
    const ramps: RampEntry[] = [];
    const elevations: number[] = [];
    const portals: TourPortalSpec[] = [];

    for (const floor of floors) {
      elevations.push(floor.elevationY);
      const floorMaxY = floor.elevationY + floor.ceilingHeight;

      for (const c of floor.colliders) {
        colliders.push(resolveCollider(c, floor.elevationY, floorMaxY));
      }

      for (const room of floor.rooms) {
        for (const c of room.colliders) {
          colliders.push(resolveCollider(c, room.bounds.floorY, room.bounds.ceilingY));
        }
      }

      for (const stair of floor.stairs) {
        ramps.push(...extractStairRamps(stair, floor.id));
        if (stair.colliders) {
          const minY = Math.min(stair.yStart, stair.yEnd);
          const maxY = Math.max(stair.yStart, stair.yEnd) + floor.ceilingHeight;
          for (const c of stair.colliders) {
            colliders.push(resolveCollider(c, minY, maxY));
          }
        }
      }

      if (floor.portals) {
        portals.push(...floor.portals);
      }
    }

    this.colliders = colliders;
    this.ramps = ramps;
    this.floorElevations = elevations;
    this.portals = portals;
  }

  public getColliderCount(): number {
    return this.colliders.length;
  }

  public getRampCount(): number {
    return this.ramps.length;
  }

  /**
   * Computes ground Y at `(x, z)` given the player's current foot Y.
   * Returns `null` if no valid ramp or floor surface is reachable within `MAX_STEP_DELTA` (drop-off guard).
   */
  public resolveGroundY(x: number, z: number, currentY: number): number | null {
    // 1. Prefer walkable stair ramps whose interpolated Y is within MAX_STEP_DELTA of currentY.
    let bestRampY: number | null = null;
    let bestRampDiff = Infinity;
    for (const entry of this.ramps) {
      const y = sampleRampY(entry.ramp, x, z);
      if (y === null) continue;
      const diff = Math.abs(y - currentY);
      if (diff <= MAX_STEP_DELTA && diff < bestRampDiff) {
        bestRampDiff = diff;
        bestRampY = y;
      }
    }
    if (bestRampY !== null) {
      return bestRampY;
    }

    // 2. Check loaded room floorY bounds (handles rooms with slight elevation differences like WC step).
    let bestRoomY: number | null = null;
    let bestRoomDiff = Infinity;
    for (const floor of this.loadedFloors) {
      for (const room of floor.rooms) {
        const b = room.bounds;
        if (x >= b.minX - 0.3 && x <= b.maxX + 0.3 && z >= b.minZ - 0.3 && z <= b.maxZ + 0.3) {
          const diff = Math.abs(b.floorY - currentY);
          if (diff <= MAX_STEP_DELTA && diff < bestRoomDiff) {
            bestRoomDiff = diff;
            bestRoomY = b.floorY;
          }
        }
      }
    }
    if (bestRoomY !== null) {
      return bestRoomY;
    }

    // 3. Fallback to loaded floor slab elevation within MAX_STEP_DELTA.
    let bestFloorY: number | null = null;
    let bestFloorDiff = Infinity;
    for (const elev of this.floorElevations) {
      const diff = Math.abs(elev - currentY);
      if (diff <= MAX_STEP_DELTA && diff < bestFloorDiff) {
        bestFloorDiff = diff;
        bestFloorY = elev;
      }
    }
    return bestFloorY;
  }

  /**
   * Moves the player from `pos` by `(dx, dz)` with sub-stepping, axis-separated wall sliding,
   * corner depenetration, and sloped stair elevation tracking.
   */
  public resolveMove(pos: Vec3Pos, dx: number, dz: number): Vec3Pos {
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-7) {
      const settledY = this.resolveGroundY(pos.x, pos.z, pos.y);
      return { x: pos.x, y: settledY ?? pos.y, z: pos.z };
    }

    const maxStep = Math.max(0.05, this.radius * 0.45);
    const subSteps = Math.max(1, Math.ceil(dist / maxStep));
    const stepDx = dx / subSteps;
    const stepDz = dz / subSteps;

    let x = pos.x;
    let y = pos.y;
    let z = pos.z;

    for (let s = 0; s < subSteps; s++) {
      const prevX = x;
      const prevZ = z;
      const bodyMinY = y + STEP_TOLERANCE;
      const bodyMaxY = y + this.eyeHeight + HEAD_MARGIN;

      // Axis-separated X slide
      if (Math.abs(stepDx) > 1e-8) {
        let candX = x + stepDx;
        for (const box of this.colliders) {
          if (box.maxY <= bodyMinY || box.minY >= bodyMaxY) continue;
          if (circleIntersectsAabbXZ(candX, z, this.radius, box)) {
            if (stepDx > 0) {
              candX = Math.min(candX, box.minX - this.radius - 1e-4);
            } else {
              candX = Math.max(candX, box.maxX + this.radius + 1e-4);
            }
          }
        }
        // Only apply if movement didn't invert direction due to starting slightly inside
        if ((stepDx > 0 && candX >= prevX - 1e-3) || (stepDx < 0 && candX <= prevX + 1e-3)) {
          x = candX;
        }
      }

      // Axis-separated Z slide
      if (Math.abs(stepDz) > 1e-8) {
        let candZ = z + stepDz;
        for (const box of this.colliders) {
          if (box.maxY <= bodyMinY || box.minY >= bodyMaxY) continue;
          if (circleIntersectsAabbXZ(x, candZ, this.radius, box)) {
            if (stepDz > 0) {
              candZ = Math.min(candZ, box.minZ - this.radius - 1e-4);
            } else {
              candZ = Math.max(candZ, box.maxZ + this.radius + 1e-4);
            }
          }
        }
        if ((stepDz > 0 && candZ >= prevZ - 1e-3) || (stepDz < 0 && candZ <= prevZ + 1e-3)) {
          z = candZ;
        }
      }

      // Final corner depenetration pass (prevents diagonal corner clipping)
      for (const box of this.colliders) {
        if (box.maxY <= bodyMinY || box.minY >= bodyMaxY) continue;
        if (circleIntersectsAabbXZ(x, z, this.radius, box)) {
          const pushed = depenetrateCircleAabbXZ(x, z, this.radius, box);
          x = pushed.x;
          z = pushed.z;
        }
      }

      // Elevation & drop-off check
      const nextY = this.resolveGroundY(x, z, y);
      if (nextY === null) {
        // Drop-off guard: try sliding along X-only or Z-only before blocking
        const yOnlyX = this.resolveGroundY(x, prevZ, y);
        const yOnlyZ = this.resolveGroundY(prevX, z, y);
        if (yOnlyX !== null && Math.abs(x - prevX) > 1e-6) {
          z = prevZ;
          y = yOnlyX;
        } else if (yOnlyZ !== null && Math.abs(z - prevZ) > 1e-6) {
          x = prevX;
          y = yOnlyZ;
        } else {
          x = prevX;
          z = prevZ;
        }
      } else {
        y = nextY;
      }
    }

    return { x, y, z };
  }

  /** Checks whether the player entered an automatic floor-transfer portal trigger volume. */
  public findTriggeredPortal(pos: Vec3Pos): TourPortalSpec | null {
    for (const portal of this.portals) {
      if (portal.interactionMode === 'interact') continue;
      if (isPosInsideBounds(pos, portal.triggerBounds, 0, 0.3)) {
        return portal;
      }
    }
    return null;
  }

  /** Checks whether the player is standing inside an interactive `[E]` portal trigger volume. */
  public findInteractivePortal(pos: Vec3Pos): TourPortalSpec | null {
    let best: TourPortalSpec | null = null;
    let bestDistSq = Infinity;
    for (const portal of this.portals) {
      if (portal.interactionMode !== 'interact') continue;
      if (!isPosInsideBounds(pos, portal.triggerBounds, 0, 0.3)) continue;
      const b = portal.triggerBounds;
      const cx = (b.minX + b.maxX) * 0.5;
      const cz = (b.minZ + b.maxZ) * 0.5;
      const dSq = (pos.x - cx) * (pos.x - cx) + (pos.z - cz) * (pos.z - cz);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = portal;
      }
    }
    return best;
  }

  /**
   * Returns all portals whose `triggerBounds` expanded horizontally by `prefetchRadius ?? 10` m
   * contain `pos`, enabling silent HTTP chunk cache warming as the player approaches a doorway.
   */
  public findPrefetchPortals(pos: Vec3Pos): TourPortalSpec[] {
    const matches: TourPortalSpec[] = [];
    for (const portal of this.portals) {
      const radius = Math.max(0, portal.prefetchRadius ?? DEFAULT_PORTAL_PREFETCH_RADIUS);
      if (isPosInsideBounds(pos, portal.triggerBounds, radius, 1.0)) {
        matches.push(portal);
      }
    }
    return matches;
  }
}

/**
 * Determines which floor & room (or staircase) best matches the player's `(x, y, z)` position.
 */
export function detectLocation(
  manifest: TourManifest,
  pos: Vec3Pos,
  preferredFloorId?: string,
): DetectedLocation {
  // 1. Check if the player is standing on an active staircase ramp first (when Y is between floor slabs)
  let onStair: { floor: TourFloorSpec; stair: TourStairSpec; rampY: number } | null = null;
  let bestStairDiff = Infinity;
  for (const floor of manifest.floors) {
    for (const stair of floor.stairs) {
      for (const entry of extractStairRamps(stair, floor.id)) {
        const ry = sampleRampY(entry.ramp, pos.x, pos.z);
        if (ry === null) continue;
        const diff = Math.abs(ry - pos.y);
        if (diff <= 0.45 && diff < bestStairDiff) {
          bestStairDiff = diff;
          onStair = { floor, stair, rampY: ry };
        }
      }
    }
  }

  // 2. Pick floor closest to pos.y (with slight hysteresis toward preferredFloorId)
  let activeFloor: TourFloorSpec = manifest.floors[0]!;
  let bestFloorScore = Infinity;
  for (const floor of manifest.floors) {
    let score = Math.abs(pos.y - floor.elevationY);
    if (floor.id === preferredFloorId) {
      score -= 0.25;
    }
    if (score < bestFloorScore) {
      bestFloorScore = score;
      activeFloor = floor;
    }
  }

  // If strictly mid-flight on a staircase (more than 0.35m away from any floor slab), report the staircase!
  if (onStair && Math.abs(pos.y - activeFloor.elevationY) > 0.35) {
    return {
      floorId: activeFloor.id,
      floorName: activeFloor.displayName,
      floorFolder: activeFloor.folderName,
      roomId: onStair.stair.id,
      roomName: onStair.stair.displayName ?? 'Cầu thang',
      roomFolder: onStair.stair.folderName ?? 'cauthang',
      roomStatus: 'done',
    };
  }

  // 3. Check exact room bounds on the active floor (smallest-area room wins if nested/overlapping)
  let matchedRoom: TourRoomSpec | null = null;
  let matchedArea = Infinity;
  for (const room of activeFloor.rooms) {
    const b = room.bounds;
    if (
      pos.x >= b.minX - 0.05 &&
      pos.x <= b.maxX + 0.05 &&
      pos.z >= b.minZ - 0.05 &&
      pos.z <= b.maxZ + 0.05 &&
      pos.y >= b.floorY - 0.4 &&
      pos.y <= b.ceilingY + 0.2
    ) {
      const area = (b.maxX - b.minX) * (b.maxZ - b.minZ);
      if (area < matchedArea) {
        matchedArea = area;
        matchedRoom = room;
      }
    }
  }

  if (matchedRoom) {
    return {
      floorId: activeFloor.id,
      floorName: activeFloor.displayName,
      floorFolder: activeFloor.folderName,
      roomId: matchedRoom.id,
      roomName: matchedRoom.displayName,
      roomFolder: matchedRoom.folderName,
      roomStatus: matchedRoom.status,
    };
  }

  // 4. If standing right at a stair entry/exit on the floor slab, report stair if matched
  if (onStair) {
    return {
      floorId: activeFloor.id,
      floorName: activeFloor.displayName,
      floorFolder: activeFloor.folderName,
      roomId: onStair.stair.id,
      roomName: onStair.stair.displayName ?? 'Cầu thang',
      roomFolder: onStair.stair.folderName ?? 'cauthang',
      roomStatus: 'done',
    };
  }

  // 5. Fallback: closest room center on activeFloor
  let fallbackRoom: TourRoomSpec | null = null;
  let bestDist = Infinity;
  for (const room of activeFloor.rooms) {
    const cx = (room.bounds.minX + room.bounds.maxX) * 0.5;
    const cz = (room.bounds.minZ + room.bounds.maxZ) * 0.5;
    const d = Math.hypot(pos.x - cx, pos.z - cz);
    if (d < bestDist) {
      bestDist = d;
      fallbackRoom = room;
    }
  }

  return {
    floorId: activeFloor.id,
    floorName: activeFloor.displayName,
    floorFolder: activeFloor.folderName,
    roomId: fallbackRoom?.id ?? null,
    roomName: fallbackRoom?.displayName ?? activeFloor.displayName,
    roomFolder: fallbackRoom?.folderName ?? activeFloor.folderName,
    roomStatus: fallbackRoom?.status ?? null,
  };
}

/**
 * Returns the desired set of loaded floor IDs: always includes `activeFloorId`, plus at most ONE
 * adjacent floor when the player is near or traversing a connecting staircase.
 */
export function computeDesiredLoadedFloors(
  manifest: TourManifest,
  pos: Vec3Pos,
  activeFloorId: string,
  currentlyLoadedIds: ReadonlySet<string>,
): string[] {
  const desired = [activeFloorId];
  const activeFloor = manifest.floors.find((f) => f.id === activeFloorId);
  if (!activeFloor) return desired;

  let bestAdjacentId: string | null = null;
  let bestDist = Infinity;

  for (const floor of manifest.floors) {
    for (const stair of floor.stairs) {
      const ramps = extractStairRamps(stair, floor.id);
      for (const entry of ramps) {
        const sourceId = entry.ownerFloorId;
        const targetId = entry.targetFloorId;
        if (!targetId || sourceId === targetId) continue;

        let adjacentId: string | null = null;
        if (sourceId === activeFloorId) {
          adjacentId = targetId;
        } else if (targetId === activeFloorId) {
          adjacentId = sourceId;
        }
        if (!adjacentId || !manifest.floors.some((f) => f.id === adjacentId)) continue;

        const r = entry.ramp;
        const clampedX = Math.max(r.minX, Math.min(pos.x, r.maxX));
        const clampedZ = Math.max(r.minZ, Math.min(pos.z, r.maxZ));
        const horizDist = Math.hypot(pos.x - clampedX, pos.z - clampedZ);
        const minRampY = Math.min(r.yStart, r.yEnd);
        const maxRampY = Math.max(r.yStart, r.yEnd);
        const vertDist = pos.y < minRampY ? minRampY - pos.y : pos.y > maxRampY ? pos.y - maxRampY : 0;

        // Hysteresis: load at 1.1m horizontal, keep loaded until 1.7m away to prevent thrashing.
        const isAlreadyLoaded = currentlyLoadedIds.has(adjacentId);
        const maxHoriz = isAlreadyLoaded ? 1.7 : 1.1;
        const maxVert = isAlreadyLoaded ? 0.9 : 0.65;

        // Also ensure we are near the end of the ramp connected to our current elevation!
        const nearestRampY = sampleRampY(r, clampedX, clampedZ) ?? minRampY;
        const elevationGap = Math.abs(nearestRampY - pos.y);

        if (horizDist <= maxHoriz && vertDist <= maxVert && elevationGap <= 1.2) {
          const score = horizDist + elevationGap * 0.5;
          if (score < bestDist) {
            bestDist = score;
            bestAdjacentId = adjacentId;
          }
        }
      }
    }
  }

  if (bestAdjacentId) {
    desired.push(bestAdjacentId);
  }
  return desired;
}
