import type { Game, GameObjects } from 'phaser';
import { expect, test } from '@playwright/test';
import {
  FARM_VALLEY_HEIGHT,
  FARM_VALLEY_PLOT_START,
  FARM_VALLEY_PLOT_TOTAL,
  FARM_VALLEY_POIS,
  FARM_VALLEY_WIDTH,
  getFarmValleyPlotRect,
} from '@cozy/game-data';

interface ValleySceneInspection {
  floatingMarket?: { boats?: { sprite: GameObjects.Image }[] };
  helperManager?: {
    actors?: Map<string, { sprite: GameObjects.Sprite }>;
    aiScarecrowSprite?: GameObjects.Sprite | null;
  };
  tractorSystem?: unknown;
  farmLanternGlows?: GameObjects.Image[];
  ambientOverlay?: { alpha?: number; fillColor?: number };
  precipSystem?: unknown;
}

test.describe('Farm 3.0 Flower Valley & Floating Market E2E Render', () => {
  test('renders 56x40 Flower Valley daylight & HD-2D night river lantern showcase cleanly', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/e2e/fixtures/farm-valley.html');

    await page.waitForFunction(() => {
      const g = (window as unknown as { farmValleyPreview: Game }).farmValleyPreview;
      const scene = g?.scene.getScene('farm_valley');
      return (
        !!scene && scene.scene.isActive() && !!scene.children.getByName('farm_valley:estate:tractor_depot')
      );
    });

    const result = await page.evaluate(
      ({ plots, startIdx, vw, vh }) => {
        const g = (window as unknown as { farmValleyPreview: Game }).farmValleyPreview;
        const scene = g.scene.getScene('farm_valley') as Phaser.Scene & ValleySceneInspection;
        scene.cameras.main.setZoom(Math.min(innerWidth / vw, innerHeight / vh)).centerOn(vw / 2, vh / 2);

        const images = scene.children.list.filter((o) => o.type === 'Image' || o.type === 'Sprite') as (
          GameObjects.Image | GameObjects.Sprite
        )[];
        const requiredTextures = [
          'farm:tractor_depot',
          'farm:helper_lodge',
          'farm:scarecrow_hub',
          'farm:flower_pavilion',
          'farm:valley_return_arch',
          'farm:wharf_arch',
        ];
        return {
          terrainLayers: scene.children.list.filter((o) => o.type === 'TilemapLayer').length,
          plotCount: plots.length,
          plotsOk: plots.every((r, idx) =>
            images.some(
              (o) =>
                o.name === `farm:plot:${startIdx + idx}` &&
                o.texture.key === 'farm:plot_beds' &&
                Math.abs(o.x - Math.round(r.x + r.w / 2)) <= 1 &&
                Math.abs(o.y - Math.round(r.y + r.h / 2)) <= 1,
            ),
          ),
          structuresOk: requiredTextures.every((k) => images.some((o) => o.texture.key === k)),
          boatCount: scene.floatingMarket?.boats?.length ?? 0,
          helperCount: scene.helperManager?.actors?.size ?? 0,
          hasAiScarecrow: Boolean(scene.helperManager?.aiScarecrowSprite?.visible),
          lanternGlows: scene.farmLanternGlows?.length ?? 0,
        };
      },
      {
        plots: Array.from({ length: FARM_VALLEY_PLOT_TOTAL }, (_, i) =>
          getFarmValleyPlotRect(FARM_VALLEY_PLOT_START + i),
        ),
        startIdx: FARM_VALLEY_PLOT_START,
        vw: FARM_VALLEY_WIDTH,
        vh: FARM_VALLEY_HEIGHT,
      },
    );

    expect(result.terrainLayers).toBeGreaterThanOrEqual(4);
    expect(result.plotCount).toBe(16);
    expect(result.plotsOk).toBe(true);
    expect(result.structuresOk).toBe(true);
    expect(result.boatCount).toBe(3);
    expect(result.helperCount).toBeGreaterThanOrEqual(3);
    expect(result.hasAiScarecrow).toBe(true);
    expect(result.lanternGlows).toBeGreaterThanOrEqual(18);

    // Capture daylight full overview & zoomed market/terrace showcase when requested
    const shotDir = process.env.FARM_VALLEY_SHOT_DIR;
    if (shotDir) {
      await page.waitForTimeout(450);
      await page.screenshot({ path: `${shotDir}/live_farm_valley_day.png` });
      // Zoomed showcase of Flower Terraces + Floating Market Boats + Helpers
      await page.evaluate(
        ({ vw, vh }) => {
          const g = (window as unknown as { farmValleyPreview: Game }).farmValleyPreview;
          const cam = g.scene.getScene('farm_valley').cameras.main;
          cam.setZoom(1.45).centerOn(vw * 0.56, vh * 0.52);
        },
        { vw: FARM_VALLEY_WIDTH, vh: FARM_VALLEY_HEIGHT },
      );
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${shotDir}/live_farm_valley_market_zoom.png` });
      // Restore full-map framing for click hit checks
      await page.evaluate(
        ({ vw, vh }) => {
          const g = (window as unknown as { farmValleyPreview: Game }).farmValleyPreview;
          g.scene
            .getScene('farm_valley')
            .cameras.main.setZoom(Math.min(innerWidth / vw, innerHeight / vh))
            .centerOn(vw / 2, vh / 2);
        },
        { vw: FARM_VALLEY_WIDTH, vh: FARM_VALLEY_HEIGHT },
      );
      await page.waitForTimeout(150);
    }

    // Click checks on Valley Landmarks -> exact panel dispatch
    const clickChecks: [number, number, string][] = [
      [
        FARM_VALLEY_POIS.tractor_depot.x + FARM_VALLEY_POIS.tractor_depot.w / 2,
        FARM_VALLEY_POIS.tractor_depot.y + FARM_VALLEY_POIS.tractor_depot.h - 40,
        'farm-tractor',
      ],
      [
        FARM_VALLEY_POIS.helper_lodge.x + FARM_VALLEY_POIS.helper_lodge.w / 2,
        FARM_VALLEY_POIS.helper_lodge.y + FARM_VALLEY_POIS.helper_lodge.h - 40,
        'farm-helpers',
      ],
      [
        FARM_VALLEY_POIS.scarecrow_hub.x + FARM_VALLEY_POIS.scarecrow_hub.w / 2,
        FARM_VALLEY_POIS.scarecrow_hub.y + FARM_VALLEY_POIS.scarecrow_hub.h - 24,
        'farm-helpers',
      ],
      [35.4 * 32, 18.2 * 32, 'farm-market'],
    ];
    for (const [wx, wy, expectedPanel] of clickChecks) {
      const screen = await page.evaluate(
        ({ wx, wy }) => {
          const g = (window as unknown as { farmValleyPreview: Game }).farmValleyPreview;
          const cam = g.scene.getScene('farm_valley').cameras.main;
          const origin = cam.getWorldPoint(0, 0);
          return { x: (wx - origin.x) * cam.zoom, y: (wy - origin.y) * cam.zoom };
        },
        { wx, wy },
      );
      await page.mouse.click(screen.x, screen.y);
      const active = await page.evaluate(
        () => (window as unknown as { farmUi: { getState(): { panel: string } } }).farmUi.getState().panel,
      );
      expect(active).toBe(expectedPanel);
    }

    // DEF-1 regression: floating HUD overlay button above an interactive building must NOT be hijacked by Phaser pointerdown
    const overlayResult = await page.evaluate(
      ({ wx, wy }) => {
        const g = (window as unknown as { farmValleyPreview: Game }).farmValleyPreview;
        const cam = g.scene.getScene('farm_valley').cameras.main;
        const origin = cam.getWorldPoint(0, 0);
        const sx = (wx - origin.x) * cam.zoom;
        const sy = (wy - origin.y) * cam.zoom;
        const ui = (window as unknown as { farmUi: { getState(): { setPanel(p: string | null): void } } })
          .farmUi;
        ui.getState().setPanel(null);
        const btn = document.createElement('button');
        btn.id = 'def1-hud-overlay-btn';
        btn.textContent = 'HUD';
        btn.style.cssText = `position:fixed;left:${sx - 24}px;top:${sy - 14}px;width:48px;height:28px;z-index:9999;`;
        let clicked = 0;
        btn.addEventListener('click', () => {
          clicked += 1;
          (window as unknown as { __def1Clicked?: number }).__def1Clicked = clicked;
        });
        document.body.appendChild(btn);
        return { sx, sy };
      },
      {
        wx: FARM_VALLEY_POIS.tractor_depot.x + FARM_VALLEY_POIS.tractor_depot.w / 2,
        wy: FARM_VALLEY_POIS.tractor_depot.y + FARM_VALLEY_POIS.tractor_depot.h - 40,
      },
    );
    await page.mouse.click(overlayResult.sx, overlayResult.sy);
    const afterOverlayClick = await page.evaluate(() => {
      document.getElementById('def1-hud-overlay-btn')?.remove();
      return {
        panel: (window as unknown as { farmUi: { getState(): { panel: string | null } } }).farmUi.getState()
          .panel,
        clicked: (window as unknown as { __def1Clicked?: number }).__def1Clicked ?? 0,
      };
    });
    expect(afterOverlayClick).toEqual({ panel: null, clicked: 1 });

    // Valley Flower Terrace & Highland plots retain exact interactive hit areas (60 & 75)
    for (const index of [60, 75]) {
      const r = getFarmValleyPlotRect(index);
      const screen = await page.evaluate((rect) => {
        const g = (window as unknown as { farmValleyPreview: Game }).farmValleyPreview;
        const cam = g.scene.getScene('farm_valley').cameras.main;
        const origin = cam.getWorldPoint(0, 0);
        return {
          x: (rect.x + rect.w / 2 - origin.x) * cam.zoom,
          y: (rect.y + rect.h / 2 - origin.y) * cam.zoom,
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

    // HD-2D Night Floating Market River Lantern Showcase (solarHour = 22)
    await page.evaluate(() => {
      const ui = (
        window as unknown as {
          farmUi: {
            getState(): {
              setWeatherOverride(w: {
                condition: string;
                precipitationMm: number;
                solarHour: number;
                windSpeedKmh: number;
                windDirectionDeg: number;
                temperatureC: number;
              }): void;
            };
          };
        }
      ).farmUi;
      ui.getState().setWeatherOverride({
        condition: 'clear',
        precipitationMm: 0,
        solarHour: 22,
        windSpeedKmh: 10,
        windDirectionDeg: 180,
        temperatureC: 24,
      });
    });
    await page.waitForTimeout(550);

    const nightStats = await page.evaluate(() => {
      const g = (window as unknown as { farmValleyPreview: Game }).farmValleyPreview;
      const scene = g.scene.getScene('farm_valley') as Phaser.Scene & ValleySceneInspection;
      return {
        ambientAlpha: scene.ambientOverlay?.alpha ?? 0,
        lanternAlpha: scene.farmLanternGlows?.[0]?.alpha ?? 0,
      };
    });
    expect(nightStats.ambientAlpha).toBeGreaterThan(0.3);
    expect(nightStats.lanternAlpha).toBeGreaterThan(0.4);

    if (shotDir) {
      await page.screenshot({ path: `${shotDir}/live_farm_valley_night.png` });
    }
    expect(errors).toEqual([]);
  });
});
