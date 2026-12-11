import * as THREE from 'three';
import {
  DNTU_CUTSCENES,
  type DntuCutsceneBeat,
  type DntuCutsceneId,
  type DntuCutsceneSpec,
  type DntuEndingId,
  type DntuEntityKind,
  type DntuNpcId,
} from '@cozy/game-data';
import type { DntuCharacterDirector } from './DntuCharacterDirector';
import type { DntuHorrorAudio } from './DntuHorrorAudio';

export interface ActiveCutsceneUiState {
  id: DntuCutsceneId;
  titleVi: string;
  beatIndex: number;
  totalBeats: number;
  speaker: string | null;
  lineVi: string;
  videoUrl: string | null;
  awaitingMoralChoice: boolean;
  moralChoice: DntuCutsceneSpec['moralChoice'] | null;
}

export interface DntuCutsceneFrameFx {
  redSurge: number;
  whiteFade: number;
  flash: number;
}

function smootherstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function easeOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - (1 - x) * (1 - x) * (1 - x);
}

function normalizeAngleRad(a: number): number {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
}

const TMP_POS = new THREE.Vector3();
const TMP_LOOK = new THREE.Vector3();
const PREV_POS = new THREE.Vector3();
const PREV_LOOK = new THREE.Vector3();
const LOOK_LERP = new THREE.Vector3();
const CAM_RIGHT = new THREE.Vector3();
const CAM_UP = new THREE.Vector3();
const TMP_DIR_A = new THREE.Vector3();
const TMP_DIR_B = new THREE.Vector3();

/**
 * Full-Motion Multi-Actor 3D Cinema Director for "Học Kỳ Thứ 13 — Đêm Khóa Cổng DNTU":
 * - Pre-spawns and animates live 3D Human NPCs & Grotesque Horror Entities per beat (`beat.actors`),
 *   interpolating world trajectories (`fromPos` -> `toPos`), lunge velocity curves, levitation,
 *   convulsions, and smooth camera-facing head/torso orientation.
 * - Organic handheld camcorder breathing sway (`handheldSway`), quadratic trauma impact shake
 *   (`cameraShake`), Hitchcock dolly-zoom (`fov` -> `fovEnd`), and strobe `flashBurst` so ZERO
 *   cutscenes ever look like static slides.
 * - Real 24 FPS 3D WebGL found-footage camcorder/CCTV MP4 video playback (`vr-memory-2019.mp4`,
 *   `ritual-altar-2019.mp4`, `ktx-curfew-cctv.mp4`) + interactive finale moral choice.
 */
export class DntuCutsceneDirector {
  private readonly audio: DntuHorrorAudio;
  private readonly characters: DntuCharacterDirector | null;
  private spec: DntuCutsceneSpec | null = null;
  private beatIdx = 0;
  private beatElapsed = 0;
  private totalElapsed = 0;
  private awaitingChoice = false;
  private startCamPos = new THREE.Vector3();
  private startCamLook = new THREE.Vector3();
  private flashValue = 0;
  private traumaValue = 0;
  private playToken = 0;
  private readonly actorGroups = new Map<string, THREE.Group>();
  private readonly hiddenFloorNpcIds = new Set<DntuNpcId>();
  private readonly hiddenFloorEntityKinds = new Set<DntuEntityKind>();
  private onCompleteCb: ((choice?: DntuEndingId) => void) | null = null;
  private onUiChangeCb: ((ui: ActiveCutsceneUiState | null) => void) | null = null;

  constructor(audio: DntuHorrorAudio, characters?: DntuCharacterDirector) {
    this.audio = audio;
    this.characters = characters ?? null;
  }

  public isPlaying(): boolean {
    return this.spec !== null;
  }

  public getActiveId(): DntuCutsceneId | null {
    return this.spec?.id ?? null;
  }

  public setUiListener(cb: (ui: ActiveCutsceneUiState | null) => void): void {
    this.onUiChangeCb = cb;
  }

