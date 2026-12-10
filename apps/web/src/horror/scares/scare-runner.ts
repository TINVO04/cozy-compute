import * as THREE from 'three';
import {
  HORROR_CONFIG,
  HORROR_FLOOR_ELEVATION,
  HORROR_MIRRORS,
  HORROR_PORTRAITS,
  createHorrorRng,
  horrorLineOfSight,
  stepOneShotGazeTrigger,
  type HorrorFloor,
  type HorrorMirrorDef,
  type HorrorScareEvent,
  type HorrorSnapshot,
} from '@cozy/game-data';
import type { HorrorAssetManager } from '../assets';
import type { HorrorAudioEngine } from '../audio';
import type { HorrorMonsterView } from '../monster-view';
import type { HorrorBuiltFloor } from '../world-builder';

export interface ScareFrameOutputs {
  blackoutFactor: number; // 0..1
  flashAmount: number; // 0..1
  shakeAmount: number; // 0..1
  hallwayFovBoost: number; // degrees
  scareInterference: number; // 0..1 flashlight interference
  bannerWhisper: string | null;
}

interface UnseenDartSpot {
  id: string;
  floor: HorrorFloor;
  x: number;
  z: number;
  fleeX: number;
  fleeZ: number;
}

interface SeatedHauntSpot {
  id: string;
  mode: 'DESK_FRUSTRATED' | 'WC_TYPING' | 'ROOM_TYPING';
  floor: HorrorFloor;
  x: number;
  z: number;
  yaw: number;
  showLaptop: boolean;
  whisperOnSpot: string;
}

/** 6 diverse Floor 1 spots where the ghost ONLY spawns while player is NOT looking that way -> bolts when seen! */
const F1_UNSEEN_DART_SPOTS: readonly UnseenDartSpot[] = [
  { id: 'f1_sied_doorway', floor: 1, x: 1.08, z: 7.42, fleeX: 3.25, fleeZ: 5.85 },
  { id: 'f1_meeting_far', floor: 1, x: 2.48, z: 7.55, fleeX: 0.92, fleeZ: 6.35 },
  { id: 'f1_lounge_east', floor: 1, x: 4.35, z: 9.85, fleeX: 3.85, fleeZ: 7.15 },
  { id: 'f1_reception_sofa', floor: 1, x: 1.05, z: 13.05, fleeX: 0.85, fleeZ: 10.65 },
  { id: 'f1_pantry_fridge', floor: 1, x: 1.35, z: 3.35, fleeX: 0.95, fleeZ: 5.15 },
  { id: 'f1_pantry_back', floor: 1, x: 3.65, z: 1.35, fleeX: 1.45, fleeZ: 0.85 },
];

/** Desk head-clutching ("vò đầu bứt tai") & WC laptop-typing haunts on Floors 1 & 2! */
const SEATED_HAUNT_SPOTS: readonly SeatedHauntSpot[] = [
  {
    id: 'f1_desk_meeting',
    mode: 'DESK_FRUSTRATED',
    floor: 1,
    x: 1.56,
    z: 8.45,
    yaw: -Math.PI / 2,
    showLaptop: false,
    whisperOnSpot: 'Có ai đó ngồi bên bàn máy tính vò đầu bứt tai... rồi đột ngột quay lại CƯỜI với bạn!',
  },
  {
    id: 'f1_desk_east',
    mode: 'DESK_FRUSTRATED',
    floor: 1,
    x: 3.85,
    z: 10.45,
    yaw: 0,
    showLaptop: false,
    whisperOnSpot: 'Nó vừa ngồi vò đầu bứt tai trước màn hình... rồi ngoái cổ CƯỜI và biến mất!',
  },
  {
    id: 'f1_wc1_typing',
    mode: 'WC_TYPING',
    floor: 1,
    x: 4.32,
    z: 4.98,
    yaw: Math.PI / 2,
    showLaptop: true,
    whisperOnSpot: 'Có bóng người ngồi trong nhà vệ sinh bấm máy tính... rồi quay cổ nhìn bạn CƯỜI!',
  },
  {
    id: 'f2_wc2_typing',
    mode: 'WC_TYPING',
    floor: 2,
    x: 3.38,
    z: 8.35,
    yaw: Math.PI / 2,
    showLaptop: true,
    whisperOnSpot:
      'Trong nhà vệ sinh Tầng 2 có người đang ngồi bấm máy tính... nó vừa quay lại CƯỜI rồi biến mất!',
  },
];

/**
 * Executes all 22 psychological horror scares (Section 10):
 * - Seeded client-side atmospheric & uncanny office scares (flicker, reverse clock,
 *   swivel chair turning behind your back, portrait face swap, live mirror ghost,
 *   frosted-glass shadow, player-name monitor hijack, under-desk eyes, hallway FOV stretch).
 * - Server-authoritative scares (`HorrorScareEvent`): floor blackout, phone ring,
 *   corner peek (real GLB), corridor dart, locker face, email behind, catch jumpscare, rooftop door burst.
 * Strictly honors `reducedFlashing` safe mode!
 */
export class HorrorScareRunner {
  private readonly assets: HorrorAssetManager;
  private readonly audio: HorrorAudioEngine;
  private readonly monsters: HorrorMonsterView;

  private rng = createHorrorRng(1337);
  private displayName = 'Nhân Viên';
  private reducedFlashing = false;
  private clockSec = 0;

  // Dynamic scare timers / states
  private flashDecay = 0;
  private shakeDecay = 0;
  private blackoutUntilMs = 0;
  private hallwayStretchUntilMs = 0;
  private mirrorGhostUntilMs = 0;
  private frostedShadowUntilMs = 0;
  private underDeskEyesUntilMs = 0;
  private flickerBurstUntilMs = 0;
  private whisperText: string | null = null;
  private whisperUntilMs = 0;

