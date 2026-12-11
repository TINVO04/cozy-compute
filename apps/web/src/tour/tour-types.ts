/**
 * Manifest schema & shared types for the Cozy Compute client-side 3D Building Tour (`/tour`).
 *
 * COORDINATE SYSTEM (unified across blueprint_spec.json, Python asset builders, and Three.js):
 * - Right-handed Y-up, 1 unit = 1 meter.
 * - X: 0 .. 5.0 m (left to right when looking from the front entrance toward the back).
 * - Y: vertical elevation (Floor 1 = 0.0, Floor 2 = 3.4, Floor 3 = 6.8).
 * - Z: 0.0 (back exterior wall) -> 14.8 m (Floor 1 front) / 15.6 m (Floor 2 & 3 front).
 *
 * CAMERA ORIENTATION (`TourSpawn`):
 * - `x, y, z`: player FOOT position in world meters (camera eye sits at `y + eyeHeight`, default 1.6 m).
 * - `yaw` (radians, Three.js YXZ order):
 *     0          -> look toward -Z (from front entrance toward back)
 *     Math.PI    -> look toward +Z (from back toward front entrance)
 *    -Math.PI/2  -> look toward +X (right)
 *    +Math.PI/2  -> look toward -X (left)
 *   Forward vector = (-cos(pitch) * sin(yaw), sin(pitch), -cos(pitch) * cos(yaw)).
 * - `pitch` (radians): clamped to [-82°, +82°]; positive looks up, negative looks down.
 *
 * UV RECT CONVENTION (`UvRect`):
 * - `[u0, v0, u1, v1]` in normalized IMAGE-SPACE coordinates (origin TOP-LEFT, matching OpenCV/Pillow):
 *   - `u0` = left edge (`px / width`), `u1` = right edge (`(px + pw) / width`)
 *   - `v0` = top edge (`py / height`), `v1` = bottom edge (`(py + ph) / height`)
 * - `FloorBuilder` converts image-space `v` into Three.js `uv.y = 1 - v` (with `texture.flipY = true`),
 *   so `(u0, v0)` always maps to the TOP-LEFT corner of the upright 3D surface and `(u1, v1)` to BOTTOM-RIGHT.
 */

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

/** Normalized image-space UV rectangle `[u0, v0, u1, v1]` with TOP-LEFT origin (0, 0). */
export type UvRect = [number, number, number, number];

export type BoxFace = 'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz';

export type RoomStatus = 'done' | 'partial' | 'missing';

export interface TourSpawn {
  /** Foot X coordinate in meters. */
  x: number;
  /** Foot Y coordinate in meters (e.g. 0.0 on Floor 1, 3.4 on Floor 2, 6.8 on Floor 3). */
  y: number;
  /** Foot Z coordinate in meters. */
  z: number;
  /** Horizontal camera yaw in radians (0 = -Z, PI = +Z, -PI/2 = +X, +PI/2 = -X). */
  yaw: number;
  /** Vertical camera pitch in radians (positive = up, negative = down). */
  pitch: number;
  /** Optional vertical camera FOV in degrees (defaults to 65). */
  fov?: number;
}

export interface RoomBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  floorY: number;
  ceilingY: number;
}

export interface AabbCollider {
  id?: string;
  minX: number;
  maxX: number;
  /** Defaults to enclosing room `floorY` (or floor `elevationY`) if omitted. */
  minY?: number;
  /** Defaults to enclosing room `ceilingY` (or `elevationY + ceilingHeight`) if omitted. */
  maxY?: number;
  minZ: number;
  maxZ: number;
}

