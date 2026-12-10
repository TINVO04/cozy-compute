/**
 * Shared authoritative data, real-building floorplan geometry, tuning knobs,
 * scare catalog, deterministic puzzle generator, A* pathfinding, and line-of-sight
 * utilities for VietProDev "Ca Đêm" (3D First-Person Psychological Horror Mode).
 *
 * COORDINATE SYSTEM (exact 1:1 match with `apps/web/public/tour/manifest.json`):
 * - Right-handed Y-up, 1 unit = 1 meter.
 * - X: 0.0 (west wall) .. 5.0 (east wall)
 * - Z: 0.0 (back/north wall) .. 14.8 (F1 front) / 15.6 (F2, F3, Rooftop front)
 * - Floor elevations: Floor 1 = 0.0, Floor 2 = 3.4, Floor 3 = 6.8, Floor 4 (Rooftop) = 10.2
 */

import { COMPANY_INCIDENTS } from './daily.js';
import type { ItemDefinitionSeed } from './items.js';

export type HorrorFloor = 1 | 2 | 3 | 4;

export type HorrorFloorSlug = 'tang1' | 'tang2' | 'tang3' | 'san-thuong';

export const HORROR_FLOOR_SLUGS: Record<HorrorFloor, HorrorFloorSlug> = {
  1: 'tang1',
  2: 'tang2',
  3: 'tang3',
  4: 'san-thuong',
};

export const HORROR_FLOOR_ELEVATION: Record<HorrorFloor, number> = {
  1: 0.0,
  2: 3.4,
  3: 6.8,
  4: 10.2,
};

export const HORROR_FLOOR_NAMES: Record<HorrorFloor, string> = {
  1: 'Tầng 1 — Sảnh & Pantry',
  2: 'Tầng 2 — Hành lang & Phòng học',
  3: 'Tầng 3 — Phòng Server & Giám đốc',
  4: 'Sân Thượng — Lối thoát hiểm',
};

export type HorrorPhase =
  | 'BRIEFING'
  | 'FLOOR1_QUIET'
  | 'FLOOR1_HUNT'
  | 'STAIRWELL'
  | 'FLOOR2_HUNT'
  | 'FLOOR3_HUNT'
  | 'ROOF_CHASE'
  | 'SEAL_DESCENT'
  | 'CAUGHT'
  | 'ESCAPED'
  | 'ABANDONED';

export type HorrorEndingKind = 'neighbor_rescue' | 'demon_sealed' | 'spirit_freed';

export type HorrorSealChoice = 'seal' | 'release';

export type HorrorPlayerState =
  | 'WALKING'
  | 'SPRINTING'
  | 'CROUCHING'
  | 'HIDING'
  | 'READING'
  | 'KEYPAD'
  | 'CAUGHT'
  | 'DOWNED'
  | 'CAPTURED'
  | 'ESCAPED'
  | 'RESPAWNING';

export type HorrorQuickChatKind = 'monster' | 'clue' | 'help' | 'regroup';

export interface HorrorQuickChatDef {
  kind: HorrorQuickChatKind;
  key: '1' | '2' | '3' | '4';
  icon: string;
  labelVi: string;
  colorHex: string;
  noiseRadius: number;
}

export const HORROR_QUICK_CHATS: readonly HorrorQuickChatDef[] = [
  {
    kind: 'monster',
    key: '1',
    icon: '⚠️',
    labelVi: 'Quái đang ở chỗ tôi!',
    colorHex: '#ef4444',
    noiseRadius: 6,
  },
  {
    kind: 'clue',
    key: '2',
    icon: '🔎',
    labelVi: 'Tìm thấy manh mối / chìa khóa!',
    colorHex: '#38bdf8',
    noiseRadius: 4,
  },
  {
    kind: 'help',
    key: '3',
    icon: '🆘',
    labelVi: 'Cứu tôi với / Cần hỗ trợ!',
    colorHex: '#f59e0b',
    noiseRadius: 9,
  },
  {
    kind: 'regroup',
    key: '4',
    icon: '📍',
    labelVi: 'Tập trung gần cầu thang!',
    colorHex: '#34d399',
    noiseRadius: 4,
  },
] as const;

export const HORROR_SQUAD_COLORS = ['#38bdf8', '#fbbf24', '#a78bfa', '#34d399'] as const;

export type HorrorMonsterState =
  | 'DORMANT'
  | 'PEEKING'
  | 'FLEEING'
  | 'PATROL'
  | 'WORK'
  | 'INVESTIGATE'
  | 'POUNDING'
  | 'CHASE'
  | 'SEARCH'
  | 'CATCH'
  | 'RESET';

export type HorrorVisualPreset = 'ps1' | 'realistic';

export type HorrorClueKind = 'clock' | 'calendar' | 'phoneExt' | 'serverLog';

export const HORROR_CLUE_LABELS: Record<HorrorClueKind, string> = {
  clock: 'Giờ',
  calendar: 'Ngày',
  phoneExt: 'Máy lẻ',
  serverLog: 'Rack',
};

// ---------------------------------------------------------------------------
// 1. Tuning Configuration (Section 15 — zero hardcoded gameplay numbers)
// ---------------------------------------------------------------------------

export const HORROR_CONFIG = {
  player: {
    walkSpeed: 2.2,
    sprintSpeed: 4.2,
    crouchSpeed: 1.1,
    staminaMaxMs: 6_000,
    staminaRegenMs: 10_000,
    staminaRegenIdleMult: 1.5,
    staminaRecoverThreshold: 0.3,
    radius: 0.25,
    eyeHeightStanding: 1.6,
    eyeHeightCrouching: 0.96,
    interactRange: 2.35,
  },
  flashlight: {
    batteryMs: 180_000,
    lowThreshold: 0.15,
    pickupsPerFloor: 3,
    batteryRestoreRatio: 0.65,
  },
  noise: {
    sprintRadius: 12,
    walkRadius: 6,
    crouchRadius: 1.5,
    doorRadius: 8,
    keypadWrongRadius: 20,
    pantRadius: 9,
    breakerRadius: 14,
  },
  monster: {
    patrolSpeed: 1.6,
    chaseSpeedFloor1: 3.9,
    chaseSpeedFloor2: 4.3,
    chaseSpeedRoof: 3.95,
    visionRange: 10,
    visionRangeFlashlight: 16,
    visionRangeCrouchDark: 4,
    visionAngleDeg: 70,
    catchRadius: 0.9,
    searchMs: 12_000,
    hideCheckChance: 0.25,
    doorDelayMs: 1_200,
    workDurationMs: 4_500,
    stuckResetMs: 6_000,
    broadcastRadius: 24,
  },
  statue: {
    stepDistance: 1.5,
    minStepIntervalMs: 1_500,
    catchRadius: 0.85,
    lookFovHalfDeg: 48,
    maxActiveDistance: 15,
  },
  compass: {
    firstWarningMs: 16_000, // Give players calm exploration time on Floor 2 before first alarm
    calmMinMs: 28_000,
    calmMaxMs: 42_000,
    warningMs: 5_000, // Exact 5 seconds to flee to another room & bolt the door!
    huntMs: 4_500,
    poundDurationMs: 6_000, // 6 seconds of terrifying door pounding ("rầm rầm")!
    poundIntervalMs: 1_150,
  },
  floor3: {
    cursedServersTotal: 3,
    firstSurgeMs: 26_000,
    redSurgeIntervalMinMs: 40_000,
    redSurgeIntervalMaxMs: 56_000,
    redSurgeWarningMs: 3_000,
    redSurgeDurationMs: 8_000,
    boltHoldMs: 7_000, // Bolted doors hold back the Red-Eyed Demon on Floor 3 for 7s!
  },
  sealDescent: {
    enragedSpeedMult: 1.18,
    enragedVisionRange: 14,
    enragedVisionAngleDeg: 95,
    enragedBoltHoldMs: 4_200, // Enraged Demon smashes bolted doors faster during descent!
    uncleCallDurationMs: 18_000,
  },
  /** Slow-burn psychological haunt pacing so ghost sightings stay rare, tense, and unforgettable. */
  haunts: {
    firstCheckMinMs: 26_000,
    firstCheckMaxMs: 36_000,
    intervalMinMs: 42_000,
    intervalMaxMs: 65_000,
    spawnChance: 0.45,
    maxUnseenFloor1: 0,
    maxUnseenFloor2: 1,
    globalQuietGapMs: 22_000,
    f1PeekInitialGraceMs: 18_000,
    f1PeekCooldownMinMs: 45_000,
    f1PeekCooldownMaxMs: 68_000,
    f1PeekMaxPerRun: 2,
    /** Floor 1 strict distant-observation & flee-on-sight geometry (NEVER approaches or creeps closer!). */
    f1PeekMinDist: 4.8,
    f1PeekMaxDist: 13.5,
    f1PeekRetreatDist: 4.2,
    f1PeekSpotFovDeg: 46,
    f1PeekMaxWatchMs: 14_000,
    f1PeekFleeSpeed: 6.0,
  },
  /** Deterministic one-shot gaze-dwell triggers for framed portraits & live mirrors (zero RNG, revert cleanly afterwards). */
  gazeScares: {
    portraitDwellSec: 2.0,
    portraitEffectDurationMs: 2_600,
    mirrorDwellSec: 2.2,
    mirrorEffectDurationMs: 3_600,
    dwellDecayPerSec: 1.5,
  },
  /** Floor 2 Doppelgänger Observation Trial & Plot Twist timings & positions. */
  doppelganger: {
    employeeName: 'Hoàng Tuấn',
    employeeRole: 'Frontend Dev',
    /** Strictly requires entering Phòng học Tầng 2 (`Z >= 9.35`) before triggering the arrival cutscene (ZERO stair-landing trigger, ZERO pre-SMS!). */
    classroomTriggerMinZ: 9.35,
    classroomEntryHoldMs: 1_600,
    smsDelayFallbackMs: 4_200,
    smsHoldMs: 0,
    cutsceneDurationMs: 4_800,
    twistDurationMs: 5_200,
    twistMorphAtMs: 1_050,
    behaviorCycleSec: 11.5,
    smsText: '',
    /** Anh Hoàng Tuấn #1 (Bàn Trái / Ghế Trong `cl2-row1-ch1`, X=3.75, Z=11.38) already seated typing when you enter Phòng học Tầng 2! */
    initialSinglePos: { x: 3.75, z: 11.38, yaw: 0 },
    laptopPos: { x: 3.75, yOffset: 0.752, z: 10.86 },
    laptopAPos: { x: 3.75, yOffset: 0.752, z: 10.86 },
    laptopBPos: { x: 2.4, yOffset: 0.752, z: 10.86 },
    twinAStandupWaypoints: [{ x: 3.75, z: 11.38 }],
    /** BOTH Anh Hoàng Tuấn remain SEATED typing at their Row 1 computers during `INVESTIGATING`! */
    twinAPos: { x: 3.75, z: 11.38, yaw: 0, standX: 3.12, standZ: 10.18 },
    twinBPos: { x: 2.4, z: 11.38, yaw: 0, standX: 2.4, standZ: 10.18 },
    /** Anh Hoàng Tuấn #2 walks smoothly in through the classroom doorway down the clear west aisle & sits into Chair `cl2-row1-ch0` (`X=2.40, Z=11.38`)! */
    cutsceneWaypoints: [
      { x: 0.68, z: 8.2 },
      { x: 0.68, z: 9.35 },
      { x: 1.18, z: 10.22 },
      { x: 1.32, z: 11.38 },
      { x: 2.4, z: 11.38 },
    ],
    convincingLines: [
      'Ủa ông trực ca đêm hôm nay hả? Tôi ở lại fix nốt nhánh frontend bị crash từ chiều... tự dưng có thêm một người giống hệt tôi ngồi ngay bàn bên cạnh, rợn cả người.',
      'Tôi không dám đứng dậy nữa. Ông chịu khó bật đèn pin soi kỹ hai tụi tôi thử xem, hoặc đứng gần lắng nghe — nãy giờ bên kia thỉnh thoảng có tiếng động rất lạ.',
      'Chìa khóa cầu thang Tầng 3 tôi đang giữ trong túi áo nè. Chỉ cần ông xác định đúng kẻ giả mạo ngồi bên kia, tôi đưa chìa khóa cho ông lên phòng server ngay.',
    ],
    uncannyLines: [
      'Ông trực ca đêm à? Tôi cũng đang làm nốt phần giao diện bị lỗi... Đừng chiếu đèn pin vào mặt tôi lâu quá, chói mắt lắm.',
      'Người ngồi bên cạnh mới là giả đó, đừng để nó đánh lừa. Tôi chỉ hơi lạnh sống lưng nên ngồi gõ tiếp cho xong việc thôi.',
      'Tôi giữ chìa khóa lên Tầng 3 đây... Ông đứng yên đó nhìn kỹ đi, đừng nghe mấy tiếng lạch cạch linh tinh, chắc chỉ là máy lạnh tầng này kêu thôi.',
    ],
    /** Ghost NEVER speaks in text subtitles — pure chilling laughter audio only (`ghost_laugh.ogg`)! */
    twistLine: '',
  },
  director: {
    jumpscareMinGapMs: 95_000,
    maxJumpscaresPerFloor: 2,
    maxCalmMs: 105_000,
    tensionDecayPerSec: 3.2,
    maxTension: 100,
    serverScareMinGapMs: 65_000,
    serverScareChancePerSec: 0.045,
    serverScareMaxTension: 36,
    majorScareMinGapMs: 25_000,
    blackoutDurationMs: 6_500,
    roofDoorDelayMs: 2_200,
    roofDoorBoltedHoldMs: 5_200,
  },
  keypad: {
    maxWrong: 3,
    lockoutMs: 30_000,
  },
  respawn: {
    safeMs: 5_000,
    minBattery: 0.3,
    caughtDelayMs: 2_600,
  },
  run: {
    minClearMs: 240_000,
    maxDurationMs: 3_600_000,
    reconnectGraceSec: 45,
  },
  pause: {
    maxTotalMs: 300_000,
  },
  coop: {
    maxPlayers: 4,
    downedBleedoutMs: 35_000,
    downedCrawlSpeed: 0.72,
    reviveDurationMs: 2_800,
    reviveRange: 2.15,
    reviveSafeMs: 4_000,
    reviveMinBattery: 0.3,
    monsterSpeedScalePerExtraPlayer: 0.045,
    coopEscapeBonusCoin: 100,
    quickChatCooldownMs: 2_200,
    pingDurationMs: 6_500,
    lobbyCodeLength: 6,
  },
  rewards: {
    activitySlug: 'vietprodev_horror',
    firstDailyCoin: 600,
    firstDailyFame: 40,
    speedBonusMaxCoin: 200,
    speedFastMs: 480_000, // 8 min -> full speed bonus
    speedSlowMs: 1_500_000, // 25 min -> 0 speed bonus
    noCatchBonusCoin: 100,
    overCapMultiplier: 0.25,
    firstClearTitle: 'Sống Sót Ca Đêm',
    firstClearItemId: 'top_night_shift_lanyard',
    sealEndingBonusCoin: 250,
    sealEndingTitle: 'Thầy Trừ Tà Ca Đêm',
    spiritFreedTitle: 'Người Giải Oan Ca Đêm',
  },
} as const;

export const HORROR_ACTIVITY_DEFAULT_CONFIG = {
  baseCoin: HORROR_CONFIG.rewards.firstDailyCoin,
  baseFame: HORROR_CONFIG.rewards.firstDailyFame,
  speedBonusMaxCoin: HORROR_CONFIG.rewards.speedBonusMaxCoin,
  noCatchBonusCoin: HORROR_CONFIG.rewards.noCatchBonusCoin,
  dailyFullCap: 1,
  overCapMultiplier: HORROR_CONFIG.rewards.overCapMultiplier,
  minClearMs: HORROR_CONFIG.run.minClearMs,
  maxDurationMs: HORROR_CONFIG.run.maxDurationMs,
};

