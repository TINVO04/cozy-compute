/**
 * Shared pure-TypeScript types, constants, and runtime validators for
 * "Học Kỳ Thứ 13 — Đêm Khóa Cổng DNTU" (3D Psychological & Vietnamese Folk-Horror Campaign).
 *
 * Covers 100% of the DNTU 3D Campus (13 outdoor zones) and all 6 walkable
 * building interiors (20 rooms, including 2-story Khu G and KTX Khối D).
 */

export type DntuFloorId =
  'khuon-vien-dntu' | 'nt-thu-vien-c' | 'nt-khu-g' | 'nt-nha-f' | 'nt-khu-a' | 'nt-khoi-b' | 'nt-ktx-d';

export type DntuOutdoorZoneId =
  | 'cong-chinh'
  | 'san-nhac-nuoc'
  | 'khu-do-xe'
  | 'san-tennis'
  | 'ho-boi-paradise'
  | 'dai-lo-trung-tam'
  | 'cong-vien-sang-tao'
  | 'trung-tam-tich-hop-g'
  | 'nha-f-cong-nghe'
  | 'khoi-b-thu-vien-c'
  | 'cong-vien-san-khau'
  | 'khu-the-thao-e'
  | 'ky-tuc-xa';

export type DntuInteriorRoomId =
  | 'sanh-thu-vien'
  | 'khu-doc-sach'
  | 'khu-opac-nhom'
  | 'sanh-mot-cua'
  | 'phong-gym-fitness'
  | 'phong-tin-hoc-ke-toan'
  | 'hoi-truong-g'
  | 'hanh-lang-innovation'
  | 'phong-vr-lab'
  | 'khu-in-3d-src'
  | 'phong-dien-tu-smc'
  | 'sanh-hieu-bo-a'
  | 'giang-duong-ly-thuyet'
  | 'phong-hop-quoc-te'
  | 'truong-quay-dntu'
  | 'sanh-khoi-b'
  | 'nha-hang-khach-san'
  | 'buong-phong-5-sao'
  | 'canteen-dntu'
  | 'phong-o-ktx';

export type DntuRoomId = DntuOutdoorZoneId | DntuInteriorRoomId;

export type DntuActId = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type DntuDifficulty = 'standard' | 'nightmare';

export type DntuVisualPreset = 'realistic' | 'ps1';

export type DntuWeatherMood = 'rain_curfew' | 'red_storm' | 'dawn_epilogue';

export type DntuEndingId = 'burn_ledger' | 'late_bell' | 'proctor_13';

export type DntuQuestId =
  | 'q01_gate_radio'
  | 'q02_parking_uv'
  | 'q03_khu_a_chalkboard'
  | 'q04_stage_card'
  | 'q05_library_dewey'
  | 'q06_library_opac'
  | 'q07_khu_g_ai_gate'
  | 'q08_khu_g_gym_mirror'
  | 'q09_khu_g_it_lab'
  | 'q10_nha_f_smc_power'
  | 'q11_nha_f_3d_key'
  | 'q12_nha_f_vr_truth'
  | 'q13_khoi_b_bar_suite'
  | 'q14_ktx_canteen_guard'
  | 'q15_ktx_dorm_curfew'
  | 'q16_khu_a_meeting_safe'
  | 'q17_khu_a_broadcast_storm'
  | 'q18_khu_g_final_hearing';

export type DntuMinigameId =
  | 'mg01_radio_tuner'
  | 'mg02_uv_chalkboard'
  | 'mg03_opac_dewey'
  | 'mg04_ai_gate_bypass'
  | 'mg05_gym_mirror_treadmill'
  | 'mg06_it_code_recovery'
  | 'mg07_smc_plc_power'
  | 'mg08_3d_printer_key'
  | 'mg09_vr_memory_trial'
  | 'mg10_bar_suite_puzzle'
  | 'mg11_ktx_heartbeat_qte'
  | 'mg12_tv_broadcast_mixer';

