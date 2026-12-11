import * as THREE from 'three';
import {
  DNTU_ENTITY_PATROLS,
  type DntuActId,
  type DntuDifficulty,
  type DntuEntityKind,
  type DntuEntityPatrolZone,
  type DntuFloorId,
} from '@cozy/game-data';
import type { DntuCharacterDirector, SpawnedEntity } from './DntuCharacterDirector';
import type { DntuHorrorAudio } from './DntuHorrorAudio';
import type { CollisionWorld } from '../tour/CollisionWorld';

interface EntityBrainState {
  patrol: DntuEntityPatrolZone;
  waypointIdx: number;
  mode: 'patrol' | 'chase' | 'frozen' | 'vanished';
  alertTimer: number;
  sfxCooldown: number;
  vanishUntilMs: number;
  stuckTimer: number;
}

export interface DntuAiFrameResult {
  tension: number;
  closestThreatDist: number;
  activeKinds: DntuEntityKind[];
  caughtBy: DntuEntityKind | null;
  vrFrozen: boolean;
  uvRevealed: boolean;
  statusBannerVi: string | null;
}

const TMP_DIR = new THREE.Vector3();
const TMP_TO_ENT = new THREE.Vector3();

/**
 * Drives all 4 distinct Horror Entity AI brains per active floor:
 * 1. `entity_ngoc_vy` (Stalk-and-Guide): Haunts story landmarks, guides player, dissolves peacefully if approached.
 * 2. `entity_red_proctor` (Sound/Light Patrol Hunter): Detects sprinting & bright white beam, defeated by hiding spots.
 * 3. `entity_vr_hollow` (Weeping-Angel Flashlight-Freeze): Freezes solid when illuminated by player's flashlight cone.
 * 4. `entity_faceless_guest` (Mirror/UV Revealer): Nearly invisible shimmer under white light; UV Mode [U] reveals & slows it.
 */
export class DntuAiDirector {
  private readonly chars: DntuCharacterDirector;
  private readonly audio: DntuHorrorAudio;
  private readonly brains = new Map<DntuEntityKind, EntityBrainState>();
  private floorId: DntuFloorId | null = null;
  private act: DntuActId = 1;
  private catchGraceSec = 0;
  private collision: CollisionWorld | null = null;
  private entranceSafePos: { x: number; y: number; z: number } | null = null;

  constructor(chars: DntuCharacterDirector, audio: DntuHorrorAudio) {
    this.chars = chars;
    this.audio = audio;
  }

  public setCollisionWorld(cw: CollisionWorld | null): void {
    this.collision = cw;
  }

  public setEntranceSafeZone(pos: { x: number; y: number; z: number } | null): void {
    this.entranceSafePos = pos ? { x: pos.x, y: pos.y, z: pos.z } : null;
  }

  public grantGrace(ms: number): void {
    this.catchGraceSec = Math.max(this.catchGraceSec, ms / 1000);
  }

  public clearFloor(): void {
    this.brains.clear();
    this.floorId = null;
  }

  public async syncFloor(floorId: DntuFloorId, act: DntuActId): Promise<void> {
    if (this.floorId === floorId && this.act === act && this.brains.size > 0) return;
    this.floorId = floorId;
    this.act = act;

    // Remove entities no longer active on this floor/act
    const matching = DNTU_ENTITY_PATROLS.filter(
      (p) => p.floorId === floorId && act >= p.minAct && act <= p.maxAct,
    );
    const keep = new Set(matching.map((m) => m.entityKind));
    for (const existingKind of Array.from(this.brains.keys())) {
      if (!keep.has(existingKind)) {
        this.brains.delete(existingKind);
        this.chars.removeEntity(existingKind);
      }
    }

    await Promise.all(
      matching.map(async (patrol) => {
        if (this.brains.has(patrol.entityKind)) return;
        const wp0 = patrol.waypoints[0]!;
        const spawned = await this.chars.ensureEntity(patrol.entityKind, patrol.name, wp0.x, wp0.y, wp0.z);
        if (!spawned) return;
        this.brains.set(patrol.entityKind, {
          patrol,
          waypointIdx: patrol.waypoints.length > 1 ? 1 : 0,
          mode: 'patrol',
          alertTimer: 0,
          sfxCooldown: 2.5,
          vanishUntilMs: 0,
          stuckTimer: 0,
        });
      }),
    );
  }

