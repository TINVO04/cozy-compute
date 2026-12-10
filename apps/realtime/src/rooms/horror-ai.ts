import {
  HORROR_CONFIG,
  HORROR_CORNER_PEEKS,
  HORROR_F2_ROOMS,
  HORROR_F3_ROOMS,
  HORROR_FLOORS,
  HORROR_FLOOR_ELEVATION,
  createHorrorRng,
  findHorrorRoomForPoint,
  getHorrorDoor,
  getHorrorHideSpot,
  horrorInSafeZone,
  horrorLineOfSight,
  horrorPath,
  type HorrorCompassSnapshot,
  type HorrorCompassState,
  type HorrorCornerPeekDef,
  type HorrorFloor,
  type HorrorMonsterSnapshot,
  type HorrorMonsterState,
  type HorrorRoomZoneDef,
  type HorrorStatueSnapshot,
} from '@cozy/game-data';

export interface HorrorAiPlayerView {
  sessionId: string;
  floor: HorrorFloor;
  x: number;
  z: number;
  yaw: number;
  crouching: boolean;
  sprinting?: boolean;
  moving?: boolean;
  flashlightOn: boolean;
  hidingSpotId: string | null;
  safeUntilMs: number;
  caught: boolean;
}

export interface HorrorNoiseEvent {
  floor: HorrorFloor;
  x: number;
  z: number;
  radius: number;
  atMs: number;
  kind: string;
}

export interface MonsterTickOutcome {
  caughtSessionId: string | null;
  forcedOpenDoorId: string | null;
  poundingDoorId: string | null;
  poundingUntilMs: number;
  brokenBoltDoorId: string | null;
  spottedPlayer: boolean;
  peekFled: boolean;
  compassAlarm: boolean;
  redSurgeStarted: 'WARNING' | 'ACTIVE' | null;
  enteredSearch: boolean;
  footstepEmitted: boolean;
}

function normalizeAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

/**
 * Authoritative SINGLE-ENTITY AI for "Quỷ Mắt Đỏ" (Red-Eyed Demon) across Floors 1..4:
 * - Floor 1: ZERO chase/catch! Only psychological Corner-Peek & Flee around doorways/corners.
 * - Floor 2: Dormant during normal gameplay (Doppelgänger observation trial & plot twist owns Floor 2!).
 *            When ENRAGED (Seal Descent from Floor 4 -> WC 2), actively hunts & smashes bolted doors.
 * - Floor 3: Relocated Brass Compass 5-Second Room Warning + Bolted Door Pounding ("rầm rầm") +
 *            Blood-Red Surge Waves (3s warning -> 8s crimson wash; flashlight/running exposes you!).
 * - Floor 4: Final Moonlight Rooftop Chase to the Escape Ladder / Enraged Descent.
 */
export class HorrorAiEngine {
  private readonly rng: () => number;

  // Single Monster ("Quỷ Mắt Đỏ")
  public floor: HorrorFloor = 1;
  public x = 1.05;
  public z = 6.72;
  public yaw = 0;
  public state: HorrorMonsterState = 'DORMANT';
  public currentSpeed = 0;

  private path: Array<{ x: number; z: number }> = [];
  private patrolIndex = 0;
  private workUntilMs = 0;
  private searchUntilMs = 0;
  private doorDelayUntilMs = 0;
  private pendingDoorId: string | null = null;
  private lastKnownTarget: { x: number; z: number } | null = null;
  private sawPlayerHideSpotId: string | null = null;
  private checkedHideSpots = new Set<string>();
  private lastProgressPos = { x: 1.05, z: 6.72 };
  private lastProgressAtMs = 0;
  private lastStepAtMs = 0;
  private lastPathComputeAtMs = 0;

  // Floor 1 Distant Watch-and-Flee state (ZERO chasing, ZERO approaching — watches motionless from >=4.8m & bolts away on sight!)
  private activePeek: HorrorCornerPeekDef | null = null;
  private lastPeekId: string | null = null;
  private f1PeekCount = 0;
  private peekCooldownUntilMs = 0;
  private peekTimeoutAtMs = 0;
  private fleeUntilMs = 0;
  private fleeTargetX = 0.96;
  private fleeTargetZ = 4.35;

  // Floor 3 Relocated Brass Compass 5-Second Room Hunt & Pounding state
  public compassState: HorrorCompassState = 'CALM';
  public compassTargetRoom: HorrorRoomZoneDef | null = null;
  public compassPhaseUntilMs = 0;
  public poundingDoorId: string | null = null;
  private nextPoundPulseAtMs = 0;

  // Floor 3 Blood-Red Surge Waves + Bolted Door Pounding state
  public redSurgeState: 'NONE' | 'WARNING' | 'ACTIVE' = 'NONE';
  public redSurgePhaseUntilMs = 0;
  private f3BoltPoundDoorId: string | null = null;
  private f3BoltPoundUntilMs = 0;
  private f3Initialized = false;

  // Enraged Seal Descent state (triggered after Uncle Ba's call on Floor 4!)
  public enragedMode = false;
  private nextEnragedSenseAtMs = 0;

  constructor(seed: number) {
    this.rng = createHorrorRng(seed ^ 0x1b873593);
  }

  private randRange(min: number, max: number): number {
    return min + this.rng() * (max - min);
  }

  /** Floor 1: purely dormant until player triggers a rare distant Watch-and-Flee sighting. */
  public enterFloor1PeekMode(nowMs: number): void {
    this.floor = 1;
    this.state = 'DORMANT';
    this.currentSpeed = 0;
    this.path = [];
    this.activePeek = null;
    this.peekCooldownUntilMs = nowMs + HORROR_CONFIG.haunts.f1PeekInitialGraceMs;
  }

  /**
   * Queues an upcoming Floor 1 distant observation sighting (e.g. right after flipping the breaker or reading email)
   * without resetting the per-run cap or allowing close spawns.
   */
  public requestDistantFloor1Peek(nowMs: number, delayMs = 2_400): void {
    if (this.floor !== 1 || this.state !== 'DORMANT') return;
    if (this.f1PeekCount >= HORROR_CONFIG.haunts.f1PeekMaxPerRun) return;
    this.peekCooldownUntilMs = Math.min(this.peekCooldownUntilMs, nowMs + Math.max(0, delayMs));
  }

  /** Floor 2: stays dormant during normal play so the Doppelgänger Observation Trial & Plot Twist play cleanly. */
  public enterFloor2DoppelgangerMode(): void {
    this.floor = 2;
    this.state = 'DORMANT';
    this.currentSpeed = 0;
    this.path = [];
    this.poundingDoorId = null;
    this.compassState = 'CALM';
    this.compassTargetRoom = null;
    this.compassPhaseUntilMs = 0;
  }

  /** Floor 3: arms the relocated Brass Compass 5-Second Room Warning cycle + Blood-Red Surge waves. */
  public enterFloor3CompassMode(nowMs: number): void {
    this.floor = 3;
    this.state = 'DORMANT';
    this.currentSpeed = 0;
    this.path = [];
    this.poundingDoorId = null;
    this.f3BoltPoundDoorId = null;
    this.f3BoltPoundUntilMs = 0;
    this.compassState = 'CALM';
    this.compassTargetRoom = null;
    this.compassPhaseUntilMs =
      nowMs +
      (this.f3Initialized
        ? this.randRange(HORROR_CONFIG.compass.calmMinMs, HORROR_CONFIG.compass.calmMaxMs)
        : HORROR_CONFIG.compass.firstWarningMs);
    this.redSurgeState = 'NONE';
    this.redSurgePhaseUntilMs =
      nowMs +
      (this.f3Initialized
        ? this.randRange(
            HORROR_CONFIG.floor3.redSurgeIntervalMinMs,
            HORROR_CONFIG.floor3.redSurgeIntervalMaxMs,
          )
        : HORROR_CONFIG.floor3.firstSurgeMs);
    this.f3Initialized = true;
  }