  // One-shot / stateful uncanny triggers
  private triggeredOnce = new Set<string>();
  private normalPortraitTex: THREE.Texture | null = null;
  private disturbedPortraitTex: THREE.Texture | null = null;
  private demonPortraitTex: THREE.Texture | null = null;
  private originalPortraitTextures = new Map<string, THREE.Texture>();
  private activeMirrorFlashes = new Map<string, number>(); // mirrorId -> untilMs
  private mirrorDwellSec = new Map<string, number>();
  private triggeredMirrors = new Set<string>();
  private activePortraitFlashes = new Map<string, number>(); // portraitId -> untilMs
  private portraitDwellSec = new Map<string, number>();
  private triggeredPortraits = new Set<string>();
  private chairWasSeen = false;
  private nextAmbientCheckAtMs = 0;
  private nextHauntCheckAtMs = 0;
  private lastGhostAppearanceAtMs = -999_999;
  private unseenHauntsByFloor = new Map<HorrorFloor, number>();
  private lastHauntSpotId = '';
  private jumpscareCounter = 0;
  private monitorHijacked = false;

  constructor(assets: HorrorAssetManager, audio: HorrorAudioEngine, monsters: HorrorMonsterView) {
    this.assets = assets;
    this.audio = audio;
    this.monsters = monsters;
  }

  public initRun(seed: number, displayName: string): void {
    this.rng = createHorrorRng(seed ^ 0x5f3759df);
    this.displayName = displayName || 'Bạn';
    this.triggeredOnce.clear();
    this.chairWasSeen = false;
    this.monitorHijacked = false;
    this.activeMirrorFlashes.clear();
    this.mirrorDwellSec.clear();
    this.triggeredMirrors.clear();
    this.activePortraitFlashes.clear();
    this.portraitDwellSec.clear();
    this.triggeredPortraits.clear();
    this.originalPortraitTextures.clear();
    this.unseenHauntsByFloor.clear();
    const now = performance.now();
    this.lastGhostAppearanceAtMs = now;
    this.nextAmbientCheckAtMs = now + 22_000;
    this.nextHauntCheckAtMs =
      now +
      HORROR_CONFIG.haunts.firstCheckMinMs +
      Math.floor(this.rng() * (HORROR_CONFIG.haunts.firstCheckMaxMs - HORROR_CONFIG.haunts.firstCheckMinMs));
    this.lastHauntSpotId = '';
    this.monsters.clearHaunts();
    void this.assets.loadTexture('/horror/textures/portrait-normal.webp').then((tex) => {
      this.normalPortraitTex = tex;
    });
    void this.assets.loadTexture('/horror/textures/portrait-disturbed.webp').then((tex) => {
      this.disturbedPortraitTex = tex;
    });
    void this.assets.loadTexture('/horror/textures/portrait-demon.webp').then((tex) => {
      this.demonPortraitTex = tex;
    });
  }

  public getGazeDebugState(): {
    triggeredMirrors: string[];
    triggeredPortraits: string[];
    activePortraitFlashes: string[];
    mirrorDwell: Record<string, number>;
    portraitDwell: Record<string, number>;
  } {
    return {
      triggeredMirrors: Array.from(this.triggeredMirrors),
      triggeredPortraits: Array.from(this.triggeredPortraits),
      activePortraitFlashes: Array.from(this.activePortraitFlashes.keys()),
      mirrorDwell: Object.fromEntries(this.mirrorDwellSec.entries()),
      portraitDwell: Object.fromEntries(this.portraitDwellSec.entries()),
    };
  }

  public setReducedFlashing(v: boolean): void {
    this.reducedFlashing = v;
  }

