import type { Client } from '@colyseus/core';
import {
  BOATS,
  OCEAN_BLOCKERS,
  OCEAN_HEIGHT,
  OCEAN_SPAWN,
  OCEAN_WIDTH,
  normalizeBoatId,
  type Appearance,
  isAnglerPose,
} from '@cozy/game-data';
import type { SessionInfo } from '../api.js';
import type { PlayerState } from '../schema.js';
import { BaseRoom, type WorldSpec } from './base.js';
import {
  MythicBossRoomController,
  sanitizeRemoteCastPayload,
  sanitizeRemoteNibblePayload,
} from '../mythic-boss.js';

export class OceanRoom extends BaseRoom {
  public mythicBoss = new MythicBossRoomController(this, 'ocean');
  private lastServerTimeBroadcast = 0;

  protected override tick(dtMs: number) {
    const now = Date.now();
    // Broadcast serverTime at 1Hz (OceanScene smoothly interpolates up to 1000ms for bridge traffic).
    if (now - this.lastServerTimeBroadcast >= 1000) {
      this.lastServerTimeBroadcast = now;
      this.state.serverTime = now;
    }
    super.tick(dtMs);
    this.mythicBoss.tick(dtMs);
  }
  override maxClients = 150;

  protected world(): WorldSpec {
    return {
      width: OCEAN_WIDTH,
      height: OCEAN_HEIGHT,
      blockers: OCEAN_BLOCKERS,
      spawn: OCEAN_SPAWN,
    };
  }

  protected presenceKey() {
    return 'ocean';
  }

  protected override playerSpeedFor(d: { session: SessionInfo }, _p: PlayerState): number {
    const appearance =
      typeof d.session.appearance === 'object' ? (d.session.appearance as Appearance) : undefined;
    const boatId = appearance?.boat ? normalizeBoatId(appearance.boat) : null;
    if (boatId && BOATS[boatId]) {
      return BOATS[boatId].speed;
    }
    // Fallback to Tier 1 coracle speed
    return BOATS.boat_coracle?.speed ?? 130;
  }

  override onCreate() {
    this.setup();
    this.state.kind = 'ocean';
    this.state.label = 'Hải Trình Biển Sâu';
    void this.mythicBoss.syncFromRedis();

    this.onSecureMessage(
      'fishing:cast',
      { bucket: 'ws.fishing.cast', capacity: 2, refillPerSec: 1, maxBytes: 1536, rejectNonFinite: false },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        if (!p?.connected) return;
        let boatId: string | null = null;
        try {
          const parsed = p.appearance ? (JSON.parse(p.appearance) as { boat?: string | null }) : null;
          boatId = parsed?.boat ? normalizeBoatId(parsed.boat) : null;
        } catch {
          boatId = null;
        }
        const sanitized = sanitizeRemoteCastPayload(true, p, client.sessionId, msg, boatId);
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
        if (!p?.connected || !isAnglerPose(msg.pose)) return;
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
  }

  override async onLeave(client: Client, consented: boolean) {
    this.mythicBoss.removeBobber(client.sessionId);
    this.broadcast('fishing:remote_stop', { sessionId: client.sessionId });
    await super.onLeave(client, consented);
  }

  protected override spawnFor(_session: SessionInfo) {
    return {
      x: OCEAN_SPAWN.x + Math.round((Math.random() - 0.5) * 64),
      y: OCEAN_SPAWN.y + Math.round((Math.random() - 0.5) * 32),
    };
  }
}
