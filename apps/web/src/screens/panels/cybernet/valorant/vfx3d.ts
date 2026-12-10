import * as THREE from 'three';
import type {
  ValAgentId,
  ValChamberTrap,
  ValFireZone,
  ValIceWallSegment,
  ValLeerEye,
  ValMatchSnapshot,
  ValOrbitalStrike,
  ValProjectile,
  ValReconBolt,
  ValSlowZone,
  ValSmokeZone,
  ValSoulOrb,
  ValSpikeState,
  ValStimBeacon,
  ValTransientEvent,
} from '@cozy/game-data';
import type { ValTextureBundle } from './textures';

export interface ValPlacementPreview {
  kind: 'ice_wall' | 'tp' | 'smoke' | 'anchor' | 'trap' | 'orbital';
  x: number;
  y: number;
  z: number;
  yaw: number;
  rotated?: boolean;
}

// ==================== CUSTOM GLSL SHADERS (WEBGL1 & WEBGL2 SAFE) ====================

const SMOKE_VERT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uExpireWarn;

  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  void main() {
    vec3 displaced = position;
    if (uExpireWarn > 0.001) {
      float wave = sin(position.y * 11.0 - uTime * 20.0 + position.x * 5.0) * 0.032 * uExpireWarn;
      displaced += normalize(normal) * wave;
    }
    vLocalPos = displaced;
    vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const OMEN_SMOKE_FRAG_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uFade;
  uniform float uIsInner;
  uniform float uExpireWarn;

  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  float hash3(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash3(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash3(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash3(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash3(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash3(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash3(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash3(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash3(i + vec3(1.0, 1.0, 1.0));
    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    float nxy0 = mix(nx00, nx10, f.y);
    float nxy1 = mix(nx01, nx11, f.y);
    return mix(nxy0, nxy1, f.z);
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.54;
    for (int i = 0; i < 3; i++) {
      v += a * noise3(p);
      p = p * 2.07 + vec3(1.3, -0.9, 0.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 p = normalize(vLocalPos);
    float angle = uTime * (0.42 + uExpireWarn * 0.85) + p.y * 1.75;
    float ca = cos(angle);
    float sa = sin(angle);
    vec3 swirled = vec3(p.x * ca - p.z * sa, p.y, p.x * sa + p.z * ca);

    float n1 = fbm(swirled * 2.4 + vec3(0.0, -uTime * 0.38, uTime * 0.24));
    float n2 = fbm(swirled * 4.5 + vec3(n1 * 1.4, uTime * 0.52, -uTime * 0.26));
    float swirlMask = smoothstep(0.24, 0.82, n1 * 0.55 + n2 * 0.45);

    float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.55);
    float thinRim = pow(1.0 - clamp(ndv, 0.0, 1.0), 4.2);

    vec3 deepVoid = vec3(0.032, 0.020, 0.095);   // #080518
    vec3 violetMist = vec3(0.185, 0.085, 0.420); // #2f166b
    vec3 etherealRim = vec3(0.545, 0.361, 0.965);// #8b5cf6
    vec3 hotEdge = vec3(0.769, 0.710, 0.992);    // #c4b5fd

    vec3 col = mix(deepVoid, violetMist, swirlMask * 0.92);
    float vein = smoothstep(0.62, 0.78, n2) * (1.0 - fresnel * 0.5);
    col += etherealRim * vein * 0.26;

    // Authentic 1.5s VALORANT expiration ripple/flicker warning before dissolving!
    float warnRipple = 0.5 + 0.5 * sin(p.y * 14.0 - uTime * 24.0);
    float warnFlicker = 0.5 + 0.5 * sin(uTime * 34.0);
    vec3 warnGlow = hotEdge * (warnRipple * 0.35 + warnFlicker * 0.22) * uExpireWarn;

    if (uIsInner > 0.5) {
      // 100% OPAQUE hollow chamber interior wall (ZERO see-through outside!)
      col = mix(deepVoid * 0.92, violetMist * 1.08, swirlMask);
      col += etherealRim * (fresnel * 0.42 + vein * 0.2);
      col += warnGlow * 1.15;
      gl_FragColor = vec4(col * (0.85 + 0.15 * uFade), 1.0);
    } else {
      // 100% OPAQUE exterior with crisp ethereal Fresnel edge rim glow
      col += etherealRim * fresnel * 0.95;
      col += hotEdge * thinRim * 0.68;
      col += warnGlow;
      gl_FragColor = vec4(col * (0.85 + 0.15 * uFade), 1.0);
    }
  }
`;

const JETT_SMOKE_FRAG_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uFade;
  uniform float uIsInner;
  uniform float uExpireWarn;

  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  float hash3(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.13, 0.29, 0.17));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash3(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash3(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash3(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash3(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash3(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash3(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash3(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash3(i + vec3(1.0, 1.0, 1.0));
    return mix(
      mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
      mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
      f.z
    );
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 3; i++) {
      v += a * noise3(p);
      p = p * 2.1 + vec3(-0.8, 1.1, 0.5);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 p = normalize(vLocalPos);
    float twist = -uTime * (1.15 + uExpireWarn * 1.4) + p.y * 2.4;
    float ca = cos(twist);
    float sa = sin(twist);
    vec3 windP = vec3(p.x * ca - p.z * sa, p.y * 1.45, p.x * sa + p.z * ca);

    float billow = fbm(windP * 2.6 + vec3(uTime * 0.45, 0.0, -uTime * 0.35));
    float streaks = fbm(vec3(windP.x * 2.2, windP.y * 5.8, windP.z * 2.2) + vec3(-uTime * 0.8, 0.0, 0.0));

    float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.3);

    vec3 slateCloud = vec3(0.64, 0.74, 0.85);
    vec3 brightSilver = vec3(0.93, 0.97, 0.99);
    vec3 windCyan = vec3(0.50, 0.86, 0.99);

    vec3 col = mix(slateCloud, brightSilver, smoothstep(0.28, 0.78, billow));
    col = mix(col, windCyan, smoothstep(0.56, 0.84, streaks) * 0.36);

    float warnRipple = 0.5 + 0.5 * sin(p.y * 15.0 - uTime * 26.0);
    float warnFlicker = 0.5 + 0.5 * sin(uTime * 32.0);
    vec3 warnShift = mix(vec3(0.0), windCyan * 0.35 + vec3(0.18), (warnRipple * 0.65 + warnFlicker * 0.35) * uExpireWarn);

    if (uIsInner > 0.5) {
      // 100% OPAQUE Cloudburst inner wall (ZERO see-through outside!)
      col = mix(slateCloud * 0.78, brightSilver * 0.90, billow);
      col += windCyan * fresnel * 0.28 + warnShift;
      gl_FragColor = vec4(col, 1.0);
    } else {
      col += vec3(0.08, 0.09, 0.10) * max(0.0, p.y);
      col += mix(brightSilver, windCyan, 0.55) * fresnel * 0.58 + warnShift;
      gl_FragColor = vec4(col, 1.0);
    }
  }
`;

const BRIMSTONE_SMOKE_FRAG_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uFade;
  uniform float uIsInner;
  uniform float uExpireWarn;

  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  float hash3(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.21, 0.14, 0.33));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash3(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash3(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash3(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash3(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash3(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash3(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash3(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash3(i + vec3(1.0, 1.0, 1.0));
    return mix(
      mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
      mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
      f.z
    );
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 3; i++) {
      v += a * noise3(p);
      p = p * 2.05 + vec3(0.9, -0.7, 1.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 p = normalize(vLocalPos);
    float swirl = uTime * (0.34 + uExpireWarn * 0.75) - p.y * 1.4;
    float ca = cos(swirl);
    float sa = sin(swirl);
    vec3 q = vec3(p.x * ca - p.z * sa, p.y, p.x * sa + p.z * ca);

    float cloud1 = fbm(q * 2.8 + vec3(0.0, -uTime * 0.25, uTime * 0.18));
    float cloud2 = fbm(q * 5.0 + vec3(cloud1 * 1.2, uTime * 0.3, -uTime * 0.2));
    float density = smoothstep(0.22, 0.82, cloud1 * 0.6 + cloud2 * 0.4);

    float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.4);

    vec3 deepSoot = vec3(0.145, 0.115, 0.098);
    vec3 warmTaupe = vec3(0.360, 0.285, 0.225);
    vec3 amberEmber = vec3(0.976, 0.451, 0.086);
    vec3 hotAmber = vec3(0.992, 0.749, 0.350);

    vec3 col = mix(deepSoot, warmTaupe, density);
    float emberVein = smoothstep(0.65, 0.82, cloud2);
    col += amberEmber * emberVein * 0.32;

    float warnRipple = 0.5 + 0.5 * sin(p.y * 14.0 - uTime * 22.0);
    float warnFlicker = 0.5 + 0.5 * sin(uTime * 30.0);
    vec3 warnGlow = hotAmber * (warnRipple * 0.34 + warnFlicker * 0.22) * uExpireWarn;

    if (uIsInner > 0.5) {
      // 100% SOLID opaque smoke interior
      col = mix(deepSoot * 0.78, warmTaupe * 0.82, density);
      col += amberEmber * fresnel * 0.36 + warnGlow;
      gl_FragColor = vec4(col, 1.0);
    } else {
      col += vec3(0.09, 0.06, 0.04) * max(0.0, p.y);
      col += amberEmber * fresnel * 0.72 + hotAmber * pow(1.0 - clamp(ndv, 0.0, 1.0), 4.0) * 0.42;
      col += warnGlow;
      gl_FragColor = vec4(col, 1.0);
    }
  }
`;

const FIRE_VERT_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FIRE_FRAG_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;

  varying vec2 vUv;

  float hash2(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash2(i);
    float b = hash2(i + vec2(1.0, 0.0));
    float c = hash2(i + vec2(0.0, 1.0));
    float d = hash2(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm2(vec2 p) {
    float v = 0.0;
    float a = 0.54;
    for (int i = 0; i < 3; i++) {
      v += a * noise2(p);
      p = p * 2.08 + vec2(1.7, 2.3);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = vUv;
    float xEdge = 1.0 - abs(uv.x * 2.0 - 1.0);
    float horizMask = smoothstep(0.0, 0.28, xEdge);

    // Rising warped flame tongues
    float sway = sin(uv.y * 5.2 - uTime * 6.5 + uSeed) * 0.08 * uv.y;
    vec2 flowUv = vec2((uv.x + sway) * 3.8 + uSeed, uv.y * 2.7 - uTime * 2.65);
    float n1 = fbm2(flowUv);
    float n2 = fbm2(flowUv * 1.9 - vec2(0.0, uTime * 1.9));
    float flameShape = (n1 * 0.62 + n2 * 0.38) * horizMask;

    // Taper flame body smoothly toward licking tips at top
    float heightFade = smoothstep(1.0, 0.14, uv.y);
    float density = smoothstep(0.18, 0.62, flameShape + heightFade * 0.62 - uv.y * 0.56);
    if (density < 0.02) discard;

    // Incandescent gold core (#fef08a) -> vivid orange (#f97316) -> smoky crimson tips (#dc2626)
    vec3 coreGold = vec3(0.996, 0.941, 0.541);
    vec3 vividOrange = vec3(0.976, 0.451, 0.086);
    vec3 crimsonTip = vec3(0.863, 0.149, 0.149);

    float heat = clamp((1.0 - uv.y * 1.15) * 0.72 + n2 * 0.5, 0.0, 1.0);
    vec3 col = mix(crimsonTip, vividOrange, smoothstep(0.15, 0.55, heat));
    col = mix(col, coreGold, smoothstep(0.55, 0.92, heat));

    // Soft base anchor fade so fire blends seamlessly into floor
    float baseFade = smoothstep(0.0, 0.06, uv.y);
    gl_FragColor = vec4(col, density * baseFade * 0.92);
  }
`;

const SONAR_DOME_FRAG_SHADER = /* glsl */ `
  uniform float uProgress;
  uniform vec3 uColor;

  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  void main() {
    float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.4);
    // Animated sonar scanline bands sweeping vertically across expanding dome
    float scan = 0.5 + 0.5 * sin(vLocalPos.y * 18.0 - uProgress * 16.0);
    float alpha = (fresnel * 0.85 + scan * 0.14) * (1.0 - uProgress);
    vec3 col = mix(uColor, vec3(0.9, 0.98, 1.0), fresnel * 0.65);
    gl_FragColor = vec4(col, alpha * 0.82);
  }
`;

// ==================== VFX INTERFACES ====================

interface SmokeVisual {
  root: THREE.Group;
  domeGroup: THREE.Group;
  travelGroup: THREE.Group;
  dropBeam: THREE.Mesh | null;
  dropRing: THREE.Mesh | null;
  outerMat: THREE.ShaderMaterial;
  innerMat: THREE.ShaderMaterial;
  groundMat: THREE.MeshBasicMaterial;
  kind: 'omen' | 'jett' | 'brimstone';
  style: 'hollow' | 'solid';
  radius: number;
  createdAt: number;
  bloomAt: number;
  expiresAt: number;
  hasBloomedBurst: boolean;
}

interface IceWallVisual {
  group: THREE.Group;
  iceMat: THREE.MeshStandardMaterial;
  crackMat: THREE.MeshBasicMaterial;
  lastHp: number;
  jitterTimer: number;
  basePos: THREE.Vector3;
  baseY1: number;
  height: number;
  createdAt: number;
  fortifiedAt: number;
  wasFortified: boolean;
}

interface FireVisual {
  group: THREE.Group;
  kind: 'molly' | 'wall_seg';
  fireMats: THREE.ShaderMaterial[];
  radius: number;
  height: number;
  emberTimer: number;
}

interface SlowVisual {
  group: THREE.Group;
  crystals: THREE.Mesh[];
  isGolden: boolean;
}

interface ReconBoltVisual {
  group: THREE.Group;
  beacon: THREE.Mesh;
}

interface LeerEyeVisual {
  group: THREE.Group;
  corona: THREE.Group;
  irisFront: THREE.Mesh;
  irisBack: THREE.Mesh;
  scleraMat: THREE.MeshStandardMaterial;
  lastHp: number;
  hitFlash: number;
  baseY: number;
}

interface SoulOrbVisual {
  group: THREE.Group;
  ring: THREE.Mesh;
  baseY: number;
  expiresAt: number;
}

interface DevourBeamVisual {
  group: THREE.Group;
  beamGroup: THREE.Group;
  sourceOrb: THREE.Mesh;
  rings: THREE.Mesh[];
  coreMesh: THREE.Mesh;
  auraMesh: THREE.Mesh;
}

interface StimBeaconVisual {
  group: THREE.Group;
  emitter: THREE.Mesh;
  auraRing: THREE.Mesh;
  auraMat: THREE.MeshBasicMaterial;
  moteTimer: number;
  radius: number;
}

interface OrbitalStrikeVisual {
  group: THREE.Group;
  warnGroup: THREE.Group;
  beamGroup: THREE.Group;
  warnCylMat: THREE.MeshBasicMaterial;
  warnReticle: THREE.Mesh;
  warnLockRing: THREE.Mesh;
  coreMesh: THREE.Mesh;
  midMesh: THREE.Mesh;
  outerMesh: THREE.Mesh;
  beamRings: THREE.Mesh[];
  shockTimer: number;
  radius: number;
  activeAt: number;
  expiresAt: number;
  didImpactBurst: boolean;
}

interface ChamberTrapVisual {
  group: THREE.Group;
  turret: THREE.Group;
  lensMat: THREE.MeshStandardMaterial;
  alertRing: THREE.Mesh;
  triggered: boolean;
}

interface ChamberAnchorVisual {
  group: THREE.Group;
  crystal: THREE.Mesh;
  rings: THREE.Group;
  rangeRing: THREE.Mesh;
  lastHp: number;
}

interface OmenShroudedStepVisual {
  root: THREE.Group;
  originGroup: THREE.Group;
  originRibbons: THREE.Group;
  targetGroup: THREE.Group;
  targetVortex: THREE.Group;
  targetRibbons: THREE.Group;
  wispTimer: number;
}

interface ProjectileVisual {
  group: THREE.Group;
  kind: ValProjectile['kind'];
  trailPoints: THREE.Vector3[];
  trailLine: THREE.Line;
  trailGeom: THREE.BufferGeometry;
}

interface TransientEffect {
  mesh: THREE.Object3D;
  age: number;
  duration: number;
  update: (t: number, dt: number) => void;
  cleanup: () => void;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rotVx: number;
  rotVy: number;
  gravity: number;
  age: number;
  maxAge: number;
  mat: THREE.MeshBasicMaterial;
}

const UP_VEC = new THREE.Vector3(0, 1, 0);

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

export class ValorantVfxManager {
  readonly group = new THREE.Group();

  private readonly textures: ValTextureBundle;
  private readonly lowQuality: boolean;

  // Shared reusable geometries
  private readonly sphereGeoOuter: THREE.SphereGeometry;
  private readonly sphereGeoInner: THREE.SphereGeometry;
  private readonly unitBoxGeo: THREE.BoxGeometry;
  private readonly unitCylinderGeo: THREE.CylinderGeometry;
  private readonly ringGeo: THREE.RingGeometry;
  private readonly torusGeo: THREE.TorusGeometry;
  private readonly shardGeo: THREE.OctahedronGeometry;
  private readonly sparkGeo: THREE.BoxGeometry;
  private readonly discGeo: THREE.CircleGeometry;
  private readonly flamePlaneGeo: THREE.PlaneGeometry;
  private readonly crystalPrismGeo: THREE.CylinderGeometry;
  private readonly crystalSpireGeo: THREE.ConeGeometry;
  private readonly anchorRangeRingGeo: THREE.RingGeometry;

  private readonly smokes = new Map<string, SmokeVisual>();
  private readonly iceWalls = new Map<string, IceWallVisual>();
  private readonly fires = new Map<string, FireVisual>();
  private readonly slows = new Map<string, SlowVisual>();
  private readonly reconBolts = new Map<string, ReconBoltVisual>();
  private readonly leerEyes = new Map<string, LeerEyeVisual>();
  private readonly soulOrbs = new Map<string, SoulOrbVisual>();
  private readonly devourBeams = new Map<string, DevourBeamVisual>();
  private readonly stimBeacons = new Map<string, StimBeaconVisual>();
  private readonly orbitalStrikes = new Map<string, OrbitalStrikeVisual>();
  private readonly chamberTraps = new Map<string, ChamberTrapVisual>();
  private readonly chamberAnchors = new Map<string, ChamberAnchorVisual>();
  private readonly omenSteps = new Map<string, OmenShroudedStepVisual>();
  private readonly projectiles = new Map<string, ProjectileVisual>();
  private readonly phoenixAnchors = new Map<string, THREE.Group>();
  private readonly omenShades = new Map<string, THREE.Group>();
  private readonly empressAuras = new Map<string, THREE.Group>();

  private readonly transients: TransientEffect[] = [];
  private readonly particles: BurstParticle[] = [];

  // 3D Planted / Dropped Spike
  private readonly spikeGroup: THREE.Group;
  private readonly spikeCoreMat: THREE.MeshStandardMaterial;
  private readonly spikeRingA: THREE.Mesh;
  private readonly spikeRingB: THREE.Mesh;
  private readonly spikePulseRing: THREE.Mesh;
  private readonly spikePulseMat: THREE.MeshBasicMaterial;
  private spikePulseTimer = 0;

  // 3D Placement Ghosts (Sage Ice Wall / Omen TP / Omen Smoke)
  private readonly ghostRoot = new THREE.Group();
  private readonly ghostIceWall = new THREE.Group();
  private readonly ghostTp = new THREE.Group();
  private readonly ghostSmoke = new THREE.Group();
  private readonly ghostIceMat: THREE.MeshBasicMaterial;
  private readonly ghostTpMat: THREE.MeshBasicMaterial;
  private readonly ghostSmokeMat: THREE.MeshBasicMaterial;

  private lastProcessedEventId = 0;
  private lastMatchId = '';
  private timeSec = 0;

  private readonly ownMaterials: THREE.Material[] = [];
  private readonly ownGeometries: THREE.BufferGeometry[] = [];

  constructor(textures: ValTextureBundle, lowQuality: boolean) {
    this.textures = textures;
    this.lowQuality = lowQuality;

    const segs = lowQuality ? 20 : 28;
    const rings = lowQuality ? 14 : 20;
    this.sphereGeoOuter = this.trackGeo(new THREE.SphereGeometry(1, segs, rings));
    this.sphereGeoInner = this.trackGeo(new THREE.SphereGeometry(0.965, segs, rings));
    this.unitBoxGeo = this.trackGeo(new THREE.BoxGeometry(1, 1, 1));
    this.unitCylinderGeo = this.trackGeo(new THREE.CylinderGeometry(1, 1, 1, lowQuality ? 10 : 14));
    this.ringGeo = this.trackGeo(new THREE.RingGeometry(0.76, 1.0, lowQuality ? 20 : 32));
    this.torusGeo = this.trackGeo(new THREE.TorusGeometry(1, 0.032, 8, lowQuality ? 20 : 32));
    this.shardGeo = this.trackGeo(new THREE.OctahedronGeometry(0.14, 0));
    this.sparkGeo = this.trackGeo(new THREE.BoxGeometry(0.055, 0.055, 0.14));
    this.discGeo = this.trackGeo(new THREE.CircleGeometry(1, lowQuality ? 20 : 32));
    this.flamePlaneGeo = this.trackGeo(new THREE.PlaneGeometry(1, 1));
    // Faceted 6-sided glacial crystal prism & sharp pyramid spire for Sage's Ice Wall
    this.crystalPrismGeo = this.trackGeo(new THREE.CylinderGeometry(0.24, 0.48, 1.0, 6));
    this.crystalSpireGeo = this.trackGeo(new THREE.ConeGeometry(0.36, 1.0, 6));
    this.anchorRangeRingGeo = this.trackGeo(new THREE.RingGeometry(17.82, 18.0, lowQuality ? 40 : 64));

    // ---- Build Sleek Matte-Dark 3D VALORANT Spike ----
    this.spikeGroup = new THREE.Group();
    this.spikeGroup.visible = false;
    const steelMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x161d29, roughness: 0.34, metalness: 0.86 }),
    );
    const trimMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x4b5c72, roughness: 0.28, metalness: 0.9 }),
    );
    this.spikeCoreMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 1.9,
        roughness: 0.14,
      }),
    );

    // 3 Hinged mechanical stabilizer legs gripping the ground
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const legUpper = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.075, 0.28, 0.1)), steelMat);
      legUpper.position.set(Math.sin(a) * 0.16, 0.16, Math.cos(a) * 0.16);
      legUpper.rotation.y = a;
      legUpper.rotation.x = 0.38;
      this.spikeGroup.add(legUpper);

      const footPad = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.11, 0.045, 0.18)), trimMat);
      footPad.position.set(Math.sin(a) * 0.24, 0.025, Math.cos(a) * 0.24);
      footPad.rotation.y = a;
      this.spikeGroup.add(footPad);
    }
    // Lower + upper chamfered containment shells
    const lowerCap = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.13, 0.18, 0.22, 6)), steelMat);
    lowerCap.position.y = 0.15;
    this.spikeGroup.add(lowerCap);

    const upperCap = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.095, 0.15, 0.25, 6)),
      steelMat,
    );
    upperCap.position.y = 0.62;
    this.spikeGroup.add(upperCap);

    // Luminous Radianite energy core crystal inside Spike
    const core = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.125, 0)), this.spikeCoreMat);
    core.scale.set(0.75, 1.8, 0.75);
    core.position.y = 0.4;
    this.spikeGroup.add(core);

    // Spinning gyroscopic stabilizer rings
    this.spikeRingA = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.17, 0.016, 8, 22)), trimMat);
    this.spikeRingA.position.y = 0.4;
    this.spikeRingA.rotation.x = Math.PI / 2;
    this.spikeGroup.add(this.spikeRingA);

    this.spikeRingB = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.2, 0.013, 8, 22)),
      this.spikeCoreMat,
    );
    this.spikeRingB.position.y = 0.4;
    this.spikeRingB.rotation.x = 0.55;
    this.spikeGroup.add(this.spikeRingB);

    // Crisp ground shockwave pulse ring on every Spike beep
    this.spikePulseMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff3b54,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.spikePulseRing = new THREE.Mesh(this.ringGeo, this.spikePulseMat);
    this.spikePulseRing.rotation.x = -Math.PI / 2;
    this.spikePulseRing.position.y = 0.05;
    this.spikeGroup.add(this.spikePulseRing);

    this.group.add(this.spikeGroup);

    // ---- Build 3D Placement Ghosts (with sculpted crystal silhouette for Sage Ice Wall!) ----
    this.ghostIceMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      }),
    );
    const iceEdgeMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xa7f3d0,
        wireframe: true,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      }),
    );
    // Exact 4 Sage ice segments (segW = 1.3, segT = 0.75, segH = 2.8) rendered as jagged spires
    for (let i = 0; i < 4; i++) {
      const offset = (i - 1.5) * 1.3;
      const segCrystal = new THREE.Mesh(this.crystalPrismGeo, this.ghostIceMat);
      segCrystal.scale.set(1.22, 2.75, 0.78);
      segCrystal.position.set(offset, 1.375, 0);
      this.ghostIceWall.add(segCrystal);

      const wire = new THREE.Mesh(this.crystalPrismGeo, iceEdgeMat);
      wire.scale.set(1.24, 2.77, 0.8);
      wire.position.set(offset, 1.375, 0);
      this.ghostIceWall.add(wire);
    }

    this.ghostTpMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x8b5cf6,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const tpRing = new THREE.Mesh(this.ringGeo, this.ghostTpMat);
    tpRing.rotation.x = -Math.PI / 2;
    tpRing.scale.setScalar(0.65);
    tpRing.position.y = 0.06;
    this.ghostTp.add(tpRing);
    const tpPillar = new THREE.Mesh(this.unitCylinderGeo, this.ghostTpMat);
    tpPillar.scale.set(0.36, 1.85, 0.36);
    tpPillar.position.y = 0.92;
    this.ghostTp.add(tpPillar);

    this.ghostSmokeMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x7c3aed,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      }),
    );
    const smokeGhostSphere = new THREE.Mesh(this.sphereGeoOuter, this.ghostSmokeMat);
    smokeGhostSphere.scale.setScalar(3.75);
    smokeGhostSphere.position.y = 3.75 * 0.52;
    this.ghostSmoke.add(smokeGhostSphere);
    const smokeGhostRing = new THREE.Mesh(this.ringGeo, this.ghostTpMat);
    smokeGhostRing.rotation.x = -Math.PI / 2;
    smokeGhostRing.scale.setScalar(3.75);
    smokeGhostRing.position.y = 0.06;
    this.ghostSmoke.add(smokeGhostRing);

    this.ghostIceWall.visible = false;
    this.ghostTp.visible = false;
    this.ghostSmoke.visible = false;
    this.ghostRoot.add(this.ghostIceWall, this.ghostTp, this.ghostSmoke);
    this.group.add(this.ghostRoot);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.ownGeometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.ownMaterials.push(m);
    return m;
  }

  setPlacementPreview(preview: ValPlacementPreview | null): void {
    this.ghostIceWall.visible = false;
    this.ghostTp.visible = false;
    this.ghostSmoke.visible = false;
    if (!preview) return;

    if (preview.kind === 'ice_wall') {
      this.ghostIceWall.visible = true;
      this.ghostIceWall.position.set(preview.x, preview.y, preview.z);
      const facingNS = Math.abs(Math.cos(preview.yaw)) >= Math.abs(Math.sin(preview.yaw));
      const runAlongX = preview.rotated ? !facingNS : facingNS;
      this.ghostIceWall.rotation.y = runAlongX ? 0 : Math.PI / 2;
    } else if (preview.kind === 'tp' || preview.kind === 'anchor' || preview.kind === 'trap') {
      this.ghostTp.visible = true;
      this.ghostTpMat.color.setHex(
        preview.kind === 'anchor' || preview.kind === 'trap' ? 0xfacc15 : 0x8b5cf6,
      );
      this.ghostTp.position.set(preview.x, preview.y, preview.z);
    } else if (preview.kind === 'smoke' || preview.kind === 'orbital') {
      this.ghostSmoke.visible = true;
      this.ghostSmokeMat.color.setHex(preview.kind === 'orbital' ? 0xf97316 : 0x7c3aed);
      this.ghostSmoke.position.set(preview.x, preview.y, preview.z);
    }
  }

  syncSnapshot(snapshot: ValMatchSnapshot, viewerId = ''): ValTransientEvent[] {
    if (snapshot.matchId !== this.lastMatchId) {
      this.lastMatchId = snapshot.matchId;
      this.lastProcessedEventId = 0;
    }

    const ownerAgents = new Map<string, ValAgentId>();
    for (const p of snapshot.participants) {
      if (p.agent) ownerAgents.set(p.id, p.agent);
    }

    this.syncSmokes(snapshot.smokes, snapshot.now);
    this.syncIceWalls(snapshot.iceWalls, snapshot.now);
    this.syncFires(snapshot.fires);
    this.syncSlows(snapshot.slows, ownerAgents);
    this.syncReconBolts(snapshot.reconBolts);
    this.syncLeerEyes(snapshot.leerEyes ?? [], snapshot.now);
    this.syncSoulOrbs(snapshot.soulOrbs ?? [], snapshot.now);
    this.syncStimBeacons(snapshot.stimBeacons ?? []);
    this.syncOrbitalStrikes(snapshot.orbitalStrikes ?? [], snapshot.now);
    this.syncChamberTraps(snapshot.chamberTraps ?? []);
    this.syncProjectiles(snapshot.projectiles);
    this.syncSpike(snapshot.spike, snapshot.now);
    this.syncSpecialUltEntities(snapshot, viewerId);

    const freshEvents: ValTransientEvent[] = [];
    for (const ev of snapshot.events) {
      if (ev.id > this.lastProcessedEventId) {
        freshEvents.push(ev);
      }
    }
    if (freshEvents.length > 0) {
      const last = freshEvents[freshEvents.length - 1];
      if (last) this.lastProcessedEventId = last.id;
      for (const ev of freshEvents) {
        this.spawnEventVfx(ev);
      }
    }
    return freshEvents;
  }

  // ==================== 100% OPAQUE VOLUMETRIC SMOKES (OMEN / JETT / BRIMSTONE) ====================

  private syncSmokes(smokes: readonly ValSmokeZone[], nowMs: number): void {
    const aliveIds = new Set<string>();
    for (const s of smokes) {
      aliveIds.add(s.id);
      let vis = this.smokes.get(s.id);
      if (!vis) {
        vis = this.createSmokeVisual(s);
        this.smokes.set(s.id, vis);
        this.group.add(vis.root);
      }
      vis.createdAt = s.createdAt;
      vis.bloomAt = s.bloomAt;
      vis.expiresAt = s.expiresAt;

      const targetCenterY = s.y + s.radius * 0.52;
      const travelMs = Math.max(0, s.bloomAt - s.createdAt);

      if (travelMs > 10 && nowMs < s.bloomAt) {
        // Pre-bloom travel phase: Omen flying shadow orb OR Brimstone Sky Smoke orbital drop!
        const t = THREE.MathUtils.clamp((nowMs - s.createdAt) / travelMs, 0, 1);
        vis.domeGroup.visible = false;
        vis.travelGroup.visible = true;

        if (s.kind === 'brimstone') {
          const startY = s.originY ?? 22;
          const dropEase = t * t;
          const curY = THREE.MathUtils.lerp(startY, s.y + 0.45, dropEase);
          vis.travelGroup.position.set(s.x, curY, s.z);
          if (vis.dropBeam) {
            const beamLen = Math.max(1.5, startY - curY + 4);
            vis.dropBeam.scale.set(0.32 * (1 - t * 0.35), beamLen, 0.32 * (1 - t * 0.35));
            vis.dropBeam.position.set(0, beamLen * 0.5, 0);
          }
          if (vis.dropRing) {
            vis.dropRing.position.set(0, s.y + 0.06 - curY, 0);
            const ringScale = s.radius * (0.28 + t * 0.72);
            vis.dropRing.scale.setScalar(ringScale);
          }
        } else {
          // Omen Dark Cover traveling dark-violet shadow orb flying from Omen to destination!
          const ox = s.originX ?? s.x;
          const oy = s.originY ?? targetCenterY;
          const oz = s.originZ ?? s.z;
          const easeT = 1 - Math.pow(1 - t, 2);
          vis.travelGroup.position.set(
            THREE.MathUtils.lerp(ox, s.x, easeT),
            THREE.MathUtils.lerp(oy, targetCenterY, easeT),
            THREE.MathUtils.lerp(oz, s.z, easeT),
          );
          vis.travelGroup.rotation.y += 0.14;
          vis.travelGroup.rotation.x += 0.08;
        }
        continue;
      }

      // Bloomed 100% OPAQUE tactical smoke dome!
      vis.travelGroup.visible = false;
      vis.domeGroup.visible = true;
      vis.domeGroup.position.set(s.x, targetCenterY, s.z);

      if (!vis.hasBloomedBurst && travelMs > 10) {
        vis.hasBloomedBurst = true;
        if (s.kind === 'brimstone') {
          this.spawnSonarDome(s.x, s.y + 0.5, s.z, s.radius * 1.05, 0xf97316, 0.42);
          this.spawnParticleBurst(s.x, s.y + 0.6, s.z, 12, 0xfb923c, 5.2, 0.48, false);
        } else {
          this.spawnParticleBurst(s.x, targetCenterY, s.z, 8, 0x8b5cf6, 4.2, 0.4, false);
        }
      }

      const bloomAgeSec = Math.max(0, (nowMs - s.bloomAt) / 1000);
      const remSec = Math.max(0, (s.expiresAt - nowMs) / 1000);
      const growT = Math.min(1, bloomAgeSec / 0.26);
      const easeGrow = 1 - Math.pow(1 - growT, 3);
      // 1.5s VALORANT expiration warning ripple/flicker, then crisp collapse in last 0.28s
      const expireWarn = remSec < 1.5 ? THREE.MathUtils.clamp((1.5 - remSec) / 1.5, 0, 1) : 0;
      const dissolveScale = remSec < 0.28 ? Math.max(0.02, remSec / 0.28) : 1;
      const scale = s.radius * (0.14 + easeGrow * 0.86) * dissolveScale;

      vis.domeGroup.scale.setScalar(scale);

      const uFadeOut = vis.outerMat.uniforms.uFade;
      const uFadeIn = vis.innerMat.uniforms.uFade;
      const uWarnOut = vis.outerMat.uniforms.uExpireWarn;
      const uWarnIn = vis.innerMat.uniforms.uExpireWarn;
      if (uFadeOut) uFadeOut.value = dissolveScale;
      if (uFadeIn) uFadeIn.value = dissolveScale;
      if (uWarnOut) uWarnOut.value = expireWarn;
      if (uWarnIn) uWarnIn.value = expireWarn;

      const baseGroundOp = s.kind === 'omen' ? 0.38 : s.kind === 'brimstone' ? 0.44 : 0.28;
      vis.groundMat.opacity = baseGroundOp * dissolveScale;
    }

    for (const [id, vis] of this.smokes.entries()) {
      if (!aliveIds.has(id)) {
        this.group.remove(vis.root);
        vis.outerMat.dispose();
        vis.innerMat.dispose();
        vis.groundMat.dispose();
        vis.travelGroup.traverse((o) => {
          if (o instanceof THREE.Mesh && o.material instanceof THREE.Material) o.material.dispose();
        });
        this.smokes.delete(id);
      }
    }
  }

  private createSmokeVisual(s: ValSmokeZone): SmokeVisual {
    const root = new THREE.Group();
    const domeGroup = new THREE.Group();
    const travelGroup = new THREE.Group();
    travelGroup.visible = false;
    root.add(domeGroup, travelGroup);

    const fragShader =
      s.kind === 'omen'
        ? OMEN_SMOKE_FRAG_SHADER
        : s.kind === 'brimstone'
          ? BRIMSTONE_SMOKE_FRAG_SHADER
          : JETT_SMOKE_FRAG_SHADER;

    // 100% OPAQUE exterior shell (transparent: false, depthWrite: true — ZERO see-through!)
    const outerMat = new THREE.ShaderMaterial({
      vertexShader: SMOKE_VERT_SHADER,
      fragmentShader: fragShader,
      uniforms: {
        uTime: { value: this.timeSec },
        uFade: { value: 1 },
        uIsInner: { value: 0 },
        uExpireWarn: { value: 0 },
      },
      transparent: false,
      depthWrite: true,
      side: THREE.FrontSide,
    });
    const outerMesh = new THREE.Mesh(this.sphereGeoOuter, outerMat);
    outerMesh.renderOrder = 2;
    domeGroup.add(outerMesh);

    // 100% OPAQUE BackSide inner chamber dome wall (transparent: false, depthWrite: true —
    // ZERO walls or enemies outside the smoke can EVER be seen through the smoke wall!)
    const innerMat = new THREE.ShaderMaterial({
      vertexShader: SMOKE_VERT_SHADER,
      fragmentShader: fragShader,
      uniforms: {
        uTime: { value: this.timeSec },
        uFade: { value: 1 },
        uIsInner: { value: 1 },
        uExpireWarn: { value: 0 },
      },
      transparent: false,
      depthWrite: true,
      side: THREE.BackSide,
    });
    const innerMesh = new THREE.Mesh(this.sphereGeoInner, innerMat);
    innerMesh.renderOrder = 3;
    domeGroup.add(innerMesh);

    // Soft atmospheric ground contact mist halo
    const groundColor = s.kind === 'omen' ? 0x6d28d9 : s.kind === 'brimstone' ? 0xf97316 : 0xbae6fd;
    const groundMat = new THREE.MeshBasicMaterial({
      color: groundColor,
      transparent: true,
      opacity: s.kind === 'omen' ? 0.38 : s.kind === 'brimstone' ? 0.44 : 0.28,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const groundRing = new THREE.Mesh(this.ringGeo, groundMat);
    groundRing.rotation.x = -Math.PI / 2;
    groundRing.position.y = -0.5;
    groundRing.scale.setScalar(0.94);
    domeGroup.add(groundRing);

    // Pre-bloom travel visual (Brimstone orbital sky-drop pod + orange drop beam OR Omen flying dark-violet orb!)
    let dropBeam: THREE.Mesh | null = null;
    let dropRing: THREE.Mesh | null = null;
    if (s.kind === 'brimstone') {
      const podMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
      const beamMat = new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xfb923c,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const pod = new THREE.Mesh(this.sphereGeoOuter, podMat);
      pod.scale.set(0.45, 0.78, 0.45);
      travelGroup.add(pod);

      dropBeam = new THREE.Mesh(this.unitCylinderGeo, beamMat);
      dropBeam.scale.set(0.32, 12, 0.32);
      dropBeam.position.y = 6;
      travelGroup.add(dropBeam);

      dropRing = new THREE.Mesh(this.ringGeo, ringMat);
      dropRing.rotation.x = -Math.PI / 2;
      travelGroup.add(dropRing);
    } else if (s.kind === 'omen') {
      const orbCoreMat = new THREE.MeshBasicMaterial({ color: 0x160836 });
      const orbGlowMat = new THREE.MeshBasicMaterial({
        color: 0x8b5cf6,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const core = new THREE.Mesh(this.sphereGeoOuter, orbCoreMat);
      core.scale.setScalar(0.42);
      travelGroup.add(core);
      const r1 = new THREE.Mesh(this.torusGeo, orbGlowMat);
      r1.scale.setScalar(0.65);
      r1.rotation.x = 0.6;
      travelGroup.add(r1);
      const r2 = new THREE.Mesh(this.torusGeo, orbGlowMat);
      r2.scale.setScalar(0.76);
      r2.rotation.y = 0.85;
      travelGroup.add(r2);
    }

    return {
      root,
      domeGroup,
      travelGroup,
      dropBeam,
      dropRing,
      outerMat,
      innerMat,
      groundMat,
      kind: s.kind,
      style: s.style ?? (s.kind === 'brimstone' ? 'solid' : 'hollow'),
      radius: s.radius,
      createdAt: s.createdAt,
      bloomAt: s.bloomAt,
      expiresAt: s.expiresAt,
      hasBloomedBurst: false,
    };
  }

  // ==================== SCULPTED JAGGED CRYSTALLINE SAGE ICE WALL ====================

  private syncIceWalls(segments: readonly ValIceWallSegment[], nowMs: number): void {
    const aliveIds = new Set<string>();
    for (const seg of segments) {
      if (seg.hp <= 0) continue;
      aliveIds.add(seg.id);
      const w = Math.max(0.25, seg.x2 - seg.x1);
      const h = Math.max(0.25, seg.y2 - seg.y1);
      const d = Math.max(0.25, seg.z2 - seg.z1);
      const cx = (seg.x1 + seg.x2) * 0.5;
      const cy = (seg.y1 + seg.y2) * 0.5;
      const cz = (seg.z1 + seg.z2) * 0.5;

      let vis = this.iceWalls.get(seg.id);
      if (!vis) {
        const group = new THREE.Group();
        const seed = hashSeed(seg.id);
        const alongX = w >= d;
        const majorSpan = Math.max(w, d);
        const minorSpan = Math.min(w, d);

        // Rich faceted glacial crystal material (flatShading catches sunlit specular facets!)
        const iceMat = new THREE.MeshStandardMaterial({
          map: this.textures.iceWall,
          color: 0xd8f8ff,
          emissive: 0x0ea5e9,
          emissiveIntensity: 0.36,
          roughness: 0.14,
          metalness: 0.18,
          flatShading: true,
          transparent: true,
          opacity: 0.94,
        });
        const crackMat = new THREE.MeshBasicMaterial({
          map: this.textures.iceCrack,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });

        const addCrystalSpire = (
          ox: number,
          oz: number,
          radX: number,
          spireH: number,
          radZ: number,
          tiltX: number,
          tiltZ: number,
          yaw: number,
          useCone = false,
        ) => {
          const geo = useCone ? this.crystalSpireGeo : this.crystalPrismGeo;
          const mesh = new THREE.Mesh(geo, iceMat);
          const lx = alongX ? ox : oz;
          const lz = alongX ? oz : ox;
          const sx = alongX ? radX : radZ;
          const sz = alongX ? radZ : radX;
          mesh.position.set(lx, -h * 0.5 + spireH * 0.5, lz);
          mesh.scale.set(sx, spireH, sz);
          mesh.rotation.set(alongX ? tiltX : tiltZ, yaw, alongX ? tiltZ : tiltX);
          mesh.castShadow = !this.lowQuality;
          mesh.receiveShadow = !this.lowQuality;
          group.add(mesh);

          // Matching fracture crack overlay wrapped tightly around major crystal prisms
          const crack = new THREE.Mesh(geo, crackMat);
          crack.position.copy(mesh.position);
          crack.scale.set(sx * 1.03, spireH * 1.01, sz * 1.03);
          crack.rotation.copy(mesh.rotation);
          group.add(crack);
        };

        // 1. Tall jagged central glacial crystal monolith + sharp pyramid peak
        addCrystalSpire(
          0,
          0,
          majorSpan * 0.72,
          h * 0.94,
          minorSpan * 0.95,
          (seed - 0.5) * 0.08,
          (seed - 0.5) * 0.1,
          seed * Math.PI,
          false,
        );
        addCrystalSpire(
          (seed - 0.5) * 0.08,
          0,
          majorSpan * 0.52,
          h * 1.06,
          minorSpan * 0.72,
          0.04,
          -0.06,
          seed * 2.1,
          true,
        );

        // 2. Flanking angled jagged crystal spires (creates unmistakable VALORANT Sage ice wall crown!)
        addCrystalSpire(
          -majorSpan * 0.34,
          minorSpan * 0.06,
          majorSpan * 0.54,
          h * (0.84 + seed * 0.14),
          minorSpan * 0.86,
          0.09,
          0.16,
          0.7 + seed,
          false,
        );
        addCrystalSpire(
          majorSpan * 0.34,
          -minorSpan * 0.06,
          majorSpan * 0.54,
          h * (0.8 + (1 - seed) * 0.16),
          minorSpan * 0.86,
          -0.09,
          -0.15,
          1.9 + seed,
          false,
        );

        // 3. Secondary sharp foreground/background frost buttress spikes at base
        addCrystalSpire(
          -majorSpan * 0.18,
          minorSpan * 0.28,
          majorSpan * 0.36,
          h * 0.48,
          minorSpan * 0.58,
          0.26,
          0.12,
          2.4,
          true,
        );
        addCrystalSpire(
          majorSpan * 0.2,
          -minorSpan * 0.28,
          majorSpan * 0.36,
          h * 0.44,
          minorSpan * 0.58,
          -0.26,
          -0.12,
          0.9,
          true,
        );

        // 4. Shimmering frost mist base grounding the crystals to Ascent flagstones
        const mistMat = new THREE.MeshBasicMaterial({
          map: this.textures.iceFloor,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const mist = new THREE.Mesh(this.discGeo, mistMat);
        mist.rotation.x = -Math.PI / 2;
        mist.position.y = -h * 0.5 + 0.04;
        mist.scale.set(majorSpan * 0.88, minorSpan * 1.15, 1);
        group.add(mist);

        group.position.set(cx, cy, cz);
        this.group.add(group);
        const alreadyFortified = nowMs >= seg.fortifiedAt;
        vis = {
          group,
          iceMat,
          crackMat,
          lastHp: seg.hp,
          jitterTimer: 0,
          basePos: new THREE.Vector3(cx, cy, cz),
          baseY1: seg.y1,
          height: h,
          createdAt: seg.createdAt,
          fortifiedAt: seg.fortifiedAt,
          wasFortified: alreadyFortified,
        };
        this.iceWalls.set(seg.id, vis);
        if (nowMs - seg.createdAt < 250) {
          this.spawnParticleBurst(cx, seg.y1 + 0.35, cz, 5, 0xa5f3fc, 3.2, 0.42, true);
        }
      }

      // Smooth 0.45s upward crystal eruption animation anchored cleanly at floor y1!
      const eruptT = THREE.MathUtils.clamp((nowMs - vis.createdAt) / 450, 0, 1);
      const eruptEase = 1 - Math.pow(1 - eruptT, 3);
      const scaleY = 0.05 + eruptEase * 0.95;
      vis.group.scale.y = scaleY;
      vis.basePos.set(cx, vis.baseY1 + vis.height * 0.5 * scaleY, cz);

      // Detect bullet hits -> fracture jitter + flying glacial ice chips!
      if (seg.hp < vis.lastHp) {
        vis.jitterTimer = 0.12;
        this.spawnParticleBurst(cx, cy, cz, 6, 0x93ebff, 3.8, 0.38, true);
      }
      vis.lastHp = seg.hp;

      // Fortification crystalline sheen upgrade once now >= fortifiedAt!
      const fortified = nowMs >= vis.fortifiedAt;
      if (fortified && !vis.wasFortified) {
        vis.wasFortified = true;
        this.spawnParticleBurst(cx, cy + 0.4, cz, 4, 0xd8f8ff, 2.4, 0.36, true);
      }

      const dmgRatio = 1 - Math.max(0, Math.min(1, seg.hp / Math.max(1, seg.maxHp)));
      vis.crackMat.opacity = dmgRatio * 0.96;
      vis.iceMat.roughness = fortified ? 0.08 : 0.24;
      vis.iceMat.metalness = fortified ? 0.34 : 0.12;
      vis.iceMat.opacity = fortified ? 0.97 : 0.82;
      vis.iceMat.color.setRGB(
        THREE.MathUtils.lerp(fortified ? 0.92 : 0.78, 0.36, dmgRatio),
        THREE.MathUtils.lerp(fortified ? 1.0 : 0.94, 0.66, dmgRatio),
        THREE.MathUtils.lerp(1.0, 0.82, dmgRatio),
      );
      vis.iceMat.emissive.setHex(fortified ? 0x38bdf8 : 0x0ea5e9);
      vis.iceMat.emissiveIntensity = THREE.MathUtils.lerp(fortified ? 0.58 : 0.24, 0.12, dmgRatio);
    }

    for (const [id, vis] of this.iceWalls.entries()) {
      if (!aliveIds.has(id)) {
        // Explosive crystalline shatter burst when segment breaks!
        this.spawnParticleBurst(vis.basePos.x, vis.basePos.y, vis.basePos.z, 14, 0x93ebff, 5.4, 0.6, true);
        this.group.remove(vis.group);
        vis.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
            obj.material.dispose();
          }
        });
        this.iceWalls.delete(id);
      }
    }
  }

  // ==================== ANIMATED GLSL PHOENIX FIRE WALL & HOT HANDS MOLLY ====================

  private syncFires(fires: readonly ValFireZone[]): void {
    const aliveIds = new Set<string>();
    for (const f of fires) {
      aliveIds.add(f.id);
      let vis = this.fires.get(f.id);
      if (!vis) {
        vis = this.createFireVisual(f);
        this.fires.set(f.id, vis);
        this.group.add(vis.group);
      }
      vis.group.position.set(f.x, f.y, f.z);
    }

    for (const [id, vis] of this.fires.entries()) {
      if (!aliveIds.has(id)) {
        this.group.remove(vis.group);
        vis.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
            obj.material.dispose();
          }
        });
        this.fires.delete(id);
      }
    }
  }

  private createFireVisual(f: ValFireZone): FireVisual {
    const group = new THREE.Group();
    const fireMats: THREE.ShaderMaterial[] = [];
    const baseSeed = hashSeed(f.id) * 10.0;

    // Glowing molten magma floor ring
    const poolMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const pool = new THREE.Mesh(this.discGeo, poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.042;
    pool.scale.setScalar(f.radius);
    group.add(pool);

    const corePoolMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const corePool = new THREE.Mesh(this.discGeo, corePoolMat);
    corePool.rotation.x = -Math.PI / 2;
    corePool.position.y = 0.048;
    corePool.scale.setScalar(f.radius * 0.55);
    group.add(corePool);

    const makeFlameShaderMat = (seedOffset: number): THREE.ShaderMaterial => {
      const m = new THREE.ShaderMaterial({
        vertexShader: FIRE_VERT_SHADER,
        fragmentShader: FIRE_FRAG_SHADER,
        uniforms: {
          uTime: { value: this.timeSec },
          uSeed: { value: baseSeed + seedOffset },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      fireMats.push(m);
      return m;
    };

    if (f.kind === 'wall_seg') {
      // Crossed vertical rising GLSL Phoenix Blaze sheets
      const count = 3;
      for (let i = 0; i < count; i++) {
        const plane = new THREE.Mesh(this.flamePlaneGeo, makeFlameShaderMat(i * 2.7));
        plane.scale.set(f.radius * 2.15, f.height * 1.05, 1);
        plane.position.y = f.height * 0.5;
        plane.rotation.y = (i * Math.PI) / count;
        group.add(plane);
      }
    } else {
      // Hot Hands Molly: layered ring of lively rising GLSL flame curtains
      const count = this.lowQuality ? 3 : 5;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const plane = new THREE.Mesh(this.flamePlaneGeo, makeFlameShaderMat(i * 1.9));
        const h = Math.max(1.35, f.height * 1.05);
        plane.scale.set(f.radius * 1.15, h, 1);
        plane.position.set(Math.cos(a) * f.radius * 0.34, h * 0.46, Math.sin(a) * f.radius * 0.34);
        plane.rotation.y = a + Math.PI / 2;
        group.add(plane);
      }
    }

    return {
      group,
      kind: f.kind,
      fireMats,
      radius: f.radius,
      height: f.height,
      emberTimer: Math.random() * 0.15,
    };
  }

  private syncSlows(slows: readonly ValSlowZone[], ownerAgents: Map<string, ValAgentId>): void {
    const aliveIds = new Set<string>();
    for (const s of slows) {
      aliveIds.add(s.id);
      let vis = this.slows.get(s.id);
      if (!vis) {
        const isGolden = ownerAgents.get(s.ownerId) === 'chamber';
        const group = new THREE.Group();
        const patchMat = new THREE.MeshBasicMaterial({
          map: isGolden ? this.textures.goldSlowFloor : this.textures.iceFloor,
          transparent: true,
          opacity: isGolden ? 0.92 : 0.88,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const disc = new THREE.Mesh(this.discGeo, patchMat);
        disc.rotation.x = -Math.PI / 2;
        disc.position.y = 0.04;
        disc.scale.setScalar(s.radius);
        group.add(disc);

        const crystalMat = new THREE.MeshStandardMaterial({
          color: isGolden ? 0xfef08a : 0xd8f8ff,
          emissive: isGolden ? 0xeab308 : 0x0ea5e9,
          emissiveIntensity: isGolden ? 0.85 : 0.55,
          roughness: isGolden ? 0.16 : 0.14,
          metalness: isGolden ? 0.82 : 0.18,
          flatShading: true,
          transparent: true,
          opacity: 0.88,
        });
        const crystals: THREE.Mesh[] = [];
        const numCrystals = this.lowQuality ? 5 : 8;
        for (let i = 0; i < numCrystals; i++) {
          const a = (i / numCrystals) * Math.PI * 2 + 0.35;
          const dist = s.radius * (0.38 + (i % 2) * 0.36);
          const c = new THREE.Mesh(this.crystalSpireGeo, crystalMat);
          c.position.set(Math.cos(a) * dist, 0.2, Math.sin(a) * dist);
          c.scale.set(0.42, 0.52 + (i % 3) * 0.14, 0.42);
          c.rotation.set(0.24, a, 0.16);
          group.add(c);
          crystals.push(c);
        }

        group.position.set(s.x, s.y, s.z);
        this.group.add(group);
        vis = { group, crystals, isGolden };
        this.slows.set(s.id, vis);
      }
    }

    for (const [id, vis] of this.slows.entries()) {
      if (!aliveIds.has(id)) {
        this.group.remove(vis.group);
        vis.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
            obj.material.dispose();
          }
        });
        this.slows.delete(id);
      }
    }
  }

  // ==================== REYNA LEER EYE, SOUL ORBS & DEVOUR SIPHON ====================

  private syncLeerEyes(eyes: readonly ValLeerEye[], nowMs: number): void {
    const aliveIds = new Set<string>();
    for (const eye of eyes) {
      if (eye.hp <= 0 || eye.expiresAt <= nowMs) continue;
      aliveIds.add(eye.id);
      let vis = this.leerEyes.get(eye.id);
      if (!vis) {
        const group = new THREE.Group();
        const scleraMat = new THREE.MeshStandardMaterial({
          color: 0x220c45,
          emissive: 0x6b21a8,
          emissiveIntensity: 1.1,
          roughness: 0.2,
          metalness: 0.2,
        });
        const irisMat = new THREE.MeshBasicMaterial({ color: 0xf0abfc });
        const pupilMat = new THREE.MeshBasicMaterial({ color: 0x05020a });
        const coronaMat = new THREE.MeshBasicMaterial({
          color: 0xa855f7,
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const shadowMat = new THREE.MeshBasicMaterial({
          color: 0x16072d,
          transparent: true,
          opacity: 0.68,
          depthWrite: false,
        });

        const sclera = new THREE.Mesh(this.sphereGeoOuter, scleraMat);
        sclera.scale.set(0.46, 0.34, 0.36);
        group.add(sclera);

        // Dual-sided glowing iris + sharp black slit pupil so every viewer sees the piercing Leer gaze!
        const irisFront = new THREE.Mesh(this.discGeo, irisMat);
        irisFront.scale.setScalar(0.22);
        irisFront.position.set(0, 0, 0.355);
        group.add(irisFront);
        const pupilFront = new THREE.Mesh(this.unitBoxGeo, pupilMat);
        pupilFront.scale.set(0.06, 0.32, 0.02);
        pupilFront.position.set(0, 0, 0.365);
        group.add(pupilFront);

        const irisBack = new THREE.Mesh(this.discGeo, irisMat);
        irisBack.scale.setScalar(0.22);
        irisBack.rotation.y = Math.PI;
        irisBack.position.set(0, 0, -0.355);
        group.add(irisBack);
        const pupilBack = new THREE.Mesh(this.unitBoxGeo, pupilMat);
        pupilBack.scale.set(0.06, 0.32, 0.02);
        pupilBack.position.set(0, 0, -0.365);
        group.add(pupilBack);

        // Swirling dark shadow corona around the Leer eye
        const corona = new THREE.Group();
        const r1 = new THREE.Mesh(this.torusGeo, coronaMat);
        r1.scale.setScalar(0.64);
        corona.add(r1);
        const r2 = new THREE.Mesh(this.torusGeo, shadowMat);
        r2.scale.setScalar(0.76);
        r2.rotation.set(0.8, 0.5, 0);
        corona.add(r2);
        const r3 = new THREE.Mesh(this.torusGeo, coronaMat);
        r3.scale.setScalar(0.56);
        r3.rotation.set(-0.6, 0.9, 0.3);
        corona.add(r3);
        group.add(corona);

        group.position.set(eye.x, eye.y, eye.z);
        this.group.add(group);
        vis = {
          group,
          corona,
          irisFront,
          irisBack,
          scleraMat,
          lastHp: eye.hp,
          hitFlash: 0,
          baseY: eye.y,
        };
        this.leerEyes.set(eye.id, vis);
      }

      if (eye.hp < vis.lastHp) {
        vis.hitFlash = 0.14;
        this.spawnParticleBurst(eye.x, eye.y, eye.z, 6, 0xe879f9, 4.0, 0.32, false);
      }
      vis.lastHp = eye.hp;
      vis.baseY = eye.y;
      const age = Math.max(0, (nowMs - eye.createdAt) / 1000);
      const rem = Math.max(0, (eye.expiresAt - nowMs) / 1000);
      const popScale = Math.min(1, age / 0.18) * (rem < 0.25 ? Math.max(0.05, rem / 0.25) : 1);
      vis.group.scale.setScalar(popScale);
    }

    for (const [id, vis] of this.leerEyes.entries()) {
      if (!aliveIds.has(id)) {
        this.group.remove(vis.group);
        vis.group.traverse((o) => {
          if (o instanceof THREE.Mesh && o.material instanceof THREE.Material) o.material.dispose();
        });
        this.leerEyes.delete(id);
      }
    }
  }

  private syncSoulOrbs(orbs: readonly ValSoulOrb[], nowMs: number): void {
    const aliveIds = new Set<string>();
    for (const orb of orbs) {
      if (orb.expiresAt <= nowMs) continue;
      aliveIds.add(orb.id);
      let vis = this.soulOrbs.get(orb.id);
      if (!vis) {
        const group = new THREE.Group();
        const coreMat = new THREE.MeshBasicMaterial({ color: 0xf5d0fe });
        const auraMat = new THREE.MeshBasicMaterial({
          color: 0xc026d3,
          transparent: true,
          opacity: 0.62,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const core = new THREE.Mesh(this.sphereGeoOuter, coreMat);
        core.scale.setScalar(0.18);
        group.add(core);
        const aura = new THREE.Mesh(this.sphereGeoOuter, auraMat);
        aura.scale.setScalar(0.32);
        group.add(aura);
        const ring = new THREE.Mesh(this.torusGeo, auraMat);
        ring.scale.setScalar(0.42);
        group.add(ring);

        group.position.set(orb.x, orb.y, orb.z);
        this.group.add(group);
        vis = { group, ring, baseY: orb.y, expiresAt: orb.expiresAt };
        this.soulOrbs.set(orb.id, vis);
      }
      vis.expiresAt = orb.expiresAt;
      const rem = Math.max(0, (orb.expiresAt - nowMs) / 1000);
      const scale = rem < 0.5 ? Math.max(0.1, rem / 0.5) : 1;
      vis.group.scale.setScalar(scale);
    }

    for (const [id, vis] of this.soulOrbs.entries()) {
      if (!aliveIds.has(id)) {
        this.group.remove(vis.group);
        vis.group.traverse((o) => {
          if (o instanceof THREE.Mesh && o.material instanceof THREE.Material) o.material.dispose();
        });
        this.soulOrbs.delete(id);
      }
    }
  }

  // ==================== BRIMSTONE STIM BEACON & MASSIVE ORBITAL STRIKE ====================

  private syncStimBeacons(beacons: readonly ValStimBeacon[]): void {
    const aliveIds = new Set<string>();
    for (const b of beacons) {
      aliveIds.add(b.id);
      let vis = this.stimBeacons.get(b.id);
      if (!vis) {
        const group = new THREE.Group();
        const bodyMat = new THREE.MeshStandardMaterial({
          color: 0x29323d,
          roughness: 0.4,
          metalness: 0.78,
        });
        const orangeMat = new THREE.MeshStandardMaterial({
          color: 0xf97316,
          emissive: 0xea580c,
          emissiveIntensity: 1.5,
          roughness: 0.2,
        });
        const tealGlowMat = new THREE.MeshBasicMaterial({
          color: 0x2dd4bf,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });

        const base = new THREE.Mesh(this.unitCylinderGeo, bodyMat);
        base.scale.set(0.24, 0.16, 0.24);
        base.position.y = 0.08;
        group.add(base);

        const collar = new THREE.Mesh(this.unitCylinderGeo, orangeMat);
        collar.scale.set(0.18, 0.14, 0.18);
        collar.position.y = 0.2;
        group.add(collar);

        const emitter = new THREE.Mesh(this.shardGeo, tealGlowMat);
        emitter.scale.set(0.9, 1.5, 0.9);
        emitter.position.y = 0.4;
        group.add(emitter);

        const auraMat = new THREE.MeshBasicMaterial({
          map: this.textures.stimRing,
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const auraRing = new THREE.Mesh(this.discGeo, auraMat);
        auraRing.rotation.x = -Math.PI / 2;
        auraRing.position.y = 0.05;
        auraRing.scale.setScalar(b.radius);
        group.add(auraRing);

        group.position.set(b.x, b.y, b.z);
        this.group.add(group);
        vis = { group, emitter, auraRing, auraMat, moteTimer: 0.1, radius: b.radius };
        this.stimBeacons.set(b.id, vis);
      }
      vis.group.position.set(b.x, b.y, b.z);
    }

    for (const [id, vis] of this.stimBeacons.entries()) {
      if (!aliveIds.has(id)) {
        this.group.remove(vis.group);
        vis.group.traverse((o) => {
          if (o instanceof THREE.Mesh && o.material instanceof THREE.Material) o.material.dispose();
        });
        this.stimBeacons.delete(id);
      }
    }
  }

  private syncOrbitalStrikes(strikes: readonly ValOrbitalStrike[], nowMs: number): void {
    const aliveIds = new Set<string>();
    for (const s of strikes) {
      if (s.expiresAt <= nowMs) continue;
      aliveIds.add(s.id);
      let vis = this.orbitalStrikes.get(s.id);
      if (!vis) {
        const group = new THREE.Group();
        const warnGroup = new THREE.Group();
        const beamGroup = new THREE.Group();
        beamGroup.visible = false;
        group.add(warnGroup, beamGroup);

        // Phase 1: Pulsing crimson-amber warning cylinder + target reticle + lock-on ring
        const warnCylMat = new THREE.MeshBasicMaterial({
          color: 0xef4444,
          transparent: true,
          opacity: 0.28,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const warnCyl = new THREE.Mesh(this.unitCylinderGeo, warnCylMat);
        warnCyl.scale.set(s.radius, 38, s.radius);
        warnCyl.position.y = 19;
        warnGroup.add(warnCyl);

        const reticleMat = new THREE.MeshBasicMaterial({
          map: this.textures.orbitalWarning,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const warnReticle = new THREE.Mesh(this.discGeo, reticleMat);
        warnReticle.rotation.x = -Math.PI / 2;
        warnReticle.position.y = 0.06;
        warnReticle.scale.setScalar(s.radius);
        warnGroup.add(warnReticle);

        const lockMat = new THREE.MeshBasicMaterial({
          color: 0xfdba74,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const warnLockRing = new THREE.Mesh(this.torusGeo, lockMat);
        warnLockRing.rotation.x = Math.PI / 2;
        warnLockRing.scale.setScalar(s.radius);
        warnLockRing.position.y = 16;
        warnGroup.add(warnLockRing);

        // Phase 2: MASSIVE blinding orange-white Orbital Laser Column (y = 0 -> 48m)!
        const coreMat = new THREE.MeshBasicMaterial({
          color: 0xfffbeb,
          transparent: true,
          opacity: 0.98,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const midMat = new THREE.MeshBasicMaterial({
          color: 0xf97316,
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const outerMat = new THREE.MeshBasicMaterial({
          color: 0xdc2626,
          transparent: true,
          opacity: 0.42,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });

        const coreMesh = new THREE.Mesh(this.unitCylinderGeo, coreMat);
        coreMesh.scale.set(s.radius * 0.42, 48, s.radius * 0.42);
        coreMesh.position.y = 24;
        beamGroup.add(coreMesh);

        const midMesh = new THREE.Mesh(this.unitCylinderGeo, midMat);
        midMesh.scale.set(s.radius * 0.76, 48, s.radius * 0.76);
        midMesh.position.y = 24;
        beamGroup.add(midMesh);

        const outerMesh = new THREE.Mesh(this.unitCylinderGeo, outerMat);
        outerMesh.scale.set(s.radius * 1.02, 48, s.radius * 1.02);
        outerMesh.position.y = 24;
        beamGroup.add(outerMesh);

        const groundScorch = new THREE.Mesh(this.discGeo, reticleMat.clone());
        groundScorch.rotation.x = -Math.PI / 2;
        groundScorch.position.y = 0.08;
        groundScorch.scale.setScalar(s.radius * 1.08);
        beamGroup.add(groundScorch);

        const beamRings: THREE.Mesh[] = [];
        for (let i = 0; i < 5; i++) {
          const r = new THREE.Mesh(this.torusGeo, i % 2 === 0 ? coreMat : midMat);
          r.rotation.x = Math.PI / 2;
          r.scale.setScalar(s.radius * (0.85 + (i % 2) * 0.2));
          r.position.y = 1.5 + i * 5.2;
          beamGroup.add(r);
          beamRings.push(r);
        }

        group.position.set(s.x, 0, s.z);
        this.group.add(group);
        vis = {
          group,
          warnGroup,
          beamGroup,
          warnCylMat,
          warnReticle,
          warnLockRing,
          coreMesh,
          midMesh,
          outerMesh,
          beamRings,
          shockTimer: 0.05,
          radius: s.radius,
          activeAt: s.activeAt,
          expiresAt: s.expiresAt,
          didImpactBurst: false,
        };
        this.orbitalStrikes.set(s.id, vis);
      }

      if (nowMs < s.activeAt) {
        // 1.5s warning telegraph: intensifying crimson cylinder + plunging lock ring
        const warnDur = Math.max(1, s.activeAt - s.createdAt);
        const wt = THREE.MathUtils.clamp((nowMs - s.createdAt) / warnDur, 0, 1);
        vis.warnGroup.visible = true;
        vis.beamGroup.visible = false;
        const pulse = 0.5 + 0.5 * Math.sin(this.timeSec * (8 + wt * 22));
        vis.warnCylMat.opacity = 0.16 + wt * 0.28 + pulse * 0.18;
        vis.warnLockRing.position.y = Math.max(0.2, (1 - wt) * 24);
        vis.warnLockRing.scale.setScalar(s.radius * (1.25 - wt * 0.25));
      } else {
        // 3.0s blinding orange-white orbital annihilation pillar!
        vis.warnGroup.visible = false;
        vis.beamGroup.visible = true;
        if (!vis.didImpactBurst) {
          vis.didImpactBurst = true;
          this.spawnSonarDome(s.x, 0.35, s.z, s.radius * 1.4, 0xf97316, 0.55);
          this.spawnParticleBurst(s.x, 0.5, s.z, 18, 0xfef08a, 7.5, 0.65, false);
        }
        const rem = Math.max(0, (s.expiresAt - nowMs) / 1000);
        const fade = rem < 0.38 ? Math.max(0.05, rem / 0.38) : 1;
        const roar = 1 + Math.sin(this.timeSec * 36) * 0.06;
        vis.coreMesh.scale.set(s.radius * 0.42 * fade * roar, 48, s.radius * 0.42 * fade * roar);
        vis.midMesh.scale.set(s.radius * 0.78 * fade * roar, 48, s.radius * 0.78 * fade * roar);
        vis.outerMesh.scale.set(s.radius * 1.04 * fade, 48, s.radius * 1.04 * fade);
      }
    }

    for (const [id, vis] of this.orbitalStrikes.entries()) {
      if (!aliveIds.has(id)) {
        this.group.remove(vis.group);
        vis.group.traverse((o) => {
          if (o instanceof THREE.Mesh && o.material instanceof THREE.Material) o.material.dispose();
        });
        this.orbitalStrikes.delete(id);
      }
    }
  }

  // ==================== CHAMBER TRADEMARK SPIDER-BOT TRAP ====================

  private syncChamberTraps(traps: readonly ValChamberTrap[]): void {
    const aliveIds = new Set<string>();
    for (const t of traps) {
      if (t.hp <= 0) continue;
      aliveIds.add(t.id);
      let vis = this.chamberTraps.get(t.id);
      if (!vis) {
        const group = new THREE.Group();
        const navyMat = new THREE.MeshStandardMaterial({
          color: 0x1b2b48,
          roughness: 0.35,
          metalness: 0.75,
        });
        const goldMat = new THREE.MeshStandardMaterial({
          color: 0xeab308,
          roughness: 0.22,
          metalness: 0.92,
        });
        const lensMat = new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: 0xf59e0b,
          emissiveIntensity: 1.85,
          roughness: 0.12,
        });

        // 4 Mechanical spider legs planted on floor
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
          const leg = new THREE.Mesh(this.unitBoxGeo, navyMat);
          leg.scale.set(0.055, 0.22, 0.055);
          leg.position.set(Math.cos(a) * 0.16, 0.1, Math.sin(a) * 0.16);
          leg.rotation.set(Math.sin(a) * 0.45, -a, -Math.cos(a) * 0.45);
          group.add(leg);
          const claw = new THREE.Mesh(this.unitBoxGeo, goldMat);
          claw.scale.set(0.04, 0.03, 0.08);
          claw.position.set(Math.cos(a) * 0.23, 0.02, Math.sin(a) * 0.23);
          claw.rotation.y = -a;
          group.add(claw);
        }

        const body = new THREE.Mesh(this.unitCylinderGeo, navyMat);
        body.scale.set(0.14, 0.1, 0.14);
        body.position.y = 0.18;
        group.add(body);

        // Rotating turret head + glowing gold-red sensor eye lens
        const turret = new THREE.Group();
        turret.position.y = 0.28;
        const head = new THREE.Mesh(this.sphereGeoOuter, goldMat);
        head.scale.set(0.11, 0.09, 0.12);
        turret.add(head);
        const lens = new THREE.Mesh(this.sphereGeoOuter, lensMat);
        lens.scale.set(0.055, 0.055, 0.04);
        lens.position.set(0, 0, 0.11);
        turret.add(lens);
        group.add(turret);

        const alertMat = new THREE.MeshBasicMaterial({
          color: 0xff3b54,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const alertRing = new THREE.Mesh(this.ringGeo, alertMat);
        alertRing.rotation.x = -Math.PI / 2;
        alertRing.position.y = 0.05;
        alertRing.scale.setScalar(0.55);
        group.add(alertRing);

        group.position.set(t.x, t.y, t.z);
        this.group.add(group);
        vis = { group, turret, lensMat, alertRing, triggered: t.triggeredAt > 0 };
        this.chamberTraps.set(t.id, vis);
      }

      vis.group.position.set(t.x, t.y, t.z);
      vis.triggered = t.triggeredAt > 0;
      if (vis.triggered) {
        vis.lensMat.color.setHex(0xff3b54);
        vis.lensMat.emissive.setHex(0xef4444);
        vis.lensMat.emissiveIntensity = 2.8;
        if (vis.alertRing.material instanceof THREE.MeshBasicMaterial) {
          vis.alertRing.material.opacity = 0.85;
        }
      }
    }

    for (const [id, vis] of this.chamberTraps.entries()) {
      if (!aliveIds.has(id)) {
        this.group.remove(vis.group);
        vis.group.traverse((o) => {
          if (o instanceof THREE.Mesh && o.material instanceof THREE.Material) o.material.dispose();
        });
        this.chamberTraps.delete(id);
      }
    }
  }

  private syncReconBolts(bolts: readonly ValReconBolt[]): void {
    const aliveIds = new Set<string>();
    for (const b of bolts) {
      aliveIds.add(b.id);
      let vis = this.reconBolts.get(b.id);
      if (!vis) {
        const group = new THREE.Group();
        const shaftMat = new THREE.MeshStandardMaterial({
          color: 0x1e3a8a,
          metalness: 0.78,
          roughness: 0.26,
        });
        const glowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
        const shaft = new THREE.Mesh(this.unitCylinderGeo, shaftMat);
        shaft.scale.set(0.032, 0.56, 0.032);
        group.add(shaft);
        const beacon = new THREE.Mesh(this.shardGeo, glowMat);
        beacon.scale.setScalar(1.35);
        beacon.position.y = 0.26;
        group.add(beacon);
        group.position.set(b.x, b.y, b.z);
        this.group.add(group);
        vis = { group, beacon };
        this.reconBolts.set(b.id, vis);
      }
      vis.group.position.set(b.x, b.y, b.z);
    }

    for (const [id, vis] of this.reconBolts.entries()) {
      if (!aliveIds.has(id)) {
        this.group.remove(vis.group);
        vis.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
            obj.material.dispose();
          }
        });
        this.reconBolts.delete(id);
      }
    }
  }

  private syncProjectiles(projs: readonly ValProjectile[]): void {
    const aliveIds = new Set<string>();
    for (const p of projs) {
      aliveIds.add(p.id);
      let vis = this.projectiles.get(p.id);
      if (!vis) {
        vis = this.createProjectileVisual(p);
        this.projectiles.set(p.id, vis);
        this.group.add(vis.group);
        this.group.add(vis.trailLine);
      }
      vis.group.position.set(p.x, p.y, p.z);

      const spd = Math.hypot(p.vx, p.vy, p.vz);
      if (spd > 0.1) {
        vis.group.lookAt(p.x + p.vx, p.y + p.vy, p.z + p.vz);
      }

      vis.trailPoints.push(new THREE.Vector3(p.x, p.y, p.z));
      if (vis.trailPoints.length > 10) {
        vis.trailPoints.shift();
      }
      vis.trailGeom.setFromPoints(vis.trailPoints);
    }

    for (const [id, vis] of this.projectiles.entries()) {
      if (!aliveIds.has(id)) {
        this.group.remove(vis.group);
        this.group.remove(vis.trailLine);
        vis.trailGeom.dispose();
        if (vis.trailLine.material instanceof THREE.Material) vis.trailLine.material.dispose();
        vis.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
            obj.material.dispose();
          }
        });
        this.projectiles.delete(id);
      }
    }
  }

  private createProjectileVisual(p: ValProjectile): ProjectileVisual {
    const group = new THREE.Group();
    let trailColor = 0x38bdf8;

    if (p.kind === 'phoenix_flash' || p.kind === 'phoenix_molly') {
      trailColor = 0xfb923c;
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
      const glowMat = new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const core = new THREE.Mesh(this.shardGeo, coreMat);
      core.scale.setScalar(1.3);
      group.add(core);
      const aura = new THREE.Mesh(this.sphereGeoOuter, glowMat);
      aura.scale.setScalar(p.kind === 'phoenix_flash' ? 0.34 : 0.28);
      group.add(aura);
    } else if (p.kind === 'brim_molly') {
      // Brimstone Incendiary bouncing metal canister with blazing orange thermal bands!
      trailColor = 0xf97316;
      const shellMat = new THREE.MeshStandardMaterial({ color: 0x2b3440, roughness: 0.36, metalness: 0.8 });
      const bandMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
      const glowMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const canister = new THREE.Mesh(this.unitCylinderGeo, shellMat);
      canister.rotation.x = Math.PI / 2;
      canister.scale.set(0.085, 0.26, 0.085);
      group.add(canister);
      const band = new THREE.Mesh(this.unitCylinderGeo, bandMat);
      band.rotation.x = Math.PI / 2;
      band.scale.set(0.095, 0.1, 0.095);
      group.add(band);
      const aura = new THREE.Mesh(this.sphereGeoOuter, glowMat);
      aura.scale.setScalar(0.24);
      group.add(aura);
    } else if (p.kind === 'omen_paranoia') {
      trailColor = 0x8b5cf6;
      const voidMat = new THREE.MeshBasicMaterial({
        color: 0x1e0b44,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      });
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xa855f7,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const cloud = new THREE.Mesh(this.sphereGeoOuter, voidMat);
      cloud.scale.set(1.25, 1.05, 1.5);
      group.add(cloud);
      const r1 = new THREE.Mesh(this.torusGeo, ringMat);
      r1.scale.setScalar(1.45);
      group.add(r1);
    } else if (p.kind === 'sova_recon' || p.kind === 'sova_shock' || p.kind === 'sova_drone') {
      trailColor = p.kind === 'sova_shock' ? 0x60a5fa : 0x22d3ee;
      const arrowMat = new THREE.MeshBasicMaterial({ color: trailColor });
      const shaft = new THREE.Mesh(this.unitCylinderGeo, arrowMat);
      shaft.rotation.x = Math.PI / 2;
      shaft.scale.set(0.032, 0.74, 0.032);
      group.add(shaft);
      if (p.kind === 'sova_drone') {
        const wing = new THREE.Mesh(this.unitBoxGeo, arrowMat);
        wing.scale.set(0.75, 0.06, 0.25);
        group.add(wing);
      }
    } else if (p.kind === 'sage_slow') {
      trailColor = 0x34d399;
      const orbMat = new THREE.MeshBasicMaterial({ color: 0x6ee7b7 });
      const orb = new THREE.Mesh(this.shardGeo, orbMat);
      orb.scale.setScalar(1.5);
      group.add(orb);
    } else {
      trailColor = 0xbae6fd;
      const orbMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
      const orb = new THREE.Mesh(this.sphereGeoOuter, orbMat);
      orb.scale.setScalar(p.kind === 'jett_smoke' ? 0.22 : 0.11);
      group.add(orb);
    }

    const trailPoints = [new THREE.Vector3(p.x, p.y, p.z)];
    const trailGeom = new THREE.BufferGeometry().setFromPoints(trailPoints);
    const trailMat = new THREE.LineBasicMaterial({
      color: trailColor,
      transparent: true,
      opacity: 0.78,
    });
    const trailLine = new THREE.Line(trailGeom, trailMat);

    return { group, kind: p.kind, trailPoints, trailLine, trailGeom };
  }

  private syncSpike(spike: ValSpikeState, nowMs: number): void {
    const showInWorld =
      spike.status === 'dropped' ||
      spike.status === 'planting' ||
      spike.status === 'planted' ||
      spike.status === 'defusing' ||
      spike.status === 'defused';

    this.spikeGroup.visible = showInWorld;
    if (!showInWorld) return;

    this.spikeGroup.position.set(spike.x, spike.y, spike.z);

    if (spike.status === 'defusing') {
      this.spikeCoreMat.color.setHex(0x34d399);
      this.spikeCoreMat.emissive.setHex(0x10b981);
      this.spikeCoreMat.emissiveIntensity = 2.2;
    } else if (spike.status === 'planted') {
      const timeLeftSec = Math.max(0, (spike.detonateAt - nowMs) / 1000);
      const urgent = timeLeftSec < 10;
      this.spikeCoreMat.color.setHex(urgent ? 0xff334b : 0xff6b4a);
      this.spikeCoreMat.emissive.setHex(0xff2644);
      this.spikeCoreMat.emissiveIntensity = urgent ? 2.5 : 1.85;
    } else if (spike.status === 'defused') {
      this.spikeCoreMat.color.setHex(0x38bdf8);
      this.spikeCoreMat.emissive.setHex(0x0284c7);
      this.spikeCoreMat.emissiveIntensity = 0.75;
    } else {
      this.spikeCoreMat.color.setHex(0xfbbf24);
      this.spikeCoreMat.emissive.setHex(0xf59e0b);
      this.spikeCoreMat.emissiveIntensity = 1.3;
    }
  }

  private syncSpecialUltEntities(snapshot: ValMatchSnapshot, viewerId: string): void {
    const aliveAnchors = new Set<string>();
    const aliveShades = new Set<string>();
    const aliveSteps = new Set<string>();
    const aliveDevours = new Set<string>();
    const aliveChamberAnchors = new Set<string>();
    const aliveEmpress = new Set<string>();

    for (const p of snapshot.participants) {
      if (p.alive && p.runItBackAnchor && snapshot.now <= p.runItBackAnchor.expiresAt) {
        aliveAnchors.add(p.id);
        let anchorGroup = this.phoenixAnchors.get(p.id);
        if (!anchorGroup) {
          anchorGroup = this.createPhoenixAnchorVisual();
          this.phoenixAnchors.set(p.id, anchorGroup);
          this.group.add(anchorGroup);
        }
        anchorGroup.position.set(p.runItBackAnchor.x, p.runItBackAnchor.y, p.runItBackAnchor.z);
      }

      if (p.alive && p.omenUltTarget && snapshot.now <= p.omenUltTarget.finishAt) {
        aliveShades.add(p.id);
        let shadeGroup = this.omenShades.get(p.id);
        if (!shadeGroup) {
          shadeGroup = this.createOmenShadeVisual();
          this.omenShades.set(p.id, shadeGroup);
          this.group.add(shadeGroup);
        }
        shadeGroup.position.set(p.omenUltTarget.x, p.omenUltTarget.y, p.omenUltTarget.z);
      }

      // OMEN [C] SHROUDED STEP 3D WORLD VFX (visible to EVERYONE at BOTH origin & destination!)
      if (p.alive && p.shroudedStep && snapshot.now <= p.shroudedStep.finishAt) {
        aliveSteps.add(p.id);
        const st = p.shroudedStep;
        let stepVis = this.omenSteps.get(p.id);
        if (!stepVis) {
          stepVis = this.createOmenShroudedStepVisual();
          this.omenSteps.set(p.id, stepVis);
          this.group.add(stepVis.root);
        }
        const dur = Math.max(1, st.finishAt - st.startedAt);
        const prog = THREE.MathUtils.clamp((snapshot.now - st.startedAt) / dur, 0, 1);

        // Origin: rising dark-purple vertical shadow ribbons + spinning dark void rings
        stepVis.originGroup.position.set(st.originX, st.originY, st.originZ);
        const originShrink = Math.max(0.35, 1.1 - prog * 0.55);
        stepVis.originRibbons.scale.set(originShrink, 0.55 + prog * 1.15, originShrink);

        // Destination: emerging swirling shadow pillar vortex that contracts tightly as Omen materializes!
        stepVis.targetGroup.position.set(st.targetX, st.targetY, st.targetZ);
        const targetXZ = THREE.MathUtils.lerp(1.55, 0.48, prog);
        const targetY = THREE.MathUtils.lerp(0.35, 1.2, Math.min(1, prog * 1.25));
        stepVis.targetVortex.scale.set(targetXZ, targetY, targetXZ);
        stepVis.targetRibbons.scale.set(targetXZ * 1.05, targetY, targetXZ * 1.05);
      }

      // REYNA [Q] DEVOUR PURPLE ENERGY SIPHON BEAM connecting Soul Orb -> Reyna!
      if (p.alive && p.devourUntil > snapshot.now && p.devourOrbPos) {
        aliveDevours.add(p.id);
        let devVis = this.devourBeams.get(p.id);
        if (!devVis) {
          devVis = this.createDevourBeamVisual();
          this.devourBeams.set(p.id, devVis);
          this.group.add(devVis.group);
        }
        const start = new THREE.Vector3(p.devourOrbPos.x, p.devourOrbPos.y, p.devourOrbPos.z);
        const end = new THREE.Vector3(p.x, p.y + 1.12, p.z);
        const delta = new THREE.Vector3().subVectors(end, start);
        const len = Math.max(0.15, delta.length());
        const dir = delta.clone().divideScalar(len);

        devVis.sourceOrb.position.copy(start);
        devVis.beamGroup.position.copy(start).add(end).multiplyScalar(0.5);
        devVis.beamGroup.quaternion.setFromUnitVectors(UP_VEC, dir);
        devVis.coreMesh.scale.set(0.055, len, 0.055);
        devVis.auraMesh.scale.set(0.16, len, 0.16);
        for (let i = 0; i < devVis.rings.length; i++) {
          const r = devVis.rings[i];
          if (r) {
            const frac = ((this.timeSec * 2.4 + i / devVis.rings.length) % 1) - 0.5;
            r.position.y = frac * len;
          }
        }
      }

      // REYNA [X] EMPRESS subtle violet ground aura ring
      if (p.alive && p.empressUntil > snapshot.now) {
        aliveEmpress.add(p.id);
        let aura = this.empressAuras.get(p.id);
        if (!aura) {
          aura = new THREE.Group();
          const mat = new THREE.MeshBasicMaterial({
            color: 0xd946ef,
            transparent: true,
            opacity: 0.45,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          const ring = new THREE.Mesh(this.ringGeo, mat);
          ring.rotation.x = -Math.PI / 2;
          ring.position.y = 0.06;
          ring.scale.setScalar(0.68);
          aura.add(ring);
          this.empressAuras.set(p.id, aura);
          this.group.add(aura);
        }
        aura.position.set(p.x, p.y, p.z);
      }

      // CHAMBER [E] GOLD RENDEZVOUS TELEPORT ANCHOR (+ subtle 18m floor ring for Chamber!)
      if (p.alive && p.chamberAnchor && p.chamberAnchor.hp > 0) {
        aliveChamberAnchors.add(p.id);
        const anc = p.chamberAnchor;
        let ancVis = this.chamberAnchors.get(p.id);
        if (!ancVis) {
          ancVis = this.createChamberAnchorVisual();
          this.chamberAnchors.set(p.id, ancVis);
          this.group.add(ancVis.group);
        }
        ancVis.group.position.set(anc.x, anc.y, anc.z);
        ancVis.rangeRing.visible = p.id === viewerId;
        if (anc.hp < ancVis.lastHp) {
          this.spawnParticleBurst(anc.x, anc.y + 0.4, anc.z, 6, 0xfacc15, 3.8, 0.34, true);
        }
        ancVis.lastHp = anc.hp;
      }
    }

    const cleanupMap = (
      map: Map<string, { group?: THREE.Group; root?: THREE.Group } | THREE.Group>,
      alive: Set<string>,
    ) => {
      for (const [id, item] of map.entries()) {
        if (!alive.has(id)) {
          const g = item instanceof THREE.Group ? item : (item.root ?? item.group);
          if (g) {
            this.group.remove(g);
            g.traverse((o) => {
              if (o instanceof THREE.Mesh && o.material instanceof THREE.Material) o.material.dispose();
            });
          }
          map.delete(id);
        }
      }
    };

    cleanupMap(this.phoenixAnchors, aliveAnchors);
    cleanupMap(this.omenShades, aliveShades);
    cleanupMap(this.omenSteps, aliveSteps);
    cleanupMap(this.devourBeams, aliveDevours);
    cleanupMap(this.chamberAnchors, aliveChamberAnchors);
    cleanupMap(this.empressAuras, aliveEmpress);
  }

  private createOmenShroudedStepVisual(): OmenShroudedStepVisual {
    const root = new THREE.Group();
    const originGroup = new THREE.Group();
    const targetGroup = new THREE.Group();
    root.add(originGroup, targetGroup);

    const ribbonMat = new THREE.MeshBasicMaterial({
      color: 0x4c1d95,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const brightVioletMat = new THREE.MeshBasicMaterial({
      color: 0xa78bfa,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const darkVortexMat = new THREE.MeshBasicMaterial({
      color: 0x1a083d,
      transparent: true,
      opacity: 0.76,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    // Origin: 6 rising dark-purple vertical shadow ribbons + 2 spinning dark void ground rings
    const originRibbons = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const r = 0.56;
      const rib = new THREE.Mesh(this.unitBoxGeo, i % 2 === 0 ? ribbonMat : brightVioletMat);
      rib.scale.set(0.08, 2.05, 0.03);
      rib.position.set(Math.cos(a) * r, 1.0, Math.sin(a) * r);
      rib.rotation.set(0.14, -a, 0.24);
      originRibbons.add(rib);
    }
    originGroup.add(originRibbons);

    const oRing1 = new THREE.Mesh(this.ringGeo, brightVioletMat);
    oRing1.rotation.x = -Math.PI / 2;
    oRing1.position.y = 0.06;
    oRing1.scale.setScalar(0.95);
    originGroup.add(oRing1);

    const oRing2 = new THREE.Mesh(this.torusGeo, ribbonMat);
    oRing2.rotation.x = Math.PI / 2;
    oRing2.position.y = 0.75;
    oRing2.scale.setScalar(0.68);
    originGroup.add(oRing2);

    // Destination: emerging swirling shadow pillar vortex that contracts tightly as Omen materializes
    const targetVortex = new THREE.Group();
    const pillar = new THREE.Mesh(this.unitCylinderGeo, darkVortexMat);
    pillar.scale.set(0.46, 2.1, 0.46);
    pillar.position.y = 1.05;
    targetVortex.add(pillar);
    const outerVortex = new THREE.Mesh(this.unitCylinderGeo, ribbonMat);
    outerVortex.scale.set(0.72, 2.25, 0.72);
    outerVortex.position.y = 1.12;
    targetVortex.add(outerVortex);
    targetGroup.add(targetVortex);

    const targetRibbons = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const rib = new THREE.Mesh(this.unitBoxGeo, brightVioletMat);
      rib.scale.set(0.075, 2.2, 0.03);
      rib.position.set(Math.cos(a) * 0.68, 1.1, Math.sin(a) * 0.68);
      rib.rotation.set(-0.18, -a, -0.28);
      targetRibbons.add(rib);
    }
    targetGroup.add(targetRibbons);

    const tRing = new THREE.Mesh(this.ringGeo, brightVioletMat);
    tRing.rotation.x = -Math.PI / 2;
    tRing.position.y = 0.06;
    tRing.scale.setScalar(1.05);
    targetGroup.add(tRing);

    return {
      root,
      originGroup,
      originRibbons,
      targetGroup,
      targetVortex,
      targetRibbons,
      wispTimer: 0.05,
    };
  }

  private createDevourBeamVisual(): DevourBeamVisual {
    const group = new THREE.Group();
    const beamGroup = new THREE.Group();
    group.add(beamGroup);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xf5d0fe,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const auraMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const sourceOrb = new THREE.Mesh(this.sphereGeoOuter, coreMat);
    sourceOrb.scale.setScalar(0.22);
    group.add(sourceOrb);

    const coreMesh = new THREE.Mesh(this.unitCylinderGeo, coreMat);
    beamGroup.add(coreMesh);
    const auraMesh = new THREE.Mesh(this.unitCylinderGeo, auraMat);
    beamGroup.add(auraMesh);

    const rings: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(this.torusGeo, auraMat);
      r.rotation.x = Math.PI / 2;
      r.scale.setScalar(0.24);
      beamGroup.add(r);
      rings.push(r);
    }

    return { group, beamGroup, sourceOrb, rings, coreMesh, auraMesh };
  }

  private createChamberAnchorVisual(): ChamberAnchorVisual {
    const group = new THREE.Group();
    const navyMat = new THREE.MeshStandardMaterial({
      color: 0x1a2842,
      roughness: 0.34,
      metalness: 0.78,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf4c443,
      emissive: 0xca8a04,
      emissiveIntensity: 0.45,
      roughness: 0.18,
      metalness: 0.94,
    });
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      emissive: 0xfacc15,
      emissiveIntensity: 1.85,
      roughness: 0.12,
      metalness: 0.4,
    });

    // 3 Sculpted golden-navy tripod legs anchoring beacon to floor
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const leg = new THREE.Mesh(this.unitBoxGeo, navyMat);
      leg.scale.set(0.06, 0.34, 0.08);
      leg.position.set(Math.sin(a) * 0.18, 0.16, Math.cos(a) * 0.18);
      leg.rotation.y = a;
      leg.rotation.x = 0.44;
      group.add(leg);

      const foot = new THREE.Mesh(this.unitBoxGeo, goldMat);
      foot.scale.set(0.08, 0.035, 0.12);
      foot.position.set(Math.sin(a) * 0.27, 0.02, Math.cos(a) * 0.27);
      foot.rotation.y = a;
      group.add(foot);
    }

    const baseHub = new THREE.Mesh(this.unitCylinderGeo, goldMat);
    baseHub.scale.set(0.14, 0.12, 0.14);
    baseHub.position.y = 0.26;
    group.add(baseHub);

    // Floating spinning golden crystalline diamond prism
    const crystal = new THREE.Mesh(this.shardGeo, crystalMat);
    crystal.scale.set(1.0, 1.85, 1.0);
    crystal.position.y = 0.68;
    group.add(crystal);

    const rings = new THREE.Group();
    rings.position.y = 0.68;
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const r1 = new THREE.Mesh(this.torusGeo, ringMat);
    r1.scale.setScalar(0.32);
    r1.rotation.x = 0.65;
    rings.add(r1);
    const r2 = new THREE.Mesh(this.torusGeo, ringMat);
    r2.scale.setScalar(0.38);
    r2.rotation.y = 0.8;
    rings.add(r2);
    group.add(rings);

    // Subtle 18m golden floor range ring (visible ONLY to Chamber himself!)
    const rangeMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.26,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const rangeRing = new THREE.Mesh(this.anchorRangeRingGeo, rangeMat);
    rangeRing.rotation.x = -Math.PI / 2;
    rangeRing.position.y = 0.05;
    rangeRing.visible = false;
    group.add(rangeRing);

    return { group, crystal, rings, rangeRing, lastHp: 50 };
  }

  private createPhoenixAnchorVisual(): THREE.Group {
    const g = new THREE.Group();
    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.ringGeo, coreMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    ring.scale.setScalar(0.84);
    g.add(ring);

    const pillar = new THREE.Mesh(this.unitCylinderGeo, pillarMat);
    pillar.scale.set(0.32, 2.2, 0.32);
    pillar.position.y = 1.1;
    g.add(pillar);

    const emblem = new THREE.Mesh(this.shardGeo, coreMat);
    emblem.scale.set(1.5, 2.3, 1.5);
    emblem.position.y = 1.25;
    g.add(emblem);
    return g;
  }

  private createOmenShadeVisual(): THREE.Group {
    const g = new THREE.Group();
    const shadeMat = new THREE.MeshBasicMaterial({
      color: 0x240b52,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x60a5fa });
    const vortexMat = new THREE.MeshBasicMaterial({
      color: 0x8b5cf6,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const torso = new THREE.Mesh(this.unitCylinderGeo, shadeMat);
    torso.scale.set(0.28, 1.32, 0.2);
    torso.position.y = 0.84;
    g.add(torso);

    const hood = new THREE.Mesh(this.crystalSpireGeo, shadeMat);
    hood.scale.set(0.45, 0.44, 0.45);
    hood.position.y = 1.66;
    g.add(hood);

    for (let i = -1; i <= 1; i++) {
      const slit = new THREE.Mesh(this.unitBoxGeo, eyeMat);
      slit.scale.set(0.024, 0.11, 0.04);
      slit.position.set(i * 0.056, 1.63, -0.14);
      g.add(slit);
    }

    const vortex = new THREE.Mesh(this.ringGeo, vortexMat);
    vortex.rotation.x = -Math.PI / 2;
    vortex.position.y = 0.06;
    vortex.scale.setScalar(1.0);
    g.add(vortex);
    return g;
  }

  private spawnEventVfx(ev: ValTransientEvent): void {
    const x = ev.x ?? 0;
    const y = ev.y ?? 1;
    const z = ev.z ?? 0;

    if (ev.kind === 'shot' && ev.x2 !== undefined && ev.y2 !== undefined && ev.z2 !== undefined) {
      if (ev.weaponId !== 'knife') {
        const isChamberTour = ev.weaponId === 'operator' && ev.abilitySlot === 'X';
        const isChamberHead = ev.weaponId === 'sheriff' && ev.abilitySlot === 'Q';
        const isCyan =
          !isChamberTour &&
          !isChamberHead &&
          (ev.weaponId === 'phantom' ||
            ev.weaponId === 'ghost' ||
            ev.weaponId === 'spectre' ||
            ev.abilitySlot === 'X');
        const tracerColor = isChamberTour || isChamberHead ? 0xfacc15 : isCyan ? 0x7dd3fc : 0xfde047;
        const tracerRad = isChamberTour
          ? 0.038
          : ev.weaponId === 'operator'
            ? 0.032
            : isChamberHead
              ? 0.02
              : 0.014;
        this.spawnBulletTracer(x, y, z, ev.x2, ev.y2, ev.z2, tracerColor, tracerRad);
        this.spawnParticleBurst(
          ev.x2,
          ev.y2,
          ev.z2,
          5,
          isChamberTour || isChamberHead ? 0xfde047 : 0xffd166,
          3.6,
          0.24,
          false,
        );
      }
      return;
    }

    if (ev.kind === 'hit' || ev.kind === 'kill') {
      const color = ev.headshot ? 0xfef08a : 0xff3b54;
      const count = ev.kind === 'kill' ? 12 : ev.headshot ? 9 : 5;
      this.spawnParticleBurst(x, y, z, count, color, 4.2, 0.36, false);
      return;
    }

    if (ev.kind === 'hunters_beam' && ev.x2 !== undefined && ev.y2 !== undefined && ev.z2 !== undefined) {
      this.spawnHuntersFuryBeam(x, y, z, ev.x2, ev.y2, ev.z2);
      return;
    }

    if (ev.kind === 'recon_pulse') {
      this.spawnSonarDome(x, y, z, Math.min(26, ev.radius ?? 22), 0x38bdf8, 0.92);
      return;
    }

    if (ev.kind === 'flash_pop') {
      this.spawnSonarDome(x, y, z, 3.2, 0xfff3b0, 0.35);
      this.spawnParticleBurst(x, y, z, 10, 0xfbbf24, 5.5, 0.32, false);
      return;
    }

    if (ev.kind === 'shock_blast') {
      this.spawnSonarDome(x, y, z, ev.radius ?? 3.8, 0x60a5fa, 0.45);
      this.spawnParticleBurst(x, y, z, 12, 0x93c5fd, 6.0, 0.38, false);
      return;
    }

    if (ev.kind === 'ice_break') {
      this.spawnParticleBurst(x, y, z, 16, 0x93ebff, 5.4, 0.62, true);
      return;
    }

    if (ev.kind === 'tp') {
      const isGold = ev.agent === 'chamber';
      const hex = isGold ? 0xfacc15 : 0x8b5cf6;
      const sparkHex = isGold ? 0xfef08a : 0xa78bfa;
      this.spawnSonarDome(x, y + 1.0, z, 1.9, hex, 0.42);
      this.spawnParticleBurst(x, y + 1.0, z, 12, sparkHex, 4.2, 0.45, isGold);
      if (ev.x2 !== undefined && ev.y2 !== undefined && ev.z2 !== undefined) {
        this.spawnSonarDome(ev.x2, ev.y2 + 1.0, ev.z2, 2.2, hex, 0.46);
        this.spawnParticleBurst(ev.x2, ev.y2 + 1.0, ev.z2, 12, sparkHex, 4.4, 0.45, isGold);
      }
      return;
    }

    if (ev.kind === 'omen_tp_start' || ev.kind === 'omen_tp_arrive') {
      this.spawnSonarDome(x, y + 1.0, z, 1.9, 0x7c3aed, 0.48);
      this.spawnParticleBurst(x, y + 1.0, z, 12, 0xa78bfa, 3.9, 0.5, false);
      if (ev.x2 !== undefined && ev.y2 !== undefined && ev.z2 !== undefined) {
        this.spawnSonarDome(
          ev.x2,
          ev.y2 + 1.0,
          ev.z2,
          ev.kind === 'omen_tp_arrive' ? 2.4 : 1.6,
          0x8b5cf6,
          0.5,
        );
        this.spawnParticleBurst(ev.x2, ev.y2 + 1.0, ev.z2, 14, 0xc4b5fd, 4.5, 0.5, false);
      }
      return;
    }

    if (ev.kind === 'reyna_leer') {
      this.spawnSonarDome(x, y, z, 1.8, 0xc084fc, 0.36);
      this.spawnParticleBurst(x, y, z, 10, 0xe879f9, 3.6, 0.38, false);
      return;
    }

    if (ev.kind === 'reyna_devour' || ev.kind === 'reyna_dismiss' || ev.kind === 'reyna_empress') {
      this.spawnSonarDome(x, y, z, ev.kind === 'reyna_empress' ? 3.2 : 2.0, 0xd946ef, 0.55);
      this.spawnParticleBurst(x, y, z, 14, 0xf0abfc, 4.5, 0.48, false);
      return;
    }

    if (ev.kind === 'brim_stim') {
      this.spawnSonarDome(x, y, z, ev.radius ?? 6.0, 0x2dd4bf, 0.48);
      this.spawnParticleBurst(x, y + 0.3, z, 10, 0xfb923c, 3.8, 0.45, false);
      return;
    }

    if (ev.kind === 'brim_sky_smoke') {
      this.spawnParticleBurst(x, y, z, 8, 0xfb923c, 3.4, 0.4, false);
      return;
    }

    if (ev.kind === 'brim_orbital') {
      this.spawnSonarDome(x, 0.3, z, ev.radius ?? 5.2, 0xef4444, 0.72);
      return;
    }

    if (ev.kind === 'chamber_tp') {
      // Golden snap-teleport flash burst at BOTH origin & anchor!
      this.spawnSonarDome(x, y + 1.0, z, 2.2, 0xfacc15, 0.34);
      this.spawnParticleBurst(x, y + 1.0, z, 14, 0xfef08a, 5.2, 0.42, true);
      if (ev.x2 !== undefined && ev.y2 !== undefined && ev.z2 !== undefined) {
        this.spawnSonarDome(ev.x2, ev.y2 + 1.0, ev.z2, 2.5, 0xfacc15, 0.38);
        this.spawnParticleBurst(ev.x2, ev.y2 + 1.0, ev.z2, 14, 0xfef08a, 5.2, 0.42, true);
      }
      return;
    }

    if (ev.kind === 'chamber_trap' || ev.kind === 'chamber_ult') {
      this.spawnSonarDome(x, y + 0.3, z, ev.kind === 'chamber_trap' ? 4.8 : 2.6, 0xfacc15, 0.48);
      this.spawnParticleBurst(x, y + 0.5, z, 12, 0xfde047, 4.4, 0.46, true);
      return;
    }

    if (ev.kind === 'dash') {
      this.spawnParticleBurst(x, y, z, 10, 0x7dd3fc, 4.5, 0.35, false);
      return;
    }

    if (ev.kind === 'heal' || ev.kind === 'resurrect') {
      this.spawnSonarDome(x, y + 0.9, z, ev.kind === 'resurrect' ? 2.6 : 1.5, 0x34d399, 0.62);
      this.spawnParticleBurst(x, y + 0.9, z, 12, 0x6ee7b7, 3.4, 0.55, false);
      return;
    }

    if (ev.kind === 'spike_beep') {
      this.spikePulseTimer = 0.42;
      return;
    }
  }

  private spawnBulletTracer(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    color: number,
    radius: number,
  ): void {
    const start = new THREE.Vector3(x1, y1, z1);
    const end = new THREE.Vector3(x2, y2, z2);
    const delta = new THREE.Vector3().subVectors(end, start);
    const dist = delta.length();
    if (dist < 0.25) return;

    const dir = delta.clone().divideScalar(dist);
    const offsetStart = start.clone().addScaledVector(dir, Math.min(0.65, dist * 0.25));
    const segLen = offsetStart.distanceTo(end);
    if (segLen < 0.1) return;

    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.unitCylinderGeo, mat);
    mesh.position.copy(offsetStart).add(end).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(UP_VEC, dir);
    mesh.scale.set(radius, segLen, radius);
    this.group.add(mesh);

    this.transients.push({
      mesh,
      age: 0,
      duration: 0.11,
      update: (t) => {
        mat.opacity = 0.92 * (1 - t);
      },
      cleanup: () => {
        this.group.remove(mesh);
        mat.dispose();
      },
    });
  }

  private spawnHuntersFuryBeam(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number): void {
    const start = new THREE.Vector3(x1, y1, z1);
    const end = new THREE.Vector3(x2, y2, z2);
    const delta = new THREE.Vector3().subVectors(end, start);
    const len = delta.length();
    if (len < 0.5) return;
    const dir = delta.clone().divideScalar(len);

    const beamGroup = new THREE.Group();
    beamGroup.position.copy(start).add(end).multiplyScalar(0.5);
    beamGroup.quaternion.setFromUnitVectors(UP_VEC, dir);

    // Triple-layer cyan-white spiraling Hunter's Fury beam
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xf0f9ff,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const midMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0x0284c7,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const core = new THREE.Mesh(this.unitCylinderGeo, coreMat);
    core.scale.set(0.24, len, 0.24);
    beamGroup.add(core);

    const mid = new THREE.Mesh(this.unitCylinderGeo, midMat);
    mid.scale.set(0.56, len, 0.56);
    beamGroup.add(mid);

    const outer = new THREE.Mesh(this.unitCylinderGeo, outerMat);
    outer.scale.set(1.02, len, 1.02);
    beamGroup.add(outer);

    const rings: THREE.Mesh[] = [];
    for (let i = 0; i < 8; i++) {
      const r = new THREE.Mesh(this.torusGeo, i % 2 === 0 ? coreMat : midMat);
      r.rotation.x = Math.PI / 2;
      r.position.y = (i / 7 - 0.5) * Math.min(len * 0.78, 30);
      r.scale.setScalar(0.95);
      beamGroup.add(r);
      rings.push(r);
    }

    this.group.add(beamGroup);

    this.transients.push({
      mesh: beamGroup,
      age: 0,
      duration: 0.98,
      update: (t, dt) => {
        const fade = 1 - t;
        coreMat.opacity = 0.98 * fade;
        midMat.opacity = 0.68 * fade;
        outerMat.opacity = 0.36 * fade;
        const pinch = Math.max(0.08, 1 - t * 0.78);
        core.scale.set(0.24 * pinch, len, 0.24 * pinch);
        mid.scale.set(0.56 * (0.9 + t * 0.25), len, 0.56 * (0.9 + t * 0.25));
        outer.scale.set(1.02 * (1 + t * 0.42), len, 1.02 * (1 + t * 0.42));
        for (let i = 0; i < rings.length; i++) {
          const r = rings[i];
          if (r) {
            r.position.y += dt * 13;
            r.rotation.z += dt * (i % 2 === 0 ? 5 : -5);
            r.scale.setScalar(0.95 + t * 0.95);
          }
        }
      },
      cleanup: () => {
        this.group.remove(beamGroup);
        coreMat.dispose();
        midMat.dispose();
        outerMat.dispose();
      },
    });
  }

  /**
   * Custom GLSL Fresnel Glowing Sonar Radar Dome (replaces ugly raw wireframe spheres!).
   */
  private spawnSonarDome(
    x: number,
    y: number,
    z: number,
    maxRadius: number,
    color: number,
    duration: number,
  ): void {
    const mat = new THREE.ShaderMaterial({
      vertexShader: SMOKE_VERT_SHADER,
      fragmentShader: SONAR_DOME_FRAG_SHADER,
      uniforms: {
        uTime: { value: this.timeSec },
        uExpireWarn: { value: 0 },
        uProgress: { value: 0 },
        uColor: { value: new THREE.Color(color) },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this.sphereGeoOuter, mat);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(0.25);
    this.group.add(mesh);

    this.transients.push({
      mesh,
      age: 0,
      duration,
      update: (t) => {
        const ease = 1 - Math.pow(1 - t, 2.2);
        mesh.scale.setScalar(0.25 + ease * maxRadius);
        const uProg = mat.uniforms.uProgress;
        if (uProg) uProg.value = t;
      },
      cleanup: () => {
        this.group.remove(mesh);
        mat.dispose();
      },
    });
  }

  private spawnParticleBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    color: number,
    speed: number,
    maxAge: number,
    useShards: boolean,
  ): void {
    const actualCount = this.lowQuality ? Math.max(2, Math.ceil(count * 0.6)) : count;
    if (this.particles.length > 96) return;

    for (let i = 0; i < actualCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(useShards ? this.shardGeo : this.sparkGeo, mat);
      mesh.position.set(x, y, z);
      const theta = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.15) * Math.PI * 0.65;
      const spd = speed * (0.45 + Math.random() * 0.75);
      this.group.add(mesh);
      this.particles.push({
        mesh,
        vx: Math.cos(theta) * Math.cos(elev) * spd,
        vy: Math.sin(elev) * spd + 1.4,
        vz: Math.sin(theta) * Math.cos(elev) * spd,
        rotVx: (Math.random() - 0.5) * 14,
        rotVy: (Math.random() - 0.5) * 14,
        gravity: useShards ? -14 : -9,
        age: 0,
        maxAge: maxAge * (0.75 + Math.random() * 0.45),
        mat,
      });
    }
  }

  private spawnRisingEmber(x: number, y: number, z: number, radius: number): void {
    if (this.particles.length > 96) return;
    const mat = new THREE.MeshBasicMaterial({
      color: Math.random() > 0.4 ? 0xfef08a : 0xf97316,
      transparent: true,
      opacity: 0.95,
    });
    const mesh = new THREE.Mesh(this.sparkGeo, mat);
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * radius * 0.85;
    mesh.position.set(x + Math.cos(a) * r, y + 0.12, z + Math.sin(a) * r);
    mesh.scale.setScalar(0.65);
    this.group.add(mesh);
    this.particles.push({
      mesh,
      vx: (Math.random() - 0.5) * 0.7,
      vy: 1.8 + Math.random() * 1.4,
      vz: (Math.random() - 0.5) * 0.7,
      rotVx: 6,
      rotVy: 8,
      gravity: 0.4, // Buoyant rising embers!
      age: 0,
      maxAge: 0.65 + Math.random() * 0.45,
      mat,
    });
  }

  update(dtSec: number): void {
    const dt = Math.min(0.05, Math.max(0, dtSec));
    this.timeSec += dt;

    // Update custom GLSL smoke time uniforms
    for (const vis of this.smokes.values()) {
      const uOut = vis.outerMat.uniforms.uTime;
      const uIn = vis.innerMat.uniforms.uTime;
      if (uOut) uOut.value = this.timeSec;
      if (uIn) uIn.value = this.timeSec;
    }

    // Ice wall bullet impact jitter
    for (const vis of this.iceWalls.values()) {
      if (vis.jitterTimer > 0) {
        vis.jitterTimer = Math.max(0, vis.jitterTimer - dt);
        const amp = (vis.jitterTimer / 0.12) * 0.045;
        vis.group.position.set(
          vis.basePos.x + (Math.random() - 0.5) * amp,
          vis.basePos.y,
          vis.basePos.z + (Math.random() - 0.5) * amp,
        );
      } else {
        vis.group.position.copy(vis.basePos);
      }
    }

    // Animate GLSL Phoenix fire shaders + emit floating embers
    for (const vis of this.fires.values()) {
      for (const m of vis.fireMats) {
        const uT = m.uniforms.uTime;
        if (uT) uT.value = this.timeSec;
      }
      vis.emberTimer -= dt;
      if (vis.emberTimer <= 0) {
        vis.emberTimer = this.lowQuality ? 0.24 : 0.12;
        this.spawnRisingEmber(vis.group.position.x, vis.group.position.y, vis.group.position.z, vis.radius);
      }
    }

    // Pulse Sova recon bolt beacons
    for (const vis of this.reconBolts.values()) {
      vis.beacon.rotation.y += dt * 3.5;
      const s = 1.15 + Math.sin(this.timeSec * 9) * 0.28;
      vis.beacon.scale.setScalar(s);
    }

    // Animate Reyna Leer Eyes (hovering + pulsing iris + swirling dark shadow corona!)
    for (const vis of this.leerEyes.values()) {
      vis.group.position.y = vis.baseY + Math.sin(this.timeSec * 3.8) * 0.08;
      vis.group.rotation.y += dt * 1.15;
      vis.corona.rotation.z -= dt * 3.6;
      vis.corona.rotation.x += dt * 2.1;
      const irisPulse = 0.2 + Math.sin(this.timeSec * 11) * 0.032;
      vis.irisFront.scale.setScalar(irisPulse);
      vis.irisBack.scale.setScalar(irisPulse);
      if (vis.hitFlash > 0) {
        vis.hitFlash = Math.max(0, vis.hitFlash - dt);
        vis.scleraMat.emissive.setHex(0xff3b54);
        vis.scleraMat.emissiveIntensity = 2.4;
      } else {
        vis.scleraMat.emissive.setHex(0x6b21a8);
        vis.scleraMat.emissiveIntensity = 1.1;
      }
    }

    // Animate Reyna Soul Orbs
    for (const vis of this.soulOrbs.values()) {
      vis.group.position.y = vis.baseY + Math.sin(this.timeSec * 4.2) * 0.09;
      vis.ring.rotation.x += dt * 3.2;
      vis.ring.rotation.y += dt * 2.4;
    }

    // Animate Brimstone Stim Beacons
    for (const vis of this.stimBeacons.values()) {
      vis.emitter.rotation.y += dt * 4.0;
      vis.auraRing.rotation.z += dt * 0.75;
      vis.auraMat.opacity = 0.68 + Math.sin(this.timeSec * 5.2) * 0.14;
      vis.moteTimer -= dt;
      if (vis.moteTimer <= 0) {
        vis.moteTimer = this.lowQuality ? 0.32 : 0.16;
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * vis.radius * 0.75;
        this.spawnParticleBurst(
          vis.group.position.x + Math.cos(a) * r,
          vis.group.position.y + 0.15,
          vis.group.position.z + Math.sin(a) * r,
          1,
          0x2dd4bf,
          1.4,
          0.55,
          false,
        );
      }
    }

    // Animate Brimstone Orbital Strikes (spinning warning reticle + blasting column rings & ground shockwaves!)
    for (const vis of this.orbitalStrikes.values()) {
      vis.warnReticle.rotation.z += dt * 1.4;
      if (vis.beamGroup.visible) {
        for (let i = 0; i < vis.beamRings.length; i++) {
          const r = vis.beamRings[i];
          if (!r) continue;
          r.position.y += dt * 18;
          if (r.position.y > 26) r.position.y = 0.5;
          r.rotation.z += dt * (i % 2 === 0 ? 5.5 : -5.5);
        }
        vis.shockTimer -= dt;
        if (vis.shockTimer <= 0) {
          vis.shockTimer = this.lowQuality ? 0.42 : 0.24;
          this.spawnSonarDome(
            vis.group.position.x,
            0.25,
            vis.group.position.z,
            vis.radius * 1.25,
            0xf97316,
            0.36,
          );
          this.spawnRisingEmber(vis.group.position.x, 0.2, vis.group.position.z, vis.radius * 0.9);
        }
      }
    }

    // Animate Chamber Trademark spider-bots & Rendezvous Anchors
    for (const vis of this.chamberTraps.values()) {
      vis.turret.rotation.y = vis.triggered
        ? vis.turret.rotation.y + dt * 10
        : Math.sin(this.timeSec * 1.9) * 1.1;
      if (vis.triggered) {
        vis.alertRing.scale.setScalar(0.55 + Math.sin(this.timeSec * 22) * 0.3);
      }
    }
    for (const vis of this.chamberAnchors.values()) {
      vis.crystal.rotation.y += dt * 2.2;
      vis.crystal.position.y = 0.68 + Math.sin(this.timeSec * 3.4) * 0.06;
      vis.rings.rotation.y -= dt * 2.8;
      vis.rings.rotation.z += dt * 1.6;
    }

    // Animate Omen Shrouded Step 3D shadow ribbons & destination vortex!
    for (const vis of this.omenSteps.values()) {
      vis.originRibbons.rotation.y += dt * 6.5;
      vis.targetVortex.rotation.y -= dt * 7.8;
      vis.targetRibbons.rotation.y += dt * 8.5;
      vis.wispTimer -= dt;
      if (vis.wispTimer <= 0) {
        vis.wispTimer = this.lowQuality ? 0.16 : 0.08;
        this.spawnParticleBurst(
          vis.originGroup.position.x,
          vis.originGroup.position.y + 0.8,
          vis.originGroup.position.z,
          2,
          0x8b5cf6,
          2.2,
          0.42,
          false,
        );
        this.spawnParticleBurst(
          vis.targetGroup.position.x,
          vis.targetGroup.position.y + 0.8,
          vis.targetGroup.position.z,
          2,
          0xc4b5fd,
          2.4,
          0.42,
          false,
        );
      }
    }

    for (const g of this.empressAuras.values()) {
      g.rotation.y += dt * 2.8;
    }

    for (const g of this.phoenixAnchors.values()) {
      g.rotation.y += dt * 2.2;
    }
    for (const g of this.omenShades.values()) {
      g.rotation.y += dt * 1.4;
    }

    // Animate Spike rings & floor beep shockwave
    if (this.spikeGroup.visible) {
      this.spikeRingA.rotation.z += dt * 2.8;
      this.spikeRingB.rotation.y -= dt * 3.6;
      if (this.spikePulseTimer > 0) {
        this.spikePulseTimer = Math.max(0, this.spikePulseTimer - dt);
        const t = 1 - this.spikePulseTimer / 0.42;
        this.spikePulseRing.scale.setScalar(0.35 + t * 2.8);
        this.spikePulseMat.opacity = (1 - t) * 0.85;
      } else {
        this.spikePulseMat.opacity = 0;
      }
    }

    // Subtle pulse on placement ghosts
    const ghostPulse = 0.28 + Math.sin(this.timeSec * 5.5) * 0.08;
    this.ghostIceMat.opacity = ghostPulse;
    this.ghostSmokeMat.opacity = ghostPulse * 0.85;
    this.ghostTp.rotation.y += dt * 2.0;

    // Update transient effects
    for (let i = this.transients.length - 1; i >= 0; i--) {
      const fx = this.transients[i];
      if (!fx) continue;
      fx.age += dt;
      if (fx.age >= fx.duration) {
        fx.cleanup();
        this.transients.splice(i, 1);
      } else {
        fx.update(fx.age / fx.duration, dt);
      }
    }

    // Update burst & ember particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      if (!pt) continue;
      pt.age += dt;
      if (pt.age >= pt.maxAge) {
        this.group.remove(pt.mesh);
        pt.mat.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      pt.vy += pt.gravity * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y = Math.max(0.04, pt.mesh.position.y + pt.vy * dt);
      pt.mesh.position.z += pt.vz * dt;
      pt.mesh.rotation.x += pt.rotVx * dt;
      pt.mesh.rotation.y += pt.rotVy * dt;
      pt.mat.opacity = 1 - pt.age / pt.maxAge;
    }
  }

  dispose(): void {
    for (const vis of this.smokes.values()) {
      vis.outerMat.dispose();
      vis.innerMat.dispose();
      vis.groundMat.dispose();
      vis.travelGroup.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material instanceof THREE.Material) o.material.dispose();
      });
    }
    this.smokes.clear();

    const disposeGroupMats = (
      map: Map<string, { group?: THREE.Group; root?: THREE.Group } | THREE.Group>,
    ) => {
      for (const item of map.values()) {
        const g = item instanceof THREE.Group ? item : (item.root ?? item.group);
        if (!g) continue;
        g.traverse((o) => {
          if (o instanceof THREE.Mesh && o.material instanceof THREE.Material) o.material.dispose();
        });
      }
      map.clear();
    };
    disposeGroupMats(this.iceWalls);
    disposeGroupMats(this.fires);
    disposeGroupMats(this.slows);
    disposeGroupMats(this.reconBolts);
    disposeGroupMats(this.leerEyes);
    disposeGroupMats(this.soulOrbs);
    disposeGroupMats(this.devourBeams);
    disposeGroupMats(this.stimBeacons);
    disposeGroupMats(this.orbitalStrikes);
    disposeGroupMats(this.chamberTraps);
    disposeGroupMats(this.chamberAnchors);
    disposeGroupMats(this.omenSteps);
    disposeGroupMats(this.phoenixAnchors);
    disposeGroupMats(this.omenShades);
    disposeGroupMats(this.empressAuras);

    for (const vis of this.projectiles.values()) {
      vis.trailGeom.dispose();
      if (vis.trailLine.material instanceof THREE.Material) vis.trailLine.material.dispose();
      vis.group.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material instanceof THREE.Material) {
          objDisposeMat(o.material);
        }
      });
    }
    this.projectiles.clear();

    for (const fx of this.transients) fx.cleanup();
    this.transients.length = 0;

    for (const pt of this.particles) {
      this.group.remove(pt.mesh);
      pt.mat.dispose();
    }
    this.particles.length = 0;

    for (const g of this.ownGeometries) g.dispose();
    for (const m of this.ownMaterials) m.dispose();
  }
}

function objDisposeMat(mat: THREE.Material): void {
  mat.dispose();
}
