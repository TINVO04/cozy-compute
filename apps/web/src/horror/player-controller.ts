import type * as THREE from 'three';
import {
  HORROR_CONFIG,
  HORROR_FLOORS,
  HORROR_FLOOR_ELEVATION,
  HORROR_QUICK_CHATS,
  getHorrorHideSpot,
  horrorWalkable,
  type HorrorDoorState,
  type HorrorFloor,
  type HorrorQuickChatKind,
} from '@cozy/game-data';
import type { CollisionWorld, Vec3Pos } from '../tour/CollisionWorld';
import { useDevice } from '../lib/device';
import { consumeVirtualLookDelta, virtualInput } from '../lib/virtual-input';

const MAX_PITCH = (80 * Math.PI) / 180;
const MAX_MOUSE_DELTA = 250;

export interface HorrorControllerCallbacks {
  onPointerLockChange: (locked: boolean) => void;
  onPauseToggle: () => void;
  onInteract: () => void;
  onBoltDoor: () => void;
  onFlashlightToggle: () => void;
  onBatteryReload: () => void;
  onNotebookToggle: () => void;
  onQuickChat: (kind: HorrorQuickChatKind) => void;
  onSpectateCycle: (dir: 1 | -1) => void;
}

export interface HorrorMoveSample {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  floor: HorrorFloor;
  crouching: boolean;
  sprinting: boolean;
  moving: boolean;
}

function clampPitch(p: number): number {
  return Math.max(-MAX_PITCH, Math.min(MAX_PITCH, p));
}