export interface ResolvedAabbCollider {
  id?: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface WallOpeningSpec {
  /** Start distance in meters measured from wall `start` toward `end`. */
  startDist: number;
  /** End distance in meters measured from wall `start` toward `end`. */
  endDist: number;
  /** Bottom edge of opening in meters ABOVE the wall's `yMin` (e.g. 0 for door, 0.9 for window). */
  bottomOffset: number;
  /** Top edge of opening in meters ABOVE the wall's `yMin` (e.g. 2.1 for door, 2.2 for window). */
  topOffset: number;
}

export interface TourMeshBase {
  id?: string;
  /**
   * Optional standalone WebP texture URL (e.g. `/tour/tang1/phong-le-tan/floor_wood.webp`).
   * - When omitted, uses the enclosing room's (or stair's) packed `atlas` texture.
   * - When provided, supports hardware `RepeatWrapping` via `repeat` or `tileSize`.
   */
  texture?: string;
  /** Normalized image-space UV rect `[u0, v0, u1, v1]` (top-left origin). Defaults to `[0, 0, 1, 1]`. */
  uv?: UvRect;
  /** Flip horizontal UV (`u0 <-> u1`). */
  flipU?: boolean;
  /** Flip vertical UV (`v0 <-> v1`). */
  flipV?: boolean;
  /** Rotate UV patch clockwise in 90-degree increments. */
  uvRotation?: 0 | 90 | 180 | 270;
  /** Explicit `[repeatU, repeatV]` tiling count (only for standalone `texture`). */
  repeat?: Vec2;
  /** World-space tile dimensions `[widthMeters, heightMeters]` for distortion-free standalone tiling. */
  tileSize?: Vec2;
  /** Optional subtle hex tint multiplier (default `#ffffff`). NEVER use flat color instead of real photos. */
  color?: string;
  /** Render both sides of triangles (default `false` for closed boxes/walls, optional for thin panels). */
  doubleSide?: boolean;
  /** Optional transparency for clear architectural glass panels (default `false`). */
  transparent?: boolean;
  /** Opacity in `0..1` when `transparent: true` (default `1`). */
  opacity?: number;
  /** Explicit depth-buffer write override (defaults to `!transparent`; use `false` for clear glass). */
  depthWrite?: boolean;
  /** Optional Three.js renderOrder override (defaults to `2` for transparent glass, `0` for opaque). */
  renderOrder?: number;
  /** Opt out of baked directional/AO vertex shading (e.g. emissive lamps, skylights, bright signage). */
  unshaded?: boolean;
  /** Set `false` to opt out of scene distance fog (e.g. sky domes, distant horizon). Default `true`. */
  fog?: boolean;
}

export interface TourBoxMeshSpec extends TourMeshBase {
  kind: 'box';
  /** Exact axis-aligned bounds `[minX, minY, minZ, maxX, maxY, maxZ]`. Preferred for architecture & boxes. */
  bounds?: [number, number, number, number, number, number];
  /** Center position `[x, y, z]` (used with `size` when `bounds` is not specified). */
  position?: Vec3;
  /** Box extents `[widthX, heightY, depthZ]` (used with `position`). */
  size?: Vec3;
  /** Optional Euler rotation `[rx, ry, rz]` in radians (YXZ order). */
  rotation?: Vec3;
  /** Convenience Y-axis rotation in radians (ignored if `rotation` is set). */
  rotationY?: number;
  /** Per-face UV overrides. Pass `null` for a face to omit its triangles entirely. */
  faceUvs?: Partial<Record<BoxFace, UvRect | null>>;
  /** Optional list of hidden faces to omit from geometry (saves triangles). */
  hiddenFaces?: BoxFace[];
}

export interface TourQuadMeshSpec extends TourMeshBase {
  kind: 'quad';
  /**
   * 4 corners in exact order `[topLeft, topRight, bottomRight, bottomLeft]` as viewed from the front side.
   * Front normal points toward the viewer looking at `[TL, TR, BR, BL]`.
   */
  corners: [Vec3, Vec3, Vec3, Vec3];
}

export interface TourPlaneMeshSpec extends TourMeshBase {
  kind: 'plane';
  /** Center `[x, y, z]` of the plane. */
  position: Vec3;
  /** `[width, height]` in meters (local XY before rotation). */
  size: Vec2;
  /** Optional Euler rotation `[rx, ry, rz]` in radians. Default faces `+Z`. */
  rotation?: Vec3;
  /** Convenience Y-axis rotation in radians. */
  rotationY?: number;
}

export interface TourWallMeshSpec extends TourMeshBase {
  kind: 'wall';
  /** Start point `[x0, z0]` on the horizontal plane. */
  start: Vec2;
  /** End point `[x1, z1]` on the horizontal plane. */
  end: Vec2;
  /** Bottom world Y coordinate in meters. */
  yMin: number;
  /** Top world Y coordinate in meters. */
  yMax: number;
  /**
   * Wall thickness in meters (optional, default `0` = flat wall surface).
   * When `> 0`, extrudes symmetrically along the wall normal and caps top/bottom/opening jambs.
   */
  thickness?: number;
  /**
   * Which side is visible when `thickness` is 0 (`start -> end` direction):
   * - `'left'`: normal is `(+dz, -dx)` normalized (left side when walking from `start` to `end`)
   * - `'right'`: normal is `(-dz, +dx)` normalized (right side when walking from `start` to `end`)
   * - `'both'`: emits double-sided geometry
   * Default: `'left'`.
   */
  facing?: 'left' | 'right' | 'both';
  /** Rectangular door/window cutouts punched cleanly through the wall. */
  openings?: WallOpeningSpec[];
}

export interface TourRampMeshSpec extends TourMeshBase {
  kind: 'ramp';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  yStart: number;
  yEnd: number;
  axis: 'x' | 'z';
  direction: 1 | -1;
  /** Slab thickness underneath the sloped top surface in meters (default `0.15`). */
  thickness?: number;
}

export interface TourCylinderMeshSpec extends TourMeshBase {
  kind: 'cylinder';
  /** Center `[x, y, z]` of the cylinder. */
  position: Vec3;
  radiusTop: number;
  /** Defaults to `radiusTop`. */
  radiusBottom?: number;
  height: number;
  /** Radial tessellation segments (default `12`, capped at `24` to stay within triangle budget). */
  radialSegments?: number;
  rotation?: Vec3;
  openEnded?: boolean;
}

export type TourMeshSpec =
  | TourBoxMeshSpec
  | TourQuadMeshSpec
  | TourPlaneMeshSpec
  | TourWallMeshSpec
  | TourRampMeshSpec
  | TourCylinderMeshSpec;

/**
 * Alpha-tested planar cutout for complex props (CNC lattice screen, altar, water jugs,
 * staircase balustrades, wall fans, floral mirrors, hanging brooms).
 */
export interface TourCutoutSpec {
  id?: string;
  /** Transparent WebP texture path (e.g. `/tour/tang1/phong-le-tan/cnc_screen.webp`). */
  texture: string;
  /** Optional exact 4 corners `[topLeft, topRight, bottomRight, bottomLeft]` as viewed from front. */
  corners?: [Vec3, Vec3, Vec3, Vec3];
  /** Bottom-center `[x, yBottom, z]` (used when `corners` is omitted). */
  position?: Vec3;
  /** Width in meters (used with `position`). */
  width?: number;
  /** Height in meters (used with `position`). */
  height?: number;
  /** Rotation around Y axis in radians (used with `position`, default `0`, facing `+Z`). */
  rotationY?: number;
  /** Optional full Euler rotation `[rx, ry, rz]` in radians (overrides `rotationY`). */
  rotation?: Vec3;
  /** Optional UV rect `[u0, v0, u1, v1]` in image-space (default `[0, 0, 1, 1]`). */
  uv?: UvRect;
  /** Alpha cutoff threshold (default `0.4`). Set `0` with `transparent: true` for translucent glass. */
  alphaTest?: number;
  /** Default `true`. */
  transparent?: boolean;
  /** Default `true`. */
  doubleSide?: boolean;
  /** Default `1`. */
  opacity?: number;
}

export interface StairRampSpec {
  id?: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  yStart: number;
  yEnd: number;
  axis: 'x' | 'z';
  direction: 1 | -1;
  sourceFloorId?: string;
  targetFloorId?: string;
}

export interface TourStairSpec extends StairRampSpec {
  id: string;
  folderName?: string;
  displayName?: string;
  atlas?: string;
  /** Optional extra walkable ramp/mid-landing segments grouped under this staircase. */
  ramps?: StairRampSpec[];
  /** Visual stair steps, risers, side walls, soffits, handrails. */
  meshes?: TourMeshSpec[];
  /** Alpha-cutout wooden balustrades / newel posts / signs. */
  cutouts?: TourCutoutSpec[];
  /** Stairwell side rail / wall colliders. */
  colliders?: AabbCollider[];
}

export type PortalInteractionMode = 'auto' | 'interact';

export interface TourPortalSpec {
  id: string;
  label: string;
  triggerBounds: AabbCollider;
  targetFloorId: string;
  targetRoomId?: string;
  targetSpawn: TourSpawn;
  /** `'auto'` teleports immediately on entry (default); `'interact'` requires `[E]` / tap. */
  interactionMode?: PortalInteractionMode;
  /** Prompt text shown in the interactive `[E]` HUD pill (falls back to `label`). */
  promptText?: string;
  /** Horizontal expansion radius (meters) around `triggerBounds` for silent HTTP prefetch (default `10`). */
  prefetchRadius?: number;
}

/**
 * Real-time planar mirror powered by Three.js `Reflector`.
 *
 * ORIENTATION (`rotationY`):
 * - `0`          -> reflective face points toward `+Z`
 * - `Math.PI`    -> reflective face points toward `-Z`
 * - `+Math.PI/2` -> reflective face points toward `+X`
 * - `-Math.PI/2` -> reflective face points toward `-X`
 */
export interface TourMirrorSpec {
  id: string;
  /** World-space center of mirror glass `[x, y, z]`. */
  position: Vec3;
  /** Mirror glass width in meters. */
  width: number;
  /** Mirror glass height in meters. */
  height: number;
  /** Y rotation in radians (`0` = `+Z`, `Math.PI` = `-Z`, `+Math.PI/2` = `+X`, `-Math.PI/2` = `-X`). */
  rotationY: number;
  /** `'rect'` (bathroom mirrors) or `'arch'` (semicircular-top arched mirror). Default `'rect'`. */
  shape?: 'rect' | 'arch';
  /** Subtle silver-glass tint hex multiplier (default `'#d6dfe3'`). */
  tint?: string;
  /** Reflection render-target resolution in pixels (default `512`). */
  textureSize?: number;
  /** Max player distance (m) to update live reflection (default `9.5`). */
  maxDistance?: number;
}

/**
 * Proximity-triggered swinging door leaf (e.g. double storefront glass entrance doors).
 *
 * HINGE ROTATION CONVENTION (right-handed Y-up; +X right, +Z outside/front, -Z inside/back):
 * - Left door leaf (hinge at left X, leaf extends +X toward center): `closedAngle: 0`, `openAngle: +1.48` (+85°) swings INWARD (-Z).
 * - Right door leaf (hinge at right X, leaf extends -X toward center): `closedAngle: 0`, `openAngle: -1.48` (-85°) swings INWARD (-Z).
 */
export interface TourAnimatedDoorSpec {
  id: string;
  /** World-space hinge pivot point `[x, y, z]` around which this door leaf rotates on the Y axis. */
  pivot: Vec3;
  /** Y-rotation in radians when closed (default `0`). */
  closedAngle: number;
  /** Y-rotation in radians when open (e.g. `+1.48` for left leaf / `-1.48` for right leaf swinging inward -Z). */
  openAngle: number;
  /** World-space proximity trigger center `[x, y, z]` (e.g. doorway center `[2.5, 0, 14.8]`). */
  triggerCenter: Vec3;
  /** Horizontal proximity distance in meters to trigger smooth opening (e.g. `2.0`). */
  triggerRadius: number;
  /** Optional angular swing speed in radians/sec (default `4.2`). */
  speedRadPerSec?: number;
  /** Optional atlas texture URL fallback for meshes on this door leaf. */
  atlas?: string;
  /**
   * Door leaf meshes (glass pane, aluminum frame rails, chrome handle).
   * By default (`localSpace` omitted/false), authored in WORLD-SPACE coordinates in the CLOSED pose;
   * `FloorBuilder` translates vertices around `pivot` automatically.
   */
  meshes: TourMeshSpec[];
  /** Optional alpha-cutout decals/handles attached to the door leaf. */
  cutouts?: TourCutoutSpec[];
  /** Set `true` only if `meshes`/`cutouts` are already in pivot-local coordinates. Default `false`. */
  localSpace?: boolean;
}

export interface TourRoomSpec {
  id: string;
  /** Exact source folder name in `vietdevpro/` (e.g. `tang1`, `tang2`, `tang3`, `cauthang`). */
  folderName: string;
  displayName: string;
  bounds: RoomBounds;
  status: RoomStatus;
  /** Optional Vietnamese note explaining partial/missing status. */
  statusNote?: string;
  /** Primary reference photo path (e.g. `vietdevpro/tang1/cửa nhìn vào.jpg`). */
  mainPhoto: string;
  sourcePhotos?: string[];
  spawn: TourSpawn;
  /** Optional packed room WebP texture atlas URL (<= 2048x2048). */
  atlas?: string;
  meshes: TourMeshSpec[];
  cutouts: TourCutoutSpec[];
  colliders: AabbCollider[];
  /** Optional real-time planar mirrors (`Reflector`) mounted inside this room. */
  mirrors?: TourMirrorSpec[];
}

export interface TourFloorSpec {
  id: string;
  /** Exact folder name in `vietdevpro/` (`tang1`, `tang2`, `tang3`). */
  folderName: string;
  displayName: string;
  elevationY: number;
  ceilingHeight: number;
  slabThickness?: number;
  /** Optional lazy-loaded floor chunk JSON URL (e.g. `/tour-dntu/interiors/nt-thu-vien-c.json`). */
  dataUrl?: string;
  /** Optional sky/background hex color override for this floor (e.g. `#74B8E4`). */
  skyColor?: string;
  /** Optional per-floor walking speed in meters/second (overrides manifest default). */
  walkSpeed?: number;
  /** Optional per-floor sprinting speed in meters/second (overrides manifest default). */
  sprintSpeed?: number;
  /** Optional per-floor perspective camera far clipping distance in meters. */
  cameraFar?: number;
  /** Optional per-floor fog color (`null` explicitly disables manifest distance fog for indoor spaces). */
  fogColor?: string | null;
  /** Optional per-floor fog start distance in meters. */
  fogNear?: number;
  /** Optional per-floor fog end distance in meters. */
  fogFar?: number;
  /** Optional grouping heading for `[M]` drawer (e.g. `"Khuôn Viên Ngoài Trời"`, `"Nội Thất Từng Tòa Nhà"`). */
  groupLabel?: string;
  /** Marks the entire floor/zone as an outdoor sunlit space for baked daylight shading. */
  exterior?: boolean;
  spawn: TourSpawn;
  rooms: TourRoomSpec[];
  stairs: TourStairSpec[];
  colliders: AabbCollider[];
  portals?: TourPortalSpec[];
  /** Optional proximity-triggered animated swinging doors mounted on this floor. */
  animatedDoors?: TourAnimatedDoorSpec[];
  /** Optional floor-level real-time planar mirrors (`Reflector`). */
  mirrors?: TourMirrorSpec[];
}

/**
 * Lazy-loaded floor geometry & collision chunk payload fetched on demand via `TourFloorSpec.dataUrl`.
 * After GPU upload, `TourEngine` discards `meshes`, `cutouts`, `animatedDoors`, and `mirrors` from JS RAM
 * and retains only lightweight collision/navigation metadata while the floor is mounted.
 */
export interface TourFloorChunkPayload {
  rooms: TourRoomSpec[];
  stairs: TourStairSpec[];
  colliders: AabbCollider[];
  portals?: TourPortalSpec[];
  animatedDoors?: TourAnimatedDoorSpec[];
  mirrors?: TourMirrorSpec[];
}

export interface TourManifest {
  version: number;
  buildingName: string;
  /** Optional custom Vietnamese subtitle displayed on the welcome overlay. */
  subtitle?: string;
  /** Optional custom label for the floor/zone picker button (defaults to `Chọn tầng / phòng`). */
  menuButtonLabel?: string;
  /** Optional daytime sky background hex color (e.g. `#74B8E4`). Defaults to `#d8dee6`. */
  skyColor?: string;
  /** Optional perspective camera far clipping distance in meters (defaults to `125`). */
  cameraFar?: number;
  /** Optional walking speed in meters/second (defaults to `1.45`). */
  walkSpeed?: number;
  /** Optional sprinting speed in meters/second (defaults to `2.45`). */
  sprintSpeed?: number;
  /** Optional subtle outdoor distance fog color (hex). */
  fogColor?: string;
  /** Optional fog start distance in meters. */
  fogNear?: number;
  /** Optional fog end distance in meters. */
  fogFar?: number;
  eyeHeight?: number;
  playerRadius?: number;
  defaultFloorId: string;
  defaultRoomId?: string;
  floors: TourFloorSpec[];
}

export interface ActivePortalPrompt {
  id: string;
  label: string;
  promptText: string;
  targetFloorId: string;
}

export interface TourTelemetry {
  fps: number;
  drawCalls: number;
  triangles: number;
  textures: number;
  geometries: number;
  currentFloorId: string;
  currentFloorName: string;
  currentFloorFolder: string;
  currentRoomId: string | null;
  currentRoomName: string;
  currentRoomFolder: string;
  currentRoomStatus: RoomStatus | null;
  playerPos: { x: number; y: number; z: number };
  cameraYaw: number;
  cameraPitch: number;
  loadedFloors: string[];
  pointerLocked: boolean;
  activePortal: ActivePortalPrompt | null;
}

export interface TourDoorDebugState {
  id: string;
  angle: number;
  targetAngle: number;
  openness: number;
  isOpen: boolean;
}

export interface TourDebugApi {
  getState: () => TourTelemetry;
  getManifest: () => TourManifest | null;
  getDoors: () => TourDoorDebugState[];
  setDoorOverride: (doorId: string, mode: 'open' | 'closed' | 'auto') => void;
  teleportToRoom: (floorId: string, roomId: string) => Promise<boolean>;
  teleportToFloor: (floorId: string) => Promise<boolean>;
  setPose: (pose: { x: number; y: number; z: number; yaw?: number; pitch?: number; fov?: number }) => void;
  setLook: (yaw: number, pitch: number) => void;
  stepMove: (input: { forward?: number; right?: number; sprint?: boolean; dt?: number; steps?: number }) => {
    x: number;
    y: number;
    z: number;
    floorId: string;
    roomId: string | null;
  };
  setKeys: (keys: Partial<Record<'forward' | 'backward' | 'left' | 'right' | 'sprint', boolean>>) => void;
  waitForLoaded: () => Promise<string[]>;
  renderFrame: () => void;
  triggerPortal: () => Promise<boolean>;
  getMemoryStats: () => {
    textures: number;
    geometries: number;
    loadedFloors: string[];
    hydratedChunks: number;
  };
}

declare global {
  interface Window {
    __TOUR_DEBUG__?: TourDebugApi;
  }
}

export const DEFAULT_EYE_HEIGHT = 1.6;
export const DEFAULT_PLAYER_RADIUS = 0.25;
export const DEFAULT_FOV = 65;

/**
 * Validates and normalizes raw JSON loaded from `/tour/manifest.json`.
 * Throws a descriptive Error if required top-level fields are missing or malformed.
 */
export function parseTourManifest(raw: unknown): TourManifest {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Manifest tour phải là đối tượng JSON hợp lệ.');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.floors) || obj.floors.length === 0) {
    throw new Error('Manifest tour thiếu danh sách tầng (floors).');
  }