export const HORROR_REWARD_ITEM_SEEDS: ItemDefinitionSeed[] = [
  {
    id: 'top_night_shift_lanyard',
    type: 'clothing',
    slot: 'top',
    sprite: 'tee:#1e3a5f',
    name: 'Áo Ca Đêm & Thẻ VietProDev',
    rarity: 'epic',
    coinPrice: 0,
    description:
      'Chiếc áo sơ mi trực đêm kèm thẻ nhân viên VietProDev phát sáng lạnh — phần thưởng độc quyền cho người lần đầu sống sót thoát khỏi "Ca Đêm".',
  },
];

// ---------------------------------------------------------------------------
// 2. Lore & Story Characters (Migrated from SLEEPING_EMPLOYEES + COMPANY_INCIDENTS)
// ---------------------------------------------------------------------------

export interface HorrorEmployeeLore {
  id: 'hai' | 'tuan' | 'nguyetque' | 'lanh';
  name: string;
  role: string;
  badgeCode: string;
  lastSeenNote: string;
}

export const HORROR_EMPLOYEES: readonly HorrorEmployeeLore[] = [
  {
    id: 'hai',
    name: 'Mr. Hải',
    role: 'Tech Lead / Mentor',
    badgeCode: 'VPD-001',
    lastSeenNote:
      'Thẻ nhân viên của Mr. Hải còn vương mùi cà phê nguội. Mặt sau ghi vội bằng bút dạ: "Đừng tin đôi mắt đỏ ló ra ở góc hành lang Tầng 1. Lên Tầng 2 nhớ nhìn chiếc la bàn đồng trên bàn — hễ kim rung chỉ phòng nào, chạy sang phòng khác chốt khóa cửa ngay!"',
  },
  {
    id: 'tuan',
    name: 'Hoàng Tuấn',
    role: 'Frontend Dev',
    badgeCode: 'VPD-014',
    lastSeenNote:
      'Thẻ của Hoàng Tuấn rơi gần cửa kính mờ Tầng 2. Phía sau kẹp mảnh giấy nhớ: "Bốn chữ số mật khẩu lên Tầng 3 nằm rải rác ngay trên Tầng 2 — nhưng Quỷ Mắt Đỏ chỉ cho tụi mình đúng 5 giây chạy trốn mỗi lần la bàn đổ chuông..."',
  },
  {
    id: 'nguyetque',
    name: 'Nguyệt Quế',
    role: 'Backend Dev',
    badgeCode: 'VPD-027',
    lastSeenNote:
      'Thẻ của Nguyệt Quế nằm sát tủ rack Tầng 3. "Quỷ Mắt Đỏ bám chặt 3 máy chủ bị ám trên Tầng 3. Ngắt từng cái một nó sẽ gầm rú lao tới — chốt cửa [Q] cầm chân nó, còn lúc đèn cả tầng chuyển Đỏ Máu thì TẮT ĐÈN PIN NGAY!"',
  },
  {
    id: 'lanh',
    name: 'Phượng Lành',
    role: 'Intern Tester / QC',
    badgeCode: 'VPD-042',
    lastSeenNote:
      'Thẻ của Phượng Lành để cạnh cầu thang lên sân thượng: "Ngắt đủ 3 máy chủ bị ám trên Tầng 3 là cửa sắt Sân Thượng tự mở. Ra ngoài trời rồi đừng ngoái lại — thang thoát hiểm xanh ở cuối sân!"',
  },
] as const;

export const HORROR_SERVER_INCIDENT_LOGS = COMPANY_INCIDENTS.map((inc) => ({
  id: inc.id,
  title: inc.title,
  reporter: inc.reporter,
  symptom: inc.symptom,
}));

// ---------------------------------------------------------------------------
// 2b. Mystery Letters & Demon Origin Story (Storyline + True Ending Epilogue)
// ---------------------------------------------------------------------------

export interface HorrorStoryLetterDef {
  id: string;
  floor: HorrorFloor;
  title: string;
  author: string;
  byDemon: boolean;
  body: string;
}

export const HORROR_STORY_LETTERS: readonly HorrorStoryLetterDef[] = [
  {
    id: 'letter_f1_shift_order',
    floor: 1,
    title: 'Lệnh Trực Ca Đêm: Sửa Server Phòng Cuối Tầng 3',
    author: 'Ban Giám Đốc VietProDev · 23:40',
    byDemon: false,
    body: 'Gửi kỹ sư trực ca đêm,\n\nHệ thống Server chính tại PHÒNG CUỐI TẦNG 3 (Phòng Giám đốc & Kế toán) vừa sập hoàn toàn. Bạn hãy lên thẳng Tầng 3 sửa lại Server trước 04:00 sáng.\n\nLưu ý nội bộ: Trong túi bạn chỉ có sẵn ĐÈN PIN — pin dự phòng và chìa khóa tầng trên để rải rác trong tòa nhà, nhớ tự tìm nhặt từng món.\n\n[Dòng chữ nhỏ bị gạch xóa ở cuối trang]: "Tuyệt đối không mở tường sau gương WC Tầng 2 hay hỏi lại chuyện năm 2019."',
  },
  {
    id: 'letter_f1_demon_scratch',
    floor: 1,
    title: 'Tờ Giấy Vấy Đỏ — Lời Nhắn Của Quỷ Mắt Đỏ',
    author: '??? (Cào bằng móng tay trên giấy)',
    byDemon: true,
    body: 'CHÚNG NÓ LẠI GỌI MỘT ĐỨA NỮA LÊN PHÒNG CUỐI TẦNG 3 SỬA SERVER À?\n\nĐÊM NÀO CHÚNG NÓ CŨNG ĐẨY NGƯỜI MỚI VÀO ĐÂY... RỒI KHÓA CHẶT CỬA CHÍNH.\n\nNHÌN VÀO GƯƠNG ĐI... TAO THẤY MÀY RỒI... TAO ĐANG ĐỢI MÀY Ở TẦNG 2.',
  },
  {
    id: 'letter_f2_wc_warning',
    floor: 2,
    title: 'Nhật Ký Thợ Cải Tạo 2019 — Bí Ẩn WC Tầng 2',
    author: 'Chú Tư (Thợ xây sửa văn phòng)',
    byDemon: false,
    body: 'Ngày 14/08/2019 — Khi đục lại tường phía sau gương NHÀ VỆ SINH TẦNG 2 để đi ống kỹ thuật cho phòng Server tầng trên, tụi tôi thấy một lá bùa giấy vàng cũ dán kín trong hốc gạch. Ông quản lý bảo đập bỏ cho nhanh tiến độ.\n\nĐêm đó gương WC tự nứt ngang, hai người thợ nghe tiếng đập cửa RẦM RẦM từ bên ngoài và thấy đôi mắt đỏ rực nhìn qua khe cửa. Đừng ở lại tầng này sau nửa đêm!',
  },
  {
    id: 'letter_f2_demon_taunt',
    floor: 2,
    title: 'Vết Chữ Cào Sâu Trên Bàn Học',
    author: 'Quỷ Mắt Đỏ',
    byDemon: true,
    body: 'CHẠY QUA PHÒNG KHÁC ĐI... CHỐT KHÓA CỬA ĐI...\n\nCÁI LA BÀN ĐỒNG ĐÓ CHỈ GIÚP MÀY TRỐN ĐƯỢC VÀI GIÂY THÔI.\n\nCỨ LÊN PHÒNG CUỐI TẦNG 3 MÀ XEM CÔNG TY CỦA MÀY ĐÃ GIẤU CÁI GÌ TRONG NHẬT KÝ MÁY CHỦ!',
  },
  {
    id: 'letter_f3_company_secret',
    floor: 3,
    title: 'Hồ Sơ Mật Bị Khóa — Sự Thật Sau Phòng Cuối Tầng 3',
    author: 'Cựu Quản Trị Hệ Thống VietProDev',
    byDemon: false,
    body: 'Nếu cậu đã lên tới Phòng cuối Tầng 3 để sửa Server, cậu xứng đáng biết sự thật:\n\nSự cố sập Server hàng đêm không phải lỗi phần mềm. Đường cáp nguồn chính chạy thẳng qua trục ống sau WC Tầng 2 — nơi ấn phong cổ bị phá năm 2019. Mỗi đêm điện quá tải đều đánh thức Quỷ Mắt Đỏ.\n\nMột thầy bùa từng để lại LÁ BÙA CỔ TRẤN QUỶ cuối cùng, nhưng công ty sợ lộ chuyện nên giấu kỹ trong KHO MỞ SAU TẦNG 3.',
  },
  {
    id: 'letter_f3_uncle_clue',
    floor: 3,
    title: 'Danh Thiếp Nhàu Nát — Hai Con Đường Trên Sân Thượng',
    author: 'Kỹ sư ca đêm trước để lại',
    byDemon: false,
    body: 'Ngắt đủ 3 Máy chủ bị ám ở Tầng 3 thì cửa Sân Thượng sẽ mở:\n\n1) Nếu chỉ muốn thoát mạng: chạy ra mép nam Sân Thượng NHẢY QUA NHÀ HÀNG XÓM cầu cứu!\n2) Nếu cậu tìm được LÁ BÙA TRẤN QUỶ ở Kho mở sau Tầng 3: hãy cầm lên Sân Thượng cho điện thoại bắt lại sóng — CHÚ BA (Thầy Bùa) sẽ gọi chỉ cậu cách quay ngược xuống WC Tầng 2 phong ấn nó vĩnh viễn!',
  },
] as const;

export interface HorrorStoryChapter {
  id: string;
  chapterLabel: string;
  title: string;
  body: string;
}

export const HORROR_DEMON_ORIGIN_STORY: readonly HorrorStoryChapter[] = [
  {
    id: 'ch1_living_girl',
    chapterLabel: 'Hồi I · Trước năm 2019',
    title: 'Cô Gái Áo Dài Trắng Bên Giếng Cổ',
    body: 'Trước khi trụ sở VietProDev được xây dựng, cô từng là một sinh viên hiền lành sống yên bình cạnh mảnh đất cũ ở Biên Hòa. Không hề có oán linh cổ xưa nào dưới giếng — tất cả chỉ là lời bịa đặt để che đậy một tội ác man rợ.',
  },
  {
    id: 'ch2_uncle_ba_ritual',
    chapterLabel: 'Hồi II · Đêm Mưa & Thầy Bùa Bác Ba',
    title: 'Kẻ Tạo Ra Oán Linh Từ Lúc Còn Là Người',
    body: 'Chính Bác Ba — gã thầy bùa áo nâu tự xưng giúp đời — đã dụ cô vào căn phòng gạch đang xây dở trong đêm mưa, thực hiện tà thuật rút sinh khí và yểm bùa phong ấn khi cô còn sống ngay phía sau bức tường sau này trở thành gương Nhà vệ sinh Tầng 2.',
  },
  {
    id: 'ch3_office_trap',
    chapterLabel: 'Hồi III · Sự Thật Đằng Sau Cuộc Gọi Sân Thượng',
    title: 'Bảy Năm Cô Độc Sau Tấm Gương Nứt',
    body: 'Năm 2019, thợ cải tạo vô tình làm nứt lớp bùa cũ khiến linh hồn cô thức tỉnh trong đau đớn. Biết tin công ty gặp hiện tượng lạ, Bác Ba lén giấu lá bùa mới ở Kho Tầng 3 rồi gọi điện đánh lừa người trực ca đêm xuống WC Tầng 2 phong ấn cô thêm lần nữa để bịt đầu mối vĩnh viễn.',
  },
  {
    id: 'ch4_part2_teaser',
    chapterLabel: 'Hồi IV · Hé Lộ Phần 2',
    title: 'Bác Ba Mới Là Kẻ Xấu Thật Sự — Hẹn Gặp Ở Phần 2',
    body: 'Trong căn phòng hương án ngập khói nhang với hàng loạt hũ thủy tinh giam giữ linh hồn đỏ rực, Bác Ba vẫn đang mỉm cười lạnh lẽo trước màn hình điện thoại. Câu chuyện Ca Đêm tại VietProDev khép lại — nhưng cuộc đối đầu thật sự với Thầy Bùa Bác Ba chỉ mới bắt đầu ở Phần 2!',
  },
] as const;

// ---------------------------------------------------------------------------
// 3. Scare Catalog (Section 10 — Data-driven)
// ---------------------------------------------------------------------------

export type ScareTier = 'ambient' | 'unease' | 'stalker' | 'jumpscare';

export type ScareTrigger =
  | { kind: 'zone'; zoneId: string }
  | { kind: 'lookAt'; targetId: string; maxDistance: number }
  | { kind: 'lookAway'; targetId: string }
  | { kind: 'timer'; minMs: number; maxMs: number }
  | { kind: 'progress'; step: string };

export interface ScareDef {
  id: string;
  tier: ScareTier;
  floors: readonly HorrorFloor[];
  trigger: ScareTrigger;
  cooldownMs: number;
  maxPerRun: number;
  tensionCost: number;
  authority: 'server' | 'client';
  reducedFlashingVariant?: string;
  labelVi: string;
}

