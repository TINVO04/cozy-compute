import { describe, expect, it } from 'vitest';
import {
  HORROR_CONFIG,
  HORROR_CORNER_PEEKS,
  HORROR_DEMON_ORIGIN_STORY,
  HORROR_EMPLOYEES,
  HORROR_F2_ROOMS,
  HORROR_F3_ROOMS,
  HORROR_FLOORS,
  HORROR_MIRRORS,
  HORROR_PORTRAITS,
  HORROR_SCARES,
  HORROR_STORY_LETTERS,
  findHorrorRoomForPoint,
  getHorrorInteractable,
  horrorInSafeZone,
  horrorLineOfSight,
  horrorPath,
  horrorWalkable,
  rollHorrorPuzzle,
  stepOneShotGazeTrigger,
  type HorrorFloor,
} from './horror.js';

describe('VietProDev Horror shared game-data', () => {
  const floors: HorrorFloor[] = [1, 2, 3, 4];

  it('has valid walkable checkpoint spawns (and safe zones on interior floors 1..3)', () => {
    for (const f of floors) {
      const layout = HORROR_FLOORS[f];
      const sp = layout.checkpointSpawn;
      expect(horrorWalkable(f, sp.x, sp.z), `Floor ${f} spawn must be walkable`).toBe(true);
      if (f <= 3) {
        expect(horrorInSafeZone(f, sp.x, sp.z), `Floor ${f} spawn must be in safe zone`).toBe(true);
      }
    }
  });

  it('guarantees every interactable, hiding spot, and patrol point is walkable and A*-reachable from floor spawn', () => {
    const failures: string[] = [];
    for (const f of floors) {
      const layout = HORROR_FLOORS[f];
      const sp = layout.checkpointSpawn;

      for (const item of layout.interactables) {
        if (!horrorWalkable(f, item.standX, item.standZ, { crouching: true })) {
          failures.push(`F${f} interactable ${item.id} (${item.standX},${item.standZ}) not walkable`);
        } else if (horrorPath(f, sp.x, sp.z, item.standX, item.standZ, { crouching: true }).length === 0) {
          failures.push(`F${f} interactable ${item.id} (${item.standX},${item.standZ}) unreachable`);
        }
      }

      for (const spot of layout.hideSpots) {
        if (!horrorWalkable(f, spot.standX, spot.standZ)) {
          failures.push(`F${f} hideSpot ${spot.id} (${spot.standX},${spot.standZ}) not walkable`);
        } else if (horrorPath(f, sp.x, sp.z, spot.standX, spot.standZ).length === 0) {
          failures.push(`F${f} hideSpot ${spot.id} (${spot.standX},${spot.standZ}) unreachable`);
        }
      }

      for (const wp of layout.patrolPoints) {
        if (!horrorWalkable(f, wp.x, wp.z, { crouching: true })) {
          failures.push(`F${f} patrol ${wp.id} (${wp.x},${wp.z}) not walkable`);
        } else if (horrorPath(f, sp.x, sp.z, wp.x, wp.z, { crouching: true }).length === 0) {
          failures.push(`F${f} patrol ${wp.id} (${wp.x},${wp.z}) unreachable`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it('keeps Floor 4 rooftop faithful to original 3D model with boltable inox door & west-parapet neighbor jump', () => {
    const f4 = HORROR_FLOORS[4];
    const inoxDoor = f4.doors.find((d) => d.id === 'door_f4_rooftop_inox');
    expect(inoxDoor?.boltable).toBe(true);
    expect(inoxDoor?.closedAngle).toBe(0);
    const escape = f4.interactables.find((i) => i.id === 'rooftop_escape');
    expect(escape?.kind).toBe('neighbor_jump');
    expect(escape?.x).toBeLessThan(0.5); // West parapet right adjacent to real nb_w1 neighbor townhouse!
    const directPath = horrorPath(4, 0.62, 4.9, escape!.standX, escape!.standZ, { crouching: false });
    expect(directPath.length).toBeGreaterThan(0);
    // Penthouse stair box remains solid
    expect(horrorWalkable(4, 2.5, 5.5, { crouching: true })).toBe(false);
  });

  it('computes line-of-sight with wall occlusion and crouch-behind-desk concealment', () => {
    expect(horrorLineOfSight(1, 3.0, 6.0, 3.0, 8.5, { targetCrouching: false })).toBe(false);
    expect(horrorLineOfSight(1, 1.4, 8.9, 4.7, 8.9, { targetCrouching: false })).toBe(true);
    expect(horrorLineOfSight(1, 1.4, 8.9, 4.7, 8.9, { targetCrouching: true })).toBe(false);
    expect(
      horrorLineOfSight(1, 0.88, 6.4, 0.88, 7.8, {
        closedDoorIds: new Set(['door_f1_sied_hall']),
      }),
    ).toBe(false);
    expect(horrorLineOfSight(1, 0.88, 6.4, 0.88, 7.8)).toBe(true);
  });

  it('rolls deterministic, always-solvable puzzles for every seed', () => {
    const a = rollHorrorPuzzle(123456);
    const b = rollHorrorPuzzle(123456);
    expect(a).toEqual(b);

    for (let seed = 1; seed <= 50; seed++) {
      const p = rollHorrorPuzzle(seed * 7919);
      expect(p.rooftopCode).toMatch(/^\d{4}$/);
      expect(p.clockHour).toBeGreaterThanOrEqual(1);
      expect(p.clockHour).toBeLessThanOrEqual(9);
      expect(p.calendarDay % 10).toBe(p.digitsByClue.calendar);
      expect(Number(p.serverErrorCode.slice(-1))).toBe(p.digitsByClue.serverLog);
      expect(Number(p.phoneExtension.slice(-1))).toBe(p.digitsByClue.phoneExt);
      expect(new Set(p.codeOrder).size).toBe(4);
      expect(p.codeOrder.map((k) => p.digitsByClue[k]).join('')).toBe(p.rooftopCode);

      const keyStashes = Object.entries(p.f1StashContents).filter(([, v]) => v === 'stair_key');
      expect(keyStashes.length).toBe(1);
      expect(keyStashes[0]![0]).toBe(p.f1KeyStashId);
      const batteries = Object.values(p.f1StashContents).filter((v) => v === 'battery');
      expect(batteries.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('defines all required lore employees, config knobs, and scare catalog entries', () => {
    expect(HORROR_EMPLOYEES.map((e) => e.id)).toEqual(['hai', 'tuan', 'nguyetque', 'lanh']);
    expect(HORROR_SCARES.length).toBeGreaterThanOrEqual(20);
    expect(new Set(HORROR_SCARES.map((s) => s.id)).size).toBe(HORROR_SCARES.length);
    expect(HORROR_CONFIG.run.minClearMs).toBe(240_000);
    expect(HORROR_CONFIG.monster.chaseSpeedFloor2).toBeGreaterThan(HORROR_CONFIG.player.sprintSpeed);
  });

  it('defines walkable Red-Eyed Demon rooms, door pounding points, corner peeks, mirrors, and portraits', () => {
    const failures: string[] = [];
    for (const room of [...HORROR_F2_ROOMS, ...HORROR_F3_ROOMS]) {
      if (!horrorWalkable(room.floor, room.demonSpawnX, room.demonSpawnZ, { radius: 0.2 })) {
        failures.push(`Room ${room.id} demonSpawn not walkable`);
      }
      if (!horrorWalkable(room.floor, room.doorOutsideX, room.doorOutsideZ, { radius: 0.2 })) {
        failures.push(`Room ${room.id} doorOutside not walkable`);
      }
      expect(findHorrorRoomForPoint(room.floor, room.demonSpawnX, room.demonSpawnZ)?.id).toBe(room.id);
    }
    for (const peek of HORROR_CORNER_PEEKS) {
      if (!horrorWalkable(peek.floor, peek.peekX, peek.peekZ, { radius: 0.18 })) {
        failures.push(`Peek ${peek.id} peek position not walkable`);
      }
      if (!horrorWalkable(peek.floor, peek.fleeX, peek.fleeZ, { radius: 0.18 })) {
        failures.push(`Peek ${peek.id} flee position not walkable`);
      }
      const cx = (peek.triggerMinX + peek.triggerMaxX) * 0.5;
      const cz = (peek.triggerMinZ + peek.triggerMaxZ) * 0.5;
      const peekDist = Math.hypot(cx - peek.peekX, cz - peek.peekZ);
      const fleeDist = Math.hypot(cx - peek.fleeX, cz - peek.fleeZ);
      if (peekDist < HORROR_CONFIG.haunts.f1PeekMinDist) {
        failures.push(
          `Peek ${peek.id} center distance ${peekDist.toFixed(2)}m < min ${HORROR_CONFIG.haunts.f1PeekMinDist}m`,
        );
      }
      if (fleeDist <= peekDist + 0.25) {
        failures.push(
          `Peek ${peek.id} flee distance ${fleeDist.toFixed(2)}m must exceed peek distance ${peekDist.toFixed(2)}m`,
        );
      }
      if (!horrorLineOfSight(peek.floor, cx, cz, peek.peekX, peek.peekZ)) {
        failures.push(`Peek ${peek.id} center (${cx.toFixed(2)},${cz.toFixed(2)}) has no LOS to peek`);
      }
    }
    expect(failures).toEqual([]);
    expect(HORROR_MIRRORS.length).toBeGreaterThanOrEqual(3);
    expect(HORROR_PORTRAITS.length).toBeGreaterThanOrEqual(4);
    expect(HORROR_STORY_LETTERS.length).toBe(6);
    expect(HORROR_DEMON_ORIGIN_STORY.length).toBe(4);
    for (const letter of HORROR_STORY_LETTERS) {
      expect(getHorrorInteractable(letter.id)?.kind).toBe('letter');
    }
    expect(getHorrorInteractable('talisman_seal')?.kind).toBe('talisman');
    expect(getHorrorInteractable('wc2_seal_altar')?.kind).toBe('wc2_seal_altar');
    expect(getHorrorInteractable('rooftop_escape')?.kind).toBe('neighbor_jump');
  });

  it('aligns every interior door to real jambs, removes phantom pantry door, and swings room doors strictly inward', () => {
    // Floor 1 has NO partition wall at Z=4.30 next to WC 1 — phantom pantry door must stay removed
    expect(HORROR_FLOORS[1].doors.some((d) => d.id === 'door_f1_pantry')).toBe(false);

    // Floor 1 SIED partition door uses true pocket sliding motion inside the Z=7.04..7.16 wall cavity
    const siedDoor = HORROR_FLOORS[1].doors.find((d) => d.id === 'door_f1_sied_hall');
    expect(siedDoor?.motion).toBe('slide');
    expect(siedDoor?.doorStyle).toBe('aluminum_glass');

    // All three locked stair gates sit flush outside the first ascending step (X <= 1.25) and retract vertically
    for (const f of [1, 2, 3] as const) {
      const gate = HORROR_FLOORS[f].doors.find((d) => d.motion === 'shutter');
      expect(gate, `Floor ${f} must define vertical stair security shutter`).toBeDefined();
      expect(gate!.pivot[0]).toBeLessThanOrEqual(1.25);
    }

    // Every swing room door on Floors 2 & 3 must open STRICTLY inside its own room bounds (never into narrow hallways)
    const allRooms = [...HORROR_F2_ROOMS, ...HORROR_F3_ROOMS];
    for (const room of allRooms) {
      const door = HORROR_FLOORS[room.floor].doors.find((d) => d.id === room.doorId);
      expect(door, `Missing door ${room.doorId} for room ${room.id}`).toBeDefined();
      const spanX = door!.maxX - door!.minX;
      const spanZ = door!.maxZ - door!.minZ;
      const alongX = spanX >= spanZ;
      const vx = alongX ? (door!.x >= door!.pivot[0] ? door!.leafWidth : -door!.leafWidth) : 0;
      const vz = alongX ? 0 : door!.z >= door!.pivot[2] ? door!.leafWidth : -door!.leafWidth;
      const theta = door!.openAngle;
      const tipX = door!.pivot[0] + vx * Math.cos(theta) + vz * Math.sin(theta);
      const tipZ = door!.pivot[2] - vx * Math.sin(theta) + vz * Math.cos(theta);
      expect(
        tipX >= room.minX - 0.05 &&
          tipX <= room.maxX + 0.05 &&
          tipZ >= room.minZ - 0.05 &&
          tipZ <= room.maxZ + 0.05,
        `${door!.id} open leaf tip (${tipX.toFixed(2)}, ${tipZ.toFixed(2)}) must lie inside ${room.id} ([${room.minX}..${room.maxX}], [${room.minZ}..${room.maxZ}])`,
      ).toBe(true);
    }
  });

  it('triggers mirror and portrait gaze scares deterministically once after full dwell and never re-triggers', () => {
    const threshold = HORROR_CONFIG.gazeScares.portraitDwellSec;
    let dwell = 0;
    let triggered = false;

    // Brief 1.0s glance does NOT trigger
    for (let i = 0; i < 10; i++) {
      const r = stepOneShotGazeTrigger({
        looking: true,
        alreadyTriggered: triggered,
        dwellSec: dwell,
        dtSec: 0.1,
        thresholdSec: threshold,
      });
      dwell = r.nextDwellSec;
      expect(r.triggered).toBe(false);
    }
    expect(dwell).toBeCloseTo(1.0, 4);

    // Looking away decays dwell cleanly back to 0
    const away = stepOneShotGazeTrigger({
      looking: false,
      alreadyTriggered: triggered,
      dwellSec: dwell,
      dtSec: 1.0,
      thresholdSec: threshold,
    });
    expect(away.triggered).toBe(false);
    expect(away.nextDwellSec).toBe(0);
    dwell = away.nextDwellSec;

    // Continuous gaze until threshold ALWAYS triggers deterministically (zero RNG)
    for (let i = 0; i < 20; i++) {
      const r = stepOneShotGazeTrigger({
        looking: true,
        alreadyTriggered: triggered,
        dwellSec: dwell,
        dtSec: 0.1,
        thresholdSec: threshold,
      });
      dwell = r.nextDwellSec;
      if (r.triggered) {
        triggered = true;
        expect(i).toBe(19);
      }
    }
    expect(triggered).toBe(true);
    expect(dwell).toBe(0);

    // Staring again for another 5 seconds NEVER triggers a second time
    for (let i = 0; i < 50; i++) {
      const r = stepOneShotGazeTrigger({
        looking: true,
        alreadyTriggered: triggered,
        dwellSec: dwell,
        dtSec: 0.1,
        thresholdSec: threshold,
      });
      expect(r.triggered).toBe(false);
      expect(r.nextDwellSec).toBe(0);
    }

    // Verify restrained horror pacing knobs prevent ghost spam
    expect(HORROR_CONFIG.haunts.firstCheckMinMs).toBeGreaterThanOrEqual(25_000);
    expect(HORROR_CONFIG.haunts.intervalMinMs).toBeGreaterThanOrEqual(40_000);
    expect(HORROR_CONFIG.haunts.spawnChance).toBeLessThanOrEqual(0.5);
    expect(HORROR_CONFIG.haunts.maxUnseenFloor1).toBe(0);
    expect(HORROR_CONFIG.haunts.f1PeekMinDist).toBeGreaterThanOrEqual(4.8);
    expect(HORROR_CONFIG.haunts.f1PeekMaxPerRun).toBeLessThanOrEqual(2);
    expect(HORROR_CONFIG.compass.calmMinMs).toBeGreaterThanOrEqual(25_000);
  });
});
