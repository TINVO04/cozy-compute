import { expect, test, type Page } from '@playwright/test';

type ClickMovePreview = {
  getScene: () => { scene: { isActive: () => boolean }; layer: { self: unknown } | null } | null;
  getSelfPos: () => { x: number; y: number } | null;
  getAvatarPos: () => { x: number; y: number } | null;
  getActiveTarget: () => { x: number; y: number } | null;
  getRemainingWaypoints: () => { x: number; y: number }[];
  getMarkerState: () => {
    hasVisible: boolean;
    activeTarget: { x: number; y: number } | null;
    holdArrowVisible: boolean;
    holdArrowAngle: number | null;
  };
  worldToScreen: (wx: number, wy: number) => { x: number; y: number };
  teleport: (wx: number, wy: number) => void;
};

type PreviewWindow = Window & {
  clickMovePreview?: ClickMovePreview;
  contextMenuTriggered?: boolean;
};

async function shot(page: Page, name: string) {
  const dir = process.env.E2E_SHOTS_DIR;
  if (dir) {
    await page.screenshot({ path: `${dir}/${name}` });
  }
}

test('right-click movement navigates smoothly with destination marker, A* pathfinding, blocked feedback, keyboard override, and right-drag', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/e2e/fixtures/click-to-move.html');

  await page.waitForFunction(() => {
    const p = (window as PreviewWindow).clickMovePreview;
    return Boolean(p?.getScene()?.layer?.self && p.getSelfPos());
  });
  await page.waitForTimeout(250);

  // 1. Open road right-click + destination marker + smooth arrival
  const openTargetWorld = { x: 960, y: 608 };
  const openScreen = await page.evaluate(
    (pt) => (window as PreviewWindow).clickMovePreview!.worldToScreen(pt.x, pt.y),
    openTargetWorld,
  );
  await page.mouse.click(openScreen.x, openScreen.y, { button: 'right' });

  await expect
    .poll(async () => page.evaluate(() => (window as PreviewWindow).clickMovePreview!.getMarkerState()))
    .toMatchObject({ hasVisible: true, activeTarget: { x: expect.any(Number), y: expect.any(Number) } });

  await page.waitForTimeout(180);
  await shot(page, '01-open-road-marker.png');

  await expect
    .poll(async () => page.evaluate(() => (window as PreviewWindow).clickMovePreview!.getActiveTarget()), {
      timeout: 6000,
    })
    .toBeNull();

  const arrivedPos = await page.evaluate(() => (window as PreviewWindow).clickMovePreview!.getSelfPos()!);
  expect(Math.hypot(arrivedPos.x - openTargetWorld.x, arrivedPos.y - openTargetWorld.y)).toBeLessThanOrEqual(
    16,
  );
  await shot(page, '02-arrived.png');

  // 2. Obstacle A* pathfinding around the central plaza fountain (t(23,15,2,2) => x:736..800, y:480..544)
  await page.evaluate(() => (window as PreviewWindow).clickMovePreview!.teleport(768, 578));
  await page.waitForTimeout(200);
  const acrossFountain = { x: 768, y: 440 };
  const fountainScreen = await page.evaluate(
    (pt) => (window as PreviewWindow).clickMovePreview!.worldToScreen(pt.x, pt.y),
    acrossFountain,
  );
  await page.mouse.click(fountainScreen.x, fountainScreen.y, { button: 'right' });

  const waypoints = await page.evaluate(() =>
    (window as PreviewWindow).clickMovePreview!.getRemainingWaypoints(),
  );
  expect(waypoints.length).toBeGreaterThan(1);

  await page.waitForTimeout(220);
  await shot(page, '03-obstacle-pathfinding.png');

  await expect
    .poll(async () => page.evaluate(() => (window as PreviewWindow).clickMovePreview!.getActiveTarget()), {
      timeout: 8000,
    })
    .toBeNull();
  const routedPos = await page.evaluate(() => (window as PreviewWindow).clickMovePreview!.getSelfPos()!);
  expect(Math.hypot(routedPos.x - acrossFountain.x, routedPos.y - acrossFountain.y)).toBeLessThanOrEqual(16);

  // 3. Deep unwalkable area (lake center t(40,20,8,12) => x:1280..1536, y:640..1024) shows blocked X feedback
  await page.evaluate(() => (window as PreviewWindow).clickMovePreview!.teleport(1248, 840));
  await page.waitForTimeout(200);
  const lakeDeep = { x: 1470, y: 860 };
  const lakeScreen = await page.evaluate(
    (pt) => (window as PreviewWindow).clickMovePreview!.worldToScreen(pt.x, pt.y),
    lakeDeep,
  );
  await page.mouse.click(lakeScreen.x, lakeScreen.y, { button: 'right' });
  await page.waitForTimeout(80);

  const blockedState = await page.evaluate(() =>
    (window as PreviewWindow).clickMovePreview!.getMarkerState(),
  );
  expect(blockedState.activeTarget).toBeNull();
  expect(blockedState.hasVisible).toBe(true);
  await shot(page, '04-blocked-feedback.png');

  // 4. Keyboard override (WASD cancels active right-click path immediately)
  await page.evaluate(() => (window as PreviewWindow).clickMovePreview!.teleport(768, 608));
  await page.waitForTimeout(200);
  const farEast = await page.evaluate(() =>
    (window as PreviewWindow).clickMovePreview!.worldToScreen(1000, 608),
  );
  await page.mouse.click(farEast.x, farEast.y, { button: 'right' });
  await expect
    .poll(async () => page.evaluate(() => (window as PreviewWindow).clickMovePreview!.getActiveTarget()))
    .not.toBeNull();

  await page.keyboard.down('KeyA');
  await page.waitForTimeout(180);
  await expect
    .poll(async () => page.evaluate(() => (window as PreviewWindow).clickMovePreview!.getActiveTarget()))
    .toBeNull();
  await shot(page, '05-keyboard-override.png');
  await page.keyboard.up('KeyA');

  // 5. Hold right-click shows directional arrow around character and steers continuously toward cursor
  await page.evaluate(() => (window as PreviewWindow).clickMovePreview!.teleport(768, 608));
  await page.waitForTimeout(200);
  const holdSouthEast = await page.evaluate(() =>
    (window as PreviewWindow).clickMovePreview!.worldToScreen(880, 680),
  );
  const holdNorthEast = await page.evaluate(() =>
    (window as PreviewWindow).clickMovePreview!.worldToScreen(900, 520),
  );
  await page.mouse.move(holdSouthEast.x, holdSouthEast.y);
  await page.mouse.down({ button: 'right' });
  await page.waitForTimeout(300);

  const holdStateSe = await page.evaluate(() => (window as PreviewWindow).clickMovePreview!.getMarkerState());
  expect(holdStateSe.holdArrowVisible).toBe(true);
  expect(holdStateSe.activeTarget).toBeNull();
  expect(holdStateSe.holdArrowAngle).not.toBeNull();
  expect(holdStateSe.holdArrowAngle!).toBeGreaterThan(0);

  const movedSe = await page.evaluate(() => (window as PreviewWindow).clickMovePreview!.getSelfPos()!);
  expect(movedSe.x).toBeGreaterThan(776);
  expect(movedSe.y).toBeGreaterThan(616);
  await shot(page, '06-hold-arrow.png');

  await page.mouse.move(holdNorthEast.x, holdNorthEast.y, { steps: 6 });
  await page.waitForTimeout(180);
  const holdStateNe = await page.evaluate(() => (window as PreviewWindow).clickMovePreview!.getMarkerState());
  expect(holdStateNe.holdArrowVisible).toBe(true);
  expect(holdStateNe.holdArrowAngle!).toBeLessThan(0);

  await page.mouse.up({ button: 'right' });
  await expect
    .poll(async () =>
      page.evaluate(() => (window as PreviewWindow).clickMovePreview!.getMarkerState().holdArrowVisible),
    )
    .toBe(false);

  const ctxTriggered = await page.evaluate(() => Boolean((window as PreviewWindow).contextMenuTriggered));
  expect(ctxTriggered).toBe(false);
  expect(errors).toEqual([]);
});