  /** Executes a server-dispatched or admin-triggered scare immediately. */
  public handleServerScare(
    ev: HorrorScareEvent,
    floors: Map<HorrorFloor, HorrorBuiltFloor>,
    playerPos: { floor: HorrorFloor; x: number; y: number; z: number },
  ): void {
    const now = performance.now();
    const y = HORROR_FLOOR_ELEVATION[ev.floor];
    const pos =
      typeof ev.x === 'number' && typeof ev.z === 'number'
        ? { x: ev.x, y: y + 1.2, z: ev.z }
        : { x: playerPos.x, y: playerPos.y + 1.2, z: playerPos.z };

    switch (ev.scareId) {
      case 'floor_blackout': {
        this.blackoutUntilMs = now + (ev.durationMs ?? 5_000);
        this.audio.play('switch_click', { channel: 'sfx', volume: 1.0 });
        this.audio.play('stinger_unease', { channel: 'ambient', volume: 0.85 });
        this.showWhisper('Đèn hành lang bất ngờ tắt phụt...', 3_200);
        break;
      }

      case 'reception_phone_ring': {
        this.audio.play('phone_ring', { channel: 'sfx', volume: 0.9, pos });
        this.showWhisper('Điện thoại bàn ở sảnh tiếp khách đang đổ chuông...', 4_000);
        break;
      }

      case 'door_self_close': {
        this.audio.play('door_close', { channel: 'sfx', volume: 0.95, pos });
        this.shakeDecay = Math.max(this.shakeDecay, 0.35);
        this.showWhisper('Một cánh cửa vừa tự động đóng sập lại...', 3_000);
        break;
      }

      case 'corner_peek': {
        this.lastGhostAppearanceAtMs = now;
        const px = typeof ev.x === 'number' ? ev.x : playerPos.x + 1.4;
        const pz = typeof ev.z === 'number' ? ev.z : playerPos.z - 4.2;
        this.monsters.triggerCornerPeek(ev.floor, px, pz, playerPos.x, playerPos.z);
        this.audio.play('stinger_unease', {
          channel: 'monster',
          volume: 0.85,
          pos: { x: px, y: y + 1.4, z: pz },
        });
        break;
      }

      case 'corridor_dart_shadow': {
        this.lastGhostAppearanceAtMs = now;
        const px = typeof ev.x === 'number' ? ev.x : 0.72;
        const pz = typeof ev.z === 'number' ? ev.z : Math.max(1.5, playerPos.z - 5.5);
        this.monsters.triggerCornerPeek(ev.floor, px, pz, playerPos.x, playerPos.z);
        this.audio.play('footstep_heavy', {
          channel: 'monster',
          volume: 0.9,
          pos: { x: px, y: y + 0.3, z: pz },
        });
        this.audio.play('breath_eerie', {
          channel: 'monster',
          volume: 0.75,
          pos: { x: px, y: y + 1.5, z: pz },
        });
        break;
      }

      case 'locker_face_jumpscare': {
        this.monsters.triggerJumpscare('nonlethal', 1_050);
        this.audio.playJumpscareVariant(++this.jumpscareCounter);
        this.flashDecay = 0.95;
        this.shakeDecay = 0.9;
        break;
      }

      case 'email_behind_jumpscare': {
        this.monsters.triggerJumpscare('nonlethal', 900);
        this.audio.play('breath_eerie', { channel: 'monster', volume: 1.0 });
        this.audio.play('monster_growl', { channel: 'monster', volume: 0.95 });
        this.flashDecay = 0.75;
        this.shakeDecay = 0.75;
        this.showWhisper('Có hơi thở lạnh buốt ngay sau gáy bạn...', 3_200);
        break;
      }

      case 'catch_jumpscare': {
        this.monsters.triggerJumpscare('catch', 2_300);
        this.audio.playJumpscareVariant(++this.jumpscareCounter);
        this.audio.play('monster_growl', { channel: 'monster', volume: 1.0 });
        this.flashDecay = 1.0;
        this.shakeDecay = 1.0;
        break;
      }

      case 'rooftop_door_burst': {
        this.audio.play('door_bang', { channel: 'sfx', volume: 1.0, pos });
        this.audio.play('door_open', { channel: 'sfx', volume: 0.95, pos });
        this.audio.play('monster_spot', { channel: 'monster', volume: 1.0, pos });
        this.audio.play('monster_growl', { channel: 'monster', volume: 0.95, pos });
        this.audio.playJumpscareVariant(2);
        this.flashDecay = 0.85;
        this.shakeDecay = 1.0;
        this.showWhisper(
          'CỬA INOX SÂN THƯỢNG BỊ TÔNG TUNG! CHẠY SANG LAN CAN TRÁI NHẢY QUA NHÀ HÀNG XÓM!',
          4_500,
        );
        break;
      }

      case 'portrait_face_shift':
      case 'portrait_jumpscare': {
        this.lastGhostAppearanceAtMs = now;
        this.applyPortraitSwap(floors, ev.floor, true);
        this.audio.play('monster_spot', { channel: 'monster', volume: 0.9 });
        this.flashDecay = Math.max(this.flashDecay, 0.34);
        this.shakeDecay = Math.max(this.shakeDecay, 0.52);
        this.showWhisper('Khung ảnh nhân viên vừa biến dạng — Quỷ Mắt Đỏ đứng ngay phía sau!', 3_200);
        break;
      }

      case 'mirror_lag_wc':
      case 'mirror_jumpscare': {
        this.lastGhostAppearanceAtMs = now;
        const durationMs = HORROR_CONFIG.gazeScares.mirrorEffectDurationMs;
        this.mirrorGhostUntilMs = now + durationMs;
        const floorMirrors = HORROR_MIRRORS.filter((m) => m.floor === ev.floor);
        // Pick the closest mirror on this floor and spawn the REAL 3D Vietnamese Ghost standing BEHIND the player!
        let bestMirror: HorrorMirrorDef | null = null;
        let bestDist = Infinity;
        for (const m of floorMirrors) {
          const d = Math.hypot(m.x - playerPos.x, m.z - playerPos.z);
          if (d < bestDist) {
            bestDist = d;
            bestMirror = m;
          }
        }
        if (bestMirror) {
          const gPos = this.monsters.triggerMirrorBehind({
            floor: ev.floor,
            mirrorX: bestMirror.x,
            mirrorZ: bestMirror.z,
            normalX: bestMirror.normalX,
            normalZ: bestMirror.normalZ,
            playerX: playerPos.x,
            playerZ: playerPos.z,
            durationMs,
            onTurnedAround: () => {
              this.audio.play('breath_eerie', { channel: 'monster', volume: 0.85 });
              this.showWhisper('Bạn quay phắt lại... nhưng sau lưng hoàn toàn trống rỗng!', 3_000);
            },
          });
          const sndPos = gPos ?? pos;
          this.audio.play('breath_eerie', { channel: 'monster', volume: 0.95, pos: sndPos });
          this.audio.play('stinger_unease', { channel: 'monster', volume: 0.88, pos: sndPos });
        }
        this.flashDecay = Math.max(this.flashDecay, 0.22);
        this.shakeDecay = Math.max(this.shakeDecay, 0.42);
        this.showWhisper('CÓ BÓNG QUỶ MẮT ĐỎ ĐỨNG NGAY SAU LƯNG BẠN TRONG GƯƠNG!', 3_400);
        break;
      }

      case 'f1_unseen_dart': {
        const spot = F1_UNSEEN_DART_SPOTS[0]!;
        this.spawnUnseenDartHaunt(spot, playerPos.x, playerPos.z);
        break;
      }

      case 'f1_desk_frustrated': {
        this.spawnSeatedHaunt(SEATED_HAUNT_SPOTS[0]!);
        break;
      }

      case 'f1_wc_typing': {
        this.spawnSeatedHaunt(SEATED_HAUNT_SPOTS[2]!);
        break;
      }

      case 'f2_first_typing': {
        this.spawnSeatedHaunt(SEATED_HAUNT_SPOTS[3]!);
        break;
      }

      case 'frosted_glass_shadow': {
        this.frostedShadowUntilMs = now + 2_200;
        this.audio.play('footstep_soft', { channel: 'monster', volume: 0.8, pos });
        break;
      }

      case 'under_desk_eyes': {
        this.underDeskEyesUntilMs = now + 1_600;
        this.audio.play('stinger_unease', { channel: 'ambient', volume: 0.75 });
        break;
      }

      case 'hallway_stretch': {
        this.hallwayStretchUntilMs = now + 2_800;
        this.audio.play('breath_eerie', { channel: 'ambient', volume: 0.65 });
        break;
      }

      case 'monitors_player_name': {
        this.hijackMonitorScreens(floors);
        this.audio.play('typing_phantom', { channel: 'sfx', volume: 0.85, pos });
        this.showWhisper(`Màn hình máy tính vừa hiện tên "${this.displayName}"...`, 3_800);
        break;
      }

      case 'fluorescent_flicker': {
        this.flickerBurstUntilMs = now + 4_000;
        this.audio.play('switch_click', { channel: 'sfx', volume: 0.7 });
        break;
      }

      case 'phantom_typing': {
        this.audio.play('typing_phantom', { channel: 'sfx', volume: 0.8, pos });
        this.showWhisper('Tiếng gõ bàn phím lách tách vang lên từ một chiếc bàn trống...', 3_200);
        break;
      }

      case 'swivel_chair_turn': {
        const f3 = floors.get(3);
        if (f3?.swivelChairSeat) {
          f3.swivelChairSeat.rotation.y += Math.PI;
          this.audio.play('stinger_unease', { channel: 'ambient', volume: 0.75 });
        }
        break;
      }

      case 'clock_reverse': {
        this.triggeredOnce.add('clock_reverse_active');
        this.audio.play('stinger_unease', { channel: 'ambient', volume: 0.65 });
        break;
      }

      case 'printer_auto_run':
      case 'microwave_auto_start': {
        this.audio.play('switch_click', { channel: 'sfx', volume: 0.85, pos });
        this.audio.play('typing_phantom', { channel: 'sfx', volume: 0.55, playbackRate: 0.72, pos });
        break;
      }

      default: {
        this.audio.play('stinger_unease', { channel: 'ambient', volume: 0.7 });
        break;
      }
    }
  }

