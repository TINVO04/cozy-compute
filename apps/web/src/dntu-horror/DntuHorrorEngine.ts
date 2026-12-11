import * as THREE from 'three';
import {
  DNTU_ACTS,
  DNTU_ALL_ROOM_IDS,
  DNTU_CUTSCENES,
  DNTU_DOOR_LOCKS,
  DNTU_ITEMS,
  DNTU_NOTES,
  DNTU_NPC_DIALOGUES,
  DNTU_PHONE_MESSAGES,
  DNTU_QUESTS,
  DNTU_ROOM_NAMES_VI,
  DNTU_SCARE_CATALOG,
  DNTU_WORLD_ANCHORS,
  getDntuQuest,
  type DntuActId,
  type DntuCutsceneId,
  type DntuEndingId,
  type DntuEntityKind,
  type DntuFloorId,
  type DntuInteractableAnchor,
  type DntuItemId,
  type DntuMinigameId,
  type DntuNpcId,
  type DntuQuestId,
  type DntuRoomId,
  type DntuSaveState,
  type DntuScareEventDef,
  type DntuVisualPreset,
  type DntuWeatherMood,
} from '@cozy/game-data';
import { HorrorAssetManager } from '../horror/assets';
import { HorrorFlashlight } from '../horror/flashlight';
import { HorrorPhoneViewModel } from '../horror/phone-viewmodel';
import { HorrorPostFx } from '../horror/postfx';
import { CollisionWorld, detectLocation } from '../tour/CollisionWorld';
import { FirstPersonController } from '../tour/FirstPersonController';
import { buildFloorGroup, type BuiltFloor } from '../tour/FloorBuilder';
import { stripFloorGeometryForCollision } from '../tour/TourEngine';
import {
  DEFAULT_EYE_HEIGHT,
  DEFAULT_FOV,
  DEFAULT_PLAYER_RADIUS,
  parseTourFloorChunk,
  type AabbCollider,
  type TourFloorSpec,
  type TourManifest,
  type TourPortalSpec,
} from '../tour/tour-types';
import { DntuAiDirector } from './DntuAiDirector';
import { DntuCharacterDirector } from './DntuCharacterDirector';
import { DntuCutsceneDirector, type ActiveCutsceneUiState } from './DntuCutsceneDirector';
import { DntuHorrorAudio } from './DntuHorrorAudio';
import { DntuHorrorSetDressing } from './DntuHorrorSetDressing';
import {
  DntuScareDirector,
  type DntuExternalScareSpec,
  type DntuScareChoreographyKind,
  type DntuScareFrameOutput,
} from './DntuScareDirector';

export interface DntuPromptTarget {
  id: string;
  labelVi: string;
  subVi?: string;
  locked?: boolean;
  kind: DntuInteractableAnchor['kind'] | 'portal';
  anchor?: DntuInteractableAnchor;
  portal?: TourPortalSpec;
  npcId?: DntuNpcId;
}

export interface DntuHudTelemetry {
  floorId: DntuFloorId;
  roomId: DntuRoomId;
  roomNameVi: string;
  act: DntuActId;
  questId: DntuQuestId;
  fps: number;
  flashlightOn: boolean;
  uvMode: boolean;
  uvUnlocked: boolean;
  batteryRatio: number;
  crouching: boolean;
  hiding: boolean;
  tension: number;
  aiBannerVi: string | null;
  prompt: DntuPromptTarget | null;
  pointerLocked: boolean;
  weatherMood: DntuWeatherMood;
  pose: { x: number; y: number; z: number; yaw: number; pitch: number };
}

export interface DntuNpcToast {
  npcId: DntuNpcId;
  name: string;
  roleVi: string;
  lineVi: string;
}

export interface DntuEngineCallbacks {
  onTelemetry: (t: DntuHudTelemetry) => void;
  onStateChange: (state: DntuSaveState, triggerAutoSave: boolean) => void;
  onCutsceneChange: (cs: ActiveCutsceneUiState | null) => void;
  onScareChange?: (scare: DntuScareFrameOutput) => void;
  onOpenMinigame: (id: DntuMinigameId) => void;
  onOpenNote: (noteId: string) => void;
  onNpcDialogue: (toast: DntuNpcToast | null) => void;
  onNotice: (text: string, tone?: 'info' | 'warn' | 'save' | 'danger') => void;
  onTriggerEnding: (endingId: DntuEndingId, state: DntuSaveState) => void;
  onTogglePhone: () => void;
  onTogglePause: () => void;
  onTransitionChange: (label: string | null) => void;
}

interface DynamicPropEntry {
  anchor: DntuInteractableAnchor;
  group: THREE.Group;
  ringMesh?: THREE.Mesh;
  beamMesh?: THREE.Mesh;
}

const FLOOR_MIN_QUEST_ORDER: Record<DntuFloorId, number> = {
  'khuon-vien-dntu': 0,
  'nt-khu-a': 2,
  'nt-thu-vien-c': 4,
  'nt-khu-g': 6,
  'nt-nha-f': 9,
  'nt-khoi-b': 12,
  'nt-ktx-d': 13,
};

const VALID_ROOM_SET = new Set<string>(DNTU_ALL_ROOM_IDS);

function mapGameDataScareToExternal(s: DntuScareEventDef): DntuExternalScareSpec {
  const kindToChoreo: Record<DntuScareEventDef['kind'], DntuScareChoreographyKind> = {
    face_lunge_grab: 'vr_mannequin_lunge',
    mirror_behind_turn: 'mirror_behind_apparition',
    turn_around_trap: 'rfid_alarm_trap',
    ceiling_drop_crawler: 'ceiling_crawler_drop',
    poltergeist_slam: 'flying_books_poltergeist',
    portrait_bleed_gaze: 'vanity_cursed_portrait',
    ghost_facetime_call: 'opac_facetime_hijack',
    window_hands_slam: 'bloody_glass_hands',
  };

  return {
    id: `story_${s.id}`,
    floorId: s.floorId,
    roomId: s.roomId,
    x: s.x,
    y: s.y,
    z: s.z,
    triggerRadius: s.triggerRadius,
    triggerMode: s.kind === 'portrait_bleed_gaze' ? 'proximity_or_gaze' : 'proximity',
    gazeDwellSec: s.kind === 'portrait_bleed_gaze' ? 0.35 : undefined,
    choreography: kindToChoreo[s.kind],
    durationSec: s.durationSec ?? 2.8,
    trauma: s.cameraShake ?? 0.86,
    fovPunchDeg: s.kind === 'face_lunge_grab' ? -11.5 : 8.5,
    flashPeak: s.flashBurst ?? 0.65,
    redSurgePeak: s.redSurge ?? 0.65,
    glitchPeak: s.kind === 'ghost_facetime_call' ? 0.92 : 0.62,
    bannerVi: s.whisperVi,
    primarySfx: s.soundId,
    secondarySfx:
      s.kind === 'face_lunge_grab'
        ? 'scare_shriek_violent'
        : s.kind === 'poltergeist_slam'
          ? 'scare_chair_crash'
          : s.kind === 'window_hands_slam'
            ? 'scare_glass_slam'
            : undefined,
    entityLunge: s.kind === 'face_lunge_grab' ? s.entityKind : undefined,
    armTurnTrapEntity:
      s.kind === 'turn_around_trap' || s.kind === 'mirror_behind_turn' ? s.entityKind : undefined,
    poltergeist: s.kind === 'poltergeist_slam',
    cursedPortrait: s.kind === 'portrait_bleed_gaze',
    ghostCallTranscriptVi: s.kind === 'ghost_facetime_call' ? s.whisperVi : undefined,
    minAct: s.minAct,
  };
}

function createDiagnosticConsoleTexture(label: string, accentHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#050811';
    ctx.fillRect(0, 0, 256, 160);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, 244, 148);

    // Oscilloscope / forensic telemetry waveform
    ctx.beginPath();
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 2.4;
    for (let x = 16; x <= 240; x += 6) {
      const y = 76 + Math.sin(x * 0.14) * 22 * Math.cos(x * 0.05);
      if (x === 16) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 15px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('DNTU FORENSIC · 13Hz', 128, 30);
    ctx.fillStyle = accentHex;
    ctx.font = 'bold 13px "Segoe UI", sans-serif';
    ctx.fillText(label.slice(0, 26), 128, 134);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    for (let y = 0; y < 160; y += 4) {
      ctx.fillRect(0, y, 256, 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createUvWallClueTexture(lines: string[]): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.strokeStyle = 'rgba(192, 132, 252, 0.55)';
    ctx.lineWidth = 5;
    ctx.setLineDash([18, 12]);
    ctx.strokeRect(36, 36, c.width - 72, c.height - 72);
    ctx.setLineDash([]);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#a855f7';
    ctx.shadowBlur = 22;

    lines.forEach((line, idx) => {
      const y = 136 + idx * 124;
      const isCode = idx === lines.length - 1;
      ctx.font = isCode
        ? '800 46px "Segoe UI", system-ui, sans-serif'
        : '700 44px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = isCode ? '#f5d0fe' : '#d8b4fe';
      ctx.fillText(line, c.width * 0.5, y, c.width - 110);
    });
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMirrorBloodSequenceTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#dc2626';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#fca5a5';
    ctx.font = '800 32px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('NHỊP CHÂN TRONG GƯƠNG · ĐỪNG NGOẢNH LẠI', 512, 54, c.width - 48);
    ctx.font = '900 116px "Segoe UI", system-ui, sans-serif';
    ctx.strokeStyle = '#1f0206';
    ctx.lineWidth = 10;
    ctx.strokeText('#6  #2  #5  #1  #4  #3', 512, 152, c.width - 40);
    ctx.fillStyle = '#ef4444';
    ctx.fillText('#6  #2  #5  #1  #4  #3', 512, 152, c.width - 40);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * High-contrast Moody Night PBR conversion (*White Day* / *Devotion* / *Outlast 2* calibration):
 * Preserves 100% of photographic DNTU architectural textures while keeping shadowed corners deep and
 * ominous so flickering overhead fluorescent tubes, wet puddle speculars, ritual altar candles,
 * hijacked CRT monitors, and the volumetric flashlight beam pop with dramatic horror contrast!
 */
function convertDntuFloorToNightPbr(
  group: THREE.Group,
  isOutdoor: boolean,
  floorBounds?: { minX: number; maxX: number; minZ: number; maxZ: number },
): THREE.Material[] {
  const allocated: THREE.Material[] = [];
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.name.startsWith('mirror_')) return;

    const oldMat = mesh.material;
    if (!(oldMat instanceof THREE.MeshBasicMaterial)) return;

    if (mesh.name.startsWith('sky_dome_') || mesh.name.includes('sky')) {
      const sky = new THREE.MeshBasicMaterial({
        map: oldMat.map,
        color: new THREE.Color(0x1b2f57),
        side: oldMat.side,
        fog: false,
      });
      mesh.material = sky;
      allocated.push(sky);
      oldMat.dispose();
      return;
    }

    let isExteriorWindow = false;
    if (!isOutdoor && floorBounds && oldMat.map && /^p\d+$/i.test(mesh.name)) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const bb = mesh.geometry.boundingBox;
      if (bb) {
        isExteriorWindow =
          bb.min.z > floorBounds.maxZ - 0.06 ||
          bb.max.x < floorBounds.minX + 0.042 ||
          bb.min.x > floorBounds.maxX - 0.042;
      }
    }

    const isSignOrScreen = /sign|led|screen|board|monitor|lamp|logo|banner|portal/i.test(mesh.name);
    const baseColor = isExteriorWindow
      ? new THREE.Color(0x162442)
      : oldMat.color.clone().multiplyScalar(isOutdoor ? 0.86 : 0.78);
    const std = new THREE.MeshStandardMaterial({
      map: oldMat.map,
      color: baseColor,
      emissive: isExteriorWindow
        ? new THREE.Color(0x0b162c)
        : isSignOrScreen
          ? new THREE.Color(0x36517d)
          : new THREE.Color(isOutdoor ? 0x111d34 : 0x0d1424),
      emissiveMap: oldMat.map ?? null,
      emissiveIntensity: isExteriorWindow ? 0.08 : isSignOrScreen ? 0.85 : isOutdoor ? 0.24 : 0.16,
      vertexColors: oldMat.vertexColors,
      side: oldMat.side,
      transparent: oldMat.transparent,
      opacity: oldMat.opacity,
      alphaTest: oldMat.alphaTest,
      depthWrite: oldMat.depthWrite,
      polygonOffset: oldMat.polygonOffset,
      polygonOffsetFactor: oldMat.polygonOffsetFactor,
      polygonOffsetUnits: oldMat.polygonOffsetUnits,
      roughness: isExteriorWindow ? 0.18 : oldMat.transparent ? 0.24 : 0.76,
      metalness: isExteriorWindow ? 0.28 : oldMat.transparent ? 0.16 : 0.06,
    });
    mesh.material = std;
    allocated.push(std);
    mesh.receiveShadow = !oldMat.transparent;
    mesh.castShadow = false;
    oldMat.dispose();
  });
  return allocated;
}

