import type { AuthContext, Client } from '@colyseus/core';
import { APARTMENT_COLS, APARTMENT_ROWS, t, type Rect } from '@cozy/game-data';
import { BaseRoom, getDeps, type AuthenticatedSession, type WorldSpec } from './base.js';
import { WS_CLOSE } from '../security/config.js';
import { isSafeId } from '../security/guard.js';

export const APT_TILE = 32;

export interface Furniture {
  itemId: string;
  x: number;
  y: number;
  rotation: number;
  size: { w: number; h: number };
}

export interface ApartmentSession extends AuthenticatedSession {
  apartmentInit?: {
    allowed: boolean;
    ownerName: string;
    objects: Furniture[];
  };
}

/** One room instance per apartment owner. Movement collides with the saved furniture layout. */
export class ApartmentRoom extends BaseRoom {
  override maxClients = 25;
  private ownerId = '';
  private blockers: Rect[] = [];

  protected world(): WorldSpec {
    return {
      width: APARTMENT_COLS * APT_TILE,
      height: APARTMENT_ROWS * APT_TILE,
      blockers: this.blockers,
      spawn: { x: (APARTMENT_COLS * APT_TILE) / 2, y: (APARTMENT_ROWS - 0.6) * APT_TILE },
    };
  }

  protected presenceKey() {
    return `apartment:${this.ownerId}`;
  }

  protected static override async authorizeJoin(
    session: AuthenticatedSession,
    options: Record<string, unknown>,
    _context?: AuthContext,
  ): Promise<ApartmentSession> {
    const ownerId = options?.ownerId;
    if (!isSafeId(ownerId)) {
      throw new Error('Mã căn hộ không hợp lệ.');
    }
    const apt = await getDeps().api.apartment(ownerId, session.userId);
    if (!apt.allowed) throw new Error('This apartment is private.');
    return { ...session, apartmentInit: apt };
  }

  override async onCreate(options: { ownerId?: string }) {
    if (!isSafeId(options?.ownerId)) {
      throw new Error('Mã căn hộ không hợp lệ.');
    }
    this.ownerId = options.ownerId;
    this.setup();
    this.state.kind = 'apartment';
    try {
      await this.reloadLayout();
    } catch {
      // Fallback to back wall only if API temporarily unavailable; never leak un-disposed room timers.
      this.applyLayout([]);
    }
  }

  override async onAuth(
    client: Client,
    options: { token?: string; ownerId?: string },
    context?: AuthContext,
  ) {
    const session = (await super.onAuth(client, options, context)) as AuthenticatedSession;
    return ApartmentRoom.authorizeJoin(
      session,
      { ...options, ownerId: options?.ownerId ?? this.ownerId },
      context,
    );
  }

  override onJoin(client: Client, options: unknown, session: ApartmentSession) {
    if (this.blockers.length <= 1 && session.apartmentInit) {
      this.state.label = `${session.apartmentInit.ownerName}'s apartment`;
      this.applyLayout(session.apartmentInit.objects);
    }
    super.onJoin(client, options, session);
  }

  async reloadLayout() {
    const apt = await getDeps().api.apartment(this.ownerId, null);
    this.state.label = `${apt.ownerName}'s apartment`;
    this.applyLayout(apt.objects);

    // If owner unpublished the apartment, evict any connected non-owner visitors immediately.
    const guestSessions = [...this.data.entries()].filter(([, d]) => d.session.userId !== this.ownerId);
    if (guestSessions.length > 0) {
      const sampleGuestId = guestSessions[0]![1].session.userId;
      const check = await getDeps()
        .api.apartment(this.ownerId, sampleGuestId)
        .catch(() => null);
      if (check && !check.allowed) {
        for (const [sid] of guestSessions) {
          const guestClient = this.clients.find((c) => c.sessionId === sid);
          guestClient?.send('notice', {
            kind: 'warning',
            text: 'Chủ căn hộ đã chuyển căn hộ sang chế độ riêng tư.',
          });
          this.kickClient(guestClient, WS_CLOSE.BLOCKED, 'Apartment is now private');
        }
      }
    }
  }

  applyLayout(objects: Furniture[]) {
    // Back wall occupies the top row.
    const walls = [t(0, 0, APARTMENT_COLS, 1)];
    const furniture = objects
      .filter((o) => !o.itemId.includes('rug'))
      .map((o) => {
        const rotated = o.rotation === 90 || o.rotation === 270;
        const w = rotated ? o.size.h : o.size.w;
        const h = rotated ? o.size.w : o.size.h;
        return { x: o.x * APT_TILE + 3, y: o.y * APT_TILE + 6, w: w * APT_TILE - 6, h: h * APT_TILE - 8 };
      });
    this.blockers = [...walls, ...furniture];
    this.broadcast('layout', { updatedAt: Date.now() });
  }

  get owner() {
    return this.ownerId;
  }
}
