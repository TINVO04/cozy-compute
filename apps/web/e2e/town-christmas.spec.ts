import type { Game, GameObjects } from 'phaser';
import { expect, test } from '@playwright/test';

interface TownWindow {
  townPreview: Game;
  townUi: {
    getState: () => {
      setTownConcept: (c: 'none' | 'christmas') => void;
      setWeatherOverride: (o: { solarHour?: number | null } | null) => void;
      triggerSantaFlyby: (at?: number) => void;
    };
  };
}

test('Christmas town concept renders full-map decor, Santa reindeer sleigh, and live ON/OFF toggle', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/e2e/fixtures/town.html?concept=christmas&hour=10.5');
  await expect(page.locator('canvas')).toBeVisible();
  await page.waitForFunction(() => {
    const game = (window as unknown as TownWindow).townPreview;
    return game?.scene.isActive('town');
  });

  // 1. Verify full Christmas assets exist & are visible
  const xmasState = await page.evaluate(() => {
    const win = window as unknown as TownWindow;
    const scene = win.townPreview.scene.getScene('town');
    scene.cameras.main.centerOn(768, 490);
    const heroTree = scene.children.getByName('xmas:hero-tree') as GameObjects.Image | null;
    const arch = scene.children.getByName('xmas:arch') as GameObjects.Image | null;
    const ground = scene.children.getByName('xmas:ground') as GameObjects.Image | null;
    const bldCafe = scene.children.getByName('xmas:bld:cafe') as GameObjects.Image | null;
    const bldDntu = scene.children.getByName('xmas:bld:dntu') as GameObjects.Image | null;
    const snowman = scene.children.getByName('xmas:snowman:0') as GameObjects.Image | null;
    const santaTex = [0, 1, 2, 3].every((f) => scene.textures.exists(`xmas:santa:${f}`));
    return {
      heroTreeVisible: Boolean(heroTree?.visible),
      archVisible: Boolean(arch?.visible),
      groundVisible: Boolean(ground?.visible),
      bldCafeVisible: Boolean(bldCafe?.visible),
      bldDntuVisible: Boolean(bldDntu?.visible),
      snowmanVisible: Boolean(snowman?.visible),
      santaTex,
    };
  });

  expect(xmasState).toEqual({
    heroTreeVisible: true,
    archVisible: true,
    groundVisible: true,
    bldCafeVisible: true,
    bldDntuVisible: true,
    snowmanVisible: true,
    santaTex: true,
  });

  // Wait a few frames for snowflakes & lights to render cleanly
  await page.waitForTimeout(350);
  if (process.env.E2E_SHOTS_DIR) {
    await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/town-christmas-day-plaza.png` });
  }

  // 2. Capture North Boulevard panorama (all snow-capped buildings + street garlands)
  await page.evaluate(() => {
    const win = window as unknown as TownWindow;
    const scene = win.townPreview.scene.getScene('town');
    scene.cameras.main.centerOn(768, 250);
  });
  await page.waitForTimeout(250);
  if (process.env.E2E_SHOTS_DIR) {
    await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/town-christmas-north-avenue.png` });
  }

  // 3. Capture East District & Cầu Hóa An Bridge (Tiệm Bác Ba, Cầu Hóa An lights, Võ Đường pagoda)
  await page.evaluate(() => {
    const win = window as unknown as TownWindow;
    const scene = win.townPreview.scene.getScene('town');
    scene.cameras.main.centerOn(1190, 680);
  });
  await page.waitForTimeout(250);
  if (process.env.E2E_SHOTS_DIR) {
    await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/town-christmas-south-bridge.png` });
  }

  // 3b. Capture Full-Town Bird's-Eye Panorama (all 11 buildings + Plaza + River + Bridge)
  await page.evaluate(() => {
    const win = window as unknown as TownWindow;
    const scene = win.townPreview.scene.getScene('town');
    scene.cameras.main.setZoom(1);
    scene.cameras.main.centerOn(768, 512);
  });
  await page.waitForTimeout(250);
  if (process.env.E2E_SHOTS_DIR) {
    await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/town-christmas-overview.png` });
  }
  await page.evaluate(() => {
    const win = window as unknown as TownWindow;
    const scene = win.townPreview.scene.getScene('town');
    scene.cameras.main.setZoom(3);
  });

  // 4. Switch live to Magical Christmas Night (21:30) + Santa Claus Riding 4 Reindeer Sleigh!
  const santaVisible = await page.evaluate(() => {
    const win = window as unknown as TownWindow;
    win.townUi.getState().setWeatherOverride({ solarHour: 21.5 });
    const scene = win.townPreview.scene.getScene('town') as unknown as {
      cameras: { main: { centerOn: (x: number, y: number) => void } };
      children: { getByName: (n: string) => GameObjects.Image | null };
      getChristmasController?: () => { snapSantaAt: (x: number, y: number, dir?: 1 | -1) => void } | null;
    };
    scene.cameras.main.centerOn(768, 445);
    scene.getChristmasController?.()?.snapSantaAt(770, 392, 1);
    return Boolean(scene.children.getByName('xmas:santa-sleigh')?.visible);
  });
  expect(santaVisible).toBe(true);
  // Let ambient night lighting settle smoothly for the night postcard shot
  await page.waitForTimeout(1600);
  // Re-snap Santa right over the Plaza so Santa, 4 Reindeer, Callout & Giant Tree are all framed cleanly!
  await page.evaluate(() => {
    const win = window as unknown as TownWindow;
    const scene = win.townPreview.scene.getScene('town') as unknown as {
      getChristmasController?: () => { snapSantaAt: (x: number, y: number, dir?: 1 | -1) => void } | null;
    };
    scene.getChristmasController?.()?.snapSantaAt(772, 392, 1);
  });
  await page.waitForTimeout(150);
  if (process.env.E2E_SHOTS_DIR) {
    await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/town-christmas-night-santa.png` });
  }

  // 5. Toggle OFF live (`concept = 'none'`) back to Daytime — zero reload, all Noel decor hides cleanly!
  await page.evaluate(() => {
    const win = window as unknown as TownWindow;
    win.townUi.getState().setWeatherOverride({ solarHour: 10.5 });
    win.townUi.getState().setTownConcept('none');
    const scene = win.townPreview.scene.getScene('town');
    scene.cameras.main.centerOn(768, 490);
  });
  await page.waitForTimeout(1400);

  const offState = await page.evaluate(() => {
    const win = window as unknown as TownWindow;
    const scene = win.townPreview.scene.getScene('town');
    const heroTree = scene.children.getByName('xmas:hero-tree') as GameObjects.Image | null;
    const santa = scene.children.getByName('xmas:santa-sleigh') as GameObjects.Image | null;
    const fountain = scene.children.getByName('prop:fountain:24:17') as GameObjects.Image | null;
    return {
      heroTreeVisible: Boolean(heroTree?.visible),
      santaVisible: Boolean(santa?.visible),
      fountainVisible: Boolean(fountain?.visible),
    };
  });
  expect(offState).toEqual({
    heroTreeVisible: false,
    santaVisible: false,
    fountainVisible: true,
  });

  if (process.env.E2E_SHOTS_DIR) {
    await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/town-normal-before.png` });
  }

  // 6. Toggle back ON live (`concept = 'christmas'`) — verify clean restoration!
  await page.evaluate(() => {
    const win = window as unknown as TownWindow;
    win.townUi.getState().setTownConcept('christmas');
  });
  await page.waitForTimeout(200);
  const backOn = await page.evaluate(() => {
    const win = window as unknown as TownWindow;
    const scene = win.townPreview.scene.getScene('town');
    return Boolean((scene.children.getByName('xmas:hero-tree') as GameObjects.Image | null)?.visible);
  });
  expect(backOn).toBe(true);
  expect(errors).toEqual([]);
});

