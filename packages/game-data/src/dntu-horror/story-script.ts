/**
 * Complete Vietnamese folk-psychological horror script for "Học Kỳ Thứ 13 — Đêm Khóa Cổng DNTU":
 * - 20 Multi-Actor 3D Choreographed Cutscene Specs (17 Story/Horror/Twist + 3 Branching Endings)
 * - 12 Deeply Disturbing Collectible Lore Notes, Ritual Manuals & Confession Logs
 * - 12 Creepy SMS & Ghost Phone Alerts (including dead K17 numbers)
 * - 6 Visceral, Paranoid & Emotionally Charged NPC Dialogue Scripts
 */

import type {
  DntuCutsceneId,
  DntuEntityKind,
  DntuFloorId,
  DntuNpcId,
  DntuQuestId,
  DntuWeatherMood,
} from './types.js';

export type DntuCutsceneActorAnim =
  'idle' | 'walk' | 'chase' | 'cower' | 'talk' | 'lunge' | 'twitch' | 'float';

export interface DntuCutsceneActor {
  actorId: DntuNpcId | DntuEntityKind;
  fromPos: [number, number, number];
  toPos: [number, number, number];
  yaw?: number;
  faceCamera?: boolean;
  anim: DntuCutsceneActorAnim;
}

export interface DntuCutsceneBeat {
  durationSec: number;
  speaker: string | null;
  lineVi: string;
  camPos: [number, number, number];
  camLookAt: [number, number, number];
  fov?: number;
  /** Target FOV at end of beat for dramatic dolly-zoom / Hitchcock vertigo shots. */
  fovEnd?: number;
  roll?: number;
  /** Camera trauma / impact shake intensity (0..1). */
  cameraShake?: number;
  /** Organic handheld breathing sway amplitude (defaults to 0.35 in director). */
  handheldSway?: number;
  /** Lightning / strobe flash burst intensity at beat start (0..1). */
  flashBurst?: number;
  redSurge?: number;
  whiteFade?: number;
  soundId?: string;
  voiceId?: string;
  /** Multi-actor 3D character choreography tracks synchronized to this beat. */
  actors?: ReadonlyArray<{
    actorId: DntuNpcId | DntuEntityKind;
    fromPos: [number, number, number];
    toPos: [number, number, number];
    yaw?: number;
    faceCamera?: boolean;
    anim: 'idle' | 'walk' | 'chase' | 'cower' | 'talk' | 'lunge' | 'twitch' | 'float';
  }>;
}

export interface DntuCutsceneSpec {
  id: DntuCutsceneId;
  titleVi: string;
  floorId: DntuFloorId;
  weatherOverride?: DntuWeatherMood;
  videoUrl?: string;
  moralChoice?: {
    promptVi: string;
    optionA: { id: 'burn_ledger'; labelVi: string; subVi: string; requiresAllEvidence?: boolean };
    optionB: { id: 'proctor_13'; labelVi: string; subVi: string };
  };
  beats: readonly DntuCutsceneBeat[];
}

export interface DntuNoteDef {
  id: string;
  title: string;
  dateLabel: string;
  locationLabel: string;
  bodyLines: readonly string[];
  voiceId?: string;
}

export interface DntuPhoneMessage {
  id: string;
  unlockQuestOrder: number;
  sender: string;
  timeLabel: string;
  text: string;
  urgent?: boolean;
  voiceId?: string;
}

