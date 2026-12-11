/**
 * Pure deterministic puzzle specifications and validators for all 12 distinct
 * mini-games in "Học Kỳ Thứ 13 — Đêm Khóa Cổng DNTU".
 */

export const MG01_TARGET_FREQ = 104.7;
export const MG01_TOLERANCE = 0.15;

export function isRadioTuned(freqMhz: number): boolean {
  return Math.abs(freqMhz - MG01_TARGET_FREQ) <= MG01_TOLERANCE;
}

export const MG02_UV_CLUES = [
  { id: 'c1', x: 22, y: 30, text: 'K17-013' },
  { id: 'c2', x: 74, y: 26, text: 'DEWEY 004.678' },
  { id: 'c3', x: 30, y: 72, text: 'LÊ NGỌC VY' },
  { id: 'c4', x: 72, y: 74, text: '13/11/2019 → MÃ 1311' },
] as const;

export const MG02_LOCKER_CODE = '1311';

export function isUvChalkboardSolved(revealedIds: readonly string[], code: string): boolean {
  return revealedIds.length >= MG02_UV_CLUES.length && code.trim() === MG02_LOCKER_CODE;
}

export const MG03_DEWEY_EXPECTED = ['004.678', '155.9', '621.381'] as const;
export const MG03_STUDENT_QUERY = 'K17-013';

export function isOpacDeweySolved(slots: readonly string[], query: string): boolean {
  if (slots.length !== MG03_DEWEY_EXPECTED.length) return false;
  const orderOk = MG03_DEWEY_EXPECTED.every((v, idx) => slots[idx] === v);
  const qNorm = query.trim().toUpperCase().replace(/\s+/g, '');
  return orderOk && (qNorm === MG03_STUDENT_QUERY || qNorm === 'K17013');
}

export function isAiGateAligned(anglesDeg: readonly [number, number, number]): boolean {
  return anglesDeg.every((a) => {
    const mod = ((a % 360) + 360) % 360;
    const dist = Math.min(mod, 360 - mod);
    return dist <= 15;
  });
}

export const MG05_MIRROR_SEQUENCE = [6, 2, 5, 1, 4, 3] as const;

export function isGymTreadmillPrefixValid(entered: readonly number[]): boolean {
  return entered.every((n, idx) => MG05_MIRROR_SEQUENCE[idx] === n);
}

export function isGymTreadmillSolved(entered: readonly number[]): boolean {
  return entered.length === MG05_MIRROR_SEQUENCE.length && isGymTreadmillPrefixValid(entered);
}

export interface ItCodeBlock {
  id: string;
  promptVi: string;
  corruptedLine: string;
  options: readonly string[];
  correctIdx: number;
}

export const MG06_IT_BLOCKS: readonly ItCodeBlock[] = [
  {
    id: 'b1',
    promptVi: '1. Khôi phục truy vấn bảng hồ sơ khóa K17 bị ẩn:',
    corruptedLine: 'SELECT * FROM student_roster WHERE cohort = "???" AND deleted_by_admin = ???;',
    options: [
      'WHERE cohort = "K17" AND deleted_by_admin = true',
      'WHERE cohort = "K20" AND deleted_by_admin = false',
      'DROP TABLE student_roster CASCADE',
    ],
    correctIdx: 0,
  },
  {
    id: 'b2',
    promptVi: '2. Mở khóa nhật ký cảm biến AI Sảnh Khu G đêm 13/11/2019:',
    corruptedLine: 'const logRange = filterLogs(date === "???", building === "???");',
    options: [
      'date === "2024-09-01", building === "KTX"',
      'date === "2019-11-13", building === "KHU_G_AND_NHA_F"',
      'date === "2020-01-01", building === "CANTEEN"',
    ],
    correctIdx: 1,
  },
  {
    id: 'b3',
    promptVi: '3. Gỡ lệnh chặn quyền truy cập Phòng Điện SMC Nhà F:',
    corruptedLine: 'grantAccess({ role: "SRC_TECH", door: "NHA_F_MAIN", override: ??? });',
    options: ['override: false', 'override: null', 'override: true'],
    correctIdx: 2,
  },
];

