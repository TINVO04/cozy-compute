import { TOWN_SCENERY, TOWN_TEMPLE_WALLS } from './town-scenery.js';
import { RIVER_BRIDGE } from './river-bridge.js';

export const TILE = 32;
export const MAP_COLS = 48;
export const MAP_ROWS = 32;
export const MAP_WIDTH = MAP_COLS * TILE;
export const MAP_HEIGHT = MAP_ROWS * TILE;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Rect expressed in tiles, converted to pixels. */
export const t = (x: number, y: number, w: number, h: number): Rect => ({
  x: x * TILE,
  y: y * TILE,
  w: w * TILE,
  h: h * TILE,
});

export type OceanZoneId = 'coral_reef' | 'angler_dock' | 'open_sea' | 'abyssal_trench' | 'return_channel';

export type ZoneId =
  | 'martial'
  | 'plaza'
  | 'cafe'
  | 'fashion'
  | 'furniture'
  | 'apartments'
  | 'delivery'
  | 'events'
  | 'ai_kiosk'
  | 'pier'
  | 'fishing_shop'
  | 'vietprodev'
  | 'dntu'
  | 'comga'
  | 'cybernet'
  | 'bida'
  | 'vehicle_shop'
  | 'farm_gate'
  | OceanZoneId;

export interface Zone {
  id: ZoneId;
  label: string;
  /** Short line shown in the interaction prompt. */
  prompt: string;
  rect: Rect;
}

export interface Building {
  id: string;
  label: string;
  rect: Rect;
  wall: number;
  roof: number;
  accent: number;
  door: { x: number; w: number };
}

export const BUILDINGS: Building[] = [
  {
    id: 'cybernet',
    label: 'Cyber Game HNT Trảng Dài',
    rect: t(3, 23, 5, 3),
    wall: 0x1e293b,
    roof: 0x0f172a,
    accent: 0x38bdf8,
    door: { x: 4, w: 2 },
  },
  {
    id: 'cafe',
    label: 'Tiệm Cà Phê Bean There',
    rect: t(4, 3, 7, 5),
    wall: 0xf1dcc0,
    roof: 0xb4553f,
    accent: 0x6b3b2a,
    door: { x: 6, w: 2 },
  },
  {
    id: 'vietprodev',
    label: 'Công Ty Công Nghệ VietProDev',
    rect: t(11, 3, 5, 5),
    wall: 0xf5efe6,
    roof: 0x334155,
    accent: 0xb45309,
    door: { x: 12, w: 2 },
  },
  {
    id: 'fashion',
    label: 'Tiệm Thời Trang Threadbare',
    rect: t(16, 2, 5, 5),
    wall: 0xf4e3ea,
    roof: 0x7a4b8c,
    accent: 0x4a2c5a,
    door: { x: 17, w: 2 },
  },
  {
    id: 'dntu',
    label: 'Trường Đại Học Công Nghệ Đồng Nai',
    rect: t(21, 3, 11, 5),
    wall: 0xfef3c7,
    roof: 0xc2410c,
    accent: 0x991b1b,
    door: { x: 25, w: 3 },
  },
  {
    id: 'furniture',
    label: 'Nội Thất Sofa So Good',
    rect: t(32, 4, 5, 5),
    wall: 0xe7ecd9,
    roof: 0x3f7a64,
    accent: 0x274a3d,
    door: { x: 33, w: 2 },
  },
  {
    id: 'apartments',
    label: 'Khu Căn Hộ Chung Cư',
    rect: t(37, 3, 8, 7),
    wall: 0xdad7ee,
    roof: 0x3e3b6b,
    accent: 0x2a2847,
    door: { x: 40, w: 2 },
  },
  {
    id: 'delivery',
    label: 'Trạm Giao Hàng Siêu Tốc',
    rect: t(3, 16, 5, 4),
    wall: 0xf3e2b8,
    roof: 0xc98a2b,
    accent: 0x6d4a17,
    door: { x: 5, w: 2 },
  },
  {
    id: 'comga',
    label: 'Cơm Gà Xối Mỡ 68 Biên Hòa',
    rect: t(12, 12, 5, 4),
    wall: 0xfef08a,
    roof: 0xd97706,
    accent: 0xb45309,
    door: { x: 13, w: 2 },
  },
  {
    id: 'bida',
    label: 'CLB Bida H2S Trảng Dài Biên Hòa',
    rect: t(12, 18, 5, 4),
    wall: 0x1e293b,
    roof: 0x0f172a,
    accent: 0x10b981,
    door: { x: 13, w: 2 },
  },
  {
    id: 'fishing_shop',
    label: 'Tiệm Ngư Cụ Bác Ba',
    rect: t(27, 22, 5, 3),
    wall: 0xe1d9bc,
    roof: 0x477e83,
    accent: 0x3c6064,
    door: { x: 28, w: 2 },
  },
];

export const ZONES: Zone[] = [
  {
    id: 'martial',
    label: 'Đại hội Võ thuật',
    prompt: 'Vào võ đường',
    rect: { x: 1354, y: 520, w: 88, h: 86 },
  },
  {
    id: 'vehicle_shop',
    label: 'Gara Bạc Hà',
    prompt: 'Vào phòng trưng bày xe',
    rect: { x: 584, y: 788, w: 80, h: 58 },
  },
  {
    id: 'farm_gate',
    label: 'Cổng Nông Trại',
    prompt: 'Vào Trang Trại',
    rect: t(0, 10, 2, 2),
  },
  { id: 'cybernet', label: 'Cyber Game HNT Trảng Dài', prompt: 'Vào Cyber Game', rect: t(3, 26, 5, 1.5) },
  {
    id: 'cafe',
    label: 'Tiệm Cà Phê Bean There',
    prompt: 'Bắt đầu ca làm tại quán cà phê',
    rect: t(4, 8, 6, 2),
  },
  {
    id: 'vietprodev',
    label: 'Công Ty VietProDev',
    prompt: 'Bước vào văn phòng công ty',
    rect: t(11, 8, 5, 2),
  },
  {
    id: 'fashion',
    label: 'Tiệm Thời Trang Threadbare',
    prompt: 'Xem và thử trang phục',
    rect: t(16, 7, 5, 3),
  },
  {
    id: 'dntu',
    label: 'Đại Học Công Nghệ Đồng Nai',
    prompt: 'Bước vào khuôn viên trường',
    rect: t(21, 8, 11, 2),
  },
  { id: 'furniture', label: 'Nội Thất Sofa So Good', prompt: 'Xem và mua nội thất', rect: t(32, 9, 5, 1) },
  {
    id: 'apartments',
    label: 'Khu Căn Hộ Chung Cư',
    prompt: 'Bước vào căn hộ của bạn',
    rect: t(38, 10, 6, 2),
  },
  {
    id: 'delivery',
    label: 'Trạm Giao Hàng Siêu Tốc',
    prompt: 'Nhận đơn hàng cần giao',
    rect: t(3, 20, 5, 2),
  },
  {
    id: 'comga',
    label: 'Cơm Gà Xối Mỡ 68',
    prompt: 'Bước vào quán cơm gà xối mỡ',
    rect: t(12, 16, 5, 2),
  },
  {
    id: 'bida',
    label: 'CLB Bida H2S Biên Hòa',
    prompt: 'Bước vào quán bida giao lưu thi đấu',
    rect: t(12, 22, 5, 1),
  },
  { id: 'events', label: 'Bảng Sự Kiện', prompt: 'Xem sự kiện hôm nay', rect: t(30, 12, 5, 5) },
  {
    id: 'ai_kiosk',
    label: 'Trạm Sôi Nổi Khu Phố',
    prompt: 'Mở Nhiệm Vụ Ngày & Rương Năng Động',
    rect: t(19, 15, 3, 2),
  },
  { id: 'pier', label: 'Cầu Hóa An & Bến Thuyền', prompt: 'Bến Thuyền & Câu Cá', rect: t(37, 20, 5, 10) },
  {
    id: 'fishing_shop',
    label: 'Tiệm Ngư Cụ Bác Ba',
    prompt: 'Mua & Nâng Cấp Cần Câu',
    rect: t(27, 25, 5, 2),
  },
  { id: 'plaza', label: 'Quảng Trường Trung Tâm', prompt: 'Gặp gỡ bạn bè', rect: t(17, 12, 13, 8) },
];

/** Shared art anchors keep scenery, lighting and server collision aligned. */
export const TOWN_LAMPS = [
  { x: 10, y: 10 },
  { x: 21, y: 10 },
  { x: 35, y: 12 },
  { x: 10, y: 19 },
  { x: 31, y: 19 },
  { x: 10, y: 25 },
  { x: 26, y: 28 },
  { x: 35, y: 20 },
];
export const TOWN_TREES = [
  { x: 2, y: 5 },
  { x: 10, y: 2 },
  { x: 21, y: 1 },
  { x: 34, y: 1 },
  { x: 3, y: 12 },
  { x: 2, y: 26 },
  { x: 3, y: 29 },
  { x: 15, y: 2 },
  { x: 28, y: 2 },
  { x: 28, y: 30 },
  { x: 42, y: 17 },
  { x: 46, y: 18 },
  { x: 14, y: 29 },
  { x: 45.625, y: 17.25 }, // small tree inside the temple courtyard
];
export const TOWN_FENCES = [
  { x: 2, y: 14, segments: 6 },
  { x: 18, y: 29, segments: 8 },
  { x: 38, y: 14, segments: 7 },
];
export type TownPropKind =
  'fountain' | 'board' | 'kiosk' | 'bench' | 'lamp' | 'planter' | 'crate' | 'table' | 'sign';