  public showWhisper(text: string, durationMs = 3_200): void {
    this.whisperText = text;
    this.whisperUntilMs = performance.now() + durationMs;
  }

  public update(params: {
    dtSec: number;
    camera: THREE.PerspectiveCamera;
    snapshot: HorrorSnapshot | null;
    floors: Map<HorrorFloor, HorrorBuiltFloor>;
    playerFloor: HorrorFloor;
    playerX: number;
    playerZ: number;
  }): ScareFrameOutputs {
    const { dtSec, camera, snapshot, floors, playerFloor, playerX, playerZ } = params;
    const now = performance.now();
    this.clockSec += dtSec;

    this.flashDecay = Math.max(0, this.flashDecay - dtSec * 2.1);
    this.shakeDecay = Math.max(0, this.shakeDecay - dtSec * 1.45);

    const serverBlackout = Boolean(snapshot?.progress.blackoutActive);
    const blackoutActive = serverBlackout || now < this.blackoutUntilMs;
    const blackoutFactor = blackoutActive ? 1.0 : 0.0;

    // 1. Update floor lighting (breaker state, blackout, eerie fluorescent flicker)
    const breakerOn = Boolean(snapshot?.progress.breakerOn);
    const flickerActive = now < this.flickerBurstUntilMs;
    for (const [f, built] of floors.entries()) {
      if (f > 3) continue;
      const basePower = f === 1 ? (breakerOn ? 1.05 : 0.24) : 0.9;
      for (let i = 0; i < built.ceilingLights.length; i++) {
        const pt = built.ceilingLights[i]!;
        const tube = built.fluorescentEmissives[i];
        let mult = blackoutActive ? 0.02 : basePower;

        // Subtle atmospheric flicker on tube #1 or during flicker scare
        if (!blackoutActive && basePower > 0.2 && (flickerActive || i === 1)) {
          const wave = Math.sin(this.clockSec * (flickerActive ? 29 : 13) + i * 2.4);
          if (this.reducedFlashing) {
            mult *= 0.84 + 0.14 * wave;
          } else if (wave < (flickerActive ? -0.35 : -0.84)) {
            mult *= 0.15;
          }
        }
        pt.intensity = 1.65 * mult;
        if (tube) tube.emissiveIntensity = 0.92 * mult;
      }

      // Decorative wall clock runs backwards smoothly!
      if (built.decorClockHand) {
        const speed = this.triggeredOnce.has('clock_reverse_active') ? 1.8 : 0.35;
        built.decorClockHand.rotation.x += dtSec * speed;
      }

      // Reception phone blinking LED while ringing
      if (built.phoneLedMat) {
        const ringing = Boolean(snapshot?.progress.phoneRinging);
        built.phoneLedMat.emissiveIntensity = ringing
          ? this.reducedFlashing
            ? 1.4
            : Math.sin(this.clockSec * 12) > 0
              ? 2.2
              : 0.15
          : 0.0;
      }

      // Under-desk eyes visibility
      if (built.underDeskEyes) {
        built.underDeskEyes.visible = now < this.underDeskEyesUntilMs;
      }

      // Live WC 2 mirror ghost apparition behind player!
      if (built.mirrorGhostMesh) {
        built.mirrorGhostMesh.visible = now < this.mirrorGhostUntilMs;
      }

      // Mirror jumpscare overlays (mirror-demon.webp) across F1/F2/F3
      for (const [mid, ov] of built.mirrorOverlays.entries()) {
        const until = this.activeMirrorFlashes.get(mid) ?? 0;
        const active = now < until;
        ov.mesh.visible = active;
        if (active) {
          const rem = Math.max(0, Math.min(1, (until - now) / 300));
          ov.mat.opacity = 0.98 * Math.min(1, rem * 1.6);
        }
      }

      // Always restore expired portrait scare flashes cleanly back to their original normal photo!
      for (const [pid, pMat] of built.portraitMats.entries()) {
        const until = this.activePortraitFlashes.get(pid);
        if (until && now >= until) {
          this.activePortraitFlashes.delete(pid);
          const baseTex = this.originalPortraitTextures.get(pid) ?? this.normalPortraitTex;
          if (baseTex) {
            pMat.map = baseTex;
          }
          pMat.emissiveMap = null;
          pMat.emissive.setHex(0x000000);
          pMat.emissiveIntensity = 0;
          pMat.needsUpdate = true;
        }
      }

      // Frosted glass sliding dark figure on F2
      if (built.frostedShadowMesh) {
        const active = now < this.frostedShadowUntilMs;
        built.frostedShadowMesh.visible = active;
        if (active) {
          const frac = 1 - (this.frostedShadowUntilMs - now) / 2_200;
          built.frostedShadowMesh.position.x = 0.3 + frac * 0.95;
        }
      }
    }

    // 2. Deterministic One-Shot Gaze-Dwell Scares for Mirrors & Portraits across Floors 1, 2, 3!
    //    ZERO RNG: looking continuously at a mirror or framed portrait for the dwell duration ALWAYS triggers
    //    its scare effect ONCE per run, after which the mirror/portrait reverts cleanly back to normal forever!
    const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const camFlatFwd = new THREE.Vector3(camFwd.x, 0, camFwd.z).normalize();
    const canEvaluateGaze =
      !snapshot ||
      (snapshot.phase !== 'BRIEFING' &&
        snapshot.phase !== 'ESCAPED' &&
        snapshot.phase !== 'CAUGHT' &&
        !snapshot.progress.paused);

    // 2a. Deterministic One-Shot Mirror Gaze Trigger -> real 3D Vietnamese Ghost behind player in live mirror, then reverts to normal!
    for (const mDef of HORROR_MIRRORS) {
      if (mDef.floor !== playerFloor || !canEvaluateGaze) {
        this.mirrorDwellSec.delete(mDef.id);
        continue;
      }
      const dx = mDef.x - camera.position.x;
      const dz = mDef.z - camera.position.z;
      const dist = Math.hypot(dx, dz);
      const dot = dist > 0.05 ? (dx * camFlatFwd.x + dz * camFlatFwd.z) / dist : 0;
      const side = (camera.position.x - mDef.x) * mDef.normalX + (camera.position.z - mDef.z) * mDef.normalZ;
      const lookingAtMirror =
        dist >= 0.35 &&
        dist <= 3.6 &&
        dot > 0.78 &&
        side > 0.15 &&
        horrorLineOfSight(
          mDef.floor,
          camera.position.x,
          camera.position.z,
          mDef.x + mDef.normalX * 0.16,
          mDef.z + mDef.normalZ * 0.16,
        );

      const step = stepOneShotGazeTrigger({
        looking: lookingAtMirror,
        alreadyTriggered: this.triggeredMirrors.has(mDef.id),
        dwellSec: this.mirrorDwellSec.get(mDef.id) ?? 0,
        dtSec,
        thresholdSec: HORROR_CONFIG.gazeScares.mirrorDwellSec,
      });

      if (step.triggered) {
        this.triggeredMirrors.add(mDef.id);
        this.mirrorDwellSec.delete(mDef.id);
        this.lastGhostAppearanceAtMs = now;
        const durationMs = HORROR_CONFIG.gazeScares.mirrorEffectDurationMs;
        this.mirrorGhostUntilMs = now + durationMs;
        const gPos = this.monsters.triggerMirrorBehind({
          floor: mDef.floor,
          mirrorX: mDef.x,
          mirrorZ: mDef.z,
          normalX: mDef.normalX,
          normalZ: mDef.normalZ,
          playerX: camera.position.x,
          playerZ: camera.position.z,
          durationMs,
          onTurnedAround: () => {
            this.audio.play('breath_eerie', { channel: 'monster', volume: 0.85 });
            this.showWhisper('Bạn quay phắt lại... nhưng sau lưng hoàn toàn trống rỗng!', 3_000);
          },
        });
        if (gPos) {
          this.audio.play('breath_eerie', { channel: 'monster', volume: 0.92, pos: gPos });
          this.audio.play('stinger_unease', { channel: 'monster', volume: 0.86, pos: gPos });
          this.flashDecay = Math.max(this.flashDecay, 0.2);
          this.shakeDecay = Math.max(this.shakeDecay, 0.38);
          this.showWhisper('CÓ BÓNG QUỶ MẮT ĐỎ ĐỨNG NGAY SAU LƯNG BẠN TRONG GƯƠNG!', 3_200);
        }
      } else if (step.nextDwellSec > 0) {
        this.mirrorDwellSec.set(mDef.id, step.nextDwellSec);
      } else {
        this.mirrorDwellSec.delete(mDef.id);
      }
    }

    // 2b. Deterministic One-Shot Portrait Gaze Trigger -> shifts briefly to haunted photo then reverts cleanly back to original!
    const activeFloorBuilt = floors.get(playerFloor);
    const hauntedPortraitTex = this.demonPortraitTex ?? this.disturbedPortraitTex;
    if (activeFloorBuilt && hauntedPortraitTex) {
      for (const pDef of HORROR_PORTRAITS) {
        if (pDef.floor !== playerFloor || !canEvaluateGaze) {
          this.portraitDwellSec.delete(pDef.id);
          continue;
        }
        const dx = pDef.x - camera.position.x;
        const dz = pDef.z - camera.position.z;
        const dist = Math.hypot(dx, dz);
        const dot = dist > 0.05 ? (dx * camFlatFwd.x + dz * camFlatFwd.z) / dist : 0;
        const pNormalX = Math.sin(pDef.rotY);
        const pNormalZ = Math.cos(pDef.rotY);
        const side = (camera.position.x - pDef.x) * pNormalX + (camera.position.z - pDef.z) * pNormalZ;
        const lookingAtPortrait =
          dist >= 0.35 &&
          dist <= 4.0 &&
          dot > 0.78 &&
          side > 0.08 &&
          horrorLineOfSight(
            pDef.floor,
            camera.position.x,
            camera.position.z,
            pDef.x + pNormalX * 0.14,
            pDef.z + pNormalZ * 0.14,
          );

        const step = stepOneShotGazeTrigger({
          looking: lookingAtPortrait,
          alreadyTriggered: this.triggeredPortraits.has(pDef.id),
          dwellSec: this.portraitDwellSec.get(pDef.id) ?? 0,
          dtSec,
          thresholdSec: HORROR_CONFIG.gazeScares.portraitDwellSec,
        });

        if (step.triggered) {
          const pMat = activeFloorBuilt.portraitMats.get(pDef.id);
          if (pMat) {
            this.triggeredPortraits.add(pDef.id);
            this.portraitDwellSec.delete(pDef.id);
            this.lastGhostAppearanceAtMs = now;
            if (!this.originalPortraitTextures.has(pDef.id) && pMat.map) {
              this.originalPortraitTextures.set(pDef.id, pMat.map);
            }
            pMat.map = hauntedPortraitTex;
            pMat.emissiveMap = hauntedPortraitTex;
            pMat.emissive.setHex(0xe8d4d4);
            pMat.emissiveIntensity = 0.34;
            pMat.needsUpdate = true;
            this.activePortraitFlashes.set(pDef.id, now + HORROR_CONFIG.gazeScares.portraitEffectDurationMs);
            this.audio.play('stinger_unease', {
              channel: 'monster',
              volume: 0.9,
              pos: { x: pDef.x, y: HORROR_FLOOR_ELEVATION[pDef.floor] + pDef.yOffset, z: pDef.z },
            });
            this.flashDecay = Math.max(this.flashDecay, 0.32);
            this.shakeDecay = Math.max(this.shakeDecay, 0.45);
            this.showWhisper('KHUNG ẢNH NHÂN VIÊN VỪA BIẾN DẠNG — QUỶ MẮT ĐỎ ĐỨNG NGAY PHÍA SAU!', 3_200);
          }
        } else if (step.nextDwellSec > 0) {
          this.portraitDwellSec.set(pDef.id, step.nextDwellSec);
        } else {
          this.portraitDwellSec.delete(pDef.id);
        }
      }
    }

    if (playerFloor === 3) {
      const f3 = floors.get(3);
      // Swivel chair at (1.55, y, 12.6): turns to stare at player while their back is turned!
      if (f3?.swivelChairSeat) {
        const toChair = new THREE.Vector3(1.55 - camera.position.x, 0, 12.6 - camera.position.z);
        const dist = toChair.length();
        const dot =
          dist > 0.1 ? toChair.normalize().dot(new THREE.Vector3(camFwd.x, 0, camFwd.z).normalize()) : 0;
        if (dist < 5.0 && dot > 0.65) {
          this.chairWasSeen = true;
        } else if (
          this.chairWasSeen &&
          dist < 5.2 &&
          dot < -0.25 &&
          !this.triggeredOnce.has('swivel_chair_turn')
        ) {
          this.triggeredOnce.add('swivel_chair_turn');
          f3.swivelChairSeat.rotation.y = Math.atan2(playerX - 1.55, playerZ - 12.6);
        }
      }
    }

    if (playerFloor === 2) {
      // Frosted glass shadow on F2 west corridor (only after Doppelgänger trial starts/resolves)
      if (
        !this.triggeredOnce.has('frosted_glass_shadow') &&
        playerX < 1.25 &&
        playerZ >= 4.2 &&
        playerZ <= 7.0 &&
        snapshot?.doppelganger?.stage === 'RESOLVED'
      ) {
        this.triggeredOnce.add('frosted_glass_shadow');
        this.frostedShadowUntilMs = now + 2_200;
        this.audio.play('footstep_soft', {
          channel: 'monster',
          volume: 0.75,
          pos: { x: 0.65, y: HORROR_FLOOR_ELEVATION[2] + 0.5, z: 3.82 },
        });
      }
    }

    // 2c. Rare, High-Dread Floor 1 & 2 Unseen Multi-Location Hauntings:
    //     STRICTLY capped per floor + gated by slow interval, low spawn roll, and global post-sighting quiet gap!
    //     Never interrupts the Floor 2 Doppelgänger Trial!
    const f2TrialActive =
      playerFloor === 2 && snapshot?.doppelganger != null && snapshot.doppelganger.stage !== 'RESOLVED';
    if (
      snapshot &&
      snapshot.phase !== 'BRIEFING' &&
      snapshot.phase !== 'ESCAPED' &&
      snapshot.phase !== 'CAUGHT' &&
      !snapshot.progress.paused &&
      !this.monsters.isHauntActive() &&
      !f2TrialActive &&
      now >= this.nextHauntCheckAtMs &&
      now - this.lastGhostAppearanceAtMs >= HORROR_CONFIG.haunts.globalQuietGapMs &&
      (playerFloor === 1 || (playerFloor === 2 && !snapshot.monster.visible))
    ) {
      const floorCap =
        playerFloor === 1 ? HORROR_CONFIG.haunts.maxUnseenFloor1 : HORROR_CONFIG.haunts.maxUnseenFloor2;
      const usedOnFloor = this.unseenHauntsByFloor.get(playerFloor) ?? 0;
      this.nextHauntCheckAtMs =
        now +
        HORROR_CONFIG.haunts.intervalMinMs +
        Math.floor(this.rng() * (HORROR_CONFIG.haunts.intervalMaxMs - HORROR_CONFIG.haunts.intervalMinMs));
      if (usedOnFloor < floorCap && this.rng() < HORROR_CONFIG.haunts.spawnChance) {
        const spawned = this.trySpawnUnseenHaunt(
          playerFloor,
          camera.position.x,
          camera.position.z,
          camFlatFwd,
        );
        if (spawned) {
          this.unseenHauntsByFloor.set(playerFloor, usedOnFloor + 1);
          this.lastGhostAppearanceAtMs = now;
        }
      }
    }

    if (playerFloor === 1 && snapshot?.progress.breakerOn) {
      // Monitor hijack once breaker is on & player returns to SIED room
      if (!this.monitorHijacked && playerZ > 7.8) {
        this.monitorHijacked = true;
        this.hijackMonitorScreens(floors);
      }

      // Under-desk eyes near meeting table when crouching or passing by
      if (!this.triggeredOnce.has('under_desk_eyes') && Math.hypot(playerX - 1.6, playerZ - 8.9) < 1.5) {
        this.triggeredOnce.add('under_desk_eyes');
        this.underDeskEyesUntilMs = now + 1_500;
        this.audio.play('stinger_unease', { channel: 'ambient', volume: 0.65 });
      }
    }

    // 3. Periodic seeded low-tier ambient scares when walking calmly (respecting quiet start)
    if (
      snapshot &&
      snapshot.phase !== 'BRIEFING' &&
      snapshot.phase !== 'ESCAPED' &&
      snapshot.phase !== 'CAUGHT' &&
      !snapshot.progress.paused &&
      now >= this.nextAmbientCheckAtMs
    ) {
      this.nextAmbientCheckAtMs = now + 34_000 + Math.floor(this.rng() * 22_000);
      const roll = this.rng();
      if (playerFloor === 1 && snapshot.progress.breakerOn && roll < 0.45) {
        this.audio.play('typing_phantom', {
          channel: 'sfx',
          volume: 0.72,
          pos: { x: 3.1, y: 0.9, z: 9.0 },
        });
      } else if (playerFloor === 2 && roll < 0.45 && !this.triggeredOnce.has('hallway_stretch')) {
        this.triggeredOnce.add('hallway_stretch');
        this.hallwayStretchUntilMs = now + 2_600;
        this.audio.play('breath_eerie', { channel: 'ambient', volume: 0.55 });
      } else if (playerFloor <= 3 && roll < 0.7) {
        this.flickerBurstUntilMs = now + 2_500;
      }
    }

    // Compute dynamic FOV stretch curve
    let hallwayFovBoost = 0;
    if (now < this.hallwayStretchUntilMs) {
      const rem = (this.hallwayStretchUntilMs - now) / 2_600;
      hallwayFovBoost = Math.sin(rem * Math.PI) * (this.reducedFlashing ? 6 : 15);
    }

    // Door pounding screen rumble when Red-Eyed Demon bangs on a bolted door on this floor!
    const nowWall = Date.now();
    const activeBuiltFloor = floors.get(playerFloor);
    let poundShake = 0;
    if (activeBuiltFloor) {
      for (const rig of activeBuiltFloor.doors) {
        if (!rig.open && rig.poundingUntilMs > nowWall) {
          poundShake = Math.max(poundShake, 0.52);
        }
      }
    }

    // Flashlight electromagnetic interference when monster is close or pounding
    let scareInterference = poundShake > 0 ? 0.55 : 0;
    if (snapshot?.monster.visible && snapshot.monster.floor === playerFloor) {
      const d = Math.hypot(snapshot.monster.x - playerX, snapshot.monster.z - playerZ);
      if (d < 7.5) {
        scareInterference = Math.max(scareInterference, Math.min(1, (7.5 - d) / 6.5));
      }
    }

    return {
      blackoutFactor,
      flashAmount: this.flashDecay,
      shakeAmount: Math.max(this.shakeDecay, poundShake),
      hallwayFovBoost,
      scareInterference,
      bannerWhisper: now < this.whisperUntilMs ? this.whisperText : null,
    };
  }

