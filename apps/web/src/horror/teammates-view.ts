import * as THREE from 'three';
import type { HorrorFloor, HorrorQuickPing, HorrorTeammateSnapshot } from '@cozy/game-data';
import type { HorrorAssetManager, LoadedMonsterAsset } from './assets';

const TEAMMATE_MODEL_URLS = [
  '/horror/models/teammate-1.glb',
  '/horror/models/teammate-2.glb',
  '/horror/models/teammate-3.glb',
  '/horror/models/teammate-4.glb',
] as const;

interface BoundBone {
  bone: THREE.Bone;
  restQ: THREE.Quaternion;
  /** Parent bone world quaternion in bind pose (used to apply exact character-space axis rotations!). */
  parentBindWorldQ: THREE.Quaternion;
  parentBindWorldQInv: THREE.Quaternion;
}

interface HumanSkeletonRig {
  hips: BoundBone | null;
  torso: BoundBone | null;
  head: BoundBone | null;
  upperArmL: BoundBone | null;
  lowerArmL: BoundBone | null;
  upperArmR: BoundBone | null;
  lowerArmR: BoundBone | null;
  handR: THREE.Bone | null;
  upperLegL: BoundBone | null;
  lowerLegL: BoundBone | null;
  upperLegR: BoundBone | null;
  lowerLegR: BoundBone | null;
}

interface TeammateRig {
  sessionId: string;
  modelIndex: number;
  root: THREE.Group;
  modelHolder: THREE.Group;
  modelAsset: LoadedMonsterAsset | null;
  skel: HumanSkeletonRig | null;
  modelLoading: boolean;
  torchAnchor: THREE.Group;
  flashlightLight: THREE.SpotLight;
  flashlightTarget: THREE.Object3D;
  torchLensMat: THREE.MeshBasicMaterial;
  beamMesh: THREE.Mesh;
  nameSprite: THREE.Sprite;
  nameTex: THREE.CanvasTexture;
  downedRing: THREE.Mesh;
  lastNameText: string;
  currentPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  currentYaw: number;
  targetYaw: number;
  currentPitch: number;
  targetPitch: number;
  walkPhase: number;
  snap: HorrorTeammateSnapshot;
}

interface PingNode {
  id: string;
  sprite: THREE.Sprite;
  tex: THREE.CanvasTexture;
  expiresAtMs: number;
  baseY: number;
}

const TMP_Q1 = new THREE.Quaternion();
const TMP_Q2 = new THREE.Quaternion();
const TMP_Q3 = new THREE.Quaternion();
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);

/**
 * Applies a character-space Euler delta (rotX, rotY, rotZ in character's forward=-Z, right=+X, up=+Y space)
 * cleanly onto ANY Blender/Quaternius bone regardless of its native rest quaternion!
 */
function applyCharDelta(b: BoundBone | null, rx: number, ry: number, rz: number): void {
  if (!b) return;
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
  // Convert character-space delta into bone-local delta: qLocal = parentWorldQInv * qChar * parentWorldQ * restQ
  TMP_Q3.copy(b.parentBindWorldQInv).multiply(TMP_Q1).multiply(b.parentBindWorldQ).multiply(b.restQ);
  b.bone.quaternion.copy(TMP_Q3);
}

