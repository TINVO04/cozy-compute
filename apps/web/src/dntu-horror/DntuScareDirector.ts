import * as THREE from 'three';
import type { DntuActId, DntuEntityKind, DntuFloorId, DntuRoomId } from '@cozy/game-data';
import type { HorrorAssetManager } from '../horror/assets';
import type { HorrorAudioChannel, HorrorSoundId } from '../horror/audio';
import type { DntuHorrorAudio } from './DntuHorrorAudio';

export type DntuScareChoreographyKind =
  | 'projector_hijack_chairs'
  | 'locker_burst_lunge'
  | 'bloody_glass_hands'
  | 'monitor_face_pop'
  | 'flying_books_poltergeist'
  | 'ceiling_crawler_drop'
  | 'opac_facetime_hijack'
  | 'rfid_alarm_trap'
  | 'proctor_hallway_charge'
  | 'mirror_behind_apparition'
  | 'seated_neck_snap'
  | 'stage_curtain_drop'
  | 'sequential_tubes_blackout'
  | 'vr_mannequin_lunge'
  | 'printer_severed_hand'
  | 'smc_arc_crawler'
  | 'reception_bell_dart'
  | 'banquet_tablecloth_shatter'
  | 'vanity_cursed_portrait'
  | 'under_bed_ankle_grab'
  | 'canteen_trays_freezer'
  | 'stairwell_shadow_peek'
  | 'dorm_bunk_curtain_drop'
  | 'dorm_door_creeping_fingers'
  | 'car_alarm_windshield'
  | 'pool_splash_drowning_hands'
  | 'stage_led_ghost_call'
  | 'turn_around_apparition';

export type DntuScareTriggerMode = 'proximity' | 'gaze' | 'proximity_or_gaze';

export interface DntuScareTriggerSpec {
  id: string;
  index: number;
  floorId: DntuFloorId;
  roomId?: DntuRoomId | string;
  x: number;
  y: number;
  z: number;
  radius: number;
  triggerMode: DntuScareTriggerMode;
  gazeDwellSec?: number;
  gazeMaxDist?: number;
  choreography: DntuScareChoreographyKind;
  durationSec: number;
  trauma: number;
  fovPunchDeg: number;
  blackoutSec?: number;
  flashPeak?: number;
  redSurgePeak?: number;
  glitchPeak?: number;
  bannerVi: string;
  primarySfx: string;
  secondarySfx?: string;
  voiceId?: string;
  entityLunge?: DntuEntityKind;
  poltergeist?: boolean;
  cursedPortrait?: boolean;
  armTurnTrapEntity?: DntuEntityKind;
  ghostCallTranscriptVi?: string;
  minAct?: DntuActId;
}

/**
 * Flexible external scare spec accepted from `@cozy/game-data` (`scare-events.ts`) or debug scripts.
 */
export interface DntuExternalScareSpec {
  id: string;
  floorId: DntuFloorId;
  roomId?: DntuRoomId | string;
  x: number;
  y?: number;
  z: number;
  radius?: number;
  triggerRadius?: number;
  triggerMode?: DntuScareTriggerMode;
  gazeDwellSec?: number;
  gazeMaxDist?: number;
  choreography?: DntuScareChoreographyKind | string;
  kind?: string;
  durationSec?: number;
  durationMs?: number;
  trauma?: number;
  fovPunchDeg?: number;
  blackoutSec?: number;
  blackoutMs?: number;
  flashPeak?: number;
  redSurgePeak?: number;
  glitchPeak?: number;
  bannerVi?: string;
  whisperVi?: string;
  primarySfx?: string;
  sfx?: string;
  secondarySfx?: string;
  voiceId?: string;
  entityLunge?: DntuEntityKind;
  entityKind?: DntuEntityKind;
  poltergeist?: boolean;
  cursedPortrait?: boolean;
  armTurnTrapEntity?: DntuEntityKind;
  ghostCallTranscriptVi?: string;
  minAct?: DntuActId;
}

export interface GhostCallUiState {
  callId: string;
  callerNameVi: string;
  callerSubVi: string;
  transcriptVi: string;
  elapsedSec: number;
  durationSec: number;
  framePhase: 'normal' | 'cursed' | 'smile';
  imageUrl: string;
  glitchIntensity: number;
}

export interface DntuScareFrameOutput {
  shakeX: number;
  shakeY: number;
  shakeRoll: number;
  fovDelta: number;
  blackout: number;
  flash: number;
  redSurge: number;
  glitchOverlay: number;
  activeGhostCall: GhostCallUiState | null;
  scareBannerVi: string | null;
  triggerEntityLunge: DntuEntityKind | null;
  triggerPoltergeistAt: [number, number, number] | null;
  cursedPortrait: boolean;
}

export interface DntuScareDirectorOptions {
  scene: THREE.Scene;
  audio?: DntuHorrorAudio | null;
  assets?: HorrorAssetManager | null;
  externalSpecs?: ReadonlyArray<DntuExternalScareSpec>;
  reducedFlashing?: boolean;
}

export interface DntuScareUpdateParams {
  dtSec: number;
  floorId: DntuFloorId;
  camera: THREE.PerspectiveCamera;
  nowMs?: number;
  playerPos?: { x: number; y: number; z: number };
  cameraDir?: THREE.Vector3;
  playerYaw?: number;
  act?: DntuActId;
  hiding?: boolean;
  paused?: boolean;
  reducedFlashing?: boolean;
  scene?: THREE.Scene;
}

interface ActiveScareProp {
  id: string;
  floorId: DntuFloorId;
  group: THREE.Group;
  elapsedSec: number;
  durationSec: number;
  ownedDisposables: Array<{ dispose: () => void }>;
  onTick: (tNorm: number, elapsedSec: number, dtSec: number, camera: THREE.PerspectiveCamera) => void;
}

interface ArmedTurnTrapState {
  entityKind: DntuEntityKind;
  initialYaw: number | null;
  armedAtSec: number;
}

interface ActiveGhostCallInternal {
  callId: string;
  callerNameVi: string;
  callerSubVi: string;
  transcriptVi: string;
  elapsedSec: number;
  durationSec: number;
}

const DEFAULT_EYE_HEIGHT_M = 1.65;
const TURN_TRAP_THRESHOLD_RAD = THREE.MathUtils.degToRad(105);
const GHOST_CALL_CALLER_DEFAULT = 'LÊ NGỌC VY · K17-013 (HỒ SƠ ĐÃ XÓA)';
const GHOST_CALL_SUB_DEFAULT = 'CUỘC GỌI VIDEO ĐẾN · SÓNG NỘI BỘ 13Hz';
const GHOST_CALL_TRANSCRIPT_DEFAULT = 'Quân ơi... anh khóa cửa nhốt em mà...';

const GHOST_CALL_IMAGES: Record<'normal' | 'cursed' | 'smile', string> = {
  normal: '/dntu-horror/textures/memorial_vy_normal.webp',
  cursed: '/dntu-horror/textures/memorial_vy_cursed.webp',
  smile: '/horror/textures/vn-ghost-smile-face.png',
};

const BASE_HORROR_SOUNDS = new Set<string>([
  'ambient_building',
  'ambient_chase',
  'ambient_rain',
  'heartbeat_slow',
  'heartbeat_fast',
  'breath_eerie',
  'monster_breath',
  'monster_spot',
  'monster_growl',
  'jumpscare_1',
  'jumpscare_2',
  'jumpscare_3',
  'stinger_unease',
  'door_open',
  'door_close',
  'door_locked',
  'door_unlock',
  'locker_metal',
  'pickup_keys',
  'switch_click',
  'footstep_soft',
  'footstep_heavy',
  'typing_phantom',
  'phone_ring',
  'keypad_beep',
  'door_bang',
  'door_bolt',
  'compass_alarm',
  'red_surge',
  'ghost_laugh',
  'ghost_sob',
  'ghost_wail',
  'ghost_peace',
  'seal_ritual',
  'uncle_ba_chuckle',
]);

/**
 * Complete 28-Scare Multi-Floor Choreography Catalog covering all 7 `DntuFloorId`s
 * using verified walkable room coordinates.
 */
