import { expect, test } from '@playwright/test';
import { simulateTensionFight, type TensionFightPlan } from '@cozy/game-data';
import type { Game, GameObjects } from 'phaser';

test('rapid presses submit once, never skip the result, and a calm Space throws again', async ({ page }) => {
  let starts = 0;
  let completions = 0;
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/activities/fishing/start', async (route) => {
    starts++;
    await route.fulfill({
      json: {
        runId: 'test-run',
        nonce: 'test-nonce',
        biteInMs: 800,
        reactionWindowMs: 3000,
        shadowTier: 3,
        nibbleCount: 0,
        nibbleOffsetsMs: [],
        nibbleOrbitTurns: [],
        shadowDelayMs: 0,
      },
    });
  });
  await page.route('**/activities/fishing/complete', async (route) => {
    completions++;
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.fulfill({
      json: {
        outcome: 'caught',
        fish: { id: 'carp', name: 'Cá Chép', rarity: 'common', description: 'Một chú cá của hồ.' },
        sizeCm: 45,
        weightKg: 2,
        coin: 10,
        fame: 1,
      },
    });
  });
  await page.route('**/me', (route) =>
    route.fulfill({
      json: {
        id: 'fishing-fixture',
        appearance: {
          rod: 'rod_twig',
          skin: 1,
          hairStyle: 'short',
          hairColor: 1,
          baseTop: 0,
          heldFish: { speciesId: 'carp', sizeCm: 45 },
        },
      },
    }),
  );
  await page.goto('/e2e/fixtures/fishing.html');
  await expect(page.getByRole('button', { name: /Quăng cần/ })).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: /Giật cần/ })).toBeVisible({ timeout: 10_000 });
  // Same-frame presses reproduce the race that render-paced clicks miss.
  await page.evaluate(() => {
    for (let i = 0; i < 16; i++) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space', bubbles: true }));
    }
  });
  await expect(page.getByRole('status').filter({ hasText: 'Đang thu cần' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Cá Chép' })).toBeVisible();
  // Hammering on, as one does at the end of a fight, must not skip the catch.
  await page.evaluate(async () => {
    for (let i = 0; i < 12; i++) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space', bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 90));
    }
  });
  await expect(page.getByRole('heading', { name: 'Cá Chép' })).toBeVisible();
  expect(starts).toBe(1);
  expect(completions).toBe(1);
  if (process.env.E2E_SHOTS_DIR)
    await page.screenshot({ path: process.env.E2E_SHOTS_DIR + '/fishing-caught.png' });
  await page.waitForTimeout(700);
  await page.keyboard.press('Space');
  await expect.poll(() => starts).toBe(2);
  expect(errors).toEqual([]);
});

test('winding in before a bite simply goes back to the start', async ({ page }) => {
  await page.route('**/activities/fishing/start', (route) =>
    route.fulfill({
      json: {
        runId: 'early-run',
        nonce: 'nonce',
        biteInMs: 30000,
        reactionWindowMs: 3000,
        nibbleCount: 0,
        nibbleOffsetsMs: [],
        nibbleOrbitTurns: [],
        shadowDelayMs: 0,
      },
    }),
  );
  await page.route('**/activities/fishing/complete', (route) =>
    route.fulfill({ json: { outcome: 'too_early' } }),
  );
  await page.goto('/e2e/fixtures/fishing.html');
  await page.getByRole('button', { name: /Quăng cần/ }).click();
  await page.getByRole('button', { name: 'Thu cần' }).click();
  await expect(page.getByRole('button', { name: /Quăng cần/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Kết quả câu cá' })).toHaveCount(0);
  // Walking off needs no button at all.
  await page.keyboard.press('a');
  await expect(page.getByRole('button', { name: /Quăng cần/ })).toHaveCount(0);
});

test('a missed bite says why and stays readable at small sizes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/activities/fishing/start', (route) =>
    route.fulfill({
      json: {
        runId: 'timeout-run',
        nonce: 'nonce',
        biteInMs: 500,
        reactionWindowMs: 600,
        nibbleCount: 0,
        nibbleOffsetsMs: [],
        nibbleOrbitTurns: [],
        shadowDelayMs: 0,
      },
    }),
  );
  await page.goto('/e2e/fixtures/fishing.html');
  await page.getByRole('button', { name: /Quăng cần/ }).click();
  await expect(page.getByRole('heading', { name: 'Cá thoát mất rồi' })).toBeVisible();
  await expect(page.getByText('Giật chậm quá', { exact: false })).toBeVisible();
  for (const size of [
    { width: 1280, height: 720 },
    { width: 375, height: 667 },
    { width: 667, height: 375 },
  ]) {
    await page.setViewportSize(size);
    const bounds = await page.getByRole('region', { name: 'Kết quả câu cá' }).boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.y).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(size.width);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(size.height);
    if (process.env.E2E_SHOTS_DIR)
      await page.screenshot({ path: process.env.E2E_SHOTS_DIR + '/fishing-miss-' + size.width + '.png' });
  }
});