export type DntuCutsceneId =
  | 'cs01_intro_curfew'
  | 'cs02_gate_slam_pa'
  | 'cs03_meet_khai'
  | 'cs04_lib_blackout'
  | 'cs05_stage_shadow'
  | 'cs06_gym_mirror_step'
  | 'cs07_khu_g_glass_watch'
  | 'cs08_printer_face'
  | 'cs09_vr_flashback_2019'
  | 'cs10_linh_reunion_truth'
  | 'cs11_hotel_bell_banquet'
  | 'cs12_suite_vanity_reveal'
  | 'cs13_ktx_canteen_guard'
  | 'cs14_ktx_dorm_curfew'
  | 'cs15_studio_live_broadcast'
  | 'cs16_campus_storm_chase'
  | 'cs17_auditorium_confrontation'
  | 'cs18_ending_burn_ledger'
  | 'cs19_ending_late_bell'
  | 'cs20_ending_proctor_13';

export type DntuNpcId =
  'npc_khanh_linh' | 'npc_thay_khai' | 'npc_bac_hung' | 'npc_tuan_kiet' | 'npc_minh_anh' | 'npc_co_thao';

export type DntuEntityKind =
  'entity_ngoc_vy' | 'entity_red_proctor' | 'entity_vr_hollow' | 'entity_faceless_guest';

export type DntuItemId =
  | 'item_guard_radio'
  | 'item_uv_lens'
  | 'item_library_pass'
  | 'item_k17_student_card'
  | 'item_temp_ai_badge'
  | 'item_gym_stair_key'
  | 'item_nha_f_override'
  | 'item_broken_master_key'
  | 'item_3d_master_key'
  | 'item_bar_tonic_key'
  | 'item_khu_a_safe_code'
  | 'item_ktx_back_key'
  | 'item_dntu_news_tape_2019'
  | 'item_auditorium_master_pass'
  | 'item_battery_pack'
  | 'item_gate2_bolt_cutter';

export type DntuEvidenceId =
  | 'ev01_opac_deleted_roster'
  | 'ev02_khu_g_ai_logs'
  | 'ev03_vr_experiment_consent'
  | 'ev04_hotel_vip_ledger'
  | 'ev05_ngoc_vy_diary'
  | 'ev06_khai_disciplinary_file';

export interface DntuPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
}

export interface DntuSaveState {
  version: 1;
  difficulty: DntuDifficulty;
  act: DntuActId;
  questId: DntuQuestId;
  floorId: DntuFloorId;
  roomId: DntuRoomId;
  pose: DntuPose;
  inventory: DntuItemId[];
  evidenceIds: DntuEvidenceId[];
  unlockedDoors: string[];
  solvedMinigames: DntuMinigameId[];
  collectedNotes: string[];
  seenCutscenes: DntuCutsceneId[];
  visitedRooms: DntuRoomId[];
  litSpotlights: string[];
  /** Moral/story choices: e.g. trustKhai, savedAllStudents, choseDestroyServer */
  moralFlags: Record<string, boolean>;
  playTimeSec: number;
  caughtCount: number;
  batteryRatio: number;
  uvUnlocked: boolean;
  weatherMood: DntuWeatherMood;
  lastCheckpointLabel: string;
}

export interface DntuSaveSlotSummary {
  slot: 1 | 2 | 3;
  exists: boolean;
  act: DntuActId;
  questId: DntuQuestId;
  questTitle: string;
  floorId: DntuFloorId;
  roomId: DntuRoomId;
  roomDisplayName: string;
  difficulty: DntuDifficulty;
  evidenceCount: number;
  visitedRoomCount: number;
  playTimeSec: number;
  caughtCount: number;
  updatedAt: string;
}

export interface DntuSaveSlotRecord {
  slot: 1 | 2 | 3;
  state: DntuSaveState;
  updatedAt: string;
}

export interface DntuCompletionRecord {
  endingId: DntuEndingId;
  playTimeSec: number;
  caughtCount: number;
  evidenceCount: number;
  coinAwarded: number;
  fameAwarded: number;
  completedAt: string;
}

