import type {
  Appearance,
  ArtsChoice,
  CaveAccount,
  CaveBanking,
  CaveDrop,
  CaveTransactionAction,
  HorrorCompleteSummary,
  HorrorEndingKind,
  TrafficViolation,
} from '@cozy/game-data';

export interface SessionInfo {
  userId: string;
  role: string;
  displayName: string;
  statusText: string;
  fame: number;
  appearance: Appearance;
  muted: string[];
}

export interface SecurityEventPayload {
  source: 'realtime';
  category:
    | 'ws_flood'
    | 'rate_limit'
    | 'chat_spam'
    | 'anti_cheat'
    | 'origin_denied'
    | 'malformed_packet'
    | 'auth_denied';
  severity: 'low' | 'medium' | 'high' | 'critical';
  action: string;
  ip?: string;
  userId?: string;
  room?: string;
  bucket?: string;
  detail?: Record<string, unknown>;
}

export class ApiClient {
  cave(body: {
    userId: string;
    action: CaveTransactionAction;
    requestId: string;
    item?: string;
    quantity?: number;
    floor?: number;
    bonusPotion?: boolean;
    bank?: CaveBanking;
    lore?: { gems: string[]; foes: string[]; reactions: string[]; cleared?: number; depth?: number };
    arts?: Partial<ArtsChoice>;
    weekly?: { week: string; ms: number; weapon: string };
  }) {
    return this.post<
      CaveAccount & { honours?: { title: string; item?: string; fame: number }[]; drops?: CaveDrop[] }
    >('/internal/cave', body);
  }
  /** The party somebody belongs to; nobody when they go alone. */
  party(userId: string) {
    return this.post<{ members: { id: string; name: string }[] }>('/internal/party', { userId });
  }
  constructor(
    private readonly baseUrl: string,
    private readonly secret: string,
  ) {}

  private async post<T>(path: string, body: unknown, timeoutMs = 5000): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-internal-secret': this.secret },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as {
        error?: { code?: string; message?: string };
      };
      throw Object.assign(new Error(err.error?.message ?? `api ${path} ${res.status}`), {
        status: res.status,
        ...(err.error?.code ? { code: err.error.code } : {}),
      });
    }
    return (await res.json()) as T;
  }

  trafficFine(userId: string, ticketId: string, violation: TrafficViolation) {
    return this.post<{ charged: number; coin: number }>('/internal/traffic-fine', {
      userId,
      ticketId,
      violation,
    });
  }

  session(token: string) {
    return this.post<SessionInfo>('/internal/session', { token });
  }

  bidaResult(result: {
    id: string;
    hostId: string;
    guestId: string;
    winnerId: string;
    mode: '8ball' | 'carom';
  }) {
    return this.post('/internal/bida/result', result);
  }

  apartment(ownerId: string, viewerId: string | null) {
    return this.post<{
      allowed: boolean;
      ownerName: string;
      objects: { itemId: string; x: number; y: number; rotation: number; size: { w: number; h: number } }[];
    }>('/internal/apartment', { ownerId, viewerId });
  }

  farmAccess(ownerId: string, visitorId: string, farmToken?: string) {
    return this.post<{
      allowed: boolean;
      isOwner: boolean;
      ownerName?: string;
      farmLevel?: number;
      tractorTier?: number;
      tractorFuel?: number;
    }>('/internal/farm-access', {
      ownerId,
      visitorId,
      farmToken,
    });
  }

  tickFarmHelpers(ownerId: string) {
    return this.post<{ ok: boolean; ran: boolean; actionsCount: number }>(
      '/internal/farm-helpers-tick',
      { ownerId },
      4000,
    );
  }

  reportSecurityEvent(event: SecurityEventPayload) {
    return this.post<{ ok: boolean }>('/internal/security/events', event, 3000);
  }

  horrorStart(userId: string, opts?: { lobbyCode?: string | null; partySize?: number }) {
    return this.post<{ runId: string; seed: number; startedAt: string }>('/internal/horror/start', {
      userId,
      ...(opts?.lobbyCode !== undefined ? { lobbyCode: opts.lobbyCode } : {}),
      ...(opts?.partySize !== undefined ? { partySize: opts.partySize } : {}),
    });
  }

  horrorComplete(body: {
    runId: string;
    userId: string;
    clearMs: number;
    caughtCount: number;
    partySize?: number;
    ending?: HorrorEndingKind;
  }) {
    return this.post<HorrorCompleteSummary>('/internal/horror/complete', body);
  }

  horrorAbandon(body: { runId: string; userId: string; reason?: string }) {
    return this.post<{ ok: boolean }>('/internal/horror/abandon', body);
  }
}
