import { MARTIAL_DOOR, caveNear, getBienHoaTime, isAnglerPose } from '@cozy/game-data';
import { randomUUID } from 'node:crypto';
import { TownLifeSimulation, type TownEnvironment } from '@cozy/game-data';
import { TownActorState } from '../schema.js';
import {
  drivingSpeed,
  onRoad,
  onDriveway,
  vehicleById,
  redLightCrossing,
  TRAFFIC_LABELS,
  TRAFFIC_FINES,
  PLAYER_SPEED,
  type TrafficViolation,
} from '@cozy/game-data';
import type { AuthContext, Client } from '@colyseus/core';
import {
  BLOCKERS,
  getTownReturnSpawn,
  MAP_HEIGHT,
  MAP_WIDTH,
  SPAWN,
  TOWN_RESTROOM_HOUSE,
} from '@cozy/game-data';
import { DuckState, EventState, type PlayerState } from '../schema.js';
import { BaseRoom, getDeps, type AuthenticatedSession, type WorldSpec, type ClientData } from './base.js';
import {
  isNearTownFishingWater,
  MythicBossRoomController,
  sanitizeRemoteCastPayload,
  sanitizeRemoteNibblePayload,
} from '../mythic-boss.js';
import { consumeEntryTicket, reportRealtimeSecurityEvent } from '../security/redis-security.js';

interface ActiveEvent {
  eventId: string;
  title: string;
  ducks: { id: string; x: number; y: number }[];
  endsAt: string;
  participants: string[];
}

const DUCK_RADIUS = 22;

const RETURN_ROOM_ALIASES: Record<string, string> = {
  showroom: 'showroom',
  martial: 'martial',
  cave: 'cave',
  guardian: 'cave',
  farm: 'farm',
  farm_gate: 'farm',
  farm_valley: 'farm',
  ocean: 'ocean',
  pier: 'ocean',
  apartment: 'apartment',
  apartments: 'apartment',
  cybernet: 'cybernet',
  horror: 'horror',
  company: 'company',
  vietprodev: 'company',
  university: 'university',
  dntu: 'university',
  comga: 'comga',
  bida: 'bida',
};

function canonicalReturnRoom(name: string | null | undefined): string | null {
  if (typeof name !== 'string') return null;
  const key = name.trim().toLowerCase();
  return RETURN_ROOM_ALIASES[key] ?? null;
}

export class TownRoom extends BaseRoom {
  private townLife = new TownLifeSimulation();
  private weather: TownEnvironment | null = null;
  public mythicBoss = new MythicBossRoomController(this, 'town');
  private activeActorIds = new Set<string>();
  private connectedPlayersBuf: PlayerState[] = [];
  private townLifeSyncTick = 0;
  private lastServerTimeBroadcast = 0;

  setWeather(w: TownEnvironment) {
    this.weather = w;
  }

  private syncTownLife() {
    this.activeActorIds.clear();
    const actors = this.townLife.actors;
    for (let i = 0; i < actors.length; i++) {
      this.activeActorIds.add(actors[i]!.id);
    }
    for (const id of this.state.townActors.keys()) {
      if (!this.activeActorIds.has(id)) this.state.townActors.delete(id);
    }
    for (let i = 0; i < actors.length; i++) {
      const actor = actors[i]!;
      let state = this.state.townActors.get(actor.id);
      if (!state) {
        state = new TownActorState();
        state.id = actor.id;
        state.kind = actor.kind;
        state.variant = actor.variant;
        this.state.townActors.set(actor.id, state);
      }
      // Quantize ambient NPC coordinates to 0.5px and dirty-check every field so idle
      // or subtly jittering actors do not trigger 20Hz full-object schema patches.
      const qx = Math.round(actor.x * 2) / 2;
      const qy = Math.round(actor.y * 2) / 2;
      const qAlt = Math.round(actor.altitude * 2) / 2;
      if (state.mode !== actor.mode) state.mode = actor.mode;
      if (state.x !== qx) state.x = qx;
      if (state.y !== qy) state.y = qy;
      if (state.dir !== actor.dir) state.dir = actor.dir;
      if (state.moving !== actor.moving) state.moving = actor.moving;
      if (state.altitude !== qAlt) state.altitude = qAlt;
      if (state.speech !== actor.speech) state.speech = actor.speech;
    }
  }