  /** Resets portraits, whispers, 3D mirror entity & hauntings cleanly (for live transitions). */
  public resetScareVisuals(floors: Map<HorrorFloor, HorrorBuiltFloor>): void {
    this.activeMirrorFlashes.clear();
    this.activePortraitFlashes.clear();
    this.mirrorDwellSec.clear();
    this.portraitDwellSec.clear();
    this.mirrorGhostUntilMs = 0;
    this.whisperText = null;
    this.whisperUntilMs = 0;
    this.monsters.clearHaunts();
    const blockUntil = performance.now() + HORROR_CONFIG.haunts.globalQuietGapMs;
    this.nextHauntCheckAtMs = blockUntil;
    this.lastGhostAppearanceAtMs = performance.now();
    for (const built of floors.values()) {
      for (const ov of built.mirrorOverlays.values()) {
        ov.mesh.visible = false;
        ov.mat.opacity = 0;
      }
      for (const [pid, pMat] of built.portraitMats.entries()) {
        const baseTex = this.originalPortraitTextures.get(pid) ?? this.normalPortraitTex;
        if (baseTex) {
          pMat.map = baseTex;
        }
        pMat.emissiveMap = null;
        pMat.emissive.setHex(0x000000);
        pMat.emissiveIntensity = 0;
        pMat.needsUpdate = true;
      }
    }
  }

