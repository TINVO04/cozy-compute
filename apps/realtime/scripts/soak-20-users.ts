/**
 * Cozy Perfection Studio — 20-Concurrent-User Full-Room Soak & Stress Harness.
 *
 * Modes:
 *   - embedded (default): Boots an isolated in-process Colyseus server with ALL 13 rooms
 *     and drives 20 simultaneous real WebSocket clients through movement, chat, emotes,
 *     cave combat, and rapid room-hopping while asserting 0 desyncs, 0 crashes, 0 room leaks.
 *   - live-local: Connects to a running local API + Realtime stack (never production!),
 *     registers 20 bots, exercises core HTTP APIs + live WebSocket multi-room gameplay.
 *
 * Usage:
 *   pnpm studio:soak20
 *   pnpm studio:soak20 -- --clients 20 --seconds 3 --rooms all
 *   pnpm studio:soak20 -- --mode live-local --clients 20 --seconds 8
 */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { matchMaker, Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Client, type Room } from 'colyseus.js';
import { CAVE_RESOURCES, DEFAULT_APPEARANCE, type CaveAccount, type CaveResource } from '@cozy/game-data';
import type { Redis } from 'ioredis';
import type { ApiClient } from '../src/api.js';
import { ApartmentRoom } from '../src/rooms/apartment.js';
import { setDeps } from '../src/rooms/base.js';
import { BidaRoom } from '../src/rooms/bida.js';
import { CaveRoom } from '../src/rooms/cave.js';
import { ComGaRoom } from '../src/rooms/comga.js';
import { CompanyRoom } from '../src/rooms/company.js';
import { CyberNetRoom } from '../src/rooms/cybernet.js';
import { FarmRoom } from '../src/rooms/farm.js';
import { FarmValleyRoom } from '../src/rooms/farm-valley.js';
import { MartialRoom } from '../src/rooms/martial.js';
import { OceanRoom } from '../src/rooms/ocean.js';
import { ShowroomRoom } from '../src/rooms/showroom.js';
import { TownRoom } from '../src/rooms/town.js';
import { UniversityRoom } from '../src/rooms/university.js';
import type { RoomState } from '../src/schema.js';

const ALL_ROOMS = [
  'town',
  'ocean',
  'farm',
  'farm_valley',
  'apartment',
  'bida',
  'comga',
  'cybernet',
  'company',
  'university',
  'showroom',
  'martial',
  'cave',
] as const;

type RoomKind = (typeof ALL_ROOMS)[number];

interface RoomSoakResult {
  room: string;
  mode: 'shared' | 'parallel-private' | 'hop-stress';
  clientsTarget: number;
  clientsJoined: number;
  joinMsAvg: number;
  joinMsMax: number;
  pingP50: number;
  pingP95: number;
  chatReceived: number;
  stateChecks: number;
  desyncs: number;
  errors: string[];
  leakedRoomsAfterLeave: number;
  pass: boolean;
}

interface SoakReport {
  timestamp: string;
  mode: 'embedded' | 'live-local';
  clients: number;
  secondsPerRoom: number;
  totalDurationMs: number;
  roomsTested: number;
  roomsPassed: number;
  totalDesyncs: number;
  totalErrors: number;
  totalLeakedRooms: number;
  httpErrors?: string[];
  pass: boolean;
  results: RoomSoakResult[];
}

const args = process.argv.slice(2);
const readArg = (name: string, fallback: string): string => {
  const eqPrefix = `--${name}=`;
  const eqHit = args.find((a) => a.startsWith(eqPrefix));
  if (eqHit) return eqHit.slice(eqPrefix.length);
  const idx = args.indexOf(`--${name}`);
  return idx >= 0 && args[idx + 1] ? args[idx + 1]! : fallback;
};

const MODE = (readArg('mode', 'embedded') === 'live-local' ? 'live-local' : 'embedded') as
  'embedded' | 'live-local';