  public play(
    id: DntuCutsceneId,
    camera: THREE.PerspectiveCamera,
    onComplete?: (choice?: DntuEndingId) => void,
  ): void {
    const spec = DNTU_CUTSCENES[id];
    if (!spec || spec.beats.length === 0) {
      onComplete?.();
      return;
    }

    this.cleanupCast();
    const token = ++this.playToken;

    this.spec = spec;
    this.beatIdx = 0;
    this.beatElapsed = 0;
    this.totalElapsed = 0;
    this.awaitingChoice = false;
    this.flashValue = 0;
    this.traumaValue = 0;
    this.onCompleteCb = onComplete ?? null;
    this.startCamPos.copy(camera.position);
    camera.getWorldDirection(this.startCamLook).multiplyScalar(6).add(camera.position);

    this.prewarmCutsceneCast(spec, token);

    this.audio.setCinemaDucked(true);
    this.triggerBeatStart(spec.beats[0]!);
    this.emitUi();
  }

  private prewarmCutsceneCast(spec: DntuCutsceneSpec, token: number): void {
    const chars = this.characters;
    if (!chars) return;

    chars.setNameSpritesVisible(false);

    // Collect first appearance pose for every actor slot (`${actorId}#${occurrenceInBeat}`) so multi-guest scenes spawn all actors!
    const firstTrackBySlot = new Map<string, NonNullable<DntuCutsceneBeat['actors']>[number]>();
    const uniqueActorIds = new Set<DntuNpcId | DntuEntityKind>();
    for (const beat of spec.beats) {
      const counts = new Map<DntuNpcId | DntuEntityKind, number>();
      for (const track of beat.actors ?? []) {
        const occ = counts.get(track.actorId) ?? 0;
        counts.set(track.actorId, occ + 1);
        const slotKey = `${track.actorId}#${occ}`;
        uniqueActorIds.add(track.actorId);
        if (!firstTrackBySlot.has(slotKey)) {
          firstTrackBySlot.set(slotKey, track);
        }
      }
    }

    // Hide ambient floor NPCs & Entities temporarily so they never duplicate or photobomb cutscene shots!
    for (const [npcId, spawnedNpc] of chars.getNpcs().entries()) {
      if (uniqueActorIds.has(npcId) && spawnedNpc.root.visible) {
        spawnedNpc.root.visible = false;
        this.hiddenFloorNpcIds.add(npcId);
      }
    }
    for (const [entKind, spawnedEnt] of chars.getEntities().entries()) {
      if (spawnedEnt.root.visible) {
        spawnedEnt.root.visible = false;
        this.hiddenFloorEntityKinds.add(entKind);
      }
    }

    for (const [slotKey, track] of firstTrackBySlot.entries()) {
      const dx = track.toPos[0] - track.fromPos[0];
      const dz = track.toPos[2] - track.fromPos[2];
      const initYaw =
        typeof track.yaw === 'number' ? track.yaw : Math.hypot(dx, dz) > 0.05 ? Math.atan2(dx, dz) : 0;
      void chars
        .spawnCutsceneActor(track.actorId, track.fromPos[0], track.fromPos[1], track.fromPos[2], initYaw)
        .then((grp) => {
          if (!grp) return;
          if (token !== this.playToken || !this.spec) {
            return;
          }
          grp.visible = false;
          this.actorGroups.set(slotKey, grp);
        });
    }
  }

  private cleanupCast(): void {
    this.playToken += 1;
    this.actorGroups.clear();
    if (this.characters) {
      this.characters.clearCutsceneActors();
      this.characters.setNameSpritesVisible(true);
      for (const npcId of this.hiddenFloorNpcIds) {
        const npc = this.characters.getNpcs().get(npcId);
        if (npc) npc.root.visible = true;
      }
      for (const entKind of this.hiddenFloorEntityKinds) {
        const ent = this.characters.getEntities().get(entKind);
        if (ent) ent.root.visible = true;
      }
    }
    this.hiddenFloorNpcIds.clear();
    this.hiddenFloorEntityKinds.clear();
  }

