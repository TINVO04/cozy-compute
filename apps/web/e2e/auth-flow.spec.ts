// Task 70: real-UI auth flow regression — register/login must always transition
// into the town screen, and every failure must show a visible error message.
// Probes must distinguish the game canvas from the AuthScreen's decorative
// HeroArt canvas (the false-positive that caused the Task 68/70 QA confusion).
import { execSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';

const WEB = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:5173';
const API = 'http://127.0.0.1:8787';

/** Read a register OTP from the dev redis container (no SMTP in this environment). */
function readDevOtp(email: string): string | null {
  try {
    const otp = execSync(`docker exec cozy-compute-redis-1 redis-cli --raw GET "otp:register:${email}"`, {
      encoding: 'utf8',
    }).trim();
    return /^\d{6}$/.test(otp) ? otp : null;
  } catch {
    return null;
  }
}

async function isInTown(page: Page): Promise<boolean> {
  return page.evaluate(() =>
    Boolean(
      document.querySelector('[data-screen="game"], .shell') &&
      !document.querySelector('[data-screen="auth"]'),
    ),
  );
}

test.describe('auth flow (real API)', () => {
  test('register through the UI enters the town', async ({ page }) => {
    const email = `t70e2e_${Date.now()}@cozy.test`;
    await page.goto(WEB);
    await page.getByRole('tab', { name: 'Tạo tài khoản' }).click();
    await page.locator('#name').fill(`E2E ${Date.now() % 10000}`);
    await page.locator('#email').fill(email);
    await page.locator('#password').fill('Passw0rd!70');
    await page.getByRole('button', { name: /Tạo tài khoản và vào thị trấn/ }).click();
    // First submit sends the OTP (visible error is intentionally suppressed for
    // email_delivery_failed — the dev mailer stores the code in redis instead).
    const devOtp = readDevOtp(email);
    expect(devOtp, 'dev redis must hold the OTP').toBeTruthy();
    await page.locator('#otp').fill(devOtp!);
    await page.getByRole('button', { name: /Tạo tài khoản và vào thị trấn/ }).click();
    await expect(page.locator('[data-screen="auth"]')).toBeHidden({ timeout: 15_000 });
    expect(await isInTown(page)).toBe(true);
  });

  test('login with wrong password shows a visible error and stays on auth', async ({ page }) => {
    await page.goto(WEB);
    await page.getByRole('tab', { name: 'Đăng nhập' }).click();
    await page.locator('input[type=email]').fill(`t70e2e_missing_${Date.now()}@cozy.test`);
    await page.locator('input[type=password]').fill('WrongPassword!1');
    await page.getByRole('button', { name: 'Đăng nhập' }).last().click();
    await expect(page.getByText(/Email or password is incorrect|không đúng/i)).toBeVisible();
    expect(await isInTown(page)).toBe(false);
  });

  test('login with valid credentials enters the town and the auth overlay unmounts', async ({ page }) => {
    const email = `t70e2e_login_${Date.now()}@cozy.test`;
    // Create the account directly through the API (OTP is stored in redis).
    execSync(`docker exec cozy-compute-redis-1 redis-cli --raw SET "otp:register:${email}" 424242 EX 300`);
    const res = await fetch(`${API}/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'Passw0rd!70',
        displayName: `E2E L ${Date.now() % 10000}`,
        otp: '424242',
      }),
    });
    expect(res.status).toBe(200);
    await page.goto(WEB);
    await page.getByRole('tab', { name: 'Đăng nhập' }).click();
    await page.locator('input[type=email]').fill(email);
    await page.locator('input[type=password]').fill('Passw0rd!70');
    await page.getByRole('button', { name: 'Đăng nhập' }).last().click();
    await expect(page.locator('[data-screen="auth"]')).toBeHidden({ timeout: 15_000 });
    expect(await isInTown(page)).toBe(true);
    // The decorative hero canvas must be gone (QA canvas probes stay accurate).
    expect(await page.locator('[data-auth-hero]').count()).toBe(0);
  });
});
