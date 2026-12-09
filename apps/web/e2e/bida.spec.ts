import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

type Fixture = {
  sent: { type: string; data: unknown }[];
  emit(type: string, data: unknown): void;
  match: { status: string; balls: unknown[]; turn: string; score1: number; score2: number };
  net: { room: unknown; onRoomMessage(type: string, handler: (data: unknown) => void): () => void };
  fakeRoom: unknown;
  callbacks: Map<string, Set<(data: unknown) => void>>;
};

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || '';

async function captureShowcase(page: Page, filename: string) {
  if (!SHOTS_DIR) return;
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS_DIR, filename) });
}

test('online waiting table disables shots, server settles and closing leaves exactly once', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/e2e/fixtures/bida.html');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.evaluate(() => {
    const f = (window as unknown as { bidaFixture: Fixture }).bidaFixture;
    f.emit('bida:table_joined', f.match);
  });
  await expect(page.getByRole('status')).toContainText('Đang chờ');
  await page.keyboard.press('Space');
  expect(
    await page.evaluate(() =>
      (window as unknown as { bidaFixture: Fixture }).bidaFixture.sent.filter((s) => s.type === 'bida:shot'),
    ),
  ).toHaveLength(0);
  await page.evaluate(() => {
    const f = (window as unknown as { bidaFixture: Fixture }).bidaFixture;
    f.emit('bida:table_start', { ...f.match, status: 'playing' });
  });
  await expect(page.getByRole('button', { name: 'Đánh Cơ (Space)' })).toBeEnabled();
  await page.keyboard.press('Space');
  await page.keyboard.press('Space');
  expect(
    await page.evaluate(() =>
      (window as unknown as { bidaFixture: Fixture }).bidaFixture.sent.filter((s) => s.type === 'bida:shot'),
    ),
  ).toHaveLength(1);
  await page.evaluate(() => {
    const f = (window as unknown as { bidaFixture: Fixture }).bidaFixture;
    f.emit('bida:shot_executed', { shooterId: 'host', angle: Math.PI, power: 10 });
    f.emit('bida:turn_changed', {
      turn: 'host',
      scores: { score1: 0, score2: 0 },
      scratch: false,
      balls: f.match.balls,
    });
  });
  await expect(page.getByRole('button', { name: 'Đánh Cơ (Space)' })).toBeEnabled();
  await page.keyboard.press('Space');
  expect(
    await page.evaluate(() =>
      (window as unknown as { bidaFixture: Fixture }).bidaFixture.sent.filter((s) => s.type === 'bida:shot'),
    ),
  ).toHaveLength(2);
  await page.getByRole('button', { name: 'Đóng (Esc)' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      (window as unknown as { bidaFixture: Fixture }).bidaFixture.sent.filter(
        (s) => s.type === 'bida:leave_table',
      ),
    ),
  ).toHaveLength(1);
  expect(
    await page.evaluate(() =>
      (window as unknown as { bidaFixture: Fixture }).bidaFixture.sent.filter(
        (s) => s.type === 'bida:shot_settled',
      ),
    ),
  ).toHaveLength(0);
  expect(errors).toEqual([]);
});

test('local solo remains playable while connected and Escape cleans up', async ({ page }) => {
  await page.goto('/e2e/fixtures/bida.html');
  await page.getByRole('button', { name: /Luyện Tập Solo/i }).click();
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  expect(
    await page.evaluate(() =>
      (window as unknown as { bidaFixture: Fixture }).bidaFixture.sent.filter(
        (s) => s.type === 'bida:shot' || s.type === 'bida:shot_settled',
      ),
    ),
  ).toHaveLength(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      (window as unknown as { bidaFixture: Fixture }).bidaFixture.sent.filter(
        (s) => s.type === 'bida:leave_table',
      ),
    ),
  ).toHaveLength(0);
});