  const floors: TourFloorSpec[] = obj.floors.map((fRaw, fi) => {
    if (!fRaw || typeof fRaw !== 'object') {
      throw new Error(`Tầng #${fi} không hợp lệ.`);
    }
    const f = fRaw as Record<string, unknown>;
    const id = requireString(f.id, `floors[${fi}].id`);
    const folderName = requireString(f.folderName, `floors[${fi}].folderName`);
    const displayName = requireString(f.displayName, `floors[${fi}].displayName`);
    const elevationY = requireNumber(f.elevationY, `floors[${fi}].elevationY`);
    const ceilingHeight = requireNumber(f.ceilingHeight, `floors[${fi}].ceilingHeight`);
    const spawn = parseSpawn(f.spawn, `floors[${fi}].spawn`);

    const rooms = parseRooms(Array.isArray(f.rooms) ? f.rooms : [], folderName, `floors[${fi}].rooms`);
    const stairs = Array.isArray(f.stairs) ? (f.stairs as TourStairSpec[]) : [];
    const colliders = Array.isArray(f.colliders) ? (f.colliders as AabbCollider[]) : [];
    const portals = Array.isArray(f.portals)
      ? f.portals.map((p, pi) => parsePortal(p, `floors[${fi}].portals[${pi}]`))
      : undefined;
    const animatedDoors = Array.isArray(f.animatedDoors)
      ? (f.animatedDoors as TourAnimatedDoorSpec[])
      : undefined;
    const mirrors = Array.isArray(f.mirrors) ? (f.mirrors as TourMirrorSpec[]) : undefined;
    const fogColor: string | null | undefined =
      f.fogColor === null
        ? null
        : typeof f.fogColor === 'string' && f.fogColor.length > 0
          ? f.fogColor
          : undefined;

    return {
      id,
      folderName,
      displayName,
      elevationY,
      ceilingHeight,
      slabThickness: typeof f.slabThickness === 'number' ? f.slabThickness : 0.2,
      dataUrl: typeof f.dataUrl === 'string' && f.dataUrl.length > 0 ? f.dataUrl : undefined,
      skyColor: typeof f.skyColor === 'string' && f.skyColor.length > 0 ? f.skyColor : undefined,
      walkSpeed:
        typeof f.walkSpeed === 'number' && Number.isFinite(f.walkSpeed) && f.walkSpeed >= 0.5
          ? Math.min(12, f.walkSpeed)
          : undefined,
      sprintSpeed:
        typeof f.sprintSpeed === 'number' && Number.isFinite(f.sprintSpeed) && f.sprintSpeed >= 1
          ? Math.min(20, f.sprintSpeed)
          : undefined,
      cameraFar:
        typeof f.cameraFar === 'number' && Number.isFinite(f.cameraFar) && f.cameraFar >= 20
          ? Math.min(1200, f.cameraFar)
          : undefined,
      fogColor,
      fogNear:
        typeof f.fogNear === 'number' && Number.isFinite(f.fogNear) && f.fogNear >= 5 ? f.fogNear : undefined,
      fogFar:
        typeof f.fogFar === 'number' && Number.isFinite(f.fogFar) && f.fogFar > 10 ? f.fogFar : undefined,
      groupLabel: typeof f.groupLabel === 'string' && f.groupLabel.length > 0 ? f.groupLabel : undefined,
      exterior: typeof f.exterior === 'boolean' ? f.exterior : undefined,
      spawn,
      rooms,
      stairs,
      colliders,
      portals,
      animatedDoors,
      mirrors,
    };
  });

