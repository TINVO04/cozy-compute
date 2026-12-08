import { BIDA_COLS, BIDA_ROWS, BIDA_TABLES, TILE, type BidaTableDef } from '@cozy/game-data';
import { shade } from './pixel';

export const BIDA_W = BIDA_COLS * TILE; // 640
export const BIDA_H = BIDA_ROWS * TILE; // 416

/** Re-exported 1:1 championship table coordinates for BidaScene wiring */
export const BIDA_TABLE_LAYOUT: readonly BidaTableDef[] = BIDA_TABLES;

export type BidaPose = 'manager' | 'referee' | 'barista' | 'player' | 'spectator';

export interface BidaPerson {
  id: string;
  name: string;
  role: string;
  x: number;
  y: number;
  dialogue: string;
  badgeAccent?: number;
  badgeBg?: number;
  avatarStyle: {
    hairColor: string;
    shirtColor: string;
    accentColor?: string;
    pose: BidaPose;
  };
}

export const BIDA_PEOPLE: BidaPerson[] = [
  {
    id: 'tuan_quan_ly',
    name: 'Anh Tuấn',
    role: 'Chủ & Quản Lý CLB H2S',
    x: 220,
    y: 113,
    dialogue:
      'Chào mừng bạn đến với CLB Bida H2S Biên Hòa! Cả 4 bàn thi đấu đều chuẩn giải quốc tế: băng cao su Đài Loan, vải nỉ Min cao cấp và bi Aramith Pro-Cup. Bấm thẳng vào bàn hoặc nhấn E để tạo phòng 1v1 hay tập luyện nhé!',
    badgeAccent: 0xf59e0b,
    badgeBg: 0x064e3b,
    avatarStyle: {
      hairColor: '#111827',
      shirtColor: '#065f46',
      accentColor: '#fbbf24',
      pose: 'manager',
    },
  },
  {
    id: 'huy_trong_tai',
    name: 'Trọng Tài Huy',
    role: 'Trọng Tài Quốc Tế H2S',
    x: 420,
    y: 113,
    dialogue:
      'Luật thi đấu chuẩn H2S Open: Ăn bi hợp lệ được đi cơ tiếp, bi cái rơi lỗ (scratch) sẽ nhường quyền đặt bi cho đối thủ! Bàn 02 & Bàn 04 dành riêng cho Carom 3 Băng đỉnh cao nhé!',
    badgeAccent: 0x38bdf8,
    badgeBg: 0x0f2942,
    avatarStyle: {
      hairColor: '#1e293b',
      shirtColor: '#1e3a8a',
      accentColor: '#f8fafc',
      pose: 'referee',
    },
  },
  {
    id: 'lan_pha_che',
    name: 'Lan Pha Chế',
    role: 'Barista Quầy Nước H2S',
    x: 86,
    y: 113,
    dialogue:
      'Cà phê sữa đá pha máy espresso thơm lừng và nước ép mát lạnh vừa ra lò đây ạ! Cơ thủ cứ tập trung ngắm đường bi chuẩn xác, ly nước mát Lan mang tới tận ghế sofa nhé!',
    badgeAccent: 0xfbbf24,
    badgeBg: 0x5c1414,
    avatarStyle: {
      hairColor: '#2c1810',
      shirtColor: '#7f1d1d',
      accentColor: '#fef08a',
      pose: 'barista',
    },
  },
  {
    id: 'minh_long_co_thu',
    name: 'Minh Long',
    role: 'Cơ Thủ Hạng A Biên Hòa',
    x: 320,
    y: 186,
    dialogue:
      'Cây cơ Predator Carbon của tôi vừa bôi lớp phấn lơ Kamui xanh mướt rồi! Ai tự tin đi chấm 8-Ball hay chạy series Carom 3 Băng thì chọn bàn giao lưu kiếm Xu nào!',
    badgeAccent: 0x34d399,
    badgeBg: 0x064e3b,
    avatarStyle: {
      hairColor: '#27293d',
      shirtColor: '#0f172a',
      accentColor: '#10b981',
      pose: 'player',
    },
  },
  {
    id: 'khang_khan_gia',
    name: 'Khang Cổ Vũ',
    role: 'Khán Giả VIP H2S',
    x: 564,
    y: 359,
    dialogue:
      'Ngồi sofa da thưởng thức cà phê sữa đá xem chung kết ở Bàn 04 đúng là hết nước chấm! Pha đánh 3 băng vòng quanh bàn vừa rồi đẹp mê ly luôn anh em ơi!',
    badgeAccent: 0xfb7185,
    badgeBg: 0x581022,
    avatarStyle: {
      hairColor: '#1c1917',
      shirtColor: '#9f1239',
      accentColor: '#fde047',
      pose: 'spectator',
    },
  },
];

const INK = '#160c08';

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

/** 1. Warm walnut herringbone hardwood floor, grand crimson-gold central runway & plush under-table carpets */
function paintFloorAndCarpets(ctx: CanvasRenderingContext2D) {
  // Base dark espresso mahogany frame
  r(ctx, '#1b0d07', 0, 0, BIDA_W, BIDA_H);

  // Staggered warm walnut wood planks across interior walkable floor + 4-tile south doorway
  const plankColors = ['#66351b', '#5c2e16', '#703b1e', '#562a13'];
  for (let y = 96; y < BIDA_H; y += 12) {
    const rowIdx = Math.floor((y - 96) / 12);
    const offset = (rowIdx % 2) * 16;
    for (let x = 24 - offset; x < BIDA_W - 24; x += 32) {
      const colIdx = Math.floor((x + offset) / 32);
      const tone = plankColors[(rowIdx * 3 + colIdx) & 3] ?? '#66351b';
      r(ctx, tone, x, y, 32, 12);
      // Warm beveled wood grain top edge & recessed espresso plank seam
      r(ctx, '#7f4524', x + 1, y, 30, 1);
      r(ctx, '#3b1b0c', x, y + 11, 32, 1);
      r(ctx, '#35170a', x + 31, y, 1, 12);
      // Subtle organic wood grain highlight streak
      const grainX = x + 4 + ((rowIdx * 7 + colIdx * 5) % 14);
      r(ctx, 'rgba(255, 224, 178, 0.08)', grainX, y + 4, 10, 1);
      r(ctx, 'rgba(28, 12, 5, 0.14)', grainX + 3, y + 8, 8, 1);
    }
  }

  // Subtle inlaid brass perimeter floor border strip framing the open walkways
  r(ctx, 'rgba(212, 175, 55, 0.28)', 36, 100, 568, 1);
  r(ctx, 'rgba(212, 175, 55, 0.22)', 36, 100, 1, 246);
  r(ctx, 'rgba(212, 175, 55, 0.22)', 603, 100, 1, 246);

  // GRAND CRIMSON-GOLD CENTRAL RUNWAY CARPET (cols 8.5..11.5 => x: 272..368, y: 98..384)
  r(ctx, 'rgba(18, 7, 4, 0.45)', 270, 98, 100, 286); // grounded carpet edge shadow
  r(ctx, '#6b121d', 272, 98, 96, 286); // plush royal crimson wool base
  // Subtle woven diamond jacquard texture across central runway
  for (let cy = 104; cy < 380; cy += 12) {
    for (let cx = 282; cx < 358; cx += 12) {
      const shift = ((cy / 12) & 1) * 6;
      r(ctx, '#7a1723', cx + shift, cy, 4, 4);
      r(ctx, '#580e17', cx + shift + 1, cy + 1, 2, 2);
    }
  }
  // Double burnished gold-brass braided runway borders
  r(ctx, '#b4821f', 272, 98, 3, 286);
  r(ctx, '#facc15', 273, 98, 1, 286);
  r(ctx, '#b4821f', 365, 98, 3, 286);
  r(ctx, '#facc15', 366, 98, 1, 286);
  r(ctx, '#3f0a11', 276, 98, 2, 286);
  r(ctx, '#3f0a11', 362, 98, 2, 286);
  r(ctx, '#d4af37', 279, 100, 1, 282);
  r(ctx, '#d4af37', 360, 100, 1, 282);
  // Top & bottom runway gold end-caps
  r(ctx, '#d4af37', 272, 98, 96, 2);
  r(ctx, '#facc15', 276, 99, 88, 1);

  // Subtle gold chevron welcome runner guides near south foyer (y = 358..372)
  for (const cy of [358, 370]) {
    for (let i = 0; i < 6; i++) {
      r(ctx, 'rgba(250, 204, 21, 0.42)', 320 - i * 2 - 2, cy + i, 2, 1);
      r(ctx, 'rgba(250, 204, 21, 0.42)', 320 + i * 2, cy + i, 2, 1);
    }
  }

  // INLAID GOLD 8-BALL CREST MEDALLION centered cleanly in the middle of the runway (x: 320, y: 239)
  oval(ctx, '#420911', 320, 239, 24, 18); // recessed medallion shadow
  oval(ctx, '#b4821f', 320, 239, 22, 16); // outer antique gold ring
  oval(ctx, '#fde047', 320, 239, 20, 14); // bright gold bevel ring
  oval(ctx, '#4f0c16', 320, 239, 18, 12); // crimson velvet inner field
  // Tiny cardinal brass compass stars around crest
  r(ctx, '#fef08a', 319, 221, 2, 3);
  r(ctx, '#fef08a', 319, 254, 2, 3);
  r(ctx, '#fef08a', 296, 238, 3, 2);
  r(ctx, '#fef08a', 341, 238, 3, 2);
  // Classic 8-Ball Emblem at center of gold crest!
  oval(ctx, '#09090b', 320, 239, 9, 8);
  r(ctx, '#3f3f46', 315, 234, 3, 2); // glossy ball sheen
  oval(ctx, '#f8fafc', 320, 239, 4, 4); // crisp white inner medallion
  // Crisp miniature pixel "8" (3x5) centered at (319..321, 237..241)
  r(ctx, '#09090b', 319, 237, 3, 1);
  r(ctx, '#09090b', 319, 239, 3, 1);
  r(ctx, '#09090b', 319, 241, 3, 1);
  r(ctx, '#09090b', 319, 238, 1, 1);
  r(ctx, '#09090b', 321, 238, 1, 1);
  r(ctx, '#09090b', 319, 240, 1, 1);
  r(ctx, '#09090b', 321, 240, 1, 1);

  // PLUSH UNDER-TABLE CARPETS WITH BRASS CORNERS under all 4 championship tables
  for (const tbl of BIDA_TABLES) {
    const cx = tbl.rect.x - 10;
    const cy = tbl.rect.y - 8;
    const cw = tbl.rect.w + 20;
    const ch = tbl.rect.h + 16;
    r(ctx, 'rgba(15, 7, 4, 0.45)', cx - 1, cy - 1, cw + 2, ch + 2);
    r(ctx, tbl.carpetColor, cx, cy, cw, ch);
    // Outer trim border
    r(ctx, tbl.trimColor, cx, cy, cw, 2);
    r(ctx, tbl.trimColor, cx, cy + ch - 2, cw, 2);
    r(ctx, tbl.trimColor, cx, cy, 2, ch);
    r(ctx, tbl.trimColor, cx + cw - 2, cy, 2, ch);
    // Subtle inner gold pinstripe
    r(ctx, 'rgba(250, 204, 21, 0.35)', cx + 4, cy + 4, cw - 8, 1);
    r(ctx, 'rgba(250, 204, 21, 0.35)', cx + 4, cy + ch - 5, cw - 8, 1);
    // Gleaming brass corner brackets
    for (const [bx, by] of [
      [cx, cy],
      [cx + cw - 5, cy],
      [cx, cy + ch - 5],
      [cx + cw - 5, cy + ch - 5],
    ] as const) {
      r(ctx, '#d4af37', bx, by, 5, 5);
      r(ctx, '#fef08a', bx + 1, by + 1, 2, 2);
    }
  }
}

