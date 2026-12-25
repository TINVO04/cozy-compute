import { sanitizePerson, starterPerson } from '@cozy/game-data';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, session, setUnauthorizedHandler } from './api';
import {
  clearAllCooldowns,
  computeJitteredBackoff,
  formatCooldownVi,
  getCooldownRemainingSec,
  jitteredPollInterval,
  parseRetryAfterHeader,
  setCooldown,
} from './cooldown';
import {
  isSafeHttpUrl,
  parseSafeAppearance,
  sanitizeCanvasText,
  sanitizeDisplayText,
  sanitizeDownloadFilename,
} from './sanitize';
import { localStore, sessionStore } from './storage';

describe('frontend display & canvas text sanitization', () => {
  it('preserves valid Vietnamese diacritics while stripping control, BiDi, and zero-width characters', () => {
    const raw = 'Xin\u200B chào \u202EBiên Hòa\u2066 — Tiếng Việt ế ử ậ đ Đ\u0007\u009F\uFEFF!';
    expect(sanitizeDisplayText(raw)).toBe('Xin chào Biên Hòa — Tiếng Việt ế ử ậ đ Đ!');
  });

  it('clamps Zalgo combining diacritic floods so canvas textures cannot explode', () => {
    const zalgo = `A${'\u0301'.repeat(40)}B${'\u0308'.repeat(25)}`;
    const cleaned = sanitizeCanvasText(zalgo);
    expect(cleaned.length).toBeLessThanOrEqual(6);
    expect(cleaned.startsWith('Á')).toBe(true);
    expect(cleaned).toContain('B');
  });

  it('collapses newlines and tabs for single-line canvas labels/bubbles', () => {
    expect(sanitizeCanvasText('Line 1\n\nLine 2\t\tLine 3', 50)).toBe('Line 1 Line 2 Line 3');
  });

  it('sanitizes download filenames against traversal and special chars', () => {
    expect(sanitizeDownloadFilename('../../etc/passwd')).toBe('etc_passwd');
    expect(sanitizeDownloadFilename('farm-dong-nai_01')).toBe('farm-dong-nai_01');
    expect(sanitizeDownloadFilename('   ///   ', 'fallback')).toBe('fallback');
  });

  it('validates external URL schemes strictly', () => {
    expect(isSafeHttpUrl('https://play.devtizo.vip/api')).toBe(true);
    expect(isSafeHttpUrl('http://localhost:8787')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeHttpUrl('vbscript:msgbox(1)')).toBe(false);
  });

  it('lets a made character through whole and cleans a broken one', () => {
    const person = sanitizePerson(starterPerson('nam'));
    expect(parseSafeAppearance(JSON.stringify({ skin: 1, person })).person).toEqual(person);
    expect(parseSafeAppearance(JSON.stringify({ person: { build: 'nam', wear: ['<img>'] } })).person).toEqual(
      {
        ...person,
        wear: ['ao-hoodie', 'quan-nam'],
      },
    );
    expect(parseSafeAppearance('{}').person ?? null).toBeNull();
  });

  it('blocks prototype pollution and invalid fields in parseSafeAppearance', () => {
    const hostile =
      '{"__proto__":{"polluted":true},"constructor":{"prototype":{"evil":true}},"skin":999,"hairStyle":"invalid","hat":"cap:#fff","heldFish":{"speciesId":"koi","sizeCm":999999}}';
    const parsed = parseSafeAppearance(hostile);
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
    expect(({} as { evil?: boolean }).evil).toBeUndefined();
    expect(parsed.skin).toBe(20);
    expect(parsed.hairStyle).toBe('short');
    expect(parsed.hat).toBe('cap:#fff');
    expect(parsed.heldFish).toBeUndefined();
  });
});

describe('anti-self-DDoS cooldown & jittered backoff', () => {
  beforeEach(() => {
    clearAllCooldowns();
  });

  it('parses Retry-After integer seconds and HTTP dates cleanly', () => {
    const now = Date.parse('2026-12-06T08:00:00Z');
    expect(parseRetryAfterHeader('45', now)).toBe(45);
    expect(parseRetryAfterHeader('Sun, 06 Dec 2026 08:02:00 GMT', now)).toBe(120);
    expect(parseRetryAfterHeader('0', now)).toBeUndefined();
    expect(parseRetryAfterHeader('not-a-date', now)).toBeUndefined();
    expect(parseRetryAfterHeader('9999999', now)).toBe(86_400);
  });

  it('produces equal-jitter exponential backoff without synchronized spikes', () => {
    const low = computeJitteredBackoff(2, 1000, 30_000, () => 0);
    const high = computeJitteredBackoff(2, 1000, 30_000, () => 1);
    expect(low).toBeGreaterThanOrEqual(250);
    expect(high).toBe(4000);
    expect(low).toBeLessThan(high);

    const capped = computeJitteredBackoff(20, 1000, 30_000, () => 1);
    expect(capped).toBe(30_000);
  });

  it('backs off jittered polling on active cooldowns and stops on 401/403', () => {
    const poll = jitteredPollInterval(10_000, 'http:admin');
    expect(poll({ state: { error: { status: 401 } } })).toBe(false);
    expect(poll({ state: { error: { status: 403 } } })).toBe(false);

    const normal = poll({ state: { error: null } });
    expect(typeof normal).toBe('number');
    expect(normal as number).toBeGreaterThanOrEqual(8500);
    expect(normal as number).toBeLessThanOrEqual(11_500);

    setCooldown('http:admin', 25);
    const backedOff = poll({ state: { error: null } });
    expect(backedOff as number).toBeGreaterThanOrEqual(25_000);
  });

  it('formats Vietnamese cooldown durations clearly', () => {
    expect(formatCooldownVi(15)).toBe('15 giây');
    expect(formatCooldownVi(125)).toBe('2 phút 5 giây');
    expect(formatCooldownVi(3600)).toBe('1 giờ');
  });
});

