/**
 * Defensive Realtime WebSocket & Matchmaking Verification Harness.
 * Verifies against a running local/staging Cozy Compute realtime server that:
 *   1. /healthz responds 200 OK
 *   2. /metrics rejects spoofed X-Forwarded-For: 127.0.0.1 with 404
 *   3. Disallowed Origin is rejected with 403 and no wildcard CORS reflection
 *   4. Oversized HTTP matchmake POST (> 4 KB) is rejected with 413
 *   5. Prototype-pollution JSON payload is rejected with 400
 *   6. Unexposed matchmake verb (/matchmake/create/martial) is rejected
 *   7. Rapid HTTP matchmake burst triggers 429 + Retry-After + X-RateLimit-*
 *   8. /healthz remains 200 OK after all checks
 *
 * Usage:
 *   REALTIME_URL=http://127.0.0.1:2567 node tests/security/realtime-adversarial.mjs
 */

import assert from 'node:assert/strict';

const BASE = (process.env.REALTIME_URL ?? 'http://127.0.0.1:2567').replace(/\/+$/, '');
const EVIL_ORIGIN = 'https://evil-attacker.invalid';

async function check(name, fn) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
  } catch (err) {
    console.error(`FAIL  ${name}:`, err instanceof Error ? err.message : err);
    process.exitCode = 1;
  }
}

async function main() {
  console.log(`Verifying realtime defenses at ${BASE} ...`);

  await check('healthz responds 200 OK', async () => {
    const res = await fetch(`${BASE}/healthz`);
    assert.equal(res.status, 200);
  });

  await check('/metrics rejects spoofed X-Forwarded-For: 127.0.0.1', async () => {
    const res = await fetch(`${BASE}/metrics`, {
      headers: { 'x-forwarded-for': '127.0.0.1' },
    });
    assert.equal(res.status, 404);
  });

  await check('disallowed Origin rejected with 403 and zero CORS reflection', async () => {
    const res = await fetch(`${BASE}/matchmake/joinOrCreate/town`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: EVIL_ORIGIN },
      body: JSON.stringify({ token: 'invalid' }),
    });
    assert.equal(res.status, 403);
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  });

  await check('oversized matchmake payload (>4KB) rejected with 413', async () => {
    const res = await fetch(`${BASE}/matchmake/joinOrCreate/town`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: 'invalid', pad: 'A'.repeat(6000) }),
    });
    assert.equal(res.status, 413);
  });

  await check('prototype pollution JSON rejected with 400', async () => {
    const res = await fetch(`${BASE}/matchmake/joinOrCreate/town`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"token":"invalid","__proto__":{"isAdmin":true}}',
    });
    assert.equal(res.status, 400);
  });

  await check('unexposed /matchmake/create/martial rejected cleanly', async () => {
    const res = await fetch(`${BASE}/matchmake/create/martial`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    const body = await res.json();
    assert.ok(typeof body.error === 'string' && body.error.toLowerCase().includes('invalid method'));
  });

  await check('HTTP matchmake burst triggers 429 + Retry-After + X-RateLimit-*', async () => {
    let saw429 = false;
    let sawRetryAfter = false;
    let sawRateLimitHeader = false;
    for (let i = 0; i < 40; i++) {
      const res = await fetch(`${BASE}/matchmake/joinOrCreate/town`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: 'bad-token' }),
      });
      if (res.headers.get('x-ratelimit-limit')) sawRateLimitHeader = true;
      if (res.status === 429) {
        saw429 = true;
        sawRetryAfter = Boolean(res.headers.get('retry-after'));
        break;
      }
    }
    assert.ok(saw429, 'expected 429 rate_limited response during burst');
    assert.ok(sawRetryAfter, 'expected Retry-After header on 429');
    assert.ok(sawRateLimitHeader, 'expected X-RateLimit-Limit header');
  });

  await check('server remains healthy after adversarial checks', async () => {
    const res = await fetch(`${BASE}/healthz`);
    assert.equal(res.status, 200);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
