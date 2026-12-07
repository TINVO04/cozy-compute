import { isIP } from 'node:net';

export const WS_CLOSE = {
  ANOTHER_TAB: 4001,
  SUSPENDED: 4003,
  EMAIL_UNVERIFIED: 4004,
  POLICY_VIOLATION: 4008,
  WS_FLOOD: 4029,
  BLOCKED: 4403,
} as const;

export interface SecurityConfig {
  isProduction: boolean;
  trustProxy: string;
  trustCloudflareHeaders: boolean;
  allowedOrigins: Set<string>;
  allowLoopbackOrigins: boolean;
  requireWsOrigin: boolean;
  maxWsPerIp: number;
  maxWsPerUser: number;
  maxRealtimeCcu: number;
  maxRealtimeRooms: number;
  maxHttpMatchmakeBodyBytes: number;
  httpMatchmakeMaxPerWindow: number;
  httpMatchmakeWindowMs: number;
  wsUpgradeMaxPerWindow: number;
  wsUpgradeWindowMs: number;
  rateLimitScale: number;
  disableAutoBan: boolean;
  seatReservationTime: number;
  joiningTimeoutMs: number;
  maxJoiningEnqueuedMessages: number;
  pingIntervalMs: number;
  pingMaxRetries: number;
  maxPayloadBytes: number;
}

function parsePositiveInt(raw: string | undefined, fallback: number, min = 1, max = 100_000): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min) return fallback;
  return Math.min(max, Math.floor(n));
}

function parseScale(raw: string | undefined): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.max(0.1, Math.min(1000, n));
}

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '').toLowerCase();
}

export function loadSecurityConfig(env: NodeJS.ProcessEnv = process.env): SecurityConfig {
  const isProduction = env.NODE_ENV === 'production';
  const rawOrigins = [env.ALLOWED_ORIGINS, env.PUBLIC_WEB_ORIGIN, env.EXTRA_CORS_ORIGINS]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(',');

  const allowedOrigins = new Set<string>();
  for (const part of rawOrigins.split(',')) {
    const trimmed = normalizeOrigin(part);
    if (trimmed && trimmed !== '*') allowedOrigins.add(trimmed);
  }
  // Always permit official Tauri 2 desktop shell origins.
  allowedOrigins.add('tauri://localhost');
  allowedOrigins.add('https://tauri.localhost');
  allowedOrigins.add('http://tauri.localhost');

  const rateLimitScale = parseScale(env.SECURITY_RATE_LIMIT_SCALE);

  return {
    isProduction,
    trustProxy: env.TRUST_PROXY ?? (isProduction ? 'loopback,uniquelocal' : 'loopback'),
    trustCloudflareHeaders: env.TRUST_CLOUDFLARE_HEADERS === 'true',
    allowedOrigins,
    allowLoopbackOrigins: env.ALLOW_LOOPBACK_ORIGINS === 'true',
    requireWsOrigin: env.REQUIRE_WS_ORIGIN === 'true',
    maxWsPerIp: parsePositiveInt(env.MAX_WS_PER_IP, 12, 1, 5000),
    maxWsPerUser: parsePositiveInt(env.MAX_WS_PER_USER, 2, 1, 100),
    maxRealtimeCcu: parsePositiveInt(env.MAX_REALTIME_CCU, 2000, 1, 100_000),
    maxRealtimeRooms: parsePositiveInt(env.MAX_REALTIME_ROOMS, 500, 1, 50_000),
    maxHttpMatchmakeBodyBytes: parsePositiveInt(env.MAX_HTTP_MATCHMAKE_BODY_BYTES, 4096, 256, 65536),
    httpMatchmakeMaxPerWindow: Math.max(
      1,
      Math.round(parsePositiveInt(env.HTTP_MATCHMAKE_RATE_LIMIT, 20, 1, 10_000) * rateLimitScale),
    ),
    httpMatchmakeWindowMs: 10_000,
    wsUpgradeMaxPerWindow: Math.max(
      1,
      Math.round(parsePositiveInt(env.WS_UPGRADE_RATE_LIMIT, 30, 1, 10_000) * rateLimitScale),
    ),
    wsUpgradeWindowMs: 10_000,
    rateLimitScale,
    disableAutoBan: env.DISABLE_AUTO_BAN === 'true',
    seatReservationTime: parsePositiveInt(env.COLYSEUS_SEAT_RESERVATION_TIME, 8, 2, 60),
    joiningTimeoutMs: parsePositiveInt(env.WS_JOINING_TIMEOUT_MS, 5000, 500, 30_000),
    maxJoiningEnqueuedMessages: parsePositiveInt(env.WS_MAX_JOINING_QUEUE, 64, 8, 1024),
    pingIntervalMs: parsePositiveInt(env.WS_PING_INTERVAL_MS, 5000, 1000, 30_000),
    pingMaxRetries: parsePositiveInt(env.WS_PING_MAX_RETRIES, 2, 1, 10),
    maxPayloadBytes: parsePositiveInt(env.WS_MAX_PAYLOAD_BYTES, 4096, 512, 65536),
  };
}

let activeConfig: SecurityConfig | null = null;

export function getSecurityConfig(): SecurityConfig {
  if (!activeConfig) {
    activeConfig = loadSecurityConfig();
  }
  return activeConfig;
}

