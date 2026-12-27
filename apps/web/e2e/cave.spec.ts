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
      | 'gem-modal'
      | 'lift-modal'
      | 'summary'
      | 'forge-modal'
      | 'map-modal',
  ) => void;
  showEffect: (effect: Record<string, unknown>) => void;
  showMartial: (effect: Record<string, unknown>) => void;
  emitTrade: (result: { ok: boolean; message?: string }) => void;
  emit: (type: string, data: unknown) => void;
  patch: (over: Record<string, unknown>) => void;
  openShop: (tab?: 'forge' | 'map' | 'week') => void;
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
        '.cave-offer-modal',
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
  test('renders Camp, all 6 biomes, Boss Floor 18, gem, lift, summary & forge modals cleanly with zero errors', async ({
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
    await expect(page.getByRole('button', { name: 'Lò Rèn' })).toBeEnabled();
    await expect(page.getByRole('button', { name: /Xuống Hang/ })).toBeEnabled();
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
      await expect(page.locator('.cave-floor-pill')).toContainText(`TẦNG ${biome.checkpointFloor}`);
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
    await expect(page.getByRole('list', { name: 'Ngọc đang khảm' }).getByRole('listitem')).toHaveCount(5);
    await expect(page.locator('.cave-trip-bag')).toContainText('Gục thì mất');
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
    await expect(page.locator('.cave-boss-phase')).toHaveClass(/is-furious/);
    await expect(page.locator('.cave-combo-card')).toContainText('CHÍ MẠNG');
    await expect(page.locator('.cave-low-tag')).toContainText('NGUY HIỂM');
    await assertNoHudOverflow(page, 1280, 720);
    await page.screenshot({ path: shotPath('cave-04-boss-18.png') });

    // 6. Whatever is offered on the way, and what is told at the end of it
    for (const [scenario, title, cards, shot] of [
      ['gem-modal', 'Chọn Một Viên Ngọc', 3, 'cave-05-gem-modal.png'],
      ['lift-modal', 'Đã hạ', 3, 'cave-05-lift-modal.png'],
      ['summary', 'Gục Trong Hang', 0, 'cave-05-summary.png'],
    ] as const) {
      await page.evaluate(
        (name) => (window as unknown as { caveFixture: FixtureHandle }).caveFixture.showScenario(name),
        scenario,
      );
      const offer = page.getByRole('dialog');
      await expect(offer).toContainText(title);
      await expect(offer.locator('.cave-offer-card')).toHaveCount(cards);
      await page.waitForTimeout(180);
      await assertNoHudOverflow(page, 1280, 720);
      await page.screenshot({ path: shotPath(shot) });
    }
    await page.getByRole('button', { name: 'Xong' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // 7. Blacksmith Forge Modal (every weapon, Potions, 5 Ores)
    await page.evaluate(() =>
      (window as unknown as { caveFixture: FixtureHandle }).caveFixture.showScenario('forge-modal'),
    );
    await page.waitForTimeout(180);
    const shopDialog = page.getByRole('dialog');
    await expect(shopDialog).toBeVisible();
    // Every weapon is on one of the two shelves, and the one in hand lies on the bench.
    const names = async () => shopDialog.locator('.forge-item strong').allInnerTexts();
    const mine = await names();
    await expect(shopDialog.locator('.forge-bench')).toContainText('Đang cầm');
    await expect(shopDialog.locator('.forge-bench')).toContainText('Luôn thành công');
    await shopDialog.getByRole('button', { name: /^Chưa có \(/ }).click();
    const rest = await names();
    expect(mine.length + rest.length).toBe(CAVE_WEAPONS.length);
    await shopDialog.locator('.forge-item').first().click();
    await expect(
      shopDialog.locator('.forge-bench').getByRole('button', { name: /Rèn, .* Xu/ }),
    ).toBeVisible();
    await assertNoHudOverflow(page, 1280, 720);
    await page.screenshot({ path: shotPath('cave-06-forge-modal.png') });

    // 8. 6 Biomes Map & Floor Teleport Tab inside Camp Modal
    await page.evaluate(() =>
      (window as unknown as { caveFixture: FixtureHandle }).caveFixture.showScenario('map-modal'),
    );
    await page.waitForTimeout(250);
    // Nobody stands behind the gate: only the way down is there.
    await expect(page.getByText('Lão Thợ Rèn Bửu Long')).toHaveCount(0);
    for (const biome of CAVE_BIOMES) {
      await expect(shopDialog).toContainText(biome.name);
    }
    await assertNoHudOverflow(page, 1280, 720);
    await page.screenshot({ path: shotPath('cave-07-biome-map-modal.png') });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('keyboard shortcuts, combat dock, offer keys and forge/map actions work smoothly', async ({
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

    // Clear initial sent messages and test combat keyboard shortcuts (the four techniques among them)
    await page.evaluate(() => (window as unknown as { caveFixture: FixtureHandle }).caveFixture.clearSent());
    // Blows are struck by a character, and this page has none: they are tried in the room's own tests.
    await page.keyboard.press('Shift');
    await page.keyboard.press('h');
    await page.keyboard.press('e');
    await page.keyboard.press('2');
    await page.keyboard.press('4');
    await page.keyboard.press('7');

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
      ]),
    );
    // Four keys, four techniques: the others do nothing.
    expect(combatSent.filter((m) => m.action === 'cast')).toHaveLength(2);

    // Verify the four techniques are rendered visibly with zero clipping even at sidebar-constrained 956px canvas width
    await expect(page.locator('.cave-skill')).toHaveCount(4);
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
    await expect(page.getByRole('button', { name: /Phím 2 · Liên hoa kiếm · Hút Sen/ })).toBeEnabled();
    await expect(page.getByRole('button', { name: /Phím 3 · Kim chung tráo/ })).toBeDisabled();
    await expect(page.getByRole('button', { name: /Phím 4 · Vạn kiếm trận/ })).toBeEnabled();
    await expect(page.getByRole('button', { name: /Lướt né .*còn \d+ giây/ })).toBeDisabled();
    await expect(page.getByRole('button', { name: /Uống Bình Máu/ })).toBeEnabled();

    // An offer: Esc puts it off, the button brings it back, and '2' takes the second (NOT martial skill 2!)
    await page.evaluate(() => {
      const fx = (window as unknown as { caveFixture: FixtureHandle }).caveFixture;
      fx.clearSent();
      fx.showScenario('gem-modal');
    });
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.locator('.cave-reopen-offer').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('2');

    const offerSent = await page.evaluate(
      () => (window as unknown as { caveFixture: FixtureHandle }).caveFixture.sent,
    );
    expect(offerSent).toContainEqual({ type: 'cave:action', action: 'pick', offer: 'gem-1', option: 'oath' });
    expect(offerSent.some((m) => m.action === 'cast')).toBe(false);

    // Test Camp Modal: open Forge from dock, buy sword, buy potion, sell 5 ores, switch to Map & go down
    await page.evaluate(() => {
      const fx = (window as unknown as { caveFixture: FixtureHandle }).caveFixture;
      fx.clearSent();
      fx.showScenario('camp');
    });
    await page.getByRole('button', { name: 'Lò Rèn' }).click();
    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();

    // Buy potion +1 and emit success trade reply
    await modal.getByRole('tab', { name: 'Bình máu' }).click();
    await modal.getByRole('button', { name: /Mua 1 bình/ }).click();
    await page.evaluate(() =>
      (window as unknown as { caveFixture: FixtureHandle }).caveFixture.emitTrade({
        ok: true,
        message: '+1 Bình Huyết Ngọc!',
      }),
    );
    await expect(modal.locator('.sdv-status-note')).toContainText('+1 Bình Huyết Ngọc!');

    // What has to be done next stays in sight on the bench, however long the shelf beside it.
    await modal.getByRole('tab', { name: 'Vũ khí' }).click();
    await modal.getByRole('button', { name: /^Chưa có \(/ }).click();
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
    await modal.getByRole('tab', { name: 'Bán quặng' }).click();
    await modal.getByRole('button', { name: /Bán hết quặng/ }).click();
    await page.evaluate(() =>
      (window as unknown as { caveFixture: FixtureHandle }).caveFixture.emitTrade({
        ok: true,
        message: 'Đã bán khoáng sản và nhận Xu!',
      }),
    );
    await expect(modal.locator('.sdv-status-note')).toContainText('Đã bán khoáng sản và nhận Xu!');

    // Switch to Map tab via ArrowRight keyboard navigation on tablist and go down to the fourth region with ice gems
    await page.keyboard.press('Escape');
    await page.evaluate(() =>
      (window as unknown as { caveFixture: FixtureHandle }).caveFixture.openShop('week'),
    );
    await page.getByRole('tab', { name: 'Thử thách tuần' }).focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('tab', { name: 'Võ công' })).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('tab', { name: 'Xuống hang' })).toHaveAttribute('aria-selected', 'true');
    await modal.locator('.gate-way ol button', { hasText: CAVE_BIOMES[3]!.name }).click();
    await modal.getByRole('button', { name: 'Băng', exact: true }).click();
    await modal.getByRole('button', { name: 'Xuống hang', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    const campSent = await page.evaluate(
      () => (window as unknown as { caveFixture: FixtureHandle }).caveFixture.sent,
    );
    expect(campSent).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'cave:action', action: 'buy_potion', quantity: 1 }),
        expect.objectContaining({ type: 'cave:action', action: 'sell' }),
        expect.objectContaining({ type: 'cave:action', action: 'start_trip', region: 4, element: 'ice' }),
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

    // The offer also honors reduced-motion class cleanly
    await page.evaluate(() =>
      (window as unknown as { caveFixture: FixtureHandle }).caveFixture.showScenario('gem-modal'),
    );
    await page.waitForTimeout(120);
    await expect(page.locator('.cave-offer-backdrop.is-reduced-motion')).toBeVisible();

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

  test('shows a party what it needs, and the challenge of the week with its clock', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => void (msg.type() === 'error' && errors.push(msg.text())));
    type Fixture = { caveFixture: FixtureHandle };
    const fixture = <A>(what: (f: FixtureHandle, a: A) => void, a: A) =>
      page.evaluate(
        ([src, arg]) =>
          (0, eval)(`(${src as string})`)((window as unknown as Fixture).caveFixture, arg) as unknown,
        [what.toString(), a] as const,
      );
    const sent = () => page.evaluate(() => (window as unknown as Fixture).caveFixture.sent);

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/e2e/fixtures/cave.html?scenario=camp');
    await waitForCaveFixture(page);
    await fixture((f) => f.openShop('map'), null);
    await expect(page.getByText('Đang xem tổ đội có ai ở gần…')).toBeVisible();
    expect(await sent()).toContainEqual(expect.objectContaining({ type: 'cave:action', action: 'party' }));

    // Nobody to go with: the way to a party. Somebody at their gate: the way over to them.
    await fixture((f) => f.emit('cave:party', { host: 'cave-fixture-user', mates: [] }), null);
    await expect(page.getByRole('button', { name: 'Mở tổ đội' })).toBeVisible();
    await fixture(
      (f) =>
        f.emit('cave:party', {
          host: 'cave-fixture-user',
          mates: [
            { id: 'b', name: 'Bình', here: false, camp: true },
            { id: 'c', name: 'Chi', here: false, camp: false },
          ],
        }),
      null,
    );
    await expect(page.getByText('Chưa ở cửa hang')).toBeVisible();
    await page.getByRole('button', { name: 'Sang trại' }).click();
    expect(await sent()).toContainEqual(expect.objectContaining({ action: 'visit', host: 'b' }));
    // As a guest one waits for the host.
    const mate = { sid: 'x', name: 'Bình', hp: 64, maxHp: 100, helped: 0, away: false };
    await fixture((f, m) => f.patch({ mates: [m], host: false }), mate);
    await expect(page.getByRole('button', { name: 'Chờ chủ trại chọn vùng' })).toBeDisabled();
    await fixture((f, m) => f.patch({ mates: [m], host: true }), mate);
    await expect(page.getByRole('button', { name: 'Cả đội xuống hang' }).first()).toBeEnabled();
    await page.screenshot({ path: shotPath('cave-party-camp.png') });
    await fixture((f) => f.closePanel(), null);

    await fixture((f) => f.showScenario('fungus-combat'), null);
    await fixture((f, m) => f.patch({ mates: [m], host: true }), { ...mate, hp: 0, helped: 0.4 });
    await expect(page.getByRole('list', { name: 'Đồng đội' })).toContainText('Cần cứu');
    await assertNoHudOverflow(page, 1280, 720);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('list', { name: 'Đồng đội' })).toBeVisible();
    await page.screenshot({ path: shotPath('cave-party-phone.png') });
    await page.setViewportSize({ width: 1280, height: 720 });

    await fixture((f) => f.showScenario('camp'), null);
    await page.evaluate(() => {
      const f = (window as unknown as Fixture).caveFixture;
      f.clearSent();
      f.openShop('week');
    });
    await expect(page.getByRole('region', { name: 'Thử thách tuần' })).toHaveCount(0);
    const account = await page.evaluate(() => (window as unknown as Fixture).caveFixture.getState());
    expect(account.floor).toBe(0);
    await fixture((f) => {
      const snap = (f as unknown as { snapshot: () => { account: object } }).snapshot();
      f.patch({
        account: {
          ...snap.account,
          weekly: {
            week: '2026-12-21',
            mine: { ms: 247_900, place: 2 },
            finishers: 2,
            top: [
              { name: 'Chi', weapon: 'iron', ms: 201_300 },
              { name: 'Thám Hiểm Viên', weapon: 'ancient', ms: 247_900 },
            ],
            last: 'Dung',
          },
        },
      });
    }, null);
    const board = page.getByRole('region', { name: 'Thử thách tuần' });
    await expect(board).toContainText('Hạng 2/2 · 4:07,9');
    await expect(board).toContainText('Quán Quân Hang Tuần tuần trước: Dung');
    await page.screenshot({ path: shotPath('cave-week.png') });
    await board.getByRole('button', { name: 'Thử nhanh hơn' }).click();
    expect(await sent()).toContainEqual(expect.objectContaining({ action: 'start_week' }));
    expect(errors).toEqual([]);
  });

  test('tells those who fight the guardian of the world what to do together', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => void (msg.type() === 'error' && errors.push(msg.text())));
    type Fixture = { caveFixture: FixtureHandle };
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/e2e/fixtures/cave.html?scenario=frost-boss-10');
    await waitForCaveFixture(page);
    const show = (raid: object, more: object = {}) =>
      page.evaluate(
        ([some, other]) => {
          const f = (window as unknown as Fixture).caveFixture;
          // By the clock of the room.
          const now = (f as unknown as { snapshot(): { combat: { now: number } } }).snapshot().combat.now;
          const at = <T>(o: T): T =>
            JSON.parse(JSON.stringify(o), (_, v) =>
              typeof v === 'string' && v.startsWith('+') ? now + Number(v) : v,
            ) as T;
          f.patch({
            raid: at({
              phase: 'fight',
              region: 4,
              name: 'Băng Đế Huyền Tinh',
              until: '+400000',
              rage: false,
              fighters: 5,
              share: 0.22,
              top: [
                { name: 'An', share: 0.31 },
                { name: 'Bình', share: 0.27 },
              ],
              down: 1,
              marks: [],
              ward: null,
              upAt: null,
              damage: 104,
              ...some,
            }),
            ...other,
          });
        },
        [raid, more] as const,
      );
    const mark = { id: 1, sid: 'x', x: 700, y: 420, r: 112, from: '+-2000', at: '+2600' };

    await show({ marks: [{ ...mark, kind: 'gather', needs: 3, inside: 1 }] });
    await expect(page.getByRole('alert').filter({ hasText: 'Tụ lại!' })).toContainText(
      'cần 3 người, đang có 1',
    );
    await expect(page.getByLabel('Góp nhiều nhất')).toContainText('An31%');
    await expect(page.getByLabel(/Thanh máu Boss/)).toContainText('Trùm thế giới');
    await assertNoHudOverflow(page, 1280, 720);
    await show({ marks: [{ ...mark, kind: 'gather', needs: 3, inside: 3 }] });
    await expect(page.getByRole('alert').filter({ hasText: 'Tụ lại!' })).toContainText('Đủ người');

    await show({ marks: [{ ...mark, kind: 'scatter' }] });
    await expect(page.getByRole('alert').filter({ hasText: 'Tản ra!' })).toContainText('Tránh xa người mang');

    const pillars = [
      { id: 'p1', x: 420, y: 300 },
      { id: 'p2', x: 820, y: 560 },
    ];
    await show({ ward: { from: '+-9000', until: '+23000', of: 3, pillars } });
    await expect(page.getByText('Kết giới: phá trụ 1/3')).toBeVisible();
    await expect(page.locator('.raid-call')).toContainText(/Còn 2\d giây/);
    await expect(page.getByText('CÓ KẾT GIỚI')).toBeVisible();
    await page.screenshot({ path: shotPath('cave-raid-ward.png') });

    await show({ upAt: '+9400' }, { hp: 0 });
    await expect(page.getByText(/Tự đứng dậy sau \d+ giây/)).toBeVisible();
    await show({ upAt: null }, { hp: 0 });
    await expect(page.getByText('Chờ đồng đội đứng cạnh để cứu')).toBeVisible();

    // On a phone the order must not lie over what one steers with.
    await page.setViewportSize({ width: 390, height: 844 });
    await show({ marks: [{ ...mark, kind: 'scatter' }] }, { hp: 80 });
    const [call, dock] = await Promise.all([
      page.locator('.raid-call').boundingBox(),
      page.locator('.cave-dock').boundingBox(),
    ]);
    expect(call!.y + call!.height).toBeLessThan(dock!.y);
    const bar = await page.locator('.cave-boss-bar').boundingBox();
    expect(call!.y).toBeGreaterThanOrEqual(bar!.y + bar!.height);
    expect(call!.x).toBeGreaterThanOrEqual(0);
    await page.screenshot({ path: shotPath('cave-raid-phone.png') });
    // Laid on its side there is less than half the height, and the same has to hold.
    await page.setViewportSize({ width: 740, height: 360 });
    const [flat, below, above] = await Promise.all([
      page.locator('.raid-call').boundingBox(),
      page.locator('.cave-dock').boundingBox(),
      page.locator('.cave-boss-bar').boundingBox(),
    ]);
    expect(flat!.y + flat!.height).toBeLessThanOrEqual(below!.y);
    expect(flat!.y).toBeGreaterThanOrEqual(above!.y + above!.height);
    await page.screenshot({ path: shotPath('cave-raid-phone-flat.png') });

    // Leaving costs nothing here, and says so.
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.getByRole('button', { name: /Rút về Trạm/ }).click();
    await expect(page.getByRole('dialog')).toContainText('Bạn không mất gì');
    expect(errors).toEqual([]);
  });

  test('allows switching Hang Ngoc skill keybinds to QWER and casting without HUD overflow', async ({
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

    await page.getByRole('button', { name: 'Q W E R (đi bằng chuột phải)' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await assertNoHudOverflow(page, 1280, 720);
    await expect(page.getByRole('button', { name: /Phím Q · Kiếm khí/ })).toBeEnabled();
    await expect(page.getByRole('button', { name: /Phím W · Liên hoa kiếm/ })).toBeEnabled();
    await expect(page.getByRole('button', { name: /Phím R · Vạn kiếm trận/ })).toBeEnabled();
    await page.screenshot({ path: shotPath('cave-qwer-hud.png') });

    await page.evaluate(() => (window as unknown as { caveFixture: FixtureHandle }).caveFixture.clearSent());
    await page.keyboard.press('q');
    await page.keyboard.press('w');
    await page.keyboard.press('r');
    const sent = await page.evaluate(
      () => (window as unknown as { caveFixture: FixtureHandle }).caveFixture.sent,
    );
    expect(sent).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'cave:action', action: 'cast', skill: 'wave' }),
        expect.objectContaining({ type: 'cave:action', action: 'cast', skill: 'spin' }),
        expect.objectContaining({ type: 'cave:action', action: 'cast', skill: 'rain' }),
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
    await page.getByRole('button', { name: '1 2 3 4', exact: true }).click();
    await page.keyboard.press('Escape');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('all four skills remain unclipped in sidebar-constrained viewports and Retreat enforces misclick guard', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    // Simulate 1024x768 with 276px Chat Sidebar open => 748px world container
    await page.setViewportSize({ width: 748, height: 704 });
    await page.goto('/e2e/fixtures/cave.html?scenario=fungus-combat');
    await waitForCaveFixture(page);
    await assertNoHudOverflow(page, 748, 704);

    const skillButtons = page.locator('.cave-skillbar .cave-skill');
    await expect(skillButtons).toHaveCount(4);
    for (let i = 0; i < 4; i++) {
      const box = await skillButtons.nth(i).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(748);
      expect(box!.y + box!.height).toBeLessThanOrEqual(704);
    }
    await page.screenshot({ path: shotPath('cave-sidebar.png') });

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
