import * as THREE from 'three';
import {
  HORROR_CONFIG,
  HORROR_FLOOR_ELEVATION,
  type HorrorDoppelgangerSnapshot,
  type HorrorDoppelgangerTwinSide,
  type HorrorFloor,
} from '@cozy/game-data';
import type { HorrorAssetManager, LoadedMonsterAsset } from './assets';
import type { HorrorAudioEngine } from './audio';

interface RpmBones {
  hips: THREE.Bone | null;
  spine: THREE.Bone | null;
  spine1: THREE.Bone | null;
  spine2: THREE.Bone | null;
  neck: THREE.Bone | null;
  head: THREE.Bone | null;
  leftEye: THREE.Bone | null;
  rightEye: THREE.Bone | null;
  leftArm: THREE.Bone | null;
  leftForeArm: THREE.Bone | null;
  rightArm: THREE.Bone | null;
  rightForeArm: THREE.Bone | null;
  leftUpLeg: THREE.Bone | null;
  leftLeg: THREE.Bone | null;
  rightUpLeg: THREE.Bone | null;
  rightLeg: THREE.Bone | null;
}

interface DemonRigBones {
  hips: THREE.Bone | null;
  spine: THREE.Bone | null;
  head: THREE.Bone | null;
  armL: THREE.Bone | null;
  armR: THREE.Bone | null;
  legL: THREE.Bone | null;
  legR: THREE.Bone | null;
}

type HumanAnimState = 'idle' | 'idleVar' | 'walk' | 'talk';

interface OvertimeLaptopRig {
  group: THREE.Group;
  screenMat: THREE.MeshBasicMaterial;
}

interface TwinEntityRig {
  side: HorrorDoppelgangerTwinSide;
  root: THREE.Group;
  humanHolder: THREE.Group;
  ghostHolder: THREE.Group;
  humanAsset: LoadedMonsterAsset | null;
  humanMeshes: THREE.Mesh[];
  rpmBones: RpmBones | null;
  mixer: THREE.AnimationMixer | null;
  actions: Partial<Record<HumanAnimState, THREE.AnimationAction>>;
  activeActionName: HumanAnimState | null;
  humanEyeSprites: THREE.Sprite[];
  ghostAsset: LoadedMonsterAsset | null;
  ghostBones: DemonRigBones | null;
  ghostEyeSprites: THREE.Sprite[];
  ghostFaceMat: THREE.MeshStandardMaterial | null;
  nameSprite: THREE.Sprite;
  nameTex: THREE.CanvasTexture;
  floorShadowDisc: THREE.Mesh;
  floorShadowMat: THREE.MeshBasicMaterial;
  backDeskShadow: THREE.Mesh;
  backDeskShadowMat: THREE.MeshBasicMaterial;
  shadowEnabled: boolean;
  currentYaw: number;
  yawInitialized: boolean;
}

export interface CutsceneCameraPose {
  x: number;
  y: number;
  z: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  fov: number;
  roll: number;
  /** Smooth 0..1 cinema blend factor (ramps up smoothly at entry, ramps down smoothly at exit -> ZERO snap!). */
  edgeBlend: number;
}

export interface DoppelgangerUpdateParams {
  dtSec: number;
  playerX: number;
  playerZ: number;
  camera: THREE.PerspectiveCamera;
  flashlightOn: boolean;
  audio: HorrorAudioEngine;
}

export interface DoppelgangerDebugTellState {
  stage: HorrorDoppelgangerSnapshot['stage'];
  apparentFakeSide: HorrorDoppelgangerTwinSide | null;
  cyclePhaseSec: number;
  shadowVanished: boolean;
  microGlitchActive: boolean;
  twinACastShadow: boolean;
  twinBCastShadow: boolean;
  twinALit: boolean;
  twinBLit: boolean;
}

const TMP_Q1 = new THREE.Quaternion();
const TMP_Q2 = new THREE.Quaternion();
const TMP_Q3 = new THREE.Quaternion();
const TMP_W_INV = new THREE.Quaternion();
const TMP_P_REL = new THREE.Quaternion();
const TMP_P_INV = new THREE.Quaternion();
const TMP_CAM_FWD = new THREE.Vector3();
const TMP_TO_TWIN = new THREE.Vector3();
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);

/**
 * Applies a character-space Euler delta (`-Z` forward, `+X` right, `+Y` up in `wrapperRoot` space)
 * cleanly ON TOP of the live `AnimationMixer` skeleton pose in O(1) time (NO full 65-bone tree rebuild per call!).
 * Call `wrapperRoot.updateMatrixWorld(true)` ONCE before a top-down chain (`spine -> spine1 -> neck -> head`,
 * `leftUpLeg -> leftLeg`, `leftArm -> leftForeArm`), and pass its inverted world quaternion `wrapperWorldQInv`.
 */
function applyAdditiveCharDelta(
  bone: THREE.Bone | null,
  wrapperWorldQInv: THREE.Quaternion,
  rx: number,
  ry: number,
  rz: number,
): void {
  if (!bone || !bone.parent) return;
  TMP_Q1.identity();
  if (rx !== 0) {
    TMP_Q2.setFromAxisAngle(AXIS_X, rx);
    TMP_Q1.premultiply(TMP_Q2);
  }
  if (rz !== 0) {
    TMP_Q2.setFromAxisAngle(AXIS_Z, rz);
    TMP_Q1.premultiply(TMP_Q2);
  }
  if (ry !== 0) {
    TMP_Q2.setFromAxisAngle(AXIS_Y, ry);
    TMP_Q1.premultiply(TMP_Q2);
  }

  bone.parent.getWorldQuaternion(TMP_P_REL).premultiply(wrapperWorldQInv);
  TMP_P_INV.copy(TMP_P_REL).invert();

  TMP_Q3.copy(TMP_P_INV).multiply(TMP_Q1).multiply(TMP_P_REL).multiply(bone.quaternion);
  bone.quaternion.copy(TMP_Q3);
  bone.updateMatrix();
  bone.updateWorldMatrix(false, false);
}

function findRpmBones(root: THREE.Object3D): RpmBones {
  const b: RpmBones = {
    hips: null,
    spine: null,
    spine1: null,
    spine2: null,
    neck: null,
    head: null,
    leftEye: null,
    rightEye: null,
    leftArm: null,
    leftForeArm: null,
    rightArm: null,
    rightForeArm: null,
    leftUpLeg: null,
    leftLeg: null,
    rightUpLeg: null,
    rightLeg: null,
  };
  root.traverse((obj) => {
    if (!(obj as THREE.Bone).isBone) return;
    const bone = obj as THREE.Bone;
    switch (bone.name) {
      case 'Hips':
        b.hips = bone;
        break;
      case 'Spine':
        b.spine = bone;
        break;
      case 'Spine1':
        b.spine1 = bone;
        break;
      case 'Spine2':
        b.spine2 = bone;
        break;
      case 'Neck':
        b.neck = bone;
        break;
      case 'Head':
        b.head = bone;
        break;
      case 'LeftEye':
        b.leftEye = bone;
        break;
      case 'RightEye':
        b.rightEye = bone;
        break;
      case 'LeftArm':
        b.leftArm = bone;
        break;
      case 'LeftForeArm':
        b.leftForeArm = bone;
        break;
      case 'RightArm':
        b.rightArm = bone;
        break;
      case 'RightForeArm':
        b.rightForeArm = bone;
        break;
      case 'LeftUpLeg':
        b.leftUpLeg = bone;
        break;
      case 'LeftLeg':
        b.leftLeg = bone;
        break;
      case 'RightUpLeg':
        b.rightUpLeg = bone;
        break;
      case 'RightLeg':
        b.rightLeg = bone;
        break;
    }
  });
  return b;
}

function findDemonBones(root: THREE.Object3D): DemonRigBones {
  const bones: DemonRigBones = {
    hips: null,
    spine: null,
    head: null,
    armL: null,
    armR: null,
    legL: null,
    legR: null,
  };
  root.traverse((obj) => {
    if (!(obj as THREE.Bone).isBone) return;
    const b = obj as THREE.Bone;
    switch (b.name) {
      case 'Hips':
        bones.hips = b;
        break;
      case 'Spine':
        bones.spine = b;
        break;
      case 'Head':
        bones.head = b;
        break;
      case 'ArmL':
        bones.armL = b;
        break;
      case 'ArmR':
        bones.armR = b;
        break;
      case 'LegL':
        bones.legL = b;
        break;
      case 'LegR':
        bones.legR = b;
        break;
    }
  });
  return bones;
}