  const defaultFloorId =
    typeof obj.defaultFloorId === 'string' && floors.some((fl) => fl.id === obj.defaultFloorId)
      ? obj.defaultFloorId
      : floors[0]!.id;

  return {
    version: typeof obj.version === 'number' ? obj.version : 1,
    buildingName:
      typeof obj.buildingName === 'string' && obj.buildingName.length > 0
        ? obj.buildingName
        : 'Tham quan tòa nhà 3D',
    subtitle: typeof obj.subtitle === 'string' && obj.subtitle.length > 0 ? obj.subtitle : undefined,
    menuButtonLabel:
      typeof obj.menuButtonLabel === 'string' && obj.menuButtonLabel.length > 0
        ? obj.menuButtonLabel
        : undefined,
    skyColor: typeof obj.skyColor === 'string' && obj.skyColor.length > 0 ? obj.skyColor : undefined,
    cameraFar:
      typeof obj.cameraFar === 'number' && Number.isFinite(obj.cameraFar) && obj.cameraFar >= 50
        ? Math.min(1200, obj.cameraFar)
        : undefined,
    walkSpeed:
      typeof obj.walkSpeed === 'number' && Number.isFinite(obj.walkSpeed) && obj.walkSpeed >= 0.5
        ? Math.min(12, obj.walkSpeed)
        : undefined,
    sprintSpeed:
      typeof obj.sprintSpeed === 'number' && Number.isFinite(obj.sprintSpeed) && obj.sprintSpeed >= 1
        ? Math.min(20, obj.sprintSpeed)
        : undefined,
    fogColor: typeof obj.fogColor === 'string' && obj.fogColor.length > 0 ? obj.fogColor : undefined,
    fogNear:
      typeof obj.fogNear === 'number' && Number.isFinite(obj.fogNear) && obj.fogNear >= 10
        ? obj.fogNear
        : undefined,
    fogFar:
      typeof obj.fogFar === 'number' && Number.isFinite(obj.fogFar) && obj.fogFar > 20
        ? obj.fogFar
        : undefined,
    eyeHeight: typeof obj.eyeHeight === 'number' && obj.eyeHeight > 0.5 ? obj.eyeHeight : DEFAULT_EYE_HEIGHT,
    playerRadius:
      typeof obj.playerRadius === 'number' && obj.playerRadius > 0.05
        ? obj.playerRadius
        : DEFAULT_PLAYER_RADIUS,
    defaultFloorId,
    defaultRoomId: typeof obj.defaultRoomId === 'string' ? obj.defaultRoomId : undefined,
    floors,
  };
}

