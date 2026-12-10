import * as THREE from 'three';
import {
  HORROR_CONFIG,
  HORROR_FLOOR_ELEVATION,
  horrorWalkable,
  type HorrorFloor,
  type HorrorMonsterSnapshot,
  type HorrorStatueSnapshot,
} from '@cozy/game-data';
import type { HorrorAssetManager, LoadedMonsterAsset } from './assets';

interface DemonRigBones {
  hips: THREE.Bone | null;
  spine: THREE.Bone | null;
  head: THREE.Bone | null;
  armL: THREE.Bone | null;
  armR: THREE.Bone | null;
  legL: THREE.Bone | null;
  legR: THREE.Bone | null;
}

interface GhostCloneRig {
  scene: THREE.Object3D;
  bones: DemonRigBones;
  eyeSprites: THREE.Sprite[];
  faceMat: THREE.MeshStandardMaterial | null;
  defaultFaceTex: THREE.Texture | null;
}

export type GhostPoseState =
  HorrorMonsterSnapshot['state'] | 'DESK_FRUSTRATED' | 'TYPING_LAPTOP' | 'TURN_SMILE' | 'MIRROR_BEHIND';

export interface ShowcasePathOptions {
  floor: HorrorFloor;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  durationMs: number;
  state?: HorrorMonsterSnapshot['state'];
  enraged?: boolean;
  yaw?: number;
  faceCamera?: boolean;
  hideOnEnd?: boolean;
}

export type HauntMode = 'UNSEEN_DART' | 'DESK_FRUSTRATED' | 'WC_TYPING' | 'ROOM_TYPING';

export interface HauntApparitionOptions {
  id: string;
  mode: HauntMode;
  floor: HorrorFloor;
  x: number;
  z: number;
  yaw: number;
  fleeX?: number;
  fleeZ?: number;
  showLaptop?: boolean;
  /** Maximum lifetime waiting unseen before quietly expiring. */
  maxWaitMs?: number;
  onSpotted?: () => void;
  onSmileTurn?: () => void;
  onVanished?: () => void;
}

export interface MirrorBehindOptions {
  floor: HorrorFloor;
  mirrorX: number;
  mirrorZ: number;
  normalX: number;
  normalZ: number;
  playerX: number;
  playerZ: number;
  durationMs?: number;
  onTurnedAround?: () => void;
}

interface ActiveShowcasePath extends ShowcasePathOptions {
  startMs: number;
}

interface ActiveHauntState {
  opts: HauntApparitionOptions;
  phase: 'WAITING_SPOT' | 'FREEZE' | 'FLEEING' | 'TURN_SMILE';
  phaseStartMs: number;
  expiresAtMs: number;
  curX: number;
  curZ: number;
  curYaw: number;
  startTurnYaw: number;
  targetTurnYaw: number;
  fleeStartX: number;
  fleeStartZ: number;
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

function attachCrimsonEyes(headBone: THREE.Bone, eyeGlowTex: THREE.CanvasTexture): THREE.Sprite[] {
  // Brighter piercing crimson eyes nested cleanly in the Vietnamese ghost's dark eye sockets
  const eyeCoreGeo = new THREE.SphereGeometry(0.0074, 10, 8);
  const eyeCoreMat = new THREE.MeshBasicMaterial({ color: 0xff3b4c });
  const sprites: THREE.Sprite[] = [];

  for (const sx of [-0.025, 0.025]) {
    const core = new THREE.Mesh(eyeCoreGeo, eyeCoreMat);
    core.position.set(sx, 0.136, 0.119);
    core.frustumCulled = false;
    headBone.add(core);

    const haloMat = new THREE.SpriteMaterial({
      map: eyeGlowTex,
      color: 0xff2236,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.position.set(sx, 0.136, 0.131);
    halo.scale.set(0.062, 0.052, 1);
    halo.frustumCulled = false;
    headBone.add(halo);
    sprites.push(halo);
  }

  return sprites;
}

function enhanceVietnameseGhostMaterials(
  root: THREE.Object3D,
  forMirrorReflection = false,
): {
  faceMat: THREE.MeshStandardMaterial | null;
  defaultFaceTex: THREE.Texture | null;
} {
  let faceMat: THREE.MeshStandardMaterial | null = null;
  let defaultFaceTex: THREE.Texture | null = null;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = false; // Keep single shadow-caster budget strictly for player's flashlight!
    mesh.receiveShadow = true;
    mesh.frustumCulled = false; // Critical: never cull SkinnedMeshes inside oblique Reflector mirrors!

    // Clone materials per rig so main / haunt / mirror clones NEVER overwrite each other's face textures or emissives!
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
          std.color.setHex(forMirrorReflection ? 0xdde2ee : 0xbcc0ca);
          std.roughness = 0.72;
          std.metalness = 0.03;
          std.transparent = true;
          std.depthWrite = false;
          if (std.map) {
            defaultFaceTex = std.map;
            std.emissiveMap = std.map;
            std.emissive = new THREE.Color(forMirrorReflection ? 0xd8c8d4 : 0xa698a0);
            std.emissiveIntensity = forMirrorReflection ? 0.56 : 0.2;
          }
          faceMat = std;
        } else {
          // Pale blood-stained Vietnamese traditional white shroud + wet jet-black hair
          std.color.setHex(forMirrorReflection ? 0xe6eaf4 : 0xd6dae4);
          std.roughness = 0.84;
          std.metalness = 0.02;
          if (std.map) {
            std.emissiveMap = std.map;
            std.emissive = new THREE.Color(forMirrorReflection ? 0x9894a6 : 0x605c6a);
            std.emissiveIntensity = forMirrorReflection ? 0.36 : 0.16;
          }
        }
        std.needsUpdate = true;
      }
    }
  });

  return { faceMat, defaultFaceTex };
}

/** Builds a glowing dark-office laptop prop placed right in front of the ghost when typing in WC/desks! */
function createHauntLaptopProp(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.4 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.022, 0.25), bodyMat);
  g.add(base);

  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 256;
  screenCanvas.height = 160;
  const ctx = screenCanvas.getContext('2d')!;
  ctx.fillStyle = '#07131e';
  ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 15px monospace';
  ctx.fillText('> CA_DEM_2019.LOG', 12, 28);
  ctx.fillStyle = '#f87171';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('KHONG DUOC VE SOM', 12, 62);
  ctx.fillText('KHONG DUOC VE SOM', 12, 86);
  ctx.fillText('NHIN RA SAU LUNG...', 12, 118);
  ctx.fillStyle = '#bae6fd';
  ctx.fillRect(12, 134, 96, 8);
  const screenTex = new THREE.CanvasTexture(screenCanvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;

  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.012, -0.12);
  lidPivot.rotation.x = -0.24;
  const lidBack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.23, 0.014), bodyMat);
  lidBack.position.set(0, 0.115, 0);
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.33, 0.2),
    new THREE.MeshBasicMaterial({ map: screenTex }),
  );
  screen.position.set(0, 0.115, 0.009);
  lidPivot.add(lidBack, screen);
  g.add(lidPivot);

  return g;
}

