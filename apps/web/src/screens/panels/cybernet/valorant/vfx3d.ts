import * as THREE from 'three';
import type {
  ValFireZone,
  ValIceWallSegment,
  ValMatchSnapshot,
  ValProjectile,
  ValReconBolt,
  ValSlowZone,
  ValSmokeZone,
  ValSpikeState,
  ValTransientEvent,
} from '@cozy/game-data';
import type { ValTextureBundle } from './textures';

export interface ValPlacementPreview {
  kind: 'ice_wall' | 'tp' | 'smoke';
  x: number;
  y: number;
  z: number;
  yaw: number;
  rotated?: boolean;
}

// ==================== CUSTOM GLSL SHADERS (WEBGL1 & WEBGL2 SAFE) ====================

const SMOKE_VERT_SHADER = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  void main() {
    vLocalPos = position;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const OMEN_SMOKE_FRAG_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uFade;
  uniform float uIsInner;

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
    float angle = uTime * 0.42 + p.y * 1.65;
    float ca = cos(angle);
    float sa = sin(angle);
    vec3 swirled = vec3(p.x * ca - p.z * sa, p.y, p.x * sa + p.z * ca);

    float n1 = fbm(swirled * 2.4 + vec3(0.0, -uTime * 0.35, uTime * 0.22));
    float n2 = fbm(swirled * 4.5 + vec3(n1 * 1.4, uTime * 0.48, -uTime * 0.26));
    float swirlMask = smoothstep(0.24, 0.82, n1 * 0.55 + n2 * 0.45);

    float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.55);
    float thinRim = pow(1.0 - clamp(ndv, 0.0, 1.0), 4.2);

    vec3 deepVoid = vec3(0.035, 0.024, 0.102);   // #09061a
    vec3 violetMist = vec3(0.180, 0.082, 0.408); // #2e1568
    vec3 etherealRim = vec3(0.545, 0.361, 0.965);// #8b5cf6
    vec3 hotEdge = vec3(0.769, 0.710, 0.992);    // #c4b5fd

    vec3 col = mix(deepVoid, violetMist, swirlMask * 0.92);
    // Subtle pulsing shadow veins inside the dark plasma
    float vein = smoothstep(0.62, 0.78, n2) * (1.0 - fresnel * 0.5);
    col += etherealRim * vein * 0.24;

    if (uIsInner > 0.5) {
      // Eerie hollow swirling shadow interior when player walks INSIDE smoke
      col = mix(deepVoid * 0.95, violetMist * 1.1, swirlMask);
      col += etherealRim * fresnel * 0.48;
      float alpha = (0.74 * (0.85 + 0.15 * swirlMask)) * uFade;
      gl_FragColor = vec4(col, alpha);
    } else {
      // Opaque volumetric exterior with crisp ethereal Fresnel edge rim glow & soft feather
      col += etherealRim * fresnel * 0.95;
      col += hotEdge * thinRim * 0.65;
      float edgeFeather = smoothstep(0.02, 0.22, ndv);
      float alpha = mix(0.62, 0.97, edgeFeather) * uFade;
      gl_FragColor = vec4(col, alpha);
    }
  }
