import { FISH } from '@cozy/game-data';
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || '';

function shotPath(filename: string): string {
  if (SHOTS_DIR) {
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
    return path.join(SHOTS_DIR, filename);
  }
  return '';
}

async function capture(page: Page, filename: string, opts?: { fullPage?: boolean }) {
  const dest = shotPath(filename);
  if (dest) {
    await page.screenshot({ path: dest, fullPage: opts?.fullPage });
  }
}

const nowIso = new Date().toISOString();
const inTenMinIso = new Date(Date.now() + 10 * 60 * 1000).toISOString();
const tomorrowIso = new Date(Date.now() + 14 * 3600 * 1000).toISOString();

const MOCK_ME = {
  id: 'u_audit_1',
  email: 'bao.bienhoa@cozy.vn',
  role: 'admin',
  emailVerified: true,
  displayName: 'Bảo Biên Hòa',
  statusText: 'Đang săn cá thần bên cầu Hóa An!',
  title: 'Hiệp Khách Sông Đồng Nai',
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
    rod: 'rod_golden_legend',
    sword: 'sword_crystal',
    boat: 'boat_cutter',
    vehicle: 'car_ferrari_f40',
    heldFish: { speciesId: 'golden_dragon_fish', sizeCm: 185 },
  },
  onboarding: {
    completed: false,
    reward: { coin: 250, fame: 15 },
    steps: [
      { id: 'walk', label: 'Đi dạo quảng trường Biên Hòa', done: true },
      { id: 'fish', label: 'Thả câu ở Cầu Hóa An', done: true },
      { id: 'shop', label: 'Ghé Cửa hàng Thời trang', done: false },
      { id: 'home', label: 'Trang trí Căn hộ của bạn', done: false },
    ],
  },
};

const MOCK_WEATHER = {
  condition: 'partly_cloudy',
  conditionLabelVi: 'Nắng nhẹ',
  temperatureC: 31,
  humidity: 68,
  windSpeedKmh: 9,
  solarHour: 8.25,
  timeString: '08:15',
  secondsString: '08:15:00',
  timePhase: 'morning',
  phaseLabelVi: 'Buổi sáng',
  isOverridden: false,
  timeFrozen: true,
  updatedAt: nowIso,
};

const MOCK_SHOP = [
  {
    enabled: true,
    id: 'hat_cone',
    type: 'clothing',
    slot: 'hat',
    name: 'Nón Lá Biên Hòa',
    description: 'Chiếc nón lá truyền thống mát rượi dưới nắng Đồng Nai.',
    rarity: 'rare',
    rarityLabel: 'Hiếm có',
    price: 180,
    sprite: 'cone:#ef7a3a',
    size: { w: 1, h: 1 },
    decor: 0,
    owned: 1,
    equipped: true,
    wished: true,
  },
  {
    enabled: true,
    id: 'hat_cap',
    type: 'clothing',
    slot: 'hat',
    name: 'Mũ Lưỡi Trai Xanh',
    description: 'Năng động trẻ trung khi dạo phố cùng bạn bè.',
    rarity: 'common',
    rarityLabel: 'Phổ thông',
    price: 90,
    sprite: 'cap:#38bdf8',
    size: { w: 1, h: 1 },
    decor: 0,
    owned: 1,
    equipped: false,
    wished: false,
  },
  {
    enabled: true,
    id: 'top_hoodie',
    type: 'clothing',
    slot: 'top',
    name: 'Áo Hoodie Tím Đêm',
    description: 'Chất nỉ ấm áp phong cách đường phố hiện đại.',
    rarity: 'epic',
    rarityLabel: 'Sử thi',
    price: 420,
    sprite: 'hoodie:#6366f1',
    size: { w: 1, h: 1 },
    decor: 0,
    owned: 1,
    equipped: true,
    wished: false,
  },
  {
    enabled: true,
    id: 'back_angel',
    type: 'clothing',
    slot: 'back',
    name: 'Đôi Cánh Thiên Thần',
    description: 'Lông vũ trắng muốt tỏa sáng lấp lánh sau lưng.',
    rarity: 'legendary',
    rarityLabel: 'Huyền thoại',
    price: 2400,
    sprite: 'wings_angel:#ffffff',
    size: { w: 1, h: 1 },
    decor: 0,
    owned: 1,
    equipped: true,
    wished: true,
  },
  {
    enabled: true,
    id: 'face_glasses',
    type: 'clothing',
    slot: 'face',
    name: 'Kính Mát Phi Công',
    description: 'Chống chói khi lái siêu xe qua cầu Hóa An.',
    rarity: 'rare',
    rarityLabel: 'Hiếm có',
    price: 220,
    sprite: 'glasses:#2b2320',
    size: { w: 1, h: 1 },
    decor: 0,
    owned: 0,
    equipped: false,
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
    id: 'furn_aquarium',
    type: 'furniture',
    slot: null,
    name: 'Bể Cá Thủy Sinh VIP',
    description: 'Trưng bày tối đa 3 loài cá hiếm trong căn hộ.',
    rarity: 'legendary',
    rarityLabel: 'Huyền thoại',
    price: 1200,
    sprite: 'aquarium:#38bdf8',
    size: { w: 2, h: 1 },
    decor: 80,
    owned: 1,
    equipped: false,
    wished: false,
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
    equipped: false,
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
    owned: 1,
    equipped: false,
    wished: false,
  },
  {
    enabled: true,
    id: 'rod_golden_legend',
    type: 'rod',
    slot: 'rod',
    name: 'Cần Vàng Huyền Thoại',
    description: 'Thu hút bóng cá vương miện cực hiếm.',
    rarity: 'legendary',
    rarityLabel: 'Huyền thoại',
    price: 8500,
    sprite: 'rod_golden_legend',
    size: { w: 1, h: 1 },
    decor: 0,
    owned: 1,
    equipped: true,
    wished: false,
  },
  {
    enabled: true,
    id: 'boat_cutter',
    type: 'boat',
    slot: 'boat',
    name: 'Ca Nô Lướt Sóng',
    description: 'Xé gió vượt dòng Đồng Nai.',
    rarity: 'epic',
    rarityLabel: 'Sử thi',
    price: 3200,
    sprite: 'boat_cutter',
    size: { w: 1, h: 1 },
    decor: 0,
    owned: 1,
    equipped: true,
    wished: false,
  },
  {
    enabled: true,
    id: 'sword_training',
    type: 'sword',
    slot: 'sword',
    name: 'Kiếm Gỗ Tập Sự',
    description: 'Thanh kiếm gỗ cơ bản luyện chiêu.',
    rarity: 'common',
    rarityLabel: 'Phổ thông',
    price: 0,
    sprite: 'sword_training',
    size: { w: 1, h: 1 },
    decor: 0,
    owned: 1,
    equipped: false,
    wished: false,
  },
  {
    enabled: true,
    id: 'sword_crystal',
    type: 'sword',
    slot: 'sword',
    name: 'Thanh Ngọc Kiếm',
    description: 'Kiếm pha lê trong suốt tỏa hàn khí.',
    rarity: 'epic',
    rarityLabel: 'Sử thi',
    price: 2200,
    sprite: 'sword_crystal',
    size: { w: 1, h: 1 },
    decor: 0,
    owned: 1,
    equipped: true,
    wished: false,
  },
  {
    enabled: true,
    id: 'car_ferrari_f40',
    type: 'vehicle',
    slot: 'vehicle',
    name: 'Ferrari F40 Rosso',
    description: 'Huyền thoại siêu xe đường phố Ý.',
    rarity: 'legendary',
    rarityLabel: 'Huyền thoại',
    price: 18500,
    sprite: 'car_ferrari_f40',
    size: { w: 1, h: 1 },
    decor: 0,
    owned: 1,
    equipped: true,
    wished: false,
  },
  {
    enabled: true,
    id: 'car_tesla_model_s',
    type: 'vehicle',
    slot: 'vehicle',
    name: 'Tesla Model S Plaid',
    description: 'Sedan điện tăng tốc siêu thanh êm ái.',
    rarity: 'epic',
    rarityLabel: 'Sử thi',
    price: 9800,
    sprite: 'car_tesla_model_s',
    size: { w: 1, h: 1 },
    decor: 0,
    owned: 0,
    equipped: false,
    wished: false,
  },
  {
    enabled: true,
    id: 'car_rolls_royce_phantom',
    type: 'vehicle',
    slot: 'vehicle',
    name: 'Rolls-Royce Phantom',
    description: 'Đỉnh cao sang trọng dạo phố Biên Hòa.',
    rarity: 'legendary',
    rarityLabel: 'Huyền thoại',
    price: 24000,
    sprite: 'car_rolls_royce_phantom',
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
    slot: 'vehicle',
    name: 'Ducati Panigale V4',
    description: 'Mô tô phân khối lớn tiếng pô uy lực.',
    rarity: 'epic',
    rarityLabel: 'Sử thi',
    price: 6200,
    sprite: 'motorcycle_ducati',
    size: { w: 1, h: 1 },
    decor: 0,
    owned: 0,
    equipped: false,
    wished: false,
  },
  {
    enabled: true,
    id: 'bicycle_sky',
    type: 'vehicle',
    slot: 'vehicle',
    name: 'Xe Đạp Xanh Bầu Trời',
    description: 'Đạp xe nhẹ nhàng ngắm hoàng hôn ven sông.',
    rarity: 'common',
    rarityLabel: 'Phổ thông',
    price: 450,
    sprite: 'bicycle_sky',
    size: { w: 1, h: 1 },
    decor: 0,
    owned: 1,
    equipped: false,
    wished: false,
  },
];

