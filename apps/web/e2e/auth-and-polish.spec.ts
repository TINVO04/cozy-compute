import { expect, test } from '@playwright/test';

test('auth screen renders animated riverside scene with zero clipping, zero overflow, and zero AI quota copy across desktop and mobile', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));

  // 1. Desktop viewport (1280x720) — matches the user's screenshot viewport
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await expect(page.locator('main.auth')).toBeVisible();
  await expect(page.locator('form.auth-form')).toBeVisible();

  const authText = await page.locator('main.auth').innerText();
  expect(authText).not.toMatch(/hạn mức AI|khóa API|Tín dụng AI|API AI/i);

  const heading = page.locator('.auth-copy h1');
  await expect(heading).toBeVisible();
  const headingBox = await heading.boundingBox();
  expect(headingBox).not.toBeNull();
  expect(headingBox!.x).toBeGreaterThanOrEqual(20);
  expect(headingBox!.x + headingBox!.width).toBeLessThanOrEqual(1280);

  const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(desktopOverflow).toBe(false);

  // Switch between Sign in and Register tabs + toggle password visibility
  await page.getByRole('tab', { name: 'Đăng nhập' }).click();
  await expect(page.locator('#email')).toBeVisible();
  await expect(page.locator('#password')).toHaveAttribute('type', 'password');
  const toggleBtn = page.getByRole('button', { name: /Hiện mật khẩu/i });
  await expect(toggleBtn).toBeVisible();
  await toggleBtn.click();
  await expect(page.locator('#password')).toHaveAttribute('type', 'text');

  if (process.env.E2E_SHOTS_DIR) {
    await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/auth-desktop-1280x720.png` });
  }

  await page.getByRole('tab', { name: 'Tạo tài khoản' }).click();
  await expect(page.locator('#name')).toBeVisible();
  await page.waitForTimeout(260);
  if (process.env.E2E_SHOTS_DIR) {
    await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/auth-register-1280x720.png` });
  }

  // 2. Mobile viewport (375x667)
  await page.setViewportSize({ width: 375, height: 667 });
  await page.waitForTimeout(150);
  const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(mobileOverflow).toBe(false);
  const formBox = await page.locator('form.auth-form').boundingBox();
  expect(formBox).not.toBeNull();
  expect(formBox!.x).toBeGreaterThanOrEqual(8);
  expect(formBox!.x + formBox!.width).toBeLessThanOrEqual(375);

  if (process.env.E2E_SHOTS_DIR) {
    await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/auth-mobile-375x667.png`, fullPage: true });
  }
  expect(pageErrors).toEqual([]);
});