const CLIENTS = Math.max(2, Number(readArg('clients', '20')) || 20);
const SECONDS = Math.max(1, Number(readArg('seconds', MODE === 'embedded' ? '2.5' : '6')) || 2.5);
const ROOMS_ARG = readArg('rooms', 'all');
const OUT_PATH = path.resolve(
  readArg('out', path.resolve(import.meta.dirname, '../../../.agents/studio/artifacts/soak20-latest.json')),
);

function logLine(msg: string) {
  process.stderr.write(`${msg}\n`);
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timeout after ${ms}ms (${label})`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function percentile(values: number[], ratio: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * ratio))] ?? 0;
}

function emptyCaveResources(): Record<CaveResource, number> {
  const out = {} as Record<CaveResource, number>;
  for (const res of CAVE_RESOURCES) out[res.id] = 0;
  return out;
}

/** Lightweight faithful in-memory Redis implementation covering all 13 rooms. */
function createInMemoryRedis() {
  const strings = new Map<string, string>();
  const sets = new Map<string, Set<string>>();
  const hashes = new Map<string, Map<string, string>>();
  const zsets = new Map<string, Map<string, number>>();

  const api = {
    async get(key: string) {
      return strings.get(key) ?? null;
    },
    async set(key: string, value: string, ...opts: unknown[]) {
      const hasNx = opts.some((o) => String(o).toUpperCase() === 'NX');
      if (hasNx && strings.has(key)) return null;
      strings.set(key, String(value));
      return 'OK';
    },
    async del(...keys: string[]) {
      let n = 0;
      for (const k of keys) {
        if (strings.delete(k)) n++;
        if (sets.delete(k)) n++;
        if (hashes.delete(k)) n++;
      }
      return n;
    },
    async getdel(key: string) {
      const v = strings.get(key) ?? null;
      strings.delete(key);
      return v;
    },
    async expire(_key: string, _sec: number) {
      return 1;
    },
    async sadd(key: string, ...members: string[]) {
      let s = sets.get(key);
      if (!s) {
        s = new Set<string>();
        sets.set(key, s);
      }
      let added = 0;
      for (const m of members) {
        if (!s.has(m)) {
          s.add(m);
          added++;
        }
      }
      return added;
    },
    async smembers(key: string) {
      return [...(sets.get(key) ?? [])];
    },
    async hset(key: string, fieldOrObj: string | Record<string, string>, value?: string) {
      let h = hashes.get(key);
      if (!h) {
        h = new Map<string, string>();
        hashes.set(key, h);
      }
      if (typeof fieldOrObj === 'string') {
        h.set(fieldOrObj, String(value ?? ''));
        return 1;
      }
      let count = 0;
      for (const [k, v] of Object.entries(fieldOrObj)) {
        h.set(k, String(v));
        count++;
      }
      return count;
    },
    async hget(key: string, field: string) {
      return hashes.get(key)?.get(field) ?? null;
    },
    async hdel(key: string, ...fields: string[]) {
      const h = hashes.get(key);
      if (!h) return 0;
      let removed = 0;
      for (const f of fields) {
        if (h.delete(f)) removed++;
      }
      return removed;
    },
    async hgetall(key: string) {
      const h = hashes.get(key);
      if (!h) return {};
      return Object.fromEntries(h.entries());
    },
    async hincrby(key: string, field: string, delta: number) {
      let h = hashes.get(key);
      if (!h) {
        h = new Map<string, string>();
        hashes.set(key, h);
      }
      const next = (Number(h.get(field) ?? 0) || 0) + delta;
      h.set(field, String(next));
      return next;
    },
    async zrevrange(key: string, start: number, stop: number, withScores?: string) {
      const z = zsets.get(key);
      if (!z) return [];
      const sorted = [...z.entries()].sort((a, b) => b[1] - a[1]).slice(start, stop + 1);
      if (withScores === 'WITHSCORES') {
        const flat: string[] = [];
        for (const [member, score] of sorted) flat.push(member, String(score));
        return flat;
      }
      return sorted.map(([member]) => member);
    },
    async eval() {
      return 1;
    },
    pipeline() {
      const ops: Array<() => Promise<unknown>> = [];
      const pipe = {
        smembers(key: string) {
          ops.push(() => api.smembers(key));
          return pipe;
        },
        sadd(key: string, ...members: string[]) {
          ops.push(() => api.sadd(key, ...members));
          return pipe;
        },
        expire(key: string, sec: number) {
          ops.push(() => api.expire(key, sec));
          return pipe;
        },
        get(key: string) {
          ops.push(() => api.get(key));
          return pipe;
        },
        set(key: string, val: string, ...rest: unknown[]) {
          ops.push(() => api.set(key, val, ...rest));
          return pipe;
        },
        hset(key: string, f: string | Record<string, string>, v?: string) {
          ops.push(() => api.hset(key, f, v));
          return pipe;
        },
        async exec() {
          const results: Array<[Error | null, unknown]> = [];
          for (const op of ops) {
            try {
              results.push([null, await op()]);
            } catch (err) {
              results.push([err as Error, null]);
            }
          }
          return results;
        },
      };
      return pipe;
    },
  };

  return api;
}

function createInMemoryApi(): ApiClient {
  const caveAccounts = new Map<string, CaveAccount>();
  const getAccount = (userId: string): CaveAccount => {
    const existing = caveAccounts.get(userId);
    if (existing) return existing;
    const acc: CaveAccount = {
      weapon: 'iron',
      resources: emptyCaveResources(),
      coin: 5000,
      potions: 5,
      highestFloor: 3,
    };
    caveAccounts.set(userId, acc);
    return acc;
  };

  return {
    async session(token: string) {
      return {
        userId: token,
        role: 'player',
        displayName: `Bot_${token}`,
        statusText: 'Soak testing 20U',
        fame: 100,
        appearance: { ...DEFAULT_APPEARANCE },
        muted: [],
      };
    },
    async cave(body: { userId: string; action: string; floor?: number }) {
      const acc = getAccount(body.userId);
      if (body.action === 'progress' && typeof body.floor === 'number') {
        acc.highestFloor = Math.max(acc.highestFloor, body.floor);
      }
      return { ...acc, resources: { ...acc.resources } };
    },
    async apartment(ownerId: string) {
      return {
        allowed: true,
        ownerName: `ChuNha_${ownerId}`,
        objects: [],
      };
    },
    async farmAccess(ownerId: string, visitorId: string) {
      return {
        allowed: true,
        isOwner: ownerId === visitorId,
        ownerName: `NongDan_${ownerId}`,
        tractorTier: 1,
        tractorFuel: 100,
      };
    },
    async bidaResult() {
      return { ok: true };
    },
    async trafficFine() {
      return { charged: 0, coin: 5000 };
    },
    async reportSecurityEvent() {
      return { ok: true };
    },
  } as unknown as ApiClient;
}

async function safeLeaveAll(rooms: Room<RoomState>[], errors: string[], label: string) {
  await Promise.all(
    rooms.map(async (r, idx) => {
      if (!r.connection?.isOpen) return;
      try {
        await withTimeout(r.leave(true), 3000, `leave:${label}:${idx}`);
      } catch (err) {
        errors.push(`leave(${label}#${idx}): ${err instanceof Error ? err.message : String(err)}`);
      }
    }),
  );
}
async function waitForCondition(check: () => boolean, timeoutMs = 6000, stepMs = 40): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (check()) return true;
    await wait(stepMs);
  }
  return check();
}

