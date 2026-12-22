import { chromium, expect, test } from '@playwright/test';

// Full LPC pack is gitignored scratch art under output/lpc-full/; run the local art server
// (node tools/character-preview.mjs) or the Vite dev server, then set LPC_PREVIEW_URL.
test('LPC creator: catalog, layers, facings, keyboard and responsive layout', async () => {
  test.skip(!process.env.LPC_PREVIEW_URL, 'Set LPC_PREVIEW_URL to the running character creator.');
  const browser = await chromium.launch({ channel: 'msedge' });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(process.env.LPC_PREVIEW_URL!);
    await expect(page.locator('#status')).toContainText('Đã tải');
    await expect(page.locator('#count')).toHaveText('657');
    await expect(page.locator('.slot')).toHaveCount(15);
    await expect(page.locator('canvas#preview')).toBeVisible();
    await expect(page.locator('#facings canvas')).toHaveCount(4);
    await expect(page.locator('#play')).toBeEnabled();
    await expect(page.locator('#save')).toBeVisible();

    // Paid cosmetics are visibly locked (free/basic items are not).
    await expect(page.locator('select[data-slot="dress"] option.locked').first()).toBeAttached();
    await expect(
      page.locator('select[data-slot="hair"] option[value="hair/short/hair_plain"]'),
    ).not.toHaveClass(/locked/);

    // Exact integer scale: the backing canvas keeps a fixed pixel grid (no CSS stretching).
    expect(await page.locator('canvas#preview').evaluate((c) => (c as HTMLCanvasElement).width)).toBe(320);

    // Layer pickers: switch hair style, add a dress, then reset to defaults.
    await page.locator('select[data-slot="hair"]').selectOption({ label: 'Long' });
    await expect(page.locator('select[data-slot="hair"]')).toHaveValue(/hair\/long/);
    const kimono = await page
      .locator('select[data-slot="dress"] option', { hasText: 'Kimono' })
      .first()
      .getAttribute('value');
    await page.locator('select[data-slot="dress"]').selectOption(kimono!);
    await expect(page.locator('select[data-slot="dress"]')).toHaveValue(/dress_kimono/);
    await page.click('#reset');
    await expect(page.locator('select[data-slot="hair"]')).toHaveValue('hair/short/hair_plain');

    // Keyboard previews facings.
    await page.locator('canvas#preview').focus();
    await page.keyboard.press('a');
    await expect(page.locator('#info')).toContainText('hướng left');
    await page.keyboard.press('d');
    await expect(page.locator('#info')).toContainText('hướng right');

    // Deterministic animation stepping.
    await page.click('#step');
    await expect(page.locator('#info')).toContainText('đã dừng');
    await expect(page.locator('#play')).toHaveText('Phát chuyển động');

    // Randomize and character code never break the page.
    await page.click('#random');
    await page.click('#copy');
    await expect(page.locator('#share')).toContainText('Mã nhân vật');

    // Saving without a signed-in session explains what to do instead of failing silently.
    await page.click('#save');
    await expect(page.locator('#saveStatus')).toContainText('chưa đăng nhập');

    for (const [width, height] of [
      [1280, 900],
      [1920, 1080],
      [1440, 900],
      [390, 844],
    ]) {
      await page.setViewportSize({ width: width!, height: height! });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        .toBe(true);
    }
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});
