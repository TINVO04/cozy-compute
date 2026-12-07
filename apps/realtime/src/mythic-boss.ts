import type { Client } from '@colyseus/core';
import {
  FISHING_RODS,
  PIER,
  SHADOW_TIER_CONFIG,
  WATER,
  computePowerCastTarget,
  type FishShadowTier,
  type Rect,
  type ShadowTierOverride,
} from '@cozy/game-data';
import { getDeps, type BaseRoom } from './rooms/base.js';
import { MythicBossState } from './schema.js';

export interface ActiveBobberEntry {
  sessionId: string;
  userId: string;
  name: string;
  waterX: number;
  waterY: number;
  castAt: number;
}

interface RedisMythicEvent {
  eventId: string;
  speciesId: string;
  speciesName: string;
  rarity: string;
  title: string;
  roomKind: 'town' | 'ocean';
  shadowTier: FishShadowTier;
  customShadow?: ShadowTierOverride;
  weakenOnSnap: boolean;
  exhaustionStacks: number;
  snapCount: number;
  endsAt: number;
  hookedByUserId: string | null;
  hookedByName: string | null;
  hookedUntil: number;
}

// Smooth water patrol loops keeping Cá Thần strictly inside open water & passing pier/boat lanes
const TOWN_POND_WAYPOINTS = [
  { x: 1172, y: 735 },
  { x: 1168, y: 850 },
  { x: 1185, y: 958 },
  { x: 1295, y: 974 },
  { x: 1435, y: 940 },
  { x: 1465, y: 815 },
  { x: 1410, y: 705 },
  { x: 1320, y: 730 },
  { x: 1318, y: 880 },
  { x: 1255, y: 965 },
];

const OCEAN_RIVER_WAYPOINTS = [
  { x: 340, y: 720 },
  { x: 640, y: 780 },
  { x: 980, y: 820 },
  { x: 1280, y: 760 },
  { x: 1320, y: 340 },
  { x: 960, y: 260 },
  { x: 580, y: 310 },
  { x: 320, y: 380 },
];

function clampFinite(raw: unknown, min: number, max: number, fallback: number): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function distToRect(x: number, y: number, r: Rect): number {
  const dx = x < r.x ? r.x - x : x > r.x + r.w ? x - (r.x + r.w) : 0;
  const dy = y < r.y ? r.y - y : y > r.y + r.h ? y - (r.y + r.h) : 0;
  return Math.hypot(dx, dy);
}

/** Verifies a Town player is actually near the pier or pond shoreline before accepting a fishing cast. */
export function isNearTownFishingWater(x: number, y: number, maxDistPx = 120): boolean {
  if (distToRect(x, y, PIER) <= maxDistPx) return true;
  for (const r of WATER) {
    if (distToRect(x, y, r) <= maxDistPx) return true;
  }
  return false;
}

/** Strict allowlist for fishing:nibble so clients cannot spoof sessionId or inject arbitrary payloads. */
export function sanitizeRemoteNibblePayload(sessionId: string, rawMsg: unknown) {
  const m = (typeof rawMsg === 'object' && rawMsg !== null ? rawMsg : {}) as Record<string, unknown>;
  const nibbleIndex = Math.round(clampFinite(m.nibbleIndex, 0, 20, 0));
  return {
    sessionId,
    nibbleIndex,
  };
}

/**
 * Sanitizes client fishing:cast broadcast payloads so every nearby player sees
 * accurate shadow, archetype, and Power Cast landing coordinates while strictly
 * clamping dimensions, rejecting NaN, and preventing screen-covering visual griefing.
 */