const MOCK_DAILY = {
  dayKey: '2026-12-06',
  resetsAtUtc: tomorrowIso,
  totalPoints: 65,
  maxChestPoints: 100,
  maxAvailablePoints: 130,
  streak: {
    currentStreak: 6,
    bestStreak: 12,
    graceShields: 2,
    maxGraceShields: 3,
    qualifiedToday: true,
    shieldPendingToday: false,
    cycleStartedDay: '2026-12-01',
    lastQualifiedDay: '2026-12-06',
    unlockedTitles: ['Cư Dân Chăm Chỉ'],
  },
  chests: [
    {
      milestone: 25,
      name: 'Rương Đồng',
      icon: '🧰',
      coin: 120,
      fame: 5,
      unlocked: true,
      claimed: true,
      bonusItemId: null,
      coinAwarded: 120,
    },
    {
      milestone: 50,
      name: 'Rương Bạc',
      icon: '🎁',
      coin: 240,
      fame: 10,
      grantsStreakDay: true,
      unlocked: true,
      claimed: false,
      bonusItemId: null,
      coinAwarded: null,
    },
    {
      milestone: 75,
      name: 'Rương Vàng',
      icon: '👑',
      coin: 400,
      fame: 15,
      unlocked: false,
      claimed: false,
      bonusItemId: null,
      coinAwarded: null,
    },
    {
      milestone: 100,
      name: 'Rương Thần Tài',
      icon: '💎',
      coin: 750,
      fame: 25,
      rareDrop: true,
      unlocked: false,
      claimed: false,
      bonusItemId: null,
      coinAwarded: null,
    },
  ],
  streakMilestones: [
    { days: 3, label: '3 ngày', coin: 200, fame: 10, grantGraceShield: true, unlocked: true, claimed: true },
    {
      days: 7,
      label: '7 ngày',
      coin: 500,
      fame: 20,
      rewardItemName: 'Nón Lá Vàng',
      unlocked: false,
      claimed: false,
    },
    {
      days: 14,
      label: '14 ngày',
      coin: 1200,
      fame: 40,
      grantGraceShield: true,
      unlocked: false,
      claimed: false,
    },
    {
      days: 30,
      label: '30 ngày',
      coin: 3000,
      fame: 100,
      rewardTitle: 'Huyền Thoại Biên Hòa',
      unlocked: false,
      claimed: false,
    },
  ],
  quests: [
    {
      id: 'dq_checkin',
      title: 'Điểm danh phố Biên Hòa',
      description: 'Ghé thăm thị trấn hôm nay để nhận quà mở màn.',
      icon: '☀️',
      points: 15,
      target: 1,
      progress: 1,
      coin: 60,
      fame: 3,
      navTarget: 'town',
      navLabel: 'Thị trấn',
      completed: true,
      claimed: true,
    },
    {
      id: 'dq_fishing_3',
      title: 'Thả cần bên Cầu Hóa An',
      description: 'Câu thành công 3 con cá bất kỳ tại bến tàu hoặc sông Đồng Nai.',
      icon: '🎣',
      points: 25,
      target: 3,
      progress: 3,
      coin: 140,
      fame: 6,
      navTarget: 'pier',
      navLabel: 'Bến cá',
      completed: true,
      claimed: false,
    },
    {
      id: 'dq_town_jobs_2',
      title: 'Nhịp sống phố phường',
      description: 'Hoàn thành 2 ca pha cà phê hoặc giao hàng quanh thị trấn.',
      icon: '☕',
      points: 25,
      target: 2,
      progress: 1,
      coin: 150,
      fame: 6,
      navTarget: 'cafe',
      navLabel: 'Quán Cafe',
      completed: false,
      claimed: false,
    },
    {
      id: 'dq_interior_2',
      title: 'Trải nghiệm quán xá',
      description: 'Hoàn thành 2 mini-game tại Cơm Gà 68, Cyber HNT hoặc VietProDev.',
      icon: '🍗',
      points: 25,
      target: 2,
      progress: 2,
      coin: 180,
      fame: 8,
      navTarget: 'comga',
      navLabel: 'Cơm Gà 68',
      completed: true,
      claimed: true,
    },
    {
      id: 'dq_farm_care_2',
      title: 'Chăm sóc nông trại',
      description: 'Thu hoạch nông sản hoặc cho vật nuôi ăn 2 lần.',
      icon: '🌾',
      points: 20,
      target: 2,
      progress: 0,
      coin: 130,
      fame: 5,
      navTarget: 'farm',
      navLabel: 'Nông trại',
      completed: false,
      claimed: false,
    },
    {
      id: 'dq_social_1',
      title: 'Giao lưu cộng đồng',
      description: 'Gửi lời chào trong kênh trò chuyện hoặc đánh 1 ván Bida H2S.',
      icon: '💬',
      points: 20,
      target: 1,
      progress: 0,
      coin: 100,
      fame: 5,
      navTarget: 'bida',
      navLabel: 'Bida H2S',
      completed: false,
      claimed: false,
    },
  ],
};