  /** Activates Enraged Descent: relentless pursuit across Floors 4 -> 3 -> 2 toward WC 2! */
  public enterEnragedSealDescent(
    floor: HorrorFloor,
    nowMs: number,
    spawnOverride?: { x: number; z: number },
  ): void {
    this.enragedMode = true;
    this.nextEnragedSenseAtMs = nowMs + 1_200;
    this.compassState = 'INTERFERENCE';
    this.compassTargetRoom = null;
    this.poundingDoorId = null;
    this.f3BoltPoundDoorId = null;
    this.f3BoltPoundUntilMs = 0;
    const targetFloor: HorrorFloor = floor === 1 ? 2 : floor;
    this.floor = targetFloor;

    const pts = HORROR_FLOORS[targetFloor].patrolPoints;
    if (spawnOverride) {
      this.x = spawnOverride.x;
      this.z = spawnOverride.z;
    } else if (pts.length > 0) {
      // Spawn at a far patrol point so the player has a tense headstart rather than instant spawn-camp!
      const cp = HORROR_FLOORS[targetFloor].checkpointSpawn;
      let far = pts[0]!;
      let maxD = -1;
      for (const pt of pts) {
        const d = Math.hypot(pt.x - cp.x, pt.z - cp.z);
        if (d > maxD) {
          maxD = d;
          far = pt;
        }
      }
      this.x = far.x;
      this.z = far.z;
    }
    this.state = 'CHASE';
    this.path = [];
    this.lastKnownTarget = null;
    this.sawPlayerHideSpotId = null;
    this.checkedHideSpots.clear();
    this.doorDelayUntilMs = 0;
    this.pendingDoorId = null;
    this.lastProgressPos = { x: this.x, z: this.z };
    this.lastProgressAtMs = nowMs;
  }

  /** Floor 3 & Floor 4 active stalking/chasing wake-up (or Floor 2 when Enraged!). */
  public wakeOnFloor(floor: HorrorFloor, nowMs: number, spawnOverride?: { x: number; z: number }): void {
    if (this.enragedMode && floor >= 2) {
      this.enterEnragedSealDescent(floor, nowMs, spawnOverride);
      return;
    }
    if (floor === 1) {
      this.enterFloor1PeekMode(nowMs);
      return;
    }
    if (floor === 2) {
      this.enterFloor2DoppelgangerMode();
      return;
    }
    if (floor === 3 && !spawnOverride) {
      this.enterFloor3CompassMode(nowMs);
      return;
    }

    this.floor = floor;
    this.poundingDoorId = null;
    this.f3BoltPoundDoorId = null;
    this.f3BoltPoundUntilMs = 0;
    const pts = HORROR_FLOORS[floor].patrolPoints;
    if (spawnOverride) {
      this.x = spawnOverride.x;
      this.z = spawnOverride.z;
    } else if (pts.length > 0) {
      const cp = HORROR_FLOORS[floor].checkpointSpawn;
      let far = pts[0]!;
      let maxD = -1;
      for (const pt of pts) {
        const d = Math.hypot(pt.x - cp.x, pt.z - cp.z);
        if (d > maxD) {
          maxD = d;
          far = pt;
        }
      }
      this.x = far.x;
      this.z = far.z;
    }
    this.state = floor === 4 ? 'CHASE' : 'PATROL';
    this.path = [];
    this.lastKnownTarget = null;
    this.sawPlayerHideSpotId = null;
    this.checkedHideSpots.clear();
    this.doorDelayUntilMs = 0;
    this.pendingDoorId = null;
    this.lastProgressPos = { x: this.x, z: this.z };
    this.lastProgressAtMs = nowMs;

    if (floor === 3) {
      this.redSurgeState = 'NONE';
      this.redSurgePhaseUntilMs =
        nowMs +
        (this.f3Initialized
          ? this.randRange(
              HORROR_CONFIG.floor3.redSurgeIntervalMinMs,
              HORROR_CONFIG.floor3.redSurgeIntervalMaxMs,
            )
          : HORROR_CONFIG.floor3.firstSurgeMs);
      this.f3Initialized = true;
    }
  }

  public resetFarFromCheckpoint(floor: HorrorFloor, nowMs: number): void {
    this.wakeOnFloor(floor, nowMs);
  }

  /** Resumes hunting after downing one player in Co-op so remaining teammates stay under pressure. */
  public resumeAfterCoopDown(nowMs: number): void {
    if (this.enragedMode && this.floor >= 2) {
      this.enterEnragedSealDescent(this.floor, nowMs);
      return;
    }
    if (this.floor === 2) {
      this.enterFloor2DoppelgangerMode();
      return;
    }
    if (this.floor === 3) {
      this.enterFloor3CompassMode(nowMs);
      return;
    }
    this.state = this.floor === 4 ? 'CHASE' : 'PATROL';
    this.path = [];
    this.lastKnownTarget = null;
    this.sawPlayerHideSpotId = null;
    this.f3BoltPoundDoorId = null;
    this.poundingDoorId = null;
    this.lastProgressAtMs = nowMs;
  }

  public hearNoise(noise: HorrorNoiseEvent, nowMs: number): void {
    // Floor 1 has ZERO chasing; Floor 2 is Doppelgänger-only unless Enraged!
    if (this.floor < 2 || (this.floor === 2 && !this.enragedMode)) return;
    if (this.floor === 3 && !this.enragedMode) {
      // Loud Floor 3 noises (e.g. shutting down a Cursed Server or Keypad alarm) accelerate the next Brass Compass warning!
      if (noise.floor === 3 && noise.radius >= 12 && this.compassState === 'CALM') {
        this.compassPhaseUntilMs = Math.min(this.compassPhaseUntilMs || nowMs + 2_200, nowMs + 2_200);
      }
      return;
    }
    if (
      this.state === 'DORMANT' ||
      this.state === 'CATCH' ||
      this.state === 'CHASE' ||
      this.state === 'POUNDING'
    ) {
      return;
    }
    if (noise.floor !== this.floor) return;
    const dist = Math.hypot(noise.x - this.x, noise.z - this.z);
    if (dist > noise.radius) return;
    this.lastKnownTarget = { x: noise.x, z: noise.z };
    this.state = 'INVESTIGATE';
    this.path = [];
    this.lastPathComputeAtMs = 0;
    this.lastProgressAtMs = nowMs;
  }

  public nudgeToward(targetX: number, targetZ: number, closedDoors: ReadonlySet<string>): void {
    if (this.floor < 3) return;
    if (this.state !== 'PATROL' && this.state !== 'WORK') return;
    const pts = HORROR_FLOORS[this.floor].patrolPoints;
    let best = pts[0];
    let bestDist = Infinity;
    for (const pt of pts) {
      const d = Math.hypot(pt.x - targetX, pt.z - targetZ);
      if (d > 2.5 && d < bestDist) {
        bestDist = d;
        best = pt;
      }
    }
    if (best) {
      this.state = 'PATROL';
      this.path = horrorPath(this.floor, this.x, this.z, best.x, best.z, {
        closedDoorIds: closedDoors,
        allowClosedDoors: true,
        avoidSafeZones: true,
      });
    }
  }

