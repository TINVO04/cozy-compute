import type { AuthContext, Client } from '@colyseus/core';
import {
  drivingSpeed,
  getAnyFarmPlotRect,
  getWeatherFarmBuff,
  PLAYER_SPEED,
  TRACTOR_SPEED_PX,
  TRACTOR_SWEEP_MODES,
  vehicleById,
  type ActiveTractorTier,
  type FarmMapKind,
  type FarmPortalTicket,
  type FarmStateDelta,
  type TractorSweepMode,
  type TractorTier,
  type WeatherCondition,
  type WeatherTelemetry,
} from '@cozy/game-data';
import { BaseRoom, type AuthenticatedSession, type ClientData, getDeps, getLatestWeather } from './base.js';
import type { PlayerState } from '../schema.js';
import { WS_CLOSE } from '../security/config.js';
import { isSafeId } from '../security/guard.js';
import { consumeEntryTicket } from '../security/redis-security.js';

/** Generous AoE reach radius (px) around a plot center (supports Tier 4 3x3 tools while blocking cross-map spoof). */
const FARM_PLOT_ACTION_MAX_DIST_PX = 260;
const FARM_ACTION_RATE_WINDOW_MS = 1000;
const FARM_ACTION_RATE_MAX = 5;
const PUBLIC_FARM_ACCESS_CACHE_TTL_MS = 3000;
const PUBLIC_FARM_ACCESS_CACHE_MAX_ENTRIES = 1000;

export interface FarmAccessInfo {
  allowed: boolean;
  isOwner: boolean;
  ownerName?: string;
  tractorTier?: number;
  tractorFuel?: number;
}

interface PublicFarmAccessCacheEntry {
  value: FarmAccessInfo;
  expiresAt: number;
}

/**
 * Short-TTL cache for non-owner public farm access (never caches private/denied/PIN-token responses).
 * Prevents 19+ concurrent visitors from redundantly hammering /internal/farm-access on the same public farm.
 */
const publicFarmAccessCache = new Map<string, PublicFarmAccessCacheEntry>();
const publicFarmAccessInFlight = new Map<string, Promise<FarmAccessInfo>>();

export function invalidatePublicFarmAccessCache(ownerId?: string): void {
  if (ownerId) {
    publicFarmAccessCache.delete(ownerId);
    publicFarmAccessInFlight.delete(ownerId);
    return;
  }
  publicFarmAccessCache.clear();
  publicFarmAccessInFlight.clear();
}

async function resolveFarmAccess(
  ownerId: string,
  visitorId: string,
  farmToken?: string,
): Promise<FarmAccessInfo> {
  const canUsePublicCache = !farmToken && visitorId !== ownerId;
  if (!canUsePublicCache) {
    return getDeps().api.farmAccess(ownerId, visitorId, farmToken);
  }

  const now = Date.now();
  const cached = publicFarmAccessCache.get(ownerId);
  if (cached) {
    if (cached.expiresAt > now) {
      return { ...cached.value };
    }
    publicFarmAccessCache.delete(ownerId);
  }

  const pending = publicFarmAccessInFlight.get(ownerId);
  if (pending) {
    const resolved = await pending;
    return { ...resolved };
  }

  const request = getDeps().api.farmAccess(ownerId, visitorId, undefined);
  publicFarmAccessInFlight.set(ownerId, request);
  try {
    const access = await request;
    // Only cache confirmed non-owner public access if this exact request was not invalidated mid-flight.
    if (publicFarmAccessInFlight.get(ownerId) === request && access.allowed && !access.isOwner) {
      if (publicFarmAccessCache.size >= PUBLIC_FARM_ACCESS_CACHE_MAX_ENTRIES) {
        const sweepNow = Date.now();
        for (const [k, v] of publicFarmAccessCache) {
          if (v.expiresAt <= sweepNow) publicFarmAccessCache.delete(k);
        }
        if (publicFarmAccessCache.size >= PUBLIC_FARM_ACCESS_CACHE_MAX_ENTRIES) {
          const oldestKey = publicFarmAccessCache.keys().next().value;
          if (oldestKey !== undefined) publicFarmAccessCache.delete(oldestKey);
        }
      }
      const entryValue: FarmAccessInfo = {
        allowed: true,
        isOwner: false,
        ...(access.ownerName !== undefined ? { ownerName: access.ownerName } : {}),
        ...(access.tractorTier !== undefined ? { tractorTier: access.tractorTier } : {}),
        ...(access.tractorFuel !== undefined ? { tractorFuel: access.tractorFuel } : {}),
      };
      publicFarmAccessCache.set(ownerId, {
        value: entryValue,
        expiresAt: Date.now() + PUBLIC_FARM_ACCESS_CACHE_TTL_MS,
      });
      return { ...entryValue };
    }
    return access;
  } finally {
    if (publicFarmAccessInFlight.get(ownerId) === request) {
      publicFarmAccessInFlight.delete(ownerId);
    }
  }
}