export const HORROR_SCARES: readonly ScareDef[] = [
  // Ambient
  {
    id: 'fluorescent_flicker',
    tier: 'ambient',
    floors: [1, 2, 3],
    trigger: { kind: 'timer', minMs: 9_000, maxMs: 22_000 },
    cooldownMs: 8_000,
    maxPerRun: 99,
    tensionCost: 0,
    authority: 'client',
    reducedFlashingVariant: 'gentle_dim',
    labelVi: 'Đèn huỳnh quang chớp tắt',
  },
  {
    id: 'phantom_typing',
    tier: 'ambient',
    floors: [1, 2, 3],
    trigger: { kind: 'timer', minMs: 18_000, maxMs: 36_000 },
    cooldownMs: 20_000,
    maxPerRun: 12,
    tensionCost: 3,
    authority: 'client',
    labelVi: 'Tiếng gõ phím ở phòng trống',
  },
  {
    id: 'printer_auto_run',
    tier: 'ambient',
    floors: [1],
    trigger: { kind: 'zone', zoneId: 'zone_f1_pantry' },
    cooldownMs: 90_000,
    maxPerRun: 2,
    tensionCost: 8,
    authority: 'client',
    labelVi: 'Máy in tự chạy nhả giấy có tên người chơi',
  },
  {
    id: 'reception_phone_ring',
    tier: 'ambient',
    floors: [1],
    trigger: { kind: 'progress', step: 'breaker_on' },
    cooldownMs: 120_000,
    maxPerRun: 1,
    tensionCost: 10,
    authority: 'server',
    labelVi: 'Điện thoại lễ tân reo vang sau khi có điện',
  },
  {
    id: 'microwave_auto_start',
    tier: 'ambient',
    floors: [1],
    trigger: { kind: 'zone', zoneId: 'zone_f1_pantry' },
    cooldownMs: 110_000,
    maxPerRun: 1,
    tensionCost: 6,
    authority: 'client',
    labelVi: 'Lò vi sóng Pantry tự bật sáng rồi kêu ting',
  },
  // Unease
  {
    id: 'clock_reverse',
    tier: 'unease',
    floors: [1, 3],
    trigger: { kind: 'lookAt', targetId: 'decor_clock_f1', maxDistance: 6 },
    cooldownMs: 60_000,
    maxPerRun: 2,
    tensionCost: 8,
    authority: 'client',
    labelVi: 'Đồng hồ treo tường trang trí chạy ngược giờ',
  },
  {
    id: 'swivel_chair_turn',
    tier: 'unease',
    floors: [1, 3],
    trigger: { kind: 'lookAway', targetId: 'scare_chair_f3' },
    cooldownMs: 55_000,
    maxPerRun: 3,
    tensionCost: 10,
    authority: 'client',
    labelVi: 'Ghế xoay tự quay hướng về phía người chơi',
  },
  {
    id: 'portrait_face_shift',
    tier: 'unease',
    floors: [1, 2, 3],
    trigger: { kind: 'lookAt', targetId: 'portrait_f1_hall', maxDistance: 4.0 },
    cooldownMs: 0,
    maxPerRun: 4,
    tensionCost: 14,
    authority: 'client',
    labelVi: 'Khung ảnh treo tường biến dạng một lần khi nhìn lâu',
  },
  {
    id: 'monitors_player_name',
    tier: 'unease',
    floors: [1, 3],
    trigger: { kind: 'zone', zoneId: 'zone_f3_front_office' },
    cooldownMs: 120_000,
    maxPerRun: 1,
    tensionCost: 14,
    authority: 'client',
    reducedFlashingVariant: 'fade_monitors',
    labelVi: 'Loạt màn hình đồng loạt bật hiện tên người chơi',
  },
  {
    id: 'door_self_close',
    tier: 'unease',
    floors: [1, 2, 3],
    trigger: { kind: 'zone', zoneId: 'zone_f2_empty_room' },
    cooldownMs: 90_000,
    maxPerRun: 2,
    tensionCost: 15,
    authority: 'server',
    labelVi: 'Cửa phòng tự khép sầm sau lưng',
  },
  {
    id: 'floor_blackout',
    tier: 'unease',
    floors: [1, 2, 3],
    trigger: { kind: 'timer', minMs: 75_000, maxMs: 135_000 },
    cooldownMs: 140_000,
    maxPerRun: 2,
    tensionCost: 22,
    authority: 'server',
    reducedFlashingVariant: 'smooth_darkness',
    labelVi: 'Mất điện toàn tầng vài giây',
  },
  // Hallucinations / Illusions (tier 'unease')
  {
    id: 'hallway_stretch',
    tier: 'unease',
    floors: [2, 3],
    trigger: { kind: 'zone', zoneId: 'zone_f3_corridor' },
    cooldownMs: 180_000,
    maxPerRun: 1,
    tensionCost: 16,
    authority: 'client',
    reducedFlashingVariant: 'subtle_fog_pull',
    labelVi: 'Ảo giác hành lang hẹp kéo dài ra vô tận',
  },
  {
    id: 'coat_silhouette',
    tier: 'unease',
    floors: [2, 3],
    trigger: { kind: 'lookAt', targetId: 'coat_chair_f2', maxDistance: 7.5 },
    cooldownMs: 120_000,
    maxPerRun: 1,
    tensionCost: 10,
    authority: 'client',
    labelVi: 'Áo khoác vắt trên ghế trông như bóng người từ xa',
  },
  {
    id: 'mirror_lag_wc',
    tier: 'jumpscare',
    floors: [1, 2, 3],
    trigger: { kind: 'lookAt', targetId: 'mirror_f1_sied', maxDistance: 3.6 },
    cooldownMs: 0,
    maxPerRun: 3,
    tensionCost: 22,
    authority: 'client',
    labelVi: 'Quỷ Mắt Đỏ hiện lên một lần khi soi gương đủ lâu',
  },
  // Stalker
  {
    id: 'corner_peek',
    tier: 'stalker',
    floors: [1, 2, 3],
    trigger: { kind: 'timer', minMs: 55_000, maxMs: 110_000 },
    cooldownMs: 110_000,
    maxPerRun: 2,
    tensionCost: 20,
    authority: 'server',
    labelVi: 'Quái ló nửa mặt ở góc tường, soi đèn thì rút lui',
  },
  {
    id: 'frosted_glass_shadow',
    tier: 'stalker',
    floors: [2, 3],
    trigger: { kind: 'zone', zoneId: 'zone_f2_corridor' },
    cooldownMs: 140_000,
    maxPerRun: 1,
    tensionCost: 18,
    authority: 'client',
    labelVi: 'Bóng người đứng sau kính mờ phòng trống',
  },
  {
    id: 'under_desk_eyes',
    tier: 'stalker',
    floors: [1, 2, 3],
    trigger: { kind: 'lookAt', targetId: 'hide_f1_meeting_desk', maxDistance: 5.5 },
    cooldownMs: 120_000,
    maxPerRun: 1,
    tensionCost: 16,
    authority: 'client',
    labelVi: 'Đôi mắt sáng lạnh trong gầm bàn rồi biến mất',
  },
  {
    id: 'corridor_dart_shadow',
    tier: 'stalker',
    floors: [1, 2, 3],
    trigger: { kind: 'timer', minMs: 65_000, maxMs: 125_000 },
    cooldownMs: 120_000,
    maxPerRun: 2,
    tensionCost: 18,
    authority: 'server',
    labelVi: 'Bóng đen lướt ngang cuối hành lang',
  },
  // Jumpscare
  {
    id: 'locker_face_jumpscare',
    tier: 'jumpscare',
    floors: [1, 2, 3],
    trigger: { kind: 'zone', zoneId: 'zone_locker_scare' },
    cooldownMs: 180_000,
    maxPerRun: 1,
    tensionCost: 35,
    authority: 'server',
    reducedFlashingVariant: 'dark_vignette_sting',
    labelVi: 'Mở tủ locker thoáng thấy mặt quái',
  },
  {
    id: 'email_behind_jumpscare',
    tier: 'jumpscare',
    floors: [1],
    trigger: { kind: 'progress', step: 'f1_email_read' },
    cooldownMs: 180_000,
    maxPerRun: 1,
    tensionCost: 35,
    authority: 'server',
    reducedFlashingVariant: 'dark_vignette_sting',
    labelVi: 'Quái đứng ngay sau lưng khi rời màn hình đọc email',
  },
  {
    id: 'catch_jumpscare',
    tier: 'jumpscare',
    floors: [1, 2, 3, 4],
    trigger: { kind: 'progress', step: 'caught' },
    cooldownMs: 0,
    maxPerRun: 99,
    tensionCost: 40,
    authority: 'server',
    reducedFlashingVariant: 'dark_vignette_sting',
    labelVi: 'Jumpscare khi bị Quỷ Mắt Đỏ tóm gọn',
  },
  {
    id: 'rooftop_door_burst',
    tier: 'jumpscare',
    floors: [4],
    trigger: { kind: 'progress', step: 'roof_chase_burst' },
    cooldownMs: 180_000,
    maxPerRun: 1,
    tensionCost: 35,
    authority: 'server',
    reducedFlashingVariant: 'dark_vignette_sting',
    labelVi: 'Cửa sân thượng bật tung mở màn rượt đuổi cuối',
  },
] as const;

// ---------------------------------------------------------------------------
// 4. Authoritative Real-Building Geometry (Extracted 1:1 from tour/manifest.json)
// ---------------------------------------------------------------------------

export interface HorrorBox2D {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Height above floor surface in meters (used for vision blocking & crouch clearance). */
  height: number;
  /** True if this blocks monster vision even when player stands (walls, tall cabinets). */
  blocksVision: boolean;
  /** True if player can pass underneath while crouching (e.g., low rooftop pipe). */
  crouchPassable?: boolean;
}

export interface HorrorDoorDef {
  id: string;
  floor: HorrorFloor;
  label: string;
  /** World center of doorway for proximity/interact checks. */
  x: number;
  z: number;
  /** Axis-aligned collider while closed. */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Visual hinge pivot in world coordinates (relative to floor elevationY). */
  pivot: [number, number, number];
  leafWidth: number;
  leafHeight: number;
  closedAngle: number;
  openAngle: number;
  /** Door opening mechanism (`'swing'` default; `'slide'` translates along `slideOffset`; `'shutter'` lifts cleanly into header). */
  motion?: 'swing' | 'slide' | 'shutter';
  /** World-space translation applied to `pivot` when a `'slide'` door is fully open. */
  slideOffset?: [number, number, number];
  /** Visual material style matching the real VietProDev building. */
  doorStyle?: 'aluminum_glass' | 'wc_glass' | 'wood_panel' | 'gate';
  /** Optional lock key requirement. */
  lockKind?:
    | 'none'
    | 'permanent'
    | 'stair_key'
    | 'floor2_key'
    | 'floor2_keypad'
    | 'rooftop_keypad'
    | 'rooftop_breakers';
  /** True if player can bolt/lock this room door from inside (`Q` when closed) to hold off the Red-Eyed Demon. */
  boltable?: boolean;
  /** Room ID protected behind this door (used by Floor 2 Compass Hunt & Floor 3 Door Pounding). */
  roomId?: string;
  /** Doors that start open vs closed. */
  startsOpen?: boolean;
  /** Optional existing tour animatedDoor ID to drive instead of spawning a new leaf. */
  tourDoorIds?: readonly string[];
}

export interface HorrorHideSpotDef {
  id: string;
  floor: HorrorFloor;
  kind: 'locker' | 'under_desk' | 'wc_stall';
  label: string;
  /** Where player interacts from / exits back to (guaranteed walkable). */
  standX: number;
  standZ: number;
  /** Where camera moves while hiding. */
  hideX: number;
  hideZ: number;
  /** Eye height while inside hiding spot (relative to floor Y). */
  hideEyeY: number;
  /** Look direction out through locker slats / under desk. */
  peekYaw: number;
}

export type HorrorInteractableKind =
  | 'flashlight'
  | 'breaker'
  | 'compass'
  | 'cursed_server'
  | 'monitor'
  | 'stash'
  | 'phone'
  | 'battery'
  | 'badge'
  | 'letter'
  | 'talisman'
  | 'wc2_seal_altar'
  | 'neighbor_jump'
  | 'clue_clock'
  | 'clue_calendar'
  | 'clue_order'
  | 'clue_phone_ext'
  | 'clue_server_log'
  | 'keypad'
  | 'escape_ladder';

export interface HorrorInteractableDef {
  id: string;
  floor: HorrorFloor;
  kind: HorrorInteractableKind;
  label: string;
  roomId: string;
  /** World position of the prop mesh. */
  x: number;
  yOffset: number;
  z: number;
  /** Guaranteed walkable spot next to the prop for reachability tests & AI reference. */
  standX: number;
  standZ: number;
  /** Optional employee badge ID. */
  employeeId?: HorrorEmployeeLore['id'];
}

export interface HorrorPatrolPoint {
  id: string;
  floor: HorrorFloor;
  x: number;
  z: number;
  isDeskWork?: boolean;
  lookYaw?: number;
}