function disposeObject3DTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh || (o as THREE.LineSegments).isLineSegments) {
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m) continue;
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.emissiveMap?.dispose();
        m.dispose();
      }
    }
  });
}

export interface DntuHorrorDebugApi {
  getState: () => DntuSaveState;
  getTelemetry: () => DntuHudTelemetry;
  getGpuInfo: () => { geometries: number; textures: number; calls: number; triangles: number };
  getActiveCharacters: () => { npcs: DntuNpcId[]; entities: DntuEntityKind[] };
  teleport: (
    floorId: DntuFloorId,
    pose?: { x: number; y: number; z: number; yaw?: number; pitch?: number },
  ) => Promise<void>;
  setPoseDirect: (x: number, y: number, z: number, yaw: number, pitch: number) => void;
  setPhoneVmVisible: (visible: boolean) => void;
  setCamcorderCleanView: (clean: boolean) => void;
  setScaresEnabled: (enabled: boolean) => void;
  setQuest: (questId: DntuQuestId) => Promise<void>;
  setWeather: (mood: DntuWeatherMood) => void;
  setFlashlight: (on: boolean, uv?: boolean) => void;
  triggerCutscene: (id: DntuCutsceneId) => void;
  skipCutscene: () => void;
  triggerScare: (idOrKind: string) => string | null;
  triggerPoltergeistNow: () => void;
  triggerLungeNow: (kind?: DntuEntityKind, durationSec?: number) => void;
  setCursedPortraitNow: (active: boolean) => void;
  openMinigame: (id: DntuMinigameId) => void;
  solveCurrentMinigame: () => void;
  spawnShowcaseCharacters: () => Promise<void>;
  grantAllEvidenceAndUnlockAll: () => void;
  interactNearest: () => void;
}

declare global {
  interface Window {
    __DNTU_HORROR_DEBUG__?: DntuHorrorDebugApi;
  }
}

/**
 * Zero-Lag Sole-Scene 3D Psychological & Vietnamese Folk-Horror Engine for
 * "Học Kỳ Thứ 13 — Đêm Khóa Cổng DNTU".
 */