function clampRoomX(x: number): number {
  return Math.max(0.38, Math.min(4.62, x));
}

function clampRoomZ(z: number): number {
  return Math.max(0.38, Math.min(15.2, z));
}

/**
 * Renders & animates the SINGLE horror entity of VietProDev "Ca Đêm":
 * **Quỷ Mắt Đỏ / Oán Linh Áo Dài Trắng** (`/horror/models/red-eyed-demon.glb`, CC-BY 4.0).
 *
 * Manages 3 synchronized 3D rigged clones for distinct roles:
 * 1. `mainGroup`: Authoritative chasing, patrolling, door-pounding & face-lunge entity.
 * 2. `hauntGroup`: Unseen-spawn-then-flee Floor 1 sightings, desk head-clutching ("vò đầu bứt tai") ->
 *    slow turn & terrifying blood-stained SMILE -> vanish, WC laptop typing, and Floor 2 first-visit typing!
 * 3. `mirrorEntityGroup`: Real 3D entity standing physically RIGHT BEHIND the player's back so live
 *    planar `Reflector` mirrors reflect the actual 3D ghost (vanishes instantly if player spins around!).
 */
export class HorrorMonsterView {
  private readonly scene: THREE.Scene;
  private readonly assets: HorrorAssetManager;
  private readonly eyeGlowTex: THREE.CanvasTexture;
  private smileFaceTex: THREE.Texture | null = null;

  public readonly mainGroup = new THREE.Group();
  private mainAsset: LoadedMonsterAsset | null = null;
  private mainRig: GhostCloneRig | null = null;

  private targetPos = new THREE.Vector3(1.05, 0, 6.72);
  private currentPos = new THREE.Vector3(1.05, 0, 6.72);
  private prevRenderedPos = new THREE.Vector3(1.05, 0, 6.72);
  private smoothedMoveSpeed = 0;
  private targetYaw = 0;
  private currentYaw = 0;
  private lastSnap: HorrorMonsterSnapshot | null = null;
  private animClock = 0;

  // Clone 2: Full Multi-Behavior 3D Haunting Apparition (Unseen Dart, Desk Frustrated, WC/Room Typing -> Turn & Smile!)
  private readonly hauntGroup = new THREE.Group();
  private hauntRig: GhostCloneRig | null = null;
  private readonly hauntLaptop: THREE.Group;
  private activeHaunt: ActiveHauntState | null = null;
  private readonly tmpWorldPos = new THREE.Vector3();
  private readonly tmpCamFwd = new THREE.Vector3();
  private readonly tmpCamFlat = new THREE.Vector3();

  // Clone 3: Real 3D Ghost physically standing BEHIND the player so real Reflector mirrors show her over their shoulder!
  private readonly mirrorEntityGroup = new THREE.Group();
  private mirrorRig: GhostCloneRig | null = null;
  private mirrorRimPos = new THREE.Vector3();
  private mirrorBehindUntilMs = 0;
  private mirrorOnTurnedAround: (() => void) | null = null;

  // 2 shared permanent scene-root PointLights (consolidated from 7 -> ZERO shader recompiles & 3.5x cheaper per pixel!)
  private readonly eyeGlowLight = new THREE.PointLight(0xff1a2e, 0, 5.6, 1.8);
  private readonly effectRimLight = new THREE.PointLight(0xd8e2f5, 0, 4.4, 1.5);
  private jumpscareActiveUntil = 0;
  private jumpscareMode: 'catch' | 'nonlethal' = 'catch';
  private showcaseLock = false;
  private showcasePath: ActiveShowcasePath | null = null;
  private loaded = false;

  constructor(scene: THREE.Scene, assets: HorrorAssetManager) {
    this.scene = scene;
    this.assets = assets;
    this.eyeGlowTex = createCrimsonEyeGlowTexture();

    this.mainGroup.name = 'horror_red_eyed_demon';
    this.mainGroup.visible = false;
    this.scene.add(this.mainGroup);

    this.hauntGroup.name = 'horror_demon_haunt_clone';
    this.hauntGroup.visible = false;
    this.hauntLaptop = createHauntLaptopProp();
    this.hauntLaptop.position.set(0, 0.78, -0.52);
    this.hauntLaptop.visible = false;
    this.hauntGroup.add(this.hauntLaptop);
    this.scene.add(this.hauntGroup);

    this.mirrorEntityGroup.name = 'horror_demon_mirror_behind';
    this.mirrorEntityGroup.visible = false;
    this.scene.add(this.mirrorEntityGroup);

    this.eyeGlowLight.castShadow = false;
    this.effectRimLight.castShadow = false;
    this.scene.add(this.eyeGlowLight, this.effectRimLight);
  }

  public setWarmupVisible(visible: boolean): void {
    this.mainGroup.visible = visible;
    this.hauntGroup.visible = visible;
    this.hauntLaptop.visible = visible;
    this.mirrorEntityGroup.visible = visible;
  }

  private setupCloneRig(
    asset: LoadedMonsterAsset,
    parent: THREE.Group,
    initialPose: GhostPoseState,
    forMirrorReflection = false,
  ): GhostCloneRig {
    const { faceMat, defaultFaceTex } = enhanceVietnameseGhostMaterials(asset.scene, forMirrorReflection);
    // Ghost mesh faces +Z -> rotate PI so local forward matches Three.js (-Z) camera/AI convention!
    asset.scene.rotation.y = Math.PI;
    parent.add(asset.scene);

    const bones = findDemonBones(asset.scene);
    const eyeSprites = bones.head ? attachCrimsonEyes(bones.head, this.eyeGlowTex) : [];
    const rig: GhostCloneRig = { scene: asset.scene, bones, eyeSprites, faceMat, defaultFaceTex };
    this.poseDemonSkeleton(bones, 0, initialPose, 0);
    return rig;
  }

  private setRigSmileFace(rig: GhostCloneRig | null, smiling: boolean, mirrorBoost = false): void {
    if (!rig?.faceMat) return;
    const tex = smiling && this.smileFaceTex ? this.smileFaceTex : rig.defaultFaceTex;
    if (!tex) return;
    rig.faceMat.map = tex;
    rig.faceMat.emissiveMap = tex;
    rig.faceMat.emissiveIntensity = mirrorBoost ? 0.58 : smiling ? 0.42 : 0.2;
    rig.faceMat.needsUpdate = true;
  }

