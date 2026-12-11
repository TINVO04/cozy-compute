/**
 * Authoritative 7-Act / 18-Quest campaign graph, item/evidence catalogs,
 * Metroidvania door locks, completion rewards, and server-side state validators
 * for "Học Kỳ Thứ 13 — Đêm Khóa Cổng DNTU".
 */

import {
  DNTU_ALL_FLOOR_IDS,
  DNTU_ALL_ROOM_IDS,
  DNTU_ROOM_NAMES_VI,
  type DntuActId,
  type DntuCutsceneId,
  type DntuDifficulty,
  type DntuEndingId,
  type DntuEvidenceId,
  type DntuFloorId,
  type DntuItemId,
  type DntuMinigameId,
  type DntuQuestId,
  type DntuRoomId,
  type DntuSaveState,
  type DntuWeatherMood,
} from './types.js';

export interface DntuActDef {
  id: DntuActId;
  roman: string;
  title: string;
  subtitle: string;
  clockLabel: string;
  weatherMood: DntuWeatherMood;
  questIds: readonly DntuQuestId[];
}

export interface DntuQuestDef {
  id: DntuQuestId;
  order: number;
  act: DntuActId;
  title: string;
  objectiveVi: string;
  hintVi: string;
  targetFloorId: DntuFloorId;
  targetRoomId: DntuRoomId;
  /** Rooms visited along this quest's path (used for 100% 33/33 map coverage checks). */
  coveredRooms: readonly DntuRoomId[];
  minigameId?: DntuMinigameId;
  onStartCutscene?: DntuCutsceneId;
  onCompleteCutscene?: DntuCutsceneId;
  grantsItems?: readonly DntuItemId[];
  grantsEvidence?: DntuEvidenceId;
  unlocksDoors?: readonly string[];
  nextQuestId: DntuQuestId | null;
}

export interface DntuItemDef {
  id: DntuItemId;
  name: string;
  shortLabel: string;
  icon: string;
  description: string;
}

export interface DntuEvidenceDef {
  id: DntuEvidenceId;
  index: number;
  title: string;
  locationLabel: string;
  summary: string;
}

export interface DntuDoorLockDef {
  id: string;
  floorId: DntuFloorId;
  label: string;
  lockedHintVi: string;
  requiredItem?: DntuItemId;
  requiredQuestOrder?: number;
  /** World-space barrier box blocking passage until unlocked. */
  bounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
}

export interface DntuEndingDef {
  id: DntuEndingId;
  code: 'A' | 'B' | 'C';
  title: string;
  subtitle: string;
  rewardTitle: string;
  baseCoin: number;
  baseFame: number;
  firstClearBonusCoin: number;
  cutsceneId: DntuCutsceneId;
  epilogueLines: readonly string[];
}

export const DNTU_ACTS: readonly DntuActDef[] = [
  {
    id: 1,
    roman: 'Hồi I',
    title: 'Cổng Khóa Đêm Hạ Nguyên',
    subtitle: '22h30 giỗ 7 năm Rằm Hạ Nguyên — chốt gác không người, mùi nhang chu sa và vết phấn máu Khu A',
    clockLabel: '22:30',
    weatherMood: 'rain_curfew',
    questIds: ['q01_gate_radio', 'q02_parking_uv', 'q03_khu_a_chalkboard'],
  },
  {
    id: 2,
    roman: 'Hồi II',
    title: 'Sổ Khai Tử Không Tên',
    subtitle:
      'Thẻ sinh viên K17-013 vấy chu sa trên sân khấu và bóng áo dài trắng rũ tóc giữa kệ sách Thư Viện C',
    clockLabel: '22:55',
    weatherMood: 'rain_curfew',
    questIds: ['q04_stage_card', 'q05_library_dewey', 'q06_library_opac'],
  },
  {
    id: 3,
    roman: 'Hồi III',
    title: 'Mã Trợ Giảng Bị Chôn Vùi',
    subtitle:
      'Cổng quét mặt Khu G gọi tên người chết, chiếc gương rỉ máu Phòng GYM và nhật ký khóa chốt Tầng 2',
    clockLabel: '23:20',
    weatherMood: 'rain_curfew',
    questIds: ['q07_khu_g_ai_gate', 'q08_khu_g_gym_mirror', 'q09_khu_g_it_lab'],
  },
  {
    id: 4,
    roman: 'Hồi IV',
    title: 'Buồng Cận Tử & Bùa Chu Sa',
    subtitle:
      'Hẻm Cau Vua sặc mùi nhang trầm, máy in mặt nạ người chết và ký ức 23:42 vỡ òa trong buồng VR Nhà F',
    clockLabel: '23:45',
    weatherMood: 'rain_curfew',
    questIds: ['q10_nha_f_smc_power', 'q11_nha_f_3d_key', 'q12_nha_f_vr_truth'],
  },
  {
    id: 5,
    roman: 'Hồi V',
    title: 'Tiệc Chiêu Hồn & Chuông 00h00',
    subtitle:
      'Bàn tiệc 7 khách mặt nạ sứ Khối B, gương cổ Phòng 501 và tiếng thước gỗ điểm danh Tầng 2 KTX Khối D',
    clockLabel: '00:00',
    weatherMood: 'red_storm',
    questIds: ['q13_khoi_b_bar_suite', 'q14_ktx_canteen_guard', 'q15_ktx_dorm_curfew'],
  },
  {
    id: 6,
    roman: 'Hồi VI',
    title: 'Chữ Ký Máu Của Chính Mình',
    subtitle:
      'Mở két sắt Phòng Họp Quốc Tế đối diện tội ác năm 2019, phát sóng băng gốc & thắp 3 cột đèn phá trận',
    clockLabel: '01:15',
    weatherMood: 'red_storm',
    questIds: ['q16_khu_a_meeting_safe', 'q17_khu_a_broadcast_storm'],
  },
  {
    id: 7,
    roman: 'Hồi VII',
    title: 'Lễ Điểm Danh Thứ 13',
    subtitle:
      'Hội Trường Lớn Khu G Tầng 2 — Đối mặt Thầy Khải, vong hồn Lê Ngọc Vy và bản án của kẻ gài chốt sắt',
    clockLabel: '02:00',
    weatherMood: 'red_storm',
    questIds: ['q18_khu_g_final_hearing'],
  },
] as const;

