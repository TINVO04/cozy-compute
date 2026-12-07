import { getSecurityConfig } from './config.js';

export interface BucketSpec {
  bucket: string;
  capacity: number;
  refillPerSec: number;
}

export class TokenBucket {
  private tokens: number;
  private lastRefillAt: number;

  constructor(
    public readonly capacity: number,
    public readonly refillPerSec: number,
    now = Date.now(),
  ) {
    this.tokens = capacity;
    this.lastRefillAt = now;
  }

  consume(cost = 1, now = Date.now()): { ok: boolean; retryAfterSec: number } {
    if (now > this.lastRefillAt) {
      const elapsedSec = (now - this.lastRefillAt) / 1000;
      this.tokens = Math.min(this.capacity, this.tokens + elapsedSec * this.refillPerSec);
      this.lastRefillAt = now;
    }
    if (this.tokens >= cost) {
      this.tokens -= cost;
      return { ok: true, retryAfterSec: 0 };
    }
    const missing = cost - this.tokens;
    const waitSec = this.refillPerSec > 0 ? missing / this.refillPerSec : 5;
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil(waitSec)) };
  }
}

export const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export interface PayloadCheckOptions {
  maxBytes?: number;
  maxDepth?: number;
  maxKeys?: number;
  maxArrayLength?: number;
  maxStringLength?: number;
  /** When true, rejects NaN / Infinity anywhere in the payload. Default: true. */
  rejectNonFinite?: boolean;
}

export type PayloadCheckResult =
  { ok: true; approxBytes: number } | { ok: false; reason: string; approxBytes: number };

export function inspectPayload(value: unknown, opts: PayloadCheckOptions = {}): PayloadCheckResult {
  const maxBytes = opts.maxBytes ?? 4096;
  const maxDepth = opts.maxDepth ?? 4;
  const maxKeys = opts.maxKeys ?? 32;
  const maxArrayLength = opts.maxArrayLength ?? 64;
  const maxStringLength = opts.maxStringLength ?? 1024;
  const rejectNonFinite = opts.rejectNonFinite ?? true;

  let approxBytes = 0;

  const walk = (v: unknown, depth: number): string | null => {
    if (depth > maxDepth) return 'max_depth_exceeded';
    if (v === null || v === undefined) {
      approxBytes += 4;
      return approxBytes > maxBytes ? 'max_bytes_exceeded' : null;
    }
    const t = typeof v;
    if (t === 'boolean') {
      approxBytes += 4;
      return approxBytes > maxBytes ? 'max_bytes_exceeded' : null;
    }
    if (t === 'number') {
      if (rejectNonFinite && !Number.isFinite(v)) return 'non_finite_number';
      approxBytes += 8;
      return approxBytes > maxBytes ? 'max_bytes_exceeded' : null;
    }
    if (t === 'string') {
      const s = v as string;
      if (s.length > maxStringLength) return 'max_string_length_exceeded';
      approxBytes += s.length * 2 + 2;
      return approxBytes > maxBytes ? 'max_bytes_exceeded' : null;
    }
    if (t === 'object') {
      if (Array.isArray(v)) {
        if (v.length > maxArrayLength) return 'max_array_length_exceeded';
        approxBytes += 4;
        for (let i = 0; i < v.length; i++) {
          const err = walk(v[i], depth + 1);
          if (err) return err;
        }
        return approxBytes > maxBytes ? 'max_bytes_exceeded' : null;
      }
      if (v instanceof Uint8Array || Buffer.isBuffer(v)) {
        approxBytes += v.byteLength;
        return approxBytes > maxBytes ? 'max_bytes_exceeded' : null;
      }
      const keys = Object.keys(v as Record<string, unknown>);
      if (keys.length > maxKeys) return 'max_keys_exceeded';
      approxBytes += 4;
      for (const k of keys) {
        if (DANGEROUS_KEYS.has(k)) return 'prototype_pollution_key';
        approxBytes += k.length * 2 + 2;
        if (approxBytes > maxBytes) return 'max_bytes_exceeded';
        const err = walk((v as Record<string, unknown>)[k], depth + 1);
        if (err) return err;
      }
      return null;
    }
    return 'unsupported_value_type';
  };

  const err = walk(value, 0);
  if (err) return { ok: false, reason: err, approxBytes };
  return { ok: true, approxBytes };
}

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

export const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export function isSafeId(v: unknown): v is string {
  return typeof v === 'string' && SAFE_ID_RE.test(v);
}