  public async loadModels(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;

    const [main, hauntClone, mirrorClone, smileTex] = await Promise.all([
      this.assets.loadMonster('/horror/models/red-eyed-demon.glb', 1.84),
      this.assets.loadMonster('/horror/models/red-eyed-demon.glb', 1.84),
      this.assets.loadMonster('/horror/models/red-eyed-demon.glb', 1.84),
      this.assets.loadTexture('/horror/textures/vn-ghost-smile-face.png').catch(() => null),
    ]);

    if (smileTex) {
      // Match glTF UV convention (flipY = false) so smile texture aligns pixel-for-pixel with face mesh!
      smileTex.flipY = false;
      smileTex.colorSpace = THREE.SRGBColorSpace;
      smileTex.needsUpdate = true;
      this.smileFaceTex = smileTex;
    }

    if (main) {
      this.mainAsset = main;
      this.mainRig = this.setupCloneRig(main, this.mainGroup, 'PATROL');
    }
    if (hauntClone) {
      this.hauntRig = this.setupCloneRig(hauntClone, this.hauntGroup, 'PEEKING');
    }
    if (mirrorClone) {
      this.mirrorRig = this.setupCloneRig(mirrorClone, this.mirrorEntityGroup, 'MIRROR_BEHIND', true);
      this.setRigSmileFace(this.mirrorRig, true, true);
    }
  }

  public isLoaded(): boolean {
    return Boolean(this.mainAsset);
  }

  public isJumpscareActive(): boolean {
    return performance.now() < this.jumpscareActiveUntil;
  }

  public isHauntActive(): boolean {
    return this.activeHaunt !== null;
  }

  public isHauntTurnSmiling(): boolean {
    return this.activeHaunt?.phase === 'TURN_SMILE';
  }

  public isMirrorBehindActive(): boolean {
    return this.mirrorEntityGroup.visible && performance.now() < this.mirrorBehindUntilMs;
  }

  public getDebugMirrorAndHaunt(): {
    mirrorVisible: boolean;
    mirrorPos: [number, number, number];
    mirrorYaw: number;
    hauntPhase: string | null;
  } {
    const p = this.mirrorEntityGroup.position;
    return {
      mirrorVisible: this.mirrorEntityGroup.visible,
      mirrorPos: [Number(p.x.toFixed(3)), Number(p.y.toFixed(3)), Number(p.z.toFixed(3))],
      mirrorYaw: Number(this.mirrorEntityGroup.rotation.y.toFixed(3)),
      hauntPhase: this.activeHaunt?.phase ?? null,
    };
  }

  public applySnapshots(monster: HorrorMonsterSnapshot, _statue?: HorrorStatueSnapshot): void {
    if (this.showcaseLock) return;
    const prevFloor = this.lastSnap?.floor;
    this.lastSnap = monster;

    if (monster.visible) {
      this.targetPos.set(monster.x, monster.y, monster.z);
      this.targetYaw = monster.yaw;
      if (!this.mainGroup.visible || prevFloor !== monster.floor) {
        this.currentPos.copy(this.targetPos);
        this.prevRenderedPos.copy(this.targetPos);
        this.currentYaw = this.targetYaw;
      }
      this.mainGroup.visible = true;
    } else if (performance.now() >= this.jumpscareActiveUntil) {
      this.mainGroup.visible = false;
    }
  }

  public triggerJumpscare(mode: 'catch' | 'nonlethal', durationMs: number): void {
    this.jumpscareMode = mode;
    this.jumpscareActiveUntil = performance.now() + durationMs;
    this.mainGroup.visible = true;
  }

  /** Picks a walkable retreat point strictly FURTHER away from `(playerX, playerZ)` so a fleeing ghost NEVER runs toward the player. */
  private computeAwayFleeTarget(
    floor: HorrorFloor,
    x: number,
    z: number,
    playerX: number,
    playerZ: number,
  ): { x: number; z: number } {
    const awayX = x - playerX;
    const awayZ = z - playerZ;
    const len = Math.max(1e-4, Math.hypot(awayX, awayZ));
    const ux = awayX / len;
    const uz = awayZ / len;
    const curDist = len;
    const angles = [0, 0.5, -0.5, 0.95, -0.95];
    for (const ang of angles) {
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const rx = ux * cos - uz * sin;
      const rz = ux * sin + uz * cos;
      for (const step of [2.6, 2.0, 1.5]) {
        const cx = clampRoomX(x + rx * step);
        const cz = clampRoomZ(z + rz * step);
        if (Math.hypot(cx - playerX, cz - playerZ) > curDist + 0.35 && horrorWalkable(floor, cx, cz)) {
          return { x: cx, z: cz };
        }
      }
    }
    return {
      x: clampRoomX(x + ux * 2.4),
      z: clampRoomZ(z + uz * 2.4),
    };
  }

  /** Legacy corner-peek entry routed through the real distant watch-and-flee controller! */
  public triggerCornerPeek(floor: HorrorFloor, x: number, z: number, playerX: number, playerZ: number): void {
    const yaw = Math.atan2(-(playerX - x), -(playerZ - z));
    const flee = this.computeAwayFleeTarget(floor, x, z, playerX, playerZ);
    this.startHaunt({
      id: `corner_peek_${Date.now()}`,
      mode: 'UNSEEN_DART',
      floor,
      x,
      z,
      yaw,
      fleeX: flee.x,
      fleeZ: flee.z,
      maxWaitMs: 9_500,
    });
  }

  /**
   * Spawns a 3D Vietnamese Ghost haunting apparition:
   * - `UNSEEN_DART`: waits silently until player turns to look, then physically sprints away!
   * - `DESK_FRUSTRATED`: sits clutching/shaking her head ("vò đầu bứt tai") -> turns slowly with SMILE -> vanishes!
   * - `WC_TYPING` / `ROOM_TYPING`: sits typing on glowing 3D laptop -> turns slowly with SMILE -> vanishes!
   */
  public startHaunt(opts: HauntApparitionOptions): void {
    if (!this.hauntRig) return;
    const now = performance.now();
    const isSeated = opts.mode !== 'UNSEEN_DART';
    const baseY = HORROR_FLOOR_ELEVATION[opts.floor];
    const seatDrop = opts.mode === 'WC_TYPING' ? -0.44 : isSeated ? -0.34 : 0;

    this.setRigSmileFace(this.hauntRig, false);
    this.hauntRig.scene.position.set(0, seatDrop, 0);
    this.hauntLaptop.position.set(0, opts.mode === 'WC_TYPING' ? 0.68 : 0.78, -0.52);
    this.hauntLaptop.visible = Boolean(opts.showLaptop);
    this.hauntGroup.position.set(opts.x, baseY, opts.z);
    this.hauntGroup.rotation.set(0, opts.yaw, 0);
    this.hauntGroup.visible = true;

    this.activeHaunt = {
      opts,
      phase: 'WAITING_SPOT',
      phaseStartMs: now,
      expiresAtMs: now + (opts.maxWaitMs ?? 24_000),
      curX: opts.x,
      curZ: opts.z,
      curYaw: opts.yaw,
      startTurnYaw: opts.yaw,
      targetTurnYaw: opts.yaw,
      fleeStartX: opts.x,
      fleeStartZ: opts.z,
    };
  }