export const DNTU_CUTSCENES: Record<DntuCutsceneId, DntuCutsceneSpec> = {
  cs01_intro_curfew: {
    id: 'cs01_intro_curfew',
    titleVi: 'Hồi I · 22h30 Đêm Rằm Hạ Nguyên — Cổng 1 Nguyễn Khuyến',
    floorId: 'khuon-vien-dntu',
    beats: [
      {
        durationSec: 4.4,
        speaker: 'Khánh Linh (Tin nhắn khẩn)',
        lineVi:
          'Quân ơi cứu Linh với... đúng 7 năm đêm Rằm Hạ Nguyên rồi! Đừng bước qua vạch bùa đỏ Cổng 1... loa trường đang gọi hồn Khóa K17!',
        camPos: [48.0, 2.2, 201.0],
        camLookAt: [48.0, 3.4, 182.0],
        fov: 64,
        fovEnd: 56,
        handheldSway: 0.38,
        flashBurst: 0.45,
        soundId: 'phone_ring',
        voiceId: 'vo_linh_sos',
        actors: [
          {
            actorId: 'entity_ngoc_vy',
            fromPos: [48.0, 0.0, 184.0],
            toPos: [48.0, 0.15, 181.5],
            faceCamera: true,
            anim: 'float',
          },
        ],
      },
      {
        durationSec: 4.2,
        speaker: 'Minh Quân',
        lineVi:
          'Mùi nhang trầm ở đâu nồng sặc trong mưa thế này... Chốt gác Bác Hùng bỏ trống, chỉ có lá bùa chu sa cháy dở cạnh chiếc bộ đàm đang gào!',
        camPos: [44.6, 1.72, 187.2],
        camLookAt: [41.8, 1.35, 182.8],
        fov: 58,
        fovEnd: 52,
        handheldSway: 0.35,
        cameraShake: 0.15,
        soundId: 'dntu_bell_distorted',
        actors: [
          {
            actorId: 'entity_red_proctor',
            fromPos: [51.5, 0.0, 179.0],
            toPos: [53.0, 0.0, 174.5],
            yaw: 3.14,
            anim: 'walk',
          },
        ],
      },
    ],
  },
  cs02_gate_slam_pa: {
    id: 'cs02_gate_slam_pa',
    titleVi: 'Cổng Sắt Sập Khóa · Loa Điểm Danh Thế Mạng Khóa K17',
    floorId: 'khuon-vien-dntu',
    beats: [
      {
        durationSec: 3.9,
        speaker: null,
        lineVi:
          'RẦM! Cánh cổng inox Cổng Chính tự động sập chặt như cỗ quan tài thép — mười ba dải bùa máu rủ xuống giữa ánh chớp tím!',
        camPos: [48.0, 1.75, 179.2],
        camLookAt: [48.0, 2.0, 186.5],
        fov: 68,
        fovEnd: 50,
        cameraShake: 0.72,
        handheldSway: 0.45,
        flashBurst: 0.75,
        redSurge: 0.35,
        soundId: 'door_bang',
        actors: [
          {
            actorId: 'entity_red_proctor',
            fromPos: [48.0, 0.0, 188.0],
            toPos: [48.0, 0.0, 185.8],
            faceCamera: true,
            anim: 'idle',
          },
        ],
      },
      {
        durationSec: 4.8,
        speaker: 'Loa Phát Thanh DNTU (Rè nhiễu âm tần)',
        lineVi:
          '“Giờ Hợi Rằm Hạ Nguyên đã điểm. Mở Lễ Điểm Danh Thế Mạng — Học Kỳ Thứ 13. Yêu cầu số 13 Lê Ngọc Vy và người giữ sổ có mặt...”',
        camPos: [48.0, 1.8, 165.0],
        camLookAt: [48.0, 4.5, 146.0],
        fov: 60,
        fovEnd: 48,
        handheldSway: 0.4,
        cameraShake: 0.22,
        redSurge: 0.25,
        soundId: 'dntu_pa_static',
        voiceId: 'vo_pa_curfew',
        actors: [
          {
            actorId: 'entity_ngoc_vy',
            fromPos: [48.0, 0.0, 151.0],
            toPos: [48.0, 0.0, 148.0],
            faceCamera: true,
            anim: 'twitch',
          },
        ],
      },
    ],
  },
  cs03_meet_khai: {
    id: 'cs03_meet_khai',
    titleVi: 'Ánh Mắt Lạnh Lẽo Của Thầy Vũ Đình Khải Tại Sảnh Hiệu Bộ',
    floorId: 'nt-khu-a',
    beats: [
      {
        durationSec: 4.4,
        speaker: 'Thầy Vũ Đình Khải',
        lineVi:
          'Minh Quân...? Lạ thật, sau từng ấy năm mà em vẫn tự mò về đúng ngôi trường này vào đêm mưa 13 tháng 11 sao?',
        camPos: [9.8, 1.65, 19.3],
        camLookAt: [11.8, 1.55, 17.1],
        fov: 56,
        fovEnd: 50,
        handheldSway: 0.35,
        voiceId: 'vo_khai_greet',
        actors: [
          {
            actorId: 'npc_thay_khai',
            fromPos: [13.2, 0.0, 17.1],
            toPos: [11.8, 0.0, 17.1],
            faceCamera: true,
            anim: 'walk',
          },
        ],
      },
      {
        durationSec: 4.5,
        speaker: 'Thầy Vũ Đình Khải',
        lineVi:
          'Cổ tay em run kìa... chắc do lạnh thôi. Cầm đèn UV sang Giảng Đường bên trái xóa sạch mấy nét vẽ bậy trên bảng phấn rồi lấy thẻ Thư Viện C cho thầy.',
        camPos: [10.8, 1.66, 18.6],
        camLookAt: [11.8, 1.55, 17.1],
        fov: 52,
        fovEnd: 45,
        handheldSway: 0.36,
        redSurge: 0.15,
        soundId: 'stinger_unease',
        actors: [
          {
            actorId: 'npc_thay_khai',
            fromPos: [11.8, 0.0, 17.1],
            toPos: [11.8, 0.0, 17.1],
            faceCamera: true,
            anim: 'talk',
          },
          {
            actorId: 'entity_ngoc_vy',
            fromPos: [22.5, 0.0, 18.2],
            toPos: [23.8, 0.0, 18.2],
            faceCamera: true,
            anim: 'twitch',
          },
        ],
      },
    ],
  },
  cs04_lib_blackout: {
    id: 'cs04_lib_blackout',
    titleVi: 'Tiếng Khóc Máu Giữa Dãy Kệ Sách Thư Viện C',
    floorId: 'nt-thu-vien-c',
    beats: [
      {
        durationSec: 3.6,
        speaker: null,
        lineVi:
          'BỤP... BỤP... BỤP! Từng máng đèn huỳnh quang Thư Viện C nổ tắt nối đuôi nhau lao thẳng về phía bạn kèm mùi khói nhang tanh nồng!',
        camPos: [11.0, 1.68, 16.8],
        camLookAt: [11.0, 1.5, 8.5],
        fov: 62,
        fovEnd: 54,
        cameraShake: 0.38,
        handheldSway: 0.42,
        flashBurst: 0.5,
        soundId: 'switch_click',
        actors: [
          {
            actorId: 'entity_ngoc_vy',
            fromPos: [11.0, 0.0, 9.8],
            toPos: [11.0, 0.0, 8.2],
            faceCamera: true,
            anim: 'twitch',
          },
        ],
      },
      {
        durationSec: 4.2,
        speaker: 'Vong Hồn Áo Dài Trắng (Thì thào)',
        lineVi:
          '“Tên em ở dòng thứ 13... sao các người gạch đỏ tên em rồi đốt hồ sơ đi? Mở máy OPAC trả lại tên cho 5 đứa em...”',
        camPos: [11.0, 1.62, 13.8],
        camLookAt: [11.0, 1.55, 5.6],
        fov: 58,
        fovEnd: 42,
        handheldSway: 0.48,
        cameraShake: 0.25,
        redSurge: 0.3,
        soundId: 'ghost_sob',
        voiceId: 'vo_vy_door_plea',
        actors: [
          {
            actorId: 'entity_ngoc_vy',
            fromPos: [11.0, 0.0, 8.2],
            toPos: [11.0, 0.15, 4.8],
            faceCamera: false,
            anim: 'float',
          },
        ],
      },
    ],
  },
  cs05_stage_shadow: {
    id: 'cs05_stage_shadow',
    titleVi: 'Đàn Tế Ngoài Trời Trên Bục Công Viên Sân Khấu',
    floorId: 'khuon-vien-dntu',
    beats: [
      {
        durationSec: 4.0,
        speaker: null,
        lineVi:
          'Đèn pha sân khấu tự bùng cháy đỏ quạch — bóng nữ sinh áo dài trắng cổ quấn bùa chu sa đứng cúi gằm trước micro rỉ máu xuống thảm!',
        camPos: [71.8, 1.75, 80.5],
        camLookAt: [71.8, 1.95, 72.8],
        fov: 60,
        fovEnd: 46,
        cameraShake: 0.45,
        handheldSway: 0.4,
        flashBurst: 0.7,
        redSurge: 0.35,
        soundId: 'dntu_mic_feedback',
        voiceId: 'vo_pa_rollcall_k17',
        actors: [
          {
            actorId: 'entity_ngoc_vy',
            fromPos: [71.8, 0.0, 73.0],
            toPos: [71.8, 0.0, 74.0],
            faceCamera: true,
            anim: 'twitch',
          },
        ],
      },
      {
        durationSec: 3.8,
        speaker: 'Minh Quân',
        lineVi:
          'Thẻ sinh viên Lê Ngọc Vy — K17-013... Khoan đã, sao nhìn thấy con số 17110413 này đầu mình lại nhói buốt như từng tự tay gạch lên nó?!',
        camPos: [71.8, 1.55, 76.8],
        camLookAt: [71.8, 0.9, 73.6],
        fov: 54,
        fovEnd: 48,
        handheldSway: 0.35,
        soundId: 'pickup_keys',
        actors: [
          {
            actorId: 'entity_red_proctor',
            fromPos: [63.8, 0.0, 74.0],
            toPos: [62.0, 0.0, 71.5],
            yaw: -2.2,
            anim: 'walk',
          },
        ],
      },
    ],
  },
  cs06_gym_mirror_step: {
    id: 'cs06_gym_mirror_step',
    titleVi: 'Tấm Gương Âm Giới Phòng GYM — Sáu Cái Xác Chạy Ngược',
    floorId: 'nt-khu-g',
    beats: [
      {
        durationSec: 3.8,
        speaker: null,
        lineVi:
          'Cả 6 cỗ máy chạy bộ đồng loạt rú ga tối đa — trên thảm cao su in hằn những dấu bàn chân trần rướm máu bước giật lùi!',
        camPos: [18.2, 1.68, 9.4],
        camLookAt: [19.4, 1.55, 2.0],
        fov: 58,
        fovEnd: 50,
        cameraShake: 0.35,
        handheldSway: 0.38,
        soundId: 'dntu_treadmill_hum',
        actors: [
          {
            actorId: 'entity_ngoc_vy',
            fromPos: [19.4, 0.0, 2.6],
            toPos: [19.4, 0.0, 1.9],
            faceCamera: true,
            anim: 'twitch',
          },
        ],
      },
      {
        durationSec: 4.0,
        speaker: 'Minh Quân',
        lineVi:
          'Trong gương hiện lên thứ tự máu của những kẻ bị nhốt đêm đó... nhưng ngoài đời màn hình tắt ngóm! Đừng rời mắt khỏi tấm gương!',
        camPos: [18.4, 1.64, 6.2],
        camLookAt: [19.6, 1.55, 1.4],
        fov: 54,
        fovEnd: 44,
        handheldSway: 0.42,
        redSurge: 0.38,
        soundId: 'stinger_unease',
        actors: [
          {
            actorId: 'entity_red_proctor',
            fromPos: [15.8, 0.0, 13.5],
            toPos: [15.8, 0.0, 9.5],
            yaw: 3.14,
            anim: 'walk',
          },
        ],
      },
    ],
  },
  cs07_khu_g_glass_watch: {
    id: 'cs07_khu_g_glass_watch',
    titleVi: 'Mã Trợ Giảng TA-K17-012 & Cái Bóng Sau Vách Kính Tầng 2',
    floorId: 'nt-khu-g',
    beats: [
      {
        durationSec: 4.3,
        speaker: 'Tuấn Kiệt (CLB SMC)',
        lineVi:
          'Anh Quân ơi! Ngoài tài khoản VDK_2019 của Thầy Khải, đêm 13/11 còn một trợ giảng mã TA-K17-012 tự tay quẹt thẻ khóa chết buồng VR! Nhìn sau lưng anh kìa!',
        camPos: [4.8, 5.62, 16.8],
        camLookAt: [6.4, 5.48, 18.0],
        fov: 56,
        fovEnd: 50,
        handheldSway: 0.4,
        cameraShake: 0.25,
        voiceId: 'vo_kiet_warn',
        actors: [
          {
            actorId: 'npc_tuan_kiet',
            fromPos: [6.4, 4.0, 18.2],
            toPos: [6.2, 4.0, 17.8],
            faceCamera: true,
            anim: 'cower',
          },
        ],
      },
      {
        durationSec: 4.0,
        speaker: null,
        lineVi:
          'Sau lớp kính mờ sương Tầng 2, Thầy Vũ Đình Khải đứng bất động cầm bó nhang đỏ rực nhìn thẳng vào bạn rồi lặng lẽ khuất xuống cầu thang.',
        camPos: [8.4, 5.65, 3.4],
        camLookAt: [11.8, 5.45, 3.0],
        fov: 54,
        fovEnd: 42,
        handheldSway: 0.35,
        redSurge: 0.25,
        soundId: 'footstep_heavy',
        actors: [
          {
            actorId: 'npc_thay_khai',
            fromPos: [11.8, 4.0, 2.2],
            toPos: [11.8, 4.0, 3.2],
            faceCamera: true,
            anim: 'walk',
          },
        ],
      },
    ],
  },
  cs08_printer_face: {
    id: 'cs08_printer_face',
    titleVi: 'Xưởng Đúc Mặt Nạ Người Chết & Cơn Đói Của Rối VR',
    floorId: 'nt-nha-f',
    beats: [
      {
        durationSec: 3.9,
        speaker: null,
        lineVi:
          'Đầu phun nhiệt 215°C rít ken két trong bóng tối, đúc ra gương mặt không mắt của Lê Ngọc Vy từ sợi nhựa trắng bệch như xương người!',
        camPos: [4.4, 1.6, 6.9],
        camLookAt: [1.6, 1.15, 6.9],
        fov: 50,
        fovEnd: 42,
        handheldSway: 0.36,
        soundId: 'dntu_printer_whir',
        actors: [
          {
            actorId: 'entity_vr_hollow',
            fromPos: [2.2, 0.0, 4.2],
            toPos: [2.4, 0.0, 4.8],
            faceCamera: true,
            anim: 'twitch',
          },
        ],
      },
      {
        durationSec: 3.8,
        speaker: 'Minh Quân',
        lineVi:
          'Thứ đeo kính VR cháy sém sọ não kia đang lao qua cửa kính! Vừa canh nhiệt máy in vừa rọi thẳng Đèn Flash [F] đốt mắt nó!',
        camPos: [3.8, 1.65, 7.2],
        camLookAt: [6.8, 1.6, 7.0],
        fov: 60,
        fovEnd: 48,
        cameraShake: 0.48,
        handheldSway: 0.45,
        flashBurst: 0.4,
        redSurge: 0.35,
        soundId: 'monster_spot',
        actors: [
          {
            actorId: 'entity_vr_hollow',
            fromPos: [6.8, 0.0, 8.4],
            toPos: [5.6, 0.0, 7.2],
            faceCamera: true,
            anim: 'chase',
          },
        ],
      },
    ],
  },
  cs09_vr_flashback_2019: {
    id: 'cs09_vr_flashback_2019',
    titleVi: 'Ký Ức Cận Tử 23:42 — Tiếng Cào Bật Móng Tay Trong Buồng VR',
    floorId: 'nt-nha-f',
    videoUrl: '/dntu-horror/video/vr-memory-2019.mp4',
    beats: [
      {
        durationSec: 4.5,
        speaker: 'Ký Ức 13/11/2019 (Lê Ngọc Vy)',
        lineVi:
          '“Thầy Khải ơi đừng đốt 13 nén nhang đó! Điện áp 38V làm cháy dây thần kinh của em rồi... cứu em với, em còn đứa em gái nhỏ ở quê!”',
        camPos: [5.4, 1.65, 20.4],
        camLookAt: [2.2, 1.55, 20.6],
        fov: 64,
        fovEnd: 44,
        cameraShake: 0.55,
        handheldSway: 0.5,
        flashBurst: 0.6,
        redSurge: 0.6,
        soundId: 'red_surge',
        voiceId: 'vo_vy_memory',
        actors: [
          {
            actorId: 'entity_ngoc_vy',
            fromPos: [2.2, 0.0, 20.6],
            toPos: [2.8, 0.0, 20.5],
            faceCamera: true,
            anim: 'cower',
          },
          {
            actorId: 'npc_thay_khai',
            fromPos: [3.8, 0.0, 22.8],
            toPos: [3.4, 0.0, 21.8],
            faceCamera: false,
            anim: 'talk',
          },
        ],
      },
      {
        durationSec: 4.2,
        speaker: 'Ký Ức 13/11/2019 (Lê Ngọc Vy gào khóc)',
        lineVi:
          '“Bóng ai đứng ngoài ô kính kia... Anh Quân trợ giảng ơi! Đừng luồn thanh sắt khóa cửa ngoài! Mười móng tay em cào bật hết máu rồi Quân ơi!!”',
        camPos: [4.6, 1.62, 19.6],
        camLookAt: [2.4, 1.58, 20.5],
        fov: 46,
        fovEnd: 36,
        cameraShake: 0.78,
        handheldSway: 0.6,
        flashBurst: 0.7,
        redSurge: 0.78,
        soundId: 'ghost_wail',
        actors: [
          {
            actorId: 'entity_ngoc_vy',
            fromPos: [2.8, 0.0, 20.5],
            toPos: [3.3, 0.0, 20.2],
            faceCamera: true,
            anim: 'lunge',
          },
        ],
      },
    ],
  },
  cs10_linh_reunion_truth: {
    id: 'cs10_linh_reunion_truth',
    titleVi: 'Lê Khánh Linh & Vết Sẹo Sáp Nến Trên Cổ Tay Minh Quân',
    floorId: 'nt-nha-f',
    beats: [
      {
        durationSec: 4.6,
        speaker: 'Lê Khánh Linh',
        lineVi:
          'Tỉnh dậy đi Quân! Nhìn vết bỏng sáp nến chu sa trên cổ tay anh kìa... Anh thực sự không nhớ vì sao em mang họ Lê giống chị Lê Ngọc Vy sao?',
        camPos: [5.4, 1.62, 20.4],
        camLookAt: [3.3, 1.52, 20.2],
        fov: 54,
        fovEnd: 48,
        handheldSway: 0.38,
        voiceId: 'vo_linh_truth',
        actors: [
          {
            actorId: 'npc_khanh_linh',
            fromPos: [3.1, 0.0, 21.0],
            toPos: [3.3, 0.0, 20.2],
            faceCamera: true,
            anim: 'walk',
          },
        ],
      },
      {
        durationSec: 4.8,
        speaker: 'Lê Khánh Linh',
        lineVi:
          'Bảy năm nay em sống chỉ để chờ đêm giỗ Rằm Hạ Nguyên này. Muốn nhớ ra anh là ai đêm 23:42 năm ấy, hãy sang phòng tiệc VIP Khối B và giường tầng KTX của chị Vy!',
        camPos: [4.9, 1.64, 21.1],
        camLookAt: [3.3, 1.52, 20.2],
        fov: 50,
        fovEnd: 45,
        handheldSway: 0.36,
        redSurge: 0.2,
        soundId: 'stinger_unease',
        voiceId: 'vo_linh_sister_reveal',
        actors: [
          {
            actorId: 'npc_khanh_linh',
            fromPos: [3.3, 0.0, 20.2],
            toPos: [3.3, 0.0, 20.2],
            faceCamera: true,
            anim: 'talk',
          },
        ],
      },
    ],
  },
  cs11_hotel_bell_banquet: {
    id: 'cs11_hotel_bell_banquet',
    titleVi: 'Chuông Đồng Chiêu Hồn & Yến Tiệc Mặt Nạ Sứ Khối B',
    floorId: 'nt-khoi-b',
    videoUrl: '/dntu-horror/video/ritual-altar-2019.mp4',
    beats: [
      {
        durationSec: 3.8,
        speaker: null,
        lineVi:
          'KENG... KENG... KENG! Chuông đồng quầy Lễ Tân Khối B tự gõ 3 tiếng chiêu hồn; mùi rượu ngâm chu sa và thịt nguội bốc lên lạnh buốt sống lưng!',
        camPos: [12.3, 1.68, 20.0],
        camLookAt: [12.3, 1.52, 16.4],
        fov: 60,
        fovEnd: 52,
        handheldSway: 0.36,
        flashBurst: 0.35,
        soundId: 'seal_ritual',
        voiceId: 'vo_ritual_whisper',
        actors: [
          {
            actorId: 'entity_faceless_guest',
            fromPos: [12.3, 0.0, 16.8],
            toPos: [12.3, 0.0, 16.4],
            faceCamera: true,
            anim: 'idle',
          },
        ],
      },
      {
        durationSec: 4.3,
        speaker: 'Minh Quân',
        lineVi:
          'Bảy kẻ đeo mặt nạ sứ trắng đã ngồi nâng ly ở đây trong lúc Ngọc Vy tắt thở bên Nhà F... Có kẻ đang giả làm tượng ma-nơ-canh, bật Đèn UV [U] soi chúng ngay!',
        camPos: [6.75, 1.65, 12.2],
        camLookAt: [6.75, 1.45, 4.2],
        fov: 58,
        fovEnd: 46,
        cameraShake: 0.25,
        handheldSway: 0.42,
        redSurge: 0.35,
        soundId: 'breath_eerie',
        actors: [
          {
            actorId: 'entity_faceless_guest',
            fromPos: [5.2, 0.0, 6.4],
            toPos: [5.6, 0.0, 7.2],
            faceCamera: true,
            anim: 'twitch',
          },
          {
            actorId: 'entity_faceless_guest',
            fromPos: [8.4, 0.0, 5.2],
            toPos: [8.0, 0.0, 5.8],
            faceCamera: true,
            anim: 'walk',
          },
        ],
      },
    ],
  },
  cs12_suite_vanity_reveal: {
    id: 'cs12_suite_vanity_reveal',
    titleVi: 'Huyết Mã 13-11-19 Trong Gương Cổ Phòng VIP 501',
    floorId: 'nt-khoi-b',
    beats: [
      {
        durationSec: 4.2,
        speaker: 'Minh Anh (Khoa Khách Sạn)',
        lineVi:
          'Anh cứu em với... chúng bắt em bày bộ ly cúng 13 chén rượu đỏ trong Phòng 501! Lúc em ngước nhìn gương bàn trang điểm, máu tự chảy thành dãy số 13-11-19!',
        camPos: [18.4, 1.62, 8.8],
        camLookAt: [16.45, 1.5, 7.45],
        fov: 54,
        fovEnd: 48,
        handheldSway: 0.4,
        voiceId: 'vo_minhanh_code',
        actors: [
          {
            actorId: 'npc_minh_anh',
            fromPos: [16.1, 0.0, 6.8],
            toPos: [16.45, 0.0, 7.45],
            faceCamera: true,
            anim: 'cower',
          },
        ],
      },
      {
        durationSec: 3.9,
        speaker: 'Minh Quân',
        lineVi:
          '13-11-19... mật mã két sắt Phòng Họp Quốc Tế nơi ông Khải cất tờ khế ước của kẻ thứ sáu! Trước tiên phải qua KTX Khối D cứu Bác Hùng và tìm băng gốc!',
        camPos: [18.4, 1.62, 7.5],
        camLookAt: [20.4, 1.52, 7.5],
        fov: 52,
        fovEnd: 44,
        cameraShake: 0.28,
        handheldSway: 0.36,
        flashBurst: 0.4,
        redSurge: 0.25,
        soundId: 'pickup_keys',
        actors: [
          {
            actorId: 'entity_faceless_guest',
            fromPos: [20.2, 0.0, 7.5],
            toPos: [19.8, 0.0, 7.5],
            faceCamera: true,
            anim: 'twitch',
          },
        ],
      },
    ],
  },
  cs13_ktx_canteen_guard: {
    id: 'cs13_ktx_canteen_guard',
    titleVi: 'Lời Chỉ Điểm Run Rẩy Của Bác Hùng Dưới Kho Cầu Thang KTX',
    floorId: 'nt-ktx-d',
    beats: [
      {
        durationSec: 4.8,
        speaker: 'Bác Hùng (Bảo Vệ Cổng 1)',
        lineVi:
          'Trời đất ơi... Cậu Quân?! Trợ giảng Trần Minh Quân của khóa K17 đấy ư?! Đêm 13/11 năm ấy chính mắt bác thấy cậu ôm cuốn sổ đỏ lao ra khỏi Nhà F khóc như người điên!',
        camPos: [13.8, 1.55, 14.0],
        camLookAt: [16.0, 1.3, 14.0],
        fov: 54,
        fovEnd: 46,
        cameraShake: 0.3,
        handheldSway: 0.42,
        voiceId: 'vo_hung_warning',
        actors: [
          {
            actorId: 'npc_bac_hung',
            fromPos: [16.0, 0.0, 14.0],
            toPos: [15.6, 0.0, 14.0],
            faceCamera: true,
            anim: 'cower',
          },
        ],
      },
      {
        durationSec: 4.5,
        speaker: 'Bác Hùng (Bảo Vệ Cổng 1)',
        lineVi:
          'Ông Khải đập đầu bác nhốt vào đây vì bác biết chiếc xe không biển số chở xác con bé Vy lúc 2 giờ sáng... Cầm kìm này đi, nhưng xin cậu đừng hèn nhát bỏ trốn lần nữa!',
        camPos: [14.4, 1.6, 14.4],
        camLookAt: [17.6, 2.2, 10.2],
        fov: 56,
        fovEnd: 50,
        handheldSway: 0.36,
        soundId: 'pickup_keys',
        actors: [
          {
            actorId: 'npc_bac_hung',
            fromPos: [15.6, 0.0, 14.0],
            toPos: [15.6, 0.0, 14.0],
            faceCamera: true,
            anim: 'talk',
          },
        ],
      },
    ],
  },
  cs14_ktx_dorm_curfew: {
    id: 'cs14_ktx_dorm_curfew',
    titleVi: '00h00 Giờ Tý Điểm Danh Vong — Tiếng Thước Gỗ Trên Tầng 2 KTX',
    floorId: 'nt-ktx-d',
    weatherOverride: 'red_storm',
    videoUrl: '/dntu-horror/video/ktx-curfew-cctv.mp4',
    beats: [
      {
        durationSec: 4.2,
        speaker: null,
        lineVi:
          'ĐÚNG 00:00 — Quạt trần KTX quay ngược ken két như tiếng xương gãy; tiếng thước gỗ gõ CỘC... CỘC... CỘC từng thanh giường sắt tiến vào phòng!',
        camPos: [8.5, 5.25, 13.6],
        camLookAt: [8.5, 6.4, 6.0],
        fov: 64,
        fovEnd: 50,
        cameraShake: 0.52,
        handheldSway: 0.48,
        flashBurst: 0.55,
        redSurge: 0.52,
        soundId: 'dntu_ruler_tap',
        actors: [
          {
            actorId: 'entity_red_proctor',
            fromPos: [16.8, 3.6, 4.2],
            toPos: [13.2, 3.6, 6.4],
            faceCamera: true,
            anim: 'walk',
          },
        ],
      },
      {
        durationSec: 4.0,
        speaker: 'Cô Thảo (Khóc nghẹn trong góc tối)',
        lineVi:
          '“Nó đang tìm người nằm giường số 13 góc Tây Bắc... Bịt chặt miệng lại, giữ nhịp tim thật khẽ bằng phím [Space] kẻo nó nghe thấy tiếng tim người sống!”',
        camPos: [8.5, 5.2, 11.2],
        camLookAt: [4.8, 5.1, 2.6],
        fov: 54,
        fovEnd: 46,
        handheldSway: 0.45,
        redSurge: 0.35,
        soundId: 'heartbeat_fast',
        actors: [
          {
            actorId: 'npc_co_thao',
            fromPos: [4.8, 3.6, 2.4],
            toPos: [4.8, 3.6, 2.4],
            faceCamera: true,
            anim: 'cower',
          },
          {
            actorId: 'entity_ngoc_vy',
            fromPos: [3.2, 3.8, 14.2],
            toPos: [3.6, 3.9, 12.8],
            faceCamera: true,
            anim: 'float',
          },
        ],
      },
    ],
  },
  cs15_studio_live_broadcast: {
    id: 'cs15_studio_live_broadcast',
    titleVi: '● ON AIR — Cuộn Băng Tuyệt Mệnh Của Lê Ngọc Vy Lên Sóng',
    floorId: 'nt-khu-a',
    weatherOverride: 'red_storm',
    beats: [
      {
        durationSec: 4.6,
        speaker: 'Cuộn Băng DNTU News 2019 (Giọng Lê Ngọc Vy)',
        lineVi:
          '“Nếu ai phát được băng này, tôi là Lê Ngọc Vy K17-013... Thầy Vũ Đình Khải đang lập đàn Bùa Chu Sa trước buồng VR, và anh Minh Quân đang đứng gác cửa ngoài...”',
        camPos: [22.25, 1.68, 11.2],
        camLookAt: [22.25, 1.55, 6.0],
        fov: 58,
        fovEnd: 46,
        handheldSway: 0.4,
        flashBurst: 0.5,
        redSurge: 0.38,
        soundId: 'dntu_pa_static',
        voiceId: 'vo_news_2019',
        actors: [
          {
            actorId: 'entity_ngoc_vy',
            fromPos: [22.25, 0.05, 5.8],
            toPos: [22.25, 0.12, 6.6],
            faceCamera: true,
            anim: 'float',
          },
        ],
      },
      {
        durationSec: 3.9,
        speaker: null,
        lineVi:
          'RẦM! RẦM! RẦM! Giám Thị Điểm Danh Đỏ điên cuồng bổ nứt toạc cửa Trường Quay — lao ngay ra bão bật 3 trụ đèn pha đốt cháy trận đồ Quan Lạc Âm!',
        camPos: [22.25, 1.65, 9.6],
        camLookAt: [22.25, 1.6, 13.6],
        fov: 66,
        fovEnd: 50,
        cameraShake: 0.85,
        handheldSway: 0.55,
        flashBurst: 0.75,
        redSurge: 0.68,
        soundId: 'door_bang',
        actors: [
          {
            actorId: 'entity_red_proctor',
            fromPos: [22.25, 0.0, 13.8],
            toPos: [22.25, 0.0, 12.4],
            faceCamera: true,
            anim: 'lunge',
          },
        ],
      },
    ],
  },
  cs16_campus_storm_chase: {
    id: 'cs16_campus_storm_chase',
    titleVi: 'Ba Cột Sáng Phá Trận Bùa Máu Giữa Bão Sấm Đỏ',
    floorId: 'khuon-vien-dntu',
    weatherOverride: 'red_storm',
    beats: [
      {
        durationSec: 4.0,
        speaker: 'Lê Khánh Linh (Bộ đàm)',
        lineVi:
          'Ba cột đèn pha Sân Khấu, Hồ Bơi và Sân Tennis đã xuyên thủng màn sương chu sa! Mười ba lá bùa trấn cổng Khu G cháy rụi rồi!',
        camPos: [90.2, 3.2, 130.0],
        camLookAt: [116.5, 6.0, 58.0],
        fov: 68,
        fovEnd: 58,
        cameraShake: 0.45,
        handheldSway: 0.44,
        flashBurst: 0.8,
        redSurge: 0.3,
        soundId: 'dntu_spotlight_boom',
        voiceId: 'vo_linh_finale_run',
        actors: [
          {
            actorId: 'entity_red_proctor',
            fromPos: [94.0, 0.0, 112.0],
            toPos: [102.0, 0.0, 88.0],
            faceCamera: false,
            anim: 'chase',
          },
        ],
      },
      {
        durationSec: 3.8,
        speaker: 'Lê Khánh Linh (Nghẹn giọng)',
        lineVi:
          'Lên Hội Trường Tầng 2 Khu G đi Trần Minh Quân... Chị Ngọc Vy và cả lớp K17 đang đợi người giữ sổ năm xưa gọi tên lần cuối cùng!',
        camPos: [112.0, 2.4, 74.0],
        camLookAt: [118.0, 5.2, 54.0],
        fov: 60,
        fovEnd: 48,
        handheldSway: 0.38,
        soundId: 'ambient_chase',
        actors: [
          {
            actorId: 'entity_ngoc_vy',
            fromPos: [116.5, 0.0, 62.0],
            toPos: [116.5, 0.2, 59.5],
            faceCamera: true,
            anim: 'float',
          },
        ],
      },
    ],
  },
  cs17_auditorium_confrontation: {
    id: 'cs17_auditorium_confrontation',
    titleVi: 'Lễ Điểm Danh Thứ 13 — Sự Thật Tàn Khốc Về Trần Minh Quân',
    floorId: 'nt-khu-g',
    weatherOverride: 'red_storm',
    beats: [
      {
        durationSec: 5.0,
        speaker: 'Thầy Vũ Đình Khải',
        lineVi:
          'Bỏ vở kịch sinh viên khóa K20 ngây thơ đó đi Trần Minh Quân! Đêm Rằm Hạ Nguyên 13/11/2019, chính bàn tay trợ giảng của em đã luồn thanh sắt chữ U khóa chết Lê Ngọc Vy trong buồng VR lúc 23 giờ 42 phút!',
        camPos: [18.6, 5.95, 12.6],
        camLookAt: [20.0, 5.95, 19.4],
        fov: 58,
        fovEnd: 44,
        cameraShake: 0.42,
        handheldSway: 0.4,
        flashBurst: 0.55,
        redSurge: 0.5,
        voiceId: 'vo_khai_twist',
        actors: [
          {
            actorId: 'npc_thay_khai',
            fromPos: [20.0, 4.42, 19.6],
            toPos: [20.0, 4.42, 19.0],
            faceCamera: true,
            anim: 'talk',
          },
        ],
      },
      {
        durationSec: 4.8,
        speaker: 'Thầy Vũ Đình Khải',
        lineVi:
          'Vì sợ bị đuổi học và mất tiền chạy thận cho mẹ, em đã cầm Sổ Điểm Danh Đỏ ký cam kết rồi phát điên tự quên sạch! Ném cuộn băng vào lò hương đi Quân — không có nó, cả thầy và em đều vô tội!',
        camPos: [18.8, 5.95, 15.2],
        camLookAt: [20.0, 5.95, 18.8],
        fov: 48,
        fovEnd: 39,
        cameraShake: 0.35,
        handheldSway: 0.42,
        redSurge: 0.62,
        soundId: 'seal_ritual',
        voiceId: 'vo_khai_cult',
        actors: [
          {
            actorId: 'npc_thay_khai',
            fromPos: [20.0, 4.42, 19.0],
            toPos: [19.8, 4.42, 18.5],
            faceCamera: true,
            anim: 'walk',
          },
          {
            actorId: 'entity_red_proctor',
            fromPos: [22.2, 4.42, 19.2],
            toPos: [21.6, 4.42, 18.6],
            faceCamera: true,
            anim: 'idle',
          },
        ],
      },
      {
        durationSec: 4.8,
        speaker: 'Lê Khánh Linh',
        lineVi:
          'Em gọi anh về đêm giỗ thứ 7 không phải để báo thù, mà để anh tự tay mở chiếc chốt sắt anh đã gài! Đốt Sổ Thế Mạng và đối diện pháp luật đi Quân — xin anh đừng giết chị Ngọc Vy thêm một lần nữa!',
        camPos: [21.2, 5.65, 14.2],
        camLookAt: [18.2, 5.55, 15.8],
        fov: 52,
        fovEnd: 44,
        handheldSway: 0.38,
        flashBurst: 0.4,
        soundId: 'ghost_peace',
        actors: [
          {
            actorId: 'npc_khanh_linh',
            fromPos: [17.6, 4.0, 14.8],
            toPos: [18.4, 4.0, 15.8],
            faceCamera: true,
            anim: 'talk',
          },
          {
            actorId: 'entity_ngoc_vy',
            fromPos: [17.2, 4.1, 16.6],
            toPos: [17.6, 4.15, 16.2],
            faceCamera: true,
            anim: 'float',
          },
        ],
      },
    ],
    moralChoice: {
      promptVi: 'PHÁN QUYẾT LƯƠNG TÂM CỦA TRẦN MINH QUÂN TRƯỚC ĐÀN TẾ HỌC KỲ 13',
      optionA: {
        id: 'burn_ledger',
        labelVi: '🔥 Đốt Sổ Điểm Danh Thế Mạng & Ra Đầu Thú Chuộc Tội (True Ending)',
        subVi:
          'Yêu cầu đủ 6/6 Hồ Sơ Chứng Cứ — Phá hủy đàn tế Quan Lạc Âm, vạch trần Vũ Đình Khải và giải thoát Lê Ngọc Vy.',
        requiresAllEvidence: true,
      },
      optionB: {
        id: 'proctor_13',
        labelVi: '🕯️ Ném Cuộn Băng 2019 Vào Lò Hương & Che Giấu Tội Ác (Eternal Damnation)',
        subVi:
          'Điểm chỉ máu vào trang cuối Sổ Điểm Danh theo lời Thầy Khải để chôn vùi tội đồng phạm năm 2019 mãi mãi...',
      },
    },
  },
  cs18_ending_burn_ledger: {
    id: 'cs18_ending_burn_ledger',
    titleVi: 'Kết Thúc A · Đốt Sổ Thế Mạng — Hoa Phượng Trắng Bình Minh',
    floorId: 'khuon-vien-dntu',
    weatherOverride: 'dawn_epilogue',
    beats: [
      {
        durationSec: 4.8,
        speaker: null,
        lineVi:
          'Ngọn lửa đỏ thiêu rụi cuốn Sổ Điểm Danh Chu Sa thành tro trắng; ánh nắng ban mai vỡ òa trên Sân Nhạc Nước, cuốn tan bảy năm sương máu bao phủ DNTU.',
        camPos: [48.0, 2.4, 166.0],
        camLookAt: [48.0, 3.8, 142.0],
        fov: 62,
        fovEnd: 56,
        handheldSway: 0.28,
        whiteFade: 0.5,
        soundId: 'ghost_peace',
        actors: [
          {
            actorId: 'entity_ngoc_vy',
            fromPos: [48.0, 0.0, 148.0],
            toPos: [48.0, 0.25, 146.0],
            faceCamera: true,
            anim: 'float',
          },
        ],
      },
      {
        durationSec: 5.4,
        speaker: 'Lê Khánh Linh',
        lineVi:
          'Nhìn kìa Quân... chị Ngọc Vy không còn khóc nữa. Cảm ơn anh đã can đảm mở cánh cửa năm ấy ra... Khi anh chấp nhận trả giá hết tội lỗi, chị em sẽ tha thứ cho anh.',
        camPos: [45.8, 1.78, 158.0],
        camLookAt: [48.0, 1.9, 147.0],
        fov: 54,
        fovEnd: 48,
        handheldSway: 0.25,
        whiteFade: 0.18,
        voiceId: 'vo_ending_true',
        actors: [
          {
            actorId: 'npc_khanh_linh',
            fromPos: [46.6, 0.0, 153.5],
            toPos: [47.2, 0.0, 150.5],
            faceCamera: false,
            anim: 'walk',
          },
          {
            actorId: 'npc_bac_hung',
            fromPos: [49.5, 0.0, 162.0],
            toPos: [49.0, 0.0, 158.0],
            faceCamera: true,
            anim: 'idle',
          },
        ],
      },
    ],
  },
  cs19_ending_late_bell: {
    id: 'cs19_ending_late_bell',
    titleVi: 'Kết Thúc B · Lần Bỏ Trốn Thứ Hai Qua Cổng 2 Sân Tennis',
    floorId: 'khuon-vien-dntu',
    weatherOverride: 'rain_curfew',
    beats: [
      {
        durationSec: 4.4,
        speaker: 'Minh Quân (Thở dốc hoảng loạn)',
        lineVi:
          'Xích sắt Cổng 2 đứt rồi! Mình không thể vào tù được... chạy thôi, chạy thật xa khỏi ngôi trường này như đêm năm ấy!',
        camPos: [91.0, 1.8, 179.5],
        camLookAt: [91.0, 1.9, 188.0],
        fov: 66,
        fovEnd: 58,
        cameraShake: 0.5,
        handheldSway: 0.55,
        soundId: 'door_unlock',
        actors: [
          {
            actorId: 'entity_red_proctor',
            fromPos: [91.0, 0.0, 168.0],
            toPos: [91.0, 0.0, 176.5],
            faceCamera: true,
            anim: 'chase',
          },
        ],
      },
      {
        durationSec: 4.8,
        speaker: 'Cuộc Gọi Video: LÊ NGỌC VY (23:42 Đêm Hôm Sau)',
        lineVi:
          '“Anh cắt được xích cổng trường... nhưng thanh chốt sắt anh gài trong tim anh vẫn còn khóa chặt. Mở cửa phòng trọ ra đi anh Quân, em đứng ngay ngoài hành lang rồi...”',
        camPos: [48.0, 2.0, 196.0],
        camLookAt: [48.0, 2.1, 187.5],
        fov: 56,
        fovEnd: 42,
        cameraShake: 0.35,
        handheldSway: 0.42,
        flashBurst: 0.5,
        redSurge: 0.45,
        soundId: 'phone_ring',
        voiceId: 'vo_vy_ghost_call',
        actors: [
          {
            actorId: 'entity_ngoc_vy',
            fromPos: [48.0, 0.0, 186.5],
            toPos: [48.0, 0.0, 189.0],
            faceCamera: true,
            anim: 'twitch',
          },
        ],
      },
    ],
  },
  cs20_ending_proctor_13: {
    id: 'cs20_ending_proctor_13',
    titleVi: 'Kết Thúc C · Hóa Thân Thành Giám Thị Đỏ Thứ 13',
    floorId: 'khuon-vien-dntu',
    weatherOverride: 'red_storm',
    beats: [
      {
        durationSec: 4.5,
        speaker: null,
        lineVi:
          'Mười ba hồi chuông đồng trầm đục vang lên như tiếng đóng đinh quan tài. Cuộn băng cháy rụi trong lò chu sa, còn Vũ Đình Khải mỉm cười bước qua cổng khóa trái bạn ở lại mãi mãi.',
        camPos: [48.0, 1.9, 189.0],
        camLookAt: [48.0, 2.2, 196.0],
        fov: 60,
        fovEnd: 46,
        cameraShake: 0.4,
        handheldSway: 0.38,
        redSurge: 0.7,
        soundId: 'dntu_bell_distorted',
        actors: [
          {
            actorId: 'npc_thay_khai',
            fromPos: [48.0, 0.0, 193.0],
            toPos: [48.0, 0.0, 198.5],
            faceCamera: false,
            anim: 'walk',
          },
        ],
      },
      {
        durationSec: 5.0,
        speaker: 'Loa Phát Thanh DNTU (Đêm 13/11 Năm Sau)',
        lineVi:
          '“22 giờ 30 phút Rằm Hạ Nguyên... Kẻ giữ Sổ Điểm Danh Đỏ cầm thước gỗ ngẩng mặt lên sau song sắt Cổng 1. Gương mặt mục rữa rỉ máu chu sa đó chính là Trần Minh Quân.”',
        camPos: [44.2, 1.75, 195.8],
        camLookAt: [48.0, 1.85, 188.5],
        fov: 54,
        fovEnd: 38,
        cameraShake: 0.75,
        handheldSway: 0.5,
        flashBurst: 0.8,
        redSurge: 0.8,
        soundId: 'ghost_laugh',
        actors: [
          {
            actorId: 'entity_red_proctor',
            fromPos: [48.0, 0.0, 188.5],
            toPos: [45.6, 0.0, 193.8],
            faceCamera: true,
            anim: 'lunge',
          },
        ],
      },
    ],
  },
};