export function sanitizeRemoteCastPayload(
  isOcean: boolean,
  player: { userId: string; name: string; x: number; y: number },
  sessionId: string,
  rawMsg: unknown,
  boatId?: string | null,
) {
  const m = (typeof rawMsg === 'object' && rawMsg !== null ? rawMsg : {}) as Record<string, unknown>;
  const equippedRodId =
    typeof m.equippedRodId === 'string' && Object.hasOwn(FISHING_RODS, m.equippedRodId)
      ? m.equippedRodId
      : 'rod_twig';
  const rod = FISHING_RODS[equippedRodId] ?? FISHING_RODS['rod_twig']!;

  const powerRatio =
    typeof m.castPowerRatio === 'number' && Number.isFinite(m.castPowerRatio)
      ? Math.max(0, Math.min(1, m.castPowerRatio))
      : undefined;

  const castTarget = computePowerCastTarget({
    isOcean,
    selfX: player.x,
    selfY: player.y,
    powerRatio,
    maxRangePx: rod.castRangePx,
    boatId: isOcean ? boatId : null,
  });

  const rawTier = Number(m.shadowTier);
  const shadowTier = (
    Number.isInteger(rawTier) && rawTier >= 1 && rawTier <= 8 ? rawTier : 1
  ) as FishShadowTier;

  // Tightly bound client-supplied customShadow (prevents 5000px full-screen visual griefing)
  // and strip Mythic-Boss-only divine/eternal/crown overlays from arbitrary client casts.
  let customShadow: ShadowTierOverride | null = null;
  if (m.customShadow && typeof m.customShadow === 'object' && !Array.isArray(m.customShadow)) {
    const cs = m.customShadow as Record<string, unknown>;
    customShadow = {
      ...(typeof cs.lengthPx === 'number' && Number.isFinite(cs.lengthPx)
        ? { lengthPx: Math.max(10, Math.min(420, Math.round(cs.lengthPx))) }
        : {}),
      ...(typeof cs.widthPx === 'number' && Number.isFinite(cs.widthPx)
        ? { widthPx: Math.max(5, Math.min(160, Math.round(cs.widthPx))) }
        : {}),
      ...(typeof cs.swimSpeed === 'number' && Number.isFinite(cs.swimSpeed)
        ? { swimSpeed: Math.max(0.1, Math.min(3, cs.swimSpeed)) }
        : {}),
      ...(typeof cs.wiggleSpeed === 'number' && Number.isFinite(cs.wiggleSpeed)
        ? { wiggleSpeed: Math.max(0.1, Math.min(3, cs.wiggleSpeed)) }
        : {}),
      ...(typeof cs.hasGlow === 'boolean' ? { hasGlow: cs.hasGlow } : {}),
    };
  }

  const nibbleOffsetsMs = Array.isArray(m.nibbleOffsetsMs)
    ? m.nibbleOffsetsMs
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 120000)
        .slice(0, 20)
    : [];
  const fakeoutIndices = Array.isArray(m.fakeoutIndices)
    ? m.fakeoutIndices
        .filter((v): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 20)
        .slice(0, 10)
    : [];

  return {
    sessionId,
    userId: player.userId,
    name: player.name,
    selfX: player.x,
    selfY: player.y,
    waterX: castTarget.waterX,
    waterY: castTarget.waterY,
    facingDir: castTarget.facingDir,
    castPowerRatio: powerRatio ?? 0,
    shadowTier,
    customShadow,
    archetype:
      m.archetype === 'timid' ||
      m.archetype === 'steady' ||
      m.archetype === 'aggressive' ||
      m.archetype === 'cunning'
        ? m.archetype
        : 'steady',
    fakeoutIndices,
    equippedRodId,
    nibbleCount: Math.round(clampFinite(m.nibbleCount, 0, 20, nibbleOffsetsMs.length)),
    nibbleOffsetsMs,
    biteInMs: Math.round(clampFinite(m.biteInMs, 500, 130000, 15000)),
    shadowDelayMs: Math.round(clampFinite(m.shadowDelayMs, 300, 60000, 8000)),
  };
}

export class MythicBossRoomController {
  private room: BaseRoom;
  private roomKind: 'town' | 'ocean';
  private bobbers = new Map<string, ActiveBobberEntry>();
  private ignoredUsers = new Map<string, number>();
  private waypointIdx = 0;
  private biteOfferExpiresAt = 0;
  private lastSyncAt = 0;
  private hookedUserId: string | null = null;
  private hookedUntil = 0;

  constructor(room: BaseRoom, roomKind: 'town' | 'ocean') {
    this.room = room;
    this.roomKind = roomKind;
  }