function captureHumanSkeleton(wrapper: THREE.Object3D): HumanSkeletonRig {
  wrapper.updateMatrixWorld(true);
  const wrapperWorldQ = new THREE.Quaternion();
  wrapper.getWorldQuaternion(wrapperWorldQ);
  const wrapperWorldQInv = wrapperWorldQ.clone().invert();

  const bind = (bone: THREE.Bone | null): BoundBone | null => {
    if (!bone || !bone.parent) return null;
    const pWorld = new THREE.Quaternion();
    bone.parent.getWorldQuaternion(pWorld);
    // Relative to character wrapper root (where character faces -Z, +X right, +Y up)
    const pRel = wrapperWorldQInv.clone().multiply(pWorld);
    return {
      bone,
      restQ: bone.quaternion.clone(),
      parentBindWorldQ: pRel,
      parentBindWorldQInv: pRel.clone().invert(),
    };
  };

  let hips: THREE.Bone | null = null;
  let torso: THREE.Bone | null = null;
  let head: THREE.Bone | null = null;
  let upperArmL: THREE.Bone | null = null;
  let lowerArmL: THREE.Bone | null = null;
  let upperArmR: THREE.Bone | null = null;
  let lowerArmR: THREE.Bone | null = null;
  let handR: THREE.Bone | null = null;
  let upperLegL: THREE.Bone | null = null;
  let lowerLegL: THREE.Bone | null = null;
  let upperLegR: THREE.Bone | null = null;
  let lowerLegR: THREE.Bone | null = null;

  wrapper.traverse((obj) => {
    if (!(obj as THREE.Bone).isBone) return;
    const b = obj as THREE.Bone;
    // Three.js GLTFLoader sanitizes Blender dots (e.g. "UpperArm.L" -> "UpperArmL"), so normalize!
    const key = b.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    switch (key) {
      case 'hips':
        hips = b;
        break;
      case 'torso':
      case 'abdomen':
      case 'spine':
        if (!torso) torso = b;
        break;
      case 'head':
        head = b;
        break;
      case 'upperarml':
        upperArmL = b;
        break;
      case 'lowerarml':
        lowerArmL = b;
        break;
      case 'upperarmr':
        upperArmR = b;
        break;
      case 'lowerarmr':
        lowerArmR = b;
        break;
      case 'handr':
        handR = b;
        break;
      case 'upperlegl':
        upperLegL = b;
        break;
      case 'lowerlegl':
        lowerLegL = b;
        break;
      case 'upperlegr':
        upperLegR = b;
        break;
      case 'lowerlegr':
        lowerLegR = b;
        break;
    }
  });

  return {
    hips: bind(hips),
    torso: bind(torso),
    head: bind(head),
    upperArmL: bind(upperArmL),
    lowerArmL: bind(lowerArmL),
    upperArmR: bind(upperArmR),
    lowerArmR: bind(lowerArmR),
    handR,
    upperLegL: bind(upperLegL),
    lowerLegL: bind(lowerLegL),
    upperLegR: bind(upperLegR),
    lowerLegR: bind(lowerLegR),
  };
}

function makeNametagCanvas(name: string, colorHex: string, downedSec: number | null): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 76;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);

  const urgent = downedSec !== null;
  const label = urgent ? `SOS · ${name} (${downedSec}s)` : name;
  ctx.font = 'bold 24px Inter, system-ui, sans-serif';
  const textW = Math.min(290, ctx.measureText(label).width);
  const boxW = Math.max(170, textW + 64);
  const boxX = (c.width - boxW) / 2;

  ctx.fillStyle = urgent ? 'rgba(127, 29, 29, 0.92)' : 'rgba(6, 11, 20, 0.82)';
  ctx.strokeStyle = urgent ? '#f87171' : colorHex;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(boxX, 14, boxW, 48, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = urgent ? '#fef2f2' : colorHex;
  ctx.beginPath();
  ctx.arc(boxX + 24, 38, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, boxX + 42, 39, 290);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePingCanvas(fromName: string, text: string, colorHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 92;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);

  ctx.fillStyle = 'rgba(4, 8, 18, 0.88)';
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(8, 8, c.width - 16, c.height - 16, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = colorHex;
  ctx.font = 'bold 18px Inter, system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(fromName.slice(0, 22), 22, 30, c.width - 44);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 20px Inter, system-ui, sans-serif';
  ctx.fillText(text.slice(0, 32), 22, 60, c.width - 44);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function hashModelIndex(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) >>> 0;
  }
  return h % TEAMMATE_MODEL_URLS.length;
}

/**
 * Renders up to 3 Co-op Teammates using REAL online CC0 3D rigged human characters
 * (`/horror/models/teammate-1..4.glb`, Quaternius 49–51 bone human rigs — ZERO procedural cylinder figures!),
 * animated in character-space with handheld flashlight + forward volumetric light cone,
 * non-shadow-casting synchronized SpotLights (keeping strictly 1 shadow caster budget!),
 * compact squad nametags, downed bleedout rings, and 3D spatial radio pings!
 */
export class HorrorTeammatesView {
  private readonly scene: THREE.Scene;
  private readonly assets: HorrorAssetManager;
  private readonly rigs = new Map<string, TeammateRig>();
  private readonly pings = new Map<string, PingNode>();
  private spectatedSessionId: string | null = null;
  private clockSec = 0;
  private disposed = false;