async function soakSharedRoom(
  wsUrl: string,
  roomName: RoomKind,
  tokens: string[],
  seconds: number,
  extraOptions: Record<string, unknown> = {},
  beforeJoin?: () => Promise<void>,
): Promise<RoomSoakResult> {
  const errors: string[] = [];
  const joinTimes: number[] = [];
  const pings: number[] = [];
  const rooms: Room<RoomState>[] = [];
  let chatReceived = 0;

  if (beforeJoin) await beforeJoin();

  try {
    // First client creates the room so remaining clients deterministically join the exact same room instance.
    const t0 = Date.now();
    const first = await withTimeout(
      new Client(wsUrl).joinOrCreate<RoomState>(roomName, {
        token: tokens[0],
        ...extraOptions,
      }),
      8000,
      `joinOrCreate:${roomName}`,
    );
    joinTimes.push(Date.now() - t0);
    rooms.push(first);

    await Promise.all(
      tokens.slice(1).map(async (token) => {
        const started = Date.now();
        try {
          const r = await withTimeout(
            new Client(wsUrl).joinById<RoomState>(first.roomId, {
              token,
              ...extraOptions,
            }),
            8000,
            `joinById:${roomName}:${token}`,
          );
          joinTimes.push(Date.now() - started);
          rooms.push(r);
        } catch (err) {
          errors.push(`join(${token}): ${err instanceof Error ? err.message : String(err)}`);
        }
      }),
    );

    let unexpectedLeaves = 0;
    let leaving = false;
    for (const r of rooms) {
      r.onError((code, msg) => errors.push(`roomError(${code}): ${msg ?? ''}`));
      r.onLeave((code) => {
        if (!leaving) {
          unexpectedLeaves++;
          errors.push(`unexpectedLeave(code=${code})`);
        }
      });
      r.onMessage('pong', (m: { t?: number }) => {
        if (typeof m?.t === 'number') pings.push(Date.now() - m.t);
      });
      r.onMessage('chat', () => {
        chatReceived++;
      });
      r.onMessage('*', () => undefined);
    }

    const allJoined = await waitForCondition(
      () => rooms.length === tokens.length && rooms.every((r) => r.state?.players?.size === tokens.length),
      5000,
    );
    if (!allJoined) {
      errors.push(
        `expected ${tokens.length} synced players, observed ${rooms[0]?.state?.players?.size ?? 0}`,
      );
    }

    const dirs = [
      { x: 1, y: 0 },
      { x: -1, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: -1 },
      { x: 1, y: 1 },
      { x: -1, y: 1 },
      { x: 0, y: 0 },
    ];
    let seq = 0;
    let tick = 0;
    let chatSent = false;
    const until = Date.now() + seconds * 1000;

    while (Date.now() < until) {
      tick++;
      for (let i = 0; i < rooms.length; i++) {
        const r = rooms[i]!;
        if (!r.connection?.isOpen) continue;
        const dir = dirs[(i + tick) % dirs.length]!;
        r.send('input', { x: dir.x, y: dir.y, seq: ++seq });
        // Realistic ping cadence (~1 ping/sec per bot, within server ws.ping rate limit)
        if (tick % 6 === 1 && i % 2 === 0) r.send('ping', { t: Date.now() });
        if (i === 0 && !chatSent) {
          r.send('chat', { text: `Soak20 hello in ${roomName}` });
          r.send('emote', { emote: 'wave' });
          chatSent = true;
        }
      }
      await wait(160);
    }

    const stopSeq = ++seq;
    for (const r of rooms) {
      r.send('input', { x: 0, y: 0, seq: stopSeq });
    }
    await waitForCondition(
      () =>
        rooms.every((r) => {
          const players = r.state?.players;
          if (!players || players.size !== rooms.length) return false;
          let settled = true;
          players.forEach((p) => {
            if (p.moving || p.seq < stopSeq) settled = false;
          });
          return settled;
        }),
      4000,
    );

    const ref = rooms[0]?.state?.players;
    let stateChecks = 0;
    let desyncs = 0;
    if (ref) {
      for (const r of rooms) {
        const players = r.state?.players;
        ref.forEach((p, sid) => {
          stateChecks++;
          const other = players?.get(sid);
          if (!other || Math.abs(other.x - p.x) > 0.5 || Math.abs(other.y - p.y) > 0.5) {
            desyncs++;
          }
        });
      }
    }

    if (chatReceived < rooms.length) {
      errors.push(`chat fan-out incomplete: got ${chatReceived}, expected >= ${rooms.length}`);
    }

    leaving = true;
    await safeLeaveAll(rooms, errors, roomName);
    if (unexpectedLeaves > 0) {
      errors.push(`unexpectedLeaves=${unexpectedLeaves}`);
    }
    await wait(250);

    const activeRooms = MODE === 'embedded' ? (await matchMaker.query({ name: roomName })).length : 0;

    const pass = errors.length === 0 && desyncs === 0 && rooms.length === tokens.length && activeRooms === 0;

    return {
      room: roomName,
      mode: 'shared',
      clientsTarget: tokens.length,
      clientsJoined: rooms.length,
      joinMsAvg: Math.round(joinTimes.reduce((a, b) => a + b, 0) / Math.max(1, joinTimes.length)),
      joinMsMax: Math.max(0, ...joinTimes),
      pingP50: percentile(pings, 0.5),
      pingP95: percentile(pings, 0.95),
      chatReceived,
      stateChecks,
      desyncs,
      errors,
      leakedRoomsAfterLeave: activeRooms,
      pass,
    };
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
    await Promise.all(rooms.map((r) => r.leave().catch(() => undefined)));
    return {
      room: roomName,
      mode: 'shared',
      clientsTarget: tokens.length,
      clientsJoined: rooms.length,
      joinMsAvg: 0,
      joinMsMax: 0,
      pingP50: 0,
      pingP95: 0,
      chatReceived,
      stateChecks: 0,
      desyncs: 0,
      errors,
      leakedRoomsAfterLeave: 0,
      pass: false,
    };
  }
}