export function isItCodeRecoverySolved(picks: readonly (number | null)[]): boolean {
  return (
    picks.length === MG06_IT_BLOCKS.length &&
    MG06_IT_BLOCKS.every((blk, idx) => picks[idx] === blk.correctIdx)
  );
}

export interface SmcRelayState {
  r1_24v: boolean; // +12V
  r2_aux: boolean; // +12V
  r3_air: boolean; // +6.0 bar pneumatic
  r4_short: boolean; // MUST be false (otherwise ground fault!)
}

export function evaluateSmcPlc(s: SmcRelayState): {
  voltage: number;
  pressureBar: number;
  groundFault: boolean;
  solved: boolean;
} {
  const voltage = (s.r1_24v ? 12 : 0) + (s.r2_aux ? 12 : 0);
  const pressureBar = s.r3_air ? 6.0 : 0.0;
  const groundFault = s.r4_short;
  return {
    voltage,
    pressureBar,
    groundFault,
    solved: voltage === 24 && pressureBar === 6.0 && !groundFault,
  };
}

export const MG08_TEMP_MIN = 205;
export const MG08_TEMP_MAX = 220;

export function isPrinterTempOptimal(tempC: number): boolean {
  return tempC >= MG08_TEMP_MIN && tempC <= MG08_TEMP_MAX;
}

export interface VrMemoryTrialItem {
  id: string;
  statementVi: string;
  isTrueMemory: boolean;
  revealNoteVi: string;
}

export const MG09_VR_TRIALS: readonly VrMemoryTrialItem[] = [
  {
    id: 'v1',
    statementVi: 'Hồ sơ nhà trường ghi: "Lê Ngọc Vy tự ý nghỉ học vì lý do cá nhân ngày 14/11/2019."',
    isTrueMemory: false,
    revealNoteVi:
      'NGỤY TẠO! Ký ức VR cho thấy xung cận tử 38V Nghi Thức Quan Lạc Âm kích hoạt lúc 23:42 đêm 13/11/2019!',
  },
  {
    id: 'v2',
    statementVi:
      'Nhật ký điện áp Nhà F ghi nhận xung kích thích thần kinh tăng vọt lên 38V khi trợ giảng TA-K17-012 luồn thanh sắt chữ U khóa ngoài buồng VR.',
    isTrueMemory: true,
    revealNoteVi: 'SỰ THẬT! Cửa buồng VR đã bị khóa ngoài bằng thanh sắt chữ U đúng lúc xung 38V chạy ngược.',
  },
  {
    id: 'v3',
    statementVi: 'Thầy Vũ Đình Khải đã ký đơn yêu cầu xóa tên mã sinh viên K17-013 khỏi hệ thống OPAC.',
    isTrueMemory: true,
    revealNoteVi: 'SỰ THẬT! Mã phê duyệt trên OPAC trùng khớp chữ ký số của Thầy Khải.',
  },
  {
    id: 'v4',
    statementVi: 'Phòng Lab VR Nhà F chưa từng mở cửa sau 17h00 trong suốt học kỳ năm 2019.',
    isTrueMemory: false,
    revealNoteVi: 'NGỤY TẠO! Nghi thức mật "Học Kỳ 13" chỉ chạy vào ca khuya sau 22h30.',
  },
];

export const MG10_RECIPE_ORDER = ['hibiscus', 'bien_hoa_orange', 'forest_honey'] as const;
export const MG10_SUITE_SAFE_CODE = '2019';

export function isBarSuiteSolved(recipe: readonly string[], safeCode: string): boolean {
  const mixOk =
    recipe.length === MG10_RECIPE_ORDER.length && MG10_RECIPE_ORDER.every((ing, idx) => recipe[idx] === ing);
  return mixOk && safeCode.trim() === MG10_SUITE_SAFE_CODE;
}

export function isHeartbeatHitInWindow(cursorPos01: number): boolean {
  return cursorPos01 >= 0.42 && cursorPos01 <= 0.62;
}

export interface TvMixerState {
  micGain: number; // target 70..85
  tapeLevel: number; // target 80..100
  paOverride: number; // target 90..100
  channel: string; // target 'CH-13'
}

export function isTvBroadcastReady(m: TvMixerState): boolean {
  return (
    m.micGain >= 70 && m.micGain <= 85 && m.tapeLevel >= 80 && m.paOverride >= 90 && m.channel === 'CH-13'
  );
}