export const DNTU_NOTES: Record<string, DntuNoteDef> = {
  note_01_guard_log: {
    id: 'note_01_guard_log',
    title: 'Sổ Trực Ca Đêm Rằm Hạ Nguyên (13/11/2019)',
    dateLabel: '13/11/2019 · 22:30 – 02:15',
    locationLabel: 'Chốt Bảo Vệ Cổng Chính',
    bodyLines: [
      'Ca trực: Nguyễn Văn Hùng — Cổng 1 đường Nguyễn Khuyến (Đêm 17 tháng Mười âm lịch).',
      '22:15: Năm sinh viên học bổng K17 (đứng đầu là con bé mồ côi Lê Ngọc Vy) theo cậu trợ giảng trẻ ôm cuốn sổ bìa đỏ đi vào Nhà F. Lạ là sau lưng ông Khải có người bưng cả thúng nhang trầm và bát sành đựng chất lỏng đỏ tanh nồng.',
      '23:42: Đèn toàn khu Nhà F chớp tím rồi tắt phụt. Tiếng con gái gào thét đập kính vang tới tận sân giữa nhưng còi báo cháy vừa reo 2 giây đã bị ngắt từ Khu G.',
      '02:15: Ông Khải cấm tuyệt đối mở Cổng 1. Một chiếc xe thùng kín không biển số lùi vào cổng phụ sau KTX, đẩy ra chiếc băng ca phủ vải trắng dán chằng chịt Bùa Chu Sa vàng...',
    ],
  },
  note_02_k17_notice: {
    id: 'note_02_k17_notice',
    title: 'Mật Lệnh: "Đề Án Cận Tử — Học Kỳ Thứ 13"',
    dateLabel: '05/11/2019',
    locationLabel: 'Khu A · Sảnh Hiệu Bộ',
    bodyLines: [
      'TÀI LIỆU NỘI BỘ HỘI BẢO TRỢ — NGHIÊM CẤM SAO CHÉP DƯỚI MỌI HÌNH THỨC.',
      'Giao thức đồng bộ 3 cực vào giờ Hợi đêm Hạ Nguyên: Buồng Cảm Giác Cận Tử VR 38V (Nhà F) — Máy chủ Thu Sóng Não Điểm Danh (Khu G) — Kho Lưu Trữ Linh Ký OPAC (Thư Viện C).',
      'Dòng bút máy mực đỏ của Vũ Đình Khải ghi ở lề dưới: "Phải chọn sinh viên mồ côi không thân thích làm Vật Chứa Số 13. Người khóa thanh sắt bên ngoài bắt buộc phải là trợ giảng sống để gánh thay nghiệp sát theo lệ Quan Lạc Âm."',
    ],
  },
  note_03_borrow_slip: {
    id: 'note_03_borrow_slip',
    title: 'Phiếu Mượn Sách Cuối & Lời Nhắn Gấp Của Lê Ngọc Vy',
    dateLabel: '12/11/2019 · 21:15',
    locationLabel: 'Thư Viện C · Sảnh Đón',
    bodyLines: [
      'Sinh viên: Lê Ngọc Vy · MSSV: 17110413 · Thủ khoa K17 (Học bổng Quỹ Bảo Trợ Khối B).',
      'Tài liệu tra cứu: "Giao Diện Thần Kinh Trực Tiếp" kèm bản chụp lén trang cổ thư "Lễ Điểm Danh Thế Mạng — Quan Lạc Âm".',
      'Mặt sau phiếu viết vội bằng bút chì gãy ngòi: "Bé Linh ơi, chị phát hiện học bổng nuôi hai chị em mình là cái bẫy chọn người thế mạng! Nếu đêm mai sau 23h chị không gọi về quê, em phải nhớ mã 17110413 trên máy OPAC để tìm xác chị!"',
    ],
  },
  note_04_dewey_k17: {
    id: 'note_04_dewey_k17',
    title: 'Ba Lọn Tóc Tết Chỉ Đỏ Kẹp Trong Hồ Sơ Dewey K17',
    dateLabel: '14/11/2019 · 02:14',
    locationLabel: 'Thư Viện C · Khu Đọc Sách (Kệ A2)',
    bodyLines: [
      'Giấu sâu sau dãy giáo trình Kệ A2 là một phong bì giấy bản ố vàng có buộc 3 lọn tóc đen tết chỉ đỏ cùng lá bùa trấn khẩu:',
      '• Khóa truy xuất phân vùng âm OPAC: 1711 — 0413 — K17.',
      '• Biên bản chỉnh sửa hệ thống lúc 02:14 sáng 14/11/2019: Chuyển trạng thái 5 sinh viên K17 từ "Đang theo học" sang "Tự ý bỏ học không rút hồ sơ" nhằm hợp thức hóa việc biến mất.',
      '• Mẩu giấy ghi tên người nộp sổ điểm danh gốc về kho mật: Trợ giảng TA-K17-012.',
    ],
  },
  note_05_mot_cua_form: {
    id: 'note_05_mot_cua_form',
    title: 'Đơn Kêu Cứu Nhòe Nước Mắt Của Cô Bé Lê Khánh Linh 14 Tuổi',
    dateLabel: '20/11/2019',
    locationLabel: 'Khu G T1 · Bộ Phận Một Cửa',
    bodyLines: [
      '“Kính gửi Ban Giám Hiệu, cháu là Lê Khánh Linh (sinh năm 2005), em gái ruột duy nhất của chị Lê Ngọc Vy khóa K17...”',
      '“Tại sao đêm 14/11 người của ông Vũ Đình Khải chỉ mang về quê cháu một hũ tro lạnh ngắt, nói chị cháu đột quỵ suy tim rồi tự ý hỏa táng không cho cháu nhìn mặt chị lần cuối? Móng tay chị cháu dính trong chiếc áo dài trả về bị gãy nát hết cả mười ngón!”',
      'Đóng dấu mực đỏ đè ngang trang giấy: "ĐƠN VÔ CĂN CỨ — THU HỒI VĨNH VIỄN, CẤM LƯU TRỮ — PHÓ BAN VŨ ĐÌNH KHẢI".',
    ],
  },
  note_06_src_whiteboard: {
    id: 'note_06_src_whiteboard',
    title: 'Sơ Đồ Phục Dựng Hiện Trường Của Lê Khánh Linh (Đêm Giỗ Thứ 7)',
    dateLabel: '13/11/2026 · 21:45',
    locationLabel: 'Nhà F · Hành Lang Innovation',
    bodyLines: [
      'Nét bút dạ đỏ khoanh tròn sơ đồ Phòng VR Lab Nhà F trên bảng trắng CLB SRC:',
      '“Mất tròn 7 năm giấu họ Lê thi vào DNTU, cuối cùng mình đã tìm ra KẺ THỨ SÁU đứng ngoài cửa buồng VR lúc 23:42 đêm 13/11/2019.”',
      '“Anh ta không chết — cú sốc tội lỗi khiến não anh ta tự dựng lên màn sương quên phân ly, tưởng mình chỉ là cậu sinh viên khóa sau vô tội. Đêm nay Rằm Hạ Nguyên tròn 7 năm, mình đã nhắn tin gọi anh ta bước qua Cổng 1. Chính tay anh gài chốt, chính tay anh phải mở nó ra, Trần Minh Quân ạ.”',
    ],
  },
  note_07_hotel_guestbook: {
    id: 'note_07_hotel_guestbook',
    title: 'Sổ Yến Tiệc Mặt Nạ Sứ & Công Thức Rượu Chu Sa (Phòng 501)',
    dateLabel: '14/11/2019 · 01:00',
    locationLabel: 'Khối B · Sảnh Lễ Tân Khách Sạn 5 Sao',
    bodyLines: [
      'Khách đoàn mật (7 vị — yêu cầu tắt toàn bộ camera hành lang Khối B, đeo mặt nạ sứ trắng suốt buổi tiệc tại Nhà Hàng & Phòng Tổng Thống 501).',
      '01:10 sáng: Ông V.Đ.K mang ổ cứng ghi sóng não cận tử từ Nhà F sang trình chiếu. Cả bàn tiệc vỗ tay nâng ly "Rượu Thức Tỉnh" (pha đúng thứ tự: Thảo Mộc Hibiscus Đỏ – Cam Sành Biên Hòa – Mật Ong Rừng Đồng Nai).',
      'Ghi chú phục vụ bàn: "Ông khách đeo mặt nạ nứt bên trái để lại phong bì 300 triệu tiền mặt gọi là tiền bịt miệng và viện phí chạy thận cho mẹ cậu trợ giảng đã khóa cửa phòng thí nghiệm."',
    ],
  },
  note_08_co_thao_audio: {
    id: 'note_08_co_thao_audio',
    title: 'Băng Ghi Âm Run Rẩy Của Cô Thảo Quản Lý Ký Túc Xá',
    dateLabel: '13/11/2026 · 22:20',
    locationLabel: 'KTX Khối D · Canteen Tầng Trệt',
    bodyLines: [
      '“Mô Phật... đúng 7 năm rồi, mùi nhang khét lẹt đó lại bốc lên từ gầm cầu thang Canteen y hệt đêm con bé Vy mất...”',
      '“Đứa nào còn kẹt lại KTX nghe lời cô: đúng 00h00 giờ Tý, tiếng thước gỗ của Giám Thị Đỏ sẽ gõ từng bậc thang lên Tầng 2. Giường tầng góc Tây Bắc của con bé Vy cô trải chiếu trắng thờ 7 năm nay, tối nào rằm tháng Mười chiếu cũng ướt đẫm vết máu mười đầu ngón tay!”',
      '“Con bé giấu cuốn nhật ký với cuộn băng gốc dưới ngăn gỗ khóa kín giữa phòng ấy... Lấy được rồi nhớ nín thở đừng để tim đập mạnh!”',
    ],
  },
  note_09_talisman_manual: {
    id: 'note_09_talisman_manual',
    title: 'Bản Chép Tay Cổ Thuật: "Lễ Điểm Danh Thế Mạng — Quan Lạc Âm"',
    dateLabel: 'Tháng 10 Âm Lịch · Kỷ Hợi 2019',
    locationLabel: 'Nhà F · Kẹt Dưới Bệ Máy Chủ Phòng VR',
    voiceId: 'vo_ritual_whisper',
    bodyLines: [
      '“Phàm muốn tách hồn phách còn nguyên ý thức lúc lâm chung để luyện Linh Ký Trường Sinh, phải chọn đêm Rằm Hạ Nguyên âm khí cực thịnh.”',
      '“Dùng máu gà trống đen trộn thần sa (Chu Sa) vẽ 13 đạo bùa niêm kín các khe cửa buồng kín, thắp 13 nén Dẫn Hồn Hương cháy ngược từ gốc lên ngọn.”',
      '“Hệ trọng nhất: Chủ tế tuyệt đối không tự tay khóa chốt sát sinh. Phải ép một kẻ sống mang ơn (Người Giữ Sổ) tự tay luồn thanh sắt khóa cửa và xướng danh số 13. Hễ kẻ giữ sổ còn sống mà quên tội, oan hồn số 13 mãi mãi bị giam trong buồng tối không thể đầu thai!”',
    ],
  },
  note_10_mortuary_transfer: {
    id: 'note_10_mortuary_transfer',
    title: 'Phiếu Bàn Giao Thi Thể Mật Lúc 02h45 & Biên Bản Bị Tẩy Xóa',
    dateLabel: '14/11/2019 · 02:45',
    locationLabel: 'KTX Khối D · Cổng Phụ Sau Khu Thể Thao E',
    bodyLines: [
      'MÃ HỒ SƠ XỬ LÝ NỘI BỘ: K17-013 (Nữ, 20 tuổi — Lê Ngọc Vy).',
      'Tình trạng thi thể thực tế khi mở buồng VR lúc 00:35: Xuất huyết kết mạc mắt hai bên do xung điện 38V; thanh quản rách tụ máu; toàn bộ 10 móng tay bật gốc gãy găm vào gioăng cao su cửa kính cách âm.',
      'Chỉ đạo của Phó Ban V.Đ.K (đã ký nháy): "Tuyệt đối không gọi pháp y thành phố. Ghi nguyên nhân tử vong: Đột quỵ suy tim cấp khi tự học đêm tại KTX. Chuyển lò thiêu ngoại ô trước 05:00 sáng."',
    ],
  },
  note_11_ta_confession_draft: {
    id: 'note_11_ta_confession_draft',
    title: 'Lá Thư Tuyệt Mệnh Xé Dở Của Trợ Giảng TA-K17-012 (Chữ Của Quân)',
    dateLabel: '15/11/2019 · 03:13',
    locationLabel: 'Khu A · Kẹp Sau Ngăn Két Phòng Họp Quốc Tế',
    bodyLines: [
      'Nét chữ run bần bật nhòe vết nước mắt — giống hệt nét chữ viết tay của chính bạn hiện tại:',
      '“Mẹ ơi con là thằng sát nhân. Đêm qua ca lọc thận của mẹ thành công bằng tiền của ông Khải, nhưng đổi lại con đã giết cái Vy rồi mẹ ơi...”',
      '“Lúc khói nhang đỏ tràn ngập buồng VR, cái Vy áp mặt vào tấm kính nhìn thẳng vào mắt con, mười đầu ngón tay nó tóe máu gõ bộp bộp van xin: Anh Quân mở chốt sắt cứu em! Nhưng ông Khải đứng sau lưng dọa rút ống thở viện phí của mẹ... Con đã nhắm mắt ấn thanh sắt chữ U xuống rồi bịt tai chạy trốn.”',
      '“Đầu con đau như búa bổ... ước gì con đập đầu quên sạch tên mình, quên sạch đêm 13 tháng 11 này đi...”',
    ],
  },
  note_12_vy_final_prayer: {
    id: 'note_12_vy_final_prayer',
    title: 'Mặt Sau Lá Bùa Chu Sa Cào Bằng Móng Tay Máu Của Ngọc Vy',
    dateLabel: '13/11/2019 · 23:49',
    locationLabel: 'Nhà F · Mặt Trong Cửa Kính Buồng VR Lab',
    voiceId: 'vo_vy_door_plea',
    bodyLines: [
      'Những nét chữ ngoằn ngoèo cào rách giấy vàng bằng đầu ngón tay mất móng trong bóng tối ngạt thở:',
      '“Lạnh quá Linh ơi... Chị không ra khỏi cái hộp sắt này được nữa rồi.”',
      '“Bảy năm... Đợi đủ bảy mùa mưa Rằm Hạ Nguyên, chị sẽ gom đủ 13 tiếng chuông gọi người cầm sổ đỏ năm nay quay về trường.”',
      '“Anh Quân ơi... em không cần anh chết đền mạng cho em. Em chỉ cần anh nhớ ra tên em, mở thanh sắt này ra và đốt cuốn sổ máu đó đi thôi...”',
    ],
  },
};

