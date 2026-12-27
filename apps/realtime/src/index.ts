import { createServer } from 'node:http';
import { matchMaker, Server } from '@colyseus/core';
import { Redis } from 'ioredis';
import { ApiClient } from './api.js';
import { ApartmentRoom } from './rooms/apartment.js';
import { setDeps, setLatestWeather, type BaseRoom } from './rooms/base.js';
import { CompanyRoom } from './rooms/company.js';
import { HorrorRoom } from './rooms/horror.js';
import { ComGaRoom } from './rooms/comga.js';
import { CyberNetRoom } from './rooms/cybernet.js';
import { FarmRoom } from './rooms/farm.js';
import { BaseFarmRoom, invalidatePublicFarmAccessCache } from './rooms/farm-base.js';
import { FarmValleyRoom } from './rooms/farm-valley.js';
import { BidaRoom } from './rooms/bida.js';
import { OceanRoom } from './rooms/ocean.js';
import { TownRoom } from './rooms/town.js';
import { ShowroomRoom } from './rooms/showroom.js';
import { MartialRoom } from './rooms/martial.js';
import { CaveRoom } from './rooms/cave.js';
import { GuardianRoom } from './rooms/guardian.js';
import { UniversityRoom } from './rooms/university.js';
import { loadSecurityConfig, setSecurityConfig } from './security/config.js';
import { SEC_KEYS, type BlockPubSubMessage } from './security/redis-security.js';
import {
  configureColyseusMatchMaker,
  createVerifyClient,
  getConnectionRegistry,
  HardenedWebSocketTransport,
  installHttpSecurityGuard,
} from './security/transport.js';

const PORT = Number(process.env.REALTIME_PORT ?? 2567);
const HOST = process.env.REALTIME_HOST ?? '0.0.0.0';
const API = process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:8787';
const SECRET = process.env.INTERNAL_SECRET;
const REDIS_URL = process.env.REDIS_URL ?? 'redis://127.0.0.1:6379';
const REDIS_PASSWORD = process.env.REDIS_PASSWORD || undefined;
if (!SECRET) throw new Error('INTERNAL_SECRET is required');

const securityConfig = loadSecurityConfig();
setSecurityConfig(securityConfig);

const log = (level: 'info' | 'warn' | 'error', msg: string, extra: Record<string, unknown> = {}) =>
  process.stdout.write(
    JSON.stringify({ level, time: new Date().toISOString(), service: 'realtime', msg, ...extra }) + '\n',
  );

process.on('unhandledRejection', (reason) => {
  log('error', 'unhandledRejection', { err: String(reason) });
});
process.on('uncaughtException', (err) => {
  log('error', 'uncaughtException', { err: err.message, stack: err.stack });
});

const redis = new Redis(REDIS_URL, {
  maxRetriesPerRequest: 3,
  enableOfflineQueue: true,
  ...(REDIS_PASSWORD ? { password: REDIS_PASSWORD } : {}),
});
const sub = new Redis(REDIS_URL, {
  maxRetriesPerRequest: null,
  enableOfflineQueue: true,
  ...(REDIS_PASSWORD ? { password: REDIS_PASSWORD } : {}),
});
redis.on('error', (err) => log('error', 'redis error', { err: err.message }));
sub.on('error', (err) => log('error', 'redis sub error', { err: err.message }));

const api = new ApiClient(API, SECRET);
setDeps({ api, redis });

redis
  .get('world:weather')
  .then((raw) => {
    if (raw) {
      try {
        setLatestWeather(JSON.parse(raw));
      } catch {
        // ignore malformed
      }
    }
  })
  .catch(() => undefined);

const http = createServer((req, res) => {
  if (req.url === '/healthz') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }
  if (req.url === '/readyz') {
    redis
      .ping()
      .then(() => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ready: true }));
      })
      .catch(() => {
        res.writeHead(503);
        res.end(JSON.stringify({ ready: false }));
      });
    return;
  }
  if (req.url === '/metrics') {
    const rooms = matchMaker.stats.local;
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end(
      `# TYPE cozy_realtime_rooms gauge\ncozy_realtime_rooms ${rooms.roomCount}\n# TYPE cozy_realtime_clients gauge\ncozy_realtime_clients ${rooms.ccu}\n`,
    );
    return;
  }
  res.writeHead(404);
  res.end();
});

const registry = getConnectionRegistry();
configureColyseusMatchMaker(securityConfig);

const transport = new HardenedWebSocketTransport(
  {
    server: http,
    maxPayload: securityConfig.maxPayloadBytes,
    perMessageDeflate: false,
    pingInterval: securityConfig.pingIntervalMs,
    pingMaxRetries: securityConfig.pingMaxRetries,
    verifyClient: createVerifyClient({
      redis,
      api,
      registry,
      config: securityConfig,
    }),
  },
  registry,
  securityConfig,
);

const gameServer = new Server({
  transport,
  greet: false,
});

// Install HTTP pre-guard AFTER Colyseus attaches its matchmake listener so body/rate/Origin/block
// checks run BEFORE Colyseus buffers POST bodies or spawns rooms.
installHttpSecurityGuard(http, {
  redis,
  api,
  registry,
  config: securityConfig,
  internalSecret: SECRET,
});

gameServer.define('town', TownRoom);
gameServer.define('showroom', ShowroomRoom);
gameServer.define('martial', MartialRoom);
gameServer.define('cave', CaveRoom).filterBy(['ownerId']);
gameServer.define('guardian', GuardianRoom);
gameServer.define('apartment', ApartmentRoom).filterBy(['ownerId']);
gameServer.define('company', CompanyRoom);
gameServer.define('horror', HorrorRoom).filterBy(['roomKey']);
gameServer.define('university', UniversityRoom);
gameServer.define('comga', ComGaRoom);
gameServer.define('bida', BidaRoom);
gameServer.define('cybernet', CyberNetRoom);
gameServer.define('farm', FarmRoom).filterBy(['ownerId']);
gameServer.define('farm_valley', FarmValleyRoom).filterBy(['ownerId']);
gameServer.define('ocean', OceanRoom);