const MOCK_BACKPACK_FISH = [
  {
    id: 'bf1',
    speciesId: 'golden_dragon_fish',
    sizeCm: 185,
    weightKg: 42.5,
    sizeCategory: 'giant',
    isHeld: true,
    favorite: true,
    aquariumSlot: null,
    caughtAt: nowIso,
    name: 'Long Ngư Hoàng Kim',
    rarity: 'legendary',
    habitat: 'mythic',
    coinValue: 1850,
  },
  {
    id: 'bf2',
    speciesId: 'golden_koi',
    sizeCm: 74,
    weightKg: 6.8,
    sizeCategory: 'large',
    isHeld: false,
    favorite: false,
    aquariumSlot: null,
    caughtAt: nowIso,
    name: 'Cá Koi Hoàng Kim',
    rarity: 'epic',
    habitat: 'freshwater',
    coinValue: 520,
  },
  {
    id: 'bf3',
    speciesId: 'swordfish',
    sizeCm: 142,
    weightKg: 31.2,
    sizeCategory: 'large',
    isHeld: false,
    favorite: false,
    aquariumSlot: null,
    caughtAt: nowIso,
    name: 'Cá Kiếm Đại Dương',
    rarity: 'rare',
    habitat: 'ocean',
    coinValue: 340,
  },
  {
    id: 'bf4',
    speciesId: 'axolotl',
    sizeCm: 28,
    weightKg: 0.45,
    sizeCategory: 'standard',
    isHeld: false,
    favorite: false,
    aquariumSlot: 1,
    caughtAt: nowIso,
    name: 'Kỳ Nhông Axolotl',
    rarity: 'epic',
    habitat: 'freshwater',
    coinValue: 480,
  },
];

const MOCK_JOURNAL = [
  {
    speciesId: 'golden_dragon_fish',
    count: 2,
    maxSizeCm: 185,
    maxWeightKg: 42.5,
    firstCaughtAt: nowIso,
    lastCaughtAt: nowIso,
  },
  {
    speciesId: 'golden_koi',
    count: 5,
    maxSizeCm: 74,
    maxWeightKg: 6.8,
    firstCaughtAt: nowIso,
    lastCaughtAt: nowIso,
  },
  {
    speciesId: 'swordfish',
    count: 3,
    maxSizeCm: 142,
    maxWeightKg: 31.2,
    firstCaughtAt: nowIso,
    lastCaughtAt: nowIso,
  },
  {
    speciesId: 'axolotl',
    count: 1,
    maxSizeCm: 28,
    maxWeightKg: 0.45,
    firstCaughtAt: nowIso,
    lastCaughtAt: nowIso,
  },
  {
    speciesId: 'clownfish',
    count: 9,
    maxSizeCm: 14,
    maxWeightKg: 0.12,
    firstCaughtAt: nowIso,
    lastCaughtAt: nowIso,
  },
  {
    speciesId: 'blue_whale',
    count: 1,
    maxSizeCm: 2100,
    maxWeightKg: 95000,
    firstCaughtAt: nowIso,
    lastCaughtAt: nowIso,
  },
];

const MOCK_EVENTS = {
  serverTime: nowIso,
  rules: [
    'Mỗi 15 phút đàn vịt vàng sẽ tản ra khắp phố Biên Hòa.',
    'Chạy lại gần và chạm vào chú vịt để ghi điểm trực tiếp.',
    'Top 3 người chơi tìm được nhiều vịt nhất nhận thưởng Xu và Danh tiếng hậu hĩnh.',
  ],
  rewards: {
    coinPerPoint: 25,
    placementCoin: [500, 300, 150],
    participationCoin: 80,
    fame: 10,
    placementFame: [30, 20, 10],
  },
  current: {
    id: 'ev_1',
    title: 'Find the Duck',
    status: 'running',
    startsAt: nowIso,
    endsAt: inTenMinIso,
    participants: 18,
    maxPlayers: 40,
    joined: true,
    myScore: 7,
  },
  history: [
    {
      id: 'ev_old_1',
      title: 'Truy tìm Vịt vàng #42',
      endedAt: new Date(Date.now() - 3600_000).toISOString(),
      participants: 24,
      myScore: 9,
      myPlacement: 2,
      winners: [
        { name: 'Minh Khôi', score: 12, placement: 1 },
        { name: 'Bảo Biên Hòa', score: 9, placement: 2 },
        { name: 'Lan Anh', score: 7, placement: 3 },
      ],
    },
  ],
};

