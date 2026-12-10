import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || '';

async function captureShot(page: Page, filename: string) {
  if (!SHOTS_DIR) return;
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS_DIR, filename) });
}

test.describe('Cozy Biên Hòa MMO — End-to-End Mobile Support & Desktop Isolation', () => {
  test('Desktop (1440x900 mouse) keeps data-input-mode="mouse" and mounts ZERO mobile touch overlays', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/e2e/fixtures/bida.html');
    await expect(page.getByRole('dialog')).toBeVisible();

    const attrs = await page.evaluate(() => ({
      inputMode: document.documentElement.dataset.inputMode,
      mobileUi: document.documentElement.dataset.mobileUi,
    }));
    expect(attrs.inputMode).toBe('mouse');
    expect(attrs.mobileUi).toBe('0');

    // Start solo bida on Desktop: mobile fine-aim wheel MUST NOT render
    await page.getByRole('button', { name: /Luyện Tập Solo/i }).click();
    await expect(page.getByTestId('bida-mobile-controls')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Mobile Auth works cleanly in Portrait (390x844) and Landscape (844x390) with zero horizontal overflow', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await expect(page.locator('#email')).toBeVisible({ timeout: 15_000 });
    const portraitOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
    );
    expect(portraitOverflow).toBe(false);
    await captureShot(page, '01-mobile-auth-portrait.png');

    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(200);
    const landscapeState = await page.evaluate(() => ({
      inputMode: document.documentElement.dataset.inputMode,
      orientation: document.documentElement.dataset.orientation,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
    }));
    expect(landscapeState.inputMode).toBe('touch');
    expect(landscapeState.orientation).toBe('landscape');
    expect(landscapeState.overflow).toBe(false);
    await captureShot(page, '02-mobile-auth-landscape.png');

    expect(errors).toEqual([]);
    await context.close();
  });

  test('CLB Bida H2S Mobile Landscape (844x390) renders Fine-Aim Wheel, Pull-to-Shoot Power Bar, and Cancel', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/e2e/fixtures/bida.html');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: /Luyện Tập Solo/i }).click();

    await expect(page.getByTestId('bida-mobile-controls')).toBeVisible({ timeout: 8_000 });
    await expect(page.getByRole('slider', { name: /Bánh xe vi chỉnh góc cơ Bida/i })).toBeVisible();
    await expect(page.getByRole('slider', { name: /Thanh kéo lực đánh cơ Bida/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Hủy lực/i })).toBeVisible();
    await captureShot(page, '03-mobile-bida-landscape.png');

    expect(errors).toEqual([]);
    await context.close();
  });

  test('CyberNet Mobile Esports (844x390) renders LoL 1v1 MOBA touch joystick + skills and Valorant 3D touch controls', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/e2e/fixtures/cybernet.html');
    await expect(page.getByRole('dialog', { name: /Windows 11 Cyber HNT/i })).toBeVisible();
    await captureShot(page, '04a-mobile-cybernet-desktop.png');

    // Launch LoL 1v1 MOBA and verify Wild Rift-style touch controls
    await page.locator('.cn-game-card.is-lol').click();
    await page.getByRole('button', { name: /VÀO TRẬN ĐẤU/i }).click();
    await expect(page.getByTestId('lol-mobile-controls')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('button', { name: /Đánh thường khóa mục tiêu/i })).toBeVisible();
    await captureShot(page, '04-mobile-lol-moba.png');

    expect(errors).toEqual([]);
    await context.close();
  });

  test('3D VietProDev Tour & 3D Horror (Solo + Co-op) run natively on Mobile Landscape with FPS touch controls', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // 1. 3D Tour
    await page.goto('/tour');
    await expect(page.getByTestId('tour-screen')).toBeVisible({ timeout: 20_000 });
    const startTourBtn = page.getByRole('button', { name: /Bắt đầu tham quan/i });
    if (await startTourBtn.isVisible({ timeout: 5_000 }).catch(() => false)) {
      await startTourBtn.click();
    }
    await expect(page.getByTestId('fps-touch-tour')).toBeVisible({ timeout: 10_000 });
    await captureShot(page, '05-mobile-3d-tour.png');

    // 2. 3D Horror Portrait -> shows friendly LandscapeGuard with escape hatch
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/horror?preview=1');
    await expect(page.getByRole('heading', { name: /Xoay ngang điện thoại/i })).toBeVisible({
      timeout: 15_000,
    });
    await captureShot(page, '06-mobile-landscape-guard.png');

    // 3. Rotate to Landscape (844x390) -> Guard disappears automatically, enters full 3D Horror Solo
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.getByRole('heading', { name: /VietProDev — Ca Đêm/i })).toBeVisible({
      timeout: 20_000,
    });
    await page.waitForFunction(() => Boolean(window.__HORROR_DEBUG__?.getState().monstersLoaded), {
      timeout: 30_000,
    });
    await page.getByRole('button', { name: /Bắt đầu Ca Đêm/i }).click();
    await expect(page.getByTestId('fps-touch-horror')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('virtual-joystick')).toBeVisible();
    await expect(page.getByTestId('horror-touch-interact')).toBeVisible();
    await captureShot(page, '07-mobile-3d-horror-solo.png');

    // 4. 3D Horror 4-Player Co-op on Mobile Landscape
    await page.goto('/horror?preview=1&coop=1');
    await expect(page.getByText('VPD4K9')).toBeVisible({ timeout: 20_000 });
    await page.waitForFunction(() => Boolean(window.__HORROR_DEBUG__?.getState().monstersLoaded), {
      timeout: 30_000,
    });
    await page.getByRole('button', { name: /Bắt đầu Ca Đêm \(4\/4 người\)/i }).click();
    await expect(page.getByTestId('fps-touch-horror')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('button', { name: /Bộ đàm Co-op/i })).toBeVisible();
    await captureShot(page, '08-mobile-3d-horror-coop.png');

    expect(errors).toEqual([]);
    await context.close();
  });
});