`;

const JETT_SMOKE_FRAG_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uFade;
  uniform float uIsInner;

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
    // High-velocity horizontal wind vortex streaks swirling around Jett Cloudburst
    float twist = -uTime * 1.15 + p.y * 2.4;
    float ca = cos(twist);
    float sa = sin(twist);
    vec3 windP = vec3(p.x * ca - p.z * sa, p.y * 1.45, p.x * sa + p.z * ca);

    float billow = fbm(windP * 2.6 + vec3(uTime * 0.45, 0.0, -uTime * 0.35));
    float streaks = fbm(vec3(windP.x * 2.2, windP.y * 5.8, windP.z * 2.2) + vec3(-uTime * 0.8, 0.0, 0.0));

    float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.3);

    vec3 slateCloud = vec3(0.67, 0.77, 0.87);
    vec3 brightSilver = vec3(0.94, 0.97, 0.99);
    vec3 windCyan = vec3(0.52, 0.86, 0.99);

    vec3 col = mix(slateCloud, brightSilver, smoothstep(0.28, 0.78, billow));
    col = mix(col, windCyan, smoothstep(0.56, 0.84, streaks) * 0.36);

    if (uIsInner > 0.5) {
      col = mix(slateCloud * 0.82, brightSilver * 0.92, billow);
      col += windCyan * fresnel * 0.25;
      gl_FragColor = vec4(col, 0.72 * uFade);
    } else {
      // Soft top sunlight bounce + crisp cyan-white mist Fresnel rim
      col += vec3(0.08, 0.09, 0.1) * max(0.0, p.y);
      col += mix(brightSilver, windCyan, 0.55) * fresnel * 0.58;
      float edgeFeather = smoothstep(0.02, 0.24, ndv);
      float alpha = mix(0.55, 0.96, edgeFeather) * uFade;
      gl_FragColor = vec4(col, alpha);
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
  group: THREE.Group;
  outerMat: THREE.ShaderMaterial;
  innerMat: THREE.ShaderMaterial;
  groundMat: THREE.MeshBasicMaterial;
  kind: 'omen' | 'jett';
  radius: number;
  createdAt: number;
  expiresAt: number;
}

interface IceWallVisual {
  group: THREE.Group;
  iceMat: THREE.MeshStandardMaterial;
  crackMat: THREE.MeshBasicMaterial;
  lastHp: number;
  jitterTimer: number;
  basePos: THREE.Vector3;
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
}

interface ReconBoltVisual {
  group: THREE.Group;
  beacon: THREE.Mesh;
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

  private readonly smokes = new Map<string, SmokeVisual>();
  private readonly iceWalls = new Map<string, IceWallVisual>();
  private readonly fires = new Map<string, FireVisual>();
  private readonly slows = new Map<string, SlowVisual>();
  private readonly reconBolts = new Map<string, ReconBoltVisual>();
  private readonly projectiles = new Map<string, ProjectileVisual>();
  private readonly phoenixAnchors = new Map<string, THREE.Group>();
  private readonly omenShades = new Map<string, THREE.Group>();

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
    this.sphereGeoInner = this.trackGeo(new THREE.SphereGeometry(0.95, segs, rings));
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
    } else if (preview.kind === 'tp') {
      this.ghostTp.visible = true;
      this.ghostTp.position.set(preview.x, preview.y, preview.z);
    } else if (preview.kind === 'smoke') {
      this.ghostSmoke.visible = true;
      this.ghostSmoke.position.set(preview.x, preview.y, preview.z);
    }
  }

  syncSnapshot(snapshot: ValMatchSnapshot): ValTransientEvent[] {
    if (snapshot.matchId !== this.lastMatchId) {
      this.lastMatchId = snapshot.matchId;
      this.lastProcessedEventId = 0;
    }

    this.syncSmokes(snapshot.smokes, snapshot.now);
    this.syncIceWalls(snapshot.iceWalls);
    this.syncFires(snapshot.fires);
    this.syncSlows(snapshot.slows);
    this.syncReconBolts(snapshot.reconBolts);
    this.syncProjectiles(snapshot.projectiles);
    this.syncSpike(snapshot.spike, snapshot.now);
    this.syncSpecialUltEntities(snapshot);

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

  // ==================== VOLUMETRIC CUSTOM GLSL SMOKES (OMEN & JETT) ====================

  private syncSmokes(smokes: readonly ValSmokeZone[], nowMs: number): void {
    const aliveIds = new Set<string>();
    for (const s of smokes) {
      aliveIds.add(s.id);
      let vis = this.smokes.get(s.id);
      if (!vis) {
        vis = this.createSmokeVisual(s);
        this.smokes.set(s.id, vis);
        this.group.add(vis.group);
      }
      vis.createdAt = s.createdAt;
      vis.expiresAt = s.expiresAt;
      vis.group.position.set(s.x, s.y + s.radius * 0.52, s.z);

      const ageSec = Math.max(0, (nowMs - s.createdAt) / 1000);
      const remSec = Math.max(0, (s.expiresAt - nowMs) / 1000);
      const growT = Math.min(1, ageSec / 0.28);
      const easeGrow = 1 - Math.pow(1 - growT, 3);
      const fadeOut = remSec < 0.45 ? Math.max(0, remSec / 0.45) : 1;
      const scale = s.radius * (0.14 + easeGrow * 0.86) * (0.78 + fadeOut * 0.22);

      vis.group.scale.setScalar(scale);
      const uFadeOut = vis.outerMat.uniforms.uFade;
      const uFadeIn = vis.innerMat.uniforms.uFade;
      if (uFadeOut) uFadeOut.value = fadeOut;
      if (uFadeIn) uFadeIn.value = fadeOut;
      vis.groundMat.opacity = (s.kind === 'omen' ? 0.36 : 0.26) * fadeOut;
    }

    for (const [id, vis] of this.smokes.entries()) {
      if (!aliveIds.has(id)) {
        this.group.remove(vis.group);
        vis.outerMat.dispose();
        vis.innerMat.dispose();
        vis.groundMat.dispose();
        this.smokes.delete(id);
      }
    }
  }

  private createSmokeVisual(s: ValSmokeZone): SmokeVisual {
    const group = new THREE.Group();
    const isOmen = s.kind === 'omen';
    const fragShader = isOmen ? OMEN_SMOKE_FRAG_SHADER : JETT_SMOKE_FRAG_SHADER;

    // Volumetric GLSL Exterior Shell (ZERO cartoon rubber bands!)
    const outerMat = new THREE.ShaderMaterial({
      vertexShader: SMOKE_VERT_SHADER,
      fragmentShader: fragShader,
      uniforms: {
        uTime: { value: 0 },
        uFade: { value: 1 },
        uIsInner: { value: 0 },
      },
      transparent: true,
      depthWrite: true,
      side: THREE.FrontSide,
    });
    const outerMesh = new THREE.Mesh(this.sphereGeoOuter, outerMat);
    outerMesh.renderOrder = 2;
    group.add(outerMesh);

    // Dedicated BackSide Hollow Swirling Interior when stepping INSIDE smoke
    const innerMat = new THREE.ShaderMaterial({
      vertexShader: SMOKE_VERT_SHADER,
      fragmentShader: fragShader,
      uniforms: {
        uTime: { value: 0 },
        uFade: { value: 1 },
        uIsInner: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
    });
    const innerMesh = new THREE.Mesh(this.sphereGeoInner, innerMat);
    innerMesh.renderOrder = 3;
    group.add(innerMesh);

    // Soft atmospheric ground contact mist halo
    const groundMat = new THREE.MeshBasicMaterial({
      color: isOmen ? 0x6d28d9 : 0xbae6fd,
      transparent: true,
      opacity: isOmen ? 0.36 : 0.26,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const groundRing = new THREE.Mesh(this.ringGeo, groundMat);
    groundRing.rotation.x = -Math.PI / 2;
    groundRing.position.y = -0.5;
    groundRing.scale.setScalar(0.92);
    group.add(groundRing);

    return {
      group,
      outerMat,
      innerMat,
      groundMat,
      kind: s.kind,
      radius: s.radius,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
    };
  }

  // ==================== SCULPTED JAGGED CRYSTALLINE SAGE ICE WALL ====================

  private syncIceWalls(segments: readonly ValIceWallSegment[]): void {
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
        vis = {
          group,
          iceMat,
          crackMat,
          lastHp: seg.hp,
          jitterTimer: 0,
          basePos: new THREE.Vector3(cx, cy, cz),
        };
        this.iceWalls.set(seg.id, vis);
      }

      // Detect bullet hits -> fracture jitter + flying glacial ice chips!
      if (seg.hp < vis.lastHp) {
        vis.jitterTimer = 0.12;
        this.spawnParticleBurst(cx, cy, cz, 6, 0x93ebff, 3.8, 0.38, true);
      }
      vis.lastHp = seg.hp;

      const dmgRatio = 1 - Math.max(0, Math.min(1, seg.hp / Math.max(1, seg.maxHp)));
      vis.crackMat.opacity = dmgRatio * 0.96;
      vis.iceMat.color.setRGB(
        THREE.MathUtils.lerp(0.85, 0.36, dmgRatio),
        THREE.MathUtils.lerp(0.98, 0.66, dmgRatio),
        THREE.MathUtils.lerp(1.0, 0.82, dmgRatio),
      );
      vis.iceMat.emissiveIntensity = THREE.MathUtils.lerp(0.36, 0.14, dmgRatio);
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

  private syncSlows(slows: readonly ValSlowZone[]): void {
    const aliveIds = new Set<string>();
    for (const s of slows) {
      aliveIds.add(s.id);
      let vis = this.slows.get(s.id);
      if (!vis) {
        const group = new THREE.Group();
        const patchMat = new THREE.MeshBasicMaterial({
          map: this.textures.iceFloor,
          transparent: true,
          opacity: 0.88,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const disc = new THREE.Mesh(this.discGeo, patchMat);
        disc.rotation.x = -Math.PI / 2;
        disc.position.y = 0.04;
        disc.scale.setScalar(s.radius);
        group.add(disc);

        const crystalMat = new THREE.MeshStandardMaterial({
          color: 0xd8f8ff,
          emissive: 0x0ea5e9,
          emissiveIntensity: 0.55,
          roughness: 0.14,
          flatShading: true,
          transparent: true,
          opacity: 0.84,
        });
        const crystals: THREE.Mesh[] = [];
        const numCrystals = this.lowQuality ? 5 : 8;
        for (let i = 0; i < numCrystals; i++) {
          const a = (i / numCrystals) * Math.PI * 2 + 0.35;
          const dist = s.radius * (0.38 + (i % 2) * 0.36);
          const c = new THREE.Mesh(this.crystalSpireGeo, crystalMat);
          c.position.set(Math.cos(a) * dist, 0.2, Math.sin(a) * dist);
          c.scale.set(0.45, 0.52 + (i % 3) * 0.14, 0.45);
          c.rotation.set(0.28, a, 0.18);
          group.add(c);
          crystals.push(c);
        }

        group.position.set(s.x, s.y, s.z);
        this.group.add(group);
        vis = { group, crystals };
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

  private syncSpecialUltEntities(snapshot: ValMatchSnapshot): void {
    const aliveAnchors = new Set<string>();
    const aliveShades = new Set<string>();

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
    }

    for (const [id, g] of this.phoenixAnchors.entries()) {
      if (!aliveAnchors.has(id)) {
        this.group.remove(g);
        g.traverse((o) => {
          if (o instanceof THREE.Mesh && o.material instanceof THREE.Material) o.material.dispose();
        });
        this.phoenixAnchors.delete(id);
      }
    }
    for (const [id, g] of this.omenShades.entries()) {
      if (!aliveShades.has(id)) {
        this.group.remove(g);
        g.traverse((o) => {
          if (o instanceof THREE.Mesh && o.material instanceof THREE.Material) o.material.dispose();
        });
        this.omenShades.delete(id);
      }
    }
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
        const isCyan =
          ev.weaponId === 'phantom' ||
          ev.weaponId === 'ghost' ||
          ev.weaponId === 'spectre' ||
          ev.abilitySlot === 'X';
        this.spawnBulletTracer(
          x,
          y,
          z,
          ev.x2,
          ev.y2,
          ev.z2,
          isCyan ? 0x7dd3fc : 0xfde047,
          ev.weaponId === 'operator' ? 0.032 : 0.014,
        );
        this.spawnParticleBurst(ev.x2, ev.y2, ev.z2, 5, 0xffd166, 3.6, 0.24, false);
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
      this.spawnSonarDome(x, y + 1.0, z, 1.8, 0x8b5cf6, 0.45);
      this.spawnParticleBurst(x, y + 1.0, z, 10, 0xa78bfa, 3.8, 0.45, false);
      if (ev.x2 !== undefined && ev.y2 !== undefined && ev.z2 !== undefined) {
        this.spawnSonarDome(ev.x2, ev.y2 + 1.0, ev.z2, 2.0, 0x8b5cf6, 0.5);
      }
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
    }
    this.smokes.clear();

    const disposeGroupMats = (map: Map<string, { group: THREE.Group } | THREE.Group>) => {
      for (const item of map.values()) {
        const g = item instanceof THREE.Group ? item : item.group;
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
    disposeGroupMats(this.phoenixAnchors);
    disposeGroupMats(this.omenShades);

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