/** Strips horizontal X/Z root motion from a mocap walk clip while preserving natural vertical hip bob! */
function makeInPlaceClip(clip: THREE.AnimationClip): THREE.AnimationClip {
  const out = clip.clone();
  for (const track of out.tracks) {
    if (track.name === 'Hips.position' || track.name.endsWith('.Hips.position')) {
      const vals = track.values;
      if (vals.length >= 3) {
        const baseX = vals[0]!;
        const baseZ = vals[2]!;
        for (let i = 0; i < vals.length; i += 3) {
          vals[i] = baseX;
          vals[i + 2] = baseZ;
        }
      }
    }
  }
  return out;
}

function createCrimsonEyeGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0.0, 'rgba(255, 240, 240, 1.0)');
  grad.addColorStop(0.24, 'rgba(255, 36, 48, 0.98)');
  grad.addColorStop(0.58, 'rgba(225, 10, 24, 0.58)');
  grad.addColorStop(1.0, 'rgba(160, 0, 12, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft realistic contact-shadow & flashlight silhouette projection texture for seated twins! */
function createSoftShadowTexture(humanSilhouette: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);

  if (humanSilhouette) {
    // Soft head + shoulders silhouette projected onto white Row 2 tabletop behind chair when lit by flashlight!
    const torso = ctx.createRadialGradient(64, 84, 8, 64, 84, 48);
    torso.addColorStop(0.0, 'rgba(4, 7, 14, 0.88)');
    torso.addColorStop(0.55, 'rgba(6, 10, 18, 0.62)');
    torso.addColorStop(1.0, 'rgba(6, 10, 18, 0.0)');
    ctx.fillStyle = torso;
    ctx.beginPath();
    ctx.ellipse(64, 86, 46, 36, 0, 0, Math.PI * 2);
    ctx.fill();

    const head = ctx.createRadialGradient(64, 38, 4, 64, 38, 25);
    head.addColorStop(0.0, 'rgba(4, 7, 14, 0.9)');
    head.addColorStop(0.6, 'rgba(6, 10, 18, 0.6)');
    head.addColorStop(1.0, 'rgba(6, 10, 18, 0.0)');
    ctx.fillStyle = head;
    ctx.beginPath();
    ctx.ellipse(64, 38, 22, 26, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 58);
    grad.addColorStop(0.0, 'rgba(4, 7, 14, 0.82)');
    grad.addColorStop(0.58, 'rgba(6, 10, 18, 0.44)');
    grad.addColorStop(1.0, 'rgba(6, 10, 18, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTwinNametagTexture(label: string, accentHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 460;
  c.height = 84;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);

  ctx.fillStyle = 'rgba(7, 10, 20, 0.84)';
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(14, 14, c.width - 28, 56, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.arc(42, 42, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 23px Inter, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 62, 43, c.width - 84);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createOvertimeLaptopProp(codeLines: readonly string[]): OvertimeLaptopRig {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.35 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.018, 0.25), bodyMat);
  base.position.y = 0.009;
  g.add(base);

  const kb = new THREE.Mesh(
    new THREE.PlaneGeometry(0.31, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 }),
  );
  kb.rotation.x = -Math.PI / 2;
  kb.position.set(0, 0.019, 0.02);
  g.add(kb);

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#07111e';
  ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('VIETPRODEV · CA DEM OT', 14, 24);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '12px monospace';
  codeLines.forEach((line, idx) => {
    ctx.fillStyle = idx >= 2 ? '#7dd3fc' : '#94a3b8';
    ctx.fillText(line, 14, 48 + idx * 22);
  });
  const screenTex = new THREE.CanvasTexture(c);
  screenTex.colorSpace = THREE.SRGBColorSpace;

  const screenMat = new THREE.MeshBasicMaterial({ map: screenTex, color: 0xffffff });
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.016, -0.12);
  lidPivot.rotation.x = -0.24;
  const lidBack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.23, 0.01), bodyMat);
  lidBack.position.set(0, 0.115, 0);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.2), screenMat);
  screen.position.set(0, 0.115, 0.007);
  lidPivot.add(lidBack, screen);
  g.add(lidPivot);
  return { group: g, screenMat };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** C² quintic smootherstep for movie-grade zero-jerk acceleration curves. */
function smootherstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * c * (c * (c * 6 - 15) + 10);
}

function evalCatmullRom1D(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function evalCatmullRom3D(
  pts: ReadonlyArray<readonly [number, number, number]>,
  u: number,
): [number, number, number] {
  const n = pts.length;
  if (n === 0) return [0, 0, 0];
  if (n === 1) return [pts[0]![0], pts[0]![1], pts[0]![2]];
  const scaled = Math.max(0, Math.min(1, u)) * (n - 1);
  const seg = Math.min(n - 2, Math.floor(scaled));
  const localT = scaled - seg;
  const p0 = pts[Math.max(0, seg - 1)]!;
  const p1 = pts[seg]!;
  const p2 = pts[Math.min(n - 1, seg + 1)]!;
  const p3 = pts[Math.min(n - 1, seg + 2)]!;
  return [
    evalCatmullRom1D(p0[0], p1[0], p2[0], p3[0], localT),
    evalCatmullRom1D(p0[1], p1[1], p2[1], p3[1], localT),
    evalCatmullRom1D(p0[2], p1[2], p2[2], p3[2], localT),
  ];
}

function slerpAngle(current: number, target: number, alpha: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.max(0, Math.min(1, alpha));
}

/**
 * Evaluates a C¹-smooth Catmull-Rom curve over 2D waypoints with arc-length-weighted segment timing
 * so Anh Hoàng Tuấn #2 walks smoothly around the doorway & desk aisle with zero sharp corner snaps!
 */
function sampleSmoothWalkPath(
  pts: ReadonlyArray<{ x: number; z: number }>,
  u: number,
): { x: number; z: number; yaw: number; moving: boolean } {
  if (pts.length === 0) return { x: 0, z: 0, yaw: 0, moving: false };
  if (pts.length === 1) return { x: pts[0]!.x, z: pts[0]!.z, yaw: 0, moving: false };

  const segLens: number[] = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = Math.hypot(pts[i + 1]!.x - pts[i]!.x, pts[i + 1]!.z - pts[i]!.z);
    segLens.push(Math.max(0.01, d));
    total += Math.max(0.01, d);
  }
  const clamped = Math.max(0, Math.min(1, u));
  let dist = clamped * total;
  let seg = segLens.length - 1;
  let f = 1;
  for (let i = 0; i < segLens.length; i++) {
    const len = segLens[i]!;
    if (dist <= len || i === segLens.length - 1) {
      seg = i;
      f = len > 1e-4 ? Math.max(0, Math.min(1, dist / len)) : 1;
      break;
    }
    dist -= len;
  }

  const p0 = pts[Math.max(0, seg - 1)]!;
  const p1 = pts[seg]!;
  const p2 = pts[Math.min(pts.length - 1, seg + 1)]!;
  const p3 = pts[Math.min(pts.length - 1, seg + 2)]!;

  const x = evalCatmullRom1D(p0.x, p1.x, p2.x, p3.x, f);
  const z = evalCatmullRom1D(p0.z, p1.z, p2.z, p3.z, f);
  const fNext = Math.min(1, f + 0.03);
  const xNext = evalCatmullRom1D(p0.x, p1.x, p2.x, p3.x, fNext);
  const zNext = evalCatmullRom1D(p0.z, p1.z, p2.z, p3.z, fNext);
  const dx = xNext - x;
  const dz = zNext - z;
  const yaw = Math.hypot(dx, dz) > 1e-4 ? Math.atan2(-dx, -dz) : Math.atan2(-(p2.x - p1.x), -(p2.z - p1.z));

  return { x, z, yaw, moving: clamped < 0.96 };
}