export const DNTU_QUESTS: readonly DntuQuestDef[] = [
  {
    id: 'q01_gate_radio',
    order: 0,
    act: 1,
    title: 'Tiếng Gọi Hồn Trên Tần Số 104.7',
    objectiveVi:
      'Kiểm tra chốt bảo vệ Cổng Chính nồng mùi nhang tàn và xoay tần số bộ đàm bắt tín hiệu cầu cứu của Khánh Linh.',
    hintVi: 'Nhấn [E] tại bàn trực cạnh Cổng Chính (đường Nguyễn Khuyến) để mở máy dò Radio.',
    targetFloorId: 'khuon-vien-dntu',
    targetRoomId: 'cong-chinh',
    coveredRooms: ['cong-chinh'],
    minigameId: 'mg01_radio_tuner',
    onStartCutscene: 'cs01_intro_curfew',
    onCompleteCutscene: 'cs02_gate_slam_pa',
    grantsItems: ['item_guard_radio'],
    nextQuestId: 'q02_parking_uv',
  },
  {
    id: 'q02_parking_uv',
    order: 1,
    act: 1,
    title: 'Đèn Soi Huyết Phù Ở Nhà Xe',
    objectiveVi:
      'Băng qua Sân Nhạc Nước sang Khu Đỗ Xe tối đen tìm hộp dụng cụ bảo vệ chứa Ống kính Đèn UV 380nm soi dấu chu sa.',
    hintVi: 'Rẽ trái từ Sân Nhạc Nước sang Khu Đỗ Xe (phía Tây) tìm hộp đèn UV phát sáng tím.',
    targetFloorId: 'khuon-vien-dntu',
    targetRoomId: 'khu-do-xe',
    coveredRooms: ['san-nhac-nuoc', 'khu-do-xe'],
    grantsItems: ['item_uv_lens'],
    nextQuestId: 'q03_khu_a_chalkboard',
  },
  {
    id: 'q03_khu_a_chalkboard',
    order: 2,
    act: 1,
    title: 'Lời Nguyền Phấn Máu Giảng Đường Khu A',
    objectiveVi:
      'Vào Sảnh Hiệu Bộ Khu A gặp Thầy Vũ Đình Khải, sau đó sang Giảng Đường bật Đèn UV [U] soi nét bùa và lời cầu cứu ẩn trên bảng phấn.',
    hintVi: 'Đứng trước cửa kính cánh Tây Sân Nhạc Nước nhấn [E] để vào Khu A, vào Giảng Đường bên trái.',
    targetFloorId: 'nt-khu-a',
    targetRoomId: 'giang-duong-ly-thuyet',
    coveredRooms: ['sanh-hieu-bo-a', 'giang-duong-ly-thuyet'],
    minigameId: 'mg02_uv_chalkboard',
    onStartCutscene: 'cs03_meet_khai',
    grantsItems: ['item_library_pass'],
    unlocksDoors: ['door_lib_c_entry'],
    nextQuestId: 'q04_stage_card',
  },
  {
    id: 'q04_stage_card',
    order: 3,
    act: 2,
    title: 'Di Vật K17-013 Trên Bục Tế Sân Khấu',
    objectiveVi:
      'Đi dọc Đại Lộ Trục Chính rẽ vào Công Viên Sân Khấu nhặt chiếc thẻ sinh viên vấy chu sa của thủ khoa mồ côi Lê Ngọc Vy (K17-013).',
    hintVi:
      'Ra sân trường, đi dọc Đại Lộ sang bãi cỏ Công Viên Sân Khấu, tiến lên bục thảm đỏ trước màn LED.',
    targetFloorId: 'khuon-vien-dntu',
    targetRoomId: 'cong-vien-san-khau',
    coveredRooms: ['dai-lo-trung-tam', 'khoi-b-thu-vien-c', 'cong-vien-san-khau'],
    onCompleteCutscene: 'cs05_stage_shadow',
    grantsItems: ['item_k17_student_card'],
    nextQuestId: 'q05_library_dewey',
  },
  {
    id: 'q05_library_dewey',
    order: 4,
    act: 2,
    title: 'Ba Lọn Tóc Tết Chỉ Đỏ Giữa Kệ Sách',
    objectiveVi:
      'Bước vào Thư Viện C, vượt cổng từ RFID vào Khu Đọc Sách thu thập tập hồ sơ mã Dewey K17 kẹp bùa trấn hồn trên Kệ A2.',
    hintVi: 'Nhấn [E] tại cửa kính Thư Viện C; vào Khu Đọc Sách tìm tập hồ sơ phát sáng trên kệ giữa.',
    targetFloorId: 'nt-thu-vien-c',
    targetRoomId: 'khu-doc-sach',
    coveredRooms: ['sanh-thu-vien', 'khu-doc-sach'],
    onCompleteCutscene: 'cs04_lib_blackout',
    nextQuestId: 'q06_library_opac',
  },
  {
    id: 'q06_library_opac',
    order: 5,
    act: 2,
    title: 'Truy Xuất Sổ Điểm Danh Âm OPAC',
    objectiveVi:
      'Tiến xuống Khu Tra Cứu OPAC cuối Thư Viện C khôi phục danh sách 5 sinh viên K17 bị xóa tên đêm Rằm Hạ Nguyên để lấy Thẻ AI Tạm.',
    hintVi: 'Tương tác với máy trạm OPAC sáng màn hình ở phòng cuối Thư Viện C.',
    targetFloorId: 'nt-thu-vien-c',
    targetRoomId: 'khu-opac-nhom',
    coveredRooms: ['khu-opac-nhom'],
    minigameId: 'mg03_opac_dewey',
    grantsItems: ['item_temp_ai_badge'],
    grantsEvidence: 'ev01_opac_deleted_roster',
    unlocksDoors: ['door_khu_g_entry'],
    nextQuestId: 'q07_khu_g_ai_gate',
  },
  {
    id: 'q07_khu_g_ai_gate',
    order: 6,
    act: 3,
    title: 'Khuôn Mặt Thứ Sáu Trước Cổng Quét Khu G',
    objectiveVi:
      'Băng qua Công Viên Sáng Tạo tiến vào Sảnh Một Cửa Khu G (Tầng 1), đánh lừa cảm biến Cổng AI đang gào mã trợ giảng TA-K17-012.',
    hintVi:
      'Từ Công Viên Sáng Tạo đi lên phía Bắc vào Trung Tâm Tích Hợp (Khu G), nhấn [E] ngay trụ cổng AI.',
    targetFloorId: 'nt-khu-g',
    targetRoomId: 'sanh-mot-cua',
    coveredRooms: ['cong-vien-sang-tao', 'trung-tam-tich-hop-g', 'sanh-mot-cua'],
    minigameId: 'mg04_ai_gate_bypass',
    unlocksDoors: ['door_khu_g_ai_gate', 'door_khu_g_gym'],
    nextQuestId: 'q08_khu_g_gym_mirror',
  },
  {
    id: 'q08_khu_g_gym_mirror',
    order: 7,
    act: 3,
    title: 'Bước Chân Chạy Ngược Trong Gương GYM',
    objectiveVi:
      'Vào Phòng GYM & Fitness (cánh Đông Tầng 1 Khu G), nhìn qua tấm gương phản chiếu âm giới để tắt đúng thứ tự 6 máy chạy bộ ma.',
    hintVi:
      'Đi qua cửa Phòng GYM bên phải Sảnh Một Cửa, tương tác bảng điều khiển máy chạy bộ trước gương lớn.',
    targetFloorId: 'nt-khu-g',
    targetRoomId: 'phong-gym-fitness',
    coveredRooms: ['phong-gym-fitness'],
    minigameId: 'mg05_gym_mirror_treadmill',
    onStartCutscene: 'cs06_gym_mirror_step',
    grantsItems: ['item_gym_stair_key'],
    unlocksDoors: ['door_khu_g_stairs'],
    nextQuestId: 'q09_khu_g_it_lab',
  },
  {
    id: 'q09_khu_g_it_lab',
    order: 8,
    act: 3,
    title: 'Dấu Vân Tay Kẻ Khóa Cửa Trên Máy Chủ Tầng 2',
    objectiveVi:
      'Leo cầu thang lên Tầng 2 Khu G vào Phòng Tin Học cứu Tuấn Kiệt và giải mã nhật ký đóng chốt buồng VR lúc 23:42 đêm 13/11/2019.',
    hintVi:
      'Lên cầu thang cuối Sảnh Một Cửa, rẽ trái qua vách kính vào Phòng Tin Học nói chuyện với Tuấn Kiệt & sửa máy chủ.',
    targetFloorId: 'nt-khu-g',
    targetRoomId: 'phong-tin-hoc-ke-toan',
    coveredRooms: ['phong-tin-hoc-ke-toan'],
    minigameId: 'mg06_it_code_recovery',
    onCompleteCutscene: 'cs07_khu_g_glass_watch',
    grantsItems: ['item_nha_f_override', 'item_broken_master_key'],
    grantsEvidence: 'ev02_khu_g_ai_logs',
    unlocksDoors: ['door_nha_f_entry'],
    nextQuestId: 'q10_nha_f_smc_power',
  },
  {
    id: 'q10_nha_f_smc_power',
    order: 9,
    act: 4,
    title: 'Hạ Áp Mạch Cận Tử 38V Tại Phòng SMC Nhà F',
    objectiveVi:
      'Đi xuyên Hẻm Cau Vua sương mù vào Nhà F, qua Hành Lang Innovation vào Phòng Điện - Điện Tử SMC gỡ mạch quá tải 38V về chuẩn 24V.',
    hintVi: 'Vào Nhà F (cạnh Khu G), rẽ phải qua vách kính vào Phòng Điện - Điện Tử & SMC đấu cầu dao PLC.',
    targetFloorId: 'nt-nha-f',
    targetRoomId: 'phong-dien-tu-smc',
    coveredRooms: ['nha-f-cong-nghe', 'hanh-lang-innovation', 'phong-dien-tu-smc'],
    minigameId: 'mg07_smc_plc_power',
    unlocksDoors: ['door_nha_f_3d_vr'],
    nextQuestId: 'q11_nha_f_3d_key',
  },
  {
    id: 'q11_nha_f_3d_key',
    order: 10,
    act: 4,
    title: 'Phục Chế Mảnh Khóa Gãy Trong Chốt Sắt',
    objectiveVi:
      'Sang Khu Công Nghệ In 3D · CLB SRC quét mảnh thẻ gãy kẹt ở thanh chốt buồng VR năm xưa để đúc lại Chìa Khóa Vạn Năng 3D.',
    hintVi:
      'Rẽ trái cuối Hành Lang Innovation vào Khu In 3D; giữ nhiệt độ máy in ổn định và rọi đèn [F] chặn Rối VR!',
    targetFloorId: 'nt-nha-f',
    targetRoomId: 'khu-in-3d-src',
    coveredRooms: ['khu-in-3d-src'],
    minigameId: 'mg08_3d_printer_key',
    onStartCutscene: 'cs08_printer_face',
    grantsItems: ['item_3d_master_key'],
    unlocksDoors: ['door_khoi_b_entry'],
    nextQuestId: 'q12_nha_f_vr_truth',
  },
  {
    id: 'q12_nha_f_vr_truth',
    order: 11,
    act: 4,
    title: 'Đêm Rằm 23:42 — Buồng Tế Thần Kinh VR Lab',
    objectiveVi:
      'Bước vào Phòng VR Lab ngập tàn hương và Bùa Chu Sa, đeo kính thâm nhập ký ức hấp hối của Lê Ngọc Vy để kéo Lê Khánh Linh về thực tại.',
    hintVi:
      'Vào Phòng VR Lab, tương tác với bộ kính VR trung tâm; soi 3 dấu hiệu lệch chuẩn để chọn đúng ký ức thật.',
    targetFloorId: 'nt-nha-f',
    targetRoomId: 'phong-vr-lab',
    coveredRooms: ['phong-vr-lab'],
    minigameId: 'mg09_vr_memory_trial',
    onStartCutscene: 'cs09_vr_flashback_2019',
    onCompleteCutscene: 'cs10_linh_reunion_truth',
    grantsEvidence: 'ev03_vr_experiment_consent',
    nextQuestId: 'q13_khoi_b_bar_suite',
  },
  {
    id: 'q13_khoi_b_bar_suite',
    order: 12,
    act: 5,
    title: 'Yến Tiệc Mặt Nạ Sứ & Huyết Mã Phòng 501',
    objectiveVi:
      'Mở Khối B bằng Chìa In 3D: băng qua bàn tiệc chiêu hồn của các nhà tài trợ không mặt, pha Ly Rượu Chu Sa tại Quầy Bar rồi vào Phòng 501 cứu Minh Anh.',
    hintVi:
      'Quay ra sân trường vào Khối B (cạnh Thư Viện C); đi đủ Sảnh Lễ Tân → Nhà Hàng Bar → Buồng Phòng 5 Sao.',
    targetFloorId: 'nt-khoi-b',
    targetRoomId: 'buong-phong-5-sao',
    coveredRooms: ['sanh-khoi-b', 'nha-hang-khach-san', 'buong-phong-5-sao'],
    minigameId: 'mg10_bar_suite_puzzle',
    onStartCutscene: 'cs11_hotel_bell_banquet',
    onCompleteCutscene: 'cs12_suite_vanity_reveal',
    grantsItems: ['item_bar_tonic_key', 'item_khu_a_safe_code'],
    grantsEvidence: 'ev04_hotel_vip_ledger',
    unlocksDoors: ['door_ktx_entry'],
    nextQuestId: 'q14_ktx_canteen_guard',
  },
  {
    id: 'q14_ktx_canteen_guard',
    order: 13,
    act: 5,
    title: 'Nhân Chứng Sống Dưới Gầm Cầu Thang KTX',
    objectiveVi:
      'Băng qua Sân Bóng Đá E sang Ký Túc Xá Khối D, vào Canteen Tầng Trệt cứu Bác Hùng — người đã nhìn thấy kẻ ôm sổ điểm danh đỏ chạy trốn đêm 2019.',
    hintVi:
      'Ghé Sân Bóng Đá E nhặt chìa cổng sau KTX rồi vào cửa kính KTX Khối D, lại gần kho dưới cầu thang bên phải Canteen.',
    targetFloorId: 'nt-ktx-d',
    targetRoomId: 'canteen-dntu',
    coveredRooms: ['khu-the-thao-e', 'ky-tuc-xa', 'canteen-dntu'],
    onCompleteCutscene: 'cs13_ktx_canteen_guard',
    grantsItems: ['item_ktx_back_key', 'item_gate2_bolt_cutter'],
    nextQuestId: 'q15_ktx_dorm_curfew',
  },
  {
    id: 'q15_ktx_dorm_curfew',
    order: 14,
    act: 5,
    title: '00h00 Điểm Danh Vong — Giường Tầng Lê Ngọc Vy',
    objectiveVi:
      'Lên Phòng Ở KTX Tầng 2 đúng giờ tý 00h00, nín thở trước thước gỗ của Giám Thị Đỏ để lấy Nhật Ký Tuyệt Mệnh & Cuộn Băng DNTU News 2019.',
    hintVi:
      'Lên cầu thang cuối Canteen vào Phòng Ở Tầng 2, tìm hộp kỷ vật giữa bàn học và vượt QTE nhịp thở [Space]!',
    targetFloorId: 'nt-ktx-d',
    targetRoomId: 'phong-o-ktx',
    coveredRooms: ['phong-o-ktx'],
    minigameId: 'mg11_ktx_heartbeat_qte',
    onStartCutscene: 'cs14_ktx_dorm_curfew',
    grantsItems: ['item_dntu_news_tape_2019'],
    grantsEvidence: 'ev05_ngoc_vy_diary',
    unlocksDoors: ['door_khu_a_meeting_studio'],
    nextQuestId: 'q16_khu_a_meeting_safe',
  },
  {
    id: 'q16_khu_a_meeting_safe',
    order: 15,
    act: 6,
    title: 'Két Sắt Khu A & Bản Khế Ước Của Kẻ Phản Bội',
    objectiveVi:
      'Quay lại Khu A, mở két sắt Phòng Họp Quốc Tế bằng mật mã 13-11-19 để lật mở tờ cam kết có chữ ký máu đã khiến bạn tự xóa sạch trí nhớ.',
    hintVi: 'Vào Khu A, đi vào cửa giữa đối diện Sảnh Hiệu Bộ để bước vào Phòng Họp 1 (6 lá cờ quốc tế).',
    targetFloorId: 'nt-khu-a',
    targetRoomId: 'phong-hop-quoc-te',
    coveredRooms: ['phong-hop-quoc-te'],
    grantsEvidence: 'ev06_khai_disciplinary_file',
    grantsItems: ['item_auditorium_master_pass'],
    nextQuestId: 'q17_khu_a_broadcast_storm',
  },
  {
    id: 'q17_khu_a_broadcast_storm',
    order: 16,
    act: 6,
    title: 'Phát Sóng Tội Ác & Phá Trận Bùa Đèn Pha',
    objectiveVi:
      'Vào Trường Quay DNTU News phát sóng Cuộn Băng 2019 phá tan màn bưng bít, rồi lao ra bão đỏ bật 3 trụ đèn pha đốt cháy trận đồ Quan Lạc Âm.',
    hintVi:
      'Hoàn thành bàn trộn hình tại Trường Quay Khu A, sau đó ra sân trường kích hoạt đủ 3 tủ đèn pha phát sáng vàng!',
    targetFloorId: 'nt-khu-a',
    targetRoomId: 'truong-quay-dntu',
    coveredRooms: ['truong-quay-dntu', 'ho-boi-paradise', 'san-tennis'],
    minigameId: 'mg12_tv_broadcast_mixer',
    onStartCutscene: 'cs15_studio_live_broadcast',
    onCompleteCutscene: 'cs16_campus_storm_chase',
    unlocksDoors: ['door_khu_g_auditorium'],
    nextQuestId: 'q18_khu_g_final_hearing',
  },
  {
    id: 'q18_khu_g_final_hearing',
    order: 17,
    act: 7,
    title: 'Phiên Điểm Danh Thứ 13 — Phán Quyết Cho Minh Quân',
    objectiveVi:
      'Bước vào Hội Trường Lớn Tầng 2 Khu G giữa 13 ngọn nến dẫn hồn, đối chất Thầy Vũ Đình Khải trước vong linh Khóa K17 để chuộc tội hoặc đọa đày mãi mãi.',
    hintVi: 'Vào Khu G → leo cầu thang Tầng 2 → rẽ phải vào Hội Trường Lớn để mở màn đối chất cuối cùng.',
    targetFloorId: 'nt-khu-g',
    targetRoomId: 'hoi-truong-g',
    coveredRooms: ['hoi-truong-g'],
    onStartCutscene: 'cs17_auditorium_confrontation',
    nextQuestId: null,
  },
] as const;

