import * as THREE from 'three';
import { useDevice } from '../lib/device';
import {
  CollisionWorld,
  computeDesiredLoadedFloors,
  detectLocation,
  type DetectedLocation,
  type Vec3Pos,
} from './CollisionWorld';
import {
  FirstPersonController,
  MAX_DT_SECONDS,
  SPRINT_SPEED_MPS,
  WALK_SPEED_MPS,
} from './FirstPersonController';
import {
  appendDevCacheBust,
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
  parseTourFloorChunk,
  resolveInitialTourTarget,
  type TourDebugApi,
  type TourDoorDebugState,
  type TourFloorChunkPayload,
  type TourFloorSpec,
  type TourManifest,
  type TourPortalSpec,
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
  onTransitionChange?: (label: string | null) => void;
}

export interface ResolvedFloorEnvironment {
  skyColor: string;
  cameraFar: number;
  cameraNear: number;
  fog: { color: string; near: number; far: number } | null;
  walkSpeed: number;
  sprintSpeed: number;
}

/**
 * Resolves effective per-floor rendering & movement environment settings from floor overrides
 * and manifest defaults. `floor.fogColor === null` explicitly clears outdoor fog for indoor spaces.
 */
export function resolveFloorEnvironment(
  manifest: TourManifest,
  floor: TourFloorSpec,
): ResolvedFloorEnvironment {
  const skyColor = floor.skyColor ?? manifest.skyColor ?? '#d8dee6';
  const cameraFar = floor.cameraFar ?? manifest.cameraFar ?? 125;
  const cameraNear = cameraFar > 200 ? 0.15 : 0.08;

  let fog: { color: string; near: number; far: number } | null = null;
  if (floor.fogColor === null) {
    fog = null;
  } else if (typeof floor.fogColor === 'string' && floor.fogColor.length > 0) {
    const near = floor.fogNear ?? manifest.fogNear ?? Math.round(cameraFar * 0.35);
    const far = floor.fogFar ?? manifest.fogFar ?? cameraFar;
    fog = { color: floor.fogColor, near, far };
  } else if (manifest.fogColor && manifest.fogNear !== undefined && manifest.fogFar !== undefined) {
    fog = {
      color: manifest.fogColor,
      near: floor.fogNear ?? manifest.fogNear,
      far: floor.fogFar ?? manifest.fogFar,
    };
  }

  const walkSpeed = floor.walkSpeed ?? manifest.walkSpeed ?? WALK_SPEED_MPS;
  const sprintSpeed = floor.sprintSpeed ?? manifest.sprintSpeed ?? SPRINT_SPEED_MPS;

  return { skyColor, cameraFar, cameraNear, fog, walkSpeed, sprintSpeed };
}

/**
 * Strips all visual geometry arrays (`meshes`, `cutouts`, `animatedDoors`, `mirrors`) from a
 * hydrated floor spec so JS RAM retains only lightweight collision/navigation metadata after GPU upload.
 */
export function stripFloorGeometryForCollision(spec: TourFloorSpec): TourFloorSpec {
  return {
    ...spec,
    rooms: spec.rooms.map((room) => ({
      ...room,
      meshes: [],
      cutouts: [],
      mirrors: undefined,
    })),
    stairs: spec.stairs.map((stair) => ({
      ...stair,
      meshes: undefined,
      cutouts: undefined,
    })),
    animatedDoors: undefined,
    mirrors: undefined,
  };
}

