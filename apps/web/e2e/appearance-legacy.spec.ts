// Task 73 — e2e: legacy appearance junk written by an old client must normalize
// server-side; a real UI login then lands in the town with the cleaned look and
// the game HUD mounts (no silent stuck-art / stuck-auth states).
import { execSync } from 'node:child_process';
import { expect, test } from '@playwright/test';

const WEB = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:5173';
const API = 'http://127.0.0.1:8787';

test('legacy appearance junk normalizes and the real UI login enters the town', async ({ page }) => {
  test.setTimeout(60_000);
  const email = `t73e2e_${Date.now()}@cozy.test`;
  execSync(`docker exec cozy-compute-redis-1 redis-cli --raw SET "otp:register:${email}" 737373 EX 300`);
  const reg = await fetch(`${API}/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email,
      password: 'Passw0rd!73',
      displayName: `T73 ${Date.now() % 10000}`,
      otp: '737373',
    }),
  });
  expect(reg.status).toBe(200);
  const { token } = (await reg.json()) as { token: string };

  // An old client writes legacy junk: stale bespoke sword id, renamed tool,
  // dead slot key, top-level legacy sword/rod, and stale ownership claims.
  const put = await fetch(`${API}/me/profile`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({
      appearance: {
        skin: 3,
        hairStyle: 'long',
        hairColor: 2,
        baseTop: 0,
        sword: 'ancient',
        rod: 'wooden',
        lpc: {
          body: 'male',
          weapon: 'sword:ancient',
          tool: 'tools/tool_hammer_renamed_away',
          bodyPart: 'body/body',
          top: 'torso/shirts/torso_clothes_tunic',
        },
        lpcOwned: ['body/body', 'nope/dead/id'],
      },
    }),
  });
  expect(put.status).toBe(200);
  const after = (await (
    await fetch(`${API}/me`, { headers: { authorization: `Bearer ${token}` } })
  ).json()) as {
    appearance: {
      sword: string | null;
      rod: string | null;
      lpcOwned: string[];
      lpc: { weapon: string | null; tool: string | null; bodyPart: string | null; top: string | null };
    };
  };
  // Normalize: unknown/legacy ids fell back safely; owned clothing stays.
  expect(after.appearance.lpc.weapon).toBeNull(); // un-owned mapped sword cannot self-grant
  expect(after.appearance.lpc.tool).toBeNull();
  expect(after.appearance.lpc.bodyPart).toBeNull();
  expect(after.appearance.lpc.top).toBe('torso/shirts/torso_clothes_tunic');
  expect(after.appearance.sword).toBeNull();
  expect(after.appearance.rod).toBeNull();
  expect(after.appearance.lpcOwned).toEqual([]);

  // Task 73 supplement — a write carrying BOTH the legacy top-level sword and lpc.weapon must
  // store the two fields consistently (legacy sword wins, mapped through BESPOKE_SWORD_LPC).
  const both = await fetch(`${API}/me/profile`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ appearance: { sword: 'flame', lpc: { body: 'male', weapon: 'sword:ancient' } } }),
  });
  expect(both.status).toBe(200);
  const bothRead = (await (
    await fetch(`${API}/me`, { headers: { authorization: `Bearer ${token}` } })
  ).json()) as { appearance: { sword: string | null; lpc: { weapon: string | null } } };
  // The un-owned mapped saber cannot ride in (ownership gate) — the point is that the two
  // fields agree after normalization instead of the legacy value pinning stale art.
  expect(bothRead.appearance.lpc.weapon).toBe(
    bothRead.appearance.sword ? 'weapons/sword/weapon_sword_saber' : null,
  );
  expect(bothRead.appearance.lpc.weapon).toBeNull(); // no sword owned on this fresh account

  // The real UI login for this sanitized account lands in the town.
  await page.goto(WEB);
  await page.getByRole('tab', { name: 'Đăng nhập' }).click();
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill('Passw0rd!73');
  await page.getByRole('button', { name: 'Đăng nhập' }).last().click();
  await expect(page.locator('[data-screen="auth"]')).toBeHidden({ timeout: 15_000 });
  await expect(page.locator('.shell')).toBeVisible();
  expect(await page.locator('[data-auth-hero]').count()).toBe(0);
});