test('Admin Christmas control card toggles concept ON/OFF and calls Santa flyby cleanly', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  let currentConcept: 'christmas' | 'none' = 'christmas';
  await page.route('**/world/weather', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        city: 'Biên Hòa, Đồng Nai',
        timeString: '21:30',
        secondsString: '21:30:00',
        solarHour: 21.5,
        timePhase: 'night',
        phaseLabelVi: 'Buổi tối / Đêm',
        temperatureC: 25,
        condition: 'clear',
        conditionLabelVi: 'Trời quang / Nắng đẹp',
        windSpeedKmh: 12,
        windDirectionDeg: 180,
        precipitationMm: 0,
        cloudCoverPct: 15,
        isOverridden: true,
        timeFrozen: true,
        townConcept: currentConcept,
      }),
    });
  });

  await page.route('**/admin/world-concept', async (route) => {
    const body = route.request().postDataJSON() as {
      townConcept?: 'christmas' | 'none';
      triggerSanta?: boolean;
    };
    if (body.townConcept) currentConcept = body.townConcept;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        city: 'Biên Hòa, Đồng Nai',
        timeString: '21:30',
        secondsString: '21:30:00',
        solarHour: 21.5,
        timePhase: 'night',
        phaseLabelVi: 'Buổi tối / Đêm',
        temperatureC: 25,
        condition: 'clear',
        conditionLabelVi: 'Trời quang / Nắng đẹp',
        windSpeedKmh: 12,
        windDirectionDeg: 180,
        precipitationMm: 0,
        cloudCoverPct: 15,
        isOverridden: true,
        timeFrozen: true,
        townConcept: currentConcept,
        ...(body.triggerSanta ? { santaFlybyAt: Date.now() } : {}),
      }),
    });
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/e2e/fixtures/admin-christmas.html');
  await page.waitForFunction(() => {
    const game = (window as unknown as TownWindow).townPreview;
    return game?.scene.isActive('town');
  });

  const toggleBtn = page.getByRole('switch');
  await expect(toggleBtn).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('ĐANG BẬT · NOEL TOÀN MAP')).toBeVisible();

  await page.waitForTimeout(450);
  if (process.env.E2E_SHOTS_DIR) {
    await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/admin-christmas-modal.png` });
  }

  // Click toggle OFF -> updates state & hides Christmas live
  await toggleBtn.click();
  await expect(toggleBtn).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByText('ĐANG TẮT · MAP THƯỜNG')).toBeVisible();

  // Click Call Santa button -> re-enables Christmas & triggers Santa flight!
  await page.getByRole('button', { name: /Gọi Ông Già Noel bay ngay/i }).click();
  await expect(toggleBtn).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('ĐANG BẬT · NOEL TOÀN MAP')).toBeVisible();
  expect(errors).toEqual([]);
});