test('message handler registered before room attach unsubscribes after attach', async ({ page }) => {
  await page.goto('/e2e/fixtures/bida.html');
  const counts = await page.evaluate(() => {
    const f = (window as unknown as { bidaFixture: Fixture }).bidaFixture;
    const net = f.net as typeof f.net & { attach(room: unknown): void };
    net.room = null;
    let count = 0;
    const unsub = net.onRoomMessage('fixture:test', () => count++);
    net.attach(f.fakeRoom);
    f.emit('fixture:test', {});
    const before = count;
    unsub();
    f.emit('fixture:test', {});
    return [before, count];
  });
  expect(counts).toEqual([1, 1]);
});

test('pro championship showcase: lobby, 8-ball match, carom 3-bang, pro cues & responsive zero-overflow', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  // 1. Luxury H2S Pro Club Lobby (1280x720)
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/e2e/fixtures/bida.html');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByText('Bàn 01 · Pool 8-Ball Championship')).toBeVisible();
  await expect(page.getByText('Bàn 02 · Carom 3 Băng Quốc Tế')).toBeVisible();
  await expect(page.getByText('Bàn 03 · VIP 9-Ball & Đấu 2 Người')).toBeVisible();
  await expect(page.getByText('Bàn 04 · Sân Khấu Chung Kết Online')).toBeVisible();

  const lobbyHeaderOk = await page.evaluate(() => {
    const modal = document.querySelector<HTMLElement>('.bida-modal');
    const header = document.querySelector<HTMLElement>('.bida-header');
    const closeBtn = document.querySelector<HTMLElement>('.bida-close-btn');
    if (!modal || !header || !closeBtn) return false;
    const hr = header.getBoundingClientRect();
    const cr = closeBtn.getBoundingClientRect();
    return (
      modal.scrollWidth <= modal.clientWidth + 1 &&
      cr.right <= hr.right + 1 &&
      cr.left > hr.left + hr.width * 0.7 &&
      cr.top >= hr.top &&
      cr.bottom <= hr.bottom
    );
  });
  expect(lobbyHeaderOk).toBe(true);
  await page.waitForTimeout(220);
  await captureShowcase(page, 'bida-lobby.png');

  // 2. Pro Cue Showcase (Kho Cơ Pro — 5 rendered cues + persistence)
  await page.getByRole('button', { name: /Kho Cơ Pro/i }).click();
  await expect(page.getByRole('heading', { name: 'Maple Classic' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Predator Revo Carbon' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mezz Emerald Pro' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Longoni Carom 3C' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'H2S Hoàng Kim' })).toBeVisible();
  expect(await page.locator('.bida-cue-canvas').count()).toBe(5);
  await page.waitForTimeout(200);
  await captureShowcase(page, 'bida-cues.png');

  // Equip H2S Hoàng Kim and verify localStorage persistence
  const h2sCard = page.locator('.bida-cue-card', { hasText: 'H2S Hoàng Kim' });
  await h2sCard.getByRole('button').click();
  expect(await page.evaluate(() => localStorage.getItem('cozy:bida:cue'))).toBe('h2s_champion');

  // 3. Active 8-Ball Championship Match (HiDPI table, 3D stripes, aim + deflection + bank, zero overlap)
  await page.getByRole('button', { name: /Sảnh Thi Đấu/i }).click();
  await page.getByRole('button', { name: /Thách Đấu 8-Ball/i }).click();
  await expect(page.getByRole('button', { name: 'Đánh Cơ (Space)' })).toBeEnabled();

  // Set realistic Topspin + Right English on 2D Spin dial & aim at an upper cut edge of the rack
  const spinBall = page.locator('.bida-spin-ball');
  const spinBox = await spinBall.boundingBox();
  expect(spinBox).not.toBeNull();
  if (spinBox) {
    await page.mouse.click(spinBox.x + spinBox.width * 0.68, spinBox.y + spinBox.height * 0.28);
  }
  const tableCanvas = page.locator('.bida-table-canvas');
  const canvasBox = await tableCanvas.boundingBox();
  expect(canvasBox).not.toBeNull();
  if (canvasBox) {
    await page.mouse.move(canvasBox.x + canvasBox.width * 0.7, canvasBox.y + canvasBox.height * 0.45);
  }
  await page.waitForTimeout(250);

  const eightBallLayout = await page.evaluate(() => {
    const modal = document.querySelector<HTMLElement>('.bida-modal');
    const score = document.querySelector<HTMLElement>('.bida-scoreboard');
    const canvas = document.querySelector<HTMLCanvasElement>('.bida-table-canvas');
    const dock = document.querySelector<HTMLElement>('.bida-control-dock');
    if (!modal || !score || !canvas || !dock) return null;
    const sr = score.getBoundingClientRect();
    const cr = canvas.getBoundingClientRect();
    const dr = dock.getBoundingClientRect();
    return {
      canvasW: canvas.width,
      canvasH: canvas.height,
      noHorizOverflow: modal.scrollWidth <= modal.clientWidth + 1,
      scoreAboveCanvas: sr.bottom <= cr.top + 2,
      dockBelowCanvas: dr.top >= cr.bottom - 2,
    };
  });
  expect(eightBallLayout).toEqual({
    canvasW: expect.any(Number),
    canvasH: expect.any(Number),
    noHorizOverflow: true,
    scoreAboveCanvas: true,
    dockBelowCanvas: true,
  });
  expect(eightBallLayout!.canvasW).toBeGreaterThanOrEqual(800);
  expect(eightBallLayout!.canvasH).toBeGreaterThanOrEqual(450);
  await captureShowcase(page, 'bida-8ball-match.png');

  // 4. Active Carom 3-Băng Match (Royal Blue pocketless table, Aramith Pro-Cup balls, 2-cushion preview)
  await page.getByRole('button', { name: /Về Sảnh/i }).click();
  await page.getByRole('button', { name: /Đấu Carom 3 Băng/i }).click();
  await expect(page.locator('.bida-carom-pips')).toBeVisible();

  const caromSpinBox = await page.locator('.bida-spin-ball').boundingBox();
  if (caromSpinBox) {
    await page.mouse.click(
      caromSpinBox.x + caromSpinBox.width * 0.76,
      caromSpinBox.y + caromSpinBox.height * 0.42,
    );
  }
  const caromCanvasBox = await page.locator('.bida-table-canvas').boundingBox();
  if (caromCanvasBox) {
    // Aim diagonally at top-right cushion / red ball edge to reveal 2-cushion reflection guide
    await page.mouse.move(
      caromCanvasBox.x + caromCanvasBox.width * 0.68,
      caromCanvasBox.y + caromCanvasBox.height * 0.16,
    );
  }
  await page.waitForTimeout(250);
  await captureShowcase(page, 'bida-carom-match.png');

  // 5. Verify zero horizontal overflow & top-right close button on 1440x900, 1024x768 & 390x844 mobile
  for (const vp of [
    { width: 1440, height: 900 },
    { width: 1024, height: 768 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(vp);
    await page.waitForTimeout(120);
    const vpOk = await page.evaluate(() => {
      const modal = document.querySelector<HTMLElement>('.bida-modal');
      const header = document.querySelector<HTMLElement>('.bida-header');
      const closeBtn = document.querySelector<HTMLElement>('.bida-close-btn');
      if (!modal || !header || !closeBtn) return false;
      const hr = header.getBoundingClientRect();
      const cr = closeBtn.getBoundingClientRect();
      return (
        modal.scrollWidth <= modal.clientWidth + 2 &&
        cr.right <= hr.right + 1 &&
        cr.left > hr.left + hr.width * 0.7 &&
        cr.top >= hr.top &&
        cr.bottom <= hr.bottom
      );
    });
    expect(vpOk, `viewport ${vp.width}x${vp.height}`).toBe(true);
  }

  expect(errors).toEqual([]);
});