  /** Forces the currently visible haunting apparition to react immediately (for staged demos). */
  public forceTriggerActiveHaunt(camera: THREE.PerspectiveCamera): void {
    const h = this.activeHaunt;
    if (!h || h.phase !== 'WAITING_SPOT') return;
    const now = performance.now();
    h.phase = 'FREEZE';
    h.phaseStartMs = now;
    h.startTurnYaw = h.curYaw;
    h.targetTurnYaw = Math.atan2(-(camera.position.x - h.curX), -(camera.position.z - h.curZ));
    h.opts.onSpotted?.();
  }

  /**
   * Spawns the REAL 3D Vietnamese Red-Eyed Ghost physically standing RIGHT BEHIND the player's back
   * so real-time 3D planar `Reflector` mirrors show the actual 3D entity looming over their shoulder!
   * Vanishes immediately if the player turns around to look behind them!
   */
  public triggerMirrorBehind(opts: MirrorBehindOptions): { x: number; y: number; z: number } | null {
    if (!this.mirrorRig) return null;
    const floorY = HORROR_FLOOR_ELEVATION[opts.floor];
    // Right-shoulder vector perpendicular to mirror normal so she stands slightly off-center behind player's shoulder
    const rightX = -opts.normalZ;
    const rightZ = opts.normalX;

    // Step through distances behind the player using horrorWalkable so she ALWAYS spawns strictly INSIDE
    // the exact same room (e.g. never clips behind WC 2's south wall at z=9.0)!
    let gx = clampRoomX(opts.playerX + opts.normalX * 0.52);
    let gz = clampRoomZ(opts.playerZ + opts.normalZ * 0.52);
    let found = false;
    const tries: ReadonlyArray<[number, number]> = [
      [0.88, 0.14],
      [0.74, 0.12],
      [0.62, 0.08],
      [0.52, 0.04],
      [0.44, 0.0],
    ];
    for (const [backDist, sideOff] of tries) {
      const cx = clampRoomX(opts.playerX + opts.normalX * backDist + rightX * sideOff);
      const cz = clampRoomZ(opts.playerZ + opts.normalZ * backDist + rightZ * sideOff);
      if (horrorWalkable(opts.floor, cx, cz)) {
        gx = cx;
        gz = cz;
        found = true;
        break;
      }
    }
    if (!found) {
      // Fallback: anchor strictly along mirror normal just behind the player inside room bounds
      gx = clampRoomX(opts.playerX + opts.normalX * 0.48);
      gz = clampRoomZ(opts.playerZ + opts.normalZ * 0.48);
    }

    // Face directly INTO the mirror glass (-normalX, -normalZ) -> yaw = atan2(normalX, normalZ)!
    const gyaw = Math.atan2(opts.normalX, opts.normalZ);

    this.setRigSmileFace(this.mirrorRig, true, true);
    this.mirrorEntityGroup.position.set(gx, floorY + 0.04, gz);
    this.mirrorEntityGroup.rotation.set(0, gyaw, 0);
    this.mirrorEntityGroup.visible = true;
    // Sync mirrorRimPos directly in front of the ghost's face (towards mirror)
    this.mirrorRimPos.set(gx - opts.normalX * 0.56, floorY + 1.56, gz - opts.normalZ * 0.56);
    this.mirrorBehindUntilMs = performance.now() + (opts.durationMs ?? 5_800);
    this.mirrorOnTurnedAround = opts.onTurnedAround ?? null;
    return { x: gx, y: floorY + 1.55, z: gz };
  }

  public clearHaunts(): void {
    this.activeHaunt = null;
    this.hauntGroup.visible = false;
    this.hauntLaptop.visible = false;
    this.mirrorEntityGroup.visible = false;
    this.eyeGlowLight.intensity = 0;
    this.effectRimLight.intensity = 0;
    this.mirrorBehindUntilMs = 0;
    this.mirrorOnTurnedAround = null;
  }

  /** Smoothly translates the Vietnamese Red-Eyed Ghost along a real world-space path (ZERO treadmill motion!). */
  public startShowcasePath(opts: ShowcasePathOptions): void {
    const y = HORROR_FLOOR_ELEVATION[opts.floor];
    this.showcaseLock = true;
    this.showcasePath = { ...opts, startMs: performance.now() };
    this.currentPos.set(opts.fromX, y, opts.fromZ);
    this.targetPos.set(opts.fromX, y, opts.fromZ);
    this.prevRenderedPos.set(opts.fromX, y, opts.fromZ);
    const dx = opts.toX - opts.fromX;
    const dz = opts.toZ - opts.fromZ;
    const travelYaw =
      typeof opts.yaw === 'number' ? opts.yaw : Math.hypot(dx, dz) > 0.02 ? Math.atan2(-dx, -dz) : 0;
    this.currentYaw = travelYaw;
    this.targetYaw = travelYaw;
    const travelSpeed = Math.hypot(dx, dz) / Math.max(0.1, opts.durationMs / 1000);
    this.smoothedMoveSpeed = travelSpeed;
    this.lastSnap = {
      visible: true,
      floor: opts.floor,
      x: opts.fromX,
      y,
      z: opts.fromZ,
      yaw: travelYaw,
      state: opts.state ?? 'CHASE',
      speed: travelSpeed,
      enraged: Boolean(opts.enraged),
    };
    this.mainGroup.visible = true;
    this.mainGroup.position.copy(this.currentPos);
    this.mainGroup.rotation.y = this.currentYaw;
  }

  public forceShowcasePose(params: {
    main?: {
      floor: HorrorFloor;
      x: number;
      z: number;
      yaw: number;
      state?: HorrorMonsterSnapshot['state'];
      enraged?: boolean;
    };
    statue?: { floor: HorrorFloor; x: number; z: number; yaw: number };
    release?: boolean;
  }): void {
    this.showcasePath = null;
    if (params.release) {
      this.showcaseLock = false;
      this.mainGroup.visible = false;
      return;
    }
    this.showcaseLock = true;
    if (params.main) {
      const y = HORROR_FLOOR_ELEVATION[params.main.floor];
      this.currentPos.set(params.main.x, y, params.main.z);
      this.targetPos.copy(this.currentPos);
      this.prevRenderedPos.copy(this.currentPos);
      this.smoothedMoveSpeed = 0;
      this.currentYaw = params.main.yaw;
      this.targetYaw = params.main.yaw;
      this.lastSnap = {
        visible: true,
        floor: params.main.floor,
        x: params.main.x,
        y,
        z: params.main.z,
        yaw: params.main.yaw,
        state: params.main.state ?? 'PATROL',
        speed: 0,
        enraged: Boolean(params.main.enraged),
      };
      this.mainGroup.visible = true;
      this.mainGroup.position.copy(this.currentPos);
      this.mainGroup.rotation.y = this.currentYaw;
      if (this.mainRig) {
        this.poseDemonSkeleton(
          this.mainRig.bones,
          this.animClock,
          this.lastSnap.state,
          0,
          Boolean(this.lastSnap.enraged),
        );
      }
    }
  }