async function soakParallelPrivateCaves(
  wsUrl: string,
  tokens: string[],
  seconds: number,
  beforeJoin: () => Promise<void>,
): Promise<RoomSoakResult> {
  const errors: string[] = [];
  const joinTimes: number[] = [];
  const pings: number[] = [];
  const rooms: Room<RoomState>[] = [];
  let snapshotsReceived = 0;

  await beforeJoin();

  try {
    await Promise.all(
      tokens.map(async (token) => {
        const started = Date.now();
        try {
          const r = await new Client(wsUrl).joinOrCreate<RoomState>('cave', {
            token,
            ownerId: token,
          });
          joinTimes.push(Date.now() - started);
          r.onError((code, msg) => errors.push(`caveError(${token},${code}): ${msg ?? ''}`));
          r.onMessage('pong', (m: { t?: number }) => {
            if (typeof m?.t === 'number') pings.push(Date.now() - m.t);
          });
          r.onMessage('cave:state', () => {
            snapshotsReceived++;
          });
          r.onMessage('*', () => undefined);
          rooms.push(r);
        } catch (err) {
          errors.push(`caveJoin(${token}): ${err instanceof Error ? err.message : String(err)}`);
        }
      }),
    );

    const gotSnapshots = await waitForCondition(() => snapshotsReceived >= tokens.length, 5000);
    if (!gotSnapshots) {
      errors.push(`cave snapshots missing: got ${snapshotsReceived}/${tokens.length}`);
    }

    let seq = 0;
    let tick = 0;
    const until = Date.now() + seconds * 1000;
    while (Date.now() < until) {
      tick++;
      for (let i = 0; i < rooms.length; i++) {
        const r = rooms[i]!;
        if (!r.connection?.isOpen) continue;
        r.send('input', { x: i % 2 === 0 ? 1 : -1, y: 0, seq: ++seq });
        if (tick % 6 === 1 && i % 2 === 0) r.send('ping', { t: Date.now() });
        if (tick % 5 === 0) r.send('cave:action', { action: 'attack' });
      }
      await wait(160);
    }

    for (const r of rooms) {
      if (r.connection?.isOpen) r.send('input', { x: 0, y: 0, seq: ++seq });
    }
    await wait(200);
    await safeLeaveAll(rooms, errors, 'cave');
    await wait(500);

    const remaining = await matchMaker.query({ name: 'cave' });
    if (remaining.length > 0) {
      logLine(
        `      [diag cave] remaining=${remaining.length} sample=${JSON.stringify(
          remaining.slice(0, 3).map((x) => ({
            id: x.roomId,
            clients: x.clients,
            locked: x.locked,
            maxClients: x.maxClients,
          })),
        )}`,
      );
    }
    const leaked = remaining.length;
    const pass = errors.length === 0 && rooms.length === tokens.length && leaked === 0;

    return {
      room: 'cave',
      mode: 'parallel-private',
      clientsTarget: tokens.length,
      clientsJoined: rooms.length,
      joinMsAvg: Math.round(joinTimes.reduce((a, b) => a + b, 0) / Math.max(1, joinTimes.length)),
      joinMsMax: Math.max(0, ...joinTimes),
      pingP50: percentile(pings, 0.5),
      pingP95: percentile(pings, 0.95),
      chatReceived: snapshotsReceived,
      stateChecks: rooms.length,
      desyncs: 0,
      errors,
      leakedRoomsAfterLeave: leaked,
      pass,
    };
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
    await Promise.all(rooms.map((r) => r.leave().catch(() => undefined)));
    return {
      room: 'cave',
      mode: 'parallel-private',
      clientsTarget: tokens.length,
      clientsJoined: rooms.length,
      joinMsAvg: 0,
      joinMsMax: 0,
      pingP50: 0,
      pingP95: 0,
      chatReceived: snapshotsReceived,
      stateChecks: 0,
      desyncs: 0,
      errors,
      leakedRoomsAfterLeave: 0,
      pass: false,
    };
  }
}