/**
 * Renders the redesigned Floor 2 Seated Doppelgänger Observation Trial & Double-Ghost Plot Twist:
 * 1. `OBSERVING_ONE`: Only Anh Hoàng Tuấn #1 (`twinA`) sits on real Chair `cl2-row1-ch1` (`X=3.75, Z=11.38`,
 *    visually LEFT when facing Row 1 desks) calmly typing on Laptop A (`X=3.75, Z=10.86`).
 *    NO cutscene triggers until player steps INSIDE Phòng học Tầng 2 (`Z >= 9.35`) and NO pre-SMS!
 * 2. `CUTSCENE`: Camera stays strictly INSIDE Phòng học Tầng 2; Anh Hoàng Tuấn #2 (`twinB`) walks right
 *    through the open classroom door, down the clear west aisle, and sits smoothly onto real Chair
 *    `cl2-row1-ch0` (`X=2.40, Z=11.38`, visually RIGHT) to type at Laptop B (`X=2.40, Z=10.86`)!
 * 3. `INVESTIGATING`: BOTH remain SEATED typing at their laptops! The imposter exhibits 3 subtle,
 *    hard-to-spot tells over an `11.5s` cycle:
 *    - Flashlight shadow vanishing (`1.4..3.5s`): shining phone flashlight on him briefly makes his shadow disappear!
 *    - Quiet 3D localized spatial anomaly audio (`5.8s`): faint eerie breath or phantom rapid keystrokes while his hands pause!
 *    - Brief 1.3s micro-expression (`8.8..10.1s`): 14° subtle head peek + faint dark-red pupil glint + 0.38s laptop screen glitch!
 * 4. `TWIST_REVEAL`: BOTH rise slowly out of their chairs, morph into 2 laughing Red-Eyed Ghosts, and dissolve!
 */
export class HorrorDoppelgangerView {
  private readonly scene: THREE.Scene;
  private readonly assets: HorrorAssetManager;
  private readonly rootGroup = new THREE.Group();
  private readonly eyeGlowTex: THREE.CanvasTexture;
  private readonly floorShadowTex: THREE.CanvasTexture;
  private readonly deskShadowTex: THREE.CanvasTexture;
  private smileFaceTex: THREE.Texture | null = null;
  private hoodieDiffuseTex: THREE.Texture | null = null;

  private animClips: Partial<Record<HumanAnimState, THREE.AnimationClip>> = {};
  private readonly twinA: TwinEntityRig;
  private readonly twinB: TwinEntityRig;
  private readonly laptopA: OvertimeLaptopRig;
  private readonly laptopB: OvertimeLaptopRig;

  // Single permanent shared scene-root PointLight (down from 5 -> ZERO shader recompiles & 5x lighter shading!)
  private readonly doppelLight = new THREE.PointLight(0xd4e6ff, 0, 8.2, 1.45);

  private loaded = false;
  private disposed = false;
  private animClockSec = 0;
  private debugCycleTimeSec: number | null = null;
  private lastSnap: HorrorDoppelgangerSnapshot | null = null;
  private activeFloor: HorrorFloor = 1;
  private cutsceneProgress = 0;
  private localStageTimeSec = 0;
  private lastStageName: HorrorDoppelgangerSnapshot['stage'] = 'IDLE';
  private lastAudioCycleIdx = -1;
  private playedTwistLaugh = false;
  private lastDebugState: DoppelgangerDebugTellState = {
    stage: 'IDLE',
    apparentFakeSide: null,
    cyclePhaseSec: 0,
    shadowVanished: false,
    microGlitchActive: false,
    twinACastShadow: true,
    twinBCastShadow: true,
    twinALit: false,
    twinBLit: false,
  };

  constructor(scene: THREE.Scene, assets: HorrorAssetManager) {
    this.scene = scene;
    this.assets = assets;
    this.eyeGlowTex = createCrimsonEyeGlowTexture();
    this.floorShadowTex = createSoftShadowTexture(false);
    this.deskShadowTex = createSoftShadowTexture(true);

    this.rootGroup.name = 'horror_f2_doppelganger_root';
    this.rootGroup.visible = false;
    this.scene.add(this.rootGroup);

    this.doppelLight.castShadow = false;
    this.scene.add(this.doppelLight);

    // Facing Row 1 desks (+Z): X=3.75 (`twinA`) is on player's LEFT ("Bàn Trái"); X=2.40 (`twinB`) is on player's RIGHT ("Bàn Phải")!
    this.twinA = this.createTwinRig('A', 'Anh Hoàng Tuấn (Bàn Trái)', '#38bdf8');
    this.twinB = this.createTwinRig('B', 'Anh Hoàng Tuấn (Bàn Phải)', '#f59e0b');
    this.rootGroup.add(this.twinA.root, this.twinB.root);

    const fy = HORROR_FLOOR_ELEVATION[2];
    const lpA = HORROR_CONFIG.doppelganger.laptopAPos;
    const lpB = HORROR_CONFIG.doppelganger.laptopBPos;

    this.laptopA = createOvertimeLaptopProp([
      'const shift = "02:16 AM";',
      'fixFrontendBuild();',
      'status: compiling...',
      'branch: hotfix/sev1',
    ]);
    this.laptopA.group.position.set(lpA.x, fy + lpA.yOffset, lpA.z);
    this.laptopA.group.rotation.y = 0;

    this.laptopB = createOvertimeLaptopProp([
      'const shift = "02:16 AM";',
      'fixFrontendBuild();',
      'status: syncing...',
      'branch: hotfix/sev1',
    ]);
    this.laptopB.group.position.set(lpB.x, fy + lpB.yOffset, lpB.z);
    this.laptopB.group.rotation.y = 0;

    this.rootGroup.add(this.laptopA.group, this.laptopB.group);
  }

  public setWarmupVisible(visible: boolean): void {
    this.rootGroup.visible = visible;
    this.twinA.root.visible = visible;
    this.twinA.humanHolder.visible = visible;
    this.twinA.ghostHolder.visible = visible;
    this.twinB.root.visible = visible;
    this.twinB.humanHolder.visible = visible;
    this.twinB.ghostHolder.visible = visible;
  }

  public setDebugCycleTime(sec: number | null): void {
    this.debugCycleTimeSec = sec;
  }

  public getDebugTellState(): DoppelgangerDebugTellState {
    return { ...this.lastDebugState };
  }

