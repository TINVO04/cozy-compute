import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

interface RodDebugRow {
  id: string;
  avatarDepth: number;
  avatarX: number;
  avatarY: number;
  active: boolean;
  isReadyOnly: boolean;
  facingDir: number;
  boatId: string | null;
  rodId: string;
  rodDepth: number;
  lineDepth: number;
  handX: number;
  handY: number;
  rodTipX: number;
  rodTipY: number;
  bobberX: number;
  bobberY: number;
  rodLengthPx: number;
  castChargePower: number;
}

const shotsDir = process.env.ROD_SHOTS_DIR || '';
const saveShot = async (page: Page, name: string) => {
  if (!shotsDir) return;
  fs.mkdirSync(shotsDir, { recursive: true });
  await page.screenshot({ path: path.join(shotsDir, name) });
};

test.describe('Fishing Rod Visual Redesign', () => {
  test('renders rod strictly in front of boat_trawler hull in heavy rain and clears the bow', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: 1280, height: 720 });

    // 1. Active cast on boat_trawler in heavy rain (reproducing user screenshot scenario)
    await page.goto('/e2e/fixtures/fishing-rods.html?mode=trawler_rain&rod=rod_pro_carbon&state=cast');
    await page.waitForFunction(
      () =>
        typeof (window as unknown as { rodVisualDebug?: () => RodDebugRow[] }).rodVisualDebug ===
          'function' &&
        (window as unknown as { rodVisualDebug: () => RodDebugRow[] }).rodVisualDebug().length > 0,
    );
    await page.waitForTimeout(800);

    const rows = await page.evaluate(() =>
      (window as unknown as { rodVisualDebug: () => RodDebugRow[] }).rodVisualDebug(),
    );
    const trawler = rows[0]!;
    expect(trawler.active).toBe(true);
    expect(trawler.boatId).toBe('boat_trawler');
    // Critical fix #1: rod & line strictly render IN FRONT of the boat container!
    expect(trawler.rodDepth).toBeGreaterThan(trawler.avatarDepth);
    expect(trawler.lineDepth).toBeGreaterThan(trawler.avatarDepth);
    expect(trawler.rodDepth).toBeGreaterThan(trawler.lineDepth);
    // Critical fix #2: rod tip & bobber clear the 120px boat_trawler bow cleanly into open water!
    expect(Math.abs(trawler.rodTipX - trawler.avatarX)).toBeGreaterThanOrEqual(120);
    expect(Math.abs(trawler.bobberX - trawler.avatarX)).toBeGreaterThanOrEqual(142);
    expect(trawler.rodLengthPx).toBeGreaterThanOrEqual(115);
    await saveShot(page, '01-trawler-rain-carbon.png');

    // 2. Power-cast charge pullback on boat_trawler (rod visibly cocks backward + trajectory arc glued to tip)
    await page.goto(
      '/e2e/fixtures/fishing-rods.html?mode=trawler_rain&rod=rod_golden_legend&state=charge&power=0.88',
    );
    await page.waitForFunction(
      () =>
        typeof (window as unknown as { rodVisualDebug?: () => RodDebugRow[] }).rodVisualDebug ===
          'function' &&
        (window as unknown as { rodVisualDebug: () => RodDebugRow[] }).rodVisualDebug().length > 0,
    );
    await page.waitForTimeout(650);
    const chargeRow = (
      await page.evaluate(() =>
        (window as unknown as { rodVisualDebug: () => RodDebugRow[] }).rodVisualDebug(),
      )
    )[0]!;
    expect(chargeRow.rodDepth).toBeGreaterThan(chargeRow.avatarDepth);
    expect(chargeRow.castChargePower).toBeGreaterThan(0.8);
    expect(chargeRow.rodTipX).toBeGreaterThan(400); // never uninitialized (0, 0)
    // Pulled back towards stern (closer X than cast reach) and raised higher!
    expect(Math.abs(chargeRow.rodTipX - chargeRow.avatarX)).toBeLessThan(
      Math.abs(trawler.rodTipX - trawler.avatarX) - 12,
    );
    await saveShot(page, '02-trawler-power-charge.png');

    // 3. Bite & active reeling fight on boat_trawler with Eternal Cosmos rod
    await page.goto('/e2e/fixtures/fishing-rods.html?mode=trawler_rain&rod=rod_eternal_cosmos&state=reeling');
    await page.waitForFunction(
      () =>
        typeof (window as unknown as { rodVisualDebug?: () => RodDebugRow[] }).rodVisualDebug ===
          'function' &&
        (window as unknown as { rodVisualDebug: () => RodDebugRow[] }).rodVisualDebug().length > 0,
    );
    await page.waitForTimeout(650);
    const reelRow = (
      await page.evaluate(() =>
        (window as unknown as { rodVisualDebug: () => RodDebugRow[] }).rodVisualDebug(),
      )
    )[0]!;
    expect(reelRow.rodDepth).toBeGreaterThan(reelRow.avatarDepth);
    expect(reelRow.rodTipY).toBeGreaterThan(trawler.rodTipY + 10); // visibly bent downward under fish pull!
    await saveShot(page, '03-trawler-reeling-cosmos.png');

    expect(errors).toEqual([]);
  });

  test('all 4 boats, all 8 rod tiers, and Town Pier render with correct depth and bow clearance', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: 1280, height: 720 });

    // 1. All 4 boats side-by-side in OceanScene
    await page.goto('/e2e/fixtures/fishing-rods.html?mode=all_boats');
    await page.waitForFunction(
      () =>
        typeof (window as unknown as { rodVisualDebug?: () => RodDebugRow[] }).rodVisualDebug ===
          'function' &&
        (window as unknown as { rodVisualDebug: () => RodDebugRow[] }).rodVisualDebug().length === 4,
    );
    await page.waitForTimeout(450);
    const boatRows = await page.evaluate(() =>
      (window as unknown as { rodVisualDebug: () => RodDebugRow[] }).rodVisualDebug(),
    );
    for (const row of boatRows) {
      expect(row.rodDepth).toBeGreaterThan(row.avatarDepth);
      expect(row.lineDepth).toBeGreaterThan(row.avatarDepth);
      const minExpectedBobber = row.boatId === 'boat_trawler' ? 140 : 100;
      expect(Math.abs(row.bobberX - row.avatarX)).toBeGreaterThanOrEqual(minExpectedBobber);
    }
    await saveShot(page, '04-all-4-boats.png');

    // 2. All 8 rod tiers gallery
    await page.goto('/e2e/fixtures/fishing-rods.html?mode=rod_gallery');
    await page.waitForFunction(
      () =>
        typeof (window as unknown as { rodVisualDebug?: () => RodDebugRow[] }).rodVisualDebug ===
          'function' &&
        (window as unknown as { rodVisualDebug: () => RodDebugRow[] }).rodVisualDebug().length === 8,
    );
    await page.waitForTimeout(450);
    const galleryRows = await page.evaluate(() =>
      (window as unknown as { rodVisualDebug: () => RodDebugRow[] }).rodVisualDebug(),
    );
    expect(galleryRows).toHaveLength(8);
    for (const row of galleryRows) {
      expect(row.rodDepth).toBeGreaterThan(row.avatarDepth);
      expect(row.rodLengthPx).toBeGreaterThanOrEqual(80);
    }
    await saveShot(page, '05-all-8-rods-gallery.png');

    // 3. Town Pier (left, right, and south-facing stances)
    await page.goto('/e2e/fixtures/fishing-rods.html?mode=town_pier');
    await page.waitForFunction(
      () =>
        typeof (window as unknown as { rodVisualDebug?: () => RodDebugRow[] }).rodVisualDebug ===
          'function' &&
        (window as unknown as { rodVisualDebug: () => RodDebugRow[] }).rodVisualDebug().length === 3,
    );
    await page.waitForTimeout(450);
    const pierRows = await page.evaluate(() =>
      (window as unknown as { rodVisualDebug: () => RodDebugRow[] }).rodVisualDebug(),
    );
    expect(pierRows).toHaveLength(3);
    for (const row of pierRows) {
      expect(row.rodDepth).toBeGreaterThan(row.avatarDepth);
      expect(row.rodLengthPx).toBeGreaterThanOrEqual(52);
    }
    await saveShot(page, '06-town-pier-stances.png');

    expect(errors).toEqual([]);
  });
});