describe('safe storage wrapper', () => {
  it('swallows SecurityError exceptions from restricted browser storage', () => {
    const prevLocal = globalThis.localStorage;
    const prevSession = globalThis.sessionStorage;
    const throwingStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    Object.defineProperty(globalThis, 'localStorage', { value: throwingStorage, configurable: true });
    Object.defineProperty(globalThis, 'sessionStorage', { value: throwingStorage, configurable: true });
    try {
      expect(localStore.get('k')).toBeNull();
      expect(() => localStore.set('k', 'v')).not.toThrow();
      expect(() => localStore.remove('k')).not.toThrow();
      expect(sessionStore.get('k')).toBeNull();
      expect(() => sessionStore.set('k', 'v')).not.toThrow();
      expect(() => sessionStore.remove('k')).not.toThrow();
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { value: prevLocal, configurable: true });
      Object.defineProperty(globalThis, 'sessionStorage', { value: prevSession, configurable: true });
    }
  });
});

describe('hardened API client error, 429 Retry-After, and auth handling', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    clearAllCooldowns();
    setUnauthorizedHandler(() => undefined);
    const mem = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => mem.set(k, v),
        removeItem: (k: string) => mem.delete(k),
      },
      configurable: true,
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('converts non-JSON HTML 429 proxy responses into typed ApiError with Retry-After cooldown', async () => {
    globalThis.fetch = vi.fn(
      async () =>
        new Response('<html><body>429 Too Many Requests</body></html>', {
          status: 429,
          headers: {
            'content-type': 'text/html',
            'retry-after': '25',
            'x-ratelimit-limit': '60',
            'x-ratelimit-remaining': '0',
          },
        }),
    );

    let caught: unknown;
    try {
      await api('/events');
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApiError);
    const err = caught as ApiError;
    expect(err.status).toBe(429);
    expect(err.code).toBe('rate_limited');
    expect(err.isRateLimited).toBe(true);
    expect(err.retryAfterSec).toBe(25);
    expect(err.rateLimit?.limit).toBe(60);
    expect(err.rateLimit?.remaining).toBe(0);
    expect(getCooldownRemainingSec('http:global')).toBeGreaterThanOrEqual(20);
  });

  it('converts HTML 502 gateway errors cleanly without throwing SyntaxError', async () => {
    globalThis.fetch = vi.fn(async () => new Response('<html>502 Bad Gateway</html>', { status: 502 }));

    await expect(api('/me')).rejects.toMatchObject({
      status: 502,
      code: 'service_unavailable',
    });
  });

  it('parses JSON account_locked retryAfterSec and bucket metadata', async () => {
    globalThis.fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 'account_locked',
              message: 'Tài khoản bị khóa tạm thời',
              retryAfterSec: 180,
              details: { bucket: 'auth.login' },
            },
          }),
          { status: 429, headers: { 'content-type': 'application/json' } },
        ),
    );

    let caught: unknown;
    try {
      await api('/auth/login', { body: { email: 'a@b.com', password: 'wrong' } });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApiError);
    const err = caught as ApiError;
    expect(err.code).toBe('account_locked');
    expect(err.isRateLimited).toBe(true);
    expect(err.retryAfterSec).toBe(180);
    expect(getCooldownRemainingSec('http:auth.login')).toBeGreaterThanOrEqual(170);
  });

  it('triggers unauthorized handler on /me 401 and account_blocked 403, but not on farm PIN 401', async () => {
    const onUnauth = vi.fn();
    setUnauthorizedHandler(onUnauth);
    session.set('tok-123');

    // Farm PIN error must NOT log out the player's main session
    globalThis.fetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: { code: 'invalid_farm_password', message: 'Sai PIN' } }), {
          status: 401,
        }),
    );
    await expect(api('/api/farm/auth', { body: { farmOwnerId: 'u1', password: '000' } })).rejects.toThrow(
      ApiError,
    );
    expect(onUnauth).not.toHaveBeenCalled();

    // Account blocked 403 triggers unauthorized handler
    globalThis.fetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: { code: 'account_blocked', message: 'Tài khoản bị chặn' } }), {
          status: 403,
        }),
    );
    let blockedErr: unknown;
    try {
      await api('/me');
    } catch (err) {
      blockedErr = err;
    }
    expect((blockedErr as ApiError).isBlocked).toBe(true);
    expect(onUnauth).toHaveBeenCalledTimes(1);
  });
});