  public update(dtSec: number, camera: THREE.PerspectiveCamera, flashlightOn: boolean): void {
    const now = performance.now();
    this.animClock += dtSec;

    // Reset shared lights cleanly; active clone below claims them without allocating or toggling shader light count!
    this.eyeGlowLight.intensity = 0;
    this.effectRimLight.intensity = 0;

    // 1. Jumpscare close-up face lunge right in front of the camera!
    if (now < this.jumpscareActiveUntil && this.mainAsset) {
      this.tmpCamFwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
      this.tmpCamFwd.y = 0;
      if (this.tmpCamFwd.lengthSq() < 1e-4) this.tmpCamFwd.set(0, 0, -1);
      this.tmpCamFwd.normalize();

      const lungeDist = this.jumpscareMode === 'catch' ? 0.64 : 0.88;
      const jitterX = Math.sin(this.animClock * 56) * 0.028;
      const jitterY = Math.cos(this.animClock * 42) * 0.022;

      this.mainGroup.visible = true;
      this.mainGroup.position.set(
        camera.position.x + this.tmpCamFwd.x * lungeDist + jitterX,
        camera.position.y - 1.56 + jitterY,
        camera.position.z + this.tmpCamFwd.z * lungeDist,
      );
      this.mainGroup.rotation.y = Math.atan2(this.tmpCamFwd.x, this.tmpCamFwd.z);

      this.effectRimLight.color.setHex(0xd8e2f5);
      this.effectRimLight.distance = 2.8;
      this.effectRimLight.position.set(
        camera.position.x + this.tmpCamFwd.x * 0.25,
        camera.position.y + 0.04,
        camera.position.z + this.tmpCamFwd.z * 0.25,
      );
      this.effectRimLight.intensity = 1.15 + Math.sin(this.animClock * 48) * 0.35;
      if (this.mainRig) this.poseDemonSkeleton(this.mainRig.bones, this.animClock, 'CATCH', 0, true);
      return;
    }

    // 2a. Active smooth showcase movement path (real world displacement every frame!)
    if (this.showcasePath && this.lastSnap) {
      const sp = this.showcasePath;
      const tRaw = (now - sp.startMs) / Math.max(1, sp.durationMs);
      const t = Math.max(0, Math.min(1, tRaw));
      const y = HORROR_FLOOR_ELEVATION[sp.floor];
      const nx = sp.fromX + (sp.toX - sp.fromX) * t;
      const nz = sp.fromZ + (sp.toZ - sp.fromZ) * t;
      this.currentPos.set(nx, y, nz);
      this.targetPos.set(nx, y, nz);
      if (sp.faceCamera) {
        this.targetYaw = Math.atan2(-(camera.position.x - nx), -(camera.position.z - nz));
        this.currentYaw = this.targetYaw;
      } else if (typeof sp.yaw === 'number') {
        this.currentYaw = sp.yaw;
        this.targetYaw = sp.yaw;
      }
      const movingNow = t < 1;
      const speedNow = movingNow
        ? Math.hypot(sp.toX - sp.fromX, sp.toZ - sp.fromZ) / (sp.durationMs / 1000)
        : 0;
      this.lastSnap.x = nx;
      this.lastSnap.y = y;
      this.lastSnap.z = nz;
      this.lastSnap.speed = speedNow;
      if (t >= 1) {
        if (sp.hideOnEnd) {
          this.mainGroup.visible = false;
        }
        this.showcasePath = null;
      }
    }

    // 2b. Smooth server-authoritative Vietnamese Ghost transform & displacement-gated animation
    if (this.mainGroup.visible && this.lastSnap && this.mainRig) {
      if (!this.showcasePath) {
        const posAlpha = Math.min(1, dtSec * 12);
        this.currentPos.lerp(this.targetPos, posAlpha);
        let dYaw = this.targetYaw - this.currentYaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        this.currentYaw += dYaw * Math.min(1, dtSec * 12);
      }

      const disp = Math.hypot(
        this.currentPos.x - this.prevRenderedPos.x,
        this.currentPos.z - this.prevRenderedPos.z,
      );
      const instSpeed = dtSec > 0.0005 ? disp / dtSec : 0;
      this.smoothedMoveSpeed += (instSpeed - this.smoothedMoveSpeed) * Math.min(1, dtSec * 14);
      this.prevRenderedPos.copy(this.currentPos);

      const isEnraged = Boolean(this.lastSnap.enraged);
      const isActiveMotion = this.smoothedMoveSpeed > 0.14;
      const floatY =
        this.lastSnap.state === 'PEEKING' || this.lastSnap.state === 'POUNDING'
          ? 0
          : Math.sin(this.animClock * (isActiveMotion ? 8.4 : 2.6)) * (isActiveMotion ? 0.028 : 0.012);

      this.mainGroup.position.set(this.currentPos.x, this.currentPos.y + floatY, this.currentPos.z);
      this.mainGroup.rotation.y = this.currentYaw;

      this.poseDemonSkeleton(
        this.mainRig.bones,
        this.animClock,
        this.lastSnap.state,
        this.smoothedMoveSpeed,
        isEnraged,
      );
      this.updateCloneEyeGlow(
        this.mainRig,
        this.mainGroup,
        isEnraged,
        this.lastSnap.state === 'CHASE' ||
          this.lastSnap.state === 'POUNDING' ||
          this.lastSnap.state === 'PEEKING',
        true,
      );
      if (this.lastSnap.state === 'PEEKING' || this.lastSnap.state === 'FLEEING') {
        // Subtle cool silhouette rim light so the distant white-shroud watcher & fleeing dash stay crisp at 5-10m!
        const gFwdX = -Math.sin(this.currentYaw);
        const gFwdZ = -Math.cos(this.currentYaw);
        this.effectRimLight.color.setHex(0xcad8f2);
        this.effectRimLight.distance = 3.8;
        this.effectRimLight.position.set(
          this.currentPos.x + gFwdX * 0.65,
          this.currentPos.y + 1.38,
          this.currentPos.z + gFwdZ * 0.65,
        );
        this.effectRimLight.intensity = this.lastSnap.state === 'FLEEING' ? 1.85 : 1.55;
      }
    }

    // 3. Multi-behavior 3D Haunting Apparition (Unseen Dart, Desk Frustrated, WC/Room Typing -> Turn & Smile!)
    this.updateActiveHaunt(dtSec, now, camera, flashlightOn);

    // 4. Real 3D Ghost Entity standing physically BEHIND player in real 3D Reflector mirrors!
    this.updateMirrorBehind(now, camera);
  }