  private createTwinRig(side: HorrorDoppelgangerTwinSide, label: string, accentHex: string): TwinEntityRig {
    const root = new THREE.Group();
    root.name = `horror_doppel_twin_${side}`;
    root.visible = false;

    const humanHolder = new THREE.Group();
    const ghostHolder = new THREE.Group();
    ghostHolder.visible = false;
    root.add(humanHolder, ghostHolder);

    const nameTex = makeTwinNametagTexture(label, accentHex);
    const nameMat = new THREE.SpriteMaterial({
      map: nameTex,
      transparent: true,
      depthTest: true,
    });
    const nameSprite = new THREE.Sprite(nameMat);
    nameSprite.position.set(0, 1.56, 0);
    nameSprite.scale.set(0.56, 0.102, 1);
    nameSprite.visible = false;
    root.add(nameSprite);

    // Subtle grounded contact shadow under chair/feet (vanishes on imposter during flashlight shadow-vanish tell!)
    const floorShadowMat = new THREE.MeshBasicMaterial({
      map: this.floorShadowTex,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    const floorShadowDisc = new THREE.Mesh(new THREE.CircleGeometry(0.46, 20), floorShadowMat);
    floorShadowDisc.rotation.x = -Math.PI / 2;
    floorShadowDisc.position.set(0, 0.018, 0.06);
    root.add(floorShadowDisc);

    // Flashlight-projected human silhouette onto the bright white Row 2 tabletop (`Z = 11.72..12.30, Y = 4.15`) directly behind each chair!
    const backDeskShadowMat = new THREE.MeshBasicMaterial({
      map: this.deskShadowTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const backDeskShadow = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.56), backDeskShadowMat);
    backDeskShadow.rotation.x = -Math.PI / 2;
    backDeskShadow.position.set(0, 0.758, 0.62);
    root.add(backDeskShadow);

    return {
      side,
      root,
      humanHolder,
      ghostHolder,
      humanAsset: null,
      humanMeshes: [],
      rpmBones: null,
      mixer: null,
      actions: {},
      activeActionName: null,
      humanEyeSprites: [],
      ghostAsset: null,
      ghostBones: null,
      ghostEyeSprites: [],
      ghostFaceMat: null,
      nameSprite,
      nameTex,
      floorShadowDisc,
      floorShadowMat,
      backDeskShadow,
      backDeskShadowMat,
      shadowEnabled: true,
      currentYaw: 0,
      yawInitialized: false,
    };
  }

  public async preloadModels(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;

    const [
      humanA,
      humanB,
      ghostA,
      ghostB,
      smileTex,
      hoodieTex,
      idleClips,
      idleVarClips,
      walkClips,
      talkClips,
    ] = await Promise.all([
      this.assets.loadMonster('/horror/models/coworker-tuan.glb', 1.74),
      this.assets.loadMonster('/horror/models/coworker-tuan.glb', 1.74),
      this.assets.loadMonster('/horror/models/red-eyed-demon.glb', 1.88),
      this.assets.loadMonster('/horror/models/red-eyed-demon.glb', 1.88),
      this.assets.loadTexture('/horror/textures/vn-ghost-smile-face.png').catch(() => null),
      this.assets.loadTexture('/horror/textures/coworker-tuan-diffuse.webp').catch(() => null),
      this.assets.loadAnimations('/horror/models/anim-m-idle.glb'),
      this.assets.loadAnimations('/horror/models/anim-m-idle-var.glb'),
      this.assets.loadAnimations('/horror/models/anim-m-walk.glb'),
      this.assets.loadAnimations('/horror/models/anim-m-talk.glb'),
    ]);

    if (this.disposed) return;

    if (smileTex) {
      smileTex.flipY = false;
      smileTex.colorSpace = THREE.SRGBColorSpace;
      smileTex.needsUpdate = true;
      this.smileFaceTex = smileTex;
    }
    if (hoodieTex) {
      hoodieTex.flipY = false;
      hoodieTex.colorSpace = THREE.SRGBColorSpace;
      hoodieTex.needsUpdate = true;
      this.hoodieDiffuseTex = hoodieTex;
    }

    if (idleClips[0]) this.animClips.idle = idleClips[0];
    if (idleVarClips[0]) this.animClips.idleVar = idleVarClips[0];
    if (walkClips[0]) this.animClips.walk = makeInPlaceClip(walkClips[0]);
    if (talkClips[0]) this.animClips.talk = talkClips[0];

    if (humanA) this.bindHumanModel(this.twinA, humanA);
    if (humanB) this.bindHumanModel(this.twinB, humanB);
    if (ghostA) this.bindGhostModel(this.twinA, ghostA);
    if (ghostB) this.bindGhostModel(this.twinB, ghostB);
  }

  private bindHumanModel(rig: TwinEntityRig, asset: LoadedMonsterAsset): void {
    rig.humanMeshes = [];
    asset.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      // Enable real SpotLight shadow casting on both twins so shining the phone flashlight tests their shadow!
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      rig.humanMeshes.push(mesh);

      const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const converted = srcMats.map((m) => {
        const old = m as THREE.MeshStandardMaterial;
        const diffuse = this.hoodieDiffuseTex ?? old?.map ?? null;
        const normalMap = old?.normalMap ?? null;
        const std = new THREE.MeshStandardMaterial({
          map: diffuse,
          normalMap,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughness: 0.72,
          metalness: 0.04,
          emissiveMap: diffuse,
          emissive: new THREE.Color(0x283244),
          emissiveIntensity: 0.2,
        });
        std.needsUpdate = true;
        return std;
      });
      mesh.material = Array.isArray(mesh.material) ? converted : converted[0]!;
    });

    asset.scene.rotation.y = Math.PI;
    rig.humanHolder.add(asset.scene);
    rig.humanAsset = asset;
    rig.rpmBones = findRpmBones(asset.scene);

    const mixer = new THREE.AnimationMixer(asset.scene);
    rig.mixer = mixer;
    for (const [key, clip] of Object.entries(this.animClips) as Array<
      [HumanAnimState, THREE.AnimationClip | undefined]
    >) {
      if (!clip) continue;
      const action = mixer.clipAction(clip);
      action.setLoop(THREE.LoopRepeat, Infinity);
      rig.actions[key] = action;
    }
    this.switchHumanAction(rig, 'idle', 0);

    // Subtle dark-red pupil glint sprites mounted onto LeftEye & RightEye (small & subdued for hard-to-spot tell!)
    const eyeBones = [rig.rpmBones.leftEye, rig.rpmBones.rightEye].filter((b): b is THREE.Bone => b !== null);
    if (eyeBones.length > 0) {
      for (const eyeBone of eyeBones) {
        const mat = new THREE.SpriteMaterial({
          map: this.eyeGlowTex,
          color: 0xdc1d32,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const sp = new THREE.Sprite(mat);
        sp.position.set(0, 0, 0.036);
        sp.scale.set(0.044, 0.036, 1);
        sp.frustumCulled = false;
        eyeBone.add(sp);
        rig.humanEyeSprites.push(sp);
      }
    } else if (rig.rpmBones.head) {
      for (const sx of [-0.032, 0.032]) {
        const mat = new THREE.SpriteMaterial({
          map: this.eyeGlowTex,
          color: 0xdc1d32,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const sp = new THREE.Sprite(mat);
        sp.position.set(sx, 0.088, 0.118);
        sp.scale.set(0.044, 0.036, 1);
        sp.frustumCulled = false;
        rig.rpmBones.head.add(sp);
        rig.humanEyeSprites.push(sp);
      }
    }
  }

  private switchHumanAction(rig: TwinEntityRig, name: HumanAnimState, fadeSec = 0.25): void {
    const target = rig.actions[name] ?? rig.actions.idle;
    if (!target) return;
    if (rig.activeActionName === name) return;
    const prev = rig.activeActionName ? rig.actions[rig.activeActionName] : undefined;
    rig.activeActionName = name;
    target.reset();
    target.enabled = true;
    target.setEffectiveWeight(1);
    target.play();
    if (prev && prev !== target && fadeSec > 0) {
      prev.crossFadeTo(target, fadeSec, false);
    } else if (prev && prev !== target) {
      prev.stop();
    }
  }

  private bindGhostModel(rig: TwinEntityRig, asset: LoadedMonsterAsset): void {
    let faceMat: THREE.MeshStandardMaterial | null = null;
    asset.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => m.clone());
      } else if (mesh.material) {
        mesh.material = mesh.material.clone();
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std && 'roughness' in std) {
          if (std.name === 'VietnameseCorpseFaceMat') {
            std.color.setHex(0xd8dde8);
            std.roughness = 0.68;
            std.transparent = true;
            std.depthWrite = false;
            if (this.smileFaceTex) {
              std.map = this.smileFaceTex;
              std.emissiveMap = this.smileFaceTex;
            } else if (std.map) {
              std.emissiveMap = std.map;
            }
            std.emissive = new THREE.Color(0xe6b8c4);
            std.emissiveIntensity = 0.56;
            faceMat = std;
          } else {
            std.color.setHex(0xe2e6f0);
            std.roughness = 0.82;
            if (std.map) {
              std.emissiveMap = std.map;
              std.emissive = new THREE.Color(0x7c5a6c);
              std.emissiveIntensity = 0.28;
            }
          }
          std.needsUpdate = true;
        }
      }
    });

    asset.scene.rotation.y = Math.PI;
    rig.ghostHolder.add(asset.scene);
    rig.ghostAsset = asset;
    rig.ghostFaceMat = faceMat;
    rig.ghostBones = findDemonBones(asset.scene);

