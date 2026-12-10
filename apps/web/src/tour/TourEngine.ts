import * as THREE from 'three';
import { useDevice } from '../lib/device';
import {
  CollisionWorld,
  computeDesiredLoadedFloors,
  detectLocation,
  type DetectedLocation,
} from './CollisionWorld';
import { FirstPersonController, MAX_DT_SECONDS } from './FirstPersonController';
import {
  applyDoorPivotRotation,
  buildFloorGroup,
  computeDoorTargetAngle,
  stepDoorAngle,
  type BuiltFloor,
} from './FloorBuilder';
import {
  DEFAULT_EYE_HEIGHT,
  DEFAULT_FOV,
  DEFAULT_PLAYER_RADIUS,
  resolveInitialTourTarget,
  type TourDebugApi,
  type TourDoorDebugState,
  type TourFloorSpec,
  type TourManifest,
  type TourTelemetry,
} from './tour-types';

export interface TourEngineOptions {
  initialFloorId?: string | null;
  initialRoomId?: string | null;
  /** Dev-only atomic cache-bust token shared between `manifest.json` and `.webp` textures. */
  devCacheBust?: number;
}

export interface TourEngineCallbacks {
  onTelemetry?: (telemetry: TourTelemetry) => void;
  onPointerLockChange?: (locked: boolean) => void;
  onToggleMenu?: () => void;
  onFloorLoadingChange?: (loading: boolean) => void;
  onProgrammaticNavigate?: () => void;
}

const TELEMETRY_INTERVAL_MS = 200;
const PORTAL_COOLDOWN_MS = 1500;

/**
 * Self-contained Three.js first-person architectural tour engine.
 * - Purely client-side, manifest-driven, zero realtime lighting/shadows
 * - Renders only active floor (+ at most 1 adjacent floor during staircase transition)
 * - Disposes all GPU geometries, materials, and textures when leaving a floor or unmounting
 * - Pauses requestAnimationFrame when `document.hidden === true`
 */
export class TourEngine {
  private readonly container: HTMLElement;
  private readonly manifest: TourManifest;
  private readonly callbacks: TourEngineCallbacks;

  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly collision: CollisionWorld;
  private readonly controller: FirstPersonController;
  private readonly resizeObserver: ResizeObserver;

  private readonly loadedFloors = new Map<string, BuiltFloor>();
  private readonly loadingFloorPromises = new Map<string, Promise<BuiltFloor | null>>();
  private desiredFloorIds = new Set<string>();
  private readonly devCacheBust?: number;

  private activeFloorId: string;
  private lastLocation: DetectedLocation;