  private updateCloneEyeGlow(
    rig: GhostCloneRig,
    parentGroup: THREE.Group,
    enraged: boolean,
    intense: boolean,
    claimEyeLight: boolean,
  ): void {
    if (claimEyeLight && parentGroup.visible) {
      const baseInt = enraged ? 3.2 : intense ? 2.35 : 1.9;
      this.eyeGlowLight.intensity = baseInt + Math.sin(this.animClock * (enraged || intense ? 16 : 6)) * 0.4;
      this.eyeGlowLight.distance = enraged ? 6.8 : 5.6;
      if (rig.bones.head) {
        parentGroup.updateMatrixWorld(true);
        rig.bones.head.getWorldPosition(this.tmpWorldPos);
        const fwdX = -Math.sin(parentGroup.rotation.y) * 0.28;
        const fwdZ = -Math.cos(parentGroup.rotation.y) * 0.28;
        this.eyeGlowLight.position.set(
          this.tmpWorldPos.x + fwdX,
          this.tmpWorldPos.y + 0.14,
          this.tmpWorldPos.z + fwdZ,
        );
      }
    }
    const eyeScale = enraged ? 0.074 + Math.sin(this.animClock * 16) * 0.008 : intense ? 0.066 : 0.058;
    for (const sp of rig.eyeSprites) {
      sp.scale.set(eyeScale, eyeScale * 0.84, 1);
    }
  }

  private updateActiveHaunt(
    dtSec: number,
    now: number,
    camera: THREE.PerspectiveCamera,
    flashlightOn: boolean,
  ): void {
    const h = this.activeHaunt;
    if (!h || !this.hauntRig) {
      return;
    }

    const baseY = HORROR_FLOOR_ELEVATION[h.opts.floor];
    const hFwdX = -Math.sin(h.curYaw);
    const hFwdZ = -Math.cos(h.curYaw);
    const claimEyeLight = this.eyeGlowLight.intensity <= 0.01;
    if (this.effectRimLight.intensity <= 0.01) {
      this.effectRimLight.color.setHex(
        this.hauntLaptop.visible && h.phase !== 'TURN_SMILE' ? 0x9fd8ff : 0xd2dce8,
      );
      this.effectRimLight.distance = 3.2;
      this.effectRimLight.position.set(h.curX + hFwdX * 0.45, baseY + 1.32, h.curZ + hFwdZ * 0.45);
      this.effectRimLight.intensity =
        h.phase === 'TURN_SMILE' ? 2.85 : h.opts.mode === 'DESK_FRUSTRATED' ? 1.45 : 1.25;
    }

    this.tmpCamFwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    this.tmpCamFlat.set(this.tmpCamFwd.x, 0, this.tmpCamFwd.z);
    if (this.tmpCamFlat.lengthSq() > 1e-4) this.tmpCamFlat.normalize();

    const toHauntX = h.curX - camera.position.x;
    const toHauntZ = h.curZ - camera.position.z;
    const dist = Math.hypot(toHauntX, toHauntZ);
    const dot = dist > 0.05 ? (toHauntX * this.tmpCamFlat.x + toHauntZ * this.tmpCamFlat.z) / dist : 0;

    if (h.phase === 'WAITING_SPOT') {
      if (now >= h.expiresAtMs) {
        this.clearHauntOnly();
        return;
      }

      const pose: GhostPoseState =
        h.opts.mode === 'DESK_FRUSTRATED'
          ? 'DESK_FRUSTRATED'
          : h.opts.mode === 'WC_TYPING' || h.opts.mode === 'ROOM_TYPING'
            ? 'TYPING_LAPTOP'
            : 'PEEKING';
      this.poseDemonSkeleton(this.hauntRig.bones, this.animClock, pose, 0, false);
      this.updateCloneEyeGlow(this.hauntRig, this.hauntGroup, false, pose !== 'PEEKING', claimEyeLight);

      // Player spots the distant apparition OR steps within minimum standoff -> immediately flee away!
      const gazeDotThresh =
        h.opts.mode === 'UNSEEN_DART'
          ? Math.cos((HORROR_CONFIG.haunts.f1PeekSpotFovDeg * Math.PI) / 180)
          : flashlightOn
            ? 0.72
            : 0.78;
      const maxSpotDist = h.opts.mode === 'UNSEEN_DART' ? HORROR_CONFIG.haunts.f1PeekMaxDist : 8.2;
      const tooClose = h.opts.mode === 'UNSEEN_DART' && dist <= HORROR_CONFIG.haunts.f1PeekRetreatDist;
      if (tooClose || (dist < maxSpotDist && dot > gazeDotThresh)) {
        h.phase = 'FREEZE';
        h.phaseStartMs = now;
        h.startTurnYaw = h.curYaw;
        h.targetTurnYaw = Math.atan2(-(camera.position.x - h.curX), -(camera.position.z - h.curZ));
        h.opts.onSpotted?.();
      }
      return;
    }

    if (h.phase === 'FREEZE') {
      const elapsed = now - h.phaseStartMs;
      const freezePose: GhostPoseState =
        h.opts.mode === 'UNSEEN_DART'
          ? 'PEEKING'
          : h.opts.mode === 'DESK_FRUSTRATED'
            ? 'DESK_FRUSTRATED'
            : 'TYPING_LAPTOP';
      this.poseDemonSkeleton(this.hauntRig.bones, this.animClock, freezePose, 0, false);
      this.updateCloneEyeGlow(this.hauntRig, this.hauntGroup, false, true, claimEyeLight);

      const freezeBeatMs = h.opts.mode === 'UNSEEN_DART' ? 140 : 300;
      if (elapsed >= freezeBeatMs) {
        if (h.opts.mode === 'UNSEEN_DART') {
          h.phase = 'FLEEING';
          h.phaseStartMs = now;
          h.fleeStartX = h.curX;
          h.fleeStartZ = h.curZ;
          // Guarantee flee target strictly moves AWAY from camera (never toward/past player!)
          const curDist = Math.hypot(h.curX - camera.position.x, h.curZ - camera.position.z);
          let fx = h.opts.fleeX;
          let fz = h.opts.fleeZ;
          if (
            typeof fx !== 'number' ||
            typeof fz !== 'number' ||
            Math.hypot(fx - camera.position.x, fz - camera.position.z) <= curDist + 0.25
          ) {
            const away = this.computeAwayFleeTarget(
              h.opts.floor,
              h.curX,
              h.curZ,
              camera.position.x,
              camera.position.z,
            );
            fx = away.x;
            fz = away.z;
            h.opts.fleeX = fx;
            h.opts.fleeZ = fz;
          }
          h.curYaw = Math.atan2(-(fx - h.curX), -(fz - h.curZ));
          this.hauntGroup.rotation.y = h.curYaw;
        } else {
          // Desk Frustrated / WC Typing / Floor 2 Room Typing -> slowly turn & GRIN at player!
          h.phase = 'TURN_SMILE';
          h.phaseStartMs = now;
          this.setRigSmileFace(this.hauntRig, true);
          h.opts.onSmileTurn?.();
        }
      }
      return;
    }

    if (h.phase === 'FLEEING') {
      const fx = h.opts.fleeX ?? clampRoomX(h.fleeStartX + 2.0);
      const fz = h.opts.fleeZ ?? clampRoomZ(h.fleeStartZ - 1.8);
      const totalDist = Math.max(0.5, Math.hypot(fx - h.fleeStartX, fz - h.fleeStartZ));
      const fleeDurMs = Math.max(
        480,
        Math.min(1_250, (totalDist / HORROR_CONFIG.haunts.f1PeekFleeSpeed) * 1_000),
      );
      const t = Math.min(1, (now - h.phaseStartMs) / fleeDurMs);
      h.curX = h.fleeStartX + (fx - h.fleeStartX) * t;
      h.curZ = h.fleeStartZ + (fz - h.fleeStartZ) * t;
      this.hauntGroup.position.set(h.curX, baseY + Math.sin(this.animClock * 11) * 0.03, h.curZ);
      this.hauntGroup.rotation.y = h.curYaw;
      this.poseDemonSkeleton(
        this.hauntRig.bones,
        this.animClock,
        'FLEEING',
        HORROR_CONFIG.haunts.f1PeekFleeSpeed,
        false,
      );
      this.updateCloneEyeGlow(this.hauntRig, this.hauntGroup, false, true, claimEyeLight);

      if (t >= 1) {
        const onVanished = h.opts.onVanished;
        this.clearHauntOnly();
        onVanished?.();
      }
      return;
    }

    if (h.phase === 'TURN_SMILE') {
      const elapsed = now - h.phaseStartMs;
      // Smoothly twist body & crooked neck straight toward the player over 420ms, then hold bone-chilling grin!
      const turnT = Math.min(1, elapsed / 420);
      const smoothT = turnT * turnT * (3 - 2 * turnT);
      let dYaw = h.targetTurnYaw - h.startTurnYaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      h.curYaw = h.startTurnYaw + dYaw * smoothT;
      this.hauntGroup.rotation.y = h.curYaw;
      // Keep laptop stationary on desk/lap relative to world? Keep it right beside her while she twists to smile!
      this.hauntLaptop.rotation.y = -dYaw * smoothT;
      this.poseDemonSkeleton(this.hauntRig.bones, this.animClock, 'TURN_SMILE', 0, true);
      this.updateCloneEyeGlow(this.hauntRig, this.hauntGroup, true, true, claimEyeLight);

      // Hold the sinister red-eyed smile for 3.2s (gives full dread before vanishing abruptly!)
      if (elapsed >= 3_200) {
        const onVanished = h.opts.onVanished;
        this.clearHauntOnly();
        onVanished?.();
      }
    }
    void dtSec;
  }