export const DNTU_ITEMS: Record<DntuItemId, DntuItemDef> = {
  item_guard_radio: {
    id: 'item_guard_radio',
    name: 'Bộ Đàm Bảo Vệ Nhiễu Sóng Âm',
    shortLabel: 'Bộ Đàm',
    icon: '📻',
    description:
      'Bắt tần số 104.7 MHz lẫn tiếng tụng điểm danh rì rầm; rú nhiễu trắng dữ dội mỗi khi Giám Thị Đỏ áp sát.',
  },
  item_uv_lens: {
    id: 'item_uv_lens',
    name: 'Ống Kính Đèn UV Soi Huyết Phù',
    shortLabel: 'Đèn UV [U]',
    icon: '🟣',
    description:
      'Bước sóng 380nm làm lộ rõ mực Bùa Chu Sa máu gà đen, vết cào móng tay ẩn và Bóng Tiệc Mặt Nạ Sứ đang cử động.',
  },
  item_library_pass: {
    id: 'item_library_pass',
    name: 'Thẻ Từ Thư Viện Dính Sáp Nến Đỏ',
    shortLabel: 'Thẻ Thư Viện',
    icon: '📗',
    description:
      'Thẻ từ hiệu bộ dính vệt sáp nhang dẫn hồn, mở khóa cửa kính Thư Viện C sau giờ giới nghiêm 22h30.',
  },
  item_k17_student_card: {
    id: 'item_k17_student_card',
    name: 'Thẻ Sinh Viên Lê Ngọc Vy (K17-013)',
    shortLabel: 'Thẻ K17-013',
    icon: '🪪',
    description:
      'MSSV 17110413 — Thủ khoa mồ côi khóa K17. Ảnh thẻ bị gạch chéo bằng mực chu sa, mặt sau hằn vết móng tay cào xước.',
  },
  item_temp_ai_badge: {
    id: 'item_temp_ai_badge',
    name: 'Thẻ Định Danh Trợ Giảng TA-K17-012',
    shortLabel: 'Thẻ AI Khu G',
    icon: '💳',
    description:
      'Phục hồi từ phân vùng ẩn OPAC; mang mã định danh trợ giảng năm 2019 dùng đánh lừa cổng quét sinh trắc Khu G.',
  },
  item_gym_stair_key: {
    id: 'item_gym_stair_key',
    name: 'Chìa Khóa Chốt Sắt Cầu Thang Khu G',
    shortLabel: 'Chìa T2 G',
    icon: '🔑',
    description: 'Lạnh buốt như vừa vớt từ nước đá, nhả chốt từ cửa ngăn cầu thang lên Tầng 2 Khu G.',
  },
  item_nha_f_override: {
    id: 'item_nha_f_override',
    name: 'Thẻ Phá Niêm Phong Bùa Nhà F',
    shortLabel: 'Mã Nhà F',
    icon: '⚡',
    description: 'Lệnh ghi đè bảo trì của Tuấn Kiệt dùng mở cổng thép đỏ dẫn vào hiện trường buồng VR Nhà F.',
  },
  item_broken_master_key: {
    id: 'item_broken_master_key',
    name: 'Mảnh Thẻ Vạn Năng Gãy Trong Chốt VR',
    shortLabel: 'Thẻ Gãy',
    icon: '🧩',
    description:
      'Nửa mảnh thẻ trợ giảng bị bẻ gãy khi gài thanh sắt buồng VR lúc 23:42 đêm 13/11/2019 — cần quét và in 3D tại CLB SRC.',
  },
  item_3d_master_key: {
    id: 'item_3d_master_key',
    name: 'Chìa Khóa Vạn Năng Phục Chế 3D',
    shortLabel: 'Chìa In 3D',
    icon: '🗝️',
    description: 'Đúc từ sợi nhựa trắng lạnh như xương tại CLB SRC, mở toang cửa đại sảnh tiệc kín Khối B.',
  },
  item_bar_tonic_key: {
    id: 'item_bar_tonic_key',
    name: 'Thẻ Phòng VIP 501 — Tiệc Hạ Nguyên',
    shortLabel: 'Thẻ Phòng 501',
    icon: '🍸',
    description: 'Ấn dưới khay Rượu Thức Tỉnh quầy Bar Khối B, mở tủ thờ ẩn bên trong Buồng Phòng 5 Sao.',
  },
  item_khu_a_safe_code: {
    id: 'item_khu_a_safe_code',
    name: 'Huyết Mã Trong Gương (13-11-19)',
    shortLabel: 'Mã Két A',
    icon: '🔢',
    description:
      'Con số đêm Rằm Hạ Nguyên rỉ máu ngược trên gương trang điểm Phòng 501, mở két sắt Phòng Họp Khu A.',
  },
  item_ktx_back_key: {
    id: 'item_ktx_back_key',
    name: 'Chìa Cổng Phụ Nhà Xác & KTX Khối D',
    shortLabel: 'Chìa KTX D',
    icon: '🏠',
    description:
      'Chìa cửa sau nơi xe không biển số đưa thi thể Ngọc Vy đi lúc 02:15 sáng, mở lối lên Tầng 2 KTX.',
  },
  item_dntu_news_tape_2019: {
    id: 'item_dntu_news_tape_2019',
    name: 'Cuộn Băng Tuyệt Mệnh DNTU News 2019',
    shortLabel: 'Băng 2019',
    icon: '📼',
    description:
      'Ám mùi tro hương 7 năm; Lê Ngọc Vy lén quay cảnh Thầy Khải dán Bùa Chu Sa lên buồng VR và giọng kẻ gài chốt bên ngoài.',
  },
  item_auditorium_master_pass: {
    id: 'item_auditorium_master_pass',
    name: 'Ấn Thẻ Mở Đàn Tế Hội Trường Khu G',
    shortLabel: 'Thẻ Hội Trường',
    icon: '🎟️',
    description:
      'Kẹp chung với bản khế ước chữ ký máu trong két sắt Khu A, mở 3 chốt đỏ của Hội Trường Tầng 2 Khu G.',
  },
  item_battery_pack: {
    id: 'item_battery_pack',
    name: 'Pin Dự Phòng 10.000mAh',
    shortLabel: 'Pin Dự Phòng',
    icon: '🔋',
    description: 'Sạc đầy 100% pin điện thoại & đèn Flash/UV để cầm cự trước bóng tối nuốt chửng hành lang.',
  },
  item_gate2_bolt_cutter: {
    id: 'item_gate2_bolt_cutter',
    name: 'Kìm Cộng Lực Cắt Xích Cổng 2',
    shortLabel: 'Kìm Cổng 2',
    icon: '✂️',
    description:
      'Bác Hùng trao cho bạn lựa chọn hèn nhát: phá xích Cổng 2 Sân Tennis bỏ trốn trước khi đối mặt tội lỗi.',
  },
};

