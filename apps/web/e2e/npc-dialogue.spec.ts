import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { API_PORT, ROOMS_PORT } from './sign-up';

const SHOTS_DIR = path.resolve(import.meta.dirname, '../../../.shots/npc-dialogue');

function isExpectedOfflineConsoleError(text: string, url = ''): boolean {
  return (
    text.includes('favicon') ||
    text.includes(`:${ROOMS_PORT}`) ||
    url.includes(`:${ROOMS_PORT}`) ||
    text.includes('matchmake') ||
    text.includes('WebSocket') ||
    text.includes('ERR_CONNECTION_REFUSED') ||
    (text.includes('ERR_FAILED') && (!url || url.includes(`:${ROOMS_PORT}`)))
  );
}

const nowIso = new Date().toISOString();

const MOCK_ME = {
  id: 'u_npc_audit_1',
  email: 'player@cozy.vn',
  role: 'player',
  emailVerified: true,
  displayName: 'Bảo Biên Hòa',
  statusText: 'Đang dạo phố Biên Hòa',
  title: 'Cư Dân Thân Thiện',
  createdAt: '2026-09-12T08:00:00.000Z',
  balances: { coin: 48520, fame: 1240, aiCreditCents: 0 },
  appearance: {
    skin: 1,
    hairStyle: 'spiky',
    hairColor: 2,
    baseTop: 3,
    hat: 'cone:#ef7a3a',
    top: 'hoodie:#6366f1',
    face: 'glasses:#2b2320',
    back: 'wings_angel:#ffffff',
    rod: 'rod_twig',
    sword: 'sword_training',
    boat: null,
    vehicle: null,
    heldFish: null,
  },
  onboarding: { completed: true, reward: { coin: 250, fame: 15 }, steps: [] },
};

const MOCK_SHOP = [
  {
    enabled: true,
    id: 'hat_beret_artist',
    type: 'clothing',
    slot: 'hat',
    name: 'Mũ Nồi Pastel',
    description: 'Nhẹ nhàng, ấm áp khi dạo phố Biên Hòa.',
    rarity: 'rare',
    rarityLabel: 'Hiếm có',
    price: 380,
    sprite: 'beret_artist:#e11d48',
    size: { w: 1, h: 1 },
    decor: 0,
    owned: 0,
    equipped: false,
    wished: false,
  },
  {
    enabled: true,
    id: 'wear_ao-noel',
    type: 'clothing',
    slot: 'ao',
    name: 'Áo choàng ông già Noel',
    description: 'Mềm mại, giữ ấm mỗi tối dạo cầu Hóa An.',
    rarity: 'epic',
    rarityLabel: 'Sử thi',
    price: 620,
    sprite: 'wear:ao-noel',
    size: { w: 1, h: 1 },
    decor: 0,
    owned: 1,
    equipped: true,
    wished: false,
  },
  {
    enabled: true,
    id: 'furn_sofa',
    type: 'furniture',
    slot: null,
    name: 'Sofa Kem Mây Bồng',
    description: 'Êm ái cho cả nhóm bạn ngồi tám chuyện suốt đêm.',
    rarity: 'rare',
    rarityLabel: 'Hiếm có',
    price: 320,
    sprite: 'sofa:#f3d6b8',
    size: { w: 2, h: 1 },
    decor: 25,
    owned: 1,
    equipped: false,
    wished: false,
  },
  {
    enabled: true,
    id: 'furn_capybara',
    type: 'furniture',
    slot: null,
    name: 'Gấu Bông Capybara',
    description: 'Capy không vội, đứng nhìn phố xá cực chill.',
    rarity: 'epic',
    rarityLabel: 'Sử thi',
    price: 540,
    sprite: 'capybara:#c49264',
    size: { w: 1, h: 1 },
    decor: 40,
    owned: 0,
    equipped: false,
    wished: true,
  },
  {
    enabled: true,
    id: 'rod_twig',
    type: 'rod',
    slot: 'rod',
    name: 'Cần Cành Cây',
    description: 'Cần câu khởi đầu mộc mạc.',
    rarity: 'common',
    rarityLabel: 'Phổ thông',
    price: 0,
    sprite: 'rod_twig',
    size: { w: 1, h: 1 },
    decor: 0,
    owned: 1,
    equipped: true,
    wished: false,
  },
  {
    enabled: true,
    id: 'rod_fiberglass',
    type: 'rod',
    slot: 'rod',
    name: 'Cần Sợi Thủy Tinh',
    description: 'Dẻo dai bền bỉ câu cá sông lớn.',
    rarity: 'rare',
    rarityLabel: 'Hiếm có',
    price: 650,
    sprite: 'rod_fiberglass',
    size: { w: 1, h: 1 },
    decor: 0,
    owned: 0,
    equipped: false,
    wished: false,
  },
  {
    enabled: true,
    id: 'car_ferrari_f40',
    type: 'vehicle',
    slot: null,
    name: 'Ferrari F40',
    description: 'Siêu xe huyền thoại lướt êm trên đại lộ Biên Hòa.',
    rarity: 'legendary',
    rarityLabel: 'Huyền thoại',
    price: 25000,
    sprite: 'car_ferrari_f40',
    size: { w: 1, h: 1 },
    decor: 0,
    owned: 0,
    equipped: false,
    wished: false,
  },
  {
    enabled: true,
    id: 'motorcycle_ducati',
    type: 'vehicle',
    slot: null,
    name: 'Ducati Panigale V4',
    description: 'Chiến mã đỏ rực uy lực cho tay lái đam mê tốc độ.',
    rarity: 'epic',
    rarityLabel: 'Sử thi',
    price: 12000,
    sprite: 'motorcycle_ducati',
    size: { w: 1, h: 1 },
    decor: 0,
    owned: 1,
    equipped: true,
    wished: false,
  },
  {
    enabled: true,
    id: 'bicycle_sky',
    type: 'vehicle',
    slot: null,
    name: 'Xe Đạp Sky Cruiser',
    description: 'Nhẹ nhàng dạo công viên ven sông Đồng Nai mỗi chiều.',
    rarity: 'common',
    rarityLabel: 'Phổ thông',
    price: 900,
    sprite: 'bicycle_sky',
    size: { w: 1, h: 1 },
    decor: 0,
    owned: 0,
    equipped: false,
    wished: false,
  },
];