  public update(params: {
    dtSec: number;
    nowMs: number;
    playerPos: THREE.Vector3;
    cameraDir: THREE.Vector3;
    flashlightOn: boolean;
    uvMode: boolean;
    sprinting: boolean;
    crouching: boolean;
    hiding: boolean;
    difficulty: DntuDifficulty;
    paused: boolean;
  }): DntuAiFrameResult {
    const {
      dtSec,
      nowMs,
      playerPos,
      cameraDir,
      flashlightOn,
      uvMode,
      sprinting,
      crouching,
      hiding,
      difficulty,
      paused,
    } = params;

    let closestThreatDist = 999;
    let tension = 0;
    let caughtBy: DntuEntityKind | null = null;
    let vrFrozen = false;
    let uvRevealed = false;
    let statusBannerVi: string | null = null;
    const activeKinds: DntuEntityKind[] = [];

    if (paused) {
      return {
        tension: 0,
        closestThreatDist,
        activeKinds: Array.from(this.brains.keys()),
        caughtBy: null,
        vrFrozen: false,
        uvRevealed: false,
        statusBannerVi: null,
      };
    }

    this.catchGraceSec = Math.max(0, this.catchGraceSec - dtSec);
    const inEntranceSafeZone =
      this.entranceSafePos !== null &&
      Math.hypot(playerPos.x - this.entranceSafePos.x, playerPos.z - this.entranceSafePos.z) < 2.8 &&
      Math.abs(playerPos.y - this.entranceSafePos.y) < 1.0;
    const graceProtected = this.catchGraceSec > 0 || inEntranceSafeZone;
    const diffSpeedMult = difficulty === 'nightmare' ? 1.18 : 1.0;

    for (const [kind, brain] of this.brains.entries()) {
      const ent = this.chars.getEntities().get(kind);
      if (!ent) continue;
      activeKinds.push(kind);

      const pos = ent.root.position;
      const dx = playerPos.x - pos.x;
      const dy = playerPos.y - pos.y;
      const dz = playerPos.z - pos.z;
      const horizDist = Math.hypot(dx, dz);
      // Strict story separation (< 1.15m) so ground-floor patrols NEVER grab players climbing 3D stairs!
      const sameStory = Math.abs(dy) < 1.15;
      brain.sfxCooldown = Math.max(0, brain.sfxCooldown - dtSec);

      // 1. Lê Ngọc Vy — Ethereal Stalk-and-Guide (never cheap-kills!)
      if (kind === 'entity_ngoc_vy') {
        if (nowMs < brain.vanishUntilMs) {
          ent.root.visible = false;
          continue;
        }
        ent.root.visible = true;
        // Face player gently
        ent.root.rotation.y = Math.atan2(dx, dz);
        this.chars.animateEntity(ent, dtSec, { moving: false, chasing: false, frozen: false, opacity: 0.82 });
        if (sameStory && horizDist < 14) {
          tension = Math.max(tension, Math.min(0.42, (1 - horizDist / 14) * 0.45));
          if (brain.sfxCooldown <= 0 && horizDist < 10) {
            this.audio.playSound('ghost_sob', { channel: 'monster', volume: 0.42 });
            brain.sfxCooldown = 14;
          }
        }
        if (sameStory && horizDist < 2.2) {
          this.audio.playSound('ghost_peace', { channel: 'monster', volume: 0.55 });
          brain.vanishUntilMs = nowMs + 16_000;
          ent.root.visible = false;
        }
        continue;
      }

      // Check if player's flashlight beam is directly hitting this entity
      TMP_TO_ENT.set(pos.x - playerPos.x, pos.y + 1.3 - (playerPos.y + 1.55), pos.z - playerPos.z);
      const dist3d = TMP_TO_ENT.length();
      if (dist3d > 0.01) TMP_TO_ENT.divideScalar(dist3d);
      const beamDot = TMP_TO_ENT.dot(cameraDir);
      const inBeam = flashlightOn && sameStory && dist3d < 15.5 && beamDot > 0.85;

      // 2. Thực Thể Rối Kính VR — Weeping-Angel Flashlight-Freeze!
      if (kind === 'entity_vr_hollow') {
        if (inBeam) {
          brain.mode = 'frozen';
          vrFrozen = true;
          statusBannerVi = 'RỐI KÍNH VR ĐANG BỊ KHÓA BỞI ÁNH ĐÈN PIN — LÙI LẠI!';
          this.chars.animateEntity(ent, dtSec, { moving: false, chasing: false, frozen: true });
          closestThreatDist = Math.min(closestThreatDist, horizDist);
          tension = Math.max(tension, Math.min(0.85, 1 - horizDist / 14));
          continue;
        }
        if (sameStory && !hiding && !graceProtected && horizDist < brain.patrol.detectRadius) {
          brain.mode = 'chase';
          if (brain.sfxCooldown <= 0) {
            this.audio.playSound('breath_eerie', { channel: 'monster', volume: 0.55 });
            brain.sfxCooldown = 6.5;
          }
        } else {
          brain.mode = 'patrol';
        }
        this.moveEntity(ent, brain, playerPos, dtSec, diffSpeedMult);
        this.chars.animateEntity(ent, dtSec, {
          moving: true,
          chasing: brain.mode === 'chase',
          frozen: false,
        });
      }

      // 3. Bóng Tiệc Không Mặt — UV / Mirror Revealer!
      else if (kind === 'entity_faceless_guest') {
        const revealed = uvMode && inBeam;
        if (revealed) {
          uvRevealed = true;
          statusBannerVi = 'ĐÈN UV ĐÃ LỘ NGUYÊN HÌNH BÓNG TIỆC KHÔNG MẶT — LÁCH QUA NGAY!';
        }
        const effectiveDetect = hiding ? 0 : brain.patrol.detectRadius * (crouching ? 0.62 : 1.0);
        if (sameStory && !hiding && !graceProtected && horizDist < effectiveDetect) {
          brain.mode = 'chase';
        } else {
          brain.mode = 'patrol';
        }
        // Slowed by 55% when revealed by UV beam so player can slip around safely!
        const uvSlow = revealed ? 0.45 : 1.0;
        this.moveEntity(ent, brain, playerPos, dtSec, diffSpeedMult * uvSlow);
        this.chars.animateEntity(ent, dtSec, {
          moving: true,
          chasing: brain.mode === 'chase',
          frozen: false,
          opacity: revealed ? 0.96 : 0.16,
        });
      }

      // 4. Giám Thị Điểm Danh Đỏ — Sound & Light Patrol Hunter!
      else if (kind === 'entity_red_proctor') {
        const noiseMult = hiding ? 0 : sprinting ? 1.42 : crouching ? 0.52 : 1.0;
        const lightMult = flashlightOn && !uvMode && !hiding ? 1.22 : 1.0;
        const detect = brain.patrol.detectRadius * Math.max(noiseMult, lightMult);
        if (sameStory && !hiding && !graceProtected && horizDist < detect) {
          if (brain.mode !== 'chase') {
            this.audio.playSound('monster_spot', { channel: 'monster', volume: 0.85 });
            this.audio.playSound('dntu_ruler_tap', { channel: 'monster', volume: 0.9 });
          }
          brain.mode = 'chase';
          brain.alertTimer = 4.5;
          statusBannerVi = 'GIÁM THỊ ĐIỂM DANH ĐỎ ĐANG TRUY ĐUỔI — TÌM CHỖ ẨN NẤP [E]!';
        } else if (brain.alertTimer > 0 && !hiding && !graceProtected) {
          brain.alertTimer -= dtSec;
        } else {
          brain.mode = 'patrol';
          brain.alertTimer = 0;
        }
        if (brain.sfxCooldown <= 0 && sameStory && horizDist < 18) {
          this.audio.playSound('dntu_ruler_tap', { channel: 'monster', volume: 0.55 });
          brain.sfxCooldown = brain.mode === 'chase' ? 2.8 : 6.2;
        }
        this.moveEntity(ent, brain, playerPos, dtSec, diffSpeedMult);
        this.chars.animateEntity(ent, dtSec, {
          moving: true,
          chasing: brain.mode === 'chase',
          frozen: false,
        });
      }

      if (sameStory) {
        closestThreatDist = Math.min(closestThreatDist, horizDist);
        const threatTension = Math.max(0, Math.min(1, 1 - (horizDist - 2.0) / 16.0));
        tension = Math.max(
          tension,
          brain.mode === 'chase' ? Math.max(0.55, threatTension) : threatTension * 0.72,
        );

        if (!hiding && !graceProtected && horizDist < 1.24) {
          caughtBy = kind;
          this.catchGraceSec = 6.5;
          this.audio.playSound('jumpscare_1', { channel: 'monster', volume: 0.9 });
          // Reset entity back to first patrol waypoint (far from entrance) so respawn is always fair!
          const wp0 = brain.patrol.waypoints[0]!;
          ent.root.position.set(wp0.x, wp0.y, wp0.z);
          brain.waypointIdx = brain.patrol.waypoints.length > 1 ? 1 : 0;
          brain.mode = 'patrol';
          brain.alertTimer = 0;
          brain.stuckTimer = 0;
        }
      }
    }

    return {
      tension,
      closestThreatDist,
      activeKinds,
      caughtBy,
      vrFrozen,
      uvRevealed,
      statusBannerVi,
    };
  }