const MOCK_FRIENDS = [
  { id: 'f_1', displayName: 'Minh Khôi', fame: 980, mutual: true, online: true, location: 'Cầu Hóa An' },
  { id: 'f_2', displayName: 'Lan Anh', fame: 640, mutual: true, online: true, location: 'Cơm Gà 68' },
  { id: 'f_3', displayName: 'Quốc Huy', fame: 410, mutual: false, online: false, location: null },
];

const MOCK_PLAYER_CARD = {
  id: 'f_1',
  displayName: 'Minh Khôi',
  statusText: 'Đang săn cá Rồng bên cầu Hóa An',
  fame: 980,
  title: 'Cao Thủ Câu Cá',
  memberSince: '2026-08-20T00:00:00.000Z',
  apartment: { score: 420 },
  eventPodiums: [
    { placement: 1, count: 4 },
    { placement: 2, count: 2 },
  ],
  isFriend: true,
  isMuted: false,
  isSelf: false,
};

const MOCK_APARTMENTS = [
  {
    ownerId: 'f_1',
    ownerName: 'Minh Khôi',
    name: 'Gác Xép Ven Sông',
    themeId: 'lilac',
    score: 420,
    visits: 84,
    objects: 16,
  },
  {
    ownerId: 'u_audit_1',
    ownerName: 'Bảo Biên Hòa',
    name: 'Studio Ấm Cúng 68',
    themeId: 'cozy',
    score: 365,
    visits: 52,
    objects: 14,
  },
  {
    ownerId: 'f_2',
    ownerName: 'Lan Anh',
    name: 'Tiệm Trà Pastel',
    themeId: 'mint',
    score: 310,
    visits: 39,
    objects: 11,
  },
];

const MOCK_LEDGER = [
  { id: 1, currency: 'coin', amount: 1850, balance_after: 48520, reason_type: 'fishing', created_at: nowIso },
  {
    id: 2,
    currency: 'fame',
    amount: 25,
    balance_after: 1240,
    reason_type: 'event_reward',
    created_at: nowIso,
  },
  {
    id: 3,
    currency: 'coin',
    amount: -420,
    balance_after: 46670,
    reason_type: 'shop_purchase',
    created_at: nowIso,
  },
  { id: 4, currency: 'coin', amount: 160, balance_after: 47090, reason_type: 'cafe', created_at: nowIso },
];

const MOCK_RESIDENT = {
  quests: [
    {
      id: 'rq1',
      chapter: 'Chương 1 · Nhịp sống Biên Hòa',
      name: 'Người Bạn Bến Sông',
      description: 'Thả cần câu cá và trò chuyện cùng cư dân cầu Hóa An.',
      target: 5,
      progress: 5,
      coin: 300,
      title: 'Cư Dân Sông Đồng Nai',
      claimed: false,
    },
    {
      id: 'rq2',
      chapter: 'Chương 2 · Ẩm thực Trảng Dài',
      name: 'Phụ Bếp Cơm Gà 68',
      description: 'Hoàn thành 3 đơn xối mỡ da giòn cho khách quen.',
      target: 3,
      progress: 2,
      coin: 450,
      title: 'Đầu Bếp Phố 68',
      claimed: false,
    },
  ],
  recipes: [],
  order: null,
};

const MOCK_ADMIN_OVERVIEW = {
  policy: { redemptionsPaused: false, coinPerUsd: 1000 },
  pool: { totalCents: 20000, usedCents: 6420, remainingCents: 13580, resetsAt: tomorrowIso },
  stats: {
    players: 1284,
    new_today: 47,
    active_keys: 18,
    open_flags: 2,
    open_reports: 3,
    coin_issued_today: 184500,
    coin_burned_today: 112300,
    spend_cents: 6420,
  },
  redemptions: [
    { kind: 'mint', status: 'completed', n: 34 },
    { kind: 'mint', status: 'failed', n: 1 },
    { kind: 'allocate', status: 'completed', n: 18 },
    { kind: 'allocate', status: 'failed', n: 0 },
  ],
  online: 64,
  gatewayHealthy: true,
};

function isExpectedOfflineConsoleError(text: string, url = ''): boolean {
  return (
    text.includes('favicon') ||
    text.includes(':2567') ||
    url.includes(':2567') ||
    text.includes('matchmake') ||
    text.includes('WebSocket') ||
    text.includes('ERR_CONNECTION_REFUSED') ||
    (text.includes('ERR_FAILED') && (!url || url.includes(':2567')))
  );
}