export interface FarmSession extends AuthenticatedSession {
  farmAccess?: FarmAccessInfo;
  _portalTicket?: FarmPortalTicket | null;
}

export function portalTicketRedisKey(userId: string): string {
  return `farm:portal:${userId}`;
}

function normalizeTractorTier(raw: unknown): TractorTier {
  const n = Math.floor(Number(raw ?? 0));
  if (n === 1 || n === 2 || n === 3) return n;
  return 0;
}

function normalizeTractorMode(raw: unknown): TractorSweepMode {
  return typeof raw === 'string' && (TRACTOR_SWEEP_MODES as readonly string[]).includes(raw)
    ? (raw as TractorSweepMode)
    : 'till';
}

/**
 * Shared authoritative Farm room base for both `farm` (64x44) and `farm_valley` (56x40).
 * Enforces identical static onAuth, privacy/PIN ACL, live eviction, plot-range proximity,
 * co-op watering, guest anti-theft, and server-validated Tractor driving & speed clamping.
 */
export abstract class BaseFarmRoom extends BaseRoom {
  override maxClients = 30;
  protected static expectedMapKind: FarmMapKind = 'farm';

  protected abstract readonly farmMapKind: FarmMapKind;
  protected abstract readonly plotIndexMin: number;
  protected abstract readonly plotIndexMax: number;
  protected abstract defaultLabel(): string;
  protected abstract ownerLabel(ownerName: string): string;

  protected ownerId = '';
  protected ownerTractorTier: TractorTier = 0;
  /** Keyed by sessionId so reconnect grace windows and multi-tab handoffs never wipe an active session's role. */
  protected sessionPermissions = new Map<string, { userId: string; isOwner: boolean }>();
  protected actionRates = new Map<string, number[]>();
  protected weather: WeatherTelemetry | null = null;

  protected presenceKey() {
    return `${this.farmMapKind}:${this.ownerId}`;
  }

  private checkRateLimit(sessionId: string): boolean {
    const now = Date.now();
    const history = (this.actionRates.get(sessionId) ?? []).filter(
      (t) => now - t < FARM_ACTION_RATE_WINDOW_MS,
    );
    if (history.length >= FARM_ACTION_RATE_MAX) {
      this.actionRates.set(sessionId, history);
      return false;
    }
    history.push(now);
    this.actionRates.set(sessionId, history);
    return true;
  }

  private isNearPlot(p: PlayerState, plotIndex: number): boolean {
    const rect = getAnyFarmPlotRect(plotIndex);
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    return Math.hypot(p.x - cx, p.y - cy) <= FARM_PLOT_ACTION_MAX_DIST_PX;
  }

  protected emitTractorState(client: Client, p: PlayerState) {
    client.send('tractor:state', {
      isDrivingTractor: p.isDrivingTractor,
      tractorTier: normalizeTractorTier(p.tractorTier),
      tractorMode: normalizeTractorMode(p.tractorMode),
    });
  }