  /** Checks if Red-Eyed Demon sees player based on vision cone, light/posture range, and LOS. */
  public canSeePlayer(player: HorrorAiPlayerView, closedDoors: ReadonlySet<string>, nowMs: number): boolean {
    if (player.floor !== this.floor || player.caught) return false;
    if (player.hidingSpotId) return false;
    if (nowMs < player.safeUntilMs) return false;
    if (horrorInSafeZone(this.floor, player.x, player.z)) return false;

    const dx = player.x - this.x;
    const dz = player.z - this.z;
    const dist = Math.hypot(dx, dz);

    let maxRange: number = this.enragedMode
      ? HORROR_CONFIG.sealDescent.enragedVisionRange
      : HORROR_CONFIG.monster.visionRange;
    if (player.flashlightOn) {
      maxRange = Math.max(maxRange, HORROR_CONFIG.monster.visionRangeFlashlight);
    } else if (player.crouching) {
      maxRange = this.enragedMode
        ? HORROR_CONFIG.monster.visionRangeCrouchDark * 1.45
        : HORROR_CONFIG.monster.visionRangeCrouchDark;
    }
    if (dist > maxRange) return false;

    if (dist > 1.8) {
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const dot = (dx * fwdX + dz * fwdZ) / Math.max(1e-5, dist);
      const coneDeg = this.enragedMode
        ? HORROR_CONFIG.sealDescent.enragedVisionAngleDeg
        : HORROR_CONFIG.monster.visionAngleDeg;
      const halfConeRad = (coneDeg * 0.5 * Math.PI) / 180;
      if (dot < Math.cos(halfConeRad)) return false;
    }

    return horrorLineOfSight(this.floor, this.x, this.z, player.x, player.z, {
      targetCrouching: player.crouching,
      closedDoorIds: closedDoors,
    });
  }

  public onPlayerEnteredHideSpot(
    player: HorrorAiPlayerView,
    spotId: string,
    closedDoors: ReadonlySet<string>,
    nowMs: number,
  ): void {
    if (this.floor < 3) return;
    const tempView = { ...player, hidingSpotId: null };
    if (this.state === 'CHASE' || this.canSeePlayer(tempView, closedDoors, nowMs)) {
      this.sawPlayerHideSpotId = spotId;
    }
  }

  private selectTarget(
    players: ReadonlyMap<string, HorrorAiPlayerView>,
    closedDoors: ReadonlySet<string>,
    nowMs: number,
  ): HorrorAiPlayerView | null {
    let bestVisible: HorrorAiPlayerView | null = null;
    let bestVisibleDist = Infinity;
    let bestAny: HorrorAiPlayerView | null = null;
    let bestAnyDist = Infinity;

    for (const p of players.values()) {
      if (p.caught || p.floor !== this.floor) continue;
      const d = Math.hypot(p.x - this.x, p.z - this.z);
      if (this.canSeePlayer(p, closedDoors, nowMs) && d < bestVisibleDist) {
        bestVisibleDist = d;
        bestVisible = p;
      }
      if (d < bestAnyDist) {
        bestAnyDist = d;
        bestAny = p;
      }
    }
    return bestVisible ?? bestAny;
  }

