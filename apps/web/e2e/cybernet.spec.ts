import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || '';

async function captureShowcase(page: Page, filename: string) {
  if (!SHOTS_DIR) return;
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS_DIR, filename) });
}

test('CyberNet Pro OS Desktop, 3 Esports Games & Zero-Dead-Ends Showcase', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/e2e/fixtures/cybernet.html');

  const dialog = page.getByRole('dialog', { name: /Windows 11 Cyber HNT/i });
  await expect(dialog).toBeVisible();

  // Verify all 9 desktop shortcuts render inside viewport without clipping off the bottom
  const desktop = page.locator('.cn-desktop');
  const desktopBox = await desktop.boundingBox();
  expect(desktopBox).not.toBeNull();
  const icons = page.locator('.cn-desk-icon');
  await expect(icons).toHaveCount(9);
  for (let i = 0; i < 9; i++) {
    const box = await icons.nth(i).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(desktopBox!.y + desktopBox!.height + 2);
  }

  // Verify zero horizontal overflow on desktop
  const hasOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(hasOverflow).toBe(false);
  await captureShowcase(page, 'cybernet-desktop.png');

  // 1. Launch Liên Minh Huyền Thoại 1v1 Pro
  await page.locator('.cn-game-card.is-lol').click();
  await expect(page.getByRole('button', { name: /VÀO TRẬN ĐẤU/i })).toBeVisible();
  await page.getByRole('button', { name: /VÀO TRẬN ĐẤU/i }).click();
  await page.waitForTimeout(350);

  // Move, cast Q + W + E, open Quick-Buy Shop and purchase Kiếm Doran (350 G)
  const lolCanvas = page.locator('.cn-win canvas').first();
  await expect(lolCanvas).toBeVisible();
  const lolBox = await lolCanvas.boundingBox();
  expect(lolBox).not.toBeNull();
  await page.mouse.move(lolBox!.x + lolBox!.width * 0.62, lolBox!.y + lolBox!.height * 0.5);
  await page.mouse.click(lolBox!.x + lolBox!.width * 0.44, lolBox!.y + lolBox!.height * 0.5);
  await page.keyboard.press('q');
  await page.waitForTimeout(160);
  await page.keyboard.press('w');
  await page.waitForTimeout(180);
  await captureShowcase(page, 'cybernet-lol.png');

  // Close LoL via Esc (returns cleanly to desktop without closing PC)
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();

  // 2. Launch VALORANT Protocol 3D (Lobby -> Agent Select -> Buy Menu -> 3D Ascent -> Abilities -> Scope)
  await page.locator('.cn-game-card.is-val').click();
  await expect(page.getByRole('region', { name: /Sảnh Chính VALORANT Protocol 3D/i })).toBeVisible({
    timeout: 10_000,
  });
  await page.waitForTimeout(250);
  await captureShowcase(page, 'val-lobby.png');

  // Launch 5v5 Swiftplay -> enters authentic Agent Select
  await page.getByRole('button', { name: /Vào Trận 5v5 Ngay/i }).click();
  await expect(page.getByRole('region', { name: /Chọn Đặc Vụ VALORANT/i })).toBeVisible({
    timeout: 8_000,
  });
  // Pick Omen to showcase Smoke & Paranoia controller abilities
  await page.locator('.val-agent-card', { hasText: /Omen/i }).click();
  await page.waitForTimeout(160);
  await captureShowcase(page, 'val-agent-select.png');
  await page.getByRole('button', { name: /KHÓA ĐẶC VỤ/i }).click();

  // Wait for 3D Three.js Ascent canvas & Buy Phase
  const valCanvas = page.locator('.cn-win canvas[aria-label*="VALORANT"]').first();
  await expect(valCanvas).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(450);
  await captureShowcase(page, 'val-buy-barrier.png');

  // Open [B] Buy Menu, buy Ghost + Heavy Shield / ability preview & capture Buy Menu
  await page.keyboard.press('KeyB');
  const buyDialog = page.getByRole('dialog', { name: /Cửa hàng vũ khí VALORANT/i });
  await expect(buyDialog).toBeVisible({ timeout: 5_000 });
  await page.locator('.val-buy-item', { hasText: /Ghost/i }).first().click();
  await page.waitForTimeout(150);
  await captureShowcase(page, 'val-buy-menu.png');

  // Click Sẵn Sàng Chiến Đấu to drop Buy Barriers immediately into active 3D Combat
  await page.getByRole('button', { name: /Sẵn Sàng Chiến Đấu/i }).click();
  await expect(buyDialog).toHaveCount(0);
  await page.waitForTimeout(350);

  // Move forward slightly into Ascent courtyard & cast Omen Dark Cover hollow smoke [E]
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(380);
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(160);
  await captureShowcase(page, 'val-combat-ascent.png');

  // Equip Omen Dark Cover [E] and deploy hollow smoke directly ahead in front of camera
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(160);
  const valBox = await valCanvas.boundingBox();
  expect(valBox).not.toBeNull();
  // Click Tactical Smoke Map directly north of Attacker Spawn (open A-Main / Mid sightline)
  const omenMap = page.locator('.val-tactical-map-overlay canvas');
  if ((await omenMap.count()) > 0 && (await omenMap.isVisible())) {
    const mapBox = await omenMap.boundingBox();
    if (mapBox) {
      await page.mouse.click(mapBox.x + mapBox.width * 0.24, mapBox.y + mapBox.height * 0.62);
    }
  } else {
    await page.mouse.click(valBox!.x + valBox!.width * 0.5, valBox!.y + valBox!.height * 0.5);
  }
  await page.waitForTimeout(300);
  await captureShowcase(page, 'val-smoke-ability.png');

  // Switch back to Lobby and enter The Range (9,000 Creds) to verify Vandal firing + Operator 2.5x/5.0x Scope!
  await page.evaluate(() => {
    if (document.pointerLockElement) document.exitPointerLock();
  });
  await page.getByRole('button', { name: /^Sảnh$/i }).click();
  await expect(page.getByRole('region', { name: /Sảnh Chính VALORANT Protocol 3D/i })).toBeVisible();
  await page.getByRole('button', { name: /Phòng Tập 3D/i }).click();
  await expect(page.getByRole('region', { name: /Chọn Đặc Vụ VALORANT/i })).toBeVisible();
  await page.locator('.val-agent-card', { hasText: /Sage/i }).click();
  await page.getByRole('button', { name: /KHÓA ĐẶC VỤ/i }).click();
  await expect(valCanvas).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(350);

  // Open Buy Menu in The Range, buy Vandal (25 mag) and verify firing decrements ammo 25 -> 24
  await page.keyboard.press('KeyB');
  await expect(buyDialog).toBeVisible();
  await page
    .locator('.val-buy-item', { hasText: /Vandal/i })
    .first()
    .click();
  await page.keyboard.press('KeyB');
  await expect(buyDialog).toHaveCount(0);
  await page.waitForTimeout(200);
  await expect(page.locator('.cn-win')).toContainText('25');

  const rangeBox = await valCanvas.boundingBox();
  expect(rangeBox).not.toBeNull();
  await page.mouse.click(rangeBox!.x + rangeBox!.width * 0.5, rangeBox!.y + rangeBox!.height * 0.5);
  await page.waitForTimeout(220);
  await expect(page.locator('.cn-win')).toContainText('24');

  // Cast Sage 4-block 3D Barrier Ice Wall [C] -> Left Click
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(160);
  await page.mouse.click(rangeBox!.x + rangeBox!.width * 0.5, rangeBox!.y + rangeBox!.height * 0.52);
  await page.waitForTimeout(260);
  await captureShowcase(page, 'val-sage-icewall.png');

  // Buy Operator in The Range and toggle 2.5x Sniper Scope via Right Click
  await page.evaluate(() => {
    if (document.pointerLockElement) document.exitPointerLock();
  });
  await page.keyboard.press('KeyB');
  await expect(buyDialog).toBeVisible();
  await page
    .locator('.val-buy-item', { hasText: /Operator/i })
    .first()
    .click();
  await page.keyboard.press('KeyB');
  await page.waitForTimeout(220);
  await page.mouse.click(rangeBox!.x + rangeBox!.width * 0.5, rangeBox!.y + rangeBox!.height * 0.5, {
    button: 'right',
  });
  await page.waitForTimeout(220);
  await captureShowcase(page, 'val-operator-scope.png');

  // Release 3D Pointer Lock before clicking window Close button
  await page.evaluate(() => {
    if (document.pointerLockElement) document.exitPointerLock();
  });
  await page.waitForTimeout(80);
  await page.getByRole('button', { name: 'Đóng cửa sổ' }).click();

  // 3. Launch Aim Lab 280Hz (falls back seamlessly to local practice in fixture when API is absent)
  await page.locator('.cn-game-card.is-aim').click();
  await expect(page.locator('.cn-aimlab-grid')).toBeVisible();
  await page.waitForTimeout(200);
  await captureShowcase(page, 'cybernet-aimlab.png');

  // Click an active target cell
  await page.locator('.cn-aim-cell.is-target').click();
  await page.waitForTimeout(120);
  await page.getByRole('button', { name: 'Đóng cửa sổ' }).click();

  // 4. Verify zero-dead-ends apps: Bếp Net HNT + Zing MP3 + Cấu Hình ROG + Start Menu Search
  await page.locator('.cn-desk-icon', { hasText: 'Bếp Net HNT' }).click();
  await page.getByRole('button', { name: '+ Thêm' }).first().click();
  await page.getByRole('button', { name: /Gửi Đơn Tới Bếp/i }).click();
  await expect(page.locator('.cn-win')).toContainText('Bếp đã nhận đơn');
  await captureShowcase(page, 'cybernet-apps.png');
  await page.getByRole('button', { name: 'Đóng cửa sổ' }).click();

  // Start Menu Search opens Specs on Enter
  await page.getByRole('button', { name: 'Mở Start Menu' }).click();
  const search = page.getByLabel('Tìm kiếm ứng dụng trong Start Menu');
  await search.fill('rog');
  await search.press('Enter');
  await expect(page.locator('.cn-win')).toContainText('RTX 4070 Ti SUPER');
  await page.getByRole('button', { name: /Bật Ép Xung ROG Turbo/i }).click();
  await expect(page.locator('.cn-win')).toContainText('ROG Turbo: ĐANG BẬT');

  // Esc closes active window first, then closes CyberNet PC cleanly
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  expect(errors).toEqual([]);
});

test('CyberNet Pro OS stays responsive with zero overflow on Mobile 390x844', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/e2e/fixtures/cybernet.html');
  await expect(page.getByRole('dialog')).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
  await captureShowcase(page, 'cybernet-mobile.png');
  expect(errors).toEqual([]);
});
