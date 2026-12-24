import { expect, test } from '@playwright/test';
import { API_PORT, ROOMS_PORT } from './sign-up';

type CrowdMetrics = {
  samples: number;
  avgFrameMs: number;
  p95FrameMs: number;
  totalTweens: number;
  activeTweens: number;
  pausedTweens: number;
  hiddenContainers: number;
  sharedVfxTextures: boolean;
  summary: {
    visiblePeers: number;
    fullVfxPeers: number;
    litePeers: number;
    offscreenPeers: number;
    maxFullPeers: number;
    emaFrameMs: number;
    allowRemoteDust: boolean;
  } | null;
};

type CrowdWindow = {
  crowdHarness?: {
    setQuality: (q: 'auto' | 'high' | 'performance') => void;
    setRain: (heavy: boolean) => void;
    resetSamples: () => void;
    metrics: () => CrowdMetrics;
  };
};

test('60-player town crowd enforces frustum culling, adaptive LOD, batched VFX, and tween pausing', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/e2e/fixtures/crowd.html');
  await page.waitForFunction(() => Boolean((window as unknown as CrowdWindow).crowdHarness));

  // 1) Auto mode (daylight, 60 peers)
  await page.evaluate(() => (window as unknown as CrowdWindow).crowdHarness!.setRain(false));
  await page.waitForTimeout(1400);
  const autoMetrics = await page.evaluate(() => (window as unknown as CrowdWindow).crowdHarness!.metrics());
  console.log('CROWD_60P_AUTO:', JSON.stringify(autoMetrics));

  expect(autoMetrics.sharedVfxTextures).toBe(true);
  expect(autoMetrics.summary).not.toBeNull();
  expect(autoMetrics.summary!.offscreenPeers).toBeGreaterThan(0);
  expect(autoMetrics.hiddenContainers).toBe(autoMetrics.summary!.offscreenPeers);
  expect(autoMetrics.summary!.fullVfxPeers).toBeLessThanOrEqual(14);
  expect(autoMetrics.summary!.litePeers).toBeGreaterThan(0);
  expect(autoMetrics.pausedTweens).toBeGreaterThan(0);

  if (process.env.E2E_SHOTS_DIR) {
    await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/crowd-60p-auto.png` });
  }

  // 2) Performance mode + heavy thunderstorm at night (verifies batched rain + headlight + tighter LOD)
  await page.evaluate(() => {
    const h = (window as unknown as CrowdWindow).crowdHarness!;
    h.setQuality('performance');
    h.setRain(true);
  });
  await page.waitForTimeout(1400);
  const perfMetrics = await page.evaluate(() => (window as unknown as CrowdWindow).crowdHarness!.metrics());
  console.log('CROWD_60P_PERF_STORM:', JSON.stringify(perfMetrics));

  expect(perfMetrics.summary!.fullVfxPeers).toBeLessThanOrEqual(4);
  expect(perfMetrics.summary!.allowRemoteDust).toBe(false);
  expect(perfMetrics.pausedTweens).toBeGreaterThanOrEqual(autoMetrics.pausedTweens);

  if (process.env.E2E_SHOTS_DIR) {
    await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/crowd-60p-perf-storm.png` });
  }

  expect(errors).toEqual([]);
});