export const DNTU_PHONE_MESSAGES: readonly DntuPhoneMessage[] = [
  {
    id: 'msg_01',
    unlockQuestOrder: 0,
    sender: 'Khánh Linh (CLB SRC)',
    timeLabel: '22:28',
    text: 'Quân ơi tới Cổng 1 chưa?! Đêm nay giỗ 7 năm Rằm Hạ Nguyên, loa trường tự nhiên đọc tên Khóa K17! Vào chốt bảo vệ xoay bộ đàm 104.7 MHz bắt sóng của Linh ngay!',
    urgent: true,
  },
  {
    id: 'msg_02',
    unlockQuestOrder: 1,
    sender: 'SỐ KHÔNG XÁC ĐỊNH (1711-0413)',
    timeLabel: '22:34',
    text: 'Anh về rồi đấy à... bảy năm rồi cổ tay anh còn đau vết sáp nến đỏ không? Đừng nhìn vào kính chắn gió xe ô tô ở nhà xe lâu quá nhé...',
    urgent: true,
  },
  {
    id: 'msg_03',
    unlockQuestOrder: 2,
    sender: 'Thầy Vũ Đình Khải',
    timeLabel: '22:39',
    text: 'Minh Quân, thầy thấy bóng em qua camera Sân Nhạc Nước. Vào Sảnh Hiệu Bộ Khu A gặp thầy ngay — có những chuyện năm cũ em không nên tự ý bới lại trong đêm nay.',
  },
  {
    id: 'msg_04',
    unlockQuestOrder: 3,
    sender: 'LÊ NGỌC VY (KHÔNG XÁC ĐỊNH)',
    timeLabel: '22:51',
    text: 'Thẻ sinh viên của em rơi trên bục Công Viên Sân Khấu... Nhặt lên đi anh trợ giảng, đừng giả vờ không nhận ra gương mặt em nữa.',
    urgent: true,
  },
  {
    id: 'msg_05',
    unlockQuestOrder: 5,
    sender: 'TỔNG ĐÀI OPAC 2019',
    timeLabel: '23:06',
    text: '[CẢNH BÁO ÂM TẦN] Phân vùng K17 đã bị khóa bằng Bùa Chu Sa lúc 02:14 ngày 14/11/2019 bởi quản trị viên VDK_2019 & trợ giảng TA-K17-012.',
  },
  {
    id: 'msg_06',
    unlockQuestOrder: 7,
    sender: 'Tuấn Kiệt (CLB SMC)',
    timeLabel: '23:22',
    text: 'Anh Quân cứu em trên Phòng Tin Học Tầng 2 Khu G với! Cửa cầu thang khóa đỏ rồi — vào Phòng GYM nhìn qua tấm gương lớn mới thấy thứ tự tắt 6 máy chạy bộ ma!',
    urgent: true,
  },
  {
    id: 'msg_07',
    unlockQuestOrder: 9,
    sender: 'TRỢ GIẢNG TA-K17-012 (Bản nháp đã lưu 2019)',
    timeLabel: '23:42',
    text: '[TIN NHẮN CHƯA GỬI — 13/11/2019 23:42]: Thầy Khải ơi con bé Vy đập kính chảy máu khắp tay rồi, mở thanh sắt ra đi thầy ơi em xin thầy!!',
    urgent: true,
  },
  {
    id: 'msg_08',
    unlockQuestOrder: 10,
    sender: 'Khánh Linh (CLB SRC)',
    timeLabel: '23:48',
    text: 'Linh đang ở trong Phòng VR Lab Nhà F — đúng căn phòng đêm 23:42 năm ấy! Cẩn thận lũ Rối VR ngoài hành lang, rọi thẳng Đèn Flash [F] vào mặt chúng để khóa cứng chúng lại!',
    urgent: true,
  },
  {
    id: 'msg_09',
    unlockQuestOrder: 12,
    sender: 'Lê Khánh Linh (Em gái K17-013)',
    timeLabel: '00:01',
    text: 'Giờ anh đã biết em là ai rồi Quân. Sang Nhà Hàng 5 Sao Khối B bật Đèn UV [U] vượt qua 7 Bóng Tiệc Mặt Nạ Sứ lấy huyết mã két sắt trong gương Phòng 501 đi!',
  },
  {
    id: 'msg_10',
    unlockQuestOrder: 14,
    sender: 'LÊ NGỌC VY (KHÔNG XÁC ĐỊNH)',
    timeLabel: '00:00',
    text: '00h00 giờ giới nghiêm KTX... Tiếng thước gỗ đang lên cầu thang Tầng 2 rồi. Lên giường góc Tây Bắc của em lấy cuốn nhật ký đi anh Quân... nín thở nhé.',
    urgent: true,
  },
  {
    id: 'msg_11',
    unlockQuestOrder: 15,
    sender: 'Bác Hùng (Bảo Vệ Cổng 1)',
    timeLabel: '01:12',
    text: 'Quân ơi! Có Mã Két 13-11-19 và Cuộn Băng gốc của cái Vy rồi! Quay về Khu A mở két Phòng Họp Quốc Tế đối diện sự thật, rồi phát sóng ở Trường Quay DNTU News ngay!',
    urgent: true,
  },
  {
    id: 'msg_12',
    unlockQuestOrder: 17,
    sender: 'SỔ ĐIỂM DANH THẾ MẠNG — HỌC KỲ 13',
    timeLabel: '02:00',
    text: 'ĐÃ THẮP ĐỦ 13 NÉN DẪN HỒN HƯƠNG TẠI HỘI TRƯỜNG TẦNG 2 KHU G. TRIỆU TẬP NGƯỜI GIỮ SỔ TRẦN MINH QUÂN (TA-K17-012) LÊN ĐÀN PHÁN QUYẾT.',
    urgent: true,
  },
];

