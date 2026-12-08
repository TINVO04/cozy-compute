import { COMGA_COLS, COMGA_ROWS, COMGA_TABLES, TILE } from '@cozy/game-data';
import { shade } from './pixel';

export const COMGA_W = COMGA_COLS * TILE; // 576
export const COMGA_H = COMGA_ROWS * TILE; // 384

export type ComGaPose = 'cooking' | 'ladling' | 'delivering' | 'eating' | 'sipping';

export interface ComGaPerson {
  id: string;
  name: string;
  role: string;
  x: number;
  y: number;
  dialogue: string;
  avatarStyle: {
    hairColor: string;
    shirtColor: string;
    apronColor?: string;
    pose: ComGaPose;
  };
}

export const COMGA_PEOPLE: ComGaPerson[] = [
  {
    id: 'anh_sau_chu_quan',
    name: 'Anh Sáu',
    role: 'Chủ Quán · Bếp Trưởng',
    x: 3.65 * TILE,
    y: 3.55 * TILE,
    dialogue:
      'Cơm gà xối mỡ 68 Biên Hòa xin chào! Đùi gà góc tư da giòn rụm, thịt mềm mọng nước, xối mỡ nóng hổi 180°C ăn kèm cơm đỏ nghệ thơm phức nha em ơi!',
    avatarStyle: {
      hairColor: '#1f1612',
      shirtColor: '#f8fafc',
      apronColor: '#dc2626',
      pose: 'cooking',
    },
  },
  {
    id: 'chi_lan_bep_pho',
    name: 'Chị Lan',
    role: 'Bếp Phó · Quầy Cơm',
    x: 9.0 * TILE,
    y: 3.55 * TILE,
    dialogue:
      'Cơm đỏ nghệ vừa đảo tơi hạt, canh cải ngọt gừng tươi còn bốc khói nghi ngút! Em ghé quầy lấy thêm nước mắm tỏi ớt pha chuẩn vị Biên Hòa nhé!',
    avatarStyle: {
      hairColor: '#291c15',
      shirtColor: '#fef08a',
      apronColor: '#0f766e',
      pose: 'ladling',
    },
  },
  {
    id: 'chu_ba_shipper',
    name: 'Chú Ba Shipper',
    role: 'Giao Hàng Biên Hòa',
    x: 14.0 * TILE,
    y: 3.55 * TILE,
    dialogue:
      'Quán 68 trưa nào cũng nổ đơn ầm ầm! Chú đang chờ lấy 5 phần đùi góc tư da giòn giao gấp qua tiệm net Cyber HNT với ký túc xá DNTU nè!',
    avatarStyle: {
      hairColor: '#292524',
      shirtColor: '#16a34a',
      pose: 'delivering',
    },
  },
  {
    id: 'be_vy_sinh_vien',
    name: 'Bé Vy',
    role: 'Sinh viên DNTU',
    x: 3.5 * TILE,
    y: 6.55 * TILE,
    dialogue:
      'Tụi em tan học bên DNTU là kéo nhau qua quán 68 liền! Da gà giòn tan rộp rộp chấm xì dầu hành phi với đồ chua giòn ngọt ngon đỉnh chóp!',
    avatarStyle: {
      hairColor: '#6b3416',
      shirtColor: '#f59e0b',
      pose: 'eating',
    },
  },
  {
    id: 'ong_tu_khach_quen',
    name: 'Ông Tư',
    role: 'Khách Quen Biên Hòa',
    x: 14.5 * TILE,
    y: 9.55 * TILE,
    dialogue:
      'Tôi ăn cơm gà nhà Anh Sáu từ hồi quán còn góc phố cũ. Chiều nắng Biên Hòa làm dĩa đùi góc tư, nhấp ly trà đá mát rượi là nhất đời!',
    avatarStyle: {
      hairColor: '#9ca3af',
      shirtColor: '#ece5d8',
      pose: 'sipping',
    },
  },
];

const INK = '#2c1b12';

function r(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function oval(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, rx: number, ry: number) {
  for (let dy = -Math.floor(ry); dy <= ry; dy++) {
    const dx = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (dy / ry) ** 2)));
    r(ctx, color, x - dx, y + dy, dx * 2 + 1, 1);
  }
}

/** Paints the vintage Saigon / Biên Hòa `gạch bông` encaustic tile floor */
function paintGachBongFloor(ctx: CanvasRenderingContext2D) {
  // Base warm cream-ivory fill covering interior floor + south doorway
  r(ctx, '#fbf3df', TILE, 96, COMGA_W - TILE * 2, COMGA_H - 96 - TILE);
  r(ctx, '#fbf3df', 7 * TILE, COMGA_H - TILE, 4 * TILE, TILE);

  for (let row = 3; row < COMGA_ROWS; row++) {
    for (let col = 1; col < COMGA_COLS - 1; col++) {
      // Only paint row 11 tiles inside the open 4-tile south doorway (cols 7..10)
      if (row === COMGA_ROWS - 1 && (col < 7 || col >= 11)) continue;
      const x = col * TILE;
      const y = row * TILE;
      const alt = (row + col) % 2 === 0;
      r(ctx, alt ? '#fcf5e3' : '#f7ebd1', x, y, TILE, TILE);
      // Soft bevel & mortar grout
      r(ctx, '#fffbf0', x, y, TILE - 1, 1);
      r(ctx, '#e8d4ab', x, y + TILE - 1, TILE, 1);
      r(ctx, '#e8d4ab', x + TILE - 1, y, 1, TILE);
      // Delicate Indochine inner border frame
      r(ctx, '#efe0be', x + 3, y + 3, TILE - 7, 1);
      r(ctx, '#efe0be', x + 3, y + TILE - 5, TILE - 7, 1);
      r(ctx, '#efe0be', x + 3, y + 3, 1, TILE - 7);
      r(ctx, '#efe0be', x + TILE - 5, y + 3, 1, TILE - 7);
      // Subtle warm center diamond motif
      r(ctx, '#e6c992', x + 14, y + 13, 3, 5);
      r(ctx, '#e6c992', x + 13, y + 14, 5, 3);
      r(ctx, '#d49a62', x + 15, y + 15, 1, 1);
    }
  }

  // Terracotta-ochre rosette diamonds at tile intersections (classic Biên Hòa shophouse pattern)
  for (let row = 4; row < COMGA_ROWS - 1; row++) {
    for (let col = 2; col < COMGA_COLS - 1; col++) {
      const ix = col * TILE;
      const iy = row * TILE;
      r(ctx, '#dec089', ix - 3, iy - 1, 6, 2);
      r(ctx, '#dec089', ix - 1, iy - 3, 2, 6);
      r(ctx, '#c77a4d', ix - 2, iy - 2, 4, 4);
      r(ctx, '#f9e9c4', ix - 1, iy - 1, 2, 2);
    }
  }

  // Authentic Indochine `viền gạch bông` decorative terracotta-ochre floor perimeter inlay framing the dining hall
  r(ctx, 'rgba(180, 92, 52, 0.2)', 38, 102, 500, 2);
  r(ctx, 'rgba(180, 92, 52, 0.2)', 38, 344, 194, 2);
  r(ctx, 'rgba(180, 92, 52, 0.2)', 344, 344, 194, 2);
  r(ctx, 'rgba(180, 92, 52, 0.2)', 38, 102, 2, 244);
  r(ctx, 'rgba(180, 92, 52, 0.2)', 536, 102, 2, 244);
  r(ctx, 'rgba(217, 152, 68, 0.25)', 41, 105, 494, 1);
  r(ctx, 'rgba(217, 152, 68, 0.25)', 41, 341, 191, 1);
  r(ctx, 'rgba(217, 152, 68, 0.25)', 344, 341, 191, 1);
  r(ctx, 'rgba(217, 152, 68, 0.25)', 41, 105, 1, 237);
  r(ctx, 'rgba(217, 152, 68, 0.25)', 533, 105, 1, 237);

  // Decorative Indochine terracotta-and-gold entrance foyer tile runner leading from the south door
  r(ctx, 'rgba(153, 27, 27, 0.14)', 238, 298, 100, 50);
  r(ctx, 'rgba(180, 83, 42, 0.38)', 238, 298, 100, 2);
  r(ctx, 'rgba(180, 83, 42, 0.38)', 238, 346, 100, 2);
  r(ctx, 'rgba(180, 83, 42, 0.38)', 238, 298, 2, 50);
  r(ctx, 'rgba(180, 83, 42, 0.38)', 336, 298, 2, 50);
  r(ctx, 'rgba(217, 152, 68, 0.45)', 242, 302, 92, 1);
  r(ctx, 'rgba(217, 152, 68, 0.45)', 242, 343, 92, 1);
  r(ctx, 'rgba(217, 152, 68, 0.45)', 242, 302, 1, 42);
  r(ctx, 'rgba(217, 152, 68, 0.45)', 333, 302, 1, 42);
  // Subtle Indochine corner lotus accents inside the foyer runner
  for (const [cx, cy] of [
    [245, 305],
    [327, 305],
    [245, 337],
    [327, 337],
  ] as const) {
    r(ctx, 'rgba(180, 83, 42, 0.42)', cx, cy, 4, 4);
    r(ctx, 'rgba(251, 191, 36, 0.55)', cx + 1, cy + 1, 2, 2);
  }
}

