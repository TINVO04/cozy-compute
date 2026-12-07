import type { Game, GameObjects } from 'phaser';
import { expect, test } from '@playwright/test';
import { FARM_HEIGHT, FARM_PLOT_TOTAL, FARM_POIS, FARM_WIDTH, getFarmPlotRect } from '@cozy/game-data';

for (const [width, height] of [
  [1280, 720],
  [1920, 1080],
  [1440, 900],
  [1536, 1024],
] as const) {
  test(`farm live scene ${width}x${height}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width, height });
    await page.goto('/e2e/fixtures/farm.html');
    await page.waitForFunction(() => {
      const scene = (window as unknown as { farmPreview: Game }).farmPreview?.scene.getScene('farm');
      return !!scene && scene.scene.isActive() && !!scene.children.getByName('farm:estate:sails');
    });

    const result = await page.evaluate(
      ({ plots, farmW, farmH }) => {
        const game = (window as unknown as { farmPreview: Game }).farmPreview;
        const scene = game.scene.getScene('farm');
        scene.cameras.main
          .setZoom(Math.min(innerWidth / farmW, innerHeight / farmH))
          .centerOn(farmW / 2, farmH / 2);
        const images = scene.children.list.filter((o) => o.type === 'Image') as GameObjects.Image[];
        const requiredStructures = [
          'farm:homestead_house',
          'farm:shop_bac_sau',
          'farm:silo_warehouse',
          'farm:artisan_mill',
          'farm:greenhouse',
          'farm:order_board',
          'farm:shipping_bin',
          'farm:poultry_coop',
          'farm:goat_pen',
          'farm:pig_pen',
          'farm:cattle_pasture',
          'farm:valley_gate_arch',
        ];
        return {
          terrainLayers: scene.children.list.filter((o) => o.type === 'TilemapLayer').length,
          oldBackground: images.some((o) => o.texture.key === 'farm:landscape'),
          plotCount: plots.length,
          plots: plots.every((r, i) =>
            images.some(
              (o) =>
                o.name === `farm:plot:${i}` &&
                o.texture.key === 'farm:plot_beds' &&
                Math.abs(o.x - Math.round(r.x + r.w / 2)) <= 1 &&
                Math.abs(o.y - Math.round(r.y + r.h / 2)) <= 1,
            ),
          ),
          structures: requiredStructures.every((key) => images.some((o) => o.texture.key === key)),
        };
      },
      {
        plots: Array.from({ length: FARM_PLOT_TOTAL }, (_, i) => getFarmPlotRect(i)),
        farmW: FARM_WIDTH,
        farmH: FARM_HEIGHT,
      },
    );

    expect(result.terrainLayers).toBeGreaterThanOrEqual(4);
    expect(result.oldBackground).toBe(false);
    expect(result.plotCount).toBe(60);
    expect(result.plots).toBe(true);
    expect(result.structures).toBe(true);

    await page.waitForTimeout(600);
    await page.screenshot({ path: `../../output/farm-restored-${width}.png` });
    if (width === 1536) {
      await page.screenshot({ path: `../../output/farm-for-tester.png` });
    }

    const clickChecks: [number, number, string][] = [
      [
        FARM_POIS.shop_bac_sau.x + FARM_POIS.shop_bac_sau.w / 2,
        FARM_POIS.shop_bac_sau.y + FARM_POIS.shop_bac_sau.h - 40,
        'farm-shop',
      ],
      [
        FARM_POIS.silo_warehouse.x + FARM_POIS.silo_warehouse.w / 2,
        FARM_POIS.silo_warehouse.y + FARM_POIS.silo_warehouse.h - 48,
        'farm-silo',
      ],
      [
        FARM_POIS.artisan_mill.x + FARM_POIS.artisan_mill.w / 2,
        FARM_POIS.artisan_mill.y + FARM_POIS.artisan_mill.h - 48,
        'farm-artisan',
      ],
      [
        FARM_POIS.order_board.x + FARM_POIS.order_board.w / 2,
        FARM_POIS.order_board.y + FARM_POIS.order_board.h - 32,
        'farm-orders',
      ],
      [
        FARM_POIS.homestead_house.x + FARM_POIS.homestead_house.w / 2,
        FARM_POIS.homestead_house.y + FARM_POIS.homestead_house.h - 48,
        'farm-upgrades',
      ],
      [FARM_POIS.greenhouse.x + FARM_POIS.greenhouse.w / 2, FARM_POIS.greenhouse.y + 12, 'farm-upgrades'],
    ];

    for (const [wx, wy, panel] of clickChecks) {
      const screen = await page.evaluate(
        ({ wx, wy }) => {
          const game = (window as unknown as { farmPreview: Game }).farmPreview;
          const camera = game.scene.getScene('farm').cameras.main;
          const origin = camera.getWorldPoint(0, 0);
          return {
            x: (wx - origin.x) * camera.zoom,
            y: (wy - origin.y) * camera.zoom,
          };
        },
        { wx, wy },
      );
      await page.mouse.click(screen.x, screen.y);
      const active = await page.evaluate(
        () => (window as unknown as { farmUi: { getState(): { panel: string } } }).farmUi.getState().panel,
      );
      expect(active).toBe(panel);
    }

    // Starter, meadow, river-terrace, and walk-in greenhouse plots all retain exact hit areas.
    for (const index of [0, 4, 35, 59]) {
      const r = getFarmPlotRect(index);
      const screen = await page.evaluate((r) => {
        const game = (window as unknown as { farmPreview: Game }).farmPreview;
        const camera = game.scene.getScene('farm').cameras.main;
        const origin = camera.getWorldPoint(0, 0);
        return {
          x: (r.x + r.w / 2 - origin.x) * camera.zoom,
          y: (r.y + r.h / 2 - origin.y) * camera.zoom,
        };
      }, r);
      await page.mouse.click(screen.x, screen.y);
      const active = await page.evaluate(() => {
        const state = (
          window as unknown as {
            farmUi: { getState(): { panel: string; activePlotIndex: number } };
          }
        ).farmUi.getState();
        return { panel: state.panel, index: state.activePlotIndex };
      });
      expect(active).toEqual({ panel: 'farm-plot', index });
    }
    expect(errors).toEqual([]);
  });
}

test('farm estate motion respects accessibility and cleans up when the scene restarts', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/e2e/fixtures/farm.html');
  await page.waitForFunction(() =>
    (window as unknown as { farmPreview: Game }).farmPreview?.scene
      .getScene('farm')
      ?.children.getByName('farm:estate:sails'),
  );
  const inspect = () =>
    page.evaluate(() => {
      const scene = (window as unknown as { farmPreview: Game }).farmPreview.scene.getScene('farm');
      const sails = scene.children.getByName('farm:estate:sails') as GameObjects.Image;
      return {
        angle: sails.angle,
        updateListeners: scene.events.listenerCount('update'),
        landmarks: scene.children.list
          .filter((o) => o.name.startsWith('farm:estate:'))
          .map((o) => o.name)
          .sort(),
      };
    });
  const before = await inspect();
  await page.waitForTimeout(300);
  expect((await inspect()).angle).not.toBe(before.angle);
  await page.evaluate(() => {
    (window as unknown as { farmPreview: Game }).farmPreview.scene.getScene('farm').scene.restart();
  });
  await page.waitForFunction(() =>
    (window as unknown as { farmPreview: Game }).farmPreview?.scene
      .getScene('farm')
      ?.children.getByName('farm:estate:sails'),
  );
  await page.waitForTimeout(250);
  const restarted = await inspect();
  expect(restarted.updateListeners).toBe(before.updateListeners);
  expect(restarted.landmarks).toEqual(before.landmarks);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await page.waitForFunction(() =>
    (window as unknown as { farmPreview: Game }).farmPreview?.scene
      .getScene('farm')
      ?.children.getByName('farm:estate:sails'),
  );
  const still = await inspect();
  await page.waitForTimeout(300);
  expect((await inspect()).angle).toBe(still.angle);
  expect(errors).toEqual([]);
});
