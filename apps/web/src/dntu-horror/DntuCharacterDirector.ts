import * as THREE from 'three';
import {
  DNTU_NPC_PLACEMENTS,
  type DntuActId,
  type DntuEntityKind,
  type DntuFloorId,
  type DntuNpcId,
  type DntuNpcPlacement,
} from '@cozy/game-data';
import type { HorrorAssetManager } from '../horror/assets';

type RigKind = 'quaternius' | 'rpm' | 'demon';
type RpmAnimName = 'idle' | 'idleVar' | 'talk' | 'walk';

interface BoundBone {
  bone: THREE.Bone;
  restQ: THREE.Quaternion;
  parentBindWorldQ: THREE.Quaternion;
  parentBindWorldQInv: THREE.Quaternion;
}

export interface CharacterRig {
  rigKind: RigKind;
  hips: BoundBone | null;
  spine: BoundBone | null;
  spineUpper: BoundBone | null;
  neck: BoundBone | null;
  head: BoundBone | null;
  armL: BoundBone | null;
  lowerArmL: BoundBone | null;
  armR: BoundBone | null;
  lowerArmR: BoundBone | null;
  legL: BoundBone | null;
  lowerLegL: BoundBone | null;
  legR: BoundBone | null;
  lowerLegR: BoundBone | null;
  rawHead: THREE.Bone | null;
  rawSpine: THREE.Bone | null;
  rawHandL: THREE.Bone | null;
  rawHandR: THREE.Bone | null;
  rawLeftEye: THREE.Bone | null;
  rawRightEye: THREE.Bone | null;
  rawHeadEnd: THREE.Bone | null;
}

interface BoneSocket {
  bone: THREE.Bone;
  group: THREE.Group;
  mode: 'full' | 'gravity';
  refQuatInv: THREE.Quaternion;
}

interface RpmAnimController {
  modelRoot: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<RpmAnimName, THREE.AnimationAction>>;
  activeName: RpmAnimName | null;
}

export interface SpawnedNpc {
  placement: DntuNpcPlacement;
  root: THREE.Group;
  rig: CharacterRig;
  nameSprite: THREE.Sprite;
  baseY: number;
  phase: number;
  disposables: Array<{ dispose: () => void }>;
  sockets: BoneSocket[];
  rpmAnim: RpmAnimController | null;
}

interface EntityExtraRefs {
  faceMat?: THREE.MeshStandardMaterial | null;
  calmFaceTex?: THREE.Texture | null;
  smileFaceTex?: THREE.Texture | null;
  isSmiling?: boolean;
  eyeSprites?: THREE.Sprite[];
  talismanMeshes?: THREE.Mesh[];
  censerPivot?: THREE.Group | null;
  censerEmberMat?: THREE.MeshStandardMaterial | null;
  vrLedMat?: THREE.MeshStandardMaterial | null;
  vrCableMeshes?: THREE.Mesh[];
  candleFlameGroup?: THREE.Group | null;
}

export interface SpawnedEntity {
  kind: DntuEntityKind;
  name: string;
  root: THREE.Group;
  rig: CharacterRig;
  glowLight: THREE.PointLight | null;
  meshMaterials: THREE.MeshStandardMaterial[];
  phase: number;
  glitchAccum: number;
  baseY: number;
  disposables: Array<{ dispose: () => void }>;
  sockets: BoneSocket[];
  extra: EntityExtraRefs;
}

interface SpawnedCutsceneActor {
  id: DntuNpcId | DntuEntityKind;
  isEntity: boolean;
  npcPose: DntuNpcPlacement['pose'];
  entityKind: DntuEntityKind | null;
  root: THREE.Group;
  rig: CharacterRig;
  sockets: BoneSocket[];
  rpmAnim: RpmAnimController | null;
  meshMaterials: THREE.MeshStandardMaterial[];
  glowLight: THREE.PointLight | null;
  extra: EntityExtraRefs;
  phase: number;
  glitchAccum: number;
  prevPos: THREE.Vector3;
  prevPosValid: boolean;
  disposables: Array<{ dispose: () => void }>;
}

interface JumpscareCloseUpRig {
  root: THREE.Group;
  rig: CharacterRig;
  sockets: BoneSocket[];
  faceMat: THREE.MeshStandardMaterial | null;
  smileFaceTex: THREE.Texture | null;
  eyeSprites: THREE.Sprite[];
  jawPivot: THREE.Group;
  leftClawFrame: THREE.Group;
  rightClawFrame: THREE.Group;
  strobeLight: THREE.PointLight;
  accentGroups: Record<DntuEntityKind, THREE.Group>;
  disposables: Array<{ dispose: () => void }>;
}

const TMP_Q1 = new THREE.Quaternion();
const TMP_Q2 = new THREE.Quaternion();
const TMP_Q3 = new THREE.Quaternion();
const TMP_ROOT_Q = new THREE.Quaternion();
const TMP_ROOT_Q_INV = new THREE.Quaternion();
const TMP_BONE_Q = new THREE.Quaternion();
const TMP_P_REL = new THREE.Quaternion();
const TMP_P_INV = new THREE.Quaternion();
const TMP_VEC_A = new THREE.Vector3();
const TMP_VEC_B = new THREE.Vector3();
const TMP_SCALE = new THREE.Vector3();
const TMP_MAT4_INV = new THREE.Matrix4();
const TMP_BASIS_MAT = new THREE.Matrix4();
const TMP_CAM_FWD = new THREE.Vector3();
const TMP_CAM_RIGHT = new THREE.Vector3();
const TMP_CAM_UP = new THREE.Vector3();
const TMP_BACK_TO_CAM = new THREE.Vector3();
const TMP_MONSTER_RIGHT = new THREE.Vector3();

const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);

const DEG_38 = (38 * Math.PI) / 180;
const DEG_45 = (45 * Math.PI) / 180;

const ENTITY_ID_SET = new Set<string>([
  'entity_ngoc_vy',
  'entity_red_proctor',
  'entity_vr_hollow',
  'entity_faceless_guest',
]);

function isEntityKind(id: DntuNpcId | DntuEntityKind): id is DntuEntityKind {
  return ENTITY_ID_SET.has(id);
}

/**
 * Applies a character-space Euler delta (`+Z` forward, `+X` character-left, `+Y` up)
 * in `Ry(ry) * Rx(rx) * Rz(rz)` order so T-pose arms first drop down along the body (`Rz`),
 * then swing cleanly forward/backward in the sagittal plane (`Rx`), then yaw (`Ry`).
 */
function applyBoneDelta(b: BoundBone | null, rx: number, ry: number, rz: number): void {
  if (!b) return;
  TMP_Q1.identity();
  if (rz !== 0) {
    TMP_Q2.setFromAxisAngle(AXIS_Z, rz);
    TMP_Q1.premultiply(TMP_Q2);
  }
  if (rx !== 0) {
    TMP_Q2.setFromAxisAngle(AXIS_X, rx);
    TMP_Q1.premultiply(TMP_Q2);
  }
  if (ry !== 0) {
    TMP_Q2.setFromAxisAngle(AXIS_Y, ry);
    TMP_Q1.premultiply(TMP_Q2);
  }
  TMP_Q3.copy(b.parentBindWorldQInv).multiply(TMP_Q1).multiply(b.parentBindWorldQ).multiply(b.restQ);
  b.bone.quaternion.copy(TMP_Q3);
}

/** Anatomically bends T-pose forearms forward (+Z) around the elbow hinge axis. */
function bendElbowL(rig: CharacterRig, bendRad: number, twistRad = 0): void {
  applyBoneDelta(rig.lowerArmL, twistRad, -bendRad, 0);
}

function bendElbowR(rig: CharacterRig, bendRad: number, twistRad = 0): void {
  applyBoneDelta(rig.lowerArmR, twistRad, bendRad, 0);
}

/**
 * Layers an O(1) character-space Euler delta ON TOP of a live `THREE.AnimationMixer` pose
 * (used on 65-bone RPM `coworker-tuan.glb` characters for head-tracking & cower/tablet poses).
 */
function applyAdditiveCharDelta(
  bone: THREE.Bone | null,
  rootWorldQInv: THREE.Quaternion,
  rx: number,
  ry: number,
  rz: number,
): void {
  if (!bone || !bone.parent) return;
  TMP_Q1.identity();
  if (rz !== 0) {
    TMP_Q2.setFromAxisAngle(AXIS_Z, rz);
    TMP_Q1.premultiply(TMP_Q2);
  }
  if (rx !== 0) {
    TMP_Q2.setFromAxisAngle(AXIS_X, rx);
    TMP_Q1.premultiply(TMP_Q2);
  }
  if (ry !== 0) {
    TMP_Q2.setFromAxisAngle(AXIS_Y, ry);
    TMP_Q1.premultiply(TMP_Q2);
  }

  bone.parent.matrixWorld.decompose(TMP_VEC_A, TMP_P_REL, TMP_SCALE);
  TMP_P_REL.premultiply(rootWorldQInv);
  TMP_P_INV.copy(TMP_P_REL).invert();

  TMP_Q3.copy(TMP_P_INV).multiply(TMP_Q1).multiply(TMP_P_REL).multiply(bone.quaternion);
  bone.quaternion.copy(TMP_Q3);
  bone.updateMatrix();
  bone.updateWorldMatrix(false, false);
}

/** Strips horizontal X/Z root drift from an RPM mocap clip while preserving natural vertical hip bob. */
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

function captureSkeleton(wrapper: THREE.Object3D, rigKind: RigKind): CharacterRig {
  wrapper.updateMatrixWorld(true);
  const wq = new THREE.Quaternion();
  wrapper.matrixWorld.decompose(TMP_VEC_A, wq, TMP_SCALE);
  const wqInv = wq.clone().invert();

  let hipsBone: THREE.Bone | null = null;
  let spineBone: THREE.Bone | null = null;
  let spineUpperBone: THREE.Bone | null = null;
  let neckBone: THREE.Bone | null = null;
  let headBone: THREE.Bone | null = null;
  let armLBone: THREE.Bone | null = null;
  let lowerArmLBone: THREE.Bone | null = null;
  let armRBone: THREE.Bone | null = null;
  let lowerArmRBone: THREE.Bone | null = null;
  let legLBone: THREE.Bone | null = null;
  let lowerLegLBone: THREE.Bone | null = null;
  let legRBone: THREE.Bone | null = null;
  let lowerLegRBone: THREE.Bone | null = null;
  let handLBone: THREE.Bone | null = null;
  let handRBone: THREE.Bone | null = null;
  let leftEyeBone: THREE.Bone | null = null;
  let rightEyeBone: THREE.Bone | null = null;
  let headEndBone: THREE.Bone | null = null;

  wrapper.traverse((o) => {
    if (!(o as THREE.Bone).isBone) return;
    const b = o as THREE.Bone;
    const key = b.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (key === 'hips' || key === 'pelvis') hipsBone = b;
    else if ((key === 'torso' || key === 'abdomen' || key === 'spine') && !spineBone) spineBone = b;
    else if (key === 'spine1' || key === 'spine2' || key === 'chest') spineUpperBone = b;
    else if (key === 'neck') neckBone = b;
    else if (key === 'head') headBone = b;
    else if (key === 'headend' || key === 'headtopend') headEndBone = b;
    else if (key === 'lefteye') leftEyeBone = b;
    else if (key === 'righteye') rightEyeBone = b;
    else if (key === 'upperarml' || key === 'leftarm' || key === 'leftupperarm' || key === 'arml')
      armLBone = b;
    else if (key === 'lowerarml' || key === 'leftforearm' || key === 'leftlowerarm') lowerArmLBone = b;
    else if (key === 'upperarmr' || key === 'rightarm' || key === 'rightupperarm' || key === 'armr')
      armRBone = b;
    else if (key === 'lowerarmr' || key === 'rightforearm' || key === 'rightlowerarm') lowerArmRBone = b;
    else if (key === 'handl' || key === 'lefthand') handLBone = b;
    else if (key === 'handr' || key === 'righthand') handRBone = b;
    else if (key === 'upperlegl' || key === 'leftupleg' || key === 'legl') legLBone = b;
    else if (key === 'lowerlegl' || key === 'leftleg') lowerLegLBone = b;
    else if (key === 'upperlegr' || key === 'rightupleg' || key === 'legr') legRBone = b;
    else if (key === 'lowerlegr' || key === 'rightleg') lowerLegRBone = b;
  });

  const bind = (bone: THREE.Bone | null): BoundBone | null => {
    if (!bone || !bone.parent) return null;
    const pw = new THREE.Quaternion();
    bone.parent.matrixWorld.decompose(TMP_VEC_A, pw, TMP_SCALE);
    const rel = wqInv.clone().multiply(pw);
    return {
      bone,
      restQ: bone.quaternion.clone(),
      parentBindWorldQ: rel,
      parentBindWorldQInv: rel.clone().invert(),
    };
  };

  return {
    rigKind,
    hips: bind(hipsBone),
    spine: bind(spineBone),
    spineUpper: bind(spineUpperBone),
    neck: bind(neckBone),
    head: bind(headBone),
    armL: bind(armLBone),
    lowerArmL: bind(lowerArmLBone),
    armR: bind(armRBone),
    lowerArmR: bind(lowerArmRBone),
    legL: bind(legLBone),
    lowerLegL: bind(lowerLegLBone),
    legR: bind(legRBone),
    lowerLegR: bind(lowerLegRBone),
    rawHead: headBone,
    rawSpine: spineUpperBone ?? spineBone,
    rawHandL: handLBone ?? lowerArmLBone ?? armLBone,
    rawHandR: handRBone ?? lowerArmRBone ?? armRBone,
    rawLeftEye: leftEyeBone,
    rawRightEye: rightEyeBone,
    rawHeadEnd: headEndBone,
  };
}

function getBoneRootPos(root: THREE.Object3D, bone: THREE.Bone, out = new THREE.Vector3()): THREE.Vector3 {
  TMP_MAT4_INV.copy(root.matrixWorld).invert();
  out.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(TMP_MAT4_INV);
  return out;
}

function captureBoneRefQuatInv(root: THREE.Object3D, bone: THREE.Bone): THREE.Quaternion {
  root.matrixWorld.decompose(TMP_VEC_A, TMP_ROOT_Q, TMP_SCALE);
  TMP_ROOT_Q_INV.copy(TMP_ROOT_Q).invert();
  bone.matrixWorld.decompose(TMP_VEC_A, TMP_BONE_Q, TMP_SCALE);
  return TMP_BONE_Q.clone().premultiply(TMP_ROOT_Q_INV).invert();
}

function createBoneSocket(
  root: THREE.Group,
  bone: THREE.Bone | null,
  mode: 'full' | 'gravity',
  sockets: BoneSocket[],
  customRefQuatInv?: THREE.Quaternion,
): THREE.Group {
  const group = new THREE.Group();
  root.add(group);
  if (!bone) return group;
  const refQuatInv = customRefQuatInv ? customRefQuatInv.clone() : captureBoneRefQuatInv(root, bone);
  sockets.push({ bone, group, mode, refQuatInv });
  return group;
}

function updateSockets(sockets: readonly BoneSocket[], root: THREE.Object3D): void {
  if (sockets.length === 0) return;
  root.updateMatrixWorld(true);
  TMP_MAT4_INV.copy(root.matrixWorld).invert();
  root.matrixWorld.decompose(TMP_VEC_A, TMP_ROOT_Q, TMP_SCALE);
  TMP_ROOT_Q_INV.copy(TMP_ROOT_Q).invert();

  for (const s of sockets) {
    s.bone.matrixWorld.decompose(TMP_VEC_B, TMP_BONE_Q, TMP_SCALE);
    s.group.position.copy(TMP_VEC_B).applyMatrix4(TMP_MAT4_INV);
    if (s.mode === 'full') {
      TMP_BONE_Q.premultiply(TMP_ROOT_Q_INV).multiply(s.refQuatInv);
      s.group.quaternion.copy(TMP_BONE_Q);
    } else {
      s.group.quaternion.identity();
    }
  }
}

function addDisposable(
  list: Array<{ dispose: () => void }>,
  ...items: Array<{ dispose: () => void } | null | undefined>
): void {
  for (const it of items) {
    if (it && !list.includes(it)) {
      list.push(it);
    }
  }
}

function createContactShadowDisc(
  radius: number,
  opacity: number,
  disposables: Array<{ dispose: () => void }>,
): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0.0, 'rgba(3, 6, 14, 0.88)');
  grad.addColorStop(0.55, 'rgba(5, 9, 18, 0.48)');
  grad.addColorStop(1.0, 'rgba(5, 9, 18, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.CircleGeometry(radius, 24);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const disc = new THREE.Mesh(geo, mat);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.015;
  addDisposable(disposables, tex, geo, mat);
  return disc;
}