export const TOWN_PROPS: { kind: TownPropKind; x: number; y: number }[] = [
  { kind: 'fountain', x: 24, y: 17 },
  { kind: 'board', x: 31, y: 14 },
  { kind: 'kiosk', x: 20, y: 16 },
  { kind: 'bench', x: 19, y: 13 },
  { kind: 'bench', x: 28, y: 13 },
  { kind: 'bench', x: 19, y: 19 },
  { kind: 'bench', x: 23.5, y: 13 },
  { kind: 'bench', x: 42, y: 18 },
  { kind: 'table', x: 5, y: 9 },
  { kind: 'table', x: 9, y: 9 },
  { kind: 'crate', x: 3, y: 21 },
  { kind: 'crate', x: 8, y: 19 },
  { kind: 'planter', x: 17, y: 8 },
  { kind: 'planter', x: 22, y: 10 },
  { kind: 'planter', x: 36, y: 10 },
  { kind: 'planter', x: 38, y: 10 },
  { kind: 'planter', x: 44, y: 10 },
  { kind: 'sign', x: 34.875, y: 18 },
  ...TOWN_LAMPS.map((p) => ({ kind: 'lamp' as const, ...p })),
];

/** The public restroom before the wooden house, beside the martial hall; its front stands on `y + h`. */
export const TOWN_RESTROOM_HOUSE: Rect = { x: 1162, y: 540, w: 148, h: 36 };

export const BLOCKERS: Rect[] = [
  TOWN_RESTROOM_HOUSE,
  ...BUILDINGS.map((b) => b.rect),
  ...TOWN_SCENERY.map((s) => s.rect),
  ...TOWN_TEMPLE_WALLS,
  t(23, 15, 2, 2), // fountain
  t(30, 13, 2, 1), // event board
  t(19, 15, 2, 1), // AI kiosk
  ...TOWN_TREES.map((p) => ({ x: p.x * TILE - 5, y: p.y * TILE - 10, w: 10, h: 10 })),
  ...TOWN_FENCES.map((p) => ({ x: p.x * TILE, y: p.y * TILE - 5, w: (p.segments - 1) * 16 + 4, h: 11 })),
  ...TOWN_PROPS.filter((p) => ['bench', 'table', 'crate', 'planter', 'sign'].includes(p.kind)).map((p) => ({
    x: p.x * TILE - 14,
    y: p.y * TILE - 8,
    w: 28,
    h: 8,
  })),
  // Lake collision leaves the two-tile fishing pier open.
  t(35, 20, 3, 12),
  t(40, 20, 8, 12),
  t(38, 30, 2, 2),
  t(0, 0, MAP_COLS, 1),
  t(0, MAP_ROWS - 1, MAP_COLS, 1),
  // Western town border: rows 0-9 and rows 12-31 are blocked, rows 10-11 left open for farm gate portal
  t(0, 0, 1, 10),
  t(0, 12, 1, MAP_ROWS - 12),
  t(MAP_COLS - 1, 0, 1, 10),
  t(MAP_COLS - 1, 12, 1, MAP_ROWS - 12),
];

export const PIER: Rect = t(38, 20, 2, 10);
export const WATER: Rect[] = [t(35, 20, 13, 12)];

/** A connected promenade, with short spurs to every usable entrance. */
export const PATHS: Rect[] = [
  { x: 1248, y: 592, w: 168, h: 32 },
  { x: 1378, y: 520, w: 38, h: 104 },
  t(46, 10, 2, 2),
  t(0, 10, 2, 2),
  t(1, 10, 46, 2),
  t(10, 10, 2, 18),
  t(32, 10, 3, 18),
  t(10, 26, 25, 2),
  t(3, 26, 9, 2),
  t(10, 16, 7, 2),
  t(30, 16, 5, 2),
  t(22, 10, 3, 2),
  t(22, 20, 3, 8),
  t(4, 8, 7, 2),
  t(11, 8, 5, 2),
  t(16, 7, 5, 3),
  t(21, 8, 11, 2),
  t(32, 9, 5, 1),
  t(38, 10, 6, 2),
  t(3, 20, 9, 2),
  t(11, 22, 6, 4),
  t(27, 25, 8, 2),
  t(32, 18, 8, 2),
  { x: 584, y: 788, w: 80, h: 58 },
];
export const PLAZA: Rect = t(17, 12, 13, 8);
export const SPAWN = { x: 24 * TILE, y: 19 * TILE };

export function pointInRect(x: number, y: number, r: Rect): boolean {
  return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
}

export function zoneAt(x: number, y: number): ZoneId | null {
  for (const z of ZONES) if (pointInRect(x, y, z.rect)) return z.id;
  return null;
}

export function zoneCenter(id: ZoneId): { x: number; y: number } {
  const z = ZONES.find((zone) => zone.id === id);
  if (!z) throw new Error(`Unknown zone ${id}`);
  return { x: z.rect.x + z.rect.w / 2, y: z.rect.y + z.rect.h / 2 };
}

/** Event spawns stay in open spaces and on the connected promenade. */
export const DUCK_SPOTS: { x: number; y: number }[] = [
  { x: 5, y: 11 },
  { x: 10, y: 12 },
  { x: 20, y: 11 },
  { x: 33, y: 11 },
  { x: 40, y: 12 },
  { x: 10, y: 23 },
  { x: 9, y: 27 },
  { x: 18, y: 27 },
  { x: 26, y: 22 },
  { x: 31, y: 27 },
  { x: 38.5, y: 28 },
  { x: 29, y: 17 },
  { x: 20, y: 18 },
  { x: 13, y: 17 },
].map((p) => ({ x: p.x * TILE + TILE / 2, y: p.y * TILE + TILE / 2 }));

export const DELIVERY_DESTINATIONS: ZoneId[] = [
  'cafe',
  'fashion',
  'furniture',
  'apartments',
  'events',
  'ai_kiosk',
  'pier',
  'fishing_shop',
  'vietprodev',
  'dntu',
  'comga',
  'cybernet',
  'bida',
];

/** Cơm Gà Xối Mỡ 68 Biên Hòa interior grid & constants (18×12 Biên Hòa Indochine shophouse) */
export const COMGA_COLS = 18;
export const COMGA_ROWS = 12;
export const COMGA_SPAWN = { x: 9 * TILE, y: 9.8 * TILE };
export const COMGA_TABLES: Rect[] = [
  // Row 1 dining tables (2.5-tile wide vertical aisles between columns for 20-player flow)
  t(2, 5, 3, 1),
  t(7.5, 5, 3, 1),
  t(13, 5, 3, 1),
  // Row 2 dining tables
  t(2, 8, 3, 1),
  t(7.5, 8, 3, 1),
  t(13, 8, 3, 1),
];
export const COMGA_BLOCKERS: Rect[] = [
  t(0, 0, COMGA_COLS, 3), // Back wall & continuous 3-zone open kitchen counter (fryer/showcase, rice/soup, tea/pickup)
  ...COMGA_TABLES, // 6 dining tables (strictly 1:1 aligned with visual tabletops + tucked red stools)
  t(0, 0, 1, COMGA_ROWS), // Left Indochine wall with green louvered windows
  t(COMGA_COLS - 1, 0, 1, COMGA_ROWS), // Right Indochine wall with green louvered windows
  t(0, COMGA_ROWS - 1, 7, 1), // Bottom-left street-front wall (leaves cols 7..11 = 4-tile south exit doorway)
  t(11, COMGA_ROWS - 1, 7, 1), // Bottom-right street-front wall
  // Potted lucky kumquat trees (cây tắc quả vàng) tucked cleanly into bottom corners
  { x: 34, y: 328, w: 26, h: 24 },
  { x: 516, y: 328, w: 26, h: 24 },
];

/** CLB Bida H2S Trảng Dài (Biên Hòa) interior grid & constants (20×13 Championship Billiards Lounge) */
export const BIDA_COLS = 20;
export const BIDA_ROWS = 13;
export const BIDA_SPAWN = { x: 10 * TILE, y: 10.7 * TILE };

export type BidaTableKind = 'pool' | 'carom';

export interface BidaTableDef {
  id: string;
  name: string;
  shortLabel: string;
  kind: BidaTableKind;
  feltColor: string;
  carpetColor: string;
  trimColor: string;
  rect: Rect;
  x: number;
  y: number;
  interactX: number;
  interactY: number;
}

