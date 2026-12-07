import { useEffect, useState } from 'react';

export interface CooldownEntry {
  bucket: string;
  untilMs: number;
  reason?: string;
}

const MAX_RETRY_AFTER_SEC = 86_400;
const cooldowns = new Map<string, CooldownEntry>();
const listeners = new Set<() => void>();

function notify() {
  for (const fn of listeners) fn();
}

/**
 * Parses HTTP `Retry-After` headers (either integer delta-seconds or HTTP-date string)
 * and clamps the result to a safe positive integer range.
 */
export function parseRetryAfterHeader(
  raw: string | null | undefined,
  nowMs = Date.now(),
): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^\d+$/.test(trimmed)) {
    const secs = Number.parseInt(trimmed, 10);
    if (!Number.isFinite(secs) || secs <= 0) return undefined;
    return Math.min(MAX_RETRY_AFTER_SEC, secs);
  }
  const dateMs = Date.parse(trimmed);
  if (!Number.isFinite(dateMs)) return undefined;
  const diffSec = Math.ceil((dateMs - nowMs) / 1000);
  if (diffSec <= 0) return undefined;
  return Math.min(MAX_RETRY_AFTER_SEC, diffSec);
}

/**
 * Equal-jitter exponential backoff preventing synchronized reconnect / retry storms
 * (thundering herd self-DDoS) while avoiding near-zero immediate retries.
 */
export function computeJitteredBackoff(
  attempt: number,
  baseMs = 1000,
  maxMs = 30_000,
  rng: () => number = Math.random,
): number {
  const exp = Math.min(Math.max(0, attempt), 10);
  const cap = Math.min(maxMs, baseMs * 2 ** exp);
  const floor = Math.max(250, Math.round(cap * 0.35));
  const jitter = Math.max(0, Math.min(1, rng())) * (cap - floor);
  return Math.round(floor + jitter);
}

export function setCooldown(
  bucket: string,
  retryAfterSec: number,
  reason?: string,
  nowMs = Date.now(),
): number {
  const secs = Math.max(1, Math.min(MAX_RETRY_AFTER_SEC, Math.ceil(retryAfterSec)));
  const untilMs = nowMs + secs * 1000;
  const prev = cooldowns.get(bucket);
  if (prev && prev.untilMs >= untilMs && prev.reason === reason) {
    return prev.untilMs;
  }
  cooldowns.set(bucket, { bucket, untilMs, reason });
  notify();
  return untilMs;
}

export function getCooldownEntry(bucket: string, nowMs = Date.now()): CooldownEntry | null {
  const entry = cooldowns.get(bucket);
  if (!entry) return null;
  if (entry.untilMs <= nowMs) {
    cooldowns.delete(bucket);
    return null;
  }
  return entry;
}

export function getCooldownRemainingMs(bucket: string, nowMs = Date.now()): number {
  const entry = getCooldownEntry(bucket, nowMs);
  return entry ? Math.max(0, entry.untilMs - nowMs) : 0;
}

export function getCooldownRemainingSec(bucket: string, nowMs = Date.now()): number {
  const ms = getCooldownRemainingMs(bucket, nowMs);
  return ms > 0 ? Math.ceil(ms / 1000) : 0;
}

export function clearCooldown(bucket: string): void {
  if (cooldowns.delete(bucket)) notify();
}

export function clearAllCooldowns(): void {
  if (cooldowns.size === 0) return;
  cooldowns.clear();
  notify();
}

export function subscribeCooldowns(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Formats seconds into concise Vietnamese duration text for rate-limit/lockout countdowns. */
export function formatCooldownVi(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  if (s < 60) return `${s} giây`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return rem > 0 ? `${m} phút ${rem} giây` : `${m} phút`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return remM > 0 ? `${h} giờ ${remM} phút` : `${h} giờ`;
}

/**
 * React hook returning the live remaining cooldown seconds for a given bucket.
 * Runs a 1-second timer ONLY while the cooldown is active (zero idle overhead).
 */
export function useCooldownRemaining(bucket: string): { remainingSec: number; reason?: string } {
  const read = () => {
    const entry = getCooldownEntry(bucket);
    return {
      remainingSec: entry ? Math.ceil(Math.max(0, entry.untilMs - Date.now()) / 1000) : 0,
      reason: entry?.reason,
    };
  };
  const [state, setState] = useState(read);

  useEffect(() => {
    setState(read());
    const unsub = subscribeCooldowns(() => setState(read()));
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bucket]);

  useEffect(() => {
    if (state.remainingSec <= 0) return;
    const id = window.setInterval(() => {
      const next = read();
      setState(next);
      if (next.remainingSec <= 0) {
        window.clearInterval(id);
      }
    }, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bucket, state.remainingSec > 0]);

  return state;
}

type PollIntervalFn = (query: { state: { error: unknown } }) => number | false;
const stablePollIntervalCache = new Map<string, PollIntervalFn>();

/**
 * Builds a stable, jittered, rate-limit-aware `refetchInterval` callback for TanStack Query.
 * - Memoized by `(baseMs, bucket)` with fixed per-session ±15% jitter so React re-renders
 *   NEVER replace the callback reference or reset TanStack Query's interval timer!
 * - Stops polling on 401/403 (unauthorized/blocked)
 * - Backs off past any active rate-limit cooldown on `global` or the named bucket
 */
export function jitteredPollInterval(baseMs: number, bucket?: string): PollIntervalFn {
  const cacheKey = `${baseMs}:${bucket ?? ''}`;
  const cached = stablePollIntervalCache.get(cacheKey);
  if (cached) return cached;

  const jitter = 0.85 + Math.random() * 0.3;
  const jitteredBase = Math.round(baseMs * jitter);

  const fn: PollIntervalFn = (query) => {
    const err = query.state.error as { status?: number } | null;
    if (err && (err.status === 401 || err.status === 403)) {
      return false;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return Math.max(jitteredBase * 2, 30_000);
    }
    const globalWait = getCooldownRemainingMs('http:global');
    const bucketWait = bucket ? getCooldownRemainingMs(bucket) : 0;
    const waitMs = Math.max(globalWait, bucketWait);
    if (waitMs > 0) {
      return Math.max(jitteredBase, waitMs + 1500);
    }
    return jitteredBase;
  };

  stablePollIntervalCache.set(cacheKey, fn);
  return fn;
}