export interface HorrorSafeZone {
  id: string;
  floor: HorrorFloor;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface HorrorTriggerZone {
  id: string;
  floor: HorrorFloor;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface HorrorStairLink {
  id: string;
  fromFloor: HorrorFloor;
  toFloor: HorrorFloor;
  /** Trigger box on `fromFloor` near stair entry/top. */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Required unlocked door ID (if any) before using this stair. */
  gatedByDoorId?: string;
}

export interface HorrorFloorLayout {
  floor: HorrorFloor;
  slug: HorrorFloorSlug;
  elevationY: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  checkpointSpawn: { x: number; z: number; yaw: number };
  colliders: readonly HorrorBox2D[];
  doors: readonly HorrorDoorDef[];
  hideSpots: readonly HorrorHideSpotDef[];
  interactables: readonly HorrorInteractableDef[];
  patrolPoints: readonly HorrorPatrolPoint[];
  safeZones: readonly HorrorSafeZone[];
  triggerZones: readonly HorrorTriggerZone[];
  stairLinks: readonly HorrorStairLink[];
}

export const HORROR_FLOORS: Record<HorrorFloor, HorrorFloorLayout> = {
  // -------------------------------------------------------------------------
  // FLOOR 1 (Tầng 1 — Sảnh lễ tân SIED, Sảnh cầu thang, Khu bếp / Pantry)
  // Exact colliders from manifest.json + minimal gameplay doors/hiding locker
  // -------------------------------------------------------------------------
  1: {
    floor: 1,
    slug: 'tang1',
    elevationY: 0.0,
    minX: 0.0,
    maxX: 5.0,
    minZ: 0.0,
    maxZ: 14.8,
    checkpointSpawn: { x: 2.5, z: 13.9, yaw: 0 },
    colliders: [
      // Exterior perimeter (main front glass door at Z=14.8 is permanently locked inside horror mode)
      { id: 'f1_west', minX: -0.2, maxX: 0.0, minZ: -0.2, maxZ: 15.0, height: 3.2, blocksVision: true },
      { id: 'f1_east', minX: 5.0, maxX: 5.2, minZ: -0.2, maxZ: 15.0, height: 3.2, blocksVision: true },
      { id: 'f1_north', minX: 0.0, maxX: 5.0, minZ: -0.2, maxZ: 0.0, height: 3.2, blocksVision: true },
      {
        id: 'f1_south_locked',
        minX: 0.0,
        maxX: 5.0,
        minZ: 14.76,
        maxZ: 15.1,
        height: 3.2,
        blocksVision: false,
      },
      // Partition wall at Z=7.10 with sliding door opening X=0.44..1.32
      { id: 'f1_z710_l', minX: 0.0, maxX: 0.44, minZ: 7.04, maxZ: 7.16, height: 3.2, blocksVision: true },
      { id: 'f1_z710_r', minX: 1.32, maxX: 5.0, minZ: 7.04, maxZ: 7.16, height: 3.2, blocksVision: true },
      // SIED Reception furniture (low height <= 1.0m allows crouch-stealth behind sofas/meeting table!)
      { id: 'f1_cnc_altar', minX: 0.0, maxX: 1.18, minZ: 12.3, maxZ: 13.28, height: 3.0, blocksVision: true },
      { id: 'f1_sofa_3', minX: 1.42, maxX: 2.22, minZ: 11.0, maxZ: 13.25, height: 0.95, blocksVision: false },
      {
        id: 'f1_coffee_tbl',
        minX: 2.92,
        maxX: 3.9,
        minZ: 11.6,
        maxZ: 13.1,
        height: 0.5,
        blocksVision: false,
      },
      {
        id: 'f1_ottoman',
        minX: 3.08,
        maxX: 3.63,
        minZ: 10.98,
        maxZ: 11.4,
        height: 0.45,
        blocksVision: false,
      },
      { id: 'f1_sofa_r', minX: 4.22, maxX: 4.96, minZ: 11.65, maxZ: 13.05, height: 0.9, blocksVision: false },
      {
        id: 'f1_meeting_tbl',
        minX: 1.92,
        maxX: 4.52,
        minZ: 7.68,
        maxZ: 10.05,
        height: 0.92,
        blocksVision: false,
      },
      {
        id: 'f1_water_jug',
        minX: 0.1,
        maxX: 0.48,
        minZ: 7.58,
        maxZ: 7.98,
        height: 1.15,
        blocksVision: false,
      },
      // Stairwell hall & WC1 under stairs
      { id: 'f1_wc1', minX: 3.35, maxX: 5.0, minZ: 4.26, maxZ: 5.76, height: 2.1, blocksVision: true },
      // Pantry furniture
      { id: 'f1_fridge', minX: 0.02, maxX: 0.81, minZ: 3.02, maxZ: 3.82, height: 1.75, blocksVision: true },
      {
        id: 'f1_pantry_jug',
        minX: 0.14,
        maxX: 0.48,
        minZ: 3.9,
        maxZ: 4.22,
        height: 0.55,
        blocksVision: false,
      },
      {
        id: 'f1_locker_body',
        minX: 0.02,
        maxX: 0.52,
        minZ: 1.35,
        maxZ: 2.05,
        height: 2.0,
        blocksVision: true,
      },
      { id: 'f1_ban_go_ke', minX: 2.38, maxX: 3.86, minZ: 0.04, maxZ: 0.8, height: 1.45, blocksVision: true },
      {
        id: 'f1_bang_di_dong',
        minX: 3.34,
        maxX: 3.8,
        minZ: 1.0,
        maxZ: 2.05,
        height: 1.85,
        blocksVision: true,
      },
      { id: 'f1_ban_bep', minX: 4.32, maxX: 5.0, minZ: 0.55, maxZ: 3.6, height: 0.9, blocksVision: false },
      { id: 'f1_hkt', minX: 4.62, maxX: 5.0, minZ: 0.0, maxZ: 0.38, height: 3.2, blocksVision: true },
      {
        id: 'f1_pantry_stair',
        minX: 3.34,
        maxX: 5.0,
        minZ: 4.24,
        maxZ: 4.36,
        height: 2.1,
        blocksVision: true,
      },
    ],
    doors: [
      {
        id: 'door_f1_main',
        floor: 1,
        label: 'Cửa chính VietProDev (Đã khóa chặt)',
        x: 2.5,
        z: 14.72,
        minX: 1.65,
        maxX: 3.35,
        minZ: 14.72,
        maxZ: 14.9,
        pivot: [1.65, 0.0, 14.8],
        leafWidth: 1.7,
        leafHeight: 2.4,
        closedAngle: 0,
        openAngle: 0,
        lockKind: 'permanent',
        startsOpen: false,
        tourDoorIds: ['entrance-glass-door-left', 'entrance-glass-door-right'],
      },
      {
        id: 'door_f1_sied_hall',
        floor: 1,
        label: 'Cửa lùa nhôm kính sảnh cầu thang',
        x: 0.88,
        z: 7.105,
        minX: 0.44,
        maxX: 1.32,
        minZ: 7.04,
        maxZ: 7.16,
        pivot: [0.44, 0.0, 7.105],
        leafWidth: 0.88,
        leafHeight: 2.09,
        closedAngle: 0,
        openAngle: 1,
        motion: 'slide',
        slideOffset: [0.82, 0, 0],
        doorStyle: 'aluminum_glass',
        lockKind: 'none',
        boltable: true,
        roomId: 'f1_sied',
        startsOpen: true,
      },
      {
        id: 'door_f1_stair_gate',
        floor: 1,
        label: 'Cửa sắt cầu thang lên Tầng 2',
        x: 1.24,
        z: 6.47,
        minX: 1.18,
        maxX: 1.32,
        minZ: 5.89,
        maxZ: 7.05,
        pivot: [1.24, 0.0, 5.89],
        leafWidth: 1.16,
        leafHeight: 2.1,
        closedAngle: 0,
        openAngle: 1,
        motion: 'shutter',
        doorStyle: 'gate',
        lockKind: 'stair_key',
        startsOpen: false,
      },
    ],
    hideSpots: [
      {
        id: 'hide_f1_locker_pantry',
        floor: 1,
        kind: 'locker',
        label: 'Tủ locker nhân viên Pantry',
        standX: 1.05,
        standZ: 1.7,
        hideX: 0.32,
        hideZ: 1.7,
        hideEyeY: 1.48,
        peekYaw: -Math.PI / 2,
      },
      {
        id: 'hide_f1_meeting_desk',
        floor: 1,
        kind: 'under_desk',
        label: 'Gầm bàn họp SIED',
        standX: 1.5,
        standZ: 8.9,
        hideX: 2.45,
        hideZ: 8.9,
        hideEyeY: 0.62,
        peekYaw: Math.PI / 2,
      },
      {
        id: 'hide_f1_sofa_alcove',
        floor: 1,
        kind: 'under_desk',
        label: 'Góc khuất sau sofa tiếp khách',
        standX: 0.9,
        standZ: 11.4,
        hideX: 0.72,
        hideZ: 11.65,
        hideEyeY: 0.75,
        peekYaw: -Math.PI / 2,
      },
    ],
    interactables: [
      {
        id: 'letter_f1_shift_order',
        floor: 1,
        kind: 'letter',
        label: 'Lá thư: Lệnh Trực Ca Đêm (Sửa Server Phòng Cuối Tầng 3)',
        roomId: 'phong-tiep-khach-hop',
        x: 3.15,
        yOffset: 0.466,
        z: 12.6,
        standX: 2.6,
        standZ: 12.6,
      },
      {
        id: 'letter_f1_demon_scratch',
        floor: 1,
        kind: 'letter',
        label: 'Mẩu giấy vấy đỏ trên bàn bếp (Quỷ Mắt Đỏ để lại)',
        roomId: 'khu-bep-phong-sau',
        x: 4.58,
        yOffset: 0.861,
        z: 2.95,
        standX: 3.88,
        standZ: 2.95,
      },
      {
        id: 'battery_f1_sied',
        floor: 1,
        kind: 'battery',
        label: 'Pin dự phòng (Cạnh bàn trà SIED)',
        roomId: 'phong-tiep-khach-hop',
        x: 3.18,
        yOffset: 0.486,
        z: 11.88,
        standX: 2.58,
        standZ: 11.88,
      },
      {
        id: 'breaker_f1',
        floor: 1,
        kind: 'breaker',
        label: 'Tủ cầu dao điện Tầng 1',
        roomId: 'khu-bep-phong-sau',
        x: 0.12,
        yOffset: 1.38,
        z: 0.55,
        standX: 0.78,
        standZ: 0.65,
      },
      {
        id: 'phone_f1',
        floor: 1,
        kind: 'phone',
        label: 'Điện thoại bàn lễ tân',
        roomId: 'phong-tiep-khach-hop',
        x: 2.66,
        yOffset: 0.785,
        z: 9.75,
        standX: 1.55,
        standZ: 9.85,
      },
      // 3 clue monitors on Floor 1
      {
        id: 'monitor_f1_meeting',
        floor: 1,
        kind: 'monitor',
        label: 'Màn hình Laptop bàn họp',
        roomId: 'phong-tiep-khach-hop',
        x: 2.75,
        yOffset: 1.0,
        z: 8.55,
        standX: 1.55,
        standZ: 8.55,
      },
      {
        id: 'monitor_f1_east',
        floor: 1,
        kind: 'monitor',
        label: 'Màn hình Trực Ca bàn họp',
        roomId: 'phong-tiep-khach-hop',
        x: 3.72,
        yOffset: 1.0,
        z: 9.65,
        standX: 3.72,
        standZ: 10.42,
      },
      {
        id: 'monitor_f1_pantry',
        floor: 1,
        kind: 'monitor',
        label: 'Màn hình Kiểm kho Pantry',
        roomId: 'khu-bep-phong-sau',
        x: 2.95,
        yOffset: 1.01,
        z: 0.56,
        standX: 2.95,
        standZ: 1.25,
      },
      // 6 searchable stashes on Floor 1 (server hides stair_key in 1, batteries & lore in others)
      {
        id: 'stash_f1_desk_drawer',
        floor: 1,
        kind: 'stash',
        label: 'Hộp hồ sơ trên bàn họp',
        roomId: 'phong-tiep-khach-hop',
        x: 3.3,
        yOffset: 0.75,
        z: 9.1,
        standX: 3.3,
        standZ: 10.42,
      },
      {
        id: 'stash_f1_reception',
        floor: 1,
        kind: 'stash',
        label: 'Thùng hồ sơ cạnh sofa tiếp khách',
        roomId: 'phong-tiep-khach-hop',
        x: 1.38,
        yOffset: 0.0,
        z: 13.52,
        standX: 1.75,
        standZ: 13.95,
      },
      {
        id: 'stash_f1_fridge',
        floor: 1,
        kind: 'stash',
        label: 'Thùng đồ cạnh tủ lạnh Pantry',
        roomId: 'khu-bep-phong-sau',
        x: 0.42,
        yOffset: 0.0,
        z: 2.68,
        standX: 1.1,
        standZ: 2.85,
      },
      {
        id: 'stash_f1_printer',
        floor: 1,
        kind: 'stash',
        label: 'Hộp hồ sơ trên bàn bếp Pantry',
        roomId: 'khu-bep-phong-sau',
        x: 4.62,
        yOffset: 0.855,
        z: 2.38,
        standX: 3.88,
        standZ: 2.45,
      },
      {
        id: 'stash_f1_shelf',
        floor: 1,
        kind: 'stash',
        label: 'Hộp tài liệu trên bàn gỗ kho sau',
        roomId: 'khu-bep-phong-sau',
        x: 3.56,
        yOffset: 0.76,
        z: 0.56,
        standX: 2.95,
        standZ: 1.25,
      },
      {
        id: 'stash_f1_wc1_nook',
        floor: 1,
        kind: 'stash',
        label: 'Thùng đồ góc cửa WC 1',
        roomId: 'sanh-cau-thang-t1',
        x: 3.18,
        yOffset: 0.0,
        z: 5.05,
        standX: 2.7,
        standZ: 5.05,
      },
      {
        id: 'badge_hai',
        floor: 1,
        kind: 'badge',
        label: 'Thẻ nhân viên rơi trên sàn (Mr. Hải)',
        roomId: 'sanh-cau-thang-t1',
        x: 1.8,
        yOffset: 0.006,
        z: 4.9,
        standX: 1.8,
        standZ: 4.9,
        employeeId: 'hai',
      },
    ],
    patrolPoints: [
      { id: 'p1_pantry_mid', floor: 1, x: 1.9, z: 2.4 },
      { id: 'p1_pantry_back', floor: 1, x: 1.5, z: 0.9 },
      { id: 'p1_pantry_east', floor: 1, x: 3.9, z: 3.1, isDeskWork: true, lookYaw: -Math.PI / 2 },
      { id: 'p1_stair_hall', floor: 1, x: 0.88, z: 5.3 },
      { id: 'p1_meeting_west', floor: 1, x: 1.35, z: 8.8, isDeskWork: true, lookYaw: -Math.PI / 2 },
      { id: 'p1_meeting_north', floor: 1, x: 2.6, z: 10.5 },
      { id: 'p1_lounge_west', floor: 1, x: 0.85, z: 10.8 },
      { id: 'p1_lounge_east', floor: 1, x: 4.5, z: 10.6 },
    ],
    safeZones: [{ id: 'safe_f1_entrance', floor: 1, minX: 1.35, maxX: 3.7, minZ: 13.35, maxZ: 14.7 }],
    triggerZones: [
      { id: 'zone_f1_pantry', floor: 1, minX: 0.2, maxX: 4.5, minZ: 0.2, maxZ: 4.1 },
      { id: 'zone_f1_stair_hall', floor: 1, minX: 0.1, maxX: 3.2, minZ: 4.4, maxZ: 6.9 },
    ],
    stairLinks: [
      {
        id: 'stair_1_to_2',
        fromFloor: 1,
        toFloor: 2,
        minX: 1.25,
        maxX: 2.3,
        minZ: 5.9,
        maxZ: 7.1,
        gatedByDoorId: 'door_f1_stair_gate',
      },
    ],
  },

  // -------------------------------------------------------------------------
  // FLOOR 2 (Tầng 2 — Hành lang, Phòng trống, WC 2 Gương thật, Phòng học)
  // -------------------------------------------------------------------------
  2: {
    floor: 2,
    slug: 'tang2',
    elevationY: 3.4,
    minX: 0.0,
    maxX: 5.0,
    minZ: 0.0,
    maxZ: 15.6,
    checkpointSpawn: { x: 0.68, z: 5.85, yaw: Math.PI },
    colliders: [
      { id: 'f2_west', minX: -0.2, maxX: 0.0, minZ: -0.2, maxZ: 15.8, height: 3.2, blocksVision: true },
      { id: 'f2_east', minX: 5.0, maxX: 5.2, minZ: -0.2, maxZ: 15.8, height: 3.2, blocksVision: true },
      { id: 'f2_north', minX: 0.0, maxX: 5.0, minZ: -0.2, maxZ: 0.0, height: 3.2, blocksVision: true },
      { id: 'f2_south', minX: 0.0, maxX: 5.0, minZ: 15.6, maxZ: 15.8, height: 3.2, blocksVision: true },
      // Stairwell void/rail block except opening at X=1.25..1.35 for going up/down
      { id: 'f2_stair_void', minX: 1.35, maxX: 5.0, minZ: 4.3, maxZ: 7.1, height: 2.2, blocksVision: false },
      // Partition walls
      { id: 'f2_hl_nook', minX: 1.12, maxX: 1.35, minZ: 7.03, maxZ: 7.46, height: 3.2, blocksVision: true },
      { id: 'f2_z430_l', minX: 0.0, maxX: 0.22, minZ: 4.24, maxZ: 4.36, height: 3.2, blocksVision: true },
      { id: 'f2_z430_r', minX: 1.08, maxX: 5.0, minZ: 4.24, maxZ: 4.36, height: 3.2, blocksVision: true },
      { id: 'f2_x135_n', minX: 1.29, maxX: 1.41, minZ: 7.1, maxZ: 8.02, height: 3.2, blocksVision: true },
      { id: 'f2_x135_s', minX: 1.29, maxX: 1.41, minZ: 8.84, maxZ: 9.1, height: 3.2, blocksVision: true },
      { id: 'f2_z910_l', minX: 0.0, maxX: 0.2, minZ: 9.04, maxZ: 9.16, height: 3.2, blocksVision: true },
      { id: 'f2_z910_r', minX: 1.12, maxX: 5.0, minZ: 9.04, maxZ: 9.16, height: 3.2, blocksVision: true },
      // Empty room
      { id: 'f2_pt_hkt', minX: 4.62, maxX: 5.0, minZ: 0.0, maxZ: 0.38, height: 3.2, blocksVision: true },
      {
        id: 'f2_locker_empty',
        minX: 4.46,
        maxX: 4.98,
        minZ: 1.85,
        maxZ: 2.55,
        height: 2.0,
        blocksVision: true,
      },
      // WC 2
      {
        id: 'f2_wc2_lavabo',
        minX: 1.7,
        maxX: 2.26,
        minZ: 7.16,
        maxZ: 7.64,
        height: 0.9,
        blocksVision: false,
      },
      {
        id: 'f2_wc2_toilet',
        minX: 2.66,
        maxX: 3.14,
        minZ: 7.16,
        maxZ: 7.86,
        height: 0.85,
        blocksVision: false,
      },
      {
        id: 'f2_wc2_glass',
        minX: 3.52,
        maxX: 3.58,
        minZ: 7.16,
        maxZ: 8.18,
        height: 2.1,
        blocksVision: false,
      },
      { id: 'f2_wc2_hkt', minX: 4.62, maxX: 5.0, minZ: 7.16, maxZ: 7.54, height: 2.7, blocksVision: true },
      // Classroom desks (low <= 0.85m so player can crouch behind rows to break monster sight!)
      {
        id: 'f2_cl_teacher',
        minX: 3.55,
        maxX: 4.95,
        minZ: 9.22,
        maxZ: 10.55,
        height: 0.85,
        blocksVision: false,
      },
      {
        id: 'f2_cl_row1',
        minX: 1.85,
        maxX: 4.95,
        minZ: 10.55,
        maxZ: 11.4,
        height: 0.85,
        blocksVision: false,
      },
      {
        id: 'f2_cl_row2',
        minX: 1.5,
        maxX: 4.95,
        minZ: 11.72,
        maxZ: 12.56,
        height: 0.85,
        blocksVision: false,
      },
      {
        id: 'f2_cl_row3',
        minX: 1.5,
        maxX: 4.95,
        minZ: 12.88,
        maxZ: 13.72,
        height: 0.85,
        blocksVision: false,
      },
      { id: 'f2_cl_row4', minX: 1.5, maxX: 4.95, minZ: 14.05, maxZ: 14.9, height: 0.85, blocksVision: false },
      {
        id: 'f2_cl_corner',
        minX: 0.28,
        maxX: 1.16,
        minZ: 14.0,
        maxZ: 14.75,
        height: 0.85,
        blocksVision: false,
      },
      {
        id: 'f2_cl_curtain',
        minX: 0.18,
        maxX: 3.8,
        minZ: 15.42,
        maxZ: 15.6,
        height: 2.9,
        blocksVision: true,
      },
    ],
    doors: [
      {
        id: 'door_f2_empty',
        floor: 2,
        label: 'Cửa kính mờ Phòng trống Tầng 2',
        x: 0.65,
        z: 4.3,
        minX: 0.25,
        maxX: 1.05,
        minZ: 4.24,
        maxZ: 4.36,
        pivot: [1.035, 3.4, 4.3],
        leafWidth: 0.77,
        leafHeight: 2.055,
        closedAngle: 0,
        openAngle: -1.45,
        doorStyle: 'wc_glass',
        lockKind: 'none',
        boltable: true,
        roomId: 'f2_empty',
        startsOpen: true,
      },
      {
        id: 'door_f2_wc2',
        floor: 2,
        label: 'Cửa Nhà vệ sinh Tầng 2',
        x: 1.35,
        z: 8.43,
        minX: 1.29,
        maxX: 1.41,
        minZ: 8.05,
        maxZ: 8.81,
        pivot: [1.35, 3.4, 8.795],
        leafWidth: 0.73,
        leafHeight: 2.005,
        closedAngle: 0,
        openAngle: -1.42,
        doorStyle: 'wc_glass',
        lockKind: 'none',
        boltable: true,
        roomId: 'f2_wc2',
        startsOpen: true,
      },
      {
        id: 'door_f2_classroom',
        floor: 2,
        label: 'Cửa gỗ Phòng học Tầng 2',
        x: 0.66,
        z: 9.1,
        minX: 0.24,
        maxX: 1.08,
        minZ: 9.04,
        maxZ: 9.16,
        pivot: [0.255, 3.4, 9.1],
        leafWidth: 0.81,
        leafHeight: 2.045,
        closedAngle: 0,
        openAngle: -1.42,
        doorStyle: 'wood_panel',
        lockKind: 'none',
        boltable: true,
        roomId: 'f2_classroom',
        startsOpen: true,
      },
      {
        id: 'door_f2_stair_t3',
        floor: 2,
        label: 'Cửa sắt cầu thang lên Tầng 3 (Cần Chìa khóa từ Phòng học Tầng 2)',
        x: 1.24,
        z: 6.49,
        minX: 1.18,
        maxX: 1.32,
        minZ: 5.9,
        maxZ: 7.08,
        pivot: [1.24, 3.4, 5.9],
        leafWidth: 1.18,
        leafHeight: 2.1,
        closedAngle: 0,
        openAngle: 1,
        motion: 'shutter',
        doorStyle: 'gate',
        lockKind: 'floor2_key',
        startsOpen: false,
      },
    ],
    hideSpots: [
      {
        id: 'hide_f2_locker_empty',
        floor: 2,
        kind: 'locker',
        label: 'Tủ locker Phòng trống Tầng 2',
        standX: 3.9,
        standZ: 2.2,
        hideX: 4.65,
        hideZ: 2.2,
        hideEyeY: 1.48,
        peekYaw: Math.PI / 2,
      },
      {
        id: 'hide_f2_wc2_stall',
        floor: 2,
        kind: 'wc_stall',
        label: 'Buồng kính tắm WC 2',
        standX: 3.25,
        standZ: 8.35,
        hideX: 4.35,
        hideZ: 8.35,
        hideEyeY: 1.38,
        peekYaw: Math.PI / 2,
      },
      {
        id: 'hide_f2_desk_row2',
        floor: 2,
        kind: 'under_desk',
        label: 'Gầm dãy bàn Phòng học Tầng 2',
        standX: 1.05,
        standZ: 12.15,
        hideX: 2.05,
        hideZ: 12.15,
        hideEyeY: 0.62,
        peekYaw: Math.PI / 2,
      },
    ],
    interactables: [
      {
        id: 'wc2_seal_altar',
        floor: 2,
        kind: 'wc2_seal_altar',
        label: 'Gương nứt WC Tầng 2 — Vị trí dán Lá Bùa Phong Ấn Quỷ Mắt Đỏ',
        roomId: 'nha-ve-sinh-t2',
        x: 2.04,
        yOffset: 1.36,
        z: 7.28,
        standX: 2.18,
        standZ: 8.18,
      },
      {
        id: 'letter_f2_wc_warning',
        floor: 2,
        kind: 'letter',
        label: 'Lá thư: Nhật ký thợ cải tạo 2019 (Bí ẩn WC Tầng 2)',
        roomId: 'phong-trong-tang-2',
        x: 0.42,
        yOffset: 0.008,
        z: 2.2,
        standX: 0.88,
        standZ: 2.2,
      },
      {
        id: 'letter_f2_demon_taunt',
        floor: 2,
        kind: 'letter',
        label: 'Mẩu giấy cào rách trên bàn học (Quỷ Mắt Đỏ để lại)',
        roomId: 'phong-hoc-tang-2',
        x: 1.98,
        yOffset: 0.758,
        z: 10.78,
        standX: 1.25,
        standZ: 10.65,
      },
      {
        id: 'battery_f2_empty',
        floor: 2,
        kind: 'battery',
        label: 'Pin dự phòng (Phòng trống T2)',
        roomId: 'phong-trong-tang-2',
        x: 2.5,
        yOffset: 0.028,
        z: 1.55,
        standX: 2.5,
        standZ: 1.75,
      },
      {
        id: 'battery_f2_class',
        floor: 2,
        kind: 'battery',
        label: 'Pin dự phòng (Phòng học T2)',
        roomId: 'phong-hoc-tang-2',
        x: 0.72,
        yOffset: 0.778,
        z: 14.35,
        standX: 0.85,
        standZ: 13.55,
      },
      {
        id: 'badge_tuan',
        floor: 2,
        kind: 'badge',
        label: 'Thẻ nhân viên rơi trên sàn (Hoàng Tuấn)',
        roomId: 'phong-trong-tang-2',
        x: 1.4,
        yOffset: 0.006,
        z: 2.6,
        standX: 1.4,
        standZ: 2.6,
        employeeId: 'tuan',
      },
    ],
    patrolPoints: [
      { id: 'p2_empty_mid', floor: 2, x: 2.5, z: 2.2 },
      { id: 'p2_empty_near_door', floor: 2, x: 0.85, z: 3.3 },
      { id: 'p2_hall_south', floor: 2, x: 0.68, z: 8.2 },
      { id: 'p2_class_entry', floor: 2, x: 0.85, z: 10.1 },
      { id: 'p2_class_mid', floor: 2, x: 0.85, z: 12.2, isDeskWork: true, lookYaw: -Math.PI / 2 },
      { id: 'p2_class_front', floor: 2, x: 2.2, z: 9.8, isDeskWork: true, lookYaw: 0 },
      { id: 'p2_wc2_entry', floor: 2, x: 2.25, z: 8.3 },
    ],
    safeZones: [{ id: 'safe_f2_landing', floor: 2, minX: 0.0, maxX: 1.35, minZ: 4.5, maxZ: 6.9 }],
    triggerZones: [
      { id: 'zone_f2_empty_room', floor: 2, minX: 0.2, maxX: 4.6, minZ: 0.3, maxZ: 3.9 },
      { id: 'zone_f2_corridor', floor: 2, minX: 0.1, maxX: 1.3, minZ: 6.9, maxZ: 9.0 },
    ],
    stairLinks: [
      {
        id: 'stair_2_to_3',
        fromFloor: 2,
        toFloor: 3,
        minX: 0.9,
        maxX: 1.5,
        minZ: 5.9,
        maxZ: 7.05,
        gatedByDoorId: 'door_f2_stair_t3',
      },
    ],
  },

  // -------------------------------------------------------------------------
  // FLOOR 3 (Tầng 3 — Hành lang hẹp, Phòng Server Dev 3, Phòng Giám đốc & Kế toán, Khóa số Sân thượng)
  // -------------------------------------------------------------------------
  3: {
    floor: 3,
    slug: 'tang3',
    elevationY: 6.8,
    minX: 0.0,
    maxX: 5.0,
    minZ: 0.0,
    maxZ: 15.6,
    checkpointSpawn: { x: 0.62, z: 5.75, yaw: Math.PI },
    colliders: [
      { id: 'f3_west', minX: -0.2, maxX: 0.0, minZ: -0.2, maxZ: 15.8, height: 3.2, blocksVision: true },
      { id: 'f3_east', minX: 5.0, maxX: 5.2, minZ: -0.2, maxZ: 15.8, height: 3.2, blocksVision: true },
      { id: 'f3_north', minX: 0.0, maxX: 5.0, minZ: -0.2, maxZ: 0.0, height: 3.2, blocksVision: true },
      { id: 'f3_south', minX: 0.0, maxX: 5.0, minZ: 15.6, maxZ: 15.8, height: 3.2, blocksVision: true },
      // Stairwell void
      { id: 'f3_stair_void', minX: 1.25, maxX: 5.0, minZ: 4.3, maxZ: 7.1, height: 2.2, blocksVision: false },
      // Back hall & WC 3
      {
        id: 'f3_stair_div_n',
        minX: 1.25,
        maxX: 5.0,
        minZ: 4.22,
        maxZ: 4.36,
        height: 3.2,
        blocksVision: true,
      },
      { id: 'f3_wc3_w_n', minX: 1.8, maxX: 1.92, minZ: 0.0, maxZ: 1.18, height: 3.2, blocksVision: true },
      { id: 'f3_wc3_w_s', minX: 1.8, maxX: 1.92, minZ: 2.0, maxZ: 2.26, height: 3.2, blocksVision: true },
      { id: 'f3_wc3_south', minX: 1.85, maxX: 5.0, minZ: 2.14, maxZ: 2.26, height: 3.2, blocksVision: true },
      { id: 'f3_ban_go', minX: 1.22, maxX: 1.97, minZ: 2.4, maxZ: 3.56, height: 0.85, blocksVision: false },
      { id: 'f3_tu_xam', minX: 2.48, maxX: 3.32, minZ: 2.24, maxZ: 2.8, height: 1.9, blocksVision: true },
      { id: 'f3_tu_nhua', minX: 4.26, maxX: 4.96, minZ: 2.78, maxZ: 3.56, height: 1.4, blocksVision: true },
      { id: 'f3_wc3_lavabo', minX: 2.1, maxX: 2.66, minZ: 0.04, maxZ: 0.5, height: 0.9, blocksVision: false },
      {
        id: 'f3_wc3_toilet',
        minX: 2.97,
        maxX: 3.47,
        minZ: 0.04,
        maxZ: 0.72,
        height: 0.85,
        blocksVision: false,
      },
      { id: 'f3_wc3_hkt', minX: 3.72, maxX: 4.14, minZ: 0.0, maxZ: 0.4, height: 2.8, blocksVision: true },
      // Corridor partitions
      { id: 'f3_corr_e_n', minX: 1.22, maxX: 1.34, minZ: 7.06, maxZ: 7.26, height: 3.2, blocksVision: true },
      { id: 'f3_corr_e_s', minX: 1.22, maxX: 1.34, minZ: 8.12, maxZ: 11.4, height: 3.2, blocksVision: true },
      {
        id: 'f3_corr_end_w',
        minX: 0.0,
        maxX: 0.18,
        minZ: 11.34,
        maxZ: 11.46,
        height: 3.2,
        blocksVision: true,
      },
      {
        id: 'f3_corr_end_e',
        minX: 1.08,
        maxX: 5.0,
        minZ: 11.34,
        maxZ: 11.46,
        height: 3.2,
        blocksVision: true,
      },
      { id: 'f3_lavie', minX: 0.05, maxX: 0.48, minZ: 8.14, maxZ: 8.56, height: 1.35, blocksVision: false },
      {
        id: 'f3_lavie_jugs',
        minX: 0.08,
        maxX: 0.4,
        minZ: 8.75,
        maxZ: 9.35,
        height: 0.6,
        blocksVision: false,
      },
      // Dev 3 / Server Room
      { id: 'f3_dev3_north', minX: 1.25, maxX: 5.0, minZ: 7.04, maxZ: 7.14, height: 3.2, blocksVision: true },
      { id: 'f3_dev3_hkt', minX: 4.65, maxX: 5.0, minZ: 7.1, maxZ: 7.51, height: 3.2, blocksVision: true },
      {
        id: 'f3_ban_manhinh',
        minX: 2.25,
        maxX: 3.55,
        minZ: 7.22,
        maxZ: 7.84,
        height: 1.2,
        blocksVision: false,
      },
      {
        id: 'f3_ban_dev_e',
        minX: 4.22,
        maxX: 4.94,
        minZ: 7.85,
        maxZ: 9.9,
        height: 0.85,
        blocksVision: false,
      },
      {
        id: 'f3_ban_dev_nhom',
        minX: 2.45,
        maxX: 4.22,
        minZ: 8.55,
        maxZ: 9.37,
        height: 0.85,
        blocksVision: false,
      },
      { id: 'f3_ban_tham', minX: 3.1, maxX: 4.92, minZ: 10.68, maxZ: 11.3, height: 0.9, blocksVision: false },
      // Front Executive / Accounting Office
      { id: 'f3_tu_ke', minX: 1.24, maxX: 2.52, minZ: 11.46, maxZ: 11.82, height: 1.25, blocksVision: false },
      {
        id: 'f3_ban_trai',
        minX: 0.1,
        maxX: 0.74,
        minZ: 12.35,
        maxZ: 15.52,
        height: 0.85,
        blocksVision: false,
      },
      {
        id: 'f3_ban_dao',
        minX: 2.68,
        maxX: 3.92,
        minZ: 11.74,
        maxZ: 15.38,
        height: 0.85,
        blocksVision: false,
      },
      { id: 'f3_ghe_t1', minX: 2.08, maxX: 2.52, minZ: 12.0, maxZ: 12.88, height: 0.92, blocksVision: false },
      { id: 'f3_ghe_t2', minX: 2.04, maxX: 2.52, minZ: 14.08, maxZ: 15.0, height: 0.92, blocksVision: false },
      { id: 'f3_ghe_p1', minX: 4.08, maxX: 4.5, minZ: 12.06, maxZ: 12.9, height: 0.92, blocksVision: false },
      { id: 'f3_ghe_p2', minX: 4.08, maxX: 4.5, minZ: 13.18, maxZ: 14.14, height: 0.92, blocksVision: false },
    ],
    doors: [
      {
        id: 'door_f3_wc3',
        floor: 3,
        label: 'Cửa Nhà vệ sinh Tầng 3',
        x: 1.86,
        z: 1.59,
        minX: 1.8,
        maxX: 1.92,
        minZ: 1.19,
        maxZ: 1.99,
        pivot: [1.86, 6.8, 1.98],
        leafWidth: 0.78,
        leafHeight: 2.02,
        closedAngle: 0,
        openAngle: -1.42,
        doorStyle: 'wc_glass',
        lockKind: 'none',
        boltable: true,
        roomId: 'f3_wc3',
        startsOpen: true,
      },
      {
        id: 'door_f3_dev3',
        floor: 3,
        label: 'Cửa Phòng Server / Dev 3',
        x: 1.25,
        z: 7.69,
        minX: 1.19,
        maxX: 1.32,
        minZ: 7.27,
        maxZ: 8.11,
        pivot: [1.25, 6.8, 7.28],
        leafWidth: 0.82,
        leafHeight: 2.08,
        closedAngle: 0,
        openAngle: 1.42,
        doorStyle: 'wood_panel',
        lockKind: 'none',
        boltable: true,
        roomId: 'f3_dev3',
        startsOpen: true,
      },
      {
        id: 'door_f3_front',
        floor: 3,
        label: 'Cửa Phòng Giám đốc & Kế toán',
        x: 0.63,
        z: 11.4,
        minX: 0.19,
        maxX: 1.07,
        minZ: 11.34,
        maxZ: 11.46,
        pivot: [0.2, 6.8, 11.4],
        leafWidth: 0.86,
        leafHeight: 2.08,
        closedAngle: 0,
        openAngle: -1.42,
        doorStyle: 'wood_panel',
        lockKind: 'none',
        boltable: true,
        roomId: 'f3_front',
        startsOpen: true,
      },
      {
        id: 'door_f3_rooftop_gate',
        floor: 3,
        label: 'Cửa sắt khóa nguồn lên Sân Thượng (Ngắt đủ 3 Máy chủ bị ám)',
        x: 1.24,
        z: 6.46,
        minX: 1.18,
        maxX: 1.32,
        minZ: 5.9,
        maxZ: 7.02,
        pivot: [1.24, 6.8, 5.9],
        leafWidth: 1.12,
        leafHeight: 2.1,
        closedAngle: 0,
        openAngle: 1,
        motion: 'shutter',
        doorStyle: 'gate',
        lockKind: 'rooftop_breakers',
        startsOpen: false,
      },
    ],
    hideSpots: [
      {
        id: 'hide_f3_locker_gray',
        floor: 3,
        kind: 'locker',
        label: 'Tủ sắt xám Kho mở Tầng 3',
        standX: 2.9,
        standZ: 3.35,
        hideX: 2.9,
        hideZ: 2.55,
        hideEyeY: 1.48,
        peekYaw: Math.PI,
      },
      {
        id: 'hide_f3_wc3_stall',
        floor: 3,
        kind: 'wc_stall',
        label: 'Góc khuất WC 3',
        standX: 3.7,
        standZ: 1.4,
        hideX: 4.55,
        hideZ: 1.15,
        hideEyeY: 1.1,
        peekYaw: Math.PI / 2,
      },
      {
        id: 'hide_f3_dev_desk',
        floor: 3,
        kind: 'under_desk',
        label: 'Gầm bàn Dev 3',
        standX: 1.85,
        standZ: 9.0,
        hideX: 2.7,
        hideZ: 9.0,
        hideEyeY: 0.62,
        peekYaw: Math.PI / 2,
      },
      {
        id: 'hide_f3_island_desk',
        floor: 3,
        kind: 'under_desk',
        label: 'Gầm bàn đảo giữa Tầng 3',
        standX: 1.5,
        standZ: 13.45,
        hideX: 2.9,
        hideZ: 13.45,
        hideEyeY: 0.62,
        peekYaw: Math.PI / 2,
      },
    ],
    interactables: [
      {
        id: 'compass_f3_table',
        floor: 3,
        kind: 'compass',
        label: 'La bàn đồng định vị Quỷ Mắt Đỏ (Tầng 3 — Báo phòng nguy hiểm trước 5s)',
        roomId: 'sanh-sau-kho-mo-t3',
        x: 1.6,
        yOffset: 0.752,
        z: 2.66,
        standX: 0.88,
        standZ: 2.66,
      },
      {
        id: 'keypad_floor3_roof',
        floor: 3,
        kind: 'keypad',
        label: 'Khóa mật khẩu khẩn cấp 4 chữ số lên Sân Thượng',
        roomId: 'hanh-lang-cau-thang-t3',
        x: 1.18,
        yOffset: 1.38,
        z: 5.82,
        standX: 0.72,
        standZ: 5.82,
      },
      {
        id: 'clue_order',
        floor: 3,
        kind: 'clue_order',
        label: 'Giấy ghi thứ tự ghép mã Sân Thượng (cạnh La bàn Tầng 3)',
        roomId: 'sanh-sau-kho-mo-t3',
        x: 1.6,
        yOffset: 0.756,
        z: 3.48,
        standX: 0.88,
        standZ: 3.48,
      },
      {
        id: 'clue_clock',
        floor: 3,
        kind: 'clue_clock',
        label: 'Đồng hồ treo tường đứng giờ · Phòng Giám đốc (Manh mối)',
        roomId: 'phong-lam-viec-truoc-t3',
        x: 0.08,
        yOffset: 1.85,
        z: 12.1,
        standX: 0.95,
        standZ: 12.1,
      },
      {
        id: 'clue_calendar',
        floor: 3,
        kind: 'clue_calendar',
        label: 'Lịch bàn khoanh đỏ · Phòng Giám đốc (Manh mối)',
        roomId: 'phong-lam-viec-truoc-t3',
        x: 2.85,
        yOffset: 0.86,
        z: 13.0,
        standX: 1.65,
        standZ: 13.0,
      },
      {
        id: 'clue_phone_ext',
        floor: 3,
        kind: 'clue_phone_ext',
        label: 'Điện thoại bàn ghi số máy lẻ · Phòng Dev 3 (Manh mối)',
        roomId: 'phong-hoc-dev-3',
        x: 2.65,
        yOffset: 0.79,
        z: 8.95,
        standX: 2.05,
        standZ: 8.95,
      },
      {
        id: 'clue_server_log',
        floor: 3,
        kind: 'clue_server_log',
        label: 'Mẩu giấy mã Rack dán cạnh gương WC Tầng 3 (Manh mối)',
        roomId: 'nha-ve-sinh-t3',
        x: 2.77,
        yOffset: 1.38,
        z: 0.02,
        standX: 2.55,
        standZ: 1.25,
      },
      {
        id: 'cursed_server_back',
        floor: 3,
        kind: 'cursed_server',
        label: 'Cầu dao bị ám · Kho mở sau Tầng 3',
        roomId: 'sanh-sau-kho-mo-t3',
        x: 3.8,
        yOffset: 0.0,
        z: 2.48,
        standX: 3.8,
        standZ: 3.25,
      },
      {
        id: 'cursed_server_dev',
        floor: 3,
        kind: 'cursed_server',
        label: 'Tủ Server bị ám · Phòng Dev 3',
        roomId: 'phong-hoc-dev-3',
        x: 3.92,
        yOffset: 0.0,
        z: 7.36,
        standX: 3.8,
        standZ: 8.16,
      },
      {
        id: 'cursed_server_exec',
        floor: 3,
        kind: 'cursed_server',
        label: 'Server Chính — Phòng Cuối Tầng 3 (Sửa lỗi & Ngắt ám)',
        roomId: 'phong-lam-viec-truoc-t3',
        x: 1.48,
        yOffset: 0.0,
        z: 15.32,
        standX: 1.48,
        standZ: 14.55,
      },
      {
        id: 'letter_f3_company_secret',
        floor: 3,
        kind: 'letter',
        label: 'Hồ sơ mật nội bộ — Sự thật sau Phòng Cuối Tầng 3',
        roomId: 'phong-lam-viec-truoc-t3',
        x: 2.86,
        yOffset: 0.758,
        z: 13.55,
        standX: 1.5,
        standZ: 13.45,
      },
      {
        id: 'letter_f3_uncle_clue',
        floor: 3,
        kind: 'letter',
        label: 'Danh thiếp Chú Ba Thầy Bùa & Lời dặn Sân Thượng',
        roomId: 'phong-hoc-dev-3',
        x: 4.45,
        yOffset: 0.758,
        z: 9.68,
        standX: 3.65,
        standZ: 9.95,
      },
      {
        id: 'talisman_seal',
        floor: 3,
        kind: 'talisman',
        label: 'Lá Bùa Cổ Trấn Quỷ (Giấu kín trong Kho mở sau Tầng 3)',
        roomId: 'sanh-sau-kho-mo-t3',
        x: 0.42,
        yOffset: 0.83,
        z: 0.65,
        standX: 0.88,
        standZ: 1.02,
      },
      {
        id: 'battery_f3_back',
        floor: 3,
        kind: 'battery',
        label: 'Pin dự phòng (Kho mở T3)',
        roomId: 'sanh-sau-kho-mo-t3',
        x: 1.72,
        yOffset: 0.778,
        z: 3.18,
        standX: 0.85,
        standZ: 3.1,
      },
      {
        id: 'battery_f3_dev',
        floor: 3,
        kind: 'battery',
        label: 'Pin dự phòng (Phòng Dev 3)',
        roomId: 'phong-hoc-dev-3',
        x: 3.9,
        yOffset: 0.806,
        z: 10.85,
        standX: 2.45,
        standZ: 10.45,
      },
      {
        id: 'badge_nguyetque',
        floor: 3,
        kind: 'badge',
        label: 'Thẻ nhân viên rơi cạnh tủ Server (Nguyệt Quế)',
        roomId: 'phong-hoc-dev-3',
        x: 1.9,
        yOffset: 0.006,
        z: 9.8,
        standX: 1.9,
        standZ: 9.8,
        employeeId: 'nguyetque',
      },
      {
        id: 'badge_lanh',
        floor: 3,
        kind: 'badge',
        label: 'Thẻ nhân viên gần tủ xám (Phượng Lành)',
        roomId: 'sanh-sau-kho-mo-t3',
        x: 3.65,
        yOffset: 0.006,
        z: 3.55,
        standX: 3.65,
        standZ: 3.55,
        employeeId: 'lanh',
      },
    ],
    patrolPoints: [
      { id: 'p3_back_west', floor: 3, x: 0.85, z: 1.8 },
      { id: 'p3_back_east', floor: 3, x: 3.65, z: 3.5 },
      { id: 'p3_corr_mid', floor: 3, x: 0.78, z: 8.6 },
      { id: 'p3_corr_south', floor: 3, x: 0.78, z: 10.5 },
      { id: 'p3_dev3_mid', floor: 3, x: 1.95, z: 8.4, isDeskWork: true, lookYaw: -Math.PI / 2 },
      { id: 'p3_dev3_south', floor: 3, x: 2.15, z: 10.2 },
      { id: 'p3_front_west', floor: 3, x: 1.35, z: 13.4, isDeskWork: true, lookYaw: Math.PI / 2 },
      { id: 'p3_front_east', floor: 3, x: 1.45, z: 14.5 },
    ],
    safeZones: [{ id: 'safe_f3_landing', floor: 3, minX: 0.0, maxX: 1.2, minZ: 4.55, maxZ: 6.55 }],
    triggerZones: [
      { id: 'zone_f3_corridor', floor: 3, minX: 0.05, maxX: 1.2, minZ: 7.2, maxZ: 11.2 },
      { id: 'zone_f3_server', floor: 3, minX: 1.3, maxX: 4.9, minZ: 7.2, maxZ: 11.2 },
      { id: 'zone_f3_front_office', floor: 3, minX: 0.2, maxX: 4.8, minZ: 11.5, maxZ: 15.4 },
    ],
    stairLinks: [
      {
        id: 'stair_3_to_roof',
        fromFloor: 3,
        toFloor: 4,
        minX: 0.9,
        maxX: 1.5,
        minZ: 5.9,
        maxZ: 7.05,
        gatedByDoorId: 'door_f3_rooftop_gate',
      },
    ],
  },

  // -------------------------------------------------------------------------
  // FLOOR 4 (Sân Thượng — Rượt đuổi cuối, 2 chướng ngại, Thang thoát hiểm)
  // -------------------------------------------------------------------------
  4: {
    floor: 4,
    slug: 'san-thuong',
    elevationY: 10.2,
    minX: 0.0,
    maxX: 5.0,
    minZ: 0.0,
    maxZ: 15.6,
    checkpointSpawn: { x: 0.62, z: 4.9, yaw: Math.PI },
    colliders: [
      { id: 'f4_west', minX: -0.25, maxX: 0.04, minZ: -0.2, maxZ: 15.8, height: 3.5, blocksVision: true },
      { id: 'f4_east', minX: 4.96, maxX: 5.25, minZ: -0.2, maxZ: 15.8, height: 3.5, blocksVision: true },
      { id: 'f4_north', minX: -0.25, maxX: 5.25, minZ: -0.25, maxZ: 0.06, height: 3.5, blocksVision: true },
      { id: 'f4_south', minX: -0.25, maxX: 5.25, minZ: 15.54, maxZ: 15.85, height: 3.5, blocksVision: true },
      // Real penthouse stair box, terracotta back pots & east shade screen (100% faithful to manifest.json!)
      { id: 'f4_pent_box', minX: 1.12, maxX: 5.0, minZ: 4.14, maxZ: 7.18, height: 2.2, blocksVision: true },
      { id: 'f4_pots', minX: 0.28, maxX: 0.9, minZ: 0.96, maxZ: 2.34, height: 1.1, blocksVision: false },
      { id: 'f4_shade_e', minX: 4.82, maxX: 5.0, minZ: 0.06, maxZ: 4.44, height: 3.0, blocksVision: true },
    ],
    doors: [
      {
        id: 'door_f4_rooftop_inox',
        floor: 4,
        label: 'Cửa Inox Sân Thượng',
        x: 1.13,
        z: 4.92,
        minX: 1.08,
        maxX: 1.24,
        minZ: 4.35,
        maxZ: 5.5,
        pivot: [1.125, 10.205, 5.475],
        leafWidth: 1.02,
        leafHeight: 1.75,
        closedAngle: 0.0,
        openAngle: 2.25,
        lockKind: 'none',
        boltable: true,
        startsOpen: true,
        tourDoorIds: ['rooftop-inox-door'],
      },
    ],
    hideSpots: [],
    interactables: [
      {
        id: 'rooftop_escape',
        floor: 4,
        kind: 'neighbor_jump',
        label: 'Lan can Tây Sân Thượng — Nhảy qua sân thượng Nhà Hàng Xóm cầu cứu!',
        roomId: 'san-thuong-chinh',
        x: 0.14,
        yOffset: 0.94,
        z: 10.85,
        standX: 0.68,
        standZ: 10.85,
      },
    ],
    patrolPoints: [
      { id: 'p4_pent_exit', floor: 4, x: 0.62, z: 5.0 },
      { id: 'p4_mid_west', floor: 4, x: 0.68, z: 7.6 },
      { id: 'p4_center_roof', floor: 4, x: 2.35, z: 9.6 },
      { id: 'p4_west_parapet', floor: 4, x: 0.68, z: 10.85 },
      { id: 'p4_front_roof', floor: 4, x: 2.5, z: 13.8 },
    ],
    safeZones: [],
    triggerZones: [{ id: 'zone_f4_chase_start', floor: 4, minX: 0.05, maxX: 4.9, minZ: 7.1, maxZ: 15.3 }],
    stairLinks: [],
  },
};

export interface HorrorRoomZoneDef {
  id: string;
  floor: HorrorFloor;
  labelVi: string;
  doorId: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  demonSpawnX: number;
  demonSpawnZ: number;
  /** Point directly outside this room's door where the Red-Eyed Demon stands when pounding the bolted door. */
  doorOutsideX: number;
  doorOutsideZ: number;
}

export const HORROR_F2_ROOMS: readonly HorrorRoomZoneDef[] = [
  {
    id: 'f2_empty',
    floor: 2,
    labelVi: 'Phòng trống Tầng 2',
    doorId: 'door_f2_empty',
    minX: 0.0,
    maxX: 5.0,
    minZ: 0.0,
    maxZ: 4.28,
    demonSpawnX: 2.45,
    demonSpawnZ: 2.05,
    doorOutsideX: 0.65,
    doorOutsideZ: 4.82,
  },
  {
    id: 'f2_wc2',
    floor: 2,
    labelVi: 'Nhà vệ sinh Tầng 2',
    doorId: 'door_f2_wc2',
    minX: 1.36,
    maxX: 5.0,
    minZ: 7.12,
    maxZ: 9.06,
    demonSpawnX: 2.35,
    demonSpawnZ: 8.35,
    doorOutsideX: 0.78,
    doorOutsideZ: 8.43,
  },
  {
    id: 'f2_classroom',
    floor: 2,
    labelVi: 'Phòng học Tầng 2',
    doorId: 'door_f2_classroom',
    minX: 0.0,
    maxX: 5.0,
    minZ: 9.12,
    maxZ: 15.6,
    demonSpawnX: 1.25,
    demonSpawnZ: 10.65,
    doorOutsideX: 0.68,
    doorOutsideZ: 8.55,
  },
] as const;

export const HORROR_F3_ROOMS: readonly HorrorRoomZoneDef[] = [
  {
    id: 'f3_wc3',
    floor: 3,
    labelVi: 'Nhà vệ sinh Tầng 3',
    doorId: 'door_f3_wc3',
    minX: 1.88,
    maxX: 5.0,
    minZ: 0.0,
    maxZ: 2.2,
    demonSpawnX: 2.6,
    demonSpawnZ: 1.35,
    doorOutsideX: 1.25,
    doorOutsideZ: 1.59,
  },
  {
    id: 'f3_dev3',
    floor: 3,
    labelVi: 'Phòng Server / Dev 3',
    doorId: 'door_f3_dev3',
    minX: 1.3,
    maxX: 5.0,
    minZ: 7.1,
    maxZ: 11.34,
    demonSpawnX: 2.25,
    demonSpawnZ: 8.8,
    doorOutsideX: 0.72,
    doorOutsideZ: 7.69,
  },
  {
    id: 'f3_front',
    floor: 3,
    labelVi: 'Phòng Giám đốc & Kế toán',
    doorId: 'door_f3_front',
    minX: 0.0,
    maxX: 5.0,
    minZ: 11.42,
    maxZ: 15.6,
    demonSpawnX: 1.55,
    demonSpawnZ: 13.4,
    doorOutsideX: 0.63,
    doorOutsideZ: 10.85,
  },
] as const;

export function findHorrorRoomForPoint(floor: HorrorFloor, x: number, z: number): HorrorRoomZoneDef | null {
  const list = floor === 2 ? HORROR_F2_ROOMS : floor === 3 ? HORROR_F3_ROOMS : [];
  for (const r of list) {
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) return r;
  }
  return null;
}

export interface HorrorCornerPeekDef {
  id: string;
  floor: HorrorFloor;
  /** Position where the Red-Eyed Demon peeks its horned head & crimson eyes around the doorway/corner. */
  peekX: number;
  peekZ: number;
  peekYaw: number;
  /** Direction to sprint away into darkness the instant the player spots it! */
  fleeX: number;
  fleeZ: number;
  /** Player proximity trigger box on Floor 1. */
  triggerMinX: number;
  triggerMaxX: number;
  triggerMinZ: number;
  triggerMaxZ: number;
}

export const HORROR_CORNER_PEEKS: readonly HorrorCornerPeekDef[] = [
  {
    // Player is in South SIED Lounge/Entrance -> Ghost watches silently from far north Stairwell Doorway (5.0-8.2m away),
    // then bolts straight north deeper down the stairwell corridor behind the partition wall!
    id: 'peek_f1_sied_door',
    floor: 1,
    peekX: 0.88,
    peekZ: 6.78,
    peekYaw: 0,
    fleeX: 0.96,
    fleeZ: 4.35,
    triggerMinX: 0.3,
    triggerMaxX: 4.7,
    triggerMinZ: 11.8,
    triggerMaxZ: 14.6,
  },
  {
    // Player is in North SIED near meeting table / doorway -> Ghost watches silently from deep Pantry (5.0-8.3m away),
    // then bolts north-east deep into Pantry cover!
    id: 'peek_f1_pantry_deep',
    floor: 1,
    peekX: 1.05,
    peekZ: 2.35,
    peekYaw: 0,
    fleeX: 2.65,
    fleeZ: 1.15,
    triggerMinX: 0.3,
    triggerMaxX: 2.2,
    triggerMinZ: 7.3,
    triggerMaxZ: 10.6,
  },
  {
    // Player is inside Pantry (e.g. stepping out after flipping breaker) -> Ghost watches silently from far south SIED doorway (5.0-7.4m away),
    // then bolts south-east behind the Z=7.10 partition wall!
    id: 'peek_f1_sied_from_pantry',
    floor: 1,
    peekX: 1.05,
    peekZ: 7.75,
    peekYaw: 0,
    fleeX: 1.65,
    fleeZ: 10.45,
    triggerMinX: 0.85,
    triggerMaxX: 4.1,
    triggerMinZ: 0.4,
    triggerMaxZ: 2.8,
  },
  {
    // Player is near North SIED / Email PC -> Ghost watches silhouetted from far south entrance (5.0-6.8m away),
    // then bolts west behind the solid 3m CNC altar partition!
    id: 'peek_f1_entrance_far',
    floor: 1,
    peekX: 1.75,
    peekZ: 13.95,
    peekYaw: 0,
    fleeX: 0.48,
    fleeZ: 14.35,
    triggerMinX: 1.2,
    triggerMaxX: 4.7,
    triggerMinZ: 7.4,
    triggerMaxZ: 9.0,
  },
] as const;

export interface HorrorMirrorDef {
  id: string;
  floor: HorrorFloor;
  x: number;
  yOffset: number;
  z: number;
  /** World normal pointing OUT from mirror glass toward the player. */
  normalX: number;
  normalZ: number;
  width: number;
  height: number;
}

export const HORROR_MIRRORS: readonly HorrorMirrorDef[] = [
  {
    id: 'mirror_f1_sied',
    floor: 1,
    x: 4.95,
    yOffset: 1.48,
    z: 11.13,
    normalX: -1,
    normalZ: 0,
    width: 0.96,
    height: 1.24,
  },
  {
    id: 'mirror_f2_wc2',
    floor: 2,
    x: 1.98,
    yOffset: 1.45,
    z: 7.2,
    normalX: 0,
    normalZ: 1,
    width: 0.42,
    height: 0.72,
  },
  {
    id: 'mirror_f3_wc3',
    floor: 3,
    x: 2.38,
    yOffset: 1.49,
    z: 0.04,
    normalX: 0,
    normalZ: 1,
    width: 0.46,
    height: 0.72,
  },
] as const;

export interface HorrorPortraitDef {
  id: string;
  floor: HorrorFloor;
  x: number;
  yOffset: number;
  z: number;
  rotY: number;
  width: number;
  height: number;
}

export const HORROR_PORTRAITS: readonly HorrorPortraitDef[] = [
  {
    id: 'portrait_f1_hall',
    floor: 1,
    x: 0.06,
    yOffset: 1.62,
    z: 9.6,
    rotY: Math.PI / 2,
    width: 0.78,
    height: 0.78,
  },
  {
    id: 'portrait_f1_pantry',
    floor: 1,
    x: 0.06,
    yOffset: 1.62,
    z: 2.54,
    rotY: Math.PI / 2,
    width: 0.72,
    height: 0.72,
  },
  {
    id: 'portrait_f2_corr',
    floor: 2,
    x: 0.06,
    yOffset: 1.62,
    z: 6.2,
    rotY: Math.PI / 2,
    width: 0.74,
    height: 0.74,
  },
  {
    id: 'portrait_f3_exec',
    floor: 3,
    x: 4.92,
    yOffset: 1.68,
    z: 13.5,
    rotY: -Math.PI / 2,
    width: 0.82,
    height: 0.82,
  },
] as const;

export const HORROR_ALL_DOORS: readonly HorrorDoorDef[] = [
  ...HORROR_FLOORS[1].doors,
  ...HORROR_FLOORS[2].doors,
  ...HORROR_FLOORS[3].doors,
  ...HORROR_FLOORS[4].doors,
];

export const HORROR_ALL_HIDE_SPOTS: readonly HorrorHideSpotDef[] = [
  ...HORROR_FLOORS[1].hideSpots,
  ...HORROR_FLOORS[2].hideSpots,
  ...HORROR_FLOORS[3].hideSpots,
  ...HORROR_FLOORS[4].hideSpots,
];

export const HORROR_ALL_INTERACTABLES: readonly HorrorInteractableDef[] = [
  ...HORROR_FLOORS[1].interactables,
  ...HORROR_FLOORS[2].interactables,
  ...HORROR_FLOORS[3].interactables,
  ...HORROR_FLOORS[4].interactables,
];

export function getHorrorDoor(id: string): HorrorDoorDef | undefined {
  return HORROR_ALL_DOORS.find((d) => d.id === id);
}

export function getHorrorHideSpot(id: string): HorrorHideSpotDef | undefined {
  return HORROR_ALL_HIDE_SPOTS.find((h) => h.id === id);
}

export function getHorrorInteractable(id: string): HorrorInteractableDef | undefined {
  return HORROR_ALL_INTERACTABLES.find((i) => i.id === id);
}

/**
 * Deterministic one-shot gaze-dwell step for mirrors & framed portraits:
 * - Already triggered -> stays spent forever for the current run (`triggered: false`, `dwellSec: 0`).
 * - Looking directly at target -> accumulates `dtSec` until `>= thresholdSec`, then fires ONCE (`triggered: true`).
 * - Looking away before threshold -> decays smoothly at `decayPerSec` so brief glances never misfire.
 */
export function stepOneShotGazeTrigger(params: {
  looking: boolean;
  alreadyTriggered: boolean;
  dwellSec: number;
  dtSec: number;
  thresholdSec: number;
  decayPerSec?: number;
}): { nextDwellSec: number; triggered: boolean } {
  if (params.alreadyTriggered) {
    return { nextDwellSec: 0, triggered: false };
  }
  const dt = Math.max(0, params.dtSec);
  if (params.looking) {
    const next = params.dwellSec + dt;
    if (next >= params.thresholdSec) {
      return { nextDwellSec: 0, triggered: true };
    }
    return { nextDwellSec: next, triggered: false };
  }
  const decay = params.decayPerSec ?? HORROR_CONFIG.gazeScares.dwellDecayPerSec;
  return { nextDwellSec: Math.max(0, params.dwellSec - dt * decay), triggered: false };
}

// ---------------------------------------------------------------------------
// 5. Pure Geometry, Walkability, Line of Sight & A* Pathfinding
// ---------------------------------------------------------------------------

function circleOverlapsBox(
  cx: number,
  cz: number,
  radius: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): boolean {
  const closestX = Math.max(minX, Math.min(cx, maxX));
  const closestZ = Math.max(minZ, Math.min(cz, maxZ));
  const dx = cx - closestX;
  const dz = cz - closestZ;
  return dx * dx + dz * dz < radius * radius - 1e-6;
}

export interface WalkableOptions {
  radius?: number;
  crouching?: boolean;
  closedDoorIds?: ReadonlySet<string>;
}

/** Checks if a circle of `radius` at `(x, z)` on `floor` is collision-free. */
export function horrorWalkable(
  floor: HorrorFloor,
  x: number,
  z: number,
  opts: WalkableOptions = {},
): boolean {
  const layout = HORROR_FLOORS[floor];
  const r = opts.radius ?? HORROR_CONFIG.player.radius;
  if (x - r < layout.minX - 0.01 || x + r > layout.maxX + 0.01) return false;
  if (z - r < layout.minZ - 0.01 || z + r > layout.maxZ + 0.01) return false;

  for (const box of layout.colliders) {
    if (opts.crouching && box.crouchPassable) continue;
    if (circleOverlapsBox(x, z, r, box.minX, box.maxX, box.minZ, box.maxZ)) {
      return false;
    }
  }
  if (opts.closedDoorIds && opts.closedDoorIds.size > 0) {
    for (const door of layout.doors) {
      if (!opts.closedDoorIds.has(door.id)) continue;
      if (circleOverlapsBox(x, z, r, door.minX, door.maxX, door.minZ, door.maxZ)) {
        return false;
      }
    }
  }
  return true;
}

/** Checks if `(x, z)` lies inside a safe zone on `floor` where monsters cannot enter or catch. */
export function horrorInSafeZone(floor: HorrorFloor, x: number, z: number): boolean {
  const layout = HORROR_FLOORS[floor];
  for (const s of layout.safeZones) {
    if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ) return true;
  }
  return false;
}

