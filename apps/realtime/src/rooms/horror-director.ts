import {
  HORROR_CONFIG,
  HORROR_FLOORS,
  HORROR_SCARES,
  createHorrorRng,
  type HorrorFloor,
  type HorrorPhase,
  type HorrorScareEvent,
} from '@cozy/game-data';

export interface DirectorTickResult {
  scares: HorrorScareEvent[];
  nudgePatrolNearPlayer: boolean;
  blackoutActive: boolean;
  closeDoorId?: string;
}

/**
 * Server-authoritative Pacing & Tension Director (Section 8.3 & Section 10).
 * Controls tension budget, enforces minimum jumpscare gaps and per-floor caps,
 * nudges monster patrols when calm stretches too long, and fires server-owned scares.
 */
export class HorrorDirector {
  private readonly rng: () => number;
  public tension = 10;
  private lastJumpscareAtMs = -999_999;
  private lastMajorScareAtMs = -999_999;
  private lastEncounterAtMs = 0;
  private jumpscaresPerFloor = new Map<HorrorFloor, number>();
  private scareUseCount = new Map<string, number>();
  private scareLastAtMs = new Map<string, number>();
  public blackoutUntilMs = 0;

  constructor(seed: number, startMs: number) {
    this.rng = createHorrorRng(seed ^ 0x5f3759df);
    this.lastEncounterAtMs = startMs;
  }

  public recordEncounter(nowMs: number, tensionAdd = 15): void {
    this.lastEncounterAtMs = nowMs;
    this.tension = Math.min(HORROR_CONFIG.director.maxTension, this.tension + tensionAdd);
  }

  public canRunNonLethalJumpscare(floor: HorrorFloor, nowMs: number): boolean {
    const gap = nowMs - this.lastJumpscareAtMs;
    if (gap < HORROR_CONFIG.director.jumpscareMinGapMs) return false;
    const used = this.jumpscaresPerFloor.get(floor) ?? 0;
    if (used >= HORROR_CONFIG.director.maxJumpscaresPerFloor) return false;
    return true;
  }

  public triggerNamedScare(
    scareId: string,
    floor: HorrorFloor,
    nowMs: number,
    opts: { x?: number; z?: number; detail?: string; bypassLimits?: boolean } = {},
  ): HorrorScareEvent | null {
    const def = HORROR_SCARES.find((s) => s.id === scareId);
    if (!def) return null;

    if (!opts.bypassLimits) {
      if (!def.floors.includes(floor)) return null;
      const used = this.scareUseCount.get(scareId) ?? 0;
      if (used >= def.maxPerRun) return null;
      const last = this.scareLastAtMs.get(scareId) ?? -999_999;
      if (nowMs - last < def.cooldownMs) return null;

      const isNonLethalJumpscare = def.tier === 'jumpscare' && scareId !== 'catch_jumpscare';
      if (isNonLethalJumpscare && !this.canRunNonLethalJumpscare(floor, nowMs)) {
        return null;
      }
      if (
        def.tier !== 'ambient' &&
        scareId !== 'catch_jumpscare' &&
        nowMs - this.lastMajorScareAtMs < HORROR_CONFIG.director.majorScareMinGapMs
      ) {
        return null;
      }
      if (
        this.tension + def.tensionCost > HORROR_CONFIG.director.maxTension + 25 &&
        scareId !== 'catch_jumpscare'
      ) {
        return null;
      }
    }

    this.scareUseCount.set(scareId, (this.scareUseCount.get(scareId) ?? 0) + 1);
    this.scareLastAtMs.set(scareId, nowMs);
    this.tension = Math.min(HORROR_CONFIG.director.maxTension, this.tension + def.tensionCost);
    this.lastEncounterAtMs = nowMs;

    if (def.tier === 'jumpscare' && scareId !== 'catch_jumpscare') {
      this.lastJumpscareAtMs = nowMs;
      this.jumpscaresPerFloor.set(floor, (this.jumpscaresPerFloor.get(floor) ?? 0) + 1);
    }
    if (def.tier !== 'ambient') {
      this.lastMajorScareAtMs = nowMs;
    }

    let durationMs: number | undefined;
    if (scareId === 'floor_blackout') {
      durationMs = HORROR_CONFIG.director.blackoutDurationMs;
      this.blackoutUntilMs = nowMs + durationMs;
    }

    return {
      scareId,
      tier: def.tier,
      floor,
      x: opts.x,
      z: opts.z,
      durationMs,
      detail: opts.detail,
    };
  }

