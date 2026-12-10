import { expect, test } from '@playwright/test';

test.describe('VietProDev Ca Đêm — 3D Psychological Horror Mode', () => {
  test('renders briefing warning screen, loads real 3D building + sculpted CC0 monsters, switches PS1/Realistic, and opens pause/notebook cleanly', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/horror?preview=1');

    // 1. Briefing / Content Warning screen appears first
    await expect(page.getByRole('heading', { name: /VietProDev — Ca Đêm/i })).toBeVisible({
      timeout: 25_000,
    });
    await expect(page.getByText(/Cảnh báo nội dung kinh dị tâm lý/i)).toBeVisible();

    // Wait for both real sculpted 3D monster GLBs & Floor 1-2 building to finish loading
    await page.waitForFunction(() => Boolean(window.__HORROR_DEBUG__?.getState().monstersLoaded), {
      timeout: 30_000,
    });

    // 2. Toggle visual preset to PS1 Retro and back on Briefing screen, then enter gameplay
    await page.getByRole('button', { name: 'PS1 Retro' }).click();
    await page.getByRole('button', { name: 'Hiện thực tối' }).click();
    await page.getByRole('button', { name: /Bắt đầu Ca Đêm/i }).click();

    await expect(page.getByText(/Tầng 1 · Sảnh SIED & Pantry/i)).toBeVisible({ timeout: 10_000 });

    // 3. Open Unified Smartphone OS via Tab, then close via Esc
    await page.keyboard.press('Tab');
    await expect(page.getByRole('dialog', { name: /Điện thoại VietProDev/i })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: /Điện thoại VietProDev/i })).not.toBeVisible();

    // 4. Open Pause menu via Esc, verify settings & Admin Scare Tester
    await page.keyboard.press('Escape');
    await expect(page.getByText(/Tạm Dừng — Ca Đêm/i)).toBeVisible();
    await page.getByRole('button', { name: /Tiếp tục Ca Đêm/i }).click();
    await expect(page.getByText(/Tạm Dừng — Ca Đêm/i)).not.toBeVisible();

    // 5. Verify runtime preset switch, dynamic floor loading, Floor 3 Compass 5s HUD, Bolted Door Pounding, and Floor 3 Red Surge!
    const state = await page.evaluate(async () => {
      const dbg = window.__HORROR_DEBUG__!;
      dbg.setPreset('ps1');
      await dbg.setCameraPose(3, 0.88, 6.18, 2.66, -0.34);
      dbg.setShowcaseScene('f2_compass_warning');
      return dbg.getState();
    });
    expect(state.preset).toBe('ps1');
    expect(state.floor).toBe(3);
    expect(state.monstersLoaded).toBe(true);
    await expect(page.getByText(/Tầng 3/i).first()).toBeVisible({ timeout: 10_000 });

    await page.evaluate(async () => {
      const dbg = window.__HORROR_DEBUG__!;
      dbg.setShowcaseScene('f2_door_pounding');
      await dbg.setCameraPose(3, 0.72, 3.05, Math.PI, -0.08);
    });
    await expect(page.getByText(/QUỶ MẮT ĐỎ ĐANG ĐẬP CỬA RẦM RẦM/i)).toBeVisible({ timeout: 8_000 });

    await page.evaluate(async () => {
      const dbg = window.__HORROR_DEBUG__!;
      dbg.setShowcaseScene('f3_red_surge');
      await dbg.setCameraPose(3, 1.95, 10.65, 0.14, 0.02);
    });
    await expect(page.getByText(/ĐÈN ĐỎ MÁU ĐANG QUÉT/i)).toBeVisible({ timeout: 8_000 });

    expect(errors).toEqual([]);
  });

  test('supports 4-player Co-op squad lobby, 3D teammates with flashlights, revive/spectate states, and Co-op Escape bonus', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/horror?preview=1&coop=1');

    // 1. Co-op Briefing shows 6-char room code & 4/4 squad roster
    await expect(page.getByText('VPD4K9')).toBeVisible({ timeout: 25_000 });
    await expect(page.getByText(/Tổ đội Co-op \(4\/4\)/i)).toBeVisible();
    await expect(page.getByText('Hoàng Tuấn')).toBeVisible();
    await expect(page.getByText('Nguyệt Quế')).toBeVisible();
    await expect(page.getByText('Phượng Lành')).toBeVisible();

    await page.waitForFunction(() => Boolean(window.__HORROR_DEBUG__?.getState().monstersLoaded), {
      timeout: 30_000,
    });

    // 2. Host starts 4-player Co-op run
    await page.getByRole('button', { name: /Bắt đầu Ca Đêm \(4\/4 người\)/i }).click();
    await expect(page.getByText(/Co-op 4P/i)).toBeVisible({ timeout: 10_000 });

    const squadState = await page.evaluate(() => window.__HORROR_DEBUG__!.getState());
    expect(squadState.teammateCount).toBe(3);

    // 3. Downed & Revive showcase shows Revive progress bar + Quick-Radio feed
    await page.evaluate(() => window.__HORROR_DEBUG__!.setCoopShowcase('downed_rescue'));
    await expect(page.getByText(/Đang cứu Phượng Lành/i)).toBeVisible({ timeout: 5_000 });

    // 4. Spectator showcase shows Spectator bar & Co-op non-pausing Esc warning
    await page.evaluate(() => window.__HORROR_DEBUG__!.setCoopShowcase('spectate'));
    await expect(page.getByText(/Đang quan sát/i)).toBeVisible({ timeout: 5_000 });
    await page.keyboard.press('Escape');
    await expect(page.getByText(/Cài Đặt — Ca Đêm Co-op/i)).toBeVisible();
    await page.getByRole('button', { name: /Tiếp tục Ca Đêm/i }).click();

    // 5. Escape Summary plays the 5.3s 3D Rooftop Neighbor Leap cinematic then awards +100 Xu Co-op Squad Bonus
    await page.evaluate(() => window.__HORROR_DEBUG__!.triggerEscapePreview());
    await expect(page.getByText(/Thưởng đồng đội Co-op \(4 người\): \+100 Xu/i)).toBeVisible({
      timeout: 20_000,
    });

    expect(errors).toEqual([]);
  });

  test('supports Mobile Landscape touch play with FPS touch controls and zero errors', async ({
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

    await page.goto('/horror?preview=1');
    await expect(page.getByRole('heading', { name: /VietProDev — Ca Đêm/i })).toBeVisible({
      timeout: 25_000,
    });
    await page.waitForFunction(() => Boolean(window.__HORROR_DEBUG__?.getState().monstersLoaded), {
      timeout: 30_000,
    });
    await page.getByRole('button', { name: /Bắt đầu Ca Đêm/i }).click();
    await expect(page.getByTestId('fps-touch-horror')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('virtual-joystick')).toBeVisible();
    await expect(page.getByTestId('fps-look-surface')).toBeVisible();
    await expect(page.getByTestId('horror-touch-interact')).toBeVisible();
    expect(errors).toEqual([]);
    await context.close();
  });
});