/** Segment vs 2D AABB slab intersection test (`t in [0, 1]`). */
function segmentIntersectsBox2D(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): boolean {
  const dx = x1 - x0;
  const dz = z1 - z0;
  let tmin = 0;
  let tmax = 1;

  if (Math.abs(dx) < 1e-8) {
    if (x0 < minX || x0 > maxX) return false;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - x0) * inv;
    let t2 = (maxX - x0) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }

  if (Math.abs(dz) < 1e-8) {
    if (z0 < minZ || z0 > maxZ) return false;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - z0) * inv;
    let t2 = (maxZ - z0) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }
  return true;
}

export interface LineOfSightOptions {
  /** If true, low furniture (`height >= 0.72m`, like desks/sofas) also breaks sight! */
  targetCrouching?: boolean;
  closedDoorIds?: ReadonlySet<string>;
}

/**
 * Checks unobstructed line of sight between `(x0, z0)` and `(x1, z1)` on `floor`.
 * Tall walls always block; when `targetCrouching` is true, office desks & sofas (`height >= 0.72m`)
 * also shield the player from monster sight (Section 7.4).
 */
export function horrorLineOfSight(
  floor: HorrorFloor,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  opts: LineOfSightOptions = {},
): boolean {
  const layout = HORROR_FLOORS[floor];
  for (const box of layout.colliders) {
    const blocks = box.blocksVision || (opts.targetCrouching === true && box.height >= 0.72);
    if (!blocks) continue;
    if (segmentIntersectsBox2D(x0, z0, x1, z1, box.minX, box.maxX, box.minZ, box.maxZ)) {
      return false;
    }
  }
  if (opts.closedDoorIds && opts.closedDoorIds.size > 0) {
    for (const door of layout.doors) {
      if (!opts.closedDoorIds.has(door.id)) continue;
      if (segmentIntersectsBox2D(x0, z0, x1, z1, door.minX, door.maxX, door.minZ, door.maxZ)) {
        return false;
      }
    }
  }
  return true;
}