/** 4 championship tables symmetrically arranged in a 2×2 arena flanking the grand crimson-gold center runway (cols 8.5..11.5) */
export const BIDA_TABLES: BidaTableDef[] = [
  {
    id: 'table_1',
    name: 'BÀN 01 · POOL 8-BALL',
    shortLabel: 'BÀN 01 · POOL 8-BALL',
    kind: 'pool',
    feltColor: '#047857',
    carpetColor: '#052e2b',
    trimColor: '#d4af37',
    rect: { x: 82, y: 152, w: 156, h: 64 },
    x: 160,
    y: 184,
    interactX: 160,
    interactY: 234,
  },
  {
    id: 'table_2',
    name: 'BÀN 02 · CAROM 3 BĂNG',
    shortLabel: 'BÀN 02 · CAROM 3 BĂNG',
    kind: 'carom',
    feltColor: '#1d4ed8',
    carpetColor: '#0f1f3d',
    trimColor: '#d4af37',
    rect: { x: 402, y: 152, w: 156, h: 64 },
    x: 480,
    y: 184,
    interactX: 480,
    interactY: 234,
  },
  {
    id: 'table_3',
    name: 'BÀN 03 · VIP POOL',
    shortLabel: 'BÀN 03 · VIP POOL',
    kind: 'pool',
    feltColor: '#065f46',
    carpetColor: '#2c0d16',
    trimColor: '#e11d48',
    rect: { x: 82, y: 256, w: 156, h: 64 },
    x: 160,
    y: 288,
    interactX: 160,
    interactY: 336,
  },
  {
    id: 'table_4',
    name: 'BÀN 04 · CHUNG KẾT H2S',
    shortLabel: 'BÀN 04 · CHUNG KẾT H2S',
    kind: 'carom',
    feltColor: '#1e3a8a',
    carpetColor: '#310b19',
    trimColor: '#f59e0b',
    rect: { x: 402, y: 256, w: 156, h: 64 },
    x: 480,
    y: 288,
    interactX: 480,
    interactY: 336,
  },
];

export const BIDA_BLOCKERS: Rect[] = [
  t(0, 0, BIDA_COLS, 3), // Back mahogany wall & continuous 3-zone Bar / Trophy Scoreboard / Pro Cue counter
  ...BIDA_TABLES.map((tbl) => tbl.rect), // 4 championship tables symmetrically arranged in 2×2 arena
  t(0, 0, 1, BIDA_ROWS), // Left mahogany paneled wall with brass sconces & framed billiards plaques
  t(BIDA_COLS - 1, 0, 1, BIDA_ROWS), // Right mahogany paneled wall with brass sconces & framed billiards plaques
  t(0, BIDA_ROWS - 1, 8, 1), // Bottom-left street-front glass wall (leaves cols 8..12 = 4-tile south exit doorway)
  t(12, BIDA_ROWS - 1, 8, 1), // Bottom-right street-front glass wall
  // Twin bottom-corner tufted burgundy leather spectator sofas, brass coffee tables & potted indoor palms
  { x: 34, y: 348, w: 84, h: 34 },
  { x: 522, y: 348, w: 84, h: 34 },
];

/** CyberNet HNT — Trảng Dài Biên Hòa interior grid & constants (20×13 Esports Cyber Cafe) */
export const CYBERNET_COLS = 20;
export const CYBERNET_ROWS = 13;
export const CYBERNET_SPAWN = { x: 10 * TILE, y: 10.7 * TILE };

export type CyberNetStationTier = 'vip' | 'pro' | 'stream';

export interface CyberNetStation {
  id: string;
  name: string;
  tier: CyberNetStationTier;
  rect: Rect;
  x: number;
  y: number;
  interactX: number;
  interactY: number;
}

/** 4 symmetrical PC desk banks flanking the 3-tile central neon esports runway (cols 8.5..11.5) */
export const CYBERNET_DESK_BANKS: Rect[] = [
  t(3, 5, 5.5, 1.25), // Upper-Left VIP Wing (VIP 01..02) — x: 96..272, y: 160..200
  t(11.5, 5, 5.5, 1.25), // Upper-Right VIP Wing (VIP 03..04) — x: 368..544, y: 160..200
  t(3, 8.25, 5.5, 1.25), // Lower-Left Stream+Pro Wing (STREAM 01, PRO 01..02) — x: 96..272, y: 264..304
  t(11.5, 8.25, 5.5, 1.25), // Lower-Right Pro+Stream Wing (PRO 03..04, STREAM 02) — x: 368..544, y: 264..304
];

/** 10 interactive RGB gaming PC stations packed 1:1 inside CYBERNET_DESK_BANKS */
export const CYBERNET_STATIONS: CyberNetStation[] = [
  // Upper-Left VIP Wing (spacious 88×40 VIP rigs)
  {
    id: 'vip_01',
    name: 'VIP 01',
    tier: 'vip',
    rect: { x: 96, y: 160, w: 88, h: 40 },
    x: 140,
    y: 180,
    interactX: 140,
    interactY: 214,
  },
  {
    id: 'vip_02',
    name: 'VIP 02',
    tier: 'vip',
    rect: { x: 184, y: 160, w: 88, h: 40 },
    x: 228,
    y: 180,
    interactX: 248,
    interactY: 216,
  },
  // Upper-Right VIP Wing
  {
    id: 'vip_03',
    name: 'VIP 03',
    tier: 'vip',
    rect: { x: 368, y: 160, w: 88, h: 40 },
    x: 412,
    y: 180,
    interactX: 412,
    interactY: 214,
  },
  {
    id: 'vip_04',
    name: 'VIP 04',
    tier: 'vip',
    rect: { x: 456, y: 160, w: 88, h: 40 },
    x: 500,
    y: 180,
    interactX: 500,
    interactY: 214,
  },
  // Lower-Left Streamer Booth + Pro Arena Wing
  {
    id: 'stream_01',
    name: 'STREAM 01',
    tier: 'stream',
    rect: { x: 96, y: 264, w: 62, h: 40 },
    x: 127,
    y: 284,
    interactX: 108,
    interactY: 320,
  },
  {
    id: 'pro_01',
    name: 'PRO 01',
    tier: 'pro',
    rect: { x: 158, y: 264, w: 57, h: 40 },
    x: 186.5,
    y: 284,
    interactX: 186.5,
    interactY: 318,
  },
  {
    id: 'pro_02',
    name: 'PRO 02',
    tier: 'pro',
    rect: { x: 215, y: 264, w: 57, h: 40 },
    x: 243.5,
    y: 284,
    interactX: 243.5,
    interactY: 318,
  },
  // Lower-Right Pro Arena Wing + Streamer Booth
  {
    id: 'pro_03',
    name: 'PRO 03',
    tier: 'pro',
    rect: { x: 368, y: 264, w: 57, h: 40 },
    x: 396.5,
    y: 284,
    interactX: 396.5,
    interactY: 318,
  },
  {
    id: 'pro_04',
    name: 'PRO 04',
    tier: 'pro',
    rect: { x: 425, y: 264, w: 57, h: 40 },
    x: 453.5,
    y: 284,
    interactX: 453.5,
    interactY: 318,
  },
  {
    id: 'stream_02',
    name: 'STREAM 02',
    tier: 'stream',
    rect: { x: 482, y: 264, w: 62, h: 40 },
    x: 513,
    y: 284,
    interactX: 513,
    interactY: 318,
  },
];

export const CYBERNET_BLOCKERS: Rect[] = [
  t(0, 0, CYBERNET_COLS, 3), // Back acoustic wall & continuous 3-zone Esports service/stage counter
  ...CYBERNET_DESK_BANKS, // 4 desk-bank rectangles housing all 10 PC stations with >=64px aisles around every bank
  t(0, 0, 1, CYBERNET_ROWS), // Left acoustic wall with vertical RGB light pillars & esports posters
  t(CYBERNET_COLS - 1, 0, 1, CYBERNET_ROWS), // Right acoustic wall with vertical RGB light pillars & esports posters
  t(0, CYBERNET_ROWS - 1, 8, 1), // Bottom-left street-front glass wall (leaves cols 8..12 = 4-tile south doorway)
  t(12, CYBERNET_ROWS - 1, 8, 1), // Bottom-right street-front glass wall
  // Twin bottom-corner neon lounge sofas, energy-drink tables & cyber-palm plants
  { x: 36, y: 346, w: 76, h: 36 },
  { x: 528, y: 346, w: 76, h: 36 },
];

