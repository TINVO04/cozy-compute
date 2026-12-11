import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {
  BoxFace,
  TourAnimatedDoorSpec,
  TourBoxMeshSpec,
  TourCutoutSpec,
  TourCylinderMeshSpec,
  TourFloorSpec,
  TourMeshBase,
  TourMeshSpec,
  TourMirrorSpec,
  TourPlaneMeshSpec,
  TourQuadMeshSpec,
  TourRampMeshSpec,
  TourWallMeshSpec,
  UvRect,
  Vec2,
  Vec3,
} from './tour-types';

export interface BuiltAnimatedDoor {
  id: string;
  spec: TourAnimatedDoorSpec;
  pivotGroup: THREE.Group;
  currentAngle: number;
  targetAngle: number;
  override: 'open' | 'closed' | 'auto';
}

export interface BuiltMirror {
  id: string;
  spec: TourMirrorSpec;
  reflector: Reflector;
  dispose: () => void;
}

export interface MirrorBuildOptions {
  maxTextureSize?: number;
  multisample?: number;
  maxDistance?: number;
  maxVerticalDelta?: number;
  frameInterval?: number;
  closeFullRateDistance?: number;
  disableShadowsDuringReflection?: boolean;
}

export interface BuildFloorOptions {
  /** Optional mesh ID prefixes to omit when a caller replaces static tour meshes (e.g. interactive doors in Horror mode). */
  excludeMeshIdPrefixes?: readonly string[];
  /** Optional mirror tuning overrides (e.g. lightweight reflection passes in Horror mode without altering `/tour`). */
  mirrorOptions?: MirrorBuildOptions;
  /** When `true`, replace realtime `Reflector` mirrors with static glossy silver-tinted quads (zero extra render pass on mobile). */
  disableMirrors?: boolean;
}

export interface BuiltFloor {
  floorId: string;
  group: THREE.Group;
  animatedDoors: BuiltAnimatedDoor[];
  mirrors: BuiltMirror[];
  drawCallEstimate: number;
  triangleCount: number;
  textureCount: number;
  dispose: () => void;
}

const DEFAULT_DOOR_SPEED_RAD = 4.2;
const DEFAULT_MIRROR_TINT = '#d6dfe3';
const DEFAULT_MIRROR_TEX_SIZE = 512;
const DEFAULT_MIRROR_MAX_DISTANCE = 9.5;
const ARCH_MIRROR_SEGMENTS = 32;

/**
 * Appends a dev-only cache-busting query token (`?v=...` or `&v=...`) to `/tour/` asset URLs
 * so `manifest.json` and `.webp` atlases reload atomically on `F5` during development while
 * leaving production builds and `data:`/`blob:` URLs untouched.
 */
export function appendDevCacheBust(url: string, cacheBustToken?: string | number): string {
  if (cacheBustToken === undefined || cacheBustToken === '') return url;
  if (url.startsWith('data:') || url.startsWith('blob:')) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}v=${encodeURIComponent(String(cacheBustToken))}`;
}

/**
 * Linear-space physically calibrated mirror shader for Three.js 0.187 `Reflector`.
 * Replaces the stock `blendOverlay` shader (which blows out highlights when given bright
 * linear tints like `#d6dfe3` on `HalfFloatType` render targets) with clean linear
 * reflectance multiplication + subtle cool silver-glass sheen, matching `SRGBColorSpace` +
 * `NoToneMapping` rooms 1:1.
 */
