import type { AuthContext, Client } from '@colyseus/core';
import { SHOWROOM, SHOWROOM_BLOCKERS } from '@cozy/game-data';
import { BaseRoom, getDeps, type AuthenticatedSession } from './base.js';
import { consumeEntryTicket } from '../security/redis-security.js';

export class ShowroomRoom extends BaseRoom {
  override maxClients = 60;
  protected world() {
    return { ...SHOWROOM, blockers: SHOWROOM_BLOCKERS };
  }
  protected presenceKey() {
    return 'showroom';
  }
  override onCreate() {
    this.setup();
    this.state.kind = 'showroom';
    this.state.label = 'Phòng trưng bày · Gara Bạc Hà';
  }
  protected static override async authorizeJoin(
    session: AuthenticatedSession,
    _options: Record<string, unknown>,
    _context?: AuthContext,
  ): Promise<AuthenticatedSession> {
    if (!(await consumeEntryTicket(getDeps()?.redis, 'showroom:entry:' + session.userId))) {
      throw new Error('Hãy đến cửa Gara Bạc Hà và nhấn E để vào.');
    }
    return session;
  }
  override async onAuth(client: Client, options: { token?: string }, context?: AuthContext) {
    const session = await super.onAuth(client, options, context);
    return ShowroomRoom.authorizeJoin(session, (options ?? {}) as Record<string, unknown>, context);
  }
}