  public advanceBeat(): void {
    if (!this.spec || this.awaitingChoice) return;
    if (this.beatIdx + 1 < this.spec.beats.length) {
      this.beatIdx += 1;
      this.beatElapsed = 0;
      this.triggerBeatStart(this.spec.beats[this.beatIdx]!);
      this.emitUi();
    } else if (this.spec.moralChoice) {
      this.awaitingChoice = true;
      this.emitUi();
    } else {
      this.finish();
    }
  }

  public skip(): void {
    if (!this.spec) return;
    if (this.spec.moralChoice && !this.awaitingChoice) {
      this.beatIdx = this.spec.beats.length - 1;
      this.awaitingChoice = true;
      this.audio.stopVoice();
      this.emitUi();
      return;
    }
    if (!this.awaitingChoice) {
      this.finish();
    }
  }

  public pickMoralChoice(endingId: 'burn_ledger' | 'proctor_13'): void {
    if (!this.spec || !this.awaitingChoice) return;
    this.finish(endingId);
  }

  private finish(choice?: DntuEndingId): void {
    const cb = this.onCompleteCb;
    this.spec = null;
    this.beatIdx = 0;
    this.beatElapsed = 0;
    this.totalElapsed = 0;
    this.awaitingChoice = false;
    this.flashValue = 0;
    this.traumaValue = 0;
    this.onCompleteCb = null;
    this.cleanupCast();
    this.audio.stopVoice();
    this.audio.setCinemaDucked(false);
    this.emitUi();
    cb?.(choice);
  }

  public abortSilent(): void {
    this.playToken += 1;
    this.spec = null;
    this.beatIdx = 0;
    this.beatElapsed = 0;
    this.totalElapsed = 0;
    this.awaitingChoice = false;
    this.flashValue = 0;
    this.traumaValue = 0;
    this.onCompleteCb = null;
    this.cleanupCast();
    this.audio.stopVoice();
    this.audio.setCinemaDucked(false);
    this.emitUi();
  }

  private triggerBeatStart(beat: DntuCutsceneBeat): void {
    if (beat.soundId) {
      this.audio.playSound(beat.soundId, { channel: 'sfx', volume: 0.88 });
    }
    if (beat.voiceId) {
      this.audio.playVoice(beat.voiceId, 0.96);
    }
    if (beat.flashBurst) {
      this.flashValue = Math.max(this.flashValue, beat.flashBurst);
    }
    if (beat.cameraShake) {
      this.traumaValue = Math.max(this.traumaValue, beat.cameraShake);
    }
  }

  private emitUi(): void {
    if (!this.spec) {
      this.onUiChangeCb?.(null);
      return;
    }
    const beat = this.spec.beats[this.beatIdx] ?? this.spec.beats[0]!;
    this.onUiChangeCb?.({
      id: this.spec.id,
      titleVi: this.spec.titleVi,
      beatIndex: this.beatIdx,
      totalBeats: this.spec.beats.length,
      speaker: beat.speaker,
      lineVi: beat.lineVi,
      videoUrl: this.spec.videoUrl ?? null,
      awaitingMoralChoice: this.awaitingChoice,
      moralChoice: this.spec.moralChoice ?? null,
    });
  }

