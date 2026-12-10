import * as THREE from 'three';
import { HORROR_FLOOR_ELEVATION, type HorrorCompleteSummary, type HorrorSealChoice } from '@cozy/game-data';
import type { HorrorAssetManager, LoadedMonsterAsset } from './assets';
import type { HorrorAudioEngine } from './audio';

export type HorrorSealingStage =
  | 'IDLE'
  | 'GRAB_INTRO'
  | 'MEMORY_VIDEO'
  | 'MORAL_CHOICE'
  | 'RESOLVE_SEAL'
  | 'RESOLVE_RELEASE'
  | 'SECRET_EPILOGUE';

export interface SealingCinemaUiState {
  stage: HorrorSealingStage;
  choice: HorrorSealChoice | null;
  summary: HorrorCompleteSummary | null;
}

export interface SealingCinematicUpdateResult {
  active: boolean;
  cinemaBars: boolean;
  whiteFade: number;
  blackout: number;
  redSurge: number;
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

const FY2 = HORROR_FLOOR_ELEVATION[2];
// Exact WC 2 Mirror center (`mirror_f2_wc2`: X=1.98, Y=3.4+1.45=4.85, Z=7.20, facing +Z into WC 2 [Z=7.16..9.04])
const MIRROR_X = 1.98;
const MIRROR_Y = FY2 + 1.45;
const MIRROR_Z = 7.21;

const CAM_HOLD_POS = new THREE.Vector3(2.04, FY2 + 1.48, 8.76);
const CAM_GRAB_POS = new THREE.Vector3(2.03, FY2 + 1.46, 8.58);
const CAM_LOOK_MIRROR = new THREE.Vector3(1.98, FY2 + 1.44, 7.24);

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** C² quintic smootherstep — zero acceleration jump at both start and end (true film-grade easing). */
function smootherstep(t: number): number {
  const c = clamp01(t);
  return c * c * c * (c * (c * 6 - 15) + 10);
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
    const n = obj.name.toLowerCase();
    if (n === 'hips') bones.hips = obj as THREE.Bone;
    else if (n === 'spine') bones.spine = obj as THREE.Bone;
    else if (n === 'head') bones.head = obj as THREE.Bone;
    else if (n === 'arm_l') bones.armL = obj as THREE.Bone;
    else if (n === 'arm_r') bones.armR = obj as THREE.Bone;
    else if (n === 'leg_l') bones.legL = obj as THREE.Bone;
    else if (n === 'leg_r') bones.legR = obj as THREE.Bone;
  });
  return bones;
}

function createSoftGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,235,205,0.75)');
  grad.addColorStop(0.75, 'rgba(255,180,140,0.22)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createTalismanHalfTexture(isRightHalf: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;

  // Aged saffron-gold sacred talisman paper
  const bg = ctx.createLinearGradient(0, 0, 0, 384);
  bg.addColorStop(0, '#f5c242');
  bg.addColorStop(0.5, '#e6a520');
  bg.addColorStop(1, '#c98212');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 128, 384);

  // Subtle fiber lines
  ctx.strokeStyle = 'rgba(120, 53, 15, 0.16)';
  ctx.lineWidth = 1;
  for (let y = 12; y < 384; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y + ((y % 32) - 16) * 0.25);
    ctx.stroke();
  }

  // Vermilion-red seal border (outer vertical edge + top/bottom)
  ctx.strokeStyle = '#9e1b1b';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(isRightHalf ? 0 : 12, 14);
  ctx.lineTo(isRightHalf ? 116 : 128, 14);
  ctx.moveTo(isRightHalf ? 0 : 12, 370);
  ctx.lineTo(isRightHalf ? 116 : 128, 370);
  const outerX = isRightHalf ? 116 : 12;
  ctx.moveTo(outerX, 14);
  ctx.lineTo(outerX, 370);
  ctx.stroke();

  // Traditional red calligraphy brushwork sigils (ornate vertical talisman rune, split cleanly across center seam)
  ctx.strokeStyle = '#991b1b';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const seamX = isRightHalf ? 2 : 126;
  const dir = isRightHalf ? 1 : -1;

  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(seamX, 42);
  ctx.lineTo(seamX + dir * 48, 66);
  ctx.lineTo(seamX + dir * 18, 84);
  ctx.lineTo(seamX + dir * 68, 98);
  ctx.stroke();

  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(seamX + dir * 4, 40);
  ctx.lineTo(seamX + dir * 4, 338);
  ctx.stroke();

  ctx.lineWidth = 5;
  const zigY = [118, 152, 186, 224, 260, 296];
  for (let i = 0; i < zigY.length; i++) {
    const y = zigY[i]!;
    const reach = i % 2 === 0 ? 74 : 52;
    ctx.beginPath();
    ctx.moveTo(seamX + dir * 6, y);
    ctx.bezierCurveTo(
      seamX + dir * (reach * 0.45),
      y - 16,
      seamX + dir * reach,
      y + 6,
      seamX + dir * (reach * 0.3),
      y + 18,
    );
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(185, 28, 28, 0.88)';
  ctx.lineWidth = 4.5;
  ctx.strokeRect(isRightHalf ? 0 : 76, 304, 52, 46);
  ctx.beginPath();
  ctx.arc(
    seamX,
    196,
    38,
    isRightHalf ? -Math.PI / 2 : Math.PI / 2,
    isRightHalf ? Math.PI / 2 : Math.PI * 1.5,
  );
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSealRingTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(251, 191, 36, 0.95)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(128, 128, 114, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(245, 158, 11, 0.8)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(128, 128, 92, 0, Math.PI * 2);
  ctx.stroke();

  // Radial mystic ticks
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 92, 128 + Math.sin(a) * 92);
    ctx.lineTo(128 + Math.cos(a) * 114, 128 + Math.sin(a) * 114);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const PARTICLE_COUNT = 64;

/**
 * Movie-grade 3D WC 2 Sealing Climax Controller:
 * - GRAB_INTRO: Smooth quintic push-in toward WC 2 cracked mirror -> player raises 3D golden talisman ->
 *   3D Vietnamese Ghost emerges silently out of the mirror & physically grips the player's wrist (túm tay)
 *   with tender non-verbal weeping (`ghost_sob.ogg`, ZERO ghost subtitles) -> soft light bloom into Memory Video.
 * - MEMORY_VIDEO: Holds slow-motion 3D backdrop while fullscreen `<video>` plays her tragic story with Bác Ba.
 * - MORAL_CHOICE: Returns smoothly to live 3D WC 2 hand-grab while player chooses:
 *     [1] Tiếp tục phong ấn (Tin Bác Ba) -> RESOLVE_SEAL (golden rings + crimson ember burst + `ghost_wail.ogg`)
 *     [2] Thả linh hồn ra (Tin Con Ma)  -> RESOLVE_RELEASE (talisman tears cleanly in half, warm moonlight bow + rising motes + `ghost_peace.ogg`)
 * - SECRET_EPILOGUE: Hands off cleanly to animated Part 2 Bác Ba villain reveal before EscapeSummaryModal!
 */
export class HorrorSealingCinematic {
  private readonly scene: THREE.Scene;
  private readonly assets: HorrorAssetManager;
  private readonly rootGroup = new THREE.Group();
  private readonly ghostRoot = new THREE.Group();
  private readonly handGroup = new THREE.Group();
  private readonly talismanGroup = new THREE.Group();
  private readonly talismanLeft: THREE.Mesh;
  private readonly talismanRight: THREE.Mesh;
  private readonly sealRings: THREE.Mesh[] = [];
  private readonly particles: THREE.Points;
  private readonly particlePos: Float32Array;
  private readonly particleVel: Float32Array;
  private readonly particleMat: THREE.PointsMaterial;
  // Single permanent scene-root rim PointLight (intensity 0 when idle -> ZERO shader recompiles!)
  private readonly rimLight = new THREE.PointLight(0xfbbf24, 0, 6.4, 1.5);

  private readonly glowTex: THREE.CanvasTexture;
  private readonly talismanLeftTex: THREE.CanvasTexture;
  private readonly talismanRightTex: THREE.CanvasTexture;
  private readonly ringTex: THREE.CanvasTexture;

  private ghostAsset: LoadedMonsterAsset | null = null;
  private ghostBones: DemonRigBones | null = null;
  private ghostEyeCoreMats: THREE.MeshBasicMaterial[] = [];
  private ghostEyeHaloSprites: THREE.Sprite[] = [];
  private ghostMaterials: THREE.MeshStandardMaterial[] = [];

  private loaded = false;
  private disposed = false;
  private stage: HorrorSealingStage = 'IDLE';
  private stageTimeSec = 0;
  private chosenOption: HorrorSealChoice | null = null;
  private pendingSummary: HorrorCompleteSummary | null = null;

  private entryCamPos = new THREE.Vector3();
  private entryLookPos = new THREE.Vector3();
  private entryFov = 68;
  private playedIntroSealSfx = false;
  private playedGrabSobSfx = false;
  private playedResolveSfx = false;
  private nextChoiceSobAtSec = 6.5;

  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpLook = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  private readonly onUiStateChange: (state: SealingCinemaUiState) => void;

  constructor(
    scene: THREE.Scene,
    assets: HorrorAssetManager,
    onUiStateChange: (state: SealingCinemaUiState) => void,
  ) {
    this.scene = scene;
    this.assets = assets;
    this.onUiStateChange = onUiStateChange;

    this.glowTex = createSoftGlowTexture();
    this.talismanLeftTex = createTalismanHalfTexture(false);
    this.talismanRightTex = createTalismanHalfTexture(true);
    this.ringTex = createSealRingTexture();

    this.rootGroup.name = 'horror_wc2_sealing_cinematic';
    this.rootGroup.visible = false;
    this.scene.add(this.rootGroup);

    this.rimLight.castShadow = false;
    this.rimLight.position.set(MIRROR_X, MIRROR_Y + 0.08, MIRROR_Z + 0.56);
    this.scene.add(this.rimLight);

    // 1. Ghost root positioned right at WC 2 mirror
    this.ghostRoot.position.set(MIRROR_X, FY2, MIRROR_Z - 0.08);
    this.rootGroup.add(this.ghostRoot);

    // 2. Stylized First-Person Right Arm + Wrist + Hand holding the 2-half Sacred Talisman (angled naturally from bottom-right!)
    const sleeveMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.85,
      metalness: 0.05,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xd9ad8b,
      roughness: 0.68,
      metalness: 0.02,
      emissive: new THREE.Color(0x2d1c12),
      emissiveIntensity: 0.14,
    });
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.044, 0.42, 14), sleeveMat);
    forearm.rotation.set(Math.PI / 2 + 0.34, 0, -0.26);
    forearm.position.set(0.075, -0.105, 0.23);
    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.031, 0.095, 14), skinMat);
    wrist.rotation.set(Math.PI / 2 + 0.22, 0, -0.18);
    wrist.position.set(0.02, -0.032, 0.068);
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.076, 0.028), skinMat);
    palm.position.set(-0.004, 0.002, 0.008);
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.036, 4, 8), skinMat);
    thumb.position.set(-0.038, 0.018, -0.006);
    thumb.rotation.z = 0.52;
    this.handGroup.add(forearm, wrist, palm, thumb);

    // Two-half golden talisman (seamlessly fused until torn cleanly apart on 'release'!)
    const halfGeo = new THREE.PlaneGeometry(0.052, 0.26);
    const leftMat = new THREE.MeshStandardMaterial({
      map: this.talismanLeftTex,
      emissiveMap: this.talismanLeftTex,
      emissive: new THREE.Color(0xfbbf24),
      emissiveIntensity: 0.65,
      roughness: 0.55,
      side: THREE.DoubleSide,
      transparent: true,
    });
    const rightMat = new THREE.MeshStandardMaterial({
      map: this.talismanRightTex,
      emissiveMap: this.talismanRightTex,
      emissive: new THREE.Color(0xfbbf24),
      emissiveIntensity: 0.65,
      roughness: 0.55,
      side: THREE.DoubleSide,
      transparent: true,
    });
    this.talismanLeft = new THREE.Mesh(halfGeo, leftMat);
    this.talismanLeft.position.set(-0.028, 0.02, -0.018);
    this.talismanRight = new THREE.Mesh(halfGeo, rightMat);
    this.talismanRight.position.set(0.028, 0.02, -0.018);
    this.talismanGroup.add(this.talismanLeft, this.talismanRight);
    this.handGroup.add(this.talismanGroup);
    this.rootGroup.add(this.handGroup);

    // 3. Three concentric golden sealing rings anchored on the WC 2 mirror glass
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.ringTex,
        color: i === 1 ? 0xffe49c : 0xfbbf24,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.54 + i * 0.28, 0.54 + i * 0.28), mat);
      mesh.position.set(MIRROR_X, MIRROR_Y, MIRROR_Z + 0.02 + i * 0.015);
      this.sealRings.push(mesh);
      this.rootGroup.add(mesh);
    }

    // 4. Spirit / Sealing 64-particle cloud (crimson-gold embers on Seal, moonlight ascending motes on Release)
    this.particlePos = new Float32Array(PARTICLE_COUNT * 3);
    this.particleVel = new Float32Array(PARTICLE_COUNT * 3);
    this.resetParticles();
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(this.particlePos, 3));
    this.particleMat = new THREE.PointsMaterial({
      map: this.glowTex,
      color: 0xfff3cc,
      size: 0.085,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.particles = new THREE.Points(pGeo, this.particleMat);
    this.particles.frustumCulled = false;
    this.rootGroup.add(this.particles);
  }

  public async preload(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    const asset = await this.assets.loadMonster('/horror/models/red-eyed-demon.glb', 1.76);
    if (!asset || this.disposed) return;

    this.ghostMaterials = [];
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
          std.color.setHex(0xdbe2f0);
          std.roughness = 0.78;
          std.transparent = true;
          std.opacity = 1;
          if (std.map) {
            std.emissiveMap = std.map;
          }
          std.emissive = new THREE.Color(0x6b7c9c);
          std.emissiveIntensity = 0.36;
          std.needsUpdate = true;
          this.ghostMaterials.push(std);
        }
      }
    });

    // Keep native +Z orientation so the ghost emerges cleanly out of WC 2 mirror facing South (+Z) into camera!
    asset.scene.rotation.y = 0;
    this.ghostRoot.add(asset.scene);
    this.ghostAsset = asset;
    this.ghostBones = findDemonBones(asset.scene);

    if (this.ghostBones.head) {
      const coreGeo = new THREE.SphereGeometry(0.0075, 10, 8);
      for (const sx of [-0.025, 0.025]) {
        const coreMat = new THREE.MeshBasicMaterial({ color: 0xff4b5c, transparent: true, opacity: 0.9 });
        const core = new THREE.Mesh(coreGeo, coreMat);
        core.position.set(sx, 0.136, 0.119);
        this.ghostBones.head.add(core);
        this.ghostEyeCoreMats.push(coreMat);

        const halo = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this.glowTex,
            color: 0xff3b52,
            transparent: true,
            opacity: 0.72,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        halo.position.set(sx, 0.136, 0.132);
        halo.scale.set(0.068, 0.056, 1);
        this.ghostBones.head.add(halo);
        this.ghostEyeHaloSprites.push(halo);
      }
    }
  }

  public setWarmupVisible(visible: boolean): void {
    this.rootGroup.visible = visible;
    if (visible) {
      this.ghostRoot.visible = true;
      this.handGroup.visible = true;
    }
  }

  public getStage(): HorrorSealingStage {
    return this.stage;
  }

  public isActive(): boolean {
    return this.stage !== 'IDLE';
  }

  public getPendingSummary(): HorrorCompleteSummary | null {
    return this.pendingSummary;
  }

  public startClimax(camera: THREE.PerspectiveCamera): void {
    this.entryCamPos.copy(camera.position);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    this.entryLookPos.copy(camera.position).addScaledVector(fwd, 1.6);
    this.entryFov = camera.fov;

    this.chosenOption = null;
    this.pendingSummary = null;
    this.playedIntroSealSfx = false;
    this.playedGrabSobSfx = false;
    this.playedResolveSfx = false;
    this.nextChoiceSobAtSec = 5.5;
    this.resetTalismanHalves();
    this.resetParticles();
    this.rootGroup.visible = true;
    this.ghostRoot.visible = true;
    this.handGroup.visible = true;
    this.setStage('GRAB_INTRO');
  }

  public onMemoryVideoEnded(): void {
    if (this.stage !== 'MEMORY_VIDEO') return;
    this.nextChoiceSobAtSec = 1.2;
    this.setStage('MORAL_CHOICE');
  }

  public startResolution(choice: HorrorSealChoice, summary: HorrorCompleteSummary): void {
    this.chosenOption = choice;
    this.pendingSummary = summary;
    this.playedResolveSfx = false;
    this.resetParticles();
    this.rootGroup.visible = true;
    this.setStage(choice === 'release' ? 'RESOLVE_RELEASE' : 'RESOLVE_SEAL');
  }

  public finishSecretEpilogue(): HorrorCompleteSummary | null {
    const out = this.pendingSummary;
    this.resetToIdle();
    return out;
  }

  public resetToIdle(): void {
    this.stage = 'IDLE';
    this.stageTimeSec = 0;
    this.chosenOption = null;
    this.pendingSummary = null;
    this.rootGroup.visible = false;
    this.rimLight.intensity = 0;
    this.emitUiState();
  }

  /** Debug preview helper to jump cleanly into any sealing cutscene phase for live inspection. */
  public jumpToPreviewStage(
    targetStage: HorrorSealingStage,
    camera: THREE.PerspectiveCamera,
    summary?: HorrorCompleteSummary,
  ): void {
    if (this.stage === 'IDLE') {
      this.entryCamPos.copy(CAM_HOLD_POS);
      this.entryLookPos.copy(CAM_LOOK_MIRROR);
      this.entryFov = camera.fov;
    }
    this.rootGroup.visible = targetStage !== 'IDLE';
    this.ghostRoot.visible = targetStage !== 'IDLE';
    this.handGroup.visible = targetStage !== 'IDLE' && targetStage !== 'SECRET_EPILOGUE';
    this.resetTalismanHalves();
    this.resetParticles();
    if (summary) this.pendingSummary = summary;
    if (targetStage === 'RESOLVE_RELEASE') this.chosenOption = 'release';
    else if (targetStage === 'RESOLVE_SEAL') this.chosenOption = 'seal';
    else if (targetStage === 'SECRET_EPILOGUE') {
      this.chosenOption =
        (summary?.ending ?? this.pendingSummary?.ending) === 'demon_sealed' ? 'seal' : 'release';
    }
    this.playedIntroSealSfx = true;
    this.playedGrabSobSfx = true;
    this.playedResolveSfx = false;
    this.setStage(targetStage);
    if (targetStage === 'GRAB_INTRO') {
      this.stageTimeSec = 2.15; // Mid hand-grab moment!
    } else if (targetStage === 'RESOLVE_RELEASE' || targetStage === 'RESOLVE_SEAL') {
      this.stageTimeSec = 1.45;
    }
  }

  private setStage(next: HorrorSealingStage): void {
    this.stage = next;
    this.stageTimeSec = 0;
    this.emitUiState();
  }

  private emitUiState(): void {
    this.onUiStateChange({
      stage: this.stage,
      choice: this.chosenOption,
      summary: this.pendingSummary,
    });
  }

  private resetTalismanHalves(): void {
    this.talismanLeft.position.set(-0.028, 0.02, -0.018);
    this.talismanLeft.rotation.set(0, 0, 0);
    (this.talismanLeft.material as THREE.MeshStandardMaterial).opacity = 1;
    this.talismanRight.position.set(0.028, 0.02, -0.018);
    this.talismanRight.rotation.set(0, 0, 0);
    (this.talismanRight.material as THREE.MeshStandardMaterial).opacity = 1;
  }

  private resetParticles(): void {
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3;
      const angle = (i / PARTICLE_COUNT) * Math.PI * 2 + (i % 7) * 0.43;
      const rad = 0.08 + ((i * 0.17) % 0.42);
      this.particlePos[i3] = MIRROR_X + Math.cos(angle) * rad;
      this.particlePos[i3 + 1] = FY2 + 0.65 + ((i * 0.23) % 1.25);
      this.particlePos[i3 + 2] = MIRROR_Z + 0.16 + ((i * 0.11) % 0.48);
      this.particleVel[i3] = Math.cos(angle) * (0.14 + (i % 5) * 0.04);
      this.particleVel[i3 + 1] = 0.26 + (i % 6) * 0.07;
      this.particleVel[i3 + 2] = 0.12 + (i % 4) * 0.05;
    }
  }

  private setGhostVisualState(opts: {
    opacity: number;
    eyeHex: number;
    eyeIntensity: number;
    emissiveHex: number;
    emissiveIntensity: number;
  }): void {
    for (const mat of this.ghostMaterials) {
      mat.opacity = clamp01(opts.opacity);
      mat.emissive.setHex(opts.emissiveHex);
      mat.emissiveIntensity = opts.emissiveIntensity;
    }
    for (const cm of this.ghostEyeCoreMats) {
      cm.color.setHex(opts.eyeHex);
      cm.opacity = clamp01(opts.eyeIntensity * opts.opacity);
    }
    for (const sp of this.ghostEyeHaloSprites) {
      sp.material.color.setHex(opts.eyeHex);
      sp.material.opacity = clamp01(opts.eyeIntensity * 0.85 * opts.opacity);
    }
  }

  private poseGhost(opts: { reach: number; tremble: number; bow: number; recoil: number; t: number }): void {
    const b = this.ghostBones;
    if (!b) return;
    const { reach, tremble, bow, recoil, t } = opts;
    const sh = Math.sin(t * 14.0) * tremble;
    const sway = Math.sin(t * 2.1) * 0.045;

    if (b.hips) {
      b.hips.rotation.set(0.02 + bow * 0.08 - recoil * 0.12, sway * 0.6, 0);
    }
    if (b.spine) {
      b.spine.rotation.set(0.06 + reach * 0.12 + bow * 0.14 - recoil * 0.24, sway, sh * 0.4);
    }
    if (b.head) {
      // Sorrowful, pleading eye contact -> or gentle serene Vietnamese nod on release (never clips hair!)
      b.head.rotation.set(
        -0.08 + bow * 0.14 - recoil * 0.24 + Math.sin(t * 3.1) * 0.025,
        sway * 1.1,
        0.1 * reach * (1 - bow) + sh * 0.6,
      );
    }
    if (b.armL) {
      b.armL.rotation.set(
        lerp(-0.22, -1.32, reach) * (1 - bow * 0.78) - recoil * 0.4,
        lerp(0.05, 0.24, reach),
        lerp(0.18, -0.14, reach) + sh * 0.6,
      );
    }
    if (b.armR) {
      b.armR.rotation.set(
        lerp(-0.22, -1.36, reach) * (1 - bow * 0.78) - recoil * 0.4,
        lerp(-0.05, -0.22, reach),
        lerp(-0.18, 0.12, reach) - sh * 0.6,
      );
    }
    if (b.legL) b.legL.rotation.set(0.06, 0, 0.02);
    if (b.legR) b.legR.rotation.set(-0.06, 0, -0.02);
  }

  public update(params: {
    dtSec: number;
    camera: THREE.PerspectiveCamera;
    audio: HorrorAudioEngine;
    reducedFlashing: boolean;
  }): SealingCinematicUpdateResult {
    if (this.stage === 'IDLE') {
      return { active: false, cinemaBars: false, whiteFade: 0, blackout: 0, redSurge: 0 };
    }

    const { dtSec, camera, audio, reducedFlashing } = params;
    const dt = Math.min(0.05, Math.max(0.001, dtSec));
    this.stageTimeSec += dt;
    const t = this.stageTimeSec;

    let whiteFade = 0;
    let blackout = 0;
    let redSurge = 0;
    let targetFov = 56;
    let roll = 0;

    // -------------------------------------------------------------------------
    // STAGE 1: GRAB_INTRO (4.1s) — Raise Talisman -> Ghost Emerges & Grips Wrist
    // -------------------------------------------------------------------------
    if (this.stage === 'GRAB_INTRO') {
      if (!this.playedIntroSealSfx && t >= 0.35) {
        this.playedIntroSealSfx = true;
        audio.play('seal_ritual', { channel: 'sfx', volume: 0.82 });
      }
      if (!this.playedGrabSobSfx && t >= 1.45) {
        this.playedGrabSobSfx = true;
        audio.play('ghost_sob', {
          channel: 'monster',
          volume: 0.88,
          pos: { x: MIRROR_X, y: MIRROR_Y, z: MIRROR_Z + 0.32 },
        });
      }

      const glide = smootherstep(t / 1.25);
      const grab = smootherstep((t - 1.1) / 1.35);
      const flashOut = smootherstep((t - 3.15) / 0.9);

      // Smooth C² quintic camera push-in with subtle handheld breathing
      const holdX = lerp(CAM_HOLD_POS.x, CAM_GRAB_POS.x, grab);
      const holdY = lerp(CAM_HOLD_POS.y, CAM_GRAB_POS.y, grab) + Math.sin(t * 2.3) * 0.009;
      const holdZ = lerp(CAM_HOLD_POS.z, CAM_GRAB_POS.z, grab);
      this.tmpPos.set(
        lerp(this.entryCamPos.x, holdX, glide),
        lerp(this.entryCamPos.y, holdY, glide),
        lerp(this.entryCamPos.z, holdZ, glide),
      );
      this.tmpLook.set(
        lerp(this.entryLookPos.x, CAM_LOOK_MIRROR.x, glide),
        lerp(this.entryLookPos.y, CAM_LOOK_MIRROR.y - 0.04 * grab, glide),
        lerp(this.entryLookPos.z, CAM_LOOK_MIRROR.z + 0.22 * grab, glide),
      );
      targetFov = lerp(this.entryFov, 58, glide) - grab * 2.5;
      roll = Math.sin(t * 1.9) * 0.01 + Math.sin(t * 15.0) * 0.006 * grab * (1 - flashOut);

      // Player's 3D right hand enters naturally from lower-right holding glowing golden talisman -> gently held by ghost's hands!
      this.handGroup.visible = true;
      const raise = smootherstep(t / 1.15);
      const gripPull = grab * 0.04;
      this.handGroup.position.set(
        this.tmpPos.x + lerp(0.28, 0.16, raise) + Math.sin(t * 16) * 0.004 * grab,
        this.tmpPos.y + lerp(-0.34, -0.14, raise) - gripPull * 0.35,
        this.tmpPos.z - lerp(0.24, 0.48, raise) + gripPull,
      );
      this.handGroup.rotation.set(0.04 - raise * 0.08, -0.18 * raise, -0.06 + grab * 0.1);

      // Ghost emerges cleanly from WC 2 mirror & extends both pale arms across to grip player's wrist!
      this.ghostRoot.visible = true;
      this.ghostRoot.position.set(
        MIRROR_X - 0.02,
        FY2 - 0.1 + Math.sin(t * 2.4) * 0.015,
        lerp(7.16, 7.62, grab),
      );
      this.ghostRoot.scale.setScalar(1);
      this.poseGhost({ reach: grab, tremble: 0.024 * grab, bow: 0, recoil: 0, t });
      this.setGhostVisualState({
        opacity: clamp01(0.18 + grab * 0.82),
        eyeHex: 0xff5a6a,
        eyeIntensity: lerp(0.9, 0.65, grab),
        emissiveHex: 0x8aa2c8,
        emissiveIntensity: 0.42,
      });

      // Mirror golden seal rings glow as talisman approaches, then stall under her grip
      this.sealRings.forEach((ring, idx) => {
        ring.rotation.z = t * (idx % 2 === 0 ? 0.55 : -0.42);
        const s = 0.72 + raise * 0.32 + idx * 0.06;
        ring.scale.setScalar(s);
        (ring.material as THREE.MeshBasicMaterial).opacity = raise * (0.58 - idx * 0.14);
      });

      this.rimLight.color.setHex(0xfbbf24);
      this.rimLight.intensity = lerp(0.4, 2.8, raise) + (reducedFlashing ? 0 : flashOut * 1.4);
      this.particleMat.opacity = grab * 0.45;
      this.stepParticles(dt, 'float');

      whiteFade = flashOut * 0.94;
      redSurge = grab * 0.16 * (1 - flashOut);

      if (t >= 4.08) {
        this.setStage('MEMORY_VIDEO');
      }
    }

    // -------------------------------------------------------------------------
    // STAGE 2: MEMORY_VIDEO — Slow-motion backdrop behind fullscreen <video>
    // -------------------------------------------------------------------------
    else if (this.stage === 'MEMORY_VIDEO') {
      this.tmpPos.copy(CAM_GRAB_POS);
      this.tmpLook.set(CAM_LOOK_MIRROR.x, CAM_LOOK_MIRROR.y - 0.04, CAM_LOOK_MIRROR.z + 0.22);
      targetFov = 52;
      this.poseGhost({ reach: 1, tremble: 0.01, bow: 0, recoil: 0, t: t * 0.35 });
      this.rimLight.intensity = 1.6;
      blackout = 0.85;
    }

    // -------------------------------------------------------------------------
    // STAGE 3: MORAL_CHOICE — Live slow-motion 3D WC 2 hand-grab while player decides
    // -------------------------------------------------------------------------
    else if (this.stage === 'MORAL_CHOICE') {
      const reveal = smootherstep(t / 1.05);
      whiteFade = (1 - reveal) * 0.82;

      if (t >= this.nextChoiceSobAtSec) {
        this.nextChoiceSobAtSec = t + 8.8;
        audio.play('ghost_sob', {
          channel: 'monster',
          volume: 0.56,
          pos: { x: MIRROR_X, y: MIRROR_Y, z: MIRROR_Z + 0.34 },
        });
      }

      this.tmpPos.set(
        CAM_GRAB_POS.x + Math.sin(t * 0.62) * 0.028,
        CAM_GRAB_POS.y + Math.sin(t * 1.08) * 0.012,
        CAM_GRAB_POS.z + 0.12 + Math.cos(t * 0.52) * 0.022,
      );
      this.tmpLook.set(MIRROR_X, MIRROR_Y - 0.08, MIRROR_Z + 0.25);
      targetFov = 58 + Math.sin(t * 0.5) * 0.8;
      roll = Math.sin(t * 0.65) * 0.008;

      this.handGroup.visible = true;
      this.handGroup.position.set(
        this.tmpPos.x + 0.16 + Math.sin(t * 4.5) * 0.003,
        this.tmpPos.y - 0.12,
        this.tmpPos.z - 0.48,
      );
      this.handGroup.rotation.set(-0.04, -0.18, 0.04);

      this.ghostRoot.visible = true;
      this.ghostRoot.position.set(MIRROR_X - 0.02, FY2 - 0.08 + Math.sin(t * 1.4) * 0.012, 7.6);
      this.ghostRoot.scale.setScalar(1);
      this.poseGhost({ reach: 1, tremble: 0.014, bow: 0, recoil: 0, t: t * 0.65 });
      // Eyes pulse tenderly between sorrowful crimson and pale white plea
      const pleaPulse = 0.5 + 0.5 * Math.sin(t * 1.6);
      this.setGhostVisualState({
        opacity: 0.96,
        eyeHex: pleaPulse > 0.5 ? 0xffe4e6 : 0xf43f5e,
        eyeIntensity: 0.65,
        emissiveHex: 0x9db4d8,
        emissiveIntensity: 0.46,
      });

      this.sealRings.forEach((ring, idx) => {
        ring.rotation.z = t * (idx % 2 === 0 ? 0.28 : -0.22);
        ring.scale.setScalar(0.95 + idx * 0.08);
        (ring.material as THREE.MeshBasicMaterial).opacity = 0.34 - idx * 0.08;
      });
      this.rimLight.color.setHex(0xdbeafe);
      this.rimLight.intensity = 2.0 + Math.sin(t * 1.8) * 0.35;
      this.particleMat.color.setHex(0xe0f2fe);
      this.particleMat.opacity = 0.42;
      this.stepParticles(dt * 0.55, 'float');
    }

    // -------------------------------------------------------------------------
    // STAGE 4A: RESOLVE_SEAL (4.2s) — Player Trusts Bác Ba & Seals Her Away
    // -------------------------------------------------------------------------
    else if (this.stage === 'RESOLVE_SEAL') {
      if (!this.playedResolveSfx && t >= 0.15) {
        this.playedResolveSfx = true;
        audio.play('seal_ritual', { channel: 'sfx', volume: 0.95 });
        audio.play('ghost_wail', {
          channel: 'monster',
          volume: 0.92,
          pos: { x: MIRROR_X, y: MIRROR_Y, z: MIRROR_Z + 0.22 },
        });
      }

      const push = smootherstep(t / 1.15);
      const banish = smootherstep((t - 0.75) / 2.25);
      const fadeEnd = smootherstep((t - 3.15) / 1.0);

      this.tmpPos.set(
        lerp(CAM_GRAB_POS.x, 2.04, push),
        lerp(CAM_GRAB_POS.y, FY2 + 1.48, push),
        lerp(CAM_GRAB_POS.z, 8.46, push),
      );
      this.tmpLook.set(MIRROR_X, MIRROR_Y, MIRROR_Z + 0.05);
      targetFov = lerp(57, 62, banish);
      roll = reducedFlashing ? 0 : Math.sin(t * 28.0) * 0.018 * (1 - banish);

      // Push golden talisman firmly forward onto mirror glass from natural right-hand angle (zero sleeve cap clip!)
      this.handGroup.visible = true;
      this.handGroup.position.set(
        lerp(this.tmpPos.x + 0.16, MIRROR_X + 0.04, push),
        lerp(this.tmpPos.y - 0.12, MIRROR_Y - 0.04, push),
        lerp(this.tmpPos.z - 0.48, MIRROR_Z + 0.14, push),
      );
      this.handGroup.rotation.set(0.05, -0.16 * (1 - push * 0.5), 0);

      // Ghost recoils back into mirror glass and dissolves into crimson-gold ash
      this.ghostRoot.visible = banish < 0.98;
      this.ghostRoot.position.set(MIRROR_X, FY2 - 0.08 + banish * 0.12, lerp(7.6, 7.06, banish));
      const shrink = Math.max(0.15, 1 - banish * 0.78);
      this.ghostRoot.scale.set(shrink, 1 + banish * 0.25, shrink);
      this.poseGhost({ reach: 1 - banish, tremble: 0.06 * (1 - banish), bow: 0, recoil: banish, t });
      this.setGhostVisualState({
        opacity: 1 - banish,
        eyeHex: 0xff1e34,
        eyeIntensity: 1.0,
        emissiveHex: 0xf59e0b,
        emissiveIntensity: 0.55 + banish * 0.9,
      });

      // Sealing rings spin rapidly & lock into place
      this.sealRings.forEach((ring, idx) => {
        ring.rotation.z = t * (idx % 2 === 0 ? 3.2 : -2.6);
        ring.scale.setScalar(1.0 + push * 0.65 + idx * 0.16);
        (ring.material as THREE.MeshBasicMaterial).color.setHex(0xf59e0b);
        (ring.material as THREE.MeshBasicMaterial).opacity = (0.85 - idx * 0.18) * (1 - fadeEnd * 0.7);
      });

      this.rimLight.color.setHex(0xf59e0b);
      this.rimLight.intensity = lerp(2.5, 6.2, push) * (1 - fadeEnd * 0.85);
      this.particleMat.color.setHex(0xfbbf24);
      this.particleMat.opacity = clamp01(0.92 * (1 - fadeEnd));
      this.stepParticles(dt * 1.45, 'seal_burst');

      redSurge = (1 - banish) * 0.42;
      blackout = fadeEnd;

      if (t >= 4.2) {
        this.setStage('SECRET_EPILOGUE');
      }
    }

    // -------------------------------------------------------------------------
    // STAGE 4B: RESOLVE_RELEASE (4.6s) — Player Tears Talisman & Frees Her Spirit
    // -------------------------------------------------------------------------
    else if (this.stage === 'RESOLVE_RELEASE') {
      if (!this.playedResolveSfx && t >= 0.15) {
        this.playedResolveSfx = true;
        audio.play('ghost_peace', { channel: 'sfx', volume: 0.95 });
      }

      const tear = smootherstep(t / 1.15);
      const bow = smootherstep((t - 0.85) / 1.55);
      const ascend = smootherstep((t - 2.1) / 1.85);
      const fadeEnd = smootherstep((t - 3.55) / 1.0);

      this.tmpPos.set(
        lerp(CAM_GRAB_POS.x, 2.06, ascend),
        lerp(CAM_GRAB_POS.y, FY2 + 1.5, ascend),
        lerp(CAM_GRAB_POS.z + 0.12, 8.82, ascend),
      );
      this.tmpLook.set(MIRROR_X, MIRROR_Y + ascend * 0.18, MIRROR_Z + 0.22);
      targetFov = lerp(58, 62, ascend);
      roll = Math.sin(t * 0.9) * 0.008;

      // Player pulls hand down gently as the 2 halves of the paper talisman tear apart & drift away!
      this.handGroup.visible = tear < 0.95;
      this.handGroup.position.set(
        this.tmpPos.x + 0.16,
        this.tmpPos.y - 0.14 - tear * 0.2,
        this.tmpPos.z - 0.48 + tear * 0.08,
      );
      this.handGroup.rotation.set(-0.08 - tear * 0.22, -0.16, 0);

      this.talismanLeft.position.set(-0.028 - tear * 0.16, 0.02 - tear * 0.24, -0.018 + tear * 0.05);
      this.talismanLeft.rotation.set(tear * 0.4, tear * 0.35, tear * 0.62);
      (this.talismanLeft.material as THREE.MeshStandardMaterial).opacity = 1 - tear * 0.95;

      this.talismanRight.position.set(0.028 + tear * 0.18, 0.02 - tear * 0.28, -0.018 - tear * 0.04);
      this.talismanRight.rotation.set(-tear * 0.35, -tear * 0.42, -tear * 0.58);
      (this.talismanRight.material as THREE.MeshStandardMaterial).opacity = 1 - tear * 0.95;

      // Ghost lowers her arms, inclines head in a serene Vietnamese bow, eyes soften to warm white-gold, then ascends!
      this.ghostRoot.visible = ascend < 0.98;
      this.ghostRoot.position.set(MIRROR_X, FY2 - 0.1 + ascend * 0.46, lerp(7.58, 7.42, bow));
      this.ghostRoot.scale.setScalar(1 + ascend * 0.06);
      this.poseGhost({ reach: 1 - tear, tremble: 0, bow, recoil: 0, t: t * 0.5 });
      this.setGhostVisualState({
        opacity: 1 - ascend,
        eyeHex: 0xfff8dc,
        eyeIntensity: 0.78,
        emissiveHex: 0xfff1cc,
        emissiveIntensity: lerp(0.45, 1.35, bow),
      });

      // Sealing rings shatter/fade away into warm moonlight
      this.sealRings.forEach((ring, idx) => {
        ring.rotation.z = t * (idx % 2 === 0 ? 0.3 : -0.25);
        ring.scale.setScalar(1.0 + tear * 0.5 + idx * 0.12);
        (ring.material as THREE.MeshBasicMaterial).color.setHex(0xfff1cc);
        (ring.material as THREE.MeshBasicMaterial).opacity = (0.38 - idx * 0.09) * (1 - tear);
      });

      this.rimLight.color.setHex(0xfff2cc);
      this.rimLight.intensity = lerp(2.2, 4.4, bow) * (1 - fadeEnd * 0.75);
      this.particleMat.color.setHex(0xfff6d6);
      this.particleMat.opacity = clamp01(0.95 * (1 - fadeEnd * 0.85));
      this.stepParticles(dt, 'ascend');

      whiteFade = fadeEnd * 0.92;

      if (t >= 4.55) {
        this.setStage('SECRET_EPILOGUE');
      }
    }

    // -------------------------------------------------------------------------
    // STAGE 5: SECRET_EPILOGUE — Dark backdrop behind Cutscene 4 Bác Ba Part 2 Reveal
    // -------------------------------------------------------------------------
    else if (this.stage === 'SECRET_EPILOGUE') {
      this.handGroup.visible = false;
      this.ghostRoot.visible = false;
      this.rimLight.intensity = 0;
      this.tmpPos.copy(CAM_HOLD_POS);
      this.tmpLook.copy(CAM_LOOK_MIRROR);
      targetFov = 58;
      blackout = 0.96;
    }

    // Apply smooth cinematic camera transform (position + lookAt + subtle film roll + FOV)
    camera.position.copy(this.tmpPos);
    this.tmpMat.lookAt(this.tmpPos, this.tmpLook, THREE.Object3D.DEFAULT_UP);
    this.tmpQuat.setFromRotationMatrix(this.tmpMat);
    this.tmpEuler.setFromQuaternion(this.tmpQuat, 'YXZ');
    this.tmpEuler.z = roll;
    camera.rotation.copy(this.tmpEuler);
    if (Math.abs(camera.fov - targetFov) > 0.04) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }

    return {
      active: true,
      cinemaBars:
        this.stage === 'GRAB_INTRO' || this.stage === 'RESOLVE_SEAL' || this.stage === 'RESOLVE_RELEASE',
      whiteFade,
      blackout,
      redSurge,
    };
  }

  private stepParticles(dt: number, mode: 'float' | 'seal_burst' | 'ascend'): void {
    const pos = this.particlePos;
    const vel = this.particleVel;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3;
      if (mode === 'ascend') {
        pos[i3] = pos[i3]! + Math.sin(this.stageTimeSec * 2.2 + i) * 0.08 * dt;
        pos[i3 + 1] = pos[i3 + 1]! + (vel[i3 + 1]! * 1.45 + 0.18) * dt;
        pos[i3 + 2] = pos[i3 + 2]! + Math.cos(this.stageTimeSec * 1.8 + i) * 0.06 * dt;
      } else if (mode === 'seal_burst') {
        pos[i3] = pos[i3]! + vel[i3]! * 1.8 * dt;
        pos[i3 + 1] = pos[i3 + 1]! - (0.35 + (i % 5) * 0.08) * dt;
        pos[i3 + 2] = pos[i3 + 2]! + vel[i3 + 2]! * 1.2 * dt;
      } else {
        pos[i3] = pos[i3]! + Math.sin(this.stageTimeSec * 1.5 + i) * 0.04 * dt;
        pos[i3 + 1] = pos[i3 + 1]! + vel[i3 + 1]! * 0.28 * dt;
        pos[i3 + 2] = pos[i3 + 2]! + Math.cos(this.stageTimeSec * 1.3 + i) * 0.03 * dt;
      }
      if (pos[i3 + 1]! > FY2 + 2.45 || pos[i3 + 1]! < FY2 + 0.15) {
        pos[i3] = MIRROR_X + Math.sin(i * 1.9) * 0.42;
        pos[i3 + 1] = mode === 'seal_burst' ? FY2 + 1.95 : FY2 + 0.55;
        pos[i3 + 2] = MIRROR_Z + 0.18 + (i % 7) * 0.07;
      }
    }
    const attr = this.particles.geometry.getAttribute('position') as THREE.BufferAttribute;
    attr.needsUpdate = true;
  }

  public dispose(): void {
    this.disposed = true;
    this.scene.remove(this.rootGroup);
    this.scene.remove(this.rimLight);
    this.rimLight.dispose();
    this.glowTex.dispose();
    this.talismanLeftTex.dispose();
    this.talismanRightTex.dispose();
    this.ringTex.dispose();
    this.rootGroup.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh || (obj as THREE.Points).isPoints) {
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) mat?.dispose();
      }
    });
    for (const sp of this.ghostEyeHaloSprites) {
      sp.material.dispose();
    }
    this.ghostAsset = null;
  }
}