/**
 * Validates and normalizes raw JSON loaded from a lazy floor chunk (`TourFloorSpec.dataUrl`).
 * Throws a descriptive Error if the payload is malformed.
 */
export function parseTourFloorChunk(raw: unknown): TourFloorChunkPayload {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Dữ liệu chunk tầng phải là đối tượng JSON hợp lệ.');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.rooms)) {
    throw new Error('Chunk tầng thiếu danh sách phòng (rooms).');
  }
  const fallbackFolder =
    typeof obj.folderName === 'string' && obj.folderName.length > 0
      ? obj.folderName
      : typeof obj.id === 'string' && obj.id.length > 0
        ? obj.id
        : 'interior';
  const rooms = parseRooms(obj.rooms, fallbackFolder, 'chunk.rooms');
  const stairs = Array.isArray(obj.stairs) ? (obj.stairs as TourStairSpec[]) : [];
  const colliders = Array.isArray(obj.colliders) ? (obj.colliders as AabbCollider[]) : [];
  const portals = Array.isArray(obj.portals)
    ? obj.portals.map((p, pi) => parsePortal(p, `chunk.portals[${pi}]`))
    : undefined;
  const animatedDoors = Array.isArray(obj.animatedDoors)
    ? (obj.animatedDoors as TourAnimatedDoorSpec[])
    : undefined;
  const mirrors = Array.isArray(obj.mirrors) ? (obj.mirrors as TourMirrorSpec[]) : undefined;

  return {
    rooms,
    stairs,
    colliders,
    portals,
    animatedDoors,
    mirrors,
  };
}