export const DNTU_DEFAULT_SCARE_CATALOG: readonly DntuScareTriggerSpec[] = [
  // =========================================================================
  // 1..4 — KHU A HIỆU BỘ (`nt-khu-a`)
  // =========================================================================
  {
    id: 'scare_01_khu_a_projector_hijack',
    index: 1,
    floorId: 'nt-khu-a',
    roomId: 'giang-duong-ly-thuyet',
    x: 5.5,
    y: 0.0,
    z: 6.5,
    radius: 4.2,
    triggerMode: 'proximity_or_gaze',
    gazeDwellSec: 0.35,
    gazeMaxDist: 6.8,
    choreography: 'projector_hijack_chairs',
    durationSec: 3.1,
    trauma: 0.88,
    fovPunchDeg: -8.5,
    flashPeak: 0.72,
    redSurgePeak: 0.58,
    glitchPeak: 0.86,
    bannerVi: 'MÁY CHIẾU GIẢNG ĐƯỜNG BỊ CHIẾM QUYỀN — HÀNG GHẾ ĐỒNG LOẠT ĐẬP SẬP XUỐNG SÀN!',
    primarySfx: 'jumpscare_2',
    secondarySfx: 'door_bang',
    poltergeist: true,
  },
  {
    id: 'scare_02_khu_a_corridor_locker_lunge',
    index: 2,
    floorId: 'nt-khu-a',
    roomId: 'sanh-hieu-bo-a',
    x: 13.0,
    y: 0.0,
    z: 18.2,
    radius: 3.4,
    triggerMode: 'proximity',
    choreography: 'locker_burst_lunge',
    durationSec: 2.3,
    trauma: 0.96,
    fovPunchDeg: -10.5,
    flashPeak: 0.82,
    redSurgePeak: 0.65,
    glitchPeak: 0.55,
    bannerVi: 'CÁNH TỦ SẮT HÀNH LANG BẬT TUNG — BÓNG TRẮNG LAO THẲNG RA TRƯỚC MẶT!',
    primarySfx: 'locker_metal',
    secondarySfx: 'jumpscare_1',
    entityLunge: 'entity_ngoc_vy',
  },
  {
    id: 'scare_03_khu_a_meeting_bloody_glass',
    index: 3,
    floorId: 'nt-khu-a',
    roomId: 'phong-hop-quoc-te',
    x: 14.7,
    y: 0.0,
    z: 8.0,
    radius: 3.8,
    triggerMode: 'proximity_or_gaze',
    gazeDwellSec: 0.32,
    gazeMaxDist: 6.0,
    choreography: 'bloody_glass_hands',
    durationSec: 3.0,
    trauma: 0.82,
    fovPunchDeg: 7.5,
    flashPeak: 0.48,
    redSurgePeak: 0.78,
    glitchPeak: 0.42,
    bannerVi: 'ĐÔI BÀN TAY ĐẪM MÁU ĐẬP MẠNH LÊN VÁCH KÍNH PHÒNG HỌP QUỐC TẾ!',
    primarySfx: 'door_bang',
    secondarySfx: 'ghost_wail',
  },
  {
    id: 'scare_04_khu_a_tv_studio_monitor_pop',
    index: 4,
    floorId: 'nt-khu-a',
    roomId: 'truong-quay-dntu',
    x: 22.2,
    y: 0.0,
    z: 6.5,
    radius: 3.2,
    triggerMode: 'proximity_or_gaze',
    gazeDwellSec: 0.36,
    gazeMaxDist: 5.8,
    choreography: 'monitor_face_pop',
    durationSec: 2.5,
    trauma: 0.9,
    fovPunchDeg: -9.0,
    flashPeak: 0.78,
    redSurgePeak: 0.54,
    glitchPeak: 0.95,
    bannerVi: 'MÀN HÌNH MONITOR TRƯỜNG QUAY DNTU NEWS NỔ NHIỄU — KHUÔN MẶT CƯỜI TRỒI RA KHỎI KÍNH!',
    primarySfx: 'dntu_mic_feedback',
    secondarySfx: 'jumpscare_3',
  },

  // =========================================================================
  // 5..8 — THƯ VIỆN TRUNG TÂM C (`nt-thu-vien-c`)
  // =========================================================================
  {
    id: 'scare_05_lib_c_flying_books_blackout',
    index: 5,
    floorId: 'nt-thu-vien-c',
    roomId: 'khu-doc-sach',
    x: 11.5,
    y: 0.0,
    z: 13.5,
    radius: 3.8,
    triggerMode: 'proximity',
    choreography: 'flying_books_poltergeist',
    durationSec: 3.8,
    trauma: 0.78,
    fovPunchDeg: 9.5,
    blackoutSec: 3.6,
    flashPeak: 0.44,
    redSurgePeak: 0.36,
    glitchPeak: 0.52,
    bannerVi: 'HÀNG CHỤC CUỐN SÁCH BAY VỌT KHỎI KỆ — CẦU DAO THƯ VIỆN SẬP TỐI ĐEN!',
    primarySfx: 'switch_click',
    secondarySfx: 'stinger_unease',
    poltergeist: true,
  },
  {
    id: 'scare_06_lib_c_bookshelf_crawler_drop',
    index: 6,
    floorId: 'nt-thu-vien-c',
    roomId: 'khu-doc-sach',
    x: 8.2,
    y: 0.0,
    z: 10.5,
    radius: 3.5,
    triggerMode: 'proximity',
    choreography: 'ceiling_crawler_drop',
    durationSec: 2.6,
    trauma: 0.98,
    fovPunchDeg: -11.0,
    flashPeak: 0.85,
    redSurgePeak: 0.72,
    glitchPeak: 0.64,
    bannerVi: 'MỘT THÂN XÁC VẶN VẸO RƠI THẲNG TỪ ĐỈNH GIÁ SÁCH XUỐNG NGAY TRƯỚC MẶT BẠN!',
    primarySfx: 'jumpscare_2',
    secondarySfx: 'monster_growl',
  },
  {
    id: 'scare_07_lib_c_opac_facetime_hijack',
    index: 7,
    floorId: 'nt-thu-vien-c',
    roomId: 'khu-opac-nhom',
    x: 11.0,
    y: 0.0,
    z: 4.2,
    radius: 3.5,
    triggerMode: 'proximity_or_gaze',
    gazeDwellSec: 0.35,
    gazeMaxDist: 5.6,
    choreography: 'opac_facetime_hijack',
    durationSec: 3.4,
    trauma: 0.84,
    fovPunchDeg: -7.5,
    flashPeak: 0.66,
    redSurgePeak: 0.6,
    glitchPeak: 0.92,
    bannerVi: 'MÁY TRA CỨU OPAC TỰ ĐỘNG GỌI VIDEO — HỒ SƠ K17-013 ĐANG GÀO KHÓC!',
    primarySfx: 'phone_ring',
    secondarySfx: 'dntu_pa_static',
    ghostCallTranscriptVi: 'Quân ơi... hồ sơ của em bị xóa khỏi OPAC rồi... anh khóa cửa nhốt em mà...',
  },
  {
    id: 'scare_08_lib_c_rfid_alarm_turn_trap',
    index: 8,
    floorId: 'nt-thu-vien-c',
    roomId: 'sanh-thu-vien',
    x: 11.0,
    y: 0.0,
    z: 20.5,
    radius: 3.4,
    triggerMode: 'proximity',
    choreography: 'rfid_alarm_trap',
    durationSec: 3.2,
    trauma: 0.62,
    fovPunchDeg: 6.0,
    flashPeak: 0.35,
    redSurgePeak: 0.5,
    glitchPeak: 0.45,
    bannerVi: 'CỔNG TỪ RFID BÁO ĐỘNG ĐỎ RỰC — ĐỪNG QUAY ĐẦU NHÌN LẠI PHÍA SAU!',
    primarySfx: 'compass_alarm',
    secondarySfx: 'keypad_beep',
    armTurnTrapEntity: 'entity_ngoc_vy',
  },

  // =========================================================================
  // 9..13 — TRUNG TÂM TÍCH HỢP KHU G — 2 TẦNG (`nt-khu-g`)
  // =========================================================================
  {
    id: 'scare_09_khu_g_ai_scanner_proctor_charge',
    index: 9,
    floorId: 'nt-khu-g',
    roomId: 'sanh-mot-cua',
    x: 7.0,
    y: 0.0,
    z: 11.5,
    radius: 3.8,
    triggerMode: 'proximity',
    choreography: 'proctor_hallway_charge',
    durationSec: 2.7,
    trauma: 0.95,
    fovPunchDeg: -10.0,
    flashPeak: 0.75,
    redSurgePeak: 0.92,
    glitchPeak: 0.76,
    bannerVi: 'CỔNG QUÉT AI BÁO LỖI ĐỎ — GIÁM THỊ ĐIỂM DANH ĐỎ LAO THẲNG TỚI TỪ CUỐI HÀNH LANG!',
    primarySfx: 'red_surge',
    secondarySfx: 'dntu_ruler_tap',
    entityLunge: 'entity_red_proctor',
  },
  {
    id: 'scare_10_khu_g_gym_mirror_apparition',
    index: 10,
    floorId: 'nt-khu-g',
    roomId: 'phong-gym-fitness',
    x: 18.5,
    y: 0.0,
    z: 12.0,
    radius: 3.6,
    triggerMode: 'proximity_or_gaze',
    gazeDwellSec: 0.4,
    gazeMaxDist: 6.2,
    choreography: 'mirror_behind_apparition',
    durationSec: 3.5,
    trauma: 0.7,
    fovPunchDeg: 5.5,
    flashPeak: 0.34,
    redSurgePeak: 0.48,
    glitchPeak: 0.4,
    bannerVi: 'TRONG GƯƠNG PHÒNG GYM CÓ NGƯỜI ĐỨNG SÁT SAU GÁY BẠN...',
    primarySfx: 'dntu_treadmill_hum',
    secondarySfx: 'breath_eerie',
    armTurnTrapEntity: 'entity_faceless_guest',
  },
  {
    id: 'scare_11_khu_g_t2_it_lab_broken_neck',
    index: 11,
    floorId: 'nt-khu-g',
    roomId: 'phong-tin-hoc-ke-toan',
    x: 6.2,
    y: 4.0,
    z: 14.0,
    radius: 4.2,
    triggerMode: 'proximity_or_gaze',
    gazeDwellSec: 0.35,
    gazeMaxDist: 6.5,
    choreography: 'seated_neck_snap',
    durationSec: 2.9,
    trauma: 0.92,
    fovPunchDeg: -9.5,
    flashPeak: 0.72,
    redSurgePeak: 0.64,
    glitchPeak: 0.78,
    bannerVi: 'SINH VIÊN NGỒI ĐẬP BÀN PHÍM TẦNG 2 ĐỘT NGỘT BẺ NGOẶT CỔ 180° CƯỜI VỚI BẠN!',
    primarySfx: 'typing_phantom',
    secondarySfx: 'monster_spot',
  },
  {
    id: 'scare_12_khu_g_t2_atrium_void_hands',
    index: 12,
    floorId: 'nt-khu-g',
    roomId: 'phong-tin-hoc-ke-toan',
    x: 12.5,
    y: 4.0,
    z: 10.0,
    radius: 3.6,
    triggerMode: 'proximity',
    choreography: 'bloody_glass_hands',
    durationSec: 2.8,
    trauma: 0.84,
    fovPunchDeg: 8.0,
    flashPeak: 0.52,
    redSurgePeak: 0.74,
    glitchPeak: 0.48,
    bannerVi: 'HÀNG CHỤC CÁNH TAY TÁI NHỢT TỪ GIẾNG TRỜI ĐẬP LÊN LAN CAN KÍNH TẦNG 2!',
    primarySfx: 'door_bang',
    secondarySfx: 'ghost_wail',
  },
  {
    id: 'scare_13_khu_g_t2_auditorium_curtain_shriek',
    index: 13,
    floorId: 'nt-khu-g',
    roomId: 'hoi-truong-g',
    x: 20.0,
    y: 4.0,
    z: 9.5,
    radius: 4.5,
    triggerMode: 'proximity_or_gaze',
    gazeDwellSec: 0.35,
    gazeMaxDist: 7.5,
    choreography: 'stage_curtain_drop',
    durationSec: 3.2,
    trauma: 0.94,
    fovPunchDeg: 11.5,
    flashPeak: 0.8,
    redSurgePeak: 0.7,
    glitchPeak: 0.72,
    bannerVi: 'RÈM NHUNG HỘI TRƯỜNG G SẬP XUỐNG — TIẾNG HÚ MICRO CHÓI TAI VANG VỌNG!',
    primarySfx: 'dntu_mic_feedback',
    secondarySfx: 'dntu_spotlight_boom',
  },

  // =========================================================================
  // 14..17 — NHÀ F CÔNG NGHỆ (`nt-nha-f`)
  // =========================================================================
  {
    id: 'scare_14_nha_f_corridor_sequential_tubes',
    index: 14,
    floorId: 'nt-nha-f',
    roomId: 'hanh-lang-innovation',
    x: 11.0,
    y: 0.0,
    z: 16.0,
    radius: 4.0,
    triggerMode: 'proximity',
    choreography: 'sequential_tubes_blackout',
    durationSec: 3.6,
    trauma: 0.76,
    fovPunchDeg: 10.0,
    blackoutSec: 3.4,
    flashPeak: 0.58,
    redSurgePeak: 0.44,
    glitchPeak: 0.62,
    bannerVi: 'BÓNG ĐÈN HUỲNH QUANG HÀNH LANG NỔ TỪNG BÓNG MỘT TIẾN THẲNG VỀ PHÍA BẠN!',
    primarySfx: 'switch_click',
    secondarySfx: 'breath_eerie',
  },
  {
    id: 'scare_15_nha_f_vr_mannequin_visor_lunge',
    index: 15,
    floorId: 'nt-nha-f',
    roomId: 'phong-vr-lab',
    x: 4.2,
    y: 0.0,
    z: 21.0,
    radius: 3.6,
    triggerMode: 'proximity_or_gaze',
    gazeDwellSec: 0.32,
    gazeMaxDist: 5.8,
    choreography: 'vr_mannequin_lunge',
    durationSec: 2.5,
    trauma: 0.97,
    fovPunchDeg: -11.5,
    flashPeak: 0.84,
    redSurgePeak: 0.68,
    glitchPeak: 0.94,
    bannerVi: 'MA-NƠ-CANH PHÒNG VR BẺ CỔ 180° — KÍNH ĐỎ RỰC LAO VỌT TỚI!',
    primarySfx: 'jumpscare_1',
    secondarySfx: 'dntu_uv_hum',
    entityLunge: 'entity_vr_hollow',
  },
  {
    id: 'scare_16_nha_f_3d_printer_severed_hand',
    index: 16,
    floorId: 'nt-nha-f',
    roomId: 'khu-in-3d-src',
    x: 4.5,
    y: 0.0,
    z: 6.8,
    radius: 3.3,
    triggerMode: 'proximity',
    choreography: 'printer_severed_hand',
    durationSec: 3.2,
    trauma: 0.74,
    fovPunchDeg: -6.5,
    flashPeak: 0.42,
    redSurgePeak: 0.62,
    glitchPeak: 0.58,
    bannerVi: 'BÀN TAY NHỰA ĐỎ TRONG LỒNG MÁY IN 3D CO GIẬT CÀO KÍNH — CÓ TIẾNG THỞ SAU LƯNG!',
    primarySfx: 'dntu_printer_whir',
    secondarySfx: 'stinger_unease',
    armTurnTrapEntity: 'entity_vr_hollow',
  },
  {
    id: 'scare_17_nha_f_smc_24v_arc_crawler',
    index: 17,
    floorId: 'nt-nha-f',
    roomId: 'phong-dien-tu-smc',
    x: 17.5,
    y: 0.0,
    z: 14.0,
    radius: 3.6,
    triggerMode: 'proximity',
    choreography: 'smc_arc_crawler',
    durationSec: 2.8,
    trauma: 0.9,
    fovPunchDeg: -8.5,
    flashPeak: 0.88,
    redSurgePeak: 0.56,
    glitchPeak: 0.74,
    bannerVi: 'TỦ ĐIỆN SMC 24V PHÓNG HỒ QUANG NỔ TUNG — BÓNG ĐEN BÒ VỌT QUA CHÂN BẠN!',
    primarySfx: 'switch_click',
    secondarySfx: 'monster_growl',
    poltergeist: true,
  },

  // =========================================================================
  // 18..21 — KHỐI B KHÁCH SẠN 5 SAO (`nt-khoi-b`)
  // =========================================================================
  {
    id: 'scare_18_khoi_b_reception_bell_dart',
    index: 18,
    floorId: 'nt-khoi-b',
    roomId: 'sanh-khoi-b',
    x: 12.0,
    y: 0.0,
    z: 17.5,
    radius: 4.0,
    triggerMode: 'proximity',
    choreography: 'reception_bell_dart',
    durationSec: 2.8,
    trauma: 0.68,
    fovPunchDeg: 6.5,
    flashPeak: 0.32,
    redSurgePeak: 0.42,
    glitchPeak: 0.38,
    bannerVi: 'CHUÔNG LỄ TÂN TỰ ĐỔ LENG KENG — MỘT BÓNG KHÁCH KHÔNG MẶT VỤT QUA KHUNG CỬA!',
    primarySfx: 'dntu_bell_distorted',
    secondarySfx: 'footstep_heavy',
  },
  {
    id: 'scare_19_khoi_b_banquet_tablecloth_shatter',
    index: 19,
    floorId: 'nt-khoi-b',
    roomId: 'nha-hang-khach-san',
    x: 6.8,
    y: 0.0,
    z: 7.5,
    radius: 3.8,
    triggerMode: 'proximity',
    choreography: 'banquet_tablecloth_shatter',
    durationSec: 3.2,
    trauma: 0.89,
    fovPunchDeg: -9.0,
    flashPeak: 0.68,
    redSurgePeak: 0.66,
    glitchPeak: 0.6,
    bannerVi: 'KHĂN TRẢI BÀN TIỆC DỰNG ĐỨNG THÀNH HÌNH NGƯỜI KHÔNG MẶT — LY PHA LÊ NỔ VỠ TAN!',
    primarySfx: 'jumpscare_2',
    secondarySfx: 'ghost_wail',
    entityLunge: 'entity_faceless_guest',
    poltergeist: true,
  },
  {
    id: 'scare_20_khoi_b_suite_vanity_cursed_portrait',
    index: 20,
    floorId: 'nt-khoi-b',
    roomId: 'buong-phong-5-sao',
    x: 17.8,
    y: 0.0,
    z: 5.5,
    radius: 3.2,
    triggerMode: 'proximity_or_gaze',
    gazeDwellSec: 0.38,
    gazeMaxDist: 5.4,
    choreography: 'vanity_cursed_portrait',
    durationSec: 3.8,
    trauma: 0.78,
    fovPunchDeg: -7.0,
    flashPeak: 0.5,
    redSurgePeak: 0.82,
    glitchPeak: 0.7,
    bannerVi: 'CHÂN DUNG TRÊN BÀN TRANG ĐIỂM VIP RỈ MÁU ĐỎ THẪM — ÁNH MẮT LIẾC THEO BẠN!',
    primarySfx: 'seal_ritual',
    secondarySfx: 'ghost_sob',
    cursedPortrait: true,
  },
  {
    id: 'scare_21_khoi_b_suite_under_bed_ankle_grab',
    index: 21,
    floorId: 'nt-khoi-b',
    roomId: 'buong-phong-5-sao',
    x: 17.5,
    y: 0.0,
    z: 9.0,
    radius: 3.0,
    triggerMode: 'proximity',
    choreography: 'under_bed_ankle_grab',
    durationSec: 2.3,
    trauma: 0.96,
    fovPunchDeg: -10.5,
    flashPeak: 0.76,
    redSurgePeak: 0.74,
    glitchPeak: 0.54,
    bannerVi: 'ĐÔI TAY TÁI NHỢT TỪ GẦM GIƯỜNG 5 SAO LAO RA CHỘP LẤY CỔ CHÂN BẠN!',
    primarySfx: 'jumpscare_1',
    secondarySfx: 'monster_growl',
  },

  // =========================================================================
  // 22..25 — KÝ TÚC XÁ KHỐI D — 2 TẦNG (`nt-ktx-d`)
  // =========================================================================
  {
    id: 'scare_22_ktx_d_canteen_trays_freezer_bang',
    index: 22,
    floorId: 'nt-ktx-d',
    roomId: 'canteen-dntu',
    x: 9.5,
    y: 0.0,
    z: 9.5,
    radius: 3.8,
    triggerMode: 'proximity',
    choreography: 'canteen_trays_freezer',
    durationSec: 3.0,
    trauma: 0.85,
    fovPunchDeg: 8.0,
    flashPeak: 0.48,
    redSurgePeak: 0.52,
    glitchPeak: 0.46,
    bannerVi: 'KHAY CƠM INOX CANTEEN ĐỔ SẬP LOẢNG XOẢNG — CỬA KHO ĐÔNG LẠNH BỊ ĐẬP DỮ DỘI!',
    primarySfx: 'locker_metal',
    secondarySfx: 'door_bang',
    poltergeist: true,
  },
  {
    id: 'scare_23_ktx_d_stairwell_shadow_peek',
    index: 23,
    floorId: 'nt-ktx-d',
    roomId: 'canteen-dntu',
    x: 16.5,
    y: 1.8,
    z: 4.5,
    radius: 3.6,
    triggerMode: 'proximity_or_gaze',
    gazeDwellSec: 0.25,
    gazeMaxDist: 6.5,
    choreography: 'stairwell_shadow_peek',
    durationSec: 2.2,
    trauma: 0.66,
    fovPunchDeg: -6.0,
    flashPeak: 0.28,
    redSurgePeak: 0.38,
    glitchPeak: 0.35,
    bannerVi: 'CÓ CÁI ĐẦU NGHIÊNG LÉN NHÌN BẠN TỪ CHIẾU NGHỈ CẦU THANG KÝ TÚC XÁ!',
    primarySfx: 'stinger_unease',
    secondarySfx: 'footstep_soft',
  },
  {
    id: 'scare_24_ktx_d_dorm_bunk_curtain_hanging_drop',
    index: 24,
    floorId: 'nt-ktx-d',
    roomId: 'phong-o-ktx',
    x: 8.5,
    y: 3.6,
    z: 8.8,
    radius: 3.4,
    triggerMode: 'proximity',
    choreography: 'dorm_bunk_curtain_drop',
    durationSec: 2.7,
    trauma: 0.99,
    fovPunchDeg: -12.0,
    flashPeak: 0.86,
    redSurgePeak: 0.84,
    glitchPeak: 0.78,
    bannerVi: 'RÈM GIƯỜNG TẦNG TRÊN TỰ KÉO TOẠC — BÓNG MA TREO NGƯỢC RƠI THẲNG XUỐNG TRƯỚC MẶT!',
    primarySfx: 'jumpscare_3',
    secondarySfx: 'ghost_wail',
    entityLunge: 'entity_ngoc_vy',
  },
  {
    id: 'scare_25_ktx_d_dorm_door_pounding_fingers',
    index: 25,
    floorId: 'nt-ktx-d',
    roomId: 'phong-o-ktx',
    x: 8.5,
    y: 3.6,
    z: 14.5,
    radius: 3.5,
    triggerMode: 'proximity',
    choreography: 'dorm_door_creeping_fingers',
    durationSec: 3.2,
    trauma: 0.86,
    fovPunchDeg: 7.5,
    flashPeak: 0.44,
    redSurgePeak: 0.68,
    glitchPeak: 0.5,
    bannerVi: 'CỬA PHÒNG KTX BỊ ĐẬP RẦM RẦM — NHỮNG NGÓN TAY DÀI NGOẰNG LUỒN QUA KHE CỬA!',
    primarySfx: 'door_bang',
    secondarySfx: 'dntu_ruler_tap',
  },

  // =========================================================================
  // 26..28 — KHUÔN VIÊN NGOÀI TRỜI (`khuon-vien-dntu`)
  // =========================================================================
  {
    id: 'scare_26_campus_parking_car_alarm_windshield',
    index: 26,
    floorId: 'khuon-vien-dntu',
    roomId: 'khu-do-xe',
    x: 10.5,
    y: 0.0,
    z: 160.0,
    radius: 6.5,
    triggerMode: 'proximity',
    choreography: 'car_alarm_windshield',
    durationSec: 3.2,
    trauma: 0.88,
    fovPunchDeg: -8.5,
    flashPeak: 0.7,
    redSurgePeak: 0.72,
    glitchPeak: 0.52,
    bannerVi: 'CÒI BÁO ĐỘNG Ô TÔ HÚ CHÓI TAI — MẶT MÁU ĐẬP MẠNH LÊN KÍNH CHẮN GIÓ!',
    primarySfx: 'compass_alarm',
    secondarySfx: 'door_bang',
  },
  {
    id: 'scare_27_campus_paradise_pool_drowning_hands',
    index: 27,
    floorId: 'khuon-vien-dntu',
    roomId: 'ho-boi-paradise',
    x: 105.0,
    y: 0.0,
    z: 140.0,
    radius: 7.2,
    triggerMode: 'proximity',
    choreography: 'pool_splash_drowning_hands',
    durationSec: 3.3,
    trauma: 0.84,
    fovPunchDeg: 8.5,
    flashPeak: 0.52,
    redSurgePeak: 0.58,
    glitchPeak: 0.46,
    bannerVi: 'MẶT NƯỚC HỒ BƠI PARADISE TUNG BỌT ĐÊM KHUYA — NHỮNG CÁNH TAY CHẾT ĐUỐI VƯƠN LÊN BỜ!',
    primarySfx: 'dntu_pool_splash',
    secondarySfx: 'ghost_wail',
  },
  {
    id: 'scare_28_campus_stage_led_weeping_eyes_call',
    index: 28,
    floorId: 'khuon-vien-dntu',
    roomId: 'cong-vien-san-khau',
    x: 71.8,
    y: 0.0,
    z: 76.0,
    radius: 8.5,
    triggerMode: 'proximity_or_gaze',
    gazeDwellSec: 0.35,
    gazeMaxDist: 16.0,
    choreography: 'stage_led_ghost_call',
    durationSec: 4.4,
    trauma: 0.9,
    fovPunchDeg: 10.5,
    flashPeak: 0.74,
    redSurgePeak: 0.82,
    glitchPeak: 0.96,
    bannerVi: 'MÀN HÌNH LED SÂN KHẤU HIỆN ĐÔI MẮT KHÓC MÁU K17 — ĐIỆN THOẠI BẠN BỊ CHIẾM SÓNG!',
    primarySfx: 'dntu_spotlight_boom',
    secondarySfx: 'dntu_pa_static',
    voiceId: 'vo_vy_memory',
    cursedPortrait: true,
    ghostCallTranscriptVi: 'Quân ơi... anh khóa cửa nhốt em mà... nhìn lên màn hình điểm danh K17 đi...',
  },
] as const;

