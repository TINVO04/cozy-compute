import { execFileSync } from 'node:child_process';
import type { Page } from '@playwright/test';

/** The API these tests talk to, and the Redis behind it. By default the ones of `pnpm dev`. */
export const API = process.env.E2E_API_URL ?? 'http://127.0.0.1:8787';
/** The ports the app under test calls, for the tests that answer in place of the servers. */
export const API_PORT = new URL(API).port;
export const ROOMS_PORT = process.env.E2E_ROOMS_PORT ?? '2567';
const REDIS = process.env.E2E_REDIS_CONTAINER ?? 'cozy-compute-redis-1';
const REDIS_DB = process.env.E2E_REDIS_DB ?? '0';
const CODE = '424242';

/** The API only keeps a hash of the code it mails, so a test puts one of its own there instead. */
export function plantCode(email: string): string {
  execFileSync('docker', [
    ...['exec', REDIS, 'redis-cli', '-n', REDIS_DB],
    ...['SET', `otp:register:${email.toLowerCase()}`, CODE, 'EX', '300'],
  ]);
  return CODE;
}

export async function needsCode(): Promise<boolean> {
  const config = (await (await fetch(`${API}/auth/config`)).json()) as {
    emailVerificationRequired?: boolean;
  };
  return config.emailVerificationRequired !== false;
}

/** Makes an account through the sign-up form, with or without a mailed code, whichever the API asks for. */
export async function signUp(
  page: Page,
  web: string,
  who: { email: string; password: string; name: string },
) {
  const coded = await needsCode();
  await page.goto(web);
  await page.getByRole('tab', { name: 'Tạo tài khoản' }).click();
  await page.locator('#name').fill(who.name);
  await page.locator('#email').fill(who.email);
  await page.locator('#password').fill(who.password);
  if (coded) await page.locator('#otp').fill(plantCode(who.email));
  await page.locator('form button[type=submit]').click();
}