export interface InitialTourTarget {
  floorId: string;
  roomId?: string;
  spawn: TourSpawn;
}

/**
 * Resolves the initial spawn floor & room from URL query params (`?room=...&floor=...`)
 * falling back cleanly to `manifest.defaultFloorId` / `manifest.defaultRoomId`.
 */
export function resolveInitialTourTarget(
  manifest: TourManifest,
  params: { floorId?: string | null; roomId?: string | null },
): InitialTourTarget {
  const reqFloor = params.floorId?.trim() || null;
  const reqRoom = params.roomId?.trim() || null;

  // 1. If both floor & room specified, try exact match first
  if (reqFloor && reqRoom) {
    const fl = manifest.floors.find((f) => f.id === reqFloor);
    const rm = fl?.rooms.find((r) => r.id === reqRoom);
    if (fl && rm) {
      return { floorId: fl.id, roomId: rm.id, spawn: rm.spawn };
    }
  }

  // 2. If room specified (with or without valid floor), search all floors for that room ID
  if (reqRoom) {
    for (const fl of manifest.floors) {
      const rm = fl.rooms.find((r) => r.id === reqRoom);
      if (rm) {
        return { floorId: fl.id, roomId: rm.id, spawn: rm.spawn };
      }
    }
  }

  // 3. If floor specified, use that floor's first room (or floor spawn)
  if (reqFloor) {
    const fl = manifest.floors.find((f) => f.id === reqFloor);
    if (fl) {
      const rm = fl.rooms[0];
      return { floorId: fl.id, roomId: rm?.id, spawn: rm?.spawn ?? fl.spawn };
    }
  }

  // 4. Default manifest target
  const defFloor = manifest.floors.find((f) => f.id === manifest.defaultFloorId) ?? manifest.floors[0]!;
  const defRoom =
    (manifest.defaultRoomId ? defFloor.rooms.find((r) => r.id === manifest.defaultRoomId) : undefined) ??
    defFloor.rooms[0];
  return {
    floorId: defFloor.id,
    roomId: defRoom?.id,
    spawn: defRoom?.spawn ?? defFloor.spawn,
  };
}