export class ClientSecurityTracker {
  private readonly globalMsgs: TokenBucket;
  private readonly globalBytes: TokenBucket;
  private readonly buckets = new Map<string, TokenBucket>();
  private strikes: number[] = [];
  private lastCooldownNoticeAt = 0;
  public mutedUntil = 0;
  public muteReason = '';
  private lastChatKey = '';
  private lastChatAt = 0;
  private chatTimestamps: number[] = [];

  constructor(scale = getSecurityConfig().rateLimitScale, now = Date.now()) {
    this.globalMsgs = new TokenBucket(Math.max(10, Math.round(100 * scale)), 80 * scale, now);
    this.globalBytes = new TokenBucket(Math.max(4096, Math.round(32_768 * scale)), 24_576 * scale, now);
  }

  consumeGlobal(
    approxBytes: number,
    now = Date.now(),
  ): { ok: boolean; retryAfterSec: number; reason?: string } {
    const m = this.globalMsgs.consume(1, now);
    if (!m.ok) return { ok: false, retryAfterSec: m.retryAfterSec, reason: 'global_msg_rate' };
    const b = this.globalBytes.consume(Math.max(16, approxBytes), now);
    if (!b.ok) return { ok: false, retryAfterSec: b.retryAfterSec, reason: 'global_byte_rate' };
    return { ok: true, retryAfterSec: 0 };
  }

  consumeBucket(spec: BucketSpec, scale = getSecurityConfig().rateLimitScale, now = Date.now()) {
    let tb = this.buckets.get(spec.bucket);
    if (!tb) {
      tb = new TokenBucket(Math.max(1, spec.capacity * scale), Math.max(0.1, spec.refillPerSec * scale), now);
      this.buckets.set(spec.bucket, tb);
    }
    return tb.consume(1, now);
  }

  addStrike(weight = 1, now = Date.now(), windowMs = 60_000): number {
    this.strikes = this.strikes.filter((t) => now - t < windowMs);
    for (let i = 0; i < weight; i++) {
      this.strikes.push(now);
    }
    return this.strikes.length;
  }

  getStrikeCount(now = Date.now(), windowMs = 60_000): number {
    this.strikes = this.strikes.filter((t) => now - t < windowMs);
    return this.strikes.length;
  }

  shouldEmitCooldownNotice(now = Date.now()): boolean {
    if (now - this.lastCooldownNoticeAt < 1500) return false;
    this.lastCooldownNoticeAt = now;
    return true;
  }

  checkChatCadence(
    normalizedDuplicateKey: string,
    scale = getSecurityConfig().rateLimitScale,
    now = Date.now(),
  ):
    | { ok: true }
    | { ok: false; reason: 'chat_rate' | 'chat_burst' | 'chat_duplicate'; retryAfterSec: number } {
    // Minimum spacing between messages (1.0s at scale=1) to prevent 5-in-5ms broadcast spikes.
    const minIntervalMs = scale >= 5 ? 0 : Math.round(1000 / Math.max(1, scale));
    if (this.lastChatAt > 0 && now - this.lastChatAt < minIntervalMs) {
      return {
        ok: false,
        reason: 'chat_burst',
        retryAfterSec: Math.max(1, Math.ceil((minIntervalMs - (now - this.lastChatAt)) / 1000)),
      };
    }
    // Duplicate message guard (15s window)
    if (
      normalizedDuplicateKey &&
      normalizedDuplicateKey === this.lastChatKey &&
      now - this.lastChatAt < 15_000
    ) {
      return {
        ok: false,
        reason: 'chat_duplicate',
        retryAfterSec: Math.max(1, Math.ceil((15_000 - (now - this.lastChatAt)) / 1000)),
      };
    }
    // Sliding window: 5 msgs per 10s (scaled)
    const maxInWindow = Math.max(1, Math.round(5 * scale));
    this.chatTimestamps = this.chatTimestamps.filter((t) => now - t < 10_000);
    if (this.chatTimestamps.length >= maxInWindow) {
      const oldest = this.chatTimestamps[0] ?? now;
      return {
        ok: false,
        reason: 'chat_rate',
        retryAfterSec: Math.max(1, Math.ceil((10_000 - (now - oldest)) / 1000)),
      };
    }
    return { ok: true };
  }

  recordChatAccepted(normalizedDuplicateKey: string, now = Date.now()) {
    this.chatTimestamps.push(now);
    this.lastChatAt = now;
    this.lastChatKey = normalizedDuplicateKey;
  }
}