  setWeather(weather: WeatherTelemetry) {
    this.weather = weather;
    const buff = getWeatherFarmBuff(weather.condition as WeatherCondition);
    this.broadcast('farm:weather_buff', buff);
  }

  handleFarmDelta(delta: Partial<FarmStateDelta> & { ownerId?: string; privacyChanged?: boolean }) {
    const now = Date.now();
    const updatedAt = typeof delta.updatedAt === 'number' ? delta.updatedAt : now;
    const kindStr = String(delta.kind ?? '');
    const targetOwnerId = delta.ownerId ?? this.ownerId;
    const isPrivacyChange = Boolean(delta.privacyChanged || kindStr === 'privacy' || kindStr === 'settings');
    const isTractorChange = kindStr === 'tractor' || kindStr === 'tractor_sweep';

    if ((isPrivacyChange || isTractorChange) && targetOwnerId) {
      invalidatePublicFarmAccessCache(targetOwnerId);
    }

    // Keep server-authoritative tractor tier in sync immediately on unlock/upgrade deltas
    if (isTractorChange && typeof delta.tractorTier === 'number') {
      const nextTier = normalizeTractorTier(delta.tractorTier);
      this.ownerTractorTier = nextTier;
      for (const [sid, perm] of this.sessionPermissions) {
        if (!perm.isOwner) continue;
        const p = this.state.players.get(sid);
        if (p && p.isDrivingTractor) {
          if (nextTier === 0) {
            p.isDrivingTractor = false;
            p.tractorTier = 0;
          } else {
            p.tractorTier = nextTier;
          }
          const d = this.data.get(sid);
          if (d) p.speed = this.playerSpeedFor(d, p);
          const ownerClient = this.clients.find((c) => c.sessionId === sid);
          if (ownerClient) this.emitTractorState(ownerClient, p);
        }
      }
    }

    this.broadcast('farm:state_delta', {
      ownerId: delta.ownerId ?? this.ownerId,
      actorId: delta.actorId ?? this.ownerId,
      kind: delta.kind ?? 'plot',
      plotIndices: delta.plotIndices,
      zoneId: delta.zoneId,
      slotIndex: delta.slotIndex,
      animalId: delta.animalId,
      stationId: delta.stationId,
      tractorTier: delta.tractorTier,
      sweepMode: delta.sweepMode,
      mapKind: delta.mapKind,
      message: delta.message,
      updatedAt,
    });
    this.broadcast('farm:updated', {
      ownerId: delta.ownerId ?? this.ownerId,
      kind: delta.kind ?? 'plot',
      updatedAt,
    });

    if (isPrivacyChange) {
      void this.revalidateGuestAccess();
    }
  }

  /** Re-validates connected non-owner guests after owner changes privacy/password and evicts revoked sessions. */
  async revalidateGuestAccess() {
    const api = getDeps()?.api;
    if (!api || typeof api.farmAccess !== 'function' || !this.ownerId) return;
    for (const [sid, perm] of [...this.sessionPermissions]) {
      if (perm.isOwner) continue;
      try {
        const res = await api.farmAccess(this.ownerId, perm.userId);
        if (!res.allowed) {
          const guestClient = this.clients.find((c) => c.sessionId === sid);
          guestClient?.send('notice', {
            kind: 'warning',
            text: 'Chủ trang trại đã thay đổi quyền riêng tư.',
          });
          this.kickClient(guestClient, WS_CLOSE.BLOCKED, 'Farm access revoked');
        }
      } catch {
        // Non-fatal on transient API outage
      }
    }
  }