/** 2. Soft warm tungsten & emerald/royal-blue club lighting pools baked onto wood floor */
function paintAmbientClubGlow(ctx: CanvasRenderingContext2D) {
  const addPool = (cx: number, cy: number, radius: number, inner: string, outer: string) => {
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  };

  // Warm overhead pendant light spills around all 4 tables
  for (const tbl of BIDA_TABLES) {
    const tint =
      tbl.id === 'table_4'
        ? 'rgba(251, 191, 36, 0.16)'
        : tbl.kind === 'carom'
          ? 'rgba(96, 165, 250, 0.13)'
          : 'rgba(254, 240, 138, 0.14)';
    addPool(tbl.x, tbl.y, 92, tint, 'rgba(0, 0, 0, 0)');
  }

  // Warm golden back-bar & trophy stage floor spill
  addPool(115, 108, 64, 'rgba(251, 191, 36, 0.15)', 'rgba(0, 0, 0, 0)');
  addPool(320, 108, 78, 'rgba(254, 240, 138, 0.17)', 'rgba(0, 0, 0, 0)');
  addPool(525, 108, 64, 'rgba(251, 191, 36, 0.14)', 'rgba(0, 0, 0, 0)');

  // Warm brass wall-sconce pools on West & East mahogany walkways
  for (const sy of [80, 204, 326]) {
    addPool(42, sy, 38, 'rgba(251, 191, 36, 0.16)', 'rgba(0, 0, 0, 0)');
    addPool(598, sy, 38, 'rgba(251, 191, 36, 0.16)', 'rgba(0, 0, 0, 0)');
  }
}

/** 3. Dark mahogany paneled back wall, brass dado rail & 3 velvet-gold signage frames */
function paintBackWall(ctx: CanvasRenderingContext2D) {
  // Deep mahogany wood wall base (y: 0..56)
  r(ctx, '#1b0d07', 0, 0, BIDA_W, 56);
  // Ceiling dark walnut cornice & burnished brass crown trim (y: 0..5)
  r(ctx, '#38190d', 4, 0, BIDA_W - 8, 5);
  r(ctx, '#7c3a1d', 8, 1, BIDA_W - 16, 1);
  r(ctx, '#d4af37', 8, 4, BIDA_W - 16, 1);

  // Carved vertical mahogany wainscoting panels (y: 5..42)
  r(ctx, '#281209', 8, 5, BIDA_W - 16, 37);
  for (let x = 12; x < BIDA_W - 16; x += 24) {
    r(ctx, '#371a0e', x, 7, 20, 33);
    r(ctx, '#4b2413', x + 2, 9, 16, 29);
    r(ctx, '#2d140a', x + 4, 11, 12, 25);
    r(ctx, '#5c2c17', x + 4, 11, 12, 1);
  }

  // Horizontal burnished brass dado rail (y: 42..46)
  r(ctx, '#1f0e07', 8, 42, BIDA_W - 16, 4);
  r(ctx, '#b4821f', 12, 43, BIDA_W - 24, 2);
  r(ctx, '#fde047', 16, 43, BIDA_W - 32, 1);

  // Lower dark emerald-slate backsplash behind counter (y: 46..58)
  r(ctx, '#1c100a', 28, 46, BIDA_W - 56, 12);
  for (let tx = 32; tx < BIDA_W - 32; tx += 16) {
    r(ctx, '#2f1a10', tx, 46, 1, 12);
  }

  // 3A. CENTER VELVET-BLACK GOLD-RIMMED MARQUEE FRAME (x: 164..476, y: 6..40, w: 312, h: 34)
  r(ctx, 'rgba(10, 5, 3, 0.65)', 166, 40, 310, 3); // drop shadow
  r(ctx, '#120805', 163, 5, 314, 36); // dark ink frame
  r(ctx, '#925e14', 164, 6, 312, 34); // outer antique brass frame
  r(ctx, '#facc15', 165, 7, 310, 32); // gleaming gold bevel
  r(ctx, '#0b0e14', 167, 9, 306, 28); // deep velvet-black marquee interior
  r(ctx, '#171c26', 169, 11, 302, 1); // subtle top inner velvet sheen
  r(ctx, '#047857', 169, 35, 302, 1); // delicate emerald accent pin-line
  // Ornate gold corner studs inside marquee
  for (const [bx, by] of [
    [170, 12],
    [467, 12],
    [170, 32],
    [467, 32],
  ] as const) {
    r(ctx, '#facc15', bx, by, 3, 2);
  }
  // Twin handcrafted pixel-art golden-rimmed 8-ball medallions flanking the marquee title!
  for (const ex of [190, 450]) {
    oval(ctx, '#d4af37', ex, 23, 8, 8);
    oval(ctx, '#09090b', ex, 23, 6.5, 6.5);
    r(ctx, '#52525b', ex - 3, 19, 2, 2);
    oval(ctx, '#f8fafc', ex, 23, 3.2, 3.2);
    r(ctx, '#09090b', ex - 1, 21, 3, 1);
    r(ctx, '#09090b', ex - 1, 23, 3, 1);
    r(ctx, '#09090b', ex - 1, 25, 3, 1);
    r(ctx, '#09090b', ex - 1, 22, 1, 1);
    r(ctx, '#09090b', ex + 1, 22, 1, 1);
    r(ctx, '#09090b', ex - 1, 24, 1, 1);
    r(ctx, '#09090b', ex + 1, 24, 1, 1);
  }
  // Twin warm glowing brass wall-lantern sconces flanking the marquee (x = 156, 484)
  for (const sx of [156, 484]) {
    oval(ctx, 'rgba(251, 191, 36, 0.28)', sx, 22, 6, 9);
    r(ctx, '#78350f', sx - 2, 13, 4, 18); // brass wall backplate
    r(ctx, '#d4af37', sx - 2, 27, 4, 3); // ornate brass cup
    oval(ctx, '#fde047', sx, 21, 3.5, 4.5); // warm glowing frosted globe
    r(ctx, '#ffffff', sx - 1, 19, 2, 2); // bright bulb filament highlight
  }

  // 3B. LEFT BACK-WALL BAR SIGNBOARD FRAME (x: 36..148, y: 8..38, w: 112, h: 30)
  r(ctx, 'rgba(10, 5, 3, 0.55)', 38, 38, 110, 3);
  r(ctx, '#451a03', 36, 8, 112, 30);
  r(ctx, '#d4af37', 37, 9, 110, 28); // burnished brass border
  r(ctx, '#260b10', 39, 11, 106, 24); // rich burgundy-espresso interior
  r(ctx, '#facc15', 41, 12, 102, 1);
  r(ctx, '#b4821f', 41, 33, 102, 1);
  r(ctx, '#fde047', 41, 14, 3, 3);
  r(ctx, '#fde047', 140, 14, 3, 3);

  // 3C. RIGHT BACK-WALL PRO CUE SIGNBOARD FRAME (x: 492..604, y: 8..38, w: 112, h: 30)
  r(ctx, 'rgba(10, 5, 3, 0.55)', 494, 38, 110, 3);
  r(ctx, '#064e3b', 492, 8, 112, 30);
  r(ctx, '#d4af37', 493, 9, 110, 28); // burnished brass border
  r(ctx, '#072227', 495, 11, 106, 24); // deep emerald-slate display interior
  r(ctx, '#38bdf8', 497, 12, 102, 1); // subtle chalk-blue top gleam
  r(ctx, '#d4af37', 497, 33, 102, 1);
  r(ctx, '#67e8f9', 497, 14, 3, 3);
  r(ctx, '#fde047', 596, 14, 3, 3);
  // Note: Crisp high-DPI Vietnamese signage text for all 3 back-wall boards is overlaid in BidaScene at resolution 3
}