/** DNTU University campus map grid & constants (48x32 master campus) */
export const DNTU_COLS = 48;
export const DNTU_ROWS = 32;
export const DNTU_SPAWN = { x: 43 * TILE, y: 18.5 * TILE };
export const DNTU_BLOCKERS: Rect[] = [
  // Outer perimeter fence & walls with openings at Cổng 1, Cổng 2, Cổng sau
  t(0, 0, DNTU_COLS, 1), // Top boundary fence
  t(0, DNTU_ROWS - 1, DNTU_COLS, 1), // Bottom boundary wall
  t(0, 0, 1, 7), // West wall (above back gate)
  t(0, 10, 1, DNTU_ROWS - 10), // West wall (below back gate)
  t(DNTU_COLS - 1, 0, 1, 12), // East wall (above Gate 2)
  t(DNTU_COLS - 1, 15, 1, 2), // East wall (between Gate 1 & Gate 2)
  t(DNTU_COLS - 1, 24, 1, DNTU_ROWS - 24), // East wall (below Gate 1)

  // Khu G (Trung Tâm Tích Hợp & Smart Labs & DNTU Gym)
  t(2, 1, 11, 3.2),

  // Khu F (Trung Tâm Thực Hành Kỹ Thuật Ô Tô & Cơ Khí)
  t(2, 5.5, 11, 3.5),

  // Khu C (Trung Tâm Thông Tin - Thư Viện)
  t(14, 9, 9, 6),

  // Khu B (Nguyễn Khuyến - Khoa CNTT & Kinh Tế)
  t(14, 18, 9, 9),

  // Khu A (Hành Chính - U-shaped building wings & Grand Archway Entrance)
  t(25, 10, 13, 3), // Khu A North Wing
  t(25, 23, 13, 3), // Khu A South Wing (Trường Quay)
  t(35, 10, 3, 4), // Khu A East North Wing (Trụ Sở Chính - Tháp Bắc)
  t(35, 21, 3, 3.5), // Khu A East South Wing (Trụ Sở Chính - Tháp Nam)
  t(35, 14, 3.5, 2.2), // Khu A Archway North Pier
  t(35, 19.6, 3.5, 1.4), // Khu A Archway South Pier
  // Rows 16.2..19.6 are open for the Grand Archway (Cổng Vòm Khải Hoàn Trụ Sở Chính)!

  // Cổng 1 Guardhouse & Gate Pylons
  t(43.8, 16, 3.2, 1.8), // Cổng 1 Guardhouse & North Pylon
  t(45, 22.8, 2, 1.2), // Cổng 1 South Pylon

  // Ký Túc Xá & Căng Tin (South-West)
  t(2, 28, 11, 3),

  // Trung Tâm Tuyển Sinh (North-East)
  t(40, 3, 6, 6),

  // Khu Sáng Tạo Khởi Nghiệp (North)
  t(24, 1, 10, 5),
];

/** VietDevPro office interior grid & constants */
export const COMPANY_COLS = 16;
export const COMPANY_ROWS = 11;
export const COMPANY_SPAWN = { x: 8 * TILE, y: 9.5 * TILE };
export const COMPANY_DESKS: Rect[] = [t(3, 4, 4, 2), t(9, 4, 4, 2)];
export const COMPANY_BLOCKERS: Rect[] = [
  t(0, 0, COMPANY_COLS, 2), // Back wall with whiteboard, monitors, etc.
  ...COMPANY_DESKS, // Two workstation islands; center aisle stays open.
  t(1, 1, 2, 2), // Server rack in top-left corner
  t(13, 1, 2, 2), // Coffee & water station in top-right corner
  t(0, 0, 1, COMPANY_ROWS), // Left wall
  t(COMPANY_COLS - 1, 0, 1, COMPANY_ROWS), // Right wall
  t(0, COMPANY_ROWS - 1, 6, 1), // Bottom left wall
  t(10, COMPANY_ROWS - 1, 6, 1), // Bottom right wall
];

/** Apartment interior grid. */
export const APARTMENT_COLS = 12;
export const APARTMENT_ROWS = 9;
export const APARTMENT_THEMES = [
  {
    id: 'lilac',
    label: 'Lilac Soft Life',
    floor: 0xc9b394,
    floorAlt: 0xc4ad8f,
    wall: 0xe5dce9,
    trim: 0x96879e,
  },
  {
    id: 'matcha',
    label: 'Matcha Chạm Cỏ',
    floor: 0xccb99a,
    floorAlt: 0xc6b292,
    wall: 0xe2e7d5,
    trim: 0x7e947c,
  },
  {
    id: 'cozy',
    label: 'Gỗ Sồi Ấm Cúng',
    floor: 0xcbb08b,
    floorAlt: 0xc5a782,
    wall: 0xf0dfc8,
    trim: 0x8a5a3b,
  },
  {
    id: 'mint',
    label: 'Bạc Hà Tươi Mát',
    floor: 0xb8c6af,
    floorAlt: 0xb0bea8,
    wall: 0xe6f3ee,
    trim: 0x3f7a64,
  },
  {
    id: 'night',
    label: 'Cú Đêm Huyền Bí',
    floor: 0x626278,
    floorAlt: 0x5c5c71,
    wall: 0x2e2c52,
    trim: 0xe0b44c,
  },
  {
    id: 'peach',
    label: 'Hồng Đào Dịu Ngọt',
    floor: 0xefb9a0,
    floorAlt: 0xe6ad94,
    wall: 0xfff0e6,
    trim: 0xc0604a,
  },
] as const;
export type ApartmentThemeId = (typeof APARTMENT_THEMES)[number]['id'];

// ============================================================================
// COZY FARM SYSTEM AUTHORITATIVE MAP SPECIFICATIONS & BOUNDARIES (64×44 EXPANDED)
// ============================================================================

/** Master farm grid dimensions (64x44 expanded rural estate = 2048x1408px) */
export const FARM_COLS = 64;
export const FARM_ROWS = 44;
export const FARM_WIDTH = FARM_COLS * TILE;
export const FARM_HEIGHT = FARM_ROWS * TILE;

/** Aliases for compatibility */
export const FARM_MAP_COLS = FARM_COLS;
export const FARM_MAP_ROWS = FARM_ROWS;
export const FARM_MAP_WIDTH = FARM_WIDTH;
export const FARM_MAP_HEIGHT = FARM_HEIGHT;

/** Player spawns and portal transition targets (zero portal-bounce spacing; central crossroads puts starter plots & Bác Sáu immediately in view) */
export const FARM_SPAWN = { x: 28 * TILE, y: 17.5 * TILE };
export const FARM_GATE_EXIT = { x: 1 * TILE, y: 16.5 * TILE };
export const TOWN_FARM_PORTAL_SPAWN = { x: 2 * TILE, y: 11 * TILE };
export const FARM_GATE_PORTAL: Rect = t(0, 15, 2, 3);

/** Bidirectional East Gate Portal linking Main Farmstead (64×44) <-> Flower Valley (56×40) */
export const FARM_VALLEY_PORTAL: Rect = t(62, 15, 2, 3);
export const FARM_VALLEY_PORTAL_EXIT = { x: 63 * TILE, y: 16.5 * TILE };
export const FARM_VALLEY_RETURN_SPAWN = { x: 59.5 * TILE, y: 16.5 * TILE };

export type FarmMapKind = 'farm' | 'farm_valley';

export type FarmZoneId =
  | 'farm_gate'
  | 'farm_valley_portal'
  | 'farm_homestead'
  | 'farm_orders'
  | 'farm_shipping'
  | 'farm_shop'
  | 'farm_warehouse'
  | 'farm_artisan'
  | 'farm_pond'
  | 'farm_greenhouse'
  | 'farm_plots'
  | 'farm_orchard'
  | 'farm_apiary'
  | 'barn_poultry'
  | 'barn_cattle'
  | 'barn_pig'
  | 'barn_goat';

export type FarmSubZoneId =
  | 'homestead'
  | 'field_starter'
  | 'field_meadow'
  | 'field_river'
  | 'field_terrace'
  | 'greenhouse'
  | 'orchard_grove'
  | 'valley_flower_terrace'
  | 'valley_highland_terrace';

export type FarmPlotSubZoneId = Exclude<FarmSubZoneId, 'homestead' | 'orchard_grove'>;

export interface FarmZone {
  id: FarmZoneId;
  label: string;
  prompt: string;
  rect: Rect;
}

export interface FarmPlotBedDef {
  id: FarmPlotSubZoneId;
  mapKind: FarmMapKind;
  label: string;
  startIndex: number;
  count: number;
  cols: number;
  rows: number;
  originTileX: number;
  originTileY: number;
  rect: Rect;
}

export interface FarmSlotAnchor {
  slotIndex: number;
  x: number;
  y: number;
  rect: Rect;
  blocker: Rect;
}

/** Authoritative non-overlapping POI rectangles across the 64×44 estate */
export const FARM_POIS = {
  homestead_house: t(3, 3, 8, 7),
  order_board: t(12, 11, 2, 3),
  shipping_bin: t(15, 11, 2, 3),
  shop_bac_sau: t(18, 4, 7, 7),
  silo_warehouse: t(27, 3, 7, 8),
  artisan_mill: t(36, 3, 7, 8),
  aquaculture_pond: t(46, 3, 15, 10),
  poultry_coop: t(3, 20, 10, 8),
  goat_pen: t(16, 20, 9, 8),
  pig_pen: t(3, 32, 10, 8),
  cattle_pasture: t(16, 32, 9, 8),
  greenhouse: t(30, 19, 14, 5),
  crops_field: t(31, 26, 18, 14),
  orchard_grove: t(54, 19, 8, 15),
  apiary_yard: t(54, 35, 8, 6),
};

export const FARM_SHELTER_WIDTH = {
  poultry: 136,
  pig: 112,
  cattle: 128,
  goat: 96,
} as const;