  /** Picks an unseen spot (STRICTLY outside the player's current forward view!) to spawn a haunting apparition. */
  private trySpawnUnseenHaunt(
    floor: HorrorFloor,
    px: number,
    pz: number,
    camFlatFwd: THREE.Vector3,
  ): boolean {
    const isOutOfView = (sx: number, sz: number, minD: number, maxD: number): boolean => {
      const dx = sx - px;
      const dz = sz - pz;
      const d = Math.hypot(dx, dz);
      if (d < minD || d > maxD) return false;
      const dot = (dx * camFlatFwd.x + dz * camFlatFwd.z) / d;
      // STRICT RULE: ONLY spawn when player is NOT looking toward that direction (dot < 0.22)!
      return dot < 0.22;
    };

    if (floor === 2) {
      const wcSpot = SEATED_HAUNT_SPOTS.find((s) => s.id === 'f2_wc2_typing');
      if (wcSpot && wcSpot.id !== this.lastHauntSpotId && isOutOfView(wcSpot.x, wcSpot.z, 2.2, 8.8)) {
        this.lastHauntSpotId = wcSpot.id;
        this.spawnSeatedHaunt(wcSpot);
        return true;
      }
      return false;
    }

    // Floor 1: roll between seated desk/WC haunts (48%) and multi-spot unseen-dart sightings (52%)
    const roll = this.rng();
    if (roll < 0.48) {
      const seatedCandidates = SEATED_HAUNT_SPOTS.filter(
        (s) => s.floor === 1 && s.id !== this.lastHauntSpotId && isOutOfView(s.x, s.z, 2.4, 8.8),
      );
      if (seatedCandidates.length > 0) {
        const chosen = seatedCandidates[Math.floor(this.rng() * seatedCandidates.length)]!;
        this.lastHauntSpotId = chosen.id;
        this.spawnSeatedHaunt(chosen);
        return true;
      }
    }

    const dartCandidates = F1_UNSEEN_DART_SPOTS.filter(
      (s) =>
        s.id !== this.lastHauntSpotId &&
        isOutOfView(s.x, s.z, 2.8, 9.5) &&
        horrorLineOfSight(1, px, pz, s.x, s.z),
    );
    if (dartCandidates.length > 0) {
      const chosen = dartCandidates[Math.floor(this.rng() * dartCandidates.length)]!;
      this.lastHauntSpotId = chosen.id;
      this.spawnUnseenDartHaunt(chosen, px, pz);
      return true;
    }
    return false;
  }

