import * as THREE from 'three';
import {
  HORROR_CONFIG,
  HORROR_FLOOR_ELEVATION,
  type HorrorDoppelgangerSnapshot,
  type HorrorDoppelgangerTwinSide,
  type HorrorFloor,
} from '@cozy/game-data';
import type { HorrorAssetManager, LoadedMonsterAsset } from './assets';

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

interface TwinEntityRig {
  side: HorrorDoppelgangerTwinSide;
  root: THREE.Group;
  humanHolder: THREE.Group;
  ghostHolder: THREE.Group;
  humanAsset: LoadedMonsterAsset | null;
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
  floorRing: THREE.Mesh;
  eyeLight: THREE.PointLight;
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
}

const TMP_Q1 = new THREE.Quaternion();
const TMP_Q2 = new THREE.Quaternion();
const TMP_Q3 = new THREE.Quaternion();
const TMP_W_INV = new THREE.Quaternion();
const TMP_P_REL = new THREE.Quaternion();
const TMP_P_INV = new THREE.Quaternion();
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);

/**
 * Applies a character-space Euler delta (`-Z` forward, `+X` right, `+Y` up in `wrapperRoot` space)
 * cleanly ON TOP of the live `AnimationMixer` skeleton pose!
 */
function applyAdditiveCharDelta(
  bone: THREE.Bone | null,
  wrapperRoot: THREE.Object3D,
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

  wrapperRoot.updateMatrixWorld(true);
  wrapperRoot.getWorldQuaternion(TMP_W_INV).invert();
  bone.parent.getWorldQuaternion(TMP_P_REL).premultiply(TMP_W_INV);
  TMP_P_INV.copy(TMP_P_REL).invert();

  TMP_Q3.copy(TMP_P_INV).multiply(TMP_Q1).multiply(TMP_P_REL).multiply(bone.quaternion);
  bone.quaternion.copy(TMP_Q3);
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

function makeTwinNametagTexture(label: string, accentHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 460;
  c.height = 84;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);

  ctx.fillStyle = 'rgba(7, 10, 20, 0.86)';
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

function createOvertimeLaptopProp(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.35 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.018, 0.25), bodyMat);
  base.position.y = 0.009;
  g.add(base);

  // Subtle illuminated chiclet keyboard area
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
  ctx.fillText('const shift = "02:47 AM";', 14, 48);
  ctx.fillText('deployFloor3Server();', 14, 68);
  ctx.fillStyle = '#f87171';
  ctx.fillText('// ai dang go cua tang 2?', 14, 96);
  ctx.fillText('// dung tin ca hai...', 14, 118);
  const screenTex = new THREE.CanvasTexture(c);
  screenTex.colorSpace = THREE.SRGBColorSpace;

  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.016, -0.12);
  lidPivot.rotation.x = -0.24;
  const lidBack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.23, 0.01), bodyMat);
  lidBack.position.set(0, 0.115, 0);
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.33, 0.2),
    new THREE.MeshBasicMaterial({ map: screenTex }),
  );
  screen.position.set(0, 0.115, 0.007);
  lidPivot.add(lidBack, screen);
  g.add(lidPivot);
  return g;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function slerpAngle(current: number, target: number, alpha: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.max(0, Math.min(1, alpha));
}

function samplePolyline(
  pts: ReadonlyArray<{ x: number; z: number }>,
  u: number,
): { x: number; z: number; yaw: number; moving: boolean } {
  if (pts.length === 0) return { x: 0, z: 0, yaw: 0, moving: false };
  if (pts.length === 1) return { x: pts[0]!.x, z: pts[0]!.z, yaw: 0, moving: false };

  const segLens: number[] = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = Math.hypot(pts[i + 1]!.x - pts[i]!.x, pts[i + 1]!.z - pts[i]!.z);
    segLens.push(d);
    total += d;
  }
  const clamped = Math.max(0, Math.min(1, u));
  let dist = clamped * total;
  for (let i = 0; i < segLens.length; i++) {
    const len = segLens[i]!;
    if (dist <= len || i === segLens.length - 1) {
      const f = len > 1e-4 ? Math.max(0, Math.min(1, dist / len)) : 1;
      const p0 = pts[i]!;
      const p1 = pts[i + 1]!;
      return {
        x: lerp(p0.x, p1.x, f),
        z: lerp(p0.z, p1.z, f),
        yaw: Math.atan2(-(p1.x - p0.x), -(p1.z - p0.z)),
        moving: clamped < 0.96,
      };
    }
    dist -= len;
  }
  const last = pts[pts.length - 1]!;
  return { x: last.x, z: last.z, yaw: 0, moving: false };
}

