import * as THREE from 'three';
import {
  ASCENT_DEPTH,
  ASCENT_MAP_BOXES,
  ASCENT_MAP_RAMPS,
  ASCENT_SITES,
  ASCENT_WIDTH,
  VAL_AGENTS,
  VAL_PLAYER_EYE_CROUCH,
  VAL_PLAYER_EYE_STAND,
  type ValAbilitySlot,
  type ValAgentId,
  type ValBoxMaterial,
  type ValMapBox,
  type ValMapRamp,
  type ValMatchSnapshot,
  type ValParticipantState,
  type ValWeaponId,
} from '@cozy/game-data';
import { createAgentRig, getParticipantWeaponId, type ValAgentRigHandle } from './agents3d';
import { createValorantTextures, type ValTextureBundle } from './textures';
import { ValorantVfxManager, type ValPlacementPreview } from './vfx3d';
import { ValorantViewmodelRig } from './viewmodels';

const SOFTWARE_WEBGL_RE =
  /(swiftshader|subzero|software|llvmpipe|softpipe|lavapipe|microsoft basic render|warp|mesa offscreen)/i;

const BASE_FOV = 82;

export interface ValLocalCameraOverride {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouch: boolean;
  movingSpeed: number;
  grounded: boolean;
}

export interface ValEngineRenderState {
  insideSmoke: 'omen' | 'jett' | 'brimstone' | null;
  smokeMembraneAlpha: number;
  flashAlpha: number;
  nearsightAlpha: number;
  omenTpAlpha: number;
  rendererMode: 'webgl-hw' | 'webgl-sw' | 'fallback';
}

export interface Valorant3DEngineOptions {
  preferLowQuality?: boolean;
}

interface SmoothedParticipant {
  rig: ValAgentRigHandle;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  lastDamageAt: number;
}

interface FloatingIslandHandle {
  group: THREE.Group;
  baseY: number;
  phase: number;
}

interface ShowcaseMote {
  mesh: THREE.Mesh;
  angle: number;
  radius: number;
  baseY: number;
  speed: number;
}

function normalizeAngleDelta(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    probe.width = 1;
    probe.height = 1;
    const gl =
      (probe.getContext('webgl2') as WebGL2RenderingContext | null) ??
      (probe.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return true;

    let rendererStr = '';
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugExt) {
      const unmasked = gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL);
      if (typeof unmasked === 'string') rendererStr += ` ${unmasked}`;
    }
    const baseRenderer = gl.getParameter(gl.RENDERER);
    if (typeof baseRenderer === 'string') rendererStr += ` ${baseRenderer}`;

    const loseExt = gl.getExtension('WEBGL_lose_context');
    loseExt?.loseContext();

    return SOFTWARE_WEBGL_RE.test(rendererStr);
  } catch {
    return true;
  }
}

/**
 * Creates a BoxGeometry with world-space scaled UVs per face so wide Ascent walls
 * never stretch textures, sandstone anchors terracotta cornice & ground AO cleanly,
 * and brick anchors ground AO without squashing bricks on low walls.
 */
function createTiledBoxGeometry(
  w: number,
  h: number,
  d: number,
  material: ValBoxMaterial,
): THREE.BoxGeometry {
  const geom = new THREE.BoxGeometry(w, h, d);
  const uv = geom.attributes.uv;
  if (!uv) return geom;

  // BoxGeometry face order: 0:+X(d,h), 1:-X(d,h), 2:+Y(w,d), 3:-Y(w,d), 4:+Z(w,h), 5:-Z(w,h)
  const faceDims: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];

  const isCrate = material === 'radianite' || material === 'wood' || material === 'metal';
  const clampWallV = material === 'sandstone' || material === 'trim' || material === 'glass';
  const isBrick = material === 'brick';
  const tileSize =
    material === 'sandstone' ? 4.2 : material === 'brick' ? 3.2 : material === 'roof' ? 2.2 : 2.6;

  for (let f = 0; f < 6; f++) {
    const dims = faceDims[f];
    if (!dims) continue;
    const [fw, fh] = dims;
    const isTopOrBottom = f === 2 || f === 3;

    let uScale: number;
    let vScale: number;
    let vOffset = 0;

    if (isCrate) {
      uScale = fw > 2.6 ? Math.max(1, Math.round(fw / 2.0)) : 1;
      vScale = fh > 2.6 ? Math.max(1, Math.round(fh / 2.0)) : 1;
    } else if (clampWallV && isTopOrBottom) {
      uScale = Math.max(0.5, fw / tileSize);
      vScale = 0.25;
      vOffset = 0.56;
    } else if (clampWallV) {
      uScale = Math.max(0.5, fw / tileSize);
      vScale = 1;
    } else if (isBrick && !isTopOrBottom) {
      uScale = Math.max(0.5, fw / tileSize);
      vScale = Math.min(1, Math.max(0.42, fh / 5.6));
      vOffset = 0;
    } else {
      uScale = Math.max(0.5, fw / tileSize);
      vScale = Math.max(0.5, fh / tileSize);
    }

    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      const u = uv.getX(idx);
      const v = uv.getY(idx);
      uv.setXY(idx, u * uScale, v * vScale + vOffset);
    }
  }

  uv.needsUpdate = true;
  return geom;
}

/**
 * Creates an exact solid triangular-prism wedge matching ASCENT_MAP_RAMPS height function.
 */
function createRampGeometry(ramp: ValMapRamp): THREE.BufferGeometry {
  const heightAt = (x: number, z: number): number => {
    const span = ramp.axis === 'x' ? Math.max(0.001, ramp.x2 - ramp.x1) : Math.max(0.001, ramp.z2 - ramp.z1);
    const rawT = ramp.axis === 'x' ? (x - ramp.x1) / span : (z - ramp.z1) / span;
    const t = ramp.dir === 1 ? rawT : 1 - rawT;
    return ramp.yLow + (ramp.yHigh - ramp.yLow) * t;
  };

  const { x1, x2, z1, z2, yLow } = ramp;
  const yA = heightAt(x1, z1);
  const yB = heightAt(x2, z1);
  const yC = heightAt(x2, z2);
  const yD = heightAt(x1, z2);

  const A0: [number, number, number] = [x1, yLow, z1];
  const B0: [number, number, number] = [x2, yLow, z1];
  const C0: [number, number, number] = [x2, yLow, z2];
  const D0: [number, number, number] = [x1, yLow, z2];

  const A1: [number, number, number] = [x1, yA, z1];
  const B1: [number, number, number] = [x2, yB, z1];
  const C1: [number, number, number] = [x2, yC, z2];
  const D1: [number, number, number] = [x1, yD, z2];

  const positions: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    uv0: [number, number],
    uv1: [number, number],
    uv2: [number, number],
  ) => {
    positions.push(...p0, ...p1, ...p2);
    uvs.push(...uv0, ...uv1, ...uv2);
  };

  const w = Math.max(0.1, x2 - x1);
  const d = Math.max(0.1, z2 - z1);
  const slopeLen = Math.hypot(ramp.axis === 'x' ? w : d, ramp.yHigh - ramp.yLow);
  const tile = 2.2;

  // Top sloped surface (CCW outward normal pointing +Y)
  pushTri(A1, D1, C1, [0, 0], [0, slopeLen / tile], [w / tile, slopeLen / tile]);
  pushTri(A1, C1, B1, [0, 0], [w / tile, slopeLen / tile], [w / tile, 0]);

  if (yD > yLow + 0.001 || yC > yLow + 0.001) {
    pushTri(D0, C0, C1, [0, 0], [w / tile, 0], [w / tile, (yC - yLow) / tile]);
    pushTri(D0, C1, D1, [0, 0], [w / tile, (yC - yLow) / tile], [0, (yD - yLow) / tile]);
  }
  if (yA > yLow + 0.001 || yB > yLow + 0.001) {
    pushTri(B0, A0, A1, [0, 0], [w / tile, 0], [w / tile, (yA - yLow) / tile]);
    pushTri(B0, A1, B1, [0, 0], [w / tile, (yA - yLow) / tile], [0, (yB - yLow) / tile]);
  }
  if (yB > yLow + 0.001 || yC > yLow + 0.001) {
    pushTri(C0, B0, B1, [0, 0], [d / tile, 0], [d / tile, (yB - yLow) / tile]);
    pushTri(C0, B1, C1, [0, 0], [d / tile, (yB - yLow) / tile], [0, (yC - yLow) / tile]);
  }
  if (yA > yLow + 0.001 || yD > yLow + 0.001) {
    pushTri(A0, D0, D1, [0, 0], [d / tile, 0], [d / tile, (yD - yLow) / tile]);
    pushTri(A0, D1, A1, [0, 0], [d / tile, (yD - yLow) / tile], [0, (yA - yLow) / tile]);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  return geom;
}