function normalizeYaw(y: number): number {
  let out = y;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

/**
 * First-person horror movement & camera controller (Section 7):
 * - PointerLock mouse look with configurable sensitivity
 * - WASD / Arrows, Shift sprint (respects server exhaustion), C/Ctrl crouch (smooth eye height + head-bob)
 * - Uses real building staircase ramps via `CollisionWorld` while enforcing locked horror doors & low rooftop pipe!
 * - Smooth hiding view inside lockers, under desks, and WC stalls
 */
export class HorrorPlayerController {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;
  private readonly collision: CollisionWorld;
  private readonly callbacks: HorrorControllerCallbacks;

  private pos: Vec3Pos = { x: 2.5, y: 0, z: 13.9 };
  private floor: HorrorFloor = 1;
  private yaw = 0;
  private pitch = 0;
  private eyeHeight: number = HORROR_CONFIG.player.eyeHeightStanding;
  private bobPhase = 0;

  private crouching = false;
  private downed = false;
  private spectating = false;
  private hidingSpotId: string | null = null;
  private pointerLocked = false;
  private inputEnabled = false;
  private mouseSensitivity = 0.0022;
  private reducedMotion = false;
  private canSprint = true;

  private keys = {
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
    callbacks: HorrorControllerCallbacks,
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.collision = collision;
    this.callbacks = callbacks;
    this.camera.rotation.order = 'YXZ';

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  public setInputEnabled(enabled: boolean): void {
    this.inputEnabled = enabled;
    if (!enabled) this.clearKeys();
  }

  public setMouseSensitivity(mult: number): void {
    this.mouseSensitivity = 0.0022 * Math.max(0.3, Math.min(2.5, mult));
  }

  public setReducedMotion(v: boolean): void {
    this.reducedMotion = v;
  }

  public setCanSprint(v: boolean): void {
    this.canSprint = v;
  }

  public setDowned(v: boolean): void {
    this.downed = v;
    if (v) this.crouching = true;
  }

  public setSpectating(v: boolean): void {
    this.spectating = v;
    if (v) this.clearKeys();
  }

  public isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  public requestPointerLock(): void {
    if (
      this.disposed ||
      useDevice.getState().touchControlsActive ||
      document.pointerLockElement === this.domElement
    ) {
      return;
    }
    try {
      const p = this.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
      p?.catch?.(() => undefined);
    } catch {
      /* ignore headless rejection */
    }
  }

  public exitPointerLock(): void {
    if (document.pointerLockElement === this.domElement) {
      document.exitPointerLock?.();
    }
  }

  public setPose(floor: HorrorFloor, x: number, y: number, z: number, yaw?: number, pitch?: number): void {
    this.floor = floor;
    this.pos = { x, y, z };
    if (typeof yaw === 'number' && Number.isFinite(yaw)) this.yaw = normalizeYaw(yaw);
    if (typeof pitch === 'number' && Number.isFinite(pitch)) this.pitch = clampPitch(pitch);
    this.syncCamera(0, 0);
  }

  public setHidingSpot(spotId: string | null): void {
    if (this.hidingSpotId === spotId) return;
    this.hidingSpotId = spotId;
    if (spotId) {
      const spot = getHorrorHideSpot(spotId);
      if (spot) {
        this.floor = spot.floor;
        this.pos = { x: spot.hideX, y: HORROR_FLOOR_ELEVATION[spot.floor], z: spot.hideZ };
        this.yaw = spot.peekYaw;
        this.pitch = 0;
        this.eyeHeight = spot.hideEyeY;
        this.crouching = spot.kind === 'under_desk';
        this.syncCamera(0, 0);
      }
    }
  }

  public toggleCrouch(): void {
    if (this.downed || this.spectating || this.hidingSpotId) return;
    this.crouching = !this.crouching;
  }

  public isCrouching(): boolean {
    return this.crouching;
  }

  public getSample(): HorrorMoveSample {
    const moving =
      !this.hidingSpotId &&
      (this.keys.forward ||
        this.keys.backward ||
        this.keys.left ||
        this.keys.right ||
        virtualInput.moveX !== 0 ||
        virtualInput.moveY !== 0);
    const sprinting =
      moving && (this.keys.sprint || virtualInput.sprint) && !this.crouching && this.canSprint;
    return {
      x: this.pos.x,
      y: this.pos.y,
      z: this.pos.z,
      yaw: this.yaw,
      pitch: this.pitch,
      floor: this.floor,
      crouching: this.crouching,
      sprinting,
      moving,
    };
  }

  public update(
    dtSec: number,
    doors: readonly HorrorDoorState[],
    shakeAmount: number,
    hallwayFovBoost: number,
  ): HorrorMoveSample {
    const dt = Math.min(0.1, Math.max(0, dtSec));

    const lookDelta = consumeVirtualLookDelta();
    if (this.inputEnabled && (lookDelta.dx !== 0 || lookDelta.dy !== 0)) {
      this.yaw = normalizeYaw(this.yaw - lookDelta.dx);
      this.pitch = clampPitch(this.pitch - lookDelta.dy);
    }

    if (this.hidingSpotId) {
      const spot = getHorrorHideSpot(this.hidingSpotId);
      if (spot) {
        // Restrict peeking angle inside locker slats
        const diff = normalizeYaw(this.yaw - spot.peekYaw);
        const maxPeek = spot.kind === 'locker' ? 0.58 : 1.05;
        this.yaw = normalizeYaw(spot.peekYaw + Math.max(-maxPeek, Math.min(maxPeek, diff)));
        this.eyeHeight += (spot.hideEyeY - this.eyeHeight) * Math.min(1, dt * 12);
      }
      this.syncCamera(shakeAmount, hallwayFovBoost);
      return this.getSample();
    }

    if (this.spectating) {
      return this.getSample();
    }

    const kbFwd = this.inputEnabled ? (this.keys.forward ? 1 : 0) - (this.keys.backward ? 1 : 0) : 0;
    const kbRgt = this.inputEnabled ? (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0) : 0;
    const fwd = this.inputEnabled ? (kbFwd !== 0 ? kbFwd : -virtualInput.moveY) : 0;
    const rgt = this.inputEnabled ? (kbRgt !== 0 ? kbRgt : virtualInput.moveX) : 0;
    const moving = fwd !== 0 || rgt !== 0;
    const sprinting =
      !this.downed &&
      moving &&
      (this.keys.sprint || virtualInput.sprint) &&
      !this.crouching &&
      this.canSprint;

    // Smooth crouch / downed crawl eye-height transition
    const targetEye = this.downed
      ? 0.56
      : this.crouching
        ? HORROR_CONFIG.player.eyeHeightCrouching
        : HORROR_CONFIG.player.eyeHeightStanding;
    this.eyeHeight += (targetEye - this.eyeHeight) * Math.min(1, dt * 12);

    if (moving) {
      const mag = Math.hypot(fwd, rgt);
      const nf = fwd / mag;
      const nr = rgt / mag;
      const speed = this.downed
        ? HORROR_CONFIG.coop.downedCrawlSpeed
        : this.crouching
          ? HORROR_CONFIG.player.crouchSpeed
          : sprinting
            ? HORROR_CONFIG.player.sprintSpeed
            : HORROR_CONFIG.player.walkSpeed;

      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);
      const dx = (-sinY * nf + cosY * nr) * speed * dt;
      const dz = (-cosY * nf - sinY * nr) * speed * dt;

      // Resolve via real building CollisionWorld (handles exact U-shaped staircases & walls!)
      const next = this.collision.resolveMove(this.pos, dx, dz);

      // Infer floor from Y elevation (0.0 -> F1, 3.4 -> F2, 6.8 -> F3, 10.2 -> F4)
      let nextFloor: HorrorFloor = this.floor;
      let bestFloorDiff = Infinity;
      for (const f of [1, 2, 3, 4] as const) {
        const diff = Math.abs(next.y - HORROR_FLOOR_ELEVATION[f]) - (f === this.floor ? 0.25 : 0);
        if (diff < bestFloorDiff) {
          bestFloorDiff = diff;
          nextFloor = f;
        }
      }

      // Enforce horror gameplay gates: closed doors, locked stair gates, main entrance lock, and rooftop crouch-pipe!
      const closedIds = new Set(doors.filter((d) => !d.open).map((d) => d.id));
      const blockedByDoor = this.isBlockedByClosedDoor(nextFloor, next.x, next.y, next.z, closedIds);
      const blockedByPipe =
        nextFloor === 4 &&
        !this.crouching &&
        !horrorWalkable(4, next.x, next.z, { crouching: false, closedDoorIds: closedIds });
      const blockedByMainDoor = nextFloor === 1 && next.z > 14.52;

      if (!blockedByDoor && !blockedByPipe && !blockedByMainDoor) {
        this.pos = next;
        this.floor = nextFloor;
      } else {
        // Allow sliding along X or Z independently if blocked by a closed door or pipe
        const tryX = this.collision.resolveMove(this.pos, dx, 0);
        const tryZ = this.collision.resolveMove(this.pos, 0, dz);
        if (
          !this.isBlockedByClosedDoor(this.floor, tryX.x, tryX.y, tryX.z, closedIds) &&
          !(
            this.floor === 4 &&
            !this.crouching &&
            !horrorWalkable(4, tryX.x, tryX.z, { crouching: false })
          ) &&
          !(this.floor === 1 && tryX.z > 14.52)
        ) {
          this.pos = tryX;
        } else if (
          !this.isBlockedByClosedDoor(this.floor, tryZ.x, tryZ.y, tryZ.z, closedIds) &&
          !(
            this.floor === 4 &&
            !this.crouching &&
            !horrorWalkable(4, tryZ.x, tryZ.z, { crouching: false })
          ) &&
          !(this.floor === 1 && tryZ.z > 14.52)
        ) {
          this.pos = tryZ;
        }
      }

      if (!this.reducedMotion) {
        this.bobPhase += dt * (sprinting ? 12.5 : this.crouching ? 5.2 : 7.8);
      }
    }

    this.syncCamera(shakeAmount, hallwayFovBoost);
    return this.getSample();
  }

  private isBlockedByClosedDoor(
    floor: HorrorFloor,
    x: number,
    y: number,
    z: number,
    closedIds: ReadonlySet<string>,
  ): boolean {
    const layout = HORROR_FLOORS[floor];
    const r = HORROR_CONFIG.player.radius;
    for (const door of layout.doors) {
      if (!closedIds.has(door.id)) continue;
      if (Math.abs(y - HORROR_FLOOR_ELEVATION[floor]) > 1.2) continue;
      const cx = Math.max(door.minX, Math.min(x, door.maxX));
      const cz = Math.max(door.minZ, Math.min(z, door.maxZ));
      if (Math.hypot(x - cx, z - cz) < r) return true;
    }
    return false;
  }

  private syncCamera(shakeAmount: number, hallwayFovBoost: number): void {
    const bobY = this.reducedMotion || this.hidingSpotId ? 0 : Math.sin(this.bobPhase) * 0.032;
    const shakeX = this.reducedMotion ? 0 : (Math.random() - 0.5) * shakeAmount * 0.06;
    const shakeY = this.reducedMotion ? 0 : (Math.random() - 0.5) * shakeAmount * 0.05;
    this.camera.position.set(this.pos.x + shakeX, this.pos.y + this.eyeHeight + bobY + shakeY, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');

    const targetFov = 68 + hallwayFovBoost;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov += (targetFov - this.camera.fov) * 0.12;
      this.camera.updateProjectionMatrix();
    }
  }

  private clearKeys(): void {
    this.keys.forward = false;
    this.keys.backward = false;
    this.keys.left = false;
    this.keys.right = false;
    this.keys.sprint = false;
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.code === 'Escape' && !e.repeat) {
      e.preventDefault();
      this.callbacks.onPauseToggle();
      return;
    }
    if ((e.code === 'Tab' || e.code === 'KeyP') && !e.repeat) {
      e.preventDefault();
      this.callbacks.onNotebookToggle();
      return;
    }

    if (this.spectating) {
      if ((e.code === 'ArrowRight' || e.code === 'KeyD') && !e.repeat) {
        this.callbacks.onSpectateCycle(1);
      } else if ((e.code === 'ArrowLeft' || e.code === 'KeyA') && !e.repeat) {
        this.callbacks.onSpectateCycle(-1);
      }
      return;
    }

    if (!this.inputEnabled) return;

    // Quick Radio Callouts [1]-[4]
    if (!e.repeat && (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4')) {
      const qc = HORROR_QUICK_CHATS.find((q) => q.key === e.key);
      if (qc) {
        this.callbacks.onQuickChat(qc.kind);
        return;
      }
    }

    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.keys.forward = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.keys.backward = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.keys.left = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.keys.right = true;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.keys.sprint = true;
        if (this.crouching) this.crouching = false;
        break;
      case 'KeyC':
      case 'ControlLeft':
      case 'ControlRight':
        if (!e.repeat && !this.keys.sprint) {
          this.crouching = !this.crouching;
        }
        break;
      case 'KeyF':
        if (!e.repeat) this.callbacks.onFlashlightToggle();
        break;
      case 'KeyR':
        if (!e.repeat) this.callbacks.onBatteryReload();
        break;
      case 'KeyE':
        if (!e.repeat) this.callbacks.onInteract();
        break;
      case 'KeyQ':
        if (!e.repeat) this.callbacks.onBoltDoor();
        break;
      default:
        break;
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.keys.forward = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.keys.backward = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.keys.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.keys.right = false;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.keys.sprint = false;
        break;
      default:
        break;
    }
  };

  private readonly onBlur = (): void => {
    this.clearKeys();
  };

  private readonly onMouseMove = (e: MouseEvent): void => {
    if (!this.pointerLocked || !this.inputEnabled) return;
    const mx = e.movementX || 0;
    const my = e.movementY || 0;
    if (Math.abs(mx) > MAX_MOUSE_DELTA || Math.abs(my) > MAX_MOUSE_DELTA) return;
    this.yaw = normalizeYaw(this.yaw - mx * this.mouseSensitivity);
    this.pitch = clampPitch(this.pitch - my * this.mouseSensitivity);
    this.syncCamera(0, 0);
  };

  private readonly onPointerLockChange = (): void => {
    const locked = document.pointerLockElement === this.domElement;
    if (locked !== this.pointerLocked) {
      this.pointerLocked = locked;
      if (!locked) this.clearKeys();
      this.callbacks.onPointerLockChange(locked);
    }
  };

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.exitPointerLock();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
  }
}