export interface DntuCampaignOverview {
  saves: DntuSaveSlotSummary[];
  unlockedEndings: DntuEndingId[];
  completions: DntuCompletionRecord[];
  bestPlayTimeSec: number | null;
}

export interface DntuCompleteResponse {
  endingId: DntuEndingId;
  endingTitle: string;
  coinAwarded: number;
  fameAwarded: number;
  rewardTitle: string;
  firstTimeEnding: boolean;
  playTimeSec: number;
  evidenceCount: number;
  caughtCount: number;
  visitedRoomCount: number;
}

export const DNTU_ALL_FLOOR_IDS: readonly DntuFloorId[] = [
  'khuon-vien-dntu',
  'nt-thu-vien-c',
  'nt-khu-g',
  'nt-nha-f',
  'nt-khu-a',
  'nt-khoi-b',
  'nt-ktx-d',
] as const;

export const DNTU_ALL_ROOM_IDS: readonly DntuRoomId[] = [
  // 13 Outdoor zones
  'cong-chinh',
  'san-nhac-nuoc',
  'khu-do-xe',
  'san-tennis',
  'ho-boi-paradise',
  'dai-lo-trung-tam',
  'cong-vien-sang-tao',
  'trung-tam-tich-hop-g',
  'nha-f-cong-nghe',
  'khoi-b-thu-vien-c',
  'cong-vien-san-khau',
  'khu-the-thao-e',
  'ky-tuc-xa',
  // 20 Interior rooms across 6 buildings
  'sanh-thu-vien',
  'khu-doc-sach',
  'khu-opac-nhom',
  'sanh-mot-cua',
  'phong-gym-fitness',
  'phong-tin-hoc-ke-toan',
  'hoi-truong-g',
  'hanh-lang-innovation',
  'phong-vr-lab',
  'khu-in-3d-src',
  'phong-dien-tu-smc',
  'sanh-hieu-bo-a',
  'giang-duong-ly-thuyet',
  'phong-hop-quoc-te',
  'truong-quay-dntu',
  'sanh-khoi-b',
  'nha-hang-khach-san',
  'buong-phong-5-sao',
  'canteen-dntu',
  'phong-o-ktx',
] as const;

export const DNTU_ROOM_TO_FLOOR: Record<DntuRoomId, DntuFloorId> = {
  'cong-chinh': 'khuon-vien-dntu',
  'san-nhac-nuoc': 'khuon-vien-dntu',
  'khu-do-xe': 'khuon-vien-dntu',
  'san-tennis': 'khuon-vien-dntu',
  'ho-boi-paradise': 'khuon-vien-dntu',
  'dai-lo-trung-tam': 'khuon-vien-dntu',
  'cong-vien-sang-tao': 'khuon-vien-dntu',
  'trung-tam-tich-hop-g': 'khuon-vien-dntu',
  'nha-f-cong-nghe': 'khuon-vien-dntu',
  'khoi-b-thu-vien-c': 'khuon-vien-dntu',
  'cong-vien-san-khau': 'khuon-vien-dntu',
  'khu-the-thao-e': 'khuon-vien-dntu',
  'ky-tuc-xa': 'khuon-vien-dntu',
  'sanh-thu-vien': 'nt-thu-vien-c',
  'khu-doc-sach': 'nt-thu-vien-c',
  'khu-opac-nhom': 'nt-thu-vien-c',
  'sanh-mot-cua': 'nt-khu-g',
  'phong-gym-fitness': 'nt-khu-g',
  'phong-tin-hoc-ke-toan': 'nt-khu-g',
  'hoi-truong-g': 'nt-khu-g',
  'hanh-lang-innovation': 'nt-nha-f',
  'phong-vr-lab': 'nt-nha-f',
  'khu-in-3d-src': 'nt-nha-f',
  'phong-dien-tu-smc': 'nt-nha-f',
  'sanh-hieu-bo-a': 'nt-khu-a',
  'giang-duong-ly-thuyet': 'nt-khu-a',
  'phong-hop-quoc-te': 'nt-khu-a',
  'truong-quay-dntu': 'nt-khu-a',
  'sanh-khoi-b': 'nt-khoi-b',
  'nha-hang-khach-san': 'nt-khoi-b',
  'buong-phong-5-sao': 'nt-khoi-b',
  'canteen-dntu': 'nt-ktx-d',
  'phong-o-ktx': 'nt-ktx-d',
};