test('all eight fish shadow tiers render without graphics errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/e2e/fixtures/fishing.html?shadows');
  await expect(page.locator('canvas')).toBeVisible();
  await page.waitForFunction(() => {
    const preview = (window as unknown as { fishingPreview: Game }).fishingPreview;
    return (
      preview?.scene
        .getScene('town')
        .children.list.filter((child) => (child as GameObjects.Text).depth === 10002).length === 8
    );
  });
  if (process.env.E2E_SHOTS_DIR)
    await page.screenshot({ path: process.env.E2E_SHOTS_DIR + '/fish-shadows.png' });
  expect(errors).toEqual([]);
});

test('tension bar minigame reels divine fish during calm window and submits hold telemetry', async ({
  page,
}) => {
  let receivedTelemetry: { holdIntervals?: unknown[]; durationMs?: number } | undefined;
  await page.route('**/activities/fishing/start', (route) =>
    route.fulfill({
      json: {
        runId: 'tension-run',
        nonce: 'tension-nonce',
        biteInMs: 400,
        reactionWindowMs: 2500,
        shadowTier: 7,
        nibbleCount: 0,
        nibbleOffsetsMs: [],
        nibbleOrbitTurns: [],
        shadowDelayMs: 0,
        tensionPlan: {
          seed: 777,
          requiresMinigame: true,
          fishRarity: 'divine',
          fishRank: 7,
          rodTier: 7,
          isUnderpoweredRod: false,
          initialProgress: 22,
          maxDurationMs: 16000,
          reelGainPerSec: 26,
          passiveSlipPerSec: 4,
          calmTensionRatePerSec: 12,
          surgeTensionRatePerSec: 65,
          coolRatePerSec: 45,
          segments: [
            { startMs: 0, endMs: 5000, state: 'calm', intensity: 1 },
            { startMs: 5000, endMs: 6500, state: 'surge', intensity: 1 },
          ],
        },
      },
    }),
  );
  await page.route('**/activities/fishing/complete', async (route) => {
    const body = route.request().postDataJSON() as {
      tensionTelemetry?: { holdIntervals?: unknown[]; durationMs?: number };
    };
    receivedTelemetry = body.tensionTelemetry;
    await route.fulfill({
      json: {
        outcome: 'caught',
        fish: {
          id: 'kunpeng_divine_ray',
          name: 'Côn Bằng Bắc Minh Thần Vương',
          rarity: 'divine',
          description: 'Thánh thú Bắc Minh.',
        },
        sizeCm: 620,
        weightKg: 980,
        coin: 1350,
        fame: 75,
        shadowTier: 7,
      },
    });
  });

  await page.goto('/e2e/fixtures/fishing.html');
  await expect(page.getByRole('button', { name: /Quăng cần/ })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: /Quăng cần/ }).click();
  await expect(page.getByRole('button', { name: /Giật cần/ })).toBeVisible({ timeout: 10_000 });
  await page.keyboard.press('Space');
  const tensionWidget = page.getByRole('region', { name: 'Kéo cá' });
  await expect(tensionWidget).toBeVisible();
  await page.keyboard.down('Space');
  // Regression check for Bug #1: Space MUST advance progress strictly above 22% (never stuck at 22% / 0%)
  await expect
    .poll(async () => {
      const txt = (await tensionWidget.textContent()) ?? '';
      const m = txt.match(/Thu dây:\s*(\d+)%/);
      return m ? Number(m[1]) : 0;
    })
    .toBeGreaterThan(45);
  if (process.env.E2E_SHOTS_DIR) {
    await page.screenshot({ path: process.env.E2E_SHOTS_DIR + '/fishing-tension-reeling.png' });
  }
  await expect(page.getByRole('heading', { name: 'Côn Bằng Bắc Minh Thần Vương' })).toBeVisible({
    timeout: 10_000,
  });
  await page.keyboard.up('Space');
  expect(receivedTelemetry?.holdIntervals?.length).toBeGreaterThan(0);
  expect(receivedTelemetry?.durationMs).toBeGreaterThan(0);
});