  public tick(params: {
    nowMs: number;
    dtSec: number;
    phase: HorrorPhase;
    playerFloor: HorrorFloor;
    playerX: number;
    playerZ: number;
    monsterFloor: HorrorFloor;
    monsterDist: number;
    monsterChasing: boolean;
  }): DirectorTickResult {
    const { nowMs, dtSec, phase, playerFloor, playerX, playerZ, monsterDist, monsterChasing } = params;
    const scares: HorrorScareEvent[] = [];
    let nudgePatrolNearPlayer = false;
    let closeDoorId: string | undefined;

    if (monsterChasing) {
      this.tension = Math.min(HORROR_CONFIG.director.maxTension, this.tension + dtSec * 8);
      this.lastEncounterAtMs = nowMs;
    } else {
      this.tension = Math.max(0, this.tension - dtSec * HORROR_CONFIG.director.tensionDecayPerSec);
    }

    const activeHunt = phase === 'FLOOR1_HUNT' || phase === 'FLOOR2_HUNT' || phase === 'FLOOR3_HUNT';
    if (activeHunt && !monsterChasing) {
      // Nudge monster patrol closer ONLY on active pursuit floors (>= Floor 3); NEVER on Floor 1!
      if (playerFloor >= 3 && nowMs - this.lastEncounterAtMs > HORROR_CONFIG.director.maxCalmMs) {
        nudgePatrolNearPlayer = true;
        this.lastEncounterAtMs = nowMs - HORROR_CONFIG.director.maxCalmMs * 0.5;
      }

      // Periodically trigger sparse server-owned atmosphere / stalker events only when tension is low
      if (
        this.tension < HORROR_CONFIG.director.serverScareMaxTension &&
        nowMs - this.lastMajorScareAtMs > HORROR_CONFIG.director.serverScareMinGapMs &&
        this.rng() < dtSec * HORROR_CONFIG.director.serverScareChancePerSec
      ) {
        if (playerFloor === 1) {
          // Floor 1 ghost sightings are strictly owned by HorrorAiEngine's distant watch-and-flee system (>= 4.8m).
          // Never spawn close-range `corner_peek` (playerZ - 3.5) or `corridor_dart_shadow` on Floor 1!
          if (this.rng() < 0.55) {
            const ev = this.triggerNamedScare('floor_blackout', playerFloor, nowMs);
            if (ev) scares.push(ev);
          }
        } else if (monsterDist > 7.5 && this.rng() < 0.35) {
          const ev = this.triggerNamedScare('corner_peek', playerFloor, nowMs, {
            x: playerX,
            z: Math.max(1.0, playerZ - 3.5),
          });
          if (ev) scares.push(ev);
        } else if (this.rng() < 0.6) {
          const ev = this.triggerNamedScare('floor_blackout', playerFloor, nowMs);
          if (ev) scares.push(ev);
        } else {
          const ev = this.triggerNamedScare('corridor_dart_shadow', playerFloor, nowMs, {
            x: 0.72,
            z: Math.max(1.5, Math.min(13.5, playerZ + (this.rng() > 0.5 ? 4 : -4))),
          });
          if (ev) scares.push(ev);
        }
      }

      // Zone-triggered self-closing door scare on Floor 2 Empty Room
      if (playerFloor === 2) {
        const z = HORROR_FLOORS[2].triggerZones.find((tz) => tz.id === 'zone_f2_empty_room');
        if (z && playerX >= z.minX && playerX <= z.maxX && playerZ >= z.minZ && playerZ <= z.maxZ) {
          const ev = this.triggerNamedScare('door_self_close', 2, nowMs, { x: 0.65, z: 4.3 });
          if (ev) {
            scares.push(ev);
            closeDoorId = 'door_f2_empty';
          }
        }
      }
    }

    return {
      scares,
      nudgePatrolNearPlayer,
      blackoutActive: nowMs < this.blackoutUntilMs,
      closeDoorId,
    };
  }
}