  /** Fast 20Hz sync restricted strictly to currently carried cats so ambient NPCs remain at 5Hz. */
  private syncCarriedCats() {
    if (this.carriedCats.size === 0) return;
    const actors = this.townLife.actors;
    for (const catId of this.carriedCats.values()) {
      const state = this.state.townActors.get(catId);
      if (!state) continue;
      for (let i = 0; i < actors.length; i++) {
        const actor = actors[i]!;
        if (actor.id !== catId) continue;
        const qx = Math.round(actor.x * 2) / 2;
        const qy = Math.round(actor.y * 2) / 2;
        const qAlt = Math.round(actor.altitude * 2) / 2;
        if (state.mode !== actor.mode) state.mode = actor.mode;
        if (state.x !== qx) state.x = qx;
        if (state.y !== qy) state.y = qy;
        if (state.dir !== actor.dir) state.dir = actor.dir;
        if (state.moving !== actor.moving) state.moving = actor.moving;
        if (state.altitude !== qAlt) state.altitude = qAlt;
        break;
      }
    }
  }
  override maxClients = 150;
  trafficEnforcementEnabled = false;
  private trafficStepMs = 50;
  private traffic = new Map<string, { x: number; y: number; offRoadMs: number; lastFine: number }>();
  private pendingFines = new Map<
    string,
    { ticketId: string; violation: TrafficViolation; retryAt: number; busy: boolean }
  >();
  private carriedCats = new Map<string, string>();
  private lastWeatherPoll = 0;
  private participants = new Set<string>();
  private eventTimer: NodeJS.Timeout | undefined;

  protected world(): WorldSpec {
    return { width: MAP_WIDTH, height: MAP_HEIGHT, blockers: BLOCKERS, spawn: SPAWN };
  }

  protected presenceKey() {
    return 'town';
  }

  protected static override async authorizeJoin(
    session: AuthenticatedSession,
    _options: Record<string, unknown>,
    _context?: AuthContext,
  ): Promise<AuthenticatedSession> {
    const lastRoom = await consumeEntryTicket(getDeps()?.redis, `player:last_room:${session.userId}`).catch(
      () => null,
    );
    session._lastRoom = lastRoom;
    return session;
  }