  constructor(scene: THREE.Scene, assets: HorrorAssetManager) {
    this.scene = scene;
    this.assets = assets;
  }

  /** Preload the 4 real rigged human character GLBs so Co-op teammates appear instantaneously! */
  public async preloadModels(): Promise<void> {
    await Promise.all(TEAMMATE_MODEL_URLS.map((url) => this.assets.loadMonster(url, 1.72)));
  }

  public setSpectatedSessionId(sessionId: string | null): void {
    this.spectatedSessionId = sessionId;
  }

  public sync(teammates: readonly HorrorTeammateSnapshot[], activePings: readonly HorrorQuickPing[]): void {
    const aliveIds = new Set(teammates.map((t) => t.sessionId));
    for (const [sid, rig] of Array.from(this.rigs.entries())) {
      if (!aliveIds.has(sid)) {
        this.disposeRig(rig);
        this.rigs.delete(sid);
      }
    }

    for (let idx = 0; idx < teammates.length; idx++) {
      const mate = teammates[idx]!;
      let rig = this.rigs.get(mate.sessionId);
      if (!rig) {
        rig = this.createRig(mate, idx);
        this.rigs.set(mate.sessionId, rig);
        void this.attachRealHumanModel(rig);
      } else {
        rig.snap = mate;
        rig.targetPos.set(mate.x, mate.y, mate.z);
        rig.targetYaw = mate.yaw;
        rig.targetPitch = mate.pitch;
      }
    }

    // Sync 3D spatial radio pings
    const pingIds = new Set(activePings.map((p) => p.id));
    for (const [id, node] of Array.from(this.pings.entries())) {
      if (!pingIds.has(id)) {
        this.scene.remove(node.sprite);
        node.sprite.material.dispose();
        node.tex.dispose();
        this.pings.delete(id);
      }
    }
    for (const ping of activePings) {
      if (this.pings.has(ping.id)) continue;
      const tex = makePingCanvas(ping.fromName, ping.text, ping.colorHex);
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(ping.x, ping.y + 0.56, ping.z);
      sprite.scale.set(0.84, 0.2, 1);
      sprite.renderOrder = 950;
      this.scene.add(sprite);
      this.pings.set(ping.id, {
        id: ping.id,
        sprite,
        tex,
        expiresAtMs: ping.expiresAtMs,
        baseY: ping.y + 0.56,
      });
    }
  }

