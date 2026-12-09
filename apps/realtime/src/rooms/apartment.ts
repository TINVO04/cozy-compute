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

export type ApartmentPartyMode = 'none' | 'chill' | 'disco' | 'rooftop';
export type ApartmentPartyAction = 'toast' | 'cheer' | 'confetti';

const PARTY_MODES = new Set<ApartmentPartyMode>(['none', 'chill', 'disco', 'rooftop']);
const PARTY_ACTIONS = new Set<ApartmentPartyAction>(['toast', 'cheer', 'confetti']);

/** One room instance per apartment owner. Movement collides with the saved furniture layout. */
export class ApartmentRoom extends BaseRoom {
  override maxClients = 25;
  private ownerId = '';
  private ownerName = '';
  private blockers: Rect[] = [];
  private partyMode: ApartmentPartyMode = 'none';
  private partyHearts = 0;

  private partyStatePayload() {
    const hostName = this.ownerName || this.state.label.replace(/'s apartment$/i, '').trim() || 'Chủ căn hộ';
    return {
      partyMode: this.partyMode,
      guestCount: this.state.players.size,
      hearts: this.partyHearts,
      hostName,
    };
  }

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

    this.onSecureMessage<{ mode?: unknown }>(
      'apartment:party:set',
      { bucket: 'ws.apt.party.set', capacity: 4, refillPerSec: 1, maxBytes: 128 },
      (client, msg) => {
        const d = this.data.get(client.sessionId);
        if (!d || d.session.userId !== this.ownerId) return;
        const mode = msg?.mode;
        if (typeof mode !== 'string' || !PARTY_MODES.has(mode as ApartmentPartyMode)) return;
        this.partyMode = mode as ApartmentPartyMode;
        this.broadcast('apartment:party:state', this.partyStatePayload());
      },
    );

    this.onSecureMessage<{ action?: unknown }>(
      'apartment:party:action',
      { bucket: 'ws.apt.party.action', capacity: 4, refillPerSec: 0.8, maxBytes: 128 },
      (client, msg) => {
        const p = this.state.players.get(client.sessionId);
        if (!p?.connected) return;
        const action = msg?.action;
        if (typeof action !== 'string' || !PARTY_ACTIONS.has(action as ApartmentPartyAction)) return;
        if (action === 'cheer') this.partyHearts += 1;
        this.broadcast('apartment:party:action', {
          userId: p.userId,
          name: p.name,
          action,
          hearts: this.partyHearts,
        });
      },
    );

    try {
      await this.reloadLayout();
    } catch {
      // Fallback to back wall only if API temporarily unavailable; never leak un-disposed room timers.
      this.applyLayout([]);
    }
  }

  override onJoin(client: Client, options: unknown, session: ApartmentSession) {
    if (session.apartmentInit?.ownerName) {
      this.ownerName = session.apartmentInit.ownerName;
    }
    if (this.blockers.length <= 1 && session.apartmentInit) {
      this.state.label = `${session.apartmentInit.ownerName}'s apartment`;
      this.applyLayout(session.apartmentInit.objects);
    }
    super.onJoin(client, options, session);
    const partyState = this.partyStatePayload();
    client.send('apartment:party:state', partyState);
    this.broadcast('apartment:party:state', partyState, { except: client });
  }

  override async onLeave(client: Client, consented: boolean) {
    await super.onLeave(client, consented);
    this.broadcast('apartment:party:state', this.partyStatePayload());
  }

  async reloadLayout() {
    const apt = await getDeps().api.apartment(this.ownerId, null);
    this.ownerName = apt.ownerName;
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
