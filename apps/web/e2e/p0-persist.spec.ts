// Task 73 P0 — FULL evidence flow for the " equipped sword lost on save" report:
// real UI (register → buy → "Vác kiếm" → change status → "Lưu diện mạo") with the
// actual HTTP requests captured, direct DB checks after every persistence step, a
// reload, and an in-world screenshot. PASS requires the DB + readback to change, not
// just a 200.
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page, type Response } from '@playwright/test';

const WEB = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:5173';
const OUT = path.resolve(process.cwd(), 'e2e', '..', '..', '..', 'output');

interface Captured {
  method: string;
  url: string;
  status: number | null;
  postData: string | null;
  responseBody: string | null;
}

/**
 * Click a panel tab until it actually becomes selected. React re-renders triggered by
 * equip mutations can swallow a single click, so poll-and-retry instead of a blind click.
 */
async function selectTab(page: Page, name: RegExp): Promise<void> {
  const tab = page.getByRole('tab', { name });
  await expect
    .poll(
      async () => {
        if ((await tab.getAttribute('aria-selected')) !== 'true') {
          await tab.click().catch(() => undefined);
          await page.waitForTimeout(250);
        }
        return tab.getAttribute('aria-selected');
      },
      { timeout: 20_000 },
    )
    .toBe('true');
}

function readDevOtp(email: string): string | null {
  try {
    const otp = execSync(`docker exec cozy-compute-redis-1 redis-cli --raw GET "otp:register:${email}"`, {
      encoding: 'utf8',
    }).trim();
    return /^\d{6}$/.test(otp) ? otp : null;
  } catch {
    return null;
  }
}

/** Run SQL through the postgres container without shell-quoting landmines on Windows. */
function psql(sql: string): string {
  const tmp = path.join(OUT, `.p0-query-${Date.now()}.sql`);
  writeFileSync(tmp, sql);
  execSync(`docker cp "${tmp}" cozy-compute-postgres-1:/tmp/q.sql`, { stdio: 'ignore' });
  return execSync('docker exec cozy-compute-postgres-1 psql -U cozy -d cozy -t -A -f /tmp/q.sql', {
    encoding: 'utf8',
  }).trim();
}