  private rafId: number | null = null;
  private lastFrameTime = 0;
  private fpsFrameCount = 0;
  private fpsSampleStart = 0;
  private currentFps = 0;
  private lastTelemetryEmit = 0;
  private portalCooldownUntil = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    manifest: TourManifest,
    callbacks: TourEngineCallbacks = {},
    options: TourEngineOptions = {},
  ) {
    this.container = container;
    this.manifest = manifest;
    this.callbacks = callbacks;
    this.devCacheBust = options.devCacheBust ?? (import.meta.env.DEV ? Date.now() : undefined);

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'tour-canvas';
    this.canvas.tabIndex = 0;
    this.container.appendChild(this.canvas);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: !useDevice.getState().mobileUi,
      alpha: false,
      powerPreference: 'default',
    });
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, useDevice.getState().mobileUi ? 1.25 : 1.5),
    );
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = false;

    this.scene = new THREE.Scene();

    const rect = this.container.getBoundingClientRect();
    const initW = Math.max(1, Math.floor(rect.width || window.innerWidth));
    const initH = Math.max(1, Math.floor(rect.height || window.innerHeight));
    this.renderer.setSize(initW, initH, false);

    this.camera = new THREE.PerspectiveCamera(DEFAULT_FOV, initW / initH, 0.08, 125);

    this.collision = new CollisionWorld({
      radius: manifest.playerRadius ?? DEFAULT_PLAYER_RADIUS,
      eyeHeight: manifest.eyeHeight ?? DEFAULT_EYE_HEIGHT,
    });

    this.controller = new FirstPersonController(this.camera, this.canvas, this.collision, {
      onPointerLockChange: (locked) => {
        this.callbacks.onPointerLockChange?.(locked);
        this.emitTelemetryNow();
      },
      onToggleMenu: () => {
        this.callbacks.onToggleMenu?.();
      },
    });

    const initialTarget = resolveInitialTourTarget(manifest, {
      floorId: options.initialFloorId,
      roomId: options.initialRoomId,
    });
    this.activeFloorId = initialTarget.floorId;
    this.applySkyColor(this.activeFloorId);

    this.controller.setSpawn(initialTarget.spawn);
    this.lastLocation = detectLocation(this.manifest, this.controller.getPosition(), this.activeFloorId);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    this.installDebugApi();
  }

  /** Loads the initial floor and starts the render loop. */
  public async start(): Promise<void> {
    if (this.disposed) return;
    await this.switchSoleFloor(this.activeFloorId);
    if (this.disposed) return;

    this.snapDoorsToCurrentPosition();
    this.renderSingleFrame();
    this.emitTelemetryNow();
    if (!document.hidden) {
      this.startLoop();
    }
  }

  public requestPointerLock(): void {
    this.controller.requestPointerLock();
  }

  public exitPointerLock(): void {
    this.controller.exitPointerLock();
  }

  public setInputEnabled(enabled: boolean): void {
    this.controller.setInputEnabled(enabled);
  }

  public getTelemetry(): TourTelemetry {
    const pos = this.controller.getPosition();
    return {
      fps: this.currentFps,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      textures: this.renderer.info.memory.textures,
      geometries: this.renderer.info.memory.geometries,
      currentFloorId: this.lastLocation.floorId,
      currentFloorName: this.lastLocation.floorName,
      currentFloorFolder: this.lastLocation.floorFolder,
      currentRoomId: this.lastLocation.roomId,
      currentRoomName: this.lastLocation.roomName,
      currentRoomFolder: this.lastLocation.roomFolder,
      currentRoomStatus: this.lastLocation.roomStatus,
      playerPos: {
        x: Number(pos.x.toFixed(3)),
        y: Number(pos.y.toFixed(3)),
        z: Number(pos.z.toFixed(3)),
      },
      cameraYaw: Number(this.controller.getYaw().toFixed(4)),
      cameraPitch: Number(this.controller.getPitch().toFixed(4)),
      loadedFloors: Array.from(this.loadedFloors.keys()),
      pointerLocked: this.controller.isPointerLocked(),
    };
  }

  /** Teleports cleanly to a specific room on any floor, unloading non-target floors. */
  public async teleportToRoom(floorId: string, roomId: string): Promise<boolean> {
    if (this.disposed) return false;
    const floor = this.getFloorSpec(floorId);
    if (!floor) return false;
    const room = floor.rooms.find((r) => r.id === roomId);
    if (!room) return false;

    this.activeFloorId = floor.id;
    this.applySkyColor(floor.id);
    await this.switchSoleFloor(floor.id);
    if (this.disposed) return false;

    this.controller.setSpawn(room.spawn);
    this.lastLocation = detectLocation(this.manifest, this.controller.getPosition(), this.activeFloorId);
    this.snapDoorsToCurrentPosition();
    this.renderSingleFrame();
    this.emitTelemetryNow();
    return true;
  }

  /** Teleports cleanly to a floor's default spawn, unloading all other floors. */
  public async teleportToFloor(floorId: string): Promise<boolean> {
    if (this.disposed) return false;
    const floor = this.getFloorSpec(floorId);
    if (!floor) return false;

    this.activeFloorId = floor.id;
    this.applySkyColor(floor.id);
    await this.switchSoleFloor(floor.id);
    if (this.disposed) return false;

    this.controller.setSpawn(floor.spawn);
    this.lastLocation = detectLocation(this.manifest, this.controller.getPosition(), this.activeFloorId);
    this.snapDoorsToCurrentPosition();
    this.renderSingleFrame();
    this.emitTelemetryNow();
    return true;
  }

  private getFloorSpec(floorId: string): TourFloorSpec | undefined {
    return this.manifest.floors.find((f) => f.id === floorId);
  }

  private applySkyColor(floorId: string): void {
    const floor = this.getFloorSpec(floorId);
    const hex = floor?.skyColor ?? this.manifest.skyColor ?? '#d8dee6';
    const color = new THREE.Color(hex);
    this.scene.background = color;
    this.renderer.setClearColor(color, 1);
  }

  private updateAnimatedDoors(dtSeconds: number): void {
    const pos = this.controller.getPosition();
    for (const built of this.loadedFloors.values()) {
      for (const door of built.animatedDoors) {
        door.targetAngle = computeDoorTargetAngle(door.spec, pos, door.override);
        door.currentAngle = stepDoorAngle(
          door.currentAngle,
          door.targetAngle,
          door.spec.speedRadPerSec ?? 4.2,
          dtSeconds,
        );
        applyDoorPivotRotation(door);
      }
    }
  }

  private snapDoorsToCurrentPosition(): void {
    const pos = this.controller.getPosition();
    for (const built of this.loadedFloors.values()) {
      for (const door of built.animatedDoors) {
        door.targetAngle = computeDoorTargetAngle(door.spec, pos, door.override);
        door.currentAngle = door.targetAngle;
        applyDoorPivotRotation(door);
      }
    }
  }

  public getDoorStates(): TourDoorDebugState[] {
    const states: TourDoorDebugState[] = [];
    for (const built of this.loadedFloors.values()) {
      for (const door of built.animatedDoors) {
        const span = door.spec.openAngle - door.spec.closedAngle;
        const openness =
          Math.abs(span) > 1e-5
            ? Math.max(0, Math.min(1, (door.currentAngle - door.spec.closedAngle) / span))
            : 0;
        states.push({
          id: door.id,
          angle: Number(door.currentAngle.toFixed(4)),
          targetAngle: Number(door.targetAngle.toFixed(4)),
          openness: Number(openness.toFixed(3)),
          isOpen: openness >= 0.5,
        });
      }
    }
    return states;
  }

  public setDoorOverride(doorId: string, mode: 'open' | 'closed' | 'auto'): void {
    const pos = this.controller.getPosition();
    for (const built of this.loadedFloors.values()) {
      for (const door of built.animatedDoors) {
        if (doorId !== 'all' && door.id !== doorId) continue;
        door.override = mode;
        door.targetAngle = computeDoorTargetAngle(door.spec, pos, mode);
        if (mode !== 'auto') {
          door.currentAngle = door.targetAngle;
          applyDoorPivotRotation(door);
        }
      }
    }
    this.renderSingleFrame();
  }

  /** Loads `targetFloorId` and unloads + disposes every other floor. */
  private async switchSoleFloor(targetFloorId: string): Promise<void> {
    this.desiredFloorIds = new Set([targetFloorId]);
    this.callbacks.onFloorLoadingChange?.(true);
    try {
      await this.ensureFloorLoaded(targetFloorId);
      if (this.disposed) return;
      for (const loadedId of Array.from(this.loadedFloors.keys())) {
        if (loadedId !== targetFloorId) {
          this.unloadFloor(loadedId);
        }
      }
      this.syncCollisionFloors();
    } finally {
      if (!this.disposed) {
        this.callbacks.onFloorLoadingChange?.(false);
      }
    }
  }

  /** Loads any desired floor (e.g. adjacent floor near stairs) and disposes departed floors. */
  private syncLoadedFloorsForPosition(): void {
    const pos = this.controller.getPosition();
    const desiredList = computeDesiredLoadedFloors(
      this.manifest,
      pos,
      this.activeFloorId,
      new Set(this.loadedFloors.keys()),
    );
    this.desiredFloorIds = new Set(desiredList);

    // Unload any floor no longer in desired set
    let changed = false;
    for (const loadedId of Array.from(this.loadedFloors.keys())) {
      if (!this.desiredFloorIds.has(loadedId)) {
        this.unloadFloor(loadedId);
        changed = true;
      }
    }
    if (changed) {
      this.syncCollisionFloors();
    }

    // Trigger async load for newly desired adjacent floor
    let startedAny = false;
    for (const floorId of desiredList) {
      if (!this.loadedFloors.has(floorId) && !this.loadingFloorPromises.has(floorId)) {
        startedAny = true;
        void this.ensureFloorLoaded(floorId).then(() => {
          if (!this.disposed) {
            this.syncCollisionFloors();
            this.renderSingleFrame();
            this.emitTelemetryNow();
          }
        });
      }
    }
    if (startedAny) {
      this.syncCollisionFloors();
    }
  }

  private async ensureFloorLoaded(floorId: string): Promise<BuiltFloor | null> {
    const existing = this.loadedFloors.get(floorId);
    if (existing) return existing;

    const inflight = this.loadingFloorPromises.get(floorId);
    if (inflight) return inflight;

    const spec = this.getFloorSpec(floorId);
    if (!spec) return null;

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const promise = buildFloorGroup(spec, maxAniso, this.devCacheBust)
      .then((built) => {
        this.loadingFloorPromises.delete(floorId);
        if (this.disposed || !this.desiredFloorIds.has(floorId)) {
          built.dispose();
          return null;
        }
        this.loadedFloors.set(floorId, built);
        this.scene.add(built.group);
        this.syncCollisionFloors();
        return built;
      })
      .catch((err) => {
        this.loadingFloorPromises.delete(floorId);
        console.error(`[Tour] Lỗi dựng tầng ${floorId}:`, err);
        return null;
      });

    this.loadingFloorPromises.set(floorId, promise);
    return promise;
  }

  private unloadFloor(floorId: string): void {
    const built = this.loadedFloors.get(floorId);
    if (!built) return;
    this.scene.remove(built.group);
    built.dispose();
    this.loadedFloors.delete(floorId);
  }

  private syncCollisionFloors(): void {
    const ids = new Set<string>([...this.loadedFloors.keys(), ...this.desiredFloorIds]);
    const specs: TourFloorSpec[] = [];
    for (const id of ids) {
      const spec = this.getFloorSpec(id);
      if (spec) specs.push(spec);
    }
    this.collision.setActiveFloors(specs);
  }

  private updateLocationAndPortals(nowMs: number): void {
    const pos = this.controller.getPosition();

    // Check optional floor-transfer portals (with cooldown)
    if (nowMs >= this.portalCooldownUntil) {
      const portal = this.collision.findTriggeredPortal(pos);
      if (portal) {
        this.portalCooldownUntil = nowMs + PORTAL_COOLDOWN_MS;
        this.activeFloorId = portal.targetFloorId;
        void this.switchSoleFloor(portal.targetFloorId).then(() => {
          if (this.disposed) return;
          this.controller.setSpawn(portal.targetSpawn);
          this.lastLocation = detectLocation(
            this.manifest,
            this.controller.getPosition(),
            this.activeFloorId,
          );
          this.renderSingleFrame();
          this.emitTelemetryNow();
        });
        return;
      }
    }

    const nextLoc = detectLocation(this.manifest, pos, this.activeFloorId);
    const locationChanged =
      nextLoc.floorId !== this.lastLocation.floorId || nextLoc.roomId !== this.lastLocation.roomId;
    this.lastLocation = nextLoc;

    if (nextLoc.floorId !== this.activeFloorId) {
      this.activeFloorId = nextLoc.floorId;
      this.applySkyColor(this.activeFloorId);
    }

    this.syncLoadedFloorsForPosition();

    if (locationChanged) {
      this.emitTelemetryNow();
    }
  }

  private startLoop(): void {
    if (this.disposed || this.rafId !== null) return;
    const now = performance.now();
    this.lastFrameTime = now;
    this.fpsSampleStart = now;
    this.fpsFrameCount = 0;
    this.rafId = requestAnimationFrame(this.tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private readonly tick = (now: number): void => {
    if (this.disposed || document.hidden) {
      this.rafId = null;
      return;
    }

    const dt = Math.min(MAX_DT_SECONDS, Math.max(0, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    const moved = this.controller.update(dt);
    if (moved) {
      this.updateLocationAndPortals(now);
    }
    this.updateAnimatedDoors(dt);

    this.renderSingleFrame();

    // Rolling FPS meter
    this.fpsFrameCount += 1;
    const fpsElapsed = now - this.fpsSampleStart;
    if (fpsElapsed >= 500) {
      this.currentFps = Math.round((this.fpsFrameCount * 1000) / fpsElapsed);
      this.fpsFrameCount = 0;
      this.fpsSampleStart = now;
    }

    if (now - this.lastTelemetryEmit >= TELEMETRY_INTERVAL_MS) {
      this.emitTelemetryNow(now);
    }

    this.rafId = requestAnimationFrame(this.tick);
  };

  private renderSingleFrame(): void {
    if (this.disposed) return;
    this.renderer.render(this.scene, this.camera);
  }

  private emitTelemetryNow(now = performance.now()): void {
    this.lastTelemetryEmit = now;
    this.callbacks.onTelemetry?.(this.getTelemetry());
  }

  private handleResize(): void {
    if (this.disposed) return;
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderSingleFrame();
  }

  private readonly handleVisibilityChange = (): void => {
    if (this.disposed) return;
    if (document.hidden) {
      this.stopLoop();
    } else {
      this.startLoop();
    }
  };

  private installDebugApi(): void {
    const api: TourDebugApi = {
      getState: () => this.getTelemetry(),
      getManifest: () => this.manifest,
      getDoors: () => this.getDoorStates(),
      setDoorOverride: (doorId, mode) => {
        if (this.disposed) return;
        this.setDoorOverride(doorId, mode);
      },
      teleportToRoom: async (floorId, roomId) => {
        this.callbacks.onProgrammaticNavigate?.();
        return this.teleportToRoom(floorId, roomId);
      },
      teleportToFloor: async (floorId) => {
        this.callbacks.onProgrammaticNavigate?.();
        return this.teleportToFloor(floorId);
      },
      setPose: (pose) => {
        if (this.disposed) return;
        this.callbacks.onProgrammaticNavigate?.();
        this.controller.setPose(pose);
        this.updateLocationAndPortals(performance.now());
        this.updateAnimatedDoors(0.5);
        this.renderSingleFrame();
        this.emitTelemetryNow();
      },
      setLook: (yaw, pitch) => {
        if (this.disposed) return;
        this.controller.setLook(yaw, pitch);
        this.renderSingleFrame();
        this.emitTelemetryNow();
      },
      stepMove: ({ forward = 0, right = 0, sprint = false, dt = 1 / 30, steps = 1 }) => {
        const count = Math.max(1, Math.min(600, Math.round(steps)));
        const now = performance.now();
        for (let i = 0; i < count; i++) {
          this.controller.stepMove(forward, right, sprint, dt);
          this.updateLocationAndPortals(now);
          this.updateAnimatedDoors(dt);
        }
        this.renderSingleFrame();
        this.emitTelemetryNow();
        const p = this.controller.getPosition();
        return {
          x: Number(p.x.toFixed(3)),
          y: Number(p.y.toFixed(3)),
          z: Number(p.z.toFixed(3)),
          floorId: this.lastLocation.floorId,
          roomId: this.lastLocation.roomId,
        };
      },
      setKeys: (keys) => {
        this.controller.setVirtualKeys(keys);
      },
      waitForLoaded: async () => {
        if (this.loadingFloorPromises.size > 0) {
          await Promise.all(Array.from(this.loadingFloorPromises.values()));
        }
        this.renderSingleFrame();
        return Array.from(this.loadedFloors.keys());
      },
      renderFrame: () => {
        this.renderSingleFrame();
      },
    };
    window.__TOUR_DEBUG__ = api;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.resizeObserver.disconnect();
    this.controller.dispose();

    for (const floorId of Array.from(this.loadedFloors.keys())) {
      this.unloadFloor(floorId);
    }
    this.scene.clear();
    this.renderer.renderLists.dispose();
    this.renderer.dispose();

    if (this.canvas.parentElement === this.container) {
      this.container.removeChild(this.canvas);
    }
    if (window.__TOUR_DEBUG__) {
      delete window.__TOUR_DEBUG__;
    }
  }
}