export const DNTU_ROOM_NAMES_VI: Record<DntuRoomId, string> = {
  'cong-chinh': 'Cổng Chính DNTU · Đường Nguyễn Khuyến',
  'san-nhac-nuoc': 'Khu A · Sân Nhạc Nước',
  'khu-do-xe': 'Khu Đỗ Xe Ô Tô & Xe Máy',
  'san-tennis': 'Sân Tennis & Cổng 2',
  'ho-boi-paradise': 'Hồ Bơi Paradise',
  'dai-lo-trung-tam': 'Đại Lộ Trục Chính DNTU',
  'cong-vien-sang-tao': 'Công Viên Sáng Tạo',
  'trung-tam-tich-hop-g': 'Sân Trước Trung Tâm Tích Hợp (Khu G)',
  'nha-f-cong-nghe': 'Hẻm Cau Vua & Sân Nhà F Công Nghệ',
  'khoi-b-thu-vien-c': 'Quảng Trường Khối B & Thư Viện C',
  'cong-vien-san-khau': 'Công Viên Sân Khấu & Sự Kiện',
  'khu-the-thao-e': 'Sân Bóng Đá Khu Liên Hợp E',
  'ky-tuc-xa': 'Sân Bóng Rổ & Ký Túc Xá (Khối D)',
  'sanh-thu-vien': 'Thư Viện C · Sảnh Đón & Quầy Thủ Thư',
  'khu-doc-sach': 'Thư Viện C · Khu Đọc Sách Mở & Giá Sách',
  'khu-opac-nhom': 'Thư Viện C · Khu Tra Cứu OPAC',
  'sanh-mot-cua': 'Khu G T1 · Sảnh AI & Bộ Phận Một Cửa',
  'phong-gym-fitness': 'Khu G T1 · Phòng GYM & Fitness',
  'phong-tin-hoc-ke-toan': 'Khu G T2 · Phòng Thực Hành Tin Học - Kế Toán',
  'hoi-truong-g': 'Khu G T2 · Hội Trường Trung Tâm Tích Hợp',
  'hanh-lang-innovation': 'Nhà F · Hành Lang Innovation Lab',
  'phong-vr-lab': 'Nhà F · Phòng Thực Tế Ảo VR / AR Lab',
  'khu-in-3d-src': 'Nhà F · Khu Công Nghệ In 3D · CLB SRC',
  'phong-dien-tu-smc': 'Nhà F · Phòng Điện - Điện Tử & SMC',
  'sanh-hieu-bo-a': 'Khu A · Sảnh Hiệu Bộ & Hành Lang',
  'giang-duong-ly-thuyet': 'Khu A · Giảng Đường Lý Thuyết',
  'phong-hop-quoc-te': 'Khu A · Phòng Họp 1 Hợp Tác Quốc Tế',
  'truong-quay-dntu': 'Khu A · Trường Quay DNTU News',
  'sanh-khoi-b': 'Khối B · Sảnh Lễ Tân Khách Sạn 5 Sao',
  'nha-hang-khach-san': 'Khối B · Phòng Thực Hành Nhà Hàng - Bar',
  'buong-phong-5-sao': 'Khối B · Phòng Thực Hành Buồng Phòng 5 Sao',
  'canteen-dntu': 'KTX Khối D T1 · Canteen Sinh Viên',
  'phong-o-ktx': 'KTX Khối D T2 · Phòng Ở Ký Túc Xá',
};
