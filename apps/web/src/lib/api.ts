export type { Appearance, ItemType, ClothingSlot } from '@cozy/game-data';
import type { Appearance, ItemType, ClothingSlot } from '@cozy/game-data';
import { formatCooldownVi, parseRetryAfterHeader, setCooldown } from './cooldown';
import { resolveEndpoint } from './endpoints';
import { localStore, STORAGE_KEYS } from './storage';

function resolveApiBase(): string {
  const env = import.meta.env.VITE_API_URL as string | undefined;
  return resolveEndpoint(env, typeof window === 'undefined' ? undefined : window.location, 'api');
}

const BASE = resolveApiBase();
const DEFAULT_TIMEOUT_MS = 15_000;

export interface RateLimitInfo {
  limit?: number;
  remaining?: number;
  resetAt?: number;
  retryAfterSec?: number;
  bucket?: string;
}

export class ApiError extends Error {
  public readonly retryAfterSec?: number;
  public readonly rateLimit?: RateLimitInfo;

  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
    rateLimit?: RateLimitInfo,
  ) {
    super(message);
    this.name = 'ApiError';
    this.rateLimit = rateLimit;
    this.retryAfterSec = rateLimit?.retryAfterSec;
  }

  get isRateLimited(): boolean {
    return this.status === 429 || this.code === 'rate_limited' || this.code === 'account_locked';
  }

  get isBlocked(): boolean {
    return this.status === 403 && (this.code === 'ip_blocked' || this.code === 'account_blocked');
  }
}

export const session = {
  get: () => localStore.get(STORAGE_KEYS.SESSION),
  set: (t: string) => localStore.set(STORAGE_KEYS.SESSION, t),
  clear: () => localStore.remove(STORAGE_KEYS.SESSION),
};

export interface UnauthorizedHint {
  mode?: 'login' | 'register' | 'reverify';
  email?: string;
  message?: string;
}

let onUnauthorized: (hint?: UnauthorizedHint) => void = () => undefined;
export function setUnauthorizedHandler(fn: (hint?: UnauthorizedHint) => void) {
  onUnauthorized = fn;
}
export function triggerUnauthorized(hint?: UnauthorizedHint) {
  onUnauthorized(hint);
}

function parseIntHeader(headers: Headers, name: string): number | undefined {
  const raw = headers.get(name);
  if (!raw) return undefined;
  const n = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(n) ? n : undefined;
}

function extractRetryAfterSec(
  headers: Headers,
  errObj: { retryAfterSec?: unknown; details?: unknown } | undefined,
): number | undefined {
  const fromHeader = parseRetryAfterHeader(headers.get('retry-after'));
  if (fromHeader !== undefined) return fromHeader;
  const bodyDirect = errObj?.retryAfterSec;
  if (typeof bodyDirect === 'number' && Number.isFinite(bodyDirect) && bodyDirect > 0) {
    return Math.ceil(bodyDirect);
  }
  const details = errObj?.details;
  if (details && typeof details === 'object') {
    const nested = (details as Record<string, unknown>).retryAfterSec;
    if (typeof nested === 'number' && Number.isFinite(nested) && nested > 0) {
      return Math.ceil(nested);
    }
  }
  const reset = parseIntHeader(headers, 'x-ratelimit-reset');
  if (reset !== undefined) {
    const nowSec = Math.floor(Date.now() / 1000);
    // Support both Unix epoch seconds and relative reset seconds
    const diff = reset > 1_000_000_000 ? reset - nowSec : reset;
    if (diff > 0 && diff <= 86_400) return diff;
  }
  return undefined;
}

function deriveCooldownBucket(path: string, serverBucket?: string): string {
  if (serverBucket) return `http:${serverBucket}`;
  if (path.startsWith('/auth/send-otp') || path.startsWith('/player/send-verification-otp'))
    return 'http:otp';
  if (path.startsWith('/auth/')) return 'http:auth';
  if (path.startsWith('/api/farm/auth')) return 'http:farm_auth';
  if (path.startsWith('/api/farm/tractor')) return 'http:farm_tractor';
  if (path.startsWith('/api/farm/helpers')) return 'http:farm_helpers';
  if (path.startsWith('/api/farm/market')) return 'http:farm_market';
  if (path.startsWith('/admin/')) return 'http:admin';
  return 'http:global';
}

function defaultHttpErrorMessage(status: number, retryAfterSec?: number): string {
  if (status === 429) {
    return retryAfterSec
      ? `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${formatCooldownVi(retryAfterSec)}.`
      : 'Bạn thao tác quá nhanh. Vui lòng chờ một lát rồi thử lại.';
  }
  if (status === 413) return 'Dữ liệu gửi lên quá lớn, vượt giới hạn cho phép.';
  if (status === 502 || status === 503 || status === 504) {
    return 'Máy chủ đang bận hoặc bảo trì ngắn hạn. Vui lòng thử lại sau ít giây.';
  }
  return `Yêu cầu thất bại (${status}).`;
}

