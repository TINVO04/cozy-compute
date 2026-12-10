import * as THREE from 'three';
import {
  HORROR_FLOORS,
  HORROR_FLOOR_ELEVATION,
  HORROR_FLOOR_SLUGS,
  type HorrorCompleteSummary,
  type HorrorDoppelgangerTwinSide,
  type HorrorEndingKind,
  type HorrorFloor,
  type HorrorNotebookEntry,
  type HorrorQuickChatKind,
  type HorrorSnapshot,
  type HorrorVisualPreset,
} from '@cozy/game-data';
import { CollisionWorld } from '../tour/CollisionWorld';
import type { TourFloorSpec, TourManifest } from '../tour/tour-types';
import { HorrorAssetManager } from './assets';
import { HorrorAudioEngine, type HorrorSoundId } from './audio';
import { HorrorDoppelgangerView } from './doppelganger-view';
import { HorrorFlashlight } from './flashlight';
import { findBestHorrorInteraction, type InteractionPrompt } from './interaction';
import { HorrorMonsterView, type ShowcasePathOptions } from './monster-view';
import type { HorrorCaughtEvent, HorrorKeypadResultEvent, HorrorTransport } from './net-horror';
import { HorrorPlayerController } from './player-controller';
import { HorrorPhoneViewModel } from './phone-viewmodel';
import { HorrorPostFx } from './postfx';
import { HorrorScareRunner } from './scares/scare-runner';
import { HorrorTeammatesView } from './teammates-view';
import {
  buildHorrorFloor,
  updateFloor2CompassLabel,
  updateHorrorDoors,
  type HorrorBuiltFloor,
} from './world-builder';

export interface HorrorEngineCallbacks {
  onLoadingChange: (state: { loading: boolean; message: string; error: string | null }) => void;
  onSnapshot: (snap: HorrorSnapshot) => void;
  onPromptChange: (prompt: InteractionPrompt | null) => void;
  onToast: (message: string) => void;
  onWhisper: (message: string | null) => void;
  onPointerLockChange: (locked: boolean) => void;
  onPauseToggle: () => void;
  onNotebookToggle: () => void;
  onOpenPhoneTab?: (tab?: 'messages' | 'notes' | 'radar' | 'tools', open?: boolean) => void;
  onNotebookEntry: (entry: HorrorNotebookEntry, openReader: boolean) => void;
  onOpenKeypad: () => void;
  onKeypadResult: (res: HorrorKeypadResultEvent) => void;
  onInspectDoppelganger?: (side: HorrorDoppelgangerTwinSide) => void;
  onRunReset?: () => void;
  onCaught: (ev: HorrorCaughtEvent) => void;
  onEscaped: (summary: HorrorCompleteSummary) => void;
  onAbandoned: (reason: string) => void;
  onAdminFlag: (isAdmin: boolean) => void;
  onSpectateTargetChange?: (targetName: string | null) => void;
}

export interface HorrorDebugHandle {
  getState: () => {
    floor: HorrorFloor;
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    loadedFloors: HorrorFloor[];
    monstersLoaded: boolean;
    preset: HorrorVisualPreset;
    phase: string;
    flashlightOn: boolean;
    teammateCount: number;
    mirrorVisible: boolean;
    mirrorPos: [number, number, number];
    mirrorYaw: number;
    hauntPhase: string | null;
  };
  getGazeScareState: () => {
    triggeredMirrors: string[];
    triggeredPortraits: string[];
    activePortraitFlashes: string[];
    mirrorDwell: Record<string, number>;
    portraitDwell: Record<string, number>;
  };
  setPreset: (preset: HorrorVisualPreset) => void;
  setCameraPose: (floor: HorrorFloor, x: number, z: number, yaw: number, pitch?: number) => Promise<void>;
  setFlashlightPreview: (on: boolean) => void;
  showcaseMonsters: (opts: {
    main?: {
      floor: HorrorFloor;
      x: number;
      z: number;
      yaw: number;
      state?: 'PATROL' | 'PEEKING' | 'FLEEING' | 'POUNDING' | 'CHASE' | 'WORK' | 'CATCH';
      enraged?: boolean;
    };
    statue?: { floor: HorrorFloor; x: number; z: number; yaw: number };
    release?: boolean;
  }) => void;
  animateShowcaseMonster: (opts: ShowcasePathOptions) => void;
  resetScareVisuals: () => void;
  forceSpotHaunt: () => void;
  setCoopShowcase: (mode: 'squad_patrol' | 'downed_rescue' | 'spectate') => void;
  setShowcaseScene: (
    scene:
      | 'f1_peek'
      | 'f2_doppel_one'
      | 'f2_doppel_sms'
      | 'f2_doppel_cutscene'
      | 'f2_doppel_investigate'
      | 'f2_doppel_twist'
      | 'f2_compass_warning'
      | 'f2_door_pounding'
      | 'f3_compass_warning'
      | 'f3_red_surge'
      | 'inventory_f1'
      | 'f3_last_server'
      | 'rooftop_neighbor'
      | 'uncle_call_descent'
      | 'wc2_sealing'
      | 'clear',
  ) => void;
  inspectDoppelganger: (side: HorrorDoppelgangerTwinSide) => void;
  accuseDoppelganger: (side: HorrorDoppelgangerTwinSide) => void;
  triggerScare: (scareId: string) => void;
  triggerEscapePreview: (ending?: HorrorEndingKind) => void;
  boltDoor: (doorId: string) => void;
  interactTarget: (targetId: string) => void;
  setPhonePreview: (open: boolean, tab?: 'messages' | 'notes' | 'radar' | 'tools') => void;
}

declare global {
  interface Window {
    __HORROR_DEBUG__?: HorrorDebugHandle;
  }
}

/**
 * Core 3D First-Person Psychological Horror Engine for VietProDev "Ca Đêm".
 * - Loads the EXACT real photo-textured VietProDev 3D building (`/tour/manifest.json`) dynamically per floor (N ± 1).
 * - Renders TWO real sculpted CC0 `.glb` horror entities (`night-shift-employee.glb` + `still-stalker.glb`).
 * - Single shadow-casting handheld flashlight + dual PS1 / Realistic Dark post-processing shader.
 * - Full 3D positional CC0 Web Audio with locker/wall muffling + 22 psychological scares.
 * - Zero memory leaks on `dispose()`, WebGL context-loss recovery, and strict authoritative sync.
 */
export class HorrorEngine {
  private readonly container: HTMLElement;
  private readonly transport: HorrorTransport;
  private readonly callbacks: HorrorEngineCallbacks;
  private readonly displayName: string;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly collision: CollisionWorld;
  private readonly assets: HorrorAssetManager;
  private readonly audio: HorrorAudioEngine;
  private readonly flashlight: HorrorFlashlight;
  private readonly phoneView: HorrorPhoneViewModel;
  private readonly postFx: HorrorPostFx;
  private readonly monsters: HorrorMonsterView;
  private readonly doppelganger: HorrorDoppelgangerView;
  private readonly teammates: HorrorTeammatesView;
  private readonly controller: HorrorPlayerController;
  private readonly scares: HorrorScareRunner;
  private readonly ambientLight: THREE.HemisphereLight;
  private readonly resizeObserver: ResizeObserver;