export const FARM_ZONES: FarmZone[] = [
  { id: 'farm_gate', label: 'Cổng Về Thị Trấn', prompt: 'Trở về thị trấn Biên Hòa', rect: FARM_GATE_PORTAL },
  {
    id: 'farm_valley_portal',
    label: 'Cổng Thung Lũng Hoa',
    prompt: 'Sang Thung Lũng Hoa & Cảng Chợ Nổi',
    rect: FARM_VALLEY_PORTAL,
  },
  {
    id: 'farm_homestead',
    label: 'Nhà Chính Nông Trại',
    prompt: 'Nâng cấp & Cài đặt nông trại',
    rect: FARM_POIS.homestead_house,
  },
  {
    id: 'farm_orders',
    label: 'Bảng Hợp Đồng Giao Hàng',
    prompt: 'Xem & Giao đơn hàng nông trại',
    rect: FARM_POIS.order_board,
  },
  {
    id: 'farm_shipping',
    label: 'Thùng Xuất Hàng Nhanh',
    prompt: 'Bán sỉ nông sản thưởng cấp độ',
    rect: FARM_POIS.shipping_bin,
  },
  {
    id: 'farm_shop',
    label: 'Tiệm Nông Nghiệp Bác Sáu',
    prompt: 'Ghé tiệm hạt giống & vật tư',
    rect: FARM_POIS.shop_bac_sau,
  },
  {
    id: 'farm_warehouse',
    label: 'Nhà Kho Nông Sản Silo',
    prompt: 'Mở kho Silo & Sổ tay nông trại',
    rect: FARM_POIS.silo_warehouse,
  },
  {
    id: 'farm_artisan',
    label: 'Cối Xay Gió & Xưởng Chế Biến',
    prompt: 'Chế biến đặc sản thủ công',
    rect: FARM_POIS.artisan_mill,
  },
  {
    id: 'farm_pond',
    label: 'Ao Sen Thủy Sản & Guồng Nước',
    prompt: 'Chăm sóc & Thu hoạch ao cá',
    rect: FARM_POIS.aquaculture_pond,
  },
  {
    id: 'farm_greenhouse',
    label: 'Nhà Kính Bốn Mùa',
    prompt: 'Canh tác luống đất nhà kính',
    rect: FARM_POIS.greenhouse,
  },
  {
    id: 'farm_plots',
    label: 'Khu Ruộng Canh Tác Mở Rộng',
    prompt: 'Canh tác nông sản',
    rect: FARM_POIS.crops_field,
  },
  {
    id: 'farm_orchard',
    label: 'Vườn Cây Ăn Trái Đồng Nai',
    prompt: 'Trồng & Hái trái cây lâu năm',
    rect: FARM_POIS.orchard_grove,
  },
  {
    id: 'farm_apiary',
    label: 'Trại Nuôi Ong Mật Hoa',
    prompt: 'Thu hoạch mật ong rừng & hoa sen',
    rect: FARM_POIS.apiary_yard,
  },
  { id: 'barn_poultry', label: 'Chuồng Gia Cầm', prompt: 'Chăm sóc gà vịt', rect: FARM_POIS.poultry_coop },
  { id: 'barn_cattle', label: 'Đồng Cỏ Bò Sữa', prompt: 'Chăm sóc bò sữa', rect: FARM_POIS.cattle_pasture },
  { id: 'barn_pig', label: 'Chuồng Heo Vườn', prompt: 'Chăm sóc đàn heo', rect: FARM_POIS.pig_pen },
  { id: 'barn_goat', label: 'Chuồng Dê & Cừu', prompt: 'Chăm sóc dê cừu', rect: FARM_POIS.goat_pen },
];

/** Connected road & trail hierarchy: 4-tile main avenues, 3-tile spurs, 2-tile garden trails */
export const FARM_PATHS: Rect[] = [
  // Grand East-West Boulevard (4 tiles wide, West Gate -> Central Plaza -> North Bridge -> East Valley Portal)
  t(0, 15, 64, 4),
  // Grand North-South Central Avenue (4 tiles wide, Plaza -> South Walkway)
  t(26, 11, 4, 31),
  // North Market & Workshop Promenade (aprons linking Homestead, Orders, Shop, Silo, Artisan Mill & Pier)
  t(3, 10, 42, 5),
  // West Livestock Spine (3 tiles wide)
  t(13, 18, 3, 24),
  // Livestock Crossroad (3 tiles wide between north & south pens)
  t(3, 28, 24, 4),
  // South Livestock Walkway (2 tiles wide along south gates of pig & cattle pens)
  t(3, 40, 27, 2),
  // Greenhouse & Garden Promenade (2 tiles wide between Greenhouse and Outdoor Crop Fields)
  t(29, 24, 21, 2),
  // Crop Fields Center Stepping-Stone Aisle (2 tiles wide)
  t(39, 25, 2, 16),
  // Crop Fields Horizontal Cross Aisle & South Brook Bridge Approach (2 tiles wide)
  t(30, 32, 24, 2),
  // South Crop Border Walkway (2 tiles wide)
  t(30, 40, 20, 2),
  // East Pond Pier Approach (2 tiles wide west of pond)
  t(44, 7, 4, 9),
  // East Orchard & Apiary Trail (2 tiles wide east of Lotus Brook)
  t(53, 18, 3, 23),
];

/** Water rectangles for Pond & Lotus Brook (used by terrain & precipitation rendering) */
export const FARM_WATER_RECTS: Rect[] = [
  t(47, 4, 13, 9), // Lotus Aquaculture Pond basin
  t(51, 13, 2, 29), // Lotus Brook flowing south from pond
];

/** Walkable wooden plank bridges & fishing pier spanning water */
export const FARM_BRIDGES: Rect[] = [
  t(50, 15, 4, 4), // North Boulevard Bridge over Lotus Brook (4 tiles wide)
  t(50, 31, 4, 3), // South Orchard Bridge over Lotus Brook (3 tiles wide)
  t(45, 7, 3, 3), // West Aquaculture Fishing Pier extending into Lotus Pond
];

/** Scenic estate props & woodland perimeter trees (footprint-only blockers derived below) */
export const FARM_GARDEN = {
  well: t(46, 21, 1, 1),
  bench: t(47, 23, 2, 1),
  greenhouse: FARM_POIS.greenhouse,
  windmill: t(37, 4, 2, 2),
  flowerCart: { x: 12 * TILE + 8, y: 7 * TILE + 12, w: 64, h: 24 },
  tractor: { x: 25 * TILE + 6, y: 4 * TILE + 12, w: 52, h: 28 },
  pergolaPosts: [
    { x: 45 * TILE + 8, y: 22 * TILE + 8, w: 6, h: 12 },
    { x: 49 * TILE - 14, y: 22 * TILE + 8, w: 6, h: 12 },
  ],
  trees: [
    // Northern woodland rim (row 1.6..2.2 — clear of buildings & entrances)
    [2, 2],
    [6, 1.8],
    [11.5, 2],
    [15, 2],
    [20, 2],
    [25.5, 2],
    [30, 1.8],
    [35, 2],
    [40, 1.8],
    [44.5, 2],
    [50, 1.8],
    [55, 1.8],
    [60, 2],
    [62, 3],
    // Western woodland border (clear of West Gate rows 15..18!)
    [1.6, 4],
    [1.6, 8],
    [1.6, 12],
    [1.6, 20],
    [1.6, 25],
    [1.6, 30],
    [1.6, 35],
    [1.6, 40],
    // Eastern woodland border (clear of orchard, apiary slots & East Valley Portal rows 15..18)
    [62.2, 7],
    [62.2, 12],
    [61.8, 13.8],
    [62.2, 18.7],
    [62.2, 24],
    [62.2, 30],
    [62.2, 38],
    [62.2, 42],
    // Southern woodland rim (row 42.2 — south of all walkways!)
    [4, 42.3],
    [9, 42.3],
    [14, 42.3],
    [19, 42.3],
    [24, 42.3],
    [31, 42.3],
    [36, 42.3],
    [41, 42.3],
    [46, 42.3],
    [55, 42.3],
    [59, 42.3],
    // Interior accent shade trees (clear of all roads, doorways, and plots)
    [14.5, 5],
    [44.5, 12.5],
    [49.5, 20.5],
    [49.5, 28],
    [49.5, 37.5],
  ] as const,
};

/** 6 Perennial Fruit Tree slots in the East Orchard Grove */
export const FARM_ORCHARD_SLOTS: readonly FarmSlotAnchor[] = [
  { slotIndex: 0, x: 56.5 * TILE, y: 21.5 * TILE },
  { slotIndex: 1, x: 60.0 * TILE, y: 21.5 * TILE },
  { slotIndex: 2, x: 56.5 * TILE, y: 26.5 * TILE },
  { slotIndex: 3, x: 60.0 * TILE, y: 26.5 * TILE },
  { slotIndex: 4, x: 56.5 * TILE, y: 31.5 * TILE },
  { slotIndex: 5, x: 60.0 * TILE, y: 31.5 * TILE },
].map((s) => ({
  ...s,
  rect: { x: s.x - 32, y: s.y - 48, w: 64, h: 64 },
  blocker: { x: s.x - 8, y: s.y - 6, w: 16, h: 12 },
}));

/** 4 Langstroth Beehive slots in the Southeast Wildflower Apiary */
export const FARM_BEEHIVE_SLOTS: readonly FarmSlotAnchor[] = [
  { slotIndex: 0, x: 56.0 * TILE, y: 36.5 * TILE },
  { slotIndex: 1, x: 60.0 * TILE, y: 36.5 * TILE },
  { slotIndex: 2, x: 56.0 * TILE, y: 39.5 * TILE },
  { slotIndex: 3, x: 60.0 * TILE, y: 39.5 * TILE },
].map((s) => ({
  ...s,
  rect: { x: s.x - 24, y: s.y - 24, w: 48, h: 48 },
  blocker: { x: s.x - 12, y: s.y - 8, w: 24, h: 16 },
}));