export async function api<T>(
  path: string,
  opts: {
    method?: string;
    body?: unknown;
    idempotencyKey?: string;
    timeoutMs?: number;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  const token = session.get();
  if (token) headers.authorization = `Bearer ${token}`;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (opts.idempotencyKey) headers['idempotency-key'] = opts.idempotencyKey;

  const controller = new AbortController();
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const timeoutId = timeoutMs > 0 ? globalThis.setTimeout(() => controller.abort(), timeoutMs) : undefined;
  const onExternalAbort = () => controller.abort();
  if (opts.signal) {
    if (opts.signal.aborted) controller.abort();
    else opts.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError' && !opts.signal?.aborted) {
      throw new ApiError(
        0,
        'timeout',
        'Kết nối tới máy chủ quá thời gian chờ. Vui lòng thử lại sau ít giây.',
      );
    }
    throw new ApiError(
      0,
      'offline',
      'Không thể kết nối đến máy chủ game. Vui lòng kiểm tra kết nối mạng và thử lại.',
    );
  } finally {
    if (timeoutId !== undefined) globalThis.clearTimeout(timeoutId);
    opts.signal?.removeEventListener('abort', onExternalAbort);
  }

  const text = await res.text();
  let data: unknown;
  let parseFailed = false;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      parseFailed = true;
      data = undefined;
    }
  }

  if (!res.ok) {
    const rawErr =
      data && typeof data === 'object' && 'error' in data
        ? ((data as { error?: unknown }).error as {
            code?: string;
            message?: string;
            retryAfterSec?: unknown;
            details?: unknown;
          })
        : undefined;
    const retryAfterSec = extractRetryAfterSec(res.headers, rawErr);
    const serverBucket =
      rawErr?.details && typeof rawErr.details === 'object'
        ? (rawErr.details as { bucket?: unknown }).bucket
        : undefined;
    const bucketName = typeof serverBucket === 'string' && serverBucket ? serverBucket : undefined;

    const rateLimit: RateLimitInfo | undefined =
      res.status === 429 ||
      retryAfterSec !== undefined ||
      res.headers.has('x-ratelimit-limit') ||
      res.headers.has('x-ratelimit-remaining')
        ? {
            limit: parseIntHeader(res.headers, 'x-ratelimit-limit'),
            remaining: parseIntHeader(res.headers, 'x-ratelimit-remaining'),
            resetAt: parseIntHeader(res.headers, 'x-ratelimit-reset'),
            retryAfterSec,
            bucket: bucketName,
          }
        : undefined;

    const code =
      rawErr?.code ??
      (res.status === 429
        ? 'rate_limited'
        : res.status === 413
          ? 'payload_too_large'
          : res.status >= 500
            ? 'service_unavailable'
            : 'error');

    const message = rawErr?.message?.trim() || defaultHttpErrorMessage(res.status, retryAfterSec);

    if (res.status === 429 || code === 'rate_limited' || code === 'account_locked') {
      const waitSec = retryAfterSec ?? 10;
      const bucket = deriveCooldownBucket(path, bucketName);
      setCooldown(bucket, waitSec, message);
      if (bucket === 'http:global' || (!path.startsWith('/auth/') && !path.startsWith('/admin/'))) {
        setCooldown('http:global', Math.min(waitSec, 30), message);
      }
    }

    const isFarmPinError = path === '/api/farm/auth' && code !== 'unauthorized' && code !== 'session_expired';
    if (res.status === 401 && token && !isFarmPinError) {
      const lastEmail = localStore.get(STORAGE_KEYS.LAST_EMAIL) || '';
      onUnauthorized({ mode: 'login', email: lastEmail });
    } else if (res.status === 403 && token && code === 'account_blocked') {
      const lastEmail = localStore.get(STORAGE_KEYS.LAST_EMAIL) || '';
      onUnauthorized({
        mode: 'login',
        email: lastEmail,
        message: message || 'Tài khoản của bạn đang bị tạm khóa bảo mật.',
      });
    }

    throw new ApiError(res.status, code, message, rawErr?.details, rateLimit);
  }

  if (parseFailed) {
    throw new ApiError(res.status, 'invalid_response', 'Phản hồi từ máy chủ không đúng định dạng JSON.');
  }

  return data as T;
}

export const newIdempotencyKey = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
};

// ---------------------------------------------------------------- types
export interface Balances {
  coin: number;
  fame: number;
  aiCreditCents: number;
}

export interface Me {
  id: string;
  email: string;
  role: 'player' | 'admin';
  emailVerified: boolean;
  displayName: string;
  statusText: string;
  title: string;
  createdAt: string;
  balances: Balances;
  appearance: Appearance;
  onboarding: {
    completed: boolean;
    reward: { coin: number; fame: number };
    steps: { id: string; label: string; done: boolean }[];
  };
}

export interface ShopItem {
  enabled: boolean;
  id: string;
  type: ItemType;
  slot: ClothingSlot | null;
  name: string;
  description: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  rarityLabel: string;
  price: number;
  sprite: string;
  size: { w: number; h: number };
  decor: number;
  owned: number;
  equipped: boolean;
  wished: boolean;
}