  private spawnUnseenDartHaunt(spot: UnseenDartSpot, px: number, pz: number): void {
    const yaw = Math.atan2(-(px - spot.x), -(pz - spot.z));
    const y = HORROR_FLOOR_ELEVATION[spot.floor] + 1.4;
    this.monsters.startHaunt({
      id: spot.id,
      mode: 'UNSEEN_DART',
      floor: spot.floor,
      x: spot.x,
      z: spot.z,
      yaw,
      fleeX: spot.fleeX,
      fleeZ: spot.fleeZ,
      maxWaitMs: 26_000,
      onSpotted: () => {
        this.audio.play('stinger_unease', {
          channel: 'monster',
          volume: 0.85,
          pos: { x: spot.x, y, z: spot.z },
        });
        this.audio.play('footstep_heavy', {
          channel: 'monster',
          volume: 0.8,
          pos: { x: spot.x, y: y - 1.1, z: spot.z },
        });
        this.shakeDecay = Math.max(this.shakeDecay, 0.28);
        this.showWhisper('Một bóng áo dài trắng vừa vụt chạy khuất ngay khi bạn quay nhìn!', 3_000);
      },
    });
  }

  private spawnSeatedHaunt(spot: SeatedHauntSpot): void {
    const y = HORROR_FLOOR_ELEVATION[spot.floor] + 1.25;
    // Play faint spatial keyboard typing echo when seated at laptop/WC/F2 room!
    if (spot.mode === 'WC_TYPING' || spot.mode === 'ROOM_TYPING' || spot.mode === 'DESK_FRUSTRATED') {
      this.audio.play('typing_phantom', {
        channel: 'sfx',
        volume: 0.72,
        pos: { x: spot.x, y, z: spot.z },
      });
    }
    this.monsters.startHaunt({
      id: spot.id,
      mode: spot.mode,
      floor: spot.floor,
      x: spot.x,
      z: spot.z,
      yaw: spot.yaw,
      showLaptop: spot.showLaptop,
      maxWaitMs: 30_000,
      onSpotted: () => {
        this.audio.play('breath_eerie', {
          channel: 'monster',
          volume: 0.82,
          pos: { x: spot.x, y, z: spot.z },
        });
      },
      onSmileTurn: () => {
        this.audio.play('monster_spot', {
          channel: 'monster',
          volume: 0.88,
          pos: { x: spot.x, y, z: spot.z },
        });
        this.flashDecay = Math.max(this.flashDecay, 0.2);
        this.shakeDecay = Math.max(this.shakeDecay, 0.34);
        this.showWhisper(spot.whisperOnSpot, 3_600);
      },
      onVanished: () => {
        this.audio.play('switch_click', {
          channel: 'sfx',
          volume: 0.55,
          pos: { x: spot.x, y, z: spot.z },
        });
      },
    });
  }