export class DntuHorrorEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: DntuEngineCallbacks;
  private readonly manifest: TourManifest;

  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly postFx: HorrorPostFx;
  private readonly flashlight: HorrorFlashlight;
  private readonly phoneVm: HorrorPhoneViewModel;
  private readonly assets: HorrorAssetManager;
  public readonly audio: DntuHorrorAudio;
  private readonly setDressing: DntuHorrorSetDressing;
  private readonly characters: DntuCharacterDirector;
  private readonly ai: DntuAiDirector;
  public readonly cutscenes: DntuCutsceneDirector;
  public readonly scares: DntuScareDirector;

  private readonly collision: CollisionWorld;
  private readonly controller: FirstPersonController;

  // Fixed global lights (NEVER recompiled across floor swaps!)
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly moonLight: THREE.DirectionalLight;
  private readonly roomFillA: THREE.PointLight;
  private readonly roomFillB: THREE.PointLight;

  // Active sole-scene floor state
  private readonly chunkSpecs = new Map<string, TourFloorSpec>();
  private readonly collisionSpecs = new Map<string, TourFloorSpec>();
  private activeFloorId: DntuFloorId = 'khuon-vien-dntu';
  private builtFloor: BuiltFloor | null = null;
  private convertedFloorMats: THREE.Material[] = [];
  private propsGroup: THREE.Group | null = null;
  private propEntries: DynamicPropEntry[] = [];
  private uvDecalMesh: THREE.Mesh | null = null;
  private rainLines: THREE.LineSegments | null = null;

  // Live campaign & gameplay state
  private saveState: DntuSaveState;
  private flashlightOn = true;
  private uvMode = false;
  private crouching = false;
  private hiding = false;
  private preHidePose: { x: number; y: number; z: number; yaw: number } | null = null;
  private paused = false;
  private modalOpen = false;
  private phoneOpen = false;
  private pendingQuestOnNoteClose: DntuQuestId | null = null;
  private phoneVmEnabled = true;
  private camcorderCleanView = false;
  private scaresEnabled = true;
  private visualPreset: DntuVisualPreset = 'realistic';
  private reducedFlashing = false;
  private lastNotifAtMs = -9999;

  // Loop & telemetry
  private rafId = 0;
  private lastFrameMs = 0;
  private lastTelemetryMs = 0;
  private lastScareUiKey = '';
  private fpsSamples = 0;
  private fpsWindowMs = 0;
  private measuredFps = 60;
  private playTimeAccum = 0;
  private footstepAccum = 0;
  private lightningFlash = 0;
  private shockFlash = 0;
  private catchRespawnTimer = 0;
  private tension = 0;
  private aiBannerVi: string | null = null;
  private nearestPrompt: DntuPromptTarget | null = null;
  private switchingFloor = false;
  private switchingPromise: Promise<void> | null = null;
  private cutsceneSessionToken = 0;
  private pendingSkipCutsceneToken: number | null = null;
  private suppressAutoCutsceneUntilMs = 0;
  private disposed = false;

  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpPlayerVec = new THREE.Vector3();
  private readonly savedCamPos = new THREE.Vector3();
  private readonly savedCamRot = new THREE.Euler();

  private constructor(
    container: HTMLElement,
    manifest: TourManifest,
    initialState: DntuSaveState,
    callbacks: DntuEngineCallbacks,
  ) {
    this.container = container;
    this.manifest = manifest;
    this.saveState = { ...initialState };
    this.callbacks = callbacks;

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'dntu-horror-canvas';
    this.container.appendChild(this.canvas);

    const w = Math.max(320, container.clientWidth || window.innerWidth);
    const h = Math.max(240, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(w, h, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.24;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#091022');
    this.camera = new THREE.PerspectiveCamera(DEFAULT_FOV, w / h, 0.1, 220);

    // Calibrated global night rig (shadowed corners + crisp flashlight & overhead flickering contrast!)
    this.hemiLight = new THREE.HemisphereLight(0x7aa2e0, 0x111829, 0.95);
    this.moonLight = new THREE.DirectionalLight(0xb8d4ff, 0.85);
    this.moonLight.position.set(42, 68, 30);
    this.roomFillA = new THREE.PointLight(0x7da6e8, 1.65, 52, 1.15);
    this.roomFillB = new THREE.PointLight(0x889ec8, 1.45, 48, 1.2);
    this.scene.add(this.hemiLight, this.moonLight, this.roomFillA, this.roomFillB);

    this.postFx = new HorrorPostFx(this.renderer, w, h, this.visualPreset);
    this.flashlight = new HorrorFlashlight(this.scene);
    this.flashlight.spotLight.distance = 36;
    this.flashlight.spotLight.angle = Math.PI / 3.35;
    this.flashlight.fillLight.distance = 12;
    this.phoneVm = new HorrorPhoneViewModel(w / h);
    this.assets = new HorrorAssetManager();
    this.audio = new DntuHorrorAudio();
    this.setDressing = new DntuHorrorSetDressing();
    this.characters = new DntuCharacterDirector(this.scene, this.assets);
    this.ai = new DntuAiDirector(this.characters, this.audio);
    this.cutscenes = new DntuCutsceneDirector(this.audio, this.characters);
    this.cutscenes.setUiListener((cs) => this.callbacks.onCutsceneChange(cs));

    const externalScares = DNTU_SCARE_CATALOG.map(mapGameDataScareToExternal);
    this.scares = new DntuScareDirector({
      scene: this.scene,
      audio: this.audio,
      assets: this.assets,
      externalSpecs: externalScares,
      reducedFlashing: this.reducedFlashing,
    });

    this.collision = new CollisionWorld({
      radius: DEFAULT_PLAYER_RADIUS,
      eyeHeight: DEFAULT_EYE_HEIGHT,
    });
    this.controller = new FirstPersonController(
      this.camera,
      this.canvas,
      this.collision,
      {
        onPointerLockChange: () => this.emitTelemetry(true),
        onToggleMenu: () => this.callbacks.onTogglePause(),
        onInteract: () => this.handleInteract(),
      },
      { walkSpeed: 4.8, sprintSpeed: 8.2 },
    );

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    this.canvas.addEventListener('click', this.handleCanvasClick);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  public static async create(
    container: HTMLElement,
    initialState: DntuSaveState,
    callbacks: DntuEngineCallbacks,
  ): Promise<DntuHorrorEngine> {
    const res = await fetch('/tour-dntu/manifest.json');
    if (!res.ok) throw new Error(`Không tải được bản đồ 3D DNTU (HTTP ${res.status})`);
    const manifest = (await res.json()) as TourManifest;
    const engine = new DntuHorrorEngine(container, manifest, initialState, callbacks);
    await engine.characters.prewarmJumpscareRig();
    await engine.mountFloor(initialState.floorId, initialState.pose);
    engine.applyWeatherMood(initialState.weatherMood);
    engine.startLoop();

    if (
      initialState.questId === 'q01_gate_radio' &&
      !initialState.seenCutscenes.includes('cs01_intro_curfew')
    ) {
      engine.playCutscene('cs01_intro_curfew');
    }

    engine.installDebugHook();
    return engine;
  }

  public unlockAudio(): void {
    void this.audio.unlock().then(() => {
      this.syncAmbientAudio();
    });
  }

  public setPhoneOpen(open: boolean): void {
    this.phoneOpen = open;
  }

  public onCloseNote(): void {
    const qid = this.pendingQuestOnNoteClose;
    if (qid) {
      this.pendingQuestOnNoteClose = null;
      if (this.saveState.questId === qid) {
        this.completeQuest(qid);
      }
    }
  }

  public dismissGhostCall(): void {
    this.scares.dismissGhostCall();
  }

  public setModalOpen(open: boolean): void {
    this.modalOpen = open;
    this.controller.setInputEnabled(!open && !this.paused && !this.cutscenes.isPlaying());
    if (open) {
      this.controller.exitPointerLock();
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.controller.setInputEnabled(!paused && !this.modalOpen && !this.cutscenes.isPlaying());
    if (paused) {
      this.controller.exitPointerLock();
    }
  }

  public setVisualPreset(preset: DntuVisualPreset): void {
    this.visualPreset = preset;
    this.postFx.setPreset(preset);
  }

  public setReducedFlashing(enabled: boolean): void {
    this.reducedFlashing = enabled;
    this.scares.setReducedFlashing(enabled);
  }

  public requestPointerLock(): void {
    if (!this.modalOpen && !this.paused && !this.cutscenes.isPlaying()) {
      this.controller.requestPointerLock();
    }
  }

  public getSaveState(): DntuSaveState {
    const p = this.controller.getPosition();
    return {
      ...this.saveState,
      floorId: this.activeFloorId,
      pose: {
        x: Math.round(p.x * 100) / 100,
        y: Math.round(p.y * 100) / 100,
        z: Math.round(p.z * 100) / 100,
        yaw: Math.round(this.controller.getYaw() * 1000) / 1000,
        pitch: Math.round(this.controller.getPitch() * 1000) / 1000,
      },
      batteryRatio: Math.round(this.saveState.batteryRatio * 1000) / 1000,
    };
  }

  private isFloorUnlocked(floorId: DntuFloorId): boolean {
    const curOrder = getDntuQuest(this.saveState.questId).order;
    const reqOrder = FLOOR_MIN_QUEST_ORDER[floorId] ?? 0;
    return curOrder >= reqOrder;
  }

  private async hydrateFloorSpec(floorId: DntuFloorId): Promise<TourFloorSpec> {
    const existing = this.chunkSpecs.get(floorId);
    if (existing) return existing;

    const entry = this.manifest.floors.find((f) => f.id === floorId);
    if (!entry) throw new Error(`Không tìm thấy dữ liệu tầng ${floorId}`);

    if (!entry.dataUrl) {
      this.chunkSpecs.set(floorId, entry);
      this.collisionSpecs.set(floorId, stripFloorGeometryForCollision(entry));
      return entry;
    }

    const res = await fetch(entry.dataUrl);
    if (!res.ok) throw new Error(`Không tải được chunk nội thất ${floorId}`);
    const payload = parseTourFloorChunk(await res.json());
    const hydrated: TourFloorSpec = {
      ...entry,
      rooms: payload.rooms,
      stairs: payload.stairs,
      colliders: payload.colliders,
      portals: payload.portals ?? entry.portals,
      animatedDoors: payload.animatedDoors ?? entry.animatedDoors,
      mirrors: payload.mirrors ?? entry.mirrors,
    };
    this.collisionSpecs.set(floorId, stripFloorGeometryForCollision(hydrated));
    return hydrated;
  }

  /** Sole-Scene GPU Floor Switch: disposes previous floor 100% cleanly before mounting new floor! */
  public async mountFloor(
    floorId: DntuFloorId,
    spawnPose?: { x: number; y: number; z: number; yaw?: number; pitch?: number },
    fromCutscene = false,
  ): Promise<void> {
    if (this.disposed) return;
    if (!fromCutscene) {
      this.cutsceneSessionToken += 1;
      this.pendingSkipCutsceneToken = null;
      if (this.cutscenes.isPlaying()) {
        this.cutscenes.abortSilent();
        this.controller.setInputEnabled(!this.modalOpen && !this.paused);
        this.camera.fov = DEFAULT_FOV;
        this.camera.updateProjectionMatrix();
      }
    }
    if (this.switchingPromise) {
      await this.switchingPromise;
      if (this.disposed) return;
    }
    this.switchingFloor = true;
    const runSwitch = async () => {
      const floorMeta = this.manifest.floors.find((f) => f.id === floorId);
      this.callbacks.onTransitionChange(floorMeta?.displayName ?? floorId);

      try {
        // 1. Dispose active floor GPU resources COMPLETELY (SetDressing & ScareProps FIRST!)
        this.exitHidingSilent();
        this.scares.clearFloorProps(this.scene);
        this.setDressing.dispose(this.scene);
        this.characters.clearFloor();
        this.ai.clearFloor();
        this.disposeDynamicProps();
        this.disposeRain();

        for (const m of this.convertedFloorMats) m.dispose();
        this.convertedFloorMats = [];
        if (this.builtFloor) {
          this.scene.remove(this.builtFloor.group);
          this.builtFloor.dispose();
          this.builtFloor = null;
        }

        // 2. Hydrate & build ONLY the target floor
        const spec = await this.hydrateFloorSpec(floorId);
        const isOutdoor = floorId === 'khuon-vien-dntu';

        const maxAniso = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
        const built = await buildFloorGroup(spec, maxAniso, undefined, {
          mirrorOptions: { maxTextureSize: 512, frameInterval: 2, maxDistance: 16 },
        });
        const floorBounds =
          !isOutdoor && spec.rooms.length > 0
            ? {
                minX: Math.min(...spec.rooms.map((r) => r.bounds.minX)),
                maxX: Math.max(...spec.rooms.map((r) => r.bounds.maxX)),
                minZ: Math.min(...spec.rooms.map((r) => r.bounds.minZ)),
                maxZ: Math.max(...spec.rooms.map((r) => r.bounds.maxZ)),
              }
            : undefined;
        this.convertedFloorMats = convertDntuFloorToNightPbr(built.group, isOutdoor, floorBounds);
        this.scene.add(built.group);
        this.builtFloor = built;
        this.activeFloorId = floorId;

        // 3. Configure collision & movement speeds
        const colSpec = this.collisionSpecs.get(floorId) ?? stripFloorGeometryForCollision(spec);
        this.collisionSpecs.set(floorId, colSpec);
        this.collision.setActiveFloors([colSpec]);
        if (isOutdoor) {
          this.controller.setMoveSpeeds(6.2, 10.4);
          this.camera.far = 230;
          this.camera.near = 0.14;
        } else {
          this.controller.setMoveSpeeds(2.8, 4.6);
          this.camera.far = 64;
          this.camera.near = 0.08;
        }
        this.camera.updateProjectionMatrix();

        // 4. Position subtle cool night room bounce fill lights (letting flickering tubes & flashlight dominate!)
        if (isOutdoor) {
          this.roomFillA.position.set(48, 18, 174);
          this.roomFillA.intensity = 2.3;
          this.roomFillB.position.set(48, 22, 85);
          this.roomFillB.intensity = 1.9;
        } else {
          const minX = Math.min(...spec.rooms.map((r) => r.bounds.minX));
          const maxX = Math.max(...spec.rooms.map((r) => r.bounds.maxX));
          const minZ = Math.min(...spec.rooms.map((r) => r.bounds.minZ));
          const maxZ = Math.max(...spec.rooms.map((r) => r.bounds.maxZ));
          const maxFloorY = Math.max(...spec.rooms.map((r) => r.bounds.floorY));
          const cx = (minX + maxX) * 0.5;
          const cz = (minZ + maxZ) * 0.5;
          this.roomFillA.position.set(cx, 2.9, cz);
          this.roomFillA.intensity = 1.65;
          this.roomFillB.position.set(cx, maxFloorY > 1 ? maxFloorY + 2.9 : 2.7, minZ + (maxZ - minZ) * 0.25);
          this.roomFillB.intensity = 1.45;
        }

        // 5. Place player at requested pose or floor default spawn
        if (spawnPose) {
          this.controller.setPose({
            x: spawnPose.x,
            y: spawnPose.y,
            z: spawnPose.z,
            yaw: spawnPose.yaw ?? 0,
            pitch: spawnPose.pitch ?? 0,
          });
        } else {
          this.controller.setSpawn(spec.spawn);
        }

        // 6. Build 3D horror set-dressing, diegetic interactables, rain, NPCs & Horror Entities
        this.buildFloorDynamicProps(floorId);
        if (isOutdoor) this.buildOutdoorRain();
        this.applyWeatherMood(this.saveState.weatherMood);

        await Promise.all([
          this.setDressing.buildForFloor(floorId, this.scene, built.group, this.assets),
          this.characters.syncFloorNpcs(floorId, this.saveState.act),
          this.ai.syncFloor(floorId, this.saveState.act),
        ]);
        this.refreshFloorCollision(floorId);
        this.ai.setCollisionWorld(this.collision);
        this.ai.setEntranceSafeZone(this.controller.getPosition());
        this.ai.grantGrace(3500);
        this.syncAmbientAudio();
        if (this.camcorderCleanView) {
          this.characters.setNameSpritesVisible(false);
          if (this.propsGroup) this.propsGroup.visible = false;
        }

        // Prewarm GPU textures, bone matrices & D3D11 MSAA HalfFloat PSO behind blackout curtain so first lunge has zero hitch!
        this.flashlight.update({
          camera: this.camera,
          dtSec: 0.016,
          hasFlashlight: true,
          on: true,
          batteryRatio: 1,
          moving: false,
          sprinting: false,
          reducedFlashing: true,
          scareInterference: 0,
        });
        this.characters.setJumpscareForceCompileVisible(true, this.camera);
        this.renderer.compile(this.scene, this.camera);
        this.postFx.render(this.scene, this.camera, {
          timeSec: 0,
          tension: 0,
          blackout: 1.0,
          flash: 0,
          reducedFlashing: true,
          whiteFade: 0,
          redSurge: 0,
          overlay: null,
        });
        this.characters.setJumpscareForceCompileVisible(false);

        this.updateLocationAndProgress(true, fromCutscene);
        this.emitTelemetry(true);
      } finally {
        this.switchingFloor = false;
        this.switchingPromise = null;
        this.callbacks.onTransitionChange(null);
      }
    };
    this.switchingPromise = runSwitch();
    await this.switchingPromise;
  }

  private refreshFloorCollision(floorId: DntuFloorId): void {
    const baseSpec = this.collisionSpecs.get(floorId);
    if (!baseSpec) return;

    const curOrder = getDntuQuest(this.saveState.questId).order;
    const extra: AabbCollider[] = [...this.setDressing.getCollidersForFloor(floorId)];

    for (const lk of DNTU_DOOR_LOCKS) {
      if (lk.floorId !== floorId) continue;
      const meetsQuest = lk.requiredQuestOrder === undefined || curOrder >= lk.requiredQuestOrder;
      const meetsItem = lk.requiredItem === undefined || this.saveState.inventory.includes(lk.requiredItem);
      const unlocked = this.saveState.unlockedDoors.includes(lk.id) || (meetsQuest && meetsItem);
      if (!unlocked) {
        const b = lk.bounds;
        extra.push({
          id: lk.id,
          minX: b.minX,
          maxX: b.maxX,
          minY: b.minY,
          maxY: b.maxY,
          minZ: b.minZ,
          maxZ: b.maxZ,
        });
      }
    }

    if (floorId === 'khuon-vien-dntu') {
      extra.push({
        id: 'gate2_chain_wall',
        minX: 86.25,
        maxX: 95.75,
        minY: 0,
        maxY: 4.5,
        minZ: 184.1,
        maxZ: 184.9,
      });
      if (curOrder >= 1) {
        extra.push({
          id: 'gate1_chain_wall',
          minX: 40.7,
          maxX: 55.2,
          minY: 0,
          maxY: 4.5,
          minZ: 184.1,
          maxZ: 184.9,
        });
      }
    }

    for (const entry of this.propEntries) {
      const a = entry.anchor;
      if (a.floorId !== floorId) continue;
      if (this.camcorderCleanView) {
        entry.group.visible = false;
        continue;
      }
      const questVisible =
        (a.minQuestOrder === undefined || curOrder >= a.minQuestOrder) &&
        (a.maxQuestOrder === undefined || curOrder <= a.maxQuestOrder);
      if (!questVisible) continue;

      if (a.kind === 'save_desk') {
        extra.push({
          id: `prop_${a.id}`,
          minX: a.x - 0.34,
          maxX: a.x + 0.34,
          minY: a.y,
          maxY: a.y + 1.0,
          minZ: a.z - 0.24,
          maxZ: a.z + 0.24,
        });
      } else if (a.kind === 'hide_spot' && a.id !== 'hide_khoi_b_wardrobe' && a.id !== 'hide_ktx_locker') {
        extra.push({
          id: `prop_${a.id}`,
          minX: a.x - 0.38,
          maxX: a.x + 0.38,
          minY: a.y,
          maxY: a.y + 1.88,
          minZ: a.z - 0.26,
          maxZ: a.z + 0.26,
        });
      }
    }

    this.collision.setActiveFloors([
      {
        ...baseSpec,
        colliders: [...baseSpec.colliders, ...extra],
      },
    ]);
  }

  private disposeDynamicProps(): void {
    if (this.propsGroup) {
      this.scene.remove(this.propsGroup);
      disposeObject3DTree(this.propsGroup);
      this.propsGroup = null;
    }
    this.propEntries = [];
    if (this.uvDecalMesh) {
      this.scene.remove(this.uvDecalMesh);
      this.uvDecalMesh.geometry.dispose();
      const mat = this.uvDecalMesh.material as THREE.MeshBasicMaterial;
      mat.map?.dispose();
      mat.dispose();
      this.uvDecalMesh = null;
    }
  }

  /**
   * Builds grounded, atmospheric diegetic 3D horror props for all campaign interactables
   * (replacing flat toy-like primitive shapes with weathered podiums, banker lamps, forensic CRT consoles,
   * blood-stamped dossiers, wooden evidence cases, and talisman-sealed wardrobe shelters).
   */
  private buildFloorDynamicProps(floorId: DntuFloorId): void {
    this.disposeDynamicProps();
    const g = new THREE.Group();
    g.name = `dntu_props_${floorId}`;
    const anchors = DNTU_WORLD_ANCHORS.filter((a) => a.floorId === floorId);

    for (const a of anchors) {
      const node = new THREE.Group();
      node.position.set(a.x, a.y, a.z);
      node.rotation.y = a.yaw ?? 0;
      const col = new THREE.Color(a.accentHex);

      // Subtle floor chalk/light interaction ring (hidden for NPC talk anchors so NPCs stand naturally)
      const ringGeo = new THREE.RingGeometry(0.3, 0.37, 24);
      const ringMat = new THREE.MeshBasicMaterial({
        color: col,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.42,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.025;
      ring.visible = a.kind !== 'npc_talk';
      node.add(ring);

      let beamMesh: THREE.Mesh | undefined;

      if (a.kind === 'save_desk') {
        // Dark Mahogany Night-Watch Podium + Open Red Roll-Call Ledger + Brass Banker's Lamp
        const woodMat = new THREE.MeshStandardMaterial({ color: 0x2d1b12, roughness: 0.76, metalness: 0.06 });
        const podium = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.86, 0.48), woodMat);
        podium.position.y = 0.43;
        const topTrim = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.04, 0.54), woodMat);
        topTrim.position.y = 0.87;

        const cover = new THREE.Mesh(
          new THREE.BoxGeometry(0.38, 0.03, 0.27),
          new THREE.MeshStandardMaterial({
            color: 0x7f1d1d,
            emissive: 0x450a0a,
            emissiveIntensity: 0.35,
            roughness: 0.52,
          }),
        );
        cover.position.set(-0.06, 0.905, 0.03);
        const pageL = new THREE.Mesh(
          new THREE.BoxGeometry(0.16, 0.015, 0.23),
          new THREE.MeshStandardMaterial({
            color: 0xfef3c7,
            emissive: 0xd97706,
            emissiveIntensity: 0.25,
            roughness: 0.8,
          }),
        );
        pageL.position.set(-0.145, 0.922, 0.03);
        const pageR = pageL.clone();
        pageR.position.set(0.025, 0.922, 0.03);

        const brassMat = new THREE.MeshStandardMaterial({
          color: 0xb45309,
          metalness: 0.82,
          roughness: 0.28,
        });
        const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.024, 0.26, 10), brassMat);
        lampStem.position.set(0.24, 1.02, -0.11);
        const lampShade = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055, 0.095, 0.08, 12, 1, true),
          new THREE.MeshStandardMaterial({
            color: 0xf59e0b,
            emissive: 0xfbbf24,
            emissiveIntensity: 1.45,
            side: THREE.DoubleSide,
          }),
        );
        lampShade.position.set(0.22, 1.15, -0.09);
        const bulb = new THREE.Mesh(
          new THREE.SphereGeometry(0.035, 10, 8),
          new THREE.MeshBasicMaterial({ color: 0xfef08a }),
        );
        bulb.position.set(0.22, 1.12, -0.09);
        node.add(podium, topTrim, cover, pageL, pageR, lampStem, lampShade, bulb);
      } else if (a.kind === 'minigame') {
        // Industrial Forensic Terminal Console + Angled Glowing Oscilloscope CRT Screen
        const cabinetMat = new THREE.MeshStandardMaterial({
          color: 0x131b2b,
          roughness: 0.56,
          metalness: 0.42,
        });
        const stand = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.96, 0.44), cabinetMat);
        stand.position.y = 0.48;
        const monitorBezel = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.34, 0.14), cabinetMat);
        monitorBezel.position.set(0, 1.13, 0.04);
        monitorBezel.rotation.x = -0.26;

        const screenTex = createDiagnosticConsoleTexture(a.promptVi, a.accentHex);
        const screenFace = new THREE.Mesh(
          new THREE.PlaneGeometry(0.44, 0.27),
          new THREE.MeshStandardMaterial({
            map: screenTex,
            emissiveMap: screenTex,
            emissive: new THREE.Color(0xffffff),
            emissiveIntensity: 1.35,
            roughness: 0.18,
          }),
        );
        screenFace.position.set(0, 1.14, 0.115);
        screenFace.rotation.x = -0.26;

        const kbTray = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.025, 0.16), cabinetMat);
        kbTray.position.set(0, 0.975, 0.18);
        kbTray.rotation.x = 0.12;
        node.add(stand, monitorBezel, screenFace, kbTray);
      } else if (a.kind === 'pickup') {
        // Grounded Wooden Evidence Crate + Velvet-Lined Tray + Metallic Forensic Artifact
        const crate = new THREE.Mesh(
          new THREE.BoxGeometry(0.44, 0.62, 0.36),
          new THREE.MeshStandardMaterial({ color: 0x292018, roughness: 0.85 }),
        );
        crate.position.y = 0.31;
        const tray = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, 0.04, 0.24),
          new THREE.MeshStandardMaterial({ color: 0x450a0a, roughness: 0.65 }),
        );
        tray.position.y = 0.64;
        const relic = new THREE.Mesh(
          new THREE.CylinderGeometry(0.065, 0.065, 0.035, 14),
          new THREE.MeshStandardMaterial({
            color: col,
            emissive: col,
            emissiveIntensity: 1.25,
            metalness: 0.78,
            roughness: 0.22,
          }),
        );
        relic.name = 'pickup_relic';
        relic.position.set(0, 0.68, 0);
        relic.rotation.x = 0.35;
        node.add(crate, tray, relic);
      } else if (a.kind === 'note') {
        // Low Stool + Weathered Clipboard Dossier + Vermilion Chu Sa Wax Seal
        const stool = new THREE.Mesh(
          new THREE.CylinderGeometry(0.22, 0.25, 0.56, 12),
          new THREE.MeshStandardMaterial({ color: 0x261c16, roughness: 0.84 }),
        );
        stool.position.y = 0.28;
        const board = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.018, 0.36),
          new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.74 }),
        );
        board.position.y = 0.57;
        board.rotation.y = 0.24;
        const paper = new THREE.Mesh(
          new THREE.BoxGeometry(0.23, 0.012, 0.3),
          new THREE.MeshStandardMaterial({
            color: 0xfef3c7,
            emissive: 0xd97706,
            emissiveIntensity: 0.42,
            roughness: 0.82,
          }),
        );
        paper.position.y = 0.582;
        paper.rotation.y = 0.24;
        const seal = new THREE.Mesh(
          new THREE.CylinderGeometry(0.035, 0.035, 0.014, 12),
          new THREE.MeshStandardMaterial({
            color: 0xdc2626,
            emissive: 0xb91c1c,
            emissiveIntensity: 0.85,
          }),
        );
        seal.position.set(0.05, 0.59, 0.07);
        node.add(stool, board, paper, seal);
      } else if (a.kind === 'hide_spot') {
        // Physical Dark Steel/Wood Wardrobe Shelter Cabinet with Hanging Yellow Bùa Chu Sa Seal
        const builtInCabinet = a.id === 'hide_khoi_b_wardrobe' || a.id === 'hide_ktx_locker';
        if (!builtInCabinet) {
          const lockerMat = new THREE.MeshStandardMaterial({
            color: 0x1b2432,
            roughness: 0.62,
            metalness: 0.38,
            side: THREE.DoubleSide,
          });
          const frame = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.88, 0.54), lockerMat);
          frame.position.set(0, 0.94, -0.18);
          node.add(frame);
        }
        const zFace = builtInCabinet ? 0.02 : 0.1;
        const doorCrack = new THREE.Mesh(
          new THREE.BoxGeometry(0.03, 1.64, 0.035),
          new THREE.MeshStandardMaterial({
            color: 0x064e3b,
            emissive: 0x10b981,
            emissiveIntensity: 0.75,
          }),
        );
        doorCrack.position.set(0, 0.94, zFace);
        const talismanSeal = new THREE.Mesh(
          new THREE.PlaneGeometry(0.09, 0.24),
          new THREE.MeshStandardMaterial({
            color: 0xfacc15,
            emissive: 0xb45309,
            emissiveIntensity: 0.55,
            side: THREE.DoubleSide,
          }),
        );
        talismanSeal.position.set(0.14, 1.32, zFace + 0.006);
        talismanSeal.rotation.z = -0.12;
        node.add(doorCrack, talismanSeal);
      } else if (a.kind === 'spotlight_tower') {
        const tower = new THREE.Mesh(
          new THREE.BoxGeometry(0.65, 1.55, 0.65),
          new THREE.MeshStandardMaterial({
            color: 0x283548,
            emissive: 0xfef08a,
            emissiveIntensity: 0.28,
            metalness: 0.45,
            roughness: 0.5,
          }),
        );
        tower.position.y = 0.775;
        const mast = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055, 0.075, 2.5, 10),
          new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.35 }),
        );
        mast.position.y = 2.65;
        const lampHead = new THREE.Mesh(
          new THREE.BoxGeometry(0.52, 0.26, 0.32),
          new THREE.MeshStandardMaterial({
            color: 0x1e293b,
            emissive: 0xfef08a,
            emissiveIntensity: 1.35,
            metalness: 0.6,
            roughness: 0.3,
          }),
        );
        lampHead.position.y = 3.92;
        const beamGeo = new THREE.ConeGeometry(4.6, 3.85, 18, 1, true);
        const beamMat = new THREE.MeshBasicMaterial({
          color: 0xfef9c3,
          transparent: true,
          opacity: 0.11,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        beamMesh = new THREE.Mesh(beamGeo, beamMat);
        beamMesh.position.y = 1.93;
        beamMesh.visible = Boolean(a.spotlightId && this.saveState.litSpotlights.includes(a.spotlightId));
        node.add(tower, mast, lampHead, beamMesh);
      } else if (a.kind === 'final_podium') {
        const lectern = new THREE.Mesh(
          new THREE.BoxGeometry(0.76, 1.12, 0.52),
          new THREE.MeshStandardMaterial({
            color: 0x241012,
            emissive: col,
            emissiveIntensity: 0.06,
            roughness: 0.65,
          }),
        );
        lectern.position.y = 0.56;
        const candleMat = new THREE.MeshStandardMaterial({
          color: 0xdc2626,
          emissive: 0xf97316,
          emissiveIntensity: 1.4,
        });
        const cL = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.18, 10), candleMat);
        cL.position.set(-0.26, 1.21, 0);
        const cR = cL.clone();
        cR.position.set(0.26, 1.21, 0);
        node.add(lectern, cL, cR);
      } else if (a.kind === 'gate2_escape') {
        // Rusted Iron Gate Lock Post + Crossed Heavy Chains + Brass Curfew Padlock
        const ironMat = new THREE.MeshStandardMaterial({
          color: 0x27272a,
          metalness: 0.78,
          roughness: 0.42,
        });
        const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 1.35, 10), ironMat);
        postL.position.set(-0.28, 0.675, 0);
        const postR = postL.clone();
        postR.position.set(0.28, 0.675, 0);
        const chainA = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.68, 8), ironMat);
        chainA.position.set(0, 0.96, 0.02);
        chainA.rotation.z = 1.22;
        const chainB = chainA.clone();
        chainB.rotation.z = -1.22;
        const padlock = new THREE.Mesh(
          new THREE.BoxGeometry(0.11, 0.14, 0.05),
          new THREE.MeshStandardMaterial({
            color: 0xd97706,
            emissive: 0x92400e,
            emissiveIntensity: 0.75,
            metalness: 0.85,
            roughness: 0.25,
          }),
        );
        padlock.position.set(0, 0.9, 0.05);
        node.add(postL, postR, chainA, chainB, padlock);
      }

      g.add(node);
      this.propEntries.push({ anchor: a, group: node, ringMesh: ring, beamMesh });
    }

    if (floorId === 'nt-khu-g') {
      const mirrorClueTex = createMirrorBloodSequenceTexture();
      const mirrorClueMat = new THREE.MeshBasicMaterial({
        map: mirrorClueTex,
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
        fog: false,
        side: THREE.DoubleSide,
      });
      const mirrorClueMesh = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 1.95), mirrorClueMat);
      mirrorClueMesh.position.set(20.0, 2.38, 21.94);
      mirrorClueMesh.rotation.y = Math.PI;
      mirrorClueMesh.scale.x = -1;
      g.add(mirrorClueMesh);
    }

    this.scene.add(g);
    this.propsGroup = g;

    if (floorId === 'nt-khu-a') {
      const tex = createUvWallClueTexture([
        'LÊ NGỌC VY · MSSV K17-013',
        'KỆ SÁCH DEWEY: 004.678',
        '13/11/2019 · MÃ TỦ: 1311',
      ]);
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: this.uvMode ? 0.96 : 0.03,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 1.52), mat);
      mesh.position.set(5.5, 2.15, 0.074);
      this.scene.add(mesh);
      this.uvDecalMesh = mesh;
    } else if (floorId === 'nt-khoi-b') {
      const tex = createUvWallClueTexture([
        'HỒ SƠ TIỆC VIP · SUITE 501',
        'MÃ KÉT SẮT ĐẦU GIƯỜNG:',
        '2 0 1 9',
      ]);
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: this.uvMode ? 0.96 : 0.03,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.66), mat);
      mesh.position.set(21.932, 1.48, 7.5);
      mesh.rotation.y = -Math.PI * 0.5;
      this.scene.add(mesh);
      this.uvDecalMesh = mesh;
    }
  }

  private disposeRain(): void {
    if (this.rainLines) {
      this.scene.remove(this.rainLines);
      this.rainLines.geometry.dispose();
      (this.rainLines.material as THREE.Material).dispose();
      this.rainLines = null;
    }
  }

  private buildOutdoorRain(): void {
    this.disposeRain();
    const count = 720;
    const positions = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const rx = (Math.random() - 0.5) * 44;
      const ry = Math.random() * 18;
      const rz = (Math.random() - 0.5) * 44;
      positions[i * 6] = rx;
      positions[i * 6 + 1] = ry;
      positions[i * 6 + 2] = rz;
      positions[i * 6 + 3] = rx - 0.14;
      positions[i * 6 + 4] = ry - 0.8;
      positions[i * 6 + 5] = rz;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: this.saveState.weatherMood === 'red_storm' ? 0xfca5a5 : 0x93c5fd,
      transparent: true,
      opacity: 0.36,
    });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.frustumCulled = false;
    this.scene.add(this.rainLines);
  }

  public applyWeatherMood(mood: DntuWeatherMood): void {
    this.saveState.weatherMood = mood;
    const isOutdoor = this.activeFloorId === 'khuon-vien-dntu';

    if (mood === 'dawn_epilogue') {
      this.scene.background = new THREE.Color(isOutdoor ? '#d99a6c' : '#241f2c');
      this.scene.fog = new THREE.Fog(
        isOutdoor ? '#d99a6c' : '#241f2c',
        isOutdoor ? 32 : 12,
        isOutdoor ? 195 : 52,
      );
      this.hemiLight.color.setHex(0xffedd5);
      this.hemiLight.groundColor.setHex(0x453028);
      this.hemiLight.intensity = 1.08;
      this.moonLight.color.setHex(0xfdba74);
      this.moonLight.intensity = 1.05;
      if (this.rainLines) this.rainLines.visible = false;
    } else if (mood === 'red_storm') {
      this.scene.background = new THREE.Color(isOutdoor ? '#220710' : '#11050a');
      this.scene.fog = new THREE.Fog(
        isOutdoor ? '#260812' : '#13060c',
        isOutdoor ? 16 : 6.5,
        isOutdoor ? 132 : 42,
      );
      this.hemiLight.color.setHex(0xdc4c58);
      this.hemiLight.groundColor.setHex(0x18070e);
      this.hemiLight.intensity = isOutdoor ? 1.15 : 0.78;
      this.moonLight.color.setHex(0xfca5a5);
      this.moonLight.intensity = isOutdoor ? 0.95 : 0.45;
      if (this.rainLines) {
        this.rainLines.visible = true;
        (this.rainLines.material as THREE.LineBasicMaterial).color.setHex(0xfca5a5);
      }
    } else {
      // rain_curfew (moody wet midnight indigo — clear outdoor architecture + shadowy atmospheric rooms!)
      this.scene.background = new THREE.Color(isOutdoor ? '#0d1832' : '#080d1a');
      this.scene.fog = new THREE.Fog(
        isOutdoor ? '#101d3b' : '#090f1e',
        isOutdoor ? 22 : 7.5,
        isOutdoor ? 162 : 44,
      );
      this.hemiLight.color.setHex(0x7fa8e8);
      this.hemiLight.groundColor.setHex(0x11192b);
      this.hemiLight.intensity = isOutdoor ? 1.32 : 0.74;
      this.moonLight.color.setHex(0xc2d8ff);
      this.moonLight.intensity = isOutdoor ? 1.18 : 0.38;
      if (this.rainLines) {
        this.rainLines.visible = true;
        (this.rainLines.material as THREE.LineBasicMaterial).color.setHex(0x93c5fd);
      }
    }
  }

  private syncAmbientAudio(): void {
    const isOutdoor = this.activeFloorId === 'khuon-vien-dntu';
    const isDawn = this.saveState.weatherMood === 'dawn_epilogue';
    this.audio.setLoop('rain', 'ambient_rain', isOutdoor && !isDawn, { channel: 'ambient', volume: 0.34 });
    this.audio.setLoop('indoor', 'ambient_building', !isOutdoor && !isDawn, {
      channel: 'ambient',
      volume: 0.38,
    });
  }

  public playCutscene(id: DntuCutsceneId, onDone?: (choice?: DntuEndingId) => void): void {
    if (!this.saveState.seenCutscenes.includes(id)) {
      this.saveState.seenCutscenes = [...this.saveState.seenCutscenes, id];
    }
    const sessionToken = ++this.cutsceneSessionToken;
    this.controller.exitPointerLock();
    this.controller.setInputEnabled(false);
    const spec = DNTU_CUTSCENES[id];
    const prevFloor = this.activeFloorId;
    const savedPose = this.getSaveState().pose;
    const prevWeather = this.saveState.weatherMood;
    const isEndingCutscene =
      id === 'cs18_ending_burn_ledger' || id === 'cs19_ending_late_bell' || id === 'cs20_ending_proctor_13';

    const run = async () => {
      if (spec && spec.floorId !== this.activeFloorId) {
        await this.mountFloor(spec.floorId, undefined, true);
        if (this.disposed || sessionToken !== this.cutsceneSessionToken) return;
      }
      if (spec?.weatherOverride) {
        this.applyWeatherMood(spec.weatherOverride);
        this.syncAmbientAudio();
      }
      this.cutscenes.play(id, this.camera, (choice) => {
        void (async () => {
          if (this.disposed || sessionToken !== this.cutsceneSessionToken) return;
          if (choice) {
            this.camera.fov = DEFAULT_FOV;
            this.camera.updateProjectionMatrix();
            this.triggerEndingFlow(choice);
            return;
          }
          if (isEndingCutscene) {
            this.camera.fov = DEFAULT_FOV;
            this.camera.updateProjectionMatrix();
            onDone?.();
            return;
          }
          if (this.activeFloorId !== prevFloor) {
            await this.mountFloor(prevFloor, savedPose, true);
            if (this.disposed || sessionToken !== this.cutsceneSessionToken) return;
          }
          const restoredWeather: DntuWeatherMood =
            this.saveState.act >= 5 && prevWeather === 'rain_curfew' ? 'red_storm' : prevWeather;
          if (this.saveState.weatherMood !== restoredWeather) {
            this.applyWeatherMood(restoredWeather);
            this.syncAmbientAudio();
          }
          this.camera.fov = DEFAULT_FOV;
          this.camera.updateProjectionMatrix();
          this.controller.setPose(savedPose);
          this.controller.setInputEnabled(!this.modalOpen && !this.paused);
          onDone?.();
        })();
      });
      if (this.pendingSkipCutsceneToken === sessionToken) {
        this.pendingSkipCutsceneToken = null;
        this.cutscenes.skip();
      }
    };

    void run();
  }

  public completeMinigame(id: DntuMinigameId): void {
    if (!this.saveState.solvedMinigames.includes(id)) {
      this.saveState.solvedMinigames = [...this.saveState.solvedMinigames, id];
    }
    this.ai.grantGrace(3500);
    this.audio.playSound('door_unlock', { channel: 'sfx', volume: 0.9 });

    if (id === 'mg12_tv_broadcast_mixer' && this.saveState.litSpotlights.length < 3) {
      this.callbacks.onNotice(
        `Đã phát sóng băng DNTU News 2019! Hãy ra sân trường bật đủ 3/3 Dàn Đèn Pha (${this.saveState.litSpotlights.length}/3)!`,
        'save',
      );
      this.callbacks.onStateChange(this.getSaveState(), true);
      this.emitTelemetry(true);
      return;
    }

    const curQuest = getDntuQuest(this.saveState.questId);
    if (curQuest.minigameId === id) {
      this.completeQuest(curQuest.id);
    } else {
      const match = DNTU_QUESTS.find((q) => q.minigameId === id);
      if (match && match.order <= curQuest.order + 1) {
        this.completeQuest(match.id);
      } else {
        this.callbacks.onStateChange(this.getSaveState(), true);
      }
    }
  }

  private completeQuest(questId: DntuQuestId): void {
    const q = getDntuQuest(questId);

    const nextInv = new Set<DntuItemId>(this.saveState.inventory);
    for (const item of q.grantsItems ?? []) nextInv.add(item);
    this.saveState.inventory = Array.from(nextInv);
    if (nextInv.has('item_uv_lens')) this.saveState.uvUnlocked = true;

    if (q.grantsEvidence && !this.saveState.evidenceIds.includes(q.grantsEvidence)) {
      this.saveState.evidenceIds = [...this.saveState.evidenceIds, q.grantsEvidence];
      this.callbacks.onNotice(`Thu thập Chứng cứ K17 (${this.saveState.evidenceIds.length}/6)!`, 'save');
    }

    const nextDoors = new Set(this.saveState.unlockedDoors);
    for (const d of q.unlocksDoors ?? []) nextDoors.add(d);
    this.saveState.unlockedDoors = Array.from(nextDoors);

    if (questId === 'q01_gate_radio' && this.activeFloorId === 'khuon-vien-dntu') {
      const curPos = this.controller.getPosition();
      if (curPos.z > 183.0) {
        this.controller.setPose({
          x: curPos.x,
          y: curPos.y,
          z: 182.6,
          yaw: this.controller.getYaw(),
          pitch: this.controller.getPitch(),
        });
      }
    }

    if (q.nextQuestId) {
      const nextQ = getDntuQuest(q.nextQuestId);
      const prevAct = this.saveState.act;
      this.saveState.questId = nextQ.id;
      this.saveState.act = nextQ.act;
      this.saveState.lastCheckpointLabel = `${DNTU_ACTS[nextQ.act - 1]!.roman} · ${nextQ.title}`;
      this.lastNotifAtMs = performance.now();

      if (nextQ.act >= 5 && this.saveState.weatherMood === 'rain_curfew') {
        this.applyWeatherMood('red_storm');
      }
      if (nextQ.act !== prevAct) {
        void this.characters.syncFloorNpcs(this.activeFloorId, nextQ.act);
        void this.ai.syncFloor(this.activeFloorId, nextQ.act);
      }
      this.callbacks.onNotice(`Hoàn thành: ${q.title} → Tiếp theo: ${nextQ.title}`, 'info');
    }

    this.refreshFloorCollision(this.activeFloorId);
    this.callbacks.onStateChange(this.getSaveState(), true);
    this.emitTelemetry(true);

    if (q.onCompleteCutscene) {
      this.playCutscene(q.onCompleteCutscene);
    }
  }

  public triggerEndingFlow(endingId: DntuEndingId): void {
    const csId: DntuCutsceneId =
      endingId === 'burn_ledger'
        ? 'cs18_ending_burn_ledger'
        : endingId === 'late_bell'
          ? 'cs19_ending_late_bell'
          : 'cs20_ending_proctor_13';

    if (endingId === 'burn_ledger') {
      this.applyWeatherMood('dawn_epilogue');
    }
    this.playCutscene(csId, () => {
      this.callbacks.onTriggerEnding(endingId, this.getSaveState());
    });
  }

  private exitHidingSilent(): void {
    if (!this.hiding) return;
    this.hiding = false;
    this.audio.setHidingMuffled(false);
    if (this.preHidePose) {
      this.controller.setPose(this.preHidePose);
      this.preHidePose = null;
    }
  }

  public handleInteract(): void {
    if (this.modalOpen || this.paused) return;
    if (this.cutscenes.isPlaying()) {
      this.cutscenes.advanceBeat();
      return;
    }
    if (this.hiding) {
      this.exitHidingSilent();
      this.audio.playSound('locker_metal', { channel: 'sfx', volume: 0.7 });
      this.nearestPrompt = this.findNearestPrompt();
      this.emitTelemetry(true);
      this.callbacks.onNotice('Đã bước ra khỏi tủ ẩn nấp.', 'info');
      return;
    }

    const target = this.nearestPrompt;
    if (!target) return;

    if (target.kind === 'portal' && !target.portal && target.locked) {
      this.audio.playSound('door_locked', { channel: 'sfx', volume: 0.8 });
      this.callbacks.onNotice(target.subVi ?? 'Cửa phòng này đang bị khóa niêm phong!', 'warn');
      return;
    }

    if (target.kind === 'portal' && target.portal) {
      const destFloor = target.portal.targetFloorId as DntuFloorId;
      if (!this.isFloorUnlocked(destFloor)) {
        this.audio.playSound('door_locked', { channel: 'sfx', volume: 0.8 });
        this.callbacks.onNotice(
          target.subVi ?? 'Cửa khu vực này đang bị khóa bởi bùa niêm phong Học Kỳ 13!',
          'warn',
        );
        return;
      }
      this.audio.playSound('door_open', { channel: 'sfx', volume: 0.8 });
      void this.mountFloor(destFloor, {
        x: target.portal.targetSpawn.x,
        y: target.portal.targetSpawn.y,
        z: target.portal.targetSpawn.z,
        yaw: target.portal.targetSpawn.yaw,
        pitch: target.portal.targetSpawn.pitch,
      });
      return;
    }

    const a = target.anchor;
    if (!a && target.npcId) {
      const dlg = DNTU_NPC_DIALOGUES[target.npcId];
      const npc = this.characters.getNpcs().get(target.npcId);
      const pool = [dlg.greetingVi, ...dlg.linesVi];
      const line = pool[Math.min(pool.length - 1, Math.floor(this.saveState.act / 2))] ?? dlg.greetingVi;
      this.callbacks.onNpcDialogue({
        npcId: target.npcId,
        name: npc?.placement.name ?? target.labelVi,
        roleVi: npc?.placement.roleVi ?? 'Nhân vật DNTU',
        lineVi: line,
      });
      return;
    }
    if (!a) return;

    switch (a.kind) {
      case 'minigame': {
        if (a.minigameId) {
          this.audio.playSound('switch_click', { channel: 'ui', volume: 0.7 });
          if (a.cutsceneOnInteract && !this.saveState.seenCutscenes.includes(a.cutsceneOnInteract)) {
            this.playCutscene(a.cutsceneOnInteract, () => this.callbacks.onOpenMinigame(a.minigameId!));
          } else {
            this.callbacks.onOpenMinigame(a.minigameId);
          }
        }
        break;
      }
      case 'pickup': {
        if (a.itemId && !this.saveState.inventory.includes(a.itemId)) {
          this.saveState.inventory = [...this.saveState.inventory, a.itemId];
          if (a.itemId === 'item_uv_lens') {
            this.saveState.uvUnlocked = true;
            this.uvMode = true;
            this.flashlightOn = true;
            this.audio.playSound('dntu_uv_hum', { channel: 'sfx', volume: 0.9 });
          } else if (a.itemId === 'item_battery_pack') {
            this.saveState.batteryRatio = 1.0;
          }
          this.audio.playSound('pickup_keys', { channel: 'sfx', volume: 0.85 });
          this.callbacks.onNotice(`Đã nhặt: ${DNTU_ITEMS[a.itemId]?.name ?? a.itemId}`, 'save');
          // Classic Outlast / White Day turn-around ambush right after picking up a key story item indoors!
          if (this.activeFloorId !== 'khuon-vien-dntu' && a.itemId !== 'item_battery_pack') {
            const ambushKind: DntuEntityKind =
              this.activeFloorId === 'nt-nha-f'
                ? 'entity_vr_hollow'
                : this.activeFloorId === 'nt-khoi-b'
                  ? 'entity_faceless_guest'
                  : this.activeFloorId === 'nt-ktx-d'
                    ? 'entity_red_proctor'
                    : 'entity_ngoc_vy';
            this.scares.armTurnAroundTrap(ambushKind, this.controller.getYaw());
          }
        }
        if (a.questId && this.saveState.questId === a.questId) {
          this.completeQuest(a.questId);
        } else {
          this.callbacks.onStateChange(this.getSaveState(), true);
        }
        break;
      }
      case 'note': {
        if (a.noteId && DNTU_NOTES[a.noteId]) {
          const firstRead = !this.saveState.collectedNotes.includes(a.noteId);
          if (firstRead) {
            this.saveState.collectedNotes = [...this.saveState.collectedNotes, a.noteId];
          }
          this.audio.playSound('dntu_tape_play', { channel: 'sfx', volume: 0.75 });
          const note = DNTU_NOTES[a.noteId]!;
          if (note.voiceId) this.audio.playVoice(note.voiceId, 0.92);
          if (firstRead && this.activeFloorId !== 'khuon-vien-dntu') {
            this.scares.armTurnAroundTrap('entity_ngoc_vy', this.controller.getYaw());
          }
          if (a.questId && this.saveState.questId === a.questId) {
            this.pendingQuestOnNoteClose = a.questId;
          }
          this.callbacks.onOpenNote(a.noteId);
          this.callbacks.onStateChange(this.getSaveState(), true);
        }
        break;
      }
      case 'save_desk': {
        this.saveState.batteryRatio = 1.0;
        this.saveState.lastCheckpointLabel = `${DNTU_ACTS[this.saveState.act - 1]!.roman} · ${DNTU_ROOM_NAMES_VI[this.saveState.roomId]}`;
        this.audio.playSound('dntu_save_pen', { channel: 'ui', volume: 0.9 });
        this.callbacks.onStateChange(this.getSaveState(), true);
        this.callbacks.onNotice('Đã ký Sổ Điểm Danh Đỏ & sạc đầy Pin Đèn Pin (100%)!', 'save');
        break;
      }
      case 'hide_spot': {
        const cur = this.controller.getPosition();
        this.preHidePose = { x: cur.x, y: cur.y, z: cur.z, yaw: this.controller.getYaw() };
        this.hiding = true;
        this.flashlightOn = false;
        this.audio.playSound('locker_metal', { channel: 'sfx', volume: 0.8 });
        this.audio.setHidingMuffled(true);
        if (a.hidePose) {
          this.controller.setPose(a.hidePose);
        }
        this.nearestPrompt = this.findNearestPrompt();
        this.emitTelemetry(true);
        this.callbacks.onNotice('Đang nín thở ẩn nấp trong tủ — Nhấn [E] để bước ra.', 'info');
        break;
      }
      case 'npc_talk': {
        if (a.npcId) {
          const dlg = DNTU_NPC_DIALOGUES[a.npcId];
          const npc = this.characters.getNpcs().get(a.npcId);
          const pool = [dlg.greetingVi, ...dlg.linesVi];
          const line = pool[Math.min(pool.length - 1, Math.floor(this.saveState.act / 2))] ?? dlg.greetingVi;
          this.callbacks.onNpcDialogue({
            npcId: a.npcId,
            name: npc?.placement.name ?? a.promptVi,
            roleVi: npc?.placement.roleVi ?? 'Nhân vật DNTU',
            lineVi: line,
          });
          if (a.questId && this.saveState.questId === a.questId) {
            this.completeQuest(a.questId);
          }
          if (a.cutsceneOnInteract && !this.saveState.seenCutscenes.includes(a.cutsceneOnInteract)) {
            this.playCutscene(a.cutsceneOnInteract);
          }
        }
        break;
      }
      case 'spotlight_tower': {
        if (a.spotlightId && !this.saveState.litSpotlights.includes(a.spotlightId)) {
          this.saveState.litSpotlights = [...this.saveState.litSpotlights, a.spotlightId];
          this.audio.playSound('dntu_spotlight_boom', { channel: 'sfx', volume: 0.95 });
          this.lightningFlash = 0.65;
          const entry = this.propEntries.find((p) => p.anchor.id === a.id);
          if (entry?.beamMesh) entry.beamMesh.visible = true;
          const cnt = this.saveState.litSpotlights.length;
          const broadcastDone = this.saveState.solvedMinigames.includes('mg12_tv_broadcast_mixer');
          this.callbacks.onNotice(
            cnt >= 3
              ? broadcastDone
                ? 'Đã bật đủ 3/3 Dàn Đèn Pha & phát sóng DNTU News! Hội Trường Tầng 2 Khu G đã mở!'
                : 'Đã bật đủ 3/3 Dàn Đèn Pha! Hãy vào Trường Quay DNTU (Khu A) phát sóng băng DNTU News 2019!'
              : `Đã bật Dàn Đèn Pha (${cnt}/3) — Bóng tối đang lùi lại!`,
            'save',
          );
          if (cnt >= 3 && broadcastDone && this.saveState.questId === 'q17_khu_a_broadcast_storm') {
            this.completeQuest('q17_khu_a_broadcast_storm');
          } else {
            this.callbacks.onStateChange(this.getSaveState(), true);
          }
        }
        break;
      }
      case 'gate2_escape': {
        if (
          this.saveState.inventory.includes('item_gate2_bolt_cutter') ||
          getDntuQuest(this.saveState.questId).order >= 14
        ) {
          this.triggerEndingFlow('late_bell');
        } else {
          this.audio.playSound('door_locked', { channel: 'sfx', volume: 0.85 });
          this.callbacks.onNotice(
            'Cổng 2 bị xích sắt! Cần Kìm Cắt Khóa từ Bác Hùng ở Ký Túc Xá (Hồi V).',
            'warn',
          );
        }
        break;
      }
      case 'final_podium': {
        if (getDntuQuest(this.saveState.questId).order < 17) {
          this.callbacks.onNotice('Hội Trường Khu G đang tắt điện — Cần hoàn thành Hồi VI trước!', 'warn');
        } else {
          this.playCutscene('cs17_auditorium_confrontation');
        }
        break;
      }
    }
  }

  private findNearestPrompt(): DntuPromptTarget | null {
    if (this.hiding) {
      return {
        id: 'exit_hide',
        labelVi: 'Bước Ra Khỏi Chỗ Ẩn Nấp',
        subVi: 'Nhấn [E] để mở cửa tủ bước ra ngoài',
        kind: 'hide_spot',
      };
    }

    const pos = this.controller.getPosition();
    let best: DntuPromptTarget | null = null;
    let bestDist = Infinity;

    const curOrder = getDntuQuest(this.saveState.questId).order;

    for (const entry of this.propEntries) {
      const a = entry.anchor;
      if (a.kind === 'pickup' && a.itemId && this.saveState.inventory.includes(a.itemId)) {
        entry.group.visible = false;
        continue;
      }
      if (
        a.kind === 'spotlight_tower' &&
        a.spotlightId &&
        this.saveState.litSpotlights.includes(a.spotlightId)
      ) {
        if (entry.ringMesh) entry.ringMesh.visible = false;
        continue;
      }
      if (this.camcorderCleanView) {
        entry.group.visible = false;
        continue;
      }
      const questVisible =
        (a.minQuestOrder === undefined || curOrder >= a.minQuestOrder) &&
        (a.maxQuestOrder === undefined || curOrder <= a.maxQuestOrder);
      entry.group.visible = questVisible;
      if (!questVisible) continue;

      const d = Math.hypot(pos.x - a.x, pos.z - a.z);
      const dy = Math.abs(pos.y - a.y);
      if (d <= a.radius && dy <= 2.4 && d < bestDist) {
        bestDist = d;
        best = {
          id: a.id,
          labelVi: a.promptVi,
          kind: a.kind,
          anchor: a,
        };
      }
    }

    const floorSpec = this.collisionSpecs.get(this.activeFloorId);
    for (const p of floorSpec?.portals ?? []) {
      const b = p.triggerBounds;
      const dx = Math.max(b.minX - pos.x, 0, pos.x - b.maxX);
      const dz = Math.max(b.minZ - pos.z, 0, pos.z - b.maxZ);
      const distBox = Math.hypot(dx, dz);
      const cx = (b.minX + b.maxX) * 0.5;
      const cz = (b.minZ + b.maxZ) * 0.5;
      const dCenter = Math.hypot(pos.x - cx, pos.z - cz);
      const dy = Math.abs(pos.y - (b.minY ?? 0));
      const score = distBox + dCenter * 0.15;
      if (distBox <= 0.65 && dy <= 2.2 && score < bestDist) {
        const destFloor = p.targetFloorId as DntuFloorId;
        const unlocked = this.isFloorUnlocked(destFloor);
        const reqOrder = FLOOR_MIN_QUEST_ORDER[destFloor] ?? 0;
        const reqQuest = DNTU_QUESTS[reqOrder];
        bestDist = score;
        best = {
          id: p.id,
          labelVi: p.promptText ?? p.label ?? `Đi tới ${p.targetFloorId}`,
          subVi: unlocked
            ? 'Nhấn [E] để bước qua cửa'
            : `Khóa niêm phong đến: ${reqQuest?.title ?? 'Tiếp tục cốt truyện'}`,
          locked: !unlocked,
          kind: 'portal',
          portal: p,
        };
      }
    }

    for (const lk of DNTU_DOOR_LOCKS) {
      if (lk.floorId !== this.activeFloorId) continue;
      const meetsQuest = lk.requiredQuestOrder === undefined || curOrder >= lk.requiredQuestOrder;
      const meetsItem = lk.requiredItem === undefined || this.saveState.inventory.includes(lk.requiredItem);
      const unlocked = this.saveState.unlockedDoors.includes(lk.id) || (meetsQuest && meetsItem);
      if (unlocked) continue;
      const b = lk.bounds;
      const dx = Math.max(b.minX - pos.x, 0, pos.x - b.maxX);
      const dz = Math.max(b.minZ - pos.z, 0, pos.z - b.maxZ);
      const distBox = Math.hypot(dx, dz);
      const dy = Math.abs(pos.y - b.minY);
      if (distBox <= 1.15 && dy <= 1.8 && distBox < bestDist) {
        bestDist = distBox;
        best = {
          id: lk.id,
          labelVi: lk.label,
          subVi: lk.lockedHintVi,
          locked: true,
          kind: 'portal',
        };
      }
    }

    if (!best) {
      for (const [npcId, npc] of this.characters.getNpcs().entries()) {
        const d = Math.hypot(pos.x - npc.placement.x, pos.z - npc.placement.z);
        const dy = Math.abs(pos.y - npc.placement.y);
        if (d <= 2.35 && dy <= 1.6 && d < bestDist) {
          bestDist = d;
          best = {
            id: `npc_auto_${npcId}`,
            labelVi: `Trò chuyện với ${npc.placement.name}`,
            subVi: npc.placement.roleVi,
            kind: 'npc_talk',
            npcId,
          };
        }
      }
    }

    return best;
  }

  private updateLocationAndProgress(forceSave = false, suppressAutoCutscene = false): void {
    const pos = this.controller.getPosition();
    const loc = detectLocation(this.manifest, pos, this.activeFloorId);
    const detectedRoom = loc.roomId && VALID_ROOM_SET.has(loc.roomId) ? (loc.roomId as DntuRoomId) : null;
    if (detectedRoom && detectedRoom !== this.saveState.roomId) {
      this.saveState.roomId = detectedRoom;
      if (!this.saveState.visitedRooms.includes(detectedRoom)) {
        this.saveState.visitedRooms = [...this.saveState.visitedRooms, detectedRoom];
        forceSave = true;
      }
    }
    const curQ = getDntuQuest(this.saveState.questId);
    const suppressed = suppressAutoCutscene || performance.now() < this.suppressAutoCutsceneUntilMs;
    if (
      !suppressed &&
      curQ.onStartCutscene &&
      this.saveState.roomId === curQ.targetRoomId &&
      !this.cutscenes.isPlaying() &&
      !this.saveState.seenCutscenes.includes(curQ.onStartCutscene) &&
      !DNTU_CUTSCENES[curQ.onStartCutscene]?.moralChoice
    ) {
      this.playCutscene(curQ.onStartCutscene);
      forceSave = true;
    }
    if (forceSave) {
      this.callbacks.onStateChange(this.getSaveState(), true);
    }
  }

  private handleCanvasClick = (): void => {
    this.unlockAudio();
    if (this.cutscenes.isPlaying()) {
      this.cutscenes.advanceBeat();
      return;
    }
    if (!this.modalOpen && !this.paused) {
      this.controller.requestPointerLock();
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat) return;
    if (e.code === 'Escape') {
      if (this.cutscenes.isPlaying()) {
        this.cutscenes.skip();
      } else if (!this.modalOpen) {
        this.callbacks.onTogglePause();
      }
      return;
    }
    if (this.cutscenes.isPlaying()) {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        this.cutscenes.advanceBeat();
      }
      return;
    }
    if (this.modalOpen || this.paused) return;

    if (e.code === 'KeyF') {
      this.flashlightOn = !this.flashlightOn;
      this.audio.playSound('switch_click', { channel: 'ui', volume: 0.7 });
      this.emitTelemetry(true);
    } else if (e.code === 'KeyU') {
      if (!this.saveState.uvUnlocked) {
        this.callbacks.onNotice('Chưa có Ống kính Đèn UV! Hãy tìm tại Khu Đỗ Xe (Hồi I).', 'warn');
      } else {
        this.uvMode = !this.uvMode;
        if (this.uvMode) this.flashlightOn = true;
        this.audio.playSound('dntu_uv_hum', { channel: 'sfx', volume: 0.85 });
        this.emitTelemetry(true);
      }
    } else if (e.code === 'KeyP' || e.code === 'Tab') {
      e.preventDefault();
      this.callbacks.onTogglePhone();
    } else if (e.code === 'ControlLeft' || e.code === 'KeyC') {
      this.crouching = true;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'ControlLeft' || e.code === 'KeyC') {
      this.crouching = false;
    }
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(320, this.container.clientWidth || window.innerWidth);
    const h = Math.max(240, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.postFx.resize(w, h);
    this.phoneVm.resize(w, h);
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    } else if (!this.disposed && !this.rafId) {
      this.lastFrameMs = performance.now();
      this.rafId = requestAnimationFrame(this.tick);
    }
  };

  private startLoop(): void {
    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private tick = (nowMs: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);

    const dtSec = Math.min(0.1, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    this.fpsSamples += 1;
    this.fpsWindowMs += dtSec * 1000;
    if (this.fpsWindowMs >= 500) {
      this.measuredFps = Math.round((this.fpsSamples * 1000) / this.fpsWindowMs);
      this.fpsSamples = 0;
      this.fpsWindowMs = 0;
    }

    const inCutscene = this.cutscenes.isPlaying();
    let cutsceneRed = 0;
    let cutsceneWhite = 0;
    let cutsceneFlash = 0;
    let moved = false;

    if (inCutscene) {
      const fx = this.cutscenes.update(dtSec, this.camera);
      cutsceneRed = fx.redSurge;
      cutsceneWhite = fx.whiteFade;
      cutsceneFlash = fx.flash;
    } else if (!this.paused && !this.modalOpen) {
      this.playTimeAccum += dtSec;
      if (this.playTimeAccum >= 1) {
        const inc = Math.floor(this.playTimeAccum);
        this.saveState.playTimeSec += inc;
        this.playTimeAccum -= inc;
      }

      if (this.catchRespawnTimer > 0) {
        this.catchRespawnTimer -= dtSec;
        if (this.catchRespawnTimer <= 0) {
          const spec = this.collisionSpecs.get(this.activeFloorId);
          const safe = spec?.spawn ?? this.manifest.floors[0]!.spawn;
          this.controller.setSpawn(safe);
          this.callbacks.onStateChange(this.getSaveState(), true);
        }
      } else if (!this.hiding) {
        moved = this.controller.update(dtSec);
      }

      if (this.crouching && !this.hiding && this.catchRespawnTimer <= 0) {
        this.camera.position.y -= 0.44;
      }

      if (moved && !this.hiding) {
        this.footstepAccum += dtSec * (this.crouching ? 0.55 : 1.0);
        if (this.footstepAccum >= 0.46) {
          this.footstepAccum = 0;
          this.audio.playSound(this.crouching ? 'footstep_soft' : 'footstep_heavy', {
            channel: 'footsteps',
            volume: this.crouching ? 0.25 : 0.45,
          });
        }
      }

      if (this.flashlightOn) {
        this.saveState.batteryRatio = Math.max(0.1, this.saveState.batteryRatio - dtSec * 0.0018);
      }

      this.updateLocationAndProgress(false);
      this.nearestPrompt = this.findNearestPrompt();
    }

    // Animate diegetic world props & UV chalkboard decal
    const tSec = nowMs * 0.001;
    for (const entry of this.propEntries) {
      if (entry.ringMesh) {
        const s = 1 + 0.07 * Math.sin(tSec * 3.2);
        entry.ringMesh.scale.set(s, s, 1);
      }
      const relic = entry.group.getObjectByName('pickup_relic');
      if (relic) {
        relic.rotation.y = tSec * 1.1;
      }
    }
    if (this.uvDecalMesh) {
      const m = this.uvDecalMesh.material as THREE.MeshBasicMaterial;
      const targetOp = this.flashlightOn && this.uvMode ? 0.96 : 0.04;
      m.opacity += (targetOp - m.opacity) * Math.min(1, dtSec * 8);
    }

    // Update outdoor rain cylinder around camera
    if (this.rainLines && this.rainLines.visible) {
      this.rainLines.position.set(this.camera.position.x, 0, this.camera.position.z);
      const posAttr = this.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const fallSpeed = this.saveState.weatherMood === 'red_storm' ? 24 : 16;
      for (let i = 0; i < arr.length; i += 6) {
        arr[i + 1] = arr[i + 1]! - fallSpeed * dtSec;
        arr[i + 4] = arr[i + 4]! - fallSpeed * dtSec;
        if (arr[i + 1]! < -0.5) {
          const top = 16 + Math.random() * 4;
          arr[i + 1] = top;
          arr[i + 4] = top - 0.8;
        }
      }
      posAttr.needsUpdate = true;
    }

    if (this.saveState.weatherMood === 'red_storm' && !this.reducedFlashing && Math.random() < dtSec * 0.16) {
      this.lightningFlash = 0.52;
    }
    this.lightningFlash = Math.max(0, this.lightningFlash - dtSec * 1.8);
    this.shockFlash = Math.max(0, this.shockFlash - dtSec * 1.5);

    // Update NPCs, Cutscene Actors & 4 Unique Horror Entities
    const pPos = this.controller.getPosition();
    this.tmpPlayerVec.set(pPos.x, pPos.y, pPos.z);
    this.camera.getWorldDirection(this.tmpDir);

    const sprinting = moved && !this.hiding && !this.crouching && this.controller.isSprinting();
    this.characters.updateNpcs(dtSec, this.tmpPlayerVec);
    const aiRes = this.ai.update({
      dtSec,
      nowMs,
      playerPos: this.tmpPlayerVec,
      cameraDir: this.tmpDir,
      flashlightOn: this.flashlightOn,
      uvMode: this.uvMode,
      sprinting,
      crouching: this.crouching,
      hiding: this.hiding,
      difficulty: this.saveState.difficulty,
      paused: this.paused || this.modalOpen || inCutscene || this.catchRespawnTimer > 0,
    });
    this.tension += (aiRes.tension - this.tension) * Math.min(1, dtSec * 5);
    this.aiBannerVi = aiRes.statusBannerVi;

    if (aiRes.caughtBy && this.catchRespawnTimer <= 0) {
      this.saveState.caughtCount += 1;
      this.shockFlash = 0.95;
      this.catchRespawnTimer = 1.18;
      this.ai.grantGrace(4800);
      this.audio.playSound('scare_shriek_violent', { channel: 'monster', volume: 0.96 });
      this.audio.playSound('scare_neck_snap', { channel: 'sfx', volume: 0.88 });
      this.characters.triggerJumpscareLunge(aiRes.caughtBy, 1.25);
      this.setDressing.triggerPoltergeistBurst(pPos.x, pPos.y, pPos.z);
      this.callbacks.onNotice('Thực thể K17 đã tóm được bạn! Đang lùi về điểm an toàn...', 'danger');
    }

    // Update 28+ Multi-Floor Jumpscares & Psychological Haunts
    const scareOut = this.scares.update({
      dtSec,
      floorId: this.activeFloorId,
      camera: this.camera,
      nowMs,
      playerPos: pPos,
      cameraDir: this.tmpDir,
      playerYaw: this.controller.getYaw(),
      act: this.saveState.act,
      hiding: this.hiding,
      paused: !this.scaresEnabled || this.paused || this.modalOpen || inCutscene,
      reducedFlashing: this.reducedFlashing,
      scene: this.scene,
    });

    if (scareOut.triggerEntityLunge) {
      this.characters.triggerJumpscareLunge(scareOut.triggerEntityLunge, 1.38);
      this.audio.playSound('scare_shriek_violent', { channel: 'monster', volume: 0.92 });
    }
    if (scareOut.triggerPoltergeistAt) {
      this.setDressing.triggerPoltergeistBurst(
        scareOut.triggerPoltergeistAt[0],
        scareOut.triggerPoltergeistAt[1],
        scareOut.triggerPoltergeistAt[2],
      );
    }
    if (scareOut.cursedPortrait) {
      this.setDressing.setCursedPortraitActive(true);
    }

    // Emit scare HUD state to React whenever active or changed
    const scareKey = [
      scareOut.activeGhostCall?.callId ?? '',
      scareOut.activeGhostCall?.framePhase ?? '',
      Math.floor(scareOut.activeGhostCall?.elapsedSec ?? 0),
      scareOut.scareBannerVi ?? '',
      scareOut.cursedPortrait ? 1 : 0,
      Math.round(scareOut.glitchOverlay * 20),
      Math.round(scareOut.redSurge * 20),
    ].join('|');
    if (scareKey !== this.lastScareUiKey) {
      this.lastScareUiKey = scareKey;
      this.callbacks.onScareChange?.(scareOut);
    }

    // Save clean base camera transform before applying transient scare shake & FOV punch
    this.savedCamPos.copy(this.camera.position);
    this.savedCamRot.copy(this.camera.rotation);
    const savedFov = this.camera.fov;

    if (!inCutscene) {
      this.camera.position.x += scareOut.shakeX * 0.45;
      this.camera.position.y += scareOut.shakeY * 0.45;
      this.camera.rotation.x += scareOut.shakeY * 0.65;
      this.camera.rotation.y += scareOut.shakeX * 0.65;
      this.camera.rotation.z += scareOut.shakeRoll;
      const targetFov = Math.max(42, Math.min(92, DEFAULT_FOV + scareOut.fovDelta));
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = targetFov;
        this.camera.updateProjectionMatrix();
      }
    }

    // Position 0.52m Close-Up 3D Monster Face-Grab Rig right in front of the shaken camera lens!
    const lungeActive = this.characters.updateJumpscareRig(dtSec, this.camera);

    // Update 3D Horror Set-Dressing (flickering overhead tubes, wet specular floors, volumetric beam, dust, altars)
    const dressRes = this.setDressing.update(
      dtSec,
      tSec,
      this.camera,
      this.flashlightOn && !inCutscene,
      this.uvMode,
      Math.max(this.tension, lungeActive ? 1.0 : 0),
      this.reducedFlashing,
    );
    if (dressRes.electricalBuzzTrigger && !inCutscene && !this.paused) {
      this.audio.playSound('scare_fluorescent_pop', { channel: 'ambient', volume: 0.16 });
    }

    // Update Dual-Mode Flashlight (White vs Forensic UV Violet — stays ON as dramatic cinema key-light during cutscenes!)
    this.flashlight.spotLight.color.setHex(inCutscene ? 0xdbeafe : this.uvMode ? 0xa855f7 : 0xeef5ff);
    this.flashlight.fillLight.color.setHex(inCutscene ? 0x93c5fd : this.uvMode ? 0x7c3aed : 0xb2ccf0);
    this.flashlight.update({
      camera: this.camera,
      dtSec,
      hasFlashlight: true,
      on: this.flashlightOn || inCutscene,
      batteryRatio: inCutscene ? 0.92 : this.saveState.batteryRatio,
      moving: moved,
      sprinting,
      reducedFlashing: this.reducedFlashing,
      scareInterference: inCutscene ? 0.08 : Math.max(this.tension, scareOut.glitchOverlay * 0.8),
    });

    // Update First-Person 3D Handheld Smartphone ViewModel (depth-cleared overlay pass!)
    const curOrder = getDntuQuest(this.saveState.questId).order;
    const unlockedSms = DNTU_PHONE_MESSAGES.filter((m) => m.unlockQuestOrder <= curOrder);
    const latestSms = unlockedSms[unlockedSms.length - 1];
    const actDef = DNTU_ACTS[this.saveState.act - 1] ?? DNTU_ACTS[0]!;
    this.phoneVm.update({
      dtSec,
      nowMs,
      visible: this.phoneVmEnabled && !inCutscene && !this.hiding && !lungeActive,
      phoneOpen: this.phoneOpen,
      flashlightOn: this.flashlightOn,
      batteryRatio: this.saveState.batteryRatio,
      moving: moved,
      sprinting,
      crouching: this.crouching,
      reducedMotion: this.reducedFlashing,
      scareInterference: Math.max(this.tension, scareOut.glitchOverlay),
      flickerFactor: this.flashlightOn ? Math.min(1, this.flashlight.spotLight.intensity / 2.2) : 0,
      floor: 1,
      snapshot: null,
      unreadCount: unlockedSms.filter((m) => m.urgent).length,
      latestNotifTitle: latestSms?.sender ?? 'Khánh Linh (K20)',
      latestNotifPreview: latestSms?.text ?? 'Đừng bước qua vạch bùa đỏ Cổng 1...',
      lastNotifAtMs: this.lastNotifAtMs,
      customBrand: {
        clockText: actDef.clockLabel.slice(0, 5),
        carrierText: '📶 SÓNG NỘI BỘ DNTU · 13Hz',
        floorSubtitle: DNTU_ROOM_NAMES_VI[this.saveState.roomId] ?? this.activeFloorId,
        inboxHeader: '💬 TIN NHẮN HỌC KỲ 13',
        progressLabel: `📜 Chứng cứ K17: ${this.saveState.evidenceIds.length}/6`,
      },
    });

    // Render Sole-Scene + 3D Handheld Phone Overlay via HorrorPostFx
    const stormRed = this.saveState.weatherMood === 'red_storm' ? 0.32 : 0;
    this.postFx.render(this.scene, this.camera, {
      timeSec: tSec,
      tension: Math.max(this.tension, lungeActive ? 0.95 : 0),
      blackout: Math.max(this.hiding ? 0.45 : 0, scareOut.blackout),
      flash: Math.max(this.shockFlash, this.lightningFlash * 0.42, cutsceneFlash, scareOut.flash),
      reducedFlashing: this.reducedFlashing,
      whiteFade: cutsceneWhite,
      redSurge: Math.max(stormRed, cutsceneRed, scareOut.redSurge, lungeActive ? 0.72 : 0),
      overlay: this.phoneVm.isVisible() ? { scene: this.phoneVm.scene, camera: this.phoneVm.camera } : null,
    });

    // Restore clean unshaken camera transform so FirstPersonController yaw/pitch never drifts
    if (!inCutscene) {
      this.camera.position.copy(this.savedCamPos);
      this.camera.rotation.copy(this.savedCamRot);
      if (this.camera.fov !== savedFov) {
        this.camera.fov = savedFov;
        this.camera.updateProjectionMatrix();
      }
    }

    if (nowMs - this.lastTelemetryMs >= 160) {
      this.lastTelemetryMs = nowMs;
      this.emitTelemetry(false);
    }
  };

  private emitTelemetry(force: boolean): void {
    if (this.disposed && !force) return;
    const p = this.controller.getPosition();
    this.callbacks.onTelemetry({
      floorId: this.activeFloorId,
      roomId: this.saveState.roomId,
      roomNameVi: DNTU_ROOM_NAMES_VI[this.saveState.roomId] ?? this.saveState.roomId,
      act: this.saveState.act,
      questId: this.saveState.questId,
      fps: this.measuredFps,
      flashlightOn: this.flashlightOn,
      uvMode: this.uvMode,
      uvUnlocked: this.saveState.uvUnlocked,
      batteryRatio: this.saveState.batteryRatio,
      crouching: this.crouching,
      hiding: this.hiding,
      tension: this.tension,
      aiBannerVi: this.aiBannerVi,
      prompt: this.nearestPrompt,
      pointerLocked: this.controller.isPointerLocked(),
      weatherMood: this.saveState.weatherMood,
      pose: {
        x: Math.round(p.x * 100) / 100,
        y: Math.round(p.y * 100) / 100,
        z: Math.round(p.z * 100) / 100,
        yaw: Math.round(this.controller.getYaw() * 1000) / 1000,
        pitch: Math.round(this.controller.getPitch() * 1000) / 1000,
      },
    });
  }

  private installDebugHook(): void {
    window.__DNTU_HORROR_DEBUG__ = {
      getState: () => this.getSaveState(),
      getTelemetry: () => ({
        floorId: this.activeFloorId,
        roomId: this.saveState.roomId,
        roomNameVi: DNTU_ROOM_NAMES_VI[this.saveState.roomId] ?? this.saveState.roomId,
        act: this.saveState.act,
        questId: this.saveState.questId,
        fps: this.measuredFps,
        flashlightOn: this.flashlightOn,
        uvMode: this.uvMode,
        uvUnlocked: this.saveState.uvUnlocked,
        batteryRatio: this.saveState.batteryRatio,
        crouching: this.crouching,
        hiding: this.hiding,
        tension: this.tension,
        aiBannerVi: this.aiBannerVi,
        prompt: this.nearestPrompt,
        pointerLocked: this.controller.isPointerLocked(),
        weatherMood: this.saveState.weatherMood,
        pose: this.getSaveState().pose,
      }),
      getGpuInfo: () => ({
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
        calls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
      }),
      getActiveCharacters: () => ({
        npcs: Array.from(this.characters.getNpcs().keys()),
        entities: Array.from(this.characters.getEntities().keys()),
      }),
      teleport: async (floorId, pose) => {
        this.suppressAutoCutsceneUntilMs = performance.now() + 900;
        if (floorId !== this.activeFloorId) {
          await this.mountFloor(floorId, pose);
        } else if (pose) {
          this.controller.setPose(pose);
          this.updateLocationAndProgress(false, true);
          this.emitTelemetry(true);
        }
      },
      setPoseDirect: (x, y, z, yaw, pitch) => {
        this.controller.setPose({ x, y, z, yaw, pitch });
      },
      setPhoneVmVisible: (visible) => {
        this.phoneVmEnabled = visible;
      },
      setCamcorderCleanView: (clean) => {
        this.camcorderCleanView = clean;
        this.characters.setNameSpritesVisible(!clean);
        if (this.propsGroup) this.propsGroup.visible = !clean;
      },
      setScaresEnabled: (enabled) => {
        this.scaresEnabled = enabled;
        if (!enabled) {
          this.scares.resetRun(this.scene);
        }
      },
      setQuest: async (questId) => {
        const q = getDntuQuest(questId);
        this.saveState.questId = q.id;
        this.saveState.act = q.act;
        this.saveState.uvUnlocked = q.order >= 2;
        if (q.act >= 5) this.applyWeatherMood('red_storm');
        await Promise.all([
          this.characters.syncFloorNpcs(this.activeFloorId, q.act),
          this.ai.syncFloor(this.activeFloorId, q.act),
        ]);
        this.refreshFloorCollision(this.activeFloorId);
        this.callbacks.onStateChange(this.getSaveState(), true);
        this.emitTelemetry(true);
      },
      setWeather: (mood) => {
        this.applyWeatherMood(mood);
        this.emitTelemetry(true);
      },
      setFlashlight: (on, uv) => {
        this.flashlightOn = on;
        if (uv !== undefined) {
          this.saveState.uvUnlocked = true;
          this.uvMode = uv;
        }
        this.emitTelemetry(true);
      },
      triggerCutscene: (id) => {
        this.playCutscene(id);
      },
      skipCutscene: () => {
        if (this.cutscenes.isPlaying()) {
          this.cutscenes.skip();
        } else {
          this.pendingSkipCutsceneToken = this.cutsceneSessionToken;
        }
      },
      triggerScare: (idOrKind) => {
        if (this.cutscenes.isPlaying()) {
          this.cutsceneSessionToken += 1;
          this.cutscenes.abortSilent();
          this.controller.setInputEnabled(!this.modalOpen && !this.paused);
          this.camera.fov = DEFAULT_FOV;
          this.camera.updateProjectionMatrix();
        }
        return this.scares.triggerManualScare(idOrKind, this.scene);
      },
      triggerPoltergeistNow: () => {
        const p = this.controller.getPosition();
        this.setDressing.triggerPoltergeistBurst(p.x, p.y, p.z);
      },
      triggerLungeNow: (kind = 'entity_ngoc_vy', durationSec = 1.35) => {
        this.characters.triggerJumpscareLunge(kind, durationSec);
      },
      setCursedPortraitNow: (active) => {
        this.setDressing.setCursedPortraitActive(active);
      },
      openMinigame: (id) => {
        this.callbacks.onOpenMinigame(id);
      },
      solveCurrentMinigame: () => {
        const q = getDntuQuest(this.saveState.questId);
        if (q.minigameId) this.completeMinigame(q.minigameId);
      },
      spawnShowcaseCharacters: async () => {
        if (this.activeFloorId !== 'khuon-vien-dntu') {
          await this.mountFloor('khuon-vien-dntu', { x: 48, y: 0, z: 170.2, yaw: 0, pitch: 0.01 });
        } else {
          this.controller.setPose({ x: 48, y: 0, z: 170.2, yaw: 0, pitch: 0.01 });
        }
        const spawned = await Promise.all([
          this.characters.ensureEntity('entity_ngoc_vy', 'Oán Linh Lê Ngọc Vy', 45.7, 0, 166.4),
          this.characters.ensureEntity('entity_red_proctor', 'Giám Thị Điểm Danh Đỏ', 47.2, 0, 166.2),
          this.characters.ensureEntity('entity_vr_hollow', 'Thực Thể Rối Dây Thần Kinh VR', 48.8, 0, 166.2),
          this.characters.ensureEntity('entity_faceless_guest', 'Khách Tiệc Bù Nhìn Sứ', 50.3, 0, 166.4),
        ]);
        for (const ent of spawned) {
          if (!ent) continue;
          ent.root.rotation.y = 0;
          this.characters.animateEntity(ent, 0.12, {
            moving: false,
            chasing: false,
            frozen: false,
            opacity: 0.96,
          });
        }
      },
      grantAllEvidenceAndUnlockAll: () => {
        this.saveState.questId = 'q18_khu_g_final_hearing';
        this.saveState.act = 7;
        this.saveState.uvUnlocked = true;
        this.saveState.inventory = [
          'item_guard_radio',
          'item_uv_lens',
          'item_library_pass',
          'item_k17_student_card',
          'item_temp_ai_badge',
          'item_gym_stair_key',
          'item_nha_f_override',
          'item_3d_master_key',
          'item_bar_tonic_key',
          'item_khu_a_safe_code',
          'item_ktx_back_key',
          'item_dntu_news_tape_2019',
          'item_auditorium_master_pass',
          'item_gate2_bolt_cutter',
        ];
        this.saveState.evidenceIds = [
          'ev01_opac_deleted_roster',
          'ev02_khu_g_ai_logs',
          'ev03_vr_experiment_consent',
          'ev04_hotel_vip_ledger',
          'ev05_ngoc_vy_diary',
          'ev06_khai_disciplinary_file',
        ];
        this.saveState.unlockedDoors = DNTU_DOOR_LOCKS.map((d) => d.id);
        this.saveState.litSpotlights = ['spot_fountain', 'spot_stage', 'spot_innovation'];
        this.refreshFloorCollision(this.activeFloorId);
        this.callbacks.onStateChange(this.getSaveState(), true);
        this.emitTelemetry(true);
      },
      interactNearest: () => {
        this.nearestPrompt = this.findNearestPrompt();
        this.handleInteract();
      },
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    delete window.__DNTU_HORROR_DEBUG__;
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.canvas.removeEventListener('click', this.handleCanvasClick);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    this.controller.dispose();
    this.scares.dispose(this.scene);
    this.setDressing.dispose(this.scene);
    this.characters.dispose();
    this.disposeDynamicProps();
    this.disposeRain();
    for (const m of this.convertedFloorMats) m.dispose();
    this.convertedFloorMats = [];
    if (this.builtFloor) {
      this.scene.remove(this.builtFloor.group);
      this.builtFloor.dispose();
      this.builtFloor = null;
    }
    this.phoneVm.dispose();
    this.flashlight.dispose(this.scene);
    this.postFx.dispose();
    this.assets.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}