  override onCreate() {
    this.setup();
    this.state.kind = 'town';
    this.onSecureMessage(
      'showroom:enter',
      { bucket: 'ws.town.door', capacity: 2, refillPerSec: 1, maxBytes: 256 },
      async (client) => {
        const p = this.state.players.get(client.sessionId);
        if (!p?.connected || !onDriveway(p.x, p.y)) {
          client.send('notice', {
            kind: 'warning',
            text: 'Đến cửa Gara Bạc Hà ở phía nam quảng trường để vào.',
          });
          return;
        }
        try {
          await getDeps().redis.set('showroom:entry:' + p.userId, '1', 'EX', 30);
          p.vehicle = '';
          client.send('showroom:travel', {});
        } catch {
          client.send('notice', { kind: 'warning', text: 'Chưa mở được cửa gara. Hãy thử lại.' });
        }
      },
    );
    this.onSecureMessage(
      'martial:travel',
      { bucket: 'ws.town.door', capacity: 2, refillPerSec: 1, maxBytes: 256 },
      async (client) => {
        const p = this.state.players.get(client.sessionId);
        if (!p?.connected || !caveNear(p, MARTIAL_DOOR, 100)) return;
        try {
          await getDeps().redis.set('martial:entry:' + p.userId, '1', 'EX', 30);
          client.send('martial:travel', {});
        } catch {
          client.send('notice', { kind: 'warning', text: 'Chưa mở được võ đường. Hãy thử lại.' });
        }
      },
    );
    this.syncTownLife();
    void (async () => {
      try {
        const raw = await getDeps().redis.get('world:weather');
        if (raw) this.weather = JSON.parse(raw);
      } catch {
        // Redis optional in tests or offline
      }
    })();
    this.onSecureMessage(
      'town:talk',
      { bucket: 'ws.town.interact', capacity: 6, refillPerSec: 2, maxBytes: 256 },
      (client, message: unknown) => {
        const player = this.state.players.get(client.sessionId);
        if (!player?.connected || !message || typeof message !== 'object') return;
        const reply = this.townLife.talk((message as { id?: unknown }).id, player);
        if (!reply) return;
        this.syncTownLife();
        client.send('town:dialogue', reply);
      },
    );
    this.onSecureMessage(
      'town:cat:pickup',
      { bucket: 'ws.town.interact', capacity: 3, refillPerSec: 2, maxBytes: 256 },
      (client, message: unknown) => {
        const player = this.state.players.get(client.sessionId);
        if (!player?.connected || !message || typeof message !== 'object') return;
        // Prevent picking up a second cat which would permanently strand the first cat in 'carried' mode.
        if (this.carriedCats.has(client.sessionId)) return;
        const catId = (message as { id?: unknown }).id;
        if (typeof catId !== 'string') return;
        const cat = this.state.townActors.get(catId);
        if (!cat || cat.kind !== 'cat') return;
        if (Math.hypot(player.x - cat.x, player.y - cat.y) > 48) return;
        if (cat.mode === 'carried' || [...this.carriedCats.values()].includes(catId)) return;

        const success = this.townLife.pickUpCat(catId, client.sessionId, player);
        if (success) {
          this.carriedCats.set(client.sessionId, catId);
          this.syncTownLife();
        }
      },
    );
    this.onSecureMessage(
      'town:cat:putdown',
      { bucket: 'ws.town.interact', capacity: 3, refillPerSec: 2, maxBytes: 256 },
      (client, _message: unknown) => {
        const player = this.state.players.get(client.sessionId);
        if (!player?.connected) return;
        const catId = this.carriedCats.get(client.sessionId);
        if (!catId) return;

        const dropPos = { x: player.x, y: player.y + 4 };
        const success = this.townLife.putDownCat(catId, dropPos);
        if (success) {
          this.carriedCats.delete(client.sessionId);
          this.syncTownLife();
        }
      },
    );
    this.onSecureMessage(
      'vehicle:toggle',
      { bucket: 'ws.vehicle', capacity: 3, refillPerSec: 2, maxBytes: 256 },
      (client) => {
        const p = this.state.players.get(client.sessionId);
        if (!p) return;
        if (p.vehicle) {
          p.vehicle = '';
          return;
        }
        // Nobody rides out of a stall; from the ground people simply get up.
        if (p.sitting && p.chair) {
          client.send('notice', { kind: 'warning', text: 'Đứng dậy rồi hãy lên xe.' });
          return;
        }
        const vehicle = vehicleById(this.sessionFor(client.sessionId)?.appearance.vehicle);
        const text = !vehicle
          ? 'Hãy mua và chọn xe tại Gara Bạc Hà trước.'
          : this.trafficEnforcementEnabled && this.pendingFines.has(p.userId)
            ? 'Đang xử lý biên bản giao thông, vui lòng chờ.'
            : this.trafficEnforcementEnabled && !onRoad(p.x, p.y) && !onDriveway(p.x, p.y)
              ? 'Đến lòng đường hoặc sân gara để lên xe.'
              : '';
        if (text) {
          client.send('notice', { kind: 'warning', text });
          return;
        }
        p.sitting = false;
        p.vehicle = vehicle!.id;
        this.traffic.set(client.sessionId, {
          x: p.x,
          y: p.y,
          offRoadMs: 0,
          lastFine: this.traffic.get(client.sessionId)?.lastFine ?? 0,
        });
      },
    );
    this.state.label = 'Town';
    this.onSecureMessage(
      'cave:travel',
      { bucket: 'ws.town.door', capacity: 2, refillPerSec: 1, maxBytes: 256 },
      async (client) => {
        const p = this.state.players.get(client.sessionId);
        if (!p || p.x < 46 * 32 || p.y < 320 || p.y > 384) return;
        try {
          await getDeps().redis.set(`cave:entry:${p.userId}`, '1', 'EX', 30);
          client.send('cave:travel', {});
        } catch {
          client.send('notice', { kind: 'warning', text: 'Chưa thể mở lối vào hang. Hãy thử lại.' });
        }
      },
    );
    // Pub/Sub ('events' channel) pushes immediately; 30s safety-net poll recovers missed notifications.
    this.eventTimer = setInterval(() => void this.syncEvent(), 30_000);
    void this.syncEvent();
    void this.mythicBoss.syncFromRedis();

    this.onSecureMessage(
      'fishing:cast',
      { bucket: 'ws.fishing.cast', capacity: 2, refillPerSec: 1, maxBytes: 1536, rejectNonFinite: false },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        if (!p?.connected || p.vehicle) return;
        if (!isNearTownFishingWater(p.x, p.y)) {
          client.send('notice', { kind: 'warning', text: 'Hãy đứng gần hồ hoặc cầu tàu để thả cần câu!' });
          return;
        }
        const sanitized = sanitizeRemoteCastPayload(false, p, client.sessionId, msg);
        this.mythicBoss.registerBobber({
          sessionId: client.sessionId,
          userId: p.userId,
          name: p.name,
          waterX: sanitized.waterX,
          waterY: sanitized.waterY,
          castAt: Date.now(),
        });
        this.broadcast('fishing:remote_cast', sanitized, { except: client });
      },
    );