const NAV_CELL = 0.32;

export interface PathOptions {
  radius?: number;
  crouching?: boolean;
  closedDoorIds?: ReadonlySet<string>;
  /** When true (monster navigation), closed unlocked doors are traversable at higher step cost. */
  allowClosedDoors?: boolean;
  /** When true (monster navigation), avoids safe zones. */
  avoidSafeZones?: boolean;
}

/**
 * Deterministic 8-directional A* pathfinder over the real VietProDev building floorplan.
 * Returns world waypoints `[{ x, z }, ...]` from start to goal, or `[]` if unreachable.
 */
export function horrorPath(
  floor: HorrorFloor,
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number,
  opts: PathOptions = {},
): Array<{ x: number; z: number }> {
  const layout = HORROR_FLOORS[floor];
  const cols = Math.ceil((layout.maxX - layout.minX) / NAV_CELL);
  const rows = Math.ceil((layout.maxZ - layout.minZ) / NAV_CELL);
  const radius = opts.radius ?? 0.2;
  const closedSet = opts.allowClosedDoors ? undefined : opts.closedDoorIds;

  const toGrid = (wx: number, wz: number): [number, number] => [
    Math.max(0, Math.min(cols - 1, Math.floor((wx - layout.minX) / NAV_CELL))),
    Math.max(0, Math.min(rows - 1, Math.floor((wz - layout.minZ) / NAV_CELL))),
  ];
  const toWorld = (gx: number, gz: number): { x: number; z: number } => ({
    x: layout.minX + (gx + 0.5) * NAV_CELL,
    z: layout.minZ + (gz + 0.5) * NAV_CELL,
  });

  const walkableCell = (gx: number, gz: number): boolean => {
    if (gx < 0 || gx >= cols || gz < 0 || gz >= rows) return false;
    const w = toWorld(gx, gz);
    if (opts.avoidSafeZones && horrorInSafeZone(floor, w.x, w.z)) return false;
    return horrorWalkable(floor, w.x, w.z, {
      radius,
      crouching: opts.crouching ?? true,
      closedDoorIds: closedSet,
    });
  };

  const snapNearestWalkable = (rawGx: number, rawGz: number): [number, number] | null => {
    if (walkableCell(rawGx, rawGz)) return [rawGx, rawGz];
    for (let ring = 1; ring <= 4; ring++) {
      for (let dz = -ring; dz <= ring; dz++) {
        for (let dx = -ring; dx <= ring; dx++) {
          if (Math.abs(dx) !== ring && Math.abs(dz) !== ring) continue;
          if (walkableCell(rawGx + dx, rawGz + dz)) return [rawGx + dx, rawGz + dz];
        }
      }
    }
    return null;
  };

  const startCell = snapNearestWalkable(...toGrid(startX, startZ));
  const goalCell = snapNearestWalkable(...toGrid(goalX, goalZ));
  if (!startCell || !goalCell) return [];

  const key = (gx: number, gz: number) => gz * cols + gx;
  const startKey = key(startCell[0], startCell[1]);
  const goalKey = key(goalCell[0], goalCell[1]);
  if (startKey === goalKey) return [{ x: goalX, z: goalZ }];

  const total = cols * rows;
  const gScore = new Float32Array(total).fill(Infinity);
  const fScore = new Float32Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const open: number[] = [startKey];

  const heur = (gx: number, gz: number) => Math.hypot(gx - goalCell[0], gz - goalCell[1]);
  gScore[startKey] = 0;
  fScore[startKey] = heur(startCell[0], startCell[1]);

  const dirs: ReadonlyArray<readonly [number, number, number]> = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, 1.414],
    [-1, 1, 1.414],
    [1, -1, 1.414],
    [-1, -1, 1.414],
  ];

  while (open.length > 0) {
    let bestIdx = 0;
    let bestF = fScore[open[0]!]!;
    for (let i = 1; i < open.length; i++) {
      const f = fScore[open[i]!]!;
      if (f < bestF) {
        bestF = f;
        bestIdx = i;
      }
    }
    const curr = open[bestIdx]!;
    open.splice(bestIdx, 1);
    if (curr === goalKey) {
      const rev: Array<{ x: number; z: number }> = [{ x: goalX, z: goalZ }];
      let k = curr;
      while (cameFrom[k] !== -1 && cameFrom[k] !== startKey) {
        k = cameFrom[k]!;
        const gx = k % cols;
        const gz = Math.floor(k / cols);
        rev.push(toWorld(gx, gz));
      }
      rev.reverse();
      return rev;
    }
    if (closed[curr]) continue;
    closed[curr] = 1;

    const cx = curr % cols;
    const cz = Math.floor(curr / cols);
    for (const [dx, dz, cost] of dirs) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (!walkableCell(nx, nz)) continue;
      // Prevent corner cutting on diagonals
      if (dx !== 0 && dz !== 0 && (!walkableCell(cx + dx, cz) || !walkableCell(cx, cz + dz))) {
        continue;
      }
      const nk = key(nx, nz);
      if (closed[nk]) continue;
      let stepCost = cost;
      if (opts.allowClosedDoors && opts.closedDoorIds && opts.closedDoorIds.size > 0) {
        const nw = toWorld(nx, nz);
        for (const door of layout.doors) {
          if (
            opts.closedDoorIds.has(door.id) &&
            circleOverlapsBox(nw.x, nw.z, radius, door.minX, door.maxX, door.minZ, door.maxZ)
          ) {
            stepCost +=
              door.lockKind === 'permanent' ||
              door.lockKind === 'stair_key' ||
              door.lockKind === 'floor2_keypad' ||
              door.lockKind === 'rooftop_keypad' ||
              door.lockKind === 'rooftop_breakers'
                ? 999
                : 4;
          }
        }
      }
      if (stepCost >= 999) continue;
      const candG = gScore[curr]! + stepCost;
      if (candG < gScore[nk]!) {
        cameFrom[nk] = curr;
        gScore[nk] = candG;
        fScore[nk] = candG + heur(nx, nz);
        if (!open.includes(nk)) open.push(nk);
      }
    }
  }
  return [];
}