export const DNTU_EVIDENCE: Record<DntuEvidenceId, DntuEvidenceDef> = {
  ev01_opac_deleted_roster: {
    id: 'ev01_opac_deleted_roster',
    index: 1,
    title: 'Hồ Sơ #1 · Sổ Điểm Danh Thế Mạng & 5 Tên Bị Xóa Khỏi OPAC',
    locationLabel: 'Thư Viện C · Khu Tra Cứu OPAC',
    summary:
      'Lúc 02:14 rạng sáng Rằm Hạ Nguyên 14/11/2019, 5 sinh viên học bổng mồ côi Khóa K17 (số thứ tự 13: Lê Ngọc Vy) bị xóa sạch khỏi OPAC, kèm bản quét cổ thư "Lễ Điểm Danh Thế Mạng — Quan Lạc Âm".',
  },
  ev02_khu_g_ai_logs: {
    id: 'ev02_khu_g_ai_logs',
    index: 2,
    title: 'Hồ Sơ #2 · Nhật Ký Khóa Chốt 23:42 & Mã Trợ Giảng TA-K17-012',
    locationLabel: 'Khu G T2 · Phòng Tin Học - Kế Toán',
    summary:
      'Tài khoản VDK_2019 (Vũ Đình Khải) cưỡng bức ngắt còi báo cháy Nhà F lúc 23:42, nhưng thẻ từ quẹt khóa thanh sắt cửa ngoài buồng VR lại mang mã trợ giảng TA-K17-012 — mã thẻ cũ của chính Trần Minh Quân.',
  },
  ev03_vr_experiment_consent: {
    id: 'ev03_vr_experiment_consent',
    index: 3,
    title: 'Hồ Sơ #3 · Sơ Đồ Trận Đồ 13 Nén Nhang & Vết Cào Máu Buồng VR',
    locationLabel: 'Nhà F · Phòng Thực Tế Ảo VR / AR Lab',
    summary:
      'Biên bản mật "Đề Án Cận Tử — Học Kỳ 13" kết hợp xung điện não 38V với Bùa Chu Sa máu gà đen để bóc tách ký ức hấp hối; vách kính trong còn hằn 10 vết móng tay bật máu của Lê Ngọc Vy.',
  },
  ev04_hotel_vip_ledger: {
    id: 'ev04_hotel_vip_ledger',
    index: 4,
    title: 'Hồ Sơ #4 · Sổ Yến Tiệc Mặt Nạ Sứ & Quỹ Mua Sinh Mệnh Khối B',
    locationLabel: 'Khối B · Buồng Phòng 5 Sao',
    summary:
      'Danh sách 7 nhà tài trợ thượng lưu đeo mặt nạ sứ trắng họp tiệc lúc 01:00 sáng 14/11/2019 tại Phòng 501, chi tiền mặt cho Vũ Đình Khải mua dữ liệu sóng não cận tử và làm giả giấy báo tử suy tim.',
  },
  ev05_ngoc_vy_diary: {
    id: 'ev05_ngoc_vy_diary',
    index: 5,
    title: 'Hồ Sơ #5 · Nhật Ký Đẫm Máu Của Ngọc Vy & Lời Van Xin Minh Quân',
    locationLabel: 'KTX Khối D T2 · Phòng Ở Sinh Viên',
    summary:
      'Trang cuối Lê Ngọc Vy dặn em gái Lê Khánh Linh nơi giấu băng gốc, kèm mảnh giấy cào máu nhặt từ khe cửa: "Anh Quân trợ giảng ơi, em thấy bóng anh cầm thanh sắt ngoài cửa... xin đừng gài chốt giết em!"',
  },
  ev06_khai_disciplinary_file: {
    id: 'ev06_khai_disciplinary_file',
    index: 6,
    title: 'Hồ Sơ #6 · Bản Cam Kết Câm Lặng Có Chữ Ký Máu Của Minh Quân',
    locationLabel: 'Khu A · Phòng Họp 1 Hợp Tác Quốc Tế',
    summary:
      'Sự thật tàn khốc bị não bộ bạn tự khóa suốt 7 năm: đêm 13/11/2019, bị Thầy Khải dọa đuổi học và cắt tiền chạy thận của mẹ, chính trợ giảng Trần Minh Quân đã gài thanh sắt nhốt chết Ngọc Vy rồi phát điên mất trí nhớ.',
  },
};

