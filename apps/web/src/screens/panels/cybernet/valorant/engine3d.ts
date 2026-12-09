import * as THREE from 'three';
import {
  ASCENT_DEPTH,
  ASCENT_MAP_BOXES,
  ASCENT_MAP_RAMPS,
  ASCENT_SITES,
  ASCENT_WIDTH,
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
  insideSmoke: 'omen' | 'jett' | null;
  flashAlpha: number;
  nearsightAlpha: number;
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
 * never stretch textures and sandstone walls always anchor wainscot at the ground.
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
  const clampWallV = material === 'sandstone' || material === 'trim';
  const tileSize = material === 'sandstone' ? 3.5 : material === 'roof' ? 2.0 : 2.4;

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
      // Sample warm stucco region rather than stripe/wainscot on wall tops
      uScale = Math.max(0.5, fw / tileSize);
      vScale = 0.28;
      vOffset = 0.62;
    } else if (clampWallV) {
      uScale = Math.max(0.5, fw / tileSize);
      vScale = 1;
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
  const tile = 2.0;

  // Top sloped surface (CCW outward normal pointing +Y)
  pushTri(A1, D1, C1, [0, 0], [0, slopeLen / tile], [w / tile, slopeLen / tile]);
  pushTri(A1, C1, B1, [0, 0], [w / tile, slopeLen / tile], [w / tile, 0]);

  // +Z face
  if (yD > yLow + 0.001 || yC > yLow + 0.001) {
    pushTri(D0, C0, C1, [0, 0], [w / tile, 0], [w / tile, (yC - yLow) / tile]);
    pushTri(D0, C1, D1, [0, 0], [w / tile, (yC - yLow) / tile], [0, (yD - yLow) / tile]);
  }
  // -Z face
  if (yA > yLow + 0.001 || yB > yLow + 0.001) {
    pushTri(B0, A0, A1, [0, 0], [w / tile, 0], [w / tile, (yA - yLow) / tile]);
    pushTri(B0, A1, B1, [0, 0], [w / tile, (yA - yLow) / tile], [0, (yB - yLow) / tile]);
  }
  // +X face
  if (yB > yLow + 0.001 || yC > yLow + 0.001) {
    pushTri(C0, B0, B1, [0, 0], [d / tile, 0], [d / tile, (yB - yLow) / tile]);
    pushTri(C0, B1, C1, [0, 0], [d / tile, (yB - yLow) / tile], [0, (yC - yLow) / tile]);
  }
  // -X face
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

  // Optional single-context 3D showcase for Agent Select
  private readonly showcaseGroup = new THREE.Group();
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

      if (!detectedSoftware) {
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.08;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      } else {
        renderer.shadowMap.enabled = false;
      }

      // Double-check live context renderer string in case probe differed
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
    this.buildAscentOutsideVista();
    this.worldScene.add(this.vfx.group);

    // Agent Select 3D Showcase Plinth (tucked near Ascent Mid courtyard, hidden during match)
    this.buildShowcasePlinth();
    this.showcaseGroup.visible = false;
    this.worldScene.add(this.showcaseGroup);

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

    this.worldScene.fog = new THREE.FogExp2(0xc8d8e8, 0.0075);

    // Procedural Golden-Hour Ascent Sky Dome
    const skyGeo = this.trackGeo(new THREE.SphereGeometry(220, this.lowQuality ? 20 : 32, 16));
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

    // Mediterranean Sky-to-Warm-Limestone Hemisphere Fill
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x8b7355, 0.78);
    hemi.position.set(ASCENT_WIDTH * 0.5, 40, ASCENT_DEPTH * 0.5);
    this.worldScene.add(hemi);

    // Warm Golden-Hour Mediterranean Sun Light
    const sun = new THREE.DirectionalLight(0xfff4e0, 1.38);
    sun.position.set(-14, 34, 16);
    sun.target.position.set(ASCENT_WIDTH * 0.5, 0, ASCENT_DEPTH * 0.5);
    if (!this.lowQuality) {
      sun.castShadow = true;
      sun.shadow.mapSize.width = 1024;
      sun.shadow.mapSize.height = 1024;
      sun.shadow.camera.near = 4;
      sun.shadow.camera.far = 110;
      sun.shadow.camera.left = -36;
      sun.shadow.camera.right = 36;
      sun.shadow.camera.top = 34;
      sun.shadow.camera.bottom = -34;
      sun.shadow.bias = -0.0006;
    }
    this.worldScene.add(sun);
    this.worldScene.add(sun.target);

    // Cool subtle rim bounce from opposite Adriatic horizon so shadow sides stay readable
    const bounce = new THREE.DirectionalLight(0x93c5fd, 0.34);
    bounce.position.set(64, 18, 52);
    this.worldScene.add(bounce);
  }

  private buildAscentMapGeometry(): void {
    if (!this.textures) return;

    // 1. Matte Ascent Piazza Limestone Cobble Floor
    this.textures.floor.repeat.set(14, 12);
    const floorMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.floor,
        roughness: 0.88,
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
          roughness: 0.82,
          metalness: 0.04,
        }),
      ),
      slate: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.materials.slate,
          roughness: 0.78,
          metalness: 0.1,
        }),
      ),
      radianite: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.materials.radianite,
          emissive: 0x064e3b,
          emissiveIntensity: 0.38,
          roughness: 0.42,
          metalness: 0.58,
        }),
      ),
      wood: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.materials.wood,
          roughness: 0.85,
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
          emissiveIntensity: 0.28,
          roughness: 0.38,
          metalness: 0.72,
        }),
      ),
      arch: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.materials.arch,
          roughness: 0.76,
          metalness: 0.06,
        }),
      ),
      trim: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.materials.trim,
          roughness: 0.72,
          metalness: 0.08,
        }),
      ),
      roof: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.materials.roof,
          roughness: 0.8,
          metalness: 0.05,
        }),
      ),
      glass: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.materials.glass,
          roughness: 0.18,
          metalness: 0.3,
          transparent: true,
          opacity: 0.75,
        }),
      ),
    };

    // Animated Translucent Energy Curtain Materials for Buy Barriers & 1v1 Seals
    const buyBarrierAtkMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.textures.buyBarrier,
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const buyBarrierDefMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.textures.buyBarrier,
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.62,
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
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );

    // 3. Instantiate Every Static & Dynamic Box from ASCENT_MAP_BOXES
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
          opacity: 0.92,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      );
      const decalGeo = this.trackGeo(new THREE.PlaneGeometry(sw, sd));
      const decal = new THREE.Mesh(decalGeo, decalMat);
      decal.rotation.x = -Math.PI / 2;
      decal.position.set((site.x1 + site.x2) * 0.5, site.y + 0.025, (site.z1 + site.z2) * 0.5);
      this.worldScene.add(decal);
    }

    // 6. Iconic Wall-Mounted Site A / Site B Callout Banners (purely visual flush decals)
    const addBanner = (siteId: 'A' | 'B', x: number, y: number, z: number, rotY: number, size = 1.65) => {
      if (!this.textures) return;
      const mat = this.trackMat(
        new THREE.MeshStandardMaterial({
          map: siteId === 'A' ? this.textures.bannerA : this.textures.bannerB,
          emissive: siteId === 'A' ? 0x450a0a : 0x451a03,
          emissiveIntensity: 0.35,
          roughness: 0.55,
        }),
      );
      const mesh = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(size, size)), mat);
      mesh.position.set(x, y, z);
      mesh.rotation.y = rotY;
      this.worldScene.add(mesh);
    };

    // Facing Attackers at A Main & B Main gates + inside Site A & Site B
    addBanner('A', 7.0, 4.95, 23.24, 0, 1.8);
    addBanner('A', 7.0, 4.95, 21.76, Math.PI, 1.6);
    addBanner('A', 17.46, 4.95, 14.35, -Math.PI / 2, 1.5);
    addBanner('B', 40.7, 4.95, 23.24, 0, 1.8);
    addBanner('B', 40.7, 4.95, 21.76, Math.PI, 1.6);
    addBanner('B', 30.54, 4.95, 13.2, Math.PI / 2, 1.5);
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
   * Builds Ascent's signature outside-the-walls floating Venetian skyline:
   * Bell Tower (Campanile), terracotta villas, cypress trees & hovering sky islands!
   */
  private buildAscentOutsideVista(): void {
    if (!this.textures) return;

    const stuccoMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe6d2b3, roughness: 0.85, metalness: 0.04 }),
    );
    const warmOchreMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd9a87e, roughness: 0.85, metalness: 0.04 }),
    );
    const terracottaMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.materials.roof,
        color: 0xd87a58,
        roughness: 0.78,
      }),
    );
    const cypressMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x264d36, roughness: 0.9 }));
    const stoneCliffMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x6b675e, roughness: 0.92 }));
    const radianiteGlowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x2dd4bf }));
    const darkArchMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 }));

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
    addBox(tower, 8.0, 1.2, 8.0, 0, 23.4, 0, stuccoMat);
    // Belfry arches
    addBox(tower, 6.2, 4.8, 6.2, 0, 26.2, 0, stuccoMat);
    addBox(tower, 2.4, 3.4, 6.4, 0, 26.0, 0, darkArchMat);
    addBox(tower, 6.4, 3.4, 2.4, 0, 26.0, 0, darkArchMat);
    // Clock dial
    const clock = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.65, 1.65, 0.35, 16)), stuccoMat);
    clock.rotation.x = Math.PI / 2;
    clock.position.set(0, 19.2, 3.65);
    tower.add(clock);
    // Terracotta pyramid spire
    const spire = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(5.3, 8.5, 4)), terracottaMat);
    spire.position.set(0, 32.8, 0);
    spire.rotation.y = Math.PI / 4;
    tower.add(spire);
    this.worldScene.add(tower);

    // 2. Surrounding Venetian Terracotta-Roofed Palazzos & Villas outside the 48x40 arena
    const villas: { x: number; z: number; w: number; h: number; d: number; ochre?: boolean }[] = [
      { x: 10, z: -11, w: 14, h: 11.5, d: 9 },
      { x: 34, z: -12, w: 16, h: 13.5, d: 10, ochre: true },
      { x: 58, z: 6, w: 11, h: 12.0, d: 16 },
      { x: 58, z: 28, w: 12, h: 10.5, d: 14, ochre: true },
      { x: -11, z: 16, w: 11, h: 12.5, d: 15, ochre: true },
      { x: -12, z: 34, w: 10, h: 10.0, d: 12 },
      { x: 18, z: 51, w: 16, h: 11.0, d: 10 },
      { x: 40, z: 52, w: 14, h: 12.5, d: 10, ochre: true },
    ];
    for (const v of villas) {
      const g = new THREE.Group();
      addBox(g, v.w, v.h, v.d, v.x, v.h * 0.5 - 1, v.z, v.ochre ? warmOchreMat : stuccoMat);
      // Sloped terracotta gable roof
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
    const cypressConeGeo = this.trackGeo(new THREE.ConeGeometry(1.45, 9.5, 7));
    for (const [cx, cy, cz] of cypressCoords) {
      const tree = new THREE.Mesh(cypressConeGeo, cypressMat);
      tree.position.set(cx, cy + 5.2, cz);
      this.worldScene.add(tree);
    }

    // 4. Floating Ascent Sky Islands (hovering gently with glowing Radianite undersides!)
    const islandSpecs: { x: number; y: number; z: number; scale: number; phase: number }[] = [
      { x: 24, y: 22, z: -42, scale: 1.35, phase: 0.0 },
      { x: 84, y: 18, z: 12, scale: 1.1, phase: 2.1 },
      { x: -38, y: 24, z: 24, scale: 1.0, phase: 4.2 },
    ];
    for (const isl of islandSpecs) {
      const g = new THREE.Group();
      // Top villa terrace slab + tapered rocky underside
      const top = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(8.5, 7.2, 2.2, 8)), stuccoMat);
      top.position.y = 1.1;
      g.add(top);

      const cliff = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(7.2, 10.5, 7)), stoneCliffMat);
      cliff.rotation.x = Math.PI;
      cliff.position.y = -5.2;
      g.add(cliff);

      // Glowing Radianite levitation crystal beneath island
      const crystal = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(2.0, 0)), radianiteGlowMat);
      crystal.position.y = -11.2;
      g.add(crystal);

      // Tiny terracotta villa roof perched on the floating island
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

  private buildShowcasePlinth(): void {
    const plinthMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.72 }),
    );
    const ringMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xff4655, transparent: true, opacity: 0.85 }),
    );
    const base = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.15, 1.35, 0.24, 24)), plinthMat);
    base.position.y = 0.12;
    this.showcaseGroup.add(base);

    const ring = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(1.18, 0.035, 8, 28)), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.24;
    this.showcaseGroup.add(ring);

    // Position showcase stage cleanly in sunlit Ascent Mid Courtyard
    this.showcaseGroup.position.set(24.0, 0, 15.0);
  }

  setShowcaseAgent(agentId: ValAgentId | null): void {
    if (this.showcaseAgentId === agentId) return;
    this.showcaseAgentId = agentId;

    if (this.showcaseRig) {
      this.showcaseGroup.remove(this.showcaseRig.group);
      this.showcaseRig.dispose();
      this.showcaseRig = null;
    }

    if (agentId) {
      this.showcaseRig = createAgentRig(agentId, false);
      this.showcaseRig.group.position.set(0, 0.24, 0);
      this.showcaseGroup.add(this.showcaseRig.group);
      this.showcaseGroup.visible = true;
    } else {
      this.showcaseGroup.visible = false;
    }
  }

  syncSnapshot(
    snapshot: ValMatchSnapshot,
    viewerId: string,
    localOverride: ValLocalCameraOverride | null = null,
  ): void {
    this.latestSnapshot = snapshot;
    this.viewerId = viewerId;
    this.localOverride = localOverride;

    // Toggle Buy Phase barriers & 1v1 Seals
    const showBuyBarriers = snapshot.phase === 'buy' && snapshot.mode !== 'range';
    for (const mesh of this.buyBarrierMeshes) {
      mesh.visible = showBuyBarriers;
    }
    const show1v1Seals = snapshot.mode === 'duel_1v1';
    for (const mesh of this.seal1v1Meshes) {
      mesh.visible = show1v1Seals;
    }

    // Sync VFX & capture newly arrived events to trigger agent muzzle/hit flashes
    const freshEvents = this.vfx ? this.vfx.syncSnapshot(snapshot) : [];
    for (const ev of freshEvents) {
      if (ev.kind === 'shot' && ev.actorId && ev.actorId !== viewerId) {
        this.participantRigs.get(ev.actorId)?.rig.triggerMuzzleFlash();
      }
      if ((ev.kind === 'hit' || ev.kind === 'kill') && ev.victimId) {
        this.participantRigs.get(ev.victimId)?.rig.triggerHitFlash();
      }
    }

    // Sync participant 3D agent rigs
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
    this.viewmodel?.triggerShot(weaponId, recoilKick);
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
    this.camera.aspect = safeW / safeH;
    this.camera.updateProjectionMatrix();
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
      return this.computeRenderState(snapshot, viewer, this.camera.position);
    }

    // 1. Animate Buy Barrier texture scroll & floating Ascent sky islands
    this.textures.buyBarrier.offset.y = (this.textures.buyBarrier.offset.y + dt * 0.28) % 1;
    for (const isl of this.floatingIslands) {
      isl.group.position.y = isl.baseY + Math.sin(this.elapsedSec * 0.65 + isl.phase) * 0.65;
    }

    // 2. Smooth FOV transition for ADS / Operator Sniper Zoom
    this.currentAdsZoom += (this.targetAdsZoom - this.currentAdsZoom) * Math.min(1, dt * 16);
    const nextFov = Math.max(14, Math.min(BASE_FOV, BASE_FOV / this.currentAdsZoom));
    if (Math.abs(this.camera.fov - nextFov) > 0.05) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    // 3. Determine Camera Mode: Showcase / Lobby Panorama / First-Person / Spectator
    let hideFirstPersonId: string | null = null;
    let showViewmodel = false;
    let activeWeapon: ValWeaponId = 'vandal';
    let activeAgent: ValAgentId = viewer?.agent ?? 'jett';
    let movingSpeed = 0;
    let grounded = true;
    let crouch = false;
    let bladeStormKnives = 0;
    let huntersFuryActive = false;

    if (this.showcaseRig && this.showcaseAgentId) {
      // Single-context Agent Select 3D Showcase framing
      const stagePos = this.showcaseGroup.position;
      this.camera.position.set(stagePos.x + 0.15, 1.48, stagePos.z + 3.05);
      this.camera.lookAt(stagePos.x, 1.22, stagePos.z);
      this.showcaseRig.updateState({
        x: 0,
        y: 0.24,
        z: 0,
        yaw: Math.PI + Math.sin(this.elapsedSec * 0.75) * 0.42,
        pitch: 0,
        speed: 0,
        crouch: false,
        alive: true,
        revealed: false,
        weaponId: 'vandal',
        dtSec: dt,
        timeSec: this.elapsedSec,
      });
    } else if (!snapshot || snapshot.phase === 'lobby' || snapshot.phase === 'agent_select') {
      // Sweeping golden-hour Ascent architectural vista camera
      const orbitA = this.elapsedSec * 0.16;
      this.camera.position.set(
        24 + Math.cos(orbitA) * 14.5,
        8.2 + Math.sin(orbitA * 1.4) * 1.1,
        20 + Math.sin(orbitA) * 11.0,
      );
      this.camera.lookAt(18, 2.2, 16);
    } else if (viewer && viewer.alive && this.localOverride) {
      // Zero-latency local first-person camera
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
    } else if (viewer && viewer.alive) {
      // Server-authoritative fallback for local first-person camera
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
    } else {
      // Spectator mode: smoothly follow alive teammate (or any alive participant)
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
      } else {
        this.camera.position.set(24, 9.5, 29);
        this.camera.lookAt(24, 1.5, 16);
      }
    }

    // 4. Smoothly interpolate & animate all 3D agent models
    const damp = 1 - Math.exp(-18 * dt);
    if (snapshot) {
      for (const p of snapshot.participants) {
        const entry = this.participantRigs.get(p.id);
        if (!entry) continue;

        const hideRig = p.id === hideFirstPersonId || Boolean(this.showcaseRig);
        entry.rig.group.visible = !hideRig;

        const jumpDist = Math.hypot(p.x - entry.x, p.y - entry.y, p.z - entry.z);
        if (jumpDist > 4.0) {
          // Teleport / round respawn snap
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

    return this.computeRenderState(snapshot, viewer, this.camera.position);
  }

  private computeRenderState(
    snapshot: ValMatchSnapshot | null,
    viewer: ValParticipantState | null,
    camPos: THREE.Vector3,
  ): ValEngineRenderState {
    let insideSmoke: 'omen' | 'jett' | null = null;
    if (snapshot) {
      for (const s of snapshot.smokes) {
        const sy = s.y + s.radius * 0.52;
        const dx = camPos.x - s.x;
        const dy = camPos.y - sy;
        const dz = camPos.z - s.z;
        const rad = s.radius + 0.12;
        if (dx * dx + dy * dy + dz * dz <= rad * rad) {
          insideSmoke = s.kind;
          break;
        }
      }
    }

    let flashAlpha = 0;
    let nearsightAlpha = 0;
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
    }

    return {
      insideSmoke,
      flashAlpha,
      nearsightAlpha,
      rendererMode: this.rendererMode,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost, false);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored, false);

    if (this.showcaseRig) {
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