export interface ApartmentObject {
  id?: string;
  itemId: string;
  x: number;
  y: number;
  rotation: 0 | 90 | 180 | 270;
  sprite: string;
  size: { w: number; h: number };
  name: string;
}

export interface Apartment {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  themeId: string;
  score: number;
  published: boolean;
  visits: number;
  isOwner: boolean;
  grid: { cols: number; rows: number };
  objects: ApartmentObject[];
}

export interface AiKey {
  id: string;
  label: string;
  status: 'pending' | 'active' | 'suspended' | 'revoked' | 'expired' | 'failed' | 'exhausted';
  keyPreview: string | null;
  models: string[];
  modelIds: string[];
  budgetCents: number;
  spendCents: number;
  remainingCents: number;
  rpm: number;
  tpm: number;
  expiresAt: string;
  createdAt: string;
  revokedAt: string | null;
  suspendedReason: string | null;
  lastSyncedAt: string | null;
}

export interface AiOverview {
  gatewayBaseUrl: string;
  paused: boolean;
  balances: { coin: number; aiCreditCents: number };
  rate: { coinPerUsd: number; minMintCents: number; maxMintCents: number };
  eligibility: { eligible: boolean; checks: { id: string; label: string; met: boolean; detail: string }[] };
  monthly: { capCents: number; usedCents: number; remainingCents: number; resetsAt: string };
  pool: { remainingCents: number; totalCents: number; resetsAt: string };
  keyPolicy: { maxActiveKeys: number; activeKeys: number; ttlDays: number; minBudgetCents: number };
  models: {
    id: string;
    name: string;
    displayName: string;
    description: string;
    creditMultiplier: number;
    rpm: number;
    tpm: number;
    contextLimit: number | null;
  }[];
  keys: AiKey[];
}

export interface NewKeyResult {
  keyId: string;
  baseUrl: string;
  apiKey: string;
  models: string[];
  budgetUsd: number;
  expiresAt: string;
  keyPreview: string;
}

export interface EventHub {
  rules: string[];
  rewards:
    | {
        coinPerPoint: number;
        placementCoin: number[];
        participationCoin: number;
        fame: number;
        placementFame: number[];
      }
    | undefined;
  serverTime: string;
  current: null | {
    id: string;
    title: string;
    status: 'scheduled' | 'running';
    startsAt: string;
    endsAt: string;
    participants: number;
    maxPlayers: number;
    joined: boolean;
    myScore: number;
  };
  history: {
    id: string;
    title: string;
    endedAt: string;
    participants: number;
    myScore: number | null;
    myPlacement: number | null;
    winners: { name: string; score: number; placement: number }[];
  }[];
}

export interface Friend {
  id: string;
  displayName: string;
  fame: number;
  mutual: boolean;
  online: boolean;
  location: string | null;
}

export interface PlayerCard {
  id: string;
  displayName: string;
  statusText: string;
  fame: number;
  title: string;
  memberSince: string;
  apartment: { score: number } | null;
  eventPodiums: { placement: number; count: number }[];
  isFriend: boolean;
  isMuted: boolean;
  isSelf: boolean;
}

export interface FishJournalEntry {
  speciesId: string;
  count: number;
  maxSizeCm: number;
  maxWeightKg: number;
  firstCaughtAt: string;
  lastCaughtAt: string;
}

export interface BackpackFish {
  id: string;
  speciesId: string;
  sizeCm: number;
  weightKg: number;
  sizeCategory: 'small' | 'standard' | 'large' | 'giant';
  isHeld: boolean;
  favorite: boolean;
  aquariumSlot: number | null;
  caughtAt: string;
  name: string;
  rarity: string;
  habitat: string;
  coinValue: number;
}

export interface SecurityOverview {
  window: '15m' | '1h' | '24h';
  status: 'normal' | 'elevated' | 'under_attack';
  totals: {
    rateLimitHits: number;
    wsDrops: number;
    authFailures: number;
    activeLockouts: number;
    activeIpBlocks: number;
    activeUserBlocks: number;
    activeMutes: number;
    antiCheatAlerts: number;
    openAbuseFlags: number;
  };
  buckets: { bucket: string; hits: number }[];
  topIps: { ip: string; hits: number; blocked: boolean }[];
  topUsers: { userId: string; displayName: string; hits: number; trustScore: number; blocked: boolean }[];
  policy: Record<string, unknown>;
}

export type SecurityBlockTargetType = 'ip' | 'user' | 'lockout' | 'mute';

export interface SecurityBlockItem {
  id: string;
  targetType: SecurityBlockTargetType;
  target: string;
  label: string;
  reason: string;
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  remainingSec: number;
}

export interface SecurityEventItem {
  id: string;
  source: string;
  category: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | string;
  action: string;
  ip: string | null;
  userId: string | null;
  displayName: string | null;
  routeOrRoom: string | null;
  bucket: string | null;
  detail: unknown;
  createdAt: string;
}

export const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;
export const num = (n: number) => n.toLocaleString('en-US');
export const formatDateSafe = (iso: string) =>
  new Date(iso).toLocaleDateString('vi-VN', { month: 'long', year: 'numeric' });
