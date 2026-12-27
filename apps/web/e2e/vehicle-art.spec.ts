import { expect, test } from '@playwright/test';
import { CANONICAL_VEHICLE_IDS, vehicleById } from '@cozy/game-data';
import type { Game, GameObjects } from 'phaser';
import type * as VehicleModule from '../src/art/vehicle';
import type * as Loader from '../src/art/vehicle-loader';

const roadIds = [...CANONICAL_VEHICLE_IDS, 'car_mercedes', 'car_sunset'];

test('all road vehicles have distinct detailed views shared by driving and shopping', async ({ page }) => {
  await page.goto('/e2e/fixtures/showroom.html');
  await expect(page.locator('canvas')).toBeVisible();
  const differences = await page.evaluate(async (ids) => {
    const path = '/src/art/vehicle-loader.ts';
    const loader = (await import(path)) as typeof Loader;
    const game = (window as unknown as { showroomPreview: Game }).showroomPreview;
    const scene = game.scene.getScene('showroom');
    const errors: string[] = [];
    const profiles = new Set<string>();
    for (const id of ids) {
      const sheet = await loader.loadVehicleSpritesheet(id);
      if (!sheet || sheet.width !== 576 || sheet.height !== 480) throw Error(id);
      const twoWheeler = !loader.resolveVehicleAssetPath(id)?.startsWith('cars/');
      const front = twoWheeler ? await loader.loadVehicleSpritesheet(id, true) : null;
      if (twoWheeler && (!front || front === sheet)) throw Error(id + '/missing foreground');
      const expected = document.createElement('canvas');
      expected.width = 144;
      expected.height = 120;
      const ctx = expected.getContext('2d')!;
      for (let d = 0; d < 4; d++) {
        const frames = new Set<string>();
        for (let f = 0; f < 4; f++) {
          ctx.clearRect(0, 0, 144, 120);
          ctx.drawImage(sheet, -144 * f, -120 * d);
          const png = expected.toDataURL();
          if (!f && d === 2) {
            if (profiles.has(png)) errors.push(id + '/duplicate');
            profiles.add(png);
          }
          frames.add(png);
          const key = loader.ensureVehicleTexture(scene, id, d, f);
          const road = scene.textures.get(key).getSourceImage() as HTMLCanvasElement;
          if (road.toDataURL() !== png) errors.push(id + '/road/' + d + '/' + f);
          if (!f && loader.shopPicture(id, d, () => {}).toDataURL() !== png) errors.push(id + '/shop/' + d);
          if (front && (d === 0 || d === 3)) {
            ctx.clearRect(0, 0, 144, 120);
            ctx.drawImage(front, -144 * f, -120 * d);
            const near = loader.ensureVehicleTexture(scene, id, d, f, true);
            const layer = scene.textures.get(near).getSourceImage() as HTMLCanvasElement;
            if (near === key || layer.toDataURL() !== expected.toDataURL() || road.toDataURL() !== png)
              errors.push(id + '/foreground/' + d + '/' + f);
          }
        }
        if (frames.size !== 4) errors.push(id + '/animation/' + d);
      }
    }
    return errors;
  }, roadIds);
  expect(differences).toEqual([]);
});

test('every canvas fallback frame matches its decoded PNG in a real browser', async ({ page }) => {
  await page.goto('/e2e/fixtures/showroom.html');
  const models = roadIds.map((id) => ({ id, path: vehicleById(id)!.assetPath! }));
  const results = await page.evaluate(async (models) => {
    const modulePath = '/src/art/vehicle.ts';
    const { vehicleCanvas } = (await import(modulePath)) as typeof VehicleModule;
    const differences: string[] = [];
    for (const { id, path } of models) {
      const image = new Image();
      image.src = `/vehicles/${path}/spritesheet.png`;
      await image.decode();
      for (let direction = 0; direction < 4; direction++) {
        for (let frame = 0; frame < 4; frame++) {
          const png = document.createElement('canvas');
          png.width = 48;
          png.height = 40;
          const ctx = png.getContext('2d')!;
          ctx.drawImage(image, frame * 48, direction * 40, 48, 40, 0, 0, 48, 40);
          const expected = ctx.getImageData(0, 0, 48, 40).data;
          const canvas = vehicleCanvas(id, direction, frame);
          const actual = canvas.getContext('2d')!.getImageData(0, 0, 48, 40).data;
          if (actual.some((value, i) => value !== expected[i]))
            differences.push(`${id}/${direction}/${frame}`);
          const transform = canvas.getContext('2d')!.getTransform();
          if (!transform.isIdentity) differences.push(`${id}: transform leak`);
        }
      }
    }
    return { frames: models.length * 16, differences };
  }, models);
  expect(results).toEqual({ frames: 384, differences: [] });
});

test('showroom retains all four detailed vehicle textures when PNG requests fail', async ({ page }) => {
  await page.route('**/vehicles/**/spritesheet.png', (route) => route.abort());
  await page.route('**/vehicles/**/detail.png', (route) => route.abort());
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/e2e/fixtures/showroom.html');
  await expect(page.locator('canvas')).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: '../../output/vehicles/showroom-png-offline.png' });
  const textures = await page.evaluate(() => {
    const game = (window as unknown as { showroomPreview: Game }).showroomPreview;
    const scene = game.scene.getScene('showroom');
    return scene.children.list
      .filter((object) => object.type === 'Image')
      .map((object) => (object as GameObjects.Image).texture)
      .filter((texture) => texture.key.startsWith('vehicle:'))
      .map((texture) => {
        const canvas = texture.getSourceImage() as HTMLCanvasElement;
        return (
          [...canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data].filter(
            (value, i) => i % 4 === 3 && value > 128,
          ).length /
          (canvas.width / 48) ** 2
        );
      });
  });
  expect(textures).toHaveLength(4);
  expect(textures.every((pixels) => pixels > 180)).toBe(true);
  expect(errors).toEqual([]);
});