const KNOWN_CHOREOGRAPHIES = new Set<DntuScareChoreographyKind>([
  'projector_hijack_chairs',
  'locker_burst_lunge',
  'bloody_glass_hands',
  'monitor_face_pop',
  'flying_books_poltergeist',
  'ceiling_crawler_drop',
  'opac_facetime_hijack',
  'rfid_alarm_trap',
  'proctor_hallway_charge',
  'mirror_behind_apparition',
  'seated_neck_snap',
  'stage_curtain_drop',
  'sequential_tubes_blackout',
  'vr_mannequin_lunge',
  'printer_severed_hand',
  'smc_arc_crawler',
  'reception_bell_dart',
  'banquet_tablecloth_shatter',
  'vanity_cursed_portrait',
  'under_bed_ankle_grab',
  'canteen_trays_freezer',
  'stairwell_shadow_peek',
  'dorm_bunk_curtain_drop',
  'dorm_door_creeping_fingers',
  'car_alarm_windshield',
  'pool_splash_drowning_hands',
  'stage_led_ghost_call',
  'turn_around_apparition',
]);

function normalizeAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function normalizeExternalSpec(ext: DntuExternalScareSpec, fallbackIndex: number): DntuScareTriggerSpec {
  const rawChoreo = ext.choreography ?? ext.kind ?? '';
  const choreography: DntuScareChoreographyKind = KNOWN_CHOREOGRAPHIES.has(
    rawChoreo as DntuScareChoreographyKind,
  )
    ? (rawChoreo as DntuScareChoreographyKind)
    : ext.ghostCallTranscriptVi
      ? 'opac_facetime_hijack'
      : ext.cursedPortrait
        ? 'vanity_cursed_portrait'
        : ext.poltergeist
          ? 'flying_books_poltergeist'
          : 'locker_burst_lunge';

  const durationSec = ext.durationSec ?? (typeof ext.durationMs === 'number' ? ext.durationMs / 1000 : 2.8);
  const blackoutSec =
    ext.blackoutSec ?? (typeof ext.blackoutMs === 'number' ? ext.blackoutMs / 1000 : undefined);

  return {
    id: ext.id,
    index: fallbackIndex,
    floorId: ext.floorId,
    roomId: ext.roomId,
    x: ext.x,
    y: ext.y ?? 0,
    z: ext.z,
    radius: ext.radius ?? ext.triggerRadius ?? (ext.floorId === 'khuon-vien-dntu' ? 6.5 : 3.6),
    triggerMode: ext.triggerMode ?? (ext.gazeDwellSec ? 'proximity_or_gaze' : 'proximity'),
    gazeDwellSec: ext.gazeDwellSec,
    gazeMaxDist: ext.gazeMaxDist,
    choreography,
    durationSec: Math.max(0.8, durationSec),
    trauma: ext.trauma ?? 0.85,
    fovPunchDeg: ext.fovPunchDeg ?? -8.5,
    blackoutSec,
    flashPeak: ext.flashPeak ?? 0.65,
    redSurgePeak: ext.redSurgePeak ?? 0.58,
    glitchPeak: ext.glitchPeak ?? 0.6,
    bannerVi: ext.bannerVi ?? ext.whisperVi ?? 'CÓ HIỆN TƯỢNG DỊ THƯỜNG VỪA XẢY RA TRONG BÓNG TỐI!',
    primarySfx: ext.primarySfx ?? ext.sfx ?? 'jumpscare_1',
    secondarySfx: ext.secondarySfx,
    voiceId: ext.voiceId,
    entityLunge: ext.entityLunge ?? ext.entityKind,
    poltergeist: ext.poltergeist,
    cursedPortrait: ext.cursedPortrait,
    armTurnTrapEntity: ext.armTurnTrapEntity,
    ghostCallTranscriptVi: ext.ghostCallTranscriptVi,
    minAct: ext.minAct,
  };
}