export const DNTU_ENDINGS: Record<DntuEndingId, DntuEndingDef> = {
  burn_ledger: {
    id: 'burn_ledger',
    code: 'A',
    title: 'Kết Thúc A · Đốt Sổ Thế Mạng — Bình Minh Chuộc Tội (True Ending)',
    subtitle: 'Thiêu rụi Bùa Chu Sa & tự thú trước pháp luật — Trả lại tên và bầu trời cho Lê Ngọc Vy',
    rewardTitle: 'Người Phá Giải Học Kỳ 13',
    baseCoin: 450,
    baseFame: 180,
    firstClearBonusCoin: 350,
    cutsceneId: 'cs18_ending_burn_ledger',
    epilogueLines: [
      'Ngọn lửa chuộc tội thiêu rụi cuốn Sổ Điểm Danh Thế Mạng cùng trận đồ 13 nén nhang dẫn hồn; toàn bộ 6 Hồ Sơ Máu và đoạn băng tuyệt mệnh năm 2019 vang vọng khắp khuôn viên.',
      'Khi bình minh xé toạc màn sương đỏ trên Sân Nhạc Nước, Vũ Đình Khải cùng đường dây tài trợ mặt nạ sứ bị còng tay đưa đi. Trần Minh Quân không còn trốn chạy ký ức nữa — anh quỳ xuống trước Lê Khánh Linh rồi bình thản bước ra xe cảnh sát nhận bản án của kẻ đồng phạm năm xưa.',
      'Dưới tán phượng trắng ướt sương mai, bóng dáng Lê Ngọc Vy không còn rỉ máu chu sa. Cô mỉm cười đặt tay lên vai em gái Khánh Linh, khẽ gật đầu tha thứ cho người trợ giảng năm nào rồi tan thành muôn vạn hạt nắng ấm.',
      'Tiếng chuông trường buổi sớm ngân vang trong trẻo — Lễ Điểm Danh Thứ 13 khép lại vĩnh viễn, trả lại sự siêu thoát cho Khóa K17.',
    ],
  },
  late_bell: {
    id: 'late_bell',
    code: 'B',
    title: 'Kết Thúc B · Lần Bỏ Trốn Thứ Hai (Coward Survival Ending)',
    subtitle: 'Cắt xích Cổng 2 chạy trốn như đêm 2019 — Sống sót thể xác nhưng linh hồn vĩnh viễn bị truy nã',
    rewardTitle: 'Kẻ Sống Sót Cổng 2',
    baseCoin: 250,
    baseFame: 100,
    firstClearBonusCoin: 150,
    cutsceneId: 'cs19_ending_late_bell',
    epilogueLines: [
      'Cũng giống hệt khoảnh khắc quay lưng bỏ chạy lúc 23:42 bảy năm về trước, đôi tay run rẩy của Minh Quân lại chọn dùng kìm cắt đứt xích Cổng 2 Sân Tennis lao ra đường Nguyễn Khuyến bỏ mặc tiếng khóc sau lưng.',
      'Sáng hôm sau, DNTU vẫn đón sinh viên như chưa từng có cơn bão máu. Lê Khánh Linh biến mất không dấu vết, còn hồ sơ Khóa K17 tiếp tục nằm sâu dưới lớp bụi câm lặng.',
      'Nhưng đúng 23:42 mỗi đêm trong căn phòng trọ khóa kín, điện thoại của Quân lại tự sáng rực cuộc gọi FaceTime từ "LÊ NGỌC VY (K17-013)" — và từ khe cửa phòng trọ, mùi nhang trầm lẫn tiếng cào móng tay bật máu lại vang lên không bao giờ dứt...',
    ],
  },
  proctor_13: {
    id: 'proctor_13',
    code: 'C',
    title: 'Kết Thúc C · Giám Thị Đỏ Thứ 13 (Eternal Damnation Ending)',
    subtitle: 'Đốt băng gốc ký tiếp khế ước máu với Vũ Đình Khải — Hóa thành ác quỷ gác cổng thiên thu',
    rewardTitle: 'Giám Thị Đêm Thứ 13',
    baseCoin: 200,
    baseFame: 90,
    firstClearBonusCoin: 200,
    cutsceneId: 'cs20_ending_proctor_13',
    epilogueLines: [
      'Sợ hãi nhà tù và sự phỉ nhổ của người đời, Trần Minh Quân một lần nữa quỳ gối trước Vũ Đình Khải, tự tay ném Cuộn Băng DNTU News 2019 vào chậu than chu sa và điểm chỉ máu vào trang cuối Sổ Điểm Danh.',
      'Đèn Hội Trường phụt tắt. Tiếng cười lạnh lẽo của Vũ Đình Khải xa dần sau cánh cửa sắt khóa trái từ bên ngoài — lần này, chính Minh Quân trở thành vật tế sống giữ trận đồ Quan Lạc Âm thay cho ông ta.',
      'Đúng Rằm Hạ Nguyên năm sau, lúc 22h30 mưa xối xả trên đường Nguyễn Khuyến, một tân sinh viên run rẩy bước qua Cổng 1. Bóng Giám Thị Đỏ cầm cây thước gỗ đẫm máu từ chốt bảo vệ ngẩng mặt lên — đôi mắt rỗng không tròng đó chính là Trần Minh Quân.',
    ],
  },
};