  private tourManifest: TourManifest | null = null;
  private loadedFloors = new Map<HorrorFloor, HorrorBuiltFloor>();
  private loadingFloorSet = new Set<HorrorFloor>();
  private currentFloor: HorrorFloor = 1;
  private snapshot: HorrorSnapshot | null = null;
  private preset: HorrorVisualPreset = 'realistic';
  private reducedFlashing = false;
  private activePrompt: InteractionPrompt | null = null;
  private lastWhisper: string | null = null;
  private spectateIndex = 0;
  private lastSpectateName: string | null = null;

  private rafId = 0;
  private lastFrameMs = 0;
  private lastMoveSendMs = 0;
  private lastFootstepMs = 0;
  private dawnFade = 0;
  private roofLightningIntensity = 0;
  private nextRoofLightningAtMs = 0;
  private activeEscapeCinematic: {
    summary: HorrorCompleteSummary;
    startMs: number;
    startX: number;
    startY: number;
    startZ: number;
    startYaw: number;
    startPitch: number;
    triggeredLandThud: boolean;
    triggeredGhostRush: boolean;
    triggeredStandoff: boolean;
    finished: boolean;
  } | null = null;
  private previewFlashlightOverride: boolean | null = null;
  private phoneOpen = false;
  private phoneUnreadCount = 1;
  private phoneLatestTitle: string | null = 'Quản lý VietProDev';
  private phoneLatestPreview: string | null = 'Lệnh trực ca đêm · Kiểm tra Server Tầng 3';
  private phoneLastNotifAtMs = -10_000;
  private unsubscribeTransport: (() => void) | null = null;
  private disposed = false;

  constructor(params: {
    container: HTMLElement;
    transport: HorrorTransport;
    displayName: string;
    initialPreset: HorrorVisualPreset;
    reducedFlashing: boolean;
    callbacks: HorrorEngineCallbacks;
  }) {
    this.container = params.container;
    this.transport = params.transport;
    this.displayName = params.displayName;
    this.preset = params.initialPreset;
    this.reducedFlashing = params.reducedFlashing;
    this.callbacks = params.callbacks;

    const w = Math.max(320, this.container.clientWidth || window.innerWidth);
    const h = Math.max(200, this.container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: this.preset === 'realistic',
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.domElement.className = 'horror-webgl-canvas';
    this.container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x04070d);
    this.scene.fog = new THREE.FogExp2(0x04070d, 0.068);

    // Subtle dark nighttime ambient hemisphere so corridors stay readable without washing out shadows
    this.ambientLight = new THREE.HemisphereLight(0x3c5882, 0x162030, 0.56);
    this.scene.add(this.ambientLight);

    this.camera = new THREE.PerspectiveCamera(68, w / h, 0.08, 55);
    this.collision = new CollisionWorld({ radius: 0.24, eyeHeight: 1.62 });
    this.assets = new HorrorAssetManager();
    this.audio = new HorrorAudioEngine();
    this.flashlight = new HorrorFlashlight(this.scene);
    this.phoneView = new HorrorPhoneViewModel(w / h);
    this.postFx = new HorrorPostFx(this.renderer, w, h, this.preset);
    this.monsters = new HorrorMonsterView(this.scene, this.assets);
    this.doppelganger = new HorrorDoppelgangerView(this.scene, this.assets);
    this.teammates = new HorrorTeammatesView(this.scene, this.assets);
    this.scares = new HorrorScareRunner(this.assets, this.audio, this.monsters);
    this.scares.setReducedFlashing(this.reducedFlashing);

    this.controller = new HorrorPlayerController(this.camera, this.renderer.domElement, this.collision, {
      onPointerLockChange: (locked) => this.callbacks.onPointerLockChange(locked),
      onPauseToggle: () => this.callbacks.onPauseToggle(),
      onInteract: () => this.performInteract(),
      onBoltDoor: () => this.performBoltDoor(),
      onFlashlightToggle: () => this.toggleFlashlight(),
      onBatteryReload: () => this.reloadBattery(),
      onNotebookToggle: () => this.callbacks.onNotebookToggle(),
      onQuickChat: (kind) => this.sendQuickChat(kind),
      onSpectateCycle: (dir) => this.cycleSpectator(dir),
    });
    this.controller.setReducedMotion(this.reducedFlashing);
    this.controller.setPose(1, 2.5, 0, 13.9, 0, 0);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.installDebugHandle();
    void this.bootstrap();
  }