/**
 * Renders the Floor 2 Doppelgänger Observation Trial & Double-Ghost Plot Twist using a
 * REALISTIC textured full-body humanoid avatar (`coworker-tuan.glb` with VietProDev hoodie,
 * embedded normal map, articulated hands & eye bones) driven by REAL studio motion-captured
 * animations (`M_Walk_001`, `M_Standing_Idle_001`, `M_Standing_Idle_Variations_002`, `M_Talking_Variations_001`):
 * 1. `OBSERVING_ONE` / `SMS_RECEIVED`: Seated cleanly ON real Chair `cl2-row1-ch0` (`X=2.40, Z=11.38`)
 *    typing on the glowing laptop flush on Row 1 Desk (`Y=4.15`).
 * 2. `CUTSCENE`: Real mocap walking (`M_Walk_001`) as Twin B arrives up from Floor 2 stairs while
 *    Twin A stands up from Chair `cl2-row1-ch0` and walks around Row 1 Desk to confront him!
 * 3. `INVESTIGATING`: Both stand side-by-side on the open front floor (`(1.24, 10.18)` & `(2.66, 10.18)`).
 *    Convincing twin plays real mocap human idle; uncanny twin layers 3 unmistakable repeating tells
 *    (38° crooked sideways neck snap, breathing freeze + crimson eye glint on real `LeftEye`/`RightEye`,
 *    and jerky left forearm mechanical spasm).
 * 4. `TWIST_REVEAL`: Upon receiving the Floor 3 Key, BOTH morph into TWO full-height 1.88m Laughing
 *    Vietnamese Red-Eyed Ghosts cackling side-by-side, then float up and vanish (`RESOLVED`)!
 */
export class HorrorDoppelgangerView {
  private readonly scene: THREE.Scene;
  private readonly assets: HorrorAssetManager;
  private readonly rootGroup = new THREE.Group();
  private readonly eyeGlowTex: THREE.CanvasTexture;
  private smileFaceTex: THREE.Texture | null = null;
  private hoodieDiffuseTex: THREE.Texture | null = null;

  private animClips: Partial<Record<HumanAnimState, THREE.AnimationClip>> = {};
  private readonly twinA: TwinEntityRig;
  private readonly twinB: TwinEntityRig;
  private readonly laptopProp: THREE.Group;

  // Permanently attached lights (intensity=0 when hidden -> ZERO shader recompiles!)
  private readonly roomFillLight = new THREE.PointLight(0xd4e6ff, 0, 7.2, 1.45);
  private readonly deskLaptopLight = new THREE.PointLight(0x7dd3fc, 0, 3.2, 1.7);
  private readonly twistCrimsonLight = new THREE.PointLight(0xff1c32, 0, 8.8, 1.4);
  private readonly tmpWorld = new THREE.Vector3();

  private loaded = false;
  private disposed = false;
  private animClockSec = 0;
  private lastSnap: HorrorDoppelgangerSnapshot | null = null;
  private activeFloor: HorrorFloor = 1;
  private cutsceneProgress = 0;
  private localStageTimeSec = 0;
  private lastStageName: HorrorDoppelgangerSnapshot['stage'] = 'IDLE';