  public tick(params: {
    dtSec: number;
    nowMs: number;
    players: ReadonlyMap<string, HorrorAiPlayerView>;
    closedDoors: ReadonlySet<string>;
    boltedDoors?: ReadonlySet<string>;
    blackoutActive: boolean;
    roofChaseActive: boolean;
    speedMultiplier?: number;
  }): MonsterTickOutcome {
    const { dtSec, nowMs, players, closedDoors, roofChaseActive } = params;
    const boltedDoors = params.boltedDoors ?? new Set<string>();
    const speedMult = Math.max(0.8, Math.min(1.3, params.speedMultiplier ?? 1));
    const outcome: MonsterTickOutcome = {
      caughtSessionId: null,
      forcedOpenDoorId: null,
      poundingDoorId: null,
      poundingUntilMs: 0,
      brokenBoltDoorId: null,
      spottedPlayer: false,
      peekFled: false,
      compassAlarm: false,
      redSurgeStarted: null,
      enteredSearch: false,
      footstepEmitted: false,
    };

    if (this.state === 'CATCH') {
      this.currentSpeed = 0;
      return outcome;
    }

    // =========================================================================
    // FLOOR 1: ZERO CHASE! Pure Corner-Peek & Flee psychological horror
    // =========================================================================
    if (this.floor === 1) {
      this.tickFloor1CornerPeek(dtSec, nowMs, players, closedDoors, outcome);
      return outcome;
    }

    // =========================================================================
    // FLOOR 2 (NORMAL): DORMANT — Doppelgänger Observation & Plot Twist owns Floor 2!
    // =========================================================================
    if (this.floor === 2 && !this.enragedMode) {
      this.state = 'DORMANT';
      this.currentSpeed = 0;
      return outcome;
    }

    // =========================================================================
    // FLOOR 3 (NORMAL): RELOCATED BRASS COMPASS 5s WARNING + POUNDING + BLOOD-RED SURGE
    // =========================================================================
    if (this.floor === 3 && !this.enragedMode) {
      this.tickFloor3RedSurge(nowMs, players, boltedDoors, outcome);
      this.tickFloor3CompassHunt(dtSec, nowMs, players, closedDoors, boltedDoors, speedMult, outcome);
      return outcome;
    }

    // =========================================================================
    // FLOOR 4 (AND ENRAGED FLOOR 2/3/4): ACTIVE PURSUIT + BOLT SMASHING
    // =========================================================================
    if (this.floor === 3) {
      this.tickFloor3RedSurge(nowMs, players, boltedDoors, outcome);
    }

    if (this.state === 'DORMANT') {
      this.currentSpeed = 0;
      return outcome;
    }

    // Floor 3 (or Enraged Floor 2) active pounding on a bolted room door!
    if (
      (this.floor === 3 || (this.floor === 2 && this.enragedMode)) &&
      this.state === 'POUNDING' &&
      this.f3BoltPoundDoorId
    ) {
      this.currentSpeed = 0;
      const doorDef = getHorrorDoor(this.f3BoltPoundDoorId);
      const stillBolted = boltedDoors.has(this.f3BoltPoundDoorId);
      if (!stillBolted || !doorDef) {
        // Player unbolted/opened door early -> immediate CHASE!
        this.f3BoltPoundDoorId = null;
        this.poundingDoorId = null;
        this.state = 'CHASE';
        this.path = [];
      } else {
        this.yaw = normalizeAngle(Math.atan2(-(doorDef.x - this.x), -(doorDef.z - this.z)));
        if (nowMs >= this.nextPoundPulseAtMs) {
          this.nextPoundPulseAtMs = nowMs + (this.enragedMode ? 880 : HORROR_CONFIG.compass.poundIntervalMs);
          outcome.poundingDoorId = this.f3BoltPoundDoorId;
          outcome.poundingUntilMs = nowMs + 1_150;
        }
        if (nowMs >= this.f3BoltPoundUntilMs) {
          // Demon breaks the bolt!
          outcome.brokenBoltDoorId = this.f3BoltPoundDoorId;
          this.f3BoltPoundDoorId = null;
          this.poundingDoorId = null;
          this.state = this.enragedMode ? 'CHASE' : 'SEARCH';
          this.searchUntilMs = nowMs + HORROR_CONFIG.monster.searchMs;
          this.path = [];
        }
        return outcome;
      }
    }

    const target = this.selectTarget(players, closedDoors, nowMs);

    // Enraged Seal Descent: Demon senses the Talisman holder every ~2.6s and relentlessly tracks them!
    if (
      this.enragedMode &&
      target &&
      !target.hidingSpotId &&
      nowMs >= target.safeUntilMs &&
      nowMs >= this.nextEnragedSenseAtMs
    ) {
      this.nextEnragedSenseAtMs = nowMs + 2_600;
      this.lastKnownTarget = { x: target.x, z: target.z };
      if (this.state !== 'CHASE' && this.state !== 'POUNDING') {
        this.state = 'CHASE';
        outcome.spottedPlayer = true;
      }
    }

    // Rooftop chase (Floor 4)
    if (this.floor === 4 && (roofChaseActive || this.enragedMode) && target && nowMs >= target.safeUntilMs) {
      this.state = 'CHASE';
      this.lastKnownTarget = { x: target.x, z: target.z };
    }

    // Vision check against active player
    const seesTarget =
      target !== null &&
      (this.floor === 4
        ? (roofChaseActive || this.enragedMode) && nowMs >= target.safeUntilMs
        : this.canSeePlayer(target, closedDoors, nowMs));

    if (seesTarget && target) {
      if (this.state !== 'CHASE') {
        outcome.spottedPlayer = true;
      }
      this.state = 'CHASE';
      this.lastKnownTarget = { x: target.x, z: target.z };
      this.checkedHideSpots.clear();
    }

    // Standard unbolted closed door opening delay (faster when enraged!)
    if (this.pendingDoorId) {
      if (
        boltedDoors.has(this.pendingDoorId) &&
        (this.floor === 3 || (this.floor === 2 && this.enragedMode))
      ) {
        this.startFloor3BoltPound(this.pendingDoorId, nowMs, outcome);
        this.pendingDoorId = null;
        return outcome;
      }
      if (nowMs < this.doorDelayUntilMs) {
        this.currentSpeed = 0;
        return outcome;
      }
      outcome.forcedOpenDoorId = this.pendingDoorId;
      this.pendingDoorId = null;
    }

    const layout = HORROR_FLOORS[this.floor];
    const surgeBoost = this.floor === 3 && this.redSurgeState === 'ACTIVE' ? 1.12 : 1.0;
    const enragedBoost = this.enragedMode ? HORROR_CONFIG.sealDescent.enragedSpeedMult : 1.0;
    const baseChaseSpeed =
      this.floor === 4 ? HORROR_CONFIG.monster.chaseSpeedRoof : HORROR_CONFIG.monster.chaseSpeedFloor2;
    const chaseSpeed = baseChaseSpeed * speedMult * surgeBoost * enragedBoost;
    const patrolSpeed = HORROR_CONFIG.monster.patrolSpeed * speedMult * (this.enragedMode ? 1.25 : 1.0);

    switch (this.state) {
      case 'WORK': {
        this.currentSpeed = 0;
        if (nowMs >= this.workUntilMs) {
          this.state = 'PATROL';
          this.path = [];
        }
        return outcome;
      }

      case 'PATROL': {
        if (this.path.length === 0 && layout.patrolPoints.length > 0) {
          this.patrolIndex = (this.patrolIndex + 1) % layout.patrolPoints.length;
          const pt = layout.patrolPoints[this.patrolIndex]!;
          this.path = horrorPath(this.floor, this.x, this.z, pt.x, pt.z, {
            closedDoorIds: closedDoors,
            allowClosedDoors: true,
            avoidSafeZones: true,
          });
        }
        this.moveAlongPath(patrolSpeed, dtSec, nowMs, closedDoors, boltedDoors, outcome);
        if (this.path.length === 0) {
          const pt = layout.patrolPoints[this.patrolIndex];
          if (pt?.isDeskWork) {
            this.state = 'WORK';
            this.workUntilMs = nowMs + HORROR_CONFIG.monster.workDurationMs;
            if (typeof pt.lookYaw === 'number') this.yaw = pt.lookYaw;
          }
        }
        break;
      }

      case 'INVESTIGATE': {
        if (!this.lastKnownTarget) {
          this.state = 'PATROL';
          break;
        }
        if (this.path.length === 0) {
          this.path = horrorPath(this.floor, this.x, this.z, this.lastKnownTarget.x, this.lastKnownTarget.z, {
            closedDoorIds: closedDoors,
            allowClosedDoors: true,
            avoidSafeZones: true,
          });
        }
        this.moveAlongPath(patrolSpeed * 1.28, dtSec, nowMs, closedDoors, boltedDoors, outcome);
        if (this.path.length === 0) {
          this.lastKnownTarget = null;
          this.state = 'SEARCH';
          this.searchUntilMs = nowMs + HORROR_CONFIG.monster.searchMs * 0.6;
          outcome.enteredSearch = true;
        }
        break;
      }

      case 'CHASE': {
        if (
          target &&
          (seesTarget ||
            (this.floor === 3 && this.redSurgeState === 'ACTIVE' && this.lastKnownTarget) ||
            (this.enragedMode && this.lastKnownTarget))
        ) {
          const d = Math.hypot(target.x - this.x, target.z - this.z);
          if (
            d <= HORROR_CONFIG.monster.catchRadius &&
            !target.hidingSpotId &&
            nowMs >= target.safeUntilMs &&
            (!horrorInSafeZone(this.floor, target.x, target.z) || this.enragedMode) &&
            horrorLineOfSight(this.floor, this.x, this.z, target.x, target.z, { closedDoorIds: closedDoors })
          ) {
            this.state = 'CATCH';
            this.currentSpeed = 0;
            outcome.caughtSessionId = target.sessionId;
            return outcome;
          }
          const goalX = seesTarget ? target.x : (this.lastKnownTarget?.x ?? target.x);
          const goalZ = seesTarget ? target.z : (this.lastKnownTarget?.z ?? target.z);
          if (nowMs - this.lastPathComputeAtMs >= 320 || this.path.length === 0) {
            this.lastPathComputeAtMs = nowMs;
            this.path = horrorPath(this.floor, this.x, this.z, goalX, goalZ, {
              closedDoorIds: closedDoors,
              allowClosedDoors: true,
              avoidSafeZones: this.floor !== 4 && !this.enragedMode,
            });
          }
          this.moveAlongPath(chaseSpeed, dtSec, nowMs, closedDoors, boltedDoors, outcome);
        } else if (this.lastKnownTarget) {
          if (this.path.length === 0) {
            this.path = horrorPath(
              this.floor,
              this.x,
              this.z,
              this.lastKnownTarget.x,
              this.lastKnownTarget.z,
              {
                closedDoorIds: closedDoors,
                allowClosedDoors: true,
                avoidSafeZones: true,
              },
            );
          }
          this.moveAlongPath(chaseSpeed * 0.92, dtSec, nowMs, closedDoors, boltedDoors, outcome);
          if (this.path.length === 0) {
            this.state = 'SEARCH';
            this.searchUntilMs = nowMs + HORROR_CONFIG.monster.searchMs;
            outcome.enteredSearch = true;
          }
        } else {
          this.state = 'PATROL';
        }
        break;
      }

      case 'SEARCH': {
        for (const p of players.values()) {
          if (p.caught || p.floor !== this.floor || !p.hidingSpotId || nowMs < p.safeUntilMs) continue;
          const spot = getHorrorHideSpot(p.hidingSpotId);
          if (!spot || spot.floor !== this.floor) continue;
          const distSpot = Math.hypot(spot.standX - this.x, spot.standZ - this.z);
          if (this.sawPlayerHideSpotId === spot.id) {
            if (distSpot <= 1.25) {
              this.state = 'CATCH';
              this.currentSpeed = 0;
              this.sawPlayerHideSpotId = null;
              outcome.caughtSessionId = p.sessionId;
              return outcome;
            }
            if (this.path.length === 0) {
              this.path = horrorPath(this.floor, this.x, this.z, spot.standX, spot.standZ, {
                closedDoorIds: closedDoors,
                allowClosedDoors: true,
                avoidSafeZones: true,
              });
            }
          } else if (distSpot <= 2.4 && !this.checkedHideSpots.has(spot.id)) {
            this.checkedHideSpots.add(spot.id);
            if (this.rng() < HORROR_CONFIG.monster.hideCheckChance) {
              this.state = 'CATCH';
              this.currentSpeed = 0;
              outcome.caughtSessionId = p.sessionId;
              return outcome;
            }
          }
        }

        if (this.path.length === 0) {
          const nearby = layout.patrolPoints.filter((pt) => Math.hypot(pt.x - this.x, pt.z - this.z) <= 6.5);
          const pick = nearby[Math.floor(this.rng() * nearby.length)] ?? layout.patrolPoints[0];
          if (pick) {
            this.path = horrorPath(this.floor, this.x, this.z, pick.x, pick.z, {
              closedDoorIds: closedDoors,
              allowClosedDoors: true,
              avoidSafeZones: true,
            });
          }
        }
        this.moveAlongPath(patrolSpeed * 1.1, dtSec, nowMs, closedDoors, boltedDoors, outcome);
        if (nowMs >= this.searchUntilMs) {
          this.sawPlayerHideSpotId = null;
          this.lastKnownTarget = null;
          this.state = 'PATROL';
          this.path = [];
        }
        break;
      }

      case 'RESET': {
        this.resetFarFromCheckpoint(this.floor, nowMs);
        break;
      }

      default:
        break;
    }

    // Stuck watchdog
    const movedSince = Math.hypot(this.x - this.lastProgressPos.x, this.z - this.lastProgressPos.z);
    if (movedSince > 0.25) {
      this.lastProgressPos = { x: this.x, z: this.z };
      this.lastProgressAtMs = nowMs;
    } else if (
      nowMs - this.lastProgressAtMs > HORROR_CONFIG.monster.stuckResetMs &&
      this.state !== 'WORK' &&
      this.state !== 'POUNDING'
    ) {
      const fallback =
        layout.patrolPoints.find(
          (pt) =>
            !target ||
            !horrorLineOfSight(this.floor, target.x, target.z, pt.x, pt.z, { closedDoorIds: closedDoors }),
        ) ?? layout.patrolPoints[0];
      if (fallback) {
        this.x = fallback.x;
        this.z = fallback.z;
        this.path = [];
        this.lastProgressPos = { x: this.x, z: this.z };
        this.lastProgressAtMs = nowMs;
      }
    }

    return outcome;
  }

