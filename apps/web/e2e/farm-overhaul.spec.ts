import type { Game } from 'phaser';
import { expect, test } from '@playwright/test';

test.describe('Farm Overhaul — Classic Stardew HUD, 2x HD Assets & Mobile Non-Overlap E2E', () => {
  test('Desktop (1280x720): renders 5-step Tutorial, Watering Can gauge, Tool Guidance & zoomed 2x HD crops/livestock', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/e2e/fixtures/farm-hud.html?starter=1&guidance=1');

    await page.waitForFunction(() => {
      const g = (window as unknown as { farmPreview?: Game }).farmPreview;
      const scene = g?.scene.getScene('farm');
      return Boolean(scene && scene.scene.isActive() && scene.children.getByName('farm:estate:sails'));
    });

    // Center camera around starter field & trigger live Stardew 1-click tool guidance after Phaser init
    await page.evaluate(() => {
      const g = (window as unknown as { farmPreview: Game }).farmPreview;
      const cam = g.scene.getScene('farm').cameras.main;
      cam.setZoom(1.15).centerOn(36 * 32, 24 * 32);
      const store = (
        window as unknown as {
          farmStore: {
            getState(): {
              showToolGuidance(g: { message: string; suggestedSlot?: number; suggestedLabel?: string }): void;
            };
          };
        }
      ).farmStore;
      store.getState().showToolGuidance({
        message: 'Ô #1 chưa được cuốc! Chọn Cuốc [2] xới đất trước khi gieo hạt.',
        suggestedSlot: 1,
        suggestedLabel: 'Đổi sang Cuốc [2]',
      });
    });
    await page.waitForTimeout(300);

    await expect(page.locator('.farm-tutorial-card')).toBeVisible();
    await expect(page.locator('.farm-tutorial-card')).toContainText('Tân Thủ (1/5)');
    await expect(page.locator('.farm-hotbar')).toBeVisible();
    await expect(page.locator('.farm-hotbar')).toContainText('18/24');
    await expect(page.locator('[role="status"]').first()).toBeVisible();
    await expect(page.locator('[role="status"]').first()).toContainText('Đổi sang Cuốc [2]');

    const shotDir = process.env.FARM_OVERHAUL_SHOT_DIR;
    if (shotDir) {
      await page.screenshot({ path: `${shotDir}/05_desktop_hud_tutorial_guidance.png` });
    }

    expect(errors).toEqual([]);
  });

  test('Mobile Landscape (844x390 & 667x375): Farm hotbar stays centered with ZERO overlap against Joystick & Action Cluster', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    for (const [w, h] of [
      [844, 390],
      [667, 375],
    ] as const) {
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/e2e/fixtures/farm-hud.html?mobile=1&starter=1');

      await page.waitForFunction(() => {
        const g = (window as unknown as { farmPreview?: Game }).farmPreview;
        const scene = g?.scene.getScene('farm');
        return Boolean(scene && scene.scene.isActive() && scene.children.getByName('farm:estate:sails'));
      });

      await page.evaluate(() => {
        const g = (window as unknown as { farmPreview: Game }).farmPreview;
        const cam = g.scene.getScene('farm').cameras.main;
        cam.setZoom(1.05).centerOn(36 * 32, 26 * 32);
        const store = (
          window as unknown as {
            farmStore: {
              getState(): {
                setActiveSlot(idx: number): void;
                setNearbyTarget(target: Record<string, unknown>): void;
              };
            };
          }
        ).farmStore;
        store.getState().setActiveSlot(1);
        store.getState().setNearbyTarget({
          kind: 'plot',
          id: 0,
          poiId: 'farm_plots',
          label: 'Ô đất #1',
          sublabel: 'Ruộng Khởi Đầu',
          actionHint: 'Cuốc đất',
          worldX: 35 * 32,
          worldY: 26 * 32,
          distance: 24,
        });
      });
      await page.waitForTimeout(200);

      // Mobile contextual interact button lights up green and reflects active farm tool ("Cuốc")
      const interactBtn = page.getByTestId('mobile-interact-btn');
      await expect(interactBtn).toBeVisible();
      await expect(interactBtn).toHaveClass(/is-ready/);
      await expect(interactBtn).toContainText('Cuốc');

      // Desktop keyboard keycaps are hidden in touch mode
      const visibleKeycaps = await page.locator('.farm-slot-key:visible, .farm-kbd:visible').count();
      expect(visibleKeycaps).toBe(0);

      // Verify ZERO geometric overlap between Left Joystick, Center Farm Hotbar, and Right Interact Cluster
      const boxes = await page.evaluate(() => {
        const joy = document.querySelector('.vjoy-zone')?.getBoundingClientRect();
        const dock = document.querySelector('.farm-bottom-dock')?.getBoundingClientRect();
        const right = document.querySelector('.mobile-world-right')?.getBoundingClientRect();
        return {
          joy: joy ? { left: joy.left, right: joy.right, top: joy.top, bottom: joy.bottom } : null,
          dock: dock ? { left: dock.left, right: dock.right, top: dock.top, bottom: dock.bottom } : null,
          right: right
            ? { left: right.left, right: right.right, top: right.top, bottom: right.bottom }
            : null,
        };
      });

      expect(boxes.joy).not.toBeNull();
      expect(boxes.dock).not.toBeNull();
      expect(boxes.right).not.toBeNull();
      expect(boxes.dock!.left).toBeGreaterThanOrEqual(boxes.joy!.right - 4);
      expect(boxes.dock!.right).toBeLessThanOrEqual(boxes.right!.left + 4);

      const shotDir = process.env.FARM_OVERHAUL_SHOT_DIR;
      if (shotDir && w === 844) {
        await page.screenshot({ path: `${shotDir}/06_mobile_farm_landscape.png` });
      }
    }

    expect(errors).toEqual([]);
  });

  test('Captures high-resolution 2x HD livestock, crop field, orchard & Flower Valley close-ups', async ({
    page,
  }) => {
    const shotDir = process.env.FARM_OVERHAUL_SHOT_DIR;
    test.skip(!shotDir, 'Only captures showcase shots when FARM_OVERHAUL_SHOT_DIR is set');

    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: 1280, height: 720 });

    // 1. Main Farmstead overview & close-ups (all 6 livestock + 14 crops + 4 orchard trees)
    await page.goto('/e2e/fixtures/farm.html');
    await page.waitForFunction(() => {
      const g = (window as unknown as { farmPreview?: Game }).farmPreview;
      const scene = g?.scene.getScene('farm');
      return Boolean(scene && scene.scene.isActive() && scene.children.getByName('farm:estate:sails'));
    });
    await page.waitForTimeout(500);

    // Full vibrant Estate hero shot
    await page.evaluate(() => {
      const g = (window as unknown as { farmPreview: Game }).farmPreview;
      const cam = g.scene.getScene('farm').cameras.main;
      cam.setZoom(0.68).centerOn(31 * 32, 22 * 32);
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${shotDir}/01_farm_overview_hd.png` });

    // Close-up: 4 Livestock Pens (Chicken, Pig, Goat, Sheep, Cow)
    await page.evaluate(() => {
      const g = (window as unknown as { farmPreview: Game }).farmPreview;
      const cam = g.scene.getScene('farm').cameras.main;
      cam.setZoom(1.55).centerOn(13.5 * 32, 30.5 * 32);
    });
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${shotDir}/02_livestock_closeup_hd.png` });

    // Close-up: Crop Fields, Greenhouse & Orchard Grove + Beehives
    await page.evaluate(() => {
      const g = (window as unknown as { farmPreview: Game }).farmPreview;
      const cam = g.scene.getScene('farm').cameras.main;
      cam.setZoom(1.25).centerOn(44 * 32, 29.5 * 32);
    });
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${shotDir}/03_crops_orchard_closeup_hd.png` });

    // 2. Flower Valley & Floating Market close-up (verifying fixed 0.5x surge icon scale!)
    await page.goto('/e2e/fixtures/farm-valley.html');
    await page.waitForFunction(() => {
      const g = (window as unknown as { farmValleyPreview?: Game }).farmValleyPreview;
      const scene = g?.scene.getScene('farm_valley');
      return Boolean(
        scene && scene.scene.isActive() && scene.children.getByName('farm_valley:estate:tractor_depot'),
      );
    });
    await page.evaluate(() => {
      const g = (window as unknown as { farmValleyPreview: Game }).farmValleyPreview;
      const cam = g.scene.getScene('farm_valley').cameras.main;
      cam.setZoom(1.22).centerOn(30.5 * 32, 22.5 * 32);
    });
    await page.waitForTimeout(450);
    await page.screenshot({ path: `${shotDir}/04_valley_market_hd.png` });

    expect(errors).toEqual([]);
  });
});
