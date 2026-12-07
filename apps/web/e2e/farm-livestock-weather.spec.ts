import type { Game, GameObjects } from 'phaser';
import { expect, test } from '@playwright/test';

interface FarmSceneInspection {
  livestock?: { animals?: GameObjects.Sprite[] };
  farmLanternGlows?: GameObjects.Image[];
  precipSystem?: unknown;
  ambientOverlay?: { alpha?: number; fillColor?: number };
}

interface UiStoreInspection {
  farmUi: {
    getState(): {
      setWeatherOverride(override: {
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

test.describe('Farm Livestock, Weather & Details E2E', () => {
  test('livestock remain present in all pens, wander without disappearing, and respond to weather', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/e2e/fixtures/farm.html');

    // Wait until farm scene is fully active and livestock loaded
    await page.waitForFunction(() => {
      const g = (window as unknown as { farmPreview: Game }).farmPreview;
      const scene = g?.scene.getScene('farm') as unknown as FarmSceneInspection | undefined;
      return g?.scene.isActive('farm') && (scene?.livestock?.animals?.length ?? 0) >= 10;
    });

    await page.waitForTimeout(400);

    // 1. Verify all 6 livestock species exist across all pens & pond
    const animalStats = await page.evaluate(() => {
      const g = (window as unknown as { farmPreview: Game }).farmPreview;
      const scene = g.scene.getScene('farm') as unknown as FarmSceneInspection;
      const livestock = scene.livestock;
      const animals = (livestock?.animals ?? []) as GameObjects.Sprite[];

      return {
        totalAnimals: animals.length,
        aliveCount: animals.filter((a) => a.active && a.visible).length,
        kinds: animals.map((a) => a.getData('kind') as string),
        positions: animals.map((a) => ({
          kind: a.getData('kind'),
          x: a.x,
          y: a.y,
          depth: a.depth,
        })),
      };
    });

    expect(animalStats.totalAnimals).toBeGreaterThanOrEqual(12);
    expect(animalStats.aliveCount).toBe(animalStats.totalAnimals);

    expect(animalStats.kinds).toContain('chicken');
    expect(animalStats.kinds).toContain('cow');
    expect(animalStats.kinds).toContain('pig');
    expect(animalStats.kinds).toContain('goat');
    expect(animalStats.kinds).toContain('sheep');
    expect(animalStats.kinds.filter((kind) => kind === 'duck').length).toBeGreaterThanOrEqual(3);

    // 2. Verify expanded pixel-art farm props, orchard, beehives, waterwheel & carved lantern blooms
    const decorStats = await page.evaluate(() => {
      const g = (window as unknown as { farmPreview: Game }).farmPreview;
      const scene = g.scene.getScene('farm') as unknown as FarmSceneInspection & {
        children: { list: GameObjects.GameObject[] };
      };
      const images = scene.children.list.filter((o) => o.type === 'Image' || o.type === 'Sprite') as (
        GameObjects.Image | GameObjects.Sprite
      )[];

      return {
        hasProduceCrates: images.some((o) => o.texture.key === 'farm:produce_crates'),
        hasHayBales: images.some((o) => o.texture.key === 'farm:hay_bales'),
        hasAncientWell: images.some((o) => o.texture.key === 'farm:ancient_well'),
        hasScarecrow: images.some((o) => o.texture.key === 'farm:scarecrow'),
        hasWaterwheel: images.some((o) => o.texture.key === 'farm:waterwheel_aerator'),
        orchardCount: images.filter((o) => o.texture.key === 'farm:orchard_trees').length,
        beehiveCount: images.filter((o) => o.texture.key === 'farm:beehive').length,
        lanternGlowsCount: scene.farmLanternGlows?.length ?? 0,
      };
    });

    expect(decorStats.hasProduceCrates).toBe(true);
    expect(decorStats.hasHayBales).toBe(true);
    expect(decorStats.hasAncientWell).toBe(true);
    expect(decorStats.hasScarecrow).toBe(true);
    expect(decorStats.hasWaterwheel).toBe(true);
    expect(decorStats.orchardCount).toBe(6);
    expect(decorStats.beehiveCount).toBe(4);
    expect(decorStats.lanternGlowsCount).toBeGreaterThanOrEqual(12);

    // 3. Test that animals do NOT disappear over time (simulate 4 seconds)
    await page.waitForTimeout(4000);

    const postWanderStats = await page.evaluate(() => {
      const g = (window as unknown as { farmPreview: Game }).farmPreview;
      const scene = g.scene.getScene('farm') as unknown as FarmSceneInspection;
      const animals = (scene.livestock?.animals ?? []) as GameObjects.Sprite[];

      return {
        totalAnimals: animals.length,
        aliveCount: animals.filter((a) => a.active && a.visible).length,
      };
    });

    expect(postWanderStats.aliveCount).toBe(animalStats.totalAnimals);

    // 4. Test Weather & HD-2D Carved Night Lighting System applied to Farm Scene
    await page.evaluate(() => {
      const ui = (window as unknown as UiStoreInspection).farmUi;
      ui.getState().setWeatherOverride({
        condition: 'thunderstorm',
        precipitationMm: 18,
        solarHour: 22, // Night 10 PM
        windSpeedKmh: 28,
        windDirectionDeg: 210,
        temperatureC: 24,
      });
    });

    await page.waitForTimeout(550);

    const weatherEffects = await page.evaluate(() => {
      const g = (window as unknown as { farmPreview: Game }).farmPreview;
      const scene = g.scene.getScene('farm') as unknown as FarmSceneInspection;

      return {
        hasPrecipSystem: !!scene.precipSystem,
        ambientAlpha: scene.ambientOverlay?.alpha ?? 0,
        ambientColor: scene.ambientOverlay?.fillColor ?? 0,
        lanternGlowAlpha: scene.farmLanternGlows?.[0]?.alpha ?? 0,
      };
    });

    expect(weatherEffects.hasPrecipSystem).toBe(true);
    expect(weatherEffects.ambientAlpha).toBeGreaterThan(0.3);
    expect(weatherEffects.lanternGlowAlpha).toBeGreaterThan(0.4);

    await page.screenshot({ path: '../../output/live-farm-weather-verified.png' });

    expect(errors).toEqual([]);
  });
});