/** 4. Continuous 3-Zone Back Lounge Bar, Trophy/Scoreboard Stage & Carbon Cue Counter (x: 32..608, y: 46..96) */
function paintLoungeCounter(ctx: CanvasRenderingContext2D) {
  // Grounded counter shadow & warm under-counter brass ambient glow
  r(ctx, 'rgba(12, 5, 2, 0.55)', 32, 96, 576, 5);
  r(ctx, 'rgba(251, 191, 36, 0.2)', 36, 95, 568, 3);

  // Base continuous dark mahogany counter hull (x: 32..608, y: 56..96)
  r(ctx, '#1b0d07', 32, 56, 576, 40);
  r(ctx, '#582914', 34, 58, 572, 24); // polished walnut countertop
  r(ctx, '#7c3a1d', 34, 58, 572, 3); // top rim glossy wood highlight
  r(ctx, '#2d140a', 34, 80, 572, 2); // counter lip bevel shadow

  // Front facade with vertical fluted mahogany panels & brass kickplate (y: 82..96)
  r(ctx, '#291208', 32, 82, 576, 14);
  for (let sx = 36; sx < 604; sx += 10) {
    r(ctx, '#431f0f', sx, 83, 7, 10);
    r(ctx, '#612d16', sx, 83, 2, 10);
  }
  // Burnished brass toe-kick rail along bottom edge
  r(ctx, '#b4821f', 34, 93, 572, 2);
  r(ctx, '#fde047', 40, 93, 560, 1);

  // Ornate brass pillar dividers between the 3 lounge zones (x = 198, x = 439)
  for (const dx of [198, 439]) {
    r(ctx, '#38190d', dx, 54, 4, 42);
    r(ctx, '#d4af37', dx + 1, 55, 2, 40);
    r(ctx, '#fef08a', dx + 1, 56, 1, 10);
  }

  // =========================================================================
  // ZONE 1 (LEFT, cols 1..6, x: 32..198): QUẦY BAR & CÀ PHÊ H2S
  // =========================================================================

  // 1a. Gleaming Brass & Chrome Espresso Machine (x: 40..76, y: 47..77)
  r(ctx, INK, 40, 48, 36, 29);
  r(ctx, '#334155', 41, 49, 34, 27); // brushed stainless body
  r(ctx, '#94a3b8', 42, 49, 32, 5); // chrome top cup warmer tray
  r(ctx, '#d4af37', 41, 54, 34, 2); // signature brass boiler belt
  // Stacked porcelain espresso cups on warmer rail
  r(ctx, '#f8fafc', 44, 46, 5, 4);
  r(ctx, '#f8fafc', 51, 46, 5, 4);
  r(ctx, '#fde68a', 58, 47, 5, 3);
  // Dual espresso group heads & warm amber pressure dial
  r(ctx, '#0f172a', 43, 56, 30, 14); // dark brewing alcove
  r(ctx, '#cbd5e1', 46, 56, 8, 5); // left group head
  r(ctx, '#cbd5e1', 62, 56, 8, 5); // right group head
  r(ctx, '#f59e0b', 56, 57, 4, 4); // warm golden pressure gauge
  r(ctx, '#fef08a', 57, 58, 2, 2);
  // Brewing rich espresso into ceramic cups on drip grid
  r(ctx, '#92400e', 49, 61, 2, 4); // espresso stream
  r(ctx, '#f8fafc', 47, 65, 6, 5); // cup 1
  r(ctx, '#f8fafc', 63, 65, 6, 5); // cup 2
  r(ctx, '#64748b', 42, 71, 32, 4); // stainless drip tray
  r(ctx, '#cbd5e1', 44, 72, 28, 1);

  // 1b. Illuminated Cold-Drink Glass Display Fridge (x: 82..130, y: 46..84)
  r(ctx, '#1e293b', 82, 46, 48, 38);
  r(ctx, '#b4821f', 83, 47, 46, 36); // brass-rimmed lounge fridge door
  r(ctx, '#0c283e', 85, 49, 42, 32); // chilled backlit interior
  r(ctx, 'rgba(186, 230, 253, 0.25)', 85, 49, 42, 32);
  r(ctx, '#e0f2fe', 87, 49, 38, 2); // cool top LED bar
  // 3 shelves packed with colorful cold bottles & cans
  r(ctx, '#94a3b8', 86, 60, 40, 1);
  r(ctx, '#94a3b8', 86, 70, 40, 1);
  r(ctx, '#94a3b8', 86, 79, 40, 1);
  for (let i = 0; i < 4; i++) {
    const bx = 89 + i * 9;
    // Shelf 1: Ruby Sting Dâu bottles
    r(ctx, '#ffffff', bx + 2, 51, 2, 2);
    r(ctx, '#ef4444', bx, 53, 6, 7);
    r(ctx, '#fbbf24', bx + 1, 55, 4, 2);
    // Shelf 2: Emerald Trà Xanh bottles
    r(ctx, '#ffffff', bx + 2, 62, 2, 1);
    r(ctx, '#10b981', bx, 63, 6, 7);
    r(ctx, '#fef08a', bx + 1, 65, 4, 2);
    // Shelf 3: Gold-Blue Energy & Soda cans
    r(ctx, '#facc15', bx, 72, 6, 7);
    r(ctx, '#2563eb', bx + 3, 72, 3, 7);
    r(ctx, '#ef4444', bx + 2, 74, 2, 2);
  }
  // Frosty glass diagonal reflection streaks & brass handle
  for (let i = 0; i < 10; i++) {
    r(ctx, 'rgba(255, 255, 255, 0.3)', 87 + i * 2, 50 + i * 2.5, 2, 2);
  }
  r(ctx, '#fde047', 127, 56, 2, 18);

  // 1c. POS Cashier Terminal (x: 136..158, y: 58..77)
  r(ctx, INK, 136, 58, 21, 18);
  r(ctx, '#1e293b', 137, 59, 19, 12);
  r(ctx, '#10b981', 139, 61, 15, 7); // glowing green POS order screen
  r(ctx, '#a7f3d0', 140, 62, 10, 2);
  r(ctx, '#334155', 138, 72, 17, 3); // cash drawer
  r(ctx, '#d4af37', 144, 73, 5, 1); // drawer pull

  // 1d. Stainless Cocktail Shaker & Twin Vietnamese Iced Coffee Glasses (x: 162..194, y: 55..77)
  // Glossy cocktail shaker
  r(ctx, INK, 163, 56, 9, 19);
  r(ctx, '#cbd5e1', 164, 57, 7, 17);
  r(ctx, '#f8fafc', 165, 58, 2, 14); // vertical specular sheen
  r(ctx, '#64748b', 169, 58, 2, 15);
  r(ctx, '#94a3b8', 165, 54, 5, 3); // shaker cap
  // Iced Coffee Glass 1 & 2 (Cà phê sữa đá H2S!)
  for (const gx of [176, 186]) {
    r(ctx, INK, gx, 62, 8, 13);
    r(ctx, '#bae6fd', gx + 1, 63, 6, 11); // glass rim
    r(ctx, '#fef3c7', gx + 1, 69, 6, 5); // sweetened condensed milk layer
    r(ctx, '#78350f', gx + 1, 64, 6, 6); // rich dark roast coffee
    r(ctx, '#e0f2fe', gx + 2, 65, 2, 2); // ice cube sparkle
    r(ctx, '#ef4444', gx + 5, 58, 1, 6); // straw
  }
  // Warm amber front bar decorative trim
  r(ctx, '#451a03', 44, 86, 140, 4);
  r(ctx, '#d4af37', 48, 87, 132, 2);

  // =========================================================================
  // ZONE 2 (CENTER, cols 7..13, x: 202..438): BẢNG TỈ SỐ GIẢI ĐẤU & TỦ CÚP H2S
  // =========================================================================
  r(ctx, '#2e0d14', 202, 52, 236, 30); // deep burgundy championship stage plinth
  r(ctx, '#4c1420', 204, 54, 232, 26);
  r(ctx, '#d4af37', 204, 80, 232, 2); // gleaming gold stage edge
  // 5 warm brass stage uplight accents along front facade
  for (const ux of [224, 272, 320, 368, 416]) {
    r(ctx, '#d4af37', ux - 4, 86, 8, 3);
    r(ctx, '#fef08a', ux - 2, 87, 4, 1);
  }

  // 2a. Left Illuminated Glass Trophy Cabinet — 2 Golden H2S Championship Cups (x: 206..248, y: 46..82)
  r(ctx, '#78350f', 206, 46, 42, 36);
  r(ctx, '#d4af37', 207, 47, 40, 34); // burnished brass cabinet frame
  r(ctx, '#1b1014', 209, 49, 36, 30); // dark velvet interior
  r(ctx, 'rgba(251, 191, 36, 0.22)', 209, 49, 36, 22); // warm spotlight inside glass
  r(ctx, '#fef08a', 214, 49, 26, 2); // top warm gallery LED strip
  // Crimson velvet stepped plinth
  r(ctx, '#7f1d1d', 212, 72, 30, 6);
  r(ctx, '#b91c1c', 214, 72, 26, 3);
  // Cup 1 (Tall Gold H2S Open Cup, left-center)
  r(ctx, '#b45309', 214, 54, 12, 11);
  r(ctx, '#f59e0b', 215, 54, 10, 10);
  r(ctx, '#fef08a', 216, 55, 3, 7);
  r(ctx, '#f59e0b', 212, 56, 2, 5); // left handle
  r(ctx, '#f59e0b', 226, 56, 2, 5); // right handle
  r(ctx, '#d97706', 218, 64, 4, 5); // stem
  r(ctx, '#fbbf24', 215, 69, 10, 3); // base
  r(ctx, '#dc2626', 218, 65, 2, 4); // crimson champion ribbon
  // Cup 2 (Gold-Silver Carom Cup, right-center)
  r(ctx, '#92400e', 231, 57, 10, 9);
  r(ctx, '#fbbf24', 232, 57, 8, 8);
  r(ctx, '#ffffff', 233, 58, 2, 5);
  r(ctx, '#d97706', 235, 66, 2, 4);
  r(ctx, '#fde047', 232, 70, 8, 2);
  // Diagonal glass shine
  for (let i = 0; i < 8; i++) {
    r(ctx, 'rgba(255, 255, 255, 0.26)', 210 + i * 2, 50 + i * 3, 2, 2);
  }

  // 2b. Center Glowing LED Tournament Scoreboard (x: 254..386, y: 46..82, w: 132 centered at x=320!)
  r(ctx, INK, 254, 46, 132, 36);
  r(ctx, '#d4af37', 255, 47, 130, 34); // gleaming brass scoreboard bezel
  r(ctx, '#090d16', 257, 49, 126, 30); // deep LED display screen
  r(ctx, '#064e3b', 257, 49, 126, 11); // rich emerald header band (Phaser text overlays!)
  r(ctx, '#facc15', 257, 60, 126, 1); // gold divider line
  // Live rack billiard ball indicator strip along bottom of scoreboard (y: 72..78)
  const scoreBalls = [
    '#facc15',
    '#2563eb',
    '#dc2626',
    '#9333ea',
    '#f97316',
    '#16a34a',
    '#991b1b',
    '#09090b',
    '#facc15',
  ];
  scoreBalls.forEach((bc, idx) => {
    const bx = 272 + idx * 12;
    if (idx === 7) {
      // Crisp silver-rimmed black 8-ball with white center spot so it pops on dark LED screen!
      oval(ctx, '#64748b', bx, 75, 3, 3);
      oval(ctx, '#09090b', bx, 75, 2.2, 2.2);
      r(ctx, '#f8fafc', bx - 1, 74, 2, 2);
    } else {
      oval(ctx, bc, bx, 75, 2.5, 2.5);
      r(ctx, '#ffffff', bx - 1, 74, 1, 1);
    }
  });

  // 2c. Right Illuminated Glass Trophy Cabinet — Grand Gold H2S Master Chalice (x: 392..434, y: 46..82)
  r(ctx, '#78350f', 392, 46, 42, 36);
  r(ctx, '#d4af37', 393, 47, 40, 34);
  r(ctx, '#1b1014', 395, 49, 36, 30);
  r(ctx, 'rgba(251, 191, 36, 0.25)', 395, 49, 36, 22);
  r(ctx, '#fef08a', 400, 49, 26, 2);
  // Crimson velvet plinth with miniature gold winner plaque
  r(ctx, '#7f1d1d', 399, 71, 28, 7);
  r(ctx, '#b91c1c', 401, 71, 24, 3);
  r(ctx, '#fde047', 407, 74, 12, 2); // engraved gold plate
  // Cup 3 (Grand Gold H2S Master Championship Cup!)
  r(ctx, '#b45309', 405, 52, 16, 12);
  r(ctx, '#f59e0b', 406, 53, 14, 11);
  r(ctx, '#fef08a', 408, 54, 4, 8); // glossy gold gleam
  r(ctx, '#f59e0b', 402, 55, 3, 6); // left ornate handle
  r(ctx, '#f59e0b', 421, 55, 3, 6); // right ornate handle
  r(ctx, '#d97706', 411, 64, 4, 5); // stem
  r(ctx, '#fbbf24', 407, 68, 12, 3); // cup foot
  // Draped crimson-gold champion ribbon
  r(ctx, '#ef4444', 419, 62, 5, 9);
  r(ctx, '#fde047', 420, 64, 3, 2);
  for (let i = 0; i < 8; i++) {
    r(ctx, 'rgba(255, 255, 255, 0.26)', 396 + i * 2, 50 + i * 3, 2, 2);
  }

  // =========================================================================
  // ZONE 3 (RIGHT, cols 14..19, x: 442..608): GIÁ CƠ CARBON PRO & TỦ PHẤN LƠ
  // =========================================================================

  // 3a. Illuminated Mahogany Custom Cue Wall & Counter Rack (8 Carbon/Maple Cues, x: 446..524, y: 46..84)
  r(ctx, '#1b0d07', 446, 46, 78, 38);
  r(ctx, '#582914', 447, 47, 76, 36); // mahogany cue cabinet frame
  r(ctx, '#241008', 449, 49, 72, 32); // deep velvet interior
  r(ctx, '#fef08a', 451, 49, 68, 2); // warm gallery illumination bar
  r(ctx, '#7c3a1d', 449, 78, 72, 3); // lower notched cue butt shelf
  r(ctx, '#7c3a1d', 449, 55, 72, 2); // upper brass-clipped shaft guide
  // 8 Custom Pro Cues (alternating Predator Carbon black & Golden Birdseye Maple!)
  for (let i = 0; i < 8; i++) {
    const cx = 454 + i * 8;
    const isCarbon = i % 2 === 0;
    // Kamui blue chalked tip + ivory ferrule at top
    r(ctx, '#38bdf8', cx, 52, 2, 2);
    r(ctx, '#f8fafc', cx, 54, 2, 2);
    // Shaft (glossy carbon or warm maple)
    r(ctx, isCarbon ? '#1e293b' : '#fde68a', cx, 56, 2, 11);
    r(ctx, isCarbon ? '#475569' : '#fef9c3', cx, 57, 1, 9);
    // Brass joint collar
    r(ctx, '#facc15', cx, 67, 2, 2);
    // Butt & grip wrap (crimson/emerald/gold inlays)
    r(ctx, isCarbon ? '#09090b' : '#78350f', cx, 69, 2, 10);
    r(ctx, i % 3 === 0 ? '#10b981' : i % 3 === 1 ? '#dc2626' : '#f59e0b', cx, 71, 2, 3);
  }

  // 3b. Stacked Blue Chalk Cubes Pyramid (Phấn Lơ Xanh, x: 529..555, y: 58..78)
  const drawChalk = (cx: number, cy: number) => {
    r(ctx, INK, cx, cy, 8, 7);
    r(ctx, '#1e3a8a', cx + 1, cy + 2, 6, 4); // dark-blue paper wrap
    r(ctx, '#38bdf8', cx + 1, cy + 1, 6, 2); // vivid cyan-blue chalk top face
    r(ctx, '#bae6fd', cx + 2, cy + 1, 3, 1); // highlight
  };
  // Bottom tier (3 cubes)
  drawChalk(529, 71);
  drawChalk(538, 71);
  drawChalk(547, 71);
  // Middle tier (2 cubes)
  drawChalk(533, 64);
  drawChalk(542, 64);
  // Top tier (1 cube)
  drawChalk(538, 57);

  // 3c. Aramith Billiard Ball Presentation Rack (x: 559..591, y: 55..78)
  r(ctx, INK, 559, 55, 32, 23);
  r(ctx, '#7c3a1d', 560, 56, 30, 21); // walnut presentation tray
  r(ctx, '#064e3b', 562, 58, 26, 17); // emerald baize bed
  const trayBalls: [number, number, string][] = [
    [566, 62, '#facc15'],
    [575, 62, '#2563eb'],
    [584, 62, '#dc2626'],
    [566, 70, '#9333ea'],
    [575, 70, '#09090b'],
    [584, 70, '#f97316'],
  ];
  for (const [bx, by, bc] of trayBalls) {
    oval(ctx, bc, bx, by, 3, 3);
    r(ctx, '#ffffff', bx - 1, by - 1, 1, 1);
  }

  // 3d. Pro Billiards Shooting Gloves Display (x: 594..605, y: 57..77)
  r(ctx, '#0f172a', 594, 58, 10, 18);
  r(ctx, '#1e293b', 595, 59, 8, 16);
  r(ctx, '#38bdf8', 596, 60, 2, 6); // 3-finger glove cyan trim
  r(ctx, '#38bdf8', 599, 60, 2, 7);
  r(ctx, '#38bdf8', 602, 61, 1, 6);
  r(ctx, '#0284c7', 596, 71, 6, 2); // wrist strap

  // Front counter decorative gold trim strip for Zone 3
  r(ctx, '#064e3b', 454, 86, 142, 4);
  r(ctx, '#d4af37', 458, 87, 134, 2);
}