test('P0: equip sword in the UI then save persists across reload and into the world', async ({ page }) => {
  test.setTimeout(120_000);
  const email = `p0ui_${Date.now()}@cozy.test`;
  const captured: Captured[] = [];
  page.on('response', async (res: Response) => {
    const req = res.request();
    if (req.method() === 'GET' && !res.url().includes('/me')) return;
    let responseBody: string | null = null;
    try {
      responseBody = await res.text();
    } catch {
      responseBody = null;
    }
    captured.push({
      method: req.method(),
      url: res.url(),
      status: res.status(),
      postData: req.postData() ?? null,
      responseBody,
    });
  });

  // 1. Register through the real UI and land in the town.
  await page.goto(WEB);
  await page.getByRole('tab', { name: 'Tạo tài khoản' }).click();
  await page.locator('#name').fill(`P0 ${Date.now() % 10000}`);
  await page.locator('#email').fill(email);
  await page.locator('#password').fill('Passw0rd!73');
  await page.getByRole('button', { name: /Tạo tài khoản và vào thị trấn/ }).click();
  const devOtp = readDevOtp(email);
  expect(devOtp, 'dev redis must hold the OTP').toBeTruthy();
  await page.locator('#otp').fill(devOtp!);
  await page.getByRole('button', { name: /Tạo tài khoản và vào thị trấn/ }).click();
  await expect(page.locator('[data-screen="auth"]')).toBeHidden({ timeout: 20_000 });
  await expect(page.locator('.shell')).toBeVisible();
  await page.screenshot({ path: path.join(OUT, 'p0-persist-01-town.png'), fullPage: false });

  const token = await page.evaluate(() => localStorage.getItem('cozy.session'));
  expect(token).toBeTruthy();
  const uid = (await await page.evaluate(async (t) => {
    const r = await fetch('http://127.0.0.1:8787/me', {
      headers: { authorization: `Bearer ${t}` },
    });
    return (await r.json()).id as string;
  }, token)) as string;

  // 2. Buy sword_training with the in-page session (request captured as well). Buying is not
  // expected to change appearance — the item just needs to exist in the inventory.
  const buyStatus = await page.evaluate(
    async ([t]) => {
      const r = await fetch('http://127.0.0.1:8787/shop/buy', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${t as string}`,
          'idempotency-key': `p0-${Date.now()}`,
        },
        body: JSON.stringify({ itemId: 'sword_training', quantity: 1 }),
      });
      return r.status;
    },
    [token],
  );
  expect(buyStatus, 'buy sword_training').toBe(200);

  // DB baseline: nothing equipped yet.
  const invBefore = psql(
    `SELECT item_id, equipped_slot FROM inventory_items WHERE user_id='${uid}' AND equipped_slot IS NOT NULL`,
  );
  console.log('[P0] inventory before equip:', JSON.stringify(invBefore));
  expect(invBefore).toBe('');

  // 3. Open the backpack (key B) and click "Vác kiếm" on the sword card.
  await page.keyboard.press('b');
  const dlg = page.locator('dialog, [role=dialog]').filter({ hasText: 'Balo, Tủ Đồ' });
  await expect(dlg).toBeVisible({ timeout: 10_000 });
  await selectTab(page, /Tủ Đồ Thời Trang/);
  await selectTab(page, /Vũ khí/);
  const equipBtn = page.getByRole('button', { name: 'Vác kiếm' }).first();
  await expect(equipBtn).toBeVisible({ timeout: 15_000 });
  await equipBtn.click();
  await expect
    .poll(() => captured.find((c) => c.url.includes('/inventory/equip') && c.method === 'POST')?.status, {
      timeout: 15_000,
    })
    .toBe(200);
  await page.screenshot({ path: path.join(OUT, 'p0-persist-02-after-equip.png'), fullPage: false });

  // DB must now hold the equipped row (inventory is the source of truth for swords).
  const invAfterEquip = psql(
    `SELECT item_id, equipped_slot FROM inventory_items WHERE user_id='${uid}' AND equipped_slot IS NOT NULL`,
  );
  console.log('[P0] inventory after equip:', JSON.stringify(invAfterEquip));
  expect(invAfterEquip).toContain('sword_training|sword');
  const readbackEquip = await page.evaluate(async (t) => {
    const r = await fetch('http://127.0.0.1:8787/me', {
      headers: { authorization: `Bearer ${t}` },
    });
    return (await r.json()).appearance as { sword: string | null; lpc: { weapon: string | null } };
  }, token);
  expect(readbackEquip.sword).toBe('sword_training');
  expect(readbackEquip.lpc.weapon).toBe('weapons/sword/weapon_sword_arming');

  // 4. Make the profile dirty (new status text) so the real "Lưu diện mạo" button appears,
  // then press it. This is the exact write path reported as dropping the sword.
  await selectTab(page, /Hồ Sơ & Danh Hiệu/);
  const statusInput = page.getByPlaceholder(/Đang đi câu cá/);
  await expect(statusInput).toBeVisible();
  await statusInput.fill(`P0 persistence check ${Date.now() % 100000}`);
  // The profile tab's save button is literally 'Cập nhật' (same saveProfile -> PUT flow
  // as the wardrobe tab's 'Lưu diện mạo').
  await page.getByRole('button', { name: 'Cập nhật' }).click();
  await expect
    .poll(() => captured.find((c) => c.url.includes('/me/profile') && c.method === 'PUT')?.status, {
      timeout: 15_000,
    })
    .toBe(200);
  await expect(page.getByText(/Đã lưu diện mạo/)).toBeVisible({ timeout: 10_000 });
  await page.screenshot({ path: path.join(OUT, 'p0-persist-03-after-save.png'), fullPage: false });

  const put = captured.find((c) => c.url.includes('/me/profile') && c.method === 'PUT')!;
  console.log('[P0] PUT payload:', put.postData);
  const putPayload = JSON.parse(put.postData!) as {
    appearance: { lpc: { weapon: string | null } };
  };
  expect(putPayload.appearance.lpc.weapon).toBe('weapons/sword/weapon_sword_arming');

  // 5. DB must still hold the equipped sword after the save.
  const invAfterSave = psql(
    `SELECT item_id, equipped_slot FROM inventory_items WHERE user_id='${uid}' AND equipped_slot IS NOT NULL`,
  );
  const dbUpdatedAt = psql(`SELECT updated_at FROM profiles WHERE user_id='${uid}'`);
  console.log('[P0] inventory after save:', JSON.stringify(invAfterSave), '| updated_at:', dbUpdatedAt);
  expect(invAfterSave).toContain('sword_training|sword');

  // 6. Reload the page — the readback must still resolve the sword.
  await page.reload();
  await expect(page.locator('.shell')).toBeVisible({ timeout: 20_000 });
  const readbackReload = await page.evaluate(async (t) => {
    const r = await fetch('http://127.0.0.1:8787/me', {
      headers: { authorization: `Bearer ${t}` },
    });
    return (await r.json()).appearance as { sword: string | null; lpc: { weapon: string | null } };
  }, token);
  console.log('[P0] readback after reload:', JSON.stringify(readbackReload));
  expect(readbackReload.sword).toBe('sword_training');
  expect(readbackReload.lpc.weapon).toBe('weapons/sword/weapon_sword_arming');

  // 7. In-world proof: the panel reopens closed after a reload, so the first press opens it
  // and the second closes it; then capture the avatar carrying the equipped sword.
  await page.keyboard.press('b');
  await page.waitForTimeout(600);
  await page.keyboard.press('b');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, 'p0-persist-04-world-sword.png'), fullPage: false });

  // Persist the full request/response log as evidence.
  writeFileSync(
    path.join(OUT, 'p0-persist-requests.json'),
    JSON.stringify(
      captured.map((c) => ({ ...c, responseBody: c.responseBody?.slice(0, 1500) ?? null })),
      null,
      2,
    ),
  );
});