  // ---------------------------------------------------------------------------
  // FLOOR 1: DISTANT WATCH & FLEE-ON-SIGHT (ZERO chasing, ZERO approaching!)
  // Watches motionless from afar (>= 4.8m); NEVER steps closer when you turn away;
  // immediately bolts AWAY behind cover the instant you look at her or step within 4.2m.
  // ---------------------------------------------------------------------------
  private pickSafeFloor1FleeTarget(
    peek: HorrorCornerPeekDef,
    nearestPlayer: HorrorAiPlayerView,
  ): { x: number; z: number } {
    const curDist = Math.hypot(this.x - nearestPlayer.x, this.z - nearestPlayer.z);
    const defaultDist = Math.hypot(peek.fleeX - nearestPlayer.x, peek.fleeZ - nearestPlayer.z);
    if (defaultDist > curDist + 0.25) {
      return { x: peek.fleeX, z: peek.fleeZ };
    }
    // Fallback strictly AWAY from the nearest player along the escape vector
    const awayX = this.x - nearestPlayer.x;
    const awayZ = this.z - nearestPlayer.z;
    const len = Math.max(1e-4, Math.hypot(awayX, awayZ));
    const ux = awayX / len;
    const uz = awayZ / len;
    return {
      x: Math.max(0.35, Math.min(4.65, this.x + ux * 2.4)),
      z: Math.max(0.35, Math.min(14.45, this.z + uz * 2.4)),
    };
  }

  private tickFloor1CornerPeek(
    dtSec: number,
    nowMs: number,
    players: ReadonlyMap<string, HorrorAiPlayerView>,
    closedDoors: ReadonlySet<string>,
    outcome: MonsterTickOutcome,
  ): void {
    const f1Players = Array.from(players.values()).filter((p) => !p.caught && p.floor === 1);
    if (f1Players.length === 0) {
      this.state = 'DORMANT';
      this.activePeek = null;
      this.currentSpeed = 0;
      return;
    }

    const minDist = HORROR_CONFIG.haunts.f1PeekMinDist;
    const maxDist = HORROR_CONFIG.haunts.f1PeekMaxDist;
    const retreatDist = HORROR_CONFIG.haunts.f1PeekRetreatDist;
    const spotFovCos = Math.cos((HORROR_CONFIG.haunts.f1PeekSpotFovDeg * Math.PI) / 180);
    const spawnDeadCenterCos = Math.cos((42 * Math.PI) / 180);

    if (this.state === 'DORMANT') {
      this.currentSpeed = 0;
      if (this.f1PeekCount >= HORROR_CONFIG.haunts.f1PeekMaxPerRun) return;
      if (nowMs < this.peekCooldownUntilMs) return;

      for (const peek of HORROR_CORNER_PEEKS) {
        if (peek.id === this.lastPeekId && HORROR_CORNER_PEEKS.length > 1) continue;

        // Every Floor 1 player MUST stay strictly outside the distant standoff minimum (never spawn close!)
        const tooCloseToAnyone = f1Players.some(
          (p) => Math.hypot(p.x - peek.peekX, p.z - peek.peekZ) < minDist,
        );
        if (tooCloseToAnyone) continue;

        // Do not pop visibly out of thin air right inside anyone's center crosshair
        const inDirectCrosshair = f1Players.some((p) => {
          const dx = peek.peekX - p.x;
          const dz = peek.peekZ - p.z;
          const d = Math.hypot(dx, dz);
          if (d < 0.05 || d > maxDist) return false;
          const pFwdX = -Math.sin(p.yaw);
          const pFwdZ = -Math.cos(p.yaw);
          const dot = (dx * pFwdX + dz * pFwdZ) / d;
          return (
            dot > spawnDeadCenterCos &&
            horrorLineOfSight(1, p.x, p.z, peek.peekX, peek.peekZ, { closedDoorIds: closedDoors })
          );
        });
        if (inDirectCrosshair) continue;

        const trig = f1Players.find((p) => {
          if (
            p.x < peek.triggerMinX ||
            p.x > peek.triggerMaxX ||
            p.z < peek.triggerMinZ ||
            p.z > peek.triggerMaxZ
          ) {
            return false;
          }
          const dist = Math.hypot(p.x - peek.peekX, p.z - peek.peekZ);
          if (dist < minDist || dist > maxDist) return false;
          // Ensure fleeing destination strictly moves FURTHER away from the player
          const fleeDist = Math.hypot(p.x - peek.fleeX, p.z - peek.fleeZ);
          if (fleeDist <= dist + 0.25) return false;
          return horrorLineOfSight(1, p.x, p.z, peek.peekX, peek.peekZ, { closedDoorIds: closedDoors });
        });

        if (trig) {
          this.activePeek = peek;
          this.lastPeekId = peek.id;
          this.f1PeekCount += 1;
          this.x = peek.peekX;
          this.z = peek.peekZ;
          this.yaw = normalizeAngle(Math.atan2(-(trig.x - peek.peekX), -(trig.z - peek.peekZ)));
          this.fleeTargetX = peek.fleeX;
          this.fleeTargetZ = peek.fleeZ;
          this.state = 'PEEKING';
          this.peekTimeoutAtMs = nowMs + HORROR_CONFIG.haunts.f1PeekMaxWatchMs;
          break;
        }
      }
      return;
    }

    if (this.state === 'PEEKING' && this.activePeek) {
      // STRICT RULE: Completely stationary distant observation — NEVER creeps or walks closer!
      this.currentSpeed = 0;
      let nearest = f1Players[0]!;
      let bestD = Infinity;
      for (const p of f1Players) {
        const d = Math.hypot(p.x - this.x, p.z - this.z);
        if (d < bestD) {
          bestD = d;
          nearest = p;
        }
      }
      this.yaw = normalizeAngle(Math.atan2(-(nearest.x - this.x), -(nearest.z - this.z)));

      // Immediately flee the instant ANY player looks toward her (within 46° FOV + LOS) OR approaches within 4.2m!
      const spotted = f1Players.some((p) => {
        const dx = this.x - p.x;
        const dz = this.z - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= retreatDist) return true;
        if (dist > maxDist) return false;
        const pFwdX = -Math.sin(p.yaw);
        const pFwdZ = -Math.cos(p.yaw);
        const dot = (dx * pFwdX + dz * pFwdZ) / Math.max(1e-5, dist);
        if (dot < spotFovCos) return false;
        return horrorLineOfSight(1, p.x, p.z, this.x, this.z, { closedDoorIds: closedDoors });
      });

      if (spotted || nowMs >= this.peekTimeoutAtMs) {
        const safeTarget = this.pickSafeFloor1FleeTarget(this.activePeek, nearest);
        this.fleeTargetX = safeTarget.x;
        this.fleeTargetZ = safeTarget.z;
        this.state = 'FLEEING';
        this.fleeUntilMs = nowMs + 1_450;
        if (spotted) {
          outcome.peekFled = true;
        }
      }
      return;
    }