const MOCK_FARM_SNAPSHOT = {
  farm: {
    ownerId: 'u_npc_audit_1',
    level: 5,
    xp: 420,
    xpToNext: 1000,
    sellBonusPct: 20,
    warehouseCapacity: 150,
    unlockedPlots: 24,
    tools: { hoe: 2, watering_can: 2, scythe: 1 },
  },
  warehouse: {
    used: 18,
    capacity: 150,
    items: [
      { itemId: 'seed_rice', quantity: 12, quality: 'normal' },
      { itemId: 'crop_rice_harvest', quantity: 6, quality: 'gold' },
    ],
  },
  plots: [],
  animals: [],
  orchard: [],
  beehives: [],
  helpers: [],
  helperLogs: [],
  pendingHelperCycles: 0,
  todayContracts: [
    {
      id: 'fc_1',
      title: 'Cung ứng Gạo Nàng Thơm',
      clientName: 'Bếp Cơm Gà 68',
      requiredItemId: 'crop_rice_harvest',
      requiredQuantity: 5,
      rewardCoin: 420,
      bonusPercent: 25,
      rewardFame: 15,
    },
  ],
  completedContracts: [],
};

async function installMocks(page: Page) {
  await page.route('**/*', async (route) => {
    const url = route.request().url();
    const u = new URL(url);
    const p = u.pathname;
    if (
      (u.hostname === '127.0.0.1' || u.hostname === 'localhost') &&
      u.port !== API_PORT &&
      u.port !== ROOMS_PORT &&
      !p.startsWith('/api/')
    ) {
      return route.continue();
    }
    const json = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify(body),
      });

    if (p.includes('/farm/me') || p.includes('/farm/visit/')) return json(MOCK_FARM_SNAPSHOT);
    if (p.includes('/farm/market')) {
      return json({
        departsAt: new Date(Date.now() + 3600_000).toISOString(),
        boats: [
          {
            boatId: 'boat_huong_hoa',
            name: 'Ghe Hương Hoa Thung Lũng',
            captainName: 'Cô Tư Lan',
            tagline: 'Thu mua gạo thơm & cung ứng giống hoa Thung Lũng!',
            accentColor: '#ec4899',
            berthIndex: 0,
            surgeItems: [{ itemId: 'crop_rice_harvest', surgePct: 55 }],
            supplies: [
              {
                itemId: 'seed_rice',
                coinPrice: 40,
                remainingQuota: 8,
                slotQuota: 10,
                requiredFarmLevel: 1,
              },
            ],
            shipmentOrder: {
              orderId: 'ship_1',
              title: 'Chuyến Hoa Đăng Sông Đồng Nai',
              description: 'Gom Gạo Nàng Thơm cho phiên chợ nổi đêm.',
              bonusPercent: 50,
              completed: false,
              rewardCoin: 850,
              rewardXp: 120,
              rewardFame: 25,
              rewardReputation: 15,
              items: [{ itemId: 'crop_rice_harvest', quantity: 5 }],
            },
          },
          {
            boatId: 'boat_nong_san',
            name: 'Ghe Nông Sản Phù Sa',
            captainName: 'Chú Bảy Xuồng',
            tagline: 'Chuyên thu mua nông sản sạch giá tốt quanh năm!',
            accentColor: '#22c55e',
            berthIndex: 1,
            surgeItems: [{ itemId: 'crop_rice_harvest', surgePct: 40 }],
            supplies: [],
          },
          {
            boatId: 'boat_co_khi',
            name: 'Ghe Cơ Khí & Phân Bón',
            captainName: 'Bác Tám Máy',
            tagline: 'Đủ loại phân bón và vật tư chăm vườn!',
            accentColor: '#f59e0b',
            berthIndex: 2,
            surgeItems: [{ itemId: 'crop_rice_harvest', surgePct: 35 }],
            supplies: [],
          },
        ],
        upcomingBoats: [
          {
            boatId: 'boat_hoang_gia',
            name: 'Thương Thuyền Hoàng Gia',
            captainName: 'Bà Hội Đồng',
            tagline: 'Săn đặc sản thượng hạng trả giá cao nhất vùng!',
            accentColor: '#a855f7',
            previewSurgeItems: [{ itemId: 'crop_rice_harvest', surgePct: 65 }],
          },
        ],
      });
    }
    if (p.endsWith('/auth/config')) return json({ emailVerificationRequired: false });
    if (p.endsWith('/me')) return json(MOCK_ME);
    if (p.endsWith('/shop')) return json(MOCK_SHOP);
    if (p.endsWith('/shop/buy')) return json({ coin: 47870, ok: true });
    if (p.endsWith('/daily')) {
      return json({
        points: 25,
        streak: {
          current: 2,
          longest: 4,
          graceShields: 1,
          lastQualifiedDay: '2026-12-08',
          unlockedTitles: [],
        },
        chests: [],
        streakMilestones: [],
        quests: [],
      });
    }
    if (p.endsWith('/events')) {
      return json({ serverTime: nowIso, current: null, upcoming: [], leaderboard: [] });
    }
    if (p.endsWith('/friends')) return json({ friends: [], incoming: [], outgoing: [] });
    if (p.endsWith('/weather') || p.includes('/weather')) {
      return json({
        condition: 'clear',
        conditionLabelVi: 'Nắng ấm',
        temperatureC: 30,
        windSpeedKmh: 8,
        precipitationMm: 0,
        solarHour: 10.5,
        timeString: '10:30',
        timePhase: 'day',
        isOverridden: false,
      });
    }
    return json({});
  });
}

