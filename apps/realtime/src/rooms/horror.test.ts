import { describe, expect, it, vi } from 'vitest';
import {
  HORROR_CONFIG,
  HORROR_CORNER_PEEKS,
  HORROR_F2_ROOMS,
  getHorrorInteractable,
  type HorrorSnapshot,
} from '@cozy/game-data';
import { HorrorAiEngine, type HorrorAiPlayerView } from './horror-ai.js';
import { HorrorDirector } from './horror-director.js';
import { HorrorPuzzleEngine } from './horror-puzzle.js';
import { HorrorRoom } from './horror.js';
import { setDeps } from './base.js';

describe('VietProDev Horror server modules (Red-Eyed Demon AI, Compass, Door Bolting, Floor 3 Red Surge, Co-op)', () => {
  it('enforces F1 key progression, F2 keypad -> T3 unlock, door bolting, and 3 F3 cursed servers -> rooftop unlock', () => {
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

    // 5. Door bolting closes & bolts a Floor 2 room door in one [Q] action, then unbolts cleanly
    const boltRes = puzzle.boltDoor({
      floor: 2,
      playerX: 0.65,
      playerZ: 4.1,
      doorId: 'door_f2_empty',
    });
    expect(boltRes.ok).toBe(true);
    expect(boltRes.doorChanged?.open).toBe(false);
    expect(boltRes.doorChanged?.bolted).toBe(true);
    expect(puzzle.getBoltedDoorSet(2).has('door_f2_empty')).toBe(true);

    // 6. Floor 2 Brass Compass pickup
    const compass = getHorrorInteractable('compass_f2_table')!;
    const compRes = puzzle.interact({
      floor: 2,
      playerX: compass.standX,
      playerZ: compass.standZ,
      targetId: compass.id,
      requestId: 'req-compass-1',
      displayName: 'Tester',
      hasStairKey: true,
      hasFlashlight: true,
      nowMs: 7000,
    });
    expect(compRes.ok).toBe(true);
    expect(compRes.pickupKind).toBe('compass');

    // 7. Floor 2 Keypad locks out after 3 wrong guesses, then unlocks door_f2_stair_t3!
    const kp = getHorrorInteractable('keypad_floor2_t3')!;
    const wrongCode = puzzle.solution.rooftopCode === '0000' ? '1111' : '0000';
    for (let i = 1; i <= HORROR_CONFIG.keypad.maxWrong; i++) {
      const r = puzzle.submitKeypad({
        floor: 2,
        playerX: kp.standX,
        playerZ: kp.standZ,
        code: wrongCode,
        requestId: `kp-wrong-${i}`,
        nowMs: 10_000 + i * 1000,
      });
      expect(r.unlocked).toBe(false);
      if (i === HORROR_CONFIG.keypad.maxWrong) expect(r.lockedOut).toBe(true);
    }
    const afterLockout = puzzle.submitKeypad({
      floor: 2,
      playerX: kp.standX,
      playerZ: kp.standZ,
      code: puzzle.solution.rooftopCode,
      requestId: 'kp-right-after',
      nowMs: 50_000,
    });
    expect(afterLockout.unlocked).toBe(true);
    expect(puzzle.f2StairUnlocked).toBe(true);
    expect(puzzle.doorStates.get('door_f2_stair_t3')?.locked).toBe(false);

    // 8. Floor 3: shutting down all 3 cursed servers (including last-room main server) unlocks door_f3_rooftop_gate!
    const cursedIds = ['cursed_server_back', 'cursed_server_dev', 'cursed_server_exec'];
    cursedIds.forEach((cid, idx) => {
      const srv = getHorrorInteractable(cid)!;
      const res = puzzle.interact({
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
        expect(puzzle.rooftopUnlocked).toBe(false);
      } else {
        expect(res.progressStep).toBe('rooftop_unlocked');
        expect(puzzle.serverRepaired).toBe(true);
        expect(res.notebookEntry?.id).toBe('log_f3_main_server_truth');
        expect(puzzle.rooftopUnlocked).toBe(true);
        expect(puzzle.doorStates.get('door_f3_rooftop_gate')?.open).toBe(true);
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

    const sealDone = puzzle.interact({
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
    expect(sealDone.ok).toBe(true);
    expect(sealDone.progressStep).toBe('demon_sealed');
    expect(puzzle.demonSealed).toBe(true);
  });

  it('runs Floor 1 zero-chase Corner-Peek & Flee, Floor 2 Compass 5s + Bolted Door Pounding, and Floor 3 Blood-Red Surge', () => {
    const ai = new HorrorAiEngine(42);
    const emptyClosed = new Set<string>();

    // --- FLOOR 1: ZERO CHASE, Corner-Peek & Flee ---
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
    const outPeekSpawn = ai.tick({
      dtSec: 0.1,
      nowMs: 6000,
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
      nowMs: 6200,
      players: new Map([['s1', { ...pF1, yaw: lookYaw }]]),
      closedDoors: emptyClosed,
      blackoutActive: false,
      roofChaseActive: false,
    });
    expect(outPeekSpotted.peekFled).toBe(true);
    expect(outPeekSpotted.caughtSessionId).toBeNull();
    expect(ai.state).toBe('FLEEING');

    // --- FLOOR 2: Brass Compass 5s Warning + Bolted Door Pounding ---
    ai.enterFloor2CompassMode(10_000);
    // Player is inside f2_classroom (safe room) while demon targets f2_empty!
    const safeRoom = HORROR_F2_ROOMS.find((r) => r.id === 'f2_classroom')!;
    const demonRoom = HORROR_F2_ROOMS.find((r) => r.id === 'f2_empty')!;
    const pF2: HorrorAiPlayerView = {
      sessionId: 's1',
      floor: 2,
      x: safeRoom.demonSpawnX,
      z: safeRoom.demonSpawnZ,
      yaw: 0,
      crouching: false,
      flashlightOn: true,
      hidingSpotId: null,
      safeUntilMs: 0,
      caught: false,
    };
    // Trigger WARNING
    const outAlarm = ai.tick({
      dtSec: 0.1,
      nowMs: 18_000,
      players: new Map([['s1', pF2]]),
      closedDoors: new Set([safeRoom.doorId]),
      boltedDoors: new Set([safeRoom.doorId]),
      blackoutActive: false,
      roofChaseActive: false,
    });
    expect(outAlarm.compassAlarm).toBe(true);
    expect(ai.compassState).toBe('WARNING');

    // Force target room to f2_empty while player is bolted inside f2_classroom -> enters POUNDING after 5s!
    ai.compassTargetRoom = demonRoom;
    const outPound = ai.tick({
      dtSec: 0.1,
      nowMs: 23_100,
      players: new Map([['s1', pF2]]),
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
      nowMs: 29_500,
      players: new Map([['s1', pF2]]),
      closedDoors: new Set([safeRoom.doorId]),
      boltedDoors: new Set([safeRoom.doorId]),
      blackoutActive: false,
      roofChaseActive: false,
    });
    expect(ai.compassState).toBe('CALM');
    expect(ai.state).toBe('DORMANT');

    // --- FLOOR 3: Blood-Red Surge detects active flashlight in the open ---
    ai.wakeOnFloor(3, 40_000, { x: 0.85, z: 1.8 });
    ai.redSurgeState = 'ACTIVE';
    ai.redSurgePhaseUntilMs = 55_000;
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
      nowMs: 41_000,
      players: new Map([['s1', pF3Dark]]),
      closedDoors: emptyClosed,
      boltedDoors: emptyClosed,
      blackoutActive: false,
      roofChaseActive: false,
    });
    expect(ai.state).toBe('PATROL'); // Dark & crouched -> safe during Blood-Red Surge!

    // Turn flashlight ON during Blood-Red Surge -> immediately spotted & chased!
    const outSurgeSpot = ai.tick({
      dtSec: 0.1,
      nowMs: 41_200,
      players: new Map([['s1', { ...pF3Dark, flashlightOn: true }]]),
      closedDoors: emptyClosed,
      boltedDoors: emptyClosed,
      blackoutActive: false,
      roofChaseActive: false,
    });
    expect(outSurgeSpot.spottedPlayer).toBe(true);
    expect(ai.state).toBe('CHASE');

    // --- ENRAGED SEAL DESCENT on Floor 2: bypasses calm Compass cycle & relentlessly pursues + smashes bolted doors faster! ---
    ai.enterEnragedSealDescent(2, 60_000, { x: 0.68, z: 8.2 });
    expect(ai.enragedMode).toBe(true);
    expect(ai.getMonsterSnapshot(2, 0.68, 8.2).enraged).toBe(true);
    expect(ai.getCompassSnapshot(2, 60_100).state).toBe('INTERFERENCE');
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
      nowMs: 61_500,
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
});