// ---------------------------------------------------------------------------
// 6. Deterministic Seeded Puzzle Generator (Server-Authoritative!)
// ---------------------------------------------------------------------------

/** Mulberry32 deterministic PRNG so same seed produces identical puzzles & scare rolls. */
export function createHorrorRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type F1StashReward = 'stair_key' | 'battery' | 'lore_note' | 'empty';

export interface HorrorPuzzleSolution {
  seed: number;
  /** Which of the 3 Floor-1 monitors contains the SEV-1 email pointing to the key. */
  f1ClueMonitorId: string;
  /** Which of the 6 Floor-1 stashes holds the stairwell key. */
  f1KeyStashId: string;
  /** Contents of all 6 Floor-1 stashes. */
  f1StashContents: Record<string, F1StashReward>;
  /** Floor 2/3 clue values. */
  clockHour: number; // 1..9
  calendarDay: number; // 10..29 (ones digit is the code digit)
  phoneExtension: string; // e.g. '304' (bold digit is at boldIndex)
  phoneDigit: number;
  serverErrorCode: string; // e.g. 'SEV1-ERR-847' (last digit is serverDigit)
  serverDigit: number;
  /** Digit values mapped by clue kind. */
  digitsByClue: Record<HorrorClueKind, number>;
  /** Shuffled order of the 4 clues forming the 4-digit rooftop keypad code. */
  codeOrder: readonly [HorrorClueKind, HorrorClueKind, HorrorClueKind, HorrorClueKind];
  /** Authoritative 4-digit rooftop code (NEVER sent to client!). */
  rooftopCode: string;
  /** Which twin ('A' left or 'B' right) exhibits the obvious uncanny anomalies during the Floor 2 Doppelgänger trial! */
  f2FakeTwinSide: HorrorDoppelgangerTwinSide;
  /** Selected incident from COMPANY_INCIDENTS for server log flavor. */
  incidentTitle: string;
  incidentSymptom: string;
}

