import {
  FARM_BLOCKERS,
  FARM_HEIGHT,
  FARM_PLOT_TOTAL,
  FARM_SPAWN,
  FARM_VALLEY_REQUIRED_LEVEL,
  FARM_VALLEY_RETURN_SPAWN,
  FARM_WIDTH,
  type FarmMapKind,
} from '@cozy/game-data';
import { getDeps, type WorldSpec } from './base.js';
import { BaseFarmRoom, type FarmSession } from './farm-base.js';
import { reportRealtimeSecurityEvent } from '../security/redis-security.js';

export type { FarmSession } from './farm-base.js';

/** One room instance per farm owner (farm:${ownerId}). */
export class FarmRoom extends BaseFarmRoom {
  protected static override expectedMapKind: FarmMapKind = 'farm';
  protected readonly farmMapKind: FarmMapKind = 'farm';
  protected readonly plotIndexMin = 0;
  protected readonly plotIndexMax = FARM_PLOT_TOTAL - 1;

  protected world(): WorldSpec {
    return {
      width: FARM_WIDTH,
      height: FARM_HEIGHT,
      blockers: FARM_BLOCKERS,
      spawn: FARM_SPAWN,
    };
  }

  protected defaultLabel() {
    return 'Trang Trại Cá Nhân';
  }

  protected ownerLabel(ownerName: string) {
    return `Trang Trại ${ownerName}`;
  }

  override onCreate(options: { ownerId?: string }) {
    super.onCreate(options);
    this.onSecureMessage(
      'farm:portal_valley',
      { bucket: 'ws.farm.portal', capacity: 3, refillPerSec: 1, maxBytes: 256 },
      async (client) => {
        if (this.ownerFarmLevel !== null && this.ownerFarmLevel < FARM_VALLEY_REQUIRED_LEVEL) {
          // Refresh once in case owner just leveled up to Lv.3 during this session
          try {
            const p = this.state.players.get(client.sessionId);
            const api = getDeps()?.api;
            if (p && api && typeof api.farmAccess === 'function') {
              const fresh = await api.farmAccess(this.ownerId, p.userId);
              if (typeof fresh.farmLevel === 'number') {
                this.ownerFarmLevel = fresh.farmLevel;
              }
            }
          } catch {
            // keep cached level
          }
          if (this.ownerFarmLevel < FARM_VALLEY_REQUIRED_LEVEL) {
            client.send('notice', {
              kind: 'warning',
              text: `Cần Nông Trại cấp ${FARM_VALLEY_REQUIRED_LEVEL} để mở Cổng Đồi sang Thung Lũng Hoa & Chợ Nổi!`,
            });
            return;
          }
        }
        await this.issuePortalTicket(client, 'farm_valley', 'farm:travel_valley');
      },
    );
  }

  protected override spawnFor(session: FarmSession, options?: unknown): { x: number; y: number } {
    const rawFrom = (options as { from?: unknown } | undefined)?.from;
    const ticket = session._portalTicket;
    if (ticket && ticket.from === 'farm_valley' && ticket.to === 'farm' && ticket.ownerId === this.ownerId) {
      return { ...FARM_VALLEY_RETURN_SPAWN };
    }
    if (rawFrom === 'farm_valley') {
      // Anti-teleport: client claimed return from Flower Valley without a verified server ticket.
      reportRealtimeSecurityEvent(getDeps(), {
        category: 'anti_cheat',
        severity: 'medium',
        action: 'reject_teleport_spawn',
        ip: session._clientIp,
        userId: session.userId,
        room: 'farm',
        bucket: 'ws.move',
        detail: { claimedFrom: rawFrom, ownerId: this.ownerId },
      });
    }
    return { ...FARM_SPAWN };
  }
}