  public update(dtSec: number, camera: THREE.PerspectiveCamera): DntuCutsceneFrameFx {
    if (!this.spec) return { redSurge: 0, whiteFade: 0, flash: 0 };
    const beat = this.spec.beats[this.beatIdx] ?? this.spec.beats[0]!;

    this.totalElapsed += dtSec;
    this.flashValue = Math.max(0, this.flashValue - dtSec * 1.9);
    this.traumaValue = Math.max(0, this.traumaValue - dtSec * 0.55);

    if (!this.awaitingChoice) {
      this.beatElapsed += dtSec;
      if (this.beatElapsed >= beat.durationSec) {
        this.advanceBeat();
        if (!this.spec) return { redSurge: 0, whiteFade: 0, flash: 0 };
      }
    }

    const activeBeat = this.spec.beats[this.beatIdx] ?? beat;
    const prevBeat = this.beatIdx > 0 ? this.spec.beats[this.beatIdx - 1]! : null;
    TMP_POS.set(activeBeat.camPos[0], activeBeat.camPos[1], activeBeat.camPos[2]);
    TMP_LOOK.set(activeBeat.camLookAt[0], activeBeat.camLookAt[1], activeBeat.camLookAt[2]);

    if (prevBeat) {
      PREV_POS.set(prevBeat.camPos[0], prevBeat.camPos[1], prevBeat.camPos[2]);
      PREV_LOOK.set(prevBeat.camLookAt[0], prevBeat.camLookAt[1], prevBeat.camLookAt[2]);
      TMP_DIR_A.copy(PREV_LOOK).sub(PREV_POS);
      TMP_DIR_B.copy(TMP_LOOK).sub(TMP_POS);
      const lookDot =
        TMP_DIR_A.lengthSq() > 1e-4 && TMP_DIR_B.lengthSq() > 1e-4
          ? TMP_DIR_A.normalize().dot(TMP_DIR_B.normalize())
          : 1;
      // Cinema hard-cut when jumping across rooms (> 3.2m) or reverse-angle shots (> ~62°) so camera never flies through walls!
      if (TMP_POS.distanceTo(PREV_POS) > 3.2 || lookDot < 0.46) {
        PREV_POS.copy(TMP_POS).sub(TMP_LOOK);
        if (PREV_POS.lengthSq() > 1e-4) {
          PREV_POS.normalize().multiplyScalar(0.48).add(TMP_POS);
        } else {
          PREV_POS.copy(TMP_POS);
        }
        PREV_LOOK.copy(TMP_LOOK);
      }
    } else {
      // Beat 0 establishes the exact framed cinema angle immediately with a smooth 0.85m dolly push-in!
      PREV_POS.copy(TMP_POS).sub(TMP_LOOK);
      if (PREV_POS.lengthSq() > 1e-4) {
        PREV_POS.normalize().multiplyScalar(0.85).add(TMP_POS);
      } else {
        PREV_POS.copy(TMP_POS);
      }
      PREV_LOOK.copy(TMP_LOOK);
    }

    const dur = Math.max(0.4, activeBeat.durationSec);
    const rawProgress = Math.min(1, this.beatElapsed / dur);
    // Continuous 92% beat camera glide so the camera NEVER freezes like a still photo!
    const camGlideT = smootherstep(Math.min(1, this.beatElapsed / Math.max(0.65, dur * 0.92)));

    camera.position.lerpVectors(PREV_POS, TMP_POS, camGlideT);
    LOOK_LERP.lerpVectors(PREV_LOOK, TMP_LOOK, camGlideT);
    camera.lookAt(LOOK_LERP);

    // Organic handheld breathing sway + quadratic impact trauma shake
    const swayAmp = activeBeat.handheldSway ?? 0.36;
    const sustainedShake = Math.max(
      this.traumaValue,
      (activeBeat.cameraShake ?? 0) * (1 - rawProgress * 0.45),
    );
    const shakeSq = sustainedShake * sustainedShake;
    const t = this.totalElapsed;

    const handheldX = (Math.sin(t * 1.85) * 0.032 + Math.cos(t * 3.1) * 0.012) * swayAmp;
    const handheldY = (Math.cos(t * 1.42) * 0.026 + Math.sin(t * 2.75) * 0.01) * swayAmp;
    const shakeX = (Math.sin(t * 39.7) * 0.65 + Math.cos(t * 63.1) * 0.35) * 0.095 * shakeSq;
    const shakeY = (Math.cos(t * 34.3) * 0.6 + Math.sin(t * 71.9) * 0.4) * 0.082 * shakeSq;

    CAM_RIGHT.set(1, 0, 0).applyQuaternion(camera.quaternion);
    CAM_UP.set(0, 1, 0).applyQuaternion(camera.quaternion);
    camera.position.addScaledVector(CAM_RIGHT, handheldX + shakeX);
    camera.position.addScaledVector(CAM_UP, handheldY + shakeY);

    // Re-aim with subtle handheld look drift
    LOOK_LERP.x += Math.sin(t * 1.25) * 0.045 * swayAmp;
    LOOK_LERP.y += Math.cos(t * 1.65) * 0.035 * swayAmp;
    camera.lookAt(LOOK_LERP);

    // Hitchcock Dolly-Zoom / Dynamic FOV interpolation (`fov` -> `fovEnd`)
    const startFov = activeBeat.fov ?? prevBeat?.fovEnd ?? prevBeat?.fov ?? 58;
    const endFov = activeBeat.fovEnd ?? startFov;
    const desiredFov = THREE.MathUtils.lerp(startFov, endFov, smootherstep(rawProgress));
    if (Math.abs(camera.fov - desiredFov) > 0.05) {
      camera.fov += (desiredFov - camera.fov) * Math.min(1, dtSec * 7.5);
      camera.updateProjectionMatrix();
    }

    const baseRoll = activeBeat.roll ?? 0;
    const swayRoll = Math.sin(t * 1.15) * 0.014 * swayAmp + Math.sin(t * 28.4) * 0.042 * shakeSq;
    camera.rotation.z += baseRoll + swayRoll;

    // Update live 3D Multi-Actor Choreography!
    this.updateBeatActors(activeBeat, rawProgress, dtSec, camera);

    return {
      redSurge: activeBeat.redSurge ?? 0,
      whiteFade: activeBeat.whiteFade ?? 0,
      flash: this.flashValue,
    };
  }