export function setSecurityConfig(cfg: SecurityConfig | null) {
  activeConfig = cfg;
}

export function normalizeIp(raw: string | undefined | null): string {
  if (!raw) return 'unknown';
  let value = raw.trim();
  if (!value) return 'unknown';
  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (value.toLowerCase().startsWith('::ffff:')) {
    const v4 = value.slice(7);
    if (isIP(v4) === 4) value = v4;
  }
  // Strip IPv6 brackets or port suffix on IPv4 if ever passed
  if (value.startsWith('[') && value.includes(']')) {
    value = value.slice(1, value.indexOf(']'));
  }
  if (value.length > 64) value = value.slice(0, 64);
  return isIP(value) ? value.toLowerCase() : 'unknown';
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let out = 0;
  for (const p of parts) {
    const n = Number(p);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    out = (out << 8) | n;
  }
  return out >>> 0;
}

function matchIpv4Cidr(ip: string, cidr: string): boolean {
  const [net, bitsStr] = cidr.split('/');
  if (!net || !bitsStr) return false;
  const bits = Number(bitsStr);
  if (!Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  const ipInt = ipv4ToInt(ip);
  const netInt = ipv4ToInt(net);
  if (ipInt === null || netInt === null) return false;
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipInt & mask) === (netInt & mask);
}

export function isLoopbackIp(ip: string): boolean {
  const norm = normalizeIp(ip);
  return norm === '::1' || matchIpv4Cidr(norm, '127.0.0.0/8');
}

export function isPrivateOrUniqueLocalIp(ip: string): boolean {
  const norm = normalizeIp(ip);
  if (isLoopbackIp(norm)) return true;
  if (
    matchIpv4Cidr(norm, '10.0.0.0/8') ||
    matchIpv4Cidr(norm, '172.16.0.0/12') ||
    matchIpv4Cidr(norm, '192.168.0.0/16') ||
    matchIpv4Cidr(norm, '169.254.0.0/16')
  ) {
    return true;
  }
  // IPv6 ULA fc00::/7 or link-local fe80::/10
  return (
    norm.startsWith('fc') ||
    norm.startsWith('fd') ||
    norm.startsWith('fe8') ||
    norm.startsWith('fe9') ||
    norm.startsWith('fea') ||
    norm.startsWith('feb')
  );
}

export function isTrustedProxy(remoteAddress: string | undefined, trustProxy: string): boolean {
  const norm = normalizeIp(remoteAddress);
  if (norm === 'unknown') return false;
  const spec = trustProxy.trim().toLowerCase();
  if (!spec || spec === 'false' || spec === '0' || spec === 'off' || spec === 'none') return false;
  if (spec === 'true' || spec === '*') return true;

  for (const token of spec
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)) {
    if (token === 'loopback' && isLoopbackIp(norm)) return true;
    if ((token === 'uniquelocal' || token === 'private') && isPrivateOrUniqueLocalIp(norm)) return true;
    if (token.includes('/') && matchIpv4Cidr(norm, token)) return true;
    if (normalizeIp(token) === norm) return true;
  }
  return false;
}

function firstHeader(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export function resolveClientIp(
  req: {
    socket?: { remoteAddress?: string };
    headers?: Record<string, string | string[] | undefined>;
    ip?: string;
  },
  cfg: SecurityConfig = getSecurityConfig(),
): string {
  const remoteRaw = req.socket?.remoteAddress;
  const remote = normalizeIp(remoteRaw);
  const headers = req.headers ?? {};

  // If no socket remoteAddress is available (e.g., synthetic Colyseus authContext), fallback safely.
  if (!remoteRaw) {
    return normalizeIp(req.ip);
  }

  if (!isTrustedProxy(remote, cfg.trustProxy)) {
    return remote;
  }

  if (cfg.trustCloudflareHeaders) {
    const cfIp = normalizeIp(firstHeader(headers['cf-connecting-ip']));
    if (cfIp !== 'unknown') return cfIp;
  }

  const xff = firstHeader(headers['x-forwarded-for']);
  if (xff) {
    const parts = xff
      .split(',')
      .map((p) => normalizeIp(p))
      .filter((p) => p !== 'unknown');
    // Walk right-to-left, skipping trusted proxies, to get the closest untrusted client IP.
    for (let i = parts.length - 1; i >= 0; i--) {
      const candidate = parts[i]!;
      if (!isTrustedProxy(candidate, cfg.trustProxy)) {
        return candidate;
      }
    }
    if (parts.length > 0) return parts[0]!;
  }

  const realIp = normalizeIp(firstHeader(headers['x-real-ip']));
  if (realIp !== 'unknown') return realIp;

  return remote;
}

const DEV_LOCAL_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/i;

export function isAllowedOrigin(
  origin: string | undefined,
  cfg: SecurityConfig = getSecurityConfig(),
): boolean {
  if (!origin || !origin.trim()) {
    return !cfg.requireWsOrigin;
  }
  const normalized = normalizeOrigin(origin);
  if (cfg.allowedOrigins.has(normalized)) return true;
  if ((!cfg.isProduction || cfg.allowLoopbackOrigins) && DEV_LOCAL_ORIGIN_RE.test(normalized)) return true;
  return false;
}