function buildHorrorScreenCanvasTexture(
  header: string,
  sub: string,
  mode: 'demon_Hijack' | 'bloody_hands' | 'weeping_eyes' | 'cursed_portrait',
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 320;
  const ctx = c.getContext('2d');
  if (ctx) {
    if (mode === 'bloody_hands') {
      ctx.clearRect(0, 0, 512, 320);
      ctx.fillStyle = 'rgba(20, 4, 8, 0.34)';
      ctx.fillRect(0, 0, 512, 320);
      const drawPalm = (cx: number, cy: number, scale: number, tilt: number) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tilt);
        ctx.scale(scale, scale);
        ctx.fillStyle = 'rgba(155, 12, 18, 0.92)';
        ctx.beginPath();
        ctx.ellipse(0, 14, 34, 42, 0, 0, Math.PI * 2);
        ctx.fill();
        const fingerOffsets: Array<[number, number, number]> = [
          [-34, -22, -0.35],
          [-18, -48, -0.14],
          [-2, -56, 0.0],
          [15, -50, 0.12],
          [31, -34, 0.28],
        ];
        for (const [fx, fy, rot] of fingerOffsets) {
          ctx.save();
          ctx.translate(fx, fy);
          ctx.rotate(rot);
          ctx.beginPath();
          ctx.ellipse(0, 0, 8, 28, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        // Dripping crimson streaks
        ctx.fillStyle = 'rgba(120, 6, 12, 0.86)';
        for (let d = -22; d <= 22; d += 11) {
          ctx.fillRect(d - 2.5, 44, 5, 65 + Math.abs(d) * 1.8);
        }
        ctx.restore();
      };
      drawPalm(156, 134, 1.12, -0.18);
      drawPalm(352, 144, 1.08, 0.21);
    } else {
      ctx.fillStyle = '#07050c';
      ctx.fillRect(0, 0, 512, 320);
      // Scanline CRT stripes
      ctx.fillStyle = 'rgba(239, 68, 68, 0.12)';
      for (let y = 0; y < 320; y += 6) {
        ctx.fillRect(0, y, 512, 2);
      }

      // Glowing crimson weeping eyes
      const drawWeepingEye = (ex: number, ey: number) => {
        const grad = ctx.createRadialGradient(ex, ey, 4, ex, ey, 48);
        grad.addColorStop(0, '#ff2a2a');
        grad.addColorStop(0.35, '#991b1b');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(ex, ey, 46, 26, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#fef2f2';
        ctx.beginPath();
        ctx.ellipse(ex, ey, 10, 14, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#09090b';
        ctx.beginPath();
        ctx.arc(ex, ey, 5, 0, Math.PI * 2);
        ctx.fill();

        // Blood tear streaks
        ctx.fillStyle = 'rgba(185, 28, 28, 0.88)';
        ctx.fillRect(ex - 4, ey + 18, 8, 96);
        ctx.fillRect(ex + 9, ey + 22, 4, 72);
      };
      drawWeepingEye(184, 128);
      drawWeepingEye(328, 128);

      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 4;
      ctx.strokeRect(12, 12, 488, 296);

      ctx.fillStyle = '#fecaca';
      ctx.font = 'bold 24px "Segoe UI", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(header, 256, 52);

      ctx.fillStyle = '#f87171';
      ctx.font = 'bold 18px "Segoe UI", monospace';
      ctx.fillText(sub, 256, 276);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Jumpscare Choreography & Psychological Terror Systems Director for
 * "HỌC KỲ THỨ 13 — ĐÊM KHÓA CỔNG DNTU".
 *
 * - Drives 28 handcrafted multi-floor 3D jumpscares & psychological haunts across all 7 `DntuFloorId`s
 *   (plus seamless ingestion of external `DntuExternalScareSpec[]` catalogs).
 * - Supports `armTurnAroundTrap(entityKind)` (`> 105°` yaw turn detonation at `1.35m` in front of camera)
 *   and `triggerManualScare(scareIdOrKind)` for instant debug / E2E verification.
 * - Spawns & animates temporary 3D scare props in `THREE.Scene` with 100% deterministic GPU disposal (`0` leaks).
 * - Strictly honors `reducedFlashing` accessibility safe mode.
 */
export class DntuScareDirector {
  private scene: THREE.Scene;
  private readonly audio: DntuHorrorAudio | null;
  private readonly assets: HorrorAssetManager | null;

  private catalog: DntuScareTriggerSpec[];
  private reducedFlashing = false;
  private activeFloorId: DntuFloorId | null = null;
  private clockSec = 0;

  // Trigger tracking & dwell timers
  private readonly triggeredIds = new Set<string>();
  private readonly gazeDwellSec = new Map<string, number>();
  private globalCooldownUntilSec = 0;

  // Camera trauma & screen post-fx envelopes
  private trauma = 0;
  private pitchKickY = 0;
  private fovPunchDeg = 0;
  private fovTargetHoldSec = 0;
  private blackoutRemainingSec = 0;
  private blackoutPeak = 0.92;
  private flashValue = 0;
  private redSurgeValue = 0;
  private glitchValue = 0;
  private cursedPortraitRemainingSec = 0;

  // Banner & one-frame impulse signals
  private bannerVi: string | null = null;
  private bannerRemainingSec = 0;
  private pendingEntityLunge: DntuEntityKind | null = null;
  private pendingPoltergeistAt: [number, number, number] | null = null;

  // Diegetic Ghost FaceTime hijack state
  private activeGhostCall: ActiveGhostCallInternal | null = null;
  private ghostCallSeq = 0;

  // Turn-around trap (`> 105°` yaw rotation from armed orientation)
  private turnTrap: ArmedTurnTrapState | null = null;
  private lastCameraYaw: number | null = null;
  private lastCamera: THREE.PerspectiveCamera | null = null;

  // Active temporary 3D props in `THREE.Scene` + cached shared textures
  private readonly activeProps: ActiveScareProp[] = [];
  private ghostSmileTex: THREE.Texture | null = null;
  private vyFaceTex: THREE.Texture | null = null;
  private proctorFaceTex: THREE.Texture | null = null;
  private cursedMemorialTex: THREE.Texture | null = null;
  private readonly ownedSharedTextures: THREE.Texture[] = [];
  private disposed = false;

  private readonly tmpFwd = new THREE.Vector3();
  private readonly tmpFlatFwd = new THREE.Vector3();

  constructor(
    sceneOrOptions: THREE.Scene | DntuScareDirectorOptions,
    audio?: DntuHorrorAudio | null,
    assets?: HorrorAssetManager | null,
    externalSpecs?: ReadonlyArray<DntuExternalScareSpec>,
  ) {
    if ('isScene' in sceneOrOptions && sceneOrOptions.isScene) {
      this.scene = sceneOrOptions;
      this.audio = audio ?? null;
      this.assets = assets ?? null;
      this.catalog = [...DNTU_DEFAULT_SCARE_CATALOG];
      if (externalSpecs && externalSpecs.length > 0) {
        this.setExternalCatalog(externalSpecs, true);
      }
    } else {
      const opts = sceneOrOptions as DntuScareDirectorOptions;
      this.scene = opts.scene;
      this.audio = opts.audio ?? null;
      this.assets = opts.assets ?? null;
      this.reducedFlashing = Boolean(opts.reducedFlashing);
      this.catalog = [...DNTU_DEFAULT_SCARE_CATALOG];
      if (opts.externalSpecs && opts.externalSpecs.length > 0) {
        this.setExternalCatalog(opts.externalSpecs, true);
      }
    }

    this.preloadSharedTextures();
  }

  private preloadSharedTextures(): void {
    const loadTex = (url: string, assign: (t: THREE.Texture) => void): void => {
      if (this.assets) {
        void this.assets.loadTexture(url).then((tex) => {
          if (tex && !this.disposed) assign(tex);
        });
      } else if (typeof window !== 'undefined') {
        const loader = new THREE.TextureLoader();
        loader.load(
          url,
          (tex) => {
            if (this.disposed) {
              tex.dispose();
              return;
            }
            tex.colorSpace = THREE.SRGBColorSpace;
            this.ownedSharedTextures.push(tex);
            assign(tex);
          },
          undefined,
          () => undefined,
        );
      }
    };

    loadTex('/horror/textures/vn-ghost-smile-face.png', (t) => {
      this.ghostSmileTex = t;
    });
    loadTex('/dntu-horror/textures/ngoc_vy_face.webp', (t) => {
      this.vyFaceTex = t;
    });
    loadTex('/dntu-horror/textures/proctor_face.webp', (t) => {
      this.proctorFaceTex = t;
    });
    loadTex('/horror/textures/portrait-demon.webp', (t) => {
      this.cursedMemorialTex = t;
    });
  }

  public setReducedFlashing(enabled: boolean): void {
    this.reducedFlashing = enabled;
  }

  /**
   * Merges or replaces the built-in 28-scare catalog with external `@cozy/game-data` specs.
   */
  public setExternalCatalog(specs: ReadonlyArray<DntuExternalScareSpec>, mergeWithDefaults = true): void {
    if (!mergeWithDefaults) {
      this.catalog = specs.map((s, idx) => normalizeExternalSpec(s, idx + 1));
      return;
    }
    const merged = new Map<string, DntuScareTriggerSpec>();
    for (const def of DNTU_DEFAULT_SCARE_CATALOG) {
      merged.set(def.id, def);
    }
    let nextIdx = DNTU_DEFAULT_SCARE_CATALOG.length + 1;
    for (const ext of specs) {
      const normalized = normalizeExternalSpec(ext, merged.get(ext.id)?.index ?? nextIdx);
      // Deduplicate against any default scare at virtually the same spot (< 2.4m XZ & < 1.5m Y) with the same choreography
      if (!merged.has(ext.id)) {
        for (const [defId, defSpec] of merged.entries()) {
          if (
            defSpec.floorId === normalized.floorId &&
            defSpec.choreography === normalized.choreography &&
            Math.hypot(defSpec.x - normalized.x, defSpec.z - normalized.z) < 2.4 &&
            Math.abs(defSpec.y - normalized.y) < 1.5
          ) {
            merged.delete(defId);
            break;
          }
        }
        nextIdx++;
      }
      merged.set(ext.id, normalized);
    }
    this.catalog = Array.from(merged.values());
  }

  public getCatalog(): readonly DntuScareTriggerSpec[] {
    return this.catalog;
  }

  public getTriggeredIds(): string[] {
    return Array.from(this.triggeredIds);
  }

  public isTurnAroundTrapArmed(): boolean {
    return this.turnTrap !== null;
  }

  public resetRun(scene: THREE.Scene = this.scene): void {
    this.triggeredIds.clear();
    this.gazeDwellSec.clear();
    this.turnTrap = null;
    this.activeGhostCall = null;
    this.trauma = 0;
    this.pitchKickY = 0;
    this.fovPunchDeg = 0;
    this.blackoutRemainingSec = 0;
    this.flashValue = 0;
    this.redSurgeValue = 0;
    this.glitchValue = 0;
    this.cursedPortraitRemainingSec = 0;
    this.bannerVi = null;
    this.bannerRemainingSec = 0;
    this.pendingEntityLunge = null;
    this.pendingPoltergeistAt = null;
    this.globalCooldownUntilSec = 0;
    this.clearFloorProps(scene);
  }

  /**
   * Arms a psychological behind-the-back trap (e.g. right after picking up a key item or reading a note).
   * Waits until the player rotates their camera `> 105°` from the initial yaw, then detonates a 3D apparition
   * `1.35m` directly in front of them with violent camera trauma & HRTF shriek!
   */
  public armTurnAroundTrap(entityKind: DntuEntityKind = 'entity_ngoc_vy', initialYaw?: number): void {
    this.turnTrap = {
      entityKind,
      initialYaw:
        typeof initialYaw === 'number' && Number.isFinite(initialYaw)
          ? normalizeAngleRad(initialYaw)
          : this.lastCameraYaw,
      armedAtSec: this.clockSec,
    };
    this.playSpatialSfx('breath_eerie', undefined, 0.55, 'monster');
  }

  public triggerGhostCall(
    transcriptVi: string = GHOST_CALL_TRANSCRIPT_DEFAULT,
    callerNameVi: string = GHOST_CALL_CALLER_DEFAULT,
    durationSec = 7.4,
  ): void {
    this.ghostCallSeq += 1;
    this.activeGhostCall = {
      callId: `ghost_call_${this.ghostCallSeq}`,
      callerNameVi,
      callerSubVi: GHOST_CALL_SUB_DEFAULT,
      transcriptVi,
      elapsedSec: 0,
      durationSec,
    };
    this.glitchValue = Math.max(this.glitchValue, this.reducedFlashing ? 0.28 : 0.85);
    this.playSpatialSfx('phone_ring', undefined, 0.88, 'ui');
    this.playSpatialSfx('ghost_sob', undefined, 0.65, 'monster');
  }

  public dismissGhostCall(): void {
    if (!this.activeGhostCall) return;
    this.activeGhostCall = null;
    this.playSpatialSfx('switch_click', undefined, 0.7, 'ui');
  }

  /**
   * Fires any scare immediately by catalog `id`, index (`"1"`..`"28"`), `choreography`, `roomId`,
   * `"ghost_call"`, `"turn_around_trap"`, or `DntuEntityKind` — designed for debug & E2E verification.
   */
  public triggerManualScare(scareIdOrKind: string, scene: THREE.Scene = this.scene): string | null {
    if (this.disposed) return null;
    this.scene = scene;
    const query = scareIdOrKind.trim().toLowerCase();

    if (query === 'ghost_call' || query === 'facetime') {
      this.triggerGhostCall();
      this.showBanner('CUỘC GỌI VIDEO BÍ ẨN TỪ HỒ SƠ ĐÃ XÓA K17-013!', 4.2);
      return 'ghost_call';
    }

    if (query === 'turn_around_trap' || query === 'turn_trap') {
      this.armTurnAroundTrap('entity_ngoc_vy');
      return 'turn_around_trap';
    }

    if (
      query === 'entity_ngoc_vy' ||
      query === 'entity_red_proctor' ||
      query === 'entity_vr_hollow' ||
      query === 'entity_faceless_guest'
    ) {
      this.detonateTurnAroundApparition(query as DntuEntityKind);
      return query;
    }

    const numericIndex = Number(query);
    const matched =
      this.catalog.find((s) => s.id.toLowerCase() === query) ??
      (Number.isInteger(numericIndex) && numericIndex >= 1
        ? this.catalog.find((s) => s.index === numericIndex)
        : undefined) ??
      this.catalog.find((s) => s.choreography.toLowerCase() === query) ??
      this.catalog.find(
        (s) => s.id.toLowerCase().includes(query) || (s.roomId && s.roomId.toLowerCase() === query),
      );

    if (!matched) return null;

    const cam = this.lastCamera;
    const manualCtx = cam
      ? {
          px: cam.position.x,
          py: Math.max(0, cam.position.y - DEFAULT_EYE_HEIGHT_M),
          pz: cam.position.z,
          camera: cam,
        }
      : undefined;
    this.executeScareSpec(matched, manualCtx, true);
    return matched.id;
  }

  public update(params: DntuScareUpdateParams): DntuScareFrameOutput {
    const {
      dtSec: rawDt,
      floorId,
      camera,
      playerPos,
      cameraDir,
      playerYaw,
      act = 1,
      hiding = false,
      paused = false,
      reducedFlashing,
      scene,
    } = params;

    if (scene && scene !== this.scene) {
      this.clearFloorProps(this.scene);
      this.scene = scene;
    }
    if (typeof reducedFlashing === 'boolean') {
      this.reducedFlashing = reducedFlashing;
    }

    const dtSec = Math.max(0, Math.min(0.1, rawDt));

    // Automatically purge temporary 3D scare props & transient banner/envelopes if the active sole-scene floor changed!
    if (this.activeFloorId !== null && this.activeFloorId !== floorId) {
      this.clearFloorProps(this.scene);
      this.gazeDwellSec.clear();
      this.turnTrap = null;
      this.bannerVi = null;
      this.bannerRemainingSec = 0;
      this.trauma = 0;
      this.flashValue = 0;
      this.redSurgeValue = 0;
      this.glitchValue = 0;
    }
    this.activeFloorId = floorId;
    this.lastCamera = camera;

    if (paused || this.disposed) {
      return this.buildFrameOutput(0);
    }

    this.clockSec += dtSec;

    // 1. Decay trauma, flash, redSurge, glitch, FOV, blackout, cursedPortrait, and banner envelopes
    this.trauma = Math.max(0, this.trauma - dtSec * 0.72);
    this.pitchKickY *= Math.pow(0.08, dtSec);
    if (this.fovTargetHoldSec > 0) {
      this.fovTargetHoldSec = Math.max(0, this.fovTargetHoldSec - dtSec);
    } else {
      this.fovPunchDeg *= Math.pow(0.12, dtSec);
      if (Math.abs(this.fovPunchDeg) < 0.05) this.fovPunchDeg = 0;
    }
    this.blackoutRemainingSec = Math.max(0, this.blackoutRemainingSec - dtSec);
    this.flashValue = Math.max(0, this.flashValue - dtSec * 2.15);
    this.redSurgeValue = Math.max(0, this.redSurgeValue - dtSec * 1.15);
    this.glitchValue = Math.max(0, this.glitchValue - dtSec * 1.05);
    this.cursedPortraitRemainingSec = Math.max(0, this.cursedPortraitRemainingSec - dtSec);
    if (this.bannerRemainingSec > 0) {
      this.bannerRemainingSec = Math.max(0, this.bannerRemainingSec - dtSec);
      if (this.bannerRemainingSec <= 0) this.bannerVi = null;
    }

    // 2. Compute camera forward basis & yaw
    if (cameraDir) {
      this.tmpFwd.copy(cameraDir);
    } else {
      camera.getWorldDirection(this.tmpFwd);
    }
    this.tmpFlatFwd.set(this.tmpFwd.x, 0, this.tmpFwd.z);
    if (this.tmpFlatFwd.lengthSq() > 1e-6) {
      this.tmpFlatFwd.normalize();
    } else {
      this.tmpFlatFwd.set(0, 0, -1);
    }

    const currentYaw =
      typeof playerYaw === 'number' && Number.isFinite(playerYaw)
        ? normalizeAngleRad(playerYaw)
        : Math.atan2(-this.tmpFlatFwd.x, -this.tmpFlatFwd.z);
    this.lastCameraYaw = currentYaw;

    const px = playerPos ? playerPos.x : camera.position.x;
    const py = playerPos ? playerPos.y : Math.max(0, camera.position.y - DEFAULT_EYE_HEIGHT_M);
    const pz = playerPos ? playerPos.z : camera.position.z;

    // 3. Evaluate armed Turn-Around Trap (`> 105°` yaw rotation from armed yaw)
    if (this.turnTrap && !hiding) {
      if (this.turnTrap.initialYaw === null) {
        this.turnTrap.initialYaw = currentYaw;
      } else {
        const yawDelta = Math.abs(normalizeAngleRad(currentYaw - this.turnTrap.initialYaw));
        if (yawDelta > TURN_TRAP_THRESHOLD_RAD) {
          const trapEntity = this.turnTrap.entityKind;
          this.turnTrap = null;
          this.detonateTurnAroundApparition(trapEntity, camera, py);
        }
      }
    }

    // 4. Evaluate active floor's catalog triggers (proximity + deterministic gaze dwell)
    if (!hiding && this.clockSec >= this.globalCooldownUntilSec) {
      for (const spec of this.catalog) {
        if (spec.floorId !== floorId) continue;
        if (this.triggeredIds.has(spec.id)) continue;
        if (spec.minAct && act < spec.minAct) continue;

        // Story-height check so 2-story interiors (`nt-khu-g` T1/T2, `nt-ktx-d` T1/Stair/T2) never misfire across floors!
        const dy = Math.abs(py - spec.y);
        const maxVerticalGap = floorId === 'khuon-vien-dntu' ? 8.0 : 2.15;
        if (dy > maxVerticalGap) {
          this.gazeDwellSec.delete(spec.id);
          continue;
        }

        const dx = spec.x - px;
        const dz = spec.z - pz;
        const horizDist = Math.hypot(dx, dz);

        let shouldFire = false;

        if (
          (spec.triggerMode === 'proximity' || spec.triggerMode === 'proximity_or_gaze') &&
          horizDist <= spec.radius
        ) {
          shouldFire = true;
        }

        if (!shouldFire && (spec.triggerMode === 'gaze' || spec.triggerMode === 'proximity_or_gaze')) {
          const maxGazeDist = spec.gazeMaxDist ?? spec.radius * 1.65;
          const dot = horizDist > 0.08 ? (dx * this.tmpFlatFwd.x + dz * this.tmpFlatFwd.z) / horizDist : 1.0;
          if (horizDist <= maxGazeDist && dot > 0.76) {
            const nextDwell = (this.gazeDwellSec.get(spec.id) ?? 0) + dtSec;
            if (nextDwell >= (spec.gazeDwellSec ?? 0.36)) {
              shouldFire = true;
              this.gazeDwellSec.delete(spec.id);
            } else {
              this.gazeDwellSec.set(spec.id, nextDwell);
            }
          } else {
            const prev = this.gazeDwellSec.get(spec.id) ?? 0;
            if (prev > 0) {
              const cooled = Math.max(0, prev - dtSec * 1.5);
              if (cooled > 0) this.gazeDwellSec.set(spec.id, cooled);
              else this.gazeDwellSec.delete(spec.id);
            }
          }
        }

        if (shouldFire) {
          this.executeScareSpec(spec, { px, py, pz, camera });
          break; // Max 1 newly triggered scare per frame + cooldown pacing
        }
      }
    }

    // 5. Update & animate active temporary 3D scare props in `THREE.Scene`, disposing finished props cleanly
    for (let i = this.activeProps.length - 1; i >= 0; i--) {
      const prop = this.activeProps[i]!;
      prop.elapsedSec += dtSec;
      const tNorm = Math.min(1, prop.elapsedSec / Math.max(0.01, prop.durationSec));
      prop.onTick(tNorm, prop.elapsedSec, dtSec, camera);
      if (prop.elapsedSec >= prop.durationSec) {
        this.disposeSingleProp(prop, this.scene);
        this.activeProps.splice(i, 1);
      }
    }

    // 6. Step active Ghost FaceTime Call state
    if (this.activeGhostCall) {
      this.activeGhostCall.elapsedSec += dtSec;
      if (this.activeGhostCall.elapsedSec >= this.activeGhostCall.durationSec) {
        this.activeGhostCall = null;
      }
    }

    return this.buildFrameOutput(dtSec);
  }

  private buildFrameOutput(_dtSec: number): DntuScareFrameOutput {
    const safeScale = this.reducedFlashing ? 0.52 : 1.0;
    const shakeAmp = this.trauma * this.trauma * safeScale;
    const t = this.clockSec;

    const shakeX =
      shakeAmp > 1e-4 ? (Math.sin(t * 41.7) * 0.62 + Math.cos(t * 67.3) * 0.38) * 0.065 * shakeAmp : 0;
    const shakeY =
      (shakeAmp > 1e-4 ? (Math.cos(t * 37.9) * 0.58 + Math.sin(t * 73.1) * 0.42) * 0.058 * shakeAmp : 0) +
      this.pitchKickY * safeScale;
    const shakeRoll =
      shakeAmp > 1e-4 ? (Math.sin(t * 29.3) * 0.7 + Math.sin(t * 53.9) * 0.3) * 0.052 * shakeAmp : 0;

    const fovDelta = this.fovPunchDeg * (this.reducedFlashing ? 0.48 : 1.0);

    const blackout =
      this.blackoutRemainingSec > 0 ? Math.min(1, this.blackoutRemainingSec * 2.2) * this.blackoutPeak : 0;

    const flash = this.reducedFlashing ? Math.min(0.18, this.flashValue * 0.25) : this.flashValue;
    const redSurge = this.reducedFlashing ? Math.min(0.35, this.redSurgeValue * 0.55) : this.redSurgeValue;

    let glitchOverlay = this.glitchValue;
    if (this.activeGhostCall) {
      glitchOverlay = Math.max(glitchOverlay, 0.46);
    }
    if (this.reducedFlashing) {
      glitchOverlay = Math.min(0.26, glitchOverlay * 0.42);
    }

    let ghostCallUi: GhostCallUiState | null = null;
    if (this.activeGhostCall) {
      const el = this.activeGhostCall.elapsedSec;
      let framePhase: 'normal' | 'cursed' | 'smile' = 'normal';
      if (this.reducedFlashing) {
        framePhase = el < 2.2 ? 'normal' : el < 5.0 ? 'cursed' : 'smile';
      } else {
        const bucket = Math.floor(el * 6.5) % 9;
        if (bucket === 3 || bucket === 4 || bucket === 6) framePhase = 'cursed';
        else if (bucket === 7 || bucket === 8 || el > this.activeGhostCall.durationSec - 1.4) {
          framePhase = 'smile';
        }
      }
      ghostCallUi = {
        callId: this.activeGhostCall.callId,
        callerNameVi: this.activeGhostCall.callerNameVi,
        callerSubVi: this.activeGhostCall.callerSubVi,
        transcriptVi: this.activeGhostCall.transcriptVi,
        elapsedSec: el,
        durationSec: this.activeGhostCall.durationSec,
        framePhase,
        imageUrl: GHOST_CALL_IMAGES[framePhase],
        glitchIntensity: this.reducedFlashing ? 0.24 : 0.78,
      };
    }

    // Consume one-shot per-frame triggers cleanly
    const triggerEntityLunge = this.pendingEntityLunge;
    const triggerPoltergeistAt = this.pendingPoltergeistAt;
    this.pendingEntityLunge = null;
    this.pendingPoltergeistAt = null;

    return {
      shakeX,
      shakeY,
      shakeRoll,
      fovDelta,
      blackout,
      flash,
      redSurge,
      glitchOverlay,
      activeGhostCall: ghostCallUi,
      scareBannerVi: this.bannerVi,
      triggerEntityLunge,
      triggerPoltergeistAt,
      cursedPortrait: this.cursedPortraitRemainingSec > 0,
    };
  }

  private showBanner(textVi: string, durationSec = 3.6): void {
    this.bannerVi = textVi;
    this.bannerRemainingSec = durationSec;
  }

  private playSpatialSfx(
    soundId: string,
    pos?: { x: number; y: number; z: number },
    volume = 0.9,
    channel: HorrorAudioChannel = 'monster',
    rate = 1.0,
  ): void {
    if (!this.audio || this.disposed) return;
    if (BASE_HORROR_SOUNDS.has(soundId)) {
      this.audio.base.play(soundId as HorrorSoundId, {
        channel,
        volume,
        playbackRate: rate,
        pos,
      });
    } else {
      this.audio.playSound(soundId, { channel, volume, rate });
    }
  }

  private executeScareSpec(
    spec: DntuScareTriggerSpec,
    ctx?: { px: number; py: number; pz: number; camera: THREE.PerspectiveCamera },
    isManual = false,
  ): void {
    this.triggeredIds.add(spec.id);
    if (!isManual) {
      this.globalCooldownUntilSec = this.clockSec + 4.2;
    }

    this.trauma = Math.min(1, Math.max(this.trauma, spec.trauma));
    this.fovPunchDeg = spec.fovPunchDeg;
    this.fovTargetHoldSec = 0.24;
    if (spec.blackoutSec) {
      this.blackoutRemainingSec = Math.max(this.blackoutRemainingSec, spec.blackoutSec);
    }
    if (spec.flashPeak) {
      this.flashValue = Math.max(this.flashValue, spec.flashPeak);
    }
    if (spec.redSurgePeak) {
      this.redSurgeValue = Math.max(this.redSurgeValue, spec.redSurgePeak);
    }
    if (spec.glitchPeak) {
      this.glitchValue = Math.max(this.glitchValue, spec.glitchPeak);
    }
    if (spec.cursedPortrait) {
      this.cursedPortraitRemainingSec = Math.max(this.cursedPortraitRemainingSec, spec.durationSec + 1.2);
    }
    if (spec.entityLunge) {
      this.pendingEntityLunge = spec.entityLunge;
    }
    if (spec.poltergeist) {
      this.pendingPoltergeistAt = [spec.x, spec.y, spec.z];
    }
    if (spec.armTurnTrapEntity) {
      this.armTurnAroundTrap(spec.armTurnTrapEntity);
    }
    if (spec.ghostCallTranscriptVi) {
      this.triggerGhostCall(spec.ghostCallTranscriptVi);
    }

    this.showBanner(spec.bannerVi, Math.max(3.4, spec.durationSec + 0.6));

    // Anchor position: if triggered manually while standing far away on another test spot,
    // place prop either at spec's exact coordinates (when on same floor & within 20m) or 2.2m ahead of camera
    let anchorX = spec.x;
    let anchorY = spec.y;
    let anchorZ = spec.z;
    if (isManual && ctx) {
      const dist = Math.hypot(spec.x - ctx.px, spec.z - ctx.pz);
      if (this.activeFloorId !== spec.floorId || dist > 22) {
        anchorX = ctx.px + this.tmpFlatFwd.x * 2.2;
        anchorY = ctx.py;
        anchorZ = ctx.pz + this.tmpFlatFwd.z * 2.2;
      }
    }

    const sfxPos = { x: anchorX, y: anchorY + 1.35, z: anchorZ };
    this.playSpatialSfx(spec.primarySfx, sfxPos, 0.95, 'monster');
    if (spec.secondarySfx) {
      this.playSpatialSfx(spec.secondarySfx, sfxPos, 0.85, 'sfx');
    }
    if (spec.voiceId && this.audio) {
      this.audio.playVoice(spec.voiceId, 0.92);
    }

    const facingYaw = ctx
      ? Math.atan2(ctx.px - anchorX, ctx.pz - anchorZ)
      : Math.atan2(-this.tmpFlatFwd.x, -this.tmpFlatFwd.z);

    this.spawnChoreographyProp(spec, anchorX, anchorY, anchorZ, facingYaw, ctx);
  }

  private detonateTurnAroundApparition(
    entityKind: DntuEntityKind,
    camera?: THREE.PerspectiveCamera,
    footY?: number,
  ): void {
    const camPosX = camera ? camera.position.x : 0;
    const camPosZ = camera ? camera.position.z : 0;
    const baseFootY =
      typeof footY === 'number' ? footY : camera ? Math.max(0, camera.position.y - DEFAULT_EYE_HEIGHT_M) : 0;

    // Spawn 1.35m directly in front of the player's current horizontal gaze!
    const spawnX = camPosX + this.tmpFlatFwd.x * 1.35;
    const spawnZ = camPosZ + this.tmpFlatFwd.z * 1.35;
    const facePlayerYaw = Math.atan2(-this.tmpFlatFwd.x, -this.tmpFlatFwd.z);

    this.trauma = 1.0;
    this.pitchKickY = -0.042;
    this.fovPunchDeg = -11.5;
    this.fovTargetHoldSec = 0.28;
    this.flashValue = Math.max(this.flashValue, 0.86);
    this.redSurgeValue = Math.max(this.redSurgeValue, 0.82);
    this.glitchValue = Math.max(this.glitchValue, 0.88);
    this.pendingEntityLunge = entityKind;

    const labelByEntity: Record<DntuEntityKind, string> = {
      entity_ngoc_vy: 'BẠN VỪA QUAY ĐẦU LẠI — LÊ NGỌC VY ĐỨNG NGAY SÁT TRƯỚC MẶT!',
      entity_red_proctor: 'GIÁM THỊ ĐIỂM DANH ĐỎ CHẶN NGAY SAU LƯNG KHI BẠN QUAY LẠI!',
      entity_vr_hollow: 'THỰC THỂ RỐI KÍNH VR ĐÃ ĐỨNG SÁT SAU GÁY BẠN TỪ BAO GIỜ!',
      entity_faceless_guest: 'BÓNG KHÁCH KHÔNG MẶT CHỜ SẴN NGAY KHI BẠN NGOÁI ĐẦU LẠI!',
    };
    this.showBanner(labelByEntity[entityKind], 3.8);

    const pos = { x: spawnX, y: baseFootY + 1.45, z: spawnZ };
    this.playSpatialSfx('jumpscare_3', pos, 1.0, 'monster');
    this.playSpatialSfx('ghost_wail', pos, 0.9, 'monster');

    const disposables: Array<{ dispose: () => void }> = [];
    const group = new THREE.Group();
    group.name = `dntu_scare_turn_trap_${entityKind}`;
    group.position.set(spawnX, baseFootY, spawnZ);
    group.rotation.y = facePlayerYaw;

    const figure = this.buildArticulatedApparitionMesh(entityKind, disposables);
    group.add(figure.root);

    const startX = spawnX;
    const startZ = spawnZ;
    const lungeDirX = -this.tmpFlatFwd.x;
    const lungeDirZ = -this.tmpFlatFwd.z;

    this.registerActiveProp({
      id: `turn_trap_${this.clockSec.toFixed(3)}`,
      floorId: this.activeFloorId ?? 'khuon-vien-dntu',
      group,
      elapsedSec: 0,
      durationSec: 1.25,
      ownedDisposables: disposables,
      onTick: (tNorm, elapsed) => {
        const lunge = Math.min(1, tNorm * 2.8) * 0.34;
        group.position.x = startX + lungeDirX * lunge + Math.sin(elapsed * 54) * 0.025;
        group.position.z = startZ + lungeDirZ * lunge;
        figure.head.rotation.z = Math.sin(elapsed * 36) * 0.28;
        figure.armL.rotation.x = -1.35 - Math.sin(elapsed * 22) * 0.2;
        figure.armR.rotation.x = -1.35 + Math.cos(elapsed * 22) * 0.2;
        if (tNorm > 0.72) {
          const fade = Math.max(0, 1 - (tNorm - 0.72) / 0.28);
          group.scale.set(1 + (1 - fade) * 0.18, fade, 1 + (1 - fade) * 0.18);
        }
      },
    });
  }

  private buildArticulatedApparitionMesh(
    entityKind: DntuEntityKind,
    disposables: Array<{ dispose: () => void }>,
  ): {
    root: THREE.Group;
    head: THREE.Group;
    armL: THREE.Mesh;
    armR: THREE.Mesh;
  } {
    const root = new THREE.Group();
    const robeColor =
      entityKind === 'entity_red_proctor'
        ? 0x140b0e
        : entityKind === 'entity_vr_hollow'
          ? 0x160d29
          : entityKind === 'entity_faceless_guest'
            ? 0x18141f
            : 0x1e2430;
    const glowHex =
      entityKind === 'entity_red_proctor'
        ? 0xef4444
        : entityKind === 'entity_vr_hollow'
          ? 0xc084fc
          : entityKind === 'entity_faceless_guest'
            ? 0xd97706
            : 0x991b1b;

    const bodyGeo = new THREE.CylinderGeometry(0.16, 0.31, 1.38, 12);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: robeColor,
      emissive: glowHex,
      emissiveIntensity: 0.22,
      roughness: 0.86,
    });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = 0.72;
    root.add(body);
    disposables.push(bodyGeo, bodyMat);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.54, 0.04);
    const headGeo = new THREE.SphereGeometry(0.145, 16, 14);
    const faceTex =
      entityKind === 'entity_red_proctor'
        ? (this.proctorFaceTex ?? this.ghostSmileTex)
        : (this.ghostSmileTex ?? this.vyFaceTex);
    const headMat = new THREE.MeshStandardMaterial({
      map: faceTex ?? null,
      color: 0xf1f5f9,
      emissive: glowHex,
      emissiveIntensity: 0.42,
      roughness: 0.55,
    });
    const headMesh = new THREE.Mesh(headGeo, headMat);
    headGroup.add(headMesh);
    disposables.push(headGeo, headMat);

    // Glowing piercing eyes
    const eyeGeo = new THREE.SphereGeometry(0.022, 8, 8);
    const eyeMat = new THREE.MeshBasicMaterial({
      color: entityKind === 'entity_ngoc_vy' ? 0xfef2f2 : 0xff1e1e,
    });
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.05, 0.02, 0.13);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.05, 0.02, 0.13);
    headGroup.add(eyeL, eyeR);
    disposables.push(eyeGeo, eyeMat);
    root.add(headGroup);

    const armGeo = new THREE.BoxGeometry(0.08, 0.68, 0.08);
    armGeo.translate(0, -0.3, 0);
    const armMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: glowHex,
      emissiveIntensity: 0.22,
      roughness: 0.65,
    });
    const armL = new THREE.Mesh(armGeo, armMat);
    armL.position.set(-0.26, 1.32, 0.05);
    armL.rotation.x = -1.25;
    const armR = new THREE.Mesh(armGeo, armMat);
    armR.position.set(0.26, 1.32, 0.05);
    armR.rotation.x = -1.25;
    root.add(armL, armR);
    disposables.push(armGeo, armMat);

    return { root, head: headGroup, armL, armR };
  }

  private spawnChoreographyProp(
    spec: DntuScareTriggerSpec,
    x: number,
    y: number,
    z: number,
    facingYaw: number,
    ctx?: { px: number; py: number; pz: number; camera: THREE.PerspectiveCamera },
  ): void {
    const disposables: Array<{ dispose: () => void }> = [];
    const group = new THREE.Group();
    group.name = `dntu_scare_${spec.id}`;
    group.position.set(x, y, z);
    group.rotation.y = facingYaw;

    let onTick: ActiveScareProp['onTick'] = () => undefined;

    switch (spec.choreography) {
      case 'projector_hijack_chairs': {
        const tex = buildHorrorScreenCanvasTexture(
          'ĐIỂM DANH HỌC KỲ 13',
          'KHÔNG SINH VIÊN NÀO ĐƯỢC RỜI LỚP',
          'demon_Hijack',
        );
        const screenGeo = new THREE.PlaneGeometry(2.4, 1.45);
        const screenMat = new THREE.MeshBasicMaterial({
          map: tex,
          side: THREE.DoubleSide,
        });
        const screen = new THREE.Mesh(screenGeo, screenMat);
        screen.position.set(0, 1.85, 0);
        group.add(screen);
        disposables.push(tex, screenGeo, screenMat);

        const chairGeo = new THREE.BoxGeometry(0.46, 0.48, 0.44);
        const chairMat = new THREE.MeshStandardMaterial({
          color: 0x451a03,
          emissive: 0x7f1d1d,
          emissiveIntensity: 0.25,
          roughness: 0.7,
        });
        disposables.push(chairGeo, chairMat);
        const chairs: THREE.Mesh[] = [];
        for (let i = 0; i < 4; i++) {
          const ch = new THREE.Mesh(chairGeo, chairMat);
          ch.position.set((i - 1.5) * 0.78, 0.24, 0.95 + (i % 2) * 0.45);
          group.add(ch);
          chairs.push(ch);
        }
        this.pitchKickY = -0.03;
        onTick = (tNorm, elapsed) => {
          screen.scale.x = 1 + Math.sin(elapsed * 42) * 0.03;
          for (let i = 0; i < chairs.length; i++) {
            const ch = chairs[i]!;
            if (tNorm < 0.35) {
              const lift = tNorm / 0.35;
              ch.position.y = 0.24 + lift * (0.72 + i * 0.08);
              ch.rotation.x = lift * 0.65;
              ch.rotation.z = Math.sin(elapsed * 20 + i) * 0.35;
            } else {
              const slam = Math.min(1, (tNorm - 0.35) / 0.14);
              ch.position.y = 0.96 * (1 - slam) + 0.2 * slam;
              ch.rotation.x = 1.45 * slam;
            }
          }
        };
        break;
      }

      case 'locker_burst_lunge': {
        const boxGeo = new THREE.BoxGeometry(0.72, 1.94, 0.54);
        const boxMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.48, roughness: 0.5 });
        const cabinet = new THREE.Mesh(boxGeo, boxMat);
        cabinet.position.y = 0.97;
        group.add(cabinet);

        const doorPivot = new THREE.Group();
        doorPivot.position.set(-0.35, 0.97, 0.28);
        const doorGeo = new THREE.BoxGeometry(0.7, 1.88, 0.04);
        doorGeo.translate(0.35, 0, 0);
        const doorMat = new THREE.MeshStandardMaterial({
          color: 0x334155,
          emissive: 0x7f1d1d,
          emissiveIntensity: 0.22,
          metalness: 0.55,
          roughness: 0.42,
        });
        const doorMesh = new THREE.Mesh(doorGeo, doorMat);
        doorPivot.add(doorMesh);
        group.add(doorPivot);
        disposables.push(boxGeo, boxMat, doorGeo, doorMat);

        const fig = this.buildArticulatedApparitionMesh('entity_ngoc_vy', disposables);
        fig.root.position.set(0, 0.05, 0.05);
        group.add(fig.root);

        onTick = (tNorm, elapsed) => {
          const swing = Math.min(1, tNorm * 5.2);
          doorPivot.rotation.y = -swing * 2.05;
          const lunge =
            tNorm < 0.55 ? Math.min(1, tNorm * 3.6) * 1.18 : Math.max(0, 1.18 * (1 - (tNorm - 0.55) / 0.45));
          fig.root.position.z = 0.05 + lunge;
          fig.head.rotation.z = Math.sin(elapsed * 38) * 0.32;
        };
        break;
      }

      case 'bloody_glass_hands':
      case 'car_alarm_windshield': {
        const tex = buildHorrorScreenCanvasTexture('', '', 'bloody_hands');
        const paneGeo = new THREE.PlaneGeometry(1.75, 1.32);
        const paneMat = new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          opacity: 0.94,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const pane = new THREE.Mesh(paneGeo, paneMat);
        pane.position.set(0, spec.choreography === 'car_alarm_windshield' ? 1.18 : 1.42, 0.08);
        if (spec.choreography === 'car_alarm_windshield') {
          pane.rotation.x = -0.38;
        }
        group.add(pane);
        disposables.push(tex, paneGeo, paneMat);

        let beaconMat: THREE.MeshBasicMaterial | null = null;
        if (spec.choreography === 'car_alarm_windshield') {
          const lampGeo = new THREE.SphereGeometry(0.14, 10, 10);
          beaconMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
          const lampL = new THREE.Mesh(lampGeo, beaconMat);
          lampL.position.set(-0.75, 0.78, 0.65);
          const lampR = new THREE.Mesh(lampGeo, beaconMat);
          lampR.position.set(0.75, 0.78, 0.65);
          group.add(lampL, lampR);
          disposables.push(lampGeo, beaconMat);
        }

        onTick = (tNorm, elapsed) => {
          const slamScale = tNorm < 0.16 ? 1.35 - tNorm * 2.1 : 1.0 + Math.sin(elapsed * 45) * 0.025;
          pane.scale.setScalar(slamScale);
          paneMat.opacity = tNorm > 0.78 ? Math.max(0, (1 - tNorm) / 0.22) * 0.94 : 0.94;
          if (beaconMat) {
            const on = this.reducedFlashing ? true : Math.sin(elapsed * 18) > 0;
            beaconMat.color.setHex(on ? 0xef4444 : 0x451a03);
          }
        };
        break;
      }

      case 'monitor_face_pop':
      case 'opac_facetime_hijack': {
        const frameGeo = new THREE.BoxGeometry(1.04, 0.68, 0.09);
        const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 });
        const frame = new THREE.Mesh(frameGeo, frameMat);
        frame.position.set(0, 1.38, 0);
        group.add(frame);

        const faceGeo = new THREE.PlaneGeometry(0.88, 0.58);
        const faceMat = new THREE.MeshBasicMaterial({
          map: this.ghostSmileTex ?? this.vyFaceTex ?? null,
          color: 0xfecaca,
          side: THREE.DoubleSide,
        });
        const facePlane = new THREE.Mesh(faceGeo, faceMat);
        facePlane.position.set(0, 1.38, 0.07);
        group.add(facePlane);
        disposables.push(frameGeo, frameMat, faceGeo, faceMat);

        onTick = (tNorm, elapsed) => {
          const popZ = Math.min(0.58, tNorm * 1.9);
          facePlane.position.z = 0.07 + popZ;
          facePlane.scale.setScalar(1 + popZ * 0.62);
          facePlane.rotation.z = Math.sin(elapsed * 44) * 0.08;
        };
        break;
      }

      case 'flying_books_poltergeist': {
        const bookGeo = new THREE.BoxGeometry(0.24, 0.05, 0.32);
        const colors = [0x7f1d1d, 0x1e3a8a, 0x14532d, 0x78350f, 0x312e81, 0x4c1d95];
        const books: Array<{
          mesh: THREE.Mesh;
          radius: number;
          speed: number;
          phase: number;
          yBase: number;
        }> = [];
        disposables.push(bookGeo);
        for (let i = 0; i < 12; i++) {
          const mat = new THREE.MeshStandardMaterial({
            color: colors[i % colors.length]!,
            emissive: 0xef4444,
            emissiveIntensity: 0.18,
            roughness: 0.75,
          });
          disposables.push(mat);
          const b = new THREE.Mesh(bookGeo, mat);
          group.add(b);
          books.push({
            mesh: b,
            radius: 0.55 + (i % 4) * 0.36,
            speed: (i % 2 === 0 ? 1 : -1) * (4.2 + (i % 3) * 1.3),
            phase: (i * Math.PI) / 6,
            yBase: 0.85 + (i % 5) * 0.32,
          });
        }
        onTick = (tNorm, elapsed) => {
          for (const b of books) {
            if (tNorm < 0.68) {
              const ang = b.phase + elapsed * b.speed;
              b.mesh.position.set(
                Math.cos(ang) * b.radius,
                b.yBase + Math.sin(elapsed * 7 + b.phase) * 0.24,
                Math.sin(ang) * b.radius,
              );
              b.mesh.rotation.set(elapsed * 6, ang, elapsed * 4);
            } else {
              const drop = Math.min(1, (tNorm - 0.68) / 0.22);
              b.mesh.position.y = b.yBase * (1 - drop) + 0.04;
              b.mesh.rotation.x = 0;
            }
          }
        };
        break;
      }

      case 'ceiling_crawler_drop':
      case 'dorm_bunk_curtain_drop': {
        let curtainMesh: THREE.Mesh | null = null;
        if (spec.choreography === 'dorm_bunk_curtain_drop') {
          const curGeo = new THREE.PlaneGeometry(1.15, 0.95);
          const curMat = new THREE.MeshStandardMaterial({
            color: 0x1e3a8a,
            side: THREE.DoubleSide,
            roughness: 0.85,
          });
          curtainMesh = new THREE.Mesh(curGeo, curMat);
          curtainMesh.position.set(0, 1.58, 0.32);
          group.add(curtainMesh);
          disposables.push(curGeo, curMat);
        }

        const crawler = this.buildArticulatedApparitionMesh('entity_ngoc_vy', disposables);
        // Inverted upside-down hanging posture!
        crawler.root.rotation.z = Math.PI;
        crawler.root.position.set(0, 3.15, 0.15);
        group.add(crawler.root);
        this.pitchKickY = -0.045;

        onTick = (tNorm, elapsed) => {
          if (curtainMesh) {
            const slide = Math.min(1, tNorm * 4.5);
            curtainMesh.position.x = slide * 0.92;
            curtainMesh.scale.x = Math.max(0.18, 1 - slide * 0.82);
          }
          const dropFrac = tNorm < 0.72 ? Math.min(1, tNorm * 4.2) : Math.max(0, 1 - (tNorm - 0.72) / 0.28);
          crawler.root.position.y = 3.15 - dropFrac * 1.48;
          crawler.head.rotation.y = Math.PI * Math.min(1, tNorm * 3.5);
          crawler.armL.rotation.z = Math.sin(elapsed * 28) * 0.45;
          crawler.armR.rotation.z = -Math.sin(elapsed * 28) * 0.45;
        };
        break;
      }

      case 'rfid_alarm_trap': {
        const pedGeo = new THREE.BoxGeometry(0.14, 1.48, 0.46);
        const pedMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.4, metalness: 0.35 });
        const capGeo = new THREE.BoxGeometry(0.16, 0.16, 0.48);
        const capMat = new THREE.MeshBasicMaterial({ color: 0xff1e1e });
        for (const side of [-0.72, 0.72]) {
          const ped = new THREE.Mesh(pedGeo, pedMat);
          ped.position.set(side, 0.74, 0);
          const cap = new THREE.Mesh(capGeo, capMat);
          cap.position.set(side, 1.54, 0);
          group.add(ped, cap);
        }
        disposables.push(pedGeo, pedMat, capGeo, capMat);

        onTick = (_tNorm, elapsed) => {
          const on = this.reducedFlashing ? true : Math.sin(elapsed * 22) > 0;
          capMat.color.setHex(on ? 0xff1e1e : 0x450a0a);
        };
        break;
      }

      case 'proctor_hallway_charge': {
        // Malfunctioning crimson AI laser curtain + charging Red Proctor phantom
        const beamGeo = new THREE.PlaneGeometry(2.4, 2.3);
        const beamMat = new THREE.MeshBasicMaterial({
          color: 0xef4444,
          transparent: true,
          opacity: 0.28,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const beam = new THREE.Mesh(beamGeo, beamMat);
        beam.position.set(0, 1.15, 0);
        group.add(beam);
        disposables.push(beamGeo, beamMat);

        const proctor = this.buildArticulatedApparitionMesh('entity_red_proctor', disposables);
        proctor.root.position.set(0, 0, -4.2);
        group.add(proctor.root);

        onTick = (tNorm, elapsed) => {
          proctor.root.position.z = -4.2 + tNorm * 5.1;
          proctor.root.position.y = Math.abs(Math.sin(elapsed * 18)) * 0.08;
          proctor.armR.rotation.x = -2.1 + Math.sin(elapsed * 24) * 0.45;
          beamMat.opacity = this.reducedFlashing ? 0.2 : 0.14 + Math.abs(Math.sin(elapsed * 25)) * 0.28;
        };
        break;
      }

      case 'mirror_behind_apparition': {
        const ghost = this.buildArticulatedApparitionMesh('entity_faceless_guest', disposables);
        if (ctx) {
          // Place directly behind player's back so it reflects clearly in the GYM mirror!
          group.position.set(ctx.px - this.tmpFlatFwd.x * 1.15, ctx.py, ctx.pz - this.tmpFlatFwd.z * 1.15);
          group.rotation.y = Math.atan2(this.tmpFlatFwd.x, this.tmpFlatFwd.z);
        }
        group.add(ghost.root);
        onTick = (_tNorm, elapsed) => {
          ghost.head.rotation.z = Math.sin(elapsed * 8) * 0.18;
        };
        break;
      }

      case 'seated_neck_snap':
      case 'vr_mannequin_lunge': {
        const isVr = spec.choreography === 'vr_mannequin_lunge';
        const figure = this.buildArticulatedApparitionMesh(
          isVr ? 'entity_vr_hollow' : 'entity_ngoc_vy',
          disposables,
        );
        // Initially facing AWAY from player (0 -> snaps head 180° to stare directly at camera!)
        figure.root.rotation.y = Math.PI;
        if (!isVr) {
          figure.root.position.y = -0.26; // Seated at IT Lab desk
        }
        if (isVr) {
          const visorGeo = new THREE.BoxGeometry(0.24, 0.09, 0.14);
          const visorMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
          const visor = new THREE.Mesh(visorGeo, visorMat);
          visor.position.set(0, 0.02, 0.11);
          figure.head.add(visor);
          disposables.push(visorGeo, visorMat);
        }
        group.add(figure.root);

        onTick = (tNorm, elapsed) => {
          if (tNorm < 0.34) {
            // Frantic keyboard slamming / twitching while back is turned
            figure.armL.rotation.x = -1.1 + Math.sin(elapsed * 38) * 0.45;
            figure.armR.rotation.x = -1.1 - Math.sin(elapsed * 38) * 0.45;
          } else {
            // Sudden 180° broken-neck snap to face player!
            const snap = Math.min(1, (tNorm - 0.34) / 0.12);
            figure.head.rotation.y = snap * Math.PI;
            figure.head.rotation.z = 0.34 * snap;
            if (isVr) {
              const lunge = Math.min(1, (tNorm - 0.34) / 0.45);
              figure.root.rotation.y = Math.PI * (1 - lunge);
              figure.root.position.z = lunge * 1.65;
            }
          }
        };
        break;
      }

      case 'stage_curtain_drop': {
        const curGeo = new THREE.PlaneGeometry(4.6, 2.8);
        curGeo.translate(0, 1.4, 0);
        const curMat = new THREE.MeshStandardMaterial({
          color: 0x7f1d1d,
          roughness: 0.88,
          side: THREE.DoubleSide,
        });
        const curtain = new THREE.Mesh(curGeo, curMat);
        curtain.position.set(0, 0.05, 0.25);
        group.add(curtain);
        disposables.push(curGeo, curMat);

        for (const ox of [-1.1, 0, 1.1]) {
          const sil = this.buildArticulatedApparitionMesh('entity_faceless_guest', disposables);
          sil.root.position.set(ox, 0, -0.35);
          group.add(sil.root);
        }

        onTick = (tNorm) => {
          const collapse = Math.min(1, tNorm * 3.8);
          curtain.scale.y = Math.max(0.05, 1 - collapse * 0.95);
        };
        break;
      }

      case 'sequential_tubes_blackout': {
        const tubeGeo = new THREE.BoxGeometry(1.1, 0.06, 0.12);
        const tubes: Array<{ mat: THREE.MeshBasicMaterial; popAt: number }> = [];
        disposables.push(tubeGeo);
        for (let i = 0; i < 4; i++) {
          const mat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
          disposables.push(mat);
          const mesh = new THREE.Mesh(tubeGeo, mat);
          mesh.position.set(0, 2.65, (3 - i) * 1.6 - 1.8);
          group.add(mesh);
          tubes.push({ mat, popAt: 0.14 + i * 0.18 });
        }
        const endShadow = this.buildArticulatedApparitionMesh('entity_vr_hollow', disposables);
        endShadow.root.position.set(0, 0, 1.4);
        group.add(endShadow.root);

        onTick = (tNorm) => {
          for (const tb of tubes) {
            if (tNorm < tb.popAt - 0.05) tb.mat.color.setHex(0xbae6fd);
            else if (tNorm < tb.popAt) tb.mat.color.setHex(0xffffff);
            else tb.mat.color.setHex(0x090d16);
          }
          endShadow.root.visible = tNorm > 0.45 && tNorm < 0.88;
        };
        break;
      }

      case 'printer_severed_hand': {
        const caseGeo = new THREE.BoxGeometry(0.52, 0.56, 0.52);
        const caseMat = new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.24,
          roughness: 0.2,
        });
        const chamber = new THREE.Mesh(caseGeo, caseMat);
        chamber.position.set(0, 1.08, 0);
        group.add(chamber);

        const handGroup = new THREE.Group();
        handGroup.position.set(0, 0.92, 0);
        const palmGeo = new THREE.BoxGeometry(0.14, 0.22, 0.07);
        const resinMat = new THREE.MeshStandardMaterial({
          color: 0xb91c1c,
          emissive: 0xef4444,
          emissiveIntensity: 0.55,
          roughness: 0.32,
        });
        const palm = new THREE.Mesh(palmGeo, resinMat);
        handGroup.add(palm);

        const fingerGeo = new THREE.BoxGeometry(0.024, 0.13, 0.024);
        const fingers: THREE.Mesh[] = [];
        for (let i = 0; i < 5; i++) {
          const f = new THREE.Mesh(fingerGeo, resinMat);
          f.position.set((i - 2) * 0.03, 0.16, 0);
          handGroup.add(f);
          fingers.push(f);
        }
        group.add(handGroup);
        disposables.push(caseGeo, caseMat, palmGeo, resinMat, fingerGeo);

        onTick = (_tNorm, elapsed) => {
          handGroup.rotation.z = Math.sin(elapsed * 34) * 0.28;
          handGroup.position.z = 0.06 + Math.abs(Math.sin(elapsed * 18)) * 0.12;
          for (let i = 0; i < fingers.length; i++) {
            fingers[i]!.rotation.x = Math.sin(elapsed * 28 + i * 1.1) * 0.65;
          }
        };
        break;
      }

      case 'smc_arc_crawler': {
        const sparkGeo = new THREE.OctahedronGeometry(0.35, 1);
        const sparkMat = new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          wireframe: true,
        });
        const spark = new THREE.Mesh(sparkGeo, sparkMat);
        spark.position.set(0, 1.35, 0);
        group.add(spark);
        disposables.push(sparkGeo, sparkMat);

        const crawler = this.buildArticulatedApparitionMesh('entity_vr_hollow', disposables);
        crawler.root.rotation.x = Math.PI / 2.2;
        crawler.root.position.set(0, 0.28, -0.4);
        group.add(crawler.root);

        onTick = (tNorm, elapsed) => {
          spark.scale.setScalar(tNorm < 0.35 ? 1 + Math.sin(elapsed * 60) * 0.65 : 0.01);
          crawler.root.position.z = -0.4 + tNorm * 3.8;
          crawler.armL.rotation.x = Math.sin(elapsed * 34) * 0.9;
          crawler.armR.rotation.x = -Math.sin(elapsed * 34) * 0.9;
        };
        break;
      }

      case 'reception_bell_dart': {
        const bellGeo = new THREE.SphereGeometry(0.11, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2);
        const bellMat = new THREE.MeshStandardMaterial({
          color: 0xfbbf24,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.6,
          metalness: 0.75,
          roughness: 0.25,
        });
        const bell = new THREE.Mesh(bellGeo, bellMat);
        bell.position.set(0, 1.06, 0);
        group.add(bell);
        disposables.push(bellGeo, bellMat);

        const guest = this.buildArticulatedApparitionMesh('entity_faceless_guest', disposables);
        guest.root.position.set(-2.6, 0, -1.2);
        guest.root.rotation.y = Math.PI / 2;
        group.add(guest.root);

        onTick = (tNorm, elapsed) => {
          bell.position.x = Math.sin(elapsed * 55) * 0.025;
          guest.root.position.x = -2.6 + tNorm * 5.4;
        };
        break;
      }

      case 'banquet_tablecloth_shatter': {
        const clothGeo = new THREE.ConeGeometry(0.42, 1.75, 14);
        const clothMat = new THREE.MeshStandardMaterial({
          color: 0xf8fafc,
          emissive: 0xe2e8f0,
          emissiveIntensity: 0.22,
          roughness: 0.7,
        });
        const cloths: THREE.Mesh[] = [];
        for (const ox of [-0.95, 0, 0.95]) {
          const c = new THREE.Mesh(clothGeo, clothMat);
          c.position.set(ox, 0.3, ox === 0 ? 0.35 : -0.25);
          group.add(c);
          cloths.push(c);
        }
        const shardGeo = new THREE.TetrahedronGeometry(0.07, 0);
        const shardMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
        const shards: THREE.Mesh[] = [];
        for (let i = 0; i < 12; i++) {
          const s = new THREE.Mesh(shardGeo, shardMat);
          s.position.set(0, 1.05, 0);
          group.add(s);
          shards.push(s);
        }
        disposables.push(clothGeo, clothMat, shardGeo, shardMat);

        onTick = (tNorm, elapsed) => {
          const rise = Math.min(1, tNorm * 2.6);
          for (let i = 0; i < cloths.length; i++) {
            cloths[i]!.position.y = 0.3 + rise * 0.78 + Math.sin(elapsed * 6 + i) * 0.05;
            cloths[i]!.scale.y = 0.4 + rise * 0.65;
          }
          for (let i = 0; i < shards.length; i++) {
            const ang = (i / shards.length) * Math.PI * 2;
            shards[i]!.position.set(
              Math.cos(ang) * tNorm * 1.9,
              1.05 + Math.sin(tNorm * Math.PI) * 0.6 - tNorm * 0.85,
              Math.sin(ang) * tNorm * 1.9,
            );
            shards[i]!.rotation.set(elapsed * 9, elapsed * 7, i);
          }
        };
        break;
      }

      case 'vanity_cursed_portrait': {
        const tex = buildHorrorScreenCanvasTexture(
          'PHÒNG VIP 504 · HỒ SƠ MẬT',
          'ĐỪNG SOI GƯƠNG SAU 23:00',
          'cursed_portrait',
        );
        const frameGeo = new THREE.PlaneGeometry(0.95, 1.22);
        const frameMat = new THREE.MeshBasicMaterial({
          map: this.cursedMemorialTex ?? tex,
          color: 0xfca5a5,
          side: THREE.DoubleSide,
        });
        const portrait = new THREE.Mesh(frameGeo, frameMat);
        portrait.position.set(0, 1.44, 0.06);
        group.add(portrait);
        disposables.push(tex, frameGeo, frameMat);

        onTick = (_tNorm, elapsed) => {
          portrait.position.x = Math.sin(elapsed * 32) * 0.015;
        };
        break;
      }

      case 'under_bed_ankle_grab':
      case 'dorm_door_creeping_fingers':
      case 'pool_splash_drowning_hands': {
        const isPool = spec.choreography === 'pool_splash_drowning_hands';
        const isDoor = spec.choreography === 'dorm_door_creeping_fingers';
        const count = isDoor ? 8 : isPool ? 6 : 2;
        const limbGeo = new THREE.BoxGeometry(
          isDoor ? 0.035 : 0.085,
          isPool ? 0.82 : 0.08,
          isPool ? 0.085 : 0.92,
        );
        const limbMat = new THREE.MeshStandardMaterial({
          color: 0xcbd5e1,
          emissive: isPool ? 0x38bdf8 : 0x991b1b,
          emissiveIntensity: 0.28,
          roughness: 0.65,
        });
        const limbs: THREE.Mesh[] = [];
        for (let i = 0; i < count; i++) {
          const m = new THREE.Mesh(limbGeo, limbMat);
          const spread = (i - (count - 1) / 2) * (isDoor ? 0.09 : isPool ? 0.42 : 0.34);
          m.position.set(spread, isPool ? -0.25 : 0.12, 0);
          group.add(m);
          limbs.push(m);
        }
        disposables.push(limbGeo, limbMat);

        if (isPool) {
          const ringGeo = new THREE.RingGeometry(0.35, 1.45, 24);
          const ringMat = new THREE.MeshBasicMaterial({
            color: 0x7dd3fc,
            transparent: true,
            opacity: 0.72,
            side: THREE.DoubleSide,
          });
          const ring = new THREE.Mesh(ringGeo, ringMat);
          ring.rotation.x = -Math.PI / 2;
          ring.position.y = 0.05;
          group.add(ring);
          disposables.push(ringGeo, ringMat);
        }

        if (spec.choreography === 'under_bed_ankle_grab') {
          this.pitchKickY = -0.052;
        }

        onTick = (tNorm, elapsed) => {
          const reach = tNorm < 0.62 ? Math.min(1, tNorm * 3.4) : Math.max(0, 1 - (tNorm - 0.62) / 0.38);
          for (let i = 0; i < limbs.length; i++) {
            const limb = limbs[i]!;
            if (isPool) {
              limb.position.y = -0.3 + reach * 0.78 + Math.sin(elapsed * 14 + i) * 0.06;
              limb.rotation.z = Math.sin(elapsed * 12 + i) * 0.28;
            } else {
              limb.position.z = reach * (isDoor ? 0.52 : 1.18);
              limb.position.y = (isDoor ? 0.04 : 0.14) + Math.abs(Math.sin(elapsed * 26 + i)) * 0.04;
            }
          }
        };
        break;
      }

      case 'canteen_trays_freezer': {
        const trayGeo = new THREE.BoxGeometry(0.38, 0.025, 0.28);
        const trayMat = new THREE.MeshStandardMaterial({
          color: 0xd1d5db,
          metalness: 0.78,
          roughness: 0.26,
        });
        const trays: THREE.Mesh[] = [];
        for (let i = 0; i < 6; i++) {
          const tr = new THREE.Mesh(trayGeo, trayMat);
          tr.position.set((i - 2.5) * 0.36, 0.92, 0.2);
          group.add(tr);
          trays.push(tr);
        }
        const doorGeo = new THREE.BoxGeometry(0.95, 1.85, 0.08);
        doorGeo.translate(0.47, 0, 0);
        const doorMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.65, roughness: 0.35 });
        const freezerDoor = new THREE.Mesh(doorGeo, doorMat);
        freezerDoor.position.set(-0.47, 0.95, -0.45);
        group.add(freezerDoor);
        disposables.push(trayGeo, trayMat, doorGeo, doorMat);

        onTick = (tNorm, elapsed) => {
          freezerDoor.rotation.y = -Math.abs(Math.sin(elapsed * 14)) * 0.85;
          for (let i = 0; i < trays.length; i++) {
            const tr = trays[i]!;
            const drop = Math.min(1, tNorm * 2.4);
            tr.position.y = Math.max(0.03, 0.92 * (1 - drop * drop));
            tr.position.z = 0.2 + drop * (0.65 + (i % 3) * 0.25);
            tr.rotation.set(drop * 2.4, i, drop * 1.6);
          }
        };
        break;
      }

      case 'stairwell_shadow_peek': {
        const peeker = this.buildArticulatedApparitionMesh('entity_red_proctor', disposables);
        peeker.root.position.set(0.38, 0, 0);
        peeker.root.rotation.z = 0.42; // Leaning eerily around stairwell wall corner
        group.add(peeker.root);

        onTick = (tNorm) => {
          if (tNorm > 0.32) {
            const retract = Math.min(1, (tNorm - 0.32) / 0.28);
            peeker.root.position.x = 0.38 + retract * 0.95;
            peeker.root.rotation.z = 0.42 * (1 - retract);
          }
        };
        break;
      }

      case 'stage_led_ghost_call': {
        const tex = buildHorrorScreenCanvasTexture(
          'ĐIỂM DANH KHÓA K17 · LÊ NGỌC VY',
          'VẮNG MẶT VĨNH VIỄN — ĐÊM KHÓA CỔNG 2019',
          'weeping_eyes',
        );
        const ledGeo = new THREE.PlaneGeometry(6.8, 3.6);
        const ledMat = new THREE.MeshBasicMaterial({
          map: tex,
          side: THREE.DoubleSide,
        });
        const led = new THREE.Mesh(ledGeo, ledMat);
        led.position.set(0, 3.4, 0);
        group.add(led);
        disposables.push(tex, ledGeo, ledMat);

        onTick = (_tNorm, elapsed) => {
          led.position.x = Math.sin(elapsed * 48) * 0.08;
        };
        break;
      }

      default: {
        const fallback = this.buildArticulatedApparitionMesh('entity_ngoc_vy', disposables);
        group.add(fallback.root);
        break;
      }
    }

    this.registerActiveProp({
      id: spec.id,
      floorId: spec.floorId,
      group,
      elapsedSec: 0,
      durationSec: spec.durationSec,
      ownedDisposables: disposables,
      onTick,
    });
  }

  private registerActiveProp(prop: ActiveScareProp): void {
    this.scene.add(prop.group);
    this.activeProps.push(prop);
  }

  private disposeSingleProp(prop: ActiveScareProp, scene: THREE.Scene): void {
    scene.remove(prop.group);
    for (const d of prop.ownedDisposables) {
      try {
        d.dispose();
      } catch {
        // Ignore already-disposed resource
      }
    }
    prop.ownedDisposables.length = 0;
  }

  public clearFloorProps(scene: THREE.Scene = this.scene): void {
    for (const prop of this.activeProps) {
      this.disposeSingleProp(prop, scene);
    }
    this.activeProps.length = 0;
  }

  /**
   * 100% deterministic GPU & memory cleanup (`0` leaked geometries, materials, or textures).
   */
  public dispose(scene: THREE.Scene = this.scene): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearFloorProps(scene);
    for (const tex of this.ownedSharedTextures) {
      tex.dispose();
    }
    this.ownedSharedTextures.length = 0;
    this.ghostSmileTex = null;
    this.vyFaceTex = null;
    this.proctorFaceTex = null;
    this.cursedMemorialTex = null;
    this.activeGhostCall = null;
    this.turnTrap = null;
    this.gazeDwellSec.clear();
    this.triggeredIds.clear();
  }
}