test('TopBar account menu switches Graphics Quality (Tự động / Siêu mượt / Cao) and persists cleanly', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));

  const nowIso = new Date().toISOString();
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url());
    const p = u.pathname;
    if (
      (u.hostname === '127.0.0.1' || u.hostname === 'localhost') &&
      u.port !== API_PORT &&
      u.port !== ROOMS_PORT &&
      !p.startsWith('/api/')
    ) {
      return route.continue();
    }
    const json = (body: unknown) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify(body),
      });
    if (p.endsWith('/me')) {
      return json({
        id: 'u_perf_1',
        email: 'bao.bienhoa@cozy.vn',
        role: 'player',
        emailVerified: true,
        displayName: 'Bảo Biên Hòa',
        statusText: 'Test đồ họa siêu mượt!',
        title: 'Cư Dân Biên Hòa',
        createdAt: nowIso,
        balances: { coin: 48520, fame: 1240, aiCreditCents: 0 },
        appearance: {
          skin: 1,
          hairStyle: 'spiky',
          hairColor: 2,
          baseTop: 3,
          hat: 'cone:#ef7a3a',
          top: 'hoodie:#6366f1',
          back: 'wings_angel:#ffffff',
          vehicle: 'car_ferrari_f40',
        },
        onboarding: { completed: true, reward: { coin: 0, fame: 0 }, steps: [] },
      });
    }
    if (p.endsWith('/world/weather') || p.includes('/weather')) {
      return json({
        condition: 'partly_cloudy',
        conditionLabelVi: 'Nắng nhẹ',
        temperatureC: 30,
        humidity: 68,
        windSpeedKmh: 9,
        solarHour: 9.0,
        timeString: '09:00',
        secondsString: '09:00:00',
        timePhase: 'morning',
        phaseLabelVi: 'Buổi sáng',
        isOverridden: false,
        timeFrozen: true,
        updatedAt: nowIso,
      });
    }
    if (p.endsWith('/daily'))
      return json({
        serverDate: nowIso.slice(0, 10),
        activityPoints: 40,
        quests: [],
        chests: [],
        streakMilestones: [],
        streak: 3,
      });
    if (p.endsWith('/events'))
      return json({ serverTime: nowIso, current: null, next: null, rules: [], rewards: {} });
    if (p.endsWith('/friends')) return json({ friends: [], incoming: [], outgoing: [], blocked: [] });
    if (p.endsWith('/backpack/fish') || p.endsWith('/shop') || p.endsWith('/apartments')) return json([]);
    if (p.endsWith('/activities/fishing/journal') || p.endsWith('/activities/fishing/species'))
      return json([]);
    if (p.endsWith('/resident'))
      return json({
        streak: 0,
        lastClaimedAt: null,
        canClaim: false,
        nextRewardCoin: 50,
        titles: [],
        activeTitle: null,
      });
    if (u.port === ROOMS_PORT) return route.abort();
    if (u.port === API_PORT || p.startsWith('/api/')) return json({});
    return route.continue();
  });

  await page.addInitScript(() => {
    localStorage.setItem('cozy.session', 'perf-e2e-token');
    localStorage.setItem('cozy.last_email', 'bao.bienhoa@cozy.vn');
    localStorage.removeItem('cozy.graphics_quality');
  });

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.topbar', { timeout: 15_000 });
  await page.waitForTimeout(800);
  await page.evaluate(async () => {
    const mod = (await import('/src/lib/store.ts' as string)) as {
      useUi: {
        getState: () => {
          setConnection: (s: string) => void;
          setRoom: (r: { kind: string; label: string }) => void;
          setZone: (z: string) => void;
        };
      };
    };
    mod.useUi.getState().setConnection('online');
    mod.useUi.getState().setRoom({ kind: 'town', label: 'Thị trấn Biên Hòa' });
    mod.useUi.getState().setZone('plaza');
  });
  await page.addStyleTag({ content: '.conn-banner { display: none !important; }' });

  const accountBtn = page.locator('.topbar .avatar-btn').first();
  await accountBtn.click({ timeout: 8_000 });

  const gfxItem = page.getByRole('menuitem', { name: /Đồ họa:/ });
  await expect(gfxItem).toBeVisible({ timeout: 8_000 });
  await expect(gfxItem).toContainText('Đồ họa: Tự động');

  // Highlight switcher row cleanly before capturing screenshot
  await gfxItem.hover();
  if (process.env.E2E_SHOTS_DIR) {
    await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/graphics-menu-ui.png` });
  }

  await gfxItem.click();
  await expect(gfxItem).toContainText('Đồ họa: Siêu mượt');
  expect(await page.evaluate(() => localStorage.getItem('cozy.graphics_quality'))).toBe('performance');
  expect(await page.evaluate(() => document.documentElement.dataset.quality)).toBe('performance');

  // Verify live FPS monitor toggle & TopBar FPS badge
  const fpsItem = page.getByRole('menuitem', { name: /Hiện FPS:/ });
  await expect(fpsItem).toBeVisible();
  await expect(fpsItem).toContainText('Hiện FPS: Tắt');
  await fpsItem.click();
  await expect(fpsItem).toContainText('Hiện FPS: Bật');
  expect(await page.evaluate(() => localStorage.getItem('cozy.show_fps'))).toBe('1');
  await expect(page.locator('.fps-badge')).toBeVisible({ timeout: 5_000 });
  await page.waitForTimeout(1200);
  if (process.env.E2E_SHOTS_DIR) {
    await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/graphics-fps-hud.png` });
  }
  await fpsItem.click();
  await expect(page.locator('.fps-badge')).toHaveCount(0);

  await gfxItem.click();
  await expect(gfxItem).toContainText('Đồ họa: Cao');
  expect(await page.evaluate(() => localStorage.getItem('cozy.graphics_quality'))).toBe('high');

  await gfxItem.click();
  await expect(gfxItem).toContainText('Đồ họa: Tự động');
  expect(await page.evaluate(() => localStorage.getItem('cozy.graphics_quality'))).toBe('auto');

  expect(pageErrors).toEqual([]);
});