  private updateBeatActors(
    beat: DntuCutsceneBeat,
    rawProgress: number,
    dtSec: number,
    camera: THREE.PerspectiveCamera,
  ): void {
    if (this.actorGroups.size === 0) return;
    const tracks = beat.actors ?? [];
    const activeSlots = new Set<string>();
    const counts = new Map<DntuNpcId | DntuEntityKind, number>();

    for (const track of tracks) {
      const occ = counts.get(track.actorId) ?? 0;
      counts.set(track.actorId, occ + 1);
      const slotKey = `${track.actorId}#${occ}`;
      activeSlots.add(slotKey);
      const grp = this.actorGroups.get(slotKey);
      if (!grp) continue;
      grp.visible = true;
      this.characters?.setCutsceneActorPose(grp, track.anim);

      const u =
        track.anim === 'lunge'
          ? easeOutCubic(Math.min(1, rawProgress * 1.35))
          : track.anim === 'walk' || track.anim === 'chase'
            ? rawProgress
            : smootherstep(rawProgress);

      const x = THREE.MathUtils.lerp(track.fromPos[0], track.toPos[0], u);
      let y = THREE.MathUtils.lerp(track.fromPos[1], track.toPos[1], u);
      const z = THREE.MathUtils.lerp(track.fromPos[2], track.toPos[2], u);

      if (track.anim === 'float') {
        y += 0.08 + Math.sin(this.totalElapsed * 2.35) * 0.075;
      } else if (track.anim === 'twitch') {
        const jolt = Math.sin(this.totalElapsed * 37) > 0.65 ? (Math.random() - 0.5) * 0.06 : 0;
        grp.position.set(x + jolt, y, z - jolt);
      }

      if (track.anim !== 'twitch') {
        grp.position.set(x, y, z);
      }

      // Compute smooth target yaw (face camera, movement vector, or explicit yaw)
      const moveDx = track.toPos[0] - track.fromPos[0];
      const moveDz = track.toPos[2] - track.fromPos[2];
      let targetYaw = grp.rotation.y;

      if (track.faceCamera) {
        targetYaw = Math.atan2(camera.position.x - grp.position.x, camera.position.z - grp.position.z);
      } else if (Math.hypot(moveDx, moveDz) > 0.12) {
        targetYaw = Math.atan2(moveDx, moveDz);
      } else if (typeof track.yaw === 'number') {
        targetYaw = track.yaw;
      }

      const yawDiff = normalizeAngleRad(targetYaw - grp.rotation.y);
      grp.rotation.y += yawDiff * Math.min(1, dtSec * 10);
    }

    // Hide prewarmed actors that aren't in the current beat
    for (const [slotKey, grp] of this.actorGroups.entries()) {
      if (!activeSlots.has(slotKey)) {
        grp.visible = false;
      }
    }
  }
}
