import { expect, test, type Page } from '@playwright/test';
import { CAVE_BIOMES, CAVE_WEAPONS } from '@cozy/game-data';
import path from 'node:path';

interface FixtureHandle {
  sent: Array<{ type: string; [key: string]: unknown }>;
  clearSent: () => void;
  setReduced: (reduced: boolean) => void;
  showFloor: (floor: number) => void;
  showScenario: (
    name:
      | 'camp'
      | 'fungus-combat'
      | 'lava-combat'
      | 'boss-18'
      | 'amber-boss-5'
      | 'frost-boss-10'
      | 'blessing-modal'
      | 'forge-modal'
      | 'map-modal',
  ) => void;
  showEffect: (effect: Record<string, unknown>) => void;
  showMartial: (effect: Record<string, unknown>) => void;
  emitTrade: (result: { ok: boolean; message?: string }) => void;
  openShop: (tab?: 'forge' | 'map') => void;
  closePanel: () => void;
  getState: () => {
    floor: number | null;
    biomeId: string | null;
    bossName: string | null;
    tweenCount: number;
    panel: string | null;
    reducedMotion: boolean;
  };
}

function shotPath(filename: string): string {
  const dir = process.env.E2E_SHOTS_DIR || path.resolve(process.cwd(), '../../output');
  return path.join(dir, filename);
}

async function waitForCaveFixture(page: Page) {
  await page.waitForFunction(() => {
    const w = window as unknown as {
      cavePreview?: { scene: { isActive(key: string): boolean } };
      caveFixture?: FixtureHandle;
    };
    return Boolean(w.cavePreview?.scene.isActive('cave') && w.caveFixture?.getState().floor !== null);
  });
}

async function assertNoHudOverflow(page: Page, width: number, height: number) {
  const checks = await page.evaluate(
    ({ vw, vh }) => {
      const selectors = [
        '.cave-status',
        '.cave-top-right',
        '.cave-boss-bar',
        '.cave-dock',
        '.cave-blessing-modal',
        '.modal',
      ];
      const issues: string[] = [];
      for (const sel of selectors) {
        const el = document.querySelector<HTMLElement>(sel);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (rect.left < -1) issues.push(`${sel} overflows left (${rect.left.toFixed(1)})`);
        if (rect.right > vw + 1) issues.push(`${sel} overflows right (${rect.right.toFixed(1)} > ${vw})`);
        if (rect.top < -1) issues.push(`${sel} overflows top (${rect.top.toFixed(1)})`);
        if (rect.bottom > vh + 1) issues.push(`${sel} overflows bottom (${rect.bottom.toFixed(1)} > ${vh})`);
      }

      // Verify top-left status, top-center boss bar, and top-right progress card do not collide.
      const statusEl = document.querySelector<HTMLElement>('.cave-status');
      const bossEl = document.querySelector<HTMLElement>('.cave-boss-bar');
      const rightEl = document.querySelector<HTMLElement>('.cave-top-right');
      const intersects = (a: DOMRect, b: DOMRect) =>
        a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

      if (
        statusEl &&
        bossEl &&
        intersects(statusEl.getBoundingClientRect(), bossEl.getBoundingClientRect())
      ) {
        issues.push('.cave-status overlaps .cave-boss-bar');
      }
      if (bossEl && rightEl && intersects(bossEl.getBoundingClientRect(), rightEl.getBoundingClientRect())) {
        issues.push('.cave-boss-bar overlaps .cave-top-right');
      }
      if (
        statusEl &&
        rightEl &&
        intersects(statusEl.getBoundingClientRect(), rightEl.getBoundingClientRect())
      ) {
        issues.push('.cave-status overlaps .cave-top-right');
      }

      // Verify keycap badges (<kbd>) inside action dock slots never collide with slot icons (<svg>).
      for (const slot of document.querySelectorAll<HTMLElement>('.cave-slot')) {
        const kbd = slot.querySelector<HTMLElement>('kbd');
        const svg = slot.querySelector<SVGElement>('svg');
        if (kbd && svg && intersects(kbd.getBoundingClientRect(), svg.getBoundingClientRect())) {
          issues.push(`${slot.className} <kbd> (${kbd.textContent}) overlaps <svg> icon`);
        }
      }

      return issues;
    },
    { vw: width, vh: height },
  );
  expect(checks).toEqual([]);
}