export class Valorant3DEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer | null;
  private readonly rendererMode: 'webgl-hw' | 'webgl-sw' | 'fallback';
  private readonly lowQuality: boolean;

  private readonly worldScene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly textures: ValTextureBundle | null;
  private readonly viewmodel: ValorantViewmodelRig | null;
  private readonly vfx: ValorantVfxManager | null;

  private readonly buyBarrierMeshes: THREE.Mesh[] = [];
  private readonly seal1v1Meshes: THREE.Mesh[] = [];
  private readonly floatingIslands: FloatingIslandHandle[] = [];
  private readonly participantRigs = new Map<string, SmoothedParticipant>();

  // Dedicated Single-Context Live 3D Agent Select Stage
  private readonly showcaseScene: THREE.Scene;
  private readonly showcaseCamera: THREE.PerspectiveCamera;
  private readonly showcaseStageGroup = new THREE.Group();
  private showcaseRimLight: THREE.DirectionalLight | null = null;
  private showcaseAccentRingMat: THREE.MeshBasicMaterial | null = null;
  private showcaseOuterRing: THREE.Mesh | null = null;
  private readonly showcaseMotes: ShowcaseMote[] = [];
  private showcaseRig: ValAgentRigHandle | null = null;
  private showcaseAgentId: ValAgentId | null = null;

  private readonly staticGeometries: THREE.BufferGeometry[] = [];
  private readonly staticMaterials: THREE.Material[] = [];

  private latestSnapshot: ValMatchSnapshot | null = null;
  private viewerId = '';
  private localOverride: ValLocalCameraOverride | null = null;

  private targetAdsZoom = 1;
  private currentAdsZoom = 1;
  private equippedAbility: ValAbilitySlot | null = null;
  private elapsedSec = 0;
  private contextLost = false;
  private disposed = false;

  // Mouse sway tracking (supports explicit feedMouseDelta AND graceful fallback from camera rotation)
  private externalMouseFed = false;
  private lastCamYaw = 0;
  private lastCamPitch = 0;
  private hasLastCamRot = false;

  // Omen [C] Shrouded Step arrival fade & cast flourish dedupe
  private wasViewerOmenTp = false;
  private omenTpArrivalFade = 0;
  private lastExplicitCastMs = 0;

  private readonly handleContextLost = (ev: Event): void => {
    ev.preventDefault();
    this.contextLost = true;
  };
  private readonly handleContextRestored = (): void => {
    this.contextLost = false;
  };

  constructor(canvas: HTMLCanvasElement, options: Valorant3DEngineOptions = {}) {
    this.canvas = canvas;
    this.worldScene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(BASE_FOV, 16 / 9, 0.08, 320);
    this.camera.rotation.order = 'YXZ';

    this.showcaseScene = new THREE.Scene();
    this.showcaseCamera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 60);

    const detectedSoftware = options.preferLowQuality ? true : detectSoftwareWebGL();
    this.lowQuality = detectedSoftware;

    let renderer: THREE.WebGLRenderer | null = null;
    let mode: 'webgl-hw' | 'webgl-sw' | 'fallback' = detectedSoftware ? 'webgl-sw' : 'webgl-hw';

    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: !detectedSoftware,
        alpha: false,
        powerPreference: detectedSoftware ? 'low-power' : 'high-performance',
        stencil: false,
      });

      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      renderer.setPixelRatio(detectedSoftware ? 1 : Math.min(dpr, 1.75));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.autoClear = false;
      // Rich stylized Riot ACESFilmic tone mapping on both HW and SW WebGL
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;

      if (!detectedSoftware) {
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      } else {
        renderer.shadowMap.enabled = false;
      }

      const gl = renderer.getContext();
      const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
      const liveRenderer = String(
        (debugExt ? gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) : '') ||
          gl.getParameter(gl.RENDERER) ||
          '',
      );
      if (SOFTWARE_WEBGL_RE.test(liveRenderer)) {
        mode = 'webgl-sw';
        renderer.shadowMap.enabled = false;
        renderer.setPixelRatio(1);
      }
    } catch {
      renderer = null;
      mode = 'fallback';
    }

    this.renderer = renderer;
    this.rendererMode = mode;

    this.canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    if (!renderer) {
      this.textures = null;
      this.viewmodel = null;
      this.vfx = null;
      return;
    }

    const anisotropy = mode === 'webgl-hw' ? Math.min(4, renderer.capabilities.getMaxAnisotropy()) : 1;
    this.textures = createValorantTextures(anisotropy);
    this.viewmodel = new ValorantViewmodelRig();
    this.vfx = new ValorantVfxManager(this.textures, this.lowQuality);

    this.setupAtmosphereAndLighting();
    this.buildAscentMapGeometry();
    this.buildAscentArchitecturalDetails();
    this.buildAscentOutsideVista();
    this.worldScene.add(this.vfx.group);

    this.buildShowcaseStage();

    const rect = canvas.getBoundingClientRect();
    const initW = Math.max(1, Math.round(rect.width || canvas.width || 960));
    const initH = Math.max(1, Math.round(rect.height || canvas.height || 540));
    this.resize(initW, initH);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.staticGeometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.staticMaterials.push(m);
    return m;
  }

  private setupAtmosphereAndLighting(): void {
    if (!this.textures) return;

    // Warm crisp Mediterranean aerial horizon haze
    this.worldScene.fog = new THREE.FogExp2(0xd6e4f2, 0.0055);

    // Radiant Golden-Hour Ascent Sky Dome (1024x512)
    const skyGeo = this.trackGeo(new THREE.SphereGeometry(220, this.lowQuality ? 22 : 36, 18));
    const skyMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.textures.skyDome,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      }),
    );
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    skyMesh.position.set(ASCENT_WIDTH * 0.5, 4, ASCENT_DEPTH * 0.5);
    this.worldScene.add(skyMesh);

    // Vibrant Sky-to-Warm-Limestone Hemisphere Bounce
    const hemi = new THREE.HemisphereLight(0x8ec5ff, 0xc4a47c, 0.92);
    hemi.position.set(ASCENT_WIDTH * 0.5, 42, ASCENT_DEPTH * 0.5);
    this.worldScene.add(hemi);

    // Crisp Golden-Hour Mediterranean Sun Light
    const sun = new THREE.DirectionalLight(0xfff1d6, 1.65);
    sun.position.set(-16, 36, 18);
    sun.target.position.set(ASCENT_WIDTH * 0.5, 0, ASCENT_DEPTH * 0.5);
    if (!this.lowQuality) {
      sun.castShadow = true;
      sun.shadow.mapSize.width = 1024;
      sun.shadow.mapSize.height = 1024;
      sun.shadow.camera.near = 4;
      sun.shadow.camera.far = 115;
      sun.shadow.camera.left = -38;
      sun.shadow.camera.right = 38;
      sun.shadow.camera.top = 36;
      sun.shadow.camera.bottom = -36;
      sun.shadow.bias = -0.0005;
    }
    this.worldScene.add(sun);
    this.worldScene.add(sun.target);

    // Cool Adriatic Sky Rim Fill so shadowed walls glow with rich blue-violet Mediterranean depth
    const rimFill = new THREE.DirectionalLight(0x7cb8ff, 0.44);
    rimFill.position.set(66, 20, 54);
    this.worldScene.add(rimFill);
  }

  private buildAscentMapGeometry(): void {
    if (!this.textures) return;

    // 1. Sunlit Ascent Piazza Travertine Flagstone Floor
    this.textures.floor.repeat.set(10, 8.5);
    const floorMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.floor,
        roughness: 0.86,
        metalness: 0.04,
      }),
    );
    const floorGeo = this.trackGeo(new THREE.PlaneGeometry(ASCENT_WIDTH, ASCENT_DEPTH));
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(ASCENT_WIDTH * 0.5, 0, ASCENT_DEPTH * 0.5);
    floorMesh.receiveShadow = !this.lowQuality;
    this.worldScene.add(floorMesh);

    // 2. Shared Box Materials keyed by ValBoxMaterial
    const boxMaterials: Record<ValBoxMaterial, THREE.MeshStandardMaterial> = {
      sandstone: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.materials.sandstone,
          roughness: 0.84,
          metalness: 0.03,
        }),
      ),
      slate: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.materials.slate,
          roughness: 0.78,
          metalness: 0.08,
        }),
      ),
      radianite: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.materials.radianite,
          emissive: 0x064e3b,
          emissiveIntensity: 0.42,
          roughness: 0.4,
          metalness: 0.58,
        }),
      ),
      wood: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.materials.wood,
          roughness: 0.84,
          metalness: 0.05,
        }),
      ),
      brick: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.materials.brick,
          roughness: 0.86,
          metalness: 0.04,
        }),
      ),
      metal: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.materials.metal,
          emissive: 0x082f49,
          emissiveIntensity: 0.3,
          roughness: 0.36,
          metalness: 0.72,
        }),
      ),
      arch: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.materials.arch,
          roughness: 0.78,
          metalness: 0.05,
        }),
      ),
      trim: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.materials.trim,
          roughness: 0.74,
          metalness: 0.06,
        }),
      ),
      roof: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.materials.roof,
          roughness: 0.8,
          metalness: 0.04,
        }),
      ),
      glass: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.materials.glass,
          roughness: 0.16,
          metalness: 0.28,
          transparent: true,
          opacity: 0.78,
        }),
      ),
    };

    // Clean Translucent Vertical Energy Curtain Materials for Buy Barriers & 1v1 Seals
    const buyBarrierAtkMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.textures.buyBarrier,
        color: 0x67e8f9,
        transparent: true,
        opacity: 0.56,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const buyBarrierDefMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.textures.buyBarrier,
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.56,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const seal1v1Mat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.textures.buyBarrier,
        color: 0xff4655,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );

    // 3. Instantiate Every Collision-Matched Box from ASCENT_MAP_BOXES
    for (const box of ASCENT_MAP_BOXES) {
      this.addMapBox(box, boxMaterials, buyBarrierAtkMat, buyBarrierDefMat, seal1v1Mat);
    }

    // 4. Exact Solid Wedge Geometry for ASCENT_MAP_RAMPS
    for (const ramp of ASCENT_MAP_RAMPS) {
      const rampGeo = this.trackGeo(createRampGeometry(ramp));
      const rampMesh = new THREE.Mesh(rampGeo, boxMaterials[ramp.material]);
      rampMesh.castShadow = !this.lowQuality;
      rampMesh.receiveShadow = !this.lowQuality;
      this.worldScene.add(rampMesh);
    }

    // 5. Site A & Site B Tactical Painted Floor Decals
    for (const site of ASCENT_SITES) {
      const sw = site.x2 - site.x1;
      const sd = site.z2 - site.z1;
      const decalTex = site.id === 'A' ? this.textures.siteDecalA : this.textures.siteDecalB;
      const decalMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          map: decalTex,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      );
      const decalGeo = this.trackGeo(new THREE.PlaneGeometry(sw, sd));
      const decal = new THREE.Mesh(decalGeo, decalMat);
      decal.rotation.x = -Math.PI / 2;
      decal.position.set((site.x1 + site.x2) * 0.5, site.y + 0.022, (site.z1 + site.z2) * 0.5);
      this.worldScene.add(decal);
    }
  }

  private addMapBox(
    box: ValMapBox,
    boxMaterials: Record<ValBoxMaterial, THREE.MeshStandardMaterial>,
    buyAtkMat: THREE.MeshBasicMaterial,
    buyDefMat: THREE.MeshBasicMaterial,
    seal1v1Mat: THREE.MeshBasicMaterial,
  ): void {
    const w = Math.max(0.05, box.x2 - box.x1);
    const h = Math.max(0.05, box.y2 - box.y1);
    const d = Math.max(0.05, box.z2 - box.z1);
    const cx = (box.x1 + box.x2) * 0.5;
    const cy = (box.y1 + box.y2) * 0.5;
    const cz = (box.z1 + box.z2) * 0.5;

    if (box.buyBarrier) {
      const geo = this.trackGeo(createTiledBoxGeometry(w, h, d, 'glass'));
      const mesh = new THREE.Mesh(geo, box.buyBarrier === 'attack' ? buyAtkMat : buyDefMat);
      mesh.position.set(cx, cy, cz);
      mesh.visible = false;
      this.worldScene.add(mesh);
      this.buyBarrierMeshes.push(mesh);
      return;
    }

    if (box.modeScope === '1v1_seal') {
      const geo = this.trackGeo(createTiledBoxGeometry(w, h, d, 'glass'));
      const mesh = new THREE.Mesh(geo, seal1v1Mat);
      mesh.position.set(cx, cy, cz);
      mesh.visible = false;
      this.worldScene.add(mesh);
      this.seal1v1Meshes.push(mesh);
      return;
    }

    const geo = this.trackGeo(createTiledBoxGeometry(w, h, d, box.material));
    const mesh = new THREE.Mesh(geo, boxMaterials[box.material]);
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = !this.lowQuality;
    mesh.receiveShadow = !this.lowQuality;
    this.worldScene.add(mesh);
  }

  /**
   * Purely visual non-colliding architectural richness pass on Ascent:
   * Overhanging terracotta Venetian roof eaves, recessed arched windows with sky-blue
   * shutters (#4f83a8) & stone sills, wrought-iron Juliet balconies, carved stone arch
   * keystones, overhead Venetian festival pennant cables, warm wall lanterns,
   * terracotta olive/cypress planters, and clean A / B / MID architectural signage!
   */
  private buildAscentArchitecturalDetails(): void {
    if (!this.textures) return;

    const archDetailsGroup = new THREE.Group();
    archDetailsGroup.name = 'ascent_arch_details';

    // Shared stylized architectural materials
    const roofTileMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.materials.roof,
        color: 0xe6926c,
        roughness: 0.78,
        metalness: 0.04,
      }),
    );
    const stoneTrimMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe8ddc8, roughness: 0.78, metalness: 0.04 }),
    );
    const shutterBlueMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x4f83a8, roughness: 0.7, metalness: 0.06 }),
    );
    const windowGlassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x203850,
        emissive: 0x102235,
        emissiveIntensity: 0.32,
        roughness: 0.16,
        metalness: 0.45,
      }),
    );
    const timberMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.86, metalness: 0.05 }),
    );
    const ironMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e2630, roughness: 0.48, metalness: 0.72 }),
    );
    const cableMat = this.trackMat(new THREE.LineBasicMaterial({ color: 0x24303e }));
    const lanternGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff3c4,
        emissive: 0xfbbf24,
        emissiveIntensity: 1.85,
        roughness: 0.18,
      }),
    );
    const terracottaPotMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xc26c48, roughness: 0.82, metalness: 0.04 }),
    );
    const oliveLeafMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x4a7346, roughness: 0.85, metalness: 0.02 }),
    );
    const oliveLeafBrightMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x628c56, roughness: 0.85, metalness: 0.02 }),
    );

    const pennantMats = [
      this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xd9534f, roughness: 0.72, side: THREE.DoubleSide }),
      ),
      this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xf0be52, roughness: 0.72, side: THREE.DoubleSide }),
      ),
      this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x4f83a8, roughness: 0.72, side: THREE.DoubleSide }),
      ),
      this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xf4ebd9, roughness: 0.72, side: THREE.DoubleSide }),
      ),
    ];

    const addBox = (
      parent: THREE.Object3D,
      w: number,
      h: number,
      d: number,
      pos: [number, number, number],
      mat: THREE.Material,
      rot: [number, number, number] = [0, 0, 0],
    ) => {
      const m = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
      m.position.set(pos[0], pos[1], pos[2]);
      m.rotation.set(rot[0], rot[1], rot[2]);
      parent.add(m);
      return m;
    };

    // 1. Overhanging Terracotta-Tiled Venetian Roof Eaves crowning perimeter walls & A Heaven!
    const addRoofEave = (len: number, x: number, y: number, z: number, rotY: number, overhang = 1.05) => {
      const eave = new THREE.Group();
      eave.position.set(x, y, z);
      eave.rotation.y = rotY;
      // Sloped terracotta tiled eave overhanging gracefully toward courtyard (+Z in local space)
      addBox(eave, len, 0.16, overhang, [0, 0.16, overhang * 0.34], roofTileMat, [0.34, 0, 0]);
      // Stone ridge coping bar
      addBox(eave, len, 0.18, 0.28, [0, 0.34, -0.05], stoneTrimMat);
      // Warm timber rafter tails tucked underneath eave
      const step = 3.2;
      const count = Math.max(2, Math.floor(len / step));
      for (let i = 0; i <= count; i++) {
        const rx = -len * 0.48 + (i / count) * (len * 0.96);
        addBox(eave, 0.14, 0.14, overhang * 0.85, [rx, -0.02, overhang * 0.25], timberMat);
      }
      archDetailsGroup.add(eave);
    };

    // Perimeter inner overhanging eaves
    addRoofEave(46, 24, 6.48, 1.0, 0, 1.15);
    addRoofEave(46, 24, 6.48, 39.0, Math.PI, 1.15);
    addRoofEave(38, 1.0, 6.48, 20, Math.PI / 2, 1.15);
    addRoofEave(38, 47.0, 6.48, 20, -Math.PI / 2, 1.15);

    // Pitched Venetian terracotta overhang crowning A Heaven!
    addRoofEave(9.4, 8.5, 6.18, 10.45, 0, 1.1);
    addBox(archDetailsGroup, 9.5, 0.28, 3.9, [8.5, 6.32, 8.75], roofTileMat);

    // Terracotta coping ridges crowning interior dividing courtyard walls
    addBox(archDetailsGroup, 1.56, 0.22, 16.2, [18.15, 6.6, 16.5], roofTileMat);
    addBox(archDetailsGroup, 1.56, 0.22, 16.2, [29.85, 6.6, 16.5], roofTileMat);
    addBox(archDetailsGroup, 16.7, 0.22, 1.66, [9.25, 6.6, 22.5], roofTileMat);
    addBox(archDetailsGroup, 16.7, 0.22, 1.66, [38.75, 6.6, 22.5], roofTileMat);

    // 2. Recessed Arched Venetian Windows with Sky-Blue Wooden Shutters (#4f83a8) & Stone Sills
    const windowGlassGeo = this.trackGeo(new THREE.BoxGeometry(1.18, 1.48, 0.08));
    const windowArchTopGeo = this.trackGeo(
      new THREE.CylinderGeometry(0.59, 0.59, 0.09, 12, 1, false, 0, Math.PI),
    );
    const shutterGeo = this.trackGeo(new THREE.BoxGeometry(0.56, 1.52, 0.07));
    const sillGeo = this.trackGeo(new THREE.BoxGeometry(1.58, 0.16, 0.34));
    const lintelGeo = this.trackGeo(new THREE.BoxGeometry(1.48, 0.14, 0.22));
    const mullionVGeo = this.trackGeo(new THREE.BoxGeometry(0.06, 1.48, 0.11));
    const mullionHGeo = this.trackGeo(new THREE.BoxGeometry(1.18, 0.06, 0.11));
    const balconyBarGeo = this.trackGeo(new THREE.BoxGeometry(0.04, 0.62, 0.04));

    const addVenetianWindow = (x: number, y: number, z: number, rotY: number, withBalcony = false) => {
      const wg = new THREE.Group();
      wg.position.set(x, y, z);
      wg.rotation.y = rotY;

      // Dark glass pane + semicircular Venetian arch fanlight
      const pane = new THREE.Mesh(windowGlassGeo, windowGlassMat);
      pane.position.set(0, 0, 0.03);
      wg.add(pane);

      const archTop = new THREE.Mesh(windowArchTopGeo, windowGlassMat);
      archTop.rotation.set(Math.PI / 2, 0, Math.PI / 2);
      archTop.position.set(0, 0.74, 0.03);
      wg.add(archTop);

      // Crisp cream window cross-mullions
      const mv = new THREE.Mesh(mullionVGeo, stoneTrimMat);
      mv.position.set(0, 0, 0.05);
      wg.add(mv);
      const mh = new THREE.Mesh(mullionHGeo, stoneTrimMat);
      mh.position.set(0, 0.15, 0.05);
      wg.add(mh);

      // Warm carved limestone sill & header lintel
      const sill = new THREE.Mesh(sillGeo, stoneTrimMat);
      sill.position.set(0, -0.82, 0.14);
      wg.add(sill);

      const lintel = new THREE.Mesh(lintelGeo, stoneTrimMat);
      lintel.position.set(0, 1.34, 0.1);
      wg.add(lintel);

      // Pair of open sky-blue Venetian wooden shutters (#4f83a8) angled invitingly!
      const leftShutter = new THREE.Mesh(shutterGeo, shutterBlueMat);
      leftShutter.position.set(-0.88, 0, 0.11);
      leftShutter.rotation.y = 0.24;
      wg.add(leftShutter);

      const rightShutter = new THREE.Mesh(shutterGeo, shutterBlueMat);
      rightShutter.position.set(0.88, 0, 0.11);
      rightShutter.rotation.y = -0.24;
      wg.add(rightShutter);

      // Optional wrought-iron Juliet mini balcony
      if (withBalcony) {
        addBox(wg, 1.72, 0.08, 0.52, [0, -0.88, 0.28], stoneTrimMat);
        addBox(wg, 1.72, 0.06, 0.06, [0, -0.26, 0.52], ironMat);
        addBox(wg, 0.06, 0.06, 0.52, [-0.84, -0.26, 0.28], ironMat);
        addBox(wg, 0.06, 0.06, 0.52, [0.84, -0.26, 0.28], ironMat);
        for (let b = -3; b <= 3; b++) {
          const bar = new THREE.Mesh(balconyBarGeo, ironMat);
          bar.position.set(b * 0.26, -0.56, 0.52);
          wg.add(bar);
        }
      }

      archDetailsGroup.add(wg);
    };

    // Curated high-elevation Venetian windows framing every Ascent courtyard & lane
    addVenetianWindow(10.5, 4.45, 1.02, 0, false);
    addVenetianWindow(24.0, 4.45, 1.02, 0, true);
    addVenetianWindow(38.0, 4.45, 1.02, 0, false);

    addVenetianWindow(12.0, 4.45, 38.98, Math.PI, false);
    addVenetianWindow(24.0, 4.45, 38.98, Math.PI, true);
    addVenetianWindow(36.0, 4.45, 38.98, Math.PI, false);

    addVenetianWindow(1.02, 4.45, 14.0, Math.PI / 2, true);
    addVenetianWindow(1.02, 4.45, 19.6, Math.PI / 2, false);
    addVenetianWindow(1.02, 4.45, 33.8, Math.PI / 2, false);

    addVenetianWindow(46.98, 4.45, 13.8, -Math.PI / 2, true);
    addVenetianWindow(46.98, 4.45, 19.4, -Math.PI / 2, false);
    addVenetianWindow(46.98, 4.45, 33.8, -Math.PI / 2, false);

    // Mid Courtyard & Site A/B inner facing upper windows
    addVenetianWindow(18.82, 4.5, 20.0, Math.PI / 2, true);
    addVenetianWindow(29.18, 4.5, 20.0, -Math.PI / 2, true);
    addVenetianWindow(13.5, 4.5, 21.78, Math.PI, false);
    addVenetianWindow(34.5, 4.5, 21.78, Math.PI, false);

    // 3. Carved Stone Archway Keystones, Molding Cornices & Mid Pillar Capitals
    const addArchKeystoneTrim = (
      x: number,
      y: number,
      z: number,
      span: number,
      depth: number,
      rotY: number,
    ) => {
      const ag = new THREE.Group();
      ag.position.set(x, y, z);
      ag.rotation.y = rotY;
      // Molded lower soffit trim & protruding carved central stone keystone
      addBox(ag, span + 0.3, 0.24, depth + 0.26, [0, 0.12, 0], stoneTrimMat);
      addBox(ag, 0.62, 0.72, depth + 0.36, [0, 0.38, 0], stoneTrimMat);
      // Flanking carved arch shoulder brackets
      addBox(ag, 0.36, 0.44, depth + 0.28, [-span * 0.47, -0.14, 0], stoneTrimMat);
      addBox(ag, 0.36, 0.44, depth + 0.28, [span * 0.47, -0.14, 0], stoneTrimMat);
      archDetailsGroup.add(ag);
    };

    // A Main, B Main, A Tree, Mid Market, and Grand Mid Arch
    addArchKeystoneTrim(7.0, 3.6, 22.5, 5.0, 1.4, 0);
    addArchKeystoneTrim(40.7, 3.6, 22.5, 5.0, 1.4, 0);
    addArchKeystoneTrim(18.15, 3.5, 14.35, 4.3, 1.3, Math.PI / 2);
    addArchKeystoneTrim(29.85, 3.6, 13.2, 4.0, 1.3, Math.PI / 2);
    addArchKeystoneTrim(24.0, 4.2, 23.5, 8.4, 1.4, 0);

    // Molded column plinths & capitals on Mid Arch West & East pillars
    for (const px of [20.5, 27.5]) {
      addBox(archDetailsGroup, 1.66, 0.28, 1.66, [px, 0.14, 23.5], stoneTrimMat);
      addBox(archDetailsGroup, 1.68, 0.26, 1.68, [px, 4.08, 23.5], stoneTrimMat);
    }

    // 4. Hanging Overhead Venetian Festival Pennant Cables across Mid Courtyard, Site A & Site B!
    const pennantTriGeo = this.trackGeo(new THREE.ConeGeometry(0.24, 0.46, 3));
    const addPennantCable = (
      x1: number,
      y1: number,
      z1: number,
      x2: number,
      y2: number,
      z2: number,
      sag: number,
      flagCount: number,
    ) => {
      const start = new THREE.Vector3(x1, y1, z1);
      const end = new THREE.Vector3(x2, y2, z2);
      const pts: THREE.Vector3[] = [];
      const segs = 12;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const p = new THREE.Vector3().lerpVectors(start, end, t);
        p.y -= Math.sin(t * Math.PI) * sag;
        pts.push(p);
      }
      const lineGeo = this.trackGeo(new THREE.BufferGeometry().setFromPoints(pts));
      const line = new THREE.Line(lineGeo, cableMat);
      archDetailsGroup.add(line);

      const dirAngle = Math.atan2(-(z2 - z1), x2 - x1);
      for (let i = 1; i <= flagCount; i++) {
        const t = i / (flagCount + 1);
        const p = new THREE.Vector3().lerpVectors(start, end, t);
        p.y -= Math.sin(t * Math.PI) * sag + 0.22;
        const flagMat = pennantMats[i % pennantMats.length] ?? pennantMats[0];
        if (!flagMat) continue;
        const flag = new THREE.Mesh(pennantTriGeo, flagMat);
        flag.position.copy(p);
        flag.rotation.set(Math.PI, dirAngle, 0);
        flag.scale.set(1.0, 1.0, 0.08);
        archDetailsGroup.add(flag);
      }
    };

    addPennantCable(18.8, 5.75, 16.5, 29.2, 5.75, 16.5, 0.72, 11);
    addPennantCable(18.8, 5.85, 21.0, 29.2, 5.85, 21.0, 0.68, 11);
    addPennantCable(1.0, 5.85, 15.2, 17.5, 5.85, 15.2, 0.95, 14);
    addPennantCable(30.5, 5.85, 16.6, 47.0, 5.85, 16.6, 0.95, 14);

    // 5. Warm Wrought-Iron Venetian Wall Lanterns beside major archways
    const lanternGlassGeo = this.trackGeo(new THREE.OctahedronGeometry(0.16, 0));
    const lanternCapGeo = this.trackGeo(new THREE.ConeGeometry(0.22, 0.16, 6));
    const addWallLantern = (x: number, y: number, z: number, nx: number, nz: number) => {
      const lg = new THREE.Group();
      lg.position.set(x, y, z);
      // Bracket arm sticking outward from wall along normal (nx, nz)
      addBox(lg, 0.08, 0.32, 0.08, [0, 0, 0], ironMat);
      addBox(
        lg,
        Math.abs(nx) > 0.5 ? 0.36 : 0.06,
        0.06,
        Math.abs(nz) > 0.5 ? 0.36 : 0.06,
        [nx * 0.18, 0.1, nz * 0.18],
        ironMat,
      );
      const glow = new THREE.Mesh(lanternGlassGeo, lanternGlowMat);
      glow.position.set(nx * 0.3, -0.04, nz * 0.3);
      glow.scale.set(0.85, 1.35, 0.85);
      lg.add(glow);
      const cap = new THREE.Mesh(lanternCapGeo, ironMat);
      cap.position.set(nx * 0.3, 0.16, nz * 0.3);
      lg.add(cap);
      archDetailsGroup.add(lg);
    };

    addWallLantern(4.1, 3.1, 23.22, 0, 1);
    addWallLantern(9.9, 3.1, 23.22, 0, 1);
    addWallLantern(37.8, 3.1, 23.22, 0, 1);
    addWallLantern(43.6, 3.1, 23.22, 0, 1);
    addWallLantern(20.5, 3.15, 24.22, 0, 1);
    addWallLantern(27.5, 3.15, 24.22, 0, 1);
    addWallLantern(20.5, 3.15, 22.78, 0, -1);
    addWallLantern(27.5, 3.15, 22.78, 0, -1);
    addWallLantern(17.48, 3.1, 11.8, -1, 0);
    addWallLantern(30.52, 3.1, 15.6, 1, 0);

    // 6. Terracotta Planters with Stylized Mediterranean Cypress / Olive Foliage
    // Placed strictly in recessed decorative corners / atop high ledges (zero gameplay blocking!)
    const potGeo = this.trackGeo(new THREE.CylinderGeometry(0.42, 0.28, 0.56, 10));
    const potRimGeo = this.trackGeo(new THREE.TorusGeometry(0.42, 0.055, 6, 12));
    const bushGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.48, 0));
    const cypressMiniGeo = this.trackGeo(new THREE.ConeGeometry(0.36, 1.7, 7));

    const addTerracottaPlanter = (x: number, y: number, z: number, tallCypress: boolean) => {
      const pg = new THREE.Group();
      pg.position.set(x, y, z);

      const pot = new THREE.Mesh(potGeo, terracottaPotMat);
      pot.position.y = 0.28;
      pg.add(pot);

      const rim = new THREE.Mesh(potRimGeo, terracottaPotMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.55;
      pg.add(rim);

      if (tallCypress) {
        const tree = new THREE.Mesh(cypressMiniGeo, oliveLeafMat);
        tree.position.y = 1.38;
        pg.add(tree);
      } else {
        const b1 = new THREE.Mesh(bushGeo, oliveLeafMat);
        b1.position.set(0, 0.85, 0);
        pg.add(b1);
        const b2 = new THREE.Mesh(bushGeo, oliveLeafBrightMat);
        b2.position.set(0.22, 1.05, -0.14);
        b2.scale.setScalar(0.68);
        pg.add(b2);
      }

      archDetailsGroup.add(pg);
    };

    // Recessed perimeter corners + atop A Heaven high roof corners
    addTerracottaPlanter(1.55, 0, 1.55, true);
    addTerracottaPlanter(46.45, 0, 1.55, true);
    addTerracottaPlanter(1.55, 0, 38.45, true);
    addTerracottaPlanter(46.45, 0, 38.45, true);
    addTerracottaPlanter(16.95, 0, 21.25, false);
    addTerracottaPlanter(31.05, 0, 21.25, false);
    addTerracottaPlanter(4.6, 6.46, 10.0, false);
    addTerracottaPlanter(12.4, 6.46, 10.0, false);

    // 7. Clean Architectural Callout Plaques ('A', 'B', 'MID')
    const addSignPlaque = (
      kind: 'A' | 'B' | 'MID',
      x: number,
      y: number,
      z: number,
      rotY: number,
      size = 1.55,
    ) => {
      if (!this.textures) return;
      const tex =
        kind === 'A' ? this.textures.bannerA : kind === 'B' ? this.textures.bannerB : this.textures.bannerMid;
      const mat = this.trackMat(
        new THREE.MeshStandardMaterial({
          map: tex,
          emissive: kind === 'A' ? 0x3b0a0f : kind === 'B' ? 0x3b1f05 : 0x092438,
          emissiveIntensity: 0.28,
          roughness: 0.52,
        }),
      );
      const mesh = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(size, size)), mat);
      mesh.position.set(x, y, z);
      mesh.rotation.y = rotY;
      archDetailsGroup.add(mesh);
    };

    // Site A & Site B plaques
    addSignPlaque('A', 7.0, 5.15, 23.23, 0, 1.72);
    addSignPlaque('A', 7.0, 5.15, 21.77, Math.PI, 1.55);
    addSignPlaque('A', 17.47, 5.1, 14.35, -Math.PI / 2, 1.45);
    addSignPlaque('B', 40.7, 5.15, 23.23, 0, 1.72);
    addSignPlaque('B', 40.7, 5.15, 21.77, Math.PI, 1.55);
    addSignPlaque('B', 30.53, 5.1, 13.2, Math.PI / 2, 1.45);
    // Mid Arch architectural plaques (proud of lintel trim so MID lettering never clips!)
    addSignPlaque('MID', 24.0, 4.72, 24.38, 0, 1.25);
    addSignPlaque('MID', 24.0, 4.72, 22.62, Math.PI, 1.25);

    this.worldScene.add(archDetailsGroup);
  }

  /**
   * Builds Ascent's signature sunlit outside-the-walls floating Venetian skyline:
   * Bell Tower (Campanile), shuttered terracotta villas, layered Mediterranean cypresses
   * & hovering Ascent sky islands with Radianite levitation crystals!
   */
  private buildAscentOutsideVista(): void {
    if (!this.textures) return;

    const stuccoMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf0e4cf, roughness: 0.84, metalness: 0.03 }),
    );
    const warmOchreMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xdfb48c, roughness: 0.84, metalness: 0.03 }),
    );
    const terracottaMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.materials.roof,
        color: 0xde825c,
        roughness: 0.78,
      }),
    );
    const shutterVistaMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x4f83a8, roughness: 0.75 }),
    );
    const cypressMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x2f5e3e, roughness: 0.9 }));
    const stoneCliffMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x767065, roughness: 0.92 }));
    const radianiteGlowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x2dd4bf }));
    const darkArchMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x1e2b3c, roughness: 0.72 }));

    const addBox = (
      parent: THREE.Object3D,
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      mat: THREE.Material,
    ) => {
      const m = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
      m.position.set(x, y, z);
      parent.add(m);
    };

    // 1. Iconic Ascent Venetian Bell Tower (Campanile) rising on North-West horizon
    const tower = new THREE.Group();
    tower.position.set(-14, 0, -14);
    addBox(tower, 7.2, 23, 7.2, 0, 11.5, 0, warmOchreMat);
    addBox(tower, 8.2, 1.2, 8.2, 0, 23.4, 0, stuccoMat);
    addBox(tower, 6.4, 4.8, 6.4, 0, 26.2, 0, stuccoMat);
    addBox(tower, 2.4, 3.4, 6.6, 0, 26.0, 0, darkArchMat);
    addBox(tower, 6.6, 3.4, 2.4, 0, 26.0, 0, darkArchMat);
    const clock = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.7, 1.7, 0.35, 16)), stuccoMat);
    clock.rotation.x = Math.PI / 2;
    clock.position.set(0, 19.2, 3.65);
    tower.add(clock);
    const spire = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(5.4, 8.8, 4)), terracottaMat);
    spire.position.set(0, 33.0, 0);
    spire.rotation.y = Math.PI / 4;
    tower.add(spire);
    this.worldScene.add(tower);

    // 2. Surrounding Venetian Terracotta-Roofed Palazzos with sky-blue shuttered windows
    const villas: { x: number; z: number; w: number; h: number; d: number; ochre?: boolean }[] = [
      { x: 10, z: -11, w: 14, h: 11.8, d: 9 },
      { x: 34, z: -12, w: 16, h: 13.8, d: 10, ochre: true },
      { x: 58, z: 6, w: 11, h: 12.2, d: 16 },
      { x: 58, z: 28, w: 12, h: 10.8, d: 14, ochre: true },
      { x: -11, z: 16, w: 11, h: 12.6, d: 15, ochre: true },
      { x: -12, z: 34, w: 10, h: 10.2, d: 12 },
      { x: 18, z: 51, w: 16, h: 11.2, d: 10 },
      { x: 40, z: 52, w: 14, h: 12.8, d: 10, ochre: true },
    ];
    for (const v of villas) {
      const g = new THREE.Group();
      addBox(g, v.w, v.h, v.d, v.x, v.h * 0.5 - 1, v.z, v.ochre ? warmOchreMat : stuccoMat);
      // Decorative stone stringcourse + sky-blue shutter accents
      addBox(g, v.w + 0.35, 0.35, v.d + 0.35, v.x, v.h - 1.3, v.z, stuccoMat);
      addBox(g, 1.5, 1.8, v.d + 0.25, v.x - v.w * 0.22, v.h - 3.6, v.z, shutterVistaMat);
      addBox(g, 1.5, 1.8, v.d + 0.25, v.x + v.w * 0.22, v.h - 3.6, v.z, shutterVistaMat);
      const roof = new THREE.Mesh(
        this.trackGeo(new THREE.ConeGeometry(Math.max(v.w, v.d) * 0.72, 3.8, 4)),
        terracottaMat,
      );
      roof.position.set(v.x, v.h + 0.9, v.z);
      roof.rotation.y = Math.PI / 4;
      g.add(roof);
      this.worldScene.add(g);
    }

    // 3. Mediterranean Cypress Trees framing the skyline
    const cypressCoords: [number, number, number][] = [
      [-5.5, 0, -4.5],
      [21.0, 0, -6.5],
      [44.0, 0, -5.0],
      [53.0, 0, 17.5],
      [-5.5, 0, 27.0],
      [6.0, 0, 45.5],
      [30.0, 0, 46.0],
    ];
    const cypressConeGeo = this.trackGeo(new THREE.ConeGeometry(1.5, 9.8, 8));
    for (const [cx, cy, cz] of cypressCoords) {
      const tree = new THREE.Mesh(cypressConeGeo, cypressMat);
      tree.position.set(cx, cy + 5.3, cz);
      this.worldScene.add(tree);
    }

    // 4. Floating Ascent Sky Islands hovering gently with glowing Radianite crystals
    const islandSpecs: { x: number; y: number; z: number; scale: number; phase: number }[] = [
      { x: 24, y: 22, z: -42, scale: 1.35, phase: 0.0 },
      { x: 84, y: 18, z: 12, scale: 1.1, phase: 2.1 },
      { x: -38, y: 24, z: 24, scale: 1.0, phase: 4.2 },
    ];
    for (const isl of islandSpecs) {
      const g = new THREE.Group();
      const top = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(8.5, 7.2, 2.2, 8)), stuccoMat);
      top.position.y = 1.1;
      g.add(top);

      const cliff = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(7.2, 10.5, 7)), stoneCliffMat);
      cliff.rotation.x = Math.PI;
      cliff.position.y = -5.2;
      g.add(cliff);

      const crystal = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(2.0, 0)), radianiteGlowMat);
      crystal.position.y = -11.2;
      g.add(crystal);

      addBox(g, 5.2, 4.2, 4.6, 0, 4.2, 0, warmOchreMat);
      const miniRoof = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(4.2, 2.5, 4)), terracottaMat);
      miniRoof.position.y = 7.4;
      miniRoof.rotation.y = Math.PI / 4;
      g.add(miniRoof);

      g.position.set(isl.x, isl.y, isl.z);
      g.scale.setScalar(isl.scale);
      this.worldScene.add(g);
      this.floatingIslands.push({ group: g, baseY: isl.y, phase: isl.phase });
    }
  }

  /**
   * Builds the dramatic single-context VALORANT Agent Select 3D Stage:
   * Illuminated obsidian-teal circular pedestal, dramatic 3-point key + Agent-colored
   * rim lighting, sleek VALORANT backdrop monoliths & floating Radianite dust motes!
   */
  private buildShowcaseStage(): void {
    this.showcaseScene.background = new THREE.Color(0x0c1420);
    this.showcaseScene.fog = new THREE.FogExp2(0x0c1420, 0.048);

    // 3-point heroic Agent Select studio lighting
    const hemi = new THREE.HemisphereLight(0x8ec5ff, 0x1c2536, 0.88);
    this.showcaseScene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e2, 1.75);
    keyLight.position.set(2.8, 4.5, 4.2);
    this.showcaseScene.add(keyLight);

    this.showcaseRimLight = new THREE.DirectionalLight(0x38bdf8, 1.55);
    this.showcaseRimLight.position.set(-3.4, 2.8, -3.2);
    this.showcaseScene.add(this.showcaseRimLight);

    // Sleek matte obsidian studio floor
    const floorMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x111a27, roughness: 0.42, metalness: 0.45 }),
    );
    const stageFloor = new THREE.Mesh(this.trackGeo(new THREE.CircleGeometry(14, 36)), floorMat);
    stageFloor.rotation.x = -Math.PI / 2;
    this.showcaseScene.add(stageFloor);

    // Sleek illuminated circular VALORANT pedestal
    const plinthDarkMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x172232, roughness: 0.3, metalness: 0.78 }),
    );
    const plinthTrimMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x33475e, roughness: 0.25, metalness: 0.85 }),
    );
    this.showcaseAccentRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.9,
      }),
    );

    const lowerBase = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(1.18, 1.38, 0.14, 32)),
      plinthDarkMat,
    );
    lowerBase.position.y = 0.07;
    this.showcaseStageGroup.add(lowerBase);

    const upperBase = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.96, 1.06, 0.1, 32)),
      plinthTrimMat,
    );
    upperBase.position.y = 0.19;
    this.showcaseStageGroup.add(upperBase);

    const innerRing = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.98, 0.024, 8, 36)),
      this.showcaseAccentRingMat,
    );
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.y = 0.245;
    this.showcaseStageGroup.add(innerRing);

    this.showcaseOuterRing = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(1.36, 1.44, 36)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    this.showcaseOuterRing.rotation.x = -Math.PI / 2;
    this.showcaseOuterRing.position.y = 0.015;
    this.showcaseStageGroup.add(this.showcaseOuterRing);

    // Sleek angled VALORANT architectural backdrop monolith pillars behind pedestal
    const monoMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x162231, roughness: 0.52, metalness: 0.55 }),
    );
    const pillarPositions: [number, number, number, number][] = [
      [-3.4, 3.0, -4.6, 0.28],
      [-1.5, 3.4, -5.2, 0.12],
      [1.5, 3.4, -5.2, -0.12],
      [3.4, 3.0, -4.6, -0.28],
    ];
    for (const [px, py, pz, ry] of pillarPositions) {
      const p = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.15, 6.2, 0.28)), monoMat);
      p.position.set(px, py, pz);
      p.rotation.y = ry;
      this.showcaseStageGroup.add(p);

      const trim = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.06, 5.4, 0.31)),
        this.showcaseAccentRingMat,
      );
      trim.position.set(px, py, pz);
      trim.rotation.y = ry;
      this.showcaseStageGroup.add(trim);
    }

    // Floating atmospheric Radianite dust motes orbiting gently around Agent
    const moteGeo = this.trackGeo(new THREE.OctahedronGeometry(0.022, 0));
    const moteCount = this.lowQuality ? 14 : 24;
    for (let i = 0; i < moteCount; i++) {
      const mote = new THREE.Mesh(moteGeo, this.showcaseAccentRingMat);
      const angle = (i / moteCount) * Math.PI * 2;
      const radius = 0.85 + (i % 5) * 0.28;
      const baseY = 0.35 + ((i * 0.37) % 1.9);
      mote.position.set(Math.cos(angle) * radius, baseY, Math.sin(angle) * radius);
      this.showcaseStageGroup.add(mote);
      this.showcaseMotes.push({
        mesh: mote,
        angle,
        radius,
        baseY,
        speed: 0.35 + (i % 4) * 0.14,
      });
    }

    this.showcaseScene.add(this.showcaseStageGroup);
  }

  setShowcaseAgent(agentId: ValAgentId | null): void {
    if (this.showcaseAgentId === agentId) return;
    this.showcaseAgentId = agentId;

    if (this.showcaseRig) {
      this.showcaseStageGroup.remove(this.showcaseRig.group);
      this.showcaseRig.dispose();
      this.showcaseRig = null;
    }

    if (agentId) {
      const accentHex = VAL_AGENTS[agentId].palette.accent;
      this.showcaseRimLight?.color.set(accentHex);
      this.showcaseAccentRingMat?.color.set(accentHex);
      if (this.showcaseOuterRing && this.showcaseOuterRing.material instanceof THREE.MeshBasicMaterial) {
        this.showcaseOuterRing.material.color.set(accentHex);
      }

      this.showcaseRig = createAgentRig(agentId, false, { showcase: true });
      this.showcaseRig.group.position.set(0, 0.24, 0);
      this.showcaseStageGroup.add(this.showcaseRig.group);
    }
  }

  /**
   * Feeds pointer mouse delta into the first-person viewmodel for silky VALORANT look-sway!
   */
  feedMouseDelta(dx: number, dy: number): void {
    this.externalMouseFed = true;
    this.viewmodel?.feedMouseDelta(dx, dy);
  }

  syncSnapshot(
    snapshot: ValMatchSnapshot,
    viewerId: string,
    localOverride: ValLocalCameraOverride | null = null,
  ): void {
    this.latestSnapshot = snapshot;
    this.viewerId = viewerId;
    this.localOverride = localOverride;

    const showBuyBarriers = snapshot.phase === 'buy' && snapshot.mode !== 'range';
    for (const mesh of this.buyBarrierMeshes) {
      mesh.visible = showBuyBarriers;
    }
    const show1v1Seals = snapshot.mode === 'duel_1v1';
    for (const mesh of this.seal1v1Meshes) {
      mesh.visible = show1v1Seals;
    }

    const freshEvents = this.vfx ? this.vfx.syncSnapshot(snapshot, viewerId) : [];
    const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
    for (const ev of freshEvents) {
      if (ev.kind === 'shot' && ev.actorId && ev.actorId !== viewerId) {
        this.participantRigs.get(ev.actorId)?.rig.triggerMuzzleFlash();
      }
      if ((ev.kind === 'hit' || ev.kind === 'kill') && ev.victimId) {
        this.participantRigs.get(ev.victimId)?.rig.triggerHitFlash();
      }
      if (ev.actorId === viewerId) {
        if (ev.kind === 'omen_tp_arrive') {
          this.omenTpArrivalFade = Math.max(this.omenTpArrivalFade, 0.92);
        }
        const isCastEv =
          ev.kind === 'ability' ||
          ev.kind === 'ice_wall' ||
          ev.kind === 'dash' ||
          ev.kind === 'smoke_pop' ||
          ev.kind === 'reyna_leer' ||
          ev.kind === 'reyna_devour' ||
          ev.kind === 'reyna_dismiss' ||
          ev.kind === 'reyna_empress' ||
          ev.kind === 'brim_stim' ||
          ev.kind === 'brim_sky_smoke' ||
          ev.kind === 'brim_orbital' ||
          ev.kind === 'chamber_tp' ||
          ev.kind === 'chamber_ult';
        if (isCastEv && ev.agent && ev.abilitySlot && nowPerf - this.lastExplicitCastMs > 120) {
          this.viewmodel?.triggerAbilityCast(ev.agent, ev.abilitySlot);
        }
      }
    }

    const viewer = snapshot.participants.find((p) => p.id === viewerId) ?? null;
    const viewerTeam = viewer?.team ?? 'attack';
    const seenIds = new Set<string>();

    for (const p of snapshot.participants) {
      seenIds.add(p.id);
      const agentId: ValAgentId = p.agent ?? 'jett';
      const isEnemy = p.team !== viewerTeam;
      let entry = this.participantRigs.get(p.id);

      if (!entry || entry.rig.agentId !== agentId || entry.rig.isEnemy !== isEnemy) {
        if (entry) {
          this.worldScene.remove(entry.rig.group);
          entry.rig.dispose();
        }
        const rig = createAgentRig(agentId, isEnemy);
        this.worldScene.add(rig.group);
        entry = {
          rig,
          x: p.x,
          y: p.y,
          z: p.z,
          yaw: p.yaw,
          pitch: p.pitch,
          lastDamageAt: p.lastDamageAt,
        };
        this.participantRigs.set(p.id, entry);
      }

      if (p.lastDamageAt > entry.lastDamageAt) {
        entry.lastDamageAt = p.lastDamageAt;
        entry.rig.triggerHitFlash();
      }
    }

    for (const [id, entry] of this.participantRigs.entries()) {
      if (!seenIds.has(id)) {
        this.worldScene.remove(entry.rig.group);
        entry.rig.dispose();
        this.participantRigs.delete(id);
      }
    }
  }

  setAdsZoom(zoom: number): void {
    this.targetAdsZoom = Math.max(1, Math.min(6, Number.isFinite(zoom) ? zoom : 1));
  }

  setEquippedAbility(slot: ValAbilitySlot | null): void {
    this.equippedAbility = slot;
  }

  setPreviewPlacement(preview: ValPlacementPreview | null): void {
    this.vfx?.setPlacementPreview(preview);
  }

  triggerLocalShot(weaponId: ValWeaponId, recoilKick: number): void {
    const viewer = this.latestSnapshot?.participants.find((p) => p.id === this.viewerId) ?? null;
    const customWeapon = viewer?.tourDeForceActive
      ? 'tour_de_force'
      : viewer?.headhunterActive
        ? 'headhunter'
        : null;
    this.viewmodel?.triggerShot(weaponId, recoilKick, customWeapon);
  }

  triggerAbilityCast(agent: ValAgentId, slot: ValAbilitySlot): void {
    this.lastExplicitCastMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.viewmodel?.triggerAbilityCast(agent, slot);
  }

  triggerReload(durationSec: number): void {
    this.viewmodel?.triggerReload(durationSec);
  }

  triggerInspect(): void {
    this.viewmodel?.triggerInspect();
  }

  resize(width: number, height: number): void {
    const safeW = Math.max(1, Math.round(width));
    const safeH = Math.max(1, Math.round(height));
    const aspect = safeW / safeH;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.showcaseCamera.aspect = aspect;
    this.showcaseCamera.updateProjectionMatrix();
    this.viewmodel?.resize(safeW, safeH);
    this.renderer?.setSize(safeW, safeH, false);
  }

  render(dtSec: number): ValEngineRenderState {
    const dt = Math.min(0.05, Math.max(0.001, Number.isFinite(dtSec) ? dtSec : 0.016));
    this.elapsedSec += dt;

    const snapshot = this.latestSnapshot;
    const viewer = snapshot?.participants.find((p) => p.id === this.viewerId) ?? null;

    if (
      this.disposed ||
      !this.renderer ||
      !this.textures ||
      !this.vfx ||
      !this.viewmodel ||
      this.contextLost
    ) {
      return this.computeRenderState(snapshot, viewer, this.camera.position, dt);
    }

    // ---- MODE A: LIVE 3D AGENT SELECT TURNTABLE STAGE (Single WebGL Context!) ----
    if (this.showcaseRig && this.showcaseAgentId) {
      const heroWeapon: ValWeaponId =
        this.showcaseAgentId === 'jett' || this.showcaseAgentId === 'chamber'
          ? 'operator'
          : this.showcaseAgentId === 'phoenix' || this.showcaseAgentId === 'reyna'
            ? 'vandal'
            : this.showcaseAgentId === 'omen' || this.showcaseAgentId === 'brimstone'
              ? 'phantom'
              : this.showcaseAgentId === 'sova'
                ? 'guardian'
                : 'spectre';

      this.showcaseRig.updateState({
        x: 0,
        y: 0.24,
        z: 0,
        yaw: Math.PI + Math.sin(this.elapsedSec * 0.65) * 0.45,
        pitch: 0,
        speed: 0,
        crouch: false,
        alive: true,
        revealed: false,
        weaponId: heroWeapon,
        dtSec: dt,
        timeSec: this.elapsedSec,
        showcase: true,
        customWeapon: this.showcaseAgentId === 'chamber' ? 'tour_de_force' : null,
      });

      // Animate floating Radianite dust motes & subtle floor aura pulse
      for (const m of this.showcaseMotes) {
        m.angle += dt * m.speed;
        const yLoop = ((m.baseY + this.elapsedSec * 0.28) % 2.15) + 0.25;
        m.mesh.position.set(Math.cos(m.angle) * m.radius, yLoop, Math.sin(m.angle) * m.radius);
        m.mesh.rotation.y += dt * 1.8;
      }
      if (this.showcaseOuterRing) {
        const pulse = 1.0 + Math.sin(this.elapsedSec * 2.2) * 0.04;
        this.showcaseOuterRing.scale.setScalar(pulse);
      }

      // Dramatic heroic 3/4 framing from boots to crown
      this.showcaseCamera.position.set(0.28 + Math.sin(this.elapsedSec * 0.4) * 0.12, 1.38, 3.65);
      this.showcaseCamera.lookAt(0, 1.18, 0);

      this.renderer.clear(true, true, true);
      this.renderer.render(this.showcaseScene, this.showcaseCamera);
      return this.computeRenderState(snapshot, viewer, this.showcaseCamera.position, dt);
    }

    // ---- MODE B: SUN-DRENCHED ASCENT 3D ARENA + FIRST-PERSON VIEWMODEL ----

    // 1. Gently shimmer Buy Barrier energy horizontally (keeps floor emitter grounded!) & hover islands
    this.textures.buyBarrier.offset.x = (this.textures.buyBarrier.offset.x + dt * 0.14) % 1;
    for (const isl of this.floatingIslands) {
      isl.group.position.y = isl.baseY + Math.sin(this.elapsedSec * 0.65 + isl.phase) * 0.65;
    }

    // 2. Smooth FOV transition for ADS / Sniper Zoom
    this.currentAdsZoom += (this.targetAdsZoom - this.currentAdsZoom) * Math.min(1, dt * 16);
    const nextFov = Math.max(14, Math.min(BASE_FOV, BASE_FOV / this.currentAdsZoom));
    if (Math.abs(this.camera.fov - nextFov) > 0.05) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    // 3. Determine Camera Mode: Lobby Panorama / Local First-Person / Spectator
    let hideFirstPersonId: string | null = null;
    let showViewmodel = false;
    let activeWeapon: ValWeaponId = 'vandal';
    let activeAgent: ValAgentId = viewer?.agent ?? 'jett';
    let movingSpeed = 0;
    let grounded = true;
    let crouch = false;
    let bladeStormKnives = 0;
    let huntersFuryActive = false;
    let headhunterActive = false;
    let tourDeForceActive = false;
    let empressActive = false;
    let shroudedStepProgress = 0;

    const calcShroudedProgress = (p: ValParticipantState, nowMs: number): number => {
      if (!p.alive || !p.shroudedStep || nowMs > p.shroudedStep.finishAt) return 0;
      const dur = Math.max(1, p.shroudedStep.finishAt - p.shroudedStep.startedAt);
      return THREE.MathUtils.clamp((nowMs - p.shroudedStep.startedAt) / dur, 0, 1);
    };

    if (!snapshot || snapshot.phase === 'lobby' || snapshot.phase === 'agent_select') {
      const orbitA = this.elapsedSec * 0.16;
      this.camera.position.set(
        24 + Math.cos(orbitA) * 14.5,
        8.2 + Math.sin(orbitA * 1.4) * 1.1,
        20 + Math.sin(orbitA) * 11.0,
      );
      this.camera.lookAt(18, 2.4, 16);
    } else if (viewer && viewer.alive && this.localOverride) {
      const lo = this.localOverride;
      const eyeY = lo.y + (lo.crouch ? VAL_PLAYER_EYE_CROUCH : VAL_PLAYER_EYE_STAND);
      this.camera.position.set(lo.x, eyeY, lo.z);
      this.camera.rotation.set(lo.pitch, lo.yaw, 0, 'YXZ');

      hideFirstPersonId = viewer.id;
      showViewmodel = true;
      activeWeapon = getParticipantWeaponId(viewer);
      activeAgent = viewer.agent ?? 'jett';
      movingSpeed = lo.movingSpeed;
      grounded = lo.grounded;
      crouch = lo.crouch;
      bladeStormKnives = viewer.bladeStormKnives;
      huntersFuryActive = viewer.huntersFuryShots > 0 && snapshot.now <= viewer.huntersFuryUntil;
      headhunterActive = Boolean(viewer.headhunterActive);
      tourDeForceActive = Boolean(viewer.tourDeForceActive);
      empressActive = snapshot.now < viewer.empressUntil;
      shroudedStepProgress = calcShroudedProgress(viewer, snapshot.now);
    } else if (viewer && viewer.alive) {
      const eyeY = viewer.y + (viewer.crouch ? VAL_PLAYER_EYE_CROUCH : VAL_PLAYER_EYE_STAND);
      this.camera.position.set(viewer.x, eyeY, viewer.z);
      this.camera.rotation.set(viewer.pitch, viewer.yaw, 0, 'YXZ');

      hideFirstPersonId = viewer.id;
      showViewmodel = true;
      activeWeapon = getParticipantWeaponId(viewer);
      activeAgent = viewer.agent ?? 'jett';
      movingSpeed = Math.hypot(viewer.vx, viewer.vz);
      grounded = viewer.grounded;
      crouch = viewer.crouch;
      bladeStormKnives = viewer.bladeStormKnives;
      huntersFuryActive = viewer.huntersFuryShots > 0 && snapshot.now <= viewer.huntersFuryUntil;
      headhunterActive = Boolean(viewer.headhunterActive);
      tourDeForceActive = Boolean(viewer.tourDeForceActive);
      empressActive = snapshot.now < viewer.empressUntil;
      shroudedStepProgress = calcShroudedProgress(viewer, snapshot.now);
    } else {
      const specTarget =
        snapshot.participants.find(
          (p) => p.alive && viewer && p.team === viewer.team && p.id !== viewer.id,
        ) ??
        snapshot.participants.find((p) => p.alive) ??
        null;

      if (specTarget) {
        const rigEntry = this.participantRigs.get(specTarget.id);
        const sx = rigEntry ? rigEntry.x : specTarget.x;
        const sy = rigEntry ? rigEntry.y : specTarget.y;
        const sz = rigEntry ? rigEntry.z : specTarget.z;
        const syaw = rigEntry ? rigEntry.yaw : specTarget.yaw;
        const spitch = rigEntry ? rigEntry.pitch : specTarget.pitch;
        const eyeY = sy + (specTarget.crouch ? VAL_PLAYER_EYE_CROUCH : VAL_PLAYER_EYE_STAND);
        this.camera.position.set(sx, eyeY, sz);
        this.camera.rotation.set(spitch, syaw, 0, 'YXZ');
        hideFirstPersonId = specTarget.id;
        showViewmodel = true;
        activeWeapon = getParticipantWeaponId(specTarget);
        activeAgent = specTarget.agent ?? 'jett';
        movingSpeed = Math.hypot(specTarget.vx, specTarget.vz);
        grounded = specTarget.grounded;
        crouch = specTarget.crouch;
        bladeStormKnives = specTarget.bladeStormKnives;
        huntersFuryActive = specTarget.huntersFuryShots > 0 && snapshot.now <= specTarget.huntersFuryUntil;
        headhunterActive = Boolean(specTarget.headhunterActive);
        tourDeForceActive = Boolean(specTarget.tourDeForceActive);
        empressActive = snapshot.now < specTarget.empressUntil;
        shroudedStepProgress = calcShroudedProgress(specTarget, snapshot.now);
      } else {
        this.camera.position.set(24, 9.5, 29);
        this.camera.lookAt(24, 1.5, 16);
      }
    }

    // Fallback subtle look-sway derived from camera rotation if caller has not invoked feedMouseDelta
    if (showViewmodel) {
      if (!this.externalMouseFed && this.hasLastCamRot) {
        const dYaw = normalizeAngleDelta(this.camera.rotation.y - this.lastCamYaw);
        const dPitch = this.camera.rotation.x - this.lastCamPitch;
        if (Math.abs(dYaw) < 0.8 && Math.abs(dPitch) < 0.8) {
          this.viewmodel.feedMouseDelta(-dYaw * 240, -dPitch * 240);
        }
      }
      this.lastCamYaw = this.camera.rotation.y;
      this.lastCamPitch = this.camera.rotation.x;
      this.hasLastCamRot = true;
    } else {
      this.hasLastCamRot = false;
    }
    this.externalMouseFed = false;

    // 4. Smoothly interpolate & animate all 3D agent rigs
    const damp = 1 - Math.exp(-18 * dt);
    if (snapshot) {
      for (const p of snapshot.participants) {
        const entry = this.participantRigs.get(p.id);
        if (!entry) continue;

        const hideRig = p.id === hideFirstPersonId;
        entry.rig.group.visible = !hideRig;

        const jumpDist = Math.hypot(p.x - entry.x, p.y - entry.y, p.z - entry.z);
        if (jumpDist > 4.0) {
          entry.x = p.x;
          entry.y = p.y;
          entry.z = p.z;
          entry.yaw = p.yaw;
          entry.pitch = p.pitch;
        } else {
          entry.x += (p.x - entry.x) * damp;
          entry.y += (p.y - entry.y) * damp;
          entry.z += (p.z - entry.z) * damp;
          entry.yaw += normalizeAngleDelta(p.yaw - entry.yaw) * damp;
          entry.pitch += (p.pitch - entry.pitch) * damp;
        }

        if (!hideRig) {
          const speed = Math.hypot(p.vx, p.vz);
          const revealed = p.revealUntil > snapshot.now;
          const pShroudProg = calcShroudedProgress(p, snapshot.now);
          const pDismiss = p.alive && snapshot.now < p.dismissUntil;
          const pEmpress = p.alive && snapshot.now < p.empressUntil;
          const pCustomWeapon = p.tourDeForceActive
            ? 'tour_de_force'
            : p.headhunterActive
              ? 'headhunter'
              : null;
          entry.rig.updateState({
            x: entry.x,
            y: entry.y,
            z: entry.z,
            yaw: entry.yaw,
            pitch: entry.pitch,
            speed,
            crouch: p.crouch,
            alive: p.alive,
            revealed,
            weaponId: getParticipantWeaponId(p),
            dtSec: dt,
            timeSec: this.elapsedSec,
            shroudedStepProgress: pShroudProg,
            dismissActive: pDismiss,
            dismissInvisible: pDismiss && pEmpress,
            empressActive: pEmpress,
            customWeapon: pCustomWeapon,
          });
        }
      }
    }

    // 5. Update 3D VFX & First-Person Viewmodel
    this.vfx.update(dt);
    this.viewmodel.update({
      dtSec: dt,
      weaponId: activeWeapon,
      agentId: activeAgent,
      equippedAbility: showViewmodel && hideFirstPersonId === this.viewerId ? this.equippedAbility : null,
      bladeStormKnives,
      huntersFuryActive,
      headhunterActive,
      tourDeForceActive,
      empressActive,
      shroudedStepProgress,
      adsZoom: this.currentAdsZoom,
      movingSpeed,
      grounded,
      crouch,
      cameraYaw: this.camera.rotation.y,
      visible: showViewmodel,
    });

    // 6. Dual-Pass Render: Pass 1 = Ascent 3D World; Pass 2 = Zero-Clip First-Person Viewmodel
    this.renderer.clear(true, true, true);
    this.renderer.render(this.worldScene, this.camera);
    if (showViewmodel) {
      this.renderer.clearDepth();
      this.renderer.render(this.viewmodel.scene, this.viewmodel.camera);
    }

    return this.computeRenderState(snapshot, viewer, this.camera.position, dt);
  }

  private computeRenderState(
    snapshot: ValMatchSnapshot | null,
    viewer: ValParticipantState | null,
    camPos: THREE.Vector3,
    dtSec: number,
  ): ValEngineRenderState {
    let insideSmoke: 'omen' | 'jett' | 'brimstone' | null = null;
    let smokeMembraneAlpha = 0;

    if (snapshot) {
      for (const s of snapshot.smokes) {
        if (snapshot.now < s.bloomAt || snapshot.now >= s.expiresAt) continue;

        const bloomAgeSec = Math.max(0, (snapshot.now - s.bloomAt) / 1000);
        const remSec = Math.max(0, (s.expiresAt - snapshot.now) / 1000);
        const growT = Math.min(1, bloomAgeSec / 0.26);
        const easeGrow = 1 - Math.pow(1 - growT, 3);
        const dissolveScale = remSec < 0.28 ? Math.max(0.02, remSec / 0.28) : 1;
        const effRadius = s.radius * (0.14 + easeGrow * 0.86) * dissolveScale;

        const sy = s.y + s.radius * 0.52;
        const dist = Math.hypot(camPos.x - s.x, camPos.y - sy, camPos.z - s.z);
        const isSolid = s.style === 'solid' || s.kind === 'brimstone';

        if (isSolid) {
          // Brimstone Sky Smoke: 100% SOLID opaque smoke-out (0.96) anywhere inside!
          if (dist <= effRadius + 0.24) {
            insideSmoke = s.kind;
            smokeMembraneAlpha = Math.max(smokeMembraneAlpha, 0.96 * dissolveScale);
          } else if (dist <= effRadius + 0.46) {
            const edgeT = (effRadius + 0.46 - dist) / 0.22;
            const edgeAlpha = THREE.MathUtils.clamp(edgeT, 0, 1) * 0.96 * dissolveScale;
            smokeMembraneAlpha = Math.max(smokeMembraneAlpha, edgeAlpha);
            if (edgeAlpha > 0.25 && !insideSmoke) insideSmoke = s.kind;
          }
        } else {
          // Omen / Jett Hollow Smoke: clear ~3m inner chamber, 100% opaque inner wall + anti-peek membrane (0.95)!
          const wallDelta = Math.abs(dist - effRadius);
          if (wallDelta < 0.42) {
            const m = 1 - wallDelta / 0.42;
            const membrane = Math.pow(m, 0.72) * 0.95 * dissolveScale;
            smokeMembraneAlpha = Math.max(smokeMembraneAlpha, membrane);
            if (dist <= effRadius + 0.24) {
              insideSmoke = s.kind;
            }
          } else if (dist < effRadius) {
            insideSmoke = s.kind;
          }
        }
      }
    }

    let flashAlpha = 0;
    let nearsightAlpha = 0;
    let omenTpChannelAlpha = 0;

    if (snapshot && viewer && viewer.alive) {
      if (viewer.flashUntil > snapshot.now) {
        const remSec = (viewer.flashUntil - snapshot.now) / 1000;
        const fade = Math.min(1, remSec / 0.45);
        flashAlpha = Math.max(0, Math.min(1, viewer.flashStrength * fade));
      }
      if (viewer.nearsightUntil > snapshot.now) {
        const remSec = (viewer.nearsightUntil - snapshot.now) / 1000;
        nearsightAlpha = Math.max(0, Math.min(0.95, Math.min(1, remSec / 0.35) * 0.92));
      }

      // Omen [C] Shrouded Step: rising 0 -> 0.92 peak at 0.85s -> snappy open on arrival!
      if (viewer.shroudedStep && snapshot.now <= viewer.shroudedStep.finishAt) {
        const dur = Math.max(1, viewer.shroudedStep.finishAt - viewer.shroudedStep.startedAt);
        const prog = THREE.MathUtils.clamp((snapshot.now - viewer.shroudedStep.startedAt) / dur, 0, 1);
        omenTpChannelAlpha = THREE.MathUtils.smoothstep(prog, 0.04, 0.85) * 0.92;
        this.wasViewerOmenTp = true;
        this.omenTpArrivalFade = omenTpChannelAlpha;
      } else {
        if (this.wasViewerOmenTp) {
          this.wasViewerOmenTp = false;
          this.omenTpArrivalFade = Math.max(this.omenTpArrivalFade, 0.92);
        }
        this.omenTpArrivalFade = Math.max(0, this.omenTpArrivalFade - dtSec * 4.2);
      }
    } else {
      this.wasViewerOmenTp = false;
      this.omenTpArrivalFade = Math.max(0, this.omenTpArrivalFade - dtSec * 4.2);
    }

    return {
      insideSmoke,
      smokeMembraneAlpha: THREE.MathUtils.clamp(smokeMembraneAlpha, 0, 1),
      flashAlpha,
      nearsightAlpha,
      omenTpAlpha: THREE.MathUtils.clamp(Math.max(omenTpChannelAlpha, this.omenTpArrivalFade), 0, 0.96),
      rendererMode: this.rendererMode,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost, false);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored, false);

    if (this.showcaseRig) {
      this.showcaseStageGroup.remove(this.showcaseRig.group);
      this.showcaseRig.dispose();
      this.showcaseRig = null;
    }

    for (const entry of this.participantRigs.values()) {
      this.worldScene.remove(entry.rig.group);
      entry.rig.dispose();
    }
    this.participantRigs.clear();

    this.vfx?.dispose();
    this.viewmodel?.dispose();
    this.textures?.dispose();

    for (const g of this.staticGeometries) {
      g.dispose();
    }
    for (const m of this.staticMaterials) {
      m.dispose();
    }
    this.staticGeometries.length = 0;
    this.staticMaterials.length = 0;

    this.renderer?.dispose();
  }
}