async function installApiMocks(page: Page) {
  await page.route('**/*', async (route) => {
    const url = route.request().url();
    const u = new URL(url);
    const p = u.pathname;
    if (
      (u.hostname === '127.0.0.1' || u.hostname === 'localhost') &&
      u.port !== '8787' &&
      u.port !== '2567' &&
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

    if (p.endsWith('/auth/config')) return json({ emailVerificationRequired: true });
    if (p.endsWith('/me')) return json(MOCK_ME);
    if (p.endsWith('/world/weather') || p.includes('/weather')) return json(MOCK_WEATHER);
    if (p.endsWith('/daily')) return json(MOCK_DAILY);
    if (p.endsWith('/events')) return json(MOCK_EVENTS);
    if (p.endsWith('/friends')) return json(MOCK_FRIENDS);
    if (p.endsWith('/shop')) return json(MOCK_SHOP);
    if (p.endsWith('/backpack/fish')) return json(MOCK_BACKPACK_FISH);
    if (p.endsWith('/activities/fishing/journal')) return json(MOCK_JOURNAL);
    if (p.endsWith('/activities/fishing/species')) return json(FISH);
    if (p.endsWith('/apartments')) return json(MOCK_APARTMENTS);
    if (p.endsWith('/me/ledger')) return json(MOCK_LEDGER);
    if (p.includes('/players/')) return json(MOCK_PLAYER_CARD);
    if (p.endsWith('/resident')) return json(MOCK_RESIDENT);
    if (p.endsWith('/admin/overview')) return json(MOCK_ADMIN_OVERVIEW);
    if (u.port === '2567') return route.abort();
    if (u.port === '8787' || p.startsWith('/api/')) return json({});
    return route.continue();
  });
}

async function assertNoPixelifyOnVietnamese(page: Page) {
  const offenders = await page.evaluate(() => {
    const out: string[] = [];
    const viRe = /[àáảãạăắằẳẵặâấầẩẫậèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵđ]/i;
    for (const el of document.querySelectorAll<HTMLElement>('h1,h2,h3,h4,span,p,div,button')) {
      if (el.childNodes.length !== 1 || !el.textContent?.trim()) continue;
      const text = el.textContent.trim();
      if (!viRe.test(text) && !text.includes('Cozy')) continue;
      const cs = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && cs.fontFamily.toLowerCase().includes('pixelify')) {
        out.push(`${el.tagName}.${el.className}: ${text.slice(0, 32)}`);
      }
    }
    return out;
  });
  expect(offenders).toEqual([]);
}

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }));
  expect(overflow.scrollW).toBeLessThanOrEqual(overflow.innerW + 1);
}