test('rapid Space tapping and continuous Space hold across pointerleave both reel reliably', async ({
  page,
}) => {
  const tapPlan: TensionFightPlan = {
    seed: 901,
    requiresMinigame: true,
    fishRarity: 'legendary',
    fishRank: 6,
    rodTier: 7,
    isUnderpoweredRod: false,
    initialProgress: 22,
    maxDurationMs: 16000,
    reelGainPerSec: 28,
    passiveSlipPerSec: 4,
    calmTensionRatePerSec: 12,
    surgeTensionRatePerSec: 65,
    coolRatePerSec: 45,
    segments: [{ startMs: 0, endMs: 16000, state: 'calm', intensity: 1 }],
  };
  let serverOutcome = 'none';

  await page.route('**/activities/fishing/start', (route) =>
    route.fulfill({
      json: {
        runId: 'tension-tap-run',
        nonce: 'tension-tap-nonce',
        biteInMs: 300,
        reactionWindowMs: 2500,
        shadowTier: 6,
        nibbleCount: 0,
        nibbleOffsetsMs: [],
        nibbleOrbitTurns: [],
        shadowDelayMs: 0,
        tensionPlan: tapPlan,
      },
    }),
  );
  await page.route('**/activities/fishing/complete', (route) => {
    const body = route.request().postDataJSON() as {
      tensionTelemetry?: { holdIntervals: Array<{ startMs: number; endMs: number }>; durationMs: number };
    };
    const replay = body.tensionTelemetry
      ? simulateTensionFight(tapPlan, body.tensionTelemetry)
      : { outcome: 'escaped' };
    serverOutcome = replay.outcome;
    return route.fulfill({
      json:
        replay.outcome === 'caught'
          ? {
              outcome: 'caught',
              fish: {
                id: 'golden_arowana',
                name: 'Cá Rồng Kim Long',
                rarity: 'legendary',
                description: 'Linh ngư Sông Đồng Nai.',
              },
              sizeCm: 210,
              weightKg: 62,
              coin: 620,
              fame: 32,
              shadowTier: 6,
            }
          : { outcome: replay.outcome, message: 'Server replay rejected catch.' },
    });
  });

  await page.goto('/e2e/fixtures/fishing.html');
  await expect(page.getByRole('button', { name: /Quăng cần/ })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: /Quăng cần/ }).click();
  await expect(page.getByRole('button', { name: /Giật cần/ })).toBeVisible({ timeout: 10_000 });

  // 1) Press & HOLD Space continuously from bite -> reeling (must start reeling without lifting Space)
  await page.keyboard.down('Space');
  const tensionWidget = page.getByRole('region', { name: 'Kéo cá' });
  await expect(tensionWidget).toBeVisible();

  // Move pointer across and off the hold button while Space is held — must NOT cancel Space hold
  const holdBtn = page.getByRole('button', { name: /Kéo|Thả ra/ });
  const box = await holdBtn.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.move(10, 10);

  await expect
    .poll(async () => {
      const txt = (await tensionWidget.textContent()) ?? '';
      const m = txt.match(/Thu dây:\s*(\d+)%/);
      return m ? Number(m[1]) : 0;
    })
    .toBeGreaterThan(36);

  // 2) Lift Space, then rapidly tap Space ("bấm space") until server-verified caught
  await page.keyboard.up('Space');
  for (let i = 0; i < 45; i++) {
    if (serverOutcome !== 'none') break;
    await page.keyboard.press('Space');
    await page.waitForTimeout(80);
  }
  await expect(page.getByRole('heading', { name: 'Cá Rồng Kim Long' })).toBeVisible({
    timeout: 8_000,
  });
  expect(serverOutcome).toBe('caught');
});