  protected static override async authorizeJoin(
    session: AuthenticatedSession,
    options: Record<string, unknown>,
    _context?: AuthContext,
  ): Promise<FarmSession> {
    const ownerId = options?.ownerId;
    if (!isSafeId(ownerId)) {
      throw new Error('Mã trang trại không hợp lệ.');
    }
    const farmToken =
      typeof options?.farmToken === 'string' && options.farmToken.length <= 128
        ? options.farmToken
        : undefined;
    const redis = getDeps()?.redis;
    const ticketKey = portalTicketRedisKey(session.userId);
    const [access, rawTicket] = await Promise.all([
      resolveFarmAccess(ownerId, session.userId, farmToken),
      redis && typeof redis.get === 'function'
        ? redis.get(ticketKey).catch(() => null)
        : Promise.resolve(null),
    ]);
    if (!access.allowed) {
      throw new Error('Mật khẩu trang trại không chính xác hoặc trang trại đang riêng tư.');
    }

    let portalTicket: FarmPortalTicket | null = null;
    if (rawTicket && redis) {
      try {
        const parsed = JSON.parse(rawTicket) as Partial<FarmPortalTicket>;
        if (
          parsed &&
          parsed.ownerId === ownerId &&
          parsed.to === this.expectedMapKind &&
          (parsed.from === 'farm' || parsed.from === 'farm_valley')
        ) {
          const consumedRaw = await consumeEntryTicket(redis, ticketKey);
          if (consumedRaw) {
            const verified = JSON.parse(consumedRaw) as Partial<FarmPortalTicket>;
            if (verified.ownerId === ownerId && verified.to === this.expectedMapKind) {
              portalTicket = {
                from: verified.from === 'farm_valley' ? 'farm_valley' : 'farm',
                to: this.expectedMapKind,
                ownerId,
                isDrivingTractor: Boolean(verified.isDrivingTractor),
                tractorTier: normalizeTractorTier(verified.tractorTier),
                tractorMode: normalizeTractorMode(verified.tractorMode),
              };
            }
          }
        }
      } catch {
        // Ignore malformed or transient Redis errors
      }
    }

    return { ...session, farmAccess: access, _portalTicket: portalTicket };
  }

  protected async issuePortalTicket(client: Client, targetMap: FarmMapKind, eventName: string) {
    const p = this.state.players.get(client.sessionId);
    if (!p?.connected) return;
    const ticket: FarmPortalTicket = {
      from: this.farmMapKind,
      to: targetMap,
      ownerId: this.ownerId,
      isDrivingTractor: Boolean(p.isDrivingTractor && this.isClientOwner(client.sessionId)),
      tractorTier: p.isDrivingTractor ? normalizeTractorTier(p.tractorTier) : 0,
      tractorMode: normalizeTractorMode(p.tractorMode),
    };
    try {
      const redis = getDeps()?.redis;
      if (redis && typeof redis.set === 'function') {
        await redis.set(portalTicketRedisKey(p.userId), JSON.stringify(ticket), 'EX', 30);
      }
      client.send(eventName, { ownerId: this.ownerId, from: this.farmMapKind });
    } catch {
      client.send('notice', { kind: 'warning', text: 'Chưa thể chuyển khu vực lúc này. Hãy thử lại.' });
    }
  }

  override onCreate(options: { ownerId?: string }) {
    if (!isSafeId(options?.ownerId)) {
      throw new Error('Mã trang trại không hợp lệ.');
    }
    this.ownerId = options.ownerId;
    this.setup();
    this.state.kind = this.farmMapKind;
    this.state.label = this.defaultLabel();

    const cachedWeather = getLatestWeather() as WeatherTelemetry | null;
    if (cachedWeather && typeof cachedWeather === 'object' && 'condition' in cachedWeather) {
      this.weather = cachedWeather;
    }

    this.onSecureMessage<{ plotIndex?: number }>(
      'farm:water',
      { bucket: 'ws.farm.action', capacity: 12, refillPerSec: 6, maxBytes: 256 },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        if (!p) return;
        const plotIndex = msg?.plotIndex;
        if (
          typeof plotIndex !== 'number' ||
          !Number.isInteger(plotIndex) ||
          plotIndex < this.plotIndexMin ||
          plotIndex > this.plotIndexMax
        ) {
          return;
        }
        if (!this.checkRateLimit(client.sessionId)) return;
        if (!this.isNearPlot(p, plotIndex)) {
          client.send('notice', { kind: 'warning', text: 'Hãy đứng gần ô đất hơn để tưới nước!' });
          return;
        }
        this.broadcast('farm:plot_watered', {
          plotIndex,
          wateredBy: client.sessionId,
          userId: p.userId,
          name: p.name,
          at: Date.now(),
        });
      },
    );