const TOUR_MIRROR_SHADER = {
  name: 'TourMirrorShader',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;

    #include <common>
    #include <logdepthbuf_pars_vertex>

    void main() {
      vUv = textureMatrix * vec4( position, 1.0 );
      gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
      #include <logdepthbuf_vertex>
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    varying vec4 vUv;

    #include <logdepthbuf_pars_fragment>

    void main() {
      #include <logdepthbuf_fragment>
      vec4 base = texture2DProj( tDiffuse, vUv );
      vec3 reflected = base.rgb * color + vec3( 0.008, 0.011, 0.013 );
      gl_FragColor = vec4( reflected, 1.0 );
      #include <colorspace_fragment>
    }
  `,
};

/** Prevents recursive mirror-in-mirror render passes across all mounted reflectors. */
let isRenderingMirrorReflection = false;
const TMP_MIRROR_WORLD_POS = new THREE.Vector3();
const TMP_CAMERA_WORLD_POS = new THREE.Vector3();
const TMP_MIRROR_ROT_MAT = new THREE.Matrix4();
const TMP_MIRROR_NORMAL = new THREE.Vector3();
const TMP_MIRROR_VIEW = new THREE.Vector3();

/**
 * Builds planar mirror geometry centered at `(0, 0, 0)` facing `+Z`:
 * - `'rect'`: standard `PlaneGeometry(width, height)`
 * - `'arch'`: straight vertical sides with a 32-segment semicircular arch top (`radius = min(w/2, h/2)`)
 */
export function buildMirrorGeometry(
  spec: Pick<TourMirrorSpec, 'width' | 'height' | 'shape'>,
): THREE.BufferGeometry {
  const w = Math.max(0.05, spec.width);
  const h = Math.max(0.05, spec.height);

  if (spec.shape === 'arch') {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const r = Math.min(hw, hh);
    const archCenterY = hh - r;

    const shape = new THREE.Shape();
    shape.moveTo(-hw, -hh);
    shape.lineTo(hw, -hh);
    if (archCenterY > -hh + 1e-5) {
      shape.lineTo(hw, archCenterY);
    }
    shape.absarc(0, archCenterY, r, 0, Math.PI, false);
    shape.closePath();

    const geo = new THREE.ShapeGeometry(shape, ARCH_MIRROR_SEGMENTS);
    geo.computeBoundingSphere();
    return geo;
  }

  const geo = new THREE.PlaneGeometry(w, h);
  geo.computeBoundingSphere();
  return geo;
}

/** Instantiates a live Three.js `Reflector` mirror with recursion guard, distance skip, and clean disposal. */
export function buildMirrorObject(spec: TourMirrorSpec, mirrorOptions?: MirrorBuildOptions): BuiltMirror {
  const geo = buildMirrorGeometry(spec);
  const requestedTex = Math.round(spec.textureSize ?? DEFAULT_MIRROR_TEX_SIZE);
  const cappedTex =
    mirrorOptions?.maxTextureSize !== undefined
      ? Math.min(requestedTex, mirrorOptions.maxTextureSize)
      : requestedTex;
  const texSize = Math.max(128, Math.min(1024, cappedTex));
  const maxDist = mirrorOptions?.maxDistance ?? spec.maxDistance ?? DEFAULT_MIRROR_MAX_DISTANCE;
  const maxDistSq = maxDist * maxDist;
  const maxVerticalDelta = mirrorOptions?.maxVerticalDelta ?? Infinity;
  const frameInterval = Math.max(1, Math.round(mirrorOptions?.frameInterval ?? 1));
  const closeFullRateDistSq =
    mirrorOptions?.closeFullRateDistance !== undefined
      ? mirrorOptions.closeFullRateDistance * mirrorOptions.closeFullRateDistance
      : 0;
  const disableShadows = Boolean(mirrorOptions?.disableShadowsDuringReflection);

  const reflector = new Reflector(geo, {
    color: new THREE.Color(spec.tint ?? DEFAULT_MIRROR_TINT),
    textureWidth: texSize,
    textureHeight: texSize,
    clipBias: 0.003,
    shader: TOUR_MIRROR_SHADER,
    multisample: mirrorOptions?.multisample ?? 2,
  });

  reflector.name = `mirror_${spec.id}`;
  reflector.position.set(spec.position[0], spec.position[1], spec.position[2]);
  reflector.rotation.set(0, spec.rotationY, 0);
  reflector.frustumCulled = true;
  reflector.renderOrder = 0;

  const origOnBeforeRender = reflector.onBeforeRender;
  let hasRenderedOnce = false;
  let frameCounter = 0;

  reflector.onBeforeRender = function (renderer, scene, camera, geometry, material, group) {
    if (isRenderingMirrorReflection) return;

    TMP_MIRROR_WORLD_POS.setFromMatrixPosition(reflector.matrixWorld);
    TMP_CAMERA_WORLD_POS.setFromMatrixPosition(camera.matrixWorld);
    if (Math.abs(TMP_MIRROR_WORLD_POS.y - TMP_CAMERA_WORLD_POS.y) > maxVerticalDelta) return;

    TMP_MIRROR_ROT_MAT.extractRotation(reflector.matrixWorld);
    TMP_MIRROR_NORMAL.set(0, 0, 1).applyMatrix4(TMP_MIRROR_ROT_MAT);
    TMP_MIRROR_VIEW.subVectors(TMP_MIRROR_WORLD_POS, TMP_CAMERA_WORLD_POS);
    if (TMP_MIRROR_VIEW.dot(TMP_MIRROR_NORMAL) > 0) return;

    const distSq = TMP_MIRROR_VIEW.lengthSq();
    if (hasRenderedOnce && distSq > maxDistSq) {
      return;
    }
    if (hasRenderedOnce && frameInterval > 1 && distSq > closeFullRateDistSq) {
      frameCounter = (frameCounter + 1) % frameInterval;
      if (frameCounter !== 0) return;
    }

    isRenderingMirrorReflection = true;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    if (disableShadows) {
      renderer.shadowMap.autoUpdate = false;
    }
    try {
      origOnBeforeRender.call(reflector, renderer, scene, camera, geometry, material, group);
      hasRenderedOnce = true;
    } finally {
      if (disableShadows) {
        renderer.shadowMap.autoUpdate = prevShadowAuto;
      }
      isRenderingMirrorReflection = false;
    }
  };

  let disposed = false;
  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    reflector.dispose();
    geo.dispose();
  };

  return {
    id: spec.id,
    spec,
    reflector,
    dispose,
  };
}

/** Builds a zero-extra-pass static glossy silver-tinted mirror mesh used on mobile when `disableMirrors` is enabled. */
function buildStaticMirrorFallback(spec: TourMirrorSpec): {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshBasicMaterial;
} {
  const geo = buildMirrorGeometry(spec);
  const posAttr = geo.getAttribute('position');
  if (posAttr) {
    const halfW = Math.max(0.05, spec.width * 0.5);
    const halfH = Math.max(0.05, spec.height * 0.5);
    const colors = new Float32Array(posAttr.count * 3);
    for (let i = 0; i < posAttr.count; i++) {
      const nx = posAttr.getX(i) / halfW;
      const ny = posAttr.getY(i) / halfH;
      const sheen = Math.max(0.76, Math.min(1.0, 0.89 + ny * 0.08 - nx * 0.04));
      TMP_SHADE_COLOR.setRGB(sheen * 0.96, sheen * 0.99, sheen, THREE.SRGBColorSpace);
      const base = i * 3;
      colors[base] = TMP_SHADE_COLOR.r;
      colors[base + 1] = TMP_SHADE_COLOR.g;
      colors[base + 2] = TMP_SHADE_COLOR.b;
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }

  const material = new THREE.MeshBasicMaterial({
    color: new THREE.Color(spec.tint ?? DEFAULT_MIRROR_TINT),
    vertexColors: true,
    side: THREE.FrontSide,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = `mirror_static_${spec.id}`;
  mesh.position.set(spec.position[0], spec.position[1], spec.position[2]);
  mesh.rotation.set(0, spec.rotationY, 0);
  mesh.frustumCulled = true;
  mesh.renderOrder = 0;
  return { mesh, geometry: geo, material };
}

/**
 * Computes the desired Y-rotation angle for an animated door leaf based on player proximity
 * (or an explicit debug override). Checks both horizontal radius and vertical floor proximity.
 */
export function computeDoorTargetAngle(
  spec: Pick<TourAnimatedDoorSpec, 'closedAngle' | 'openAngle' | 'triggerCenter' | 'triggerRadius'>,
  playerPos: { x: number; y: number; z: number },
  override: 'open' | 'closed' | 'auto' = 'auto',
): number {
  if (override === 'open') return spec.openAngle;
  if (override === 'closed') return spec.closedAngle;
  const dx = playerPos.x - spec.triggerCenter[0];
  const dz = playerPos.z - spec.triggerCenter[2];
  const dy = Math.abs(playerPos.y - spec.triggerCenter[1]);
  const horizDist = Math.hypot(dx, dz);
  return horizDist <= spec.triggerRadius && dy <= 1.8 ? spec.openAngle : spec.closedAngle;
}

/** Moves `currentAngle` toward `targetAngle` at `speedRadPerSec` without overshooting. */
export function stepDoorAngle(
  currentAngle: number,
  targetAngle: number,
  speedRadPerSec: number,
  dtSeconds: number,
): number {
  const diff = targetAngle - currentAngle;
  const speed = speedRadPerSec > 0 ? speedRadPerSec : DEFAULT_DOOR_SPEED_RAD;
  const maxStep = Math.max(0, speed * Math.max(0, dtSeconds));
  if (Math.abs(diff) <= maxStep) return targetAngle;
  return currentAngle + Math.sign(diff) * maxStep;
}

/** Applies a door's current angle to its Three.js pivot group rotation. */
export function applyDoorPivotRotation(door: BuiltAnimatedDoor): void {
  door.pivotGroup.rotation.y = door.spec.localSpace
    ? door.currentAngle
    : door.currentAngle - door.spec.closedAngle;
}

interface TextureRequest {
  url: string;
  mode: 'atlas' | 'tile' | 'photo' | 'cutout';
}

interface MaterialBucket {
  textureKey: string | null;
  textureReq: TextureRequest | null;
  color: string;
  doubleSide: boolean;
  transparent: boolean;
  opacity: number;
  alphaTest: number;
  depthWrite: boolean;
  polygonOffset: boolean;
  renderOrder: number;
  fog: boolean;
  geometries: THREE.BufferGeometry[];
}

const DEFAULT_UV: UvRect = [0, 0, 1, 1];
const ALL_BOX_FACES: readonly BoxFace[] = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];

/** Matches emissive lamps, skylights, sky domes/panoramas, glowing window panes, monitors, and bright signage by ID. */
const UNSHADED_ID_RE =
  /(?:^|[-_])(led|leds|lamp|skylight|skydome|skybox|panorama|signboard)(?:$|[-_\d])|(?:^|[-_])sky[-_](?:dome|box|pano|panorama|cyl|cylinder|horizon)|(?:^|[-_])(window|door|sliding|clear)[-_]glass|(?:^|[-_])screen$/i;

export interface BakedShadingContext {
  floorY: number;
  ceilingY: number;
  exterior: boolean;
  unshaded: boolean;
}

const TMP_SHADE_COLOR = new THREE.Color();

/**
 * Computes perceptual sRGB architectural bounce-light + vertical AO multipliers `[sr, sg, sb]`
 * for a vertex with world-space unit normal `(nx, ny, nz)` and elevation `worldY`.
 * Zero realtime lights, zero shadows, zero extra draw calls.
 */
export function computeBakedShadeSrgb(
  nx: number,
  ny: number,
  nz: number,
  worldY: number,
  ctx: BakedShadingContext,
): Vec3 {
  if (ctx.unshaded) {
    return [1, 1, 1];
  }

  const len = Math.hypot(nx, ny, nz);
  const ux = len > 1e-6 ? nx / len : 0;
  const uy = len > 1e-6 ? ny / len : 1;
  const uz = len > 1e-6 ? nz / len : 0;

  const wx = ux * ux;
  const wy = uy * uy;
  const wz = uz * uz;

  let rx: number;
  let gx: number;
  let bx: number;
  let ry: number;
  let gy: number;
  let by: number;
  let rz: number;
  let gz: number;
  let bz: number;

  if (ctx.exterior) {
    // Bright daytime outdoor sun bounce: crisp sunlit front facade with gentle side/overhang contrast
    if (ux >= 0) {
      rx = 1.0;
      gx = 0.996;
      bx = 0.986;
    } else {
      rx = 0.935;
      gx = 0.945;
      bx = 0.962;
    }
    if (uz >= 0) {
      rz = 1.0;
      gz = 0.998;
      bz = 0.992;
    } else {
      rz = 0.925;
      gz = 0.938;
      bz = 0.956;
    }
    if (uy >= 0) {
      ry = 1.0;
      gy = 1.0;
      by = 0.996;
    } else {
      // Canopy / balcony overhang undersides
      ry = 0.855;
      gy = 0.872;
      by = 0.9;
    }
  } else {
    // Indoor baked architectural GI: warm/cool directional contrast so 90-degree corners & steps separate cleanly
    if (ux >= 0) {
      // +X warm sunlit bounce
      rx = 1.0;
      gx = 0.994;
      bx = 0.98;
    } else {
      // -X cool architectural bounce
      rx = 0.896;
      gx = 0.908;
      bx = 0.926;
    }
    if (uz >= 0) {
      // +Z daylight from front facade/windows
      rz = 0.95;
      gz = 0.952;
      bz = 0.958;
    } else {
      // -Z deeper interior corner bounce
      rz = 0.836;
      gz = 0.852;
      bz = 0.878;
    }
    if (uy >= 0) {
      // +Y floors, stair treads, tabletops
      ry = 1.0;
      gy = 1.0;
      by = 0.994;
    } else {
      // -Y: distinguish airy flat room ceilings from shadowed stair soffits & furniture undersides
      const isFlatRoomCeiling = uy < -0.9 && worldY >= ctx.ceilingY - 0.35 && worldY <= ctx.ceilingY + 0.35;
      if (isFlatRoomCeiling) {
        ry = 0.912;
        gy = 0.92;
        by = 0.936;
      } else {
        ry = 0.78;
        gy = 0.8;
        by = 0.832;
      }
    }
  }

  let sr = wx * rx + wy * ry + wz * rz;
  let sg = wx * gx + wy * gy + wz * gz;
  let sb = wx * bx + wy * by + wz * bz;

  // Subtle vertical ambient-occlusion gradient near floor baseboards and ceiling cornice joints
  if (Math.abs(uy) < 0.45) {
    let ao = 1.0;
    const span = ctx.ceilingY - ctx.floorY;
    const distFromFloor = worldY - ctx.floorY;
    if (distFromFloor >= -0.05 && distFromFloor < 0.45) {
      const t = Math.max(0, Math.min(1, distFromFloor / 0.45));
      const floorMin = ctx.exterior ? 0.965 : 0.935;
      ao = Math.min(ao, floorMin + (1 - floorMin) * t);
    }
    if (!ctx.exterior && span >= 1.5) {
      const distFromCeiling = ctx.ceilingY - worldY;
      if (distFromCeiling >= -0.05 && distFromCeiling < 0.35) {
        const t = Math.max(0, Math.min(1, distFromCeiling / 0.35));
        ao = Math.min(ao, 0.948 + 0.052 * t);
      }
    }
    sr *= ao;
    sg *= ao;
    sb *= ao;
  }

  return [sr, sg, sb];
}

function shouldMeshBeUnshaded(spec: TourMeshSpec, isTransparent: boolean): boolean {
  if (spec.unshaded === true) return true;
  if (isTransparent) return true;
  if (spec.id && UNSHADED_ID_RE.test(spec.id)) return true;
  return false;
}

/**
 * Bakes linear-space vertex colors into `geo` from world-space positions & normals.
 * Must be called BEFORE any local pivot translation so world Y and normals stay exact.
 */
export function applyBakedVertexColors(geo: THREE.BufferGeometry, ctx: BakedShadingContext): void {
  const posAttr = geo.getAttribute('position');
  const normAttr = geo.getAttribute('normal');
  if (!posAttr) return;

  const count = posAttr.count;
  const colors = new Float32Array(count * 3);

  if (ctx.unshaded || !normAttr) {
    colors.fill(1);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return;
  }

  for (let i = 0; i < count; i++) {
    const wy = posAttr.getY(i);
    const nx = normAttr.getX(i);
    const ny = normAttr.getY(i);
    const nz = normAttr.getZ(i);
    const [sr, sg, sb] = computeBakedShadeSrgb(nx, ny, nz, wy, ctx);
    TMP_SHADE_COLOR.setRGB(sr, sg, sb, THREE.SRGBColorSpace);
    const base = i * 3;
    colors[base] = TMP_SHADE_COLOR.r;
    colors[base + 1] = TMP_SHADE_COLOR.g;
    colors[base + 2] = TMP_SHADE_COLOR.b;
  }

  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
}

function ensureWhiteVertexColors(geo: THREE.BufferGeometry): void {
  if (geo.getAttribute('color')) return;
  const posAttr = geo.getAttribute('position');
  if (!posAttr) return;
  const colors = new Float32Array(posAttr.count * 3);
  colors.fill(1);
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
}

/**
 * Converts an image-space UV rect `[u0, v0, u1, v1]` (top-left origin) into 4 Three.js
 * UV coordinates ordered `[TL, TR, BR, BL]` assuming `texture.flipY = true`.
 */
export function resolveUvCorners(
  uv: UvRect = DEFAULT_UV,
  flipU = false,
  flipV = false,
  uvRotation: 0 | 90 | 180 | 270 = 0,
): [Vec2, Vec2, Vec2, Vec2] {
  const [rawU0, rawV0, rawU1, rawV1] = uv;
  const uLeft = flipU ? rawU1 : rawU0;
  const uRight = flipU ? rawU0 : rawU1;
  // Convert top-left image V into bottom-left Three.js V (flipY = true)
  const vTop = flipV ? 1 - rawV1 : 1 - rawV0;
  const vBot = flipV ? 1 - rawV0 : 1 - rawV1;

  const tl: Vec2 = [uLeft, vTop];
  const tr: Vec2 = [uRight, vTop];
  const br: Vec2 = [uRight, vBot];
  const bl: Vec2 = [uLeft, vBot];

  switch (uvRotation) {
    case 90:
      return [bl, tl, tr, br];
    case 180:
      return [br, bl, tl, tr];
    case 270:
      return [tr, br, bl, tl];
    default:
      return [tl, tr, br, bl];
  }
}

function resolveTiledUvCorners(
  widthM: number,
  heightM: number,
  mesh: TourMeshBase,
  isStandaloneTexture: boolean,
): [Vec2, Vec2, Vec2, Vec2] {
  if (isStandaloneTexture && (mesh.tileSize || mesh.repeat)) {
    let ru = 1;
    let rv = 1;
    if (mesh.tileSize) {
      ru = widthM / Math.max(1e-3, mesh.tileSize[0]);
      rv = heightM / Math.max(1e-3, mesh.tileSize[1]);
    } else if (mesh.repeat) {
      ru = mesh.repeat[0];
      rv = mesh.repeat[1];
    }
    const u0 = mesh.flipU ? ru : 0;
    const u1 = mesh.flipU ? 0 : ru;
    const vBot = mesh.flipV ? rv : 0;
    const vTop = mesh.flipV ? 0 : rv;
    const tl: Vec2 = [u0, vTop];
    const tr: Vec2 = [u1, vTop];
    const br: Vec2 = [u1, vBot];
    const bl: Vec2 = [u0, vBot];
    switch (mesh.uvRotation) {
      case 90:
        return [bl, tl, tr, br];
      case 180:
        return [br, bl, tl, tr];
      case 270:
        return [tr, br, bl, tl];
      default:
        return [tl, tr, br, bl];
    }
  }
  return resolveUvCorners(mesh.uv ?? DEFAULT_UV, mesh.flipU, mesh.flipV, mesh.uvRotation);
}

function lerp3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function lerp2(a: Vec2, b: Vec2, t: number): Vec2 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function pushSingleQuadTriangles(
  positions: number[],
  normals: number[],
  uvs: number[],
  nx: number,
  ny: number,
  nz: number,
  corners: [Vec3, Vec3, Vec3, Vec3],
  uvCorners: [Vec2, Vec2, Vec2, Vec2],
): void {
  const [tl, tr, br, bl] = corners;
  const [uvTL, uvTR, uvBR, uvBL] = uvCorners;

  // Triangle 1: BL, BR, TR
  positions.push(bl[0], bl[1], bl[2], br[0], br[1], br[2], tr[0], tr[1], tr[2]);
  normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
  uvs.push(uvBL[0], uvBL[1], uvBR[0], uvBR[1], uvTR[0], uvTR[1]);

  // Triangle 2: BL, TR, TL
  positions.push(bl[0], bl[1], bl[2], tr[0], tr[1], tr[2], tl[0], tl[1], tl[2]);
  normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
  uvs.push(uvBL[0], uvBL[1], uvTR[0], uvTR[1], uvTL[0], uvTL[1]);
}

/**
 * Appends one CCW front-facing quad (`[TL, TR, BR, BL]`) into flat position/normal/uv arrays.
 * Tall vertical wall quads (`height >= 1.5m`) are subdivided into 3 horizontal strips so baked
 * floor & ceiling AO gradients interpolate smoothly while preserving 100% mid-wall brightness.
 */
function pushQuad(
  positions: number[],
  normals: number[],
  uvs: number[],
  corners: [Vec3, Vec3, Vec3, Vec3],
  uvCorners: [Vec2, Vec2, Vec2, Vec2],
): void {
  const [tl, tr, br, bl] = corners;
  const [uvTL, uvTR, uvBR, uvBL] = uvCorners;

  // Normal = (BR - BL) x (TR - BL)
  const e1x = br[0] - bl[0];
  const e1y = br[1] - bl[1];
  const e1z = br[2] - bl[2];
  const e2x = tr[0] - bl[0];
  const e2y = tr[1] - bl[1];
  const e2z = tr[2] - bl[2];

  let nx = e1y * e2z - e1z * e2y;
  let ny = e1z * e2x - e1x * e2z;
  let nz = e1x * e2y - e1y * e2x;
  const len = Math.hypot(nx, ny, nz);
  if (len > 1e-8) {
    nx /= len;
    ny /= len;
    nz /= len;
  } else {
    nx = 0;
    ny = 1;
    nz = 0;
  }

  const quadHeight = Math.abs(tl[1] - bl[1]);
  const isTallVerticalWall =
    Math.abs(ny) < 0.35 &&
    quadHeight >= 1.5 &&
    Math.abs(tl[1] - tr[1]) < 0.05 &&
    Math.abs(bl[1] - br[1]) < 0.05;

  if (isTallVerticalWall) {
    const t1 = Math.min(0.28, 0.35 / quadHeight);
    const t2 = Math.max(0.72, 1 - 0.45 / quadHeight);
    const splits = [0, t1, t2, 1];
    for (let s = 0; s < 3; s++) {
      const a = splits[s]!;
      const b = splits[s + 1]!;
      pushSingleQuadTriangles(
        positions,
        normals,
        uvs,
        nx,
        ny,
        nz,
        [lerp3(tl, bl, a), lerp3(tr, br, a), lerp3(tr, br, b), lerp3(tl, bl, b)],
        [lerp2(uvTL, uvBL, a), lerp2(uvTR, uvBR, a), lerp2(uvTR, uvBR, b), lerp2(uvTL, uvBL, b)],
      );
    }
    return;
  }

  pushSingleQuadTriangles(positions, normals, uvs, nx, ny, nz, corners, uvCorners);
}

function makeGeometry(positions: number[], normals: number[], uvs: number[]): THREE.BufferGeometry | null {
  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

function dist3(a: Vec3, b: Vec3): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

function buildQuadGeometry(spec: TourQuadMeshSpec, isStandalone: boolean): THREE.BufferGeometry | null {
  const [tl, tr, br, bl] = spec.corners;
  const w = (dist3(tl, tr) + dist3(bl, br)) * 0.5;
  const h = (dist3(tl, bl) + dist3(tr, br)) * 0.5;
  const uvCorners = resolveTiledUvCorners(w, h, spec, isStandalone);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  pushQuad(positions, normals, uvs, spec.corners, uvCorners);
  return makeGeometry(positions, normals, uvs);
}

function transformCorners(
  localCorners: [Vec3, Vec3, Vec3, Vec3],
  matrix: THREE.Matrix4,
): [Vec3, Vec3, Vec3, Vec3] {
  const v = new THREE.Vector3();
  const out = localCorners.map(([x, y, z]) => {
    v.set(x, y, z).applyMatrix4(matrix);
    return [v.x, v.y, v.z] as Vec3;
  });
  return [out[0]!, out[1]!, out[2]!, out[3]!];
}

function buildTransformMatrix(position: Vec3, rotation?: Vec3, rotationY?: number): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const euler = rotation
    ? new THREE.Euler(rotation[0], rotation[1], rotation[2], 'YXZ')
    : new THREE.Euler(0, rotationY ?? 0, 0, 'YXZ');
  q.setFromEuler(euler);
  m.compose(new THREE.Vector3(position[0], position[1], position[2]), q, new THREE.Vector3(1, 1, 1));
  return m;
}

function buildPlaneGeometry(spec: TourPlaneMeshSpec, isStandalone: boolean): THREE.BufferGeometry | null {
  const hw = spec.size[0] * 0.5;
  const hh = spec.size[1] * 0.5;
  const local: [Vec3, Vec3, Vec3, Vec3] = [
    [-hw, hh, 0],
    [hw, hh, 0],
    [hw, -hh, 0],
    [-hw, -hh, 0],
  ];
  const mat = buildTransformMatrix(spec.position, spec.rotation, spec.rotationY);
  const corners = transformCorners(local, mat);
  const uvCorners = resolveTiledUvCorners(spec.size[0], spec.size[1], spec, isStandalone);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  pushQuad(positions, normals, uvs, corners, uvCorners);
  return makeGeometry(positions, normals, uvs);
}

function buildBoxGeometry(spec: TourBoxMeshSpec, isStandalone: boolean): THREE.BufferGeometry | null {
  let cx = 0;
  let cy = 0;
  let cz = 0;
  let sx = 1;
  let sy = 1;
  let sz = 1;

  if (spec.bounds) {
    const [x0, y0, z0, x1, y1, z1] = spec.bounds;
    cx = (x0 + x1) * 0.5;
    cy = (y0 + y1) * 0.5;
    cz = (z0 + z1) * 0.5;
    sx = Math.abs(x1 - x0);
    sy = Math.abs(y1 - y0);
    sz = Math.abs(z1 - z0);
  } else if (spec.position && spec.size) {
    [cx, cy, cz] = spec.position;
    [sx, sy, sz] = spec.size;
  } else {
    return null;
  }

  if (sx < 1e-5 || sy < 1e-5 || sz < 1e-5) return null;

  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;
  const hidden = new Set<BoxFace>(spec.hiddenFaces ?? []);
  const mat = buildTransformMatrix([cx, cy, cz], spec.rotation, spec.rotationY);

  const faceDefs: Record<BoxFace, { corners: [Vec3, Vec3, Vec3, Vec3]; w: number; h: number }> = {
    pz: {
      corners: [
        [-hx, hy, hz],
        [hx, hy, hz],
        [hx, -hy, hz],
        [-hx, -hy, hz],
      ],
      w: sx,
      h: sy,
    },
    nz: {
      corners: [
        [hx, hy, -hz],
        [-hx, hy, -hz],
        [-hx, -hy, -hz],
        [hx, -hy, -hz],
      ],
      w: sx,
      h: sy,
    },
    px: {
      corners: [
        [hx, hy, hz],
        [hx, hy, -hz],
        [hx, -hy, -hz],
        [hx, -hy, hz],
      ],
      w: sz,
      h: sy,
    },
    nx: {
      corners: [
        [-hx, hy, -hz],
        [-hx, hy, hz],
        [-hx, -hy, hz],
        [-hx, -hy, -hz],
      ],
      w: sz,
      h: sy,
    },
    py: {
      corners: [
        [-hx, hy, -hz],
        [hx, hy, -hz],
        [hx, hy, hz],
        [-hx, hy, hz],
      ],
      w: sx,
      h: sz,
    },
    ny: {
      corners: [
        [-hx, -hy, hz],
        [hx, -hy, hz],
        [hx, -hy, -hz],
        [-hx, -hy, -hz],
      ],
      w: sx,
      h: sz,
    },
  };

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  for (const face of ALL_BOX_FACES) {
    if (hidden.has(face)) continue;
    const faceOverride = spec.faceUvs?.[face];
    if (faceOverride === null) continue;

    const def = faceDefs[face];
    const worldCorners = transformCorners(def.corners, mat);
    let uvCorners: [Vec2, Vec2, Vec2, Vec2];
    if (faceOverride) {
      uvCorners = resolveUvCorners(faceOverride, spec.flipU, spec.flipV, spec.uvRotation);
    } else {
      uvCorners = resolveTiledUvCorners(def.w, def.h, spec, isStandalone);
    }
    pushQuad(positions, normals, uvs, worldCorners, uvCorners);
  }

  return makeGeometry(positions, normals, uvs);
}

function dedupeSorted(values: number[], eps = 1e-4): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of sorted) {
    if (out.length === 0 || v - out[out.length - 1]! > eps) {
      out.push(v);
    }
  }
  return out;
}

function buildWallGeometry(spec: TourWallMeshSpec, isStandalone: boolean): THREE.BufferGeometry | null {
  const dx = spec.end[0] - spec.start[0];
  const dz = spec.end[1] - spec.start[1];
  const length = Math.hypot(dx, dz);
  const height = spec.yMax - spec.yMin;
  if (length < 1e-4 || height < 1e-4) return null;

  const dirX = dx / length;
  const dirZ = dz / length;
  // Left normal = up x dir = (+dirZ, 0, -dirX); Right normal = dir x up = (-dirZ, 0, +dirX)
  const leftNx = dirZ;
  const leftNz = -dirX;
  const thickness = Math.max(0, spec.thickness ?? 0);
  const halfT = thickness * 0.5;
  const facing = spec.facing ?? (thickness > 0 ? 'both' : 'left');

  const openings = (spec.openings ?? [])
    .map((o) => ({
      d0: Math.max(0, Math.min(length, o.startDist)),
      d1: Math.max(0, Math.min(length, o.endDist)),
      h0: Math.max(0, Math.min(height, o.bottomOffset)),
      h1: Math.max(0, Math.min(height, o.topOffset)),
    }))
    .filter((o) => o.d1 - o.d0 > 1e-3 && o.h1 - o.h0 > 1e-3);

  const dSplits = dedupeSorted([0, length, ...openings.flatMap((o) => [o.d0, o.d1])]);
  const hSplits = dedupeSorted([0, height, ...openings.flatMap((o) => [o.h0, o.h1])]);

  const isCellOpen = (ci: number, cj: number): boolean => {
    const md = (dSplits[ci]! + dSplits[ci + 1]!) * 0.5;
    const mh = (hSplits[cj]! + hSplits[cj + 1]!) * 0.5;
    for (const o of openings) {
      if (md > o.d0 && md < o.d1 && mh > o.h0 && mh < o.h1) {
        return true;
      }
    }
    return false;
  };

  const pt = (d: number, h: number, leftOffset: number): Vec3 => [
    spec.start[0] + dirX * d + leftNx * leftOffset,
    spec.yMin + h,
    spec.start[1] + dirZ * d + leftNz * leftOffset,
  ];

  // Computes UV rect for a sub-cell [d0..d1] x [h0..h1] across the whole wall
  const cellUvs = (
    d0: number,
    d1: number,
    h0: number,
    h1: number,
    mirroredU: boolean,
  ): [Vec2, Vec2, Vec2, Vec2] => {
    if (isStandalone && (spec.tileSize || spec.repeat)) {
      const tileW = spec.tileSize
        ? Math.max(1e-3, spec.tileSize[0])
        : length / Math.max(1e-3, spec.repeat![0]);
      const tileH = spec.tileSize
        ? Math.max(1e-3, spec.tileSize[1])
        : height / Math.max(1e-3, spec.repeat![1]);
      const uStart = mirroredU ? (length - d1) / tileW : d0 / tileW;
      const uEnd = mirroredU ? (length - d0) / tileW : d1 / tileW;
      const vBot = h0 / tileH;
      const vTop = h1 / tileH;
      return [
        [uStart, vTop],
        [uEnd, vTop],
        [uEnd, vBot],
        [uStart, vBot],
      ];
    }
    const [u0, v0, u1, v1] = spec.uv ?? DEFAULT_UV;
    const f0 = mirroredU ? 1 - d1 / length : d0 / length;
    const f1 = mirroredU ? 1 - d0 / length : d1 / length;
    const gTop = 1 - h1 / height;
    const gBot = 1 - h0 / height;
    const subRect: UvRect = [
      u0 + (u1 - u0) * f0,
      v0 + (v1 - v0) * gTop,
      u0 + (u1 - u0) * f1,
      v0 + (v1 - v0) * gBot,
    ];
    return resolveUvCorners(subRect, spec.flipU, spec.flipV, spec.uvRotation);
  };

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const emitLeft = facing === 'left' || facing === 'both' || thickness > 0;
  const emitRight = facing === 'right' || facing === 'both' || thickness > 0;

  const cols = dSplits.length - 1;
  const rows = hSplits.length - 1;

  for (let ci = 0; ci < cols; ci++) {
    const d0 = dSplits[ci]!;
    const d1 = dSplits[ci + 1]!;
    for (let cj = 0; cj < rows; cj++) {
      if (isCellOpen(ci, cj)) continue;
      const h0 = hSplits[cj]!;
      const h1 = hSplits[cj + 1]!;

      // Right face (normal = right = -leftN): viewed from right side, d0 is left, d1 is right
      if (emitRight) {
        const rightOff = -halfT;
        pushQuad(
          positions,
          normals,
          uvs,
          [pt(d0, h1, rightOff), pt(d1, h1, rightOff), pt(d1, h0, rightOff), pt(d0, h0, rightOff)],
          cellUvs(d0, d1, h0, h1, false),
        );
      }

      // Left face (normal = left = +leftN): viewed from left side, d1 is left, d0 is right
      if (emitLeft) {
        const leftOff = halfT;
        pushQuad(
          positions,
          normals,
          uvs,
          [pt(d1, h1, leftOff), pt(d0, h1, leftOff), pt(d0, h0, leftOff), pt(d1, h0, leftOff)],
          cellUvs(d0, d1, h0, h1, true),
        );
      }

      // Extruded thickness jambs/caps around openings and outer edges
      if (thickness > 1e-4) {
        const jambUv = resolveTiledUvCorners(thickness, h1 - h0, spec, isStandalone);
        const capUv = resolveTiledUvCorners(d1 - d0, thickness, spec, isStandalone);

        // Start cap / left opening jamb (facing -dir)
        if (ci === 0 || isCellOpen(ci - 1, cj)) {
          pushQuad(
            positions,
            normals,
            uvs,
            [pt(d0, h1, halfT), pt(d0, h1, -halfT), pt(d0, h0, -halfT), pt(d0, h0, halfT)],
            jambUv,
          );
        }
        // End cap / right opening jamb (facing +dir)
        if (ci === cols - 1 || isCellOpen(ci + 1, cj)) {
          pushQuad(
            positions,
            normals,
            uvs,
            [pt(d1, h1, -halfT), pt(d1, h1, halfT), pt(d1, h0, halfT), pt(d1, h0, -halfT)],
            jambUv,
          );
        }
        // Top cap / window sill (facing +Y)
        if (cj === rows - 1 || isCellOpen(ci, cj + 1)) {
          pushQuad(
            positions,
            normals,
            uvs,
            [pt(d0, h1, halfT), pt(d1, h1, halfT), pt(d1, h1, -halfT), pt(d0, h1, -halfT)],
            capUv,
          );
        }
        // Bottom cap / door lintel soffit (facing -Y)
        if (cj === 0 || isCellOpen(ci, cj - 1)) {
          pushQuad(
            positions,
            normals,
            uvs,
            [pt(d0, h0, -halfT), pt(d1, h0, -halfT), pt(d1, h0, halfT), pt(d0, h0, halfT)],
            capUv,
          );
        }
      }
    }
  }

  return makeGeometry(positions, normals, uvs);
}

function buildRampGeometry(spec: TourRampMeshSpec, isStandalone: boolean): THREE.BufferGeometry | null {
  const { minX, maxX, minZ, maxZ, yStart, yEnd, axis, direction } = spec;
  const thickness = Math.max(0.02, spec.thickness ?? 0.15);

  const yAt = (x: number, z: number): number => {
    const t =
      axis === 'x'
        ? direction === 1
          ? (x - minX) / Math.max(1e-4, maxX - minX)
          : (maxX - x) / Math.max(1e-4, maxX - minX)
        : direction === 1
          ? (z - minZ) / Math.max(1e-4, maxZ - minZ)
          : (maxZ - z) / Math.max(1e-4, maxZ - minZ);
    return yStart + Math.max(0, Math.min(1, t)) * (yEnd - yStart);
  };

  const t00: Vec3 = [minX, yAt(minX, minZ), minZ];
  const t10: Vec3 = [maxX, yAt(maxX, minZ), minZ];
  const t11: Vec3 = [maxX, yAt(maxX, maxZ), maxZ];
  const t01: Vec3 = [minX, yAt(minX, maxZ), maxZ];

  const b00: Vec3 = [minX, t00[1] - thickness, minZ];
  const b10: Vec3 = [maxX, t10[1] - thickness, minZ];
  const b11: Vec3 = [maxX, t11[1] - thickness, maxZ];
  const b01: Vec3 = [minX, t01[1] - thickness, maxZ];

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const topW = dist3(t00, t10);
  const topD = dist3(t00, t01);
  const topUv = resolveTiledUvCorners(topW, topD, spec, isStandalone);
  const sideXUv = resolveTiledUvCorners(topW, thickness, spec, isStandalone);
  const sideZUv = resolveTiledUvCorners(topD, thickness, spec, isStandalone);

  // Top sloped surface (+Y)
  pushQuad(positions, normals, uvs, [t00, t10, t11, t01], topUv);
  // Bottom sloped soffit (-Y)
  pushQuad(positions, normals, uvs, [b01, b11, b10, b00], topUv);
  // +Z side
  pushQuad(positions, normals, uvs, [t01, t11, b11, b01], sideXUv);
  // -Z side
  pushQuad(positions, normals, uvs, [t10, t00, b00, b10], sideXUv);
  // +X side
  pushQuad(positions, normals, uvs, [t11, t10, b10, b11], sideZUv);
  // -X side
  pushQuad(positions, normals, uvs, [t00, t01, b01, b00], sideZUv);

  return makeGeometry(positions, normals, uvs);
}

function buildCylinderGeometry(
  spec: TourCylinderMeshSpec,
  isStandalone: boolean,
): THREE.BufferGeometry | null {
  const maxSegs = Math.max(spec.radiusTop, spec.radiusBottom ?? spec.radiusTop) >= 15 ? 36 : 24;
  const segs = Math.min(maxSegs, Math.max(6, Math.round(spec.radialSegments ?? 12)));
  const raw = new THREE.CylinderGeometry(
    spec.radiusTop,
    spec.radiusBottom ?? spec.radiusTop,
    spec.height,
    segs,
    1,
    spec.openEnded ?? false,
  );
  const nonIndexed = raw.index ? raw.toNonIndexed() : raw;
  if (nonIndexed !== raw) raw.dispose();

  const uvAttr = nonIndexed.getAttribute('uv');
  if (uvAttr instanceof THREE.BufferAttribute) {
    if (isStandalone && spec.repeat) {
      for (let i = 0; i < uvAttr.count; i++) {
        uvAttr.setXY(i, uvAttr.getX(i) * spec.repeat[0], uvAttr.getY(i) * spec.repeat[1]);
      }
    } else if (spec.uv) {
      const [u0, v0, u1, v1] = spec.uv;
      const vTop = 1 - v0;
      const vBot = 1 - v1;
      for (let i = 0; i < uvAttr.count; i++) {
        const u = u0 + uvAttr.getX(i) * (u1 - u0);
        const v = vBot + uvAttr.getY(i) * (vTop - vBot);
        uvAttr.setXY(i, u, v);
      }
    }
    uvAttr.needsUpdate = true;
  }

  const mat = buildTransformMatrix(spec.position, spec.rotation);
  nonIndexed.applyMatrix4(mat);
  return nonIndexed;
}

function buildCutoutGeometry(spec: TourCutoutSpec): THREE.BufferGeometry | null {
  let corners: [Vec3, Vec3, Vec3, Vec3];
  if (spec.corners) {
    corners = spec.corners;
  } else if (spec.position && spec.width && spec.height) {
    const hw = spec.width * 0.5;
    const h = spec.height;
    // Bottom-center anchor at local (0, 0, 0)
    const local: [Vec3, Vec3, Vec3, Vec3] = [
      [-hw, h, 0],
      [hw, h, 0],
      [hw, 0, 0],
      [-hw, 0, 0],
    ];
    const mat = buildTransformMatrix(spec.position, spec.rotation, spec.rotationY);
    corners = transformCorners(local, mat);
  } else {
    return null;
  }

  const uvCorners = resolveUvCorners(spec.uv ?? DEFAULT_UV, false, false, 0);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  pushQuad(positions, normals, uvs, corners, uvCorners);
  return makeGeometry(positions, normals, uvs);
}

function buildMeshSpecGeometry(spec: TourMeshSpec, isStandalone: boolean): THREE.BufferGeometry | null {
  switch (spec.kind) {
    case 'quad':
      return buildQuadGeometry(spec, isStandalone);
    case 'plane':
      return buildPlaneGeometry(spec, isStandalone);
    case 'box':
      return buildBoxGeometry(spec, isStandalone);
    case 'wall':
      return buildWallGeometry(spec, isStandalone);
    case 'ramp':
      return buildRampGeometry(spec, isStandalone);
    case 'cylinder':
      return buildCylinderGeometry(spec, isStandalone);
    default:
      return null;
  }
}

/**
 * Loads all WebP textures for one floor and merges static geometries by shared material into
 * minimal draw calls (`MeshBasicMaterial` only, zero realtime lights, zero shadows).
 */
export async function buildFloorGroup(
  floor: TourFloorSpec,
  maxAnisotropy: number,
  cacheBustToken?: string | number,
  options?: BuildFloorOptions,
): Promise<BuiltFloor> {
  const excludePrefixes = options?.excludeMeshIdPrefixes;
  const isMeshExcluded = (meshId?: string): boolean =>
    Boolean(meshId && excludePrefixes && excludePrefixes.some((prefix) => meshId.startsWith(prefix)));
  const buckets = new Map<string, MaterialBucket>();
  const textureReqs = new Map<string, TextureRequest>();

  const getBucketIn = (
    targetMap: Map<string, MaterialBucket>,
    textureReq: TextureRequest | null,
    opts: {
      color: string;
      doubleSide: boolean;
      transparent: boolean;
      opacity: number;
      alphaTest: number;
      depthWrite: boolean;
      polygonOffset: boolean;
      renderOrder: number;
      fog: boolean;
    },
  ): MaterialBucket => {
    const texKey = textureReq ? `${textureReq.mode}:${textureReq.url}` : null;
    if (texKey && textureReq && !textureReqs.has(texKey)) {
      textureReqs.set(texKey, textureReq);
    }
    const key = [
      texKey ?? 'notex',
      opts.color.toLowerCase(),
      opts.doubleSide ? '2s' : '1s',
      opts.transparent ? 'tr' : 'op',
      opts.opacity.toFixed(2),
      opts.alphaTest.toFixed(2),
      opts.depthWrite ? 'dw' : 'ndw',
      opts.polygonOffset ? 'po' : 'npo',
      opts.renderOrder,
      opts.fog ? 'fg' : 'nfg',
    ].join('|');

    let bucket = targetMap.get(key);
    if (!bucket) {
      bucket = {
        textureKey: texKey,
        textureReq,
        ...opts,
        geometries: [],
      };
      targetMap.set(key, bucket);
    }
    return bucket;
  };

  const ingestMeshInto = (
    targetMap: Map<string, MaterialBucket>,
    spec: TourMeshSpec,
    shadingBase: { floorY: number; ceilingY: number; exterior: boolean },
    fallbackAtlas?: string,
    pivotOffset?: Vec3,
  ): void => {
    // Allow untextured clear architectural glass (`transparent: true` with no `uv`/`faceUvs`) or explicit `texture: ""`
    const explicitNoTexture =
      spec.texture === '' ||
      (!spec.texture &&
        Boolean(spec.transparent) &&
        !spec.uv &&
        !(spec.kind === 'box' && spec.faceUvs && Object.keys(spec.faceUvs).length > 0));
    const hasStandalone = typeof spec.texture === 'string' && spec.texture.length > 0;
    const texUrl = explicitNoTexture ? undefined : hasStandalone ? spec.texture : fallbackAtlas;
    const isTiling = hasStandalone && Boolean(spec.tileSize || spec.repeat);
    const texReq: TextureRequest | null = texUrl
      ? { url: texUrl, mode: isTiling ? 'tile' : hasStandalone ? 'photo' : 'atlas' }
      : null;

    const geo = buildMeshSpecGeometry(spec, hasStandalone);
    if (!geo) return;

    const transparent = Boolean(spec.transparent) || (spec.opacity !== undefined && spec.opacity < 0.99);
    const unshaded = shouldMeshBeUnshaded(spec, transparent);
    applyBakedVertexColors(geo, {
      floorY: shadingBase.floorY,
      ceilingY: shadingBase.ceilingY,
      exterior: shadingBase.exterior,
      unshaded,
    });

    if (pivotOffset) {
      geo.translate(-pivotOffset[0], -pivotOffset[1], -pivotOffset[2]);
    }

    const opacity = spec.opacity ?? 1;
    const depthWrite = spec.depthWrite ?? !transparent;
    const renderOrder = spec.renderOrder ?? (transparent ? 2 : 0);
    const bucket = getBucketIn(targetMap, texReq, {
      color: spec.color ?? '#ffffff',
      doubleSide: Boolean(spec.doubleSide),
      transparent,
      opacity,
      alphaTest: 0,
      depthWrite,
      polygonOffset: transparent,
      renderOrder,
      fog: spec.fog !== false,
    });
    bucket.geometries.push(geo);
  };

  const ingestCutoutInto = (
    targetMap: Map<string, MaterialBucket>,
    spec: TourCutoutSpec,
    pivotOffset?: Vec3,
  ): void => {
    const geo = buildCutoutGeometry(spec);
    if (!geo) return;
    ensureWhiteVertexColors(geo);
    if (pivotOffset) {
      geo.translate(-pivotOffset[0], -pivotOffset[1], -pivotOffset[2]);
    }

    const alphaTest = spec.alphaTest ?? 0.4;
    const transparent = spec.transparent ?? true;
    const opacity = spec.opacity ?? 1;
    const isTranslucentGlass = transparent && alphaTest < 0.05;

    const bucket = getBucketIn(
      targetMap,
      { url: spec.texture, mode: 'cutout' },
      {
        color: '#ffffff',
        doubleSide: spec.doubleSide ?? true,
        transparent,
        opacity,
        alphaTest,
        depthWrite: !isTranslucentGlass,
        polygonOffset: true,
        renderOrder: isTranslucentGlass ? 3 : 1,
        fog: true,
      },
    );
    bucket.geometries.push(geo);
  };

  const defaultFloorShading = {
    floorY: floor.elevationY,
    ceilingY: floor.elevationY + floor.ceilingHeight,
    exterior: false,
  };

  // Collect room meshes & cutouts
  for (const room of floor.rooms) {
    const isExteriorRoom =
      Boolean(floor.exterior) ||
      room.id === 'mat-tien-cong-ty' ||
      room.id.startsWith('san-thuong') ||
      floor.id === 'san-thuong' ||
      room.bounds.ceilingY - room.bounds.floorY > floor.ceilingHeight + 1.5;
    const roomShading = {
      floorY: room.bounds.floorY,
      ceilingY: room.bounds.ceilingY,
      exterior: isExteriorRoom,
    };
    for (const mesh of room.meshes) {
      if (isMeshExcluded(mesh.id)) continue;
      ingestMeshInto(buckets, mesh, roomShading, room.atlas);
    }
    for (const cutout of room.cutouts) {
      ingestCutoutInto(buckets, cutout);
    }
  }

  // Collect staircase meshes & cutouts
  for (const stair of floor.stairs) {
    if (stair.meshes) {
      for (const mesh of stair.meshes) {
        if (isMeshExcluded(mesh.id)) continue;
        ingestMeshInto(buckets, mesh, defaultFloorShading, stair.atlas);
      }
    }
    if (stair.cutouts) {
      for (const cutout of stair.cutouts) {
        ingestCutoutInto(buckets, cutout);
      }
    }
  }

  // Collect animated door leaves into isolated per-leaf bucket maps (sharing textureReqs)
  const doorBucketList: Array<{ spec: TourAnimatedDoorSpec; buckets: Map<string, MaterialBucket> }> = [];
  if (floor.animatedDoors) {
    for (const door of floor.animatedDoors) {
      const doorBuckets = new Map<string, MaterialBucket>();
      const offset: Vec3 | undefined = door.localSpace ? undefined : door.pivot;
      const doorShading = {
        floorY: floor.elevationY,
        ceilingY: floor.elevationY + floor.ceilingHeight,
        exterior: true,
      };
      for (const mesh of door.meshes) {
        ingestMeshInto(doorBuckets, mesh, doorShading, door.atlas, offset);
      }
      if (door.cutouts) {
        for (const cutout of door.cutouts) {
          ingestCutoutInto(doorBuckets, cutout, offset);
        }
      }
      doorBucketList.push({ spec: door, buckets: doorBuckets });
    }
  }

  // Collect real-time planar mirror specs from rooms and floor level
  const mirrorSpecs: TourMirrorSpec[] = [];
  for (const room of floor.rooms) {
    if (room.mirrors) {
      mirrorSpecs.push(...room.mirrors);
    }
  }
  if (floor.mirrors) {
    mirrorSpecs.push(...floor.mirrors);
  }

  // Load all required textures for this floor in parallel
  const loader = new THREE.TextureLoader();
  const loadedTextures = new Map<string, THREE.Texture>();
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));

  await Promise.all(
    Array.from(textureReqs.entries()).map(async ([texKey, req]) => {
      const fetchUrl = appendDevCacheBust(req.url, cacheBustToken);
      try {
        const tex = await loader.loadAsync(fetchUrl);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.flipY = true;
        if (req.mode === 'tile') {
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.generateMipmaps = true;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.anisotropy = aniso;
        } else if (req.mode === 'photo' || req.mode === 'atlas') {
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.generateMipmaps = true;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.anisotropy = aniso;
        } else {
          // Alpha-cutouts: disable mipmaps to eliminate transparent fringe haloes
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.generateMipmaps = false;
          tex.minFilter = THREE.LinearFilter;
          tex.magFilter = THREE.LinearFilter;
        }
        tex.needsUpdate = true;
        loadedTextures.set(texKey, tex);
      } catch (err) {
        console.warn(`[Tour] Không tải được texture: ${req.url}`, err);
      }
    }),
  );

  // Merge geometries per bucket and create final MeshBasicMaterial draw calls
  const group = new THREE.Group();
  group.name = `floor_${floor.id}`;

  const ownedGeometries: THREE.BufferGeometry[] = [];
  const ownedMaterials: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = Array.from(loadedTextures.values());

  let totalTriangles = 0;
  let drawCallEstimate = 0;

  const finalizeBucketsInto = (targetMap: Map<string, MaterialBucket>, parent: THREE.Object3D): void => {
    for (const bucket of targetMap.values()) {
      if (bucket.geometries.length === 0) continue;

      for (const g of bucket.geometries) {
        ensureWhiteVertexColors(g);
      }

      let merged: THREE.BufferGeometry | null;
      if (bucket.geometries.length === 1) {
        merged = bucket.geometries[0]!;
      } else {
        merged = mergeGeometries(bucket.geometries, false);
        for (const g of bucket.geometries) {
          g.dispose();
        }
      }
      if (!merged) continue;

      const posAttr = merged.getAttribute('position');
      if (posAttr) {
        totalTriangles += Math.floor(posAttr.count / 3);
      }

      const map = bucket.textureKey ? (loadedTextures.get(bucket.textureKey) ?? null) : null;
      const mat = new THREE.MeshBasicMaterial({
        map,
        color: new THREE.Color(bucket.color),
        vertexColors: true,
        side: bucket.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
        transparent: bucket.transparent,
        opacity: bucket.opacity,
        alphaTest: bucket.alphaTest,
        depthWrite: bucket.depthWrite,
        polygonOffset: bucket.polygonOffset,
        polygonOffsetFactor: bucket.polygonOffset ? -1 : 0,
        polygonOffsetUnits: bucket.polygonOffset ? -1 : 0,
        fog: bucket.fog,
        toneMapped: false,
      });

      const mesh = new THREE.Mesh(merged, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = bucket.renderOrder;
      parent.add(mesh);

      ownedGeometries.push(merged);
      ownedMaterials.push(mat);
      drawCallEstimate += 1;
    }
  };

  finalizeBucketsInto(buckets, group);

  const animatedDoors: BuiltAnimatedDoor[] = [];
  for (const entry of doorBucketList) {
    const pivotGroup = new THREE.Group();
    pivotGroup.name = `door_${entry.spec.id}`;
    pivotGroup.position.set(entry.spec.pivot[0], entry.spec.pivot[1], entry.spec.pivot[2]);
    finalizeBucketsInto(entry.buckets, pivotGroup);
    group.add(pivotGroup);

    const door: BuiltAnimatedDoor = {
      id: entry.spec.id,
      spec: entry.spec,
      pivotGroup,
      currentAngle: entry.spec.closedAngle,
      targetAngle: entry.spec.closedAngle,
      override: 'auto',
    };
    applyDoorPivotRotation(door);
    animatedDoors.push(door);
  }

  const mirrors: BuiltMirror[] = [];
  for (const mirrorSpec of mirrorSpecs) {
    if (options?.disableMirrors) {
      const fallback = buildStaticMirrorFallback(mirrorSpec);
      group.add(fallback.mesh);
      ownedGeometries.push(fallback.geometry);
      ownedMaterials.push(fallback.material);
      const posAttr = fallback.geometry.getAttribute('position');
      const idx = fallback.geometry.index;
      if (idx) {
        totalTriangles += Math.floor(idx.count / 3);
      } else if (posAttr) {
        totalTriangles += Math.floor(posAttr.count / 3);
      }
      drawCallEstimate += 1;
      continue;
    }

    const builtMirror = buildMirrorObject(mirrorSpec, options?.mirrorOptions);
    group.add(builtMirror.reflector);
    const posAttr = builtMirror.reflector.geometry.getAttribute('position');
    const idx = builtMirror.reflector.geometry.index;
    if (idx) {
      totalTriangles += Math.floor(idx.count / 3);
    } else if (posAttr) {
      totalTriangles += Math.floor(posAttr.count / 3);
    }
    drawCallEstimate += 1;
    mirrors.push(builtMirror);
  }

  let disposed = false;
  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    for (const m of mirrors) m.dispose();
    for (const g of ownedGeometries) g.dispose();
    for (const m of ownedMaterials) m.dispose();
    for (const t of ownedTextures) t.dispose();
    group.clear();
  };

  return {
    floorId: floor.id,
    group,
    animatedDoors,
    mirrors,
    drawCallEstimate,
    triangleCount: totalTriangles,
    textureCount: ownedTextures.length,
    dispose,
  };
}