  private clearHauntOnly(): void {
    this.activeHaunt = null;
    this.hauntGroup.visible = false;
    this.hauntLaptop.visible = false;
    this.hauntLaptop.rotation.y = 0;
    this.setRigSmileFace(this.hauntRig, false);
  }

  private updateMirrorBehind(now: number, camera: THREE.PerspectiveCamera): void {
    if (!this.mirrorEntityGroup.visible || !this.mirrorRig) {
      return;
    }

    if (now >= this.mirrorBehindUntilMs) {
      this.mirrorEntityGroup.visible = false;
      this.setRigSmileFace(this.mirrorRig, false, false);
      this.mirrorBehindUntilMs = 0;
      this.mirrorOnTurnedAround = null;
      return;
    }

    // Animate eerie looming crooked-neck smile behind player's shoulder!
    this.poseDemonSkeleton(this.mirrorRig.bones, this.animClock, 'MIRROR_BEHIND', 0, true);
    this.updateCloneEyeGlow(
      this.mirrorRig,
      this.mirrorEntityGroup,
      true,
      true,
      this.eyeGlowLight.intensity <= 0.01,
    );
    this.effectRimLight.color.setHex(0xf2e4ee);
    this.effectRimLight.distance = 4.4;
    this.effectRimLight.position.copy(this.mirrorRimPos);
    this.effectRimLight.intensity = 5.2;

    // Check if player spun around to look behind their back -> INSTANT VANISH!
    this.tmpCamFwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    this.tmpCamFlat.set(this.tmpCamFwd.x, 0, this.tmpCamFwd.z);
    if (this.tmpCamFlat.lengthSq() > 1e-4) this.tmpCamFlat.normalize();
    const dx = this.mirrorEntityGroup.position.x - camera.position.x;
    const dz = this.mirrorEntityGroup.position.z - camera.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.1) {
      const dot = (dx * this.tmpCamFlat.x + dz * this.tmpCamFlat.z) / dist;
      if (dot > 0.36) {
        const cb = this.mirrorOnTurnedAround;
        this.mirrorEntityGroup.visible = false;
        this.setRigSmileFace(this.mirrorRig, false, false);
        this.mirrorBehindUntilMs = 0;
        this.mirrorOnTurnedAround = null;
        cb?.();
      }
    }
  }

  /**
   * Procedural 7-bone Vietnamese Ghost ("Quỷ Mắt Đỏ / Oán Linh Áo Dài Trắng") posture & animation.
   * Supports patrolling, chasing, pounding, corner-peeking, fleeing, seated desk head-clutching
   * ("vò đầu bứt tai"), seated laptop typing, slow turn-and-smile, and looming behind player in mirrors!
   */
  private poseDemonSkeleton(
    b: DemonRigBones,
    t: number,
    state: GhostPoseState,
    actualSpeed: number,
    enraged = false,
  ): void {
    const isMoving = actualSpeed > 0.14;
    const isSprinting = actualSpeed > 2.0;
    const strideFreq = enraged && isSprinting ? 11.8 : isSprinting ? 9.8 : 5.2;
    const strideAmp = isMoving ? Math.min(0.46, 0.12 + actualSpeed * 0.085) : 0;
    const phase = t * strideFreq;

    if (state === 'DESK_FRUSTRATED') {
      // Seated at computer desk furiously clutching & shaking head ("vò đầu bứt tai")!
      const shake = Math.sin(t * 14.5);
      const frantic = Math.cos(t * 19.2);
      if (b.hips) b.hips.rotation.set(0.08, shake * 0.05, 0);
      if (b.spine) b.spine.rotation.set(0.38 + Math.abs(shake) * 0.08, shake * 0.12, frantic * 0.06);
      if (b.head) b.head.rotation.set(0.28 + shake * 0.08, shake * 0.24, frantic * 0.18);
      if (b.armL && b.armR) {
        // Both arms lifted high & bent inward clutching temples/hair!
        b.armL.rotation.set(-2.35 + shake * 0.14, 0.38, -0.58 + frantic * 0.08);
        b.armR.rotation.set(-2.35 - shake * 0.14, -0.38, 0.58 - frantic * 0.08);
      }
      if (b.legL && b.legR) {
        b.legL.rotation.set(-1.28, 0, 0.06);
        b.legR.rotation.set(-1.28, 0, -0.06);
      }
      return;
    }

    if (state === 'TYPING_LAPTOP') {
      // Seated hunched over glowing laptop frantically typing keys!
      const tapL = Math.sin(t * 18.0) * 0.11;
      const tapR = Math.sin(t * 18.0 + 1.9) * 0.11;
      if (b.hips) b.hips.rotation.set(0.06, 0, 0);
      if (b.spine) b.spine.rotation.set(0.32 + Math.sin(t * 3.2) * 0.03, Math.sin(t * 2.1) * 0.04, 0.04);
      if (b.head) b.head.rotation.set(0.34, Math.sin(t * 2.6) * 0.06, 0.16);
      if (b.armL && b.armR) {
        b.armL.rotation.set(-0.98 + tapL, 0.22, -0.18);
        b.armR.rotation.set(-0.98 + tapR, -0.22, 0.18);
      }
      if (b.legL && b.legR) {
        b.legL.rotation.set(-1.28, 0, 0.05);
        b.legR.rotation.set(-1.28, 0, -0.05);
      }
      return;
    }

    if (state === 'TURN_SMILE') {
      // Seated, abruptly stops typing/clutching, twists crooked neck straight at player & grins!
      const eerieBreath = Math.sin(t * 4.2) * 0.03;
      if (b.hips) b.hips.rotation.set(0.04, 0, 0);
      if (b.spine) b.spine.rotation.set(0.08 + eerieBreath, 0, 0.08);
      if (b.head) b.head.rotation.set(-0.08, Math.sin(t * 3.4) * 0.06, 0.32 + Math.sin(t * 9) * 0.04);
      if (b.armL && b.armR) {
        // Slowly lowers claws forward onto lap/desk while staring smiling straight into your soul
        b.armL.rotation.set(-0.46, 0.12, -0.08);
        b.armR.rotation.set(-0.46, -0.12, 0.08);
      }
      if (b.legL && b.legR) {
        b.legL.rotation.set(-1.25, 0, 0.05);
        b.legR.rotation.set(-1.25, 0, -0.05);
      }
      return;
    }

    if (state === 'MIRROR_BEHIND') {
      // Looming eerily right over the player's shoulder inside the real 3D Reflector mirror!
      if (b.hips) b.hips.rotation.set(0, Math.sin(t * 1.6) * 0.03, 0);
      if (b.spine) b.spine.rotation.set(0.16 + Math.sin(t * 2.4) * 0.025, 0.06, -0.14);
      if (b.head) b.head.rotation.set(-0.06, 0.05, 0.34 + Math.sin(t * 3.1) * 0.04);
      if (b.armL && b.armR) {
        // One pale clawed hand raised near the player's shoulder!
        b.armL.rotation.set(-0.92 + Math.sin(t * 2.8) * 0.05, 0.24, -0.16);
        b.armR.rotation.set(-0.34, -0.08, 0.08);
      }
      if (b.legL && b.legR) {
        b.legL.rotation.set(0, 0, 0);
        b.legR.rotation.set(0, 0, 0);
      }
      return;
    }

    if (b.hips) {
      b.hips.rotation.set(
        0,
        Math.sin(phase) * (isMoving ? 0.07 : 0.015),
        Math.cos(phase) * (isMoving ? 0.045 : 0.01),
      );
    }

    if (b.spine) {
      if (state === 'PEEKING') {
        b.spine.rotation.set(0.12, 0.08, 0.36 + Math.sin(t * 2.1) * 0.04);
      } else if (state === 'POUNDING') {
        const slam = Math.pow(Math.max(0, Math.sin(t * 5.6)), 2);
        b.spine.rotation.set(0.16 + slam * 0.24, Math.sin(t * 11.2) * 0.07, 0.05);
      } else if (state === 'CATCH') {
        b.spine.rotation.set(0.16, Math.sin(t * 24) * 0.08, Math.cos(t * 20) * 0.07);
      } else if (state === 'CHASE' || state === 'FLEEING') {
        b.spine.rotation.set(0.24 + Math.sin(phase * 2) * 0.04, Math.sin(phase) * 0.09, 0.06);
      } else {
        b.spine.rotation.set(0.12 + Math.sin(t * 1.8) * 0.025, Math.sin(t * 1.2) * 0.04, 0.05);
      }
    }

    if (b.head) {
      const twitch = Math.sin(t * 17.5) > 0.93 ? (Math.sin(t * 43) > 0 ? 0.22 : -0.16) : 0;
      if (state === 'PEEKING') {
        b.head.rotation.set(-0.06, 0.06, 0.22 + Math.sin(t * 2.8) * 0.04);
      } else if (state === 'CATCH') {
        b.head.rotation.set(-0.08, Math.sin(t * 34) * 0.14, 0.24 + Math.cos(t * 30) * 0.18);
      } else if (state === 'POUNDING') {
        b.head.rotation.set(-0.06 + Math.sin(t * 5.6) * 0.12, 0, 0.22 + Math.sin(t * 11.2) * 0.08);
      } else {
        b.head.rotation.set(-0.08, Math.sin(t * 1.7) * 0.1, 0.26 + twitch);
      }
    }

    if (b.armL && b.armR) {
      if (state === 'POUNDING') {
        const hitL = Math.max(0, Math.sin(t * 5.6));
        const hitR = Math.max(0, Math.sin(t * 5.6 + 0.65));
        b.armL.rotation.set(-1.32 - hitL * 0.42, 0.12, 0.14 - hitL * 0.08);
        b.armR.rotation.set(-1.32 - hitR * 0.42, -0.12, -0.14 + hitR * 0.08);
      } else if (state === 'CHASE' || state === 'CATCH') {
        const claw = Math.sin(phase) * (isMoving ? 0.16 : 0.06);
        b.armL.rotation.set(-1.08 + claw, 0.24, -0.18);
        b.armR.rotation.set(-1.08 - claw, -0.24, 0.18);
      } else if (state === 'PEEKING') {
        b.armL.rotation.set(-0.78, 0.2, 0.14);
        b.armR.rotation.set(-0.14, 0, 0.05);
      } else if (state === 'FLEEING') {
        b.armL.rotation.set(-0.28 + Math.sin(phase) * 0.3, 0, -0.08);
        b.armR.rotation.set(-0.28 - Math.sin(phase) * 0.3, 0, 0.08);
      } else {
        const armSwing = Math.sin(phase) * (isMoving ? 0.2 : 0.04);
        b.armL.rotation.set(-0.26 - armSwing, 0.06, -0.05);
        b.armR.rotation.set(-0.26 + armSwing, -0.06, 0.05);
      }
    }

    if (b.legL && b.legR) {
      const stride = Math.sin(phase) * strideAmp;
      b.legL.rotation.set(stride, 0, 0);
      b.legR.rotation.set(-stride, 0, 0);
    }
  }

  public dispose(): void {
    this.scene.remove(this.mainGroup);
    this.scene.remove(this.hauntGroup);
    this.scene.remove(this.mirrorEntityGroup);
    this.scene.remove(this.eyeGlowLight);
    this.scene.remove(this.effectRimLight);
    this.eyeGlowLight.dispose();
    this.effectRimLight.dispose();
    this.mainGroup.clear();
    this.hauntGroup.clear();
    this.mirrorEntityGroup.clear();
    this.eyeGlowTex.dispose();
  }
}
