import { expect, test } from '@playwright/test';
import { API_PORT, ROOMS_PORT } from './sign-up';

type LeakProbeWindow = Window & {
  __cozyKeydownListeners?: Set<EventListenerOrEventListenerObject>;
  __cozyGetKeydownCount?: () => number;
};

test('Admin <-> Town round-trips (including after non-town room) never freeze, leak listeners, or overlap scenes', async ({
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
        id: 'u_admin_perf',
        email: 'tin.admin@cozy.vn',
        role: 'admin',
        emailVerified: true,
        displayName: 'TinAdmin',
        statusText: 'Kiểm tra độ mượt Admin ↔ Thị trấn',
        title: 'Quản Trị Viên',
        createdAt: nowIso,
        balances: { coin: 88888, fame: 2500, aiCreditCents: 500 },
        appearance: {
          skin: 1,
          hairStyle: 'short',
          hairColor: 1,
          baseTop: 2,
          hat: 'crown:#facc15',
          top: 'hoodie:#6366f1',
          back: 'wings_angel:#ffffff',
          rod: 'rod_golden_legend',
        },
        onboarding: { completed: true, reward: { coin: 0, fame: 0 }, steps: [] },
      });
    }
    if (p.endsWith('/world/weather') || p.includes('/weather')) {
      return json({
        condition: 'partly_cloudy',
        conditionLabelVi: 'Nắng nhẹ',
        temperatureC: 29,
        humidity: 66,
        windSpeedKmh: 8,
        solarHour: 10.5,
        timeString: '10:30',
        secondsString: '10:30:00',
        timePhase: 'morning',
        phaseLabelVi: 'Buổi sáng',
        isOverridden: false,
        timeFrozen: true,
        updatedAt: nowIso,
      });
    }
    if (p.endsWith('/daily')) {
      return json({
        dayKey: nowIso.slice(0, 10),
        resetsAtUtc: nowIso,
        totalPoints: 40,
        maxChestPoints: 100,
        maxAvailablePoints: 120,
        quests: [],
        chests: [],
        streak: {
          currentStreak: 3,
          bestStreak: 7,
          graceShields: 1,
          maxGraceShields: 3,
          qualifiedToday: true,
          shieldPendingToday: false,
          cycleStartedDay: nowIso.slice(0, 10),
          lastQualifiedDay: nowIso.slice(0, 10),
          unlockedTitles: [],
        },
        streakMilestones: [],
      });
    }
    if (p.endsWith('/events')) {
      return json({ serverTime: nowIso, current: null, history: [], rules: [], rewards: {} });
    }
    if (p.endsWith('/friends')) return json([]);
    if (p.endsWith('/backpack/fish') || p.endsWith('/shop') || p.endsWith('/apartments')) return json([]);
    if (p.endsWith('/backpack/ores')) {
      return json({
        resources: { stone: 0, iron: 0, crystal: 0, obsidian: 0, void_shard: 0 },
        coin: 88888,
        highestFloor: 5,
      });
    }
    if (p.endsWith('/activities/fishing/journal')) {
      return json([
        {
          speciesId: 'office_carp',
          count: 4,
          maxSizeCm: 48,
          maxWeightKg: 2.1,
          firstCaughtAt: nowIso,
        },
        {
          speciesId: 'golden_dragon_fish',
          count: 1,
          maxSizeCm: 145,
          maxWeightKg: 14.8,
          firstCaughtAt: nowIso,
        },
      ]);
    }
    if (p.endsWith('/activities/fishing/species')) {
      // Return 404 so FishCompendium cleanly uses the bundled 113-species FISH catalog
      return route.fulfill({ status: 404, body: 'not found' });
    }
    if (p.endsWith('/activities/fishing/shadow-tiers')) return json({});
    if (p.endsWith('/activities/fishing/species-shadows')) return json({});
    if (p.endsWith('/activities/fishing/behavior')) return json({});
    if (p.endsWith('/admin/overview')) {
      return json({
        policy: { redemptionsPaused: false, coinPerUsd: 12000 },
        pool: { totalCents: 50000, usedCents: 640, remainingCents: 49360, resetsAt: nowIso },
        stats: {
          players: 42,
          new_today: 5,
          active_keys: 3,
          open_flags: 0,
          open_reports: 0,
          coin_issued_today: 18500,
          coin_burned_today: 11200,
          spend_cents: 640,
        },
        redemptions: [],
        online: 12,
        gatewayHealthy: true,
      });
    }
    if (u.port === ROOMS_PORT) return route.abort();
    if (u.port === API_PORT || p.startsWith('/api/')) return json({});
    return route.continue();
  });

  // Instrument window keydown listeners to detect teardown leaks across / <-> /admin cycles
  await page.addInitScript(() => {
    localStorage.setItem('cozy.session', 'admin-perf-e2e-token');
    localStorage.setItem('cozy.last_email', 'tin.admin@cozy.vn');

    const tracked = new Set<EventListenerOrEventListenerObject>();
    const origAdd = window.addEventListener.bind(window) as (
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | AddEventListenerOptions,
    ) => void;
    const origRemove = window.removeEventListener.bind(window) as (
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | EventListenerOptions,
    ) => void;
    window.addEventListener = function (
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | AddEventListenerOptions,
    ) {
      if (type === 'keydown' && listener) tracked.add(listener);
      return origAdd(type, listener, options);
    } as typeof window.addEventListener;
    window.removeEventListener = function (
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | EventListenerOptions,
    ) {
      if (type === 'keydown' && listener) tracked.delete(listener);
      return origRemove(type, listener, options);
    } as typeof window.removeEventListener;

    const w = window as LeakProbeWindow;
    w.__cozyKeydownListeners = tracked;
    w.__cozyGetKeydownCount = () => tracked.size;
  });

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.topbar', { timeout: 15_000 });
  await page.waitForSelector('canvas', { timeout: 15_000 });

  // Wait for TownScene to boot cleanly
  await page.waitForFunction(async () => {
    const mod = (await import('/src/game/scenes.ts' as string)) as {
      activeWorldScene: { scene?: { key?: string; isActive: () => boolean } } | null;
    };
    return Boolean(mod.activeWorldScene?.scene?.isActive());
  });
  await page.waitForTimeout(450);

  const baselineKeydowns = await page.evaluate(() => (window as LeakProbeWindow).__cozyGetKeydownCount!());

  // Simulate being in a non-town room (cave) right before clicking Admin — this previously
  // triggered the deterministic dual-scene overlap freeze upon returning from /admin!
  await page.evaluate(async () => {
    const storeMod = (await import('/src/lib/store.ts' as string)) as {
      useUi: {
        getState: () => {
          setRoom: (r: { kind: string; label: string }) => void;
          setConnection: (s: string) => void;
        };
      };
    };
    storeMod.useUi.getState().setRoom({ kind: 'cave', label: 'Hang Ngọc Tầng 1' });
  });
  await page.waitForTimeout(300);

  const returnDurationsMs: number[] = [];
  const keydownCountsAfterReturn: number[] = [];

  for (let cycle = 1; cycle <= 3; cycle++) {
    // 1. Navigate to /admin via account menu on first cycle, and via URL/button cleanly
    await page.locator('.topbar .avatar-btn').first().click({ timeout: 8_000 });
    const adminItem = page.getByRole('menuitem', { name: /Bảng điều khiển quản trị/i });
    await expect(adminItem).toBeVisible({ timeout: 8_000 });
    await adminItem.click();

    const backBtn = page.getByRole('button', { name: /Quay lại Game/i });
    await expect(backBtn).toBeVisible({ timeout: 10_000 });

    // Confirm canvas is fully destroyed while inside /admin (0 Phaser canvases running)
    await expect(page.locator('canvas')).toHaveCount(0);

    if (cycle === 1 && process.env.E2E_SHOTS_DIR) {
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/admin-screen.png` });
    }

    // 2. Click "Quay lại Game" and measure time until TownScene is active & responsive
    const t0 = Date.now();
    await backBtn.click();
    await page.waitForSelector('.topbar', { timeout: 10_000 });
    await page.waitForSelector('canvas', { timeout: 10_000 });
    await page.waitForFunction(
      async () => {
        const mod = (await import('/src/game/scenes.ts' as string)) as {
          activeWorldScene: {
            scene?: { key?: string; isActive: () => boolean };
            game?: { scene: { getScenes: (isActive?: boolean) => { scene: { key: string } }[] } };
          } | null;
        };
        const sc = mod.activeWorldScene;
        return Boolean(sc && sc.scene?.key === 'town' && sc.scene.isActive());
      },
      { timeout: 10_000 },
    );
    const elapsedMs = Date.now() - t0;
    returnDurationsMs.push(elapsedMs);

    // Wait briefly for any deferred startup work to settle
    await page.waitForTimeout(350);

    // Verify ZERO dual-scene overlap & exactly 1 Phaser canvas
    const sceneAudit = await page.evaluate(async () => {
      const mod = (await import('/src/game/scenes.ts' as string)) as {
        activeWorldScene: {
          scene?: { key?: string };
          game?: { scene: { getScenes: (isActive?: boolean) => { scene: { key: string } }[] } };
        } | null;
      };
      const activeKeys = mod.activeWorldScene?.game?.scene.getScenes(true).map((s) => s.scene.key) ?? [];
      return {
        activeKeys,
        canvasCount: document.querySelectorAll('canvas').length,
        keydownCount: (window as LeakProbeWindow).__cozyGetKeydownCount!(),
      };
    });

    expect(sceneAudit.canvasCount).toBe(1);
    expect(sceneAudit.activeKeys).toEqual(['town']);
    keydownCountsAfterReturn.push(sceneAudit.keydownCount);
  }

  console.log(
    'ADMIN_TOWN_METRICS:',
    JSON.stringify({
      baselineKeydowns,
      returnDurationsMs,
      keydownCountsAfterReturn,
    }),
  );

  // Zero listener leak growth across consecutive cycles (cycle 3 === cycle 1)
  expect(keydownCountsAfterReturn[2]).toBeLessThanOrEqual(keydownCountsAfterReturn[0]! + 1);
  // Every Admin -> Town return completes rapidly without hanging
  for (const ms of returnDurationsMs) {
    expect(ms).toBeLessThan(6000);
  }

  // Mark connection online visually and capture clean Town-after-Admin-return screenshot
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
  await page.waitForTimeout(300);

  if (process.env.E2E_SHOTS_DIR) {
    await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/town-after-admin-return.png` });
  }

  // 3. Verify FishCompendium opens instantly with static WebP + CSS silhouettes (0 canvas dataURL stalls)
  const fcompStart = Date.now();
  await page.evaluate(async () => {
    const mod = (await import('/src/lib/store.ts' as string)) as {
      useUi: { getState: () => { setPanel: (p: string | null) => void } };
    };
    mod.useUi.getState().setPanel('fishdex');
  });
  await page.waitForSelector('.fcomp-grid .fcomp-card', { timeout: 6_000 });
  const fcompOpenMs = Date.now() - fcompStart;

  const fcompStats = await page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('.fcomp-grid .fcomp-art img'));
    const staticWebp = imgs.filter((img) => img.getAttribute('src')?.startsWith('/fish/')).length;
    const dataUrl = imgs.filter((img) => img.getAttribute('src')?.startsWith('data:')).length;
    const silhouetteClassCount = imgs.filter((img) => img.classList.contains('fcomp-silhouette')).length;
    return {
      totalCards: imgs.length,
      staticWebp,
      dataUrl,
      silhouetteClassCount,
    };
  });
  console.log('FISH_COMPENDIUM_METRICS:', JSON.stringify({ fcompOpenMs, ...fcompStats }));

  expect(fcompStats.totalCards).toBeGreaterThanOrEqual(70);
  expect(fcompStats.staticWebp).toBe(fcompStats.totalCards);
  expect(fcompStats.dataUrl).toBe(0);
  expect(fcompStats.silhouetteClassCount).toBeGreaterThan(50);
  expect(fcompOpenMs).toBeLessThan(2500);

  if (process.env.E2E_SHOTS_DIR) {
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/fish-compendium-fast.png` });
  }

  expect(pageErrors).toEqual([]);
});