  hasBobber(sessionId: string): boolean {
    return this.bobbers.has(sessionId);
  }

  registerBobber(entry: ActiveBobberEntry) {
    this.bobbers.set(entry.sessionId, entry);
  }

  removeBobber(sessionId: string) {
    const existing = this.bobbers.get(sessionId);
    this.bobbers.delete(sessionId);
    const boss = this.room.state.mythicBoss;
    if (boss && boss.targetSessionId === sessionId) {
      if (existing) this.ignoredUsers.set(existing.userId, Date.now() + 5000);
      boss.targetSessionId = '';
      if (boss.mode !== 'hooked') {
        boss.mode = 'roaming';
      }
    }
  }

  async syncFromRedis(pubsubMsg?: Record<string, unknown>) {
    if (pubsubMsg) {
      const t = pubsubMsg.type;
      if (t === 'summoned') {
        const ev = pubsubMsg.event as RedisMythicEvent | undefined;
        if (ev) {
          const mapLabel = ev.roomKind === 'ocean' ? 'Sông Đồng Nai / Biển Sâu' : 'Hồ Cầu Tàu Biên Hòa';
          this.room.broadcast('mythic_fish:announcement', {
            kind: 'summoned',
            title: ev.title,
            text: `🌊 CÁ THẦN XUẤT THẾ! "${ev.speciesName}" vừa xuất hiện tại ${mapLabel}! Nhanh chân vác cần đón đầu đường bơi!`,
            roomKind: ev.roomKind,
            speciesId: ev.speciesId,
          });
        }
      } else if (t === 'escaped') {
        const uName = String(pubsubMsg.userName ?? 'Cần thủ');
        const spName = String(pubsubMsg.speciesName ?? 'Cá Thần');
        const userId = String(pubsubMsg.userId ?? '');
        if (userId) this.ignoredUsers.set(userId, Date.now() + 5000);
        if (this.room.state.kind === this.roomKind && this.room.state.mythicBoss) {
          const weakenNote = pubsubMsg.weakenOnSnap
            ? ` (Cá Thần đã thấm mệt bậc ${pubsubMsg.exhaustionStacks}!)`
            : '';
          this.room.broadcast('mythic_fish:announcement', {
            kind: 'escaped',
            text: `💥 Dây câu của ${uName} đã NỔ ĐỨT! ${spName} vùng thoát và đang săn phao kế bên!${weakenNote}`,
          });
        }
      } else if (t === 'caught') {
        this.room.broadcast('mythic_fish:announcement', {
          kind: 'caught',
          winnerName: pubsubMsg.winnerName,
          speciesId: pubsubMsg.speciesId,
          speciesName: pubsubMsg.speciesName,
          sizeCm: pubsubMsg.sizeCm,
          coin: pubsubMsg.coin,
          text: `👑 KỲ TÍCH TOÀN SERVER! ${pubsubMsg.winnerName} đã khuất phục thành công Cá Thần "${pubsubMsg.speciesName}" (${pubsubMsg.sizeCm} cm)!`,
        });
      }
    }

    let raw: string | null = null;
    try {
      const redis = getDeps()?.redis;
      if (!redis || typeof redis.get !== 'function') return;
      raw = await redis.get('mythic_fish:active');
    } catch {
      return;
    }

    if (!raw) {
      if (this.room.state.mythicBoss) {
        this.room.state.mythicBoss = undefined;
      }
      this.hookedUserId = null;
      this.hookedUntil = 0;
      return;
    }

    let ev: RedisMythicEvent;
    try {
      ev = JSON.parse(raw) as RedisMythicEvent;
    } catch {
      return;
    }

    if (ev.roomKind !== this.roomKind || Date.now() >= ev.endsAt) {
      if (this.room.state.mythicBoss) {
        this.room.state.mythicBoss = undefined;
      }
      return;
    }

    const waypoints = this.roomKind === 'ocean' ? OCEAN_RIVER_WAYPOINTS : TOWN_POND_WAYPOINTS;
    let boss = this.room.state.mythicBoss;
    const isNew = !boss || boss.eventId !== ev.eventId;
    if (!boss || isNew) {
      boss = new MythicBossState();
      const startWp = waypoints[0]!;
      boss.x = startWp.x;
      boss.y = startWp.y;
      boss.angle = 0;
      this.waypointIdx = 1;
      boss.mode = 'roaming';
      this.room.state.mythicBoss = boss;
    }

    const baseCfg = SHADOW_TIER_CONFIG[ev.shadowTier] ?? SHADOW_TIER_CONFIG[6];
    boss.eventId = ev.eventId;
    boss.speciesId = ev.speciesId;
    boss.speciesName = ev.speciesName;
    boss.rarity = ev.rarity;
    boss.title = ev.title;
    boss.shadowTier = ev.shadowTier;
    boss.lengthPx = ev.customShadow?.lengthPx ?? baseCfg.lengthPx;
    boss.widthPx = ev.customShadow?.widthPx ?? baseCfg.widthPx;
    boss.swimSpeed = ev.customShadow?.swimSpeed ?? baseCfg.swimSpeed;
    boss.wiggleSpeed = ev.customShadow?.wiggleSpeed ?? baseCfg.wiggleSpeed;
    boss.hasCrown = ev.customShadow?.hasCrown ?? baseCfg.hasCrown ?? true;
    boss.hasGlow = ev.customShadow?.hasGlow ?? baseCfg.hasGlow ?? true;
    boss.hasDivineHalo = ev.customShadow?.hasDivineHalo ?? baseCfg.hasDivineHalo ?? false;
    boss.hasEternalRings = ev.customShadow?.hasEternalRings ?? baseCfg.hasEternalRings ?? false;
    boss.snapCount = ev.snapCount ?? 0;
    boss.exhaustionStacks = ev.exhaustionStacks ?? 0;
    boss.weakenOnSnap = ev.weakenOnSnap ?? true;
    boss.endsAt = ev.endsAt;

    this.hookedUserId = ev.hookedByUserId;
    this.hookedUntil = ev.hookedUntil ?? 0;

    if (ev.hookedByUserId && ev.hookedUntil > Date.now()) {
      boss.mode = 'hooked';
      boss.hookedByName = ev.hookedByName ?? '';
      // Match sessionId of hooked player if present
      for (const [sid, b] of this.bobbers.entries()) {
        if (b.userId === ev.hookedByUserId) {
          boss.targetSessionId = sid;
          break;
        }
      }
    } else if (boss.mode === 'hooked') {
      boss.mode = 'roaming';
      boss.hookedByName = '';
      boss.targetSessionId = '';
    }
  }