test.describe('Crystal Cave V2 visual & interactive E2E', () => {
  test('renders Camp, all 6 biomes, Boss Floor 18, Blessing & Forge modals cleanly with zero errors', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/e2e/fixtures/cave.html');
    await waitForCaveFixture(page);
    await expect(page.locator('canvas')).toHaveAttribute('width', '1280');
    await expect(page.locator('canvas')).toHaveAttribute('height', '720');

    // 1. Floor 0: Trạm Cửa Hang Ngọc
    await page.evaluate(() =>
      (window as unknown as { caveFixture: FixtureHandle }).caveFixture.showScenario('camp'),
    );
    await page.waitForTimeout(160);
    await expect(page.getByLabel('Trạng thái thám hiểm Hang Ngọc')).toBeVisible();
    await expect(page.getByText('Trạm Cửa Hang', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Lò Rèn & Bình Máu/ })).toBeEnabled();
    await expect(page.getByRole('button', { name: /Bản Đồ 6 Vùng/ })).toBeEnabled();
    await assertNoHudOverflow(page, 1280, 720);
    await page.screenshot({ path: shotPath('cave-01-camp.png') });

    // 2. Verify all 6 biomes render cleanly without HUD overflow or errors
    for (const biome of CAVE_BIOMES) {
      await page.evaluate(
        (floor) => (window as unknown as { caveFixture: FixtureHandle }).caveFixture.showFloor(floor),
        biome.checkpointFloor,
      );
      await page.waitForTimeout(110);
      await expect(page.locator('.cave-biome-badge')).toContainText(biome.name);
      await expect(page.locator('.cave-floor-pill')).toContainText(`TẦNG ${biome.checkpointFloor}/18`);
      await assertNoHudOverflow(page, 1280, 720);
    }

    // 3. Glowing Fungus Biome Combat Showcase (Floor 7) + combat VFX
    await page.evaluate(() => {
      const fx = (window as unknown as { caveFixture: FixtureHandle }).caveFixture;
      fx.showScenario('fungus-combat');
      fx.showEffect({ kind: 'slash', x: 560, y: 390, angle: 0, color: 0x8af5de });
      fx.showEffect({ kind: 'crit', x: 640, y: 360, amount: 88, label: 'CHÍ MẠNG!' });
      fx.showEffect({ kind: 'dodge', x: 420, y: 420 });
    });
    await page.waitForTimeout(150);
    await expect(page.locator('.cave-biome-badge')).toContainText('Rừng Nấm Dạ Quang');
    await expect(page.locator('.cave-combo-card')).toContainText('11');
    await expect(page.locator('.cave-blessings-strip')).toContainText('Hút máu');
    await assertNoHudOverflow(page, 1280, 720);
    await page.screenshot({ path: shotPath('cave-02-fungus-combat.png') });

    // 4. Ancient Forge Lava Biome Mini-Boss Combat Showcase (Floor 15)
    await page.evaluate(() => {
      const fx = (window as unknown as { caveFixture: FixtureHandle }).caveFixture;
      fx.showScenario('lava-combat');
      fx.showEffect({ kind: 'hit', x: 740, y: 400, amount: 115, color: 0xf97316 });
      fx.showEffect({ kind: 'potion', x: 380, y: 430, amount: 45 });
    });
    await page.waitForTimeout(150);
    await expect(page.locator('.cave-biome-badge')).toContainText('Lò Rèn Dung Nham Cổ');
    await expect(page.getByLabel(/Thanh máu Boss Hỏa Ngục Thần Tượng/)).toBeVisible();
    await assertNoHudOverflow(page, 1280, 720);
    await page.screenshot({ path: shotPath('cave-03-lava-combat.png') });

    // 5. Final Boss Floor 18 + Boss Health Bar + Enraged Phase + Low HP warning
    await page.evaluate(() => {
      const fx = (window as unknown as { caveFixture: FixtureHandle }).caveFixture;
      fx.showScenario('boss-18');
      fx.showEffect({ kind: 'crit', x: 600, y: 330, amount: 224, label: 'CHÍ MẠNG!' });
      fx.showEffect({
        kind: 'boss_phase',
        x: 780,
        y: 440,
        label: 'GIAI ĐOẠN 2 · CUỒNG NỘ!',
        color: 0xe879f9,
      });
      fx.showMartial({ skill: 'spin', phase: 'cast', x: 540, y: 416, angle: 0 });
    });
    await page.waitForTimeout(160);
    await expect(page.locator('.cave-biome-badge')).toContainText('Thánh Địa Hư Không');
    await expect(page.getByLabel(/Thanh máu Boss Chúa Tể Hư Không Cổ Đại/)).toBeVisible();
    await expect(page.locator('.cave-boss-phase')).toContainText('Giai đoạn 2/3');
    await expect(page.locator('.cave-boss-phase')).toContainText('CUỒNG NỘ');
    await expect(page.locator('.cave-combo-card')).toContainText('CHÍ MẠNG');
    await expect(page.locator('.cave-low-tag')).toContainText('NGUY HIỂM');
    await assertNoHudOverflow(page, 1280, 720);
    await page.screenshot({ path: shotPath('cave-04-boss-18.png') });

    // 6. Roguelite Blessing Picker Modal (3 cards)
    await page.evaluate(() =>
      (window as unknown as { caveFixture: FixtureHandle }).caveFixture.showScenario('blessing-modal'),
    );
    await page.waitForTimeout(180);
    const blessingDialog = page.getByRole('dialog');
    await expect(blessingDialog).toBeVisible();
    await expect(blessingDialog).toContainText('Chọn Cổ Ngữ Chúc Phúc');
    await expect(blessingDialog.locator('.cave-blessing-card')).toHaveCount(3);
    await assertNoHudOverflow(page, 1280, 720);
    await page.screenshot({ path: shotPath('cave-05-blessing-modal.png') });

    // 7. Blacksmith Forge Modal (every weapon, Potions, 5 Ores)
    await page.evaluate(() =>
      (window as unknown as { caveFixture: FixtureHandle }).caveFixture.showScenario('forge-modal'),
    );
    await page.waitForTimeout(180);
    const shopDialog = page.getByRole('dialog');
    await expect(shopDialog).toBeVisible();
    await expect(shopDialog).toContainText(`Lò rèn · ${CAVE_WEAPONS.length} vũ khí`);
    for (const sword of CAVE_WEAPONS) {
      await expect(shopDialog).toContainText(sword.name);
    }
    await expect(shopDialog).toContainText('Bình Huyết Ngọc');
    await expect(shopDialog).toContainText('Thu Mua 5 Loại Quặng');
    await assertNoHudOverflow(page, 1280, 720);
    await page.screenshot({ path: shotPath('cave-06-forge-modal.png') });

    // 8. 6 Biomes Map & Floor Teleport Tab inside Camp Modal
    await page.getByRole('tab', { name: /Bản Đồ 6 Vùng/ }).click();
    await page.waitForTimeout(150);
    for (const biome of CAVE_BIOMES) {
      await expect(shopDialog).toContainText(biome.name);
    }
    await assertNoHudOverflow(page, 1280, 720);
    await page.screenshot({ path: shotPath('cave-07-biome-map-modal.png') });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('keyboard shortcuts, combat dock, blessing capture keys and forge/map actions work smoothly', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/e2e/fixtures/cave.html?scenario=fungus-combat');
    await waitForCaveFixture(page);

    // Clear initial sent messages and test combat keyboard shortcuts (including skills 6-8!)
    await page.evaluate(() => (window as unknown as { caveFixture: FixtureHandle }).caveFixture.clearSent());
    // Blows are struck by a character, and this page has none: they are tried in the room's own tests.
    await page.keyboard.press('Shift');
    await page.keyboard.press('h');
    await page.keyboard.press('e');
    await page.keyboard.press('3');
    await page.keyboard.press('6');
    await page.keyboard.press('7');
    await page.keyboard.press('8');

    const combatSent = await page.evaluate(
      () => (window as unknown as { caveFixture: FixtureHandle }).caveFixture.sent,
    );
    expect(combatSent).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'cave:action', action: 'dodge' }),
        expect.objectContaining({ type: 'cave:action', action: 'potion' }),
        expect.objectContaining({ type: 'cave:action', action: 'interact' }),
        expect.objectContaining({ type: 'cave:action', action: 'cast', skill: 'spin' }),
        expect.objectContaining({ type: 'cave:action', action: 'cast', skill: 'rain' }),
        expect.objectContaining({ type: 'cave:action', action: 'cast', skill: 'step' }),
        expect.objectContaining({ type: 'cave:action', action: 'cast', skill: 'heal' }),
      ]),
    );

    // Verify all 8 martial skills are rendered visibly with zero clipping even at sidebar-constrained 956px canvas width
    await expect(page.locator('.cave-skill')).toHaveCount(8);
    await page.setViewportSize({ width: 956, height: 720 });
    await page.waitForTimeout(80);
    await assertNoHudOverflow(page, 956, 720);
    await page.setViewportSize({ width: 1280, height: 720 });

    // Verify Retreat button is isolated in top-right and ALWAYS asks for confirmation (anti-misclick!)
    await page.evaluate(() => (window as unknown as { caveFixture: FixtureHandle }).caveFixture.clearSent());
    await page.getByRole('button', { name: /Rút về Trạm Cửa Hang/ }).click();
    const confirmDialog = page.getByRole('dialog');
    await expect(confirmDialog).toContainText('Rút về Trạm Cửa Hang?');
    if (process.env.E2E_SHOTS_DIR) {
      await page.screenshot({ path: shotPath('cave-08-confirm-retreat.png') });
    }
    await confirmDialog.getByRole('button', { name: 'Hủy' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const afterCancel = await page.evaluate(
      () => (window as unknown as { caveFixture: FixtureHandle }).caveFixture.sent,
    );
    expect(afterCancel.some((m) => m.action === 'retreat')).toBe(false);

    await page.getByRole('button', { name: /Rút về Trạm Cửa Hang/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Rút về Cửa Hang' }).click();
    const afterConfirm = await page.evaluate(
      () => (window as unknown as { caveFixture: FixtureHandle }).caveFixture.sent,
    );
    expect(afterConfirm).toContainEqual({ type: 'cave:action', action: 'retreat' });

    // Verify Action Dock buttons (cooldown disabled states & active clicks)
    await expect(page.getByRole('button', { name: /Phím 3 · Liên hoa kiếm/ })).toBeEnabled();
    await expect(page.getByRole('button', { name: /Phím 4 · Kim chung tráo/ })).toBeDisabled();
    await expect(page.getByRole('button', { name: /Phím 6 · Vạn kiếm trận/ })).toBeEnabled();
    await expect(page.getByRole('button', { name: /Phím 8 · Hồi nguyên/ })).toBeEnabled();
    await expect(page.getByRole('button', { name: /Lướt né .*còn \d+ giây/ })).toBeDisabled();
    await expect(page.getByRole('button', { name: /Uống Bình Máu/ })).toBeEnabled();

    // Test Blessing Picker Modal: Esc hides, Reopen button restores, Key '2' picks 2nd blessing (NOT martial skill 2!)
    await page.evaluate(() => {
      const fx = (window as unknown as { caveFixture: FixtureHandle }).caveFixture;
      fx.clearSent();
      fx.showScenario('blessing-modal');
    });
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button', { name: /Chọn Cổ Ngữ Chúc Phúc/ }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('2');

    const blessingSent = await page.evaluate(
      () => (window as unknown as { caveFixture: FixtureHandle }).caveFixture.sent,
    );
    expect(blessingSent).toContainEqual({
      type: 'cave:action',
      action: 'choose_blessing',
      blessing: 'crit_fury',
    });
    expect(blessingSent.some((m) => m.action === 'cast')).toBe(false);

    // Test Camp Modal: open Forge from dock, buy sword, buy potion, sell 5 ores, switch to Map & teleport
    await page.evaluate(() => {
      const fx = (window as unknown as { caveFixture: FixtureHandle }).caveFixture;
      fx.clearSent();
      fx.showScenario('camp');
    });
    await page.getByRole('button', { name: /Lò Rèn & Bình Máu/ }).click();
    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();

    // Buy potion +1 and emit success trade reply
    await modal.getByRole('button', { name: /\+1 Bình/ }).click();
    await page.evaluate(() =>
      (window as unknown as { caveFixture: FixtureHandle }).caveFixture.emitTrade({
        ok: true,
        message: '+1 Bình Huyết Ngọc!',
      }),
    );
    await expect(modal.locator('.sdv-status-note')).toContainText('+1 Bình Huyết Ngọc!');

    // Scroll Forge modal (the ledger is the scroll container) to bottom ore merchant & verify NO snap-back!
    const ledger = modal.locator('.sdv-ledger-scroll');
    const scrolledY = await ledger.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      return el.scrollTop;
    });
    expect(scrolledY).toBeGreaterThan(50);
    await page.waitForTimeout(160);
    const afterWaitY = await ledger.evaluate((el) => el.scrollTop);
    expect(afterWaitY).toBeGreaterThanOrEqual(scrolledY - 2);
    if (process.env.E2E_SHOTS_DIR) {
      await page.screenshot({ path: shotPath('cave-09-forge-sell-ores.png') });
    }

    // Sell all 5 ores
    await modal.getByRole('button', { name: /Bán tất cả 5 loại quặng/ }).click();
    await page.evaluate(() =>
      (window as unknown as { caveFixture: FixtureHandle }).caveFixture.emitTrade({
        ok: true,
        message: 'Đã bán khoáng sản và nhận Xu!',
      }),
    );
    await expect(modal.locator('.sdv-status-note')).toContainText('Đã bán khoáng sản và nhận Xu!');

    // Switch to Map tab via ArrowRight keyboard navigation on tablist and teleport to checkpoint floor 10
    await page.getByRole('tab', { name: /Lò Rèn & Bình Máu/ }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: /Bản Đồ 6 Vùng/ })).toHaveAttribute('aria-selected', 'true');
    await modal.getByRole('button', { name: 'Dịch chuyển mốc T10' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    const campSent = await page.evaluate(
      () => (window as unknown as { caveFixture: FixtureHandle }).caveFixture.sent,
    );
    expect(campSent).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'cave:action', action: 'buy_potion', quantity: 1 }),
        expect.objectContaining({ type: 'cave:action', action: 'sell' }),
        expect.objectContaining({ type: 'cave:action', action: 'select_floor', floor: 10 }),
      ]),
    );

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('prefers-reduced-motion: reduce runs with 0 Phaser tweens and 0 errors across scenarios', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/e2e/fixtures/cave.html?scenario=boss-18');
    await waitForCaveFixture(page);

    await page.evaluate(() => {
      const fx = (window as unknown as { caveFixture: FixtureHandle }).caveFixture;
      fx.showEffect({ kind: 'slash', x: 560, y: 400, angle: 0 });
      fx.showEffect({ kind: 'crit', x: 780, y: 380, amount: 180, label: 'CHÍ MẠNG!' });
      fx.showEffect({ kind: 'dodge', x: 460, y: 420 });
      fx.showEffect({ kind: 'boss_phase', x: 780, y: 416, label: 'CUỒNG NỘ!' });
      fx.showEffect({ kind: 'potion', x: 420, y: 420, amount: 45 });
      fx.showMartial({ skill: 'slash', phase: 'cast', x: 520, y: 416, angle: 0 });
    });
    await page.waitForTimeout(250);

    const state = await page.evaluate(() =>
      (window as unknown as { caveFixture: FixtureHandle }).caveFixture.getState(),
    );
    expect(state.reducedMotion).toBe(true);
    expect(state.tweenCount).toBe(0);
    await expect(page.locator('.cave-hud.is-reduced-motion')).toBeVisible();

    // Check blessing modal also honors reduced-motion class cleanly
    await page.evaluate(() =>
      (window as unknown as { caveFixture: FixtureHandle }).caveFixture.showScenario('blessing-modal'),
    );
    await page.waitForTimeout(120);
    await expect(page.locator('.cave-blessing-backdrop.is-reduced-motion')).toBeVisible();

    // Verify responsive mobile layout does not clip the combat dock
    await page.evaluate(() =>
      (window as unknown as { caveFixture: FixtureHandle }).caveFixture.showScenario('fungus-combat'),
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(120);
    const dockBox = await page.locator('.cave-dock').boundingBox();
    expect(dockBox).not.toBeNull();
    expect(dockBox!.x).toBeGreaterThanOrEqual(0);
    expect(dockBox!.x + dockBox!.width).toBeLessThanOrEqual(391);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('allows switching Hang Ngoc skill keybinds to QWERASD and casting without HUD overflow', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/e2e/fixtures/cave.html?scenario=fungus-combat');
    await waitForCaveFixture(page);

    await page.getByRole('button', { name: 'Sửa phím dùng chiêu' }).click();
    await expect(page.getByRole('dialog', { name: 'Tùy chỉnh phím dùng chiêu' })).toBeVisible();
    await page.screenshot({ path: shotPath('cave-keybind-modal.png') });

    await page.getByRole('button', { name: 'Q W E R A S D F (Chuột phải)' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await assertNoHudOverflow(page, 1280, 720);
    await expect(page.getByRole('button', { name: /Phím Q · Trảm phong/ })).toBeEnabled();
    await expect(page.getByRole('button', { name: /Phím W · Kiếm khí/ })).toBeEnabled();
    await expect(page.getByRole('button', { name: /Phím S · Vạn kiếm trận/ })).toBeEnabled();
    await expect(page.getByRole('button', { name: /Phím F · Hồi nguyên/ })).toBeEnabled();
    await page.screenshot({ path: shotPath('cave-qwerasd-hud.png') });

    await page.evaluate(() => (window as unknown as { caveFixture: FixtureHandle }).caveFixture.clearSent());
    await page.keyboard.press('q');
    await page.keyboard.press('w');
    await page.keyboard.press('s');
    await page.keyboard.press('f');
    const sent = await page.evaluate(
      () => (window as unknown as { caveFixture: FixtureHandle }).caveFixture.sent,
    );
    expect(sent).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'cave:action', action: 'cast', skill: 'slash' }),
        expect.objectContaining({ type: 'cave:action', action: 'cast', skill: 'wave' }),
        expect.objectContaining({ type: 'cave:action', action: 'cast', skill: 'rain' }),
        expect.objectContaining({ type: 'cave:action', action: 'cast', skill: 'heal' }),
      ]),
    );

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(120);
    const dockBox = await page.locator('.cave-dock').boundingBox();
    expect(dockBox).not.toBeNull();
    expect(dockBox!.x).toBeGreaterThanOrEqual(0);
    expect(dockBox!.x + dockBox!.width).toBeLessThanOrEqual(391);

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.getByRole('button', { name: 'Sửa phím dùng chiêu' }).click();
    await page.getByRole('button', { name: 'Mặc định (1–8)' }).click();
    await page.keyboard.press('Escape');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('all 8 skills remain unclipped in sidebar-constrained viewports and Retreat enforces misclick guard', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    // Simulate 1024x768 with 276px Chat Sidebar open => 748px world container (4x2 skill grid)
    await page.setViewportSize({ width: 748, height: 704 });
    await page.goto('/e2e/fixtures/cave.html?scenario=fungus-combat');
    await waitForCaveFixture(page);
    await assertNoHudOverflow(page, 748, 704);

    const skillButtons = page.locator('.cave-skillbar .cave-skill');
    await expect(skillButtons).toHaveCount(8);
    for (let i = 0; i < 8; i++) {
      const box = await skillButtons.nth(i).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(748);
      expect(box!.y + box!.height).toBeLessThanOrEqual(704);
    }
    await page.screenshot({ path: shotPath('cave-sidebar-4x2.png') });

    // Retreat button must open ConfirmDialog with Hủy focused and Confirm button armed only after guardDelayMs
    await page.getByRole('button', { name: /Rút về Trạm/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const confirmBtn = dialog.getByRole('button', { name: /Rút về Cửa Hang/ });
    await expect(confirmBtn).toBeDisabled();
    await expect(confirmBtn).toBeEnabled({ timeout: 1500 });
    await dialog.getByRole('button', { name: 'Hủy' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });

  test('renders bespoke T5 Amber Boss, T10 Frost Boss, new telegraphs & upgraded skill bursts cleanly', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/e2e/fixtures/cave.html?scenario=amber-boss-5');
    await waitForCaveFixture(page);
    await page.waitForTimeout(200);
    await expect(page.getByLabel(/Thanh máu Boss Cự Thạch Hộ Mỏ Cổ/)).toBeVisible();
    await assertNoHudOverflow(page, 1280, 720);
    await page.evaluate(() => {
      const fx = (window as unknown as { caveFixture: FixtureHandle }).caveFixture;
      fx.showEffect({ kind: 'counter', x: 480, y: 416, radius: 110, damage: 44 });
      fx.showEffect({ kind: 'slash', x: 520, y: 416, angle: 0, comboStep: 3, weaponId: 'flame' });
    });
    await page.waitForTimeout(160);
    await page.screenshot({ path: shotPath('cave-boss-05-amber.png') });

    // T10 Frost Monarch with Ring Nova (Safe Inner Eye) + Traveling Frost Projectiles + Orb Fan
    await page.evaluate(() => {
      const fx = (window as unknown as { caveFixture: FixtureHandle }).caveFixture;
      fx.showScenario('frost-boss-10');
      fx.showMartial({ skill: 'rain', phase: 'cast', x: 520, y: 416, angle: 0 });
      fx.showMartial({ skill: 'bolt', phase: 'cast', x: 460, y: 416, angle: 0 });
    });
    await page.waitForTimeout(220);
    await expect(page.getByLabel(/Thanh máu Boss Băng Đế Huyền Tinh/)).toBeVisible();
    await assertNoHudOverflow(page, 1280, 720);
    await page.screenshot({ path: shotPath('cave-boss-10-frost.png') });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
