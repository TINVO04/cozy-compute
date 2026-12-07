import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { test } from 'node:test';

const repoRoot = resolve(import.meta.dirname, '..', '..');

async function read(relPath) {
  return readFile(resolve(repoRoot, relPath), 'utf8');
}

test('Caddy edge configs enforce trusted_proxies_strict, real-IP propagation, timeouts, body caps, CSP and /v1 allowlist', async () => {
  for (const file of ['infra/caddy/Caddyfile', 'infra/caddy/Windows.Caddyfile']) {
    const content = await read(file);
    assert.match(content, /trusted_proxies_strict/, `${file} missing trusted_proxies_strict`);
    assert.match(
      content,
      /client_ip_headers CF-Connecting-IP/,
      `${file} missing CF-Connecting-IP client_ip_headers`,
    );
    assert.match(content, /read_header 10s/, `${file} missing Slowloris read_header timeout`);
    assert.match(content, /max_header_size 16KB/, `${file} missing max_header_size`);
    assert.match(content, /method TRACE TRACK CONNECT/, `${file} missing TRACE/TRACK/CONNECT block`);
    assert.match(content, /header_up X-Real-IP \{client_ip\}/, `${file} missing X-Real-IP propagation`);
    assert.match(
      content,
      /header_up X-Forwarded-For \{client_ip\}/,
      `${file} missing X-Forwarded-For normalization`,
    );
    assert.match(
      content,
      /header_up -CF-Connecting-IP/,
      `${file} should strip raw CF-Connecting-IP upstream`,
    );
    assert.match(content, /max_size 64KB/, `${file} missing 64KB API body cap`);
    assert.match(content, /max_size 16KB/, `${file} missing 16KB realtime body cap`);
    assert.match(content, /@litellm_allowed path \/v1\/models/, `${file} missing LiteLLM /v1 allowlist`);
    assert.match(content, /X-Content-Type-Options "nosniff"/, `${file} missing nosniff`);
    assert.match(content, /X-Frame-Options "DENY"/, `${file} missing XFO DENY`);
    assert.match(content, /Strict-Transport-Security/, `${file} missing HSTS`);
    assert.match(content, /Content-Security-Policy "default-src 'self'/, `${file} missing CSP`);
    assert.match(content, /-Server/, `${file} should strip Server header`);
    assert.match(content, /\/realtime\/internal/, `${file} missing /realtime/internal block`);
  }

  const webCaddy = await read('infra/caddy/Web.Caddyfile');
  assert.match(webCaddy, /admin off/);
  assert.match(webCaddy, /Content-Security-Policy "default-src 'self'/);
  assert.match(webCaddy, /X-Frame-Options "DENY"/);
});

test('Docker Compose configs enforce loopback dev bindings, network isolation, capability drops and Redis limits', async () => {
  const devCompose = await read('compose.yaml');
  for (const binding of [
    '127.0.0.1:${POSTGRES_HOST_PORT:-55432}:5432',
    '127.0.0.1:${REDIS_HOST_PORT:-6379}:6379',
    '127.0.0.1:${MOCK_UPSTREAM_HOST_PORT:-4010}:4010',
    '127.0.0.1:${LITELLM_HOST_PORT:-4000}:4000',
  ]) {
    assert(devCompose.includes(binding), `compose.yaml must bind ${binding} to loopback`);
  }
  assert.match(devCompose, /--maxmemory/);

  const prodCompose = await read('compose.production.yaml');
  assert.match(prodCompose, /app_internal:\s*\n\s*internal: true/);
  assert.match(prodCompose, /data_internal:\s*\n\s*internal: true/);
  assert.match(prodCompose, /cap_drop: \[ALL\]/);
  assert.match(prodCompose, /no-new-privileges:true/);
  assert.match(prodCompose, /read_only: true/);
  assert.match(prodCompose, /--maxmemory 256mb/);
  assert.match(prodCompose, /--rename-command FLUSHALL ""/);
  assert.match(prodCompose, /\$\{POSTGRES_PASSWORD:\?Set POSTGRES_PASSWORD\}/);
  assert.match(prodCompose, /\$\{INTERNAL_SECRET:\?Set INTERNAL_SECRET\}/);
  assert.match(prodCompose, /TRUST_PROXY:/);
  assert.match(prodCompose, /ALLOW_PRIVATE_UPSTREAM_URLS:/);
});

test('Tauri 2 desktop config enforces non-null CSP, prototype freeze, navigation guard and scoped capabilities', async () => {
  const tauriConf = JSON.parse(await read('apps/desktop/src-tauri/tauri.conf.json'));
  const sec = tauriConf.app.security;
  assert.equal(typeof sec.csp, 'string');
  assert(sec.csp.includes("default-src 'self'"));
  assert(sec.csp.includes("script-src 'self'"));
  assert(sec.csp.includes("object-src 'none'"));
  assert(sec.csp.includes("frame-ancestors 'none'"));
  assert.equal(sec.freezePrototype, true);
  assert.equal(sec.dangerousDisableAssetCspModification, false);
  assert.deepEqual(sec.capabilities, ['default']);
  assert.equal(tauriConf.app.windows[0].create, false);

  const cap = JSON.parse(await read('apps/desktop/src-tauri/capabilities/default.json'));
  assert.equal(cap.identifier, 'default');
  assert.deepEqual(cap.windows, ['main']);
  assert(!cap.permissions.includes('opener:default'), 'must not grant unrestricted opener:default');
  const openUrlPerm = cap.permissions.find(
    (p) => typeof p === 'object' && p.identifier === 'opener:allow-open-url',
  );
  assert(openUrlPerm, 'must explicitly scope opener:allow-open-url');
  assert(openUrlPerm.allow.every((entry) => entry.url.startsWith('https://')));

  const libRs = await read('apps/desktop/src-tauri/src/lib.rs');
  assert.match(libRs, /\.on_navigation\(/);
});

test('Windows supervisor and LiteLLM configs enforce timingSafeEqual, Redis lockdown and key redaction', async () => {
  const supervisor = await read('infra/deploy/windows-supervisor.mjs');
  assert.match(supervisor, /timingSafeEqual/);
  assert.match(supervisor, /--maxmemory/);
  assert.match(supervisor, /FLUSHALL/);
  assert.match(supervisor, /server\.headersTimeout/);

  const litellm = await read('infra/litellm/config.yaml');
  assert.match(litellm, /redact_user_api_key_info:\s*true/);
  assert.match(litellm, /num_retries:\s*0/);
});