  private async bootstrap(): Promise<void> {
    this.callbacks.onLoadingChange({
      loading: true,
      message: 'Đang tải không gian tòa nhà VietProDev & mô hình 3D Ca Đêm...',
      error: null,
    });

    try {
      // Attach transport immediately BEFORE downloading 3D assets so early `horror:init` / `horror:snapshot`
      // messages sent by HorrorRoom.onJoin() are never dropped during asset loading over HTTPS.
      this.unsubscribeTransport = this.transport.connect({
        onInit: (ev) => {
          this.scares.initRun(ev.seed, this.displayName);
          this.callbacks.onAdminFlag(ev.isAdmin);
        },
        onSnapshot: (snap) => this.applySnapshot(snap),
        onScare: (ev) => {
          const sample = this.controller.getSample();
          if (ev.scareId === 'rooftop_door_burst' && !this.reducedFlashing) {
            this.roofLightningIntensity = 2.6;
          }
          this.scares.handleServerScare(ev, this.loadedFloors, {
            floor: sample.floor,
            x: sample.x,
            y: sample.y,
            z: sample.z,
          });
        },
        onInteractResult: (ev) => {
          if (ev.sound) this.playSoundByName(ev.sound);
          if (ev.message) this.callbacks.onToast(ev.message);
          if (ev.notebookEntry) {
            const clockH = ev.notebookEntry.meta?.clockHour;
            if (typeof clockH === 'number') {
              const fClock = this.loadedFloors.get(3) ?? this.loadedFloors.get(2);
              if (fClock?.clockHourHand) {
                fClock.clockHourHand.rotation.x = -(clockH / 12) * Math.PI * 2;
              }
            }
            this.callbacks.onNotebookEntry(ev.notebookEntry, ev.notebookEntry.category !== 'badge');
          }
          if (ev.openKeypad) this.callbacks.onOpenKeypad();
        },
        onKeypadResult: (res) => {
          this.playSoundByName(res.unlocked ? 'door_unlock' : 'keypad_beep');
          this.callbacks.onKeypadResult(res);
          if (res.unlocked) this.callbacks.onToast(res.message);
        },
        onSound: (ev) => {
          const pos =
            typeof ev.x === 'number' && typeof ev.z === 'number'
              ? { x: ev.x, y: HORROR_FLOOR_ELEVATION[ev.floor ?? this.currentFloor] + 1.2, z: ev.z }
              : undefined;
          this.playSoundByName(ev.sound, pos, ev.floor !== undefined && ev.floor !== this.currentFloor);
          if (ev.detail) this.scares.showWhisper(ev.detail, 3_600);
        },
        onDoor: (doorState) => {
          if (!this.snapshot) return;
          const idx = this.snapshot.doors.findIndex((d) => d.id === doorState.id);
          if (idx >= 0) this.snapshot.doors[idx] = doorState;
        },
        onCheckpoint: (cp) => {
          this.playSoundByName('switch_click');
          this.callbacks.onToast(`✓ ${cp.label}`);
        },
        onCaught: (ev) => {
          this.controller.setInputEnabled(false);
          this.callbacks.onCaught(ev);
        },
        onRespawn: (ev) => {
          if (ev.resetRun) {
            this.scares.resetScareVisuals(this.loadedFloors);
            if (typeof ev.seed === 'number') {
              this.scares.initRun(ev.seed, this.displayName);
            }
            this.callbacks.onRunReset?.();
          }
          this.controller.setHidingSpot(null);
          this.controller.setPose(ev.floor, ev.x, ev.y, ev.z, ev.yaw, 0);
          this.controller.setInputEnabled(true);
          void this.ensureFloorsAround(ev.floor);
        },
        onEscaped: (summary) => {
          this.controller.setInputEnabled(false);
          this.controller.exitPointerLock();
          if (summary.ending === 'neighbor_rescue') {
            this.startNeighborLeapCinematic(summary);
          } else {
            this.callbacks.onEscaped(summary);
          }
        },
        onCorrectPos: (ev) => {
          this.controller.setPose(ev.floor, ev.x, ev.y, ev.z);
          if (ev.notice) this.callbacks.onToast(ev.notice);
        },
        onAbandoned: (ev) => {
          this.controller.setInputEnabled(false);
          this.controller.exitPointerLock();
          this.callbacks.onAbandoned(ev.reason);
        },
      });

      const res = await fetch('/tour/manifest.json');
      if (!res.ok) throw new Error(`HTTP ${res.status} khi tải /tour/manifest.json`);
      this.tourManifest = (await res.json()) as TourManifest;

      // Load Floor 1 + Floor 2 + real sculpted Red-Eyed Demon + Doppelgänger twins + 4 rigged human GLBs in parallel!
      await Promise.all([
        this.ensureFloorsAround(1),
        this.monsters.loadModels(),
        this.doppelganger.preloadModels(),
        this.teammates.preloadModels(),
      ]);
      if (this.disposed) return;

      // Re-apply latest snapshot once 3D floors & models are mounted so prop visibility & LEDs match server state.
      if (this.snapshot) {
        this.applySnapshot(this.snapshot);
      }

      this.callbacks.onLoadingChange({ loading: false, message: '', error: null });
      this.lastFrameMs = performance.now();
      this.rafId = requestAnimationFrame(this.loop);
    } catch (err) {
      this.callbacks.onLoadingChange({
        loading: false,
        message: '',
        error: err instanceof Error ? err.message : 'Lỗi tải cảnh 3D VietProDev.',
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Public Controls (called by React HUD / Menus)
  // ---------------------------------------------------------------------------

  public async beginRun(): Promise<void> {
    await this.audio.unlockAndPreload();
    this.transport.sendBegin();
    this.controller.setInputEnabled(true);
    this.controller.requestPointerLock();
  }

  public async setReady(ready: boolean): Promise<void> {
    await this.audio.unlockAndPreload();
    this.transport.sendReady(ready);
  }

  public sendQuickChat(kind: HorrorQuickChatKind): void {
    this.transport.sendQuickChat(kind);
  }

  public cycleSpectator(dir: 1 | -1): void {
    const candidates = (this.snapshot?.teammates ?? []).filter(
      (t) => t.playerState !== 'CAPTURED' && t.playerState !== 'ESCAPED',
    );
    if (candidates.length === 0) return;
    this.spectateIndex = (this.spectateIndex + dir + candidates.length) % candidates.length;
  }

  public resumeGameplay(): void {
    this.transport.sendPause(false);
    this.controller.setInputEnabled(true);
    this.controller.requestPointerLock();
  }

  public setPaused(paused: boolean): void {
    this.transport.sendPause(paused);
    this.controller.setInputEnabled(!paused);
    if (paused) this.controller.exitPointerLock();
  }

  public setInputEnabled(enabled: boolean): void {
    this.controller.setInputEnabled(enabled);
    if (!enabled) this.controller.exitPointerLock();
  }

  public requestPointerLock(): void {
    this.controller.requestPointerLock();
  }

  public setVisualPreset(preset: HorrorVisualPreset): void {
    this.preset = preset;
    this.postFx.setPreset(preset);
    this.flashlight.setShadowEnabled(true);
  }

  public setReducedFlashing(v: boolean): void {
    this.reducedFlashing = v;
    this.scares.setReducedFlashing(v);
    this.controller.setReducedMotion(v);
  }

  public setMouseSensitivity(mult: number): void {
    this.controller.setMouseSensitivity(mult);
  }

  public setVolume(vol: number): void {
    this.audio.setVolume(vol);
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  public submitKeypad(code: string): void {
    this.transport.sendKeypad(code);
  }

  public accuseDoppelganger(side: HorrorDoppelgangerTwinSide): void {
    this.transport.sendDoppelAccuse(side);
  }

  public requestUnstuck(): void {
    this.transport.sendUnstuck();
  }

  public ackUncleCall(): void {
    this.transport.sendAckCall();
  }

  public triggerAdminScare(scareId: string): void {
    this.transport.sendDebugScare(scareId);
  }

  public playUiBeep(): void {
    this.audio.play('keypad_beep', { channel: 'ui', volume: 0.7 });
  }

  public setPhoneOpen(open: boolean): void {
    this.phoneOpen = open;
  }

  public setPhoneBadge(
    unreadCount: number,
    latestTitle: string | null,
    latestPreview: string | null,
    pulseBuzz = false,
  ): void {
    this.phoneUnreadCount = Math.max(0, unreadCount);
    this.phoneLatestTitle = latestTitle;
    this.phoneLatestPreview = latestPreview;
    if (pulseBuzz) {
      this.phoneLastNotifAtMs = performance.now();
    }
  }

  public toggleFlashlightNow(): void {
    this.toggleFlashlight();
  }

  public reloadBatteryNow(): void {
    this.reloadBattery();
  }

  // ---------------------------------------------------------------------------
  // Internal Simulation & Rendering Loop
  // ---------------------------------------------------------------------------

  private applySnapshot(snap: HorrorSnapshot): void {
    const prevPhase = this.snapshot?.phase;
    this.snapshot = snap;

    // When Co-op host starts the run, non-host clients automatically enable controls!
    if (prevPhase === 'BRIEFING' && snap.phase !== 'BRIEFING') {
      void this.audio.unlockAndPreload();
      this.controller.setInputEnabled(true);
      this.controller.requestPointerLock();
    }

    this.controller.setCanSprint(!snap.player.staminaExhausted && snap.player.staminaRatio > 0.02);
    this.controller.setHidingSpot(snap.player.hidingSpotId);
    this.controller.setDowned(snap.playerState === 'DOWNED');
    this.controller.setSpectating(snap.playerState === 'CAPTURED');
    this.audio.setHidingMuffled(Boolean(snap.player.hidingSpotId));
    this.monsters.applySnapshots(snap.monster, snap.statue);
    this.doppelganger.sync(snap.doppelganger, snap.floor);
    this.teammates.sync(snap.teammates ?? [], snap.pings ?? []);

    // Sync world props visibility (collected items, breaker state, keypad LED, monitor power)
    const collected = new Set(snap.collectedIds);
    for (const [f, built] of this.loadedFloors.entries()) {
      for (const [id, node] of built.propNodes.entries()) {
        if (id.startsWith('hide_') || id === 'wc2_seal_altar') continue;
        if (id === 'flashlight_f1') {
          node.visible = !snap.player.hasFlashlight;
          continue;
        }
        if (id === 'talisman_seal') {
          node.visible = !snap.player.hasTalisman && !collected.has(id);
          continue;
        }
        node.visible = !collected.has(id);
      }
      if (f === 1) {
        if (built.breakerLever) {
          built.breakerLever.rotation.x = snap.progress.breakerOn ? -0.95 : 0.45;
        }
        if (built.breakerLedMat) {
          built.breakerLedMat.color.setHex(snap.progress.breakerOn ? 0x22c55e : 0xef4444);
          built.breakerLedMat.emissive.setHex(snap.progress.breakerOn ? 0x16a34a : 0xef4444);
        }
        for (const mMat of built.monitorMaterials) {
          mMat.emissiveIntensity = snap.progress.breakerOn ? 1.05 : 0.0;
        }
      }
      if (f === 3) {
        if (built.keypadLedMat) {
          built.keypadLedMat.color.setHex(snap.progress.rooftopUnlocked ? 0x22c55e : 0xf43f5e);
          built.keypadLedMat.emissive.setHex(snap.progress.rooftopUnlocked ? 0x16a34a : 0xe11d48);
        }
        const downSet = new Set(snap.progress.cursedServersDown ?? []);
        for (const [sid, led] of built.cursedServerLeds.entries()) {
          const isDown = downSet.has(sid);
          led.color.setHex(isDown ? 0x22c55e : 0xff1e2e);
          led.emissive.setHex(isDown ? 0x16a34a : 0xe11d48);
          led.emissiveIntensity = isDown ? 0.9 : 2.3;
        }
      }
    }

    this.callbacks.onSnapshot(snap);
  }

  private performInteract(): void {
    if (!this.activePrompt) return;
    if (this.activePrompt.kind === 'doppelganger') {
      const side: HorrorDoppelgangerTwinSide = this.activePrompt.id === 'doppel_twin_a' ? 'A' : 'B';
      this.callbacks.onInspectDoppelganger?.(side);
    } else if (this.activePrompt.kind === 'revive') {
      const alreadyReviving = this.snapshot?.player.revivingTargetSessionId === this.activePrompt.id;
      this.transport.sendRevive(alreadyReviving ? null : this.activePrompt.id);
    } else if (this.activePrompt.kind === 'unhide') {
      this.transport.sendUnhide();
    } else if (this.activePrompt.kind === 'hide') {
      this.transport.sendHide(this.activePrompt.id);
    } else {
      this.transport.sendInteract(this.activePrompt.id);
    }
  }

  private performBoltDoor(): void {
    if (this.activePrompt?.kind === 'door' && this.activePrompt.canBolt) {
      this.transport.sendBoltDoor(this.activePrompt.id);
      return;
    }
    // Panic convenience: pressing [Q] near ANY boltable room door immediately closes & bolts it!
    const s = this.controller.getSample();
    const layout = HORROR_FLOORS[s.floor];
    let bestDoorId: string | null = null;
    let bestDist = 2.45;
    for (const door of layout.doors) {
      if (!door.boltable) continue;
      const d = Math.hypot(door.x - s.x, door.z - s.z);
      if (d < bestDist) {
        bestDist = d;
        bestDoorId = door.id;
      }
    }
    if (bestDoorId) {
      this.transport.sendBoltDoor(bestDoorId);
    }
  }

  private toggleFlashlight(): void {
    if (!this.snapshot?.player.hasFlashlight) {
      this.callbacks.onToast('Bạn chưa có điện thoại!');
      return;
    }
    this.audio.play('switch_click', { channel: 'ui', volume: 0.45 });
    this.transport.sendFlashlight(!this.snapshot.player.flashlightOn, false);
  }

  private reloadBattery(): void {
    if (!this.snapshot?.player.hasFlashlight) return;
    if (this.snapshot.player.spareBatteries <= 0) {
      this.callbacks.onToast('Không còn pin dự phòng để sạc điện thoại!');
      return;
    }
    this.audio.play('switch_click', { channel: 'ui', volume: 0.65 });
    this.transport.sendFlashlight(this.snapshot.player.flashlightOn, true);
  }

  private playSoundByName(name: string, pos?: { x: number; y: number; z: number }, occluded = false): void {
    const soundId = name as HorrorSoundId;
    const channel =
      soundId.startsWith('monster_') || soundId.startsWith('jumpscare_')
        ? 'monster'
        : soundId.startsWith('footstep_')
          ? 'footsteps'
          : soundId === 'keypad_beep'
            ? 'ui'
            : 'sfx';
    this.audio.play(soundId, { channel, volume: 0.9, pos, occluded });
  }

  private async ensureFloorsAround(centerFloor: HorrorFloor): Promise<void> {
    if (!this.tourManifest) return;
    this.currentFloor = centerFloor;

    // Load active floor + immediate adjacent floors (N-1, N, N+1) for seamless stair climbs while capping VRAM!
    const desired = new Set<HorrorFloor>([centerFloor]);
    if (centerFloor > 1) desired.add((centerFloor - 1) as HorrorFloor);
    if (centerFloor < 4) desired.add((centerFloor + 1) as HorrorFloor);

    // Unload distant floors (e.g. unload F1 when player reaches F3/F4)
    let changed = false;
    for (const [f, built] of Array.from(this.loadedFloors.entries())) {
      if (!desired.has(f)) {
        this.scene.remove(built.builtTour.group);
        this.scene.remove(built.overlayGroup);
        built.dispose();
        this.loadedFloors.delete(f);
        changed = true;
      }
    }

    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const toLoad = Array.from(desired).filter(
      (f) => !this.loadedFloors.has(f) && !this.loadingFloorSet.has(f),
    );

    if (toLoad.length > 0) {
      await Promise.all(
        toLoad.map(async (f) => {
          this.loadingFloorSet.add(f);
          try {
            const built = await buildHorrorFloor(this.tourManifest!, f, maxAniso, this.assets);
            if (this.disposed) {
              built.dispose();
              return;
            }
            this.scene.add(built.builtTour.group);
            this.scene.add(built.overlayGroup);
            this.loadedFloors.set(f, built);
            changed = true;
          } finally {
            this.loadingFloorSet.delete(f);
          }
        }),
      );
    }

    if (changed && this.tourManifest) {
      const activeSpecs: TourFloorSpec[] = [];
      for (const f of this.loadedFloors.keys()) {
        const spec = this.tourManifest.floors.find((sf) => sf.id === HORROR_FLOOR_SLUGS[f]);
        if (spec) activeSpecs.push(spec);
      }
      this.collision.setActiveFloors(activeSpecs);
    }
  }

  private readonly loop = (nowMs: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const dtSec = Math.min(0.08, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    const snap = this.snapshot;
    const isPlaying =
      snap !== null &&
      snap.phase !== 'BRIEFING' &&
      snap.phase !== 'ESCAPED' &&
      snap.phase !== 'ABANDONED' &&
      !snap.progress.paused;

    // 1. Update scares & lighting
    const currentSample = this.controller.getSample();
    const scareOut = this.scares.update({
      dtSec,
      camera: this.camera,
      snapshot: snap,
      floors: this.loadedFloors,
      playerFloor: currentSample.floor,
      playerX: currentSample.x,
      playerZ: currentSample.z,
    });

    if (scareOut.bannerWhisper !== this.lastWhisper) {
      this.lastWhisper = scareOut.bannerWhisper;
      this.callbacks.onWhisper(scareOut.bannerWhisper);
    }

    // 2. Step first-person controller OR real-time 3D Neighbor Leap Escape Cinematic!
    const sample = this.controller.update(
      dtSec,
      snap?.doors ?? [],
      scareOut.shakeAmount,
      scareOut.hallwayFovBoost,
    );

    if (this.activeEscapeCinematic && !this.activeEscapeCinematic.finished) {
      this.stepNeighborLeapCinematic(nowMs, dtSec);
    }

    const activeFloor: HorrorFloor = this.activeEscapeCinematic ? 4 : sample.floor;
    if (activeFloor !== this.currentFloor) {
      void this.ensureFloorsAround(activeFloor);
    }

    // Dynamic outdoor visibility on Floor 4 Rooftop (clear view of real KDC Phú Gia 2 neighborhood & stormy sky!)
    const targetFar = activeFloor === 4 ? 140 : 55;
    if (this.camera.far !== targetFar) {
      this.camera.far = targetFar;
      this.camera.updateProjectionMatrix();
    }
    if (this.scene.fog instanceof THREE.FogExp2) {
      const targetDensity = activeFloor === 4 ? 0.022 : 0.068;
      this.scene.fog.density += (targetDensity - this.scene.fog.density) * Math.min(1, dtSec * 4.5);
    }

    if (isPlaying && !this.activeEscapeCinematic && nowMs - this.lastMoveSendMs >= 50) {
      this.lastMoveSendMs = nowMs;
      this.transport.sendMove(sample);
    }

    // Player footsteps audio
    if (isPlaying && sample.moving && !snap.player.hidingSpotId) {
      const stepInterval = sample.sprinting ? 310 : sample.crouching ? 680 : 470;
      if (nowMs - this.lastFootstepMs >= stepInterval) {
        this.lastFootstepMs = nowMs;
        this.audio.play(sample.sprinting ? 'footstep_heavy' : 'footstep_soft', {
          channel: 'footsteps',
          volume: sample.crouching ? 0.28 : sample.sprinting ? 0.72 : 0.45,
          playbackRate: 0.92 + Math.random() * 0.16,
        });
      }
    }

    // 3. Animate doors & Floor 3 Relocated 3D Brass Compass on all loaded floors
    const wallNow = Date.now();
    if (snap) {
      for (const [f, built] of this.loadedFloors.entries()) {
        updateHorrorDoors(built, snap.doors, dtSec, wallNow);
        if (f === 3 && built.compassNeedle) {
          const comp = snap.compass;
          if (comp && (comp.state === 'WARNING' || comp.state === 'HUNTING' || comp.state === 'POUNDING')) {
            // Point brass needle directly toward the warned Floor 3 room from compass_f3_table (1.60, 2.66)!
            const targetAngle = Math.atan2(-(comp.targetX - 1.6), -(comp.targetZ - 2.66));
            const jitter = comp.state === 'WARNING' ? Math.sin(nowMs * 0.045) * 0.14 : 0;
            built.compassNeedle.rotation.y = targetAngle + jitter;
            const sec = (comp.countdownMs / 1000).toFixed(1);
            if (comp.state === 'WARNING') {
              updateFloor2CompassLabel(
                built,
                `⚠ ${comp.targetRoomLabel ?? 'PHÒNG TẦNG 3'}`,
                `QUỶ HIỆN SAU ${sec}s · CHẠY & CHỐT [Q]!`,
                true,
              );
            } else if (comp.state === 'POUNDING') {
              updateFloor2CompassLabel(built, '🚪 QUỶ ĐANG ĐẬP CỬA!', `GIỮ CHỐT KHÓA (${sec}s)`, true);
            } else {
              updateFloor2CompassLabel(
                built,
                `🔴 QUỶ Ở ${comp.targetRoomLabel ?? 'TẦNG 3'}`,
                'TRỐN PHÒNG KHÁC & CHỐT [Q]!',
                true,
              );
            }
          } else {
            built.compassNeedle.rotation.y = Math.sin(nowMs * 0.0012) * 0.45;
            updateFloor2CompassLabel(
              built,
              '🧭 LA BÀN ĐỒNG TẦNG 3',
              'Bấm [E] cầm theo · Đang quét...',
              false,
            );
          }
        }
        if (f === 2 && built.sealAltarRing && built.sealAltarLight) {
          const activeSeal = Boolean(snap.progress.sealDescentActive && snap.player.hasTalisman);
          built.sealAltarRing.rotation.z = nowMs * (activeSeal ? 0.0018 : 0.0003);
          const ringMat = (built.sealAltarRing as THREE.Mesh).material as THREE.MeshBasicMaterial;
          if (ringMat) {
            ringMat.opacity = activeSeal ? 0.88 + Math.sin(nowMs * 0.008) * 0.12 : 0.14;
          }
          built.sealAltarLight.intensity = activeSeal ? 1.65 + Math.sin(nowMs * 0.01) * 0.45 : 0.16;
        }
        if (f === 3 && built.talismanNode) {
          built.talismanNode.position.y = 0.22 + Math.sin(nowMs * 0.003) * 0.035;
          built.talismanNode.rotation.y = nowMs * 0.0009;
        }
        if (f === 4) {
          // Animate 3D storm rain streaks, neighbor waving arm, laundry wind sway & storm lightning!
          if (built.roofRainLines) {
            const posAttr = built.roofRainLines.geometry.getAttribute('position') as THREE.BufferAttribute;
            const arr = posAttr.array as Float32Array;
            const fallY = 12.8 * dtSec;
            const driftX = -1.65 * dtSec;
            for (let i = 0; i < arr.length; i += 6) {
              arr[i] = arr[i]! + driftX;
              arr[i + 1] = arr[i + 1]! - fallY;
              arr[i + 3] = arr[i + 3]! + driftX;
              arr[i + 4] = arr[i + 4]! - fallY;
              if (arr[i + 1]! < 10.1) {
                const resetY = 16.0 + ((i * 0.13) % 1.2);
                const resetX = -6.2 + ((((i * 7.31) % 12.6) + 12.6) % 12.6);
                arr[i] = resetX;
                arr[i + 1] = resetY;
                arr[i + 3] = resetX - 0.08;
                arr[i + 4] = resetY - 0.42;
              }
            }
            posAttr.needsUpdate = true;
          }
          if (built.roofNeighborWave) {
            built.roofNeighborWave(nowMs);
          }
          if (built.roofClothesGroup) {
            built.roofClothesGroup.rotation.x = Math.sin(nowMs * 0.0038) * 0.14;
          }
          if (built.roofLightningLight) {
            if (!this.reducedFlashing) {
              if (this.nextRoofLightningAtMs === 0) {
                this.nextRoofLightningAtMs = nowMs + 11_000 + Math.random() * 8_000;
              } else if (nowMs >= this.nextRoofLightningAtMs) {
                this.roofLightningIntensity = Math.max(this.roofLightningIntensity, 1.9);
                this.nextRoofLightningAtMs = nowMs + 14_000 + Math.random() * 10_000;
              }
            }
            this.roofLightningIntensity = Math.max(0, this.roofLightningIntensity - dtSec * 8.5);
            built.roofLightningLight.intensity = this.reducedFlashing ? 0 : this.roofLightningIntensity;
          }
        }
      }
    }

    // 4. Flashlight update (auto-off while Spectating so we don't blast white glare on teammate's head!)
    const isSpectating = snap?.playerState === 'CAPTURED';
    const flashOn = isSpectating
      ? false
      : this.previewFlashlightOverride !== null
        ? this.previewFlashlightOverride
        : Boolean(snap?.player.hasFlashlight && snap.player.flashlightOn);
    this.flashlight.update({
      camera: this.camera,
      dtSec,
      hasFlashlight:
        !isSpectating && (this.previewFlashlightOverride !== null || Boolean(snap?.player.hasFlashlight)),
      on: flashOn,
      batteryRatio: snap?.player.batteryRatio ?? 1,
      moving: sample.moving,
      sprinting: sample.sprinting,
      reducedFlashing: this.reducedFlashing,
      scareInterference: scareOut.scareInterference,
    });

    // 5. Monster 3D models, Floor 2 Doppelgänger Trial & Co-op 3D teammates + synced flashlights + spatial radio pings
    this.monsters.update(dtSec, this.camera, flashOn);
    this.doppelganger.sync(snap?.doppelganger, activeFloor);
    this.doppelganger.update(dtSec, sample.x, sample.z);

    // 5a. Dramatic 3D Camera Cutscene while the SECOND Anh Hoàng Tuấn walks up from Floor 2 stairs into Classroom!
    const doppelCutPose = !this.activeEscapeCinematic ? this.doppelganger.getCutsceneCameraPose() : null;
    if (doppelCutPose) {
      this.camera.position.set(doppelCutPose.x, doppelCutPose.y, doppelCutPose.z);
      this.camera.lookAt(doppelCutPose.lookX, doppelCutPose.lookY, doppelCutPose.lookZ);
    }

    // 5b. Co-op Spectator Camera (when player is CAPTURED after bleedout, watch over alive teammate's shoulder!)
    if (isSpectating && snap) {
      const aliveMates = snap.teammates.filter(
        (t) => t.playerState !== 'CAPTURED' && t.playerState !== 'ESCAPED',
      );
      const targetMate = aliveMates[this.spectateIndex % Math.max(1, aliveMates.length)];
      this.teammates.setSpectatedSessionId(targetMate?.sessionId ?? null);
      if (targetMate) {
        const pose = this.teammates.getTeammatePose(targetMate.sessionId);
        if (pose) {
          if (pose.floor !== this.currentFloor) void this.ensureFloorsAround(pose.floor);
          const backX = Math.sin(pose.yaw) * 1.48;
          const backZ = Math.cos(pose.yaw) * 1.48;
          const shoulderRightX = Math.cos(pose.yaw) * 0.36;
          const shoulderRightZ = -Math.sin(pose.yaw) * 0.36;
          this.camera.position.set(
            Math.max(0.28, Math.min(4.72, pose.x + backX + shoulderRightX)),
            pose.y + 1.66,
            pose.z + backZ + shoulderRightZ,
          );
          this.camera.rotation.set(pose.pitch - 0.08, pose.yaw, 0, 'YXZ');
        }
        if (this.lastSpectateName !== targetMate.displayName) {
          this.lastSpectateName = targetMate.displayName;
          this.callbacks.onSpectateTargetChange?.(targetMate.displayName);
        }
      }
    } else {
      this.teammates.setSpectatedSessionId(null);
      if (this.lastSpectateName !== null) {
        this.lastSpectateName = null;
        this.callbacks.onSpectateTargetChange?.(null);
      }
    }
    this.teammates.update(dtSec);

    // 6. 3D Audio Listener & adaptive horror music / heartbeat / ambience loops
    this.audio.updateListener(
      this.camera.position.x,
      this.camera.position.y,
      this.camera.position.z,
      sample.yaw,
      sample.pitch,
    );
    const tension = this.updateAdaptiveAudio(snap, sample);

    // 7. Gaze interaction prompt (suppress during cutscenes, twist reveal, jumpscares, mirror scares & turn-and-smile!)
    const nextPrompt =
      isPlaying &&
      !doppelCutPose &&
      !this.doppelganger.isTwistActive() &&
      !this.monsters.isJumpscareActive() &&
      !this.monsters.isMirrorBehindActive() &&
      !this.monsters.isHauntTurnSmiling()
        ? findBestHorrorInteraction(this.camera, sample.floor, sample.x, sample.z, snap)
        : null;
    if (
      nextPrompt?.id !== this.activePrompt?.id ||
      nextPrompt?.label !== this.activePrompt?.label ||
      nextPrompt?.kind !== this.activePrompt?.kind
    ) {
      this.activePrompt = nextPrompt;
      this.callbacks.onPromptChange(nextPrompt);
    }

    // 8. Dawn white fadeout on escape (deferred until final phase of 3D Neighbor Leap Cinematic!)
    if (this.activeEscapeCinematic && !this.activeEscapeCinematic.finished) {
      // Controlled smoothly inside stepNeighborLeapCinematic
    } else if (snap?.phase === 'ESCAPED') {
      this.dawnFade = Math.min(1, this.dawnFade + dtSec * 0.75);
    } else {
      this.dawnFade = 0;
    }

    // 9. Update First-Person 3D Handheld Smartphone ViewModel (synced 1:1 with phone LED flashlight!)
    const showPhone3d =
      isPlaying &&
      !isSpectating &&
      !doppelCutPose &&
      !this.activeEscapeCinematic &&
      !this.monsters.isJumpscareActive() &&
      !snap?.player.hidingSpotId &&
      Boolean(this.previewFlashlightOverride !== null || snap?.player.hasFlashlight);
    this.phoneView.update({
      dtSec,
      nowMs,
      visible: showPhone3d,
      phoneOpen: this.phoneOpen,
      flashlightOn: flashOn,
      batteryRatio: snap?.player.batteryRatio ?? 1,
      moving: sample.moving,
      sprinting: sample.sprinting,
      crouching: sample.crouching,
      reducedMotion: this.reducedFlashing,
      scareInterference: scareOut.scareInterference,
      flickerFactor: this.flashlight.getLiveFlickerFactor(),
      floor: activeFloor,
      snapshot: snap,
      unreadCount: this.phoneUnreadCount,
      latestNotifTitle: this.phoneLatestTitle,
      latestNotifPreview: this.phoneLatestPreview,
      lastNotifAtMs: this.phoneLastNotifAtMs,
    });

    // 10. Render scene + depth-cleared 3D handheld phone through PS1 / Realistic Dark post-fx
    const surgeState = snap?.floor === 3 ? snap.progress.redSurgeState : 'NONE';
    const enragedTint = snap?.progress.sealDescentActive && snap?.monster.enraged ? 0.28 : 0.0;
    const twistTint = this.doppelganger.isTwistActive() ? 0.56 : 0.0;
    const redSurge = Math.max(
      surgeState === 'ACTIVE' ? 1.0 : surgeState === 'WARNING' ? 0.36 : enragedTint,
      twistTint,
    );
    this.postFx.render(this.scene, this.camera, {
      timeSec: nowMs * 0.001,
      tension,
      blackout: scareOut.blackoutFactor,
      flash: scareOut.flashAmount,
      reducedFlashing: this.reducedFlashing,
      whiteFade: this.dawnFade,
      redSurge,
      overlay: this.phoneView.isVisible()
        ? { scene: this.phoneView.scene, camera: this.phoneView.camera }
        : null,
    });
  };

  private updateAdaptiveAudio(
    snap: HorrorSnapshot | null,
    sample: { floor: HorrorFloor; x: number; z: number },
  ): number {
    if (!snap || snap.phase === 'BRIEFING' || snap.phase === 'ESCAPED') {
      this.audio.setLoop('chase', 'ambient_chase', 'ambient', 0);
      this.audio.setLoop('hb_slow', 'heartbeat_slow', 'monster', 0);
      this.audio.setLoop('hb_fast', 'heartbeat_fast', 'monster', 0);
      return 0;
    }

    // Building night hum indoors vs rain & night wind on Rooftop!
    const onRoof = sample.floor === 4;
    this.audio.setLoop('building', 'ambient_building', 'ambient', onRoof ? 0.14 : 0.45);
    this.audio.setLoop('rain', 'ambient_rain', 'ambient', onRoof ? 0.65 : 0.08);

    // Reception phone ringing 3D positional loop
    this.audio.setLoop(
      'phone',
      'phone_ring',
      'sfx',
      snap.progress.phoneRinging && sample.floor === 1 ? 0.75 : 0,
      { x: 2.66, y: 0.85, z: 9.75 },
    );

    // Monster proximity tension, heartbeat, breathing & chase drone
    let tension = 0;
    const chasing = snap.monster.visible && snap.monster.state === 'CHASE';
    if (snap.monster.visible && snap.monster.floor === sample.floor) {
      const dist = Math.hypot(snap.monster.x - sample.x, snap.monster.z - sample.z);
      tension = Math.max(0, Math.min(1, (11 - dist) / 9));
      this.audio.setLoop('monster_breath', 'monster_breath', 'monster', Math.min(0.85, tension * 0.9), {
        x: snap.monster.x,
        y: snap.monster.y + 1.5,
        z: snap.monster.z,
      });
    } else {
      this.audio.setLoop('monster_breath', 'monster_breath', 'monster', 0);
    }

    if (chasing) tension = Math.max(tension, 0.85);
    if (snap.progress.sealDescentActive) tension = Math.max(tension, 0.78);
    this.audio.setLoop(
      'chase',
      'ambient_chase',
      'ambient',
      chasing || snap.progress.sealDescentActive ? 0.88 : 0,
    );
    this.audio.setLoop('hb_slow', 'heartbeat_slow', 'monster', !chasing && tension > 0.2 ? tension * 0.7 : 0);
    this.audio.setLoop('hb_fast', 'heartbeat_fast', 'monster', chasing || tension > 0.72 ? 0.88 : 0);
    return tension;
  }

  private startNeighborLeapCinematic(summary: HorrorCompleteSummary): void {
    const sample = this.controller.getSample();
    void this.ensureFloorsAround(4);
    this.activePrompt = null;
    this.callbacks.onPromptChange(null);
    this.dawnFade = 0;
    this.activeEscapeCinematic = {
      summary,
      startMs: performance.now(),
      startX: sample.floor === 4 ? sample.x : 0.68,
      startY: HORROR_FLOOR_ELEVATION[4],
      startZ: sample.floor === 4 ? sample.z : 10.85,
      startYaw: sample.yaw,
      startPitch: sample.pitch,
      triggeredLandThud: false,
      triggeredGhostRush: false,
      triggeredStandoff: false,
      finished: false,
    };
    this.audio.play('footstep_heavy', { channel: 'footsteps', volume: 0.9 });
  }

  private stepNeighborLeapCinematic(nowMs: number, _dtSec: number): void {
    const cin = this.activeEscapeCinematic;
    if (!cin || cin.finished) return;
    const t = (nowMs - cin.startMs) / 1000;

    const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
    const lerpAngle = (a: number, b: number, u: number) => {
      let d = b - a;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return a + d * u;
    };
    const easeOut = (u: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, u)), 3);
    const easeInOut = (u: number) => {
      const c = Math.max(0, Math.min(1, u));
      return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
    };

    const yNeighbor = 10.12;
    let camX = cin.startX;
    let camY = cin.startY + 1.62;
    let camZ = cin.startZ;
    let yaw = cin.startYaw;
    let pitch = cin.startPitch;
    let roll = 0;
    let fov = 68;

    if (t < 0.68) {
      // Phase 1: Vault athletically onto wooden crate & over VietProDev's concrete West parapet!
      const e = easeOut(t / 0.68);
      camX = lerp(cin.startX, -0.05, e);
      camZ = lerp(cin.startZ, 10.85, e);
      camY = lerp(cin.startY + 1.62, 12.26, e);
      yaw = lerpAngle(cin.startYaw, Math.PI / 2, e); // Face West (-X) directly toward neighbor's lit terrace!
      pitch = lerp(cin.startPitch, -0.24, e);
      roll = Math.sin(e * Math.PI) * -0.045;
    } else if (t < 1.48) {
      // Phase 2: Realistic human ballistic leap across the double parapet onto nb_w1's open sky tiled terrace!
      const u = (t - 0.68) / 0.8;
      const e = easeInOut(u);
      camX = lerp(-0.05, -1.42, e);
      camZ = lerp(10.85, 10.62, e);
      camY = lerp(12.26, yNeighbor + 1.62, e) + Math.sin(u * Math.PI) * 0.32;
      yaw = Math.PI / 2;
      pitch = lerp(-0.24, -0.14, e);
      roll = Math.sin(u * Math.PI) * 0.075;
      fov = 68 + Math.sin(u * Math.PI) * 9.0;
    } else if (t < 2.22) {
      // Phase 3: Heavy crouch-impact landing thud on neighbor's wet tiles -> whip 180° back East!
      if (!cin.triggeredLandThud) {
        cin.triggeredLandThud = true;
        this.audio.play('footstep_heavy', { channel: 'footsteps', volume: 1.0 });
        this.audio.play('breath_eerie', { channel: 'sfx', volume: 0.7 });
      }
      if (!cin.triggeredGhostRush && t >= 1.72) {
        cin.triggeredGhostRush = true;
        // Rush the REAL 3D Vietnamese Red-Eyed Ghost full tilt to VietProDev's West parapet edge!
        this.monsters.startShowcasePath({
          floor: 4,
          fromX: 1.55,
          fromZ: 7.45,
          toX: 0.42,
          toZ: 10.85,
          durationMs: 900,
          state: 'CHASE',
          enraged: true,
          faceCamera: true,
        });
      }
      const u = (t - 1.48) / 0.74;
      const e = easeInOut(u);
      const dip = Math.sin(Math.min(1, u * 2.0) * Math.PI) * -0.4;
      const impactShake = Math.max(0, 1 - u * 2.5) * Math.sin(nowMs * 0.09) * 0.036;
      camX = lerp(-1.42, -1.68, e);
      camZ = 10.62;
      camY = yNeighbor + 1.62 + dip + impactShake;
      // Whip rapidly from West (+PI/2) through North (0) to East (-PI/2) staring straight back at VietProDev!
      yaw = lerp(Math.PI / 2, -Math.PI / 2, e);
      pitch = lerp(-0.14, 0.05, e);
      roll = Math.sin(u * Math.PI) * -0.055;
    } else if (t < 4.55) {
      // Phase 4: Heart-stopping rain standoff — Ghost stops dead at VietProDev's parapet unable to cross!
      if (!cin.triggeredStandoff && t >= 2.65) {
        cin.triggeredStandoff = true;
        this.monsters.forceShowcasePose({
          main: {
            floor: 4,
            x: 0.42,
            z: 10.85,
            yaw: Math.PI / 2, // Facing West (-X) staring dead-on at player across the rain!
            state: 'POUNDING',
            enraged: true,
          },
        });
        if (!this.reducedFlashing) this.roofLightningIntensity = 2.8;
        this.audio.play('monster_growl', {
          channel: 'monster',
          volume: 1.0,
          pos: { x: 0.42, y: 11.7, z: 10.85 },
        });
        this.scares.showWhisper(
          'Hàng xóm: Vào nhà mau em ơi!! Có cái gì đứng trên sân thượng bên kia kìa?!',
          3_400,
        );
      }
      const u = (t - 2.22) / (4.55 - 2.22);
      camX = lerp(-1.68, -2.25, easeInOut(u));
      camZ = lerp(10.62, 10.58, u);
      camY = yNeighbor + 1.62 + Math.sin(t * 7.5) * 0.025;
      if (t < 3.92) {
        yaw = -Math.PI / 2 + Math.sin(t * 2.4) * 0.02;
        pitch = 0.05;
      } else {
        // Turn toward the neighbor's warmly lit open sliding balcony door!
        const turnU = easeInOut((t - 3.92) / 0.63);
        yaw = lerp(-Math.PI / 2, Math.PI / 2, turnU);
        pitch = lerp(0.05, -0.02, turnU);
      }
    } else if (t < 5.25) {
      // Phase 5: Step inside the neighbor's glowing house -> warm safe fade!
      const u = (t - 4.55) / 0.7;
      camX = lerp(-2.25, -2.92, easeOut(u));
      camZ = 10.58;
      camY = yNeighbor + 1.62;
      yaw = Math.PI / 2;
      pitch = -0.02;
      this.dawnFade = Math.min(1, u);
    } else {
      cin.finished = true;
      this.activeEscapeCinematic = null;
      this.camera.fov = 68;
      this.camera.updateProjectionMatrix();
      this.monsters.forceShowcasePose({ release: true });
      this.callbacks.onWhisper(null);
      this.callbacks.onEscaped(cin.summary);
      return;
    }

    this.camera.position.set(camX, camY, camZ);
    this.camera.rotation.set(pitch, yaw, roll, 'YXZ');
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(320, this.container.clientWidth || window.innerWidth);
    const h = Math.max(200, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.phoneView.resize(w, h);
    this.postFx.resize(w, h);
  }

  private readonly onContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onLoadingChange({
      loading: false,
      message: '',
      error: 'Trình duyệt tạm mất ngữ cảnh đồ họa WebGL. Đang cố gắng khôi phục...',
    });
  };

  private readonly onContextRestored = (): void => {
    this.callbacks.onLoadingChange({ loading: false, message: '', error: null });
  };

  private installDebugHandle(): void {
    window.__HORROR_DEBUG__ = {
      getState: () => {
        const s = this.controller.getSample();
        return {
          floor: s.floor,
          x: Number(s.x.toFixed(3)),
          y: Number(s.y.toFixed(3)),
          z: Number(s.z.toFixed(3)),
          yaw: Number(s.yaw.toFixed(3)),
          pitch: Number(s.pitch.toFixed(3)),
          loadedFloors: Array.from(this.loadedFloors.keys()).sort(),
          monstersLoaded: this.monsters.isLoaded(),
          preset: this.preset,
          phase: this.snapshot?.phase ?? 'INIT',
          flashlightOn:
            this.previewFlashlightOverride !== null
              ? this.previewFlashlightOverride
              : Boolean(this.snapshot?.player.flashlightOn),
          teammateCount: this.snapshot?.teammates.length ?? 0,
          ...this.monsters.getDebugMirrorAndHaunt(),
        };
      },
      getGazeScareState: () => this.scares.getGazeDebugState(),
      setPreset: (preset) => this.setVisualPreset(preset),
      setCameraPose: async (floor, x, z, yaw, pitch = 0) => {
        await this.ensureFloorsAround(floor);
        const y = HORROR_FLOOR_ELEVATION[floor];
        this.controller.setHidingSpot(null);
        this.controller.setPose(floor, x, y, z, yaw, pitch);
      },
      setFlashlightPreview: (on) => {
        this.previewFlashlightOverride = on;
      },
      showcaseMonsters: (opts) => {
        this.monsters.forceShowcasePose(opts);
      },
      animateShowcaseMonster: (opts) => {
        this.monsters.startShowcasePath(opts);
      },
      resetScareVisuals: () => {
        this.scares.resetScareVisuals(this.loadedFloors);
      },
      forceSpotHaunt: () => {
        this.monsters.forceTriggerActiveHaunt(this.camera);
      },
      setCoopShowcase: (mode) => {
        if (
          'configureCoopShowcase' in this.transport &&
          typeof (this.transport as { configureCoopShowcase?: (m: typeof mode) => void })
            .configureCoopShowcase === 'function'
        ) {
          (this.transport as { configureCoopShowcase: (m: typeof mode) => void }).configureCoopShowcase(mode);
        }
      },
      setShowcaseScene: (scene) => {
        if (
          'configureShowcaseScene' in this.transport &&
          typeof (this.transport as { configureShowcaseScene?: (s: typeof scene) => void })
            .configureShowcaseScene === 'function'
        ) {
          (this.transport as { configureShowcaseScene: (s: typeof scene) => void }).configureShowcaseScene(
            scene,
          );
        }
      },
      inspectDoppelganger: (side) => {
        this.callbacks.onInspectDoppelganger?.(side);
      },
      accuseDoppelganger: (side) => {
        this.accuseDoppelganger(side);
      },
      triggerScare: (scareId) => {
        const s = this.controller.getSample();
        this.scares.handleServerScare(
          { scareId, tier: 'unease', floor: s.floor, x: s.x, z: Math.max(1, s.z - 2) },
          this.loadedFloors,
          { floor: s.floor, x: s.x, y: s.y, z: s.z },
        );
      },
      triggerEscapePreview: (ending?: HorrorEndingKind) => {
        if (
          'triggerEscape' in this.transport &&
          typeof (this.transport as { triggerEscape?: (e?: HorrorEndingKind) => void }).triggerEscape ===
            'function'
        ) {
          (this.transport as { triggerEscape: (e?: HorrorEndingKind) => void }).triggerEscape(ending);
        }
      },
      boltDoor: (doorId: string) => {
        this.transport.sendBoltDoor(doorId);
      },
      interactTarget: (targetId: string) => {
        this.transport.sendInteract(targetId);
      },
      setPhonePreview: (open, tab) => {
        this.phoneOpen = open;
        this.callbacks.onOpenPhoneTab?.(tab, open);
      },
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.unsubscribeTransport?.();
    this.controller.dispose();
    this.audio.dispose();
    this.monsters.dispose();
    this.doppelganger.dispose();
    this.teammates.dispose();
    this.flashlight.dispose(this.scene);
    this.phoneView.dispose();
    this.postFx.dispose();

    for (const built of this.loadedFloors.values()) {
      this.scene.remove(built.builtTour.group);
      this.scene.remove(built.overlayGroup);
      built.dispose();
    }
    this.loadedFloors.clear();
    this.assets.dispose();

    this.scene.remove(this.ambientLight);
    this.ambientLight.dispose();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
    if (window.__HORROR_DEBUG__) {
      delete window.__HORROR_DEBUG__;
    }
  }
}
