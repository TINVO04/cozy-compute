import type * as THREE from 'three';
import { useDevice } from '../lib/device';
import { consumeVirtualLookDelta, virtualInput } from '../lib/virtual-input';
import type { CollisionWorld, Vec3Pos } from './CollisionWorld';
import { DEFAULT_FOV, type TourSpawn } from './tour-types';

export const WALK_SPEED_MPS = 1.45;
export const SPRINT_SPEED_MPS = 2.45;
export const MAX_PITCH_RAD = (82 * Math.PI) / 180;
export const MAX_DT_SECONDS = 0.1;
const MOUSE_SENSITIVITY = 0.0022;
const MAX_MOUSE_DELTA_PX = 250;

export interface MovementKeyState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
}

export interface ControllerCallbacks {
  onPointerLockChange?: (locked: boolean) => void;
  onToggleMenu?: () => void;
  onInteract?: () => void;
}

export interface ControllerMoveOptions {
  walkSpeed?: number;
  sprintSpeed?: number;
}

function clampPitch(pitch: number): number {
  return Math.max(-MAX_PITCH_RAD, Math.min(MAX_PITCH_RAD, pitch));
}

function normalizeYaw(yaw: number): number {
  let y = yaw;
  while (y > Math.PI) y -= Math.PI * 2;
  while (y < -Math.PI) y += Math.PI * 2;
  return y;
}

/**
 * First-person camera & keyboard/mouse movement controller for `/tour`.
 * - PointerLock mouse look with ±82° pitch clamp
 * - WASD / Arrow keys movement + Shift sprint
 * - Clamped delta-time (`<= 0.1s`) routed through `CollisionWorld`
 * - Deterministic programmatic controls for `window.__TOUR_DEBUG__`
 */
export class FirstPersonController {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;
  private readonly collision: CollisionWorld;
  private readonly callbacks: ControllerCallbacks;
  private walkSpeed: number;
  private sprintSpeed: number;

  private pos: Vec3Pos = { x: 0, y: 0, z: 0 };
  private yaw = 0;
  private pitch = 0;
  private pointerLocked = false;
  private inputEnabled = true;