  private applyPortraitSwap(
    floors: Map<HorrorFloor, HorrorBuiltFloor>,
    targetFloor?: HorrorFloor,
    useDemon = false,
  ): void {
    const tex = useDemon
      ? (this.demonPortraitTex ?? this.disturbedPortraitTex)
      : (this.disturbedPortraitTex ?? this.demonPortraitTex);
    if (!tex) return;
    const now = performance.now();
    const durationMs = HORROR_CONFIG.gazeScares.portraitEffectDurationMs;
    const built = targetFloor ? floors.get(targetFloor) : floors.get(3);
    if (!built) return;
    for (const [pid, pMat] of built.portraitMats.entries()) {
      if (!this.originalPortraitTextures.has(pid) && pMat.map) {
        this.originalPortraitTextures.set(pid, pMat.map);
      }
      pMat.map = tex;
      pMat.emissiveMap = useDemon ? tex : null;
      pMat.emissive.setHex(useDemon ? 0xe8d4d4 : 0x000000);
      pMat.emissiveIntensity = useDemon ? 0.36 : 0;
      pMat.needsUpdate = true;
      this.activePortraitFlashes.set(pid, now + durationMs);
    }
  }

  private hijackMonitorScreens(floors: Map<HorrorFloor, HorrorBuiltFloor>): void {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 160;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#070912';
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = '#ef4444';
    ctx.font = 'bold 16px monospace';
    ctx.fillText('KHONG DUOC VE SOM', 16, 36);
    ctx.fillStyle = '#bae6fd';
    ctx.font = 'bold 15px monospace';
    ctx.fillText(`> ${this.displayName.toUpperCase()}`, 16, 76);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '12px monospace';
    ctx.fillText('> CA DEM VAN DANG CHAY...', 16, 108);
    ctx.fillText('> DUNG QUAY LAI PHIA SAU', 16, 134);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;

    for (const built of floors.values()) {
      const mat = built.monitorMaterials[0];
      if (mat) {
        mat.map = tex;
        mat.emissiveMap = tex;
        mat.emissive.setHex(0xef4444);
        mat.emissiveIntensity = 1.15;
        mat.needsUpdate = true;
        break;
      }
    }
  }
}