/** 5. All 4 Perimeter Mahogany Walls, Glowing Brass Sconces, Framed Billiards Art Plaques & South Entrance Mat */
function paintPerimeterWalls(ctx: CanvasRenderingContext2D) {
  // LEFT & RIGHT MAHOGANY PANELED SIDE WALLS (x: 0..32 and x: 608..640, y: 56..384)
  for (const side of ['left', 'right'] as const) {
    const x = side === 'left' ? 0 : BIDA_W - TILE;
    // Outer deep mahogany shell
    r(ctx, '#1b0d07', x, 56, TILE, BIDA_H - 56);
    // Warm dark walnut wall paneling core
    r(ctx, '#38190d', x + 3, 56, 26, 328);
    // Inner brass & bevel molding edge facing the hall
    r(ctx, '#582914', side === 'left' ? x + 25 : x + 3, 56, 4, 328);
    r(ctx, '#b4821f', side === 'left' ? x + 29 : x + 2, 56, 2, 328);

    // Recessed vertical mahogany wainscot panels
    for (let py = 62; py < 376; py += 30) {
      r(ctx, '#492212', x + 6, py, 18, 25);
      r(ctx, '#2b1309', x + 8, py + 2, 14, 21);
      r(ctx, '#5e2d17', x + 8, py + 2, 14, 1);
    }

    // 3 WARM GLOWING BRASS WALL SCONCES per side wall (y = 74, 200, 326)
    for (const sy of [74, 200, 326]) {
      const sx = side === 'left' ? x + 22 : x + 10;
      oval(ctx, 'rgba(251, 191, 36, 0.3)', sx, sy, 8, 12); // warm golden sconce halo
      r(ctx, '#78350f', sx - 2, sy - 6, 5, 14); // ornate brass backplate
      r(ctx, '#d4af37', sx - 3, sy + 2, 7, 3); // brass shade collar
      oval(ctx, '#fde047', sx, sy - 2, 3.5, 4.5); // warm cream-amber glass globe
      r(ctx, '#ffffff', sx - 1, sy - 4, 2, 2); // bright filament highlight
    }

    // 2 FRAMED PIXEL BILLIARDS ART PLAQUES per side wall (y: 122..174 & y: 248..298)
    const plaqueX = side === 'left' ? x + 5 : x + 7;
    if (side === 'left') {
      // Plaque 1 (Upper-Left): "8-BALL" Emerald Baize & Classic Black 8-Ball
      r(ctx, INK, plaqueX, 122, 20, 52);
      r(ctx, '#d4af37', plaqueX + 1, 123, 18, 50); // brass picture frame
      r(ctx, '#064e3b', plaqueX + 2, 124, 16, 48); // emerald felt canvas
      r(ctx, '#047857', plaqueX + 3, 125, 14, 34);
      oval(ctx, '#09090b', plaqueX + 10, 141, 6, 6); // classic black 8-ball
      r(ctx, '#52525b', plaqueX + 7, 137, 2, 2);
      oval(ctx, '#f8fafc', plaqueX + 10, 141, 3, 3);
      r(ctx, '#09090b', plaqueX + 9, 140, 2, 2);
      r(ctx, '#fde047', plaqueX + 4, 161, 12, 1);

      // Plaque 2 (Lower-Left): "CAROM" Royal-Blue 3-Cushion Diagram
      r(ctx, INK, plaqueX, 248, 20, 50);
      r(ctx, '#d4af37', plaqueX + 1, 249, 18, 48);
      r(ctx, '#1e3a8a', plaqueX + 2, 250, 16, 46);
      r(ctx, '#1d4ed8', plaqueX + 3, 251, 14, 32);
      // 3 gleaming carom balls (white, yellow, red) + gold cushion dotted trail
      oval(ctx, '#f8fafc', plaqueX + 7, 260, 2.5, 2.5);
      oval(ctx, '#facc15', plaqueX + 13, 267, 2.5, 2.5);
      oval(ctx, '#ef4444', plaqueX + 8, 275, 2.5, 2.5);
      r(ctx, '#fde047', plaqueX + 9, 262, 1, 1);
      r(ctx, '#fde047', plaqueX + 11, 264, 1, 1);
      r(ctx, '#fde047', plaqueX + 11, 271, 1, 1);
      r(ctx, '#fde047', plaqueX + 4, 285, 12, 1);
    } else {
      // Plaque 3 (Upper-Right): "H2S OPEN" Crimson Velvet & Golden Cup Plaque
      r(ctx, INK, plaqueX, 122, 20, 52);
      r(ctx, '#d4af37', plaqueX + 1, 123, 18, 50);
      r(ctx, '#5c121e', plaqueX + 2, 124, 16, 48);
      r(ctx, '#7f1d1d', plaqueX + 3, 125, 14, 34);
      // Golden miniature trophy chalice
      r(ctx, '#f59e0b', plaqueX + 6, 132, 8, 9);
      r(ctx, '#fef08a', plaqueX + 7, 133, 3, 6);
      r(ctx, '#d97706', plaqueX + 9, 141, 2, 5);
      r(ctx, '#fbbf24', plaqueX + 6, 146, 8, 3);
      r(ctx, '#fde047', plaqueX + 4, 161, 12, 1);

      // Plaque 4 (Lower-Right): "PRO CUE" Diagonal Carbon Cue & Blue Chalk
      r(ctx, INK, plaqueX, 248, 20, 50);
      r(ctx, '#d4af37', plaqueX + 1, 249, 18, 48);
      r(ctx, '#0f172a', plaqueX + 2, 250, 16, 46);
      r(ctx, '#1e293b', plaqueX + 3, 251, 14, 32);
      // Diagonal pixel cue stick + blue chalk cube
      for (let d = 0; d < 12; d++) {
        r(ctx, d < 3 ? '#38bdf8' : d < 7 ? '#fde68a' : '#78350f', plaqueX + 14 - d, 255 + d * 2, 2, 2);
      }
      r(ctx, '#2563eb', plaqueX + 12, 273, 4, 4);
      r(ctx, '#67e8f9', plaqueX + 12, 273, 4, 1);
      r(ctx, '#fde047', plaqueX + 4, 285, 12, 1);
    }
  }

  // BOTTOM STREET-FRONT MAHOGANY & LOUNGE GLASS WALL (cols 0..8 & cols 12..20, y: 384..416)
  const bottomY = (BIDA_ROWS - 1) * TILE; // 384
  const wings: [number, number][] = [
    [0, 8 * TILE], // 0..256
    [12 * TILE, 8 * TILE], // 384..640
  ];
  for (const [wx, ww] of wings) {
    r(ctx, '#1b0d07', wx, bottomY, ww, TILE);
    r(ctx, '#3e1c0e', wx + 2, bottomY + 2, ww - 4, 24);
    r(ctx, '#d4af37', wx + 4, bottomY + 2, ww - 8, 2); // polished brass window sill
    r(ctx, '#2b1309', wx + 4, bottomY + 4, ww - 8, 20);
    r(ctx, '#120804', wx + 2, bottomY + 26, ww - 4, 6); // dark granite street curb

    // 2 Warm-Tinted Lounge Front Glass Windows per wing
    const winStart = wx === 0 ? 44 : 422;
    for (let i = 0; i < 2; i++) {
      const gx = winStart + i * 94;
      r(ctx, '#b4821f', gx, bottomY + 6, 78, 16); // brass window casing
      r(ctx, '#16202e', gx + 2, bottomY + 8, 74, 12); // evening street glass
      // Soft burgundy velvet side-curtains inside lounge glass
      r(ctx, '#7f1d1d', gx + 2, bottomY + 8, 6, 12);
      r(ctx, '#7f1d1d', gx + 70, bottomY + 8, 6, 12);
      // Warm evening Biên Hòa lantern & neon bokeh glass reflections
      r(ctx, 'rgba(251, 191, 36, 0.34)', gx + 12, bottomY + 10, 18, 3);
      r(ctx, 'rgba(16, 185, 129, 0.28)', gx + 42, bottomY + 11, 20, 3);
      r(ctx, 'rgba(254, 240, 138, 0.25)', gx + 22, bottomY + 15, 28, 2);
      // Brass mullions
      r(ctx, '#925e14', gx + 26, bottomY + 8, 2, 12);
      r(ctx, '#925e14', gx + 52, bottomY + 8, 2, 12);
    }
  }

  // Burnished Brass-Trimmed Mahogany Entrance Doorposts flanking 4-tile south exit (x: 256..384)
  r(ctx, '#492212', 250, bottomY, 6, TILE);
  r(ctx, '#d4af37', 253, bottomY, 3, TILE);
  r(ctx, '#fef08a', 254, bottomY + 2, 1, TILE - 4);
  r(ctx, '#492212', 384, bottomY, 6, TILE);
  r(ctx, '#d4af37', 384, bottomY, 3, TILE);
  r(ctx, '#fef08a', 385, bottomY + 2, 1, TILE - 4);

  // Subtle floor shadow directly north of south walls
  r(ctx, 'rgba(15, 7, 4, 0.36)', 32, bottomY - 3, 224, 3);
  r(ctx, 'rgba(15, 7, 4, 0.36)', 384, bottomY - 3, 224, 3);

  // CRISP SOUTH ENTRANCE MAT centered at cols 8.5..11.5 (x: 266..374, y: 387..413)
  r(ctx, 'rgba(15, 7, 4, 0.45)', 264, 385, 112, 30);
  r(ctx, INK, 266, 387, 108, 26);
  r(ctx, '#d4af37', 267, 388, 106, 24); // gleaming gold outer mat border
  r(ctx, '#6b121d', 269, 390, 102, 20); // rich burgundy velvet entrance carpet
  r(ctx, '#facc15', 271, 392, 98, 1); // delicate inner gold pinstripe
  r(ctx, '#facc15', 271, 407, 98, 1);
  for (let mx = 276; mx < 366; mx += 12) {
    r(ctx, 'rgba(254, 240, 138, 0.08)', mx, 393, 3, 14);
  }
  for (const [cx, cy] of [
    [271, 392],
    [366, 392],
    [271, 405],
    [366, 405],
  ] as const) {
    r(ctx, '#fde047', cx, cy, 3, 3);
  }
  // Note: High-DPI crisp "↓ LỐI RA THỊ TRẤN" is overlaid in BidaScene at depth -9
}