const F1_MONITOR_IDS = ['monitor_f1_meeting', 'monitor_f1_east', 'monitor_f1_pantry'] as const;
const F1_STASH_IDS = [
  'stash_f1_desk_drawer',
  'stash_f1_reception',
  'stash_f1_fridge',
  'stash_f1_printer',
  'stash_f1_shelf',
  'stash_f1_wc1_nook',
] as const;

export const F1_STASH_HINT_TEXT: Record<string, string> = {
  stash_f1_desk_drawer: 'ngăn kéo bàn họp ở phòng tiếp khách SIED',
  stash_f1_reception: 'kệ nhỏ ngay sau tủ lễ tân gần bàn thờ Ông Địa',
  stash_f1_fridge: 'ngăn mát tủ lạnh trong khu Pantry phía sau',
  stash_f1_printer: 'khay giấy máy in đặt trên bàn bếp khu Pantry',
  stash_f1_shelf: 'kệ gỗ kho sau gần cửa hậu kính xanh',
  stash_f1_wc1_nook: 'góc kệ tối sát cửa kính mờ WC 1 dưới gầm cầu thang',
};

/**
 * Generates a complete, always-solvable horror run puzzle from `seed`.
 * Called ONLY on the server; client never receives `rooftopCode` or `f1KeyStashId`.
 */
export function rollHorrorPuzzle(seed: number): HorrorPuzzleSolution {
  const rng = createHorrorRng(seed);
  const pickInt = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1));

  const f1ClueMonitorId = F1_MONITOR_IDS[pickInt(0, F1_MONITOR_IDS.length - 1)]!;
  const shuffledStashes = [...F1_STASH_IDS];
  for (let i = shuffledStashes.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffledStashes[i], shuffledStashes[j]] = [shuffledStashes[j]!, shuffledStashes[i]!];
  }

  const f1KeyStashId = shuffledStashes[0]!;
  const f1StashContents: Record<string, F1StashReward> = {
    [shuffledStashes[0]!]: 'stair_key',
    [shuffledStashes[1]!]: 'battery',
    [shuffledStashes[2]!]: 'battery',
    [shuffledStashes[3]!]: 'battery',
    [shuffledStashes[4]!]: 'lore_note',
    [shuffledStashes[5]!]: 'empty',
  };

  const clockHour = pickInt(1, 9);
  const calendarTens = pickInt(1, 2);
  const calendarOnes = pickInt(0, 9);
  const calendarDay = calendarTens * 10 + calendarOnes;
  const phoneDigit = pickInt(0, 9);
  const phonePrefix = pickInt(10, 49);
  const phoneExtension = `${phonePrefix}${phoneDigit}`;
  const serverDigit = pickInt(0, 9);
  const serverErrPrefix = pickInt(50, 99);
  const serverErrorCode = `SEV1-ERR-${serverErrPrefix}${serverDigit}`;

  const digitsByClue: Record<HorrorClueKind, number> = {
    clock: clockHour,
    calendar: calendarOnes,
    phoneExt: phoneDigit,
    serverLog: serverDigit,
  };

  const order: HorrorClueKind[] = ['clock', 'calendar', 'phoneExt', 'serverLog'];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const codeOrder: [HorrorClueKind, HorrorClueKind, HorrorClueKind, HorrorClueKind] = [
    order[0]!,
    order[1]!,
    order[2]!,
    order[3]!,
  ];
  const rooftopCode = codeOrder.map((k) => String(digitsByClue[k])).join('');
  const f2FakeTwinSide: HorrorDoppelgangerTwinSide = rng() < 0.5 ? 'A' : 'B';

  const incident =
    HORROR_SERVER_INCIDENT_LOGS[pickInt(0, HORROR_SERVER_INCIDENT_LOGS.length - 1)] ??
    HORROR_SERVER_INCIDENT_LOGS[0]!;

  return {
    seed,
    f1ClueMonitorId,
    f1KeyStashId,
    f1StashContents,
    clockHour,
    calendarDay,
    phoneExtension,
    phoneDigit,
    serverErrorCode,
    serverDigit,
    digitsByClue,
    codeOrder,
    rooftopCode,
    f2FakeTwinSide,
    incidentTitle: incident.title,
    incidentSymptom: incident.symptom,
  };
}

// ---------------------------------------------------------------------------
// 7. Shared Realtime Snapshot & Protocol Types (Client <-> HorrorRoom <-> API)
// ---------------------------------------------------------------------------

export interface HorrorMonsterSnapshot {
  visible: boolean;
  floor: HorrorFloor;
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: HorrorMonsterState;
  speed: number;
  enraged?: boolean;
}

export interface HorrorStatueSnapshot {
  active: boolean;
  floor: HorrorFloor;
  x: number;
  y: number;
  z: number;
  yaw: number;
  frozen: boolean;
}

export interface HorrorDoorState {
  id: string;
  open: boolean;
  locked: boolean;
  bolted?: boolean;
  poundingUntilMs?: number;
}

export type HorrorCompassState = 'CALM' | 'WARNING' | 'HUNTING' | 'POUNDING' | 'INTERFERENCE';

export type HorrorDoppelgangerTwinSide = 'A' | 'B';

export type HorrorDoppelgangerStage =
  'IDLE' | 'OBSERVING_ONE' | 'SMS_RECEIVED' | 'CUTSCENE' | 'INVESTIGATING' | 'TWIST_REVEAL' | 'RESOLVED';

export interface HorrorDoppelgangerSnapshot {
  stage: HorrorDoppelgangerStage;
  /** Milliseconds elapsed inside the current stage (drives synchronized cutscene, animations & twist morph!). */
  stageElapsedMs: number;
  /** Which twin displays the repeating uncanny behavioral tells (plot twist: BOTH are the Demon!). */
  apparentFakeSide: HorrorDoppelgangerTwinSide;
  /** Number of wrong guesses made so far (used for eerie feedback). */
  wrongGuesses: number;
}

export interface HorrorCompassSnapshot {
  state: HorrorCompassState;
  targetRoomId: string | null;
  targetRoomLabel: string | null;
  targetX: number;
  targetZ: number;
  countdownMs: number;
  poundingDoorId: string | null;
}

export interface HorrorNotebookEntry {
  id: string;
  title: string;
  category: 'email' | 'clue' | 'badge' | 'note';
  body: string;
  /** Optional visual clue rendering metadata (e.g., clock hour, calendar day). */
  meta?: Record<string, string | number>;
}

export interface HorrorTeammateSnapshot {
  sessionId: string;
  userId: string;
  displayName: string;
  colorHex: string;
  isHost: boolean;
  ready: boolean;
  floor: HorrorFloor;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  sprinting: boolean;
  playerState: HorrorPlayerState;
  hasFlashlight: boolean;
  flashlightOn: boolean;
  hidingSpotId: string | null;
  downedRemainingMs: number;
  reviveProgress: number; // 0..1
  escaped: boolean;
}

export interface HorrorQuickPing {
  id: string;
  fromSessionId: string;
  fromName: string;
  colorHex: string;
  kind: HorrorQuickChatKind;
  text: string;
  floor: HorrorFloor;
  x: number;
  y: number;
  z: number;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface HorrorOpenLobbyInfo {
  lobbyCode: string;
  roomKey: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  createdAt: string;
}

export interface HorrorSnapshot {
  runId: string;
  seed: number;
  phase: HorrorPhase;
  floor: HorrorFloor;
  playerState: HorrorPlayerState;
  mySessionId: string;
  lobby: {
    mode: 'solo' | 'coop';
    lobbyCode: string | null;
    hostSessionId: string;
    maxPlayers: number;
    playerCount: number;
    isCoop: boolean;
    canPauseWorld: boolean;
    partyId?: string | null;
  };
  player: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    staminaRatio: number; // 0..1
    staminaExhausted: boolean;
    hasFlashlight: boolean;
    flashlightOn: boolean;
    batteryRatio: number; // 0..1
    spareBatteries: number;
    hasStairKey: boolean;
    hasFloor2Key?: boolean;
    hasCompass?: boolean;
    hasTalisman?: boolean;
    hidingSpotId: string | null;
    safeUntilMs: number;
    downedRemainingMs: number;
    reviveProgress: number;
    revivingTargetSessionId: string | null;
    ready: boolean;
  };
  progress: {
    breakerOn: boolean;
    f1StairUnlocked: boolean;
    f2StairUnlocked?: boolean;
    rooftopUnlocked: boolean;
    roofChaseStarted: boolean;
    roofDoorBolted?: boolean;
    roofDoorPoundRemainingMs?: number;
    cursedServersDown?: string[];
    cursedServersTotal?: number;
    serverRepaired?: boolean;
    lettersFound?: number;
    lettersTotal?: number;
    uncleCallActive?: boolean;
    uncleCallReceived?: boolean;
    sealDescentActive?: boolean;
    sealingClimaxActive?: boolean;
    demonSealed?: boolean;
    redSurgeState?: 'NONE' | 'WARNING' | 'ACTIVE';
    redSurgeRemainingMs?: number;
    caughtCount: number;
    elapsedMs: number;
    paused: boolean;
    pauseRemainingMs: number;
    blackoutActive: boolean;
    phoneRinging: boolean;
    keypadLockoutRemainingMs: number;
    keypadWrongAttempts: number;
    objectiveVi: string;
  };
  doors: HorrorDoorState[];
  collectedIds: string[];
  searchedStashIds: string[];
  occupiedHideSpotIds: string[];
  sharedNotebook: HorrorNotebookEntry[];
  teammates: HorrorTeammateSnapshot[];
  pings: HorrorQuickPing[];
  monster: HorrorMonsterSnapshot;
  statue: HorrorStatueSnapshot;
  compass?: HorrorCompassSnapshot;
  doppelganger?: HorrorDoppelgangerSnapshot;
}

export interface HorrorScareEvent {
  scareId: string;
  tier: ScareTier;
  floor: HorrorFloor;
  x?: number;
  z?: number;
  durationMs?: number;
  detail?: string;
}

export interface HorrorCompleteSummary {
  runId: string;
  ending?: HorrorEndingKind;
  clearMs: number;
  caughtCount: number;
  partySize: number;
  coinAwarded: number;
  fameAwarded: number;
  speedBonusCoin: number;
  noCatchBonusCoin: number;
  coopBonusCoin: number;
  sealBonusCoin?: number;
  overDailyCap: boolean;
  firstClearUnlocked: boolean;
  unlockedTitle: string | null;
  grantedItemId: string | null;
  grantedItemName: string | null;
  flaggedImpossibleSpeed: boolean;
  rankAllTime: number | null;
  rankWeekly: number | null;
}

export interface HorrorLeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  clearMs: number;
  caughtCount: number;
  partySize?: number;
  completedAt: string;
}