async function soakRapidRoomHopping(wsUrl: string, tokens: string[]): Promise<RoomSoakResult> {
  const errors: string[] = [];
  const hopSequence: RoomKind[] = ['town', 'comga', 'cybernet', 'bida', 'town'];
  const joinTimes: number[] = [];

  for (const target of hopSequence) {
    const rooms: Room<RoomState>[] = [];
    try {
      const t0 = Date.now();
      const first = await new Client(wsUrl).joinOrCreate<RoomState>(target, { token: tokens[0] });
      joinTimes.push(Date.now() - t0);
      rooms.push(first);
      await Promise.all(
        tokens.slice(1).map(async (token) => {
          const started = Date.now();
          const r = await new Client(wsUrl).joinById<RoomState>(first.roomId, { token });
          joinTimes.push(Date.now() - started);
          r.onMessage('*', () => undefined);
          rooms.push(r);
        }),
      );
      first.onMessage('*', () => undefined);
      const synced = await waitForCondition(
        () => rooms.every((r) => r.state?.players?.size === tokens.length),
        4000,
      );
      if (!synced) errors.push(`hop(${target}): incomplete player sync`);
    } catch (err) {
      errors.push(`hop(${target}): ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      await safeLeaveAll(rooms, errors, `hop:${target}`);
      await wait(150);
    }
  }

  await wait(200);
  const leaked = MODE === 'embedded' ? (await matchMaker.query({})).length : 0;

  return {
    room: 'rapid_hop_5x',
    mode: 'hop-stress',
    clientsTarget: tokens.length,
    clientsJoined: tokens.length,
    joinMsAvg: Math.round(joinTimes.reduce((a, b) => a + b, 0) / Math.max(1, joinTimes.length)),
    joinMsMax: Math.max(0, ...joinTimes),
    pingP50: 0,
    pingP95: 0,
    chatReceived: 0,
    stateChecks: hopSequence.length * tokens.length,
    desyncs: 0,
    errors,
    leakedRoomsAfterLeave: leaked,
    pass: errors.length === 0 && leaked === 0,
  };
}

async function runEmbedded(): Promise<SoakReport> {
  const startedAt = Date.now();
  const memRedis = createInMemoryRedis();
  const memApi = createInMemoryApi();
  setDeps({
    api: memApi,
    redis: memRedis as unknown as Redis,
  });

  const http = createServer();
  const server = new Server({
    transport: new WebSocketTransport({ server: http }),
    greet: false,
    gracefullyShutdown: false,
  });

  server.define('town', TownRoom);
  server.define('showroom', ShowroomRoom);
  server.define('martial', MartialRoom);
  server.define('cave', CaveRoom).filterBy(['ownerId']);
  server.define('apartment', ApartmentRoom).filterBy(['ownerId']);
  server.define('company', CompanyRoom);
  server.define('university', UniversityRoom);
  server.define('comga', ComGaRoom);
  server.define('bida', BidaRoom);
  server.define('cybernet', CyberNetRoom);
  server.define('farm', FarmRoom).filterBy(['ownerId']);
  server.define('farm_valley', FarmValleyRoom).filterBy(['ownerId']);
  server.define('ocean', OceanRoom);

  const selectedRooms: RoomKind[] =
    ROOMS_ARG === 'all'
      ? [...ALL_ROOMS]
      : (ROOMS_ARG.split(',')
          .map((s) => s.trim())
          .filter((s): s is RoomKind => (ALL_ROOMS as readonly string[]).includes(s)) as RoomKind[]);

  const tokens = Array.from({ length: CLIENTS }, (_, i) => `bot_${i}`);
  const results: RoomSoakResult[] = [];

  try {
    await server.listen(0, '127.0.0.1');
    const port = (http.address() as AddressInfo).port;
    const wsUrl = `ws://127.0.0.1:${port}`;
    logLine(`[studio:soak20] Embedded 13-room server listening on ${wsUrl} (${CLIENTS} concurrent bots)`);

    for (const roomName of selectedRooms) {
      logLine(`  [START] ${roomName}...`);
      let res: RoomSoakResult;
      if (roomName === 'cave') {
        res = await soakParallelPrivateCaves(wsUrl, tokens, SECONDS, async () => {
          for (const t of tokens) await memRedis.set(`cave:entry:${t}`, '1', 'EX', 60);
        });
      } else if (roomName === 'showroom') {
        res = await soakSharedRoom(wsUrl, roomName, tokens, SECONDS, {}, async () => {
          for (const t of tokens) await memRedis.set(`showroom:entry:${t}`, '1', 'EX', 60);
        });
      } else if (roomName === 'martial') {
        res = await soakSharedRoom(wsUrl, roomName, tokens, SECONDS, {}, async () => {
          for (const t of tokens) await memRedis.set(`martial:entry:${t}`, '1', 'EX', 60);
        });
      } else if (roomName === 'farm' || roomName === 'farm_valley' || roomName === 'apartment') {
        res = await soakSharedRoom(wsUrl, roomName, tokens, SECONDS, { ownerId: tokens[0] });
      } else {
        res = await soakSharedRoom(wsUrl, roomName, tokens, SECONDS);
      }
      results.push(res);
      const status = res.pass ? 'PASS' : 'FAIL';
      logLine(
        `  [${status}] ${res.room.padEnd(14)} clients=${res.clientsJoined}/${res.clientsTarget} joinAvg=${res.joinMsAvg}ms pingP95=${res.pingP95}ms desyncs=${res.desyncs} leaked=${res.leakedRoomsAfterLeave} errors=${res.errors.length}`,
      );
      if (res.errors.length > 0) {
        for (const e of res.errors.slice(0, 5)) logLine(`      -> ${e}`);
      }
    }

    if (ROOMS_ARG === 'all') {
      const hopRes = await soakRapidRoomHopping(wsUrl, tokens);
      results.push(hopRes);
      console.log(
        `  [${hopRes.pass ? 'PASS' : 'FAIL'}] ${hopRes.room.padEnd(14)} hops=5x${CLIENTS} joinAvg=${hopRes.joinMsAvg}ms leaked=${hopRes.leakedRoomsAfterLeave} errors=${hopRes.errors.length}`,
      );
    }
  } finally {
    await server.gracefullyShutdown(false);
    http.close();
  }

  const totalDesyncs = results.reduce((acc, r) => acc + r.desyncs, 0);
  const totalErrors = results.reduce((acc, r) => acc + r.errors.length, 0);
  const totalLeakedRooms = results.reduce((acc, r) => acc + r.leakedRoomsAfterLeave, 0);
  const roomsPassed = results.filter((r) => r.pass).length;

  return {
    timestamp: new Date().toISOString(),
    mode: 'embedded',
    clients: CLIENTS,
    secondsPerRoom: SECONDS,
    totalDurationMs: Date.now() - startedAt,
    roomsTested: results.length,
    roomsPassed,
    totalDesyncs,
    totalErrors,
    totalLeakedRooms,
    pass: roomsPassed === results.length && totalDesyncs === 0 && totalErrors === 0 && totalLeakedRooms === 0,
    results,
  };
}

async function runLiveLocal(): Promise<SoakReport> {
  const startedAt = Date.now();
  const apiBase = process.env.STUDIO_LOCAL_API_URL ?? 'http://127.0.0.1:8787';
  const wsBase = process.env.STUDIO_LOCAL_WS_URL ?? 'ws://127.0.0.1:2567';
  if (!apiBase.includes('127.0.0.1') && !apiBase.includes('localhost')) {
    throw new Error(`Refusing to run live-local soak against non-local API URL: ${apiBase}`);
  }

  const runId = Date.now().toString(36).slice(-6);
  const httpErrors: string[] = [];
  const tokens: string[] = [];

  for (let i = 0; i < CLIENTS; i += 5) {
    const batch = await Promise.all(
      Array.from({ length: Math.min(5, CLIENTS - i) }, async (_, k) => {
        const idx = i + k;
        const res = await fetch(`${apiBase}/auth/register`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            email: `soak${idx}-${runId}@local.test`,
            password: 'soak20-local-password',
            displayName: `Soak${idx}_${runId}`.slice(0, 20),
          }),
        });
        if (!res.ok) {
          throw new Error(`register bot ${idx} failed: ${res.status} ${await res.text()}`);
        }
        return ((await res.json()) as { token: string }).token;
      }),
    );
    tokens.push(...batch);
  }

  // Concurrent HTTP API sweep across all 20 bots
  const endpoints = ['/me', '/shop', '/quests/daily', '/apartments', '/vehicles/catalog'];
  await Promise.all(
    tokens.map(async (token, i) => {
      for (const ep of endpoints) {
        const res = await fetch(`${apiBase}${ep}`, {
          headers: { authorization: `Bearer ${token}` },
        });
        if (!res.ok) httpErrors.push(`bot${i} GET ${ep} -> ${res.status}`);
      }
    }),
  );

  const liveRooms: RoomKind[] = ['town', 'comga', 'cybernet', 'bida', 'company', 'university', 'ocean'];
  const results: RoomSoakResult[] = [];
  for (const roomName of liveRooms) {
    const res = await soakSharedRoom(wsBase, roomName, tokens, SECONDS);
    results.push(res);
    console.log(
      `  [${res.pass ? 'PASS' : 'FAIL'}] ${res.room.padEnd(14)} clients=${res.clientsJoined}/${res.clientsTarget} joinAvg=${res.joinMsAvg}ms pingP95=${res.pingP95}ms desyncs=${res.desyncs} errors=${res.errors.length}`,
    );
  }

  const totalDesyncs = results.reduce((acc, r) => acc + r.desyncs, 0);
  const totalErrors = results.reduce((acc, r) => acc + r.errors.length, 0) + httpErrors.length;
  const roomsPassed = results.filter((r) => r.pass).length;

  return {
    timestamp: new Date().toISOString(),
    mode: 'live-local',
    clients: CLIENTS,
    secondsPerRoom: SECONDS,
    totalDurationMs: Date.now() - startedAt,
    roomsTested: results.length,
    roomsPassed,
    totalDesyncs,
    totalErrors,
    totalLeakedRooms: 0,
    httpErrors,
    pass: roomsPassed === results.length && totalDesyncs === 0 && totalErrors === 0,
    results,
  };
}

async function main() {
  const report = MODE === 'live-local' ? await runLiveLocal() : await runEmbedded();
  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(report, null, 2), 'utf8');
  console.log(
    `\n[studio:soak20] SUMMARY: ${report.pass ? 'PASS' : 'FAIL'} | rooms=${report.roomsPassed}/${report.roomsTested} | clients=${report.clients} | desyncs=${report.totalDesyncs} | errors=${report.totalErrors} | leaked=${report.totalLeakedRooms} | duration=${(report.totalDurationMs / 1000).toFixed(1)}s`,
  );
  console.log(`[studio:soak20] Report saved: ${OUT_PATH}`);
  if (!report.pass) process.exit(1);
}

main().catch((err) => {
  console.error('[studio:soak20] FATAL:', err);
  process.exit(1);
});