function createEyeGlowCanvasTexture(variant: 'crimson' | 'weeping_cyan_crimson'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  if (variant === 'weeping_cyan_crimson') {
    grad.addColorStop(0.0, 'rgba(255, 245, 248, 1.0)');
    grad.addColorStop(0.26, 'rgba(255, 32, 56, 0.96)');
    grad.addColorStop(0.58, 'rgba(56, 189, 248, 0.62)');
    grad.addColorStop(1.0, 'rgba(14, 116, 144, 0.0)');
  } else {
    grad.addColorStop(0.0, 'rgba(255, 240, 240, 1.0)');
    grad.addColorStop(0.26, 'rgba(255, 30, 44, 0.98)');
    grad.addColorStop(0.62, 'rgba(210, 8, 22, 0.56)');
    grad.addColorStop(1.0, 'rgba(140, 0, 10, 0.0)');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createProceduralTalismanTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 384;
  const ctx = c.getContext('2d')!;

  const paper = ctx.createLinearGradient(0, 0, 128, 384);
  paper.addColorStop(0.0, '#c88d2a');
  paper.addColorStop(0.35, '#dfa842');
  paper.addColorStop(0.75, '#b87a1e');
  paper.addColorStop(1.0, '#784612');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 128, 384);

  // Dried blood-stained charred border
  ctx.strokeStyle = '#5c0a0a';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 118, 374);

  ctx.strokeStyle = '#b91c1c';
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 14, 100, 356);

  // Top ritual cinnabar seal stamp
  ctx.fillStyle = 'rgba(185, 28, 28, 0.9)';
  ctx.fillRect(34, 24, 60, 52);
  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = 2;
  ctx.strokeRect(38, 28, 52, 44);

  // Bold vertical cinnabar talisman curse strokes ("敕令 · K13")
  ctx.strokeStyle = '#991b1b';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(64, 90);
  ctx.lineTo(64, 336);
  ctx.moveTo(32, 114);
  ctx.quadraticCurveTo(64, 98, 96, 118);
  ctx.moveTo(28, 162);
  ctx.bezierCurveTo(96, 152, 32, 198, 96, 196);
  ctx.moveTo(34, 232);
  ctx.lineTo(94, 256);
  ctx.moveTo(94, 232);
  ctx.lineTo(34, 256);
  ctx.moveTo(38, 296);
  ctx.quadraticCurveTo(64, 328, 90, 294);
  ctx.stroke();

  // Dark clotted blood splatters
  ctx.fillStyle = 'rgba(69, 10, 10, 0.65)';
  for (const [bx, by, br] of [
    [26, 78, 12],
    [98, 156, 15],
    [34, 284, 18],
    [88, 344, 16],
  ] as const) {
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCurvedTalismanGeo(width: number, height: number, bendZ: number): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(width, height, 2, 10);
  // Anchor pivot at top edge (y = 0 down to -height) so strip drapes & flutters naturally from top!
  geo.translate(0, -height * 0.5, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const u = Math.min(1, Math.max(0, -y / Math.max(0.001, height)));
    const zCurve = Math.sin(u * Math.PI * 0.85) * bendZ + Math.sin(u * Math.PI * 2.4) * (bendZ * 0.22);
    pos.setZ(i, pos.getZ(i) + zCurve);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function createCyanDiagnosticScreenTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#04131e';
  ctx.fillRect(0, 0, 256, 160);
  ctx.strokeStyle = '#06b6d4';
  ctx.lineWidth = 3;
  ctx.strokeRect(6, 6, 244, 148);

  ctx.fillStyle = '#22d3ee';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('SMC-DIAG // KHU G NODE', 16, 26);

  ctx.strokeStyle = '#67e8f9';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let x = 16; x <= 238; x += 4) {
    const y = 74 + Math.sin(x * 0.11) * 18 + Math.cos(x * 0.27) * 7;
    if (x === 16) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  ctx.fillStyle = '#38bdf8';
  ctx.font = '12px monospace';
  ctx.fillText('AI_GATE: BYPASS READY', 16, 118);
  ctx.fillStyle = '#34d399';
  ctx.fillText('SIGNAL: 98.4% LOCKED', 16, 138);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeNameBadgeSprite(
  name: string,
  role: string,
  accent: string,
): {
  sprite: THREE.Sprite;
  tex: THREE.CanvasTexture;
  mat: THREE.SpriteMaterial;
} {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(8, 12, 22, 0.86)';
  ctx.beginPath();
  ctx.roundRect(12, 14, 488, 100, 18);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(name, 256, 58);

  ctx.fillStyle = accent;
  ctx.font = '600 22px "Segoe UI", sans-serif';
  ctx.fillText(role, 256, 94);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.96, 0.24, 1);
  return { sprite, tex, mat };
}

interface NpcVisualSpec {
  modelUrl: string;
  rigKind: 'rpm' | 'quaternius';
  height: number;
  accentHex: string;
  /** Smooth clothing/hair tint slots ONLY — NEVER overwrites Skin, Eye, Eyebrows, or wipes std.map! */
  clothingSlotColors: Record<string, number>;
  /** Overall subtle PBR tint multiplier for textured RPM avatars (keeps full diffuse + normal maps intact!). */
  rpmColorTint?: number;
  rpmEmissiveTint?: number;
}

const NPC_VISUALS: Record<DntuNpcId, NpcVisualSpec> = {
  npc_thay_khai: {
    modelUrl: '/horror/models/coworker-tuan.glb',
    rigKind: 'rpm',
    height: 1.79,
    accentHex: '#f59e0b',
    clothingSlotColors: {},
    rpmColorTint: 0xd0d4dc, // Dark charcoal suit lighting grade while preserving full RPM face/eyes/folds texture
    rpmEmissiveTint: 0x1c202b,
  },
  npc_tuan_kiet: {
    modelUrl: '/horror/models/coworker-tuan.glb',
    rigKind: 'rpm',
    height: 1.75,
    accentHex: '#34d399',
    clothingSlotColors: {},
    rpmColorTint: 0xcbe4f5, // Cool cyan-slate tech hoodie tint while preserving full RPM face/eyes/folds texture
    rpmEmissiveTint: 0x162b3a,
  },
  npc_khanh_linh: {
    modelUrl: '/horror/models/teammate-3.glb', // Female casual rig
    rigKind: 'quaternius',
    height: 1.65,
    accentHex: '#38bdf8',
    clothingSlotColors: {
      White: 0xe2e8f0, // DNTU crisp white student blouse
      Orange: 0x1e293b, // Dark navy student skirt/trousers
      Grey: 0x18181b, // Dark loafers
      Hair_Blond: 0x1a1412,
      Hair_Brown: 0x120e0c,
    },
  },
  npc_bac_hung: {
    modelUrl: '/horror/models/teammate-4.glb', // Male uniform suit rig
    rigKind: 'quaternius',
    height: 1.72,
    accentHex: '#60a5fa',
    clothingSlotColors: {
      Suit: 0x1b365d, // Vietnamese dark-blue security uniform
      White: 0x93c5fd, // Light sky-blue security shirt
      Tie: 0x0f172a, // Dark navy tie
      Black: 0x111827, // Guard boots
      Hair: 0x4b5563, // Salt-and-pepper graying hair
    },
  },
  npc_minh_anh: {
    modelUrl: '/horror/models/teammate-2.glb', // Female hospitality suit rig
    rigKind: 'quaternius',
    height: 1.66,
    accentHex: '#fb7185',
    clothingSlotColors: {
      Black: 0x6b1420, // 5-Star Hotel burgundy waistcoat/blazer
      White: 0xf5efe6, // Crisp ivory dress shirt
      Hair_Blond: 0x261811,
      Hair_Brown: 0x1c120c,
    },
  },
  npc_co_thao: {
    modelUrl: '/horror/models/teammate-3.glb', // Female casual rig
    rigKind: 'quaternius',
    height: 1.61,
    accentHex: '#a78bfa',
    clothingSlotColors: {
      White: 0x164e35, // Forest-emerald dormitory manager cardigan
      Orange: 0x334155, // Slate trousers
      Grey: 0x1e293b, // Dark shoes
      Hair_Blond: 0x2c2523,
      Hair_Brown: 0x3f3734,
    },
  },
};

/**
 * Preserves ALL existing `map`, `normalMap`, `roughnessMap`, and `metalnessMap` textures on human NPCs
 * (NEVER sets `std.map = null`!) and smoothly tints ONLY clothing slots while protecting `Eye`, `Eyebrows`,
 * `Brown` (female eye iris slot on `teammate-2/3`), and `Skin` from ever turning into flat blank plastic!
 */
function styleHumanNpcMaterials(
  root: THREE.Object3D,
  spec: NpcVisualSpec,
  rpmFallbackDiffuse: THREE.Texture | null,
): { mats: THREE.MeshStandardMaterial[]; disposables: Array<{ dispose: () => void }> } {
  const mats: THREE.MeshStandardMaterial[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;

    const orig = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const cloned = orig.map((m) => {
      const old = m as THREE.MeshStandardMaterial | undefined;
      const matName = old?.name ?? '';

      if (spec.rigKind === 'rpm') {
        const diffuse = old?.map ?? rpmFallbackDiffuse ?? null;
        const std = new THREE.MeshStandardMaterial({
          name: matName,
          map: diffuse,
          normalMap: old?.normalMap ?? null,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: old?.roughnessMap ?? null,
          metalnessMap: old?.metalnessMap ?? null,
          color: new THREE.Color(spec.rpmColorTint ?? 0xffffff),
          roughness: 0.7,
          metalness: 0.05,
          emissiveMap: diffuse,
          emissive: new THREE.Color(spec.rpmEmissiveTint ?? 0x202836),
          emissiveIntensity: 0.2,
        });
        mats.push(std);
        addDisposable(disposables, std);
        return std;
      }

      const isProtectedFaceFeature = /^(Eye|Eyebrows|Skin|Brown)$/i.test(matName);
      const isEye = /^(Eye|Brown)$/i.test(matName);
      const isSkin = /^Skin$/i.test(matName);

      const std = new THREE.MeshStandardMaterial({
        name: matName,
        map: old?.map ?? null,
        normalMap: old?.normalMap ?? null,
        roughnessMap: old?.roughnessMap ?? null,
        metalnessMap: old?.metalnessMap ?? null,
        roughness: isEye ? 0.22 : isSkin ? 0.64 : 0.76,
        metalness: isEye ? 0.08 : 0.04,
      });

      if (old?.color) {
        std.color.copy(old.color);
      }

      if (!isProtectedFaceFeature && spec.clothingSlotColors[matName] !== undefined) {
        // Tint clothing smoothly WITHOUT ever wiping std.map!
        std.color.setHex(spec.clothingSlotColors[matName]!);
      } else if (isSkin) {
        // Gentle warm subsurface readability in dark rooms while keeping native shaded skin tone & map
        std.emissive.setHex(0x1c100b);
        std.emissiveIntensity = 0.12;
      }

      if (std.map) {
        std.emissiveMap = std.map;
        if (std.emissiveIntensity === 0) {
          std.emissive.setHex(0x18202c);
          std.emissiveIntensity = 0.16;
        }
      }

      mats.push(std);
      addDisposable(disposables, std);
      return std;
    });

    mesh.material = cloned.length === 1 ? cloned[0]! : cloned;
  });

  return { mats, disposables };
}

function disposeSkeletonTextures(root: THREE.Object3D): void {
  root.traverse((o) => {
    const sm = o as THREE.SkinnedMesh;
    if (sm.isSkinnedMesh && sm.skeleton) {
      sm.skeleton.dispose();
    }
  });
}

function attachElongatedBlackClaws(
  handSocket: THREE.Group,
  sideSign: 1 | -1,
  transparent: boolean,
  opacity: number,
  matsOut: THREE.MeshStandardMaterial[],
  disposables: Array<{ dispose: () => void }>,
  scaleMult = 1.0,
): void {
  const clawMat = new THREE.MeshStandardMaterial({
    color: 0x09070a,
    roughness: 0.28,
    metalness: 0.34,
    emissive: 0x320509,
    emissiveIntensity: 0.36,
    transparent,
    opacity,
  });
  const segUpperGeo = new THREE.CylinderGeometry(
    0.0055 * scaleMult,
    0.0085 * scaleMult,
    0.068 * scaleMult,
    7,
  );
  const talonTipGeo = new THREE.ConeGeometry(0.0065 * scaleMult, 0.078 * scaleMult, 7);
  addDisposable(disposables, clawMat, segUpperGeo, talonTipGeo);
  matsOut.push(clawMat);

  for (let i = 0; i < 5; i++) {
    const isThumb = i === 0;
    const spread = (i - 2) * 0.014 * scaleMult;
    const fingerGroup = new THREE.Group();
    if (isThumb) {
      fingerGroup.position.set(-sideSign * 0.026 * scaleMult, -0.028 * scaleMult, 0.028 * scaleMult);
      fingerGroup.rotation.set(-0.48, sideSign * 0.35, sideSign * 0.42);
    } else {
      fingerGroup.position.set(spread, -0.052 * scaleMult, 0.012 * scaleMult);
      fingerGroup.rotation.set(-0.24 - (i % 2) * 0.08, 0, (i - 2) * 0.08);
    }

    const upper = new THREE.Mesh(segUpperGeo, clawMat);
    upper.position.y = -0.032 * scaleMult;
    const tip = new THREE.Mesh(talonTipGeo, clawMat);
    tip.position.set(0, -0.094 * scaleMult, 0.018 * scaleMult);
    tip.rotation.x = Math.PI + 0.42; // Hooked talon curving inward!
    fingerGroup.add(upper, tip);
    handSocket.add(fingerGroup);
  }
}

/**
 * Manages ALL 6 realistic Human NPCs, ALL 4 nightmarish Horror Entities, the dedicated close-up 3D
 * Jumpscare Lunge Rig (`0.52m` dead-center in front of `camera`), and 3D Cutscene Actors strictly on
 * the active floor with ZERO GPU memory leaks across floor switches.
 */
export class DntuCharacterDirector {
  private readonly scene: THREE.Scene;
  private readonly assets: HorrorAssetManager;
  private readonly npcs = new Map<DntuNpcId, SpawnedNpc>();
  private readonly entities = new Map<DntuEntityKind, SpawnedEntity>();
  private readonly cutsceneActors: SpawnedCutsceneActor[] = [];

  private rpmAnimClips: Partial<Record<RpmAnimName, THREE.AnimationClip>> | null = null;
  private rpmAnimLoading: Promise<Partial<Record<RpmAnimName, THREE.AnimationClip>>> | null = null;
  private rpmDiffuseTex: THREE.Texture | null = null;

  private jumpscareRig: JumpscareCloseUpRig | null = null;
  private jumpscareBuilding: Promise<JumpscareCloseUpRig | null> | null = null;
  private jumpscareKind: DntuEntityKind = 'entity_ngoc_vy';
  private jumpscareDurationSec = 0;
  private jumpscareElapsedSec = 0;
  private nameSpritesVisible = true;
  private jumpscareActive = false;

  private readonly lastPlayerPos = new THREE.Vector3(0, 9999, 0);
  private activeFloorId: DntuFloorId | null = null;
  private activeAct: DntuActId = 1;
  private syncToken = 0;
  private cutsceneToken = 0;
  private rigToken = 0;

  constructor(scene: THREE.Scene, assets: HorrorAssetManager) {
    this.scene = scene;
    this.assets = assets;
  }

  public getNpcs(): ReadonlyMap<DntuNpcId, SpawnedNpc> {
    return this.npcs;
  }

  public getEntities(): ReadonlyMap<DntuEntityKind, SpawnedEntity> {
    return this.entities;
  }

  private async ensureRpmAssets(): Promise<{
    clips: Partial<Record<RpmAnimName, THREE.AnimationClip>>;
    diffuse: THREE.Texture | null;
  }> {
    if (!this.rpmDiffuseTex) {
      const tex = await this.assets
        .loadTexture('/horror/textures/coworker-tuan-diffuse.webp')
        .catch(() => null);
      if (tex) {
        tex.flipY = false;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        this.rpmDiffuseTex = tex;
      }
    }
    if (this.rpmAnimClips) {
      return { clips: this.rpmAnimClips, diffuse: this.rpmDiffuseTex };
    }
    if (!this.rpmAnimLoading) {
      this.rpmAnimLoading = Promise.all([
        this.assets.loadAnimations('/horror/models/anim-m-idle.glb'),
        this.assets.loadAnimations('/horror/models/anim-m-idle-var.glb'),
        this.assets.loadAnimations('/horror/models/anim-m-talk.glb'),
        this.assets.loadAnimations('/horror/models/anim-m-walk.glb'),
      ]).then(([idle, idleVar, talk, walk]) => {
        const clips: Partial<Record<RpmAnimName, THREE.AnimationClip>> = {};
        if (idle[0]) clips.idle = makeInPlaceClip(idle[0]);
        if (idleVar[0]) clips.idleVar = makeInPlaceClip(idleVar[0]);
        if (talk[0]) clips.talk = makeInPlaceClip(talk[0]);
        if (walk[0]) clips.walk = makeInPlaceClip(walk[0]);
        this.rpmAnimClips = clips;
        this.rpmAnimLoading = null;
        return clips;
      });
    }
    const clips = await this.rpmAnimLoading;
    return { clips, diffuse: this.rpmDiffuseTex };
  }

  private createRpmAnimController(
    modelRoot: THREE.Object3D,
    clips: Partial<Record<RpmAnimName, THREE.AnimationClip>>,
    initialClip: RpmAnimName,
    disposables: Array<{ dispose: () => void }>,
  ): RpmAnimController {
    const mixer = new THREE.AnimationMixer(modelRoot);
    const actions: Partial<Record<RpmAnimName, THREE.AnimationAction>> = {};
    for (const [key, clip] of Object.entries(clips) as Array<
      [RpmAnimName, THREE.AnimationClip | undefined]
    >) {
      if (!clip) continue;
      const act = mixer.clipAction(clip);
      act.setLoop(THREE.LoopRepeat, Infinity);
      actions[key] = act;
    }
    const ctrl: RpmAnimController = { modelRoot, mixer, actions, activeName: null };
    this.switchRpmAction(ctrl, initialClip, 0);
    mixer.update(0.016);
    addDisposable(disposables, {
      dispose: () => {
        mixer.stopAllAction();
        mixer.uncacheRoot(modelRoot);
      },
    });
    return ctrl;
  }

  private switchRpmAction(ctrl: RpmAnimController, desired: RpmAnimName, fadeSec = 0.22): void {
    const next = ctrl.actions[desired] ?? ctrl.actions.idle ?? ctrl.actions.talk;
    if (!next || ctrl.activeName === desired) return;
    const prev = ctrl.activeName ? ctrl.actions[ctrl.activeName] : undefined;
    ctrl.activeName = desired;
    next.reset();
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.play();
    if (prev && prev !== next && fadeSec > 0) {
      prev.crossFadeTo(next, fadeSec, false);
    } else if (prev && prev !== next) {
      prev.stop();
    }
  }

  private disposeJumpscareRig(): void {
    this.rigToken += 1;
    this.jumpscareBuilding = null;
    this.jumpscareActive = false;
    this.jumpscareDurationSec = 0;
    this.jumpscareElapsedSec = 0;
    if (this.jumpscareRig) {
      this.scene.remove(this.jumpscareRig.root);
      this.scene.remove(this.jumpscareRig.strobeLight);
      disposeSkeletonTextures(this.jumpscareRig.root);
      for (const d of this.jumpscareRig.disposables) d.dispose();
      this.jumpscareRig = null;
    }
  }

  public clearCutsceneActors(): void {
    this.cutsceneToken += 1;
    for (const actor of this.cutsceneActors) {
      this.scene.remove(actor.root);
      disposeSkeletonTextures(actor.root);
      for (const d of actor.disposables) d.dispose();
    }
    this.cutsceneActors.length = 0;
  }

  public setNameSpritesVisible(visible: boolean): void {
    this.nameSpritesVisible = visible;
    for (const npc of this.npcs.values()) {
      npc.nameSprite.visible = visible;
    }
  }

  public setCutsceneActorPose(group: THREE.Group, anim?: string): void {
    const found = this.cutsceneActors.find((a) => a.root === group);
    if (!found || found.isEntity) return;
    found.npcPose = anim === 'cower' ? 'cower' : anim === 'talk' ? 'talk' : 'idle';
  }

  public async prewarmJumpscareRig(): Promise<void> {
    await this.ensureJumpscareRig();
  }