function requireString(v: unknown, label: string): string {
  if (typeof v !== 'string' || v.length === 0) {
    throw new Error(`Thiếu trường chuỗi bắt buộc: ${label}`);
  }
  return v;
}

function requireNumber(v: unknown, label: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new Error(`Thiếu trường số hợp lệ: ${label}`);
  }
  return v;
}

function parseSpawn(raw: unknown, label: string): TourSpawn {
  if (!raw || typeof raw !== 'object') {
    throw new Error(`Thiếu tọa độ spawn: ${label}`);
  }
  const s = raw as Record<string, unknown>;
  return {
    x: requireNumber(s.x, `${label}.x`),
    y: requireNumber(s.y, `${label}.y`),
    z: requireNumber(s.z, `${label}.z`),
    yaw: requireNumber(s.yaw, `${label}.yaw`),
    pitch: typeof s.pitch === 'number' && Number.isFinite(s.pitch) ? s.pitch : 0,
    fov: typeof s.fov === 'number' && s.fov >= 30 && s.fov <= 110 ? s.fov : undefined,
  };
}

function parseRoomBounds(raw: unknown, label: string): RoomBounds {
  if (!raw || typeof raw !== 'object') {
    throw new Error(`Thiếu giới hạn phòng: ${label}`);
  }
  const b = raw as Record<string, unknown>;
  return {
    minX: requireNumber(b.minX, `${label}.minX`),
    maxX: requireNumber(b.maxX, `${label}.maxX`),
    minZ: requireNumber(b.minZ, `${label}.minZ`),
    maxZ: requireNumber(b.maxZ, `${label}.maxZ`),
    floorY: requireNumber(b.floorY, `${label}.floorY`),
    ceilingY: requireNumber(b.ceilingY, `${label}.ceilingY`),
  };
}