export const DNTU_DOOR_LOCKS: readonly DntuDoorLockDef[] = [
  {
    id: 'door_khu_a_meeting_studio',
    floorId: 'nt-khu-a',
    label: 'Cửa Phòng Họp 1 & Trường Quay (Khu A)',
    lockedHintVi: 'Khóa từ cấp Hiệu bộ — Cần mật mã két từ Buồng Phòng 5 Sao Khối B (Hồi V).',
    requiredItem: 'item_khu_a_safe_code',
    requiredQuestOrder: 15,
    bounds: { minX: 11.1, maxX: 25.9, minY: 0, maxY: 3.9, minZ: 14.6, maxZ: 15.4 },
  },
  {
    id: 'door_khu_g_ai_gate',
    floorId: 'nt-khu-g',
    label: 'Cổng Quét Sinh Trắc AI Sảnh Một Cửa (Khu G)',
    lockedHintVi: 'Cổng AI đang khóa đỏ — Nhấn [E] tại bảng điều khiển trụ cổng AI để đồng bộ thẻ!',
    requiredItem: 'item_temp_ai_badge',
    requiredQuestOrder: 7,
    bounds: { minX: 3.15, maxX: 10.85, minY: 0, maxY: 2.8, minZ: 14.35, maxZ: 14.95 },
  },
  {
    id: 'door_khu_g_stairs',
    floorId: 'nt-khu-g',
    label: 'Cửa Chốt Cầu Thang Lên Tầng 2 (Khu G)',
    lockedHintVi: 'Cửa từ cầu thang đang khóa đỏ — Hãy vào Phòng GYM tắt đúng 6 máy chạy bộ!',
    requiredItem: 'item_gym_stair_key',
    requiredQuestOrder: 8,
    bounds: { minX: 10.1, maxX: 13.7, minY: 0, maxY: 3.6, minZ: 10.2, maxZ: 10.9 },
  },
  {
    id: 'door_khu_g_auditorium',
    floorId: 'nt-khu-g',
    label: 'Cửa Hội Trường Trung Tâm Tích Hợp (Khu G T2)',
    lockedHintVi: 'Khóa bằng 3 chốt đỏ — Cần phát sóng Băng 2019 tại Trường Quay Khu A & bật 3 đèn pha!',
    requiredItem: 'item_auditorium_master_pass',
    requiredQuestOrder: 17,
    bounds: { minX: 13.7, maxX: 14.3, minY: 4.0, maxY: 7.0, minZ: 0.2, maxZ: 2.9 },
  },
  {
    id: 'door_nha_f_3d_vr',
    floorId: 'nt-nha-f',
    label: 'Cửa Điện Từ Phòng In 3D & VR Lab (Nhà F)',
    lockedHintVi:
      'Khu vực mất điện toàn phần — Hãy vào Phòng Điện - Điện Tử SMC (bên phải) đấu lại cầu dao 24V!',
    requiredQuestOrder: 10,
    bounds: { minX: 7.2, maxX: 7.8, minY: 0, maxY: 3.5, minZ: 5.5, maxZ: 23.0 },
  },
];