/** 5 Distinct Multi-Tier Crop Beds totaling 60 Main Farm Plots (0..59) */
export const FARM_PLOT_BEDS: readonly FarmPlotBedDef[] = [
  {
    id: 'field_starter',
    mapKind: 'farm',
    label: 'Ruộng Khởi Đầu',
    startIndex: 0,
    count: 12,
    cols: 4,
    rows: 3,
    originTileX: 31,
    originTileY: 26,
    rect: t(31, 26, 8, 6),
  },
  {
    id: 'field_meadow',
    mapKind: 'farm',
    label: 'Ruộng Đồng Cỏ',
    startIndex: 12,
    count: 12,
    cols: 4,
    rows: 3,
    originTileX: 41,
    originTileY: 26,
    rect: t(41, 26, 8, 6),
  },
  {
    id: 'field_river',
    mapKind: 'farm',
    label: 'Ruộng Phù Sa Ven Suối',
    startIndex: 24,
    count: 12,
    cols: 4,
    rows: 3,
    originTileX: 31,
    originTileY: 34,
    rect: t(31, 34, 8, 6),
  },
  {
    id: 'field_terrace',
    mapKind: 'farm',
    label: 'Ruộng Bậc Nắng Nam',
    startIndex: 36,
    count: 12,
    cols: 4,
    rows: 3,
    originTileX: 41,
    originTileY: 34,
    rect: t(41, 34, 8, 6),
  },
  {
    id: 'greenhouse',
    mapKind: 'farm',
    label: 'Luống Nhà Kính Bốn Mùa',
    startIndex: 48,
    count: 12,
    cols: 6,
    rows: 2,
    originTileX: 31,
    originTileY: 20,
    rect: t(31, 20, 12, 4),
  },
] as const;

export const FARM_PLOT_TOTAL = 60;
export const FARM_VALLEY_PLOT_START = 60;
export const FARM_VALLEY_PLOT_TOTAL = 16;
export const FARM_ALL_PLOT_TOTAL = FARM_PLOT_TOTAL + FARM_VALLEY_PLOT_TOTAL; // 76
export const FARM_PLOT_COLS = 8;
export const FARM_PLOT_ROWS = 6;
export const FARM_STARTER_PLOTS = [0, 1, 2, 3] as const;

/** 2 Specialty Terrace Crop Beds in Thung Lũng Hoa totaling 16 Valley Plots (60..75) */
export const FARM_VALLEY_PLOT_BEDS: readonly FarmPlotBedDef[] = [
  {
    id: 'valley_flower_terrace',
    mapKind: 'farm_valley',
    label: 'Đồi Hoa Thơm Biên Hòa',
    startIndex: 60,
    count: 8,
    cols: 4,
    rows: 2,
    originTileX: 5,
    originTileY: 22,
    rect: t(5, 22, 8, 4),
  },
  {
    id: 'valley_highland_terrace',
    mapKind: 'farm_valley',
    label: 'Đồi Trà & Cà Phê Cao Nguyên',
    startIndex: 68,
    count: 8,
    cols: 4,
    rows: 2,
    originTileX: 22,
    originTileY: 22,
    rect: t(22, 22, 8, 4),
  },
] as const;

export const ALL_FARM_PLOT_BEDS: readonly FarmPlotBedDef[] = [...FARM_PLOT_BEDS, ...FARM_VALLEY_PLOT_BEDS];

export function getFarmPlotBed(index: number): FarmPlotBedDef {
  if (!Number.isInteger(index) || index < 0 || index >= FARM_ALL_PLOT_TOTAL) {
    throw new Error(`Invalid plot index: ${index}`);
  }
  const bed = ALL_FARM_PLOT_BEDS.find((b) => index >= b.startIndex && index < b.startIndex + b.count);
  if (!bed) throw new Error(`No bed found for plot index: ${index}`);
  return bed;
}

export function getFarmPlotMapKind(index: number): FarmMapKind {
  return getFarmPlotBed(index).mapKind;
}

function computeBedPlotRect(bed: FarmPlotBedDef, index: number): Rect {
  const localIndex = index - bed.startIndex;
  const col = localIndex % bed.cols;
  const row = Math.floor(localIndex / bed.cols);
  return {
    x: bed.originTileX * TILE + col * 64,
    y: bed.originTileY * TILE + row * 64,
    w: 56,
    h: 48,
  };
}

/** Main Farmstead (64×44) plot rect for indices 0..59. */
export function getFarmPlotRect(index: number): Rect {
  if (!Number.isInteger(index) || index < 0 || index >= FARM_PLOT_TOTAL) {
    throw new Error(`Invalid main farm plot index: ${index} (expected 0..${FARM_PLOT_TOTAL - 1})`);
  }
  return computeBedPlotRect(getFarmPlotBed(index), index);
}

/** Flower Valley (56×40) plot rect for indices 60..75. */
export function getFarmValleyPlotRect(index: number): Rect {
  if (!Number.isInteger(index) || index < FARM_VALLEY_PLOT_START || index >= FARM_ALL_PLOT_TOTAL) {
    throw new Error(
      `Invalid valley plot index: ${index} (expected ${FARM_VALLEY_PLOT_START}..${FARM_ALL_PLOT_TOTAL - 1})`,
    );
  }
  return computeBedPlotRect(getFarmPlotBed(index), index);
}

/** Map-local plot rect for any plot index 0..75 (resolves to main or valley coordinates). */
export function getAnyFarmPlotRect(index: number): Rect {
  return computeBedPlotRect(getFarmPlotBed(index), index);
}

/** Authoritative footprint-only blockers shared 1:1 by Colyseus FarmRoom and Phaser FarmScene */
export const FARM_BLOCKERS: Rect[] = [
  // Outer perimeter walls (West Gate & East Valley Portal both open rows 15..17)
  t(0, 0, FARM_COLS, 1),
  t(0, FARM_ROWS - 1, FARM_COLS, 1),
  t(FARM_COLS - 1, 0, 1, 15),
  t(FARM_COLS - 1, 18, 1, FARM_ROWS - 18),
  t(0, 0, 1, 15),
  t(0, 18, 1, FARM_ROWS - 18),

  // Footprint-only building bases (upper roofs render as depth 2200+ overhangs so players walk behind)
  t(3.5, 6.5, 7, 3.5), // Homestead Farmhouse foundation
  t(12.25, 11.5, 1.5, 1), // Order Board posts
  t(15.25, 11.5, 1.5, 1), // Shipping Bin crate
  t(18, 7.5, 7, 3.5), // Tiệm Bác Sáu foundation
  t(27, 7.5, 7, 3.5), // Kho Silo foundation
  t(36, 7.5, 7, 3.5), // Artisan Mill & Windmill foundation

  // Lotus Pond water body (leaves west pier t(45, 7, 3, 3) open & walkable!)
  t(48, 4, 12, 9),
  t(47, 4, 1, 3),
  t(47, 10, 1, 3),

  // Lotus Brook water channel (leaves North Bridge rows 15..18 & South Bridge rows 31..33 open!)
  t(51, 13, 2, 2),
  t(51, 19, 2, 12),
  t(51, 34, 2, 9),

  // Glass Greenhouse conservatory walls (4-tile wide south entrance cols 35..38)
  t(30, 19, 14, 1), // North glass wall
  t(30, 19, 1, 5), // West glass wall
  t(43, 19, 1, 5), // East glass wall
  { x: 30 * TILE, y: 24 * TILE - 8, w: 5 * TILE, h: 8 }, // South-west glass wall
  { x: 39 * TILE, y: 24 * TILE - 8, w: 5 * TILE, h: 8 }, // South-east glass wall

  // Scenic garden props (footprint-only; parked tractor uses dynamic FarmTractorWorldSystem position)
  FARM_GARDEN.well,
  FARM_GARDEN.bench,
  FARM_GARDEN.flowerCart,
  ...FARM_GARDEN.pergolaPosts,

  // Woodland perimeter & accent tree trunks (16x12px footprint-only)
  ...FARM_GARDEN.trees.map(([x, y]) => ({ x: x * TILE - 8, y: y * TILE - 12, w: 16, h: 12 })),

  // Orchard tree trunks & beehive stands (footprint-only)
  ...FARM_ORCHARD_SLOTS.map((s) => s.blocker),
  ...FARM_BEEHIVE_SLOTS.map((s) => s.blocker),

  // Livestock pen rails (2-tile wide south gate) + lower-half shelter footprints
  ...(
    [
      [FARM_POIS.poultry_coop, FARM_SHELTER_WIDTH.poultry],
      [FARM_POIS.pig_pen, FARM_SHELTER_WIDTH.pig],
      [FARM_POIS.cattle_pasture, FARM_SHELTER_WIDTH.cattle],
      [FARM_POIS.goat_pen, FARM_SHELTER_WIDTH.goat],
    ] as const
  ).flatMap(([p, shelterWidth]) => [
    { x: p.x, y: p.y, w: p.w, h: 8 },
    { x: p.x, y: p.y, w: 8, h: p.h },
    { x: p.x + p.w - 8, y: p.y, w: 8, h: p.h },
    { x: p.x, y: p.y + p.h - 8, w: p.w / 2 - TILE, h: 8 },
    { x: p.x + p.w / 2 + TILE, y: p.y + p.h - 8, w: p.w / 2 - TILE, h: 8 },
    { x: p.x + 16, y: p.y + 32, w: shelterWidth, h: 36 },
  ]),
];

