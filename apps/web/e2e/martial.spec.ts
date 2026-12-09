import path from 'node:path';
import { expect, test } from '@playwright/test';

test('martial hall renders, accepts hotkeys, traps dialog focus and scales', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/e2e/fixtures/martial.html');
    await expect(page.locator('canvas')).toBeVisible();
    await expect(page.getByText('Thể lực 84/100')).toBeVisible();
    await page.keyboard.press('2');
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { martialActions: unknown[] }).martialActions))
      .toContainEqual({ type: 'martial:action', msg: { action: 'cast', skill: 'wave' } });
    await page.getByRole('button', { name: 'Võ đường [E]', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Đóng võ đường' })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(page.getByRole('button', { name: 'Mời tỷ thí' })).toBeFocused();
    await page.getByRole('button', { name: 'Mời tỷ thí' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Võ đường [E]', exact: true })).toBeFocused();

    // Verify martial hotbar collapse/expand toggle
    await expect(page.locator('.martial-skills')).toBeVisible();
    await page.getByRole('button', { name: 'Thu gọn danh sách chiêu' }).click();
    await expect(page.locator('.martial-skills')).toBeHidden();
    await page.keyboard.press('h');
    await expect(page.locator('.martial-skills')).toBeVisible();

    if (viewport.width === 1440) {
      await page.evaluate(() => (window as unknown as { martialEffect(): void }).martialEffect());
      await page.screenshot({ path: '../../output/martial-hall-verified.png' });
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  expect(errors).toEqual([]);
});

test('eight sword animations finish cleanly with a bounded effect pool', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/e2e/fixtures/martial.html');
  await expect(page.getByText('Thể lực 84/100')).toBeVisible();
  await expect(page.locator('.martial-skills button')).toHaveCount(8);
  const shotsDir = process.env.E2E_SHOTS_DIR;
  for (const skill of ['slash', 'wave', 'spin', 'guard', 'bolt', 'rain', 'step', 'heal']) {
    await page.evaluate(
      (skill) => (window as unknown as { martialEffect(id: string): void }).martialEffect(skill),
      skill,
    );
    // Capture the actual time-dependent summon stage, then the release stage.
    if (skill === 'rain' || skill === 'spin') {
      await page.waitForTimeout(skill === 'rain' ? 650 : 280);
      await page.screenshot({ path: '../../output/martial-' + skill + '-summon.png' });
      if (shotsDir) {
        await page.waitForTimeout(skill === 'rain' ? 420 : 320);
        await page.screenshot({ path: path.join(shotsDir, 'martial-' + skill + '-cast.png') });
      }
    } else if (shotsDir && (skill === 'bolt' || skill === 'guard' || skill === 'wave' || skill === 'heal')) {
      await page.waitForTimeout(skill === 'bolt' ? 760 : skill === 'wave' ? 640 : 280);
      await page.screenshot({ path: path.join(shotsDir, 'martial-' + skill + '-cast.png') });
    }
    await page.waitForTimeout(1600);
  }
  const live = await page.evaluate(() => {
    const scene = (
      window as unknown as { martialScene: { children: { list: { type: string; visible: boolean }[] } } }
    ).martialScene;
    return scene.children.list.filter((o) => o.type === 'Graphics' && o.visible).length;
  });
  expect(live).toBeLessThan(12);
  expect(errors).toEqual([]);
  await page.screenshot({ path: '../../output/martial-hall-v2.png' });
});

test('allows switching skill keybinds to QWERASD and custom keys without breaking dialog', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shotsDir = process.env.E2E_SHOTS_DIR;

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/e2e/fixtures/martial.html');
  await expect(page.getByText('Thể lực 84/100')).toBeVisible();

  await page.getByRole('button', { name: 'Sửa phím chiêu' }).click();
  await expect(page.getByRole('dialog', { name: 'Tùy chỉnh phím dùng chiêu' })).toBeVisible();
  if (shotsDir) {
    await page.screenshot({ path: path.join(shotsDir, 'martial-keybind-modal.png') });
  }

  await page.getByRole('button', { name: 'Q W E R A S D F (Chuột phải)' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  const kbdTexts = await page.locator('.martial-skills kbd').allInnerTexts();
  expect(kbdTexts).toEqual(['Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F']);
  await expect(page.getByRole('button', { name: 'Võ đường', exact: true })).toBeVisible();
  if (shotsDir) {
    await page.screenshot({ path: path.join(shotsDir, 'martial-qwerasd-hud.png') });
  }

  await page.evaluate(() => {
    (window as unknown as { martialActions: unknown[] }).martialActions.length = 0;
  });
  await page.keyboard.press('q');
  await page.keyboard.press('e');
  await page.keyboard.press('d');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { martialActions: unknown[] }).martialActions))
    .toEqual([
      { type: 'martial:action', msg: { action: 'cast', skill: 'slash' } },
      { type: 'martial:action', msg: { action: 'cast', skill: 'spin' } },
      { type: 'martial:action', msg: { action: 'cast', skill: 'step' } },
    ]);

  await page.getByRole('button', { name: 'Sửa phím chiêu' }).click();
  await page.getByRole('button', { name: 'Đổi phím chiêu Kiếm khí, hiện tại W' }).click();
  await page.keyboard.press('z');
  await expect(page.getByRole('button', { name: 'Đổi phím chiêu Kiếm khí, hiện tại Z' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('z');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { martialActions: unknown[] }).martialActions))
    .toContainEqual({ type: 'martial:action', msg: { action: 'cast', skill: 'wave' } });

  await page.getByRole('button', { name: 'Sửa phím chiêu' }).click();
  await page.getByRole('button', { name: 'Mặc định (1–8)' }).click();
  await page.keyboard.press('Escape');
  expect(await page.locator('.martial-skills kbd').allInnerTexts()).toEqual([
    '1',
    '2',
    '3',
    '4',
    '5',
    '6',
    '7',
    '8',
  ]);
  expect(errors).toEqual([]);
});