    if (this.state === 'FLEEING' && this.activePeek) {
      const dx = this.fleeTargetX - this.x;
      const dz = this.fleeTargetZ - this.z;
      const dist = Math.hypot(dx, dz);
      const fleeSpeed = HORROR_CONFIG.haunts.f1PeekFleeSpeed;
      if (dist < 0.22 || nowMs >= this.fleeUntilMs) {
        this.state = 'DORMANT';
        this.activePeek = null;
        this.currentSpeed = 0;
        this.peekCooldownUntilMs =
          nowMs +
          this.randRange(HORROR_CONFIG.haunts.f1PeekCooldownMinMs, HORROR_CONFIG.haunts.f1PeekCooldownMaxMs);
        return;
      }
      const step = Math.min(dist, fleeSpeed * dtSec);
      this.x += (dx / dist) * step;
      this.z += (dz / dist) * step;
      this.yaw = normalizeAngle(Math.atan2(-dx, -dz));
      this.currentSpeed = fleeSpeed;
    }
  }

  // ---------------------------------------------------------------------------
  // FLOOR 3: RELOCATED BRASS COMPASS 5-SECOND WARNING + DOOR POUNDING ("rầm rầm")
  // ---------------------------------------------------------------------------
  private tickFloor3CompassHunt(
    dtSec: number,
    nowMs: number,
    players: ReadonlyMap<string, HorrorAiPlayerView>,
    closedDoors: ReadonlySet<string>,
    boltedDoors: ReadonlySet<string>,
    speedMult: number,
    outcome: MonsterTickOutcome,
  ): void {
    const f3Players = Array.from(players.values()).filter((p) => !p.caught && p.floor === 3);
    if (f3Players.length === 0) {
      this.state = 'DORMANT';
      this.compassState = 'CALM';
      this.poundingDoorId = null;
      this.currentSpeed = 0;
      return;
    }

    if (this.compassState === 'CALM') {
      this.state = 'DORMANT';
      this.currentSpeed = 0;
      this.poundingDoorId = null;
      if (this.compassPhaseUntilMs === 0) {
        this.compassPhaseUntilMs = nowMs + HORROR_CONFIG.compass.firstWarningMs;
      }
      if (nowMs >= this.compassPhaseUntilMs) {
        // Pick target room on Floor 3 — often targeting a room a player is inside so they MUST sprint out in 5s!
        const occupiedRooms = f3Players
          .map((p) => findHorrorRoomForPoint(3, p.x, p.z))
          .filter((r): r is HorrorRoomZoneDef => r !== null);
        const targetRoom =
          occupiedRooms.length > 0 && this.rng() < 0.65
            ? occupiedRooms[Math.floor(this.rng() * occupiedRooms.length)]!
            : HORROR_F3_ROOMS[Math.floor(this.rng() * HORROR_F3_ROOMS.length)]!;

        this.compassTargetRoom = targetRoom;
        this.compassState = 'WARNING';
        this.compassPhaseUntilMs = nowMs + HORROR_CONFIG.compass.warningMs;
        outcome.compassAlarm = true;
      }
      return;
    }

    if (this.compassState === 'WARNING') {
      this.state = 'DORMANT';
      this.currentSpeed = 0;
      if (nowMs >= this.compassPhaseUntilMs && this.compassTargetRoom) {
        // 5 SECONDS ARE UP! Manifest Red-Eyed Demon inside the warned Floor 3 room!
        const targetRoom = this.compassTargetRoom;
        this.x = targetRoom.demonSpawnX;
        this.z = targetRoom.demonSpawnZ;
        this.yaw = 0;

        // Check if any Floor 3 player is exposed (not safely inside a DIFFERENT bolted room / hide spot)
        const exposed = this.findExposedFloor3Player(f3Players, targetRoom.id, boltedDoors, nowMs);
        if (exposed) {
          this.compassState = 'HUNTING';
          this.state = 'CHASE';
          this.lastKnownTarget = { x: exposed.x, z: exposed.z };
          this.path = [];
          this.compassPhaseUntilMs = nowMs + HORROR_CONFIG.compass.huntMs;
          outcome.spottedPlayer = true;
        } else {
          // Every Floor 3 player fled to another room & bolted the door -> POUND THEIR DOOR RẦM RẦM!
          const safeRoom = this.findSafelyBoltedRoomF3(f3Players, targetRoom.id, boltedDoors);
          if (safeRoom) {
            this.enterFloor3DoorPounding(safeRoom, nowMs, outcome);
          } else {
            // Everyone hiding in lockers/desks outside target room -> brief patrol/search then vanish
            this.compassState = 'HUNTING';
            this.state = 'SEARCH';
            this.compassPhaseUntilMs = nowMs + 3_500;
          }
        }
      }
      return;
    }

    if (this.compassState === 'HUNTING') {
      const targetRoomId = this.compassTargetRoom?.id ?? '';
      const exposed = this.findExposedFloor3Player(f3Players, targetRoomId, boltedDoors, nowMs);

      if (!exposed) {
        // Player just dashed into a safe room & bolted the door in time! Switch straight to pounding!
        const safeRoom = this.findSafelyBoltedRoomF3(f3Players, targetRoomId, boltedDoors);
        if (safeRoom) {
          this.enterFloor3DoorPounding(safeRoom, nowMs, outcome);
          return;
        }
      } else {
        this.state = 'CHASE';
        const d = Math.hypot(exposed.x - this.x, exposed.z - this.z);
        if (
          d <= HORROR_CONFIG.monster.catchRadius + 0.12 &&
          nowMs >= exposed.safeUntilMs &&
          horrorLineOfSight(3, this.x, this.z, exposed.x, exposed.z, { closedDoorIds: closedDoors })
        ) {
          this.state = 'CATCH';
          this.currentSpeed = 0;
          outcome.caughtSessionId = exposed.sessionId;
          return;
        }
        if (nowMs - this.lastPathComputeAtMs >= 260 || this.path.length === 0) {
          this.lastPathComputeAtMs = nowMs;
          this.path = horrorPath(3, this.x, this.z, exposed.x, exposed.z, {
            closedDoorIds: closedDoors,
            allowClosedDoors: true,
            avoidSafeZones: false,
          });
        }
        const surgeBoost = this.redSurgeState === 'ACTIVE' ? 1.12 : 1.0;
        this.moveAlongPath(
          HORROR_CONFIG.monster.chaseSpeedFloor2 * 1.06 * surgeBoost * speedMult,
          dtSec,
          nowMs,
          closedDoors,
          boltedDoors,
          outcome,
        );
      }

      if (nowMs >= this.compassPhaseUntilMs) {
        this.finishFloor3Cycle(nowMs);
      }
      return;
    }

    if (this.compassState === 'POUNDING') {
      this.state = 'POUNDING';
      this.currentSpeed = 0;
      const doorId = this.poundingDoorId;
      const targetRoomId = this.compassTargetRoom?.id ?? '';

      // If player foolishly unbolts/opens the door while demon is pounding -> INSTANT CHASE!
      if (doorId && !boltedDoors.has(doorId)) {
        const exposed = this.findExposedFloor3Player(f3Players, targetRoomId, boltedDoors, nowMs);
        if (exposed) {
          this.compassState = 'HUNTING';
          this.state = 'CHASE';
          this.poundingDoorId = null;
          this.compassPhaseUntilMs = nowMs + 4_500;
          this.path = [];
          outcome.spottedPlayer = true;
          return;
        }
      }

      if (doorId && nowMs >= this.nextPoundPulseAtMs) {
        this.nextPoundPulseAtMs = nowMs + HORROR_CONFIG.compass.poundIntervalMs;
        outcome.poundingDoorId = doorId;
        outcome.poundingUntilMs = nowMs + 1_250;
      }

      if (nowMs >= this.compassPhaseUntilMs) {
        this.finishFloor3Cycle(nowMs);
      }
    }
  }

  private findExposedFloor3Player(
    f3Players: HorrorAiPlayerView[],
    demonRoomId: string,
    boltedDoors: ReadonlySet<string>,
    nowMs: number,
  ): HorrorAiPlayerView | null {
    let closest: HorrorAiPlayerView | null = null;
    let closestD = Infinity;
    for (const p of f3Players) {
      if (nowMs < p.safeUntilMs) continue;
      const pRoom = findHorrorRoomForPoint(3, p.x, p.z);
      // Safe ONLY if inside a DIFFERENT Floor 3 room whose door is bolted, OR hiding in a hide spot outside the demon's room!
      const safelyBolted = pRoom !== null && pRoom.id !== demonRoomId && boltedDoors.has(pRoom.doorId);
      const safelyHidden = p.hidingSpotId !== null && (pRoom === null || pRoom.id !== demonRoomId);
      if (safelyBolted || safelyHidden) continue;

      const d = Math.hypot(p.x - this.x, p.z - this.z);
      if (d < closestD) {
        closestD = d;
        closest = p;
      }
    }
    return closest;
  }

  private findSafelyBoltedRoomF3(
    f3Players: HorrorAiPlayerView[],
    demonRoomId: string,
    boltedDoors: ReadonlySet<string>,
  ): HorrorRoomZoneDef | null {
    for (const p of f3Players) {
      const pRoom = findHorrorRoomForPoint(3, p.x, p.z);
      if (pRoom && pRoom.id !== demonRoomId && boltedDoors.has(pRoom.doorId)) {
        return pRoom;
      }
    }
    return null;
  }

  private enterFloor3DoorPounding(
    safeRoom: HorrorRoomZoneDef,
    nowMs: number,
    outcome: MonsterTickOutcome,
  ): void {
    this.compassState = 'POUNDING';
    this.state = 'POUNDING';
    this.x = safeRoom.doorOutsideX;
    this.z = safeRoom.doorOutsideZ;
    const door = getHorrorDoor(safeRoom.doorId);
    if (door) {
      this.yaw = normalizeAngle(Math.atan2(-(door.x - this.x), -(door.z - this.z)));
    }
    this.poundingDoorId = safeRoom.doorId;
    this.compassPhaseUntilMs = nowMs + HORROR_CONFIG.compass.poundDurationMs;
    this.nextPoundPulseAtMs = nowMs + HORROR_CONFIG.compass.poundIntervalMs;
    outcome.poundingDoorId = safeRoom.doorId;
    outcome.poundingUntilMs = nowMs + 1_250;
  }

  private finishFloor3Cycle(nowMs: number): void {
    this.state = 'DORMANT';
    this.currentSpeed = 0;
    this.compassState = 'CALM';
    this.compassTargetRoom = null;
    this.poundingDoorId = null;
    this.path = [];
    this.compassPhaseUntilMs =
      nowMs + this.randRange(HORROR_CONFIG.compass.calmMinMs, HORROR_CONFIG.compass.calmMaxMs);
  }

  // ---------------------------------------------------------------------------
  // FLOOR 3: BLOOD-RED SURGE WAVES + BOLTED DOOR POUNDING (7s)
  // ---------------------------------------------------------------------------
  private tickFloor3RedSurge(
    nowMs: number,
    players: ReadonlyMap<string, HorrorAiPlayerView>,
    boltedDoors: ReadonlySet<string>,
    outcome: MonsterTickOutcome,
  ): void {
    const f3Players = Array.from(players.values()).filter((p) => !p.caught && p.floor === 3);
    if (f3Players.length === 0) {
      this.redSurgeState = 'NONE';
      return;
    }

    if (this.redSurgePhaseUntilMs === 0) {
      this.redSurgePhaseUntilMs = nowMs + 15_000;
    }

    if (this.redSurgeState === 'NONE' && nowMs >= this.redSurgePhaseUntilMs) {
      this.redSurgeState = 'WARNING';
      this.redSurgePhaseUntilMs = nowMs + HORROR_CONFIG.floor3.redSurgeWarningMs;
      outcome.redSurgeStarted = 'WARNING';
      return;
    }

    if (this.redSurgeState === 'WARNING' && nowMs >= this.redSurgePhaseUntilMs) {
      this.redSurgeState = 'ACTIVE';
      this.redSurgePhaseUntilMs = nowMs + HORROR_CONFIG.floor3.redSurgeDurationMs;
      outcome.redSurgeStarted = 'ACTIVE';
      return;
    }

    if (this.redSurgeState === 'ACTIVE') {
      if (nowMs >= this.redSurgePhaseUntilMs) {
        this.redSurgeState = 'NONE';
        this.redSurgePhaseUntilMs =
          nowMs +
          this.randRange(
            HORROR_CONFIG.floor3.redSurgeIntervalMinMs,
            HORROR_CONFIG.floor3.redSurgeIntervalMaxMs,
          );
        return;
      }

      // During Blood-Red Surge, ANY Floor 3 player shining a flashlight or running/walking upright in the open is spotted immediately!
      for (const p of f3Players) {
        if (nowMs < p.safeUntilMs || p.hidingSpotId || horrorInSafeZone(3, p.x, p.z)) continue;
        const pRoom = findHorrorRoomForPoint(3, p.x, p.z);
        if (pRoom && boltedDoors.has(pRoom.doorId)) continue;

        const violatedSilence = p.flashlightOn || Boolean(p.sprinting) || (!p.crouching && Boolean(p.moving));
        if (violatedSilence && this.state !== 'POUNDING') {
          if (this.state === 'DORMANT') {
            // Manifest at the farthest Floor 3 patrol point from the exposed player!
            const pts = HORROR_FLOORS[3].patrolPoints;
            let far = pts[0] ?? { x: 0.78, z: 3.5 };
            let maxD = -1;
            for (const pt of pts) {
              const d = Math.hypot(pt.x - p.x, pt.z - p.z);
              if (d > maxD) {
                maxD = d;
                far = pt;
              }
            }
            this.x = far.x;
            this.z = far.z;
            this.compassState = 'HUNTING';
            this.compassTargetRoom = null;
            this.compassPhaseUntilMs = Math.max(this.compassPhaseUntilMs, nowMs + 7_500);
          }
          if (this.state !== 'CHASE') outcome.spottedPlayer = true;
          this.state = 'CHASE';
          this.lastKnownTarget = { x: p.x, z: p.z };
          break;
        }
      }
    }
  }

  private startFloor3BoltPound(doorId: string, nowMs: number, outcome: MonsterTickOutcome): void {
    const room =
      HORROR_F3_ROOMS.find((r) => r.doorId === doorId) ?? HORROR_F2_ROOMS.find((r) => r.doorId === doorId);
    if (room) {
      this.x = room.doorOutsideX;
      this.z = room.doorOutsideZ;
    }
    this.state = 'POUNDING';
    this.f3BoltPoundDoorId = doorId;
    this.poundingDoorId = doorId;
    const holdMs = this.enragedMode
      ? HORROR_CONFIG.sealDescent.enragedBoltHoldMs
      : HORROR_CONFIG.floor3.boltHoldMs;
    this.f3BoltPoundUntilMs = nowMs + holdMs;
    this.nextPoundPulseAtMs = nowMs + (this.enragedMode ? 880 : HORROR_CONFIG.compass.poundIntervalMs);
    this.currentSpeed = 0;
    outcome.poundingDoorId = doorId;
    outcome.poundingUntilMs = nowMs + 1_150;
  }

  private moveAlongPath(
    speed: number,
    dtSec: number,
    nowMs: number,
    closedDoors: ReadonlySet<string>,
    boltedDoors: ReadonlySet<string>,
    outcome: MonsterTickOutcome,
  ): void {
    const next = this.path[0];
    if (!next) {
      this.currentSpeed = 0;
      return;
    }

    const layout = HORROR_FLOORS[this.floor];
    for (const door of layout.doors) {
      if (!closedDoors.has(door.id)) continue;
      if (
        door.lockKind === 'permanent' ||
        door.lockKind === 'stair_key' ||
        door.lockKind === 'floor2_key' ||
        door.lockKind === 'floor2_keypad' ||
        door.lockKind === 'rooftop_keypad' ||
        door.lockKind === 'rooftop_breakers'
      ) {
        continue;
      }
      if (
        Math.hypot(door.x - next.x, door.z - next.z) < 0.7 ||
        Math.hypot(door.x - this.x, door.z - this.z) < 0.75
      ) {
        // Bolted door -> Red-Eyed Demon POUNDS violently!
        if (boltedDoors.has(door.id)) {
          if (this.floor === 3 && !this.enragedMode) {
            const safeRoom = HORROR_F3_ROOMS.find((r) => r.doorId === door.id);
            if (safeRoom) {
              this.enterFloor3DoorPounding(safeRoom, nowMs, outcome);
              return;
            }
          }
          if (this.floor === 3 || (this.floor === 2 && this.enragedMode)) {
            this.startFloor3BoltPound(door.id, nowMs, outcome);
            return;
          }
          this.path = [];
          this.currentSpeed = 0;
          return;
        }
        this.pendingDoorId = door.id;
        this.doorDelayUntilMs =
          nowMs +
          (this.enragedMode ? HORROR_CONFIG.monster.doorDelayMs * 0.55 : HORROR_CONFIG.monster.doorDelayMs);
        this.currentSpeed = 0;
        return;
      }
    }

    const dx = next.x - this.x;
    const dz = next.z - this.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.14) {
      this.path.shift();
      return;
    }

    const step = Math.min(dist, speed * dtSec);
    this.x += (dx / dist) * step;
    this.z += (dz / dist) * step;
    this.yaw = normalizeAngle(Math.atan2(-dx, -dz));
    this.currentSpeed = speed;

    const stepInterval = speed > 3 ? 340 : 620;
    if (nowMs - this.lastStepAtMs >= stepInterval) {
      this.lastStepAtMs = nowMs;
      outcome.footstepEmitted = true;
    }
  }

  public getCompassSnapshot(viewerFloor: HorrorFloor, nowMs: number): HorrorCompassSnapshot {
    if (this.enragedMode) {
      return {
        state: 'INTERFERENCE',
        targetRoomId: null,
        targetRoomLabel: 'QUỶ MẮT ĐỎ CUỒNG NỘ — TRUY LÙNG TRỰC TIẾP!',
        targetX: this.x,
        targetZ: this.z,
        countdownMs: 0,
        poundingDoorId: this.poundingDoorId,
      };
    }
    if (viewerFloor >= 4) {
      return {
        state: 'INTERFERENCE',
        targetRoomId: null,
        targetRoomLabel: 'NHIỄU TỪ TRƯỜNG SÂN THƯỢNG',
        targetX: this.x,
        targetZ: this.z,
        countdownMs: 0,
        poundingDoorId: this.poundingDoorId,
      };
    }
    if (viewerFloor !== 3) {
      return {
        state: 'CALM',
        targetRoomId: null,
        targetRoomLabel: null,
        targetX: 2.5,
        targetZ: 7.5,
        countdownMs: 0,
        poundingDoorId: null,
      };
    }
    return {
      state: this.compassState,
      targetRoomId: this.compassTargetRoom?.id ?? null,
      targetRoomLabel: this.compassTargetRoom?.labelVi ?? null,
      targetX: this.compassTargetRoom?.demonSpawnX ?? 2.5,
      targetZ: this.compassTargetRoom?.demonSpawnZ ?? 7.5,
      countdownMs: Math.max(0, Math.round(this.compassPhaseUntilMs - nowMs)),
      poundingDoorId: this.poundingDoorId,
    };
  }

  public getMonsterSnapshot(
    viewerFloor: HorrorFloor,
    viewerX: number,
    viewerZ: number,
  ): HorrorMonsterSnapshot {
    const dist = Math.hypot(this.x - viewerX, this.z - viewerZ);
    const visible =
      this.state !== 'DORMANT' &&
      Math.abs(this.floor - viewerFloor) <= 1 &&
      dist <= HORROR_CONFIG.monster.broadcastRadius;

    return {
      visible,
      floor: this.floor,
      x: visible ? Number(this.x.toFixed(3)) : 0,
      y: HORROR_FLOOR_ELEVATION[this.floor],
      z: visible ? Number(this.z.toFixed(3)) : 0,
      yaw: visible ? Number(this.yaw.toFixed(3)) : 0,
      state: this.state,
      speed: Number(this.currentSpeed.toFixed(2)),
      enraged: this.enragedMode,
    };
  }

  /** Legacy compatibility field — permanently inactive since Red-Eyed Demon is the single entity. */
  public getStatueSnapshot(_viewerFloor: HorrorFloor): HorrorStatueSnapshot {
    return {
      active: false,
      floor: 2,
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      frozen: true,
    };
  }
}