const TELEMETRY_INTERVAL_MS = 200;
const PORTAL_COOLDOWN_MS = 1500;
const PORTAL_FADE_IN_MS = 90;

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
  private readonly hydratedCollisionSpecs = new Map<string, TourFloorSpec>();
  private readonly chunkFetchPromises = new Map<string, Promise<TourFloorChunkPayload>>();
  private readonly prefetchedUrls = new Set<string>();
  private desiredFloorIds = new Set<string>();
  private readonly devCacheBust?: number;

  private activeFloorId: string;
  private lastLocation: DetectedLocation;
  private activePortal: TourPortalSpec | null = null;
  private transitioning = false;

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

    const cameraFar = manifest.cameraFar ?? 125;
    const cameraNear = cameraFar > 200 ? 0.15 : 0.08;
    this.camera = new THREE.PerspectiveCamera(DEFAULT_FOV, initW / initH, cameraNear, cameraFar);

    if (manifest.fogColor && manifest.fogNear !== undefined && manifest.fogFar !== undefined) {
      this.scene.fog = new THREE.Fog(manifest.fogColor, manifest.fogNear, manifest.fogFar);
    }

    this.collision = new CollisionWorld({
      radius: manifest.playerRadius ?? DEFAULT_PLAYER_RADIUS,
      eyeHeight: manifest.eyeHeight ?? DEFAULT_EYE_HEIGHT,
    });

    this.controller = new FirstPersonController(
      this.camera,
      this.canvas,
      this.collision,
      {
        onPointerLockChange: (locked) => {
          this.callbacks.onPointerLockChange?.(locked);
          this.emitTelemetryNow();
        },
        onToggleMenu: () => {
          this.callbacks.onToggleMenu?.();
        },
        onInteract: () => {
          void this.triggerActivePortal();
        },
      },
      {
        walkSpeed: manifest.walkSpeed,
        sprintSpeed: manifest.sprintSpeed,
      },
    );

    const initialTarget = resolveInitialTourTarget(manifest, {
      floorId: options.initialFloorId,
      roomId: options.initialRoomId,
    });
    this.activeFloorId = initialTarget.floorId;
    const initialFloor = this.getFloorSpec(this.activeFloorId);
    if (initialFloor) {
      this.applyFloorEnvironment(initialFloor);
    }

    this.controller.setSpawn(initialTarget.spawn);
    this.lastLocation = this.detectCurrentLocation(this.controller.getPosition());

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

    const pos = this.controller.getPosition();
    this.lastLocation = this.detectCurrentLocation(pos);
    this.updateActivePortalAndPrefetch(pos);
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
      activePortal: this.activePortal
        ? {
            id: this.activePortal.id,
            label: this.activePortal.label,
            promptText: this.activePortal.promptText ?? this.activePortal.label,
            targetFloorId: this.activePortal.targetFloorId,
          }
        : null,
    };
  }

  /** Activates the interactive `[E]` doorway portal at the player's current position. */
  public async triggerActivePortal(): Promise<boolean> {
    if (this.disposed || this.transitioning) return false;
    const pos = this.controller.getPosition();
    const portal = this.collision.findInteractivePortal(pos);
    if (!portal) return false;

    const targetFloor = this.getFloorSpec(portal.targetFloorId);
    if (!targetFloor) return false;

    this.transitioning = true;
    this.activePortal = null;
    const transitionLabel = portal.promptText ?? portal.label ?? targetFloor.displayName;
    this.callbacks.onTransitionChange?.(transitionLabel);
    this.emitTelemetryNow();

    const prevFloorId = this.activeFloorId;
    try {
      this.activeFloorId = targetFloor.id;
      const minFade = new Promise<void>((resolve) => {
        window.setTimeout(resolve, PORTAL_FADE_IN_MS);
      });
      const [switched] = await Promise.all([this.switchSoleFloor(targetFloor.id), minFade]);
      if (this.disposed) return false;
      if (!switched) {
        this.activeFloorId = prevFloorId;
        this.updateActivePortalAndPrefetch(this.controller.getPosition());
        this.emitTelemetryNow();
        return false;
      }

      this.controller.setSpawn(portal.targetSpawn);
      const nextPos = this.controller.getPosition();
      this.lastLocation = this.detectCurrentLocation(nextPos);
      this.updateActivePortalAndPrefetch(nextPos);
      this.snapDoorsToCurrentPosition();
      this.renderSingleFrame();
      this.emitTelemetryNow();
      return true;
    } finally {
      this.transitioning = false;
      if (!this.disposed) {
        this.callbacks.onTransitionChange?.(null);
      }
    }
  }

  /** Teleports cleanly to a specific room on any floor, unloading non-target floors. */
  public async teleportToRoom(floorId: string, roomId: string): Promise<boolean> {
    if (this.disposed || this.transitioning) return false;
    const floor = this.getFloorSpec(floorId);
    if (!floor) return false;
    let room = floor.rooms.find((r) => r.id === roomId);
    if (!room && !floor.dataUrl) return false;

    const prevFloor = this.getFloorSpec(this.activeFloorId);
    const showTransition = floor.id !== this.activeFloorId && Boolean(floor.dataUrl || prevFloor?.dataUrl);
    if (showTransition) {
      this.transitioning = true;
      this.activePortal = null;
      this.callbacks.onTransitionChange?.(floor.displayName);
    }

    const prevFloorId = this.activeFloorId;
    try {
      this.activeFloorId = floor.id;
      const switched = await this.switchSoleFloor(floor.id);
      if (this.disposed) return false;
      if (!switched) {
        this.activeFloorId = prevFloorId;
        return false;
      }

      const effectiveFloor = this.getCollisionFloorSpec(floor.id);
      room = effectiveFloor?.rooms.find((r) => r.id === roomId) ?? room;
      if (!room) return false;

      this.controller.setSpawn(room.spawn);
      const nextPos = this.controller.getPosition();
      this.lastLocation = this.detectCurrentLocation(nextPos);
      this.updateActivePortalAndPrefetch(nextPos);
      this.snapDoorsToCurrentPosition();
      this.renderSingleFrame();
      this.emitTelemetryNow();
      return true;
    } finally {
      if (showTransition) {
        this.transitioning = false;
        if (!this.disposed) {
          this.callbacks.onTransitionChange?.(null);
        }
      }
    }
  }

  /** Teleports cleanly to a floor's default spawn, unloading all other floors. */
  public async teleportToFloor(floorId: string): Promise<boolean> {
    if (this.disposed || this.transitioning) return false;
    const floor = this.getFloorSpec(floorId);
    if (!floor) return false;

    const prevFloor = this.getFloorSpec(this.activeFloorId);
    const showTransition = floor.id !== this.activeFloorId && Boolean(floor.dataUrl || prevFloor?.dataUrl);
    if (showTransition) {
      this.transitioning = true;
      this.activePortal = null;
      this.callbacks.onTransitionChange?.(floor.displayName);
    }

    const prevFloorId = this.activeFloorId;
    try {
      this.activeFloorId = floor.id;
      const switched = await this.switchSoleFloor(floor.id);
      if (this.disposed) return false;
      if (!switched) {
        this.activeFloorId = prevFloorId;
        return false;
      }

      this.controller.setSpawn(floor.spawn);
      const nextPos = this.controller.getPosition();
      this.lastLocation = this.detectCurrentLocation(nextPos);
      this.updateActivePortalAndPrefetch(nextPos);
      this.snapDoorsToCurrentPosition();
      this.renderSingleFrame();
      this.emitTelemetryNow();
      return true;
    } finally {
      if (showTransition) {
        this.transitioning = false;
        if (!this.disposed) {
          this.callbacks.onTransitionChange?.(null);
        }
      }
    }
  }

  /**
   * Returns smoothly from an interior building chunk back to the default outdoor campus floor,
   * landing right outside that building's front doorway when an exit portal is defined.
   */
  public async exitToDefaultFloor(): Promise<boolean> {
    if (this.disposed || this.transitioning) return false;
    const defaultId = this.manifest.defaultFloorId;
    if (this.activeFloorId === defaultId) return false;

    const activeHydrated = this.getCollisionFloorSpec(this.activeFloorId);
    const exitPortal = activeHydrated?.portals?.find((p) => p.targetFloorId === defaultId);
    if (!exitPortal) {
      return this.teleportToFloor(defaultId);
    }

    const targetFloor = this.getFloorSpec(defaultId);
    if (!targetFloor) return false;

    this.transitioning = true;
    this.activePortal = null;
    const label = exitPortal.promptText ?? exitPortal.label ?? targetFloor.displayName;
    this.callbacks.onTransitionChange?.(label);
    this.emitTelemetryNow();

    const prevFloorId = this.activeFloorId;
    try {
      this.activeFloorId = targetFloor.id;
      const minFade = new Promise<void>((resolve) => {
        window.setTimeout(resolve, PORTAL_FADE_IN_MS);
      });
      const [switched] = await Promise.all([this.switchSoleFloor(targetFloor.id), minFade]);
      if (this.disposed) return false;
      if (!switched) {
        this.activeFloorId = prevFloorId;
        this.updateActivePortalAndPrefetch(this.controller.getPosition());
        this.emitTelemetryNow();
        return false;
      }

      this.controller.setSpawn(exitPortal.targetSpawn);
      const nextPos = this.controller.getPosition();
      this.lastLocation = this.detectCurrentLocation(nextPos);
      this.updateActivePortalAndPrefetch(nextPos);
      this.snapDoorsToCurrentPosition();
      this.renderSingleFrame();
      this.emitTelemetryNow();
      return true;
    } finally {
      this.transitioning = false;
      if (!this.disposed) {
        this.callbacks.onTransitionChange?.(null);
      }
    }
  }

  private getFloorSpec(floorId: string): TourFloorSpec | undefined {
    return this.manifest.floors.find((f) => f.id === floorId);
  }

  private getCollisionFloorSpec(floorId: string): TourFloorSpec | undefined {
    return this.hydratedCollisionSpecs.get(floorId) ?? this.getFloorSpec(floorId);
  }

  /** Builds a lightweight manifest view using hydrated collision specs and excluding unloaded lazy chunks. */
  private getEffectiveManifestForLocation(): TourManifest {
    const activeRaw = this.getFloorSpec(this.activeFloorId);
    if (activeRaw?.dataUrl) {
      const hydrated = this.getCollisionFloorSpec(this.activeFloorId) ?? activeRaw;
      return { ...this.manifest, floors: [hydrated] };
    }
    const floors: TourFloorSpec[] = [];
    for (const f of this.manifest.floors) {
      if (f.dataUrl && !this.loadedFloors.has(f.id) && f.id !== this.activeFloorId) {
        continue;
      }
      floors.push(this.hydratedCollisionSpecs.get(f.id) ?? f);
    }
    return { ...this.manifest, floors: floors.length > 0 ? floors : this.manifest.floors };
  }

  private detectCurrentLocation(pos: Vec3Pos): DetectedLocation {
    return detectLocation(this.getEffectiveManifestForLocation(), pos, this.activeFloorId);
  }

  private applyFloorEnvironment(floor: TourFloorSpec): void {
    const env = resolveFloorEnvironment(this.manifest, floor);
    const bg = new THREE.Color(env.skyColor);
    this.scene.background = bg;
    this.renderer.setClearColor(bg, 1);

    if (this.camera.far !== env.cameraFar || this.camera.near !== env.cameraNear) {
      this.camera.near = env.cameraNear;
      this.camera.far = env.cameraFar;
      this.camera.updateProjectionMatrix();
    }

    if (env.fog) {
      this.scene.fog = new THREE.Fog(env.fog.color, env.fog.near, env.fog.far);
    } else {
      this.scene.fog = null;
    }

    this.controller.setMoveSpeeds(env.walkSpeed, env.sprintSpeed);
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

  /** Loads `targetFloorId` and unloads + disposes every other floor. Returns `false` if load failed. */
  private async switchSoleFloor(targetFloorId: string): Promise<boolean> {
    const wasAlreadySoleLoaded = this.loadedFloors.size === 1 && this.loadedFloors.has(targetFloorId);
    this.desiredFloorIds = new Set([targetFloorId]);
    this.callbacks.onFloorLoadingChange?.(true);
    try {
      const built = await this.ensureFloorLoaded(targetFloorId);
      if (this.disposed) return false;
      if (!built) {
        this.desiredFloorIds = new Set(this.loadedFloors.keys());
        return false;
      }
      for (const loadedId of Array.from(this.loadedFloors.keys())) {
        if (loadedId !== targetFloorId) {
          this.unloadFloor(loadedId);
        }
      }
      if (!wasAlreadySoleLoaded) {
        this.renderer.renderLists.dispose();
      }
      this.syncCollisionFloors();
      const targetFloor = this.getCollisionFloorSpec(targetFloorId) ?? this.getFloorSpec(targetFloorId);
      if (targetFloor) {
        this.applyFloorEnvironment(targetFloor);
      }
      if (!wasAlreadySoleLoaded) {
        this.camera.updateMatrixWorld();
        this.renderer.compile(this.scene, this.camera);
      }
      return true;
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
      this.getEffectiveManifestForLocation(),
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

  private fetchFloorChunk(dataUrl: string): Promise<TourFloorChunkPayload> {
    const fetchUrl = appendDevCacheBust(dataUrl, this.devCacheBust);
    const inflight = this.chunkFetchPromises.get(fetchUrl);
    if (inflight) return inflight;

    const promise = fetch(fetchUrl)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Không tải được chunk tầng ${dataUrl} (${res.status}).`);
        }
        const raw: unknown = await res.json();
        return parseTourFloorChunk(raw);
      })
      .finally(() => {
        this.chunkFetchPromises.delete(fetchUrl);
      });

    this.chunkFetchPromises.set(fetchUrl, promise);
    return promise;
  }

  private prefetchFloorChunk(targetFloorId: string): void {
    if (this.disposed || this.loadedFloors.has(targetFloorId)) return;
    const targetFloor = this.getFloorSpec(targetFloorId);
    if (!targetFloor?.dataUrl) return;

    const fetchUrl = appendDevCacheBust(targetFloor.dataUrl, this.devCacheBust);
    if (this.prefetchedUrls.has(fetchUrl)) return;
    this.prefetchedUrls.add(fetchUrl);

    // Silently warm browser HTTP cache without parsing geometry or touching WebGL
    void fetch(fetchUrl)
      .then((res) => (res.ok ? res.arrayBuffer() : undefined))
      .catch(() => {
        this.prefetchedUrls.delete(fetchUrl);
      });
  }

  private async ensureFloorLoaded(floorId: string): Promise<BuiltFloor | null> {
    const existing = this.loadedFloors.get(floorId);
    if (existing) return existing;

    const inflight = this.loadingFloorPromises.get(floorId);
    if (inflight) return inflight;

    const spec = this.getFloorSpec(floorId);
    if (!spec) return null;

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const promise = (async (): Promise<BuiltFloor | null> => {
      try {
        let buildSpec = spec;
        let collisionSpec: TourFloorSpec | null = null;
        if (spec.dataUrl) {
          const chunk = await this.fetchFloorChunk(spec.dataUrl);
          if (this.disposed || !this.desiredFloorIds.has(floorId)) {
            return null;
          }
          buildSpec = {
            ...spec,
            rooms: chunk.rooms.length > 0 ? chunk.rooms : spec.rooms,
            stairs: chunk.stairs.length > 0 ? chunk.stairs : spec.stairs,
            colliders: chunk.colliders.length > 0 ? chunk.colliders : spec.colliders,
            portals: chunk.portals ?? spec.portals,
            animatedDoors: chunk.animatedDoors ?? spec.animatedDoors,
            mirrors: chunk.mirrors ?? spec.mirrors,
          };
          collisionSpec = stripFloorGeometryForCollision(buildSpec);
        }

        const built = await buildFloorGroup(buildSpec, maxAniso, this.devCacheBust, {
          disableMirrors: useDevice.getState().mobileUi,
        });
        if (this.disposed || !this.desiredFloorIds.has(floorId)) {
          built.dispose();
          return null;
        }
        if (collisionSpec) {
          this.hydratedCollisionSpecs.set(floorId, collisionSpec);
        }
        this.loadedFloors.set(floorId, built);
        this.scene.add(built.group);
        this.syncCollisionFloors();
        return built;
      } catch (err) {
        console.error(`[Tour] Lỗi dựng tầng ${floorId}:`, err);
        return null;
      } finally {
        this.loadingFloorPromises.delete(floorId);
      }
    })();

    this.loadingFloorPromises.set(floorId, promise);
    return promise;
  }

  private unloadFloor(floorId: string): void {
    const built = this.loadedFloors.get(floorId);
    if (built) {
      this.scene.remove(built.group);
      built.dispose();
      this.loadedFloors.delete(floorId);
    }
    this.hydratedCollisionSpecs.delete(floorId);
  }

  private syncCollisionFloors(): void {
    const ids = new Set<string>([...this.loadedFloors.keys(), ...this.desiredFloorIds]);
    const specs: TourFloorSpec[] = [];
    for (const id of ids) {
      const spec = this.getCollisionFloorSpec(id);
      if (spec) specs.push(spec);
    }
    this.collision.setActiveFloors(specs);
  }

  private updateActivePortalAndPrefetch(pos: Vec3Pos): boolean {
    const nearby = this.collision.findPrefetchPortals(pos);
    for (const portal of nearby) {
      this.prefetchFloorChunk(portal.targetFloorId);
    }

    const nextPortal = this.collision.findInteractivePortal(pos);
    const prevId = this.activePortal?.id ?? null;
    const nextId = nextPortal?.id ?? null;
    this.activePortal = nextPortal;
    return prevId !== nextId;
  }

  private updateLocationAndPortals(nowMs: number): void {
    const pos = this.controller.getPosition();

    // Check optional automatic floor-transfer portals (with cooldown)
    if (nowMs >= this.portalCooldownUntil && !this.transitioning) {
      const portal = this.collision.findTriggeredPortal(pos);
      if (portal) {
        this.portalCooldownUntil = nowMs + PORTAL_COOLDOWN_MS;
        this.activeFloorId = portal.targetFloorId;
        void this.switchSoleFloor(portal.targetFloorId).then(() => {
          if (this.disposed) return;
          this.controller.setSpawn(portal.targetSpawn);
          const nextPos = this.controller.getPosition();
          this.lastLocation = this.detectCurrentLocation(nextPos);
          this.updateActivePortalAndPrefetch(nextPos);
          this.snapDoorsToCurrentPosition();
          this.renderSingleFrame();
          this.emitTelemetryNow();
        });
        return;
      }
    }

    const portalChanged = this.updateActivePortalAndPrefetch(pos);

    const nextLoc = this.detectCurrentLocation(pos);
    const locationChanged =
      nextLoc.floorId !== this.lastLocation.floorId || nextLoc.roomId !== this.lastLocation.roomId;
    this.lastLocation = nextLoc;

    if (nextLoc.floorId !== this.activeFloorId) {
      this.activeFloorId = nextLoc.floorId;
      const floor = this.getCollisionFloorSpec(this.activeFloorId);
      if (floor) {
        this.applyFloorEnvironment(floor);
      }
    }

    this.syncLoadedFloorsForPosition();

    if (locationChanged || portalChanged) {
      this.emitTelemetryNow(nowMs);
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

    const moved = !this.transitioning && this.controller.update(dt);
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
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, useDevice.getState().mobileUi ? 1.25 : 1.5),
    );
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
      triggerPortal: async () => {
        this.callbacks.onProgrammaticNavigate?.();
        return this.triggerActivePortal();
      },
      getMemoryStats: () => ({
        textures: this.renderer.info.memory.textures,
        geometries: this.renderer.info.memory.geometries,
        loadedFloors: Array.from(this.loadedFloors.keys()),
        hydratedChunks: this.hydratedCollisionSpecs.size,
      }),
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
    this.hydratedCollisionSpecs.clear();
    this.chunkFetchPromises.clear();
    this.prefetchedUrls.clear();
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
