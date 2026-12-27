import type { ItemDefinitionSeed } from './items.js';

// ============================================================================
// 1. VIETNAM TIMEZONE HELPERS (UTC+7 DETERMINISTIC DAY BOUNDARIES)
// ============================================================================

const VN_UTC_OFFSET_MS = 7 * 3600 * 1000;
const DAY_MS = 86_400_000;

/**
 * Computes deterministic Vietnam (UTC+7) calendar date string `YYYY-MM-DD`
 * and exact UTC boundaries `[startUtc, endUtc)` for server-authoritative daily resets.
 */
export function vietnamDayString(now: Date): { dayKey: string; startUtc: Date; endUtc: Date } {
  const shifted = new Date(now.getTime() + VN_UTC_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth();
  const day = shifted.getUTCDate();
  const dayKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const startUtc = new Date(Date.UTC(year, month, day) - VN_UTC_OFFSET_MS);
  const endUtc = new Date(startUtc.getTime() + DAY_MS);
  return { dayKey, startUtc, endUtc };
}

/** Exact integer calendar days elapsed from `fromDayKey` to `toDayKey` (`YYYY-MM-DD`). */
export function daysBetweenDayKeys(fromDayKey: string, toDayKey: string): number {
  const fromMs = Date.parse(`${fromDayKey}T00:00:00Z`);
  const toMs = Date.parse(`${toDayKey}T00:00:00Z`);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return 0;
  return Math.round((toMs - fromMs) / DAY_MS);
}

// ============================================================================
// 2. INTERIOR VENUE ACTIVITY SLUGS & TUNING KNOBS
// ============================================================================

export type InteriorActivitySlug = 'comga_fryer' | 'cyber_esports' | 'company_bugfix' | 'dntu_scholar';

export const INTERIOR_ACTIVITY_SLUGS: readonly InteriorActivitySlug[] = [
  'comga_fryer',
  'cyber_esports',
  'company_bugfix',
  'dntu_scholar',
] as const;

export type InteriorVenueRoom = 'comga' | 'cybernet' | 'company' | 'university';

export interface InteriorActivityConfig {
  room: InteriorVenueRoom;
  venueLabel: string;
  baseCoin: number;
  maxBonusCoin: number;
  fame: number;
  timeLimitMs: number;
  minElapsedMs: number;
  dailySoftCap: number;
  overCapMultiplier: number;
}

export const INTERIOR_ACTIVITY_DEFAULT_CONFIGS: Record<InteriorActivitySlug, InteriorActivityConfig> = {
  comga_fryer: {
    room: 'comga',
    venueLabel: 'Quán Cơm Gà Xối Mỡ 68 Biên Hòa',
    baseCoin: 36,
    maxBonusCoin: 24,
    fame: 3,
    timeLimitMs: 25000,
    minElapsedMs: 2200,
    dailySoftCap: 25,
    overCapMultiplier: 0.25,
  },
  cyber_esports: {
    room: 'cybernet',
    venueLabel: 'Cyber Game HNT Trảng Dài',
    baseCoin: 40,
    maxBonusCoin: 25,
    fame: 3,
    timeLimitMs: 28000,
    minElapsedMs: 2000,
    dailySoftCap: 25,
    overCapMultiplier: 0.25,
  },
  company_bugfix: {
    room: 'company',
    venueLabel: 'Văn Phòng Công Ty VietProDev',
    baseCoin: 42,
    maxBonusCoin: 23,
    fame: 4,
    timeLimitMs: 30000,
    minElapsedMs: 1800,
    dailySoftCap: 25,
    overCapMultiplier: 0.25,
  },
  dntu_scholar: {
    room: 'university',
    venueLabel: 'Đại Học Công Nghệ Đồng Nai (DNTU)',
    baseCoin: 50,
    maxBonusCoin: 20,
    fame: 5,
    timeLimitMs: 60000,
    minElapsedMs: 2200,
    dailySoftCap: 20,
    overCapMultiplier: 0.25,
  },
};

// ============================================================================
// 3. DAILY QUESTS, ACTIVITY CHESTS (25/50/75/100) & STREAK MILESTONES
// ============================================================================

export type DailyQuestId =
  | 'dq_checkin'
  | 'dq_fishing_3'
  | 'dq_town_jobs_2'
  | 'dq_interior_2'
  | 'dq_farm_care_2'
  | 'dq_social_1'
  | 'dq_cave_1';

export type DailyNavDestination =
  'town' | 'pier' | 'cafe' | 'comga' | 'farm' | 'bida' | 'cybernet' | 'company' | 'university' | 'cave';

export interface DailyQuestDefinition {
  id: DailyQuestId;
  title: string;
  description: string;
  icon: string;
  target: number;
  points: number;
  coin: number;
  fame: number;
  navTarget: DailyNavDestination;
  navLabel: string;
}

/**
 * 7 cozy daily quests totaling 155 Activity Points so players only need 4-5 quests
 * of their preferred playstyle to unlock the 100-point Diamond Chest!
 */
export const DAILY_QUESTS: readonly DailyQuestDefinition[] = [
  {
    id: 'dq_checkin',
    title: 'Chào Buổi Sáng Biên Hòa',
    description: 'Dạo bước hít thở không khí khu phố Biên Hòa và điểm danh mở đầu ngày mới.',
    icon: '☀️',
    target: 1,
    points: 15,
    coin: 30,
    fame: 1,
    navTarget: 'town',
    navLabel: 'Dạo Quảng Trường',
  },
  {
    id: 'dq_fishing_3',
    title: 'Cần Thủ Sông Đồng Nai',
    description: 'Câu thành công 3 chú cá tại Cầu Hóa An hoặc chèo thuyền ra sông lớn.',
    icon: '🎣',
    target: 3,
    points: 25,
    coin: 55,
    fame: 3,
    navTarget: 'pier',
    navLabel: 'Ra Cầu Hóa An',
  },
  {
    id: 'dq_town_jobs_2',
    title: 'Nhịp Sống Phố Phường',
    description: 'Hoàn thành 2 ca pha chế tại Cà Phê Bean There hoặc giao kiện hàng Siêu Tốc.',
    icon: '☕',
    target: 2,
    points: 25,
    coin: 60,
    fame: 3,
    navTarget: 'cafe',
    navLabel: 'Tới Tiệm Cà Phê',
  },
  {
    id: 'dq_interior_2',
    title: 'Dạo Quanh Tiệm Quán',
    description: 'Hoàn thành 2 hoạt động tại Cơm Gà 68, Cyber HNT, VietProDev hoặc trường DNTU.',
    icon: '🏮',
    target: 2,
    points: 25,
    coin: 65,
    fame: 4,
    navTarget: 'comga',
    navLabel: 'Ghé Cơm Gà 68',
  },
  {
    id: 'dq_farm_care_2',
    title: 'Mùa Vụ Xanh Tươi',
    description: 'Thực hiện 2 lượt thu hoạch, chăm đàn vật nuôi, bán nông sản hoặc giao hợp đồng Bác Sáu.',
    icon: '🌾',
    target: 2,
    points: 20,
    coin: 50,
    fame: 3,
    navTarget: 'farm',
    navLabel: 'Về Trang Trại',
  },
  {
    id: 'dq_social_1',
    title: 'Hàng Xóm Thân Thiết',
    description: 'Đấu 1 ván Bida H2S, ghi lưu bút căn hộ, bình chọn nhà đẹp hoặc giao 1 món bếp Cơm Gà.',
    icon: '🤝',
    target: 1,
    points: 20,
    coin: 50,
    fame: 4,
    navTarget: 'bida',
    navLabel: 'Giao Lưu Bida H2S',
  },
  {
    id: 'dq_cave_1',
    title: 'Thợ Săn Ngọc',
    description: 'Hạ một kẻ canh thang máy bất kỳ trong Hang Ngọc.',
    icon: '💠',
    target: 1,
    points: 25,
    coin: 60,
    fame: 3,
    navTarget: 'cave',
    navLabel: 'Tới Hang Ngọc',
  },
] as const;

export type ChestMilestone = 25 | 50 | 75 | 100;

export interface DailyActivityChestDefinition {
  milestone: ChestMilestone;
  name: string;
  tier: 'bronze' | 'silver' | 'gold' | 'diamond';
  icon: string;
  coin: number;
  fame: number;
  grantsStreakDay: boolean;
  rareDrop?: {
    itemId: string;
    itemName: string;
    chance: number;
    duplicateFallbackCoin: number;
  };
}

export const DAILY_ACTIVITY_CHESTS: readonly DailyActivityChestDefinition[] = [
  {
    milestone: 25,
    name: 'Rương Đồng Khởi Đầu',
    tier: 'bronze',
    icon: '📦',
    coin: 60,
    fame: 3,
    grantsStreakDay: false,
  },
  {
    milestone: 50,
    name: 'Rương Bạc Chuyên Cần',
    tier: 'silver',
    icon: '🎁',
    coin: 120,
    fame: 6,
    grantsStreakDay: true,
  },
  {
    milestone: 75,
    name: 'Rương Vàng Thịnh Vượng',
    tier: 'gold',
    icon: '✨',
    coin: 220,
    fame: 12,
    grantsStreakDay: false,
  },
  {
    milestone: 100,
    name: 'Rương Kim Cương Biên Hòa',
    tier: 'diamond',
    icon: '💎',
    coin: 400,
    fame: 25,
    grantsStreakDay: false,
    rareDrop: {
      itemId: 'furn_lucky_cat_gold',
      itemName: 'Mèo Thần Tài Vẫy Tay',
      chance: 0.15,
      duplicateFallbackCoin: 200,
    },
  },
] as const;

export type StreakTarget = 3 | 7 | 14 | 30;

export interface StreakMilestoneDefinition {
  days: StreakTarget;
  label: string;
  coin: number;
  fame: number;
  grantGraceShield?: number;
  rewardItemId?: string;
  rewardItemName?: string;
  duplicateFallbackCoin?: number;
  rewardTitle?: string;
}

export const STREAK_MILESTONES: readonly StreakMilestoneDefinition[] = [
  {
    days: 3,
    label: '3 Ngày Sôi Nổi',
    coin: 150,
    fame: 10,
  },
  {
    days: 7,
    label: '7 Ngày Bền Bỉ',
    coin: 500,
    fame: 35,
    grantGraceShield: 1,
  },
  {
    days: 14,
    label: '14 Ngày Gắn Bó',
    coin: 1200,
    fame: 80,
    rewardItemId: 'hat_non_la_bienhoa',
    rewardItemName: 'Nón Lá Vẽ Tay Sông Phố',
    duplicateFallbackCoin: 400,
  },
  {
    days: 30,
    label: '30 Ngày Tri Kỷ',
    coin: 3000,
    fame: 200,
    rewardTitle: 'Trái Tim Biên Hòa',
  },
] as const;

/** Exclusive collectible items granted by Daily Chest 100 & 14-Day Streak. */
export const DAILY_REWARD_ITEM_SEEDS: readonly ItemDefinitionSeed[] = [
  {
    id: 'furn_lucky_cat_gold',
    type: 'furniture',
    sprite: 'duckstatue:#f59e0b',
    size: { w: 1, h: 1 },
    decor: 10,
    name: 'Mèo Thần Tài Vẫy Tay',
    rarity: 'legendary',
    coinPrice: 5800,
    description:
      'Tượng linh vật mạ vàng 24K vẫy tay chiêu tài lộc cho căn hộ, kỷ vật hiếm từ Rương Kim Cương 100 điểm.',
  },
  {
    id: 'hat_non_la_bienhoa',
    type: 'clothing',
    slot: 'hat',
    sprite: 'straw_summer:#eab308',
    name: 'Nón Lá Vẽ Tay Sông Phố',
    rarity: 'epic',
    coinPrice: 2600,
    description:
      'Chiếc nón lá mộc mạc vẽ tay cảnh cầu Hóa An và sông Đồng Nai dành riêng cho cư dân giữ chuỗi 14 ngày sôi nổi.',
  },
] as const;

// ============================================================================
// 4. INTERIOR MINI-GAME 1: CƠM GÀ XỐI MỠ 68 BIÊN HÒA ('comga_fryer')
// ============================================================================

export type ComgaSauceId = 'mam_toi_ot' | 'xi_dau_hanh_phi';

export interface ComgaSauceOption {
  id: ComgaSauceId;
  label: string;
  shortNote: string;
}

export const COMGA_SAUCES: readonly ComgaSauceOption[] = [
  {
    id: 'mam_toi_ot',
    label: 'Nước mắm tỏi ớt kẹo đặc',
    shortNote: 'Cay thơm nồng nàn chuẩn vị Biên Hòa',
  },
  {
    id: 'xi_dau_hanh_phi',
    label: 'Xì dầu hành phi giòn thơm',
    shortNote: 'Đậm đà dịu ngọt hợp cơm đỏ nóng hổi',
  },
] as const;

export interface ComgaOrderSpec {
  id: string;
  dishName: string;
  customer: string;
  customerQuote: string;
  targetTempC: number;
  preferredSauce: ComgaSauceId;
  sweetSpotWidth: number;
  baseSweepHz: number;
}

export const COMGA_ORDERS: readonly ComgaOrderSpec[] = [
  {
    id: 'comga_dui_goc_tu',
    dishName: 'Cơm Gà Xối Mỡ Đùi Góc Tư Da Giòn',
    customer: 'Anh Tài Tài Xế Ba Gác',
    customerQuote: 'Cho anh phần đùi góc tư xối mỡ thiệt giòn, rưới mắm tỏi ớt cay tê nha em!',
    targetTempC: 180,
    preferredSauce: 'mam_toi_ot',
    sweetSpotWidth: 0.2,
    baseSweepHz: 0.92,
  },
  {
    id: 'comga_canh_mam_toi',
    dishName: 'Cơm Đỏ Cánh Gà Xối Mỡ Mắm Tỏi',
    customer: 'Chị Lan Tiểu Thương Chợ Biên Hòa',
    customerQuote: 'Cánh gà da phồng giòn rụm chấm mắm tỏi ớt kẹo là hết sảy con bà bảy!',
    targetTempC: 184,
    preferredSauce: 'mam_toi_ot',
    sweetSpotWidth: 0.19,
    baseSweepHz: 1.0,
  },
  {
    id: 'comga_ma_dui_xi_dau',
    dishName: 'Cơm Gà Má Đùi Xì Dầu Hành Phi',
    customer: 'Bạn Minh Sinh Viên DNTU',
    customerQuote: 'Em vừa thi vấn đáp xong đói quá, cho em dĩa má đùi chan xì dầu hành phi thơm lừng ạ!',
    targetTempC: 178,
    preferredSauce: 'xi_dau_hanh_phi',
    sweetSpotWidth: 0.21,
    baseSweepHz: 0.88,
  },
  {
    id: 'comga_dac_biet_op_la',
    dishName: 'Cơm Gà 68 Đặc Biệt Thêm Trứng Ốp Đào',
    customer: 'Anh Tuấn Tech Lead VietProDev',
    customerQuote: 'Cứu đói ca trực server tối nay bằng phần đặc biệt xì dầu hành phi béo ngậy nhé!',
    targetTempC: 182,
    preferredSauce: 'xi_dau_hanh_phi',
    sweetSpotWidth: 0.18,
    baseSweepHz: 1.05,
  },
  {
    id: 'comga_xe_phay_hanh_tay',
    dishName: 'Cơm Gà Da Giòn Xé Phay Trộn Hành Tây',
    customer: 'Cô Tư Khu Chung Cư',
    customerQuote: 'Nhớ canh lửa dầu vừa tới để thịt mềm ngọt, kèm chén nước mắm tỏi ớt nghen con!',
    targetTempC: 176,
    preferredSauce: 'mam_toi_ot',
    sweetSpotWidth: 0.2,
    baseSweepHz: 0.95,
  },
  {
    id: 'comga_combo_hai_canh_cay',
    dishName: 'Combo Đôi Gà Xối Mỡ Giòn Tan Ớt Hiểm',
    customer: 'Tuyển Thủ Bảo Cyber HNT',
    customerQuote: 'Vừa thắng chuỗi 5 trận liên tiếp, làm ngay phần gà giòn rụm mắm tỏi ớt ăn mừng!',
    targetTempC: 186,
    preferredSauce: 'mam_toi_ot',
    sweetSpotWidth: 0.18,
    baseSweepHz: 1.12,
  },
] as const;

export interface ComgaRoundSpec {
  round: number;
  sweetSpotCenter: number;
  sweetSpotWidth: number;
  sweepSpeedHz: number;
}

// ============================================================================
// 5. INTERIOR MINI-GAME 2: CYBER GAME HNT TRẢNG DÀI ('cyber_esports')
// ============================================================================

export interface CyberDrillSpec {
  id: string;
  title: string;
  coachLine: string;
  targetCount: number;
  windowMs: number;
  gridCols: number;
  gridRows: number;
}

export const CYBER_DRILLS: readonly CyberDrillSpec[] = [
  {
    id: 'drill_flick_280hz',
    title: 'Flick Shot 280Hz Trảng Dài',
    coachLine: 'Bảo Staff: "Màn 280Hz mượt như nhung, vẩy tâm hạ gọn 10 bia tập lấy hạng S nào!"',
    targetCount: 10,
    windowMs: 1800,
    gridCols: 4,
    gridRows: 3,
  },
  {
    id: 'drill_reflex_sting',
    title: 'Phản Xạ Tia Chớp Sting Dâu',
    coachLine: 'Đội trưởng Nam: "Giữ nhịp thở đều, có thể click chuột hoặc bấm phím 1–4 theo cột bia!"',
    targetCount: 10,
    windowMs: 1750,
    gridCols: 4,
    gridRows: 3,
  },
  {
    id: 'drill_clutch_arena',
    title: 'Clutch 1v5 Chung Kết Khu Phố',
    coachLine: 'BLV Hoàng: "Cả phòng máy VIP đang cổ vũ sau lưng, bắn chuẩn từng mục tiêu nhé!"',
    targetCount: 10,
    windowMs: 1700,
    gridCols: 4,
    gridRows: 3,
  },
  {
    id: 'drill_precision_pro',
    title: 'Đường Đạn Chuẩn Xác HNT Pro',
    coachLine: 'Bảo Staff: "Đạt từ 7/10 mục tiêu trở lên là chắc suất nhận thưởng giải phong trào!"',
    targetCount: 10,
    windowMs: 1850,
    gridCols: 4,
    gridRows: 3,
  },
] as const;

export interface CyberTargetSpec {
  id: number;
  col: number; // 0..3 (maps directly to keyboard shortcut 1..4!)
  row: number; // 0..2
  normX: number;
  normY: number;
}

// ============================================================================
// 6. INTERIOR MINI-GAME 3: CÔNG TY VIETPRODEV ('company_bugfix')
// ============================================================================

export interface CompanyFixStep {
  id: string;
  command: string;
  label: string;
}

export interface CompanyIncidentSpec {
  id: string;
  title: string;
  severity: 'SEV-1 KHẨN CẤP' | 'SEV-2 CAO';
  reporter: string;
  symptom: string;
  orderedSteps: readonly [CompanyFixStep, CompanyFixStep, CompanyFixStep, CompanyFixStep];
}

export const COMPANY_INCIDENTS: readonly CompanyIncidentSpec[] = [
  {
    id: 'inc_force_push_friday',
    title: 'Thực tập sinh gõ nhầm git push --force lúc 16h59 thứ Sáu!',
    severity: 'SEV-1 KHẨN CẤP',
    reporter: 'PM Thảo Vy (đang cầm ly trà sữa run tay)',
    symptom: 'Nhánh main mất sạch 14 commit tính năng mới ngay trước giờ demo cuối tuần.',
    orderedSteps: [
      {
        id: 'reflog',
        command: 'git reflog show origin/main',
        label: 'Tra mã SHA commit gốc trong nhật ký reflog',
      },
      {
        id: 'lock_branch',
        command: 'gh repo lock-branch main',
        label: 'Khóa tạm nhánh main chặn push đè thêm',
      },
      {
        id: 'restore_sha',
        command: 'git reset --hard HEAD@{1}',
        label: 'Khôi phục cây code về đúng bản ổn định',
      },
      {
        id: 'redeploy',
        command: 'pnpm ci:deploy --verify',
        label: 'Chạy lại pipeline kiểm thử và mở khóa nhánh',
      },
    ],
  },
  {
    id: 'inc_cat_on_server_keyboard',
    title: 'Hoàng thượng Mướp nằm ườn lên bàn phím cơ làm trôi cấu hình Redis!',
    severity: 'SEV-1 KHẨN CẤP',
    reporter: 'Dev Hùng Backend',
    symptom: 'Bốn ngón chân mèo ấn tổ hợp phím lạ khiến bộ nhớ đệm vị trí nhân vật nhảy loạn xạ.',
    orderedSteps: [
      {
        id: 'bribe_cat',
        command: 'cat-treat --flavor=pate-ca-ngu',
        label: 'Dụ mèo Mướp ra ghế sofa bằng pate cá ngừ',
      },
      { id: 'diff_cfg', command: 'redis-cli config get *', label: 'Đối chiếu thông số cấu hình bị gõ nhầm' },
      {
        id: 'reload_env',
        command: 'systemctl reload cozy-redis',
        label: 'Nạp lại cấu hình chuẩn từ biến môi trường',
      },
      {
        id: 'health_ping',
        command: 'curl -fsS localhost:8787/readyz',
        label: 'Xác nhận kết nối PONG xanh mượt trở lại',
      },
    ],
  },
  {
    id: 'inc_infinite_useeffect',
    title: 'Vòng lặp useEffect quên mảng dependency bắn 8.000 request/giây!',
    severity: 'SEV-1 KHẨN CẤP',
    reporter: 'QA Linh Đan',
    symptom: 'Thanh tải trang quay tít như chong chóng tre, quạt tản nhiệt tủ Rack rú vang cả phòng.',
    orderedSteps: [
      {
        id: 'rate_shield',
        command: 'nginx --enable-burst-limit',
        label: 'Bật khiên giới hạn tần suất chặn bão request',
      },
      {
        id: 'trace_hook',
        command: 'rg "useEffect" apps/web/src',
        label: 'Khoanh vùng component gọi API lặp vô tận',
      },
      {
        id: 'patch_deps',
        command: 'pnpm --filter @cozy/web build',
        label: 'Đóng gói bản vá mảng dependency chuẩn xác',
      },
      {
        id: 'purge_cdn',
        command: 'cdn-cli cache purge --hot',
        label: 'Làm mới gói giao diện cho toàn bộ người chơi',
      },
    ],
  },
  {
    id: 'inc_boba_near_rack',
    title: 'Cảnh báo độ ẩm tăng vọt ở Tủ Server 01 vì ly cà phê đá để quên!',
    severity: 'SEV-2 CAO',
    reporter: 'SysAdmin Minh Khôi',
    symptom: 'Cảm biến nhiệt ẩm nháy đèn vàng liên hồi ngay cạnh ổ cắm nguồn dự phòng UPS.',
    orderedSteps: [
      {
        id: 'move_cup',
        command: 'ops-safety --clear-liquid',
        label: 'Di dời ly cà phê đá về đúng quầy pantry',
      },
      {
        id: 'switch_ups',
        command: 'ups-ctl failover --line=B',
        label: 'Chuyển tải sang đường điện dự phòng an toàn',
      },
      {
        id: 'dry_vent',
        command: 'fan-array --mode=dehumidify',
        label: 'Kích hoạt luồng gió hút ẩm làm khô khe tản nhiệt',
      },
      {
        id: 'clear_alarm',
        command: ' grafana-cli alert ack --ok',
        label: 'Kiểm tra điện áp ổn định và tắt còi báo động',
      },
    ],
  },
  {
    id: 'inc_disk_console_log',
    title: 'Ổ cứng máy chủ báo đầy 99% vì 200GB log debug "chạy tới đây rồi"!',
    severity: 'SEV-1 KHẨN CẤP',
    reporter: 'DevOps Quốc Bảo',
    symptom: 'PostgreSQL sắp từ chối ghi giao dịch mới vì phân vùng lưu trữ log phình to đột biến.',
    orderedSteps: [
      {
        id: 'inspect_du',
        command: 'du -sh /var/log/cozy/*',
        label: 'Định vị tệp nhật ký đang chiếm trọn ổ cứng',
      },
      {
        id: 'rotate_logs',
        command: 'logrotate -f /etc/logrotate.d/cozy',
        label: 'Nén và cắt gọn tệp log cũ không gián đoạn',
      },
      {
        id: 'set_level',
        command: 'export LOG_LEVEL=info',
        label: 'Hạ mức ghi log từ trace về info tiêu chuẩn',
      },
      {
        id: 'verify_tx',
        command: 'psql -c "SELECT 1" cozy_db',
        label: 'Xác minh cơ sở dữ liệu ghi nhận giao dịch mượt mà',
      },
    ],
  },
  {
    id: 'inc_ssl_midnight_renew',
    title: 'Chứng chỉ HTTPS sắp hết hạn sau 15 phút nữa vì cron tự động bị kẹt!',
    severity: 'SEV-2 CAO',
    reporter: 'Security Lead Hải Yến',
    symptom: 'Trình duyệt sắp hiện cảnh báo ổ khóa đỏ nếu không gia hạn kịp chứng chỉ TLS mới.',
    orderedSteps: [
      {
        id: 'check_expiry',
        command: 'openssl x509 -enddate -noout',
        label: 'Kiểm tra thời hạn chính xác của chứng chỉ hiện tại',
      },
      {
        id: 'unlock_acme',
        command: 'rm -f /tmp/certbot.lock',
        label: 'Gỡ khóa tiến trình gia hạn bị treo từ tuần trước',
      },
      {
        id: 'issue_cert',
        command: 'certbot renew --non-interactive',
        label: 'Cấp mới chứng chỉ TLS sạch đẹp từ máy chủ xác thực',
      },
      {
        id: 'reload_proxy',
        command: 'nginx -s reload',
        label: 'Áp dụng chứng chỉ mới êm ru không rớt kết nối',
      },
    ],
  },
  {
    id: 'inc_utc7_cron_drift',
    title: 'Bộ đếm sự kiện khu phố đặt nhầm múi giờ UTC+0 thay vì Biên Hòa UTC+7!',
    severity: 'SEV-2 CAO',
    reporter: 'Game Designer Minh Anh',
    symptom: 'Đồng hồ đếm ngược Rương Năng Động lệch mất 7 tiếng khiến cư dân ngơ ngác hỏi thăm.',
    orderedSteps: [
      {
        id: 'pause_scheduler',
        command: 'jobs-cli pause daily-reset',
        label: 'Tạm dừng bộ lập lịch đang chạy lệch múi giờ',
      },
      {
        id: 'patch_tz',
        command: 'tz-config --set Asia/Ho_Chi_Minh',
        label: 'Chuẩn hóa hàm tính ngày về chuẩn UTC+7 Việt Nam',
      },
      {
        id: 'run_unit_test',
        command: 'pnpm --filter @cozy/api test',
        label: 'Chạy bộ kiểm thử xác nhận mốc 00:00 chính xác',
      },
      {
        id: 'resume_scheduler',
        command: 'jobs-cli resume --sync-clock',
        label: 'Đồng bộ lại đồng hồ sự kiện và mở lại dịch vụ',
      },
    ],
  },
  {
    id: 'inc_connection_pool_leak',
    title: 'Quên giải phóng kết nối client.release() khi ngoại lệ xảy ra!',
    severity: 'SEV-1 KHẨN CẤP',
    reporter: 'Tech Lead Tuấn Anh',
    symptom: 'Hồ kết nối cơ sở dữ liệu chạm trần 20/20 khiến bảng xếp hạng tải chậm rì.',
    orderedSteps: [
      {
        id: 'list_idle',
        command: 'psql -c "SELECT * FROM pg_stat_activity"',
        label: 'Liệt kê các phiên kết nối đang treo idle in transaction',
      },
      {
        id: 'reap_stuck',
        command: 'pg_terminate_backend(stuck_pid)',
        label: 'Thu hồi an toàn các kết nối bị treo quá hạn',
      },
      {
        id: 'wrap_finally',
        command: 'git apply fix-withTx-finally.patch',
        label: 'Bọc khối try/finally đảm bảo luôn trả kết nối về pool',
      },
      {
        id: 'rollout_api',
        command: 'pm2 reload cozy-api --update-env',
        label: 'Khởi chạy bản vá không thời gian chết (zero-downtime)',
      },
    ],
  },
] as const;

// ============================================================================
// 7. INTERIOR MINI-GAME 4: ĐẠI HỌC CÔNG NGHỆ ĐỒNG NAI ('dntu_scholar')
// ============================================================================

export type DntuTopic = 'culture' | 'traffic' | 'ecology' | 'engineering';

/** Client-safe question payload (never exposes `correctIndex` over the wire before completion). */
export interface DntuClientQuestion {
  id: string;
  topic: DntuTopic;
  topicLabel: string;
  question: string;
  options: readonly [string, string, string, string];
}

/** Full server-authoritative question record including answer key and Thầy Tân's explanation. */
export interface DntuServerQuestion extends DntuClientQuestion {
  correctIndex: 0 | 1 | 2 | 3;
  explanation: string;
}

export function toClientDntuQuestion(q: DntuServerQuestion): DntuClientQuestion {
  return {
    id: q.id,
    topic: q.topic,
    topicLabel: q.topicLabel,
    question: q.question,
    options: q.options,
  };
}

export const DNTU_QUESTION_BANK: readonly DntuServerQuestion[] = [
  // --- Văn hóa & Địa danh Biên Hòa - Đồng Nai (6 câu) ---
  {
    id: 'dntu_bh_01',
    topic: 'culture',
    topicLabel: 'Văn Hóa Biên Hòa',
    question:
      'Cây cầu nổi tiếng nào bắc qua sông Đồng Nai kết nối trung tâm Biên Hòa và bến thuyền trong thị trấn?',
    options: ['Cầu Rồng', 'Cầu Hóa An', 'Cầu Trường Tiền', 'Cầu Nhật Tân'],
    correctIndex: 1,
    explanation:
      'Cầu Hóa An là cây cầu huyết mạch gắn liền với nhịp sống và bến thuyền sông Đồng Nai tại Biên Hòa.',
  },
  {
    id: 'dntu_bh_02',
    topic: 'culture',
    topicLabel: 'Văn Hóa Biên Hòa',
    question:
      'Đặc sản trái cây nào của vùng Tân Triều (Biên Hòa - Đồng Nai) nổi tiếng ngọt thanh và làm gỏi cực ngon?',
    options: ['Vải thiều Lục Ngạn', 'Nhãn lồng Hưng Yên', 'Bưởi đường lá cam Tân Triều', 'Đào Sapa'],
    correctIndex: 2,
    explanation:
      'Làng bưởi Tân Triều bên dòng sông Đồng Nai trứ danh với bưởi đường lá cam và món gỏi bưởi tôm thịt.',
  },
  {
    id: 'dntu_bh_03',
    topic: 'culture',
    topicLabel: 'Văn Hóa Biên Hòa',
    question: 'Dòng gốm truyền thống lâu đời nào là niềm tự hào mỹ thuật của vùng đất Biên Hòa?',
    options: [
      'Gốm Biên Hòa men xanh đồng trổ bông',
      'Gốm Chu Đậu Hải Dương',
      'Gốm Phù Lãng',
      'Tranh Đông Hồ',
    ],
    correctIndex: 0,
    explanation:
      'Gốm Biên Hòa nổi tiếng khắp thế giới với kỹ thuật chạm khắc tinh xảo và lớp men xanh đồng trổ bông độc đáo.',
  },
  {
    id: 'dntu_bh_04',
    topic: 'culture',
    topicLabel: 'Văn Hóa Biên Hòa',
    question:
      'Khu phố nhộn nhịp nơi đặt Cyber Game HNT và CLB Bida H2S trong thị trấn mang tên phường nào quen thuộc của Biên Hòa?',
    options: ['Bến Nghé', 'Hàng Đào', 'Ninh Kiều', 'Trảng Dài'],
    correctIndex: 3,
    explanation:
      'Phường Trảng Dài là khu sinh viên và cư dân trẻ vô cùng sầm uất gần trường Đại học Công nghệ Đồng Nai (DNTU).',
  },
  {
    id: 'dntu_bh_05',
    topic: 'culture',
    topicLabel: 'Văn Hóa Biên Hòa',
    question:
      'Để món Cơm Gà Xối Mỡ 68 đạt độ da giòn rụm vàng óng mà thịt bên trong vẫn mềm mọng, bí quyết nằm ở khâu nào?',
    options: [
      'Luộc gà ngập nước sôi liên tục 3 tiếng',
      'Xối đều dầu nóng ~180°C từng đợt lên lớp da gà đã hong ráo',
      'Ngâm gà trong nước đá sau khi chiên',
      'Nướng gà bằng lò vi sóng công suất tối đa',
    ],
    correctIndex: 1,
    explanation:
      'Kỹ thuật múc dầu sôi ~180°C xối đều tay giúp lớp da phồng giòn rụm mà không làm khô phần thịt đùi bên trong!',
  },
  {
    id: 'dntu_bh_06',
    topic: 'culture',
    topicLabel: 'Văn Hóa Biên Hòa',
    question:
      'Trường Đại học Công nghệ Đồng Nai viết tắt tiếng Anh quen thuộc trên bảng hiệu cổng chính là gì?',
    options: ['HCMUT', 'NEU', 'DNTU', 'DUT'],
    correctIndex: 2,
    explanation:
      'DNTU là tên viết tắt chính thức của Dong Nai Technology University — Đại học Công nghệ Đồng Nai.',
  },

  // --- Luật Giao Thông & Kỹ Thuật Xe Gara Bạc Hà (6 câu) ---
  {
    id: 'dntu_gt_01',
    topic: 'traffic',
    topicLabel: 'An Toàn Giao Thông',
    question:
      'Khi điều khiển xe máy hoặc ô tô gặp tín hiệu đèn giao thông chuyển sang màu VÀNG trước vạch dừng, bạn nên làm gì?',
    options: [
      'Giảm tốc độ và dừng lại an toàn trước vạch sơn dừng',
      'Vặn hết ga phóng thật nhanh vượt qua ngã tư',
      'Bấm còi inh ỏi thúc xe phía trước chạy lẹ',
      'Lái leo lên vỉa hè để rẽ tắt',
    ],
    correctIndex: 0,
    explanation:
      'Chấp hành giảm tốc dừng trước vạch khi đèn vàng vừa an toàn cho hàng xóm vừa tránh bị phạt vượt đèn đỏ!',
  },
  {
    id: 'dntu_gt_02',
    topic: 'traffic',
    topicLabel: 'An Toàn Giao Thông',
    question:
      'Trong khu phố Cozy Biên Hòa, phím tắt nhanh nào giúp bạn lên xe hoặc xuống xe đã trang bị từ Gara Bạc Hà?',
    options: ['Phím Esc', 'Phím Tab', 'Phím Delete', 'Phím V'],
    correctIndex: 3,
    explanation:
      'Nhấn phím V khi đứng ngoài trời để gọi nhanh chiếc xe yêu thích giúp di chuyển và giao hàng siêu tốc!',
  },
  {
    id: 'dntu_gt_03',
    topic: 'traffic',
    topicLabel: 'An Toàn Giao Thông',
    question: 'Ưu điểm nổi bật của dòng xe máy điện và ô tô điện đối với môi trường đô thị Biên Hòa là gì?',
    options: [
      'Tạo ra nhiều khói trắng đẹp mắt khi tăng tốc',
      'Không phát thải khí độc tại chỗ và vận hành êm ái giảm ô nhiễm tiếng ồn',
      'Không bao giờ cần kiểm tra phanh hay lốp xe',
      'Có thể tự bơi qua sông Đồng Nai thay thuyền',
    ],
    correctIndex: 1,
    explanation:
      'Phương tiện điện không xả khói bụi trực tiếp và chạy cực êm, giữ bầu không khí khu phố trong lành.',
  },
  {
    id: 'dntu_gt_04',
    topic: 'traffic',
    topicLabel: 'An Toàn Giao Thông',
    question: 'Tại sao người đi mô tô, xe gắn máy bắt buộc phải đội mũ bảo hiểm cài quai đúng quy cách?',
    options: [
      'Để xe chạy nhanh hơn 50 km/h nhờ khí động học',
      'Để không cần bật đèn xi-nhan khi chuyển hướng',
      'Bảo vệ vùng đầu giảm chấn thương nghiêm trọng nếu xảy ra va chạm',
      'Chỉ để che nắng chứ không có tác dụng bảo hộ',
    ],
    correctIndex: 2,
    explanation:
      'Mũ bảo hiểm đạt chuẩn cài quai chắc chắn là lá chắn quan trọng nhất bảo vệ an toàn cho người cầm lái.',
  },
  {
    id: 'dntu_gt_05',
    topic: 'traffic',
    topicLabel: 'An Toàn Giao Thông',
    question: 'Áp suất lốp xe ô tô hoặc xe máy quá non hơi sẽ dẫn đến hậu quả kỹ thuật nào sau đây?',
    options: [
      'Tăng ma sát lăn gây hao năng lượng, nóng lốp và giảm độ bám ổn định khi vào cua',
      'Giúp lốp bền gấp mười lần bình thường',
      'Tự động sạc đầy bình ắc quy ngay lập tức',
      'Làm động cơ mát lạnh như máy điều hòa',
    ],
    correctIndex: 0,
    explanation:
      'Bơm lốp đúng áp suất khuyến nghị của nhà sản xuất giúp xe lướt êm, tiết kiệm điện/xăng và an toàn khi phanh.',
  },
  {
    id: 'dntu_gt_06',
    topic: 'traffic',
    topicLabel: 'An Toàn Giao Thông',
    question:
      'Khi chạy xe ngang qua khu vực cổng trường học hoặc quảng trường đông người đi bộ, nguyên tắc vàng là gì?',
    options: [
      'Tăng tốc lạng lách để qua đám đông thật nhanh',
      'Tắt đèn pha vào ban đêm để tiết kiệm điện',
      'Vừa lái xe vừa nhắn tin trò chuyện',
      'Chủ động giảm tốc độ, quan sát kỹ và nhường đường cho người đi bộ',
    ],
    correctIndex: 3,
    explanation:
      'Nhường đường cho người đi bộ tại quảng trường và cổng trường là nét đẹp văn hóa giao thông văn minh.',
  },

  // --- Sinh Thái Sông Đồng Nai & Nông Nghiệp Bền Vững (6 câu) ---
  {
    id: 'dntu_eco_01',
    topic: 'ecology',
    topicLabel: 'Sinh Thái Sông Phố',
    question:
      'Loại tàu thuyền nào tại Tiệm Ngư Cụ Bác Ba đủ sức vượt dòng chảy xiết để tiến vào Rãnh Biển Sâu hạ lưu?',
    options: [
      'Phao bơi vịt vàng bơm hơi',
      'Tàu Viễn Dương Hoàng Kim',
      'Thuyền giấy gấp tay',
      'Ván trượt patin',
    ],
    correctIndex: 1,
    explanation:
      'Tàu Viễn Dương Hoàng Kim (bậc 4) được bọc đồng kiên cố, chuyên trị sóng lớn ở vùng nước sâu hạ lưu.',
  },
  {
    id: 'dntu_eco_02',
    topic: 'ecology',
    topicLabel: 'Sinh Thái Sông Phố',
    question:
      'Trong canh tác tại Trang Trại Bác Sáu, việc sử dụng Phân Bón Sinh Học Hữu Cơ mang lại lợi ích gì cho cây trồng?',
    options: [
      'Làm cây hóa đá vĩnh viễn không cần thu hoạch',
      'Biến lúa nước thành cây xương rồng sa mạc',
      'Bổ sung dinh dưỡng sạch giúp cây rút ngắn một nửa thời gian sinh trưởng mà vẫn tơi xốp đất',
      'Làm cạn sạch nước ao cá ngay lập tức',
    ],
    correctIndex: 2,
    explanation:
      'Phân bón hữu cơ vi sinh vừa nuôi dưỡng hệ vi sinh vật đất vừa thúc cây trồng chín nhanh gấp đôi!',
  },
  {
    id: 'dntu_eco_03',
    topic: 'ecology',
    topicLabel: 'Sinh Thái Sông Phố',
    question:
      'Hành động nào của cần thủ giúp bảo vệ hệ sinh thái sông Đồng Nai luôn xanh sạch và giàu tôm cá?',
    options: [
      'Thu gom rác nhựa, dây cước rối mang về thùng rác thay vì vứt xuống sông',
      'Dùng xung điện đánh bắt tận diệt cả cá con',
      'Đổ dầu mỡ thừa trực tiếp xuống bến tàu',
      'Thả các loài sinh vật ngoại lai xâm hại xuống hồ',
    ],
    correctIndex: 0,
    explanation:
      'Giữ sạch bến nước và không xả cước nhựa giúp bảo vệ chim nước cùng nguồn lợi thủy sản lâu dài.',
  },
  {
    id: 'dntu_eco_04',
    topic: 'ecology',
    topicLabel: 'Sinh Thái Sông Phố',
    question:
      'Khi câu gặp các loài cá quý hiếm bậc Sử Thi trở lên trên sông, kỹ thuật giữ - nhả phím Space có ý nghĩa gì?',
    options: [
      'Giữ chặt phím Space 100% không buông trong mọi hoàn cảnh',
      'Không chạm vào bàn phím cho cá tự nhảy lên thuyền',
      'Bấm nút tắt nguồn màn hình',
      'Thu dây khi cá mệt (xanh) và nhả dây giảm áp lực khi cá vùng giãy mạnh (đỏ) để tránh đứt cước',
    ],
    correctIndex: 3,
    explanation:
      'Nương theo nhịp cá giãy để xả dây đúng lúc rồi thu cần khi cá êm là bí quyết của mọi đại cần thủ!',
  },
  {
    id: 'dntu_eco_05',
    topic: 'ecology',
    topicLabel: 'Sinh Thái Sông Phố',
    question:
      'Vì sao khi sang thăm trang trại của hàng xóm, việc tưới nước giúp ô đất khô hạn của bạn bè lại rất đáng quý?',
    options: [
      'Để lấy trộm toàn bộ nông sản trong kho Silo của chủ nhà',
      'Giúp cây trồng tươi tốt và gắn kết tình làng nghĩa xóm kèm điểm Danh Tiếng thân thiện',
      'Để chặt hết cây ăn quả quanh hàng rào',
      'Làm cây ngừng lớn suốt một tuần',
    ],
    correctIndex: 1,
    explanation:
      'Tương trợ tưới cây cho hàng xóm giúp khu nông trại luôn rộn ràng tình cảm và nhận điểm Danh Tiếng xứng đáng.',
  },
  {
    id: 'dntu_eco_06',
    topic: 'ecology',
    topicLabel: 'Sinh Thái Sông Phố',
    question:
      'Nguồn nước ngọt của sông Đồng Nai đóng vai trò quan trọng như thế nào đối với vùng Đông Nam Bộ?',
    options: [
      'Chỉ dùng để làm gương soi mây trời buổi trưa',
      'Là dòng sông đóng băng quanh năm suốt bốn mùa',
      'Cung cấp nước sinh hoạt, tưới tiêu nông nghiệp, giao thông thủy và điều hòa khí hậu toàn vùng',
      'Không có bất kỳ loài cá nước ngọt nào sinh sống được',
    ],
    correctIndex: 2,
    explanation:
      'Sông Đồng Nai là mạch nguồn sự sống trù phú nuôi dưỡng nông nghiệp, đô thị và hệ sinh thái miền Đông.',
  },

  // --- Công Nghệ Phần Mềm & Kỹ Thuật Sáng Tạo DNTU (6 câu) ---
  {
    id: 'dntu_eng_01',
    topic: 'engineering',
    topicLabel: 'Công Nghệ & Kỹ Thuật',
    question:
      'Trong thiết kế game trực tuyến nhiều người chơi (MMO), nguyên tắc "Server-Authoritative" nghĩa là gì?',
    options: [
      'Máy chủ giữ quyền xác thực cuối cùng về tiền tệ, vật phẩm và vị trí để chống gian lận công bằng',
      'Trình duyệt người chơi tự cộng bao nhiêu triệu Xu tùy thích không cần hỏi máy chủ',
      'Mọi mật khẩu quản trị đều lưu công khai trong mã HTML',
      'Tắt hoàn toàn cơ sở dữ liệu cho nhẹ máy',
    ],
    correctIndex: 0,
    explanation:
      'Kiến trúc Server-Authoritative đảm bảo mọi phần thưởng và giao dịch đều minh bạch, công bằng cho cả cộng đồng!',
  },
  {
    id: 'dntu_eng_02',
    topic: 'engineering',
    topicLabel: 'Công Nghệ & Kỹ Thuật',
    question:
      'Khóa `Idempotency-Key` đính kèm khi bấm nút Nhận thưởng hoặc Mua sắm giúp giải quyết bài toán kỹ thuật nào?',
    options: [
      'Làm phông chữ trên màn hình đổi sang bảy sắc cầu vồng',
      'Tăng dung lượng pin laptop lên gấp ba lần',
      'Tự động dịch tiếng Việt sang tiếng Sao Hỏa',
      'Đảm bảo nếu mạng chập chờn gửi lặp yêu cầu thì giao dịch chỉ thực thi đúng một lần duy nhất',
    ],
    correctIndex: 3,
    explanation:
      'Tính bất biến (Idempotency) chống trừ tiền đúp hoặc nhận thưởng trùng lặp khi mạng Wi-Fi bị giật lag!',
  },
  {
    id: 'dntu_eng_03',
    topic: 'engineering',
    topicLabel: 'Công Nghệ & Kỹ Thuật',
    question:
      'Trong cơ sở dữ liệu quan hệ PostgreSQL, khối giao dịch `BEGIN ... COMMIT / ROLLBACK` đảm bảo tính chất nào?',
    options: [
      'Xóa ngẫu nhiên một nửa bảng dữ liệu mỗi ngày cho gọn',
      'Tính nguyên tử (Atomicity): hoặc mọi bước cập nhật cùng thành công, hoặc hoàn tác sạch sẽ khi có lỗi',
      'Cho phép ghi chữ cái vào cột số nguyên mà không cần kiểm tra',
      'Tự động tắt máy chủ mỗi khi có hai người cùng đăng nhập',
    ],
    correctIndex: 1,
    explanation:
      'Giao dịch ACID giúp sổ cái tiền tệ và kho đồ không bao giờ rơi vào trạng thái lệch dữ liệu dở dang.',
  },
  {
    id: 'dntu_eng_04',
    topic: 'engineering',
    topicLabel: 'Công Nghệ & Kỹ Thuật',
    question:
      'Khi xây dựng giao diện web thân thiện và dễ tiếp cận (Accessibility), thói quen nào sau đây là chuẩn mực tốt?',
    options: [
      'Ẩn toàn bộ con trỏ chuột và vô hiệu hóa bàn phím của người dùng',
      'Dùng chữ màu xám nhạt trên nền trắng tinh không thể đọc nổi',
      'Hỗ trợ đầy đủ phím tắt bàn phím (như Esc đóng hộp thoại, Space/1-4 thao tác) và nhãn rõ ràng',
      'Bắt buộc người dùng phải bấm chuột chính xác vào ô rộng 1 pixel',
    ],
    correctIndex: 2,
    explanation:
      'Thiết kế hỗ trợ bàn phím và độ tương phản tốt giúp mọi người chơi đều thao tác thoải mái, mượt mà.',
  },
  {
    id: 'dntu_eng_05',
    topic: 'engineering',
    topicLabel: 'Công Nghệ & Kỹ Thuật',
    question:
      'Trong quy trình làm việc nhóm với Git, thao tác tạo Pull Request và chạy kiểm thử tự động (CI) trước khi gộp code giúp ích gì?',
    options: [
      'Phát hiện sớm lỗi biên dịch, lỗi logic và giúp đồng đội rà soát chất lượng trước khi đưa lên máy chủ thật',
      'Làm chậm tiến độ dự án mà không mang lại tác dụng gì',
      'Xóa sạch lịch sử đóng góp của các thành viên trong nhóm',
      'Thay thế hoàn toàn nhu cầu viết mã nguồn',
    ],
    correctIndex: 0,
    explanation:
      'Kiểm thử tự động (format, lint, typecheck, unit test) là lưới an toàn giữ hệ thống luôn vận hành ổn định.',
  },
  {
    id: 'dntu_eng_06',
    topic: 'engineering',
    topicLabel: 'Công Nghệ & Kỹ Thuật',
    question:
      'Cảm biến nhiệt độ nước làm mát trên động cơ thực hành tại Xưởng Ô Tô Khu F DNTU có nhiệm vụ chính là gì?',
    options: [
      'Đun nước sôi pha mì tôm cho tài xế trên đường cao tốc',
      'Đổi màu sơn ngoại thất của chiếc xe theo thời tiết',
      'Phát nhạc giao hưởng qua ống xả động cơ',
      'Đo nhiệt độ động cơ gửi về bộ điều khiển ECU để điều chỉnh quạt giải nhiệt và lượng phun nhiên liệu tối ưu',
    ],
    correctIndex: 3,
    explanation:
      'ECU dựa vào tín hiệu cảm biến nhiệt độ nước làm mát (ECT) để bảo vệ động cơ khỏi quá nhiệt và vận hành hiệu quả.',
  },
] as const;