    this.onSecureMessage(
      'fishing:nibble',
      { bucket: 'ws.fishing.nibble', capacity: 6, refillPerSec: 4, maxBytes: 256 },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        if (!p?.connected || !this.mythicBoss.hasBobber(client.sessionId)) return;
        const sanitized = sanitizeRemoteNibblePayload(client.sessionId, msg);
        this.broadcast('fishing:remote_nibble', sanitized, { except: client });
      },
    );

    this.onSecureMessage(
      'fishing:bite',
      { bucket: 'ws.fishing.bite', capacity: 2, refillPerSec: 1, maxBytes: 128 },
      (client) => {
        const p = this.state.players.get(client.sessionId);
        if (!p?.connected || !this.mythicBoss.hasBobber(client.sessionId)) return;
        this.broadcast('fishing:remote_bite', { sessionId: client.sessionId }, { except: client });
      },
    );

    this.onSecureMessage<{ pose?: string; dir?: number }>(
      'fishing:pose',
      { bucket: 'ws.fishing.pose', capacity: 10, refillPerSec: 5, maxBytes: 128, requirePlainObject: true },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        if (!p?.connected || p.vehicle || !isNearTownFishingWater(p.x, p.y) || !isAnglerPose(msg.pose))
          return;
        const dir = [0, 1, 2, 3].find((d) => d === msg.dir);
        if (dir !== undefined) p.dir = dir;
        this.broadcast(
          'fishing:remote_pose',
          { sessionId: client.sessionId, pose: msg.pose, dir },
          { except: client },
        );
      },
    );

    this.onSecureMessage(
      'fishing:stop',
      { bucket: 'ws.fishing.stop', capacity: 3, refillPerSec: 2, maxBytes: 128 },
      (client) => {
        this.mythicBoss.removeBobber(client.sessionId);
        this.broadcast('fishing:remote_stop', { sessionId: client.sessionId }, { except: client });
      },
    );

    this.onSecureMessage<{ wish?: unknown }>(
      'town:plaza:lantern',
      { bucket: 'ws.plaza.lantern', capacity: 3, refillPerSec: 0.4, maxBytes: 128 },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        if (!p?.connected) return;
        const fountainX = 24 * 32;
        const fountainY = 17 * 32;
        // Require player to be in or near the Central Plaza around the fountain
        if (Math.hypot(p.x - fountainX, p.y - fountainY) > 340) return;
        const rawWish = typeof msg?.wish === 'string' ? msg.wish : '';
        const cleaned = Array.from(rawWish)
          .filter((ch) => {
            const code = ch.charCodeAt(0);
            return code >= 32 && code !== 127 && ch !== '<' && ch !== '>';
          })
          .join('')
          .trim()
          .slice(0, 48);
        const wish = cleaned || 'Bình an & may mắn ✨';
        const jitterX = Math.round((Math.random() - 0.5) * 34);
        const jitterY = Math.round((Math.random() - 0.5) * 18);
        this.broadcast('town:plaza:lantern', {
          userId: p.userId,
          name: p.name,
          x: fountainX + jitterX,
          y: 516 + jitterY,
          wish,
        });
      },
    );
  }

  override async onLeave(client: Client, consented: boolean) {
    this.mythicBoss.removeBobber(client.sessionId);
    const catId = this.carriedCats.get(client.sessionId);
    if (catId) {
      const p = this.state.players.get(client.sessionId);
      const dropPos = p ? { x: p.x, y: p.y + 4 } : { x: 768, y: 550 };
      this.townLife.putDownCat(catId, dropPos);
      this.carriedCats.delete(client.sessionId);
      this.syncTownLife();
    }
    this.broadcast('fishing:remote_stop', { sessionId: client.sessionId });
    await super.onLeave(client, consented);
  }

  override onDispose() {
    this.carriedCats.clear();
    if (this.eventTimer) clearInterval(this.eventTimer);
  }

  protected override spawnFor(session: AuthenticatedSession, options?: unknown): { x: number; y: number } {
    const rawFrom = (options as { from?: unknown } | undefined)?.from;
    const requestedFrom = typeof rawFrom === 'string' ? canonicalReturnRoom(rawFrom) : null;
    const verifiedLastRoom = canonicalReturnRoom(session._lastRoom);

    if (requestedFrom) {
      if (verifiedLastRoom && requestedFrom === verifiedLastRoom) {
        return getTownReturnSpawn(rawFrom as string);
      }
      // Anti-teleport: client claimed a return doorway without a matching server-recorded exit.
      reportRealtimeSecurityEvent(getDeps(), {
        category: 'anti_cheat',
        severity: 'medium',
        action: 'reject_teleport_spawn',
        ip: session._clientIp,
        userId: session.userId,
        room: 'town',
        bucket: 'ws.move',
        detail: { claimedFrom: rawFrom, serverLastRoom: session._lastRoom ?? null },
      });
    }
    // Scatter slightly so a crowd does not stack on one pixel when spawning in central plaza.
    return {
      x: SPAWN.x + Math.round((Math.random() - 0.5) * 96),
      y: SPAWN.y + Math.round((Math.random() - 0.5) * 32),
    };
  }

  override onJoin(client: Client, options: unknown, session: AuthenticatedSession) {
    super.onJoin(client, options, session);
    const p = this.state.players.get(client.sessionId);
    if (p) {
      p.inEvent = this.participants.has(session.userId);
      const optVehicle = (options as { vehicle?: string } | undefined)?.vehicle;
      const canMountAtSpawn = !this.trafficEnforcementEnabled || !this.pendingFines.has(p.userId);
      if (
        optVehicle &&
        optVehicle === session.appearance.vehicle &&
        vehicleById(optVehicle) &&
        canMountAtSpawn
      ) {
        p.vehicle = optVehicle;
        this.traffic.set(client.sessionId, {
          x: p.x,
          y: p.y,
          offRoadMs: 0,
          lastFine: 0,
        });
        const data = this.data.get(client.sessionId);
        if (data) p.speed = this.speedWithSoiled(this.playerSpeedFor(data, p), p);
      }
    }
  }

  /** Mirrors the event the API is running (stored in Redis) into room state. */
  async syncEvent() {
    try {
      const redis = getDeps()?.redis;
      if (!redis || typeof redis.get !== 'function') return;
      const raw = await redis.get('event:active');
      const active = raw ? (JSON.parse(raw) as ActiveEvent) : null;
      if (!active) {
        if (this.state.event) {
          this.state.event = undefined;
          this.participants.clear();
          this.state.players.forEach((p) => (p.inEvent = false));
        }
        return;
      }
      if (this.state.event?.id === active.eventId) return;
      const ev = new EventState();
      ev.id = active.eventId;
      ev.title = active.title;
      ev.endsAt = Date.parse(active.endsAt);
      const collected = await redis.smembers(`event:${active.eventId}:collected`);
      for (const d of active.ducks) {
        if (collected.includes(d.id)) continue;
        const duck = new DuckState();
        duck.x = d.x;
        duck.y = d.y;
        ev.ducks.set(d.id, duck);
      }
      const scores = await redis.hgetall(`event:${active.eventId}:scores`);
      for (const [uid, s] of Object.entries(scores)) ev.scores.set(uid, Number(s));
      this.participants = new Set(active.participants);
      this.state.players.forEach((p) => (p.inEvent = this.participants.has(p.userId)));
      this.state.event = ev;
      this.broadcast('notice', {
        kind: 'event',
        text: `${active.title} đã bắt đầu! Hãy nhặt vịt quanh thị trấn!`,
      });
    } catch {
      // Non-fatal on transient Redis/JSON error
    }
  }

  /** Sitting in one of the stalls: the server keeps the player on the spot outside they went in from. */
  protected override canWash(p: PlayerState): boolean {
    const { x, y, w, h } = TOWN_RESTROOM_HOUSE;
    const away = Math.hypot(p.x - Math.max(x, Math.min(x + w, p.x)), p.y - Math.max(y, Math.min(y + h, p.y)));
    return p.chair && away <= 52;
  }

  protected override playerSpeedFor(_d: ClientData, p: PlayerState) {
    return p.vehicle ? drivingSpeed(p.vehicle, p.x, p.y, !this.trafficEnforcementEnabled) : PLAYER_SPEED;
  }

  protected override tick(dtMs: number) {
    this.trafficStepMs = Math.max(0, Math.min(250, dtMs));
    const now = Date.now();
    // Broadcast serverTime at 1Hz (sufficient for traffic signals & clocks) to prevent empty 20Hz patches.
    if (now - this.lastServerTimeBroadcast >= 1000) {
      this.lastServerTimeBroadcast = now;
      this.state.serverTime = now;
    }
    super.tick(dtMs);
    this.mythicBoss.tick(dtMs);
    // Pub/Sub ('weather:updated' channel) pushes immediately; 30s safety-net poll keeps Redis in sync.
    if (now - this.lastWeatherPoll >= 30_000) {
      this.lastWeatherPoll = now;
      void (async () => {
        try {
          const raw = await getDeps().redis.get('world:weather');
          if (raw) this.weather = JSON.parse(raw);
        } catch {
          // Redis optional in tests or offline
        }
      })();
    }
    for (const [sid, catId] of this.carriedCats) {
      const player = this.state.players.get(sid);
      if (player?.connected) {
        this.townLife.updateCarrierPos(catId, { x: player.x, y: player.y });
      }
    }
    const bienHoa = getBienHoaTime(null, new Date(now));
    const isOverridden = !!(this.weather as { isOverridden?: boolean } | null)?.isOverridden;
    const effectiveEnv: TownEnvironment = this.weather
      ? {
          ...this.weather,
          timePhase: isOverridden ? this.weather.timePhase : bienHoa.phase,
          solarHour: isOverridden ? this.weather.solarHour : bienHoa.solarHour,
          now,
        }
      : {
          timePhase: bienHoa.phase,
          solarHour: bienHoa.solarHour,
          now,
        };
    this.connectedPlayersBuf.length = 0;
    this.state.players.forEach((p) => {
      if (p.connected) this.connectedPlayersBuf.push(p);
    });
    this.townLife.update(dtMs, now, this.connectedPlayersBuf, effectiveEnv);
    // Sync town ambient actors to Colyseus schema at 5Hz (every 4th tick) since clients smoothly interpolate them;
    // when a cat is carried, only that carried cat updates on intermediate ticks.
    if ((this.townLifeSyncTick++ & 3) === 0) {
      this.syncTownLife();
    } else if (this.carriedCats.size > 0) {
      this.syncCarriedCats();
    }
    if (this.trafficEnforcementEnabled) {
      for (const [userId, fine] of this.pendingFines) {
        if (!fine.busy && now >= fine.retryAt) void this.settleFine(userId, fine);
      }
    } else if (this.pendingFines.size > 0) {
      this.pendingFines.clear();
    }
    if (this.traffic.size > 0) {
      for (const sid of this.traffic.keys()) if (!this.state.players.has(sid)) this.traffic.delete(sid);
    }
  }

  private async settleFine(
    userId: string,
    fine: { ticketId: string; violation: TrafficViolation; retryAt: number; busy: boolean },
  ) {
    if (!this.trafficEnforcementEnabled) {
      this.pendingFines.delete(userId);
      return;
    }
    fine.busy = true;
    try {
      const result = await getDeps().api.trafficFine(userId, fine.ticketId, fine.violation);
      this.pendingFines.delete(userId);
      this.clientForUser(userId)?.send('traffic:fine', {
        ...result,
        violation: fine.violation,
        text: `${TRAFFIC_LABELS[fine.violation]}: phạt ${result.charged} Coin${result.charged < TRAFFIC_FINES[fine.violation] ? ' (giới hạn theo số dư)' : ''}. Xe đã dừng, nhấn V để lên lại trên đường.`,
      });
    } catch {
      fine.busy = false;
      fine.retryAt = Date.now() + 2000;
    }
  }

  protected override afterMove(p: PlayerState, _sessionId: string) {
    const now = Date.now();
    const prev = this.traffic.get(_sessionId);
    if (this.trafficEnforcementEnabled && p.vehicle && prev) {
      const moving = p.x !== prev.x || p.y !== prev.y;
      const offRoad = !onRoad(p.x, p.y) && !onDriveway(p.x, p.y);
      prev.offRoadMs = moving && offRoad ? prev.offRoadMs + this.trafficStepMs : 0;
      const violation: TrafficViolation | null = redLightCrossing(prev, p, now)
        ? 'red_light'
        : prev.offRoadMs >= 1000
          ? 'off_road'
          : null;
      if (violation && now - prev.lastFine >= 5000 && !this.pendingFines.has(p.userId)) {
        prev.lastFine = now;
        p.vehicle = '';
        this.pendingFines.set(p.userId, { ticketId: randomUUID(), violation, retryAt: 0, busy: false });
      }
    }
    if (prev) {
      prev.x = p.x;
      prev.y = p.y;
    }

    const ev = this.state.event;
    if (!ev || !p.inEvent || Date.now() > ev.endsAt) return;
    ev.ducks.forEach((duck, id) => {
      if (Math.hypot(duck.x - p.x, duck.y - p.y) > DUCK_RADIUS) return;
      ev.ducks.delete(id);
      void this.collect(ev.id, id, p);
    });
  }

  private async collect(eventId: string, duckId: string, p: PlayerState) {
    try {
      const { redis } = getDeps();
      // SADD is atomic across processes: only the first collector scores.
      const first = await redis.sadd(`event:${eventId}:collected`, duckId);
      if (!first) return;
      await redis.expire(`event:${eventId}:collected`, 3600);
      const score = await redis.hincrby(`event:${eventId}:scores`, p.userId, 1);
      this.state.event?.scores.set(p.userId, score);
      this.broadcast('notice', { kind: 'duck', text: `${p.name} đã nhặt được 1 chú vịt!` });
    } catch {
      // Non-fatal on Redis blip
    }
  }
}