  constructor(scene: THREE.Scene, assets: HorrorAssetManager) {
    this.scene = scene;
    this.assets = assets;
    this.eyeGlowTex = createCrimsonEyeGlowTexture();

    this.rootGroup.name = 'horror_f2_doppelganger_root';
    this.rootGroup.visible = false;
    this.scene.add(this.rootGroup);

    this.roomFillLight.castShadow = false;
    this.deskLaptopLight.castShadow = false;
    this.twistCrimsonLight.castShadow = false;
    this.scene.add(this.roomFillLight, this.deskLaptopLight, this.twistCrimsonLight);

    this.twinA = this.createTwinRig('A', 'Anh Hoàng Tuấn (Bên Phải)', '#38bdf8');
    this.twinB = this.createTwinRig('B', 'Anh Hoàng Tuấn (Bên Trái)', '#f59e0b');
    this.rootGroup.add(this.twinA.root, this.twinB.root);

    const lp = HORROR_CONFIG.doppelganger.laptopPos;
    this.laptopProp = createOvertimeLaptopProp();
    this.laptopProp.position.set(lp.x, HORROR_FLOOR_ELEVATION[2] + lp.yOffset, lp.z);
    // Laptop screen faces +Z (toward Anh Tuấn sitting at Z=11.38 facing -Z)!
    this.laptopProp.rotation.y = 0;
    this.rootGroup.add(this.laptopProp);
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
    nameSprite.position.set(0, 1.88, 0);
    nameSprite.scale.set(0.68, 0.124, 1);
    nameSprite.visible = false;
    root.add(nameSprite);

    const ringGeo = new THREE.RingGeometry(0.32, 0.42, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(accentHex),
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const floorRing = new THREE.Mesh(ringGeo, ringMat);
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = 0.025;
    floorRing.visible = false;
    root.add(floorRing);

    const eyeLight = new THREE.PointLight(0xff1e34, 0, 4.6, 1.7);
    eyeLight.castShadow = false;
    this.scene.add(eyeLight);

    return {
      side,
      root,
      humanHolder,
      ghostHolder,
      humanAsset: null,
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
      floorRing,
      eyeLight,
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
    // Convert ReadyPlayerMe unlit material to realistic PBR MeshStandardMaterial keeping its normal map + VietProDev hoodie diffuse!
    asset.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;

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
          emissive: new THREE.Color(0x2c3648),
          emissiveIntensity: 0.22,
        });
        std.needsUpdate = true;
        return std;
      });
      mesh.material = Array.isArray(mesh.material) ? converted : converted[0]!;
    });

    // ReadyPlayerMe avatar faces +Z natively -> rotate PI so character faces Three.js -Z forward!
    asset.scene.rotation.y = Math.PI;
    rig.humanHolder.add(asset.scene);
    rig.humanAsset = asset;
    rig.rpmBones = findRpmBones(asset.scene);

    // Bind real studio mocap AnimationMixer onto the cloned RPM skeleton!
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

    // Mount crimson eye-glint sprites DIRECTLY onto LeftEye & RightEye bones so glow aligns with real pupils!
    const eyeBones = [rig.rpmBones.leftEye, rig.rpmBones.rightEye].filter((b): b is THREE.Bone => b !== null);
    if (eyeBones.length > 0) {
      for (const eyeBone of eyeBones) {
        const mat = new THREE.SpriteMaterial({
          map: this.eyeGlowTex,
          color: 0xff1e34,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const sp = new THREE.Sprite(mat);
        sp.position.set(0, 0, 0.036);
        sp.scale.set(0.068, 0.056, 1);
        sp.frustumCulled = false;
        eyeBone.add(sp);
        rig.humanEyeSprites.push(sp);
      }
    } else if (rig.rpmBones.head) {
      for (const sx of [-0.032, 0.032]) {
        const mat = new THREE.SpriteMaterial({
          map: this.eyeGlowTex,
          color: 0xff1e34,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const sp = new THREE.Sprite(mat);
        sp.position.set(sx, 0.088, 0.118);
        sp.scale.set(0.068, 0.056, 1);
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

  /** Returns cinematic 3D camera pose framing Twin B arriving from stairs -> confronting Twin A in front of Row 1 desk! */
  public getCutsceneCameraPose(): CutsceneCameraPose | null {
    if (!this.isCutsceneActive()) return null;
    const fy = HORROR_FLOOR_ELEVATION[2];
    const u = Math.max(0, Math.min(1, this.cutsceneProgress));
    if (u < 0.44) {
      // Phase 1: Look from classroom doorway down the dark Floor 2 corridor as the SECOND Anh Tuấn walks smoothly up!
      const k = smoothstep(u / 0.44);
      return {
        x: lerp(0.76, 0.92, k),
        y: fy + 1.56,
        z: lerp(9.35, 9.48, k),
        lookX: lerp(0.8, 0.92, k),
        lookY: fy + 1.32,
        lookZ: lerp(5.9, 8.85, k),
      };
    }
    // Phase 2: Clean wide framing from the front of Phòng học Tầng 2 showing BOTH identical Anh Tuấn face-to-face!
    const k = smoothstep((u - 0.44) / 0.56);
    return {
      x: lerp(0.92, 1.94, k),
      y: fy + 1.55,
      z: lerp(9.48, 9.26, k),
      lookX: lerp(1.65, 1.95, k),
      lookY: fy + 1.32,
      lookZ: lerp(10.05, 10.35, k),
    };
  }

  public update(dtSec: number, playerX: number, playerZ: number): void {
    const dt = Math.min(0.05, Math.max(0.001, dtSec));
    this.animClockSec += dt;
    this.localStageTimeSec += dt;

    const snap = this.lastSnap;
    if (!snap || this.activeFloor !== 2 || snap.stage === 'IDLE' || snap.stage === 'RESOLVED') {
      this.rootGroup.visible = false;
      this.roomFillLight.intensity = 0;
      this.deskLaptopLight.intensity = 0;
      this.twistCrimsonLight.intensity = 0;
      this.twinA.eyeLight.intensity = 0;
      this.twinB.eyeLight.intensity = 0;
      return;
    }

    this.rootGroup.visible = true;
    const fy = HORROR_FLOOR_ELEVATION[2];
    const cfg = HORROR_CONFIG.doppelganger;
    const elapsedSec = this.localStageTimeSec;

    // Warm/cool balanced front fill lighting so faces, fabric folds & tells look sharp & grounded without highlight blowout
    this.roomFillLight.position.set(1.95, fy + 2.35, 9.55);
    this.deskLaptopLight.position.set(
      cfg.laptopPos.x,
      fy + cfg.laptopPos.yOffset + 0.14,
      cfg.laptopPos.z + 0.14,
    );
    this.twistCrimsonLight.position.set(1.95, fy + 1.95, 9.55);

    if (snap.stage === 'OBSERVING_ONE' || snap.stage === 'SMS_RECEIVED') {
      // Anh Hoàng Tuấn A is SEATED ACCURATELY ON REAL CHAIR `cl2-row1-ch0` (`X=2.40, Z=11.38`, facing `-Z`)
      // typing on the glowing laptop sitting FLUSH on `cl2-row1-top` (`X=2.40, Y=4.152, Z=10.86`)!
      this.twinA.root.visible = true;
      this.twinA.humanHolder.visible = true;
      this.twinA.ghostHolder.visible = false;
      this.twinA.nameSprite.visible = false;
      this.twinA.floorRing.visible = false;
      this.twinA.root.scale.setScalar(1);
      this.twinA.root.position.set(cfg.initialSinglePos.x, fy, cfg.initialSinglePos.z);
      this.twinA.root.rotation.y = cfg.initialSinglePos.yaw;
      this.twinA.currentYaw = cfg.initialSinglePos.yaw;
      this.twinA.yawInitialized = true;

      // Seat pelvis flush on `cl2-row1-ch0-seat` (`+0.47m`) while feet plant flat on the floor (`+0.00m`)!
      this.twinA.humanHolder.position.set(0, -0.42, 0.02);
      this.switchHumanAction(this.twinA, 'idle', 0);
      if (this.twinA.mixer) {
        this.twinA.mixer.timeScale = 0.45;
        this.twinA.mixer.update(dt);
      }
      this.applySeatedOvertimePostMixer(this.twinA, snap.stage === 'SMS_RECEIVED', playerX, playerZ);
      this.setHumanEyeGlow(this.twinA, 0);

      this.twinB.root.visible = false;
      this.twinA.eyeLight.intensity = 0;
      this.twinB.eyeLight.intensity = 0;

      this.laptopProp.visible = true;
      this.laptopProp.position.set(cfg.laptopPos.x, fy + cfg.laptopPos.yOffset, cfg.laptopPos.z);
      this.laptopProp.rotation.y = 0;
      this.roomFillLight.intensity = 3.4;
      this.deskLaptopLight.intensity = 0.85;
      this.twistCrimsonLight.intensity = 0;
      return;
    }

    // Reset seated vertical offset cleanly for standing/walking stages
    this.twinA.humanHolder.position.set(0, 0, 0);
    this.twinB.humanHolder.position.set(0, 0, 0);
    this.deskLaptopLight.intensity = 0.85;

    if (snap.stage === 'CUTSCENE') {
      const durSec = cfg.cutsceneDurationMs / 1000;
      const u = Math.max(0, Math.min(1, elapsedSec / Math.max(0.1, durSec)));
      this.cutsceneProgress = u;

      // Twin A stands up smoothly from chair `cl2-row1-ch0` & walks around Row 1 desk to `(1.24, 10.18)`!
      const standU = smoothstep(Math.max(0, Math.min(1, (u - 0.14) / 0.72)));
      const aSample = samplePolyline(cfg.twinAStandupWaypoints, standU);
      this.twinA.root.visible = true;
      this.twinA.humanHolder.visible = true;
      this.twinA.ghostHolder.visible = false;
      this.twinA.nameSprite.visible = false;
      this.twinA.floorRing.visible = false;
      this.twinA.root.scale.setScalar(1);
      this.twinA.root.position.set(aSample.x, fy, aSample.z);

      const aFacingB = Math.atan2(-(cfg.twinBPos.x - aSample.x), -(cfg.twinBPos.z - aSample.z));
      const aTargetYaw = standU < 0.04 ? 0 : standU < 0.94 ? aSample.yaw : aFacingB;
      this.twinA.currentYaw = this.twinA.yawInitialized
        ? slerpAngle(this.twinA.currentYaw, aTargetYaw, dt * 7.5)
        : aTargetYaw;
      this.twinA.yawInitialized = true;
      this.twinA.root.rotation.y = this.twinA.currentYaw;

      if (standU < 0.06) {
        // Still rising smoothly out of the chair
        const riseBlend = 1 - standU / 0.06;
        this.twinA.humanHolder.position.set(0, -0.42 * riseBlend, 0.02 * riseBlend);
        this.switchHumanAction(this.twinA, 'idle', 0.15);
        if (this.twinA.mixer) {
          this.twinA.mixer.timeScale = 0.8;
          this.twinA.mixer.update(dt);
        }
        if (riseBlend > 0.15) {
          this.applySeatedOvertimePostMixer(this.twinA, true, playerX, playerZ, riseBlend);
        }
      } else if (aSample.moving) {
        this.switchHumanAction(this.twinA, 'walk', 0.22);
        if (this.twinA.mixer) {
          this.twinA.mixer.timeScale = 1.05;
          this.twinA.mixer.update(dt);
        }
      } else {
        this.switchHumanAction(this.twinA, 'idle', 0.28);
        if (this.twinA.mixer) {
          this.twinA.mixer.timeScale = 1.0;
          this.twinA.mixer.update(dt);
        }
      }
      this.setHumanEyeGlow(this.twinA, 0);

      // Twin B walks smoothly along collision-free corridor waypoints using REAL mocap `M_Walk_001`!
      const bSample = samplePolyline(cfg.cutsceneWaypoints, u);
      this.twinB.root.visible = true;
      this.twinB.humanHolder.visible = true;
      this.twinB.ghostHolder.visible = false;
      this.twinB.nameSprite.visible = false;
      this.twinB.floorRing.visible = false;
      this.twinB.root.scale.setScalar(1);
      this.twinB.root.position.set(bSample.x, fy, bSample.z);

      const bFacingA = Math.atan2(-(cfg.twinAPos.x - bSample.x), -(cfg.twinAPos.z - bSample.z));
      const bTargetYaw = bSample.moving ? bSample.yaw : bFacingA;
      this.twinB.currentYaw = this.twinB.yawInitialized
        ? slerpAngle(this.twinB.currentYaw, bTargetYaw, dt * 8.0)
        : bTargetYaw;
      this.twinB.yawInitialized = true;
      this.twinB.root.rotation.y = this.twinB.currentYaw;

      this.switchHumanAction(this.twinB, bSample.moving ? 'walk' : 'idle', 0.24);
      if (this.twinB.mixer) {
        this.twinB.mixer.timeScale = bSample.moving ? 1.15 : 1.0;
        this.twinB.mixer.update(dt);
      }
      this.setHumanEyeGlow(this.twinB, 0);

      this.twinA.eyeLight.intensity = 0;
      this.twinB.eyeLight.intensity = 0;
      this.laptopProp.visible = true;
      this.roomFillLight.intensity = 5.6;
      this.twistCrimsonLight.intensity = 0;
      return;
    }

    if (snap.stage === 'INVESTIGATING') {
      // Laptop remains cleanly on Row 1 Desk behind them!
      this.laptopProp.visible = true;
      this.roomFillLight.intensity = 5.8;
      this.twistCrimsonLight.intensity = 0;

      const twins: Array<{ rig: TwinEntityRig; pos: { x: number; z: number; yaw: number } }> = [
        { rig: this.twinA, pos: cfg.twinAPos },
        { rig: this.twinB, pos: cfg.twinBPos },
      ];

      for (const { rig, pos } of twins) {
        rig.root.visible = true;
        rig.humanHolder.visible = true;
        rig.ghostHolder.visible = false;
        rig.nameSprite.visible = true;
        rig.floorRing.visible = true;
        rig.root.scale.setScalar(1);
        rig.root.position.set(pos.x, fy, pos.z);

        const dPlayer = Math.hypot(playerX - pos.x, playerZ - pos.z);
        const targetYaw = dPlayer < 4.8 ? Math.atan2(-(playerX - pos.x), -(playerZ - pos.z)) : pos.yaw;
        rig.currentYaw = rig.yawInitialized ? slerpAngle(rig.currentYaw, targetYaw, dt * 4.5) : targetYaw;
        rig.yawInitialized = true;
        rig.root.rotation.y = rig.currentYaw;

        const isApparentFake = rig.side === snap.apparentFakeSide;
        if (isApparentFake) {
          const eyePulse = this.updateUncannyFakeTwin(rig, dt, this.animClockSec);
          this.setHumanEyeGlow(rig, eyePulse);
          if (eyePulse > 0.05) {
            rig.eyeLight.position.set(pos.x, fy + 1.56, pos.z - 0.16);
            rig.eyeLight.intensity = eyePulse * 2.1;
          } else {
            rig.eyeLight.intensity = 0;
          }
        } else {
          // Real studio mocap human idle variation (natural weight shift, breathing, relaxed posture!)
          this.switchHumanAction(rig, 'idleVar', 0.35);
          if (rig.mixer) {
            rig.mixer.timeScale = 1.0;
            rig.mixer.update(dt);
          }
          this.setHumanEyeGlow(rig, 0);
          rig.eyeLight.intensity = 0;
        }
      }
      return;
    }

    if (snap.stage === 'TWIST_REVEAL') {
      // THE DOUBLE-GHOST PLOT TWIST!!
      // 0.0s..0.95s: Both realistic coworkers freeze, snap their necks sideways & eyes blaze crimson!
      // 0.95s..4.30s: BOTH morph into TWO full-height 1.88m Laughing Vietnamese Red-Eyed Ghosts!
      // 4.30s..5.20s: Both rise & dissolve into thin air (`RESOLVED`)!
      this.laptopProp.visible = true;
      const morphT = 0.95;
      const dissolveStart = 4.3;
      const totalDur = cfg.twistDurationMs / 1000;
      const morphed = elapsedSec >= morphT;
      const dissolveFrac =
        elapsedSec > dissolveStart
          ? Math.min(1, (elapsedSec - dissolveStart) / Math.max(0.15, totalDur - dissolveStart))
          : 0;

      const flicker = Math.sin(this.animClockSec * 29) * 0.45 + 0.55;
      this.roomFillLight.intensity = morphed ? 2.2 * (1 - dissolveFrac) : 2.8 * flicker;
      this.twistCrimsonLight.intensity =
        (morphed ? 11.5 : 5.6) * (0.78 + 0.22 * flicker) * (1 - dissolveFrac);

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
        rig.floorRing.visible = false;
        const faceYaw = Math.atan2(-(playerX - pos.x), -(playerZ - pos.z));
        rig.root.rotation.y = faceYaw;

        if (!morphed) {
          rig.humanHolder.visible = true;
          rig.ghostHolder.visible = false;
          rig.root.scale.setScalar(1);
          rig.root.position.set(pos.x + Math.sin(this.animClockSec * 42 + phaseOff) * 0.02, fy, pos.z);
          this.switchHumanAction(rig, 'idle', 0);
          if (rig.mixer) {
            rig.mixer.timeScale = 0;
            rig.mixer.update(0);
          }
          const b = rig.rpmBones;
          if (b) {
            const conv = Math.sin((this.animClockSec + phaseOff) * 34) * 0.1;
            applyAdditiveCharDelta(b.neck, rig.humanHolder, 0.12, conv, 0.34);
            applyAdditiveCharDelta(b.head, rig.humanHolder, 0.16, conv * 0.8, 0.38);
            applyAdditiveCharDelta(b.leftArm, rig.humanHolder, 0.28, 0, 0.24);
            applyAdditiveCharDelta(b.rightArm, rig.humanHolder, 0.28, 0, -0.24);
          }
          this.setHumanEyeGlow(rig, 1.0);
          rig.eyeLight.position.set(pos.x, fy + 1.56, pos.z - 0.16);
          rig.eyeLight.intensity = 3.4;
        } else {
          rig.humanHolder.visible = false;
          rig.ghostHolder.visible = true;
          const hoverY =
            fy + 0.08 + Math.sin(this.animClockSec * 5.2 + phaseOff) * 0.06 + dissolveFrac * 0.48;
          rig.root.position.set(pos.x, hoverY, pos.z);
          const scaleXZ = Math.max(0.05, 1.06 * (1 - dissolveFrac * 0.85));
          const scaleY = 1.04 + dissolveFrac * 0.45;
          rig.root.scale.set(scaleXZ, scaleY, scaleXZ);

          this.poseLaughingGhost(rig, this.animClockSec + phaseOff, 1 - dissolveFrac);

          if (rig.ghostBones?.head) {
            rig.ghostBones.head.getWorldPosition(this.tmpWorld);
            rig.eyeLight.position.copy(this.tmpWorld);
            rig.eyeLight.intensity = 4.2 * (1 - dissolveFrac);
          } else {
            rig.eyeLight.position.set(pos.x, hoverY + 1.58, pos.z);
            rig.eyeLight.intensity = 4.2 * (1 - dissolveFrac);
          }
        }
      }
    }
  }

  private setHumanEyeGlow(rig: TwinEntityRig, opacity: number): void {
    for (const sp of rig.humanEyeSprites) {
      sp.visible = opacity > 0.01;
      sp.material.opacity = opacity;
    }
  }

  /**
   * Poses the realistic ReadyPlayerMe avatar sitting accurately on real chair `cl2-row1-ch0`
   * with knees bent cleanly at 90°, sneakers flat on the floor, and hands resting over the
   * glowing laptop keyboard on Row 1 Desk (`Y=4.15`).
   */
  private applySeatedOvertimePostMixer(
    rig: TwinEntityRig,
    glanceAtDoor: boolean,
    playerX: number,
    playerZ: number,
    blend = 1,
  ): void {
    const b = rig.rpmBones;
    if (!b) return;
    const t = this.animClockSec;
    const typeL = Math.sin(t * 9.5) * 0.035;
    const typeR = Math.sin(t * 9.5 + 2.1) * 0.035;

    // Thighs straight forward (+X in character space bends hanging legs toward -Z!), knees bent straight down (-X)!
    applyAdditiveCharDelta(b.leftUpLeg, rig.humanHolder, 1.48 * blend, 0.07 * blend, 0);
    applyAdditiveCharDelta(b.leftLeg, rig.humanHolder, -1.46 * blend, 0, 0);
    applyAdditiveCharDelta(b.rightUpLeg, rig.humanHolder, 1.48 * blend, -0.07 * blend, 0);
    applyAdditiveCharDelta(b.rightLeg, rig.humanHolder, -1.46 * blend, 0, 0);

    // Subtle natural seated lean forward toward desk + subtle breathing
    const breathe = Math.sin(t * 2.1) * 0.015;
    applyAdditiveCharDelta(b.spine, rig.humanHolder, (-0.07 + breathe) * blend, 0, 0);
    applyAdditiveCharDelta(b.spine1, rig.humanHolder, -0.06 * blend, 0, 0);

    // Head looks down at glowing laptop screen; glances up toward doorway when SMS arrives!
    if (glanceAtDoor) {
      const toPlayerYaw = Math.max(
        -0.55,
        Math.min(0.55, Math.atan2(-(playerX - rig.root.position.x), -(playerZ - rig.root.position.z))),
      );
      applyAdditiveCharDelta(b.neck, rig.humanHolder, 0.04 * blend, toPlayerYaw * 0.45 * blend, 0);
      applyAdditiveCharDelta(b.head, rig.humanHolder, 0.04 * blend, toPlayerYaw * 0.55 * blend, 0);
    } else {
      applyAdditiveCharDelta(b.neck, rig.humanHolder, -0.14 * blend, 0, 0);
      applyAdditiveCharDelta(b.head, rig.humanHolder, -0.14 * blend, Math.sin(t * 0.7) * 0.05 * blend, 0);
    }

    // Arms reach naturally forward over Row 1 Desk (`+0.56 rad` forward) & elbows bend cleanly (`+0.88 rad`) onto keyboard!
    applyAdditiveCharDelta(b.leftArm, rig.humanHolder, (0.56 + typeL) * blend, -0.16 * blend, 0.06 * blend);
    applyAdditiveCharDelta(b.leftForeArm, rig.humanHolder, (0.9 + typeL * 1.4) * blend, -0.18 * blend, 0);
    applyAdditiveCharDelta(b.rightArm, rig.humanHolder, (0.56 + typeR) * blend, 0.16 * blend, -0.06 * blend);
    applyAdditiveCharDelta(b.rightForeArm, rig.humanHolder, (0.9 + typeR * 1.4) * blend, 0.18 * blend, 0);
  }

  /**
   * Uncanny Fake Twin 6.5s repeating loop layered CLEANLY on top of real studio mocap `M_Standing_Idle_001`:
   * - Tell 1 (0.0–1.75s): Unnatural 38° crooked sideways neck/head snap + micro-tremor.
   * - Tell 2 (2.2–3.65s): Complete breathing/animation freeze (`timeScale = 0`) + piercing crimson glint on `LeftEye`/`RightEye`!
   * - Tell 3 (4.2–5.85s): Stiff unnatural mechanical spasm of left forearm while torso remains rigid.
   */
  private updateUncannyFakeTwin(rig: TwinEntityRig, dt: number, t: number): number {
    const phase = t % HORROR_CONFIG.doppelganger.behaviorCycleSec;
    const tellNeck = phase >= 0.0 && phase <= 1.75;
    const tellEyes = phase >= 2.2 && phase <= 3.65;
    const tellArm = phase >= 4.2 && phase <= 5.85;

    this.switchHumanAction(rig, 'idle', 0.25);
    if (rig.mixer) {
      // Freeze breathing completely during Tell 2!
      rig.mixer.timeScale = tellEyes ? 0 : 0.85;
      rig.mixer.update(dt);
    }

    const b = rig.rpmBones;
    if (!b) return 0;

    if (tellNeck) {
      const env = Math.min(1, Math.min(phase / 0.14, (1.75 - phase) / 0.16));
      const tremor = Math.sin(t * 36) * 0.032 * env;
      applyAdditiveCharDelta(b.neck, rig.humanHolder, 0.06 * env, 0, 0.28 * env + tremor * 0.5);
      applyAdditiveCharDelta(b.head, rig.humanHolder, 0.08 * env, 0, 0.4 * env + tremor);
    }

    if (tellArm) {
      const env = Math.min(1, Math.min((phase - 4.2) / 0.15, (5.85 - phase) / 0.18));
      const spasm = Math.sin(t * 28) * 0.14 * env;
      applyAdditiveCharDelta(b.leftArm, rig.humanHolder, 0.42 * env + spasm * 0.6, 0, 0.18 * env);
      applyAdditiveCharDelta(b.leftForeArm, rig.humanHolder, 0.85 * env + spasm, 0.25 * env, -0.22 * env);
    }

    if (tellEyes) {
      const env = Math.sin(((phase - 2.2) / 1.45) * Math.PI);
      return Math.max(0, Math.min(1, env * 1.15));
    }
    return 0;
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
    this.scene.remove(this.roomFillLight, this.deskLaptopLight, this.twistCrimsonLight);
    this.scene.remove(this.twinA.eyeLight, this.twinB.eyeLight);
    this.eyeGlowTex.dispose();

    for (const rig of [this.twinA, this.twinB]) {
      rig.nameTex.dispose();
      rig.nameSprite.material.dispose();
      rig.floorRing.geometry.dispose();
      (rig.floorRing.material as THREE.Material).dispose();
      for (const sp of [...rig.humanEyeSprites, ...rig.ghostEyeSprites]) {
        sp.material.dispose();
      }
    }
    this.laptopProp.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) mat?.dispose();
      }
    });
  }
}