  tick(dtMs: number) {
    const now = Date.now();
    // Pub/Sub ('mythic_fish' channel) pushes immediately; 30s safety-net poll handles reconnect/expiry recovery.
    if (now - this.lastSyncAt > 30_000) {
      this.lastSyncAt = now;
      // Prune expired ignoredUsers entries so the map stays bounded over long uptimes.
      for (const [uid, exp] of this.ignoredUsers) {
        if (exp <= now) this.ignoredUsers.delete(uid);
      }
      void this.syncFromRedis();
    }

    const boss = this.room.state.mythicBoss;
    if (!boss) return;
    if (now >= boss.endsAt) {
      this.room.state.mythicBoss = undefined;
      return;
    }

    const dtSec = Math.min(0.1, dtMs / 1000);
    const waypoints = this.roomKind === 'ocean' ? OCEAN_RIVER_WAYPOINTS : TOWN_POND_WAYPOINTS;
    const basePxPerSec = this.roomKind === 'ocean' ? 92 : 58;

    // 1. HOOKED STATE: thrashing violently around the hooked player's bobber
    if (this.hookedUserId && now < this.hookedUntil) {
      boss.mode = 'hooked';
      const targetBobber = boss.targetSessionId ? this.bobbers.get(boss.targetSessionId) : undefined;
      if (targetBobber) {
        const thrashAngle = now * 0.014;
        const tx = targetBobber.waterX + Math.cos(thrashAngle) * 14;
        const ty = targetBobber.waterY + Math.sin(thrashAngle * 1.3) * 10;
        boss.x += (tx - boss.x) * Math.min(1, dtSec * 8);
        boss.y += (ty - boss.y) * Math.min(1, dtSec * 8);
        boss.angle = Math.atan2(targetBobber.waterY - boss.y, targetBobber.waterX - boss.x);
      }
      return;
    } else if (boss.mode === 'hooked') {
      boss.mode = 'roaming';
      boss.hookedByName = '';
      boss.targetSessionId = '';
    }

    // 2. BITE OFFER WAITING STATE: waiting up to 2.2s for player to press Space on (!)
    if (boss.mode === 'biting' && boss.targetSessionId) {
      const b = this.bobbers.get(boss.targetSessionId);
      if (!b || now >= this.biteOfferExpiresAt) {
        if (b) {
          this.ignoredUsers.set(b.userId, now + 5000);
        }
        boss.mode = 'roaming';
        boss.targetSessionId = '';
      } else {
        boss.x += (b.waterX - boss.x) * Math.min(1, dtSec * 6);
        boss.y += (b.waterY - boss.y) * Math.min(1, dtSec * 6);
        return;
      }
    }

    // 3. SCAN NEARBY ACTIVE BOBBERS IN FRONT OF BOSS SNOUT
    const detectRadius = this.roomKind === 'ocean' ? 235 : 175;
    const snoutX = boss.x + Math.cos(boss.angle) * (boss.lengthPx * 0.28);
    const snoutY = boss.y + Math.sin(boss.angle) * (boss.lengthPx * 0.28);

    let closestBobber: ActiveBobberEntry | null = null;
    let closestDist = detectRadius;
    for (const b of this.bobbers.values()) {
      const ignoreUntil = this.ignoredUsers.get(b.userId) ?? 0;
      if (ignoreUntil > now) continue;
      const d = Math.hypot(b.waterX - snoutX, b.waterY - snoutY);
      if (d < closestDist) {
        closestDist = d;
        closestBobber = b;
      }
    }

    if (closestBobber) {
      boss.mode = 'stalking';
      boss.targetSessionId = closestBobber.sessionId;
      const dx = closestBobber.waterX - boss.x;
      const dy = closestBobber.waterY - boss.y;
      const dist = Math.hypot(dx, dy) || 1;
      const desiredAngle = Math.atan2(dy, dx);
      boss.angle = lerpAngle(boss.angle, desiredAngle, Math.min(1, dtSec * 5.5));

      const lungeSpeed = basePxPerSec * 1.45;
      boss.x += (dx / dist) * lungeSpeed * dtSec;
      boss.y += (dy / dist) * lungeSpeed * dtSec;

      if (dist <= 28) {
        boss.mode = 'biting';
        this.biteOfferExpiresAt = now + 2300;
        const targetClient: Client | undefined = this.room.clients.find(
          (c) => c.sessionId === closestBobber!.sessionId,
        );
        targetClient?.send('fishing:mythic_bite', {
          eventId: boss.eventId,
          speciesId: boss.speciesId,
          speciesName: boss.speciesName,
          windowMs: 2200,
        });
        this.room.broadcast('fishing:mythic_strike', {
          sessionId: closestBobber.sessionId,
          waterX: closestBobber.waterX,
          waterY: closestBobber.waterY,
        });
      }
      return;
    }

    // 4. ROAMING WATER PATROL
    boss.mode = 'roaming';
    boss.targetSessionId = '';
    const wp = waypoints[this.waypointIdx % waypoints.length]!;
    const dx = wp.x - boss.x;
    const dy = wp.y - boss.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 28) {
      this.waypointIdx = (this.waypointIdx + 1) % waypoints.length;
    } else {
      const targetAngle = Math.atan2(dy, dx);
      boss.angle = lerpAngle(boss.angle, targetAngle, Math.min(1, dtSec * 3.2));
      const speed = basePxPerSec * Math.max(0.65, Math.min(1.4, boss.swimSpeed * 1.4));
      boss.x += Math.cos(boss.angle) * speed * dtSec;
      boss.y += Math.sin(boss.angle) * speed * dtSec;
    }
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}