  private moveEntity(
    ent: SpawnedEntity,
    brain: EntityBrainState,
    playerPos: THREE.Vector3,
    dtSec: number,
    speedMult: number,
  ): void {
    const pos = ent.root.position;
    let tx = pos.x;
    let ty = pos.y;
    let tz = pos.z;
    const speed = (brain.mode === 'chase' ? brain.patrol.speedChase : brain.patrol.speedWalk) * speedMult;

    if (brain.mode === 'chase') {
      tx = playerPos.x;
      ty = pos.y;
      tz = playerPos.z;
    } else {
      const wp = brain.patrol.waypoints[brain.waypointIdx] ?? brain.patrol.waypoints[0]!;
      tx = wp.x;
      ty = wp.y;
      tz = wp.z;
      const distWp = Math.hypot(tx - pos.x, tz - pos.z);
      if (distWp < 0.65 && brain.patrol.waypoints.length > 1) {
        brain.waypointIdx = (brain.waypointIdx + 1) % brain.patrol.waypoints.length;
      }
    }

    TMP_DIR.set(tx - pos.x, 0, tz - pos.z);
    const len = TMP_DIR.length();
    if (len > 0.05) {
      TMP_DIR.divideScalar(len);
      const step = Math.min(len, speed * dtSec);
      const prevX = pos.x;
      const prevZ = pos.z;

      if (this.collision) {
        let next = this.collision.resolveMove(
          { x: pos.x, y: pos.y, z: pos.z },
          TMP_DIR.x * step,
          TMP_DIR.z * step,
        );
        const moved = Math.hypot(next.x - prevX, next.z - prevZ);
        if (moved < step * 0.25) {
          // Wall/desk slide steering around obstacles & doorframes
          const slideA = this.collision.resolveMove(
            { x: pos.x, y: pos.y, z: pos.z },
            -TMP_DIR.z * step * 0.92,
            TMP_DIR.x * step * 0.92,
          );
          const slideB = this.collision.resolveMove(
            { x: pos.x, y: pos.y, z: pos.z },
            TMP_DIR.z * step * 0.92,
            -TMP_DIR.x * step * 0.92,
          );
          const distA = Math.hypot(tx - slideA.x, tz - slideA.z);
          const distB = Math.hypot(tx - slideB.x, tz - slideB.z);
          next = distA <= distB ? slideA : slideB;
        }
        pos.x = next.x;
        pos.z = next.z;
        pos.y += (next.y - pos.y) * Math.min(1, dtSec * 8);

        if (Math.hypot(pos.x - prevX, pos.z - prevZ) < step * 0.15) {
          brain.stuckTimer += dtSec;
          if (brain.mode === 'patrol' && brain.stuckTimer > 1.8 && brain.patrol.waypoints.length > 1) {
            brain.waypointIdx = (brain.waypointIdx + 1) % brain.patrol.waypoints.length;
            brain.stuckTimer = 0;
          }
        } else {
          brain.stuckTimer = 0;
        }
      } else {
        pos.x += TMP_DIR.x * step;
        pos.z += TMP_DIR.z * step;
        pos.y += (ty - pos.y) * Math.min(1, dtSec * 4);
      }

      const actualDx = pos.x - prevX;
      const actualDz = pos.z - prevZ;
      const yawDirX = Math.hypot(actualDx, actualDz) > 0.002 ? actualDx : TMP_DIR.x;
      const yawDirZ = Math.hypot(actualDx, actualDz) > 0.002 ? actualDz : TMP_DIR.z;
      const desiredYaw = Math.atan2(yawDirX, yawDirZ);
      let diff = desiredYaw - ent.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      ent.root.rotation.y += diff * Math.min(1, dtSec * 7.5);
    }
  }
}
