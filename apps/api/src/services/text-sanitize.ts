import { createHash, timingSafeEqual } from 'node:crypto';
import net from 'node:net';

// BiDi overrides/isolates and zero-width spam characters.
const BIDI_AND_INVISIBLE_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\u061C\uFEFF]/g;
const COMBINING_MARK_RE = /\p{M}/u;

function isDisallowedControlCode(code: number, allowNewlines: boolean): boolean {
  if (allowNewlines && (code === 0x0a || code === 0x0d)) return false;
  return code <= 0x1f || (code >= 0x7f && code <= 0x9f);
}

/**
 * Normalizes Unicode (NFC), strips control/BiDi/zero-width characters,
 * and caps combining diacritics to at most 2 per base character (preserving Vietnamese
 * while blocking Zalgo text DoS).
 */
export function sanitizeUserText(
  input: string,
  opts: { maxLen?: number; allowNewlines?: boolean } = {},
): string {
  const normalized = input.normalize('NFC').replace(BIDI_AND_INVISIBLE_RE, '');
  const allowNewlines = Boolean(opts.allowNewlines);

  let out = '';
  let markRun = 0;
  for (const ch of normalized) {
    const code = ch.charCodeAt(0);
    if (isDisallowedControlCode(code, allowNewlines)) {
      markRun = 0;
      out += ' ';
      continue;
    }
    if (COMBINING_MARK_RE.test(ch)) {
      markRun++;
      if (markRun <= 2) out += ch;
    } else {
      markRun = 0;
      out += ch;
    }
  }

  const collapsed = opts.allowNewlines
    ? out
        .replace(/\r\n/g, '\n')
        .replace(/[ \t]{2,}/g, ' ')
        .trim()
    : out.replace(/\s+/g, ' ').trim();

  return opts.maxLen && collapsed.length > opts.maxLen ? collapsed.slice(0, opts.maxLen).trim() : collapsed;
}

/** Escapes PostgreSQL LIKE/ILIKE metacharacters (`\`, `%`, `_`). Use with `ESCAPE '\'`. */
export function escapeLikePattern(input: string): string {
  return input.replace(/[\\%_]/g, (m) => `\\${m}`);
}

/** Constant-time string comparison via SHA-256 digests so neither content nor length leaks. */
export function timingSafeStringEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** Normalizes IPv4-mapped IPv6 addresses (`::ffff:127.0.0.1` -> `127.0.0.1`). */
export function normalizeIp(raw: string | undefined | null): string {
  if (!raw) return '127.0.0.1';
  const trimmed = raw.trim();
  if (trimmed.startsWith('::ffff:')) {
    const v4 = trimmed.slice(7);
    if (net.isIPv4(v4)) return v4;
  }
  return trimmed;
}

/** Checks whether an IPv4/IPv6 address is loopback, RFC1918 private, CGNAT, link-local, or unspecified. */
export function isPrivateOrLoopbackIp(rawIp: string): boolean {
  const ip = normalizeIp(rawIp).toLowerCase();
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map((n) => Number.parseInt(n, 10));
    const [a, b] = parts as [number, number, number, number];
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT RFC6598
    return false;
  }
  if (net.isIPv6(ip)) {
    return (
      ip === '::1' ||
      ip === '::' ||
      ip.startsWith('fc') ||
      ip.startsWith('fd') ||
      ip.startsWith('fe8') ||
      ip.startsWith('fe9') ||
      ip.startsWith('fea') ||
      ip.startsWith('feb')
    );
  }
  return false;
}

const INTERNAL_HOSTNAMES = new Set([
  'localhost',
  'postgres',
  'postgresql',
  'redis',
  'litellm',
  'api',
  'realtime',
  'caddy',
  'metadata.google.internal',
  'metadata',
]);

/**
 * SSRF guard for admin-configured upstream LLM base URLs.
 * In production (`allowPrivate = false`), requires HTTPS, forbids embedded credentials,
 * and rejects loopback/private/link-local/metadata IP ranges and internal service hostnames.
 */
export function validateUpstreamBaseUrl(
  rawUrl: string,
  allowPrivate: boolean,
): { ok: true; url: URL } | { ok: false; reason: string } {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'Invalid URL format.' };
  }
  if (u.username || u.password) {
    return { ok: false, reason: 'Upstream URL must not embed credentials.' };
  }
  if (u.protocol !== 'https:' && !(allowPrivate && u.protocol === 'http:')) {
    return { ok: false, reason: 'Upstream URL must use https://.' };
  }
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!allowPrivate) {
    if (
      INTERNAL_HOSTNAMES.has(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.localhost') ||
      !host.includes('.')
    ) {
      return { ok: false, reason: 'Internal or loopback upstream hostnames are not allowed.' };
    }
    if (net.isIP(host) && isPrivateOrLoopbackIp(host)) {
      return { ok: false, reason: 'Private, loopback, or metadata IP addresses are not allowed.' };
    }
  }
  return { ok: true, url: u };
}