/** 6. Paints one ultra-detailed 2.5D Championship Billiards Table strictly inside its 1:1 blocker rect */
function paintChampionshipTable(ctx: CanvasRenderingContext2D, tbl: BidaTableDef) {
  const { x, y, w, h } = tbl.rect;
  const isPool = tbl.kind === 'pool';
  const isFinals = tbl.id === 'table_4';
  const isVip = tbl.id === 'table_3';

  // Soft grounded floor contact shadow beneath table & legs
  r(ctx, 'rgba(12, 5, 3, 0.52)', x - 2, y + 3, w + 4, h + 4);

  // Carved dark mahogany corner legs peeking cleanly beneath lower apron with brass foot ferrules
  for (const lx of [x + 8, x + w - 18]) {
    r(ctx, '#1b0d07', lx, y + h - 4, 10, 8);
    r(ctx, '#4a210e', lx + 1, y + h - 3, 8, 6);
    r(ctx, '#d4af37', lx + 1, y + h + 2, 8, 2); // brass foot ferrule
  }

  // Outer ink outline & beveled mahogany cabinet rails
  r(ctx, INK, x - 1, y - 1, w + 2, h + 2);
  r(ctx, isFinals ? '#45121d' : '#4a200e', x, y, w, h); // deep mahogany (burgundy-mahogany for Finals!)
  // Top & left rail warm beveled specular wood grain
  r(ctx, isFinals ? '#7f1d1d' : '#7b3818', x + 1, y + 1, w - 2, 6);
  r(ctx, isFinals ? '#b91c1c' : '#9a4c25', x + 2, y + 1, w - 4, 2);
  r(ctx, isFinals ? '#3b0b15' : '#351508', x + 1, y + h - 4, w - 2, 3); // bottom bevel shade

  // Gold championship trim inlay along rails for Table 4 & crimson-gold accent for Table 3
  if (isFinals) {
    r(ctx, '#f59e0b', x + 6, y + 1, w - 12, 1);
    r(ctx, '#f59e0b', x + 6, y + h - 2, w - 12, 1);
  } else if (isVip) {
    r(ctx, '#e11d48', x + 8, y + 1, w - 16, 1);
    r(ctx, '#e11d48', x + 8, y + h - 2, w - 16, 1);
  }

  // Corner hardware plates: chrome castings for Pool, burnished gold-brass miter corners for Carom
  const cornerMain = isPool ? '#cbd5e1' : '#d4af37';
  const cornerHi = isPool ? '#f8fafc' : '#fef08a';
  const cornerShade = isPool ? '#64748b' : '#925e14';
  for (const [cx, cy] of [
    [x, y],
    [x + w - 8, y],
    [x, y + h - 8],
    [x + w - 8, y + h - 8],
  ] as const) {
    r(ctx, cornerShade, cx, cy, 8, 8);
    r(ctx, cornerMain, cx + 1, cy + 1, 6, 6);
    r(ctx, cornerHi, cx + 1, cy + 1, 3, 2);
  }

  // Side pocket chrome trim plates for Pool tables
  if (isPool) {
    r(ctx, '#94a3b8', x + w / 2 - 5, y, 10, 4);
    r(ctx, '#f8fafc', x + w / 2 - 4, y + 1, 8, 2);
    r(ctx, '#94a3b8', x + w / 2 - 5, y + h - 4, 10, 4);
    r(ctx, '#f8fafc', x + w / 2 - 4, y + h - 3, 8, 2);
  }

  // Mother-of-pearl inlaid diamond sights along all 4 rails
  for (let d = 1; d <= 5; d++) {
    if (isPool && d === 3) continue; // skip side pocket center
    const dx = Math.round(x + (w * d) / 6);
    r(ctx, '#fef9c3', dx - 1, y + 3, 2, 2);
    r(ctx, '#fef9c3', dx - 1, y + h - 5, 2, 2);
  }
  for (let d = 1; d <= 3; d++) {
    const dy = Math.round(y + (h * d) / 4);
    r(ctx, '#fef9c3', x + 3, dy - 1, 2, 2);
    r(ctx, '#fef9c3', x + w - 5, dy - 1, 2, 2);
  }

  // Playing Surface Bed (multi-tone felt with authentic cushion shadows & overhead spotlight sheen!)
  const pad = 8;
  const fx = x + pad;
  const fy = y + pad;
  const fw = w - pad * 2;
  const fh = h - pad * 2;
  r(ctx, '#090d16', fx - 1, fy - 1, fw + 2, fh + 2);
  r(ctx, tbl.feltColor, fx, fy, fw, fh);

  // Inner cushion shadows (top & left darker felt lip for realistic 2.5D recessed depth)
  r(ctx, shade(tbl.feltColor, -0.28), fx, fy, fw, 3);
  r(ctx, shade(tbl.feltColor, -0.22), fx, fy, 3, fh);
  r(ctx, shade(tbl.feltColor, -0.14), fx, fy + fh - 2, fw, 2);
  r(ctx, shade(tbl.feltColor, -0.14), fx + fw - 2, fy, 2, fh);

  // Soft bright overhead pendant lamp sheen across center of felt
  const sheen = ctx.createRadialGradient(x + w / 2, y + h / 2, 4, x + w / 2, y + h / 2, fw * 0.45);
  sheen.addColorStop(0, 'rgba(255, 255, 240, 0.18)');
  sheen.addColorStop(1, 'rgba(255, 255, 240, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(fx + 2, fy + 2, fw - 4, fh - 4);

  // Subtle chalk head-string (baulk line) & foot-spot marker
  r(ctx, 'rgba(255, 255, 255, 0.22)', fx + Math.round(fw * 0.26), fy + 3, 1, fh - 6);
  r(ctx, isFinals ? '#fde047' : 'rgba(255, 255, 255, 0.45)', fx + Math.round(fw * 0.74), y + h / 2 - 1, 2, 2);

  // Helper to paint one glossy pixel billiard ball with tiny drop shadow & specular highlight
  const drawBall = (bx: number, by: number, color: string, rad = 2.6, striped = false) => {
    oval(ctx, 'rgba(5, 10, 14, 0.45)', bx + 1, by + 1.5, rad, rad * 0.8);
    oval(ctx, striped ? '#f8fafc' : color, bx, by, rad, rad);
    if (striped) {
      r(ctx, color, bx - 2, by - 1, 5, 2);
    }
    r(ctx, '#ffffff', bx - 1, by - 1, 1, 1); // crisp glossy highlight
  };

  if (isPool) {
    // 6 Deep Leather Drop Pockets
    const pr = 3.8;
    oval(ctx, '#09090b', fx + 1, fy + 1, pr, pr);
    oval(ctx, '#09090b', fx + fw - 1, fy + 1, pr, pr);
    oval(ctx, '#09090b', fx + 1, fy + fh - 1, pr, pr);
    oval(ctx, '#09090b', fx + fw - 1, fy + fh - 1, pr, pr);
    oval(ctx, '#09090b', x + w / 2, fy, pr - 0.3, pr - 0.8);
    oval(ctx, '#09090b', x + w / 2, fy + fh, pr - 0.3, pr - 0.8);

    if (tbl.id === 'table_1') {
      // Classic Tight 8-Ball Opening Break Rack (crisp well-spaced glossy balls!)
      drawBall(fx + 30, y + h / 2, '#f8fafc', 2.6); // Cue ball on head string
      const rx = fx + fw - 42;
      const ry = y + h / 2;
      drawBall(rx, ry, '#facc15', 2.2); // 1-yellow apex
      drawBall(rx + 6, ry - 3.5, '#2563eb', 2.2); // 2-blue
      drawBall(rx + 6, ry + 3.5, '#dc2626', 2.2, true); // 11-stripe
      drawBall(rx + 12, ry - 7, '#9333ea', 2.2); // 4-purple
      drawBall(rx + 12, ry, '#09090b', 2.2); // 8-black center!
      drawBall(rx + 12, ry + 7, '#f97316', 2.2); // 5-orange
      drawBall(rx + 18, ry - 10.5, '#16a34a', 2.2, true); // 14-stripe
      drawBall(rx + 18, ry - 3.5, '#dc2626', 2.2); // 3-red
      drawBall(rx + 18, ry + 3.5, '#2563eb', 2.2, true); // 10-stripe
      drawBall(rx + 18, ry + 10.5, '#991b1b', 2.2); // 7-maroon
    } else {
      // Table 3 (VIP Pool): Exciting Mid-Match 8-Ball Layout + Resting Cue Stick!
      drawBall(fx + 38, y + h / 2 + 6, '#f8fafc', 2.7); // Cue ball
      drawBall(fx + 62, y + h / 2 - 10, '#facc15');
      drawBall(fx + 84, y + h / 2 - 2, '#09090b'); // 8-ball near center-right
      drawBall(fx + 108, y + h / 2 - 12, '#dc2626', 2.6, true);
      drawBall(fx + 114, y + h / 2 + 10, '#2563eb');
      drawBall(fx + 96, y + h / 2 + 12, '#f97316', 2.6, true);
      drawBall(fx + 22, y + h / 2 - 12, '#9333ea');
      // Sleek personal cue resting neatly along bottom-left mahogany rail
      r(ctx, '#fde68a', x + 16, y + h - 5, 22, 2);
      r(ctx, '#1e293b', x + 38, y + h - 5, 20, 2);
      r(ctx, '#38bdf8', x + 15, y + h - 5, 2, 2);
    }
  } else {
    // Carom 3 Băng (Pocketless International Tournament Layout — 3 glossy 61.5mm balls!)
    if (tbl.id === 'table_2') {
      drawBall(fx + 34, fy + 15, '#f8fafc', 3.1); // White cue ball
      drawBall(fx + fw / 2 + 4, fy + fh - 14, '#facc15', 3.1); // Yellow cue ball
      drawBall(fx + fw - 30, y + h / 2 - 3, '#ef4444', 3.1); // Red object ball
    } else {
      // Table 4 (Chung Kết H2S): Championship UMB 3-Cushion Finals Spots & Ball Layout!
      r(ctx, '#fde047', fx + Math.round(fw * 0.26) - 1, y + h / 2 - 1, 2, 2); // head spot
      r(ctx, 'rgba(250, 204, 21, 0.35)', x + w / 2 - 6, y + h / 2 - 6, 12, 12); // subtle gold center diamond ring
      r(ctx, tbl.feltColor, x + w / 2 - 5, y + h / 2 - 5, 10, 10);
      r(ctx, '#fde047', x + w / 2 - 1, y + h / 2 - 1, 2, 2); // center championship spot
      drawBall(fx + 44, y + h / 2 + 9, '#f8fafc', 3.1);
      drawBall(fx + fw - 44, fy + 13, '#facc15', 3.1);
      drawBall(fx + fw - 26, fy + fh - 14, '#ef4444', 3.1);
    }
  }

  // SLEEK BRASS OVERHEAD PENDANT LIGHT BAR mounted cleanly above top rail (leaves chrome side pocket 100% clear!)
  const barW = 104;
  const barX = Math.round(x + (w - barW) / 2);
  const barY = y - 8;
  r(ctx, INK, barX - 1, barY, barW + 2, 4);
  r(ctx, '#925e14', barX, barY + 1, barW, 2);
  r(ctx, '#facc15', barX + 2, barY + 1, barW - 4, 1);
  // 3 Illuminated Stained-Brass / Emerald Billiard Lamp Shades along the crossbar
  for (const offset of [16, barW / 2, barW - 16]) {
    const sx = Math.round(barX + offset);
    r(ctx, INK, sx - 8, barY - 1, 16, 5);
    r(ctx, isFinals ? '#9f1239' : '#065f46', sx - 7, barY, 14, 3);
    r(ctx, '#d4af37', sx - 7, barY + 2, 14, 1);
    r(ctx, '#fef9c3', sx - 5, barY + 3, 10, 1); // crisp tungsten rim glow cleanly above mahogany rail!
    r(ctx, 'rgba(254, 249, 195, 0.14)', sx - 8, barY + 4, 16, 4); // soft warm downward glow
  }
}

/** 7. Twin Bottom-Corner Tufted Burgundy Leather Spectator Sofas, Brass Coffee Tables & Indoor Palms */
function paintSpectatorCornerLounge(ctx: CanvasRenderingContext2D, side: 'left' | 'right') {
  const isLeft = side === 'left';
  // Left blocker: { x: 34, y: 348, w: 84, h: 34 } => x: 34..118, y: 348..382
  // Right blocker: { x: 522, y: 348, w: 84, h: 34 } => x: 522..606, y: 348..382
  const plantX = isLeft ? 34 : 586; // 20px wide
  const sofaX = isLeft ? 56 : 544; // 40px wide
  const tableX = isLeft ? 98 : 522; // 20px wide
  const baseY = 348;

  // Grounded lounge floor contact shadow
  r(ctx, 'rgba(15, 7, 4, 0.48)', isLeft ? 34 : 522, baseY + 28, 84, 7);

  // 7a. Potted Indoor Areca Palm in Warm Ceramic & Brass Planter
  r(ctx, INK, plantX + 3, baseY + 14, 14, 19);
  r(ctx, '#582914', plantX + 4, baseY + 15, 12, 17);
  r(ctx, '#7c3a1d', plantX + 5, baseY + 16, 4, 15); // warm terracotta highlight
  r(ctx, '#d4af37', plantX + 4, baseY + 16, 12, 2); // gleaming brass planter rim
  r(ctx, '#d4af37', plantX + 5, baseY + 29, 10, 1);
  // Lush layered tropical emerald fronds
  oval(ctx, '#064e3b', plantX + 10, baseY + 9, 10, 7);
  oval(ctx, '#047857', plantX + 10, baseY + 7, 8, 5);
  r(ctx, '#10b981', plantX + 2, baseY + 4, 6, 3);
  r(ctx, '#10b981', plantX + 12, baseY + 3, 6, 3);
  r(ctx, '#34d399', plantX + 7, baseY + 1, 6, 4);
  r(ctx, '#a7f3d0', plantX + 9, baseY + 3, 2, 2);

  // 7b. Tufted Burgundy Leather VIP Spectator Sofa with Brass Nailhead Studs (40×32)
  r(ctx, INK, sofaX, baseY + 2, 40, 30);
  // Chesterfield tufted backrest
  r(ctx, '#6b121e', sofaX + 1, baseY + 3, 38, 10);
  r(ctx, '#9f1239', sofaX + 3, baseY + 4, 34, 3); // plush leather sheen
  // Deep diamond button tufts across backrest
  for (const tx of [sofaX + 9, sofaX + 19, sofaX + 29]) {
    r(ctx, '#3f0a11', tx, baseY + 8, 2, 2);
  }
  // Twin tufted burgundy leather seat cushions
  r(ctx, '#580e18', sofaX + 5, baseY + 14, 14, 14);
  r(ctx, '#580e18', sofaX + 21, baseY + 14, 14, 14);
  r(ctx, '#881337', sofaX + 6, baseY + 15, 12, 10);
  r(ctx, '#881337', sofaX + 22, baseY + 15, 12, 10);
  r(ctx, '#be123c', sofaX + 7, baseY + 16, 10, 2);
  r(ctx, '#be123c', sofaX + 23, baseY + 16, 10, 2);
  // Rolled leather armrests with gleaming brass studs
  r(ctx, '#7f1d1d', sofaX + 1, baseY + 10, 4, 19);
  r(ctx, '#7f1d1d', sofaX + 35, baseY + 10, 4, 19);
  r(ctx, '#facc15', sofaX + 2, baseY + 12, 1, 1);
  r(ctx, '#facc15', sofaX + 2, baseY + 17, 1, 1);
  r(ctx, '#facc15', sofaX + 2, baseY + 22, 1, 1);
  r(ctx, '#facc15', sofaX + 37, baseY + 12, 1, 1);
  r(ctx, '#facc15', sofaX + 37, baseY + 17, 1, 1);
  r(ctx, '#facc15', sofaX + 37, baseY + 22, 1, 1);
  // Mahogany sofa base trim & brass feet
  r(ctx, '#38190d', sofaX + 3, baseY + 29, 34, 3);
  r(ctx, '#d4af37', sofaX + 4, baseY + 29, 32, 1);

  // 7c. Round Brass Coffee Table with Iced-Coffee Glasses (20×24)
  const tcX = tableX + 10;
  const tcY = baseY + 17;
  // Pedestal base
  r(ctx, '#78350f', tcX - 2, tcY + 5, 4, 9);
  r(ctx, '#d4af37', tcX - 6, tcY + 13, 12, 2);
  // Round brass-rimmed walnut tabletop
  oval(ctx, INK, tcX, tcY, 10, 8);
  oval(ctx, '#d4af37', tcX, tcY, 9, 7);
  oval(ctx, '#582914', tcX, tcY, 7.5, 5.5);
  oval(ctx, '#7c3a1d', tcX - 1, tcY - 1, 4, 2.5);
  // Two miniature Vietnamese iced-coffee glasses resting on table!
  r(ctx, '#bae6fd', tcX - 5, tcY - 4, 4, 5);
  r(ctx, '#78350f', tcX - 4, tcY - 3, 2, 3);
  r(ctx, '#fef3c7', tcX - 4, tcY - 1, 2, 1);
  r(ctx, '#bae6fd', tcX + 2, tcY - 2, 4, 5);
  r(ctx, '#78350f', tcX + 3, tcY - 1, 2, 3);
  r(ctx, '#fef3c7', tcX + 3, tcY + 1, 2, 1);
}

/** Paints the flagship 20×13 Luxury Mahogany & Brass Championship Billiards Lounge (CLB Bida H2S Biên Hòa) */
export function paintBidaInterior(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = BIDA_W;
  c.height = BIDA_H;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // 1. Rich warm walnut floor, grand crimson-gold central runway + 8-ball crest & 4 plush table carpets
  paintFloorAndCarpets(ctx);

  // 2. Soft warm pendant, bar, stage & brass wall-sconce ambient light pools
  paintAmbientClubGlow(ctx);

  // 3. Dark mahogany back wall & 3 gilded velvet signage frames (high-DPI text overlaid in BidaScene)
  paintBackWall(ctx);

  // 4. Continuous 3-Zone Service Bar, Trophy/Scoreboard Stage & Carbon Cue Counter (y: 46..96)
  paintLoungeCounter(ctx);

  // 5. All 4 Perimeter Mahogany Walls, Brass Sconces, Framed Billiards Plaques & South Entrance Mat
  paintPerimeterWalls(ctx);

  // 6. All 4 Ultra-Detailed Championship Billiards Tables (strictly 1:1 aligned to BIDA_TABLES!)
  for (const tbl of BIDA_TABLES) {
    paintChampionshipTable(ctx, tbl);
  }

  // 7. Twin Bottom-Corner Tufted Burgundy Leather Spectator Lounges & Brass Coffee Tables
  paintSpectatorCornerLounge(ctx, 'left');
  paintSpectatorCornerLounge(ctx, 'right');

  return c;
}

/** Draws crisp dark-outlined 44×48 pixel-art NPC sprite for CLB Bida H2S Biên Hòa */
export function drawBidaPerson(person: BidaPerson): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 44;
  c.height = 48;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const skin = '#f7cea8';
  const skinShade = '#dfa87d';
  const hair = person.avatarStyle.hairColor;
  const shirt = person.avatarStyle.shirtColor;
  const shirtDark = shade(shirt, -0.22);
  const accent = person.avatarStyle.accentColor ?? '#fbbf24';

  // Ground contact shadow
  oval(ctx, 'rgba(10, 5, 3, 0.45)', 22, 44, 12, 3);

  // Polished dress shoes / sneakers grounded cleanly at y: 39..44
  r(ctx, INK, 15, 39, 5, 5);
  r(ctx, INK, 24, 39, 5, 5);
  r(ctx, '#1c1917', 16, 40, 3, 3);
  r(ctx, '#1c1917', 25, 40, 3, 3);
  r(ctx, '#78716c', 16, 40, 2, 1); // polished leather highlight
  r(ctx, '#78716c', 25, 40, 2, 1);

  if (person.avatarStyle.pose === 'manager') {
    // Anh Tuấn — Tailored Emerald Velvet Waistcoat, Crisp White Shirt, Gold Tie & Tournament Clipboard!
    r(ctx, '#0f172a', 16, 36, 4, 4);
    r(ctx, '#0f172a', 24, 36, 4, 4);
    r(ctx, INK, 13, 18, 18, 20);
    r(ctx, shirt, 14, 19, 16, 18); // emerald waistcoat
    r(ctx, shirtDark, 14, 19, 3, 18);
    // Crisp white dress shirt V-neck & golden silk tie
    r(ctx, '#f8fafc', 18, 19, 8, 7);
    r(ctx, '#b45309', 21, 20, 2, 9);
    r(ctx, accent, 21, 21, 2, 2); // gold tie knot
    r(ctx, accent, 21, 25, 2, 1); // gold tie clip
    r(ctx, '#fbbf24', 15, 22, 3, 2); // H2S Manager gold lapel pin

    // Left arm holding tournament match clipboard; right arm welcoming
    r(ctx, INK, 7, 21, 7, 10);
    r(ctx, '#f8fafc', 10, 22, 3, 5);
    r(ctx, skin, 9, 26, 3, 3);
    // Mahogany clipboard with white bracket sheet
    r(ctx, '#582914', 5, 23, 6, 9);
    r(ctx, '#f8fafc', 6, 24, 4, 7);
    r(ctx, '#10b981', 7, 25, 2, 1);
    r(ctx, '#0f172a', 7, 27, 2, 1);
    r(ctx, INK, 30, 20, 6, 9);
    r(ctx, '#f8fafc', 30, 21, 4, 5);
    r(ctx, skin, 31, 24, 4, 4);

    // Head + sleek swept-back manager hair + warm welcoming smile
    r(ctx, INK, 13, 7, 18, 13);
    r(ctx, hair, 14, 8, 16, 5);
    r(ctx, '#334155', 16, 8, 6, 2);
    r(ctx, skin, 15, 12, 14, 7);
    r(ctx, skinShade, 15, 17, 14, 2);
    r(ctx, INK, 18, 14, 2, 2);
    r(ctx, INK, 24, 14, 2, 2);
    r(ctx, '#b91c1c', 20, 17, 4, 1);
  } else if (person.avatarStyle.pose === 'referee') {
    // Trọng Tài Huy — International Navy Referee Waistcoat, Bow Tie & Crisp White Referee Gloves!
    r(ctx, '#0f172a', 16, 36, 4, 4);
    r(ctx, '#0f172a', 24, 36, 4, 4);
    r(ctx, INK, 13, 18, 18, 20);
    r(ctx, shirt, 14, 19, 16, 18); // tailored international navy vest
    r(ctx, shirtDark, 14, 19, 3, 18);
    // Crisp white shirt front + black referee bow tie + gold whistle medal
    r(ctx, '#ffffff', 18, 19, 8, 8);
    r(ctx, '#09090b', 19, 20, 6, 2); // bow tie
    r(ctx, '#facc15', 21, 24, 2, 3); // gold whistle badge
    r(ctx, '#38bdf8', 25, 22, 3, 2); // H2S International patch

    // White-sleeved arms with iconic WHITE REFEREE GLOVES!
    r(ctx, INK, 9, 21, 5, 10);
    r(ctx, '#ffffff', 10, 22, 3, 5);
    r(ctx, '#f8fafc', 10, 27, 3, 3); // white left glove
    r(ctx, INK, 30, 20, 6, 9);
    r(ctx, '#ffffff', 30, 21, 4, 5);
    r(ctx, '#f8fafc', 31, 24, 4, 4); // white right glove gesturing cleanly!

    // Head + neat parted hair + poised focus
    r(ctx, INK, 13, 7, 18, 13);
    r(ctx, hair, 14, 8, 16, 5);
    r(ctx, '#475569', 15, 8, 5, 2);
    r(ctx, skin, 15, 12, 14, 7);
    r(ctx, skinShade, 15, 17, 14, 2);
    r(ctx, INK, 18, 14, 2, 2);
    r(ctx, INK, 24, 14, 2, 2);
    r(ctx, '#991b1b', 20, 17, 4, 1);
  } else if (person.avatarStyle.pose === 'barista') {
    // Lan Pha Chế — Cream Blouse + Burgundy Barista Apron carrying tray with Iced Coffee!
    r(ctx, '#1c1917', 16, 36, 4, 4);
    r(ctx, '#1c1917', 24, 36, 4, 4);
    r(ctx, INK, 13, 18, 18, 20);
    r(ctx, '#fef3c7', 14, 19, 16, 18); // warm cream blouse
    r(ctx, shirt, 15, 22, 14, 15); // burgundy barista apron
    r(ctx, shirtDark, 15, 22, 3, 15);
    r(ctx, accent, 16, 23, 12, 1); // gold apron trim

    // Serving tray held cleanly with Vietnamese Iced Coffee & Espresso Cup!
    r(ctx, INK, 6, 25, 32, 5);
    r(ctx, '#d4af37', 7, 26, 30, 3); // brass serving tray
    // Tall iced coffee glass on left of tray
    r(ctx, INK, 10, 16, 8, 10);
    r(ctx, '#bae6fd', 11, 17, 6, 8);
    r(ctx, '#78350f', 11, 18, 6, 4);
    r(ctx, '#fef3c7', 11, 22, 6, 3);
    r(ctx, '#ef4444', 15, 13, 1, 5); // straw
    // Warm porcelain espresso cup on right of tray
    r(ctx, INK, 26, 20, 8, 6);
    r(ctx, '#ffffff', 27, 21, 6, 4);
    r(ctx, '#78350f', 28, 21, 4, 2);

    // Head + cozy chestnut hair bun with gold hairclip + cheerful blush
    r(ctx, INK, 17, 4, 10, 5); // neat top bun
    r(ctx, hair, 18, 5, 8, 4);
    r(ctx, '#7c3a1d', 19, 5, 4, 1); // warm chestnut hair highlight
    r(ctx, '#facc15', 19, 7, 6, 1); // gold bun pin
    r(ctx, INK, 12, 7, 20, 13);
    r(ctx, hair, 13, 8, 18, 6);
    r(ctx, '#7c3a1d', 15, 8, 6, 2);
    r(ctx, skin, 15, 12, 14, 7);
    r(ctx, skinShade, 15, 17, 14, 2);
    r(ctx, INK, 18, 14, 2, 2);
    r(ctx, INK, 24, 14, 2, 2);
    r(ctx, '#fda4af', 16, 16, 2, 1);
    r(ctx, '#fda4af', 26, 16, 2, 1);
    r(ctx, '#be123c', 20, 16, 4, 2);
  } else if (person.avatarStyle.pose === 'player') {
    // Minh Long — Sleek Pro Billiards Black-Emerald Jersey, Black Shooting Glove & Diagonal Predator Carbon Cue!
    r(ctx, '#0f172a', 16, 36, 4, 4);
    r(ctx, '#0f172a', 24, 36, 4, 4);
    r(ctx, INK, 12, 18, 20, 20);
    r(ctx, shirt, 13, 19, 18, 18); // sleek obsidian pro jersey
    r(ctx, '#1e293b', 13, 19, 3, 18);
    // Bold Emerald & Gold H2S Pro Team chevron across chest
    r(ctx, accent, 13, 19, 18, 3);
    r(ctx, '#fbbf24', 17, 24, 10, 2);
    r(ctx, accent, 15, 31, 14, 2);

    // Arms (left bridge hand wearing sleek black/cyan shooting glove!)
    r(ctx, INK, 8, 21, 5, 9);
    r(ctx, shirt, 9, 22, 3, 5);
    r(ctx, '#0f172a', 9, 26, 3, 3); // pro shooting glove
    r(ctx, '#38bdf8', 9, 26, 3, 1);
    r(ctx, INK, 31, 21, 5, 9);
    r(ctx, shirt, 31, 22, 4, 5);
    r(ctx, skin, 31, 26, 4, 3);

    // Head + sharp styled dark hair + confident pro grin
    r(ctx, INK, 13, 6, 18, 14);
    r(ctx, hair, 14, 7, 16, 6);
    r(ctx, '#64748b', 15, 7, 7, 2);
    r(ctx, '#94a3b8', 17, 7, 3, 1);
    r(ctx, skin, 15, 12, 14, 7);
    r(ctx, skinShade, 15, 17, 14, 2);
    r(ctx, INK, 18, 14, 2, 2);
    r(ctx, INK, 24, 14, 2, 2);
    r(ctx, '#ffffff', 20, 16, 4, 2);

    // Iconic Diagonal Predator Carbon & Maple Cue Stick held crisply across stance!
    for (let step = 0; step < 30; step++) {
      const cx = Math.round(7 + step * 1.0);
      const cy = Math.round(42 - step * 1.05);
      const segColor =
        step >= 28
          ? '#38bdf8'
          : step >= 26
            ? '#f8fafc'
            : step >= 14
              ? '#fde68a'
              : step >= 12
                ? '#facc15'
                : '#1e293b';
      r(ctx, INK, cx - 1, cy - 1, 4, 3);
      r(ctx, segColor, cx, cy, 2, 2);
    }
  } else {
    // Khang Cổ Vũ — Stylish Burgundy Bomber Jacket, White Tee & Iced Coffee cheering from VIP Sofa!
    r(ctx, '#1e293b', 16, 36, 4, 4);
    r(ctx, '#1e293b', 24, 36, 4, 4);
    r(ctx, INK, 13, 18, 18, 20);
    r(ctx, shirt, 14, 19, 16, 18); // burgundy bomber jacket
    r(ctx, shirtDark, 14, 19, 3, 18);
    r(ctx, '#f8fafc', 18, 19, 8, 17); // crisp white inner tee
    r(ctx, accent, 19, 24, 6, 3); // gold "H2S" chest logo

    // Left arm raising cold iced-coffee glass in a cheer!
    r(ctx, INK, 7, 19, 6, 9);
    r(ctx, shirt, 8, 21, 4, 5);
    r(ctx, skin, 8, 20, 4, 4);
    r(ctx, INK, 4, 13, 6, 9);
    r(ctx, '#bae6fd', 5, 14, 4, 7);
    r(ctx, '#78350f', 5, 15, 4, 4);
    r(ctx, '#fef3c7', 5, 19, 4, 2);
    r(ctx, INK, 31, 21, 5, 9);
    r(ctx, shirt, 31, 22, 4, 5);
    r(ctx, skin, 31, 26, 4, 3);

    // Head + relaxed wavy dark hair + big excited fan smile
    r(ctx, INK, 13, 6, 18, 14);
    r(ctx, hair, 14, 7, 16, 6);
    r(ctx, '#44403c', 17, 7, 6, 2);
    r(ctx, skin, 15, 12, 14, 7);
    r(ctx, skinShade, 15, 17, 14, 2);
    r(ctx, INK, 18, 14, 2, 2);
    r(ctx, INK, 24, 14, 2, 2);
    r(ctx, '#ffffff', 19, 16, 6, 2);
  }

  return c;
}
