import fs from 'node:fs';
import path from 'node:path';
import type { Game } from 'phaser';
import { expect, test } from '@playwright/test';

const SHOTS_DIR = path.resolve(
  process.env.STUDIO_VISUAL_DIR ??
    path.resolve(import.meta.dirname, '../../../.agents/studio/artifacts/visual/latest'),
);

interface CaptureRecord {
  id: string;
  label: string;
  file: string;
  pageErrors: string[];
  width: number;
  height: number;
}

const INTERIOR_SCENES = [
  { id: '02-comga', sceneKey: 'comga', label: 'Quán Cơm Gà 68' },
  { id: '03-cybernet', sceneKey: 'cybernet', label: 'CyberNet HNT' },
  { id: '04-bida', sceneKey: 'bida', label: 'CLB Bida H2S' },
  { id: '05-company', sceneKey: 'company', label: 'Văn phòng VietProDev' },
  { id: '06-university', sceneKey: 'university', label: 'Đại học DNTU' },
] as const;

const WORLD_FIXTURES = [
  { id: '01-town', url: '/e2e/fixtures/town.html', label: 'Thị Trấn Biên Hòa' },
  { id: '07-apartment', url: '/e2e/fixtures/apartment.html', label: 'Căn Hộ Cá Nhân' },
  { id: '08-farm', url: '/e2e/fixtures/farm.html', label: 'Nông Trại' },
  { id: '09-farm-valley', url: '/e2e/fixtures/farm-valley.html', label: 'Thung Lũng Hoa' },
  { id: '10-cave', url: '/e2e/fixtures/cave.html', label: 'Hang Ngọc' },
  { id: '11-martial', url: '/e2e/fixtures/martial.html', label: 'Võ Đường' },
  { id: '12-showroom', url: '/e2e/fixtures/showroom.html', label: 'Showroom Gara Bạc Hà' },
  { id: '13-river', url: '/e2e/fixtures/river.html', label: 'Sông Đồng Nai & Bến Câu Cá' },
] as const;

test.describe('Cozy Perfection Studio — Visual Critic Capture Suite (13 Worlds & Venues)', () => {
  const records: CaptureRecord[] = [];

  test.beforeAll(() => {
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
  });

  test.afterAll(() => {
    fs.writeFileSync(
      path.join(SHOTS_DIR, 'manifest.json'),
      JSON.stringify({ capturedAt: new Date().toISOString(), count: records.length, records }, null, 2),
      'utf8',
    );
  });

  test('captures all 5 interior venues cleanly with zero page errors', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/e2e/fixtures/interiors.html');
    await page.waitForFunction(() =>
      Boolean((window as unknown as { interiorPreview?: Game }).interiorPreview),
    );
    await page.waitForSelector('canvas', { timeout: 15_000 });

    let activeKey = 'company';
    for (const item of INTERIOR_SCENES) {
      const startErrs = errors.length;
      await page.evaluate(
        ({ prev, next }) => {
          const game = (window as unknown as { interiorPreview: Game }).interiorPreview;
          if (prev !== next) {
            if (game.scene.isActive(prev)) game.scene.stop(prev);
            game.scene.start(next);
          }
        },
        { prev: activeKey, next: item.sceneKey },
      );
      activeKey = item.sceneKey;
      await page.waitForFunction(
        (key) => (window as unknown as { interiorPreview: Game }).interiorPreview.scene.isActive(key),
        item.sceneKey,
      );
      await page.waitForTimeout(700);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);

      const dest = path.join(SHOTS_DIR, `${item.id}.png`);
      await page.screenshot({ path: dest });
      const shotErrors = errors.slice(startErrs);
      records.push({
        id: item.id,
        label: item.label,
        file: dest,
        pageErrors: shotErrors,
        width: 1280,
        height: 720,
      });
      expect(shotErrors, `Unexpected errors in ${item.label}`).toEqual([]);
    }
  });

  for (const fx of WORLD_FIXTURES) {
    test(`captures ${fx.label} (${fx.id}) with zero page errors`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      const errors: string[] = [];
      page.on('pageerror', (err) => errors.push(err.message));

      await page.goto(fx.url);
      await page.waitForSelector('canvas', { timeout: 20_000 });
      await page.waitForTimeout(900);

      const box = await page.locator('canvas').first().boundingBox();
      expect(
        box && box.width > 200 && box.height > 200,
        `Canvas rendered properly for ${fx.label}`,
      ).toBeTruthy();

      const dest = path.join(SHOTS_DIR, `${fx.id}.png`);
      await page.screenshot({ path: dest });
      records.push({
        id: fx.id,
        label: fx.label,
        file: dest,
        pageErrors: errors,
        width: 1280,
        height: 720,
      });
      expect(errors, `Unexpected errors in ${fx.label}`).toEqual([]);
    });
  }
});