  public setJumpscareForceCompileVisible(forceVisible: boolean, camera?: THREE.PerspectiveCamera): void {
    const js = this.jumpscareRig;
    if (!js) return;
    if (forceVisible) {
      if (camera) {
        camera.updateMatrixWorld(true);
        TMP_CAM_FWD.set(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
        TMP_CAM_UP.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
        js.root.position
          .copy(camera.position)
          .addScaledVector(TMP_CAM_FWD, 0.75)
          .addScaledVector(TMP_CAM_UP, -1.52);
        js.strobeLight.position.copy(camera.position).addScaledVector(TMP_CAM_FWD, 0.3);
      }
      js.strobeLight.intensity = 2.6;
      for (const grp of Object.values(js.accentGroups)) {
        grp.visible = true;
      }
      js.root.visible = true;
      js.root.updateMatrixWorld(true);
    } else {
      js.root.visible = this.jumpscareActive;
      if (!this.jumpscareActive) {
        js.strobeLight.intensity = 0;
      }
      this.syncJumpscareKindAccents(this.jumpscareKind);
    }
  }

  public clearFloor(): void {
    this.syncToken += 1;
    this.activeFloorId = null;
    for (const npc of this.npcs.values()) {
      this.scene.remove(npc.root);
      disposeSkeletonTextures(npc.root);
      for (const d of npc.disposables) d.dispose();
    }
    this.npcs.clear();
    for (const ent of this.entities.values()) {
      this.scene.remove(ent.root);
      disposeSkeletonTextures(ent.root);
      for (const d of ent.disposables) d.dispose();
    }
    this.entities.clear();
    this.clearCutsceneActors();
    // Reset active lunge state without destroying the prewarmed close-up rig (0ms hitch + 0 GPU leak!)
    this.jumpscareActive = false;
    this.jumpscareDurationSec = 0;
    this.jumpscareElapsedSec = 0;
    if (this.jumpscareRig) {
      this.jumpscareRig.root.visible = false;
      this.jumpscareRig.strobeLight.intensity = 0;
    }
  }

  private async buildNpcInstance(
    npcId: DntuNpcId,
    x: number,
    y: number,
    z: number,
    yaw: number,
    pose: DntuNpcPlacement['pose'],
    badgeInfo: { name: string; roleVi: string } | null,
  ): Promise<{
    root: THREE.Group;
    rig: CharacterRig;
    sockets: BoneSocket[];
    rpmAnim: RpmAnimController | null;
    nameSprite: THREE.Sprite | null;
    disposables: Array<{ dispose: () => void }>;
  } | null> {
    const spec = NPC_VISUALS[npcId];
    const [loaded, rpmBundle] = await Promise.all([
      this.assets.loadMonster(spec.modelUrl, spec.height),
      spec.rigKind === 'rpm' ? this.ensureRpmAssets() : Promise.resolve(null),
    ]);
    if (!loaded) return null;

    const root = new THREE.Group();
    root.name = `dntu_npc_${npcId}`;
    root.position.set(x, y, z);
    root.rotation.y = yaw;
    root.add(loaded.scene);

    const { disposables } = styleHumanNpcMaterials(loaded.scene, spec, rpmBundle?.diffuse ?? null);
    const rig = captureSkeleton(loaded.scene, spec.rigKind);

    // Ground contact-shadow disc so every NPC feels physically grounded on the floor
    root.add(createContactShadowDisc(0.42, 0.62, disposables));

    // Capture upright Head & Spine reference orientations before applying pose offsets
    root.updateMatrixWorld(true);
    const headRefInv = rig.rawHead ? captureBoneRefQuatInv(root, rig.rawHead) : undefined;
    const spineRefInv = rig.rawSpine ? captureBoneRefQuatInv(root, rig.rawSpine) : undefined;

    let rpmAnim: RpmAnimController | null = null;
    if (spec.rigKind === 'rpm' && rpmBundle && Object.keys(rpmBundle.clips).length > 0) {
      const initialClip: RpmAnimName = pose === 'talk' ? 'talk' : 'idle';
      rpmAnim = this.createRpmAnimController(loaded.scene, rpmBundle.clips, initialClip, disposables);
    } else if (spec.rigKind === 'quaternius') {
      // Lower arms from T-pose before capturing neutral wrist reference quaternions
      applyBoneDelta(rig.armL, 0, 0, -1.32);
      applyBoneDelta(rig.armR, 0, 0, 1.32);
    }
    root.updateMatrixWorld(true);
    const handLRefInv = rig.rawHandL ? captureBoneRefQuatInv(root, rig.rawHandL) : undefined;
    const handRRefInv = rig.rawHandR ? captureBoneRefQuatInv(root, rig.rawHandR) : undefined;

    const sockets: BoneSocket[] = [];
    this.attachNpcSignatureProps(
      npcId,
      spec.height,
      root,
      rig,
      sockets,
      { headRefInv, spineRefInv, handLRefInv, handRRefInv },
      disposables,
    );

    let nameSprite: THREE.Sprite | null = null;
    if (badgeInfo) {
      const badge = makeNameBadgeSprite(badgeInfo.name, badgeInfo.roleVi, spec.accentHex);
      badge.sprite.position.set(0, spec.height + 0.25, 0);
      badge.sprite.visible = this.nameSpritesVisible;
      root.add(badge.sprite);
      addDisposable(disposables, badge.tex, badge.mat);
      nameSprite = badge.sprite;
    }

    // Apply initial pose immediately so frame 0 NEVER flashes T-pose
    this.poseHumanCharacter(root, rig, rpmAnim, pose, 0, 0, false);
    updateSockets(sockets, root);

    return { root, rig, sockets, rpmAnim, nameSprite, disposables };
  }

  /** Synchronizes NPCs for the currently mounted floor & active campaign Act. */
  public async syncFloorNpcs(floorId: DntuFloorId, act: DntuActId): Promise<void> {
    if (this.activeFloorId === floorId && this.activeAct === act && this.npcs.size > 0) return;
    this.activeFloorId = floorId;
    this.activeAct = act;
    const token = ++this.syncToken;

    for (const npc of this.npcs.values()) {
      this.scene.remove(npc.root);
      disposeSkeletonTextures(npc.root);
      for (const d of npc.disposables) d.dispose();
    }
    this.npcs.clear();

    const placements = DNTU_NPC_PLACEMENTS.filter(
      (p) => p.floorId === floorId && act >= p.minAct && act <= p.maxAct,
    );

    await Promise.all(
      placements.map(async (pl) => {
        const built = await this.buildNpcInstance(pl.npcId, pl.x, pl.y, pl.z, pl.yaw, pl.pose, {
          name: pl.name,
          roleVi: pl.roleVi,
        });
        if (!built) return;
        if (token !== this.syncToken) {
          disposeSkeletonTextures(built.root);
          for (const d of built.disposables) d.dispose();
          return;
        }
        this.scene.add(built.root);
        this.npcs.set(pl.npcId, {
          placement: pl,
          root: built.root,
          rig: built.rig,
          nameSprite: built.nameSprite!,
          baseY: pl.y,
          phase: Math.random() * Math.PI * 2,
          disposables: built.disposables,
          sockets: built.sockets,
          rpmAnim: built.rpmAnim,
        });
      }),
    );
  }

  private computeEyeAndCrownOffsets(
    root: THREE.Group,
    rig: CharacterRig,
    totalHeight: number,
  ): {
    eyeY: number;
    eyeZ: number;
    crownY: number;
  } {
    if (!rig.rawHead) {
      return { eyeY: 0.1, eyeZ: 0.1, crownY: 0.18 };
    }
    const headPos = getBoneRootPos(root, rig.rawHead, new THREE.Vector3());
    if (rig.rawLeftEye && rig.rawRightEye) {
      const le = getBoneRootPos(root, rig.rawLeftEye, new THREE.Vector3());
      const re = getBoneRootPos(root, rig.rawRightEye, new THREE.Vector3());
      return {
        eyeY: (le.y + re.y) * 0.5 - headPos.y,
        eyeZ: (le.z + re.z) * 0.5 - headPos.z + 0.016,
        crownY: Math.max(0.16, totalHeight - headPos.y - 0.03),
      };
    }
    const span = rig.rawHeadEnd
      ? Math.max(0.18, getBoneRootPos(root, rig.rawHeadEnd, new THREE.Vector3()).y - headPos.y)
      : Math.max(0.2, totalHeight - headPos.y);
    return {
      eyeY: span * 0.44,
      eyeZ: span * 0.44,
      crownY: span * 0.74,
    };
  }

  /**
   * Sculpts multi-part curved 3D signature props (`CylinderGeometry` / `SphereGeometry` / `TorusGeometry`)
   * mounted onto bone-following sockets so every NPC silhouette is unmistakable and moves organically!
   */
  private attachNpcSignatureProps(
    npcId: DntuNpcId,
    height: number,
    root: THREE.Group,
    rig: CharacterRig,
    sockets: BoneSocket[],
    refs: {
      headRefInv?: THREE.Quaternion;
      spineRefInv?: THREE.Quaternion;
      handLRefInv?: THREE.Quaternion;
      handRRefInv?: THREE.Quaternion;
    },
    disposables: Array<{ dispose: () => void }>,
  ): void {
    const { eyeY, eyeZ, crownY } = this.computeEyeAndCrownOffsets(root, rig, height);

    switch (npcId) {
      case 'npc_thay_khai': {
        // 1. Metal-frame glasses with translucent lenses locked onto Head eye level
        const headSock = createBoneSocket(root, rig.rawHead, 'full', sockets, refs.headRefInv);
        const frameMat = new THREE.MeshStandardMaterial({
          color: 0xcbd5e1,
          metalness: 0.88,
          roughness: 0.22,
        });
        const lensMat = new THREE.MeshStandardMaterial({
          color: 0xbae6fd,
          metalness: 0.22,
          roughness: 0.08,
          transparent: true,
          opacity: 0.36,
          emissive: 0x38bdf8,
          emissiveIntensity: 0.16,
          side: THREE.DoubleSide,
        });
        const rimGeo = new THREE.TorusGeometry(0.021, 0.0022, 8, 24);
        const lensGeo = new THREE.CircleGeometry(0.0195, 20);
        const bridgeGeo = new THREE.TorusGeometry(0.011, 0.0018, 6, 14, Math.PI);
        const templeGeo = new THREE.CylinderGeometry(0.0016, 0.0016, 0.095, 8);
        templeGeo.rotateX(Math.PI / 2);
        addDisposable(disposables, frameMat, lensMat, rimGeo, lensGeo, bridgeGeo, templeGeo);

        for (const sx of [-0.031, 0.031]) {
          const rim = new THREE.Mesh(rimGeo, frameMat);
          rim.position.set(sx, eyeY, eyeZ);
          const lens = new THREE.Mesh(lensGeo, lensMat);
          lens.position.set(sx, eyeY, eyeZ + 0.0006);
          headSock.add(rim, lens);
        }
        const bridge = new THREE.Mesh(bridgeGeo, frameMat);
        bridge.position.set(0, eyeY + 0.003, eyeZ + 0.002);
        headSock.add(bridge);
        for (const sx of [-0.052, 0.052]) {
          const arm = new THREE.Mesh(templeGeo, frameMat);
          arm.position.set(sx, eyeY, eyeZ - 0.046);
          headSock.add(arm);
        }

        // 2. Tailored dark-charcoal academic blazer collar/lapels & crimson faculty tie on Spine2
        const spineSock = createBoneSocket(root, rig.rawSpine, 'full', sockets, refs.spineRefInv);
        const suitMat = new THREE.MeshStandardMaterial({ color: 0x1c202b, roughness: 0.76, metalness: 0.06 });
        const collarMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55 });
        const tieMat = new THREE.MeshStandardMaterial({ color: 0x881337, roughness: 0.48, metalness: 0.08 });
        const lapelGeo = new THREE.CylinderGeometry(0.018, 0.032, 0.24, 10);
        const shirtGeo = new THREE.ConeGeometry(0.058, 0.17, 12);
        const knotGeo = new THREE.SphereGeometry(0.018, 10, 10);
        const tieBladeGeo = new THREE.CylinderGeometry(0.012, 0.022, 0.21, 8);
        const jacketBackGeo = new THREE.CylinderGeometry(
          0.168,
          0.156,
          0.44,
          16,
          1,
          false,
          Math.PI * 0.55,
          Math.PI * 0.9,
        );
        addDisposable(
          disposables,
          suitMat,
          collarMat,
          tieMat,
          lapelGeo,
          shirtGeo,
          knotGeo,
          tieBladeGeo,
          jacketBackGeo,
        );

        const jacketBack = new THREE.Mesh(jacketBackGeo, suitMat);
        jacketBack.scale.set(1.06, 1, 0.72);
        jacketBack.position.set(0, -0.02, -0.01);
        spineSock.add(jacketBack);

        for (const side of [-1, 1]) {
          const lapel = new THREE.Mesh(lapelGeo, suitMat);
          lapel.scale.set(1.1, 1, 0.35);
          lapel.position.set(side * 0.058, 0.075, 0.118);
          lapel.rotation.z = -side * 0.26;
          spineSock.add(lapel);
        }
        const shirtV = new THREE.Mesh(shirtGeo, collarMat);
        shirtV.scale.set(1, 1, 0.25);
        shirtV.rotation.x = Math.PI;
        shirtV.position.set(0, 0.115, 0.114);
        const knot = new THREE.Mesh(knotGeo, tieMat);
        knot.scale.set(1, 0.9, 0.55);
        knot.position.set(0, 0.155, 0.126);
        const tieBlade = new THREE.Mesh(tieBladeGeo, tieMat);
        tieBlade.scale.set(1, 1, 0.28);
        tieBlade.position.set(0, 0.048, 0.128);
        spineSock.add(shirtV, knot, tieBlade);

        // 3. Sculpted multi-part rounded leather briefcase hanging from RightHand
        const handRSock = createBoneSocket(root, rig.rawHandR, 'gravity', sockets, refs.handRRefInv);
        const leatherMat = new THREE.MeshStandardMaterial({
          color: 0x4a2511,
          roughness: 0.46,
          metalness: 0.14,
        });
        const brassMat = new THREE.MeshStandardMaterial({
          color: 0xd97706,
          roughness: 0.28,
          metalness: 0.84,
        });
        const caseCoreGeo = new THREE.BoxGeometry(0.084, 0.26, 0.38);
        const bolsterGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.38, 14);
        bolsterGeo.rotateX(Math.PI / 2);
        const handleGeo = new THREE.TorusGeometry(0.048, 0.0085, 10, 20, Math.PI);
        handleGeo.rotateY(Math.PI / 2);
        const claspGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.028, 10);
        addDisposable(disposables, leatherMat, brassMat, caseCoreGeo, bolsterGeo, handleGeo, claspGeo);

