import type { Client } from '@colyseus/core';
import {
  ASCENT_SITES,
  VAL_ECONOMY,
  valDirectionToAim,
  type ValAgentId,
  type ValLobbySummary,
  type ValMatchSnapshot,
} from '@cozy/game-data';
import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../api.js';
import { PlayerState, RoomState } from '../schema.js';
import { BaseRoom, setDeps } from './base.js';
import { CyberNetRoom, type ValMatchEntry } from './cybernet.js';

type Handler = (client: Client, payload: unknown) => void;
type CyberNetInternals = {
  matches: Map<string, ValMatchEntry>;
  clientMatch: Map<string, string>;
  tick(dtMs: number): void;
};

function getSentPayloads<T = unknown>(client: Client, event: string): T[] {
  const calls = vi.mocked(client.send).mock.calls as unknown as [string, T][];
  return calls.filter(([type]) => type === event).map(([, payload]) => payload);
}

function getLatestPayload<T = unknown>(client: Client, event: string): T | undefined {
  const all = getSentPayloads<T>(client, event);
  return all[all.length - 1];
}

describe('CyberNetRoom authoritative multiplayer VALORANT server', () => {
  let room: CyberNetRoom;
  let internals: CyberNetInternals;
  let handlers: Map<string, Handler>;
  let host: Client;
  let guest: Client;
  let bystander: Client;

  const send = (type: string, client: Client, data: unknown = {}) => {
    const handler = handlers.get(type);
    if (!handler) throw new Error(`Missing handler for ${type}`);
    handler(client, data);
  };

  const makeClient = (sessionId: string, name = sessionId): Client => {
    const c = { sessionId, send: vi.fn() } as unknown as Client;
    room.clients.push(c);
    const p = new PlayerState();
    p.userId = `user_${sessionId}`;
    p.name = name;
    p.connected = true;
    room.state.players.set(sessionId, p);
    return c;
  };

  const getOnlyMatch = (): ValMatchEntry => {
    const list = [...internals.matches.values()];
    expect(list.length).toBe(1);
    return list[0]!;
  };

  const startDuelInCombat = (hostAgent: ValAgentId, guestAgent: ValAgentId): ValMatchEntry => {
    send('val:create_lobby', host, { mode: 'duel_1v1', name: 'Kèo Solo Ascent' });
    const match = getOnlyMatch();
    send('val:join_lobby', guest, { matchId: match.matchId });
    send('val:start_select', host);
    send('val:pick_agent', host, { agent: hostAgent });
    send('val:pick_agent', guest, { agent: guestAgent });
    send('val:lock_agent', host);
    send('val:lock_agent', guest);
    expect(match.sim.getPhase()).toBe('buy');

    send('val:ready_buy', host);
    send('val:ready_buy', guest);
    expect(match.sim.getPhase()).toBe('combat');
    return match;
  };

  beforeEach(() => {
    setDeps({
      api: {} as ApiClient,
      redis: {} as Redis,
    });
    handlers = new Map();
    vi.spyOn(BaseRoom.prototype as unknown as { setup(): void }, 'setup').mockImplementation(() => undefined);
    vi.spyOn(BaseRoom.prototype as unknown as { tick(dt: number): void }, 'tick').mockImplementation(
      () => undefined,
    );

    room = new CyberNetRoom();
    room.setState(new RoomState());
    vi.spyOn(room, 'onMessage').mockImplementation((type, callback) => {
      handlers.set(String(type), callback as Handler);
      return room;
    });

    host = makeClient('host', 'Bảo [Host]');
    guest = makeClient('guest', 'Minh [Guest]');
    bystander = makeClient('bystander', 'Khách Ngồi Net');

    room.onCreate();
    internals = room as unknown as CyberNetInternals;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('runs full 1v1 lobby lifecycle: create, switch team, join, host-only start select, pick & lock distinct agents -> buy phase', () => {
    // 1. Create duel_1v1 lobby
    send('val:create_lobby', host, { mode: 'duel_1v1', name: 'Đấu 1v1 HNT' });
    const match = getOnlyMatch();
    expect(match.sim.getPhase()).toBe('lobby');
    expect(match.sim.getParticipant('host')?.team).toBe('attack');

    const hostJoined = getLatestPayload<{ matchId: string; myId: string; snapshot: ValMatchSnapshot }>(
      host,
      'val:match_joined',
    );
    expect(hostJoined?.matchId).toBe(match.matchId);
    expect(hostJoined?.myId).toBe('host');
    expect(hostJoined?.snapshot.mode).toBe('duel_1v1');

    // Bystander can fetch lobbies via val:get_lobbies
    send('val:get_lobbies', bystander);
    const lobbies = getLatestPayload<ValLobbySummary[]>(bystander, 'val:lobbies_update');
    expect(lobbies).toHaveLength(1);
    expect(lobbies![0]!.matchId).toBe(match.matchId);
    expect(lobbies![0]!.humanCount).toBe(1);

    // 2. Host switches to defense before guest joins
    send('val:switch_team', host, { team: 'defense' });
    expect(match.sim.getParticipant('host')?.team).toBe('defense');

    // 3. Second player joins -> auto-assigned to open attack slot
    send('val:join_lobby', guest, { matchId: match.matchId });
    expect(match.sim.getParticipant('guest')?.team).toBe('attack');
    expect(getLatestPayload<{ myId: string }>(guest, 'val:match_joined')?.myId).toBe('guest');

    // Switching onto occupied 1v1 team is rejected with val:error
    send('val:switch_team', guest, { team: 'defense' });
    expect(getLatestPayload<{ code: string }>(guest, 'val:error')?.code).toBe('team_full');

    // 4. Non-host cannot start Agent Select
    send('val:start_select', guest);
    expect(getLatestPayload<{ code: string }>(guest, 'val:error')?.code).toBe('not_host');
    expect(match.sim.getPhase()).toBe('lobby');

    // Host starts Agent Select
    send('val:start_select', host);
    expect(match.sim.getPhase()).toBe('agent_select');

    // 5. Both pick & lock distinct agents -> transitions cleanly to buy phase!
    send('val:pick_agent', host, { agent: 'omen' });
    send('val:pick_agent', guest, { agent: 'jett' });
    send('val:lock_agent', host);
    expect(match.sim.getPhase()).toBe('agent_select'); // Still waiting for guest
    send('val:lock_agent', guest);
    expect(match.sim.getPhase()).toBe('buy');

    const finalSnap = getLatestPayload<ValMatchSnapshot>(host, 'val:match_state');
    expect(finalSnap?.phase).toBe('buy');
    expect(finalSnap?.participants.find((p) => p.id === 'host')?.agent).toBe('omen');
    expect(finalSnap?.participants.find((p) => p.id === 'guest')?.agent).toBe('jett');
  });

  it('rejects duplicate agent picks on the same team in coop_bots while allowing same agent on opposite teams', () => {
    // Co-op vs Bots: both humans are on Attack team
    send('val:create_lobby', host, { mode: 'coop_bots' });
    const coop = getOnlyMatch();
    send('val:join_lobby', guest, { matchId: coop.matchId });
    expect(coop.sim.getParticipant('host')?.team).toBe('attack');
    expect(coop.sim.getParticipant('guest')?.team).toBe('attack');

    send('val:start_select', host);
    send('val:pick_agent', host, { agent: 'jett' });
    expect(coop.sim.getParticipant('host')?.agent).toBe('jett');

    // Teammate picking same agent 'jett' must be rejected!
    send('val:pick_agent', guest, { agent: 'jett' });
    expect(getLatestPayload<{ code: string }>(guest, 'val:error')?.code).toBe('agent_taken_on_team');
    expect(coop.sim.getParticipant('guest')?.agent).toBeNull();

    // Teammate picking a distinct agent succeeds
    send('val:pick_agent', guest, { agent: 'sage' });
    expect(coop.sim.getParticipant('guest')?.agent).toBe('sage');

    // Leave coop match so both players can test opposite-team mirror pick in duel_1v1
    send('val:leave_lobby', host);
    send('val:leave_lobby', guest);
    expect(internals.matches.size).toBe(0);

    // Opposite team in duel_1v1 CAN pick the exact same agent!
    send('val:create_lobby', host, { mode: 'duel_1v1' });
    const duel = getOnlyMatch();
    send('val:join_lobby', guest, { matchId: duel.matchId, preferredTeam: 'defense' });
    send('val:start_select', host);
    send('val:pick_agent', host, { agent: 'jett' });
    send('val:pick_agent', guest, { agent: 'jett' });
    expect(duel.sim.getParticipant('host')?.agent).toBe('jett');
    expect(duel.sim.getParticipant('guest')?.agent).toBe('jett');
  });

  it('handles buy/sell/ready_buy skipping to combat and blocks outsiders from shooting, buying, or casting abilities', () => {
    send('val:create_lobby', host, { mode: 'duel_1v1' });
    const match = getOnlyMatch();
    send('val:join_lobby', guest, { matchId: match.matchId });
    send('val:start_select', host);
    send('val:pick_agent', host, { agent: 'phoenix' });
    send('val:pick_agent', guest, { agent: 'sage' });
    send('val:lock_agent', host);
    send('val:lock_agent', guest);
    expect(match.sim.getPhase()).toBe('buy');

    const pHost = match.sim.getParticipant('host')!;
    expect(pHost.creds).toBe(VAL_ECONOMY.pistolCreds);

    // Buy Ghost (500 creds)
    send('val:buy', host, { kind: 'weapon', itemId: 'ghost' });
    expect(pHost.secondary).toBe('ghost');
    expect(pHost.creds).toBe(300);

    // Try buying unaffordable Vandal -> val:error
    send('val:buy', host, { kind: 'weapon', itemId: 'vandal' });
    expect(getLatestPayload<{ code: string }>(host, 'val:error')?.code).toBe('insufficient_creds');

    // Sell Ghost -> full 100% refund
    send('val:sell', host, { kind: 'weapon', itemId: 'ghost' });
    expect(pHost.secondary).toBe('classic');
    expect(pHost.creds).toBe(800);

    // Buy Light Shield (400 creds) + Phoenix Curveball Q (250 creds)
    send('val:buy', host, { kind: 'shield', itemId: 'light' });
    send('val:buy', host, { kind: 'ability', itemId: 'Q' });
    expect(pHost.shield).toBe(25);
    expect(pHost.abilityCharges.Q).toBe(1);
    expect(pHost.creds).toBe(150);

    // Clear mocks to verify outsider cannot tamper with match or receive match_state
    vi.mocked(host.send).mockClear();
    vi.mocked(guest.send).mockClear();
    vi.mocked(bystander.send).mockClear();

    const snapBeforeOutsider = match.sim.getSnapshot();
    send('val:buy', bystander, { kind: 'weapon', itemId: 'ghost' });
    send('val:ready_buy', bystander);
    send('val:shoot', bystander, { aimYaw: 0, aimPitch: 0 });
    send('val:ability', bystander, { slot: 'E' });

    expect(match.sim.getSnapshot()).toEqual(snapBeforeOutsider);
    expect(getSentPayloads(bystander, 'val:match_state')).toHaveLength(0);
    expect(getSentPayloads(host, 'val:match_state')).toHaveLength(0);

    // Ready up both humans -> skips Buy Phase directly into Combat!
    send('val:ready_buy', host);
    expect(match.sim.getPhase()).toBe('buy');
    send('val:ready_buy', guest);
    expect(match.sim.getPhase()).toBe('combat');

    // Even in combat, outsider shooting or casting abilities has zero effect on the match
    const combatSnapBefore = match.sim.getSnapshot();
    send('val:shoot', bystander, { aimYaw: 0, aimPitch: 0 });
    send('val:ability', bystander, { slot: 'C' });
    expect(match.sim.getSnapshot()).toEqual(combatSnapBefore);
    expect(getSentPayloads(bystander, 'val:match_state')).toHaveLength(0);
  });

  it('enforces val:input anti-speedhack & NaN/Infinity rejection, and scopes val:shoot & tick broadcasts strictly to match members', () => {
    const match = startDuelInCombat('jett', 'phoenix');
    const pHost = match.sim.getParticipant('host')!;
    const pGuest = match.sim.getParticipant('guest')!;

    // Place host in open Mid facing North (-Z)
    pHost.x = 25.5;
    pHost.y = 0;
    pHost.z = 26.0;
    pHost.vx = 0;
    pHost.vz = 0;
    pHost.yaw = 0;
    pHost.pitch = 0;

    // 1. Invalid NaN / Infinity / malformed inputs are silently ignored
    vi.mocked(host.send).mockClear();
    vi.mocked(bystander.send).mockClear();
    send('val:input', host, {
      seq: 1,
      forward: Number.NaN,
      right: 0,
      yaw: 0,
      pitch: 0,
      jump: false,
      crouch: false,
      walk: false,
    });
    send('val:input', host, {
      seq: 2,
      forward: 1,
      right: Number.POSITIVE_INFINITY,
      yaw: 0,
      pitch: 0,
      jump: false,
      crouch: false,
      walk: false,
    });
    send('val:input', host, {
      seq: 3,
      forward: 1,
      right: 0,
      yaw: Number.NEGATIVE_INFINITY,
      pitch: 0,
      jump: false,
      crouch: false,
      walk: false,
    });
    send('val:input', host, {
      seq: 4,
      forward: 1,
      right: 0,
      yaw: 0,
      pitch: 0,
      jump: 'yes',
      crouch: false,
      walk: false,
    });
    internals.tick(50);
    expect(pHost.z).toBeCloseTo(26.0, 4);
    expect(getSentPayloads(host, 'security:cooldown')).toHaveLength(0);

    // 2. Anti-speedhack: spamming 20 valid val:input messages before 1 server tick moves ONLY 1 tick (50ms)!
    const startZ = pHost.z;
    for (let i = 0; i < 20; i++) {
      send('val:input', host, {
        seq: 10 + i,
        forward: 1,
        right: 0,
        yaw: 0,
        pitch: 0,
        jump: false,
        crouch: false,
        walk: false,
      });
    }
    // Zero movement before server tick executes
    expect(pHost.z).toBeCloseTo(startZ, 5);

    internals.tick(50);
    const movedSingleTick = startZ - pHost.z;
    // Classic moveSpeed = 5.73 m/s -> 0.05s = 0.2865m (nowhere near 20 * 0.2865 = 5.73m!)
    expect(movedSingleTick).toBeGreaterThan(0.2);
    expect(movedSingleTick).toBeLessThan(0.45);

    // 3. val:shoot damages opponent and immediately broadcasts val:match_state ONLY to match members
    pHost.x = 25.5;
    pHost.y = 0;
    pHost.z = 26.0;
    pHost.vx = 0;
    pHost.vz = 0;
    pHost.primary = 'vandal';
    pHost.activeSlot = 'primary';
    pHost.ammo.vandal = { mag: 25, reserve: 75 };

    pGuest.x = 25.5;
    pGuest.y = 0;
    pGuest.z = 16.0;
    pGuest.hp = 100;
    pGuest.shield = 0;

    vi.mocked(host.send).mockClear();
    vi.mocked(guest.send).mockClear();
    vi.mocked(bystander.send).mockClear();

    const aimBody = valDirectionToAim(
      pGuest.x - pHost.x,
      pGuest.y + 1.05 - (pHost.y + 1.62),
      pGuest.z - pHost.z,
    );
    send('val:shoot', host, { aimYaw: aimBody.yaw, aimPitch: aimBody.pitch });

    expect(pGuest.hp).toBeLessThan(100);
    const hostStates = getSentPayloads<ValMatchSnapshot>(host, 'val:match_state');
    const guestStates = getSentPayloads<ValMatchSnapshot>(guest, 'val:match_state');
    expect(hostStates.length).toBeGreaterThanOrEqual(1);
    expect(guestStates.length).toBeGreaterThanOrEqual(1);
    expect(guestStates[guestStates.length - 1]!.participants.find((p) => p.id === 'guest')?.hp).toBe(
      pGuest.hp,
    );

    // Bystander outside the match NEVER receives val:match_state (even across ticks!)
    internals.tick(50);
    internals.tick(50);
    expect(getSentPayloads(bystander, 'val:match_state')).toHaveLength(0);
  });

  it('syncs val:ability (Omen Dark Cover smoke, Phoenix Curveball flash, Sage Ice Wall) cleanly across both players', () => {
    // Part A: Omen Dark Cover (E) + Phoenix Curveball (Q)
    const match1 = startDuelInCombat('omen', 'phoenix');
    const omen = match1.sim.getParticipant('host')!;
    const phoenix = match1.sim.getParticipant('guest')!;

    omen.x = 23.0;
    omen.y = 0;
    omen.z = 16.0;
    phoenix.x = 24.0;
    phoenix.y = 0;
    phoenix.z = 26.5;
    phoenix.yaw = 0;
    phoenix.pitch = 0;
    phoenix.abilityCharges.Q = 2;

    // Omen places Dark Cover smoke at (24, 19)
    vi.mocked(host.send).mockClear();
    vi.mocked(guest.send).mockClear();
    send('val:ability', host, { slot: 'E', targetX: 24.0, targetZ: 19.0 });

    const omenSnapHost = getLatestPayload<ValMatchSnapshot>(host, 'val:match_state')!;
    const omenSnapGuest = getLatestPayload<ValMatchSnapshot>(guest, 'val:match_state')!;
    expect(omenSnapHost.smokes).toHaveLength(1);
    expect(omenSnapGuest.smokes).toHaveLength(1);
    expect(omenSnapGuest.smokes[0]!.kind).toBe('omen');
    expect(omenSnapGuest.smokes[0]!.x).toBeCloseTo(24.0, 1);
    expect(omenSnapGuest.smokes[0]!.z).toBeCloseTo(19.0, 1);

    // Phoenix throws Curveball (Q) curving left while Omen looks toward the flash pop zone
    const lookFlash = valDirectionToAim(19.5 - omen.x, 0, 20.5 - omen.z);
    omen.yaw = lookFlash.yaw;
    omen.pitch = 0;
    send('val:ability', guest, { slot: 'Q', altFire: false });
    expect(
      getLatestPayload<ValMatchSnapshot>(host, 'val:match_state')!.projectiles.length,
    ).toBeGreaterThanOrEqual(1);

    // Tick 0.65s for Curveball to detonate and sync blind status to both players
    for (let i = 0; i < 13; i++) internals.tick(50);
    const flashSnapHost = getLatestPayload<ValMatchSnapshot>(host, 'val:match_state')!;
    const flashSnapGuest = getLatestPayload<ValMatchSnapshot>(guest, 'val:match_state')!;
    expect(flashSnapHost.events.some((e) => e.kind === 'flash_pop')).toBe(true);
    expect(flashSnapHost.participants.find((p) => p.id === 'host')!.flashUntil).toBeGreaterThan(
      flashSnapHost.now,
    );
    expect(flashSnapGuest.participants.find((p) => p.id === 'host')!.flashUntil).toBeGreaterThan(
      flashSnapGuest.now,
    );

    // Leave match1 cleanly and advance time so lobby bucket refills naturally for match2
    send('val:leave_lobby', host);
    send('val:leave_lobby', guest);
    expect(internals.matches.size).toBe(0);

    // Part B: Sage Barrier Orb Ice Wall (C) syncs 4 solid 600 HP segments to both players
    const sageClient = makeClient('sage_host', 'Sage [Host]');
    const sovaClient = makeClient('sova_guest', 'Sova [Guest]');
    send('val:create_lobby', sageClient, { mode: 'duel_1v1' });
    const match2 = getOnlyMatch();
    send('val:join_lobby', sovaClient, { matchId: match2.matchId });
    send('val:start_select', sageClient);
    send('val:pick_agent', sageClient, { agent: 'sage' });
    send('val:pick_agent', sovaClient, { agent: 'sova' });
    send('val:lock_agent', sageClient);
    send('val:lock_agent', sovaClient);
    send('val:ready_buy', sageClient);
    send('val:ready_buy', sovaClient);
    expect(match2.sim.getPhase()).toBe('combat');

    const sage = match2.sim.getParticipant('sage_host')!;
    sage.x = 25.5;
    sage.y = 0;
    sage.z = 28.0;
    sage.yaw = 0;
    sage.abilityCharges.C = 1;

    vi.mocked(sageClient.send).mockClear();
    vi.mocked(sovaClient.send).mockClear();
    send('val:ability', sageClient, { slot: 'C', rotateWall: false });

    const wallSnapHost = getLatestPayload<ValMatchSnapshot>(sageClient, 'val:match_state')!;
    const wallSnapGuest = getLatestPayload<ValMatchSnapshot>(sovaClient, 'val:match_state')!;
    expect(wallSnapHost.iceWalls).toHaveLength(4);
    expect(wallSnapGuest.iceWalls).toHaveLength(4);
    expect(wallSnapGuest.iceWalls.every((w) => w.hp === 600)).toBe(true);
  });

  it('preserves match during BaseRoom reconnect grace and cleans up player & empty lobby on permanent onLeave', async () => {
    send('val:create_lobby', host, { mode: 'duel_1v1' });
    const match = getOnlyMatch();
    send('val:join_lobby', guest, { matchId: match.matchId });

    // 1. Simulated transient disconnect where player reconnects within 20s -> still in room.state.players
    const superLeave = vi.spyOn(BaseRoom.prototype, 'onLeave').mockResolvedValue(undefined);
    await room.onLeave(guest, false);
    expect(internals.matches.has(match.matchId)).toBe(true);
    expect(match.humanIds.has('guest')).toBe(true);
    expect(internals.clientMatch.get('guest')).toBe(match.matchId);

    // 2. Permanent departure for guest -> removed from match, host notified, match still alive
    superLeave.mockImplementation(async (client) => {
      room.state.players.delete(client.sessionId);
    });
    vi.mocked(host.send).mockClear();
    await room.onLeave(guest, true);
    expect(match.humanIds.has('guest')).toBe(false);
    expect(internals.clientMatch.has('guest')).toBe(false);
    expect(internals.matches.has(match.matchId)).toBe(true);
    expect(getSentPayloads(host, 'val:match_state').length).toBeGreaterThanOrEqual(1);
    expect(getLatestPayload<ValLobbySummary[]>(bystander, 'val:lobbies_update')?.[0]?.humanCount).toBe(1);

    // 3. Permanent departure for host (last human) -> match deleted cleanly!
    await room.onLeave(host, true);
    expect(internals.matches.has(match.matchId)).toBe(false);
    expect(internals.matches.size).toBe(0);
    expect(internals.clientMatch.size).toBe(0);
    expect(getLatestPayload<ValLobbySummary[]>(bystander, 'val:lobbies_update')).toEqual([]);
  });

  it('launches Range instantly with 5 bots & 9000 creds and supports weapon switch & reload', () => {
    send('val:create_lobby', host, { mode: 'range' });
    const rangeMatch = getOnlyMatch();
    expect(rangeMatch.sim.getPhase()).toBe('combat');
    expect(rangeMatch.sim.getParticipant('host')?.creds).toBe(VAL_ECONOMY.maxCreds);
    expect(rangeMatch.sim.getSnapshot().participants.filter((p) => p.isBot)).toHaveLength(5);

    // Switch weapon, wait for equip animation (375ms), shoot 1 round, then reload
    send('val:switch_weapon', host, { slot: 'secondary' });
    expect(rangeMatch.sim.getParticipant('host')?.activeSlot).toBe('secondary');
    for (let i = 0; i < 8; i++) internals.tick(50);
    send('val:shoot', host, { aimYaw: 0, aimPitch: 0 });
    expect(rangeMatch.sim.getParticipant('host')?.ammo.classic.mag).toBe(11);
    send('val:reload', host);
    expect(rangeMatch.sim.getParticipant('host')?.reloadingUntil).toBeGreaterThan(0);

    send('val:leave_lobby', host);
    expect(getLatestPayload<{ matchId: string }>(host, 'val:match_left')?.matchId).toBe(rangeMatch.matchId);
    expect(internals.matches.size).toBe(0);
  });

  it('handles val:spike_action plant/cancel and val:rematch preserving humans & teams after match_end', () => {
    const duel = startDuelInCombat('jett', 'sage');
    const atk = duel.sim.getParticipant('host')!;
    const siteA = ASCENT_SITES[0]!;
    atk.x = siteA.centerX;
    atk.y = 0;
    atk.z = siteA.centerZ;
    send('val:spike_action', host, { holding: true });
    internals.tick(50);
    expect(duel.sim.getSnapshot().spike.status).toBe('planting');
    send('val:spike_action', host, { holding: false });
    expect(duel.sim.getSnapshot().spike.status).toBe('carried');

    // Rematch rejected before match_end
    send('val:rematch', host);
    expect(getLatestPayload<{ code: string }>(host, 'val:error')?.code).toBe('match_not_finished');

    // Transition into match_end and trigger rematch
    (duel.sim as unknown as { phase: string }).phase = 'match_end';
    vi.mocked(host.send).mockClear();
    vi.mocked(guest.send).mockClear();
    send('val:rematch', host);

    expect(duel.sim.getPhase()).toBe('agent_select');
    expect(duel.sim.getParticipant('host')?.team).toBe('attack');
    expect(duel.sim.getParticipant('guest')?.team).toBe('defense');
    expect(getSentPayloads(host, 'val:match_joined')).toHaveLength(1);
    expect(getSentPayloads(guest, 'val:match_joined')).toHaveLength(1);
    expect(getLatestPayload<ValMatchSnapshot>(guest, 'val:match_state')?.phase).toBe('agent_select');
  });

  it('enforces MAX_ACTIVE_MATCHES = 16 and auto-prunes idle lobbies older than 10 minutes', () => {
    const extraClients: Client[] = [];
    for (let i = 0; i < 16; i++) {
      const c = makeClient(`p_${i}`, `Player ${i}`);
      extraClients.push(c);
      send('val:create_lobby', c, { mode: 'duel_1v1' });
    }
    expect(internals.matches.size).toBe(16);

    // 17th player rejected with max_matches
    send('val:create_lobby', bystander, { mode: 'duel_1v1' });
    expect(getLatestPayload<{ code: string }>(bystander, 'val:error')?.code).toBe('max_matches');
    expect(internals.matches.size).toBe(16);

    // Mark first match idle > 10 minutes -> auto-pruned on tick(50)
    const firstMatch = [...internals.matches.values()][0]!;
    firstMatch.lastActivityAt = Date.now() - 11 * 60 * 1000;
    internals.tick(50);
    expect(internals.matches.size).toBe(15);
    expect(internals.matches.has(firstMatch.matchId)).toBe(false);
    expect(getLatestPayload<{ reason?: string }>(extraClients[0]!, 'val:match_left')?.reason).toBe(
      'idle_timeout',
    );
  });
});