test.describe('Stardew Valley NPC Dialogue & Left-Docked Shop Visual Audit', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
  });

  test('renders 3-zone shops, talk-only dialogues, quick actions, and responsive mobile cleanly', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (e) => {
      console.error('[PAGEERROR]', e.message);
      pageErrors.push(e.message);
    });
    page.on('console', (m) => {
      if (m.type() === 'error' && !isExpectedOfflineConsoleError(m.text(), m.location().url)) {
        consoleErrors.push(m.text());
      }
    });

    await installMocks(page);
    await page.addInitScript(() => {
      localStorage.setItem('cozy.session', 'npc-audit-token');
      localStorage.setItem('cozy.last_email', 'player@cozy.vn');
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.topbar', { timeout: 20_000 });
    await page.waitForTimeout(700);
    await page.addStyleTag({ content: '.conn-banner { display: none !important; }' });

    await page.evaluate(async () => {
      const mod = (await import('/src/lib/store.ts' as string)) as {
        useUi: {
          getState: () => {
            setConnection: (s: string) => void;
            setRoom: (r: { kind: string; label: string }) => void;
          };
        };
      };
      mod.useUi.getState().setConnection('online');
      mod.useUi.getState().setRoom({ kind: 'town', label: 'Thị trấn Biên Hòa' });
    });
    await page.waitForTimeout(300);

    const assertStageInsideViewport = async () => {
      const issues = await page.evaluate(() => {
        const errs: string[] = [];
        const stage = document.querySelector<HTMLElement>('.npc-stage');
        if (!stage) return ['Missing .npc-stage'];
        const sr = stage.getBoundingClientRect();
        if (sr.width < 200 || sr.height < 200) errs.push('.npc-stage collapsed');
        const portrait = stage.querySelector<HTMLElement>('.sdv-portrait-card');
        const box = stage.querySelector<HTMLElement>('.sdv-dialogue-box');
        if (!portrait || !box) errs.push('Missing portrait card or dialogue box');
        if (portrait && box) {
          const pr = portrait.getBoundingClientRect();
          const br = box.getBoundingClientRect();
          if (pr.right > window.innerWidth + 2 || pr.bottom > window.innerHeight + 2) {
            errs.push(`Portrait clips viewport: ${Math.round(pr.right)}x${Math.round(pr.bottom)}`);
          }
          if (br.right > window.innerWidth + 2 || br.bottom > window.innerHeight + 2) {
            errs.push(`Dialogue box clips viewport: ${Math.round(br.right)}x${Math.round(br.bottom)}`);
          }
        }
        return errs;
      });
      expect(issues).toEqual([]);
    };

    const assertShopItemsVisible = async (minItems = 2) => {
      const info = await page.evaluate((min) => {
        const scroll = document.querySelector<HTMLElement>('.sdv-ledger-scroll');
        if (!scroll) return { error: 'Missing .sdv-ledger-scroll', visible: 0, height: 0 };
        const sr = scroll.getBoundingClientRect();
        const cards = Array.from(scroll.querySelectorAll<HTMLElement>('.sdv-row, .sdv-tile'));
        const visible = cards.filter((el) => {
          const r = el.getBoundingClientRect();
          return r.height > 24 && r.top >= sr.top - 2 && r.bottom <= sr.bottom + 4;
        }).length;
        return {
          error: sr.height < 220 ? `.sdv-ledger-scroll too short (${Math.round(sr.height)}px)` : null,
          visible,
          height: Math.round(sr.height),
          min,
        };
      }, minItems);
      expect(info.error).toBeNull();
      expect(info.visible).toBeGreaterThanOrEqual(minItems);
    };

    // 1. 3-Zone Shop: Tiệm Ngư Cụ Bác Ba
    await page.evaluate(async () => {
      const mod = (await import('/src/lib/store.ts' as string)) as {
        useUi: { getState: () => { setPanel: (p: string | null) => void } };
      };
      mod.useUi.getState().setPanel('shop-rods');
    });
    await page.waitForSelector('.npc-stage--shop');
    await page.waitForTimeout(1400);
    await expect(page.locator('.sdv-npc-name')).toHaveText('Bác Ba');
    await assertStageInsideViewport();
    await assertShopItemsVisible(3);
    await page.screenshot({ path: path.join(SHOTS_DIR, '01-shop-bac-ba.png') });

    // 2. 3-Zone Shop: Tiệm Thời Trang Threadbare (Chị Ly)
    await page.evaluate(async () => {
      const mod = (await import('/src/lib/store.ts' as string)) as {
        useUi: {
          getState: () => {
            setPanel: (p: string | null) => void;
          };
        };
      };
      mod.useUi.getState().setPanel('shop-fashion');
    });
    await page.waitForTimeout(1400);
    await expect(page.locator('.sdv-npc-name')).toHaveText('Chị Ly');
    await assertStageInsideViewport();
    await assertShopItemsVisible(2);
    await page.screenshot({ path: path.join(SHOTS_DIR, '02-shop-fashion-chi-ly.png') });

    // 3. Switch to Furniture tab -> Anh Khoa
    await page.getByRole('tab', { name: 'Nội thất' }).click();
    await page.waitForTimeout(1400);
    await expect(page.locator('.sdv-npc-name')).toHaveText('Anh Khoa');
    await assertStageInsideViewport();
    await assertShopItemsVisible(2);
    await page.screenshot({ path: path.join(SHOTS_DIR, '03-shop-furniture-anh-khoa.png') });

    // 4. 3-Zone Shop: Tiệm Nông Nghiệp Bác Sáu
    await page.evaluate(async () => {
      const mod = (await import('/src/lib/store.ts' as string)) as {
        useUi: { getState: () => { openNpcDialogue: (id: string, o?: { openShop?: boolean }) => void } };
      };
      mod.useUi.getState().openNpcDialogue('bac_sau_nong_trai', { openShop: true });
    });
    await page.waitForTimeout(1400);
    await expect(page.locator('.sdv-npc-name')).toHaveText('Bác Sáu');
    await assertStageInsideViewport();
    await assertShopItemsVisible(2);
    await page.screenshot({ path: path.join(SHOTS_DIR, '04-shop-farm-bac-sau.png') });

    // 5. 3-Zone Shop: Showroom Gara Bạc Hà (Minh Quân)
    await page.evaluate(async () => {
      const mod = (await import('/src/lib/store.ts' as string)) as {
        useUi: {
          getState: () => {
            setRoom: (r: { kind: string; label: string }) => void;
            setPanel: (p: string | null) => void;
          };
        };
      };
      mod.useUi.getState().setRoom({ kind: 'showroom', label: 'Showroom Gara Bạc Hà' });
      mod.useUi.getState().setPanel('shop-vehicles');
    });
    await page.waitForTimeout(1400);
    await expect(page.locator('.sdv-npc-name')).toHaveText('Minh Quân');
    await assertStageInsideViewport();
    await assertShopItemsVisible(2);
    await page.screenshot({ path: path.join(SHOTS_DIR, '05-shop-showroom-vehicles.png') });

    // 6. 3-Zone Shop: Cảng Chợ Nổi Giao Thương (Cô Tư Lan)
    await page.evaluate(async () => {
      const mod = (await import('/src/lib/store.ts' as string)) as {
        useUi: { getState: () => { setPanel: (p: string | null) => void } };
      };
      mod.useUi.getState().setPanel('farm-market');
    });
    await page.waitForTimeout(1400);
    await expect(page.locator('.sdv-npc-name')).toHaveText('Cô Lan Sông Đồng Nai');
    await assertStageInsideViewport();
    await assertShopItemsVisible(1);
    await page.screenshot({ path: path.join(SHOTS_DIR, '06-shop-floating-market.png') });

    // Close via Escape
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await expect(page.locator('.npc-stage')).toHaveCount(0);

    // 7. Talk-Only Mode with Quick Actions: Võ Sư Thanh Sơn
    await page.evaluate(async () => {
      const mod = (await import('/src/lib/store.ts' as string)) as {
        useUi: { getState: () => { openNpcDialogue: (id: string) => void } };
      };
      mod.useUi.getState().openNpcDialogue('vo_su_thanh_son');
    });
    await page.waitForSelector('.npc-stage--talk');
    await page.waitForTimeout(1800);
    await expect(page.locator('.sdv-npc-name')).toHaveText('Võ Sư Thanh Sơn');
    await assertStageInsideViewport();
    await page.screenshot({ path: path.join(SHOTS_DIR, '07-talk-vo-su.png') });

    // 8. Narrow/Mobile Viewport Check (Shop Mode 390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(async () => {
      const mod = (await import('/src/lib/store.ts' as string)) as {
        useUi: { getState: () => { setPanel: (p: string | null) => void } };
      };
      mod.useUi.getState().setPanel('shop-rods');
    });
    await page.waitForTimeout(1400);
    await assertStageInsideViewport();
    await page.screenshot({ path: path.join(SHOTS_DIR, '08-responsive-mobile.png') });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