await sub.subscribe(
  'player:appearance',
  'player:kick',
  'apartment:updated',
  'events',
  'mythic_fish',
  'farm:updated',
  'weather:updated',
  SEC_KEYS.blockChannel,
);
sub.on('message', async (channel, raw) => {
  try {
    if (channel === SEC_KEYS.blockChannel) {
      const secMsg = JSON.parse(raw) as Partial<BlockPubSubMessage>;
      if (!secMsg.target || !secMsg.targetType || !secMsg.action) return;
      if (secMsg.action === 'block' && secMsg.targetType === 'ip') {
        registry.kickIp(secMsg.target, secMsg.reason ?? 'IP blocked');
      }
      const rooms = await matchMaker.query({});
      for (const cached of rooms) {
        const room = matchMaker.getLocalRoomById(cached.roomId) as unknown as BaseRoom | undefined;
        if (!room) continue;
        if (secMsg.action === 'block' && secMsg.targetType === 'ip') {
          room.kickByIp(secMsg.target, secMsg.reason ?? 'IP blocked');
        } else if (secMsg.action === 'block' && secMsg.targetType === 'user') {
          room.kick(secMsg.target, 'account_blocked');
        } else if (secMsg.action === 'mute' && secMsg.targetType === 'mute') {
          room.applyMuteState(secMsg.target, secMsg.expiresAt, secMsg.reason);
        } else if (secMsg.action === 'unmute' && secMsg.targetType === 'mute') {
          room.applyMuteState(secMsg.target, undefined);
        }
      }
      return;
    }
    if (channel === 'mythic_fish') {
      const mythicMsg = JSON.parse(raw) as Record<string, unknown>;
      const rooms = await matchMaker.query({});
      for (const cached of rooms) {
        const room = matchMaker.getLocalRoomById(cached.roomId) as unknown as BaseRoom | undefined;
        if (room instanceof TownRoom || room instanceof OceanRoom) {
          await room.mythicBoss.syncFromRedis(mythicMsg);
        } else if (room && (mythicMsg.type === 'summoned' || mythicMsg.type === 'caught')) {
          const text =
            mythicMsg.type === 'summoned'
              ? `🌊 CÁ THẦN XUẤT THẾ! "${(mythicMsg.event as { speciesName?: string })?.speciesName ?? 'Cá Thần'}" vừa xuất hiện!`
              : `👑 KỲ TÍCH! ${mythicMsg.winnerName} vừa câu được Cá Thần "${mythicMsg.speciesName}" (${mythicMsg.sizeCm} cm)!`;
          room.broadcast('mythic_fish:announcement', { kind: mythicMsg.type, text });
        }
      }
      return;
    }
    if (channel === 'weather:updated') {
      const weather = JSON.parse(raw);
      setLatestWeather(weather);
      const rooms = await matchMaker.query({});
      for (const cached of rooms) {
        const room = matchMaker.getLocalRoomById(cached.roomId) as unknown as BaseRoom | undefined;
        if (room) {
          if (room instanceof TownRoom) room.setWeather(weather);
          if (room instanceof BaseFarmRoom) room.setWeather(weather);
          room.broadcast('weather:updated', weather);
        }
      }
      return;
    }
    const msg = JSON.parse(raw) as Record<string, unknown> & {
      userId?: string;
      ownerId?: string;
      privacyChanged?: boolean;
      appearance?: unknown;
      statusText?: string;
      reason?: string;
    };
    const msgKind = typeof msg.kind === 'string' ? msg.kind : undefined;
    // Always invalidate public farm access cache unconditionally even if no FarmRoom is active on this node.
    if (
      channel === 'farm:updated' &&
      msg.ownerId &&
      (msg.privacyChanged || msgKind === 'settings' || msgKind === 'privacy' || msgKind === 'tractor')
    ) {
      invalidatePublicFarmAccessCache(msg.ownerId);
    }
    const rooms = await matchMaker.query({});
    for (const cached of rooms) {
      const room = matchMaker.getLocalRoomById(cached.roomId) as unknown as BaseRoom | undefined;
      if (!room) continue;
      if (channel === 'player:appearance' && msg.userId)
        room.updateAppearance(msg.userId, msg.appearance, msg.statusText);
      if (channel === 'player:kick' && msg.userId) room.kick(msg.userId, msg.reason);
      if (channel === 'apartment:updated' && room instanceof ApartmentRoom && room.owner === msg.ownerId)
        await room.reloadLayout();
      if (channel === 'farm:updated' && room instanceof BaseFarmRoom && room.owner === msg.ownerId)
        room.handleFarmDelta(msg);
      if (channel === 'events' && room instanceof TownRoom) await room.syncEvent();
    }
  } catch (err) {
    log('error', 'pubsub handler failed', { channel, err: String(err) });
  }
});

await gameServer.listen(PORT, HOST);
log('info', 'realtime listening', {
  port: PORT,
  maxWsPerIp: securityConfig.maxWsPerIp,
  maxWsPerUser: securityConfig.maxWsPerUser,
  maxCcu: securityConfig.maxRealtimeCcu,
  maxRooms: securityConfig.maxRealtimeRooms,
});

const shutdown = async () => {
  log('info', 'shutting down');
  await gameServer.gracefullyShutdown(false);
  redis.disconnect();
  sub.disconnect();
  process.exit(0);
};
process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());