/** Paints warm Indochine diagonal afternoon sunlight bands from the left shutter windows */
function paintSunlightShafts(ctx: CanvasRenderingContext2D) {
  const bands = [
    { x: 32, y: 118, w: 68, h: 52 },
    { x: 32, y: 230, w: 68, h: 52 },
  ];
  for (const b of bands) {
    for (let dy = 0; dy < b.h; dy++) {
      const shift = Math.floor(dy * 0.55);
      r(ctx, 'rgba(255, 245, 198, 0.16)', b.x + shift, b.y + dy, b.w, 1);
      if (dy % 12 < 5) {
        r(ctx, 'rgba(255, 250, 224, 0.09)', b.x + shift + 6, b.y + dy, b.w - 14, 1);
      }
    }
  }
}

/** Paints soft warm ceiling-lantern light pools over the dining hall */
function paintWarmFloorPools(ctx: CanvasRenderingContext2D) {
  const pools = [
    [4.7 * TILE, 5.2 * TILE],
    [13.3 * TILE, 5.2 * TILE],
    [4.7 * TILE, 8.2 * TILE],
    [13.3 * TILE, 8.2 * TILE],
  ] as const;
  for (const [px, py] of pools) {
    const grad = ctx.createRadialGradient(px, py, 6, px, py, 74);
    grad.addColorStop(0, 'rgba(255, 232, 160, 0.16)');
    grad.addColorStop(0.55, 'rgba(255, 214, 120, 0.07)');
    grad.addColorStop(1, 'rgba(255, 200, 100, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px, py, 74, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Paints a vintage Indochine hanging crimson silk lantern */
function paintHangingLantern(ctx: CanvasRenderingContext2D, cx: number, topY: number) {
  // Subtle warm lantern glow on wall behind it
  oval(ctx, 'rgba(254, 215, 102, 0.24)', cx, topY + 13, 10, 10);
  // Black silk cord
  r(ctx, '#291c15', cx, topY, 1, 5);
  // Top gold cap
  r(ctx, '#f59e0b', cx - 3, topY + 5, 7, 2);
  // Ribbed red silk globe
  r(ctx, '#991b1b', cx - 5, topY + 7, 11, 10);
  r(ctx, '#dc2626', cx - 6, topY + 8, 13, 8);
  r(ctx, '#ef4444', cx - 4, topY + 8, 9, 8);
  r(ctx, '#f97316', cx - 2, topY + 9, 5, 6);
  r(ctx, '#fef08a', cx - 1, topY + 10, 3, 4);
  // Vertical rib accent lines
  r(ctx, '#7f1d1d', cx - 3, topY + 7, 1, 10);
  r(ctx, '#7f1d1d', cx + 3, topY + 7, 1, 10);
  // Bottom gold cap & tassel
  r(ctx, '#f59e0b', cx - 3, topY + 17, 7, 2);
  r(ctx, '#dc2626', cx - 1, topY + 19, 3, 4);
  r(ctx, '#fbbf24', cx, topY + 23, 1, 2);
}

/** Paints the Indochine back wall, crimson-gold signboard, wooden menu board, and vintage calendar + Biên Hòa pottery shelf */
function paintBackWall(ctx: CanvasRenderingContext2D) {
  // Full back wall frame
  r(ctx, '#3b2214', 0, 0, COMGA_W, 60);
  // Teak top crown beam
  r(ctx, '#5c341d', 4, 0, COMGA_W - 8, 5);
  r(ctx, '#c9933c', 8, 4, COMGA_W - 16, 1);

  // Warm Indochine colonial golden-cream plaster wall (y: 5..44)
  r(ctx, '#f5e2a8', 8, 5, COMGA_W - 16, 39);
  r(ctx, '#fbf0cc', 8, 5, COMGA_W - 16, 2);
  // Subtle vertical Indochine wainscot pilasters
  for (let x = 28; x < COMGA_W - 20; x += 64) {
    r(ctx, 'rgba(180, 128, 56, 0.14)', x, 6, 3, 36);
  }

  // Horizontal teak dado molding rail (y: 42..45)
  r(ctx, '#6e3c20', 8, 42, COMGA_W - 16, 3);
  r(ctx, '#c78c40', 8, 42, COMGA_W - 16, 1);

  // Glossy white/jade ceramic kitchen tile backsplash (y: 45..60)
  r(ctx, '#f4efe1', 28, 45, COMGA_W - 56, 15);
  for (let ty = 45; ty < 60; ty += 7) {
    r(ctx, '#d7cdb6', 28, ty, COMGA_W - 56, 1);
    for (let tx = 28; tx < COMGA_W - 28; tx += 10) {
      r(ctx, '#d7cdb6', tx, ty, 1, 7);
      if (((tx / 10 + ty / 7) | 0) % 4 === 0) {
        r(ctx, '#e8efe6', tx + 1, ty + 1, 9, 6);
      }
    }
  }
  // Micro-storytelling kitchen backsplash props: stainless utensil rail over center station & spice rail over right station
  r(ctx, '#64748b', 214, 48, 42, 2); // steel utensil rail
  for (const [ux, uh, head] of [
    [220, 7, '#94a3b8'], // tongs
    [231, 8, '#cbd5e1'], // skimmer
    [243, 7, '#d97706'], // brass turner
  ] as const) {
    r(ctx, '#475569', ux, 49, 2, uh);
    r(ctx, head, ux - 1, 49 + uh - 2, 4, 3);
  }
  // Mini spice jars rail above condiment station
  r(ctx, '#78350f', 392, 54, 42, 2);
  r(ctx, '#ef4444', 396, 48, 5, 6); // chili powder jar
  r(ctx, '#fbbf24', 404, 48, 5, 6); // turmeric spice jar
  r(ctx, '#22c55e', 412, 49, 5, 5); // dried herbs jar
  r(ctx, '#f8fafc', 420, 48, 6, 6); // pepper shaker
  r(ctx, '#dc2626', 421, 47, 4, 2);

  // 1. CENTER CRIMSON-GOLD LACQUER SIGNBOARD (x: 138..438, y: 6..38)
  r(ctx, 'rgba(42, 20, 8, 0.28)', 140, 38, 300, 3); // drop shadow
  r(ctx, '#5c1812', 138, 6, 300, 32); // dark crimson teak frame
  r(ctx, '#f59e0b', 140, 8, 296, 28); // outer gold trim
  r(ctx, '#991b1b', 142, 10, 292, 24); // crimson lacquer
  r(ctx, '#7f1d1d', 142, 22, 292, 12); // rich lower lacquer shade
  r(ctx, '#fde047', 143, 11, 290, 1); // inner top gold line
  r(ctx, '#fde047', 143, 32, 290, 1); // inner bottom gold line
  r(ctx, '#fde047', 143, 11, 1, 22); // inner left gold line
  r(ctx, '#fde047', 432, 11, 1, 22); // inner right gold line
  // Vintage Indochine gold corner rosettes inside plaque
  for (const [cx, cy] of [
    [146, 13],
    [426, 13],
    [146, 28],
    [426, 28],
  ] as const) {
    r(ctx, '#fbbf24', cx, cy, 4, 3);
    r(ctx, '#7f1d1d', cx + 1, cy + 1, 2, 1);
  }
  // Note: Crisp high-DPI Vietnamese signboard text is overlaid in ComGaScene at resolution 3

  // Flanking silk Indochine red lanterns
  paintHangingLantern(ctx, 130, 4);
  paintHangingLantern(ctx, 446, 4);

  // 2. LEFT BACK WALL — WOODEN MENU BOARD ("THỰC ĐƠN 68", x: 34..122, y: 8..42)
  r(ctx, 'rgba(42, 20, 8, 0.22)', 36, 42, 88, 2);
  r(ctx, '#5a321b', 34, 8, 88, 34); // teak frame
  r(ctx, '#8c522d', 35, 9, 86, 32); // beveled inner wood rim
  r(ctx, '#281b15', 37, 11, 82, 28); // dark menu chalkboard
  r(ctx, '#991b1b', 37, 11, 82, 8); // crimson header bar (ComGaScene overlays crisp "THỰC ĐƠN 68")
  r(ctx, '#fbbf24', 37, 19, 82, 1); // gold divider
  // 4 painted pixel menu rows (dish dot + name line + golden price pill)
  const menuRows = [
    { y: 22, dot: '#f59e0b', w: 42, price: '#fbbf24' },
    { y: 26, dot: '#ef4444', w: 38, price: '#fbbf24' },
    { y: 30, dot: '#22c55e', w: 45, price: '#fbbf24' },
    { y: 34, dot: '#38bdf8', w: 34, price: '#86efac' },
  ];
  for (const row of menuRows) {
    r(ctx, row.dot, 40, row.y, 3, 2);
    r(ctx, '#f5e8c8', 45, row.y, row.w, 2);
    r(ctx, row.price, 102, row.y, 14, 2);
  }

  // 3. RIGHT BACK WALL — VINTAGE BIÊN HÒA RED CALENDAR + LUCKY CAT / BIÊN HÒA CERAMIC SHELF (x: 454..542, y: 8..42)
  // 3a. Red Tear-Off Calendar (Lịch Bloc Đỏ Biên Hòa, x: 454..486, y: 9..41)
  r(ctx, 'rgba(42, 20, 8, 0.22)', 456, 41, 32, 2);
  r(ctx, '#991b1b', 454, 9, 32, 32);
  r(ctx, '#dc2626', 455, 10, 30, 12);
  r(ctx, '#fbbf24', 457, 12, 26, 1); // gold top ornament
  r(ctx, '#fde047', 467, 14, 6, 4); // tiny lucky lantern emblem
  // Crisp white tear-off paper page
  r(ctx, '#fffdf5', 457, 21, 26, 18);
  r(ctx, '#e7d9b9', 457, 38, 26, 1);
  // Pixel-art bold red "68" on calendar page
  // "6"
  r(ctx, '#dc2626', 462, 24, 6, 2);
  r(ctx, '#dc2626', 462, 24, 2, 10);
  r(ctx, '#dc2626', 462, 28, 6, 2);
  r(ctx, '#dc2626', 466, 28, 2, 6);
  r(ctx, '#dc2626', 462, 32, 6, 2);
  // "8"
  r(ctx, '#dc2626', 471, 24, 6, 2);
  r(ctx, '#dc2626', 471, 24, 2, 10);
  r(ctx, '#dc2626', 475, 24, 2, 10);
  r(ctx, '#dc2626', 471, 28, 6, 2);
  r(ctx, '#dc2626', 471, 32, 6, 2);
  // Tiny weekday bar
  r(ctx, '#94a3b8', 461, 36, 18, 1);

  // 3b. Floating Teak Display Shelf with Lucky Cat & Biên Hòa Glazed Ceramic Vases (x: 492..540)
  r(ctx, 'rgba(42, 20, 8, 0.2)', 493, 38, 46, 3);
  r(ctx, '#5c341d', 492, 35, 48, 4); // shelf plank
  r(ctx, '#9a5b32', 493, 35, 46, 2); // top bevel
  r(ctx, '#3b2214', 498, 39, 3, 3); // left bracket
  r(ctx, '#3b2214', 531, 39, 3, 3); // right bracket

  // Golden Maneki-Neko Lucky Cat (Mèo Thần Tài, x: 496..510, y: 18..35)
  r(ctx, INK, 497, 20, 12, 15);
  r(ctx, '#fef3c7', 498, 21, 10, 13); // warm porcelain white/gold body
  r(ctx, '#fde68a', 498, 19, 3, 3); // left ear
  r(ctx, '#fde68a', 505, 19, 3, 3); // right ear
  r(ctx, '#f43f5e', 499, 20, 1, 1); // pink inner ear
  r(ctx, '#f43f5e', 506, 20, 1, 1);
  r(ctx, INK, 500, 23, 2, 1); // smiling eyes
  r(ctx, INK, 504, 23, 2, 1);
  r(ctx, '#dc2626', 498, 26, 10, 2); // crimson lucky collar
  r(ctx, '#f59e0b', 502, 27, 2, 2); // golden bell
  r(ctx, '#fef3c7', 495, 22, 3, 6); // waving raised left paw!
  r(ctx, '#f59e0b', 500, 30, 6, 4); // tiny golden koban coin

  // Biên Hòa Glazed Jade-Blue Ceramic Vase (Gốm Biên Hòa, x: 514..526, y: 20..35)
  r(ctx, '#0f766e', 516, 23, 9, 12);
  r(ctx, '#14b8a6', 517, 24, 7, 10);
  r(ctx, '#5eead4', 518, 25, 2, 7); // ceramic glaze highlight
  r(ctx, '#0f766e', 518, 20, 5, 4); // vase neck
  r(ctx, '#fde047', 517, 28, 7, 1); // traditional Biên Hòa gold motif band
  // Tiny apricot blossom sprig in vase
  r(ctx, '#5c341d', 520, 15, 1, 6);
  r(ctx, '#fbbf24', 518, 14, 2, 2);
  r(ctx, '#fde047', 521, 13, 2, 2);
  r(ctx, '#fbbf24', 522, 16, 2, 2);

  // Small terracotta spice pot beside it (x: 528..537, y: 26..35)
  r(ctx, '#9a3412', 528, 26, 9, 9);
  r(ctx, '#c2410c', 529, 27, 7, 7);
  r(ctx, '#fbbf24', 530, 25, 5, 2); // golden lid
}

/** Paints the left, right, and bottom Indochine shophouse walls with green louvered windows */
function paintPerimeterWalls(ctx: CanvasRenderingContext2D) {
  // LEFT & RIGHT SIDE WALLS (x: 0..32 and x: 544..576, y: 60..352)
  for (const side of ['left', 'right'] as const) {
    const x = side === 'left' ? 0 : COMGA_W - TILE;
    // Outer teak structural beam
    r(ctx, '#3b2214', x, 60, TILE, COMGA_H - 60);
    // Warm Indochine colonial wall core
    r(ctx, '#ebd294', x + 3, 60, 26, 292);
    // Terracotta wainscoting trim along outer/inner edges
    r(ctx, '#8f3a27', x + 3, 60, 4, 292);
    r(ctx, '#5c341d', side === 'left' ? x + 27 : x + 2, 60, 5, 292);
    r(ctx, '#d49e47', side === 'left' ? x + 26 : x + 7, 60, 1, 292);

    // Decorative terracotta & cream wall wainscoting panels along lower wall segments
    for (const py of [72, 192, 306]) {
      r(ctx, '#a34632', x + 8, py, 16, 26);
      r(ctx, '#c97b59', x + 9, py + 1, 14, 24);
      r(ctx, '#f2dca0', x + 11, py + 3, 10, 20);
      r(ctx, '#e2c17d', x + 12, py + 4, 8, 18);
    }

    // Wall brass sconce lamp between the two shutter windows (y: 198..214)
    const sx = side === 'left' ? x + 21 : x + 10;
    oval(ctx, 'rgba(254, 226, 138, 0.25)', sx, 205, 8, 8);
    r(ctx, '#5c341d', sx - 2, 201, 5, 8);
    r(ctx, '#f59e0b', sx - 3, 202, 7, 5);
    r(ctx, '#fef08a', sx - 2, 203, 5, 3);

    // TWO tall vintage Indochine Green Louvered Shutter Windows per wall (y: 112..182 & y: 224..294)
    for (const wy of [112, 224]) {
      // Deep teak window casing
      r(ctx, '#2b1b12', x + 6, wy, 20, 70);
      // Warm daylight glass pane
      r(ctx, '#bfe3df', x + 9, wy + 3, 14, 64);
      r(ctx, '#fef3c7', x + 9, wy + 4, 6, 30); // warm golden sunshine pane
      // Subtle courtyard tropical foliage peek at bottom of glass
      r(ctx, '#5d9658', x + 9, wy + 52, 14, 15);
      r(ctx, '#81b56e', x + 11, wy + 48, 6, 8);
      // Iconic Indochine green louvered shutter frame & slats
      r(ctx, '#2b5e46', x + 7, wy + 2, 3, 66);
      r(ctx, '#2b5e46', x + 22, wy + 2, 3, 66);
      r(ctx, '#3b7d5e', x + 9, wy + 34, 14, 3); // mid transom bar
      r(ctx, '#3b7d5e', x + 15, wy + 3, 2, 64); // center mullion
      // Subtle horizontal louver shadow bars across top glass
      for (let ly = wy + 7; ly < wy + 31; ly += 6) {
        r(ctx, 'rgba(43, 94, 70, 0.35)', x + 9, ly, 14, 1);
      }
      // Cream terracotta window sill
      r(ctx, '#d49e47', x + 5, wy + 68, 22, 4);
      r(ctx, '#f7e5b4', x + 6, wy + 69, 20, 2);
    }
  }

  // BOTTOM STREET-FRONT WALLS (Left wing x: 0..224, Right wing x: 352..576, y: 352..384)
  const bottomY = (COMGA_ROWS - 1) * TILE; // 352
  const wings: [number, number][] = [
    [0, 7 * TILE], // 0..224
    [11 * TILE, 7 * TILE], // 352..576
  ];
  for (const [wx, ww] of wings) {
    r(ctx, '#3b2214', wx, bottomY, ww, TILE);
    r(ctx, '#6e3c20', wx + 2, bottomY + 2, ww - 4, 24);
    r(ctx, '#c9933c', wx + 4, bottomY + 2, ww - 8, 2); // top brass-ochre cap
    r(ctx, '#8f3a27', wx + 4, bottomY + 4, ww - 8, 20); // terracotta dado face
    r(ctx, '#29170d', wx + 2, bottomY + 26, ww - 4, 6); // heavy front threshold beam
    // Recessed Indochine green-shutter street-front transom windows along the bottom wall
    const winStart = wx === 0 ? 44 : 390;
    for (let i = 0; i < 2; i++) {
      const gx = winStart + i * 74;
      r(ctx, '#2b5e46', gx, bottomY + 7, 62, 14);
      r(ctx, '#3e8261', gx + 2, bottomY + 9, 58, 10);
      for (let slat = gx + 6; slat < gx + 58; slat += 8) {
        r(ctx, '#244d39', slat, bottomY + 9, 2, 10);
      }
      r(ctx, '#a7d7c5', gx + 4, bottomY + 10, 54, 2);
    }
  }
  // Ornate teak entrance doorposts framing the 4-tile south doorway (x: 224..352)
  r(ctx, '#d49e47', 221, bottomY, 4, TILE);
  r(ctx, '#d49e47', 351, bottomY, 4, TILE);
  // Subtle ambient shadow from top of bottom walls
  r(ctx, 'rgba(42, 22, 8, 0.16)', 32, bottomY - 3, 192, 3);
  r(ctx, 'rgba(42, 22, 8, 0.16)', 352, bottomY - 3, 192, 3);

  // WELCOME EXIT MAT centered in the 4-tile south doorway (x: 234..342, y: 355..381)
  r(ctx, 'rgba(42, 22, 8, 0.25)', 233, 354, 110, 29);
  r(ctx, '#7f1d1d', 234, 355, 108, 26);
  r(ctx, '#fbbf24', 236, 357, 104, 22);
  r(ctx, '#b91c1c', 238, 359, 100, 18);
  // Subtle woven rug fibers & gold corner tassels
  for (let rx = 242; rx < 334; rx += 8) {
    r(ctx, 'rgba(254, 240, 138, 0.08)', rx, 360, 2, 16);
  }
  for (const tx of [231, 342]) {
    r(ctx, '#f59e0b', tx, 359, 3, 2);
    r(ctx, '#f59e0b', tx, 367, 3, 2);
    r(ctx, '#f59e0b', tx, 375, 3, 2);
  }
  // Crisp high-DPI "↓ LỐI RA THỊ TRẤN" is overlaid in ComGaScene at depth -9
}

/** Paints the 3 connected open-kitchen culinary counters (x: 32..544, y: 58..96) aligned 1:1 with blockers */
function paintKitchenCounters(ctx: CanvasRenderingContext2D) {
  // Continuous soft drop shadow on floor directly beneath counter skirt
  r(ctx, 'rgba(45, 28, 14, 0.22)', 32, 96, 512, 5);

  // Main stainless-steel & terracotta-wood Indochine counter hull (x: 32..544, y: 58..96)
  r(ctx, '#475569', 32, 58, 512, 25); // steel back & side rim
  r(ctx, '#cbd5e1', 34, 60, 508, 21); // brushed steel counter surface
  r(ctx, '#f1f5f9', 34, 60, 508, 4); // top specular glint
  r(ctx, '#94a3b8', 34, 79, 508, 3); // front steel countertop bullnose lip

  // Front counter facade: warm Vietnamese wood slats + brass kickplate (y: 82..96)
  r(ctx, '#6e2e1d', 32, 82, 512, 14);
  for (let sx = 34; sx < 542; sx += 8) {
    r(ctx, '#94432a', sx, 83, 6, 11);
    r(ctx, '#ab5235', sx, 83, 2, 11);
  }
  r(ctx, '#c99738', 32, 94, 512, 2); // brass kickplate along floor
  r(ctx, '#4a2315', 32, 82, 512, 1); // shadow beneath steel lip

  // Brass station dividers separating the 3 zones (Left: 32..192, Center: 196..376, Right: 380..544)
  for (const dx of [193, 377]) {
    r(ctx, '#475569', dx, 58, 3, 24);
    r(ctx, '#c99738', dx, 82, 3, 14);
  }

  // =========================================================================
  // ZONE 1 (LEFT, cols 1..6, x: 32..192): BẾP CHIÊN XỐI MỠ & TỦ KÍNH GÀ QUAY
  // =========================================================================

  // 1a. Sizzling Golden Oil Fryer Vat (x: 38..86, y: 60..88)
  r(ctx, '#1e293b', 38, 60, 48, 24); // heavy dark stove housing
  r(ctx, '#475569', 40, 61, 44, 21); // inner steel rim
  r(ctx, '#b45309', 42, 63, 40, 17); // deep golden oil
  r(ctx, '#f59e0b', 44, 64, 36, 14); // hot shimmering oil
  r(ctx, '#fbbf24', 46, 65, 32, 10); // bubbling golden top
  // Oil sizzle bubbles & crisp sheen
  r(ctx, '#fef9c3', 48, 66, 4, 2);
  r(ctx, '#fef9c3', 68, 66, 5, 2);
  r(ctx, '#fef08a', 58, 74, 6, 2);
  // Two crispy glazed golden-brown chicken drumsticks frying in oil
  r(ctx, '#7c2d12', 47, 68, 12, 8);
  r(ctx, '#c2410c', 48, 69, 10, 6);
  r(ctx, '#f59e0b', 50, 70, 5, 3); // golden crispy highlight
  r(ctx, '#fef3c7', 58, 71, 3, 2); // bone tip
  r(ctx, '#7c2d12', 64, 68, 12, 8);
  r(ctx, '#b45309', 65, 69, 10, 6);
  r(ctx, '#fbbf24', 67, 70, 5, 3);
  r(ctx, '#fef3c7', 75, 71, 3, 2);
  // Overhead stainless oil-ladling spout & range hood lip
  r(ctx, '#64748b', 59, 48, 6, 17);
  r(ctx, '#cbd5e1', 60, 48, 2, 16);
  r(ctx, '#94a3b8', 56, 62, 12, 3);
  // Warm glowing stove burner vent on counter front facade
  r(ctx, '#29170d', 46, 86, 32, 5);
  r(ctx, '#ea580c', 48, 87, 28, 3);
  r(ctx, '#fde047', 54, 88, 16, 1);

  // 1b. Tamarind Hardwood Chopping Block (Thớt Gỗ) & Cleaver (x: 94..132, y: 61..75)
  oval(ctx, '#6e3c20', 110, 69, 13, 6);
  oval(ctx, '#a6673b', 110, 68, 12, 5);
  oval(ctx, '#c78c56', 110, 68, 8, 3);
  // Gleaming stainless cleaver resting neatly beside chopping block
  r(ctx, '#475569', 124, 63, 7, 9);
  r(ctx, '#e2e8f0', 125, 64, 5, 7);
  r(ctx, '#ffffff', 126, 64, 1, 6);
  r(ctx, '#78350f', 126, 72, 3, 4); // wooden handle

  // 1c. Iconic Warm Glass Roasted Chicken Showcase (Tủ Kính Gà Quay, x: 138..190, y: 48..84)
  r(ctx, '#475569', 138, 48, 52, 36); // brushed aluminum outer frame
  r(ctx, '#0284c7', 139, 49, 50, 34); // crisp glass edge tint
  r(ctx, '#e0f2fe', 140, 50, 48, 32); // clean translucent glass interior
  // Warm amber heat-lamp interior glow
  r(ctx, 'rgba(251, 191, 36, 0.34)', 140, 50, 48, 22);
  // Top steel hanging bar & glowing warmer lamp strip
  r(ctx, '#f59e0b', 144, 51, 40, 2);
  r(ctx, '#64748b', 141, 54, 46, 2);
  // 3 Plump Glistening Roasted Chickens hanging from S-hooks!
  for (const cx of [146, 161, 176]) {
    r(ctx, '#475569', cx + 3, 55, 2, 3); // hook
    r(ctx, '#7c2d12', cx, 58, 9, 13); // outline / shadow
    r(ctx, '#b45309', cx + 1, 59, 7, 11); // roasted amber skin
    r(ctx, '#d97706', cx + 2, 60, 5, 8); // glossy golden breast
    r(ctx, '#fde047', cx + 3, 61, 2, 3); // crispy specular glaze
  }
  // Fresh vibrant garnish bed at bottom of showcase (cucumbers, tomatoes, rau răm)
  r(ctx, '#16a34a', 142, 74, 44, 7);
  r(ctx, '#4ade80', 144, 75, 16, 4); // cucumber slices
  r(ctx, '#ef4444', 164, 75, 10, 4); // red tomato slices
  r(ctx, '#22c55e', 176, 75, 8, 5); // herbs
  // Diagonal glass reflection streaks
  for (let i = 0; i < 14; i++) {
    r(ctx, 'rgba(255, 255, 255, 0.45)', 143 + i, 52 + i * 2, 3, 2);
    r(ctx, 'rgba(255, 255, 255, 0.28)', 170 + Math.floor(i * 0.7), 52 + i * 2, 2, 2);
  }

  // =========================================================================
  // ZONE 2 (CENTER, cols 7..11, x: 196..376): CHẢO CƠM ĐỎ NGHỆ & NỒI CANH
  // =========================================================================

  // 2a. Giant Seasoned Iron Wok of Golden Turmeric-Tomato Rice (x: 204..260, y: 59..84)
  r(ctx, '#1c1917', 204, 60, 56, 23); // stove collar
  oval(ctx, '#292524', 232, 71, 26, 11); // outer iron wok rim
  oval(ctx, '#44403c', 232, 71, 24, 10); // wok bevel
  oval(ctx, '#ea580c', 232, 71, 21, 8); // rich orange-red tomato rice base
  oval(ctx, '#f97316', 232, 70, 18, 6); // heaped mound
  oval(ctx, '#fbbf24', 232, 69, 12, 4); // golden turmeric highlight
  // Rice grain texture & fresh green scallion specks
  for (const [gx, gy, c] of [
    [220, 69, '#fde047'],
    [226, 72, '#22c55e'],
    [234, 68, '#fef08a'],
    [241, 71, '#22c55e'],
    [230, 74, '#ea580c'],
    [238, 70, '#fde047'],
  ] as const) {
    r(ctx, c, gx, gy, 2, 2);
  }
  // Brass serving ladle resting on wok rim
  r(ctx, '#e2e8f0', 246, 56, 3, 14);
  r(ctx, '#94a3b8', 245, 69, 5, 3);

  // 2b. Clean Plating Pass-Through Tray with 1 Hot Plated Signature Dish (x: 268..308, y: 61..76)
  r(ctx, '#78350f', 272, 61, 32, 14); // warm teak serving tray
  r(ctx, '#a16207', 273, 62, 30, 12);
  oval(ctx, '#ffffff', 284, 68, 9, 5); // porcelain plate
  r(ctx, '#f97316', 279, 66, 5, 4); // rice scoop
  r(ctx, '#9a3412', 285, 66, 6, 4); // crispy drumstick
  r(ctx, '#22c55e', 282, 70, 4, 2); // garnish
  r(ctx, '#fef3c7', 296, 65, 5, 5); // dipping bowl
  r(ctx, '#dc2626', 297, 66, 3, 3);

  // 2c. Steaming Cải Ngọt Soup Cauldron (x: 314..348, y: 59..84)
  r(ctx, '#334155', 315, 60, 32, 23); // pot base
  oval(ctx, '#64748b', 331, 71, 15, 10); // stainless cauldron rim
  oval(ctx, '#cbd5e1', 331, 70, 13, 8);
  oval(ctx, '#fde68a', 331, 70, 11, 7); // golden simmering clear chicken broth
  // Floating fresh green cải ngọt leaves & ginger slices
  r(ctx, '#16a34a', 325, 68, 4, 3);
  r(ctx, '#22c55e', 332, 71, 5, 3);
  r(ctx, '#15803d', 334, 67, 3, 2);
  r(ctx, '#fef9c3', 329, 72, 2, 2);
  // Ladle handle sticking out
  r(ctx, '#e2e8f0', 340, 56, 3, 12);

  // 2d. Neatly Stacked Porcelain Bowls & Plates with Classic Cobalt Rim (x: 352..373, y: 58..82)
  for (let stack = 0; stack < 3; stack++) {
    const py = 74 - stack * 4;
    oval(ctx, '#cbd5e1', 362, py + 1, 9, 4);
    oval(ctx, '#ffffff', 362, py, 9, 4);
    r(ctx, '#2563eb', 356, py, 12, 1); // traditional blue rooster-bowl stripe
  }

  // =========================================================================
  // ZONE 3 (RIGHT, cols 12..17, x: 380..544): QUẦY GIAO MÓN & TRÀ ĐÁ MIỄN PHÍ
  // =========================================================================

  // 3a. Saigon Condiment Trio + Takeaway Boxes & Order Tickets (x: 386..440, y: 56..83)
  // Red-cap soy & chili-garlic fish sauce bottles
  r(ctx, '#451a03', 388, 63, 7, 16);
  r(ctx, '#78350f', 389, 66, 2, 10);
  r(ctx, '#dc2626', 389, 60, 5, 3);
  r(ctx, '#fef3c7', 389, 70, 5, 4); // label

  // Crimson satay chili jar (hũ ớt sa tế)
  r(ctx, '#991b1b', 398, 66, 10, 13);
  r(ctx, '#ef4444', 399, 68, 8, 9);
  r(ctx, '#ffffff', 399, 64, 8, 3); // lid

  // Clear pickled carrot & radish jar (hũ đồ chua)
  r(ctx, '#e2e8f0', 411, 64, 12, 15);
  r(ctx, '#f97316', 413, 68, 4, 9); // carrot strips
  r(ctx, '#ffffff', 418, 68, 3, 9); // radish strips
  r(ctx, '#dc2626', 412, 62, 10, 3); // red lid

  // Stacked white takeaway foam meal boxes with red rubber bands & Shipper order ticket!
  for (let b = 0; b < 3; b++) {
    const by = 74 - b * 5;
    r(ctx, '#cbd5e1', 426, by, 16, 6);
    r(ctx, '#ffffff', 427, by, 14, 4);
    r(ctx, '#ef4444', 433, by, 2, 5); // red rubber strap
  }
  r(ctx, '#fef08a', 429, 59, 9, 5); // shipper receipt slip on top box

  // 3b. Stacked Translucent Iced-Tea Cups (x: 484..495, y: 63..82)
  for (let c = 0; c < 3; c++) {
    const cy = 74 - c * 4;
    r(ctx, '#bae6fd', 485, cy, 8, 6);
    r(ctx, '#e0f2fe', 486, cy, 6, 4);
    r(ctx, '#ffffff', 487, cy + 1, 1, 3);
  }

  // 3c. Iconic Insulated Blue Iced-Tea Cooler ("TRÀ ĐÁ", x: 497..539, y: 50..87)
  r(ctx, '#0c4a6e', 497, 52, 42, 33); // dark shadow silhouette
  r(ctx, '#0284c7', 498, 53, 40, 31); // vivid insulated blue body
  r(ctx, '#0ea5e9', 500, 54, 34, 29); // bright midtone
  r(ctx, '#38bdf8', 502, 55, 8, 27); // glossy curved highlight
  // White screw-top insulated lid
  r(ctx, '#cbd5e1', 496, 49, 44, 6);
  r(ctx, '#ffffff', 497, 49, 42, 4);
  r(ctx, '#0284c7', 513, 47, 10, 3); // top handle
  // Chrome spigot faucet & drip grate
  r(ctx, '#334155', 514, 83, 8, 4);
  r(ctx, '#e2e8f0', 516, 84, 4, 4);
  r(ctx, '#0369a1', 506, 84, 24, 2); // base ring
  // Note: Crisp high-DPI "TRÀ ĐÁ" label is overlaid in ComGaScene at depth -9
}

/** Paints one richly set stainless & warm-wood dining table inside its exact 96×32 blocker footprint */
function paintDiningTable(ctx: CanvasRenderingContext2D, tx: number, ty: number, variant: number) {
  const w = 3 * TILE; // 96px exact blocker width
  const topX = tx + 13;
  const topW = w - 26; // 70px tabletop centered cleanly inside 96px footprint

  // 1. Soft grounded floor shadow beneath table & stools
  r(ctx, 'rgba(45, 28, 12, 0.19)', tx + 2, ty + 25, w - 4, 8);
  r(ctx, 'rgba(45, 28, 12, 0.12)', topX + 2, ty + 28, topW - 4, 5);

  // 2. Subtle back red plastic stools peeking neatly along the north rim (inside blocker top edge!)
  for (const sx of [topX + 12, topX + topW - 22]) {
    r(ctx, '#991b1b', sx, ty, 10, 4);
    r(ctx, '#ef4444', sx + 1, ty, 8, 3);
  }

  // 3. Cute Red Plastic Stools (Ghế Nhựa Đỏ) tucked cleanly on Left & Right INSIDE the 96px blocker!
  for (const sx of [tx + 1, tx + w - 11]) {
    // Stool legs
    r(ctx, '#7f1d1d', sx + 1, ty + 18, 2, 10);
    r(ctx, '#7f1d1d', sx + 7, ty + 18, 2, 10);
    r(ctx, '#991b1b', sx + 2, ty + 23, 6, 2); // footrest rung
    // Stool seat top
    r(ctx, '#991b1b', sx, ty + 9, 10, 10);
    r(ctx, '#dc2626', sx + 1, ty + 9, 8, 8);
    r(ctx, '#f87171', sx + 2, ty + 10, 6, 2); // glossy plastic highlight
    r(ctx, '#7f1d1d', sx + 4, ty + 13, 2, 2); // iconic center lift-hole!
  }

  // 4. Polished Stainless Steel Tabletop with Warm Rim & Tubular Legs (y: ty+2 .. ty+31)
  // Legs
  r(ctx, '#64748b', topX + 4, ty + 23, 3, 9);
  r(ctx, '#94a3b8', topX + 5, ty + 23, 1, 9);
  r(ctx, '#64748b', topX + topW - 7, ty + 23, 3, 9);
  r(ctx, '#94a3b8', topX + topW - 6, ty + 23, 1, 9);
  // Under-table apron shadow
  r(ctx, '#475569', topX + 3, ty + 22, topW - 6, 3);
  // Tabletop outer steel bevel & bright reflective stainless surface
  r(ctx, '#64748b', topX, ty + 2, topW, 21);
  r(ctx, '#dbe3ec', topX + 2, ty + 4, topW - 4, 17);
  r(ctx, '#f8fafc', topX + 3, ty + 5, topW - 6, 4); // clean specular highlight
  r(ctx, '#cbd5e1', topX + 2, ty + 18, topW - 4, 3); // front bevel

  // 5. Authentic Biên Hòa Meal Spreads (Varied by table so every table tells a story!)
  const drawChickenRicePlate = (px: number, py: number) => {
    oval(ctx, '#94a3b8', px + 9, py + 6, 9, 5); // plate rim shadow
    oval(ctx, '#ffffff', px + 9, py + 5, 9, 5); // crisp white oval plate
    r(ctx, '#f97316', px + 3, py + 3, 6, 5); // golden turmeric-tomato rice mound
    r(ctx, '#fbbf24', px + 4, py + 3, 3, 2);
    r(ctx, '#9a3412', px + 10, py + 2, 7, 5); // glazed crispy drumstick
    r(ctx, '#d97706', px + 11, py + 3, 4, 3);
    r(ctx, '#ef4444', px + 7, py + 7, 2, 2); // red tomato slice
    r(ctx, '#22c55e', px + 10, py + 7, 3, 2); // green cucumber & herbs
  };

  const drawIcedTeaGlass = (gx: number, gy: number) => {
    r(ctx, '#bae6fd', gx, gy, 5, 8);
    r(ctx, '#d97706', gx + 1, gy + 2, 3, 5); // amber trà đá
    r(ctx, '#ffffff', gx + 1, gy + 1, 2, 2); // ice cube glint
  };

  const drawSoupBowl = (bx: number, by: number) => {
    oval(ctx, '#64748b', bx + 4, by + 4, 4, 3);
    oval(ctx, '#ffffff', bx + 4, by + 3, 4, 3);
    oval(ctx, '#fde047', bx + 4, by + 3, 3, 2);
    r(ctx, '#16a34a', bx + 3, by + 2, 2, 2);
  };

  // Classic red plastic chopstick caddy & pastel tissue box on every table
  r(ctx, '#dc2626', topX + topW - 14, ty + 5, 6, 8); // red chopstick caddy
  r(ctx, '#fef08a', topX + topW - 13, ty + 3, 1, 4); // chopsticks sticking up
  r(ctx, '#fef08a', topX + topW - 10, ty + 3, 1, 4);
  r(ctx, '#ec4899', topX + topW - 7, ty + 6, 4, 6); // cute pink tissue box
  r(ctx, '#ffffff', topX + topW - 6, ty + 5, 2, 2); // tissue peak

  if (variant === 0) {
    // Table 1 (Bé Vy's table): Signature chicken rice plate + iced tea + dipping bowl
    drawChickenRicePlate(topX + 5, ty + 7);
    drawIcedTeaGlass(topX + 27, ty + 6);
    drawChickenRicePlate(topX + 34, ty + 7);
    r(ctx, '#fef3c7', topX + 26, ty + 15, 5, 4); // dipping saucer
    r(ctx, '#dc2626', topX + 27, ty + 16, 3, 2);
  } else if (variant === 1 || variant === 4) {
    // Center Tables 2 & 5 (Hero interactive dining tables): Full feast for friends + soup bowl!
    drawChickenRicePlate(topX + 5, ty + 7);
    drawSoupBowl(topX + 26, ty + 8);
    drawChickenRicePlate(topX + 36, ty + 7);
    drawIcedTeaGlass(topX + 27, ty + 14);
  } else if (variant === 2) {
    // Table 3: Two iced teas + single combo plate + soy bottle
    drawChickenRicePlate(topX + 8, ty + 7);
    drawIcedTeaGlass(topX + 30, ty + 6);
    drawIcedTeaGlass(topX + 37, ty + 8);
    r(ctx, '#451a03', topX + 46, ty + 7, 4, 8);
    r(ctx, '#dc2626', topX + 47, ty + 6, 2, 2);
  } else if (variant === 3) {
    // Table 4: Freshly wiped stainless table ready for walk-in friends (condiments + 2 clean glasses)
    r(ctx, '#451a03', topX + 10, ty + 7, 5, 9); // soy bottle
    r(ctx, '#dc2626', topX + 11, ty + 6, 3, 2);
    r(ctx, '#ef4444', topX + 18, ty + 9, 6, 7); // chili jar
    r(ctx, '#ffffff', topX + 19, ty + 8, 4, 2);
    drawIcedTeaGlass(topX + 32, ty + 8);
    drawIcedTeaGlass(topX + 40, ty + 8);
  } else {
    // Table 6 (Ông Tư's table): Crisp chicken rice plate + tall iced tea + green lime saucer
    drawChickenRicePlate(topX + 6, ty + 7);
    drawIcedTeaGlass(topX + 29, ty + 7);
    drawSoupBowl(topX + 37, ty + 8);
    r(ctx, '#22c55e', topX + 29, ty + 16, 4, 3); // fresh lime wedges
  }
}

/** Paints a festive potted Biên Hòa lucky kumquat tree (Cây Tắc Quả Vàng) */
function paintKumquatTree(ctx: CanvasRenderingContext2D, x: number, y: number) {
  // Ground shadow
  oval(ctx, 'rgba(45, 28, 12, 0.24)', x + 13, y + 40, 12, 4);
  // Biên Hòa terracotta pot
  r(ctx, '#7c2d12', x + 5, y + 25, 16, 15);
  r(ctx, '#b4532a', x + 6, y + 26, 14, 13);
  r(ctx, '#d97736', x + 7, y + 27, 4, 11); // sunlit pot curve
  r(ctx, '#9a3412', x + 4, y + 24, 18, 4); // flared pot rim
  r(ctx, '#fbbf24', x + 6, y + 31, 14, 2); // gold decorative band
  // Woody trunk
  r(ctx, '#5c341d', x + 11, y + 16, 4, 10);
  // Layered lush emerald foliage canopy
  oval(ctx, '#14532d', x + 13, y + 14, 12, 10);
  oval(ctx, '#15803d', x + 13, y + 12, 11, 9);
  oval(ctx, '#22c55e', x + 11, y + 10, 7, 6);
  oval(ctx, '#4ade80', x + 9, y + 8, 4, 3);
  // Bright lucky golden kumquats (quả tắc vàng) + tiny red lucky ribbon!
  for (const [kx, ky] of [
    [6, 10],
    [13, 6],
    [19, 10],
    [9, 16],
    [16, 15],
    [12, 12],
  ] as const) {
    r(ctx, '#ea580c', x + kx, y + ky, 3, 3);
    r(ctx, '#fde047', x + kx, y + ky, 2, 2);
  }
  // Tiny red lucky envelope tag (lì xì)
  r(ctx, '#dc2626', x + 17, y + 18, 3, 4);
  r(ctx, '#fbbf24', x + 18, y + 19, 1, 2);
}

/** Paints the authentic 18×12 Indochine interior of Cơm Gà Xối Mỡ 68 Biên Hòa */
export function paintComGaInterior(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = COMGA_W;
  c.height = COMGA_H;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // 1. Authentic Saigon / Biên Hòa Gạch Bông Floor
  paintGachBongFloor(ctx);

  // 2. Diagonal Golden Afternoon Sunlight & Soft Ceiling Lamp Pools
  paintSunlightShafts(ctx);
  paintWarmFloorPools(ctx);

  // 3. Indochine Back Wall, Signboard Frame, Menu Board & Vintage Calendar/Pottery Shelf
  paintBackWall(ctx);

  // 4. All 3 Open-Kitchen Culinary Counters (strictly aligned to y: 0..3*TILE)
  paintKitchenCounters(ctx);

  // 5. Left, Right & Street-Front Bottom Walls + Welcome Exit Mat
  paintPerimeterWalls(ctx);

  // 6. All 6 Richly Set Dining Tables (strictly 1:1 aligned to COMGA_TABLES blockers!)
  COMGA_TABLES.forEach((table, idx) => {
    paintDiningTable(ctx, table.x, table.y, idx);
  });

  // 7. Twin Potted Lucky Kumquat Trees flanking the entrance corners (aligned to pot blockers!)
  paintKumquatTree(ctx, 34, 310);
  paintKumquatTree(ctx, 516, 310);

  return c;
}

/** Draws crisp outlined 44×48 pixel-art character sprite for Cơm Gà 68 restaurant */
export function drawComGaPerson(person: ComGaPerson): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 44;
  c.height = 48;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const skin = '#f7cea8';
  const skinShade = '#e2ae82';
  const hair = person.avatarStyle.hairColor;
  const shirt = person.avatarStyle.shirtColor;
  const shirtDark = shade(shirt, -0.2);
  const apron = person.avatarStyle.apronColor ?? '#dc2626';
  const apronDark = shade(apron, -0.22);

  // Ground shadow
  oval(ctx, 'rgba(38, 22, 10, 0.3)', 22, 44, 12, 3);

  // Shoes / feet base (shared crisp grounding)
  r(ctx, INK, 15, 39, 5, 5);
  r(ctx, INK, 24, 39, 5, 5);
  r(ctx, '#44403c', 16, 40, 3, 3);
  r(ctx, '#44403c', 25, 40, 3, 3);

  if (person.avatarStyle.pose === 'cooking') {
    // Anh Sáu — Head Chef: Tall pleated white chef hat, crisp white coat, crimson apron & stainless oil ladle
    // Legs
    r(ctx, '#1e293b', 16, 36, 4, 4);
    r(ctx, '#1e293b', 24, 36, 4, 4);
    // Outlined torso & apron
    r(ctx, INK, 13, 18, 18, 21);
    r(ctx, shirt, 14, 19, 16, 19);
    r(ctx, shirtDark, 14, 19, 3, 19);
    r(ctx, apron, 16, 22, 12, 16);
    r(ctx, apronDark, 16, 22, 2, 16);
    r(ctx, '#f59e0b', 18, 30, 8, 2); // gold waist tie
    r(ctx, '#991b1b', 18, 20, 8, 3); // apron neck strap

    // Left arm holding gleaming stainless oil ladle toward the fryer
    r(ctx, INK, 8, 21, 7, 10);
    r(ctx, shirt, 9, 22, 5, 6);
    r(ctx, skin, 9, 27, 5, 3);
    r(ctx, '#64748b', 2, 27, 8, 3); // ladle handle
    r(ctx, '#e2e8f0', 3, 28, 7, 1);
    r(ctx, '#94a3b8', 0, 24, 4, 7); // stainless ladle scoop
    r(ctx, '#f8fafc', 1, 25, 2, 4);

    // Right arm
    r(ctx, INK, 30, 21, 5, 10);
    r(ctx, shirt, 30, 22, 4, 6);
    r(ctx, skin, 30, 27, 4, 3);

    // Head & expressive friendly face
    r(ctx, INK, 13, 8, 18, 12);
    r(ctx, hair, 14, 9, 16, 5);
    r(ctx, skin, 15, 12, 14, 7);
    r(ctx, skinShade, 15, 17, 14, 2);
    // Tall pleated white chef hat
    r(ctx, INK, 12, 1, 20, 10);
    r(ctx, '#ffffff', 13, 2, 18, 8);
    r(ctx, '#e2e8f0', 16, 3, 2, 5);
    r(ctx, '#e2e8f0', 22, 3, 2, 5);
    r(ctx, '#e2e8f0', 27, 3, 2, 5);
    r(ctx, '#cbd5e1', 13, 8, 18, 2);
    // Warm eyes, rosy cheeks & joyful smile
    r(ctx, INK, 18, 14, 2, 2);
    r(ctx, INK, 24, 14, 2, 2);
    r(ctx, '#fda4af', 16, 16, 2, 1);
    r(ctx, '#fda4af', 26, 16, 2, 1);
    r(ctx, '#b91c1c', 20, 16, 4, 2);
  } else if (person.avatarStyle.pose === 'ladling') {
    // Chị Lan — Sous Chef: Warm yellow blouse, floral jade-teal apron, neat hair bun & brass soup ladle
    r(ctx, '#334155', 16, 36, 4, 4);
    r(ctx, '#334155', 24, 36, 4, 4);
    r(ctx, INK, 13, 19, 18, 20);
    r(ctx, shirt, 14, 20, 16, 18);
    r(ctx, apron, 15, 22, 14, 16);
    r(ctx, apronDark, 15, 22, 2, 16);
    // Tiny floral embroidery dots on apron
    r(ctx, '#fde047', 19, 27, 2, 2);
    r(ctx, '#fda4af', 24, 30, 2, 2);
    r(ctx, '#fef08a', 20, 33, 2, 2);

    // Arms (right hand raising soup ladle)
    r(ctx, INK, 10, 21, 4, 9);
    r(ctx, shirt, 11, 22, 3, 5);
    r(ctx, skin, 11, 26, 3, 3);
    r(ctx, INK, 30, 21, 5, 9);
    r(ctx, shirt, 30, 22, 4, 5);
    r(ctx, skin, 30, 26, 4, 3);
    r(ctx, '#b45309', 34, 19, 2, 11); // brass ladle handle
    r(ctx, '#fbbf24', 33, 17, 5, 4); // ladle bowl

    // Hair bun + wooden hairpin + face
    r(ctx, INK, 17, 2, 10, 6);
    r(ctx, hair, 18, 3, 8, 5);
    r(ctx, '#d97706', 15, 4, 14, 2); // wooden hairpin
    r(ctx, INK, 13, 7, 18, 13);
    r(ctx, hair, 14, 8, 16, 6);
    r(ctx, skin, 15, 12, 14, 7);
    r(ctx, skinShade, 15, 17, 14, 2);
    r(ctx, INK, 18, 14, 2, 2);
    r(ctx, INK, 24, 14, 2, 2);
    r(ctx, '#fda4af', 16, 16, 2, 1);
    r(ctx, '#fda4af', 26, 16, 2, 1);
    r(ctx, '#e11d48', 20, 16, 4, 1);
  } else if (person.avatarStyle.pose === 'delivering') {
    // Chú Ba Shipper — Biên Hòa Delivery Driver: Emerald jacket, white reflector, green helmet & orange thermal bag
    r(ctx, '#1e293b', 16, 36, 4, 4);
    r(ctx, '#1e293b', 24, 36, 4, 4);
    r(ctx, INK, 12, 18, 19, 20);
    r(ctx, shirt, 13, 19, 17, 18);
    r(ctx, '#15803d', 13, 19, 17, 4); // collar shoulder yoke
    r(ctx, '#f8fafc', 14, 27, 15, 2); // reflective safety stripe
    r(ctx, '#166534', 20, 19, 2, 18); // jacket zipper

    // Helmet & friendly face
    r(ctx, INK, 11, 3, 21, 16);
    r(ctx, '#16a34a', 12, 4, 19, 10);
    r(ctx, '#4ade80', 14, 5, 8, 3); // helmet sheen
    r(ctx, '#ffffff', 13, 10, 17, 2); // helmet stripe
    r(ctx, '#0f172a', 14, 11, 15, 2); // visor rim
    r(ctx, skin, 15, 13, 13, 5);
    r(ctx, INK, 17, 14, 2, 2);
    r(ctx, INK, 23, 14, 2, 2);
    r(ctx, '#991b1b', 19, 16, 4, 1);

    // Left arm & Right hand carrying insulated orange thermal food bag
    r(ctx, INK, 9, 21, 4, 9);
    r(ctx, shirt, 10, 22, 3, 5);
    r(ctx, skin, 10, 26, 3, 3);
    r(ctx, INK, 28, 24, 15, 17);
    r(ctx, '#ea580c', 29, 25, 13, 15);
    r(ctx, '#fb923c', 29, 25, 13, 3);
    r(ctx, '#ffffff', 31, 30, 9, 4); // shipper bag logo badge
    r(ctx, '#16a34a', 33, 31, 5, 2);
    r(ctx, skin, 28, 22, 4, 4);
  } else if (person.avatarStyle.pose === 'sipping') {
    // Ông Tư — Regular Patron seated on red plastic stool: Woven cream straw hat, relaxed linen shirt & iced tea glass
    // Red plastic dining stool tucked beneath Ông Tư
    r(ctx, '#7f1d1d', 12, 33, 20, 10);
    r(ctx, '#dc2626', 13, 33, 18, 4);
    r(ctx, '#991b1b', 13, 37, 3, 6);
    r(ctx, '#991b1b', 28, 37, 3, 6);
    r(ctx, '#57534e', 16, 36, 4, 4);
    r(ctx, '#57534e', 24, 36, 4, 4);
    r(ctx, INK, 13, 19, 18, 19);
    r(ctx, shirt, 14, 20, 16, 17);
    r(ctx, '#d6cfc2', 14, 20, 3, 17);
    r(ctx, '#a8a29e', 21, 21, 2, 14); // linen shirt placket
    r(ctx, '#78716c', 21, 24, 2, 1); // button
    r(ctx, '#78716c', 21, 29, 2, 1);

    // Arms (right hand lifting refreshing iced-tea glass!)
    r(ctx, INK, 10, 21, 4, 9);
    r(ctx, shirt, 11, 22, 3, 5);
    r(ctx, skin, 11, 26, 3, 3);
    r(ctx, INK, 30, 21, 5, 9);
    r(ctx, shirt, 30, 22, 4, 5);
    r(ctx, skin, 30, 25, 4, 4);
    // Iced tea glass in hand
    r(ctx, INK, 34, 20, 7, 10);
    r(ctx, '#bae6fd', 35, 21, 5, 8);
    r(ctx, '#d97706', 35, 23, 5, 6);
    r(ctx, '#ffffff', 36, 22, 2, 2);

    // Traditional woven straw hat (nón cói) + kindly silver mustache
    r(ctx, INK, 9, 8, 26, 4); // wide hat brim
    r(ctx, '#e6c88a', 10, 9, 24, 2);
    r(ctx, INK, 13, 3, 18, 6); // hat crown
    r(ctx, '#edd49c', 14, 4, 16, 4);
    r(ctx, '#78350f', 14, 7, 16, 2); // brown hat band
    // Face
    r(ctx, INK, 14, 11, 16, 9);
    r(ctx, skin, 15, 12, 14, 7);
    r(ctx, hair, 14, 12, 2, 4); // silver sideburns
    r(ctx, hair, 28, 12, 2, 4);
    r(ctx, INK, 18, 14, 2, 2);
    r(ctx, INK, 24, 14, 2, 2);
    r(ctx, '#d6d3d1', 18, 17, 8, 2); // kindly silver mustache!
  } else {
    // Bé Vy — DNTU Student seated on red plastic stool: Warm amber cardigan, crisp white collar, chestnut bob & chopsticks
    // Red plastic dining stool tucked beneath Bé Vy
    r(ctx, '#7f1d1d', 12, 33, 20, 10);
    r(ctx, '#dc2626', 13, 33, 18, 4);
    r(ctx, '#991b1b', 13, 37, 3, 6);
    r(ctx, '#991b1b', 28, 37, 3, 6);
    r(ctx, '#1e3a8a', 16, 36, 4, 4); // denim jeans
    r(ctx, '#1e3a8a', 24, 36, 4, 4);
    r(ctx, INK, 13, 19, 18, 19);
    r(ctx, shirt, 14, 20, 16, 17);
    r(ctx, shirtDark, 14, 20, 2, 17);
    r(ctx, '#ffffff', 18, 20, 8, 4); // crisp white collar
    r(ctx, '#dc2626', 21, 23, 2, 3); // cute red ribbon bow

    // Arms holding wooden chopsticks happily!
    r(ctx, INK, 9, 22, 5, 8);
    r(ctx, shirt, 10, 23, 3, 4);
    r(ctx, skin, 10, 26, 4, 3);
    r(ctx, INK, 30, 22, 5, 8);
    r(ctx, shirt, 31, 23, 3, 4);
    r(ctx, skin, 30, 26, 4, 3);
    // Wooden chopsticks held up eagerly
    r(ctx, '#d97706', 6, 20, 2, 9);
    r(ctx, '#fbbf24', 9, 21, 1, 8);
    r(ctx, '#94a3b8', 35, 22, 2, 7); // stainless spoon in other hand

    // Chestnut bob haircut + red hairclip + cheerful joyful expression
    r(ctx, INK, 11, 5, 22, 15);
    r(ctx, hair, 12, 6, 20, 13);
    r(ctx, '#92400e', 14, 7, 8, 3); // glossy hair highlight
    r(ctx, '#ef4444', 26, 9, 4, 2); // cute red hairclip!
    r(ctx, skin, 15, 11, 14, 8);
    r(ctx, skinShade, 15, 17, 14, 2);
    r(ctx, INK, 17, 13, 2, 2);
    r(ctx, INK, 25, 13, 2, 2);
    r(ctx, '#fda4af', 15, 15, 2, 1);
    r(ctx, '#fda4af', 27, 15, 2, 1);
    r(ctx, '#e11d48', 20, 16, 4, 2);
  }

  return c;
}