    if (rig.ghostBones.head) {
      const coreGeo = new THREE.SphereGeometry(0.0085, 10, 8);
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xff3b4c });
      for (const sx of [-0.025, 0.025]) {
        const core = new THREE.Mesh(coreGeo, coreMat);
        core.position.set(sx, 0.136, 0.119);
        rig.ghostBones.head.add(core);

        const halo = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this.eyeGlowTex,
            color: 0xff1e34,
            transparent: true,
            opacity: 0.98,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        halo.position.set(sx, 0.136, 0.132);
        halo.scale.set(0.082, 0.066, 1);
        rig.ghostBones.head.add(halo);
        rig.ghostEyeSprites.push(halo);
      }
    }
  }

  public sync(snap: HorrorDoppelgangerSnapshot | undefined, activeFloor: HorrorFloor): void {
    this.activeFloor = activeFloor;
    this.lastSnap = snap ?? null;
    const nextStage = snap?.stage ?? 'IDLE';
    if (nextStage !== this.lastStageName) {
      this.lastStageName = nextStage;
      this.localStageTimeSec = (snap?.stageElapsedMs ?? 0) / 1000;
      this.lastAudioCycleIdx = -1;
      this.playedTwistLaugh = false;
    } else if (snap) {
      const srvSec = snap.stageElapsedMs / 1000;
      if (Math.abs(srvSec - this.localStageTimeSec) > 0.45) {
        this.localStageTimeSec = srvSec;
      }
    }
  }

  public isCutsceneActive(): boolean {
    return this.activeFloor === 2 && this.lastSnap?.stage === 'CUTSCENE';
  }

  public isTwistActive(): boolean {
    return this.activeFloor === 2 && this.lastSnap?.stage === 'TWIST_REVEAL';
  }

  /**
   * Movie-grade continuous Catmull-Rom cinema camera rail strictly INSIDE Phòng học Tầng 2 (`Z >= 9.52`)!
   * ZERO hard cut at `u = 0.36`: smoothly pans from the classroom doorway as Anh Hoàng Tuấn #2 steps in,
   * tracks him along the west aisle, and settles into a clean two-shot framing BOTH seated twins at Row 1!
   */
  public getCutsceneCameraPose(): CutsceneCameraPose | null {
    if (!this.isCutsceneActive()) return null;
    const fy = HORROR_FLOOR_ELEVATION[2];
    const u = Math.max(0, Math.min(1, this.cutsceneProgress));
    const s = smootherstep(u);

    const camPts: ReadonlyArray<readonly [number, number, number]> = [
      [1.86, fy + 1.56, 9.84],
      [1.72, fy + 1.55, 9.74],
      [2.16, fy + 1.54, 9.64],
      [2.82, fy + 1.52, 9.58],
    ];
    const lookPts: ReadonlyArray<readonly [number, number, number]> = [
      [0.82, fy + 1.32, 9.05],
      [1.08, fy + 1.26, 10.02],
      [2.24, fy + 1.16, 10.95],
      [3.08, fy + 1.08, 11.34],
    ];

    const [cx, cy, cz] = evalCatmullRom3D(camPts, s);
    const [lx, ly, lz] = evalCatmullRom3D(lookPts, s);
    const breatheY = Math.sin(this.animClockSec * 1.9) * 0.008;
    const breatheX = Math.cos(this.animClockSec * 1.2) * 0.006;

    // Smooth entry/exit blend ramps (0..0.14 in, 0.86..1.0 out) so camera NEVER snaps!
    const blendIn = smootherstep(u / 0.14);
    const blendOut = smootherstep((1 - u) / 0.14);
    const edgeBlend = Math.min(blendIn, blendOut);

    return {
      x: cx + breatheX,
      y: cy + breatheY,
      z: cz,
      lookX: lx,
      lookY: ly,
      lookZ: lz,
      fov: lerp(64, 58, Math.sin(s * Math.PI)),
      roll: Math.sin(s * Math.PI) * 0.014,
      edgeBlend,
    };
  }

  /**
   * Movie-grade slow cinema dolly push-in during `TWIST_REVEAL` framing BOTH seated Anh Hoàng Tuấn rising
   * out of their chairs and morphing into 2 laughing Red-Eyed Ghosts (ZERO ghost text subtitles!).
   */
  public getTwistCameraPose(): CutsceneCameraPose | null {
    if (!this.isTwistActive()) return null;
    const fy = HORROR_FLOOR_ELEVATION[2];
    const totalDur = Math.max(0.5, HORROR_CONFIG.doppelganger.twistDurationMs / 1000);
    const u = Math.max(0, Math.min(1, this.localStageTimeSec / totalDur));
    const push = smootherstep(Math.min(1, u / 0.72));

    // Keep camera cleanly back (`Z = 9.42 -> 9.68`) so BOTH floating ghosts' glowing smiling faces fit inside the 2.35:1 cinema frame!
    const cx = lerp(3.04, 3.07, push) + Math.sin(this.animClockSec * 2.4) * 0.012;
    const cy = fy + lerp(1.56, 1.62, push) + Math.sin(this.animClockSec * 3.4) * 0.008;
    const cz = lerp(9.42, 9.68, push);

    const morphShake = u > 0.14 && u < 0.78 ? Math.sin(this.animClockSec * 22) * 0.014 : 0;
    const blendIn = smootherstep(u / 0.12);
    const blendOut = smootherstep((1 - u) / 0.16);

    return {
      x: cx,
      y: cy,
      z: cz,
      lookX: 3.07,
      lookY: fy + lerp(1.32, 1.62, push),
      lookZ: 11.36,
      fov: lerp(66, 62, push),
      roll: Math.sin(this.animClockSec * 2.0) * 0.016 + morphShake,
      edgeBlend: Math.min(blendIn, blendOut),
    };
  }

  private setRigCastShadow(rig: TwinEntityRig, enabled: boolean): void {
    if (rig.shadowEnabled === enabled) return;
    rig.shadowEnabled = enabled;
    for (const m of rig.humanMeshes) {
      m.castShadow = enabled;
    }
  }

  /** Measures how directly the player's active phone flashlight beam illuminates a seated twin (0..1). */
  private computeFlashlightLitFactor(
    camera: THREE.PerspectiveCamera,
    flashlightOn: boolean,
    tx: number,
    ty: number,
    tz: number,
  ): number {
    if (!flashlightOn) return 0;
    TMP_TO_TWIN.set(tx - camera.position.x, ty - camera.position.y, tz - camera.position.z);
    const dist = TMP_TO_TWIN.length();
    if (dist < 0.35 || dist > 5.8) return 0;
    TMP_TO_TWIN.divideScalar(dist);
    TMP_CAM_FWD.set(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
    const dot = TMP_TO_TWIN.dot(TMP_CAM_FWD);
    if (dot < 0.72) return 0;
    const cone = Math.min(1, (dot - 0.72) / 0.2);
    const atten = Math.min(1, (5.8 - dist) / 2.2);
    return cone * atten;
  }

  public update(params: DoppelgangerUpdateParams): void {
    const { dtSec, playerX, playerZ, camera, flashlightOn, audio } = params;
    const dt = Math.min(0.05, Math.max(0.001, dtSec));
    this.animClockSec += dt;
    this.localStageTimeSec += dt;

    const snap = this.lastSnap;
    if (!snap || this.activeFloor !== 2 || snap.stage === 'IDLE' || snap.stage === 'RESOLVED') {
      this.rootGroup.visible = false;
      this.doppelLight.intensity = 0;
      this.lastDebugState.stage = snap?.stage ?? 'IDLE';
      return;
    }

    this.rootGroup.visible = true;
    const fy = HORROR_FLOOR_ELEVATION[2];
    const cfg = HORROR_CONFIG.doppelganger;
    const elapsedSec = this.localStageTimeSec;

    this.doppelLight.color.setHex(0xd4e6ff);
    this.doppelLight.distance = 8.2;
    this.doppelLight.position.set(2.85, fy + 2.32, 10.18);

    // -------------------------------------------------------------------------
    // 1. OBSERVING_ONE: Only Anh Hoàng Tuấn #1 (Bàn Trái, X=3.75) seated typing!
    // -------------------------------------------------------------------------
    if (snap.stage === 'OBSERVING_ONE' || snap.stage === 'SMS_RECEIVED') {
      this.twinA.root.visible = true;
      this.twinA.humanHolder.visible = true;
      this.twinA.ghostHolder.visible = false;
      this.twinA.nameSprite.visible = false;
      this.twinA.root.scale.setScalar(1);
      this.twinA.root.position.set(cfg.initialSinglePos.x, fy, cfg.initialSinglePos.z);
      this.twinA.root.rotation.y = cfg.initialSinglePos.yaw;
      this.twinA.currentYaw = cfg.initialSinglePos.yaw;
      this.twinA.yawInitialized = true;
      this.twinA.humanHolder.position.set(0, -0.42, 0.02);
      this.setRigCastShadow(this.twinA, true);
      this.twinA.floorShadowDisc.visible = true;
      this.twinA.floorShadowMat.opacity = 0.56;
      const litA = this.computeFlashlightLitFactor(
        camera,
        flashlightOn,
        cfg.initialSinglePos.x,
        fy + 1.08,
        cfg.initialSinglePos.z,
      );
      this.twinA.backDeskShadow.visible = litA > 0.04;
      this.twinA.backDeskShadowMat.opacity = litA * 0.62;

      this.switchHumanAction(this.twinA, 'idle', 0);
      if (this.twinA.mixer) {
        this.twinA.mixer.timeScale = 0.45;
        this.twinA.mixer.update(dt);
      }
      const glanced = playerZ >= 9.35;
      this.applySeatedTypingPostMixer(this.twinA, {
        t: this.animClockSec,
        phaseOffset: 0,
        blend: 1,
        glanceTargetX: glanced ? playerX : null,
        glanceTargetZ: glanced ? playerZ : null,
        glanceStrength: glanced ? 0.5 : 0,
        handsFrozen: false,
        microTiltRad: 0,
        tremorAmp: 0,
      });
      this.setHumanEyeGlow(this.twinA, 0);

      this.twinB.root.visible = false;
      this.laptopA.group.visible = true;
      this.laptopA.screenMat.color.setHex(0xffffff);
      this.laptopB.group.visible = true;
      this.laptopB.screenMat.color.setHex(0x202a3b);
      this.doppelLight.intensity = 3.0;
      this.lastDebugState = {
        stage: snap.stage,
        apparentFakeSide: snap.apparentFakeSide,
        cyclePhaseSec: 0,
        shadowVanished: false,
        microGlitchActive: false,
        twinACastShadow: true,
        twinBCastShadow: true,
        twinALit: litA > 0.05,
        twinBLit: false,
      };
      return;
    }

    // -------------------------------------------------------------------------
    // 2. CUTSCENE (Strictly inside classroom): Twin A stays seated while Twin B
    //    walks through the classroom door, around Row 1 desk, and sits into Chair B!
    // -------------------------------------------------------------------------
    if (snap.stage === 'CUTSCENE') {
      const durSec = cfg.cutsceneDurationMs / 1000;
      const u = Math.max(0, Math.min(1, elapsedSec / Math.max(0.1, durSec)));
      this.cutsceneProgress = u;

      // Twin A remains calmly seated at Bàn Trái (X=3.75, Z=11.38), glancing subtly at Twin B walking in!
      this.twinA.root.visible = true;
      this.twinA.humanHolder.visible = true;
      this.twinA.ghostHolder.visible = false;
      this.twinA.nameSprite.visible = false;
      this.twinA.root.scale.setScalar(1);
      this.twinA.root.position.set(cfg.twinAPos.x, fy, cfg.twinAPos.z);
      this.twinA.root.rotation.y = cfg.twinAPos.yaw;
      this.twinA.humanHolder.position.set(0, -0.42, 0.02);
      this.setRigCastShadow(this.twinA, true);
      this.twinA.floorShadowDisc.visible = true;
      this.twinA.floorShadowMat.opacity = 0.56;
      this.twinA.backDeskShadow.visible = false;

      this.switchHumanAction(this.twinA, 'idle', 0);
      if (this.twinA.mixer) {
        this.twinA.mixer.timeScale = 0.45;
        this.twinA.mixer.update(dt);
      }

      // Twin B walks along smooth Catmull-Rom classroom path (`u = 0..0.80`), then sits smoothly into Chair B (`0.80..1.00`)!
      const walkU = Math.min(1, u / 0.8);
      const sitBlend = u > 0.8 ? smootherstep((u - 0.8) / 0.2) : 0;
      const bSample = sampleSmoothWalkPath(cfg.cutsceneWaypoints, smootherstep(walkU));

      this.applySeatedTypingPostMixer(this.twinA, {
        t: this.animClockSec,
        phaseOffset: 0,
        blend: 1,
        glanceTargetX: u > 0.25 && u < 0.88 ? bSample.x : null,
        glanceTargetZ: u > 0.25 && u < 0.88 ? bSample.z : null,
        glanceStrength: u > 0.25 && u < 0.88 ? 0.65 : 0,
        handsFrozen: u > 0.35 && u < 0.82,
        microTiltRad: 0,
        tremorAmp: 0,
      });
      this.setHumanEyeGlow(this.twinA, 0);

      this.twinB.root.visible = true;
      this.twinB.humanHolder.visible = true;
      this.twinB.ghostHolder.visible = false;
      this.twinB.nameSprite.visible = false;
      this.twinB.root.scale.setScalar(1);
      this.twinB.root.position.set(bSample.x, fy, bSample.z);
      this.setRigCastShadow(this.twinB, true);
      this.twinB.floorShadowDisc.visible = true;
      this.twinB.floorShadowMat.opacity = 0.56;
      this.twinB.backDeskShadow.visible = false;

      const bTargetYaw = walkU < 0.96 ? bSample.yaw : cfg.twinBPos.yaw;
      this.twinB.currentYaw = this.twinB.yawInitialized
        ? slerpAngle(this.twinB.currentYaw, bTargetYaw, dt * 8.5)
        : bTargetYaw;
      this.twinB.yawInitialized = true;
      this.twinB.root.rotation.y = this.twinB.currentYaw;
      this.twinB.humanHolder.position.set(0, -0.42 * sitBlend, 0.02 * sitBlend);

      const isWalking = walkU < 0.96;
      this.switchHumanAction(this.twinB, isWalking ? 'walk' : 'idle', 0.22);
      if (this.twinB.mixer) {
        this.twinB.mixer.timeScale = isWalking ? 1.12 : 0.45;
        this.twinB.mixer.update(dt);
      }
      if (sitBlend > 0.05) {
        this.applySeatedTypingPostMixer(this.twinB, {
          t: this.animClockSec,
          phaseOffset: 2.3,
          blend: sitBlend,
          glanceTargetX: null,
          glanceTargetZ: null,
          glanceStrength: 0,
          handsFrozen: sitBlend < 0.8,
          microTiltRad: 0,
          tremorAmp: 0,
        });
      }
      this.setHumanEyeGlow(this.twinB, 0);

      this.laptopA.group.visible = true;
      this.laptopA.screenMat.color.setHex(0xffffff);
      this.laptopB.group.visible = true;
      this.laptopB.screenMat.color.setHex(sitBlend > 0.5 ? 0xffffff : 0x202a3b);
      this.doppelLight.intensity = 3.6;
      this.lastDebugState.stage = 'CUTSCENE';
      return;
    }

    // -------------------------------------------------------------------------
    // 3. INVESTIGATING: BOTH Twins Stay SEATED Typing at Computers!
    //    Subtle hard-to-spot tells on `apparentFakeSide` over 11.5s cycle:
    //    - Tell 1 (1.4..3.5s): Flashlight shadow vanishes completely when lit!
    //    - Tell 2 (5.8s): Quiet localized 3D breath or phantom typing while hands freeze!
    //    - Tell 3 (8.8..10.1s): Brief 14° subtle peek, faint dark-red pupil glint & 0.38s laptop screen glitch!
    // -------------------------------------------------------------------------
    if (snap.stage === 'INVESTIGATING') {
      this.laptopA.group.visible = true;
      this.laptopB.group.visible = true;
      // Keep fill light balanced (`2.1`) so the player's phone flashlight casts crisp, legible shadows on the Row 2 desk behind them!
      this.doppelLight.intensity = 2.15;

      const cycleLen = cfg.behaviorCycleSec;
      const clockForCycle = this.debugCycleTimeSec ?? this.animClockSec;
      const phase = ((clockForCycle % cycleLen) + cycleLen) % cycleLen;
      const cycleIdx = Math.floor(clockForCycle / cycleLen);

      const inShadowVanishWindow = phase >= 1.4 && phase <= 3.5;
      const inPhantomHandPause = phase >= 5.75 && phase <= 6.6;
      const inMicroGlitch = phase >= 8.8 && phase <= 10.1;
      const inScreenGlitch = phase >= 9.05 && phase <= 9.45;

      let twinALit = false;
      let twinBLit = false;
      let shadowVanishedNow = false;

      const pairs: Array<{
        rig: TwinEntityRig;
        pos: { x: number; z: number; yaw: number };
        laptop: OvertimeLaptopRig;
        phaseOffset: number;
      }> = [
        { rig: this.twinA, pos: cfg.twinAPos, laptop: this.laptopA, phaseOffset: 0 },
        { rig: this.twinB, pos: cfg.twinBPos, laptop: this.laptopB, phaseOffset: 2.3 },
      ];

      for (const { rig, pos, laptop, phaseOffset } of pairs) {
        const isImposter = rig.side === snap.apparentFakeSide;

        rig.root.visible = true;
        rig.humanHolder.visible = true;
        rig.ghostHolder.visible = false;
        rig.nameSprite.visible = true;
        rig.root.scale.setScalar(1);
        rig.root.position.set(pos.x, fy, pos.z);
        rig.root.rotation.y = pos.yaw;
        rig.currentYaw = pos.yaw;
        rig.yawInitialized = true;
        rig.humanHolder.position.set(0, -0.42, 0.02);

        // Flashlight beam check for real shadow vs imposter's periodic shadow-vanishing anomaly!
        const litFactor = this.computeFlashlightLitFactor(camera, flashlightOn, pos.x, fy + 1.08, pos.z);
        if (rig.side === 'A') twinALit = litFactor > 0.08;
        else twinBLit = litFactor > 0.08;

        let shadowPresence = 1.0;
        if (isImposter && inShadowVanishWindow) {
          // Smooth 0.16s eerie edge fade so shadow flickers out cleanly under the flashlight!
          const fadeInOut = Math.min(1, Math.min((phase - 1.4) / 0.16, (3.5 - phase) / 0.16));
          shadowPresence = 1 - fadeInOut;
        }
        const castNow = shadowPresence > 0.25;
        this.setRigCastShadow(rig, castNow);
        if (isImposter && !castNow) shadowVanishedNow = true;

        // Ground contact shadow + flashlight-projected human shadow silhouette on white Row 2 tabletop!
        rig.floorShadowDisc.visible = shadowPresence > 0.03;
        rig.floorShadowMat.opacity = 0.56 * shadowPresence;

        const backOpacity = litFactor * 0.68 * shadowPresence;
        rig.backDeskShadow.visible = backOpacity > 0.02;
        rig.backDeskShadowMat.opacity = backOpacity;
        if (rig.backDeskShadow.visible) {
          // Offset projected shadow subtly along flashlight-to-twin horizontal direction for physical realism!
          const shiftX = Math.max(-0.22, Math.min(0.22, (pos.x - camera.position.x) * 0.18));
          rig.backDeskShadow.position.set(shiftX, 0.758, 0.62);
        }

        // Tell 2: Quiet 3D localized spatial sound anchored at imposter's exact desk once per cycle!
        if (
          isImposter &&
          this.debugCycleTimeSec === null &&
          playerZ >= 9.0 &&
          phase >= 5.8 &&
          phase < 6.4 &&
          cycleIdx !== this.lastAudioCycleIdx
        ) {
          this.lastAudioCycleIdx = cycleIdx;
          const sndPos = { x: pos.x, y: fy + 1.15, z: pos.z };
          if (cycleIdx % 2 === 0) {
            audio.play('typing_phantom', {
              channel: 'sfx',
              volume: 0.38,
              playbackRate: 1.35,
              pos: sndPos,
            });
          } else {
            audio.play('breath_eerie', {
              channel: 'monster',
              volume: 0.34,
              playbackRate: 0.84,
              pos: sndPos,
            });
          }
        }

        // Pose seated computer typing (with subtle micro-expression anomaly on imposter during phase 8.8..10.1s)
        // Use tiny non-zero `timeScale = 0.0001` instead of `0` / `setTime()` so AnimationMixer always runs its
        // normal track-overwrite path every frame while appearing 100% stone-still (zero rotation accumulation!).
        this.switchHumanAction(rig, 'idle', 0.2);
        if (rig.mixer) {
          rig.mixer.timeScale = isImposter && inMicroGlitch ? 0.0001 : 0.45;
          rig.mixer.update(dt);
        }

        let microEnv = 0;
        if (isImposter && inMicroGlitch) {
          microEnv = Math.min(1, Math.min((phase - 8.8) / 0.18, (10.1 - phase) / 0.2));
        }

        this.applySeatedTypingPostMixer(rig, {
          t: this.animClockSec,
          phaseOffset,
          blend: 1,
          glanceTargetX: microEnv > 0.05 ? playerX : null,
          glanceTargetZ: microEnv > 0.05 ? playerZ : null,
          glanceStrength: microEnv * 0.72,
          handsFrozen: isImposter && (inPhantomHandPause || inMicroGlitch),
          microTiltRad: microEnv * 0.24, // Subtle ~14° uncanny sideways tilt (not exaggerated 38°!)
          tremorAmp: microEnv * 0.014,
        });

        // Faint dark-red pupil glint (subdued max 0.36 opacity, NO bright red PointLight beacon!)
        this.setHumanEyeGlow(rig, microEnv * 0.36);

        // Subtle 0.38s laptop screen dark-crimson glitch on imposter's monitor!
        if (isImposter && inScreenGlitch) {
          const flick = Math.sin(this.animClockSec * 44) > 0;
          laptop.screenMat.color.setHex(flick ? 0xb83546 : 0x260c14);
        } else {
          laptop.screenMat.color.setHex(0xffffff);
        }
      }

      this.lastDebugState = {
        stage: 'INVESTIGATING',
        apparentFakeSide: snap.apparentFakeSide,
        cyclePhaseSec: Number(phase.toFixed(2)),
        shadowVanished: shadowVanishedNow,
        microGlitchActive: inMicroGlitch,
        twinACastShadow: this.twinA.shadowEnabled,
        twinBCastShadow: this.twinB.shadowEnabled,
        twinALit,
        twinBLit,
      };
      return;
    }

    // -------------------------------------------------------------------------
    // 4. TWIST_REVEAL: BOTH Seated Twins Rise Slowly Out of Their Chairs,
    //    Morph into 2 Laughing Red-Eyed Ghosts, and Dissolve!
    // -------------------------------------------------------------------------
    if (snap.stage === 'TWIST_REVEAL') {
      this.laptopA.group.visible = true;
      this.laptopB.group.visible = true;
      this.laptopA.screenMat.color.setHex(0x991b1b);
      this.laptopB.screenMat.color.setHex(0x991b1b);

      const morphT = 0.95;
      const dissolveStart = 4.3;
      const totalDur = cfg.twistDurationMs / 1000;
      const morphed = elapsedSec >= morphT;
      if (morphed && !this.playedTwistLaugh) {
        this.playedTwistLaugh = true;
        audio.play('ghost_laugh', {
          channel: 'monster',
          volume: 0.92,
          pos: { x: 3.07, y: fy + 1.4, z: 11.34 },
        });
      }
      const riseT = smootherstep(Math.min(1, elapsedSec / morphT));
      const dissolveFrac =
        elapsedSec > dissolveStart
          ? Math.min(1, (elapsedSec - dissolveStart) / Math.max(0.15, totalDur - dissolveStart))
          : 0;

      const flicker = Math.sin(this.animClockSec * 29) * 0.45 + 0.55;
      this.doppelLight.color.setHex(0xff1c32);
      this.doppelLight.distance = 9.5;
      this.doppelLight.position.set(3.05, fy + 1.95, 10.65);
      this.doppelLight.intensity = (morphed ? 10.5 : 5.4) * (0.78 + 0.22 * flicker) * (1 - dissolveFrac);

      const twins: Array<{
        rig: TwinEntityRig;
        pos: { x: number; z: number; yaw: number };
        phaseOff: number;
      }> = [
        { rig: this.twinA, pos: cfg.twinAPos, phaseOff: 0 },
        { rig: this.twinB, pos: cfg.twinBPos, phaseOff: 1.65 },
      ];

      for (const { rig, pos, phaseOff } of twins) {
        rig.root.visible = dissolveFrac < 0.99;
        rig.nameSprite.visible = false;
        rig.floorShadowDisc.visible = false;
        rig.backDeskShadow.visible = false;
        this.setRigCastShadow(rig, false);

        // Keep both ghosts facing directly North (-Z) toward the player & cinema camera in Phòng học Tầng 2!
        const faceYaw = Math.atan2(-(playerX - pos.x), -(playerZ - pos.z));
        rig.root.rotation.y = morphed ? 0 : slerpAngle(0, faceYaw, riseT);

        if (!morphed) {
          rig.humanHolder.visible = true;
          rig.ghostHolder.visible = false;
          rig.root.scale.setScalar(1);
          rig.humanHolder.position.set(0, -0.42 * (1 - riseT), 0.02 * (1 - riseT));
          rig.root.position.set(pos.x + Math.sin(this.animClockSec * 42 + phaseOff) * 0.018, fy, pos.z);
          this.switchHumanAction(rig, 'idle', 0);
          if (rig.mixer) {
            rig.mixer.timeScale = 0.0001;
            rig.mixer.update(dt);
          }
          const b = rig.rpmBones;
          if (b) {
            rig.humanHolder.updateMatrixWorld(true);
            rig.humanHolder.getWorldQuaternion(TMP_W_INV).invert();
            const conv = Math.sin((this.animClockSec + phaseOff) * 34) * 0.1;
            const seatRemain = 1 - riseT;
            if (seatRemain > 0.02) {
              applyAdditiveCharDelta(b.leftUpLeg, TMP_W_INV, 1.48 * seatRemain, 0, 0);
              applyAdditiveCharDelta(b.leftLeg, TMP_W_INV, -1.46 * seatRemain, 0, 0);
              applyAdditiveCharDelta(b.rightUpLeg, TMP_W_INV, 1.48 * seatRemain, 0, 0);
              applyAdditiveCharDelta(b.rightLeg, TMP_W_INV, -1.46 * seatRemain, 0, 0);
            }
            applyAdditiveCharDelta(b.neck, TMP_W_INV, 0.12, conv, 0.34);
            applyAdditiveCharDelta(b.head, TMP_W_INV, 0.16, conv * 0.8, 0.38);
            applyAdditiveCharDelta(b.leftArm, TMP_W_INV, 0.28, 0, 0.24);
            applyAdditiveCharDelta(b.rightArm, TMP_W_INV, 0.28, 0, -0.24);
          }
          this.setHumanEyeGlow(rig, 0.95);
        } else {
          rig.humanHolder.visible = false;
          rig.ghostHolder.visible = true;
          rig.humanHolder.position.set(0, 0, 0);
          const hoverY =
            fy + 0.06 + Math.sin(this.animClockSec * 4.8 + phaseOff) * 0.05 + dissolveFrac * 0.45;
          rig.root.position.set(pos.x, hoverY, pos.z);
          const scaleXZ = Math.max(0.05, 1.06 * (1 - dissolveFrac * 0.85));
          const scaleY = 1.04 + dissolveFrac * 0.45;
          rig.root.scale.set(scaleXZ, scaleY, scaleXZ);

          this.poseLaughingGhost(rig, this.animClockSec + phaseOff, 1 - dissolveFrac);
        }
      }
      this.lastDebugState.stage = 'TWIST_REVEAL';
    }
  }

  private setHumanEyeGlow(rig: TwinEntityRig, opacity: number): void {
    for (const sp of rig.humanEyeSprites) {
      sp.visible = opacity > 0.01;
      sp.material.opacity = opacity;
    }
  }

  /**
   * Poses the realistic ReadyPlayerMe avatar sitting accurately on Row 1 Chairs (`cl2-row1-ch0/ch1`)
   * with knees bent cleanly at 90°, sneakers flat on floor, and hands typing on the glowing laptop keyboard!
   * Uses ONE `updateMatrixWorld(true)` per twin + O(1) incremental per-bone updates!
   */
  private applySeatedTypingPostMixer(
    rig: TwinEntityRig,
    opts: {
      t: number;
      phaseOffset: number;
      blend: number;
      glanceTargetX: number | null;
      glanceTargetZ: number | null;
      glanceStrength: number;
      handsFrozen: boolean;
      microTiltRad: number;
      tremorAmp: number;
    },
  ): void {
    const b = rig.rpmBones;
    if (!b) return;
    const {
      t,
      phaseOffset,
      blend,
      glanceTargetX,
      glanceTargetZ,
      glanceStrength,
      handsFrozen,
      microTiltRad,
      tremorAmp,
    } = opts;

    rig.humanHolder.updateMatrixWorld(true);
    rig.humanHolder.getWorldQuaternion(TMP_W_INV).invert();

    const tt = t + phaseOffset;
    const typeL = handsFrozen
      ? Math.sin(t * 42) * tremorAmp
      : Math.sin(tt * 9.8) * 0.036 + Math.sin(tt * 15.2) * 0.012;
    const typeR = handsFrozen
      ? Math.cos(t * 46) * tremorAmp
      : Math.sin(tt * 9.8 + 2.2) * 0.036 + Math.cos(tt * 14.1) * 0.012;

    // Legs bent cleanly at 90° sitting flush on chair cushion
    applyAdditiveCharDelta(b.leftUpLeg, TMP_W_INV, 1.48 * blend, 0.07 * blend, 0);
    applyAdditiveCharDelta(b.leftLeg, TMP_W_INV, -1.46 * blend, 0, 0);
    applyAdditiveCharDelta(b.rightUpLeg, TMP_W_INV, 1.48 * blend, -0.07 * blend, 0);
    applyAdditiveCharDelta(b.rightLeg, TMP_W_INV, -1.46 * blend, 0, 0);

    // Subtle seated lean forward toward monitor + calm breathing
    const breathe = handsFrozen ? 0 : Math.sin(tt * 2.1) * 0.014;
    applyAdditiveCharDelta(b.spine, TMP_W_INV, (-0.07 + breathe) * blend, 0, 0);
    applyAdditiveCharDelta(b.spine1, TMP_W_INV, -0.06 * blend, 0, 0);

    // Head looks naturally down at laptop screen, or subtly peeks sideways during micro-expression / arrival
    const headTremor = tremorAmp > 0 ? Math.sin(t * 38) * tremorAmp : 0;
    if (glanceTargetX !== null && glanceTargetZ !== null && glanceStrength > 0.01) {
      const toTargetYaw = Math.max(
        -0.62,
        Math.min(
          0.62,
          Math.atan2(-(glanceTargetX - rig.root.position.x), -(glanceTargetZ - rig.root.position.z)),
        ),
      );
      const pitchLook = lerp(-0.14, 0.03, glanceStrength);
      applyAdditiveCharDelta(
        b.neck,
        TMP_W_INV,
        pitchLook * blend,
        toTargetYaw * 0.42 * glanceStrength * blend,
        microTiltRad * 0.42 * blend,
      );
      applyAdditiveCharDelta(
        b.head,
        TMP_W_INV,
        pitchLook * blend,
        toTargetYaw * 0.58 * glanceStrength * blend,
        (microTiltRad * 0.58 + headTremor) * blend,
      );
    } else {
      applyAdditiveCharDelta(b.neck, TMP_W_INV, -0.14 * blend, 0, microTiltRad * 0.4 * blend);
      applyAdditiveCharDelta(
        b.head,
        TMP_W_INV,
        -0.14 * blend,
        Math.sin(tt * 0.72) * 0.045 * blend,
        (microTiltRad * 0.6 + headTremor) * blend,
      );
    }

    // Arms & forearms reach forward over Row 1 Desk onto laptop keyboard!
    applyAdditiveCharDelta(b.leftArm, TMP_W_INV, (0.56 + typeL) * blend, -0.16 * blend, 0.06 * blend);
    applyAdditiveCharDelta(b.leftForeArm, TMP_W_INV, (0.9 + typeL * 1.35) * blend, -0.18 * blend, 0);
    applyAdditiveCharDelta(b.rightArm, TMP_W_INV, (0.56 + typeR) * blend, 0.16 * blend, -0.06 * blend);
    applyAdditiveCharDelta(b.rightForeArm, TMP_W_INV, (0.9 + typeR * 1.35) * blend, 0.18 * blend, 0);
  }

  private poseLaughingGhost(rig: TwinEntityRig, t: number, visibilityAlpha: number): void {
    const b = rig.ghostBones;
    if (b) {
      const laughBounce = Math.sin(t * 16.5);
      const laughSway = Math.sin(t * 7.2);
      if (b.hips) {
        b.hips.rotation.set(0.05, laughSway * 0.14, 0);
      }
      if (b.spine) {
        b.spine.rotation.set(-0.22 + laughBounce * 0.14, laughSway * 0.12, laughSway * 0.08);
      }
      if (b.head) {
        b.head.rotation.set(-0.26 + laughBounce * 0.18, laughSway * 0.16, 0.26 * Math.sin(t * 4.5));
      }
      if (b.armL) {
        b.armL.rotation.set(-0.95 + laughBounce * 0.14, 0.18, 0.52 + laughSway * 0.16);
      }
      if (b.armR) {
        b.armR.rotation.set(-0.95 - laughBounce * 0.14, -0.18, -0.52 + laughSway * 0.16);
      }
      if (b.legL) b.legL.rotation.set(0.18, 0, 0.04);
      if (b.legR) b.legR.rotation.set(-0.14, 0, -0.04);
    }

    for (const sp of rig.ghostEyeSprites) {
      sp.material.opacity = Math.max(0, visibilityAlpha);
    }
    if (rig.ghostFaceMat) {
      rig.ghostFaceMat.opacity = Math.max(0, visibilityAlpha);
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.twinA.mixer?.stopAllAction();
    this.twinB.mixer?.stopAllAction();
    this.scene.remove(this.rootGroup);
    this.scene.remove(this.doppelLight);
    this.doppelLight.dispose();
    this.eyeGlowTex.dispose();
    this.floorShadowTex.dispose();
    this.deskShadowTex.dispose();

    for (const rig of [this.twinA, this.twinB]) {
      rig.nameTex.dispose();
      rig.nameSprite.material.dispose();
      rig.floorShadowDisc.geometry.dispose();
      rig.floorShadowMat.dispose();
      rig.backDeskShadow.geometry.dispose();
      rig.backDeskShadowMat.dispose();
      for (const sp of [...rig.humanEyeSprites, ...rig.ghostEyeSprites]) {
        sp.material.dispose();
      }
    }
    for (const lap of [this.laptopA, this.laptopB]) {
      lap.group.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.isMesh) {
          m.geometry?.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) mat?.dispose();
        }
      });
    }
  }
}