  private async attachRealHumanModel(rig: TeammateRig): Promise<void> {
    if (rig.modelLoading || rig.modelAsset) return;
    rig.modelLoading = true;
    const url = TEAMMATE_MODEL_URLS[rig.modelIndex % TEAMMATE_MODEL_URLS.length]!;
    const asset = await this.assets.loadMonster(url, 1.72);
    rig.modelLoading = false;
    if (!asset || this.disposed || !this.rigs.has(rig.sessionId)) return;

    // Grounded horror material grade (keeps crisp human skin/hair/clothes readable under flashlights)
    asset.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = false; // Stay at 1 shadow caster for locked 60 FPS!
      mesh.receiveShadow = true;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std && 'roughness' in std) {
          std.color.multiplyScalar(0.88);
          std.roughness = Math.max(0.55, std.roughness ?? 0.72);
          std.needsUpdate = true;
        }
      }
    });

    // Quaternius models face +Z -> rotate PI so character faces Three.js -Z forward!
    asset.scene.rotation.y = Math.PI;
    rig.modelHolder.add(asset.scene);
    rig.modelAsset = asset;
    rig.skel = captureHumanSkeleton(rig.modelHolder);

    // Immediately pose arms down from bind T-pose!
    this.poseHumanRig(rig, 0, false, false, false);
  }

  public getTeammatePose(
    sessionId: string,
  ): { floor: HorrorFloor; x: number; y: number; z: number; yaw: number; pitch: number } | null {
    const rig = this.rigs.get(sessionId);
    if (!rig) return null;
    return {
      floor: rig.snap.floor,
      x: rig.currentPos.x,
      y: rig.currentPos.y,
      z: rig.currentPos.z,
      yaw: rig.currentYaw,
      pitch: rig.currentPitch,
    };
  }

  public update(dtSec: number): void {
    this.clockSec += dtSec;
    const now = Date.now();

    for (const rig of this.rigs.values()) {
      const m = rig.snap;
      const hidden = m.playerState === 'CAPTURED' || m.playerState === 'ESCAPED' || Boolean(m.hidingSpotId);

      rig.root.visible = !hidden;
      const torchActive = !hidden && m.hasFlashlight && m.flashlightOn && m.playerState !== 'DOWNED';
      rig.flashlightLight.visible = torchActive;
      rig.beamMesh.visible = torchActive;
      rig.torchAnchor.visible = !hidden && m.hasFlashlight && m.playerState !== 'DOWNED';
      rig.torchLensMat.color.setHex(torchActive ? 0xf8fafc : 0x1e293b);
      if (hidden) continue;

      const alpha = Math.min(1, dtSec * 12);
      const prevX = rig.currentPos.x;
      const prevZ = rig.currentPos.z;
      if (Math.abs(rig.targetPos.y - rig.currentPos.y) > 2.2) {
        rig.currentPos.copy(rig.targetPos);
      } else {
        rig.currentPos.lerp(rig.targetPos, alpha);
      }
      let dyaw = rig.targetYaw - rig.currentYaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      rig.currentYaw += dyaw * Math.min(1, dtSec * 12);
      rig.currentPitch += (rig.targetPitch - rig.currentPitch) * Math.min(1, dtSec * 12);

      rig.root.position.copy(rig.currentPos);
      rig.root.rotation.y = rig.currentYaw;

      const speed = Math.hypot(rig.currentPos.x - prevX, rig.currentPos.z - prevZ) / Math.max(0.001, dtSec);
      const isDowned = m.playerState === 'DOWNED';
      if (speed > 0.15 && !isDowned) {
        rig.walkPhase += dtSec * (m.sprinting ? 11.2 : 6.6);
      }

      this.poseHumanRig(rig, speed, m.crouching, m.sprinting, isDowned);

      // Position handheld torch right in front of the raised right hand pointing straight along -Z + pitch!
      rig.torchAnchor.position.set(0.24, m.crouching ? 0.94 : 1.24, -0.34);
      rig.torchAnchor.rotation.set(rig.currentPitch, 0, 0);

      if (isDowned) {
        rig.downedRing.visible = true;
        const pulse = 1 + Math.sin(this.clockSec * 6.5) * 0.16;
        rig.downedRing.scale.set(pulse, pulse, 1);
      } else {
        rig.downedRing.visible = false;
      }

      // Sync non-shadow-casting teammate flashlight SpotLight along forward aim vector
      if (rig.flashlightLight.visible) {
        const fx = -Math.cos(rig.currentPitch) * Math.sin(rig.currentYaw);
        const fy = Math.sin(rig.currentPitch);
        const fz = -Math.cos(rig.currentPitch) * Math.cos(rig.currentYaw);
        const rightX = Math.cos(rig.currentYaw) * 0.24;
        const rightZ = -Math.sin(rig.currentYaw) * 0.24;
        const handY = rig.currentPos.y + (m.crouching ? 0.94 : 1.24);
        rig.flashlightLight.position.set(
          rig.currentPos.x + rightX + fx * 0.36,
          handY,
          rig.currentPos.z + rightZ + fz * 0.36,
        );
        rig.flashlightTarget.position.set(
          rig.currentPos.x + rightX + fx * 11,
          handY + fy * 11,
          rig.currentPos.z + rightZ + fz * 11,
        );
        rig.flashlightLight.intensity = 10.5;
      } else {
        rig.flashlightLight.intensity = 0;
      }

      rig.nameSprite.visible = m.sessionId !== this.spectatedSessionId;
      const downedSec = isDowned ? Math.ceil(m.downedRemainingMs / 1000) : null;
      const tagKey = `${m.displayName}|${downedSec ?? 'ok'}`;
      if (tagKey !== rig.lastNameText) {
        rig.lastNameText = tagKey;
        const oldTex = rig.nameTex;
        rig.nameTex = makeNametagCanvas(m.displayName, m.colorHex, downedSec);
        rig.nameSprite.material.map = rig.nameTex;
        rig.nameSprite.material.depthTest = !isDowned;
        rig.nameSprite.material.needsUpdate = true;
        oldTex.dispose();
      }
      rig.nameSprite.position.y = isDowned ? 0.96 : m.crouching ? 1.54 : 1.96;
    }

    for (const node of this.pings.values()) {
      const rem = Math.max(0, node.expiresAtMs - now);
      node.sprite.position.y = node.baseY + Math.sin(this.clockSec * 4.5) * 0.05;
      node.sprite.material.opacity = rem < 1200 ? rem / 1200 : 1;
    }
  }

  private poseHumanRig(
    rig: TeammateRig,
    speed: number,
    crouching: boolean,
    sprinting: boolean,
    isDowned: boolean,
  ): void {
    const s = rig.skel;
    if (!s) return;
    const moving = speed > 0.15;
    const swing = moving ? Math.sin(rig.walkPhase) * (sprinting ? 0.56 : 0.34) : 0;

    if (isDowned) {
      // Realistic fallen/crawling pose on the floor
      rig.modelHolder.position.y = 0.08;
      rig.modelHolder.rotation.x = -0.95;
      applyCharDelta(s.hips, 0, 0, 0);
      applyCharDelta(s.torso, -0.18, 0, 0);
      applyCharDelta(s.head, 0.52, Math.sin(this.clockSec * 2.2) * 0.15, 0);
      applyCharDelta(s.upperArmL, 0.95, 0, 1.05);
      applyCharDelta(s.lowerArmL, 0.35, 0, 0);
      applyCharDelta(s.upperArmR, 0.95, 0, -1.05);
      applyCharDelta(s.lowerArmR, 0.35, 0, 0);
      applyCharDelta(s.upperLegL, 0.25, 0, 0);
      applyCharDelta(s.lowerLegL, -0.45, 0, 0);
      applyCharDelta(s.upperLegR, -0.18, 0, 0);
      applyCharDelta(s.lowerLegR, -0.35, 0, 0);
      return;
    }

    rig.modelHolder.rotation.x = 0;
    const targetY = crouching ? -0.22 : 0;
    rig.modelHolder.position.y += (targetY - rig.modelHolder.position.y) * 0.25;

    // Slight natural breathing & crouch lean forward (character forward is -Z -> negative X tilts forward!)
    const breathe = Math.sin(this.clockSec * 2.2 + rig.modelIndex) * 0.025;
    applyCharDelta(s.hips, crouching ? -0.15 : 0, 0, 0);
    applyCharDelta(s.torso, (crouching ? -0.22 : -0.04) + breathe, 0, 0);
    applyCharDelta(s.head, Math.max(-0.5, Math.min(0.5, rig.currentPitch)), 0, 0);

    // Left arm along -X: +Z rotation lowers it smoothly down to the left hip
    applyCharDelta(s.upperArmL, -swing * 0.55, 0, 1.32);
    applyCharDelta(s.lowerArmL, 0.24, 0, 0);

    if (rig.snap.hasFlashlight) {
      // Right arm along +X: lower slightly (-Z) then rotate forward (+Y) aiming the handheld flashlight along -Z!
      applyCharDelta(s.upperArmR, rig.currentPitch * 0.5 + swing * 0.05, 1.32, -0.45);
      applyCharDelta(s.lowerArmR, 0.16, 0.22, 0);
    } else {
      applyCharDelta(s.upperArmR, swing * 0.55, 0, -1.32);
      applyCharDelta(s.lowerArmR, 0.24, 0, 0);
    }

    // Natural leg walk/sprint stride & crouch knee bend
    const legBend = crouching ? 0.42 : 0;
    applyCharDelta(s.upperLegL, swing + legBend, 0, 0);
    applyCharDelta(s.lowerLegL, -Math.max(0, swing * 0.85) - legBend * 1.4, 0, 0);
    applyCharDelta(s.upperLegR, -swing + legBend, 0, 0);
    applyCharDelta(s.lowerLegR, -Math.max(0, -swing * 0.85) - legBend * 1.4, 0, 0);
  }

  private createRig(mate: HorrorTeammateSnapshot, slotIdx: number): TeammateRig {
    const root = new THREE.Group();
    root.name = `horror_teammate_${mate.sessionId}`;

    const modelHolder = new THREE.Group();
    root.add(modelHolder);

    // Compact handheld smartphone with rear LED flashlight aligned with raised right hand
    const torchAnchor = new THREE.Group();
    torchAnchor.position.set(0.24, 1.24, -0.34);

    const torchMetalMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.78,
      roughness: 0.26,
    });
    const torchLensMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

    const torchBody = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.146, 0.011), torchMetalMat);
    torchAnchor.add(torchBody);

    const phoneGlowMat = new THREE.MeshBasicMaterial({ color: 0x1e3a5f });
    const phoneScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.062, 0.132), phoneGlowMat);
    phoneScreen.position.set(0, 0, 0.0062);
    torchAnchor.add(phoneScreen);

    const torchLens = new THREE.Mesh(new THREE.CircleGeometry(0.011, 10), torchLensMat);
    torchLens.position.set(-0.014, 0.048, -0.0065);
    torchLens.rotation.y = Math.PI;
    torchAnchor.add(torchLens);

    // Subtle cinematic volumetric beam cone extending straight along -Z!
    const beamGeo = new THREE.ConeGeometry(0.46, 2.75, 14, 1, true);
    beamGeo.translate(0, -1.375, 0);
    beamGeo.rotateX(-Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xbfdbfe,
      transparent: true,
      opacity: 0.048,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.position.set(0, 0, -0.1);
    torchAnchor.add(beamMesh);
    root.add(torchAnchor);

    // Subtle colored squad beacon ring on floor when DOWNED
    const downedRing = new THREE.Mesh(
      new THREE.RingGeometry(0.38, 0.52, 24),
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      }),
    );
    downedRing.rotation.x = -Math.PI / 2;
    downedRing.position.y = 0.04;
    downedRing.visible = false;
    root.add(downedRing);

    // Floating compact squad nametag
    const nameTex = makeNametagCanvas(mate.displayName, mate.colorHex, null);
    const nameMat = new THREE.SpriteMaterial({ map: nameTex, transparent: true, depthTest: true });
    const nameSprite = new THREE.Sprite(nameMat);
    nameSprite.position.set(0, 1.96, 0);
    nameSprite.scale.set(0.74, 0.15, 1);
    nameSprite.renderOrder = 900;
    root.add(nameSprite);

    // Synchronized teammate flashlight SpotLight (castShadow = FALSE to keep strictly 1 shadow caster!)
    const flashlightLight = new THREE.SpotLight(0xdcebff, 10.5, 13.5, Math.PI / 5.4, 0.62, 1.5);
    flashlightLight.castShadow = false;
    const flashlightTarget = new THREE.Object3D();
    flashlightLight.target = flashlightTarget;
    this.scene.add(flashlightLight);
    this.scene.add(flashlightTarget);

    root.position.set(mate.x, mate.y, mate.z);
    root.rotation.y = mate.yaw;
    this.scene.add(root);

    const modelIndex = (slotIdx + hashModelIndex(mate.userId || mate.sessionId)) % TEAMMATE_MODEL_URLS.length;

    return {
      sessionId: mate.sessionId,
      modelIndex,
      root,
      modelHolder,
      modelAsset: null,
      skel: null,
      modelLoading: false,
      torchAnchor,
      flashlightLight,
      flashlightTarget,
      torchLensMat,
      beamMesh,
      nameSprite,
      nameTex,
      downedRing,
      lastNameText: `${mate.displayName}|ok`,
      currentPos: new THREE.Vector3(mate.x, mate.y, mate.z),
      targetPos: new THREE.Vector3(mate.x, mate.y, mate.z),
      currentYaw: mate.yaw,
      targetYaw: mate.yaw,
      currentPitch: mate.pitch,
      targetPitch: mate.pitch,
      walkPhase: 0,
      snap: mate,
    };
  }

  private disposeRig(rig: TeammateRig): void {
    this.scene.remove(rig.root);
    this.scene.remove(rig.flashlightLight);
    this.scene.remove(rig.flashlightTarget);
    rig.nameTex.dispose();
    rig.nameSprite.material.dispose();
    rig.torchAnchor.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) mat?.dispose();
      }
    });
    rig.downedRing.geometry.dispose();
    (rig.downedRing.material as THREE.Material).dispose();
  }

  public dispose(): void {
    this.disposed = true;
    for (const rig of this.rigs.values()) this.disposeRig(rig);
    this.rigs.clear();
    for (const node of this.pings.values()) {
      this.scene.remove(node.sprite);
      node.sprite.material.dispose();
      node.tex.dispose();
    }
    this.pings.clear();
  }
}