const QUEST_BY_ID = new Map<DntuQuestId, DntuQuestDef>(DNTU_QUESTS.map((q) => [q.id, q]));
const ACT_BY_ID = new Map<DntuActId, DntuActDef>(DNTU_ACTS.map((a) => [a.id, a]));
const VALID_FLOORS = new Set<string>(DNTU_ALL_FLOOR_IDS);
const VALID_ROOMS = new Set<string>(DNTU_ALL_ROOM_IDS);

export function getDntuQuest(id: DntuQuestId): DntuQuestDef {
  return QUEST_BY_ID.get(id) ?? DNTU_QUESTS[0]!;
}

export function getDntuAct(id: DntuActId): DntuActDef {
  return ACT_BY_ID.get(id) ?? DNTU_ACTS[0]!;
}

export function createInitialDntuSaveState(difficulty: DntuDifficulty = 'standard'): DntuSaveState {
  return {
    version: 1,
    difficulty,
    act: 1,
    questId: 'q01_gate_radio',
    floorId: 'khuon-vien-dntu',
    roomId: 'cong-chinh',
    pose: { x: 48.0, y: 0.0, z: 188.5, yaw: 0.0, pitch: 0.0 },
    inventory: [],
    evidenceIds: [],
    unlockedDoors: [],
    solvedMinigames: [],
    collectedNotes: [],
    seenCutscenes: [],
    visitedRooms: ['cong-chinh'],
    litSpotlights: [],
    moralFlags: {},
    playTimeSec: 0,
    caughtCount: 0,
    batteryRatio: 1.0,
    uvUnlocked: false,
    weatherMood: 'rain_curfew',
    lastCheckpointLabel: 'Hồi I · Cổng Chính DNTU (22:30)',
  };
}