  private readonly physicalKeys: MovementKeyState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
  };

  private readonly virtualKeys: MovementKeyState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
  };

  private disposed = false;

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    collision: CollisionWorld,
    callbacks: ControllerCallbacks = {},
    moveOptions?: ControllerMoveOptions,
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.collision = collision;
    this.callbacks = callbacks;
    this.walkSpeed = moveOptions?.walkSpeed ?? WALK_SPEED_MPS;
    this.sprintSpeed = moveOptions?.sprintSpeed ?? SPRINT_SPEED_MPS;

    this.camera.rotation.order = 'YXZ';

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('mousemove', this.handleMouseMove);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
  }

  public setInputEnabled(enabled: boolean): void {
    this.inputEnabled = enabled;
    if (!enabled) {
      this.clearPhysicalKeys();
    }
  }

  public setMoveSpeeds(walkSpeed: number, sprintSpeed: number): void {
    if (Number.isFinite(walkSpeed) && walkSpeed > 0) {
      this.walkSpeed = walkSpeed;
    }
    if (Number.isFinite(sprintSpeed) && sprintSpeed > 0) {
      this.sprintSpeed = sprintSpeed;
    }
  }

  public getMoveSpeeds(): { walkSpeed: number; sprintSpeed: number } {
    return { walkSpeed: this.walkSpeed, sprintSpeed: this.sprintSpeed };
  }

  public isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  public requestPointerLock(): void {
    if (this.disposed || useDevice.getState().touchControlsActive) return;
    if (document.pointerLockElement === this.domElement) return;
    if (typeof this.domElement.requestPointerLock !== 'function') return;
    try {
      const maybePromise = this.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {
          /* Ignore headless/user-gesture rejections cleanly */
        });
      }
    } catch {
      /* Ignore browsers that throw synchronously */
    }
  }

  public exitPointerLock(): void {
    if (document.pointerLockElement === this.domElement && typeof document.exitPointerLock === 'function') {
      document.exitPointerLock();
    }
  }

  public setSpawn(spawn: TourSpawn): void {
    this.pos = { x: spawn.x, y: spawn.y, z: spawn.z };
    this.yaw = normalizeYaw(spawn.yaw);
    this.pitch = clampPitch(spawn.pitch);
    const targetFov = spawn.fov ?? DEFAULT_FOV;
    if (Math.abs(this.camera.fov - targetFov) > 0.01) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }
    this.syncCamera();
  }

  public setPose(pose: {
    x: number;
    y: number;
    z: number;
    yaw?: number;
    pitch?: number;
    fov?: number;
  }): void {
    this.pos = { x: pose.x, y: pose.y, z: pose.z };
    if (typeof pose.yaw === 'number' && Number.isFinite(pose.yaw)) {
      this.yaw = normalizeYaw(pose.yaw);
    }
    if (typeof pose.pitch === 'number' && Number.isFinite(pose.pitch)) {
      this.pitch = clampPitch(pose.pitch);
    }
    if (typeof pose.fov === 'number' && pose.fov >= 30 && pose.fov <= 110) {
      this.camera.fov = pose.fov;
      this.camera.updateProjectionMatrix();
    }
    this.syncCamera();
  }

  public setLook(yaw: number, pitch: number): void {
    this.yaw = normalizeYaw(yaw);
    this.pitch = clampPitch(pitch);
    this.syncCamera();
  }

  public setVirtualKeys(keys: Partial<MovementKeyState>): void {
    if (keys.forward !== undefined) this.virtualKeys.forward = keys.forward;
    if (keys.backward !== undefined) this.virtualKeys.backward = keys.backward;
    if (keys.left !== undefined) this.virtualKeys.left = keys.left;
    if (keys.right !== undefined) this.virtualKeys.right = keys.right;
    if (keys.sprint !== undefined) this.virtualKeys.sprint = keys.sprint;
  }

  public getPosition(): Vec3Pos {
    return { x: this.pos.x, y: this.pos.y, z: this.pos.z };
  }

  public getYaw(): number {
    return this.yaw;
  }

  public getPitch(): number {
    return this.pitch;
  }

  public isSprinting(): boolean {
    const moving =
      this.physicalKeys.forward ||
      this.physicalKeys.backward ||
      this.physicalKeys.left ||
      this.physicalKeys.right ||
      this.virtualKeys.forward ||
      this.virtualKeys.backward ||
      this.virtualKeys.left ||
      this.virtualKeys.right ||
      Math.abs(virtualInput.moveX) > 0.05 ||
      Math.abs(virtualInput.moveY) > 0.05;
    if (!moving) return false;
    return Boolean(
      (this.inputEnabled && (this.physicalKeys.sprint || virtualInput.sprint)) || this.virtualKeys.sprint,
    );
  }

  /**
   * Advances movement for one frame using active physical or virtual keys.
   * Returns `true` if player position changed.
   */
  public update(rawDtSeconds: number): boolean {
    const dt = Math.max(0, Math.min(MAX_DT_SECONDS, rawDtSeconds));
    if (dt <= 0) return false;

    const lookDelta = consumeVirtualLookDelta();
    let lookChanged = false;
    if (this.inputEnabled && (lookDelta.dx !== 0 || lookDelta.dy !== 0)) {
      this.yaw = normalizeYaw(this.yaw - lookDelta.dx);
      this.pitch = clampPitch(this.pitch - lookDelta.dy);
      this.syncCamera();
      lookChanged = true;
    }

    const fwd = (this.inputEnabled && this.physicalKeys.forward) || this.virtualKeys.forward ? 1 : 0;
    const bwd = (this.inputEnabled && this.physicalKeys.backward) || this.virtualKeys.backward ? 1 : 0;
    const right = (this.inputEnabled && this.physicalKeys.right) || this.virtualKeys.right ? 1 : 0;
    const left = (this.inputEnabled && this.physicalKeys.left) || this.virtualKeys.left ? 1 : 0;

    let moveForward = fwd - bwd;
    let moveRight = right - left;
    if (this.inputEnabled && moveForward === 0 && moveRight === 0) {
      moveForward = -virtualInput.moveY;
      moveRight = virtualInput.moveX;
    }
    const sprint =
      (this.inputEnabled && (this.physicalKeys.sprint || virtualInput.sprint)) || this.virtualKeys.sprint;

    if (moveForward === 0 && moveRight === 0) {
      return lookChanged;
    }

    return this.applyDirectionalMove(moveForward, moveRight, sprint, dt) || lookChanged;
  }

  /**
   * Programmatic movement step used by `window.__TOUR_DEBUG__.stepMove`.
   */
  public stepMove(forward: number, right: number, sprint: boolean, dt: number): boolean {
    const safeDt = Math.max(0.001, Math.min(MAX_DT_SECONDS, dt));
    return this.applyDirectionalMove(forward, right, sprint, safeDt);
  }

  private applyDirectionalMove(
    forwardInput: number,
    rightInput: number,
    sprint: boolean,
    dt: number,
  ): boolean {
    const mag = Math.hypot(forwardInput, rightInput);
    if (mag < 1e-6) return false;

    const normFwd = forwardInput / Math.max(1, mag);
    const normRight = rightInput / Math.max(1, mag);
    const speed = sprint ? this.sprintSpeed : this.walkSpeed;
    const stepDist = speed * dt;

    // Camera horizontal basis in right-handed Y-up:
    // forward = (-sin(yaw), 0, -cos(yaw)), right = (cos(yaw), 0, -sin(yaw))
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const dx = (-sinY * normFwd + cosY * normRight) * stepDist;
    const dz = (-cosY * normFwd - sinY * normRight) * stepDist;

    const prev = this.pos;
    const next = this.collision.resolveMove(prev, dx, dz);
    this.pos = next;
    this.syncCamera();

    return (
      Math.abs(next.x - prev.x) > 1e-6 || Math.abs(next.y - prev.y) > 1e-6 || Math.abs(next.z - prev.z) > 1e-6
    );
  }

  private syncCamera(): void {
    this.camera.position.set(this.pos.x, this.pos.y + this.collision.eyeHeight, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  private clearPhysicalKeys(): void {
    this.physicalKeys.forward = false;
    this.physicalKeys.backward = false;
    this.physicalKeys.left = false;
    this.physicalKeys.right = false;
    this.physicalKeys.sprint = false;
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    const tag = target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;

    if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      this.callbacks.onToggleMenu?.();
      return;
    }

    if (!this.inputEnabled) return;

    if (e.code === 'KeyE' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      this.callbacks.onInteract?.();
      return;
    }

    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.physicalKeys.forward = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.physicalKeys.backward = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.physicalKeys.left = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.physicalKeys.right = true;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.physicalKeys.sprint = true;
        break;
      default:
        break;
    }
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.physicalKeys.forward = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.physicalKeys.backward = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.physicalKeys.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.physicalKeys.right = false;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.physicalKeys.sprint = false;
        break;
      default:
        break;
    }
  };

  private readonly handleBlur = (): void => {
    this.clearPhysicalKeys();
  };

  private readonly handleMouseMove = (e: MouseEvent): void => {
    if (!this.pointerLocked || !this.inputEnabled) return;
    const mx = e.movementX || 0;
    const my = e.movementY || 0;
    // Drop synthetic Chromium spike on pointer-lock acquisition
    if (Math.abs(mx) > MAX_MOUSE_DELTA_PX || Math.abs(my) > MAX_MOUSE_DELTA_PX) return;

    this.yaw = normalizeYaw(this.yaw - mx * MOUSE_SENSITIVITY);
    this.pitch = clampPitch(this.pitch - my * MOUSE_SENSITIVITY);
    this.syncCamera();
  };

  private readonly handlePointerLockChange = (): void => {
    const locked = document.pointerLockElement === this.domElement;
    if (locked !== this.pointerLocked) {
      this.pointerLocked = locked;
      if (!locked) {
        this.clearPhysicalKeys();
      }
      this.callbacks.onPointerLockChange?.(locked);
    }
  };

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.exitPointerLock();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('mousemove', this.handleMouseMove);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
  }
}