/** Helper returning the active FarmZoneId at a world point (or null). */
export function farmZoneAt(x: number, y: number): FarmZoneId | null {
  for (const z of FARM_ZONES) {
    if (pointInRect(x, y, z.rect)) return z.id;
  }
  return null;
}

/** Consolidated Farm Map authoritative metadata */
export const FARM_MAP = {
  cols: FARM_COLS,
  rows: FARM_ROWS,
  width: FARM_WIDTH,
  height: FARM_HEIGHT,
  spawn: FARM_SPAWN,
  gateExit: FARM_GATE_EXIT,
  townSpawn: TOWN_FARM_PORTAL_SPAWN,
  gatePortal: FARM_GATE_PORTAL,
  valleyPortal: FARM_VALLEY_PORTAL,
  valleyPortalExit: FARM_VALLEY_PORTAL_EXIT,
  valleyReturnSpawn: FARM_VALLEY_RETURN_SPAWN,
  zones: FARM_ZONES,
  blockers: FARM_BLOCKERS,
  pois: FARM_POIS,
  paths: FARM_PATHS,
  water: FARM_WATER_RECTS,
  bridges: FARM_BRIDGES,
  plotBeds: FARM_PLOT_BEDS,
  orchardSlots: FARM_ORCHARD_SLOTS,
  beehiveSlots: FARM_BEEHIVE_SLOTS,
  plotTotal: FARM_PLOT_TOTAL,
  plotCols: FARM_PLOT_COLS,
  plotRows: FARM_PLOT_ROWS,
  starterPlots: FARM_STARTER_PLOTS,
  getPlotRect: getFarmPlotRect,
  getPlotBed: getFarmPlotBed,
} as const;

// ============================================================================
// FARM 3.0 CONNECTED SUB-MAP: THUNG LŨNG HOA & CẢNG CHỢ NỔI (56×40 TILES)
// ============================================================================

export const FARM_VALLEY_COLS = 56;
export const FARM_VALLEY_ROWS = 40;
export const FARM_VALLEY_WIDTH = FARM_VALLEY_COLS * TILE; // 1792px
export const FARM_VALLEY_HEIGHT = FARM_VALLEY_ROWS * TILE; // 1280px

/** West Return Portal linking Flower Valley back to Main Farmstead East Gate (zero bounce) */
export const FARM_VALLEY_RETURN_PORTAL: Rect = t(0, 16, 2, 3);
export const FARM_VALLEY_RETURN_EXIT = { x: 1 * TILE, y: 17.5 * TILE };
export const FARM_VALLEY_SPAWN = { x: 4.5 * TILE, y: 17.5 * TILE };

export type FarmValleyZoneId =
  | 'valley_return_portal'
  | 'valley_tractor_depot'
  | 'valley_helper_lodge'
  | 'valley_scarecrow_hub'
  | 'valley_flower_terrace'
  | 'valley_highland_terrace'
  | 'valley_pavilion'
  | 'valley_floating_market';

export interface FarmValleyZone {
  id: FarmValleyZoneId;
  label: string;
  prompt: string;
  rect: Rect;
}

export interface FarmValleyBoatBerth {
  berthIndex: 0 | 1 | 2;
  label: string;
  dockRect: Rect;
  boatAnchor: { x: number; y: number };
  interactPoint: { x: number; y: number };
}

/** Authoritative non-overlapping POI rectangles across the 56×40 Flower Valley & Wharf */
export const FARM_VALLEY_POIS = {
  return_portal: FARM_VALLEY_RETURN_PORTAL,
  tractor_depot: t(5, 3, 8, 7),
  helper_lodge: t(16, 3, 8, 7),
  scarecrow_hub: t(27, 4, 6, 6),
  flower_terrace: t(5, 22, 8, 4),
  highland_terrace: t(22, 22, 8, 4),
  pavilion: t(13, 30, 9, 6),
  floating_market: t(35, 9, 5, 22),
} as const;

export const FARM_VALLEY_ZONES: FarmValleyZone[] = [
  {
    id: 'valley_return_portal',
    label: 'Cổng Về Nông Trại Chính',
    prompt: 'Quay lại Nông Trại Chính',
    rect: FARM_VALLEY_POIS.return_portal,
  },
  {
    id: 'valley_tractor_depot',
    label: 'Nhà Xe Máy Cày & Nhiên Liệu',
    prompt: 'Mở Trạm Máy Cày & Nạp Nhiên Liệu [T]',
    rect: FARM_VALLEY_POIS.tractor_depot,
  },
  {
    id: 'valley_helper_lodge',
    label: 'Nhà Nghỉ Nhân Công Nông Trại',
    prompt: 'Thuê & Quản lý Trợ Lý Nông Trại',
    rect: FARM_VALLEY_POIS.helper_lodge,
  },
  {
    id: 'valley_scarecrow_hub',
    label: 'Trạm Bù Nhìn Trợ Lý AI',
    prompt: 'Điều khiển Bù Nhìn Trợ Lý AI',
    rect: FARM_VALLEY_POIS.scarecrow_hub,
  },
  {
    id: 'valley_flower_terrace',
    label: 'Đồi Hoa Thơm Biên Hòa',
    prompt: 'Canh tác hoa đặc sản Thung Lũng',
    rect: FARM_VALLEY_POIS.flower_terrace,
  },
  {
    id: 'valley_highland_terrace',
    label: 'Đồi Trà & Cà Phê Cao Nguyên',
    prompt: 'Canh tác Trà Oolong & Cà Phê Đồng Nai',
    rect: FARM_VALLEY_POIS.highland_terrace,
  },
  {
    id: 'valley_pavilion',
    label: 'Đình Vọng Hoa',
    prompt: 'Thư giãn ngắm cảnh Thung Lũng Hoa',
    rect: FARM_VALLEY_POIS.pavilion,
  },
  {
    id: 'valley_floating_market',
    label: 'Cảng Chợ Nổi Giao Thương',
    prompt: 'Giao thương cùng Ghe Chợ Nổi',
    rect: FARM_VALLEY_POIS.floating_market,
  },
];

/** 3 Merchant Boat Berths moored along the Đồng Nai River Timber Quay */
export const FARM_VALLEY_BOAT_BERTHS: readonly FarmValleyBoatBerth[] = [
  {
    berthIndex: 0,
    label: 'Bến Ghe Bắc (Số 1)',
    dockRect: t(37, 10, 3, 4),
    boatAnchor: { x: 43.5 * TILE, y: 11.5 * TILE },
    interactPoint: { x: 38.5 * TILE, y: 12.0 * TILE },
  },
  {
    berthIndex: 1,
    label: 'Bến Ghe Trung Tâm (Số 2)',
    dockRect: t(37, 18, 3, 4),
    boatAnchor: { x: 43.5 * TILE, y: 19.5 * TILE },
    interactPoint: { x: 38.5 * TILE, y: 20.0 * TILE },
  },
  {
    berthIndex: 2,
    label: 'Bến Ghe Nam (Số 3)',
    dockRect: t(37, 26, 3, 4),
    boatAnchor: { x: 43.5 * TILE, y: 27.5 * TILE },
    interactPoint: { x: 38.5 * TILE, y: 28.0 * TILE },
  },
] as const;

/** Front concrete parking apron outside NHÀ XE MÁY CÀY */
export const FARM_VALLEY_TRACTOR_PAD = { x: 9.0 * TILE, y: 11.2 * TILE };

/** Connected road & tractor-friendly promenade hierarchy across 56×40 Flower Valley */
export const FARM_VALLEY_PATHS: Rect[] = [
  // Grand East-West Valley Avenue (West Return Portal -> Cảng Chợ Nổi Arch)
  t(0, 16, 36, 3),
  // North Operations Courtyard (Tractor Depot, Helper Lodge & Scarecrow Hub apron)
  t(4, 11, 32, 5),
  // Central North-South Floral Promenade (between Flower & Highland Terraces down to Pavilion)
  t(16, 10, 3, 21),
  // North Terrace Tractor Turnaround Apron
  t(4, 19, 31, 3),
  // South Terrace Tractor Turnaround Apron
  t(4, 26, 31, 3),
  // Cảng Chợ Nổi Timber Quay Boardwalk (cols 35..39, rows 5..35)
  t(35, 5, 5, 31),
];

/** Đồng Nai River Channel bounding the eastern flank of Cảng Chợ Nổi */
export const FARM_VALLEY_WATER_RECTS: Rect[] = [t(40, 0, 16, FARM_VALLEY_ROWS)];