    this.onSecureMessage<{ plotIndex?: number }>(
      'farm:harvest',
      { bucket: 'ws.farm.action', capacity: 12, refillPerSec: 6, maxBytes: 256 },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        if (!p) return;
        if (!this.isClientOwner(client.sessionId)) {
          client.send('notice', {
            kind: 'error',
            text: 'Khách không được phép thu hoạch nông sản của chủ trại!',
          });
          return;
        }
        const plotIndex = msg?.plotIndex;
        if (
          typeof plotIndex !== 'number' ||
          !Number.isInteger(plotIndex) ||
          plotIndex < this.plotIndexMin ||
          plotIndex > this.plotIndexMax
        ) {
          return;
        }
        if (!this.checkRateLimit(client.sessionId)) return;
        if (!this.isNearPlot(p, plotIndex)) {
          client.send('notice', { kind: 'warning', text: 'Hãy đứng gần ô đất hơn để thu hoạch!' });
          return;
        }
        this.broadcast('farm:plot_harvested', {
          plotIndex,
          harvestedBy: p.userId,
          at: Date.now(),
        });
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
          const data = this.data.get(client.sessionId);
          if (data) p.speed = this.playerSpeedFor(data, p);
          return;
        }
        const vehicle = vehicleById(this.sessionFor(client.sessionId)?.appearance.vehicle);
        if (!vehicle) {
          client.send('notice', { kind: 'warning', text: 'Hãy mua và chọn xe tại Gara Bạc Hà trước.' });
          return;
        }
        if (p.isDrivingTractor) {
          p.isDrivingTractor = false;
          p.tractorTier = 0;
          this.emitTractorState(client, p);
        }
        p.vehicle = vehicle.id;
        const data = this.data.get(client.sessionId);
        if (data) p.speed = this.playerSpeedFor(data, p);
      },
    );

    this.onSecureMessage(
      'tractor:toggle',
      { bucket: 'ws.farm.tractor', capacity: 4, refillPerSec: 2, maxBytes: 256 },
      async (client) => {
        const p = this.state.players.get(client.sessionId);
        if (!p) return;
        if (!this.isClientOwner(client.sessionId)) {
          client.send('notice', {
            kind: 'error',
            text: 'Chỉ chủ nông trại mới được điều khiển Máy Cày!',
          });
          return;
        }
        if (p.isDrivingTractor) {
          p.isDrivingTractor = false;
          p.tractorTier = 0;
          const data = this.data.get(client.sessionId);
          if (data) p.speed = this.playerSpeedFor(data, p);
          this.emitTractorState(client, p);
          return;
        }

        let tier = this.ownerTractorTier;
        if (tier < 1) {
          // One bounded authoritative re-check in case owner just unlocked tractor before Redis delta arrived.
          try {
            const api = getDeps()?.api;
            if (api && typeof api.farmAccess === 'function') {
              const fresh = await api.farmAccess(this.ownerId, p.userId);
              tier = normalizeTractorTier(fresh.tractorTier);
              this.ownerTractorTier = tier;
            }
          } catch {
            // Keep cached tier on transient outage
          }
        }

        if (tier < 1) {
          client.send('notice', {
            kind: 'warning',
            text: 'Hãy mở khóa Máy Cày tại Nhà Xe Máy Cày (Thung Lũng Hoa) trước!',
          });
          return;
        }

        // Mutually exclusive with street vehicle
        p.vehicle = '';
        p.isDrivingTractor = true;
        p.tractorTier = tier;
        const data = this.data.get(client.sessionId);
        if (data) p.speed = this.playerSpeedFor(data, p);
        this.emitTractorState(client, p);
      },
    );

    this.onSecureMessage<{ mode?: unknown }>(
      'tractor:mode',
      { bucket: 'ws.farm.tractor', capacity: 8, refillPerSec: 4, maxBytes: 128, requirePlainObject: true },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        if (!p) return;
        if (!this.isClientOwner(client.sessionId)) {
          client.send('notice', {
            kind: 'error',
            text: 'Chỉ chủ nông trại mới được chuyển chế độ Máy Cày!',
          });
          return;
        }
        const rawMode = msg?.mode;
        if (typeof rawMode !== 'string' || !(TRACTOR_SWEEP_MODES as readonly string[]).includes(rawMode)) {
          return;
        }
        p.tractorMode = rawMode;
        this.emitTractorState(client, p);
      },
    );
  }

  override onJoin(client: Client, options: unknown, session: FarmSession) {
    if (session.farmAccess) {
      if (session.farmAccess.ownerName) {
        const nextLabel = this.ownerLabel(session.farmAccess.ownerName);
        if (this.state.label !== nextLabel) this.state.label = nextLabel;
      }
      if (typeof session.farmAccess.tractorTier === 'number') {
        this.ownerTractorTier = normalizeTractorTier(session.farmAccess.tractorTier);
      }
      this.sessionPermissions.set(client.sessionId, {
        userId: session.userId,
        isOwner: session.farmAccess.isOwner,
      });
    }
    super.onJoin(client, options, session);
    const p = this.state.players.get(client.sessionId);
    if (p) {
      const ticket = session._portalTicket;
      const resumeTractor = Boolean(
        ticket &&
        ticket.ownerId === this.ownerId &&
        ticket.to === this.farmMapKind &&
        ticket.isDrivingTractor &&
        session.farmAccess?.isOwner &&
        this.ownerTractorTier >= 1,
      );

      if (resumeTractor) {
        p.vehicle = '';
        p.isDrivingTractor = true;
        p.tractorTier = this.ownerTractorTier;
        p.tractorMode = normalizeTractorMode(ticket?.tractorMode);
        const data = this.data.get(client.sessionId);
        if (data) p.speed = this.playerSpeedFor(data, p);
        this.emitTractorState(client, p);
      } else {
        const optVehicle = (options as { vehicle?: string } | undefined)?.vehicle;
        if (optVehicle && optVehicle === session.appearance.vehicle && vehicleById(optVehicle)) {
          p.vehicle = optVehicle;
          const data = this.data.get(client.sessionId);
          if (data) p.speed = this.playerSpeedFor(data, p);
        }
      }
    }
    if (this.weather?.condition) {
      client.send('farm:weather_buff', getWeatherFarmBuff(this.weather.condition as WeatherCondition));
    }
  }

  protected override playerSpeedFor(_d: ClientData, p: PlayerState) {
    if (p.isDrivingTractor && p.tractorTier >= 1) {
      const clampedTier = Math.max(1, Math.min(3, Math.floor(p.tractorTier))) as ActiveTractorTier;
      return TRACTOR_SPEED_PX[clampedTier];
    }
    return p.vehicle ? drivingSpeed(p.vehicle, p.x, p.y, true) : PLAYER_SPEED;
  }

  protected override tick(dtMs: number) {
    super.tick(dtMs);
    // Sweep orphaned sessionPermissions / actionRates entries from aborted handshakes.
    for (const sid of this.sessionPermissions.keys()) {
      if (!this.state.players.has(sid) && !this.hasReservedSeat(sid)) {
        this.sessionPermissions.delete(sid);
        this.actionRates.delete(sid);
      }
    }
  }

  override async onLeave(client: Client, consented: boolean) {
    await super.onLeave(client, consented);
    // Only clear session permissions if the player actually left (not reconnected during grace window).
    if (!this.state.players.has(client.sessionId)) {
      this.sessionPermissions.delete(client.sessionId);
      this.actionRates.delete(client.sessionId);
    }
  }

  get owner() {
    return this.ownerId;
  }

  isClientOwner(sessionId: string): boolean {
    return Boolean(this.sessionPermissions.get(sessionId)?.isOwner);
  }
}