export const DNTU_NPC_DIALOGUES: Record<DntuNpcId, { greetingVi: string; linesVi: readonly string[] }> = {
  npc_thay_khai: {
    greetingVi: 'Thầy Vũ Đình Khải — Phó Ban CSVC & Chủ Tế Đề Án Học Kỳ 13',
    linesVi: [
      '“Đêm Rằm Hạ Nguyên sương nặng lắm Minh Quân... Trí nhớ của con người đôi khi tự xóa đi những thứ quá khủng khiếp để giúp kẻ đó sống tiếp đấy. Em chắc là em muốn nhớ lại chứ?”',
      '“Nghe lời thầy như 7 năm trước đi: gom toàn bộ hồ sơ K17 và cuộn băng thất lạc đem nộp cho thầy. Chỉ cần tro tàn trong lò hương tắt hẳn, cổng trường sẽ mở và chẳng ai phải vào tù cả...”',
    ],
  },
  npc_tuan_kiet: {
    greetingVi: 'Tuấn Kiệt — SV Năm 3 CLB Điện Tử SMC (Kẹt Tại Phòng Tin Học T2)',
    linesVi: [
      '“Anh Quân! Tay em run không gõ nổi phím nữa... Nhật ký máy chủ Khu G đêm 13/11/2019 ghi rõ ông Khải bơm 38V vào buồng VR, còn người quẹt thẻ khóa chết thanh sắt cửa ngoài là trợ giảng mã TA-K17-012!”',
      '“Lạ lắm anh Quân... ảnh hồ sơ của TA-K17-012 bị đục nát rồi, nhưng ngày sinh trên hệ thống lại trùng khít ngày sinh của anh! Anh cầm Mã Mở Nhà F với mảnh thẻ gãy này sang CLB SRC in 3D lại đi!”',
    ],
  },
  npc_khanh_linh: {
    greetingVi: 'Lê Khánh Linh — Em Gái Ruột Thủ Khoa Lê Ngọc Vy (K17-013)',
    linesVi: [
      '“Đêm người ta đem hũ tro lạnh ngắt của chị Ngọc Vy về quê, em mới 14 tuổi... Mười móng tay gãy đẫm máu của chị ấy vẫn còn mắc trong vạt áo dài trắng, vậy mà ông Khải bảo chị em đột quỵ khi đang ngủ!”',
      '“Phải, chính em đã dụ anh quay lại DNTU vào đêm giỗ năm thứ 7 này, Trần Minh Quân ạ. Em không cần mạng sống của anh — em cần kẻ đã sập thanh chốt sắt năm xưa tự tay gom đủ 6 Hồ Sơ Máu và đốt cuốn Sổ Thế Mạng giải thoát cho chị em!”',
    ],
  },
  npc_minh_anh: {
    greetingVi: 'Minh Anh — SV Khoa Quản Trị Khách Sạn (Sống Sót Tại Phòng 501)',
    linesVi: [
      '“Đừng mở đèn chùm anh ơi! Bảy cái bóng đeo mặt nạ sứ ngoài bàn tiệc không có mắt đâu — chúng cứ nâng ly rượu đỏ tanh mùi chu sa rồi cười khanh khách như đêm hội năm 2019!”',
      '“Lúc trốn trong tủ gỗ nhìn ra gương bàn trang điểm, em thấy bàn tay ai đó đầy vết cào viết ngược dãy số máu 13-11-19... Anh cầm cuốn Sổ Tiệc VIP này sang mở két sắt Khu A đi, làm ơn đưa em ra khỏi đây!”',
    ],
  },
  npc_bac_hung: {
    greetingVi: 'Bác Hùng — Bảo Vệ Già Cổng 1 (Nhân Chứng Đêm 13/11/2019)',
    linesVi: [
      '“Bảy năm trời bác không ngủ nổi một đêm trọn giấc cậu Quân ơi... Đêm đó bác thấy cậu ôm cuốn sổ điểm danh đỏ lao từ Hẻm Cau Vua ra, hai bàn tay cậu dính đầy sáp nến chu sa, miệng cứ gào: Cháu giết con bé rồi!”',
      '“Ông Khải đánh bác toạc đầu nhốt dưới gầm cầu thang này vì bác giữ chìa khóa lên phòng con bé Vy. Chiếc kìm cắt xích Cổng 2 đây — bỏ trốn lần thứ hai hay lên Tầng 2 KTX chuộc tội với vong linh con bé là do lương tâm cậu chọn!”',
    ],
  },
  npc_co_thao: {
    greetingVi: 'Cô Thảo — Quản Lý Ký Túc Xá Khối D',
    linesVi: [
      '“Con bé Ngọc Vy mồ côi cả cha lẫn mẹ, nhịn ăn sáng suốt bốn năm đại học để gửi từng đồng học bổng về nuôi cái Linh ăn học... Trước lúc qua Nhà F đêm Rằm năm ấy, nó còn khoe với cô là sắp nhận thưởng đề án để mua áo ấm cho em gái!”',
      '“Vậy mà ai nỡ lòng khóa thanh sắt nhốt chết con bé trong bóng tối... Giờ Tý 00h00 điểm rồi cháu ơi, nín thở thật khẽ khi Giám Thị Đỏ gõ thước qua giường số 13 nhé!”',
    ],
  },
};

export function getQuestUnlockOrder(questId: DntuQuestId): number {
  const idx = [
    'q01_gate_radio',
    'q02_parking_uv',
    'q03_khu_a_chalkboard',
    'q04_stage_card',
    'q05_library_dewey',
    'q06_library_opac',
    'q07_khu_g_ai_gate',
    'q08_khu_g_gym_mirror',
    'q09_khu_g_it_lab',
    'q10_nha_f_smc_power',
    'q11_nha_f_3d_key',
    'q12_nha_f_vr_truth',
    'q13_khoi_b_bar_suite',
    'q14_ktx_canteen_guard',
    'q15_ktx_dorm_curfew',
    'q16_khu_a_meeting_safe',
    'q17_khu_a_broadcast_storm',
    'q18_khu_g_final_hearing',
  ].indexOf(questId);
  return Math.max(0, idx);
}