/** Scenic Flower Valley props & blossom tree coordinates (footprint-only blockers derived below) */
export const FARM_VALLEY_SCENERY = {
  pavilionPosts: [
    { x: 13.3 * TILE, y: 30.6 * TILE, w: 12, h: 12 },
    { x: 21.3 * TILE, y: 30.6 * TILE, w: 12, h: 12 },
    { x: 13.3 * TILE, y: 35.0 * TILE, w: 12, h: 12 },
    { x: 21.3 * TILE, y: 35.0 * TILE, w: 12, h: 12 },
  ] as readonly Rect[],
  trees: [
    // Northern blossom woodland rim
    [2.5, 1.8],
    [14.5, 2.0],
    [25.5, 2.0],
    [34.5, 2.0],
    [38.2, 2.2],
    // Western woodland border (clear of Return Portal rows 16..18!)
    [1.8, 5.0],
    [1.8, 10.0],
    [1.8, 13.5],
    [1.8, 21.5],
    [1.8, 27.5],
    [1.8, 33.5],
    // Southern valley rim
    [4.0, 37.8],
    [9.5, 37.8],
    [24.5, 37.8],
    [30.5, 37.8],
    [36.5, 37.8],
    // Interior accent blossoms (clear of all roads, terraces, and tractor aprons)
    [3.2, 23.8],
    [31.8, 23.8],
    [10.5, 33.0],
    [25.5, 33.0],
  ] as const,
};

/** Authoritative footprint-only blockers shared 1:1 by Colyseus FarmValleyRoom and Phaser FarmValleyScene */
export const FARM_VALLEY_BLOCKERS: Rect[] = [
  // Outer perimeter walls (West Return Portal opens rows 16..18)
  t(0, 0, FARM_VALLEY_COLS, 1),
  t(0, FARM_VALLEY_ROWS - 1, FARM_VALLEY_COLS, 1),
  t(0, 0, 1, 16),
  t(0, 19, 1, FARM_VALLEY_ROWS - 19),

  // Đồng Nai River Channel (east shoreline at col 40 — leaves timber wharf cols 35..39 walkable)
  t(40, 0, 16, FARM_VALLEY_ROWS),

  // Footprint-only building foundations (upper roofs render as depth 2200+ overhangs)
  t(5.5, 6.0, 7, 3.5), // NHÀ XE MÁY CÀY foundation
  t(16.5, 6.0, 7, 3.5), // NHÀ NHÂN CÔNG foundation
  t(28.5, 6.5, 3, 2.5), // TRẠM BÙ NHÌN AI pedestal foundation

  // Walk-under Đình Vọng Hoa corner pillars
  ...FARM_VALLEY_SCENERY.pavilionPosts,

  // Blossom woodland tree trunks (16x12px footprint-only)
  ...FARM_VALLEY_SCENERY.trees.map(([x, y]) => ({ x: x * TILE - 8, y: y * TILE - 12, w: 16, h: 12 })),
];

/** Helper returning the active FarmValleyZoneId at a world point (or null). */
export function farmValleyZoneAt(x: number, y: number): FarmValleyZoneId | null {
  for (const z of FARM_VALLEY_ZONES) {
    if (pointInRect(x, y, z.rect)) return z.id;
  }
  return null;
}

/** Consolidated Flower Valley & Floating Market sub-map authoritative metadata */
export const FARM_VALLEY_MAP = {
  cols: FARM_VALLEY_COLS,
  rows: FARM_VALLEY_ROWS,
  width: FARM_VALLEY_WIDTH,
  height: FARM_VALLEY_HEIGHT,
  spawn: FARM_VALLEY_SPAWN,
  returnExit: FARM_VALLEY_RETURN_EXIT,
  returnPortal: FARM_VALLEY_RETURN_PORTAL,
  tractorPad: FARM_VALLEY_TRACTOR_PAD,
  zones: FARM_VALLEY_ZONES,
  blockers: FARM_VALLEY_BLOCKERS,
  pois: FARM_VALLEY_POIS,
  paths: FARM_VALLEY_PATHS,
  water: FARM_VALLEY_WATER_RECTS,
  boatBerths: FARM_VALLEY_BOAT_BERTHS,
  plotBeds: FARM_VALLEY_PLOT_BEDS,
  plotStart: FARM_VALLEY_PLOT_START,
  plotTotal: FARM_VALLEY_PLOT_TOTAL,
  getPlotRect: getFarmValleyPlotRect,
  getPlotBed: getFarmPlotBed,
} as const;

// ============================================================================
// OCEAN REALM METADATA & EXPEDITION REGIONS
// ============================================================================

export const OCEAN_COLS = 48;
export const OCEAN_ROWS = 32;
export const OCEAN_WIDTH = OCEAN_COLS * TILE; // 1536 px
export const OCEAN_HEIGHT = OCEAN_ROWS * TILE; // 1024 px

export const OCEAN_SPAWN = { x: 240, y: 700 }; // In open river south of Cầu Hóa An
export const OCEAN_RETURN_SPAWN = { x: 39 * TILE, y: 27 * TILE }; // Return to town pier

export interface OceanZone {
  id: OceanZoneId;
  label: string;
  prompt: string;
  rect: Rect;
}

export const OCEAN_ZONES: OceanZone[] = [
  {
    id: 'coral_reef',
    label: 'Vùng Nước Thượng Nguồn',
    prompt: 'Thả cần câu vùng nước thượng lưu',
    rect: t(2, 2, 44, 11),
  },
  {
    id: 'angler_dock',
    label: 'Cầu Hóa An (Biên Hòa - Bình Dương)',
    prompt: 'Câu cá chân Cầu Hóa An',
    rect: t(0, 13, 48, 6),
  },
  {
    id: 'open_sea',
    label: 'Dòng Sông Đồng Nai Mênh Mông',
    prompt: 'Thả cần câu dòng Sông Đồng Nai',
    rect: t(2, 19, 44, 11),
  },
  {
    id: 'abyssal_trench',
    label: 'Vùng Nước Sâu Hạ Lưu',
    prompt: 'Săn cá quý vùng nước sâu',
    rect: t(24, 20, 22, 10),
  },
  {
    id: 'return_channel',
    label: 'Phao Luồng Về Bến Biên Hòa',
    prompt: 'Quay về Cầu Tàu Biên Hòa',
    rect: t(2, 20, 6, 6),
  },
];

export const OCEAN_BLOCKERS: Rect[] = [
  // Outer river boundaries
  t(0, 0, OCEAN_COLS, 1), // North edge
  t(0, OCEAN_ROWS - 1, OCEAN_COLS, 1), // South edge
  t(0, 0, 1, OCEAN_ROWS), // West edge
  t(OCEAN_COLS - 1, 0, 1, OCEAN_ROWS), // East edge

  // Cầu Hóa An bridge concrete pillars (massive piers in river bed with open navigable channels)
  ...RIVER_BRIDGE.pierXs.map((x) => ({
    x,
    y: RIVER_BRIDGE.top - 6,
    w: 32,
    h: RIVER_BRIDGE.bottom - RIVER_BRIDGE.top + 18,
  })),
];

/**
 * Authoritatively determines where a player returning from an interior, farm, or ocean
 * should spawn in Town, right outside the doorway or portal they entered from.
 */
export function getTownReturnSpawn(from?: string): { x: number; y: number } {
  if (!from) return SPAWN;
  const key = from.toLowerCase().trim();
  switch (key) {
    case 'showroom':
      return { x: 624, y: 824 };
    case 'martial':
      return { x: 1398, y: 618 };
    case 'cave':
    case 'guardian':
      return { x: 45.5 * TILE, y: 11 * TILE };
    case 'farm':
    case 'farm_gate':
    case 'farm_valley':
      return TOWN_FARM_PORTAL_SPAWN;
    case 'ocean':
    case 'pier':
      return { x: 39 * TILE, y: 27 * TILE };
    case 'apartments':
    case 'apartment':
      return { x: 41 * TILE, y: 10.5 * TILE };
    case 'cybernet':
      return { x: 5 * TILE, y: 26.5 * TILE };
    case 'cafe':
      return { x: 7 * TILE, y: 8.5 * TILE };
    case 'horror':
    case 'vietprodev':
    case 'company':
      return { x: 13 * TILE, y: 8.5 * TILE };
    case 'fashion':
      return { x: 18 * TILE, y: 7.5 * TILE };
    case 'university':
    case 'dntu':
      return { x: 26.5 * TILE, y: 8.5 * TILE };
    case 'furniture':
      return { x: 34 * TILE, y: 9.5 * TILE };
    case 'delivery':
      return { x: 6 * TILE, y: 20.5 * TILE };
    case 'comga':
      return { x: 14 * TILE, y: 16.5 * TILE };
    case 'bida':
      return { x: 14 * TILE, y: 22.5 * TILE };
    case 'fishing_shop':
      return { x: 29 * TILE, y: 25.5 * TILE };
    default:
      return SPAWN;
  }
}

export const OCEAN_MAP = {
  cols: OCEAN_COLS,
  rows: OCEAN_ROWS,
  width: OCEAN_WIDTH,
  height: OCEAN_HEIGHT,
  spawn: OCEAN_SPAWN,
  returnSpawn: OCEAN_RETURN_SPAWN,
  zones: OCEAN_ZONES,
  blockers: OCEAN_BLOCKERS,
} as const;

export function oceanZoneAt(x: number, y: number): OceanZoneId | null {
  // Specific grounds (deep water and the return channel) override the broad river reach.
  for (let i = OCEAN_ZONES.length - 1; i >= 0; i--) {
    const z = OCEAN_ZONES[i]!;
    if (x >= z.rect.x && x < z.rect.x + z.rect.w && y >= z.rect.y && y < z.rect.y + z.rect.h) return z.id;
  }
  return null;
}