/**
 * Server-authoritative transition guard: ensures a client cannot skip acts/quests
 * or forge evidence/ending milestones out of order when persisting to PostgreSQL.
 */
export function validateDntuSaveTransition(
  prev: DntuSaveState | null,
  next: DntuSaveState,
): { ok: true; sanitized: DntuSaveState } | { ok: false; reason: string } {
  if (!VALID_FLOORS.has(next.floorId)) {
    return { ok: false, reason: `invalid_floor:${next.floorId}` };
  }
  if (!VALID_ROOMS.has(next.roomId)) {
    return { ok: false, reason: `invalid_room:${next.roomId}` };
  }
  const nextQuest = QUEST_BY_ID.get(next.questId);
  if (!nextQuest) {
    return { ok: false, reason: `invalid_quest:${next.questId}` };
  }

  if (prev) {
    const prevQuest = QUEST_BY_ID.get(prev.questId);
    if (prevQuest) {
      // Allow staying on current quest OR advancing up to +3 quests per batched save, never jumping Act 1 -> Act 7!
      if (nextQuest.order > prevQuest.order + 3) {
        return {
          ok: false,
          reason: `quest_skip_rejected:${prev.questId}->${next.questId}`,
        };
      }
      if (nextQuest.order < prevQuest.order) {
        return {
          ok: false,
          reason: `quest_regression_rejected:${prev.questId}->${next.questId}`,
        };
      }
    }
    if (next.playTimeSec < prev.playTimeSec) {
      return { ok: false, reason: 'playtime_regression_rejected' };
    }
  } else if (nextQuest.order > 2) {
    return { ok: false, reason: `initial_save_too_far:${next.questId}` };
  }

  // Clamp & deduplicate arrays cleanly
  const dedupe = <T extends string>(arr: readonly T[], cap: number): T[] =>
    Array.from(new Set(arr)).slice(0, cap);

  const sanitized: DntuSaveState = {
    version: 1,
    difficulty: next.difficulty === 'nightmare' ? 'nightmare' : 'standard',
    act: nextQuest.act,
    questId: nextQuest.id,
    floorId: next.floorId,
    roomId: next.roomId,
    pose: {
      x: Number.isFinite(next.pose.x) ? Math.round(next.pose.x * 100) / 100 : 48,
      y: Number.isFinite(next.pose.y) ? Math.round(next.pose.y * 100) / 100 : 0,
      z: Number.isFinite(next.pose.z) ? Math.round(next.pose.z * 100) / 100 : 198,
      yaw: Number.isFinite(next.pose.yaw) ? Math.round(next.pose.yaw * 1000) / 1000 : 0,
      pitch: Number.isFinite(next.pose.pitch)
        ? Math.max(-1.4, Math.min(1.4, Math.round(next.pose.pitch * 1000) / 1000))
        : 0,
    },
    inventory: dedupe(next.inventory, 24),
    evidenceIds: dedupe(next.evidenceIds, 6),
    unlockedDoors: dedupe(next.unlockedDoors, 24),
    solvedMinigames: dedupe(next.solvedMinigames, 12),
    collectedNotes: dedupe(next.collectedNotes, 32),
    seenCutscenes: dedupe(next.seenCutscenes, 24),
    visitedRooms: dedupe([...next.visitedRooms, next.roomId], 33),
    litSpotlights: dedupe(next.litSpotlights, 6),
    moralFlags: { ...next.moralFlags },
    playTimeSec: Math.max(0, Math.min(86_400 * 7, Math.floor(next.playTimeSec))),
    caughtCount: Math.max(0, Math.min(999, Math.floor(next.caughtCount))),
    batteryRatio: Math.max(0, Math.min(1, Number.isFinite(next.batteryRatio) ? next.batteryRatio : 1)),
    uvUnlocked: Boolean(next.uvUnlocked || next.inventory.includes('item_uv_lens')),
    weatherMood:
      next.weatherMood === 'red_storm' || next.weatherMood === 'dawn_epilogue'
        ? next.weatherMood
        : nextQuest.act >= 5
          ? 'red_storm'
          : 'rain_curfew',
    lastCheckpointLabel: (
      next.lastCheckpointLabel || `${getDntuAct(nextQuest.act).roman} · ${DNTU_ROOM_NAMES_VI[next.roomId]}`
    ).slice(0, 120),
  };

  return { ok: true, sanitized };
}

/** Verifies whether the current save state legally qualifies for the requested ending. */
export function canClaimDntuEnding(
  state: DntuSaveState,
  endingId: DntuEndingId,
): { ok: true } | { ok: false; reason: string } {
  const quest = getDntuQuest(state.questId);
  if (endingId === 'burn_ledger') {
    if (quest.order < 17) return { ok: false, reason: 'not_at_final_act' };
    if (state.evidenceIds.length < 6) return { ok: false, reason: 'missing_all_6_evidence' };
    return { ok: true };
  }
  if (endingId === 'proctor_13') {
    if (quest.order < 17) return { ok: false, reason: 'not_at_final_act' };
    return { ok: true };
  }
  // Survival ending (`late_bell`) allowed once player has Gate 2 bolt cutter (Act 5+) or reaches Act 7
  if (quest.order < 14 && !state.inventory.includes('item_gate2_bolt_cutter')) {
    return { ok: false, reason: 'gate2_escape_not_unlocked' };
  }
  return { ok: true };
}

/** Computes server-authoritative reward payout for completing an ending. */
export function computeDntuEndingReward(
  endingId: DntuEndingId,
  state: DntuSaveState,
  firstTimeEnding: boolean,
): { coinAwarded: number; fameAwarded: number; rewardTitle: string } {
  const def = DNTU_ENDINGS[endingId];
  const nightmareMult = state.difficulty === 'nightmare' ? 1.35 : 1.0;
  const noCatchBonus = state.caughtCount === 0 ? 120 : 0;
  const rawCoin = def.baseCoin + (firstTimeEnding ? def.firstClearBonusCoin : 0) + noCatchBonus;
  const coinAwarded = Math.round(rawCoin * nightmareMult);
  const fameAwarded = Math.round((def.baseFame + (firstTimeEnding ? 80 : 0)) * nightmareMult);
  return { coinAwarded, fameAwarded, rewardTitle: def.rewardTitle };
}
