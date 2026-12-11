#!/usr/bin/env node
/**
 * Renders all 2x HD Cozy Illustrated Farm Sprite Sheets cleanly via headless Chromium (Playwright)
 * directly to apps/web/public/farm/sprites/ and apps/web/public/farm/foliage/,
 * updates sprites_manifest.json, and emits a QA contact sheet for visual audit.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import {
  buildBeesSheetSvg,
  buildChickenSheetSvg,
  buildCowSheetSvg,
  buildDuckSheetSvg,
  buildGoatSheetSvg,
  buildPigSheetSvg,
  buildSheepSheetSvg,
} from './livestock_svg.mjs';
import { buildCropsAtlasSvg } from './crops_svg.mjs';
import { buildFarmIconsAtlasSvg, buildOrchardTreesSvg, buildPlotBedsSvg } from './orchard_and_beds_svg.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../..');
const SPRITES_DIR = path.join(ROOT, 'apps/web/public/farm/sprites');
const FOLIAGE_DIR = path.join(ROOT, 'apps/web/public/farm/foliage');
const MANIFEST_PATH = path.join(SPRITES_DIR, 'sprites_manifest.json');

const require = createRequire(path.join(ROOT, 'apps/web/package.json'));
const { chromium } = require('@playwright/test');

const JOBS = [
  {
    name: 'livestock_chicken',
    out: path.join(SPRITES_DIR, 'livestock_chicken.png'),
    build: buildChickenSheetSvg,
  },
  { name: 'livestock_duck', out: path.join(SPRITES_DIR, 'livestock_duck.png'), build: buildDuckSheetSvg },
  { name: 'livestock_cow', out: path.join(SPRITES_DIR, 'livestock_cow.png'), build: buildCowSheetSvg },
  { name: 'livestock_pig', out: path.join(SPRITES_DIR, 'livestock_pig.png'), build: buildPigSheetSvg },
  { name: 'livestock_goat', out: path.join(SPRITES_DIR, 'livestock_goat.png'), build: buildGoatSheetSvg },
  { name: 'livestock_sheep', out: path.join(SPRITES_DIR, 'livestock_sheep.png'), build: buildSheepSheetSvg },
  { name: 'livestock_bees', out: path.join(SPRITES_DIR, 'livestock_bees.png'), build: buildBeesSheetSvg },
  { name: 'crops_atlas', out: path.join(SPRITES_DIR, 'crops_atlas.png'), build: buildCropsAtlasSvg },
  { name: 'plot_beds', out: path.join(SPRITES_DIR, 'plot_beds.png'), build: buildPlotBedsSvg },
  {
    name: 'farm_icons_atlas',
    out: path.join(SPRITES_DIR, 'farm_icons_atlas.png'),
    build: buildFarmIconsAtlasSvg,
  },
  { name: 'orchard_trees', out: path.join(FOLIAGE_DIR, 'orchard_trees.png'), build: buildOrchardTreesSvg },
];

async function main() {
  const channel = process.env.PLAYWRIGHT_CHANNEL || 'chrome';
  const browser = await chromium.launch({ headless: true, channel });
  try {
    const context = await browser.newContext({ deviceScaleFactor: 1 });
    const page = await context.newPage();

    for (const job of JOBS) {
      const { width, height, svg } = job.build();
      await page.setViewportSize({ width, height });
      await page.setContent(
        `<!doctype html><html><body style="margin:0;padding:0;background:transparent;overflow:hidden;">${svg}</body></html>`,
        { waitUntil: 'load' },
      );
      await fs.mkdir(path.dirname(job.out), { recursive: true });
      await page.screenshot({
        path: job.out,
        omitBackground: true,
        clip: { x: 0, y: 0, width, height },
      });
      console.log(`Rendered ${job.name}: ${width}x${height} -> ${path.relative(ROOT, job.out)}`);
    }

    // Update sprites_manifest.json with exact 2x HD frame sizes
    const manifest = JSON.parse(await fs.readFile(MANIFEST_PATH, 'utf8'));
    manifest.plotBeds.frameWidth = 112;
    manifest.plotBeds.frameHeight = 96;
    manifest.crops.frameWidth = 112;
    manifest.crops.frameHeight = 120;
    manifest.livestock.chicken.frameWidth = 64;
    manifest.livestock.chicken.frameHeight = 64;
    manifest.livestock.duck.frameWidth = 64;
    manifest.livestock.duck.frameHeight = 64;
    manifest.livestock.cow.frameWidth = 104;
    manifest.livestock.cow.frameHeight = 88;
    manifest.livestock.pig.frameWidth = 88;
    manifest.livestock.pig.frameHeight = 72;
    manifest.livestock.goat.frameWidth = 88;
    manifest.livestock.goat.frameHeight = 80;
    manifest.livestock.sheep.frameWidth = 88;
    manifest.livestock.sheep.frameHeight = 80;
    manifest.livestock.bees.frameWidth = 64;
    manifest.livestock.bees.frameHeight = 64;
    manifest.icons.frameWidth = 64;
    manifest.icons.frameHeight = 64;
    manifest.orchard.frameWidth = 192;
    manifest.orchard.frameHeight = 224;
    await fs.writeFile(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    console.log('Updated sprites_manifest.json with 2x HD dimensions.');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