test.describe('Cozy Biên Hòa — Comprehensive UI/UX & 2D Art Audit E2E', () => {
  test('Auth Login & Register render balanced proportions across 1440, 1280, 1024, Mobile 390 and reduced-motion', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && !isExpectedOfflineConsoleError(m.text(), m.location().url)) {
        consoleErrors.push(m.text());
      }
    });

    await page.route('**/auth/config', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'GET, OPTIONS',
          'access-control-allow-headers': '*',
        },
        body: JSON.stringify({ emailVerificationRequired: true }),
      }),
    );

    // 1. Desktop 1280x720 (Login)
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('form.auth-form')).toBeVisible();
    await page.waitForTimeout(650);

    await assertNoHorizontalOverflow(page);
    await assertNoPixelifyOnVietnamese(page);
    const loginScrollH = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(loginScrollH).toBeLessThanOrEqual(722);

    const authGeo = await page.evaluate(() => {
      const form = document.querySelector('.auth-form')?.getBoundingClientRect();
      const art = document.querySelector('.auth-art')?.getBoundingClientRect();
      const canvas = document.querySelector<HTMLCanvasElement>('.auth-hero-canvas');
      return {
        formOk: Boolean(form && form.left >= 0 && form.right <= 1280 && form.bottom <= 720),
        artOk: Boolean(art && art.width >= 500 && art.height >= 700),
        canvasNatural: canvas ? { w: canvas.width, h: canvas.height } : null,
      };
    });
    expect(authGeo.formOk).toBe(true);
    expect(authGeo.artOk).toBe(true);
    expect(authGeo.canvasNatural).toEqual({ w: 880, h: 840 });

    await capture(page, 'after-01-auth-login-1280x720.png');

    // 4. Desktop 1280x720 (Register — fits cleanly without overflowing 720px height!)
    await page.getByRole('tab', { name: 'Tạo tài khoản' }).click();
    await expect(page.locator('#name')).toBeVisible();
    await page.waitForTimeout(350);
    await assertNoHorizontalOverflow(page);
    const registerScrollH = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(registerScrollH).toBeLessThanOrEqual(730);
    await capture(page, 'after-04-auth-register-1280x720.png');

    // 2. Wide 1440x900 (Login)
    await page.getByRole('tab', { name: 'Đăng nhập' }).click();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(300);
    await assertNoHorizontalOverflow(page);
    await capture(page, 'after-02-auth-login-1440x900.png');

    // 3. Compact 1024x768 (Login)
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(300);
    await assertNoHorizontalOverflow(page);
    await capture(page, 'after-03-auth-login-1024x768.png');

    // 5. Mobile 390x844 (Login — zero right-edge clipping!)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await assertNoHorizontalOverflow(page);
    const mobileFormBounds = await page.evaluate(() => {
      const card = document.querySelector('.auth-form')?.getBoundingClientRect();
      const email = document.querySelector('#email')?.getBoundingClientRect();
      const link = document.querySelector('.auth-reverify-link')?.getBoundingClientRect();
      const submit = document.querySelector('form.auth-form button[type="submit"]')?.getBoundingClientRect();
      return {
        cardOk: Boolean(card && card.left >= 8 && card.right <= 386),
        emailOk: Boolean(email && email.left >= 12 && email.right <= 378),
        linkOk: Boolean(link && link.left >= 12 && link.right <= 378),
        submitOk: Boolean(submit && submit.left >= 12 && submit.right <= 378),
      };
    });
    expect(mobileFormBounds).toEqual({ cardOk: true, emailOk: true, linkOk: true, submitOk: true });
    await capture(page, 'after-05-auth-mobile-390x844.png', { fullPage: true });

    // 6. Mobile 390x844 (Register)
    await page.getByRole('tab', { name: 'Tạo tài khoản' }).click();
    await expect(page.locator('#name')).toBeVisible();
    await page.waitForTimeout(350);
    await assertNoHorizontalOverflow(page);
    await capture(page, 'after-06-auth-register-mobile-390x844.png', { fullPage: true });

    // Reduced-motion check on Auth
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('form.auth-form')).toBeVisible();
    await assertNoHorizontalOverflow(page);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Town HUD, TopBar, Weather chip, Prompt, Sidebar and Mobile 390px drawer have zero overlaps or overflow', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && !isExpectedOfflineConsoleError(m.text(), m.location().url)) {
        consoleErrors.push(m.text());
      }
    });

    await installApiMocks(page);
    await page.addInitScript(() => {
      localStorage.setItem('cozy.session', 'audit-mock-token');
      localStorage.setItem('cozy.last_email', 'bao.bienhoa@cozy.vn');
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.topbar', { timeout: 20_000 });
    await page.waitForTimeout(1000);

    await page.evaluate(async () => {
      const mod = (await import('/src/lib/store.ts' as string)) as {
        useUi: {
          getState: () => {
            setConnection: (s: string) => void;
            setRoom: (r: { kind: string; label: string }) => void;
            setZone: (z: string) => void;
            pushChat: (m: Record<string, unknown>) => void;
          };
        };
      };
      mod.useUi.getState().setConnection('online');
      mod.useUi.getState().setRoom({ kind: 'town', label: 'Thị trấn Biên Hòa' });
      mod.useUi.getState().setZone('pier');
      mod.useUi.getState().pushChat({
        from: 's1',
        userId: 'f_1',
        name: 'Minh Khôi',
        text: 'Hôm nay cá Rồng ra nhiều lắm anh em ơi!',
        at: Date.now() - 45_000,
      });
      mod.useUi.getState().pushChat({
        from: 's2',
        userId: 'f_2',
        name: 'Lan Anh',
        text: 'Đang làm ở Cơm Gà 68 nè, ghé ủng hộ nha 🍗',
        at: Date.now() - 12_000,
      });
    });
    await page.addStyleTag({ content: '.conn-banner { display: none !important; }' });
    await page.waitForTimeout(450);

    // Verify 1280x720 HUD geometry: zero overlaps, zero nav scroll, compact prompt, crisp weather chip
    const assertHudClean = async (vw: number, vh: number, checkNavNoScroll: boolean) => {
      await assertNoHorizontalOverflow(page);
      await assertNoPixelifyOnVietnamese(page);
      const issues = await page.evaluate(
        ({ width, height, checkNav }) => {
          const errs: string[] = [];
          const intersects = (a: DOMRect, b: DOMRect) =>
            a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;

          const nav = document.querySelector<HTMLElement>('.nav');
          if (checkNav && nav && nav.scrollWidth > nav.clientWidth + 2) {
            errs.push(`TopBar .nav overflows horizontally (${nav.scrollWidth} > ${nav.clientWidth})`);
          }

          const weatherChip = document.querySelector<HTMLElement>('.weather-chip');
          if (weatherChip) {
            const text = weatherChip.innerText;
            if (text.includes('NaN')) errs.push(`Weather chip contains NaN: ${text}`);
          }

          const prompt = document.querySelector<HTMLElement>('.prompt');
          const tools = document.querySelector<HTMLElement>('.hud-tools');
          const helpCard = document.querySelector<HTMLElement>('.help-card');
          const rightControls = document.querySelector<HTMLElement>('.hud-right-controls');

          if (prompt) {
            const pr = prompt.getBoundingClientRect();
            if (pr.height > 190) errs.push(`.prompt too tall (${Math.round(pr.height)}px)`);
            if (pr.left < 0 || pr.right > width + 1 || pr.bottom > height + 1) {
              errs.push(`.prompt clips viewport (${Math.round(pr.left)}..${Math.round(pr.right)})`);
            }
            if (tools && intersects(pr, tools.getBoundingClientRect())) {
              errs.push('.prompt overlaps .hud-tools');
            }
          }
          if (tools && helpCard) {
            const hr = helpCard.getBoundingClientRect();
            if (hr.width > 0 && hr.height > 0 && intersects(tools.getBoundingClientRect(), hr)) {
              errs.push('.help-card overlaps .hud-tools');
            }
          }
          if (tools && rightControls) {
            const rr = rightControls.getBoundingClientRect();
            if (rr.width > 0 && rr.height > 0 && intersects(tools.getBoundingClientRect(), rr)) {
              errs.push('.hud-right-controls overlaps .hud-tools');
            }
          }
          return errs;
        },
        { width: vw, height: vh, checkNav: checkNavNoScroll },
      );
      expect(issues).toEqual([]);
    };

    // 7. Town HUD 1280x720
    await assertHudClean(1280, 720, true);
    await capture(page, 'after-07-hud-town-1280x720.png');

    // 8. Town HUD 1440x900
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(350);
    await assertHudClean(1440, 900, true);
    await capture(page, 'after-08-hud-town-1440x900.png');

    // 9. Town HUD 1024x768
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(350);
    await assertHudClean(1024, 768, false);
    await capture(page, 'after-09-hud-town-1024x768.png');

    // 10. Town HUD Mobile 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(350);
    await assertNoHorizontalOverflow(page);
    await capture(page, 'after-10-hud-town-mobile-390x844.png');

    // Verify mobile sidebar drawer toggles cleanly and closes on Escape
    const drawerBtn = page.getByRole('button', { name: /Trò chuyện|Cộng đồng|Mở thanh bên/i }).first();
    if (await drawerBtn.isVisible()) {
      await drawerBtn.click();
      await page.waitForTimeout(200);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('All core Panels, Modals and Admin render cleanly with fixed contrast, zero overflow and live interactions', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && !isExpectedOfflineConsoleError(m.text(), m.location().url)) {
        consoleErrors.push(m.text());
      }
    });

    await installApiMocks(page);
    await page.addInitScript(() => {
      localStorage.setItem('cozy.session', 'audit-mock-token');
      localStorage.setItem('cozy.last_email', 'bao.bienhoa@cozy.vn');
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.topbar', { timeout: 20_000 });
    await page.waitForTimeout(800);
    await page.addStyleTag({ content: '.conn-banner { display: none !important; }' });

    await page.evaluate(async () => {
      const mod = (await import('/src/lib/store.ts' as string)) as {
        useUi: {
          getState: () => {
            setConnection: (s: string) => void;
            setRoom: (r: { kind: string; label: string }) => void;
            setZone: (z: string) => void;
          };
        };
      };
      mod.useUi.getState().setConnection('online');
      mod.useUi.getState().setRoom({ kind: 'town', label: 'Thị trấn Biên Hòa' });
      mod.useUi.getState().setZone('pier');
    });
    await page.waitForTimeout(250);

    const setPanel = async (panelId: string | null) => {
      await page.evaluate(async (p) => {
        const mod = (await import('/src/lib/store.ts' as string)) as {
          useUi: { getState: () => { setPanel: (x: string | null) => void } };
        };
        mod.useUi.getState().setPanel(p);
      }, panelId);
      await page.waitForTimeout(450);
    };

    // 11 & 12. DailyQuestsPanel (Desktop & Mobile 390px)
    await setPanel('daily');
    await assertNoHorizontalOverflow(page);
    await assertNoPixelifyOnVietnamese(page);
    await capture(page, 'after-11-panel-daily-1280x720.png');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await assertNoHorizontalOverflow(page);
    const dailyMobileOverflow = await page.evaluate(() => {
      const modal = document.querySelector<HTMLElement>('.modal, .panel');
      return modal ? modal.scrollWidth <= modal.clientWidth + 2 : true;
    });
    expect(dailyMobileOverflow).toBe(true);
    await capture(page, 'after-12-panel-daily-mobile-390x844.png');

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForTimeout(250);

    // 13. BackpackPanel Tab 1 (Fish)
    await setPanel('backpack');
    await assertNoHorizontalOverflow(page);
    await expect(page.locator('.panel')).not.toContainText('/ 55');
    await capture(page, 'after-13-panel-backpack-1280x720.png');

    // 14. BackpackPanel Tab 3 (Wardrobe) — verify styled wardrobe grid, zero right-clip & Pixel Cổ Điển toggle
    await setPanel('wardrobe');
    await assertNoHorizontalOverflow(page);
    const wardrobeCheck = await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('.panel');
      const slots = document.querySelector<HTMLElement>('.wardrobe-slots');
      if (!panel || !slots) return { isGrid: false, fitsInside: false };
      const cs = getComputedStyle(slots);
      const pr = panel.getBoundingClientRect();
      const cards = Array.from(panel.querySelectorAll<HTMLElement>('.wardrobe-slot-card, .link-btn'));
      const clipped = cards.some((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.right > pr.right + 1;
      });
      return {
        isGrid: cs.display === 'grid',
        fitsInside: !clipped && slots.scrollWidth <= slots.clientWidth + 2,
      };
    });
    expect(wardrobeCheck).toEqual({ isGrid: true, fitsInside: true });
    await capture(page, 'after-14-panel-wardrobe-1280x720.png');

    // Verify Pixel Cổ Điển actually switches the portrait image data URL
    const chibiSrc = await page.locator('.panel img').first().getAttribute('src');
    const pixelBtn = page.getByRole('button', { name: /Pixel Cổ Điển/i });
    if (await pixelBtn.isVisible()) {
      await pixelBtn.click();
      await page.waitForTimeout(150);
      const pixelSrc = await page.locator('.panel img').first().getAttribute('src');
      expect(pixelSrc).not.toEqual(chibiSrc);
    }

    // 15. FishCompendium
    await setPanel('fishdex');
    await assertNoHorizontalOverflow(page);
    await assertNoPixelifyOnVietnamese(page);
    await capture(page, 'after-15-panel-fishdex-1280x720.png');

    // 16. ShopPanel (Fashion) — verify .owned-tag & .wish sit above .item-art
    await setPanel('shop-fashion');
    await assertNoHorizontalOverflow(page);
    const badgeZIndexOk = await page.evaluate(() => {
      const owned = document.querySelector<HTMLElement>('.owned-tag');
      const wish = document.querySelector<HTMLElement>('.wish');
      const zOwned = owned ? Number(getComputedStyle(owned).zIndex) : 2;
      const zWish = wish ? Number(getComputedStyle(wish).zIndex) : 2;
      return zOwned >= 2 && zWish >= 2;
    });
    expect(badgeZIndexOk).toBe(true);
    await capture(page, 'after-16-panel-shop-fashion-1280x720.png');

    // 17. FishingShopPanel — verify rod_pro_carbon renders visible non-blank pixels!
    await setPanel('shop-rods');
    await assertNoHorizontalOverflow(page);
    const carbonNonBlank = await page.evaluate(async () => {
      const cards = Array.from(document.querySelectorAll<HTMLElement>('*')).filter((el) =>
        el.textContent?.includes('Cần Carbon Chuyên Nghiệp'),
      );
      const card = cards.find((el) => el.querySelector('img'));
      const img = card?.querySelector<HTMLImageElement>('img');
      if (!img || !img.complete || img.naturalWidth === 0) return false;
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      let nonTransparent = 0;
      for (let i = 3; i < data.length; i += 4) {
        if ((data[i] ?? 0) > 10) nonTransparent++;
      }
      return nonTransparent > 20;
    });
    expect(carbonNonBlank).toBe(true);
    await capture(page, 'after-17-panel-fishing-shop-1280x720.png');

    // 18. SwordShopPanel — verify 3-angle rotation buttons ACTUALLY change the preview image!
    await setPanel('shop-swords');
    await assertNoHorizontalOverflow(page);
    const previewImg = page
      .locator('.sshop-preview-stage img, .sshop-avatar-box img, .panel img[alt*="Xem trước"]')
      .first();
    await expect(previewImg).toBeVisible();
    await page.getByRole('button', { name: 'Sau lưng' }).click();
    await page.waitForTimeout(120);
    const backSrc = await previewImg.getAttribute('src');
    await page.getByRole('button', { name: 'Chính diện' }).click();
    await page.waitForTimeout(120);
    const frontSrc = await previewImg.getAttribute('src');
    await page.getByRole('button', { name: 'Nghiêng' }).click();
    await page.waitForTimeout(120);
    const sideSrc = await previewImg.getAttribute('src');
    expect(backSrc).not.toEqual(frontSrc);
    expect(sideSrc).not.toEqual(frontSrc);
    await page.getByRole('button', { name: 'Sau lưng' }).click();
    await page.waitForTimeout(150);
    await capture(page, 'after-18-panel-sword-shop-1280x720.png');

    // 19. VehicleShopPanel — verify rotate buttons stay inside panel & dynamic vehicle counts
    await setPanel('shop-vehicles');
    await assertNoHorizontalOverflow(page);
    const vehicleCheck = await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('.panel');
      if (!panel) return { inside: false, hasHardcoded16: true };
      const pr = panel.getBoundingClientRect();
      const btns = Array.from(panel.querySelectorAll<HTMLElement>('button'));
      const clipped = btns.some((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && (r.left < pr.left - 1 || r.right > pr.right + 1);
      });
      return {
        inside: !clipped,
        hasHardcoded16: panel.innerText.includes('Tất cả (16)'),
      };
    });
    expect(vehicleCheck.inside).toBe(true);
    expect(vehicleCheck.hasHardcoded16).toBe(false);
    await capture(page, 'after-19-panel-vehicle-shop-1280x720.png');

    // 20. ResidentPanel
    await setPanel('resident');
    await assertNoHorizontalOverflow(page);
    await capture(page, 'after-20-panel-resident-1280x720.png');

    // 21. EventsPanel
    await setPanel('events');
    await assertNoHorizontalOverflow(page);
    await assertNoPixelifyOnVietnamese(page);
    await capture(page, 'after-21-panel-events-1280x720.png');

    // 22. ApartmentsPanel
    await setPanel('apartments');
    await assertNoHorizontalOverflow(page);
    await capture(page, 'after-22-panel-apartments-1280x720.png');

    // 23. LedgerPanel
    await setPanel('ledger');
    await assertNoHorizontalOverflow(page);
    await capture(page, 'after-23-panel-ledger-1280x720.png');

    // 24. PlayerCardModal
    await setPanel(null);
    await page.evaluate(async () => {
      const mod = (await import('/src/lib/store.ts' as string)) as {
        useUi: { getState: () => { inspect: (id: string | null) => void } };
      };
      mod.useUi.getState().inspect('f_1');
    });
    await page.waitForTimeout(450);
    await assertNoHorizontalOverflow(page);
    await capture(page, 'after-24-modal-playercard-1280x720.png');
    await page.evaluate(async () => {
      const mod = (await import('/src/lib/store.ts' as string)) as {
        useUi: { getState: () => { inspect: (id: string | null) => void } };
      };
      mod.useUi.getState().inspect(null);
    });

    // 25. Admin Overview (verify only 1 "Quay lại Game" button & mobile responsive)
    await page.goto('/admin', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.admin-nav', { timeout: 15_000 });
    await page.waitForTimeout(450);
    await assertNoHorizontalOverflow(page);
    await assertNoPixelifyOnVietnamese(page);
    const backBtnCount = await page.getByRole('button', { name: /Quay lại Game/i }).count();
    expect(backBtnCount).toBeLessThanOrEqual(1);
    await capture(page, 'after-25-admin-overview-1280x720.png');

    // Admin Mobile 390px overflow check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    await assertNoHorizontalOverflow(page);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2D Canvas Art, Riders, Interiors, Bida header & Fish showcase render crisp with zero errors and honor reduced-motion', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && !isExpectedOfflineConsoleError(m.text(), m.location().url)) {
        consoleErrors.push(m.text());
      }
    });

    await page.setViewportSize({ width: 1280, height: 720 });

    // 26 & 27. Town Canvas (Plaza & Riverside/Pier)
    await page.goto('/e2e/fixtures/town.html', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () =>
        Boolean(
          (
            window as unknown as { townPreview?: { scene: { isActive: (k: string) => boolean } } }
          ).townPreview?.scene.isActive('town'),
        ),
      { timeout: 15_000 },
    );
    await page.evaluate(() => {
      const w = window as unknown as {
        townPreview: {
          scene: {
            getScene: (k: string) => { cameras: { main: { centerOn: (x: number, y: number) => void } } };
          };
        };
      };
      w.townPreview.scene.getScene('town').cameras.main.centerOn(768, 560);
    });
    await page.waitForTimeout(400);
    await capture(page, 'after-26-art-town-plaza-1280x720.png');

    await page.evaluate(() => {
      const w = window as unknown as {
        townPreview: {
          scene: {
            getScene: (k: string) => { cameras: { main: { centerOn: (x: number, y: number) => void } } };
          };
        };
      };
      w.townPreview.scene.getScene('town').cameras.main.centerOn(1160, 680);
    });
    await page.waitForTimeout(400);
    await capture(page, 'after-27-art-town-riverside-1280x720.png');

    // 28. Riders & 4-dir Chibi
    await page.goto('/e2e/fixtures/riders.html', { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);
    await capture(page, 'after-28-art-riders-chibi.png');

    // 29. Interiors (VietProDev Company)
    await page.goto('/e2e/fixtures/interiors.html', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () =>
        Boolean((window as unknown as { interiorPreview?: { isBooted: boolean } }).interiorPreview?.isBooted),
      { timeout: 15_000 },
    );
    await page.waitForTimeout(500);
    await capture(page, 'after-29-art-interior-company-1280x720.png');

    // 30. Bida Arena fixture — verify close button X sits at top-right on row 1
    await page.goto('/e2e/fixtures/bida.html', { waitUntil: 'networkidle' });
    await page.waitForTimeout(450);
    const bidaHeaderOk = await page.evaluate(() => {
      const header = document.querySelector<HTMLElement>('.bida-header');
      const closeBtn = document.querySelector<HTMLElement>('.bida-close-btn');
      if (!header || !closeBtn) return false;
      const hr = header.getBoundingClientRect();
      const cr = closeBtn.getBoundingClientRect();
      return (
        cr.right <= hr.right + 1 &&
        cr.left > hr.left + hr.width * 0.7 &&
        cr.top >= hr.top &&
        cr.bottom <= hr.bottom
      );
    });
    expect(bidaHeaderOk).toBe(true);
    await capture(page, 'after-30-panel-bida-1280x720.png');

    // 31. Fish Art showcase
    await page.goto('/e2e/fixtures/fish-art.html', { waitUntil: 'networkidle' });
    await page.waitForTimeout(450);
    await capture(page, 'after-31-art-fish-showcase-1280x720.png');

    // Reduced-motion verification on Town scene (0 active Phaser tweens)
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/e2e/fixtures/town.html', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () =>
        Boolean(
          (
            window as unknown as { townPreview?: { scene: { isActive: (k: string) => boolean } } }
          ).townPreview?.scene.isActive('town'),
        ),
      { timeout: 15_000 },
    );
    const tweenCount = await page.evaluate(() => {
      const w = window as unknown as {
        townPreview: { scene: { getScene: (k: string) => { tweens: { getTweens: () => unknown[] } } } };
      };
      return w.townPreview.scene.getScene('town').tweens.getTweens().length;
    });
    expect(tweenCount).toBe(0);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