function parseRooms(roomsRaw: unknown[], fallbackFolder: string, labelPrefix: string): TourRoomSpec[] {
  return roomsRaw.map((rRaw, ri) => {
    if (!rRaw || typeof rRaw !== 'object') {
      throw new Error(`Phòng ${labelPrefix}[${ri}] không hợp lệ.`);
    }
    const r = rRaw as Record<string, unknown>;
    const rId = requireString(r.id, `${labelPrefix}[${ri}].id`);
    const rFolder =
      typeof r.folderName === 'string' && r.folderName.length > 0 ? r.folderName : fallbackFolder;
    const rDisplay = requireString(r.displayName, `${labelPrefix}[${ri}].displayName`);
    const bounds = parseRoomBounds(r.bounds, `${labelPrefix}[${ri}].bounds`);
    const status: RoomStatus =
      r.status === 'done' || r.status === 'partial' || r.status === 'missing' ? r.status : 'partial';
    const mainPhoto = typeof r.mainPhoto === 'string' ? r.mainPhoto : '';
    const rSpawn = parseSpawn(r.spawn, `${labelPrefix}[${ri}].spawn`);

    return {
      id: rId,
      folderName: rFolder,
      displayName: rDisplay,
      bounds,
      status,
      statusNote: typeof r.statusNote === 'string' ? r.statusNote : undefined,
      mainPhoto,
      sourcePhotos: Array.isArray(r.sourcePhotos)
        ? r.sourcePhotos.filter((s): s is string => typeof s === 'string')
        : undefined,
      spawn: rSpawn,
      atlas: typeof r.atlas === 'string' && r.atlas.length > 0 ? r.atlas : undefined,
      meshes: Array.isArray(r.meshes) ? (r.meshes as TourMeshSpec[]) : [],
      cutouts: Array.isArray(r.cutouts) ? (r.cutouts as TourCutoutSpec[]) : [],
      colliders: Array.isArray(r.colliders) ? (r.colliders as AabbCollider[]) : [],
      mirrors: Array.isArray(r.mirrors) ? (r.mirrors as TourMirrorSpec[]) : undefined,
    };
  });
}

function parseAabbCollider(raw: unknown, label: string): AabbCollider {
  if (!raw || typeof raw !== 'object') {
    throw new Error(`Thiếu vùng va chạm / triggerBounds: ${label}`);
  }
  const c = raw as Record<string, unknown>;
  return {
    id: typeof c.id === 'string' && c.id.length > 0 ? c.id : undefined,
    minX: requireNumber(c.minX, `${label}.minX`),
    maxX: requireNumber(c.maxX, `${label}.maxX`),
    minY: typeof c.minY === 'number' && Number.isFinite(c.minY) ? c.minY : undefined,
    maxY: typeof c.maxY === 'number' && Number.isFinite(c.maxY) ? c.maxY : undefined,
    minZ: requireNumber(c.minZ, `${label}.minZ`),
    maxZ: requireNumber(c.maxZ, `${label}.maxZ`),
  };
}

function parsePortal(raw: unknown, label: string): TourPortalSpec {
  if (!raw || typeof raw !== 'object') {
    throw new Error(`Cổng chuyển tầng không hợp lệ: ${label}`);
  }
  const p = raw as Record<string, unknown>;
  const id = requireString(p.id, `${label}.id`);
  const pLabel = requireString(p.label, `${label}.label`);
  const triggerBounds = parseAabbCollider(p.triggerBounds, `${label}.triggerBounds`);
  const targetFloorId = requireString(p.targetFloorId, `${label}.targetFloorId`);
  const targetSpawn = parseSpawn(p.targetSpawn, `${label}.targetSpawn`);
  const interactionMode: PortalInteractionMode | undefined =
    p.interactionMode === 'interact' || p.interactionMode === 'auto' ? p.interactionMode : undefined;
  const promptText = typeof p.promptText === 'string' && p.promptText.length > 0 ? p.promptText : undefined;
  const prefetchRadius =
    typeof p.prefetchRadius === 'number' && Number.isFinite(p.prefetchRadius) && p.prefetchRadius >= 0
      ? p.prefetchRadius
      : undefined;

  return {
    id,
    label: pLabel,
    triggerBounds,
    targetFloorId,
    targetRoomId:
      typeof p.targetRoomId === 'string' && p.targetRoomId.length > 0 ? p.targetRoomId : undefined,
    targetSpawn,
    interactionMode,
    promptText,
    prefetchRadius,
  };
}
