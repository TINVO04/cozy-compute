import { describe, expect, it, vi } from 'vitest';
import {
  HORROR_CONFIG,
  HORROR_CORNER_PEEKS,
  HORROR_F3_ROOMS,
  getHorrorInteractable,
  type HorrorSnapshot,
} from '@cozy/game-data';
import { HorrorAiEngine, type HorrorAiPlayerView } from './horror-ai.js';
import { HorrorDirector } from './horror-director.js';
import { HorrorPuzzleEngine } from './horror-puzzle.js';
import { HorrorRoom } from './horror.js';
import { setDeps } from './base.js';

describe('VietProDev Horror server modules (Red-Eyed Demon AI, Compass, Door Bolting, Floor 3 Red Surge, Co-op)', () => {
  it('enforces F1 key progression, F2 Doppelgänger trial + plot twist key -> T3 unlock, door bolting, F3 compass + keypad + 3 cursed servers -> rooftop unlock', () => {
    const puzzle = new HorrorPuzzleEngine(20261209);
    const mon = getHorrorInteractable(puzzle.solution.f1ClueMonitorId)!;

    // 1. Cannot read F1 monitor before turning on breaker
    const preBreaker = puzzle.interact({
      floor: 1,
      playerX: mon.standX,
      playerZ: mon.standZ,
      targetId: mon.id,
      requestId: 'req-pre-breaker-1',
      displayName: 'Tester',
      hasStairKey: false,
      hasFlashlight: true,
      nowMs: 1000,
    });
    expect(preBreaker.ok).toBe(false);

    // 2. Standing next to breaker flips power on & starts phone ringing
    const breaker = getHorrorInteractable('breaker_f1')!;
    const okBreaker = puzzle.interact({
      floor: 1,
      playerX: breaker.standX,
      playerZ: breaker.standZ,
      targetId: 'breaker_f1',
      requestId: 'req-breaker-ok',
      displayName: 'Tester',
      hasStairKey: false,
      hasFlashlight: true,
      nowMs: 3000,
    });
    expect(okBreaker.ok).toBe(true);
    expect(okBreaker.progressStep).toBe('breaker_on');
    expect(puzzle.breakerOn).toBe(true);

    // 3. Replaying same requestId is rejected
    const replay = puzzle.interact({
      floor: 1,
      playerX: mon.standX,
      playerZ: mon.standZ,
      targetId: mon.id,
      requestId: 'req-breaker-ok',
      displayName: 'Tester',
      hasStairKey: false,
      hasFlashlight: true,
      nowMs: 4000,
    });
    expect(replay.ok).toBe(false);

    // 4. Searching key stash grants stair_key
    const keyStash = getHorrorInteractable(puzzle.solution.f1KeyStashId)!;
    const foundKey = puzzle.interact({
      floor: 1,
      playerX: keyStash.standX,
      playerZ: keyStash.standZ,
      targetId: keyStash.id,
      requestId: 'req-key-stash-1',
      displayName: 'Tester',
      hasStairKey: false,
      hasFlashlight: true,
      nowMs: 6000,
    });
    expect(foundKey.ok).toBe(true);
    expect(foundKey.pickupKind).toBe('stair_key');

    // 5. Door bolting closes & bolts a Floor 3 room door in one [Q] action, then unbolts cleanly
    const boltRes = puzzle.boltDoor({
      floor: 3,
      playerX: 1.45,
      playerZ: 8.2,
      doorId: 'door_f3_dev3',
    });
    expect(boltRes.ok).toBe(true);
    expect(boltRes.doorChanged?.open).toBe(false);
    expect(boltRes.doorChanged?.bolted).toBe(true);
    expect(puzzle.getBoltedDoorSet(3).has('door_f3_dev3')).toBe(true);

    // 6. Floor 2 Doppelgänger Observation Trial & Plot Twist -> Floor 3 Stair Key!
    puzzle.enterFloor2Doppelganger(7_000);
    expect(puzzle.doppelStage).toBe('OBSERVING_ONE');

    // Standing on Floor 2 stair landing or outside corridor MUST NOT trigger cutscene or SMS (even after 15s!)
    expect(puzzle.tickDoppelganger(12_000, [{ x: 0.68, z: 5.85 }])).toBeNull();
    expect(puzzle.tickDoppelganger(22_000, [{ x: 0.72, z: 8.6 }])).toBeNull();
    expect(puzzle.doppelStage).toBe('OBSERVING_ONE');

    // Stepping INSIDE Phòng học Tầng 2 (`z >= 9.35`) records entry, then transitions directly to CUTSCENE (no pre-SMS!)
    expect(puzzle.tickDoppelganger(22_500, [{ x: 1.55, z: 9.65 }])).toBeNull();
    const cutCue = puzzle.tickDoppelganger(22_500 + HORROR_CONFIG.doppelganger.classroomEntryHoldMs + 50, [
      { x: 1.55, z: 9.65 },
    ]);
    expect(cutCue).toBe('cutscene_started');
    expect(puzzle.doppelStage).toBe('CUTSCENE');

    // After Cutscene -> Investigating both seated twins at Row 1 computers
    const cutStartMs = 22_500 + HORROR_CONFIG.doppelganger.classroomEntryHoldMs + 50;
    const invCue = puzzle.tickDoppelganger(cutStartMs + HORROR_CONFIG.doppelganger.cutsceneDurationMs + 100, [
      { x: 2.4, z: 9.95 },
    ]);
    expect(invCue).toBe('investigating_started');
    expect(puzzle.doppelStage).toBe('INVESTIGATING');

    const realSide = puzzle.solution.f2FakeTwinSide === 'A' ? 'B' : 'A';
    const wrongAccuse = puzzle.accuseDoppelganger({
      floor: 2,
      side: realSide,
      requestId: 'doppel-wrong-1',
      nowMs: 20_000,
    });
    expect(wrongAccuse.ok).toBe(true);
    expect(wrongAccuse.correct).toBe(false);
    expect(wrongAccuse.restartFromStart).toBe(true);
    expect(wrongAccuse.grantedFloor2Key).toBeFalsy();
    expect(puzzle.doppelWrongGuesses).toBe(1);

    // Correct accusation grants Floor 3 key & triggers the double-ghost plot twist!
    const rightAccuse = puzzle.accuseDoppelganger({
      floor: 2,
      side: puzzle.solution.f2FakeTwinSide,
      requestId: 'doppel-right-1',
      nowMs: 22_000,
    });
    expect(rightAccuse.ok).toBe(true);
    expect(rightAccuse.grantedFloor2Key).toBe(true);
    expect(puzzle.hasFloor2Key).toBe(true);
    expect(puzzle.doppelStage).toBe('TWIST_REVEAL');

    // After twist laugh -> both ghosts vanish (RESOLVED)
    const vanishCue = puzzle.tickDoppelganger(22_000 + HORROR_CONFIG.doppelganger.twistDurationMs + 100, [
      { x: 1.55, z: 9.6 },
    ]);
    expect(vanishCue).toBe('twist_vanished');
    expect(puzzle.doppelStage).toBe('RESOLVED');

    // Unlocking door_f2_stair_t3 with Floor 2 Key succeeds!
    const unlockT3 = puzzle.interact({
      floor: 2,
      playerX: 1.24,
      playerZ: 6.45,
      targetId: 'door_f2_stair_t3',
      requestId: 'req-unlock-t3-stair',
      displayName: 'Tester',
      hasStairKey: true,
      hasFloor2Key: true,
      hasFlashlight: true,
      nowMs: 30_000,
    });
    expect(unlockT3.ok).toBe(true);
    expect(puzzle.f2StairUnlocked).toBe(true);
    expect(puzzle.doorStates.get('door_f2_stair_t3')?.locked).toBe(false);

    // 7. Relocated Floor 3 Brass Compass pickup
    const compass = getHorrorInteractable('compass_f3_table')!;
    const compRes = puzzle.interact({
      floor: 3,
      playerX: compass.standX,
      playerZ: compass.standZ,
      targetId: compass.id,
      requestId: 'req-compass-1',
      displayName: 'Tester',
      hasStairKey: true,
      hasFloor2Key: true,
      hasFlashlight: true,
      nowMs: 32_000,
    });
    expect(compRes.ok).toBe(true);
    expect(compRes.pickupKind).toBe('compass');

    // 8. Relocated Floor 3 Keypad locks out after 3 wrong guesses, then unlocks door_f3_rooftop_gate!
    const kp = getHorrorInteractable('keypad_floor3_roof')!;
    const wrongCode = puzzle.solution.rooftopCode === '0000' ? '1111' : '0000';
    for (let i = 1; i <= HORROR_CONFIG.keypad.maxWrong; i++) {
      const r = puzzle.submitKeypad({
        floor: 3,
        playerX: kp.standX,
        playerZ: kp.standZ,
        code: wrongCode,
        requestId: `kp-wrong-${i}`,
        nowMs: 34_000 + i * 1000,
      });
      expect(r.unlocked).toBe(false);
      if (i === HORROR_CONFIG.keypad.maxWrong) expect(r.lockedOut).toBe(true);
    }
    const afterLockout = puzzle.submitKeypad({
      floor: 3,
      playerX: kp.standX,
      playerZ: kp.standZ,
      code: puzzle.solution.rooftopCode,
      requestId: 'kp-right-after',
      nowMs: 80_000,
    });
    expect(afterLockout.unlocked).toBe(true);
    expect(puzzle.rooftopUnlocked).toBe(true);
    expect(puzzle.doorStates.get('door_f3_rooftop_gate')?.locked).toBe(false);

    // 9. Floor 3: shutting down all 3 cursed servers (including last-room main server) also repairs server & unlocks rooftop!
    const puzzleServers = new HorrorPuzzleEngine(20261209);
    const cursedIds = ['cursed_server_back', 'cursed_server_dev', 'cursed_server_exec'];
    cursedIds.forEach((cid, idx) => {
      const srv = getHorrorInteractable(cid)!;
      const res = puzzleServers.interact({
        floor: 3,
        playerX: srv.standX,
        playerZ: srv.standZ,
        targetId: srv.id,
        requestId: `req-cursed-${idx}`,
        displayName: 'Tester',
        hasStairKey: true,
        hasFlashlight: true,
        nowMs: 60_000 + idx * 1000,
      });
      expect(res.ok).toBe(true);
      if (idx < 2) {
        expect(res.progressStep).toBe('cursed_server_down');
        expect(puzzleServers.rooftopUnlocked).toBe(false);
      } else {
        expect(res.progressStep).toBe('rooftop_unlocked');
        expect(puzzleServers.serverRepaired).toBe(true);
        expect(res.notebookEntry?.id).toBe('log_f3_main_server_truth');
        expect(puzzleServers.rooftopUnlocked).toBe(true);
        expect(puzzleServers.doorStates.get('door_f3_rooftop_gate')?.open).toBe(true);
      }
    });

    // 9. Story letters, Talisman pickup, Rooftop Neighbor Jump & WC 2 True Ending Sealing!
    const letter1 = getHorrorInteractable('letter_f1_shift_order')!;
    const letRes = puzzle.interact({
      floor: 1,
      playerX: letter1.standX,
      playerZ: letter1.standZ,
      targetId: letter1.id,
      requestId: 'req-letter-1',
      displayName: 'Tester',
      hasStairKey: true,
      hasFlashlight: true,
      nowMs: 70_000,
    });
    expect(letRes.ok).toBe(true);
    expect(puzzle.lettersFoundIds.has('letter_f1_shift_order')).toBe(true);

    const tal = getHorrorInteractable('talisman_seal')!;
    const talRes = puzzle.interact({
      floor: 3,
      playerX: tal.standX,
      playerZ: tal.standZ,
      targetId: tal.id,
      requestId: 'req-talisman-1',
      displayName: 'Tester',
      hasStairKey: true,
      hasFlashlight: true,
      nowMs: 72_000,
    });
    expect(talRes.ok).toBe(true);
    expect(talRes.pickupKind).toBe('talisman');

    const roofJump = getHorrorInteractable('rooftop_escape')!;
    const jumpRes = puzzle.interact({
      floor: 4,
      playerX: roofJump.standX,
      playerZ: roofJump.standZ,
      targetId: roofJump.id,
      requestId: 'req-roof-jump',
      displayName: 'Tester',
      hasStairKey: true,
      hasFlashlight: true,
      nowMs: 75_000,
    });
    expect(jumpRes.ok).toBe(true);
    expect(jumpRes.progressStep).toBe('neighbor_rescue');

    const wc2Altar = getHorrorInteractable('wc2_seal_altar')!;
    const sealBeforeCall = puzzle.interact({
      floor: 2,
      playerX: wc2Altar.standX,
      playerZ: wc2Altar.standZ,
      targetId: wc2Altar.id,
      requestId: 'req-seal-early',
      displayName: 'Tester',
      hasStairKey: true,
      hasFlashlight: true,
      hasTalisman: true,
      sealDescentActive: false,
      nowMs: 76_000,
    });
    expect(sealBeforeCall.ok).toBe(false);

    const sealClimax = puzzle.interact({
      floor: 2,
      playerX: wc2Altar.standX,
      playerZ: wc2Altar.standZ,
      targetId: wc2Altar.id,
      requestId: 'req-seal-true',
      displayName: 'Tester',
      hasStairKey: true,
      hasFlashlight: true,
      hasTalisman: true,
      sealDescentActive: true,
      nowMs: 80_000,
    });
    expect(sealClimax.ok).toBe(true);
    expect(sealClimax.progressStep).toBe('sealing_climax_start');
    expect(puzzle.sealingClimaxActive).toBe(true);
    expect(puzzle.demonSealed).toBe(false);

    // Resolving moral choice ('release' -> spirit_freed, second call rejected)
    const releaseRes = puzzle.resolveSealChoice('release');
    expect(releaseRes.ok).toBe(true);
    expect(releaseRes.ending).toBe('spirit_freed');
    expect(puzzle.demonSealed).toBe(true);
    expect(puzzle.sealingClimaxActive).toBe(false);
    expect(puzzle.resolveSealChoice('seal').ok).toBe(false);

    // Verify alternate 'seal' branch resolves to 'demon_sealed' & ghost never uses text subtitles
    const puzzleSealBranch = new HorrorPuzzleEngine(42);
    expect(puzzleSealBranch.resolveSealChoice('seal').ok).toBe(false);
    puzzleSealBranch.sealingClimaxActive = true;
    const sealRes = puzzleSealBranch.resolveSealChoice('seal');
    expect(sealRes.ok).toBe(true);
    expect(sealRes.ending).toBe('demon_sealed');
    expect(HORROR_CONFIG.doppelganger.twistLine).toBe('');
  });

  it('runs Floor 1 zero-chase Corner-Peek & Flee, Floor 2 dormant Doppelgänger mode, and Floor 3 Compass 5s + Pounding + Blood-Red Surge', () => {
    const ai = new HorrorAiEngine(42);
    const emptyClosed = new Set<string>();

    // --- FLOOR 1: ZERO CHASE, Calm Grace Period + Rare Corner-Peek & Flee ---
    ai.enterFloor1PeekMode(1000);
    const peek = HORROR_CORNER_PEEKS[0]!;
    const pF1: HorrorAiPlayerView = {
      sessionId: 's1',
      floor: 1,
      x: (peek.triggerMinX + peek.triggerMaxX) * 0.5,
      z: (peek.triggerMinZ + peek.triggerMaxZ) * 0.5,
      yaw: Math.PI, // initially looking away (+Z)
      crouching: false,
      flashlightOn: true,
      hidingSpotId: null,
      safeUntilMs: 0,
      caught: false,
    };
    // During initial 18s grace period, ghost stays dormant so spawn isn't spammed
    ai.tick({
      dtSec: 0.1,
      nowMs: 6_000,
      players: new Map([['s1', pF1]]),
      closedDoors: emptyClosed,
      blackoutActive: false,
      roofChaseActive: false,
    });
    expect(ai.state).toBe('DORMANT');

    // After grace period expires, first corner peek triggers cleanly
    const outPeekSpawn = ai.tick({
      dtSec: 0.1,
      nowMs: 20_000,
      players: new Map([['s1', pF1]]),
      closedDoors: emptyClosed,
      blackoutActive: false,
      roofChaseActive: false,
    });
    expect(outPeekSpawn.caughtSessionId).toBeNull();
    expect(ai.state).toBe('PEEKING');

    // Player turns directly toward the peeking Red-Eyed Demon -> immediately flees!
    const lookYaw = Math.atan2(-(ai.x - pF1.x), -(ai.z - pF1.z));
    const outPeekSpotted = ai.tick({
      dtSec: 0.1,
      nowMs: 20_200,
      players: new Map([['s1', { ...pF1, yaw: lookYaw }]]),
      closedDoors: emptyClosed,
      blackoutActive: false,
      roofChaseActive: false,
    });
    expect(outPeekSpotted.peekFled).toBe(true);
    expect(outPeekSpotted.caughtSessionId).toBeNull();
    expect(ai.state).toBe('FLEEING');

    // --- FLOOR 2 (NORMAL): Dormant so Doppelgänger trial & plot twist play cleanly without demon chase! ---
    ai.enterFloor2DoppelgangerMode();
    const pF2Normal: HorrorAiPlayerView = {
      sessionId: 's1',
      floor: 2,
      x: 1.55,
      z: 9.6,
      yaw: 0,
      crouching: false,
      flashlightOn: true,
      hidingSpotId: null,
      safeUntilMs: 0,
      caught: false,
    };
    const outF2Dormant = ai.tick({
      dtSec: 0.1,
      nowMs: 47_000,
      players: new Map([['s1', pF2Normal]]),
      closedDoors: emptyClosed,
      boltedDoors: emptyClosed,
      blackoutActive: false,
      roofChaseActive: false,
    });
    expect(ai.state).toBe('DORMANT');
    expect(outF2Dormant.compassAlarm).toBe(false);
    expect(outF2Dormant.caughtSessionId).toBeNull();

    // --- FLOOR 3: Relocated Brass Compass Calm Exploration + 5s Warning + Bolted Door Pounding ---
    ai.enterFloor3CompassMode(30_000);
    // Player is inside f3_front (safe room) while demon targets f3_dev3!
    const safeRoom = HORROR_F3_ROOMS.find((r) => r.id === 'f3_front')!;
    const demonRoom = HORROR_F3_ROOMS.find((r) => r.id === 'f3_dev3')!;
    const pF3: HorrorAiPlayerView = {
      sessionId: 's1',
      floor: 3,
      x: safeRoom.demonSpawnX,
      z: safeRoom.demonSpawnZ,
      yaw: 0,
      crouching: false,
      flashlightOn: true,
      hidingSpotId: null,
      safeUntilMs: 0,
      caught: false,
    };
    // Trigger WARNING after firstWarningMs (16s)
    const outAlarm = ai.tick({
      dtSec: 0.1,
      nowMs: 47_000,
      players: new Map([['s1', pF3]]),
      closedDoors: new Set([safeRoom.doorId]),
      boltedDoors: new Set([safeRoom.doorId]),
      blackoutActive: false,
      roofChaseActive: false,
    });
    expect(outAlarm.compassAlarm).toBe(true);
    expect(ai.compassState).toBe('WARNING');
    expect(ai.getCompassSnapshot(3, 47_100).state).toBe('WARNING');

    // Force target room to f3_dev3 while player is bolted inside f3_front -> enters POUNDING after 5s!
    ai.compassTargetRoom = demonRoom;
    const outPound = ai.tick({
      dtSec: 0.1,
      nowMs: 52_100,
      players: new Map([['s1', pF3]]),
      closedDoors: new Set([safeRoom.doorId]),
      boltedDoors: new Set([safeRoom.doorId]),
      blackoutActive: false,
      roofChaseActive: false,
    });
    expect(ai.compassState).toBe('POUNDING');
    expect(ai.state).toBe('POUNDING');
    expect(outPound.poundingDoorId).toBe(safeRoom.doorId);
    expect(outPound.caughtSessionId).toBeNull();

    // After 6s of pounding, demon leaves and compass returns to CALM!
    ai.tick({
      dtSec: 0.1,
      nowMs: 58_500,
      players: new Map([['s1', pF3]]),
      closedDoors: new Set([safeRoom.doorId]),
      boltedDoors: new Set([safeRoom.doorId]),
      blackoutActive: false,
      roofChaseActive: false,
    });
    expect(ai.compassState).toBe('CALM');
    expect(ai.state).toBe('DORMANT');

    // --- FLOOR 3: Blood-Red Surge detects active flashlight in the open ---
    ai.enterFloor3CompassMode(70_000);
    ai.redSurgeState = 'ACTIVE';
    ai.redSurgePhaseUntilMs = 85_000;
    const pF3Dark: HorrorAiPlayerView = {
      sessionId: 's1',
      floor: 3,
      x: 1.95,
      z: 8.8,
      yaw: 0,
      crouching: true,
      sprinting: false,
      moving: false,
      flashlightOn: false,
      hidingSpotId: null,
      safeUntilMs: 0,
      caught: false,
    };
    ai.tick({
      dtSec: 0.1,
      nowMs: 71_000,
      players: new Map([['s1', pF3Dark]]),
      closedDoors: emptyClosed,
      boltedDoors: emptyClosed,
      blackoutActive: false,
      roofChaseActive: false,
    });
    expect(ai.state).toBe('DORMANT'); // Dark & crouched -> safe during Blood-Red Surge!

    // Turn flashlight ON during Blood-Red Surge -> immediately spotted & chased!
    const outSurgeSpot = ai.tick({
      dtSec: 0.1,
      nowMs: 71_200,
      players: new Map([['s1', { ...pF3Dark, flashlightOn: true }]]),
      closedDoors: emptyClosed,
      boltedDoors: emptyClosed,
      blackoutActive: false,
      roofChaseActive: false,
    });
    expect(outSurgeSpot.spottedPlayer).toBe(true);
    expect(ai.state).toBe('CHASE');

    // --- ENRAGED SEAL DESCENT on Floor 2: bypasses calm Compass cycle & relentlessly pursues + smashes bolted doors faster! ---
    ai.enterEnragedSealDescent(2, 90_000, { x: 0.68, z: 8.2 });
    expect(ai.enragedMode).toBe(true);
    expect(ai.getMonsterSnapshot(2, 0.68, 8.2).enraged).toBe(true);
    expect(ai.getCompassSnapshot(2, 90_100).state).toBe('INTERFERENCE');
    const pF2Descent: HorrorAiPlayerView = {
      sessionId: 's1',
      floor: 2,
      x: 2.1,
      z: 8.18,
      yaw: 0,
      crouching: false,
      flashlightOn: true,
      hidingSpotId: null,
      safeUntilMs: 0,
      caught: false,
    };
    const outEnragedMove = ai.tick({
      dtSec: 0.1,
      nowMs: 91_500,
      players: new Map([['s1', pF2Descent]]),
      closedDoors: new Set(['door_f2_wc2']),
      boltedDoors: new Set(['door_f2_wc2']),
      blackoutActive: false,
      roofChaseActive: false,
    });
    expect(ai.state === 'CHASE' || ai.state === 'POUNDING').toBe(true);
    expect(outEnragedMove.caughtSessionId).toBeNull();

    // Single entity only — legacy statue snapshot is always inactive
    expect(ai.getStatueSnapshot(2).active).toBe(false);
    expect(ai.getStatueSnapshot(3).active).toBe(false);
  });

  it('enforces HorrorDirector jumpscare cooldown gap and per-floor limits', () => {
    const dir = new HorrorDirector(777, 0);
    const first = dir.triggerNamedScare('email_behind_jumpscare', 1, 100_000);
    expect(first).not.toBeNull();
    const tooSoon = dir.triggerNamedScare('locker_face_jumpscare', 1, 120_000);
    expect(tooSoon).toBeNull();
    const later = dir.triggerNamedScare('locker_face_jumpscare', 1, 200_000);
    expect(later).not.toBeNull();
  });

  it('keeps Floor 1 ghost strictly distant (>=4.8m), motionless when looked away, and fleeing strictly away when spotted', () => {
    const ai = new HorrorAiEngine(99);
    const emptyClosed = new Set<string>();
    ai.enterFloor1PeekMode(0);

    const peek = HORROR_CORNER_PEEKS[0]!;
    const playerFar: HorrorAiPlayerView = {
      sessionId: 'p1',
      floor: 1,
      x: (peek.triggerMinX + peek.triggerMaxX) * 0.5,
      z: (peek.triggerMinZ + peek.triggerMaxZ) * 0.5,
      yaw: Math.PI, // Facing south (looking AWAY from north doorway!)
      crouching: false,
      flashlightOn: true,
      hidingSpotId: null,
      safeUntilMs: 0,
      caught: false,
    };

    // Standing inside stairwell hall at (2.5, 5.2) where every peek is too close or blocked -> MUST stay DORMANT!
    ai.tick({
      dtSec: 0.1,
      nowMs: 25_000,
      players: new Map([['p1', { ...playerFar, x: 2.5, z: 5.2 }]]),
      closedDoors: emptyClosed,
      blackoutActive: false,
      roofChaseActive: false,
    });
    expect(ai.state).toBe('DORMANT');

    // Player in distant zone -> spawns far away (>= 4.8m) in stationary PEEKING state
    ai.tick({
      dtSec: 0.1,
      nowMs: 25_100,
      players: new Map([['p1', playerFar]]),
      closedDoors: emptyClosed,
      blackoutActive: false,
      roofChaseActive: false,
    });
    expect(ai.state).toBe('PEEKING');
    const spawnX = ai.x;
    const spawnZ = ai.z;
    const spawnDist = Math.hypot(spawnX - playerFar.x, spawnZ - playerFar.z);
    expect(spawnDist).toBeGreaterThanOrEqual(HORROR_CONFIG.haunts.f1PeekMinDist);

    // Player stays looking AWAY for 6 full seconds -> ghost MUST NOT creep or move even 1mm closer!
    for (let i = 1; i <= 60; i++) {
      const outAway = ai.tick({
        dtSec: 0.1,
        nowMs: 25_100 + i * 100,
        players: new Map([['p1', playerFar]]),
        closedDoors: emptyClosed,
        blackoutActive: false,
        roofChaseActive: false,
      });
      expect(outAway.caughtSessionId).toBeNull();
      expect(ai.state).toBe('PEEKING');
      expect(ai.currentSpeed).toBe(0);
      expect(ai.x).toBe(spawnX);
      expect(ai.z).toBe(spawnZ);
    }

    // Player turns directly to spot the distant ghost -> IMMEDIATELY flees AWAY!
    const lookYaw = Math.atan2(-(ai.x - playerFar.x), -(ai.z - playerFar.z));
    const spottedOut = ai.tick({
      dtSec: 0.1,
      nowMs: 31_200,
      players: new Map([['p1', { ...playerFar, yaw: lookYaw }]]),
      closedDoors: emptyClosed,
      blackoutActive: false,
      roofChaseActive: false,
    });
    expect(spottedOut.peekFled).toBe(true);
    expect(spottedOut.caughtSessionId).toBeNull();
    expect(ai.state).toBe('FLEEING');

    // While fleeing, distance from player MUST strictly increase until vanishing back to DORMANT
    let prevDist = spawnDist;
    let reachedDormant = false;
    for (let i = 1; i <= 20; i++) {
      ai.tick({
        dtSec: 0.1,
        nowMs: 31_200 + i * 100,
        players: new Map([['p1', { ...playerFar, yaw: lookYaw }]]),
        closedDoors: emptyClosed,
        blackoutActive: false,
        roofChaseActive: false,
      });
      if (ai.state === 'DORMANT') {
        reachedDormant = true;
        break;
      }
      const curDist = Math.hypot(ai.x - playerFar.x, ai.z - playerFar.z);
      expect(curDist).toBeGreaterThan(prevDist);
      prevDist = curDist;
    }
    expect(reachedDormant).toBe(true);

    // Second sighting: approaching closer than 4.2m without even looking directly triggers immediate retreat!
    ai.requestDistantFloor1Peek(40_000, 0);
    const peek2 = HORROR_CORNER_PEEKS[2]!; // Pantry trigger -> SIED doorway peek
    const pPantry: HorrorAiPlayerView = {
      ...playerFar,
      x: (peek2.triggerMinX + peek2.triggerMaxX) * 0.5,
      z: (peek2.triggerMinZ + peek2.triggerMaxZ) * 0.5,
      yaw: 0, // facing North wall (away from South SIED doorway)
    };
    ai.tick({
      dtSec: 0.1,
      nowMs: 40_100,
      players: new Map([['p1', pPantry]]),
      closedDoors: emptyClosed,
      blackoutActive: false,
      roofChaseActive: false,
    });
    expect(ai.state).toBe('PEEKING');
    const distBeforeStep = Math.hypot(ai.x - pPantry.x, ai.z - pPantry.z);
    expect(distBeforeStep).toBeGreaterThanOrEqual(HORROR_CONFIG.haunts.f1PeekMinDist);

    // Step within 4.0m (< 4.2m retreat threshold) still looking away -> ghost bolts AWAY immediately!
    const closeRetreatOut = ai.tick({
      dtSec: 0.1,
      nowMs: 40_200,
      players: new Map([['p1', { ...pPantry, x: ai.x, z: ai.z - 3.9 }]]),
      closedDoors: emptyClosed,
      blackoutActive: false,
      roofChaseActive: false,
    });
    expect(closeRetreatOut.peekFled).toBe(true);
    expect(ai.state).toBe('FLEEING');

    // HorrorDirector on Floor 1 MUST NEVER emit close corner_peek/corridor_dart_shadow or nudge patrol closer!
    const dir = new HorrorDirector(1234, 0);
    for (let step = 0; step < 300; step++) {
      const res = dir.tick({
        nowMs: 100_000 + step * 2_000,
        dtSec: 2.0,
        phase: 'FLOOR1_HUNT',
        playerFloor: 1,
        playerX: 2.5,
        playerZ: 12.0,
        monsterFloor: 1,
        monsterDist: 9.0,
        monsterChasing: false,
      });
      expect(res.nudgePatrolNearPlayer).toBe(false);
      for (const sc of res.scares) {
        expect(sc.scareId).not.toBe('corner_peek');
        expect(sc.scareId).not.toBe('corridor_dart_shadow');
      }
    }
  });

  it('rejects HorrorRoom join without a valid one-time Redis entry ticket', async () => {
    const tickets = new Map<string, string>();
    setDeps({
      api: {
        horrorStart: vi.fn(async () => ({ runId: 'run-1', seed: 99, startedAt: new Date().toISOString() })),
      } as never,
      redis: {
        getdel: vi.fn(async (k: string) => {
          const v = tickets.get(k) ?? null;
          tickets.delete(k);
          return v;
        }),
      } as never,
    });

    const session = {
      userId: 'u-horror-1',
      role: 'player',
      displayName: 'Player1',
      statusText: '',
      fame: 0,
      appearance: {} as never,
      muted: [],
    };
    const authorize = (
      HorrorRoom as unknown as { authorizeJoin: (s: unknown, o: Record<string, unknown>) => Promise<unknown> }
    ).authorizeJoin;

    await expect(authorize(session, { ownerId: 'u-horror-1' })).rejects.toThrow(/vé vào/i);

    tickets.set('horror:entry:u-horror-1', 'valid-ticket');
    const authed = (await authorize(session, { ownerId: 'u-horror-1' })) as {
      horrorInit?: { runId: string };
    };
    expect(authed.horrorInit?.runId).toBe('run-1');
    await expect(authorize(session, { ownerId: 'u-horror-1' })).rejects.toThrow(/vé vào/i);
  });

  it('supports 1-4 player co-op: starting with flashlight only, 4-player lobby, host start, and non-pausing co-op', async () => {
    const { createServer } = await import('node:http');
    const { Server } = await import('@colyseus/core');
    const { WebSocketTransport } = await import('@colyseus/ws-transport');
    const { Client } = await import('colyseus.js');
    const { DEFAULT_APPEARANCE } = await import('@cozy/game-data');

    const tickets = new Map<string, string>();
    const openLobbies = new Map<string, string>();
    const roomKey = 'coop:VPD4K9';
    let runSeq = 0;

    setDeps({
      api: {
        session: async (token: string) => ({
          userId: token,
          displayName: `Dev_${token}`,
          role: 'player',
          statusText: '',
          fame: 0,
          appearance: { ...DEFAULT_APPEARANCE },
          muted: [],
        }),
        horrorStart: vi.fn(async () => ({
          runId: `run-coop-${++runSeq}`,
          seed: 4242,
          startedAt: new Date().toISOString(),
        })),
        horrorAbandon: vi.fn(async () => ({ ok: true })),
        horrorComplete: vi.fn(async () => ({
          runId: 'run-coop-1',
          clearMs: 320_000,
          caughtCount: 0,
          partySize: 4,
          coinAwarded: 900,
          fameAwarded: 40,
          speedBonusCoin: 200,
          noCatchBonusCoin: 100,
          coopBonusCoin: 100,
          overDailyCap: false,
          firstClearUnlocked: false,
          unlockedTitle: null,
          grantedItemId: null,
          grantedItemName: null,
          flaggedImpossibleSpeed: false,
          rankAllTime: 1,
          rankWeekly: 1,
        })),
      } as never,
      redis: {
        hset: vi.fn(async (_h: string, k: string, v: string) => {
          openLobbies.set(k, v);
          return 1;
        }),
        hdel: vi.fn(async (_h: string, k: string) => {
          openLobbies.delete(k);
          return 1;
        }),
        getdel: vi.fn(async (k: string) => {
          const v = tickets.get(k) ?? null;
          tickets.delete(k);
          return v;
        }),
      } as never,
    });

    const http = createServer();
    const server = new Server({
      transport: new WebSocketTransport({ server: http }),
      greet: false,
      gracefullyShutdown: false,
    });
    server.define('horror', HorrorRoom).filterBy(['roomKey']);
    const joined: Array<Awaited<ReturnType<InstanceType<typeof Client>['joinOrCreate']>>> = [];

    try {
      await server.listen(0, '127.0.0.1');
      const addr = http.address() as { port: number };
      const ws = `ws://127.0.0.1:${addr.port}`;

      const snapshots = new Map<string, HorrorSnapshot>();
      for (let i = 1; i <= 4; i++) {
        const uid = `coop_u${i}`;
        tickets.set(
          `horror:entry:${uid}`,
          JSON.stringify({ mode: 'coop', roomKey, lobbyCode: 'VPD4K9', partyId: null }),
        );
        const r = await new Client(ws).joinOrCreate('horror', {
          token: uid,
          roomKey,
          mode: 'coop',
          lobbyCode: 'VPD4K9',
        });
        r.onMessage('horror:snapshot', (snap) => {
          snapshots.set(uid, snap as HorrorSnapshot);
        });
        r.onMessage('*', () => undefined);
        joined.push(r);
      }

      expect(new Set(joined.map((r) => r.roomId)).size).toBe(1);
      await expect
        .poll(() => {
          const s = snapshots.get('coop_u1');
          return (
            s &&
            s.lobby.playerCount === 4 &&
            s.teammates.length === 3 &&
            s.lobby.canPauseWorld === false &&
            s.player.hasFlashlight === true &&
            s.player.spareBatteries === 0 &&
            s.player.hasStairKey === false &&
            s.player.hasTalisman === false
          );
        })
        .toBe(true);

      // Host starts run -> room locks & transitions to FLOOR1_QUIET!
      joined[0]!.send('horror:begin', {});
      await expect.poll(() => snapshots.get('coop_u1')?.phase).toBe('FLOOR1_QUIET');

      // Pause in Co-op must NOT pause world
      joined[0]!.send('horror:pause', { paused: true });
      await new Promise((r) => setTimeout(r, 150));
      expect(snapshots.get('coop_u1')?.progress.paused).toBe(false);

      // Quick radio ping broadcasts to all teammates!
      joined[1]!.send('horror:quick_chat', { kind: 'regroup' });
      await expect.poll(() => (snapshots.get('coop_u1')?.pings.length ?? 0) > 0).toBe(true);

      // Late-mounting client simulation: sending `horror:sync` immediately re-delivers both `horror:init` and `horror:snapshot`
      let syncInitSeed = 0;
      let syncSnapPhase: string | null = null;
      joined[0]!.onMessage('horror:init', (ev: { seed?: number }) => {
        syncInitSeed = ev.seed ?? 0;
      });
      joined[0]!.onMessage('horror:snapshot', (snap) => {
        syncSnapPhase = (snap as HorrorSnapshot).phase;
      });
      joined[0]!.send('horror:sync', {});
      await expect.poll(() => syncInitSeed > 0 && syncSnapPhase === 'FLOOR1_QUIET').toBe(true);
    } finally {
      for (const r of joined) {
        try {
          await r.leave();
        } catch {
          /* ignore */
        }
      }
      await server.gracefullyShutdown(false);
    }
  });

  it('restarts the entire run from Floor 1 when choosing the wrong Floor 2 Doppelgänger twin', async () => {
    const { createServer } = await import('node:http');
    const { Server } = await import('@colyseus/core');
    const { WebSocketTransport } = await import('@colyseus/ws-transport');
    const { Client } = await import('colyseus.js');
    const { DEFAULT_APPEARANCE } = await import('@cozy/game-data');

    const roomKey = 'solo:doppel_reset_u1';
    const tickets = new Map<string, string>();
    tickets.set(
      'horror:entry:doppel_reset_u1',
      JSON.stringify({ mode: 'solo', roomKey, lobbyCode: null, partyId: null }),
    );
    const redisMock = {
      getdel: vi.fn(async (key: string) => {
        const val = tickets.get(key) ?? null;
        tickets.delete(key);
        return val;
      }),
      hset: vi.fn(async () => 1),
      hdel: vi.fn(async () => 1),
      hgetall: vi.fn(async () => ({})),
    };
    const createdRooms: HorrorRoom[] = [];
    setDeps({
      api: {
        session: async (token: string) => ({
          userId: token,
          displayName: 'Tester Reset',
          role: 'player',
          statusText: '',
          fame: 0,
          appearance: { ...DEFAULT_APPEARANCE },
          muted: [],
        }),
        horrorStart: vi.fn(async () => ({
          runId: 'run_doppel_reset',
          seed: 424242,
          startedAt: new Date().toISOString(),
        })),
        horrorComplete: vi.fn(),
        horrorAbandon: vi.fn(async () => ({ ok: true })),
        postTelemetry: vi.fn(async () => ({ ok: true })),
      } as never,
      redis: redisMock as never,
    });

    const http = createServer();
    const server = new Server({
      transport: new WebSocketTransport({ server: http }),
      greet: false,
      gracefullyShutdown: false,
    });
    class TestResetHorrorRoom extends HorrorRoom {
      override onCreate(opts: Parameters<HorrorRoom['onCreate']>[0]) {
        super.onCreate(opts);
        createdRooms.push(this);
      }
    }
    server.define('horror', TestResetHorrorRoom).filterBy(['roomKey']);
    let conn: Awaited<ReturnType<InstanceType<typeof Client>['joinOrCreate']>> | null = null;

    try {
      await server.listen(0, '127.0.0.1');
      const addr = http.address() as { port: number };
      const ws = `ws://127.0.0.1:${addr.port}`;

      const events: {
        latestSnap: HorrorSnapshot | null;
        caughtEv: { restartFromStart?: boolean; checkpointFloor?: number } | null;
        respawnEv: { floor?: number; resetRun?: boolean } | null;
      } = { latestSnap: null, caughtEv: null, respawnEv: null };

      conn = await new Client(ws).joinOrCreate('horror', {
        token: 'doppel_reset_u1',
        roomKey,
        mode: 'solo',
      });
      conn.onMessage('horror:snapshot', (s) => {
        events.latestSnap = s as HorrorSnapshot;
      });
      conn.onMessage('horror:caught', (ev) => {
        events.caughtEv = ev as { restartFromStart?: boolean; checkpointFloor?: number };
      });
      conn.onMessage('horror:respawn', (ev) => {
        events.respawnEv = ev as { floor?: number; resetRun?: boolean };
      });
      conn.onMessage('*', () => undefined);

      conn.send('horror:begin', {});
      await expect.poll(() => events.latestSnap?.phase).toBe('FLOOR1_QUIET');
      const activeRoom = createdRooms[0] ?? null;
      expect(activeRoom).not.toBeNull();

      // Stage player on Floor 2 in INVESTIGATING phase with Floor 1 progress completed
      const rAny = activeRoom as unknown as {
        checkpointFloor: number;
        sharedHasStairKey: boolean;
        puzzle: HorrorPuzzleEngine;
        playersRuntime: Map<string, { floor: number; hasStairKey: boolean }>;
      };
      rAny.checkpointFloor = 2;
      rAny.sharedHasStairKey = true;
      rAny.puzzle.breakerOn = true;
      rAny.puzzle.f1StairUnlocked = true;
      rAny.puzzle.doppelStage = 'INVESTIGATING';
      for (const rt of rAny.playersRuntime.values()) {
        rt.floor = 2;
        rt.hasStairKey = true;
      }

      // Accuse the WRONG twin -> must emit restartFromStart caught event!
      const wrongSide = rAny.puzzle.solution.f2FakeTwinSide === 'A' ? 'B' : 'A';
      conn.send('horror:doppel_accuse', { side: wrongSide, requestId: 'wrong-reset-req-1' });
      await expect.poll(() => events.caughtEv?.restartFromStart).toBe(true);
      expect(events.caughtEv?.checkpointFloor).toBe(1);

      // Wait for automatic respawn back to Floor 1 from scratch!
      await expect.poll(() => events.respawnEv?.resetRun, { timeout: 5_000 }).toBe(true);
      expect(events.respawnEv?.floor).toBe(1);
      await expect
        .poll(() => {
          const s = events.latestSnap;
          return (
            s &&
            s.phase === 'FLOOR1_QUIET' &&
            s.floor === 1 &&
            s.player.hasStairKey === false &&
            s.player.hasFloor2Key === false &&
            s.progress.breakerOn === false &&
            s.doppelganger?.stage === 'IDLE'
          );
        })
        .toBe(true);
    } finally {
      try {
        await conn?.leave();
      } catch {
        /* ignore */
      }
      await server.gracefullyShutdown(false);
    }
  });
});