        const caseGroup = new THREE.Group();
        caseGroup.position.set(-0.04, -0.21, 0.02);
        const core = new THREE.Mesh(caseCoreGeo, leatherMat);
        const topRoll = new THREE.Mesh(bolsterGeo, leatherMat);
        topRoll.position.y = 0.13;
        const botRoll = new THREE.Mesh(bolsterGeo, leatherMat);
        botRoll.position.y = -0.13;
        const handle = new THREE.Mesh(handleGeo, leatherMat);
        handle.position.y = 0.168;
        for (const cz of [-0.1, 0.1]) {
          const clasp = new THREE.Mesh(claspGeo, brassMat);
          clasp.position.set(-0.043, 0.06, cz);
          caseGroup.add(clasp);
        }
        caseGroup.add(core, topRoll, botRoll, handle);
        handRSock.add(caseGroup);
        break;
      }

      case 'npc_tuan_kiet': {
        // 1. Curved multi-part ergonomic hardshell tech backpack on Spine2
        const spineSock = createBoneSocket(root, rig.rawSpine, 'full', sockets, refs.spineRefInv);
        const packMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.48, metalness: 0.24 });
        const accentMat = new THREE.MeshStandardMaterial({
          color: 0x06b6d4,
          emissive: 0x22d3ee,
          emissiveIntensity: 1.35,
          roughness: 0.25,
        });
        const shellGeo = new THREE.CapsuleGeometry(0.135, 0.19, 10, 18);
        const pocketGeo = new THREE.CylinderGeometry(0.036, 0.032, 0.16, 12);
        const strapGeo = new THREE.TorusGeometry(0.13, 0.016, 8, 20, Math.PI * 0.88);
        const ledBarGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.16, 10);
        ledBarGeo.rotateZ(Math.PI / 2);
        addDisposable(disposables, packMat, accentMat, shellGeo, pocketGeo, strapGeo, ledBarGeo);

        const packShell = new THREE.Mesh(shellGeo, packMat);
        packShell.scale.set(1.08, 1, 0.62);
        packShell.position.set(0, 0.04, -0.165);
        const ledStrip = new THREE.Mesh(ledBarGeo, accentMat);
        ledStrip.position.set(0, 0.09, -0.252);
        spineSock.add(packShell, ledStrip);
        for (const sx of [-0.145, 0.145]) {
          const sidePocket = new THREE.Mesh(pocketGeo, packMat);
          sidePocket.position.set(sx, -0.03, -0.15);
          spineSock.add(sidePocket);
        }
        for (const sx of [-0.095, 0.095]) {
          const strap = new THREE.Mesh(strapGeo, packMat);
          strap.rotation.y = Math.PI / 2;
          strap.position.set(sx, 0.06, -0.02);
          spineSock.add(strap);
        }

        // 2. Glowing cyan diagnostic tablet held in RightHand
        const handRSock = createBoneSocket(root, rig.rawHandR, 'full', sockets, refs.handRRefInv);
        const screenTex = createCyanDiagnosticScreenTexture();
        const chassisMat = new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          metalness: 0.72,
          roughness: 0.28,
        });
        const screenMat = new THREE.MeshBasicMaterial({ map: screenTex });
        const tabBodyGeo = new THREE.BoxGeometry(0.24, 0.165, 0.014);
        const tabEdgeGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.24, 12);
        tabEdgeGeo.rotateZ(Math.PI / 2);
        const tabScreenGeo = new THREE.PlaneGeometry(0.218, 0.142);
        addDisposable(disposables, screenTex, chassisMat, screenMat, tabBodyGeo, tabEdgeGeo, tabScreenGeo);

        const tabGroup = new THREE.Group();
        tabGroup.position.set(0.08, -0.03, 0.12);
        tabGroup.rotation.set(-0.55, 0.18, 0.1);
        const body = new THREE.Mesh(tabBodyGeo, chassisMat);
        const topRail = new THREE.Mesh(tabEdgeGeo, chassisMat);
        topRail.position.y = 0.083;
        const botRail = new THREE.Mesh(tabEdgeGeo, chassisMat);
        botRail.position.y = -0.083;
        const scr = new THREE.Mesh(tabScreenGeo, screenMat);
        scr.position.z = 0.008;
        tabGroup.add(body, topRail, botRail, scr);
        handRSock.add(tabGroup);
        break;
      }

      case 'npc_bac_hung': {
        // 1. Sculpted multi-part Vietnamese security guard peaked cap (kepi) on Head
        const headSock = createBoneSocket(root, rig.rawHead, 'full', sockets, refs.headRefInv);
        const capNavyMat = new THREE.MeshStandardMaterial({
          color: 0x172e54,
          roughness: 0.62,
          metalness: 0.08,
        });
        const visorMat = new THREE.MeshStandardMaterial({
          color: 0x090d16,
          roughness: 0.22,
          metalness: 0.35,
        });
        const pipingMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
        const goldMat = new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: 0xca8a04,
          emissiveIntensity: 0.45,
          metalness: 0.85,
          roughness: 0.24,
        });
        const bandGeo = new THREE.CylinderGeometry(0.104, 0.098, 0.044, 22);
        const topCrownGeo = new THREE.CylinderGeometry(0.122, 0.104, 0.034, 22);
        const pipeGeo = new THREE.TorusGeometry(0.103, 0.0045, 8, 24);
        pipeGeo.rotateX(Math.PI / 2);
        const brimGeo = new THREE.CylinderGeometry(
          0.106,
          0.106,
          0.008,
          20,
          1,
          false,
          -Math.PI * 0.45,
          Math.PI * 0.9,
        );
        const badgeGeo = new THREE.SphereGeometry(0.017, 12, 10);
        addDisposable(
          disposables,
          capNavyMat,
          visorMat,
          pipingMat,
          goldMat,
          bandGeo,
          topCrownGeo,
          pipeGeo,
          brimGeo,
          badgeGeo,
        );

        const capGroup = new THREE.Group();
        capGroup.position.set(0, crownY, 0.008);
        capGroup.rotation.x = -0.08;
        const band = new THREE.Mesh(bandGeo, capNavyMat);
        const crown = new THREE.Mesh(topCrownGeo, capNavyMat);
        crown.position.y = 0.036;
        crown.rotation.x = -0.06;
        const pipe = new THREE.Mesh(pipeGeo, pipingMat);
        pipe.position.y = 0.019;
        const brim = new THREE.Mesh(brimGeo, visorMat);
        brim.position.set(0, -0.016, 0.032);
        brim.rotation.x = 0.24;
        const starBadge = new THREE.Mesh(badgeGeo, goldMat);
        starBadge.scale.set(1, 1.15, 0.42);
        starBadge.position.set(0, 0.022, 0.106);
        capGroup.add(band, crown, pipe, brim, starBadge);
        headSock.add(capGroup);

        // 2. Heavy cylindrical metal security flashlight in RightHand
        const handRSock = createBoneSocket(root, rig.rawHandR, 'full', sockets, refs.handRRefInv);
        const metalMat = new THREE.MeshStandardMaterial({
          color: 0x27303f,
          metalness: 0.82,
          roughness: 0.28,
        });
        const gripMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 });
        const lensGlowMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
        const barrelGeo = new THREE.CylinderGeometry(0.021, 0.02, 0.23, 16);
        barrelGeo.rotateX(Math.PI / 2);
        const headBezelGeo = new THREE.CylinderGeometry(0.036, 0.022, 0.056, 18);
        headBezelGeo.rotateX(Math.PI / 2);
        const gripRingGeo = new THREE.TorusGeometry(0.0215, 0.003, 6, 16);
        const torchLensGeo = new THREE.CircleGeometry(0.031, 16);
        addDisposable(
          disposables,
          metalMat,
          gripMat,
          lensGlowMat,
          barrelGeo,
          headBezelGeo,
          gripRingGeo,
          torchLensGeo,
        );

        const torch = new THREE.Group();
        torch.position.set(0, -0.035, 0.06);
        const barrel = new THREE.Mesh(barrelGeo, metalMat);
        const bezel = new THREE.Mesh(headBezelGeo, metalMat);
        bezel.position.z = 0.135;
        const lens = new THREE.Mesh(torchLensGeo, lensGlowMat);
        lens.position.z = 0.164;
        for (const gz of [-0.04, 0.0, 0.04]) {
          const gr = new THREE.Mesh(gripRingGeo, gripMat);
          gr.position.z = gz;
          torch.add(gr);
        }
        torch.add(barrel, bezel, lens);
        handRSock.add(torch);
        break;
      }

      case 'npc_khanh_linh': {
        // 1. Curved DNTU crimson lanyard + SRC badge + sculpted rounded leather crossbody bag on Spine
        const spineSock = createBoneSocket(root, rig.rawSpine, 'full', sockets, refs.spineRefInv);
        const ribbonMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55 });
        const cardMat = new THREE.MeshStandardMaterial({
          color: 0xf8fafc,
          emissive: 0x38bdf8,
          emissiveIntensity: 0.28,
          roughness: 0.3,
        });
        const bagLeatherMat = new THREE.MeshStandardMaterial({
          color: 0x6b3410,
          roughness: 0.52,
          metalness: 0.1,
        });
        const brassRingMat = new THREE.MeshStandardMaterial({
          color: 0xfbbf24,
          metalness: 0.85,
          roughness: 0.25,
        });

        const strapLegGeo = new THREE.CylinderGeometry(0.0038, 0.0038, 0.135, 8);
        const ringClaspGeo = new THREE.TorusGeometry(0.011, 0.0022, 6, 14);
        const idCardGeo = new THREE.CapsuleGeometry(0.032, 0.042, 6, 12);
        const bagPouchGeo = new THREE.CapsuleGeometry(0.072, 0.09, 10, 16);
        bagPouchGeo.rotateZ(Math.PI / 2);
        const crossStrapGeo = new THREE.TorusGeometry(0.21, 0.008, 8, 24, Math.PI * 1.05);
        addDisposable(
          disposables,
          ribbonMat,
          cardMat,
          bagLeatherMat,
          brassRingMat,
          strapLegGeo,
          ringClaspGeo,
          idCardGeo,
          bagPouchGeo,
          crossStrapGeo,
        );

        for (const side of [-1, 1]) {
          const leg = new THREE.Mesh(strapLegGeo, ribbonMat);
          leg.position.set(side * 0.032, 0.088, 0.106);
          leg.rotation.z = -side * 0.25;
          spineSock.add(leg);
        }
        const clasp = new THREE.Mesh(ringClaspGeo, brassRingMat);
        clasp.position.set(0, 0.035, 0.128);
        const card = new THREE.Mesh(idCardGeo, cardMat);
        card.scale.set(1, 1, 0.18);
        card.position.set(0, -0.025, 0.13);
        const pouch = new THREE.Mesh(bagPouchGeo, bagLeatherMat);
        pouch.scale.set(1, 0.88, 0.55);
        pouch.position.set(0.165, -0.22, 0.02);
        const crossStrap = new THREE.Mesh(crossStrapGeo, bagLeatherMat);
        crossStrap.rotation.set(0.15, 0.55, -0.75);
        crossStrap.position.set(0.02, 0.02, 0.01);
        spineSock.add(clasp, card, pouch, crossStrap);

        // 2. Rounded smartphone with glowing cyan SOS screen in RightHand
        const handRSock = createBoneSocket(root, rig.rawHandR, 'full', sockets, refs.handRRefInv);
        const phoneBodyMat = new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          metalness: 0.78,
          roughness: 0.24,
        });
        const phoneScrMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
        const phoneGeo = new THREE.CapsuleGeometry(0.034, 0.078, 8, 14);
        const phoneScrGeo = new THREE.PlaneGeometry(0.056, 0.115);
        addDisposable(disposables, phoneBodyMat, phoneScrMat, phoneGeo, phoneScrGeo);

        const phoneGroup = new THREE.Group();
        phoneGroup.position.set(0.01, -0.03, 0.055);
        phoneGroup.rotation.set(-0.55, -0.15, 0);
        const pBody = new THREE.Mesh(phoneGeo, phoneBodyMat);
        pBody.scale.set(1, 1, 0.22);
        const pScr = new THREE.Mesh(phoneScrGeo, phoneScrMat);
        pScr.position.z = 0.0085;
        phoneGroup.add(pBody, pScr);
        handRSock.add(phoneGroup);
        break;
      }

      case 'npc_minh_anh': {
        // 1. Sculpted gold oval 5-star hotel lapel pin on Spine
        const spineSock = createBoneSocket(root, rig.rawSpine, 'full', sockets, refs.spineRefInv);
        const goldPinMat = new THREE.MeshStandardMaterial({
          color: 0xfbbf24,
          emissive: 0xd97706,
          emissiveIntensity: 0.45,
          metalness: 0.88,
          roughness: 0.2,
        });
        const pinGeo = new THREE.SphereGeometry(0.022, 14, 12);
        addDisposable(disposables, goldPinMat, pinGeo);
        const pin = new THREE.Mesh(pinGeo, goldPinMat);
        pin.scale.set(1.35, 0.62, 0.28);
        pin.position.set(0.078, 0.13, 0.126);
        spineSock.add(pin);

        // 2. Round spun-silver hospitality tray with raised Torus rim & crystal goblet on RightHand
        const handRSock = createBoneSocket(root, rig.rawHandR, 'gravity', sockets, refs.handRRefInv);
        const silverMat = new THREE.MeshStandardMaterial({
          color: 0xe2e8f0,
          metalness: 0.88,
          roughness: 0.18,
        });
        const glassMat = new THREE.MeshStandardMaterial({
          color: 0xe0f2fe,
          metalness: 0.15,
          roughness: 0.08,
          transparent: true,
          opacity: 0.64,
        });
        const trayDiscGeo = new THREE.CylinderGeometry(0.155, 0.14, 0.011, 24);
        const trayRimGeo = new THREE.TorusGeometry(0.153, 0.0065, 8, 28);
        trayRimGeo.rotateX(Math.PI / 2);
        const gobletBaseGeo = new THREE.CylinderGeometry(0.026, 0.03, 0.006, 14);
        const gobletStemGeo = new THREE.CylinderGeometry(0.004, 0.005, 0.064, 10);
        const gobletBowlGeo = new THREE.SphereGeometry(
          0.034,
          14,
          12,
          0,
          Math.PI * 2,
          Math.PI * 0.28,
          Math.PI * 0.72,
        );
        addDisposable(
          disposables,
          silverMat,
          glassMat,
          trayDiscGeo,
          trayRimGeo,
          gobletBaseGeo,
          gobletStemGeo,
          gobletBowlGeo,
        );

        const trayGroup = new THREE.Group();
        trayGroup.position.set(-0.02, 0.015, 0.09);
        const disc = new THREE.Mesh(trayDiscGeo, silverMat);
        const rim = new THREE.Mesh(trayRimGeo, silverMat);
        rim.position.y = 0.007;
        const gBase = new THREE.Mesh(gobletBaseGeo, glassMat);
        gBase.position.y = 0.009;
        const gStem = new THREE.Mesh(gobletStemGeo, glassMat);
        gStem.position.y = 0.042;
        const gBowl = new THREE.Mesh(gobletBowlGeo, glassMat);
        gBowl.position.y = 0.094;
        trayGroup.add(disc, rim, gBase, gStem, gBowl);
        handRSock.add(trayGroup);
        break;
      }

      case 'npc_co_thao': {
        // 1. Dormitory roll-call clipboard with cylindrical spring clip & brass pen in LeftHand
        const handLSock = createBoneSocket(root, rig.rawHandL, 'full', sockets, refs.handLRefInv);
        const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.58 });
        const paperMat = new THREE.MeshStandardMaterial({ color: 0xfefce8, roughness: 0.72 });
        const chromeMat = new THREE.MeshStandardMaterial({
          color: 0xd1d5db,
          metalness: 0.86,
          roughness: 0.22,
        });
        const boardGeo = new THREE.BoxGeometry(0.21, 0.29, 0.012);
        const sheetGeo = new THREE.PlaneGeometry(0.18, 0.24);
        const clipCylGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.095, 12);
        clipCylGeo.rotateZ(Math.PI / 2);
        const penGeo = new THREE.CylinderGeometry(0.0045, 0.004, 0.135, 10);
        addDisposable(disposables, woodMat, paperMat, chromeMat, boardGeo, sheetGeo, clipCylGeo, penGeo);

        const clipGroup = new THREE.Group();
        clipGroup.position.set(-0.03, -0.02, 0.08);
        clipGroup.rotation.set(-0.48, -0.22, 0);
        const board = new THREE.Mesh(boardGeo, woodMat);
        const sheet = new THREE.Mesh(sheetGeo, paperMat);
        sheet.position.set(0, -0.01, 0.0075);
        const spring = new THREE.Mesh(clipCylGeo, chromeMat);
        spring.position.set(0, 0.13, 0.012);
        const pen = new THREE.Mesh(penGeo, chromeMat);
        pen.position.set(0.088, 0.01, 0.012);
        clipGroup.add(board, sheet, spring, pen);
        handLSock.add(clipGroup);

        // 2. Sculpted brass dorm master key ring + 3 hanging keys on RightHand
        const handRSock = createBoneSocket(root, rig.rawHandR, 'gravity', sockets, refs.handRRefInv);
        const brassKeyMat = new THREE.MeshStandardMaterial({
          color: 0xf59e0b,
          emissive: 0xb45309,
          emissiveIntensity: 0.35,
          metalness: 0.88,
          roughness: 0.22,
        });
        const ringGeo = new THREE.TorusGeometry(0.036, 0.0045, 10, 24);
        const keyBowGeo = new THREE.TorusGeometry(0.011, 0.0026, 8, 16);
        const keyShaftGeo = new THREE.CylinderGeometry(0.0028, 0.0028, 0.056, 8);
        addDisposable(disposables, brassKeyMat, ringGeo, keyBowGeo, keyShaftGeo);

        const ringGroup = new THREE.Group();
        ringGroup.position.set(0, -0.042, 0.02);
        const mainRing = new THREE.Mesh(ringGeo, brassKeyMat);
        ringGroup.add(mainRing);
        for (let k = -1; k <= 1; k++) {
          const kNode = new THREE.Group();
          kNode.position.set(k * 0.014, -0.034, 0);
          kNode.rotation.z = k * 0.18;
          const bow = new THREE.Mesh(keyBowGeo, brassKeyMat);
          const shaft = new THREE.Mesh(keyShaftGeo, brassKeyMat);
          shaft.position.y = -0.034;
          kNode.add(bow, shaft);
          ringGroup.add(kNode);
        }
        handRSock.add(ringGroup);
        break;
      }
    }
  }

  private async buildEntityInstance(
    kind: DntuEntityKind,
    name: string,
    x: number,
    y: number,
    z: number,
    yaw = 0,
  ): Promise<SpawnedEntity | null> {
    const disposables: Array<{ dispose: () => void }> = [];
    const mats: THREE.MeshStandardMaterial[] = [];
    const sockets: BoneSocket[] = [];
    const extra: EntityExtraRefs = {};

    // =========================================================================
    // 1. OÁN LINH LÊ NGỌC VY (K17-013) — 1.72m Broken-Neck Weeping Ghost
    // =========================================================================
    if (kind === 'entity_ngoc_vy') {
      const [loaded, shroudTex, calmFaceTex, smileTex] = await Promise.all([
        this.assets.loadMonster('/horror/models/red-eyed-demon.glb', 1.72),
        this.assets.loadTexture('/dntu-horror/textures/ngoc_vy_shroud.webp').catch(() => null),
        this.assets.loadTexture('/horror/textures/vn-ghost-face.webp').catch(() => null),
        this.assets.loadTexture('/horror/textures/vn-ghost-smile-face.png').catch(() => null),
      ]);
      if (!loaded) return null;

      if (smileTex) {
        smileTex.flipY = false;
        smileTex.colorSpace = THREE.SRGBColorSpace;
        smileTex.needsUpdate = true;
      }
      if (calmFaceTex) {
        calmFaceTex.flipY = false;
        calmFaceTex.colorSpace = THREE.SRGBColorSpace;
        calmFaceTex.needsUpdate = true;
      }

      const root = new THREE.Group();
      root.name = `dntu_entity_${kind}`;
      root.position.set(x, y, z);
      root.rotation.y = yaw;
      root.add(loaded.scene);
      root.add(createContactShadowDisc(0.46, 0.54, disposables));

      let faceMat: THREE.MeshStandardMaterial | null = null;
      let defaultFaceTex: THREE.Texture | null = calmFaceTex;

      loaded.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;

        const src = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const converted = src.map((m) => {
          const old = m as THREE.MeshStandardMaterial | undefined;
          const isFace = old?.name === 'VietnameseCorpseFaceMat' || /face|corpse/i.test(old?.name ?? '');
          if (isFace) {
            const baseFace = old?.map ?? calmFaceTex ?? null;
            defaultFaceTex = baseFace;
            const std = new THREE.MeshStandardMaterial({
              name: 'VietnameseCorpseFaceMat',
              map: baseFace,
              color: 0xc8d2df,
              roughness: 0.68,
              metalness: 0.03,
              transparent: true,
              opacity: 0.94,
              depthWrite: false,
              emissiveMap: baseFace,
              emissive: new THREE.Color(0x88a8c4),
              emissiveIntensity: 0.28,
            });
            faceMat = std;
            mats.push(std);
            addDisposable(disposables, std);
            return std;
          }

          const mapTex = shroudTex ?? old?.map ?? null;
          const std = new THREE.MeshStandardMaterial({
            name: old?.name ?? 'NgocVyShroud',
            map: mapTex,
            normalMap: old?.normalMap ?? null,
            color: 0xcbd5e1,
            roughness: 0.84,
            metalness: 0.02,
            transparent: true,
            opacity: 0.9,
            emissiveMap: mapTex,
            emissive: new THREE.Color(0x284b63),
            emissiveIntensity: 0.24,
          });
          mats.push(std);
          addDisposable(disposables, std);
          return std;
        });
        mesh.material = converted.length === 1 ? converted[0]! : converted;
      });

      const rig = captureSkeleton(loaded.scene, 'demon');
      root.updateMatrixWorld(true);
      const headRefInv = rig.rawHead ? captureBoneRefQuatInv(root, rig.rawHead) : undefined;

      // Twin crimson-cyan weeping eye-glow Sprites + weeping blood-cyan tear streaks + long wet black hair strands!
      const eyeSprites: THREE.Sprite[] = [];
      if (rig.rawHead) {
        const eyeGlowTex = createEyeGlowCanvasTexture('weeping_cyan_crimson');
        const eyeCoreGeo = new THREE.SphereGeometry(0.008, 10, 8);
        const eyeCoreMat = new THREE.MeshBasicMaterial({ color: 0xff2e4c });
        addDisposable(disposables, eyeGlowTex, eyeCoreGeo, eyeCoreMat);

        for (const sx of [-0.025, 0.025]) {
          const core = new THREE.Mesh(eyeCoreGeo, eyeCoreMat);
          core.position.set(sx, 0.136, 0.119);
          core.frustumCulled = false;
          rig.rawHead.add(core);

          const haloMat = new THREE.SpriteMaterial({
            map: eyeGlowTex,
            color: 0xff3b5c,
            transparent: true,
            opacity: 0.96,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          addDisposable(disposables, haloMat);
          const halo = new THREE.Sprite(haloMat);
          halo.position.set(sx, 0.136, 0.133);
          halo.scale.set(0.076, 0.064, 1);
          halo.frustumCulled = false;
          rig.rawHead.add(halo);
          eyeSprites.push(halo);
        }

        // Long hanging wet black hair strands & weeping blood-cyan tear trails on Head socket
        const headSock = createBoneSocket(root, rig.rawHead, 'full', sockets, headRefInv);
        const hairMat = new THREE.MeshStandardMaterial({
          color: 0x06080d,
          roughness: 0.28,
          metalness: 0.14,
          transparent: true,
          opacity: 0.95,
        });
        const tearMat = new THREE.MeshStandardMaterial({
          color: 0x881337,
          emissive: 0x38bdf8,
          emissiveIntensity: 0.9,
          roughness: 0.15,
          transparent: true,
          opacity: 0.88,
        });
        const hairLockGeo = new THREE.ConeGeometry(0.017, 0.44, 7);
        hairLockGeo.rotateX(Math.PI);
        hairLockGeo.translate(0, -0.22, 0);
        const tearGeo = new THREE.CylinderGeometry(0.0026, 0.0008, 0.078, 6);
        addDisposable(disposables, hairMat, tearMat, hairLockGeo, tearGeo);
        mats.push(hairMat, tearMat);

        // 12 wet black hair locks framing temples, cheeks, bangs, and back of skull
        const hairAngles = [-2.5, -2.0, -1.55, -1.15, -0.78, -0.46, 0.46, 0.78, 1.15, 1.55, 2.0, 2.5];
        for (let i = 0; i < hairAngles.length; i++) {
          const ang = hairAngles[i]!;
          const lock = new THREE.Mesh(hairLockGeo, hairMat);
          const rad = 0.094;
          lock.position.set(Math.sin(ang) * rad, 0.18, Math.cos(ang) * rad * 0.95);
          lock.scale.set(1, 0.82 + (i % 3) * 0.16, 0.55);
          lock.rotation.set(Math.cos(ang) * 0.1, ang, -Math.sin(ang) * 0.12);
          headSock.add(lock);
        }
        for (const sx of [-0.025, 0.025]) {
          const tear = new THREE.Mesh(tearGeo, tearMat);
          tear.position.set(sx, 0.088, 0.114);
          headSock.add(tear);
        }
      }

      const glowLight = new THREE.PointLight(0x7dd3fc, 1.55, 6.4, 1.7);
      glowLight.position.set(0, 1.32, 0.26);
      root.add(glowLight);
      addDisposable(disposables, glowLight);

      extra.faceMat = faceMat;
      extra.calmFaceTex = defaultFaceTex;
      extra.smileFaceTex = smileTex;
      extra.isSmiling = false;
      extra.eyeSprites = eyeSprites;

      const ent: SpawnedEntity = {
        kind,
        name,
        root,
        rig,
        glowLight,
        meshMaterials: mats,
        phase: Math.random() * Math.PI * 2,
        glitchAccum: 0,
        baseY: y,
        disposables,
        sockets,
        extra,
      };
      this.poseHorrorEntity(ent, 0.016, { moving: false, chasing: false, frozen: false });
      return ent;
    }

    // =========================================================================
    // 2. GIÁM THỊ ĐIỂM DANH ĐỎ — 2.26m Gaunt Detention Censor + Blood Censer
    // =========================================================================
    if (kind === 'entity_red_proctor') {
      const [loaded, corpsePrimary, corpseFallback, talismanLoaded] = await Promise.all([
        this.assets.loadMonster('/horror/models/teammate-4.glb', 2.02),
        this.assets.loadTexture('/dntu-horror/textures/proctor_corpse_skin.webp').catch(() => null),
        this.assets.loadTexture('/dntu-horror/textures/proctor_face.webp').catch(() => null),
        this.assets.loadTexture('/dntu-horror/textures/talisman_chusa.webp').catch(() => null),
      ]);
      if (!loaded) return null;

      const corpseSkinTex = corpsePrimary ?? corpseFallback;
      let talismanTex = talismanLoaded;
      if (!talismanTex) {
        const procTalisman = createProceduralTalismanTexture();
        addDisposable(disposables, procTalisman);
        talismanTex = procTalisman;
      }

      // Tall gaunt 2.26m hunched horror proportions (2.02 * 1.12 = 2.262m)
      loaded.scene.scale.set(0.86, 1.12, 0.86);

      const root = new THREE.Group();
      root.name = `dntu_entity_${kind}`;
      root.position.set(x, y, z);
      root.rotation.y = yaw;
      root.add(loaded.scene);
      root.add(createContactShadowDisc(0.5, 0.68, disposables));

      const slotColors: Record<string, number> = {
        Suit: 0x0b0a0f,
        White: 0x2e1f1c,
        Tie: 0x881313,
        Black: 0x060608,
        Hair: 0x080709,
      };

      loaded.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;

        const src = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const converted = src.map((m) => {
          const old = m as THREE.MeshStandardMaterial | undefined;
          const matName = old?.name ?? '';
          const isSkin = /skin|face|head/i.test(matName);
          const isEye = /^Eye$/i.test(matName);

          const std = new THREE.MeshStandardMaterial({
            name: matName,
            map: isSkin ? (corpseSkinTex ?? old?.map ?? null) : (old?.map ?? null),
            roughness: isEye ? 0.15 : 0.84,
            metalness: isEye ? 0.2 : 0.08,
          });
          if (isEye) {
            std.color.setHex(0xff1e26);
            std.emissive.setHex(0xff141e);
            std.emissiveIntensity = 3.2;
          } else if (isSkin) {
            std.color.setHex(corpseSkinTex ? 0xb59c94 : 0x574846);
            std.emissive.setHex(0x3b0808);
            std.emissiveIntensity = 0.3;
          } else if (slotColors[matName] !== undefined) {
            std.color.setHex(slotColors[matName]!);
            std.emissive.setHex(0x220406);
            std.emissiveIntensity = 0.2;
          } else if (old?.color) {
            std.color.copy(old.color);
          }

          mats.push(std);
          addDisposable(disposables, std);
          return std;
        });
        mesh.material = converted.length === 1 ? converted[0]! : converted;
      });

      const rig = captureSkeleton(loaded.scene, 'quaternius');
      root.updateMatrixWorld(true);
      const headRefInv = rig.rawHead ? captureBoneRefQuatInv(root, rig.rawHead) : undefined;
      const spineRefInv = rig.rawSpine ? captureBoneRefQuatInv(root, rig.rawSpine) : undefined;

      applyBoneDelta(rig.armL, 0, 0, -1.32);
      applyBoneDelta(rig.armR, 0, 0, 1.32);
      root.updateMatrixWorld(true);
      const handLRefInv = rig.rawHandL ? captureBoneRefQuatInv(root, rig.rawHandL) : undefined;
      const handRRefInv = rig.rawHandR ? captureBoneRefQuatInv(root, rig.rawHandR) : undefined;

      const { eyeY, eyeZ } = this.computeEyeAndCrownOffsets(root, rig, 2.26);
      const headSock = createBoneSocket(root, rig.rawHead, 'full', sockets, headRefInv);
      const spineSock = createBoneSocket(root, rig.rawSpine, 'full', sockets, spineRefInv);
      const handLSock = createBoneSocket(root, rig.rawHandL, 'gravity', sockets, handLRefInv);
      const handLClawSock = createBoneSocket(root, rig.rawHandL, 'full', sockets, handLRefInv);
      const handRSock = createBoneSocket(root, rig.rawHandR, 'full', sockets, handRRefInv);

      // Piercing crimson eye-glow Sprites burning behind the eye talismans
      const eyeGlowTex = createEyeGlowCanvasTexture('crimson');
      addDisposable(disposables, eyeGlowTex);
      const eyeSprites: THREE.Sprite[] = [];
      for (const sx of [-0.036, 0.036]) {
        const spMat = new THREE.SpriteMaterial({
          map: eyeGlowTex,
          color: 0xff1a24,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        addDisposable(disposables, spMat);
        const sp = new THREE.Sprite(spMat);
        sp.position.set(sx, eyeY, eyeZ + 0.015);
        sp.scale.set(0.088, 0.056, 1);
        headSock.add(sp);
        eyeSprites.push(sp);
      }

      // 5 Fluttering Yellow-Crimson Paper Talisman Strips (3 draped over eyes/brow, 2 across chest!)
      const talismanMat = new THREE.MeshStandardMaterial({
        map: talismanTex,
        color: 0xf5d076,
        emissive: 0x7f1d1d,
        emissiveIntensity: 0.36,
        roughness: 0.72,
        side: THREE.DoubleSide,
      });
      const talFaceGeo = createCurvedTalismanGeo(0.048, 0.21, 0.022);
      const talChestGeo = createCurvedTalismanGeo(0.058, 0.27, 0.028);
      addDisposable(disposables, talismanMat, talFaceGeo, talChestGeo);
      mats.push(talismanMat);

      const talismanMeshes: THREE.Mesh[] = [];
      const facePlacements: ReadonlyArray<[number, number, number, number]> = [
        [-0.042, eyeY + 0.055, eyeZ + 0.02, -0.09],
        [0.0, eyeY + 0.062, eyeZ + 0.026, 0.03],
        [0.042, eyeY + 0.055, eyeZ + 0.02, 0.11],
      ];
      for (const [tx, ty, tz, rotZ] of facePlacements) {
        const strip = new THREE.Mesh(talFaceGeo, talismanMat);
        strip.position.set(tx, ty, tz);
        strip.rotation.z = rotZ;
        headSock.add(strip);
        talismanMeshes.push(strip);
      }
      const chestPlacements: ReadonlyArray<[number, number, number, number]> = [
        [-0.068, 0.22, 0.135, -0.14],
        [0.064, 0.2, 0.138, 0.16],
      ];
      for (const [tx, ty, tz, rotZ] of chestPlacements) {
        const strip = new THREE.Mesh(talChestGeo, talismanMat);
        strip.position.set(tx, ty, tz);
        strip.rotation.z = rotZ;
        spineSock.add(strip);
        talismanMeshes.push(strip);
      }

      // Elongated blackened claw fingers on BOTH hands!
      attachElongatedBlackClaws(handLClawSock, 1, false, 1, mats, disposables, 1.15);
      attachElongatedBlackClaws(handRSock, -1, false, 1, mats, disposables, 1.15);

      // Swinging Iron Ritual Censer ("Lư Hương Máu") built from LatheGeometry + chain links + glowing ember + PointLight!
      const ironMat = new THREE.MeshStandardMaterial({
        color: 0x1c1917,
        metalness: 0.84,
        roughness: 0.38,
        emissive: 0x2a0606,
        emissiveIntensity: 0.22,
      });
      const emberMat = new THREE.MeshStandardMaterial({
        color: 0xff2e1f,
        emissive: 0xff1e1e,
        emissiveIntensity: 3.8,
        roughness: 0.25,
      });
      const smokeMat = new THREE.MeshBasicMaterial({
        color: 0xdc2626,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const lathePoints = [
        new THREE.Vector2(0.0, -0.11),
        new THREE.Vector2(0.056, -0.11),
        new THREE.Vector2(0.036, -0.082),
        new THREE.Vector2(0.098, -0.036),
        new THREE.Vector2(0.106, 0.014),
        new THREE.Vector2(0.074, 0.052),
        new THREE.Vector2(0.096, 0.074),
        new THREE.Vector2(0.082, 0.078),
        new THREE.Vector2(0.064, 0.035),
      ];
      const censerBodyGeo = new THREE.LatheGeometry(lathePoints, 20);
      const censerLidGeo = new THREE.ConeGeometry(0.078, 0.065, 16, 1, true);
      const topRingGeo = new THREE.TorusGeometry(0.03, 0.0055, 8, 18);
      const chainLinkGeo = new THREE.TorusGeometry(0.014, 0.0034, 6, 12);
      const chainRodGeo = new THREE.CylinderGeometry(0.0028, 0.0028, 0.27, 7);
      const earRingGeo = new THREE.TorusGeometry(0.028, 0.005, 8, 16);
      const emberCoreGeo = new THREE.SphereGeometry(0.066, 14, 12);
      const smokeConeGeo = new THREE.ConeGeometry(0.085, 0.22, 12);
      addDisposable(
        disposables,
        ironMat,
        emberMat,
        smokeMat,
        censerBodyGeo,
        censerLidGeo,
        topRingGeo,
        chainLinkGeo,
        chainRodGeo,
        earRingGeo,
        emberCoreGeo,
        smokeConeGeo,
      );
      mats.push(ironMat, emberMat);

      const censerPivot = new THREE.Group();
      censerPivot.position.set(0.02, -0.03, 0.03);
      const handRing = new THREE.Mesh(topRingGeo, ironMat);
      censerPivot.add(handRing);

      const vesselY = -0.31;
      for (let c = 0; c < 3; c++) {
        const ang = (c * Math.PI * 2) / 3;
        const rod = new THREE.Mesh(chainRodGeo, ironMat);
        rod.position.set(Math.cos(ang) * 0.042, -0.135, Math.sin(ang) * 0.042);
        rod.rotation.z = Math.cos(ang) * 0.24;
        rod.rotation.x = -Math.sin(ang) * 0.24;
        censerPivot.add(rod);

        for (let lk = 0; lk < 4; lk++) {
          const t = (lk + 0.5) / 4;
          const link = new THREE.Mesh(chainLinkGeo, ironMat);
          link.position.set(Math.cos(ang) * 0.082 * t, -0.26 * t, Math.sin(ang) * 0.082 * t);
          link.rotation.y = ang + (lk % 2) * (Math.PI / 2);
          censerPivot.add(link);
        }
      }

      const censerBody = new THREE.Mesh(censerBodyGeo, ironMat);
      censerBody.position.y = vesselY;
      const censerLid = new THREE.Mesh(censerLidGeo, ironMat);
      censerLid.position.y = vesselY + 0.105;
      const emberCore = new THREE.Mesh(emberCoreGeo, emberMat);
      emberCore.scale.set(1, 0.72, 1);
      emberCore.position.y = vesselY + 0.038;
      const smokePlume = new THREE.Mesh(smokeConeGeo, smokeMat);
      smokePlume.position.y = vesselY + 0.18;

      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(earRingGeo, ironMat);
        ear.position.set(side * 0.105, vesselY + 0.01, 0);
        censerPivot.add(ear);
      }

      const glowLight = new THREE.PointLight(0xff1e1e, 2.6, 8.0, 1.6);
      glowLight.position.set(0, vesselY + 0.06, 0.05);
      censerPivot.add(censerBody, censerLid, emberCore, smokePlume, glowLight);
      handLSock.add(censerPivot);
      addDisposable(disposables, glowLight);

      // Iron-Bound Spiked Punishment Ruler in RightHand
      const rulerWoodMat = new THREE.MeshStandardMaterial({
        color: 0x45140c,
        roughness: 0.62,
        metalness: 0.14,
        emissive: 0x2b0505,
        emissiveIntensity: 0.24,
      });
      const spikeMat = new THREE.MeshStandardMaterial({
        color: 0x52525b,
        metalness: 0.88,
        roughness: 0.28,
        emissive: 0x450a0a,
        emissiveIntensity: 0.3,
      });
      const rulerBladeGeo = new THREE.BoxGeometry(0.022, 0.048, 0.96);
      const gripCylGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.18, 12);
      gripCylGeo.rotateX(Math.PI / 2);
      const bandIronGeo = new THREE.BoxGeometry(0.03, 0.056, 0.036);
      const spikeConeGeo = new THREE.ConeGeometry(0.011, 0.062, 8);
      addDisposable(
        disposables,
        rulerWoodMat,
        spikeMat,
        rulerBladeGeo,
        gripCylGeo,
        bandIronGeo,
        spikeConeGeo,
      );
      mats.push(rulerWoodMat, spikeMat);

      const rulerGroup = new THREE.Group();
      rulerGroup.position.set(0, -0.02, 0.05);
      rulerGroup.rotation.x = -0.22;
      const blade = new THREE.Mesh(rulerBladeGeo, rulerWoodMat);
      blade.position.z = 0.34;
      const grip = new THREE.Mesh(gripCylGeo, ironMat);
      grip.position.z = 0.0;
      rulerGroup.add(blade, grip);

      for (const bz of [0.2, 0.46, 0.72]) {
        const bandMesh = new THREE.Mesh(bandIronGeo, ironMat);
        bandMesh.position.z = bz;
        rulerGroup.add(bandMesh);
      }
      for (let sp = 0; sp < 7; sp++) {
        const spike = new THREE.Mesh(spikeConeGeo, spikeMat);
        spike.position.set(0, 0.052, 0.24 + sp * 0.09);
        rulerGroup.add(spike);
      }
      handRSock.add(rulerGroup);

      extra.eyeSprites = eyeSprites;
      extra.talismanMeshes = talismanMeshes;
      extra.censerPivot = censerPivot;
      extra.censerEmberMat = emberMat;

      const ent: SpawnedEntity = {
        kind,
        name,
        root,
        rig,
        glowLight,
        meshMaterials: mats,
        phase: Math.random() * Math.PI * 2,
        glitchAccum: 0,
        baseY: y,
        disposables,
        sockets,
        extra,
      };
      this.poseHorrorEntity(ent, 0.016, { moving: false, chasing: false, frozen: false });
      return ent;
    }

    // =========================================================================
    // 3. THỰC THỂ RỐI DÂY THẦN KINH VR — 1.88m Biomechanical Neural Puppet
    // =========================================================================
    if (kind === 'entity_vr_hollow') {
      const [loaded, parasitePrimary, parasiteFallback] = await Promise.all([
        this.assets.loadMonster('/horror/models/teammate-1.glb', 1.88),
        this.assets.loadTexture('/dntu-horror/textures/vr_parasite_flesh.webp').catch(() => null),
        this.assets.loadTexture('/dntu-horror/textures/vr_glitch_diffuse.webp').catch(() => null),
      ]);
      if (!loaded) return null;

      const fleshTex = parasitePrimary ?? parasiteFallback;

      const root = new THREE.Group();
      root.name = `dntu_entity_${kind}`;
      root.position.set(x, y, z);
      root.rotation.y = yaw;
      root.add(loaded.scene);
      root.add(createContactShadowDisc(0.46, 0.64, disposables));

      loaded.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;

        const src = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const converted = src.map((m) => {
          const old = m as THREE.MeshStandardMaterial | undefined;
          const matName = old?.name ?? '';
          const isSkin = /skin/i.test(matName);
          const std = new THREE.MeshStandardMaterial({
            name: matName,
            map: fleshTex ?? old?.map ?? null,
            color: isSkin ? 0xb4a6c4 : 0x4c3f63,
            roughness: 0.56,
            metalness: 0.2,
            emissiveMap: fleshTex ?? old?.map ?? null,
            emissive: new THREE.Color(isSkin ? 0x581c87 : 0x7e22ce),
            emissiveIntensity: 0.3,
          });
          mats.push(std);
          addDisposable(disposables, std);
          return std;
        });
        mesh.material = converted.length === 1 ? converted[0]! : converted;
      });

      const rig = captureSkeleton(loaded.scene, 'quaternius');
      root.updateMatrixWorld(true);
      const headRefInv = rig.rawHead ? captureBoneRefQuatInv(root, rig.rawHead) : undefined;
      const spineRefInv = rig.rawSpine ? captureBoneRefQuatInv(root, rig.rawSpine) : undefined;

      applyBoneDelta(rig.armL, 0, 0, -1.32);
      applyBoneDelta(rig.armR, 0, 0, 1.32);
      root.updateMatrixWorld(true);
      const handLRefInv = rig.rawHandL ? captureBoneRefQuatInv(root, rig.rawHandL) : undefined;
      const handRRefInv = rig.rawHandR ? captureBoneRefQuatInv(root, rig.rawHandR) : undefined;

      const { eyeY, eyeZ } = this.computeEyeAndCrownOffsets(root, rig, 1.88);
      const headSock = createBoneSocket(root, rig.rawHead, 'full', sockets, headRefInv);
      const spineSock = createBoneSocket(root, rig.rawSpine, 'full', sockets, spineRefInv);
      const handLSock = createBoneSocket(root, rig.rawHandL, 'full', sockets, handLRefInv);
      const handRSock = createBoneSocket(root, rig.rawHandR, 'full', sockets, handRRefInv);

      attachElongatedBlackClaws(handLSock, 1, false, 1, mats, disposables, 0.95);
      attachElongatedBlackClaws(handRSock, -1, false, 1, mats, disposables, 0.95);

      // Shattered glowing crimson-violet VR visor + leaking black blood streaks + sparking LED core!
      const visorShellMat = new THREE.MeshStandardMaterial({
        color: 0x0d101c,
        metalness: 0.78,
        roughness: 0.28,
      });
      const vrCrackMat = new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        emissive: 0xe11d48,
        emissiveIntensity: 3.4,
        roughness: 0.18,
      });
      const vrVioletMat = new THREE.MeshStandardMaterial({
        color: 0xc084fc,
        emissive: 0x9333ea,
        emissiveIntensity: 2.6,
        roughness: 0.22,
      });
      const vrLedCoreMat = new THREE.MeshStandardMaterial({
        color: 0xfff1f2,
        emissive: 0xff1e56,
        emissiveIntensity: 4.6,
        roughness: 0.1,
      });
      const blackBloodMat = new THREE.MeshStandardMaterial({
        color: 0x050308,
        roughness: 0.1,
        metalness: 0.24,
        emissive: 0x1e0514,
        emissiveIntensity: 0.25,
      });
      const cableSheathMat = new THREE.MeshStandardMaterial({
        color: 0x08080f,
        roughness: 0.24,
        metalness: 0.58,
        emissive: 0x3b0764,
        emissiveIntensity: 0.28,
      });

      const visorHullGeo = new THREE.CylinderGeometry(
        0.118,
        0.118,
        0.098,
        20,
        1,
        false,
        -Math.PI * 0.44,
        Math.PI * 0.88,
      );
      const strapRingGeo = new THREE.TorusGeometry(0.106, 0.011, 8, 22);
      strapRingGeo.rotateX(Math.PI / 2);
      const crackShardGeo = new THREE.CylinderGeometry(0.0035, 0.0015, 0.105, 6);
      const ledOrbGeo = new THREE.SphereGeometry(0.022, 12, 10);
      const lensRingGeo = new THREE.TorusGeometry(0.028, 0.0045, 8, 18);
      const bloodStreakGeo = new THREE.CylinderGeometry(0.0045, 0.0012, 0.115, 6);
      const spinalPortGeo = new THREE.CylinderGeometry(0.068, 0.082, 0.075, 14);
      spinalPortGeo.rotateX(Math.PI / 2);
      const nodeOrbGeo = new THREE.SphereGeometry(0.022, 10, 8);

      addDisposable(
        disposables,
        visorShellMat,
        vrCrackMat,
        vrVioletMat,
        vrLedCoreMat,
        blackBloodMat,
        cableSheathMat,
        visorHullGeo,
        strapRingGeo,
        crackShardGeo,
        ledOrbGeo,
        lensRingGeo,
        bloodStreakGeo,
        spinalPortGeo,
        nodeOrbGeo,
      );
      mats.push(visorShellMat, vrCrackMat, vrVioletMat, vrLedCoreMat, blackBloodMat, cableSheathMat);

      const visorGroup = new THREE.Group();
      visorGroup.position.set(0, eyeY, eyeZ - 0.045);
      const hull = new THREE.Mesh(visorHullGeo, visorShellMat);
      hull.scale.set(1.05, 1, 0.72);
      const headStrap = new THREE.Mesh(strapRingGeo, visorShellMat);
      headStrap.position.z = -0.055;
      visorGroup.add(hull, headStrap);

      // Exposed sparking internal LED optical core & cracked crimson-violet fracture lines
      const ledCore = new THREE.Mesh(ledOrbGeo, vrLedCoreMat);
      ledCore.position.set(0.026, 0.004, 0.084);
      const ledRing = new THREE.Mesh(lensRingGeo, vrVioletMat);
      ledRing.position.set(0.026, 0.004, 0.086);
      visorGroup.add(ledCore, ledRing);

      for (const [cx, cy, rotZ, mat] of [
        [-0.038, 0.005, 0.52, vrCrackMat],
        [0.015, 0.012, -0.68, vrVioletMat],
        [0.048, -0.008, 0.34, vrCrackMat],
        [-0.012, -0.014, 1.18, vrCrackMat],
      ] as const) {
        const crack = new THREE.Mesh(crackShardGeo, mat);
        crack.position.set(cx, cy, 0.088);
        crack.rotation.z = rotZ;
        visorGroup.add(crack);
      }

      // 4 glossy leaking black-ichor blood streaks running down from beneath visor seal
      for (const [bx, bz, lenScale] of [
        [-0.046, 0.068, 1.1],
        [-0.02, 0.078, 0.85],
        [0.024, 0.078, 1.25],
        [0.05, 0.066, 0.92],
      ] as const) {
        const streak = new THREE.Mesh(bloodStreakGeo, blackBloodMat);
        streak.scale.y = lenScale;
        streak.position.set(bx, -0.085, bz);
        visorGroup.add(streak);
      }
      headSock.add(visorGroup);

      // Dorsal spinal neural junction port
      const spinalPort = new THREE.Mesh(spinalPortGeo, visorShellMat);
      spinalPort.position.set(0, 0.11, -0.13);
      spineSock.add(spinalPort);

      // 6 Organic Curved Black Umbilical Neural Cables (THREE.TubeGeometry along CatmullRomCurve3!)
      const vrCableMeshes: THREE.Mesh[] = [];
      const visorCableCurves: ReadonlyArray<THREE.Vector3[]> = [
        [
          new THREE.Vector3(-0.045, eyeY + 0.015, eyeZ + 0.042),
          new THREE.Vector3(-0.14, eyeY + 0.08, eyeZ + 0.02),
          new THREE.Vector3(-0.21, eyeY - 0.05, -0.08),
          new THREE.Vector3(-0.14, eyeY - 0.22, -0.14),
        ],
        [
          new THREE.Vector3(0.048, eyeY + 0.02, eyeZ + 0.044),
          new THREE.Vector3(0.16, eyeY + 0.11, eyeZ - 0.01),
          new THREE.Vector3(0.23, eyeY - 0.04, -0.1),
          new THREE.Vector3(0.13, eyeY - 0.24, -0.15),
        ],
        [
          new THREE.Vector3(0.0, eyeY + 0.035, -0.095),
          new THREE.Vector3(0.05, eyeY + 0.18, -0.18),
          new THREE.Vector3(-0.04, eyeY + 0.02, -0.28),
          new THREE.Vector3(0.02, eyeY - 0.2, -0.21),
        ],
      ];
      for (const pts of visorCableCurves) {
        const curve = new THREE.CatmullRomCurve3(pts);
        const tubeGeo = new THREE.TubeGeometry(curve, 18, 0.014, 8, false);
        addDisposable(disposables, tubeGeo);
        const cable = new THREE.Mesh(tubeGeo, cableSheathMat);
        headSock.add(cable);
        vrCableMeshes.push(cable);

        const node = new THREE.Mesh(nodeOrbGeo, vrCrackMat);
        node.scale.setScalar(0.75);
        node.position.copy(curve.getPoint(0.45));
        headSock.add(node);
      }

      const spineCableCurves: ReadonlyArray<THREE.Vector3[]> = [
        [
          new THREE.Vector3(-0.03, 0.12, -0.15),
          new THREE.Vector3(-0.24, 0.34, -0.26),
          new THREE.Vector3(-0.36, 0.18, -0.12),
          new THREE.Vector3(-0.28, -0.18, -0.22),
          new THREE.Vector3(-0.18, -0.44, -0.16),
        ],
        [
          new THREE.Vector3(0.03, 0.12, -0.15),
          new THREE.Vector3(0.26, 0.38, -0.25),
          new THREE.Vector3(0.38, 0.16, -0.1),
          new THREE.Vector3(0.29, -0.2, -0.24),
          new THREE.Vector3(0.19, -0.46, -0.15),
        ],
        [
          new THREE.Vector3(0.0, 0.08, -0.16),
          new THREE.Vector3(-0.08, 0.22, -0.36),
          new THREE.Vector3(0.09, -0.06, -0.42),
          new THREE.Vector3(-0.04, -0.36, -0.28),
          new THREE.Vector3(0.02, -0.58, -0.2),
        ],
      ];
      for (const pts of spineCableCurves) {
        const curve = new THREE.CatmullRomCurve3(pts);
        const tubeGeo = new THREE.TubeGeometry(curve, 22, 0.02, 8, false);
        addDisposable(disposables, tubeGeo);
        const cable = new THREE.Mesh(tubeGeo, cableSheathMat);
        spineSock.add(cable);
        vrCableMeshes.push(cable);

        const node = new THREE.Mesh(nodeOrbGeo, vrVioletMat);
        node.position.copy(curve.getPoint(0.38));
        spineSock.add(node);
      }

      const glowLight = new THREE.PointLight(0xd946ef, 1.9, 6.6, 1.7);
      glowLight.position.set(0, 1.52, 0.26);
      root.add(glowLight);
      addDisposable(disposables, glowLight);

      extra.vrLedMat = vrLedCoreMat;
      extra.vrCableMeshes = vrCableMeshes;

      const ent: SpawnedEntity = {
        kind,
        name,
        root,
        rig,
        glowLight,
        meshMaterials: mats,
        phase: Math.random() * Math.PI * 2,
        glitchAccum: 0,
        baseY: y,
        disposables,
        sockets,
        extra,
      };
      this.poseHorrorEntity(ent, 0.08, { moving: false, chasing: false, frozen: false });
      return ent;
    }

    // =========================================================================
    // 4. KHÁCH TIỆC BÙ NHÌN SỨ — 1.92m Weeping Porcelain Effigy + Silver Cloche
    // =========================================================================
    const [loaded, porcelainPrimary, porcelainFallback] = await Promise.all([
      this.assets.loadMonster('/horror/models/teammate-4.glb', 1.92),
      this.assets.loadTexture('/dntu-horror/textures/faceless_cracked_porcelain.webp').catch(() => null),
      this.assets.loadTexture('/dntu-horror/textures/faceless_mask.webp').catch(() => null),
    ]);
    if (!loaded) return null;

    const porcelainTex = porcelainPrimary ?? porcelainFallback;
    const initOpacity = 0.22;

    const root = new THREE.Group();
    root.name = `dntu_entity_${kind}`;
    root.position.set(x, y, z);
    root.rotation.y = yaw;
    root.add(loaded.scene);
    root.add(createContactShadowDisc(0.45, 0.38, disposables));

    const suitSlots: Record<string, number> = {
      Suit: 0x161221,
      White: 0xdad3c5,
      Tie: 0x7f1d1d,
      Black: 0x09080c,
      Hair: 0x0d1017,
    };

    loaded.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;

      const src = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const converted = src.map((m) => {
        const old = m as THREE.MeshStandardMaterial | undefined;
        const matName = old?.name ?? '';
        const isSkin = /skin|head|face/i.test(matName);

        const std = new THREE.MeshStandardMaterial({
          name: matName,
          map: isSkin ? (porcelainTex ?? old?.map ?? null) : (old?.map ?? null),
          color: isSkin ? 0xe7dfd3 : (suitSlots[matName] ?? 0x161221),
          roughness: isSkin ? 0.22 : 0.42,
          metalness: isSkin ? 0.06 : 0.14,
          transparent: true,
          opacity: initOpacity,
          emissive: new THREE.Color(isSkin ? 0x3b2d26 : 0x1f1633),
          emissiveIntensity: 0.22,
        });
        mats.push(std);
        addDisposable(disposables, std);
        return std;
      });
      mesh.material = converted.length === 1 ? converted[0]! : converted;
    });

    const rig = captureSkeleton(loaded.scene, 'quaternius');
    root.updateMatrixWorld(true);
    const headRefInv = rig.rawHead ? captureBoneRefQuatInv(root, rig.rawHead) : undefined;
    const spineRefInv = rig.rawSpine ? captureBoneRefQuatInv(root, rig.rawSpine) : undefined;

    applyBoneDelta(rig.armL, 0, 0, -1.32);
    applyBoneDelta(rig.armR, 0, 0, 1.32);
    root.updateMatrixWorld(true);
    const handLRefInv = rig.rawHandL ? captureBoneRefQuatInv(root, rig.rawHandL) : undefined;

    const { eyeY, eyeZ } = this.computeEyeAndCrownOffsets(root, rig, 1.92);
    const headSock = createBoneSocket(root, rig.rawHead, 'full', sockets, headRefInv);
    const spineSock = createBoneSocket(root, rig.rawSpine, 'full', sockets, spineRefInv);
    const handLSock = createBoneSocket(root, rig.rawHandL, 'gravity', sockets, handLRefInv);

    // 1. Sculpted Anatomical Oval Cracked Porcelain Mask + Dark Hollow Bleeding Eye-Crack Decals
    const maskMat = new THREE.MeshStandardMaterial({
      map: porcelainTex,
      color: 0xf5efe2,
      roughness: 0.18,
      metalness: 0.07,
      transparent: true,
      opacity: initOpacity,
      emissiveMap: porcelainTex,
      emissive: new THREE.Color(0x4a3b32),
      emissiveIntensity: 0.24,
    });
    const hollowVoidMat = new THREE.MeshStandardMaterial({
      color: 0x050205,
      roughness: 0.9,
      transparent: true,
      opacity: initOpacity,
    });
    const bloodCrackMat = new THREE.MeshStandardMaterial({
      color: 0x6b0714,
      emissive: 0x991b1b,
      emissiveIntensity: 0.95,
      roughness: 0.14,
      transparent: true,
      opacity: initOpacity,
    });
    const tarnishedTrimMat = new THREE.MeshStandardMaterial({
      color: 0xb48a3e,
      metalness: 0.82,
      roughness: 0.34,
      transparent: true,
      opacity: initOpacity,
    });

    const maskGeo = new THREE.SphereGeometry(0.118, 24, 20);
    maskGeo.scale(0.84, 1.18, 0.52);
    const maskRimGeo = new THREE.TorusGeometry(0.102, 0.0045, 8, 28);
    maskRimGeo.scale(0.95, 1.32, 0.6);
    const eyeSocketGeo = new THREE.SphereGeometry(0.021, 12, 10);
    eyeSocketGeo.scale(1.1, 0.72, 0.35);
    const bleedStreakGeo = new THREE.CylinderGeometry(0.0038, 0.001, 0.096, 6);
    const tearDropGeo = new THREE.SphereGeometry(0.0055, 8, 8);
    addDisposable(
      disposables,
      maskMat,
      hollowVoidMat,
      bloodCrackMat,
      tarnishedTrimMat,
      maskGeo,
      maskRimGeo,
      eyeSocketGeo,
      bleedStreakGeo,
      tearDropGeo,
    );
    mats.push(maskMat, hollowVoidMat, bloodCrackMat, tarnishedTrimMat);

    const maskGroup = new THREE.Group();
    maskGroup.position.set(0, eyeY - 0.012, eyeZ - 0.022);
    const maskMesh = new THREE.Mesh(maskGeo, maskMat);
    const maskRim = new THREE.Mesh(maskRimGeo, tarnishedTrimMat);
    maskRim.position.z = 0.015;
    maskGroup.add(maskMesh, maskRim);

    for (const sx of [-0.036, 0.036]) {
      const hollow = new THREE.Mesh(eyeSocketGeo, hollowVoidMat);
      hollow.position.set(sx, 0.018, 0.056);
      const crackUpper = new THREE.Mesh(bleedStreakGeo, bloodCrackMat);
      crackUpper.scale.y = 0.52;
      crackUpper.position.set(sx * 0.94, 0.052, 0.054);
      crackUpper.rotation.z = sx > 0 ? -0.24 : 0.24;
      const bleedLower = new THREE.Mesh(bleedStreakGeo, bloodCrackMat);
      bleedLower.position.set(sx, -0.034, 0.056);
      bleedLower.rotation.z = sx > 0 ? 0.08 : -0.08;
      const drop = new THREE.Mesh(tearDropGeo, bloodCrackMat);
      drop.scale.set(0.8, 1.35, 0.6);
      drop.position.set(sx * 1.05, -0.082, 0.053);
      maskGroup.add(hollow, crackUpper, bleedLower, drop);
    }
    headSock.add(maskGroup);

    // 2. Tarnished Gold-Crimson Lapel Rose on Spine
    const roseMat = new THREE.MeshStandardMaterial({
      color: 0x881337,
      emissive: 0x991b1b,
      emissiveIntensity: 0.45,
      metalness: 0.46,
      roughness: 0.34,
      transparent: true,
      opacity: initOpacity,
    });
    const roseGeo = new THREE.TorusKnotGeometry(0.018, 0.0065, 32, 8, 2, 3);
    const stemGeo = new THREE.CylinderGeometry(0.0022, 0.002, 0.055, 6);
    addDisposable(disposables, roseMat, roseGeo, stemGeo);
    mats.push(roseMat);

    const rose = new THREE.Mesh(roseGeo, roseMat);
    rose.position.set(0.074, 0.145, 0.132);
    const stem = new THREE.Mesh(stemGeo, tarnishedTrimMat);
    stem.position.set(0.074, 0.112, 0.128);
    stem.rotation.z = -0.22;
    spineSock.add(rose, stem);

    // 3. Sculpted Silver Banquet Cloche Dome + Melting Red Ritual Wax Candle & Flickering Flame!
    const silverClocheMat = new THREE.MeshStandardMaterial({
      color: 0xd4d8e2,
      metalness: 0.88,
      roughness: 0.2,
      transparent: true,
      opacity: initOpacity,
    });
    const redWaxMat = new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.48,
      roughness: 0.48,
      transparent: true,
      opacity: initOpacity,
    });
    const outerFlameMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xff5500,
      emissiveIntensity: 3.4,
      roughness: 0.1,
      transparent: true,
      opacity: initOpacity,
    });
    const innerFlameMat = new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      emissive: 0xfef08a,
      emissiveIntensity: 4.2,
      roughness: 0.05,
      transparent: true,
      opacity: initOpacity,
    });

    const platterGeo = new THREE.CylinderGeometry(0.176, 0.156, 0.014, 24);
    const platterRimGeo = new THREE.TorusGeometry(0.173, 0.008, 8, 28);
    platterRimGeo.rotateX(Math.PI / 2);
    const domeGeo = new THREE.SphereGeometry(0.15, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const domeHandleGeo = new THREE.TorusGeometry(0.022, 0.0045, 8, 16);
    const candleGeo = new THREE.CylinderGeometry(0.017, 0.021, 0.108, 14);
    const waxDripGeo = new THREE.CylinderGeometry(0.004, 0.0022, 0.048, 6);
    const outerFlameGeo = new THREE.ConeGeometry(0.013, 0.044, 10);
    const innerFlameGeo = new THREE.SphereGeometry(0.007, 8, 8);
    addDisposable(
      disposables,
      silverClocheMat,
      redWaxMat,
      outerFlameMat,
      innerFlameMat,
      platterGeo,
      platterRimGeo,
      domeGeo,
      domeHandleGeo,
      candleGeo,
      waxDripGeo,
      outerFlameGeo,
      innerFlameGeo,
    );
    mats.push(silverClocheMat, redWaxMat, outerFlameMat, innerFlameMat);

    const clocheGroup = new THREE.Group();
    clocheGroup.position.set(0.03, 0.018, 0.085);
    const platter = new THREE.Mesh(platterGeo, silverClocheMat);
    const platterRim = new THREE.Mesh(platterRimGeo, tarnishedTrimMat);
    platterRim.position.y = 0.008;
    const dome = new THREE.Mesh(domeGeo, silverClocheMat);
    dome.position.y = 0.007;
    const handleRing = new THREE.Mesh(domeHandleGeo, tarnishedTrimMat);
    handleRing.position.set(0.028, 0.158, 0);

    const candle = new THREE.Mesh(candleGeo, redWaxMat);
    candle.position.y = 0.205;
    for (let d = 0; d < 4; d++) {
      const ang = d * 1.57 + 0.4;
      const drip = new THREE.Mesh(waxDripGeo, redWaxMat);
      drip.position.set(Math.cos(ang) * 0.019, 0.165, Math.sin(ang) * 0.019);
      drip.rotation.z = -Math.cos(ang) * 0.22;
      drip.rotation.x = Math.sin(ang) * 0.22;
      clocheGroup.add(drip);
    }

    const flameGroup = new THREE.Group();
    flameGroup.position.set(0, 0.278, 0);
    const outerFlame = new THREE.Mesh(outerFlameGeo, outerFlameMat);
    const innerFlame = new THREE.Mesh(innerFlameGeo, innerFlameMat);
    innerFlame.scale.set(1, 1.6, 1);
    innerFlame.position.y = -0.008;
    flameGroup.add(outerFlame, innerFlame);

    clocheGroup.add(platter, platterRim, dome, handleRing, candle, flameGroup);
    handLSock.add(clocheGroup);

    const glowLight = new THREE.PointLight(0xfbbf24, 0.9, 5.8, 1.7);
    glowLight.position.set(0, 1.38, 0.34);
    root.add(glowLight);
    addDisposable(disposables, glowLight);

    extra.candleFlameGroup = flameGroup;

    const ent: SpawnedEntity = {
      kind,
      name,
      root,
      rig,
      glowLight,
      meshMaterials: mats,
      phase: Math.random() * Math.PI * 2,
      glitchAccum: 0,
      baseY: y,
      disposables,
      sockets,
      extra,
    };
    this.poseHorrorEntity(ent, 0.016, { moving: false, chasing: false, frozen: false, opacity: initOpacity });
    return ent;
  }

  /** Lazily spawns a unique Horror Entity on the active floor if not already spawned. */
  public async ensureEntity(
    kind: DntuEntityKind,
    name: string,
    x: number,
    y: number,
    z: number,
  ): Promise<SpawnedEntity | null> {
    const existing = this.entities.get(kind);
    if (existing) return existing;

    const token = this.syncToken;
    const [spawned] = await Promise.all([
      this.buildEntityInstance(kind, name, x, y, z, 0),
      this.ensureJumpscareRig(),
    ]);
    if (!spawned) return null;
    if (token !== this.syncToken) {
      disposeSkeletonTextures(spawned.root);
      for (const d of spawned.disposables) d.dispose();
      return null;
    }

    const raceExisting = this.entities.get(kind);
    if (raceExisting) {
      disposeSkeletonTextures(spawned.root);
      for (const d of spawned.disposables) d.dispose();
      return raceExisting;
    }

    this.scene.add(spawned.root);
    this.entities.set(kind, spawned);
    return spawned;
  }

  public removeEntity(kind: DntuEntityKind): void {
    const ent = this.entities.get(kind);
    if (!ent) return;
    this.scene.remove(ent.root);
    disposeSkeletonTextures(ent.root);
    for (const d of ent.disposables) d.dispose();
    this.entities.delete(kind);
  }

  /**
   * Spawns a real animated 3D Cutscene Actor (either one of the 6 Human NPCs or one of the 4 Horror Entities)
   * into the active scene so cinematic beats have living, breathing, walking, and gesturing 3D actors!
   */
  public async spawnCutsceneActor(
    id: DntuNpcId | DntuEntityKind,
    x: number,
    y: number,
    z: number,
    yaw: number,
  ): Promise<THREE.Group | null> {
    const token = this.cutsceneToken;

    if (isEntityKind(id)) {
      const ent = await this.buildEntityInstance(id, id, x, y, z, yaw);
      if (!ent) return null;
      if (token !== this.cutsceneToken) {
        disposeSkeletonTextures(ent.root);
        for (const d of ent.disposables) d.dispose();
        return null;
      }
      // Make cutscene entity clearly visible (even Faceless Guest on camera!)
      this.poseHorrorEntity(ent, 0.016, {
        moving: false,
        chasing: false,
        frozen: false,
        opacity: id === 'entity_faceless_guest' ? 0.94 : undefined,
      });
      this.scene.add(ent.root);
      this.cutsceneActors.push({
        id,
        isEntity: true,
        npcPose: 'idle',
        entityKind: id,
        root: ent.root,
        rig: ent.rig,
        sockets: ent.sockets,
        rpmAnim: null,
        meshMaterials: ent.meshMaterials,
        glowLight: ent.glowLight,
        extra: ent.extra,
        phase: ent.phase,
        glitchAccum: 0,
        prevPos: new THREE.Vector3(x, y, z),
        prevPosValid: true,
        disposables: ent.disposables,
      });
      return ent.root;
    }

    const defaultPose: DntuNpcPlacement['pose'] = id === 'npc_thay_khai' ? 'talk' : 'idle';
    const built = await this.buildNpcInstance(id, x, y, z, yaw, defaultPose, null);
    if (!built) return null;
    if (token !== this.cutsceneToken) {
      disposeSkeletonTextures(built.root);
      for (const d of built.disposables) d.dispose();
      return null;
    }

    this.scene.add(built.root);
    this.cutsceneActors.push({
      id,
      isEntity: false,
      npcPose: defaultPose,
      entityKind: null,
      root: built.root,
      rig: built.rig,
      sockets: built.sockets,
      rpmAnim: built.rpmAnim,
      meshMaterials: [],
      glowLight: null,
      extra: {},
      phase: Math.random() * Math.PI * 2,
      glitchAccum: 0,
      prevPos: new THREE.Vector3(x, y, z),
      prevPosValid: true,
      disposables: built.disposables,
    });
    return built.root;
  }

  private async ensureJumpscareRig(): Promise<JumpscareCloseUpRig | null> {
    if (this.jumpscareRig) return this.jumpscareRig;
    if (this.jumpscareBuilding) return this.jumpscareBuilding;

    const buildToken = this.rigToken;
    this.jumpscareBuilding = (async () => {
      const [loaded, smileTex, shroudTex, talismanLoaded, porcelainLoaded] = await Promise.all([
        this.assets.loadMonster('/horror/models/red-eyed-demon.glb', 1.76),
        this.assets.loadTexture('/horror/textures/vn-ghost-smile-face.png').catch(() => null),
        this.assets.loadTexture('/dntu-horror/textures/ngoc_vy_shroud.webp').catch(() => null),
        this.assets.loadTexture('/dntu-horror/textures/talisman_chusa.webp').catch(() => null),
        this.assets.loadTexture('/dntu-horror/textures/faceless_cracked_porcelain.webp').catch(() => null),
      ]);
      if (!loaded) {
        this.jumpscareBuilding = null;
        return null;
      }

      if (smileTex) {
        smileTex.flipY = false;
        smileTex.colorSpace = THREE.SRGBColorSpace;
        smileTex.needsUpdate = true;
      }

      const disposables: Array<{ dispose: () => void }> = [];
      const mats: THREE.MeshStandardMaterial[] = [];
      let faceMat: THREE.MeshStandardMaterial | null = null;

      loaded.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.frustumCulled = false;

        const src = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const converted = src.map((m) => {
          const old = m as THREE.MeshStandardMaterial | undefined;
          const isFace = old?.name === 'VietnameseCorpseFaceMat' || /face|corpse/i.test(old?.name ?? '');
          if (isFace) {
            const grinMap = smileTex ?? old?.map ?? null;
            const std = new THREE.MeshStandardMaterial({
              name: 'JumpscareSmileFaceMat',
              map: grinMap,
              color: 0xd8dce6,
              roughness: 0.58,
              metalness: 0.04,
              transparent: true,
              depthWrite: false,
              emissiveMap: grinMap,
              emissive: new THREE.Color(0xc81e3a),
              emissiveIntensity: 0.48,
            });
            faceMat = std;
            mats.push(std);
            addDisposable(disposables, std);
            return std;
          }
          const bodyMap = shroudTex ?? old?.map ?? null;
          const std = new THREE.MeshStandardMaterial({
            name: 'JumpscareBodyMat',
            map: bodyMap,
            color: 0x3b0d16,
            roughness: 0.84,
            metalness: 0.06,
            emissiveMap: bodyMap,
            emissive: new THREE.Color(0x1f040a),
            emissiveIntensity: 0.22,
          });
          mats.push(std);
          addDisposable(disposables, std);
          return std;
        });
        mesh.material = converted.length === 1 ? converted[0]! : converted;
      });

      const root = new THREE.Group();
      root.name = 'dntu_closeup_jumpscare_rig';
      root.visible = false;
      root.add(loaded.scene);

      const rig = captureSkeleton(loaded.scene, 'demon');
      root.updateMatrixWorld(true);
      const headRefInv = rig.rawHead ? captureBoneRefQuatInv(root, rig.rawHead) : undefined;

      const sockets: BoneSocket[] = [];
      const headSock = createBoneSocket(root, rig.rawHead, 'full', sockets, headRefInv);

      // Razor-sharp pinpoint crimson pupils & subtle eerie halo (NEVER obscuring the split-mouth grin eyes!)
      const eyeGlowTex = createEyeGlowCanvasTexture('crimson');
      const eyeCoreGeo = new THREE.SphereGeometry(0.0042, 8, 8);
      const eyeCoreMat = new THREE.MeshBasicMaterial({ color: 0xff1e38 });
      addDisposable(disposables, eyeGlowTex, eyeCoreGeo, eyeCoreMat);

      const eyeSprites: THREE.Sprite[] = [];
      if (rig.rawHead) {
        for (const sx of [-0.025, 0.025]) {
          const core = new THREE.Mesh(eyeCoreGeo, eyeCoreMat);
          core.position.set(sx, 0.136, 0.121);
          core.frustumCulled = false;
          rig.rawHead.add(core);

          const spMat = new THREE.SpriteMaterial({
            map: eyeGlowTex,
            color: 0xdc1428,
            transparent: true,
            opacity: 0.72,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          addDisposable(disposables, spMat);
          const sp = new THREE.Sprite(spMat);
          sp.position.set(sx, 0.136, 0.131);
          sp.scale.set(0.046, 0.036, 1);
          sp.frustumCulled = false;
          rig.rawHead.add(sp);
          eyeSprites.push(sp);
        }
      }

      // Subtle dripping chin blood streaks tucked cleanly beneath the wide split-mouth grin!
      const jawPivot = new THREE.Group();
      jawPivot.position.set(0, 0.038, 0.082);
      const mawFleshMat = new THREE.MeshStandardMaterial({
        color: 0x2a0308,
        emissive: 0x5c0a14,
        emissiveIntensity: 0.45,
        roughness: 0.2,
      });
      const fangGeo = new THREE.CylinderGeometry(0.0028, 0.0008, 0.048, 6);
      addDisposable(disposables, mawFleshMat, fangGeo);
      for (const bx of [-0.024, -0.008, 0.009, 0.025]) {
        const drip = new THREE.Mesh(fangGeo, mawFleshMat);
        drip.position.set(bx, -0.024, 0.012);
        jawPivot.add(drip);
      }
      headSock.add(jawPivot);

      // Twin foreground lunging clawed hands framing the outer left & right edges of the camera lens!
      const leftClawFrame = new THREE.Group();
      leftClawFrame.position.set(0.24, 1.48, 0.28);
      const rightClawFrame = new THREE.Group();
      rightClawFrame.position.set(-0.24, 1.48, 0.28);
      attachElongatedBlackClaws(leftClawFrame, 1, false, 1, mats, disposables, 1.35);
      attachElongatedBlackClaws(rightClawFrame, -1, false, 1, mats, disposables, 1.35);
      root.add(leftClawFrame, rightClawFrame);

      // Entity-specific close-up horror accents on Head socket
      const accentNgocVy = new THREE.Group();
      const accentProctor = new THREE.Group();
      const accentVr = new THREE.Group();
      const accentFaceless = new THREE.Group();
      headSock.add(accentNgocVy, accentProctor, accentVr, accentFaceless);

      // Ngoc Vy: whipping wet black hair strands hanging DOWNWARD around grinning face!
      const hairMat = new THREE.MeshStandardMaterial({ color: 0x05070c, roughness: 0.25 });
      const hairGeo = new THREE.ConeGeometry(0.018, 0.44, 6);
      hairGeo.rotateX(Math.PI);
      hairGeo.translate(0, -0.22, 0);
      addDisposable(disposables, hairMat, hairGeo);
      for (const ang of [-2.2, -1.5, -1.05, -0.68, 0.68, 1.05, 1.5, 2.2]) {
        const strand = new THREE.Mesh(hairGeo, hairMat);
        strand.position.set(Math.sin(ang) * 0.096, 0.185, Math.cos(ang) * 0.088);
        strand.rotation.z = -Math.sin(ang) * 0.16;
        accentNgocVy.add(strand);
      }

      // Red Proctor: whipped-up blood-stained yellow Phù Chú talismans framing red eyes
      let talTex = talismanLoaded;
      if (!talTex) {
        const proc = createProceduralTalismanTexture();
        addDisposable(disposables, proc);
        talTex = proc;
      }
      const talMat = new THREE.MeshStandardMaterial({
        map: talTex,
        color: 0xf5d076,
        emissive: 0x991b1b,
        emissiveIntensity: 0.45,
        side: THREE.DoubleSide,
      });
      const talGeo = createCurvedTalismanGeo(0.044, 0.18, 0.032);
      addDisposable(disposables, talMat, talGeo);
      for (const [tx, rotZ, rotX] of [
        [-0.056, -0.45, -0.55],
        [0.0, 0.04, -0.85],
        [0.056, 0.45, -0.55],
      ] as const) {
        const tMesh = new THREE.Mesh(talGeo, talMat);
        tMesh.position.set(tx, 0.19, 0.125);
        tMesh.rotation.set(rotX, 0, rotZ);
        accentProctor.add(tMesh);
      }

      // VR Hollow: split shattered obsidian-titanium VR visor shards + recessed crimson optic slits & cables
      const vrShellMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        metalness: 0.86,
        roughness: 0.24,
      });
      const vrSlitMat = new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        emissive: 0xe11d48,
        emissiveIntensity: 1.55,
        roughness: 0.2,
      });
      const vrCableMat = new THREE.MeshStandardMaterial({ color: 0x090910, metalness: 0.6, roughness: 0.25 });
      const vrHalfGeo = new THREE.BoxGeometry(0.056, 0.044, 0.028);
      const vrSlitGeo = new THREE.BoxGeometry(0.044, 0.0085, 0.006);
      addDisposable(disposables, vrShellMat, vrSlitMat, vrCableMat, vrHalfGeo, vrSlitGeo);
      for (const side of [-1, 1]) {
        const shard = new THREE.Mesh(vrHalfGeo, vrShellMat);
        shard.position.set(side * 0.078, 0.145, 0.1);
        shard.rotation.set(0.14, side * 0.44, side * 0.28);
        const slit = new THREE.Mesh(vrSlitGeo, vrSlitMat);
        slit.position.set(0, 0.0, 0.015);
        shard.add(slit);
        accentVr.add(shard);

        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.075, 0.15, 0.088),
          new THREE.Vector3(side * 0.18, 0.23, 0.02),
          new THREE.Vector3(side * 0.23, 0.04, -0.08),
        ]);
        const cGeo = new THREE.TubeGeometry(curve, 14, 0.011, 7, false);
        addDisposable(disposables, cGeo);
        accentVr.add(new THREE.Mesh(cGeo, vrCableMat));
      }

      // Faceless Guest: cracked porcelain mask halves peeled apart on left/right cheeks revealing bleeding grin!
      const porcShardMat = new THREE.MeshStandardMaterial({
        map: porcelainLoaded ?? null,
        color: 0xe8dfd1,
        roughness: 0.28,
        metalness: 0.05,
        emissive: 0x450a0a,
        emissiveIntensity: 0.18,
        side: THREE.DoubleSide,
      });
      const porcHalfGeo = new THREE.SphereGeometry(0.098, 16, 14, 0, Math.PI * 0.42);
      porcHalfGeo.scale(0.46, 1.06, 0.42);
      addDisposable(disposables, porcShardMat, porcHalfGeo);
      for (const side of [-1, 1]) {
        const half = new THREE.Mesh(porcHalfGeo, porcShardMat);
        half.position.set(side * 0.086, 0.125, 0.088);
        half.rotation.set(0.04, side > 0 ? 0.52 : -0.52, side * 0.16);
        half.scale.x = side > 0 ? 1 : -1;
        accentFaceless.add(half);
      }

      const strobeLight = new THREE.PointLight(0xff1428, 0, 3.4, 1.4);
      strobeLight.castShadow = false;
      addDisposable(disposables, strobeLight);

      if (buildToken !== this.rigToken) {
        disposeSkeletonTextures(root);
        for (const d of disposables) d.dispose();
        this.jumpscareBuilding = null;
        return null;
      }

      this.scene.add(root, strobeLight);
      const builtRig: JumpscareCloseUpRig = {
        root,
        rig,
        sockets,
        faceMat,
        smileFaceTex: smileTex,
        eyeSprites,
        jawPivot,
        leftClawFrame,
        rightClawFrame,
        strobeLight,
        accentGroups: {
          entity_ngoc_vy: accentNgocVy,
          entity_red_proctor: accentProctor,
          entity_vr_hollow: accentVr,
          entity_faceless_guest: accentFaceless,
        },
        disposables,
      };
      this.jumpscareRig = builtRig;
      this.jumpscareBuilding = null;
      this.syncJumpscareKindAccents(this.jumpscareKind);
      return builtRig;
    })();

    return this.jumpscareBuilding;
  }

  private syncJumpscareKindAccents(kind: DntuEntityKind): void {
    const js = this.jumpscareRig;
    if (!js) return;
    for (const [k, grp] of Object.entries(js.accentGroups) as Array<[DntuEntityKind, THREE.Group]>) {
      grp.visible = k === kind;
    }
  }

  /**
   * Triggers a terrifying close-up 3D monster lunge `0.52m` dead-center in front of the player's camera!
   */
  public triggerJumpscareLunge(kind: DntuEntityKind, durationSec = 1.35): void {
    this.jumpscareKind = kind;
    this.jumpscareDurationSec = durationSec > 0 ? durationSec : 1.35;
    this.jumpscareElapsedSec = 0;
    this.jumpscareActive = true;
    if (this.jumpscareRig) {
      this.syncJumpscareKindAccents(kind);
    } else {
      void this.ensureJumpscareRig();
    }
  }

  /**
   * Positions & animates the dedicated close-up 3D monster rig `0.52m` dead-center in front of `camera`
   * with violent head/jaw thrash, lunging clawed arms framing the lens, crimson-white strobe light,
   * and wide split-mouth grin texture `/horror/textures/vn-ghost-smile-face.png`.
   * Returns `true` while active, `false` once finished.
   */
  public updateJumpscareRig(dtSec: number, camera: THREE.PerspectiveCamera): boolean {
    if (!this.jumpscareActive) {
      if (this.jumpscareRig && this.jumpscareRig.root.visible) {
        this.jumpscareRig.root.visible = false;
        this.jumpscareRig.strobeLight.intensity = 0;
      }
      return false;
    }

    const js = this.jumpscareRig;
    if (!js) {
      void this.ensureJumpscareRig();
      // Safety cap in case GLB fails to load offline
      this.jumpscareElapsedSec += dtSec;
      if (this.jumpscareElapsedSec >= this.jumpscareDurationSec + 0.5) {
        this.jumpscareActive = false;
        return false;
      }
      return true;
    }

    this.jumpscareElapsedSec += dtSec;
    if (this.jumpscareElapsedSec >= this.jumpscareDurationSec) {
      this.jumpscareActive = false;
      js.root.visible = false;
      js.strobeLight.intensity = 0;
      return false;
    }

    const t = this.jumpscareElapsedSec;
    // Explosive slam from 0.84m -> 0.48m in first 90ms, then lock at 0.52m dead-center!
    const slamU = Math.min(1, t / 0.09);
    const baseDist = slamU < 1 ? 0.84 - 0.36 * slamU : 0.52 + Math.sin(t * 52) * 0.024;
    const jitterX = Math.sin(t * 61) * 0.018 + Math.cos(t * 43) * 0.012;
    const jitterY = Math.cos(t * 54) * 0.016;

    TMP_CAM_FWD.set(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
    TMP_CAM_RIGHT.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
    TMP_CAM_UP.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();

    // Monster's eyes & split-mouth grin sit ~1.54m above root origin -> center face straight in front of lens!
    const faceEyeHeight = 1.54;
    js.root.position
      .copy(camera.position)
      .addScaledVector(TMP_CAM_FWD, baseDist)
      .addScaledVector(TMP_CAM_UP, -faceEyeHeight + jitterY)
      .addScaledVector(TMP_CAM_RIGHT, jitterX);

    // Orient monster's +Z forward axis straight into the camera lens at ANY camera pitch/yaw
    TMP_BACK_TO_CAM.copy(TMP_CAM_FWD).negate();
    TMP_MONSTER_RIGHT.crossVectors(TMP_CAM_UP, TMP_BACK_TO_CAM).normalize();
    TMP_BASIS_MAT.makeBasis(TMP_MONSTER_RIGHT, TMP_CAM_UP, TMP_BACK_TO_CAM);
    js.root.quaternion.setFromRotationMatrix(TMP_BASIS_MAT);
    js.root.visible = true;

    // Violent head/jaw thrash + lunging arms reaching around the camera lens!
    const b = js.rig;
    if (b.spine) {
      b.spine.bone.rotation.set(
        0.22 + Math.sin(t * 36) * 0.07,
        Math.cos(t * 31) * 0.1,
        Math.sin(t * 27) * 0.08,
      );
    }
    if (b.head) {
      b.head.bone.rotation.set(
        -0.05 + Math.sin(t * 47) * 0.16,
        Math.cos(t * 39) * 0.22,
        Math.sin(t * 33) * 0.28 + Math.cos(t * 58) * 0.14,
      );
    }
    if (b.armL && b.armR) {
      const grab = Math.sin(t * 42) * 0.16;
      b.armL.bone.rotation.set(-1.38 + grab, -0.26, -0.22);
      b.armR.bone.rotation.set(-1.38 - grab, 0.26, 0.22);
    }

    updateSockets(js.sockets, js.root);

    js.jawPivot.rotation.x = Math.sin(t * 38) * 0.08;
    const clawPulse = Math.sin(t * 44) * 0.028;
    js.leftClawFrame.position.set(0.24 - clawPulse, 1.5 + Math.cos(t * 37) * 0.022, 0.28 + clawPulse);
    js.leftClawFrame.rotation.set(-1.25, -0.45, -0.35 + clawPulse * 2.5);
    js.rightClawFrame.position.set(-0.24 + clawPulse, 1.5 - Math.cos(t * 37) * 0.022, 0.28 + clawPulse);
    js.rightClawFrame.rotation.set(-1.25, 0.45, 0.35 - clawPulse * 2.5);

    // High-contrast dramatic crimson-moonlight strobe right in front of the split-mouth grin!
    const strobeWhite = Math.sin(t * 138) > 0.38;
    js.strobeLight.color.setHex(strobeWhite ? 0xe2e8f0 : 0xdc1428);
    js.strobeLight.intensity = strobeWhite ? 3.2 : 2.6;
    js.strobeLight.position
      .copy(camera.position)
      .addScaledVector(TMP_CAM_FWD, 0.23)
      .addScaledVector(TMP_CAM_UP, 0.03);

    return true;
  }

  private poseHumanCharacter(
    root: THREE.Group,
    rig: CharacterRig,
    rpmAnim: RpmAnimController | null,
    pose: DntuNpcPlacement['pose'],
    phase: number,
    headYawOffset: number,
    walking: boolean,
    dtSec = 0,
  ): void {
    if (rig.rigKind === 'rpm' && rpmAnim) {
      const desiredClip: RpmAnimName = walking ? 'walk' : pose === 'talk' ? 'talk' : 'idle';
      this.switchRpmAction(rpmAnim, desiredClip, 0.22);
      rpmAnim.mixer.timeScale = pose === 'cower' ? 1.24 : 1.0;
      if (dtSec > 0) {
        rpmAnim.mixer.update(dtSec);
      }

      root.updateMatrixWorld(true);
      root.matrixWorld.decompose(TMP_VEC_A, TMP_ROOT_Q, TMP_SCALE);
      TMP_ROOT_Q_INV.copy(TMP_ROOT_Q).invert();

      if (pose === 'cower' && !walking) {
        // Nervous hunched diagnostic-tablet posture layered smoothly over live RPM mocap breathing!
        const tremor = Math.sin(phase * 7.5) * 0.015;
        applyAdditiveCharDelta(rig.spineUpper?.bone ?? rig.rawSpine, TMP_ROOT_Q_INV, 0.2 + tremor, 0, 0);
        applyAdditiveCharDelta(rig.armL?.bone ?? null, TMP_ROOT_Q_INV, -0.36, -0.18, 0.14);
        applyAdditiveCharDelta(rig.lowerArmL?.bone ?? null, TMP_ROOT_Q_INV, -0.45, -0.28, 0);
        applyAdditiveCharDelta(rig.armR?.bone ?? null, TMP_ROOT_Q_INV, -0.48, 0.22, -0.16);
        applyAdditiveCharDelta(rig.lowerArmR?.bone ?? null, TMP_ROOT_Q_INV, -0.58, 0.32, 0);
      }
      if (rig.rawHead && headYawOffset !== 0) {
        applyAdditiveCharDelta(rig.rawHead, TMP_ROOT_Q_INV, 0, headYawOffset, 0);
      }
      return;
    }

    // Quaternius 50-bone human rig procedural posing (NEVER T-poses: -1.32 L / +1.32 R base rest angle!)
    const breath = Math.sin(phase * 2.2) * 0.026;
    if (walking) {
      const stride = Math.sin(phase * 5.8) * 0.42;
      applyBoneDelta(rig.spine, 0.05 + breath, Math.cos(phase * 5.8) * 0.04, 0);
      applyBoneDelta(rig.legL, -stride, 0, 0);
      applyBoneDelta(rig.lowerLegL, Math.max(0, -stride * 0.85) + 0.08, 0, 0);
      applyBoneDelta(rig.legR, stride, 0, 0);
      applyBoneDelta(rig.lowerLegR, Math.max(0, stride * 0.85) + 0.08, 0, 0);
      applyBoneDelta(rig.armL, stride * 0.52, 0, -1.32);
      bendElbowL(rig, 0.26);
      applyBoneDelta(rig.armR, -stride * 0.52, 0, 1.32);
      bendElbowR(rig, 0.26);
      applyBoneDelta(rig.head, 0, headYawOffset, 0);
      return;
    }

    applyBoneDelta(rig.legL, 0, 0, 0);
    applyBoneDelta(rig.lowerLegL, 0, 0, 0);
    applyBoneDelta(rig.legR, 0, 0, 0);
    applyBoneDelta(rig.lowerLegR, 0, 0, 0);

    if (pose === 'cower') {
      const shiver = Math.sin(phase * 8.4) * 0.016;
      applyBoneDelta(rig.spine, 0.24 + breath, shiver, 0);
      applyBoneDelta(rig.legL, -0.16, 0, 0);
      applyBoneDelta(rig.lowerLegL, 0.32, 0, 0);
      applyBoneDelta(rig.legR, -0.16, 0, 0);
      applyBoneDelta(rig.lowerLegR, 0.32, 0, 0);
      applyBoneDelta(rig.armL, -0.46, -0.22, -1.16);
      bendElbowL(rig, 0.82);
      applyBoneDelta(rig.armR, -0.52, 0.22, 1.16);
      bendElbowR(rig, 0.88);
    } else if (pose === 'injured') {
      applyBoneDelta(rig.spine, 0.22 + breath, 0.06, 0.09);
      applyBoneDelta(rig.legL, -0.14, 0, 0);
      applyBoneDelta(rig.lowerLegL, 0.28, 0, 0);
      applyBoneDelta(rig.armL, -0.34, -0.28, -1.24);
      bendElbowL(rig, 0.78); // Left hand clutching injured ribs
      applyBoneDelta(rig.armR, -0.28, 0.06, 1.28);
      bendElbowR(rig, 0.52); // Right hand steadying flashlight forward
    } else if (pose === 'talk') {
      const gesture = Math.sin(phase * 3.1) * 0.16;
      applyBoneDelta(rig.spine, 0.03 + breath, 0, 0);
      applyBoneDelta(rig.armL, -0.08, 0, -1.32);
      bendElbowL(rig, 0.24);
      applyBoneDelta(rig.armR, -0.36 - gesture, 0.18, 1.18);
      bendElbowR(rig, 0.68 + gesture * 0.4);
    } else {
      // Natural grounded idle (Co Thao holding clipboard in L hand, or calm alertness)
      applyBoneDelta(rig.spine, 0.03 + breath, 0, 0);
      applyBoneDelta(rig.armL, -0.22 + 0.04 * Math.sin(phase * 1.4), -0.08, -1.28);
      bendElbowL(rig, 0.52);
      applyBoneDelta(rig.armR, -0.08 - 0.04 * Math.sin(phase * 1.4), 0, 1.32);
      bendElbowR(rig, 0.26);
    }

    applyBoneDelta(rig.head, pose === 'cower' ? 0.08 : 0.02, headYawOffset, 0);
  }

  private syncNgocVySmileFace(ent: SpawnedEntity, forceSmile = false): void {
    if (ent.kind !== 'entity_ngoc_vy') return;
    const faceMat = ent.extra.faceMat;
    if (!faceMat) return;

    const dx = this.lastPlayerPos.x - ent.root.position.x;
    const dz = this.lastPlayerPos.z - ent.root.position.z;
    const dy = Math.abs(this.lastPlayerPos.y - ent.root.position.y);
    const close = dy < 3.2 && Math.hypot(dx, dz) <= 5.5;
    const shouldSmile = forceSmile || close;

    if (shouldSmile === ent.extra.isSmiling) return;
    ent.extra.isSmiling = shouldSmile;

    const nextTex = shouldSmile
      ? (ent.extra.smileFaceTex ?? ent.extra.calmFaceTex ?? null)
      : (ent.extra.calmFaceTex ?? null);
    if (nextTex) {
      faceMat.map = nextTex;
      faceMat.emissiveMap = nextTex;
      faceMat.emissive.setHex(shouldSmile ? 0xe11d48 : 0x88a8c4);
      faceMat.emissiveIntensity = shouldSmile ? 0.56 : 0.28;
      faceMat.needsUpdate = true;
    }
    for (const sp of ent.extra.eyeSprites ?? []) {
      sp.scale.set(shouldSmile ? 0.098 : 0.076, shouldSmile ? 0.082 : 0.064, 1);
    }
  }

  /** Animates all mounted NPCs and active 3D Cutscene Actors every frame. */
  public updateNpcs(dtSec: number, playerPos: THREE.Vector3): void {
    this.lastPlayerPos.copy(playerPos);

    for (const npc of this.npcs.values()) {
      npc.phase += dtSec;
      const dist = npc.root.position.distanceTo(playerPos);
      npc.nameSprite.visible = this.nameSpritesVisible && dist < 18;

      let headYaw = Math.sin(npc.phase * 0.7) * 0.1;
      if (dist < 7.5) {
        const dx = playerPos.x - npc.root.position.x;
        const dz = playerPos.z - npc.root.position.z;
        const desiredYaw = Math.atan2(dx, dz);
        let diff = desiredYaw - npc.root.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        headYaw = Math.max(-0.58, Math.min(0.58, diff));
      }

      this.poseHumanCharacter(
        npc.root,
        npc.rig,
        npc.rpmAnim,
        npc.placement.pose,
        npc.phase,
        headYaw,
        false,
        dtSec,
      );
      updateSockets(npc.sockets, npc.root);
    }

    // Keep Ngoc Vy's 5.5m dynamic face-swap responsive even when stationary
    const ngocVy = this.entities.get('entity_ngoc_vy');
    if (ngocVy) {
      this.syncNgocVySmileFace(ngocVy, false);
    }

    // Animate any active 3D cutscene actors (automatic walk detection + acting + horror FX!)
    for (const actor of this.cutsceneActors) {
      const movedDist = actor.prevPosValid ? actor.root.position.distanceTo(actor.prevPos) : 0;
      actor.prevPos.copy(actor.root.position);
      actor.prevPosValid = true;
      const speed = movedDist / Math.max(0.001, dtSec);
      const isMoving = speed > 0.12;

      if (actor.isEntity && actor.entityKind) {
        const proxy: SpawnedEntity = {
          kind: actor.entityKind,
          name: actor.entityKind,
          root: actor.root,
          rig: actor.rig,
          glowLight: actor.glowLight,
          meshMaterials: actor.meshMaterials,
          phase: actor.phase,
          glitchAccum: actor.glitchAccum,
          baseY: actor.root.position.y,
          disposables: actor.disposables,
          sockets: actor.sockets,
          extra: actor.extra,
        };
        this.poseHorrorEntity(proxy, dtSec, {
          moving: isMoving,
          chasing: speed > 2.2,
          frozen: false,
        });
        actor.phase = proxy.phase;
        actor.glitchAccum = proxy.glitchAccum;
      } else {
        actor.phase += dtSec;
        const idleHead = Math.sin(actor.phase * 0.9) * 0.12;
        this.poseHumanCharacter(
          actor.root,
          actor.rig,
          actor.rpmAnim,
          actor.npcPose,
          actor.phase,
          idleHead,
          isMoving,
          dtSec,
        );
        updateSockets(actor.sockets, actor.root);
      }
    }
  }

  private poseHorrorEntity(
    ent: SpawnedEntity,
    dtSec: number,
    opts: { moving: boolean; chasing: boolean; frozen: boolean; opacity?: number },
  ): void {
    // -------------------------------------------------------------------------
    // 1. THỰC THỂ RỐI DÂY THẦN KINH VR — 14 FPS Convulsive Biomechanical Puppet
    // -------------------------------------------------------------------------
    if (ent.kind === 'entity_vr_hollow') {
      if (opts.frozen) {
        // Locked in flashlight beam: contorted 45° snapped head & hooked claws trembling slightly (ZERO T-pose!)
        const micro = (Math.random() - 0.5) * 0.032;
        applyBoneDelta(ent.rig.spine, 0.22, -0.18, 0.14);
        applyBoneDelta(ent.rig.head, 0.12 + micro, micro * 1.6, DEG_45 + micro);
        applyBoneDelta(ent.rig.legL, -0.14, 0, 0.04);
        applyBoneDelta(ent.rig.lowerLegL, 0.28, 0, 0);
        applyBoneDelta(ent.rig.legR, 0.08, 0, -0.04);
        applyBoneDelta(ent.rig.lowerLegR, 0.22, 0, 0);
        applyBoneDelta(ent.rig.armL, -0.58, -0.2, -1.08);
        bendElbowL(ent.rig, 0.72);
        applyBoneDelta(ent.rig.armR, -0.72, 0.22, 1.04);
        bendElbowR(ent.rig, 0.84);
        updateSockets(ent.sockets, ent.root);
        return;
      }

      // Violent 14 FPS stepped animation quantization!
      ent.glitchAccum += dtSec;
      if (ent.glitchAccum < 1 / 14) return;
      const stepDt = ent.glitchAccum;
      ent.glitchAccum = 0;

      ent.phase += stepDt * (opts.chasing ? 10.4 : opts.moving ? 6.2 : 2.8);
      const spasm = Math.sin(ent.phase * 4.7) > 0.72 ? (Math.random() - 0.5) * 0.42 : 0;
      const stride = opts.moving ? Math.sin(ent.phase) * (opts.chasing ? 0.58 : 0.38) : 0;

      applyBoneDelta(ent.rig.spine, 0.24 + Math.abs(spasm) * 0.2, -0.18 + spasm * 0.25, 0.14 - spasm * 0.2);
      // Head permanently snapped sideways 45° + violent 14 FPS convulsive twitches!
      applyBoneDelta(
        ent.rig.head,
        0.1 + spasm * 0.35,
        Math.sin(ent.phase * 1.8) * 0.14 + spasm * 0.45,
        DEG_45 + spasm * 0.38,
      );

      applyBoneDelta(ent.rig.legL, -stride, 0, 0.03);
      applyBoneDelta(ent.rig.lowerLegL, Math.max(0, -stride * 0.85) + 0.16, 0, 0);
      applyBoneDelta(ent.rig.legR, stride, 0, -0.03);
      applyBoneDelta(ent.rig.lowerLegR, Math.max(0, stride * 0.85) + 0.16, 0, 0);

      const reach = opts.chasing ? 0.82 : 0.44;
      applyBoneDelta(ent.rig.armL, -reach + stride * 0.45 + spasm * 0.25, -0.16, -1.12);
      bendElbowL(ent.rig, 0.64 + spasm * 0.2);
      applyBoneDelta(ent.rig.armR, -reach - 0.12 - stride * 0.45 - spasm * 0.25, 0.18, 1.06);
      bendElbowR(ent.rig, 0.76 - spasm * 0.2);

      if (ent.extra.vrLedMat) {
        ent.extra.vrLedMat.emissiveIntensity = spasm !== 0 ? 7.2 : 3.6 + Math.sin(ent.phase * 3) * 1.1;
      }
      if (ent.glowLight) {
        ent.glowLight.intensity = spasm !== 0 ? 3.2 : 1.7;
      }
      updateSockets(ent.sockets, ent.root);
      return;
    }

    ent.phase += dtSec * (opts.chasing ? 9.0 : opts.moving ? 5.2 : 2.1);

    // -------------------------------------------------------------------------
    // 2. OÁN LINH LÊ NGỌC VY — 38° Broken Neck + 5.5m Smile Swap + Hovering Sway
    // -------------------------------------------------------------------------
    if (ent.kind === 'entity_ngoc_vy') {
      this.syncNgocVySmileFace(ent, opts.chasing);
      ent.root.position.y = ent.baseY + 0.06 + Math.sin(ent.phase * 1.15) * 0.09;

      const b = ent.rig;
      const twitch = Math.sin(ent.phase * 6.3) > 0.94 ? (Math.sin(ent.phase * 29) > 0 ? 0.18 : -0.14) : 0;
      if (b.hips) {
        b.hips.bone.rotation.set(0, Math.sin(ent.phase * 0.8) * 0.04, Math.cos(ent.phase * 0.7) * 0.03);
      }
      if (b.spine) {
        b.spine.bone.rotation.set(
          (opts.chasing ? 0.26 : 0.14) + Math.sin(ent.phase * 1.3) * 0.03,
          Math.sin(ent.phase * 0.9) * 0.06,
          -0.08,
        );
      }
      if (b.head) {
        // Violently broken neck tilted 38° (DEG_38) + sudden eerie micro-spasms!
        b.head.bone.rotation.set(
          0.14 + Math.sin(ent.phase * 1.6) * 0.05,
          Math.sin(ent.phase * 1.1) * 0.09,
          DEG_38 + Math.sin(ent.phase * 2.1) * 0.04 + twitch,
        );
      }
      if (b.armL && b.armR) {
        if (opts.chasing || ent.extra.isSmiling) {
          const clawWave = Math.sin(ent.phase * 2.4) * 0.12;
          b.armL.bone.rotation.set(-0.96 + clawWave, 0.18, -0.14);
          b.armR.bone.rotation.set(-0.96 - clawWave, -0.18, 0.14);
        } else {
          const drift = Math.sin(ent.phase) * 0.07;
          b.armL.bone.rotation.set(-0.28 - drift, 0.06, -0.06);
          b.armR.bone.rotation.set(-0.34 + drift, -0.06, 0.06);
        }
      }
      if (b.legL && b.legR) {
        const floatLeg = Math.sin(ent.phase * 0.95) * 0.09;
        b.legL.bone.rotation.set(0.12 + floatLeg, 0, 0.03);
        b.legR.bone.rotation.set(0.18 - floatLeg, 0, -0.03);
      }
      updateSockets(ent.sockets, ent.root);
    }

    // -------------------------------------------------------------------------
    // 3. GIÁM THỊ ĐIỂM DANH ĐỎ — Towering Hunched Censor + Swinging Blood Censer
    // -------------------------------------------------------------------------
    else if (ent.kind === 'entity_red_proctor') {
      const stride = opts.moving ? Math.sin(ent.phase) * (opts.chasing ? 0.54 : 0.32) : 0;
      const breath = Math.sin(ent.phase * 1.2) * 0.03;

      applyBoneDelta(
        ent.rig.spine,
        (opts.chasing ? 0.34 : 0.26) + breath,
        opts.moving ? Math.cos(ent.phase) * 0.06 : 0,
        -0.04,
      );
      applyBoneDelta(
        ent.rig.head,
        0.16,
        Math.sin(ent.phase * 0.7) * 0.12,
        -0.14 + Math.sin(ent.phase * 1.5) * 0.03,
      );

      applyBoneDelta(ent.rig.legL, -stride, 0, 0);
      applyBoneDelta(ent.rig.lowerLegL, Math.max(0, -stride * 0.8) + 0.08, 0, 0);
      applyBoneDelta(ent.rig.legR, stride, 0, 0);
      applyBoneDelta(ent.rig.lowerLegR, Math.max(0, stride * 0.8) + 0.08, 0, 0);

      // Left arm extended forward holding up the swinging Iron Blood Censer!
      applyBoneDelta(ent.rig.armL, -0.56 + stride * 0.15, -0.08, -1.16);
      bendElbowL(ent.rig, 0.62);

      // Right arm wielding the Iron-Bound Spiked Punishment Ruler!
      const rulerSlash = opts.chasing ? -0.84 + Math.sin(ent.phase * 1.4) * 0.34 : -0.34 - stride * 0.35;
      applyBoneDelta(ent.rig.armR, rulerSlash, opts.chasing ? 0.16 : 0.04, opts.chasing ? 1.06 : 1.24);
      bendElbowR(ent.rig, opts.chasing ? 0.68 : 0.44);

      updateSockets(ent.sockets, ent.root);

      // Pendulum physics on the Blood Censer + fluttering paper talismans!
      if (ent.extra.censerPivot) {
        const swingAmp = opts.chasing ? 0.42 : opts.moving ? 0.26 : 0.12;
        ent.extra.censerPivot.rotation.x = Math.sin(ent.phase * 1.15) * swingAmp;
        ent.extra.censerPivot.rotation.z = Math.cos(ent.phase * 0.88) * (swingAmp * 0.65);
      }
      if (ent.glowLight) {
        ent.glowLight.intensity = 2.6 + Math.sin(ent.phase * 3.8) * 0.45;
      }
      const talismans = ent.extra.talismanMeshes ?? [];
      for (let i = 0; i < talismans.length; i++) {
        const tm = talismans[i]!;
        const flutter = opts.chasing ? 0.38 : opts.moving ? 0.22 : 0.09;
        tm.rotation.x = -0.12 - Math.abs(Math.sin(ent.phase * 1.9 + i * 1.1)) * flutter;
      }
    }

    // -------------------------------------------------------------------------
    // 4. KHÁCH TIỆC BÙ NHÌN SỨ — Unnaturally Twisted Marionette + Silver Cloche
    // -------------------------------------------------------------------------
    else if (ent.kind === 'entity_faceless_guest') {
      const stride = opts.moving ? Math.sin(ent.phase) * (opts.chasing ? 0.5 : 0.3) : 0;
      const eerieSway = Math.sin(ent.phase * 0.9) * 0.05;

      // Torso twisted unnaturally while lower body glides forward like a broken porcelain marionette!
      applyBoneDelta(ent.rig.spine, -0.06 + eerieSway * 0.4, 0.42 + eerieSway, -0.16);
      applyBoneDelta(ent.rig.head, 0.06, -0.34 - eerieSway * 1.2, -0.24 + Math.sin(ent.phase * 1.4) * 0.04);

      applyBoneDelta(ent.rig.legL, -stride, 0, 0);
      applyBoneDelta(ent.rig.lowerLegL, Math.max(0, -stride * 0.78) + 0.05, 0, 0);
      applyBoneDelta(ent.rig.legR, stride, 0, 0);
      applyBoneDelta(ent.rig.lowerLegR, Math.max(0, stride * 0.78) + 0.05, 0, 0);

      // Left arm poised forward carrying the Silver Banquet Cloche & Ritual Candle
      applyBoneDelta(ent.rig.armL, -0.48, -0.22, -1.16);
      bendElbowL(ent.rig, 1.05);

      // Right arm crooked in an uncanny marionette gesture (lunges when chasing)
      applyBoneDelta(
        ent.rig.armR,
        opts.chasing ? -0.82 + stride * 0.28 : -0.18 - stride * 0.35,
        opts.chasing ? 0.22 : -0.14,
        opts.chasing ? 1.04 : 1.22,
      );
      bendElbowR(ent.rig, opts.chasing ? 0.62 : 0.48);

      updateSockets(ent.sockets, ent.root);

      // Flickering ritual red wax candle flame atop the silver cloche dome!
      if (ent.extra.candleFlameGroup) {
        const flk = 0.88 + Math.sin(ent.phase * 7.4) * 0.16 + Math.cos(ent.phase * 11.3) * 0.09;
        ent.extra.candleFlameGroup.scale.set(1 / Math.sqrt(Math.max(0.5, flk)), flk, 1);
        ent.extra.candleFlameGroup.rotation.z = Math.sin(ent.phase * 5.2) * 0.14;
      }
    }

    if (opts.opacity !== undefined) {
      for (const mat of ent.meshMaterials) {
        if (mat.transparent) {
          mat.opacity = opts.opacity;
        }
      }
      if (ent.glowLight && ent.kind !== 'entity_red_proctor') {
        ent.glowLight.intensity = opts.opacity * 1.45;
      }
    }
  }

  /** Animates a spawned horror entity according to its bespoke movement / glitch state (ZERO T-pose!). */
  public animateEntity(
    ent: SpawnedEntity,
    dtSec: number,
    opts: { moving: boolean; chasing: boolean; frozen: boolean; opacity?: number },
  ): void {
    this.poseHorrorEntity(ent, dtSec, opts);
  }

  public dispose(): void {
    this.clearFloor();
    this.disposeJumpscareRig();
  }
}
